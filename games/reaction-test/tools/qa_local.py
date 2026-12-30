#!/usr/bin/env python3
"""반응속도 테스트 — 390×844 모바일 · 1280×800 데스크톱 · 강제 다크 Playwright QA (로컬 서버 / 라이브 공용)

사용:
  python3 games/reaction-test/tools/qa_local.py                 # 로컬 http://127.0.0.1:8987/games/reaction-test/
  python3 games/reaction-test/tools/qa_local.py live            # https://play.hancum.com/games/reaction-test/
  python3 games/reaction-test/tools/qa_local.py live outdir
"""
import os, sys, json, time, shutil, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8987
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else "/workspace/work/games_20261230/shots"
os.makedirs(OUT, exist_ok=True)
TAG = "live_" if LIVE else ""
URL = ("https://play.hancum.com/games/reaction-test/?notrack=1&v=%d" % int(time.time())) if LIVE else ("http://127.0.0.1:%d/games/reaction-test/?qa=1" % PORT)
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
    return pg.evaluate("__rt.info()")


def pad_center(pg):
    r = pg.evaluate("(() => { const b = document.getElementById('pad').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height, bottom: b.bottom, ih: window.innerHeight }; })()")
    return r


def tap_pad(pg):
    c = pad_center(pg)
    pg.touchscreen.tap(c["x"], c["y"])


def wait_state(pg, want, timeout_ms=6000):
    t0 = time.time()
    while (time.time() - t0) * 1000 < timeout_ms:
        st = pg.evaluate("__rt.info().state")
        if st == want:
            return True
        pg.wait_for_timeout(8)
    return False


# 페이지 안에서 go 상태가 되면 지정 ms 뒤 pointerdown 이벤트를 정밀하게 보낸다 (경계값 시험용)
SYNTH_TAP_JS = """(offset) => new Promise((resolve) => {
  const t0 = performance.now();
  function loop() {
    const inf = __rt.info();
    if (inf.state === 'go') {
      const el = performance.now() - inf.goAt;
      const wait = Math.max(0, offset - el);
      setTimeout(() => {
        const before = performance.now() - __rt.info().goAt;
        document.getElementById('pad').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
        resolve({ before, state: __rt.info().state });
      }, wait);
      return;
    }
    if (performance.now() - t0 > 5000) { resolve({ timeout: true, state: inf.state }); return; }
    requestAnimationFrame(loop);
  }
  loop();
})"""


def play_green_round(pg, offset=160):
    """ready → 탭(wait) → forceSignal → go → offset ms 뒤 pointerdown → hit"""
    tap_pad(pg)
    pg.wait_for_timeout(120)
    st = pg.evaluate("__rt.info().state")
    if st != "wait":
        return {"err": "not wait after tap", "state": st}
    pg.evaluate("__rt.forceSignal()")
    res = pg.evaluate(SYNTH_TAP_JS, offset)
    pg.wait_for_timeout(120)
    inf = info(pg)
    return {"tap": res, "state": inf["state"], "last": inf["roundList"][-1] if inf["roundList"] else None, "round": inf["round"], "info": inf}


with sync_playwright() as p:
    b = p.chromium.launch(env=ENV)

    print("== 1) 라이트 · 모바일 390×844 · 홈 ==")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    pg = ctx.new_page()
    bag = {"errors": [], "external": []}
    attach_logs(pg, bag)
    resp = pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(700)
    if resp is not None:
        check(resp.status == 200, "문서 HTTP 200", resp.status)

    check("반응속도 테스트" in pg.title(), "타이틀에 '반응속도 테스트' 포함", pg.title())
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
               modes: document.querySelectorAll('.mode-btn').length,
               guide: document.querySelector('.guide-card').innerText };
    }""")
    check(st["cs"] == "light only" and st["fca"] == "none", "CSS 다크 방어(color-scheme light only · forced-color-adjust none)", st)
    check(st["track"], "hancum-track.js 연결")
    check(st["visits"], "visits.js 연결 (data-game=reaction-test)")
    check(st["imgs"] == 0, "이미지 파일 0장 (CSS·SVG·문자만)", st["imgs"])
    check(st["exit"] == "../../" and "전체 게임" in st["exitTxt"], "홈 좌상단 '전체 게임' 링크 (../../)", st["exit"])
    check("샘플 체험판" in st["pill"], "샘플 체험판 배지 표시", st["pill"])
    check(st["modes"] == 4, "모드 버튼 4개 (기본 5회·스피드 3회·지구력 10회·신호등 3색)", st["modes"])
    check("100ms" in st["guide"] and "2000ms" in st["guide"], "하는 법에 100ms 부정 출발 · 2000ms 제외 안내", st["guide"][:120])
    shot(pg, "reaction_home_mobile.png")
    layout_ok(pg, "홈 390×844")

    print("== 2) 기본 5회 시작 · 측정 판 레이아웃 ==")
    pg.click('.mode-btn[data-mode="basic"]')
    pg.wait_for_timeout(400)
    i0 = info(pg)
    check(i0["screen"] == "play" and i0["mode"] == "basic" and i0["total"] == 5 and i0["state"] == "ready", "기본 5회 시작 → 측정 판 'ready'", {"state": i0["state"], "total": i0["total"]})
    check(i0["seq"] == ["green"] * 5, "기본 5회는 전부 초록불", i0["seq"])
    check(i0["padTitle"] == "탭해서 시작" and "is-ready" in i0["padClass"], "측정 판: '탭해서 시작' · is-ready", i0["padTitle"])
    check(pg.evaluate("document.getElementById('modePill').textContent") == "기본 5회", "상단 모드 알약 '기본 5회'")
    pc = pad_center(pg)
    check(pc["w"] >= 340 and pc["h"] >= 400, "측정 판이 크게 중앙에 자리함 (%.0f×%.0f)" % (pc["w"], pc["h"]), pc)
    check(pc["bottom"] <= pc["ih"], "측정 판이 화면 안에 들어옴", pc)
    layout_ok(pg, "기본 5회 플레이 390×844")
    shot(pg, "reaction_ready_mobile.png")

    print("== 3) 1회차: 실제 터치로 시작 → 대기(1.5~4.5초) → 초록불 → 측정 ==")
    tap_pad(pg)
    pg.wait_for_timeout(150)
    w0 = info(pg)
    check(w0["state"] == "wait" and "is-wait" in w0["padClass"], "측정 판 탭 → 'wait' 대기 화면", {"state": w0["state"], "cls": w0["padClass"]})
    check(w0["waitDelay"] is not None and 1500 <= w0["waitDelay"] <= 4500, "대기 시간이 1500~4500ms 범위 (%s ms)" % w0["waitDelay"], w0["waitDelay"])
    shot(pg, "reaction_wait_mobile.png")
    pg.evaluate("__rt.forceSignal()")
    pg.wait_for_timeout(80)
    g0 = info(pg)
    check(g0["state"] == "go" and "is-go" in g0["padClass"] and g0["padTitle"] == "지금 탭!", "대기 끝 → 초록불 '지금 탭!' (is-go)", {"state": g0["state"], "title": g0["padTitle"], "cls": g0["padClass"]})
    shot(pg, "reaction_go_mobile.png")
    pg.wait_for_timeout(60)
    tap_pad(pg)
    pg.wait_for_timeout(200)
    h0 = info(pg)
    check(h0["state"] == "hit" and len(h0["roundList"]) == 1 and 100 <= h0["roundList"][0]["ms"] <= 2000,
          "초록불 탭 → 유효 기록 %.0fms" % h0["roundList"][0]["ms"], h0["roundList"])
    check("ms" in h0["hud"]["avg"], "HUD '지금 평균' 표시 (%s)" % h0["hud"]["avg"], h0["hud"])
    check("is-hit" in h0["padClass"], "측정 판 hit 상태 표시", h0["padClass"])
    pg.wait_for_timeout(1250)
    h1 = info(pg)
    check(h1["state"] == "ready" and h1["round"] == 1, "1.15초 뒤 다음 회차 'ready' (round=1)", {"state": h1["state"], "round": h1["round"]})

    print("== 4) 2회차: 대기 중 부정 출발 → 재시도 ==")
    tap_pad(pg)
    pg.wait_for_timeout(150)
    check(info(pg)["state"] == "wait", "2회차 대기 시작")
    tap_pad(pg)
    pg.wait_for_timeout(180)
    f0 = info(pg)
    check(f0["state"] == "false" and "부정 출발" in f0["feedback"] and f0["padTitle"] == "너무 빨랐어요!", "대기 중 탭 → '너무 빨랐어요! 부정 출발'", {"state": f0["state"], "fb": f0["feedback"], "title": f0["padTitle"]})
    check(len(f0["roundList"]) == 1 and f0["round"] == 1 and f0["falseStreak"] == 1, "부정 출발은 기록에 넣지 않고 같은 회차 재시도", {"roundList": len(f0["roundList"]), "round": f0["round"], "streak": f0["falseStreak"]})
    pg.wait_for_timeout(1250)
    check(info(pg)["state"] == "ready" and info(pg)["round"] == 1, "부정 출발 뒤 'ready'로 복귀 (같은 회차)", info(pg)["round"])
    r2 = play_green_round(pg, 150)
    check(r2.get("state") == "hit" and 100 <= r2["last"]["ms"] <= 2000, "2회차 정상 측정 %.0fms" % (r2["last"]["ms"] if r2.get("last") else -1), r2.get("last"))
    pg.wait_for_timeout(1300)
    check(info(pg)["round"] == 2, "3회차로 진행", info(pg)["round"])

    print("== 5) 3회차: 100ms 미만 예측 입력은 부정 출발 → 연속 3회 안내 → 정상 측정 ==")
    for n in range(1, 4):
        tap_pad(pg)
        pg.wait_for_timeout(120)
        pg.evaluate("__rt.forceSignal()")
        res_early = pg.evaluate(SYNTH_TAP_JS, 5)
        pg.wait_for_timeout(150)
        e0 = info(pg)
        check(e0["state"] == "false" and e0["falseStreak"] == n and len(e0["roundList"]) == 2,
              "초록불 100ms 미만 입력(%.0fms) → 부정 출발 (연속 %d회)" % (res_early.get("before", -1), n),
              {"tap": res_early, "state": e0["state"], "streak": e0["falseStreak"]})
        if n == 3:
            check("차분히" in e0["feedback"], "연속 3회 부정 출발 → '숨을 고르고 차분히 기다려 보세요' 안내", e0["feedback"])
        pg.wait_for_timeout(1250)
    r3 = play_green_round(pg, 150)
    check(r3.get("state") == "hit" and 100 <= r3["last"]["ms"] <= 2000, "3회차 정상 측정 %.0fms (부정 출발 연속 기록 초기화)" % (r3["last"]["ms"] if r3.get("last") else -1), r3.get("last"))
    check(info(pg)["falseStreak"] == 0, "정상 기록 후 부정 출발 연속 수 초기화", info(pg)["falseStreak"])
    pg.wait_for_timeout(1300)

    print("== 6) 4회차: 2000ms 초과는 평균 제외 · 재시도 ==")
    tap_pad(pg)
    pg.wait_for_timeout(120)
    pg.evaluate("__rt.forceSignal()")
    res_slow = pg.evaluate(SYNTH_TAP_JS, 2100)
    pg.wait_for_timeout(200)
    s0 = info(pg)
    check(s0["state"] == "slow" and len(s0["roundList"]) == 3 and "2000ms" in s0["feedback"],
          "2000ms 초과 입력(%.0fms) → '너무 늦었어요' · 평균에서 제외" % res_slow.get("before", -1), {"tap": res_slow, "state": s0["state"], "fb": s0["feedback"]})
    check(s0["round"] == 3 and len(s0["samples"]) == 3, "이탈 회차는 기록·회차 진행 없음 (샘플 3개 유지)", {"round": s0["round"], "samples": len(s0["samples"])})
    pg.wait_for_timeout(1350)
    r4 = play_green_round(pg, 150)
    check(r4.get("state") == "hit" and len(r4["info"]["samples"]) == 4, "4회차 재측정 성공 (샘플 4개)", r4.get("state"))
    pg.wait_for_timeout(1300)

    print("== 7) 5회차: 측정 → 결과 화면 ==")
    r5 = play_green_round(pg, 150)
    check(r5.get("state") == "hit", "5회차 측정 완료", r5.get("state"))
    pg.wait_for_timeout(1350)
    res = pg.evaluate("""() => {
      const o = document.getElementById('resultOverlay');
      return { vis: !o.hidden, emoji: document.getElementById('resEmoji').textContent, title: document.getElementById('resTitle').textContent,
        avg: document.getElementById('resAvg').textContent, grade: document.getElementById('resGrade').textContent, gradeVis: !document.getElementById('resGrade').hidden,
        compare: document.getElementById('resCompare').textContent, median: document.getElementById('resMedian').textContent,
        best: document.getElementById('resBestOne').textContent, thirdLbl: document.getElementById('resThirdLbl').textContent, third: document.getElementById('resThird').textContent,
        bars: document.querySelectorAll('#resBars .bar-col').length, barVals: Array.from(document.querySelectorAll('#resBars .bar-val')).map(e => e.textContent),
        gtRows: document.querySelectorAll('#gradeTable .gt-row').length, gtOn: document.querySelectorAll('#gradeTable .gt-row.on').length,
        note: document.querySelector('.res-note').textContent, bestTxt: document.getElementById('resBest').textContent,
        cardH: o.querySelector('.overlay-card').getBoundingClientRect().height, vh: window.innerHeight,
        scrollH: o.querySelector('.overlay-card').scrollHeight };
    }""")
    check(res["vis"], "결과 오버레이 표시")
    check(res["avg"].isdigit() and int(res["avg"]) > 0, "평균 반응속도 표시 (%s ms)" % res["avg"], res["avg"])
    check(res["gradeVis"] and res["grade"] and ("번개" in res["grade"] or "빠름" in res["grade"] or "평균" in res["grade"] or "보통" in res["grade"] or "여유" in res["grade"]), "5등급 중 등급 배지 표시 (%s)" % res["grade"], res["grade"])
    check("284ms" in res["compare"] and "273ms" in res["compare"], "Human Benchmark 평균 284ms · 중앙값 273ms 비교 문구", res["compare"])
    check(res["thirdLbl"] == "편차" and res["third"].endswith("ms"), "편차(표준편차) 표시 (%s)" % res["third"], res["third"])
    check(res["bars"] == 5 and len(res["barVals"]) == 5 and all(v.isdigit() for v in res["barVals"]), "회차별 막대 그래프 5개 (값 %s)" % res["barVals"], res["barVals"])
    check(res["gtRows"] == 5 and res["gtOn"] == 1, "5등급 표 5줄 · 현재 등급 1줄 강조", {"rows": res["gtRows"], "on": res["gtOn"]})
    check("의학적 검사가 아닌 재미용" in res["note"], "안내 문구: 기기·터치 지연 · 재미용 기록 명시", res["note"])
    check("최고" in res["bestTxt"] and "ms" in res["bestTxt"], "최고 평균·최고 단발 저장 표시", res["bestTxt"])
    check(res["scrollH"] <= res["vh"] - 10, "결과 카드가 스크롤 없이 화면 안에 들어옴 (%.0f ≤ %d)" % (res["scrollH"], res["vh"] - 10), res)
    st2 = pg.evaluate("JSON.parse(localStorage.getItem('ph.reaction.v1') || '{}')")
    check(st2.get("bestAvg", {}).get("basic", 0) == int(res["avg"]) and st2.get("bestSingle", 0) > 0, "localStorage: 최고 평균 %s · 최고 단발 %s 저장" % (st2.get("bestAvg", {}).get("basic"), st2.get("bestSingle")), st2)
    shot(pg, "reaction_result_mobile.png")

    print("== 8) 도전장 복사 · 결과 카드 PNG 다운로드 ==")
    pg.click("#btnShare")
    pg.wait_for_timeout(400)
    clip = pg.evaluate("navigator.clipboard.readText()")
    check("반응속도 테스트" in clip and "평균" in clip and "ms" in clip and "play.hancum.com/games/reaction-test" in clip, "도전장 문구 복사", clip)
    data_url = pg.evaluate("__rt.cardDataURL()")
    check(data_url.startswith("data:image/png;base64,") and len(data_url) > 20000, "결과 카드 캔버스 PNG 생성 (%.0fKB)" % (len(data_url) / 1024), len(data_url))
    dl_ok = False
    dl_path = None
    try:
        with pg.expect_download(timeout=6000) as dl:
            pg.click("#btnCard")
        d = dl.value
        dl_path = os.path.join(OUT, TAG + "reaction_card_mobile.png")
        d.save_as(dl_path)
        dl_ok = os.path.exists(dl_path) and os.path.getsize(dl_path) > 10000
    except Exception as e:
        print("    download err:", e)
    check(dl_ok, "결과 카드 PNG 다운로드 동작", dl_path)
    if dl_ok:
        print("    · 카드 PNG:", dl_path, os.path.getsize(dl_path), "bytes")

    print("== 9) 다시 하기 · 홈으로 ==")
    pg.click("#btnRetry")
    pg.wait_for_timeout(350)
    rr = info(pg)
    check(not rr["overlay"] and rr["state"] == "ready" and rr["round"] == 0 and rr["total"] == 5, "다시 하기 → 새 판 'ready' · round 0", {"state": rr["state"], "round": rr["round"]})
    pg.click("#btnQuit")
    pg.wait_for_timeout(300)
    hm = pg.evaluate("({scr: document.getElementById('app').getAttribute('data-screen'), best: document.getElementById('bestBasic').textContent})")
    check(hm["scr"] == "home" and "최고 평균" in hm["best"] and "ms" in hm["best"], "홈으로 → 기본 5회 최고 평균 표시 (%s)" % hm["best"], hm)

    print("== 10) 스피드 3회 ==")
    pg.click('.mode-btn[data-mode="speed"]')
    pg.wait_for_timeout(350)
    sp = info(pg)
    check(sp["mode"] == "speed" and sp["total"] == 3 and sp["state"] == "ready", "스피드 3회: 3문제", {"total": sp["total"]})
    for k in range(3):
        r = play_green_round(pg, 140)
        if k < 2:
            pg.wait_for_timeout(1250)
        else:
            pg.wait_for_timeout(1350)
    sp_res = pg.evaluate("({vis: !document.getElementById('resultOverlay').hidden, bars: document.querySelectorAll('#resBars .bar-col').length, sub: document.getElementById('resSub').textContent, avg: document.getElementById('resAvg').textContent})")
    check(sp_res["vis"] and sp_res["bars"] == 3 and "스피드 3회" in sp_res["sub"], "스피드 3회 끝까지 플레이 → 결과 (막대 3개 · 평균 %s)" % sp_res["avg"], sp_res)
    pg.click("#btnHome")
    pg.wait_for_timeout(300)

    print("== 11) 신호등 3색: 초록불만 탭 · 노랑/파랑 함정 참기 ==")
    pg.click('.mode-btn[data-mode="traffic"]')
    pg.wait_for_timeout(350)
    tr0 = info(pg)
    seq = tr0["seq"]
    check(tr0["mode"] == "traffic" and tr0["total"] == 5 and seq.count("green") == 3 and (seq.count("yellow") + seq.count("blue")) == 2,
          "신호등 3색: 5회 = 초록 3 + 함정 2 (%s)" % seq, seq)
    check(tr0["hud"]["thirdLbl"] == "함정 성공", "HUD 세 번째 칸 '함정 성공'", tr0["hud"])
    trap_seen = 0
    for k, sig in enumerate(seq):
        if sig == "green":
            r = play_green_round(pg, 150)
            okk = r.get("state") == "hit" and r["last"] and r["last"].get("ok") is True and r["last"].get("trap") is False
            check(okk, "신호등 %d회차 초록불 → 측정 %.0fms" % (k + 1, r["last"]["ms"] if r.get("last") else -1), r.get("last"))
            pg.wait_for_timeout(1280)
        else:
            trap_seen += 1
            tap_pad(pg)
            pg.wait_for_timeout(120)
            pg.evaluate("__rt.forceSignal()")
            pg.wait_for_timeout(80)
            t0 = info(pg)
            want_cls = "is-trap-" + sig
            check(t0["state"] == "trap" and want_cls in t0["padClass"] and t0["padTitle"] == "함정 신호!" and "참으세요" in t0["feedback"],
                  "신호등 %d회차 %s 함정 신호 → 누르지 말고 참기" % (k + 1, sig), {"state": t0["state"], "cls": t0["padClass"], "title": t0["padTitle"]})
            layout_ok(pg, "함정 신호 플레이 390×844")
            if trap_seen == 1:
                shot(pg, "reaction_trap_mobile.png")
                pg.wait_for_timeout(450)
                # 1.2초 동안 안 누르고 넘기기
                w_ok = wait_state(pg, "trap-ok", 3000)
                a0 = info(pg)
                check(w_ok and a0["roundList"][-1].get("trap") is True and a0["roundList"][-1].get("ok") is True,
                      "함정 신호 1.2초 참고 넘기기 성공", {"state": a0["state"], "last": a0["roundList"][-1] if a0["roundList"] else None})
                pg.wait_for_timeout(1000)
            else:
                # 두 번째 함정은 일부러 눌러 실패해 보기
                pg.wait_for_timeout(250)
                tap_pad(pg)
                pg.wait_for_timeout(200)
                f0 = info(pg)
                check(f0["state"] == "false" and "함정 신호에 눌렀어요" in f0["padTitle"] and f0["roundList"][-1].get("ok") is False,
                      "함정 신호를 누르면 실패 처리", {"state": f0["state"], "title": f0["padTitle"], "last": f0["roundList"][-1] if f0["roundList"] else None})
                pg.wait_for_timeout(1350)
    pg.wait_for_timeout(300)
    tr_res = pg.evaluate("""() => {
      const o = document.getElementById('resultOverlay');
      return { vis: !o.hidden, thirdLbl: document.getElementById('resThirdLbl').textContent, third: document.getElementById('resThird').textContent,
        barVals: Array.from(document.querySelectorAll('#resBars .bar-val')).map(e => e.textContent),
        sub: document.getElementById('resSub').textContent, avg: document.getElementById('resAvg').textContent,
        best: document.getElementById('resBest').textContent };
    }""")
    check(tr_res["vis"] and "신호등 3색" in tr_res["sub"], "신호등 3색 끝까지 플레이 → 결과 화면", tr_res["sub"])
    check(tr_res["thirdLbl"] == "함정 신호 성공" and tr_res["third"] == "1/2", "결과: 함정 신호 성공 1/2 (성공 1 · 실패 1)", tr_res)
    check(tr_res["barVals"].count("✓") == 1 and tr_res["barVals"].count("✗") == 1, "막대 그래프에 함정 성공 ✓ · 실패 ✗ 표시 (%s)" % tr_res["barVals"], tr_res["barVals"])
    shot(pg, "reaction_traffic_result_mobile.png")
    pg.click("#btnHome")
    pg.wait_for_timeout(300)

    print("== 12) 탭 전환(visibilitychange) 시 진행 회차 안전 취소 ==")
    pg.click('.mode-btn[data-mode="basic"]')
    pg.wait_for_timeout(300)
    tap_pad(pg)
    pg.wait_for_timeout(150)
    check(info(pg)["state"] == "wait", "대기 화면 진입")
    pg.evaluate("""() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); }""")
    pg.wait_for_timeout(180)
    vv = info(pg)
    check(vv["state"] == "ready" and "취소" in vv["feedback"] and len(vv["roundList"]) == 0,
          "탭을 벗어나면 진행 회차 취소 → 'ready' · 안내 문구", {"state": vv["state"], "fb": vv["feedback"]})
    pg.evaluate("""() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); }""")
    pg.wait_for_timeout(1600)
    vv2 = info(pg)
    check(vv2["state"] == "ready" and len(vv2["roundList"]) == 0, "취소된 회차가 뒤늦게 발동하지 않음 (타이머 정리)", vv2["state"])
    pg.click("#btnQuit")
    pg.wait_for_timeout(250)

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
      const b = getComputedStyle(document.body), a = getComputedStyle(document.querySelector('.app'));
      const h1 = getComputedStyle(document.querySelector('.home-head h1'));
      return { bodyBg: b.backgroundColor, h1: h1.color, appBgImage: a.backgroundImage.slice(0, 90), appBg: a.backgroundColor };
    }""")
    check(dk["bodyBg"] == "rgb(219, 228, 243)" and dk["h1"] == "rgb(31, 48, 80)", "다크 모드에서도 라이트 색 고정 (body %s · h1 %s)" % (dk["bodyBg"], dk["h1"]), dk)
    pg.click('.mode-btn[data-mode="basic"]')
    pg.wait_for_timeout(400)
    pad_bg = pg.evaluate("getComputedStyle(document.getElementById('pad')).backgroundImage")
    check("255, 255, 255" in pad_bg or "234, 241, 252" in pad_bg, "다크 모드에서도 측정 판이 밝은 색 (뒤집힘 없음)", pad_bg[:100])
    shot(pg, "reaction_dark_mobile.png")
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
    pg.click('.mode-btn[data-mode="basic"]')
    pg.wait_for_timeout(450)
    shot(pg, "reaction_desktop.png")
    layout_ok(pg, "데스크톱 플레이 1280×800")
    check(len(bagk["errors"]) == 0, "데스크톱 세션 에러 0", bagk["errors"][:5])
    ctx.close()

    b.close()

n_pass = sum(1 for r in report["checks"] if r["ok"])
n_fail = len(report["checks"]) - n_pass
report["pass"] = n_pass
report["fail"] = n_fail
report["fails"] = fails
with open(os.path.join(OUT, TAG + "reaction_qa_report.json"), "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
print("\n== 반응속도 테스트 QA: %d PASS / %d FAIL (총 %d) ==" % (n_pass, n_fail, len(report["checks"])))
for x in fails:
    print("  FAIL:", x)
sys.exit(0 if n_fail == 0 else 1)
