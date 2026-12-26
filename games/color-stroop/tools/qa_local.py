#!/usr/bin/env python3
"""색깔·글자 엇박자 v2 — 390×844 모바일 Playwright QA
사용:
  python3 games/color-stroop/tools/qa_local.py                 # 로컬 서버(http://127.0.0.1:8973)
  python3 games/color-stroop/tools/qa_local.py live            # https://play.hancum.com/games/color-stroop/
  python3 games/color-stroop/tools/qa_local.py live outdir

검사(v2):
  - 타이틀: noindex/nofollow · 다크 모드 방어 · 390×844 스크롤 0 · 2줄 테마 가이드 · 모드 카드 3장(상향 규칙 문구)
  - 강제 다크(color_scheme=dark + --force-dark-mode): 밝은 화면과 픽셀 차이 0 · 연보라 '뜻' 테마도 유지
  - forced-colors(active): 색 반전 0건
  - 색: 노랑 버튼 #FFD400 + 글자 #1F1800, 노랑 글자 #FFE000 + 2.5px 짙은 외곽선(스크린샷 픽셀로 확인)
  - 규칙 테마: '색깔'=크림·남색 배지·남색 3px 테두리 / '뜻'=연보라 #F3EEFF·보라 배지·진보라 7px 테두리·'💬 뜻! — 글자를 읽으세요' 알약
    + 전환 순간 3D 플립·컬러 링 플래시·큰 도장 배지·2음 징글(뜻=523→784Hz, 색깔=784→587Hz)
  - 연습: 12문제 · 100% 엇갈림 · 규칙 C×9 → M → M → C(전환 2회) · 정답/오답 피드백 · 결과 · 저장(cs.save.v2)
  - 실전: 45초 · 문제당 3.5초 게이지 · 100% 엇갈림 · 첫 전환 3~4문제 내 · 이후 2~3문제마다 · 시간 초과 자동 오답(벌점 없음)
  - 두뇌 도전: 60초 · 문제당 2.5초 게이지 · 첫 전환 3문제 이내 · 이후 1~2문제마다 · 버튼 2×2 자리 섞임(전환 시·2문제마다)
    · 오답/시간 초과 -2초(빨간 플래시) · 콤보 보너스
  - 잠시 쉬기(타이머 정지)/계속하기/그만하기 · 음소거 · 공유 · 콘솔·페이지 에러 0
스크린샷(기본 /workspace/work/color_stroop_v2_shots)
"""
import os, sys, json, time, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8973
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else os.environ.get("COLORSTROOP_SHOTS", "/workspace/work/color_stroop_v2_shots")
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

HEXCOL = {
    "red": "rgb(239, 35, 60)", "blue": "rgb(29, 99, 255)",
    "green": "rgb(16, 185, 86)", "yellow": "rgb(255, 212, 0)"
}
INKCOL = {
    "red": "rgb(239, 35, 60)", "blue": "rgb(29, 99, 255)",
    "green": "rgb(16, 185, 86)", "yellow": "rgb(255, 224, 0)"
}


def check(cond, label, detail=""):
    tag = "PASS" if cond else "FAIL"
    if not cond:
        fails.append(label + ((" — " + str(detail)) if detail != "" else ""))
    report["checks"].append({"ok": bool(cond), "label": label, "detail": str(detail) if not cond else ""})
    print("  [%s] %s%s" % (tag, label, (" — " + str(detail)) if (detail != "" and not cond) else ""))
    return cond


def shot(pg, name, full=False):
    p = os.path.join(OUT, name)
    pg.screenshot(path=p, full_page=full)
    if p not in shots:
        shots.append(p)
    print("  [SHOT]", p)
    return p


def st(pg):
    return pg.evaluate("() => window.__CS ? window.__CS.state() : null")


def wait_state(pg, expr, timeout=15000, poll=15):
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


def has_freq(ts, f, tol=0.04):
    return any(abs(t["f"] - f) <= f * tol for t in ts)


def scroll_info(pg):
    return pg.evaluate("""() => ({ ih: window.innerHeight, iw: window.innerWidth,
      sh: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth,
      homeScroll: (function(){ const h = document.getElementById('screenHome'); return h && !h.hidden ? {ch: h.clientHeight, sh: h.scrollHeight, cw: h.clientWidth, sw: h.scrollWidth} : null; })(),
      resScroll: (function(){ const h = document.getElementById('screenResult'); return h && !h.hidden ? {ch: h.clientHeight, sh: h.scrollHeight} : null; })()
    })""")


def dom_visual(pg):
    return pg.evaluate("""() => {
      const app = document.getElementById('app'), card = document.getElementById('wordCard'), badge = document.getElementById('ruleBadge');
      const cs = getComputedStyle(app), cc = getComputedStyle(card), cb = getComputedStyle(badge);
      const stamp = document.getElementById('ruleStamp'), mark = document.getElementById('meaningMark');
      return {
        appRule: app.dataset.rule, bodyRule: document.body.dataset.rule,
        appBg: cs.backgroundImage.slice(0, 130),
        bodyBg: getComputedStyle(document.body).backgroundColor,
        cardBg: cc.backgroundColor, cardBorder: cc.borderTopColor, cardBorderW: cc.borderTopWidth,
        cardCls: card.className, cardAnim: cc.animationName, cardTransform: cc.transform.slice(0, 40),
        ringCls: document.getElementById('ringFlash').className,
        stampHidden: stamp.hidden, stampText: stamp.textContent, stampCls: stamp.className,
        markHidden: mark.hidden, markText: mark.textContent,
        badgeRule: badge.dataset.rule, badgeBg: cb.backgroundImage.slice(0, 130),
        badgeWord: document.getElementById('rbWord').textContent,
        badgeSub: document.getElementById('rbSub').textContent,
        tag: document.getElementById('rbTag').textContent, badgeFlash: badge.classList.contains('flash')
      };
    }""")


def word_ui(pg):
    return pg.evaluate("""() => {
      const w = document.getElementById('wordEl'); const c = getComputedStyle(w);
      const badge = document.getElementById('ruleBadge');
      const btns = [...document.querySelectorAll('.color-btn')].map(b => { const r = b.getBoundingClientRect(); const cs = getComputedStyle(b);
        return {k:b.dataset.color, x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height), bg:cs.backgroundColor, color:cs.color}; });
      const wr = w.getBoundingClientRect();
      return {word: w.textContent, dataWord: w.dataset.word, dataInk: w.dataset.ink, dataRule: w.dataset.rule, dataAnswer: w.dataset.answer,
        color: c.color, fs: parseFloat(c.fontSize), fw: c.fontWeight,
        strokeW: c.webkitTextStrokeWidth, strokeC: c.webkitTextStrokeColor, shadow: c.textShadow,
        wordBox: {x:wr.x, y:wr.y, w:wr.width, h:wr.height},
        badgeRule: badge.dataset.rule, badgeWord: document.getElementById('rbWord').textContent, badgeSub: document.getElementById('rbSub').textContent,
        btns, qTimerHidden: document.getElementById('qTimer').hidden,
        qFill: document.getElementById('qTimerFill').style.transform, qLevel: document.getElementById('qTimer').dataset.level,
        hud: document.getElementById('hudMain').textContent, sub: document.getElementById('hudSub').textContent};
    }""")


def pad_order(pg):
    return pg.evaluate("() => [...document.querySelectorAll('#pad .color-btn')].map(b => b.dataset.color)")


def tap_color(pg, key):
    pg.locator('.color-btn[data-color="%s"]' % key).tap()


def stop_round_to_home(pg):
    """진행 중인 라운드를 잠시 쉬기 → 그만하기로 닫는다."""
    try:
        s = st(pg)
        if not s or s["screen"] != "play":
            return
        t0 = time.time()
        while time.time() - t0 < 3.0:
            s = st(pg)
            if s["screen"] != "play":
                return
            if s["phase"] == "ask":
                break
            pg.wait_for_timeout(60)
        if s["phase"] == "ask":
            pg.locator("#btnPause").tap()
            pg.wait_for_timeout(120)
            pg.locator("#btnQuit").tap()
            pg.wait_for_timeout(250)
    except Exception as e:
        print("  (stop_round:", e, ")")


def from_pixel(path, css_x, css_y, scale=2):
    from PIL import Image
    im = Image.open(path).convert("RGB")
    return im.getpixel((int(css_x * scale), int(css_y * scale)))


def region_stats(path, box, scale=2):
    from PIL import Image
    im = Image.open(path).convert("RGB")
    x0, y0 = int(box["x"] * scale), int(box["y"] * scale)
    x1, y1 = int((box["x"] + box["w"]) * scale), int((box["y"] + box["h"]) * scale)
    im = im.crop((x0, y0, x1, y1))
    pix = list(im.getdata())
    yel = [(r, g, b) for (r, g, b) in pix if r > 235 and g > 175 and b < 95]
    dark = [(r, g, b) for (r, g, b) in pix if r < 150 and g < 125 and b < 75]
    cy = (sum(p[0] for p in yel), sum(p[1] for p in yel), sum(p[2] for p in yel)) if yel else (0, 0, 0)
    n = max(1, len(pix))
    return {"n": n, "yel": len(yel), "dark": len(dark),
            "yel_ratio": round(len(yel) / n, 4), "dark_ratio": round(len(dark) / n, 4),
            "yel_mean": tuple(round(v / max(1, len(yel))) for v in cy)}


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
    errs = {"console": [], "pageerror": [], "http": [], "failed": []}

    def watch(pg, tag):
        pg.on("console", lambda m: errs["console"].append(tag + ":" + m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs["pageerror"].append(tag + ":" + str(e)))
        pg.on("response", lambda r: errs["http"].append("%d %s" % (r.status, r.url)) if r.status >= 400 else None)
        pg.on("requestfailed", lambda r: errs["failed"].append("%s :: %s" % (r.url, r.failure)))

    # ============================================================
    # 1) 타이틀 (밝은/강제 다크)
    # ============================================================
    print("\n=== 1. 타이틀 — 밝은 화면 · 강제 다크 · 규칙 문구 ===")
    pg_d = ctx_dark.new_page(); watch(pg_d, "dark")
    pg_d.goto(URL, wait_until="load", timeout=45000)
    pg_d.wait_for_timeout(600)

    meta = pg_d.evaluate("""() => ({
      cs: (document.querySelector('meta[name="color-scheme"]')||{}).content || null,
      scs: (document.querySelector('meta[name="supported-color-schemes"]')||{}).content || null,
      robots: (document.querySelector('meta[name="robots"]')||{}).content || null,
      title: document.title,
      prefersDark: matchMedia('(prefers-color-scheme: dark)').matches,
      rootCS: getComputedStyle(document.documentElement).colorScheme,
      rootForced: getComputedStyle(document.documentElement).forcedColorAdjust,
      bodyBg: getComputedStyle(document.body).backgroundColor,
      appBg: getComputedStyle(document.querySelector('.app')).backgroundImage.slice(0, 90),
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
    check(meta["bodyBg"] == "rgb(247, 230, 201)", "다크에서도 body 크림 배경 유지", meta["bodyBg"])
    check("255, 250, 240" in meta["appBg"], "다크에서도 앱 크림 그라데이션 유지", meta["appBg"])
    shot(pg_d, "01_title_dark.png")

    si = scroll_info(pg_d)
    report["title_scroll"] = si
    check(si["homeScroll"] and si["homeScroll"]["sh"] <= si["homeScroll"]["ch"] + 1, "타이틀 세로 스크롤 0 (390×844)", si["homeScroll"])
    check(si["sw"] <= si["iw"] + 1 and si["homeScroll"]["sw"] <= si["homeScroll"]["cw"] + 1, "타이틀 가로 넘침 0", si)

    pg = ctx_light.new_page(); watch(pg, "light")
    pg.goto(URL, wait_until="load", timeout=45000)
    pg.wait_for_timeout(600)
    shot(pg, "01_title_light.png")
    try:
        from PIL import Image, ImageChops, ImageStat
        a = Image.open(os.path.join(OUT, "01_title_light.png")).convert("RGB")
        b = Image.open(os.path.join(OUT, "01_title_dark.png")).convert("RGB")
        mad = sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3.0
        report["title_dark_pixel_diff"] = round(mad, 3)
        check(mad < 2.0, "강제 다크에서도 타이틀 색 반전 0 (밝은 화면과 픽셀 차이 %.3f)" % mad, mad)
    except Exception as e:
        print("  pixel compare error:", e)

    cards = pg.evaluate("""() => [...document.querySelectorAll('.mode-card')].map(c => { const r = c.getBoundingClientRect(); return {
        mode:c.dataset.mode, y:Math.round(r.y), b:Math.round(r.bottom), h:Math.round(r.height),
        desc:c.querySelector('.mode-desc').textContent, tip:c.querySelector('.mode-tip').textContent,
        best:c.querySelector('.mode-best').textContent,
        descOverflow: c.querySelector('.mode-desc').scrollWidth > c.querySelector('.mode-desc').clientWidth + 1,
        tipOverflow: c.querySelector('.mode-tip').scrollWidth > c.querySelector('.mode-tip').clientWidth + 1 }; })""")
    report["title_cards"] = cards
    check(len(cards) == 3 and [c["mode"] for c in cards] == ["practice", "normal", "hard"], "모드 카드 3장(연습·실전·두뇌 도전)", [c["mode"] for c in cards])
    check(all(c["b"] <= 844 for c in cards), "모드 카드 3장 모두 첫 화면 안에 보임", [(c["mode"], c["b"]) for c in cards])
    check(not any(c["descOverflow"] or c["tipOverflow"] for c in cards), "모드 카드 문구 잘림 없음", [(c["mode"], c["descOverflow"], c["tipOverflow"]) for c in cards])
    c = {x["mode"]: x for x in cards}
    check("12문제" in c["practice"]["desc"] and "100%" in c["practice"]["desc"] and "엇갈림" in c["practice"]["desc"], "연습 카드: 12문제·100% 엇갈림", c["practice"]["desc"])
    check("뜻" in c["practice"]["tip"] and "전환" in c["practice"]["tip"], "연습 카드: 9~12번 뜻 규칙 전환 맛보기", c["practice"]["tip"])
    check("45초" in c["normal"]["desc"] and "3.5초" in c["normal"]["desc"] and "100%" in c["normal"]["desc"], "실전 카드: 45초·문제당 3.5초·100% 엇갈림", c["normal"]["desc"])
    check("2~3문제" in c["normal"]["tip"] and "전환" in c["normal"]["tip"], "실전 카드: 2~3문제마다 규칙 전환", c["normal"]["tip"])
    check("60초" in c["hard"]["desc"] and "2.5초" in c["hard"]["desc"] and "100%" in c["hard"]["desc"], "두뇌 도전 카드: 60초·문제당 2.5초·100% 엇갈림", c["hard"]["desc"])
    check("자리 섞임" in c["hard"]["tip"] and "-2초" in c["hard"]["tip"] and "1~2문제" in c["hard"]["tip"], "두뇌 도전 카드: 1~2문제마다 전환·버튼 자리 섞임·오답 -2초", c["hard"]["tip"])
    guide = pg.evaluate("() => [...document.querySelectorAll('.guide-card .gc-row')].map(e => e.textContent.replace(/\\s+/g,' ').trim())")
    report["guide"] = guide
    check(len(guide) == 2 and "색깔" in guide[0] and "크림" in guide[0] and "뜻" in guide[1] and "보라" in guide[1], "2줄 테마 가이드(크림=색깔 / 보라=뜻)", guide)
    check("색깔·글자" in pg.locator("h1").inner_text(), "제목 '색깔·글자 엇박자'", pg.locator("h1").inner_text())

    # ============================================================
    # 2) 연습(쉬움) 12문제 — 100% 엇갈림 · 규칙 C×9→M→M→C · 노랑/테마 캡처
    # ============================================================
    print("\n=== 2. 연습(쉬움) 12문제 — 100% 엇갈림 · 뜻 전환 2회 · 노랑 글자 ===")
    pg.locator('.mode-card[data-mode="practice"]').tap()
    s = wait_state(pg, "s.phase === 'ask'")
    pg.wait_for_timeout(150)
    ui = word_ui(pg)
    report["practice_q1_ui"] = ui
    check(s["mode"] == "practice" and s["rule"] == "color" and s["qNo"] == 1, "연습 시작: 1번 문제 · '색깔' 규칙", (s["rule"], s["qNo"]))
    check(ui["fs"] >= 64 and ui["fw"] in ("900", "800", "700"), "큰 글자 64px 이상 · 굵은 산세리프", (ui["fs"], ui["fw"]))
    check(ui["badgeRule"] == "color" and ui["badgeWord"] == "색깔!" and "색깔" in ui["badgeSub"], "상단 배지 '🎨 색깔! · 글자의 색깔을 누르세요'", (ui["badgeWord"], ui["badgeSub"]))
    check(ui["qTimerHidden"] is True, "연습은 문제별 제한시간 없음(게이지 숨김)", ui["qTimerHidden"])
    names = {b["k"]: b for b in ui["btns"]}
    check(all(names[k]["bg"] == HEXCOL[k] for k in HEXCOL), "버튼 4색 (#EF233C·#1D63FF·#10B956·#FFD400)", {k: v["bg"] for k, v in names.items()})
    check(names["yellow"]["color"] == "rgb(31, 24, 0)", "노랑 버튼 글자 #1F1800 (고대비)", names["yellow"]["color"])
    check(len(ui["btns"]) == 4 and all(b["h"] >= 68 for b in ui["btns"]), "하단 2×2 큰 버튼(높이 68px 이상)", [(b["k"], b["h"]) for b in ui["btns"]])
    xs = sorted(set(round(b["x"] / 50) for b in ui["btns"])); ys = sorted(set(round(b["y"] / 50) for b in ui["btns"]))
    check(len(xs) == 2 and len(ys) == 2, "버튼 2×2 배치", [(b["x"], b["y"]) for b in ui["btns"]])
    dv = dom_visual(pg)
    check(dv["appRule"] == "color" and "255, 250, 240" in dv["appBg"] and dv["cardBorder"] == "rgb(59, 79, 115)" and dv["cardBorderW"] == "3px",
          "'색깔' 테마: 크림 배경 + 남색 3px 카드 테두리", (dv["appBg"], dv["cardBorder"], dv["cardBorderW"]))
    check("43, 58, 78" in dv["badgeBg"], "'색깔' 배지: 짙은 남색", dv["badgeBg"])
    check(dv["markHidden"] is True and dv["stampHidden"] is True, "'색깔' 규칙엔 보라 워터마크/도장 없음", (dv["markHidden"], dv["stampHidden"]))
    si = scroll_info(pg)
    check(si["sh"] <= si["ih"] + 1 and si["sw"] <= si["iw"] + 1, "플레이 화면 스크롤 0 · 가로 넘침 0", si)
    p_color = shot(pg, "03_play_color_rule.png")

    mismatch = 0; total_q = 0; rules_seen = {}
    scheme = {1: "color", 2: "color", 3: "color", 4: "color", 5: "color", 6: "color", 7: "color", 8: "color", 9: "color",
              10: "meaning", 11: "meaning", 12: "color"}
    saw_yellow = False; yellow_ui = None; yellow_box = None; yellow_btn_box = None
    wrong_done = False; switch_checks = {"to_meaning": None, "to_color": None}
    handled = 0
    t_end = time.time() + 40
    while time.time() < t_end:
        s = st(pg)
        if s["screen"] == "result":
            break
        if s["phase"] != "ask" or s["qNo"] == handled:
            pg.wait_for_timeout(20)
            continue
        qn = s["qNo"]; handled = qn
        total_q += 1
        rules_seen[qn] = s["rule"]
        if s["word"] != s["ink"]:
            mismatch += 1
        # --- 노랑 글자 캡처 (색깔 규칙 + 잉크 노랑) ---
        if not saw_yellow and s["ink"] == "yellow" and s["rule"] == "color":
            pg.wait_for_timeout(140)
            yellow_ui = word_ui(pg)
            yellow_box = yellow_ui["wordBox"]
            yellow_btn_box = next(b for b in yellow_ui["btns"] if b["k"] == "yellow")
            shot(pg, "02_play_yellow_word.png")
            saw_yellow = True
        # --- q2 오답 피드백 ---
        if qn == 2 and not wrong_done:
            wrong_done = True
            pick = next(k for k in ("red", "blue", "green", "yellow") if k != s["answer"])
            tap_color(pg, pick)
            pg.wait_for_timeout(90)
            fb = pg.evaluate("""() => { const f = document.getElementById('feedback'); const h = document.querySelector('.color-btn.answer-hint');
               return {hidden:f.hidden, text:f.textContent, cls:f.className, card:document.getElementById('wordCard').className, hint: h ? h.dataset.color : null}; }""")
            report["practice_wrong_fb"] = fb
            check(fb["hidden"] is False and "아쉬워요" in fb["text"] and "bad" in fb["cls"], "연습 오답 피드백(따뜻한 안내)", fb)
            check(fb["hint"] == s["answer"], "오답 시 정답 버튼에 짙은 테두리 안내", (fb["hint"], s["answer"]))
            shot(pg, "04_play_wrong.png")
            continue
        # --- q10: 색깔→뜻 전환 순간 ---
        if qn == 10:
            pg.wait_for_timeout(150)
            dv_pop = dom_visual(pg)
            shot(pg, "10_switch_meaning_pop.png")
            report["switch_to_meaning_pop"] = dv_pop
            ts = tone_since(pg, tones(pg) - 14)
            report["switch_to_meaning_tones"] = ts
            check(dv_pop["appRule"] == "meaning" and "243, 238, 255" in dv_pop["appBg"], "전환 순간: 화면 전체 연보라(#F3EEFF) 테마로 전환", dv_pop["appBg"])
            check(dv_pop["cardBorder"] == "rgb(124, 58, 237)" and dv_pop["cardBorderW"] == "7px", "뜻 테마: 굵은 진보라 카드 테두리 7px (#7C3AED)", (dv_pop["cardBorder"], dv_pop["cardBorderW"]))
            check("flip" in dv_pop["cardCls"] and dv_pop["cardAnim"] == "cardFlipPurple" and dv_pop["cardTransform"].startswith("matrix3d"),
                  "전환 순간: 카드 3D 플립(rotateY) 애니메이션 작동", (dv_pop["cardCls"], dv_pop["cardAnim"], dv_pop["cardTransform"]))
            check("show" in dv_pop["ringCls"] and "meaning" in dv_pop["ringCls"], "전환 순간: 굵은 보라 컬러 링 플래시", dv_pop["ringCls"])
            check(dv_pop["stampHidden"] is False and dv_pop["stampText"] == "💬 뜻!", "전환 순간: 큰 도장 배지 '💬 뜻!'", (dv_pop["stampHidden"], dv_pop["stampText"]))
            check(dv_pop["badgeRule"] == "meaning" and dv_pop["badgeWord"] == "뜻!" and dv_pop["badgeFlash"] is True and dv_pop["tag"] == "규칙이 바뀌었어요!",
                  "상단 배지 '💬 뜻!' + 깜빡임 + '규칙이 바뀌었어요!'", (dv_pop["badgeWord"], dv_pop["tag"], dv_pop["badgeFlash"]))
            check("109, 40, 217" in dv_pop["badgeBg"], "뜻 배지: 보라(#6D28D9)", dv_pop["badgeBg"])
            check(has_freq(ts, 523.25) and has_freq(ts, 783.99), "전환 효과음: 올라가는 2음 징글(523→784Hz)", [t["f"] for t in ts][-4:])
            pg.wait_for_timeout(680)
            dv_set = dom_visual(pg)
            shot(pg, "11_meaning_rule_settled.png")
            report["meaning_settled"] = dv_set
            check(dv_set["stampHidden"] is True and dv_set["markHidden"] is False and dv_set["markText"] == "💬 뜻! — 글자를 읽으세요",
                  "뜻 규칙 고정: 카드 안 '💬 뜻! — 글자를 읽으세요' 보라 알약", (dv_set["stampHidden"], dv_set["markHidden"], dv_set["markText"]))
            check(dv_set["tag"] == "지금 규칙" and dv_set["badgeFlash"] is False, "전환 연출 후 배지 '지금 규칙'으로 복귀", (dv_set["tag"], dv_set["badgeFlash"]))
            check(dv_set["appRule"] == "meaning" and dv_set["cardBorder"] == "rgb(124, 58, 237)", "뜻 규칙 유지: 연보라 배경 + 보라 7px 테두리", (dv_set["appRule"], dv_set["cardBorder"]))
            switch_checks["to_meaning"] = True
            tap_color(pg, s["answer"])
            continue
        # --- q12: 뜻→색깔 전환 순간 ---
        if qn == 12:
            pg.wait_for_timeout(150)
            dv_pop2 = dom_visual(pg)
            shot(pg, "13_switch_color_pop.png")
            report["switch_to_color_pop"] = dv_pop2
            ts2 = tone_since(pg, tones(pg) - 14)
            report["switch_to_color_tones"] = ts2
            check(dv_pop2["appRule"] == "color" and "255, 250, 240" in dv_pop2["appBg"], "전환 순간(색깔): 크림 테마로 복귀", dv_pop2["appBg"])
            check(dv_pop2["cardBorder"] == "rgb(59, 79, 115)" and dv_pop2["cardBorderW"] == "3px", "색깔 테마: 얇은 남색 3px 테두리", (dv_pop2["cardBorder"], dv_pop2["cardBorderW"]))
            check(dv_pop2["stampHidden"] is False and dv_pop2["stampText"] == "🎨 색깔!", "전환 순간: 큰 도장 배지 '🎨 색깔!'", (dv_pop2["stampHidden"], dv_pop2["stampText"]))
            check("flip" in dv_pop2["cardCls"] and dv_pop2["cardAnim"] == "cardFlipNavy" and dv_pop2["cardTransform"].startswith("matrix3d"),
                  "전환 순간: 카드 3D 플립(반대 방향) 작동", (dv_pop2["cardAnim"], dv_pop2["cardTransform"]))
            check("show" in dv_pop2["ringCls"] and "color" in dv_pop2["ringCls"], "전환 순간: 남색 컬러 링 플래시", dv_pop2["ringCls"])
            check(dv_pop2["badgeRule"] == "color" and dv_pop2["badgeWord"] == "색깔!" and dv_pop2["badgeFlash"] is True, "상단 배지 '🎨 색깔!' 깜빡임", (dv_pop2["badgeWord"], dv_pop2["badgeFlash"]))
            check(has_freq(ts2, 783.99) and has_freq(ts2, 587.33), "전환 효과음: 내려가는 2음 징글(784→587Hz)로 구분", [t["f"] for t in ts2][-4:])
            pg.wait_for_timeout(680)
            dv_set2 = dom_visual(pg)
            shot(pg, "14_color_rule_settled.png")
            report["color_settled"] = dv_set2
            check(dv_set2["markHidden"] is True and dv_set2["stampHidden"] is True, "색깔 규칙 고정: 워터마크·도장 사라짐", (dv_set2["markHidden"], dv_set2["stampHidden"]))
            switch_checks["to_color"] = True
            tap_color(pg, s["answer"])
            continue
        tap_color(pg, s["answer"])

    s = wait_state(pg, "s.screen === 'result'", timeout=8000)
    pg.wait_for_timeout(350)
    res = s["result"]
    report["practice_result"] = res
    report["practice_rules_seen"] = rules_seen
    check(s["screen"] == "result" and res and res["mode"] == "practice", "연습 12문제 후 결과 화면", s["screen"])
    check(total_q == 12 and res["answered"] == 12, "연습은 정확히 12문제", (total_q, res["answered"]))
    check(mismatch == total_q == 12, "연습 100%% 엇갈림 (글자≠색 %d/%d)" % (mismatch, total_q), (mismatch, total_q))
    check(rules_seen == scheme, "연습 규칙 계획: 1~9 색깔 → 10~11 뜻 → 12 색깔 (뜻↔색깔 전환 2회)", rules_seen)
    check(all(v is True for v in switch_checks.values()) and res["switches"] == 2, "연습 규칙 전환 2회 관찰", (switch_checks, res["switches"]))
    check(saw_yellow and yellow_ui is not None, "연습에서 노란 글자 문제 포착", saw_yellow)
    if yellow_ui:
        check(yellow_ui["color"] == "rgb(255, 224, 0)" and yellow_ui["strokeW"] == "2.5px" and yellow_ui["strokeC"] == "rgb(107, 78, 0)",
              "노랑 글자: #FFE000 + 2.5px 짙은 갈색 외곽선", (yellow_ui["color"], yellow_ui["strokeW"], yellow_ui["strokeC"]))
        ws = region_stats(os.path.join(OUT, "02_play_yellow_word.png"), yellow_box)
        report["yellow_word_pixels"] = ws
        check(ws["yel_ratio"] > 0.05 and ws["dark_ratio"] > 0.004 and abs(ws["yel_mean"][0] - 255) <= 6 and ws["yel_mean"][1] >= 205 and ws["yel_mean"][2] <= 40,
              "스크린샷 픽셀: 노랑 글자가 쨍한 노랑(평균 RGB %s) + 어두운 외곽선" % (ws["yel_mean"],), ws)
        from PIL import Image
        yb = yellow_btn_box
        bp = from_pixel(os.path.join(OUT, "02_play_yellow_word.png"), yb["x"] + yb["w"] / 2, yb["y"] + yb["h"] * 0.28)
        report["yellow_btn_pixel"] = bp
        check(abs(bp[0] - 255) <= 6 and abs(bp[1] - 212) <= 8 and bp[2] <= 24, "스크린샷 픽셀: 노랑 버튼이 쨍한 노랑 #FFD400 (실측 %s)" % (bp,), bp)
        cpx = from_pixel(p_color, 4, 420)
        mpx = from_pixel(os.path.join(OUT, "11_meaning_rule_settled.png"), 4, 420)
        cpx2 = from_pixel(os.path.join(OUT, "14_color_rule_settled.png"), 4, 420)
        report["theme_pixels"] = {"color": cpx, "meaning": mpx, "color2": cpx2}
        check(cpx[0] > cpx[2] + 10 and mpx[2] > mpx[0] + 5 and abs(mpx[0] - 240) < 20 and abs(mpx[1] - 235) < 20,
              "스크린샷 픽셀: 색깔 테마=크림 %s vs 뜻 테마=연보라 %s (배경색이 통째로 다름)" % (cpx, mpx), (cpx, mpx))
    check(res["correct"] == 11 and res["wrong"] == 1 and res["acc"] == 92, "연습 결과: 12문제 · 11개 맞힘 · 정확도 92%", (res["correct"], res["wrong"], res["acc"]))
    check(res["isNewBest"] is True, "첫 기록 새 최고 기록 처리", res["isNewBest"])
    save = pg.evaluate("() => JSON.parse(localStorage.getItem('cs.save.v2') || 'null')")
    report["save_after_practice"] = save
    check(save and save["best"].get("practice", {}).get("correct") == 11 and save["best"]["practice"]["answered"] == 12, "localStorage(cs.save.v2) 최고 기록 저장(practice 11/12)", save)
    ru = pg.evaluate("""() => ({ stats: [...document.querySelectorAll('#stats .stat')].map(e => e.textContent.trim()),
      title: document.getElementById('resTitle').textContent, age: document.getElementById('brainAgeNum').textContent,
      mode: document.getElementById('resMode').textContent,
      cheer: document.getElementById('resCheer').textContent, newRec: !document.getElementById('newRecord').hidden,
      scroll: (function(){ const el = document.getElementById('screenResult'); return {ch: el.clientHeight, sh: el.scrollHeight}; })(),
      buttons: [...document.querySelectorAll('.res-actions .btn')].map(b => { const r = b.getBoundingClientRect(); return {t:b.textContent, b: Math.round(r.bottom)}; }) })""")
    report["practice_result_ui"] = ru
    check(len(ru["stats"]) >= 4 and any("맞힌 개수" in x for x in ru["stats"]) and any("정확도" in x for x in ru["stats"]) and any("평균 반응" in x for x in ru["stats"]) and any("최고 기록" in x for x in ru["stats"]), "결과 4지표(맞힌 개수·정확도·평균 반응·최고 기록)", ru["stats"])
    check("12문제" in ru["mode"] and "세" in ru["age"] and ru["cheer"] and ru["newRec"], "연습·12문제 배지 + 두뇌 나이 + 응원 문구 + 새 기록", (ru["mode"], ru["age"], ru["newRec"]))
    check(ru["scroll"]["sh"] <= ru["scroll"]["ch"] + 1, "결과 화면 스크롤 0 (390×844)", ru["scroll"])
    check(all(b["b"] <= 844 for b in ru["buttons"]), "결과 버튼 모두 첫 화면 안에", [(b["t"], b["b"]) for b in ru["buttons"]])
    shot(pg, "05_result_practice.png")

    # --- 공유(클립보드) ---
    try:
        ctx_light.grant_permissions(["clipboard-read", "clipboard-write"], origin=URL.split("/games/")[0])
    except Exception as e:
        print("  (grant clipboard perm:", e, ")")
    pg.locator("#btnShare").tap()
    pg.wait_for_timeout(500)
    tst = pg.evaluate("() => { const t = document.getElementById('toast'); return {hidden:t.hidden, text:t.textContent}; }")
    check(not tst["hidden"] and "복사" in tst["text"], "공유 버튼 → 클립보드 복사 안내", tst)
    shot(pg, "06_result_share_toast.png")

    # --- 다시 도전 → 잠시 쉬기 → 계속하기 → 그만하기 ---
    pg.locator("#btnRetry").tap()
    s = wait_state(pg, "s.screen === 'play' && s.phase === 'ask'")
    check(s["mode"] == "practice" and s["qNo"] == 1 and s["answered"] == 0, "다시 도전 → 연습 새 라운드", s)
    pg.locator("#btnPause").tap()
    pg.wait_for_timeout(150)
    check(pg.evaluate("() => !document.getElementById('pauseOverlay').hidden"), "잠시 쉬기 오버레이 표시")
    before = st(pg)
    pg.evaluate("() => document.querySelector('.color-btn[data-color=\"red\"]').click()")
    pg.wait_for_timeout(120)
    after = st(pg)
    check(after["answered"] == before["answered"] and after["paused"], "쉬는 동안 답 눌러도 집계 안 됨", (before["answered"], after["answered"]))
    pg.locator("#btnResume").tap()
    pg.wait_for_timeout(200)
    check(st(pg)["paused"] is False and st(pg)["phase"] == "ask", "계속하기 → 다시 문제 진행")
    pg.locator("#btnPause").tap(); pg.wait_for_timeout(120); pg.locator("#btnQuit").tap(); pg.wait_for_timeout(250)
    s = st(pg)
    check(s["screen"] == "home" and s["phase"] == "idle", "그만하기 → 모드 선택으로", s["screen"])
    best_txt = pg.evaluate("() => document.querySelector('.mode-card[data-mode=\"practice\"] .mode-best').textContent")
    check("11 / 12" in best_txt, "홈 카드에 최고 기록 표시(11 / 12)", best_txt)

    # ============================================================
    # 3) 강제 다크 · forced-colors (다크 컨텍스트)
    # ============================================================
    print("\n=== 3. 강제 다크 · forced-colors (다크 컨텍스트) ===")
    pg_d.locator('.mode-card[data-mode="practice"]').tap()
    wait_state(pg_d, "s.phase === 'ask'")
    pg_d.wait_for_timeout(150)
    dk = pg_d.evaluate("""() => { const c = getComputedStyle(document.getElementById('wordCard')); const a = getComputedStyle(document.getElementById('app')); const w = getComputedStyle(document.getElementById('wordEl'));
      return {appBg: a.backgroundImage.slice(0,80), cardBg: c.backgroundColor, border: c.borderTopColor, wordColor: w.color}; }""")
    report["dark_practice"] = dk
    check(dk["cardBg"] == "rgb(255, 255, 255)" and "255, 250, 240" in dk["appBg"], "강제 다크에서도 연습 화면 밝은 크림·흰 카드 유지", dk)
    # 다크에서도 뜻 테마(연보라)가 유지되는지: 9문제를 빠르게 넘겨 10번(뜻)으로
    h = 0
    while True:
        s = st(pg_d)
        if s["phase"] == "ask" and s["qNo"] != h:
            h = s["qNo"]
            if s["qNo"] == 10:
                pg_d.wait_for_timeout(150)
                dv_d = dom_visual(pg_d)
                report["dark_meaning"] = dv_d
                shot(pg_d, "15_dark_meaning.png")
                check(dv_d["appRule"] == "meaning" and "243, 238, 255" in dv_d["appBg"] and dv_d["cardBorder"] == "rgb(124, 58, 237)",
                      "강제 다크에서도 '뜻' 테마(연보라·보라 7px 테두리) 그대로 유지", (dv_d["appBg"], dv_d["cardBorder"]))
                break
            tap_color(pg_d, s["answer"])
        pg_d.wait_for_timeout(25)
    stop_round_to_home(pg_d)

    # forced-colors 에뮬레이션
    pg_d.locator('.mode-card[data-mode="practice"]').tap()
    wait_state(pg_d, "s.phase === 'ask'")
    pg_d.wait_for_timeout(150)
    pg_d.emulate_media(forced_colors="active")
    pg_d.wait_for_timeout(250)
    fc = pg_d.evaluate("""() => ({
      forcedActive: matchMedia('(forced-colors: active)').matches,
      bodyBg: getComputedStyle(document.body).backgroundColor,
      cardBg: getComputedStyle(document.getElementById('wordCard')).backgroundColor,
      cardBorder: getComputedStyle(document.getElementById('wordCard')).borderTopColor,
      btnRed: getComputedStyle(document.querySelector('.color-btn[data-color="red"]')).backgroundColor,
      btnBlue: getComputedStyle(document.querySelector('.color-btn[data-color="blue"]')).backgroundColor,
      btnGreen: getComputedStyle(document.querySelector('.color-btn[data-color="green"]')).backgroundColor,
      btnYellow: getComputedStyle(document.querySelector('.color-btn[data-color="yellow"]')).backgroundColor,
      wordColor: getComputedStyle(document.getElementById('wordEl')).color,
      badgeBg: getComputedStyle(document.getElementById('ruleBadge')).backgroundImage.slice(0, 60)
    })""")
    report["forced_colors"] = fc
    check(fc["forcedActive"] is True, "forced-colors: active 에뮬레이션", fc["forcedActive"])
    check(fc["bodyBg"] == "rgb(247, 230, 201)" and fc["cardBg"] == "rgb(255, 255, 255)" and fc["cardBorder"] == "rgb(59, 79, 115)", "forced-colors에서도 배경·카드·남색 테두리 유지", (fc["bodyBg"], fc["cardBg"], fc["cardBorder"]))
    check(fc["btnRed"] == HEXCOL["red"] and fc["btnBlue"] == HEXCOL["blue"] and fc["btnGreen"] == HEXCOL["green"] and fc["btnYellow"] == HEXCOL["yellow"], "forced-colors에서도 버튼 4색 유지", fc)
    shot(pg_d, "08_forced_colors_play.png")
    pg_d.emulate_media(forced_colors="none", color_scheme="dark")
    pg_d.wait_for_timeout(150)
    stop_round_to_home(pg_d)
    pg_d.close()

    # ============================================================
    # 4) 실전(보통) 45초
    # ============================================================
    print("\n=== 4. 실전(보통) 45초 — 문제당 3.5초 · 첫 전환 3~4문제 · 2~3문제마다 ===")
    pg.locator('.mode-card[data-mode="normal"]').tap()
    pg.wait_for_timeout(300)
    mid = st(pg)
    cd_vis = pg.evaluate("() => !document.getElementById('countDown').hidden")
    check(mid["phase"] == "countdown" and cd_vis, "실전 시작 3·2·1 준비 화면", (mid["phase"], cd_vis))
    shot(pg, "09_normal_countdown.png")
    s = wait_state(pg, "s.phase === 'ask'", timeout=8000)
    check(s["mode"] == "normal" and s["rule"] == "color" and s["qNo"] == 1, "실전 1번 문제는 '색깔' 규칙", (s["rule"], s["qNo"]))
    check(s["qLimitMs"] == 3500, "실전 문제별 제한시간 = 3500ms", s["qLimitMs"])
    nu = word_ui(pg)
    check(nu["qTimerHidden"] is False and nu["qFill"].startswith("scaleX("), "실전 문제별 제한시간 게이지 표시", (nu["qTimerHidden"], nu["qFill"]))
    f1 = pg.evaluate("() => document.getElementById('qTimerFill').style.transform")
    pg.wait_for_timeout(500)
    f2 = pg.evaluate("() => document.getElementById('qTimerFill').style.transform")
    q_left = st(pg)["qLeftMs"]
    report["normal_gauge"] = {"f1": f1, "f2": f2, "qLeftMs": q_left}
    check(f1 != f2 and q_left < 3200, "제한시간 게이지가 실제로 줄어든다 (%.2fs 뒤 transform %s → %s, 남은 %dms)" % (0.5, f1, f2, q_left), (f1, f2, q_left))

    normal = {"rules": {}, "switches": [], "mismatch": 0, "seen": 0}
    handled = 0
    did_timeout = False; did_wrong = False; pending_wrong = False
    t2_start = None; t2_timeout_left = None
    wrong_tap_at = None; wrong_tap_left = None; wrong_next_at = None; wrong_next_left = None
    switch_capture = None
    saw_warn = False; warn_ui = None; n_tick_mark = None
    tones_before_q = tones(pg)
    t_end = time.time() + 75
    while time.time() < t_end:
        s = st(pg)
        if s["screen"] == "result":
            break
        if s["phase"] == "ask" and s["qNo"] != handled:
            qn = s["qNo"]; handled = qn
            nu = word_ui(pg)
            normal["seen"] += 1
            normal["rules"][qn] = s["rule"]
            if s["word"] != s["ink"]:
                normal["mismatch"] += 1

            # (가) 규칙 전환 순간 캡처 — 첫 '뜻' 전환
            if s["rule"] == "meaning" and switch_capture is None:
                switch_capture = {"qNo": qn}
                pg.wait_for_timeout(140)
                dvp = dom_visual(pg)
                shot(pg, "20_normal_meaning_pop.png")
                ts = tone_since(pg, tones_before_q)
                switch_capture["dom"] = dvp; switch_capture["tones"] = [t["f"] for t in ts]
                pg.wait_for_timeout(650)
                dvs = dom_visual(pg)
                shot(pg, "21_normal_meaning_settled.png")
                switch_capture["settled"] = dvs
                check(dvp["appRule"] == "meaning" and "243, 238, 255" in dvp["appBg"] and dvp["cardBorderW"] == "7px" and dvp["stampText"] == "💬 뜻!" and dvp["stampHidden"] is False,
                      "실전 전환 순간: 연보라 테마 + 보라 7px + '💬 뜻!' 도장", (dvp["appBg"], dvp["cardBorderW"], dvp["stampText"]))
                check(has_freq(ts, 523.25) and has_freq(ts, 783.99), "실전 전환 2음 징글(523→784Hz)", switch_capture["tones"][-4:])
                check(dvs["markHidden"] is False and dvs["markText"] == "💬 뜻! — 글자를 읽으세요", "실전 뜻 규칙: '💬 뜻! — 글자를 읽으세요' 알약 고정", dvs["markText"])
                # 캡처 동안 게이지가 조금 흘렀으니 바로 답한다
                tones_before_q = tones(pg)
                tap_color(pg, s["answer"])
                continue

            # (나) q2 시간 초과 실험 — 일부러 안 누른다
            if qn == 2 and not did_timeout:
                did_timeout = True
                t2_start = time.time()
                t2_start_left = s["timeLeft"]
                # 시간 초과 순간까지 대기
                while True:
                    s2 = st(pg)
                    if s2["timeouts"] >= 1 or s2["screen"] == "result":
                        break
                    pg.wait_for_timeout(15)
                t2_timeout_left = st(pg)["timeLeft"]
                pg.wait_for_timeout(130)
                shot(pg, "22_normal_timeout.png")
                fb = pg.evaluate("""() => { const f = document.getElementById('feedback'); return {hidden:f.hidden, text:f.textContent, cls:f.className,
                    card: document.getElementById('wordCard').className, penaltyHidden: document.getElementById('timePenalty').hidden}; }""")
                report["normal_timeout_fb"] = fb
                check(fb["hidden"] is False and "시간 초과" in fb["text"] and "bad" in fb["cls"], "실전 시간 초과 → 자동 오답 피드백", fb)
                check(fb["penaltyHidden"] is True and st(pg)["penaltyTotal"] == 0, "실전은 오답 벌점 없음(2초 패널티 없음)", (fb["penaltyHidden"], st(pg)["penaltyTotal"]))
                tones_before_q = tones(pg)
                pending_wrong = True
                continue

            # (다) 제한시간 초과 다음 문제 — 오답 후 빠른 복귀(2초 패널티 없음) 실험
            if pending_wrong and not did_wrong:
                did_wrong = True
                pending_wrong = False
                s_now = st(pg)
                wrong_tap_at = time.time()
                wrong_tap_left = s_now["timeLeft"]
                tones_before_q = tones(pg)
                pick = next(k for k in ("red", "blue", "green", "yellow") if k != s_now["answer"])
                tap_color(pg, pick)
                # 다음 문제가 뜨는 순간까지
                while True:
                    s3 = st(pg)
                    if s3["screen"] == "result":
                        break
                    if s3["phase"] == "ask" and s3["qNo"] == qn + 1:
                        break
                    pg.wait_for_timeout(12)
                wrong_next_at = time.time()
                wrong_next_left = s3["timeLeft"]
                # 다음 문제는 새 루프에서 처리
                handled = qn
                continue

            # (라) 남은 시간 10초 이하 → 경고 UI + 째깍 소리
            if s["timeLeft"] <= 10000 and not saw_warn:
                saw_warn = True
                warn_ui = pg.evaluate("""() => ({warnMain: document.getElementById('hudMid').classList.contains('warn'), fillWarn: document.getElementById('hudBarFill').classList.contains('warn'), main: document.getElementById('hudMain').textContent})""")
                n_tick_mark = tones(pg)
                shot(pg, "23_normal_last10s.png")
                tones_before_q = tones(pg)
                continue

            tones_before_q = tones(pg)
            tap_color(pg, s["answer"])
            continue
        pg.wait_for_timeout(25)

    pg.wait_for_timeout(700)
    s = wait_state(pg, "s.screen === 'result'", timeout=6000)
    res = s["result"]
    report["normal_result"] = res
    log = s["switchLog"]
    report["normal_switch_log"] = log
    report["normal_rules"] = normal["rules"]
    check(s["screen"] == "result" and res["mode"] == "normal", "실전 45초 종료 → 결과 화면", s["screen"])
    check(len(log) >= 2, "실전 규칙 전환 2회 이상 관찰", log)
    check(log and log[0]["qNo"] in (3, 4), "실전 첫 규칙 전환이 3~4문제 안에 발생 (q%d)" % (log[0]["qNo"] if log else -1), log[:2])
    gaps = [log[i]["qNo"] - log[i - 1]["qNo"] for i in range(1, len(log))]
    report["normal_switch_gaps"] = gaps
    check(all(g in (2, 3) for g in gaps), "실전 규칙 전환 간격 2~3문제마다", gaps)
    check(normal["mismatch"] == normal["seen"] and normal["seen"] >= 6, "실전 100%% 엇갈림 (%d/%d 문제)" % (normal["mismatch"], normal["seen"]), (normal["mismatch"], normal["seen"]))
    check(did_timeout and res["timeouts"] >= 1 and res["wrong"] >= 1, "실전 시간 초과 자동 오답 집계", (res["timeouts"], res["wrong"]))
    if t2_start_left is not None and t2_timeout_left is not None:
        pass
    # 타임아웃 구간 총 시간 감소: (q2 시작) → (초과 순간) ≈ 3.5초, (초과 순간)→q3 시작 ≈ 1.0초, 벌점 없음
    d_q2 = None
    if t2_start_left is not None and t2_timeout_left is not None:
        d_q2 = t2_start_left - t2_timeout_left
    report["normal_timeout_delta"] = d_q2
    check(d_q2 is not None and 3200 <= d_q2 <= 4300, "실전 제한시간 3.5초 안에 초과 처리 (총 시간 감소 %sms)" % d_q2, d_q2)
    if wrong_next_at and wrong_tap_at:
        dt_wrong = round(wrong_next_at - wrong_tap_at, 3)
        dleft = wrong_tap_left - wrong_next_left
        report["normal_wrong_recovery"] = {"sec": dt_wrong, "timeLeftDropMs": dleft}
        check(dt_wrong < 1.35 and dleft <= 1400, "실전 오답 후 2초 패널티 없이 빠르게 다음 문제 (%.2fs, 남은시간 감소 %dms)" % (dt_wrong, dleft), (dt_wrong, dleft))
    check(saw_warn and warn_ui and warn_ui["warnMain"] and warn_ui["fillWarn"], "실전 10초 미만 경고: 타이머 빨간색·깜빡임", warn_ui)
    if saw_warn and n_tick_mark is not None:
        tks = [t for t in tone_since(pg, n_tick_mark) if 950 <= t["f"] <= 1150]
        report["normal_tick_tones"] = len(tks)
        check(len(tks) >= 3, "실전 10초 미만 째깍 소리(%d회)" % len(tks), len(tks))
    check(res["penaltyMs"] == 0, "실전 결과 벌점 0", res.get("penaltyMs"))
    ru = pg.evaluate("""() => ({ stats: [...document.querySelectorAll('#stats .stat')].map(e => e.textContent.trim()),
      mode: document.getElementById('resMode').textContent,
      scroll: (function(){ const el = document.getElementById('screenResult'); return {ch: el.clientHeight, sh: el.scrollHeight}; })(),
      buttons: [...document.querySelectorAll('.res-actions .btn')].map(b => { const r = b.getBoundingClientRect(); return {t:b.textContent, b: Math.round(r.bottom)}; }) })""")
    report["normal_result_ui"] = ru
    check(any("맞힌 개수" in x for x in ru["stats"]) and any("정확도" in x for x in ru["stats"]) and any("시간 초과" in x for x in ru["stats"]), "실전 결과: 맞힌 개수(시간 초과 표시)·정확도·평균 반응·최고 기록", ru["stats"])
    check("45초" in ru["mode"] and ru["scroll"]["sh"] <= ru["scroll"]["ch"] + 1 and all(b["b"] <= 844 for b in ru["buttons"]), "실전 결과 45초 표기 · 스크롤 0 · 버튼 화면 안", (ru["mode"], ru["scroll"]))
    save = pg.evaluate("() => JSON.parse(localStorage.getItem('cs.save.v2') || 'null')")
    check(save and save["best"].get("normal") and save["best"]["normal"]["correct"] == res["correct"], "실전 최고 기록 저장", save["best"].get("normal") if save else None)
    shot(pg, "12_result_normal.png")
    rpx = from_pixel(os.path.join(OUT, "12_result_normal.png"), 4, 500)
    check(rpx[0] > rpx[2] + 10, "실전 결과 화면 테마: 연보라가 아닌 크림으로 복귀 %s" % (rpx,), rpx)
    pg.locator("#btnOtherMode").tap()
    pg.wait_for_timeout(300)

    # ============================================================
    # 5) 두뇌 도전(빠름) 60초
    # ============================================================
    print("\n=== 5. 두뇌 도전(빠름) 60초 — 첫 전환 3문제 내 · 1~2문제마다 · 버튼 섞임 · -2초 ===")
    pg.locator('.mode-card[data-mode="hard"]').tap()
    s = wait_state(pg, "s.phase === 'ask'", timeout=8000)
    hard = {"seen": 0, "mismatch": 0, "rules": {}, "orders": {}, "qTimerSeen": 0}
    check(s["mode"] == "hard" and s["rule"] == "color" and s["qNo"] == 1, "두뇌 도전 1번 문제는 '색깔' 규칙", (s["rule"], s["qNo"]))
    check(s["qLimitMs"] == 2500, "두뇌 도전 문제별 제한시간 = 2500ms", s["qLimitMs"])
    check(pad_order(pg) == ["red", "blue", "green", "yellow"] and s["padOrder"] == ["red", "blue", "green", "yellow"], "첫 문제 버튼 기본 배치", pad_order(pg))
    first_order = pad_order(pg)
    pad_boxes_after_shuffle = None

    handled = 0
    did_timeout = False; did_wrong = False; pending_timeout = True; pending_wrong = False
    t_to_start_left = None; t_to_after_left = None; t_to_next_left = None
    pen0 = 0
    wrong_pen = None
    combo_shot = False; saw_bonus = False; wrong_shot2 = False
    hard_meaning_pop = None
    shuffle_anim_shot = False
    tones_before_q = tones(pg)
    last_shuffle_count = 0
    t_end = time.time() + 95
    while time.time() < t_end:
        s = st(pg)
        if s["screen"] == "result":
            break
        if s["phase"] == "ask" and s["qNo"] != handled:
            qn = s["qNo"]; handled = qn
            hard["seen"] += 1
            hard["rules"][qn] = s["rule"]
            hard["orders"][qn] = pad_order(pg)
            if s["word"] != s["ink"]:
                hard["mismatch"] += 1
            if s["qLimitMs"] and not pg.evaluate("() => document.getElementById('qTimer').hidden"):
                hard["qTimerSeen"] += 1

            # --- 버튼 섞임 순간 ---
            shuf = s["shuffleLog"]
            if len(shuf) > last_shuffle_count and shuf[-1]["qNo"] == qn:
                last_shuffle_count = len(shuf)
                if hard["seen"] >= 2 and not shuffle_anim_shot and s["rule"] == "color":
                    pg.wait_for_timeout(90)
                    shot(pg, "30_hard_shuffle_bounce.png")
                    shuffle_anim_shot = True
                if pad_boxes_after_shuffle is None:
                    pad_boxes_after_shuffle = pg.evaluate("() => [...document.querySelectorAll('.color-btn')].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.x/50), Math.round(r.y/50)]; })")

            # --- 규칙 전환 순간 캡처 (첫 '뜻') ---
            if s["rule"] == "meaning" and hard_meaning_pop is None:
                pg.wait_for_timeout(140)
                dvp = dom_visual(pg)
                shot(pg, "31_hard_meaning_pop.png")
                hard_meaning_pop = {"qNo": qn, "dom": dvp}
                pg.wait_for_timeout(560)
                dvs = dom_visual(pg)
                hard_meaning_pop["settled"] = dvs
                shot(pg, "32_hard_meaning_settled.png")
                check(dvp["appRule"] == "meaning" and "243, 238, 255" in dvp["appBg"] and dvp["cardBorder"] == "rgb(124, 58, 237)" and dvp["cardBorderW"] == "7px" and dvp["stampText"] == "💬 뜻!" and dvp["stampHidden"] is False,
                      "두뇌 도전 전환 순간: 연보라 테마 + 보라 7px + '💬 뜻!' 도장 (q%d)" % qn, (dvp["appBg"], dvp["cardBorderW"], dvp["stampText"]))
                check(dvs["markHidden"] is False and dvs["markText"] == "💬 뜻! — 글자를 읽으세요", "두뇌 도전 뜻 규칙 알약 고정", dvs["markText"])
                # 캡처로 시간이 흘렀으니 이 문제는 바로 정답 처리
                tones_before_q = tones(pg)
                tap_color(pg, s["answer"])
                continue

            # --- 제한시간 초과 → -2초 벌점 실험 (q4 이후 첫 비-캡처 문제) ---
            if pending_timeout and not did_timeout and qn >= 4 and s["timeLeft"] > 14000:
                did_timeout = True
                pending_timeout = False
                pen0 = s["penaltyTotal"]
                t_to_start_left = s["timeLeft"]
                while True:
                    s2 = st(pg)
                    if s2["timeouts"] >= 1 or s2["screen"] == "result":
                        break
                    pg.wait_for_timeout(12)
                t_to_after_left = st(pg)["timeLeft"]
                pg.wait_for_timeout(110)
                shot(pg, "33_hard_penalty_timeout.png")
                pen_ui = pg.evaluate("""() => ({penHidden: document.getElementById('timePenalty').hidden, penText: document.getElementById('timePenalty').textContent,
                    card: document.getElementById('wordCard').className, red: document.getElementById('redFlash').className,
                    fb: document.getElementById('feedback').textContent})""")
                report["hard_timeout_penalty_ui"] = pen_ui
                check(pen_ui["penHidden"] is False and "-2초" in pen_ui["penText"] and "penalty" in pen_ui["card"] and "show" in pen_ui["red"],
                      "두뇌 도전 시간 초과 → -2초 표시 + 빨간 플래시 + 카드 흔들림", pen_ui)
                s_after = st(pg)
                report["hard_timeout_penalty"] = {"before": t_to_start_left, "after": t_to_after_left, "penaltyTotal": s_after["penaltyTotal"]}
                check(s_after["penaltyTotal"] - pen0 == 2000, "시간 초과 -2초 벌점 적용", (pen0, s_after["penaltyTotal"]))
                # 다음 문제 시작 시각의 남은 시간
                while True:
                    s3 = st(pg)
                    if (s3["phase"] == "ask" and s3["qNo"] == qn + 1) or s3["screen"] == "result":
                        break
                    pg.wait_for_timeout(12)
                t_to_next_left = st(pg)["timeLeft"]
                drop = t_to_start_left - t_to_next_left
                report["hard_timeout_total_drop"] = drop
                check(4900 <= drop <= 6300, "시간 초과 1회 총 시간 감소: 제한 2.5초 + 피드백 1.0초 + 벌점 2.0초 ≈ 5.5초 (%dms)" % drop, drop)
                tones_before_q = tones(pg)
                pending_wrong = True
                handled = qn   # 다음 문제는 새 루프에서 처리
                continue

            # --- 오답 탭 → -2초 벌점 실험 (시간 초과 다음 문제) ---
            if pending_wrong and not did_wrong:
                did_wrong = True
                pending_wrong = False
                s_now = st(pg)
                pen0 = s_now["penaltyTotal"]
                left0 = s_now["timeLeft"]
                tones_before_q = tones(pg)
                pick = next(k for k in ("red", "blue", "green", "yellow") if k != s_now["answer"])
                t0 = time.time()
                tap_color(pg, pick)
                t1 = time.time()   # 탭이 실제로 등록된 직후 (버튼이 섞이느라 Playwright가 기다린 시간 포함될 수 있음)
                pg.wait_for_timeout(80)
                pen_ui2 = pg.evaluate("""() => ({penHidden: document.getElementById('timePenalty').hidden, penText: document.getElementById('timePenalty').textContent,
                    card: document.getElementById('wordCard').className, fb: document.getElementById('feedback').textContent})""")
                s_w = st(pg)
                report["hard_wrong_penalty_ui"] = pen_ui2
                check(pen_ui2["penHidden"] is False and "-2초" in pen_ui2["penText"] and "penalty" in pen_ui2["card"], "두뇌 도전 오답 → -2초 표시 + 흔들림", pen_ui2)
                check(s_w["penaltyTotal"] - pen0 == 2000 and s_w["combo"] == 0, "두뇌 도전 오답 -2초 벌점 + 콤보 초기화", (pen0, s_w["penaltyTotal"], s_w["combo"]))
                while True:
                    s3 = st(pg)
                    if s3["screen"] == "result":
                        break
                    if s3["phase"] == "ask" and s3["qNo"] == qn + 1:
                        break
                    pg.wait_for_timeout(12)
                t2 = time.time()
                drop_w = left0 - s3["timeLeft"]
                lat_ms = round((t1 - t0) * 1000)
                next_ms = round((t2 - t1) * 1000)
                wrong_pen = {"tap_latency_ms": lat_ms, "next_q_after_tap_ms": next_ms, "drop": drop_w}
                report["hard_wrong_recovery"] = wrong_pen
                check(600 <= next_ms <= 1150 and abs(drop_w - (lat_ms + 750 + 2000)) <= 350,
                      "두뇌 도전 오답: 탭 등록 뒤 0.75초 만에 다음 문제 + 남은 시간 -2초 정확히 차감 (탭 후 %.2fs, 감소 %dms)" % (next_ms / 1000.0, drop_w), wrong_pen)
                handled = qn
                continue

            # --- 콤보 보너스: 연속 정답 ---
            if did_wrong and s["combo"] >= 3 and not saw_bonus:
                saw_bonus = True
                pg.wait_for_timeout(170)
                cp = pg.evaluate("() => ({hidden: document.getElementById('comboPill').hidden, text: document.getElementById('comboPill').textContent, score: document.getElementById('scorePill').textContent})")
                report["hard_combo_ui"] = cp
                check(cp["hidden"] is False and "연속" in cp["text"] and s["score"] > s["correct"] and s["bonus"] >= 1,
                      "두뇌 도전 콤보 보너스(🔥 %d연속 · 점수 %d > 맞힌 %d)" % (s["combo"], s["score"], s["correct"]), cp)
                shot(pg, "35_hard_combo.png")
                combo_shot = True

            # 남은 시간이 10초 이하면 가만히 둔다(시간 초과 벌점 포함 흐름 관찰)
            # 이때 한 번 더 일부러 틀려서 오답 벌점 순간을 스크린샷으로 남긴다
            if s["timeLeft"] <= 10000:
                if not wrong_shot2 and 5500 <= s["timeLeft"] <= 9900 and s["combo"] >= 1:
                    wrong_shot2 = True
                    pick2 = next(k for k in ("red", "blue", "green", "yellow") if k != s["answer"])
                    tap_color(pg, pick2)
                    pg.wait_for_timeout(110)
                    shot(pg, "34_hard_wrong_penalty.png")
                pg.wait_for_timeout(60)
                continue
            tones_before_q = tones(pg)
            tap_color(pg, s["answer"])
            continue
        pg.wait_for_timeout(20)

    pg.wait_for_timeout(900)
    s = wait_state(pg, "s.screen === 'result'", timeout=8000)
    res = s["result"]
    log = s["switchLog"]; shlog = s["shuffleLog"]
    report["hard_result"] = res
    report["hard_switch_log"] = log
    report["hard_shuffle_log"] = shlog
    report["hard_rules"] = hard["rules"]
    report["hard_orders"] = hard["orders"]
    check(s["screen"] == "result" and res["mode"] == "hard", "두뇌 도전 60초 종료 → 결과 화면", s["screen"])
    check(hard["seen"] >= 8 and hard["mismatch"] == hard["seen"], "두뇌 도전 100%% 엇갈림 (%d/%d 문제)" % (hard["mismatch"], hard["seen"]), (hard["mismatch"], hard["seen"]))
    check(len(log) >= 4, "두뇌 도전 규칙 전환 4회 이상", len(log))
    check(log and log[0]["qNo"] <= 3, "두뇌 도전 첫 전환이 3문제째 이내 (q%d)" % (log[0]["qNo"] if log else -1), log[:1])
    hgaps = [log[i]["qNo"] - log[i - 1]["qNo"] for i in range(1, len(log))]
    report["hard_switch_gaps"] = hgaps
    check(len(hgaps) >= 3 and all(g in (1, 2) for g in hgaps), "두뇌 도전 이후 1~2문제마다 전환(15초 대기 없음)", hgaps)
    # 버튼 섞임: 전환 시마다 + 2문제마다
    shq = [x["qNo"] for x in shlog]
    report["hard_shuffle_qs"] = shq
    check(len(shq) >= 4, "두뇌 도전 버튼 자리 섞임 4회 이상", shq)
    switch_qs = [x["qNo"] for x in log]
    check(all(q in shq for q in switch_qs), "규칙 전환 시마다 버튼 자리 섞임", (switch_qs, shq))
    first_sh = shq[0] if shq else 99
    sh_gaps = [first_sh] + [shq[i] - shq[i - 1] for i in range(1, len(shq))]
    report["hard_shuffle_gaps"] = sh_gaps
    check(all(1 <= g <= 2 for g in sh_gaps), "버튼 섞임 간격: 첫 섞임 q%d 이후 2문제를 넘기지 않음" % first_sh, sh_gaps)
    uniq = len({tuple(x["order"]) for x in shlog})
    consecutive_same = any(shlog[i]["order"] == shlog[i - 1]["order"] for i in range(1, len(shlog)))
    check(uniq >= 3 and not consecutive_same, "섞일 때마다 배치가 실제로 바뀜(서로 다른 배치 %d가지)" % uniq, uniq)
    # 실제 DOM 배치가 로그와 같은지
    order_log = {x["qNo"]: x["order"] for x in shlog}
    dom_match = all(hard["orders"][q] == order_log[q] for q in order_log if q in hard["orders"])
    check(dom_match, "화면 버튼 배치(DOM 순서)가 섞임 로그와 일치", [hard["orders"].get(q) for q in list(order_log)[:3]])
    # 2×2 유지
    boxes = pad_boxes_after_shuffle
    check(boxes is not None and len({tuple(b) for b in boxes}) == 4, "섞인 뒤에도 버튼 4개가 서로 다른 2×2 자리", boxes)
    check(hard["qTimerSeen"] == hard["seen"] and hard["seen"] >= 8, "두뇌 도전 문제마다 제한시간 게이지 표시", (hard["qTimerSeen"], hard["seen"]))
    check(res["timeouts"] >= 1 and did_timeout, "두뇌 도전 시간 초과 자동 오답 집계", res["timeouts"])
    check(res["penaltyMs"] >= 4000 and res["penaltyMs"] % 2000 == 0 and res["penaltyMs"] == 2000 * (res["wrong"]),
          "두뇌 도전 오답·시간초과 1건당 -2초 벌점 누적 (%d초 = 오답 %d건×2초)" % (res["penaltyMs"] // 1000, res["wrong"]), (res.get("penaltyMs"), res["wrong"]))
    check(saw_bonus and combo_shot and res["bonus"] > 0 and res["score"] == res["correct"] + res["bonus"], "콤보 보너스 점수 = 맞힌 개수 + 보너스", (res["score"], res["correct"], res["bonus"]))
    ru2 = pg.evaluate("""() => ({stats: [...document.querySelectorAll('#stats .stat')].map(e => e.textContent.trim()), age: document.getElementById('brainAgeNum').textContent,
      mode: document.getElementById('resMode').textContent,
      scroll: (function(){ const el = document.getElementById('screenResult'); return {ch: el.clientHeight, sh: el.scrollHeight}; })(),
      buttons: [...document.querySelectorAll('.res-actions .btn')].map(b => { const r = b.getBoundingClientRect(); return {t:b.textContent, b: Math.round(r.bottom)}; }) })""")
    report["hard_result_ui"] = ru2
    check(any("점수" in x for x in ru2["stats"]) and any("최고 연속" in x for x in ru2["stats"]) and any("최고 기록" in x for x in ru2["stats"]) and any("시간 초과" in x for x in ru2["stats"]),
          "도전 결과: 점수·맞힌 개수(시간 초과)·정확도·평균 반응·최고 연속·최고 기록 카드", ru2["stats"])
    check("60초" in ru2["mode"] and ru2["scroll"]["sh"] <= ru2["scroll"]["ch"] + 1 and all(b["b"] <= 844 for b in ru2["buttons"]), "도전 결과 60초 표기 · 스크롤 0 · 버튼 화면 안", (ru2["mode"], ru2["scroll"]))
    save = pg.evaluate("() => JSON.parse(localStorage.getItem('cs.save.v2') || 'null')")
    check(save and save["best"].get("hard") and save["best"]["hard"]["score"] == res["score"], "도전 최고 기록 저장(점수)", save["best"].get("hard") if save else None)
    shot(pg, "15_result_hard.png")
    rpx2 = from_pixel(os.path.join(OUT, "15_result_hard.png"), 4, 500)
    check(rpx2[0] > rpx2[2] + 10, "도전 결과 화면 테마: 연보라가 아닌 크림으로 복귀 %s" % (rpx2,), rpx2)

    # ============================================================
    # 6) 음소거 토글 · 설정 저장
    # ============================================================
    print("\n=== 6. 음소거 토글 ===")
    pg.locator("#btnMuteResult").tap()
    pg.wait_for_timeout(150)
    m1 = pg.evaluate("() => ({icon: document.getElementById('btnMuteResult').textContent, save: JSON.parse(localStorage.getItem('cs.save.v2')).sound})")
    check(m1["icon"] == "🔇" and m1["save"] is False, "음소거 → 아이콘 🔇 + 저장", m1)
    pg.locator("#btnResultHome").tap()
    pg.wait_for_timeout(250)
    pg.locator('.mode-card[data-mode="practice"]').tap()
    s = wait_state(pg, "s.phase === 'ask'")
    pg.wait_for_timeout(120)
    n0 = tones(pg)
    tap_color(pg, s["answer"])
    pg.wait_for_timeout(200)
    check(len(tone_since(pg, n0)) == 0, "음소거 상태에서는 소리 0건", tone_since(pg, n0))
    pg.locator("#btnMutePlay").tap()
    pg.wait_for_timeout(150)
    m2 = pg.evaluate("() => ({icon: document.getElementById('btnMutePlay').textContent, save: JSON.parse(localStorage.getItem('cs.save.v2')).sound})")
    check(m2["icon"] == "🔊" and m2["save"] is True, "다시 켜기 → 🔊 + 저장", m2)
    wait_state(pg, "s.phase === 'ask' && s.qNo === 2")
    n0 = tones(pg)
    tap_color(pg, st(pg)["answer"])
    pg.wait_for_timeout(200)
    t_on = tone_since(pg, n0)
    check(len(t_on) >= 2 and any(t["f"] >= 1200 for t in t_on), "소리 다시 켜면 정답 차임 발생", [t["f"] for t in t_on])
    stop_round_to_home(pg)

    # ============================================================
    # 7) 전체 에러 0 + 홈 카드 최고 기록
    # ============================================================
    print("\n=== 7. 콘솔·페이지 에러 · 홈 최고 기록 ===")
    report["errors"] = errs
    check(len(errs["console"]) == 0, "콘솔 에러 0", errs["console"][:5])
    check(len(errs["pageerror"]) == 0, "페이지 에러 0", errs["pageerror"][:5])
    check(len(errs["http"]) == 0, "HTTP 4xx/5xx 0", errs["http"][:5])
    check(len(errs["failed"]) == 0, "실패 요청 0", errs["failed"][:5])
    home_best = pg.evaluate("() => [...document.querySelectorAll('.mode-card')].map(c => ({mode: c.dataset.mode, best: c.querySelector('.mode-best').textContent}))")
    report["home_best"] = home_best
    check(all("아직 기록이 없어요" not in c["best"] for c in home_best), "홈 카드 3모드 모두 최고 기록 반영", home_best)
    shot(pg, "16_title_best_records.png")

    pg.close()
    pg_d.close()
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
