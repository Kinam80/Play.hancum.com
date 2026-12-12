#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
RUNEBREAK 모바일(390×844) E2E 플레이테스트 — Playwright
=======================================================
실제 브라우저에서 난이도 탭(Easy/Normal/Hard), 100스테이지 진입, 실제 탭 플레이·클리어,
저장/복구, 도구, 신규 기믹(순간이동·금속 핀·저주받은 상자·행동 제한), 레이아웃을 확인한다.

    LD_LIBRARY_PATH=/workspace/tmp-libs/root/lib python3 tools/playtest.py
"""

import functools
import http.server
import json
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
GAME_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get("RUNEBREAK_SHOTS", "/workspace/runebreak-shots")
os.makedirs(SHOTS, exist_ok=True)

CHROME = os.environ.get("RUNEBREAK_CHROME",
                        "/workspace/.cache/puppeteer/chrome/linux-158.0.8127.88/chrome-linux64/chrome")
if not os.path.exists(CHROME):
    CHROME = None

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


def shot(page, name):
    path = os.path.join(SHOTS, name)
    page.screenshot(path=path)
    return path


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=ROOT)
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


def tile_center(page, tile_id):
    return page.evaluate("""(id) => {
        const t = RB.Engine.tile(id);
        const r = RB.UI.tileRect(t);
        const b = RB.UI.el.board.getBoundingClientRect();
        const sx = b.width / RB.UI.boardW, sy = b.height / RB.UI.boardH;
        return { x: b.left + (r.x + r.s/2) * sx, y: b.top + (r.y + r.s/2) * sy };
    }""", tile_id)


def wait_playing(page, timeout=9000):
    page.wait_for_function("() => RB.Engine.state === 'PLAYING' || RB.Engine.state === 'WIN' || RB.Engine.state === 'FAIL'",
                           timeout=timeout)


def solve_path(page, limit=400000, ms=6000):
    return page.evaluate("""(o) => {
        const r = RB.Solver.solve(RB.Engine.rs, {nodeLimit: o.limit, timeLimit: o.ms});
        return r.solved ? r.path : null;
    }""", {"limit": limit, "ms": ms})


def play_stage(page, diff, no, shot_prefix=None, max_moves=90):
    """솔버가 찾은 순서를 실제 탭으로 두며 스테이지를 클리어한다."""
    page.evaluate("(a) => RB.UI.openStageAt(a[0], a[1])", [diff, no])
    page.wait_for_timeout(260)
    path = solve_path(page)
    if path is None:
        note("%s-%s: 솔버가 경로를 찾지 못함" % (diff, no))
        return False
    for i, tile_id in enumerate(path[:max_moves]):
        st = page.evaluate("RB.Engine.state")
        if st == "WIN":
            break
        if st == "FAIL":
            return False
        if st != "PLAYING":
            wait_playing(page)
            continue
        before = page.evaluate("RB.Engine.rs.moves")
        try:
            pt = tile_center(page, tile_id)
            page.mouse.click(pt["x"], pt["y"])
        except Exception:
            # 타일이 이미 사라졌으면(연출 지연) 남은 판을 다시 푼다
            path2 = solve_path(page)
            if not path2:
                return False
            pt = tile_center(page, path2[0])
            page.mouse.click(pt["x"], pt["y"])
        page.wait_for_function("(n) => RB.Engine.rs.moves > n || RB.Engine.state === 'WIN' || RB.Engine.state === 'FAIL'",
                               arg=before, timeout=6000)
        wait_playing(page)
        if shot_prefix and i == 1:
            shot(page, shot_prefix + "-play.png")
    page.wait_for_timeout(1100)
    return page.evaluate("RB.Engine.state") == "WIN"


def main():
    httpd, port = serve()
    base = "http://127.0.0.1:%d/games/runebreak/" % port
    print("serving", base)
    print("chrome", CHROME or "(playwright default)")

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True, locale="ko-KR")
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: errors.append("console." + m.type + ": " + m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))

        page.goto(base, wait_until="networkidle")
        page.wait_for_timeout(800)

        # ---------------------------------------------------------- 선택 화면
        print("\n[1] 선택 화면 · 난이도 탭")
        sw = page.evaluate("document.documentElement.scrollWidth")
        check(sw == 390, "가로 스크롤 없음 (scrollWidth=%s)" % sw)
        check(page.locator(".diff-tab").count() == 3, "난이도 탭 3개 (이지/노말/하드)")
        check(page.locator(".stage-card").count() == 100, "이지 스테이지 카드 100개")
        check(page.locator(".stage-card.locked").count() == 99, "잠긴 카드 99개")
        check(page.locator(".chapter").count() == 6, "챕터 6구간")
        shot(page, "01-select-easy.png")

        page.locator('.diff-tab[data-diff="normal"]').click()
        page.wait_for_timeout(250)
        check(page.evaluate("RB.UI.diff") == "normal", "노말 탭 선택")
        check(page.locator(".stage-card").count() == 100, "노말 카드 100개")
        check(page.locator(".stage-card.locked").count() == 99, "노말 잠금 독립(99)")
        shot(page, "02-select-normal.png")

        page.locator('.diff-tab[data-diff="hard"]').click()
        page.wait_for_timeout(250)
        check(page.evaluate("RB.UI.diff") == "hard", "하드 탭 선택")
        check(page.locator(".stage-card").count() == 100, "하드 카드 100개")
        shot(page, "03-select-hard.png")
        page.locator('.diff-tab[data-diff="easy"]').click()
        page.wait_for_timeout(200)

        # ---------------------------------------------------------- 스테이지 1
        print("\n[2] 이지 1 시작 · 레이아웃")
        page.locator('.stage-card[data-diff="easy"][data-stage="1"]').click()
        page.wait_for_timeout(600)
        check(page.evaluate("RB.Engine.state") == "PLAYING", "PLAYING 상태")
        check(page.evaluate("RB.UI.stage.no") == 1, "HUD 스테이지 번호 1")
        check(page.evaluate("RB.UI.diff") == "easy", "HUD 난이도 이지")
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
        check(tools["bottom"] <= 845, "도구가 화면 안 (%s)" % round(tools["bottom"], 1))
        check(board["left"] >= 0 and board["right"] <= 390, "보드가 화면 폭 안")
        check(page.evaluate("document.documentElement.scrollWidth") == 390, "게임 화면 가로 스크롤 없음")
        shot(page, "04-stage1.png")

        # ---------------------------------------------------------- 1판부터 난이도가 갈리는가
        print("\n[2b] 1스테이지 난이도 계단 (이지 < 노말 < 하드)")
        tier = {}
        for d in ("easy", "normal", "hard"):
            page.evaluate("RB.UI.openStageAt('%s', 1)" % d)
            page.wait_for_timeout(600)
            tier[d] = page.evaluate("""() => {
                const st = RB.UI.stage, ts = st.tiles;
                const kinds = {}; ts.forEach(t => kinds[t.t] = 1);
                const b = document.querySelector('#boardFrame').getBoundingClientRect();
                return { tiles: ts.length, kinds: Object.keys(kinds).length,
                         layers: new Set(ts.map(t => t.l || 0)).size,
                         seal: ts.filter(t => t.seal).length + ts.filter(t => (t.ice || 0) > 0).length,
                         gimmick: Object.keys(kinds).length,
                         sw: document.documentElement.scrollWidth,
                         inWidth: b.left >= 0 && b.right <= 390 };
            }""")
            page.screenshot(path=os.path.join(SHOTS, "04b-%s-1.png" % d))
        print("        ", tier)
        check(tier["easy"]["tiles"] < tier["normal"]["tiles"] < tier["hard"]["tiles"],
              "타일 수 이지 %d < 노말 %d < 하드 %d" % (tier["easy"]["tiles"], tier["normal"]["tiles"], tier["hard"]["tiles"]))
        check(tier["easy"]["kinds"] < tier["normal"]["kinds"] < tier["hard"]["kinds"],
              "룬 종류 이지 %d < 노말 %d < 하드 %d" % (tier["easy"]["kinds"], tier["normal"]["kinds"], tier["hard"]["kinds"]))
        check(tier["easy"]["layers"] < tier["normal"]["layers"] and tier["normal"]["layers"] >= 3,
              "층 수 이지 %d · 노말 %d" % (tier["easy"]["layers"], tier["normal"]["layers"]))
        check(tier["easy"]["seal"] == 0 and tier["normal"]["seal"] >= 3 and tier["hard"]["seal"] >= 5,
              "1판 봉인+얼음 이지 %d · 노말 %d · 하드 %d" % (tier["easy"]["seal"], tier["normal"]["seal"], tier["hard"]["seal"]))
        check(all(t["sw"] == 390 and t["inWidth"] for t in tier.values()), "세 난이도 1판 가로 넘침 없음")
        page.evaluate("RB.UI.openStageAt('easy', 1)")
        page.wait_for_timeout(500)

        # ---------------------------------------------------------- 도구
        print("\n[3] 도구: 힌트 · 되돌리기 · 사운드")
        hints_before = page.evaluate("RB.Engine.tools.hint")
        page.locator('[data-tool="hint"]').click()
        page.wait_for_timeout(400)
        check(page.evaluate("RB.Engine.tools.hint") == hints_before - 1, "힌트 사용")
        check(page.evaluate("RB.Engine.hintTileId") is not None, "힌트 타일 지정")
        shot(page, "05-hint.png")

        path = solve_path(page)
        before_remaining = page.evaluate("RB.Engine.remaining()")
        pt = tile_center(page, path[0])
        page.mouse.click(pt["x"], pt["y"])
        wait_playing(page)
        check(page.evaluate("RB.Engine.remaining()") == before_remaining - 1, "유물 꺼내기")
        page.locator('[data-tool="undo"]').click()
        page.wait_for_timeout(300)
        check(page.evaluate("RB.Engine.remaining()") == before_remaining, "되돌리기로 복구")

        sounds = page.evaluate("RB.UI.progress.settings.sound")
        page.locator("#btnPause").click()
        page.wait_for_timeout(200)
        page.locator('[data-act="sound"]').click()
        page.wait_for_timeout(250)
        check(page.evaluate("RB.UI.progress.settings.sound") != sounds, "사운드 토글")
        page.locator('[data-act="sound"]').click()
        page.wait_for_timeout(200)
        page.locator('[data-act="resume"]').click()
        page.wait_for_timeout(200)

        # ---------------------------------------------------------- 클리어
        print("\n[4] 이지 1 실제 탭으로 클리어")
        ok = play_stage(page, "easy", 1, shot_prefix="06")
        check(ok, "이지 1 클리어(WIN)")
        check(page.locator("#modal").is_visible(), "결과 모달 표시")
        stars = page.locator("#modal .star-row svg.on").count()
        check(stars >= 1, "별점 표시 (%d개)" % stars)
        shot(page, "07-win.png")
        coins = page.evaluate("RB.UI.progress.coins")
        check(coins > 0, "룬 조각 지급 (%s)" % coins)
        check(page.evaluate("RB.UI.progress.diffs.easy.stars['1'] || 0") >= 1, "이지 별점 저장")

        # ---------------------------------------------------------- 저장/복구
        print("\n[5] 새로고침 후 난이도별 진행 복구")
        page.locator('#modal [data-act="list"]').click()
        page.wait_for_timeout(300)
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(900)
        check(page.evaluate("RB.UI.progress.diffs.easy.unlocked") == 2, "이지 2 해금")
        check(page.evaluate("RB.UI.progress.diffs.normal.unlocked") == 1, "노말은 그대로 1 (독립 저장)")
        check(page.locator(".stage-card.done").count() == 1, "완료 카드 1개")
        quick = page.evaluate("JSON.parse(localStorage.getItem('rb.quick.v1'))")
        check(quick and quick["cleared"] >= 1 and quick.get("stars", 0) >= 1, "포털 배지 요약 저장")
        shot(page, "08-reload.png")

        # ---------------------------------------------------------- 신규 기믹
        print("\n[6] 기믹 확인 (폭발·열쇠·무지개·순간이동·얼음·핀·상자·행동 제한)")
        page.evaluate("() => { const p = RB.UI.progress.diffs; p.easy.unlocked = 100; p.normal.unlocked = 100; p.hard.unlocked = 100; RB.UI.renderSelect(); }")

        page.evaluate("RB.UI.openStageAt('easy', 11)")
        page.wait_for_timeout(400)
        check(page.evaluate("RB.Engine.rs.tiles.filter(t=>t.type==='bomb').length") >= 1, "easy-11 폭발 룬")
        shot(page, "09-bomb.png")

        page.evaluate("RB.UI.openStageAt('normal', 16)")
        page.wait_for_timeout(400)
        check(page.evaluate("RB.Engine.rs.tiles.filter(t=>t.type==='key').length") >= 1, "normal-16 열쇠 룬")
        check(page.evaluate("RB.Engine.rs.tiles.filter(t=>t.seal).length") >= 2, "normal-16 색상 봉인")

        page.evaluate("RB.UI.openStageAt('normal', 21)")
        page.wait_for_timeout(400)
        check(page.evaluate("RB.Engine.rs.tiles.filter(t=>t.type==='rainbow').length") >= 1, "normal-21 무지개 수정")
        shot(page, "10-rainbow.png")

        page.evaluate("RB.UI.openStageAt('normal', 46)")
        page.wait_for_timeout(400)
        tp = page.evaluate("""() => {
            const t = RB.Engine.rs.tiles.find(t => t.type === 'teleport');
            return t ? {id: t.id, swap: t.swap, avail: RB.Rules.isAvailable(RB.Engine.rs, t)} : null;
        }""")
        check(tp is not None, "normal-46 순간이동 룬")
        if tp:
            # 덮여 있으면 드러날 때까지 푼다 (순간이동 룬은 중반에 배치된다)
            guard = 0
            while tp and not tp["avail"] and guard < 40:
                guard += 1
                step = page.evaluate("""() => {
                    const st = RB.Engine.rs;
                    const r = RB.Solver.solve(st, {nodeLimit: 120000, timeLimit: 2500});
                    if (!r.solved || !r.path.length) return null;
                    const t = st.tiles[r.path[0]];
                    return { id: t.id, x: t.c, y: t.r };
                }""")
                if not step:
                    break
                pt = tile_center(page, step["id"])
                page.mouse.click(pt["x"], pt["y"])
                wait_playing(page)
                tp = page.evaluate("""() => {
                    const t = RB.Engine.rs.tiles.find(t => t.type === 'teleport');
                    return t ? {id: t.id, swap: t.swap, avail: RB.Rules.isAvailable(RB.Engine.rs, t)} : null;
                }""")
            check(tp is None or tp["avail"], "normal-46 순간이동 룬 선택 가능")
            inv_before = page.evaluate("RB.Engine.rs.inv.length")
            types_before = page.evaluate("(p) => [RB.Engine.rs.tiles[p[0]].type, RB.Engine.rs.tiles[p[1]].type]", tp["swap"])
            pt = tile_center(page, tp["id"])
            page.mouse.click(pt["x"], pt["y"])
            wait_playing(page)
            types_after = page.evaluate("(p) => [RB.Engine.rs.tiles[p[0]].type, RB.Engine.rs.tiles[p[1]].type]", tp["swap"])
            check(types_after[0] == types_before[1] and types_after[1] == types_before[0],
                  "순간이동으로 두 유물 자리 교환 (%s→%s)" % (types_before, types_after))
            check(page.evaluate("RB.Engine.rs.inv.length") == inv_before, "순간이동 룬은 슬롯을 차지하지 않음")
            check(not page.evaluate("RB.Engine.tile(%d).alive" % tp["id"]), "순간이동 룬은 보드에서 사라짐")
        shot(page, "11-teleport.png")
        ok_tp = play_stage(page, "normal", 47, shot_prefix="12")
        check(ok_tp, "순간이동 스테이지 클리어")

        page.evaluate("RB.UI.openStageAt('normal', 31)")
        page.wait_for_timeout(400)
        check(page.evaluate("RB.Engine.rs.tiles.filter(t=>t.ice0>0).length") >= 2, "normal-31 얼음 봉인")
        shot(page, "13-ice.png")

        page.evaluate("RB.UI.openStageAt('normal', 38)")
        page.wait_for_timeout(400)
        check(page.evaluate("RB.Engine.rs.tiles.filter(t=>t.type==='pin').length") >= 1, "normal-38 금속 핀")

        page.evaluate("RB.UI.openStageAt('normal', 41)")
        page.wait_for_timeout(400)
        check(page.evaluate("RB.Engine.rs.tiles.filter(t=>t.type==='chest').length") >= 1, "normal-41 저주받은 상자")
        shot(page, "14-chest.png")
        ok_chest = play_stage(page, "normal", 41, shot_prefix="15")
        check(ok_chest, "상자·핀 복합 스테이지 클리어")

        page.evaluate("RB.UI.openStageAt('hard', 61)")
        page.wait_for_timeout(400)
        lim = page.evaluate("RB.Engine.limit")
        check(lim and lim > 0, "hard-61 행동 제한 (%s)" % lim)
        check("남은 수" in page.evaluate("document.querySelector('#hudObjective').textContent"), "HUD 에 남은 수 표시")
        shot(page, "16-move-limit.png")

        # ---------------------------------------------------------- 100 스테이지
        print("\n[7] 각 난이도 100스테이지 진입 · 클리어")
        for diff in ("easy", "normal", "hard"):
            page.evaluate("RB.UI.closeStage()")
            page.wait_for_timeout(150)
            page.locator('.diff-tab[data-diff="%s"]' % diff).click()
            page.wait_for_timeout(200)
            card = page.locator('.stage-card[data-diff="%s"][data-stage="100"]' % diff)
            check(card.count() == 1 and "locked" not in (card.get_attribute("class") or ""), "%s 100스테이지 카드 열림" % diff)
            card.click()
            page.wait_for_timeout(500)
            check(page.evaluate("RB.UI.stage.no") == 100, "%s 100스테이지 진입" % diff)
            check(page.evaluate("document.documentElement.scrollWidth") == 390, "%s 100 가로 스크롤 없음" % diff)
            shot(page, "17-%s-100.png" % diff)
            ok100 = play_stage(page, diff, 100, shot_prefix="18-%s" % diff)
            check(ok100, "%s 100스테이지 실제 탭으로 클리어" % diff)
            page.wait_for_timeout(600)
            shot(page, "19-%s-100-win.png" % diff)

        # ---------------------------------------------------------- 브라우저 솔버 표본 검증
        print("\n[8] 브라우저 솔버 표본 검증 (난이도별 10개)")
        sample = page.evaluate("""() => {
            const out = [];
            for (const d of ['easy','normal','hard']) {
                for (const no of [1, 12, 23, 34, 45, 56, 67, 78, 89, 100]) {
                    const st = RB.UI.stageAt(d, no);
                    out.push({id: st.id, diff: d, no: no});
                }
            }
            return out;
        }""")
        bad = []
        for s in sample:
            r = page.evaluate("""(id) => {
                const st = RB.UI.stageById(id);
                const rs = RB.Rules.createState(st);
                const r = RB.Solver.solve(rs, {nodeLimit: 220000, timeLimit: 5000});
                return {solved: r.solved, ms: r.ms};
            }""", s["id"])
            if not r["solved"]:
                bad.append((s["diff"], s["no"]))
        check(not bad, "표본 30/30 클리어 경로 존재 %s" % (bad[:4] if bad else ""))

        # ---------------------------------------------------------- 포털
        print("\n[9] 포털 카드 배지")
        page.goto("http://127.0.0.1:%d/" % port, wait_until="networkidle")
        page.wait_for_timeout(1500)
        check(page.locator('.game-card[data-id="runebreak"]').count() == 1, "포털에 룬브레이크 카드")
        badge = page.evaluate("""() => { const b = document.querySelector('.game-card[data-id="runebreak"] .badge'); return b ? b.textContent.trim() : ''; }""")
        note("포털 배지: %r" % badge)
        check("스테이지" in badge, "포털 배지에 진행 표시")
        check(page.evaluate("document.documentElement.scrollWidth") == 390, "포털 가로 스크롤 없음")
        shot(page, "20-portal.png")
        page.locator('.game-card[data-id="runebreak"]').click()
        page.wait_for_function("() => location.pathname.indexOf('/games/runebreak') >= 0", timeout=8000)
        page.wait_for_timeout(600)
        check(page.locator(".diff-tab").count() == 3, "카드 클릭 → 룬브레이크 진입")

        # ---------------------------------------------------------- 화면 크기
        print("\n[10] 다른 화면 크기 (360×640 · 데스크톱 1280×900)")
        for vw, vh in [(360, 640), (1280, 900)]:
            page.set_viewport_size({"width": vw, "height": vh})
            page.wait_for_timeout(400)
            page.evaluate("() => { RB.UI.progress.diffs.easy.unlocked = 100; RB.UI.openStageAt('easy', 45); }")
            page.wait_for_timeout(500)
            sw = page.evaluate("document.documentElement.scrollWidth")
            fit = page.evaluate("""() => {
                const b = document.querySelector('#boardFrame').getBoundingClientRect();
                const s = document.querySelector('.slot-row').getBoundingClientRect();
                const t = document.querySelector('.tool-row').getBoundingClientRect();
                return { bw: Math.round(b.width), bh: Math.round(b.height), bottom: Math.round(t.bottom), sh: innerHeight };
            }""")
            check(sw <= vw, "%dx%d 가로 스크롤 없음 (%s)" % (vw, vh, sw))
            check(fit["bottom"] <= fit["sh"] + 1, "%dx%d 도구가 화면 안 (%s≤%s)" % (vw, vh, fit["bottom"], fit["sh"]))
            check(fit["bw"] > 100 and fit["bh"] > 100, "%dx%d 보드 크기 정상 (%sx%s)" % (vw, vh, fit["bw"], fit["bh"]))
            shot(page, "21-viewport-%dx%d.png" % (vw, vh))
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(300)
        page.evaluate("RB.UI.closeStage()")
        page.wait_for_timeout(200)
        shot(page, "22-select-final.png")

        # ---------------------------------------------------------- 이전 저장 마이그레이션
        print("\n[11] 예전 저장(schemaVersion 1) 마이그레이션")
        ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                   is_mobile=True, has_touch=True, locale="ko-KR")
        ctx2.add_init_script("""
            try {
                localStorage.setItem('rb.save.v1', JSON.stringify({
                    gameId: 'runebreak', schemaVersion: 1, currentStage: 3, unlockedStage: 4,
                    stageStars: { '1': 3, '2': 2 }, bestScores: { '1': 1450 },
                    coins: 96, settings: { sound: true },
                    lastSavedAt: '2026-12-10T08:00:00.000Z'
                }));
            } catch (e) {}
        """)
        p2 = ctx2.new_page()
        p2.goto(base, wait_until="networkidle")
        p2.wait_for_timeout(800)
        check(p2.evaluate("RB.UI.progress.diffs.easy.unlocked") == 4, "예전 unlockedStage → 이지 4 해금")
        check(p2.evaluate("RB.UI.progress.diffs.easy.stars['1']") == 3, "예전 별점 → 이지 1 별 3")
        check(p2.evaluate("RB.UI.progress.diffs.normal.unlocked") == 1, "노말은 새 진행으로 1")
        check(p2.evaluate("RB.UI.progress.coins") == 96, "코인 유지 (96)")
        check(p2.locator(".stage-card.done").count() == 2, "완료 카드 2개")
        p2.screenshot(path=os.path.join(SHOTS, "23-migrated.png"))
        ctx2.close()

        # ---------------------------------------------------------- 오류
        print("\n[12] 콘솔 오류")
        real = [e for e in errors if "favicon" not in e.lower()]
        check(not real, "console.error / pageerror 0건 %s" % (real[:4] if real else ""))

        browser.close()

    httpd.shutdown()
    print("\n" + "=" * 62)
    if FAILS:
        print("실패 %d건:" % len(FAILS))
        for f in FAILS:
            print(" -", f)
        return 1
    print("모든 검사 통과 — 스크린샷: %s" % SHOTS)
    return 0


if __name__ == "__main__":
    sys.exit(main())
