#!/usr/bin/env python3
"""벽돌깨기 — 390×844 모바일 · 1280×800 데스크톱 · 강제 다크 Playwright QA (로컬 서버 / 라이브 공용)

사용:
  python3 games/brick-blast/tools/qa_local.py                 # 로컬 http://127.0.0.1:8989/games/brick-blast/
  python3 games/brick-blast/tools/qa_local.py live            # https://play.hancum.com/games/brick-blast/
  python3 games/brick-blast/tools/qa_local.py live outdir
"""
import os, sys, json, time, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8989
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else "/workspace/work/games_20261231/shots"
os.makedirs(OUT, exist_ok=True)
TAG = "live_bb_" if LIVE else "bb_"
URL = ("https://play.hancum.com/games/brick-blast/?notrack=1&v=%d" % int(time.time())) if LIVE else ("http://127.0.0.1:%d/games/brick-blast/?qa=1" % PORT)
ORIGIN = "https://play.hancum.com" if LIVE else ("http://127.0.0.1:%d" % PORT)

if not LIVE:
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=REPO, **kw)
        def log_message(self, *a):
            pass
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), H)
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

fails = []
report = {"url": URL, "started": time.strftime("%Y-%m-%d %H:%M:%S"), "checks": []}


def check(cond, label, detail=""):
    ok = bool(cond)
    if not ok:
        fails.append(label + ((" — " + str(detail)) if detail != "" else ""))
    report["checks"].append({"ok": ok, "label": label, "detail": "" if ok else str(detail)})
    print(("  [PASS] " if ok else "  [FAIL] ") + label + ((" — " + str(detail)) if (not ok and detail != "") else ""))
    return ok


def shot(pg, name):
    p = os.path.join(OUT, TAG + name)
    pg.screenshot(path=p)
    print("  [SHOT]", p)
    return p


def attach_logs(pg, bag):
    def on_console(m):
        if m.type == "error":
            loc = (m.location or {}).get("url", "")
            rec = {"kind": "console", "text": m.text[:300], "url": loc}
            low = (m.text + " " + loc).lower()
            if "api.hancum.com" in low or "abacus" in low:
                bag["external"].append(rec)
            else:
                bag["errors"].append(rec)
    def on_pageerror(e):
        bag["errors"].append({"kind": "pageerror", "text": str(e)[:300]})
    def on_response(r):
        if r.status >= 400:
            rec = {"kind": "http", "status": r.status, "url": r.url}
            if r.url.startswith(ORIGIN) and "api.hancum.com" not in r.url:
                bag["errors"].append(rec)
            else:
                bag["external"].append(rec)
    def on_reqfail(r):
        rec = {"kind": "requestfailed", "url": r.url, "fail": r.failure}
        if r.url.startswith(ORIGIN) and "api.hancum.com" not in r.url:
            bag["errors"].append(rec)
        else:
            bag["external"].append(rec)
    pg.on("console", on_console)
    pg.on("pageerror", on_pageerror)
    pg.on("response", on_response)
    pg.on("requestfailed", on_reqfail)


def overflow_js():
    return """() => {
      const iw = window.innerWidth, ih = window.innerHeight;
      const bad = [];
      document.querySelectorAll('*').forEach(e => {
        if (e.closest && e.closest('.overlay')) return;
        const r = e.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          if (r.right > iw + 0.5 || r.left < -0.5) bad.push((e.id || e.className || e.tagName).toString().slice(0, 40) + ':' + Math.round(r.left) + '..' + Math.round(r.right));
        }
      });
      return { sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, bw: document.body.scrollWidth, iw: iw, ih: ih, bad: bad.slice(0, 8) };
    }"""


def layout_ok(pg, label):
    m = pg.evaluate(overflow_js())
    check(m["sh"] <= m["ih"] + 1, label + ": 세로 스크롤 0 (scrollHeight %d ≤ %d)" % (m["sh"], m["ih"]), m)
    check(m["sw"] <= m["iw"] and not m["bad"], label + ": 가로 넘침 0 (scrollWidth %d = %d)" % (m["sw"], m["iw"]), m)
    return m


def info(pg):
    return pg.evaluate("__bb.info()")


def wait_info(pg, pred, timeout_ms=6000):
    t0 = time.time()
    while (time.time() - t0) * 1000 < timeout_ms:
        i = info(pg)
        if pred(i):
            return i
        pg.wait_for_timeout(35)
    return info(pg)


def canvas_rect(pg):
    return pg.evaluate("(() => { const r = document.getElementById('game').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; })()")


with sync_playwright() as p:
    b = p.chromium.launch(env=ENV)

    print("== 1) 라이트 · 모바일 390×844 · 홈 ==")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    pg = ctx.new_page()
    bag = {"errors": [], "external": []}
    attach_logs(pg, bag)
    resp = pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(600)
    if resp is not None:
        check(resp.status == 200, "문서 HTTP 200", resp.status)

    check("벽돌깨기" in pg.title(), "타이틀에 '벽돌깨기' 포함", pg.title())
    check(pg.get_attribute('meta[name="robots"]', "content") == "noindex, nofollow", "meta robots noindex, nofollow")
    check(pg.get_attribute('meta[name="color-scheme"]', "content") == "light only", "meta color-scheme light only")
    check(pg.get_attribute('meta[name="supported-color-schemes"]', "content") == "light", "meta supported-color-schemes light")
    st = pg.evaluate("""() => {
      const h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body);
      return { cs: h.colorScheme, fca: b.forcedColorAdjust || b.webkitForcedColorAdjust, bg: b.backgroundColor,
               track: !!Array.from(document.scripts).find(s => s.src.includes('hancum-track.js')),
               visits: !!Array.from(document.scripts).find(s => s.src.includes('visits.js')),
               visitsGame: (Array.from(document.scripts).find(s => s.src.includes('visits.js')) || {}).dataset ? Array.from(document.scripts).find(s => s.src.includes('visits.js')).dataset.game : null,
               imgs: document.querySelectorAll('img').length,
               exit: (document.querySelector('#screenHome a.portal-exit') || {}).getAttribute ? document.querySelector('#screenHome a.portal-exit').getAttribute('href') : null,
               exitTxt: (document.querySelector('#screenHome a.portal-exit') || {}).innerText || '',
               pill: (document.querySelector('#screenHome .sample-pill') || {}).innerText || '',
               modes: Array.from(document.querySelectorAll('.mode-btn')).map(x => x.dataset.mode),
               modeNames: Array.from(document.querySelectorAll('.mode-btn .mb-name')).map(x => x.textContent),
               legend: document.querySelector('.legend-card').innerText,
               guide: document.querySelector('.guide-card').innerText };
    }""")
    check(st["cs"] == "light only" and st["fca"] == "none", "CSS 다크 방어(color-scheme light only · forced-color-adjust none)", st)
    check(st["track"], "hancum-track.js 연결")
    check(st["visits"] and st["visitsGame"] == "brick-blast", "visits.js 연결 (data-game=brick-blast)", st["visitsGame"])
    check(st["imgs"] == 0, "이미지 파일 0장 (CSS·캔버스·문자만)", st["imgs"])
    check(st["exit"] == "../../" and "전체 게임" in st["exitTxt"], "홈 좌상단 '전체 게임' 링크 (../../)", st["exit"])
    check("샘플 체험판" in st["pill"], "샘플 체험판 배지 표시", st["pill"])
    check(st["modes"] == ["easy", "normal", "hard", "endless"], "모드 버튼 4개 (쉬움·보통·하드·무한 챌린지)", st["modes"])
    check("쉬움" in st["modeNames"] and "보통" in st["modeNames"] and "하드" in st["modeNames"] and "무한 챌린지" in st["modeNames"], "모드 이름 4종 표시", st["modeNames"])
    check(all(k in st["legend"] for k in ("+3", "×3", "파이어볼", "넓은 패들", "하단 방패", "폭탄")), "캡슐 범례 6종 (+3·×3·파이어볼·넓은 패들·하단 방패·폭탄)", st["legend"][:100])
    check("콤보" in st["guide"] and "목숨" in st["guide"] and "드래그" in st["guide"], "하는 법: 드래그·탭 · 콤보 ×12 · 목숨 3", st["guide"][:100])
    shot(pg, "home_mobile.png")
    layout_ok(pg, "홈 390×844")

    print("== 2) 쉬움 시작 · 캔버스 · HUD · 조준 가이드 ==")
    pg.click('.mode-btn[data-mode="easy"]')
    pg.wait_for_timeout(400)
    i0 = info(pg)
    check(i0["screen"] == "play" and i0["mode"] == "easy" and i0["status"] == "aim", "쉬움 시작 → play · easy · aim", {k: i0.get(k) for k in ("screen", "mode", "status")})
    check(i0["lives"] == 3 and i0["stage"] == 1 and i0["stages"] == 5 and i0["score"] == 0, "시작: 목숨 3 · 1/5 스테이지 · 점수 0", {k: i0.get(k) for k in ("lives", "stage", "stages", "score")})
    check(i0["balls"] == 1 and i0["attached"] == 1 and i0["bricksAlive"] == i0["totalBricks"] and i0["bricksAlive"] >= 20, "공 1개가 패들에 붙음(aim) · 벽돌 %d개" % i0["bricksAlive"], {k: i0.get(k) for k in ("balls", "attached", "bricksAlive", "totalBricks")})
    check(i0["paddle"]["w"] == 78 and i0["paddle"]["baseW"] == 78 and i0["paddle"]["y"] == 542, "패들 폭 78 · y 542 (바닥 600에서 58px 위 — 손가락에 안 가림)", i0["paddle"])
    check(i0["hud"] == {"score": "0", "stage": "1/5", "combo": "×1", "lives": "❤❤❤"}, "HUD: 점수 0 · 스테이지 1/5 · 콤보 ×1 · 목숨 ❤❤❤", i0["hud"])
    check(pg.evaluate("document.getElementById('modePill').textContent") == "쉬움", "상단 모드 알약 '쉬움'")
    cr = canvas_rect(pg)
    check(abs(cr["w"] / cr["h"] - 0.6) < 0.01 and cr["w"] >= 350 and cr["h"] >= 580, "캔버스 3:5 비율 · 크기 %.0f×%.0f" % (cr["w"], cr["h"]), cr)
    check(cr["b"] <= 844 and cr["l"] >= 0 and cr["r"] <= 390, "캔버스가 화면 안에 들어옴 (%.0f..%.0f / %.0f..%.0f)" % (cr["l"], cr["r"], cr["t"], cr["b"]), cr)
    check(844 - cr["b"] >= 60 or cr["t"] >= 40, "캔버스 가장자리 여유", cr)
    px = pg.evaluate("(() => { const c = document.getElementById('game'); const d = c.toDataURL('image/png'); return { len: d.length, w: c.width, h: c.height }; })()")
    check(px["w"] == 720 and px["h"] == 1200 and px["len"] > 30000, "캔버스 720×1200(2×) 실제 렌더 (PNG %dKB)" % (px["len"] // 1024), px)
    layout_ok(pg, "쉬움 플레이 390×844")
    shot(pg, "play_mobile.png")

    print("== 3) 패들 드래그(마우스/포인터) · 클램프 ==")
    cy = cr["t"] + cr["h"] * 0.8
    pg.mouse.move(cr["l"] + 2, cy); pg.wait_for_timeout(90)
    p1 = info(pg)["paddle"]
    check(abs(p1["x"] - 47) < 1.5, "왼쪽 끝으로 이동 → 패들 x 47 (벽 클램프 8+39)", p1["x"])
    pg.mouse.move(cr["r"] - 2, cy); pg.wait_for_timeout(90)
    p2 = info(pg)["paddle"]
    check(abs(p2["x"] - 313) < 1.5, "오른쪽 끝으로 이동 → 패들 x 313 (클램프 352-39)", p2["x"])
    pg.mouse.move(cr["l"] + cr["w"] * 0.75, cy); pg.wait_for_timeout(90)
    p3 = info(pg)["paddle"]
    check(abs(p3["x"] - 270) < 3, "캔버스 75%% 지점 → 패들 x ≈ 270 (손가락 x 그대로 매핑) %.1f" % p3["x"], p3["x"])
    pg.mouse.move(cr["l"] + cr["w"] * 0.5, cy); pg.wait_for_timeout(90)
    check(abs(info(pg)["paddle"]["x"] - 180) < 3, "가운데 → 패들 x 180")
    check(abs(cr["t"] + (542 / 600) * cr["h"] - (cr["b"] - (600 - 542) / 600 * cr["h"])) < 1, "패들이 캔버스 바닥에서 58px(논리) 위 — 터치는 그 아래 영역에서도 가능")

    print("== 4) 탭 → 발사 · 점선 조준 가이드 ==")
    pg.touchscreen.tap(cr["l"] + cr["w"] / 2, cr["t"] + cr["h"] / 2)
    pg.wait_for_timeout(150)
    i1 = info(pg)
    check(i1["status"] == "play" and i1["attached"] == 0 and i1["shots"] == 1, "캔버스 탭 → 공 발사(aim→play) · shots 1", {k: i1.get(k) for k in ("status", "attached", "shots")})
    pg.wait_for_timeout(400)
    i2 = info(pg)
    check(i2["time"] > i1["time"] and i2["shots"] == 1, "루프 진행 중 (time %.2f → %.2f)" % (i1["time"], i2["time"]))
    # 잠시 오토파일럿으로 실제 플레이(자동 패들 추적) → 벽돌 타격·점수·콤보
    pg.evaluate("__bb.newGame('easy'); __bb.launch(); __bb.auto(true)")
    i3 = wait_info(pg, lambda x: x["broken"] >= 3, 9000)
    pg.wait_for_timeout(1400)
    i3 = info(pg)
    check(i3["score"] > 0 and i3["broken"] >= 3, "오토파일럿 실제 플레이: 벽돌 %d개 파괴 · 점수 %s" % (i3["broken"], i3["score"]), {"broken": i3["broken"], "score": i3["score"]})
    check(i3["maxCombo"] >= 1 and i3["combo"] >= 0, "콤보 기록 (최대 ×%d)" % i3["maxCombo"], {"maxCombo": i3["maxCombo"], "combo": i3["combo"]})
    check(i3["bricksAlive"] < i3["totalBricks"] and i3["bricksAlive"] > 0, "남은 벽돌 %d / %d" % (i3["bricksAlive"], i3["totalBricks"]))
    shot(pg, "play_mid_mobile.png")
    pg.evaluate("__bb.auto(false)")

    print("== 5) 캡슐 6종 실제 낙하·획득 (훅으로 패들 위에 떨어뜨림) ==")
    def cap_test(kind, fn_js, pred, wait_ms=900):
        pg.evaluate("__bb.newGame('easy'); __bb.launch(); __bb.spawnCapsule('%s');" % kind)
        pg.wait_for_timeout(wait_ms)
        return info(pg)

    c1 = cap_test("plus3", None, None)
    check(c1["balls"] == 4, "+3 캡슐 받음 → 공 1→4개", c1["balls"])
    check("+3" in c1["toast"] or "공 +3" in c1["toast"], "+3 획득 토스트 표시 (%s)" % c1["toast"], c1["toast"])
    c2 = cap_test("times3", None, None)
    check(c2["balls"] == 3, "×3 캡슐 받음 → 공 1→3개", c2["balls"])
    c3 = cap_test("fire", None, None)
    check(c3["fireTimer"] > 7.2, "🔥 파이어볼 캡슐 → fireTimer %.1f초 (9초 지속)" % c3["fireTimer"], c3["fireTimer"])
    check("파이어볼" in c3["toast"], "파이어볼 토스트 (%s)" % c3["toast"])
    c4 = cap_test("wide", None, None)
    check(c4["paddle"]["w"] == 117 and c4["wideTimer"] > 10, "↔ 넓은 패들 → 폭 78→117 (×1.5) · %.1f초 남음" % c4["wideTimer"], {"w": c4["paddle"]["w"], "t": c4["wideTimer"]})
    c5 = cap_test("shield", None, None)
    check(c5["shieldTimer"] > 10, "🛡 하단 방패 → shieldTimer %.1f초" % c5["shieldTimer"], c5["shieldTimer"])
    # 방패가 실제로 공을 튕겨 목숨을 지키는지: 패들을 옆으로 피하고 공이 바닥에 닿게 둔다
    pg.evaluate("__bb.newGame('easy'); __bb.launch(); __bb.spawnCapsule('shield');")
    pg.wait_for_timeout(800)
    pg.evaluate("__bb.movePaddle(47)")
    pg.wait_for_timeout(4400)
    s1 = info(pg)
    check(s1["lives"] == 3 and s1["balls"] >= 1, "하단 방패가 떨어지는 공을 튕겨 냄 → 목숨 3 유지 · 공 %d개" % s1["balls"], {"lives": s1["lives"], "balls": s1["balls"], "shieldTimer": s1["shieldTimer"]})
    shot(pg, "shield_mobile.png")
    # 💣 폭탄: 벽돌 근처(180,120)에서 떨어뜨려 패들로 받으면 그 자리를 폭발
    pg.evaluate("__bb.newGame('easy'); __bb.launch(); __bb.timeScale(3); __bb.spawnCapsule('bomb', 180, 120);")
    b1 = wait_info(pg, lambda x: x["broken"] >= 2, 4000)
    pg.evaluate("__bb.timeScale(1)")
    check(b1["broken"] >= 2 and b1["score"] > 0, "💣 폭탄 캡슐 → 반경 88 벽돌 %d개 파괴 · 점수 %s" % (b1["broken"], b1["score"]), {"broken": b1["broken"], "score": b1["score"]})

    print("== 6) 공 120개 성능 cap ==")
    cap = pg.evaluate("""() => { __bb.newGame('easy'); __bb.launch();
      __bb.addBalls(59); const b1 = __bb.info().balls;
      __bb.triple(); const b2 = __bb.info().balls;
      __bb.addBalls(10); const b3 = __bb.info().balls;
      return { b1, b2, b3, max: __bb.info().maxBalls }; }""")
    check(cap["b1"] == 60 and cap["b2"] == 120 and cap["b3"] == 120, "+3·×3 반복 → 공 60 → 120 cap (초과 추가 없음) %s" % cap, cap)
    pg.wait_for_timeout(260)
    shot(pg, "manyballs_mobile.png")
    pg.wait_for_timeout(500)
    check(len(bag["errors"]) == 0, "120공 프레임에도 콘솔/페이지 에러 0", bag["errors"][:3])

    print("== 7) 스테이지 클리어 → 다음 스테이지 → 5스테이지 ALL CLEAR ==")
    pg.evaluate("__bb.newGame('easy'); __bb.launch();")
    pg.wait_for_timeout(150)
    pg.evaluate("__bb.clearBricks(0)")
    pg.wait_for_timeout(380)
    sc0 = info(pg)
    check(sc0["status"] == "clear", "벽돌 전부 파괴 → status clear (STAGE CLEAR 배너)", sc0["status"])
    shot(pg, "stageclear_mobile.png")
    pg.wait_for_timeout(1350)
    sc1 = info(pg)
    check(sc1["stage"] == 2 and sc1["status"] == "aim" and sc1["attached"] == 1 and sc1["bricksAlive"] == sc1["totalBricks"] and sc1["bricksAlive"] >= 12,
          "1.3초 뒤 2스테이지 · aim · 새 벽돌 %d개" % sc1["bricksAlive"], {k: sc1.get(k) for k in ("stage", "status", "bricksAlive")})
    check(sc1["lives"] == 3 and sc1["score"] == sc0["score"], "새 스테이지에서도 목숨·점수 유지 (점수 %s)" % sc1["score"])
    for k in (3, 4, 5):
        pg.evaluate("__bb.launch(); __bb.clearBricks(0)")
        pg.wait_for_timeout(1550)
    sc5 = info(pg)
    check(sc5["stage"] == 5 and sc5["stagesCleared"] == 4 and sc5["status"] == "aim", "2→3→4→5 스테이지 진행 (stagesCleared %d)" % sc5["stagesCleared"], {k: sc5.get(k) for k in ("stage", "stagesCleared", "status")})
    pg.evaluate("__bb.launch(); __bb.clearBricks(0)")
    pg.wait_for_timeout(250)
    win0 = info(pg)
    check(win0["status"] == "win", "5스테이지(마지막) 클리어 → status win (ALL CLEAR 배너)", win0["status"])
    pg.wait_for_timeout(1500)
    r0 = info(pg)
    check(r0["overlay"] and r0["res"]["title"] == "ALL CLEAR!" and r0["res"]["emoji"] == "🏆", "ALL CLEAR 결과 오버레이 (🏆 ALL CLEAR!)", r0.get("res"))
    res = r0["res"]
    check(res["stars"] == "★★★" and res["s1"] == "5/5", "결과: 별점 ★★★ · 스테이지 5/5", res)
    check(res["score"] == format(r0["score"], ","), "결과 점수 표시 %s = 실제 점수 %d" % (res["score"], r0["score"]))
    check(res["s2"].endswith("개") and res["s3"].startswith("×") and res["s4"].endswith("개"), "결과 통계: 부순 벽돌 %s · 최대 콤보 %s · 최대 공 %s" % (res["s2"], res["s3"], res["s4"]), res)
    check("최고 점수" in res["note"], "결과 최고 점수 안내 (%s)" % res["note"], res["note"])
    check(r0["store"]["best"]["easy"] == r0["score"] and r0["score"] > 0, "localStorage 최고 점수 저장: 쉬움 %d점" % r0["store"]["best"]["easy"], r0["store"]["best"])
    fit = pg.evaluate("(() => { const c = document.querySelector('#resultOverlay .overlay-card'); return { h: c.scrollHeight, vh: window.innerHeight }; })()")
    check(fit["h"] <= fit["vh"] - 10, "결과 카드가 스크롤 없이 화면에 (%.0f ≤ %d)" % (fit["h"], fit["vh"] - 10), fit)
    shot(pg, "result_mobile.png")
    pg.click("#btnShare")
    pg.wait_for_timeout(350)
    clip = pg.evaluate("navigator.clipboard.readText()")
    check("벽돌깨기 [쉬움]" in clip and "5스테이지 ALL CLEAR" in clip and "★★★" in clip and "play.hancum.com/games/brick-blast/" in clip, "공유 문구 복사: 코스·5스테이지 ALL CLEAR·별점·링크", clip[:150])

    print("== 8) 다시 도전 · 홈 복귀 · 최고 점수 표시 ==")
    pg.click("#btnRetry")
    pg.wait_for_timeout(350)
    rr = info(pg)
    check(rr["overlay"] is False and rr["stage"] == 1 and rr["score"] == 0 and rr["status"] == "aim" and rr["lives"] == 3, "다시 도전 → 새 판 (1스테이지 · 점수 0 · 목숨 3)", {k: rr.get(k) for k in ("stage", "score", "status", "lives")})
    pg.click("#btnQuit")
    pg.wait_for_timeout(300)
    hm = pg.evaluate("({ scr: document.getElementById('app').getAttribute('data-screen'), best: document.getElementById('bestEasy').textContent })")
    check(hm["scr"] == "home" and "최고" in hm["best"] and "점" in hm["best"], "홈 복귀 → 쉬움 최고 점수 표시 (%s)" % hm["best"], hm)

    print("== 9) 게임 오버 (목숨 3개 소진) ==")
    pg.click('.mode-btn[data-mode="easy"]')
    pg.wait_for_timeout(300)
    pg.evaluate("__bb.timeScale(4); __bb.launch(); __bb.movePaddle(47);")
    g1 = wait_info(pg, lambda x: x["lives"] == 2 and x["status"] == "aim", 6000)
    check(g1["lives"] == 2 and g1["status"] == "aim" and g1["attached"] == 1, "공 놓침 → 목숨 3→2 · 새 공 부착(aim)", {k: g1.get(k) for k in ("lives", "status", "attached")})
    pg.evaluate("__bb.launch(); __bb.movePaddle(313);")
    g2 = wait_info(pg, lambda x: x["lives"] == 1 and x["status"] == "aim", 6000)
    check(g2["lives"] == 1, "두 번째 놓침 → 목숨 2→1", g2.get("lives"))
    pg.evaluate("__bb.launch(); __bb.movePaddle(47);")
    g3 = wait_info(pg, lambda x: x["lives"] == 0 and x["status"] == "over", 6000)
    check(g3["lives"] == 0 and g3["status"] == "over", "세 번째 놓침 → 목숨 0 · status over", {k: g3.get(k) for k in ("lives", "status")})
    pg.wait_for_timeout(800)
    g4 = info(pg)
    check(g4["overlay"] and g4["res"]["stars"] == "☆☆☆" and g4["res"]["s1"] == "0/5", "게임 오버 결과: ☆☆☆ · 0/5", g4.get("res"))
    check("1스테이지에서 멈춤" in g4["res"]["sub"] and g4["res"]["title"] != "ALL CLEAR!", "결과 부제: 1스테이지에서 멈춤 · 아쉬움 등급", g4.get("res"))
    shot(pg, "gameover_mobile.png")
    pg.click("#btnHome")
    pg.wait_for_timeout(250)
    st_after = pg.evaluate("JSON.parse(localStorage.getItem('ph.brickblast.v1') || '{}').best")
    check(st_after.get("easy") == r0["score"], "게임 오버는 최고 점수를 덮어쓰지 않음", st_after)

    print("== 10) 보통(터널·배수 벽) / 하드(다중 HP·움직이는 벽) / 무한(보스 벽) ==")
    pg.click('.mode-btn[data-mode="normal"]')
    pg.wait_for_timeout(350)
    n0 = info(pg)
    check(n0["mode"] == "normal" and n0["paddle"]["w"] == 70 and n0["bricksAlive"] >= 20 and n0["stages"] == 5 and n0["hud"]["stage"] == "1/5", "보통: 패들 70 · 벽돌 %d개 · 1/5" % n0["bricksAlive"], {k: n0.get(k) for k in ("mode", "bricksAlive")})
    layout_ok(pg, "보통 플레이 390×844")
    shot(pg, "normal_mobile.png")
    pg.evaluate("__bb.launch(); __bb.clearBricks(0)")
    pg.wait_for_timeout(1550)
    n1 = info(pg)
    check(n1["stage"] == 2 and n1["status"] == "aim" and n1["bricksAlive"] >= 12, "보통 1→2 스테이지 진행 (벽돌 %d개)" % n1["bricksAlive"], {k: n1.get(k) for k in ("stage", "status", "bricksAlive")})

    pg.click("#btnQuit"); pg.wait_for_timeout(250)
    pg.click('.mode-btn[data-mode="hard"]')
    pg.wait_for_timeout(350)
    h0 = info(pg)
    check(h0["mode"] == "hard" and h0["paddle"]["w"] == 62 and h0["maxBrickHp"] >= 3 and len(h0["movingX"]) >= 4, "하드: 패들 62 · 최대 HP %d · 움직이는 벽 %d개" % (h0["maxBrickHp"], len(h0["movingX"])), {k: h0.get(k) for k in ("mode", "maxBrickHp")})
    mv1 = h0["movingX"]
    pg.wait_for_timeout(700)
    mv2 = info(pg)["movingX"]
    check(len(mv1) == len(mv2) and any(abs(a - b) > 0.5 for a, b in zip(mv1, mv2)), "하드: 움직이는 벽이 실제로 좌우 이동 (%s → %s)" % (mv1[:3], mv2[:3]))
    shot(pg, "hard_mobile.png")
    pg.evaluate("__bb.launch(); __bb.clearBricks(0)")
    pg.wait_for_timeout(1550)
    h1 = info(pg)
    check(h1["stage"] == 2 and h1["status"] == "aim" and h1["maxBrickHp"] >= 2 and len(h1["movingX"]) >= 2, "하드 2스테이지: 최대 HP %d · 움직이는 벽 %d개" % (h1["maxBrickHp"], len(h1["movingX"])), {k: h1.get(k) for k in ("stage", "maxBrickHp")})

    pg.click("#btnQuit"); pg.wait_for_timeout(250)
    pg.click('.mode-btn[data-mode="endless"]')
    pg.wait_for_timeout(350)
    e0 = info(pg)
    check(e0["mode"] == "endless" and e0["stages"] == 0 and e0["hud"]["stage"] == "1", "무한 챌린지: 스테이지 표시 '1' (무한)", e0.get("hud"))
    check(e0["boss"] is not None and e0["boss"]["hp"] == 8 and e0["boss"]["maxHp"] == 8, "무한 1스테이지 보스 벽 hp 8", e0.get("boss"))
    check(e0["boss"] and abs((e0["boss"]["x"] + e0["boss"]["w"] / 2) - 180) < 1, "보스 벽 가로 가운데 정렬")
    check(e0["bricksAlive"] >= 15, "무한 1스테이지 벽돌 %d개 (보스 포함)" % e0["bricksAlive"])
    layout_ok(pg, "무한 플레이 390×844")
    shot(pg, "endless_mobile.png")
    pg.evaluate("__bb.launch(); __bb.clearBricks(0)")
    pg.wait_for_timeout(1550)
    e1 = info(pg)
    check(e1["stage"] == 2 and e1["status"] == "aim" and e1["boss"] and e1["boss"]["hp"] == 12 and e1["boss"]["maxHp"] == 12, "무한 2스테이지: 새 보스 hp 12 (스테이지마다 +4)", e1.get("boss"))
    # 무한 게임 오버 → 결과
    pg.evaluate("__bb.timeScale(4); __bb.launch(); __bb.movePaddle(47);")
    wait_info(pg, lambda x: x["lives"] == 2 and x["status"] == "aim", 6000)
    pg.evaluate("__bb.launch(); __bb.movePaddle(313);")
    wait_info(pg, lambda x: x["lives"] == 1 and x["status"] == "aim", 6000)
    pg.evaluate("__bb.launch(); __bb.movePaddle(47);")
    wait_info(pg, lambda x: x["lives"] == 0 and x["status"] == "over", 6000)
    pg.wait_for_timeout(800)
    e2 = info(pg)
    check(e2["overlay"] and "2스테이지까지" in e2["res"]["sub"] and e2["res"]["stars"] == "★☆☆", "무한 게임 오버 결과: '2스테이지까지!' · ★☆☆", e2.get("res"))
    check(e2["store"]["best"]["endless"] == e2["score"] and e2["score"] > 0, "무한 최고 점수 저장 (%d점)" % e2["store"]["best"]["endless"], e2["store"]["best"])
    pg.click("#btnHome"); pg.wait_for_timeout(250)
    check("최고" in pg.evaluate("document.getElementById('bestEndless').textContent"), "홈: 무한 챌린지 최고 점수 표시 (%s)" % pg.evaluate("document.getElementById('bestEndless').textContent"))

    print("== 11) 콘솔 · 페이지 · 네트워크 오류 ==")
    check(len(bag["errors"]) == 0, "모바일 세션 콘솔/페이지/네트워크 에러 0", bag["errors"][:5])
    if bag["external"]:
        print("    (외부 서비스 응답 참고:", bag["external"][:3], ")")
    ctx.close()

    print("== 12) 강제 다크 모드 에뮬레이션 (390×844) ==")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, color_scheme="dark")
    pg = ctx.new_page()
    bagd = {"errors": [], "external": []}
    attach_logs(pg, bagd)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(600)
    dk = pg.evaluate("""() => {
      const b = getComputedStyle(document.body), h1 = getComputedStyle(document.querySelector('.home-head h1'));
      return { bodyBg: b.backgroundColor, h1: h1.color };
    }""")
    check(dk["bodyBg"] == "rgb(211, 217, 245)" and dk["h1"] == "rgb(26, 31, 69)", "다크 모드에서도 페이지는 라이트 색 고정 (body %s · h1 %s)" % (dk["bodyBg"], dk["h1"]), dk)
    pg.click('.mode-btn[data-mode="easy"]')
    pg.wait_for_timeout(350)
    card = pg.evaluate("getComputedStyle(document.querySelectorAll('.hud-box')[1]).backgroundColor")
    check(card == "rgb(255, 255, 255)", "다크 모드에서도 HUD 카드 흰색 유지 (%s)" % card)
    shot(pg, "dark_mobile.png")
    layout_ok(pg, "다크 모드 플레이 390×844")
    check(len(bagd["errors"]) == 0, "다크 모드 세션 에러 0", bagd["errors"][:5])
    ctx.close()

    print("== 13) 데스크톱 1280×800 ==")
    ctx = b.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
    pg = ctx.new_page()
    bagk = {"errors": [], "external": []}
    attach_logs(pg, bagk)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(600)
    center = pg.evaluate("(() => { const r = document.querySelector('.app').getBoundingClientRect(); return { left: r.left, width: r.width, vw: window.innerWidth }; })()")
    check(abs(center["left"] - (center["vw"] - center["width"]) / 2) <= 1, "데스크톱: 앱이 가로 가운데 정렬 (left %.1f)" % center["left"], center)
    layout_ok(pg, "데스크톱 홈 1280×800")
    pg.click('.mode-btn[data-mode="easy"]')
    pg.wait_for_timeout(400)
    cr2 = canvas_rect(pg)
    check(cr2["b"] <= 800 and abs(cr2["w"] / cr2["h"] - 0.6) < 0.01, "데스크톱 캔버스가 화면 안에 꼭 맞음 (%.0f×%.0f · bottom %.0f)" % (cr2["w"], cr2["h"], cr2["b"]), cr2)
    layout_ok(pg, "데스크톱 플레이 1280×800")
    shot(pg, "desktop.png")
    # 데스크톱: 마우스 호버 이동 + 클릭 발사 + 방향키
    pg.mouse.move(cr2["l"] + cr2["w"] * 0.3, cr2["t"] + cr2["h"] * 0.7)
    pg.wait_for_timeout(120)
    check(abs(info(pg)["paddle"]["x"] - 108) < 4, "데스크톱 마우스 이동 → 패들 x ≈ 108 (%.1f)" % info(pg)["paddle"]["x"])
    pg.mouse.click(cr2["l"] + cr2["w"] * 0.3, cr2["t"] + cr2["h"] * 0.7)
    pg.wait_for_timeout(150)
    check(info(pg)["status"] == "play" and info(pg)["shots"] == 1, "데스크톱 클릭 → 공 발사")
    pg.keyboard.down("ArrowRight"); pg.wait_for_timeout(300); pg.keyboard.up("ArrowRight")
    kx = info(pg)["paddle"]["x"]
    check(kx > 110, "데스크톱 → 방향키로 패들 이동 (%.1f)" % kx)
    check(len(bagk["errors"]) == 0, "데스크톱 세션 에러 0", bagk["errors"][:5])
    ctx.close()

    b.close()

n_pass = sum(1 for r in report["checks"] if r["ok"])
n_fail = len(report["checks"]) - n_pass
report["pass"] = n_pass
report["fail"] = n_fail
report["fails"] = fails
with open(os.path.join(OUT, TAG + "qa_report.json"), "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
print("\n== 벽돌깨기 QA: %d PASS / %d FAIL (총 %d) ==" % (n_pass, n_fail, len(report["checks"])))
for x in fails:
    print("  FAIL:", x)
sys.exit(0 if n_fail == 0 else 1)
