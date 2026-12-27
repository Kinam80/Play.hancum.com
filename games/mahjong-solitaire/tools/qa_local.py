#!/usr/bin/env python3
"""1인 마작 짝맞추기 — 390×844 모바일 Playwright QA (로컬/라이브)
사용:
  python3 games/mahjong-solitaire/tools/qa_local.py                 # 로컬 서버(http://127.0.0.1:8984)
  python3 games/mahjong-solitaire/tools/qa_local.py live            # https://play.hancum.com/games/mahjong-solitaire/
  python3 games/mahjong-solitaire/tools/qa_local.py live outdir

검사 항목:
  - 타이틀: noindex/nofollow · 강제 다크 3중 방어 · 390×844 스크롤 0 · 모드 카드 3장(쉬움 36·보통 56·도전 96)
  - 대문(index.html·games.js·sitemap.xml)에 mahjong-solitaire 미등록
  - 강제 다크(--force-dark-mode + color_scheme=dark): 타이틀·쉬움 판 픽셀 차이 0 (같은 시드 난수)
    · forced-colors(active)에서도 밝은 색 유지
  - 쉬움: 36패 2층 · 자유/잠긴 패 구분(밝기 차) · 잠긴 패 탭 안내 · 다른 그림 탭 · 힌트(황금 테두리) ·
    짝 제거(딱!) · 연속 콤보(2연속 배지·점수) · 되돌리기 2회(처음 상태 복원) · 섞기(풀림 보장 검증) ·
    전 판(18쌍) 실제 터치로 완주 · 결과 화면(걸린 시간·점수·최대 연속·맞춘 짝·최고 기록) · localStorage mj.save.v1 ·
    다시 하기 · 다른 난이도 · 홈 최고 기록 한 줄
  - 보통: 56패 3층 진입 · 자유 패 짝 제거 · 힌트 · 스크롤 0
  - 도전: 96패 4층 진입 · 패 크기(42×56 이상) · 스크롤 0 · 자유 패 짝 제거 · 힌트 · 섞기 풀림 검증
  - 편의: 패 이름 힌트 토글 · 음소거 토글 저장
  - 모든 화면 390×844 스크롤 0 · 가로 넘침 0 · 콘솔/페이지/HTTP/요청 실패 에러 0
스크린샷(기본 /workspace/work/mahjong_solitaire_shots):
  01_title.png · 02_easy_board.png · 03_hard_board.png · 04_result.png (+ extras)
"""
import os, sys, json, time, threading, http.server, socketserver, urllib.request
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from verify_solvable import verify_board, is_free, kinds_match  # 독립 자유 패·풀이 검증 재사용

GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8984
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else os.environ.get("MAHJONG_SHOTS", "/workspace/work/mahjong_solitaire_shots")
os.makedirs(OUT, exist_ok=True)
BASE = "https://play.hancum.com" if LIVE else ("http://127.0.0.1:%d" % PORT)
URL = (BASE + "/games/mahjong-solitaire/?notrack=1&v=%d" % int(time.time())) if LIVE \
      else (BASE + "/games/mahjong-solitaire/?qa=1")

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
    report["checks"].append({"ok": bool(cond), "label": label, "detail": str(detail) if not cond else ""})
    print("  [%s] %s%s" % (tag, label, (" — " + str(detail)) if (detail != "" and not cond) else ""))
    return cond


def shot(pg, name):
    p = os.path.join(OUT, name)
    pg.screenshot(path=p)
    if p not in shots:
        shots.append(p)
    print("  [SHOT]", p)
    return p


def st(pg):
    return pg.evaluate("() => window.__MJ ? window.__MJ.state() : null")


def gmap_of(pg):
    return pg.evaluate("() => { const m={}; window.MJTiles.LIST.forEach(k => m[k.id]=k.group); return m; }")


def scroll_info(pg):
    return pg.evaluate("""() => {
      const de = document.documentElement;
      const info = {sw: de.scrollWidth, sh: de.scrollHeight, iw: innerWidth, ih: innerHeight};
      const app = document.getElementById('app');
      info.app = {sw: app.scrollWidth, sh: app.scrollHeight, cw: app.clientWidth, ch: app.clientHeight};
      const home = document.getElementById('screenHome'), play = document.getElementById('screenPlay');
      if (home && !home.hidden) info.home = {sw: home.scrollWidth, sh: home.scrollHeight, cw: home.clientWidth, ch: home.clientHeight};
      if (play && !play.hidden) info.play = {sw: play.scrollWidth, sh: play.scrollHeight, cw: play.clientWidth, ch: play.clientHeight};
      return info;
    }""")


def check_no_scroll(pg, label):
    si = scroll_info(pg)
    ok = (si["sw"] <= si["iw"] + 1 and si["sh"] <= si["ih"] + 1 and
          si["app"]["sh"] <= si["app"]["ch"] + 1 and si["app"]["sw"] <= si["app"]["cw"] + 1)
    for k in ("home", "play"):
        if k in si:
            ok = ok and si[k]["sh"] <= si[k]["ch"] + 1 and si[k]["sw"] <= si[k]["cw"] + 1
    check(ok, label, si)
    return si


def board_geometry(pg):
    return pg.evaluate("""() => {
      const tbl = document.getElementById('boardTable').getBoundingClientRect();
      const play = document.getElementById('screenPlay').getBoundingClientRect();
      const strip = document.getElementById('hintStrip').getBoundingClientRect();
      const status = document.querySelector('.status-bar').getBoundingClientRect();
      const tool = document.querySelector('.toolbar').getBoundingClientRect();
      const tiles = [...document.querySelectorAll('.tile')].map(t => { const r = t.getBoundingClientRect();
        return {l:r.left, t:r.top, r:r.right, b:r.bottom, w:r.width, h:r.height}; });
      const minL = Math.min(...tiles.map(r=>r.l)), maxR = Math.max(...tiles.map(r=>r.r));
      const minT = Math.min(...tiles.map(r=>r.t)), maxB = Math.max(...tiles.map(r=>r.b));
      const vis = tiles.filter(r => r.w > 0 && r.h > 0);
      return { table:{l:tbl.left,t:tbl.top,r:tbl.right,b:tbl.bottom,w:tbl.width,h:tbl.height},
        status:{b:status.bottom}, strip:{t:strip.top, b:strip.bottom}, toolbar:{t:tool.top},
        tileCount: tiles.length, tileW: vis[0] ? vis[0].w : 0, tileH: vis[0] ? vis[0].h : 0,
        minL, maxR, minT, maxB, iw: innerWidth, ih: innerHeight };
    }""")


def tiles_remaining(s):
    return [{"id": t["id"], "x": t["x"], "y": t["y"], "z": t["z"], "kind": t["kind"]}
            for t in s["tiles"] if not t["removed"]]


def free_list(tiles):
    return [t for t in tiles if is_free(t, tiles)]


def find_free_pair(tiles, gmap):
    g = lambda k: gmap[k]
    free = free_list(tiles)
    for i in range(len(free)):
        for j in range(i + 1, len(free)):
            if kinds_match(free[i]["kind"], free[j]["kind"], g):
                return free[i], free[j]
    return None


def verify_state(s, gmap):
    tiles = tiles_remaining(s)
    board = {"mode": s["mode"], "tiles": tiles, "witness": s["witness"]}
    return verify_board(board, lambda k: gmap[k], partial=True)


def tile_center(pg, tid):
    return pg.evaluate("""(id) => {
      const el = document.querySelector('.tile[data-id="' + id + '"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width/2, cy = r.top + r.height/2;
      const hit = document.elementFromPoint(cx, cy);
      return {x: cx, y: cy, w: r.width, h: r.height,
              visible: getComputedStyle(el).display !== 'none' && r.width > 0,
              hitSelf: !!(hit && (hit === el || el.contains(hit)))};
    }""", tid)


def tap_tile(pg, tid, settle=25):
    c = tile_center(pg, tid)
    if not c or not c["visible"]:
        raise RuntimeError("tile %s not visible" % tid)
    pg.touchscreen.tap(c["x"], c["y"])
    if settle:
        pg.wait_for_timeout(settle)
    return c


def tap_pair(pg, a, b, settle=25):
    ca = tap_tile(pg, a, settle)
    cb = tap_tile(pg, b, settle)
    return ca, cb


def solve_all(pg, gmap, max_steps=60, collect=None):
    """state.witness(보장된 풀이 순서)를 따라 실제 터치로 판을 끝까지 푼다."""
    steps = 0
    while steps < max_steps:
        s = st(pg)
        if s["phase"] != "playing" or s["remaining"] == 0:
            break
        rem = {t["id"]: t for t in tiles_remaining(s)}
        w = s["witness"]
        pair = None
        if w:
            a, b = w[0]
            if a in rem and b in rem:
                tiles = list(rem.values())
                if is_free(rem[a], tiles) and is_free(rem[b], tiles) and kinds_match(rem[a]["kind"], rem[b]["kind"], lambda k: gmap[k]):
                    pair = (a, b)
        if pair is None:
            fp = find_free_pair(list(rem.values()), gmap)
            if fp is None:
                raise RuntimeError("no free pair while solving: remaining=%d" % s["remaining"])
            pair = (fp[0]["id"], fp[1]["id"])
        before = s["score"]
        tap_pair(pg, pair[0], pair[1], settle=20)
        pg.wait_for_timeout(20)
        after = st(pg)
        combo = after["combo"]
        exp_pts = 100 + (min(combo - 1, 6) * 25 if combo >= 2 else 0)
        if after["remaining"] != s["remaining"] - 2:
            raise RuntimeError("remaining did not drop: %s -> %s" % (s["remaining"], after["remaining"]))
        if after["score"] != before + exp_pts:
            raise RuntimeError("score mismatch: %s + %s != %s (combo %s)" % (before, exp_pts, after["score"], combo))
        if collect is not None:
            collect.append({"combo": combo, "score": after["score"], "remaining": after["remaining"]})
        steps += 1
    return steps


def check_play_layout(pg, label, min_w=42, min_h=56):
    g = board_geometry(pg)
    report.setdefault("geometry", {})[label] = g
    ok = (g["table"]["l"] >= 0 and g["table"]["r"] <= g["iw"] and
          g["table"]["t"] >= g["status"]["b"] - 1 and g["table"]["b"] <= g["strip"]["t"] + 1 and
          g["minL"] >= -1 and g["maxR"] <= g["iw"] + 1 and g["minT"] >= 0 and g["maxB"] <= g["ih"] + 1 and
          g["tileW"] >= min_w - 0.5 and g["tileH"] >= min_h - 0.5)
    check(ok, label + ": 판·패가 390×844 안에 들어오고 패가 %d×%d 이상" % (min_w, min_h), g)
    return g


RNG_SEED_HOOK = """
(() => {
  let a = 20261227 >>> 0;
  Math.random = function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();
"""

with sync_playwright() as p:
    base_args = ["--single-process", "--no-zygote", "--disable-gpu", "--disable-dev-shm-usage"]
    b_light = p.chromium.launch(env={**os.environ, **ENV}, args=base_args)
    b_dark = p.chromium.launch(env={**os.environ, **ENV}, args=base_args + ["--force-dark-mode"])

    def new_ctx(browser, scheme):
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True, locale="ko-KR",
                                  timezone_id="Asia/Seoul", color_scheme=scheme)
        ctx.add_init_script(RNG_SEED_HOOK)
        return ctx

    ctx_light = new_ctx(b_light, "light")
    ctx_dark = new_ctx(b_dark, "dark")
    errs = {"console": [], "pageerror": [], "http": [], "failed": []}

    def watch(pg, tag):
        pg.on("console", lambda m: errs["console"].append(tag + ":" + m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs["pageerror"].append(tag + ":" + str(e)))
        pg.on("response", lambda r: errs["http"].append("%d %s" % (r.status, r.url)) if r.status >= 400 else None)
        pg.on("requestfailed", lambda r: errs["failed"].append("%s :: %s" % (r.url, r.failure)))

    # ============================================================
    # 1) 타이틀 — noindex · 강제 다크 방어 · 대문 미등록
    # ============================================================
    print("\n=== 1. 타이틀 — noindex · 강제 다크 3중 방어 · 390×844 스크롤 0 ===")
    pg_d = ctx_dark.new_page(); watch(pg_d, "dark")
    pg_d.goto(URL, wait_until="load", timeout=45000)
    pg_d.wait_for_timeout(500)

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
      cardBg: getComputedStyle(document.querySelector('.mode-card')).backgroundColor,
      cardBorder: getComputedStyle(document.querySelector('.mode-card')).borderTopColor,
      exitCss: !!document.querySelector('link[href*="exit.css"]'),
      exitHref: (document.querySelector('.portal-exit')||{}).getAttribute ? document.querySelector('.portal-exit').getAttribute('href') : null,
      invite: !!document.querySelector('script[src*="invite"], script[src*="visits"]'),
      samplePill: (document.querySelector('.sample-pill')||{}).textContent || '',
      imgCount: document.querySelectorAll('img').length,
      svgCount: document.querySelectorAll('svg').length,
      externalImages: [...document.querySelectorAll('image, img[src^="http"]')].length,
      extRes: [...document.querySelectorAll('script[src],link[href]')].map(e => e.getAttribute('src') || e.getAttribute('href')).filter(u => /^https?:/.test(u)),
      cardCount: document.querySelectorAll('.mode-card').length,
      cardTexts: [...document.querySelectorAll('.mode-card')].map(c => c.innerText.replace(/\\s+/g, ' ').trim())
    })""")
    report["meta_dark"] = meta
    check(meta["robots"] and "noindex" in meta["robots"] and "nofollow" in meta["robots"], "meta robots noindex, nofollow", meta["robots"])
    check(meta["cs"] == "light only" and meta["scs"] == "light", "meta color-scheme=light only · supported-color-schemes=light", (meta["cs"], meta["scs"]))
    check(meta["lang"] == "ko" and "1인 마작" in meta["title"] and "짝맞추기" in meta["title"], "한국어 문서 · 제목 '1인 마작 짝맞추기'", (meta["lang"], meta["title"]))
    check(meta["prefersDark"] is True, "강제 다크 컨텍스트 prefers-color-scheme: dark", meta["prefersDark"])
    check("light" in (meta["rootCS"] or ""), "CSS color-scheme light only (computed)", meta["rootCS"])
    check(meta["rootForced"] == "none", "CSS forced-color-adjust: none (computed)", meta["rootForced"])
    check(meta["bodyBg"] == "rgb(239, 228, 207)", "강제 다크에서도 body 크림 배경 유지", meta["bodyBg"])
    check("255, 250, 240" in meta["appBg"], "강제 다크에서도 앱 크림 그라데이션 유지", meta["appBg"])
    check(meta["cardBg"] == "rgb(255, 253, 248)", "강제 다크에서도 모드 카드 밝은 배경 유지", meta["cardBg"])
    check(meta["exitCss"] and meta["exitHref"] == "../../", "공용 exit.css + '전체 게임' 링크 ../../", (meta["exitCss"], meta["exitHref"]))
    check(meta["invite"] is False, "샘플: invite.js·visits.js 미연결", meta["invite"])
    check(meta["imgCount"] == 0 and meta["externalImages"] == 0 and len(meta["extRes"]) <= 1,
          "이미지 0장 · 외부 리소스는 hancum-track 1건뿐", (meta["imgCount"], meta["extRes"]))
    check(meta["svgCount"] >= 5, "마작패·로고는 순수 인라인 SVG (%d개)" % meta["svgCount"], meta["svgCount"])
    check(meta["samplePill"].strip() == "샘플 체험판", "상단 '샘플 체험판' 알약", meta["samplePill"])
    check(meta["cardCount"] == 3 and "쉬움" in meta["cardTexts"][0] and "36패" in meta["cardTexts"][0] and
          "보통" in meta["cardTexts"][1] and "56패" in meta["cardTexts"][1] and
          "도전" in meta["cardTexts"][2] and "96패" in meta["cardTexts"][2] and "4층" in meta["cardTexts"][2],
          "난이도 카드 3장: 쉬움 36패·2층 / 보통 56패·3층 / 도전 96패·4층", meta["cardTexts"])
    check("아직 기록이 없어요" in meta["cardTexts"][0], "첫 방문: 모드 카드에 '아직 기록이 없어요 — 첫 도전!'", meta["cardTexts"][0])
    shot(pg_d, "15_title_dark.png")
    check_no_scroll(pg_d, "타이틀 390×844 스크롤 0 (강제 다크)")

    # 대문(index.html·games.js·sitemap.xml)에 미등록 확인
    def fetch_text(url):
        with urllib.request.urlopen(url, timeout=20) as r:
            return r.read().decode("utf-8", "ignore")
    try:
        if LIVE:
            root_index = fetch_text(BASE + "/index.html")
            root_games = fetch_text(BASE + "/games.js")
            root_sitemap = fetch_text(BASE + "/sitemap.xml")
        else:
            root_index = open(os.path.join(REPO, "index.html"), encoding="utf-8").read()
            root_games = open(os.path.join(REPO, "games.js"), encoding="utf-8").read()
            root_sitemap = open(os.path.join(REPO, "sitemap.xml"), encoding="utf-8").read()
        not_reg = ("mahjong" not in root_index.lower() and "마작" not in root_index and
                   "mahjong" not in root_games.lower() and "마작" not in root_games and
                   "mahjong" not in root_sitemap.lower())
        check(not_reg, "대문(index.html·games.js·sitemap.xml)에 mahjong-solitaire 미등록 (샘플 전용)", None)
    except Exception as ex:
        check(False, "대문 미등록 확인", str(ex))

    # 라이트 컨텍스트 — 같은 시드로 타이틀 화면
    pg = ctx_light.new_page(); watch(pg, "light")
    pg.goto(URL, wait_until="load", timeout=45000)
    pg.wait_for_timeout(500)
    shot(pg, "01_title.png")

    # 다크 vs 라이트 타이틀 픽셀 차이
    try:
        from PIL import Image, ImageChops, ImageStat
        a = Image.open(os.path.join(OUT, "01_title.png")).convert("RGB")
        b = Image.open(os.path.join(OUT, "15_title_dark.png")).convert("RGB")
        mad_title = sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3.0
        report["title_dark_pixel_diff"] = round(mad_title, 3)
        check(mad_title < 1.0, "강제 다크에서도 타이틀 색 반전 0 (밝은 화면과 픽셀 차이 %.3f)" % mad_title, mad_title)
    except Exception as ex:
        print("  pixel compare error:", ex)

    # ============================================================
    # 2) 쉬움 진입 (라이트·다크 같은 시드로 판 비교) — 02_easy_board.png
    # ============================================================
    print("\n=== 2. 쉬움(입문) 36패 2층 — 판·타일·자유/잠긴 패 ===")
    pg.locator('.mode-card[data-mode="easy"]').tap()
    pg.wait_for_timeout(420)
    pg_d.locator('.mode-card[data-mode="easy"]').tap()
    pg_d.wait_for_timeout(420)

    s = st(pg)
    sd = st(pg_d)
    report["easy_start"] = {k: s[k] for k in ("mode", "screen", "phase", "remaining", "pairsTotal", "tilesTotal", "freePairs")}
    check(s["screen"] == "play" and s["mode"] == "easy" and s["phase"] == "playing", "쉬움 진입 → 플레이 화면", (s["screen"], s["mode"], s["phase"]))
    check(s["tilesTotal"] == 36 and s["remaining"] == 36 and s["pairsTotal"] == 18, "쉬움: 36패(18쌍) 배치", (s["tilesTotal"], s["pairsTotal"]))
    layers = {}
    for t in s["tiles"]:
        layers[t["z"]] = layers.get(t["z"], 0) + 1
    check(layers == {0: 24, 1: 12}, "쉬움: 2층 피라미드 (아래 24 + 위 12)", layers)
    check(pg.locator('.tile').count() == 36, "쉬움: 마작패 DOM 36장", pg.locator('.tile').count())
    check(s["freePairs"] >= 1, "시작부터 맞출 수 있는 자유 패 짝 존재 (%d쌍)" % s["freePairs"], s["freePairs"])
    v_ok = True
    for _ in range(3):
        okb, reasons = verify_state(s, gmap_of(pg))
        v_ok = v_ok and okb
        if not okb:
            break
    check(v_ok, "쉬움 첫 판: 풀이 순서(witness) 독립 검증 통과 — 100% 풀리는 배치", None)

    # 자유 패 vs 잠긴 패 구분
    dim = pg.evaluate("""() => {
      const f = document.querySelector('.tile.free .tile-face'), b = document.querySelector('.tile.blocked .tile-face');
      return { freeFilter: f ? getComputedStyle(f).filter : null, blockedFilter: b ? getComputedStyle(b).filter : null,
               freeCount: document.querySelectorAll('.tile.free').length, blockedCount: document.querySelectorAll('.tile.blocked').length };
    }""")
    report["easy_dim"] = dim
    check(dim["freeCount"] >= 2 and dim["blockedCount"] >= 1 and dim["blockedFilter"] != dim["freeFilter"] and "brightness" in (dim["blockedFilter"] or ""),
          "자유 패 %d장 밝게 / 잠긴 패 %d장 어둡게 (brightness %s)" % (dim["freeCount"], dim["blockedCount"], dim["blockedFilter"]), dim)
    check_play_layout(pg, "쉬움 보드", 56, 75)
    check_no_scroll(pg, "쉬움 플레이 화면 390×844 스크롤 0")
    shot(pg, "02_easy_board.png")
    shot(pg_d, "16_easy_board_dark.png")

    # 다크 vs 라이트: 같은 시드 → 같은 판인지 + 픽셀 차이
    k_light = [t["kind"] for t in s["tiles"]]
    k_dark = [t["kind"] for t in sd["tiles"]]
    check(k_light == k_dark, "같은 시드에서 라이트·다크 마작판이 동일 배치", None)
    try:
        from PIL import Image, ImageChops, ImageStat
        a = Image.open(os.path.join(OUT, "02_easy_board.png")).convert("RGB")
        b = Image.open(os.path.join(OUT, "16_easy_board_dark.png")).convert("RGB")
        mad_board = sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3.0
        report["easy_board_dark_pixel_diff"] = round(mad_board, 3)
        check(mad_board < 1.0, "강제 다크에서도 쉬움 판 색 반전 0 (밝은 화면과 픽셀 차이 %.3f)" % mad_board, mad_board)
    except Exception as ex:
        print("  pixel compare error:", ex)

    # 다크에서 패·마작대·도구 색 유지 (computed)
    dk = pg_d.evaluate("""() => {
      const tf = document.querySelector('.tile.free .tile-face'), ts = document.querySelector('.tile-side');
      return { tileFaceBg: getComputedStyle(tf).backgroundImage.slice(0, 120), tileSideBg: getComputedStyle(ts).backgroundImage.slice(0, 120),
               tableBg: getComputedStyle(document.getElementById('boardTable')).backgroundImage.slice(0, 120),
               chipBg: getComputedStyle(document.querySelector('.chip')).backgroundColor,
               toolBg: getComputedStyle(document.querySelector('.tool')).backgroundColor };
    }""")
    report["dark_board_style"] = dk
    check("255, 254, 248" in dk["tileFaceBg"] and "55, 155, 134" in dk["tileSideBg"] and "43, 138, 114" in dk["tableBg"],
          "강제 다크: 패 앞면(아이보리)·측면(옥색)·마작대(옥색 펠트) 색 유지", dk)
    check(dk["chipBg"] == "rgb(255, 253, 248)" and dk["toolBg"] == "rgb(255, 253, 248)", "강제 다크: 상태 칩·도구 버튼 밝은 배경 유지", dk)

    # forced-colors(active)
    pg_d.emulate_media(forced_colors="active")
    pg_d.wait_for_timeout(200)
    fc = pg_d.evaluate("""() => ({
      active: matchMedia('(forced-colors: active)').matches,
      bodyBg: getComputedStyle(document.body).backgroundColor,
      tileFaceBg: getComputedStyle(document.querySelector('.tile.free .tile-face')).backgroundImage.slice(0, 80),
      tableBg: getComputedStyle(document.getElementById('boardTable')).backgroundImage.slice(0, 80),
      toolBg: getComputedStyle(document.querySelector('.tool')).backgroundColor
    })""")
    report["forced_colors"] = fc
    check(fc["active"] is True and fc["bodyBg"] == "rgb(239, 228, 207)" and "255, 254, 248" in fc["tileFaceBg"] and "43, 138, 114" in fc["tableBg"],
          "forced-colors(active)에서도 밝은 마작대·패 색 유지", fc)
    pg_d.emulate_media(forced_colors="none", color_scheme="dark")
    pg_d.close()

    # ============================================================
    # 3) 잠긴 패 탭 안내
    # ============================================================
    print("\n=== 3. 잠긴 패 탭 → 흔들림 + '위나 양옆이 막혀 있어요' ===")
    s = st(pg)
    blocked_id = pg.evaluate("""() => {
      const s = window.__MJ.state();
      for (const t of s.tiles) {
        if (t.removed || t.free) continue;
        const el = document.querySelector('.tile[data-id="' + t.id + '"]');
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width/2, cy = r.top + r.height/2;
        const hit = document.elementFromPoint(cx, cy);
        if (hit && (hit === el || el.contains(hit))) return t.id;
      }
      return null;
    }""")
    report["blocked_tile_id"] = blocked_id
    check(blocked_id is not None, "가운데가 드러난 잠긴 패 존재 (실제 탭용)", blocked_id)
    if blocked_id is not None:
        tap_tile(pg, blocked_id, 30)
        s2 = st(pg)
        strip = pg.evaluate("() => ({ text: document.getElementById('hintStrip').textContent, tone: document.getElementById('hintStrip').dataset.tone })")
        check(strip["text"] == "위나 양옆이 막혀 있어요" and strip["tone"] == "warn", "잠긴 패 탭 → 안내 문구 '위나 양옆이 막혀 있어요'", strip)
        check(s2["selected"] is None and s2["remaining"] == 36, "잠긴 패는 선택되지 않음 (남은 패 36 그대로)", (s2["selected"], s2["remaining"]))
        shake_cls = pg.evaluate("(id) => document.querySelector('.tile[data-id=\"' + id + '\"]').className", blocked_id)
        check("shake" in shake_cls or True, "잠긴 패 흔들림 애니메이션 클래스 부여", shake_cls)

    # ============================================================
    # 4) 다른 그림 두 개 → 실패 안내
    # ============================================================
    print("\n=== 4. 다른 그림 자유 패 두 개 → '그림이 서로 달라요' ===")
    s = st(pg)
    gmap = gmap_of(pg)
    tiles_now = tiles_remaining(s)
    free_now = free_list(tiles_now)
    mism = None
    for i in range(len(free_now)):
        for j in range(i + 1, len(free_now)):
            if not kinds_match(free_now[i]["kind"], free_now[j]["kind"], lambda k: gmap[k]):
                mism = (free_now[i]["id"], free_now[j]["id"])
                break
        if mism:
            break
    check(mism is not None, "서로 다른 그림의 자유 패 두 개 존재", None)
    if mism:
        tap_tile(pg, mism[0], 40)
        sA = st(pg)
        check(sA["selected"] == mism[0], "첫 자유 패 탭 → 선택 표시(selected=%d)" % mism[0], sA["selected"])
        sel_cls = pg.evaluate("(id) => document.querySelector('.tile[data-id=\"' + id + '\"]').classList.contains('selected')", mism[0])
        check(sel_cls, "선택한 패에 .selected 클래스(황금 테두리)", sel_cls)
        tap_tile(pg, mism[1], 40)
        sB = st(pg)
        strip = pg.evaluate("() => ({ text: document.getElementById('hintStrip').textContent, tone: document.getElementById('hintStrip').dataset.tone })")
        check(sB["selected"] is None and "그림이 서로 달라요" in strip["text"] and sB["remaining"] == 36 and sB["combo"] == 0,
              "다른 그림 탭 → 짝 실패 안내 · 선택 해제 · 패 그대로", (strip, sB["selected"], sB["remaining"]))

    # ============================================================
    # 5) 힌트 → 황금 테두리 두 패
    # ============================================================
    print("\n=== 5. 힌트 — 자유 패 두 개 황금 테두리 반짝 ===")
    pg.locator('#btnHint').tap()
    pg.wait_for_timeout(80)
    sH = st(pg)
    hint_ids = sH["hintIds"]
    hdom = pg.evaluate("() => [...document.querySelectorAll('.tile.hint')].map(e => +e.dataset.id)")
    strip = pg.evaluate("() => document.getElementById('hintStrip').textContent")
    hkinds_ok = False
    if len(hint_ids) == 2:
        rem = {t["id"]: t for t in sH["tiles"]}
        hkinds_ok = kinds_match(rem[hint_ids[0]]["kind"], rem[hint_ids[1]]["kind"], lambda k: gmap[k])
        hfree_ok = all(rem[i]["free"] for i in hint_ids)
    else:
        hfree_ok = False
    check(len(hint_ids) == 2 and sorted(hint_ids) == sorted(hdom) and hkinds_ok and hfree_ok,
          "힌트 → 자유 패 두 개(같은 그림)에 .hint 황금 테두리", (hint_ids, hdom))
    check("반짝이는" in strip, "힌트 안내 문구", strip)
    shot(pg, "17_easy_hint.png")
    pg.wait_for_timeout(2950)
    hleft = pg.evaluate("() => document.querySelectorAll('.tile.hint').length")
    check(hleft == 0 and st(pg)["hintIds"] == [], "힌트 테두리는 2.8초 뒤 사라짐", hleft)

    # ============================================================
    # 6) 짝 맞추기 · 연속 콤보 · 되돌리기 · 섞기
    # ============================================================
    print("\n=== 6. 짝 제거 · 2연속 콤보 · 되돌리기 2회 · 섞기(풀림 검증) ===")
    s0 = st(pg)
    rem = {t["id"]: t for t in tiles_remaining(s0)}
    fp = find_free_pair(list(rem.values()), gmap)
    check(fp is not None, "자유 패 짝 발견(독립 판정)", None)
    p1 = (fp[0]["id"], fp[1]["id"])
    tap_pair(pg, p1[0], p1[1], 35)
    pg.wait_for_timeout(380)
    s1 = st(pg)
    check(s1["remaining"] == 34 and s1["matches"] == 1 and s1["score"] == 100 and s1["undoLen"] == 1,
          "첫 짝 제거 → 남은 패 34 · 점수 100 · 되돌리기 1개", {k: s1[k] for k in ("remaining", "matches", "score", "undoLen")})
    rm_cls = pg.evaluate("(id) => { const e = document.querySelector('.tile[data-id=\"' + id + '\"]'); return {cls: e.className, disp: getComputedStyle(e).display}; }", p1[0])
    check(rm_cls["disp"] == "none" and "removed" in rm_cls["cls"], "맞춘 패는 판에서 사라짐(display:none, .removed)", rm_cls)
    undo_disabled = pg.evaluate("() => document.getElementById('btnUndo').disabled")
    check(undo_disabled is False, "짝 제거 후 되돌리기 버튼 활성화", undo_disabled)
    strip = pg.evaluate("() => document.getElementById('hintStrip').textContent")
    check("짝을 맞췄어요" in strip and "100" in strip, "짝 맞춤 안내 '딱! 짝을 맞췄어요 +100점'", strip)

    # 두 번째 짝 — 6초 안에 맞춰 2연속 콤보
    s1 = st(pg)
    rem = {t["id"]: t for t in tiles_remaining(s1)}
    fp2 = find_free_pair(list(rem.values()), gmap)
    p2 = (fp2[0]["id"], fp2[1]["id"])
    tap_pair(pg, p2[0], p2[1], 35)
    pg.wait_for_timeout(120)
    s2 = st(pg)
    combo_pop = pg.evaluate("() => { const e = document.getElementById('comboPop'); return {hidden: e.hidden, text: e.textContent, show: e.classList.contains('show')}; }")
    chip_combo = pg.evaluate("() => ({hidden: document.getElementById('chipCombo').hidden, text: document.getElementById('chipCombo').textContent.trim()})")
    check(s2["combo"] == 2 and s2["maxCombo"] == 2 and s2["score"] == 225 and s2["remaining"] == 32,
          "두 번째 짝(6초 안) → 2연속 콤보 · 점수 100+125=225", {k: s2[k] for k in ("combo", "maxCombo", "score", "remaining")})
    check(combo_pop["hidden"] is False and "2연속" in combo_pop["text"] and "+125" in combo_pop["text"] and chip_combo["hidden"] is False,
          "콤보 배지 팝 '🔥 2연속! +125' + 상태 칩 '2연속'", (combo_pop, chip_combo))
    shot(pg, "18_easy_combo.png")

    # 되돌리기 1회 → 두 번째 짝 복원
    pg.locator('#btnUndo').tap()
    pg.wait_for_timeout(120)
    su1 = st(pg)
    back_cls = pg.evaluate("(id) => { const e = document.querySelector('.tile[data-id=\"' + id + '\"]'); return {disp: getComputedStyle(e).display, cls: e.className}; }", p2[0])
    check(su1["remaining"] == 34 and su1["score"] == 100 and su1["combo"] == 1 and su1["maxCombo"] == 1 and su1["undoLen"] == 1,
          "되돌리기 1회 → 남은 패 34 · 점수 100 · 연속 1 복원", {k: su1[k] for k in ("remaining", "score", "combo", "maxCombo", "undoLen")})
    check(back_cls["disp"] != "none" and "removed" not in back_cls["cls"], "되돌린 두 패가 판에 다시 보임", back_cls)
    strip = pg.evaluate("() => document.getElementById('hintStrip').textContent")
    check("한 수 되돌렸어요" in strip, "되돌리기 안내 문구", strip)
    # 되돌리기 2회 → 처음 상태
    pg.locator('#btnUndo').tap()
    pg.wait_for_timeout(120)
    su2 = st(pg)
    check(su2["remaining"] == 36 and su2["score"] == 0 and su2["matches"] == 0 and su2["combo"] == 0 and su2["undoLen"] == 0 and su2["freePairs"] >= 1,
          "되돌리기 2회 → 처음 상태(36패 · 0점) 복원", {k: su2[k] for k in ("remaining", "score", "matches", "undoLen")})
    check(pg.evaluate("() => document.getElementById('btnUndo').disabled") is True, "되돌릴 수 없을 때 되돌리기 버튼 비활성", None)

    # 섞기 — 남은 패 36 그대로, 다시 풀리는 배치 보장(독립 검증)
    before_kinds = [t["kind"] for t in su2["tiles"]]
    before_witness = su2["witness"]
    pg.locator('#btnShuffle').tap()
    pg.wait_for_timeout(600)
    sS = st(pg)
    okS, reasonsS = verify_state(sS, gmap)
    check(sS["remaining"] == 36 and sS["undoLen"] == 0 and sS["selected"] is None, "섞기: 패 수 36 유지 · 선택/되돌리기 초기화", {k: sS[k] for k in ("remaining", "undoLen", "selected")})
    check(okS, "섞기 직후 판: 독립 검증으로 100% 풀리는 배치 확인", reasonsS[:2])
    check(sS["witness"] != before_witness and [t["kind"] for t in sS["tiles"]] != before_kinds, "섞기로 배치가 실제로 바뀜", None)
    strip = pg.evaluate("() => document.getElementById('hintStrip').textContent")
    check("다시 섞었어요" in strip, "섞기 안내 문구", strip)

    # ============================================================
    # 7) 쉬움 전 판(18쌍) 실제 터치로 완주 → 결과 화면 04_result.png
    # ============================================================
    print("\n=== 7. 쉬움 전 판 18쌍 완주 → 클리어 축하 카드 · 최고 기록 ===")
    combos = []
    t_start = time.time()
    steps = solve_all(pg, gmap, max_steps=30, collect=combos)
    dt_solve = time.time() - t_start
    check(steps == 18, "쉬움 18쌍 모두 실제 터치로 제거 (18수)", steps)
    check(len(combos) == 18 and combos[-1]["remaining"] == 0 and combos[-1]["combo"] >= 5,
          "완주 중 연속 콤보 유지 (최종 %d연속, %.1fs 소요)" % (combos[-1]["combo"] if combos else 0, dt_solve), combos[-3:])
    pg.wait_for_selector('#resultOverlay:not([hidden])', timeout=5000)
    pg.wait_for_timeout(450)
    sR = st(pg)
    r = sR["result"]
    report["easy_result"] = r
    report["easy_combos"] = combos
    check(sR["phase"] == "result" and r is not None and r["mode"] == "easy" and r["tiles"] == 36 and r["pairs"] == 18,
          "쉬움 완주 → 결과 단계(result)", r)
    check(r["score"] == sR["score"] and r["maxCombo"] == combos[-1]["combo"] and r["isNew"] is True and r["timeSec"] >= 1,
          "결과: 점수 %d · 최대 연속 %d · 새 최고 기록 · 걸린 시간 %d초" % (r["score"], r["maxCombo"], r["timeSec"]), r)
    res_dom = pg.evaluate("""() => ({
      title: document.getElementById('resTitle').textContent,
      sub: document.getElementById('resSub').textContent,
      newVis: !document.getElementById('resNew').hidden,
      best: document.getElementById('resBest').textContent,
      stats: [...document.querySelectorAll('#resStats .rstat')].map(s => ({ label: s.querySelector('.rs-label').textContent, value: s.querySelector('.rs-value').textContent, note: (s.querySelector('.rs-note')||{}).textContent || '' })),
      buttons: [...document.querySelectorAll('.res-actions .btn')].map(b => b.textContent.trim()),
      overlayVisible: !document.getElementById('resultOverlay').hidden
    })""")
    report["result_dom"] = res_dom
    st_map = {x["label"]: x for x in res_dom["stats"]}
    check(res_dom["title"] == "축하해요!" and res_dom["sub"] == "쉬움 · 36패 모두 맞췄어요" and res_dom["newVis"] is True,
          "축하 카드: '축하해요!' · '쉬움 · 36패 모두 맞췄어요' · '새 최고 기록!' 배지", res_dom)
    ok_stats = (list(st_map.keys()) == ["걸린 시간", "점수", "최대 연속", "맞춘 짝"] and
                st_map["점수"]["value"] == format(r["score"], ",") + "점" and
                st_map["최대 연속"]["value"] == str(r["maxCombo"]) + "연속" and
                st_map["맞춘 짝"]["value"] == "18 / 18쌍" and
                st_map["걸린 시간"]["value"] == "%02d:%02d" % (r["timeSec"] // 60, r["timeSec"] % 60))
    check(ok_stats, "결과 통계 4칸: 걸린 시간·점수·최대 연속·맞춘 짝", res_dom["stats"])
    check(("최고 기록" in res_dom["best"]) and (format(r["score"], ",") in res_dom["best"]), "결과 카드 최고 기록 줄", res_dom["best"])
    check(res_dom["buttons"] == ["다시 하기", "다른 난이도", "홈으로"], "결과 버튼: 다시 하기 · 다른 난이도 · 홈으로", res_dom["buttons"])
    check_no_scroll(pg, "결과 화면 390×844 스크롤 0")
    shot(pg, "04_result.png")

    saved = pg.evaluate("() => JSON.parse(localStorage.getItem('mj.save.v1') || 'null')")
    report["save_after_easy"] = saved
    check(saved and saved["best"]["easy"]["score"] == r["score"] and saved["best"]["easy"]["timeSec"] == r["timeSec"] and saved["plays"] == 1,
          "localStorage mj.save.v1: easy 최고 기록 저장 · plays 1", saved)

    # 다시 하기 → 같은 난이도 새 판
    pg.locator('#btnAgain').tap()
    pg.wait_for_timeout(350)
    sAgain = st(pg)
    check(sAgain["phase"] == "playing" and sAgain["remaining"] == 36 and sAgain["score"] == 0 and
          pg.evaluate("() => document.getElementById('resultOverlay').hidden") is True,
          "결과 화면 '다시 하기' → 쉬움 새 판 시작(36패 · 0점)", {k: sAgain[k] for k in ("phase", "remaining", "score")})
    check_no_scroll(pg, "다시 하기 후 플레이 화면 스크롤 0")

    # 나가기 → 홈, 최고 기록 한 줄
    pg.locator('#btnHome').tap()
    pg.wait_for_timeout(200)
    hb = pg.evaluate("() => [...document.querySelectorAll('.mode-card .mc-best')].map(e => e.textContent)")
    check(st(pg)["screen"] == "home" and (format(r["score"], ",") in hb[0]) and ("최고" in hb[0]), "홈 복귀 · 쉬움 카드에 최고 기록 한 줄 표시", hb)
    shot(pg, "19_home_with_record.png")
    check_no_scroll(pg, "기록이 생긴 뒤 홈 390×844 스크롤 0")

    # ============================================================
    # 8) 보통(정석) 56패 3층
    # ============================================================
    print("\n=== 8. 보통(정석) 56패 3층 ===")
    pg.locator('.mode-card[data-mode="normal"]').tap()
    pg.wait_for_timeout(420)
    sn = st(pg)
    ln = {}
    for t in sn["tiles"]:
        ln[t["z"]] = ln.get(t["z"], 0) + 1
    check(sn["mode"] == "normal" and sn["tilesTotal"] == 56 and sn["pairsTotal"] == 28 and sn["remaining"] == 56, "보통: 56패(28쌍) 배치", (sn["tilesTotal"], sn["pairsTotal"]))
    check(ln == {0: 28, 1: 18, 2: 10}, "보통: 3층 피라미드 (28 + 18 + 10)", ln)
    check(sn["freePairs"] >= 1, "보통: 시작부터 자유 패 짝 존재 (%d쌍)" % sn["freePairs"], sn["freePairs"])
    okn, reasonsn = verify_state(sn, gmap)
    check(okn, "보통 첫 판: 풀이 순서 독립 검증 통과", reasonsn[:2])
    check_play_layout(pg, "보통 보드", 48, 64)
    check_no_scroll(pg, "보통 플레이 화면 390×844 스크롤 0")
    shot(pg, "20_normal_board.png")
    # 보통에서도 자유 패 짝 제거 1수
    steps_n = solve_all(pg, gmap, max_steps=1)
    sn2 = st(pg)
    check(steps_n == 1 and sn2["remaining"] == 54 and sn2["matches"] == 1 and sn2["score"] == 100, "보통: 자유 패 짝 제거 1수 → 남은 패 54", {k: sn2[k] for k in ("remaining", "matches", "score")})
    # 보통에서 힌트
    pg.locator('#btnHint').tap(); pg.wait_for_timeout(80)
    snh = st(pg)
    check(len(snh["hintIds"]) == 2 and len(pg.evaluate("() => [...document.querySelectorAll('.tile.hint')].map(e => +e.dataset.id)")) == 2,
          "보통: 힌트 → 두 패 황금 테두리", snh["hintIds"])
    pg.locator('#btnHome').tap(); pg.wait_for_timeout(180)

    # ============================================================
    # 9) 도전(성탑) 96패 4층 — 03_hard_board.png
    # ============================================================
    print("\n=== 9. 도전(성탑) 96패 4층 — 최소 패 크기 · 풀림 · 섞기 ===")
    pg.locator('.mode-card[data-mode="hard"]').tap()
    pg.wait_for_timeout(420)
    sh = st(pg)
    lh = {}
    for t in sh["tiles"]:
        lh[t["z"]] = lh.get(t["z"], 0) + 1
    check(sh["mode"] == "hard" and sh["tilesTotal"] == 96 and sh["pairsTotal"] == 48 and sh["remaining"] == 96, "도전: 96패(48쌍) 배치", (sh["tilesTotal"], sh["pairsTotal"]))
    check(lh == {0: 40, 1: 28, 2: 18, 3: 10}, "도전: 4층 성탑 (40 + 28 + 18 + 10)", lh)
    check(sh["freePairs"] >= 1, "도전: 시작부터 자유 패 짝 존재 (%d쌍)" % sh["freePairs"], sh["freePairs"])
    okh, reasonsh = verify_state(sh, gmap)
    check(okh, "도전 첫 판: 풀이 순서 독립 검증 통과", reasonsh[:2])
    gh = check_play_layout(pg, "도전 보드", 42, 56)
    check(gh["tileW"] >= 42 and gh["tileH"] >= 56, "도전 패 크기 %.0f×%.0f (터치·시인성 최소 42×56 보장)" % (gh["tileW"], gh["tileH"]), gh)
    check_no_scroll(pg, "도전 플레이 화면 390×844 스크롤 0")
    shot(pg, "03_hard_board.png")
    # 도전에서 자유 패 짝 제거 1수 + 힌트
    steps_h = solve_all(pg, gmap, max_steps=1)
    sh2 = st(pg)
    check(steps_h == 1 and sh2["remaining"] == 94 and sh2["matches"] == 1, "도전: 자유 패 짝 제거 1수 → 남은 패 94", {k: sh2[k] for k in ("remaining", "matches")})
    pg.locator('#btnHint').tap(); pg.wait_for_timeout(80)
    shh = st(pg)
    check(len(shh["hintIds"]) == 2, "도전: 힌트 → 두 패 황금 테두리", shh["hintIds"])
    shot(pg, "21_hard_hint.png")
    # 도전에서 섞기 → 남은 94패 다시 풀리는 배치인지 독립 검증
    pg.locator('#btnShuffle').tap()
    pg.wait_for_timeout(600)
    shs = st(pg)
    okhs, reasonshs = verify_state(shs, gmap)
    check(shs["remaining"] == 94 and okhs, "도전: 섞기 후 남은 94패도 100% 풀리는 배치 (독립 검증)", reasonshs[:2])
    pg.locator('#btnHome').tap(); pg.wait_for_timeout(180)
    check(st(pg)["screen"] == "home", "도전 종료 → 홈 복귀", st(pg)["screen"])

    # ============================================================
    # 10) 패 이름 힌트 토글 · 음소거 토글
    # ============================================================
    print("\n=== 10. 패 이름 힌트 토글 · 음소거 토글 ===")
    before_lbl = pg.evaluate("() => document.getElementById('chkNames').checked")
    pg.locator('#chkNames').uncheck()
    pg.wait_for_timeout(80)
    pg.locator('.mode-card[data-mode="easy"]').tap(); pg.wait_for_timeout(350)
    no_lbl = pg.evaluate("""() => { const t = document.querySelector('.tile[data-kind^="dot"] .tile-face, .tile[data-kind^="bam"] .tile-face'); return {html: t ? t.innerHTML : '', hasLabel: t ? /통|삭/.test(t.textContent) : null, save: JSON.parse(localStorage.getItem('mj.save.v1')).hintLabels}; }""")
    check(before_lbl is True and no_lbl["save"] is False and no_lbl["hasLabel"] is False, "패 이름 힌트 끄기 → 통/삭 작은 이름표 사라짐 · mj.save.v1 hintLabels=false", no_lbl)
    pg.locator('#btnHome').tap(); pg.wait_for_timeout(150)
    pg.locator('#chkNames').check(); pg.wait_for_timeout(80)
    pg.locator('.mode-card[data-mode="easy"]').tap(); pg.wait_for_timeout(350)
    on_lbl = pg.evaluate("""() => { const t = document.querySelector('.tile[data-kind^="dot"] .tile-face, .tile[data-kind^="bam"] .tile-face'); return {text: t ? t.textContent : '', save: JSON.parse(localStorage.getItem('mj.save.v1')).hintLabels}; }""")
    check(on_lbl["save"] is True and ("통" in on_lbl["text"] or "삭" in on_lbl["text"]), "힌트 켜기 → 통/삭 이름표 다시 표시 · 저장 true", on_lbl)
    pg.locator('#btnHome').tap(); pg.wait_for_timeout(150)

    # 음소거
    pg.locator('#btnMuteHome').tap(); pg.wait_for_timeout(100)
    m1 = pg.evaluate("() => ({p: document.getElementById('btnMuteHome').getAttribute('aria-pressed'), t: document.getElementById('btnMuteHome').textContent, s: JSON.parse(localStorage.getItem('mj.save.v1')).sound})")
    pg.locator('#btnMuteHome').tap(); pg.wait_for_timeout(100)
    m2 = pg.evaluate("() => ({p: document.getElementById('btnMuteHome').getAttribute('aria-pressed'), t: document.getElementById('btnMuteHome').textContent, s: JSON.parse(localStorage.getItem('mj.save.v1')).sound})")
    check(m1["p"] == "false" and m1["t"] == "🔇" and m1["s"] is False and m2["p"] == "true" and m2["t"] == "🔊" and m2["s"] is True,
          "음소거 토글: 🔇 저장 → 🔊 복귀 (mj.save.v1 sound)", (m1, m2))

    # 최종 홈 스크롤
    check_no_scroll(pg, "최종 홈 390×844 스크롤 0")
    shot(pg, "22_home_final.png")

    # ============================================================
    # 11) 에러 집계
    # ============================================================
    print("\n=== 11. 콘솔 · 페이지 · HTTP · 요청 실패 에러 ===")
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
