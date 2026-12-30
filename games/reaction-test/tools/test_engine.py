#!/usr/bin/env python3
"""반응속도 테스트 규칙 엔진 단위 테스트 (Playwright Chromium 위에서 js/engine.js 실행)

사용: python3 games/reaction-test/tools/test_engine.py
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
    pg.add_script_tag(path=os.path.join(JS, "engine.js"))
    ev = pg.evaluate

    loaded = ev("() => ({ e: !!window.ReactionEngine, keys: Object.keys(window.ReactionEngine||{}).length })")
    ok(loaded["e"] and loaded["keys"] >= 25, "engine.js 로드 (window.ReactionEngine, %d개 내보내기)" % loaded["keys"], loaded)

    # ---------- 1) 상수 ----------
    consts = ev("""() => { const R = ReactionEngine; return { hbAvg: R.HB_AVG, hbMed: R.HB_MEDIAN, wmin: R.WAIT_MIN, wmax: R.WAIT_MAX,
        fmin: R.FALSE_MIN, smax: R.SLOW_MAX, trap: R.TRAP_HOLD }; }""")
    ok(consts["hbAvg"] == 284 and consts["hbMed"] == 273, "Human Benchmark 공개 평균 284ms · 중앙값 273ms", consts)
    ok(consts["wmin"] == 1500 and consts["wmax"] == 4500, "대기 시간 범위 1500~4500ms", consts)
    ok(consts["fmin"] == 100 and consts["smax"] == 2000 and consts["trap"] == 1200, "경계 상수: 부정출발 100ms · 이탈 2000ms · 함정 1200ms", consts)

    # ---------- 2) 대기 시간: crypto 난수 1500~4500 ----------
    w = ev("""() => {
      const R = ReactionEngine;
      const a = R.waitMs(() => 0), b = R.waitMs(() => 4294967295), c = R.waitMs(() => 2147483648);
      const many = []; for (let i = 0; i < 400; i++) many.push(R.waitMs());
      const min = Math.min(...many), max = Math.max(...many), avg = many.reduce((s, v) => s + v, 0) / many.length;
      const ints = many.every(v => Number.isInteger(v));
      const fromUnit = [R.waitMsFromUnit(0), R.waitMsFromUnit(0.5), R.waitMsFromUnit(0.999999), R.waitMsFromUnit(1)];
      const cryptoUsed = (() => { let n = 0; const orig = crypto.getRandomValues.bind(crypto);
        return typeof crypto.getRandomValues === 'function'; })();
      return { a, b, c, min, max, avg, ints, fromUnit, cryptoUsed };
    }""")
    ok(w["a"] == 1500 and w["b"] == 4500, "난수 최솟값→1500ms, 최댓값→4500ms (양 끝 포함)", w)
    ok(w["c"] == 3000 or (w["c"] >= 2999 and w["c"] <= 3001), "난수 중간값 → 약 3000ms", w["c"])
    ok(w["min"] >= 1500 and w["max"] <= 4500 and w["ints"], "실제 crypto 난수 400회 모두 1500~4500ms 정수 (min %d, max %d)" % (w["min"], w["max"]), w)
    ok(2600 <= w["avg"] <= 3400, "400회 평균 %.0fms ≈ 3000ms (고르게 분포)" % w["avg"], w["avg"])
    ok(w["fromUnit"] == [1500, 3000, 4500, 4500], "0~1 실수 변환도 1500~4500ms 범위", w["fromUnit"])

    # ---------- 3) 판정 경계: 100ms · 2000ms ----------
    cl = ev("""() => {
      const R = ReactionEngine;
      const vals = [0, 1, 50, 99, 99.999, 100, 100.001, 150, 500, 1999.999, 2000, 2000.001, 2001, 2500, 10000, -5, NaN, Infinity, null, 'abc'];
      const out = {}; for (const v of vals) out[String(v)] = R.classify(v);
      return { out, acc: [99, 100, 2000, 2001].map(v => R.isAccepted(v)) };
    }""")
    o = cl["out"]
    ok(o["99"] == "false" and o["99.999"] == "false" and o["0"] == "false" and o["-5"] == "false", "100ms 미만(99·99.999·0·음수) → 'false' 부정 출발", o)
    ok(o["100"] == "valid" and o["100.001"] == "valid", "경계값 100ms → 'valid' 정확히 인정", o)
    ok(o["150"] == "valid" and o["500"] == "valid" and o["1999.999"] == "valid", "100~2000ms 구간 → 'valid'", o)
    ok(o["2000"] == "valid" and o["2000.001"] == "slow" and o["2001"] == "slow", "경계값 2000ms는 유효 · 2000ms 초과는 'slow' 이탈", {k: o[k] for k in ["2000", "2000.001", "2001"]})
    ok(o["2500"] == "slow" and o["10000"] == "slow", "2000ms 초과(2500·10000) → 'slow'", o)
    ok(o["NaN"] == "invalid" and o["Infinity"] == "invalid" and o["null"] == "invalid" and o["abc"] == "invalid", "숫자가 아닌 값 → 'invalid'", o)
    ok(cl["acc"] == [False, True, True, False], "isAccepted: 99✕ · 100✓ · 2000✓ · 2001✕", cl["acc"])

    # ---------- 4) 통계: 평균 · 중앙값 · 최고 · 편차 ----------
    st = ev("""() => {
      const R = ReactionEngine;
      return {
        odd: R.stats([210, 230, 250]),
        even: R.stats([240, 200]),
        four: R.stats([300, 200, 400, 100]),
        one: R.stats([222]),
        empty: R.stats([]),
        dirty: R.stats([220, null, 240, NaN, undefined, 260]),
        sortedIn: (() => { const a = [300, 100, 200]; const s = R.stats(a); return { a, sorted: s.sorted }; })()
      };
    }""")
    odd = st["odd"]
    ok(odd["n"] == 3 and odd["mean"] == 230 and odd["median"] == 230 and odd["best"] == 210 and odd["worst"] == 250 and odd["spread"] == 40,
       "홀수 [210,230,250] → 평균 230 · 중앙값 230 · 최고 210 · 편차 폭 40", odd)
    ok(abs(odd["stdev"] - math.sqrt(800 / 3)) < 1e-9, "표준편차 sqrt(800/3) ≈ %.3f" % math.sqrt(800 / 3), odd["stdev"])
    ok(st["even"]["median"] == 220, "짝수 [240,200] → 중앙값 220 (가운데 둘 평균)", st["even"])
    ok(st["four"]["median"] == 250 and st["four"]["mean"] == 250 and st["four"]["best"] == 100, "짝수 4개 [300,200,400,100] → 중앙값 250 · 최고 100", st["four"])
    ok(st["one"]["median"] == 222 and st["one"]["mean"] == 222 and st["one"]["stdev"] == 0, "1개 → 중앙값=평균=222 · 표준편차 0", st["one"])
    ok(st["empty"]["n"] == 0 and st["empty"]["mean"] is None and st["empty"]["median"] is None, "빈 목록 → null 안전 처리", st["empty"])
    ok(st["dirty"]["n"] == 3 and st["dirty"]["mean"] == 240 and st["dirty"]["median"] == 240, "null·NaN·undefined는 통계에서 제외", st["dirty"])
    ok(st["sortedIn"]["a"] == [300, 100, 200] and st["sortedIn"]["sorted"] == [100, 200, 300], "stats는 원본 배열을 바꾸지 않음", st["sortedIn"])

    # ---------- 5) 5등급 경계 ----------
    gr = ev("""() => {
      const R = ReactionEngine;
      const vals = [100, 199, 199.9, 200, 249.9, 250, 299.9, 300, 349.9, 350, 500, null, NaN];
      const out = vals.map(v => { const g = R.grade(v); return g ? g.key : null; });
      return { out, table: R.GRADES.map(g => g.icon + ' ' + g.name + ' ' + g.desc) };
    }""")
    ok(gr["out"] == ["lightning", "lightning", "lightning", "fast", "fast", "avg", "avg", "slow", "slow", "cozy", "cozy", None, None],
       "등급 경계: <200 번개 · 200~249 빠름 · 250~299 평균 · 300~349 보통 · 350+ 여유", gr["out"])
    ok(gr["table"] == ["⚡ 번개 <200ms", "🚀 빠름 200~249ms", "😊 평균 250~299ms", "🐢 보통 300~349ms", "☕ 여유 350ms+"],
       "5등급 표 문구: ⚡ 번개 / 🚀 빠름 / 😊 평균 / 🐢 보통 / ☕ 여유", gr["table"])

    # ---------- 6) Human Benchmark 비교 ----------
    cmp_ = ev("""() => {
      const R = ReactionEngine;
      return { a: R.compare(214), b: R.compare(284), c: R.compare(300), ta: R.compareText(214), tb: R.compareText(284), tc: R.compareText(300),
               tn: R.compareText(null) };
    }""")
    ok(cmp_["a"]["avgDiff"] == -70 and cmp_["a"]["fasterThanAvg"] is True and cmp_["a"]["medianDiff"] == -59 and cmp_["a"]["fasterThanMedian"] is True,
       "214ms: 평균(284)보다 70ms 빠름 · 중앙값(273)보다 59ms 빠름", cmp_["a"])
    ok(cmp_["b"]["avgDiff"] == 0 and cmp_["b"]["fasterThanAvg"] is False, "284ms: 평균과 같음", cmp_["b"])
    ok("70ms 빨라요" in cmp_["ta"] and "284" in cmp_["ta"], "비교 문구(빠름): '평균 284ms보다 70ms 빨라요!'", cmp_["ta"])
    ok("똑같아요" in cmp_["tb"], "비교 문구(같음)", cmp_["tb"])
    ok("16ms 느려요" in cmp_["tc"], "비교 문구(느림): '평균 284ms보다 16ms 느려요'", cmp_["tc"])
    ok(cmp_["tn"] == "", "기록 없으면 빈 문구", cmp_["tn"])

    # ---------- 7) 함정 신호 판정 ----------
    tr = ev("""() => {
      const R = ReactionEngine;
      return { held: R.trapResult(null), zero: R.trapResult(0), mid: R.trapResult(1199), edge: R.trapResult(1200), late: R.trapResult(1500) };
    }""")
    ok(tr["held"]["ok"] is True and tr["held"]["why"] == "held", "함정 신호를 1.2초 동안 안 누르면 성공", tr["held"])
    ok(tr["zero"]["ok"] is False and tr["mid"]["ok"] is False, "1.2초 안에 누르면 실패 (0ms·1199ms)", tr)
    ok(tr["edge"]["ok"] is True and tr["late"]["ok"] is True, "경계 1200ms 이상은 성공 처리", tr["edge"])

    # ---------- 8) 신호등 3색 순서 ----------
    sq = ev("""() => {
      const R = ReactionEngine;
      let seed = 42;
      const lcg = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed; };
      const rnd = n => lcg() % n;
      const seqs = []; for (let i = 0; i < 60; i++) seqs.push(R.buildTrafficSequence(rnd, 5));
      const lens = new Set(seqs.map(s => s.length));
      const counts = seqs.map(s => R.countSeq(s));
      const allValid = seqs.every(s => s.every(x => x === 'green' || x === 'yellow' || x === 'blue'));
      const greensOk = counts.every(c => c.green === 3 && c.traps === 2);
      const bothColors = seqs.some(s => s.indexOf('yellow') >= 0) && seqs.some(s => s.indexOf('blue') >= 0);
      const posVariety = new Set(seqs.map(s => s.map((x, i) => x === 'green' ? i : -1).filter(i => i >= 0).join(','))).size;
      const seqs3 = []; for (let i = 0; i < 10; i++) seqs3.push(R.buildTrafficSequence(rnd, 3));
      const n3ok = seqs3.every(s => s.length === 3 && R.countSeq(s).traps === 1 && R.countSeq(s).green === 2);
      return { lens: [...lens], allValid, greensOk, bothColors, posVariety, n3ok,
               sample: seqs[0], firstDeterministic: (() => { let s2 = 7; const r2 = n => { s2 = (s2 * 1664525 + 1013904223) >>> 0; return s2 % n; };
                 return JSON.stringify(R.buildTrafficSequence(r2, 5)) === JSON.stringify(R.buildTrafficSequence((() => { let s3 = 7; return n => { s3 = (s3 * 1664525 + 1013904223) >>> 0; return s3 % n; }; })(), 5)); })() };
    }""")
    ok(sq["lens"] == [5] and sq["allValid"], "신호등 3색: 5회 모두 green/yellow/blue 중 하나", sq)
    ok(sq["greensOk"], "5회 = 초록불 3 + 함정 2 (60% 초록)", sq)
    ok(sq["bothColors"] and sq["posVariety"] >= 5, "노랑·파랑 함정 모두 등장 · 초록 위치도 여러 가지 (%d종)" % sq["posVariety"], sq)
    ok(sq["n3ok"], "3회 구성 시 초록 2 + 함정 1", sq["n3ok"])
    ok(sq["firstDeterministic"], "같은 난수 시드 → 같은 순서 (결정적)", sq["firstDeterministic"])

    # ---------- 9) 모드 정의 ----------
    md = ev("""() => { const M = ReactionEngine.MODES; return { keys: Object.keys(M), rounds: Object.keys(M).map(k => M[k].rounds),
        traps: Object.keys(M).map(k => M[k].traps), names: Object.keys(M).map(k => M[k].name) }; }""")
    ok(md["keys"] == ["basic", "speed", "endurance", "traffic"], "모드 4종: basic·speed·endurance·traffic", md["keys"])
    ok(md["rounds"] == [5, 3, 10, 5], "회차: 기본 5 · 스피드 3 · 지구력 10 · 신호등 3색 5", md["rounds"])
    ok(md["traps"] == [False, False, False, True], "신호등 3색만 함정(신호 3색) 모드", md["traps"])
    ok(md["names"] == ["기본 5회", "스피드 3회", "지구력 10회", "신호등 3색"], "모드 이름", md["names"])

    # ---------- 10) 공유 문구 · 날짜 ----------
    sh = ev("""() => {
      const R = ReactionEngine;
      const a = R.buildShareText({ mode: 'basic', modeName: '기본 5회', avg: 214.4, median: 208, best: 180, grade: R.grade(214.4) });
      const t = R.buildShareText({ mode: 'traffic', modeName: '신호등 3색', avg: 230, median: 225, best: 200, grade: R.grade(230), trapOk: 2, trapTotal: 2 });
      const d1 = R.kstDateStr(Date.parse('2026-12-30T00:00:00+09:00'));
      const d2 = R.kstDateStr(Date.parse('2026-12-29T14:59:59Z'));
      return { a, t, d1, d2 };
    }""")
    ok("평균 214ms" in sh["a"] and "중앙값 208ms" in sh["a"] and "최고 180ms" in sh["a"] and "빠름" in sh["a"] and "284ms" in sh["a"] and "reaction-test" in sh["a"],
       "공유 문구(기본): 평균·중앙값·최고·등급·284ms·링크 포함", sh["a"])
    ok("함정 신호 성공 2/2" in sh["t"] and "초록불 평균 230ms" in sh["t"], "공유 문구(신호등): 초록불 평균 + 함정 성공 2/2", sh["t"])
    ok(sh["d1"] == "2026-12-30" and sh["d2"] == "2026-12-29", "kstDateStr: KST 자정 기준 날짜", sh)

    b.close()

n_pass = sum(1 for r in results if r["ok"])
n_fail = len(results) - n_pass
print("\n== 반응속도 테스트 단위 테스트: %d PASS / %d FAIL (총 %d) ==" % (n_pass, n_fail, len(results)))
sys.exit(0 if n_fail == 0 else 1)
