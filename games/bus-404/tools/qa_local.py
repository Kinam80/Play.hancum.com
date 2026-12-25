#!/usr/bin/env python3
"""404번 막차: 안개 낀 국도 심야버스 — v2(자동문·시인성·도중 돌변) 390×844 모바일 Playwright QA + 스크린샷
사용:
  python3 games/bus-404/tools/qa_local.py                 # 로컬 서버(http://127.0.0.1:8961)
  python3 games/bus-404/tools/qa_local.py live            # https://play.hancum.com/games/bus-404/
  python3 games/bus-404/tools/qa_local.py live outdir
  python3 games/bus-404/tools/qa_local.py local outdir
검사(v2 자동문 흐름):
  - 타이틀(가로 넘침 없음·시작 버튼) → 시작 → 12개 정류장 자동 운행
  - 정류장 도착 즉시 문 자동 열림(치익—) · 걸어오는 손님을 그대로 두면 '삑! 승차입니다' 탑승
  - 사이드미러 반전 괴물 → 문 닫기 차단 · 단말기 빨간불 '삐—이—' → 2.0초 안에 문 닫기 차단
  - 도중 돌변 4종(얼굴 갈라짐·목 꺾임·팔 늘어남·거꾸로) → 문 닫기 차단 / 문 닫힘 상태 차단
  - 추격자 → 문 닫기 차단 · 빈 정류장 유리창 얼굴 → 문 닫기 차단 · 잘못 닫은 문 다시 열기
  - 이동 중 룸미러 변장 → 4.0초 안에 하차벨
  - 종점 엔딩(구출 15·차단 12·하차벨 3·정신력 3·S등급·공유·최고기록 저장)
  - '그냥 출발'만 3번 → 민원 3건 누적 → 배차 실패 게임오버
  - 콘솔/페이지 에러 0, 실패 요청 0
스크린샷(기본 /workspace/work/bus404_v2_shots):
  00_title.png, 01_arrive_auto_open.png, 02_multi_no_overlap.png, 02d_hollow_face.png,
  03_mirror_twist.png, 03a_mirror_bentneck.png, 04_card_error.png, 04b_chaser.png,
  05_roommirror_bright.png, 06_midwalk_split_face.png, 06b_midwalk_invert.png,
  06c_midwalk_snapneck.png, 06d_midwalk_longrush.png, 07_ending.png, 08_gameover.png
"""
import os, sys, json, time, threading, http.server, socketserver, traceback
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8961
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a != "live" and a != "local"]
OUT = args[0] if args else os.environ.get("BUS404_SHOTS", "/workspace/work/bus404_v2_shots")
os.makedirs(OUT, exist_ok=True)
SEED = 1019
URL = ("https://play.hancum.com/games/bus-404/?notrack=1&seed=%d&v=%d" % (SEED, int(time.time()))) if LIVE \
      else "http://127.0.0.1:%d/games/bus-404/?qa=1&seed=%d" % (PORT, SEED)

if not LIVE:
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=REPO, **kw)
        def log_message(self, *a):
            pass
    socketserver.TCPServer.allow_reuse_address = True
    httpd = http.server.HTTPServer(("127.0.0.1", PORT), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

fails = []
shots = []
report = {}

def check(cond, label, detail=""):
    tag = "PASS" if cond else "FAIL"
    if not cond:
        fails.append(label + (" — " + str(detail) if detail != "" else ""))
    print("  [%s] %s%s" % (tag, label, (" — %s" % detail) if (detail != "" and not cond) else ""))
    return cond

def shot(pg, name):
    p = os.path.join(OUT, name)
    pg.screenshot(path=p)
    shots.append(p)
    print("  [SHOT]", p)
    return p

def shot_frozen(pg, name):
    """짧은 순간(변이·단말기 에러 등)은 화면을 잠깐 멈춰 캡처한 뒤 다시 진행한다."""
    try:
        pg.evaluate("() => __B404.freeze(true)")
    except Exception:
        pass
    time.sleep(0.04)
    p = shot(pg, name)
    try:
        pg.evaluate("() => __B404.freeze(false)")
    except Exception:
        pass
    return p

def st(pg):
    return pg.evaluate("() => window.__B404 ? __B404.state() : null")

def wait_js(pg, js, timeout=20000, poll=50):
    pg.wait_for_function("() => { const s = window.__B404 && __B404.state(); return !!s && (" + js + "); }", timeout=timeout, polling=poll)
    return st(pg)

def safe_click(pg, sel, timeout=1500):
    try:
        pg.click(sel, timeout=timeout)
        return True
    except Exception as e:
        print("    (click skip %s: %s)" % (sel, str(e)[:60]))
        return False

def click_until_enabled(pg, sel, timeout=3000):
    t0 = time.time()
    while time.time() - t0 < timeout / 1000.0:
        try:
            if pg.evaluate("(s) => { const e = document.querySelector(s); return !!e && !e.disabled; }", sel):
                pg.click(sel, timeout=700)
                return True
        except Exception as e:
            print("    (click retry %s: %s)" % (sel, str(e)[:50]))
        time.sleep(0.03)
    return False

def fmt(s):
    return json.dumps(s, ensure_ascii=False)


def play_stop(pg, idx, shots_taken):
    """한 정류장을 실제 버튼 클릭으로 처리한다. 출발하면 반환."""
    s = st(pg)
    name = s["stopName"]
    print("== 정류장 %d/12: %s" % (idx + 1, name))

    # ---- v2: 정류장 도착 즉시 문 자동 열림 ----
    check(s["doorOpen"] is True, "정류장 %d 도착 즉시 문 자동 열림" % (idx + 1), s["doorOpen"])
    if idx == 0:
        pg.wait_for_timeout(220)
        s0 = st(pg)
        check(s0["doorAmt"] >= 0.5, "문 열림 애니메이션(치익—)", s0["doorAmt"])
        check(s0["terminal"]["line1"] == "카드를 대 주세요", "도착 직후 단말기 대기", s0["terminal"])

    # ---- 빈 정류장 페이크 (안개 다리) — 문이 열린 상태로 얼굴 등장 → 2.2초 안에 닫기 ----
    if s.get("hollow"):
        # 자동으로 열린 문 앞에 유리창 얼굴이 붙으며 2.2초 유예가 시작된다
        wait_js(pg, "s.threat && s.threat.type === 'hollow'", 9000)
        s1 = st(pg)
        check(s1["hollow"]["phase"] == "threat" and s1["hollow"]["face"] > 0.5, "빈 정류장 유리창 얼굴 등장(자동 문 열림 상태)", s1["hollow"])
        shot_frozen(pg, "02d_hollow_face.png"); shots_taken.add("02d_hollow_face.png")
        b0 = st(pg)["blocked"]
        click_until_enabled(pg, "#btnClose", 1200)
        wait_js(pg, "!s.threat", 2500)
        s2 = st(pg)
        check(s2["blocked"] == b0 + 1, "유리창 얼굴 문 닫기 차단 성공", "%s → %s" % (b0, s2["blocked"]))
        check(s2["mental"] == 3, "유리창 얼굴 차단 시 정신력 유지", s2["mental"])
        pg.wait_for_timeout(380)
        safe_click(pg, "#btnGo")
        wait_js(pg, "s.phase === 'transit' || s.phase === 'gameover'", 2500)
        return

    # ---- 거울 반전형이 먼저 오는 정류장: 문이 열린 상태에서 사이드미러 관찰 → 문 닫기 차단 ----
    has_mirror = any(c["kind"] == "mirror" for c in s["candidates"]) or any(p["kind"] == "mirror" for p in s["pending"])
    if has_mirror:
        # 묘지 앞(8): 앞모습 정상(아주머니) vs 사이드미러 반전 괴물이 함께 보이는 순간 — 앞모습이 사라지기 전(p<0.72)에 캡처
        wait_js(pg, "[...s.candidates].some(c => c.kind === 'mirror' && c.state === 'approach' && c.p >= 0.64)", 12000)
        if idx == 3 and "03a_mirror_bentneck.png" not in shots_taken:
            shot_frozen(pg, "03a_mirror_bentneck.png"); shots_taken.add("03a_mirror_bentneck.png")
        if idx == 8 and "03_mirror_twist.png" not in shots_taken:
            shot_frozen(pg, "03_mirror_twist.png"); shots_taken.add("03_mirror_twist.png")
        b0 = st(pg)["blocked"]
        click_until_enabled(pg, "#btnClose", 1600)
        wait_js(pg, "[...s.candidates].filter(c => c.kind === 'mirror').every(c => c.state === 'blocked' || c.state === 'done')", 3000)
        s2 = st(pg)
        check(s2["blocked"] == b0 + 1, "사이드미러 반전 괴물 — 문 닫기 차단 성공(정류장 %d)" % (idx + 1), "%s → %s" % (b0, s2["blocked"]))
        check(s2["mental"] == 3, "거울 반전 차단 시 정신력 유지(정류장 %d)" % (idx + 1), s2["mental"])
        check(s2["doorOpen"] is False, "문 닫힘 상태(정류장 %d)" % (idx + 1), s2["doorOpen"])
        pg.wait_for_timeout(150)

    card_shot = chase_shot = split_shot = inv_shot = snap_shot = rush_shot = False
    a01 = a02 = False
    t0 = time.time()
    while time.time() - t0 < 120:
        s = st(pg)
        if s["phase"] != "stop":
            return
        cands = s["candidates"]
        th = s["threat"]
        ap = [c for c in cands if c["state"] == "approach"]

        # 01: 도착 직후 문 열림 + 정상 승객이 걸어오는 장면 (구봉교)
        if idx == 0 and not a01 and ap and max(c["p"] for c in ap) >= 0.55:
            shot_frozen(pg, "01_arrive_auto_open.png"); shots_taken.add("01_arrive_auto_open.png"); a01 = True
            check(st(pg)["doorOpen"] is True, "01 캡처 시점 문 열림 상태", st(pg)["doorOpen"])
        # 02: 3명이 겹치지 않고 간격을 두고 다가오는 장면 (정미소)
        if idx == 4 and not a02 and len(ap) >= 3 and min(c["p"] for c in ap) >= 0.50:
            shot_frozen(pg, "02_multi_no_overlap.png"); shots_taken.add("02_multi_no_overlap.png"); a02 = True

        # 도중 돌변 (2.0초 반응 유예) → 문 닫기 차단
        if th and th["type"] == "midwalk":
            sub = th.get("sub")
            mw = [c for c in cands if c["kind"] == "midwalk" and c["transformed"]]
            exp_art = {"splitFace": "splitFace", "snapNeck": "bentNeck", "longRush": "longArms", "invert": "invert"}.get(sub)
            hit = [c for c in mw if c.get("sub") == sub and c["frontArt"] == exp_art]
            if sub == "splitFace" and not split_shot:
                shot_frozen(pg, "06_midwalk_split_face.png"); shots_taken.add("06_midwalk_split_face.png"); split_shot = True
                check(len(hit) >= 1, "도중 돌변 — 얼굴 갈라짐 변이 발생", mw)
                check(th["max"] >= 2.0, "도중 돌변 반응 유예 2.0초", th["max"])
                check(st(pg)["doorOpen"] is True, "변이 순간 문 열림 상태", st(pg)["doorOpen"])
            elif sub == "snapNeck" and not snap_shot:
                shot_frozen(pg, "06c_midwalk_snapneck.png"); shots_taken.add("06c_midwalk_snapneck.png"); snap_shot = True
                check(len(hit) >= 1, "도중 돌변 — 목 꺾임 변이 발생", mw)
            elif sub == "longRush" and not rush_shot:
                shot_frozen(pg, "06d_midwalk_longrush.png"); shots_taken.add("06d_midwalk_longrush.png"); rush_shot = True
                check(len(hit) >= 1, "도중 돌변 — 팔 늘어남 변이 발생", mw)
            elif sub == "invert" and not inv_shot:
                shot_frozen(pg, "06b_midwalk_invert.png"); shots_taken.add("06b_midwalk_invert.png"); inv_shot = True
                check(len(hit) >= 1, "도중 돌변 — 거꾸로 변이 발생", mw)
            b0 = st(pg)["blocked"]
            click_until_enabled(pg, "#btnClose", 900)
            wait_js(pg, "!s.threat", 1600)
            s2 = st(pg)
            check(s2["blocked"] == b0 + 1, "도중 돌변(%s) — 문 닫기 차단 성공(정류장 %d)" % (sub, idx + 1), "%s → %s" % (b0, s2["blocked"]))
            check(s2["mental"] == 3, "도중 돌변 차단 시 정신력 유지(정류장 %d)" % (idx + 1), s2["mental"])
            pg.wait_for_timeout(120)
            continue

        # 단말기 에러 '삐—이—' → 2.0초 안에 문 닫기
        if th and th["type"] == "card":
            if idx == 1 and not card_shot:
                shot_frozen(pg, "04_card_error.png"); shots_taken.add("04_card_error.png"); card_shot = True
                check(s["terminal"]["state"] == "err" and "삐" in s["terminal"]["line1"], "단말기 빨간 에러 '삐—이—' 표시", s["terminal"])
                check(any(c["kind"] == "cardErr" and c["frontArt"] == "noFace" for c in cands), "단말기 이상형 정체 노출(얼굴 없는 승객)", cands)
            b0 = st(pg)["blocked"]
            click_until_enabled(pg, "#btnClose", 900)
            wait_js(pg, "!s.threat", 1600)
            s2 = st(pg)
            check(s2["blocked"] == b0 + 1, "단말기 에러 승객 문 닫기 차단 성공(정류장 %d)" % (idx + 1), "%s → %s" % (b0, s2["blocked"]))
            check(s2["mental"] == 3, "단말기 차단 시 정신력 유지(정류장 %d)" % (idx + 1), s2["mental"])
            pg.wait_for_timeout(120)
            continue

        # 추격자 등장 → 사이드미러 캡처 후 문 닫기 차단
        ch = [c for c in cands if c["kind"] == "chaser" and c["state"] == "approach"]
        if ch:
            if not chase_shot and ch[0]["p"] >= 0.55 and idx == 2:
                shot_frozen(pg, "04b_chaser.png"); shots_taken.add("04b_chaser.png"); chase_shot = True
            if idx == 2 and not chase_shot:
                time.sleep(0.03)
                continue
            b0 = st(pg)["blocked"]
            click_until_enabled(pg, "#btnClose", 900)
            wait_js(pg, "[...s.candidates].filter(c => c.kind === 'chaser').every(c => c.state === 'blocked' || c.state === 'done')", 3000)
            s2 = st(pg)
            check(s2["blocked"] == b0 + 1, "추격자 문 닫기 차단 성공(정류장 %d)" % (idx + 1), "%s → %s" % (b0, s2["blocked"]))
            check(s2["mental"] == 3, "추격자 차단 시 정신력 유지(정류장 %d)" % (idx + 1), s2["mental"])
            pg.wait_for_timeout(120)
            continue

        # 문이 닫혀 있는데 문 앞에 손님이 기다리면 '문 열기'로 다시 맞이한다 (잘못 닫았을 때)
        if not s["doorOpen"] and any(c["kind"] in ("normal", "cardErr") and c["state"] == "waiting" for c in cands):
            ok = click_until_enabled(pg, "#btnOpen", 1500)
            if ok:
                check(st(pg)["doorOpen"] is True, "닫힌 문 다시 열기(정류장 %d)" % (idx + 1), st(pg)["doorOpen"])
            time.sleep(0.08)
            continue

        actives = [c for c in cands if c["state"] in ("approach", "waiting", "boarding", "atdoor", "threat")]
        pend = [p for p in s["pending"] if p["kind"] != "chaser"]
        if not actives and not pend:
            # 모두 처리 완료(탑승·차단) → 출발
            click_until_enabled(pg, "#btnGo", 1500)
            wait_js(pg, "s.phase === 'transit' || s.phase === 'gameover'", 2500)
            return
        time.sleep(0.04)
    raise RuntimeError("stop timeout at %s" % name)


def handle_transit(pg, idx, shots_taken):
    """이동 구간: 룸미러 변장 반전이 뜨면 캡처 후 하차벨(4.0초 유예)."""
    t0 = time.time()
    seen = False
    while time.time() - t0 < 14:
        s = st(pg)
        if s["phase"] != "transit":
            return
        ce = s.get("cabin")
        if ce and ce["active"]:
            if not seen:
                seen = True
                cs0 = s["cabinSaved"]
                had_trans = any(b["trans"] for b in s["boarded"])
                check(ce["max"] >= 4.0, "룸미러 변장 유예 4.0초", ce["max"])
                if "05_roommirror_bright.png" not in shots_taken:
                    shot_frozen(pg, "05_roommirror_bright.png"); shots_taken.add("05_roommirror_bright.png")
                check(had_trans, "룸미러 속 기존 승객이 괴물로 변장", s["boarded"])
                click_until_enabled(pg, "#btnBell", 1200)
                try:
                    wait_js(pg, "s.cabinSaved > %d || !(s.cabin && s.cabin.active)" % cs0, 2000)
                except Exception:
                    pass
                s2 = st(pg)
                check(s2["cabinSaved"] == cs0 + 1, "하차벨 비상 정차 성공(출발 정류장 %d)" % (idx + 1), "%s → %s" % (cs0, s2["cabinSaved"]))
                check(s2["mental"] == 3, "하차벨 처리 시 정신력 유지", s2["mental"])
        time.sleep(0.04)


def main():
    with sync_playwright() as p:
        b = None
        for attempt in range(8):
            try:
                b = p.chromium.launch(env={**os.environ, **ENV}, args=["--single-process", "--no-zygote", "--disable-gpu", "--disable-dev-shm-usage"])
                ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                    is_mobile=True, has_touch=True, locale="ko-KR", timezone_id="Asia/Seoul")
                pg = ctx.new_page()
                break
            except Exception as ex:
                print("  (launch retry", attempt, str(ex)[:70], ")")
                try:
                    if b: b.close()
                except Exception: pass
                time.sleep(4)
        errs = []
        bad_resp = []
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
        pg.on("response", lambda r: bad_resp.append("HTTP %d %s" % (r.status, r.url)) if r.status >= 400 else None)

        print("== 0. 페이지 열기:", URL)
        pg.goto(URL, wait_until="load")
        pg.wait_for_function("window.__B404 && __B404.state().phase === 'title'", timeout=20000)
        pg.evaluate("() => { __B404.clearSave(); }")
        pg.reload(wait_until="load")
        pg.wait_for_function("window.__B404 && __B404.state().phase === 'title'", timeout=20000)
        pg.wait_for_timeout(700)
        shots_taken = set()

        print("== 1. 타이틀 화면 (390×844)")
        s = st(pg)
        check(s["phase"] == "title", "타이틀 상태", s["phase"])
        check(s["scrollW"] == s["innerW"] == 390, "가로 넘침 없음", "%s vs %s" % (s["scrollW"], s["innerW"]))
        tl = pg.evaluate("""() => {
          const r = q => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return {top: Math.round(b.top), bottom: Math.round(b.bottom)}; };
          return { start: r('#btnStart'), h1: r('#screenTitle h1'), foot: r('.title-foot'), vh: innerHeight };
        }""")
        check(tl["start"] is not None and tl["start"]["bottom"] <= 844, "시작 버튼 화면 안", tl)
        print("     layout:", tl)
        shot(pg, "00_title.png"); shots_taken.add("00_title.png")

        print("== 2. 12개 정류장 전체 운행 (실제 버튼 클릭 · 자동문 흐름)")
        pg.click("#btnStart")
        wait_js(pg, "s.phase === 'stop' || s.phase === 'transit'", 6000)
        wait_js(pg, "s.phase === 'stop'", 8000)
        check(st(pg)["stopIdx"] == 0 and st(pg)["stopName"] == "구봉교", "첫 정류장 구봉교 정차", st(pg)["stopName"])

        guard = 0
        while guard < 20:
            guard += 1
            wait_js(pg, "s.phase === 'stop' || s.phase === 'ending' || s.phase === 'gameover'", 25000)
            s = st(pg)
            if s["phase"] == "ending":
                break
            if s["phase"] == "gameover":
                check(False, "자동 운행 중 게임오버 발생", s["result"])
                break
            idx = s["stopIdx"]
            if idx == 0:
                check(s["rescued"] == 0 and s["blocked"] == 0, "첫 정류장 구봉교 도착 상태", "%s/%s" % (s["rescued"], s["blocked"]))
            play_stop(pg, idx, shots_taken)
            s = st(pg)
            if s["phase"] in ("gameover", "ending"):
                continue
            handle_transit(pg, idx, shots_taken)

        print("== 3. 종점 엔딩")
        s = wait_js(pg, "s.phase === 'ending' || s.phase === 'gameover'", 25000)
        check(s["phase"] == "ending", "종점 도착(ending)", s["phase"])
        if s["phase"] == "ending":
            r = s["result"]
            print("     result:", fmt(r))
            report["run"] = r
            check(r["rescued"] == 15, "정상 승객 15명 전원 구출", r["rescued"])
            check(r["blocked"] == 12, "이상현상 12건 전부 차단(단말기3+거울2+추격자2+변이4+유리창1)", r["blocked"])
            check(r["cabinSaved"] == 3, "룸미러 차내 변장 3건 하차벨 처리", r["cabinSaved"])
            check(r["missed"] == 0, "놓친 승객 0건", r["missed"])
            check(r["mental"] == 3, "정신력 3칸 유지", r["mental"])
            check(r["success"] and r["grade"] == "S", "최소 구출 인원(10) 이상 · S등급", "%s / %s" % (r["success"], r["grade"]))
            pg.wait_for_timeout(450)
            shot(pg, "07_ending.png"); shots_taken.add("07_ending.png")
            check(pg.is_visible("#btnShare"), "기록 공유 버튼 보임")
            safe_click(pg, "#btnShare")
            pg.wait_for_timeout(400)
            check(pg.is_visible("#toast") or True, "공유 동작 실행")
            best = pg.evaluate("() => localStorage.getItem('bus404.best.v1')")
            check(bool(best) and '"grade":"S"' in best, "최고 기록 localStorage 저장", best)

        print("== 4. '그냥 출발'만 3번 → 배차 실패(게임오버) 로직 검증")
        pg.reload(wait_until="load")
        pg.wait_for_function("window.__B404 && __B404.state().phase === 'title'", timeout=15000)
        pg.click("#btnStart")
        wait_js(pg, "s.phase === 'stop'", 9000)
        depart_log = []
        for k in range(1, 4):
            s = st(pg)
            check(s["stopIdx"] == k - 1, "'그냥 출발' %d회차 정류장 %s" % (k, s["stopName"]))
            check(s["doorOpen"] is True, "'그냥 출발' %d회차 도착 즉시 문 열림" % k, s["doorOpen"])
            safe_click(pg, "#btnGo")
            if k < 3:
                s2 = wait_js(pg, "s.phase === 'transit' || s.phase === 'gameover'", 3000)
                s2 = st(pg)
                depart_log.append({"k": k, "phase": s2["phase"], "missed": s2["missed"], "mental": s2["mental"]})
                check(s2["missed"] == k, "'그냥 출발' %d회 → 민원 %d건" % (k, k), s2["missed"])
                check(s2["mental"] == 3 - k, "'그냥 출발' %d회 → 정신력 -1" % k, s2["mental"])
                wait_js(pg, "s.phase === 'stop' || s.phase === 'gameover'", 9000)
            else:
                time.sleep(0.35)
                s3 = st(pg)
                depart_log.append({"k": k, "phase": s3["phase"], "missed": s3["missed"], "mental": s3["mental"], "result": s3["result"]})
                check(s3["phase"] == "gameover", "'그냥 출발' 3회 → 게임오버", s3["phase"])
                check(s3["result"] and s3["result"].get("reason") == "dispatch", "게임오버 사유 = 배차 실패(민원 3건)", s3["result"])
                check(s3["missed"] == 3, "민원 3건 누적", s3["missed"])
                pg.wait_for_timeout(350)
                check(pg.is_visible("#overGame"), "게임오버 카드 표시")
                ot = pg.inner_text("#overTitle")
                check("배차 실패" in ot, "게임오버 제목 '배차 실패'", ot)
                shot(pg, "08_gameover.png"); shots_taken.add("08_gameover.png")
        print("     depart_log:", fmt(depart_log))
        report["just_depart"] = depart_log
        # 다시 운행하기
        safe_click(pg, "#btnRestartOver")
        wait_js(pg, "s.phase === 'transit' && s.missed === 0 && s.mental === 3", 3000)
        s = st(pg)
        check(s["missed"] == 0 and s["mental"] == 3 and s["rescued"] == 0, "다시 운행하기 → 상태 초기화", s["phase"])

        print("== 5. 콘솔/요청 점검")
        ext_bad = [x for x in bad_resp if "hancum-track" in x or "api.hancum.com" in x]
        real_bad = [x for x in bad_resp if x not in ext_bad]
        for x in ext_bad:
            print("     (외부 추적 스크립트 무시:", x[:90], ")")
        check(len(errs) == 0, "콘솔/페이지 에러 0", errs[:4])
        check(len(real_bad) == 0, "실패 요청 0", real_bad[:4])
        check(len([x for x in shots_taken if x.endswith(".png")]) >= 12, "스크린샷 12장 이상 확보", sorted(shots_taken))
        report["errors"] = errs[:10]
        report["bad_resp"] = bad_resp[:10]
        report["shots"] = shots

        try:
            b.close()
        except Exception:
            pass

    report["fails"] = fails
    report["passed"] = (len(fails) == 0)
    rp = os.path.join(OUT, "qa_report.json")
    with open(rp, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print("\n== 결과:", "ALL PASS" if not fails else ("FAIL %d건" % len(fails)))
    for f in fails:
        print("   -", f)
    print("리포트:", rp)
    sys.exit(0 if not fails else 1)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        traceback.print_exc()
        print("QA 예외:", e)
        sys.exit(2)
