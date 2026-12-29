#!/usr/bin/env python3
"""한글 워들 — 390×844 모바일 · 1280×800 데스크톱 Playwright QA (로컬 서버 / 라이브 공용)

사용:
  python3 games/k-wordle/tools/qa_local.py                 # 로컬 http://127.0.0.1:8984/games/k-wordle/
  python3 games/k-wordle/tools/qa_local.py live            # https://play.hancum.com/games/k-wordle/
  python3 games/k-wordle/tools/qa_local.py live outdir
"""
import os, sys, json, time, threading, http.server, socketserver
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops, ImageStat

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8984
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else "/workspace/work/daily_games_20261229"
os.makedirs(OUT, exist_ok=True)
TAG = "live_" if LIVE else ""
URL = ("https://play.hancum.com/games/k-wordle/?notrack=1&v=%d" % int(time.time())) if LIVE else ("http://127.0.0.1:%d/games/k-wordle/?qa=1" % PORT)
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


def type_jamo(pg, s, wait=60):
    for ch in s:
        pg.evaluate("(j) => __kw.press(j)", ch)
        pg.wait_for_timeout(wait)


def submit(pg, wait=760):
    pg.evaluate("__kw.submit()")
    pg.wait_for_timeout(wait)


with sync_playwright() as p:
    print("== 1) 라이트 모드 · 홈 (390×844) ==")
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
    check("한글 워들" in title, "타이틀에 '한글 워들' 포함", title)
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
               modes: document.querySelectorAll('.mode-btn').length,
               poolN: KWordle.POOL.length };
    }""")
    check(st["cs"] == "light only" and st["fca"] == "none", "CSS 다크 방어(color-scheme light only · forced-color-adjust none)", st)
    check(st["track"], "hancum-track.js 연결")
    check(st["imgs"] == 0, "이미지 파일 0장 (전부 CSS·문자)", st["imgs"])
    check(st["exit"] == "../../" and "전체 게임" in st["exitTxt"], "홈 좌상단 '전체 게임' 링크 (../../)", st["exit"])
    check("샘플 체험판" in st["pill"], "샘플 체험판 알약 표시", st["pill"])
    check("같은 단어" in st["daily"] and "요일" in st["daily"], "오늘의 단어 날짜 표시(한국어 요일)", st["daily"])
    check(st["modes"] == 4, "모드 버튼 4개 (오늘의 단어·쉬움·연습·어려움)", st["modes"])
    check(st["resumeHidden"] is True, "처음에는 이어하기 카드 숨김")
    check(st["poolN"] >= 200, "정답 풀 %d개 로드" % st["poolN"], st["poolN"])
    img_home_light = shot(pg, "kwordle_home.png")
    layout_ok(pg, "홈 390×844")

    # ---------- 2) 오늘의 단어 시작 ----------
    print("== 2) 오늘의 단어 시작 · 판/자판 구조 ==")
    pg.click('.mode-btn[data-mode="daily"]')
    pg.wait_for_timeout(320)
    i0 = pg.evaluate("__kw.info()")
    dw = pg.evaluate("({expect: KWordle.dailyWord(KWordle.kstDateStr()).w, j: KWordle.decompose(KWordle.dailyWord(KWordle.kstDateStr()).w), idx: KWordle.dailyIndex(KWordle.kstDateStr())})")
    check(i0["screen"] == "play" and i0["mode"] == "daily" and i0["overlay"] is None, "오늘의 단어 시작 → 플레이 화면", i0)
    check(i0["word"] == dw["expect"] and i0["answerJ"] == dw["j"] and len(i0["answerJ"]) == 6, "오늘의 단어 = KST 날짜 시드 단어 · 자모 6칸", {"word": i0["word"], "j": "".join(i0["answerJ"])})
    check(pg.evaluate("document.querySelectorAll('#board .row').length") == 6 and pg.evaluate("document.querySelectorAll('#board .cell').length") == 36, "판 6줄 × 6칸 = 36칸")
    check(pg.evaluate("document.querySelectorAll('#board .preview').length") == 6, "줄마다 조합 미리보기 칸 있음")
    check(pg.evaluate("document.querySelectorAll('#keyboard .key').length") == 28, "화면 자판 키 28개 (10+9+9: ⇧·⌫ 포함)", pg.evaluate("document.querySelectorAll('#keyboard .key').length"))
    check(pg.evaluate("document.querySelectorAll('#keyboard .kb-row').length") == 3, "자판 3줄")
    check(pg.evaluate("document.getElementById('hudMode').textContent") == "오늘의 단어" and pg.evaluate("document.getElementById('hudTry').textContent") == "1", "HUD 모드·시도 1/6")
    check(pg.evaluate("document.getElementById('btnHint').hidden") is True, "오늘의 단어: 힌트 버튼 숨김")
    layout_ok(pg, "오늘의 단어 플레이 390×844")
    kb = pg.evaluate("""() => { const k = document.querySelector('#keyboard .key'); const r = k.getBoundingClientRect(); const e = document.getElementById('btnEnter').getBoundingClientRect(); const c = document.querySelector('#board .cell').getBoundingClientRect(); return { kw: r.width, kh: r.height, ew: e.width, bottom: e.bottom, ih: window.innerHeight, cw: c.width, ch: c.height }; }""")
    check(kb["kw"] >= 30 and kb["kh"] >= 38, "키 크기 30px×38px 이상 (터치 가능)", kb)
    check(kb["bottom"] <= kb["ih"] - 2, "입력 버튼이 화면 안에 들어옴", kb)
    check(abs(kb["cw"] - kb["ch"]) < 1 and kb["cw"] >= 42, "셀 정사각형 42px 이상 (%.1fpx)" % kb["cw"], kb)

    # ---------- 3) 실시간 조합 미리보기 · 화면 자판 입력 ----------
    print("== 3) 화면 자판 입력 · 실시간 두 글자 미리보기 ==")
    pg.click('#keyboard .key[data-k="ㅎ"]'); pg.wait_for_timeout(60)
    pg.click('#keyboard .key[data-k="ㅏ"]'); pg.wait_for_timeout(60)
    pg.click('#keyboard .key[data-k="ㄱ"]'); pg.wait_for_timeout(80)
    pv = pg.evaluate("({cur: __kw.info().cur, prev: document.querySelector('#board .row[data-row=\"0\"] .preview').textContent, shown: document.querySelector('#board .row[data-row=\"0\"] .preview').classList.contains('shown'), ready: document.getElementById('btnEnter').classList.contains('ready')})")
    check(pv["cur"] == list("ㅎㅏㄱ") and pv["prev"] == "학" and pv["shown"], "ㅎ+ㅏ+ㄱ 입력 → 미리보기 '학' 실시간 표시", pv)
    check(pv["ready"] is False, "3칸일 때는 입력 버튼 준비 안 됨")
    pg.click('#keyboard .key[data-k="ㅅ"]'); pg.click('#keyboard .key[data-k="ㅐ"]'); pg.click('#keyboard .key[data-k="ㅇ"]')
    pg.wait_for_timeout(120)
    pv2 = pg.evaluate("({cur: __kw.info().cur, prev: document.querySelector('#board .row[data-row=\"0\"] .preview').textContent, ready: document.getElementById('btnEnter').classList.contains('ready'), cells: Array.from(document.querySelectorAll('#board .row[data-row=\"0\"] .cell')).map(c => c.textContent).join('')})")
    check(pv2["cur"] == list("ㅎㅏㄱㅅㅐㅇ") and pv2["prev"] == "학생", "6칸 완성 → 미리보기 '학생' (ㅎㅏㄱㅅㅐㅇ → 학생)", pv2)
    check(pv2["cells"] == "ㅎㅏㄱㅅㅐㅇ" and pv2["ready"] is True, "셀 6칸에 자모 표시 · 입력 버튼 ready")
    # 삭제
    pg.click('#keyboard .key[data-k="BACK"]'); pg.wait_for_timeout(80)
    pv3 = pg.evaluate("({cur: __kw.info().cur, prev: document.querySelector('#board .row[data-row=\"0\"] .preview').textContent, ready: document.getElementById('btnEnter').classList.contains('ready')})")
    check(pv3["cur"] == list("ㅎㅏㄱㅅㅐ") and pv3["ready"] is False, "⌫ 삭제 → 5칸 · 입력 버튼 해제", pv3)
    # 6칸 미만 제출 → 흔들림 + 토스트
    pg.evaluate("__kw.submit()"); pg.wait_for_timeout(200)
    sh = pg.evaluate("({g: __kw.info().guesses.length, toast: document.getElementById('toast').textContent, shake: document.querySelector('#board .row[data-row=\"0\"]').classList.contains('shake')})")
    check(sh["g"] == 0 and "6칸" in sh["toast"] and sh["shake"], "6칸 미만 입력 → 흔들림 + '6칸을 모두 채워 주세요' 알림", sh)
    pg.wait_for_timeout(300)
    # 비우기
    for _ in range(5):
        pg.click('#keyboard .key[data-k="BACK"]')
    pg.wait_for_timeout(120)
    check(pg.evaluate("__kw.info().cur.length") == 0, "⌫ 5회 → 입력 비움")

    # ---------- 4) ⇧ 쌍자음 토글 ----------
    print("== 4) ⇧ 쌍자음 토글 ==")
    before = pg.evaluate("Array.from(document.querySelectorAll('#keyboard .key')).map(b => b.textContent)")
    pg.click('#keyboard .key[data-k="SHIFT"]'); pg.wait_for_timeout(120)
    sh1 = pg.evaluate("""() => { const b = document.querySelector('#keyboard .key[data-k="SHIFT"]'); const g = k => document.querySelector('#keyboard .key[data-k="' + k + '"]').textContent; return { on: b.classList.contains('on'), pressed: b.getAttribute('aria-pressed'), g: g('ㄱ'), b: g('ㅂ'), j: g('ㅈ'), d: g('ㄷ'), s: g('ㅅ'), ae: g('ㅐ'), e: g('ㅔ'), shift: __kw.info().shift }; }""")
    check(sh1["on"] and sh1["pressed"] == "true" and sh1["shift"] is True, "⇧ 토글 ON", sh1)
    check(sh1["g"] == "ㄲ" and sh1["b"] == "ㅃ" and sh1["j"] == "ㅉ" and sh1["d"] == "ㄸ" and sh1["s"] == "ㅆ" and sh1["ae"] == "ㅒ" and sh1["e"] == "ㅖ", "⇧ ON: ㄱ→ㄲ · ㅂ→ㅃ · ㅈ→ㅉ · ㄷ→ㄸ · ㅅ→ㅆ · ㅐ→ㅒ · ㅔ→ㅖ", sh1)
    pg.click('#keyboard .key[data-k="ㄱ"]'); pg.wait_for_timeout(80)
    check(pg.evaluate("__kw.info().cur") == ["ㄲ"], "⇧ ON에서 ㄱ 키 → ㄲ 입력 (쌍자음 1칸)", pg.evaluate("__kw.info().cur"))
    pg.click('#keyboard .key[data-k="SHIFT"]'); pg.wait_for_timeout(100)
    sh2 = pg.evaluate("({on: document.querySelector('#keyboard .key[data-k=\"SHIFT\"]').classList.contains('on'), g: document.querySelector('#keyboard .key[data-k=\"ㄱ\"]').textContent})")
    check(sh2["on"] is False and sh2["g"] == "ㄱ", "⇧ 다시 누르면 OFF · 기본 자모로 복귀", sh2)
    pg.evaluate("__kw.backspace()"); pg.wait_for_timeout(80)

    # ---------- 5) 판정 · 중복 자모 2단계 ----------
    print("== 5) 판정(초록/노랑/회색) · 중복 자모 2단계 · 키 색 우선순위 ==")
    pg.click('#btnBackHome'); pg.wait_for_timeout(200)
    pg.click('.mode-btn[data-mode="practice"]'); pg.wait_for_timeout(300)
    pr = pg.evaluate("__kw.info()")
    check(pr["screen"] == "play" and pr["mode"] == "practice" and pr["over"] is False, "연습 무제한 시작", pr["mode"])
    check(pg.evaluate("__kw.setWord('방석')") is True, "QA: 연습 판 정답을 '방석'으로 고정")
    pg.wait_for_timeout(80)
    type_jamo(pg, "ㄱㅏㅇㅅㅏㄴ")  # 강산 → 🟨🟩🟩🟩⬜⬜
    pg.wait_for_timeout(100)
    check(pg.evaluate("document.querySelector('#board .row[data-row=\"0\"] .preview').textContent") == "강산", "입력 ㄱㅏㅇㅅㅏㄴ 미리보기 = 강산")
    submit(pg)
    j1 = pg.evaluate("""() => {
      const cells = Array.from(document.querySelectorAll('#board .row[data-row="0"] .cell'));
      const cls = cells.map(c => (c.className.match(/st-([a-z]+)/) || [])[1]);
      const keys = {}; document.querySelectorAll('#keyboard .key').forEach(k => { const j = k.dataset.k; if (['SHIFT','BACK'].includes(j)) return; const m = k.className.match(/st-([a-z]+)/); if (m) keys[j] = m[1]; });
      return { info: __kw.info(), cls, txt: cells.map(c => c.textContent).join(''), keys, preview: document.querySelector('#board .row[data-row="0"] .preview').textContent,
        bg: { c: getComputedStyle(cells[1]).backgroundImage, p: getComputedStyle(cells[0]).backgroundImage, a: getComputedStyle(cells[4]).backgroundImage }, tryTxt: document.getElementById('hudTry').textContent };
    }""")
    check(j1["info"]["guesses"][0] == list("ㄱㅏㅇㅅㅏㄴ") and j1["cls"] == ["present", "correct", "correct", "correct", "absent", "absent"], "방석/강산 → 🟨🟩🟩🟩⬜⬜ 판정", j1["cls"])
    check(j1["txt"] == "ㄱㅏㅇㅅㅏㄴ" and j1["info"]["results"][0] == ["present", "correct", "correct", "correct", "absent", "absent"], "케이스별 자모가 그대로 셀에 표시", j1["txt"])
    check(j1["bg"]["c"] != j1["bg"]["p"] and j1["bg"]["p"] != j1["bg"]["a"], "초록·노랑·회색 셀 배경이 각각 다름", j1["bg"])
    check(j1["keys"].get("ㅏ") == "correct" and j1["keys"].get("ㅇ") == "correct" and j1["keys"].get("ㅅ") == "correct" and j1["keys"].get("ㄱ") == "present" and j1["keys"].get("ㄴ") == "absent", "자판 키 색: 초록>노랑>회색 (ㅏㅇㅅ=초록 · ㄱ=노랑 · ㄴ=회색)", j1["keys"])
    check(j1["preview"] == "강산" and j1["tryTxt"] == "2", "판정 후 미리보기 유지 · 다음 시도 2/6", (j1["preview"], j1["tryTxt"]))
    check(pg.evaluate("Array.from(document.querySelectorAll('#board .row[data-row=\"1\"] .piece, #board .row[data-row=\"1\"] .cell')).every(c => c.textContent === '')"), "다음 줄은 비어 있음")

    # 중복 자모 판정 (화면 DOM)
    pg.evaluate("__kw.setWord('방석')"); pg.wait_for_timeout(80)
    type_jamo(pg, "ㄱㅏㅇㅅㅏㄴ"); pg.wait_for_timeout(80)
    submit(pg)
    pg.evaluate("__kw.setWord('방석')"); pg.wait_for_timeout(80)
    # 방석: ㅂㅏㅇㅅㅓㄱ / 입력 ㅂㅏㅇㅅㅏㄴ → ㅏ 가 정답에 1개(자리 일치) → 입력의 두 번째 ㅏ 는 회색
    type_jamo(pg, "ㅂㅏㅇㅅㅏㄴ"); pg.wait_for_timeout(80)
    submit(pg)
    dup = pg.evaluate("""() => Array.from(document.querySelectorAll('#board .row[data-row="0"] .cell')).map(c => (c.className.match(/st-([a-z]+)/) || [])[1])""")
    check(dup == ["correct", "correct", "correct", "correct", "absent", "absent"], "중복 자모 DOM 판정: ㅂㅏㅇㅅㅏㄴ vs 방석 → ㅏ 중복은 회색", dup)

    # ---------- 6) 스크린샷용 판 (학생: 학산 판정 + 입력 중 미리보기) ----------
    print("== 6) 스크린샷용 중반 판 ==")
    pg.evaluate("__kw.setWord('학생')"); pg.wait_for_timeout(80)
    type_jamo(pg, "ㅎㅏㄱㅅㅏㄴ"); pg.wait_for_timeout(80)
    submit(pg)
    type_jamo(pg, "ㅎㅏㄱㅅㅐㅇ"); pg.wait_for_timeout(150)
    shot(pg, "kwordle_01_play_ko.png")
    layout_ok(pg, "플레이(학생 중반) 390×844")
    pg.evaluate("__kw.setWord('방석')"); pg.wait_for_timeout(80)
    type_jamo(pg, "ㄱㅏㅇㅅㅏㄴ"); pg.wait_for_timeout(80)
    submit(pg)
    type_jamo(pg, "ㅂㅏㅇㅅㅓㄱ"); pg.wait_for_timeout(150)
    shot(pg, "kwordle_02_judged_ko.png")
    pv4 = pg.evaluate("document.querySelector('#board .row[data-row=\"1\"] .preview').textContent")
    check(pv4 == "방석", "판정된 줄 아래 입력 중 미리보기 = 방석", pv4)

    # ---------- 7) PC 물리 키보드 (두벌식 위치, 한/영 무관) ----------
    print("== 7) PC 물리 키보드 (code 기반 두벌식 위치) ==")
    pg.evaluate("__kw.setWord('학생')"); pg.wait_for_timeout(80)
    for code in ["KeyR", "KeyK", "KeyR", "KeyT", "KeyO", "KeyD"]:  # ㄱ ㅏ ㄱ ㅅ ㅐ ㅇ
        pg.keyboard.press(code); pg.wait_for_timeout(40)
    pk = pg.evaluate("({cur: __kw.info().cur, prev: document.querySelector('#board .row[data-row=\"0\"] .preview').textContent})")
    check(pk["cur"] == list("ㄱㅏㄱㅅㅐㅇ") and pk["prev"] == "각생", "물리 키 Q..M 위치(KeyR=ㄱ KeyK=ㅏ …) → ㄱㅏㄱㅅㅐㅇ · 미리보기 '각생'", pk)
    pg.keyboard.press("Backspace"); pg.wait_for_timeout(60)
    check(pg.evaluate("__kw.info().cur") == list("ㄱㅏㄱㅅㅐ"), "Backspace 물리 키 → 삭제")
    pg.keyboard.press("Enter"); pg.wait_for_timeout(180)
    check(len(pg.evaluate("__kw.info().guesses")) == 0 and "6칸" in pg.inner_text("#toast"), "5칸에서 Enter → 제출 거부 + 알림", pg.inner_text("#toast"))
    pg.wait_for_timeout(300)
    pg.keyboard.press("KeyD"); pg.wait_for_timeout(60)  # ㅇ
    pg.keyboard.press("Enter"); pg.wait_for_timeout(760)
    pkr = pg.evaluate("({g: __kw.info().guesses.length, res: __kw.info().results[0]})")
    check(pkr["g"] == 1 and pkr["res"] == ["absent", "correct", "correct", "correct", "correct", "correct"], "Enter 물리 키 제출 → 판정 (ㄱㅏㄱㅅㅐㅇ vs 학생 → 2~6칸 초록)", pkr)
    # Shift + 물리 키 = 쌍자음
    pg.evaluate("__kw.setWord('학생')"); pg.wait_for_timeout(80)
    pg.keyboard.down("Shift"); pg.keyboard.press("KeyR"); pg.keyboard.up("Shift"); pg.wait_for_timeout(80)
    check(pg.evaluate("__kw.info().cur") == ["ㄲ"], "Shift+물리키(KeyR) → ㄲ", pg.evaluate("__kw.info().cur"))
    pg.keyboard.press("Backspace"); pg.wait_for_timeout(60)

    # ---------- 8) 승리 · 통계 · 공유 ----------
    print("== 8) 승리 → 결과 모달 · 정답/뜻 · 통계 · 도전장 공유 ==")
    pg.evaluate("__kw.setWord('학생')"); pg.wait_for_timeout(80)
    type_jamo(pg, "ㅎㅏㄱㅅㅐㅇ"); pg.wait_for_timeout(80)
    submit(pg, wait=800)
    win = pg.evaluate("""() => ({
      info: __kw.info(), shown: !document.getElementById('resultOverlay').hidden,
      title: document.getElementById('resTitle').textContent, sub: document.getElementById('resSub').textContent,
      answer: document.getElementById('resAnswer').innerText, board: document.getElementById('resBoard').textContent,
      detail: document.getElementById('resDetail').innerText, distRows: document.querySelectorAll('#resDist .dist-row').length,
      distHi: (document.querySelector('#resDist .dist-row.hi .dn') || {}).textContent,
      nextHidden: document.getElementById('btnNext').hidden, retryHidden: document.getElementById('btnRetry').hidden,
      link: document.getElementById('resHomeLink').getAttribute('href'), linkTxt: document.getElementById('resHomeLink').textContent,
      stats: JSON.parse(localStorage.getItem('ph.kwordle.stats.v1') || 'null')
    })""")
    check(win["shown"] and win["info"]["overlay"] == "resultOverlay" and win["info"]["won"] is True and win["info"]["over"] is True, "정답 → 결과 모달 표시 · won/over", win["info"]["overlay"])
    check(win["title"] == "한 번에 정답!" and "연습 무제한" in win["sub"], "1번 시도 정답 → 제목 '한 번에 정답!' · 모드 표시", (win["title"], win["sub"]))
    check("학생" in win["answer"] and "학교에서 공부하는 사람" in win["answer"], "정답 단어 + 뜻 한 줄 표시", win["answer"])
    check(win["board"] == "🟩🟩🟩🟩🟩🟩", "격자 공유 보드 🟩×6", win["board"])
    check("플레이" in win["detail"] and "승률" in win["detail"] and "연속 정답 1" in win["detail"], "통계: 플레이·승률·연속 정답", win["detail"])
    check(win["distRows"] == 6 and win["distHi"] == "1", "시도 분포 6줄 · 이번 시도 강조", (win["distRows"], win["distHi"]))
    check(win["nextHidden"] is False and win["retryHidden"] is False, "연습 모드: '다음 단어' · '다시 도전' 버튼 표시", win)
    check(win["stats"] and win["stats"]["played"] == 1 and win["stats"]["wins"] == 1 and win["stats"]["streak"] == 1 and win["stats"]["maxStreak"] == 1 and win["stats"]["dist"][0] == 1, "통계 localStorage 저장", win["stats"])
    check(win["link"] == "../../" and "전체 게임" in win["linkTxt"], "전체 게임 링크(../../)", win["link"])
    layout_ok(pg, "결과 모달 390×844")
    shot(pg, "kwordle_win.png")
    pg.click("#btnShare"); pg.wait_for_timeout(420)
    clip = pg.evaluate("async () => { try { return await navigator.clipboard.readText(); } catch (e) { return 'ERR:' + e.message; } }")
    check("한글 워들" in clip and "🟩🟩🟩🟩🟩🟩" in clip and "1/6 성공" in clip and "play.hancum.com/games/k-wordle/" in clip, "도전장 공유: 클립보드에 격자+링크 복사", clip[:140])
    check("복사" in pg.inner_text("#toast"), "공유 후 토스트 안내", pg.inner_text("#toast"))

    # 다음 단어
    old_w = pg.evaluate("__kw.info().word")
    pg.click("#btnNext"); pg.wait_for_timeout(320)
    nx = pg.evaluate("__kw.info()")
    check(nx["overlay"] is None and nx["over"] is False and nx["guesses"] == [] and nx["row"] == 0, "다음 단어 → 새 판 (오버레이 닫힘·초기화)", nx)
    check(pg.evaluate("document.querySelectorAll('#board .cell.st-correct, #board .cell.st-absent, #board .cell.st-present').length") == 0, "다음 단어 → 판 비워짐")

    # ---------- 9) 6회 실패 ----------
    print("== 9) 6회 실패 → 결과 모달 ==")
    pg.evaluate("__kw.setWord('학생')"); pg.wait_for_timeout(80)
    for k in range(6):
        pg.evaluate("__kw.type('ㄱㄴㄷㄹㅁㅂ')")
        submit(pg, wait=740)
    lose = pg.evaluate("""() => ({ info: __kw.info(), title: document.getElementById('resTitle').textContent, answer: document.getElementById('resAnswer').innerText,
      boardRows: document.getElementById('resBoard').textContent.split('\\n').length, distHi: document.querySelectorAll('#resDist .dist-row.hi').length,
      stats: JSON.parse(localStorage.getItem('ph.kwordle.stats.v1') || 'null'), emoji: document.getElementById('resEmoji').textContent, nextHidden: document.getElementById('btnNext').hidden })""")
    check(lose["info"]["over"] is True and lose["info"]["won"] is False and lose["info"]["overlay"] == "resultOverlay", "6번 모두 못 맞히면 실패 모달", lose["info"]["over"])
    check(lose["title"] == "아쉬워요!" and "학생" in lose["answer"], "실패 제목 '아쉬워요!' · 정답 공개", (lose["title"], lose["answer"]))
    check(lose["boardRows"] == 6 and lose["distHi"] == 0, "실패 격자 6줄 · 분포 강조 없음", (lose["boardRows"], lose["distHi"]))
    check(lose["stats"]["played"] == 2 and lose["stats"]["wins"] == 1 and lose["stats"]["streak"] == 0 and lose["stats"]["maxStreak"] == 1, "실패 시 연속 정답 0 · 승률 반영", lose["stats"])
    layout_ok(pg, "실패 모달 390×844")
    shot(pg, "kwordle_lose.png")
    # 다시 도전
    pg.click("#btnRetry"); pg.wait_for_timeout(320)
    rt = pg.evaluate("__kw.info()")
    check(rt["overlay"] is None and rt["over"] is False and rt["guesses"] == [] and rt["mode"] == "practice", "다시 도전 → 새 판", rt["mode"])

    # ---------- 10) 쉬움 (힌트 1회) ----------
    print("== 10) 쉬움 (힌트 1회) ==")
    pg.click("#btnBackHome"); pg.wait_for_timeout(200)
    pg.click('.mode-btn[data-mode="easy"]'); pg.wait_for_timeout(300)
    ez = pg.evaluate("({info: __kw.info(), hintHidden: document.getElementById('btnHint').hidden, hintTxt: document.getElementById('hintLine').textContent})")
    check(ez["info"]["mode"] == "easy" and ez["hintHidden"] is False, "쉬움 모드: 힌트 버튼 표시", ez)
    check("힌트 버튼" in ez["hintTxt"], "힌트 안내 문구 표시", ez["hintTxt"])
    pg.click("#btnHint"); pg.wait_for_timeout(220)
    h1 = pg.evaluate("""() => { const i = __kw.info(); return { info: i, hintTxt: document.getElementById('hintLine').textContent, disabled: document.getElementById('btnHint').disabled,
      expect: '💡 힌트: ' + KWordle.hintFor(i.word) + ' — 초성과 모음이에요', toast: document.getElementById('toast').textContent }; }""")
    check(h1["info"]["hintUsed"] is True and h1["disabled"] is True, "힌트 1회 사용 → 버튼 비활성", h1["info"]["hintUsed"])
    check(h1["hintTxt"] == h1["expect"] and "?" in h1["hintTxt"], "힌트 문구: 초성+모음 (예: ㅎㅏ? · ㅅㅐ?)", h1["hintTxt"])
    pg.evaluate("__kw.hint()"); pg.wait_for_timeout(120)
    check(pg.evaluate("__kw.info().hintUsed") is True, "힌트는 1회만 (재사용 불가)")

    # ---------- 11) 어려움 (추측 규칙) ----------
    print("== 11) 어려움 (추측 규칙) ==")
    pg.click("#btnBackHome"); pg.wait_for_timeout(200)
    pg.click('.mode-btn[data-mode="hard"]'); pg.wait_for_timeout(300)
    hd = pg.evaluate("__kw.info()")
    check(hd["mode"] == "hard" and "어려움 규칙" in hd["hint"], "어려움 모드: 규칙 안내 표시", hd["hint"])
    pg.evaluate("__kw.setWord('방석')"); pg.wait_for_timeout(80)
    type_jamo(pg, "ㄱㅏㅇㅅㅏㄴ"); pg.wait_for_timeout(60)
    submit(pg)
    g1 = pg.evaluate("__kw.info().guesses.length")
    pg.evaluate("__kw.type('ㅂㅏㅅㅇㄱㅓ')"); pg.wait_for_timeout(60)
    submit(pg)
    hb = pg.evaluate("({g: __kw.info().guesses.length, toast: document.getElementById('toast').textContent})")
    check(g1 == 1 and hb["g"] == 1 and "어려움 규칙" in hb["toast"], "어려움: 초록 자리(2·3)를 어기면 제출 거부 + 안내", hb)
    pg.wait_for_timeout(300)
    pg.evaluate("__kw.type('ㅂㅏㅇㅅㅓㄴ')"); pg.wait_for_timeout(60)
    submit(pg)
    hb2 = pg.evaluate("({g: __kw.info().guesses.length, toast: document.getElementById('toast').textContent})")
    check(hb2["g"] == 1 and "ㄱ" in hb2["toast"] and "어려움 규칙" in hb2["toast"], "어려움: 노랑 자모(ㄱ) 누락 → 제출 거부", hb2)
    pg.wait_for_timeout(300)
    pg.evaluate("__kw.type('ㅂㅏㅇㅅㅓㄱ')"); pg.wait_for_timeout(60)
    submit(pg, wait=800)  # 방석 정답 → 승리
    hb3 = pg.evaluate("({g: __kw.info().guesses.length, won: __kw.info().won, overlay: __kw.info().overlay})")
    check(hb3["g"] == 2 and hb3["won"] is True, "어려움: 규칙을 지킨 정답 → 승리", hb3)
    pg.click("#btnModalHome"); pg.wait_for_timeout(240)
    check(pg.evaluate("__kw.info().screen") == "home", "'모드 선택' → 홈 복귀")
    layout_ok(pg, "홈 복귀 후 390×844")
    home2 = pg.evaluate("({easy: document.getElementById('bestEasy').textContent, practice: document.getElementById('bestPractice').textContent})")
    check("플레이" in home2["easy"] and "승률" in home2["easy"], "홈에 통계 요약 표시", home2)

    # ---------- 12) 고대비 색약 모드 ----------
    print("== 12) 고대비 색약 모드 (초록/노랑 → 파랑/주황) ==")
    pg.evaluate("__kw.start('practice')"); pg.wait_for_timeout(260)
    pg.evaluate("__kw.setWord('방석')"); pg.wait_for_timeout(60)
    type_jamo(pg, "ㄱㅏㅇㅅㅏㄴ"); pg.wait_for_timeout(60)
    submit(pg)
    base_colors = pg.evaluate("""() => { const c = document.querySelectorAll('#board .row[data-row="0"] .cell'); return { cor: getComputedStyle(c[1]).backgroundImage, pre: getComputedStyle(c[0]).backgroundImage, abs: getComputedStyle(c[4]).backgroundImage }; }""")
    pg.click("#btnContrast"); pg.wait_for_timeout(220)
    hc = pg.evaluate("""() => { const c = document.querySelectorAll('#board .row[data-row="0"] .cell'); const app = document.getElementById('app'); return { hc: app.classList.contains('hc'), pressed: document.getElementById('btnContrast').getAttribute('aria-pressed'),
      cor: getComputedStyle(c[1]).backgroundImage, pre: getComputedStyle(c[0]).backgroundImage, abs: getComputedStyle(c[4]).backgroundImage, ls: localStorage.getItem('ph.kwordle.set.v1') }; }""")
    check(hc["hc"] and hc["pressed"] == "true" and '"contrast":true' in (hc["ls"] or ""), "◐ 고대비 토글 ON · localStorage 저장", hc["ls"])
    check(hc["cor"] != base_colors["cor"] and hc["pre"] != base_colors["pre"] and "rgb(74, 134, 245)" in hc["cor"] and "rgb(245, 154, 28)" in hc["pre"], "고대비: 초록→파랑 계열 · 노랑→주황 계열로 변경", (hc["cor"][:60], hc["pre"][:60]))
    shot(pg, "kwordle_contrast.png")
    pg.click("#btnContrast"); pg.wait_for_timeout(200)
    back = pg.evaluate("({hc: document.getElementById('app').classList.contains('hc'), cor: getComputedStyle(document.querySelectorAll('#board .row[data-row=\"0\"] .cell')[1]).backgroundImage})")
    check(back["hc"] is False and back["cor"] == base_colors["cor"], "고대비 OFF → 원래 초록·노랑 색 복귀", back)

    # ---------- 13) 오늘의 단어 완료 · 하루 1회 기록 ----------
    print("== 13) 오늘의 단어 완료 · 하루 1회 기록 · 완료 후 재방문 ==")
    pg.click("#btnBackHome"); pg.wait_for_timeout(200)
    pg.click('.mode-btn[data-mode="daily"]'); pg.wait_for_timeout(300)
    d1 = pg.evaluate("__kw.info()")
    ans_j = d1["answerJ"]
    type_jamo(pg, "".join(ans_j)); pg.wait_for_timeout(80)
    submit(pg, wait=820)
    dr = pg.evaluate("JSON.parse(localStorage.getItem('ph.kwordle.daily.v1') || 'null')")
    dv = pg.evaluate("""() => ({ info: __kw.info(), retryHidden: document.getElementById('btnRetry').hidden, nextHidden: document.getElementById('btnNext').hidden, title: document.getElementById('resTitle').textContent, board: document.getElementById('resBoard').textContent })""")
    check(dv["info"]["won"] is True and dv["info"]["overlay"] == "resultOverlay", "오늘의 단어 정답 → 결과 모달")
    check(dr and dr["date"] == d1["day"] and dr["word"] == d1["word"] and dr["won"] is True and dr["tries"] == 1 and dr["results"][0] == ["correct"] * 6, "일일 기록 저장(날짜·단어·결과)", dr and {k: dr[k] for k in ("date", "word", "won", "tries")})
    check(dv["retryHidden"] is True and dv["nextHidden"] is True, "오늘의 단어: 다시 도전·다음 단어 버튼 숨김(하루 1회)", (dv["retryHidden"], dv["nextHidden"]))
    pg.click("#btnModalHome"); pg.wait_for_timeout(260)
    hd2 = pg.evaluate("({best: document.getElementById('bestDaily').textContent, resume: document.getElementById('btnResume').hidden})")
    check("오늘 완료" in hd2["best"] and "1/6" in hd2["best"], "홈: 오늘의 단어 완료 표시", hd2["best"])
    pg.click('.mode-btn[data-mode="daily"]'); pg.wait_for_timeout(320)
    again = pg.evaluate("""() => ({ info: __kw.info(), shown: !document.getElementById('resultOverlay').hidden, title: document.getElementById('resTitle').textContent, board: document.getElementById('resBoard').textContent, cells: document.querySelectorAll('#board .cell.st-correct').length })""")
    check(again["info"]["over"] is True and again["shown"] and again["title"] == "한 번에 정답!" and again["cells"] == 6, "완료한 오늘의 단어 재방문 → 결과 그대로 표시(재도전 불가)", again["title"])
    pg.click("#btnModalHome"); pg.wait_for_timeout(240)

    # ---------- 14) 자동 저장 → 새로고침 → 이어하기 ----------
    print("== 14) 진행 중 판 자동 저장 → 새로고침 → 이어하기 ==")
    pg.click('.mode-btn[data-mode="practice"]'); pg.wait_for_timeout(300)
    pg.evaluate("__kw.setWord('선물')"); pg.wait_for_timeout(60)
    type_jamo(pg, "ㅅㅓ")  # 미완성 입력 2칸
    pg.wait_for_timeout(150)
    ls_save = pg.evaluate("JSON.parse(localStorage.getItem('ph.kwordle.save.v1') || 'null')")
    check(ls_save and ls_save.get("practice") and ls_save["practice"]["word"] == "선물" and ls_save["practice"]["cur"] == ["ㅅ", "ㅓ"], "localStorage에 진행 중 판 저장", ls_save and ls_save.get("practice"))
    pg.reload(wait_until="load")
    pg.wait_for_timeout(650)
    rh = pg.evaluate("({hidden: document.getElementById('btnResume').hidden, info: document.getElementById('resumeInfo').textContent, bestDaily: document.getElementById('bestDaily').textContent})")
    check(rh["hidden"] is False and "연습 무제한" in rh["info"], "새로고침 후 홈에 '이어하기' 카드", rh)
    check("오늘 완료" in rh["bestDaily"], "새로고침 후에도 오늘의 단어 완료 기록 유지", rh["bestDaily"])
    pg.click("#btnResume"); pg.wait_for_timeout(340)
    rs = pg.evaluate("__kw.info()")
    check(rs["screen"] == "play" and rs["word"] == "선물" and rs["cur"] == ["ㅅ", "ㅓ"] and rs["mode"] == "practice", "이어하기 → 단어·입력 중 자모 복원", {"word": rs["word"], "cur": rs["cur"]})
    check(pg.evaluate("document.querySelector('#board .row[data-row=\"0\"] .preview').textContent") == "서", "복원 후 미리보기 = '서'")
    layout_ok(pg, "이어하기 후 플레이 390×844")

    # ---------- 15) 소리 · 고대비(홈 체크박스) ----------
    print("== 15) 소리 토글 · 홈 고대비 체크박스 ==")
    m0 = pg.evaluate("__kw.info().mute")
    pg.click("#btnMutePlay"); pg.wait_for_timeout(120)
    m1 = pg.evaluate("({mute: __kw.info().mute, icon: document.getElementById('btnMutePlay').textContent, ls: localStorage.getItem('ph.kwordle.set.v1')})")
    check(m1["mute"] is True and m1["icon"] == "🔇" and '"mute":true' in (m1["ls"] or ""), "소리 끄기 → 🔇 · localStorage", m1)
    pg.click("#btnMutePlay"); pg.wait_for_timeout(120)
    check(pg.evaluate("__kw.info().mute") is False, "소리 다시 켜기")
    pg.click("#btnBackHome"); pg.wait_for_timeout(220)
    pg.click(".switch-row"); pg.wait_for_timeout(160)
    check(pg.evaluate("document.getElementById('chkContrast').checked") is True and pg.evaluate("document.getElementById('app').classList.contains('hc')") is True, "홈 고대비 체크박스 → ON", pg.evaluate("document.getElementById('chkContrast').checked"))
    pg.click(".switch-row"); pg.wait_for_timeout(160)
    check(pg.evaluate("document.getElementById('app').classList.contains('hc')") is False, "홈 고대비 체크박스 → OFF")

    # ---------- 16) 강제 다크 비교용 라이트 기준(오늘의 단어 시작) ----------
    print("== 16) 강제 다크 비교 기준 캡처 ==")
    # 오늘의 단어 기록을 지우고 새 시작 상태로 맞춘다
    pg.evaluate("localStorage.removeItem('ph.kwordle.daily.v1'); localStorage.removeItem('ph.kwordle.save.v1')")
    pg.reload(wait_until="load"); pg.wait_for_timeout(600)
    img_home_light2 = shot(pg, "kwordle_home_fresh.png")
    pg.click('.mode-btn[data-mode="daily"]'); pg.wait_for_timeout(320)
    img_daily_light = shot(pg, "kwordle_daily_light_base.png")
    bg_light = pg.evaluate("({body: getComputedStyle(document.body).backgroundColor, app: getComputedStyle(document.getElementById('app')).backgroundImage, color: getComputedStyle(document.body).color, cell: getComputedStyle(document.querySelector('#board .cell')).backgroundColor, key: getComputedStyle(document.querySelector('#keyboard .key')).backgroundImage})")
    ctx.close()

    # ================= 17) 강제 다크 =================
    print("== 17) 강제 다크 모드 (--force-dark-mode + color_scheme=dark) ==")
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
               body: b.backgroundColor, app: a.backgroundImage, color: b.color, screen: __kw.info().screen };
    }""")
    check(dk["prefers"] is True, "다크 환경(prefers-color-scheme: dark) 활성", dk)
    check(dk["cs"] == "light only" and dk["fca"] == "none", "다크에서 color-scheme light only · forced-color-adjust none", dk)
    check(dk["body"] == bg_light["body"] and dk["app"] == bg_light["app"] and dk["color"] == bg_light["color"], "다크에서도 body/app 배경·글자색이 라이트와 완전히 동일", {"dark": dk["body"], "light": bg_light["body"]})
    img_home_dark = shot(pgd, "kwordle_dark_home.png")
    d1 = img_diff(img_home_light2, img_home_dark)
    check(d1 <= 1.0, "홈 라이트/강제다크 픽셀 평균 차이 ≤ 1.0 (반전 0) — %.3f" % d1, d1)
    pgd.click('.mode-btn[data-mode="daily"]'); pgd.wait_for_timeout(320)
    img_daily_dark = shot(pgd, "kwordle_dark_daily.png")
    d2 = img_diff(img_daily_light, img_daily_dark)
    check(d2 <= 1.0, "오늘의 단어 플레이 라이트/강제다크 픽셀 평균 차이 ≤ 1.0 (반전 0) — %.3f" % d2, d2)
    db = pgd.evaluate("({cell: getComputedStyle(document.querySelector('#board .cell')).backgroundColor, key: getComputedStyle(document.querySelector('#keyboard .key')).backgroundImage})")
    check(db["cell"] == bg_light["cell"] and db["key"] == bg_light["key"], "다크에서도 셀·키 색 그대로", db)
    layout_ok(pgd, "다크 플레이 390×844")
    ctxd.close(); bd.close()
    b.close()

    # ================= 18) 데스크톱 1280×800 =================
    print("== 18) 데스크톱 1280×800 ==")
    b2 = p.chromium.launch(env=ENV)
    ctx2 = b2.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
    ctx2.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    pg2 = ctx2.new_page()
    bag2 = {"errors": [], "external": []}
    attach_logs(pg2, bag2)
    pg2.goto(URL + "&desk=1", wait_until="load")
    pg2.wait_for_timeout(600)
    shot(pg2, "kwordle_03_desktop.png")
    layout_ok(pg2, "데스크톱 홈 1280×800")
    app_w = pg2.evaluate("document.getElementById('app').getBoundingClientRect().width")
    check(360 <= app_w <= 480, "데스크톱에서 앱 폭 480 이내 중앙 정렬", app_w)
    pg2.click('.mode-btn[data-mode="practice"]'); pg2.wait_for_timeout(300)
    layout_ok(pg2, "데스크톱 플레이 1280×800")
    cell = pg2.evaluate("(() => { const c = document.querySelector('#board .cell').getBoundingClientRect(); const k = document.getElementById('btnEnter').getBoundingClientRect(); return { w: c.width, h: c.height, eb: k.bottom }; })()")
    check(abs(cell["w"] - cell["h"]) < 1 and cell["w"] >= 55 and cell["eb"] <= 800, "데스크톱 셀 정사각형 55px 이상 · 자판 화면 안", cell)
    pg2.evaluate("__kw.setWord('학생')"); pg2.wait_for_timeout(60)
    for code in ["KeyR", "KeyK", "KeyR", "KeyT", "KeyO", "KeyD"]:
        pg2.keyboard.press(code); pg2.wait_for_timeout(35)
    pg2.keyboard.press("Enter"); pg2.wait_for_timeout(780)
    dk2 = pg2.evaluate("({g: __kw.info().guesses.length, res: __kw.info().results[0], prev: document.querySelector('#board .row[data-row=\"0\"] .preview').textContent})")
    check(dk2["g"] == 1 and dk2["res"] == ["absent", "correct", "correct", "correct", "correct", "correct"] and dk2["prev"] == "각생", "데스크톱 물리 키보드 입력·제출·판정", dk2)
    shot(pg2, "kwordle_04_desktop_play.png")
    ctx2.close(); b2.close()

    print("== 19) 오류 집계 ==")
    errs = bag["errors"] + bagd["errors"] + bag2["errors"]
    check(len(errs) == 0, "콘솔·페이지·HTTP(로컬 출처) 에러 0건", json.dumps(errs[:6], ensure_ascii=False))
    report["external_noise"] = (bag["external"] + bagd["external"] + bag2["external"])[:8]

report["finished"] = time.strftime("%Y-%m-%d %H:%M:%S")
report["passed"] = sum(1 for c in report["checks"] if c["ok"])
report["total"] = len(report["checks"])
report["fails"] = fails
rp = os.path.join(OUT, "qa_kwordle_%s.json" % ("live" if LIVE else "local"))
with open(rp, "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
print("\n한글 워들 QA (%s): %d/%d PASS%s" % ("LIVE" if LIVE else "LOCAL", report["passed"], report["total"], "" if not fails else " · FAIL: " + "; ".join(fails)))
sys.exit(0 if not fails else 1)
