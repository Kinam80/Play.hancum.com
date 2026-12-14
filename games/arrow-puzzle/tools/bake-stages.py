#!/usr/bin/env python3
"""화살표 퍼즐 4모드 × 100스테이지를 미리 빚어 js/stages-<모드>.js 로 저장한다.

  준비:  pip install playwright && playwright install chromium
  실행:  python3 tools/bake-stages.py            (약 15분)
         python3 tools/bake-stages.py easy 1 100  (한 모드·구간만)

  · 목표는 js/gen.js 의 APGen.specFor(mode, n) 이 정한다 (화살표 수·열린 수·깊이·격자).
  · 격자를 기준값·+1 이 바꿔 가며 여러 번 빚고, 목표에 가장 가까운 판을 고른다.
    열린 화살표가 목표보다 많아지면 판이 쉬워지므로 크게 깎는다.
  · 고른 판을 글자로 줄여(encodeStage) 다시 풀어(decodeStage) 원래 판과 같은지,
    풀리는지(solvable) 확인한 것만 저장한다.
"""
import json, os, sys, time
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)                      # games/arrow-puzzle
ROOT = os.path.dirname(os.path.dirname(GAME))     # 저장소 뿌리
GEN = os.path.join(GAME, "js", "gen.js")
OUT = os.path.join(GAME, "js")
MODES = ["easy", "normal", "hard", "hell"]
LABEL = {"easy": ("이지", "Easy", "🟢"), "normal": ("노멀", "Normal", "🟡"),
         "hard": ("하드", "Hard", "🟠"), "hell": ("헬", "Hell", "🔴")}
TRIES = {"easy": 4, "normal": 4, "hard": 3, "hell": 3}

BAKE_JS = """
([mode, stages, tries]) => {
  const out = [];
  for (const n of stages) {
    const spec = APGen.specFor(mode, n);
    const sizes = [spec.size, spec.size + 1, spec.size - 1];
    let best = null, bestScore = 1e9;
    for (const size of sizes) {
      if (size < 16 || size > 34) continue;
      for (let a = 0; a < tries; a++) {
        const sp = Object.assign({}, spec, { size: size });
        const st = APGen.buildBenchmark(sp, a);
        if (!st.ok) continue;
        const m = st.stats;
        const sc = Math.abs(m.arrows - spec.arrows) * 25
                 + Math.max(0, m.free - (spec.free + 1)) * 25
                 + Math.abs(m.free - spec.free) * 1.5
                 + Math.abs(m.depth - spec.depthTarget) * 0.3
                 + (m.arrows < spec.arrows ? 5 : 0)
                 + (size !== spec.size ? 1.5 : 0);
        if (sc < bestScore) { bestScore = sc; best = st; }
        if (m.arrows === spec.arrows && m.free <= spec.free + 1 &&
            Math.abs(m.depth - spec.depthTarget) <= 6) break;
      }
      if (best && best.stats.arrows === spec.arrows && best.stats.free <= spec.free + 1) break;
    }
    if (!best) { out.push({ n, fail: true }); continue; }
    const rec = APGen.encodeStage(best);
    const st2 = APGen.decodeStage(rec, spec);
    let same = st2.arrows.length === best.arrows.length && st2.w === best.w;
    for (let i = 0; same && i < best.arrows.length; i++) {
      const a1 = best.arrows[i], a2 = st2.arrows[i];
      if (a1.cells.length !== a2.cells.length) { same = false; break; }
      for (let c = 0; c < a1.cells.length; c++) {
        if (a1.cells[c][0] !== a2.cells[c][0] || a1.cells[c][1] !== a2.cells[c][1]) { same = false; break; }
      }
      if (a1.dir[0] !== a2.dir[0] || a1.dir[1] !== a2.dir[1]) same = false;
    }
    out.push({ n, rec, shape: best.shape, size: best.w, arrows: best.stats.arrows,
               free: best.stats.free, depth: best.stats.depth,
               same, solvable: APGen.solvable(st2), target: spec.arrows });
  }
  return out;
}
"""

HEAD = """/* =====================================================================
   ARROW PUZZLE — {label} 모드 100스테이지 ({emoji} {label} 1~100)
   ---------------------------------------------------------------------
   tools/bake-stages.py 가 js/gen.js 의 APGen.specFor·buildBenchmark 로 미리 빚은 판이다.
   판 하나는 글자 한 줄 — [격자]/[모양]/[화살표…] 이고, 화살표 하나는
   [걸음 수][머리 x][머리 y][방향][뒤로 걷는 방향…] 을 36진 글자로 적었다.
   모든 판은 빚을 때 솔버 검사(solvable)를 통과했고, 글자로 풀어 원래 판과
   같은지 대조했다 — 손으로 고치지 말 것. 다시 빚으려면 tools/bake-stages.py.
   ===================================================================== */
window.AP_STAGES = window.AP_STAGES || {{}};
window.AP_STAGES.{mode} = [
"""


def bake(pg, mode, stages):
    rows, step = [], 3 if mode in ("hard", "hell") else 6
    for i in range(0, len(stages), step):
        chunk = stages[i:i + step]
        t0 = time.time()
        got = pg.evaluate(BAKE_JS, [mode, chunk, TRIES[mode]])
        rows.extend(got)
        bad = [r for r in got if r.get("fail") or not r.get("same") or not r.get("solvable")]
        print(f"  {mode} {chunk[0]}–{chunk[-1]} {time.time() - t0:.0f}s "
              f"arrows={[r.get('arrows') for r in got]} free={[r.get('free') for r in got]}"
              + (f"  !! {bad}" if bad else ""), flush=True)
    return rows


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    lo = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    hi = int(sys.argv[3]) if len(sys.argv) > 3 else 100
    modes = [only] if only else MODES
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page()
        pg.goto("about:blank")
        pg.add_script_tag(path=GEN)
        for mode in modes:
            print(f"== {mode}")
            rows = bake(pg, mode, list(range(lo, hi + 1)))
            rows.sort(key=lambda r: r["n"])
            bad = [r for r in rows if r.get("fail") or not r.get("same") or not r.get("solvable")]
            if bad:
                print("  검사 실패:", bad[:5])
                raise SystemExit(1)
            arrows = [r["arrows"] for r in rows]
            if any(arrows[i] > arrows[i + 1] for i in range(len(arrows) - 1)):
                print("  화살표 수가 줄어드는 구간이 있다:", arrows)
                raise SystemExit(1)
            label, en, emoji = LABEL[mode]
            body = HEAD.format(mode=mode, label=label, emoji=emoji)
            body += ",\n".join("  " + json.dumps(r, ensure_ascii=False) for r in rows)
            body += "\n];\n"
            path = os.path.join(OUT, f"stages-{mode}.js")
            open(path, "w", encoding="utf-8").write(body)
            print(f"  → {os.path.relpath(path, ROOT)}  {len(rows)}판 · "
                  f"화살표 {arrows[0]}→{arrows[-1]} · "
                  f"열린 {min(r['free'] for r in rows)}~{max(r['free'] for r in rows)} · "
                  f"{os.path.getsize(path) // 1024}KB")
        b.close()


if __name__ == "__main__":
    main()
