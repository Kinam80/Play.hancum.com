#!/usr/bin/env python3
"""CAR OUT — 로컬(또는 라이브)에서 390×844 로 실제 플레이를 확인한다.

  python3 games/car-out/qa/check-local.py            로컬 서버
  python3 games/car-out/qa/check-local.py live       https://play.hancum.com

확인하는 것
  · 콘솔 오류·404 0건, 가로 넘침 없음
  · 빈 차를 톡 누르면 탈출(남은 차 -1)
  · 막힌 차를 톡 누르면 부딪힘(부딪힘 +1, 남은 차 그대로)
  · 열린 차만 눌러 판을 다 비우면 클리어 카드
  · 힌트·되돌리기·다시하기가 동작
  · 8판 모두 첫 화면이 그려진다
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
OUT = "/workspace/work-car-out/shots"
os.makedirs(OUT, exist_ok=True)

LIVE = len(sys.argv) > 1 and sys.argv[1] == "live"
BASE = "https://play.hancum.com/games/car-out/?qa=1" if LIVE else f"http://127.0.0.1:{PORT}/games/car-out/?qa=1"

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
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                            is_mobile=True, has_touch=True, locale="ko-KR", timezone_id="Asia/Seoul")
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        page.on("console", lambda m: errs.append(m.type + ": " + m.text) if m.type == "error" else None)
        page.on("response", lambda r: errs.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)

        page.goto(BASE, wait_until="load")
        page.wait_for_function("window.CODebug && CODebug.state().cars > 0", timeout=15000)
        page.wait_for_timeout(700)

        st = page.evaluate("CODebug.state()")
        print("1판 상태:", json.dumps(st, ensure_ascii=False))
        if st["scrollW"] != st["innerW"]:
            fails.append(f"가로 넘침: scrollWidth {st['scrollW']} > {st['innerW']}")
        if st["left"] < 5:
            fails.append(f"1판 차가 너무 적다: {st['left']}")
        page.screenshot(path=os.path.join(OUT, "local-1.png"))

        # 캔버스에서 실제 차가 그려졌는지 (빈 화면이면 대부분 한 색)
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

        # --- 막힌 차를 눌러 본다
        blocked = page.evaluate("""() => {
          const st = CODebug.state(), free = CODebug.free();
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
            if st2["bumps"] != 1:
                fails.append("막힌 차를 눌렀는데 부딪힘으로 세지 않았다")
            if st2["left"] != st["left"]:
                fails.append("막힌 차가 탈출했다")
            page.screenshot(path=os.path.join(OUT, "local-bump.png"))

        # --- 빈 차를 눌러 탈출
        free = page.evaluate("CODebug.free()")
        page.evaluate("(id) => CODebug.tap(id)", free[0])
        page.wait_for_timeout(900)
        st3 = page.evaluate("CODebug.state()")
        print("빈 차 탭 → 남은", st3["left"])
        if st3["left"] != st["left"] - 1:
            fails.append("빈 차를 눌렀는데 탈출하지 않았다")
        page.screenshot(path=os.path.join(OUT, "local-exit.png"))

        # --- 힌트 · 되돌리기
        page.evaluate("CODebug.hint()")
        page.wait_for_timeout(300)
        st4 = page.evaluate("CODebug.state()")
        if st4["hints"] != st["hints"] - 1:
            fails.append("힌트가 줄지 않았다")
        page.screenshot(path=os.path.join(OUT, "local-hint.png"))

        page.evaluate("CODebug.undo()")
        page.wait_for_timeout(300)
        st5 = page.evaluate("CODebug.state()")
        print("되돌리기 → 남은", st5["left"], "· 되돌리기", st5["undo"])
        if st5["left"] != st3["left"] + 1:
            fails.append("되돌리기가 나간 차를 되돌리지 않았다")

        # --- 1판 끝까지 (열린 차만 실제 탭으로)
        page.evaluate("CODebug.load(1)")
        page.wait_for_timeout(500)
        taps = 0
        while taps < 40:
            left = page.evaluate("CODebug.state().left")
            if left == 0:
                break
            f = page.evaluate("CODebug.free()")
            if not f:
                fails.append(f"1판에 나갈 수 있는 차가 없다 (남은 {left})")
                break
            page.evaluate("(id) => CODebug.tap(id)", f[0])
            taps += 1
            page.wait_for_timeout(760)
        page.wait_for_timeout(900)
        vis = page.evaluate("!document.getElementById('clearScrim').hidden")
        st6 = page.evaluate("CODebug.state()")
        print(f"1판 클리어 — 남은 {st6['left']}, 탭 {taps}번, 클리어 카드 {vis}")
        if not vis:
            fails.append("클리어 카드가 뜨지 않았다")
        if st6["left"] != 0:
            fails.append(f"다 비웠는데 남은 차 {st6['left']}")
        page.screenshot(path=os.path.join(OUT, "local-clear.png"))

        # --- 8판 모두 그려지는지
        for n in range(1, 9):
            page.evaluate("(n) => { CODebug.load(n); }", n)
            page.wait_for_timeout(420)
            s = page.evaluate("CODebug.state()")
            shot = os.path.join(OUT, f"local-stage{n}.png")
            page.screenshot(path=shot)
            print(f"{n}판: {s['w']}x{s['h']} · 차 {s['cars']} · 칸 {s['cell']:.1f}px · 넘침 {s['scrollW']}")
            if s["left"] != s["cars"] or s["cars"] < 5:
                fails.append(f"{n}판이 제대로 열리지 않았다")
            if s["scrollW"] != s["innerW"]:
                fails.append(f"{n}판 가로 넘침")

        # --- 360·320 폭에서도 넘치지 않는지
        for w in (360, 320):
            page.set_viewport_size({"width": w, "height": 780})
            page.evaluate("CODebug.load(8)")
            page.wait_for_timeout(420)
            s = page.evaluate("CODebug.state()")
            print(f"{w}폭 8판: 칸 {s['cell']:.1f}px · scrollWidth {s['scrollW']} / {s['innerW']}")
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
