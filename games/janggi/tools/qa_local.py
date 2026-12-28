#!/usr/bin/env python3
"""장기 — 390×844 모바일 Playwright QA (로컬 서버 / 라이브 공용)

사용:
  python3 games/janggi/tools/qa_local.py                      # 로컬 http://127.0.0.1:8982/games/janggi/
  python3 games/janggi/tools/qa_local.py live                 # https://play.hancum.com/games/janggi/
  python3 games/janggi/tools/qa_local.py live outdir

검사:
  - 타이틀: index/follow · canonical · 다크 모드 3중 방어 · 390×844 스크롤 0 · 가로 넘침 0 · 이미지 0장 · hancum-track 연결
  - 강제 다크(--force-dark-mode + color_scheme=dark): 라이트/다크 픽셀 차이 0 · 홈·플레이 동일
  - 홈: 차림 4종·한글 보조 토글 · 차림 선택(바깥상·양귀마) 실제 배치 반영
  - AI 대전(보통): 실제 캔버스 탭으로 3수 진행(각 입문 최적 확인) · 합법수 점 표시 · 무르기(2수) · 새 판 · 한수 쉼 → AI 응수
  - 한글 보조 표기 토글(플레이 중) · 음소거 localStorage 유지
  - 둘이 하기: 한수 쉼 두 번 → 점수 판정 모달(초 72 : 한 73.5 → 한 점수승) · 다시 하기 · 무르기
  - 콘솔/페이지/HTTP 에러 0
스크린샷(기본 /workspace/work/classic_board_games_shots): janggi_home.png, janggi_play.png, janggi_result.png 등
"""
import os, sys, json, time, threading, http.server, socketserver
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops, ImageStat

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8982
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else "/workspace/work/classic_board_games_shots"
os.makedirs(OUT, exist_ok=True)
TAG = "live_" if LIVE else ""
URL = ("https://play.hancum.com/games/janggi/?notrack=1&v=%d" % int(time.time())) if LIVE else ("http://127.0.0.1:%d/games/janggi/?qa=1" % PORT)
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
    st = ImageStat.Stat(ImageChops.difference(ia, ib))
    return sum(st.mean) / 3.0


def attach_logs(pg, bag):
    def on_console(m):
        if m.type == "error":
            loc = (m.location or {}).get("url", "")
            rec = {"kind": "console", "text": m.text, "url": loc}
            if "api.hancum.com" in m.text or "api.hancum.com" in loc or "abacus" in m.text.lower():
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


OVERFLOW_JS = """() => {
  const iw = window.innerWidth; const bad = [];
  document.querySelectorAll('*').forEach(e => {
    const r = e.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && (r.right > iw + 0.5 || r.left < -0.5)) bad.push((e.id || e.className || e.tagName).toString().slice(0, 40));
  });
  return { sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, iw: window.innerWidth, ih: window.innerHeight, bad: bad.slice(0, 8) };
}"""


def layout_ok(pg, label):
    m = pg.evaluate(OVERFLOW_JS)
    check(m["sh"] <= m["ih"] + 1, label + ": 세로 스크롤 0 (scrollHeight " + str(m["sh"]) + " ≤ " + str(m["ih"]) + ")", m)
    check(m["sw"] <= m["iw"] and not m["bad"], label + ": 가로 넘침 0 (scrollWidth " + str(m["sw"]) + " = " + str(m["iw"]) + ")", m)


with sync_playwright() as p:
    print("== 1) 라이트 모드 · 홈·차림·플레이·흐름 ==")
    b = p.chromium.launch(env=ENV)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page()
    bag = {"errors": [], "external": []}
    attach_logs(pg, bag)
    resp = pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(600)
    if resp is not None:
        check(resp.status == 200, "문서 HTTP 200", resp.status)

    title = pg.title()
    check("장기" in title, "타이틀에 '장기' 포함", title)
    check(pg.get_attribute('meta[name="robots"]', "content") == "index, follow", "meta robots index, follow (20종 정식 등록)")
    check(pg.get_attribute('meta[name="color-scheme"]', "content") == "light only", "meta color-scheme light only")
    check(pg.get_attribute('meta[name="supported-color-schemes"]', "content") == "light", "meta supported-color-schemes light")
    st = pg.evaluate("""() => {
      const h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body);
      const ex = document.querySelector('#screenHome a.portal-exit');
      return { cs: h.colorScheme, fca: b.forcedColorAdjust || b.webkitForcedColorAdjust, bg: b.backgroundColor, color: b.color,
               track: !!Array.from(document.scripts).find(s => s.src.includes('hancum-track.js')),
               imgs: document.querySelectorAll('img').length, exit: ex ? ex.getAttribute('href') : null, exitTxt: ex ? ex.innerText : '',
               canon: (document.querySelector('link[rel="canonical"]') || {}).href || '' };
    }""")
    check(st["cs"] == "light only" and st["fca"] == "none", "CSS 다크 방어(color-scheme light only · forced-color-adjust none)", st)
    check(st["track"], "hancum-track.js 연결")
    check(st["imgs"] == 0, "이미지 파일 0장 (전부 캔버스·벡터)", st["imgs"])
    check(st["exit"] == "../../" and "전체 게임" in st["exitTxt"], "홈 좌상단 '전체 게임' 링크 (../../)", st["exit"])
    check("샘플 체험판" not in pg.inner_text("body"), "샘플 체험판 알약 없음 (정식 등록)")
    check(st["canon"] == "https://play.hancum.com/games/janggi/", "canonical 링크", st["canon"])
    check(pg.evaluate("document.querySelectorAll('#charimGrid [data-charim]').length") == 4, "차림 버튼 4종 표시")
    check(pg.evaluate("document.querySelector('#charimGrid .is-on').getAttribute('data-charim')") == "an", "기본 차림 = 안상(원앙마)")
    check(pg.get_attribute("#optHangulHome", "aria-pressed") == "true", "한글 보조 표기 기본 켜짐")
    img_home_light = shot(pg, "janggi_home.png")
    layout_ok(pg, "홈 390×844")

    # ---- 차림 선택(바깥상·양귀마) ----
    pg.click('#charimGrid [data-charim="bakkat"]')
    pg.wait_for_timeout(150)
    check(pg.evaluate("document.querySelector('#charimGrid .is-on').getAttribute('data-charim')") == "bakkat", "차림 버튼 바깥상(양귀마) 선택")
    pg.click("#btnTwoPlayer")
    pg.wait_for_timeout(450)
    bb = pg.evaluate("__janggi.state().board")
    check(bb[9 * 9 + 1] == "E" and bb[9 * 9 + 2] == "H" and bb[9 * 9 + 6] == "H" and bb[9 * 9 + 7] == "E" and bb[1] == "e" and bb[2] == "h" and bb[7] == "e", "바깥상 차림 배치 반영 (초 상·마·마·상 / 한 좌우 반전)", [bb[82], bb[83], bb[87], bb[88], bb[1], bb[2], bb[7]])
    check(pg.evaluate("__janggi.info().charim") == "bakkat", "info.charim = bakkat")
    pg.click("#btnHome2")
    pg.wait_for_timeout(250)
    pg.click('#charimGrid [data-charim="an"]')
    pg.wait_for_timeout(120)
    check(pg.evaluate("document.querySelector('#charimGrid .is-on').getAttribute('data-charim')") == "an", "차림 되돌림 = 안상(원앙마)")

    # ---- 한글 보조 토글(홈) ----
    pg.click("#optHangulHome")
    pg.wait_for_timeout(120)
    check(pg.get_attribute("#optHangulHome", "aria-pressed") == "false" and pg.inner_text("#btnHangul").strip() == "한글 OFF", "한글 보조 표기 끄기 (한글 OFF)")
    pg.click("#optHangulHome")
    pg.wait_for_timeout(120)
    check(pg.get_attribute("#optHangulHome", "aria-pressed") == "true", "한글 보조 표기 다시 켜기")

    # ---- AI 대전 (보통) ----
    pg.click("#btnAiNormal")
    pg.wait_for_timeout(500)
    info = pg.evaluate("__janggi.info()")
    check(info["screen"] == "play" and info["mode"] == "ai" and info["diff"] == "normal" and info["turn"] == "cho", "AI 대전(보통) 시작 — 초(楚) 차례", info)
    layout_ok(pg, "플레이 390×844")
    init_board = pg.evaluate("__janggi.state().board.join('')")
    cb = pg.locator("#board").bounding_box()

    def click_cell(r, c, wait=120):
        pt = pg.evaluate("([r,c]) => __janggi.center(r,c)", [r, c])
        sc = cb["width"] / pt["W"]
        pg.mouse.click(cb["x"] + pt["x"] * sc, cb["y"] + pt["y"] * sc)
        pg.wait_for_timeout(wait)

    def ai_wait(expected_ply):
        pg.wait_for_function("(n) => { const i = __janggi.info(); return i.turn === 'cho' && !i.thinking && i.ply >= n; }", arg=expected_ply, timeout=10000)
        pg.wait_for_timeout(150)

    boards = {}
    # 1수: 졸 (6,4)→(5,4)
    click_cell(6, 4)
    sm = pg.evaluate("__janggi.info()")
    check(sm["selected"] == 6 * 9 + 4, "졸 선택 상태(합법수 점 표시)", sm["selected"])
    shot(pg, "janggi_select.png")
    click_cell(5, 4)
    ai_wait(2)
    i1 = pg.evaluate("__janggi.info()")
    check(i1["ply"] == 2 and i1["turn"] == "cho", "AI 대전 1수 진행(졸 전진 + AI 응수) — ply 2", i1)
    boards[i1["ply"]] = pg.evaluate("__janggi.state().board.join('')")

    # 2~3수: 말(마/상/차) 합법수에서 골라 실제 탭
    for step in (2, 3):
        legal = pg.evaluate("__janggi.legal()")
        cands = [m for m in legal if m["piece"] in ("H", "E", "R") and m["fr"] == 9]
        if not cands:
            cands = legal
        mv = cands[0]
        click_cell(mv["fr"], mv["fc"])
        click_cell(mv["tr"], mv["tc"])
        ai_wait(2 * step)
        ii = pg.evaluate("__janggi.info()")
        check(ii["ply"] == 2 * step and ii["turn"] == "cho", "AI 대전 %d수 진행 — ply %d" % (step, ii["ply"]), ii)
        boards[ii["ply"]] = pg.evaluate("__janggi.state().board.join('')")

    # 합법수 점이 보이는 선택 상태로 스크린샷
    legal = pg.evaluate("__janggi.legal()")
    mv = next((m for m in legal if m["piece"] in ("H", "E", "R")), legal[0])
    click_cell(mv["fr"], mv["fc"], 220)
    check(pg.evaluate("__janggi.info().selected") == mv["fr"] * 9 + mv["fc"], "합법수 점 표시용 말 선택")
    shot(pg, "janggi_play.png")
    click_cell(mv["fr"], mv["fc"], 120)
    check(pg.evaluate("__janggi.info().selected") == -1, "같은 말 다시 누르면 선택 해제")

    # ---- 플레이 중 한글 토글 ----
    pg.click("#btnHangul")
    pg.wait_for_timeout(200)
    check(pg.evaluate("__janggi.info().hangul") is False and pg.inner_text("#btnHangul").strip() == "한글 OFF", "플레이 중 한글 보조 표기 끄기")
    shot(pg, "janggi_nohangul.png")
    pg.click("#btnHangul")
    pg.wait_for_timeout(150)
    check(pg.evaluate("__janggi.info().hangul") is True, "한글 보조 표기 다시 켜기")

    # ---- 무르기 ----
    before_undo = pg.evaluate("__janggi.info()")
    pg.click("#btnUndo")
    pg.wait_for_timeout(350)
    after_undo = pg.evaluate("__janggi.info()")
    check(after_undo["ply"] == before_undo["ply"] - 2 and after_undo["turn"] == "cho", "무르기: 내 수 + AI 수 2수 되돌림", after_undo)
    check(pg.evaluate("__janggi.state().board.join('')") == boards[after_undo["ply"]], "무르기 후 판이 이전 국면과 동일")

    # ---- 새 판 ----
    pg.click("#btnNewGame")
    pg.wait_for_timeout(450)
    ng = pg.evaluate("__janggi.info()")
    check(ng["ply"] == 0 and ng["historyLen"] == 0 and pg.evaluate("__janggi.state().board.join('')") == init_board, "새 판: 초기 배치·0수로 초기화", ng["ply"])
    check(not pg.is_enabled("#btnUndo") and pg.is_enabled("#btnPass"), "새 판 직후 무르기 비활성 · 한수 쉼 활성")

    # ---- 한수 쉼 (AI 모드) ----
    # AI 응수(220ms)가 끼어들기 전에 차례 넘어감을 읽도록 클릭과 상태 읽기를 한 번에 처리
    pw = pg.evaluate("() => { document.getElementById('btnPass').click(); return __janggi.info(); }")
    ai_wait(2)
    pw2 = pg.evaluate("__janggi.info()")
    check(pw["turn"] == "han" and pw["ply"] == 1, "한수 쉼: 차례가 한(漢)에게 넘어감", pw)
    check(pw2["turn"] == "cho" and pw2["ply"] == 2 and pw2["passStreak"] == 0, "한수 쉼 뒤 AI 응수로 대국 계속", pw2)

    # ---- 음소거 ----
    pg.click("#btnMutePlay")
    pg.wait_for_timeout(150)
    m1 = pg.evaluate("({m: __janggi.info().muted, ls: localStorage.getItem('cb.janggi.mute.v1'), ap: document.getElementById('btnMutePlay').getAttribute('aria-pressed')})")
    check(m1["m"] is True and m1["ls"] == "1" and m1["ap"] == "false", "음소거 토글 · localStorage 저장", m1)
    pg.reload(wait_until="load")
    pg.wait_for_timeout(500)
    check(pg.evaluate("__janggi.info().muted") is True and "🔇" in pg.inner_text("#btnMuteHome"), "새로고침 후에도 음소거 유지")
    pg.click("#btnMuteHome")
    pg.wait_for_timeout(120)
    check(pg.evaluate("__janggi.info().muted") is False, "음소거 다시 켜기")

    # ---- 둘이 하기: 한수 쉼 두 번 → 점수 판정 ----
    pg.click("#btnTwoPlayer")
    pg.wait_for_timeout(450)
    pg.click("#btnPass")
    pg.wait_for_timeout(200)
    p1 = pg.evaluate("__janggi.info()")
    check(p1["turn"] == "han" and p1["passStreak"] == 1, "둘이 하기: 초 한수 쉼 → 한 차례", p1)
    pg.click("#btnPass")
    pg.wait_for_timeout(900)
    f2 = pg.evaluate("__janggi.info()")
    check(f2["over"] is True and f2["reason"] == "score" and f2["result"] == "han", "연속 한수 쉼 → 점수 판정(한 승, 덤 1.5)", f2)
    check(pg.is_visible("#resultOverlay"), "점수 판정 결과 모달 표시")
    check("한(漢)" in pg.inner_text("#resTitle") and "점수승" in pg.inner_text("#resTitle"), "결과 모달 제목 '한(漢) 점수승!'", pg.inner_text("#resTitle"))
    sub = pg.inner_text("#resSub")
    check("초 72점" in sub and "한 73.5점" in sub, "결과 모달 점수 표기 '초 72점 · 한 73.5점'", sub)
    link = pg.get_attribute("#resHomeLink", "href")
    check(link == "../../" and "전체 게임" in pg.inner_text("#resHomeLink"), "결과 모달 '전체 게임' 홈 링크", link)
    pg.wait_for_timeout(1100)  # 앞선 '한수 쉼' 토스트가 사라진 뒤 깨끗한 결과 스크린샷
    shot(pg, "janggi_result.png")
    pg.click("#btnRematch")
    pg.wait_for_timeout(450)
    ri = pg.evaluate("__janggi.info()")
    check(not pg.is_visible("#resultOverlay") and ri["ply"] == 0 and ri["over"] is False and ri["mode"] == "2p", "다시 하기: 모달 닫힘·새 판", ri)

    # ---- 둘이 하기 무르기 ----
    click_cell(6, 4)
    click_cell(5, 4)
    pg.wait_for_timeout(200)
    check(pg.evaluate("__janggi.info().ply") == 1, "둘이 하기: 졸 전진 1수")
    pg.click("#btnUndo")
    pg.wait_for_timeout(250)
    ui = pg.evaluate("__janggi.info()")
    check(ui["ply"] == 0 and pg.evaluate("__janggi.state().board.join('')") == init_board, "둘이 하기 무르기: 1수 되돌림·초기 배치", ui)

    pg.click("#btnHome2")
    pg.wait_for_timeout(300)
    check(pg.evaluate("__janggi.info().screen") == "home", "모드 버튼 → 홈 복귀")
    layout_ok(pg, "홈 복귀 후 390×844")

    # ---- 라이트 플레이 기준 ----
    pg.click("#btnAiEasy")
    pg.wait_for_timeout(550)
    img_play_light = shot(pg, "janggi_play_start.png")
    bg_light = pg.evaluate("({body: getComputedStyle(document.body).backgroundColor, app: getComputedStyle(document.getElementById('app')).backgroundImage, color: getComputedStyle(document.body).color})")
    ctx.close()

    # ================= 2) 강제 다크 =================
    print("== 2) 강제 다크 모드 (--force-dark-mode + color_scheme=dark) ==")
    bd = p.chromium.launch(env=ENV, args=["--force-dark-mode"])
    ctxd = bd.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, color_scheme="dark")
    pgd = ctxd.new_page()
    bagd = {"errors": [], "external": []}
    attach_logs(pgd, bagd)
    pgd.goto(URL, wait_until="load")
    pgd.wait_for_timeout(600)
    dk = pgd.evaluate("""() => {
      const h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body), a = getComputedStyle(document.getElementById('app'));
      return { prefers: matchMedia('(prefers-color-scheme: dark)').matches, cs: h.colorScheme, fca: b.forcedColorAdjust || b.webkitForcedColorAdjust,
               body: b.backgroundColor, app: a.backgroundImage, color: b.color };
    }""")
    check(dk["prefers"] is True, "다크 환경(prefers-color-scheme: dark) 활성", dk)
    check(dk["cs"] == "light only" and dk["fca"] == "none", "다크에서 color-scheme light only · forced-color-adjust none", dk)
    check(dk["body"] == bg_light["body"] and dk["app"] == bg_light["app"] and dk["color"] == bg_light["color"], "다크에서도 body/app 배경·글자색이 라이트와 동일", {"dark": dk["body"], "light": bg_light["body"]})
    img_home_dark = shot(pgd, "janggi_dark_home.png")
    d1 = img_diff(img_home_light, img_home_dark)
    check(d1 <= 1.0, "홈 라이트/강제다크 픽셀 평균 차이 ≤ 1.0 (반전 0) — %.3f" % d1, d1)
    pgd.click("#btnAiEasy")
    pgd.wait_for_timeout(550)
    img_play_dark = shot(pgd, "janggi_dark_play.png")
    d2 = img_diff(img_play_light, img_play_dark)
    check(d2 <= 1.0, "플레이 라이트/강제다크 픽셀 평균 차이 ≤ 1.0 (반전 0) — %.3f" % d2, d2)
    ctxd.close()
    bd.close()
    b.close()

    print("== 3) 오류 집계 ==")
    errs = bag["errors"] + bagd["errors"]
    check(len(errs) == 0, "콘솔·페이지·HTTP(로컬 출처) 에러 0건", json.dumps(errs[:6], ensure_ascii=False))
    report["external_noise"] = (bag["external"] + bagd["external"])[:8]

report["finished"] = time.strftime("%Y-%m-%d %H:%M:%S")
report["passed"] = sum(1 for c in report["checks"] if c["ok"])
report["total"] = len(report["checks"])
report["fails"] = fails
with open(os.path.join(OUT, "qa_janggi_%s.json" % ("live" if LIVE else "local")), "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
print("\n장기 QA (%s): %d/%d PASS%s" % ("LIVE" if LIVE else "LOCAL", report["passed"], report["total"], "" if not fails else " · FAIL: " + "; ".join(fails)))
sys.exit(0 if not fails else 1)
