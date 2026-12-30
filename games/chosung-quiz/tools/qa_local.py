#!/usr/bin/env python3
"""초성퀴즈 — 390×844 모바일 · 1280×800 데스크톱 · 강제 다크 Playwright QA (로컬 서버 / 라이브 공용)

사용:
  python3 games/chosung-quiz/tools/qa_local.py                 # 로컬 http://127.0.0.1:8986/games/chosung-quiz/
  python3 games/chosung-quiz/tools/qa_local.py live            # https://play.hancum.com/games/chosung-quiz/
  python3 games/chosung-quiz/tools/qa_local.py live outdir
"""
import os, sys, json, time, threading, http.server, socketserver
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops, ImageStat

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8986
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else "/workspace/work/games_20261230/shots"
os.makedirs(OUT, exist_ok=True)
TAG = "live_" if LIVE else ""
URL = ("https://play.hancum.com/games/chosung-quiz/?notrack=1&v=%d" % int(time.time())) if LIVE else ("http://127.0.0.1:%d/games/chosung-quiz/?qa=1" % PORT)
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


def attach_logs(pg, bag):
    def on_console(m):
        if m.type in ("error",):
            loc = (m.location or {}).get("url", "")
            rec = {"kind": "console", "text": m.text[:300], "url": loc}
            low = (m.text + " " + loc).lower()
            if "api.hancum.com" in low or "abacus" in low:
                bag["external"].append(rec)
            else:
                bag["errors"].append(rec)
    def on_pageerror(e):
        bag["errors"].append({"kind": "pageerror", "text": str(e)[:300]})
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


def info(pg):
    return pg.evaluate("__cq.info()")


def answer_now(pg, text):
    pg.fill("#answerInput", text)
    pg.click("#btnSubmit")


with sync_playwright() as p:
    b = p.chromium.launch(env=ENV)

    # =====================================================================
    print("== 1) 라이트 · 모바일 390×844 · 홈 ==")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    pg = ctx.new_page()
    bag = {"errors": [], "external": []}
    attach_logs(pg, bag)
    resp = pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(700)
    if resp is not None:
        check(resp.status == 200, "문서 HTTP 200", resp.status)

    check("초성퀴즈" in pg.title(), "타이틀에 '초성퀴즈' 포함", pg.title())
    check(pg.get_attribute('meta[name="robots"]', "content") == "noindex, nofollow", "meta robots noindex, nofollow")
    check(pg.get_attribute('meta[name="color-scheme"]', "content") == "light only", "meta color-scheme light only")
    check(pg.get_attribute('meta[name="supported-color-schemes"]', "content") == "light", "meta supported-color-schemes light")
    st = pg.evaluate("""() => {
      const h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body);
      return { cs: h.colorScheme, fca: b.forcedColorAdjust || b.webkitForcedColorAdjust, bg: b.backgroundColor, color: b.color,
               track: !!Array.from(document.scripts).find(s => s.src.includes('hancum-track.js')),
               visits: !!Array.from(document.scripts).find(s => s.src.includes('visits.js')),
               imgs: document.querySelectorAll('img').length,
               exit: (document.querySelector('#screenHome a.portal-exit') || {}).getAttribute ? document.querySelector('#screenHome a.portal-exit').getAttribute('href') : null,
               exitTxt: (document.querySelector('#screenHome a.portal-exit') || {}).innerText || '',
               pill: (document.querySelector('#screenHome .sample-pill') || {}).innerText || '',
               daily: (document.getElementById('dailyDate') || {}).innerText || '',
               modes: document.querySelectorAll('.mode-btn').length,
               poolN: __cq.pool.length };
    }""")
    check(st["cs"] == "light only" and st["fca"] == "none", "CSS 다크 방어(color-scheme light only · forced-color-adjust none)", st)
    check(st["track"], "hancum-track.js 연결")
    check(st["visits"], "visits.js 연결 (data-game=chosung-quiz)")
    check(st["imgs"] == 0, "이미지 파일 0장 (CSS·SVG·문자만)", st["imgs"])
    check(st["exit"] == "../../" and "전체 게임" in st["exitTxt"], "홈 좌상단 '전체 게임' 링크 (../../)", st["exit"])
    check("샘플 체험판" in st["pill"], "샘플 체험판 배지 표시", st["pill"])
    check(st["modes"] == 4, "모드 버튼 4개 (오늘의 5문제·쉬움·보통·어려움)", st["modes"])
    check(st["poolN"] >= 320, "단어 풀 %d개 ≥ 320개" % st["poolN"], st["poolN"])
    check("12월" in st["daily"] and "매일" in st["daily"], "오늘 날짜 표시 (한국어)", st["daily"])
    shot(pg, "chosung_home_mobile.png")
    layout_ok(pg, "홈 390×844")

    # =====================================================================
    print("== 2) 오늘의 5문제 시작 ==")
    pg.click('.mode-btn[data-mode="daily"]')
    pg.wait_for_timeout(400)
    i0 = info(pg)
    daily_expected = pg.evaluate("() => __cq.engine.pickDaily(__cq.pool, __cq.engine.kstDateStr()).map(x => x.w)")
    check(i0["screen"] == "play" and i0["mode"] == "daily" and i0["total"] == 5 and not i0["overlay"], "오늘의 5문제 시작 → 플레이 화면 · 5문제", i0["screen"])
    check(i0["answer"] == daily_expected[0], "1번 문제 = 날짜 시드 오늘의 문제 (%s)" % daily_expected[0], i0["answer"])
    check(pg.evaluate("document.getElementById('modePill').textContent") == "오늘의 5문제", "상단 모드 알약 '오늘의 5문제'")
    check(pg.evaluate("document.getElementById('timeChip').hidden") is True, "오늘의 5문제: 타이머 없음")
    chip = pg.evaluate("document.getElementById('catChip').textContent")
    check("카테고리" not in chip and chip.strip() != "", "카테고리 공개 표시 (%s)" % chip, chip)
    ntiles = pg.evaluate("document.querySelectorAll('#tiles .tile').length")
    check(ntiles == len(i0["chosung"]), "초성 타일 %d개 = 초성 %d개" % (ntiles, len(i0["chosung"])), ntiles)
    tiles_txt = pg.evaluate("Array.from(document.querySelectorAll('#tiles .tile')).map(t => t.textContent).join('')")
    check(tiles_txt == i0["chosung"], "타일 글자 = 초성 %s" % i0["chosung"], tiles_txt)
    tbox = pg.evaluate("(() => { const r = document.querySelector('#tiles .tile').getBoundingClientRect(); const i = document.getElementById('answerInput').getBoundingClientRect(); const s = document.getElementById('btnSubmit').getBoundingClientRect(); const h = document.getElementById('btnHint1').getBoundingClientRect(); return { tw: r.width, th: r.height, ih: i.height, iw: i.width, sb: s.height, hb: h.height, inBottom: i.bottom, ih2: window.innerHeight }; })()")
    check(tbox["tw"] >= 55 and tbox["th"] >= 60, "초성 타일 큼직함 (%.0f×%.0f)" % (tbox["tw"], tbox["th"]), tbox)
    check(tbox["ih"] >= 44 and tbox["sb"] >= 44 and tbox["hb"] >= 44, "터치 타깃 44px 이상 (입력 %.0f · 확인 %.0f · 힌트 %.0f)" % (tbox["ih"], tbox["sb"], tbox["hb"]), tbox)
    check(tbox["inBottom"] <= tbox["ih2"], "입력창이 화면 안에 들어옴", tbox)
    shot(pg, "chosung_play_mobile.png")
    layout_ok(pg, "오늘의 5문제 플레이 390×844")
    ctx.close()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    pg = ctx.new_page()
    attach_logs(pg, bag)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(500)
    pg.click('.mode-btn[data-mode="daily"]')
    pg.wait_for_timeout(350)

    print("== 3) 오늘의 5문제 끝까지 플레이 (오답 사유 · 힌트 · 대체 정답 · 패스) ==")
    # Q1: 오답 사유 2종 → 힌트 1·2 → 정답 (50점)
    q1 = info(pg)
    a1 = q1["answer"]
    # 글자 수 다른 오답
    answer_now(pg, "가")
    pg.wait_for_timeout(180)
    fb1 = pg.evaluate("document.getElementById('feedback').textContent")
    check("글자 수" in fb1, "Q1: 글자 수가 다른 입력 → '글자 수가 달라요'", fb1)
    # 초성이 다른 오답: 같은 글자 수로 아무 글자나 (초성을 다르게)
    wrong_cs = pg.evaluate("""(q) => {
      const E = __cq.engine, CH = E.CHOSUNG;
      const other = CH.find(c => c !== q.chosung[0]);
      // 같은 글자 수, 첫 초성만 다른 문자열을 조합 (받침 없는 음절 만들기)
      let s = '';
      for (const ch of q.chosung) { const idx = CH.indexOf(ch === q.chosung[0] ? other : ch); s += String.fromCharCode(0xAC00 + idx * 588); }
      return s;
    }""", q1)
    answer_now(pg, wrong_cs)
    pg.wait_for_timeout(180)
    fb2 = pg.evaluate("document.getElementById('feedback').textContent")
    check("초성이 달라요" in fb2, "Q1: 초성이 다르면 '초성이 달라요' (입력 %s)" % wrong_cs, fb2)
    # '다시 생각해 보세요': 같은 초성·글자 수지만 풀에 없는 단어
    again = pg.evaluate("""(q) => {
      const E = __cq.engine, pool = __cq.pool;
      const acc = E.acceptFor(q, 'daily', pool);
      const all = [acc.primary].concat(acc.alternates).map(E.stripWord);
      const CH = E.CHOSUNG, cands = ['가','나','다','라','마','바','사','아','자','하'];
      // 각 초성의 첫 글자(받침 없는)로 만든 문자열 조합에서 풀에 없는 것 찾기
      const base = q.chosung.split('').map(ch => String.fromCharCode(0xAC00 + CH.indexOf(ch) * 588)).join('');
      const tries = [base, base.slice(0, -1) + String.fromCharCode(base.charCodeAt(base.length - 1) + 1)];
      for (const t of tries) if (all.indexOf(E.stripWord(t)) < 0 && E.pattern(t).chosung === q.chosung) return t;
      return base;
    }""", q1)
    if pg.evaluate("(x) => __cq.engine.pattern(x).chosung", again) == q1["chosung"]:
        answer_now(pg, again)
        pg.wait_for_timeout(180)
        fb3 = pg.evaluate("document.getElementById('feedback').textContent")
        check("다시 생각해 보세요" in fb3, "Q1: 초성·글자 수는 맞지만 목록에 없으면 '다시 생각해 보세요' (입력 %s)" % again, fb3)
    # 힌트 1
    pg.click("#btnHint1")
    pg.wait_for_timeout(150)
    h1 = pg.evaluate("({hidden: document.getElementById('hintBox').hidden, txt: document.getElementById('hintText').textContent, used: __cq.info().hintsUsed, dis: document.getElementById('btnHint1').disabled})")
    check(not h1["hidden"] and "힌트:" in h1["txt"] and h1["used"] == 1 and h1["dis"], "힌트 1 → 뜻 힌트 표시 · 사용 1회 · 버튼 잠금", h1)
    # 힌트 2
    pg.click("#btnHint2")
    pg.wait_for_timeout(150)
    h2 = pg.evaluate("({first: document.querySelector('#tiles .tile').textContent, rev: document.querySelector('#tiles .tile').classList.contains('revealed'), txt: document.getElementById('hintFirst').textContent, used: __cq.info().hintsUsed})")
    check(h2["first"] == a1[0] and h2["rev"] and a1[0] in h2["txt"] and h2["used"] == 2, "힌트 2 → 첫 글자 '%s' 공개 · 사용 2회" % a1[0], h2)
    answer_now(pg, q1["answer"])
    pg.wait_for_timeout(250)
    s1 = info(pg)
    fb_ok = pg.evaluate("document.getElementById('feedback').textContent")
    check(s1["score"] == 50 and s1["hits"] == 1 and "정답" in fb_ok, "Q1 정답: 힌트 2개 → 100-25-25 = 50점", {"score": s1["score"], "fb": fb_ok})
    pg.wait_for_timeout(1100)

    # Q2: 대체 정답 인정 (있으면)
    q2 = info(pg)
    alt2 = pg.evaluate("(q) => { const E = __cq.engine; const qq = __cq.pool.find(x => x.w === q); return E.acceptFor(qq, 'daily', __cq.pool).alternates; }", q2["answer"])
    check(q2["idx"] == 1 and q2["answered"] is False, "Q2로 넘어감 (idx=1)", q2["idx"])
    if alt2:
        answer_now(pg, alt2[0])
        pg.wait_for_timeout(250)
        fb_alt = pg.evaluate("document.getElementById('feedback').textContent")
        check("대표 정답" in fb_alt and alt2[0] in fb_alt, "Q2: 다른 정답 '%s' 인정 + 대표 정답 '%s' 안내" % (alt2[0], q2["answer"]), fb_alt)
        check(info(pg)["hits"] == 2 and info(pg)["score"] == 150, "Q2 다른 정답도 100점 (누적 150)", info(pg)["score"])
    else:
        answer_now(pg, q2["answer"])
        pg.wait_for_timeout(250)
        check(info(pg)["hits"] == 2, "Q2 정답 (대체 정답 없는 문제)", info(pg)["answer"])
    pg.wait_for_timeout(1100)

    # Q3: 패스
    q3 = info(pg)
    pg.click("#btnPass")
    pg.wait_for_timeout(300)
    fb_pass = pg.evaluate("document.getElementById('feedback').textContent")
    check("패스" in fb_pass and q3["answer"] in fb_pass, "Q3: 패스 → 정답 공개 (%s)" % q3["answer"], fb_pass)
    check(info(pg)["score"] == 150 and info(pg)["hits"] == 2, "Q3 패스: 점수 변화 없음 (150)", info(pg)["score"])
    pg.wait_for_timeout(1500)

    # Q4, Q5: 정답
    q4 = info(pg)
    answer_now(pg, q4["answer"])
    pg.wait_for_timeout(1200)
    q5 = info(pg)
    check(q5["idx"] == 4, "Q5 도달", q5["idx"])
    answer_now(pg, q5["answer"])
    pg.wait_for_timeout(1250)

    print("== 4) 결과 화면 ==")
    res = pg.evaluate("""() => {
      const o = document.getElementById('resultOverlay');
      return { vis: !o.hidden, score: document.getElementById('resScore').textContent, correct: document.getElementById('resCorrect').textContent,
               rate: document.getElementById('resRate').textContent, best: document.getElementById('resBest').textContent,
               chips: document.querySelectorAll('#reviewList .rv-chip').length, miss: document.querySelectorAll('#reviewList .rv-chip.miss').length,
               streak: document.getElementById('resStreak').textContent, streakVis: !document.getElementById('resStreak').hidden,
               title: document.getElementById('resTitle').textContent, cardH: o.querySelector('.overlay-card').getBoundingClientRect().height, vh: window.innerHeight };
    }""")
    check(res["vis"], "결과 오버레이 표시")
    check(res["score"] == "350" and res["correct"] == "4/5" and res["rate"] == "80%", "결과: 350점 · 정답 4/5 · 정답률 80%", res)
    check("신기록" in res["best"] and "350" in res["best"], "최고 기록 갱신 표시", res["best"])
    check(res["chips"] == 5 and res["miss"] == 1, "문제별 리뷰 칩 5개 (패스 1개 실패 표시)", res)
    check(res["streakVis"] and "연속 1일" in res["streak"], "오늘의 5문제: 연속 일수 표시 (%s)" % res["streak"], res["streak"])
    check(res["cardH"] <= res["vh"] - 10, "결과 카드가 화면 안에 들어옴 (%.0f ≤ %.0f)" % (res["cardH"], res["vh"]), res)
    st2 = pg.evaluate("JSON.parse(localStorage.getItem('ph.chosung.quiz.v1') || '{}')")
    today = pg.evaluate("__cq.engine.kstDateStr()")
    check(st2.get("dailyDone", {}).get("date") == today and st2.get("daily", {}).get("streak") == 1 and st2.get("best", {}).get("daily") == 350,
          "localStorage: 오늘 완료 · 스트릭 1 · 최고 350 저장", st2)
    shot(pg, "chosung_result_mobile.png")

    print("== 5) 도전장 복사 · 다시 하기 · 닫기 ==")
    pg.click("#btnShare")
    pg.wait_for_timeout(350)
    clip = pg.evaluate("navigator.clipboard.readText()")
    check("초성퀴즈" in clip and "350점" in clip and "4/5" in clip and "연속 1일" in clip and "play.hancum.com/games/chosung-quiz" in clip,
          "도전장 문구 복사 (점수·정답·연속·링크 포함)", clip)
    check(pg.evaluate("!document.getElementById('toast').hidden"), "복사 완료 토스트 표시")
    pg.click("#btnHome")
    pg.wait_for_timeout(300)
    home2 = pg.evaluate("({ov: !document.getElementById('resultOverlay').hidden, scr: document.getElementById('app').getAttribute('data-screen'), best: document.getElementById('bestDaily').textContent})")
    check(not home2["ov"] and home2["scr"] == "home" and "오늘 완료" in home2["best"] and "350" in home2["best"], "모드 선택으로 → 홈에 '오늘 완료 · 350점' 표시", home2)

    # 같은 날 다시 하면 스트릭 유지
    pg.click('.mode-btn[data-mode="daily"]')
    pg.wait_for_timeout(300)
    for k in range(5):
        qq = info(pg)
        answer_now(pg, qq["answer"])
        pg.wait_for_timeout(150)
        if k < 4:
            pg.wait_for_timeout(1100)
    pg.wait_for_timeout(1200)
    res2 = pg.evaluate("({vis: !document.getElementById('resultOverlay').hidden, streak: document.getElementById('resStreak').textContent})")
    st3 = pg.evaluate("JSON.parse(localStorage.getItem('ph.chosung.quiz.v1') || '{}')")
    check(res2["vis"] and st3.get("daily", {}).get("streak") == 1 and "유지" in res2["streak"], "같은 날 재도전 → 스트릭 1 유지 (증가 없음)", {"res": res2, "store": st3.get("daily")})
    pg.click("#btnHome")
    pg.wait_for_timeout(250)

    # =====================================================================
    print("== 6) 보통 모드: 30초 타이머 · 100점 ==")
    pg.click('.mode-btn[data-mode="normal"]')
    pg.wait_for_timeout(400)
    n0 = info(pg)
    check(n0["mode"] == "normal" and n0["total"] == 10 and n0["timerRunning"], "보통 모드: 10문제 · 타이머 작동", {"total": n0["total"], "timer": n0["timerRunning"]})
    tm0 = pg.evaluate("({chipHidden: document.getElementById('timeChip').hidden, left: document.getElementById('timeLeft').textContent, w: document.getElementById('timerFill').style.width})")
    pg.wait_for_timeout(1300)
    tm1 = pg.evaluate("({left: document.getElementById('timeLeft').textContent, w: document.getElementById('timerFill').style.width})")
    check(not tm0["chipHidden"] and float(tm0["left"]) <= 30.0 and float(tm1["left"]) < float(tm0["left"]), "30초 타이머 표시·감소 (%s → %s)" % (tm0["left"], tm1["left"]), {"t0": tm0, "t1": tm1})
    n1 = info(pg)
    answer_now(pg, n1["answer"])
    pg.wait_for_timeout(230)
    n2 = info(pg)
    check(n2["score"] == 100 and n2["hits"] == 1 and not n2["timerRunning"], "보통 정답 1문제 = 100점 · 정답 후 타이머 정지", {"score": n2["score"], "hits": n2["hits"], "timer": n2["timerRunning"]})
    pg.wait_for_timeout(1100)
    n3 = info(pg)
    check(n3["idx"] == 1 and n3["timerRunning"], "다음 문제에서 타이머 다시 시작", n3["idx"])
    pg.click("#btnQuit")
    pg.wait_for_timeout(250)
    check(pg.evaluate("document.getElementById('app').getAttribute('data-screen')") == "home", "☰ → 모드 선택으로")

    # =====================================================================
    print("== 7) 어려움 모드: 카테고리 숨김 → 힌트1 공개 · 20초 타임아웃 ==")
    pg.click('.mode-btn[data-mode="hard"]')
    pg.wait_for_timeout(400)
    h0 = info(pg)
    hc = pg.evaluate("({chip: document.getElementById('catChip').textContent, hid: document.getElementById('catChip').classList.contains('is-hidden'), left: document.getElementById('timeLeft').textContent})")
    check(h0["mode"] == "hard" and hc["hid"] and "카테고리 숨김" in hc["chip"], "어려움: 카테고리 숨김 표시", hc)
    check(float(hc["left"]) <= 20.0 and float(hc["left"]) > 15, "어려움: 20초 타이머 (%.1f초)" % float(hc["left"]), hc["left"])
    shot(pg, "chosung_hard_mobile.png")
    pg.click("#btnHint1")
    pg.wait_for_timeout(200)
    hc2 = pg.evaluate("({chip: document.getElementById('catChip').textContent, hid: document.getElementById('catChip').classList.contains('is-hidden'), txt: document.getElementById('hintText').textContent})")
    check(not hc2["hid"] and "카테고리:" in hc2["txt"] and h0["category"] in hc2["chip"], "힌트 1 → 카테고리 공개 (%s)" % h0["category"], hc2)
    print("  … 20초 타임아웃 대기")
    pg.wait_for_timeout(20100)
    fb_to = pg.evaluate("document.getElementById('feedback').textContent")
    to_state = info(pg)
    check("시간 초과" in fb_to and h0["answer"] in fb_to, "20초 경과 → '시간 초과' + 정답 공개 (%s)" % h0["answer"], fb_to)
    check(to_state["score"] == 0 and to_state["hits"] == 0 and to_state["results"][-1]["timeout"] is True, "타임아웃 회차는 0점·오답 처리", to_state["results"])
    pg.wait_for_timeout(1700)
    hnext = info(pg)
    check(hnext["idx"] == 1 and hnext["timerRunning"], "타임아웃 후 다음 문제로 진행", hnext["idx"])
    layout_ok(pg, "어려움 플레이 390×844")
    pg.click("#btnQuit")
    pg.wait_for_timeout(250)

    # =====================================================================
    print("== 8) 쉬움 모드: 시간 제한 없음 · 카테고리 공개 ==")
    pg.click('.mode-btn[data-mode="easy"]')
    pg.wait_for_timeout(400)
    e0 = info(pg)
    es = pg.evaluate("({t: document.getElementById('timeChip').hidden, cat: document.getElementById('catChip').textContent, hid: document.getElementById('catChip').classList.contains('is-hidden'), sub: document.getElementById('tilesSub').textContent})")
    check(e0["mode"] == "easy" and e0["total"] == 10 and not e0["timerRunning"] and es["t"] and not es["hid"], "쉬움: 10문제 · 타이머 없음 · 카테고리 공개", es)
    answer_now(pg, e0["answer"])
    pg.wait_for_timeout(250)
    e1 = info(pg)
    check(e1["score"] == 100 and e1["hits"] == 1, "쉬움 정답 = 100점", e1["score"])
    pg.wait_for_timeout(1100)
    pg.click("#btnQuit")
    pg.wait_for_timeout(250)

    # ---------- 오류 점검 ----------
    print("== 9) 콘솔 · 페이지 · 네트워크 오류 ==")
    check(len(bag["errors"]) == 0, "모바일 세션 콘솔/페이지/네트워크 에러 0", bag["errors"][:5])
    if bag["external"]:
        print("    (외부 서비스 응답 참고:", bag["external"][:3], ")")
    ctx.close()

    # =====================================================================
    print("== 10) 강제 다크 모드 에뮬레이션 (390×844) ==")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, color_scheme="dark")
    pg = ctx.new_page()
    bagd = {"errors": [], "external": []}
    attach_logs(pg, bagd)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(600)
    dk = pg.evaluate("""() => {
      const b = getComputedStyle(document.body), a = getComputedStyle(document.querySelector('.app'));
      const h1 = getComputedStyle(document.querySelector('.home-head h1'));
      const mb = getComputedStyle(document.querySelector('.mode-btn'));
      return { bodyBg: b.backgroundColor, bodyColor: b.color, appBg: a.backgroundImage.slice(0, 80), h1: h1.color, mbBg: mb.backgroundColor, appBgColor: a.backgroundColor };
    }""")
    check(dk["bodyBg"] == "rgb(223, 231, 245)" and dk["h1"] == "rgb(34, 53, 86)", "다크 모드에서도 라이트 색 고정 (body %s · h1 %s)" % (dk["bodyBg"], dk["h1"]), dk)
    pg.click('.mode-btn[data-mode="easy"]')
    pg.wait_for_timeout(400)
    tile_bg = pg.evaluate("getComputedStyle(document.querySelector('#tiles .tile')).backgroundImage")
    check("223, 236, 255" in tile_bg or "205, 221, 251" in tile_bg, "다크 모드에서도 초성 타일이 밝은 파스텔 (뒤집힘 없음)", tile_bg[:100])
    shot(pg, "chosung_dark_mobile.png")
    layout_ok(pg, "다크 모드 플레이 390×844")
    check(len(bagd["errors"]) == 0, "다크 모드 세션 에러 0", bagd["errors"][:5])
    ctx.close()

    # =====================================================================
    print("== 11) 데스크톱 1280×800 ==")
    ctx = b.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
    pg = ctx.new_page()
    bagk = {"errors": [], "external": []}
    attach_logs(pg, bagk)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(600)
    center = pg.evaluate("""() => { const r = document.querySelector('.app').getBoundingClientRect(); return { left: r.left, width: r.width, right: r.right, vw: window.innerWidth }; }""")
    check(abs(center["left"] - (center["vw"] - center["width"]) / 2) <= 1, "데스크톱: 앱이 가로 가운데 정렬 (left %.1f)" % center["left"], center)
    layout_ok(pg, "데스크톱 홈 1280×800")
    pg.click('.mode-btn[data-mode="easy"]')
    pg.wait_for_timeout(450)
    shot(pg, "chosung_desktop.png")
    layout_ok(pg, "데스크톱 플레이 1280×800")
    check(len(bagk["errors"]) == 0, "데스크톱 세션 에러 0", bagk["errors"][:5])
    ctx.close()

    b.close()

n_pass = sum(1 for r in report["checks"] if r["ok"])
n_fail = len(report["checks"]) - n_pass
report["pass"] = n_pass
report["fail"] = n_fail
report["fails"] = fails
with open(os.path.join(OUT, TAG + "chosung_qa_report.json"), "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
print("\n== 초성퀴즈 QA: %d PASS / %d FAIL (총 %d) ==" % (n_pass, n_fail, len(report["checks"])))
for x in fails:
    print("  FAIL:", x)
sys.exit(0 if n_fail == 0 else 1)
