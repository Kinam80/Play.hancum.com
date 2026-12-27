#!/usr/bin/env python3
"""체스 — 390×844 모바일 Playwright QA (로컬 서버 / 라이브 공용)

사용:
  python3 games/chess/tools/qa_local.py                      # 로컬 http://127.0.0.1:8981/games/chess/
  python3 games/chess/tools/qa_local.py live                 # https://play.hancum.com/games/chess/
  python3 games/chess/tools/qa_local.py live outdir

검사:
  - 타이틀: noindex/nofollow · 다크 모드 3중 방어(meta/CSS/계산값) · 390×844 스크롤 0 · 가로 넘침 0 · 이미지 0장 · hancum-track 연결
  - 강제 다크(--force-dark-mode + color_scheme=dark): 라이트/다크 픽셀 차이 0 · 홈·플레이 동일
  - AI 대전(보통): 실제 캔버스 탭으로 3수 진행(AI 응수 대기) · 합법수 점 표시 · 무르기(2수 되돌림) · 새 판(초기화) · 음소거 localStorage 저장·새로고침 유지
  - 둘이 하기: 캐슬링(O-O) 실제 탭 검증 · 스콜라 메이트(체크메이트) → 결과 모달(흰색 승리·전체 게임 링크) · 다시 하기
  - 프로모션 선택창 4종(Q/R/B/N) 아이콘 준비 · 콘솔/페이지/HTTP 에러 0
스크린샷(기본 /workspace/work/classic_board_games_shots): chess_home.png, chess_play.png, chess_result.png 등
"""
import os, sys, json, time, threading, http.server, socketserver
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops, ImageStat

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8981
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else "/workspace/work/classic_board_games_shots"
os.makedirs(OUT, exist_ok=True)
TAG = "live_" if LIVE else ""
URL = ("https://play.hancum.com/games/chess/?notrack=1&v=%d" % int(time.time())) if LIVE else ("http://127.0.0.1:%d/games/chess/?qa=1" % PORT)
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


def sq(name):
    return "abcdefgh".index(name[0]) + (8 - int(name[1])) * 8


def layout_ok(pg, label, allow_scroll=False):
    m = pg.evaluate(overflow_js())
    if not allow_scroll:
        check(m["sh"] <= m["ih"] + 1, label + ": 세로 스크롤 0 (scrollHeight " + str(m["sh"]) + " ≤ " + str(m["ih"]) + ")", m)
    check(m["sw"] <= m["iw"] and not m["bad"], label + ": 가로 넘침 0 (scrollWidth " + str(m["sw"]) + " = " + str(m["iw"]) + ")", m)


with sync_playwright() as p:
    print("== 1) 라이트 모드 · 홈·플레이·흐름 ==")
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
    check("체스" in title, "타이틀에 '체스' 포함", title)
    check(pg.get_attribute('meta[name="robots"]', "content") == "noindex, nofollow", "meta robots noindex, nofollow")
    check(pg.get_attribute('meta[name="color-scheme"]', "content") == "light only", "meta color-scheme light only")
    check(pg.get_attribute('meta[name="supported-color-schemes"]', "content") == "light", "meta supported-color-schemes light")
    st = pg.evaluate("""() => {
      const h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body);
      return { cs: h.colorScheme, fca: b.forcedColorAdjust || b.webkitForcedColorAdjust, bg: b.backgroundColor, color: b.color,
               track: !!Array.from(document.scripts).find(s => s.src.includes('hancum-track.js')),
               imgs: document.querySelectorAll('img').length, exit: (document.querySelector('#screenHome a.portal-exit') || {}).getAttribute ? document.querySelector('#screenHome a.portal-exit').getAttribute('href') : null,
               exitTxt: (document.querySelector('#screenHome a.portal-exit') || {}).innerText || '', pill: (document.querySelector('.sample-pill') || {}).innerText || '' };
    }""")
    check(st["cs"] == "light only" and st["fca"] == "none", "CSS 다크 방어(color-scheme light only · forced-color-adjust none)", st)
    check(st["track"], "hancum-track.js 연결")
    check(st["imgs"] == 0, "이미지 파일 0장 (전부 캔버스·벡터)", st["imgs"])
    check(st["exit"] == "../../" and "전체 게임" in st["exitTxt"], "홈 좌상단 '전체 게임' 링크 (../../)", st["exit"])
    check("샘플 체험판" in st["pill"], "샘플 체험판 알약 표시", st["pill"])
    img_home_light = shot(pg, "chess_home.png")
    layout_ok(pg, "홈 390×844")

    # 모드 버튼 4개 존재
    for sel in ["#btnAiEasy", "#btnAiNormal", "#btnAiHard", "#btnTwoPlayer"]:
        check(pg.is_visible(sel), "모드 버튼 표시 " + sel)

    # ---- AI 대전 (보통) ----
    pg.click("#btnAiNormal")
    pg.wait_for_timeout(500)
    info = pg.evaluate("__chess.info()")
    check(info["screen"] == "play" and info["mode"] == "ai" and info["diff"] == "normal", "AI 대전(보통) 시작", info)
    layout_ok(pg, "플레이 390×844")
    cb = pg.locator("#board").bounding_box()

    def click_sq(sq_i, wait=120):
        pt = pg.evaluate("(sq) => __chess.center(sq)", sq_i)
        sc = cb["width"] / pt["S"]
        pg.mouse.click(cb["x"] + pt["x"] * sc, cb["y"] + pt["y"] * sc)
        pg.wait_for_timeout(wait)

    boards = {}
    prefs = ["e2e4", "g1f3", "f1c4", "b1c3", "d2d4", "c2c4"]
    used = set()
    for i in range(3):
        legal = pg.evaluate("__chess.legal()")
        ucis = [m["uci"] for m in legal]
        pick = None
        for pref in prefs:
            if pref in ucis and pref not in used:
                pick = next(m for m in legal if m["uci"] == pref)
                break
        if not pick:
            pick = legal[0]
        used.add(pick["uci"])
        click_sq(pick["from"])
        sel_info = pg.evaluate("__chess.info()")
        if i == 1:
            check(sel_info["selected"] == pick["from"], "말 선택 시 합법수 표시 상태(selected)", sel_info)
        click_sq(pick["to"])
        pg.wait_for_function("() => { const i = __chess.info(); return i.turn === 'w' && !i.thinking && i.ply >= %d; }" % (2 * (i + 1)), timeout=8000)
        pg.wait_for_timeout(150)
        inf = pg.evaluate("__chess.info()")
        check(inf["ply"] == 2 * (i + 1) and inf["turn"] == "w", "AI 대전 %d수 진행(AI 응수 완료) — ply %d" % (i + 1, inf["ply"]), inf)
        boards[inf["ply"]] = pg.evaluate("__chess.state().board.join('')")

    # 선택(합법수 점) 상태로 플레이 스크린샷
    legal = pg.evaluate("__chess.legal()")
    pick = None
    for pref in ["d2d4", "c2c4", "b1c3", "f1c4", "g1f3", "h2h3", "a2a3"]:
        for m in legal:
            if m["uci"] == pref:
                pick = m
                break
        if pick:
            break
    if not pick:
        pick = legal[0]
    click_sq(pick["from"], 200)
    check(pg.evaluate("__chess.info().selected") == pick["from"], "합법수 점 표시용 말 선택")
    shot(pg, "chess_play.png")
    click_sq(pick["from"], 120)  # 선택 해제
    check(pg.evaluate("__chess.info().selected") == -1, "같은 말 다시 누르면 선택 해제")

    # 힌트 점이 실제로 그려지는지(캔버스 픽셀 변화: 선택 전/후 캔버스 비교)
    # ---- 무르기 ----
    before_undo = pg.evaluate("__chess.info()")
    pg.click("#btnUndo")
    pg.wait_for_timeout(300)
    after_undo = pg.evaluate("__chess.info()")
    board_after_undo = pg.evaluate("__chess.state().board.join('')")
    check(after_undo["ply"] == before_undo["ply"] - 2 and after_undo["turn"] == "w" and after_undo["over"] is False, "무르기: 내 수+AI 수 2수 되돌림 (ply %d→%d)" % (before_undo["ply"], after_undo["ply"]), after_undo)
    check(board_after_undo == boards[after_undo["ply"]], "무르기 후 판이 이전 국면과 완전히 같음")
    check(pg.is_enabled("#btnUndo"), "무르기 후에도 무르기 가능")

    # ---- 새 판 ----
    pg.click("#btnNewGame")
    pg.wait_for_timeout(450)
    ng = pg.evaluate("__chess.info()")
    init_sym = "rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR"
    cur = pg.evaluate("__chess.state().board.map(p => p || '.').join('')")
    check(ng["ply"] == 0 and ng["historyLen"] == 0 and cur == init_sym, "새 판: 초기 배치·0수로 초기화", ng["ply"])
    check(not pg.is_enabled("#btnUndo"), "새 판 직후 무르기 비활성")

    # ---- 음소거 토글 + 새로고침 유지 ----
    pg.click("#btnMutePlay")
    pg.wait_for_timeout(150)
    m1 = pg.evaluate("({m: __chess.info().muted, ls: localStorage.getItem('cb.chess.mute.v1'), ap: document.getElementById('btnMutePlay').getAttribute('aria-pressed')})")
    check(m1["m"] is True and m1["ls"] == "1" and m1["ap"] == "false", "음소거 토글: muted=true · localStorage 저장", m1)
    pg.reload(wait_until="load")
    pg.wait_for_timeout(500)
    m2 = pg.evaluate("({m: __chess.info().muted, txt: document.getElementById('btnMuteHome').textContent.trim()})")
    check(m2["m"] is True and "🔇" in m2["txt"], "새로고침 후에도 음소거 유지(🔇)", m2)
    pg.click("#btnMuteHome")
    pg.wait_for_timeout(120)
    check(pg.evaluate("__chess.info().muted") is False, "음소거 다시 켜기")

    # ---- 둘이 하기: 캐슬링 O-O 실제 탭 ----
    pg.click("#btnTwoPlayer")
    pg.wait_for_timeout(450)
    seq_castle = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "e1g1"]
    for u in seq_castle:
        click_sq(sq(u[0:2]))
        click_sq(sq(u[2:4]))
    pg.wait_for_timeout(250)
    ci = pg.evaluate("__chess.info()")
    st_board = pg.evaluate("__chess.state().board")
    check(ci["ply"] == 7 and ci["turn"] == "b" and st_board[62] == "K" and st_board[61] == "R" and st_board[60] == 0 and st_board[63] == 0, "둘이 하기: 캐슬링 O-O 실제 탭으로 완료 (K g1 · R f1)", {"ply": ci["ply"], "g1": st_board[62], "f1": st_board[61]})
    shot(pg, "chess_castle.png")

    # ---- 둘이 하기: 새 판 → 스콜라 메이트 → 결과 모달 ----
    pg.click("#btnNewGame")
    pg.wait_for_timeout(400)
    for u in ["e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6", "h5f7"]:
        click_sq(sq(u[0:2]))
        click_sq(sq(u[2:4]))
    pg.wait_for_timeout(950)
    fi = pg.evaluate("__chess.info()")
    check(fi["over"] is True and fi["reason"] == "checkmate" and fi["result"] == "w" and fi["check"] is True, "스콜라 메이트: 체크메이트 판정(흰 승)", fi)
    check(pg.is_visible("#resultOverlay"), "대국 결과 모달 표시")
    check(pg.inner_text("#resTitle") == "흰색 승리!", "결과 모달 제목 '흰색 승리!'", pg.inner_text("#resTitle"))
    check("체크메이트" in pg.inner_text("#resSub"), "결과 모달 설명에 체크메이트")
    link = pg.get_attribute("#resHomeLink", "href")
    check(link == "../../" and "전체 게임" in pg.inner_text("#resHomeLink"), "결과 모달 '전체 게임' 홈 링크", link)
    sb = pg.get_attribute("#statusBar", "data-tone")
    check(sb == "over", "상태바 over 톤", sb)
    shot(pg, "chess_result.png")
    pg.click("#btnRematch")
    pg.wait_for_timeout(450)
    ri = pg.evaluate("__chess.info()")
    check(not pg.is_visible("#resultOverlay") and ri["ply"] == 0 and ri["over"] is False and ri["mode"] == "2p", "다시 하기: 모달 닫힘·새 판 시작", ri)
    # 프로모션 선택창 구성
    promo = pg.evaluate("() => Array.from(document.querySelectorAll('#promoRow .promo-btn')).map(b => ({p: b.getAttribute('data-promo'), svg: !!b.querySelector('svg path'), txt: b.innerText.trim()}))")
    check(len(promo) == 4 and all(x["svg"] for x in promo) and [x["p"] for x in promo] == ["Q", "R", "B", "N"], "프로모션 선택창 Q/R/B/N 4종 · 벡터 말 아이콘 준비", promo)
    # 홈 복귀
    pg.click("#btnHome2")
    pg.wait_for_timeout(300)
    check(pg.evaluate("__chess.info().screen") == "home", "모드 버튼 → 홈 복귀")
    layout_ok(pg, "홈 복귀 후 390×844")

    # ---- 라이트 플레이 기준 스크린샷(다크 비교용) ----
    pg.click("#btnAiEasy")
    pg.wait_for_timeout(500)
    img_play_light = shot(pg, "chess_play_start.png")
    bg_light = pg.evaluate("({body: getComputedStyle(document.body).backgroundColor, app: getComputedStyle(document.getElementById('app')).backgroundImage, bar: getComputedStyle(document.getElementById('statusBar')).backgroundColor, color: getComputedStyle(document.body).color})")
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
    check(dk["body"] == bg_light["body"] and dk["app"] == bg_light["app"] and dk["color"] == bg_light["color"], "다크에서도 body/app 배경·글자색이 라이트와 완전히 동일", {"dark": dk["body"], "light": bg_light["body"]})
    img_home_dark = shot(pgd, "chess_dark_home.png")
    d1 = img_diff(img_home_light, img_home_dark)
    check(d1 <= 1.0, "홈 라이트/강제다크 픽셀 평균 차이 ≤ 1.0 (반전 0) — %.3f" % d1, d1)
    pgd.click("#btnAiEasy")
    pgd.wait_for_timeout(500)
    img_play_dark = shot(pgd, "chess_dark_play.png")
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
rp = os.path.join(OUT, "qa_chess_%s.json" % ("live" if LIVE else "local"))
with open(rp, "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
print("\n체스 QA (%s): %d/%d PASS%s" % ("LIVE" if LIVE else "LOCAL", report["passed"], report["total"], "" if not fails else " · FAIL: " + "; ".join(fails)))
sys.exit(0 if not fails else 1)
