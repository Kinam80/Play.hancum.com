#!/usr/bin/env python3
"""숫자 야구 — 390×844 모바일 · 1280×800 데스크톱 · 강제 다크 Playwright QA (로컬 서버 / 라이브 공용)

사용:
  python3 games/number-baseball/tools/qa_local.py                 # 로컬 http://127.0.0.1:8988/games/number-baseball/
  python3 games/number-baseball/tools/qa_local.py live            # https://play.hancum.com/games/number-baseball/
  python3 games/number-baseball/tools/qa_local.py live outdir
"""
import os, sys, json, time, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8988
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else "/workspace/work/games_20261231/shots"
os.makedirs(OUT, exist_ok=True)
TAG = "live_nb_" if LIVE else "nb_"
URL = ("https://play.hancum.com/games/number-baseball/?notrack=1&v=%d" % int(time.time())) if LIVE else ("http://127.0.0.1:%d/games/number-baseball/?qa=1" % PORT)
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
        if m.type == "error":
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
        if (e.closest && e.closest('.history')) return;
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
    return pg.evaluate("__nb.info()")


def type_digits(pg, s):
    for ch in s:
        pg.click('.key[data-d="%s"]' % ch)


def submit_guess(pg, s):
    type_digits(pg, s)
    pg.click("#btnEnter")


def rotate(s, k=1):
    return s[k:] + s[:k]


def out_guess(secret, digits):
    missing = [d for d in "0123456789" if d not in secret]
    return "".join(missing[:digits])


with sync_playwright() as p:
    b = p.chromium.launch(env=ENV)

    print("== 1) 라이트 · 모바일 390×844 · 홈 ==")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    pg = ctx.new_page()
    bag = {"errors": [], "external": []}
    attach_logs(pg, bag)
    resp = pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(600)
    if resp is not None:
        check(resp.status == 200, "문서 HTTP 200", resp.status)

    check("숫자 야구" in pg.title(), "타이틀에 '숫자 야구' 포함", pg.title())
    check(pg.get_attribute('meta[name="robots"]', "content") == "noindex, nofollow", "meta robots noindex, nofollow")
    check(pg.get_attribute('meta[name="color-scheme"]', "content") == "light only", "meta color-scheme light only")
    check(pg.get_attribute('meta[name="supported-color-schemes"]', "content") == "light", "meta supported-color-schemes light")
    st = pg.evaluate("""() => {
      const h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body);
      return { cs: h.colorScheme, fca: b.forcedColorAdjust || b.webkitForcedColorAdjust, bg: b.backgroundColor, color: b.color,
               track: !!Array.from(document.scripts).find(s => s.src.includes('hancum-track.js')),
               visits: !!Array.from(document.scripts).find(s => s.src.includes('visits.js')),
               visitsGame: (Array.from(document.scripts).find(s => s.src.includes('visits.js')) || {}).dataset ? Array.from(document.scripts).find(s => s.src.includes('visits.js')).dataset.game : null,
               imgs: document.querySelectorAll('img').length,
               exit: (document.querySelector('#screenHome a.portal-exit') || {}).getAttribute ? document.querySelector('#screenHome a.portal-exit').getAttribute('href') : null,
               exitTxt: (document.querySelector('#screenHome a.portal-exit') || {}).innerText || '',
               pill: (document.querySelector('#screenHome .sample-pill') || {}).innerText || '',
               modes: Array.from(document.querySelectorAll('.mode-btn')).map(x => x.dataset.mode),
               modeNames: Array.from(document.querySelectorAll('.mode-btn .mb-name')).map(x => x.textContent),
               guide: document.querySelector('.guide-card').innerText };
    }""")
    check(st["cs"] == "light only" and st["fca"] == "none", "CSS 다크 방어(color-scheme light only · forced-color-adjust none)", st)
    check(st["track"], "hancum-track.js 연결")
    check(st["visits"] and st["visitsGame"] == "number-baseball", "visits.js 연결 (data-game=number-baseball)", st["visitsGame"])
    check(st["imgs"] == 0, "이미지 파일 0장 (CSS·SVG·문자만)", st["imgs"])
    check(st["exit"] == "../../" and "전체 게임" in st["exitTxt"], "홈 좌상단 '전체 게임' 링크 (../../)", st["exit"])
    check("샘플 체험판" in st["pill"], "샘플 체험판 배지 표시", st["pill"])
    check(st["modes"] == ["three", "four", "daily", "timed"], "모드 버튼 4개 (3자리·4자리·오늘의 숫자·타임어택)", st["modes"])
    check("3자리" in st["modeNames"] and "4자리" in st["modeNames"] and "오늘의 숫자" in st["modeNames"] and "타임어택 120초" in st["modeNames"], "모드 이름 4종 표시", st["modeNames"])
    check("스트라이크" in st["guide"] and "볼" in st["guide"] and "아웃" in st["guide"], "하는 법: 스트라이크 · 볼 · 아웃 설명", st["guide"][:100])
    shot(pg, "home_mobile.png")
    layout_ok(pg, "홈 390×844")

    print("== 2) 3자리 시작 · 레이아웃 · 키패드 입력 ==")
    pg.click('.mode-btn[data-mode="three"]')
    pg.wait_for_timeout(350)
    i0 = info(pg)
    check(i0["screen"] == "play" and i0["mode"] == "three" and i0["digits"] == 3 and i0["maxTries"] == 9, "3자리 시작 → 3자리 · 9회", {k: i0[k] for k in ("screen", "mode", "digits", "maxTries")})
    check(len(i0["secret"]) == 3 and len(set(i0["secret"])) == 3, "비밀 숫자 3자리 중복 없음", i0["secret"])
    check(i0["hud"]["leftLbl"] == "남은 기회" and i0["hud"]["left"] == "9" and i0["hud"]["tryN"] == "0", "HUD: 남은 기회 9 · 시도 0", i0["hud"])
    check(i0["candidates"] == 720 and i0["hud"]["cand"] == "720", "남은 후보 720 자동 표시", i0["hud"]["cand"])
    check(pg.evaluate("document.getElementById('modePill').textContent") == "3자리", "상단 모드 알약 '3자리'")
    check(pg.evaluate("document.querySelectorAll('#inputSlots .slot').length") == 3, "입력 슬롯 3칸")
    check(i0["histCount"] == 0 and "아직 기록이 없어요" in pg.evaluate("document.getElementById('history').innerText"), "기록 없음 안내 표시")
    layout_ok(pg, "3자리 플레이 390×844")
    shot(pg, "play_mobile.png")

    secret = i0["secret"]
    wrong1 = secret[::-1]  # 뒤집은 숫자 (중복 없는 3자리라 절대 정답이 아님)
    type_digits(pg, wrong1)
    pg.wait_for_timeout(120)
    i1 = info(pg)
    check(i1["slots"] == [int(c) for c in wrong1], "키패드 3번 탭 → 슬롯에 %s 입력" % wrong1, i1["slots"])
    used_cls = pg.evaluate("""() => Array.from(document.querySelectorAll('.key[data-d]')).filter(k => k.classList.contains('used')).map(k => k.dataset.d)""")
    check(sorted(used_cls) == sorted(list(wrong1)), "이미 입력한 숫자 키 비활성화(.used) 표시 %s" % used_cls, used_cls)
    pg.click('.key[data-d="%s"]' % wrong1[0], force=True)
    pg.wait_for_timeout(120)
    i2 = info(pg)
    check(i2["slots"] == i1["slots"] and "이미 넣은" in pg.evaluate("document.getElementById('toast').innerText"), "이미 넣은 숫자를 다시 누르면 안내 토스트 · 슬롯 유지", i2["slots"])
    check(not pg.evaluate("document.getElementById('btnEnter').classList.contains('dim')"), "3칸이 다 차면 ENTER 활성")

    print("== 3) ⌫ 지우기 · 슬롯 탭(자리 선택) · 자리 교체 ==")
    pg.click("#btnBack")
    pg.wait_for_timeout(100)
    i3 = info(pg)
    check(i3["slots"][i3["active"]] is None and i3["slots"][0] is not None and i3["slots"][1] is not None, "⌫ → 활성 칸(마지막 칸)의 숫자 지움", i3["slots"])
    pg.click('.key[data-d="%s"]' % wrong1[2])
    pg.wait_for_timeout(100)
    i4 = info(pg)
    check(i4["slots"] == [int(c) for c in wrong1], "다시 입력해 원래 %s 로 복구" % wrong1, i4["slots"])

    # 자리 교체: 슬롯 0 두 번 탭 → 무장 → 슬롯 2 탭 → 0↔2 교체
    pg.click('#inputSlots .slot[data-i="0"]')
    pg.wait_for_timeout(60)
    pg.click('#inputSlots .slot[data-i="0"]')
    pg.wait_for_timeout(60)
    i5 = info(pg)
    check(i5["swapArmed"] == 0 and pg.evaluate("document.querySelector('#inputSlots .slot[data-i=\"0\"]').classList.contains('armed')"), "채운 칸 두 번 탭 → 자리 교체 무장(armed)", {"armed": i5["swapArmed"]})
    check("바꿀 칸" in info(pg)["foot"] or "바꿀 칸" in pg.evaluate("document.getElementById('toolHint').textContent"), "무장 시 '바꿀 칸을 탭하세요' 안내")
    pg.click('#inputSlots .slot[data-i="2"]')
    pg.wait_for_timeout(100)
    i6 = info(pg)
    exp_swap = [int(wrong1[2]), int(wrong1[1]), int(wrong1[0])]
    check(i6["slots"] == exp_swap and i6["swapArmed"] == -1, "슬롯 2 탭 → 0↔2 자리 교체 %s" % exp_swap, i6["slots"])
    check("자리를 바꿨어요" in pg.evaluate("document.getElementById('toast').innerText"), "자리 교체 토스트 표시")
    # 되돌리기: 슬롯 0 두 번 → 슬롯 2
    pg.click('#inputSlots .slot[data-i="0"]'); pg.wait_for_timeout(50)
    pg.click('#inputSlots .slot[data-i="0"]'); pg.wait_for_timeout(50)
    pg.click('#inputSlots .slot[data-i="2"]'); pg.wait_for_timeout(80)
    check(info(pg)["slots"] == [int(c) for c in wrong1], "자리 교체 한 번 더 → 원래 순서 복구", info(pg)["slots"])

    print("== 4) 숫자 메모 모드 ( ? → ○ → ✕ → ● , 판정 무관) ==")
    pg.click("#btnMemo")
    pg.wait_for_timeout(120)
    m0 = info(pg)
    check(m0["memoOn"] and pg.evaluate("document.getElementById('btnMemo').classList.contains('on')") and pg.evaluate("document.getElementById('memoOnOff').textContent") == "ON", "메모 토글 ON · 버튼 강조 · ON 표시")
    check("판정과 무관" in m0["foot"], "메모 모드 안내 문구 (판정과 무관)", m0["foot"])
    memo_d = "5" if "5" not in wrong1 else "6"
    states = []
    for _ in range(4):
        pg.click('.key[data-d="%s"]' % memo_d)
        pg.wait_for_timeout(50)
        mi = info(pg)
        states.append(mi["memo"][int(memo_d)])
    check(states == [1, 2, 3, 0], "메모 사이클: ? → ○(1) → ✕(2) → ●(3) → ?(0)", states)
    pg.click('.key[data-d="%s"]' % memo_d); pg.wait_for_timeout(40)
    pg.click('.key[data-d="%s"]' % memo_d); pg.wait_for_timeout(40)
    m1 = info(pg)
    check(m1["memo"][int(memo_d)] == 2 and pg.evaluate("document.querySelector('.key[data-d=\"%s\"]').classList.contains('m2')" % memo_d), "메모 ✕ 제외 상태 → 키에 m2 클래스 표시")
    check(m1["slots"] == m0["slots"] and m1["candidates"] == m0["candidates"], "메모는 입력 슬롯·남은 후보 수에 영향 없음 (독립)", {"slots": m1["slots"], "cand": m1["candidates"]})
    check(pg.evaluate("document.querySelector('.key[data-d=\"%s\"] .kmemo') ? getComputedStyle(document.querySelector('.key[data-d=\"%s\"] .kmemo'), '::after').content : ''" % (memo_d, memo_d)) in ("\"✕\"", "✕"), "메모 ✕ 글리프 실제 표시 확인")
    shot(pg, "play_memo_mobile.png")
    pg.click("#btnMemo")
    pg.wait_for_timeout(100)
    check(not info(pg)["memoOn"], "메모 토글 OFF")

    print("== 5) 첫 판정 · 전광판 기록 · 남은 후보 수 ==")
    pg.click("#btnEnter")
    pg.wait_for_timeout(250)
    i7 = info(pg)
    exp_eval = pg.evaluate("""(g) => { const r = NBEngine.evaluateGuess(__nb.info().secret, g); return { strikes: r.strikes, balls: r.balls, out: r.out }; }""", wrong1)
    h0 = i7["history"][0] if i7["history"] else None
    check(i7["tries"] == 1 and len(i7["history"]) == 1 and h0["guess"] == wrong1, "ENTER → 1회차 기록 %s 저장" % wrong1, h0)
    check(h0 and h0["strikes"] == exp_eval["strikes"] and h0["balls"] == exp_eval["balls"] and h0["out"] == exp_eval["out"], "판정 S%d B%d (엔진 계산과 일치)" % (exp_eval["strikes"], exp_eval["balls"]), {"ui": h0, "engine": exp_eval})
    check(i7["slots"] == [None, None, None] and i7["active"] == 0, "판정 뒤 슬롯 비움 · 첫 칸 활성")
    check(i7["hud"]["left"] == "8" and i7["hud"]["tryN"] == "1", "HUD: 남은 기회 8 · 시도 1", i7["hud"])
    exp_cand = pg.evaluate("""() => NBEngine.countCandidates(__nb.info().history, 3)""")
    check(i7["candidates"] == exp_cand and i7["hud"]["cand"] == str(exp_cand) and exp_cand < 720, "남은 후보 수 자동 갱신 → %d (엔진 countCandidates 일치)" % exp_cand, {"ui": i7["candidates"], "engine": exp_cand})
    row = pg.evaluate("""() => { const r = document.querySelector('#history .hrow'); return { txt: r.innerText, hd: Array.from(r.querySelectorAll('.hd')).map(e => e.className.replace('hd ', '')), badges: Array.from(r.querySelectorAll('.badge')).map(e => e.className.replace('badge ', '') + ':' + e.textContent), no: r.dataset.no }; }""")
    check(row["no"] == "1" and len(row["hd"]) == 3, "전광판 첫 줄: 1회차 · 숫자 타일 3개", row)
    check(len(row["badges"]) >= 1 and any(b.startswith(("s:", "b:", "out:")) for b in row["badges"]), "컬러 배지 표시 %s" % row["badges"], row["badges"])
    if exp_eval["out"]:
        check(any(b.startswith("out:") for b in row["badges"]) and all(c == "o" for c in row["hd"]), "OUT 판정 → OUT 배지 · 회색 타일", row)

    # OUT 기록 한 줄 추가 (없는 숫자 3개)
    og = out_guess(secret, 3)
    submit_guess(pg, og)
    pg.wait_for_timeout(220)
    i8 = info(pg)
    check(len(i8["history"]) == 2 and i8["history"][1]["out"] is True, "없는 숫자 %s → OUT 판정" % og, i8["history"][-1])
    first_row = pg.evaluate("""() => { const r = document.querySelector('#history .hrow'); return { no: r.dataset.no, badges: Array.from(r.querySelectorAll('.badge')).map(e => e.className.replace('badge ', '') + ':' + e.textContent), hd: Array.from(r.querySelectorAll('.hd')).map(e => e.className) }; }""")
    check(first_row["no"] == "2" and any(b.startswith("out:") for b in first_row["badges"]), "최근 기록이 맨 위로 (2회차 OUT 줄이 첫 줄 · OUT 배지)", first_row)
    check(all("hd o" in c for c in first_row["hd"]), "OUT 줄 숫자 타일 모두 회색", first_row["hd"])
    shot(pg, "play_history_mobile.png")

    print("== 6) 남은 후보 수 토글 ==")
    pg.click("#btnCand")
    pg.wait_for_timeout(120)
    i9 = info(pg)
    check(i9["candOn"] is False and i9["hud"]["cand"] == "숨김" and pg.evaluate("document.getElementById('btnCand').classList.contains('off')"), "후보 수 토글 OFF → '숨김'", i9["hud"])
    st_cand = pg.evaluate("JSON.parse(localStorage.getItem('ph.nb.v1') || '{}').candOn")
    check(st_cand is False, "후보 수 토글 상태 localStorage 저장", st_cand)
    pg.click("#btnCand")
    pg.wait_for_timeout(120)
    check(info(pg)["candOn"] is True and info(pg)["hud"]["cand"] == str(info(pg)["candidates"]), "다시 토글 ON → 후보 수 표시 (%s)" % info(pg)["hud"]["cand"])

    print("== 7) 3자리 정답 → 결과 화면 · 공유 · 별점 ==")
    submit_guess(pg, secret)
    pg.wait_for_timeout(750)
    w0 = info(pg)
    check(w0["status"] == "won" and w0["overlay"], "정답 입력 → status won · 결과 오버레이", {"status": w0["status"], "overlay": w0["overlay"]})
    res = w0["res"]
    check(res["answer"].replace(" ", "") == secret, "결과: 정답 %s 표시" % secret, res["answer"])
    check(any(t in res["title"] for t in ("천재", "실력파", "해냈어요")) and res["emoji"] in ("🏆", "⚡", "🎉"), "결과: 별점 등급 제목/이모지 (%s %s)" % (res["emoji"], res["title"]), res)
    check(res["stat1"] == "3번", "결과: 시도 횟수 3번 (OUT 1 + 첫 판정 1 + 정답 1)", res["stat1"])
    check(res["stat2"] == "6회", "결과: 남은 기회 6회", res["stat2"])
    check(res["stars"] == "★★★", "결과 별점: 9회 중 3회 시도 = ★★★", res["stars"])
    check(res["stat3"] == res["stars"], "결과 통계 칸 별점 표시 일치", res["stat3"])
    st_after = info(pg)["store"]
    check(st_after["best"]["three"] == 3, "localStorage 최고 기록: 3자리 3회 저장", st_after["best"])
    card_fit = pg.evaluate("""() => { const c = document.querySelector('#resultOverlay .overlay-card'); return { h: c.scrollHeight, vh: window.innerHeight }; }""")
    check(card_fit["h"] <= card_fit["vh"] - 10, "결과 카드가 스크롤 없이 화면에 (%.0f ≤ %d)" % (card_fit["h"], card_fit["vh"] - 10), card_fit)
    shot(pg, "result_mobile.png")

    pg.click("#btnShare")
    pg.wait_for_timeout(350)
    clip = pg.evaluate("navigator.clipboard.readText()")
    check("숫자 야구 [3자리]" in clip and "3회 만에 정답" in clip and "★★★" in clip and "play.hancum.com/games/number-baseball/" in clip and ("🟩" in clip or "🟨" in clip), "공유 문구 복사: 헤더·시도·별점·이모지·링크", clip[:160])

    print("== 8) 다시 도전 · 홈 복귀 · 기록 표시 ==")
    pg.click("#btnRetry")
    pg.wait_for_timeout(350)
    r0 = info(pg)
    check(r0["overlay"] is False and r0["status"] == "playing" and r0["tries"] == 0 and r0["history"] == [], "다시 도전 → 오버레이 닫힘 · 새 판(시도 0 · 기록 없음)", {"status": r0["status"], "tries": r0["tries"]})
    check(r0["hud"]["left"] == "9" and r0["candidates"] == 720, "새 판: 남은 기회 9 · 후보 720")
    pg.click("#btnQuit")
    pg.wait_for_timeout(250)
    hm = pg.evaluate("({ scr: document.getElementById('app').getAttribute('data-screen'), best: document.getElementById('bestThree').textContent })")
    check(hm["scr"] == "home" and "최고 3회" in hm["best"], "홈 복귀 → 3자리 최고 3회 표시 (%s)" % hm["best"], hm)

    print("== 9) 3자리 실패 (9회 소진) → 아쉬워요 결과 ==")
    pg.click('.mode-btn[data-mode="three"]')
    pg.wait_for_timeout(300)
    sec2 = info(pg)["secret"]
    for k in range(9):
        g = rotate(sec2, 1 + (k % 2))
        submit_guess(pg, g)
        pg.wait_for_timeout(90 if k < 8 else 650)
    f0 = info(pg)
    check(f0["status"] == "lost" and f0["overlay"], "9회 모두 오답 → status lost · 결과 오버레이", {"status": f0["status"], "tries": f0["tries"]})
    fres = f0["res"]
    check("아쉬워요" in fres["title"] and fres["emoji"] == "😵" and fres["stars"] == "☆☆☆", "실패 결과: 아쉬워요 😵 · ☆☆☆", fres)
    check(fres["answer"].replace(" ", "") == sec2 and fres["stat2"] == "0회", "실패 결과: 정답 %s 공개 · 남은 기회 0회" % sec2, fres)
    share_fail = pg.evaluate("__nb.shareText()")
    check("정답은 " + sec2 in share_fail and "☆☆☆" in share_fail, "실패 공유 문구에 정답 포함", share_fail[:80])
    pg.click("#btnHome")
    pg.wait_for_timeout(250)

    print("== 10) 4자리 모드: 4칸 · 후보 5,040 · 정답 ==")
    pg.click('.mode-btn[data-mode="four"]')
    pg.wait_for_timeout(300)
    q0 = info(pg)
    check(q0["mode"] == "four" and q0["digits"] == 4 and q0["maxTries"] == 10, "4자리 시작: 4자리 · 10회", {k: q0[k] for k in ("digits", "maxTries")})
    check(pg.evaluate("document.querySelectorAll('#inputSlots .slot').length") == 4 and len(q0["secret"]) == 4, "입력 슬롯 4칸 · 비밀 숫자 4자리")
    check(q0["candidates"] == 5040 and q0["hud"]["cand"] == "5040", "4자리 후보 5,040 표시", q0["hud"]["cand"])
    layout_ok(pg, "4자리 플레이 390×844")
    shot(pg, "four_play_mobile.png")
    g4 = out_guess(q0["secret"], 4)
    submit_guess(pg, g4)
    pg.wait_for_timeout(220)
    q1 = info(pg)
    exp_c4 = pg.evaluate("() => NBEngine.countCandidates(__nb.info().history, 4)")
    check(q1["history"][0]["out"] is True and q1["candidates"] == exp_c4 and exp_c4 == 360, "4자리 OUT(0S0B) → 후보 360 (P(6,4) · 엔진 일치)", {"ui": q1["candidates"], "engine": exp_c4})
    submit_guess(pg, q0["secret"])
    pg.wait_for_timeout(750)
    q2 = info(pg)
    check(q2["status"] == "won" and q2["overlay"] and q2["res"]["stat1"] == "2번", "4자리 정답 → 2회 시도 결과", q2["res"])
    check(q2["store"]["best"]["four"] == 2, "4자리 최고 2회 저장", q2["store"]["best"])
    pg.click("#btnHome")
    pg.wait_for_timeout(250)

    print("== 11) 오늘의 숫자: 날짜 고정 시드 4자리 ==")
    pg.click('.mode-btn[data-mode="daily"]')
    pg.wait_for_timeout(300)
    d0 = info(pg)
    exp_daily = pg.evaluate("() => NBEngine.dailySecret(NBEngine.kstDateStr(Date.now()), 4)")
    today = pg.evaluate("() => NBEngine.kstDateStr(Date.now())")
    check(d0["mode"] == "daily" and d0["secret"] == exp_daily, "오늘의 숫자 = KST %s 시드 %s" % (today, exp_daily), d0["secret"])
    pg.click("#btnQuit"); pg.wait_for_timeout(200)
    pg.reload(wait_until="load"); pg.wait_for_timeout(400)
    pg.click('.mode-btn[data-mode="daily"]'); pg.wait_for_timeout(300)
    check(info(pg)["secret"] == exp_daily, "새로고침·재진입에도 같은 날짜 → 같은 오늘의 숫자 %s" % exp_daily, info(pg)["secret"])
    submit_guess(pg, exp_daily)
    pg.wait_for_timeout(750)
    d1 = info(pg)
    check(d1["status"] == "won" and d1["overlay"] and "오늘의 숫자" in d1["res"]["sub"] and today in d1["res"]["sub"], "오늘의 숫자 정답 → 결과에 날짜·모드 표시", d1["res"]["sub"])
    dshare = pg.evaluate("__nb.shareText()")
    check("오늘의 숫자 " + today in dshare and exp_daily not in dshare and "1회 만에 정답" in dshare and "🟩🟩🟩🟩" in dshare, "오늘의 숫자 공유: 날짜·이모지 4칸 · 정답 숫자 비공개", dshare[:120])
    shot(pg, "daily_result_mobile.png")
    pg.click("#btnHome"); pg.wait_for_timeout(250)
    check("오늘 1회 ✓" in pg.evaluate("document.getElementById('bestDaily').textContent"), "홈: 오늘의 숫자 '오늘 1회 ✓' 표시", pg.evaluate("document.getElementById('bestDaily').textContent"))
    check(info(pg)["store"]["daily"]["date"] == today and info(pg)["store"]["daily"]["tries"] == 1, "localStorage: 오늘 날짜·시도 1회 저장", info(pg)["store"]["daily"])

    print("== 12) 타임어택 120초: 판마다 새 숫자 · 120초 종료 ==")
    pg.click('.mode-btn[data-mode="timed"]')
    pg.wait_for_timeout(350)
    t0 = info(pg)
    check(t0["mode"] == "timed" and t0["timed"] and t0["digits"] == 3, "타임어택 시작: 3자리 · 제한시간", {k: t0[k] for k in ("mode", "timed", "digits")})
    check(t0["hud"]["leftLbl"] == "남은 시간" and t0["hud"]["tryLbl"] == "맞힌 판" and t0["hud"]["tryN"] == "0", "HUD: 남은 시간 · 맞힌 판 0", t0["hud"])
    check(t0["timeLeft"] is not None and 110000 <= t0["timeLeft"] <= 120000, "남은 시간 120초 이내 (%s ms)" % t0["timeLeft"], t0["timeLeft"])
    pg.wait_for_timeout(1150)
    t1 = info(pg)
    check(t1["timeLeft"] < t0["timeLeft"] - 700, "남은 시간이 실제로 흐름 (%d → %d ms)" % (t0["timeLeft"], t1["timeLeft"]))
    sec_t = t1["secret"]
    submit_guess(pg, sec_t)
    pg.wait_for_timeout(1100)
    t2 = info(pg)
    check(t2["solvedCount"] == 1 and t2["history"] == [] and t2["tries"] == 0 and t2["status"] == "playing", "정답 → 1판째 · 바로 새 판(기록·시도 초기화)", {"solved": t2["solvedCount"], "hist": len(t2["history"]), "tries": t2["tries"]})
    check(t2["hud"]["tryN"] == "1" and t2["candidates"] == 720, "HUD 맞힌 판 1 · 새 판 후보 720", t2["hud"])
    layout_ok(pg, "타임어택 플레이 390×844")
    shot(pg, "timed_play_mobile.png")
    # 2판째도 정답
    submit_guess(pg, t2["secret"])
    pg.wait_for_timeout(1100)
    t3 = info(pg)
    check(t3["solvedCount"] == 2 and t3["totalTries"] == 2, "2판째도 정답 → 2판 · 총 시도 2", {"solved": t3["solvedCount"], "total": t3["totalTries"]})
    # 시간 종료 시험: 남은 시간 1.1초로 당김
    pg.evaluate("__nb.setTimeLeft(1100)")
    pg.wait_for_timeout(1700)
    t4 = info(pg)
    check(t4["status"] == "timeup" and t4["overlay"], "120초 종료 → status timeup · 결과 오버레이", {"status": t4["status"], "overlay": t4["overlay"]})
    tres = t4["res"]
    check("2" in tres["answer"] and "판" in tres["answer"], "타임어택 결과: 맞힌 판 수 2판", tres["answer"])
    check("워밍업" in tres["title"] and tres["stars"] == "★☆☆" and tres["stat1"] == "2번", "타임어택 2판 → 워밍업 ★☆☆ · 총 시도 2번", tres)
    tshare = pg.evaluate("__nb.shareText()")
    check("타임어택 120초" in tshare and "2판 정답" in tshare and "2번" in tshare, "타임어택 공유 문구: 2판 정답 · 시도 2번", tshare)
    check(t4["store"]["timed"] == 2, "localStorage 최고 기록: 타임어택 2판", t4["store"]["timed"])
    shot(pg, "timed_result_mobile.png")
    pg.click("#btnHome"); pg.wait_for_timeout(250)
    check("최고 2판" in pg.evaluate("document.getElementById('bestTimed').textContent"), "홈: 타임어택 최고 2판 표시")

    print("== 13) 콘솔 · 페이지 · 네트워크 오류 ==")
    check(len(bag["errors"]) == 0, "모바일 세션 콘솔/페이지/네트워크 에러 0", bag["errors"][:5])
    if bag["external"]:
        print("    (외부 서비스 응답 참고:", bag["external"][:3], ")")
    ctx.close()

    print("== 14) 강제 다크 모드 에뮬레이션 (390×844) ==")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, color_scheme="dark")
    pg = ctx.new_page()
    bagd = {"errors": [], "external": []}
    attach_logs(pg, bagd)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(600)
    dk = pg.evaluate("""() => {
      const b = getComputedStyle(document.body), h1 = getComputedStyle(document.querySelector('.home-head h1'));
      return { bodyBg: b.backgroundColor, h1: h1.color };
    }""")
    check(dk["bodyBg"] == "rgb(207, 223, 199)" and dk["h1"] == "rgb(27, 50, 39)", "다크 모드에서도 라이트 색 고정 (body %s · h1 %s)" % (dk["bodyBg"], dk["h1"]), dk)
    pg.click('.mode-btn[data-mode="three"]')
    pg.wait_for_timeout(350)
    slot_bg = pg.evaluate("getComputedStyle(document.querySelector('#inputSlots .slot')).backgroundColor")
    key_bg = pg.evaluate("getComputedStyle(document.querySelector('.key[data-d=\"1\"]')).backgroundColor")
    check(slot_bg == "rgb(255, 253, 246)" and key_bg == "rgb(255, 253, 246)", "다크 모드에서도 슬롯·키패드 밝은 색 유지 (%s · %s)" % (slot_bg, key_bg))
    shot(pg, "dark_mobile.png")
    layout_ok(pg, "다크 모드 플레이 390×844")
    check(len(bagd["errors"]) == 0, "다크 모드 세션 에러 0", bagd["errors"][:5])
    ctx.close()

    print("== 15) 데스크톱 1280×800 ==")
    ctx = b.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
    pg = ctx.new_page()
    bagk = {"errors": [], "external": []}
    attach_logs(pg, bagk)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(600)
    center = pg.evaluate("(() => { const r = document.querySelector('.app').getBoundingClientRect(); return { left: r.left, width: r.width, vw: window.innerWidth }; })()")
    check(abs(center["left"] - (center["vw"] - center["width"]) / 2) <= 1, "데스크톱: 앱이 가로 가운데 정렬 (left %.1f)" % center["left"], center)
    layout_ok(pg, "데스크톱 홈 1280×800")
    pg.click('.mode-btn[data-mode="three"]')
    pg.wait_for_timeout(350)
    shot(pg, "desktop.png")
    layout_ok(pg, "데스크톱 플레이 1280×800")
    # PC 물리 키보드 입력 지원
    pg.keyboard.type("987")
    pg.keyboard.press("Enter")
    pg.wait_for_timeout(250)
    kb = info(pg)
    check(kb["tries"] == 1 and kb["history"] and kb["history"][0]["guess"] == "987", "PC 키보드 숫자 입력 + Enter 판정", kb["history"])
    check(len(bagk["errors"]) == 0, "데스크톱 세션 에러 0", bagk["errors"][:5])
    ctx.close()

    b.close()

n_pass = sum(1 for r in report["checks"] if r["ok"])
n_fail = len(report["checks"]) - n_pass
report["pass"] = n_pass
report["fail"] = n_fail
report["fails"] = fails
with open(os.path.join(OUT, TAG + "qa_report.json"), "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
print("\n== 숫자 야구 QA: %d PASS / %d FAIL (총 %d) ==" % (n_pass, n_fail, len(report["checks"])))
for x in fails:
    print("  FAIL:", x)
sys.exit(0 if n_fail == 0 else 1)
