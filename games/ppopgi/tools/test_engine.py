#!/usr/bin/env python3
"""문방구 뽑기방 규칙 엔진·저장·공유 단위 테스트 (Playwright Chromium 위에서 js 실행)

사용: python3 games/ppopgi/tools/test_engine.py
"""
import os, sys, json, math, time, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8995
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

results = []


def ok(cond, name, detail=""):
    results.append({"ok": bool(cond), "name": name, "detail": "" if cond else str(detail)})
    print(("  [PASS] " if cond else "  [FAIL] ") + name + ((" — " + str(detail)) if (not cond and detail != "") else ""))


def near(a, b, tol=1e-6):
    return a is not None and abs(a - b) <= tol


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=REPO, **kw)

    def log_message(self, *a):
        pass


socketserver.TCPServer.allow_reuse_address = True
httpd = socketserver.TCPServer(("127.0.0.1", PORT), H)
httpd.daemon_threads = True
threading.Thread(target=httpd.serve_forever, daemon=True).start()

with sync_playwright() as p:
    b = p.chromium.launch(env=ENV)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    ctx.route("https://api.hancum.com/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body="/* blocked in test */"))
    pg = ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://127.0.0.1:%d/games/ppopgi/" % PORT)
    pg.wait_for_timeout(400)
    ev = pg.evaluate

    # ================= 1) 로드 =================
    loaded = ev("() => ({ e: !!window.PpopgiEngine, st: !!window.PpopgiStorage, sh: !!window.PpopgiShare, au: !!window.PpopgiAudio, hook: !!window.__ppopgi, keys: Object.keys(window.PpopgiEngine || {}).length })")
    ok(loaded["e"] and loaded["st"] and loaded["sh"] and loaded["au"] and loaded["hook"], "엔진·저장·공유·오디오·메인 로드", loaded)
    ok(loaded["keys"] >= 30, "PpopgiEngine 내보내기 %d개 (≥30)" % loaded["keys"], loaded)
    ok(not errors, "페이지 로드 중 JS 에러 0", errors[:3])

    # ================= 2) 상수 =================
    c = ev("""() => { const C = PpopgiEngine.CONST; return {
      COINS:C.COINS, PITY_FAILS:C.PITY_FAILS, GRIP_CAP:C.GRIP_CAP, J_LIFT:C.J_LIFT, J_TRAVEL:C.J_TRAVEL,
      BEAT_TIMES:C.BEAT_TIMES, PWIN:C.PERFECT_WIN_SEC, GWIN:C.GOOD_WIN_SEC, PGAIN:C.PERFECT_GAIN, GGAIN:C.GOOD_GAIN,
      NMIN:C.NOISE_MIN, NMAX:C.NOISE_MAX, V_MOVE:C.V_MOVE, V_DOWN:C.V_DOWN, V_UP:C.V_UP, V_TRAVEL:C.V_TRAVEL,
      CLOSE:C.CLOSE_SEC, DROP:C.DROP_SEC, RHIT:C.RESOLVE_HIT_SEC, RMISS:C.RESOLVE_MISS_SEC,
      FDT:C.FIXED_DT, SUB:C.MAX_SUBSTEPS, FCLAMP:C.FRAME_DT_CLAMP, FLOOR:C.FLOOR_Y, MISS:C.MISS_DESCEND_Y,
      CMIN:C.CLAW_MIN_X, CMAX:C.CLAW_MAX_X, CHUTE:C.CHUTE_X, CUP:C.CUP_REST_Y, RAIL:C.RAIL_Y,
      PL:C.PIT_LEFT, PG:C.PIT_GAP, PR:C.PIT_RIGHT, MAX:C.MAX_SCORE,
      CLAB:C.COUNTDOWN_LABELS, CTIM:C.COUNTDOWN_TIMES, RETRY:C.RETRY_COUNTDOWN_SEC }; }""")
    ok(c["COINS"] == 5 and c["PITY_FAILS"] == 3 and c["GRIP_CAP"] == 1.0, "COINS 5 · PITY_FAILS 3 · GRIP_CAP 1.0", c)
    ok(near(c["J_LIFT"], 0.08) and near(c["J_TRAVEL"], 0.06), "충격 J_LIFT 0.08 · J_TRAVEL 0.06", c)
    ok(c["BEAT_TIMES"] == [0.28, 0.66, 1.04] and near(c["PWIN"], 0.09) and near(c["GWIN"], 0.18) and near(c["PGAIN"], 0.08) and near(c["GGAIN"], 0.04),
       "박자 0.28/0.66/1.04 · PERFECT ±0.09 +0.08 · GOOD ±0.18 +0.04", c)
    ok(near(c["NMIN"], 0.85) and near(c["NMAX"], 1.15), "잡음 0.85~1.15", c)
    ok(c["V_MOVE"] == 640 and c["V_DOWN"] == 520 and c["V_UP"] == 500 and c["V_TRAVEL"] == 240, "V_MOVE 640 · V_DOWN 520 · V_UP 500 · V_TRAVEL 240", c)
    ok(near(c["CLOSE"], 0.22) and near(c["DROP"], 0.35) and near(c["RHIT"], 0.85) and near(c["RMISS"], 0.75), "CLOSE 0.22 · DROP 0.35 · RESOLVE 0.85/0.75", c)
    ok(near(c["FDT"], 1 / 120) and c["SUB"] == 6 and near(c["FCLAMP"], 0.05), "고정 스텝 1/120 · 최대 6스텝 · dt 상한 0.05", c)
    ok(c["FLOOR"] == 628 and c["MISS"] == 608 and c["CMIN"] == 52 and c["CMAX"] == 352 and c["CHUTE"] == 52 and c["CUP"] == 204 and c["RAIL"] == 176,
       "FLOOR 628 · MISS 608 · CLAW 52~352 · CHUTE 52 · CUP 204 · RAIL 176", c)
    ok(c["PL"] == 92 and c["PG"] == 7 and c["PR"] == 372 and c["MAX"] == 150, "진열장 92~372 간격 7 · MAX 150", c)
    ok(c["CLAB"] == ["3", "2", "1", "뽑아!"] and c["CTIM"] == [0.55, 0.55, 0.55, 0.35] and near(c["RETRY"], 0.45), "카운트다운 3·2·1·뽑아! (0.55/0.55/0.55/0.35 · 다시 0.45)", c)

    # ================= 3) 상품 5종 =================
    pr = ev("() => PpopgiEngine.PRIZES.map(p => ({id:p.id,name:p.name,short:p.short,pts:p.pts,r:p.r,cy:p.cy,slip:p.slipRatePerSec}))")
    exp_pr = [
        {"id": "marbles", "name": "구슬 한 줌", "short": "구슬", "pts": 10, "r": 20, "cy": 608, "slip": 0.36},
        {"id": "ttakji", "name": "딱지 봉지", "short": "딱지", "pts": 20, "r": 22, "cy": 606, "slip": 0.38},
        {"id": "eraser", "name": "지우개", "short": "지우개", "pts": 30, "r": 24, "cy": 604, "slip": 0.40},
        {"id": "plush", "name": "봉제 곰인형", "short": "곰인형", "pts": 40, "r": 28, "cy": 600, "slip": 0.42},
        {"id": "robot", "name": "태엽 로봇", "short": "로봇", "pts": 50, "r": 32, "cy": 596, "slip": 0.44},
    ]
    ok(pr == exp_pr, "상품 5종 (점수·r·cy·미끄러짐) 기획서와 동일", pr)
    ok(sum(p["pts"] for p in pr) == 150 and sum(2 * p["r"] for p in pr) + 7 * 4 == 372 - 92, "점수 합 150 · 진열 폭 252+28=280=372−92", [sum(p["pts"] for p in pr)])

    # ================= 4) 등급 =================
    gr = ev("() => ({ list: PpopgiEngine.GRADES.map(g => [g.caught, g.id, g.name, g.meme]), f: [0,1,2,3,4,5].map(n => PpopgiEngine.gradeOfCount(n).name), ids: [0,1,2,3,4,5].map(n => PpopgiEngine.gradeOfCount(n).id) })")
    exp_gr = [[0, "window_shopper", "구경만 했다", "동전만 넣고 나왔다"], [1, "rookie", "뽑기 새내기", "하나 건졌으니 본전이다"],
              [2, "regular", "문방구 단골", "문방구 주인도 얼굴을 안다"], [3, "master", "뽑기 달인", "옆자리 아이가 구경한다"],
              [4, "expert", "인형뽑기 고수", "집게가 내 말을 듣는다"], [5, "prodigy", "인형뽑기 신동", "진열장을 통째로 비웠다"]]
    ok(gr["list"] == exp_gr, "등급 6단계 (개수 0~5 · 이름·밈)", gr["list"])
    ok(gr["f"] == ["구경만 했다", "뽑기 새내기", "문방구 단골", "뽑기 달인", "인형뽑기 고수", "인형뽑기 신동"], "gradeOfCount 경계 0~5", gr["f"])

    # ================= 5) 시드 · 진열 =================
    sd = ev("""() => ({
      o1: PpopgiEngine.layoutOrder(20270102), n1: PpopgiEngine.noiseSequence(20270102), p1: PpopgiEngine.layoutPositions(20270102),
      o2: PpopgiEngine.layoutOrder(731204915), n2: PpopgiEngine.noiseSequence(731204915), p2: PpopgiEngine.layoutPositions(731204915),
      o1b: PpopgiEngine.layoutOrder(20270102), n1b: PpopgiEngine.noiseSequence(20270102)
    })""")
    ok(sd["o1"] == ["robot", "ttakji", "eraser", "marbles", "plush"], "씨앗 20270102 → 순서 [robot, ttakji, eraser, marbles, plush]", sd["o1"])
    ok(sd["n1"] == [0.9096, 0.8592, 1.0387, 1.0855, 1.0184], "씨앗 20270102 → 잡음 [0.9096, 0.8592, 1.0387, 1.0855, 1.0184]", sd["n1"])
    ok([(q["id"], q["cx"], q["cy"]) for q in sd["p1"]] == [("robot", 124, 596), ("ttakji", 185, 606), ("eraser", 238, 604), ("marbles", 289, 608), ("plush", 344, 600)],
       "오늘 진열 cx 124/185/238/289/344 · cy 596/606/604/608/600", sd["p1"])
    ok(sd["o2"] == ["marbles", "plush", "eraser", "ttakji", "robot"], "씨앗 731204915 → 순서 [marbles, plush, eraser, ttakji, robot]", sd["o2"])
    ok(sd["n2"] == [1.0963, 0.8759, 1.0947, 0.967, 1.0736], "씨앗 731204915 → 잡음 [1.0963, 0.8759, 1.0947, 0.967, 1.0736]", sd["n2"])
    ok([(q["id"], q["cx"], q["cy"]) for q in sd["p2"]] == [("marbles", 112, 608), ("plush", 167, 600), ("eraser", 226, 604), ("ttakji", 279, 606), ("robot", 340, 596)],
       "731204915 진열 위치", sd["p2"])
    ok(sd["o1"] == sd["o1b"] and sd["n1"] == sd["n1b"], "같은 씨앗 = 같은 진열·같은 잡음 (재현성)", "")

    pack = ev("""() => {
      const T = PpopgiEngine, seeds = [20270102, 731204915, 1, 42, 20260101, 999999999, 123456789];
      let overlap = 0, bad = [];
      for (const s of seeds) {
        const ps = T.layoutPositions(s);
        for (let i = 0; i < ps.length; i++) {
          const p = ps[i];
          if (p.cx - p.r < 92 - 1e-9 || p.cx + p.r > 372 + 1e-9) bad.push([s, p.id, 'range']);
          if (p.cx < 52 || p.cx > 352) bad.push([s, p.id, 'claw']);
          if (p.cy + p.r !== 628) bad.push([s, p.id, 'floor']);
          if (p.cx - p.r < 84) bad.push([s, p.id, 'chute']);
          if (i > 0) { const q = ps[i-1]; if (p.cx - p.r - (q.cx + q.r) !== 7) bad.push([s, i, 'gap', p.cx - p.r - (q.cx + q.r)]); }
        }
        if (ps[0].cx - ps[0].r !== 92 || ps[4].cx + ps[4].r !== 372) bad.push([s, 'ends']);
      }
      return { overlap, bad };
    }""")
    ok(pack["bad"] == [], "7개 씨앗 진열: 겹침 0 · 왼쪽 끝 92 · 오른쪽 끝 372 · 간격 7 · cx∈[52,352] · 출구(x≤84)와 무겹침", pack["bad"][:6])

    rep = ev("""() => {
      const T = PpopgiEngine, set = new Set();
      for (let s = 1; s <= 599; s++) set.add(T.layoutOrder(s).join(','));
      const ns = T.noiseSequence(12345).every(v => v >= 0.85 && v <= 1.15);
      return { n: set.size, ns };
    }""")
    ok(rep["n"] == 120, "씨앗 1~599 → 진열 순서 120가지 전부 등장 (5!)", rep["n"])
    ok(rep["ns"], "모든 잡음 0.85~1.15 범위", "")

    ks = ev("() => [PpopgiEngine.kstSeed(new Date('2027-01-02T09:00:00+09:00')), PpopgiEngine.kstSeed(new Date('2027-01-01T23:59:59+09:00')), PpopgiEngine.kstDateStr(new Date('2027-01-02T00:30:00+09:00')), PpopgiEngine.dayBefore('2027-01-01'), PpopgiEngine.dayBefore('2027-03-01')]")
    ok(ks == [20270102, 20270101, "2027-01-02", "2026-12-31", "2027-02-28"], "KST 날짜 시드(20270102) · kstDateStr · dayBefore", ks)

    # ================= 6) 운반 타이밍 · 잡기 품질 =================
    ct = ev("""() => { const E = PpopgiEngine; const out = {};
      for (const p of E.PRIZES) { const q = E.layoutPositions(20270102).find(x => x.id === p.id); const t = E.carryTimes(p, q.cx); out[p.id] = { TL:t.TL, TT:t.TT, T:t.T }; }
      return out; }""")
    ok(near(ct["robot"]["TL"], 0.784) and near(ct["robot"]["TT"], 0.30) and near(ct["robot"]["T"], 1.084), "오늘 로봇 TL 0.784 · TT 0.300 · T 1.084", ct["robot"])
    ok(near(ct["ttakji"]["T"], 1.358, 1e-3) and near(ct["eraser"]["T"], 1.575, 1e-3) and near(ct["marbles"]["T"], 1.796, 1e-3) and near(ct["plush"]["T"], 2.009, 1e-3),
       "오늘 T: 딱지 1.358 · 지우개 1.575 · 구슬 1.796 · 곰 2.009", ct)
    ok(all(0.784 <= v["TL"] <= 0.808 for v in ct.values()), "TL 0.784~0.808초", ct)
    allT = ev("""() => { const E = PpopgiEngine; let mn = 99, mx = 0; const by = {};
      for (const p of E.PRIZES) {
        const l = E.carryTimes(p, 92 + p.r).T, r = E.carryTimes(p, 372 - p.r).T;
        by[p.id] = [l, r]; mn = Math.min(mn, l); mx = Math.max(mx, r);
      }
      return { mn, mx, by }; }""")
    ok(abs(allT["mn"] - 1.058) <= 0.01 and abs(allT["mx"] - 2.058) <= 0.01, "T 범위 1.058~2.058초 (왼쪽 끝 최단 · 오른쪽 끝 최장)", allT)

    gq = ev("""() => { const E = PpopgiEngine; const p = E.layoutPositions(20270102).find(x => x.id === 'robot');
      const mk = dx => E.makeCarry(p, p.cx + dx, false, 1.0).q;
      return { d0: mk(0), dhalf: mk(16), dRm1: mk(31), dR: mk(32), dRplus: mk(32.5) }; }""")
    ok(near(gq["d0"], 1.0) and near(gq["dhalf"], 0.5), "q: |dx|=0 → 1.00 · |dx|=r/2 → 0.50", gq)
    ok(0.03 <= gq["dRm1"] <= 0.05, "q: |dx|=r−1 → 0.03~0.05", gq)
    ok(gq["dR"] == 0, "q: |dx|=r → 0.00 (실패)", gq)

    # ================= 7) 성공 창 (기획서 검산표) =================
    win = ev("""() => { const E = PpopgiEngine; const pos = {}; for (const q of E.layoutPositions(20270102)) pos[q.id] = q;
      const out = { today: {}, left: {}, right: {}, worst: {}, worst2: {}, good3: {} };
      for (const id of ['robot','ttakji','eraser','marbles','plush']) {
        out.today[id] = [0,1,2,3].map(n => E.successWindow(id, pos[id].cx, 1.0, n));
        out.good3[id] = E.successWindow(id, pos[id].cx, 1.0, 0, undefined) && E.successWindow(id, pos[id].cx, 1.0, [0.04,0.04,0.04]);
      }
      for (const p of E.PRIZES) {
        out.left[p.id] = E.successWindow(p.id, 92 + p.r, 1.0, 3);
        out.right[p.id] = E.successWindow(p.id, 372 - p.r, 1.0, 3);
        out.worst[p.id] = E.successWindow(p.id, 372 - p.r, 1.15, 3);
        out.worst2[p.id] = E.successWindow(p.id, 372 - p.r, 1.15, 2);
      }
      return out; }""")
    exp_today = {"robot": [12.3, 14.8, 17.4, 18.0], "ttakji": [7.5, 9.3, 11.1, 12.8], "eraser": [5.5, 7.4, 9.3, 11.3], "marbles": [4.2, 5.8, 7.4, 9.0], "plush": [0.4, 2.6, 4.9, 7.1]}
    for k, v in exp_today.items():
        ok(all(abs(a - b) <= 0.15 for a, b in zip(win["today"][k], v)), "성공 창(오늘 배치, 잡음 1.0) %s 탭0~3 ≈ %s" % (k, v), win["today"][k])
    ok(all(abs(win["left"][k] - v) <= 0.2 for k, v in {"marbles": 12.9, "ttakji": 13.7, "eraser": 14.5, "plush": 16.3, "robot": 18.0}.items()), "왼쪽 끝(쉬움) 창 탭3 12.9~18.0px", win["left"])
    ok(all(abs(win["right"][k] - v) <= 0.15 for k, v in {"marbles": 7.1, "ttakji": 7.0, "eraser": 6.8, "plush": 7.1, "robot": 7.2}.items()), "오른쪽 끝(어려움) 창 탭3 6.8~7.2px", win["right"])
    ok(all(v >= 2.0 for v in win["worst"].values()) and all(abs(win["worst"][k] - v) <= 0.2 for k, v in {"marbles": 4.9, "ttakji": 4.5, "eraser": 3.9, "plush": 3.6, "robot": 3.0}.items()),
       "최악(잡음 1.15·오른쪽 끝·탭3) 3.0~4.9px — 전 상품 2px 이상", win["worst"])
    ok(all(abs(win["good3"][k] - v) <= 0.15 for k, v in {"robot": 15.4, "ttakji": 10.2, "eraser": 8.4, "marbles": 6.6, "plush": 3.8}.items()), "GOOD 3개 창 15.4/10.2/8.4/6.6/3.8", win["good3"])

    # ================= 8) 캐리 시뮬 · 박자 판정 =================
    sim = ev("""() => { const E = PpopgiEngine;
      const pos = {}; for (const q of E.layoutPositions(20270102)) pos[q.id] = q;
      return {
        perfect: E.simulateCarry({ prizeId:'robot', xClose: 124, dx: 0, noise: 1.0, taps: [0.28, 0.66, 1.04] }),
        none: E.simulateCarry({ prizeId:'plush', xClose: 344, dx: 2, noise: 1.0, taps: [] }),
        far: E.simulateCarry({ prizeId:'plush', xClose: 344, dx: 8, noise: 1.0, taps: [0.28, 0.66, 1.04] }),
        farOk: E.simulateCarry({ prizeId:'plush', xClose: 344, dx: 6, noise: 1.0, taps: [0.28, 0.66, 1.04] }),
        negDx: E.simulateCarry({ prizeId:'robot', xClose: 124, dx: -10, noise: 0.9096, taps: [0.28, 0.66, 1.04] }),
        plushTap3: E.simulateCarry({ prizeId:'plush', xClose: 344, dx: 4, noise: 1.0184, taps: [0.28, 0.66, 1.04] }),
        strong: E.simulateCarry({ prizeId:'plush', xClose: 344, dx: 27, noise: 1.15, strong: true, taps: [] }),
        strongEdge: E.simulateCarry({ prizeId:'plush', xClose: 344, dx: 28, noise: 1.15, strong: true, taps: [] })
      }; }""")
    ok(sim["perfect"]["success"] and sim["perfect"]["result"] == "catch", "오늘 로봇 완벽 정렬 + 3박자 → 성공", sim["perfect"]["result"])
    ok(not sim["none"]["success"] and sim["none"]["result"] == "slip", "오른쪽 끝 곰인형 탭 없음 → 미끄러짐", sim["none"]["result"])
    ok(not sim["far"]["success"] and sim["farOk"]["success"], "곰인형 오른쪽 끝: 창(7.1) 안 dx=6 성공 · 밖 dx=8 미끄러짐", [sim["farOk"]["result"], sim["far"]["result"]])
    ok(sim["negDx"]["success"], "로봇 dx=-10 · 잡음 0.9096 · 탭3 → 성공", sim["negDx"])
    ok(sim["plushTap3"]["success"], "곰인형 dx=4 · 잡음 1.0184 · 탭3 → 성공", sim["plushTap3"])
    ok(sim["strong"]["success"], "힘센 집게 |dx|=27(<r) → 탭 없이 성공", sim["strong"])
    ok(not sim["strongEdge"]["success"], "힘센 집게 |dx|=r(28) → 실패", sim["strongEdge"])

    tapj = ev("""() => { const E = PpopgiEngine; const p = E.prizeById('robot');
      const mk = () => E.makeCarry(p, 124, false, 1.0);
      let c = mk(); const perfect = E.tapCarry(c, 0.28 + 0.09); const used1 = c.tapsUsed.slice();
      let c2 = mk(); const justOver = E.tapCarry(c2, 0.28 + 0.091);
      let c3 = mk(); const good = E.tapCarry(c3, 0.28 + 0.18);
      let c4 = mk(); const miss = E.tapCarry(c4, 0.28 + 0.181); const usedMiss = c4.tapsUsed.slice();
      let c5 = mk(); const far = E.tapCarry(c5, 0.05);
      let c6 = mk(); E.tapCarry(c6, 0.28); const twice = E.tapCarry(c6, 0.28); 
      let c7 = mk(); E.tapCarry(c7, 0.28 + 0.10);  // GOOD → 사용
      let c8 = mk(); E.tapCarry(c8, 0.28 - 0.10);
      // T−0.02 규칙: 왼쪽 끝 구슬(112) T=1.058 → 1.04 박자는 무효
      const m = E.makeCarry(E.prizeById('marbles'), 112, false, 1.0);
      const late = E.tapCarry(m, 1.04);
      return { perfect: perfect.result, gain: perfect.gain, used1, justOver: justOver.result, good: good.result, gGain: good.gain,
        miss: miss.result, usedMiss, far: far.result, twice: twice.result, c7: E.tapCarry(mk(), 0.28 + 0.10).result, late: late.result, mT: m.T }; }""")
    ok(tapj["perfect"] == "perfect" and near(tapj["gain"], 0.08) and tapj["used1"] == [True, False, False], "Δ=+0.09 → PERFECT +0.08 (경계 포함)", tapj)
    ok(tapj["justOver"] == "good" and tapj["good"] == "good" and near(tapj["gGain"], 0.04), "Δ=+0.091 → GOOD · Δ=+0.18 → GOOD +0.04", tapj)
    ok(tapj["miss"] == "miss" and tapj["usedMiss"] == [False, False, False], "Δ=+0.181 → 무시(박자 소모 안 함)", tapj)
    ok(tapj["far"] == "miss" and tapj["twice"] == "miss", "박자 아닌 탭 무시 · 이미 친 박자 재탭 무시", tapj)
    ok(near(tapj["mT"], 1.058, 1e-3) and tapj["late"] == "miss", "T−0.02보다 늦은 박자 무효 (왼쪽 끝 구슬 T=1.058 → 1.04 무효)", tapj)

    # ================= 9) 한 판 흐름 (동전·정산·힘센 집게) =================
    flow = ev("""() => { const E = PpopgiEngine;
      const run = E.createRun({ mode:'basic', seed: 20270102 });
      const out = {};
      out.init = { coinsLeft: run.coinsLeft, score: run.score, alive: run.aliveCount, noises: run.noises };
      // 1) 로봇 완벽 Grab
      let att = E.beginGrab(run, 124);
      out.grab1 = { target: att.target.id, q: att.q, dx: att.dx, strong: att.strong, coinsLeft: run.coinsLeft };
      E.closeGrab(run);
      out.carry1 = { T: att.carry.T, TL: att.carry.TL, TT: att.carry.TT, k: att.carry.k, g0: att.carry.g0 };
      // 고정 스텝으로 비행 + 박자 3회
      let evt = null, taps = [0.28, 0.66, 1.04], ti = 0, guard = 0;
      let w1 = 0, w2 = 0, w3 = 0, w4 = 0, w5 = 0;
      while (!evt && w1++ < 500) {
        const nt = att.carry.t + E.CONST.FIXED_DT;
        while (ti < taps.length && taps[ti] <= nt + 1e-9) { E.tapRun(run, taps[ti]); ti++; }
        evt = E.stepRun(run, E.CONST.FIXED_DT);
      }
      out.evt1 = evt && evt.type;
      const o1 = E.finishAttempt(run, 'catch');
      out.after1 = { pts: o1.pts, score: run.score, caught: run.caught, alive: run.aliveCount, missStreak: run.missStreak, robotAlive: run.prizes.find(p => p.id==='robot').alive, phase: run.phase };
      run.phase = 'READY';
      // 2) 상품 사이 빈틈(딱지 r22 cx185 · 지우개 r24 cx238 → 207.5는 딱지 끝 207, 지우개 시작 214 → 210 헛)
      let att2 = E.beginGrab(run, 210);
      out.grab2 = { target: att2.target ? att2.target.id : null, empty: att2.empty, coinsLeft: run.coinsLeft };
      E.closeGrab(run); let evt2 = null, g2 = 0;
      while (!evt2 && g2++ < 600) evt2 = E.stepRun(run, E.CONST.FIXED_DT);
      out.evt2 = evt2 && evt2.type;
      const o2 = E.finishAttempt(run, 'whiff');
      out.after2 = { score: run.score, missStreak: run.missStreak, whiffCount: run.whiffCount, alive: run.aliveCount, phase: run.phase };
      run.phase = 'READY';
      // 3) 슬립 유도: 딱지 cx185 r22, dx = 21.9 (q 작음), 잡음 0.8592 (2번째 동전)
      let att3 = E.beginGrab(run, 185 + 22);
      run.phase = 'DESCEND';
      E.closeGrab(run); let evt3 = null, g3 = 0;
      while (!evt3 && g3++ < 600) evt3 = E.stepRun(run, E.CONST.FIXED_DT);
      out.evt3 = evt3 && evt3.type;
      const o3 = E.finishAttempt(run, 'slip');
      out.after3 = { score: run.score, missStreak: run.missStreak, slipCount: run.slipCount, alive: run.aliveCount, strongNext: E.strongNext(run), coinsLeft: run.coinsLeft };
      run.phase = 'READY';
      // 4) 한 번 더 헛집기(4번째 동전) → 3연속 실패
      let att4 = E.beginGrab(run, 210);
      out.grab4 = { empty: att4.empty, strong: att4.strong, coinsLeft: run.coinsLeft };
      E.closeGrab(run); let evt4 = null, g4 = 0;
      while (!evt4 && g4++ < 600) evt4 = E.stepRun(run, E.CONST.FIXED_DT);
      E.finishAttempt(run, 'whiff');
      out.after4 = { score: run.score, missStreak: run.missStreak, whiffCount: run.whiffCount, coinsLeft: run.coinsLeft, strongNext: E.strongNext(run) };
      run.phase = 'READY';
      // 5) 3연속 실패 후 힘센 집게 (5번째 동전) — |dx|=1.65 만 맞혀도 성공
      let att5 = E.beginGrab(run, 186.65);
      out.grab5 = { strong: att5.strong, target: att5.target ? att5.target.id : null, q: att5.q };
      E.closeGrab(run);
      out.grab5.k = att5.carry.k;
      let evt5 = null, g5 = 0;
      while (!evt5 && g5++ < 600) evt5 = E.stepRun(run, E.CONST.FIXED_DT);
      out.evt5 = evt5 && evt5.type;
      const o5 = E.finishAttempt(run, evt5 && evt5.type === 'arrived' ? 'catch' : 'slip');
      out.after5 = { score: run.score, caught: run.caught, coinsLeft: run.coinsLeft, phase: run.phase, missStreak: run.missStreak, alive: run.aliveCount, shouldContinue: E.shouldContinue(run), done: run.done };
      out.finish = E.finish(run);
      out.grab6 = E.beginGrab(run, 100);
      return out; }""")
    ok(flow["init"]["coinsLeft"] == 5 and flow["init"]["alive"] == 5 and flow["init"]["score"] == 0, "새 판: 동전 5 · 상품 5 · 점수 0", flow["init"])
    ok(flow["grab1"]["target"] == "robot" and flow["grab1"]["q"] == 1 and flow["grab1"]["dx"] == 0 and flow["grab1"]["strong"] is False and flow["grab1"]["coinsLeft"] == 4,
       "[집기] 순간 x 고정 · 동전 1개 소모 · 로봇 q=1.00", flow["grab1"])
    ok(near(flow["carry1"]["T"], 1.084) and near(flow["carry1"]["k"], 0.44 * 0.9096, 1e-9), "첫 동전 잡음 0.9096 적용 k=0.400224 · T=1.084", flow["carry1"])
    ok(flow["evt1"] == "arrived" and flow["after1"]["pts"] == 50 and flow["after1"]["score"] == 50 and flow["after1"]["caught"] == 1 and flow["after1"]["alive"] == 4 and flow["after1"]["missStreak"] == 0 and flow["after1"]["robotAlive"] is False,
       "성공 정산: +50점 · caught 1 · 상품 제거 · missStreak 0", flow["after1"])
    ok(flow["grab2"]["target"] is None and flow["grab2"]["empty"] is True and flow["grab2"]["coinsLeft"] == 3, "상품 사이 빈틈(x=210) → 헛집기 · 동전 소모", flow["grab2"])
    ok(flow["evt2"] == "arrived" and flow["after2"]["score"] == 50 and flow["after2"]["missStreak"] == 1 and flow["after2"]["whiffCount"] == 1 and flow["after2"]["alive"] == 4,
       "헛집기 정산: 점수 그대로 · 상품 유지 · missStreak 1", flow["after2"])
    ok(flow["evt3"] == "slip" and flow["after3"]["score"] == 50 and flow["after3"]["missStreak"] == 2 and flow["after3"]["slipCount"] == 1 and flow["after3"]["alive"] == 4,
       "q=0 경계(|dx|=r) → 미끄러짐 · 점수 그대로", flow["after3"])
    ok(flow["after3"]["strongNext"] is False and flow["after3"]["coinsLeft"] == 2, "실패 2연속 → 아직 힘센 집게 아님 · 남은 동전 2", flow["after3"])
    ok(flow["after4"]["missStreak"] == 3 and flow["after4"]["strongNext"] is True and flow["after4"]["coinsLeft"] == 1 and flow["after4"]["whiffCount"] == 2,
       "3연속 실패 → 다음(5번째) 시도 힘센 집게 · 남은 동전 1", flow["after4"])
    ok(flow["grab5"]["strong"] is True and flow["grab5"]["target"] == "ttakji" and flow["grab5"]["k"] == 0 and flow["evt5"] == "arrived",
       "힘센 집게: slip 0 · 충격 0 → |dx|=1.65만 맞혀도 성공", flow["grab5"])
    ok(flow["after5"]["score"] == 70 and flow["after5"]["caught"] == 2 and flow["after5"]["missStreak"] == 0 and flow["after5"]["coinsLeft"] == 0 and flow["after5"]["alive"] == 3,
       "힘센 집게 성공(+20) → 70점 · caught 2 · missStreak 0 · 동전 0", flow["after5"])
    ok(flow["after5"]["phase"] == "DONE" and flow["after5"]["shouldContinue"] is False and flow["after5"]["done"] is True,
       "동전 5개 소진 → DONE · shouldContinue false", flow["after5"])
    ok(flow["finish"]["score"] == 70 and flow["finish"]["caught"] == 2 and flow["finish"]["grade"]["name"] == "문방구 단골" and flow["finish"]["grade"]["label"] == "문방구 단골",
       "finish 결과: 70점 · 2개 → 문방구 단골", flow["finish"])

    # 힘센 집게는 헛집기여도 missStreak 0으로 초기화
    st = ev("""() => { const E = PpopgiEngine; const run = E.createRun({ mode:'basic', seed: 1 });
      for (let i = 0; i < 3; i++) { E.beginGrab(run, 195); E.closeGrab(run); E.finishAttempt(run, 'whiff'); run.phase = 'READY'; }
      const before = run.missStreak;
      const att = E.beginGrab(run, 210); // 빈틈 → 힘센 집게여도 헛집기
      const strong = att.strong; E.closeGrab(run); E.finishAttempt(run, 'whiff');
      return { before, strong, after: run.missStreak, whiffs: run.whiffCount }; }""")
    ok(st["before"] == 3 and st["strong"] is True and st["after"] == 0 and st["whiffs"] == 4, "힘센 집게가 헛집기여도 missStreak 0으로 초기화(1회용)", st)

    # 만점 150 · 5/5 (완전 정복)
    perfect_run = ev("""() => { const E = PpopgiEngine; const run = E.createRun({ mode:'daily', seed: 20270102 });
      let guard = 0;
      while (E.shouldContinue(run) && guard++ < 10) {
        const p = E.alivePrizes(run).sort((a,b) => a.cx - b.cx)[0];
        const att = E.beginGrab(run, p.cx);
        E.closeGrab(run);
        let evt = null, g = 0, taps = [0.28, 0.66, 1.04], ti = 0;
        while (!evt && g++ < 600) { const nt = att.carry.t + E.CONST.FIXED_DT; while (ti < taps.length && taps[ti] <= nt + 1e-9) { E.tapRun(run, taps[ti]); ti++; } evt = E.stepRun(run, E.CONST.FIXED_DT); }
        E.finishAttempt(run, evt && evt.type === 'arrived' ? 'catch' : 'slip');
        if (E.shouldContinue(run)) run.phase = 'READY';
      }
      return E.finish(run); }""")
    ok(perfect_run["score"] == 150 and perfect_run["caught"] == 5 and perfect_run["grade"]["name"] == "인형뽑기 신동" and perfect_run["coinsUsed"] == 5,
       "왼쪽부터 5개 모두 3박자 → 150점 · 5/5 · 인형뽑기 신동", perfect_run)
    ok(perfect_run["grade"]["id"] == "prodigy", "만점 등급 id prodigy", perfect_run["grade"])

    # ================= 10) 공유 URL · 문구 =================
    sh = ev("""() => { const S = PpopgiShare;
      const p1 = S.parseParams('?v=1&m=d&s=20270102&t=130&p=4&n=%EC%B0%AC%EB%93%9C');
      const bad = S.parseParams('?v=1&m=zzz&s=9999999999&t=999&p=9&n=%3Cscript%3E');
      const bad2 = S.parseParams('?v=2&m=b&s=5&t=100&p=3');
      return {
        good: p1, bad, bad2,
        url: S.buildChallengeUrl({ mode:'daily', seed: 20270102, score: 130, caught: 4, name: '찬드' }),
        urlNoName: S.buildChallengeUrl({ mode:'basic', seed: 731204915, score: 0, caught: 0, name: '' }),
        urlLong: S.buildChallengeUrl({ mode:'basic', seed: 10, score: 150, caught: 5, name: '아주아주긴이름입니다테스트' }),
        urlBadName: S.buildChallengeUrl({ mode:'basic', seed: 10, score: 50, caught: 1, name: '<b>x</b>' }),
        names: [S.sanitizeName('찬드'), S.sanitizeName(' <script> '), S.sanitizeName('abc def_12'), S.sanitizeName('1234567890'), S.sanitizeName(''), S.sanitizeName(null)],
        phrase: S.oneLinePhrase({ score: 140, caught: 4 }),
        shareText: S.buildShareText({ modeLabel: '오늘의 뽑기방', score: 140, caught: 4, bestPrizeName: '태엽 로봇', gradeLabel: '인형뽑기 고수', meme: '집게가 내 말을 듣는다', url: 'URL' }),
        victory: S.buildVictoryText({ fromName: '찬드', target: 130, score: 140, meme: '집게가 내 말을 듣는다', url: 'URL' }),
        cmp: [S.compareText({ fromName:'찬드', target:130, score:140 }), S.compareText({ fromName:'찬드', target:130, score:120 }), S.compareText({ fromName:'찬드', target:130, score:130 }), S.compareText({ fromName:'', target:10, score:0 })]
      }; }""")
    ok(sh["good"]["modeKey"] == "d" and sh["good"]["incoming"] and sh["good"]["incoming"]["from"] == "찬드" and sh["good"]["incoming"]["target"] == 130 and sh["good"]["incoming"]["caught"] == 4 and sh["good"]["incoming"]["seed"] == 20270102,
       "도전장 URL 파싱 : m=d · t=130 · p=4 · n=찬드 · 날짜 시드 20270102", sh["good"]["incoming"])
    ok(sh["bad"]["modeKey"] == "b" and sh["bad"]["mode"] == "basic" and sh["bad"]["target"] is None and sh["bad"]["caught"] is None and sh["bad"]["name"] == "" and sh["bad"]["incoming"] is None,
       "변조 URL(t=999, p=9, n=<script>, m=zzz) → 전부 무시·기본값(한 판)", {k: sh["bad"][k] for k in ("modeKey", "target", "caught", "name", "incoming")})
    ok(sh["bad2"]["incoming"] is None and sh["bad2"]["modeKey"] == "b", "v≠1 → 파라미터 무시하고 한 판으로 진행", sh["bad2"])
    ok(sh["url"] == "https://play.hancum.com/games/ppopgi/?v=1&m=d&s=20270102&t=130&p=4&n=%EC%B0%AC%EB%93%9C", "도전장 URL 형식 · n이 맨 뒤(퍼센트 인코딩)", sh["url"])
    ok(sh["urlNoName"] == "https://play.hancum.com/games/ppopgi/?v=1&m=b&s=731204915&t=0&p=0", "이름 없으면 n 파라미터 생략", sh["urlNoName"])
    nm = ev("() => [PpopgiShare.buildChallengeUrl({ mode:'basic', seed: 10, score: 150, caught: 5, name: '아주아주긴이름입니다테스트' }), PpopgiShare.buildChallengeUrl({ mode:'basic', seed: 10, score: 50, caught: 1, name: '<b>x</b>' })]")
    ok(nm[0].endswith("n=" + "%EC%95%84%EC%A3%BC%EC%95%84%EC%A3%BC%EA%B8%B4%EC%9D%B4%EB%A6%84%EC%9E%85") and "&n=" not in nm[1], "이름 8자 제한 · 금지 문자 이름은 통째로 버림", nm)
    ok(sh["names"] == ["찬드", "", "abc def_", "12345678", "", ""], "sanitizeName: 허용 문자·8자·금지 문자 제거", sh["names"])
    ok(sh["phrase"] == "뽑기 140점 · 4/5개", "한 줄 요약 '뽑기 140점 · 4/5개'", sh["phrase"])
    ok(sh["shareText"] == '🕹️ 문방구 뽑기방 · 오늘의 뽑기방\n뽑기 140점 · 4/5개 · 최고 상품 태엽 로봇 · 「인형뽑기 고수」\n"집게가 내 말을 듣는다"\n👉 URL',
       "공유 문구 템플릿 그대로", sh["shareText"])
    ok(sh["victory"] == '🕹️ 문방구 뽑기방 · 도전 성공!\n찬드 님의 130점을 140점으로 넘었다\n"집게가 내 말을 듣는다"\n👉 URL', "도전 승리 문구 템플릿", sh["victory"])
    ok(sh["cmp"] == ["찬드 130점 vs 나 140점 — 이겼다! 🎉", "찬드 130점 vs 나 120점 — 졌다… 다시!", "찬드 130점 vs 나 130점 — 비겼다!", "친구 10점 vs 나 0점 — 졌다… 다시!"], "도전장 비교 배너 문구 3종", sh["cmp"])

    card = ev("""() => { const S = PpopgiShare;
      const cv = document.createElement('canvas');
      S.drawCard(cv, { score: 140, caught: 4, bestPrizeName: '태엽 로봇', bestPrizePts: 50, slipCount: 1, whiffCount: 0, gradeLabel: '인형뽑기 고수', meme: '집게가 내 말을 듣는다', dateStr: '2027.01.02', name: '' });
      const u1 = cv.toDataURL('image/png');
      const cv2 = document.createElement('canvas');
      S.drawCard(cv2, { score: 140, caught: 4, bestPrizeName: '태엽 로봇', bestPrizePts: 50, slipCount: 1, whiffCount: 0, gradeLabel: '인형뽑기 고수', meme: '집게가 내 말을 듣는다', dateStr: '2027.01.02', name: '찬드' });
      return { w: cv.width, h: cv.height, prefix: u1.slice(0, 22), len: u1.length, diffName: cv.toDataURL('image/png') !== cv2.toDataURL('image/png') }; }""")
    ok(card["w"] == 1080 and card["h"] == 1350 and card["prefix"] == "data:image/png;base64," and card["len"] > 30000, "결과 카드 PNG 1080×1350 렌더", {k: card[k] for k in ("w", "h", "prefix", "len")})
    ok(card["diffName"] is True, "이름 입력 시에만 카드에 이름이 그려진다", "")

    # ================= 11) 저장소 (실제 localStorage) =================
    sto = ev("""() => { const St = PpopgiStorage;
      localStorage.clear(); sessionStorage.clear();
      const out = { persistent: St.isPersistent(), prefix: St.PREFIX };
      out.def = St.getSettings();
      St.setSettings({ nickname: '찬드', sound: false });
      out.s1 = St.getSettings();
      out.s2 = St.getSettings();
      out.best1 = St.saveBest('b', { score: 90, caught: 3, bestPrizeId: 'eraser', bestPrizePts: 30, at: 1000 });
      out.best2 = St.saveBest('b', { score: 90, caught: 3, bestPrizeId: 'plush', bestPrizePts: 40, at: 2000 });
      out.best3 = St.saveBest('b', { score: 90, caught: 2, bestPrizePts: 50, at: 3000 });
      out.best4 = St.saveBest('b', { score: 80, caught: 5, bestPrizePts: 50, at: 4000 });
      out.gb = St.getBest('b');
      out.dBest = St.saveBest('d', { score: 50, caught: 1, bestPrizeId: 'robot', bestPrizePts: 50, at: Date.now() });
      out.dGet = St.getBest('d');
      out.dOtherDay = St.saveBest('d', { score: 10, caught: 0, at: 1, date: '2000-01-01' });
      out.rankKeys = St.MODE_KEYS;
      St.addRank('b', { score: 50, caught: 2, bestPrizePts: 30, at: 1, name: 'a' });
      St.addRank('b', { score: 120, caught: 4, bestPrizePts: 50, at: 2, name: 'b' });
      St.addRank('b', { score: 50, caught: 3, bestPrizePts: 20, at: 3, name: 'c' });
      St.addRank('b', { score: 10, caught: 1, bestPrizePts: 10, at: 4, name: 'd' });
      St.addRank('b', { score: 70, caught: 1, bestPrizePts: 50, at: 5, name: 'e' });
      St.addRank('b', { score: 30, caught: 1, bestPrizePts: 30, at: 6, name: 'f' });
      out.rank = St.getRank('b');
      const t = St.kstDateStr();
      const y = (() => { const d = new Date(); return St.kstDateStr(d.getTime() - 86400000); })();
      out.stat0 = St.getStats();
      out.stat1 = St.recordPlay(t, y);
      out.stat2 = St.recordPlay(t, y);
      St.setIncoming({ from: '찬드', target: 130, caught: 4, mode: 'd', seed: 20270102 });
      out.inc = St.getIncoming();
      St.clearIncoming();
      out.inc2 = St.getIncoming();
      out.keys = Object.keys(localStorage).sort();
      return out; }""")
    ok(sto["persistent"] is True and sto["prefix"] == "hancum.ppopgi.v1.", "localStorage 사용 가능 · 접두사 hancum.ppopgi.v1.", sto["prefix"])
    ok(sto["def"] == {"sound": True, "haptic": True, "nickname": "", "tutorialSeen": False}, "기본 설정값", sto["def"])
    ok(sto["s1"]["nickname"] == "찬드" and sto["s1"]["sound"] is False and sto["s2"]["nickname"] == "찬드", "설정 저장·유지", sto["s2"])
    ok(sto["best1"]["isNew"] and sto["best1"]["first"] and sto["best2"]["isNew"] and not sto["best3"]["isNew"] and not sto["best4"]["isNew"], "최고 기록: 같은 점수면 뽑은 개수·최고 상품 점수로 비교(동점이면 먼저 달성 유지)", [sto["best2"], sto["best3"]])
    ok(sto["gb"]["score"] == 90 and sto["gb"]["bestPrizeId"] == "plush", "best.b 저장값 유지", sto["gb"])
    ok(sto["dBest"]["isNew"] and sto["dGet"] and sto["dGet"]["score"] == 50 and not sto["dOtherDay"]["isNew"], "best.d 오늘 날짜만 인정 · 다른 날짜 기록 거부", sto["dOtherDay"])
    ok(sto["rankKeys"] == ["b", "d"] and len(sto["rank"]) == 5 and [x["score"] for x in sto["rank"]] == [120, 70, 50, 50, 30] and sto["rank"][2]["caught"] == 3,
       "로컬 Top 5: 점수·개수·최고상품 순 정렬 · 최대 5개", sto["rank"])
    ok(sto["stat0"]["plays"] == 0 and sto["stat1"]["streak"] == 1 and sto["stat2"]["plays"] == 2 and sto["stat2"]["streak"] == 1, "stats: plays 증가 · 같은 날 streak 유지", [sto["stat1"], sto["stat2"]])
    ok(sto["inc"] and sto["inc"]["from"] == "찬드" and sto["inc"]["target"] == 130 and sto["inc"]["mode"] == "d" and sto["inc2"] is None, "sessionStorage incoming 저장 · 1회용 삭제", sto["inc"])
    ok("hancum.ppopgi.v1.best.b" in sto["keys"] and "hancum.ppopgi.v1.rank.b" in sto["keys"] and "hancum.ppopgi.v1.settings" in sto["keys"] and "hancum.ppopgi.v1.stats" in sto["keys"], "저장소 키 이름 규약", sto["keys"])

    # ================= 12) 저장소 차단(시크릿) 모드 대체 =================
    ev("""() => { try { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); }, configurable: true }); } catch (e) {} }""")
    # 새 컨텍스트에서 초기화 스크립트로 차단
    ctx2 = b.new_context(viewport={"width": 390, "height": 844})
    ctx2.route("https://api.hancum.com/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=""))
    ctx2.add_init_script("""
      (function () {
        var boom = { get: function () { throw new Error('blocked'); } };
        try { Object.defineProperty(window, 'localStorage', boom); } catch (e) {}
        try { Object.defineProperty(window, 'sessionStorage', boom); } catch (e) {}
      })();
    """)
    pg2 = ctx2.new_page()
    errs2 = []
    pg2.on("pageerror", lambda e: errs2.append(str(e)))
    pg2.goto("http://127.0.0.1:%d/games/ppopgi/" % PORT)
    pg2.wait_for_timeout(400)
    sec = pg2.evaluate("""() => { const St = PpopgiStorage, H = window.__ppopgi;
      St.setSettings({ nickname: '시크릿', sound: true });
      const b = St.saveBest('b', { score: 30, caught: 1, bestPrizeId: 'eraser', bestPrizePts: 30, at: 1 });
      St.addRank('b', { score: 30, caught: 1, bestPrizePts: 30, at: 1, name: '시크릿' });
      return { ok: St.isPersistent(), sess: St.sessionPersistent(), set: St.getSettings().nickname, best: b.isNew && St.getBest('b').score === 30, rank: St.getRank('b').length, state: H.info().state, err: null }; }""")
    ok(sec["ok"] is False and sec["sess"] is False and sec["set"] == "시크릿" and sec["best"] and sec["rank"] == 1 and sec["state"] == "HOME" and not errs2,
       "localStorage·sessionStorage 차단(시크릿) → 메모리 대체로 부팅·저장·랭킹 정상", {"sec": sec, "err": errs2[:2]})
    # 시크릿 컨텍스트에서 플레이·카드까지
    secplay = pg2.evaluate("""() => { const H = window.__ppopgi; H.startMode('basic'); H.fastForward(3.0);
      const s1 = H.info().state; H.setClaw(124); H.grab(); H.fastForward(2.2); const s2 = H.info().state; return { s1, s2 }; }""")
    ok(secplay["s1"] == "READY" and secplay["s2"] in ("DESCEND", "CLOSE", "CARRY", "DROP", "RESOLVE"), "시크릿 모드에서도 플레이 화면 진입·READY→집기 진행", secplay)
    ctx2.close()

    # ================= 13) 오디오 (소리 OFF → 컨텍스트 미생성) =================
    aud = ev("""() => { const A = PpopgiAudio; return { fn: Object.keys(A).filter(k => typeof A[k] === 'function') }; }""")
    for nm in ("coin", "motor", "clack", "grab", "whiff", "beatPerfect", "beatGood", "beatMiss", "slip", "drop", "success", "strong", "result", "ui"):
        ok(nm in aud["fn"], "효과음 %s 존재" % nm, aud["fn"])

    # ================= 14) DOM id 65개 =================
    ids = ["app","screenHome","screenPlay","screenResult","gameCanvas","btnMuteHome","btnMutePlay","btnMuteResult","streakBadge","incomingBanner","incomingText","btnIncomingGo","modeBasic","modeDaily","dailyDate","bestBasic","bestDaily","btnHomeChallenge","homeRankList","nickInput","hud","hudScore","hudCoins","hudPips","hudLeft","hudGrip","hudGripBar","hudGripText","hudPity","hudStatus","hudTarget","btnGrab","btnLeft","btnRight","playHint","countdownOverlay","countdownText","suspendedOverlay","ariaLive","resBadge","resMode","resCompare","resGrade","resScore","resSummary","resStats","resMeme","btnShare","btnSaveCard","btnRetry","btnMakeChallenge","shareCaption","btnResultHome","resRankHead","resRankList","resFootNote","challengeModal","challengeTitle","challengeDesc","challengeLink","btnCopyChallenge","btnCloseModal","toast","ad-home-bottom","ad-result-bottom"]
    miss = ev("(ids) => ids.filter(id => !document.getElementById(id))", ids)
    ok(len(ids) == 65 and miss == [], "기획서 DOM id 65개 모두 존재", miss)

    b.close()

httpd.shutdown()
fails = [r for r in results if not r["ok"]]
print("\n===== 단위 테스트 %d/%d PASS · FAIL %d =====" % (len(results) - len(fails), len(results), len(fails)))
for f in fails:
    print("  FAIL:", f["name"], "—", f["detail"])
sys.exit(1 if fails else 0)
