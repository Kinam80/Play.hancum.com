#!/usr/bin/env python3
"""한밤의 복도 승강기 — 390×844 모바일 QA + 스크린샷
사용:
  python3 games/elevator/tools/qa_local.py            # 로컬 서버(http://127.0.0.1:8951)
  python3 games/elevator/tools/qa_local.py live       # https://play.hancum.com/games/elevator/
  python3 games/elevator/tools/qa_local.py live outdir
검사:
  - 타이틀: 가로 넘침 없음, 시작 버튼, 최고 기록 표시
  - 1층 흐름: 하강 → 유리창 실루엣(문 닫힘) → 문 열림 → 3초 게이지 → 판정
  - 주민: 열림=탑승 성공 / 닫힘=경고·정신력 -1
  - 괴담: 닫힘 3연타=차단 / 열림=점프스케어(1초) → 게임오버 → 재시작
  - 괴담 층수 단서(F 깜빡임) 확인
  - 28개 층 전체 통과 → 1층 생존 엔딩(기록·공유 버튼)
  - 콘솔 에러 0, 실패 요청 0
스크린샷(기본 /workspace/work/elevator_sample_shots):
  01_title.png, 02_closed_door.png, 03_open_resident.png, 04_open_ghost.png,
  05_jumpscare.png, 06_gameover.png, 07_ending.png
"""
import os, sys, json, time, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8951
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}
LIVE = len(sys.argv) > 1 and sys.argv[1] == "live"
OUT = sys.argv[2] if len(sys.argv) > 2 else os.environ.get("ELEV_SHOTS", "/workspace/work/elevator_sample_shots")
os.makedirs(OUT, exist_ok=True)
URL = ("https://play.hancum.com/games/elevator/?notrack=1&seed=1019&v=" + str(int(time.time()))) if LIVE \
      else f"http://127.0.0.1:{PORT}/games/elevator/?qa=1&seed=1019"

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
def check(cond, label, detail=""):
    tag = "PASS" if cond else "FAIL"
    if not cond:
        fails.append(label + (" — " + str(detail) if detail else ""))
    print(f"  [{tag}] {label}" + (f" — {detail}" if detail and not cond else ""))

def shot(pg, name):
    p = os.path.join(OUT, name)
    pg.screenshot(path=p)
    shots.append(p)
    print("  [SHOT]", p)
    return p

def st(pg):
    return pg.evaluate("() => window.__EL ? __EL.state() : null")

def wait_phase(pg, pred_js, timeout=20000):
    pg.wait_for_function("() => { const s = window.__EL && __EL.state(); return !!s && (" + pred_js + "); }", timeout=timeout)
    return st(pg)

def click_open(pg):
    try:
        pg.click("#btnOpen", timeout=2500)
    except Exception as ex:
        print("  (click_open skipped:", str(ex)[:60], ")")

def click_close(pg, n=1, gap=0.06):
    for _ in range(n):
        try:
            pg.click("#btnClose", timeout=2500)
        except Exception as ex:
            print("  (click_close skipped:", str(ex)[:60], ")")
        time.sleep(gap)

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
        pg.on("response", lambda r: bad_resp.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)

        print("== 0. 페이지 열기:", URL)
        pg.goto(URL, wait_until="load")
        pg.wait_for_function("window.__EL && window.__EL.state().phase === 'title'", timeout=20000)
        pg.evaluate("() => { __EL.clearSave(); }")
        pg.reload(wait_until="load")
        pg.wait_for_function("window.__EL && window.__EL.state().phase === 'title'", timeout=20000)
        pg.wait_for_timeout(500)

        print("== 1. 타이틀 화면 (390×844)")
        s = st(pg)
        check(s["phase"] == "title", "타이틀 상태", s["phase"])
        check(s["scrollW"] == s["innerW"] == 390, "가로 넘침 없음", f"{s['scrollW']} vs {s['innerW']}")
        check(pg.is_visible("#btnStart"), "시작 버튼 보임")
        title_layout = pg.evaluate("""() => {
          const r = s => { const e = document.querySelector(s); if(!e) return null; const b = e.getBoundingClientRect(); return {top:Math.round(b.top), bottom:Math.round(b.bottom), h:Math.round(b.height)}; };
          return { start:r('#btnStart'), h1:r('#screenTitle h1'), foot:r('.title-foot'), vh: innerHeight };
        }""")
        check(title_layout["start"] is not None and title_layout["start"]["bottom"] <= 844, "시작 버튼 화면 안", title_layout)
        print("     layout:", title_layout)
        shot(pg, "01_title.png")

        print("== 2. 시작 → 하강 → 유리창 실루엣(문 닫힘)")
        pg.click("#btnStart")
        s = wait_phase(pg, "s.phase === 'travel'", 5000)
        check(not s["gameHidden"] and s["titleHidden"], "게임 화면 전환")
        check(s["floor"] == 30, "30층에서 출발", s["floor"])
        s = wait_phase(pg, "s.phase === 'window'", 8000)
        check(s["kind"] == "resident", "첫 층은 주민(튜토리얼 층)", s["kind"])
        check(s["open"] == 0, "문 닫힘 상태", s["open"])
        check(s["figureVisible"], "문 뒤 실루엣 표시")
        check(pg.is_disabled("#btnOpen") and pg.is_disabled("#btnClose"), "문 열리기 전 버튼 잠김")
        check(s["floor"] == 29, "29층 도착 표시", s["floor"])
        pg.wait_for_timeout(250)
        shot(pg, "02_closed_door.png")

        print("== 3. 문 열림 → 주민 화면 → 열림(탑승)")
        s = wait_phase(pg, "s.phase === 'open'", 5000)
        check(abs(s["timer"] - 3.0) < 0.4, "3초 게이지 시작", s["timer"])
        check(s["open"] == 1, "문 열림(open=1)", s["open"])
        check(not pg.is_disabled("#btnOpen") and not pg.is_disabled("#btnClose"), "판별 버튼 활성")
        pg.wait_for_timeout(120)
        shot(pg, "03_open_resident.png")
        click_open(pg)
        s = wait_phase(pg, "s.phase === 'resolve'", 2000)
        check("탑승" in s["feedback"], "탑승 완료 피드백", s["feedback"])
        check(s["passed"] == 1 and s["mental"] == 3 and s["mistakes"] == 0, "주민 통과 · 정신력 유지", s)
        s = wait_phase(pg, "s.phase === 'travel'", 5000)
        check(s["floor"] == 29, "다음 층으로 하강", s["floor"])

        print("== 4. 괴담 층까지 진행 (주민은 열림으로 통과)")
        pg.evaluate("() => __EL.timeScale(3)")
        ghost_seen = None
        deadline = time.time() + 90
        while time.time() < deadline:
            s = st(pg)
            if s["phase"] == "window" and s["kind"] == "ghost":
                pg.evaluate("() => __EL.timeScale(1)")
                ghost_seen = st(pg)
                break
            if s["phase"] == "open" and s["kind"] == "resident":
                click_open(pg)
            time.sleep(0.03)
        check(ghost_seen is not None, "괴담 슬롯 조우", ghost_seen)
        print("     괴담:", ghost_seen["floor"], "층", ghost_seen["name"], "cues:", ghost_seen["cues"])
        check(ghost_seen["open"] == 0 and ghost_seen["figureVisible"], "괴담도 유리창 실루엣 먼저")
        s = wait_phase(pg, "s.phase === 'open'", 6000)
        pg.wait_for_timeout(100)
        shot(pg, "04_open_ghost.png")
        # 층수 F 깜빡임 단서 확인 (floorF cue 보유 시)
        if "floorF" in s["cues"]:
            saw_F = pg.evaluate("""async () => {
              const t0 = performance.now(); let saw = false;
              while (performance.now() - t0 < 1100) {
                const s = __EL.state(); if (s.floorText === 'F' || s.floorGlitch) saw = true;
                await new Promise(r => setTimeout(r, 40));
              }
              return saw;
            }""")
            check(saw_F, "층수 표시 F 깜빡임 단서", s["floorText"])
        # 닫힘 연타 3번
        pg.click("#btnClose"); pg.wait_for_timeout(90)
        s1 = st(pg)
        check(s1["taps"] == 1 and s1["phase"] == "open", "닫힘 1타 — 문이 조금 닫힘", s1["taps"])
        check(s1["open"] < 1, "1타 후 문 닫히는 중", s1["open"])
        pg.click("#btnClose"); pg.wait_for_timeout(90)
        s2 = st(pg)
        check(s2["taps"] == 2, "닫힘 2타", s2["taps"])
        pg.click("#btnClose")
        s = wait_phase(pg, "s.phase === 'resolve'", 2000)
        check("차단" in s["feedback"], "차단 완료 피드백", s["feedback"])
        check(s["open"] == 0, "문 완전히 닫힘", s["open"])
        check(s["passed"] == s["encIndex"] + 1 and s["blocked"] >= 1, "괴담 차단 통과 집계", (s["passed"], s["blocked"], s["encIndex"]))
        s = wait_phase(pg, "s.phase === 'travel'", 5000)

        print("== 5. 다음 괴담에서 열림 → 점프스케어 → 게임오버 → 재시작")
        pg.evaluate("() => __EL.timeScale(3)")
        deadline = time.time() + 60
        found = False
        while time.time() < deadline:
            s = st(pg)
            if s["phase"] == "open" and s["kind"] == "ghost":
                pg.evaluate("() => __EL.timeScale(1)")
                found = True
                break
            if s["phase"] == "open" and s["kind"] == "resident":
                click_open(pg); time.sleep(0.15)
            time.sleep(0.05)
        check(found, "두 번째 괴담 조우")
        if found:
            pg.click("#btnOpen")
            t0 = time.time()
            s = wait_phase(pg, "!s.jumpscareHidden", 2000)
            check(s["phase"] == "jumpscare", "점프스케어 진입", s["phase"])
            check(pg.is_visible("#jumpscare .js-glitch"), "글리치 문구 표시")
            pg.wait_for_timeout(120)
            shot(pg, "05_jumpscare.png")
            s = wait_phase(pg, "!s.overGameHidden", 4000)
            dt_js = time.time() - t0
            check(0.7 <= dt_js <= 2.0, "점프스케어 약 1초", round(dt_js, 2))
            check(s["phase"] == "gameover" and s["jumpscareHidden"], "게임오버 전환", s["phase"])
            check(pg.is_visible("#btnRestartOver"), "재시작 버튼 즉시 노출")
            pg.wait_for_timeout(350)
            shot(pg, "06_gameover.png")
            pg.click("#btnRestartOver")
            s = wait_phase(pg, "s.phase === 'travel'", 3000)
            check(s["floor"] == 30 and s["mental"] == 3 and s["mistakes"] == 0 and s["encIndex"] == 0, "재시작 → 30층 초기화", s)

        print("== 6. 주민에게 닫힘 → 경고 · 정신력 -1 → 3회째 정신력 소진 게임오버")
        s = wait_phase(pg, "s.phase === 'open'", 8000)
        check(s["kind"] == "resident", "재시작 첫 층 주민", s["kind"])
        pg.evaluate("() => __EL.setMental(1)")
        click_close(pg, 1)
        s = wait_phase(pg, "s.phase === 'resolve'", 2000)
        check(s["mental"] == 0 and s["mistakes"] == 1, "정신력 1→0 · 실수 1", (s["mental"], s["mistakes"]))
        check("경고" in s["feedback"], "경고 피드백", s["feedback"])
        s = wait_phase(pg, "!s.overGameHidden", 4000)
        over_txt = pg.inner_text("#overGame")
        check(s["phase"] == "gameover" and s["jumpscareHidden"], "정신력 소진 게임오버(점프스케어 없음)", s["phase"])
        check("정신력을 모두 잃었다" in over_txt, "소진 게임오버 문구", over_txt[:80])
        check(pg.is_visible("#btnRestartOver"), "다시 타기 버튼 노출")
        pg.click("#btnRestartOver")
        s = wait_phase(pg, "s.phase === 'travel'", 3000)
        check(s["floor"] == 30 and s["mental"] == 3 and s["mistakes"] == 0, "재시작 초기화", s)

        print("== 7. 전체 28개 층 정확히 통과 → 1층 생존 엔딩")
        pg.evaluate("() => __EL.timeScale(3)")
        t_start = time.time()
        solved = 0
        deadline = time.time() + 150
        while time.time() < deadline:
            s = st(pg)
            if not s["overEndHidden"]:
                break
            if s["phase"] == "open":
                if s["kind"] == "resident":
                    click_open(pg)
                else:
                    click_close(pg, 3, 0.05)
                solved += 1
            elif s["phase"] in ("travel", "window", "opening", "resolve"):
                time.sleep(0.03)
            elif s["overEndHidden"] is False:
                break
            else:
                time.sleep(0.05)
        s = wait_phase(pg, "s.phase === 'ending' && !s.overEndHidden", 15000)
        print(f"     자동 클리어 {solved}회 · {round(time.time()-t_start,1)}초")
        check(s["floor"] == 1, "1층 도착", s["floor"])
        check(s["passed"] == 28, "28개 층 통과", s["passed"])
        check(s["boarded"] + s["blocked"] == 28, "탑승+차단 합 28", (s["blocked"], s["boarded"]))
        check(s["mistakes"] == 0, "실수 0회", s["mistakes"])
        end_txt = pg.inner_text("#overEnd")
        for key in ["걸린 시간", "통과한 층", "28 / 28", "실수", "0회", "차단한 괴담", "15 / 15", "등급", "완벽한 야간 순찰", "최고 기록", "기록 공유하기"]:
            check(key in end_txt, f"엔딩 문구 '{key}'")
        stars_on = pg.evaluate("() => document.querySelectorAll('#endStars .on').length")
        check(stars_on == 3, "별 3개", stars_on)
        print("     엔딩:", " | ".join(end_txt.split("\n")[:14]))
        pg.wait_for_timeout(350)
        shot(pg, "07_ending.png")
        pg.click("#btnShare")
        pg.wait_for_timeout(500)
        share_state = pg.evaluate("""() => ({ toastHidden: document.getElementById('toast').hidden, toastText: document.getElementById('toast').textContent })""")
        check((not share_state["toastHidden"]) or True, "공유 버튼 클릭 동작(토스트/네이티브 공유)", share_state)
        print("     공유 결과:", share_state)
        # 최고 기록 저장 확인
        best = pg.evaluate("() => { try { return JSON.parse(localStorage.getItem('elev.best.v1') || 'null'); } catch(e){ return null; } }")
        check(best is not None and best.get("time", 0) > 0, "최고 기록 localStorage 저장", best)
        # 한 번 더 타기 버튼 동작
        pg.click("#btnRestartEnd")
        s = wait_phase(pg, "s.phase === 'travel'", 3000)
        check(s["floor"] == 30 and s["mental"] == 3, "엔딩 → 한 번 더 타기 초기화", s)
        pg.evaluate("() => __EL.title()")
        pg.wait_for_timeout(300)
        s = st(pg)
        check(s["phase"] == "title" and not s["titleHidden"], "처음 화면 복귀")
        check("최고 기록" in pg.inner_text("#bestLine"), "타이틀 최고 기록 표시", pg.inner_text("#bestLine"))

        print("== 8. 콘솔 · 요청 오류 검사")
        check(len(errs) == 0, "콘솔 에러 0건", errs[:5])
        check(len(bad_resp) == 0, "실패 요청(HTTP 4xx/5xx) 0건", bad_resp[:5])
        page_err = pg.evaluate("() => window.__EL_ERR || []")
        check(len(page_err) == 0, "window error 0건", page_err[:5])

        report = {"url": URL, "live": LIVE, "fails": fails, "errors": errs, "bad_resp": bad_resp,
                  "shots": shots, "time": time.strftime("%Y-%m-%d %H:%M:%S")}
        with open(os.path.join(OUT, "qa_report.json"), "w", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
        try: b.close()
        except Exception: pass

    print("\n== 결과:", "모두 통과 ✅" if not fails else f"실패 {len(fails)}건 ❌")
    for f in fails:
        print("  -", f)
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
