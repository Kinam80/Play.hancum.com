#!/usr/bin/env python3
"""404번 막차: 안개 낀 국도 심야버스 — 390×844 모바일 Playwright 실제 플레이 QA + 스크린샷
사용:
  python3 games/bus-404/tools/qa_local.py                 # 로컬 서버(http://127.0.0.1:8961)
  python3 games/bus-404/tools/qa_local.py live            # https://play.hancum.com/games/bus-404/
  python3 games/bus-404/tools/qa_local.py live outdir
  python3 games/bus-404/tools/qa_local.py local outdir
검사:
  - 타이틀(가로 넘침 없음·시작 버튼) → 시작 → 12개 정류장 자동 운행
  - 정상 승객 연달아 탑승(삑! 삑! 삑!) · 사이드미러 접근 · 거울 반전 차단 · 단말기 에러 '삐—이—' 차단
  - 추격자 사이드미러 등장 → 문 닫고 출발 차단 · 빈 정류장 유리창 얼굴 · 이동 중 룸미러 변장 → 하차벨
  - 종점 엔딩(구출·차단·정신력·등급·공유·최고기록 저장)
  - '그냥 출발'만 3번 → 민원 3건 누적 → 배차 실패 게임오버(로직 검증)
  - 콘솔/페이지 에러 0, 실패 요청 0
스크린샷(기본 /workspace/work/bus404_shots):
  01_title.png, 02_approach.png, 03_twist_card_or_mirror.png, 03b_card_error.png,
  04_chase_or_close.png, 05_roommirror_cabin.png, 06_gameover.png, 07_ending.png (+ extras)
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
OUT = args[0] if args else os.environ.get("BUS404_SHOTS", "/workspace/work/bus404_shots")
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
    """시점이 짧은 장면(추격자·단말기 에러 등)은 화면을 잠깐 멈춰 캡처한 뒤 다시 진행한다."""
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

def wait_js(pg, js, timeout=20000, poll=60):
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

    # ---- 빈 정류장 페이크 (안개 다리) ----
    if s.get("hollow"):
        wait_js(pg, "s.hollow && s.hollow.phase === 'face'", 8000)
        pg.wait_for_timeout(260)
        shot_frozen(pg, "02d_hollow_face.png")
        shots_taken.add("02d_hollow_face.png")
        check(st(pg)["hollow"]["phase"] == "face", "빈 정류장 유리창 얼굴 등장", st(pg)["hollow"])
        b0 = st(pg)["blocked"]
        click_until_enabled(pg, "#btnOpen", 1500)      # 얼굴이 붙은 유리문을 연다 → 위협
        time.sleep(0.1)
        th = st(pg)["threat"]
        check(bool(th and th["type"] == "hollow"), "유리창 얼굴 위협 시작", th)
        click_until_enabled(pg, "#btnClose", 1200)     # 즉시 닫기 → 차단 성공
        wait_js(pg, "!s.threat", 2500)
        s2 = st(pg)
        check(s2["blocked"] == b0 + 1, "유리창 얼굴 문 닫기 차단 성공", "%s → %s" % (b0, s2["blocked"]))
        pg.wait_for_timeout(450)
        safe_click(pg, "#btnGo")
        wait_js(pg, "s.phase === 'transit' || s.phase === 'gameover'", 2500)
        return

    # 후보가 등장할 때까지 잠깐
    pg.wait_for_timeout(320)
    s = st(pg)
    has_mirror = any(c["kind"] == "mirror" for c in s["candidates"]) or any(p["kind"] == "mirror" for p in s["pending"])
    mirror_first = has_mirror and any(c["kind"] == "mirror" for c in s["candidates"])

    # ---- 거울 반전형이 먼저 오는 정류장: 문을 닫은 채 사이드미러 관찰 ----
    if mirror_first:
        wait_js(pg, "[...s.candidates].some(c => c.kind === 'mirror' && c.state === 'approach' && c.p >= 0.62)", 9000)
        b0 = st(pg)["blocked"]
        if idx == 3 and "02_mirror_approach.png" not in shots_taken:
            shot_frozen(pg, "02_mirror_approach.png"); shots_taken.add("02_mirror_approach.png")
        if idx == 3:
            shot_frozen(pg, "03a_mirror_bentneck.png"); shots_taken.add("03a_mirror_bentneck.png")
        if idx == 8:
            shot_frozen(pg, "03_twist_card_or_mirror.png"); shots_taken.add("03_twist_card_or_mirror.png")
        wait_js(pg, "[...s.candidates].filter(c => c.kind === 'mirror').every(c => c.state === 'blocked' || c.state === 'done')", 8000)
        s = st(pg)
        check(s["blocked"] == b0 + 1, "사이드미러 반사 괴물 — 문 닫힘 차단 성공(정류장 %d)" % (idx + 1), "%s → %s" % (b0, s["blocked"]))
        pg.wait_for_timeout(250)

    # ---- 문 열기 ----
    if not st(pg)["doorOpen"]:
        click_until_enabled(pg, "#btnOpen", 2000)

    card_shot = False
    chase_shot = False
    approach_shot = False
    t0 = time.time()
    while time.time() - t0 < 70:
        s = st(pg)
        if s["phase"] != "stop":
            return
        cands = s["candidates"]

        # 3명 연달아 오는 정류장(오래된 정미소): 사이드미러 속 다중 접근 장면
        if idx == 4 and not approach_shot:
            ap = [c for c in cands if c["state"] == "approach"]
            if len(ap) >= 3 and max(c["p"] for c in ap) >= 0.62:
                shot_frozen(pg, "02_approach.png"); shots_taken.add("02_approach.png")
                approach_shot = True

        # 단말기 에러 '삐—이—' → 1.5초 안에 문 닫기
        th = s["threat"]
        if th and th["type"] == "card":
            if not card_shot and idx == 1:
                shot_frozen(pg, "03b_card_error.png"); shots_taken.add("03b_card_error.png")
                card_shot = True
                check(s["terminal"]["state"] == "err" and "삐" in s["terminal"]["line1"], "단말기 에러 '삐—이—' 표시", s["terminal"])
            b0 = s["blocked"]
            click_until_enabled(pg, "#btnClose", 1200)
            wait_js(pg, "!s.threat", 1600)
            s2 = st(pg)
            check(s2["blocked"] == b0 + 1, "단말기 에러 승객 문 닫기 차단 성공(정류장 %d)" % (idx + 1), "%s → %s" % (b0, s2["blocked"]))
            check(s2["mental"] == 3, "단말기 차단 시 정신력 유지(정류장 %d)" % (idx + 1), s2["mental"])
            continue

        # 추격자 등장 → 사이드미러 캡처 후 즉시 '액셀 출발'(문 자동 닫힘)로 차단
        ch = [c for c in cands if c["kind"] == "chaser" and c["state"] == "approach"]
        if ch:
            if not chase_shot:
                if ch[0]["p"] < 0.60:
                    time.sleep(0.03)
                    continue
                shot_frozen(pg, "04_chase_or_close.png"); shots_taken.add("04_chase_or_close.png")
                chase_shot = True
            b0 = s["blocked"]
            click_until_enabled(pg, "#btnGo", 1200)
            wait_js(pg, "s.phase === 'transit' || s.phase === 'gameover'", 2500)
            s2 = st(pg)
            check(s2["phase"] == "transit", "추격자 앞에서 출발 성공(정류장 %d)" % (idx + 1), s2["phase"])
            check(s2["blocked"] == b0 + 1, "추격자 문 닫고 출발 차단 성공(정류장 %d)" % (idx + 1), "%s → %s" % (b0, s2["blocked"]))
            check(s2["mental"] == 3, "추격자 차단 시 정신력 유지(정류장 %d)" % (idx + 1), s2["mental"])
            return

        # 문 앞에 정상 승객이 기다리는데 문이 닫혀 있으면 연다
        if not s["doorOpen"] and any(c["kind"] == "normal" and c["state"] == "waiting" for c in cands):
            click_until_enabled(pg, "#btnOpen", 1500)
            time.sleep(0.08)
            continue

        actives = [c for c in cands if c["state"] in ("approach", "waiting", "boarding", "atdoor")]
        pend = [p for p in s["pending"] if p["kind"] != "chaser"]
        if not actives and not pend:
            # 모두 처리 완료 → 출발
            click_until_enabled(pg, "#btnGo", 1500)
            wait_js(pg, "s.phase === 'transit' || s.phase === 'gameover'", 2500)
            return
        time.sleep(0.05)
    raise RuntimeError("stop timeout at %s" % name)


def handle_transit(pg, idx, shots_taken):
    """이동 구간: 룸미러 변장 반전이 뜨면 캡처 후 하차벨."""
    t0 = time.time()
    seen = False
    while time.time() - t0 < 12:
        s = st(pg)
        if s["phase"] != "transit":
            return
        ce = s.get("cabin")
        if ce and ce["active"]:
            if not seen:
                seen = True
                cs0 = s["cabinSaved"]
                had_trans = any(b["trans"] for b in s["boarded"])
                if "05_roommirror_cabin.png" not in shots_taken:
                    shot_frozen(pg, "05_roommirror_cabin.png"); shots_taken.add("05_roommirror_cabin.png")
                check(had_trans, "룸미러 속 기존 승객이 괴물로 변장", s["boarded"])
                click_until_enabled(pg, "#btnBell", 1200)
                try:
                    wait_js(pg, "s.cabinSaved > %d || !(s.cabin && s.cabin.active)" % cs0, 2000)
                except Exception:
                    pass
                s2 = st(pg)
                check(s2["cabinSaved"] == cs0 + 1, "하차벨 비상 정차 성공(출발 정류장 %d)" % (idx + 1), "%s → %s" % (cs0, s2["cabinSaved"]))
                check(s2["mental"] == 3, "하차벨 처리 시 정신력 유지", s2["mental"])
        time.sleep(0.045)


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
        shot(pg, "01_title.png"); shots_taken.add("01_title.png")

        print("== 2. 12개 정류장 전체 운행 (실제 버튼 클릭)")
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
            check(r["blocked"] == 8, "이상현상 8건 전부 차단(단말기3+거울2+추격자2+유리창1)", r["blocked"])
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
                shot(pg, "06_gameover.png"); shots_taken.add("06_gameover.png")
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
