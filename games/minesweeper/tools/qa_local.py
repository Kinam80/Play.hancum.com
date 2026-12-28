#!/usr/bin/env python3
"""지뢰찾기 — 390×844 모바일 Playwright QA (로컬 서버 / 라이브 공용)

사용:
  python3 games/minesweeper/tools/qa_local.py                      # 로컬 http://127.0.0.1:8983/games/minesweeper/
  python3 games/minesweeper/tools/qa_local.py live                 # https://play.hancum.com/games/minesweeper/
  python3 games/minesweeper/tools/qa_local.py live outdir

검사:
  - 타이틀: noindex/nofollow · 다크 모드 3중 방어(meta/CSS/계산값) · 390×844 스크롤 0 · 가로 넘침 0 · 이미지 0장 · hancum-track 연결
  - 강제 다크(--force-dark-mode + color_scheme=dark): 라이트/다크 픽셀 차이 (홈·오늘의 판 첫 클릭 후)
  - 홈: 오늘의 판 + 초급/중급/고급/오늘의 판 4버튼 · 하는 법 3줄
  - 초급 시작 → 첫 클릭 안전(3×3 지뢰 0·열림) · 추측 없는 판 배지/문구 · 타이머 시작
  - 깃발 모드 탭: 깃발 → 물음표 → 없음 · 남은 지뢰 카운터 · SVG 아이콘
  - 길게 누르기(320ms): 깃발 꽂힘 + navigator.vibrate(25) + 손 뗄 때 발굴 오클릭 0 (실제 칸 안 열림)
  - 코드(Chording): 깃발 부족 → 안내 / 깃발 수 == 숫자 → 주변 안전 칸 동시 오픈
  - 힌트: 안전 칸 1곳 하이라이트 · 사용 횟수 차감 · 소진 시 안내/비활성
  - 얼굴 리셋(새 판) · 자동 저장 → 새로고침 → 이어하기 · 음소거 유지
  - 승리 → 결과 모달(시간·모드·힌트·판 종류·최고 기록) · 도전장 공유(클립보드) · 최고 기록 저장
  - 패배 → 지뢰 공개(boom/shown-mine) · 결과 모달(공유 숨김) · 다시 도전
  - 중급 12×16·고급 14×22 한 화면 핏(스크롤 0·가로 넘침 0·터치 칸 크기) · 오늘의 판 KST 날짜 시드 결정성
  - 콘솔/페이지/HTTP 에러 0
스크린샷(기본 /workspace/work/daily_games_20261228): minesweeper_title.png, minesweeper_play.png, minesweeper_chord_flag.png, minesweeper_result.png ...
"""
import os, sys, json, time, threading, http.server, socketserver
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops, ImageStat

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8983
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else "/workspace/work/daily_games_20261228"
os.makedirs(OUT, exist_ok=True)
TAG = "live_" if LIVE else ""
URL = ("https://play.hancum.com/games/minesweeper/?notrack=1&v=%d" % int(time.time())) if LIVE else ("http://127.0.0.1:%d/games/minesweeper/?qa=1" % PORT)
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


def img_diff(a, b):
    ia, ib = Image.open(a).convert("RGB"), Image.open(b).convert("RGB")
    if ia.size != ib.size:
        return 999.0
    d = ImageChops.difference(ia, ib)
    st = ImageStat.Stat(d)
    return sum(st.mean) / 3.0


def attach_logs(pg, bag):
    def on_console(m):
        if m.type == "error":
            txt = m.text
            loc = (m.location or {}).get("url", "")
            rec = {"kind": "console", "text": txt, "url": loc}
            if "api.hancum.com" in txt or "api.hancum.com" in loc or "abacus" in txt.lower():
                bag["external"].append(rec)
            else:
                bag["errors"].append(rec)
    def on_pageerror(e):
        bag["errors"].append({"kind": "pageerror", "text": str(e)})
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
      const iw = window.innerWidth;
      const bad = [];
      document.querySelectorAll('*').forEach(e => {
        const r = e.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          if (r.right > iw + 0.5 || r.left < -0.5) bad.push((e.id || e.className || e.tagName).toString().slice(0, 40) + ':' + Math.round(r.left) + '..' + Math.round(r.right));
        }
      });
      return { sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, bw: document.body.scrollWidth, iw: window.innerWidth, ih: window.innerHeight, bad: bad.slice(0, 8) };
    }"""


def layout_ok(pg, label, allow_scroll=False):
    m = pg.evaluate(overflow_js())
    if not allow_scroll:
        check(m["sh"] <= m["ih"] + 1, label + ": 세로 스크롤 0 (scrollHeight " + str(m["sh"]) + " ≤ " + str(m["ih"]) + ")", m)
    check(m["sw"] <= m["iw"] and not m["bad"], label + ": 가로 넘침 0 (scrollWidth " + str(m["sw"]) + " = " + str(m["iw"]) + ")", m)


def cell_center(pg, idx):
    box = pg.locator('.cell[data-idx="%d"]' % idx).bounding_box()
    return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2


def click_cell(pg, idx, wait=140):
    pg.locator('.cell[data-idx="%d"]' % idx).click()
    pg.wait_for_timeout(wait)


def long_press(pg, idx, hold=430, wait=220):
    x, y = cell_center(pg, idx)
    pg.mouse.move(x, y)
    pg.mouse.down()
    pg.wait_for_timeout(hold)
    mid = pg.evaluate("__ms.info()")
    mid_cell = pg.evaluate("__ms.cellInfo(%d)" % idx)
    pg.mouse.up()
    pg.wait_for_timeout(wait)
    after = pg.evaluate("__ms.info()")
    after_cell = pg.evaluate("__ms.cellInfo(%d)" % idx)
    return mid, mid_cell, after, after_cell


def find_chordable(pg):
    """열린 숫자 칸 중 '닫힌 지뢰 이웃 ≥ 1 · 닫힌 안전 이웃 ≥ 1 · 깃발 이웃 0' 인 칸"""
    return pg.evaluate("""() => {
      const E = window.MinesweeperEngine, s = __ms.state(); if (!s || !s.started) return null;
      for (let i = 0; i < s.rows * s.cols; i++) {
        if (!s.revealed[i] || s.adj[i] === 0) continue;
        const nb = E.neighbors(i, s.rows, s.cols);
        const flagged = nb.filter(n => !s.revealed[n] && s.flags[n] === 1).length;
        const mines = nb.filter(n => !s.revealed[n] && s.mine[n] && s.flags[n] !== 1);
        const safe = nb.filter(n => !s.revealed[n] && !s.mine[n] && s.flags[n] === 0);
        if (flagged === 0 && mines.length >= 1 && safe.length >= 1) return { i, mines, safe, adj: s.adj[i] };
      }
      return null;
    }""")


with sync_playwright() as p:
    print("== 1) 라이트 모드 · 홈 ==")
    b = p.chromium.launch(env=ENV)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    ctx.add_init_script("window.__vib = []; try { navigator.vibrate = function(p){ window.__vib.push(p); return true; }; } catch(e) {}")
    pg = ctx.new_page()
    bag = {"errors": [], "external": []}
    attach_logs(pg, bag)
    resp = pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(650)
    if resp is not None:
        check(resp.status == 200, "문서 HTTP 200", resp.status)

    title = pg.title()
    check("지뢰찾기" in title, "타이틀에 '지뢰찾기' 포함", title)
    check(pg.get_attribute('meta[name="robots"]', "content") == "noindex, nofollow", "meta robots noindex, nofollow")
    check(pg.get_attribute('meta[name="color-scheme"]', "content") == "light only", "meta color-scheme light only")
    check(pg.get_attribute('meta[name="supported-color-schemes"]', "content") == "light", "meta supported-color-schemes light")
    st = pg.evaluate("""() => {
      const h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body);
      return { cs: h.colorScheme, fca: b.forcedColorAdjust || b.webkitForcedColorAdjust, bg: b.backgroundColor, color: b.color,
               track: !!Array.from(document.scripts).find(s => s.src.includes('hancum-track.js')),
               imgs: document.querySelectorAll('img').length,
               exit: (document.querySelector('#screenHome a.portal-exit') || {}).getAttribute ? document.querySelector('#screenHome a.portal-exit').getAttribute('href') : null,
               exitTxt: (document.querySelector('#screenHome a.portal-exit') || {}).innerText || '',
               pill: (document.querySelector('#screenHome .sample-pill') || {}).innerText || '',
               daily: (document.getElementById('dailyDate') || {}).innerText || '',
               symbols: document.querySelectorAll('svg.svg-defs symbol').length };
    }""")
    check(st["cs"] == "light only" and st["fca"] == "none", "CSS 다크 방어(color-scheme light only · forced-color-adjust none)", st)
    check(st["track"], "hancum-track.js 연결")
    check(st["imgs"] == 0, "이미지 파일 0장 (전부 SVG·CSS)", st["imgs"])
    check(st["exit"] == "../../" and "전체 게임" in st["exitTxt"], "홈 좌상단 '전체 게임' 링크 (../../)", st["exit"])
    check("샘플 체험판" in st["pill"], "샘플 체험판 알약 표시", st["pill"])
    check("10×10" in st["daily"] and "지뢰 14" in st["daily"] and "요일" in st["daily"], "오늘의 판 날짜·규격 표시", st["daily"])
    check(st["symbols"] == 3, "SVG 아이콘 심볼 3종(깃발·지뢰·물음표)", st["symbols"])
    img_home_light = shot(pg, "minesweeper_title.png")
    layout_ok(pg, "홈 390×844")

    for sel in ['.diff-btn[data-key="beginner"]', '.diff-btn[data-key="intermediate"]', '.diff-btn[data-key="expert"]', '.diff-btn[data-key="daily"]', '#btnDaily']:
        check(pg.is_visible(sel), "홈 요소 표시 " + sel)
    check(pg.evaluate("document.getElementById('btnResume').hidden") is True, "처음에는 이어하기 카드 숨김")
    check(len(pg.inner_text(".guide-card").split("\n")) >= 3 and "길게" in pg.inner_text(".guide-card"), "하는 법 3줄 안내(길게 누르기 포함)")

    # ---------- 2) 초급 시작 · 첫 클릭 안전 ----------
    print("== 2) 초급 시작 · 첫 클릭 안전(3×3) · 추측 없는 판 ==")
    pg.click('.diff-btn[data-key="beginner"]')
    pg.wait_for_timeout(380)
    # QA 결정성: 첫 클릭 전에 시드 고정 (초급 · 가운데 칸 40 · 시드 20340418 → 첫 클릭 27칸 열림 · No-Guess · 코드 가능 칸 29)
    qseed = pg.evaluate("__ms.startSeed('beginner', 20340418)")
    pg.wait_for_timeout(220)
    bi = pg.evaluate("__ms.info()")
    check(bi["screen"] == "play" and bi["key"] == "beginner" and bi["started"] is False and bi["rows"] == 9 and bi["cols"] == 9 and bi["mines"] == 10 and qseed == 20340418, "초급 9×9 · 지뢰 10 시작", bi)
    check(bi["hintsLeft"] == 2 and bi["mineLeft"] == 10, "힌트 2 · 남은 지뢰 10", bi)
    check(pg.evaluate("document.querySelectorAll('#board .cell').length") == 81, "초급 판 81칸")
    layout_ok(pg, "초급 시작 390×844")
    cell_w = pg.evaluate("document.querySelector('#board .cell').getBoundingClientRect().width")
    check(cell_w >= 32, "초급 칸 크기 %.1fpx (터치 넉넉 ≥ 32px)" % cell_w, cell_w)

    first = 40  # 가운데 칸
    click_cell(pg, first, 260)
    a = pg.evaluate("__ms.info()")
    zone = pg.evaluate("""(f) => {
      const E = window.MinesweeperEngine, s = __ms.state();
      const z = [f].concat(E.neighbors(f, 9, 9));
      return { len: z.length, safe: z.every(i => s.mine[i] === 0), open: z.every(i => s.revealed[i] === 1), adj0: s.adj[f] === 0,
               flagged: s.flags[f], firstOpenCls: __ms.cellInfo(f).cls, firstTxt: __ms.cellInfo(f).text };
    }""", first)
    check(a["started"] is True and a["over"] is False, "첫 클릭 → 판 생성 · 게임 시작", a)
    check(zone["safe"] and zone["open"] and zone["adj0"] and a["revealed"] >= zone["len"], "첫 클릭 3×3(9칸) 지뢰 0 · 모두 열림 (연 칸 %d)" % a["revealed"], zone)
    check("open" in zone["firstOpenCls"] and zone["firstTxt"] == "", "첫 클릭 칸은 빈 열린 칸", zone)
    check(a["noGuess"] is True and "추측 없는 판" in a["msg"], "추측 없는 판(No-Guess) 생성 + 안내 문구", {"noGuess": a["noGuess"], "msg": a["msg"], "attempts": a["attempts"]})
    check(a["mineLeft"] == 10 and a["flags"] == 0, "남은 지뢰 10 유지", a)
    opened_nums = pg.evaluate("Array.from(document.querySelectorAll('#board .cell.open.n1, #board .cell.open.n2, #board .cell.open.n3, #board .cell.open.n4, #board .cell.open.n5, #board .cell.open.n6')).length")
    check(opened_nums >= 1, "열린 경계 칸에 숫자 표시 (%d칸)" % opened_nums)
    num_color = pg.evaluate("""() => { const el = document.querySelector('#board .cell.open.n1, #board .cell.open.n2, #board .cell.open.n3'); return el ? { cls: el.className, color: getComputedStyle(el).color, bg: getComputedStyle(el).backgroundColor, txt: el.textContent } : null; }""")
    check(num_color and num_color["txt"] in ("1", "2", "3") and num_color["bg"] == "rgb(248, 241, 225)", "열린 칸 = 따뜻한 크림 오목 칸(#f8f1e1) + 고대비 숫자", num_color)
    shot(pg, "minesweeper_play.png")
    pg.wait_for_timeout(1250)
    a2 = pg.evaluate("__ms.info()")
    check(a2["elapsed"] >= 1, "첫 클릭 후 타이머 진행 (elapsed %d)" % a2["elapsed"], a2["elapsed"])
    timer_txt = pg.inner_text("#timerText")
    check(timer_txt.startswith("00:0"), "타이머 표시 00:0x", timer_txt)

    # ---------- 3) 깃발 모드 탭: 깃발 → 물음표 → 없음 ----------
    print("== 3) 깃발 모드 탭 · 카운터 · SVG 아이콘 ==")
    pg.click("#btnFlag")
    pg.wait_for_timeout(130)
    fm = pg.evaluate("({m: __ms.info().mode, ap: document.getElementById('btnFlag').getAttribute('aria-pressed'), on: document.getElementById('btnFlag').classList.contains('is-on')})")
    check(fm["m"] == "flag" and fm["ap"] == "true" and fm["on"], "깃발 모드 전환 (큰 원터치 스위치)", fm)
    safe_list = pg.evaluate("__ms.hiddenSafe()")
    fcell = safe_list[0]
    click_cell(pg, fcell)
    f1 = pg.evaluate("({i: __ms.info(), c: __ms.cellInfo(%d)})" % fcell)
    check(f1["i"]["flags"] == 1 and f1["i"]["mineLeft"] == 9 and "flag" in f1["c"]["cls"] and "i-flag" in f1["c"]["html"], "깃발 모드 탭 → 깃발 꽂힘 · 남은 지뢰 9 · SVG 깃발", f1)
    flag_bg = pg.evaluate("getComputedStyle(document.querySelector('.cell[data-idx=\"%d\"]')).backgroundImage" % fcell)
    check("gradient" in flag_bg, "깃발 칸 입체 타일 배경 유지", flag_bg[:60])
    click_cell(pg, fcell)
    f2 = pg.evaluate("({i: __ms.info(), c: __ms.cellInfo(%d)})" % fcell)
    check(f2["i"]["flags"] == 0 and f2["i"]["mineLeft"] == 10 and "q" in f2["c"]["cls"] and "i-q" in f2["c"]["html"], "깃발 한 번 더 → 물음표 ❓ (카운터 제외)", f2)
    click_cell(pg, fcell)
    f3 = pg.evaluate("({i: __ms.info(), c: __ms.cellInfo(%d)})" % fcell)
    check(f3["i"]["flags"] == 0 and f3["c"]["cls"].strip() == "cell", "물음표 한 번 더 → 깃발 없음", f3)

    # ---------- 4) 길게 눌러 깃발 (320ms) + 오클릭 차단 ----------
    print("== 4) 길게 눌러 깃발(320ms) · 손 뗄 때 발굴 오클릭 0 ==")
    pg.click("#btnDig")
    pg.wait_for_timeout(120)
    lp_idx = pg.evaluate("__ms.hiddenSafe()[1]")
    before_lp = pg.evaluate("({i: __ms.info(), vib: window.__vib.slice()})")
    mid, mid_cell, after, after_cell = long_press(pg, lp_idx)
    vib = pg.evaluate("window.__vib.slice()")
    check(mid["flags"] == before_lp["i"]["flags"] + 1 and "flag" in mid_cell["cls"] and "i-flag" in mid_cell["html"], "발굴 모드에서 320ms 길게 누르기 → 깃발 꽂힘", {"mid": mid["flags"], "cls": mid_cell["cls"]})
    check(25 in vib, "길게 누르기 진동 navigator.vibrate(25)", vib)
    check(after["flags"] == before_lp["i"]["flags"] + 1 and after["revealed"] == before_lp["i"]["revealed"] and "flag" in after_cell["cls"], "손가락을 뗀 뒤에도 발굴 오클릭 0 — 칸이 열리지 않고 깃발 유지", {"flags": after["flags"], "revealed": before_lp["i"]["revealed"], "now": after["revealed"], "cls": after_cell["cls"]})
    # 짧은 탭(발굴 모드)은 정상적으로 열림
    tap_idx = pg.evaluate("__ms.hiddenSafe().find(i => __ms.state().flags[i] === 0)")
    before_tap = pg.evaluate("__ms.info().revealed")
    click_cell(pg, tap_idx, 200)
    after_tap = pg.evaluate("({r: __ms.info().revealed, over: __ms.info().over, cell: __ms.cellInfo(%d)})" % tap_idx)
    check(after_tap["r"] > before_tap and "open" in after_tap["cell"]["cls"], "짧은 탭(발굴 모드) → 칸 열림", {"before": before_tap, "after": after_tap["r"]})

    # ---------- 5) 코드(Chording) + 깃발 화면 스크린샷 ----------
    print("== 5) 코드(Chording): 깃발 부족 → 안내 / 일치 → 주변 동시 오픈 ==")
    # 앞 단계 길게 누르기로 꽂은 안전 칸 깃발은 정리(깃발→물음표→없음)해 코드 검증을 깨끗하게
    stale = pg.evaluate("() => { const s = __ms.state(); const out = []; for (let i = 0; i < s.rows * s.cols; i++) if (s.flags[i] === 1 && !s.mine[i]) out.push(i); return out; }")
    if stale:
        pg.click("#btnFlag"); pg.wait_for_timeout(110)
        for si in stale:
            click_cell(pg, si, 90)
            click_cell(pg, si, 90)
        pg.click("#btnDig"); pg.wait_for_timeout(110)
    ch = find_chordable(pg)
    tries = 0
    while ch is None and tries < 12:
        hs = pg.evaluate("__ms.hiddenSafe().filter(i => __ms.state().flags[i] === 0)")
        if not hs:
            break
        click_cell(pg, hs[0], 180)
        ch = find_chordable(pg)
        tries += 1
    check(ch is not None, "코드 검증용 열린 숫자 칸(닫힌 지뢰·안전 이웃 보유) 확보", ch)
    if ch is not None:
        ci = ch["i"]
        # 깃발 부족 상태에서 숫자 칸 탭 → 거절 + 안내
        r0 = pg.evaluate("({r: __ms.info().revealed, msg: __ms.info().msg})")
        click_cell(pg, ci, 200)
        short = pg.evaluate("({r: __ms.info().revealed, msg: __ms.info().msg, over: __ms.info().over, toast: document.getElementById('toast').hidden, ml: document.getElementById('msgLine').textContent})")
        check(short["r"] == r0["r"] and short["over"] is False and "깃발이" in short["ml"], "코드: 깃발이 부족하면 열지 않고 '깃발이 N개 더 필요해요' 안내", short)
        # 깃발 모드로 지뢰 이웃 모두 깃발 꽂기 (한 칸은 길게 눌러, 나머지는 깃발 모드 탭)
        pg.click("#btnFlag"); pg.wait_for_timeout(110)
        for m_i in ch["mines"][1:]:
            click_cell(pg, m_i, 130)
        if len(ch["mines"]) >= 1:
            lp_m = ch["mines"][0]
            long_press(pg, lp_m)
        pg.click("#btnDig"); pg.wait_for_timeout(110)
        pre = pg.evaluate("({i: __ms.info(), safe: %s})" % json.dumps(ch["safe"]))
        shot(pg, "minesweeper_chord_flag.png")
        click_cell(pg, ci, 280)
        post = pg.evaluate("({i: __ms.info(), safeOpen: %s.every(n => __ms.state().revealed[n] === 1)})" % json.dumps(ch["safe"]))
        check(post["i"]["over"] is False and post["i"]["revealed"] > pre["i"]["revealed"] and post["safeOpen"], "코드: 깃발 수 == 숫자 → 주변 안전 칸 동시 오픈 (%d→%d칸)" % (pre["i"]["revealed"], post["i"]["revealed"]), {"pre": pre["i"]["revealed"], "post": post["i"]["revealed"], "safeOpen": post["safeOpen"]})
        check(post["i"]["mineLeft"] == 10 - post["i"]["flags"], "남은 지뢰 = 지뢰 − 깃발 (%d)" % post["i"]["mineLeft"], post["i"])

    # ---------- 6) 힌트 ----------
    print("== 6) 힌트: 안전한 칸 1곳 하이라이트 ==")
    hi0 = pg.evaluate("__ms.info()")
    pg.click("#btnHint")
    pg.wait_for_timeout(220)
    hi1 = pg.evaluate("({i: __ms.info(), c: __ms.cellInfo(__ms.info().hintCell), hintCount: document.getElementById('hintCount').textContent})")
    hc = hi1["i"]["hintCell"]
    check(hi1["i"]["hintsLeft"] == hi0["hintsLeft"] - 1 and hc >= 0, "힌트: 남은 횟수 %d→%d · 안전 칸 선택(%d)" % (hi0["hintsLeft"], hi1["i"]["hintsLeft"], hc), hi1["i"])
    check("hint" in hi1["c"]["cls"] and "i-" not in hi1["c"]["html"], "힌트 칸 초록 테두리 하이라이트 (닫힌 칸)", hi1["c"])
    hint_safe = pg.evaluate("(h) => { const s = __ms.state(); return s.mine[h] === 0 && s.revealed[h] === 0; }", hc)
    check(hint_safe, "힌트 칸은 지뢰가 아닌 닫힌 칸", hc)
    check(hi1["hintCount"] == str(hi1["i"]["hintsLeft"]) and "안전" in hi1["i"]["msg"], "힌트 남은 횟수 배지 · 안내 문구", {"cnt": hi1["hintCount"], "msg": hi1["i"]["msg"]})
    shot(pg, "minesweeper_hint.png")
    # 힌트 칸을 탭 → 열리고 하이라이트 사라짐
    pg.click("#btnDig"); pg.wait_for_timeout(100)
    click_cell(pg, hc, 220)
    hi2 = pg.evaluate("({i: __ms.info(), c: __ms.cellInfo(%d)})" % hc)
    check(hi2["i"]["hintCell"] == -1 and "hint" not in hi2["c"]["cls"], "힌트 칸을 누르면 열리고 초록 테두리 사라짐", hi2["i"]["hintCell"])
    # 힌트 소진
    pg.click("#btnHint"); pg.wait_for_timeout(180)
    hi3 = pg.evaluate("({h: __ms.info().hintsLeft, dis: document.getElementById('btnHint').disabled, cnt: document.getElementById('hintCount').textContent})")
    check(hi3["h"] == 0 and hi3["dis"] is True and hi3["cnt"] == "0", "힌트 2회 소진 → 버튼 비활성", hi3)
    pg.evaluate("__ms.hint()"); pg.wait_for_timeout(130)
    hi4 = pg.evaluate("({t: document.getElementById('toast').textContent, shown: !document.getElementById('toast').hidden})")
    check("모두" in hi4["t"] and hi4["shown"], "힌트 소진 후 호출 → '힌트를 모두 썼어요' 안내", hi4)

    # ---------- 7) 자동 저장 · 새로고침 · 이어하기 · 음소거 ----------
    print("== 7) 자동 저장 · 새로고침 · 이어하기 · 음소거 ==")
    before = pg.evaluate("({info: __ms.info(), state: __ms.state()})")
    pg.click("#btnMutePlay"); pg.wait_for_timeout(130)
    m1 = pg.evaluate("({m: __ms.info().muted, ls: localStorage.getItem('cb.minesweeper.mute.v1'), ap: document.getElementById('btnMutePlay').getAttribute('aria-pressed')})")
    check(m1["m"] is True and m1["ls"] == "1" and m1["ap"] == "false", "음소거 토글 · localStorage 저장", m1)
    pg.reload(wait_until="load")
    pg.wait_for_timeout(600)
    home_after = pg.evaluate("""() => ({
      screen: __ms.info().screen, muted: __ms.info().muted,
      resumeShown: !document.getElementById('btnResume').hidden, resumeInfo: document.getElementById('resumeInfo').textContent,
      muteTxt: document.getElementById('btnMuteHome').textContent.trim(),
      save: (() => { try { return JSON.parse(localStorage.getItem('cb.minesweeper.save.v1')); } catch (e) { return null; } })(),
    })""")
    check(home_after["screen"] == "home" and home_after["resumeShown"] is True, "새로고침 → 홈에 이어하기 카드 표시", home_after["resumeInfo"])
    check("초급" in home_after["resumeInfo"] and "남은 지뢰" in home_after["resumeInfo"], "이어하기 카드: 모드·시간·연 칸·남은 지뢰", home_after["resumeInfo"])
    check(home_after["muted"] is True and "🔇" in home_after["muteTxt"], "새로고침 후 음소거 유지(🔇)", home_after["muteTxt"])
    check(home_after["save"] is not None and home_after["save"]["key"] == "beginner", "localStorage 자동 저장본 존재")
    layout_ok(pg, "이어하기 홈 390×844")
    pg.click("#btnResume")
    pg.wait_for_timeout(350)
    res = pg.evaluate("({info: __ms.info(), state: __ms.state()})")
    same = res["state"]["mine"] == before["state"]["mine"] and res["state"]["revealed"] == before["state"]["revealed"] and res["state"]["flags"] == before["state"]["flags"]
    check(res["info"]["screen"] == "play" and res["info"]["started"] is True and same, "이어하기: 지뢰 배치·열린 칸·깃발 완전 복원", {"started": res["info"]["started"], "same": same})
    check(res["info"]["revealed"] == before["info"]["revealed"] and res["info"]["flags"] == before["info"]["flags"] and res["info"]["hintsLeft"] == 0, "이어하기: 연 칸·깃발·힌트 횟수 유지", res["info"])
    check(res["info"]["elapsed"] >= before["info"]["elapsed"] and res["info"]["noGuess"] == before["info"]["noGuess"], "이어하기: 타이머·판 종류 유지", {"elapsed": res["info"]["elapsed"], "noGuess": res["info"]["noGuess"]})
    layout_ok(pg, "이어하기 후 플레이 390×844")
    pg.click("#btnMutePlay"); pg.wait_for_timeout(110)
    check(pg.evaluate("__ms.info().muted") is False, "음소거 다시 켜기")

    # ---------- 8) 얼굴 리셋(새 판) + 승리 → 결과 모달 → 공유 ----------
    print("== 8) 얼굴 리셋 · 승리 → 결과 모달 · 도전장 공유 · 최고 기록 ==")
    old_seed = pg.evaluate("__ms.info().seed")
    pg.click("#btnFace")
    pg.wait_for_timeout(350)
    ng = pg.evaluate("__ms.info()")
    check(ng["key"] == "beginner" and ng["started"] is False and ng["revealed"] == 0 and ng["elapsed"] == 0 and ng["hintsLeft"] == 2 and ng["seed"] != old_seed and ng["overlay"] is False, "얼굴 버튼 리셋: 같은 모드 새 판 · 타이머 0 · 힌트 2", ng)
    click_cell(pg, first, 260)
    w0 = pg.evaluate("({i: __ms.info(), safe: __ms.state().mine.map((m, k) => m ? -1 : k).filter(k => k >= 0 && !__ms.state().revealed[k])})")
    last = pg.evaluate("__ms.revealAllSafeExcept()")
    pg.wait_for_timeout(200)
    w1 = pg.evaluate("({i: __ms.info(), cell: __ms.cellInfo(%d)})" % last)
    check(w1["i"]["over"] is False and w1["i"]["won"] is False and last >= 0 and "open" not in w1["cell"]["cls"], "마지막 안전 칸 하나만 남기고 열린 상태 (아직 승리 전)", {"last": last, "revealed": w1["i"]["revealed"], "cls": w1["cell"]["cls"]})
    pg.click("#btnDig"); pg.wait_for_timeout(100)
    click_cell(pg, last, 520)
    win = pg.evaluate("""() => ({
      i: __ms.info(),
      title: document.getElementById('resTitle').textContent, sub: document.getElementById('resSub').textContent,
      detail: document.getElementById('resDetail').innerText, shareShown: !document.getElementById('btnShare').hidden,
      retryTxt: document.getElementById('btnRetry').textContent, link: document.getElementById('resHomeLink').getAttribute('href'),
      linkTxt: document.getElementById('resHomeLink').textContent,
      face: document.getElementById('btnFace').textContent,
      best: (() => { try { return JSON.parse(localStorage.getItem('cb.minesweeper.best.v1')); } catch (e) { return null; } })(),
      save: localStorage.getItem('cb.minesweeper.save.v1'),
      flagIcons: document.querySelectorAll('#board .cell.flag svg').length,
    })""")
    check(win["i"]["over"] is True and win["i"]["won"] is True and win["i"]["overlay"] is True, "안전 칸 모두 열면 승리 판정 · 결과 모달", win["i"])
    check(win["title"] == "완성!" and "초급" in win["sub"] and win["face"] == "😎", "결과 모달 '완성!' · 초급 표시 · 얼굴 😎", {"t": win["title"], "s": win["sub"], "f": win["face"]})
    check("시간" in win["detail"] and "모드" in win["detail"] and "힌트 사용" in win["detail"] and "판 종류" in win["detail"] and "추측 없는 판" in win["detail"], "결과 상세: 시간·모드·힌트·판 종류(추측 없는 판)", win["detail"])
    check(win["shareShown"] is True and win["retryTxt"] == "다시 하기" and win["link"] == "../../" and "전체 게임" in win["linkTxt"], "도전장 공유 표시 · 다시 하기 · 전체 게임(../../)", {"share": win["shareShown"], "retry": win["retryTxt"]})
    check(win["flagIcons"] >= 10 and win["i"]["mineLeft"] == 0, "승리 시 남은 지뢰 자동 깃발 표시 (%d개)" % win["flagIcons"], {"icons": win["flagIcons"], "left": win["i"]["mineLeft"]})
    check(win["best"] and win["best"].get("beginner") and win["best"]["beginner"]["time"] >= 0, "최고 기록 localStorage 저장", win["best"])
    check(win["save"] is None, "승리 후 자동 저장본 삭제")
    el_before = win["i"]["elapsed"]
    pg.wait_for_timeout(1250)
    check(pg.evaluate("__ms.info().elapsed") == el_before, "승리 후 타이머 정지", {"before": el_before, "after": pg.evaluate("__ms.info().elapsed")})
    layout_ok(pg, "결과 모달 390×844")
    shot(pg, "minesweeper_result.png")
    pg.click("#btnShare"); pg.wait_for_timeout(350)
    clip = pg.evaluate("async () => { try { return await navigator.clipboard.readText(); } catch (e) { return 'ERR:' + e.message; } }")
    toast_txt = pg.inner_text("#toast")
    check("지뢰찾기" in clip and "play.hancum.com/games/minesweeper" in clip and "초급" in clip, "도전장 공유: 클립보드에 기록 + 링크 복사", clip[:120])
    check("복사" in toast_txt, "공유 후 토스트 안내", toast_txt)
    pg.click("#btnRetry"); pg.wait_for_timeout(350)
    rt = pg.evaluate("__ms.info()")
    check(rt["overlay"] is False and rt["started"] is False and rt["elapsed"] == 0 and rt["hintsLeft"] == 2 and rt["key"] == "beginner", "다시 하기: 새 판 시작 준비(타이머 0·힌트 2)", rt)

    # ---------- 9) 패배 → 지뢰 공개 ----------
    print("== 9) 지뢰 밟음 → 실패 판정 · 지뢰 공개 ==")
    click_cell(pg, first, 260)
    mine_idx = pg.evaluate("__ms.hiddenMines()[0]")
    # 패배 전에 일부러 안전 칸 하나에 틀린 깃발을 꽂아 둔다
    safe0 = pg.evaluate("__ms.hiddenSafe()[0]")
    pg.click("#btnFlag"); pg.wait_for_timeout(100)
    click_cell(pg, safe0, 120)
    pg.click("#btnDig"); pg.wait_for_timeout(100)
    click_cell(pg, mine_idx, 520)
    lose = pg.evaluate("""() => ({
      i: __ms.info(), title: document.getElementById('resTitle').textContent, sub: document.getElementById('resSub').textContent,
      emoji: document.getElementById('resEmoji').textContent, share: !document.getElementById('btnShare').hidden, retry: document.getElementById('btnRetry').textContent,
      detail: document.getElementById('resDetail').innerText,
      boom: document.querySelectorAll('#board .cell.boom').length, shown: document.querySelectorAll('#board .cell.shown-mine').length,
      wrongFlag: document.querySelectorAll('#board .cell.wrong-flag').length, face: document.getElementById('btnFace').textContent,
      save: localStorage.getItem('cb.minesweeper.save.v1'),
    })""")
    check(lose["i"]["over"] is True and lose["i"]["won"] is False and lose["i"]["overlay"] is True, "지뢰 밟음 → 실패 판정 · 결과 모달", lose["i"])
    check(lose["title"] == "펑!" and lose["emoji"] == "💥" and lose["face"] == "😵" and lose["share"] is False and lose["retry"] == "다시 도전", "실패 모달: '펑!' · 공유 숨김 · 다시 도전", lose)
    check(lose["boom"] == 1 and lose["shown"] == 9 and lose["wrongFlag"] == 1, "지뢰 공개: 밟은 칸 1 · 나머지 지뢰 9 · 틀린 깃발 1", {"boom": lose["boom"], "shown": lose["shown"], "wrongFlag": lose["wrongFlag"]})
    check(lose["save"] is None, "패배 후 자동 저장본 삭제")
    shot(pg, "minesweeper_lose.png")
    layout_ok(pg, "실패 모달 390×844")
    pg.click("#btnResultHome"); pg.wait_for_timeout(320)
    check(pg.evaluate("__ms.info().screen") == "home", "모드 선택 버튼 → 홈 복귀")
    layout_ok(pg, "홈 복귀 390×844")

    # ---------- 10) 중급 · 고급 한 화면 핏 ----------
    print("== 10) 중급 12×16 · 고급 14×22 한 화면 핏 ==")
    for key, rows, cols, mines, min_cell in [("intermediate", 16, 12, 30, 24), ("expert", 22, 14, 55, 22)]:
        pg.click('.diff-btn[data-key="%s"]' % key)
        pg.wait_for_timeout(420)
        mi = pg.evaluate("__ms.info()")
        check(mi["key"] == key and mi["rows"] == rows and mi["cols"] == cols and mi["mines"] == mines and mi["started"] is False, "[%s] %d×%d · 지뢰 %d 시작" % (key, cols, rows, mines), mi)
        layout_ok(pg, key + " 시작 390×844")
        bw = pg.evaluate("document.getElementById('board').getBoundingClientRect()")
        cw = pg.evaluate("document.querySelector('#board .cell').getBoundingClientRect().width")
        check(bw["left"] >= -0.5 and bw["right"] <= 390.5 and bw["bottom"] <= 844, "%s 판이 화면 안에 (x %.0f~%.0f · 아래 %.0f ≤ 844)" % (key, bw["left"], bw["right"], bw["bottom"]), bw)
        check(cw >= min_cell, "[%s] 칸 크기 %.2fpx (≥ %spx 터치 가능)" % (key, cw, min_cell), cw)
        click_cell(pg, (rows * cols) // 2 + 1, 260)
        ai = pg.evaluate("({i: __ms.info(), zoneSafe: (() => { const E = window.MinesweeperEngine, s = __ms.state(), f = s.firstIdx; return [f].concat(E.neighbors(f, s.rows, s.cols)).every(k => s.mine[k] === 0 && s.revealed[k] === 1); })()})")
        check(ai["i"]["started"] is True and ai["zoneSafe"] and ai["i"]["noGuess"] is True, "[%s] 첫 클릭 3×3 안전 · 추측 없는 판" % key, {"started": ai["i"]["started"], "zoneSafe": ai["zoneSafe"], "noGuess": ai["i"]["noGuess"]})
        layout_ok(pg, key + " 플레이 390×844")
        shot(pg, "minesweeper_%s.png" % key)
        pg.click("#btnHome"); pg.wait_for_timeout(320)

    # ---------- 11) 오늘의 판 (KST 날짜 시드) ----------
    print("== 11) 오늘의 판 (KST 날짜 시드) ==")
    pg.click("#btnDaily")
    pg.wait_for_timeout(380)
    d0 = pg.evaluate("({i: __ms.info(), expect: MinesweeperEngine.dailySeed(MinesweeperEngine.kstDateStr()), today: MinesweeperEngine.kstDateStr()})")
    check(d0["i"]["key"] == "daily" and d0["i"]["rows"] == 10 and d0["i"]["cols"] == 10 and d0["i"]["mines"] == 14, "오늘의 판 10×10 · 지뢰 14", d0["i"])
    check(d0["i"]["seed"] == d0["expect"] and d0["i"]["dateStr"] == d0["today"], "오늘의 판 시드 = KST 날짜 시드", {"seed": d0["i"]["seed"], "expect": d0["expect"]})
    layout_ok(pg, "오늘의 판 시작 390×844")
    click_cell(pg, 44, 260)
    d1 = pg.evaluate("({i: __ms.info(), mine: __ms.state().mine.join('')})")
    check(d1["i"]["started"] is True and d1["i"]["noGuess"] is True, "오늘의 판 첫 클릭 안전 · 추측 없는 판", d1["i"])
    # 얼굴 리셋 후 같은 첫 칸 → 같은 지뢰 배치
    pg.click("#btnFace"); pg.wait_for_timeout(320)
    click_cell(pg, 44, 260)
    d2 = pg.evaluate("({mine: __ms.state().mine.join(''), seed: __ms.info().seed})")
    check(d2["mine"] == d1["mine"] and d2["seed"] == d1["i"]["seed"], "같은 날 오늘의 판: 다시 해도 같은 지뢰 배치 (첫 칸 동일)")
    # 다크 비교용 라이트 기준: 홈으로 → 오늘의 판 → 첫 클릭 (결정적)
    pg.click("#btnHome"); pg.wait_for_timeout(300)
    dlg = pg.evaluate("document.getElementById('resultOverlay').hidden")
    # 결과 저장본이 남지 않게 홈으로 이동해도 저장은 유지 → 다크 세션은 별도 컨텍스트(저장 없음)라 홈 비교는 처음 스크린샷 사용
    ctx.close()

    # ================= 12) 강제 다크 =================
    print("== 12) 강제 다크 모드 (--force-dark-mode + color_scheme=dark) ==")
    bd = p.chromium.launch(env=ENV, args=["--force-dark-mode"])
    ctxd = bd.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, color_scheme="dark")
    pgd = ctxd.new_page()
    bagd = {"errors": [], "external": []}
    attach_logs(pgd, bagd)
    pgd.goto(URL, wait_until="load")
    pgd.wait_for_timeout(650)
    dk = pgd.evaluate("""() => {
      const h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body), a = getComputedStyle(document.getElementById('app'));
      return { prefers: matchMedia('(prefers-color-scheme: dark)').matches, cs: h.colorScheme, fca: b.forcedColorAdjust || b.webkitForcedColorAdjust,
               body: b.backgroundColor, app: a.backgroundImage, color: b.color, screen: __ms.info().screen };
    }""")
    check(dk["prefers"] is True, "다크 환경(prefers-color-scheme: dark) 활성", dk)
    check(dk["cs"] == "light only" and dk["fca"] == "none", "다크에서 color-scheme light only · forced-color-adjust none", dk)
    img_home_dark = shot(pgd, "minesweeper_dark_home.png")
    d1px = img_diff(img_home_light, img_home_dark)
    check(d1px <= 1.0, "홈 라이트/강제다크 픽셀 평균 차이 ≤ 1.0 (반전 0) — %.3f" % d1px, d1px)
    # 오늘의 판 첫 클릭 후 비교 (결정적: 같은 날짜 시드 · 같은 첫 칸 44)
    pgd.click("#btnDaily"); pgd.wait_for_timeout(300)
    pgd.locator('.cell[data-idx="44"]').click()
    pgd.wait_for_timeout(240)
    img_daily_dark = shot(pgd, "minesweeper_dark_daily.png")
    # 라이트 기준을 같은 조건으로 다시 촬영 (별도 컨텍스트에서 1부터)
    ctxl2 = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pgl2 = ctxl2.new_page()
    bagl2 = {"errors": [], "external": []}
    attach_logs(pgl2, bagl2)
    pgl2.goto(URL, wait_until="load")
    pgl2.wait_for_timeout(650)
    pgl2.click("#btnDaily"); pgl2.wait_for_timeout(300)
    pgl2.locator('.cell[data-idx="44"]').click()
    pgl2.wait_for_timeout(240)
    img_daily_light = shot(pgl2, "minesweeper_daily_light_base.png")
    l2 = pgl2.evaluate("""() => { const s = __ms.state(); const el = document.querySelector('#board .cell.open'); const cs = getComputedStyle(el); return { mine: s.mine.join(''), revealed: s.revealed.join(''), cellBg: cs.backgroundColor, boardBg: getComputedStyle(document.getElementById('board')).backgroundColor }; }""")
    d2 = pgd.evaluate("""() => { const s = __ms.state(); return { mine: s.mine.join(''), revealed: s.revealed.join(''), noGuess: s.noGuess, msg: __ms.info().msg, elapsed: __ms.info().elapsed }; }""")
    l2i = pgl2.evaluate("({noGuess: __ms.state().noGuess, msg: __ms.info().msg, elapsed: __ms.info().elapsed})")
    check(l2["mine"] == d2["mine"] and l2["revealed"] == d2["revealed"], "라이트/다크 같은 날짜 시드 → 같은 지뢰 배치·같은 열림", {"lite": len(l2["mine"]), "dark": len(d2["mine"])})
    d2px = img_diff(img_daily_light, img_daily_dark)
    check(d2px <= 1.0, "오늘의 판 첫 클릭 후 라이트/강제다크 픽셀 평균 차이 ≤ 1.0 (반전 0) — %.3f" % d2px, {"diff": d2px, "light": l2i, "dark": d2})
    dbg = pgd.evaluate("({open: getComputedStyle(document.querySelector('#board .cell.open')).backgroundColor, closed: getComputedStyle(document.querySelectorAll('#board .cell:not(.open)')[0]).backgroundImage, board: getComputedStyle(document.getElementById('board')).backgroundImage})")
    check(dbg["open"] == "rgb(248, 241, 225)" and dbg["open"] == l2["cellBg"] and "gradient" in dbg["closed"], "다크에서도 열린 칸(#f8f1e1)·닫힌 타일 그라디언트 그대로", dbg)
    ctxd.close(); ctxl2.close(); bd.close(); b.close()

    print("== 13) 오류 집계 ==")
    errs = bag["errors"] + bagd["errors"] + bagl2["errors"]
    check(len(errs) == 0, "콘솔·페이지·HTTP(로컬 출처) 에러 0건", json.dumps(errs[:6], ensure_ascii=False))
    report["external_noise"] = (bag["external"] + bagd["external"] + bagl2["external"])[:8]

report["finished"] = time.strftime("%Y-%m-%d %H:%M:%S")
report["passed"] = sum(1 for c in report["checks"] if c["ok"])
report["total"] = len(report["checks"])
report["fails"] = fails
rp = os.path.join(OUT, "qa_minesweeper_%s.json" % ("live" if LIVE else "local"))
with open(rp, "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
print("\n지뢰찾기 QA (%s): %d/%d PASS%s" % ("LIVE" if LIVE else "LOCAL", report["passed"], report["total"], "" if not fails else " · FAIL: " + "; ".join(fails)))
sys.exit(0 if not fails else 1)
