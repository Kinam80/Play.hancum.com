#!/usr/bin/env python3
"""Comprehensive QA for spot-diff (local server or live).
Usage: qa.py [live]
Checks:
  - home: 4 mode tabs, 3 stage cards each, thumbnails render, scrollWidth == innerW
  - all 12 stages: start via UI, tap every diff with real touch (alternating A/B), clear modal, Next button
  - wrong taps -> hearts drop, fail modal; restart works
  - hint -> ring appears, hint count drops
  - zoom view -> pan + tap diff inside zoom works
  - layout at 390x844 / 360x640 / 320x568: no horizontal overflow, panels inside viewport
  - screenshots saved to /workspace/work-spot-diff/live or shots dir
"""
import os, sys, json, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8942
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}
LIVE = len(sys.argv) > 1 and sys.argv[1] == "live"
OUT = sys.argv[2] if len(sys.argv) > 2 else os.environ.get("SPOTDIFF_SHOTS", "/workspace/spot-diff-shots")
os.makedirs(OUT, exist_ok=True)
URL = "https://play.hancum.com/games/spot-diff/?notrack=1" if LIVE else f"http://127.0.0.1:{PORT}/games/spot-diff/?qa=1"

if not LIVE:
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=REPO, **kw)
        def log_message(self, *a):
            pass
    socketserver.TCPServer.allow_reuse_address = True
    httpd = http.server.HTTPServer(("127.0.0.1", PORT), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

MODES = ["easy", "normal", "hard", "hell"]
EXPECT = {"easy": (3, 5, 3), "normal": (5, 4, 3), "hard": (7, 3, 2), "hell": (10, 2, 1)}
fails = []

def check(cond, label, detail=""):
    tag = "PASS" if cond else "FAIL"
    if not cond:
        fails.append(label + " " + detail)
    print(f"  [{tag}] {label}" + (f" — {detail}" if detail and not cond else ""))

def main():
    import time
    with sync_playwright() as p:
        b = None; ctx = None; pg = None
        for attempt in range(8):
            try:
                b = p.chromium.launch(env={**os.environ, **ENV}, args=["--single-process", "--no-zygote", "--disable-gpu", "--disable-dev-shm-usage"])
                ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                    is_mobile=True, has_touch=True, locale="ko-KR", timezone_id="Asia/Seoul")
                pg = ctx.new_page()
                break
            except Exception as ex:
                print("  (launch retry", attempt, str(ex)[:70], ")")
                try:
                    if b: b.close()
                except Exception: pass
                time.sleep(4)
        if pg is None:
            raise SystemExit("chromium launch failed repeatedly")
        errs = []
        hits = []
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        pg.on("response", lambda r: errs.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)
        pg.on("request", lambda r: hits.append(r.url) if "/hit/" in r.url else None)

        pg.goto(URL, wait_until="load")
        pg.evaluate("__SD && __SD.clearSave && __SD.clearSave()")
        pg.reload(wait_until="load")
        pg.wait_for_function("window.__SD && document.querySelectorAll('.mode-tab').length === 4", timeout=15000)
        pg.wait_for_timeout(400)

        print("== 홈 화면 ==")
        st = pg.evaluate("__SD.state()")
        check(st["scrollW"] == st["innerW"] == 390, "홈 가로 넘침 없음", f"{st['scrollW']} vs {st['innerW']}")
        for m in MODES:
            pg.click(f'.mode-tab[data-mode="{m}"]')
            pg.wait_for_timeout(120)
            cards = pg.locator(".stage-card").count()
            check(cards == 3, f"{m} 스테이지 카드 3개", str(cards))
            svg_shapes = pg.evaluate("document.querySelectorAll('.stage-thumb svg *').length")
            check(svg_shapes > 50, f"{m} 썸네일 그림 렌더", str(svg_shapes))
            if m == "hell":
                pg.screenshot(path=f"{OUT}/01_home_hell.png")
        pg.click('.mode-tab[data-mode="easy"]')
        pg.wait_for_timeout(120)
        pg.screenshot(path=f"{OUT}/00_home_easy.png")

        print("== 12 스테이지 실제 터치 클리어 ==")
        metrics = {}
        for m in MODES:
            pg.evaluate("__SD.home()")
            pg.wait_for_timeout(100)
            pg.click(f'.mode-tab[data-mode="{m}"]')
            pg.wait_for_timeout(120)
            for idx in range(3):
                if idx == 0:
                    pg.click('.stage-card[data-idx="0"]')
                pg.wait_for_timeout(420)
                st = pg.evaluate("__SD.state()")
                diffs = pg.evaluate("__SD.diffs()")
                it = pg.evaluate("__SD.items()")
                exp_n, exp_ch, exp_h = EXPECT[m]
                check(st["mode"] == m and st["idx"] == idx and st["total"] == exp_n, f"{m}#{idx+1} 시작", json.dumps(st, ensure_ascii=False))
                check(st["maxChances"] == exp_ch and st["maxHints"] == exp_h, f"{m}#{idx+1} 기회/힌트 {exp_ch}/{exp_h}", f"{st['maxChances']}/{st['maxHints']}")
                check(st["scrollW"] == st["innerW"], f"{m}#{idx+1} 가로 넘침 없음", f"{st['scrollW']} vs {st['innerW']}")
                pa, pb = st["panelA"], st["panelB"]
                check(pa["w"] > 300 and pa["y"] >= 90 and pb["y"] + pb["h"] <= 844 - 60, f"{m}#{idx+1} 두 그림이 화면 안에", f"A{pa} B{pb}")
                metrics[f"{m}#{idx+1}"] = {
                    "title": st["title"], "diffs": len(diffs), "items": it["items"], "bgShapes": it["bgShapes"],
                    "tiers": {t: sum(1 for d in diffs if d["tier"] == t) for t in (1, 2, 3, 4)},
                    "kinds": sorted(set(d["kind"] for d in diffs)),
                    "avgR": round(sum(d["r"] for d in diffs) / len(diffs), 1),
                    "list": [{"id": d["id"], "tier": d["tier"], "kind": d["kind"], "desc": d["desc"]} for d in diffs],
                }
                if idx == 0:
                    pg.screenshot(path=f"{OUT}/02_{m}_start.png")
                for i, d in enumerate(diffs):
                    panel = "b" if i % 2 == 0 else "a"
                    pos = pg.evaluate(f"__SD.screenPos({i}, '{panel}')")
                    pg.touchscreen.tap(pos["x"], pos["y"])
                    pg.wait_for_timeout(140)
                    if idx == 0 and i == 0:
                        pg.screenshot(path=f"{OUT}/03_{m}_found1.png")
                pg.wait_for_timeout(500)
                st2 = pg.evaluate("__SD.state()")
                check(st2["found"] == exp_n, f"{m}#{idx+1} 모든 차이 터치로 찾음", f"{st2['found']}/{exp_n}")
                check(st2["mistakes"] == 0, f"{m}#{idx+1} 오답 0", str(st2["mistakes"]))
                pg.wait_for_timeout(800)
                vis = pg.evaluate("!document.getElementById('resultModal').hidden")
                check(vis, f"{m}#{idx+1} 클리어 카드 표시")
                if idx == 0 and m in ("hard", "hell"):
                    pg.screenshot(path=f"{OUT}/04_{m}_clear.png")
                if idx < 2:
                    pg.click("#btnNext")
                    pg.wait_for_timeout(450)
                    st3 = pg.evaluate("__SD.state()")
                    check(st3["idx"] == idx + 1 and st3["screen"] == "play", f"{m}#{idx+2} 다음 스테이지 버튼", json.dumps(st3, ensure_ascii=False))
                    # remove the auto-started stage from next iteration by restarting? we continue loop; start was done by button
                else:
                    pg.screenshot(path=f"{OUT}/05_{m}_last_clear.png")
                    pg.click("#btnToList")
                    pg.wait_for_timeout(300)
                    st3 = pg.evaluate("__SD.state()")
                    check(st3["screen"] == "home", f"{m} 마지막 스테이지 → 목록으로")
                    cleared = pg.locator(".stage-card .chip.cleared").count()
                    check(cleared == 3, f"{m} 홈에 클리어 3개 표시", str(cleared))

        print("== 오답 · 실패 · 다시 도전 ==")
        pg.click('.mode-tab[data-mode="easy"]')
        pg.wait_for_timeout(120)
        pg.click('.stage-card[data-idx="1"]')
        pg.wait_for_timeout(450)
        st = pg.evaluate("__SD.state()")
        # tap a spot far from all diffs: center-bottom left corner of panel A
        pa = st["panelA"]
        wx, wy = pa["x"] + 30, pa["y"] + pa["h"] - 22
        for k in range(5):
            pg.touchscreen.tap(wx, wy)
            pg.wait_for_timeout(160)
        st = pg.evaluate("__SD.state()")
        check(st["mistakes"] == 5 and st["chances"] == 0, "오답 5번 → 기회 0", json.dumps(st, ensure_ascii=False))
        pg.wait_for_timeout(900)
        vis = pg.evaluate("!document.getElementById('resultModal').hidden")
        title = pg.evaluate("document.getElementById('resTitle').textContent")
        check(vis and "기회" in title, "실패 카드 표시", title)
        pg.screenshot(path=f"{OUT}/06_fail_card.png")
        pg.click("#btnAgain")
        pg.wait_for_timeout(450)
        st = pg.evaluate("__SD.state()")
        check(st["chances"] == 5 and st["mistakes"] == 0 and st["found"] == 0 and not st["locked"], "다시 도전 → 초기화", json.dumps(st, ensure_ascii=False))
        # wrong tap X mark + shake
        pg.touchscreen.tap(wx, wy)
        pg.wait_for_timeout(120)
        has_x = pg.evaluate("document.querySelectorAll('#svgA .wrong-x, #svgB .wrong-x').length")
        check(has_x >= 1, "오답 X 표시", str(has_x))
        pg.wait_for_timeout(700)
        has_x2 = pg.evaluate("document.querySelectorAll('.wrong-x').length")
        check(has_x2 == 0, "오답 X 사라짐", str(has_x2))
        # tapping already found spot doesn't cost a chance
        pos = pg.evaluate("__SD.screenPos(0, 'a')")
        pg.touchscreen.tap(pos["x"], pos["y"])
        pg.wait_for_timeout(150)
        before = pg.evaluate("__SD.state()")["chances"]
        pg.touchscreen.tap(pos["x"], pos["y"])
        pg.wait_for_timeout(150)
        after = pg.evaluate("__SD.state()")["chances"]
        check(before == after, "이미 찾은 곳 다시 눌러도 기회 유지", f"{before} -> {after}")

        print("== 힌트 ==")
        pg.click("#btnHint")
        pg.wait_for_timeout(250)
        st = pg.evaluate("__SD.state()")
        rings = pg.evaluate("document.querySelectorAll('.hint-ring').length")
        check(st["hints"] == 2 and st["hintsUsed"] == 1, "힌트 사용 → 2회 남음", f"{st['hints']}/{st['hintsUsed']}")
        check(rings >= 4, "힌트 고리는 두 그림 모두에 표시", str(rings))
        pg.screenshot(path=f"{OUT}/07_hint.png")
        pg.wait_for_timeout(2900)
        rings2 = pg.evaluate("document.querySelectorAll('.hint-ring').length")
        check(rings2 == 0, "힌트 고리 2.8초 뒤 사라짐", str(rings2))

        print("== 확대 보기 (hell 0) ==")
        pg.evaluate("__SD.start('hell', 0)")
        pg.wait_for_timeout(500)
        st = pg.evaluate("__SD.state()")
        check(st["total"] == 10, "hell 0 열림", str(st["total"]))
        pg.click("#btnZoom")
        pg.wait_for_timeout(400)
        st = pg.evaluate("__SD.state()")
        check(st["zoomOpen"], "확대 모달 열림")
        pg.screenshot(path=f"{OUT}/08_zoom.png")
        # zoom into a diff: pick diff index 3 (owl pupils) or 0; compute zoomPos and tap
        found_before = st["found"]
        zpos = pg.evaluate("__SD.zoomPos(0)")
        pg.touchscreen.tap(zpos["x"], zpos["y"])
        pg.wait_for_timeout(250)
        st = pg.evaluate("__SD.state()")
        check(st["found"] == found_before + 1, "확대 화면에서 터치로 차이 찾기", f"{found_before} -> {st['found']}")
        pg.screenshot(path=f"{OUT}/09_zoom_found.png")
        # pan (drag) then verify it moved
        vb = pg.evaluate("(()=>{const r=document.getElementById('zoomView').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()")
        cx, cy = vb["x"] + vb["w"] / 2, vb["y"] + vb["h"] / 2
        t0 = pg.evaluate("document.getElementById('zoomInner').style.transform")
        pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx - 90, cy - 40, steps=6); pg.mouse.up()
        pg.wait_for_timeout(150)
        t1 = pg.evaluate("document.getElementById('zoomInner').style.transform")
        check(t0 != t1, "확대 화면 끌어서 옮기기", f"{t0} -> {t1}")
        # tab switch B
        pg.click('#zoomTabs button[data-z="b"]')
        pg.wait_for_timeout(250)
        check(pg.evaluate("__SD.state()")["zoomPanel"] == "b", "확대 그림 B 전환")
        pg.click("#zoomClose")
        pg.wait_for_timeout(250)
        st = pg.evaluate("__SD.state()")
        check(not st["zoomOpen"] and st["found"] == found_before + 1, "확대 닫고 찾은 기록 유지")
        # finish remaining 9 diffs in main panel B
        diffs = pg.evaluate("__SD.diffs()")
        for i in range(1, len(diffs)):
            pos = pg.evaluate(f"__SD.screenPos({i}, 'b')")
            pg.touchscreen.tap(pos["x"], pos["y"])
            pg.wait_for_timeout(130)
        pg.wait_for_timeout(1300)
        st = pg.evaluate("__SD.state()")
        check(st["found"] == 10 and st["mistakes"] == 0, "hell 0 확대+터치로 10곳 모두 클리어", f"{st['found']}/10 mistakes {st['mistakes']}")
        pg.click("#btnToList")
        pg.wait_for_timeout(250)

        print("== 작은 화면 레이아웃 ==")
        for w, h in [(390, 844), (360, 640), (320, 568), (430, 932), (768, 1024)]:
            pg.set_viewport_size({"width": w, "height": h})
            pg.wait_for_timeout(150)
            pg.evaluate("__SD.home()")
            pg.wait_for_timeout(150)
            hs = pg.evaluate("({sw:document.documentElement.scrollWidth, iw:window.innerWidth})")
            check(hs["sw"] == hs["iw"], f"홈 {w}x{h} 가로 넘침 없음", str(hs))
            pg.evaluate("__SD.start('hard', 1)")
            pg.wait_for_timeout(550)
            st = pg.evaluate("__SD.state()")
            pa, pb = st["panelA"], st["panelB"]
            ok = st["scrollW"] == st["innerW"] and pa["w"] > 0 and pb["y"] + pb["h"] <= h - 50 and pa["y"] >= 80
            check(ok, f"플레이 {w}x{h} 두 그림·도구바 화면 안", f"scroll {st['scrollW']}/{st['innerW']} A{pa} B{pb}")
            if (w, h) in [(360, 640)]:
                pg.screenshot(path=f"{OUT}/10_play_360x640.png")
        pg.set_viewport_size({"width": 390, "height": 844})

        print("== 콘솔/네트워크 ==")
        check(len(errs) == 0, "콘솔 오류·HTTP 오류 0건", "; ".join(errs[:6]))
        if LIVE:
            check(len(hits) == 0, "?notrack=1 에서 /hit/ 요청 0건", str(hits[:3]))

        with open(f"{OUT}/metrics.json", "w", encoding="utf-8") as f:
            json.dump(metrics, f, ensure_ascii=False, indent=1)
        print("\n== 스테이지 지표 ==")
        for k, v in metrics.items():
            print(f"{k:9s} {v['title']:12s} 차이 {v['diffs']:2d} | tier {v['tiers']} | 아이템 {v['items']:3d} 배경도형 {v['bgShapes']:3d} | 평균r {v['avgR']:4.1f} | {','.join(v['kinds'])}")
        b.close()

    print("\nRESULT:", "ALL PASS" if not fails else f"{len(fails)} FAIL")
    for f in fails:
        print("  FAIL:", f)

if __name__ == "__main__":
    main()
