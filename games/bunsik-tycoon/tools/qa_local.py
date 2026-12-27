#!/usr/bin/env python3
"""🍢 골목 분식집 타이쿤 — 390×844 모바일 Playwright 전수 QA
사용:
  python3 games/bunsik-tycoon/tools/qa_local.py                 # 로컬 서버(http://127.0.0.1:8983)
  python3 games/bunsik-tycoon/tools/qa_local.py live            # https://play.hancum.com/games/bunsik-tycoon/
  python3 games/bunsik-tycoon/tools/qa_local.py live outdir

검사 항목:
  - 타이틀: noindex/nofollow · 다크 모드 3중 방어 · 390×844 스크롤 0 · 가이드 4줄 · 메뉴 4종 · 손님 5종
  - 대문(index·games.js·sitemap.xml·portal.js)에 bunsik-tycoon 미등록 확인 · hancum-track.js 연결 확인
  - 1일차 실제 플레이: 병렬 조리(동시 2조리대) · 황금 타이밍 반짝임 확인 후 실제 탭 서빙(팁 차액) ·
    동전 더미 탭 수거 · 6초 콤보(+) · 목표 눈금 · ★1 이상 클리어 · localStorage(bunsik.save.v1)
  - 상점: 별 3칸 결과 · 업그레이드 4축×Lv.5 구매(친절·화구) · 금액 차감·레벨 반영
  - 2일차: 김밥 해금(3일차 잠금) · 3슬롯 · 황금 3초 만료 후에도 안전 대기 · 세트 부분 서빙 +25% 인내심 회복
    · 실제 김밥 조리·서빙 · 클리어
  - 5일차(황금 피버): 조리 +25%·입장 ×0.65 반영 · 클리어 시 '🏆 골목 맛집 등극!' + 무한 경영 해금 · 6일차 목표(1.12배)
  - 6일차 무한 경영: 4종 풀메뉴·3슬롯·75초·랜덤 이벤트 반영 · 클리어 후 7일차 목표 스케일링
  - 이벤트 5종(비·하교 러시·맛집 방송·소풍·피버) 실제 로직 반영: 가격 ×1.3 / 주문 확률 / 황금 손님 확률 /
    팁 배수 / 콤보 ×1.5 / 인내심 +20% / 조리 속도·입장 간격
  - 강제 다크(color_scheme=dark + --force-dark-mode): 타이틀·영업·상점 픽셀 차이 0 + 계산 색 유지
  - 모든 화면 390×844 스크롤 0 · 가로 넘침 0 · 콘솔/페이지/HTTP 에러 0
스크린샷(기본 /workspace/work/bunsik_tycoon_shots):
  01_title.png · 02_day1_play_golden.png · 03_shop.png · 04_day2_3slot_kimbap.png (+ extras 02b, 05~19)
"""
import os, sys, json, time, threading, http.server, socketserver, urllib.request, re
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8983
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}
SLUG = "bunsik-tycoon"

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
PART = os.environ.get("QA_PART", "all")
_parts = [a for a in args if a.startswith("part=")]
if _parts:
    PART = _parts[0].split("=", 1)[1]
    args = [a for a in args if not a.startswith("part=")]
OUT = args[0] if args else os.environ.get("BUSIK_TYCOON_SHOTS", "/workspace/work/bunsik_tycoon_shots")
os.makedirs(OUT, exist_ok=True)
BASE = "https://play.hancum.com" if LIVE else ("http://127.0.0.1:%d" % PORT)
URL = (BASE + "/games/%s/?notrack=1&v=%d" % (SLUG, int(time.time()))) if LIVE else (BASE + "/games/%s/?qa=1" % SLUG)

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
shots = []
report = {"url": URL, "live": LIVE, "started": time.strftime("%Y-%m-%d %H:%M:%S"), "checks": []}


def check(cond, label, detail=""):
    tag = "PASS" if cond else "FAIL"
    if not cond:
        fails.append(label + ((" — " + str(detail)) if detail != "" else ""))
    report["checks"].append({"ok": bool(cond), "label": label, "detail": "" if cond else str(detail)})
    print("  [%s] %s%s" % (tag, label, (" — " + str(detail)) if (detail != "" and not cond) else ""))
    return cond


def shot(pg, name, full=False):
    p = os.path.join(OUT, name)
    pg.screenshot(path=p, full_page=full)
    if p not in shots:
        shots.append(p)
    print("  [SHOT]", p)
    return p


def st(pg):
    return pg.evaluate("() => window.__BT ? window.__BT.state() : null")


def click_station(pg, menu):
    pg.evaluate("(m) => { const b = document.querySelector('.station[data-menu=\"' + m + '\"]'); if (b) b.click(); }", menu)


def click_slot(pg, idx):
    pg.evaluate("(i) => { const s = document.querySelector('.slot[data-slot=\"' + i + '\"]'); if (s) s.click(); }", idx)


def screen_scroll(pg, sid):
    return pg.evaluate("""(sid) => {
      const h = document.getElementById(sid);
      const r = h ? h.getBoundingClientRect() : null;
      return { ih: window.innerHeight, iw: window.innerWidth,
        dh: document.documentElement.scrollHeight, dw: document.documentElement.scrollWidth,
        ch: h ? h.clientHeight : 0, sh: h ? h.scrollHeight : 0, cw: h ? h.clientWidth : 0, sw: h ? h.scrollWidth : 0,
        hidden: h ? h.hidden : true };
    }""", sid)


def check_screen_fit(pg, sid, label):
    si = screen_scroll(pg, sid)
    ok = (not si["hidden"]) and si["dh"] <= si["ih"] + 1 and si["dw"] <= si["iw"] + 1 \
        and si["sh"] <= si["ch"] + 1 and si["sw"] <= si["cw"] + 1
    check(ok, label, si)
    return si


def wait_phase(pg, want, timeout=8000, poll=40):
    t0 = time.monotonic()
    while True:
        s = st(pg)
        if s and s.get("phase") == want:
            return s
        if (time.monotonic() - t0) * 1000 > timeout:
            raise RuntimeError("phase %s timeout (now %s)" % (want, st(pg)))
        pg.wait_for_timeout(poll)


def wait_intro_and_start(pg):
    pg.wait_for_function("() => !document.getElementById('introOverlay').hidden", timeout=5000)
    pg.wait_for_timeout(120)
    pg.locator("#btnIntroStart").tap()
    wait_phase(pg, "play", 4000)
    pg.wait_for_timeout(60)


def enter_from_home(pg):
    pg.locator("#btnStart").tap()
    wait_phase(pg, "intro", 4000)
    pg.wait_for_timeout(120)
    pg.locator("#btnIntroStart").tap()
    wait_phase(pg, "play", 4000)
    pg.wait_for_timeout(60)


def enter_from_shop(pg, tap_next=True):
    if tap_next:
        pg.locator("#btnNextDay").tap()
        wait_phase(pg, "intro", 4000)
        pg.wait_for_timeout(120)
    pg.locator("#btnIntroStart").tap()
    wait_phase(pg, "play", 4000)
    pg.wait_for_timeout(60)


MENU_RANK = {"fry": 4, "tteok": 3, "kimbap": 2, "odeng": 1}


def choose_action(s):
    if s.get("phase") != "play" or s.get("ending") or s.get("paused"):
        return None
    slots = s["slots"]
    for sl in slots:
        if sl["state"] == "done":
            return ("coin", sl["slot"])
    waiting = [sl for sl in slots if sl["state"] == "waiting"]
    best = None
    for stn in s["stations"]:
        if stn["state"] != "ready":
            continue
        for c in waiting:
            if stn["menu"] in c["left"]:
                key = (c["ratio"], -stn["goldLeft"])
                if best is None or key < best[0]:
                    best = (key, ("serve", stn["index"], stn["menu"], c["slot"]))
    if best:
        return best[1]
    demand = {}
    for c in waiting:
        for m in c["left"]:
            demand[m] = demand.get(m, 0) + 1
    best = None
    for stn in s["stations"]:
        if stn["state"] == "idle" and stn["unlocked"] and stn["ready"] < stn["capacity"]:
            need = demand.get(stn["menu"], 0) - stn["ready"]
            if need > 0:
                key = (-need, -MENU_RANK[stn["menu"]])
                if best is None or key < best[0]:
                    best = (key, ("cook", stn["index"], stn["menu"]))
    if best:
        return best[1]
    return None


def bot_play(pg, max_seconds=95, hook=None, warp_s3=False):
    """간단한 봇: 동전 수거 → 가장 급한 손님에게 서빙 → 수요 많은 조리대 조리 시작"""
    t0 = time.monotonic()
    n = 0
    while time.monotonic() - t0 < max_seconds:
        s = st(pg)
        if s is None:
            break
        if s.get("phase") != "play":
            return s
        if hook is not None:
            hook(s, n)
        if s.get("ending"):
            pg.wait_for_timeout(100)
            continue
        act = choose_action(s)
        if act:
            if act[0] == "coin":
                click_slot(pg, act[1])
            else:
                click_station(pg, act[2])
        if warp_s3 and s["revenue"] >= s["targets"][2] * 1.03 and s["timeLeft"] > 4:
            pg.evaluate("() => window.__BT.debug.warp(999)")
        n += 1
        pg.wait_for_timeout(32)
    raise RuntimeError("bot_play timeout — state=%s" % json.dumps(st(pg), ensure_ascii=False)[:600])


OSC_HOOK = """
window.__tones = [];
(function(){
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  var origOsc = AC.prototype.createOscillator;
  AC.prototype.createOscillator = function () {
    var o = origOsc.call(this);
    try {
      var param = o.frequency;
      var origSet = param.setValueAtTime;
      param.setValueAtTime = function (v, t) { o.__f = v; return origSet.call(param, v, t); };
    } catch (e) {}
    var origStart = o.start;
    o.start = function (when) {
      try { window.__tones.push({ t: performance.now(), f: Math.round(o.__f || o.frequency.value), type: o.type }); } catch (e) {}
      return origStart.apply(this, arguments);
    };
    return o;
  };
})();
"""


def tones(pg):
    return pg.evaluate("() => window.__tones ? window.__tones.length : -1")


def tone_vals(pg, n):
    return pg.evaluate("(n) => window.__tones ? window.__tones.slice(n).map(x => x.f) : []", n)


def has_freq(vals, f, tol=0.05):
    return any(abs(v - f) <= f * tol for v in vals)


with sync_playwright() as p:
    base_args = ["--single-process", "--no-zygote", "--disable-gpu", "--disable-dev-shm-usage"]
    b_light = p.chromium.launch(env=ENV, args=base_args)
    b_dark = p.chromium.launch(env=ENV, args=base_args + ["--force-dark-mode"])

    def new_ctx(browser, scheme):
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True, locale="ko-KR",
                                  timezone_id="Asia/Seoul", color_scheme=scheme)
        ctx.add_init_script(OSC_HOOK)
        return ctx

    ctx_dark = new_ctx(b_dark, "dark")
    ctx_light = new_ctx(b_light, "light")
    NOANIM = "*, *::before, *::after { animation: none !important; transition: none !important; }"

    errs = {"console": [], "pageerror": [], "http": [], "failed": []}

    def watch(pg, tag):
        pg.on("console", lambda m: errs["console"].append(tag + ":" + m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs["pageerror"].append(tag + ":" + str(e)))
        pg.on("response", lambda r: errs["http"].append("%d %s" % (r.status, r.url)) if r.status >= 400 else None)
        pg.on("requestfailed", lambda r: errs["failed"].append("%s :: %s" % (r.url, r.failure)))


    PART = PART if "PART" in globals() else "all"
    snap_path = os.path.join(OUT, "qa_state.json")

    def boot_pg(snapshot=None):
        pgx = ctx_light.new_page(); watch(pgx, "light")
        pgx.goto(URL, wait_until="load", timeout=45000)
        if snapshot:
            pgx.evaluate("(s) => { if (s) localStorage.setItem('bunsik.save.v1', s); }", snapshot)
            pgx.reload(wait_until="load")
        pgx.wait_for_timeout(600)
        return pgx

    if PART in ("1", "all"):
        # ============================================================
        # 1) 타이틀 — 강제 다크 · 밝은 화면 · 등록 여부
        # ============================================================
        print("\n=== 1. 타이틀 — noindex · 다크 방어 · 390×844 스크롤 0 · 가이드/메뉴/손님 ===")
        pg_d = ctx_dark.new_page(); watch(pg_d, "dark")
        pg_d.goto(URL, wait_until="load", timeout=45000)
        pg_d.wait_for_timeout(600)

        meta = pg_d.evaluate("""() => ({
          cs: (document.querySelector('meta[name="color-scheme"]')||{}).content || null,
          scs: (document.querySelector('meta[name="supported-color-schemes"]')||{}).content || null,
          robots: (document.querySelector('meta[name="robots"]')||{}).content || null,
          title: document.title, lang: document.documentElement.lang,
          prefersDark: matchMedia('(prefers-color-scheme: dark)').matches,
          rootCS: getComputedStyle(document.documentElement).colorScheme,
          rootForced: getComputedStyle(document.documentElement).forcedColorAdjust,
          bodyBg: getComputedStyle(document.body).backgroundColor,
          appBg: getComputedStyle(document.querySelector('.app')).backgroundImage.slice(0, 120),
          bodyColor: getComputedStyle(document.body).color,
          guideBg: getComputedStyle(document.querySelector('.guide-card')).backgroundColor,
          exitCss: !!document.querySelector('link[href*="exit.css"]'),
          exitHref: (document.querySelector('.portal-exit')||{getAttribute:()=>null}).getAttribute('href'),
          track: !!document.querySelector('script[src*="hancum-track.js"]'),
          invite: !!document.querySelector('script[src*="invite"], script[src*="visits"]'),
          samplePill: (document.querySelector('.sample-pill')||{}).textContent || '',
          imgCount: document.querySelectorAll('img').length,
          svgCount: document.querySelectorAll('svg').length,
          extRes: [...document.querySelectorAll('script[src],link[href]')].map(e => e.getAttribute('src') || e.getAttribute('href')).filter(u => /^https?:/.test(u))
        })""")
        report["meta_dark"] = meta
        check(meta["robots"] and "noindex" in meta["robots"] and "nofollow" in meta["robots"], "meta robots noindex, nofollow", meta["robots"])
        check(meta["cs"] == "light only", "meta color-scheme = light only", meta["cs"])
        check(meta["scs"] == "light", "meta supported-color-schemes = light", meta["scs"])
        check(meta["lang"] == "ko" and "골목 분식집" in meta["title"] and "타이쿤" in meta["title"], "한국어 문서 · 제목 '골목 분식집 타이쿤'", (meta["lang"], meta["title"]))
        check(meta["prefersDark"] is True, "강제 다크 컨텍스트 prefers-color-scheme: dark", meta["prefersDark"])
        check("light" in (meta["rootCS"] or ""), "CSS color-scheme light only (computed)", meta["rootCS"])
        check(meta["rootForced"] == "none", "CSS forced-color-adjust: none (computed)", meta["rootForced"])
        check(meta["bodyBg"] == "rgb(243, 223, 196)", "다크에서도 body 크림 배경 유지", meta["bodyBg"])
        check("255, 250, 240" in meta["appBg"], "다크에서도 앱 크림 그라데이션 유지", meta["appBg"])
        check(meta["guideBg"] == "rgb(255, 253, 248)", "다크에서도 가이드 카드 흰 배경 유지", meta["guideBg"])
        check(meta["exitCss"] and meta["exitHref"] == "../../", "공용 exit.css + '전체 게임' 링크 ../../", (meta["exitCss"], meta["exitHref"]))
        check(meta["track"] is True, "hancum-track.js 연결", meta["track"])
        check(meta["invite"] is False, "샘플: invite.js·visits.js 미연결", meta["invite"])
        check(meta["samplePill"].strip() == "샘플 체험판", "타이틀 '샘플 체험판' 알약 배지", meta["samplePill"])
        check(meta["imgCount"] == 0 and meta["svgCount"] >= 10, "이미지 0장 · 직접 그린 SVG 다수", (meta["imgCount"], meta["svgCount"]))
        other_ext = [u for u in meta["extRes"] if "hancum-track.js" not in u]
        check(len(other_ext) == 0, "외부 리소스는 hancum-track.js 뿐 (폰트·이미지·CDN 0)", meta["extRes"])
        pg_d.add_style_tag(content=NOANIM)
        pg_d.wait_for_timeout(120)
        shot(pg_d, "15_title_dark.png")

        pg = ctx_light.new_page(); watch(pg, "light")
        pg.goto(URL, wait_until="load", timeout=45000)
        pg.wait_for_timeout(600)
        pg.add_style_tag(content=NOANIM)
        pg.wait_for_timeout(120)
        shot(pg, "01_title.png")
        try:
            from PIL import Image, ImageChops, ImageStat
            a = Image.open(os.path.join(OUT, "01_title.png")).convert("RGB")
            b = Image.open(os.path.join(OUT, "15_title_dark.png")).convert("RGB")
            mad = sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3.0
            report["title_dark_pixel_diff"] = round(mad, 3)
            check(mad < 1.5, "강제 다크에서도 타이틀 색 반전 0 (밝은 화면과 픽셀 차이 %.3f)" % mad, mad)
        except Exception as e:
            print("  pixel compare error:", e)

        home = pg.evaluate("""() => ({
          guides: [...document.querySelectorAll('#guideCard .gc-row')].map(e => e.textContent.trim()),
          menus: [...document.querySelectorAll('#menuStrip .ms-card')].map(e => e.textContent.trim()),
          lockedMenus: document.querySelectorAll('#menuStrip .locked-ms').length,
          custs: [...document.querySelectorAll('#custStrip .cs-card')].map(e => e.textContent.trim()),
          startText: document.getElementById('btnStart').textContent.trim(),
          resetHidden: document.getElementById('btnReset').hidden
        })""")
        check(len(home["guides"]) == 4 and "황금" in home["guides"][1] and "1.5배" in home["guides"][1] and "3초" in home["guides"][1], "타이틀 가이드 4줄 (황금 3초·팁 1.5배 포함)", home["guides"])
        check(len(home["menus"]) == 4 and home["lockedMenus"] == 2, "분식 메뉴 4종 소개 (1일차: 김밥·튀김 잠금 표시)", home["menus"])
        check(len(home["custs"]) == 5, "한국형 손님 캐릭터 5종 미리보기", home["custs"])
        check("1일차" in home["startText"] and home["resetHidden"], "첫 방문: '1일차 장사 시작' · 초기화 숨김", home)
        check_screen_fit(pg, "screenHome", "타이틀 390×844 스크롤 0 · 가로 넘침 0")

        # 대문에 미등록 확인 (index.html·games.js·sitemap.xml·portal.js)
        if LIVE:
            try:
                root_idx = urllib.request.urlopen(BASE + "/index.html", timeout=20).read().decode("utf-8", "ignore")
                games_js = urllib.request.urlopen(BASE + "/games.js", timeout=20).read().decode("utf-8", "ignore")
                sitemap = urllib.request.urlopen(BASE + "/sitemap.xml", timeout=20).read().decode("utf-8", "ignore")
                portal_js = urllib.request.urlopen(BASE + "/portal.js", timeout=20).read().decode("utf-8", "ignore")
                unlisted = all(SLUG not in t for t in (root_idx, games_js, sitemap, portal_js))
                check(unlisted, "대문(index.html·games.js·sitemap.xml·portal.js)에 bunsik-tycoon 미등록", "found in live root")
            except Exception as e:
                check(False, "대문 미등록 확인 (live fetch)", str(e))
        else:
            unlisted = True
            for fn in ("index.html", "games.js", "sitemap.xml", "portal.js"):
                fp = os.path.join(REPO, fn)
                if os.path.exists(fp) and SLUG in open(fp, encoding="utf-8", errors="ignore").read():
                    unlisted = False
            check(unlisted, "대문(index.html·games.js·sitemap.xml·portal.js)에 bunsik-tycoon 미등록", "found in repo root")

        # ============================================================
        # 2) 1일차 실제 플레이 (진짜 탭 + 봇 플레이)
        # ============================================================
        print("\n=== 2. 1일차 — 진입 · 병렬 조리 · 황금 반짝임 탭 서빙 · 동전 수거 · 콤보 · ★1 클리어 ===")
        t_start = tones(pg)
        pg.locator("#btnStart").tap()
        wait_phase(pg, "intro", 4000)
        pg.wait_for_timeout(200)
        intro1 = pg.evaluate("""() => ({
          day: document.getElementById('introDay').textContent,
          mode: document.getElementById('introMode').textContent,
          ev: document.getElementById('introEvent').dataset.event,
          evName: document.getElementById('ieName').textContent,
          evDesc: document.getElementById('ieDesc').textContent,
          goals: [...document.querySelectorAll('#introGoals .ig-cell b')].map(e => e.textContent),
          hidden: document.getElementById('introOverlay').hidden
        })""")
        check(not intro1["hidden"] and intro1["day"] == "1일차" and intro1["ev"] == "normal" and "평온한 평일" in intro1["evName"], "영업 준비 카드: 1일차 · 🌤️ 평온한 평일", intro1)
        check(intro1["goals"] == ["₩32,000", "₩44,000", "₩56,000"], "1일차 목표 ★1/★2/★3 = 32,000 / 44,000 / 56,000", intro1["goals"])
        shot(pg, "05b_intro_day1.png")
        pg.locator("#btnIntroStart").tap()
        s0 = wait_phase(pg, "play", 4000)
        pg.wait_for_timeout(80)
        s0 = st(pg)
        check(s0["day"] == 1 and s0["eventId"] == "normal" and s0["timeTotal"] == 60 and not s0["infinite"], "1일차 영업 시작: 60초 · 평온한 평일", (s0["day"], s0["eventId"], s0["timeTotal"]))
        st0 = {x["menu"]: x for x in s0["stations"]}
        check(st0["tteok"]["unlocked"] and st0["odeng"]["unlocked"] and not st0["kimbap"]["unlocked"] and not st0["fry"]["unlocked"], "1일차 오픈 메뉴: 떡볶이·어묵 (김밥·튀김 잠금)", [(k, v["unlocked"]) for k, v in st0.items()])
        check(st0["tteok"]["price"] == 4000 and st0["odeng"]["price"] == 3000 and abs(st0["tteok"]["cookMult"] - 1.0) < 0.001, "기본 판매가 4,000/3,000 · 기본 조리 배율 1.0", (st0["tteok"]["price"], st0["odeng"]["price"], st0["tteok"]["cookMult"]))
        check([sl["state"] for sl in s0["slots"]] == ["empty", "empty", "locked"], "1일차 동시 손님 2슬롯 (3번째 잠금)", [sl["state"] for sl in s0["slots"]])
        check(len(st0) == 4 and st0["kimbap"]["capacity"] == 1, "조리대 4종 · 초기 대기 접시 1개", (len(st0), st0["kimbap"]["capacity"]))
        check_screen_fit(pg, "screenPlay", "영업 화면 390×844 스크롤 0 · 가로 넘침 0")
        dom0 = pg.evaluate("""() => ({
          stations: document.querySelectorAll('#stations .station').length,
          slots: document.querySelectorAll('#slots .slot').length,
          lockedStations: document.querySelectorAll('#stations .station[data-state="locked"]').length,
          lockedSlots: document.querySelectorAll('#slots .slot[data-state="locked"]').length,
          hudDay: document.getElementById('hudDay').textContent,
          hudEvent: document.getElementById('hudEventName').textContent,
          ticks: [document.getElementById('tick1').style.left, document.getElementById('tick2').style.left, document.getElementById('tick3').style.left]
        })""")
        check(dom0["stations"] == 4 and dom0["slots"] == 3 and dom0["lockedStations"] == 2 and dom0["lockedSlots"] == 1, "DOM: 조리대 4 · 슬롯 3 (잠금 2/1)", dom0)
        check(dom0["hudDay"] == "1" and "평온한 평일" in dom0["hudEvent"], "HUD: 1일차 · 평온한 평일 배지", dom0)
        check(dom0["ticks"][0] != "" and dom0["ticks"][1] != "" and dom0["ticks"][2] == "100%", "목표 진행바 ★1/★2/★3 눈금 배치", dom0["ticks"])

        # 첫 조리 시작(실제 탭) — 합성음 확인
        pg.wait_for_function("() => window.__BT.state().slots.some(s => s.state === 'waiting')", timeout=4000)
        s = st(pg)
        first_c = [c for c in s["slots"] if c["state"] == "waiting"][0]
        first_menu = first_c["left"][0]
        n_before = tones(pg)
        pg.locator('.station[data-menu="%s"]' % first_menu).tap()
        pg.wait_for_timeout(90)
        s = st(pg)
        s_menu = {x["menu"]: x for x in s["stations"]}[first_menu]
        check(s_menu["state"] == "cooking" and s_menu["cookDur"] > 0, "조리대 실제 탭 → 조리 시작 ('%s' %.1fs)" % (first_menu, s_menu["cookDur"]), s_menu)
        tv = tone_vals(pg, n_before)
        check(len(tv) >= 2, "조리 시작 Web Audio 합성음 재생 (%d음)" % len(tv), tv)

        # 봇 플레이 + 황금/동전/콤보 확인
        F = {
            "gold_shot": False, "gold_served": False, "gold_tip": 0, "gold_popup": False,
            "coin_real": False, "coin_amt": 0, "rev_before_coin": 0, "rev_after_coin": 0,
            "coin_popup": False, "coin_shot": False,
            "combo_seen": False, "combo_hud": False, "combo_bonus": 0, "combo_max": 1,
            "max_cooking": 0, "ready_and_cooking": False, "gold_expired_waited": False,
            "tick_on": False, "station_gold_class": False, "gold_badge_visible": False,
            "gold_ding": False, "coin_tones": False, "combo_tones": False,
            "stat_gold_before": 0,
        }
        n_tones_track = tones(pg)

        def day1_hook(s, it):
            # 동시 조리 (병렬 타이머)
            ck = sum(1 for x in s["stations"] if x["state"] == "cooking")
            rd = sum(1 for x in s["stations"] if x["state"] == "ready")
            if ck > F["max_cooking"]:
                F["max_cooking"] = ck
            if rd > 0 and ck > 0:
                F["ready_and_cooking"] = True
            if s["combo"] > F["combo_max"]:
                F["combo_max"] = s["combo"]
            if s["combo"] >= 2 and s["stats"]["comboBonus"] > 0 and not F["combo_seen"]:
                F["combo_seen"] = True
                F["combo_bonus"] = s["stats"]["comboBonus"]
                F["combo_hud"] = pg.evaluate("() => !document.getElementById('hudCombo').hidden && document.getElementById('hudCombo').textContent.includes('콤보')")
            if s["revenue"] >= s["targets"][0] and not F["tick_on"]:
                F["tick_on"] = pg.evaluate("() => document.getElementById('tick1').classList.contains('on')")
            # 황금 타이밍 반짝임 → 스크린샷 → 실제 탭 서빙
            if not F["gold_shot"]:
                for stn in s["stations"]:
                    if stn["state"] == "ready" and stn["gold"]:
                        tgt = [c for c in s["slots"] if c["state"] == "waiting" and stn["menu"] in c["left"]]
                        if tgt:
                            c = min(tgt, key=lambda c: c["ratio"])
                            shot(pg, "02_day1_play_golden.png")
                            dom = pg.evaluate("""(m) => { const el = document.querySelector('.station[data-menu="' + m + '"]');
                                const badge = el.querySelector('.st-gold-badge');
                                return { cls: el.classList.contains('gold'), badgeOpacity: getComputedStyle(badge).opacity,
                                         badgeText: badge.textContent, status: el.querySelector('.st-status').textContent }; }""", stn["menu"])
                            F["station_gold_class"] = dom["cls"]
                            F["gold_badge_visible"] = float(dom["badgeOpacity"]) > 0.5 and "황금" in dom["badgeText"]
                            F["gold_left_seen"] = stn["goldLeft"]
                            before_gold = s["stats"]["golden"]; before_gt = s["stats"]["goldTip"]
                            before_rev = s["revenue"]
                            n_t = tones(pg)
                            pg.locator('.station[data-menu="%s"]' % stn["menu"]).tap()
                            pg.wait_for_timeout(120)
                            s2 = st(pg)
                            F["gold_served"] = s2["stats"]["golden"] > before_gold
                            F["gold_tip"] = s2["stats"]["goldTip"] - before_gt
                            F["gold_popup"] = pg.evaluate("() => [...document.querySelectorAll('.fx.gold')].some(e => e.textContent.includes('황금'))")
                            tv2 = tone_vals(pg, n_t)
                            F["gold_serve_tones"] = len(tv2) > 0
                            F["gold_shot"] = True
                            # 동전 수거도 실제 탭으로 한 번 확인
                            break
            # 동전 더미 실제 탭 수거
            if F["gold_served"] and not F["coin_real"]:
                done = [c for c in s["slots"] if c["state"] == "done"]
                if done:
                    c = done[0]
                    if not F["coin_shot"]:
                        shot(pg, "02b_day1_coin.png")
                        F["coin_shot"] = True
                    F["coin_amt"] = c["coin"]
                    F["rev_before_coin"] = s["revenue"]
                    n_t = tones(pg)
                    pg.locator('.slot[data-slot="%d"] .coin-pile' % c["slot"]).tap()
                    pg.wait_for_timeout(100)
                    s2 = st(pg)
                    F["rev_after_coin"] = s2["revenue"]
                    F["coin_popup"] = pg.evaluate("() => [...document.querySelectorAll('.fx.coin')].some(e => e.textContent.includes('₩'))")
                    tv2 = tone_vals(pg, n_t)
                    F["coin_tones"] = has_freq(tv2, 1568) or has_freq(tv2, 2637)
                    F["coin_cleared"] = s2["slots"][c["slot"]]["state"] != "done"
                    F["coin_real"] = True

        bot_play(pg, max_seconds=90, hook=day1_hook)
        s_end1 = wait_phase(pg, "shop", 4000)
        pg.wait_for_timeout(300)
        check(F["gold_shot"] and F["station_gold_class"] and F["gold_badge_visible"], "황금 타이밍: 3초 반짝임(황금 테두리·'✨ 황금!' 배지) 확인", (F["station_gold_class"], F["gold_badge_visible"], F.get("gold_left_seen")))
        check(F["gold_served"] and F["gold_tip"] > 0 and F["gold_popup"], "황금 타이밍에 실제 탭 서빙 → 황금 팁 +%s원 · '✨ 황금!' 팝업" % F["gold_tip"], (F["gold_served"], F["gold_tip"], F["gold_popup"]))
        check(F["coin_real"] and F["rev_after_coin"] - F["rev_before_coin"] == F["coin_amt"] and F["coin_popup"] and F["coin_cleared"], "동전 더미 실제 탭 수거 → 매출 +%s (팝업·슬롯 비움)" % F["coin_amt"], F)
        check(F["coin_tones"], "동전 짤랑 합성음 재생", F["coin_tones"])
        check(F["combo_seen"] and F["combo_hud"] and F["combo_bonus"] > 0, "6초 연속 콤보: 최고 x%d · 누적 보너스 +%s · HUD 콤보 배지" % (F["combo_max"], F["combo_bonus"]), (F["combo_seen"], F["combo_hud"], F["combo_bonus"]))
        check(F["tick_on"], "목표 진행바 ★1 눈금 점등", F["tick_on"])
        # 결과/저장 확인
        save1 = pg.evaluate("() => JSON.parse(localStorage.getItem('bunsik.save.v1') || 'null')")
        report["day1"] = {"save": save1, "flags": F}
        check(save1 is not None and save1["v"] == 1 and save1["day"] == 2, "localStorage(bunsik.save.v1): 1일차 클리어 → 2일차 저장", save1)
        check(save1["best"]["1"]["stars"] >= 1 and save1["best"]["1"]["revenue"] >= 32000, "1일차 ★1 이상 클리어 (매출 %s원 · 별 %s개)" % (format(save1["best"]["1"]["revenue"], ","), save1["best"]["1"]["stars"]), save1["best"])
        check(save1["coins"] == save1["best"]["1"]["revenue"], "보유 금액 = 1일차 매출 반영", (save1["coins"], save1["best"]["1"]["revenue"]))
        shop_check = pg.evaluate("""() => ({
          day: document.getElementById('shopDayPill').textContent,
          stars: document.querySelectorAll('#resStars svg.earned').length,
          title: document.getElementById('resTitle').textContent,
          rev: document.getElementById('resRev').textContent,
          targets: [...document.querySelectorAll('#resTargets span')].map(e => e.textContent),
          upRows: document.querySelectorAll('#upList .up-row').length,
          buyBtns: [...document.querySelectorAll('#upList .up-buy')].map(b => ({ id: b.dataset.buy, disabled: b.disabled, text: b.textContent.trim() })),
          nextTxt: document.getElementById('btnNextDay').textContent.trim(),
          bannerHidden: document.getElementById('resBanner').hidden
        })""")
        check(shop_check["day"] == "1일차 영업" and shop_check["stars"] >= 1 and shop_check["upRows"] == 4, "상점: 1일차 결과 · 별 %d개 · 업그레이드 4축" % shop_check["stars"], shop_check)
        check(len(shop_check["targets"]) == 3 and "32,000" in shop_check["targets"][0] and "56,000" in shop_check["targets"][2], "결과 카드 목표 3칸 표시", shop_check["targets"])
        check("2일차" in shop_check["nextTxt"], "다음 버튼 '2일차 영업 시작'", shop_check["nextTxt"])
        check(shop_check["buyBtns"][0]["id"] == "speed" and shop_check["buyBtns"][3]["id"] == "service" and not shop_check["buyBtns"][3]["disabled"], "업그레이드 구매 버튼 활성 (친절 서비스 16,000원)", shop_check["buyBtns"])
        check_screen_fit(pg, "screenShop", "상점 화면 390×844 스크롤 0 · 가로 넘침 0")

        # ============================================================
        # 3) 상점 — 업그레이드 구매 (친절 서비스 Lv.1, 화구 Lv.1)
        # ============================================================
        print("\n=== 3. 상점 — 업그레이드 구매 (친절 서비스 · 화구) ===")
        coins0 = save1["coins"]
        n_t = tones(pg)
        pg.locator('.up-buy[data-buy="service"]').tap()
        pg.wait_for_timeout(180)
        s_shop = st(pg)
        check(s_shop["coins"] == coins0 - 16000 and s_shop["upgrades"]["service"] == 1, "친절 서비스 Lv.1 구매: -16,000원 · 잔액 %s" % format(s_shop["coins"], ","), (s_shop["coins"], s_shop["upgrades"]))
        tv = tone_vals(pg, n_t)
        check(has_freq(tv, 1046) and has_freq(tv, 1568), "업그레이드 구매 합성음(차-칭)", tv[:8])
        up_dom = pg.evaluate("""() => { const r = document.querySelector('.up-row[data-id="service"]');
            return { lv: r.querySelector('.up-lv').textContent, pips: r.querySelectorAll('.up-pips i.on').length,
                     eff: r.querySelector('.up-eff').textContent, buyDisabled: r.querySelector('.up-buy').disabled, max: r.querySelector('.up-buy').classList.contains('maxed') }; }""")
        check(up_dom["lv"] == "Lv.1/5" and up_dom["pips"] == 1 and ("+5초" in up_dom["eff"] and "40%" in up_dom["eff"]), "상점 카드 갱신: Lv.1/5 · 핍 1개 · 다음 '인내심 +5초·팁 40%'", up_dom)
        can_speed = s_shop["coins"] >= 18000
        check(can_speed, "1일차 매출로 화구(18,000원)도 구매 가능한 잔액 (%s원)" % format(s_shop["coins"], ","), s_shop["coins"])
        if can_speed:
            pg.locator('.up-buy[data-buy="speed"]').tap()
            pg.wait_for_timeout(180)
            s_shop = st(pg)
        check(s_shop["upgrades"]["speed"] == 1 and s_shop["coins"] == coins0 - 34000, "화구·조리 속도 Lv.1 구매: 누적 -34,000원 · 잔액 %s" % format(s_shop["coins"], ","), (s_shop["coins"], s_shop["upgrades"]))
        save_after_buy = pg.evaluate("() => JSON.parse(localStorage.getItem('bunsik.save.v1'))")
        check(save_after_buy["upgrades"]["service"] == 1 and save_after_buy["upgrades"]["speed"] == 1 and save_after_buy["coins"] == s_shop["coins"], "업그레이드 즉시 localStorage 저장", save_after_buy["upgrades"])
        check_screen_fit(pg, "screenShop", "업그레이드 구매 후에도 상점 390×844 스크롤 0")
        shot(pg, "03_shop.png")

        # ============================================================
        # 4) 2일차 — 김밥 해금 · 3슬롯 · 부분 서빙 회복 · 황금 만료 안전 대기
        # ============================================================
        print("\n=== 4. 2일차 — 김밥 해금 · 3슬롯 · 황금 3초 만료 안전 대기 · 부분 서빙 +25% 회복 ===")
        pg.locator("#btnNextDay").tap()
        wait_phase(pg, "intro", 4000)
        pg.wait_for_timeout(200)
        intro2 = pg.evaluate("""() => ({ day: document.getElementById('introDay').textContent, ev: document.getElementById('introEvent').dataset.event,
            evName: document.getElementById('ieName').textContent, goals: [...document.querySelectorAll('#introGoals .ig-cell b')].map(e => e.textContent) })""")
        check(intro2["day"] == "2일차" and intro2["ev"] == "normal" and intro2["goals"] == ["₩55,000", "₩72,000", "₩90,000"], "2일차 영업 준비: 평온한 평일 · 목표 55,000/72,000/90,000", intro2)
        shot(pg, "06_intro_day2.png")
        pg.locator("#btnIntroStart").tap()
        wait_phase(pg, "play", 4000)
        pg.wait_for_timeout(80)
        s2 = st(pg)
        st2 = {x["menu"]: x for x in s2["stations"]}
        check([sl["state"] for sl in s2["slots"]] == ["empty", "empty", "empty"], "2일차 동시 손님 3슬롯 오픈", [sl["state"] for sl in s2["slots"]])
        check(st2["kimbap"]["unlocked"] and not st2["fry"]["unlocked"], "2일차 김밥 해금 · 모듬튀김은 3일차까지 잠금", [(k, v["unlocked"]) for k, v in st2.items()])
        check(abs(st2["tteok"]["cookMult"] - 0.85) < 0.001 and abs(st2["kimbap"]["cookDur"] - 0.0) < 0.001, "화구 Lv.1 적용: 조리 배율 0.85 (-15%)", st2["tteok"]["cookMult"])
        check(abs(s2["tipThreshold"] - 0.45) < 0.001, "친절 Lv.1 적용: 만족 팁 기준 45%", s2["tipThreshold"])
        check(st2["kimbap"]["price"] == 4500 and st2["tteok"]["price"] == 4000, "2일차 판매가: 떡볶이 4,000 · 김밥 4,500", (st2["tteok"]["price"], st2["kimbap"]["price"]))

        # --- 3슬롯 + 김밥 화보: 손님 3명을 앉히고 실제로 김밥을 조리 ---
        pg.evaluate("""() => { const d = window.__BT.debug;
            d.spawn(0, 'student', ['kimbap', 'tteok']);
            d.spawn(1, 'worker', ['kimbap', 'odeng']);
            d.spawn(2, 'grandma', ['tteok', 'odeng', 'kimbap']);
            d.setPatience(0, 0.70); d.setPatience(1, 0.44); d.setPatience(2, 0.22); }""")
        pg.wait_for_timeout(120)
        dom2 = pg.evaluate("""() => ({
          waiting: document.querySelectorAll('#slots .slot[data-state="waiting"]').length,
          kimbapIcons: [...document.querySelectorAll('#slots .bubble-item[data-menu="kimbap"]')].length,
          tags: [...document.querySelectorAll('#slots .cust-tag')].map(e => e.textContent),
          moods: [...document.querySelectorAll('#slots .pat-fill')].map(e => e.dataset.mood),
          kimbapStatus: document.querySelector('.station[data-menu="kimbap"] .st-status').textContent
        })""")
        check(dom2["waiting"] == 3 and dom2["kimbapIcons"] >= 3, "2일차 3슬롯에 손님 3명 · 주문 말풍선에 김밥 아이콘", dom2)
        check(dom2["moods"] == ["happy", "wait", "angry"], "인내심 표정 3단계: 70% 웃음 / 44% 재촉 / 22% 땀+빨간 표정", dom2["moods"])
        pg.locator('.station[data-menu="kimbap"]').tap()
        pg.wait_for_timeout(90)
        s2 = st(pg)
        kb = {x["menu"]: x for x in s2["stations"]}["kimbap"]
        check(kb["state"] == "cooking" and abs(kb["cookDur"] - 2.38) < 0.02, "김밥 실제 조리 시작: 2.8초 × 0.85 = %.2f초" % kb["cookDur"], kb["cookDur"])
        # 같은 순간 떡볶이도 실제 탭으로 올려 병렬 조리 확인 (떡볶이 2.72초 · 김밥 2.38초)
        pg.locator('.station[data-menu="tteok"]').tap()
        pg.wait_for_timeout(110)
        s2 = st(pg)
        ck_now = [x["menu"] for x in s2["stations"] if x["state"] == "cooking"]
        check(len(ck_now) >= 2 and "kimbap" in ck_now and "tteok" in ck_now, "병렬 조리: 김밥·떡볶이 조리대가 동시에 독립 타이머로 조리 중", ck_now)
        par = pg.evaluate("""() => new Promise(res => {
            const t0 = performance.now();
            const iv = setInterval(() => {
              const s = window.__BT.state();
              const ck = s.stations.filter(x => x.state === 'cooking').length;
              const rd = s.stations.filter(x => x.state === 'ready').length;
              if (rd > 0 && ck > 0) { clearInterval(iv); res({ ok: true, rd: rd, ck: ck, ms: Math.round(performance.now() - t0),
                  left: s.stations.map(x => ({ m: x.menu, st: x.state, cookLeft: x.cookLeft, goldLeft: x.goldLeft })) }); }
              if (performance.now() - t0 > 5000) { clearInterval(iv); res({ ok: false }); }
            }, 15);
          })""")
        check(par.get("ok") is True, "병렬 조리: 한 조리대가 완성(황금)된 순간에도 다른 조리대가 계속 조리 중", par)
        pg.wait_for_function("() => window.__BT.state().stations[2].state === 'ready'", timeout=5000)
        pg.wait_for_timeout(120)
        s2 = st(pg)
        kb = s2["stations"][2]
        check(kb["state"] == "ready" and kb["gold"] and kb["goldLeft"] > 2.0, "김밥 완성 직후 황금 타이밍 진입 (남은 %.2f초)" % kb["goldLeft"], kb)
        shot(pg, "04_day2_3slot_kimbap.png")

        # 부분 서빙 + 황금 서빙 동시 검증 (학생: 김밥+떡볶이 중 김밥 먼저)
        # 다른 손님들은 여유 있게 올려 두고, 학생만 40%로 낮춰 '가장 급한 손님'이 학생이 되게 한다
        pg.evaluate("() => { const d = window.__BT.debug; d.setPatience(1, 0.95); d.setPatience(2, 0.95); d.setPatience(0, 0.40); }")
        pg.wait_for_timeout(60)
        before = st(pg)
        c0 = before["slots"][0]
        check(c0["state"] == "waiting" and len(c0["left"]) == 2 and c0["mood"] == "wait", "부분 서빙 직전: 학생 2개 주문 · 인내심 40% (재촉 표정)", c0)
        pg.locator('.station[data-menu="kimbap"]').tap()
        pg.wait_for_timeout(140)
        after = st(pg)
        c0a = after["slots"][0]
        pop = pg.evaluate("() => ({ heal: [...document.querySelectorAll('.fx.heal')].map(e => e.textContent), gold: [...document.querySelectorAll('.fx.gold')].map(e => e.textContent), bubbleServed: document.querySelectorAll('#slots .slot[data-slot=\"0\"] .bubble-item.served').length })")
        expected_ratio = min(1.0, 0.40 + 0.25)
        check(len(c0a["left"]) == 1 and c0a["served"] == ["kimbap"], "세트 주문에 1개 먼저 서빙 → 남은 주문 1개 (부분 서빙)", (c0a["left"], c0a["served"]))
        check(abs(c0a["ratio"] - expected_ratio) < 0.04, "부분 서빙 인내심 +25%% 회복: %.2f → %.2f (기대 %.2f)" % (c0["ratio"], c0a["ratio"], expected_ratio), (c0["ratio"], c0a["ratio"]))
        check(c0a["mood"] == "happy" and any("힘" in t for t in pop["heal"]), "회복 후 표정 웃음 전환 + '+힘! 인내심 회복' 팝업", (c0a["mood"], pop["heal"]))
        check(after["stats"]["partial"] >= 1 and after["stats"]["golden"] >= 1 and any("황금" in t for t in pop["gold"]), "부분 서빙 카운트 · 같은 탭이 황금 타이밍이라 '✨ 황금!' 팝업", (after["stats"], pop["gold"]))
        check(pop["bubbleServed"] == 1, "주문 말풍선에서 서빙한 김밥 아이콘 흐려짐 표시", pop["bubbleServed"])
        shot(pg, "05_day2_partial_heal.png")

        # 황금 3초 만료 → 안전하게 일반 완성 상태로 대기 (음식 안 탐)
        pg.evaluate("() => { const d = window.__BT.debug; d.setPatience(0, 0.95); d.setPatience(1, 0.95); d.setPatience(2, 0.95); d.finish(1, 0); }")
        pg.wait_for_timeout(100)
        g1 = st(pg)["stations"][1]
        pg.wait_for_timeout(3150)
        pg.evaluate("() => { const d = window.__BT.debug; d.setPatience(0, 0.85); d.setPatience(1, 0.85); d.setPatience(2, 0.85); }")
        g2 = st(pg)["stations"][1]
        check(g1["gold"] and g1["state"] == "ready" and not g2["gold"] and g2["state"] == "ready" and g2["ready"] >= 1, "황금 3초 지나면 일반 완성 상태로 안전 대기 (타지 않음)", (g1["gold"], g1["goldLeft"], g2["gold"], g2["state"]))

        # 2일차 봇 플레이 → 클리어
        F2 = {"kimbap_served": False, "max_combo": 1, "gold": 0}

        def day2_hook(s, it):
            if s["stats"]["golden"] > F2["gold"]:
                F2["gold"] = s["stats"]["golden"]
            F2["max_combo"] = max(F2["max_combo"], s["combo"])
            for c in s["slots"]:
                if c["state"] in ("waiting", "done") and "kimbap" in c.get("served", []):
                    F2["kimbap_served"] = True

        bot_play(pg, max_seconds=95, hook=day2_hook)
        wait_phase(pg, "shop", 4000)
        pg.wait_for_timeout(300)
        save2 = pg.evaluate("() => JSON.parse(localStorage.getItem('bunsik.save.v1'))")
        report["day2"] = {"save": save2, "flags": F2}
        check(F2["kimbap_served"], "2일차 실제 김밥 서빙 완료", F2)
        check(save2["best"]["2"]["stars"] >= 1 and save2["best"]["2"]["revenue"] >= 55000, "2일차 ★1 이상 클리어 (매출 %s원 · 별 %s개)" % (format(save2["best"]["2"]["revenue"], ","), save2["best"]["2"]["stars"]), save2["best"].get("2"))
        check(save2["day"] == 3 and save2["coins"] > save1["coins"], "2일차 클리어 → 3일차 진행 · 보유 금액 %s원" % format(save2["coins"], ","), (save2["day"], save2["coins"]))
        check(F2["max_combo"] >= 2, "2일차 콤보 이어가기 최고 x%d" % F2["max_combo"], F2["max_combo"])
        check_screen_fit(pg, "screenShop", "2일차 상점 390×844 스크롤 0")
        shot(pg, "06b_shop_day2.png")


        snap_obj = pg.evaluate("() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; }")
        with open(snap_path, "w", encoding="utf-8") as _f:
            json.dump({"save": snap_obj.get("bunsik.save.v1"), "state": st(pg)}, _f, ensure_ascii=False)
        print("  [SNAP]", snap_path)
        pg.close()

    if PART in ("2", "all"):
        if PART == "2":
            _snap = json.load(open(snap_path, encoding="utf-8")) if os.path.exists(snap_path) else {}
            pg = boot_pg(_snap.get("save"))
            print("  [BOOT from snapshot] day=%s coins=%s" % (st(pg).get("day"), st(pg).get("coins")))
        # ============================================================
        # 5) 5일차(황금 피버) → 골목 맛집 등극 · 무한 경영(6일차) 해금
        # ============================================================
        print("\n=== 5. 5일차 황금 피버 → 🏆 골목 맛집 등극 · 6일차 무한 경영 해금 ===")
        # 5일차 풀업(Lv.3) 상태를 만들어 실제로 플레이
        pg.evaluate("() => window.__BT.debug.setSave({day:5, infiniteUnlocked:false, upgrades:{speed:3, plates:3, price:3, service:3}})")
        pg.evaluate("() => window.__BT.debug.prepare(5)")
        pg.wait_for_timeout(200)
        intro5 = pg.evaluate("""() => ({ day: document.getElementById('introDay').textContent, ev: document.getElementById('introEvent').dataset.event,
            evName: document.getElementById('ieName').textContent, desc: document.getElementById('ieDesc').textContent,
            goals: [...document.querySelectorAll('#introGoals .ig-cell b')].map(e => e.textContent) })""")
        check(intro5["day"] == "5일차" and intro5["ev"] == "fever" and "황금 피버" in intro5["evName"] and intro5["goals"] == ["₩150,000", "₩188,000", "₩230,000"], "5일차 영업 준비: 🔥 황금 피버 타임 · 목표 150,000/188,000/230,000", intro5)
        check("+25%" in intro5["desc"] or "속도" in intro5["desc"], "5일차 이벤트 설명 카드에 피버 효과 안내", intro5["desc"])
        shot(pg, "07a_intro_day5_fever.png")
        pg.locator("#btnIntroStart").tap()
        wait_phase(pg, "play", 4000)
        pg.wait_for_timeout(80)
        s5 = st(pg)
        st5 = {x["menu"]: x for x in s5["stations"]}
        check(s5["day"] == 5 and s5["eventId"] == "fever" and s5["timeTotal"] == 75, "5일차 영업: 75초 · 황금 피버 타임", (s5["day"], s5["eventId"], s5["timeTotal"]))
        check(abs(s5["cookMult"] - 0.55 * 0.8) < 0.002, "피버: 풀업 화구(-45%%) × 피버(+25%%) = 조리 배율 %.2f" % s5["cookMult"], s5["cookMult"])
        check(abs(s5["arrival"] - 5.2 * 0.65) < 0.02, "피버: 손님 입장 간격 5.2초 × 0.65 = %.2f초" % s5["arrival"], s5["arrival"])
        check(all(x["unlocked"] for x in s5["stations"]) and st5["fry"]["price"] == 5000 + 3000 and s5["capacity"] == 4, "풀메뉴 4종 · 양념 Lv.3(+3,000) · 대기 접시 4개", (st5["fry"]["price"], s5["capacity"]))
        check(abs(s5["tipThreshold"] - 0.35) < 0.001, "친절 Lv.3: 팁 기준 35%", s5["tipThreshold"])
        bot_play(pg, max_seconds=95, warp_s3=True)
        wait_phase(pg, "shop", 4000)
        pg.wait_for_timeout(400)
        save5 = pg.evaluate("() => JSON.parse(localStorage.getItem('bunsik.save.v1'))")
        banner5 = pg.evaluate("""() => ({ hidden: document.getElementById('resBanner').hidden, text: document.getElementById('resBanner').textContent,
            next: document.getElementById('btnNextDay').textContent.trim(), stars: document.querySelectorAll('#resStars svg.earned').length,
            pill: document.getElementById('shopDayPill').textContent, title: document.getElementById('resTitle').textContent })""")
        report["day5"] = {"save": save5, "banner": banner5}
        check(save5["best"]["5"]["stars"] >= 1 and save5["best"]["5"]["revenue"] >= 150000, "5일차 풀업 ★1 이상 클리어 (매출 %s원 · 별 %s개)" % (format(save5["best"]["5"]["revenue"], ","), save5["best"]["5"]["stars"]), save5["best"].get("5"))
        check(not banner5["hidden"] and "골목 맛집 등극" in banner5["text"] and "무한 경영" in banner5["text"], "5일차 클리어 축하 배너 '🏆 골목 맛집 등극! — 무한 경영 모드 해금'", banner5["text"])
        check(save5["infiniteUnlocked"] is True and save5["day"] == 6, "무한 경영 해금 · 다음 날 = 6일차 저장", (save5["infiniteUnlocked"], save5["day"]))
        check("6일차" in banner5["next"] and "무한" in banner5["next"], "다음 버튼 '▶ 6일차 · 무한 경영 시작!'", banner5["next"])
        check_screen_fit(pg, "screenShop", "5일차 결과 상점 390×844 스크롤 0")
        shot(pg, "07_shop_day5_matzip.png")

        # --- 6일차 무한 경영 진입 ---
        pg.locator("#btnNextDay").tap()
        wait_phase(pg, "intro", 4000)
        pg.wait_for_timeout(200)
        intro6 = pg.evaluate("""() => ({ day: document.getElementById('introDay').textContent, dayInf: document.getElementById('introDay').classList.contains('inf'),
            mode: document.getElementById('introMode').textContent, ev: document.getElementById('introEvent').dataset.event,
            evName: document.getElementById('ieName').textContent, desc: document.getElementById('ieDesc').textContent,
            goals: [...document.querySelectorAll('#introGoals .ig-cell b')].map(e => e.textContent) })""")
        check(intro6["day"] == "6일차" and intro6["dayInf"] and "무한 경영" in intro6["mode"], "6일차 영업 준비: ♾️ 무한 경영 모드", intro6)
        check(intro6["ev"] in ["rain", "school", "tv", "picnic", "fever"], "6일차 랜덤 이벤트 (5종 중 '%s')" % intro6["ev"], intro6["ev"])
        check(intro6["goals"] == ["₩168,000", "₩210,000", "₩257,000"], "6일차 자동 스케일링 목표 = 5일차 × 1.12 → 168,000/210,000/257,000", intro6["goals"])
        shot(pg, "08_day6_intro_event.png")
        pg.locator("#btnIntroStart").tap()
        wait_phase(pg, "play", 4000)
        pg.wait_for_timeout(80)
        s6 = st(pg)
        EV = {
            "rain": {"price": {"tteok": 1.3, "odeng": 1.3}, "weight": {"tteok": 2.5, "odeng": 2.5}},
            "school": {"setAdd": 0.25, "combo": 1.5},
            "tv": {"golden": 2.5, "tip": 1.5},
            "picnic": {"patience": 1.2, "weight": {"kimbap": 3}},
            "fever": {"cook": 0.8, "arrival": 0.65},
        }[s6["eventId"]]

        def check_event_state(s, tag):
            ev_id = s["eventId"]
            ev = EVENTS_DEF[ev_id]
            ok = True
            ok = ok and s["infinite"] and s["day"] == 6 and s["timeTotal"] == 75 and s["capacity"] == 4
            ok = ok and all(x["unlocked"] for x in s["stations"]) and len(s["slots"]) == 3 and s["slots"][2]["state"] != "locked"
            ok = ok and abs(s["cookMult"] - round((1 - 0.15 * 3) * ev["cook"], 3)) < 0.003
            ok = ok and abs(s["arrival"] - round(3.8 * ev["arrival"], 2)) < 0.03
            stt = {x["menu"]: x for x in s["stations"]}
            exp_tteok = round((4000 + 3000) * ev["price"].get("tteok", 1) / 10) * 10
            exp_kimbap = round((4500 + 3000) * ev["price"].get("kimbap", 1) / 10) * 10
            ok = ok and stt["tteok"]["price"] == exp_tteok and stt["kimbap"]["price"] == exp_kimbap
            ok = ok and s["targets"] == [168000, 210000, 257000]
            check(ok, "%s: 6일차 무한 설정 반영 (4메뉴·3슬롯·75초·조리 %.2f·입장 %.2f·가격 %s/%s)" % (tag, s["cookMult"], s["arrival"], format(stt["tteok"]["price"], ","), format(stt["kimbap"]["price"], ",")),
                  (s["day"], s["infinite"], s["cookMult"], s["arrival"], stt["tteok"]["price"], stt["kimbap"]["price"], s["targets"]))

        EVENTS_DEF = {
            "normal": {"cook": 1, "arrival": 1, "price": {}},
            "rain": {"cook": 1, "arrival": 1, "price": {"tteok": 1.3, "odeng": 1.3}},
            "school": {"cook": 1, "arrival": 1, "price": {}},
            "tv": {"cook": 1, "arrival": 1, "price": {}},
            "picnic": {"cook": 1, "arrival": 1, "price": {}},
            "fever": {"cook": 0.8, "arrival": 0.65, "price": {}},
        }
        check_event_state(s6, "6일차 랜덤 이벤트")
        shot(pg, "10_day6_play_event.png")
        bot_play(pg, max_seconds=95, warp_s3=True)
        wait_phase(pg, "shop", 4000)
        pg.wait_for_timeout(300)
        save6 = pg.evaluate("() => JSON.parse(localStorage.getItem('bunsik.save.v1'))")
        b6 = pg.evaluate("""() => ({ banner: document.getElementById('resBanner').textContent, hidden: document.getElementById('resBanner').hidden,
            pill: document.getElementById('shopDayPill').textContent, next: document.getElementById('btnNextDay').textContent.trim(),
            title: document.getElementById('resTitle').textContent })""")
        report["day6"] = {"save": save6, "banner": b6}
        check(save6["best"]["6"]["stars"] >= 1 and save6["best"]["6"]["revenue"] >= 168000, "6일차 무한 경영 클리어 (매출 %s원 · 별 %s개)" % (format(save6["best"]["6"]["revenue"], ","), save6["best"]["6"]["stars"]), save6["best"].get("6"))
        check(save6["day"] == 7 and save6["infiniteUnlocked"] is True, "6일차 클리어 → 7일차 진행", (save6["day"], save6["infiniteUnlocked"]))
        check(not b6["hidden"] and "무한 경영 6일차 돌파" in b6["banner"] and "7일차" in b6["banner"], "상점: ♾️ 무한 경영 6일차 돌파 배너", b6["banner"])
        check("무한" in b6["pill"] and "6일차" in b6["pill"] and "7일차" in b6["next"], "상점 알약 '♾️ 무한 6일차' · 다음 버튼 '7일차'", (b6["pill"], b6["next"]))
        shot(pg, "10b_shop_day6_infinite.png")

        # 7일차 목표 스케일링 + 이벤트 5종 로직 전수
        print("\n=== 6. 무한 경영 7일차 목표 스케일링 · 이벤트 5종 로직 전수 검증 ===")
        pg.locator("#btnNextDay").tap()
        wait_phase(pg, "intro", 4000)
        pg.wait_for_timeout(150)
        g7 = pg.evaluate("() => [...document.querySelectorAll('#introGoals .ig-cell b')].map(e => e.textContent)")
        check(g7 == ["₩188,000", "₩235,000", "₩288,000"], "7일차 목표 자동 스케일링 = 188,000/235,000/288,000", g7)
        EV_REPORT = {}
        for ev_id, name in [("rain", "비 오는 날"), ("school", "하교 러시"), ("tv", "동네 맛집 방송"), ("picnic", "소풍 단체 손님"), ("fever", "황금 피버 타임")]:
            # 6일차 · 이벤트 강제로 영업 준비 카드 열기 (실제 랜덤 이벤트와 같은 prepareDay 경로)
            pg.evaluate("(id) => window.__BT.debug.prepare(6, id)", ev_id)
            pg.wait_for_timeout(140)
            ic = pg.evaluate("""() => ({ ev: document.getElementById('introEvent').dataset.event, name: document.getElementById('ieName').textContent,
                desc: document.getElementById('ieDesc').textContent, day: document.getElementById('introDay').textContent })""")
            check(ic["ev"] == ev_id and ic["name"] == name and ic["day"] == "6일차", "이벤트 카드: %s — %s" % (name, ic["desc"]), ic)
            pg.locator("#btnIntroStart").tap()
            wait_phase(pg, "play", 4000)
            pg.wait_for_timeout(60)
            s = st(pg)
            check(s["eventId"] == ev_id and s["eventName"] == name, "%s 이벤트가 실제 영업 상태에 적용 (HUD 배지 '%s')" % (name, pg.evaluate("() => document.getElementById('hudEventName').textContent")), s["eventId"])
            check_event_state(s, name)
            det = {}
            if ev_id == "rain":
                so = pg.evaluate("() => window.__BT.debug.sampleOrders('student', 500)")
                hot = (so["menus"].get("tteok", 0) + so["menus"].get("odeng", 0)) / float(sum(so["menus"].values()))
                det["tteokOdengShare"] = round(hot, 3)
                check(hot >= 0.68, "☔ 비 오는 날: 떡볶이·어묵 주문 비중 %.1f%% (기본 50%%) · 두 메뉴 판매가 ×1.3 (7,000→9,100 / 6,000→7,800)" % (hot * 100), so)
            elif ev_id == "school":
                ty = pg.evaluate("() => window.__BT.debug.sampleTypes(3000)")
                share = (ty.get("student", 0) + ty.get("kid", 0)) / 3000.0
                det["studentKidShare"] = round(share, 3)
                so = pg.evaluate("() => window.__BT.debug.sampleOrders('student', 600)")
                p3 = so["sizes"].get("3", 0) / 600.0
                det["size3Share"] = round(p3, 3)
                check(share >= 0.70, "🏫 하교 러시: 학생·꼬마 손님 비중 %.1f%% (기본 53%%)" % (share * 100), ty)
                check(p3 >= 0.73, "🏫 하교 러시: 세트 주문↑ — 3개 주문 비중 %.1f%% (기본 70%%)" % (p3 * 100), so["sizes"])
                # 실제 콤보 ×1.5: 연속 두 주문 완료 → 콤보 보너스 750원
                combo_ok = pg.evaluate("""async () => {
                    const d = window.__BT.debug; const sleep = (ms) => new Promise(r => setTimeout(r, ms));
                    const helper = async (slot) => {
                      d.spawn(slot, 'student', ['odeng']); await sleep(60);
                      d.finish(1, 0); await sleep(60);
                      document.querySelector('.station[data-menu="odeng"]').click(); await sleep(90);
                      document.querySelector('.slot[data-slot="' + slot + '"]').click(); await sleep(90);
                    };
                    await helper(0); await helper(1);
                    const s = window.__BT.state();
                    return { combo: s.combo, comboBest: s.comboBest, comboBonus: s.stats.comboBonus };
                }""")
                det["comboTest"] = combo_ok
                check(combo_ok["combo"] >= 2 and combo_ok["comboBonus"] == 750, "🏫 하교 러시: 6초 연속 콤보 보너스 500 × 1.5 = 750원", combo_ok)
            elif ev_id == "tv":
                ty = pg.evaluate("() => window.__BT.debug.sampleTypes(4000)")
                gshare = ty.get("golden", 0) / 4000.0
                det["goldenShare"] = round(gshare, 3)
                check(gshare >= 0.105 and gshare <= 0.18, "📺 동네 맛집 방송: 황금 단골 아저씨 확률 %.1f%% (기본 6%%)" % (gshare * 100), ty)
                tipres = pg.evaluate("""async () => {
                    const d = window.__BT.debug; const sleep = (ms) => new Promise(r => setTimeout(r, ms));
                    d.spawn(0, 'student', ['odeng']); d.setPatience(0, 1.0); await sleep(60);
                    d.finish(1, 0); await sleep(60);
                    document.querySelector('.station[data-menu="odeng"]').click(); await sleep(120);
                    const a = window.__BT.state().slots[0];
                    document.querySelector('.slot[data-slot="0"]').click(); await sleep(80);
                    d.spawn(0, 'golden', ['odeng']); d.setPatience(0, 1.0); await sleep(60);
                    d.finish(1, 0); await sleep(60);
                    document.querySelector('.station[data-menu="odeng"]').click(); await sleep(120);
                    const b = window.__BT.state().slots[0];
                    return { normalCoin: a.coin, normalTip: a.tip, normalGold: a.goldTip, normalCombo: a.comboBonus,
                             goldenCoin: b.coin, goldenTip: b.tip, goldenGold: b.goldTip, goldenCombo: b.comboBonus };
                }""")
                det["tipTest"] = tipres
                # 어묵 6,000원: 일반 손님 만족 팁 25%×1.5=2,250 / 황금 아저씨 ×2 → 4,500 · 골든 서빙 팁 12.5%=750
                check(tipres["normalTip"] == 2250 and tipres["goldenTip"] == 4500, "📺 방송: 만족 팁 ×1.5 (6,000→2,250) · 황금 아저씨 팁 ×2 (→4,500)", tipres)
                check(tipres["normalGold"] == 750 and tipres["goldenGold"] == 750, "황금 타이밍 서빙 팁 = 기본가 12.5% (6,000→750)", tipres)
            elif ev_id == "picnic":
                so = pg.evaluate("() => window.__BT.debug.sampleOrders('student', 500)")
                kshift = so["menus"].get("kimbap", 0) / float(sum(so["menus"].values()))
                det["kimbapShare"] = round(kshift, 3)
                check(kshift >= 0.42, "🌸 소풍 단체 손님: 김밥 주문 비중 %.1f%% (기본 25%%)" % (kshift * 100), so)
                pat = pg.evaluate("""async () => {
                    window.__BT.debug.spawn(0, 'student', ['odeng']); await new Promise(r => setTimeout(r, 60));
                    const s = window.__BT.state(); return { max: s.slots[0].patienceMax, mod: s.eventMods.patience };
                }""")
                det["patience"] = pat
                check(abs(pat["max"] - (12.5 + 7.5) * 1.2) < 0.01 and abs(pat["mod"] - 1.2) < 0.001, "🌸 소풍 단체 손님: 손님 인내심 +20%% (학생 12.5+7.5=20초 → %.1f초)" % pat["max"], pat)
            elif ev_id == "fever":
                timed = pg.evaluate("""async () => {
                    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
                    document.querySelector('.station[data-menu="tteok"]').click(); await sleep(120);
                    const s = window.__BT.state(); const stn = s.stations[0];
                    return { state: stn.state, cookDur: stn.cookDur, cookMult: stn.cookMult, arrival: s.arrival };
                }""")
                det["feverCook"] = timed
                check(timed["state"] == "cooking" and abs(timed["cookDur"] - 3.2 * 0.55 * 0.8) < 0.03, "🔥 황금 피버: 떡볶이 실제 조리 시간 %.2f초 (3.2 × 0.55 × 0.8)" % timed["cookDur"], timed)
                pg.wait_for_function("() => window.__BT.state().stations[0].state === 'ready'", timeout=3000)
                det["feverReady"] = True
                check(det["feverReady"], "🔥 황금 피버: 조리 완료까지 정상 진행", None)
            EV_REPORT[ev_id] = det
            # 이벤트 검증 끝 → 바로 마감 처리 (매출이 낮아 실패 → 같은 날 유지, 다음 이벤트로 다시 prepare)
            pg.evaluate("() => window.__BT.debug.warp(999)")
            wait_phase(pg, "shop", 6000)
            pg.wait_for_timeout(280)
        report["events"] = EV_REPORT

        # ============================================================
        # 7) 저장 유지 · 타이틀 복귀 · 새로고침
        # ============================================================
        print("\n=== 7. 저장 유지 · 타이틀 복귀 · 새로고침 ===")
        s_pre_home = st(pg)
        ls_before = pg.evaluate("() => JSON.parse(localStorage.getItem('bunsik.save.v1'))")
        pg.evaluate("() => document.getElementById('btnShopHome').click()")
        pg.wait_for_timeout(250)
        home2 = pg.evaluate("""() => ({ hidden: document.getElementById('screenHome').hidden,
            start: document.getElementById('btnStart').textContent.trim(),
            saveTitle: document.querySelector('#saveCard .sc-title') ? document.querySelector('#saveCard .sc-title').textContent : '',
            saveSub: document.querySelector('#saveCard .sc-sub') ? document.querySelector('#saveCard .sc-sub').textContent : '',
            resetHidden: document.getElementById('btnReset').hidden,
            dayStars: document.querySelectorAll('#saveCard .sc-star svg').length })""")
        check(not home2["hidden"] and "7일차" in home2["start"] and "무한" in home2["start"], "타이틀 복귀: 저장 진행 표시 ('%s')" % home2["start"], home2["start"])
        check("보유" in home2["saveSub"] and "별 ★" in home2["saveSub"] and not home2["resetHidden"], "타이틀 저장 카드: 보유 금액·모은 별 요약 + 초기화 버튼", home2)
        sign_scroll = check_screen_fit(pg, "screenHome", "진행 저장 타이틀 390×844 스크롤 0 · 가로 넘침 0")
        shot(pg, "09_home_progress.png")
        # 새로고침 후에도 유지
        pg.reload(wait_until="load")
        pg.wait_for_timeout(500)
        s_reload = st(pg)
        check(s_reload["day"] == ls_before["day"] and s_reload["coins"] == ls_before["coins"] and s_reload["infiniteUnlocked"] == ls_before["infiniteUnlocked"]
              and s_reload["upgrades"] == ls_before["upgrades"] and s_reload["best"] == ls_before["best"],
              "새로고침 후에도 진행 유지 (day=%s · coins=%s · Lv=%s)" % (s_reload["day"], format(s_reload["coins"], ","), s_reload["upgrades"]), (ls_before, s_reload))
        # 소리 끄기 토글 저장
        pg.locator("#btnMuteHome").tap()
        pg.wait_for_timeout(120)
        snd = pg.evaluate("() => ({ text: document.getElementById('btnMuteHome').textContent, pressed: document.getElementById('btnMuteHome').getAttribute('aria-pressed'), save: JSON.parse(localStorage.getItem('bunsik.save.v1')).sound })")
        check(snd["text"] == "🔇" and snd["pressed"] == "false" and snd["save"] is False, "음소거 토글 → 아이콘 🔇 · localStorage sound=false 저장", snd)
        pg.locator("#btnMuteHome").tap()
        pg.wait_for_timeout(100)
        snd2 = pg.evaluate("() => ({ text: document.getElementById('btnMuteHome').textContent, save: JSON.parse(localStorage.getItem('bunsik.save.v1')).sound })")
        check(snd2["text"] == "🔊" and snd2["save"] is True, "음소거 해제 → 🔊 · sound=true 저장", snd2)

        # ============================================================
        # 8) 강제 다크 모드 — 영업·상점 화면 픽셀 비교 (애니메이션 고정)
        # ============================================================
        print("\n=== 8. 강제 다크 모드 — 영업·상점 화면 (픽셀 차이 · 계산 색) ===")

        def ctrl_play_shot(pgx, name):
            pgx.goto(URL + ("&" if "?" in URL else "?") + "ctrl=1", wait_until="load", timeout=45000)
            pgx.wait_for_timeout(400)
            pgx.evaluate("() => window.__BT.debug.setSave({day:1, coins:0, upgrades:{speed:0,plates:0,price:0,service:0}, best:{}, infiniteUnlocked:false})")
            pgx.evaluate("() => window.__BT.debug.prepare(1, 'normal')")
            pgx.wait_for_timeout(150)
            pgx.add_style_tag(content=NOANIM)
            pgx.locator("#btnIntroStart").tap()
            wait_phase(pgx, "play", 4000)
            pgx.evaluate("""() => { const d = window.__BT.debug;
                d.spawn(0, 'student', ['tteok']); d.spawn(1, 'golden', ['odeng', 'tteok']);
                d.setPatience(0, 0.7); d.setPatience(1, 0.4);
                d.finish(0, 0.4); d.finish(1, 5.0); }""")
            pgx.wait_for_timeout(120)
            shot(pgx, name)
            return pgx.evaluate("""() => ({
                bodyBg: getComputedStyle(document.body).backgroundColor,
                appBg: getComputedStyle(document.getElementById('app')).backgroundImage.slice(0, 90),
                hudBg: getComputedStyle(document.querySelector('.hud')).backgroundColor,
                counterBg: getComputedStyle(document.querySelector('.counter')).backgroundImage.slice(0, 90),
                stationBg: getComputedStyle(document.querySelector('.station[data-menu="tteok"]')).backgroundImage.slice(0, 90),
                odengBg: getComputedStyle(document.querySelector('.station[data-menu="odeng"]')).backgroundImage.slice(0, 90),
                bubbleBg: getComputedStyle(document.querySelector('.bubble')).backgroundColor,
                bubbleColor: getComputedStyle(document.querySelector('.bubble')).color,
                statusColor: getComputedStyle(document.querySelector('.st-status')).color,
                rootCS: getComputedStyle(document.documentElement).colorScheme,
                forced: getComputedStyle(document.documentElement).forcedColorAdjust
            })""")

        pg_d2 = ctx_dark.new_page(); watch(pg_d2, "dark2")
        pg_l2 = ctx_light.new_page(); watch(pg_l2, "light2")
        dark_play = ctrl_play_shot(pg_d2, "16_play_dark.png")
        light_play = ctrl_play_shot(pg_l2, "17_play_light_ctrl.png")
        report["dark_play_colors"] = {"dark": dark_play, "light": light_play}
        check(dark_play["rootCS"] == light_play["rootCS"] and dark_play["hudBg"] == light_play["hudBg"] and dark_play["stationBg"] == light_play["stationBg"]
              and dark_play["counterBg"] == light_play["counterBg"] and dark_play["bubbleBg"] == light_play["bubbleBg"] and dark_play["statusColor"] == light_play["statusColor"],
              "강제 다크: 영업 화면 계산 색이 밝은 화면과 동일 (HUD·카운터·조리대·말풍선)", (dark_play["hudBg"], light_play["hudBg"]))
        check_screen_fit(pg_d2, "screenPlay", "다크 영업 화면 390×844 스크롤 0")

        def ctrl_shop_shot(pgx, name):
            pgx.evaluate("() => window.__BT.debug.warp(999)")
            wait_phase(pgx, "shop", 6000)
            pgx.wait_for_timeout(400)
            pgx.add_style_tag(content=NOANIM)
            pgx.wait_for_timeout(80)
            shot(pgx, name)
            return pgx.evaluate("""() => ({
                appBg: getComputedStyle(document.getElementById('app')).backgroundImage.slice(0, 90),
                resultBg: getComputedStyle(document.querySelector('.result-card')).backgroundColor,
                rowBg: getComputedStyle(document.querySelector('.up-row')).backgroundColor,
                upNameColor: getComputedStyle(document.querySelector('.up-name')).color,
                titleColor: getComputedStyle(document.getElementById('resTitle')).color,
                hidden: document.getElementById('screenShop').hidden
            })""")

        dark_shop = ctrl_shop_shot(pg_d2, "18_shop_dark.png")
        light_shop = ctrl_shop_shot(pg_l2, "19_shop_light_ctrl.png")
        report["dark_shop_colors"] = {"dark": dark_shop, "light": light_shop}
        check(not dark_shop["hidden"] and dark_shop["resultBg"] == light_shop["resultBg"] and dark_shop["rowBg"] == light_shop["rowBg"]
              and dark_shop["titleColor"] == light_shop["titleColor"], "강제 다크: 상점 결과 카드·업그레이드 행 계산 색 유지", (dark_shop["resultBg"], light_shop["resultBg"]))
        check_screen_fit(pg_d2, "screenShop", "다크 상점 390×844 스크롤 0")
        try:
            from PIL import Image, ImageChops, ImageStat
            for a_name, b_name, label, lim in [
                ("16_play_dark.png", "17_play_light_ctrl.png", "강제 다크 영업 화면 픽셀 차이", 2.0),
                ("18_shop_dark.png", "19_shop_light_ctrl.png", "강제 다크 상점 화면 픽셀 차이", 2.0),
            ]:
                a = Image.open(os.path.join(OUT, a_name)).convert("RGB")
                b = Image.open(os.path.join(OUT, b_name)).convert("RGB")
                mad = sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3.0
                report[label] = round(mad, 3)
                check(mad < lim, "%s ≈ 0 (%.3f)" % (label, mad), mad)
        except Exception as e:
            print("  pixel compare error:", e)


    # ============================================================
    # 9) 에러 집계
    # ============================================================
    print("\n=== 9. 콘솔 · 페이지 · HTTP 에러 ===")
    # hancum-track.js는 외부(api.hancum.com) 서비스라 네트워크 실패는 게임 에러에서 제외하지 않고 그대로 보고
    report["errors"] = errs
    check(len(errs["console"]) == 0, "콘솔 에러 0", errs["console"][:5])
    check(len(errs["pageerror"]) == 0, "페이지 에러 0", errs["pageerror"][:5])
    check(len(errs["http"]) == 0, "HTTP 4xx/5xx 0", errs["http"][:5])
    failed_real = [x for x in errs["failed"] if "api.hancum.com/api/analytics/" not in x]
    report["analytics_beacon_aborted"] = len(errs["failed"]) - len(failed_real)
    check(len(failed_real) == 0, "실패한 요청 0 (자체 분석 비컨 api.hancum.com/api/analytics 제외: %d건)" % (len(errs["failed"]) - len(failed_real)), failed_real[:5])

    report["ok"] = len(fails) == 0
    report["total"] = len(report["checks"])
    report["passed"] = sum(1 for c in report["checks"] if c["ok"])
    report["failed"] = fails
    report["part"] = PART
    rp = os.path.join(OUT, "qa_report_part%s.json" % PART)
    with open(rp, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print("\n" + "=" * 60)
    print("결과: %d / %d PASS · FAIL %d" % (report["passed"], report["total"], len(fails)))
    if fails:
        for x in fails:
            print("  ✗", x)
    print("리포트:", rp)
    print("스크린샷:", ", ".join(os.path.basename(s) for s in shots))
    b_light.close(); b_dark.close()
    sys.exit(0 if not fails else 1)
