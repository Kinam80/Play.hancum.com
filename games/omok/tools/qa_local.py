#!/usr/bin/env python3
"""오목 — 390×844 모바일 Playwright QA (로컬 서버 / 라이브 공용)

사용:
  python3 games/omok/tools/qa_local.py                      # 로컬 http://127.0.0.1:8983/games/omok/
  python3 games/omok/tools/qa_local.py live                 # https://play.hancum.com/games/omok/
  python3 games/omok/tools/qa_local.py live outdir

검사:
  - 타이틀: noindex/nofollow · 다크 모드 3중 방어 · 390×844 스크롤 0 · 가로 넘침 0 · 이미지 0장 · hancum-track 연결
  - 강제 다크(--force-dark-mode + color_scheme=dark): 라이트/다크 픽셀 차이 0 · 홈·플레이 동일
  - 홈: 규칙(자유룰/렌주룰)·착수(바로 착수/두 번 탭) 설정
  - AI 대전(보통): 실제 캔버스 탭 3수(AI 응수 대기) · 직전 수 빨간 점 · 무르기(2수) · 새 판 · 음소거 localStorage 유지
  - 두 번 탭: 1탭 반투명 미리보기(착수 안 됨) → 같은 곳 다시 탭 착수 · 다른 곳 탭하면 미리보기 이동
  - 렌주룰: 흑 3-3 금수 자리 ⊘ 표시 · 금수 자리 탭 차단(경고·돌 안 놓임) · 정상 자리 계속
  - 둘이 하기: 흑 5목 완성 → 금빛 승리 라인(omok_win.png) + 결과 모달(흑 승리) · 다시 하기
  - 콘솔/페이지/HTTP 에러 0
스크린샷(기본 /workspace/work/classic_board_games_shots): omok_home.png, omok_play.png, omok_win.png, omok_result.png 등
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
OUT = args[0] if args else "/workspace/work/classic_board_games_shots"
os.makedirs(OUT, exist_ok=True)
TAG = "live_" if LIVE else ""
URL = ("https://play.hancum.com/games/omok/?notrack=1&v=%d" % int(time.time())) if LIVE else ("http://127.0.0.1:%d/games/omok/?qa=1" % PORT)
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
    print("== 1) 라이트 모드 · 홈·설정·플레이·흐름 ==")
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
    check("오목" in title, "타이틀에 '오목' 포함", title)
    check(pg.get_attribute('meta[name="robots"]', "content") == "noindex, nofollow", "meta robots noindex, nofollow")
    check(pg.get_attribute('meta[name="color-scheme"]', "content") == "light only", "meta color-scheme light only")
    check(pg.get_attribute('meta[name="supported-color-schemes"]', "content") == "light", "meta supported-color-schemes light")
    st = pg.evaluate("""() => {
      const h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body);
      const ex = document.querySelector('#screenHome a.portal-exit');
      return { cs: h.colorScheme, fca: b.forcedColorAdjust || b.webkitForcedColorAdjust, bg: b.backgroundColor, color: b.color,
               track: !!Array.from(document.scripts).find(s => s.src.includes('hancum-track.js')),
               imgs: document.querySelectorAll('img').length, exit: ex ? ex.getAttribute('href') : null, exitTxt: ex ? ex.innerText : '',
               pill: (document.querySelector('.sample-pill') || {}).innerText || '' };
    }""")
    check(st["cs"] == "light only" and st["fca"] == "none", "CSS 다크 방어(color-scheme light only · forced-color-adjust none)", st)
    check(st["track"], "hancum-track.js 연결")
    check(st["imgs"] == 0, "이미지 파일 0장 (전부 캔버스·벡터)", st["imgs"])
    check(st["exit"] == "../../" and "전체 게임" in st["exitTxt"], "홈 좌상단 '전체 게임' 링크 (../../)", st["exit"])
    check("샘플 체험판" in st["pill"], "샘플 체험판 알약 표시")
    check(pg.evaluate("document.querySelectorAll('#segRule [data-rule]').length") == 2 and pg.evaluate("document.querySelectorAll('#segPlace [data-place]').length") == 2, "규칙 2종 · 착수 방식 2종 버튼")
    check(pg.evaluate("document.querySelector('#segRule .is-on').getAttribute('data-rule')") == "free", "기본 규칙 = 일반 오목(자유룰)")
    check(pg.evaluate("document.querySelector('#segPlace .is-on').getAttribute('data-place')") == "tap", "기본 착수 = 바로 착수")
    img_home_light = shot(pg, "omok_home.png")
    layout_ok(pg, "홈 390×844")

    # 설정 토글
    pg.click('#segRule [data-rule="renju"]')
    pg.wait_for_timeout(100)
    check(pg.evaluate("document.querySelector('#segRule .is-on').getAttribute('data-rule')") == "renju", "규칙 렌주룰 선택")
    pg.click('#segRule [data-rule="free"]')
    pg.wait_for_timeout(100)
    check(pg.evaluate("document.querySelector('#segRule .is-on').getAttribute('data-rule')") == "free", "규칙 자유룰 되돌림")

    # ---- AI 대전 (보통) ----
    pg.click("#btnAiNormal")
    pg.wait_for_timeout(500)
    info = pg.evaluate("__omok.info()")
    check(info["screen"] == "play" and info["mode"] == "ai" and info["diff"] == "normal" and info["turn"] == 1, "AI 대전(보통) 시작 — 흑 차례", info)
    layout_ok(pg, "플레이 390×844")
    cb = pg.locator("#board").bounding_box()

    def click_pt(r, c, wait=120):
        pt = pg.evaluate("([r,c]) => __omok.center(r,c)", [r, c])
        sc = cb["width"] / pt["S"]
        pg.mouse.click(cb["x"] + pt["x"] * sc, cb["y"] + pt["y"] * sc)
        pg.wait_for_timeout(wait)

    def ai_wait(expected_ply):
        pg.wait_for_function("(n) => { const i = __omok.info(); return i.turn === 1 && !i.thinking && i.ply >= n; }", arg=expected_ply, timeout=8000)
        pg.wait_for_timeout(150)

    boards = {}
    picks = [(7, 7), (6, 8), (8, 6)]
    for i, (r, c) in enumerate(picks):
        if pg.evaluate("([r,c]) => __omok.state().board[r*15+c]", [r, c]) != 0:
            r, c = next((rr, cc) for rr in range(5, 10) for cc in range(5, 10) if pg.evaluate("([r,c]) => __omok.state().board[r*15+c]", [rr, cc]) == 0)
        click_pt(r, c)
        ai_wait(2 * (i + 1))
        inf = pg.evaluate("__omok.info()")
        check(inf["ply"] == 2 * (i + 1) and inf["turn"] == 1 and inf["winner"] == 0, "AI 대전 %d수 진행(AI 응수 완료) — ply %d" % (i + 1, inf["ply"]), inf)
        boards[inf["ply"]] = pg.evaluate("__omok.state().board.join('')")
    check(pg.evaluate("__omok.state().lastMove") >= 0, "직전 수 표시(lastMove) 기록")
    shot(pg, "omok_play.png")

    # ---- 무르기 ----
    bu = pg.evaluate("__omok.info()")
    pg.click("#btnUndo")
    pg.wait_for_timeout(300)
    au = pg.evaluate("__omok.info()")
    check(au["ply"] == bu["ply"] - 2 and au["turn"] == 1 and pg.evaluate("__omok.state().board.join('')") == boards[au["ply"]], "무르기: 내 돌+AI 돌 2수 되돌림 · 판 동일", au)

    # ---- 새 판 ----
    pg.click("#btnNewGame")
    pg.wait_for_timeout(450)
    ng = pg.evaluate("__omok.info()")
    empty_sym = "0" * 225
    check(ng["ply"] == 0 and ng["historyLen"] == 0 and pg.evaluate("__omok.state().board.join('')") == empty_sym, "새 판: 빈 판·0수로 초기화", ng["ply"])
    check(not pg.is_enabled("#btnUndo"), "새 판 직후 무르기 비활성")

    # ---- 음소거 ----
    pg.click("#btnMutePlay")
    pg.wait_for_timeout(150)
    m1 = pg.evaluate("({m: __omok.info().muted, ls: localStorage.getItem('cb.omok.mute.v1'), ap: document.getElementById('btnMutePlay').getAttribute('aria-pressed')})")
    check(m1["m"] is True and m1["ls"] == "1" and m1["ap"] == "false", "음소거 토글 · localStorage 저장", m1)
    pg.reload(wait_until="load")
    pg.wait_for_timeout(500)
    check(pg.evaluate("__omok.info().muted") is True and "🔇" in pg.inner_text("#btnMuteHome"), "새로고침 후에도 음소거 유지")
    pg.click("#btnMuteHome")
    pg.wait_for_timeout(120)
    check(pg.evaluate("__omok.info().muted") is False, "음소거 다시 켜기")

    # ---- 두 번 탭(미리보기) ----
    pg.click("#segPlace [data-place=confirm]")
    pg.wait_for_timeout(100)
    pg.click("#btnTwoPlayer")
    pg.wait_for_timeout(450)
    click_pt(7, 7, 180)
    i1 = pg.evaluate("__omok.info()")
    check(i1["pending"] is not None and i1["pending"]["r"] == 7 and i1["pending"]["c"] == 7 and i1["ply"] == 0, "두 번 탭: 첫 탭은 반투명 미리보기만 (착수 안 됨)", i1)
    shot(pg, "omok_confirm.png")
    click_pt(7, 7, 200)
    i2 = pg.evaluate("__omok.info()")
    check(i2["pending"] is None and i2["ply"] == 1 and pg.evaluate("__omok.state().board[7*15+7]") == 1, "두 번 탭: 같은 곳 다시 탭 → 흑 착수", i2)
    click_pt(6, 8, 160)
    click_pt(5, 9, 160)
    i3 = pg.evaluate("__omok.info()")
    check(i3["ply"] == 1 and i3["pending"] is not None and i3["pending"]["r"] == 5 and i3["pending"]["c"] == 9, "두 번 탭: 다른 곳을 누르면 미리보기만 옮겨감", i3)
    click_pt(5, 9, 200)
    check(pg.evaluate("__omok.info().ply") == 2, "두 번 탭: 옮긴 곳 다시 탭 → 백 착수")
    pg.click("#btnHome2")
    pg.wait_for_timeout(250)
    pg.click("#segPlace [data-place=tap]")
    pg.wait_for_timeout(100)
    check(pg.evaluate("document.querySelector('#segPlace .is-on').getAttribute('data-place')") == "tap", "착수 방식 바로 착수로 되돌림")

    # ---- 렌주룰: 3-3 금수 표시 · 착수 차단 ----
    pg.click('#segRule [data-rule="renju"]')
    pg.wait_for_timeout(100)
    pg.click("#btnTwoPlayer")
    pg.wait_for_timeout(450)
    seq = [(7, 5), (9, 9), (7, 6), (9, 10), (5, 7), (9, 11), (6, 7), (9, 12)]
    for (r, c) in seq:
        click_pt(r, c, 110)
    rb = pg.evaluate("__omok.info()")
    fbd = pg.evaluate("__omok.forbidden()")
    check(rb["rule"] == "renju" and rb["ply"] == 8 and rb["turn"] == 1 and any(f["r"] == 7 and f["c"] == 7 and f["type"] == "three-three" for f in fbd), "렌주룰: 흑 3-3 금수 자리 (7,7) 감지", fbd)
    shot(pg, "omok_renju.png")
    click_pt(7, 7, 260)
    ra = pg.evaluate("__omok.info()")
    check(ra["ply"] == 8 and ra["pending"] is None and pg.evaluate("__omok.state().board[7*15+7]") == 0, "렌주룰: 금수 자리 탭 → 돌이 놓이지 않음(착수 차단)", ra)
    check(pg.is_visible("#toast") and "금수" in pg.inner_text("#toast"), "금수 안내 토스트 표시", pg.inner_text("#toast") if pg.is_visible("#toast") else "no toast")
    check(pg.get_attribute("#statusBar", "data-tone") == "warn", "상태바 금수 경고 톤")
    shot(pg, "omok_renju_warn.png")
    pg.wait_for_timeout(1750)
    click_pt(6, 8, 220)
    rc = pg.evaluate("__omok.info()")
    check(rc["ply"] == 9 and rc["turn"] == 2, "렌주룰: 정상 자리(6,8)에는 흑 착수 → 백 차례 계속", rc)
    pg.click("#btnHome2")
    pg.wait_for_timeout(250)

    # ---- 자유룰 둘이 하기: 흑 5목 완성 → 금빛 라인 + 결과 모달 ----
    pg.click('#segRule [data-rule="free"]')
    pg.wait_for_timeout(100)
    pg.click("#btnTwoPlayer")
    pg.wait_for_timeout(450)
    win_seq = [(7, 3), (9, 3), (7, 4), (9, 4), (7, 5), (9, 5), (7, 6), (9, 6), (7, 7)]
    for (r, c) in win_seq[:-1]:
        click_pt(r, c, 110)
    click_pt(7, 7, 230)
    wi = pg.evaluate("__omok.info()")
    check(wi["over"] is True and wi["winner"] == 1 and wi["winLine"] == [7 * 15 + 3, 7 * 15 + 4, 7 * 15 + 5, 7 * 15 + 6, 7 * 15 + 7], "자유룰: 흑 5목 완성 → 흑 승리 · 승리 줄 5칸", wi["winLine"])
    shot(pg, "omok_win.png")
    pg.wait_for_timeout(700)
    check(pg.is_visible("#resultOverlay"), "결과 모달 표시")
    check(pg.inner_text("#resTitle") == "흑 승리!", "결과 모달 제목 '흑 승리!'", pg.inner_text("#resTitle"))
    check("5목" in pg.inner_text("#resSub"), "결과 모달 설명에 5목 완성", pg.inner_text("#resSub"))
    link = pg.get_attribute("#resHomeLink", "href")
    check(link == "../../" and "전체 게임" in pg.inner_text("#resHomeLink"), "결과 모달 '전체 게임' 홈 링크", link)
    shot(pg, "omok_result.png")
    layout_ok(pg, "결과 모달 390×844")
    pg.click("#btnRematch")
    pg.wait_for_timeout(450)
    ri = pg.evaluate("__omok.info()")
    check(not pg.is_visible("#resultOverlay") and ri["ply"] == 0 and ri["over"] is False and ri["mode"] == "2p", "다시 하기: 모달 닫힘·새 판", ri)
    pg.click("#btnHome2")
    pg.wait_for_timeout(300)
    check(pg.evaluate("__omok.info().screen") == "home", "모드 버튼 → 홈 복귀")
    layout_ok(pg, "홈 복귀 후 390×844")

    # ---- 라이트 플레이 기준 ----
    pg.click("#btnAiEasy")
    pg.wait_for_timeout(550)
    img_play_light = shot(pg, "omok_play_start.png")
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
    img_home_dark = shot(pgd, "omok_dark_home.png")
    d1 = img_diff(img_home_light, img_home_dark)
    check(d1 <= 1.0, "홈 라이트/강제다크 픽셀 평균 차이 ≤ 1.0 (반전 0) — %.3f" % d1, d1)
    pgd.click("#btnAiEasy")
    pgd.wait_for_timeout(550)
    img_play_dark = shot(pgd, "omok_dark_play.png")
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
with open(os.path.join(OUT, "qa_omok_%s.json" % ("live" if LIVE else "local")), "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
print("\n오목 QA (%s): %d/%d PASS%s" % ("LIVE" if LIVE else "LOCAL", report["passed"], report["total"], "" if not fails else " · FAIL: " + "; ".join(fails)))
sys.exit(0 if not fails else 1)
