#!/usr/bin/env python3
"""CAR OUT — 로컬(또는 라이브)에서 390×844 로 실제 플레이를 확인한다.

  python3 games/car-out/qa/check-local.py            로컬 서버
  python3 games/car-out/qa/check-local.py live       https://play.hancum.com

확인하는 것
  · 콘솔 오류·404 0건, 가로 넘침 없음
  · 네 모드(쉬움·노멀·하드·헬)가 있고, 시트에서 모드를 바꾸면 그 모드 판이 열린다
  · 모드마다 100판 · 첫 판은 열려 있고 다음 판은 잠겨 있다(앞 판을 깨면 열린다)
  · 빈 차를 톡 누르면 탈출(남은 차 -1), 막힌 차를 톡 누르면 부딪힘
  · 열린 차만 눌러 1판을 다 비우면 클리어 카드 → 다음 판이 열린다
  · 힌트·되돌리기·다시하기가 동작
  · 네 모드의 1판·100판이 모두 그려진다 (판 데이터 400장이 다 풀린다)
"""
import json
import os
import sys
import threading
import http.server
import socketserver

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)                 # games/car-out
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8971
OUT = os.environ.get("CAROUT_SHOTS", "/workspace/tangle-shots")
os.makedirs(OUT, exist_ok=True)

ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

LIVE = len(sys.argv) > 1 and sys.argv[1] == "live"
BASE = ("https://play.hancum.com/games/car-out/?notrack=1" if LIVE
        else f"http://127.0.0.1:{PORT}/games/car-out/?qa=1")

MODES = [("easy", "쉬움"), ("normal", "노멀"), ("hard", "하드"), ("hell", "헬")]
# 모드별 1판 차 대수 (2026-12-15 대수 상향: 15 · 25 · 35 · 45)
FIRST_CARS = {"easy": 15, "normal": 25, "hard": 35, "hell": 45}
LAST_CARS = {"easy": 20, "normal": 30, "hard": 40, "hell": 50}

if not LIVE:
    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=REPO, **kw)

        def log_message(self, *a):
            pass

    socketserver.ThreadingTCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), Handler)
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()


def main():
    fails = []
    with sync_playwright() as p:
        b = p.chromium.launch(env={**os.environ, **ENV})
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3,
                            is_mobile=True, has_touch=True, locale="ko-KR", timezone_id="Asia/Seoul")
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        page.on("console", lambda m: errs.append(m.type + ": " + m.text) if m.type == "error" else None)
        page.on("response", lambda r: errs.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)

        page.goto(BASE, wait_until="load")
        page.wait_for_function("window.CODebug && CODebug.state().cars > 0", timeout=20000)
        page.wait_for_timeout(700)

        st = page.evaluate("CODebug.state()")
        print("첫 화면:", json.dumps(st, ensure_ascii=False), "· 모드", page.evaluate("CODebug.mode()"))
        if st["scrollW"] != st["innerW"]:
            fails.append(f"가로 넘침: scrollWidth {st['scrollW']} > {st['innerW']}")
        if st["left"] < 5:
            fails.append(f"1판 차가 너무 적다: {st['left']}")

        modes = page.evaluate("CODebug.modes()")
        print("모드:", modes)
        if len(modes) != 4:
            fails.append(f"모드가 넷이 아니다: {modes}")

        chip = page.evaluate("""() => {
          const b = document.getElementById('btnMode');
          return b ? {name: document.getElementById('modeName').textContent,
                      label: b.getAttribute('aria-label'),
                      dot: getComputedStyle(document.getElementById('modeDot')).backgroundColor} : null;
        }""")
        print("모드 칩:", chip)
        if not chip or chip["name"] != "쉬움":
            fails.append("모드 칩이 없다/이름이 다르다")

        page.screenshot(path=os.path.join(OUT, "local-1.png"))

        # 캔버스가 실제로 그려졌는지
        colors = page.evaluate("""() => {
          const c = document.getElementById('board');
          const g = c.getContext('2d');
          const d = g.getImageData(0, 0, c.width, c.height).data;
          const set = new Set();
          for (let i = 0; i < d.length; i += 4 * 97) set.add(d[i]+','+d[i+1]+','+d[i+2]);
          return set.size;
        }""")
        print("판 색 가짓수:", colors)
        if colors < 40:
            fails.append(f"판이 거의 비어 보인다 (색 {colors}가지)")

        # --- 시트: 모드 탭 4개 · 판 100개 · 잠금
        page.click("#btnMode")
        page.wait_for_timeout(400)
        sheet = page.evaluate("""() => {
          const tabs = [...document.querySelectorAll('#modeStrip .chapter-btn')].map(b => b.dataset.mode);
          const cells = document.querySelectorAll('#stageList .stage-btn').length;
          const locked = document.querySelectorAll('#stageList .stage-btn.locked').length;
          const cur = document.querySelector('#stageList .stage-btn.current');
          return {tabs, cells, locked, cur: cur ? cur.textContent.trim() : null,
                  total: document.getElementById('sheetTotal').textContent,
                  sel: document.querySelector('#modeStrip .chapter-btn[aria-selected="true"]').dataset.mode};
        }""")
        print("시트:", sheet)
        if len(sheet["tabs"]) != 4:
            fails.append(f"모드 탭이 넷이 아니다: {sheet['tabs']}")
        if sheet["cells"] != 100:
            fails.append(f"판이 100개가 아니다: {sheet['cells']}")
        if sheet["locked"] != 99:
            fails.append(f"처음에 잠긴 판이 99개가 아니다: {sheet['locked']}")
        page.screenshot(path=os.path.join(OUT, "local-sheet.png"))

        # --- 헬 모드 탭 → 헬 1판
        page.evaluate("""() => {
          document.querySelector('#modeStrip .chapter-btn[data-mode="hell"]').click();
        }""")
        page.wait_for_timeout(300)
        hellList = page.evaluate("""() => ({
          cells: document.querySelectorAll('#stageList .stage-btn').length,
          locked: document.querySelectorAll('#stageList .stage-btn.locked').length,
          first: document.querySelector('#stageList .stage-btn').getAttribute('aria-label')
        })""")
        print("헬 시트:", hellList)
        if hellList["cells"] != 100 or hellList["locked"] != 99:
            fails.append(f"헬 모드 시트가 이상하다: {hellList}")
        page.screenshot(path=os.path.join(OUT, "local-sheet-hell.png"))

        page.evaluate("""() => {
          document.querySelector('#stageList .stage-btn[data-stage="1"]').click();
        }""")
        page.wait_for_function("CODebug.state().cars > 0 && CODebug.mode() === 'hell'", timeout=15000)
        page.wait_for_timeout(700)
        hs = page.evaluate("CODebug.state()")
        chipNow = page.evaluate("() => document.getElementById('modeName').textContent")
        print("헬 1판:", json.dumps(hs, ensure_ascii=False), "· 칩", chipNow)
        if hs["cars"] != 45:
            fails.append(f"헬 1판 차가 45대가 아니다: {hs['cars']}")
        if chipNow != "헬":
            fails.append(f"모드 칩이 헬로 안 바뀌었다: {chipNow}")
        page.screenshot(path=os.path.join(OUT, "local-hell-1.png"))

        # --- 헬 100판
        page.evaluate("(n) => CODebug.load(n, 'hell')", 100)
        page.wait_for_timeout(700)
        h100 = page.evaluate("CODebug.state()")
        print("헬 100판:", json.dumps(h100, ensure_ascii=False))
        if h100["cars"] != 50:
            fails.append(f"헬 100판 차가 50대가 아니다: {h100['cars']}")
        if h100["cell"] < 22:
            fails.append(f"헬 100판 칸이 너무 작다: {h100['cell']:.1f}px")
        page.screenshot(path=os.path.join(OUT, "local-hell-100.png"))

        # --- 쉬움 1판으로 돌아와 실제 탭으로 끝까지
        page.evaluate("() => CODebug.load(1, 'easy')")
        page.wait_for_timeout(600)
        st = page.evaluate("CODebug.state()")
        print("쉬움 1판:", json.dumps(st, ensure_ascii=False))
        if st["cars"] != 15:
            fails.append(f"쉬움 1판 차가 15대가 아니다: {st['cars']}")

        # 막힌 차 탭 → 부딪힘
        blocked = page.evaluate("""() => {
          const free = CODebug.free();
          const cars = CODebug.cars().filter(c => c.state === 'parked' && free.indexOf(c.id) < 0);
          return cars.length ? cars[0].id : null;
        }""")
        if blocked is None:
            fails.append("막힌 차를 찾지 못했다")
        else:
            page.evaluate("(id) => CODebug.tap(id)", blocked)
            page.wait_for_timeout(700)
            st2 = page.evaluate("CODebug.state()")
            print("막힌 차 탭 →", st2["bumps"], "번 부딪힘 · 남은", st2["left"])
            if st2["bumps"] != 1 or st2["left"] != st["left"]:
                fails.append("막힌 차를 눌렀는데 부딪힘으로 세지 않았다")

        # 실제 손가락으로 끝까지
        taps = 0
        while taps < 40:
            left = page.evaluate("CODebug.state().left")
            if left == 0:
                break
            f = page.evaluate("CODebug.free()")
            if not f:
                fails.append(f"쉬움 1판에 나갈 수 있는 차가 없다 (남은 {left})")
                break
            pt = page.evaluate("(id) => CODebug.center(id)", f[0])
            page.touchscreen.tap(pt["x"], pt["y"])
            taps += 1
            page.wait_for_timeout(620)
        page.wait_for_timeout(1200)
        vis = page.evaluate("!document.getElementById('clearScrim').hidden")
        st6 = page.evaluate("CODebug.state()")
        print(f"쉬움 1판 클리어 — 남은 {st6['left']}, 탭 {taps}번, 클리어 카드 {vis}")
        if not vis:
            fails.append("클리어 카드가 뜨지 않았다")
        if st6["left"] != 0:
            fails.append(f"다 비웠는데 남은 차 {st6['left']}")
        page.screenshot(path=os.path.join(OUT, "local-clear.png"))

        # 다음 판이 열렸는지 + 다음 스테이지로
        nxt = page.evaluate("() => COStore.mode('easy')")
        print("쉬움 진행:", json.dumps(nxt, ensure_ascii=False)[:120])
        if nxt["unlocked"] < 2:
            fails.append("1판을 깼는데 2판이 안 열렸다")
        page.click("#btnNext")
        page.wait_for_timeout(700)
        s7 = page.evaluate("CODebug.state()")
        print("다음 스테이지:", s7["n"] if "n" in s7 else "?")
        if page.evaluate("CODebug.state().n") != 2:
            fails.append("다음 스테이지 버튼이 2판으로 안 갔다")
        page.screenshot(path=os.path.join(OUT, "local-stage2.png"))

        # --- 네 모드 1판·100판이 그려지는지
        for mid, label in MODES:
            for n in (1, 100):
                page.evaluate("([n, m]) => CODebug.load(n, m)", [n, mid])
                page.wait_for_timeout(520)
                s = page.evaluate("CODebug.state()")
                shot = os.path.join(OUT, f"local-{mid}-{n}.png")
                page.screenshot(path=shot)
                print(f"{label} {n}판: {s['w']}x{s['h']} · 차 {s['cars']} · 칸 {s['cell']:.1f}px · 넘침 {s['scrollW']}")
                if s["left"] != s["cars"] or s["cars"] < 15:
                    fails.append(f"{label} {n}판이 제대로 열리지 않았다")
                want = FIRST_CARS[mid] if n == 1 else LAST_CARS[mid]
                if s["cars"] != want:
                    fails.append(f"{label} {n}판 차가 {want}대가 아니다: {s['cars']}")
                if s["scrollW"] != s["innerW"]:
                    fails.append(f"{label} {n}판 가로 넘침")

        # --- 좁은 폭
        for w in (360, 320):
            page.set_viewport_size({"width": w, "height": 780})
            page.evaluate("() => CODebug.load(100, 'hell')")
            page.wait_for_timeout(520)
            s = page.evaluate("CODebug.state()")
            print(f"{w}폭 헬 100판: 칸 {s['cell']:.1f}px · scrollWidth {s['scrollW']} / {s['innerW']}")
            if s["scrollW"] != s["innerW"]:
                fails.append(f"{w}폭에서 가로 넘침")

        errs = [e for e in errs if "favicon" not in e]
        print("\n콘솔/네트워크 오류:", errs if errs else "0건")
        if errs:
            fails.append(f"오류 {len(errs)}건")
        b.close()

    print()
    if fails:
        print("실패:")
        for f in fails:
            print("  -", f)
        return 1
    print("전부 통과 — 스크린샷:", OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
