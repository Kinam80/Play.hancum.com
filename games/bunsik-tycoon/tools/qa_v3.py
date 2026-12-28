#!/usr/bin/env python3
"""🍢 골목 분식 푸드트럭 v3 — 390×844 모바일 Playwright 전수 QA (로컬/라이브 공용)
사용:
  python3 games/bunsik-tycoon/tools/qa_v3.py                 # 로컬 http://127.0.0.1:8985
  python3 games/bunsik-tycoon/tools/qa_v3.py live            # https://play.hancum.com/games/bunsik-tycoon/
  python3 games/bunsik-tycoon/tools/qa_v3.py live outdir
검증 범위:
  · 부팅: window.Phaser 3.90.0 로드 · Phaser.Game 투명 씬 · 실제 파티클 렌더(픽셀) · 로딩 시간 · 콘솔 0
  · 타이틀: 다크 3중 방어 · 390×844 스크롤 0 · 이미지 100% · 지점 배지/모달 · 스크린샷 01
  · 1일차 실제 톡 플레이(재료→조리→완성→트레이→서빙) + 하루 마무리 → 상점 4탭
  · 🔥 피버(5연속 황금 서빙 → 10초: 조리 ×1.5 · 팁 ×2 · 인내심 정지 → 해제) + 스크린샷 03
  · 👑 VIP(2.5배 팁 · 도장 3/5/10 보상 · 미스 처리 · 자연 등장)
  · 🧑‍🍳 알바 Lv.1/2/3 자동 서빙·자동 트레이·인내심 +20% + 상점 [알바] 탭
  · 🗺️ 지점 3곳 해금 조건·팁 배율(×1.0/1.3/1.6)·해변 3개 다발·모달 선택 + 스크린샷 05
  · 🌦️ 비 오는 날(빗방울 파티클·국물 팁 ×1.8) · 하교 러시(팁 ×1.25) · 야시장 피크(팁 ×1.4) + 스크린샷 06
  · 🎨 꾸미기 구매/장착/즉시 반영/저장 유지 + 스크린샷 04
  · 💾 v2 → v3 세이브 자동 마이그레이션 · 5일차 클리어 → 무한 경영(6일차 151,000)
  · 강제 다크 픽셀 차이 0 · 대문/다른 게임 회귀 0 · 콘솔/페이지/HTTP 에러 0
"""
import os, sys, json, time, threading, http.server, socketserver, io, subprocess, re
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8985
os.environ.setdefault("LD_LIBRARY_PATH", "/workspace/.libs/root/usr/lib/x86_64-linux-gnu")
SLUG = "bunsik-tycoon"

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else os.environ.get("BUNSIK_V3_SHOTS", "/workspace/work/bunsik_v3_qa/shots")
os.makedirs(OUT, exist_ok=True)
BASE = "https://play.hancum.com" if LIVE else ("http://127.0.0.1:%d" % PORT)
URL = (BASE + "/games/%s/?notrack=1&v=%d" % (SLUG, int(time.time()))) if LIVE else (BASE + "/games/%s/?qa=1" % SLUG)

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
report = {"url": URL, "live": LIVE, "started": time.strftime("%Y-%m-%d %H:%M:%S"), "checks": [], "notes": {}}


def check(cond, label, detail=""):
    tag = "PASS" if cond else "FAIL"
    if not cond:
        fails.append(label + ((" — " + str(detail)) if detail != "" else ""))
    report["checks"].append({"ok": bool(cond), "label": label, "detail": "" if cond else str(detail)})
    print("  [%s] %s%s" % (tag, label, (" — " + str(detail)) if (detail != "" and not cond) else ""), flush=True)
    return cond


def note(k, v):
    report["notes"][k] = v
    print("  [NOTE] %s: %s" % (k, v), flush=True)


def shot(pg, name):
    p = os.path.join(OUT, name)
    pg.screenshot(path=p)
    if p not in shots:
        shots.append(p)
    print("  [SHOT]", p, flush=True)
    return p


def st(pg):
    return pg.evaluate("() => window.__BT ? window.__BT.state() : null")


def dom_click(pg, sel):
    return pg.evaluate("(sel) => { const e = document.querySelector(sel); if (e && !e.disabled) { e.click(); return true; } return false; }", sel)


def wait_phase(pg, want, timeout=9000, poll=50):
    t0 = time.monotonic()
    while True:
        s = st(pg)
        if s and s.get("phase") == want:
            return s
        if (time.monotonic() - t0) * 1000 > timeout:
            raise RuntimeError("phase %s timeout (now %s)" % (want, st(pg)))
        pg.wait_for_timeout(poll)


def fit(pg, label):
    d = pg.evaluate("""() => ({ ih: innerHeight, iw: innerWidth,
        dh: document.documentElement.scrollHeight, dw: document.documentElement.scrollWidth,
        bh: document.body.scrollHeight, bw: document.body.scrollWidth })""")
    ok = d["dh"] <= d["ih"] + 1 and d["dw"] <= d["iw"] + 1 and d["bh"] <= d["ih"] + 2 and d["bw"] <= d["iw"] + 1
    check(ok, "390×844 스크롤 0 · 가로 넘침 0 — " + label, d)
    return d


def new_page(ctx, errors, url=URL):
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append("console:" + m.type + ":" + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("pageerror:" + str(e)))
    pg.on("requestfailed", lambda r: errors.append("reqfail:" + r.url) if "hancum-track" not in r.url and "notrack" not in r.url else None)
    if LIVE:
        pg.on("response", lambda r: errors.append("http%d:%s" % (r.status, r.url)) if r.status >= 400 and "hancum-track" not in r.url and "favicon" not in r.url else None)
    return pg


def seed(pg, obj=None, key="bunsik.save.v3"):
    pg.evaluate("(a) => { localStorage.clear(); if (a.obj !== null) localStorage.setItem(a.key, JSON.stringify(a.obj)); }", {"obj": obj, "key": key})
    pg.reload(wait_until="load")
    pg.wait_for_timeout(550)


def start_day(pg, do_intro=True):
    dom_click(pg, "#btnStart")
    wait_phase(pg, "intro")
    if do_intro:
        dom_click(pg, "#btnIntroStart")
        wait_phase(pg, "play")


def qa(pg, js, arg=None):
    if arg is None:
        return pg.evaluate("() => { const q = window.__BT.qa; return (" + js + ")(); }")
    return pg.evaluate("(a) => { const q = window.__BT.qa; return (" + js + ")(a); }", arg)


def tray_index(pg, menu):
    return pg.evaluate("(m) => { const s = window.__BT.state(); for (let i = 0; i < s.tray.length; i++) { const d = s.tray[i]; if (d && d.menu === m) return i; } return -1; }", menu)


AUTOSTEP_JS = r"""
window.__qaAutoStep = function () {
  const B = window.__BT; if (!B) return false;
  const s = B.state();
  if (!s || s.phase !== 'play' || s.ending || s.paused) return false;
  const custs = s.custs.filter(function (c) { return c.state === 'wait'; });
  const tray = s.tray;
  const needs = [];
  custs.forEach(function (c) { c.order.forEach(function (it) { if (!it.done) needs.push(it); }); });
  const TOP_FOR = { tteok: ['cheese', 'egg'], gimbap: ['cheese'], fry: ['cheese'], eomuk: ['egg'] };
  function click(sel) { const e = document.querySelector(sel); if (e && !e.disabled) { e.click(); return true; } return false; }
  for (let ti = 0; ti < tray.length; ti++) {
    const d = tray[ti]; if (!d) continue;
    if (needs.some(function (n) { return n.menu === d.menu && (n.top || null) === (d.top || null); })) {
      if (click('.tray-slot[data-idx="' + ti + '"]')) return true;
    }
  }
  for (let ti = 0; ti < tray.length; ti++) {
    const d = tray[ti]; if (d && !d.top) {
      for (let i = 0; i < needs.length; i++) {
        const n = needs[i];
        if (n.menu === d.menu && n.top && TOP_FOR[d.menu] && TOP_FOR[d.menu].indexOf(n.top) >= 0) {
          if (click('.top-chip[data-top="' + n.top + '"]')) return true;
        }
      }
    }
  }
  if (tray.every(function (d) { return d !== null; })) {
    const needMenus = {}; needs.forEach(function (n) { needMenus[n.menu] = 1; });
    let cand = [];
    for (let ti = 0; ti < tray.length; ti++) { const d = tray[ti]; if (d && !needMenus[d.menu]) cand.push(ti); }
    if (!cand.length) { for (let ti = 0; ti < tray.length; ti++) { const d = tray[ti]; if (d && !needs.some(function (n) { return n.menu === d.menu && (n.top || null) === (d.top || null); })) cand.push(ti); } }
    if (cand.length && click('.tray-slot[data-idx="' + cand[0] + '"] .t-del')) return true;
  }
  for (let si = 0; si < s.stations.length; si++) {
    const stt = s.stations[si]; if (!stt.menuUnlocked) continue;
    if (stt.slots.some(function (x) { return x.state === 'ready'; }) && tray.filter(function (d) { return d !== null; }).length < s.trayCount) {
      if (click('.station[data-st="' + stt.id + '"]')) return true;
    }
  }
  const inv = {};
  tray.forEach(function (d) { if (d) inv[d.menu] = (inv[d.menu] || 0) + 1; });
  s.stations.forEach(function (stt) { if (stt.menuUnlocked) stt.slots.forEach(function (x) { if (x.state === 'cooking' || x.state === 'ready') inv[stt.menu] = (inv[stt.menu] || 0) + 1; }); });
  for (let i = 0; i < needs.length; i++) {
    const n = needs[i];
    if ((inv[n.menu] || 0) <= 0) {
      const stt = s.stations.find(function (x) { return x.menu === n.menu; });
      if (stt && stt.slots.some(function (x) { return x.state === 'idle'; })) { if (click('.ing-chip[data-menu="' + n.menu + '"]')) return true; }
    }
  }
  for (let si = 0; si < s.stations.length; si++) {
    const stt = s.stations[si]; if (!stt.menuUnlocked) continue;
    if (stt.slots.some(function (x) { return x.state === 'idle'; }) && (inv[stt.menu] || 0) < 1) {
      if (click('.ing-chip[data-menu="' + stt.menu + '"]')) return true;
    }
  }
  return false;
};
"""


def fast_autoplay(pg, max_sim=95, step=0.08, shot_when=None, shot_name=None, on_iter=None):
    """실제 DOM 톡톡 + qa.skip(시뮬레이션 시간)으로 하루를 빠르게 진행."""
    pg.evaluate("() => { " + AUTOSTEP_JS + " }")
    sim = 0.0
    shot_done = False
    while sim < max_sim:
        s = st(pg)
        if not s or s.get("phase") != "play":
            break
        if shot_when and not shot_done and shot_when(s):
            pg.wait_for_timeout(90)
            shot(pg, shot_name or "extra_auto.png")
            shot_done = True
        if on_iter:
            on_iter(s)
        pg.evaluate("() => window.__qaAutoStep()")
        pg.evaluate("(d) => window.__BT.qa.skip(d)", step)
        sim += step
    return st(pg)


def quick_serve(pg, menu, gold=True, order=None, ctype="student", slot=0):
    """결정적 손님 소환 → 완성 준비 → 조리기구 톡 → 트레이 톡."""
    if order is not None:
        pg.evaluate("(a) => window.__BT.qa.spawnAt(a.slot, a.type, a.order)", {"slot": slot, "type": ctype, "order": order})
    pg.evaluate("(a) => window.__BT.qa.ready(a.menu, a.gold)", {"menu": menu, "gold": gold})
    pg.wait_for_timeout(30)
    dom_click(pg, '.station[data-st="%s"]' % menu)
    pg.wait_for_timeout(30)
    ti = tray_index(pg, menu)
    if ti < 0:
        return None
    dom_click(pg, '.tray-slot[data-idx="%d"]' % ti)
    pg.wait_for_timeout(40)
    return st(pg)


def main():
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True, is_mobile=True)
        errors = []
        pg = new_page(ctx, errors)

        # ================================================================
        print("== 1. 부팅 · Phaser 3 · 로딩 속도 ==")
        # ================================================================
        t0 = time.monotonic()
        pg.goto(URL, wait_until="load")
        load_wall = int((time.monotonic() - t0) * 1000)
        pg.wait_for_timeout(400)
        seed(pg, None)
        boot = st(pg)
        fx = boot["fx"]
        note("load_wall_ms", load_wall)
        note("boot", boot.get("boot"))
        check(pg.evaluate("() => !!window.Phaser && typeof Phaser.VERSION === 'string'"), "window.Phaser 로드 확인")
        check((pg.evaluate("() => Phaser.VERSION") or "").startswith("3."), "Phaser.VERSION = " + str(pg.evaluate("() => Phaser.VERSION")), pg.evaluate("() => Phaser.VERSION"))
        check(fx["engine"] == "phaser" and fx["ready"] is True, "Phaser.Game 투명 씬 실제 구동 (engine=phaser, ready)", fx)
        check(fx["phaserVersion"].startswith("3."), "Phaser 씬 버전 명시 = " + fx["phaserVersion"])
        renderer = fx.get("renderer")
        note("phaser_renderer", renderer)
        check(renderer in ("webgl", "canvas"), "Phaser 렌더러 = " + str(renderer))
        csize = fx.get("canvas") or {}
        note("phaser_canvas", csize)
        check(csize.get("w", 0) >= 390 and csize.get("h", 0) >= 844, "Phaser 캔버스 크기(DPR 반영)", csize)
        check(boot["boot"].get("phaserLoaded") is True, "메타: Phaser 로드 플래그 true")
        fx_ready = boot["boot"].get("fxReadyMs")
        note("fx_ready_ms", fx_ready)
        check(fx_ready is not None and fx_ready < 2000, "Phaser FX 준비 시간 < 2초", fx_ready)
        check(load_wall < 4000, "페이지 로드 완료 wall < 4초", load_wall)
        check(pg.evaluate("() => !document.querySelector('meta[name=robots]') || /index/.test(document.querySelector('meta[name=robots]').content)"), "robots index, follow (정식 등록 유지)")
        check(pg.locator("link[rel=canonical][href*='bunsik-tycoon']").count() == 1, "canonical 유지")

        # ================================================================
        print("== 2. 타이틀 · 지점 모달 ==")
        # ================================================================
        check(pg.evaluate("() => { const a = document.querySelector('meta[name=color-scheme]'); const b = document.querySelector('meta[name=supported-color-schemes]'); const cs = getComputedStyle(document.documentElement).colorScheme || ''; return !!a && /light only/.test(a.content) && !!b && /light/.test(b.content) && /light/.test(cs); }"), "다크 모드 3중 방어 메타/CSS(color-scheme light only)")
        check(pg.locator(".guide-card .gc-row").count() == 4, "가이드 4줄")
        check(pg.locator("#screenHome .hero-img").count() == 1 and pg.evaluate("() => document.querySelector('.hero-img').naturalWidth > 0"), "타이틀 지점 배경 일러스트 로드")
        check(pg.locator("#btnMap").is_visible() and "학교 앞 골목" in pg.locator("#mapBtnName").inner_text(), "타이틀 지점 배지 표시")
        check(pg.locator(".v3-pill").count() == 1, "v3 배지 표시")
        fit(pg, "타이틀")
        s0 = st(pg)
        check(s0["phase"] == "home" and s0["day"] == 1 and s0["coins"] == 0 and s0["map"] == "school", "새 세이브 = 1일차 · 0원 · 학교 앞 골목", {k: s0[k] for k in ("phase", "day", "coins", "map")})
        allimg = pg.evaluate("() => { const a = Array.from(document.images); return { n: a.length, bad: a.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src) }; }")
        check(allimg["bad"] == [], "타이틀 이미지 100%% 로드 (%d장)" % allimg["n"], allimg)
        shot(pg, "01_title_v3.png")
        dom_click(pg, "#btnMap"); pg.wait_for_timeout(200)
        check(pg.locator("#mapOverlay").is_visible() and pg.locator("#mapList .map-row").count() == 3, "지점 선택 모달 3곳 표시")
        check(pg.locator("#mapList .map-row.locked").count() == 2, "신규 세이브: 밤의 야시장·해변 축제 잠금 표시")
        locks = pg.evaluate("() => Array.from(document.querySelectorAll('#mapList .map-row.locked .mr-state')).map(e => e.textContent)")
        check(all("일차" in t and "누적 매출" in t for t in locks), "잠금 조건 문구 명확 표시(일차·누적 매출)", locks)
        dom_click(pg, "#btnMapClose"); pg.wait_for_timeout(150)

        # ================================================================
        print("== 3. 1일차 실제 톡 플레이 ===")
        # ================================================================
        dom_click(pg, "#btnStart"); wait_phase(pg, "intro")
        check(pg.locator("#introOverlay").is_visible(), "영업 준비 카드 표시")
        check(pg.locator("#introGoals .ig-row").count() == 5, "준비 카드 목표 5줄(시간·메뉴·자리·지점·★1)")
        fit(pg, "준비 카드")
        check("학교 앞 골목" in pg.locator("#introMode").inner_text(), "준비 카드에 지점명 표시")
        dom_click(pg, "#btnIntroStart"); wait_phase(pg, "play")
        dom_click(pg, "#btnPause"); pg.wait_for_timeout(150)
        sp = st(pg)
        check(sp["paused"] is True and pg.locator("#pauseOverlay").is_visible(), "일시정지 오버레이")
        t_p = sp["timeLeft"]; pg.wait_for_timeout(300)
        check(abs(st(pg)["timeLeft"] - t_p) < 0.05, "일시정지 중 시간 정지")
        dom_click(pg, "#btnResume"); pg.wait_for_timeout(100)
        check(st(pg)["paused"] is False, "계속하기")
        dom_click(pg, "#btnMutePlay"); pg.wait_for_timeout(60)
        check(st(pg)["sound"] is False, "음소거 토글")
        dom_click(pg, "#btnMutePlay"); pg.wait_for_timeout(60)
        check(st(pg)["sound"] is True, "소리 켜기")
        check(pg.locator(".station").count() == 5, "조리기구 5종")
        check(pg.locator(".station.locked").count() == 3, "1일차 잠금 3종")
        check(pg.locator(".ing-chip[data-menu]").count() == 2, "1일차 재료 2종")
        # 실제 시간 흐름: 손님 입장 → 재료 톡 → 조리 완성 대기 → 완성 톡 → 트레이 톡
        qa(pg, "function(){ q.setSpawn(false); q.setVipLeft(0); return true; }")
        pg.evaluate("() => window.__BT.qa.spawnAt(0, 'student', [{menu:'tteok', top:null}])")
        pg.wait_for_timeout(200)
        check(pg.locator(".cust-slot .bubble .o-item").count() >= 1, "주문 말풍선 아이콘")
        check(pg.locator(".cust-slot .pat-wrap").count() >= 1, "인내심 게이지")
        p_before = st(pg)["custs"][0]["patience"]
        pg.wait_for_timeout(500)
        s2 = st(pg)
        check(s2["custs"][0]["patience"] < p_before, "시간이 흐르면 인내심 감소", (p_before, s2["custs"][0]["patience"]))
        check(dom_click(pg, '.ing-chip[data-menu="tteok"]'), "재료함 떡 톡")
        pg.wait_for_timeout(200)
        stt = [x for x in st(pg)["stations"] if x["menu"] == "tteok"][0]
        check(stt["slots"][0]["state"] == "cooking", "재료 톡 → 떡볶이 솥 조리 시작", stt)
        pg.wait_for_timeout(700)
        shot(pg, "extra_day1_cooking_steam.png")
        # 완성까지 실제 대기 (최대 4초)
        t0 = time.monotonic(); stt = None
        while time.monotonic() - t0 < 4.2:
            stt = [x for x in st(pg)["stations"] if x["menu"] == "tteok"][0]
            if stt["slots"][0]["state"] == "ready":
                break
            pg.wait_for_timeout(100)
        check(stt and stt["slots"][0]["state"] == "ready" and stt["slots"][0]["gold"] is True, "조리 완료 → 황금 타이밍 활성")
        check(pg.locator('.station[data-st="tteok"] .st-ready-badge').is_visible(), "완성 배지 표시")
        fx_before = st(pg)["fx"]["spawned"]
        dom_click(pg, '.station[data-st="tteok"]'); pg.wait_for_timeout(120)
        s4 = st(pg)
        check(any(d is not None for d in s4["tray"]), "완성 톡 → 트레이 접시")
        check(any(d and d["gold"] for d in s4["tray"]), "황금 접시 획득")
        rev_before = s4["revenue"]
        dom_click(pg, '.tray-slot[data-idx="0"]'); pg.wait_for_timeout(160)
        s5 = st(pg)
        check(s5["revenue"] > rev_before and s5["stats"]["items"] >= 1, "트레이 톡 → 서빙 → 매출 상승", (rev_before, s5["revenue"]))
        fx_after = s5["fx"]["spawned"]
        check(fx_after > fx_before + 10 and s5["fx"]["alive"] > 0, "Phaser 파티클 실제 방출(코인·스팍·팝업)", {"before": fx_before, "after": fx_after, "alive": s5["fx"]["alive"]})
        shot(pg, "extra_day1_serve_fx.png")
        # 캔버스 픽셀 실제 그려짐 확인 (preserveDrawingBuffer)
        px = pg.evaluate("""() => {
            const c = document.querySelector('#phaserFx canvas'); if (!c) return { err: 'no canvas' };
            let g = null; try { g = c.getContext('webgl2'); } catch (e) {} if (!g) { try { g = c.getContext('webgl'); } catch (e) {} }
            if (!g) return { err: 'no gl' };
            const w = c.width, h = c.height;
            const a = new Uint8Array(w * h * 4); g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, a);
            let nz = 0; for (let i = 3; i < a.length; i += 4) if (a[i] > 8) nz++;
            return { nz: nz, total: w * h };
        }""")
        check(px.get("nz", 0) > 200, "Phaser WebGL 캔버스에 파티클 픽셀 실제 렌더", px)
        # 하루 마무리 (빠른 자동 플레이) — 손님·VIP 다시 등장
        qa(pg, "function(){ q.setSpawn(true); q.setVipLeft(1); return true; }")
        s_mid = fast_autoplay(pg, 75)
        check(s_mid and s_mid.get("phase") == "shop", "1일차 영업 종료 → 결과·상점", s_mid and s_mid.get("phase"))
        wait_phase(pg, "shop")
        s_shop = st(pg)
        check(s_shop["day"] == 2, "1일차 ★1 클리어 → 2일차 진행", s_shop["day"])
        check(s_shop["coins"] > 0 and s_shop["totalRevenue"] > 0, "보유 금액·누적 매출 누적", (s_shop["coins"], s_shop["totalRevenue"]))
        check(pg.locator("#resStars .s.on").count() >= 1, "결과 별 1개 이상")
        check(pg.locator("#resStats span").count() == 6, "결과 통계 6항목(VIP·도장 포함)")
        fit(pg, "결과·상점")
        # 상점 4탭
        check(pg.locator(".shop-tab").count() == 4, "상점 탭 4개(조리기구·가게·알바·꾸미기)")
        check(pg.locator("#upList .up-row").count() == 5, "조리기구 탭 5종")
        dom_click(pg, "#tabHouse"); pg.wait_for_timeout(120)
        check(pg.locator("#upList .up-row").count() == 4, "가게 탭 4종")
        dom_click(pg, "#tabStaff"); pg.wait_for_timeout(120)
        check(pg.locator(".staff-card").count() == 1 and pg.locator(".staff-steps .stp").count() == 4, "알바 탭: Lv.0~3 4단계 카드")
        fit(pg, "상점(알바 탭)")
        shot(pg, "extra_staff_tab.png")
        dom_click(pg, "#tabDecor"); pg.wait_for_timeout(150)
        check(pg.locator(".decor-preview").count() == 1 and pg.locator(".dc-card").count() == 11, "꾸미기 탭: 미리보기 + 어닝4·간판3·소품4")
        fit(pg, "상점(꾸미기 탭)")
        dom_click(pg, "#tabStations"); pg.wait_for_timeout(120)
        coins_before = s_shop["coins"]
        buy = pg.evaluate("""() => { const b = document.querySelector('#upList .up-btn[data-buy]:not([disabled])'); if (!b) return null; const k = b.dataset.buy; b.click(); return k; }""")
        pg.wait_for_timeout(150)
        sa = st(pg)
        check(buy is not None and sa["coins"] < coins_before, "상점 구매: 금액 차감", (buy, coins_before, sa["coins"]))
        # 저장 유지
        pg.reload(wait_until="load"); pg.wait_for_timeout(500)
        sr = st(pg)
        check(sr["coins"] == sa["coins"] and sr["phase"] == "home", "새로고침 후 저장 유지(v3)", (sr["coins"], sa["coins"]))

        # ================================================================
        print("== 4. 🔥 피버 타임 (5연속 완벽 서빙 → 10초) + 인내심 정지 + 팁 2배 + 스크린샷 03 ==")
        # ================================================================
        seed(pg, {"v": 3, "day": 1, "coins": 0, "staff": 0})
        start_day(pg)
        qa(pg, "function(){ q.setSpawn(false); q.setVipLeft(0); return true; }")
        for i in range(4):
            s = quick_serve(pg, "tteok", True, [{"menu": "tteok", "top": None}], "student")
            if i < 3:
                check(s["feverActive"] is False and s["goldStreak"] == i + 1, "완벽 서빙 %d연속 → 피버 게이지 %d/5" % (i + 1, i + 1), (s["feverActive"], s["goldStreak"]))
        s4b = st(pg)
        check(s4b["feverActive"] is False and s4b["goldStreak"] == 4, "4연속째: 아직 피버 전 (4/5)", (s4b["feverActive"], s4b["goldStreak"]))
        # 5번째
        s5f = quick_serve(pg, "tteok", True, [{"menu": "tteok", "top": None}], "student")
        pg.wait_for_timeout(120)
        s5f = st(pg)
        check(s5f["feverActive"] is True and s5f["feverLeft"] > 9.2 and s5f["feverCount"] == 1, "5연속 완벽 서빙 → 🔥 피버 타임 발동 (10초)", {"feverLeft": s5f["feverLeft"], "feverCount": s5f["feverCount"]})
        check(s5f["goldStreak"] == 0, "피버 발동 후 게이지 리셋")
        check(pg.evaluate("() => document.getElementById('app').classList.contains('fever-on')"), "피버 골든 테두리 클래스 적용")
        check(s5f["fx"]["flags"]["embers"] is True, "피버 불꽃(Phaser embers) 파티클 ON")
        check(pg.locator("#hudFever.active").count() == 1 and "피버 타임" in pg.locator("#feverLab").inner_text(), "상단 불꽃 게이지 활성 표시")
        # 인내심 정지
        pg.evaluate("() => window.__BT.qa.spawnAt(0, 'student', [{menu:'eomuk', top:null}])")
        pg.wait_for_timeout(80)
        p0 = st(pg)["custs"][0]["patience"]
        qa(pg, "function(){ q.skip(1.5); return true; }")
        p1 = st(pg)["custs"][0]["patience"]
        check(abs(p1 - p0) < 0.03, "피버 중 손님 인내심 일시정지", (p0, p1))
        check(pg.locator(".cust-slot .pat-wrap.frozen").count() >= 1, "인내심 게이지 ❄ 정지 표시")
        # 조리 속도 1.5배: eomuk 기본 2.0초 → 1.0초 진행 시 t≈1.5
        dom_click(pg, '.ing-chip[data-menu="eomuk"]')
        qa(pg, "function(){ q.skip(1.0); return true; }")
        stt = [x for x in st(pg)["stations"] if x["menu"] == "eomuk"][0]
        cook_t = stt["slots"][0]["t"]
        check(stt["slots"][0]["state"] == "cooking" and 1.3 <= cook_t <= 1.7, "피버 중 조리 속도 ×1.5 (1초 경과 → 진행 1.5초)", cook_t)
        # 팁 2배: 황금 아닌 접시로 일반 만족 팁 측정 (4000 × 0.25 × 2 = 2000)
        pg.evaluate("() => window.__BT.qa.spawnAt(1, 'student', [{menu:'tteok', top:null}])")
        tip_before = st(pg)["stats"]["tip"]
        qa(pg, "function(){ q.ready('tteok', false); return true; }")
        dom_click(pg, '.station[data-st="tteok"]'); pg.wait_for_timeout(30)
        ti = tray_index(pg, "tteok")
        dom_click(pg, '.tray-slot[data-idx="%d"]' % ti); pg.wait_for_timeout(60)
        s_tip = st(pg)
        check(s_tip["stats"]["tip"] - tip_before == 2000, "피버 중 만족 팁 ×2 (4,000원 → 팁 2,000원)", s_tip["stats"]["tip"] - tip_before)
        # ---- 스크린샷 03: 피버 타임 + 👑 VIP 손님 + 황금 서빙 이펙트 ----
        # 슬롯0 손님(eomuk 주문)을 완성시켜 치워 자리 비움
        qa(pg, "function(){ q.skip(0.5); q.ready('eomuk', false); return true; }")
        dom_click(pg, '.station[data-st="eomuk"]'); pg.wait_for_timeout(30)
        ti = tray_index(pg, "eomuk")
        if ti >= 0:
            dom_click(pg, '.tray-slot[data-idx="%d"]' % ti); pg.wait_for_timeout(70)
        # 슬롯0: 일반 학생(조금 더 급함), 슬롯1: VIP 단골(2메뉴) → VIP 가 창문에 남아 있는 동안 일반 손님에게 황금 서빙
        pg.evaluate("() => window.__BT.qa.spawnAt(0, 'student', [{menu:'tteok', top:null}])")
        pg.wait_for_timeout(260)
        pg.evaluate("() => window.__BT.qa.spawnAt(1, 'vip', [{menu:'tteok', top:null}, {menu:'eomuk', top:null}])")
        pg.wait_for_timeout(140)
        check(pg.locator(".cust-slot.cust-vip").count() == 1 and pg.locator(".vip-crown").count() == 1 and pg.locator(".vip-badge").count() == 1, "👑 VIP 단골 손님(왕관·VIP 배지) 표시")
        check("VIP" in pg.locator(".cust-slot.cust-vip .cust-name").inner_text(), "VIP 손님 이름표 표시")
        pg.wait_for_timeout(520)   # 이전 팝업 잔상 제거
        qa(pg, "function(){ q.ready('tteok', true); return true; }")
        dom_click(pg, '.station[data-st="tteok"]'); pg.wait_for_timeout(40)
        qa(pg, "function(){ q.ready('gimbap', true); return true; }") if False else None
        ti = tray_index(pg, "tteok"); dom_click(pg, '.tray-slot[data-idx="%d"]' % ti)
        pg.wait_for_timeout(140)
        shot(pg, "03_fever_vip.png")
        sv = st(pg)
        check(sv["feverActive"] is True and sv["stats"]["items"] >= 3, "스크린샷 03: 피버 타임 중 + 황금 서빙 이펙트", {"feverLeft": sv["feverLeft"], "items": sv["stats"]["items"]})
        check(sv["stats"]["orders"] >= 1, "주문 완성 누적", sv["stats"]["orders"])
        # VIP 에게도 피버 중 황금 접시 서빙 → 2.5배 × 피버 2배 대박 팁
        vip_tip_before = sv["stats"]["tip"]
        qa(pg, "function(){ q.ready('tteok', true); return true; }")
        dom_click(pg, '.station[data-st="tteok"]'); pg.wait_for_timeout(40)
        ti = tray_index(pg, "tteok"); dom_click(pg, '.tray-slot[data-idx="%d"]' % ti); pg.wait_for_timeout(50)
        qa(pg, "function(){ q.ready('eomuk', true); return true; }")
        dom_click(pg, '.station[data-st="eomuk"]'); pg.wait_for_timeout(40)
        ti = tray_index(pg, "eomuk"); dom_click(pg, '.tray-slot[data-idx="%d"]' % ti); pg.wait_for_timeout(70)
        sv2 = st(pg)
        check(sv2["stats"]["vipDone"] >= 1 and sv2["vipStamps"] >= 1, "피버 중 VIP 완성 → 2.5배×2배 대박 팁 + 도장 적립", {"vipDone": sv2["stats"]["vipDone"], "stamps": sv2["vipStamps"]})
        check(sv2["stats"]["tip"] - vip_tip_before >= 5000, "피버 중 VIP 팁 2배 가산(최소 5,000원 이상)", sv2["stats"]["tip"] - vip_tip_before)
        # 피버 종료 대기
        qa(pg, "function(){ q.skip(9.2); return true; }")
        se = st(pg)
        check(se["feverActive"] is False and se["feverLeft"] == 0, "피버 10초 후 해제", (se["feverActive"], se["feverLeft"]))
        check(pg.evaluate("() => !document.getElementById('app').classList.contains('fever-on')"), "피버 해제 시 골든 테두리 제거")
        check(se["fx"]["flags"]["embers"] is False, "피버 해제 시 불꽃 파티클 OFF")
        # 해제 후 인내심 다시 감소
        pg.evaluate("() => window.__BT.qa.spawnAt(1, 'student', [{menu:'eomuk', top:null}])")
        pg.wait_for_timeout(60)
        pa = st(pg)["custs"][1]["patience"]
        qa(pg, "function(){ q.skip(1.0); return true; }")
        pb = st(pg)["custs"][1]["patience"]
        check(pa - pb > 0.8, "피버 해제 후 인내심 정상 감소", (pa, pb))

        # ================================================================
        print("== 5. 👑 VIP 보상 (2.5배 팁 · 도장 3/5/10 · 미스 · 자연 등장) ==")
        # ================================================================
        seed(pg, {"v": 3, "day": 1, "coins": 0, "vipStamps": 2, "vipClaimed": [], "vipTipBonus": 0})
        start_day(pg)
        qa(pg, "function(){ q.setSpawn(false); q.setVipLeft(0); return true; }")
        pg.evaluate("() => window.__BT.qa.spawnAt(0, 'vip', [{menu:'tteok', top:null}])")
        qa(pg, "function(){ q.ready('tteok', false); return true; }")
        dom_click(pg, '.station[data-st="tteok"]'); pg.wait_for_timeout(35)
        ti = tray_index(pg, "tteok"); dom_click(pg, '.tray-slot[data-idx="%d"]' % ti)
        pg.wait_for_timeout(55)
        shake_cls = pg.evaluate("() => document.getElementById('app').classList.contains('shake-lg')")
        check(shake_cls, "VIP 서빙 → 화면 셰이크(.shake-lg) 발동")
        pg.wait_for_timeout(60)
        s = st(pg)
        check(s["stats"]["vipDone"] == 1 and s["stats"]["tip"] == 2500 and s["revenue"] == 6500, "VIP 단품(4,000원) 완성 → 2.5배 팁 2,500원", {"tip": s["stats"]["tip"], "rev": s["revenue"]})
        check(s["vipStamps"] == 3 and 3 in s["vipClaimed"] and s["coins"] == 20000, "도장 3개 → 상금 20,000원 즉시 지급", {"stamps": s["vipStamps"], "coins": s["coins"], "claimed": s["vipClaimed"]})
        pg.evaluate("() => window.__BT.qa.setVipStamps(4)")
        s = quick_serve(pg, "eomuk", False, [{"menu": "eomuk", "top": None}], "vip", 1)
        check(s["vipStamps"] == 5 and abs(s["vipTipBonus"] - 0.05) < 1e-6 and abs(s["tipRate"] - 0.30) < 1e-6, "도장 5개 → VIP 팁 +5%p 영구 (팁률 30%)", {"stamps": s["vipStamps"], "bonus": s["vipTipBonus"], "tipRate": s["tipRate"]})
        pg.evaluate("() => window.__BT.qa.setVipStamps(9)")
        coins_b = st(pg)["coins"]
        s = quick_serve(pg, "tteok", False, [{"menu": "tteok", "top": None}], "vip", 0)
        check(s["vipStamps"] == 10 and 10 in s["vipClaimed"] and s["coins"] == coins_b + 50000, "도장 10개 → 상금 50,000원", {"stamps": s["vipStamps"], "coins": s["coins"], "before": coins_b})
        check(s["stats"]["tip"] == 2500 + 1880 + 3000, "VIP 팁 계산(VIP 2.5배·팁률 30% 반영 누적 7,380)", s["stats"]["tip"])
        # VIP 미스
        pg.evaluate("() => window.__BT.qa.spawnAt(1, 'vip', [{menu:'tteok', top:null}])")
        qa(pg, "function(){ q.skip(14.5); return true; }")
        sm = st(pg)
        check(sm["stats"]["vipMissed"] == 1 and sm["vipStamps"] == 10, "VIP 시간 초과 → 놓침 처리(도장 없음)", (sm["stats"]["vipMissed"], sm["vipStamps"]))
        # 자연 등장 (하루 1~2회)
        seed(pg, {"v": 3, "day": 1, "coins": 0})
        start_day(pg)
        qa(pg, "function(){ q.setSpawn(false); return true; }")
        qa(pg, "function(){ q.skip(8.5); return true; }")
        svip = st(pg)
        check(svip["vipGoal"] in (1, 2) and svip["vipSpawned"] >= 1 and any(c.get("type") == "vip" for c in svip["custs"]), "영업일마다 VIP 단골 자연 등장 (goal 1~2)", {"goal": svip["vipGoal"], "spawned": svip["vipSpawned"]})

        # ================================================================
        print("== 6. 🧑‍🍳 알바생 Lv.1 / Lv.2 / Lv.3 ==")
        # ================================================================
        # Lv1 자동 서빙 (3.5초 간격)
        seed(pg, {"v": 3, "day": 1, "coins": 0, "staff": 1})
        start_day(pg)
        qa(pg, "function(){ q.setSpawn(false); q.setVipLeft(0); return true; }")
        check(pg.locator("#staffBadge").is_visible() and "Lv.1" in pg.locator("#sbLv").inner_text(), "화면 뒤편 알바생 배지 표시(알바 Lv.1)")
        pg.evaluate("() => window.__BT.qa.spawnAt(0, 'student', [{menu:'tteok', top:null}])")
        qa(pg, "function(){ q.ready('tteok', false); return true; }")
        dom_click(pg, '.station[data-st="tteok"]'); pg.wait_for_timeout(60)
        s_tray = st(pg)
        check(any(d and d["menu"] == "tteok" for d in s_tray["tray"]) and s_tray["stats"]["staffServes"] == 0, "Lv.1: 트레이에 접시, 아직 직접 서빙 대기")
        qa(pg, "function(){ q.skip(1.15); return true; }")
        s_lv1 = st(pg)
        check(s_lv1["stats"]["staffServes"] == 1 and s_lv1["revenue"] > 0 and s_lv1["stats"]["orders"] == 1, "Lv.1: 트레이 접시를 자동 서빙", {"serves": s_lv1["stats"]["staffServes"], "rev": s_lv1["revenue"]})
        # 두 번째 접시: 3.5초 간격 확인 (서빙 직후 타이머 = 3.5)
        st1 = st(pg)
        check(2.0 < st1["staffTimer"] <= 3.52, "Lv.1: 서빙 후 다음 서빙 타이머 = 3.5초", st1["staffTimer"])
        pg.evaluate("() => window.__BT.qa.spawnAt(0, 'student', [{menu:'eomuk', top:null}])")
        qa(pg, "function(){ q.ready('eomuk', false); return true; }")
        dom_click(pg, '.station[data-st="eomuk"]'); pg.wait_for_timeout(30)
        qa(pg, "function(){ q.skip(2.0); return true; }")
        check(st(pg)["stats"]["staffServes"] == 1, "Lv.1: 다음 서빙까지 3.5초 간격 유지 (2초 시점 미서빙)")
        qa(pg, "function(){ q.skip(2.0); return true; }")
        check(st(pg)["stats"]["staffServes"] == 2, "Lv.1: 3.5초 후 두 번째 자동 서빙", st(pg)["stats"]["staffServes"])
        # Lv2 자동 트레이 이동 + 2.2초 간격
        seed(pg, {"v": 3, "day": 1, "coins": 0, "staff": 2})
        start_day(pg)
        qa(pg, "function(){ q.setSpawn(false); q.setVipLeft(0); return true; }")
        dom_click(pg, '.ing-chip[data-menu="tteok"]')
        qa(pg, "function(){ q.skip(3.08); return true; }")
        s_lv2a = st(pg)
        check(s_lv2a["stats"]["staffPlates"] >= 1 and any(d and d["menu"] == "tteok" for d in s_lv2a["tray"]), "Lv.2: 조리 완료 → 자동 트레이 이동", {"plates": s_lv2a["stats"]["staffPlates"], "tray": s_lv2a["tray"]})
        pg.evaluate("() => window.__BT.qa.spawnAt(0, 'student', [{menu:'tteok', top:null}])")
        qa(pg, "function(){ q.skip(0.35); return true; }")
        check(st(pg)["stats"]["staffServes"] == 1, "Lv.2: 자동 트레이 후 자동 서빙", st(pg)["stats"]["staffServes"])
        st2 = st(pg)
        check(1.2 < st2["staffTimer"] <= 2.22, "Lv.2: 서빙 후 다음 서빙 타이머 = 2.2초", st2["staffTimer"])
        pg.evaluate("() => window.__BT.qa.spawnAt(0, 'student', [{menu:'eomuk', top:null}])")
        qa(pg, "function(){ q.ready('eomuk', false); return true; }")
        dom_click(pg, '.station[data-st="eomuk"]'); pg.wait_for_timeout(30)
        qa(pg, "function(){ q.skip(1.0); return true; }")
        check(st(pg)["stats"]["staffServes"] == 1, "Lv.2: 서빙 간격 2.2초 (1초 시점 미서빙)")
        qa(pg, "function(){ q.skip(1.5); return true; }")
        check(st(pg)["stats"]["staffServes"] == 2, "Lv.2: 2.2초마다 자동 서빙", st(pg)["stats"]["staffServes"])
        check(pg.locator("#sbLv").inner_text().endswith("2"), "알바 배지 Lv.2 표시")
        # Lv3 인내심 +20% + 1.3초 서빙
        seed(pg, {"v": 3, "day": 1, "coins": 0, "staff": 3})
        start_day(pg)
        qa(pg, "function(){ q.setSpawn(false); q.setVipLeft(0); return true; }")
        pg.evaluate("() => window.__BT.qa.spawnAt(0, 'student', [{menu:'tteok', top:null}])")
        pg.wait_for_timeout(60)
        s_lv3 = st(pg)
        check(abs(s_lv3["patienceMult"] - 1.2) < 1e-6 and abs(s_lv3["custs"][0]["patienceMax"] - 15.0) < 0.05, "Lv.3: 손님 인내심 +20% (학생 12.5→15.0초)", (s_lv3["patienceMult"], s_lv3["custs"][0]["patienceMax"]))
        dom_click(pg, '.ing-chip[data-menu="tteok"]')
        qa(pg, "function(){ q.skip(3.08); return true; }")
        s_lv3p = st(pg)
        check(s_lv3p["stats"]["staffPlates"] >= 1 and (any(d and d["menu"] == "tteok" for d in s_lv3p["tray"]) or s_lv3p["stats"]["staffServes"] >= 1), "Lv.3: 자동 트레이 이동", {"plates": s_lv3p["stats"]["staffPlates"], "tray": s_lv3p["tray"]})
        qa(pg, "function(){ q.skip(0.35); return true; }")
        check(st(pg)["stats"]["staffServes"] == 1, "Lv.3: 자동 서빙", st(pg)["stats"]["staffServes"])
        st3 = st(pg)
        check(0.5 < st3["staffTimer"] <= 1.32, "Lv.3: 서빙 후 다음 서빙 타이머 = 1.3초", st3["staffTimer"])
        pg.evaluate("() => window.__BT.qa.spawnAt(0, 'student', [{menu:'eomuk', top:null}])")
        qa(pg, "function(){ q.ready('eomuk', false); return true; }")
        dom_click(pg, '.station[data-st="eomuk"]'); pg.wait_for_timeout(30)
        qa(pg, "function(){ q.skip(0.6); return true; }")
        check(st(pg)["stats"]["staffServes"] == 1, "Lv.3: 서빙 간격 1.3초 (0.6초 시점 미서빙)")
        qa(pg, "function(){ q.skip(1.0); return true; }")
        check(st(pg)["stats"]["staffServes"] == 2, "Lv.3: 1.3초마다 자동 서빙", st(pg)["stats"]["staffServes"])

        # ================================================================
        print("== 7. 🗺️ 지점 3곳 해금 · 배율 · 해변 3개 다발 · 스크린샷 05 ==")
        # ================================================================
        for label, sv, exp_n, exp_b in [
            ("1일차·매출 0", {"v": 3, "day": 1, "coins": 0}, False, False),
            ("3일차", {"v": 3, "day": 3, "coins": 0}, True, False),
            ("5일차", {"v": 3, "day": 5, "coins": 0}, True, True),
            ("누적 200,000원", {"v": 3, "day": 1, "coins": 0, "totalRevenue": 200000}, True, False),
            ("누적 500,000원", {"v": 3, "day": 1, "coins": 0, "totalRevenue": 500000}, True, True),
        ]:
            seed(pg, sv)
            mu = st(pg)["mapUnlocked"]
            check(mu["night"] is exp_n and mu["beach"] is exp_b, "지점 해금 조건 — %s: 야시장 %s · 해변 %s" % (label, exp_n, exp_b), mu)
        # 잠금 지점 클릭 차단 + 해금 지점 선택
        seed(pg, {"v": 3, "day": 1, "coins": 0})
        dom_click(pg, "#btnMap"); pg.wait_for_timeout(150)
        dom_click(pg, '#mapList .map-row[data-map="beach"]'); pg.wait_for_timeout(120)
        check(st(pg)["map"] == "school", "잠긴 지점(해변)은 선택 불가")
        dom_click(pg, "#btnMapClose"); pg.wait_for_timeout(100)
        seed(pg, {"v": 3, "day": 5, "coins": 0})
        dom_click(pg, "#btnMap"); pg.wait_for_timeout(150)
        dom_click(pg, '#mapList .map-row[data-map="night"]'); pg.wait_for_timeout(200)
        sm2 = st(pg)
        check(sm2["map"] == "night" and "bg_night" in pg.evaluate("() => document.getElementById('heroImg').getAttribute('src')"), "해금 지점(밤의 야시장) 선택 → 타이틀 배경 즉시 교체")
        check("밤의 야시장" in pg.locator("#mapBtnName").inner_text(), "타이틀 지점 배지 갱신")
        # 팁 배율 ×1.0 / ×1.3 / ×1.6
        for mid, tip_expected in [("school", 1000), ("night", 1300), ("beach", 1600)]:
            seed(pg, {"v": 3, "day": 1, "coins": 0, "totalRevenue": 500000, "map": mid})
            start_day(pg)
            qa(pg, "function(){ q.setSpawn(false); q.setVipLeft(0); return true; }")
            s_m = quick_serve(pg, "tteok", False, [{"menu": "tteok", "top": None}], "student")
            check(s_m["stats"]["tip"] == tip_expected and abs(s_m["mapTip"] - (1.0 if mid == "school" else 1.3 if mid == "night" else 1.6)) < 1e-6,
                  "지점 %s 만족 팁 = %d원 (배율 ×%.1f)" % (mid, tip_expected, s_m["mapTip"]), (s_m["stats"]["tip"], s_m["mapTip"]))
            if mid == "beach":
                sz = qa(pg, "function(){ return q.orderSizes(300); }")
                check(sz and sz.get("3", 0) >= 150, "해변 축제: 주문 3개 다발 (300회 중 3개 주문 %d회)" % (sz or {}).get(3, 0), sz)
            if mid == "school":
                sz = qa(pg, "function(){ return q.orderSizes(300); }")
                check(sz and sz.get("3", 0) == 0 and sz.get("1", 0) == 300, "학교 앞 골목(1일차): 주문 1개 단품 유지", sz)

        # ================================================================
        print("== 8. 🌦️ 날씨·러시아워·야시장 피크 이벤트 + 스크린샷 06 ==")
        # ================================================================
        meta = pg.evaluate("() => window.__BT.meta")
        check("nightpeak" in meta["events"] and "nightpeak" in meta["infEvents"] and len(meta["infEvents"]) == 6, "이벤트 6종(비·하교 러시·방송·소풍·황금 피버·야시장 피크)", meta["infEvents"])
        # 비 오는 날 (3일차 고정) — 해변 축제 지점에서: 빗방울 파티클 + 국물 팁 ×1.8 + 판매 ×1.3
        seed(pg, {"v": 3, "day": 3, "coins": 0, "totalRevenue": 600000, "map": "beach"})
        dom_click(pg, "#btnStart"); wait_phase(pg, "intro")
        sp3 = st(pg)
        check(sp3["prepared"]["eventId"] == "rain", "3일차 고정 이벤트 = ☔ 비 오는 날")
        dom_click(pg, "#btnIntroStart"); wait_phase(pg, "play")
        pg.wait_for_timeout(700)
        s_rain = st(pg)
        check(s_rain["fx"]["flags"]["rain"] is True and s_rain["fx"]["spawned"] > 0, "비 오는 날: Phaser 빗방울 파티클 실제 방출", s_rain["fx"])
        check(s_rain["mapId"] == "beach" and pg.evaluate("() => document.getElementById('winBg').className.indexOf('map-beach') >= 0"), "해변 축제 지도 배경 적용")
        qa(pg, "function(){ q.setSpawn(false); q.setVipLeft(0); return true; }")
        sr2 = quick_serve(pg, "eomuk", False, [{"menu": "eomuk", "top": None}], "student")
        # 어묵 3000×1.3=3900, 팁 = 3900×1.8(국물)×0.25 = 1755 → r10 1760
        # 어묵 3000×1.3=3900, 국물 팁 ×1.8 × 해변 지점 1.6 = 2810
        check(sr2["stats"]["tip"] == 2810 and sr2["revenue"] == 3900 + 2810, "비 오는 날: 어묵·국물 팁 ×1.8 + 판매가 ×1.3 + 해변 1.6 (팁 2,810원)", {"tip": sr2["stats"]["tip"], "rev": sr2["revenue"]})
        # 스크린샷 06: 해변 축제 + 비 오는 날 + 조리/김/손님
        pg.evaluate("() => window.__BT.qa.spawnAt(0, 'student', [{menu:'tteok', top:null}])")
        pg.evaluate("() => window.__BT.qa.spawnAt(1, 'grandma', [{menu:'gimbap', top:null}, {menu:'eomuk', top:null}])")
        dom_click(pg, '.ing-chip[data-menu="tteok"]')
        pg.wait_for_timeout(800)
        qa(pg, "function(){ q.ready('gimbap', true); return true; }")
        dom_click(pg, '.station[data-st="gimbap"]'); pg.wait_for_timeout(60)
        qa(pg, "function(){ q.ready('eomuk', true); return true; }")
        dom_click(pg, '.station[data-st="eomuk"]'); pg.wait_for_timeout(80)
        pg.wait_for_timeout(430)   # 이전 팝업 잔상 제거
        ti = tray_index(pg, "gimbap"); dom_click(pg, '.tray-slot[data-idx="%d"]' % ti)
        pg.wait_for_timeout(170)
        shot(pg, "06_map_beach_rain.png")
        fit(pg, "영업(해변·비)")
        # 하교 러시 (강제 이벤트)
        seed(pg, {"v": 3, "day": 2, "coins": 0})
        qa(pg, "function(){ q.setForceEvent('school'); return true; }")
        dom_click(pg, "#btnStart"); wait_phase(pg, "intro")
        check(st(pg)["prepared"]["eventId"] == "school", "하교 러시 이벤트 준비")
        dom_click(pg, "#btnIntroStart"); wait_phase(pg, "play")
        qa(pg, "function(){ q.setSpawn(false); q.setVipLeft(0); return true; }")
        s_sh = quick_serve(pg, "tteok", False, [{"menu": "tteok", "top": None}], "student")
        # 4000×0.25×1.25 = 1250
        check(s_sh["stats"]["tip"] == 1250, "하교 러시: 팁 ×1.25 (1,250원)", s_sh["stats"]["tip"])
        # 야시장 피크 (강제 이벤트 + 밤의 야시장 지점 → 등불 빛가루)
        seed(pg, {"v": 3, "day": 1, "coins": 0, "totalRevenue": 200000, "map": "night"})
        qa(pg, "function(){ q.setForceEvent('nightpeak'); return true; }")
        dom_click(pg, "#btnStart"); wait_phase(pg, "intro")
        check(st(pg)["prepared"]["eventId"] == "nightpeak", "야시장 피크 이벤트 준비")
        dom_click(pg, "#btnIntroStart"); wait_phase(pg, "play")
        pg.wait_for_timeout(700)
        s_np = st(pg)
        check(s_np["fx"]["flags"]["glow"] is True, "야시장 피크·밤의 야시장: 등불 빛가루(Phaser glow) ON")
        qa(pg, "function(){ q.setSpawn(false); q.setVipLeft(0); return true; }")
        s_np2 = quick_serve(pg, "tteok", False, [{"menu": "tteok", "top": None}], "student")
        # 4000×0.25×1.4×1.3 = 1820
        check(s_np2["stats"]["tip"] == 1820, "야시장 피크: 팁 ×1.4 × 지점 1.3 = 1,820원", s_np2["stats"]["tip"])
        qa(pg, "function(){ q.setForceEvent(null); return true; }")

        # ================================================================
        print("== 9. 🎨 트럭 꾸미기 구매 · 장착 · 즉시 반영 · 저장 유지 + 스크린샷 04 ==")
        # ================================================================
        seed(pg, {"v": 3, "day": 2, "coins": 100000})
        start_day(pg)
        qa(pg, "function(){ q.setSpawn(false); q.setVipLeft(0); q.skip(70); return true; }")
        wait_phase(pg, "shop")
        dom_click(pg, "#tabDecor"); pg.wait_for_timeout(150)
        s_d0 = st(pg)
        check(s_d0["decor"] == {"awning": "red", "sign": "wood", "decor": "none"} and s_d0["coins"] == 100000, "꾸미기 기본 상태(클래식 레드·나무·없음)")
        dom_click(pg, '.dc-card[data-decor-kind="awning"][data-decor-id="mint"]'); pg.wait_for_timeout(120)
        s_d1 = st(pg)
        check(s_d1["coins"] == 92000 and "mint" in s_d1["owned"]["awning"] and s_d1["decor"]["awning"] == "mint", "어닝 민트 구매(8,000) → 자동 장착", s_d1["coins"])
        check(pg.evaluate("() => document.getElementById('winAwning').classList.contains('awn-mint') && document.getElementById('heroAwning').classList.contains('awn-mint')"), "어닝 민트: 영업 화면·타이틀에 즉시 반영")
        check(pg.locator(".decor-preview .win-awning.awn-mint").count() == 1, "꾸미기 미리보기 즉시 반영")
        dom_click(pg, '.dc-card[data-decor-kind="sign"][data-decor-id="led"]'); pg.wait_for_timeout(120)
        s_d2 = st(pg)
        check(s_d2["coins"] == 77000 and s_d2["decor"]["sign"] == "led" and pg.evaluate("() => document.getElementById('winSign').dataset.sign === 'led' && document.getElementById('heroPlate').dataset.sign === 'led'"), "LED 간판 구매(15,000) → 즉시 반영")
        dom_click(pg, '.dc-card[data-decor-kind="decor"][data-decor-id="balloon"]'); pg.wait_for_timeout(120)
        s_d3 = st(pg)
        check(s_d3["coins"] == 63000 and s_d3["decor"]["decor"] == "balloon" and pg.evaluate("() => document.getElementById('winDeco').innerHTML.indexOf('🎈') >= 0 && document.getElementById('heroDeco').innerHTML.indexOf('🎈') >= 0"), "축하 풍선 구매(14,000) → 즉시 반영")
        pg.wait_for_timeout(1500)   # 토스트 사라진 뒤 깔끔한 스크린샷
        fit(pg, "상점(꾸미기 적용)")
        shot(pg, "04_shop_staff_decor.png")
        # 보유 아이템 무료 재장착
        dom_click(pg, '.dc-card[data-decor-kind="awning"][data-decor-id="red"]'); pg.wait_for_timeout(100)
        s_d4 = st(pg)
        check(s_d4["coins"] == 63000 and s_d4["decor"]["awning"] == "red" and pg.evaluate("() => document.getElementById('winAwning').classList.contains('awn-red')"), "보유 어닝 재장착은 무료(레드)")
        dom_click(pg, '.dc-card[data-decor-kind="sign"][data-decor-id="neon"]'); pg.wait_for_timeout(100)
        dom_click(pg, '.dc-card[data-decor-kind="decor"][data-decor-id="lights"]'); pg.wait_for_timeout(100)
        s_d5 = st(pg)
        check(s_d5["coins"] == 8000 and s_d5["decor"]["sign"] == "neon" and s_d5["decor"]["decor"] == "lights", "네온 간판(25,000)·별빛 줄전구(30,000) 구매·장착", s_d5["coins"])
        check(pg.locator(".decor-preview .dc-lights i").count() == 9, "별빛 줄전구 전구 9개 렌더")
        # 골드 부족 거부
        pg.evaluate("() => window.__BT.qa.setCoins(1000)")
        dom_click(pg, '.dc-card[data-decor-kind="decor"][data-decor-id="lantern"]'); pg.wait_for_timeout(120)
        s_d6 = st(pg)
        check(s_d6["coins"] == 1000 and s_d6["decor"]["decor"] == "lights" and "lantern" not in s_d6["owned"]["decor"], "골드 부족 시 미구매(잠금 유지)")
        # 저장 유지 + 영업 화면 반영
        pg.reload(wait_until="load"); pg.wait_for_timeout(500)
        s_dr = st(pg)
        check(s_dr["decor"] == {"awning": "red", "sign": "neon", "decor": "lights"} and "neon" in s_dr["owned"]["sign"] and s_dr["coins"] == 1000, "새로고침 후 꾸미기 구매·장착 유지", s_dr["decor"])
        check(pg.evaluate("() => document.getElementById('heroPlate').dataset.sign === 'neon' && document.getElementById('heroDeco').querySelector('.dc-lights') !== null"), "타이틀에 저장된 꾸미기 적용")
        start_day(pg)
        check(pg.evaluate("() => { const a = document.getElementById('winAwning'); const s = document.getElementById('winSign'); return a.classList.contains('awn-red') && s.dataset.sign === 'neon' && document.getElementById('winDeco').querySelector('.dc-lights') !== null; }"), "영업 화면에 꾸미기(레드 어닝·네온 간판·줄전구) 적용")
        shot(pg, "extra_play_decor_lights.png")

        # ================================================================
        print("== 10. 🍳 5일차 풀업그레이드 · 무한 경영 · 스크린샷 02 & 05 ==")
        # ================================================================
        # ---- (A) 스크린샷 02 전용 장면: 개선된 떡볶이 솥(진한 붉은 양념)·김밥 도마·슬러시 머신 + 조리 김/기포 + 서빙 이펙트 ----
        fixture02 = {
            "v": 3, "day": 4, "coins": 0, "sound": False,
            "st": {"tteok": 2, "eomuk": 2, "gimbap": 2, "fry": 2, "drink": 3},
            "house": {"sign": 2, "music": 1, "service": 1, "interior": 2},
            "best": {}, "infiniteUnlocked": False, "totalRevenue": 0, "map": "school", "staff": 0,
        }
        seed(pg, fixture02)
        start_day(pg)
        qa(pg, "function(){ q.setSpawn(false); q.setVipLeft(0); return true; }")
        pg.evaluate("() => window.__BT.qa.spawnAt(0, 'student', [{menu:'tteok', top:null}])")
        pg.evaluate("() => window.__BT.qa.spawnAt(1, 'office', [{menu:'gimbap', top:null}])")
        pg.evaluate("() => window.__BT.qa.spawnAt(2, 'grandma', [{menu:'drink', top:null}, {menu:'eomuk', top:null}])")
        pg.wait_for_timeout(160)
        dom_click(pg, '.ing-chip[data-menu="tteok"]')
        dom_click(pg, '.ing-chip[data-menu="gimbap"]')
        pg.wait_for_timeout(850)
        qa(pg, "function(){ q.ready('drink', true); return true; }")
        dom_click(pg, '.station[data-st="drink"]'); pg.wait_for_timeout(30)
        qa(pg, "function(){ q.ready('tteok', true); return true; }")
        dom_click(pg, '.station[data-st="tteok"]'); pg.wait_for_timeout(30)
        qa(pg, "function(){ q.ready('gimbap', true); return true; }")
        dom_click(pg, '.station[data-st="gimbap"]'); pg.wait_for_timeout(30)
        s02a = st(pg)
        check(sum(1 for d in s02a["tray"] if d) == 3 and s02a["trayCount"] == 3, "스크린샷 02 준비: 트레이 3칸에 떡·김밥·슬러시 완성 접시", s02a["tray"])
        dom_click(pg, '.ing-chip[data-menu="tteok"]')
        dom_click(pg, '.ing-chip[data-menu="gimbap"]')
        pg.wait_for_timeout(760)
        ti = tray_index(pg, "tteok"); dom_click(pg, '.tray-slot[data-idx="%d"]' % ti)
        pg.wait_for_timeout(150)
        shot(pg, "02_play_improved_art.png")
        s02 = st(pg)
        check(s02["stats"]["items"] >= 1 and any(x["state"] == "cooking" for stt in s02["stations"] for x in stt["slots"]), "스크린샷 02: 조리 중 김·기포 + 서빙 이펙트 + 개선 아트", {"items": s02["stats"]["items"]})
        check(s02["fx"]["spawned"] > 20, "스크린샷 02: Phaser 파티클 방출 확인", s02["fx"]["spawned"])
        fit(pg, "영업(개선 아트)")
        img02 = pg.evaluate("() => Array.from(document.images).filter(i => /st_tteok_lv1|st_gimbap|st_drink|food_tteok|food_gimbap|food_drink/.test(i.src)).map(i => ({ src: i.src.split('/').pop(), ok: i.complete && i.naturalWidth > 0 }))")
        check(len(img02) >= 5 and all(x["ok"] for x in img02), "개선 아트 에셋(떡볶이·김밥·슬러시) 로드 100%", img02)
        # 타이틀로 돌아가 5일차 클리어 픽스처로
        dom_click(pg, "#btnPause"); pg.wait_for_timeout(100); dom_click(pg, "#btnQuit"); pg.wait_for_timeout(150)

        fixture5 = {
            "v": 3, "day": 5, "coins": 30000, "sound": False,
            "st": {"tteok": 4, "eomuk": 3, "gimbap": 4, "fry": 4, "drink": 4},
            "house": {"sign": 3, "music": 2, "service": 2, "interior": 2},
            "best": {"1": {"stars": 2, "revenue": 50000}, "2": {"stars": 2, "revenue": 75000}, "3": {"stars": 2, "revenue": 100000}, "4": {"stars": 2, "revenue": 140000}},
            "infiniteUnlocked": False, "totalRevenue": 400000, "map": "school",
            "staff": 2, "vipStamps": 1, "vipTipBonus": 0, "vipClaimed": [],
            "owned": {"awning": ["red", "mint"], "sign": ["wood", "led"], "decor": ["none", "lantern"]},
            "decor": {"awning": "mint", "sign": "led", "decor": "lantern"},
        }
        seed(pg, fixture5)
        s_f5 = st(pg)
        check(s_f5["mapUnlocked"]["night"] and s_f5["mapUnlocked"]["beach"], "5일차: 야시장·해변 모두 해금")
        dom_click(pg, "#btnStart"); wait_phase(pg, "intro")
        si5 = st(pg)
        check(si5["prepared"]["eventId"] == "fever" and si5["prepared"]["topRate"] > 0, "5일차 고정 이벤트 = 황금 피버 타임 · 토핑 등장")
        dom_click(pg, "#btnIntroStart"); wait_phase(pg, "play")
        s5 = st(pg)
        check(s5["trayCount"] == 3 and s5["slotsCount"] == 3, "인테리어 Lv.2 → 트레이 3칸 · 손님 3자리")
        stt5 = {x["id"]: x for x in s5["stations"]}
        check(len(stt5["tteok"]["slots"]) == 3 and stt5["tteok"]["autoOn"] is True, "떡볶이 Lv.4: 3구 + 자동 조리")
        check(stt5["drink"]["autoOn"] is True and len(stt5["drink"]["slots"]) == 3, "슬러시 머신 Lv.4: 자동 조리 + 3구")
        check(stt5["fry"]["autoOn"] is True, "튀김 Lv.4: 자동 조리")
        check(pg.evaluate("() => document.querySelector('.station[data-st=tteok] .st-art').getAttribute('src').indexOf('lv3') >= 0"), "떡볶이 Lv.3+ 황동·인덕션 외형")
        check(pg.locator(".top-chip").count() == 2, "토핑 칩 2종")
        check(pg.locator("#staffBadge").is_visible() and "Lv.2" in pg.locator("#sbLv").inner_text(), "알바 Lv.2 배지 표시")
        check(pg.evaluate("() => document.getElementById('winAwning').classList.contains('awn-mint') && document.getElementById('winSign').dataset.sign === 'led' && document.getElementById('winDeco').innerHTML.indexOf('🏮') >= 0"), "픽스처 꾸미기(민트 어닝·LED 간판·종이 등불) 적용")
        fit(pg, "영업(5일차 업그레이드)")
        pg.wait_for_timeout(450)
        s5a = st(pg)
        stt5a = {x["id"]: x for x in s5a["stations"]}
        check(any(x["state"] in ("cooking", "ready") for x in stt5a["tteok"]["slots"]), "떡볶이 Lv.4 자동 조리 시작")
        check(any(x["state"] in ("cooking", "ready") for x in stt5a["drink"]["slots"]), "슬러시 Lv.4 자동 채움 시작")
        check(any(x["state"] in ("cooking", "ready") for x in stt5a["fry"]["slots"]), "튀김 Lv.4 자동 조리 시작")
        # 스크린샷 02: 개선된 떡볶이·김밥·음료 아트 + 조리 김/기포 + 코인/팝업 (실제 플레이 중)
        # 계속 자동 플레이로 5일차 클리어까지
        s_mid5 = fast_autoplay(pg, 80)
        check(s_mid5 and s_mid5.get("phase") == "shop", "5일차 영업 종료", s_mid5 and s_mid5.get("phase"))
        wait_phase(pg, "shop")
        s_shop5 = st(pg)
        b5 = (s_shop5.get("best") or {}).get("5")
        check(s_shop5["infiniteUnlocked"] is True, "5일차 ★1 클리어 → 무한 경영 해금 (5일차 최고 매출 %s)" % (b5,), b5)
        check(s_shop5["day"] == 6, "다음 날 = 6일차", s_shop5["day"])
        check(pg.locator("#resBanner").is_visible() and "무한 경영" in pg.locator("#resBanner").inner_text(), "결과 배너 무한 경영 해금")
        fit(pg, "결과·상점(5일차)")
        dom_click(pg, "#btnNextDay"); wait_phase(pg, "intro")
        s6 = st(pg)
        check(s6["prepared"]["day"] == 6 and s6["prepared"]["eventId"] in ("rain", "school", "tv", "picnic", "fever", "nightpeak"), "6일차 무한 경영: 랜덤 이벤트 6종 중 하나", s6["prepared"])
        check(s6["prepared"]["targets"][0] == 151000, "6일차 ★1 목표 = 135,000 × 1.12 = 151,000", s6["prepared"]["targets"])
        # ---- (B) 스크린샷 05 전용: 밤의 야시장 + 꾸미기(민트 어닝·LED 간판·종이 등불) + 야시장 피크 ----
        dom_click(pg, "#btnPause"); pg.wait_for_timeout(100)
        dom_click(pg, "#btnQuit"); pg.wait_for_timeout(150)
        fixture06 = {
            "v": 3, "day": 6, "coins": 25000, "sound": False,
            "st": {"tteok": 4, "eomuk": 3, "gimbap": 4, "fry": 2, "drink": 4},
            "house": {"sign": 3, "music": 2, "service": 2, "interior": 2},
            "best": {"1": {"stars": 2, "revenue": 50000}, "2": {"stars": 2, "revenue": 75000}, "3": {"stars": 2, "revenue": 100000}, "4": {"stars": 2, "revenue": 140000}, "5": {"stars": 2, "revenue": 180000}},
            "infiniteUnlocked": True, "totalRevenue": 600000, "map": "night", "staff": 0,
            "vipStamps": 2, "vipTipBonus": 0, "vipClaimed": [],
            "owned": {"awning": ["red", "mint"], "sign": ["wood", "led"], "decor": ["none", "lantern"]},
            "decor": {"awning": "mint", "sign": "led", "decor": "lantern"},
        }
        seed(pg, fixture06)
        qa(pg, "function(){ q.setForceEvent('nightpeak'); return true; }")
        start_day(pg)
        s6p = st(pg)
        check(s6p["infinite"] is True and s6p["mapId"] == "night" and s6p["eventId"] == "nightpeak", "6일차 무한 경영 · 밤의 야시장 · 🌃 야시장 피크", (s6p["day"], s6p["mapId"], s6p["eventId"]))
        check(pg.evaluate("() => document.getElementById('winBg').className.indexOf('map-night') >= 0"), "밤의 야시장 등불·네온 배경 적용")
        check(pg.evaluate("() => document.getElementById('winAwning').classList.contains('awn-mint') && document.getElementById('winSign').dataset.sign === 'led' && document.getElementById('winDeco').innerHTML.indexOf('🏮') >= 0"), "밤의 야시장 + 꾸미기(민트 어닝·LED 간판·종이 등불) 적용")
        qa(pg, "function(){ q.setSpawn(false); q.setVipLeft(0); return true; }")
        pg.evaluate("() => window.__BT.qa.spawnAt(0, 'grandma', [{menu:'tteok', top:null}, {menu:'eomuk', top:null}])")
        pg.evaluate("() => window.__BT.qa.spawnAt(1, 'office', [{menu:'gimbap', top:null}])")
        pg.evaluate("() => window.__BT.qa.spawnAt(2, 'student', [{menu:'drink', top:null}])")
        pg.wait_for_timeout(160)
        dom_click(pg, '.ing-chip[data-menu="eomuk"]')
        dom_click(pg, '.ing-chip[data-menu="fry"]')
        pg.wait_for_timeout(760)
        s6a = st(pg)
        check(s6a["fx"]["flags"]["glow"] is True and s6a["fx"]["spawned"] > 0, "야시장 피크: 등불 빛가루(Phaser glow) 실제 방출", s6a["fx"]["flags"])
        qa(pg, "function(){ q.ready('drink', true); return true; }")
        dom_click(pg, '.station[data-st="drink"]'); pg.wait_for_timeout(30)
        qa(pg, "function(){ q.ready('tteok', true); return true; }")
        dom_click(pg, '.station[data-st="tteok"]'); pg.wait_for_timeout(30)
        qa(pg, "function(){ q.ready('gimbap', true); return true; }")
        dom_click(pg, '.station[data-st="gimbap"]'); pg.wait_for_timeout(30)
        dom_click(pg, '.ing-chip[data-menu="eomuk"]')
        pg.wait_for_timeout(840)
        ti = tray_index(pg, "tteok"); dom_click(pg, '.tray-slot[data-idx="%d"]' % ti)
        pg.wait_for_timeout(160)
        shot(pg, "05_map_nightmarket.png")
        s6s = st(pg)
        check(s6s["stats"]["items"] >= 1 and sum(1 for c in s6s["custs"] if c.get("state") == "wait") == 3, "스크린샷 05: 3명 손님 + 밤의 야시장 + 꾸미기 + 파티클", {"items": s6s["stats"]["items"], "custs": sum(1 for c in s6s["custs"] if c.get("state") == "wait")})
        fit(pg, "영업(밤의 야시장)")
        # 6일차 클리어 → 7일차 진행 (풀업그레이드 픽스처로)
        dom_click(pg, "#btnPause"); pg.wait_for_timeout(100); dom_click(pg, "#btnQuit"); pg.wait_for_timeout(150)
        qa(pg, "function(){ q.setForceEvent(null); return true; }")
        fixture06b = dict(fixture06)
        fixture06b["st"] = {"tteok": 4, "eomuk": 4, "gimbap": 4, "fry": 4, "drink": 4}
        fixture06b["staff"] = 3
        fixture06b["map"] = "school"
        seed(pg, fixture06b)
        start_day(pg)
        s6b = st(pg)
        check(s6b["infinite"] is True and len([x for x in s6b["stations"] if x["menuUnlocked"]]) == 5, "6일차: 무한 경영 · 5종 풀메뉴")
        fast_autoplay(pg, 85)
        wait_phase(pg, "shop")
        s7 = st(pg)
        check(s7["day"] == 7, "6일차 클리어 → 7일차 진행(무한 경영)", s7["day"])

        # ================================================================
        print("== 11. 💾 v2 → v3 세이브 자동 마이그레이션 · 손상 세이브 방어 ==")
        # ================================================================
        v2save = {"v": 2, "day": 4, "coins": 12345, "sound": False,
                  "st": {"tteok": 4, "eomuk": 3, "gimbap": 2, "fry": 1, "drink": 3},
                  "house": {"sign": 2, "music": 1, "service": 2, "interior": 1},
                  "best": {"1": {"stars": 3, "revenue": 60000}, "2": {"stars": 2, "revenue": 80000}, "3": {"stars": 2, "revenue": 110000}},
                  "infiniteUnlocked": False}
        pg.evaluate("(o) => { localStorage.clear(); localStorage.setItem('bunsik.save.v2', JSON.stringify(o)); }", v2save)
        pg.reload(wait_until="load"); pg.wait_for_timeout(600)
        smg = st(pg)
        check(smg["migrated"] is True and smg["day"] == 4 and smg["coins"] == 12345 and smg["sound"] is False, "v2 세이브 자동 이어받기(일차·금액·소리)", {k: smg[k] for k in ("migrated", "day", "coins", "sound")})
        check(smg["st"] == v2save["st"] and smg["house"] == v2save["house"] and smg["best"] == v2save["best"], "v2 조리기구·가게·최고기록 그대로 유지")
        check(smg["totalRevenue"] == 250000, "v2 누적 매출 = 최고 매출 합(60k+80k+110k=250,000) 이관", smg["totalRevenue"])
        check(smg["staff"] == 0 and smg["vipStamps"] == 0 and smg["decor"] == {"awning": "red", "sign": "wood", "decor": "none"} and smg["map"] == "school", "v3 신규 필드 기본값(알바0·도장0·기본 꾸미기·학교 앞)")
        check(smg["mapUnlocked"]["night"] is True, "이관된 4일차·누적 250,000원 → 밤의 야시장 해금")
        v3raw = pg.evaluate("() => JSON.parse(localStorage.getItem('bunsik.save.v3') || 'null')")
        v2raw = pg.evaluate("() => JSON.parse(localStorage.getItem('bunsik.save.v2') || 'null')")
        check(v3raw and v3raw.get("v") == 3 and v3raw.get("staff") == 0, "v3 키로 저장 완료")
        check(v2raw and v2raw.get("v") == 2, "v2 원본 키는 보존(롤백 안전)")
        fit(pg, "타이틀(v2 이관)")
        # 손상 세이브 방어
        pg.evaluate("() => { localStorage.clear(); localStorage.setItem('bunsik.save.v3', '{broken json'); }")
        pg.reload(wait_until="load"); pg.wait_for_timeout(500)
        sc = st(pg)
        check(sc and sc["phase"] == "home" and sc["day"] == 1, "손상된 v3 세이브 → 새 게임으로 안전 복구")
        pg.evaluate("() => { localStorage.clear(); localStorage.setItem('bunsik.save.v3', JSON.stringify({v:3, day:'x', coins:-5, staff:99, map:'moon', decor:{awning:'hack', sign:'x', decor:'y'}, owned:{awning:['hack'], sign:[], decor:[]}, vipClaimed:['x']})); }")
        pg.reload(wait_until="load"); pg.wait_for_timeout(500)
        sx = st(pg)
        check(sx and sx["day"] == 1 and sx["coins"] == 0 and sx["staff"] == 3 and sx["map"] == "school" and sx["decor"] == {"awning": "red", "sign": "wood", "decor": "none"} and sx["owned"]["awning"] == ["red"], "변조된 v3 세이브 값 정리(클램프·기본값)", {k: sx[k] for k in ("day", "coins", "staff", "map", "decor")} if sx else None)

        # ================================================================
        print("== 12. 🌙 강제 다크(색 반전) 방어 ==")
        # ================================================================
        dctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True, is_mobile=True, color_scheme="dark")
        dpg = new_page(dctx, errors)
        pg.evaluate("() => { localStorage.clear(); }")
        pg.reload(wait_until="load"); pg.wait_for_timeout(600)
        light_home = pg.screenshot()
        dpg.goto(URL, wait_until="load"); dpg.wait_for_timeout(600)
        dpg.evaluate("() => { localStorage.clear(); }"); dpg.reload(wait_until="load"); dpg.wait_for_timeout(600)
        dark_home = dpg.screenshot()
        same = (light_home == dark_home)
        if not same:
            from PIL import Image, ImageChops
            a = Image.open(io.BytesIO(light_home)).convert("RGB"); b = Image.open(io.BytesIO(dark_home)).convert("RGB")
            diff = ImageChops.difference(a, b); bbox = diff.getbbox()
            # 픽셀 차이 비율 계산
            import numpy as np
            na = np.asarray(a).astype(int); nb = np.asarray(b).astype(int)
            nz = int((np.abs(na - nb).sum(-1) > 6).sum()); tot = na.shape[0] * na.shape[1]
            ratio = nz / tot
            note("dark_diff_ratio", round(ratio, 6)); note("dark_diff_bbox", bbox)
            check(ratio <= 0.001, "강제 다크에서도 타이틀 픽셀 차이 ≈ 0 (차이 %.3f%%)" % (ratio * 100), {"bbox": bbox, "ratio": ratio})
            shot(dpg, "extra_dark_title.png")
        else:
            note("dark_diff_ratio", 0.0)
            check(True, "강제 다크에서도 타이틀 픽셀 완전 동일(반전 0)")
            shot(dpg, "extra_dark_title.png")
        dom_click(dpg, "#btnStart"); wait_phase(dpg, "intro"); dom_click(dpg, "#btnIntroStart"); wait_phase(dpg, "play")
        dpg.wait_for_timeout(1200)
        dk = dpg.evaluate("() => ({ bg: getComputedStyle(document.body).backgroundColor, hud: getComputedStyle(document.querySelector('.hud')).backgroundColor, cs: getComputedStyle(document.documentElement).colorScheme, app: getComputedStyle(document.getElementById('app')).backgroundImage }) ")
        check("rgb(243, 223, 196)" in dk["bg"] and "rgb(255, 248, 236)" in dk["hud"] and "light" in (dk["cs"] or ""), "강제 다크에서도 밝은 배경·HUD 색 유지", dk)
        shot(dpg, "extra_dark_play.png")
        dctx.close()

        # ================================================================
        print("== 13. FPS · 로딩 · 이미지 100% (영업 중 실측) ==")
        # ================================================================
        seed(pg, {"v": 3, "day": 3, "coins": 0, "totalRevenue": 600000, "map": "beach", "staff": 1})
        start_day(pg)
        qa(pg, "function(){ q.setSpawn(false); q.setVipLeft(0); return true; }")
        # 파티클 폭발 + 빗방울 동시에 띄워 놓고 1.5초 FPS 측정
        pg.evaluate("() => window.__BT.qa.spawnAt(0, 'student', [{menu:'tteok', top:null}])")
        dom_click(pg, '.ing-chip[data-menu="tteok"]')
        pg.wait_for_timeout(300)
        qa(pg, "function(){ q.ready('tteok', true); return true; }")
        dom_click(pg, '.station[data-st="tteok"]'); pg.wait_for_timeout(30)
        ti = tray_index(pg, "tteok"); dom_click(pg, '.tray-slot[data-idx="%d"]' % ti)
        fps_samples = []
        for _ in range(16):
            pg.wait_for_timeout(100)
            fps_samples.append(st(pg)["fx"]["fps"])
        fps_avg = round(sum(fps_samples[3:]) / max(1, len(fps_samples[3:])), 1) if len(fps_samples) > 3 else 0
        note("fps_samples", fps_samples)
        note("fps_avg", fps_avg)
        check(fps_avg >= 45, "Phaser 파티클 레이어 영업 중 FPS 평균 ≥ 45 (목표 60)", fps_avg)
        fx_now = st(pg)["fx"]
        check(fx_now["spawned"] > 100 and fx_now["alive"] > 0, "파티클 누적 방출·활성 확인", {"spawned": fx_now["spawned"], "alive": fx_now["alive"]})
        allimg2 = pg.evaluate("() => { const a = Array.from(document.images); return { n: a.length, bad: a.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src) }; }")
        check(allimg2["bad"] == [], "영업 화면 이미지 100%% 로드 (%d장)" % allimg2["n"], allimg2)
        # 레이아웃 깊이 확인: 화면 밖으로 넘친 요소?
        ov = pg.evaluate("() => { const d = document.documentElement; return { sw: d.scrollWidth, sh: d.scrollHeight, iw: innerWidth, ih: innerHeight }; }")
        check(ov["sw"] <= ov["iw"] + 1 and ov["sh"] <= ov["ih"] + 1, "영업 화면 844/844 핏", ov)

        # ================================================================
        print("== 14. 대문 · 다른 게임 회귀 0 ==")
        # ================================================================
        if not LIVE:
            r = subprocess.run(["git", "-C", REPO, "diff", "--name-only", "HEAD"], capture_output=True, text=True)
            changed = [x for x in r.stdout.strip().split("\n") if x]
            outside = [x for x in changed if not x.startswith("games/bunsik-tycoon/")]
            check(outside == [], "변경 파일이 games/bunsik-tycoon/ 안에만 있음 (대문·다른 게임 회귀 0)", outside)
            for fn in ("index.html", "games.js", "portal.js", "sitemap.xml", "robots.txt", "ads.txt", "CNAME"):
                rr = subprocess.run(["git", "-C", REPO, "diff", "--name-only", "HEAD", "--", fn], capture_output=True, text=True)
                check(rr.stdout.strip() == "", "루트 " + fn + " 수정 0", rr.stdout.strip())
            root_html = open(os.path.join(REPO, "index.html"), encoding="utf-8", errors="ignore").read()
            check("bunsik-tycoon" in root_html and "골목 분식" in root_html, "대문에 골목 분식 푸드트럭 카드 유지")
            # 다른 게임 파일 샘플 존재 확인
            for g in ("chess", "janggi", "omok", "sudoku", "minesweeper", "2048", "water-sort", "bus-404"):
                if os.path.isdir(os.path.join(REPO, "games", g)):
                    check(os.path.isfile(os.path.join(REPO, "games", g, "index.html")), "다른 게임 폴더 정상: /games/" + g + "/")
            check(os.path.isdir(os.path.join(REPO, "matgo")) and os.path.isfile(os.path.join(REPO, "matgo", "index.html")), "다른 게임 폴더 정상: /matgo/")
        else:
            import urllib.request
            def status(u, full=False):
                try:
                    rq = urllib.request.Request(u, headers={"Cache-Control": "no-cache"})
                    with urllib.request.urlopen(rq, timeout=30) as r:
                        return r.status, r.read().decode("utf-8", "ignore") if full else r.read(200000).decode("utf-8", "ignore")
                except Exception as e:
                    return None, str(e)
            c0, body = status(BASE + "/?notrack=1&v=%d" % int(time.time()))
            check(c0 == 200 and "bunsik-tycoon" in body, "라이브 대문 HTTP 200 · 골목 분식 카드 유지")
            for path in ("/games/bunsik-tycoon/", "/games/chess/", "/games/sudoku/", "/games/minesweeper/", "/games/bus-404/", "/matgo/"):
                cs, _ = status(BASE + path)
                check(cs == 200, "라이브 정상 응답 " + path, cs)
            # 이 게임의 vendor/phaser 가 라이브에서 같은 크기로 내려오는지
            ph_s, ph_body = status(BASE + "/games/bunsik-tycoon/vendor/phaser.min.js", full=True)
            check(ph_s == 200 and len(ph_body) > 1000000 and "Phaser" in ph_body[:400], "라이브 Phaser 벤더 스크립트 정상 서빙(%d bytes)" % len(ph_body), (ph_s, len(ph_body)))

        # ================================================================
        print("== 15. 콘솔·페이지·요청 에러 ==")
        # ================================================================
        errs = [e for e in errors if "hancum-track" not in e and "notrack" not in e and "analytics/event" not in e]
        check(len(errs) == 0, "콘솔/페이지/HTTP 에러 0", errs[:8])
        br.close()

    report["fails"] = fails
    report["shots"] = shots
    report["finished"] = time.strftime("%Y-%m-%d %H:%M:%S")
    rp = os.path.join(OUT, "qa_report.json")
    json.dump(report, open(rp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    total = len(report["checks"]); passed = sum(1 for c in report["checks"] if c["ok"])
    print("\n==== QA 결과: %d/%d PASS · FAIL %d ====" % (passed, total, len(fails)))
    for f in fails:
        print("  FAIL:", f)
    print("report:", rp)
    sys.exit(0 if not fails else 1)


if __name__ == "__main__":
    main()
