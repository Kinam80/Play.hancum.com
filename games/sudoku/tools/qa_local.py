#!/usr/bin/env python3
"""스도쿠 — 390×844 모바일 Playwright QA (로컬 서버 / 라이브 공용)

사용:
  python3 games/sudoku/tools/qa_local.py                      # 로컬 http://127.0.0.1:8982/games/sudoku/
  python3 games/sudoku/tools/qa_local.py live                 # https://play.hancum.com/games/sudoku/
  python3 games/sudoku/tools/qa_local.py live outdir

검사:
  - 타이틀: noindex/nofollow · 다크 모드 3중 방어(meta/CSS/계산값) · 390×844 스크롤 0 · 가로 넘침 0 · 이미지 0장 · hancum-track 연결
  - 강제 다크(--force-dark-mode + color_scheme=dark): 라이트/다크 픽셀 차이 (홈·오늘의 스도쿠 플레이)
  - 홈: 오늘의 스도쿠 카드 · 4단계 난이도 · 실수 3번 제한 스위치
  - 플레이: 시작(쉬움, 힌트 43) · 칸 선택/행·열·박스 강조 · 오답 코랄 레드+밑줄 · 되돌리기 · 메모 후보 + 같은 줄 후보 자동 제거
  - 힌트(3회) + 한 줄 이유 · 숫자패드 남은 개수/완료 배지 · 자동 저장 → 새로고침 → 이어하기 · 음소거 유지
  - 완성 → 결과 모달(시간·실수·힌트·최고 기록) · 도전장 공유(클립보드) · 새 판 · 최고 기록 저장
  - 실수 3번 제한 모드 게임오버 · 오늘의 스도쿠 KST 날짜 시드 고정 · 콘솔/페이지/HTTP 에러 0
스크린샷(기본 /workspace/work/daily_games_20261228): sudoku_title.png, sudoku_play.png, sudoku_notes_conflict.png, sudoku_result.png ...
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
OUT = args[0] if args else "/workspace/work/daily_games_20261228"
os.makedirs(OUT, exist_ok=True)
TAG = "live_" if LIVE else ""
URL = ("https://play.hancum.com/games/sudoku/?notrack=1&v=%d" % int(time.time())) if LIVE else ("http://127.0.0.1:%d/games/sudoku/?qa=1" % PORT)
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


def click_cell(pg, idx, wait=90):
    pg.locator('.cell[data-idx="%d"]' % idx).click()
    pg.wait_for_timeout(wait)


def click_num(pg, n, wait=120):
    pg.locator('.num-btn[data-n="%d"]' % n).click()
    pg.wait_for_timeout(wait)


def first_empty(pg, exclude=()):
    s = pg.evaluate("__sudoku.state()")
    for i, v in enumerate(s["grid"]):
        if v == 0 and s["puzzle"][i] == 0 and i not in exclude:
            return i, s["solution"][i]
    return -1, 0


with sync_playwright() as p:
    print("== 1) 라이트 모드 · 홈·플레이·흐름 ==")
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
    check("스도쿠" in title, "타이틀에 '스도쿠' 포함", title)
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
               daily: (document.getElementById('dailyDate') || {}).innerText || '' };
    }""")
    check(st["cs"] == "light only" and st["fca"] == "none", "CSS 다크 방어(color-scheme light only · forced-color-adjust none)", st)
    check(st["track"], "hancum-track.js 연결")
    check(st["imgs"] == 0, "이미지 파일 0장 (전부 CSS·SVG·문자)", st["imgs"])
    check(st["exit"] == "../../" and "전체 게임" in st["exitTxt"], "홈 좌상단 '전체 게임' 링크 (../../)", st["exit"])
    check("샘플 체험판" in st["pill"], "샘플 체험판 알약 표시", st["pill"])
    check("매일 자정" in st["daily"] and "월" in st["daily"], "오늘의 스도쿠 날짜 표시(한국어 요일)", st["daily"])
    img_home_light = shot(pg, "sudoku_title.png")
    layout_ok(pg, "홈 390×844")

    for sel in ['.diff-btn[data-mode="easy"]', '.diff-btn[data-mode="normal"]', '.diff-btn[data-mode="hard"]', '.diff-btn[data-mode="expert"]', '#btnDaily', '#chkLimit']:
        check(pg.is_visible(sel), "홈 요소 표시 " + sel)
    check(pg.evaluate("document.querySelectorAll('.diff-btn b').length") == 4, "난이도 버튼 4개")
    check(pg.evaluate("({on: document.getElementById('btnResume').hidden})").get("on") is True, "처음에는 이어하기 카드 숨김")
    check(pg.evaluate("__sudoku.info().mistakeLimit") is False, "실수 3번 제한 기본 꺼짐(편안형)")

    # ---------- 2) 오늘의 스도쿠 (결정적 · 다크 비교용 기준) ----------
    print("== 2) 오늘의 스도쿠 시작 (KST 날짜 시드) ==")
    pg.click("#btnDaily")
    pg.wait_for_timeout(320)
    di = pg.evaluate("__sudoku.info()")
    ds = pg.evaluate("({seed: __sudoku.state().seed, puz: __sudoku.state().puzzle, sol: __sudoku.state().solution, expect: SudokuEngine.dailySeed(SudokuEngine.kstDateStr()), today: SudokuEngine.kstDateStr()})")
    check(di["screen"] == "play" and di["mode"] == "daily" and di["overlay"] is False, "오늘의 스도쿠 시작 → 플레이 화면", di)
    check(ds["seed"] == ds["expect"], "오늘의 스도쿠 시드 = KST 날짜 시드", {"seed": ds["seed"], "expect": ds["expect"]})
    check(34 <= di["puzzleClues"] <= 36, "오늘의 스도쿠 힌트 34~36", di["puzzleClues"])
    chk_given = pg.evaluate("(() => { const s = __sudoku.state(); return s.grid.every((v, i) => v === s.puzzle[i]) && s.grid.filter(v => v).length === s.puzzle.filter(v => v).length; })()")
    check(chk_given and di["empty"] == 81 - di["puzzleClues"], "시작 시 주어진 숫자만 채워짐 (빈칸 = 81 − 힌트)", {"empty": di["empty"], "clues": di["puzzleClues"]})
    check(pg.evaluate("document.querySelectorAll('#board .cell').length") == 81, "스도쿠 판 81칸 렌더")
    layout_ok(pg, "플레이 390×844")
    # 박스 굵은 경계(3열·6열·3행·6행) 계산값
    seams = pg.evaluate("""() => {
      const w = (i, p) => parseFloat(getComputedStyle(document.querySelector('.cell[data-idx="' + i + '"]'))[p]);
      return { r2: w(2, 'borderRightWidth'), r3: w(3, 'borderRightWidth'), r5: w(5, 'borderRightWidth'), r6: w(6, 'borderRightWidth'),
               b26: w(26, 'borderBottomWidth'), b27: w(27, 'borderBottomWidth'), b53: w(53, 'borderBottomWidth'), b54: w(54, 'borderBottomWidth') };
    }""")
    check(seams["r2"] > seams["r3"] and seams["r5"] > seams["r6"] and seams["r2"] >= 2, "3×3 박스 세로 굵은 경계(3·6열)", seams)
    check(seams["b26"] > seams["b27"] and seams["b53"] > seams["b54"] and seams["b26"] >= 2, "3×3 박스 가로 굵은 경계(3·6행)", seams)
    # 오늘의 스도쿠 결정성: 다시 시작해도 같은 판
    puz1 = pg.evaluate("__sudoku.state().puzzle.join('')")
    pg.evaluate("__sudoku.start('daily')")
    pg.wait_for_timeout(200)
    puz2 = pg.evaluate("__sudoku.state().puzzle.join('')")
    check(puz1 == puz2, "같은 날 오늘의 스도쿠는 다시 시작해도 같은 문제")
    # 플레이 기준 스크린샷(빈 판) — 다크 비교용
    img_daily_light = shot(pg, "sudoku_daily_start.png")

    # ---------- 3) 난이도 4단계 퍼즐 생성 확인 (쉬움 시작) ----------
    print("== 3) 쉬움 시작 · 선택 · 오답/충돌 · 되돌리기 ==")
    pg.click("#btnHome") if pg.is_visible("#btnHome") else None
    pg.evaluate("document.getElementById('resultOverlay').hidden = true; __sudoku.start('easy')")
    pg.wait_for_timeout(260)
    ei = pg.evaluate("__sudoku.info()")
    check(ei["screen"] == "play" and ei["mode"] == "easy" and ei["checkOn"] is True and ei["hintsLeft"] == 3, "쉬움 시작: 실수 체크 ON · 힌트 3", ei)
    check(42 <= ei["puzzleClues"] <= 44, "쉬움 힌트 42~44", ei["puzzleClues"])
    layout_ok(pg, "쉬움 플레이 390×844")
    # 주어진 칸 확인
    giv = pg.evaluate("""() => { const s = __sudoku.state(); const i = s.puzzle.findIndex(v => v); const el = document.querySelector('.cell[data-idx="' + i + '"]'); return { i, cls: el.className, txt: el.querySelector('.val').textContent, val: s.puzzle[i] }; }""")
    check("given" in giv["cls"] and giv["txt"] == str(giv["val"]), "주어진 숫자 칸 given 표시", giv)

    # 첫 빈칸 선택
    idx, ans = first_empty(pg)
    click_cell(pg, idx)
    info = pg.evaluate("__sudoku.info()")
    check(info["selected"] == idx, "칸 선택 → selected", info["selected"])
    hl = pg.evaluate("""(i) => {
      const el = document.querySelector('.cell[data-idx="' + i + '"]');
      const s = __sudoku.state();
      let peers = 0, same = 0;
      document.querySelectorAll('#board .cell.peer').forEach(e => peers++);
      document.querySelectorAll('#board .cell.same').forEach(e => same++);
      const r = Math.floor(i / 9), c = i % 9;
      let expectPeers = 0;
      for (let j = 0; j < 81; j++) {
        if (j === i) continue;
        if (Math.floor(j / 9) === r || j % 9 === c || (Math.floor(Math.floor(j / 9) / 3) === Math.floor(r / 3) && Math.floor((j % 9) / 3) === Math.floor(c / 3))) expectPeers++;
      }
      const cs = getComputedStyle(el);
      return { sel: el.classList.contains('sel'), peers, same, expectPeers, bg: cs.backgroundColor, shadow: cs.boxShadow };
    }""", idx)
    check(hl["sel"] and hl["peers"] == hl["expectPeers"] == 20, "선택 칸 + 행·열·박스 20칸 은은한 강조", hl)

    # 오답 입력 → 코랄 레드 + 밑줄 + 실수 1
    wrong_n = (ans % 9) + 1
    click_num(pg, wrong_n)
    wi = pg.evaluate("__sudoku.info()")
    wcell = pg.evaluate("""(i) => {
      const el = document.querySelector('.cell[data-idx="' + i + '"]');
      const v = el.querySelector('.val'); const cs = getComputedStyle(v);
      return { cls: el.className, color: cs.color, deco: cs.textDecorationLine, bg: getComputedStyle(el).backgroundColor, txt: v.textContent };
    }""", idx)
    check(wi["mistakes"] == 1 and wi["wrong"] == 1, "오답 입력 → 실수 1 · 오답 칸 1", wi)
    check("wrong" in wcell["cls"] and wcell["color"] == "rgb(200, 65, 47)" and "underline" in wcell["deco"], "오답 칸: 부드러운 코랄 레드 + 밑줄", wcell)
    check(wcell["txt"] == str(wrong_n), "오답 숫자 표시", wcell["txt"])
    # 같은 숫자 강조(같은 줄에 같은 숫자가 있는 경우)
    # 되돌리기 → 값·메모 복원 (실수 기록은 유지)
    hist_before = wi["historyLen"]
    empty_before = wi["empty"]
    pg.click("#btnUndo")
    pg.wait_for_timeout(160)
    ui = pg.evaluate("__sudoku.info()")
    check(ui["selected"] == idx and ui["wrong"] == 0 and ui["empty"] == empty_before + 1 and ui["mistakes"] == 1, "되돌리기: 값 복원 · 실수 기록은 유지", ui)
    check(ui["historyLen"] == hist_before - 1, "되돌리기: 히스토리 1개 소비", {"before": hist_before, "after": ui["historyLen"]})
    check(pg.evaluate("!document.querySelector('.cell[data-idx=\"%d\"]').classList.contains('wrong')" % idx), "되돌린 칸 오답 표시 사라짐")

    # ---------- 4) 메모 모드 · 후보 자동 제거 ----------
    print("== 4) 메모(연필) 모드 · 후보 자동 제거 ==")
    pair = pg.evaluate("""() => {
      const E = window.SudokuEngine, s = __sudoku.state();
      const empty = []; for (let i = 0; i < 81; i++) if (!s.grid[i] && !s.puzzle[i]) empty.push(i);
      for (const a of empty) for (const b of empty) {
        if (a === b) continue;
        const rA = Math.floor(a / 9), cA = a % 9, rB = Math.floor(b / 9), cB = b % 9;
        const peer = rA === rB || cA === cB || (Math.floor(rA / 3) === Math.floor(rB / 3) && Math.floor(cA / 3) === Math.floor(cB / 3));
        if (!peer) continue;
        const d = s.solution[b];
        if (d === s.solution[a]) continue;
        // d가 a의 후보인지(행·열·박스에 d가 없음)
        if (E.candidateMask(s.grid, a) & (1 << d)) return { a, b, d };
      }
      return null;
    }""")
    check(pair is not None, "메모 자동 제거용 같은 줄 빈칸 쌍 (A, B) 찾음", pair)
    a, b_idx, d = pair["a"], pair["b"], pair["d"]
    pg.click("#btnNotes")
    pg.wait_for_timeout(140)
    ns = pg.evaluate("({m: __sudoku.info().notesMode, ap: document.getElementById('btnNotes').getAttribute('aria-pressed'), on: document.getElementById('btnNotes').classList.contains('is-on')})")
    check(ns["m"] is True and ns["ap"] == "true" and ns["on"], "메모 모드 토글 ON (aria-pressed·강조)", ns)
    click_cell(pg, a)
    click_num(pg, d)
    nt = pg.evaluate("""([a, d]) => {
      const el = document.querySelector('.cell[data-idx="' + a + '"]');
      const on = Array.from(el.querySelectorAll('.nt b.on')).map(x => x.textContent);
      return { hasNotes: el.classList.contains('has-notes'), on, mask: __sudoku.state().notes[a], val: el.querySelector('.val').textContent };
    }""", [a, d])
    check(nt["hasNotes"] and nt["on"] == [str(d)] and nt["mask"] == (1 << d) and nt["val"] == "", "메모 모드: 빈칸에 후보 숫자 1개 표시(3×3 후보칸)", nt)
    # 같은 메모를 다시 누르면 지워지고, 다시 눌러 복원
    click_num(pg, d)
    check(pg.evaluate("__sudoku.state().notes[%d]" % a) == 0, "메모 같은 숫자 다시 누르면 지워짐")
    click_num(pg, d)
    # 메모 모드 끄고 B에 정답 d 입력 → A의 후보 d 자동 제거
    pg.click("#btnNotes")
    pg.wait_for_timeout(120)
    click_cell(pg, b_idx)
    click_num(pg, d)
    after = pg.evaluate("({b: __sudoku.state().grid[%d], noteA: __sudoku.state().notes[%d], mistakes: __sudoku.info().mistakes, bs: document.querySelectorAll('.cell.has-notes').length})" % (b_idx, a))
    check(after["b"] == d and after["noteA"] == 0, "숫자 확정 입력 시 같은 줄 후보 자동 제거", after)
    check(after["mistakes"] == 1, "정답 입력은 실수로 세지 않음", after["mistakes"])
    check(pg.evaluate("document.querySelector('.cell[data-idx=\"%d\"] .val').textContent" % b_idx) == str(d), "입력한 정답 표시")
    # 같은 숫자 전체 강조: B에 d를 넣었으니 같은 줄에 d가 있으면 same 강조
    same_cnt = pg.evaluate("document.querySelectorAll('#board .cell.same').length")
    same_expect = pg.evaluate("([b, d]) => { const s = __sudoku.state(); let n = 0; for (let j = 0; j < 81; j++) if (j !== b && s.grid[j] === d) n++; return n; }", [b_idx, d])
    same_col = pg.evaluate("getComputedStyle(document.querySelector('#board .cell.same .val') || document.body).color")
    check(same_cnt == same_expect and same_expect >= 1, "선택한 숫자와 같은 숫자 전체 강조 (%d칸 · 판 전체)" % same_expect, {"got": same_cnt, "expect": same_expect})
    check(pg.evaluate("__sudoku.state().grid.filter((v, j) => j !== %d && v === %d).length" % (b_idx, d)) == same_cnt, "같은 숫자 강조는 선택 숫자와 같은 값 전체에만")
    shot(pg, "sudoku_play.png")

    # ---------- 4-1) 메모+오답 스크린샷용 준비 ----------

    # ---------- 5) 오답 + 메모 동시 상태 스크린샷 ----------
    print("== 5) 메모+오답 스크린샷 · 힌트 ==")
    # A에 다른 후보 두 개 더 추가해 메모 화면을 풍성하게
    extra = pg.evaluate("""(a) => { const E = window.SudokuEngine, s = __sudoku.state(); const m = E.candidateMask(s.grid, a); const out = []; for (let d = 1; d <= 9; d++) if (m & (1 << d)) out.push(d); return out.slice(0, 4); }""", a)
    pg.click("#btnNotes")
    pg.wait_for_timeout(120)
    click_cell(pg, a)
    for dd in extra:
        click_num(pg, dd)
    pg.click("#btnNotes")
    pg.wait_for_timeout(120)
    # 다른 빈칸에 일부러 오답 → 코랄 레드 + 밑줄, 선택 칸은 같은 줄 강조
    c_idx, c_ans = first_empty(pg, exclude=(a, b_idx))
    click_cell(pg, c_idx)
    c_wrong = (c_ans % 9) + 1
    click_num(pg, c_wrong)
    pg.wait_for_timeout(150)
    shot(pg, "sudoku_notes_conflict.png")
    layout_ok(pg, "메모+오답 상태 390×844")
    both = pg.evaluate("""([a, c, cw]) => ({ notesCnt: document.querySelectorAll('#board .cell.has-notes').length, wrongCnt: document.querySelectorAll('#board .cell.wrong').length,
        notesA: __sudoku.state().notes[a], cellA: document.querySelector('.cell[data-idx="' + a + '"]').className, cGrid: __sudoku.state().grid[c], cWrong: cw,
        cellC: document.querySelector('.cell[data-idx="' + c + '"]').className, notesMode: __sudoku.info().notesMode })""", [a, c_idx, c_wrong])
    check(both["notesCnt"] >= 1 and both["wrongCnt"] >= 1, "메모 후보와 오답 칸이 동시에 표시됨", both)

    # 힌트: 선택 칸(오답)에 정답 + 한 줄 이유
    pg.click("#btnHint")
    pg.wait_for_timeout(200)
    hi = pg.evaluate("__sudoku.info()")
    hstate = pg.evaluate("""(c) => ({ grid: __sudoku.state().grid[c], sol: __sudoku.state().solution[c], cls: document.querySelector('.cell[data-idx="' + c + '"]').className,
        hintLine: document.getElementById('hintLine').textContent, toast: document.getElementById('toast').textContent, toastShown: !document.getElementById('toast').hidden })""", c_idx)
    check(hi["hintsLeft"] == 2 and hstate["grid"] == hstate["sol"] == c_ans, "힌트: 남은 힌트 3→2 · 선택 칸 정답 입력", {"hints": hi["hintsLeft"], "cell": hstate})
    check("hintv" in hstate["cls"], "힌트로 채운 칸 hintv 스타일", hstate["cls"])
    check(len(hstate["hintLine"]) >= 8 and ("예요" in hstate["hintLine"] or "뿐이에요" in hstate["hintLine"]), "힌트 한 줄 이유 표시", hstate["hintLine"])
    check(pg.inner_text("#hintCount") == "2" and hi["hintsLeft"] == 2, "힌트 버튼 남은 횟수 배지 2", pg.inner_text("#hintCount"))
    shot(pg, "sudoku_hint.png")
    # 힌트도 되돌리기 가능(직전 값 복원 · 힌트 횟수는 유지)
    pg.click("#btnUndo")
    pg.wait_for_timeout(160)
    u2 = pg.evaluate("({e: __sudoku.state().grid[%d], empty: __sudoku.info().empty, hints: __sudoku.info().hintsLeft, cls: document.querySelector('.cell[data-idx=\"%d\"]').className})" % (c_idx, c_idx))
    check(u2["e"] == c_wrong and u2["hints"] == 2 and "hintv" not in u2["cls"], "힌트 후 되돌리기: 직전 값 복원 · 힌트 횟수는 유지", u2)
    # 힌트 2번 더 써서 0 → 버튼 비활성
    pg.click("#btnHint"); pg.wait_for_timeout(180)
    pg.click("#btnHint"); pg.wait_for_timeout(180)
    h0 = pg.evaluate("({h: __sudoku.info().hintsLeft, dis: document.getElementById('btnHint').disabled, txt: document.getElementById('hintCount').textContent})")
    check(h0["h"] == 0 and h0["dis"] is True and h0["txt"] == "0", "힌트 3회 소진 → 버튼 비활성 · 배지 0", h0)
    pg.evaluate("__sudoku.hint()"); pg.wait_for_timeout(120)
    h0b = pg.evaluate("({t: document.getElementById('toast').textContent, shown: !document.getElementById('toast').hidden, h: __sudoku.info().hintsLeft})")
    check(h0b["h"] == 0 and "모두" in h0b["t"], "힌트 소진 후 호출 → '힌트를 모두 썼어요' 안내(차감 없음)", h0b)

    # ---------- 6) 지우기 · 숫자패드 배지 ----------
    print("== 6) 지우기 · 숫자패드 남은 개수 배지 ==")
    click_cell(pg, a)
    pg.click("#btnErase")
    pg.wait_for_timeout(120)
    check(pg.evaluate("__sudoku.state().notes[%d] === 0" % a), "지우기: 메모 지워짐")
    # 숫자패드 배지 값 검증
    pad = pg.evaluate("""() => {
      const s = __sudoku.state();
      const E = window.SudokuEngine;
      const left = E.remainingCounts(s.grid);
      const out = [];
      document.querySelectorAll('.num-btn').forEach((b, i) => out.push({ n: i + 1, nb: b.querySelector('.nb').textContent, done: b.classList.contains('is-done'), expect: left[i] }));
      return out;
    }""")
    pad_ok = all((p["nb"] == ("완료" if p["expect"] == 0 else "남은 %d" % p["expect"])) and p["done"] == (p["expect"] == 0) for p in pad)
    check(len(pad) == 9 and pad_ok, "숫자패드 1~9 남은 개수 배지 = 9 − 판에 놓인 개수", [x for x in pad if not ((x["nb"] == ("완료" if x["expect"] == 0 else "남은 %d" % x["expect"])))][:3])
    check(all(p["expect"] >= 0 for p in pad) and sum(p["expect"] for p in pad) == 81 - pg.evaluate("__sudoku.state().grid.filter(v => v).length"), "남은 개수 합 = 빈칸 수")

    # ---------- 7) 자동 저장 → 새로고침 → 이어하기 ----------
    print("== 7) 자동 저장 · 새로고침 · 이어하기 · 음소거 ==")
    before = pg.evaluate("({s: __sudoku.state(), i: __sudoku.info()})")
    pg.click("#btnMutePlay")
    pg.wait_for_timeout(120)
    m1 = pg.evaluate("({m: __sudoku.info().muted, ls: localStorage.getItem('cb.sudoku.mute.v1'), ap: document.getElementById('btnMutePlay').getAttribute('aria-pressed')})")
    check(m1["m"] is True and m1["ls"] == "1" and m1["ap"] == "false", "음소거 토글: muted=true · localStorage 저장", m1)
    pg.reload(wait_until="load")
    pg.wait_for_timeout(550)
    home_after = pg.evaluate("""() => ({
      screen: __sudoku.info().screen, muted: __sudoku.info().muted,
      resumeShown: !document.getElementById('btnResume').hidden, resumeInfo: document.getElementById('resumeInfo').textContent,
      muteTxt: document.getElementById('btnMuteHome').textContent.trim(),
      save: (() => { try { return JSON.parse(localStorage.getItem('cb.sudoku.save.v1')); } catch (e) { return null; } })()
    })""")
    check(home_after["screen"] == "home" and home_after["resumeShown"] is True, "새로고침 → 홈에 이어하기 카드 표시", {"resume": home_after["resumeShown"], "info": home_after["resumeInfo"]})
    check("쉬움" in home_after["resumeInfo"] and "남은 칸" in home_after["resumeInfo"], "이어하기 카드에 모드·시간·남은 칸", home_after["resumeInfo"])
    check(home_after["muted"] is True and "🔇" in home_after["muteTxt"], "새로고침 후에도 음소거 유지(🔇)", home_after["muteTxt"])
    check(home_after["save"] is not None and home_after["save"]["mode"] == "easy", "localStorage 자동 저장본 존재")
    layout_ok(pg, "이어하기 카드 홈 390×844")
    pg.click("#btnResume")
    pg.wait_for_timeout(300)
    res = pg.evaluate("({s: __sudoku.state(), i: __sudoku.info()})")
    same_grid = res["s"]["grid"] == before["s"]["grid"] and res["s"]["notes"] == before["s"]["notes"] and res["s"]["puzzle"] == before["s"]["puzzle"]
    check(res["i"]["screen"] == "play" and same_grid, "이어하기: 판·메모·퍼즐 완전 복원", {"gridEq": res["s"]["grid"] == before["s"]["grid"], "notesEq": res["s"]["notes"] == before["s"]["notes"]})
    check(res["i"]["hintsLeft"] == 0 and res["i"]["mistakes"] == before["i"]["mistakes"], "이어하기: 힌트·실수 횟수 복원", {"h": res["i"]["hintsLeft"], "m": res["i"]["mistakes"]})
    check(res["i"]["elapsed"] >= before["i"]["elapsed"], "이어하기: 타이머 이어서 진행", {"before": before["i"]["elapsed"], "after": res["i"]["elapsed"]})
    pg.click("#btnMutePlay")
    pg.wait_for_timeout(100)
    check(pg.evaluate("__sudoku.info().muted") is False, "음소거 다시 켜기")
    layout_ok(pg, "이어하기 후 플레이 390×844")

    # ---------- 8) 완성 → 결과 모달 → 도전장 공유 → 최고 기록 ----------
    print("== 8) 완성 · 결과 모달 · 도전장 공유 · 최고 기록 ==")
    last = pg.evaluate("__sudoku.fillExceptOne()")
    pg.wait_for_timeout(150)
    leaf = pg.evaluate("""(i) => {
      const s = __sudoku.state(); const d = s.solution[i];
      const b = document.querySelector('.num-btn[data-n="' + d + '"]');
      return { i, d, nb: b.querySelector('.nb').textContent, done: b.classList.contains('is-done'), sel: __sudoku.info().selected };
    }""", last)
    check(leaf["i"] == last and leaf["sel"] == last and leaf["nb"] == "남은 1" and leaf["done"] is False, "마지막 빈칸: 선택됨 · 해당 숫자 배지 '남은 1'", leaf)
    click_cell(pg, last)
    click_num(pg, leaf["d"])
    pg.wait_for_timeout(450)
    win = pg.evaluate("""() => ({
      i: __sudoku.info(),
      title: document.getElementById('resTitle').textContent, sub: document.getElementById('resSub').textContent,
      detail: document.getElementById('resDetail').innerText, shareShown: !document.getElementById('btnShare').hidden,
      retryTxt: document.getElementById('btnRetry').textContent, link: document.getElementById('resHomeLink').getAttribute('href'),
      linkTxt: document.getElementById('resHomeLink').textContent,
      doneBadge: (() => { const b = document.querySelector('.num-btn[data-n="' + __sudoku.state().solution[%d] + '"]'); return { nb: b.querySelector('.nb').textContent, done: b.classList.contains('is-done') }; })(),
      best: (() => { try { return JSON.parse(localStorage.getItem('cb.sudoku.best.v1')); } catch (e) { return null; } })(),
      save: localStorage.getItem('cb.sudoku.save.v1'),
    })""" % last)
    check(win["i"]["over"] is True and win["i"]["won"] is True and win["i"]["overlay"] is True, "완성 판정 · 결과 모달 표시", win["i"])
    check(win["title"] == "완성!" and "쉬움" in win["sub"], "결과 모달 제목 '완성!' · 모드 표시", {"t": win["title"], "s": win["sub"]})
    check("시간" in win["detail"] and "실수" in win["detail"] and "힌트 사용" in win["detail"] and "최고 기록" in win["detail"], "결과 상세: 시간·실수·힌트·최고 기록", win["detail"])
    check(win["shareShown"] and "도전장" in win["retryTxt"] or win["shareShown"], "도전장 공유 버튼 표시")
    check(win["retryTxt"] == "새 판" and win["link"] == "../../" and "전체 게임" in win["linkTxt"], "새 판 · 전체 게임(../../) 링크", {"retry": win["retryTxt"], "link": win["link"]})
    check(win["doneBadge"]["nb"] == "완료" and win["doneBadge"]["done"] is True, "9개 모두 채워진 숫자 배지 '완료 ✓'", win["doneBadge"])
    check(win["best"] and win["best"].get("easy") and win["best"]["easy"]["time"] >= 0, "최고 기록 localStorage 저장", win["best"])
    check(win["save"] is None, "완성 후 자동 저장본 삭제")
    layout_ok(pg, "결과 모달 390×844")
    shot(pg, "sudoku_result.png")
    # 도전장 공유
    pg.click("#btnShare")
    pg.wait_for_timeout(350)
    clip = pg.evaluate("async () => { try { return await navigator.clipboard.readText(); } catch (e) { return 'ERR:' + e.message; } }")
    toast_txt = pg.inner_text("#toast")
    check("스도쿠" in clip and "play.hancum.com/games/sudoku" in clip and "쉬움" in clip, "도전장 공유: 클립보드에 스도쿠 기록+링크 복사", clip[:120])
    check("복사" in toast_txt, "공유 후 토스트 안내", toast_txt)
    # 새 판
    old_seed = pg.evaluate("__sudoku.state().seed")
    pg.click("#btnRetry")
    pg.wait_for_timeout(350)
    ng = pg.evaluate("({i: __sudoku.info(), seed: __sudoku.state().seed})")
    check(ng["i"]["overlay"] is False and ng["i"]["over"] is False and ng["i"]["empty"] == 81 - ng["i"]["puzzleClues"] and ng["i"]["elapsed"] == 0 and ng["i"]["hintsLeft"] == 3 and ng["i"]["mode"] == "easy", "새 판: 새 문제·타이머 0·힌트 3 복원", ng["i"])
    check(ng["seed"] != old_seed, "새 판은 다른 문제 시드", {"old": old_seed, "new": ng["seed"]})
    # 홈 복귀
    pg.evaluate("__sudoku.start('normal'); document.getElementById('btnHome') && 0")
    pg.wait_for_timeout(200)
    ni = pg.evaluate("__sudoku.info()")
    check(34 <= ni["puzzleClues"] <= 36, "보통 힌트 34~36", ni["puzzleClues"])
    pg.evaluate("__sudoku.start('hard')"); pg.wait_for_timeout(220)
    hardi = pg.evaluate("__sudoku.info()")
    check(28 <= hardi["puzzleClues"] <= 30, "어려움 힌트 28~30", hardi["puzzleClues"])
    pg.evaluate("__sudoku.start('expert')"); pg.wait_for_timeout(220)
    exi = pg.evaluate("__sudoku.info()")
    check(24 <= exi["puzzleClues"] <= 26, "전문가 힌트 24~26", exi["puzzleClues"])

    # ---------- 9) 실수 3번 제한 ----------
    print("== 9) 실수 3번 제한 모드 ==")
    pg.evaluate("__sudoku.setMistakeLimit(true); __sudoku.start('easy')")
    pg.wait_for_timeout(260)
    e0 = pg.evaluate("__sudoku.info()")
    check(e0["mistakeLimit"] is True, "실수 3번 제한 켜짐")
    for k in range(3):
        i_k, ans_k = first_empty(pg, exclude=())
        # 이미 오답이 있는 칸은 제외
        s = pg.evaluate("__sudoku.state()")
        empties = [i for i in range(81) if s["grid"][i] == 0 and s["puzzle"][i] == 0]
        i_k = empties[0]
        w_k = (s["solution"][i_k] % 9) + 1
        click_cell(pg, i_k)
        click_num(pg, w_k)
        pg.wait_for_timeout(160)
    lost = pg.evaluate("({i: __sudoku.info(), title: document.getElementById('resTitle').textContent, sub: document.getElementById('resSub').textContent, share: !document.getElementById('btnShare').hidden, retry: document.getElementById('btnRetry').textContent, emoji: document.getElementById('resEmoji').textContent})")
    check(lost["i"]["over"] is True and lost["i"]["won"] is False and lost["i"]["overlay"] is True and lost["i"]["mistakes"] == 3, "실수 3번 → 게임오버 모달", lost["i"])
    check(lost["title"] == "아쉬워요!" and "3번" in lost["sub"] and lost["share"] is False and lost["retry"] == "다시 도전", "게임오버 모달: 제목·공유 숨김·다시 도전", lost)
    shot(pg, "sudoku_gameover.png")
    pg.click("#btnHome")
    pg.wait_for_timeout(300)
    check(pg.evaluate("__sudoku.info().screen") == "home", "모드 선택 버튼 → 홈 복귀")
    layout_ok(pg, "홈 복귀 후 390×844")
    # 편안형(기본)에서는 실수 3번 넘어도 계속
    pg.evaluate("__sudoku.setMistakeLimit(false)")
    pg.wait_for_timeout(100)
    # 실수 제한 끄기 → 설정 저장 확인
    check(pg.evaluate("JSON.parse(localStorage.getItem('cb.sudoku.settings.v1')).mistakeLimit") is False, "실수 제한 설정 저장(false)")

    # ---------- 10) 강제 다크 비교용 라이트 기준(오늘의 스도쿠) ----------
    pg.evaluate("__sudoku.start('daily')")
    pg.wait_for_timeout(260)
    img_daily_light2 = shot(pg, "sudoku_daily_light_base.png")
    bg_light = pg.evaluate("({body: getComputedStyle(document.body).backgroundColor, app: getComputedStyle(document.getElementById('app')).backgroundImage, color: getComputedStyle(document.body).color, board: getComputedStyle(document.getElementById('board')).backgroundColor})")
    ctx.close()

    # ================= 11) 강제 다크 =================
    print("== 10) 강제 다크 모드 (--force-dark-mode + color_scheme=dark) ==")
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
               body: b.backgroundColor, app: a.backgroundImage, color: b.color, screen: __sudoku.info().screen };
    }""")
    check(dk["prefers"] is True, "다크 환경(prefers-color-scheme: dark) 활성", dk)
    check(dk["cs"] == "light only" and dk["fca"] == "none", "다크에서 color-scheme light only · forced-color-adjust none", dk)
    check(dk["body"] == bg_light["body"] and dk["app"] == bg_light["app"] and dk["color"] == bg_light["color"], "다크에서도 body/app 배경·글자색이 라이트와 완전히 동일", {"dark": dk["body"], "light": bg_light["body"]})
    img_home_dark = shot(pgd, "sudoku_dark_home.png")
    d1 = img_diff(img_home_light, img_home_dark)
    check(d1 <= 1.0, "홈 라이트/강제다크 픽셀 평균 차이 ≤ 1.0 (반전 0) — %.3f" % d1, d1)
    # 오늘의 스도쿠 판(같은 날짜 시드 = 같은 판)에서 픽셀 비교
    pgd.click("#btnDaily")
    pgd.wait_for_timeout(300)
    img_daily_dark = shot(pgd, "sudoku_dark_daily.png")
    d2 = img_diff(img_daily_light2, img_daily_dark)
    check(d2 <= 1.0, "오늘의 스도쿠 플레이 라이트/강제다크 픽셀 평균 차이 ≤ 1.0 (반전 0) — %.3f" % d2, d2)
    db = pgd.evaluate("getComputedStyle(document.getElementById('board')).backgroundColor")
    check(db == bg_light["board"] and db == "rgb(253, 249, 239)", "다크에서도 판 종이색(#fdf9ef) 그대로", {"dark": db, "light": bg_light["board"]})
    # 다크에서 칸 선택·숫자 입력 색이 그대로인지
    pgd.evaluate("__sudoku.start('daily')")
    pgd.wait_for_timeout(200)
    dd_i = pgd.evaluate("""() => { const s = __sudoku.state(); let i = -1; for (let k = 0; k < 81; k++) if (!s.grid[k] && !s.puzzle[k]) { i = k; break; } __sudoku.select(i); return i; }""")
    pgd.wait_for_timeout(280)
    dd = pgd.evaluate("""(i) => { const el = document.querySelector('.cell[data-idx="' + i + '"]'); return { i, cls: el.className, celBg: getComputedStyle(el).backgroundColor, valColor: getComputedStyle(el.querySelector('.val')).color }; }""", dd_i)
    check(dd["celBg"] == "rgb(255, 230, 173)" and "sel" in dd["cls"], "다크에서도 선택 칸 색(#ffe6ad) 그대로", dd)
    layout_ok(pgd, "다크 홈 390×844")
    ctxd.close()
    bd.close()
    b.close()

    print("== 11) 오류 집계 ==")
    errs = bag["errors"] + bagd["errors"]
    check(len(errs) == 0, "콘솔·페이지·HTTP(로컬 출처) 에러 0건", json.dumps(errs[:6], ensure_ascii=False))
    report["external_noise"] = (bag["external"] + bagd["external"])[:8]

report["finished"] = time.strftime("%Y-%m-%d %H:%M:%S")
report["passed"] = sum(1 for c in report["checks"] if c["ok"])
report["total"] = len(report["checks"])
report["fails"] = fails
rp = os.path.join(OUT, "qa_sudoku_%s.json" % ("live" if LIVE else "local"))
with open(rp, "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
print("\n스도쿠 QA (%s): %d/%d PASS%s" % ("LIVE" if LIVE else "LOCAL", report["passed"], report["total"], "" if not fails else " · FAIL: " + "; ".join(fails)))
sys.exit(0 if not fails else 1)
