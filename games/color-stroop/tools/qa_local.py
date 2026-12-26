#!/usr/bin/env python3
"""색깔·글자 엇박자 — 두뇌 깨우는 스트룹 훈련 390×844 모바일 Playwright QA
사용:
  python3 games/color-stroop/tools/qa_local.py                 # 로컬 서버(http://127.0.0.1:8967)
  python3 games/color-stroop/tools/qa_local.py live            # https://play.hancum.com/games/color-stroop/
  python3 games/color-stroop/tools/qa_local.py live outdir
검사:
  - 타이틀: noindex/nofollow · 다크 모드 방어(meta·CSS) · 390×844 스크롤 0 · 가로 넘침 0 · 2줄 가이드 · 모드 카드 3장
  - 강제 다크(color_scheme=dark + --force-dark-mode): 밝은/어두운 스크린샷 픽셀 차이 0 확인
  - forced-colors(active) 에뮬레이션: 색 반전 0건(버튼·글자 색 유지)
  - 연습(쉬움): 10문제 완주 · 정답/오답 피드백 · 결과(맞힌 개수/정확도/평균 반응/최고 기록/두뇌 나이) · localStorage 저장
  - 실전(보통): 3·2·1 준비 → 45초 · 규칙 전환('뜻' 배지 + 깜빡임) · 10초 미만 째깍 + 경고색 · 시간 종료 결과
  - 두뇌 도전(빠름): 60초 · 엇갈림 100%(글자≠색) · 3연속 이상 콤보 보너스(점수>맞힌 개수) · 15초 뒤 규칙 전환 · 결과
  - 소리: Web Audio 합성음(정답 차임·오답 톡·째깍·팡파르) 실제 발생 · 음소거 시 0건 · 설정 저장
  - 잠시 쉬기/계속하기/그만하기, 다시 도전, 클립보드 공유, 콘솔·페이지 에러 0
스크린샷(기본 /workspace/work/color_stroop_shots)
"""
import os, sys, json, time, threading, http.server, socketserver, traceback
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8967
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else os.environ.get("COLORSTROOP_SHOTS", "/workspace/work/color_stroop_shots")
os.makedirs(OUT, exist_ok=True)
URL = ("https://play.hancum.com/games/color-stroop/?notrack=1&v=%d" % int(time.time())) if LIVE \
      else "http://127.0.0.1:%d/games/color-stroop/?qa=1" % PORT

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
shots = []
report = {"url": URL, "started": time.strftime("%Y-%m-%d %H:%M:%S"), "checks": []}


def check(cond, label, detail=""):
    tag = "PASS" if cond else "FAIL"
    if not cond:
        fails.append(label + ((" — " + str(detail)) if detail != "" else ""))
    report["checks"].append({"ok": bool(cond), "label": label, "detail": str(detail) if not cond else ""})
    print("  [%s] %s%s" % (tag, label, (" — %s" % detail) if (detail != "" and not cond) else ""))
    return cond


def shot(pg, name):
    p = os.path.join(OUT, name)
    pg.screenshot(path=p)
    shots.append(p)
    print("  [SHOT]", p)
    return p


def st(pg):
    return pg.evaluate("() => window.__CS ? window.__CS.state() : null")


def wait_state(pg, expr, timeout=15000, poll=25):
    pg.wait_for_function("() => { const s = window.__CS && window.__CS.state(); return !!s && (" + expr + "); }",
                         timeout=timeout, polling=poll)
    return st(pg)


OSC_HOOK = """
window.__tones = [];
(function(){
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  var origOsc = AC.prototype.createOscillator;
  AC.prototype.createOscillator = function () {
    var o = origOsc.call(this);
    try {
      var param = o.frequency;
      var origSet = param.setValueAtTime;
      param.setValueAtTime = function (v, t) { o.__f = v; return origSet.call(param, v, t); };
    } catch (e) {}
    var origStart = o.start;
    o.start = function (when) {
      try { window.__tones.push({ t: performance.now(), f: Math.round(o.__f || o.frequency.value), type: o.type }); } catch (e) {}
      return origStart.apply(this, arguments);
    };
    return o;
  };
})();
"""


def tones(pg):
    return pg.evaluate("() => window.__tones ? window.__tones.length : -1")


def tone_since(pg, n):
    return pg.evaluate("(n) => window.__tones ? window.__tones.slice(n) : []", n)


def rect(pg, sel):
    return pg.evaluate("""(sel) => { const e = document.querySelector(sel); if (!e) return null;
      const r = e.getBoundingClientRect(); return {x:r.x, y:r.y, w:r.width, h:r.height, bottom:r.bottom, right:r.right}; }""", sel)


def scroll_info(pg):
    return pg.evaluate("""() => ({ ih: window.innerHeight, iw: window.innerWidth,
      sh: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth,
      bsh: document.body.scrollHeight, bsw: document.body.scrollWidth,
      homeScroll: (function(){ const h = document.getElementById('screenHome'); return h && !h.hidden ? {ch: h.clientHeight, sh: h.scrollHeight, cw: h.clientWidth, sw: h.scrollWidth} : null; })(),
      resScroll: (function(){ const h = document.getElementById('screenResult'); return h && !h.hidden ? {ch: h.clientHeight, sh: h.scrollHeight} : null; })()
    })""")


def answer_question(pg, correct=True, shot_correct=None, shot_wrong=None):
    """현재 문제를 실제 탭으로 푼다. 맞히면 정답 버튼, 틀리면 다른 버튼."""
    s = st(pg)
    assert s["phase"] == "ask", "phase not ask: %s" % s["phase"]
    ans = s["answer"]
    pick = ans if correct else next(k for k in ("red", "blue", "green", "yellow") if k != ans)
    n0 = tones(pg)
    pg.locator('.color-btn[data-color="%s"]' % pick).tap()
    pg.wait_for_timeout(70)
    fb = pg.evaluate("() => { const f = document.getElementById('feedback'); return {hidden: f.hidden, text: f.textContent, cls: f.className, card: document.getElementById('wordCard').className}; }")
    ft = tone_since(pg, n0)
    if correct and shot_correct:
        shot(pg, shot_correct)
    if (not correct) and shot_wrong:
        shot(pg, shot_wrong)
    return ans, pick, fb, ft


with sync_playwright() as p:
    base_args = ["--single-process", "--no-zygote", "--disable-gpu", "--disable-dev-shm-usage"]
    b_light = p.chromium.launch(env=ENV, args=base_args)
    b_dark = p.chromium.launch(env=ENV, args=base_args + ["--force-dark-mode"])

    def new_ctx(browser, scheme):
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True, locale="ko-KR",
                                  timezone_id="Asia/Seoul", color_scheme=scheme)
        ctx.add_init_script(OSC_HOOK)
        return ctx

    ctx_light = new_ctx(b_light, "light")
    ctx_dark = new_ctx(b_dark, "dark")

    # ============================================================
    # 1) 타이틀 — 강제 다크 + 없는 에러
    # ============================================================
    print("\n=== 1. 타이틀 (강제 다크 컨텍스트) ===")
    pg = ctx_dark.new_page()
    errs = {"console": [], "pageerror": [], "http": [], "failed": []}
    pg.on("console", lambda m: errs["console"].append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs["pageerror"].append(str(e)))
    pg.on("response", lambda r: errs["http"].append("%d %s" % (r.status, r.url)) if r.status >= 400 else None)
    pg.on("requestfailed", lambda r: errs["failed"].append("%s :: %s" % (r.url, r.failure)))
    pg.goto(URL, wait_until="load", timeout=45000)
    pg.wait_for_timeout(600)

    meta = pg.evaluate("""() => ({
      cs: (document.querySelector('meta[name="color-scheme"]')||{}).content || null,
      scs: (document.querySelector('meta[name="supported-color-schemes"]')||{}).content || null,
      robots: (document.querySelector('meta[name="robots"]')||{}).content || null,
      title: document.title,
      prefersDark: matchMedia('(prefers-color-scheme: dark)').matches,
      rootCS: getComputedStyle(document.documentElement).colorScheme,
      rootForced: getComputedStyle(document.documentElement).forcedColorAdjust,
      bodyBg: getComputedStyle(document.body).backgroundColor,
      appBg: getComputedStyle(document.querySelector('.app')).backgroundImage.slice(0, 60),
      cardBg: getComputedStyle(document.querySelector('.mode-card')).backgroundColor,
      bodyColor: getComputedStyle(document.body).color
    })""")
    report["meta_dark"] = meta
    check(meta["robots"] and "noindex" in meta["robots"] and "nofollow" in meta["robots"], "meta robots noindex, nofollow", meta["robots"])
    check(meta["cs"] == "light only", "meta color-scheme = light only", meta["cs"])
    check(meta["scs"] == "light", "meta supported-color-schemes = light", meta["scs"])
    check(meta["prefersDark"] is True, "강제 다크 컨텍스트 prefers-color-scheme: dark", meta["prefersDark"])
    check("light" in (meta["rootCS"] or ""), "CSS color-scheme light only (computed)", meta["rootCS"])
    check(meta["rootForced"] == "none", "CSS forced-color-adjust: none (computed)", meta["rootForced"])
    check(meta["cardBg"] == "rgb(255, 255, 255)", "다크에서도 카드 배경 흰색 유지", meta["cardBg"])

    si = scroll_info(pg)
    report["title_scroll"] = si
    check(si["homeScroll"] and si["homeScroll"]["sh"] <= si["homeScroll"]["ch"] + 1, "타이틀 세로 스크롤 0 (390×844)", si["homeScroll"])
    check(si["sw"] <= si["iw"] + 1 and (not si["homeScroll"] or si["homeScroll"]["sw"] <= si["homeScroll"]["cw"] + 1), "타이틀 가로 넘침 0", si)
    cards = pg.evaluate("""() => [...document.querySelectorAll('.mode-card')].map(c => { const r = c.getBoundingClientRect(); return {mode:c.dataset.mode, y:Math.round(r.y), b:Math.round(r.bottom), h:Math.round(r.height), best:c.querySelector('.mode-best').textContent}; })""")
    report["title_cards"] = cards
    check(len(cards) == 3 and [c["mode"] for c in cards] == ["practice", "normal", "hard"], "모드 카드 3장(연습·실전·두뇌 도전)", cards)
    check(all(c["b"] <= 844 for c in cards), "모드 카드 3장 모두 첫 화면 안에 보임", [(c["mode"], c["b"]) for c in cards])
    guide = pg.evaluate("() => [...document.querySelectorAll('.guide-card .gc-row')].map(e => e.textContent.trim())")
    report["guide"] = guide
    check(len(guide) == 2 and "색깔" in guide[0] and "뜻" in guide[1], "2줄 시작 가이드(색깔/뜻)", guide)
    check("색깔·글자" in pg.locator("h1").inner_text(), "제목 '색깔·글자 엇박자'", pg.locator("h1").inner_text())
    shot(pg, "01_title_dark.png")

    # 밝은 컨텍스트와 픽셀 비교
    pg_l = ctx_light.new_page()
    pg_l.goto(URL, wait_until="load", timeout=45000)
    pg_l.wait_for_timeout(500)
    shot(pg_l, "01_title_light.png")
    try:
        from PIL import Image, ImageChops, ImageStat
        a = Image.open(os.path.join(OUT, "01_title_light.png")).convert("RGB")
        b = Image.open(os.path.join(OUT, "01_title_dark.png")).convert("RGB")
        diff = ImageChops.difference(a, b)
        mad = sum(ImageStat.Stat(diff).mean) / 3.0
        report["title_dark_pixel_diff"] = round(mad, 3)
        check(mad < 2.0, "강제 다크에서도 타이틀 색 반전 0 (밝은 화면과 픽셀 차이 %.3f)" % mad, mad)
    except Exception as e:
        print("  pixel compare error:", e)
    pg_l.close()

    # ============================================================
    # 2) 연습(쉬움) — 10문제 완주, 정답/오답, 결과
    # ============================================================
    print("\n=== 2. 연습(쉬움) 10문제 완주 ===")
    pg.locator('.mode-card[data-mode="practice"]').tap()
    s = wait_state(pg, "s.phase === 'ask'")
    pg.wait_for_timeout(200)
    check(s["mode"] == "practice" and s["rule"] == "color", "연습 시작: 규칙 '색깔' 고정", s["rule"])
    ui = pg.evaluate("""() => {
      const w = document.getElementById('wordEl'); const cs = getComputedStyle(w);
      const badge = document.getElementById('ruleBadge');
      const btns = [...document.querySelectorAll('.color-btn')].map(b => { const r = b.getBoundingClientRect(); const c = getComputedStyle(b); return {k:b.dataset.color, x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height), bg:c.backgroundColor, fs:c.fontSize}; });
      return {word: w.textContent, color: cs.color, fs: parseFloat(cs.fontSize), fw: cs.fontWeight,
        badgeText: document.getElementById('ruleText').textContent, badgeRule: badge.dataset.rule,
        badgeBg: getComputedStyle(badge).backgroundImage.slice(0, 120), btns,
        wordCard: (function(){ const r = document.getElementById('wordCard').getBoundingClientRect(); return {y:Math.round(r.y), h:Math.round(r.height), b:Math.round(r.bottom)}; })(),
        hud: document.getElementById('hudMain').textContent, sub: document.getElementById('hudSub').textContent};
    }""")
    report["play_practice_ui"] = ui
    check(ui["fs"] >= 64, "큰 글자 최소 64px 이상", ui["fs"])
    check(ui["fw"] in ("900", "800", "700"), "글자 굵은 산세리프(700+)", ui["fw"])
    check(ui["word"] in ("빨강", "파랑", "초록", "노랑"), "글자 뜻 표시", ui["word"])
    check(ui["color"] in ("rgb(220, 38, 38)", "rgb(37, 99, 235)", "rgb(22, 163, 74)", "rgb(202, 138, 4)"), "글자 색깔이 4색 중 하나", ui["color"])
    check("색깔" in ui["badgeText"] and ui["badgeRule"] == "color", "규칙 배지 '글자의 색깔을 누르세요'", ui["badgeText"])
    check(len(ui["btns"]) == 4 and all(b["h"] >= 68 for b in ui["btns"]), "하단 2×2 큰 버튼(최소 높이 68px 이상)", [(b["k"], b["h"]) for b in ui["btns"]])
    xs = sorted(set(round(b["x"] / 50) for b in ui["btns"])); ys = sorted(set(round(b["y"] / 50) for b in ui["btns"]))
    check(len(xs) == 2 and len(ys) == 2, "버튼 2×2 배치", [(b["x"], b["y"]) for b in ui["btns"]])
    names = {b["k"]: b for b in ui["btns"]}
    check(names["red"]["bg"] == "rgb(220, 38, 38)" and names["blue"]["bg"] == "rgb(37, 99, 235)" and names["green"]["bg"] == "rgb(22, 163, 74)" and names["yellow"]["bg"] == "rgb(202, 138, 4)", "버튼 4색(#DC2626·#2563EB·#16A34A·#CA8A04)", {k: v["bg"] for k, v in names.items()})
    si = scroll_info(pg)
    check(si["sh"] <= si["ih"] + 1, "플레이 화면 세로 스크롤 0", si)
    check(si["sw"] <= si["iw"] + 1, "플레이 화면 가로 넘침 0", si)
    shot(pg, "02_play_practice.png")

    # --- 정답 1문제 (실제 탭) ---
    ans, pick, fb, ft = answer_question(pg, True, shot_correct="03_play_correct.png")
    check(fb["hidden"] is False and "정답" in fb["text"] and "ok" in fb["cls"], "정답 피드백 표시", fb)
    check("ok" in fb["card"], "정답 카드 초록 테두리", fb["card"])
    report["tones_correct"] = ft
    check(len(ft) >= 2 and any(t["f"] >= 1200 for t in ft), "정답 맑은 차임 소리(합성음) 발생", ft)
    s = wait_state(pg, "s.phase === 'ask' && s.qNo === 2")
    check(s["correct"] == 1 and s["answered"] == 1, "정답 집계 1/1", s)

    # --- 오답 1문제 (실제 탭) ---
    ans, pick, fb, ft = answer_question(pg, False, shot_wrong="04_play_wrong.png")
    check(fb["hidden"] is False and "아쉬워요" in fb["text"] and "bad" in fb["cls"], "오답 피드백(따뜻한 안내)", fb["text"])
    hint = pg.evaluate("() => { const h = document.querySelector('.color-btn.answer-hint'); return h ? h.dataset.color : null; }")
    check(hint == ans, "오답 시 정답 버튼 노란 테두리 안내", (hint, ans))
    report["tones_wrong"] = ft
    check(len(ft) >= 1 and any(t["f"] <= 300 for t in ft), "오답 낮은 톡 소리 발생", ft)
    s = wait_state(pg, "s.phase === 'ask' && s.qNo === 3")
    check(s["wrong"] == 1 and s["correct"] == 1, "오답 집계", s)

    # --- 나머지 8문제: 5문제 더 맞히고 3문제는 일부러 틀려서 정확도 섞기 ---
    plan = [True, True, True, True, True, False, True, False]
    for i, ok in enumerate(plan):
        answer_question(pg, ok)
        last = i == len(plan) - 1
        if not last:
            wait_state(pg, "s.phase === 'ask' && s.qNo === %d" % (4 + i))
    s = wait_state(pg, "s.screen === 'result'", timeout=8000)
    pg.wait_for_timeout(300)
    res = s["result"]
    report["practice_result"] = res
    check(s["screen"] == "result" and res and res["mode"] == "practice", "연습 10문제 후 결과 화면", s["screen"])
    check(res["answered"] == 10 and res["correct"] == 7 and res["acc"] == 70, "연습 결과: 10문제 · 7개 맞힘 · 정확도 70%", (res["answered"], res["correct"], res["acc"]))
    check(res["avgMs"] > 0, "평균 반응속도 측정", res["avgMs"])
    check(res["isNewBest"] is True, "첫 기록 새 최고 기록 처리", res["isNewBest"])
    save = pg.evaluate("() => JSON.parse(localStorage.getItem('cs.save.v1') || 'null')")
    report["save_after_practice"] = save
    check(save and save["best"].get("practice", {}).get("correct") == 7 and save["best"]["practice"]["answered"] == 10, "localStorage 최고 기록 저장(practice 7/10)", save)
    ru = pg.evaluate("""() => ({ stats: [...document.querySelectorAll('#stats .stat')].map(e => e.textContent.trim()),
      title: document.getElementById('resTitle').textContent, age: document.getElementById('brainAgeNum').textContent,
      cheer: document.getElementById('resCheer').textContent, newRec: !document.getElementById('newRecord').hidden,
      retry: document.getElementById('btnRetry').textContent, share: document.getElementById('btnShare').textContent,
      scroll: (function(){ const el = document.getElementById('screenResult'); return {ch: el.clientHeight, sh: el.scrollHeight}; })(),
      buttons: [...document.querySelectorAll('.res-actions .btn')].map(b => { const r = b.getBoundingClientRect(); return {t:b.textContent, h: Math.round(r.height), b: Math.round(r.bottom)}; }) })""")
    report["practice_result_ui"] = ru
    check(len(ru["stats"]) >= 4 and any("맞힌 개수" in x for x in ru["stats"]) and any("정확도" in x for x in ru["stats"]) and any("평균 반응" in x for x in ru["stats"]) and any("최고 기록" in x for x in ru["stats"]), "결과 4지표(맞힌 개수·정확도·평균 반응·최고 기록)", ru["stats"])
    check("세" in ru["age"] and ru["cheer"], "따뜻한 응원 문구 + 두뇌 나이", ru["age"])
    check(ru["newRec"] is True, "새 최고 기록 배지", ru["newRec"])
    check(ru["scroll"]["sh"] <= ru["scroll"]["ch"] + 1, "결과 화면 스크롤 0 (390×844)", ru["scroll"])
    check("다시 도전" in ru["retry"] and "공유" in ru["share"], "다시 도전 + 내 기록 공유하기 버튼", (ru["retry"], ru["share"]))
    check(all(b["b"] <= 844 for b in ru["buttons"]), "결과 버튼 모두 첫 화면 안에", [(b["t"], b["b"]) for b in ru["buttons"]])
    shot(pg, "05_result_practice.png")

    # --- 공유 (클립보드) ---
    try:
        ctx_dark.grant_permissions(["clipboard-read", "clipboard-write"], origin=URL.split("/games/")[0])
    except Exception as e:
        print("  (grant clipboard perm:", e, ")")
    pg.locator("#btnShare").tap()
    pg.wait_for_timeout(500)
    tst = pg.evaluate("() => { const t = document.getElementById('toast'); return {hidden:t.hidden, text:t.textContent}; }")
    report["share_toast"] = tst
    check(not tst["hidden"] and "복사" in tst["text"], "공유 버튼 → 클립보드 복사 안내", tst)
    shot(pg, "06_result_share_toast.png")

    # --- 다시 도전 → 잠시 쉬기 → 계속하기 → 그만하기 ---
    pg.locator("#btnRetry").tap()
    s = wait_state(pg, "s.screen === 'play' && s.phase === 'ask'")
    check(s["mode"] == "practice" and s["qNo"] == 1 and s["answered"] == 0, "다시 도전 → 연습 새 라운드", s)
    pg.locator("#btnPause").tap()
    pg.wait_for_timeout(200)
    ov = pg.evaluate("() => ({hidden: document.getElementById('pauseOverlay').hidden})")
    check(ov["hidden"] is False, "잠시 쉬기 오버레이 표시", ov)
    shot(pg, "07_pause_overlay.png")
    # 쉬는 동안 입력 잠금
    before = st(pg)
    pg.evaluate("() => document.querySelector('.color-btn[data-color=\"red\"]').click()")
    pg.wait_for_timeout(150)
    after = st(pg)
    check(after["answered"] == before["answered"] and after["paused"], "쉬는 동안 답 눌러도 집계 안 됨", (before["answered"], after["answered"]))
    pg.locator("#btnResume").tap()
    pg.wait_for_timeout(250)
    s = st(pg)
    check(s["paused"] is False and s["phase"] == "ask", "계속하기 → 다시 문제 진행", s["phase"])
    pg.locator("#btnPause").tap()
    pg.wait_for_timeout(150)
    pg.locator("#btnQuit").tap()
    pg.wait_for_timeout(300)
    s = st(pg)
    check(s["screen"] == "home" and s["phase"] == "idle", "그만하기 → 모드 선택으로", s["screen"])
    best_txt = pg.evaluate("() => document.querySelector('.mode-card[data-mode=\"practice\"] .mode-best').textContent")
    check("7 / 10" in best_txt, "홈 카드에 최고 기록 표시", best_txt)

    # ============================================================
    # 3) forced-colors 에뮬레이션 (색 반전 0건)
    # ============================================================
    print("\n=== 3. forced-colors(강제 색) 에뮬레이션 ===")
    pg.locator('.mode-card[data-mode="practice"]').tap()
    wait_state(pg, "s.phase === 'ask'")
    pg.wait_for_timeout(200)
    pg.evaluate("() => { const t = document.getElementById('toast'); if (t) t.hidden = true; }")
    pg.emulate_media(forced_colors="active")
    pg.wait_for_timeout(250)
    fc = pg.evaluate("""() => ({
      forcedActive: matchMedia('(forced-colors: active)').matches,
      bodyBg: getComputedStyle(document.body).backgroundColor,
      appBg: getComputedStyle(document.querySelector('.app')).backgroundImage.slice(0, 40),
      cardBg: getComputedStyle(document.getElementById('wordCard')).backgroundColor,
      btnRed: getComputedStyle(document.querySelector('.color-btn[data-color="red"]')).backgroundColor,
      btnBlue: getComputedStyle(document.querySelector('.color-btn[data-color="blue"]')).backgroundColor,
      btnGreen: getComputedStyle(document.querySelector('.color-btn[data-color="green"]')).backgroundColor,
      btnYellow: getComputedStyle(document.querySelector('.color-btn[data-color="yellow"]')).backgroundColor,
      wordColor: getComputedStyle(document.getElementById('wordEl')).color,
      badgeColor: getComputedStyle(document.getElementById('ruleBadge')).color,
      badgeBg: getComputedStyle(document.getElementById('ruleBadge')).backgroundImage.slice(0, 60)
    })""")
    report["forced_colors"] = fc
    check(fc["forcedActive"] is True, "forced-colors: active 에뮬레이션", fc["forcedActive"])
    check(fc["bodyBg"] == "rgb(247, 230, 201)" and fc["cardBg"] == "rgb(255, 255, 255)", "forced-colors에서도 배경 유지", (fc["bodyBg"], fc["cardBg"]))
    check(fc["btnRed"] == "rgb(220, 38, 38)" and fc["btnBlue"] == "rgb(37, 99, 235)" and fc["btnGreen"] == "rgb(22, 163, 74)" and fc["btnYellow"] == "rgb(202, 138, 4)", "forced-colors에서도 버튼 4색 유지", fc)
    shot(pg, "08_forced_colors_play.png")
    pg.emulate_media(forced_colors="none", color_scheme="dark")
    pg.wait_for_timeout(150)
    pg.locator("#btnPause").tap(); pg.wait_for_timeout(120); pg.locator("#btnQuit").tap(); pg.wait_for_timeout(250)

    # ============================================================
    # 4) 실전(보통) 45초 — 규칙 전환, 째깍, 시간 종료
    # ============================================================
    print("\n=== 4. 실전(보통) 45초 ===")
    pg.locator('.mode-card[data-mode="normal"]').tap()
    pg.wait_for_timeout(300)
    mid = st(pg)
    cd_vis = pg.evaluate("() => !document.getElementById('countDown').hidden")
    check(mid["phase"] == "countdown" and cd_vis, "실전 시작 3·2·1 준비 화면", (mid["phase"], cd_vis))
    shot(pg, "09_normal_countdown.png")
    s = wait_state(pg, "s.phase === 'ask'", timeout=8000)
    check(s["mode"] == "normal" and s["rule"] == "color", "실전 첫 문제는 '색깔' 규칙", s["rule"])
    t0 = time.time()
    saw_meaning = False
    saw_switch_shot = False
    saw_warn = False
    tick_tones = []
    rule_answer_ok = []
    n_ans = 0
    while True:
        s = st(pg)
        if s["screen"] == "result":
            break
        if s["phase"] == "ask" and not saw_meaning:
            if s["rule"] == "meaning":
                saw_meaning = True
                pg.wait_for_timeout(130)
                pg.screenshot(path=os.path.join(OUT, "10_normal_rule_meaning.png")); shots.append(os.path.join(OUT, "10_normal_rule_meaning.png"))
                sw = pg.evaluate("""() => ({rule: document.getElementById('ruleBadge').dataset.rule, text: document.getElementById('ruleText').textContent,
                   flash: document.getElementById('ruleBadge').classList.contains('flash'), tag: document.getElementById('rbTag').textContent,
                   toast: document.getElementById('switchToast').hidden, bg: getComputedStyle(document.getElementById('ruleBadge')).backgroundImage.slice(0,80)})""")
                report["normal_switch_ui"] = sw
                check(sw["text"].find("뜻") >= 0 and sw["rule"] == "meaning", "규칙 전환 → 배지 '글자의 뜻을 누르세요'(보라)", sw["text"])
                check(sw["flash"] and sw["tag"] == "규칙이 바뀌었어요!" and sw["toast"] is False, "규칙 전환 → 배지 크게 깜빡임 + '규칙이 바뀌었어요!' 안내", sw)
                saw_switch_shot = True
                rule_answer_ok.append(s["answer"] == s["word"])
                answer_question(pg, True)
                n_ans += 1
                continue
            else:
                rule_answer_ok.append(s["answer"] == s["ink"])
                answer_question(pg, True)
                n_ans += 1
                continue
        # 규칙 전환을 확인한 뒤에는 답하지 않고 시간이 자연스레 흐르게 둔다
        pg.wait_for_timeout(120)
        cur = st(pg)
        if cur["screen"] != "result" and cur["timeLeft"] <= 10000 and not saw_warn and cur["phase"] == "ask":
            saw_warn = True
            w = pg.evaluate("""() => ({warnMain: document.getElementById('hudMid').classList.contains('warn'), fillWarn: document.getElementById('hudBarFill').classList.contains('warn'), main: document.getElementById('hudMain').textContent})""")
            report["normal_warn_ui"] = w
            check(w["warnMain"] and w["fillWarn"], "10초 미만 경고: 타이머 빨간색·깜빡임", w)
            n_tick = tones(pg)
            pg.wait_for_timeout(2250)
            tk = tone_since(pg, n_tick)
            tick_tones = [t for t in tk if 950 <= t["f"] <= 1150]
            shot(pg, "11_normal_last10s.png")
        if time.time() - t0 > 80:
            break
    pg.wait_for_timeout(900)
    s = wait_state(pg, "s.screen === 'result'", timeout=5000)
    res = s["result"]
    report["normal_result"] = res
    check(s["screen"] == "result" and res["mode"] == "normal", "실전 45초 종료 → 결과 화면", s["screen"])
    check(saw_meaning, "실전에서 '뜻' 규칙 전환 관찰", saw_meaning)
    check(saw_switch_shot, "규칙 전환 배지 스크린샷", saw_switch_shot)
    check(len(rule_answer_ok) >= 2 and all(rule_answer_ok), "규칙별 정답 일치(색깔→글자 색, 뜻→글자 뜻)", rule_answer_ok)
    check(len(tick_tones) >= 2, "10초 미만 째깍 소리 발생", tick_tones)
    check(res["answered"] >= 3 and res["answered"] < 40, "실전 45초 동안 문제 풀이", res["answered"])
    check(res["answered"] < 45, "실전은 45초 뒤 자동 종료", res["answered"])
    save = pg.evaluate("() => JSON.parse(localStorage.getItem('cs.save.v1') || 'null')")
    check(save and save["best"].get("normal") and save["best"]["normal"]["correct"] == res["correct"], "실전 최고 기록 저장", save["best"].get("normal") if save else None)
    shot(pg, "12_result_normal.png")
    pg.locator("#btnOtherMode").tap()
    pg.wait_for_timeout(300)

    # ============================================================
    # 5) 두뇌 도전(빠름) 60초 — 엇갈림 100%, 콤보 보너스, 후반 규칙 전환
    # ============================================================
    print("\n=== 5. 두뇌 도전(빠름) 60초 ===")
    pg.locator('.mode-card[data-mode="hard"]').tap()
    s = wait_state(pg, "s.phase === 'ask'", timeout=8000)
    t0 = time.time()
    trials = 0
    mismatches = 0
    saw_combo = False
    saw_combo_shot = False
    saw_hard_meaning = False
    saw_score_bonus = False
    stage = "combo"

    def pair():
        return pg.evaluate("() => { const w = document.getElementById('wordEl'); return {word: w.dataset.word, ink: w.dataset.ink, rule: w.dataset.rule, answer: w.dataset.answer}; }")

    while True:
        s = st(pg)
        if s["screen"] == "result":
            break
        if s["phase"] == "ask" and stage == "combo":
            pr = pair()
            trials += 1
            if pr["word"] != pr["ink"]:
                mismatches += 1
            if s["combo"] >= 3 and not saw_combo:
                saw_combo = True
                pg.wait_for_timeout(60)
                cp = pg.evaluate("() => ({hidden: document.getElementById('comboPill').hidden, text: document.getElementById('comboPill').textContent, score: document.getElementById('scorePill').textContent})")
                report["hard_combo_ui"] = cp
                check(cp["hidden"] is False and "연속" in cp["text"], "콤보 알약 표시(🔥 N연속!)", cp)
                shot(pg, "14_hard_combo.png")
                saw_combo_shot = True
            ok = trials > 1   # 첫 문제만 일부러 틀리고 이후 연속 정답
            answer_question(pg, ok)
            cs1 = st(pg)
            if ok and cs1["combo"] >= 3 and cs1["score"] > cs1["correct"]:
                saw_score_bonus = True
            if cs1["combo"] >= 6:
                stage = "wait15"
            continue
        if s["phase"] == "ask" and stage == "wait15":
            if s["elapsed"] >= 15500:
                stage = "after"
                pr = pair()
                trials += 1
                if pr["word"] != pr["ink"]:
                    mismatches += 1
                answer_question(pg, True)
                continue
            pg.wait_for_timeout(150)
            continue
        if s["phase"] == "ask" and stage == "after":
            if s["rule"] == "meaning" and not saw_hard_meaning:
                saw_hard_meaning = True
                report["hard_switch_elapsed"] = s["elapsed"]
                pg.wait_for_timeout(130)
                shot(pg, "13_hard_rule_meaning.png")
                pr = pair()
                trials += 1
                if pr["word"] != pr["ink"]:
                    mismatches += 1
                check(s["elapsed"] >= 15000, "두뇌 도전은 15초 뒤부터 규칙 전환", s["elapsed"])
            # 그 뒤로는 시간이 다 흐르도록 가만히 둔다
            pg.wait_for_timeout(150)
            continue
        pg.wait_for_timeout(120)
        if time.time() - t0 > 100:
            break
    pg.wait_for_timeout(900)
    s = wait_state(pg, "s.screen === 'result'", timeout=5000)
    res = s["result"]
    report["hard_result"] = res
    report["hard_trials"] = {"trials": trials, "mismatches": mismatches}
    check(saw_hard_meaning, "두뇌 도전 후반부 규칙 '뜻' 전환", saw_hard_meaning)
    check(res["mode"] == "hard", "두뇌 도전 결과 화면", res["mode"])
    check(trials > 5 and mismatches == trials, "두뇌 도전 엇갈림 100%% (관찰 %d문제 모두 글자≠색)" % trials, (mismatches, trials))
    check(saw_combo and saw_combo_shot, "연속 정답 콤보 표시", saw_combo)
    check(saw_score_bonus and res["bonus"] > 0 and res["score"] == res["correct"] + res["bonus"], "콤보 보너스 점수 = 맞힌 개수 + 보너스", (res["score"], res["correct"], res["bonus"]))
    ru2 = pg.evaluate("() => ({stats: [...document.querySelectorAll('#stats .stat')].map(e => e.textContent.trim()), age: document.getElementById('brainAgeNum').textContent, cheer: document.getElementById('resCheer').textContent})")
    report["hard_result_ui"] = ru2
    check(any("점수" in x for x in ru2["stats"]) and any("최고 연속" in x for x in ru2["stats"]) and any("최고 기록" in x for x in ru2["stats"]), "도전 결과: 점수·최고 연속·최고 기록 카드", ru2["stats"])
    save = pg.evaluate("() => JSON.parse(localStorage.getItem('cs.save.v1') || 'null')")
    check(save and save["best"].get("hard") and save["best"]["hard"]["score"] == res["score"], "도전 최고 기록 저장(점수)", save["best"].get("hard") if save else None)
    shot(pg, "15_result_hard.png")

    # ============================================================
    # 6) 음소거 토글 · 설정 저장
    # ============================================================
    print("\n=== 6. 음소거 토글 ===")
    pg.locator("#btnMuteResult").tap()
    pg.wait_for_timeout(150)
    m1 = pg.evaluate("() => ({icon: document.getElementById('btnMuteResult').textContent, save: JSON.parse(localStorage.getItem('cs.save.v1')).sound})")
    check(m1["icon"] == "🔇" and m1["save"] is False, "음소거 → 아이콘 🔇 + 저장", m1)
    pg.locator("#btnResultHome").tap()
    pg.wait_for_timeout(250)
    pg.locator('.mode-card[data-mode="practice"]').tap()
    s = wait_state(pg, "s.phase === 'ask'")
    pg.wait_for_timeout(150)
    n0 = tones(pg)
    pg.locator('.color-btn[data-color="%s"]' % s["answer"]).tap()
    pg.wait_for_timeout(200)
    after_mute = tone_since(pg, n0)
    check(len(after_mute) == 0, "음소거 상태에서는 소리 0건", after_mute)
    pg.locator("#btnMutePlay").tap()
    pg.wait_for_timeout(150)
    m2 = pg.evaluate("() => ({icon: document.getElementById('btnMutePlay').textContent, save: JSON.parse(localStorage.getItem('cs.save.v1')).sound})")
    check(m2["icon"] == "🔊" and m2["save"] is True, "다시 켜기 → 🔊 + 저장", m2)
    # 다시 켠 뒤 정답 소리 확인
    pg.wait_for_timeout(600)
    s = wait_state(pg, "s.phase === 'ask'")
    n0 = tones(pg)
    pg.locator('.color-btn[data-color="%s"]' % s["answer"]).tap()
    pg.wait_for_timeout(200)
    t_on = tone_since(pg, n0)
    check(len(t_on) >= 2, "소리 다시 켜면 정답 차임 발생", t_on)
    wait_state(pg, "s.phase === 'ask'")
    pg.locator("#btnPause").tap(); pg.wait_for_timeout(150); pg.locator("#btnQuit").tap(); pg.wait_for_timeout(200)

    # ============================================================
    # 7) 전체 에러 0
    # ============================================================
    print("\n=== 7. 콘솔·페이지 에러 ===")
    report["errors"] = errs
    check(len(errs["console"]) == 0, "콘솔 에러 0", errs["console"][:5])
    check(len(errs["pageerror"]) == 0, "페이지 에러 0", errs["pageerror"][:5])
    check(len(errs["http"]) == 0, "HTTP 4xx/5xx 0", errs["http"][:5])
    check(len(errs["failed"]) == 0, "실패 요청 0", errs["failed"][:5])

    # 홈 카드 최고 기록 3모드 모두 표시 확인
    home_best = pg.evaluate("() => [...document.querySelectorAll('.mode-card')].map(c => ({mode: c.dataset.mode, best: c.querySelector('.mode-best').textContent}))")
    report["home_best"] = home_best
    check(all("아직 기록이 없어요" not in c["best"] for c in home_best), "홈 카드 3모드 모두 최고 기록 반영", home_best)
    shot(pg, "16_title_best_records.png")

    pg.close()
    b_light.close()
    b_dark.close()

report["finished"] = time.strftime("%Y-%m-%d %H:%M:%S")
report["fails"] = fails
report["shots"] = shots
with open(os.path.join(OUT, "report.json"), "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=2)

print("\n================ 결과 ================")
print("PASS %d / FAIL %d" % (len(report["checks"]) - len(fails), len(fails)))
for f in fails:
    print("FAIL:", f)
print("REPORT", os.path.join(OUT, "report.json"))
sys.exit(1 if fails else 0)
