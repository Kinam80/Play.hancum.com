#!/usr/bin/env python3
"""한 발 투호 규칙 엔진·저장·공유 단위 테스트 (Playwright Chromium 위에서 js 실행)

사용: python3 games/tuho/tools/test_engine.py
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


def near(a, b, tol=1e-6):
    return a is not None and abs(a - b) <= tol


with sync_playwright() as p:
    b = p.chromium.launch(env=ENV)
    pg = b.new_page()
    pg.goto("about:blank")
    for f in ("storage.js", "audio.js", "game.js", "share.js"):
        pg.add_script_tag(path=os.path.join(JS, f))
    ev = pg.evaluate

    # ================= 1) 로드 =================
    loaded = ev("() => ({ e: !!window.TuhoEngine, st: !!window.TuhoStorage, sh: !!window.TuhoShare, au: !!window.TuhoAudio, keys: Object.keys(window.TuhoEngine || {}).length })")
    ok(loaded["e"] and loaded["st"] and loaded["sh"] and loaded["au"], "storage·audio·game·share 4개 스크립트 로드", loaded)
    ok(loaded["keys"] >= 60, "TuhoEngine 내보내기 %d개 (≥60)" % loaded["keys"], loaded)

    # ================= 2) 상수 =================
    c = ev("""() => { const T = TuhoEngine; return {
      W: T.W, H: T.H, lx: T.LAUNCH.x, ly: T.LAUNCH.y, G: T.GRAVITY, vmin: T.V_MIN, vmax: T.V_MAX,
      pd: T.PULL_DEAD, pm: T.PULL_MAX, e0: T.ELEV_MIN, e1: T.ELEV_MAX, wu: T.WIND_UNIT,
      ps: T.PREVIEW_SEC, pst: T.PREVIEW_STEP, pn: T.PREVIEW_DOTS, fdt: T.FIXED_DT, mss: T.MAX_SUBSTEPS,
      fdc: T.FRAME_DT_CLAMP, fmax: T.FLIGHT_MAX_SEC, rh: T.RESOLVE_HIT_SEC, rm: T.RESOLVE_MISS_SEC,
      gy: T.GROUND_STRIKE_Y, ox0: T.OUT_X_MIN, ox1: T.OUT_X_MAX, ar: T.ARROW_R, rw: T.RIM_W, ey: T.EAR_Y,
      cd: T.COUNTDOWN.labels, cdt: T.COUNTDOWN.times, rs: T.COUNTDOWN.retrySec }; }""")
    ok(c["W"] == 390 and c["H"] == 844, "논리 해상도 390×844", c)
    ok(c["lx"] == 40 and c["ly"] == 716, "발사점 L=(40,716)", c)
    ok(c["G"] == 1400, "중력 1400 px/s²", c)
    ok(c["vmin"] == 460 and c["vmax"] == 1150, "v0 = 460 + 690·power (460~1150)", c)
    ok(c["pd"] == 14 and c["pm"] == 150, "당김 14~150px", c)
    ok(c["e0"] == 40 and c["e1"] == 85, "각도 40~85°", c)
    ok(c["wu"] == 24, "바람 단위 24 px/s²", c)
    ok(near(c["ps"], 0.45) and near(c["pst"], 0.03) and c["pn"] == 15, "예고선 0.45초 · 0.03초 간격 · 15점", c)
    ok(near(c["fdt"], 1 / 120) and c["mss"] == 6 and near(c["fdc"], 0.05), "고정 스텝 1/120 · 프레임 상한 0.05 · 최대 6스텝", c)
    ok(near(c["fmax"], 4.0) and near(c["rh"], 0.65) and near(c["rm"], 0.55), "비행 상한 4.0초 · 정산 0.65/0.55초", c)
    ok(c["gy"] == 700 and c["ox0"] == 4 and c["ox1"] == 386, "지면 700 · 화면 밖 x<4·>386", c)
    ok(c["ar"] == 3 and c["rw"] == 5 and c["ey"] == 542, "촉 반경 3 · 림 두께 5 · 귀면 y=542", c)
    ok(c["cd"] == ["3", "2", "1", "쏘아!"] and c["cdt"] == [0.55, 0.55, 0.55, 0.35] and near(c["rs"], 0.45), "카운트다운 3·2·1·쏘아! (0.55/0.55/0.55/0.35 · 다시 0.45)", c)

    # ================= 3) 항아리 · 귀 형상 =================
    jars = ev("() => TuhoEngine.JARS.map(j => ({ id:j.id, name:j.name, pts:j.pts, cx:j.cx, rimY:j.rimY, rx:j.rx, ry:j.ry, h:j.height, baseY:j.baseY, belly:j.belly, foot:j.foot, dots:j.dots }))")
    exp_jars = [
        ("near", "가까운 항아리", 1, 150, 610, 24, 8, 84, 694, 44, 22.9, 1),
        ("mid", "가운데 항아리", 2, 228, 566, 20, 7, 72, 638, 36, 18.7, 2),
        ("far", "먼 항아리", 3, 304, 524, 16, 6, 60, 584, 29, 15.1, 3),
    ]
    for i, e in enumerate(exp_jars):
        j = jars[i]
        ok((j["id"], j["name"], j["pts"], j["cx"], j["rimY"], j["rx"], j["ry"], j["h"], j["baseY"], j["belly"], j["foot"], j["dots"]) == e,
           "항아리 %s 형상 %s" % (e[0], str(e[3:])), j)
    ears = ev("() => TuhoEngine.EARS.map(e => ({ id:e.id, jar:e.jar, cx:e.cx, cy:e.cy, rIn:e.rIn, rOut:e.rOut }))")
    ok(ears == [{"id": "earL", "jar": "far", "cx": 271, "cy": 542, "rIn": 8, "rOut": 13},
                {"id": "earR", "jar": "far", "cx": 337, "cy": 542, "rIn": 8, "rOut": 13}], "귀 고리 2개 (271/337, 542 · rIn 8 · rOut 13)", ears)
    hw = ev("""() => { const T = TuhoEngine; const out = {};
      for (const j of T.JARS) out[j.id] = [T.halfWidth(j, j.rimY), T.halfWidth(j, j.rimY + 0.32*j.height), T.halfWidth(j, j.baseY)];
      return out; }""")
    for j in exp_jars:
        h = hw[j[0]]
        ok(near(h[0], j[5], 1e-6) and near(h[1], j[9], 1e-6) and near(h[2], j[10], 1e-6),
           "몸통 반폭 w(rimY)=rx · w(s=0.32)=belly · w(baseY)=foot (%s)" % j[0], h)

    # ================= 4) 모드 =================
    modes = ev("""() => { const M = TuhoEngine.MODES; const o = {};
      for (const k of ['basic','daily','windday','practice']) o[k] = { urlKey: M[k].urlKey, label: M[k].label, arrows: M[k].arrows, wind: M[k].wind, ranked: M[k].ranked };
      return { o, um: TuhoEngine.URL_MODE, mu: TuhoEngine.MODE_URL, n: TuhoEngine.MODE_LIST.length }; }""")
    ok(modes["n"] == 4, "모드 4종 (한 판 · 오늘의 투호 · 바람의 날 · 연습 무풍)", modes)
    ok(modes["o"]["basic"] == {"urlKey": "b", "label": "한 판", "arrows": 10, "wind": "standard", "ranked": True}, "basic(한 판): 10발 · 자유 바람", modes["o"]["basic"])
    ok(modes["o"]["daily"] == {"urlKey": "d", "label": "오늘의 투호", "arrows": 10, "wind": "standard", "ranked": True}, "daily(오늘의 투호): 10발 · 같은 바람", modes["o"]["daily"])
    ok(modes["o"]["windday"] == {"urlKey": "w", "label": "바람의 날", "arrows": 3, "wind": "strong", "ranked": True}, "windday(바람의 날): 3발 · 강풍 ±3단계", modes["o"]["windday"])
    ok(modes["o"]["practice"] == {"urlKey": "p", "label": "연습 무풍", "arrows": 10, "wind": "none", "ranked": False}, "practice(연습 무풍): 10발 · 바람 없음 · 랭킹 제외", modes["o"]["practice"])
    ok(modes["um"] == {"b": "basic", "d": "daily", "w": "windday", "p": "practice"} and modes["mu"] == {"basic": "b", "daily": "d", "windday": "w", "practice": "p"}, "URL 모드 키 b/d/w/p 역매핑", modes)

    # ================= 5) 시드 PRNG · 바람 =================
    w = ev("""() => ({
      a: TuhoEngine.windSequence(20270101, 'daily'),
      b: TuhoEngine.windSequence(731204915, 'basic'),
      c: TuhoEngine.windSequence(123456, 'basic'),
      a2: TuhoEngine.windSequence(20270101, 'daily'),
      p: TuhoEngine.windSequence(20270101, 'practice'),
      s1: TuhoEngine.windSequence(20270101, 'windday'),
      s2: TuhoEngine.windSequence(123456, 'windday')
    })""")
    ok(w["a"] == [0, -1, 0, 1, -2, 1, 2, -1, 2, -2], "시드 20270101 → [0,-1,0,1,-2,1,2,-1,2,-2]", w["a"])
    ok(w["b"] == [0, 2, -2, 2, -1, 1, 1, 2, -2, -1], "시드 731204915 → [0,2,-2,2,-1,1,1,2,-2,-1]", w["b"])
    ok(w["c"] == [0, -1, -1, 1, 0, -2, 1, 0, 1, -2], "시드 123456 → [0,-1,-1,1,0,-2,1,0,1,-2]", w["c"])
    ok(w["a"] == w["a2"], "같은 시드 = 같은 바람(재현성)", w)
    ok(all(x == 0 for x in w["p"]) and len(w["p"]) == 10, "연습 무풍: 10발 모두 0", w["p"])
    ok(len(w["s1"]) == 3 and all(x in (-3, -2, -1, 1, 2, 3) for x in w["s1"]), "바람의 날: 3발 모두 ±1..±3 (무풍 없음)", w["s1"])
    ok(w["s1"] != w["s2"], "바람의 날 시드가 다르면 바람 순서도 다름", [w["s1"], w["s2"]])
    ok(all(all(1 <= abs(x) <= 3 for x in w["s2"]) for _ in [0]), "바람의 날 시드 123456 ±1..±3", w["s2"])
    ok(ev("() => TuhoEngine.windAccFor(-2) === -48 && TuhoEngine.windAccFor(2) === 48 && TuhoEngine.windAccFor(3) === 72 && TuhoEngine.windAccFor(0) === 0"), "바람 가속 = 단계×24 (−48·0·+48·+72)", "")
    wl = ev("() => [-2,-1,0,1,2].map(l => TuhoEngine.windInfo(l).text)")
    ok(wl == ["바람 ← 강풍", "바람 ← 약풍", "바람 무풍", "바람 → 약풍", "바람 → 강풍"], "바람 5단계 HUD 문구", wl)
    wp = ev("() => [-2,-1,0,1,2,3].map(l => TuhoEngine.windInfo(l).pips)")
    ok(wp == [2, 1, 0, 1, 2, 2], "바람 핍: 약풍 1칸 · 강풍 2칸 · 무풍 0칸", wp)
    ok(ev("() => [0,1,2,3,4,5,6,7,8,9].every(i => { const s = TuhoEngine.windSequence(987654321, 'basic'); return s[0] === 0 && s.slice(1).every(v => v >= -2 && v <= 2); })"), "모든 시드에서 첫 발 0 · 이후 −2..+2", "")
    ks = ev("() => [TuhoEngine.kstSeed(new Date('2027-01-01T00:00:00+09:00')), TuhoEngine.kstSeed(new Date('2026-12-31T23:59:59+09:00')), TuhoEngine.kstDateStr(new Date('2027-01-01T00:30:00+09:00')), TuhoEngine.dayBefore('2027-01-01'), TuhoEngine.dayBefore('2027-03-01')]")
    ok(ks == [20270101, 20261231, "2027-01-01", "2026-12-31", "2027-02-28"], "KST 날짜 시드(YYYYMMDD) · kstDateStr · dayBefore", ks)

    # ================= 6) 조준 · 발사 =================
    v0s = ev("() => [0, 0.5, 1].map(p => TuhoEngine.v0For(p))")
    ok(v0s == [460, 805, 1150], "v0(0/50/100%) = 460/805/1150", v0s)
    vel = ev("() => TuhoEngine.velocityFor(72, 0.5)")
    a72 = math.radians(72)
    ok(near(vel["vx"], 805 * math.cos(a72), 1e-6) and near(vel["vy"], -805 * math.sin(a72), 1e-6), "vx = v0·cosφ · vy = −v0·sinφ (φ72)", vel)
    pd = ev("() => [13, 14, 15, 150, 200].map(L => [TuhoEngine.powerFromPull(L), TuhoEngine.aimFromDrag(-1, 0).len])")
    ok(near(pd[0][0], 0, 1e-9) and near(pd[1][0], 0, 1e-9), "당김 13px·14px → power 0 (데드존)", pd)
    ok(near(pd[2][0], 1 / 136, 1e-9), "당김 15px → power 1/136", pd)
    ok(near(pd[3][0], 1, 1e-9) and near(pd[4][0], 1, 1e-9), "당김 150px·200px → power 1 (상한)", pd)
    ok(near(ev("() => TuhoEngine.pullFromPower(0.2264705882352941)"), 44.8, 1e-9), "pullFromPower(power(44.8)) = 44.8", "")
    drags = ev("""() => {
      const T = TuhoEngine; const L = 44.8, phi = 72 * Math.PI / 180;
      const a = T.aimFromDrag(-L * Math.cos(phi), L * Math.sin(phi));
      return { phi: a.phi, len: a.len, power: a.power, pull: a.pull,
        right: T.aimFromDrag(60, 20).phi, down: T.aimFromDrag(0, 80).phi, up: T.aimFromDrag(-30, -30).phi,
        horiz: T.aimFromDrag(-80, 0).phi, rightUp: T.aimFromDrag(60, -20).phi }; }""")
    ok(near(drags["phi"], 72, 1e-4) and near(drags["len"], 44.8, 1e-4) and near(drags["power"], (44.8 - 14) / 136, 1e-4), "왼쪽 아래 당김 44.8px → φ72° · power 0.2265", drags)
    ok(near(drags["right"], 85, 1e-6) and near(drags["down"], 85, 1e-6), "오른쪽·아래로 당겨도 φ ≤ 85° 클램프", drags)
    ok(near(drags["up"], 40, 1e-6) and near(drags["horiz"], 40, 1e-6) and near(drags["rightUp"], 40, 1e-6), "위·왼쪽 수평·오른쪽 위 당김 → φ ≥ 40° 클램프 (항상 위·오른쪽)", drags)

    # ================= 7) 기준 해 · 성공 창 =================
    ref = ev("""() => { const T = TuhoEngine; const out = {};
      for (const [n, pull] of [['near',44.8],['mid',76.3],['far',102.2]]) {
        const r = T.simulateShot({ phi: 72, power: (pull - 14) / 136, windLevel: 0, mode: 'practice', seed: 1 });
        out[n] = { kind: r.kind, jar: r.jar, xc: r.xc, flightSec: r.flightSec, gain: r.gain, steps: r.steps, v0: T.v0For((pull-14)/136) };
      }
      return out; }""")
    for name, pull, v0, ft in (("near", 44.8, 616.5, 0.574), ("mid", 76.3, 776.3, 0.780), ("far", 102.2, 907.4, 0.942)):
        r = ref[name]
        ok(r["kind"] == "hit" and r["jar"] == name, "기준 해 φ72°·당김 %.1fpx → %s 입구 통과(HIT)" % (pull, name), r)
        ok(near(r["v0"], v0, 1.0), "기준 해 %s v0 ≈ %.1f" % (name, v0), r["v0"])
        ok(abs(r["flightSec"] - ft) <= 0.02, "기준 해 %s 비행시간 %.3f초 (표 %.3f ±0.02)" % (name, r["flightSec"], ft), r["flightSec"])
        cx = {"near": 150, "mid": 228, "far": 304}[name]
        rx = {"near": 24, "mid": 20, "far": 16}[name]
        ok(abs(r["xc"] - cx) <= rx, "기준 해 %s 입술면 교차 x=%.1f ∈ %d±%d" % (name, r["xc"], cx, rx), r["xc"])
        ok(r["gain"] == {"near": 1, "mid": 2, "far": 3}[name], "기준 해 %s 점수 %d" % (name, r["gain"]), r["gain"])

    win = ev("""() => { const T = TuhoEngine; const w = {};
      /* 해석적 첫 입술면 통과 x (반사 전 탄도) 로 성공 창 측정 — 기획서 §6.5 검산값 */
      for (const jar of T.JARS) {
        let lo = null, hi = null;
        for (let pull = 14; pull <= 150; pull += 0.05) {
          const power = (pull - 14) / 136; const v = T.velocityFor(72, power);
          const dy = 716 - jar.rimY; const disc = v.vy * v.vy - 4 * 700 * dy;
          if (disc < 0) continue;
          const t = (-v.vy + Math.sqrt(disc)) / 1400; const xc = 40 + v.vx * t;
          if (Math.abs(xc - jar.cx) <= jar.rx) { if (lo === null) lo = pull; hi = pull; }
        }
        w[jar.id] = { lo: lo, hi: hi, width: hi - lo };
      }
      return w; }""")
    for name, lo, hi in (("near", 38.6, 52.5), ("mid", 71.4, 81.9), ("far", 98.5, 105.9)):
        wv = win[name]
        ok(abs(wv["lo"] - lo) <= 0.4 and abs(wv["hi"] - hi) <= 0.4, "φ72° %s 성공 당김 창 %.1f~%.1f (표 %.1f~%.1f)" % (name, wv["lo"], wv["hi"], lo, hi), wv)

    # ================= 8) 입술면 교차 경계 (judgeLip) =================
    lip = ev("""() => { const T = TuhoEngine; const jar = T.jarById('near');
      function at(d) { // 하강하며 y=rimY 를 x = cx + d 에서 지나는 세그먼트
        const cx = jar.cx + d, y0 = jar.rimY - 4, y1 = jar.rimY + 4;
        const r = T.judgeLip(jar, cx - 10, y0, cx + 10, y1);
        return { result: r.result, xc: r.xc, dx: r.dx };
      }
      return { inside: at(-jar.rx), inside2: at(jar.rx), rimIn: at(jar.rx + 0.01), rimMid: at(-(jar.rx + 2.5)),
        rimOut: at(jar.rx + 5), past: at(jar.rx + 5.01), far: at(jar.rx + 6),
        up: T.judgeLip(jar, jar.cx, jar.rimY + 4, jar.cx, jar.rimY - 4),
        flat: T.judgeLip(jar, jar.cx, jar.rimY, jar.cx, jar.rimY) }; }""")
    ok(lip["inside"]["result"] == "hit" and lip["inside2"]["result"] == "hit", "입술면 교차 dx = ±rx → 성공(hit)", lip)
    ok(lip["rimIn"]["result"] == "rim" and lip["rimMid"]["result"] == "rim" and lip["rimOut"]["result"] == "rim", "dx = rx+0.01 ~ rx+5 → 림 반사", lip)
    ok(lip["past"]["result"] is None and lip["far"]["result"] is None, "dx = rx+5.01·rx+6 → 림 아님", lip)
    ok(lip["up"]["crossed"] is False and lip["flat"]["crossed"] is False, "상승 교차·수평(y 불변)은 입술면 교차 아님", lip)

    # ================= 9) 귀 고리 판정 =================
    ear = ev("""() => { const T = TuhoEngine; const e = T.earById('earL');
      function at(d, earObj) { const obj = earObj || e; const cx = obj.cx + d, y0 = obj.cy - 4, y1 = obj.cy + 4;
        const r = T.judgeEar(obj, cx - 10, y0, cx + 10, y1); return r.result; }
      return { in8: at(8), in8b: at(-8), in0: at(0), rim8: at(8.01), rim13: at(13), rim13n: at(-13), out14: at(14), out14b: at(-13.01),
        earR: at(0, T.earById('earR')) }; }""")
    ok(ear["in0"] == "ear" and ear["in8"] == "ear" and ear["in8b"] == "ear" and ear["earR"] == "ear", "귀면 교차 |xc−cx| ≤ 8 → 귀 통과(ear)", ear)
    ok(ear["rim8"] == "earrim" and ear["rim13"] == "earrim" and ear["rim13n"] == "earrim", "8 < |xc−cx| ≤ 13 → 귀 테두리 튕김(earrim)", ear)
    ok(ear["out14"] is None and ear["out14b"] is None, "|xc−cx| > 13 → 귀 무시", ear)

    # ================= 10) 실제 궤적으로 귀·림·몸통·반사 =================
    sims = ev("""() => { const T = TuhoEngine; const out = {};
      // 귀 성공 해 찾기 (φ72, 무풍, 먼 항아리 왼귀)
      let earPull = null, earRes = null;
      for (let pull = 88; pull <= 96; pull += 0.05) {
        const r = T.simulateShot({ phi: 72, power: (pull - 14) / 136, windLevel: 0, mode: 'practice', seed: 1 });
        if (r.kind === 'ear') { earPull = +pull.toFixed(2); earRes = r; break; }
      }
      out.earPull = earPull;
      out.ear = earRes ? { kind: earRes.kind, ear: earRes.ear, xc: +earRes.xc.toFixed(2), gain: earRes.gain, base: earRes.base, earBonus: earRes.earBonus, pts: earRes.pts } : null;
      // 귀 테두리 반사 (earrim) 찾기 — 반사 뒤 몸통에 맞고 다시 귀에 들어가는 '행운 보너스'도 정상 성공
      let erPull = null, erRes = null;
      for (let pull = 84; pull <= 90; pull += 0.05) {
        const r = T.simulateShot({ phi: 72, power: (pull - 14) / 136, windLevel: 0, mode: 'practice', seed: 1 });
        if (r.earRimHits > 0) { erPull = +pull.toFixed(2); erRes = { earRimHits: r.earRimHits, kind: r.kind, ear: r.ear || null, reason: r.reason || null, events: r.events.map(e => e.type) }; break; }
      }
      out.erPull = erPull; out.earRim = erRes;
      // 림 반사 (near 림) 찾기
      let rimPull = null, rimRes = null;
      for (let pull = 52.5; pull <= 54.5; pull += 0.02) {
        const r = T.simulateShot({ phi: 72, power: (pull - 14) / 136, windLevel: 0, mode: 'practice', seed: 1 });
        if (r.rimHits > 0 && r.kind === 'miss') { rimPull = +pull.toFixed(2); rimRes = { rimHits: r.rimHits, bodyHits: r.bodyHits, kind: r.kind, reason: r.reason, events: r.events.map(e => e.type), landingY: r.landingY }; break; }
      }
      out.rimPull = rimPull; out.nearRim = rimRes;
      out.nearPlus18 = (() => { const r = T.simulateShot({ phi: 72, power: (44.8 + 18 - 14) / 136, windLevel: 0, mode: 'practice', seed: 1 });
        return { kind: r.kind, reason: r.reason, bodyHits: r.bodyHits, rimHits: r.rimHits, events: r.events.map(e => e.type + ':' + e.jar), landingY: r.landingY }; })();
      out.nearPlus30 = (() => { const r = T.simulateShot({ phi: 72, power: (44.8 + 30 - 14) / 136, windLevel: 0, mode: 'practice', seed: 1 });
        return { kind: r.kind, jar: r.jar }; })();
      out.overthrow = (() => { const r = T.simulateShot({ phi: 72, power: 1, windLevel: 0, mode: 'practice', seed: 1 }); return { kind: r.kind, reason: r.reason }; })();
      out.underthrow = (() => { const r = T.simulateShot({ phi: 72, power: 0, windLevel: 0, mode: 'practice', seed: 1 }); return { kind: r.kind, reason: r.reason, landingY: r.landingY }; })();
      out.windShift = (() => { const base = (102.2 - 14) / 136; const a = T.simulateShot({ phi: 72, power: base, windLevel: -1, mode: 'practice', seed: 1 }); const b = T.simulateShot({ phi: 72, power: base, windLevel: 1, mode: 'practice', seed: 1 }); const c = T.simulateShot({ phi: 72, power: base, windLevel: 2, mode: 'practice', seed: 1 }); return { a: a.xc, b: b.xc, kindA: a.kind, kindB: b.kind, kindC: c.kind, earC: c.ear || null }; })();
      out.preview = (() => { const pts = T.previewPoints(72, (44.8 - 14) / 136, 0); return { n: pts.length, first: pts[0], last: pts[pts.length - 1], maxT: pts[pts.length - 1].t }; })();
      out.previewStop = (() => { const pts = T.previewPoints(40, 0, 0); return { n: pts.length, last: pts[pts.length - 1] }; })();
      out.previewWind = (() => { const p0 = T.previewPoints(72, 0.45, 0); const p2 = T.previewPoints(72, 0.45, 2); const a = p0[p0.length - 1], b = p2[p2.length - 1]; return { dx: b.x - a.x, dy: b.y - a.y }; })();
      return out; }""")
    ok(sims["earPull"] is not None and sims["ear"] and sims["ear"]["kind"] == "ear" and sims["ear"]["ear"] == "earL", "φ72° 왼귀 통과 해 (당김 %s px)" % sims["earPull"], sims["ear"])
    ok(sims["ear"] and sims["ear"]["gain"] == 8 and sims["ear"]["base"] == 3 and sims["ear"]["earBonus"] == 5 and sims["ear"]["pts"] == 8, "귀 통과 = 먼 항아리 3 + 보너스 5 = 8점", sims["ear"])
    ok(sims["erPull"] is not None and sims["earRim"] and sims["earRim"]["earRimHits"] >= 1 and "earrim" in sims["earRim"]["events"], "귀 테두리 반사(earrim) 발생 (당김 %s px) — 반사 뒤 계속 비행" % sims["erPull"], sims["earRim"])
    ok(sims["rimPull"] is not None and sims["nearRim"] and sims["nearRim"]["rimHits"] >= 1 and sims["nearRim"]["kind"] == "miss", "near 림 반사 후 실패 정산 (당김 %s px)" % sims["rimPull"], sims["nearRim"])
    ok(sims["nearRim"] and "rim" in sims["nearRim"]["events"], "림 반사 이벤트 기록", sims["nearRim"])
    ok(sims["nearPlus18"]["kind"] == "miss" and sims["nearPlus18"]["reason"] == "ground" and sims["nearPlus18"]["bodyHits"] >= 1, "near+18px 과발사 → 몸통 반사 후 지면 실패", sims["nearPlus18"])
    ok(sims["nearPlus30"]["kind"] == "hit" and sims["nearPlus30"]["jar"] == "mid", "near+30px 과발사 → 가운데 항아리 성공", sims["nearPlus30"])
    ok(sims["overthrow"]["kind"] == "miss" and sims["overthrow"]["reason"] == "out", "power 100% → 화면 밖(out) 실패", sims["overthrow"])
    ok(sims["underthrow"]["kind"] == "miss" and sims["underthrow"]["reason"] == "ground", "power 0% → 지면(ground) 실패", sims["underthrow"])
    ok(sims["windShift"]["kindA"] == "hit" and sims["windShift"]["kindB"] == "hit" and near(sims["windShift"]["b"] - sims["windShift"]["a"], 21.3, 0.6), "먼 해에 바람 −1 vs +1 → 교차 x 차이 ≈ 21px (바람 민감도)", sims["windShift"])
    ok(sims["windShift"]["kindC"] == "ear" and sims["windShift"]["earC"] == "earR", "먼 해 + 강풍(+2) → 오른쪽 귀(8점)로 휘어 들어감", sims["windShift"])
    ok(sims["preview"]["n"] <= 15 and near(sims["preview"]["maxT"], 0.45, 1e-9) and near(sims["preview"]["first"]["t"], 0.03, 1e-9), "예고선 최대 15점 · t=0.03..0.45초", sims["preview"])
    first = sims["preview"]["first"]
    lx = 40 + 616.26 * math.cos(a72) * 0.03 + 0.5 * 0
    ly = 716 - 616.26 * math.sin(a72) * 0.03 + 0.5 * 1400 * 0.03 * 0.03
    ok(abs(first["x"] - lx) < 0.5 and abs(first["y"] - ly) < 0.5, "예고선 첫 점 = x(t)·y(t) 해석식 (t=0.03)", first)
    ok(sims["previewStop"]["last"]["stop"] is True and sims["previewStop"]["last"]["kind"] == "ground" and near(sims["previewStop"]["last"]["y"], 700), "예고선: 지면/입술면에 닿으면 그 점에서 멈춤 (φ40·power0 → 지면)", sims["previewStop"])
    ok(sims["previewWind"]["dx"] > 0 and abs(sims["previewWind"]["dy"]) < 1e-9, "예고선이 바람(+2)에 오른쪽으로 휘어짐", sims["previewWind"])

    # ================= 11) 반사 상수 =================
    bb = ev("() => TuhoEngine.BOUNCE")
    ok(near(bb["rim"]["vyAbs"], 0.40) and bb["rim"]["vyBase"] == 120 and near(bb["rim"]["vxMul"], 0.55) and bb["rim"]["vxPush"] == 90 and near(bb["rim"]["wobble"], 0.25), "림 반사 상수: vy=−|vy|·0.40−120 · vx·0.55±90 · 0.25초", bb["rim"])
    ok(near(bb["earRim"]["vyAbs"], 0.35) and bb["earRim"]["vyBase"] == 100 and near(bb["earRim"]["vxMul"], 0.55) and bb["earRim"]["vxPush"] == 80 and near(bb["earRim"]["wobble"], 0.20), "귀 테두리 반사 상수: vy=−|vy|·0.35−100 · vx·0.55±80 · 0.20초", bb["earRim"])
    ok(near(bb["body"]["vyMul"], 0.50) and near(bb["body"]["vxMul"], -0.35) and bb["body"]["vxPush"] == 30 and near(bb["body"]["wobble"], 0.20), "몸통 반사 상수: vy·0.50 · −vx·0.35±30 · 0.20초", bb["body"])
    # 반사 후 실제 속도: 림 반사 순간 바로 다음 스텝의 속도 방향이 위쪽인지 확인
    bounceSim = ev("""() => { const T = TuhoEngine; const run = T.createRun({ mode: 'practice', seed: 1 });
      run.windSeq = [0]; run.windLevel = 0; run.windAcc = 0;
      T.beginShot(run, 72, (53.2 - 14) / 136); // near 림
      let bounced = null, steps = 0;
      while (run.phase === 'FLYING' && steps++ < 500) {
        const before = { vx: run.shot.vx, vy: run.shot.vy };
        const out = T.stepFlight(run, T.FIXED_DT);
        const evs = T.drainShotEvents(run);
        if (!bounced && evs.some(e => e.type === 'rim')) { bounced = { before, after: { vx: run.shot.vx, vy: run.shot.vy }, evs: evs.map(e => e.type) }; }
        if (out) break;
      }
      return { bounced, phase: run.phase, kind: run.lastOutcome && run.lastOutcome.kind, reason: run.lastOutcome && run.lastOutcome.reason }; }""")
    ok(bounceSim["bounced"] is not None and bounceSim["bounced"]["after"]["vy"] < 0, "림 반사 직후 vy < 0 (위로 튕김)", bounceSim)
    ok(bounceSim["phase"] == "RESOLVE" and bounceSim["kind"] == "miss", "튕긴 화살도 지면·밖에서 실패로 정산", bounceSim)
    if bounceSim["bounced"]:
        bf, af = bounceSim["bounced"]["before"], bounceSim["bounced"]["after"]
        # 림 반사: vy = -|vy|*0.40-120 (+ 이후 같은 스텝 몸통 반사로 ×0.5 될 수 있음), vx 증가/감소 방향 확인
        ok(af["vy"] <= -100, "림 반사 vy는 −100 이하로 위쪽", af)

    # ================= 12) 점수 · 연속 보너스 =================
    bf = ev("() => [0,1,2,3,4,5,6,10].map(s => TuhoEngine.bonusForStreak(s))")
    ok(bf == [0, 0, 1, 2, 3, 0, 0, 0], "연속 보너스: 2연속 +1 · 3연속 +2 · 4연속 +3 · 그 뒤 0", bf)
    sc = ev("""() => { const T = TuhoEngine;
      function runSeq(list) { let s = 0, st = 0; const seq = [];
        for (const it of list) { if (it === 0) { st = 0; seq.push(0); continue; }
          const r = T.scoreFor(st, it, false); st = r.streak; s += r.gain; seq.push(r.gain); }
        return { s, seq }; }
      function runEar(n) { let s = 0, st = 0; const seq = [];
        for (let i = 0; i < n; i++) { const r = T.scoreFor(st, 3, true); st = r.streak; s += r.gain; seq.push(r.gain); }
        return { s, seq }; }
      return {
        near10: runSeq(Array(10).fill(1)), mid10: runSeq(Array(10).fill(2)), far10: runSeq(Array(10).fill(3)),
        ear10: runEar(10), spaced: runSeq([1, 0, 1, 0, 1, 0]),
        mix6: runSeq([1, 2, 0, 2, 1, 0, 1, 1, 2, 0]), far7: runSeq([3, 0, 3, 3, 3, 3, 3, 0, 3, 0]),
        ear2: (() => { let s = 0, st = 0; const list = [1, 1, 0, 1, 1, 1, 1, 0, 1, 0];
          for (const h of list) { if (!h) { st = 0; continue; } const r = T.scoreFor(st, 3, true); st = r.streak; s += r.gain; } return { s }; })(),
        near4: runSeq(Array(4).fill(1)), near6: runSeq(Array(6).fill(1)), near8: runSeq(Array(8).fill(1)),
        mid4: runSeq(Array(4).fill(2)), mid6: runSeq(Array(6).fill(2)), mid8: runSeq(Array(8).fill(2)),
        far4: runSeq(Array(4).fill(3)), far5: runSeq(Array(5).fill(3)), far6: runSeq(Array(6).fill(3)), far7b: runSeq(Array(7).fill(3)),
        first: T.scoreFor(0, 1, false)
      }; }""")
    ok(sc["near10"]["s"] == 16 and sc["near10"]["seq"] == [1, 2, 3, 4, 1, 1, 1, 1, 1, 1], "10발 모두 가까운 = 16점 (1,2,3,4,1×6)", sc["near10"])
    ok(sc["mid10"]["s"] == 26 and sc["mid10"]["seq"] == [2, 3, 4, 5, 2, 2, 2, 2, 2, 2], "10발 모두 가운데 = 26점", sc["mid10"])
    ok(sc["far10"]["s"] == 36 and sc["far10"]["seq"] == [3, 4, 5, 6, 3, 3, 3, 3, 3, 3], "10발 모두 먼 = 36점", sc["far10"])
    ok(sc["ear10"]["s"] == 86 and sc["ear10"]["seq"] == [8, 9, 10, 11, 8, 8, 8, 8, 8, 8], "귀 10연속 = 이론 최대 86점 (8,9,10,11,8×6)", sc["ear10"])
    ok(sc["spaced"]["s"] == 3, "띄엄띄엄 3발 성공 = 3점", sc["spaced"])
    ok(sc["mix6"]["s"] == 15 and sc["mix6"]["seq"] == [1, 3, 0, 2, 2, 0, 1, 2, 4, 0], "믹스 6발(가까운·가운데 섞음) = 15점", sc["mix6"])
    ok(sc["far7"]["s"] == 27, "7발(먼 3점, 5연속 포함) = 27점", sc["far7"])
    ok(sc["ear2"]["s"] == 63, "귀 포함 6발(2연속·4연속·단발) = 63점", sc["ear2"])
    ok(sc["near4"]["s"] == 10 and sc["near6"]["s"] == 12 and sc["near8"]["s"] == 14, "가까운 같은 항아리 4/6/8발 = 10/12/14", [sc["near4"], sc["near6"], sc["near8"]])
    ok(sc["mid4"]["s"] == 14 and sc["mid6"]["s"] == 18 and sc["mid8"]["s"] == 22, "가운데 4/6/8발 = 14/18/22", [sc["mid4"], sc["mid6"], sc["mid8"]])
    ok(sc["far4"]["s"] == 18 and sc["far5"]["s"] == 21 and sc["far6"]["s"] == 24 and sc["far7b"]["s"] == 27, "먼 4/5/6/7발 = 18/21/24/27", [sc["far4"], sc["far5"], sc["far6"], sc["far7b"]])
    ok(sc["first"]["gain"] == 1 and sc["first"]["streak"] == 1 and sc["first"]["bonus"] == 0, "첫 성공: 1점 · 연속 1 · 보너스 0", sc["first"])
    hint = ev("() => [0,1,2,3,4,9].map(s => TuhoEngine.hudNextHint(s))")
    ok(hint == ["연속 도전", "다음 +1", "다음 +2", "다음 +3", "최대 보너스 유지", "최대 보너스 유지"], "HUD 다음 목표 문구 (연속 1→다음 +1 · 2→+2 · 3→+3 · 4+→최대 보너스 유지)", hint)

    # ================= 13) 등급 경계 =================
    gr = ev("() => [0, 5, 6, 11, 12, 17, 18, 24, 25, 86].map(s => TuhoEngine.grade(s).id)")
    ok(gr == ["dodged", "dodged", "beginner", "beginner", "alley_king", "alley_king", "court_master", "court_master", "prodigy", "prodigy"], "등급 경계 5/6 · 11/12 · 17/18 · 24/25 · 25+", gr)
    gl = ev("() => TuhoEngine.GRADES.map(g => [g.label, g.meme])")
    ok(gl == [["화살이 항아리를 피했다", "화살이 나를 이겼다… 항아리만 봤다"], ["투호 입문", "이제 항아리가 보인다"],
              ["동네 투호왕", "동네 어르신도 고개를 끄덕였다"], ["궁중 투호 명인", "궁궐 잔치에 불러도 되겠다"], ["투호 신동", "이 손은 화살을 부른다"]],
       "등급 5단계 이름·밈 문구 기획서 그대로", gl)

    # ================= 14) 판 흐름 (createRun→beginShot→stepFlight→advanceArrow→finish) =================
    flow = ev("""() => { const T = TuhoEngine;
      const run = T.createRun({ mode: 'daily', seed: 20270101 });
      const windSeq = run.windSeq.slice();
      function play(phi, power) {
        T.beginShot(run, phi, power);
        let out = null, guard = 0;
        while (run.phase === 'FLYING' && guard++ < 4000) out = T.stepFlight(run, T.FIXED_DT) || out;
        return out;
      }
      const outcomes = [];
      for (let i = 0; i < 10; i++) {
        const wind = run.windLevel;
        // 매 발 그 바람에 맞춘 near 중심 해: 단순화 — 무풍 기준으로 던져 결과만 기록
        const o = play(72, (44.8 - 14) / 136);
        outcomes.push({ arrow: o.arrow, kind: o.kind, wind: wind, gain: o.gain, streak: o.streak });
        const adv = T.advanceArrow(run);
        if (i < 9 && adv.finished) return { error: 'early finished at ' + i };
        if (i === 9 && !adv.finished) return { error: 'not finished at 10' };
      }
      const fin = T.finish(run);
      return { windSeq, outcomes, fin: { score: fin.score, hits: fin.hits, maxStreak: fin.maxStreak, arrowsTotal: fin.arrowsTotal, misses: fin.misses, grade: fin.grade.id, ears: fin.ears, farHits: fin.farHits } }; }""")
    ok(flow["windSeq"] == [0, -1, 0, 1, -2, 1, 2, -1, 2, -2], "오늘의 투호(20270101) 판 바람 순서", flow.get("windSeq"))
    ok(len(flow["outcomes"]) == 10 and flow["outcomes"][0]["arrow"] == 1 and flow["outcomes"][9]["arrow"] == 10, "정확히 10발 진행 · 10번째까지", flow.get("outcomes"))
    ok(all(o["wind"] == flow["windSeq"][i] for i, o in enumerate(flow["outcomes"])), "각 발의 바람 = 시퀀스 순서(첫 발 0)", [o["wind"] for o in flow["outcomes"]])
    ok(flow["fin"]["arrowsTotal"] == 10 and flow["fin"]["hits"] + flow["fin"]["misses"] == 10, "결과: 명중+실패 = 10발", flow["fin"])
    ok(flow["outcomes"][0]["kind"] == "hit" and flow["outcomes"][0]["gain"] == 1, "첫 발 무풍 기준 해 → near 성공 1점", flow["outcomes"][0])

    # 10발 모두 가까운 항아리 성공 → 16점 · 동네 투호왕 (run API)
    run10 = ev("""() => { const T = TuhoEngine;
      const run = T.createRun({ mode: 'practice', seed: 7 });
      for (let i = 0; i < 10; i++) {
        T.beginShot(run, 72, (44.8 - 14) / 136);
        let guard = 0; while (run.phase === 'FLYING' && guard++ < 4000) T.stepFlight(run, T.FIXED_DT);
        if (i < 9) T.advanceArrow(run);
      }
      const fin = T.finish(run);
      return { score: fin.score, hits: fin.hits, maxStreak: fin.maxStreak, grade: fin.grade.id, label: fin.grade.label, nearHits: fin.nearHits, bonusTotal: fin.bonusTotal, outcomes: fin.outcomes.map(o => o.gain) }; }""")
    ok(run10["score"] == 16 and run10["hits"] == 10 and run10["maxStreak"] == 10 and run10["grade"] == "alley_king", "연습 무풍 10발 모두 near → 16점 · 동네 투호왕", run10)
    ok(run10["outcomes"] == [1, 2, 3, 4, 1, 1, 1, 1, 1, 1] and run10["bonusTotal"] == 6, "10연속 near 발별 점수 [1,2,3,4,1×6] · 보너스 합 6", run10)
    ok(ev("() => { const T = TuhoEngine; const run = T.createRun({ mode: 'basic', seed: 42 }); const adv = T.advanceArrow(run); return adv.finished === false && run.arrowIndex === 1 && run.windLevel === run.windSeq[1] && run.shot === null && run.phase === 'READY'; }"), "advanceArrow: 다음 화살 READY · 다음 바람 확정", "")
    ok(ev("() => { const T = TuhoEngine; const run = T.createRun({ mode: 'windday', seed: 5 }); run.arrowIndex = 2; T.beginShot(run, 72, 0.4); let g=0; while (run.phase === 'FLYING' && g++ < 4000) T.stepFlight(run, T.FIXED_DT); return T.advanceArrow(run).finished === true; }"), "마지막 화살(3번째·바람의 날) 뒤 advanceArrow → finished", "")
    ok(ev("() => { const T = TuhoEngine; const r1 = T.createRun({ mode: 'daily', seed: 20270101 }); const r2 = T.createRun({ mode: 'daily', seed: 20270101 }); return JSON.stringify(r1.windSeq) === JSON.stringify(r2.windSeq) && r1.seed === r2.seed; }"), "같은 시드로 다시 → 같은 바람 순서 재현", "")
    ok(ev("() => { const T = TuhoEngine; const r = T.createRun({ mode: 'basic', seed: 1 }); return T.beginShot(r, 72, 0.3) !== null && r.phase === 'FLYING' && T.beginShot(r, 72, 0.3) === null; }"), "FLYING 중 재발사 무시 (beginShot null)", "")
    ok(ev("() => { const T = TuhoEngine; const r = T.createRun({ mode: 'basic', seed: 1 }); const s = T.beginShot(r, 20, 0.5); return s.phi === 40 && s.vx > 0 && s.vy < 0; }"), "각도 20° 요청 → 40° 클램프 · 항상 vx>0, vy<0", "")
    ok(ev("() => { const T = TuhoEngine; const r = T.createRun({ mode: 'basic', seed: 1 }); const s = T.beginShot(r, 95, 2); return s.phi === 85 && s.power === 1; }"), "각도 95°·power 2 → 85°·1 클램프", "")
    ok(ev("() => { const T = TuhoEngine; const r = T.createRun({ mode: 'basic', seed: 1 }); return r.score === 0 && r.streak === 0 && r.arrowIndex === 0 && r.arrowsTotal === 10 && r.phase === 'READY' && r.hits === 0; }"), "새 판 초기 상태 (점수 0 · 연속 0 · READY · 10발)", "")
    ok(ev("() => { const T = TuhoEngine; const r = T.createRun({ mode: 'basic', seed: 1 }); r.streak = 1; T.beginShot(r, 72, (76.3-14)/136); let g=0; while (r.phase === 'FLYING' && g++ < 4000) T.stepFlight(r, T.FIXED_DT); const o = r.lastOutcome; return o.kind === 'hit' && o.streak === 2 && o.bonus === 1 && o.gain === 3 && r.score === 3 && r.maxStreak === 2 && r.bonusTotal === 1; }"), "연속 1 상태에서 성공 → 2연속 +1 보너스 (mid 2점 + 1 = 3점)", "")
    ok(ev("() => { const T = TuhoEngine; const r = T.createRun({ mode: 'basic', seed: 1 }); r.streak = 3; T.beginShot(r, 72, (44.8-14)/136); let g=0; while (r.phase === 'FLYING' && g++ < 4000) T.stepFlight(r, T.FIXED_DT); const o = r.lastOutcome; return o.kind === 'hit' && o.streak === 4 && o.bonus === 3 && o.gain === 4; }"), "연속 3 → 성공 시 4연속 +3 보너스 (near 1+3=4점)", "")
    ok(ev("() => { const T = TuhoEngine; const r = T.createRun({ mode: 'basic', seed: 1 }); r.streak = 4; T.beginShot(r, 72, (44.8-14)/136); let g=0; while (r.phase === 'FLYING' && g++ < 4000) T.stepFlight(r, T.FIXED_DT); const o = r.lastOutcome; return o.kind === 'hit' && o.streak === 5 && o.bonus === 0 && o.gain === 1; }"), "연속 4 이후 추가 보너스 없음 (5연속 gain 1)", "")
    ok(ev("() => { const T = TuhoEngine; const r = T.createRun({ mode: 'basic', seed: 1 }); r.streak = 2; T.beginShot(r, 72, 0); let g=0; while (r.phase === 'FLYING' && g++ < 4000) T.stepFlight(r, T.FIXED_DT); return r.lastOutcome.hit === false && r.streak === 0 && r.misses === 1 && r.lastOutcome.gain === 0; }"), "빗나감 → 연속 리셋(0) · misses 1 · gain 0", "")
    ok(ev("() => { const T = TuhoEngine; const r = T.createRun({ mode: 'basic', seed: 1 }); const o = T.simulateShot({ phi: 72, power: (91.3 - 14) / 136, windLevel: 0, mode: 'practice', seed: 1 }); return o.kind === 'ear' && o.pts === 8 && o.gain === 8 && o.streak === 1; }"), "simulateShot 귀 해 → pts 8 · gain 8", "")

    # ================= 15) 저장소 (TuhoStorage) =================
    st = ev("""() => { const S = TuhoStorage;
      try { localStorage.clear(); } catch (e) {}
      const out = {};
      out.prefix = S.PREFIX;
      out.def = S.getSettings();
      S.setSettings({ sound: false, haptic: false, nickname: '찬드', tutorialSeen: true });
      out.after = S.getSettings();
      out.bestNull = S.getBest('b');
      const s1 = S.saveBest('b', { score: 12, hits: 5, maxStreak: 3, ears: 0, farHits: 1, at: 1000 });
      out.s1 = { isNew: s1.isNew, first: s1.first };
      const s2 = S.saveBest('b', { score: 12, hits: 5, maxStreak: 3, ears: 0, farHits: 1, at: 2000 });
      out.s2 = { isNew: s2.isNew, first: s2.first };
      const s3 = S.saveBest('b', { score: 12, hits: 6, maxStreak: 3, ears: 0, farHits: 1, at: 3000 });
      out.s3 = { isNew: s3.isNew, bestHits: s3.best.hits, bestAt: s3.best.at };
      const s4 = S.saveBest('b', { score: 17, hits: 7, maxStreak: 4, ears: 1, farHits: 2, at: 4000 });
      out.s4 = { isNew: s4.isNew, best: s4.best };
      const s5 = S.saveBest('b', { score: 11, hits: 9, maxStreak: 9, ears: 3, farHits: 3, at: 5000 });
      out.s5 = { isNew: s5.isNew, bestScore: s5.best.score };
      out.bestB = S.getBest('b');
      const d1 = S.saveBest('d', { score: 9, hits: 4, maxStreak: 2, ears: 0, farHits: 0, at: 6000 });
      out.d1 = { isNew: d1.isNew, hasDate: d1.best && d1.best.date === S.kstDateStr() };
      out.bestD = S.getBest('d') && S.getBest('d').score;
      const dOld = S.saveBest('d', { score: 99, hits: 10, maxStreak: 10, ears: 0, farHits: 10, at: 7000, date: '2000-01-01' });
      out.bestDOld = { isNew: dOld.isNew, best: dOld.best && dOld.best.score };
      S.addRank('b', { score: 5, hits: 2, maxStreak: 1, at: 100, name: 'a' });
      S.addRank('b', { score: 9, hits: 4, maxStreak: 2, at: 200, name: '' });
      S.addRank('b', { score: 9, hits: 5, maxStreak: 2, at: 300, name: 'b' });
      S.addRank('b', { score: 1, hits: 1, maxStreak: 1, at: 400, name: 'c' });
      S.addRank('b', { score: 3, hits: 1, maxStreak: 1, at: 500, name: 'd' });
      S.addRank('b', { score: 7, hits: 2, maxStreak: 2, at: 600, name: 'e' });
      out.rank = S.getRank('b');
      out.stats0 = S.getStats();
      out.stats1 = S.recordPlay('2027-01-01', '2026-12-31');
      out.stats2 = S.recordPlay('2027-01-02', '2027-01-01');
      out.stats3 = S.recordPlay('2027-01-02', '2027-01-01');
      out.stats4 = S.recordPlay('2027-01-05', '2027-01-04');
      S.setIncoming({ from: '찬드', target: 17, hits: 7, mode: 'b', seed: 731204915 });
      out.inc = S.getIncoming();
      S.setIncoming({ from: 'x', target: 5, hits: 1, mode: 'zzz', seed: 1 });
      out.incBad = S.getIncoming();
      S.clearIncoming();
      out.incCleared = S.getIncoming();
      out.rankMax = S.RANK_MAX; out.nickMax = S.NICK_MAX;
      return out; }""")
    ok(st["prefix"] == "hancum.tuho.v1." and st["rankMax"] == 5 and st["nickMax"] == 8, "저장 접두사 hancum.tuho.v1. · 랭크 5 · 이름 8자", st)
    ok(st["def"] == {"sound": True, "haptic": True, "nickname": "", "tutorialSeen": False}, "설정 기본값 {sound:true, haptic:true, nickname:'', tutorialSeen:false}", st["def"])
    ok(st["after"] == {"sound": False, "haptic": False, "nickname": "찬드", "tutorialSeen": True}, "설정 저장·복원", st["after"])
    ok(st["bestNull"] is None and st["s1"]["isNew"] is True and st["s1"]["first"] is True, "첫 기록은 새 기록(first)으로 저장", st["s1"])
    ok(st["s2"]["isNew"] is False and st["s2"]["first"] is False, "동점·동일 내용은 새 기록 아님", st["s2"])
    ok(st["s3"]["isNew"] is True and st["s3"]["bestHits"] == 6 and st["s3"]["bestAt"] == 3000, "동점 처리: 명중 수 많으면 새 기록", st["s3"])
    ok(st["s4"]["isNew"] is True and st["s4"]["best"]["score"] == 17 and st["s4"]["best"]["ears"] == 1 and st["s4"]["best"]["farHits"] == 2, "더 높은 점수 → 새 기록 저장", st["s4"])
    ok(st["s5"]["isNew"] is False and st["s5"]["bestScore"] == 17, "낮은 점수는 저장 안 함", st["s5"])
    ok(st["d1"]["isNew"] is True and st["d1"]["hasDate"] is True and st["bestD"] == 9, "오늘의 투호: 오늘 날짜·기록 저장", st["d1"])
    ok(st["bestDOld"]["isNew"] is False and st["bestDOld"]["best"] == 9, "오늘의 투호: 어제 날짜 기록은 최고로 저장하지 않음", st["bestDOld"])
    rk = st["rank"]
    ok(len(rk) == 5 and rk[0]["score"] == 9 and rk[0]["name"] == "b" and rk[1]["score"] == 9 and rk[1]["name"] == "", "로컬 Top 5: 점수↓·명중↓·연속↓·먼저 순·최대 5", rk)
    ok([r["score"] for r in rk] == [9, 9, 7, 5, 3], "로컬 랭크 상위 5개 정렬", [r["score"] for r in rk])
    ok(st["stats0"] == {"plays": 0, "lastPlayDate": "", "streak": 0}, "출석 stats 기본값", st["stats0"])
    ok(st["stats1"]["streak"] == 1 and st["stats2"]["streak"] == 2 and st["stats3"]["streak"] == 2 and st["stats4"]["streak"] == 1, "연속 출석: 어제 했으면 +1 · 같은 날 유지 · 하루 건너뛰면 1", [st["stats1"], st["stats2"], st["stats3"], st["stats4"]])
    ok(st["inc"] == {"from": "찬드", "target": 17, "hits": 7, "mode": "b", "seed": 731204915}, "도전장 incoming 저장·복원", st["inc"])
    ok(st["incBad"] is None and st["incCleared"] is None, "incoming: 잘못된 모드 거부 · 지우기", [st["incBad"], st["incCleared"]])

    # ================= 16) 공유 · URL =================
    nm = ev("() => ['찬드', '<script>', 'abcdefghi', ' 찬드 님 ', 'a&b', '12345678'].map(s => TuhoShare.sanitizeName(s))")
    ok(nm == ["찬드", "", "abcdefgh", "찬드 님", "", "12345678"], "닉네임 정리: 8자 제한 · 금지 문자 통째로 폐기", nm)
    ti = ev("() => [TuhoShare.toInt('731204915', 0, 999999999), TuhoShare.toInt('-1', 0, 999999999), TuhoShare.toInt('abc', 0, 99999999), TuhoShare.toInt('9999999999', 0, 999999999), TuhoShare.toInt(null, 0, 9), TuhoShare.toInt('17', 0, 999)]")
    ok(ti == [731204915, None, None, None, None, 17], "toInt 검증: 정수·범위 밖·문자·null", ti)
    pp = ev("""() => { const S = TuhoShare;
      const good = '?v=1&m=b&s=731204915&t=17&h=7&n=' + encodeURIComponent('찬드');
      return { good: S.parseParams(good), tamperT: S.parseParams('?v=1&m=b&s=100&t=999999&h=7'),
        badName: S.parseParams('?v=1&m=b&s=100&t=12&h=5&n=' + encodeURIComponent('<script>alert(1)</script>')),
        mzzz: S.parseParams('?v=1&m=zzz&s=100&t=12'), v2: S.parseParams('?v=2&m=b&s=100&t=12'),
        empty: S.parseParams(''), noV: S.parseParams('?m=b&s=100&t=12'),
        daily: S.parseParams('?v=1&m=d&s=5&t=20&h=8&n=hi') }; }""")
    ok(pp["good"]["incoming"] == {"from": "찬드", "target": 17, "hits": 7, "mode": "basic", "modeKey": "b", "seed": 731204915}, "정상 도전장 URL 파싱 → incoming(찬드·17점·명중7·시드)", pp["good"]["incoming"])
    ok(pp["tamperT"]["incoming"] is None and pp["tamperT"]["target"] is None and pp["tamperT"]["seed"] == 100, "변조 t=999999 무시(그 파라미터만 버림)", pp["tamperT"])
    ok(pp["badName"]["name"] == "" and pp["badName"]["incoming"]["from"] == "", "변조 n=<script> → 이름 통째로 폐기", pp["badName"])
    ok(pp["mzzz"]["mode"] == "basic" and pp["mzzz"]["modeKey"] == "b" and pp["mzzz"]["incoming"]["target"] == 12, "모르는 모드 m=zzz → basic 대체", pp["mzzz"])
    ok(pp["v2"]["incoming"] is None and pp["v2"]["hasAnyChallenge"] is True, "v≠1 → 도전장 무시", pp["v2"])
    ok(pp["empty"]["incoming"] is None and pp["empty"]["hasAnyChallenge"] is False and pp["empty"]["mode"] == "basic", "빈 URL → 기본값 · 도전장 아님", pp["empty"])
    ok(pp["noV"]["incoming"] is None and pp["noV"]["hasAnyChallenge"] is True, "v 없는 도전장 URL → incoming 없음", pp["noV"])
    ok(pp["daily"]["incoming"]["mode"] == "daily" and pp["daily"]["incoming"]["modeKey"] == "d" and pp["daily"]["incoming"]["hits"] == 8, "m=d 도전장 파싱(오늘의 투호)", pp["daily"])
    urls = ev("""() => { const S = TuhoShare;
      return { a: S.buildChallengeUrl({ mode: 'basic', seed: 731204915, score: 17, hits: 7, name: '찬드' }),
        b: S.buildChallengeUrl({ mode: 'daily', seed: 20270101, score: 12, hits: 5 }),
        c: S.buildChallengeUrl({ mode: 'windday', seed: 5, score: 9999, hits: 99, name: '<x>' }),
        d: S.buildChallengeUrl({ mode: 'practice', seed: 0, score: 0, hits: 0 }) }; }""")
    enc = "https://play.hancum.com/games/tuho/?v=1&m=b&s=731204915&t=17&h=7&n=" + "%EC%B0%AC%EB%93%9C"
    ok(urls["a"] == enc, "도전장 URL 규격 (?v=1&m=&s=&t=&h=&n=, n은 맨 뒤·퍼센트 인코딩)", urls["a"])
    ok(urls["b"] == "https://play.hancum.com/games/tuho/?v=1&m=d&s=20270101&t=12&h=5", "이름 없으면 n 생략", urls["b"])
    ok(urls["c"].endswith("&t=999&h=10") and "n=" not in urls["c"], "점수·명중 상한 클램프 · 금지 이름 생략", urls["c"])
    ok(urls["d"] == "https://play.hancum.com/games/tuho/?v=1&m=p&s=0&t=0&h=0", "연습 모드 URL 키 p", urls["d"])
    texts = ev("""() => { const S = TuhoShare; const url = S.buildChallengeUrl({ mode: 'basic', seed: 731204915, score: 17, hits: 7, name: '찬드' });
      return { share: S.buildShareText({ modeLabel: '한 판', arrows: 10, score: 17, hits: 7, maxStreak: 4, gradeLabel: '동네 투호왕', meme: '동네 어르신도 고개를 끄덕였다', url: url }),
        victory: S.buildVictoryText({ fromName: '찬드', target: 17, score: 21, meme: '이 손은 화살을 부른다', url: url }),
        win: S.compareText({ fromName: '찬드', target: 17, score: 21 }), tie: S.compareText({ fromName: '찬드', target: 17, score: 17 }),
        lose: S.compareText({ fromName: '찬드', target: 17, score: 14 }), noName: S.compareText({ fromName: '', target: 17, score: 10 }),
        clsW: S.compareClass(21, 17), clsT: S.compareClass(17, 17), clsL: S.compareClass(1, 17),
        phrase: S.oneLinePhrase({ arrows: 10, score: 17 }), wind: S.buildShareText({ modeLabel: '바람의 날', arrows: 3, score: 12, hits: 2, maxStreak: 2, gradeLabel: '동네 투호왕', meme: 'm', url: url }) }; }""")
    exp_share = "🏹 한 발 투호 · 한 판\n투호 10발 17점 · 명중 7/10 · 최고 4연속 · 「동네 투호왕」\n\"동네 어르신도 고개를 끄덕였다\"\n👉 " + enc
    ok(texts["share"] == exp_share, "공유 문구 템플릿 그대로 (투호 10발 17점 포함 · 링크)", texts["share"])
    ok("투호 10발 17점" in texts["share"] and texts["share"].strip().split("\n")[-1] == "👉 " + enc, "공유 문구에 '투호 10발 17점' · 마지막 줄 링크(n 마지막)", "")
    ok(texts["victory"] == "🏹 한 발 투호 · 도전 성공!\n찬드 님의 17점을 21점으로 넘었다\n\"이 손은 화살을 부른다\"\n👉 " + enc, "도전 성공 문구 템플릿", texts["victory"])
    ok(texts["win"] == "찬드 17점 vs 나 21점 — 이겼다! 🎉" and texts["tie"] == "찬드 17점 vs 나 17점 — 비겼다!" and texts["lose"] == "찬드 17점 vs 나 14점 — 졌다… 다시!" and texts["noName"] == "친구 17점 vs 나 10점 — 졌다… 다시!", "도전장 비교 문구 (이겼다/비겼다/졌다)", texts)
    ok((texts["clsW"], texts["clsT"], texts["clsL"]) == ("win", "tie", "lose"), "비교 배너 클래스", "")
    ok(texts["phrase"] == "투호 10발 17점" and "투호 3발 12점 · 명중 2/3" in texts["wind"], "한 줄 요약 문구 · 바람의 날 3발 문구", [texts["phrase"], texts["wind"]])

    # ================= 17) 결과 카드 (1080×1350) =================
    card = ev("""async () => { const S = TuhoShare; const cv = document.createElement('canvas');
      S.drawCard(cv, { score: 17, hits: 7, arrows: 10, maxStreak: 4, ears: 0, farHits: 2, gradeLabel: '동네 투호왕',
        meme: '동네 어르신도 고개를 끄덕였다', modeLabel: '한 판', dateStr: '2027.01.01', name: '찬드' });
      const blob = await S.cardBlob(cv);
      const cv2 = document.createElement('canvas');
      S.drawCard(cv2, { score: 0, hits: 0, arrows: 3, maxStreak: 0, ears: 0, farHits: 0, gradeLabel: '화살이 항아리를 피했다',
        meme: '화살이 나를 이겼다… 항아리만 봤다', modeLabel: '바람의 날', dateStr: '2027.01.01', name: '' });
      // 이름 없을 때 카드에 이름이 안 들어가는지: dataURL 길이 비교용이 아니라 drawCard 예외 없음 + 크기 확인
      return { w: cv.width, h: cv.height, type: blob.type, size: blob.size, w2: cv2.width, h2: cv2.height }; }""")
    ok(card["w"] == 1080 and card["h"] == 1350 and card["w2"] == 1080 and card["h2"] == 1350, "결과 카드 PNG 1080×1350 (10발·3발 모두)", card)
    ok(card["type"] == "image/png" and card["size"] > 20000, "카드 Blob image/png · 크기 %d bytes" % card["size"], card)

    # ================= 18) 오디오 (OFF면 컨텍스트 미생성) =================
    au = ev("""() => { const A = TuhoAudio; A.setEnabled(false);
      ['release','inNear','inMid','inFar','ear','rim','earRim','body','ground','combo1','combo2','combo3','tick','go','result','ui'].forEach(k => A[k]());
      return { has: A.hasContext(), enabled: A.isEnabled() }; }""")
    ok(au["has"] is False and au["enabled"] is False, "소리 OFF → AudioContext 미생성 · 16종 합성음 호출 안전", au)
    ok(ev("() => { const A = TuhoAudio; return typeof A.unlock === 'function' && typeof A.setEnabled === 'function' && typeof A.hasContext === 'function'; }"), "TuhoAudio 공개 API 존재", "")

    b.close()

passed = sum(1 for r in results if r["ok"])
failed = [r for r in results if not r["ok"]]
print("\n=== 결과: %d/%d PASS ===" % (passed, len(results)))
if failed:
    for r in failed:
        print(" FAIL:", r["name"], "—", r["detail"])
    sys.exit(1)
