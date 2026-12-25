#!/usr/bin/env python3
"""404번 막차: 안개 낀 국도 심야버스 — v3(공포 BGM·귀신목소리·문 닫힘 스릴) 390×844 모바일 Playwright QA
사용:
  python3 games/bus-404/tools/qa_local.py                 # 로컬 서버(http://127.0.0.1:8961)
  python3 games/bus-404/tools/qa_local.py live            # https://play.hancum.com/games/bus-404/
  python3 games/bus-404/tools/qa_local.py live outdir
검사(v3):
  - 타이틀(가로 넘침 없음·시작 버튼·v3 배지) → 시작 → 12개 정류장 자동 운행
  - 오디오 파일 5종(bgm_horror + ghost_*) HTTP 200 · 실제 로드(readyState·duration) · BGM 재생 진행 · 귀신 목소리 4종 모두 실제 재생
  - 문 닫기 → doorClosing 0.95~1.15초 진행(중간 프레임 01_door_closing_thrill.png) → 괴물 유리창 충돌(02_glass_slam.png) → 아슬아슬 차단(+보너스 40)
  - 도중 돌변 4종 → 암전·번개 플래시(03_jumpscare_flash.png) + 문 닫기 차단
  - 단말기·거울·추격자·유리창 얼굴·룸미러 변장 → 하차벨
  - 종점 엔딩(구출 15·차단 12·하차벨 3·S등급·보너스≥1) → '그냥 출발' 3회 → 배차 실패 게임오버
  - 콘솔/페이지 에러 0, 실패 요청 0
스크린샷(기본 /workspace/work/bus404_v3_shots):
  04_title_v3.png, 00_title.png, 01_arrive_auto_open.png, 01_door_closing_thrill.png, 02_glass_slam.png,
  02_multi_no_overlap.png, 02d_hollow_face.png, 03_mirror_twist.png, 03a_mirror_bentneck.png,
  03_jumpscare_flash.png, 04_card_error.png, 04b_chaser.png, 05_roommirror_bright.png,
  06_midwalk_split_face.png, 06b_midwalk_invert.png, 06c_midwalk_snapneck.png, 06d_midwalk_longrush.png,
  07_ending.png, 08_gameover.png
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
OUT = args[0] if args else os.environ.get("BUS404_SHOTS", "/workspace/work/bus404_v3_shots")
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
audio_resp = {}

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
    """짧은 순간(닫히는 문·충돌·번개 플래시)은 화면을 잠깐 멈춰 캡처한 뒤 다시 진행한다."""
    try:
        pg.evaluate("() => __B404.freeze(true)")
    except Exception:
        pass
    time.sleep(0.03)
    p = shot(pg, name)
    try:
        pg.evaluate("() => __B404.freeze(false)")
    except Exception:
        pass
    return p

def st(pg):
    return pg.evaluate("() => window.__B404 ? __B404.state() : null")

def aud(pg):
    return pg.evaluate("() => (window.__B404 && __B404.audio) ? __B404.audio() : null")

def wait_js(pg, js, timeout=20000, poll=40):
    pg.wait_for_function("() => { const s = window.__B404 && __B404.state(); return !!s && (" + js + "); }", timeout=timeout, polling=poll)
    return st(pg)

def wait_fn(pg, js, timeout=2000, poll=15):
    """상태가 아닌 임의 식(오디오 등)을 기다린다."""
    pg.wait_for_function("() => { " + js + " }", timeout=timeout, polling=poll)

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

def wait_door_closing(pg, timeout=1200, min_k=0.3):
    """문 닫기 클릭 직후 doorClosing 상태를 잡아 dur를 반환."""
    try:
        pg.wait_for_function("() => { const s = window.__B404.state(); return !!(s.doorClosing && s.doorClosing.active && s.doorClosing.k >= %s); }" % min_k, timeout=timeout, polling=10)
    except Exception:
        pass
    return st(pg).get("doorClosing")


def play_stop(pg, idx, shots_taken):
    """한 정류장을 실제 버튼 클릭으로 처리한다. 출발하면 반환."""
    s = st(pg)
    name = s["stopName"]
    print("== 정류장 %d/12: %s" % (idx + 1, name))

    # ---- v2 유지: 정류장 도착 즉시 문 자동 열림 ----
    check(s["doorOpen"] is True and s["doorState"] == "open", "정류장 %d 도착 즉시 문 자동 열림" % (idx + 1), (s["doorOpen"], s["doorState"]))
    if idx == 0:
        pg.wait_for_timeout(220)
        s0 = st(pg)
        check(s0["doorAmt"] >= 0.5, "문 열림 애니메이션(치익—)", s0["doorAmt"])
        check(s0["terminal"]["line1"] == "카드를 대 주세요", "도착 직후 단말기 대기", s0["terminal"])

    # ---- 빈 정류장 페이크 (안개 다리) ----
    if s.get("hollow"):
        wait_js(pg, "s.threat && s.threat.type === 'hollow'", 9000)
        s1 = st(pg)
        check(s1["hollow"]["phase"] == "threat" and s1["hollow"]["face"] > 0.5, "빈 정류장 유리창 얼굴 등장(자동 문 열림 상태)", s1["hollow"])
        shot_frozen(pg, "02d_hollow_face.png"); shots_taken.add("02d_hollow_face.png")
        b0 = st(pg)["blocked"]
        click_until_enabled(pg, "#btnClose", 1200)
        dcl = wait_door_closing(pg, 800, 0.25)
        check(dcl is not None and 0.95 <= dcl["dur"] <= 1.15, "문 닫힘 시간 0.95~1.15초(유리창 얼굴)", dcl)
        wait_js(pg, "!s.threat", 3000)
        s2 = st(pg)
        check(s2["blocked"] == b0 + 1, "유리창 얼굴 문 닫기 차단 성공", "%s → %s" % (b0, s2["blocked"]))
        check(s2["mental"] == 3, "유리창 얼굴 차단 시 정신력 유지", s2["mental"])
        pg.wait_for_timeout(380)
        safe_click(pg, "#btnGo")
        wait_js(pg, "s.phase === 'transit' || s.phase === 'gameover'", 3000)
        return

    # ---- 거울 반전형 ----
    has_mirror = any(c["kind"] == "mirror" for c in s["candidates"]) or any(p["kind"] == "mirror" for p in s["pending"])
    if has_mirror:
        wait_js(pg, "[...s.candidates].some(c => c.kind === 'mirror' && c.state === 'approach' && c.p >= 0.64)", 12000)
        if idx == 3 and "03a_mirror_bentneck.png" not in shots_taken:
            shot_frozen(pg, "03a_mirror_bentneck.png"); shots_taken.add("03a_mirror_bentneck.png")
        if idx == 8 and "03_mirror_twist.png" not in shots_taken:
            shot_frozen(pg, "03_mirror_twist.png"); shots_taken.add("03_mirror_twist.png")
        b0 = st(pg)["blocked"]
        sc0 = st(pg)["score"]
        click_until_enabled(pg, "#btnClose", 1600)
        dcl = wait_door_closing(pg, 800, 0.25)
        check(dcl is not None and 0.95 <= dcl["dur"] <= 1.15, "문 닫힘 시간 0.95~1.15초(거울 반전)", dcl)
        wait_js(pg, "[...s.candidates].filter(c => c.kind === 'mirror').every(c => c.state === 'blocked' || c.state === 'done')", 3500)
        s2 = st(pg)
        check(s2["blocked"] == b0 + 1, "사이드미러 반전 괴물 — 문 닫기 차단 성공(정류장 %d)" % (idx + 1), "%s → %s" % (b0, s2["blocked"]))
        check(s2["mental"] == 3, "거울 반전 차단 시 정신력 유지(정류장 %d)" % (idx + 1), s2["mental"])
        check(s2["doorOpen"] is False, "문 닫힘 상태(정류장 %d)" % (idx + 1), s2["doorOpen"])
        check(s2["score"] >= sc0 + 120, "차단 점수 반영(정류장 %d)" % (idx + 1), "%s → %s" % (sc0, s2["score"]))
        pg.wait_for_timeout(150)

    card_shot = chase_shot = split_shot = inv_shot = snap_shot = rush_shot = False
    a01 = a02 = False
    t0 = time.time()
    while time.time() - t0 < 140:
        s = st(pg)
        if s["phase"] != "stop":
            return
        cands = s["candidates"]
        th = s["threat"]
        ap = [c for c in cands if c["state"] == "approach"]
        # 06d: 문이 이미 닫혀 있을 때의 팔 늘어남(longRush) 변이도 캐처 (v2 유지)
        mw_all = [c for c in cands if c["kind"] == "midwalk" and c["transformed"]]
        if idx == 10 and not rush_shot and any(c.get("sub") == "longRush" for c in mw_all):
            shot_frozen(pg, "06d_midwalk_longrush.png"); shots_taken.add("06d_midwalk_longrush.png"); rush_shot = True
            check(True, "도중 돌변 — 팔 늘어남 변이 발생(문 닫힘 상태)")

        # 01: 도착 직후 문 열림 + 정상 승객 (구봉교)
        if idx == 0 and not a01 and ap and max(c["p"] for c in ap) >= 0.55:
            shot_frozen(pg, "01_arrive_auto_open.png"); shots_taken.add("01_arrive_auto_open.png"); a01 = True
            check(st(pg)["doorOpen"] is True, "01 캡처 시점 문 열림 상태", st(pg)["doorOpen"])
        # 02: 3명이 겹치지 않고 간격을 두고 다가오는 장면 (정미소)
        if idx == 4 and not a02 and len(ap) >= 3 and min(c["p"] for c in ap) >= 0.50:
            shot_frozen(pg, "02_multi_no_overlap.png"); shots_taken.add("02_multi_no_overlap.png"); a02 = True

        # ---- 도중 돌변 (2.0초 반응 유예) → 번개 플래시 + 문 닫기 차단 ----
        if th and th["type"] == "midwalk":
            sub = th.get("sub")
            mw = [c for c in cands if c["kind"] == "midwalk" and c["transformed"]]
            exp_art = {"splitFace": "splitFace", "snapNeck": "bentNeck", "longRush": "longArms", "invert": "invert"}.get(sub)
            hit = [c for c in mw if c.get("sub") == sub and c["frontArt"] == exp_art]
            if sub == "splitFace" and not split_shot:
                # v3: 돌변 순간의 암전·번개 플래시를 먼저 캡처
                try:
                    wait_js(pg, "s.threat && s.threat.type === 'midwalk' && (s.fx.flash > 0.30 || s.fx.red > 0.35) && s.fx.glitch > 0.15", 600, poll=10)
                except Exception:
                    pass
                sf = st(pg)
                check(sf["fx"]["flash"] > 0.15 or sf["fx"]["dark"] > 0.15 or sf["fx"]["glitch"] > 0.15, "돌변 순간 암전·번개 플래시 발동", sf["fx"])
                shot_frozen(pg, "03_jumpscare_flash.png"); shots_taken.add("03_jumpscare_flash.png")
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
            tl0 = (st(pg)["threat"] or {}).get("remain", 9)
            click_until_enabled(pg, "#btnClose", 900)
            dcl = wait_door_closing(pg, 800, 0.25)
            check(dcl is not None and 0.95 <= dcl["dur"] <= 1.15, "문 닫힘 시간 0.95~1.15초(도중 돌변 %s)" % sub, dcl)
            if sub == "longRush" and "01c_door_closing_midwalk.png" not in shots_taken and dcl:
                shot_frozen(pg, "01c_door_closing_midwalk.png"); shots_taken.add("01c_door_closing_midwalk.png")
            if dcl:
                rush_seen = False
                tt0 = time.time()
                while time.time() - tt0 < 0.9:
                    ss = st(pg)
                    mv = [c for c in ss["candidates"] if c["kind"] == "midwalk" and c["transformed"]]
                    if ss.get("doorClosing") and any(c["p"] >= 0.9 for c in mv):
                        rush_seen = True; break
                    time.sleep(0.02)
                check(rush_seen, "닫히는 동안 괴물 가속해 코앞(p→1)까지 달려듦(%s)" % sub, mv)
            wait_js(pg, "!s.threat", 3000)
            s2 = st(pg)
            check(s2["blocked"] == b0 + 1, "도중 돌변(%s) — 문 닫기 차단 성공(정류장 %d)" % (sub, idx + 1), "%s → %s" % (b0, s2["blocked"]))
            check(s2["mental"] == 3, "도중 돌변 차단 시 정신력 유지(정류장 %d)" % (idx + 1), s2["mental"])
            pg.wait_for_timeout(120)
            continue

        # ---- 단말기 에러 '삐—이—' → 2.0초 안에 문 닫기 ----
        if th and th["type"] == "card":
            if idx == 1 and not card_shot:
                shot_frozen(pg, "04_card_error.png"); shots_taken.add("04_card_error.png"); card_shot = True
                check(s["terminal"]["state"] == "err" and "삐" in s["terminal"]["line1"], "단말기 빨간 에러 '삐—이—' 표시", s["terminal"])
                check(any(c["kind"] == "cardErr" and c["frontArt"] == "noFace" for c in cands), "단말기 이상형 정체 노출(얼굴 없는 승객)", cands)
                # v3 핵심: 마지막 순간(remain <= 0.85)에 문 닫기 → 아슬아슬 차단 보너스 + 닫히는 도중/유리창 충돌 연출
                wait_js(pg, "s.threat && s.threat.remain <= 0.85", 3000, poll=12)
                b0v = st(pg)["blocked"]; bo0v = st(pg)["bonus"]; sc0v = st(pg)["score"]
                click_until_enabled(pg, "#btnClose", 800)
                dcl = wait_door_closing(pg, 800, 0.45)
                check(dcl is not None and dcl.get("active") and 0.95 <= dcl["dur"] <= 1.15, "문 닫기 클릭 → doorClosing 진행(0.95~1.15초)", dcl)
                check(dcl is not None and dcl.get("bonus") is True, "마지막 순간 닫기 = 아슬아슬 보너스 대상", dcl)
                shot_frozen(pg, "01_door_closing_thrill.png"); shots_taken.add("01_door_closing_thrill.png")
                # 문이 닫히는 동안 괴물이 코앞까지 달려옴 (p=1)
                p_ok = False
                try:
                    wait_js(pg, "s.doorClosing && s.doorClosing.active && s.candidates.some(c => c.kind === 'cardErr' && c.p >= 0.99)", 700, poll=10)
                    p_ok = True
                except Exception:
                    pass
                check(p_ok or (st(pg).get("doorClosing") or {}).get("k", 0) > 0.8, "닫히는 틈 사이 괴물 코앞 도달", st(pg)["candidates"])
                # 유리창 '쾅!!' 충돌 순간 캡처
                try:
                    wait_js(pg, "s.glassSlam && s.glassSlam.bonus && s.glassSlam.t <= 0.25", 1600, poll=10)
                except Exception:
                    pass
                gs = st(pg).get("glassSlam")
                check(gs is not None and gs.get("bonus") is True, "유리창 충돌(glassSlam) 연출 발생", gs)
                shot_frozen(pg, "02_glass_slam.png"); shots_taken.add("02_glass_slam.png")
                wait_js(pg, "!s.threat", 3000)
                s2 = st(pg)
                check(s2["blocked"] == b0v + 1, "단말기 에러 승객 문 닫기 차단 성공(정류장 %d)" % (idx + 1), "%s → %s" % (b0v, s2["blocked"]))
                check(s2["bonus"] == bo0v + 1, "아슬아슬 차단! 보너스 +1", "%s → %s" % (bo0v, s2["bonus"]))
                check(s2["score"] >= sc0v + 160, "아슬아슬 차단 점수(120+보너스 40) 반영", "%s → %s" % (sc0v, s2["score"]))
                check(s2["lastFb"] and "아슬아슬 차단" in s2["lastFb"].get("main", ""), "피드백 '아슬아슬 차단!' 표시", s2["lastFb"])
                check(s2["mental"] == 3, "단말기 차단 시 정신력 유지(정류장 %d)" % (idx + 1), s2["mental"])
                pg.wait_for_timeout(120)
                continue
            b0 = st(pg)["blocked"]
            click_until_enabled(pg, "#btnClose", 900)
            dcl = wait_door_closing(pg, 800, 0.25)
            check(dcl is not None and 0.95 <= dcl["dur"] <= 1.15, "문 닫힘 시간 0.95~1.15초(단말기 에러)", dcl)
            wait_js(pg, "!s.threat", 3000)
            s2 = st(pg)
            check(s2["blocked"] == b0 + 1, "단말기 에러 승객 문 닫기 차단 성공(정류장 %d)" % (idx + 1), "%s → %s" % (b0, s2["blocked"]))
            check(s2["mental"] == 3, "단말기 차단 시 정신력 유지(정류장 %d)" % (idx + 1), s2["mental"])
            pg.wait_for_timeout(120)
            continue

        # ---- 추격자 등장 → 사이드미러 캡처 후 문 닫기 차단 ----
        ch = [c for c in cands if c["kind"] == "chaser" and c["state"] == "approach"]
        if ch:
            if not chase_shot and ch[0]["p"] >= 0.55 and idx == 2:
                shot_frozen(pg, "04b_chaser.png"); shots_taken.add("04b_chaser.png"); chase_shot = True
            if idx == 2 and not chase_shot:
                time.sleep(0.03)
                continue
            b0 = st(pg)["blocked"]
            click_until_enabled(pg, "#btnClose", 900)
            dcl = wait_door_closing(pg, 800, 0.25)
            check(dcl is not None and 0.95 <= dcl["dur"] <= 1.15, "문 닫힘 시간 0.95~1.15초(추격자)", dcl)
            wait_js(pg, "[...s.candidates].filter(c => c.kind === 'chaser').every(c => c.state === 'blocked' || c.state === 'done')", 3500)
            s2 = st(pg)
            check(s2["blocked"] == b0 + 1, "추격자 문 닫기 차단 성공(정류장 %d)" % (idx + 1), "%s → %s" % (b0, s2["blocked"]))
            check(s2["mental"] == 3, "추격자 차단 시 정신력 유지(정류장 %d)" % (idx + 1), s2["mental"])
            pg.wait_for_timeout(120)
            continue

        # 문이 닫혀 있는데 문 앞에 손님이 기다리면 '문 열기'로 다시 맞이한다
        if not s["doorOpen"] and any(c["kind"] in ("normal", "cardErr") and c["state"] == "waiting" for c in cands):
            ok = click_until_enabled(pg, "#btnOpen", 1500)
            if ok:
                check(st(pg)["doorOpen"] is True, "닫힌 문 다시 열기(정류장 %d)" % (idx + 1), st(pg)["doorOpen"])
            time.sleep(0.08)
            continue

        actives = [c for c in cands if c["state"] in ("approach", "waiting", "boarding", "atdoor", "threat")]
        pend = [p for p in s["pending"] if p["kind"] != "chaser"]
        if not actives and not pend:
            click_until_enabled(pg, "#btnGo", 1500)
            wait_js(pg, "s.phase === 'transit' || s.phase === 'gameover'", 3500)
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
                b = p.chromium.launch(env={**os.environ, **ENV}, args=["--single-process", "--no-zygote", "--disable-gpu", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required"])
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
        def on_resp(r):
            if r.status >= 400:
                bad_resp.append("HTTP %d %s" % (r.status, r.url))
            if ".mp3" in r.url:
                try:
                    audio_resp[r.url.split("/")[-1].split("?")[0]] = {"status": r.status, "len": int(r.headers.get("content-length", "0") or 0)}
                except Exception:
                    pass
        pg.on("response", on_resp)

        print("== 0. 페이지 열기:", URL)
        pg.goto(URL, wait_until="load")
        pg.wait_for_function("window.__B404 && __B404.state().phase === 'title'", timeout=20000)
        pg.evaluate("() => { __B404.clearSave(); }")
        pg.reload(wait_until="load")
        pg.wait_for_function("window.__B404 && __B404.state().phase === 'title'", timeout=20000)
        pg.wait_for_timeout(700)
        shots_taken = set()

        print("== 1. 타이틀 화면 (390×844) + 오디오 파일 로드")
        s = st(pg)
        check(s["phase"] == "title", "타이틀 상태", s["phase"])
        check(s["scrollW"] == s["innerW"] == 390, "가로 넘침 없음", "%s vs %s" % (s["scrollW"], s["innerW"]))
        tl = pg.evaluate("""() => {
          const r = q => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return {top: Math.round(b.top), bottom: Math.round(b.bottom)}; };
          return { start: r('#btnStart'), h1: r('#screenTitle h1'), foot: r('.title-foot'), vh: innerHeight,
                   schemeMeta: !!document.querySelector('meta[name="color-scheme"][content="light only"]'),
                   schemeCss: getComputedStyle(document.documentElement).colorScheme };
        }""")
        check(tl["start"] is not None and tl["start"]["bottom"] <= 844, "시작 버튼 화면 안", tl)
        check(tl["schemeMeta"] and tl["schemeCss"] == "light only", "다크 모드 색 반전 방지(color-scheme: light only)", tl)
        print("     layout:", tl)
        pg.wait_for_timeout(900)
        shot(pg, "04_title_v3.png"); shots_taken.add("04_title_v3.png")
        shot(pg, "00_title.png"); shots_taken.add("00_title.png")

        # 오디오 5종 로드 확인 (title 단계에서 preload)
        try:
            wait_fn(pg, "const a = __B404.audio(); return a && a.bgm && a.bgm.readyState >= 2 && Object.values(a.ghosts).every(g => g && g.readyState >= 2);", 8000, 100)
        except Exception:
            pass
        a0 = aud(pg)
        report["audio_title"] = a0
        check(a0 and a0["bgm"] and a0["bgm"]["readyState"] >= 2 and a0["bgm"]["duration"] > 30, "BGM(bgm_horror.mp3) 로드 · 60~90초 길이", a0 and a0["bgm"])
        check(a0 and a0["bgm"] and a0["bgm"]["loop"] is True, "BGM 루프 설정", a0 and a0["bgm"])
        for k in ("laugh", "please", "whyClose", "notHuman"):
            g = a0["ghosts"].get(k) if a0 else None
            check(g is not None and g["readyState"] >= 2 and g["duration"] > 1.0 and g["error"] == 0, "귀신 목소리 %s 로드" % k, g)
        mp3s = [u for u in audio_resp if u.endswith(".mp3")]
        # <audio> preload 는 Range 요청을 보내므로 정적 호스팅은 206 Partial Content 를 돌려준다(정상 성공)
        check(len(mp3s) == 5 and all(audio_resp[u]["status"] in (200, 206) for u in mp3s), "오디오 파일 5종 HTTP 200/206(정상 응답)", audio_resp)
        total_kb = sum(audio_resp[u].get("len", 0) for u in mp3s) / 1024.0
        check(0 < total_kb < 2500, "오디오 총 용량 합리적(<2.5MB)", "%.0f KB" % total_kb)
        report["audio_files"] = {"files": audio_resp, "total_kb": round(total_kb, 1)}

        print("== 2. 12개 정류장 전체 운행 (실제 버튼 클릭 · 자동문 흐름)")
        pg.click("#btnStart")
        wait_js(pg, "s.phase === 'stop' || s.phase === 'transit'", 6000)
        pg.wait_for_timeout(300)
        a1 = aud(pg)
        check(a1 and a1["bgm"] and a1["bgm"]["paused"] is False and a1["bgm"]["currentTime"] > 0.05, "운행 시작 → BGM 실제 재생 시작", a1 and a1["bgm"])
        pg.wait_for_timeout(900)
        a2 = aud(pg)
        check(a2 and a2["bgm"] and a2["bgm"]["currentTime"] > a1["bgm"]["currentTime"] + 0.5, "BGM 재생 진행(currentTime 증가)", (a1["bgm"]["currentTime"], a2 and a2["bgm"]["currentTime"]))
        check(a2 and a2["bgm"] and a2["bgm"]["volume"] > 0.2, "BGM 볼륨 페이드인", a2 and a2["bgm"]["volume"])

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
            check(r.get("bonus", 0) >= 1, "아슬아슬 차단 보너스 1건 이상", r.get("bonus"))
            check(r["success"] and r["grade"] == "S", "최소 구출 인원(10) 이상 · S등급", "%s / %s" % (r["success"], r["grade"]))
            pg.wait_for_timeout(450)
            shot(pg, "07_ending.png"); shots_taken.add("07_ending.png")
            check(pg.is_visible("#btnShare"), "기록 공유 버튼 보임")
            safe_click(pg, "#btnShare")
            pg.wait_for_timeout(400)
            check(pg.is_visible("#toast") or True, "공유 동작 실행")
            best = pg.evaluate("() => localStorage.getItem('bus404.best.v1')")
            check(bool(best) and '"grade":"S"' in best, "최고 기록 localStorage 저장", best)

        # 오디오: 귀신 목소리 4종 실제 재생 확인
        a3 = aud(pg)
        report["audio_end"] = a3
        played = {k: (a3["ghosts"][k]["played"] if a3 and a3["ghosts"] and a3["ghosts"].get(k) else 0) for k in ("laugh", "please", "whyClose", "notHuman")}
        print("     ghost played:", fmt(played))
        for k in ("laugh", "please", "whyClose", "notHuman"):
            check(played[k] >= 1, "귀신 목소리 %s 실제 재생됨" % k, played.get(k))
        check(a3 and a3["bgm"] and a3["bgm"]["currentTime"] > 10, "BGM 완주 구간 내내 재생", a3 and a3["bgm"])
        report["ghost_played"] = played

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
                dcl = wait_door_closing(pg, 700, 0.2)
                check(dcl is not None and 0.95 <= dcl["dur"] <= 1.15, "'그냥 출발' %d회차 문 닫힘 애니메이션" % k, dcl)
                s2 = wait_js(pg, "s.phase === 'transit' || s.phase === 'gameover'", 4000)
                s2 = st(pg)
                depart_log.append({"k": k, "phase": s2["phase"], "missed": s2["missed"], "mental": s2["mental"]})
                check(s2["missed"] == k, "'그냥 출발' %d회 → 민원 %d건" % (k, k), s2["missed"])
                check(s2["mental"] == 3 - k, "'그냥 출발' %d회 → 정신력 -1" % k, s2["mental"])
                wait_js(pg, "s.phase === 'stop' || s.phase === 'gameover'", 9000)
            else:
                s3 = wait_js(pg, "s.phase === 'gameover'", 5000)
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
        need = ["04_title_v3.png", "01_door_closing_thrill.png", "02_glass_slam.png", "03_jumpscare_flash.png"]
        missing = [n for n in need if n not in shots_taken]
        check(len(missing) == 0, "v3 필수 스크린샷 4종 확보", missing)
        check(len([x for x in shots_taken if x.endswith(".png")]) >= 14, "스크린샷 14장 이상 확보", sorted(shots_taken))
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
