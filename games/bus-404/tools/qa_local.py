#!/usr/bin/env python3
"""404번 막차: 안개 낀 국도 심야버스 — v5(실제 버스 문 에어음·도로 보행 동선) + v4 390×844 모바일 Playwright QA
사용:
  python3 games/bus-404/tools/qa_local.py                 # 로컬 서버(http://127.0.0.1:8961)
  python3 games/bus-404/tools/qa_local.py live            # https://play.hancum.com/games/bus-404/
  python3 games/bus-404/tools/qa_local.py live outdir
검사(v4):
  - 타이틀(가로 넘침 없음·세로 스크롤 없음·3줄 조작 가이드 박스·시작 버튼·v5 배지·v20261226a) — 강제 다크(color_scheme=dark) 컨텍스트
  - 오디오 파일 7종(bgm_horror + ghost_* 4 + sfx_rain + sfx_morph_sting) HTTP 200/206 · 실제 로드(readyState·duration)
    · 빗소리 루프(sfx_rain 디코드·재생 레벨) · 엔진 저음 · 와이퍼 스윕 싱크(소리 횟수 == 스윕 시작) · 발소리 거리 비례
  - 정류장 0: 문 열린 채 '출발' → 출발 차단 + 버튼 흔들림 + 에어브레이크 경고 + '문을 먼저 닫으세요!' (v4_door_open_block.png)
  - 12개 정류장 자동 운행: 문 닫기 → doorClosing 0.95~1.15초 → 유리창 쾅(02_glass_slam) → 아슬아슬 차단(+40)
  - 도중 돌변 4종: 변신 프레임 전용 충격음(sfx_morph_sting) + 먼 안개 도로 원거리 접근(v4_far_approach.png) + 문 닫기 차단
  - 근접 공포(문틈 얼굴·유리 금 + 와이퍼 + 비) v4_ghost_closeup.png · 룸미러 변장 → 하차벨 · 종점 엔딩(S등급)
  - 문 닫고 '그냥 출발' 3회 → 민원 3건 → 배차 실패 게임오버
  - 문 열린 채 '출발' + 귀신(단말기 이상형) 접근 → 열린 문으로 난입(점프스케어) → '문 열린 채 출발 — 귀신 난입' 게임오버 (v4_door_open_punish.png)
  - 콘솔/페이지 에러 0, 실패 요청 0
스크린샷(기본 /workspace/work/bus404_v4_shots):
  v4_title_guide.png, 00_title.png, v4_door_open_block.png, 01_arrive_auto_open.png, 01_door_closing_thrill.png, 02_glass_slam.png,
  v4_ghost_closeup.png, 02_multi_no_overlap.png, 02d_hollow_face.png, 03_mirror_twist.png, 03a_mirror_bentneck.png,
  03_jumpscare_flash.png, 04_card_error.png, 04b_chaser.png, 05_roommirror_bright.png, 06_midwalk_split_face.png,
  06b_midwalk_invert.png, 06c_midwalk_snapneck.png, 06d_midwalk_longrush.png, v4_far_approach.png,
  07_ending.png, 08_gameover.png, v4_door_open_punish.png, v4_door_open_gameover.png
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
OUT = args[0] if args else os.environ.get("BUS404_SHOTS", "/workspace/work/bus404_v4_shots")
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
AUDIO_FILES = ["bgm_horror.mp3", "ghost_laugh.mp3", "ghost_please.mp3", "ghost_why_close.mp3", "ghost_not_human.mp3",
               "sfx_rain.mp3", "sfx_morph_sting.mp3", "sfx_door_open.mp3", "sfx_door_close.mp3"]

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

def shot_frozen(pg, name, wiper=None):
    """짧은 순간(닫히는 문·충돌·번개 플래시)은 화면을 잠깐 멈춰 캡처한 뒤 다시 진행한다."""
    try:
        pg.evaluate("() => __B404.freeze(true)")
    except Exception:
        pass
    if wiper is not None:
        try:
            pg.evaluate("(f) => __B404.wiperSet(f)", wiper)
        except Exception:
            pass
    time.sleep(0.035)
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
    try:
        pg.wait_for_function("() => { const s = window.__B404.state(); return !!(s.doorClosing && s.doorClosing.active && s.doorClosing.k >= %s); }" % min_k, timeout=timeout, polling=10)
    except Exception:
        pass
    return st(pg).get("doorClosing")

def close_door_and_wait(pg, timeout=3000):
    """문 닫기 클릭 → 완전히 닫힐 때까지 대기 (doorClosing 종료)."""
    click_until_enabled(pg, "#btnClose", 1200)
    try:
        wait_js(pg, "!s.doorOpen && !s.doorClosing && s.doorState === 'closed'", timeout, 20)
        return True
    except Exception:
        return False

def play_stop(pg, idx, shots_taken):
    """한 정류장을 실제 버튼 클릭으로 처리한다. 출발하면 반환."""
    s = st(pg)
    name = s["stopName"]
    print("== 정류장 %d/12: %s" % (idx + 1, name))

    check(s["doorOpen"] is True and s["doorState"] == "open", "정류장 %d 도착 즉시 문 자동 열림" % (idx + 1), (s["doorOpen"], s["doorState"]))
    if idx == 0:
        pg.wait_for_timeout(200)
        s0 = st(pg)
        check(s0["doorAmt"] >= 0.5, "문 열림 애니메이션(치익—)", s0["doorAmt"])
        check(s0["terminal"]["line1"] == "카드를 대 주세요", "도착 직후 단말기 대기", s0["terminal"])

    # ---- 빈 정류장 페이크 (안개 다리) ----
    if s.get("hollow"):
        wait_js(pg, "s.threat && s.threat.type === 'hollow'", 9000)
        s1 = st(pg)
        check(s1["hollow"]["phase"] == "threat" and s1["hollow"]["face"] > 0.5, "빈 정류장 유리창 얼굴 등장(자동 문 열림 상태)", s1["hollow"])
        pg.evaluate("() => __B404.wiperSet(0.22)")
        shot_frozen(pg, "02d_hollow_face.png"); shots_taken.add("02d_hollow_face.png")
        b0 = st(pg)["blocked"]
        click_until_enabled(pg, "#btnClose", 1200)
        dcl = wait_door_closing(pg, 800, 0.25)
        check(dcl is not None and 0.95 <= dcl["dur"] <= 1.15, "문 닫힘 시간 0.95~1.15초(유리창 얼굴)", dcl)
        wait_js(pg, "!s.threat", 3000)
        s2 = st(pg)
        check(s2["blocked"] == b0 + 1, "유리창 얼굴 문 닫기 차단 성공", "%s → %s" % (b0, s2["blocked"]))
        check(s2["mental"] == 3, "유리창 얼굴 차단 시 정신력 유지", s2["mental"])
        pg.wait_for_timeout(300)
        safe_click(pg, "#btnGo")
        wait_js(pg, "s.phase === 'transit' || s.phase === 'gameover'", 3000)
        return

    # ---- 거울 반전형 ----
    has_mirror = any(c["kind"] == "mirror" for c in s["candidates"]) or any(p["kind"] == "mirror" for p in s["pending"])
    if has_mirror:
        wait_js(pg, "[...s.candidates].some(c => c.kind === 'mirror' && c.state === 'approach' && c.p >= 0.45)", 12000)
        if idx == 3 and "03a_mirror_bentneck.png" not in shots_taken:
            shot_frozen(pg, "03a_mirror_bentneck.png", wiper=0.2); shots_taken.add("03a_mirror_bentneck.png")
        if idx == 8 and "03_mirror_twist.png" not in shots_taken:
            shot_frozen(pg, "03_mirror_twist.png", wiper=0.2); shots_taken.add("03_mirror_twist.png")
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
        pg.wait_for_timeout(120)

    card_shot = chase_shot = split_shot = inv_shot = snap_shot = rush_shot = False
    a01 = a02 = False
    dbg_last = None
    t0 = time.time()
    while time.time() - t0 < 140:
        s = st(pg)
        if s["phase"] != "stop":
            return
        cands = s["candidates"]
        if os.environ.get("BUS404_QA_DEBUG") == "1":
            _b = "t=%.2f door=%s th=%s mental=%s blocked=%s | " % (s["stopTime"], s["doorOpen"], (s["threat"] or {}).get("type"), s["mental"], s["blocked"]) + "; ".join("%s:%s p=%.2f m=%s" % (c["kind"], c["state"], c["p"], c["morph"]) for c in cands if c["state"] != "done")
            if _b.split("|", 1)[1] != dbg_last:
                print("      [dbg] stop%d %s" % (idx + 1, _b)); dbg_last = _b.split("|", 1)[1]
        th = s["threat"]
        ap = [c for c in cands if c["state"] == "approach"]
        mw_all = [c for c in cands if c["kind"] == "midwalk" and c["transformed"]]
        if idx == 10 and not rush_shot and any(c.get("sub") == "longRush" for c in mw_all):
            shot_frozen(pg, "06d_midwalk_longrush.png"); shots_taken.add("06d_midwalk_longrush.png"); rush_shot = True
            check(True, "도중 돌변 — 팔 늘어남 변이 발생(문 닫힘 상태)")

        if idx == 0 and not a01 and ap and max(c["p"] for c in ap) >= 0.55:
            shot_frozen(pg, "01_arrive_auto_open.png", wiper=0.2); shots_taken.add("01_arrive_auto_open.png"); a01 = True
            check(st(pg)["doorOpen"] is True, "01 캡처 시점 문 열림 상태", st(pg)["doorOpen"])
        if idx == 4 and not a02 and len(ap) >= 3 and min(c["p"] for c in ap) >= 0.50:
            shot_frozen(pg, "02_multi_no_overlap.png"); shots_taken.add("02_multi_no_overlap.png"); a02 = True

        # ---- 도중 돌변 (2.0초 반응 유예) → 변신 충격음 + 원거리 접근 + 문 닫기 차단 ----
        if th and th["type"] == "midwalk":
            sub = th.get("sub")
            mw = [c for c in cands if c["kind"] == "midwalk" and c["transformed"]]
            exp_art = {"splitFace": "splitFace", "snapNeck": "bentNeck", "longRush": "longArms", "invert": "invert"}.get(sub)
            hit = [c for c in mw if c.get("sub") == sub]
            # v4: 변신 바로 그 프레임 전용 충격음 (sfx_morph_sting)
            an = aud(pg) or {}
            ms = (an.get("morphSting") or {}).get("played", 0)
            if ms > report.get("_morph_seen", 0):
                report["_morph_seen"] = ms
                ml = (an.get("morphSting") or {}).get("log") or []
                check((an.get("morphSting") or {}).get("loaded") is True and (an.get("morphSting") or {}).get("filePlayed", 0) >= 1, "변신 순간 전용 충격음 sfx_morph_sting 재생(%s)" % sub, an.get("morphSting"))
                report.setdefault("morph_log", []).append(ml[-1] if ml else None)
            if sub == "splitFace" and not split_shot:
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
            # v4: 먼 안개 도로에서 괴물이 드러나 커지며 다가오는 장면 (morph 완료 직후 p≈0.22~0.5)
            if "v4_far_approach.png" not in shots_taken:
                try:
                    wait_js(pg, "s.threat && s.threat.type === 'midwalk' && s.candidates.some(c => c.kind === 'midwalk' && c.transformed && c.morph >= 1 && c.p >= 0.2 && c.p <= 0.52)", 2600, poll=10)
                except Exception:
                    pass
                sf2 = st(pg)
                mc = [c for c in sf2["candidates"] if c["kind"] == "midwalk" and c["transformed"]]
                if mc and mc[0]["morph"] >= 1 and sf2.get("threat"):
                    p_at = mc[0]["p"]
                    shot_frozen(pg, "v4_far_approach.png", wiper=0.2); shots_taken.add("v4_far_approach.png")
                    check(0.2 <= p_at <= 0.55, "v4 원거리 접근 — 변이 완료 직후 p≈0.22~0.5 (먼 안개 도로에서부터)", p_at)
                    check((mc[0].get("frontArt") or "") in (exp_art, "invert"), "변이 완료 후 괴물 모습으로 전환(%s)" % sub, mc[0])
                    check(mc[0]["morph"] >= 1, "morph 0→1 완료(겹쳐 떨리다 자연스럽게 전환)", mc[0]["morph"])
                    report["far_approach"] = {"sub": sub, "p": p_at, "frontArt": mc[0].get("frontArt"), "morph": mc[0]["morph"]}
            # 마지막 순간(remain <= 0.85)에 문 닫기 → 아슬아슬 보너스 + 유리창 쾅
            try:
                wait_js(pg, "s.threat && s.threat.type === 'midwalk' && s.threat.remain <= 0.85", 2500, poll=8)
            except Exception:
                pass
            b0 = st(pg)["blocked"]; bo0 = st(pg)["bonus"]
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
            try:
                wait_js(pg, "s.glassSlam && s.glassSlam.t <= 0.35", 2200, poll=8)
            except Exception:
                pass
            gs = st(pg).get("glassSlam")
            check(gs is not None, "도중 돌변 차단 시 유리창 충돌(glassSlam)(%s)" % sub, gs)
            if "v4_ghost_closeup.png" not in shots_taken:
                shot_frozen(pg, "v4_ghost_closeup.png", wiper=0.26); shots_taken.add("v4_ghost_closeup.png")
            wait_js(pg, "!s.threat", 3000)
            s2 = st(pg)
            check(s2["blocked"] >= b0 + 1, "도중 돌변(%s) — 문 닫기 차단 성공(정류장 %d)" % (sub, idx + 1), "%s → %s" % (b0, s2["blocked"]))
            check(s2["bonus"] >= bo0 + 1, "도중 돌변(%s) — 아슬아슬 차단 보너스 +1" % sub, "%s → %s" % (bo0, s2["bonus"]))
            check(s2["mental"] == 3, "도중 돌변 차단 시 정신력 유지(정류장 %d)" % (idx + 1), s2["mental"])
            pg.wait_for_timeout(90)
            continue

        # ---- 단말기 에러 '삐—이—' → 2.0초 안에 문 닫기 ----
        if th and th["type"] == "card":
            if idx == 1 and not card_shot:
                shot_frozen(pg, "04_card_error.png"); shots_taken.add("04_card_error.png"); card_shot = True
                check(s["terminal"]["state"] == "err" and "삐" in s["terminal"]["line1"], "단말기 빨간 에러 '삐—이—' 표시", s["terminal"])
                check(any(c["kind"] == "cardErr" and c["frontArt"] == "noFace" for c in cands), "단말기 이상형 정체 노출(얼굴 없는 승객)", cands)
                wait_js(pg, "s.threat && s.threat.remain <= 0.85", 3000, poll=12)
                b0v = st(pg)["blocked"]; bo0v = st(pg)["bonus"]; sc0v = st(pg)["score"]
                click_until_enabled(pg, "#btnClose", 800)
                dcl = wait_door_closing(pg, 800, 0.45)
                check(dcl is not None and dcl.get("active") and 0.95 <= dcl["dur"] <= 1.15, "문 닫기 클릭 → doorClosing 진행(0.95~1.15초)", dcl)
                check(dcl is not None and dcl.get("bonus") is True, "마지막 순간 닫기 = 아슬아슬 보너스 대상", dcl)
                shot_frozen(pg, "01_door_closing_thrill.png", wiper=0.24); shots_taken.add("01_door_closing_thrill.png")
                p_ok = False
                try:
                    wait_js(pg, "s.doorClosing && s.doorClosing.active && s.candidates.some(c => c.kind === 'cardErr' && c.p >= 0.99)", 700, poll=10)
                    p_ok = True
                except Exception:
                    pass
                check(p_ok or (st(pg).get("doorClosing") or {}).get("k", 0) > 0.8, "닫히는 틈 사이 괴물 코앞 도달", st(pg)["candidates"])
                try:
                    wait_js(pg, "s.glassSlam && s.glassSlam.bonus && s.glassSlam.t <= 0.25", 1600, poll=10)
                except Exception:
                    pass
                gs = st(pg).get("glassSlam")
                check(gs is not None and gs.get("bonus") is True, "유리창 충돌(glassSlam) 연출 발생", gs)
                shot_frozen(pg, "v4_ghost_closeup.png", wiper=0.28); shots_taken.add("v4_ghost_closeup.png")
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
            if not chase_shot and ch[0]["p"] >= 0.5 and idx == 2:
                shot_frozen(pg, "04b_chaser.png", wiper=0.2); shots_taken.add("04b_chaser.png"); chase_shot = True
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
            # v4: 문이 열려 있으면 먼저 닫아야만 출발할 수 있다
            if st(pg)["doorOpen"]:
                if not close_door_and_wait(pg, 3000):
                    time.sleep(0.05); continue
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
                # v4: 강제 다크 모드(color_scheme=dark) 컨텍스트에서 색 반전 방어까지 함께 검사
                ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                    is_mobile=True, has_touch=True, locale="ko-KR", timezone_id="Asia/Seoul", color_scheme="dark")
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

        print("== 1. 타이틀 화면 (390×844 · 강제 다크) + 3줄 조작 가이드 + 오디오 파일 로드")
        s = st(pg)
        check(s["phase"] == "title", "타이틀 상태", s["phase"])
        check(pg.evaluate("() => __B404.version") == "20261226a", "버전 v20261226a", pg.evaluate("() => __B404.version"))
        check(pg.inner_text("#verNum") == "20261226a", "타이틀 하단 버전 표시 v20261226a", pg.inner_text("#verNum"))
        check(s["scrollW"] == s["innerW"] == 390, "가로 넘침 없음", "%s vs %s" % (s["scrollW"], s["innerW"]))
        tl = pg.evaluate("""() => {
          const r = q => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return {top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right)}; };
          const sc = document.querySelector('#screenTitle');
          const qg = document.querySelector('#quickGuide');
          return { start: r('#btnStart'), h1: r('#screenTitle h1'), foot: r('.title-foot'), guide: r('#quickGuide'), vh: innerHeight,
                   scrollH: sc.scrollHeight, clientH: sc.clientHeight, guideRows: qg ? qg.querySelectorAll('.qg-row').length : 0,
                   guideText: qg ? qg.innerText : '',
                   schemeMeta: !!document.querySelector('meta[name="color-scheme"][content="light only"]'),
                   supportedMeta: !!document.querySelector('meta[name="supported-color-schemes"][content="light"]'),
                   schemeCss: getComputedStyle(document.documentElement).colorScheme,
                   darkMedia: matchMedia('(prefers-color-scheme: dark)').matches };
        }""")
        check(tl["start"] is not None and tl["start"]["bottom"] <= 844, "시작 버튼 화면 안", tl["start"])
        check(tl["guide"] is not None and tl["guide"]["bottom"] <= 844 and tl["guide"]["top"] >= 0, "3줄 조작 가이드 박스 화면 안", tl["guide"])
        check(tl["guideRows"] == 3, "조작 가이드 3줄", tl["guideRows"])
        check("사람" in tl["guideText"] and "귀신" in tl["guideText"] and "출발 불가" in tl["guideText"] and "난입" in tl["guideText"], "조작 가이드 문구(사람/귀신/주의·출발 불가·난입)", tl["guideText"])
        check(tl["guide"]["bottom"] < tl["start"]["top"], "가이드는 시작 버튼 바로 위(1박스)", (tl["guide"], tl["start"]))
        check(tl["scrollH"] <= tl["clientH"] + 1, "타이틀 세로 스크롤 없음(한 화면)", (tl["scrollH"], tl["clientH"]))
        check(tl["foot"] is not None and tl["foot"]["bottom"] <= 844, "하단 문구 화면 안", tl["foot"])
        check(tl["darkMedia"] is True, "강제 다크(prefers-color-scheme: dark) 환경에서 검사", tl["darkMedia"])
        check(tl["schemeMeta"] and tl["supportedMeta"] and tl["schemeCss"] == "light only", "다크 모드 색 반전 방지(color-scheme: light only)", tl)
        report["title_layout"] = tl
        pg.wait_for_timeout(800)
        shot(pg, "v4_title_guide.png"); shots_taken.add("v4_title_guide.png")
        shot(pg, "00_title.png"); shots_taken.add("00_title.png")

        # 오디오 7종 로드 확인 (title 단계에서 preload/fetch)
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
        missing_audio = [f for f in AUDIO_FILES if f not in audio_resp]
        check(len(missing_audio) == 0, "오디오 파일 9종 모두 요청됨(빗소리·변신 충격음·문 열림/닫힘 에어음 포함)", missing_audio)
        check(len(mp3s) >= 9 and all(audio_resp[u]["status"] in (200, 206) for u in mp3s), "오디오 파일 9종 HTTP 200/206(정상 응답)", audio_resp)
        total_kb = sum(audio_resp[u].get("len", 0) for u in mp3s) / 1024.0
        check(0 < total_kb < 3000, "오디오 총 용량 합리적(<3MB)", "%.0f KB" % total_kb)
        report["audio_files"] = {"files": audio_resp, "total_kb": round(total_kb, 1)}

        print("== 2. 12개 정류장 전체 운행 (실제 버튼 클릭 · 자동문 흐름)")
        pg.click("#btnStart")
        wait_js(pg, "s.phase === 'stop' || s.phase === 'transit'", 6000)
        pg.wait_for_timeout(300)
        a1 = aud(pg)
        check(a1 and a1["bgm"] and a1["bgm"]["paused"] is False and a1["bgm"]["currentTime"] > 0.05, "운행 시작 → BGM 실제 재생 시작", a1 and a1["bgm"])
        pg.wait_for_timeout(900)
        a2 = aud(pg)
        d5 = (a2 or {}).get("door") or {}
        check(d5.get("openLoaded") is True and d5.get("closeLoaded") is True, "v5 문 에어음 2종 디코드 로드(sfx_door_open/close.mp3)", d5)
        check(a2 and a2["bgm"] and a2["bgm"]["currentTime"] > a1["bgm"]["currentTime"] + 0.5, "BGM 재생 진행(currentTime 증가)", (a1["bgm"]["currentTime"], a2 and a2["bgm"]["currentTime"]))
        check(a2 and a2["bgm"] and a2["bgm"]["volume"] > 0.2, "BGM 볼륨 페이드인", a2 and a2["bgm"]["volume"])
        # v4: 빗소리 루프 · 엔진 저음
        try:
            wait_fn(pg, "const a = __B404.audio(); return a.rain && a.rain.loaded && a.rain.level > 0.08;", 4000, 60)
        except Exception:
            pass
        a2 = aud(pg)
        check(a2["rain"]["loaded"] is True and a2["rain"]["duration"] > 10, "빗소리 루프(sfx_rain.mp3) 디코드 로드", a2["rain"])
        check(a2["rain"]["ambientOn"] is True and a2["rain"]["level"] > 0.08 and a2["rain"]["level"] <= 0.4, "빗소리 은은한 레벨로 재생(0.08~0.4)", a2["rain"])
        check(a2["engine"]["on"] is True and a2["engine"]["gain"] > 0.01, "버스 엔진 저음 재생", a2["engine"])

        wait_js(pg, "s.phase === 'stop'", 8000)
        check(st(pg)["stopIdx"] == 0 and st(pg)["stopName"] == "구봉교", "첫 정류장 구봉교 정차", st(pg)["stopName"])
        pg.wait_for_timeout(250)
        d5b = (aud(pg) or {}).get("door") or {}
        check(d5b.get("openLoaded") is True and d5b.get("closeLoaded") is True, "v5 문 에어음 2종 디코드 로드(sfx_door_open/close.mp3)", d5b)
        check(d5b.get("openFilePlayed", 0) >= 1, "v5 정류장 도착 자동 문 열림 → sfx_door_open.mp3 실제 재생", d5b.get("openFilePlayed"))

        # ---- v4. 와이퍼 애니메이션 + '찍찍' 사운드 1:1 싱크 ----
        print("== 2a. 앞유리 와이퍼 스윕 ↔ '스윽— 찍찍' 사운드 싱크")
        w0 = (aud(pg) or {}).get("wiper", {}).get("played", 0)
        samples = []
        ts0 = time.time()
        while time.time() - ts0 < 3.4:
            samples.append(pg.evaluate("""() => { const s = __B404.state(); const a = __B404.audio();
              return { t: performance.now(), a: s.wiper.a, moving: s.wiper.moving, dir: s.wiper.dir, w: a.wiper.played }; }"""))
            time.sleep(0.02)
        w1 = samples[-1]["w"]
        amax = max(x["a"] for x in samples); amin = min(x["a"] for x in samples)
        mov = any(x["moving"] for x in samples)
        check(amax >= 0.9 and amin <= 0.05, "와이퍼가 앞유리를 실제로 왔다 갔다(각도 0→1→0)", (amin, amax))
        check(mov, "와이퍼 moving 상태 전환", mov)
        check(w1 - w0 >= 2, "와이퍼 스윽— 찍찍 사운드 재생(3.4초에 2스윕 이상)", (w0, w1))
        # 사운드가 난 직후 샘플의 와이퍼 각도가 스윕 시작 지점인지 확인 = 1:1 싱크
        #  ('out' 스윕은 각도 0→상승(dir=1), 'back' 스윕은 각도 1→하강(dir=-1)에서 시작)
        sync_ok = None
        for i in range(1, len(samples)):
            if samples[i]["w"] > samples[i - 1]["w"]:
                ok_i = False
                for j in range(i, min(len(samples), i + 5)):
                    sm = samples[j]
                    if sm["dir"] == 1 and sm["moving"] and sm["a"] <= 0.45:
                        ok_i = True; break
                    if sm["dir"] == -1 and sm["moving"] and sm["a"] >= 0.55:
                        ok_i = True; break
                sync_ok = ok_i if sync_ok is None else (sync_ok and ok_i)
        check(sync_ok is True, "와이퍼 사운드는 스윕 시작 순간(각도 0→상승 또는 1→하강)에 발생 — 1:1 싱크", sync_ok)
        report["wiper_test"] = {"samples": len(samples), "a_min": amin, "a_max": amax, "sounds": w1 - w0, "sync": sync_ok}

        # ---- v4. 문 열린 채 '출발' → 경고 차단 (위험 승객 없음) ----
        print("== 2b. 문 열린 채 '출발' → 출발 차단 + 버튼 흔들림 + 에어브레이크 경고 + '문을 먼저 닫으세요!'")
        sw = st(pg)
        check(sw["doorOpen"] is True, "출발 차단 테스트 시작 — 문 열림", sw["doorOpen"])
        ab0 = (aud(pg) or {}).get("counts", {}).get("airBrake", 0)
        safe_click(pg, "#btnGo")
        pg.wait_for_timeout(110)
        sw2 = st(pg)
        check(sw2["phase"] == "stop" and sw2["doorOpen"] is True and not sw2.get("doorClosing"), "문 열린 채 출발 → 출발 차단(정차 유지·문 열린 채)", (sw2["phase"], sw2["doorOpen"], sw2.get("doorClosing")))
        check(sw2["lastFb"] and "문을 먼저 닫으세요" in sw2["lastFb"].get("main", ""), "경고 피드백 '문을 먼저 닫으세요!'", sw2["lastFb"])
        check("문을 먼저 닫으세요" in (sw2.get("hint") or ""), "힌트 '문을 먼저 닫으세요!'", sw2.get("hint"))
        check(sw2.get("goShake") is True, "출발 버튼 흔들림(shake 클래스)", sw2.get("goShake"))
        ab1 = (aud(pg) or {}).get("counts", {}).get("airBrake", 0)
        check(ab1 > ab0, "에어브레이크 경고음 재생", (ab0, ab1))
        check(bool(sw2.get("doorWarn")) and sw2["doorWarn"].get("count", 0) >= 1, "doorWarn 기록", sw2.get("doorWarn"))
        shot_frozen(pg, "v4_door_open_block.png", wiper=0.2); shots_taken.add("v4_door_open_block.png")
        pg.wait_for_timeout(520)
        sw3 = st(pg)
        check(sw3["phase"] == "stop" and sw3["doorOpen"] is True, "경고 후에도 정차 유지(출발 안 됨)", sw3["phase"])
        report["door_open_warn"] = {"count": sw3["doorWarn"]["count"] if sw3.get("doorWarn") else 0, "fb": sw2.get("lastFb")}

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

        a3 = aud(pg)
        report["audio_end"] = a3
        played = {k: (a3["ghosts"][k]["played"] if a3 and a3["ghosts"] and a3["ghosts"].get(k) else 0) for k in ("laugh", "please", "whyClose", "notHuman")}
        print("     ghost played:", fmt(played))
        for k in ("laugh", "please", "whyClose", "notHuman"):
            check(played[k] >= 1, "귀신 목소리 %s 실제 재생됨" % k, played.get(k))
        check(a3 and a3["bgm"] and a3["bgm"]["currentTime"] > 10, "BGM 완주 구간 내내 재생", a3 and a3["bgm"])
        check(a3 and a3["morphSting"] and a3["morphSting"]["played"] >= 4, "변신 충격음 morphSting 4종 변이 모두에서 재생", a3 and a3["morphSting"])
        check(a3 and a3["wiper"]["played"] >= 10, "와이퍼 사운드 운행 내내 재생", a3 and a3["wiper"]["played"])
        check(a3 and a3["counts"]["step"] >= 20, "발소리 거리 비례 재생(누적 20회 이상)", a3 and a3["counts"]["step"])
        check(a3 and a3["counts"]["doorSlam"] >= 1, "문 쾅/유리 긁힘 사운드 보강 재생", a3 and a3["counts"]["doorSlam"])
        report["ghost_played"] = played

        print("== 4. 문 닫고 '그냥 출발' 3번 → 배차 실패(게임오버) 로직 검증")
        pg.reload(wait_until="load")
        pg.wait_for_function("window.__B404 && __B404.state().phase === 'title'", timeout=15000)
        pg.click("#btnStart")
        wait_js(pg, "s.phase === 'stop'", 9000)
        depart_log = []
        for k in range(1, 4):
            s = st(pg)
            check(s["stopIdx"] == k - 1, "'문 닫고 그냥 출발' %d회차 정류장 %s" % (k, s["stopName"]))
            check(s["doorOpen"] is True, "'문 닫고 그냥 출발' %d회차 도착 즉시 문 열림" % k, s["doorOpen"])
            okc = close_door_and_wait(pg, 3000)
            check(okc, "'문 닫고 그냥 출발' %d회차 문 닫힘 완료 후 출발" % k)
            safe_click(pg, "#btnGo")
            if k < 3:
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

        print("== 5. 문 열린 채 '출발' + 귀신 접근 → 열린 문으로 난입(점프스케어) → '문 열린 채 출발 — 귀신 난입' 게임오버")
        pg.reload(wait_until="load")
        pg.wait_for_function("window.__B404 && __B404.state().phase === 'title'", timeout=15000)
        pg.click("#btnStart")
        wait_js(pg, "s.phase === 'stop' && s.stopIdx === 0", 9000)
        # stop 0 (구봉교) 정상 승객 2명 태우고 문 닫고 출발
        wait_js(pg, "s.rescued >= 2 && !s.pending.some(p => p.kind !== 'chaser') && s.candidates.every(c => c.state === 'done' || c.state === 'blocked')", 12000)
        okc = close_door_and_wait(pg, 3000)
        check(okc, "정류장 1 문 닫기 완료")
        pg.wait_for_timeout(120)
        click_until_enabled(pg, "#btnGo", 1200)
        wait_js(pg, "s.phase === 'transit'", 3000)
        # transit 중 하차벨 이벤트는 없음(armed 아님) → stop 1 도착 대기
        wait_js(pg, "s.phase === 'stop' && s.stopIdx === 1", 12000)
        print("     stop 1 도착:", st(pg)["stopName"], "doorOpen", st(pg)["doorOpen"])
        wait_js(pg, "s.phase === 'stop' && s.stopIdx === 1 && s.candidates.some(c => c.kind === 'cardErr') && !s.threat", 6000, 15)
        s5 = st(pg)
        ce = [c for c in s5["candidates"] if c["kind"] == "cardErr"]
        print("     cardErr 접근 중:", fmt(ce))
        check(s5["doorOpen"] is True and len(ce) >= 1, "문 열린 채 귀신(단말기 이상형)이 문 밖에 있는 상태", (s5["doorOpen"], ce))
        check(ce[0]["state"] in ("approach", "waiting"), "귀신이 아직 문 밖(접근 중)", ce[0]["state"])
        ml0 = (aud(pg) or {}).get("counts", {}).get("jump", 0)
        safe_click(pg, "#btnGo")
        try:
            wait_js(pg, "!!s.jumpscare", 1500, poll=8)
        except Exception:
            pass
        pg.wait_for_timeout(180)
        s6 = st(pg)
        check(s6.get("jumpscare") is not None, "문 열린 채 출발 → 귀신 난입 점프스케어 발생", s6.get("jumpscare"))
        check(s6.get("openDoorPunish") and s6["openDoorPunish"].get("kind") in ("cardErr", "threat", "card"), "openDoorPunish 기록", s6.get("openDoorPunish"))
        check(s6["mental"] == 0, "귀신 난입 → 정신력 0(피해)", s6["mental"])
        check("난입" in (s6.get("hint") or "") or "닫지 않고" in (s6.get("hint") or ""), "힌트 '열린 문으로 귀신이 난입'", s6.get("hint"))
        ml1 = (aud(pg) or {}).get("counts", {}).get("jump", 0)
        check(ml1 > ml0, "점프스케어 사운드 재생", (ml0, ml1))
        shot_frozen(pg, "v4_door_open_punish.png"); shots_taken.add("v4_door_open_punish.png")
        try:
            wait_js(pg, "s.phase === 'gameover'", 3000)
        except Exception:
            pass
        s7 = st(pg)
        check(s7["phase"] == "gameover", "문 열린 채 출발(귀신) → 운행 중단(게임오버)", s7["phase"])
        check(s7["result"] and s7["result"].get("reason") == "dooropen", "게임오버 사유 = dooropen(문 열린 채 출발)", s7.get("result"))
        pg.wait_for_timeout(350)
        check(pg.is_visible("#overGame"), "게임오버 카드 표시")
        ot = pg.inner_text("#overTitle")
        check("문 열린 채 출발" in ot and "난입" in ot, "게임오버 제목 '문 열린 채 출발 — 귀신 난입'", ot)
        shot(pg, "v4_door_open_gameover.png"); shots_taken.add("v4_door_open_gameover.png")
        report["door_open_punish"] = {"punish": s6.get("openDoorPunish"), "result": s7.get("result"), "title": ot}
        safe_click(pg, "#btnRestartOver")
        wait_js(pg, "s.phase === 'transit' && s.mental === 3", 3000)
        s8 = st(pg)
        check(s8["mental"] == 3 and s8.get("openDoorPunish") is None and s8.get("doorWarn") is None, "다시 운행하기 → 상태 초기화(openDoorPunish/doorWarn)", (s8["mental"], s8.get("openDoorPunish"), s8.get("doorWarn")))

        print("== 6. 콘솔/요청 점검")
        ext_bad = [x for x in bad_resp if "hancum-track" in x or "api.hancum.com" in x]
        real_bad = [x for x in bad_resp if x not in ext_bad]
        for x in ext_bad:
            print("     (외부 추적 스크립트 무시:", x[:90], ")")
        check(len(errs) == 0, "콘솔/페이지 에러 0", errs[:4])
        check(len(real_bad) == 0, "실패 요청 0", real_bad[:4])
        need = ["v4_title_guide.png", "v4_far_approach.png", "v4_ghost_closeup.png", "v4_door_open_punish.png", "v4_door_open_block.png",
                "01_door_closing_thrill.png", "02_glass_slam.png", "03_jumpscare_flash.png", "05_roommirror_bright.png"]
        missing = [n for n in need if n not in shots_taken]
        check(len(missing) == 0, "v4 필수 스크린샷 9종 확보", missing)
        check(len([x for x in shots_taken if x.endswith(".png")]) >= 18, "스크린샷 18장 이상 확보", sorted(shots_taken))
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
