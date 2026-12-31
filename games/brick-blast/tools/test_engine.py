#!/usr/bin/env python3
"""벽돌깨기 물리·규칙 엔진 단위 테스트 (Playwright Chromium 위에서 js/engine.js 실행)

사용: python3 games/brick-blast/tools/test_engine.py
"""
import os, sys
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
JS = os.path.join(os.path.dirname(HERE), "js")
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

results = []


def ok(cond, name, detail=""):
    results.append({"ok": bool(cond), "name": name, "detail": "" if cond else str(detail)})
    print(("  [PASS] " if cond else "  [FAIL] ") + name + ((" — " + str(detail)) if (not cond and detail != "") else ""))


HELPERS = """
window.TEST = {
  mkBrick: function (x, y, hp, extra) {
    var b = { x: x, baseX: x, y: y, w: 39, h: 20, hp: hp, maxHp: hp, alive: true, boss: false, capsule: false, mult: 0,
      move: null, moveAmp: 0, moveFreq: 0, phase: 0, col: 0, row: 0, hitFlash: 0, fireCD: 0 };
    if (extra) for (var k in extra) b[k] = extra[k];
    return b;
  },
  mkBall: function (x, y, vx, vy, speed, attached) {
    var sp = speed || Math.sqrt(vx * vx + vy * vy);
    return { x: x, y: y, vx: vx, vy: vy, r: 5.5, speed: sp, attached: !!attached };
  },
  sig: function (st) {
    return st.bricks.map(function (b) { return [Math.round(b.x), Math.round(b.y), b.hp, b.boss ? 1 : 0, b.mult || 0, b.capsule ? 1 : 0, b.move || ''].join(','); }).join('|');
  },
  run: function (st, sec, dt) {
    var d = dt || 0.05, n = Math.round(sec / d), evs = [];
    for (var i = 0; i < n; i++) {
      if (st.status !== 'play' && st.status !== 'aim') break;
      evs = window.BBEngine.stepWorld(st, d);
    }
    return evs;
  }
};
"""


def js(code, arg=None):
    return pg.evaluate(code) if arg is None else pg.evaluate(code, arg)


with sync_playwright() as p:
    b = p.chromium.launch(env=ENV)
    pg = b.new_page()
    pg.goto("about:blank")
    pg.add_script_tag(path=os.path.join(JS, "engine.js"))
    pg.add_script_tag(content=HELPERS)
    ev = pg.evaluate

    # ---------- 1) 로드 ----------
    loaded = ev("() => ({ e: !!window.BBEngine, keys: Object.keys(window.BBEngine || {}).length })")
    ok(loaded["e"] and loaded["keys"] >= 30, "engine.js 로드 (window.BBEngine, %d개 내보내기)" % loaded["keys"], loaded)

    # ---------- 2) 상수 ----------
    c = ev("""() => { const B = BBEngine; return { W: B.W, H: B.H, mb: B.MAX_BALLS, mc: B.MAX_COMBO, cw: B.COMBO_WINDOW,
      ma: Math.round(B.MAX_BOUNCE_ANGLE * 180 / Math.PI), mv: B.MIN_VRATIO, r: B.BALL_R, py: B.PADDLE_Y, sy: B.SHIELD_Y,
      fire: B.FIRE_TIME, wide: B.WIDE_TIME, shield: B.SHIELD_TIME, wm: B.WIDE_MULT, br: B.BOMB_RADIUS, bd: B.BOMB_DAMAGE,
      ck: B.CAPSULE_KEYS, cwSum: B.CAPSULE_KEYS.reduce((s, k) => s + B.CAPSULES[k].weight, 0), cols: B.COLS }; }""")
    ok(c["W"] == 360 and c["H"] == 600 and c["r"] == 5.5, "논리 무대 360×600 · 공 반지름 5.5", c)
    ok(c["mb"] == 120 and c["mc"] == 12 and c["cw"] == 2.2, "최대 공 120 cap · 최대 콤보 ×12 · 콤보 창 2.2초", c)
    ok(c["ma"] == 65 and abs(c["mv"] - 0.24) < 1e-9, "패들 최대 반사각 65° · 입사각 클램프 최소 |vy| 비율 0.24", c)
    ok(c["py"] == 542 and c["sy"] == 586, "패들 y 542(바닥 58px 위 — 손가락 비가림) · 하단 방패 y 586", c)
    ok(c["fire"] == 9 and c["wide"] == 12 and c["shield"] == 12 and c["wm"] == 1.5, "파워업 지속: 파이어볼 9초 · 넓은 패들 12초(×1.5) · 방패 12초", c)
    ok(c["br"] == 88 and c["bd"] == 3, "폭탄 반경 88 · 피해 3", c)
    ok(c["ck"] == ["plus3", "times3", "fire", "wide", "shield", "bomb"] and c["cwSum"] == 100, "캡슐 6종( +3 · ×3 · 🔥 · ↔ · 🛡 · 💣 ) 가중치 합 100", c["ck"])
    ok(c["cols"] == 8, "벽 8열", c["cols"])

    # ---------- 3) 모드 ----------
    m = ev("""() => { const M = BBEngine.MODES; const o = {}; for (const k in M) o[k] = { name: M[k].name, stages: M[k].stages, speed: M[k].speed, paddleW: M[k].paddleW, lives: M[k].lives, layout: M[k].layout, dropRate: M[k].dropRate }; return o; }""")
    ok(set(m.keys()) == {"easy", "normal", "hard", "endless"}, "모드 4종: easy·normal·hard·endless", list(m.keys()))
    ok(m["easy"]["stages"] == 5 and m["normal"]["stages"] == 5 and m["hard"]["stages"] == 5 and m["endless"]["stages"] == 0, "쉬움/보통/하드 = 5스테이지 · 무한 = 스테이지 0(무한)", m)
    ok(m["easy"]["speed"] < m["normal"]["speed"] < m["hard"]["speed"], "공 속도: 쉬움 < 보통 < 하드 (%d/%d/%d)" % (m["easy"]["speed"], m["normal"]["speed"], m["hard"]["speed"]))
    ok(m["easy"]["paddleW"] > m["normal"]["paddleW"] > m["hard"]["paddleW"], "패들 폭: 쉬움 > 보통 > 하드 (%d/%d/%d)" % (m["easy"]["paddleW"], m["normal"]["paddleW"], m["hard"]["paddleW"]))
    ok(m["easy"]["lives"] == 3 and m["normal"]["lives"] == 3 and m["hard"]["lives"] == 3 and m["endless"]["lives"] == 3, "목숨 3 공통", m)
    ok(m["normal"]["dropRate"] > m["easy"]["dropRate"], "보통은 캡슐 드롭률이 더 높음 (%.2f > %.2f)" % (m["normal"]["dropRate"], m["easy"]["dropRate"]))
    ok(m["easy"]["layout"] == "classic" and m["normal"]["layout"] == "tunnel" and m["hard"]["layout"] == "hard" and m["endless"]["layout"] == "endless", "레이아웃: 클래식/터널/하드/무한", m)

    # ---------- 4) 레이아웃 문자열 검증 ----------
    lay = ev("""() => { const L = BBEngine.LAYOUTS; const bad = []; const counts = {};
      for (const mode in L) { counts[mode] = L[mode].map(rows => { let n = 0; rows.forEach((r, ri) => { if (r.length !== 8) bad.push(mode + ':' + ri + ':' + r.length); for (const ch of r) if ('XDTGC'.indexOf(ch) >= 0) n++; }); return n; }); }
      return { bad, counts, remove: BBEngine.HARD_MOVE_ROWS }; }""")
    ok(lay["bad"] == [], "모든 벽 배치 줄이 정확히 8칸", lay["bad"])
    ok(all(12 <= n <= 60 for mode in ("classic", "tunnel", "hard") for n in lay["counts"][mode]), "배치별 벽돌 12~60개", lay["counts"])
    ok(len(lay["remove"]) == 5 and all(len(r) >= 1 and all(isinstance(i, int) and 0 <= i <= 4 for i in r) for r in lay["remove"]), "하드 움직이는 벽 행 인덱스 5단계 존재", lay["remove"])

    # ---------- 5) createGame 기본 상태 ----------
    g0 = ev("""() => { const st = BBEngine.createGame('easy', { seed: 't1' }); return { st: { status: st.status, lives: st.lives, score: st.score, stage: st.stage, nb: st.bricks.length, tb: st.totalBricks, balls: st.balls.length,
        bx: st.balls[0].x, by: st.balls[0].y, att: st.balls[0].attached, sp: st.balls[0].speed, vy: st.balls[0].vy, px: st.paddle.x, pw: st.paddle.w } }; }""")["st"]
    ok(g0["status"] == "aim" and g0["lives"] == 3 and g0["score"] == 0 and g0["stage"] == 1, "createGame: aim · 목숨 3 · 점수 0 · 스테이지 1", g0)
    ok(g0["balls"] == 1 and g0["att"] is True and g0["bx"] == 180 and g0["by"] == 542 - 5.5, "시작: 공 1개가 패들 위(y=536.5)에 붙어 있음", g0)
    ok(g0["sp"] == 235 and g0["vy"] == -235 and g0["px"] == 180 and g0["pw"] == 78, "쉬움: 공 속도 235 · 패들 중앙 · 폭 78", g0)
    ok(g0["nb"] == g0["tb"] and g0["nb"] >= 20, "쉬움 1스테이지 벽돌 %d개" % g0["nb"], g0["nb"])

    # ---------- 6) 결정론적 시드 ----------
    det = ev("""() => { const B = BBEngine, T = TEST;
      const a = B.createGame('endless', { seed: 'abc' }), b2 = B.createGame('endless', { seed: 'abc' }), c3 = B.createGame('endless', { seed: 'xyz' });
      const sa = T.sig(a), sb = T.sig(b2), sc = T.sig(c3);
      return { same: sa === sb, diff: sa !== sc, a: sa.slice(0, 60) }; }""")
    ok(det["same"], "같은 시드 → 완전히 같은 벽 배치 (무한 생성형)", det["a"])
    ok(det["diff"], "다른 시드 → 다른 벽 배치")

    # ---------- 7) 모드별·스테이지별 배치 (범위 · 속성) ----------
    stg = ev("""() => { const B = BBEngine, T = TEST; const out = {};
      for (const mode of ['easy', 'normal', 'hard']) {
        const st = B.createGame(mode, { seed: 'lay-' + mode });
        out[mode] = [];
        const sigs = new Set();
        for (let k = 1; k <= 5; k++) {
          st.stage = k; B.buildStage(st);
          let bad = 0, hp2 = 0, hp3 = 0, mov = 0, cap = 0, mult = 0, minX = 999, maxR = 0, maxB = 0, movInner = true;
          for (const br of st.bricks) {
            if (br.x < B.WALL || br.x + br.w > B.W - B.WALL || br.y < B.TOP + 40 || br.y + br.h > 420) bad++;
            if (br.maxHp >= 2) hp2++; if (br.maxHp >= 3) hp3++;
            if (br.capsule) cap++; if (br.mult === 2) mult++;
            if (br.move === 'h') { mov++; if (br.baseX < B.WALL + 40 || br.baseX + br.w > B.W - B.WALL - 40) movInner = false; }
            minX = Math.min(minX, br.x); maxR = Math.max(maxR, br.x + br.w + br.moveAmp); maxB = Math.max(maxB, br.baseX + br.w);
          }
          sigs.add(T.sig(st));
          out[mode].push({ k, n: st.bricks.length, bad, hp2, hp3, mov, cap, mult, movInner, minX: Math.round(minX), maxR: Math.round(maxR), maxB: Math.round(maxB) });
        }
        out[mode + '_distinct'] = sigs.size;
      }
      return out; }""")
    for mode in ("easy", "normal", "hard"):
        rows = stg[mode]
        ok(all(r["bad"] == 0 for r in rows), "%s 5스테이지: 모든 벽돌이 무대 안 (x %d..%d, y<420)" % (mode, 10, 350), [r["bad"] for r in rows])
        ok(all(r["n"] >= 12 for r in rows), "%s 스테이지별 벽돌 수 %s" % (mode, [r["n"] for r in rows]))
        ok(stg[mode + "_distinct"] == 5, "%s 5스테이지 배치가 모두 다름 (%d/5)" % (mode, stg[mode + "_distinct"]))
    ok(all(r["hp2"] == 0 and r["hp3"] == 0 and r["mov"] == 0 for r in stg["easy"]), "쉬움 = 전부 hp1 · 움직이는 벽 없음 (클래식)", [(r["hp2"], r["mov"]) for r in stg["easy"]])
    ok(all(r["cap"] >= 2 and r["mult"] >= 2 for r in stg["normal"]), "보통 = 터널 + 캡슐 벽(%s) + 배수 벽×2(%s)" % ([r["cap"] for r in stg["normal"]], [r["mult"] for r in stg["normal"]]))
    ok(all(r["mult"] > 0 for r in stg["normal"]), "보통: 모든 스테이지에 배수 벽(G, 점수 ×2) 존재")
    ok(all(r["hp2"] > 0 and r["hp3"] > 0 for r in stg["hard"]), "하드 = 다중 HP(hp2 %s · hp3 %s)" % ([r["hp2"] for r in stg["hard"]], [r["hp3"] for r in stg["hard"]]))
    ok(all(r["mov"] > 0 and r["movInner"] for r in stg["hard"]), "하드 = 움직이는 벽 존재(%s) · 좌우 여유 공간 안에서 이동" % [r["mov"] for r in stg["hard"]])
    ok(all(r["maxR"] <= 360 - 8 for r in stg["hard"]), "하드 움직이는 벽이 최대 이동해도 벽 밖으로 안 나감 (최대 %d ≤ 352)" % max(r["maxR"] for r in stg["hard"]))

    # ---------- 8) 무한 챌린지: 보스 벽 ----------
    en = ev("""() => { const B = BBEngine, T = TEST; const st = B.createGame('endless', { seed: 'e1' });
      const boss1 = st.bricks.filter(b => b.boss); const reg1 = st.bricks.filter(b => !b.boss).length;
      const b1 = boss1[0];
      st.stage = 3; B.buildStage(st); const boss3 = st.bricks.filter(b => b.boss)[0];
      st.stage = 5; B.buildStage(st); const boss5 = st.bricks.filter(b => b.boss)[0];
      st.stage = 2; B.buildStage(st); const reg2 = st.bricks.filter(b => !b.boss).length;
      return { n: boss1.length, hp: b1.hp, cx: b1.x + b1.w / 2, bw: b1.w, bh: b1.h, by: b1.y, reg1, hp3: boss3.hp, hp5: boss5.hp, reg2 }; }""")
    ok(en["n"] == 1 and en["hp"] == 8 and en["cx"] == 180, "무한 1스테이지: 보스 벽 1개(가운데 · hp 8)", en)
    ok(en["bw"] == 150 and en["bh"] == 30 and en["by"] + en["bh"] <= 100, "보스 벽 150×30 · 일반 벽 위쪽에 배치", en)
    ok(en["reg1"] >= 15, "무한 1스테이지 일반 벽 %d개" % en["reg1"], en["reg1"])
    ok(en["hp3"] == 16 and en["hp5"] == 24, "무한 보스 hp: 3스테이지 16 · 5스테이지 24 (스테이지마다 +4)", en)

    # ---------- 9) 발사 · 패들 이동 ----------
    lc = ev("""() => { const B = BBEngine; const st = B.createGame('easy', { seed: 'l1' });
      B.movePaddle(st, -999); const lxA = st.paddle.x, bxA = st.balls[0].x;
      B.movePaddle(st, 180);
      const a = B.launch(st), st1 = st.status, att = st.balls[0].attached, vx = st.balls[0].vx, vy = st.balls[0].vy, shots = st.shots;
      const b = B.launch(st);
      B.movePaddle(st, -999); const lx = st.paddle.x;
      B.movePaddle(st, 9999); const rx = st.paddle.x;
      B.movePaddle(st, 123.4); const mx = st.paddle.x;
      return { a, st1, att, vx, vy, shots, b, lx, rx, mx, hw: st.paddle.w / 2, lxA, bxA }; }""")
    ok(lc["a"] is True and lc["st1"] == "play" and lc["att"] is False and lc["vx"] == 0 and lc["vy"] == -235 and lc["shots"] == 1, "launch: 위로(−vy) 발사 · status play · 발사 1회", lc)
    ok(lc["b"] is False, "이미 발사된 뒤 launch → false")
    ok(lc["lxA"] == 8 + lc["hw"] and lc["bxA"] == lc["lxA"], "패들 왼쪽 벽 클램프(x=8+half=47) · 붙어 있는 공도 함께 이동", {"lx": lc["lxA"], "bx": lc["bxA"]})
    ok(lc["lx"] == 8 + lc["hw"] and lc["rx"] == 360 - 8 - lc["hw"] and lc["mx"] == 123.4, "패들 클램프: 왼쪽 47 · 오른쪽 313 · 자유 이동", lc)

    # ---------- 10) 속도·별점·공유 ----------
    misc = ev("""() => { const B = BBEngine, T = TEST;
      const sp = {}; ['easy','normal','hard','endless'].forEach(m => { const st = B.createGame(m, { seed: 's' }); sp[m] = [1, 5, 12].map(k => { st.stage = k; return B.speedFor(st); }); });
      const stars = { win: B.starsFor('easy', { status: 'win', stagesCleared: 5 }), f0: B.starsFor('easy', { status: 'over', stagesCleared: 0 }), f1: B.starsFor('hard', { status: 'over', stagesCleared: 1 }), f3: B.starsFor('hard', { status: 'over', stagesCleared: 3 }),
        e1: B.starsFor('endless', { status: 'over', stagesCleared: 1 }), e2: B.starsFor('endless', { status: 'over', stagesCleared: 2 }), e5: B.starsFor('endless', { status: 'over', stagesCleared: 5 }) };
      const t1 = B.buildShareText({ mode: 'easy', modeName: '쉬움', status: 'win', stage: 5, stagesCleared: 5, score: 12340, maxCombo: 12, broken: 120, maxBalls: 24, stars: 3 });
      const t2 = B.buildShareText({ mode: 'endless', modeName: '무한 챌린지', status: 'over', stage: 4, stagesCleared: 3, score: 4321, maxCombo: 7, broken: 60, maxBalls: 9, stars: 2 });
      return { sp, stars, t1, t2 }; }""")
    ok(misc["sp"]["easy"] == [235, 283, 367] or (misc["sp"]["easy"][0] == 235 and misc["sp"]["easy"][1] == 283), "쉬움 속도: 1스테이지 235 · 5스테이지 283", misc["sp"]["easy"])
    ok(misc["sp"]["normal"][0] == 265 and misc["sp"]["hard"][0] == 300, "보통 265 · 하드 300 시작", misc["sp"])
    ok(misc["sp"]["endless"][0] == 265 and misc["sp"]["endless"][1] == 305 and misc["sp"]["endless"][2] == 355, "무한 속도: 스테이지 +10 (최대 +90 → 355 상한)", misc["sp"]["endless"])
    ok(misc["stars"]["win"] == 3 and misc["stars"]["f0"] == 0 and misc["stars"]["f1"] == 1 and misc["stars"]["f3"] == 2, "별점(유한): 올클리어 ★★★ · 0클리어 ☆ · 1클리어 ★ · 3클리어 ★★", misc["stars"])
    ok(misc["stars"]["e1"] == 1 and misc["stars"]["e2"] == 2 and misc["stars"]["e5"] == 3, "별점(무한): 1클리어 ★ · 2클리어 ★★ · 5클리어 ★★★", misc["stars"])
    ok("벽돌깨기 [쉬움]" in misc["t1"] and "5스테이지 ALL CLEAR! 🏆" in misc["t1"] and "12,340" in misc["t1"] and "최대 콤보 ×12" in misc["t1"] and "★★★" in misc["t1"] and "play.hancum.com/games/brick-blast/" in misc["t1"], "공유 문구(쉬움 올클리어): 점수 콤마 · 콤보 · 별점 · 링크", misc["t1"])
    ok("무한 챌린지" in misc["t2"] and "3스테이지 클리어" in misc["t2"] and "★★☆" in misc["t2"], "공유 문구(무한): 스테이지 클리어 수 · ★★☆", misc["t2"])

    # ---------- 11) 벽돌 충돌 · 반사 · 점수 ----------
    hit = ev("""() => { const B = BBEngine, T = TEST; const st = B.createGame('easy', { seed: 'h1' });
      st.bricks = [T.mkBrick(150, 200, 1), T.mkBrick(20, 300, 99)];
      st.balls = [T.mkBall(120, 210, 235, 0)];
      st.status = 'play';
      const evs = B.stepWorld(st, 0.2);
      const b = st.balls[0], br = st.bricks[0];
      const out = { alive: br.alive, hp: br.hp, score: st.score, combo: st.combo, broken: st.broken, ctm: st.comboTimer, vx: b.vx, vy: b.vy, speed: b.speed,
        n: Math.sqrt(b.vx * b.vx + b.vy * b.vy), ev: evs.map(e => e.type) };
      // 두 번째 벽돌을 콤보 창 안에 부숨 → ×2
      st.bricks.push(T.mkBrick(100, 200, 1));
      st.balls = [T.mkBall(140, 210, -235, 0)];
      B.stepWorld(st, 0.1);
      out.score2 = st.score; out.combo2 = st.combo; out.broken2 = st.broken;
      // 2.3초 지나면 콤보 리셋
      st.balls = [T.mkBall(180, 400, 0, -235)];
      T.run(st, 2.3);
      out.comboAfter = st.combo; out.ctmAfter = st.comboTimer; out.status = st.status;
      return out; }""")
    ok(hit["alive"] is False and hit["hp"] <= 0 and hit["broken"] == 1, "공이 벽돌 왼쪽에서 충돌 → hp1 벽돌 파괴", hit)
    ok(hit["combo"] == 1 and hit["score"] == 10 and abs(hit["ctm"] - 2.2) < 0.01, "첫 벽돌: 콤보 ×1 · 점수 10 · 콤보 타이머 2.2초", hit)
    ok(hit["vx"] < 0 and abs(hit["n"] - 235) < 0.01 and abs(hit["vy"]) >= 235 * 0.24 - 0.01, "벽돌 반사: vx 반전 · 속도 235 유지 · 입사각 클램프", {"vx": hit["vx"], "vy": hit["vy"], "n": hit["n"]})
    ok(hit["combo2"] == 2 and hit["score2"] == 30 and hit["broken2"] == 2, "2.2초 안 두 번째 벽돌 → 콤보 ×2 · +20 (누적 30)", {"combo": hit["combo2"], "score": hit["score2"]})
    ok(hit["comboAfter"] == 0 and hit["ctmAfter"] == 0, "2.2초 동안 못 부수면 콤보 → ×1(0) 리셋", {"combo": hit["comboAfter"]})

    # ---------- 12) 다중 HP · 배수 벽 · 보스 점수 ----------
    hp = ev("""() => { const B = BBEngine, T = TEST; const st = B.createGame('easy', { seed: 'h2' });
      st.bricks = [T.mkBrick(150, 200, 2), T.mkBrick(20, 300, 99)];
      st.balls = [T.mkBall(120, 210, 235, 0)]; st.status = 'play';
      B.stepWorld(st, 0.2);
      const out = { hp1: st.bricks[0].hp, alive1: st.bricks[0].alive, score1: st.score, combo1: st.combo };
      st.balls = [T.mkBall(120, 210, 235, 0)];
      B.stepWorld(st, 0.2);
      out.alive2 = st.bricks[0].alive; out.score2 = st.score; out.combo2 = st.combo;
      // 배수 벽 ×2
      st.combo = 0; st.comboTimer = 0; st.score = 0;
      st.bricks = [T.mkBrick(150, 200, 1, { mult: 2 }), T.mkBrick(20, 300, 99)];
      st.balls = [T.mkBall(120, 210, 235, 0)];
      B.stepWorld(st, 0.2);
      out.multScore = st.score;
      // 보스 벽
      st.combo = 0; st.comboTimer = 0; st.score = 0; st.stage = 2;
      st.bricks = [T.mkBrick(100, 44, 3, { boss: true, w: 150, h: 30 }), T.mkBrick(20, 300, 99)];
      st.balls = [T.mkBall(70, 54, 235, 0)];
      B.stepWorld(st, 0.4);
      out.bossAlive = st.bricks[0].alive; out.bossHp = st.bricks[0].hp; out.bossScoreHit = st.score;
      // 보스 마무리: 콤보 0 상태에서 300*stage(2) = 600
      st.score = 0; st.combo = 0; st.comboTimer = 0;
      B.hurtBrick(st, st.bricks[0], 99, null);
      out.bossKillScore = st.score; out.bossKillCombo = st.combo; out.shake = st.shake;
      return out; }""")
    ok(hp["hp1"] == 1 and hp["alive1"] is True and hp["score1"] == 5 and hp["combo1"] == 0, "hp2 벽돌 첫 타격 → hp 1 · 점수 +5 · 콤보 없음", hp)
    ok(hp["alive2"] is False and hp["combo2"] == 1 and hp["score2"] == 5 + 20, "hp2 벽돌 둘째 타격 파괴 → 콤보 ×1 · +20 (hp2 ×10)", hp)
    ok(hp["multScore"] == 20, "배수 벽(×2) 파괴 → 10×2 = 20점", hp["multScore"])
    ok(hp["bossAlive"] is True and hp["bossHp"] == 2 and hp["bossScoreHit"] == 15, "보스 벽 타격 → hp −1 · +15점", hp)
    ok(hp["bossKillScore"] == 600 and hp["bossKillCombo"] == 1 and hp["shake"] >= 8, "보스 벽 파괴 → 300×스테이지(2)=600 · 화면 흔들림", hp)

    # ---------- 13) 콤보 상한 ×12 ----------
    cmb = ev("""() => { const B = BBEngine, T = TEST; const st = B.createGame('easy', { seed: 'c1' });
      st.bricks = [T.mkBrick(20, 300, 99)]; st.status = 'play';
      const gains = [];
      for (let i = 0; i < 15; i++) { const br = T.mkBrick(100, 150, 1); st.bricks.push(br); B.hurtBrick(st, br, 1, null); gains.push(st.score); }
      const diffs = gains.map((v, i) => v - (i ? gains[i - 1] : 0));
      return { combo: st.combo, max: st.maxCombo, diffs, broken: st.broken }; }""")
    ok(cmb["combo"] == 12 and cmb["max"] == 12, "벽돌 15개 연속 파괴 → 콤보 ×12 상한 유지", cmb)
    ok(cmb["diffs"][:3] == [10, 20, 30] and cmb["diffs"][11] == 120 and cmb["diffs"][12] == 120 and cmb["diffs"][14] == 120, "콤보 배수 점수 10·20·30…120 상한 (%s)" % cmb["diffs"], cmb["diffs"])

    # ---------- 14) 서브스텝: 고속 뚫림 방지 ----------
    sub = ev("""() => { const B = BBEngine, T = TEST; const st = B.createGame('easy', { seed: 'sub' });
      st.bricks = [T.mkBrick(150, 200, 1), T.mkBrick(20, 300, 99)];
      st.balls = [T.mkBall(100, 210, 1500, 0, 1500)]; st.status = 'play';
      B.stepWorld(st, 0.05);   // 한 호출에 75px 이동 — 그냥이면 벽돌(39px)을 뚫는다
      const fastH = { broken: st.broken, alive: st.bricks[0].alive, vx: st.balls[0].vx };
      // 수직 고속: 패들 뚫림 방지
      st.bricks = [T.mkBrick(20, 300, 99)];
      st.balls = [T.mkBall(180, B.PADDLE_Y - 40, 0, 2000, 2000)];
      st.status = 'play';
      B.stepWorld(st, 0.05);   // 100px 이동
      const b2 = st.balls[0];
      return { fastH, vy: b2 ? b2.vy : null, alive: !!b2, y: b2 ? Math.round(b2.y) : null }; }""")
    ok(sub["fastH"]["broken"] == 1 and sub["fastH"]["alive"] is False and sub["fastH"]["vx"] < 0, "1500px/s 공(0.05초에 75px): 39px 벽돌을 뚫지 않고 충돌", sub["fastH"])
    ok(sub["alive"] and sub["vy"] < 0, "2000px/s 낙하 공: 패들을 뚫지 않고 반사 (vy %s)" % sub["vy"], sub["vy"])

    # ---------- 15) 입사각 클램프 · 패들 반사각 ----------
    ang = ev("""() => { const B = BBEngine, T = TEST;
      const c1 = B.clampAngle({ vx: 235, vy: 0, speed: 235 });
      const c2 = B.clampAngle({ vx: -235, vy: -0.001, speed: 235 });
      const c3 = B.clampAngle({ vx: 0, vy: 5, speed: 235 });   // 비정상 크기 → 속도 복원
      const norm = o => Math.sqrt(o.vx * o.vx + o.vy * o.vy);
      function bounce(offsetRatio) {
        const st = B.createGame('easy', { seed: 'a' });
        st.bricks = [T.mkBrick(20, 300, 99)]; st.status = 'play';
        const px = st.paddle.x, hw = st.paddle.w / 2;
        st.balls = [T.mkBall(px + offsetRatio * hw, B.PADDLE_Y - 20, 0, 235)];
        B.stepWorld(st, 0.12);
        const b = st.balls[0];
        return { vx: b.vx, vy: b.vy, r: Math.abs(b.vy) / b.speed, vr: b.vx / b.speed, n: norm(b) };
      }
      return { c1, c2, norm1: norm(c1), norm2: norm(c2), norm3: norm(c3),
        center: bounce(0), mid: bounce(0.5), edge: bounce(1), leftEdge: bounce(-1) }; }""")
    ok(abs(ang["c1"]["vy"] - 235 * 0.24) < 0.01 and abs(ang["norm1"] - 235) < 0.01 and ang["c1"]["vx"] > 0, "수평 공(vy=0) → |vy|=0.24×speed 로 밀어냄 · 속도 유지", ang["c1"])
    ok(ang["c2"]["vy"] < 0 and ang["c2"]["vx"] < 0 and abs(ang["norm2"] - 235) < 0.01, "위쪽으로 가던 수평 공 → 위쪽 0.24 유지 · vx 부호 유지", ang["c2"])
    ok(abs(ang["norm3"] - 235) < 0.01, "속도가 어긋난 공 → speed 로 정규화", ang["norm3"])
    ok(abs(ang["center"]["vx"]) < 1e-6 and abs(ang["center"]["vy"] + 235) < 0.01, "패들 한가운데 맞으면 똑바로 위로 (vx≈0 · vy=−235)", ang["center"])
    ok(abs(ang["mid"]["r"] - 0.843) < 0.01 and ang["mid"]["vx"] > 0, "패들 중간(+0.5) → 반사각 32.5° · |vy|/speed 0.843", ang["mid"])
    ok(abs(abs(ang["edge"]["vr"]) - 0.9063) < 0.01 and abs(ang["edge"]["r"] - 0.4226) < 0.01, "패들 끝(+1.0) → 최대 65° · vy 비율 0.423 (수평 안 됨)", ang["edge"])
    ok(ang["leftEdge"]["vx"] < 0 and abs(ang["leftEdge"]["r"] - 0.4226) < 0.01, "패들 왼쪽 끝(−1.0) → 왼쪽 65°", ang["leftEdge"])

    # ---------- 16) 벽 반사 ----------
    wl = ev("""() => { const B = BBEngine, T = TEST; const st = B.createGame('easy', { seed: 'w' });
      st.bricks = [T.mkBrick(20, 300, 99)]; st.status = 'play';
      st.balls = [T.mkBall(B.WALL + 5.5 + 1, 300, -235, 0)]; B.stepWorld(st, 0.05);
      const l = { x: st.balls[0].x, vx: st.balls[0].vx };
      st.balls = [T.mkBall(B.W - B.WALL - 5.5 - 1, 300, 235, 0)]; B.stepWorld(st, 0.05);
      const r = { x: st.balls[0].x, vx: st.balls[0].vx };
      st.balls = [T.mkBall(180, B.TOP + 5.5 + 1, 0, -235)]; B.stepWorld(st, 0.05);
      const t = { y: st.balls[0].y, vy: st.balls[0].vy };
      return { l, r, t }; }""")
    ok(wl["l"]["vx"] > 0 and wl["l"]["x"] >= 8 + 5.5 - 0.01, "왼쪽 벽 반사: vx 반전 · x ≥ 13.5", wl["l"])
    ok(wl["r"]["vx"] < 0 and wl["r"]["x"] <= 352 - 5.5 + 0.01, "오른쪽 벽 반사: vx 반전", wl["r"])
    ok(wl["t"]["vy"] > 0 and wl["t"]["y"] >= 8 + 5.5 - 0.01, "천장 반사: vy 아래로", wl["t"])

    # ---------- 17) 캡슐 6종 효과 ----------
    cap = ev("""() => { const B = BBEngine, T = TEST; const out = {};
      function base(seed) {
        const st = B.createGame('easy', { seed: seed });
        st.bricks = [T.mkBrick(20, 300, 9999)];   // 절대 안 부서지는 벽
        B.launch(st);
        st.balls = [T.mkBall(180, 120, 0, -235)];  // 위아래로만 왕복하는 공
        return st;
      }
      function drop(st, kind, x, y) {
        B.spawnCapsule(st, kind, x != null ? x : st.paddle.x, y != null ? y : B.PADDLE_Y - 50);
        for (let i = 0; i < 600 && st.capsules.length > 0 && st.status === 'play'; i++) B.stepWorld(st, 0.01);
      }

      // +3
      let st = base('c1'); drop(st, 'plus3'); out.plus3 = st.balls.length;
      // ×3
      st = base('c2'); st.balls.push(T.mkBall(180, 120, 0, -235)); drop(st, 'times3'); out.times3 = st.balls.length;
      // ×3 cap 120 (60공 → 120)
      st = base('c3'); st.balls = []; for (let i = 0; i < 60; i++) st.balls.push(T.mkBall(150, 120, 40, -235, 235));
      B.tripleBalls(st); out.tripleCap = st.balls.length;
      // addBalls cap
      st = base('c3b'); st.balls = []; for (let i = 0; i < 118; i++) st.balls.push(T.mkBall(150, 120, 40, -235, 235));
      out.addCap = B.addBalls(st, 3, 150, 200);
      out.addLen = st.balls.length;
      // fire
      st = base('c4'); drop(st, 'fire'); out.fire = st.fireTimer;
      // wide
      st = base('c5'); const baseW = st.paddle.baseW; drop(st, 'wide'); out.wide = st.paddle.w; out.wideT = st.wideTimer; out.baseW = baseW;
      T.run(st, 12.3, 0.05); out.wideAfter = st.paddle.w; out.wideTAfter = st.wideTimer;
      // shield
      st = base('c6'); drop(st, 'shield'); out.shield = st.shieldTimer;
      st.balls = [T.mkBall(40, B.SHIELD_Y - 20, 0, 235, 235)];
      T.run(st, 0.2, 0.02); out.shieldBalls = st.balls.length; out.shieldVy = st.balls.length ? Math.sign(st.balls[0].vy) : 0;
      // shield 만료 뒤엔 떨어짐 → 목숨 −1
      st.shieldTimer = 0; st.balls = [T.mkBall(40, B.SHIELD_Y - 20, 0, 235, 235)];
      T.run(st, 0.2, 0.02); out.afterLives = st.lives; out.afterStatus = st.status; out.afterBalls = st.balls.length; out.afterAtt = st.balls[0].attached;
      // bomb
      st = base('c7'); st.combo = 0; st.comboTimer = 0; st.score = 0;
      st.bricks = [T.mkBrick(160, 200, 1), T.mkBrick(170, 228, 3), T.mkBrick(10, 30, 1), T.mkBrick(20, 300, 9999)];
      drop(st, 'bomb', 180, 210);   // origin = (180, 210) 부근
      out.bombAlive = st.bricks.slice(0, 3).map(b => b.alive); out.bombScore = st.score; out.bombShake = st.shake; out.bombBroken = st.broken;
      return out; }""")
    ok(cap["plus3"] == 4, "+3 캡슐 획득 → 공 1→4개", cap["plus3"])
    ok(cap["times3"] == 6, "×3 캡슐 획득 → 공 2→6개", cap["times3"])
    ok(cap["tripleCap"] == 120, "×3 반복 → 최대 120공 성능 cap", cap["tripleCap"])
    ok(cap["addCap"] == 2 and cap["addLen"] == 120, "+3 캡슐도 120공 cap 에서 멈춤 (2개만 추가)", {"added": cap["addCap"], "len": cap["addLen"]})
    ok(cap["fire"] == 9, "🔥 파이어볼 캡슐 → fireTimer 9초", cap["fire"])
    ok(cap["wide"] == 117 and cap["baseW"] == 78 and cap["wideT"] == 12, "↔ 넓은 패들 → 폭 78→117 (×1.5) · 12초", {"w": cap["wide"], "t": cap["wideT"]})
    ok(cap["wideAfter"] == 78 and cap["wideTAfter"] == 0, "12초 뒤 패들 폭 원래대로 78", cap)
    ok(cap["shield"] == 12 and cap["shieldBalls"] == 1 and cap["shieldVy"] == -1, "🛡 하단 방패 → 12초 · 바닥 직전 공 튕겨 올림(vy<0)", cap)
    ok(cap["afterLives"] == 2 and cap["afterStatus"] == "aim" and cap["afterBalls"] == 1 and cap["afterAtt"] is True, "방패 없이 공 놓치면 목숨 −1 · 새 공 부착 · aim", {"lives": cap["afterLives"], "st": cap["afterStatus"]})
    ok(cap["bombAlive"] == [False, False, True] and cap["bombScore"] > 0 and cap["bombShake"] > 0, "💣 폭탄: 반경 88 안 벽돌 2개( hp1·hp3 ) 파괴 · 먼 벽돌 유지 · 흔들림", cap)

    # ---------- 18) 파이어볼 관통 ----------
    fire = ev("""() => { const B = BBEngine, T = TEST; const st = B.createGame('easy', { seed: 'f1' });
      st.bricks = [T.mkBrick(150, 200, 1), T.mkBrick(194, 200, 1), T.mkBrick(20, 300, 9999)];
      st.balls = [T.mkBall(120, 210, 235, 0)]; st.status = 'play'; st.fireTimer = 5;
      T.run(st, 0.35, 0.05);
      const out = { alive: [st.bricks[0].alive, st.bricks[1].alive], vx: st.balls[0].vx, x: Math.round(st.balls[0].x), broken: st.broken };
      // hp3 벽돌은 한 번 통과에 피해 2 → hp 1 로 살아남음
      st.bricks = [T.mkBrick(150, 200, 3), T.mkBrick(20, 300, 9999)];
      st.balls = [T.mkBall(120, 210, 235, 0)];
      T.run(st, 0.35, 0.05);
      out.hp3 = st.bricks[0].hp; out.alive3 = st.bricks[0].alive;
      // 파이어볼이 끝나면 다시 반사
      st.fireTimer = 0;
      st.bricks = [T.mkBrick(150, 200, 1), T.mkBrick(20, 300, 9999)];
      st.balls = [T.mkBall(120, 210, 235, 0)];
      T.run(st, 0.35, 0.05);
      out.normalVx = st.balls[0].vx;
      return out; }""")
    ok(fire["alive"] == [False, False] and fire["vx"] == 235 and fire["broken"] >= 2, "🔥 파이어볼: 벽돌 2개를 관통 파괴 · vx 유지(반사 없음)", fire)
    ok(fire["hp3"] == 1 and fire["alive3"] is True, "🔥 파이어볼 vs hp3: 한 번 통과에 피해 2 → hp 1 (과도한 연타 없음)", {"hp": fire["hp3"]})
    ok(fire["normalVx"] < 0, "파이어볼이 끝나면 평소처럼 반사 (vx<0)")

    # ---------- 19) 공 잃기 · 게임 오버 ----------
    life = ev("""() => { const B = BBEngine, T = TEST; const st = B.createGame('easy', { seed: 'lf' });
      st.bricks = [T.mkBrick(20, 300, 9999)];
      const log = [];
      for (let k = 0; k < 3; k++) {
        B.launch(st);
        st.balls = [T.mkBall(40, B.H - 20, 0, 235, 235)];   // 패들 반대편에서 바닥으로
        const evs = B.stepWorld(st, 0.2);
        log.push({ lives: st.lives, status: st.status, balls: st.balls.length, att: st.balls[0] ? st.balls[0].attached : null, types: evs.map(e => e.type) });
      }
      const last = B.stepWorld(st, 0.05);
      return { log, status: st.status, lives: st.lives, lastTypes: last.map(e => e.type) }; }""")
    ok(life["log"][0]["lives"] == 2 and life["log"][0]["status"] == "aim" and life["log"][0]["att"] is True and "lifeLost" in life["log"][0]["types"], "공 놓침: 목숨 3→2 · 새 공 부착 · aim · lifeLost 이벤트", life["log"][0])
    ok(life["log"][1]["lives"] == 1 and life["log"][2]["lives"] == 0 and life["log"][2]["status"] == "over" and "gameover" in life["log"][2]["types"], "3번 놓치면 목숨 0 · status over · gameover 이벤트", life["log"][2])
    ok(life["status"] == "over" and life["lastTypes"] == [], "게임 오버 뒤 stepWorld 는 아무 일도 안 함", life)

    # ---------- 20) 스테이지 클리어 · 다음 스테이지 · 올 클리어 ----------
    clr = ev("""() => { const B = BBEngine, T = TEST; const st = B.createGame('easy', { seed: 'clr' });
      st.bricks = [T.mkBrick(150, 200, 1)]; st.status = 'aim'; B.launch(st);
      st.balls = [T.mkBall(120, 210, 235, 0)];
      const evs = B.stepWorld(st, 0.2);
      const out = { status: st.status, sc: st.stagesCleared, ev: evs.map(e => e.type), score: st.score };
      out.adv = B.advanceStage(st); out.adv2 = B.advanceStage(st);
      out.stage = st.stage; out.nb = st.bricks.length; out.status2 = st.status; out.att = st.balls[0].attached; out.score2 = st.score; out.lives = st.lives;
      // 마지막(5) 스테이지에서는 win
      st.stage = 5; B.buildStage(st); st.bricks = [T.mkBrick(150, 200, 1)];
      st.status = 'play'; st.balls = [T.mkBall(120, 210, 235, 0)];
      const evs5 = B.stepWorld(st, 0.2);
      out.winStatus = st.status; out.winEv = evs5.map(e => e.type); out.advWin = B.advanceStage(st);
      return out; }""")
    ok(clr["status"] == "clear" and clr["sc"] == 1 and "clear" in clr["ev"], "벽돌 다 부수면 status clear · stagesCleared 1 · clear 이벤트", clr)
    ok(clr["adv"] is True and clr["adv2"] is False and clr["stage"] == 2 and clr["nb"] > 12, "advanceStage → 2스테이지 · 새 벽 · 한 번만 동작", clr)
    ok(clr["status2"] == "aim" and clr["att"] is True and clr["score2"] == clr["score"] and clr["lives"] == 3, "새 스테이지: aim · 공 부착 · 점수·목숨 유지", clr)
    ok(clr["winStatus"] == "win" and "win" in clr["winEv"] and clr["advWin"] is False, "쉬움 5스테이지(마지막) 클리어 → status win · win 이벤트", {"st": clr["winStatus"], "ev": clr["winEv"]})

    # ---------- 21) 무한: 보스 부숴도 스테이지 클리어 · 다음 보스 hp 증가 ----------
    endl = ev("""() => { const B = BBEngine, T = TEST; const st = B.createGame('endless', { seed: 'en1' });
      for (const br of st.bricks) B.hurtBrick(st, br, 9999, null);
      const out = { status: st.status, sc: st.stagesCleared, ev: st.events.map(e => e.type) };
      out.adv = B.advanceStage(st); out.stage = st.stage;
      const boss = st.bricks.filter(b => b.boss)[0]; out.bossHp = boss ? boss.hp : null; out.nb = st.bricks.length;
      return out; }""")
    ok(endl["status"] == "clear" and endl["sc"] == 1, "무한: 보스 포함 벽을 다 부수면 clear", endl)
    ok(endl["adv"] is True and endl["stage"] == 2 and endl["bossHp"] == 12 and endl["nb"] > 10, "무한 2스테이지: 새 보스 hp 12 · 일반 벽 재생성", endl)

    # ---------- 22) 움직이는 벽 ----------
    mb = ev("""() => { const B = BBEngine, T = TEST; const st = B.createGame('hard', { seed: 'mv1' });
      B.launch(st);
      const mov = st.bricks.filter(b => b.move === 'h');
      const before = mov.map(b => b.x);
      for (let i = 0; i < 8; i++) B.stepWorld(st, 0.06);
      const after = mov.map(b => b.x);
      const moved = mov.some((b, i) => Math.abs(after[i] - before[i]) > 0.5);
      const inBounds = mov.every(b => b.x >= B.WALL && b.x + b.w <= B.W - B.WALL);
      const byRow = {};
      mov.forEach(b => { const d = Math.round((b.x - b.baseX) * 100) / 100; if (byRow[b.row] === undefined) byRow[b.row] = [d, d]; else { byRow[b.row][0] = Math.min(byRow[b.row][0], d); byRow[b.row][1] = Math.max(byRow[b.row][1], d); } });
      const rowSame = {}; for (const r in byRow) rowSame[r] = (byRow[r][1] - byRow[r][0]) < 0.02;
      return { n: mov.length, moved, inBounds, rowSame, t: st.time }; }""")
    ok(mb["n"] > 0 and mb["moved"], "하드: 움직이는 벽이 시간에 따라 좌우로 이동 (%d개)" % mb["n"], mb)
    ok(mb["inBounds"], "움직이는 벽이 항상 무대 안에 있음")
    ok(all(mb["rowSame"].values()), "같은 행의 움직이는 벽은 한 덩어리로 같이 이동", mb["rowSame"])

    # ---------- 23) 조준 가이드 ----------
    aim = ev("""() => { const B = BBEngine; const st = B.createGame('easy', { seed: 'aim' });
      const p = B.aimPath(st);
      const inField = p.every(q => q.x >= B.WALL + 5.5 - 0.01 && q.x <= B.W - B.WALL - 5.5 + 0.01 && q.y >= B.TOP + 5.5 - 0.01);
      const start = p[0];
      const last = p[p.length - 1];
      B.launch(st);
      const after = B.aimPath(st);
      return { n: p.length, inField, start, last, after: after.length }; }""")
    ok(aim["n"] >= 2 and aim["inField"], "조준 가이드 경로 %d점 · 모두 무대 안" % aim["n"], aim)
    ok(abs(aim["start"]["x"] - 180) < 0.01 and abs(aim["start"]["y"] - (542 - 5.5)) < 0.01 and aim["last"]["y"] < 542, "가이드 시작 = 붙어 있는 공 · 끝점은 위쪽(벽돌/천장 반사)")
    ok(aim["after"] == 0, "발사 후에는 조준 가이드 없음 (공이 패들에 붙어 있을 때만)")

    b.close()

n_pass = sum(1 for r in results if r["ok"])
n_fail = len(results) - n_pass
print("\n== 벽돌깨기 엔진 단위 테스트: %d PASS / %d FAIL (총 %d) ==" % (n_pass, n_fail, len(results)))
for r in results:
    if not r["ok"]:
        print("  FAIL:", r["name"], "—", r["detail"])
sys.exit(0 if n_fail == 0 else 1)
