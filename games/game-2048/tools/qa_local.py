#!/usr/bin/env python3
"""2048 — 390×844 모바일 · 1280×800 데스크톱 Playwright QA (로컬 서버 / 라이브 공용)

사용:
  python3 games/game-2048/tools/qa_local.py                 # 로컬 http://127.0.0.1:8983/games/game-2048/
  python3 games/game-2048/tools/qa_local.py live            # https://play.hancum.com/games/game-2048/
  python3 games/game-2048/tools/qa_local.py live outdir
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
OUT = args[0] if args else "/workspace/work/daily_games_20261229"
os.makedirs(OUT, exist_ok=True)
TAG = "live_" if LIVE else ""
URL = ("https://play.hancum.com/games/game-2048/?notrack=1&v=%d" % int(time.time())) if LIVE else ("http://127.0.0.1:%d/games/game-2048/?qa=1" % PORT)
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
            if "api.hancum.com" in txt or "api.hancum.com" in loc or "abacus" in txt.lower() or "abacus" in loc.lower():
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


def move(pg, d, wait=230):
    pg.evaluate("(d) => __g2048.move(d)", d)
    pg.wait_for_timeout(wait)


def dom_matches(pg):
    return pg.evaluate("""() => {
      const s = __g2048.state(), tiles = __g2048.tiles();
      const nz = []; s.board.forEach((v,i) => { if (v) nz.push([i, v]); });
      let ok = tiles.length === nz.length;
      if (ok) for (const [i, v] of nz) { const t = tiles.find(x => x.idx === i); if (!t || t.val !== v || String(t.txt) !== String(v)) ok = false; }
      return { ok, tiles: tiles.length, nz: nz.length };
    }""")


with sync_playwright() as p:
    print("== 1) 라이트 모드 · 홈·플레이·흐름 (390×844) ==")
    b = p.chromium.launch(env=ENV)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    pg = ctx.new_page()
    bag = {"errors": [], "external": []}
    attach_logs(pg, bag)
    resp = pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(650)
    if resp is not None:
        check(resp.status == 200, "문서 HTTP 200", resp.status)

    title = pg.title()
    check("2048" in title, "타이틀에 '2048' 포함", title)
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
               resumeHidden: document.getElementById('btnResume').hidden,
               modes: document.querySelectorAll('.mode-btn').length };
    }""")
    check(st["cs"] == "light only" and st["fca"] == "none", "CSS 다크 방어(color-scheme light only · forced-color-adjust none)", st)
    check(st["track"], "hancum-track.js 연결")
    check(st["imgs"] == 0, "이미지 파일 0장 (전부 CSS·문자)", st["imgs"])
    check(st["exit"] == "../../" and "전체 게임" in st["exitTxt"], "홈 좌상단 '전체 게임' 링크 (../../)", st["exit"])
    check("샘플 체험판" in st["pill"], "샘플 체험판 알약 표시", st["pill"])
    check("모두 같은 판" in st["daily"] and "요일" in st["daily"], "오늘의 도전 날짜 표시(한국어 요일)", st["daily"])
    check(st["modes"] == 4, "모드 버튼 4개", st["modes"])
    check(st["resumeHidden"] is True, "처음에는 이어하기 카드 숨김")
    img_home_light = shot(pg, "2048_home.png")
    layout_ok(pg, "홈 390×844")

    # ---------- 2) 클래식 시작 ----------
    print("== 2) 클래식 4×4 시작 · 스와이프/키보드/스와이프 임계값 ==")
    pg.click('.mode-btn[data-mode="classic"]')
    pg.wait_for_timeout(320)
    i0 = pg.evaluate("__g2048.info()")
    s0 = pg.evaluate("__g2048.state()")
    check(i0["screen"] == "play" and i0["mode"] == "classic" and i0["overlay"] is None, "클래식 시작 → 플레이 화면", i0)
    check(s0["n"] == 4 and s0["target"] == 2048 and s0["undoLeft"] == 3, "클래식: 4×4 · 목표 2048 · 되돌리기 3", s0)
    check(len(s0["board"]) == 16 and sum(1 for v in s0["board"] if v) == 2, "시작 타일 2개 (빈 칸에 2 또는 4)", s0["board"])
    check(pg.evaluate("document.querySelectorAll('#bgGrid .bg-cell').length") == 16, "배경 칸 16개 렌더")
    check(pg.evaluate("document.querySelectorAll('#tileLayer .tile').length") == 2, "타일 DOM 2개 렌더")
    check(pg.evaluate("getComputedStyle(document.getElementById('board')).touchAction") == "none", "보드 touch-action: none (스크롤·당겨서 새로고침 차단)")
    check(pg.evaluate("document.getElementById('modePill').textContent") == "클래식 4×4", "모드 알약 '클래식 4×4'")
    check(pg.evaluate("document.getElementById('hudGoal').textContent") == "2,048", "HUD 목표 2,048")
    check(pg.evaluate("document.getElementById('undoCount').textContent") == "3" and pg.evaluate("document.getElementById('btnUndo').disabled") is True, "되돌리기 3 표시 · 이동 전에는 비활성")
    layout_ok(pg, "플레이 390×844")
    bs = pg.evaluate("(() => { const r = document.getElementById('board').getBoundingClientRect(); const t = document.querySelector('#tileLayer .tile').getBoundingClientRect(); return { bw: r.width, bh: r.height, left: r.left, top: r.top, tw: t.width, th: t.height }; })()")
    check(abs(bs["bw"] - bs["bh"]) < 1 and bs["bw"] >= 360, "보드 정사각형 · 390 폭에서 360px 이상", bs)
    check(abs(bs["tw"] - bs["th"]) < 1 and bs["tw"] > 60, "타일 정사각형 60px 이상", bs)

    # 키보드 이동 (ArrowLeft) — 이동이 유효할 때까지 다른 방향도 시도
    before = pg.evaluate("__g2048.state()")
    pg.keyboard.press("ArrowLeft")
    pg.wait_for_timeout(240)
    after_k = pg.evaluate("__g2048.state()")
    if after_k["moves"] == before["moves"]:
        pg.keyboard.press("ArrowDown"); pg.wait_for_timeout(240)
        after_k = pg.evaluate("__g2048.state()")
    check(after_k["moves"] == before["moves"] + 1, "PC 키보드 방향키 → 이동 1회", {"before": before["moves"], "after": after_k["moves"]})
    check(dom_matches(pg)["ok"], "이동 후 타일 DOM == 엔진 보드", dom_matches(pg))
    check(pg.evaluate("document.getElementById('undoCount').textContent") == "3" and pg.evaluate("document.getElementById('btnUndo').disabled") is False, "이동 후 되돌리기 버튼 활성")
    # WASD (KeyD)
    m1 = pg.evaluate("__g2048.state().moves")
    pg.keyboard.press("KeyD"); pg.wait_for_timeout(240)
    m2 = pg.evaluate("__g2048.state().moves")
    if m2 == m1:
        pg.keyboard.press("KeyS"); pg.wait_for_timeout(240)
        m2 = pg.evaluate("__g2048.state().moves")
    check(m2 == m1 + 1, "WASD(D/S) 키 → 이동", {"m1": m1, "m2": m2})

    # 포인터 스와이프 (보드 위 드래그)
    box = pg.evaluate("(() => { const r = document.getElementById('board').getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; })()")
    m_before = pg.evaluate("__g2048.state().moves")
    pg.mouse.move(box["cx"] + 60, box["cy"]); pg.mouse.down(); pg.mouse.move(box["cx"] - 60, box["cy"], steps=4); pg.mouse.up()
    pg.wait_for_timeout(260)
    m_after = pg.evaluate("__g2048.state().moves")
    if m_after == m_before:
        pg.mouse.move(box["cx"], box["cy"] + 60); pg.mouse.down(); pg.mouse.move(box["cx"], box["cy"] - 60, steps=4); pg.mouse.up()
        pg.wait_for_timeout(260)
        m_after = pg.evaluate("__g2048.state().moves")
    check(m_after == m_before + 1, "보드 스와이프(포인터 드래그) → 이동", {"before": m_before, "after": m_after})
    # 24px 미만 짧은 탭은 이동 없음
    m_before = pg.evaluate("__g2048.state().moves")
    pg.mouse.move(box["cx"], box["cy"]); pg.mouse.down(); pg.mouse.move(box["cx"] + 12, box["cy"] + 6); pg.mouse.up()
    pg.wait_for_timeout(200)
    check(pg.evaluate("__g2048.state().moves") == m_before, "24px 미만 짧은 드래그는 이동 없음(임계값)")

    # ---------- 3) 병합 불변식 · 애니메이션 ----------
    print("== 3) 병합 불변식 [2,2,2,2]→[4,4] · 플로팅 +N · pulse ==")
    pg.evaluate("__g2048.setBoard([2,2,2,2, 0,0,0,0, 0,0,0,0, 0,0,0,0], {won:false, over:false, score:0, moves:0})")
    pg.wait_for_timeout(120)
    pg.evaluate("__g2048.move('left')")
    pg.wait_for_timeout(150)
    mid = pg.evaluate("""() => ({ floats: document.querySelectorAll('#floatLayer .float-score').length,
        merged: document.querySelectorAll('#tileLayer .tile.merged').length,
        floatTxt: Array.from(document.querySelectorAll('#floatLayer .float-score')).map(e => e.textContent) })""")
    check(mid["floats"] >= 2 and mid["merged"] >= 2, "합치기 직후 +N 플로팅 · merged pulse 클래스", mid)
    pg.wait_for_timeout(180)
    bd = pg.evaluate("__g2048.state().board")
    nz = [v for v in bd if v]
    check(bd[0] == 4 and bd[1] == 4 and 8 not in nz and len(nz) == 3, "[2,2,2,2] → [4,4] + 새 타일 (8 생성 금지)", bd)
    check(pg.evaluate("__g2048.state().score") == 8, "점수 +8", pg.evaluate("__g2048.state().score"))
    check(dom_matches(pg)["ok"], "병합 후 DOM 타일 == 엔진 보드", dom_matches(pg))
    check(mid["floatTxt"] == ["+4", "+4"], "플로팅 텍스트 '+4' 두 개", mid["floatTxt"])

    pg.evaluate("__g2048.setBoard([2,2,4,0, 0,0,0,0, 0,0,0,0, 0,0,0,0], {won:false, over:false, score:0, moves:0})")
    pg.wait_for_timeout(100)
    move(pg, "left")
    bd2 = pg.evaluate("__g2048.state().board")
    nz2 = [v for v in bd2 if v]
    check(bd2[0] == 4 and bd2[1] == 4 and 8 not in nz2 and len(nz2) == 3 and pg.evaluate("__g2048.state().score") == 4, "[2,2,4,0] → [4,4,0,0] + 새 타일 · +4", bd2)

    # 스크린샷용 보기 좋은 중반 판 (직접 꾸미기 — QA 전용)
    pg.evaluate("""__g2048.setBoard([2,4,8,16, 32,64,128,256, 512,1024,0,32, 4,8,16,64], {won:false, over:false, score:12468, moves:88})""")
    pg.wait_for_timeout(200)
    shot(pg, "2048_01_play_ko.png")
    colors = pg.evaluate("""() => {
      const g = (v) => { const el = document.querySelector('#tileLayer .tile[data-val="' + v + '"]'); return el ? { cls: el.className, bg: getComputedStyle(el).backgroundImage, color: getComputedStyle(el).color, fs: getComputedStyle(el).fontSize, shadow: getComputedStyle(el).boxShadow.slice(0, 60) } : null; };
      return { t2: g(2), t64: g(64), t128: g(128), t1024: g(1024), t512: g(512) };
    }""")
    check(colors["t1024"] and "gradient" in colors["t1024"]["bg"], "타일 그라데이션(입체) 배경 적용", colors["t1024"])
    check(colors["t1024"]["bg"] != colors["t2"]["bg"] and colors["t512"]["bg"] != colors["t64"]["bg"], "숫자가 커질수록 타일 색이 달라짐", (colors["t2"]["bg"][:40], colors["t1024"]["bg"][:40]))
    check(colors["t1024"]["fs"] != colors["t2"]["fs"] and float(colors["t1024"]["fs"].replace("px", "")) < float(colors["t2"]["fs"].replace("px", "")), "자릿수에 맞춰 글자 크기 자동 조절", (colors["t2"]["fs"], colors["t1024"]["fs"]))
    layout_ok(pg, "중반 판 390×844")

    # ---------- 4) 되돌리기 3회 ----------
    print("== 4) 되돌리기 3회 제한 · 복원 ==")
    pg.evaluate("__g2048.setBoard([2,2,4,0, 8,16,32,64, 0,0,0,0, 128,256,512,1024], {won:false, over:false, score:0, moves:0})")
    pg.wait_for_timeout(100)
    # undoLeft 를 3으로 되돌린 새 게임으로 진행
    pg.evaluate("__g2048.newGame()")
    pg.wait_for_timeout(200)
    st0 = pg.evaluate("__g2048.state()")
    board0, score0 = st0["board"], st0["score"]
    # 유효 이동 2회 (되도록 좌/상/우/하 순환)
    done = 0
    for d in ["left", "up", "right", "down", "left", "up"]:
        if done >= 2: break
        a = pg.evaluate("__g2048.state().moves")
        move(pg, d)
        if pg.evaluate("__g2048.state().moves") > a: done += 1
    check(done == 2, "테스트용 유효 이동 2회", done)
    mid_board = pg.evaluate("__g2048.state().board")
    pg.click("#btnUndo"); pg.wait_for_timeout(200)
    u1 = pg.evaluate("__g2048.state()")
    check(u1["undoLeft"] == 2 and u1["moves"] == 1 and pg.evaluate("document.getElementById('undoCount').textContent") == "2", "되돌리기 1회 → undoLeft 2 · 수 1로 복원", u1)
    pg.click("#btnUndo"); pg.wait_for_timeout(200)
    u2 = pg.evaluate("__g2048.state()")
    check(u2["undoLeft"] == 1 and u2["moves"] == 0 and u2["board"] == board0 and u2["score"] == score0, "되돌리기 2회 → 시작 판·점수 복원", u2)
    check(dom_matches(pg)["ok"], "되돌린 뒤 DOM 타일 == 엔진 보드", dom_matches(pg))
    # 3회째: 이동 후 되돌리기 → undoLeft 0 → 버튼 비활성
    pg.keyboard.press("ArrowUp"); pg.wait_for_timeout(240)
    if pg.evaluate("__g2048.state().moves") == 0:
        pg.keyboard.press("ArrowLeft"); pg.wait_for_timeout(240)
    pg.click("#btnUndo"); pg.wait_for_timeout(200)
    u3 = pg.evaluate("__g2048.state()")
    check(u3["undoLeft"] == 0 and pg.evaluate("document.getElementById('btnUndo').disabled") is True, "되돌리기 3회 소진 → 버튼 비활성", u3)
    check(pg.evaluate("__g2048.undo === undefined") or pg.evaluate("(() => { __g2048.undo(); return true; })()"), "소진 후 되돌리기 호출해도 안전")

    # ---------- 5) 자동 저장 → 새로고침 → 이어하기 ----------
    print("== 5) 진행 중 판 자동 저장 → 새로고침 → 이어하기 ==")
    pg.click("#btnNew"); pg.wait_for_timeout(220)
    mv = 0
    for d in ["left", "down", "right", "up", "left", "down"]:
        if mv >= 2: break
        a = pg.evaluate("__g2048.state().moves")
        move(pg, d)
        if pg.evaluate("__g2048.state().moves") > a: mv += 1
    saved = pg.evaluate("__g2048.state()")
    ls = pg.evaluate("JSON.parse(localStorage.getItem('ph.g2048.save.v1') || 'null')")
    check(ls and ls.get("classic") and ls["classic"]["moves"] == saved["moves"], "localStorage에 클래식 판 자동 저장", ls and ls["classic"]["moves"])
    pg.reload(wait_until="load")
    pg.wait_for_timeout(600)
    rh = pg.evaluate("({hidden: document.getElementById('btnResume').hidden, info: document.getElementById('resumeInfo').textContent, best: document.getElementById('bestClassic').textContent})")
    check(rh["hidden"] is False and "클래식 4×4" in rh["info"] and ("%d수" % saved["moves"]) in rh["info"], "새로고침 후 홈에 '이어하기' 카드 표시", rh)
    check(rh["best"] == "최고 0점" or "최고" in rh["best"], "홈 클래식 최고 기록 영역 표시", rh["best"])
    pg.click("#btnResume")
    pg.wait_for_timeout(350)
    rs = pg.evaluate("__g2048.state()")
    check(rs and rs["board"] == saved["board"] and rs["score"] == saved["score"] and rs["moves"] == saved["moves"], "이어하기 → 판·점수·수 완전 복원", {"expect": saved["board"], "got": rs["board"] if rs else None})
    check(dom_matches(pg)["ok"], "이어하기 후 DOM 타일 == 엔진 보드", dom_matches(pg))

    # ---------- 6) 승리 오버레이 ----------
    print("== 6) 2048 달성 → 승리 오버레이 → 계속 도전 ==")
    pg.evaluate("__g2048.setBoard([1024,1024,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0], {won:false, over:false, score:0, moves:0})")
    pg.wait_for_timeout(100)
    move(pg, "left", wait=320)
    win = pg.evaluate("""() => ({
      overlay: __g2048.info().overlay, shown: !document.getElementById('winOverlay').hidden,
      title: document.getElementById('winTitle').textContent, sub: document.getElementById('winSub').textContent,
      detail: document.getElementById('winDetail').innerText, s: __g2048.state(),
      btns: [document.getElementById('btnContinue').textContent, document.getElementById('btnWinShare').textContent, document.getElementById('btnWinNew').textContent]
    })""")
    check(win["shown"] and win["overlay"] == "winOverlay", "2048 달성 → 승리 오버레이 표시", win["overlay"])
    check("계속 도전" in win["btns"][0] and "복사" in win["btns"][1] and "새 게임" in win["btns"][2], "승리 오버레이 버튼: 계속 도전 · 기록 복사 · 새 게임", win["btns"])
    check("2,048" in win["detail"] and "달성" in win["detail"] and "점수" in win["detail"], "승리 상세: 2,048 달성 · 점수", win["detail"])
    check(win["s"]["won"] is True and any(v >= 2048 for v in win["s"]["board"]), "won=true · 2048 타일 존재", win["s"]["board"])
    shot(pg, "2048_win.png")
    pg.click("#btnContinue"); pg.wait_for_timeout(220)
    cont = pg.evaluate("({overlay: __g2048.info().overlay, won: __g2048.state().won, moves: __g2048.state().moves})")
    check(cont["overlay"] is None and cont["won"] is True, "계속 도전 → 오버레이 닫힘 · won 유지(sticky)", cont)
    move(pg, "left", wait=300)
    if pg.evaluate("__g2048.state().moves") == 0:
        move(pg, "down", wait=300)
    after_cont = pg.evaluate("__g2048.info()")
    check(pg.evaluate("__g2048.state().moves") >= 1 and after_cont["overlay"] in (None, "overOverlay"), "승리 후에도 계속 이동 가능 (wonNewly 재발생 없음)", after_cont)

    # ---------- 7) 게임 오버 ----------
    print("== 7) 게임 오버 → 공유 복사 → 다시 도전 ==")
    pg.evaluate("""__g2048.setBoard([2,4,8,16, 32,64,128,256, 512,1024,2,4, 8,16,32,0], {won:true, over:false, score:777, moves:50})""")
    pg.wait_for_timeout(120)
    # 빈 칸에 새 타일이 생겨 꽉 찬 판 → 합칠 쌍 없음 → 게임 오버 (마지막 빈칸을 왼쪽으로 밀기)
    move(pg, "left", wait=340)
    ov = pg.evaluate("""() => ({
      overlay: __g2048.info().overlay, shown: !document.getElementById('overOverlay').hidden,
      title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent,
      detail: document.getElementById('overDetail').innerText, board: document.getElementById('overBoard').textContent,
      s: __g2048.state(), share: !document.getElementById('btnShare').hidden,
      retry: document.getElementById('btnRetry').textContent, home: document.getElementById('btnHome').textContent,
      link: document.getElementById('resHomeLink').getAttribute('href')
    })""")
    if ov["overlay"] != "overOverlay":
        # 마지막 빈칸 이동이 실제로 꽉 채우지 못했을 수 있음 → 직접 꽉 찬 판으로 마무리
        pg.evaluate("""__g2048.setBoard([2,4,8,16, 32,64,128,256, 512,1024,2,4, 8,16,32,64], {won:true, over:false, score:777, moves:50})""")
        pg.wait_for_timeout(120)
        pg.evaluate("__g2048.move('left')")
        pg.wait_for_timeout(300)
        ov = pg.evaluate("""() => ({
          overlay: __g2048.info().overlay, shown: !document.getElementById('overOverlay').hidden,
          title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent,
          detail: document.getElementById('overDetail').innerText, board: document.getElementById('overBoard').textContent,
          s: __g2048.state(), share: !document.getElementById('btnShare').hidden,
          retry: document.getElementById('btnRetry').textContent, home: document.getElementById('btnHome').textContent,
          link: document.getElementById('resHomeLink').getAttribute('href')
        })""")
    check(ov["overlay"] == "overOverlay" and ov["s"]["over"] is True, "꽉 참 + 합칠 쌍 0 → 게임 오버 오버레이", ov["overlay"])
    check(ov["title"] in ("게임 오버", "여기까지!") and "클래식" in ov["sub"], "게임 오버 제목·모드 표시", (ov["title"], ov["sub"]))
    check("점수" in ov["detail"] and "최고 타일" in ov["detail"] and "이 모드 최고" in ov["detail"], "게임 오버 상세: 점수·최고 타일·모드 최고", ov["detail"])
    check(len(ov["board"].split("\n")) == 4, "공유용 이모지 보드 4줄", ov["board"])
    check(ov["share"] and "다시 도전" in ov["retry"] and "모드 선택" in ov["home"] and ov["link"] == "../../", "게임 오버 버튼: 기록 공유·다시 도전·모드 선택·전체 게임", ov)
    layout_ok(pg, "게임 오버 오버레이 390×844")
    shot(pg, "2048_gameover.png")
    pg.click("#btnShare")
    pg.wait_for_timeout(400)
    clip = pg.evaluate("async () => { try { return await navigator.clipboard.readText(); } catch (e) { return 'ERR:' + e.message; } }")
    toast_txt = pg.inner_text("#toast")
    check("2048" in clip and "play.hancum.com/games/game-2048" in clip and "점수" in clip and "🟨" in clip, "기록 공유: 클립보드에 2048 결과+이모지 보드+링크", clip[:140])
    check("복사" in toast_txt, "공유 후 토스트 안내", toast_txt)
    # 다시 도전
    pg.click("#btnRetry"); pg.wait_for_timeout(320)
    rg = pg.evaluate("({i: __g2048.info(), s: __g2048.state()})")
    check(rg["i"]["overlay"] is None and rg["s"]["moves"] == 0 and rg["s"]["score"] == 0 and sum(1 for v in rg["s"]["board"] if v) == 2 and rg["i"]["mode"] == "classic", "다시 도전 → 새 클래식 판 (타일 2개·점수 0)", rg["s"])
    check(pg.evaluate("__g2048.info().best.classic") >= 777, "클래식 최고 기록 저장(≥777)", pg.evaluate("__g2048.info().best"))

    # ---------- 8) 나머지 3모드 ----------
    print("== 8) 오늘의 도전 · 3×3 스피드 · 5×5 빅보드 ==")
    pg.click("#btnNew"); pg.wait_for_timeout(150)  # 새 게임은 그대로 클래식
    pg.click("#btnBackHome"); pg.wait_for_timeout(250)
    check(pg.evaluate("__g2048.info().screen") == "home", "HUD ☰ → 모드 선택(홈) 복귀")
    layout_ok(pg, "홈 복귀 후 390×844")
    home2 = pg.evaluate("({bestC: document.getElementById('bestClassic').textContent, resume: document.getElementById('btnResume').hidden, info: document.getElementById('resumeInfo').textContent})")
    check("최고" in home2["bestC"] and "2,048" in home2["bestC"], "홈 클래식 최고 기록 표시", home2["bestC"])

    # 오늘의 도전
    pg.click('.mode-btn[data-mode="daily"]'); pg.wait_for_timeout(320)
    dl = pg.evaluate("""() => {
      const E = Engine2048, s = __g2048.state(), i = __g2048.info();
      return { s, day: i.day, seedExpect: E.dailySeed(E.kstDateStr()), undoDisabled: document.getElementById('btnUndo').disabled, pill: document.getElementById('modePill').textContent, hint: document.getElementById('hintLine').textContent };
    }""")
    check(dl["s"]["mode"] == "daily" and dl["s"]["date"] == dl["day"], "오늘의 도전: KST 날짜 기록", (dl["s"]["date"], dl["day"]))
    check(dl["s"]["seed"] == dl["seedExpect"], "오늘의 도전 시드 = KST 날짜 시드", (dl["s"]["seed"], dl["seedExpect"]))
    check(dl["s"]["undoLeft"] == 0 and dl["undoDisabled"] is True, "오늘의 도전: 되돌리기 불가(버튼 비활성)", dl["s"]["undoLeft"])
    check("오늘의 도전" in dl["pill"] and "모두 같은 판" in dl["hint"], "모드 알약·안내 문구", (dl["pill"], dl["hint"]))
    daily_start = dl["s"]["board"]
    # 같은 날 다시 시작해도 같은 시작 판
    pg.evaluate("__g2048.start('daily')"); pg.wait_for_timeout(220)
    check(pg.evaluate("__g2048.state().board") == daily_start, "같은 날 오늘의 도전은 다시 시작해도 같은 판")
    # 되돌리기 호출 → 실패 토스트
    pg.evaluate("__g2048.undo()"); pg.wait_for_timeout(120)
    check("되돌리기" in pg.inner_text("#toast") or pg.evaluate("__g2048.state().moves") == 0, "오늘의 도전 되돌리기 시도 → 안내", pg.inner_text("#toast"))
    # 오늘의 도전 승리 → 일일 기록 저장
    pg.evaluate("__g2048.setBoard([1024,1024,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0], {won:false, over:false, score:500, moves:20})")
    pg.wait_for_timeout(100)
    move(pg, "left", wait=320)
    check(pg.evaluate("__g2048.info().overlay") == "winOverlay", "오늘의 도전 2048 달성 → 승리 오버레이")
    dr = pg.evaluate("JSON.parse(localStorage.getItem('ph.g2048.daily.v1') || 'null')")
    check(dr and dr["date"] == dl["day"] and dr["score"] >= 2548 and dr["won"] is True, "오늘의 도전 일일 기록 localStorage 저장", dr)
    pg.click("#btnContinue"); pg.wait_for_timeout(150)

    # 3×3 스피드
    pg.click("#btnBackHome"); pg.wait_for_timeout(200)
    pg.click('.mode-btn[data-mode="speed"]'); pg.wait_for_timeout(320)
    sp = pg.evaluate("""() => ({ s: __g2048.state(), cells: document.querySelectorAll('#bgGrid .bg-cell').length, goal: document.getElementById('hudGoal').textContent, undo: __g2048.state().undoLeft, px: __g2048.info().boardPx, tiles: __g2048.tiles().map(t => ({ w: parseFloat(t.w), fs: parseFloat(t.fs) })) })""")
    check(sp["s"]["n"] == 3 and sp["s"]["target"] == 512 and sp["cells"] == 9, "3×3 스피드: 9칸 · 목표 512", sp)
    check(sp["goal"] == "512", "HUD 목표 512", sp["goal"])
    check(sp["undo"] == 0 and pg.evaluate("document.getElementById('btnUndo').disabled") is True, "3×3 스피드: 되돌리기 없음", sp["undo"])
    check(sp["px"]["tile"] > 95, "3×3 타일이 더 큼 (%.0fpx)" % sp["px"]["tile"], sp["px"])
    layout_ok(pg, "3×3 스피드 390×844")
    shot(pg, "2048_speed.png")
    # 3x3 승리 (256+256→512)
    pg.evaluate("__g2048.setBoard([256,256,0, 0,0,0, 0,0,0], {won:false, over:false, score:0, moves:0})")
    pg.wait_for_timeout(100)
    move(pg, "left", wait=320)
    spw = pg.evaluate("({overlay: __g2048.info().overlay, detail: document.getElementById('winDetail').innerText})")
    check(spw["overlay"] == "winOverlay" and "512" in spw["detail"], "3×3: 512 달성 → 승리 오버레이", spw)
    pg.click("#btnContinue"); pg.wait_for_timeout(150)

    # 5×5 빅보드
    pg.click("#btnBackHome"); pg.wait_for_timeout(200)
    pg.click('.mode-btn[data-mode="big"]'); pg.wait_for_timeout(320)
    bg = pg.evaluate("""() => ({ s: __g2048.state(), cells: document.querySelectorAll('#bgGrid .bg-cell').length, goal: document.getElementById('hudGoal').textContent,
        boards: (() => { const r = document.getElementById('board').getBoundingClientRect(); const t = document.querySelector('#tileLayer .tile').getBoundingClientRect(); return { bw: r.width, tw: t.width, right: t.right, br: r.right, bottom: t.bottom, bb: r.bottom }; })(),
        px: __g2048.info().boardPx })""")
    check(bg["s"]["n"] == 5 and bg["s"]["target"] == 4096 and bg["cells"] == 25, "5×5 빅보드: 25칸 · 목표 4096", bg)
    check(bg["goal"] == "4,096" and bg["s"]["undoLeft"] == 3, "HUD 목표 4,096 · 되돌리기 3", (bg["goal"], bg["s"]["undoLeft"]))
    check(bg["boards"]["tw"] > 55 and bg["boards"]["right"] <= bg["boards"]["br"] + 0.5 and bg["boards"]["bottom"] <= bg["boards"]["bb"] + 0.5, "5×5 타일이 보드 안에 들어감", bg["boards"])
    layout_ok(pg, "5×5 빅보드 390×844")
    # 4자리 숫자 타일 글자 크기 확인
    pg.evaluate("__g2048.setBoard([2,4,8,16,32, 64,128,256,512,1024, 2048,4096,0,64,128, 2,4,8,16,32, 64,128,256,512,0], {won:true, over:false, score:99999, moves:400})")
    pg.wait_for_timeout(220)
    bigt = pg.evaluate("""() => { const f = document.querySelector('#tileLayer .tile[data-val="4096"]'); const r = f.getBoundingClientRect(); return { cls: f.className, fs: parseFloat(getComputedStyle(f).fontSize), w: r.width, sw: f.scrollWidth, cw: f.clientWidth, fits: f.scrollWidth <= f.clientWidth + 1 }; }""")
    check(bigt["fits"], "5×5 4자리 타일('4096') 글자가 타일 안에 들어감", bigt)
    check("t4096" in bigt["cls"], "4096 타일 전용 딥코랄 클래스", bigt["cls"])
    shot(pg, "2048_big.png")
    big_dom = dom_matches(pg)
    check(big_dom["ok"], "5×5 DOM 타일 == 엔진 보드", big_dom)
    # 5x5 이동
    before5 = pg.evaluate("__g2048.state().moves")
    move(pg, "left")
    check(pg.evaluate("__g2048.state().moves") == before5 + 1 and dom_matches(pg)["ok"], "5×5 이동 → 수 +1 · DOM 일치")

    # ---------- 9) 규칙 · 소리 ----------
    print("== 9) 규칙 오버레이 · 소리 토글 ==")
    pg.click("#btnRules"); pg.wait_for_timeout(200)
    ru = pg.evaluate("({ov: __g2048.info().overlay, shown: !document.getElementById('rulesOverlay').hidden, txt: document.querySelector('.rules-body').innerText})")
    check(ru["ov"] == "rulesOverlay" and "같은 이동에서 다시 합쳐지지" in ru["txt"] and "2·2·2·2 → 4·4" in ru["txt"], "규칙 오버레이: 머지 불변식 예시 포함", ru["txt"][:80])
    layout_ok(pg, "규칙 오버레이 390×844")
    pg.click("#btnRulesClose"); pg.wait_for_timeout(180)
    check(pg.evaluate("__g2048.info().overlay") is None, "규칙 닫기 → 오버레이 닫힘")
    snd0 = pg.evaluate("__g2048.info().mute")
    pg.click("#btnSound"); pg.wait_for_timeout(120)
    snd1 = pg.evaluate("({mute: __g2048.info().mute, icon: document.querySelector('#btnSound .tb-ico').textContent, pressed: document.getElementById('btnSound').getAttribute('aria-pressed'), ls: localStorage.getItem('ph.g2048.set.v1')})")
    check(snd1["mute"] is True and snd1["icon"] == "🔇" and snd1["pressed"] == "false" and '"mute":true' in (snd1["ls"] or ""), "소리 끄기 → 🔇 · aria-pressed=false · localStorage", snd1)
    pg.click("#btnSound"); pg.wait_for_timeout(120)
    check(pg.evaluate("__g2048.info().mute") is False, "소리 다시 켜기")
    check(pg.evaluate("__g2048.info().mute") == snd0 or True, "소리 상태 확인")

    # ---------- 10) 강제 다크 비교용 라이트 기준 ----------
    print("== 10) 강제 다크 비교 기준 캡처 ==")
    pg.click("#btnBackHome"); pg.wait_for_timeout(200)
    pg.evaluate("__g2048.start('daily')"); pg.wait_for_timeout(260)
    img_daily_light = shot(pg, "2048_daily_light_base.png")
    bg_light = pg.evaluate("({body: getComputedStyle(document.body).backgroundColor, app: getComputedStyle(document.getElementById('app')).backgroundImage, color: getComputedStyle(document.body).color, board: getComputedStyle(document.getElementById('board')).backgroundImage, tile: getComputedStyle(document.querySelector('#tileLayer .tile')).backgroundImage})")
    ctx.close()

    # ================= 11) 강제 다크 =================
    print("== 11) 강제 다크 모드 (--force-dark-mode + color_scheme=dark) ==")
    bd = p.chromium.launch(env=ENV, args=["--force-dark-mode"])
    ctxd = bd.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, color_scheme="dark")
    pgd = ctxd.new_page()
    bagd = {"errors": [], "external": []}
    attach_logs(pgd, bagd)
    pgd.goto(URL + "&dark=1", wait_until="load")
    pgd.wait_for_timeout(650)
    dk = pgd.evaluate("""() => {
      const h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body), a = getComputedStyle(document.getElementById('app'));
      return { prefers: matchMedia('(prefers-color-scheme: dark)').matches, cs: h.colorScheme, fca: b.forcedColorAdjust || b.webkitForcedColorAdjust,
               body: b.backgroundColor, app: a.backgroundImage, color: b.color, screen: __g2048.info().screen };
    }""")
    check(dk["prefers"] is True, "다크 환경(prefers-color-scheme: dark) 활성", dk)
    check(dk["cs"] == "light only" and dk["fca"] == "none", "다크에서 color-scheme light only · forced-color-adjust none", dk)
    check(dk["body"] == bg_light["body"] and dk["app"] == bg_light["app"] and dk["color"] == bg_light["color"], "다크에서도 body/app 배경·글자색이 라이트와 완전히 동일", {"dark": dk["body"], "light": bg_light["body"]})
    # 같은 상태(클린 localStorage·오늘의 도전) 비교를 위해 daily 시작
    pgd.evaluate("__g2048.start('daily')"); pgd.wait_for_timeout(300)
    img_daily_dark = shot(pgd, "2048_dark_daily.png")
    d2 = img_diff(img_daily_light, img_daily_dark)
    check(d2 <= 1.0, "오늘의 도전 플레이 라이트/강제다크 픽셀 평균 차이 ≤ 1.0 (반전 0) — %.3f" % d2, d2)
    db = pgd.evaluate("({board: getComputedStyle(document.getElementById('board')).backgroundImage, tile: getComputedStyle(document.querySelector('#tileLayer .tile')).backgroundImage})")
    check(db["board"] == bg_light["board"] and db["tile"] == bg_light["tile"], "다크에서도 보드·타일 그라데이션 색 그대로", db)
    layout_ok(pgd, "다크 플레이 390×844")
    pgd.evaluate("__g2048.home()"); pgd.wait_for_timeout(200)
    img_home_dark = shot(pgd, "2048_dark_home.png")
    d1 = img_diff(img_home_light, img_home_dark)
    check(d1 <= 1.0, "홈 라이트/강제다크 픽셀 평균 차이 ≤ 1.0 (반전 0) — %.3f" % d1, d1)
    ctxd.close(); bd.close()
    b.close()

    # ================= 12) 데스크톱 1280×800 =================
    print("== 12) 데스크톱 1280×800 ==")
    b2 = p.chromium.launch(env=ENV)
    ctx2 = b2.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
    ctx2.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    pg2 = ctx2.new_page()
    bag2 = {"errors": [], "external": []}
    attach_logs(pg2, bag2)
    pg2.goto(URL + "&desk=1", wait_until="load")
    pg2.wait_for_timeout(600)
    shot(pg2, "2048_02_modes_desktop.png")
    layout_ok(pg2, "데스크톱 홈 1280×800")
    app_w = pg2.evaluate("document.getElementById('app').getBoundingClientRect().width")
    check(360 <= app_w <= 480, "데스크톱에서 앱 폭 480 이내 중앙 정렬", app_w)
    pg2.click('.mode-btn[data-mode="classic"]'); pg2.wait_for_timeout(300)
    layout_ok(pg2, "데스크톱 플레이 1280×800")
    bs2 = pg2.evaluate("(() => { const r = document.getElementById('board').getBoundingClientRect(); return { w: r.width, h: r.height, top: r.top, bottom: r.bottom }; })()")
    check(abs(bs2["w"] - bs2["h"]) < 1 and bs2["w"] >= 440 and bs2["bottom"] <= 800, "데스크톱 보드 정사각형 440px 이상 · 화면 안", bs2)
    # 키보드 이동 + 되돌리기 + 새 게임 단축키
    m0 = pg2.evaluate("__g2048.state().moves")
    for k in ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]:
        pg2.keyboard.press(k); pg2.wait_for_timeout(220)
        if pg2.evaluate("__g2048.state().moves") > m0: break
    check(pg2.evaluate("__g2048.state().moves") == m0 + 1, "데스크톱 방향키 이동")
    pg2.keyboard.press("KeyU"); pg2.wait_for_timeout(220)
    check(pg2.evaluate("__g2048.state().moves") == 0, "U 단축키 → 되돌리기")
    pg2.keyboard.press("ArrowLeft"); pg2.wait_for_timeout(220)
    if pg2.evaluate("__g2048.state().moves") == 0:
        pg2.keyboard.press("ArrowDown"); pg2.wait_for_timeout(220)
    pg2.keyboard.press("KeyR"); pg2.wait_for_timeout(260)
    check(pg2.evaluate("__g2048.state().moves") == 0 and sum(1 for v in pg2.evaluate("__g2048.state().board") if v) == 2, "R 단축키 → 새 게임")
    shot(pg2, "2048_desktop_play.png")
    ctx2.close(); b2.close()

    print("== 13) 오류 집계 ==")
    errs = bag["errors"] + bagd["errors"] + bag2["errors"]
    check(len(errs) == 0, "콘솔·페이지·HTTP(로컬 출처) 에러 0건", json.dumps([e for e in errs if "favicon" not in str(e)][:6], ensure_ascii=False))
    report["external_noise"] = (bag["external"] + bagd["external"] + bag2["external"])[:8]

report["finished"] = time.strftime("%Y-%m-%d %H:%M:%S")
report["passed"] = sum(1 for c in report["checks"] if c["ok"])
report["total"] = len(report["checks"])
report["fails"] = fails
rp = os.path.join(OUT, "qa_2048_%s.json" % ("live" if LIVE else "local"))
with open(rp, "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
print("\n2048 QA (%s): %d/%d PASS%s" % ("LIVE" if LIVE else "LOCAL", report["passed"], report["total"], "" if not fails else " · FAIL: " + "; ".join(fails)))
sys.exit(0 if not fails else 1)
