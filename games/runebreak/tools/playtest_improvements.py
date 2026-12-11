#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
RUNEBREAK — 3대 개선 검증 (연타 · 화면 복구 · 오디오)
=====================================================
    python3 tools/playtest_improvements.py

· 연타: 40ms 간격 4연타가 모두 등록되고, 같은 타일 더블탭은 한 번만.
· 화면 복구: visibilitychange(hidden→visible) + 뷰포트 변화 뒤 캔버스/버튼이
  찌그러지지 않고 잘리지 않는지 (비트맵 크기·CSS 크기·보드 사각형 비교).
· 오디오: 첫 제스처에서 AudioContext 가 열리고, 효과음 버퍼와 BGM 이 로드되어
  실제로 재생 중인지(버스 게인·source), 숨김에서 멈추고 복귀에 이어지는지.
"""

import functools
import http.server
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
SHOTS = os.environ.get("RUNEBREAK_SHOTS", "/workspace/runebreak-shots")
os.makedirs(SHOTS, exist_ok=True)

FAILS = []
CHROME = os.environ.get("RUNEBREAK_CHROME",
                        "/workspace/.cache/puppeteer/chrome/linux-158.0.8127.88/chrome-linux64/chrome")
if not os.path.exists(CHROME):
    CHROME = None


def check(cond, msg):
    print(("  OK   " if cond else "  FAIL ") + msg)
    if not cond:
        FAILS.append(msg)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=ROOT)
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, httpd.server_address[1]


TILE_XY = """(id) => {
    const t = RB.Engine.tile(id);
    const r = RB.UI.tileRect(t);
    const b = RB.UI.el.board.getBoundingClientRect();
    return { x: b.left + (r.x + r.s/2) * (b.width / RB.UI.boardW),
             y: b.top + (r.y + r.s/2) * (b.height / RB.UI.boardH) };
}"""

FOUR_TILES = """() => {
    const st = RB.Engine.rs;
    const free = st.tiles.filter(t => RB.Rules.isAvailable(st, t) && RB.Rules.BASE.indexOf(t.type) >= 0);
    // 서로 다른 종류 우선 (매칭으로 바로 사라지지 않게)
    const out = [];
    const used = {};
    for (const t of free) { if (!used[t.type]) { used[t.type] = 1; out.push(t.id); } }
    for (const t of free) { if (out.length >= 4) break; if (out.indexOf(t.id) < 0) out.push(t.id); }
    return out.slice(0, 4);
}"""


def layout_info(page):
    return page.evaluate("""() => {
        const cv = document.querySelector('#board');
        const r = cv.getBoundingClientRect();
        const fr = document.querySelector('#boardFrame').getBoundingClientRect();
        const slots = document.querySelector('.slot-row').getBoundingClientRect();
        const tools = document.querySelector('.tool-row').getBoundingClientRect();
        return {
          cssW: Math.round(r.width), cssH: Math.round(r.height),
          bmpW: cv.width, bmpH: cv.height,
          wantBmpW: Math.round(RB.UI.boardW * RB.UI.dpr),
          wantBmpH: Math.round(RB.UI.boardH * RB.UI.dpr),
          boardW: Math.round(RB.UI.boardW), boardH: Math.round(RB.UI.boardH),
          frameW: Math.round(fr.width), frameH: Math.round(fr.height),
          frameLeft: Math.round(fr.left), frameRight: Math.round(fr.right),
          toolsBottom: Math.round(tools.bottom), slotsTop: Math.round(slots.top),
          scrollW: document.documentElement.scrollWidth,
          vh: innerHeight,
          fxW: document.querySelector('#fx').width,
          dpr: RB.UI.dpr
        };
    }""")


def main():
    httpd, port = serve()
    base = "http://127.0.0.1:%d/games/runebreak/" % port

    with sync_playwright() as pw:
        browser = (pw.chromium.launch(executable_path=CHROME, args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
                   if CHROME else pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"]))
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True, locale="ko-KR")
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: errors.append("console." + m.type + ": " + m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))

        page.goto(base, wait_until="networkidle")
        page.wait_for_timeout(700)
        page.locator('.stage-card[data-stage="1"]').click()
        page.wait_for_timeout(500)
        check(page.evaluate("RB.Engine.state") == "PLAYING", "스테이지 1 PLAYING")

        # ---------------------------------------------------------- 1) 4연타
        print("\n[1] 40ms 간격 4연타")
        page.evaluate("RB.UI.fast = false")
        ids = page.evaluate(FOUR_TILES)
        check(len(ids) == 4, "연타할 타일 4개 확보 (%s)" % ids)
        before_moves = page.evaluate("RB.Engine.rs.moves")
        pts = [page.evaluate(TILE_XY, i) for i in ids]
        for pt in pts:
            page.mouse.click(pt["x"], pt["y"])
            page.wait_for_timeout(40)
        page.wait_for_timeout(900)
        moves = page.evaluate("RB.Engine.rs.moves")
        check(moves == before_moves + 4, "4연타 전부 등록 (moves %d→%d)" % (before_moves, moves))

        # 슬롯에 중복 없이 들어갔는지 (uid 기준)
        inv = page.evaluate("RB.Engine.rs.inv.map(i => i.uid)")
        check(len(inv) == len(set(inv)), "슬롯에 중복 유물 없음 (%s)" % inv)
        picked = page.evaluate("(ids) => ids.every(id => !RB.Engine.tile(id).alive)", ids)
        check(picked, "4개 타일 모두 집힘")
        check(page.evaluate("RB.UI.pendingCount") == 0, "비행 중인 유물 0 (안정 상태)")
        alive = page.evaluate("RB.Engine.state")
        check(alive in ("PLAYING",), "연타 후 PLAYING 복귀 (%s)" % alive)
        page.screenshot(path=os.path.join(SHOTS, "imp-01-rapid4.png"))

        # 연타 중 화면이 끊기지 않는지: 연출 시간 동안에도 입력이 살아 있는지
        page.evaluate("RB.UI.openStage(1)")
        page.wait_for_timeout(300)
        ids = page.evaluate(FOUR_TILES)
        pts = [page.evaluate(TILE_XY, i) for i in ids]
        before = page.evaluate("RB.Engine.rs.moves")
        for pt in pts[:3]:
            page.mouse.click(pt["x"], pt["y"])
            page.wait_for_timeout(40)
        st_mid = page.evaluate("RB.Engine.state")
        page.mouse.click(pts[3]["x"], pts[3]["y"])
        page.wait_for_timeout(80)
        check(page.evaluate("RB.Engine.rs.moves") == before + 4,
              "첫 유물이 날아가는 중(MOVING=%s)에도 4번째 탭 등록" % st_mid)

        # ---------------------------------------------------------- 2) 같은 타일 더블탭
        print("\n[2] 같은 타일 더블탭")
        page.evaluate("RB.UI.openStage(1)")
        page.wait_for_timeout(300)
        tid = page.evaluate("""() => {
            const st = RB.Engine.rs;
            const t = st.tiles.filter(t => RB.Rules.isAvailable(st, t) && RB.Rules.BASE.indexOf(t.type) >= 0)
              .sort((a,b) => b.l - a.l)[0];
            return t ? t.id : null;
        }""")
        pt = page.evaluate(TILE_XY, tid)
        before = page.evaluate("RB.Engine.rs.moves")
        for _ in range(6):
            page.mouse.click(pt["x"], pt["y"])
            page.wait_for_timeout(30)
        page.wait_for_timeout(900)
        check(page.evaluate("RB.Engine.rs.moves") == before + 1,
              "같은 타일 6연타 → 1회만 처리 (moves %d→%d)" % (before, page.evaluate("RB.Engine.rs.moves")))

        # ---------------------------------------------------------- 3) 화면 복구
        print("\n[3] 전화/앱 전환 복귀 레이아웃")
        page.evaluate("RB.UI.openStage(6)")
        page.wait_for_timeout(400)
        before_info = layout_info(page)
        check(before_info["bmpW"] == before_info["wantBmpW"] and before_info["bmpH"] == before_info["wantBmpH"],
              "캔버스 비트맵 = 보드 크기×dpr (%dx%d)" % (before_info["bmpW"], before_info["bmpH"]))

        # hidden → visible (Android 는 복귀 직후 innerHeight/visualViewport 가 늦게 확정된다)
        page.evaluate("""() => {
            Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
            Object.defineProperty(document, 'hidden', { value: true, configurable: true });
            document.dispatchEvent(new Event('visibilitychange'));
        }""")
        page.wait_for_timeout(120)
        page.evaluate("""() => {
            Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
            Object.defineProperty(document, 'hidden', { value: false, configurable: true });
            document.dispatchEvent(new Event('visibilitychange'));
            window.dispatchEvent(new Event('pageshow'));
            window.dispatchEvent(new Event('focus'));
        }""")
        page.wait_for_timeout(700)
        after = layout_info(page)
        check(after["bmpW"] == after["wantBmpW"] and after["bmpH"] == after["wantBmpH"],
              "복귀 후 캔버스 비트맵 정합 (%dx%d == %dx%d)" % (after["bmpW"], after["bmpH"], after["wantBmpW"], after["wantBmpH"]))
        check(abs(after["cssW"] - after["boardW"]) <= 1 and abs(after["cssH"] - after["boardH"]) <= 1,
              "캔버스 CSS 크기 = 보드 크기 (%s x %s)" % (after["cssW"], after["cssH"]))
        check(abs(after["frameW"] - after["boardW"]) <= 2, "보드 프레임이 캔버스를 감쌈 (%s vs %s)" % (after["frameW"], after["boardW"]))
        check(after["toolsBottom"] <= after["vh"] + 1, "도구 버튼이 화면 안 (%s≤%s)" % (after["toolsBottom"], after["vh"]))
        check(after["slotsTop"] >= 0 and after["frameRight"] <= 390, "가로 넘침 없음 (right=%s)" % after["frameRight"])
        check(after["scrollW"] == 390, "scrollWidth 390 (%s)" % after["scrollW"])
        check(after["fxW"] == round(390 * after["dpr"]), "효과 캔버스 폭 = 뷰포트 (%s)" % after["fxW"])
        page.screenshot(path=os.path.join(SHOTS, "imp-02-resume.png"))

        # 캔버스 컨텍스트 상태가 초기화된 상황(백그라운드 복귀) 흉내
        page.evaluate("RB.UI.ctx.setTransform(1,0,0,1,0,0); RB.UI.renderBoard()")
        m = page.evaluate("() => { const t = RB.UI.ctx.getTransform(); return [t.a, t.d]; }")
        check(abs(m[0] - before_info["dpr"]) < 0.01 and abs(m[1] - before_info["dpr"]) < 0.01,
              "컨텍스트 변환이 초기화돼도 renderBoard 가 dpr 변환을 복원 (%s)" % [round(v, 2) for v in m])
        page.evaluate("document.querySelector('#board').width = 120")
        page.wait_for_timeout(1300)
        healed = layout_info(page)
        check(healed["bmpW"] == healed["wantBmpW"], "캔버스 비트맵이 어긋나면 자가 복구 (%s→%s)" % (120, healed["bmpW"]))

        # 뷰포트가 늦게 줄어드는 상황 (주소창/키보드)
        page.set_viewport_size({"width": 390, "height": 760})
        page.wait_for_timeout(550)
        small = layout_info(page)
        check(small["toolsBottom"] <= small["vh"] + 1 and small["bmpW"] == small["wantBmpW"],
              "뷰포트 축소 후에도 잘림·찌그러짐 없음 (%s≤%s)" % (small["toolsBottom"], small["vh"]))
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(550)

        # ---------------------------------------------------------- 4) 오디오
        print("\n[4] 오디오 (효과음·BGM)")
        page.evaluate("RB.UI.openStage(1)")
        page.wait_for_timeout(300)
        # init() 은 첫 제스처에서 이미 호출됐다. 버퍼 로딩을 잠시 기다린다.
        page.wait_for_function("() => RB.Audio.status().buffers.indexOf('bgm') >= 0", timeout=8000)
        st = page.evaluate("RB.Audio.status()")
        check(st["ctx"], "AudioContext 열림 (%s)" % st["state"])
        for need in ["pick", "drop", "match", "seal", "bomb", "win", "fail", "tap", "combo", "ice", "error", "stones", "metal"]:
            check(need in st["buffers"], "효과음 로드: %s" % need)
        check("bgm" in st["buffers"], "BGM 로드")
        check(st["music"], "BGM 재생 중")
        page.wait_for_timeout(1200)
        st = page.evaluate("RB.Audio.status()")
        check(st["musicGain"] > 0.2, "BGM 게인이 올라감 (%s)" % round(st["musicGain"], 3))

        # 실제로 소리가 흐르는지: AnalyserNode 로 RMS 측정
        page.evaluate("""() => {
            const A = RB.Audio;
            A._an = A.ctx.createAnalyser(); A._an.fftSize = 2048;
            A.master.connect(A._an);
        }""")
        page.wait_for_timeout(700)
        rms = page.evaluate("""() => {
            const A = RB.Audio, an = A._an;
            const buf = new Float32Array(an.fftSize); an.getFloatTimeDomainData(buf);
            let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i]*buf[i];
            return Math.sqrt(s / buf.length);
        }""")
        check(rms > 0.002, "BGM 이 실제로 소리를 냄 (RMS %.4f)" % rms)

        # 효과음 재생 시 마스터에 신호가 실리는지
        page.evaluate("RB.Audio.play('match')")
        page.wait_for_timeout(90)
        rms2 = page.evaluate("""() => {
            const A = RB.Audio, an = A._an;
            const buf = new Float32Array(an.fftSize); an.getFloatTimeDomainData(buf);
            let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i]*buf[i];
            return Math.sqrt(s / buf.length);
        }""")
        check(rms2 > 0.002, "효과음이 마스터 버스로 출력 (RMS %.4f)" % rms2)

        # 숨김 → BGM 정지/서스펜드, 복귀 → 재개
        page.evaluate("RB.Audio.hide()")
        page.wait_for_timeout(700)
        hidden_state = page.evaluate("() => ({ st: RB.Audio.ctx.state, g: RB.Audio.musicBus.gain.value })")
        check(hidden_state["st"] == "suspended" or hidden_state["g"] < 0.05,
              "숨김 시 BGM 정지 (%s, gain %.2f)" % (hidden_state["st"], hidden_state["g"]))
        page.evaluate("RB.Audio.show()")
        page.wait_for_timeout(1800)
        shown = page.evaluate("() => ({ st: RB.Audio.ctx.state, g: RB.Audio.musicBus.gain.value })")
        check(shown["st"] == "running" and shown["g"] > 0.2, "복귀 시 BGM 재개 (%s, gain %.2f)" % (shown["st"], shown["g"]))

        # 무음 토글
        page.evaluate("RB.UI.toggleSound()")
        page.wait_for_timeout(300)
        muted = page.evaluate("() => ({ m: RB.Audio.muted, g: RB.Audio.master.gain.value })")
        check(muted["m"] and muted["g"] < 0.02, "무음 토글 → 마스터 0 (%s)" % round(muted["g"], 3))
        page.evaluate("RB.UI.toggleSound()")
        page.wait_for_timeout(300)
        unmuted = page.evaluate("() => ({ m: RB.Audio.muted, g: RB.Audio.master.gain.value })")
        check(not unmuted["m"] and unmuted["g"] > 0.5, "소리 켜기 복원 (%s)" % round(unmuted["g"], 3))

        # 새 소리 이름이 옛 전자음이 아닌지(파일 기반인지) — play 가 버퍼를 쓰는지 확인
        check(page.evaluate("!!RB.Audio.buffers.pick && RB.Audio.buffers.pick.duration > 0.05"),
              "pick 은 샘플 버퍼(실제 녹음)")

        # ---------------------------------------------------------- 5) 20 스테이지 클리어 (연타 로직 회귀)
        print("\n[5] 20 스테이지 실제 탭 클리어")
        page.evaluate("RB.UI.fast = true")
        cleared = 0
        for sid in range(1, 21):
            page.evaluate("RB.UI.openStage(%d)" % sid)
            page.wait_for_timeout(120)
            for _ in range(90):
                stt = page.evaluate("RB.Engine.state")
                if stt == "WIN":
                    cleared += 1
                    break
                if stt == "FAIL":
                    break
                if stt == "PLAYING":
                    mv = page.evaluate("RB.Solver.solve(RB.Engine.rs, {nodeLimit: 400000, timeLimit: 4000}).path[0]")
                    if mv is None:
                        break
                    b = page.evaluate("RB.Engine.rs.moves")
                    pt = page.evaluate(TILE_XY, mv)
                    page.mouse.click(pt["x"], pt["y"])
                    page.wait_for_function("(n) => RB.Engine.rs.moves > n || ['WIN','FAIL'].includes(RB.Engine.state)",
                                           arg=b, timeout=5000)
                page.wait_for_timeout(40)
            page.wait_for_timeout(150)
        check(cleared == 20, "20/20 클리어 (%d)" % cleared)
        page.evaluate("RB.UI.fast = false")

        # ---------------------------------------------------------- 6) 오류
        print("\n[6] 콘솔 오류")
        real = [e for e in errors if "favicon" not in e.lower()]
        check(not real, "콘솔/페이지 오류 0건 %s" % (real[:5] if real else ""))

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
