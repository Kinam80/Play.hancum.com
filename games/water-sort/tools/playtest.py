#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""컬러 워터 소트 — 390×844 실제 플레이 테스트 (Playwright)

    LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu \
        python3 tools/playtest.py            # 로컬 파일을 띄워서
    LD_LIBRARY_PATH=... python3 tools/playtest.py --live   # play.hancum.com

스테이지 1을 실제로 탭해서 풀고, 클리어 연출 · 되돌리기 · 빈 병 추가 ·
다시하기 · 스테이지 목록 · 새로고침 저장 복구 · 레이아웃 · 콘솔 오류를 확인한다.
"""

import functools
import http.server
import os
import socketserver
import sys
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wsolver import solve  # noqa: E402

from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = "/workspace/Play.hancum.com"
SHOTS = os.environ.get("WS_SHOTS", "/workspace/.work/shots-ws-final")
os.makedirs(SHOTS, exist_ok=True)
LIVE = "--live" in sys.argv

FAILS = []
LOGS = []


def check(cond, msg):
    if cond:
        print("  OK   %s" % msg)
    else:
        print("  FAIL %s" % msg)
        FAILS.append(msg)


def shot(page, name):
    path = os.path.join(SHOTS, name + ".png")
    page.screenshot(path=path)
    return path


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


def stage_layout(page):
    return page.evaluate("() => WSGame.state.bottles.map(b => b.slice())")


def tap_bottle(page, idx):
    g = page.evaluate("() => WSGame.state.geom[%d]" % idx)
    page.mouse.click(g["x"] + g["w"] / 2, g["y"] + g["h"] * 0.58)


def play_moves(page, moves, limit=None):
    for n, (i, j, k) in enumerate(moves):
        if limit is not None and n >= limit:
            return n
        tap_bottle(page, i)
        page.wait_for_timeout(60)
        tap_bottle(page, j)
        page.wait_for_function("() => !WSGame.state.anim", timeout=6000)
        page.wait_for_timeout(40)
    return len(moves)


def main():
    httpd, port = (None, None)
    if not LIVE:
        httpd, port = serve()
        base = "http://127.0.0.1:%d/games/water-sort/" % port
    else:
        base = "https://play.hancum.com/games/water-sort/"

    errors = []
    bad_req = []

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844},
                                  device_scale_factor=2,
                                  is_mobile=True, has_touch=True)
        page = ctx.new_page()
        page.on("console", lambda m: errors.append((m.type, m.text))
                if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(("pageerror", str(e))))
        page.on("requestfailed", lambda r: bad_req.append((r.url, r.failure)))
        page.on("response", lambda r: bad_req.append((r.url, r.status))
                if r.status >= 400 else None)

        print("\n== 첫 화면 ==")
        page.goto(base, wait_until="networkidle")
        page.wait_for_function("() => window.WSGame && WSGame.state.ready", timeout=8000)
        page.wait_for_timeout(500)

        check(page.evaluate("document.documentElement.scrollWidth") == 390,
              "가로 스크롤 없음 (scrollWidth=390)")
        check(page.evaluate("document.querySelectorAll('#board').length") == 1,
              "병 판 캔버스 1개")
        shot(page, "01-first")

        # 병이 도구 막대를 가리지 않는지
        geo = page.evaluate("() => WSGame.state.geom")
        tb = page.evaluate("() => document.querySelector('.toolbar').getBoundingClientRect().top")
        boardbottom = page.evaluate("() => document.querySelector('#boardWrap').getBoundingClientRect().bottom")
        maxb = max(g["y"] + g["h"] for g in geo)
        check(maxb <= boardbottom + 0.5,
              "병이 도구 막대 위에서 끝남 (병 %.0f ≤ 판 %.0f)" % (maxb, boardbottom))

        # 첫 스테이지 데이터
        n = page.evaluate("WSGame.state.stage.n")
        check(n == 1, "첫 스테이지는 1")
        check(page.evaluate("WSGame.state.unlocked") == 1, "잠금: 스테이지 1만 열림")

        # 안내 문구
        check(page.evaluate("() => !document.querySelector('#stageHint').hidden"),
              "첫 스테이지 안내 문구가 보임")

        print("\n== 스테이지 1 풀이 ==")
        bottles = stage_layout(page)
        path, _ = solve(bottles)
        check(path is not None, "스테이지 1 풀이 경로 찾음 (%s수)" % (len(path) if path else "-"))
        play_moves(page, path)
        page.wait_for_timeout(900)
        solved = page.evaluate("() => WSEngine.isClear(WSGame.state.bottles)")
        check(solved, "모든 병이 정리됨")
        check(page.evaluate("() => !document.querySelector('#clearScrim').hidden"),
              "클리어 화면이 떴다")
        check(page.evaluate("() => document.querySelectorAll('#clearStars i.on').length") >= 1,
              "별점이 표시됨")
        shot(page, "02-clear")

        print("\n== 다음 스테이지 · 도구 ==")
        page.click("#btnNext")
        page.wait_for_timeout(500)
        check(page.evaluate("WSGame.state.stage.n") == 2, "다음 스테이지(2)로 이동")
        check(page.evaluate("WSGame.state.unlocked") >= 2, "스테이지 2 잠금 해제")

        # 한 수 두고 되돌리기
        before = stage_layout(page)
        legal = page.evaluate("""() => {
            const S = WSGame.state;
            for (let i = 0; i < S.bottles.length; i++)
              for (let j = 0; j < S.bottles.length; j++) {
                const c = WSEngine.canPour(S.bottles, i, j);
                if (c) return [i, j, c];
              }
            return null;
        }""")
        check(legal is not None, "둘 수 있는 수가 있음")
        if legal:
            i, j, c = legal
            tap_bottle(page, i)
            page.wait_for_timeout(80)
            tap_bottle(page, j)
            page.wait_for_function("() => !WSGame.state.anim", timeout=6000)
            page.wait_for_timeout(200)
            moved = page.evaluate("WSGame.state.moves")
            check(moved == 1, "한 수 두면 이동 1")
            check(page.evaluate("WSGame.state.bottles[%d].length" % j) == c,
                  "부은 만큼 대상 병이 늘어남")
            page.click("#btnUndo")
            page.wait_for_timeout(300)
            check(page.evaluate("WSGame.state.moves") == 0, "되돌리면 이동 0")
            check(stage_layout(page) == before, "되돌리면 판이 원래대로")

        # 빈 병 추가
        count0 = page.evaluate("WSGame.state.bottles.length")
        page.click("#btnAdd")
        page.wait_for_timeout(400)
        check(page.evaluate("WSGame.state.bottles.length") == count0 + 1, "빈 병이 하나 늘어남")
        check(page.evaluate("document.querySelector('#addCount').textContent") == "1",
              "남은 빈 병 1로 표시")
        shot(page, "03-add-bottle")
        page.click("#btnAdd")
        page.wait_for_timeout(300)
        check(page.evaluate("WSGame.state.bottles.length") == count0 + 2, "빈 병 두 개까지 추가")
        page.wait_for_timeout(250)
        check(page.evaluate("document.querySelector('#btnAdd').disabled"),
              "세 번째 빈 병 버튼은 비활성")

        # 다시하기
        page.click("#btnRestart")
        page.wait_for_timeout(400)
        check(page.evaluate("WSGame.state.bottles.length") == count0, "다시하기로 빈 병이 사라짐")
        check(page.evaluate("WSGame.state.moves") == 0 and
              page.evaluate("!WSGame.state.history.length"), "다시하기로 이동·기록 초기화")

        print("\n== 저장/복구 ==")
        # 한 수 둔 뒤 새로고침
        legal = page.evaluate("""() => {
            const S = WSGame.state;
            for (let i = 0; i < S.bottles.length; i++)
              for (let j = 0; j < S.bottles.length; j++) {
                const c = WSEngine.canPour(S.bottles, i, j);
                if (c) return [i, j, c];
              }
            return null;
        }""")
        i, j, c = legal
        tap_bottle(page, i)
        page.wait_for_timeout(60)
        tap_bottle(page, j)
        page.wait_for_function("() => !WSGame.state.anim", timeout=6000)
        page.wait_for_timeout(300)
        saved = stage_layout(page)
        saved_moves = page.evaluate("WSGame.state.moves")
        page.reload(wait_until="networkidle")
        page.wait_for_function("() => window.WSGame && WSGame.state.ready", timeout=8000)
        page.wait_for_timeout(400)
        check(page.evaluate("WSGame.state.stage.n") == 2, "새로고침 후 스테이지 2 유지")
        check(stage_layout(page) == saved, "새로고침 후 판 상태 유지")
        check(page.evaluate("WSGame.state.moves") == saved_moves, "새로고침 후 이동 수 유지")
        check(page.evaluate("WSGame.state.unlocked") >= 2, "새로고침 후 해제 상태 유지")

        print("\n== 스테이지 목록 ==")
        page.click("#btnStages")
        page.wait_for_timeout(500)
        check(page.evaluate("() => !document.querySelector('#stagePanel').hidden"), "목록 패널이 열림")
        cells = page.evaluate("() => document.querySelectorAll('.stage-cell').length")
        check(cells == 300, "스테이지 칸 300개 (%d)" % cells)
        locked = page.evaluate("() => document.querySelectorAll('.stage-cell.locked').length")
        check(locked == 298, "잠긴 칸 298개 (1·2만 열림) — %d" % locked)
        shot(page, "04-panel")
        # 1장 제목이 보이는지
        first_head = page.evaluate("""() => {
            const sc = document.querySelector('#stageList').getBoundingClientRect();
            const h = document.querySelector('.chapter-block[data-ch="0"] h3').getBoundingClientRect();
            return h.top - sc.top;
        }""")
        check(-2 <= first_head <= 40, "목록이 현재 장 위치에서 시작 (제목 y=%.0f)" % first_head)
        page.click(".chapter-block[data-ch='0'] .stage-cell")
        page.wait_for_timeout(500)
        check(page.evaluate("WSGame.state.stage.n") == 1, "목록에서 스테이지 1 선택")
        check(page.evaluate("() => document.querySelector('#stagePanel').hidden"), "선택하면 목록이 닫힘")

        print("\n== 중반 스테이지 (60) ==")
        page.evaluate("WSGame.startStage(60)")
        page.wait_for_timeout(500)
        check(page.evaluate("WSGame.state.stage.n") == 60, "스테이지 60 로드")
        check(page.evaluate("WSGame.state.stage.colors") == 7, "스테이지 60은 7색")
        shot(page, "05-stage60")
        bottles = stage_layout(page)
        path, _ = solve(bottles)
        check(path is not None, "스테이지 60 풀이 경로 (%s수)" % (len(path) if path else "-"))
        if path and "--fast" not in sys.argv:
            play_moves(page, path[:-1])
            page.wait_for_timeout(300)
            shot(page, "06-stage60-last")
            play_moves(page, path[-1:])
            page.wait_for_timeout(900)
            check(page.evaluate("() => WSEngine.isClear(WSGame.state.bottles)"), "스테이지 60 클리어")
            check(page.evaluate("() => !document.querySelector('#clearScrim').hidden"),
                  "스테이지 60 클리어 화면")
            shot(page, "07-stage60-clear")
            page.click("#clearScrim .clear-card .btn.ghost")
            page.wait_for_timeout(400)
            check(page.evaluate("() => document.querySelector('#clearScrim').hidden"),
                  "다시 하기로 클리어 화면 닫힘")

        print("\n== 마지막 스테이지 (300) ==")
        page.evaluate("WSGame.startStage(300)")
        page.wait_for_timeout(600)
        check(page.evaluate("WSGame.state.stage.n") == 300, "스테이지 300 로드")
        check(page.evaluate("WSGame.state.bottles.length") == 14, "병 14개")
        page.wait_for_timeout(300)
        shot(page, "08-stage300")
        # 병이 판 밖으로 나가지 않는지
        geo = page.evaluate("() => WSGame.state.geom")
        boundary = page.evaluate("""() => {
            const r = document.querySelector('#boardWrap').getBoundingClientRect();
            return [r.left, r.top, r.right, r.bottom];
        }""")
        inside = all(g["x"] >= boundary[0] - 1 and g["x"] + g["w"] <= boundary[2] + 1 and
                     g["y"] >= boundary[1] - 1 and g["y"] + g["h"] <= boundary[3] + 1 for g in geo)
        check(inside, "병 14개가 판 안에 들어옴")

        print("\n== 콘솔/네트워크 ==")
        check(not errors, "콘솔 오류 없음 %s" % (errors[:4] if errors else ""))
        check(not bad_req, "404/실패 요청 없음 %s" % (bad_req[:4] if bad_req else ""))

        browser.close()
    if httpd:
        httpd.shutdown()

    print("\n결과: %d개 실패" % len(FAILS))
    for f in FAILS:
        print("  -", f)
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
