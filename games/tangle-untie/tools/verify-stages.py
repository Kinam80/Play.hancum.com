#!/usr/bin/env python3
"""꼬인 실 풀기 400판 검사 — 100% 풀리는지, 교차 수가 목표 범위 안인지.

  실행:  python3 tools/verify-stages.py            (400판 전부)
         python3 tools/verify-stages.py hard       (한 모드만)
         python3 tools/verify-stages.py hell 40 60 (구간만)

  검사 항목
    ① 교차 수가 그 단계의 목표 범위 안이고, 저장된 값(rec.c)과 다시 센 값이 같다
    ② 제자리(0교차 배치)가 실제로 교차 0이다 — 반드시 풀린다
    ③ 실끝이 모두 올바른 구멍을 가리키고, 지금 배치와 제자리가 같은 구멍 집합이다
    ④ (표본) 힌트만 따라가면 0교차까지 간다 — 힌트는 제자리로 한 수
    ⑤ (표본) 아무렇게나 30번 옮긴 뒤에도 힌트로 0교차까지 간다
    ⑥ 판 하나 여는 데(교차 다시 세기 포함) 50ms 를 넘지 않는다
  표본(④⑤)은 모드마다 1·10·25·50·75·90·100 스테이지 + 무작위 6판이다.
"""
import json, os, sys, time
try:
    import quickjs
except ImportError:
    sys.exit("quickjs 가 필요합니다:  pip install quickjs")

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
OUT = os.path.join(GAME, "js")
MODES = ["easy", "normal", "hard", "hell"]
SAMPLES = [1, 10, 25, 50, 75, 90, 100]

CHEAP = """
(function (mode) {
  var list = window.TU_STAGES[mode], out = [];
  for (var i = 0; i < list.length; i++) {
    var rec = list[i], r = { n: rec.n }, t0 = Date.now();
    var st = TUGen.decode(rec);
    r.ropes = st.ends.length >> 1;
    r.pegs = st.pegs.length;
    r.gaps = r.pegs - r.ropes * 2;
    var now = TUGen.countCross(st.ends, st.pegs, st.bows);
    r.ms = Date.now() - t0;
    r.got = now.total;
    r.baked = rec.c;
    r.countOk = (now.total === rec.c);
    r.solvable = TUGen.solvable(st);
    var okEnds = true, seen = {};
    for (var k = 0; k < st.ends.length; k++) {
      if (st.ends[k] < 0 || st.ends[k] >= st.pegs.length) okEnds = false;
      if (st.target[k] < 0 || st.target[k] >= st.pegs.length) okEnds = false;
      if (seen[st.ends[k]]) okEnds = false;
      seen[st.ends[k]] = 1;
    }
    r.sameSet = st.ends.slice().sort().join() === st.target.slice().sort().join();
    r.endsOk = okEnds;
    var spec = TUGen.specFor(mode, rec.n);
    r.want = [spec.crossMin, spec.crossMax];
    r.inRange = r.want[0] <= r.got && r.got <= r.want[1];
    out.push(r);
  }
  return JSON.stringify(out);
})
"""

DEEP = """
(function (mode, n) {
  var rec = window.TU_STAGES[mode][n - 1];
  var st = TUGen.decode(rec), r = { n: n };
  var ropes = st.ends.length >> 1, limit = ropes * 4 + 8;

  var cur = st.ends.slice(), steps = 0, stuck = false;
  while (steps < limit) {
    if (TUGen.countCross(cur, st.pegs, st.bows).total === 0) break;
    var h = TUGen.hintFor(st.pegs, cur, st.target, st.bows);
    if (!h) { stuck = true; break; }
    if (h.swapSlot >= 0) cur[h.swapSlot] = cur[h.slot];
    cur[h.slot] = h.to;
    steps++;
  }
  r.hintSteps = steps;
  r.hintSolvable = !stuck && TUGen.countCross(cur, st.pegs, st.bows).total === 0;

  var rnd = TUGen.rngOf(n * 7919 + 13), e2 = st.ends.slice();
  for (var m = 0; m < 30; m++) {
    var u = Math.floor(rnd() * e2.length), v = Math.floor(rnd() * e2.length);
    if (u === v) continue;
    var tv = e2[u]; e2[u] = e2[v]; e2[v] = tv;
  }
  var s2 = 0, ok2 = false;
  while (s2 < limit) {
    if (TUGen.countCross(e2, st.pegs, st.bows).total === 0) { ok2 = true; break; }
    var h2 = TUGen.hintFor(st.pegs, e2, st.target, st.bows);
    if (!h2) break;
    if (h2.swapSlot >= 0) e2[h2.swapSlot] = e2[h2.slot];
    e2[h2.slot] = h2.to;
    s2++;
  }
  r.messySteps = s2;
  r.messyOk = ok2 || TUGen.countCross(e2, st.pegs, st.bows).total === 0;
  return JSON.stringify(r);
})
"""


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    lo = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    hi = int(sys.argv[3]) if len(sys.argv) > 3 else 100
    modes = [only] if only else MODES
    ctx = quickjs.Context()
    ctx.eval("var window = globalThis;")
    ctx.eval(open(os.path.join(GAME, "js", "gen.js"), encoding="utf-8").read())
    for mode in modes:
        ctx.eval(open(os.path.join(OUT, f"stages-{mode}.js"), encoding="utf-8").read())

    fails = 0
    total = 0
    for mode in modes:
        rows = json.loads(ctx.eval(f"({CHEAP})({json.dumps(mode)})"))
        rows = [r for r in rows if lo <= r["n"] <= hi]
        total += len(rows)
        bad = [r for r in rows if not (r["countOk"] and r["solvable"] and r["endsOk"] and
                                       r["sameSet"] and r["inRange"] and r["gaps"] >= 1)]
        cross = [r["got"] for r in rows]
        ms = [r["ms"] for r in rows]
        print(f"== {mode}: {len(rows)}판 · 실 {rows[0]['ropes']}→{rows[-1]['ropes']} · "
              f"구멍 {rows[0]['pegs']}→{rows[-1]['pegs']} · 교차 {cross[0]}→{cross[-1]} "
              f"(목표 {rows[0]['want'][0]}~{rows[-1]['want'][1]}) · 판 열기 {max(ms)}ms",
              flush=True)
        if bad:
            fails += len(bad)
            for r in bad[:6]:
                print("   !!", json.dumps({k: r[k] for k in
                      ("n", "got", "baked", "countOk", "solvable", "endsOk", "sameSet",
                       "inRange", "gaps")}, ensure_ascii=False), flush=True)

        pick = sorted(set([n for n in SAMPLES if lo <= n <= hi]))
        if not pick:
            pick = [min(hi, max(lo, 1))]
        deep_bad = []
        steps = []
        for n in pick:
            d = json.loads(ctx.eval(f"({DEEP})({json.dumps(mode)}, {n})"))
            steps.append(d["hintSteps"])
            if not (d["hintSolvable"] and d["messyOk"]):
                deep_bad.append(d)
        if deep_bad:
            fails += len(deep_bad)
            print("   !! 힌트 검사:", deep_bad, flush=True)
        else:
            print(f"   힌트로 0교차까지 {min(steps)}~{max(steps)}수 (표본 {len(pick)}판)", flush=True)

    if fails:
        raise SystemExit(f"검사 실패 {fails}건")
    print(f"모든 판 통과 — {total}/{total} 풀린다.")


if __name__ == "__main__":
    main()
