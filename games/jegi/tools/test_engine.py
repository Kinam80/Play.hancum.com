#!/usr/bin/env python3
"""골목 제기왕 규칙 엔진·저장·공유 단위 테스트 (Playwright Chromium 위에서 js 실행)

사용: python3 games/jegi/tools/test_engine.py
"""
import os, sys, math
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
JS = os.path.join(os.path.dirname(HERE), "js")
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

results = []


def ok(cond, name, detail=""):
    results.append({"ok": bool(cond), "name": name, "detail": "" if cond else str(detail)})
    print(("  [PASS] " if cond else "  [FAIL] ") + name + ((" — " + str(detail)) if (not cond and detail != "") else ""))


with sync_playwright() as p:
    b = p.chromium.launch(env=ENV)
    pg = b.new_page()
    pg.goto("about:blank")
    for f in ("storage.js", "game.js", "share.js"):
        pg.add_script_tag(path=os.path.join(JS, f))
    ev = pg.evaluate

    # ================= 1) 로드 =================
    loaded = ev("() => ({ e: !!window.JegiEngine, st: !!window.JegiStorage, sh: !!window.JegiShare, keys: Object.keys(window.JegiEngine||{}).length })")
    ok(loaded["e"] and loaded["st"] and loaded["sh"], "storage.js · game.js · share.js 로드", loaded)
    ok(loaded["keys"] >= 60, "JegiEngine 내보내기 %d개 (≥60)" % loaded["keys"], loaded)

    # ================= 2) 상수 =================
    c = ev("""() => { const J = JegiEngine; return {
      W: J.W, H: J.H, FOOT_X: J.FOOT_X, KICK_LINE_Y: J.KICK_LINE_Y, GROUND_Y: J.GROUND_Y, R: J.SHUTTLE_R, MISS_Y: J.MISS_Y,
      kx0: J.KICK_X_MIN, kx1: J.KICK_X_MAX, px0: J.PERFECT_X_MIN, px1: J.PERFECT_X_MAX, ky0: J.KICK_Y_MIN, ky1: J.KICK_Y_MAX,
      wl: J.WALL_X_MIN, wr: J.WALL_X_MAX, g: J.GRAVITY_BASE, vy: J.KICK_VY_BASE,
      stun: J.STUN_SEC, resp: J.RESPAWN_SEC, wmax: J.WIND_MAX, wevery: J.WIND_EVERY, wclamp: J.WIND_FIRST5_CLAMP,
      base: J.BASE_SEC, prac: J.PRACTICE_KICKS, bonus: J.ZERO_MISS_BONUS, kb: J.KICK_BASE, pb: J.PERFECT_BONUS }; }""")
    ok(c["W"] == 390 and c["H"] == 844, "논리 해상도 390×844", c)
    ok(c["FOOT_X"] == 195 and c["KICK_LINE_Y"] == 750 and c["GROUND_Y"] == 806 and c["R"] == 18, "발·신발선·지면·제기 반경 (195/750/806/18)", c)
    ok(c["MISS_Y"] == 788, "놓침 판정선 GROUND_Y − R = 788", c)
    ok(c["kx0"] == 141 and c["kx1"] == 249 and c["px0"] == 177 and c["px1"] == 213, "Kick Zone 141~249 · PERFECT 177~213", c)
    ok(c["ky0"] == 560 and c["ky1"] == 800, "Kick Zone Y 560~800", c)
    ok(c["wl"] == 36 and c["wr"] == 354, "벽 여백 18px → 중심 36~354", c)
    ok(c["g"] == 1250 and c["vy"] == 810, "GRAVITY_BASE 1250 · KICK_VY_BASE 810", c)
    ok(c["stun"] == 0.30 and c["resp"] == 0.70, "헛발 스턴 0.30초 · 리스폰 0.70초", c)
    ok(c["wmax"] == 55 and c["wevery"] == 8 and c["wclamp"] == 15, "바람 ±55 · 8킥마다 · 첫 5킥 ±15", c)
    ok(c["base"] == 60 and c["prac"] == 3 and c["bonus"] == 100, "기본 60초 · 연습 3킥 · 무실점 +100", c)
    ok(c["kb"] == 10 and c["pb"] == 5, "기본 10점 · PERFECT +5", c)

    # ================= 3) 모드 =================
    modes = ev("""() => { const M = JegiEngine.MODES; const o = {};
      for (const k of ['basic','challenge','daily']) o[k] = { urlKey: M[k].urlKey, label: M[k].label, dur: M[k].durationSec, maxMiss: M[k].maxMiss, bonus: M[k].zeroMissBonus };
      return { o, um: JegiEngine.URL_MODE, mu: JegiEngine.MODE_URL }; }""")
    ok(modes["o"]["basic"]["dur"] == 60 and modes["o"]["basic"]["maxMiss"] == 3 and modes["o"]["basic"]["bonus"] == 100, "basic 모드: 60초·3놓침·+100", modes)
    ok(modes["o"]["challenge"]["dur"] is None and modes["o"]["challenge"]["maxMiss"] == 1 and modes["o"]["challenge"]["bonus"] == 0, "challenge(헐랭이): 무제한·1놓침·보너스 0", modes)
    ok(modes["o"]["daily"]["dur"] == 60 and modes["o"]["daily"]["maxMiss"] == 3 and modes["o"]["daily"]["bonus"] == 100, "daily(오늘의 제기): 60초·3놓침·+100", modes)
    ok(modes["o"]["basic"]["urlKey"] == "b" and modes["o"]["challenge"]["urlKey"] == "c" and modes["o"]["daily"]["urlKey"] == "d", "URL 모드 키 b/c/d", modes)
    ok(modes["um"]["b"] == "basic" and modes["um"]["c"] == "challenge" and modes["um"]["d"] == "daily", "URL 키 역매핑", modes)

    # ================= 4) 점수식 =================
    sm = ev("() => [0,4,5,9,10,14,15,19,20,24,40,60,79,80,120,200].map(c => +JegiEngine.speedMul(c).toFixed(4))")
    ok(sm == [1, 1, 1.05, 1.05, 1.1, 1.1, 1.15, 1.15, 1.2, 1.2, 1.4, 1.6, 1.75, 1.8, 1.8, 1.8], "speedMul 표 (5마다 +5% · 80+ 상한 1.8)", sm)
    ok(ev("() => JegiEngine.speedMul(-3)") == 1, "speedMul 음수 콤보 안전", "")
    cm = ev("() => [0,1,4,5,9,10,14,15,19,20,99].map(c => JegiEngine.comboMult(c))")
    ok(cm == [1, 1, 1, 1.25, 1.25, 1.5, 1.5, 1.75, 1.75, 2, 2], "comboMult 1 / 1.25 / 1.5 / 1.75 / 2.0 (c≥20)", cm)
    ks = ev("""() => [
      JegiEngine.kickScore(1, false), JegiEngine.kickScore(1, true),
      JegiEngine.kickScore(5, false), JegiEngine.kickScore(5, true),
      JegiEngine.kickScore(10, true), JegiEngine.kickScore(15, true),
      JegiEngine.kickScore(20, true), JegiEngine.kickScore(20, false), JegiEngine.kickScore(80, true)
    ]""")
    ok(ks == [10, 15, 13, 19, 23, 26, 30, 20, 30], "kickScore: round((10+PERFECT5)×mult) · 최대 30", ks)
    ok(max(ks) == 30, "한 킥 최대 30점", ks)
    at = ev("() => [0,5,10,15,20,30,40,50,60,70,80].map(c => +JegiEngine.airtime(c).toFixed(3))")
    ok(at == [1.296, 1.234, 1.178, 1.127, 1.08, 0.997, 0.926, 0.864, 0.81, 0.762, 0.72], "체공시간 표 = 1.296/speedMul", at)
    ap = ev("() => JegiEngine.apexHeight()")
    ok(abs(ap - 262.44) < 0.01, "정점 높이 262.44px (콤보 무관)", ap)

    # ================= 5) 등급 경계 =================
    gr = ev("() => [0,199,200,449,450,799,800,1199,1200,1999,2000,99999].map(s => JegiEngine.grade(s).id)")
    ok(gr == ["left_me", "left_me", "onlooker", "onlooker", "alley_kid", "alley_kid", "master", "master", "heollaengi", "heollaengi", "king", "king"], "등급 컷 6단계 (199/200 · 449/450 · 799/800 · 1199/1200 · 1999/2000)", gr)
    labels = ev("() => JegiEngine.GRADES.map(g => g.label)")
    ok(labels == ["제기가 나를 떠났다", "문방구 구경꾼", "골목 제기 소년", "제기 명인", "헐랭이", "골목 제기왕"], "등급 이름 6종", labels)

    # ================= 6) classifyTap 경계 =================
    cl = ev("""() => {
      const J = JegiEngine; const mk = (x, y, vy, active=true) => ({ x, y, vy, active });
      return {
        c560: J.classifyTap(mk(195, 560, 1)), c559: J.classifyTap(mk(195, 559.99, 1)),
        c800: J.classifyTap(mk(195, 800, 1)), c801: J.classifyTap(mk(195, 800.01, 1)),
        x141: J.classifyTap(mk(141, 700, 1)), x140: J.classifyTap(mk(140.99, 700, 1)),
        x177: J.classifyTap(mk(177, 700, 1)), x176: J.classifyTap(mk(176.99, 700, 1)),
        x213: J.classifyTap(mk(213, 700, 1)), x214: J.classifyTap(mk(213.01, 700, 1)),
        x249: J.classifyTap(mk(249, 700, 1)), x250: J.classifyTap(mk(249.01, 700, 1)),
        vy0: J.classifyTap(mk(195, 700, 0)), vyn: J.classifyTap(mk(195, 700, -5)),
        off: J.classifyTap(mk(195, 700, 1, false)), none: J.classifyTap(null)
      }; }""")
    ok(cl["c560"] == "perfect" and cl["c559"] == "whiff", "Y 경계 560 (560 안 · 559.99 밖)", cl)
    ok(cl["c800"] == "perfect" and cl["c801"] == "whiff", "Y 경계 800 (800 안 · 800.01 밖)", cl)
    ok(cl["x141"] == "normal" and cl["x140"] == "whiff", "X 경계 141 (141 안 · 140.99 밖)", cl)
    ok(cl["x177"] == "perfect" and cl["x176"] == "normal", "PERFECT 경계 177 (177 PERFECT · 176.99 노멀)", cl)
    ok(cl["x213"] == "perfect" and cl["x214"] == "normal", "PERFECT 경계 213 (213 PERFECT · 213.01 노멀)", cl)
    ok(cl["x249"] == "normal" and cl["x250"] == "whiff", "X 경계 249 (249 안 · 249.01 밖)", cl)
    ok(cl["vy0"] == "whiff" and cl["vyn"] == "whiff", "하강 중(vy>0)만 킥 — vy≤0 은 헛발", cl)
    ok(cl["off"] == "whiff" and cl["none"] == "whiff", "비활성/없음 → 헛발", cl)

    # ================= 7) 날짜·시드 (KST) =================
    dt = ev("""() => ({
      seed: JegiEngine.kstSeed(new Date('2026-12-30T13:15:00Z')),
      str: JegiEngine.kstDateStr(new Date('2026-12-30T13:15:00Z')),
      before: JegiEngine.dayBefore('2026-12-30'), mar: JegiEngine.dayBefore('2026-03-01'), leap: JegiEngine.dayBefore('2024-03-01'),
      yd: JegiEngine.kstDateStr(new Date('2026-12-30T15:30:00Z'))
    })""")
    ok(dt["seed"] == 20261230 and dt["str"] == "2026-12-30", "일일 시드 YYYYMMDD(KST) 20261230", dt)
    ok(dt["yd"] == "2026-12-31", "UTC 15:30 = KST 다음 날 00:30 → 날짜 넘어감", dt)
    ok(dt["before"] == "2026-12-29" and dt["mar"] == "2026-02-28" and dt["leap"] == "2024-02-29", "dayBefore 달력(윤년 포함)", dt)

    # ================= 8) PRNG =================
    pr = ev("""() => { const a = JegiEngine.mulberry32(12345), b = JegiEngine.mulberry32(12345), c = JegiEngine.mulberry32(12346);
      const A = [], B = []; for (let i = 0; i < 5; i++) { A.push(a()); B.push(b()); }
      let same = true; for (let i = 0; i < 5; i++) if (A[i] !== B[i]) same = false;
      return { same, first: A[0], diff: A[0] !== c(), range: A.every(v => v >= 0 && v < 1) }; }""")
    ok(pr["same"] and pr["diff"] and pr["range"], "mulberry32 결정적·시드별 상이·[0,1)", pr)

    # ================= 9) 서브 착지 보장 =================
    sv = ev("""() => { const J = JegiEngine; let bad = 0, n = 0, xs = [];
      for (let s = 1; s <= 60; s++) {
        const r = J.createRun({ mode: 'basic', seed: s * 7919 });
        let guard = 0;
        while (r.shuttle.active && r.shuttle.y < 750 && guard++ < 2000) J.step(r, 1/240);
        const x = r.shuttle.x; xs.push(x); n++;
        if (x < 147 - 0.5 || x > 243 + 0.5) bad++;
      }
      return { bad, n, min: Math.min(...xs), max: Math.max(...xs) }; }""")
    ok(sv["bad"] == 0, "서브 착지 60시드 모두 Kick Zone 안(147~243) — 강제 놓침 없음", sv)
    sv2 = ev("""() => { const J = JegiEngine; const a = J.createRun({ mode: 'basic', seed: 555 }), b = J.createRun({ mode: 'basic', seed: 555 });
      return { ax: a.shuttle.x, bx: b.shuttle.x, wind: a.wind, windSame: a.wind === b.wind, clamp: Math.abs(a.wind) <= 15 }; }""")
    ok(sv2["ax"] == sv2["bx"] and sv2["windSame"], "같은 시드 → 같은 첫 서브·같은 첫 바람", sv2)
    ok(sv2["clamp"], "첫 5킥 바람 ±15 이하 (진입 장려)", sv2)

    # ================= 10) 킥 물리 (정점·체공) =================
    ph = ev("""() => { const J = JegiEngine;
      function botRun(mode, seed, seconds, tapLo, tapHi) {
        const r = J.createRun({ mode, seed });
        let t = 0, dt = 1/240, kicksAtWind = [], lastWindIdx = r.windIndex, lastWind = r.wind;
        const events = [];
        while (!r.over && t < seconds + 0.001) {
          const sh = r.shuttle;
          if (sh.active && sh.vy > 0 && sh.y >= tapLo && sh.y <= tapHi && Math.abs(sh.x - 195) <= 54 && r.stun <= 0) {
            const out = J.tap(r);
            events.push({ t, kind: out.kind, gain: out.gain, combo: out.combo, x: sh.x, y: sh.y });
          }
          J.step(r, dt);
          if (r.windIndex !== lastWindIdx) { kicksAtWind.push(r.kicks); lastWindIdx = r.windIndex; }
          t += dt;
        }
        J.drainEvents(r);
        return { r, events, kicksAtWind };
      }
      const res = {};
      // 콤보 0 첫 킥: y=750에서 PERFECT 로 치고 체공시간·정점 측정
      const r = J.createRun({ mode: 'basic', seed: 42 });
      while (!(r.shuttle.active && r.shuttle.vy > 0 && r.shuttle.y >= 748)) J.step(r, 1/240);
      // x 를 정확히 195로 맞추기 위해 서브 후 x 보정 없이: |x-195|<=18 이면 perfect
      if (Math.abs(r.shuttle.x - 195) > 18) { r.shuttle.x = 195; }
      const y0 = r.shuttle.y, tapOut = J.tap(r);
      const vyAfter = r.shuttle.vy, gAfter = 1250 * J.speedMul(tapOut.combo) ** 2;
      let minY = r.shuttle.y, tUp = 0, tDown = 0, dt = 1/2000, phase = 'up';
      for (let i = 0; i < 8000; i++) {
        const prevY = r.shuttle.y, prevVy = r.shuttle.vy;
        J.step(r, dt); tUp += dt;
        if (r.shuttle.y < minY) minY = r.shuttle.y;
        if (phase === 'up' && r.shuttle.vy >= 0) phase = 'apex';
        if (phase === 'apex' && r.shuttle.y >= y0) { tDown = tUp; break; }
      }
      res.vyAfter = vyAfter; res.airtimeMeasured = tDown; res.airtimeExpected = J.airtime(tapOut.combo);
      res.apexMeasured = y0 - minY; res.apexExpected = J.apexHeight(); res.tapKind = tapOut.kind;
      // 5콤보 뒤 킥: vy = -810 * 1.05
      const rb = botRun('challenge', 777, 12, 700, 748);
      res.comboKicks = rb.events.slice(0, 7).map(e => ({ combo: e.combo, gain: e.gain, kind: e.kind, expected: J.kickScore(e.combo, e.kind === 'perfect') }));
      // PERFECT 연속 21킥: 탭 직전 x=195 고정 → 콤보별 PERFECT 점수표 검증
      function perfectLoop() {
        const r = J.createRun({ mode: 'challenge', seed: 4242 });
        const evs = []; let guard = 0;
        while (evs.length < 21 && guard++ < 400000 && !r.over) {
          const sh = r.shuttle;
          if (sh.active && sh.vy > 0 && sh.y >= 740) { sh.x = 195; const o = J.tap(r); evs.push({ combo: o.combo, gain: o.gain, kind: o.kind }); }
          J.step(r, 1/240); J.drainEvents(r);
        }
        return evs;
      }
      const pk = perfectLoop();
      res.perfectKicks = pk;
      res.perfectCount = pk.length;
      res.windKicks = rb.kicksAtWind;
      res.runKicks = rb.r.kicks; res.runScore = rb.r.score; res.maxCombo = rb.r.maxCombo; res.perfects = rb.r.perfects;
      // 점수 합 검산
      let sum = 0; for (const e of rb.events) if (e.gain != null) sum += e.gain;
      res.sumGain = sum;
      return res; }""")
    ok(abs(ph["airtimeMeasured"] - ph["airtimeExpected"]) < 0.02, "첫 킥 체공시간 ≈ 1.296초 (실측 %.3f)" % ph["airtimeMeasured"], ph)
    ok(abs(ph["apexMeasured"] - ph["apexExpected"]) < 1.5, "정점 높이 ≈ 262.44px (실측 %.2f)" % ph["apexMeasured"], ph)
    ok(ph["tapKind"] == "perfect", "정중앙(x=195) 탭 → PERFECT", ph["tapKind"])
    ok(all(k["gain"] == k["expected"] for k in ph["comboKicks"]), "킥 점수 = kickScore(콤보, PERFECT 여부) 공식과 일치", ph["comboKicks"])
    pk = ph["perfectKicks"]
    ok(len(pk) == 21 and all(k["kind"] == "perfect" for k in pk), "PERFECT 연속 21킥 모두 PERFECT", ph["perfectCount"])
    ok(pk[0]["gain"] == 15 and pk[3]["gain"] == 15, "1~4콤보 PERFECT 15점 (10+5)", pk[:5])
    ok(pk[4]["gain"] == 19 and pk[8]["gain"] == 19, "5~9콤보 PERFECT 19점 (15×1.25)", pk[4:10])
    ok(pk[9]["gain"] == 23 and pk[13]["gain"] == 23, "10~14콤보 PERFECT 23점 (15×1.5)", pk[9:15])
    ok(pk[14]["gain"] == 26 and pk[18]["gain"] == 26, "15~19콤보 PERFECT 26점 (15×1.75)", pk[14:20])
    ok(pk[19]["gain"] == 30 and pk[20]["gain"] == 30, "20콤보+ PERFECT 30점 (상한)", pk[19:])
    ok(ph["windKicks"] == [8], "12초 봇 기준 바람은 8킥째에 한 번 바뀜", ph["windKicks"])
    ok(ph["runScore"] == ph["sumGain"], "점수 = 킥 점수 합 (봇 %d킥, %d점)" % (ph["runKicks"], ph["runScore"]), ph)

    # ================= 11) 헛발 · 놓침 · 리스폰 =================
    wf = ev("""() => { const J = JegiEngine;
      const r = J.createRun({ mode: 'basic', seed: 99 });
      // 상승 중(vy<=0) 탭 → 헛발
      while (r.shuttle.y < 400) J.step(r, 1/120);
      r.combo = 4; r.score = 100; r.misses = 0;
      const a = J.tap(r);
      const afterWhiff = { stun: r.stun, combo: r.combo, misses: r.misses, whiffs: r.whiffs, score: r.score };
      const b = J.tap(r); // 스턴 중 연타
      const afterStun = { whiffs: r.whiffs, stun: r.stun };
      // 스턴 0.3초 지나면 풀림
      for (let i = 0; i < 40; i++) J.step(r, 1/120);
      const stunEnd = r.stun;
      // 이제 놓치게 둔다
      let guard = 0; while (!r.over && r.misses < 1 && guard++ < 4000) J.step(r, 1/120);
      const afterMiss1 = { misses: r.misses, combo: r.combo, respawn: +(r.respawn).toFixed(2), active: r.shuttle.active, over: r.over };
      // 0.70초 뒤 리스폰
      let guard2 = 0; while (!r.shuttle.active && guard2++ < 200) J.step(r, 1/120);
      const respawned = { active: r.shuttle.active, y: +r.shuttle.y.toFixed(1) };
      // 놓침 2, 3 → 종료
      let g3 = 0; while (!r.over && g3++ < 20000) J.step(r, 1/120);
      J.drainEvents(r);
      return { a, afterWhiff, b, afterStun, stunEnd, afterMiss1, respawned, over: r.over, misses: r.misses, endReason: r.endReason }; }""")
    ok(wf["a"]["kind"] == "whiff" and wf["afterWhiff"]["combo"] == 0, "상승 중 탭 → 헛발 · 콤보 리셋", wf)
    ok(abs(wf["afterWhiff"]["stun"] - 0.30) < 1e-6 and wf["afterWhiff"]["misses"] == 0 and wf["afterWhiff"]["score"] == 100, "헛발: 스턴 0.30초 · 놓침 아님 · 점수 유지", wf)
    ok(wf["b"]["kind"] == "whiff" and wf["afterStun"]["whiffs"] == 2, "스턴 중 연타도 헛발 처리(연타 방지)", wf)
    ok(wf["stunEnd"] == 0, "0.3초 뒤 스턴 해제", wf["stunEnd"])
    ok(wf["afterMiss1"]["misses"] == 1 and wf["afterMiss1"]["combo"] == 0 and wf["afterMiss1"]["active"] is False, "놓침: misses+1 · 콤보 0 · 제기 비활성", wf["afterMiss1"])
    ok(abs(wf["afterMiss1"]["respawn"] - 0.70) < 0.02, "놓침 뒤 리스폰 지연 0.70초", wf["afterMiss1"])
    ok(wf["respawned"]["active"] and abs(wf["respawned"]["y"] - 170) < 3, "리스폰은 y≈170에서", wf["respawned"])
    ok(wf["over"] and wf["misses"] == 3 and wf["endReason"] == "miss", "basic 놓침 3회 → 종료(reason=miss)", wf)

    # ================= 12) 모드 종료 · 보너스 · 타이머 =================
    md = ev("""() => { const J = JegiEngine;
      function bot(mode, seed, maxSec) {
        const r = J.createRun({ mode, seed });
        let t = 0, dt = 1/60; const evs = [];
        while (!r.over && t < maxSec) {
          const sh = r.shuttle;
          if (sh.active && sh.vy > 0 && sh.y >= 700 && sh.y <= 748 && Math.abs(sh.x - 195) <= 54 && r.stun <= 0) J.tap(r);
          J.step(r, dt); t += dt; J.drainEvents(r);
        }
        return r;
      }
      const out = {};
      const rb = bot('basic', 2026, 61);
      out.basic = { over: rb.over, reason: rb.endReason, elapsed: +rb.elapsed.toFixed(3), remaining: rb.remaining, misses: rb.misses, kicks: rb.kicks, score: rb.score, combo: rb.combo };
      const fb = J.finish(rb);
      out.basicFinish = { score: fb.score, bonus: fb.bonus, kickScore: fb.kickScore, grade: fb.grade.label, durationSec: fb.durationSec, misses: fb.misses };
      // basic 에서 1번 놓치게 하고 종료 → 보너스 0
      const r2 = bot('basic', 2026, 61);
      // challenge: 시간 제한 없음
      const rc = bot('challenge', 31337, 6);
      out.challenge = { over: rc.over, elapsed: +rc.elapsed.toFixed(2), remaining: rc.remaining, kicks: rc.kicks, score: rc.score };
      // 헐랭이: 한 번 놓치면 즉시 종료
      let g = 0; while (!rc.over && g++ < 30000) J.step(rc, 1/60);
      out.challengeEnd = { over: rc.over, reason: rc.endReason, misses: rc.misses };
      const fc = J.finish(rc);
      out.challengeFinish = { bonus: fc.bonus, score: fc.score };
      // daily 시드 고정
      const rd = J.createRun({ mode: 'daily', seed: J.kstSeed(new Date('2026-12-30T13:15:00Z')) });
      out.daily = { seed: rd.seed, remaining: rd.remaining, wind: rd.wind };
      return out; }""")
    ok(md["basic"]["over"] and md["basic"]["reason"] == "timeup", "basic 60초 경과 → 종료(timeup)", md["basic"])
    ok(abs(md["basic"]["elapsed"] - 60) < 0.05 and md["basic"]["remaining"] == 0, "60초 타이머 정확 (elapsed %.3f)" % md["basic"]["elapsed"], md["basic"])
    ok(md["basic"]["misses"] == 0 and md["basicFinish"]["bonus"] == 100 and md["basicFinish"]["score"] == md["basicFinish"]["kickScore"] + 100, "무실점 클리어 보너스 +100", md["basicFinish"])
    ok(md["basicFinish"]["score"] == md["basic"]["score"] + 100, "최종 점수 = 킥 점수 + 보너스", md)
    ok(md["basic"]["kicks"] >= 40, "60초 봇 %d킥 — 한 판 밀도 충분" % md["basic"]["kicks"], md["basic"])
    ok(md["challenge"]["over"] is False and md["challenge"]["remaining"] is None and md["challenge"]["elapsed"] >= 5.9, "헐랭이: 시간 제한 없음 · 경과 표시", md["challenge"])
    ok(md["challengeEnd"]["over"] and md["challengeEnd"]["reason"] == "miss" and md["challengeEnd"]["misses"] == 1, "헐랭이: 놓침 1회 → 즉시 종료", md["challengeEnd"])
    ok(md["challengeFinish"]["bonus"] == 0, "헐랭이 무실점 보너스 없음", md["challengeFinish"])
    ok(md["daily"]["seed"] == 20261230 and md["daily"]["remaining"] == 60, "오늘의 제기: 시드 20261230 · 60초", md["daily"])

    # 같은 시드 = 같은 판 (결정성)
    det = ev("""() => { const J = JegiEngine;
      function bot(seed) {
        const r = J.createRun({ mode: 'basic', seed });
        let t = 0, dt = 1/60; const winds = [];
        while (!r.over && t < 61) {
          const sh = r.shuttle;
          if (sh.active && sh.vy > 0 && sh.y >= 700 && sh.y <= 748 && Math.abs(sh.x - 195) <= 54 && r.stun <= 0) J.tap(r);
          J.step(r, dt); t += dt;
          for (const e of J.drainEvents(r)) if (e.type === 'wind') winds.push(+e.wind.toFixed(4));
        }
        return { score: r.score, kicks: r.kicks, maxCombo: r.maxCombo, perfects: r.perfects, misses: r.misses, winds };
      }
      const a = bot(777), b = bot(777), c = bot(778);
      return { same: JSON.stringify(a) === JSON.stringify(b), diff: JSON.stringify(a) !== JSON.stringify(c), a, c }; }""")
    ok(det["same"], "같은 시드 + 같은 입력 → 완전히 같은 판 (점수·킥·바람)", det.get("a"))
    ok(det["diff"], "다른 시드 → 다른 판", "")

    # ================= 13) ensureReachable =================
    er = ev("""() => { const J = JegiEngine; const g = 1250;
      const vx = J.ensureReachable(195, 750, -810, 500, g);
      const res = J.landXFor(195, 750, -810, vx, g);
      return { vx, landX: res.x }; }""")
    ok(141 <= er["landX"] <= 249, "바람으로 존을 벗어날 vx 는 착지가 Kick Zone 안으로 보정 (%.1f)" % er["landX"], er)

    # ================= 14) 저장소 (storage.js) =================
    st = ev("""() => { const S = JegiStorage; const out = {};
      out.def = S.getSettings();
      S.setSettings({ sound: false }); out.s1 = S.getSettings().sound;
      S.setSettings({ nickname: '찬드123456789' }); out.nick = S.getSettings().nickname;
      S.setSettings({ sound: true });
      const r1 = S.saveBest('basic', { score: 100, kicks: 10, maxCombo: 5, perfects: 2, misses: 1, at: 1000 });
      out.b1 = r1.isNew;
      const r2 = S.saveBest('basic', { score: 80, kicks: 8, maxCombo: 4, perfects: 1, misses: 2, at: 2000 });
      out.b2 = r2.isNew;
      const r3 = S.saveBest('basic', { score: 120, kicks: 12, maxCombo: 6, perfects: 3, misses: 0, at: 3000 });
      out.b3 = r3.isNew; out.best = S.getBest('basic').score;
      // 오늘의 제기 날짜 필터
      S.saveBest('daily', { score: 999, kicks: 50, maxCombo: 20, perfects: 20, misses: 0, at: 5000, date: '2020-01-01' });
      out.dailyOldOnly = S.getBest('daily');
      S.saveBest('daily', { score: 300, kicks: 20, maxCombo: 9, perfects: 8, misses: 0, at: 4000 });
      out.dailyToday = S.getBest('daily').score;
      S.saveBest('daily', { score: 999, kicks: 50, maxCombo: 20, perfects: 20, misses: 0, at: 5000, date: '2020-01-01' });
      out.dailyAfterOld = S.getBest('daily').score;
      // 랭크 5개 유지·정렬
      for (let i = 1; i <= 7; i++) S.addRank('challenge', { score: i * 100, kicks: i, maxCombo: i, at: 9000 + i, name: i === 7 ? '찬드' : '' });
      const rk = S.getRank('challenge');
      out.rankLen = rk.length; out.rankTop = rk[0].score; out.rankNames = rk.map(x => x.name);
      // daily 랭크는 오늘 것만
      S.addRank('daily', { score: 500, kicks: 1, maxCombo: 1, at: Date.now(), name: '' });
      S.addRank('daily', { score: 450, kicks: 1, maxCombo: 1, at: Date.now(), name: '' });
      S.addRank('daily', { score: 900, kicks: 1, maxCombo: 1, at: Date.now() - 3 * 86400000, name: '옛날' });
      out.dailyRank = S.getRank('daily').map(x => x.score);
      // 출석 끈
      S.recordPlay('2026-12-28', '2026-12-27'); out.streak1 = S.getStats().streak;
      S.recordPlay('2026-12-28', '2026-12-27'); out.streakSame = S.getStats().streak;
      S.recordPlay('2026-12-29', '2026-12-28'); out.streak2 = S.getStats().streak;
      S.recordPlay('2026-12-31', '2026-12-30'); out.streakGap = S.getStats().streak;
      out.plays = S.getStats().plays;
      // 도전장 session
      out.inc0 = S.getIncoming();
      S.setIncoming({ from: '찬드', target: 812, kicks: 47, maxCombo: 19, mode: 'basic', seed: 123 });
      out.inc1 = S.getIncoming();
      S.clearIncoming(); out.inc2 = S.getIncoming();
      // 연습 완료
      out.tut0 = S.isTutorialDone(); S.setTutorialDone(); out.tut1 = S.isTutorialDone();
      out.persistent = S.isPersistent(); out.prefix = S.PREFIX;
      return out; }""")
    ok(st["def"] == {"sound": True, "haptic": True, "nickname": ""}, "기본 설정 {sound:true, haptic:true, nickname:''}", st["def"])
    ok(st["s1"] is False and st["nick"] == "찬드123456", "설정 저장 · 닉네임 8자 제한", st)
    ok(st["b1"] and not st["b2"] and st["b3"] and st["best"] == 120, "최고 기록: 첫 기록·낮은 점수 무시·높은 점수 갱신", st)
    ok(st["dailyOldOnly"] is None and st["dailyToday"] == 300 and st["dailyAfterOld"] == 300, "오늘의 제기: 날짜 다른 기록은 없는 것으로 취급(저장도 안 함)", st)
    ok(st["rankLen"] == 5 and st["rankTop"] == 700 and st["rankNames"][0] == "찬드", "로컬 Top 5 유지·내림차순·이름 저장", st)
    ok(st["dailyRank"] == [500, 450], "오늘의 제기 랭크는 오늘 기록만(내림차순)", st["dailyRank"])
    ok(st["streak1"] == 1 and st["streakSame"] == 1 and st["streak2"] == 2 and st["streakGap"] == 1 and st["plays"] == 4, "연속 출석 끈(같은 날 유지·어제 이어짐·끊기면 1)", st)
    ok(st["inc0"] is None and st["inc1"]["from"] == "찬드" and st["inc1"]["target"] == 812 and st["inc2"] is None, "도전장 sessionStorage 1회용 저장/읽기/지우기", st)
    ok(st["tut0"] is False and st["tut1"] is True, "첫 실행 연습 완료 플래그", st)
    ok(st["prefix"] == "hancum.jegi.v1.", "저장 키 접두사 hancum.jegi.v1.", st["prefix"])

    # ================= 15) 공유 (share.js) =================
    nm = ev("""() => { const S = JegiShare; return {
      a: S.sanitizeName('  찬드  '), b: S.sanitizeName('가나다라마바사아자차'),
      c: S.sanitizeName('<script>alert(1)</script>'), d: S.sanitizeName('ab cd_12'),
      e: S.sanitizeName('찬드<script>'), f: S.sanitizeName(''), g: S.sanitizeName(null),
      h: S.sanitizeName('제기 왕 99'), i: S.sanitizeName('!!!'), j: S.sanitizeName('A&B')
    }; }""")
    ok(nm["a"] == "찬드" and nm["b"] == "가나다라마바사아", "닉네임 trim · 최대 8자", nm)
    ok(nm["c"] == "" and nm["e"] == "" and nm["j"] == "", "HTML·스크립트 문자 포함 닉네임은 통째로 폐기", nm)
    ok(nm["d"] == "ab cd_12" and nm["h"] == "제기 왕 99" and nm["i"] == "" and nm["f"] == "" and nm["g"] == "", "허용 문자만 유지", nm)

    pp = ev("""() => { const S = JegiShare;
      const good = S.parseParams('?v=1&m=b&s=731204915&t=812&k=47&c=19&n=%EC%B0%AC%EB%93%9C');
      const bad1 = S.parseParams('?v=1&m=z&s=1&t=9999999&k=1&c=1&n=%3Cscript%3E');
      const bad2 = S.parseParams('?v=1&m=c&s=1000000000&t=10');
      const bad3 = S.parseParams('?v=2&m=b&s=1&t=10');
      const bad4 = S.parseParams('?v=1&m=b&s=1.5&t=10');
      const bad5 = S.parseParams('?v=1&m=b&s=-1&t=10');
      const d = S.parseParams('?v=1&m=d&s=20261230&t=0&k=0&c=0');
      const none = S.parseParams('');
      return { good, bad1, bad2, bad3, bad4, bad5, d, none }; }""")
    g = pp["good"]
    ok(g["v"] == 1 and g["mode"] == "basic" and g["incoming"] == {"from": "찬드", "target": 812, "kicks": 47, "maxCombo": 19, "mode": "basic", "seed": 731204915}, "정상 도전장 파싱 (한글 닉네임 퍼센트 인코딩 포함)", g)
    ok(pp["bad1"]["mode"] == "basic" and pp["bad1"]["incoming"] is None and pp["bad1"]["name"] == "", "변조: 모드 z→basic · t=9999999 무시 · <script> 닉네임 제거", pp["bad1"])
    ok(pp["bad2"]["incoming"] is None and pp["bad3"]["incoming"] is None, "범위 밖 시드(10자리)·버전 2 → 도전장 무시", pp)
    ok(pp["bad4"]["incoming"] is None and pp["bad5"]["incoming"] is None, "시드 형식 위반(소수·음수) 무시", pp)
    ok(pp["d"]["incoming"]["mode"] == "daily" and pp["d"]["incoming"]["target"] == 0, "오늘의 제기 도전장 (m=d, t=0 허용)", pp["d"])
    ok(pp["none"]["incoming"] is None and pp["none"]["hasAnyChallenge"] is False and pp["none"]["mode"] == "basic", "파라미터 없음 → 기본값 · 도전장 없음", pp["none"])

    url = ev("""() => { const S = JegiShare;
      const u1 = S.buildChallengeUrl({ mode: 'basic', seed: 731204915, score: 812, kicks: 47, maxCombo: 19, name: '찬드' });
      const u2 = S.buildChallengeUrl({ mode: 'challenge', seed: 5, score: 12345678, kicks: 1, maxCombo: 1, name: '' });
      const u3 = S.buildChallengeUrl({ mode: 'daily', seed: 20261230, score: 640, kicks: 38, maxCombo: 12, name: 'a b' });
      const rt = S.parseParams(new URL(u1).search).incoming;
      return { u1, u2, u3, rt, base: S.BASE_URL }; }""")
    ok(url["u1"].startswith("https://play.hancum.com/games/jegi/?v=1&m=b&s=731204915&t=812&k=47&c=19&n="), "도전장 URL 형식 (v,m,s,t,k,c 순)", url["u1"])
    ok(url["u1"].endswith("n=%EC%B0%AC%EB%93%9C"), "닉네임은 맨 뒤·퍼센트 인코딩(ASCII)", url["u1"])
    ok("&n=" not in url["u2"] and "&t=999999" in url["u2"], "닉네임 없으면 n 생략 · 점수 범위 상한 클램프", url["u2"])
    ok("&n=a%20b" in url["u3"], "공백 포함 닉네임 인코딩", url["u3"])
    ok(url["rt"] == {"from": "찬드", "target": 812, "kicks": 47, "maxCombo": 19, "mode": "basic", "seed": 731204915}, "만든 URL → 다시 파싱하면 같은 도전장 (왕복)", url["rt"])

    tx = ev("""() => { const S = JegiShare;
      const t1 = S.buildShareText({ modeLabel: '한 판 60초', score: 812, kicks: 47, maxCombo: 19, gradeLabel: '제기 명인', meme: '제기 하나는 자신 있다', url: 'https://x/y' });
      const t2 = S.buildVictoryText({ fromName: '찬드', target: 812, score: 905, maxCombo: 22, gradeLabel: '제기 명인', url: 'https://x/y' });
      return { t1, t2,
        cw: S.compareText({ fromName: '찬드', target: 812, score: 905 }),
        cl: S.compareText({ fromName: '찬드', target: 812, score: 500 }),
        ct: S.compareText({ fromName: '', target: 812, score: 812 }) }; }""")
    ok(tx["t1"] == "🎫 골목 제기왕 · 한 판 60초\n812점 · 47개 · 최고 콤보 19 · 「제기 명인」\n\"제기 하나는 자신 있다\"\n👉 https://x/y", "공유 문구 템플릿", tx["t1"])
    ok(tx["t2"].startswith("🎫 골목 제기왕 · 도전 성공!\n찬드 님의 812점을 905점으로 넘었다\n최고 콤보 22 · 「제기 명인」\n👉 https://x/y"), "도전 성공 문구 템플릿", tx["t2"])
    ok(tx["cw"] == "찬드 812점 vs 나 905점 — 이겼다! 🎉" and "졌다" in tx["cl"] and "비겼다" in tx["ct"] and tx["ct"].startswith("친구 "), "결과 비교 문구 (이김/짐/비김/이름 없음)", tx)

    card = ev("""async () => { const S = JegiShare;
      const cv = document.createElement('canvas');
      S.drawCard(cv, { score: 812, kicks: 47, maxCombo: 19, perfects: 12, gradeLabel: '제기 명인', meme: '제기 하나는 자신 있다', modeLabel: '한 판 60초', dateStr: '2026.12.30', name: '찬드', victory: null });
      const blob = await S.cardBlob(cv);
      const c2 = document.createElement('canvas');
      S.drawCard(c2, { score: 905, kicks: 52, maxCombo: 22, perfects: 20, gradeLabel: '제기 명인', meme: '제기 하나는 자신 있다', modeLabel: '한 판 60초', dateStr: '2026.12.30', name: '', victory: { fromName: '찬드', target: 812 } });
      const c3 = document.createElement('canvas');
      S.drawCard(c3, { story: true, score: 1200, kicks: 60, maxCombo: 30, perfects: 25, gradeLabel: '헐랭이', meme: '발 안 내리고 계속 찬다', modeLabel: '헐랭이', dateStr: '2026.12.30', name: '' });
      const ctx = cv.getContext('2d');
      const px = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
      // 비지 않은 픽셀 수 (거친 격자 표본)
      let nonPaper = 0; for (let y = 0; y < 1350; y += 15) for (let x = 0; x < 1080; x += 15) { const d = px(x, y); if (Math.abs(d[0]-246)+Math.abs(d[1]-239)+Math.abs(d[2]-221) > 24) nonPaper++; }
      return { w: cv.width, h: cv.height, type: blob.type, size: blob.size, w2: c2.width, h2: c2.height, w3: c3.width, h3: c3.height, nonPaper, topBand: px(100, 10), redBand: px(500, 10) }; }""")
    ok(card["w"] == 1080 and card["h"] == 1350, "피드 카드 1080×1350", card)
    ok(card["type"] == "image/png" and card["size"] > 15000, "PNG blob 생성 (%d bytes)" % card["size"], card)
    ok(card["w2"] == 1080 and card["h2"] == 1350 and card["w3"] == 1080 and card["h3"] == 1920, "승리 배너 카드 · 스토리 1080×1920 옵션", card)
    ok(card["nonPaper"] > 200, "카드에 내용이 그려짐 (비배경 표본 %d)" % card["nonPaper"], card)
    ok(card["topBand"][0] > 180 and card["topBand"][1] < 120 and card["topBand"][2] < 100, "상단 단청 적색 띠 (#D2452F)", card["topBand"])
    ok(card["redBand"][0] > 30 and card["redBand"][1] > 80 and card["redBand"][2] > 50, "상단 단청 청록 띠 (#2F6B4F)", card["redBand"])

    b.close()

passed = sum(1 for r in results if r["ok"])
failed = len(results) - passed
print("\n=== 골목 제기왕 단위 테스트: %d/%d PASS, %d FAIL ===" % (passed, len(results), failed))
if failed:
    for r in results:
        if not r["ok"]:
            print("  FAIL:", r["name"], r["detail"])
sys.exit(1 if failed else 0)
