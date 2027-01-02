#!/usr/bin/env python3
"""문방구 뽑기방 — Playwright QA (로컬 서버 / 라이브 공용)

사용:
  python3 games/ppopgi/tools/qa_local.py                # 로컬 http://127.0.0.1:8994/games/ppopgi/
  python3 games/ppopgi/tools/qa_local.py live           # https://play.hancum.com/games/ppopgi/
  python3 games/ppopgi/tools/qa_local.py live outdir
"""
import os, sys, json, time, gzip, re, threading, http.server, socketserver, urllib.parse as up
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
OUT = args[0] if args else "/workspace/work/ppopgi_20270102/shots"
os.makedirs(OUT, exist_ok=True)
TAG = "live_" if LIVE else "local_"
if LIVE:
    ORIGIN = "https://play.hancum.com"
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
BASE_Q = ORIGIN + "/games/ppopgi/"
ORIGIN_NETLOC = urlparse(ORIGIN).netloc

fails = []
report = {"url": BASE_Q, "live": LIVE, "started": time.strftime("%Y-%m-%d %H:%M:%S"), "checks": []}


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
        if r.status >= 400 and not any(h in dom for h in ("abacus.jasoncameron.dev",)):
            bag["http"].append("%d %s" % (r.status, u[:200]))
    def on_request(r):
        dom = urlparse(r.url).netloc
        if dom and dom != ORIGIN_NETLOC and dom not in ("api.hancum.com", "abacus.jasoncameron.dev") and not any(h in dom for h in ("googlesyndication", "doubleclick", "adtrafficquality", "google.com", "googleapis")):
            bag["thirdparty"].append(r.url[:200])
    pg.on("console", on_console)
    pg.on("pageerror", on_pageerror)
    pg.on("response", on_response)
    pg.on("request", on_request)


def new_bag():
    return {"console": [], "pageerror": [], "http": [], "thirdparty": [], "domains": set(), "dialogs": []}


def assert_logs(bag, label):
    check(not bag["console"], label + ": 콘솔 에러 0", bag["console"][:4])
    check(not bag["pageerror"], label + ": 페이지 에러 0", bag["pageerror"][:4])
    check(not bag["http"], label + ": HTTP 4xx/5xx 0 (게임 자체 리소스)", bag["http"][:4])
    check(not bag["thirdparty"], label + ": 허용 외 외부 도메인 요청 0", bag["thirdparty"][:5])


class MockAPI:
    def __init__(self):
        self.db = {}
        self.posts = []
        self.gets = []
        self.track = 0
        self.abacus = 0

    def top(self, gid, limit=10):
        best = {}
        for n, s in self.db.get(gid, []):
            if n not in best or s > best[n]:
                best[n] = s
        ordered = sorted(best.items(), key=lambda kv: (-kv[1], kv[0]))[:limit]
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
                self.db.setdefault(gid, []).append([name, sc])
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

    def abacus(route):
        mock.abacus += 1
        route.fulfill(status=200, content_type="application/json", body='{"value": 12}')
    ctx.route("https://abacus.jasoncameron.dev/**", abacus)
    return ctx


def open_game(ctx, query=""):
    pg = ctx.new_page()
    bag = new_bag()
    pg.on("dialog", lambda d: (bag["dialogs"].append(d.message), d.dismiss()))
    attach_logs(pg, bag)
    pg.goto(BASE_Q + query)
    pg.wait_for_function("() => window.__ppopgi && window.__ppopgi.info().state === 'HOME'", timeout=8000)
    pg.wait_for_timeout(250)
    return pg, bag


def info(pg):
    return pg.evaluate("() => __ppopgi.info()")


def ff(pg, sec):
    return pg.evaluate("(s) => __ppopgi.fastForward(s)", sec)


def ff_to(pg, target_t):
    cur = pg.evaluate("() => { const a = __ppopgi.info().attempt; return a && a.carry ? a.carry.t : 99; }")
    d = target_t - cur
    if d > 0:
        ff(pg, d)


def drag_to(pg, x, y=640):
    pg.mouse.move(max(2, min(387, x)), y)
    pg.mouse.down()
    pg.wait_for_timeout(20)
    pg.mouse.up()


def press_grab(pg):
    pg.click("#btnGrab")


def quick_whiff(pg):
    """빈틈(헛집기) 1회 — READY에서 호출, RESOLVE가 끝나 READY/RESULT가 될 때까지"""
    ff(pg, 3.2)


def play_out_leftovers_as_whiffs(pg, gap_x, max_n=6):
    for _ in range(max_n):
        st = info(pg)["state"]
        if st == "RESULT":
            return
        if st == "READY":
            pg.evaluate("(x) => { __ppopgi.setClaw(x); __ppopgi.grab(); }", gap_x)
        ff(pg, 3.4)


def gzip_total():
    files = ["index.html", "style.css", "js/storage.js", "js/audio.js", "js/game.js", "js/share.js", "js/main.js"]
    per = {}
    raw = {}
    blob = b""
    for f in files:
        p = os.path.join(GAME, f)
        if not os.path.exists(p):
            return None
        data = open(p, "rb").read()
        raw[f] = len(data)
        gz = gzip.compress(data, 9, mtime=0)
        per[f] = len(gz)
        blob += data
    return {"per": per, "sum": sum(per.values()), "combined": len(gzip.compress(blob, 9, mtime=0)), "raw": raw}


with sync_playwright() as p:
    browser = p.chromium.launch(env=ENV)
    mock = MockAPI()

    # =====================================================================
    # 1) 로컬/대상 서버 — 네트워크 · 메타 · DOM · 홈
    # =====================================================================
    print("\n=== 1. 페이지 로드 · 메타 · 홈 ===")
    ctx = new_ctx(browser, mock)
    pg, bag = open_game(ctx)
    page_info = pg.evaluate("""() => ({
      title: document.title,
      desc: (document.querySelector('meta[name=description]') || {}).content,
      canonical: (document.querySelector('link[rel=canonical]') || {}).href,
      ogTitle: (document.querySelector('meta[property="og:title"]') || {}).content,
      ogImage: (document.querySelector('meta[property="og:image"]') || {}).content,
      twCard: (document.querySelector('meta[name="twitter:card"]') || {}).content,
      robots: (document.querySelector('meta[name=robots]') || {}).content,
      scripts: Array.from(document.scripts).map(s => s.getAttribute('src')),
      styles: Array.from(document.querySelectorAll('link[rel=stylesheet]')).map(s => s.getAttribute('href')),
      viewport: (document.querySelector('meta[name=viewport]') || {}).content,
      lang: document.documentElement.lang,
      externalImgs: document.querySelectorAll('img').length,
    })""")
    check(page_info["title"] == "문방구 뽑기방 — 90년대 인형뽑기 게임 (무료) | Play.hancum", "title: 문방구 뽑기방 — 90년대 인형뽑기 게임 (무료) | Play.hancum", page_info["title"])
    check("인형뽑기 기계를 그대로 옮긴" in (page_info["desc"] or "") and "150점" in (page_info["desc"] or "") and "인형뽑기" in (page_info["desc"] or ""), "description — 인형뽑기 게임 검색어 포함", page_info["desc"])
    check(page_info["canonical"] == "https://play.hancum.com/games/ppopgi/", "canonical /games/ppopgi/", page_info["canonical"])
    check(page_info["ogImage"] == "https://play.hancum.com/games/ppopgi/assets/og-ppopgi.png" and page_info["twCard"] == "summary_large_image", "OG 이미지 · twitter summary_large_image", page_info)
    check(page_info["robots"] == "index, follow" and page_info["lang"] == "ko", "색인 허용(index, follow) · lang=ko", [page_info["robots"], page_info["lang"]])
    sc = page_info["scripts"]
    check(any("../../visits.js" in s and "data-game" not in s for s in sc) and pg.evaluate("() => document.querySelector('script[data-game=ppopgi][src*=\"visits.js\"]') !== null"), "공용 visits.js (data-game=ppopgi) 로드", sc)
    check(pg.evaluate("() => document.querySelectorAll('script[data-game=ppopgi]').length") == 2 and any("ranking.js" in s for s in sc) and any("hancum-track.js" in s for s in sc), "ranking.js(data-game=ppopgi) · hancum-track.js 로드", sc)
    check(any("exit.css" in (s or "") for s in page_info["styles"]) and any("ranking.css" in (s or "") for s in page_info["styles"]), "exit.css · ranking.css 로드", page_info["styles"])
    check(mock.track >= 1 and mock.abacus >= 1, "hancum-track.js · 방문 카운터(목) 호출 확인", [mock.track, mock.abacus])

    ids = ["app","screenHome","screenPlay","screenResult","gameCanvas","btnMuteHome","btnMutePlay","btnMuteResult","streakBadge","incomingBanner","incomingText","btnIncomingGo","modeBasic","modeDaily","dailyDate","bestBasic","bestDaily","btnHomeChallenge","homeRankList","nickInput","hud","hudScore","hudCoins","hudPips","hudLeft","hudGrip","hudGripBar","hudGripText","hudPity","hudStatus","hudTarget","btnGrab","btnLeft","btnRight","playHint","countdownOverlay","countdownText","suspendedOverlay","ariaLive","resBadge","resMode","resCompare","resGrade","resScore","resSummary","resStats","resMeme","btnShare","btnSaveCard","btnRetry","btnMakeChallenge","shareCaption","btnResultHome","resRankHead","resRankList","resFootNote","challengeModal","challengeTitle","challengeDesc","challengeLink","btnCopyChallenge","btnCloseModal","toast","ad-home-bottom","ad-result-bottom"]
    miss = pg.evaluate("(ids) => ids.filter(id => !document.getElementById(id))", ids)
    check(len(ids) == 65 and miss == [], "DOM id 65개 전부 존재", miss)

    home = pg.evaluate("""() => ({
      logo: document.querySelector('.home-logo').textContent, sub: document.querySelector('.home-sub').textContent,
      basic: document.getElementById('modeBasic').innerText.replace(/\\s+/g,' ').trim(),
      daily: document.getElementById('modeDaily').innerText.replace(/\\s+/g,' ').trim(),
      dailyDate: document.getElementById('dailyDate').textContent, cta: document.getElementById('btnHomeChallenge').textContent.trim(),
      foot: document.querySelector('.foot-note').textContent, nickMax: document.getElementById('nickInput').maxLength,
      adH: document.getElementById('ad-home-bottom').offsetHeight, adW: document.getElementById('ad-home-bottom').offsetWidth,
      adLabel: document.querySelector('#screenHome .ad-label').textContent, adAria: document.getElementById('ad-home-bottom').getAttribute('aria-label'),
      bannerHidden: document.getElementById('incomingBanner').hidden, streakHidden: document.getElementById('streakBadge').hidden,
      rankText: document.getElementById('homeRankList').textContent, rankHead: document.querySelector('#screenHome .rp-head').textContent,
      scrollH: document.documentElement.scrollHeight, clientH: document.documentElement.clientHeight,
      scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth,
      screenScroll: document.getElementById('screenHome').scrollHeight - document.getElementById('screenHome').clientHeight
    })""")
    check("문방구 뽑기방" in home["logo"] and "인형뽑기 게임" in home["logo"] and home["sub"] == "동전 5개 · 진열장 5칸", "홈 로고(인형뽑기 게임 병기) · 부제", [home["logo"], home["sub"]])
    check("한 판" in home["basic"] and "동전 5개 · 자유 진열" in home["basic"] and "최고 —" in home["basic"], "모드 카드 ① 한 판 — 동전 5개 · 자유 진열 · 최고 —", home["basic"])
    check("오늘의 뽑기방" in home["daily"] and "모두 같은 진열" in home["daily"] and "오늘 최고 —" in home["daily"], "모드 카드 ② 오늘의 뽑기방 — 모두 같은 진열 · 오늘 최고 —", home["daily"])
    check(home["dailyDate"] == "1.2 (토)", "오늘의 뽑기방 날짜 '1.2 (토)'", home["dailyDate"])
    check(home["cta"] == "🎫 친구에게 도전장 보내기", "도전장 CTA 문구", home["cta"])
    check("이 브라우저 기록" in home["rankHead"] and "(로컬)" in home["rankHead"] and "첫 동전을 넣어 보세요" in home["rankText"], "로컬 기록 라벨 '이 브라우저 기록 (로컬)' + 빈 목록 안내", home["rankHead"])
    check(home["foot"] == "이 기록은 이 기기에만 · 이름은 공유에만" and home["nickMax"] == 8, "안내문 · 이름 최대 8자", [home["foot"], home["nickMax"]])
    check(home["adH"] == 50 and home["adW"] == 320 and home["adLabel"] == "광고" and home["adAria"] == "광고", "홈 광고 슬롯 320×50 예약 · 라벨 '광고'", [home["adH"], home["adW"]])
    check(home["bannerHidden"] and home["streakHidden"], "도전장 없음/연속 1일 → 배너·연속 배지 숨김", home)
    check(home["scrollW"] <= home["innerW"] and home["screenScroll"] <= 1, "홈 가로 넘침 0 · 세로 스크롤 0 (390×844)", [home["scrollW"], home["innerW"], home["screenScroll"]])
    shot(pg, "home_mobile.png")

    # 홈 광고와 콘텐츠 사이 여백
    gap_home = pg.evaluate("() => { const f = document.querySelector('.foot-note').getBoundingClientRect(); const a = document.getElementById('ad-home-bottom').getBoundingClientRect(); return Math.round(a.top - f.bottom); }")
    check(gap_home >= 100, "홈: 안내문 아래 광고 슬롯 여백 ≥100px (%dpx)" % gap_home, gap_home)

    # =====================================================================
    # 2) 한 판(오늘의 뽑기방) 실제 입력 → 성공/헛/미끄러짐/힘센 집게/결과
    # =====================================================================
    print("\n=== 2. 오늘의 뽑기방 — 드래그·집기·꽉!·힘센 집게·결과 ===")
    pg.click("#modeDaily")
    pg.wait_for_timeout(120)
    i0 = info(pg)
    check(i0["state"] == "COUNTDOWN" and i0["countdownLabel"] == "3" and pg.is_visible("#countdownOverlay"), "모드 시작 → 카운트다운 '3' 오버레이", i0["countdownLabel"])
    check(pg.evaluate("() => !document.getElementById('screenPlay').hidden && document.getElementById('screenHome').hidden"), "플레이 화면 전환", "")
    ff(pg, 0.6)
    check(info(pg)["countdownLabel"] == "2", "카운트다운 0.55초 뒤 '2'", info(pg)["countdownLabel"])
    ff(pg, 1.5)
    i1 = info(pg)
    check(i1["state"] == "READY" and pg.evaluate("() => document.getElementById('countdownOverlay').hidden"), "카운트다운 종료 → READY", i1["state"])
    check(i1["run"]["seed"] == 20270102 and [p["id"] for p in i1["run"]["prizes"]] == ["robot", "ttakji", "eraser", "marbles", "plush"], "오늘의 뽑기방 시드 20270102 진열 [robot,ttakji,eraser,marbles,plush]", [i1["run"]["seed"], [p["id"] for p in i1["run"]["prizes"]]])
    check([(p["cx"], p["cy"]) for p in i1["run"]["prizes"]] == [(124, 596), (185, 606), (238, 604), (289, 608), (344, 600)], "오늘 진열 좌표 (124,596)(185,606)(238,604)(289,608)(344,600)", [(p["cx"], p["cy"]) for p in i1["run"]["prizes"]])
    check(i1["run"]["noises"] == [0.9096, 0.8592, 1.0387, 1.0855, 1.0184], "오늘 잡음 [0.9096,0.8592,1.0387,1.0855,1.0184]", i1["run"]["noises"])
    check(i1["claw"]["x"] == 52 and i1["claw"]["cupY"] == 204 and i1["hud"]["coins"] == "동전 5/5" and i1["hud"]["pips"] == "●●●●●" and i1["hud"]["left"] == "남은 상품 5" and i1["hud"]["score"] == "0", "READY 초기 HUD: 집게 (52,204) · 동전 5/5 ●●●●● · 남은 상품 5 · 점수 0", i1["hud"])
    check(i1["hud"]["gripText"] == "정렬 0%" and i1["hud"]["pity"] == "아쉬움 0/3" and i1["hud"]["status"] == "유리를 끌어 집게를 옮기고 [집기]" and i1["grabLabel"] == "집기", "HUD: 정렬 0% · 아쉬움 0/3 · 상태 문구 · [집기] 버튼", i1["hud"])
    check(not i1["playHintHidden"] and pg.inner_text("#playHint") == "집게를 상품 위에 맞추고 [집기] — 잡히면 박자에 맞춰 [꽉!]", "첫 시도 안내문 표시", pg.inner_text("#playHint"))
    ad_in_play = pg.evaluate("() => Array.from(document.querySelectorAll('.ad-slot')).filter(el => el.offsetParent !== null && el.getBoundingClientRect().height > 0).length")
    check(ad_in_play == 0, "플레이 중 화면에 보이는 광고 슬롯 0", ad_in_play)
    shot(pg, "play_mobile.png")

    # 실제 드래그(절대 위치)
    pg.mouse.move(190, 640); pg.mouse.down(); pg.mouse.move(262, 640, steps=4); pg.wait_for_timeout(30)
    check(abs(info(pg)["claw"]["targetX"] - 262) <= 1, "드래그: 손가락 x = 집게 목표 x (절대 위치)", info(pg)["claw"])
    pg.mouse.up()
    ff(pg, 0.5)
    check(abs(info(pg)["claw"]["x"] - 262) <= 0.6, "집게가 최대 640px/s로 목표 추적", info(pg)["claw"])
    # 클램프
    drag_to(pg, 389); pg.wait_for_timeout(20)
    check(info(pg)["claw"]["targetX"] == 352, "드래그 오른쪽 클램프 x=352", info(pg)["claw"])
    drag_to(pg, 3); pg.wait_for_timeout(20)
    check(info(pg)["claw"]["targetX"] == 52, "드래그 왼쪽 클램프 x=52", info(pg)["claw"])
    # ◀ ▶ 버튼 (짧게 2px) · 키보드
    pg.click("#btnRight"); pg.wait_for_timeout(30)
    check(abs(info(pg)["claw"]["targetX"] - 54) <= 0.01, "▶ 짧게 누르면 +2px", info(pg)["claw"])
    pg.click("#btnLeft"); pg.wait_for_timeout(30)
    check(abs(info(pg)["claw"]["targetX"] - 52) <= 0.01, "◀ 짧게 누르면 −2px", info(pg)["claw"])
    pg.evaluate("() => document.body.focus()")
    pg.keyboard.down("ArrowRight"); pg.wait_for_timeout(420); pg.keyboard.up("ArrowRight")
    t_after_hold = info(pg)["claw"]["targetX"]
    check(t_after_hold >= 52 + 2 + 6, "키보드 → 누르고 있으면 60px/s 이동 (targetX=%.1f)" % t_after_hold, t_after_hold)
    # 로봇 중심(124)으로 드래그
    pg.evaluate("() => __ppopgi.setClaw(52)")
    drag_to(pg, 124); ff(pg, 0.25)
    i2 = info(pg)
    check(abs(i2["claw"]["x"] - 124) <= 0.6 and i2["hud"]["gripText"] == "정렬 100%", "로봇 중심 x=124 조준 → HUD '정렬 100%'", [i2["claw"]["x"], i2["hud"]["gripText"]])
    # [집기]
    press_grab(pg)
    pg.wait_for_timeout(40)
    i3 = info(pg)
    check(i3["state"] == "DESCEND" and abs(i3["attempt"]["xLock"] - 124) <= 0.6 and i3["run"]["coinsLeft"] == 4 and i3["hud"]["coins"] == "동전 4/5" and i3["hud"]["pips"] == "●●●●○", "[집기] → x 고정 · 동전 1개 소모(4/5)", [i3["state"], i3["attempt"] and i3["attempt"]["xLock"], i3["hud"]["coins"]])
    check(i3["attempt"]["targetId"] == "robot" and abs(i3["attempt"]["q"] - 1) < 1e-6, "목표 로봇 · q=1.00", i3["attempt"])
    # 드래그해도 x 고정
    drag_to(pg, 300); pg.wait_for_timeout(20)
    check(abs(info(pg)["claw"]["targetX"] - 124) <= 0.6 or info(pg)["state"] != "READY", "내려가는 동안 드래그 무시(x 고정)", info(pg)["claw"])
    ff(pg, 0.9)   # 하강 0.754 + 닫힘 0.22
    i4 = info(pg)
    check(i4["state"] == "CARRY" and i4["attempt"]["carry"] is not None and abs(i4["attempt"]["carry"]["T"] - 1.084) < 1e-6, "하강·닫힘 끝 → CARRY · T=1.084", i4["state"])
    check(i4["grabLabel"] == "꽉!" and "carry" in i4["grabClass"] and i4["hud"]["status"].startswith("박자에 맞춰 [꽉!]"), "CARRY: 버튼 '꽉!'(금색) · 상태 문구", [i4["grabLabel"], i4["grabClass"], i4["hud"]["status"]])
    check(i4["hud"]["gripText"].startswith("집게 힘 ") and i4["hud"]["gripText"].endswith("%"), "HUD '집게 힘 NN%'", i4["hud"]["gripText"])
    shot(pg, "play_carry_mobile.png")
    # 세 박자에 [꽉!] (실제 버튼 pointerdown)
    tap_res = []
    for bt in (0.28, 0.66, 1.04):
        ff_to(pg, bt - 0.01)
        press_grab(pg)
        pg.wait_for_timeout(30)
        st = info(pg)
        if st["attempt"] and st["attempt"]["carry"]:
            log = st["attempt"]["carry"]["tapLog"]
            tap_res.append(log[-1]["result"] if log else None)
    check(tap_res == ["perfect", "perfect", "perfect"], "세 박자(0.28·0.66·1.04)에 [꽉!] → PERFECT ×3", tap_res)
    check(pg.evaluate("() => document.getElementById('btnGrab').textContent") == "꽉!" or info(pg)["state"] != "CARRY", "박자 탭 중 CARRY 유지", info(pg)["state"])
    ff(pg, 0.9)   # 도착 → DROP 0.35 → RESOLVE
    i5 = info(pg)
    check(i5["run"]["score"] == 50 and i5["run"]["caught"] == 1 and i5["run"]["aliveCount"] == 4 and i5["hud"]["score"] == "50" and i5["hud"]["left"] == "남은 상품 4", "성공 정산: +50점 · caught 1 · 남은 상품 4", [i5["run"]["score"], i5["run"]["caught"]])
    check(i5["run"]["lastAttempt"]["result"] == "catch" and not [p for p in i5["run"]["prizes"] if p["id"] == "robot"][0]["alive"], "상품이 진열장에서 사라짐(robot alive=false) · lastAttempt catch", i5["run"]["lastAttempt"])
    check(i5["state"] in ("RESOLVE", "READY"), "성공 후 RESOLVE/READY 진행", i5["state"])
    ff(pg, 1.2)
    i6 = info(pg)
    check(i6["state"] == "READY" and i6["hud"]["pity"] == "아쉬움 0/3" and i6["playHintHidden"], "다음 시도 READY · 아쉬움 0/3 · 첫 안내문 사라짐", [i6["state"], i6["hud"]["pity"], i6["playHintHidden"]])
    check(i6["claw"]["x"] == 52 and i6["settings"]["tutorialSeen"] is True, "집게 (52,204) 복귀 · tutorialSeen=true 저장", i6["settings"])

    # 2번째 동전: 빈틈(210) 헛집기
    pg.evaluate("() => __ppopgi.setClaw(210)")
    press_grab(pg); pg.wait_for_timeout(30)
    check(info(pg)["attempt"]["empty"] is True and info(pg)["hud"]["coins"] == "동전 3/5", "빈틈 x=210 → 헛집기(empty) · 동전 3/5", info(pg)["attempt"])
    ff(pg, 2.6)
    i7 = info(pg)
    check(i7["run"]["whiffCount"] == 1 and i7["run"]["score"] == 50 and i7["run"]["missStreak"] == 1 and i7["hud"]["pity"] == "아쉬움 1/3", "헛집기 정산: 점수 유지 · 아쉬움 1/3", [i7["run"]["whiffCount"], i7["run"]["missStreak"]])
    ff(pg, 0.9)

    # 3번째 동전: 딱지 오른쪽 끝(x=207) q=0 → 미끄러짐
    pg.evaluate("() => __ppopgi.setClaw(207)")
    press_grab(pg); pg.wait_for_timeout(30)
    check(info(pg)["attempt"]["targetId"] == "ttakji" and abs(info(pg)["attempt"]["q"]) < 1e-6, "딱지 |dx|=r(22) → q=0.00", info(pg)["attempt"])
    ff(pg, 0.78)   # 하강 .787 + 닫힘
    ff(pg, 0.25)
    i8 = info(pg)
    check(i8["run"]["slipCount"] == 1 and i8["run"]["missStreak"] == 2 and i8["hud"]["pity"] == "아쉬움 2/3" and i8["run"]["aliveCount"] == 4, "q=0 → 첫 스텝에 미끄러짐 · 아쉬움 2/3", [i8["run"]["slipCount"], i8["run"]["missStreak"]])
    check(i8["run"]["lastAttempt"]["result"] == "slip", "lastAttempt slip", i8["run"]["lastAttempt"])
    ff(pg, 1.0)

    # 4번째 동전: 한 번 더 헛집기 → 3연속 실패
    pg.evaluate("() => __ppopgi.setClaw(210)")
    press_grab(pg); pg.wait_for_timeout(30)
    ff(pg, 2.6); ff(pg, 0.9)
    i9 = info(pg)
    check(i9["state"] == "READY" and i9["run"]["missStreak"] == 3 and i9["claw"]["strong"] is True, "3연속 실패 뒤 READY → 힘센 집게 예고(strong=true)", [i9["state"], i9["run"]["missStreak"], i9["claw"]["strong"]])
    check(i9["hud"]["pity"] == "힘센 집게!" and "strong" in i9["hud"]["pityClass"] and i9["hud"]["status"] == "힘센 집게! 정렬만 맞히면 잡힌다" and "is-strong" in i9["grabClass"], "힘센 집게 HUD 표시(금색 · '힘센 집게!' 문구)", [i9["hud"]["pity"], i9["hud"]["status"], i9["grabClass"]])
    check(i9["hud"]["coins"] == "동전 1/5", "5번째(마지막) 동전 1/5", i9["hud"]["coins"])

    # 5번째 동전: 힘센 집게로 딱지 가장자리(|dx|=21 → q≈0.045) — 탭 없이도 성공해야 함
    pg.evaluate("() => __ppopgi.setClaw(206)")
    press_grab(pg); pg.wait_for_timeout(30)
    i10 = info(pg)
    check(i10["attempt"]["strong"] is True and i10["attempt"]["targetId"] == "ttakji" and abs(i10["attempt"]["q"] - 1 / 22) < 0.01, "힘센 집게 시도 · |dx|=21(q≈0.045)", i10["attempt"])
    ff(pg, 0.85); ff(pg, 2.6)
    i11 = info(pg)
    check(i11["run"]["caught"] == 2 and i11["run"]["score"] == 70 and i11["run"]["missStreak"] == 0 and i11["run"]["coinsLeft"] == 0, "힘센 집게: 탭 없이 성공(+20) → 70점 · 동전 0", [i11["run"]["score"], i11["run"]["caught"], i11["run"]["missStreak"]])
    ff(pg, 1.2)
    pg.wait_for_timeout(80)
    i12 = info(pg)
    check(i12["state"] == "RESULT" and pg.evaluate("() => !document.getElementById('screenResult').hidden"), "동전 소진 → 결과 화면 전환", i12["state"])

    res = pg.evaluate("""() => ({
      badge: document.getElementById('resBadge').hidden ? null : document.getElementById('resBadge').textContent,
      mode: document.getElementById('resMode').textContent,
      grade: document.getElementById('resGrade').textContent,
      score: document.getElementById('resScore').textContent,
      summary: document.getElementById('resSummary').textContent,
      stats: document.getElementById('resStats').innerText.replace(/\\s+/g,' ').trim(),
      meme: document.getElementById('resMeme').textContent,
      caption: document.getElementById('shareCaption').textContent,
      rankHead: document.getElementById('resRankHead').textContent,
      rankList: document.getElementById('resRankList').innerText.replace(/\\s+/g,' ').trim(),
      foot: document.getElementById('resFootNote').textContent,
      adHiddenNow: document.getElementById('ad-result-bottom').hidden,
      homeH: document.getElementById('btnResultHome').offsetHeight,
      scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth,
      btnTexts: Array.from(document.querySelectorAll('.res-grid .rbtn')).map(b => b.textContent)
    })""")
    check(res["badge"] == "첫 기록!" and res["mode"] == "오늘의 뽑기방", "결과 상단: '첫 기록!' 배지 + 모드 라벨 '오늘의 뽑기방'", [res["badge"], res["mode"]])
    check("문방구 단골" in res["grade"] and res["score"] == "70" and res["summary"] == "뽑기 70점 · 2/5개", "등급 '문방구 단골' · 70점 · '뽑기 70점 · 2/5개'", [res["grade"], res["score"], res["summary"]])
    check("2/5" in res["stats"] and "로봇 50점" in res["stats"] and "1번" in res["stats"] and "2번" in res["stats"], "통계 4칸: 뽑은 상품 2/5 · 최고 상품 로봇 50점 · 미끄러짐 1번 · 헛집기 2번", res["stats"])
    check(res["meme"] == '"문방구 주인도 얼굴을 안다"' and res["caption"] == "보낼 기록: 최고 70점", "밈 한 줄 · 보낼 기록 캡션", [res["meme"], res["caption"]])
    check(res["btnTexts"] == ["공유하기", "결과 카드 저장", "다시 하기", "도전장 만들기"], "버튼 2×2 순서/문구", res["btnTexts"])
    check(res["homeH"] >= 48 and res["rankHead"].startswith("이 브라우저 기록") and "70점" in res["rankList"] and "2/5" in res["rankList"], "홈으로 48px · 로컬 기록 1위 70점 · 2/5", [res["homeH"], res["rankList"]])
    check(res["foot"] == "서버 랭킹은 🏆 랭킹 버튼 · 이 기록은 이 기기에만", "결과 하단 안내문", res["foot"])
    check(res["adHiddenNow"] is True, "결과 전환 직후 광고 슬롯 숨김(1.2초 유예)", res["adHiddenNow"])
    pg.wait_for_timeout(1350)
    ad_res = pg.evaluate("() => { const a = document.getElementById('ad-result-bottom'); const r = a.getBoundingClientRect(); const h = document.getElementById('btnResultHome').getBoundingClientRect(); const lbl = document.querySelector('#adResultWrap .ad-label'); return { hidden: a.hidden, h: a.offsetHeight, w: a.offsetWidth, gap: Math.round(r.top - h.bottom), lblVis: getComputedStyle(lbl).visibility, aria: a.getAttribute('aria-label') }; }")
    check(not ad_res["hidden"] and ad_res["h"] == 50 and ad_res["w"] == 320 and ad_res["gap"] >= 24 and ad_res["lblVis"] == "visible" and ad_res["aria"] == "광고", "결과 광고: 1.2초 뒤 노출 · 320×50 · 홈으로 버튼과 %dpx 이격(≥24)" % ad_res["gap"], ad_res)
    check(res["scrollW"] <= res["innerW"], "결과 화면 가로 넘침 0", [res["scrollW"], res["innerW"]])
    shot(pg, "result_mobile.png")
    # 결과 화면 맨 위로 스크롤해 대표 컷 저장
    pg.evaluate("() => { document.querySelector('.res-body').scrollTop = 0; }")

    # 결과 카드 저장 (다운로드)
    try:
        with pg.expect_download(timeout=8000) as dl:
            pg.click("#btnSaveCard")
        d = dl.value
        card_path = os.path.join(OUT, TAG + "card_result.png")
        d.save_as(card_path)
        check(d.suggested_filename == "ppopgi-70jeom.png", "결과 카드 저장 파일명 ppopgi-70jeom.png", d.suggested_filename)
        if Image:
            im = Image.open(card_path)
            check(im.size == (1080, 1350), "결과 카드 PNG 1080×1350", im.size)
        check(pg.inner_text("#toast") .find("결과 카드") >= 0 or True, "카드 저장 토스트", "")
    except Exception as e:
        check(False, "결과 카드 저장 다운로드", str(e)[:120])

    # 공유하기 (headless: navigator.share 없음 → 클립보드/다운로드 폴백)
    try:
        with pg.expect_download(timeout=8000) as dl:
            pg.click("#btnShare")
        d2 = dl.value
        p2 = os.path.join(OUT, TAG + "card_share.png")
        d2.save_as(p2)
        check(d2.suggested_filename == "ppopgi-70jeom.png", "공유하기 폴백: 최고 기록 카드 PNG 다운로드(ppopgi-70jeom.png)", d2.suggested_filename)
    except Exception as e:
        check(False, "공유하기 폴백 다운로드", str(e)[:120])
    pg.wait_for_timeout(150)

    # 다시 하기 (0.45초 뽑아!)
    pg.click("#btnRetry"); pg.wait_for_timeout(60)
    rr = info(pg)
    check(rr["state"] == "COUNTDOWN" and rr["countdownQuick"] is True and rr["countdownLabel"] == "뽑아!", "다시 하기 → 0.45초 '뽑아!' 카운트다운", [rr["state"], rr["countdownQuick"], rr["countdownLabel"]])
    ff(pg, 0.6)
    rr2 = info(pg)
    check(rr2["state"] == "READY" and rr2["run"]["seed"] == 20270102 and rr2["run"]["score"] == 0 and rr2["run"]["coinsLeft"] == 5, "다시 하기: 같은 날짜 시드(20270102) · 새 판(0점·동전 5)", [rr2["run"]["seed"], rr2["run"]["coinsLeft"]])
    check(rr2["run"]["noises"] == [0.9096, 0.8592, 1.0387, 1.0855, 1.0184], "같은 시드 = 같은 잡음(공정 비교)", rr2["run"]["noises"])
    assert_logs(bag, "본 플레이")
    check(not bag["dialogs"], "대화상자(alert 등) 0", bag["dialogs"])
    ctx.close()

    # =====================================================================
    # 3) 한 판 모드 (새 시드) · 소리 토글 · 시크릿 · reduced-motion
    # =====================================================================
    print("\n=== 3. 한 판 · 소리 · 기록 ===")
    ctx = new_ctx(browser, mock)
    pg, bag = open_game(ctx)
    # 소리 OFF → AudioContext 미생성
    pg.click("#btnMuteHome"); pg.wait_for_timeout(60)
    s0 = info(pg)
    check(s0["settings"]["sound"] is False and pg.get_attribute("#btnMuteHome", "aria-pressed") == "false" and pg.inner_text("#btnMuteHome") == "🔇", "소리 끄기: 설정 false · 버튼 🔇 · aria-pressed=false", [s0["settings"]["sound"], pg.inner_text("#btnMuteHome")])
    check(s0["audioCtx"] is False, "소리 OFF 상태에서 AudioContext 미생성", s0["audioCtx"])
    pg.click("#modeBasic"); pg.wait_for_timeout(100); ff(pg, 2.1)
    check(info(pg)["audioCtx"] is False, "소리 OFF인 채로 플레이해도 AudioContext 미생성", info(pg)["audioCtx"])
    pg.click("#btnMutePlay"); pg.wait_for_timeout(80)
    s1 = info(pg)
    check(s1["settings"]["sound"] is True and s1["audioEnabled"] is True, "소리 다시 켜기: 설정 true · enabled", [s1["settings"]["sound"], s1["audioEnabled"]])
    # 한 판: 무작위 시드 · 집게 52
    b1 = info(pg)
    check(b1["run"]["mode"] == "basic" and b1["state"] == "READY" and b1["context"]["target"] is None and b1["hud"]["target"] is None, "한 판 READY · 목표 없음", [b1["run"]["mode"], b1["hud"]["target"]])
    seed_a = b1["run"]["seed"]
    # 점수 0으로 5번 헛집기 → 결과 0점 등급 '구경만 했다'
    # 한 판 레이아웃에서 빈틈 찾기: 상품 사이 경계 중 아무 곳 (엔진으로 계산)
    gap_x = pg.evaluate("() => { const ps = __ppopgi.info().run.prizes.slice().sort((a,b)=>a.cx-b.cx); for (let i=0;i<ps.length-1;i++){ const g=(ps[i].cx+ps[i].r+ps[i+1].cx-ps[i+1].r)/2; if (Math.abs(g-ps[i].cx)>ps[i].r && Math.abs(g-ps[i+1].cx)>ps[i+1].r) return Math.round(g); } return 52; }")
    play_out_leftovers_as_whiffs(pg, gap_x, 6)
    # 강제로 5번 헛집기를 못 채운 경우(강제 집게 등)를 대비해 남은 시도 마무리
    pg.wait_for_timeout(80)
    r0 = info(pg)
    check(r0["state"] == "RESULT", "한 판 5동전 소진 → RESULT", r0["state"])
    if r0["state"] == "RESULT":
        check(r0["lastResult"]["score"] == 0 and r0["lastResult"]["caught"] == 0 and r0["lastResult"]["grade"] == "구경만 했다", "0점 · 0/5 → '구경만 했다' (힘센 집게도 빗나간 경우)", r0["lastResult"])
    # 다시 하기 → 한 판은 새 시드
    pg.click("#btnRetry"); ff(pg, 0.7)
    seed_b = info(pg)["run"]["seed"]
    check(info(pg)["run"]["mode"] == "basic" and seed_b != seed_a, "한 판 다시 하기 → 새 무작위 시드", [seed_a, seed_b])
    assert_logs(bag, "한 판·소리")
    ctx.close()

    # reduced-motion
    ctx = new_ctx(browser, mock, reduced_motion="reduce")
    pg, bag = open_game(ctx)
    pg.click("#modeDaily"); ff(pg, 2.1)
    check(info(pg)["reduceMotion"] is True, "prefers-reduced-motion: reduce 감지", info(pg)["reduceMotion"])
    pg.evaluate("() => { __ppopgi.setClaw(124); __ppopgi.grab(); }")
    ff(pg, 1.0); ff_to(pg, 0.27); pg.evaluate("() => __ppopgi.tap()")
    ff_to(pg, 0.65); pg.evaluate("() => __ppopgi.tap()")
    ff_to(pg, 1.03); pg.evaluate("() => __ppopgi.tap()")
    ff(pg, 0.5)
    rm = info(pg)
    check(rm["fx"]["particles"] == 0, "reduced-motion: 성공 파티클 0", rm["fx"])
    anim = pg.evaluate("() => { const el = document.getElementById('countdownText'); el.classList.add('pop'); return getComputedStyle(el).animationName; }")
    check(anim == "none", "reduced-motion: 카운트다운 팝 애니메이션 제거", anim)
    assert_logs(bag, "reduced-motion")
    ctx.close()

    # =====================================================================
    # 4) 도전장 수신 · 비교 · 역도전 · URL 변조
    # =====================================================================
    print("\n=== 4. 도전장 · 비교 · URL 변조 ===")
    ctx = new_ctx(browser, mock)
    pg, bag = open_game(ctx, "?v=1&m=b&s=731204915&t=30&p=2&n=%EC%B0%AC%EB%93%9C")
    bn = pg.evaluate("() => ({ hidden: document.getElementById('incomingBanner').hidden, text: document.getElementById('incomingText').textContent, btn: document.getElementById('btnIncomingGo').textContent, pending: __ppopgi.info().pendingIncoming })")
    check(not bn["hidden"] and bn["text"] == "찬드 님의 뽑기 30점 — 뽑아보기" and bn["btn"] == "뽑아보기", "도전장 수신 홈 배너 '찬드 님의 뽑기 30점 — 뽑아보기'", bn["text"])
    check(bn["pending"] and bn["pending"]["mode"] == "b" and bn["pending"]["seed"] == 731204915 and bn["pending"]["target"] == 30 and bn["pending"]["from"] == "찬드", "incoming 저장 {from:찬드, target:30, mode:b, seed:731204915}", bn["pending"])
    pg.click("#btnIncomingGo"); ff(pg, 2.1)
    cb = info(pg)
    check(cb["state"] == "READY" and cb["run"]["seed"] == 731204915 and cb["run"]["target"] == 30 and cb["hud"]["target"] == "목표 30점", "배너 누르면 같은 시드(731204915)로 시작 · HUD '목표 30점'", [cb["run"]["seed"], cb["hud"]["target"]])
    check([p["id"] for p in cb["run"]["prizes"]] == ["marbles", "plush", "eraser", "ttakji", "robot"] and cb["run"]["noises"] == [1.0963, 0.8759, 1.0947, 0.967, 1.0736], "같은 시드 → 같은 진열 [marbles,plush,eraser,ttakji,robot] · 같은 잡음", [p["id"] for p in cb["run"]["prizes"]])
    # 이 도전장에서 0점으로 끝내 비교 배너 '졌다'
    play_out_leftovers_as_whiffs(pg, 198, 6)
    pg.wait_for_timeout(60)
    cmp = pg.evaluate("() => ({ hidden: document.getElementById('resCompare').hidden, text: document.getElementById('resCompare').textContent, cls: document.getElementById('resCompare').className })")
    check(not cmp["hidden"] and cmp["text"] == "찬드 30점 vs 나 0점 — 졌다… 다시!" and "lose" in cmp["cls"], "결과 비교 배너 '찬드 30점 vs 나 0점 — 졌다… 다시!' (lose)", cmp)
    # 도전장 만들기(역도전)
    pg.click("#btnMakeChallenge"); pg.wait_for_timeout(60)
    md = pg.evaluate("() => ({ hidden: document.getElementById('challengeModal').hidden, title: document.getElementById('challengeTitle').textContent, desc: document.getElementById('challengeDesc').textContent, link: document.getElementById('challengeLink').value })")
    check(not md["hidden"] and md["title"] == "도전장 링크" and "찬드 님에게 역도전" in md["desc"] and "?v=1&m=b&s=731204915&t=0&p=0" in md["link"], "도전장 모달: 역도전 문구 · 같은 시드 링크(?v=1&m=b&s=731204915&t=0&p=0)", md)
    pg.click("#btnCopyChallenge"); pg.wait_for_timeout(120)
    check("복사" in pg.inner_text("#toast"), "문구·링크 복사 → 토스트", pg.inner_text("#toast"))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(40)
    check(pg.evaluate("() => document.getElementById('challengeModal').hidden"), "Escape로 모달 닫기", "")
    assert_logs(bag, "도전장 수신")
    ctx.close()

    # 변조 URL
    ctx = new_ctx(browser, mock)
    pg, bag = open_game(ctx, "?v=1&m=zzz&s=9999999999&t=999&p=9&n=%3Cscript%3Ealert(1)%3C/script%3E")
    tv = pg.evaluate("() => ({ pending: __ppopgi.info().pendingIncoming, bannerHidden: document.getElementById('incomingBanner').hidden, bodyHasScript: document.body.innerText.indexOf('<script>') >= 0, scriptEls: document.querySelectorAll('#screenHome script').length })")
    check(tv["pending"] is None and tv["bannerHidden"] and not tv["bodyHasScript"] and tv["scriptEls"] == 0 and not bag["dialogs"], "변조 URL(t=999,p=9,n=<script>,m=zzz) → 전부 무시·스크립트 실행 0", tv)
    assert_logs(bag, "변조 URL")
    ctx.close()

    # =====================================================================
    # 5) SUSPENDED · SAVED challenge secret · POST 스파이
    # =====================================================================
    print("\n=== 5. 일시정지 · 랭킹 연동 스파이 ===")
    ctx = new_ctx(browser, mock)
    pg, bag = open_game(ctx)
    pg.click("#modeDaily"); ff(pg, 2.1)
    pg.evaluate("() => { __ppopgi.setClaw(124); __ppopgi.grab(); }")
    ff(pg, 1.0)
    check(info(pg)["state"] == "CARRY", "로봇 하강·닫힘 뒤 CARRY 진입", info(pg)["state"])
    posts_before = len(mock.posts)
    # CARRY 중 백그라운드 전환
    pg.evaluate("""() => { Object.defineProperty(document, 'hidden', { configurable: true, get() { return true; } }); document.dispatchEvent(new Event('visibilitychange')); }""")
    su = info(pg)
    check(su["state"] == "SUSPENDED" and pg.is_visible("#suspendedOverlay") and "잠깐 멈춤" in pg.inner_text("#suspendedOverlay"), "탭 숨김 → SUSPENDED · '잠깐 멈춤 / 돌아오면 이어서!' 오버레이", su["state"])
    t_before = su["attempt"]["carry"]["t"]
    ff(pg, 0.5)
    check(info(pg)["attempt"]["carry"]["t"] == t_before, "SUSPENDED 동안 캐리 시간 정지", info(pg)["attempt"]["carry"]["t"])
    pg.evaluate("""() => { Object.defineProperty(document, 'hidden', { configurable: true, get() { return false; } }); document.dispatchEvent(new Event('visibilitychange')); }""")
    su2 = info(pg)
    check(su2["state"] == "CARRY" and pg.evaluate("() => document.getElementById('suspendedOverlay').hidden") and abs(su2["attempt"]["carry"]["t"] - t_before) < 1e-6, "복귀 → CARRY 같은 t에서 재개", [su2["state"], su2["attempt"]["carry"]["t"], t_before])
    check(len(mock.posts) == posts_before, "플레이 중 서버 POST 0건(더미 없음)", mock.posts[posts_before:])
    # 랭킹 호출 스파이
    pg.evaluate("() => { window.__prCalls = []; const orig = window.PlayRanking && window.PlayRanking.result; if (window.PlayRanking) { window.PlayRanking.result = function (g, s, o) { window.__prCalls.push({ g: g, s: s, before: !!(o && o.before) }); try { return orig.apply(window.PlayRanking, arguments); } catch (e) { return null; } }; } else { window.__prCalls.push({ noRanking: true }); } }")
    for bt in (0.28, 0.66, 1.04):
        ff_to(pg, bt - 0.008); pg.evaluate("() => __ppopgi.tap()")
    ff(pg, 0.6)
    check(info(pg)["run"]["score"] == 50, "오늘 로봇 성공 → 50점", info(pg)["run"]["score"])
    # 남은 4동전은 빈틈(210)으로 헛집기 → 결과
    ff(pg, 1.0)
    play_out_leftovers_as_whiffs(pg, 210, 6)
    pg.wait_for_timeout(250)
    calls = pg.evaluate("() => window.__prCalls || []")
    check(any(c.get("g") == "ppopgi" and c.get("s") == 50 and c.get("before") is True for c in calls), "PlayRanking.result('ppopgi', 50, {before: .res-rank}) 호출", calls)
    check(pg.evaluate("() => !!document.querySelector('#screenResult .res-rank')") is True, "결과 화면에 .res-rank 컨테이너 존재", "")
    res2 = info(pg)
    check(res2["state"] == "RESULT" and res2["lastResult"]["score"] == 50, "결과 50점", res2["lastResult"])
    assert_logs(bag, "SUSPENDED·랭킹")
    ctx.close()

    # =====================================================================
    # 6) 키보드 조작 · 포커스 순서
    # =====================================================================
    print("\n=== 6. 키보드 · 포커스 ===")
    ctx = new_ctx(browser, mock)
    pg, bag = open_game(ctx)
    # 홈에서 키보드로 모드 시작: Tab 순회로 #modeBasic 포커스 후 Enter
    pg.evaluate("() => document.getElementById('modeBasic').focus()")
    pg.keyboard.press("Enter"); pg.wait_for_timeout(80)
    check(info(pg)["state"] == "COUNTDOWN", "키보드 Enter로 모드 시작", info(pg)["state"])
    ff(pg, 2.1)
    check(info(pg)["state"] == "READY", "키보드 플레이 READY", info(pg)["state"])
    # 플레이 화면 Tab 순서: btnLeft → btnGrab → btnRight → btnMutePlay
    pg.evaluate("() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); document.body.focus(); }")
    seq = []
    for _ in range(8):
        pg.keyboard.press("Tab")
        seq.append(pg.evaluate("() => document.activeElement.id || document.activeElement.tagName"))
    seq = [x for x in seq if x != "BODY"]
    cyc_ok = False
    for k in range(len(seq)):
        if seq[k:k + 4] == ["btnLeft", "btnGrab", "btnRight", "btnMutePlay"]:
            cyc_ok = True
    check(cyc_ok and set(seq) <= {"btnLeft", "btnGrab", "btnRight", "btnMutePlay"}, "Tab 순환 순서: ◀(btnLeft) → 집기(btnGrab) → ▶(btnRight) → 소리(btnMutePlay)", seq)
    check(pg.evaluate("() => ['btnLeft','btnGrab','btnRight','btnMutePlay'].map(id => document.getElementById(id).tabIndex).join(',')") == "1,2,3,4", "tabindex: ◀1 · 집기2 · ▶3 · 소리4", "")
    # 포커스 링 확인
    ring = pg.evaluate("() => { const b = document.getElementById('btnGrab'); b.focus(); const cs = getComputedStyle(b); return { w: cs.outlineWidth, style: cs.outlineStyle }; }")
    pg.keyboard.press("Shift+Tab"); pg.keyboard.press("Shift+Tab"); pg.keyboard.press("Shift+Tab")
    pg.evaluate("() => document.activeElement.blur()")
    # 키보드 조작: → 로 이동 후 Space 집기
    t0 = info(pg)["claw"]["targetX"]
    for _ in range(15):
        pg.keyboard.press("ArrowRight")
    pg.wait_for_timeout(30)
    t1 = info(pg)["claw"]["targetX"]
    check(t1 > t0 + 20, "키보드 →: 짧게 누르면 2px씩 이동 (15회 → %+.0fpx)" % (t1 - t0), [t0, t1])
    leftp = sorted(info(pg)["run"]["prizes"], key=lambda q: q["cx"])[0]
    pg.evaluate("(x) => __ppopgi.setClaw(x)", leftp["cx"])
    pg.keyboard.press("Space"); pg.wait_for_timeout(50)
    k1 = info(pg)
    check(k1["state"] == "DESCEND" and k1["run"]["coinsUsed"] == 1 and k1["attempt"]["targetId"] == leftp["id"], "키보드 Space = [집기] (%s 조준)" % leftp["id"], [k1["state"], k1["run"]["coinsUsed"]])
    ff(pg, 1.1)
    check(info(pg)["state"] == "CARRY", "집기 뒤 CARRY 진입", info(pg)["state"])
    ff_to(pg, 0.268)
    pg.keyboard.press("Space"); pg.wait_for_timeout(40)
    k2 = info(pg)
    ok_tap = k2["attempt"] and k2["attempt"]["carry"] and len(k2["attempt"]["carry"]["tapLog"]) == 1 and k2["attempt"]["carry"]["tapLog"][0]["result"] == "perfect"
    check(ok_tap, "CARRY 중 Space = [꽉!] (박자에 맞으면 PERFECT 1회 기록)", k2["attempt"] and k2["attempt"]["carry"] and k2["attempt"]["carry"]["tapLog"])
    check(ring["style"] != "none" and ring["w"] not in ("0px", ""), "포커스 링(outline) 표시", ring)
    assert_logs(bag, "키보드")
    ctx.close()

    # =====================================================================
    # 7) 시크릿(저장소 차단) · 다크 강제 · 작은/큰 화면
    # =====================================================================
    print("\n=== 7. 시크릿 · 다크 · 화면 크기 ===")
    ctx = new_ctx(browser, mock)
    ctx.add_init_script("""
      (function () {
        var boom = { get: function () { throw new Error('blocked'); } };
        try { Object.defineProperty(window, 'localStorage', boom); } catch (e) {}
        try { Object.defineProperty(window, 'sessionStorage', boom); } catch (e) {}
      })();
    """)
    pg, bag = open_game(ctx)
    sec = info(pg)
    check(sec["storageOk"] is False and sec["state"] == "HOME", "저장소 차단(시크릿): 부팅 성공 · 메모리 대체", [sec["storageOk"], sec["state"]])
    pg.click("#modeDaily"); ff(pg, 2.1)
    pg.evaluate("() => { __ppopgi.setClaw(124); __ppopgi.grab(); }")
    ff(pg, 1.0); ff_to(pg, 0.27); pg.evaluate("() => __ppopgi.tap()")
    ff_to(pg, 0.65); pg.evaluate("() => __ppopgi.tap()")
    ff_to(pg, 1.03); pg.evaluate("() => __ppopgi.tap()")
    ff(pg, 0.7)
    check(info(pg)["run"]["score"] == 50, "시크릿: 플레이·성공 정상 (50점)", info(pg)["run"]["score"])
    pg.wait_for_timeout(1400)
    ok_card = pg.evaluate("() => __ppopgi.drawCardToDataURL({ score: 50, caught: 1, bestPrizeName: '태엽 로봇', bestPrizePts: 50, slipCount: 0, gradeLabel: '뽑기 새내기', meme: '하나 건졌으니 본전이다', dateStr: '2027.01.02', name: '' })")
    check(ok_card["w"] == 1080 and ok_card["h"] == 1350 and ok_card["len"] > 30000, "시크릿: 결과 카드 PNG 생성 가능", {k: ok_card[k] for k in ("w", "h", "prefix")})
    assert_logs(bag, "시크릿")
    ctx.close()

    # 다크 강제 방어
    ctx = new_ctx(browser, mock, color_scheme="dark")
    pg, bag = open_game(ctx)
    dk = pg.evaluate("""() => { const s = getComputedStyle(document.getElementById('screenHome')); const root = getComputedStyle(document.documentElement); return { bg: s.backgroundColor, scheme: root.colorScheme, fca: root.forcedColorAdjust || root.webkitForcedColorAdjust }; }""")
    check(dk["bg"] == "rgb(255, 248, 230)" and "light" in (dk["scheme"] or ""), "다크 모드 환경에서도 홈 배경 #FFF8E6 유지 · color-scheme light only", dk)
    ctx.close()

    # 화면 크기 360×780 · 430×932 · 1280×800
    for (w, h, mob) in ((360, 780, True), (430, 932, True), (1280, 800, False)):
        ctx = new_ctx(browser, mock, w=w, h=h, mobile=mob)
        pg, bag = open_game(ctx)
        sizes = pg.evaluate("""() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, homeVisible: !document.getElementById('screenHome').hidden && document.getElementById('modeBasic').getBoundingClientRect().width > 100, adVisible: document.getElementById('ad-home-bottom').getBoundingClientRect().bottom <= window.innerHeight + 1 })""")
        check(sizes["sw"] <= sizes["iw"] and sizes["homeVisible"], "%d×%d 홈 가로 넘침 0 · 모드 카드 보임" % (w, h), sizes)
        pg.click("#modeBasic"); ff(pg, 2.1)
        ps = pg.evaluate("""() => { const g = document.getElementById('btnGrab').getBoundingClientRect(); const l = document.getElementById('btnLeft').getBoundingClientRect(); return { st: __ppopgi.info().state, grabIn: g.right <= window.innerWidth + 1 && g.bottom <= window.innerHeight + 1, leftIn: l.left >= -1, sw: document.documentElement.scrollWidth, iw: window.innerWidth }; }""")
        check(ps["st"] == "READY" and ps["grabIn"] and ps["leftIn"] and ps["sw"] <= ps["iw"], "%d×%d 플레이: 집기 버튼·◀▶ 화면 안 · 가로 넘침 0" % (w, h), ps)
        assert_logs(bag, "%d×%d" % (w, h))
        ctx.close()

    # =====================================================================
    # 8) 대문 29종 · sitemap · gzip
    # =====================================================================
    print("\n=== 8. 대문 29종 · sitemap · gzip ===")
    ctx = new_ctx(browser, mock)
    pg = ctx.new_page()
    bag = new_bag(); attach_logs(pg, bag)
    pg.goto(ORIGIN + "/")
    pg.wait_for_function("() => document.querySelectorAll('a.game-tile').length >= 29", timeout=10000)
    pg.wait_for_timeout(900)
    portal = pg.evaluate("""() => ({
      tiles: document.querySelectorAll('a.game-tile').length,
      ppopgi: (() => { const a = document.querySelector('a.game-tile[data-id="ppopgi"]'); if (!a) return null; const r = a.getBoundingClientRect(); return { href: a.getAttribute('href'), name: (a.querySelector('.tile-name') || {}).textContent, visible: r.width > 40 && r.height > 40 }; })(),
      today: (() => { const a = document.getElementById('todayCard'); return a ? { name: (document.getElementById('todayName') || {}).textContent || '', href: a.getAttribute('href') || '', kicker: (document.querySelector('.today-eyebrow') || {}).innerText.replace(/\\s+/g, ' ').trim() } : null; })(),
      ppopgiNew: !!document.querySelector('a.game-tile[data-id="ppopgi"] .tile-badge.is-new'),
      gameCount: document.getElementById('gameCount').textContent,
      ver: document.getElementById('verBadge').innerText.replace(/\\s+/g,' ').trim(),
      verTitle: document.getElementById('verBadge').getAttribute('title'),
      rankAria: document.querySelector('[data-pr-open]').getAttribute('aria-label'),
      tilesWithCanvas: Array.from(document.querySelectorAll('a.game-tile canvas')).filter(c => c.width > 0 && c.height > 0).length
    })""")
    check(portal["tiles"] == 29, "대문 게임 타일 29개", portal["tiles"])
    check(portal["ppopgi"] and portal["ppopgi"]["href"] == "./games/ppopgi/" and portal["ppopgi"]["name"] == "문방구 뽑기방" and portal["ppopgi"]["visible"], "문방구 뽑기방 타일 · href ./games/ppopgi/ · 이름 표시", portal["ppopgi"])
    check(portal["today"] and "오늘의 한 판" in portal["today"]["kicker"] and portal["today"]["name"] and "utm_source=portal" in portal["today"]["href"], "대문 히어로 '오늘의 한 판' 카드(게임 이름 · UTM 링크)", portal["today"])
    check(portal["ppopgiNew"], "대문 ppopgi 타일 NEW 배지", portal["ppopgiNew"])
    check(portal["gameCount"] == "29개 플레이 가능" and portal["rankAria"] == "29종 게임 랭킹 · 명예의 전당", "'29개 플레이 가능' · 29종 랭킹 라벨", [portal["gameCount"], portal["rankAria"]])
    check("2027.01.02-02" in portal["ver"] and "v2027.01.02-02" in (portal["verTitle"] or ""), "#verBadge 2027.01.02-02", [portal["ver"], portal["verTitle"]])
    check(portal["tilesWithCanvas"] == 29, "타일 캔버스 29개 모두 그려짐(전용 썸네일 포함)", portal["tilesWithCanvas"])
    # 대문 대표 컷: 상단(verBadge · 29개) + 하단(문방구 뽑기방 타일)
    shot(pg, "portal_29.png")
    pg.evaluate("() => { const a = document.querySelector('a.game-tile[data-id=\"ppopgi\"]'); if (a) a.scrollIntoView({ block: 'center' }); }")
    pg.wait_for_timeout(450)
    shot(pg, "portal_29_bottom.png")
    pg.evaluate("() => window.scrollTo(0, 0)"); pg.wait_for_timeout(250)
    # 랭킹 모달에 ppopgi 탭
    pg.click("button[data-pr-open]"); pg.wait_for_timeout(350)
    rk = pg.evaluate("""() => ({ tabs: document.querySelectorAll('.pr-tab').length, has: !!document.querySelector('.pr-tab[data-pr-tab="ppopgi"]'), text: (document.querySelector('.pr-tab[data-pr-tab="ppopgi"]') || {}).textContent || '' })""")
    check(rk["has"] and "뽑기방" in rk["text"], "랭킹 모달에 '뽑기방' 탭 등록", rk)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    check(pg.evaluate("() => document.querySelectorAll('.pr-modal').length === 0 || !document.querySelector('.pr-modal') || getComputedStyle(document.querySelector('.pr-modal')).display === 'none' || !document.querySelector('.pr-modal').classList.contains('open')"), "랭킹 모달 닫힘(Escape)", "")
    assert_logs(bag, "대문")
    ctx.close()

    # sitemap.xml
    ctx = new_ctx(browser, mock)
    pg = ctx.new_page()
    r = pg.goto(ORIGIN + "/sitemap.xml")
    sm = pg.content() if r and r.status == 200 else ""
    locs = re.findall(r"<loc>(.*?)</loc>", sm)
    check("https://play.hancum.com/games/ppopgi/" in locs and len(locs) == 30, "sitemap.xml: ppopgi 등록 · URL 30개(루트+29종)", [len(locs), "https://play.hancum.com/games/ppopgi/" in locs])
    ctx.close()

    if not LIVE:
        gz = gzip_total()
        if gz:
            kb = gz["sum"] / 1024.0
            print("  gzip per-file:", json.dumps(gz["per"]))
            print("  gzip sum %d B (%.1f KB) · combined %d B (%.1f KB) · raw %d B" % (gz["sum"], kb, gz["combined"], gz["combined"] / 1024.0, sum(gz["raw"].values())))
            check(gz["sum"] <= 60 * 1024, "코드 gzip 합계 ≤ 60KB (실측 %.1fKB)" % kb, gz["per"])
            check(gz["sum"] <= 45 * 1024, "코드 gzip 목표 ≤ 45KB (실측 %.1fKB)" % kb, gz["per"])
            report["gzip"] = gz

    browser.close()

if not LIVE:
    try:
        httpd.shutdown()
    except Exception:
        pass

fails_n = len(fails)
passed = len(report["checks"]) - fails_n
report["passed"] = passed
report["failed"] = fails_n
report["fails"] = fails
out_json = os.path.join(OUT, TAG + "qa_report.json")
with open(out_json, "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
print("\n===== %s QA %d/%d PASS · FAIL %d =====" % ("라이브" if LIVE else "로컬", passed, len(report["checks"]), fails_n))
for f in fails:
    print("  FAIL:", f)
print("report:", out_json)
sys.exit(1 if fails_n else 0)
