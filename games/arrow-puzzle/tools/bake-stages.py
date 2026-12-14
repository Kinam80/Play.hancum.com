#!/usr/bin/env python3
"""화살표 퍼즐 4모드 × 100스테이지를 미리 빚어 js/stages-<모드>.js 로 저장한다.

  준비:  pip install playwright && playwright install chromium
  실행:  python3 tools/bake-stages.py                 (네 모드 1~100, 오래 걸린다)
         python3 tools/bake-stages.py easy           (한 모드)
         python3 tools/bake-stages.py hell 1 40      (한 모드·구간 — 나눠 돌릴 때)
         python3 tools/bake-stages.py --assemble     (빚어 둔 판으로 js 파일만 다시 쓰기)

  · 목표는 js/gen.js 의 APGen.specFor(mode, n) 이 정한다
    (화살표 수·열린 수·막힘 깊이·격자·화살표 길이).
  · 빚은 판은 tools/.bake-cache/<모드>.json 에 하나씩 쌓인다. 나눠 돌려도 이어서 쌓이고,
    구간을 다시 돌리면 그 구간만 새로 빚는다.
  · 앞 스테이지보다 화살표가 적게 나오면 목표를 앞 스테이지 수까지 올려,
    씨앗과 격자를 바꿔 가며 다시 빚는다 (스테이지가 뒤로 갈수록 화살표가 줄지 않게).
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
CACHE = os.path.join(HERE, ".bake-cache")
MODES = ["easy", "normal", "hard", "hell"]
LABEL = {"easy": ("이지", "Easy", "🟢"), "normal": ("노멀", "Normal", "🟡"),
         "hard": ("하드", "Hard", "🟠"), "hell": ("헬", "Hell", "🔴")}
TRIES = {"easy": 3, "normal": 3, "hard": 3, "hell": 3}
PAGE_EVERY = 6            # 이만큼 스테이지를 빚을 때마다 브라우저를 새로 띄운다 (메모리)

BAKE_JS = """
([mode, n, need, tries]) => {
  const A = window.APGen;
  const spec0 = A.specFor(mode, n);
  const target = Math.max(spec0.arrows, need | 0);
  const spec = Object.assign({}, spec0, { arrows: target });
  let best = null, bestScore = 1e9;

  function score(st, size) {
    const m = st.stats;
    return Math.abs(m.arrows - target) * 30
         + Math.max(0, m.free - (spec0.free + 3)) * 8
         + Math.abs(m.free - spec0.free) * 0.8
         + Math.abs(m.depth - spec0.depthTarget) * 0.25
         + (size !== spec0.size ? 1.5 : 0);
  }

  function sweep(sizes, attempts, seedJitters) {
    for (const dj of seedJitters) {
      for (const size of sizes) {
        if (size < 16 || size > spec0.size + 3) continue;
        for (let a = 0; a < attempts; a++) {
          let st;
          try { st = A.buildBenchmark(Object.assign({}, spec, { size: size, seed: spec.seed + dj }), a); }
          catch (e) { continue; }
          if (!st || !st.ok) continue;
          const sc = score(st, size);
          if (sc < bestScore) { bestScore = sc; best = st; }
          if (best.stats.arrows === target && best.stats.free <= spec0.free + 2) return true;
        }
      }
    }
    return false;
  }

  if (!sweep([spec.size, spec.size + 1, spec.size - 1, spec.size + 2], tries, [0])) {
    if (!best || best.stats.arrows < target) {
      /* 목표에 못 미쳤다 — 씨앗·격자를 바꿔 한 번 더 (열린 수·깊이는 조금 양보) */
      sweep([spec.size + 2, spec.size + 3, spec.size - 1, spec.size + 4], 2, [1, 2, 3, 5]);
    }
  }
  if (!best) return { n: n, fail: true };

  /* 화살촉 방향 불빀이식: 모든 화살표의 a.dir 이 마지막 한 걸음(머리-목) 방향과 같아야 한다.
     어기면 화면에 빈 곳을 가리키는 화살표가 그려지고 그것이 막히는 판이 된다 (2026-12-14). */
  const badDir = A.checkStage(best);
  if (badDir.length) {
    return { n: n, fail: true, why: 'dir≠head-neck', badDir: badDir.slice(0, 6), count: badDir.length };
  }

  const rec = A.encodeStage(best);
  const st2 = A.decodeStage(rec, spec0);
  const badDir2 = A.checkStage(st2);
  let same = st2.arrows.length === best.arrows.length && st2.w === best.w && st2.h === best.h;
  for (let i = 0; same && i < best.arrows.length; i++) {
    const a1 = best.arrows[i], a2 = st2.arrows[i];
    if (a1.cells.length !== a2.cells.length) { same = false; break; }
    for (let c = 0; c < a1.cells.length; c++) {
      if (a1.cells[c][0] !== a2.cells[c][0] || a1.cells[c][1] !== a2.cells[c][1]) { same = false; break; }
    }
    if (a1.dir[0] !== a2.dir[0] || a1.dir[1] !== a2.dir[1]) same = false;
  }
  const lens = best.arrows.map(a => a.cells.length);
  const sum = lens.reduce((s, v) => s + v, 0);
  return { n: n, rec: rec, shape: best.shape, size: best.w, arrows: best.stats.arrows,
           free: best.stats.free, depth: best.stats.depth, target: target,
           want: spec0.arrows, avgLen: Math.round(sum / (lens.length || 1) * 100) / 100,
           mask: best.mk.list.length, same: same, solvable: A.solvable(st2),
           badDir: badDir2.length };
}
"""

HEAD = """/* =====================================================================
   ARROW PUZZLE — {label} 모드 100스테이지 ({emoji} {label} 1~100)
   ---------------------------------------------------------------------
   tools/bake-stages.py 가 js/gen.js 의 APGen.specFor·buildBenchmark 로 미리 빚은 판이다.
   판 하나는 글자 한 줄 — [격자]/[모양]/[화살표…] 이고, 화살표 하나는
   [걸음 수][머리 x][머리 y][방향][뒤로 걷는 방향…] 을 62진 글자로 적었다.
   화살표 하나는 4~6칸짜리 꺾인 몸통이다(판이 36칸을 넘어도 되도록 62진).
   모든 판은 빚을 때 솔버 검사(solvable)를 통과했고, 글자로 풀어 원래 판과
   같은지 대조했다 — 손으로 고치지 말 것. 다시 빚으려면 tools/bake-stages.py.
   ===================================================================== */
window.AP_STAGES = window.AP_STAGES || {{}};
window.AP_STAGES.{mode} = [
"""


def cache_path(mode):
    return os.path.join(CACHE, mode + ".json")


def load_cache(mode):
    try:
        return json.load(open(cache_path(mode), encoding="utf-8"))
    except Exception:
        return {}


def save_cache(mode, rows):
    os.makedirs(CACHE, exist_ok=True)
    json.dump(rows, open(cache_path(mode), "w", encoding="utf-8"), ensure_ascii=False, indent=0)


def stage_rows(mode):
    rows = load_cache(mode)
    return [rows[str(n)] for n in range(1, 101) if str(n) in rows]


def open_page(b):
    pg = b.new_page()
    pg.goto("about:blank")
    pg.add_script_tag(path=GEN)
    return pg


def bake(p, mode, lo, hi):
    rows = load_cache(mode)
    bad = []
    browser = p.chromium.launch()
    pg = open_page(browser)
    opened = 0
    for n in range(lo, hi + 1):
        if opened >= PAGE_EVERY:
            pg.close()
            browser.close()
            browser = p.chromium.launch()
            pg = open_page(browser)
            opened = 0
        opened += 1
        prev = rows.get(str(n - 1))
        need = prev["arrows"] if prev else 0
        t0 = time.time()
        got = pg.evaluate(BAKE_JS, [mode, n, need, TRIES[mode]])
        if got.get("fail") or not got.get("same") or not got.get("solvable") or got.get("badDir"):
            print(f"  {mode} {n}  !! {got}", flush=True)
            bad.append(n)
            continue
        rows[str(n)] = got
        save_cache(mode, rows)
        fill = round(100 * got["avgLen"] * got["arrows"] / got["mask"]) if got["mask"] else 0
        print(f"  {mode} {n:3d}  {time.time() - t0:4.1f}s  화살표 {got['arrows']}"
              f"(목표 {got['want']}) 열린 {got['free']} 깊이 {got['depth']}"
              f" 칸 {got['size']}×{got['size']} 평균길이 {got['avgLen']}"
              f" {got['shape']} 빈칸 {fill}%", flush=True)
    pg.close()
    browser.close()
    return bad


def assemble(modes):
    ok = True
    for mode in modes:
        rows = stage_rows(mode)
        if len(rows) != 100:
            missing = [n for n in range(1, 101) if str(n) not in load_cache(mode)]
            print(f"  {mode}: {len(rows)}판뿐 — 빠진 스테이지 {missing[:10]}…")
            ok = False
            continue
        arrows = [r["arrows"] for r in rows]
        dips = [(i + 1, arrows[i], arrows[i + 1]) for i in range(99) if arrows[i + 1] < arrows[i]]
        if dips:
            print(f"  {mode}: 화살표 수가 줄어드는 구간 {dips}")
            ok = False
        lens = [r["avgLen"] for r in rows]
        label, en, emoji = LABEL[mode]
        body = HEAD.format(mode=mode, label=label, emoji=emoji)
        body += ",\n".join("  " + json.dumps(r["rec"], ensure_ascii=False) for r in rows)
        body += "\n];\n"
        path = os.path.join(OUT, f"stages-{mode}.js")
        open(path, "w", encoding="utf-8").write(body)
        print(f"  → {os.path.relpath(path, ROOT)}  {len(rows)}판 · "
              f"화살표 {arrows[0]}→{arrows[-1]} · "
              f"열린 {min(r['free'] for r in rows)}~{max(r['free'] for r in rows)} · "
              f"깊이 {min(r['depth'] for r in rows)}~{max(r['depth'] for r in rows)} · "
              f"평균 길이 {min(lens)}~{max(lens)}칸 · {os.path.getsize(path) // 1024}KB")
    return ok


def main():
    args = [a for a in sys.argv[1:]]
    if "--assemble" in args:
        raise SystemExit(0 if assemble(MODES) else 1)
    only = args[0] if args and not args[0].startswith("-") else None
    lo = int(args[1]) if len(args) > 1 else 1
    hi = int(args[2]) if len(args) > 2 else 100
    modes = [only] if only else MODES
    with sync_playwright() as p:
        bad = []
        for mode in modes:
            print(f"== {mode}", flush=True)
            bad += bake(p, mode, lo, hi)
    if bad:
        print("검사 실패:", bad)
        raise SystemExit(1)
    assemble(modes)


if __name__ == "__main__":
    main()
