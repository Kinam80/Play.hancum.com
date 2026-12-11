#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
RUNEBREAK 모바일(390×844) 플레이테스트 — Playwright
====================================================
실제 브라우저에서 20 스테이지 검증, 스테이지 1 클리어, 저장/복구, 도구,
특수 기믹, 레이아웃(가로 스크롤·겹침)을 자동 확인한다.

    LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu python3 tools/playtest.py
"""

import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
GAME_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get("RUNEBREAK_SHOTS", "/workspace/runebreak-shots")
os.makedirs(SHOTS, exist_ok=True)

FAILS = []
NOTES = []


def check(cond, msg):
    if cond:
        print("  OK   %s" % msg)
    else:
        print("  FAIL %s" % msg)
        FAILS.append(msg)


def note(msg):
    NOTES.append(msg)
    print("  ..   %s" % msg)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=ROOT)
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def tile_center(page, tile_id):
    return page.evaluate("""(id) => {
        const t = RB.Engine.tile(id);
        const r = RB.UI.tileRect(t);
        const b = RB.UI.el.board.getBoundingClientRect();
        const sx = b.width / RB.UI.boardW, sy = b.height / RB.UI.boardH;
        return { x: b.left + (r.x + r.s/2) * sx, y: b.top + (r.y + r.s/2) * sy };
    }""", tile_id)


def wait_state(page, states=("PLAYING",), timeout=6000):
    page.wait_for_function(
        "(states) => states.includes(RB.Engine.state)",
        arg=list(states), timeout=timeout)


def play_stage(page, stage_id, max_moves=80, shot_prefix=None):
    """솔버가 알려 준 수를 실제 탭으로 두며 스테이지를 클리어한다."""
    for i in range(max_moves):
        st = page.evaluate("RB.Engine.state")
        if st == "WIN":
            return True
        if st == "FAIL":
            return False
        if st != "PLAYING":
            page.wait_for_timeout(120)
            continue
        move = page.evaluate("""() => {
            const r = RB.Solver.solve(RB.Engine.rs, {nodeLimit: 400000, timeLimit: 4000});
            return r.solved ? r.path[0] : null;
        }""")
        if move is None:
            note("stage %s: 솔버가 다음 수를 찾지 못함" % stage_id)
            return False
        before_moves = page.evaluate("RB.Engine.rs.moves")
        pt = tile_center(page, move)
        page.mouse.click(pt["x"], pt["y"])
        page.wait_for_function("(n) => RB.Engine.rs.moves > n || RB.Engine.state === 'WIN' || RB.Engine.state === 'FAIL'",
                               arg=before_moves, timeout=5000)
        page.wait_for_function("() => RB.Engine.state === 'PLAYING' || RB.Engine.state === 'WIN' || RB.Engine.state === 'FAIL'",
                               timeout=8000)
        if shot_prefix and i == 2:
            page.screenshot(path=os.path.join(SHOTS, shot_prefix + "-play.png"))
    return page.evaluate("RB.Engine.state") == "WIN"


def main():
    httpd, port = serve()
    base = "http://127.0.0.1:%d/games/runebreak/" % port
    print("serving", base)

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True, locale="ko-KR")
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: errors.append("console." + m.type + ": " + m.text) if m.type in ("error",) else None)
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))

        page.goto(base, wait_until="networkidle")
        page.wait_for_timeout(700)

        # ---------------------------------------------------------- 레이아웃
        print("\n[1] 선택 화면")
        check(page.evaluate("document.documentElement.scrollWidth") == 390,
              "가로 스크롤 없음 (scrollWidth=%s)" % page.evaluate("document.documentElement.scrollWidth"))
        check(page.locator(".stage-card").count() == 20, "스테이지 카드 20개")
        check(page.locator(".stage-card.locked").count() == 19, "잠긴 스테이지 19개")
        page.screenshot(path=os.path.join(SHOTS, "01-select.png"))

        # ---------------------------------------------------------- 스테이지 1
        print("\n[2] 스테이지 1 시작")
        page.locator('.stage-card[data-stage="1"]').click()
        page.wait_for_timeout(600)
        check(page.evaluate("RB.Engine.state") == "PLAYING", "PLAYING 상태")
        check(page.evaluate("document.documentElement.scrollWidth") == 390, "게임 화면 가로 스크롤 없음")

        boxes = page.evaluate("""() => {
            const ids = ['.game-hud', '#boardFrame', '.slot-row', '.tool-row'];
            const out = {};
            for (const s of ids) { const r = document.querySelector(s).getBoundingClientRect();
              out[s] = {top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height}; }
            return out;
        }""")
        hud, board, slots, tools = boxes[".game-hud"], boxes["#boardFrame"], boxes[".slot-row"], boxes[".tool-row"]
        check(hud["bottom"] <= board["top"] + 1, "HUD 와 보드 겹침 없음")
        check(board["bottom"] <= slots["top"] + 1, "보드와 슬롯 겹침 없음")
        check(slots["bottom"] <= tools["top"] + 1, "슬롯과 도구 겹침 없음")
        check(tools["bottom"] <= 844 + 1, "도구가 화면 안 (%s)" % round(tools["bottom"], 1))
        check(board["left"] >= 0 and board["right"] <= 390, "보드가 화면 폭 안 (%s~%s)" % (round(board["left"], 1), round(board["right"], 1)))
        page.screenshot(path=os.path.join(SHOTS, "02-stage1.png"))

        # 20 스테이지 전부 JS 솔버로 검증 (파이썬 검증기와 별개로 브라우저에서)
        print("\n[3] 브라우저 솔버로 20 스테이지 검증")
        res = page.evaluate("RB.debug.verifyAll()")
        bad = [r for r in res if not r["solved"]]
        check(not bad, "20/20 스테이지 클리어 경로 존재 (실패: %s)" % bad)

        # ---------------------------------------------------------- 도구
        print("\n[4] 도구: 힌트 · 되돌리기 · 사운드")
        hints_before = page.evaluate("RB.Engine.tools.hint")
        page.locator('[data-tool="hint"]').click()
        page.wait_for_timeout(300)
        hints_after = page.evaluate("RB.Engine.tools.hint")
        check(hints_after == hints_before - 1, "힌트 사용 (%d → %d)" % (hints_before, hints_after))
        check(page.evaluate("RB.Engine.hintTileId") is not None, "힌트 타일 지정")
        page.screenshot(path=os.path.join(SHOTS, "03-hint.png"))

        # 한 수 두고 되돌리기
        move = page.evaluate("RB.Solver.solve(RB.Engine.rs, {nodeLimit: 400000, timeLimit: 4000}).path[0]")
        before_remaining = page.evaluate("RB.Engine.remaining()")
        pt = tile_center(page, move)
        page.mouse.click(pt["x"], pt["y"])
        page.wait_for_function("() => RB.Engine.state === 'PLAYING'", timeout=5000)
        after_remaining = page.evaluate("RB.Engine.remaining()")
        check(after_remaining == before_remaining - 1, "유물 꺼내기 (%d → %d)" % (before_remaining, after_remaining))
        check(page.evaluate("RB.Engine.rs.inv.length") >= 1, "슬롯에 유물이 들어감")
        page.locator('[data-tool="undo"]').click()
        page.wait_for_timeout(300)
        check(page.evaluate("RB.Engine.remaining()") == before_remaining, "되돌리기로 복구")

        # 연타 방지: 같은 타일을 연속 6번 눌러도 한 번만 처리
        before_moves = page.evaluate("RB.Engine.rs.moves")
        pt = tile_center(page, move)
        for _ in range(6):
            page.mouse.click(pt["x"], pt["y"])
        page.wait_for_function("() => RB.Engine.state === 'PLAYING'", timeout=6000)
        page.wait_for_timeout(150)
        check(page.evaluate("RB.Engine.rs.moves") == before_moves + 1, "연타해도 한 번만 처리 (moves %d→%d)" % (before_moves, page.evaluate("RB.Engine.rs.moves")))
        page.locator('[data-tool="undo"]').click()
        page.wait_for_timeout(250)

        sounds = page.evaluate("RB.UI.progress.settings.sound")
        page.locator("#btnPause").click()
        page.wait_for_timeout(200)
        page.locator('[data-act="sound"]').click()
        page.wait_for_timeout(300)
        check(page.evaluate("RB.UI.progress.settings.sound") != sounds, "사운드 토글")
        page.locator('[data-act="sound"]').click()
        page.wait_for_timeout(200)
        page.locator('[data-act="resume"]').click()
        page.wait_for_timeout(200)

        # ---------------------------------------------------------- 클리어
        print("\n[5] 스테이지 1 클리어")
        ok = play_stage(page, 1, shot_prefix="04")
        page.wait_for_timeout(1200)
        check(ok, "스테이지 1 클리어(WIN)")
        check(page.locator("#modal").is_visible(), "결과 모달 표시")
        check(page.locator("#modal .star-row svg.on").count() >= 1, "별점 표시 (%d개)" % page.locator("#modal .star-row svg.on").count())
        page.screenshot(path=os.path.join(SHOTS, "05-win.png"))

        coins = page.evaluate("RB.UI.progress.coins")
        stars = page.evaluate("RB.UI.progress.stageStars['1'] || 0")
        check(coins > 0, "코인 지급 (%s)" % coins)
        check(stars >= 1, "별점 저장 (%s)" % stars)

        # ---------------------------------------------------------- 새로고침 복구
        print("\n[6] 새로고침 후 진행 복구")
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(900)
        check(page.locator('.stage-card[data-stage="1"]').get_attribute("class").find("done") >= 0, "스테이지 1 완료 표시")
        check(page.locator(".stage-card.locked").count() == 18, "스테이지 2 해금")
        check(page.evaluate("RB.UI.progress.coins") == coins, "코인 유지 (%s)" % page.evaluate("RB.UI.progress.coins"))
        quick = page.evaluate("JSON.parse(localStorage.getItem('rb.quick.v1'))")
        check(quick and quick["cleared"] >= 1, "포털 배지용 요약 저장")
        page.screenshot(path=os.path.join(SHOTS, "06-reload.png"))

        # ---------------------------------------------------------- 특수 기믹
        print("\n[7] 특수 기믹 (폭발·열쇠/봉인·얼음·무지개)")
        page.evaluate("() => { RB.UI.progress.unlockedStage = 20; RB.UI.renderSelect(); }")
        page.wait_for_timeout(200)

        # 폭발 룬 (11)
        page.evaluate("RB.UI.openStage(11)")
        page.wait_for_timeout(500)
        bomb_id = page.evaluate("""() => {
            const t = RB.Engine.rs.tiles.find(t => t.type === 'bomb' && RB.Rules.isAvailable(RB.Engine.rs, t));
            return t ? t.id : null;
        }""")
        check(bomb_id is not None, "폭발 룬이 선택 가능한 상태로 존재")
        if bomb_id is not None:
            before = page.evaluate("RB.Engine.remaining()")
            pt = tile_center(page, bomb_id)
            page.mouse.click(pt["x"], pt["y"])
            page.wait_for_function("() => RB.Engine.state === 'PLAYING'", timeout=6000)
            after = page.evaluate("RB.Engine.remaining()")
            check(after < before - 1, "폭발로 주변 유물 제거 (%d → %d)" % (before, after))
            check(page.evaluate("RB.Engine.rs.inv.length") == 0, "폭발 룬은 슬롯을 차지하지 않음")
            page.screenshot(path=os.path.join(SHOTS, "07-bomb.png"))

        # 폭발 도구 (11)
        page.wait_for_timeout(200)
        if page.evaluate("RB.Engine.state") == "PLAYING":
            before_bomb_tool = page.evaluate("RB.Engine.tools.bomb")
            page.locator('[data-tool="bomb"]').click()
            page.wait_for_timeout(120)
            check(page.locator('[data-tool="bomb"]').get_attribute("class").find("armed") >= 0, "폭발 도구 무장")
            target = page.evaluate("""() => {
                const st = RB.Engine.rs;
                const t = st.tiles.find(t => RB.Rules.isTargetable(st, t) && RB.Rules.BASE.indexOf(t.type) >= 0);
                return t ? t.id : null;
            }""")
            if target is not None:
                rem_before = page.evaluate("RB.Engine.remaining()")
                pt = tile_center(page, target)
                page.mouse.click(pt["x"], pt["y"])
                page.wait_for_function("() => RB.Engine.state === 'PLAYING'", timeout=6000)
                check(page.evaluate("RB.Engine.tools.bomb") == before_bomb_tool - 1, "폭발 도구 사용 횟수 차감")
                check(page.evaluate("RB.Engine.remaining()") < rem_before, "폭발 도구로 유물 제거")

        # 열쇠/봉인 (13)
        page.evaluate("RB.UI.openStage(13)")
        page.wait_for_timeout(500)
        sealed = page.evaluate("RB.Engine.rs.tiles.filter(t => t.seal && t.alive).length")
        check(sealed >= 2, "색상 봉인 %d개" % sealed)
        key_id = page.evaluate("""() => {
            const t = RB.Engine.rs.tiles.find(t => t.type === 'key' && RB.Rules.isAvailable(RB.Engine.rs, t));
            return t ? t.id : null;
        }""")
        if key_id is not None:
            pt = tile_center(page, key_id)
            page.mouse.click(pt["x"], pt["y"])
            page.wait_for_function("() => RB.Engine.state === 'PLAYING'", timeout=6000)
            opened = page.evaluate("RB.Engine.rs.tiles.filter(t => t.seal && t.sealOpen).length")
            check(opened >= 1, "열쇠 룬으로 봉인 %d개 해제" % opened)
            check(page.evaluate("RB.Engine.rs.inv.length") == 0, "열쇠 룬은 슬롯을 차지하지 않음")
            page.screenshot(path=os.path.join(SHOTS, "08-key.png"))
        else:
            note("열쇠 룬이 바로 선택 가능하지 않음(봉인 뒤) — 정상일 수 있음")

        # 얼음 (18)
        page.evaluate("RB.UI.openStage(18)")
        page.wait_for_timeout(500)
        ice_total = page.evaluate("RB.Engine.rs.tiles.filter(t => t.ice0 > 0).length")
        check(ice_total >= 2, "얼음 봉인 %d개" % ice_total)
        page.screenshot(path=os.path.join(SHOTS, "09-ice.png"))
        ok18 = play_stage(page, 18, max_moves=60)
        page.wait_for_timeout(900)
        check(ok18, "얼음 스테이지 클리어")

        # 무지개 (16)
        page.evaluate("RB.UI.openStage(16)")
        page.wait_for_timeout(500)
        rainbows = page.evaluate("RB.Engine.rs.tiles.filter(t => t.type === 'rainbow').length")
        check(rainbows >= 2, "무지개 수정 %d개" % rainbows)
        page.screenshot(path=os.path.join(SHOTS, "10-rainbow.png"))

        # ---------------------------------------------------------- 실패 조건
        print("\n[7b] 슬롯 7칸 실패와 되돌리기 복구")
        page.evaluate("RB.UI.fast = true")
        page.evaluate("RB.UI.openStage(10)")
        page.wait_for_timeout(200)
        filled = 0
        for _ in range(9):
            if page.evaluate("RB.Engine.state") != "PLAYING":
                break
            tid = page.evaluate("""() => {
                const st = RB.Engine.rs;
                const inv = st.inv.map(i => i.type);
                const cand = RB.Rules.isAvailable ? st.tiles.filter(t => RB.Rules.isAvailable(st, t) && RB.Rules.BASE.indexOf(t.type) >= 0) : [];
                const pick = cand.find(t => inv.indexOf(t.type) < 0) || cand[0];
                return pick ? pick.id : null;
            }""")
            if tid is None:
                break
            before = page.evaluate("RB.Engine.rs.moves")
            pt = tile_center(page, tid)
            page.mouse.click(pt["x"], pt["y"])
            page.wait_for_function("(n) => RB.Engine.rs.moves > n", arg=before, timeout=5000)
            page.wait_for_function("() => RB.Engine.state !== 'MOVING' && RB.Engine.state !== 'MATCHING' && RB.Engine.state !== 'RESOLVING'", timeout=8000)
            filled += 1
        page.wait_for_timeout(500)
        state = page.evaluate("RB.Engine.state")
        inv_len = page.evaluate("RB.Engine.rs.inv.length")
        check(state == "FAIL" or inv_len >= 7, "7칸이 차면 실패 (%s, inv=%d)" % (state, inv_len))
        if state == "FAIL":
            check(page.locator("#modal").is_visible(), "실패 모달 표시")
            page.screenshot(path=os.path.join(SHOTS, "11-fail.png"))
            undo_btn = page.locator('#modal [data-act="undo"]')
            check(undo_btn.count() == 1, "실패 모달에 되돌리기 버튼")
            undo_btn.click()
            page.wait_for_timeout(500)
            check(page.evaluate("RB.Engine.state") == "PLAYING", "되돌리기로 게임 복구")
            check(page.evaluate("RB.Engine.rs.inv.length") < 7, "슬롯이 다시 여유로움")
        page.evaluate("RB.UI.fast = false")

        # ---------------------------------------------------------- 가로 스크롤 (전 스테이지)
        print("\n[7c] 모든 스테이지 가로 스크롤/겹침")
        bad_scroll = []
        bad_overlap = []
        for sid in range(1, 21):
            page.evaluate("RB.UI.openStage(%d)" % sid)
            page.wait_for_timeout(90)
            sw = page.evaluate("document.documentElement.scrollWidth")
            if sw != 390:
                bad_scroll.append((sid, sw))
            ov = page.evaluate("""() => {
                const b = document.querySelector('#boardFrame').getBoundingClientRect();
                const s = document.querySelector('.slot-row').getBoundingClientRect();
                const t = document.querySelector('.tool-row').getBoundingClientRect();
                const h = document.querySelector('.game-hud').getBoundingClientRect();
                return h.bottom <= b.top + 1 && b.bottom <= s.top + 1 && s.bottom <= t.top + 1 && t.bottom <= 844 + 1;
            }""")
            if not ov:
                bad_overlap.append(sid)
        check(not bad_scroll, "20개 모두 가로 스크롤 없음 %s" % (bad_scroll[:3] if bad_scroll else ""))
        check(not bad_overlap, "20개 모두 HUD/보드/슬롯/도구 겹침 없음 %s" % (bad_overlap[:3] if bad_overlap else ""))
        page.evaluate("RB.UI.closeStage()")

        # ---------------------------------------------------------- 전체 스테이지 클리어
        print("\n[8] 20 스테이지 실제 플레이 클리어")
        page.evaluate("RB.UI.fast = true")
        cleared = 0
        for sid in range(1, 21):
            page.evaluate("RB.UI.openStage(%d)" % sid)
            page.wait_for_timeout(120)
            if play_stage(page, sid, max_moves=90):
                cleared += 1
            else:
                note("stage %d 실제 플레이 실패" % sid)
            page.wait_for_timeout(200)
        check(cleared == 20, "20/20 실제 탭으로 클리어 (%d)" % cleared)

        # ---------------------------------------------------------- 포털 카드
        print("\n[8b] 포털 카드와 연결")
        page.goto("http://127.0.0.1:%d/" % port, wait_until="networkidle")
        page.wait_for_timeout(1600)
        check(page.locator('.game-card[data-id="runebreak"]').count() == 1, "포털에 룬브레이크 카드")
        check(page.evaluate("document.querySelector('#gameCount').textContent").find("2") >= 0, "플레이 가능 2개 표시")
        check(page.evaluate("document.documentElement.scrollWidth") == 390, "포털 가로 스크롤 없음")
        page.screenshot(path=os.path.join(SHOTS, "12-portal.png"), full_page=True)
        badge = page.evaluate("document.querySelector('.game-card[data-id=\"runebreak\"] .badge') ? document.querySelector('.game-card[data-id=\"runebreak\"] .badge').textContent : ''")
        note("룬브레이크 카드 배지: %r" % badge)
        page.locator('.game-card[data-id="runebreak"]').click()
        page.wait_for_function("() => location.pathname.indexOf('/games/runebreak') >= 0", timeout=8000)
        page.wait_for_timeout(600)
        check(page.locator(".stage-card").count() == 20, "카드 클릭 → 룬브레이크 진입")
        page.screenshot(path=os.path.join(SHOTS, "13-from-portal.png"))

        # ---------------------------------------------------------- 작은 화면 · 데스크톱
        print("\n[8c] 다른 화면 크기 (360×640 · 데스크톱 마우스)")
        for vw, vh in [(360, 640), (1280, 900)]:
            page.set_viewport_size({"width": vw, "height": vh})
            page.wait_for_timeout(400)
            page.evaluate("RB.UI.openStage(1)")
            page.wait_for_timeout(400)
            sw = page.evaluate("document.documentElement.scrollWidth")
            fit = page.evaluate("""() => {
                const b = document.querySelector('#boardFrame').getBoundingClientRect();
                const s = document.querySelector('.slot-row').getBoundingClientRect();
                const t = document.querySelector('.tool-row').getBoundingClientRect();
                return { bw: Math.round(b.width), bh: Math.round(b.height), bottom: Math.round(t.bottom), sh: innerHeight };
            }""")
            check(sw <= vw, "%dx%d 가로 스크롤 없음 (%s)" % (vw, vh, sw))
            check(fit["bottom"] <= fit["sh"] + 1, "%dx%d 도구가 화면 안 (%s≤%s)" % (vw, vh, fit["bottom"], fit["sh"]))
            page.screenshot(path=os.path.join(SHOTS, "viewport-%dx%d.png" % (vw, vh)))
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(300)

        # ---------------------------------------------------------- 콘솔 오류
        print("\n[9] 콘솔 오류")
        real = [e for e in errors if "favicon" not in e.lower()]
        check(not real, "콘솔/페이지 오류 0건 %s" % (real[:4] if real else ""))

        browser.close()

    httpd.shutdown()
    print("\n" + "=" * 60)
    if FAILS:
        print("실패 %d건:" % len(FAILS))
        for f in FAILS:
            print(" -", f)
        return 1
    print("모든 검사 통과")
    return 0


if __name__ == "__main__":
    sys.exit(main())
