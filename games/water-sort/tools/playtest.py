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


def play_moves_rapid(page, moves):
    """사람이 빠르게 연타하듯 붓는다 (애니메이션이 끝나면 곧바로 다음 수)"""
    for (i, j, k) in moves:
        tap_bottle(page, i)
        page.wait_for_timeout(45)
        tap_bottle(page, j)
        page.wait_for_function("() => !WSGame.state.anim", timeout=6000)
        page.wait_for_timeout(15)


def solve_stage(page, n):
    """n 번 스테이지를 새로 열고 풀이 경로를 구한다"""
    page.evaluate("WSGame.startStage(%d)" % n)
    page.wait_for_function("() => WSGame.state.stage.n === %d" % n, timeout=4000)
    page.wait_for_timeout(350)
    path, _ = solve(stage_layout(page))
    return path


# 붓는 동안 대상 병 액체 높이를 캔버스 픽셀에서 잰다 (칸 단위)
LEVEL_SAMPLER = r"""
(toIdx) => {
  const S = WSGame.state;
  const g = S.geom[toIdx];
  const inner = WSArt.innerRect(g);
  const cv = document.querySelector('#board');
  const c2 = cv.getContext('2d');
  const dpr = cv.width / cv.clientWidth;
  const unitH = inner.h / 4;
  const x0 = Math.round((inner.x + inner.w * 0.12) * dpr);
  const x1 = Math.round((inner.x + inner.w * 0.88) * dpr);
  const w = Math.max(4, x1 - x0);
  const y0 = Math.round(inner.y * dpr);
  const h = Math.round(inner.h * dpr);
  window.__s = [];
  let stop = false;
  function sat(r, gg, b) {
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    return (mx - mn) > 40 && mx > 80;
  }
  function level() {
    let img;
    try { img = c2.getImageData(x0, y0, w, h).data; } catch (e) { return null; }
    let run = 0;
    for (let y = 0; y < h; y++) {
      let hit = 0;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (sat(img[i], img[i + 1], img[i + 2])) hit++;
      }
      if (hit / w >= 0.8) {
        run++;
        if (run >= 8) return (h - (y - 7)) / (unitH * dpr);
      } else run = 0;
    }
    return 0;
  }
  function tick() {
    if (stop) return;
    const v = level();
    if (v != null) window.__s.push({ t: performance.now(), v: v });
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  window.__stopSampler = () => { stop = true; return window.__s; };
}
"""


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
        browser = p.chromium.launch(args=["--disable-dev-shm-usage"])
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

        print("\n== 붓는 동안 물 높이 (넘침 없음) ==")

        FIND_POUR = """(kind) => {
            const S = WSGame.state;
            for (let i = 0; i < S.bottles.length; i++)
              for (let j = 0; j < S.bottles.length; j++) {
                if (i === j) continue;
                const c = WSEngine.canPour(S.bottles, i, j);
                if (!c) continue;
                const dstEmpty = S.bottles[j].length === 0;
                if (kind === 'empty' && dstEmpty) return [i, j, c];
                if (kind === 'onto' && !dstEmpty) return [i, j, c];
              }
            return null;
        }"""

        def do_pour(i, j):
            tap_bottle(page, i)
            page.wait_for_timeout(45)
            tap_bottle(page, j)
            page.wait_for_function("() => !WSGame.state.anim", timeout=6000)
            page.wait_for_timeout(30)

        def measure_pour(kind, tag, setup=None):
            page.evaluate("WSGame.startStage(1)")
            page.wait_for_timeout(350)
            if setup:
                mv0 = page.evaluate(FIND_POUR, setup)
                check(mv0 is not None, "%s 준비: %s 수 찾음" % (tag, setup))
                if mv0:
                    do_pour(mv0[0], mv0[1])
            mv = page.evaluate(FIND_POUR, kind)
            check(mv is not None, "%s: 붓을 수 있는 수 찾음" % tag)
            if not mv:
                return
            i, j = mv[0], mv[1]
            real = page.evaluate("() => [WSGame.state.bottles[%d].length, WSEngine.canPour(WSGame.state.bottles, %d, %d)]" % (j, i, j))
            pre, cnt = real[0], real[1]
            check(cnt >= 1, "%s: 붓을 수 있는 상태 (붓기 전 %d칸, %d칸 붓기)" % (tag, pre, cnt))
            if cnt < 1:
                return
            post = pre + cnt
            page.evaluate(LEVEL_SAMPLER, j)
            tap_bottle(page, i)
            page.wait_for_timeout(50)
            tap_bottle(page, j)
            page.wait_for_function("() => !WSGame.state.anim", timeout=8000)
            page.wait_for_timeout(120)
            samples = page.evaluate("() => window.__stopSampler()")
            vals = [s["v"] for s in samples]
            hi = max(vals) if vals else 0
            where = "%s: %d→%d번 병 %d칸 (붓기 전 %d칸→붓은 뒤 %d칸)" % (
                tag, i + 1, j + 1, cnt, pre, post)
            check(len(vals) >= 20, where + " · 프레임 %d개 측정" % len(vals))
            check(hi <= post + 0.25, where + " · 물이 붓은 뒤 높이를 넘지 않음 (최고 %.2f칸)" % hi)
            drops = [(k, round(vals[k - 1], 2), round(vals[k], 2))
                     for k in range(1, len(vals)) if vals[k] < vals[k - 1] - 0.18]
            check(not drops, where + " · 높이가 줄지 않고 차오름 %s" % (drops[:3],))
            check(abs(vals[-1] - post) <= 0.25, where + " · 끝나고 정확히 %d칸 (%.2f칸)" % (post, vals[-1]))
            head = vals[:12] or [0]
            check(abs(min(head) - pre) <= 0.3,
                  where + " · 시작이 붓기 전 높이 %d칸 (%.2f칸)" % (pre, min(head)))
            shot(page, "01b-pour-%s" % tag)

        # (1) 빈 병에 여러 칸 붓기 (2) 이미 같은 색이 있는 병 위에 붓기
        measure_pour("empty", "empty")
        measure_pour("onto", "onto", setup="empty")

        page.evaluate("WSGame.startStage(1, false)")
        page.wait_for_timeout(300)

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
        clear_labels = page.evaluate("""() => ['#btnClearList', '#btnClearAgain', '#btnNext'].map(function (s) {
            var b = document.querySelector(s);
            return b ? b.textContent.trim() : null;
        })""")
        check(clear_labels == ["목록", "다시하기", "다음 스테이지"],
              "클리어 카드에 목록 · 다시하기 · 다음 스테이지 (%s)" % clear_labels)
        check(page.evaluate("() => { var b = document.querySelector('#clearStage'); return b ? b.textContent : null; }") == "1",
              "클리어 카드에 스테이지 번호")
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
        check(page.evaluate("WSGame.state.stage.colors") == 9, "스테이지 60은 9색")
        check(page.evaluate("WSGame.state.bottles.length") == 11, "스테이지 60은 병 11개")
        check(page.evaluate("WSGame.state.maxAdd") == 2, "스테이지 60은 빈 병 보너스 2회")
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
            page.click("#btnClearAgain")
            page.wait_for_timeout(400)
            check(page.evaluate("() => document.querySelector('#clearScrim').hidden"),
                  "다시하기로 클리어 화면 닫힘")

        print("\n== 마지막 스테이지 (300) ==")
        page.evaluate("WSGame.startStage(300)")
        page.wait_for_timeout(600)
        check(page.evaluate("WSGame.state.stage.n") == 300, "스테이지 300 로드")
        check(page.evaluate("WSGame.state.stage.colors") == 13, "스테이지 300은 13색")
        check(page.evaluate("WSGame.state.bottles.length") == 15, "병 15개")
        check(page.evaluate("WSGame.state.maxAdd") == 0, "마지막 구간은 빈 병 보너스 0회")
        check(page.evaluate("() => document.querySelector('#addCount').textContent") == "0",
              "빈 병 0으로 표시")
        check(page.evaluate("() => document.querySelector('#btnAdd').disabled"),
              "빈 병 추가 버튼 비활성")
        # 버튼을 일부러 열어 눌러 봐도 빈 병이 늘지 않고 안내만 나오는지
        page.evaluate("() => { document.querySelector('#btnAdd').disabled = false; }")
        page.click("#btnAdd")
        page.wait_for_timeout(300)
        check(page.evaluate("WSGame.state.bottles.length") == 15, "빈 병이 늘지 않음")
        check(page.evaluate("() => /빈 병을 더 놓을 수 없/.test(document.querySelector('#toast').textContent)"),
              "빈 병을 더 놓을 수 없다는 안내")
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
        check(inside, "병 15개가 판 안에 들어옴")
        check(page.evaluate("WSGame.state.stage.add") == 0, "스테이지 300 데이터에 보너스 0회")

        print("\n== 난이도 계단 (151 · 빈 병 1회) ==")
        page.evaluate("WSGame.startStage(151)")
        page.wait_for_timeout(500)
        check(page.evaluate("WSGame.state.maxAdd") == 1, "스테이지 151은 빈 병 보너스 1회")
        check(page.evaluate("() => document.querySelector('#addCount').textContent") == "1",
              "빈 병 1로 표시")
        shot(page, "10-stage151")

        print("\n== 난이도 상승 알림 ==")
        page.evaluate("WSGame.startStage(4)")
        page.wait_for_timeout(400)
        page.evaluate("WSGame.startStage(5)")
        try:
            page.wait_for_function(
                "() => document.querySelector('#toast').classList.contains('show') && /난이도 상승/.test(document.querySelector('#toast').textContent)",
                timeout=2000)
            toast_ok = True
        except Exception:
            toast_ok = False
        check(toast_ok, "5스테이지에서 '난이도 상승 · 4색' 알림")
        shot(page, "11-band-toast")

        print("\n== 연속 클리어 · 클리어 카드 (스테이지 7·8) ==")

        def clear_and_wait(path):
            """마지막 수가 끝난 뒤 클리어 카드가 1.5초 안에 뜨는지"""
            play_moves_rapid(page, path[:-1])
            page.wait_for_timeout(80)
            i, j, k = path[-1]
            tap_bottle(page, i)
            page.wait_for_timeout(45)
            tap_bottle(page, j)
            page.wait_for_function("() => !WSGame.state.anim", timeout=6000)
            t = time.time()
            try:
                page.wait_for_function(
                    "() => !document.querySelector('#clearScrim').hidden", timeout=1500)
                return True, time.time() - t
            except Exception:
                return False, time.time() - t

        path7 = solve_stage(page, 7)
        check(path7 is not None, "스테이지 7 풀이 경로 (%s수)" % (len(path7) if path7 else "-"))
        if path7:
            ok7, dt7 = clear_and_wait(path7)
            check(ok7, "스테이지 7: 마지막 코르크 뒤 1.5초 안에 카드가 자동으로 뜸 (%.2fs)" % dt7)
            if ok7:
                page.wait_for_timeout(600)
                labels7 = page.evaluate("""() => ['#btnClearList', '#btnClearAgain', '#btnNext'].map(function (s) {
                    var b = document.querySelector(s);
                    return b ? b.textContent.trim() : null;
                })""")
                check(labels7 == ["목록", "다시하기", "다음 스테이지"],
                      "스테이지 7 카드 버튼 3개 (%s)" % labels7)
                check(page.evaluate("() => { var b = document.querySelector('#clearStage'); return b ? b.textContent : null; }") == "7",
                      "카드에 스테이지 7 표시")
                shot(page, "09-clear-stage7")

            page.click("#btnNext")
            page.wait_for_timeout(450)
            check(page.evaluate("WSGame.state.stage.n") == 8, "다음 스테이지(8)로 이동")
            check(page.evaluate("() => document.querySelector('#clearScrim').hidden"),
                  "카드가 닫힘 (다음 스테이지)")

            # 같은 페이지에서 두 번째 클리어 — 예전에는 이때 카드가 뜨지 않았다
            path8 = solve_stage(page, 8)
            check(path8 is not None, "스테이지 8 풀이 경로 (%s수)" % (len(path8) if path8 else "-"))
            if path8:
                ok8, dt8 = clear_and_wait(path8)
                check(ok8, "같은 세션 두 번째 클리어에도 카드가 뜸 (%.2fs)" % dt8)

                page.click("#btnClearAgain")
                page.wait_for_timeout(450)
                check(page.evaluate("() => document.querySelector('#clearScrim').hidden"),
                      "다시하기로 카드 닫힘")
                check(page.evaluate("WSGame.state.moves") == 0, "다시하기로 이동 0")
                check(stage_layout(page) == page.evaluate("() => WSEngine.stageData(8).bottles"),
                      "다시하기로 판이 처음 상태")

                ok8b, dt8b = clear_and_wait(path8)
                check(ok8b, "세 번째 클리어에도 카드가 뜸 (%.2fs)" % dt8b)
                page.click("#btnClearList")
                page.wait_for_timeout(450)
                check(page.evaluate("() => document.querySelector('#clearScrim').hidden"),
                      "목록 버튼으로 카드 닫힘")
                check(page.evaluate("() => !document.querySelector('#stagePanel').hidden"),
                      "목록 버튼으로 스테이지 목록이 열림")
                page.click("#btnClosePanel")
                page.wait_for_timeout(300)

        print("\n== 예전 저장 (판 서명 없음) ==")
        ctx2 = browser.new_context(viewport={"width": 390, "height": 844},
                                   device_scale_factor=2, is_mobile=True, has_touch=True)
        ctx2.add_init_script("""(() => {
            const old = { v: 1, unlocked: 50, cleared: { 1: { m: 9, s: 3, at: 1 } },
                current: { stage: 50, moves: 5, added: 0, history: [],
                    bottles: [[0,1,2,0],[1,2,0,1],[2,0,1,2],[],[]] } };
            try { localStorage.setItem('ws.save.v1', JSON.stringify(old));
                  localStorage.removeItem('ws.save.bak'); } catch (e) {}
        })()""")
        page2 = ctx2.new_page()
        page2.goto(base, wait_until="domcontentloaded")
        page2.wait_for_function("() => window.WSGame && WSGame.state.ready", timeout=12000)
        page2.wait_for_timeout(400)
        check(page2.evaluate("WSGame.state.stage.n") == 50, "예전 저장: 스테이지 50 유지")
        check(page2.evaluate("WSGame.state.moves") == 0, "예전 저장: 판은 새로 시작 (이동 0)")
        check(page2.evaluate("() => JSON.stringify(WSEngine.stageData(50).bottles)") ==
              page2.evaluate("() => JSON.stringify(WSGame.state.bottles)"),
              "예전 저장: 바뀐 판으로 다시 시작")
        check(page2.evaluate("WSGame.state.unlocked") == 50, "예전 저장: 해제 상태 유지")
        check(page2.evaluate("() => !!WSGame.state.cleared[1]"), "예전 저장: 별점 기록 유지")
        ctx2.close()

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
