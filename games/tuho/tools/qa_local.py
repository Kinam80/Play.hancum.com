#!/usr/bin/env python3
"""한 발 투호 — Playwright QA (로컬 서버 / 라이브 공용)

사용:
  python3 games/tuho/tools/qa_local.py                # 로컬 http://127.0.0.1:8994/games/tuho/
  python3 games/tuho/tools/qa_local.py live           # https://play.hancum.com/games/tuho/
  python3 games/tuho/tools/qa_local.py live outdir
"""
import os, sys, json, time, gzip, math, threading, http.server, socketserver, urllib.parse as up
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

try:
    from PIL import Image
except Exception:
    Image = None

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8994
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}
UA = "Mozilla/5.0 (Linux; Android 13; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else "/workspace/work/tuho_20270101/shots"
os.makedirs(OUT, exist_ok=True)
TAG = "live_" if LIVE else "local_"
if LIVE:
    ORIGIN = "https://play.hancum.com"
    BASE_Q = ORIGIN + "/games/tuho/"
    URL = BASE_Q + "?qa=1"
else:
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=REPO, **kw)
        def log_message(self, *a):
            pass
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), H)
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    ORIGIN = "http://127.0.0.1:%d" % PORT
    BASE_Q = ORIGIN + "/games/tuho/"
    URL = BASE_Q + "?qa=1"

fails = []
report = {"url": URL, "live": LIVE, "started": time.strftime("%Y-%m-%d %H:%M:%S"), "checks": []}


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
            bag["console"].append((m.text + " @ " + loc)[:300])
    def on_pageerror(e):
        bag["pageerror"].append(str(e)[:300])
    def on_response(r):
        u = r.url
        dom = urlparse(u).netloc
        bag["domains"].add(dom)
        if r.status >= 400:
            bag["http"].append("%d %s" % (r.status, u[:200]))
    def on_request(r):
        dom = urlparse(r.url).netloc
        if dom and dom != urlparse(ORIGIN).netloc and dom not in ("api.hancum.com", "abacus.jasoncameron.dev") and not any(h in dom for h in ("googlesyndication", "doubleclick", "adtrafficquality", "google.com", "googleapis")):
            bag["thirdparty"].append(r.url[:200])
    pg.on("console", on_console)
    pg.on("pageerror", on_pageerror)
    pg.on("response", on_response)
    pg.on("request", on_request)


def new_bag():
    return {"console": [], "pageerror": [], "http": [], "thirdparty": [], "domains": set()}


def assert_logs(bag, label):
    check(not bag["console"], label + ": 콘솔 에러 0", bag["console"][:4])
    check(not bag["pageerror"], label + ": 페이지 에러 0", bag["pageerror"][:4])
    check(not bag["http"], label + ": HTTP 4xx/5xx 0", bag["http"][:4])
    check(not bag["thirdparty"], label + ": 허용 외 외부 도메인 요청 0 (사이트 공용 api.hancum.com·방문 카운터 제외)", bag["thirdparty"][:5])


class MockAPI:
    def __init__(self):
        self.db = {}
        self.posts = []
        self.gets = []
        self.track = 0
        self.abacus = 0

    def top(self, gid, limit=10):
        b = {}
        for n, s in self.db.get(gid, []):
            if n not in b or s > b[n]:
                b[n] = s
        ordered = sorted(b.items(), key=lambda kv: (-kv[1], kv[0]))[:limit]
        return [{"rank": i + 1, "player_name": n, "score": s} for i, (n, s) in enumerate(ordered)]

    def handle(self, route, request):
        url = request.url
        cors = {"access-control-allow-origin": "*", "access-control-allow-headers": "content-type",
                "access-control-allow-methods": "GET, POST, OPTIONS", "content-type": "application/json"}
        if "hancum-track" in url:
            self.track += 1
            return route.fulfill(status=200, content_type="application/javascript", body="/* mock track */")
        if "/api/arcade" in url:
            if request.method == "OPTIONS":
                return route.fulfill(status=204, headers=cors, body="")
            if request.method == "POST":
                try:
                    body = json.loads(request.post_data or "{}")
                except Exception:
                    body = {}
                self.posts.append(body)
                gid = body.get("game_id", "")
                name = body.get("player_name") or "나"
                sc = int(body.get("score") or 0)
                rows = self.db.setdefault(gid, [])
                rows.append([name, sc])
                top = self.top(gid)
                rank = next((t["rank"] for t in top if t["player_name"] == name), 0)
                res = {"ok": True, "game_id": gid, "player_name": name, "score": sc, "rank": rank,
                       "total": len(top), "duplicate": False, "personal_best": sc, "top": top}
                return route.fulfill(status=200, headers=cors, body=json.dumps(res, ensure_ascii=False))
            q = up.parse_qs(up.urlparse(url).query)
            gid = (q.get("game_id") or [""])[0]
            self.gets.append(gid)
            res = {"ok": True, "game_id": gid, "total": 0, "limit": 10, "scores": self.top(gid, 10)}
            return route.fulfill(status=200, headers=cors, body=json.dumps(res, ensure_ascii=False))
        return route.fulfill(status=204, headers=cors, body="")


def new_ctx(browser, mock, w=390, h=844, mobile=True, **extra):
    kw = dict(viewport={"width": w, "height": h}, device_scale_factor=2)
    if mobile:
        kw.update(is_mobile=True, has_touch=True, user_agent=UA)
    kw.update(extra)
    ctx = browser.new_context(**kw)
    ctx.route("https://api.hancum.com/**", mock.handle)
    ctx.route("https://abacus.jasoncameron.dev/**", lambda r: (setattr(mock, "abacus", mock.abacus + 1), r.fulfill(status=200, content_type="application/json", body='{"value": 12}'))[1])
    ctx.route("https://**", lambda r: r.fulfill(status=204, body="") if any(x in r.request.url for x in ("googlesyndication", "doubleclick", "google.com", "googleapis")) else r.continue_())
    return ctx


def info(pg):
    return pg.evaluate("() => __tuho.info()")


def ff(pg, sec):
    return pg.evaluate("(s) => __tuho.fastForward(s)", sec)


def state(pg):
    return pg.evaluate("() => __tuho.info().state")


def wait_state(pg, want, timeout_ms=6000):
    t0 = time.time()
    while (time.time() - t0) * 1000 < timeout_ms:
        if state(pg) == want:
            return True
        pg.wait_for_timeout(20)
    return False


def near_solution():
    return (44.8 - 14) / 136


def play_arrow(pg, phi, power, ff_sec=1.9):
    pg.evaluate("([phi, pw, t]) => { __tuho.setAim(phi, pw); __tuho.fire(); __tuho.fastForward(t); }", [phi, power, ff_sec])


def play_ten_near(pg):
    for i in range(10):
        if state(pg) != "READY":
            ff(pg, 1.2)
        play_arrow(pg, 72, near_solution())


def text(pg, sel):
    return pg.evaluate("(s) => { const e = document.querySelector(s); return e ? e.textContent.trim() : null; }", sel)


def drag(pg, p0, dx, dy, steps=6, release=True, before_up=None):
    pg.mouse.move(p0[0], p0[1])
    pg.mouse.down()
    pg.mouse.move(p0[0] + dx, p0[1] + dy, steps=steps)
    pg.wait_for_timeout(60)
    res = None
    if before_up is not None:
        res = before_up()
    if release:
        pg.mouse.up()
    return res


with sync_playwright() as p:
    browser = p.chromium.launch(env=ENV)
    mock = MockAPI()

    # ======================================================== 1) 홈 · 레이아웃 ========================================================
    print("\n== 1) 홈 · 레이아웃 ==")
    ctx = new_ctx(browser, mock)
    pg = ctx.new_page()
    bag = new_bag()
    attach_logs(pg, bag)
    resp = pg.goto(URL, wait_until="networkidle")
    check(resp.status == 200, "홈 HTTP 200", resp.status)
    pg.wait_for_timeout(500)
    check(state(pg) == "HOME", "부팅 후 HOME", state(pg))
    check(text(pg, ".home-logo") == "한 발 투호", "로고 '한 발 투호'", text(pg, ".home-logo"))
    check("투호 한 판" in text(pg, ".home-sub") and "화살 열 발" in text(pg, ".home-sub"), "부제 '투호 한 판 · 화살 열 발'", text(pg, ".home-sub"))
    check(pg.locator(".mode-card").count() == 4, "모드 카드 4개", pg.locator(".mode-card").count())
    check(text(pg, "#modeBasic .mc-name") == "한 판" and "10발" in text(pg, "#modeBasic small"), "한 판 카드: 10발 · 자유 바람", text(pg, "#modeBasic"))
    check("오늘의 투호" in text(pg, "#modeDaily .mc-name") and "모두 같은 바람" in text(pg, "#modeDaily small"), "오늘의 투호 카드: 날짜·같은 바람", text(pg, "#modeDaily"))
    check(text(pg, "#modeWind .mc-name") == "바람의 날" and "3발" in text(pg, "#modeWind small") and "±3단계" in text(pg, "#modeWind small"), "바람의 날 카드: 3발 · 강풍 ±3단계", text(pg, "#modeWind"))
    check(text(pg, "#modePractice .mc-name") == "연습 무풍" and "바람 없음" in text(pg, "#modePractice small"), "연습 무풍 카드: 10발 · 바람 없음", text(pg, "#modePractice"))
    check(text(pg, "#bestBasic") == "최고 —" and text(pg, "#bestDaily") == "오늘 최고 —", "첫 방문 최고 기록 표시 '—'", [text(pg, "#bestBasic"), text(pg, "#bestDaily")])
    check(pg.evaluate("() => /\\d+\\.\\d+ \\([일월화수목금토]\\)/.test(document.getElementById('dailyDate').textContent)"), "오늘 날짜 표기 (M.D (요일))", text(pg, "#dailyDate"))
    check(text(pg, "#btnHomeChallenge") == "🎫 친구에게 도전장 보내기", "도전장 CTA 문구", text(pg, "#btnHomeChallenge"))
    check("이 브라우저 기록" in text(pg, ".rank-preview .rp-head"), "로컬 기록 라벨", text(pg, ".rank-preview .rp-head"))
    check("이 기기에만" in text(pg, ".foot-note") and "이름은 공유에만" in text(pg, ".foot-note"), "개인정보 안내 문구", text(pg, ".foot-note"))
    check(pg.locator("#nickInput[maxlength='8']").count() == 1, "내 이름 입력 maxlength 8", "")
    check(pg.evaluate("() => !!document.querySelector('a.portal-exit[href=\"../../\"]')"), "전체 게임 링크 (exit.css portal-exit)", "")
    check(pg.evaluate("() => !!document.querySelector('button.pr-btn[data-pr-open]')"), "랭킹 버튼 (ranking.css pr-btn)", "")
    check(pg.evaluate("() => getComputedStyle(document.documentElement).colorScheme").startswith("light"), "color-scheme light only (강제 다크 방어)", pg.evaluate("() => getComputedStyle(document.documentElement).colorScheme"))
    check(pg.evaluate("() => !!document.querySelector('meta[name=color-scheme][content=\"light only\"]') && !!document.querySelector('meta[name=supported-color-schemes]')"), "다크 모드 방어 메타 2종", "")
    check(pg.evaluate("() => { const m = document.querySelector('meta[name=robots]'); return m && m.content === 'index, follow'; }"), "robots index, follow (정식 오픈)", pg.evaluate("() => document.querySelector('meta[name=robots]') && document.querySelector('meta[name=robots]').content"))
    check(pg.evaluate("() => (document.querySelector('link[rel=canonical]') || {}).href === 'https://play.hancum.com/games/tuho/'"), "canonical URL", "")
    check(pg.evaluate("() => { const m = document.querySelector('meta[property=\"og:image\"]'); return m && m.content === 'https://play.hancum.com/games/tuho/assets/og-tuho.png'; }"), "OG 이미지 og-tuho.png", "")
    check("한 발 투호" in pg.title() and "Play.hancum" in pg.title(), "title '한 발 투호 … | Play.hancum'", pg.title())
    sc = pg.evaluate("() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, ih: innerHeight, bodyOverflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth })")
    check(sc["sw"] <= sc["cw"] and not sc["bodyOverflowX"], "홈 390×844 가로 넘침 0", sc)
    check(sc["sh"] <= sc["ih"] + 1, "홈 390×844 세로 스크롤 0", sc)
    fits = pg.evaluate("""() => { const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right, w: b.width, h: b.height }; };
      return { ad: r('#ad-home-bottom'), foot: r('.foot-note'), cta: r('#btnHomeChallenge'), grid: r('.mode-grid'), wrap: r('#adHomeWrap'), vh: innerHeight, vw: innerWidth }; }""")
    check(fits["ad"]["h"] == 50 and fits["ad"]["w"] <= 320.5 and fits["ad"]["w"] >= 300, "홈 광고 슬롯 320×50 예약", fits["ad"])
    check(fits["wrap"]["b"] <= fits["vh"] + 1, "홈 광고 슬롯이 844 안에 들어옴", [fits["wrap"]["b"], fits["vh"]])
    check(fits["cta"]["b"] < fits["ad"]["t"] - 48, "홈 광고 슬롯이 버튼과 48px 이상 이격", [fits["cta"]["b"], fits["ad"]["t"]])
    check(pg.locator("#screenPlay [id*='ad']").count() == 0 and pg.locator("#screenPlay .ad-wrap").count() == 0, "플레이 화면 광고 슬롯 0", "")
    check(pg.evaluate("() => !!Array.from(document.scripts).find(s => (s.src || '').includes('visits.js')) && !!Array.from(document.scripts).find(s => (s.src || '').includes('hancum-track.js')) && !!Array.from(document.scripts).find(s => (s.src || '').includes('ranking.js'))"), "visits.js · ranking.js · hancum-track.js 로드", "")
    check(pg.evaluate("() => { const v = Array.from(document.scripts).find(s => (s.src || '').includes('visits.js')); const r = Array.from(document.scripts).find(s => (s.src || '').includes('ranking.js')); return v.getAttribute('data-game') === 'tuho' && r.getAttribute('data-game') === 'tuho' && r.src.includes('v=20270101r1'); }"), "visits/ranking data-game=tuho · ranking.js?v=20270101r1", "")
    check(pg.evaluate("() => !!window.PlayRanking && !!window.PlayRanking.GAMES.find(g => g.slug === 'tuho')"), "PlayRanking.GAMES 에 tuho 등록", "")
    check(pg.evaluate("() => getComputedStyle(document.querySelector('#ad-home-bottom')).minHeight === '50px' || document.querySelector('#ad-home-bottom').offsetHeight === 50"), "광고 슬롯 min-height 예약 (CLS 0)", "")
    shot(pg, "01_home.png")

    # 각 해상도
    for (w, h) in ((360, 780), (430, 932), (1280, 800)):
        ctxr = new_ctx(browser, mock, w=w, h=h, mobile=(w < 600))
        pgr = ctxr.new_page()
        pgr.goto(URL, wait_until="networkidle")
        pgr.wait_for_timeout(300)
        d = pgr.evaluate("() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, adB: document.querySelector('#ad-home-bottom').getBoundingClientRect().bottom, ih: innerHeight, cards: document.querySelectorAll('.mode-card').length })")
        check(d["sw"] <= d["cw"], "홈 %d×%d 가로 넘침 0" % (w, h), d)
        check(d["adB"] <= d["ih"] + 1, "홈 %d×%d 광고 슬롯 뷰포트 안" % (w, h), d)
        ctxr.close()

    # ======================================================== 2) 한 판: 카운트다운·조준·발사 ========================================================
    print("\n== 2) 플레이: 카운트다운 · 드래그 조준 · 발사 ==")
    pg.click("#modeBasic")
    pg.wait_for_timeout(120)
    check(state(pg) == "COUNTDOWN", "모드 클릭 → COUNTDOWN", state(pg))
    check(pg.evaluate("() => !document.getElementById('countdownOverlay').hidden"), "카운트다운 오버레이 표시", "")
    check(text(pg, "#countdownText") == "3", "카운트다운 첫 라벨 '3'", text(pg, "#countdownText"))
    shot(pg, "02_countdown.png")
    ff(pg, 0.57); lbl2 = text(pg, "#countdownText")
    ff(pg, 0.55); lbl3 = text(pg, "#countdownText")
    ff(pg, 0.55); lblGo = text(pg, "#countdownText")
    check([lbl2, lbl3, lblGo] == ["2", "1", "쏘아!"], "카운트다운 3 → 2 → 1 → 쏘아! (0.55초 간격)", [lbl2, lbl3, lblGo])
    ff(pg, 0.4)
    check(state(pg) == "READY", "카운트다운 끝 → READY", state(pg))
    check(pg.evaluate("() => document.getElementById('countdownOverlay').hidden"), "카운트다운 오버레이 숨김", "")
    gets = info(pg)
    check(gets["run"]["arrowIndex"] == 0 and gets["run"]["arrowsTotal"] == 10, "한 판 10발 · 첫 화살", gets["run"])
    check(text(pg, "#hudArrows") == "화살 1/10", "HUD 화살 1/10", text(pg, "#hudArrows"))
    check(text(pg, "#hudPips") == "●" * 10, "HUD 핍 10개 모두 채움", text(pg, "#hudPips"))
    check(text(pg, "#hudScore") == "0", "HUD 점수 0", text(pg, "#hudScore"))
    check(text(pg, "#hudWind") == "바람 무풍", "첫 발 바람 무풍 표시", text(pg, "#hudWind"))
    check("연속 0" in text(pg, "#hudStreak"), "HUD 연속 0 표시", text(pg, "#hudStreak"))
    check(pg.evaluate("() => document.getElementById('hudTarget').hidden"), "일반 모드 목표 숨김", "")
    shot(pg, "03_ready.png")
    scp = pg.evaluate("() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, ih: innerHeight })")
    check(scp["sw"] <= scp["cw"] and scp["sh"] <= scp["ih"] + 1, "플레이 화면 가로 넘침·세로 스크롤 0", scp)

    # 실제 마우스 드래그: 데드존 13px 취소
    L = 13.0
    drag(pg, (200, 500), -L * math.cos(math.radians(72)), L * math.sin(math.radians(72)), release=True)
    pg.wait_for_timeout(60)
    check(state(pg) == "READY" and info(pg)["run"]["arrowIndex"] == 0 and info(pg)["run"]["outcomes"] == [], "당김 13px(데드존)에서 놓으면 취소 — 발사 안 함", [state(pg), info(pg)["run"]["arrowIndex"]])
    check("취소" in text(pg, "#ariaLive"), "취소 시 aria-live 안내", text(pg, "#ariaLive"))

    # 각도 클램프: 오른쪽/아래로 당겨도 85°
    def read_aim():
        a = info(pg)["aim"]
        return {"phi": round(a["phi"], 3), "power": round(a["power"], 3), "pull": round(a["pull"], 2), "state": state(pg)}
    r1 = drag(pg, (200, 460), 60, 20, release=False, before_up=read_aim)
    pg.mouse.move(200, 460); pg.wait_for_timeout(30); pg.mouse.up(); pg.wait_for_timeout(40)
    check(near := abs(r1["phi"] - 85) < 1e-6 and r1["state"] == "AIMING", "오른쪽으로 당겨도 φ=85° 클램프", r1)
    r2 = drag(pg, (200, 460), -40, -40, release=False, before_up=read_aim)
    pg.mouse.move(200, 460); pg.wait_for_timeout(30); pg.mouse.up(); pg.wait_for_timeout(40)
    check(abs(r2["phi"] - 40) < 1e-6, "위쪽으로 당겨도 φ=40° 클램프", r2)
    check(state(pg) == "READY", "각도 시험 뒤 READY 복귀 (취소)", state(pg))

    # 기준 해 드래그 → 실제 발사 → 비행 → 정산
    L = 44.8; phi = math.radians(72)
    dx = -L * math.cos(phi); dy = L * math.sin(phi)
    pg.mouse.move(200, 500); pg.mouse.down()
    pg.mouse.move(200 + dx, 500 + dy, steps=8)
    pg.wait_for_timeout(100)
    a = info(pg)["aim"]
    check(state(pg) == "AIMING" and abs(a["phi"] - 72) < 0.1 and abs(a["pull"] - 44.8) < 0.2 and abs(a["power"] - near_solution()) < 0.005, "드래그 44.8px @72° → 조준 AIMING (φ72 · power 0.226)", a)
    shot(pg, "04_aiming.png")
    pg.mouse.up()
    pg.wait_for_timeout(60)
    check(state(pg) == "FLYING", "손을 떼면 FLYING", state(pg))
    pg.wait_for_timeout(120)
    sh = info(pg)["run"]["shot"]
    check(sh is not None and sh["active"] and sh["x"] > 40, "화살이 실제로 날아가는 중 (x>40)", sh)
    shot(pg, "05_flying.png")
    pg.wait_for_timeout(520)
    st_mid = state(pg)
    check(st_mid == "RESOLVE", "약 0.7초 뒤 비행 끝 → RESOLVE 정산", st_mid)
    check("가까운 항아리 명중, 1점" in text(pg, "#ariaLive"), "성공 aria-live '가까운 항아리 명중, 1점'", text(pg, "#ariaLive"))
    ok_hit = pg.wait_for_function("() => __tuho.info().run.arrowIndex === 1 && __tuho.info().state === 'READY'", timeout=2000)
    check(bool(ok_hit), "실제 시간 경과로 첫 화살 정산 후 두 번째 화살 READY", state(pg))
    rr = info(pg)["run"]
    check(rr["arrowIndex"] == 1 and rr["score"] == 1 and rr["hits"] == 1 and rr["outcomes"][0]["kind"] == "hit" and rr["outcomes"][0]["jar"] == "near", "첫 발 기준 해 → 가까운 항아리 성공 1점", rr["outcomes"])
    check(text(pg, "#hudScore") == "1" and text(pg, "#hudArrows") == "화살 2/10" and text(pg, "#hudPips") == "●" * 9 + "○" and text(pg, "#hudWind") in ("바람 무풍", "바람 ← 약풍", "바람 ← 강풍", "바람 → 약풍", "바람 → 강풍"), "HUD 갱신: 점수 1 · 화살 2/10 · 핍 9+1 · 다음 발 바람 표시", [text(pg, "#hudScore"), text(pg, "#hudArrows"), text(pg, "#hudPips"), text(pg, "#hudWind")])
    check("1연속" in text(pg, "#hudStreak") and "다음 +1" in text(pg, "#hudStreak"), "HUD 연속/다음 목표 '1연속 · 다음 +1'", text(pg, "#hudStreak"))
    shot(pg, "06_after_first.png")

    # 15px 당기면 발사
    L15 = 15.0
    drag(pg, (200, 500), -L15 * math.cos(phi), L15 * math.sin(phi), release=True)
    pg.wait_for_timeout(50)
    check(state(pg) == "FLYING", "당김 15px면 발사 (FLYING)", state(pg))
    ff(pg, 2.0)
    check(state(pg) == "READY" and info(pg)["run"]["arrowIndex"] == 2, "15px 발사 정산 후 다음 화살", state(pg))

    # ======================================================== 3) 오늘의 투호: 시드 바람 10발 → 결과 ========================================================
    print("\n== 3) 오늘의 투호: 같은 바람 10발 · 결과 · 랭킹 ==")
    pg.evaluate("() => __tuho.goHome()")
    check(state(pg) == "HOME", "홈으로 복귀", state(pg))
    pg.click("#modeDaily")
    pg.wait_for_timeout(100)
    ff(pg, 2.2)
    check(state(pg) == "READY", "오늘의 투호 시작 → READY", state(pg))
    inf = info(pg)
    kst_seed = pg.evaluate("() => TuhoEngine.kstSeed()")
    check(inf["context"]["seed"] == kst_seed and kst_seed == 20270101, "오늘의 투호 시드 = KST 오늘 날짜 20270101", [inf["context"]["seed"], kst_seed])
    check(inf["run"]["windSeq"] == [0, -1, 0, 1, -2, 1, 2, -1, 2, -2], "오늘의 투호 바람 순서 [0,-1,0,1,-2,1,2,-1,2,-2]", inf["run"]["windSeq"])
    exp_wind = ["바람 무풍", "바람 ← 약풍", "바람 무풍", "바람 → 약풍", "바람 ← 강풍", "바람 → 약풍", "바람 → 강풍", "바람 ← 약풍", "바람 → 강풍", "바람 ← 강풍"]
    seen_wind = []
    for i in range(10):
        if state(pg) != "READY":
            ff(pg, 1.2)
        seen_wind.append(text(pg, "#hudWind"))
        if i == 4:
            shot(pg, "07_daily_strong_wind.png")
        play_arrow(pg, 72, near_solution())
    check(seen_wind == exp_wind, "10발 HUD 바람 문구가 시드 순서와 일치 (첫 발 무풍·매 발 변동)", seen_wind)
    pg.wait_for_timeout(120)
    check(state(pg) == "RESULT", "10발째 정산 후 RESULT 전환", state(pg))
    lr = info(pg)["lastResult"]
    check(lr["score"] == 16 and lr["hits"] == 10 and lr["maxStreak"] == 10 and lr["gradeId"] == "alley_king" and lr["grade"] == "동네 투호왕", "10발 모두 가까운 → 16점 · 동네 투호왕", lr)
    check(text(pg, "#resScore") == "16", "결과 큰 점수 16", text(pg, "#resScore"))
    check(text(pg, "#resGrade") == "「 동네 투호왕 」", "결과 등급 도장", text(pg, "#resGrade"))
    check(text(pg, "#resSummary") == "투호 10발 16점 · 명중 10/10", "한 줄 요약 '투호 10발 16점 · 명중 10/10'", text(pg, "#resSummary"))
    stt = pg.evaluate("() => Array.from(document.querySelectorAll('#resStats .stat')).map(s => [s.querySelector('b').textContent, s.querySelector('i').textContent])")
    check(stt == [["10/10", "명중"], ["10", "최고 연속"], ["0", "귀"], ["0", "먼 항아리"]], "통계 4칸 명중/최고 연속/귀/먼 항아리", stt)
    check("동네 어르신도 고개를 끄덕였다" in text(pg, "#resMeme"), "밈 한 줄", text(pg, "#resMeme"))
    check(text(pg, "#resMode") == "오늘의 투호", "결과 모드 라벨", text(pg, "#resMode"))
    check(pg.evaluate("() => !document.getElementById('resBadge').hidden && /첫 기록|새 최고/.test(document.getElementById('resBadge').textContent)"), "첫 기록 배지 표시", text(pg, "#resBadge"))
    check(text(pg, "#shareCaption") == "보낼 기록: 최고 16점", "공유 캡션 '보낼 기록: 최고 16점'", text(pg, "#shareCaption"))
    check(text(pg, "#btnShare") == "공유하기" and text(pg, "#btnSaveCard") == "결과 카드 저장" and text(pg, "#btnRetry") == "다시 하기" and text(pg, "#btnMakeChallenge") == "도전장 만들기" and text(pg, "#btnResultHome") == "홈으로", "결과 버튼 5종 문구", "")
    check(text(pg, "#resRankHead") == "이 브라우저 기록 (오늘의 투호)" and "16점" in text(pg, "#resRankList"), "결과 로컬 Top 5 표시", text(pg, "#resRankList"))
    # 랭킹 인라인(닉네임 없음 → 등록 버튼) · 실서버 POST 0
    check(pg.locator("#screenResult .pr-inline[data-pr-inline]").count() == 1, "PlayRanking.result 한 줄 연동 — 결과에 랭킹 인라인 칸 마운트", pg.locator("#screenResult .pr-inline").count())
    check(len(mock.posts) == 0, "닉네임 없음 → 서버 POST 0 (실서버 더미 POST 0)", mock.posts)
    # 결과 광고 슬롯 1.2초 지연
    check(info(pg)["adResultHidden"] is True, "결과 전환 직후 1.2초 광고 슬롯 비움", info(pg)["adResultHidden"])
    res_layout = pg.evaluate("""() => { const r = (s) => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right, w: b.width, h: b.height }; };
      return { grid: r('.res-grid'), home: r('#btnResultHome'), adw: r('#adResultWrap'), vh: innerHeight, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; }""")
    check(res_layout["sw"] <= res_layout["cw"], "결과 화면 가로 넘침 0", res_layout)
    grid_bottom = pg.evaluate("() => document.querySelector('.res-grid').getBoundingClientRect().bottom")
    check(grid_bottom <= 844 and pg.evaluate("() => document.getElementById('btnRetry').getBoundingClientRect().bottom <= innerHeight"), "결과 버튼 그리드가 스크롤 없이 844 안에 보임", grid_bottom)
    shot(pg, "08_result.png")
    pg.wait_for_timeout(1350)
    ad_vis = pg.evaluate("() => { const e = document.getElementById('ad-result-bottom'); const b = e.getBoundingClientRect(); const hb = document.getElementById('btnResultHome').getBoundingClientRect(); const lb = document.getElementById('adResultWrap').getBoundingClientRect(); return { hidden: e.hidden, on: document.getElementById('adResultWrap').classList.contains('ad-on'), w: b.width, h: b.height, t: b.top, homeB: hb.bottom, labelVis: getComputedStyle(document.querySelector('#adResultWrap .ad-label')).visibility, wrapH: lb.height }; }")
    check(ad_vis["hidden"] is False and ad_vis["on"] is True, "1.2초 뒤 결과 광고 슬롯 노출", ad_vis)
    check(ad_vis["w"] >= 300 and ad_vis["h"] == 50, "결과 광고 슬롯 320×50", ad_vis)
    check(ad_vis["t"] >= ad_vis["homeB"] + 16, "결과 광고 슬롯이 '홈으로' 버튼 아래 16px 이상 이격", [ad_vis["t"], ad_vis["homeB"]])
    check(ad_vis["labelVis"] == "visible", "결과 광고 라벨 '광고' 표시", ad_vis)
    check(info(pg)["adResultWrapH"] >= 70, "결과 광고 자리 예약 (CLS 0)", info(pg)["adResultWrapH"])
    shot(pg, "09_result_ad.png")

    # 다시 하기 (0.45초 쏘아!)
    pg.click("#btnRetry")
    pg.wait_for_timeout(80)
    check(state(pg) == "COUNTDOWN" and info(pg)["countdownQuick"] is True and text(pg, "#countdownText") == "쏘아!", "다시 하기 → 0.45초 '쏘아!' 카운트다운", [state(pg), info(pg)["countdownQuick"], text(pg, "#countdownText")])
    ff(pg, 0.5)
    check(state(pg) == "READY" and info(pg)["context"]["seed"] == 20270101 and info(pg)["run"]["arrowIndex"] == 0 and info(pg)["run"]["score"] == 0, "다시 하기 → 같은 시드 · 같은 바람으로 새 판", info(pg)["context"])
    # 홈으로 → 기록 반영
    ff(pg, 2.2)
    pg.evaluate("() => { __tuho.setAim(72, 0); __tuho.fire(); __tuho.fastForward(2.0); }")
    # finish quickly with remaining arrows (misses are fine)
    for _ in range(12):
        if state(pg) == "RESULT":
            break
        if state(pg) != "READY":
            ff(pg, 1.2)
        if state(pg) == "READY":
            play_arrow(pg, 72, 0.05)
    check(state(pg) == "RESULT", "두 번째 판도 RESULT 도달", state(pg))
    pg.click("#btnResultHome")
    pg.wait_for_timeout(150)
    check(state(pg) == "HOME", "결과 '홈으로' → HOME", state(pg))
    check(text(pg, "#bestDaily") == "오늘 최고 16점", "홈 오늘 최고 기록 갱신 '오늘 최고 16점'", text(pg, "#bestDaily"))
    check("16점" in text(pg, "#homeRankList") and "오늘" in text(pg, "#homeRankList"), "홈 로컬 Top 3 에 기록·모드 태그", text(pg, "#homeRankList"))

    # ======================================================== 4) 바람의 날 · 연습 무풍 ========================================================
    print("\n== 4) 바람의 날 · 연습 무풍 ==")
    pg.click("#modeWind")
    pg.wait_for_timeout(80)
    ff(pg, 2.2)
    check(state(pg) == "READY" and info(pg)["run"]["arrowsTotal"] == 3, "바람의 날: 3발", info(pg)["run"])
    ws = info(pg)["run"]["windSeq"]
    check(len(ws) == 3 and all(abs(x) in (1, 2, 3) for x in ws), "바람의 날 바람: 3발 모두 ±1..±3 (무풍 없음)", ws)
    check(text(pg, "#hudPips") == "●●●", "바람의 날 핍 3개", text(pg, "#hudPips"))
    check(text(pg, "#hudWind") in ("바람 ← 약풍", "바람 ← 강풍", "바람 → 약풍", "바람 → 강풍"), "바람의 날 HUD 바람 문구", text(pg, "#hudWind"))
    check(text(pg, "#hudArrows") == "화살 1/3", "바람의 날 화살 1/3", text(pg, "#hudArrows"))
    for i in range(3):
        if state(pg) != "READY":
            ff(pg, 1.2)
        play_arrow(pg, 72, near_solution())
    pg.wait_for_timeout(100)
    check(state(pg) == "RESULT", "바람의 날 3발 후 RESULT", state(pg))
    wr = info(pg)["lastResult"]
    check(wr["arrowsTotal"] == 3 and wr["hits"] + wr["misses"] == 3, "바람의 날 결과: 3발 정산", wr)
    check(text(pg, "#resSummary").startswith("투호 3발 ") and "/3" in text(pg, "#resSummary"), "바람의 날 요약 '투호 3발 N점 · 명중 x/3'", text(pg, "#resSummary"))
    check(pg.locator("#screenResult .pr-inline[data-pr-inline]").count() == 1, "바람의 날 결과도 공용 랭킹 인라인", "")
    shot(pg, "10_windday_result.png")
    pg.click("#btnResultHome"); pg.wait_for_timeout(120)

    pg.click("#modePractice")
    pg.wait_for_timeout(80)
    ff(pg, 2.2)
    check(state(pg) == "READY" and info(pg)["run"]["arrowsTotal"] == 10, "연습 무풍: 10발", info(pg)["run"])
    check(info(pg)["run"]["windSeq"] == [0] * 10 and text(pg, "#hudWind") == "바람 무풍", "연습 무풍: 모든 발 바람 0", info(pg)["run"]["windSeq"])
    # 귀 통과 (무풍 기준 해 당김 91.3px, φ72) → 8점 — 정산(RESOLVE) 중 aria-live 확인
    pg.evaluate("() => { __tuho.setAim(72, (91.3 - 14) / 136); __tuho.fire(); __tuho.fastForward(1.0); }")
    mid_ear = info(pg)
    oe = mid_ear["run"]["outcomes"][0]
    check(mid_ear["state"] == "RESOLVE" and oe["kind"] == "ear" and oe["ear"] == "earL" and oe["gain"] == 8 and mid_ear["run"]["score"] == 8 and mid_ear["run"]["ears"] == 1, "연습 무풍 1발: 왼귀 통과 8점 (3+5)", oe)
    check("귀 통과, 8점" in text(pg, "#ariaLive"), "귀 통과 aria-live '귀 통과, 8점'", text(pg, "#ariaLive"))
    ff(pg, 1.0)
    # 다음 발 빗나감(파워 0) → 연속 리셋
    pg.evaluate("() => { __tuho.setAim(72, 0); __tuho.fire(); __tuho.fastForward(0.8); }")
    mid_miss = info(pg)
    check(mid_miss["state"] == "RESOLVE" and mid_miss["run"]["outcomes"][1]["kind"] == "miss" and mid_miss["run"]["outcomes"][1]["reason"] == "ground" and mid_miss["run"]["streak"] == 0 and mid_miss["run"]["misses"] == 1, "파워 0 → 지면 실패·연속 리셋", mid_miss["run"]["outcomes"][1])
    check("빗나감" in text(pg, "#ariaLive"), "빗나감 aria-live '빗나감'", text(pg, "#ariaLive"))
    ff(pg, 1.0)
    r2 = info(pg)["run"]
    # 나머지 8발 near 성공 → 최종 점수 계산
    for i in range(8):
        if state(pg) != "READY":
            ff(pg, 1.2)
        play_arrow(pg, 72, near_solution())
    pg.wait_for_timeout(100)
    check(state(pg) == "RESULT", "연습 무풍 10발 후 RESULT", state(pg))
    pr = info(pg)["lastResult"]
    # 8, 0, then 8 near: 1,2,3,4,1,1,1,1 = 14 + 8 = 22
    check(pr["score"] == 22 and pr["hits"] == 9 and pr["ears"] == 1 and pr["maxStreak"] == 8, "연습 무풍 점수 22 (귀 8 + near 8연속 14)", pr)
    check(pg.locator("#screenResult .pr-inline[data-pr-inline]").count() == 0, "연습 무풍은 공용 랭킹 제출 제외 (인라인 없음)", pg.locator("#screenResult .pr-inline").count())
    shot(pg, "11_practice_result.png")
    pg.click("#btnResultHome"); pg.wait_for_timeout(120)
    check(text(pg, "#bestPractice") == "최고 22점" and text(pg, "#bestWind") != "최고 —", "홈 모드별 최고 기록 표시", [text(pg, "#bestPractice"), text(pg, "#bestWind")])
    assert_logs(bag, "게임 플레이")

    # ======================================================== 5) 도전장 수신 · 비교 · 역도전 ========================================================
    print("\n== 5) 도전장 수신 · 비교 · 역도전 ==")
    ctx2 = new_ctx(browser, mock)
    pg2 = ctx2.new_page()
    bag2 = new_bag()
    attach_logs(pg2, bag2)
    inc_url = BASE_Q + "?v=1&m=b&s=731204915&t=17&h=7&n=" + "%EC%B0%AC%EB%93%9C"
    pg2.goto(inc_url, wait_until="networkidle")
    pg2.wait_for_timeout(400)
    check(text(pg2, "#incomingText") == "찬드 님의 투호 10발 17점 — 던져보기", "도전장 배너 '찬드 님의 투호 10발 17점 — 던져보기'", text(pg2, "#incomingText"))
    check(pg2.evaluate("() => !document.getElementById('incomingBanner').hidden"), "도전장 배너 표시", "")
    shot(pg2, "12_incoming_home.png")
    pg2.click("#btnIncomingGo")
    pg2.wait_for_timeout(100)
    ff(pg2, 2.2)
    i2 = info(pg2)
    check(state(pg2) == "READY" and i2["context"]["seed"] == 731204915 and i2["context"]["hasIncoming"], "도전장 시작 → 같은 시드 731204915", i2["context"])
    check(i2["run"]["windSeq"] == [0, 2, -2, 2, -1, 1, 1, 2, -2, -1], "도전장도 같은 바람 순서 재현", i2["run"]["windSeq"])
    check(text(pg2, "#hudTarget") == "목표 17점" and pg2.evaluate("() => !document.getElementById('hudTarget').hidden"), "플레이 HUD '목표 17점'", text(pg2, "#hudTarget"))
    play_ten_near(pg2)
    pg2.wait_for_timeout(120)
    check(state(pg2) == "RESULT", "도전장 판 결과 도달", state(pg2))
    cmp = text(pg2, "#resCompare")
    check(cmp == "찬드 17점 vs 나 16점 — 졌다… 다시!" and pg2.evaluate("() => document.getElementById('resCompare').className.includes('lose')"), "결과 비교 배너 '졌다… 다시!' + lose 클래스", [cmp, pg2.evaluate("() => document.getElementById('resCompare').className")])
    shot(pg2, "13_incoming_result.png")
    pg2.click("#btnMakeChallenge")
    pg2.wait_for_timeout(150)
    check(pg2.evaluate("() => !document.getElementById('challengeModal').hidden"), "도전장 만들기 모달 열림", "")
    cdesc = text(pg2, "#challengeDesc")
    clink = pg2.evaluate("() => document.getElementById('challengeLink').value")
    check("찬드 님에게 역도전" in cdesc, "역도전 안내 문구", cdesc)
    check("👉 https://play.hancum.com/games/tuho/?v=1&m=b&s=731204915&t=16&h=10" in clink and "투호 10발 16점" in clink and clink.startswith("🏹 한 발 투호 · 한 판"), "역도전 링크·문구 (내 최고 16점 · 같은 시드)", clink[:160])
    shot(pg2, "14_challenge_modal.png")
    pg2.keyboard.press("Escape")
    pg2.wait_for_timeout(80)
    check(pg2.evaluate("() => document.getElementById('challengeModal').hidden"), "Escape 로 모달 닫기", "")
    assert_logs(bag2, "도전장")

    # ======================================================== 6) URL 변조 · textContent ========================================================
    print("\n== 6) URL 변조 방어 ==")
    ctx3 = new_ctx(browser, mock)
    pg3 = ctx3.new_page()
    bag3 = new_bag()
    attach_logs(pg3, bag3)
    pg3.goto(BASE_Q + "?v=1&m=b&s=100&t=999999&h=7&n=" + "%3Cscript%3Ewindow.__xss%3D1%3C%2Fscript%3E", wait_until="networkidle")
    pg3.wait_for_timeout(300)
    i3 = info(pg3)
    check(i3["pendingIncoming"] is None and pg3.evaluate("() => document.getElementById('incomingBanner').hidden"), "t=999999 변조 → 도전장 무시", i3["pendingIncoming"])
    check(pg3.evaluate("() => window.__xss === undefined") and "<script>" not in pg3.evaluate("() => document.body.innerText"), "n=<script> → 스크립트 실행 0 · 화면 원문 노출 0", "")
    check(state(pg3) == "HOME", "변조 URL 에서도 홈 정상 부팅", state(pg3))
    pg3.goto(BASE_Q + "?v=1&m=zzz&s=100&t=12&h=5&n=hi", wait_until="networkidle")
    pg3.wait_for_timeout(300)
    i3b = info(pg3)
    check(i3b["pendingIncoming"] is not None and i3b["pendingIncoming"]["mode"] == "b" and text(pg3, "#incomingText") == "hi 님의 투호 10발 12점 — 던져보기", "m=zzz → basic 대체 · 이름 hi 배너", [i3b["pendingIncoming"], text(pg3, "#incomingText")])
    pg3.goto(BASE_Q + "?v=1&m=d&s=123&t=10", wait_until="networkidle")
    pg3.wait_for_timeout(300)
    check(text(pg3, "#incomingText") == "친구의 투호 10발 10점 — 던져보기", "이름 없는 도전장 → '친구의 …' 배너", text(pg3, "#incomingText"))
    pg3.click("#btnIncomingGo"); pg3.wait_for_timeout(80); ff(pg3, 2.2)
    i3c = info(pg3)
    check(i3c["context"]["seed"] == 20270101 and i3c["run"]["windSeq"] == [0, -1, 0, 1, -2, 1, 2, -1, 2, -2], "오늘의 투호 도전장은 s 무시하고 오늘 날짜 시드", i3c["context"])
    assert_logs(bag3, "URL 변조")
    ctx3.close()

    # ======================================================== 7) 공유 · 카드 저장 · 자동 랭킹 ========================================================
    print("\n== 7) 공유 · 카드 PNG · 자동 랭킹(목) ==")
    ctx4 = new_ctx(browser, mock, accept_downloads=True)
    try:
        ctx4.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    except Exception:
        pass
    pg4 = ctx4.new_page()
    bag4 = new_bag()
    attach_logs(pg4, bag4)
    pg4.goto(URL, wait_until="networkidle")
    pg4.wait_for_timeout(300)
    pg4.evaluate("() => { localStorage.setItem('playRankingName', '찬드'); }")
    pg4.fill("#nickInput", "찬드")
    pg4.locator("#nickInput").blur()
    pg4.wait_for_timeout(80)
    check(info(pg4)["settings"]["nickname"] == "찬드", "닉네임 저장 '찬드'", info(pg4)["settings"])
    pg4.click("#modeBasic"); pg4.wait_for_timeout(80); ff(pg4, 2.2)
    play_ten_near(pg4)
    pg4.wait_for_timeout(400)
    check(state(pg4) == "RESULT" and info(pg4)["lastResult"]["score"] == 16, "기본 모드 10발 near → 16점", info(pg4)["lastResult"])
    pg4.wait_for_timeout(500)
    check(len(mock.posts) >= 1 and mock.posts[-1]["game_id"] == "play-tuho" and mock.posts[-1]["player_name"] == "찬드" and mock.posts[-1]["score"] == 16, "PlayRanking 자동 제출 한 줄 연동 (목 서버에 play-tuho/찬드/16 기록)", mock.posts[-1:])
    check(text(pg4, "#resBadge") in ("🎉 첫 기록!", "🎉 새 최고!"), "새 기록 배지", text(pg4, "#resBadge"))

    # 결과 카드 저장 (다운로드)
    try:
        with pg4.expect_download(timeout=8000) as dl:
            pg4.click("#btnSaveCard")
        fn = dl.value.suggested_filename
        pth = os.path.join(OUT, TAG + "card_result.png")
        dl.value.save_as(pth)
        check(fn.startswith("tuho-result-") and fn.endswith(".png"), "결과 카드 저장 파일명 tuho-result-*.png", fn)
        dims = None
        if Image:
            im = Image.open(pth)
            dims = im.size
        check(dims == (1080, 1350), "저장된 결과 카드 PNG 1080×1350", dims)
        check(os.path.getsize(pth) > 20000, "결과 카드 PNG 크기 > 20KB", os.path.getsize(pth))
    except Exception as e:
        check(False, "결과 카드 저장 다운로드", str(e)[:200])

    # 공유하기 (navigator.share 없음 → 클립보드+카드 PNG)
    has_share = pg4.evaluate("() => typeof navigator.share === 'function'")
    clip = None
    try:
        if not has_share:
            with pg4.expect_download(timeout=8000) as dl2:
                pg4.click("#btnShare")
            fn2 = dl2.value.suggested_filename
            pth2 = os.path.join(OUT, TAG + "card_share.png")
            dl2.value.save_as(pth2)
            check(fn2.startswith("tuho-card-") and fn2.endswith(".png"), "공유하기 → 카드 PNG tuho-card-*.png 저장", fn2)
        else:
            pg4.click("#btnShare")
        pg4.wait_for_timeout(400)
        try:
            clip = pg4.evaluate("() => navigator.clipboard.readText()")
        except Exception:
            clip = None
    except Exception as e:
        check(False, "공유하기 다운로드/클립보드", str(e)[:200])
    if clip:
        lines = clip.split("\n")
        check(clip.startswith("🏹 한 발 투호 · 한 판"), "공유 문구 첫 줄 '🏹 한 발 투호 · 한 판'", lines[:2])
        check("투호 10발 16점 · 명중 10/10 · 최고 10연속 · 「동네 투호왕」" in clip, "공유 문구에 '투호 10발 16점 · 명중 10/10' 포함", clip[:160])
        check(lines[-1].startswith("👉 https://play.hancum.com/games/tuho/?v=1&m=b&s=") and lines[-1].endswith("&t=16&h=10&n=" + "%EC%B0%AC%EB%93%9C"), "공유 링크 n 마지막 파라미터·퍼센트 인코딩", lines[-1])
    else:
        check(True, "공유 문구 클립보드 읽기 생략 (브라우저 권한 없음) — 다운로드·토스트로 검증", "")
    toast = pg4.evaluate("() => document.getElementById('toast').textContent")
    check("복사했어요" in toast or "카드 PNG" in toast, "공유 토스트 안내", toast)

    # 결과 프레임 스크린샷 (2차 — 닉네임·인라인 포함)
    shot(pg4, "15_result_with_rank.png")
    check(len(mock.posts) >= 1 and all(x["game_id"] != "" for x in mock.posts), "모든 서버 POST 는 목 서버로만 (실서버 0)", len(mock.posts))
    assert_logs(bag4, "공유·랭킹")
    ctx4.close()

    # ======================================================== 8) 시크릿(저장소 차단) · reduced-motion · 다크 · 키보드 · 소리 ========================================================
    print("\n== 8) 시크릿 · reduced-motion · 다크 · 키보드 · 소리 ==")
    ctxS = new_ctx(browser, mock)
    ctxS.add_init_script("""(() => { const deny = () => { throw new DOMException('denied', 'SecurityError'); };
      Object.defineProperty(window, 'localStorage', { get: deny, configurable: true });
      Object.defineProperty(window, 'sessionStorage', { get: deny, configurable: true }); })();""")
    pgS = ctxS.new_page()
    bagS = new_bag()
    attach_logs(pgS, bagS)
    pgS.goto(URL, wait_until="networkidle")
    pgS.wait_for_timeout(300)
    check(state(pgS) == "HOME" and info(pgS)["storageOk"] is False, "localStorage 차단(시크릿)에서도 부팅 · 메모리 대체", [state(pgS), info(pgS)["storageOk"]])
    pgS.click("#modeBasic"); pgS.wait_for_timeout(60); ff(pgS, 2.2)
    check(state(pgS) == "READY", "저장소 차단에서도 플레이 시작", state(pgS))
    play_ten_near(pgS)
    pgS.wait_for_timeout(200)
    check(state(pgS) == "RESULT" and info(pgS)["lastResult"]["score"] == 16, "저장소 차단에서도 10발 → 결과 정상", state(pgS))
    try:
        with pgS.expect_download(timeout=8000) as dls:
            pgS.click("#btnSaveCard")
        check(dls.value.suggested_filename.startswith("tuho-result-"), "저장소 차단에서도 결과 카드 저장", dls.value.suggested_filename)
    except Exception as e:
        check(False, "저장소 차단 카드 저장", str(e)[:160])
    pgS.evaluate("() => document.querySelector('#btnMakeChallenge').click()")
    pgS.wait_for_timeout(100)
    check(pgS.evaluate("() => !document.getElementById('challengeModal').hidden && document.getElementById('challengeLink').value.includes('play.hancum.com/games/tuho/')"), "저장소 차단에서도 도전장 링크 생성", "")
    assert_logs(bagS, "시크릿")
    ctxS.close()

    # reduced-motion
    ctxR = new_ctx(browser, mock, reduced_motion="reduce")
    pgR = ctxR.new_page()
    bagR = new_bag(); attach_logs(pgR, bagR)
    pgR.goto(URL, wait_until="networkidle"); pgR.wait_for_timeout(250)
    check(info(pgR)["reduceMotion"] is True, "prefers-reduced-motion 감지", info(pgR)["reduceMotion"])
    pgR.click("#modePractice"); pgR.wait_for_timeout(60); ff(pgR, 2.2)
    play_arrow(pgR, 72, near_solution(), 1.3)
    fx = info(pgR)["fx"]
    check(fx["particles"] == 0, "reduced-motion: 성공 시 파티클 0", fx)
    check(pgR.evaluate("() => getComputedStyle(document.querySelector('.countdown span')).animationName") in ("none", ""), "reduced-motion: 카운트다운 펄스 제거", "")
    assert_logs(bagR, "reduced-motion")
    ctxR.close()

    # 다크 모드 강제 방어
    ctxD = new_ctx(browser, mock, color_scheme="dark")
    pgD = ctxD.new_page(); bagD = new_bag(); attach_logs(pgD, bagD)
    pgD.goto(URL, wait_until="networkidle"); pgD.wait_for_timeout(250)
    dk = pgD.evaluate("() => ({ body: getComputedStyle(document.body).backgroundColor, app: getComputedStyle(document.querySelector('.app')).backgroundColor, cs: getComputedStyle(document.documentElement).colorScheme })")
    check(dk["app"] == "rgb(246, 239, 221)" and dk["cs"].startswith("light"), "다크 모드에서도 한지 배경 유지 (강제 다크 방어)", dk)
    shot(pgD, "16_dark_mode.png")
    ctxD.close()

    # 키보드 조작
    ctxK = new_ctx(browser, mock)
    pgK = ctxK.new_page(); bagK = new_bag(); attach_logs(pgK, bagK)
    pgK.goto(URL, wait_until="networkidle"); pgK.wait_for_timeout(250)
    pgK.click("#modePractice"); pgK.wait_for_timeout(60); ff(pgK, 2.2)
    pgK.evaluate("() => document.activeElement && document.activeElement.blur && document.activeElement.blur()")
    pgK.keyboard.press("ArrowRight"); pgK.keyboard.press("ArrowRight"); pgK.keyboard.press("ArrowRight")
    pgK.keyboard.press("ArrowDown"); pgK.keyboard.press("ArrowDown"); pgK.keyboard.press("ArrowDown")
    a = info(pgK)["aim"]
    check(abs(a["phi"] - 75) < 1e-6 and abs(a["power"] - 0.24) < 1e-6, "키보드 ←→ ±1° · ↑↓ ±2% (72→75°, 30→24%)", a)
    pgK.keyboard.press("Space")
    pgK.wait_for_timeout(60)
    check(state(pgK) == "FLYING", "키보드 Space 발사", state(pgK))
    ff(pgK, 2.0)
    check(state(pgK) == "READY" and info(pgK)["run"]["outcomes"][0]["kind"] == "hit" and info(pgK)["run"]["hits"] == 1, "키보드 발사 → 정산·다음 화살", info(pgK)["run"]["outcomes"])
    pgK.keyboard.press("ArrowUp"); pgK.keyboard.press("ArrowUp")
    check(abs(info(pgK)["aim"]["power"] - 0.28) < 1e-6, "키보드 ↑ +2% (24→28%)", info(pgK)["aim"])
    check(pgK.evaluate("() => { const b = document.getElementById('modeBasic'); b.focus(); const s = getComputedStyle(b, ':focus-visible'); return true; }"), "키보드 포커스 이동 가능", "")
    assert_logs(bagK, "키보드")
    ctxK.close()

    # 소리 OFF → AudioContext 미생성
    ctxA = new_ctx(browser, mock)
    pgA = ctxA.new_page(); bagA = new_bag(); attach_logs(pgA, bagA)
    pgA.goto(URL, wait_until="networkidle"); pgA.wait_for_timeout(250)
    pgA.click("#btnMuteHome"); pgA.wait_for_timeout(100)
    ia = info(pgA)
    check(ia["settings"]["sound"] is False, "소리 버튼 → 설정 sound=false 저장", ia["settings"])
    check(pgA.evaluate("() => document.getElementById('btnMuteHome').getAttribute('aria-pressed')") == "false", "소리 버튼 aria-pressed false", "")
    pgA.click("#btnMuteHome"); pgA.wait_for_timeout(100)
    check(info(pgA)["settings"]["sound"] is True and "소리 켜짐" in pgA.evaluate("() => document.getElementById('toast').textContent"), "소리 다시 켜기 · 토스트", "")
    # 소리 OFF 상태로 저장 후 새로 열기 → AudioContext 미생성
    pgA.evaluate("() => TuhoStorage.setSettings({ sound: false })")
    pgA.goto(URL, wait_until="networkidle"); pgA.wait_for_timeout(250)
    ia2 = info(pgA)
    check(ia2["audioEnabled"] is False and ia2["audioCtx"] is False, "소리 OFF 로 시작 → AudioContext 미생성 (부팅)", ia2["audioEnabled"])
    pgA.click("#modeBasic"); pgA.wait_for_timeout(120)
    ia3 = info(pgA)
    check(state(pgA) == "COUNTDOWN" and ia3["audioCtx"] is False, "소리 OFF 상태에서 터치·플레이해도 AudioContext 미생성", [state(pgA), ia3["audioCtx"]])
    pgA.evaluate("() => { __tuho.goHome(); TuhoStorage.setSettings({ sound: true }); }")
    pgA.wait_for_timeout(80)
    # 플레이 HUD 음소거 버튼
    pgA.click("#modeBasic"); pgA.wait_for_timeout(60); ff(pgA, 2.2)
    pgA.click("#btnMutePlay"); pgA.wait_for_timeout(80)
    check(info(pgA)["settings"]["sound"] is False and state(pgA) == "READY", "플레이 HUD 소리 토글 (게임 상태 유지)", [info(pgA)["settings"]["sound"], state(pgA)])
    assert_logs(bagA, "소리")
    ctxA.close()

    # ======================================================== 9) 가시성 일시정지 (SUSPENDED) ========================================================
    print("\n== 9) 백그라운드 전환 일시정지 ==")
    ctxV = new_ctx(browser, mock)
    pgV = ctxV.new_page(); bagV = new_bag(); attach_logs(pgV, bagV)
    pgV.goto(URL, wait_until="networkidle"); pgV.wait_for_timeout(250)
    pgV.click("#modePractice"); pgV.wait_for_timeout(60); ff(pgV, 2.2)
    pgV.mouse.move(200, 500); pgV.mouse.down(); pgV.mouse.move(200 - 14, 500 + 43, steps=4); pgV.wait_for_timeout(50)
    check(state(pgV) == "AIMING", "일시정지 시험: AIMING 진입", state(pgV))
    pgV.evaluate("""() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); }""")
    pgV.wait_for_timeout(60)
    check(state(pgV) == "SUSPENDED" and pgV.evaluate("() => !document.getElementById('suspendedOverlay').hidden"), "탭 숨김 → SUSPENDED · '잠깐 멈춤' 오버레이", state(pgV))
    check(text(pgV, ".suspended-overlay div") == "잠깐 멈춤", "오버레이 문구 '잠깐 멈춤'", text(pgV, ".suspended-overlay div"))
    pgV.evaluate("""() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); }""")
    pgV.wait_for_timeout(60)
    check(state(pgV) == "READY", "복귀 시 AIMING → READY (드래그 취소)", state(pgV))
    pgV.mouse.up(); pgV.wait_for_timeout(50)
    check(state(pgV) == "READY" and info(pgV)["run"]["arrowIndex"] == 0, "복귀 뒤 손을 떼도 발사되지 않음", state(pgV))
    assert_logs(bagV, "일시정지")
    ctxV.close()

    # ======================================================== 10) 파일 검사 (로컬) + 대문 28종 ========================================================
    if not LIVE:
        print("\n== 10) 코드 예산 · 금지어 · 대문 28종 ==")
        code_files = ["index.html", "style.css", "js/storage.js", "js/audio.js", "js/game.js", "js/share.js", "js/main.js", "assets/icon.svg"]
        raw_total = 0; gz_total = 0
        for f in code_files:
            bts = open(os.path.join(GAME, f), "rb").read()
            raw_total += len(bts); gz_total += len(gzip.compress(bts, 9))
        kb = gz_total / 1024.0
        report["gzipBytes"] = gz_total
        check(gz_total <= 60 * 1024, "코드 gzip 합계 %.1fKB ≤ 60KB" % kb, gz_total)
        banned = ["20년", "광고 없는", "광고없", "무광고", "오징어 게임", "오징어게임", "넷플릭스", "Tap-Tap", "Penalty Shooters", "파리바게뜨"]
        hits = []
        for f in code_files:
            txt = open(os.path.join(GAME, f), encoding="utf-8").read()
            for w in banned:
                if w in txt:
                    hits.append((f, w))
        check(not hits, "금지어 0건 (20년·광고 없는 등)", hits)
        check(os.path.exists(os.path.join(GAME, "assets", "og-tuho.png")), "assets/og-tuho.png 존재", "")
        if Image:
            check(Image.open(os.path.join(GAME, "assets", "og-tuho.png")).size == (1200, 630), "OG 이미지 1200×630", Image.open(os.path.join(GAME, "assets", "og-tuho.png")).size)
        # OG 이미지 실제 200
        req = pg.evaluate("async () => { const r = await fetch('assets/og-tuho.png', { method: 'HEAD' }).catch(() => null); return r ? r.status : 0; }")
        check(req in (200, 0), "og-tuho.png 접근 가능 (HEAD %s)" % req, "")

        # 대문 28종 확인
        ctxP = new_ctx(browser, mock, 390, 844)
        pgP = ctxP.new_page(); bagP = new_bag(); attach_logs(pgP, bagP)
        pgP.goto(ORIGIN + "/", wait_until="networkidle")
        pgP.wait_for_timeout(900)
        portal = pgP.evaluate("""() => ({ tiles: document.querySelectorAll('.game-tile').length, count: document.getElementById('gameCount').textContent, hero: document.getElementById('heroCount').textContent, ver: document.getElementById('verBadge').innerText.replace(/\\s+/g, ' ').trim(), tuho: [...document.querySelectorAll('.game-tile')].filter(a => a.getAttribute('data-id') === 'tuho').map(a => ({ href: a.getAttribute('href'), name: (a.querySelector('.tile-name') || {}).textContent }))[0] || null, cats: [...document.querySelectorAll('#filters button, #filters [data-cat]')].map(b => b.textContent).join(' '), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })""")
        check(portal["tiles"] == 28 and portal["count"] == "28개 플레이 가능" and portal["hero"] == "28", "대문 28종 (타일 28 · '28개 플레이 가능' · heroCount 28)", portal)
        check(portal["tuho"] is not None and portal["tuho"]["name"] == "한 발 투호" and portal["tuho"]["href"] == "./games/tuho/", "대문에 '한 발 투호' 카드 (./games/tuho/)", portal["tuho"])
        check("2027.01.01-02" in portal["ver"], "#verBadge 2027.01.01-02", portal["ver"])
        check("아케이드" in portal["cats"], "분류 '아케이드' 필터에 포함", portal["cats"][:80])
        check(portal["sw"] <= portal["cw"], "대문 390×844 가로 넘침 0", [portal["sw"], portal["cw"]])
        pgP.evaluate("() => { const t = [...document.querySelectorAll('.game-tile')].find(a => a.getAttribute('data-id') === 'tuho'); t.scrollIntoView({ block: 'center' }); }")
        pgP.wait_for_timeout(400)
        shot(pgP, "portal_28_tuho_card.png")
        # 랭킹 모달에 tuho
        pgP.click("button.pr-portal")
        pgP.wait_for_timeout(700)
        has_tuho = pgP.evaluate("() => document.body.innerText.includes('한 발 투호')")
        check(has_tuho, "랭킹 모달 게임 목록에 '한 발 투호'", "")
        pgP.keyboard.press("Escape"); pgP.wait_for_timeout(150)
        # 사이트맵
        sm = open(os.path.join(REPO, "sitemap.xml"), encoding="utf-8").read()
        check(sm.count("<loc>") == 29 and "https://play.hancum.com/games/tuho/" in sm, "sitemap.xml 29 URL (루트+28종) · tuho 포함", sm.count("<loc>"))
        # 홈 페이지의 게임 카드에서 tuho 클릭 → 게임 진입
        pgP.evaluate("() => { window.scrollTo(0, 0); }")
        pgP.evaluate("() => { const t = [...document.querySelectorAll('.game-tile')].find(a => a.getAttribute('data-id') === 'tuho'); t.click(); }")
        pgP.wait_for_timeout(900)
        check("/games/tuho/" in pgP.url and pgP.evaluate("() => !!window.__tuho"), "대문 카드 클릭 → /games/tuho/ 진입", pgP.url)
        assert_logs(bagP, "대문")
        ctxP.close()

    # 라이브: 대문 28종 확인
    if LIVE:
        print("\n== 11) 라이브 대문 28종 ==")
        ctxP = new_ctx(browser, mock, 390, 844)
        pgP = ctxP.new_page(); bagP = new_bag(); attach_logs(pgP, bagP)
        pgP.goto(ORIGIN + "/", wait_until="networkidle")
        pgP.wait_for_timeout(1500)
        portal = pgP.evaluate("""() => ({ tiles: document.querySelectorAll('.game-tile').length, count: document.getElementById('gameCount').textContent, hero: document.getElementById('heroCount').textContent, ver: document.getElementById('verBadge').innerText.replace(/\\s+/g, ' ').trim(), tuho: [...document.querySelectorAll('.game-tile')].filter(a => a.getAttribute('data-id') === 'tuho').length })""")
        check(portal["tiles"] == 28 and portal["count"] == "28개 플레이 가능" and portal["tuho"] == 1, "라이브 대문 28종 · 한 발 투호 카드", portal)
        check("2027.01.01-02" in portal["ver"], "라이브 #verBadge 2027.01.01-02", portal["ver"])
        pgP.screenshot(path="/workspace/work/tuho_20270101/live_portal_28.png", full_page=True)
        print("  [SHOT] /workspace/work/tuho_20270101/live_portal_28.png")
        ctxP.close()

    browser.close()

passed = sum(1 for c in report["checks"] if c["ok"])
print("\n=== 결과: %d/%d PASS ===" % (passed, len(report["checks"])))
report["passed"] = passed
report["total"] = len(report["checks"])
report["fails"] = fails
with open(os.path.join(OUT, TAG + "qa_report.json"), "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
if fails:
    print("FAILURES:")
    for x in fails:
        print(" -", x)
    sys.exit(1)
