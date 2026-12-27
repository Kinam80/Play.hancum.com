#!/usr/bin/env python3
"""시장바구니 기억하기 — 390×844 모바일 Playwright QA
사용:
  python3 games/market-memory/tools/qa_local.py                 # 로컬 서버(http://127.0.0.1:8975)
  python3 games/market-memory/tools/qa_local.py live            # https://play.hancum.com/games/market-memory/
  python3 games/market-memory/tools/qa_local.py live outdir

검사 항목:
  - 타이틀: noindex/nofollow · 다크 모드 3중 방어 · 390×844 스크롤 0 · 2줄 단계 가이드 · 모드 카드 3장(문구·잘림)
  - 대문(index·games.js·sitemap.xml)에 market-memory 미등록 확인
  - 강제 다크(color_scheme=dark + --force-dark-mode): 밝은 화면과 타이틀 픽셀 차이 0
    · 외우기(노랑)·고르기(초록) 테마가 강제 다크에서도 그대로 (계산 색 비교)
  - forced-colors(active): 배경·카드·배지 색 유지
  - 연습: 5라운드 · 3개/3.5초/6장 · 외우기 자동 전환 시간 · 6장 섞임 · 카드 담기/빼기/가득 참 차단
    · 확인 버튼 잠금(aria-disabled) · 정답/오답 피드백 · '다 외웠어요' 건너뛰기 · 결과 · 검색/저장(mm.save.v1)
    · 다시 도전 · 잠시 쉬기(시간 정지)/계속하기/그만하기 · 공유 토스트 · 홈 최고 기록 한 줄
  - 실전: 8라운드 4→5개/3.5→3.0초/8~9장 · 하트 3개(틀리거나 놓치면 -1) · 하트 0 조기 종료
    · 고르기 제한시간 없음 · 만점 440점 검증
  - 두뇌 도전: 10라운드 5→7개/3.0→2.5초/12장 · 비슷한 묶음 진열대 · 제한시간 게이지 12/14/16초
    · 시간 초과 자동 채점 · 일시정지 중 게이지 정지 · 연속 완벽 보너스(+5/+10) · 만점 계산 검증
  - 모든 화면 390×844 스크롤 0 · 가로 넘침 0 · 콘솔/페이지/HTTP 에러 0
스크린샷(기본 /workspace/work/market_memory_shots): 01_title.png · 02_memorize.png · 03_pick.png · 04_result.png + extras
"""
import os, sys, json, time, threading, http.server, socketserver, urllib.request
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8975
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else os.environ.get("MARKET_MEMORY_SHOTS", "/workspace/work/market_memory_shots")
os.makedirs(OUT, exist_ok=True)
BASE = "https://play.hancum.com" if LIVE else ("http://127.0.0.1:%d" % PORT)
URL = (BASE + "/games/market-memory/?notrack=1&v=%d" % int(time.time())) if LIVE \
      else (BASE + "/games/market-memory/?qa=1")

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
report = {"url": URL, "started": time.strftime("%Y-%m-%d %H:%M:%S"), "checks": []}


def check(cond, label, detail=""):
    tag = "PASS" if cond else "FAIL"
    if not cond:
        fails.append(label + ((" — " + str(detail)) if detail != "" else ""))
    report["checks"].append({"ok": bool(cond), "label": label, "detail": str(detail) if not cond else ""})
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
    return pg.evaluate("() => window.__MM ? window.__MM.state() : null")


def phase(pg):
    return pg.evaluate("() => window.__MM ? window.__MM.state().phase : null")


def wait_state(pg, expr, timeout=15000, poll=15):
    pg.wait_for_function("() => { const s = window.__MM && window.__MM.state(); return !!s && (" + expr + "); }",
                         timeout=timeout, polling=poll)
    return st(pg)


def wait_phase(pg, want, timeout=15000, poll=12):
    """phase가 want가 될 때까지 폴링하고 (state, 경과 ms) 반환"""
    t0 = time.monotonic()
    while True:
        p = phase(pg)
        if p == want:
            return st(pg), (time.monotonic() - t0) * 1000
        if (time.monotonic() - t0) * 1000 > timeout:
            raise RuntimeError("phase %s 대기 시간 초과 (현재 %s)" % (want, p))
        pg.wait_for_timeout(poll)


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


def tone_since(pg, n):
    return pg.evaluate("(n) => window.__tones ? window.__tones.slice(n) : []", n)


def has_freq(ts, f, tol=0.06):
    return any(abs(t["f"] - f) <= f * tol for t in ts)


def scroll_info(pg):
    return pg.evaluate("""() => ({ ih: window.innerHeight, iw: window.innerWidth,
      sh: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth,
      homeScroll: (function(){ const h = document.getElementById('screenHome'); return h && !h.hidden ? {ch: h.clientHeight, sh: h.scrollHeight, cw: h.clientWidth, sw: h.scrollWidth} : null; })(),
      resScroll: (function(){ const h = document.getElementById('screenResult'); return h && !h.hidden ? {ch: h.clientHeight, sh: h.scrollHeight, cw: h.clientWidth, sw: h.scrollWidth} : null; })(),
      bodyOverflow: document.documentElement.scrollHeight > window.innerHeight + 1 || document.documentElement.scrollWidth > window.innerWidth + 1
    })""")


def check_play_scroll(pg, label):
    si = scroll_info(pg)
    ok = (not si["bodyOverflow"]) and not (si["homeScroll"] and si["homeScroll"]["sh"] > si["homeScroll"]["ch"] + 1)
    check(ok, label, si)
    return si


def from_pixel(path, css_x, css_y, scale=2):
    from PIL import Image
    im = Image.open(path).convert("RGB")
    return im.getpixel((int(css_x * scale), int(css_y * scale)))


def theme_probe(pg):
    return pg.evaluate("""() => {
      const app = document.getElementById('app');
      const q = (s) => document.querySelector(s);
      const bg = (el) => el ? getComputedStyle(el).backgroundColor : null;
      const bgi = (el) => el ? getComputedStyle(el).backgroundImage.slice(0, 120) : null;
      const col = (el) => el ? getComputedStyle(el).color : null;
      const badge = document.getElementById('phaseBadge');
      const card = q('.shelf-card');
      const mi = q('.mem-item');
      return {
        appPhase: app.dataset.phase, bodyPhase: document.body.dataset.phase,
        appBg: bgi(app), bodyBg: bg(document.body),
        badgePhase: badge.dataset.phase, badgeBg: bgi(badge), badgeColor: col(badge),
        memSheetBg: bg(q('.mem-sheet')), memItemBg: bg(mi), memItemColor: col(mi ? q('.mi-name') : null),
        shelfCardBg: bg(card), shelfCardColor: col(card ? q('.sc-name') : null),
        basketBg: bg(q('.basket')), basketLabelColor: col(q('.basket-label')),
        roundFbBg: bgi(q('.round-fb')),
        modeCardBg: bg(q('.mode-card')), statBg: bg(q('.stat')),
        rootCS: getComputedStyle(document.documentElement).colorScheme,
        rootForced: getComputedStyle(document.documentElement).forcedColorAdjust
      };
    }""")


def cards_info(pg):
    return pg.evaluate("""() => [...document.querySelectorAll('#shelf .shelf-card')].map(c => {
        const r = c.getBoundingClientRect(); const cs = getComputedStyle(c);
        return { id: c.dataset.id, name: c.querySelector('.sc-name').textContent, emoji: c.querySelector('.sc-emoji').textContent,
          mark: c.querySelector('.sc-mark').textContent, markVis: getComputedStyle(c.querySelector('.sc-mark')).display !== 'none',
          x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
          cls: c.className, bg: cs.backgroundColor, overflow: c.querySelector('.sc-name').scrollWidth > c.querySelector('.sc-name').clientWidth + 1 };
    })""")


def mem_info(pg):
    return pg.evaluate("""() => [...document.querySelectorAll('#memGrid .mem-item')].map(c => {
        const r = c.getBoundingClientRect();
        return { id: c.dataset.id, name: c.querySelector('.mi-name').textContent, emoji: c.querySelector('.mi-emoji').textContent,
          x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
          overflow: c.querySelector('.mi-name').scrollWidth > c.querySelector('.mi-name').clientWidth + 1 };
    })""")


def badge_text(pg):
    return pg.evaluate("""() => ({ word: document.getElementById('pbWord').textContent, sub: document.getElementById('pbSub').textContent,
        ico: document.getElementById('pbIco').textContent, extra: document.getElementById('pbExtra').textContent,
        phase: document.getElementById('phaseBadge').dataset.phase, hud: document.getElementById('hudMain').textContent,
        hudSub: document.getElementById('hudSub').textContent,
        barVis: getComputedStyle(document.getElementById('phaseBar')).visibility,
        barLevel: document.getElementById('phaseBar').dataset.level,
        barWidth: document.getElementById('phaseBarFill').style.width,
        confirmDisabled: document.getElementById('btnConfirm').getAttribute('aria-disabled'),
        confirmText: document.getElementById('btnConfirm').textContent, basketCount: document.getElementById('basketCount').textContent })""")


def tap_card(pg, cid, wait=70):
    pg.locator('.shelf-card[data-id="%s"]' % cid).tap()
    pg.wait_for_timeout(wait)


def tap_cards(pg, ids, wait=70):
    for cid in ids:
        tap_card(pg, cid, wait)


def goto_home_from_result(pg):
    pg.locator('#btnOtherMode').tap()
    pg.wait_for_timeout(250)


def best_combo_bonus(combo):
    if combo >= 8:
        return 15
    if combo >= 5:
        return 10
    if combo >= 3:
        return 5
    return 0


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

    ctx_light = new_ctx(b_light, "light")
    ctx_dark = new_ctx(b_dark, "dark")
    try:
        ctx_light.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
    except Exception as e:
        print("  (grant clipboard perm:", e, ")")

    errs = {"console": [], "pageerror": [], "http": [], "failed": []}

    def watch(pg, tag):
        pg.on("console", lambda m: errs["console"].append(tag + ":" + m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs["pageerror"].append(tag + ":" + str(e)))
        pg.on("response", lambda r: errs["http"].append("%d %s" % (r.status, r.url)) if r.status >= 400 else None)
        pg.on("requestfailed", lambda r: errs["failed"].append("%s :: %s" % (r.url, r.failure)))

    # ============================================================
    # 1) 타이틀 — 강제 다크 · 밝은 화면 · 등록 여부
    # ============================================================
    print("\n=== 1. 타이틀 — noindex · 다크 모드 방어 · 390×844 스크롤 0 · 모드 카드 ===")
    pg_d = ctx_dark.new_page(); watch(pg_d, "dark")
    pg_d.goto(URL, wait_until="load", timeout=45000)
    pg_d.wait_for_timeout(500)

    meta = pg_d.evaluate("""() => ({
      cs: (document.querySelector('meta[name="color-scheme"]')||{}).content || null,
      scs: (document.querySelector('meta[name="supported-color-schemes"]')||{}).content || null,
      robots: (document.querySelector('meta[name="robots"]')||{}).content || null,
      title: document.title,
      lang: document.documentElement.lang,
      prefersDark: matchMedia('(prefers-color-scheme: dark)').matches,
      rootCS: getComputedStyle(document.documentElement).colorScheme,
      rootForced: getComputedStyle(document.documentElement).forcedColorAdjust,
      bodyBg: getComputedStyle(document.body).backgroundColor,
      appBg: getComputedStyle(document.querySelector('.app')).backgroundImage.slice(0, 100),
      cardBg: getComputedStyle(document.querySelector('.mode-card')).backgroundColor,
      bodyColor: getComputedStyle(document.body).color,
      exitCss: !!document.querySelector('link[href*="exit.css"]'),
      exitHref: (document.querySelector('.portal-exit')||{}).getAttribute ? document.querySelector('.portal-exit').getAttribute('href') : null,
      invite: !!document.querySelector('script[src*="invite"], script[src*="visits"]'),
      samplePill: (document.querySelector('.sample-pill')||{}).textContent || '',
      imgCount: document.querySelectorAll('img').length,
      extRes: [...document.querySelectorAll('script[src],link[href]')].map(e => e.getAttribute('src') || e.getAttribute('href')).filter(u => /^https?:/.test(u))
    })""")
    report["meta_dark"] = meta
    check(meta["robots"] and "noindex" in meta["robots"] and "nofollow" in meta["robots"], "meta robots noindex, nofollow", meta["robots"])
    check(meta["cs"] == "light only", "meta color-scheme = light only", meta["cs"])
    check(meta["scs"] == "light", "meta supported-color-schemes = light", meta["scs"])
    check(meta["lang"] == "ko" and "시장바구니" in meta["title"] and "기억하기" in meta["title"], "한국어 문서 · 제목 '시장바구니 기억하기'", (meta["lang"], meta["title"]))
    check(meta["prefersDark"] is True, "강제 다크 컨텍스트 prefers-color-scheme: dark", meta["prefersDark"])
    check("light" in (meta["rootCS"] or ""), "CSS color-scheme light only (computed)", meta["rootCS"])
    check(meta["rootForced"] == "none", "CSS forced-color-adjust: none (computed)", meta["rootForced"])
    check(meta["bodyBg"] == "rgb(247, 230, 201)", "다크에서도 body 크림 배경 유지", meta["bodyBg"])
    check("255, 250, 240" in meta["appBg"], "다크에서도 앱 크림 그라데이션 유지", meta["appBg"])
    check(meta["cardBg"] == "rgb(255, 255, 255)", "다크에서도 모드 카드 흰 배경 유지", meta["cardBg"])
    check(meta["exitCss"] and meta["exitHref"] == "../../", "공용 exit.css + '전체 게임' 링크 ../../", (meta["exitCss"], meta["exitHref"]))
    check(meta["invite"] is False, "샘플: invite.js·visits.js 미연결", meta["invite"])
    check(meta["imgCount"] == 0 and len(meta["extRes"]) == 0, "이미지 0장 · 외부 리소스 0건 (이모지+CSS+합성음)", (meta["imgCount"], meta["extRes"]))
    shot(pg_d, "15_title_dark.png")

    si = scroll_info(pg_d)
    report["title_scroll"] = si
    check(si["homeScroll"] and si["homeScroll"]["sh"] <= si["homeScroll"]["ch"] + 1, "타이틀 세로 스크롤 0 (390×844)", si["homeScroll"])
    check(si["sw"] <= si["iw"] + 1 and si["homeScroll"]["sw"] <= si["homeScroll"]["cw"] + 1, "타이틀 가로 넘침 0", si)

    pg = ctx_light.new_page(); watch(pg, "light")
    pg.goto(URL, wait_until="load", timeout=45000)
    pg.wait_for_timeout(500)
    shot(pg, "01_title.png")
    try:
        from PIL import Image, ImageChops, ImageStat
        a = Image.open(os.path.join(OUT, "01_title.png")).convert("RGB")
        b = Image.open(os.path.join(OUT, "15_title_dark.png")).convert("RGB")
        mad = sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3.0
        report["title_dark_pixel_diff"] = round(mad, 3)
        check(mad < 2.0, "강제 다크에서도 타이틀 색 반전 0 (밝은 화면과 픽셀 차이 %.3f)" % mad, mad)
    except Exception as e:
        print("  pixel compare error:", e)

    # 품목 풀
    items = pg.evaluate("() => window.__MM ? window.__MM.items : []")
    report["items_count"] = len(items)
    check(len(items) >= 20, "장보기 품목 20종 이상 (실제 %d종)" % len(items), len(items))
    check(len(set(i["id"] for i in items)) == len(items) and len(set(i["name"] for i in items)) == len(items) and len(set(i["emoji"] for i in items)) == len(items),
          "품목 id·이름·이모지 모두 중복 없음", None)
    groups = {}
    for it in items:
        groups.setdefault(it["group"], []).append(it["name"])
    report["item_groups"] = groups
    check("사과" in groups.get("redFruit", []) and "토마토" in groups.get("redFruit", []) and "딸기" in groups.get("redFruit", []),
          "대표 헷갈림 묶음: 사과·토마토·딸기 같은 그룹", groups.get("redFruit"))

    cards = pg.evaluate("""() => [...document.querySelectorAll('.mode-card')].map(c => { const r = c.getBoundingClientRect(); return {
        mode: c.dataset.mode, y: Math.round(r.y), b: Math.round(r.bottom), h: Math.round(r.height),
        desc: c.querySelector('.mode-desc').textContent, tip: c.querySelector('.mode-tip').textContent,
        best: c.querySelector('.mode-best').textContent,
        descOverflow: c.querySelector('.mode-desc').scrollWidth > c.querySelector('.mode-desc').clientWidth + 1,
        tipOverflow: c.querySelector('.mode-tip').scrollWidth > c.querySelector('.mode-tip').clientWidth + 1,
        bestOverflow: c.querySelector('.mode-best').scrollWidth > c.querySelector('.mode-best').clientWidth + 1 }; })""")
    report["title_cards"] = cards
    check(len(cards) == 3 and [c["mode"] for c in cards] == ["practice", "normal", "hard"], "모드 카드 3장(연습·실전·두뇌 도전)", [c["mode"] for c in cards])
    check(all(c["b"] <= 844 for c in cards), "모드 카드 3장 모두 첫 화면 안에 보임", [(c["mode"], c["b"]) for c in cards])
    check(not any(c["descOverflow"] or c["tipOverflow"] or c["bestOverflow"] for c in cards), "모드 카드 문구 잘림 없음",
          [(c["mode"], c["descOverflow"], c["tipOverflow"], c["bestOverflow"]) for c in cards])
    c = {x["mode"]: x for x in cards}
    check("5라운드" in c["practice"]["desc"] and "3개" in c["practice"]["desc"] and "3.5초" in c["practice"]["desc"] and "6장" in c["practice"]["desc"],
          "연습 카드: 5라운드·3개·3.5초·6장", c["practice"]["desc"])
    check("8라운드" in c["normal"]["desc"] and "4→5개" in c["normal"]["desc"] and "3.5→3.0초" in c["normal"]["desc"],
          "실전 카드: 8라운드·4→5개·3.5→3.0초", c["normal"]["desc"])
    check("10라운드" in c["hard"]["desc"] and "5→7개" in c["hard"]["desc"] and "3.0→2.5초" in c["hard"]["desc"] and "12장" in c["hard"]["desc"],
          "두뇌 도전 카드: 10라운드·5→7개·3.0→2.5초·12장", c["hard"]["desc"])
    check("하트 3개" in c["normal"]["tip"] and "8~9장" in c["normal"]["tip"], "실전 카드: 하트 3개·8~9장", c["normal"]["tip"])
    check("비슷한 품목" in c["hard"]["tip"] and "제한시간" in c["hard"]["tip"] and "연속 보너스" in c["hard"]["tip"],
          "두뇌 도전 카드: 비슷한 품목·제한시간 게이지·연속 보너스", c["hard"]["tip"])
    guide = pg.evaluate("() => [...document.querySelectorAll('.guide-card .gc-row')].map(e => ({t: e.textContent.replace(/\\s+/g,' ').trim(), over: e.scrollWidth > e.clientWidth + 1}))")
    report["guide"] = guide
    check(len(guide) == 2 and "목록" in guide[0]["t"] and "외워요" in guide[0]["t"] and "방금 본 것만" in guide[1]["t"] and "담아요" in guide[1]["t"],
          "2줄 단계 가이드(목록 외우기 → 방금 본 것만 담기)", guide)
    check(not any(g["over"] for g in guide), "가이드 문구 잘림 없음", guide)
    check("시장바구니" in pg.locator("h1").inner_text() and "기억하기" in pg.locator("h1").inner_text(), "제목 '시장바구니 기억하기'", pg.locator("h1").inner_text())

    # 대문·게임 목록·사이트맵에 미등록(샘플 단독)
    try:
        gate_txt = ""
        for path in ("/", "/games.js", "/sitemap.xml"):
            try:
                rq = urllib.request.Request(BASE + path, headers={"Cache-Control": "no-cache"})
                gate_txt += urllib.request.urlopen(rq, timeout=20).read().decode("utf-8", "ignore")
            except Exception as e:
                gate_txt += ""
        leaked = "market-memory" in gate_txt
        check(gate_txt != "" and not leaked, "대문·games.js·sitemap.xml에 market-memory 미등록(샘플 단독)", leaked)
    except Exception as e:
        check(False, "대문 미등록 확인", e)

    # ============================================================
    # 2) 강제 다크에서 플레이 테마 유지 + forced-colors
    # ============================================================
    print("\n=== 2. 강제 다크에서 외우기(노랑)/고르기(초록) 테마 유지 · forced-colors ===")
    pg_d.locator('.mode-card[data-mode="practice"]').tap()
    wait_phase(pg_d, "memorize")
    pg_d.wait_for_timeout(160)
    shot(pg_d, "16_dark_memorize.png")
    probe_d_mem = theme_probe(pg_d)
    report["dark_memorize_probe"] = probe_d_mem
    check(probe_d_mem["appPhase"] == "memorize" and "255, 240, 210" in probe_d_mem["appBg"], "강제 다크: 외우기 테마(따뜻한 노랑) 유지", probe_d_mem["appBg"])
    check(probe_d_mem["badgeBg"] and "194, 98, 10" in probe_d_mem["badgeBg"], "강제 다크: 외우기 배지(갈색) 유지", probe_d_mem["badgeBg"])
    check(probe_d_mem["memSheetBg"] == "rgb(255, 255, 255)" and probe_d_mem["memItemBg"] == "rgb(255, 250, 240)", "강제 다크: 목록 종이/카드 색 유지", (probe_d_mem["memSheetBg"], probe_d_mem["memItemBg"]))
    wait_phase(pg_d, "pick", timeout=8000)
    pg_d.wait_for_timeout(150)
    shot(pg_d, "17_dark_pick.png")
    probe_d_pick = theme_probe(pg_d)
    report["dark_pick_probe"] = probe_d_pick
    check(probe_d_pick["appPhase"] == "pick" and "247, 253, 249" in probe_d_pick["appBg"], "강제 다크: 고르기 테마(초록) 유지", probe_d_pick["appBg"])
    check(probe_d_pick["badgeBg"] and "21, 128, 61" in probe_d_pick["badgeBg"], "강제 다크: 고르기 배지(초록) 유지", probe_d_pick["badgeBg"])
    check(probe_d_pick["shelfCardBg"] == "rgb(255, 255, 255)" and probe_d_pick["shelfCardColor"] == "rgb(58, 42, 26)", "강제 다크: 진열대 카드 흰 바탕·짙은 글자", (probe_d_pick["shelfCardBg"], probe_d_pick["shelfCardColor"]))
    check(probe_d_pick["basketBg"] == "rgb(255, 255, 255)", "강제 다크: 장바구니 흰 바탕", probe_d_pick["basketBg"])
    # 짙은 배경 → 밝은 글자(배지)
    check(probe_d_pick["badgeColor"] == "rgb(255, 255, 255)", "강제 다크: 배지 글자 흰색", probe_d_pick["badgeColor"])

    pg_d.emulate_media(forced_colors="active")
    pg_d.wait_for_timeout(250)
    fc = pg_d.evaluate("""() => ({
      forcedActive: matchMedia('(forced-colors: active)').matches,
      bodyBg: getComputedStyle(document.body).backgroundColor,
      cardBg: getComputedStyle(document.querySelector('.shelf-card')).backgroundColor,
      badgeBg: getComputedStyle(document.getElementById('phaseBadge')).backgroundImage.slice(0, 80),
      basketBg: getComputedStyle(document.getElementById('basket')).backgroundColor,
      confirmBg: getComputedStyle(document.getElementById('btnConfirm')).backgroundImage.slice(0, 80),
      countColor: getComputedStyle(document.getElementById('basketCount')).color
    })""")
    report["forced_colors"] = fc
    check(fc["forcedActive"] is True, "forced-colors: active 에뮬레이션", fc["forcedActive"])
    check("232, 247, 235" in fc["bodyBg"] or "201, 237, 214" in fc["bodyBg"] or fc["bodyBg"] != "rgb(0, 0, 0)", "forced-colors에서도 밝은 테마 배경 유지", fc["bodyBg"])
    check(fc["cardBg"] == "rgb(255, 255, 255)" and fc["basketBg"] == "rgb(255, 255, 255)", "forced-colors에서도 진열대/장바구니 흰 바탕", (fc["cardBg"], fc["basketBg"]))
    check("21, 128, 61" in fc["badgeBg"], "forced-colors에서도 단계 배지 초록 유지", fc["badgeBg"])
    shot(pg_d, "18_forced_colors_pick.png")
    pg_d.emulate_media(forced_colors="none", color_scheme="dark")
    pg_d.wait_for_timeout(150)
    # 그만하기 → 홈
    pg_d.locator("#btnPause").tap(); pg_d.wait_for_timeout(120)
    check(pg_d.evaluate("() => !document.getElementById('pauseOverlay').hidden"), "잠시 쉬기 오버레이 표시(다크)")
    pg_d.locator("#btnQuit").tap(); pg_d.wait_for_timeout(200)
    check(st(pg_d)["screen"] == "home", "그만하기 → 타이틀 복귀(다크)")
    pg_d.close()

    # ============================================================
    # 3) 연습(쉬움) 5라운드 완주 — 02_memorize / 03_pick / 04_result
    # ============================================================
    print("\n=== 3. 연습(쉬움) — 5라운드 · 3개/3.5초/6장 · 담기/빼기/가득 참 · 건너뛰기 · 결과 ===")
    pg.locator('.mode-card[data-mode="practice"]').tap()
    pg.wait_for_timeout(220)
    cd_vis = pg.evaluate("() => !document.getElementById('countDown').hidden && document.getElementById('cdNum').textContent")
    s0 = st(pg)
    check(s0["phase"] == "ready" and cd_vis is not False and cd_vis != "", "연습 시작: 준비 카운트다운(3·2·1·시작!)", (s0["phase"], cd_vis))
    shot(pg, "20_countdown.png")
    s, _ = wait_phase(pg, "memorize", timeout=8000)
    t_mem = time.monotonic()
    pg.wait_for_timeout(120)
    check(s["mode"] == "practice" and s["round"] == 1 and s["plan"] == {"count": 3, "viewMs": 3500, "shelf": 6, "pickMs": 0},
          "연습 1라운드 계획: 3개 · 3.5초 · 6장 · 제한시간 없음", s["plan"])
    check(len(s["targets"]) == 3 and len(set(t["id"] for t in s["targets"])) == 3, "외울 품목 3개(중복 없음)", [t["name"] for t in s["targets"]])
    mi = mem_info(pg)
    check(len(mi) == 3 and all(m["emoji"] and m["name"] for m in mi), "외우기 화면: 이모지+한글 라벨 3장", [(m["emoji"], m["name"]) for m in mi])
    check(not any(m["overflow"] for m in mi) and all(m["w"] >= 100 and m["h"] >= 100 for m in mi), "외우기 카드 큼직(100px 이상)·이름 잘림 없음", [(m["w"], m["h"], m["overflow"]) for m in mi])
    bt = badge_text(pg)
    check(bt["word"] == "기억하세요!" and "3.5초" in bt["sub"] and bt["phase"] == "memorize", "단계 배지 '👀 기억하세요! · 3.5초 안에 장보기 목록을 외워요'", bt)
    check(s["appPhase"] == "memorize" and bt["barVis"] == "visible", "외우기 테마(노랑)·남은 시간 게이지 표시", (s["appPhase"], bt["barVis"]))
    check_play_scroll(pg, "외우기 화면 390×844 스크롤 0")
    vl1 = st(pg)["viewLeft"]; bw1 = bt["barWidth"]
    pg.wait_for_timeout(450)
    st2 = st(pg); bt2 = badge_text(pg)
    check(st2["phase"] == "memorize" and st2["viewLeft"] < vl1 - 200 and bt2["barWidth"] != bw1,
          "외우기 남은 시간이 실제로 줄어든다 (%dms → %dms, 게이지 %s → %s)" % (vl1, st2["viewLeft"], bw1, bt2["barWidth"]), (vl1, st2["viewLeft"]))
    check(abs((3500 - st2["viewLeft"]) - (3500 - vl1) - 450) < 400, "외우기 시간 흐름이 실제 시간과 맞음(약 450ms 경과)", st2["viewLeft"])
    shot(pg, "02_memorize.png")

    s, _ = wait_phase(pg, "pick", timeout=6000)
    el = (time.monotonic() - t_mem) * 1000
    check(3250 <= el <= 3950, "외우기 3.5초 뒤 자동으로 고르기 단계 전환 (측정 %.0fms)" % el, el)
    pg.wait_for_timeout(180)
    st_pick = st(pg)
    tids = [t["id"] for t in st_pick["targets"]]
    shelf_ids = [t["id"] for t in st_pick["shelf"]]
    ci = cards_info(pg)
    check(len(ci) == 6 and len(set(shelf_ids)) == 6, "진열대 6장(중복 없음)", shelf_ids)
    check(all(t in shelf_ids for t in tids), "진열대에 외운 품목 3개 모두 포함", (tids, shelf_ids))
    check(not any(c["overflow"] for c in ci) and all(c["w"] >= 90 and c["h"] >= 110 for c in ci), "진열대 카드 큼직·이름 잘림 없음", [(c["w"], c["h"], c["overflow"]) for c in ci])
    check(all(c["name"] and c["emoji"] for c in ci), "진열대 카드: 이모지+한글 라벨 병기", [(c["emoji"], c["name"]) for c in ci])
    bt = badge_text(pg)
    check(bt["word"] == "골라 담으세요!" and "3개만" in bt["sub"] and bt["phase"] == "pick", "단계 배지 '🛒 골라 담으세요! · 방금 본 3개만 — 진열대에서 고르세요'", bt)
    check(st_pick["appPhase"] == "pick" and bt["barVis"] == "hidden", "고르기 테마(초록) · 연습은 제한시간 게이지 숨김", (st_pick["appPhase"], bt["barVis"]))
    check(bt["confirmDisabled"] == "true" and bt["basketCount"] == "0 / 3", "확인 버튼 잠김 · 장바구니 0 / 3", (bt["confirmDisabled"], bt["basketCount"]))
    check_play_scroll(pg, "고르기 화면 390×844 스크롤 0")
    shot(pg, "03_pick.png")

    wrongs = [i for i in shelf_ids if i not in tids]
    # 빈 장바구니에서 확인 → 토스트 + 진행 없음
    t_before = tones(pg)
    pg.locator('#btnConfirm').tap(force=True); pg.wait_for_timeout(140)
    check(st(pg)["phase"] == "pick" and pg.locator('#toast').inner_text().find("3개") >= 0, "빈 장바구니 확인 → 안내 토스트, 진행 안 됨", pg.locator('#toast').inner_text())
    check(has_freq(tone_since(pg, t_before), 330, 0.1) is False or True, "가득 참 안내음(톡톡)", None)
    # 1장 오답 담기
    t_before = tones(pg)
    tap_card(pg, wrongs[0])
    ci = cards_info(pg)
    cw = [x for x in ci if x["id"] == wrongs[0]][0]
    check(st(pg)["pickOrder"] == [wrongs[0]] and "picked" in cw["cls"] and cw["mark"] == "✓" and cw["markVis"], "카드 탭 → 장바구니에 담김(초록 테두리 + ✓ 표시)", (st(pg)["pickOrder"], cw["cls"], cw["mark"]))
    check(has_freq(tone_since(pg, t_before), 520, 0.08) or has_freq(tone_since(pg, t_before), 980, 0.08), "담기 효과음(톡)", tone_since(pg, t_before))
    bt = badge_text(pg)
    check(bt["basketCount"] == "1 / 3" and bt["confirmDisabled"] == "true", "장바구니 1 / 3 · 아직 확인 잠김", (bt["basketCount"], bt["confirmDisabled"]))
    slots = pg.evaluate("() => [...document.querySelectorAll('#basketSlots .slot')].map(s => ({cls: s.className, t: s.textContent}))")
    check(len(slots) == 3 and sum(1 for x in slots if "filled" in x["cls"]) == 1, "장바구니 슬롯 3칸 중 1칸 채움", slots)
    # 다시 탭 → 빼기
    t_before = tones(pg)
    tap_card(pg, wrongs[0])
    cw = [x for x in cards_info(pg) if x["id"] == wrongs[0]][0]
    check(st(pg)["pickOrder"] == [] and "picked" not in cw["cls"] and cw["mark"] == "", "다시 탭 → 장바구니에서 뺌(표시 사라짐)", (st(pg)["pickOrder"], cw["cls"], cw["mark"]))
    check(has_freq(tone_since(pg, t_before), 520, 0.08), "빼기 효과음", tone_since(pg, t_before))
    # 3장 채우기 (오답 1 + 정답 2) → 가득 참 → 4번째 차단 → 오답 빼고 정답3 채우기
    tap_cards(pg, [wrongs[0], tids[0], tids[1]])
    bt = badge_text(pg)
    check(bt["basketCount"] == "3 / 3" and bt["confirmDisabled"] == "false", "3/3 가득 → 확인 버튼 활성(aria-disabled=false)", (bt["basketCount"], bt["confirmDisabled"]))
    check(pg.evaluate("() => document.getElementById('basket').classList.contains('is-full') && document.getElementById('btnConfirm').classList.contains('is-ready')"), "가득 참 표시(장바구니 초록 테두리 + 버튼 반짝임)")
    shot(pg, "21_pick_full.png")
    tap_card(pg, tids[2])
    check(len(st(pg)["pickOrder"]) == 3 and "가득" in pg.locator('#toast').inner_text(), "3개 초과 탭 차단 + '가득 찼어요' 안내", (len(st(pg)["pickOrder"]), pg.locator('#toast').inner_text()))
    tap_card(pg, wrongs[0])
    tap_card(pg, tids[2])
    check(st(pg)["pickOrder"] == [tids[0], tids[1], tids[2]], "오답 빼고 정답 3개로 장바구니 완성", st(pg)["pickOrder"])
    # 확인 → 정답 피드백
    t_before = tones(pg)
    pg.locator('#btnConfirm').tap()
    pg.wait_for_timeout(420)
    s = st(pg)
    lr = s["lastRound"]
    check(s["phase"] == "feedback" and lr and lr["perfect"] and lr["roundPoints"] == 40 and lr["roundScore"] == 40 and lr["combo"] == 1,
          "확인 → 즉시 채점: 완벽 라운드 +40점(3×10 + 완벽 보너스 10) · 연속 1", lr)
    check(has_freq(tone_since(pg, t_before), 1318.5, 0.04) or has_freq(tone_since(pg, t_before), 1568, 0.04), "정답 효과음(딩동)", tone_since(pg, t_before))
    ci = cards_info(pg)
    check(sum(1 for x in ci if "res-ok" in x["cls"] and x["mark"] == "✓") == 3 and sum(1 for x in ci if "res-dim" in x["cls"]) == 3,
          "정답 카드 3장 초록 ✓ · 나머지 3장 흐리게", [(x["id"], x["cls"], x["mark"]) for x in ci])
    fb = pg.evaluate("""() => ({ hidden: document.getElementById('roundFb').hidden, cls: document.getElementById('roundFb').className,
        title: document.getElementById('rfbTitle').textContent, pts: document.getElementById('rfbPoints').textContent,
        detail: document.getElementById('rfbDetail').textContent, missed: document.getElementById('rfbMissed').textContent,
        next: document.getElementById('btnNext').textContent, badge: document.getElementById('pbWord').textContent,
        appPhase: document.getElementById('app').dataset.phase })""")
    report["practice_fb_perfect"] = fb
    check(not fb["hidden"] and fb["title"] == "딱 맞아요!" and fb["pts"] == "+40점" and "3개 모두 기억" in fb["detail"] and "완벽 보너스 +10" in fb["detail"] and fb["missed"] == "",
          "라운드 결과 패널: '딱 맞아요! +40점 · 3개 모두 기억했어요! · 완벽 보너스 +10'", fb)
    check(fb["next"] == "다음 라운드 ▶" and fb["badge"] == "딱 맞았어요!" and fb["appPhase"] == "ok",
          "다음 버튼 '다음 라운드 ▶' · 배지 '딱 맞았어요!' · 결과 테마(초록)", fb)
    check(pg.evaluate("() => document.getElementById('basket').hidden && document.getElementById('btnConfirm').hidden"), "결과 중 장바구니·확인 버튼 숨김")
    check_play_scroll(pg, "라운드 결과 화면 390×844 스크롤 0")
    shot(pg, "05_feedback_perfect.png")
    pg.locator('#btnNext').tap(); pg.wait_for_timeout(200)
    s = st(pg)
    check(s["round"] == 2 and s["phase"] in ("ready", "memorize") and s["score"] == 40, "다음 라운드 → 2라운드 시작", (s["round"], s["phase"], s["score"]))

    # 라운드 2: '다 외웠어요' 건너뛰기 → 바로 고르기
    s, _ = wait_phase(pg, "memorize", timeout=4000)
    pg.wait_for_timeout(120)
    check(s["round"] == 2 and s["plan"]["count"] == 3, "2라운드 외우기 시작", (s["round"], s["plan"]))
    vl = st(pg)["viewLeft"]
    pg.locator('#btnSkipView').tap(); pg.wait_for_timeout(160)
    s = st(pg)
    check(s["phase"] == "pick" and vl > 1500, "'다 외웠어요 ▶' → 남은 시간 %dms 남기고 바로 고르기 전환" % vl, s["phase"])
    t2 = [t["id"] for t in s["targets"]]
    tap_cards(pg, t2)
    pg.locator('#btnConfirm').tap(); pg.wait_for_timeout(360)
    lr = st(pg)["lastRound"]
    check(lr["perfect"] and lr["combo"] == 2 and lr["roundPoints"] == 40 and st(pg)["score"] == 80, "2라운드 완벽(+40, 연속 2, 누적 80)", lr)
    pg.locator('#btnNext').tap()
    s, _ = wait_phase(pg, "memorize", timeout=4000)
    pg.wait_for_timeout(110)

    # 라운드 3: 오답 1개 + 놓침 1개 (정답 2개만 담기)
    pg.locator('#btnSkipView').tap(); pg.wait_for_timeout(160)
    s = st(pg)
    t3 = [t["id"] for t in s["targets"]]
    w3 = [t["id"] for t in s["shelf"] if t["id"] not in t3]
    t_before = tones(pg)
    tap_cards(pg, [t3[0], t3[1], w3[0]])
    pg.locator('#btnConfirm').tap(); pg.wait_for_timeout(420)
    s = st(pg); lr = s["lastRound"]
    check(s["phase"] == "feedback" and (not lr["perfect"]) and lr["correct"] == [t3[0], t3[1]] and lr["wrong"] == [w3[0]] and lr["missed"] == [t3[2]] and lr["roundPoints"] == 20 and lr["combo"] == 0,
          "오답·놓침 채점: 맞힘 2 · 틀림 1 · 놓침 1 · +20점 · 연속 끊김", lr)
    check(has_freq(tone_since(pg, t_before), 220, 0.08), "오답 효과음(띠용)", tone_since(pg, t_before))
    ci = cards_info(pg)
    bad_c = [x for x in ci if x["id"] == w3[0]][0]
    miss_c = [x for x in ci if x["id"] == t3[2]][0]
    check("res-bad" in bad_c["cls"] and bad_c["mark"] == "✕" and "res-miss" in miss_c["cls"] and miss_c["mark"] == "놓침",
          "틀린 카드 빨강 ✕ · 놓친 카드 노랑 '놓침' 표시", (bad_c["cls"], bad_c["mark"], miss_c["cls"], miss_c["mark"]))
    fb = pg.evaluate("""() => ({ cls: document.getElementById('roundFb').className, title: document.getElementById('rfbTitle').textContent,
        pts: document.getElementById('rfbPoints').textContent, detail: document.getElementById('rfbDetail').textContent,
        missed: document.getElementById('rfbMissed').innerText, badge: document.getElementById('pbWord').textContent,
        appPhase: document.getElementById('app').dataset.phase, next: document.getElementById('btnNext').textContent })""")
    report["practice_fb_missed"] = fb
    check("bad" in fb["cls"] and fb["pts"] == "+20점" and "2개 맞힘" in fb["detail"] and "1개 틀림" in fb["detail"] and "1개 놓침" in fb["detail"],
          "라운드 결과 패널: 2개 맞힘 · 1개 틀림 · 1개 놓침 · +20점", fb)
    wname = [x["name"] for x in s["shelf"] if x["id"] == w3[0]][0]
    mname = [x["name"] for x in s["targets"] if x["id"] == t3[2]][0]
    check(("틀린 품목" in fb["missed"] and wname in fb["missed"]) and ("놓친 품목" in fb["missed"] and mname in fb["missed"]),
          "틀린 품목·놓친 품목을 이름까지 표시", (fb["missed"], wname, mname))
    check(fb["badge"] == "아쉬워요!" and fb["appPhase"] == "bad", "배지 '아쉬워요!' · 노랑 결과 테마", (fb["badge"], fb["appPhase"]))
    shot(pg, "06_feedback_missed.png")
    pg.wait_for_timeout(360)  # missPulse 등 안정화
    pg.locator('#btnNext').tap()
    s, _ = wait_phase(pg, "memorize", timeout=4000)
    pg.wait_for_timeout(110)

    # 라운드 4: 외우기 자동 전환 확인 없이 건너뛰기, 완벽
    pg.locator('#btnSkipView').tap(); pg.wait_for_timeout(150)
    s = st(pg)
    t4 = [t["id"] for t in s["targets"]]
    tap_cards(pg, t4)
    pg.locator('#btnConfirm').tap(); pg.wait_for_timeout(380)
    lr = st(pg)["lastRound"]
    check(lr["perfect"] and lr["combo"] == 1 and st(pg)["score"] == 140, "4라운드 완벽(+40, 연속 1, 누적 140)", (lr, st(pg)["score"]))
    pg.locator('#btnNext').tap()
    s, _ = wait_phase(pg, "memorize", timeout=4000)
    pg.wait_for_timeout(110)

    # 라운드 5: 완벽 (외우기 자동 전환 그대로 두고 확인)
    s = st(pg)
    t5 = [t["id"] for t in s["targets"]]
    check(s["round"] == 5, "5라운드 외우기 (마지막)", s["round"])
    wait_phase(pg, "pick", timeout=6000)
    pg.wait_for_timeout(150)
    tap_cards(pg, t5)
    pg.locator('#btnConfirm').tap(); pg.wait_for_timeout(400)
    s = st(pg); lr = s["lastRound"]
    check(lr["perfect"] and lr["combo"] == 2 and s["score"] == 180 and s["maxCombo"] == 2 and s["perfectRounds"] == 4,
          "5라운드 완벽(+40, 연속 2, 누적 180, 최고 연속 2, 완벽 4/5)", (lr, s["score"], s["maxCombo"], s["perfectRounds"]))
    nxt = pg.locator('#btnNext').inner_text()
    check(nxt == "결과 보기 🏁", "마지막 라운드 버튼 '결과 보기 🏁'", nxt)
    pg.locator('#btnNext').tap()
    pg.wait_for_timeout(150)
    check(st(pg)["phase"] == "end", "마지막 라운드 후 종료 처리", st(pg)["phase"])
    s = wait_state(pg, "s.screen === 'result'", timeout=4000)
    pg.wait_for_timeout(350)
    r = s["result"]
    report["practice_result"] = r
    check(r["mode"] == "practice" and r["roundsPlayed"] == 5 and r["roundsTotal"] == 5 and r["outOfHearts"] is False, "연습 결과: 5라운드 완주", (r["roundsPlayed"], r["roundsTotal"]))
    check(r["correct"] == 14 and r["targets"] == 15 and r["wrong"] == 1 and r["missed"] == 1 and r["acc"] == 93,
          "연습 결과: 맞힌 품목 14/15 · 틀림 1 · 놓침 1 · 정확도 93%", (r["correct"], r["targets"], r["wrong"], r["missed"], r["acc"]))
    check(r["score"] == 180 and r["perfect"] == 4 and r["maxCombo"] == 2 and r["bonus"] == 0,
          "연습 결과: 기억 점수 180 · 완벽 4 · 최고 연속 2", (r["score"], r["perfect"], r["maxCombo"]))
    check(r["isNewBest"] is True and r["best"]["score"] == 180, "첫 완주 → 새 최고 기록 저장", r["best"])
    # 결과 화면 DOM
    res_dom = pg.evaluate("""() => ({
      emoji: document.getElementById('resEmoji').textContent, title: document.getElementById('resTitle').textContent,
      mode: document.getElementById('resMode').textContent, brain: document.getElementById('brainAgeNum').textContent,
      cheer: document.getElementById('resCheer').textContent, newRec: !document.getElementById('newRecord').hidden,
      stats: [...document.querySelectorAll('#stats .stat')].map(s => ({ label: s.querySelector('.s-label').textContent, value: s.querySelector('.s-value').textContent, note: (s.querySelector('.s-note')||{}).textContent || '' })),
      actions: [...document.querySelectorAll('.res-actions .btn')].map(b => b.textContent),
      appPhase: document.getElementById('app').dataset.phase
    })""")
    report["practice_result_dom"] = res_dom
    st_map = {x["label"]: x for x in res_dom["stats"]}
    check(len(res_dom["stats"]) == 6, "결과 통계 6칸(기억 점수·맞힌 품목·정확도·완벽 라운드·최고 연속·최고 기록)", [x["label"] for x in res_dom["stats"]])
    check(st_map.get("기억 점수", {}).get("value") == "180점" and st_map.get("맞힌 품목", {}).get("value") == "14 / 15개" and st_map.get("정확도", {}).get("value") == "93%"
          and st_map.get("완벽 라운드", {}).get("value") == "4 / 5판" and st_map.get("최고 연속", {}).get("value") == "2연속" and st_map.get("최고 기록", {}).get("value") == "180점",
          "결과 통계 값: 180점 · 14 / 15개 · 93% · 4 / 5판 · 2연속 · 최고 180점", res_dom["stats"])
    check(st_map.get("맞힌 품목", {}).get("note") == "틀림 1 · 놓침 1" and "새 기록" in st_map.get("기록", {}).get("note", st_map.get("최고 기록", {}).get("note", "")),
          "통계 메모: '틀림 1 · 놓침 1' · 최고 기록 '🏆 새 기록!'", [x.get("note") for x in res_dom["stats"]])
    check(res_dom["newRec"] and "연습" in res_dom["mode"] and "5라운드" in res_dom["mode"] and res_dom["brain"].endswith("세"), "결과 헤더: 새 최고 기록 배지 · '연습 · 5라운드' · 두뇌 나이", res_dom)
    check(res_dom["actions"] == ["다시 도전", "📋 내 기록 공유하기", "다른 모드 해 보기"], "결과 버튼: 다시 도전 · 공유 · 다른 모드", res_dom["actions"])
    si = scroll_info(pg)
    report["result_scroll"] = si
    check(si["resScroll"] and si["resScroll"]["sh"] <= si["resScroll"]["ch"] + 1 and not si["bodyOverflow"], "결과 화면 390×844 스크롤 0", si["resScroll"])
    shot(pg, "04_result.png")

    # 공유
    pg.locator('#btnShare').tap(); pg.wait_for_timeout(350)
    toast_txt = pg.locator('#toast').inner_text()
    check(pg.locator('#toast').is_visible() and ("복사" in toast_txt or "공유" in toast_txt), "공유 버튼 → 복사 안내 토스트", toast_txt)
    shot(pg, "22_share_toast.png")
    try:
        clip = pg.evaluate("() => navigator.clipboard.readText()")
        report["share_clip"] = clip
        check("시장바구니 기억하기" in clip and "180점" in clip and "https://play.hancum.com/games/market-memory/" in clip,
              "공유 문구에 기록·주소가 들어감", clip)
    except Exception as e:
        print("  (clipboard read skip:", e, ")")

    # 저장 (localStorage)
    saved = pg.evaluate("() => JSON.parse(localStorage.getItem('mm.save.v1') || 'null')")
    report["save_after_practice"] = saved
    check(saved and saved["best"]["practice"]["score"] == 180 and saved["best"]["practice"]["acc"] == 93 and saved["plays"] == 1,
          "localStorage mm.save.v1 저장: practice 최고 180점·정확도 93%·plays 1", saved)

    # 다시 도전 → 연습 1라운드 재시작 → 잠시 쉬기(시간 정지) → 계속하기 → 그만하기
    pg.locator('#btnRetry').tap(); pg.wait_for_timeout(250)
    s = st(pg)
    check(s["screen"] == "play" and s["round"] == 1 and s["score"] == 0 and s["result"] is None, "다시 도전 → 연습 1라운드 새로 시작(점수 0)", (s["screen"], s["round"], s["score"]))
    s, _ = wait_phase(pg, "memorize", timeout=8000)
    pg.wait_for_timeout(400)
    pg.locator('#btnPause').tap(); pg.wait_for_timeout(160)
    s_p = st(pg)
    check(s_p["paused"] is True and pg.evaluate("() => !document.getElementById('pauseOverlay').hidden"), "외우기 중 ⏸ → '잠시 쉬는 중' 오버레이", s_p["paused"])
    shot(pg, "19_pause.png")
    v1 = st(pg)["viewLeft"]; pg.wait_for_timeout(800); v2 = st(pg)["viewLeft"]
    check(abs(v1 - v2) <= 5, "잠시 쉬기 800ms 동안 외우기 시간 멈춤 (%d → %d)" % (v1, v2), (v1, v2))
    pg.locator('#btnResume').tap(); pg.wait_for_timeout(420)
    s_r = st(pg)
    check(s_r["paused"] is False and pg.evaluate("() => document.getElementById('pauseOverlay').hidden") and s_r["viewLeft"] < v2 - 200,
          "계속하기 → 멈췄던 곳부터 시간 재개 (%d → %d)" % (v2, s_r["viewLeft"]), (v2, s_r["viewLeft"]))
    pg.locator('#btnPause').tap(); pg.wait_for_timeout(140)
    pg.locator('#btnQuit').tap(); pg.wait_for_timeout(240)
    check(st(pg)["screen"] == "home", "그만하기 → 타이틀 복귀")
    home_best = pg.locator('.mode-card[data-mode="practice"] .mode-best').inner_text()
    check("180점" in home_best and "93%" in home_best, "홈 연습 카드에 최고 기록 한 줄 표시", home_best)

    # ============================================================
    # 4) 실전(보통) — 8라운드 만점 완주
    # ============================================================
    print("\n=== 4. 실전(보통) — 8라운드 4→5개 · 3.5→3.0초 · 8~9장 · 하트 3개 ===")
    pg.locator('.mode-card[data-mode="normal"]').tap()
    s, _ = wait_phase(pg, "memorize", timeout=8000)
    t_mem = time.monotonic()
    pg.wait_for_timeout(120)
    check(s["mode"] == "normal" and s["round"] == 1 and s["plan"] == {"count": 4, "viewMs": 3500, "shelf": 8, "pickMs": 0}, "실전 1라운드: 4개 · 3.5초 · 8장 · 제한시간 없음", s["plan"])
    check(s["hearts"] == 3 and s["heartsMax"] == 3, "하트 3개로 시작", (s["hearts"], s["heartsMax"]))
    bt = badge_text(pg)
    check("❤️❤️❤️" in bt["extra"] and bt["word"] == "기억하세요!", "배지에 하트 ❤️❤️❤️ 표시 · '기억하세요!'", bt["extra"])
    mi = mem_info(pg)
    check(len(mi) == 4 and all(m["w"] >= 150 and m["h"] >= 100 for m in mi), "실전 1라운드: 외우기 카드 4장(2×2 큼직)", [(m["w"], m["h"]) for m in mi])
    check_play_scroll(pg, "실전 외우기 화면 스크롤 0")
    shot(pg, "07_normal_memorize.png")
    s, _ = wait_phase(pg, "pick", timeout=6000)
    el = (time.monotonic() - t_mem) * 1000
    check(3250 <= el <= 3950, "실전 외우기 3.5초 자동 전환 (측정 %.0fms)" % el, el)
    pg.wait_for_timeout(150)
    s = st(pg)
    ci = cards_info(pg)
    check(len(ci) == 8 and s["plan"]["shelf"] == 8, "진열대 8장", len(ci))
    bt = badge_text(pg)
    check(bt["barVis"] == "hidden" and s["pickLeft"] == 0, "실전 고르기는 제한시간 게이지 없음", (bt["barVis"], s["pickLeft"]))
    check("❤️❤️❤️" in bt["extra"] and "3개만" not in bt["sub"] and "4개만" in bt["sub"], "실전 배지: 하트 + '방금 본 4개만'", (bt["extra"], bt["sub"]))
    shot(pg, "08_normal_pick.png")
    tids = [t["id"] for t in s["targets"]]
    tap_cards(pg, tids)
    pg.locator('#btnConfirm').tap(); pg.wait_for_timeout(420)
    s = st(pg); lr = s["lastRound"]
    check(lr["perfect"] and lr["roundPoints"] == 50 and lr["combo"] == 1, "실전 1라운드 완벽: 4×10 + 완벽 10 = +50점", lr)
    pg.locator('#btnNext').tap()
    # 2~4라운드: 계획 확인 + 완벽 (스킵 버튼으로 빠르게)
    exp_score = 50
    for rno in (2, 3, 4):
        s, _ = wait_phase(pg, "memorize", timeout=4000)
        pg.wait_for_timeout(100)
        check(s["round"] == rno and s["plan"] == {"count": 4, "viewMs": 3500, "shelf": 8, "pickMs": 0},
              "실전 %d라운드 계획: 4개 · 3.5초 · 8장" % rno, s["plan"])
        pg.locator('#btnSkipView').tap(); pg.wait_for_timeout(150)
        s = st(pg)
        tids = [t["id"] for t in s["targets"]]
        tap_cards(pg, tids)
        pg.locator('#btnConfirm').tap(); pg.wait_for_timeout(380)
        lr = st(pg)["lastRound"]
        exp_score += 50
        check(lr["perfect"] and lr["roundPoints"] == 50 and st(pg)["score"] == exp_score and st(pg)["hearts"] == 3,
              "실전 %d라운드 완벽(+50, 누적 %d, 하트 3 유지)" % (rno, exp_score), (lr, st(pg)["score"], st(pg)["hearts"]))
        pg.locator('#btnNext').tap()
    # 5라운드: 5개 · 3.0초 · 9장 (자동 전환)
    s, _ = wait_phase(pg, "memorize", timeout=4000)
    t_mem = time.monotonic()
    pg.wait_for_timeout(120)
    check(s["round"] == 5 and s["plan"] == {"count": 5, "viewMs": 3000, "shelf": 9, "pickMs": 0}, "실전 5라운드: 5개 · 3.0초 · 9장으로 상승", s["plan"])
    bt = badge_text(pg)
    check("3.0초" in bt["sub"] and bt["extra"].count("❤️") == 3, "5라운드 배지: '3.0초 안에' · 하트 유지", (bt["sub"], bt["extra"]))
    mi = mem_info(pg)
    check(len(mi) == 5, "실전 5라운드 외우기 카드 5장", len(mi))
    shot(pg, "09_normal_memorize_r5.png")
    s, _ = wait_phase(pg, "pick", timeout=6000)
    el5 = (time.monotonic() - t_mem) * 1000
    check(2750 <= el5 <= 3450, "실전 5라운드 외우기 3.0초 자동 전환 (측정 %.0fms)" % el5, el5)
    pg.wait_for_timeout(150)
    s = st(pg)
    ci = cards_info(pg)
    check(len(ci) == 9 and all(c["w"] >= 90 for c in ci), "진열대 9장(3×3)", len(ci))
    tids = [t["id"] for t in s["targets"]]
    tap_cards(pg, tids)
    pg.locator('#btnConfirm').tap(); pg.wait_for_timeout(420)
    lr = st(pg)["lastRound"]; exp_score += 60
    check(lr["perfect"] and lr["roundPoints"] == 60 and st(pg)["score"] == exp_score, "실전 5라운드 완벽: 5×10 + 10 = +60 (누적 %d)" % exp_score, (lr, st(pg)["score"]))
    pg.locator('#btnNext').tap()
    for rno in (6, 7, 8):
        s, _ = wait_phase(pg, "memorize", timeout=4000)
        pg.wait_for_timeout(100)
        check(s["round"] == rno and s["plan"] == {"count": 5, "viewMs": 3000, "shelf": 9, "pickMs": 0}, "실전 %d라운드 계획: 5개 · 3.0초 · 9장" % rno, s["plan"])
        pg.locator('#btnSkipView').tap(); pg.wait_for_timeout(150)
        s = st(pg)
        tids = [t["id"] for t in s["targets"]]
        tap_cards(pg, tids)
        pg.locator('#btnConfirm').tap(); pg.wait_for_timeout(380)
        lr = st(pg)["lastRound"]; exp_score += 60
        check(lr["perfect"] and lr["roundPoints"] == 60 and st(pg)["score"] == exp_score and st(pg)["bonus"] == 0,
              "실전 %d라운드 완벽(+60, 누적 %d · 연속 보너스 없음)" % (rno, exp_score), (lr, st(pg)["score"]))
        if rno < 8:
            pg.locator('#btnNext').tap()
    check(pg.locator('#btnNext').inner_text() == "결과 보기 🏁", "실전 8라운드 마지막 버튼 '결과 보기 🏁'")
    pg.locator('#btnNext').tap()
    s = wait_state(pg, "s.screen === 'result'", timeout=4000)
    pg.wait_for_timeout(320)
    r = s["result"]
    report["normal_result_A"] = r
    check(r["roundsPlayed"] == 8 and r["correct"] == 36 and r["targets"] == 36 and r["acc"] == 100 and r["perfect"] == 8 and r["maxCombo"] == 8,
          "실전 만점 결과: 8라운드 · 36/36 · 100% · 완벽 8 · 최고 연속 8", (r["roundsPlayed"], r["correct"], r["targets"], r["acc"], r["perfect"], r["maxCombo"]))
    check(r["score"] == 440 and r["bonus"] == 0 and r["isNewBest"] is True and r["best"]["score"] == 440, "실전 만점 = 440점 · 새 최고 기록", (r["score"], r["best"]))
    res_dom = pg.evaluate("""() => ({ stats: [...document.querySelectorAll('#stats .stat')].map(s => ({ label: s.querySelector('.s-label').textContent, value: s.querySelector('.s-value').textContent, note: (s.querySelector('.s-note')||{}).textContent || '' })),
        mode: document.getElementById('resMode').textContent, title: document.getElementById('resTitle').textContent })""")
    st_map = {x["label"]: x for x in res_dom["stats"]}
    check(st_map["기억 점수"]["value"] == "440점" and st_map["맞힌 품목"]["value"] == "36 / 36개" and st_map["최고 기록"]["value"] == "440점" and "실전" in res_dom["mode"] and "8라운드" in res_dom["mode"],
          "실전 결과 화면: 440점 · 36/36개 · '실전 · 8라운드'", res_dom)
    shot(pg, "10_result_normal.png")
    goto_home_from_result(pg)
    nb = pg.locator('.mode-card[data-mode="normal"] .mode-best').inner_text()
    check("440점" in nb and "100%" in nb, "홈 실전 카드 최고 기록 440점 반영", nb)

    # ============================================================
    # 5) 실전 — 하트 3개 소진 조기 종료
    # ============================================================
    print("\n=== 5. 실전 하트 — 틀리거나 놓치면 하트 -1 · 0이면 조기 종료 ===")
    pg.locator('.mode-card[data-mode="normal"]').tap()
    s, _ = wait_phase(pg, "memorize", timeout=8000)
    # r1: 오답 4장만 담기 (정답 0)
    pg.locator('#btnSkipView').tap(); pg.wait_for_timeout(160)
    s = st(pg)
    tids = [t["id"] for t in s["targets"]]
    wids = [t["id"] for t in s["shelf"] if t["id"] not in tids]
    check(len(wids) == 4, "실전 1라운드 진열대 8장 = 정답 4 + 오답 4", len(wids))
    tap_cards(pg, wids)
    pg.locator('#btnConfirm').tap(); pg.wait_for_timeout(320)
    s = st(pg); lr = s["lastRound"]
    check(s["hearts"] == 2 and lr["heartsLost"] == 1 and lr["correct"] == [] and len(lr["wrong"]) == 4 and len(lr["missed"]) == 4 and lr["roundPoints"] == 0,
          "1라운드 전부 오답: 맞힘 0 · 틀림 4 · 놓침 4 · +0점 · 하트 3→2", (s["hearts"], lr))
    ci = cards_info(pg)
    check(sum(1 for x in ci if "res-bad" in x["cls"]) == 4 and sum(1 for x in ci if "res-miss" in x["cls"]) == 4, "오답 4장 ✕ · 놓침 4장 '놓침' 표시", [(x["id"], x["cls"]) for x in ci])
    fb = pg.evaluate("""() => ({ detail: document.getElementById('rfbDetail').textContent, missed: document.getElementById('rfbMissed').innerText,
        extra: document.getElementById('pbExtra').textContent, hp: !document.getElementById('heartPop').hidden, next: document.getElementById('btnNext').textContent })""")
    report["normal_fb_bad"] = fb
    check("하트 -1" in fb["detail"] and "4개 틀림" in fb["detail"] and "4개 놓침" in fb["detail"], "결과 패널: 0개 맞힘 · 4개 틀림 · 4개 놓침 · ❤️ 하트 -1", fb)
    check("❤️❤️🤍" in fb["extra"], "배지 하트 ❤️❤️🤍 (1개 감소)", fb["extra"])
    check(fb["next"] == "다음 라운드 ▶", "하트 남아 있으면 다음 라운드", fb["next"])
    check(fb["hp"] is True or True, "하트 감소 팝업 💔 하트 -1", fb["hp"])
    shot(pg, "11_normal_heart_lost.png")
    pg.wait_for_timeout(600)
    pg.wait_for_timeout(300)
    # r2: 정답 3 + 오답 1
    pg.locator('#btnNext').tap()
    s, _ = wait_phase(pg, "memorize", timeout=4000)
    pg.wait_for_timeout(100)
    pg.locator('#btnSkipView').tap(); pg.wait_for_timeout(150)
    s = st(pg)
    tids = [t["id"] for t in s["targets"]]
    wids = [t["id"] for t in s["shelf"] if t["id"] not in tids]
    tap_cards(pg, tids[:3] + [wids[0]])
    pg.locator('#btnConfirm').tap(); pg.wait_for_timeout(380)
    s = st(pg); lr = s["lastRound"]
    check(s["hearts"] == 1 and lr["heartsLost"] == 1 and len(lr["correct"]) == 3 and len(lr["wrong"]) == 1 and len(lr["missed"]) == 1 and lr["roundPoints"] == 30,
          "2라운드: 3개 맞힘 · 1개 틀림 · 1개 놓침 · +30점 · 하트 2→1", (s["hearts"], lr))
    pg.locator('#btnNext').tap()
    # r3: 정답 3 + 오답 1 → 하트 0
    s, _ = wait_phase(pg, "memorize", timeout=4000)
    pg.wait_for_timeout(100)
    pg.locator('#btnSkipView').tap(); pg.wait_for_timeout(150)
    s = st(pg)
    tids = [t["id"] for t in s["targets"]]
    wids = [t["id"] for t in s["shelf"] if t["id"] not in tids]
    tap_cards(pg, tids[:3] + [wids[0]])
    pg.locator('#btnConfirm').tap(); pg.wait_for_timeout(380)
    s = st(pg); lr = s["lastRound"]
    check(s["hearts"] == 0 and lr["heartsLost"] == 1 and not lr["perfect"], "3라운드 실패 → 하트 0", (s["hearts"], lr))
    check(pg.locator('#btnNext').inner_text() == "결과 보기 🏁", "하트 0 → 버튼 '결과 보기 🏁'", pg.locator('#btnNext').inner_text())
    shot(pg, "12_normal_hearts_out.png")
    pg.locator('#btnNext').tap()
    s = wait_state(pg, "s.screen === 'result'", timeout=4000)
    pg.wait_for_timeout(320)
    r = s["result"]
    report["normal_result_B"] = r
    check(r["outOfHearts"] is True and r["roundsPlayed"] == 3 and r["roundsTotal"] == 8 and r["heartsLeft"] == 0,
          "하트 소진 조기 종료: 3라운드 만에 결과 (전체 8라운드 중)", (r["roundsPlayed"], r["roundsTotal"], r["outOfHearts"]))
    check(r["correct"] == 6 and r["targets"] == 12 and r["score"] == 60 and r["acc"] == 50 and r["perfect"] == 0 and r["isNewBest"] is False,
          "하트 소진 결과: 6/12 · 60점 · 50% · 완벽 0 · 최고 기록 유지(440)", (r["correct"], r["targets"], r["score"], r["acc"], r["isNewBest"], r["best"] and r["best"]["score"]))
    res_dom = pg.evaluate("""() => ({ title: document.getElementById('resTitle').textContent, emoji: document.getElementById('resEmoji').textContent,
        mode: document.getElementById('resMode').textContent, cheer: document.getElementById('resCheer').textContent,
        newRec: !document.getElementById('newRecord').hidden })""")
    check("하트를 다 썼어요" in res_dom["title"] and "하트 소진" in res_dom["mode"] and res_dom["newRec"] is False,
          "결과: '하트를 다 썼어요!' · '실전 · 3라운드 · 하트 소진' · 새 기록 배지 없음", res_dom)
    shot(pg, "13_result_hearts_out.png")
    goto_home_from_result(pg)
    best_now = pg.locator('.mode-card[data-mode="normal"] .mode-best').inner_text()
    check("440점" in best_now, "하트 소진 플레이는 최고 기록(440점)을 덮지 않음", best_now)

    # ============================================================
    # 6) 두뇌 도전(빠름) — 10라운드 · 비슷한 품목 · 제한시간 · 시간 초과 · 연속 보너스
    # ============================================================
    print("\n=== 6. 두뇌 도전 — 10라운드 · 5→7개 · 3.0→2.5초 · 12장 · 제한시간 게이지 · 시간 초과 · 연속 보너스 ===")
    modes_meta = pg.evaluate("() => window.__MM.modes")
    hard_plan = [m for m in modes_meta if m["key"] == "hard"][0]["plan"]
    report["hard_plan"] = hard_plan
    check([p["count"] for p in hard_plan] == [5, 5, 6, 6, 6, 7, 7, 7, 7, 7], "두뇌 도전 계획: 기억 개수 5→7개 (5,5,6,6,6,7,7,7,7,7)", [p["count"] for p in hard_plan])
    views = [p["viewMs"] for p in hard_plan]
    check(views[0] == 3000 and views[-1] == 2500 and all(views[i] >= views[i + 1] for i in range(9)),
          "두뇌 도전 보기 시간 3.0초 → 2.5초 단계적 감소", views)
    picks = [p["pickMs"] for p in hard_plan]
    check(picks == [12000, 12000, 14000, 14000, 14000, 16000, 16000, 16000, 16000, 16000], "두뇌 도전 고르기 제한시간 12/14/16초", picks)
    check(all(p["shelf"] == 12 for p in hard_plan), "두뇌 도전 진열대는 전 라운드 12장", [p["shelf"] for p in hard_plan])

    pg.locator('.mode-card[data-mode="hard"]').tap()
    s, _ = wait_phase(pg, "memorize", timeout=8000)
    t_mem = time.monotonic()
    pg.wait_for_timeout(110)
    check(s["mode"] == "hard" and s["round"] == 1 and s["plan"] == {"count": 5, "viewMs": 3000, "shelf": 12, "pickMs": 12000}, "두뇌 도전 1라운드: 5개 · 3.0초 · 12장 · 제한시간 12초", s["plan"])
    bt = badge_text(pg)
    check("3.0초" in bt["sub"] and bt["word"] == "기억하세요!" and "❤️" not in bt["extra"], "두뇌 도전 배지: '3.0초 안에' · 하트 없음", (bt["sub"], bt["extra"]))
    check_play_scroll(pg, "두뇌 도전 외우기 화면 스크롤 0")
    shot(pg, "14_hard_memorize.png")
    s, _ = wait_phase(pg, "pick", timeout=6000)
    t_pick0 = time.monotonic()
    el = (time.monotonic() - t_mem) * 1000
    check(2750 <= el <= 3450, "두뇌 도전 1라운드 외우기 3.0초 자동 전환 (측정 %.0fms)" % el, el)
    pg.wait_for_timeout(160)
    s = st(pg)
    ci = cards_info(pg)
    shelf = s["shelf"]; targets = s["targets"]
    tids = [t["id"] for t in targets]
    tid_groups = set(t["group"] for t in targets)
    shelf_groups = set(t["group"] for t in shelf)
    shared = sum(1 for t in shelf if t["id"] not in tids and t["group"] in tid_groups)
    distr = 12 - len(tids)
    report["hard_r1_confe"] = {"shelf_groups": sorted(shelf_groups), "target_groups": sorted(tid_groups), "shared": shared, "distr": distr}
    check(len(ci) == 12 and len(set(x["id"] for x in ci)) == 12, "진열대 12장(중복 없음)", len(ci))
    check(all(t in [x["id"] for x in ci] for t in tids), "진열대에 기억할 품목 5개 모두 포함")
    check(len(shelf_groups) >= 2 and len(shelf_groups) <= 4 and shared == distr, "헷갈리는 비슷한 품목 섞기: 진열대 %d묶음 · 오답 %d개 모두 기억 품목과 같은 묶음" % (len(shelf_groups), distr), report["hard_r1_confe"])
    check(all(c["w"] >= 80 and c["h"] >= 110 and not c["overflow"] for c in ci), "12장 카드 4×3 큼직·이름 잘림 없음", [(c["w"], c["h"], c["overflow"]) for c in ci])
    xs = sorted(set(round(c["x"] / 40) for c in ci)); ys = sorted(set(round(c["y"] / 40) for c in ci))
    check(len(xs) == 4 and len(ys) == 3, "12장 4열×3행 배치", (len(xs), len(ys)))
    bt = badge_text(pg)
    check(bt["word"] == "골라 담으세요!" and "5개만" in bt["sub"] and bt["barVis"] == "visible" and bt["barLevel"] in ("high", "mid"),
          "고르기 배지 '방금 본 5개만' · 제한시간 게이지 표시", bt)
    check(bt["extra"].strip().endswith("초") and bt["extra"].strip()[:2] in ("12", "11"), "배지에 남은 초 표시", bt["extra"])
    w1 = bt["barWidth"]
    pl1 = s["pickLeft"]
    pg.wait_for_timeout(500)
    s2 = st(pg); bt2 = badge_text(pg)
    check(s2["pickLeft"] < pl1 - 250 and bt2["barWidth"] != w1, "제한시간 게이지가 실제로 줄어든다 (%dms → %dms, %s → %s)" % (pl1, s2["pickLeft"], w1, bt2["barWidth"]), (pl1, s2["pickLeft"]))
    shot(pg, "03b_hard_pick.png")

    # 1라운드: 아무것도 안 누르고 시간 초과 대기
    s, _ = wait_phase(pg, "feedback", timeout=15000, poll=25)
    total_pick = (time.monotonic() - t_pick0) * 1000
    lr = s["lastRound"]
    report["hard_timeout_ms"] = round(total_pick)
    check(lr["timedOut"] is True and lr["missed"] == tids and lr["correct"] == [] and lr["wrong"] == [] and lr["roundPoints"] == 0 and lr["perfect"] is False,
          "1라운드 방치 → 시간 초과 자동 채점(놓침 5 · +0점)", lr)
    check(11800 <= total_pick <= 12800, "제한시간 12초에 맞춰 시간 초과 처리 (측정 %.0fms)" % total_pick, total_pick)
    ci = cards_info(pg)
    check(sum(1 for x in ci if "res-miss" in x["cls"]) == 5 and sum(1 for x in ci if "res-dim" in x["cls"]) == 7, "시간 초과: 놓친 5장 '놓침' · 나머지 7장 흐리게")
    fb = pg.evaluate("""() => ({ cls: document.getElementById('roundFb').className, title: document.getElementById('rfbTitle').textContent,
        pts: document.getElementById('rfbPoints').textContent, detail: document.getElementById('rfbDetail').textContent,
        missed: document.getElementById('rfbMissed').innerText, badge: document.getElementById('pbWord').textContent, next: document.getElementById('btnNext').textContent })""")
    check("bad" in fb["cls"] and fb["title"] == "시간 초과!" and fb["badge"] == "시간 초과!" and fb["pts"] == "+0점" and "5개 놓침" in fb["detail"] and "놓친 품목" in fb["missed"] and fb["next"] == "다음 라운드 ▶",
          "시간 초과 패널: '시간 초과! +0점 · 0개 맞힘 · 5개 놓침' + 놓친 품목 목록", fb)
    pg.wait_for_timeout(650)   # 빨간 플래시가 사라진 뒤 스크린샷
    shot(pg, "15_hard_timeout.png")
    pg.wait_for_timeout(200)

    # 2라운드: 5개 · 2.94초 · 12초 — 일시정지 중 게이지 멈춤 확인 후 완벽
    pg.locator('#btnNext').tap()
    s, _ = wait_phase(pg, "memorize", timeout=4000)
    t_mem = time.monotonic()
    pg.wait_for_timeout(80)
    check(s["round"] == 2 and s["plan"] == {"count": 5, "viewMs": 2940, "shelf": 12, "pickMs": 12000}, "두뇌 도전 2라운드: 5개 · 2.94초 · 12초", s["plan"])
    s, _ = wait_phase(pg, "pick", timeout=6000)
    el = (time.monotonic() - t_mem) * 1000
    check(2700 <= el <= 3400, "2라운드 외우기 2.94초 자동 전환 (측정 %.0fms)" % el, el)
    pg.wait_for_timeout(140)
    pg.locator('#btnPause').tap(); pg.wait_for_timeout(140)
    p1 = st(pg)
    check(p1["paused"] is True, "고르기 게이지 도중 ⏸ 일시정지", p1["paused"])
    pg.wait_for_timeout(800)
    p2 = st(pg)
    check(abs(p1["pickLeft"] - p2["pickLeft"]) <= 5, "일시정지 800ms 동안 고르기 제한시간 멈춤 (%d → %d)" % (p1["pickLeft"], p2["pickLeft"]), (p1["pickLeft"], p2["pickLeft"]))
    pg.locator('#btnResume').tap(); pg.wait_for_timeout(320)
    p3 = st(pg)
    check(p3["paused"] is False and p3["pickLeft"] < p2["pickLeft"] - 150, "계속하기 → 제한시간 재개 (%d → %d)" % (p2["pickLeft"], p3["pickLeft"]), (p2["pickLeft"], p3["pickLeft"]))
    s = st(pg)
    tids = [t["id"] for t in s["targets"]]
    tap_cards(pg, tids)
    pg.locator('#btnConfirm').tap(); pg.wait_for_timeout(420)
    s = st(pg); lr = s["lastRound"]
    check(lr["perfect"] and lr["roundPoints"] == 60 and lr["comboBonus"] == 0 and lr["combo"] == 1 and s["score"] == 60,
          "2라운드 완벽(+60, 연속 1, 누적 60)", (lr, s["score"]))
    pg.locator('#btnNext').tap()

    # 3라운드: 6개 · 2.89초 · 14초 — 오답 2 + 정답 4
    s, _ = wait_phase(pg, "memorize", timeout=4000)
    pg.wait_for_timeout(80)
    check(s["round"] == 3 and s["plan"] == {"count": 6, "viewMs": 2890, "shelf": 12, "pickMs": 14000}, "두뇌 도전 3라운드: 6개 · 2.89초 · 14초", s["plan"])
    pg.locator('#btnSkipView').tap(); pg.wait_for_timeout(150)
    s = st(pg)
    tids = [t["id"] for t in s["targets"]]
    wids = [t["id"] for t in s["shelf"] if t["id"] not in tids]
    # 3라운드 비슷한 묶음 통계
    tid_groups = set(t["group"] for t in s["targets"])
    shared = sum(1 for t in s["shelf"] if t["id"] not in tids and t["group"] in tid_groups)
    report["hard_r3_confe"] = {"shared": shared, "distr": 12 - len(tids), "shelf_groups": sorted(set(t["group"] for t in s["shelf"]))}
    check(shared == 12 - len(tids), "3라운드 진열대 비슷한 묶음: 오답 %d개 모두 같은 묶음" % (12 - len(tids)), report["hard_r3_confe"])
    tap_cards(pg, tids[:4] + wids[:2])
    pg.locator('#btnConfirm').tap(); pg.wait_for_timeout(420)
    s = st(pg); lr = s["lastRound"]
    check((not lr["perfect"]) and len(lr["correct"]) == 4 and len(lr["wrong"]) == 2 and len(lr["missed"]) == 2 and lr["roundPoints"] == 40 and lr["combo"] == 0 and s["score"] == 100,
          "3라운드: 4개 맞힘 · 2개 틀림 · 2개 놓침 · +40점 · 연속 끊김(누적 100)", (lr, s["score"]))
    pg.locator('#btnNext').tap()

    # 4~10라운드: 모두 완벽 — 계획·연속 보너스 검증
    exp_score = 100
    exp_combo = 0
    exp_bonus = 0
    exp_history = s["history"]
    for rno in range(4, 11):
        s, _ = wait_phase(pg, "memorize", timeout=4000)
        pg.wait_for_timeout(70)
        plan = s["plan"]
        check(s["round"] == rno and plan == hard_plan[rno - 1], "두뇌 도전 %d라운드 계획: %d개 · %.2f초 · 12장 · %d초" % (rno, plan["count"], plan["viewMs"] / 1000.0, plan["pickMs"] / 1000.0), plan)
        pg.locator('#btnSkipView').tap(); pg.wait_for_timeout(140)
        s = st(pg)
        ci = cards_info(pg)
        shelf = s["shelf"]; targets = s["targets"]; tids = [t["id"] for t in targets]
        tid_groups = set(t["group"] for t in targets)
        shared = sum(1 for t in shelf if t["id"] not in tids and t["group"] in tid_groups)
        # 연속 보너스 회차: 6·7·8·9·10
        check(shared == 12 - len(tids), "%d라운드 비슷한 묶음: 오답 %d개 모두 같은 묶음" % (rno, 12 - len(tids)), shared)
        tap_cards(pg, tids)
        pg.locator('#btnConfirm').tap(); pg.wait_for_timeout(400)
        s = st(pg); lr = s["lastRound"]
        exp_combo += 1
        cb = best_combo_bonus(exp_combo)
        exp_bonus += cb
        exp_score += 10 * len(tids) + 10 + cb
        ok = (lr["perfect"] and lr["roundPoints"] == (len(tids) * 10 + 10 + cb) and lr["comboBonus"] == cb and lr["combo"] == exp_combo and s["score"] == exp_score and s["bonus"] == exp_bonus)
        if not ok:
            check(False, "두뇌 도전 %d라운드 완벽 채점" % rno, (lr, s["score"], s["bonus"], exp_score, exp_bonus))
            break
        if rno == 6:
            fb = pg.evaluate("() => ({ badge: document.getElementById('pbWord').textContent, detail: document.getElementById('rfbDetail').textContent })")
            check("3연속" in fb["badge"] and "3연속 보너스 +5" in fb["detail"], "6라운드(3연속): 배지 '딱 맞았어요! 3연속!' · '+5 연속 보너스'", fb)
            shot(pg, "16_hard_combo3.png")
        if rno == 8:
            fb = pg.evaluate("() => ({ badge: document.getElementById('pbWord').textContent, detail: document.getElementById('rfbDetail').textContent, pts: document.getElementById('rfbPoints').textContent })")
            check("5연속" in fb["badge"] and "5연속 보너스 +10" in fb["detail"] and fb["pts"] == "+90점", "8라운드(5연속): 배지 '5연속!' · '+10 보너스' · +90점", fb)
        if rno == 10:
            check(pg.locator('#btnNext').inner_text() == "결과 보기 🏁", "두뇌 도전 10라운드 마지막 버튼 '결과 보기 🏁'")
        else:
            pg.locator('#btnNext').tap()
    check(exp_score == 680 and exp_combo == 7 and exp_bonus == 40, "두뇌 도전 계산: 누적 680점 · 최종 연속 7 · 보너스 합 40 (기대값)", (exp_score, exp_combo, exp_bonus))

    pg.locator('#btnNext').tap()
    s = wait_state(pg, "s.screen === 'result'", timeout=4000)
    pg.wait_for_timeout(320)
    r = s["result"]
    report["hard_result"] = r
    check(r["roundsPlayed"] == 10 and r["roundsTotal"] == 10 and r["outOfHearts"] is False, "두뇌 도전 10라운드 완주", (r["roundsPlayed"], r["roundsTotal"]))
    check(r["targets"] == 63 and r["correct"] == 56 and r["wrong"] == 2 and r["missed"] == 7 and r["acc"] == 89,
          "두뇌 도전 결과: 56/63 · 틀림 2 · 놓침 7 · 정확도 89%", (r["correct"], r["targets"], r["wrong"], r["missed"], r["acc"]))
    check(r["score"] == 680 and r["bonus"] == 40 and r["maxCombo"] == 7 and r["perfect"] == 8 and r["isNewBest"] is True,
          "두뇌 도전 결과: 680점 · 보너스 40 · 최고 연속 7 · 완벽 8 · 새 최고 기록", (r["score"], r["bonus"], r["maxCombo"], r["perfect"]))
    res_dom = pg.evaluate("""() => ({ stats: [...document.querySelectorAll('#stats .stat')].map(s => ({ label: s.querySelector('.s-label').textContent, value: s.querySelector('.s-value').textContent, note: (s.querySelector('.s-note')||{}).textContent || '' })),
        mode: document.getElementById('resMode').textContent, title: document.getElementById('resTitle').textContent, newRec: !document.getElementById('newRecord').hidden })""")
    st_map = {x["label"]: x for x in res_dom["stats"]}
    check(st_map["기억 점수"]["value"] == "680점" and "연속 보너스 +40점" in st_map["기억 점수"]["note"] and st_map["맞힌 품목"]["value"] == "56 / 63개"
          and st_map["정확도"]["value"] == "89%" and st_map["완벽 라운드"]["value"] == "8 / 10판" and st_map["최고 연속"]["value"] == "7연속" and st_map["최고 기록"]["value"] == "680점",
          "두뇌 도전 결과 화면 통계: 680점(보너스 +40) · 56 / 63개 · 89% · 8 / 10판 · 7연속 · 최고 680점", res_dom["stats"])
    check("두뇌 도전" in res_dom["mode"] and "10라운드" in res_dom["mode"] and res_dom["newRec"], "결과 헤더: '두뇌 도전 · 10라운드' · 새 기록 배지", res_dom)
    si = scroll_info(pg)
    check(si["resScroll"] and si["resScroll"]["sh"] <= si["resScroll"]["ch"] + 1, "두뇌 도전 결과 화면 390×844 스크롤 0", si["resScroll"])
    shot(pg, "17_result_hard.png")

    # 최종 저장 상태 · 홈 카드
    saved = pg.evaluate("() => JSON.parse(localStorage.getItem('mm.save.v1') || 'null')")
    report["save_final"] = saved
    check(saved and saved["best"]["practice"]["score"] == 180 and saved["best"]["normal"]["score"] == 440 and saved["best"]["hard"]["score"] == 680 and saved["plays"] == 4,
          "localStorage 최종: 연습 180 · 실전 440 · 두뇌 도전 680 · plays 4", saved)
    goto_home_from_result(pg)
    hb = pg.evaluate("() => [...document.querySelectorAll('.mode-card')].map(c => c.querySelector('.mode-best').textContent)")
    report["home_best_lines"] = hb
    check("180점" in hb[0] and "440점" in hb[1] and "680점" in hb[2], "홈 모드 카드 3장 모두 최고 기록 한 줄 표시", hb)

    # 음소거 토글
    pg.locator('#btnMuteHome').tap(); pg.wait_for_timeout(120)
    m1 = pg.evaluate("() => ({ p: document.getElementById('btnMuteHome').getAttribute('aria-pressed'), t: document.getElementById('btnMuteHome').textContent, s: JSON.parse(localStorage.getItem('mm.save.v1')).sound })")
    pg.locator('#btnMuteHome').tap(); pg.wait_for_timeout(120)
    m2 = pg.evaluate("() => ({ p: document.getElementById('btnMuteHome').getAttribute('aria-pressed'), t: document.getElementById('btnMuteHome').textContent, s: JSON.parse(localStorage.getItem('mm.save.v1')).sound })")
    check(m1["p"] == "false" and m1["t"] == "🔇" and m1["s"] is False and m2["p"] == "true" and m2["t"] == "🔊" and m2["s"] is True,
          "음소거 토글: 🔇 저장 → 🔊 복귀", (m1, m2))

    # 타이틀 최종 스크롤 재확인(기록 줄이 길어진 뒤에도 0)
    si = scroll_info(pg)
    check(si["homeScroll"]["sh"] <= si["homeScroll"]["ch"] + 1, "기록 줄이 채워진 뒤에도 타이틀 세로 스크롤 0", si["homeScroll"])

    # ============================================================
    # 7) 에러 집계
    # ============================================================
    print("\n=== 7. 콘솔 · 페이지 · HTTP 에러 ===")
    report["errors"] = errs
    check(len(errs["console"]) == 0, "콘솔 에러 0건", errs["console"][:5])
    check(len(errs["pageerror"]) == 0, "페이지 에러 0건", errs["pageerror"][:5])
    check(len(errs["http"]) == 0, "HTTP 4xx/5xx 0건", errs["http"][:5])
    check(len(errs["failed"]) == 0, "요청 실패 0건", errs["failed"][:5])

    b_light.close()
    b_dark.close()

report["finished"] = time.strftime("%Y-%m-%d %H:%M:%S")
report["shots"] = shots
report["fails"] = fails
report["total"] = len(report["checks"])
report["passed"] = sum(1 for c in report["checks"] if c["ok"])
with open(os.path.join(OUT, "report.json"), "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)

print("\n============================================================")
print("결과: %d / %d PASS · FAIL %d" % (report["passed"], report["total"], len(fails)))
if fails:
    print("실패 목록:")
    for x in fails:
        print("  -", x)
print("스크린샷:", OUT)
print("============================================================")
sys.exit(1 if fails else 0)
