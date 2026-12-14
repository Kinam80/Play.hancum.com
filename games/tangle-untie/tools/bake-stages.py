#!/usr/bin/env python3
"""꼬인 실 풀기 4모드 × 100스테이지를 미리 빚어 js/stages-<모드>.js 로 저장한다.

  실행:  python3 tools/bake-stages.py            (전체, 5~10분)
         python3 tools/bake-stages.py easy 1 100  (한 모드·구간만)
  준비:  pip install quickjs (없으면 자동 설치를 시도하지 않고 안내만 한다)

  · 목표는 js/gen.js 의 TUGen.specFor(mode, n) 이 정한다(실 수·교차 수·구멍 수·도형).
  · 빚은 판은 글자로 줄였다가(encode) 다시 풀어(decode) 구멍·실끝·활·제자리가
    그대로인지, 0교차 배치로 반드시 풀리는지(solvable), 교차 수가 목표 범위 안인지
    스스로 검사하고 하나라도 어긋나면 저장하지 않는다.
  · 실 수·구멍 수는 모드 안에서 줄지 않아야 한다(자동 검사).

  판 하나는 JSON 한 줄이다.
    {n, c:교차수, s:도형, p:"구멍 x,y,…", e:"지금 실끝 자리…", t:"제자리…", b:"활"}
"""
import json, os, sys, time

try:
    import quickjs
except ImportError:
    sys.exit("quickjs 가 필요합니다:  pip install quickjs")

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)                       # games/tangle-untie
ROOT = os.path.dirname(os.path.dirname(GAME))      # 저장소 뿌리
GEN = os.path.join(GAME, "js", "gen.js")
OUT = os.path.join(GAME, "js")
MODES = ["easy", "normal", "hard", "hell"]
LABEL = {"easy": ("이지", "🟢"), "normal": ("노멀", "🟡"),
         "hard": ("하드", "🟠"), "hell": ("헬", "🔴")}
ATTEMPTS = 4

BAKE = """
(function (mode, list, attempts) {
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var n = list[i];
    var spec = TUGen.specFor(mode, n);
    var rec = null, stats = null;
    for (var a = 0; a < attempts && !rec; a++) {
      var r = TUGen.build(spec, a);
      if (!r.ok) continue;
      rec = TUGen.encode(r.stage);
      stats = r.stats;
    }
    if (!rec) { out.push({ n: n, fail: true }); continue; }
    /* 검사 — 글자로 풀어 다시 재 본다 */
    var st = TUGen.decode(JSON.parse(JSON.stringify(rec)));
    var again = TUGen.countCross(st.ends, st.pegs, st.bows).total;
    out.push({
      n: n, rec: rec,
      want: [spec.crossMin, spec.crossMax], got: again, baked: rec.c,
      ropes: spec.ropes, pegs: st.pegs.length, shape: spec.shape,
      gapMin: Math.round(TUGen.minPegGap(st.pegs)),
      solvable: TUGen.solvable(st),
      endsOk: st.ends.slice().sort().join() === st.target.slice().sort().join(),
      stats: stats
    });
  }
  return JSON.stringify(out);
})
"""

HEAD = """/* =====================================================================
   TANGLE UNTIE — 꼬인 실 풀기 · {label} 모드 100스테이지 ({emoji} {label} 1~100)
   ---------------------------------------------------------------------
   tools/bake-stages.py 가 js/gen.js 로 미리 빚은 판이다. 손으로 고치지 말 것.
   판 하나는 JSON 한 줄 —
     n 번호 · c 교차 수 · s 도형 · p 구멍 좌표(0~1000) · e 지금 실끝 자리
     · t 제자리(0교차 배치) · b 실마다의 활
   빚을 때마다 글자로 풀어 구멍·실끝·제자리·활이 그대로인지, 0교차 배치로
   반드시 풀리는지, 교차 수가 그 단계의 목표 범위 안인지 검사했다.
   다시 빚으려면 python3 tools/bake-stages.py.
   ===================================================================== */
window.TU_STAGES = window.TU_STAGES || {{}};
window.TU_STAGES.{mode} = [
"""


def bake_mode(ctx, mode, lo, hi):
    t0 = time.time()
    rows = json.loads(ctx.eval(f"({BAKE})({json.dumps(mode)}, {json.dumps(list(range(lo, hi + 1)))}, {ATTEMPTS})"))
    bad = [r for r in rows if r.get("fail") or not r.get("solvable") or not r.get("endsOk")
           or not (r["want"][0] <= r["got"] <= r["want"][1])]
    print(f"  {mode} {lo}–{hi}  {time.time() - t0:.0f}s  교차 {[r.get('got') for r in rows]}", flush=True)
    if bad:
        for r in bad[:4]:
            print("    !!", json.dumps({k: r.get(k) for k in ("n", "fail", "got", "want", "solvable", "endsOk")},
                                        ensure_ascii=False), flush=True)
        raise SystemExit("검사 실패 — 저장하지 않는다")
    return rows


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    lo = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    hi = int(sys.argv[3]) if len(sys.argv) > 3 else 100
    modes = [only] if only else MODES

    ctx = quickjs.Context()
    ctx.eval(open(GEN, encoding="utf-8").read())

    for mode in modes:
        t0 = time.time()
        rows = bake_mode(ctx, mode, lo, hi)
        rows.sort(key=lambda r: r["n"])

        ropes = [r["ropes"] for r in rows]
        pegs = [r["pegs"] for r in rows]
        gaps = [r["pegs"] - r["ropes"] * 2 for r in rows]
        if any(ropes[i] > ropes[i + 1] for i in range(len(ropes) - 1)):
            raise SystemExit(f"{mode}: 실 수가 줄어드는 구간이 있다 {ropes}")
        if any(gaps[i] < gaps[i + 1] for i in range(len(gaps) - 1)):
            raise SystemExit(f"{mode}: 빈 구멍이 늘어나는 구간이 있다 {gaps}")
        if any(pegs[i] < 2 * ropes[i] + 1 for i in range(len(pegs))):
            raise SystemExit(f"{mode}: 빈 구멍이 하나도 없는 판이 있다")

        label, emoji = LABEL[mode]
        body = HEAD.format(mode=mode, label=label, emoji=emoji)
        body += ",\n".join("  " + json.dumps(r["rec"], ensure_ascii=False, separators=(",", ":"))
                           for r in rows)
        body += "\n];\n"
        path = os.path.join(OUT, f"stages-{mode}.js")
        with open(path, "w", encoding="utf-8") as f:
            f.write(body)
        cross = [r["got"] for r in rows]
        print(f"  → {os.path.relpath(path, ROOT)}  {len(rows)}판 · 실 {ropes[0]}→{ropes[-1]} · "
              f"구멍 {pegs[0]}→{pegs[-1]}(빈자리 {gaps[0]}→{gaps[-1]}) · "
              f"교차 {cross[0]}→{cross[-1]} · {os.path.getsize(path) // 1024}KB · "
              f"{time.time() - t0:.0f}s", flush=True)


if __name__ == "__main__":
    main()
