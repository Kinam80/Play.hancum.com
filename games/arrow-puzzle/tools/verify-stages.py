#!/usr/bin/env python3
"""화살표 퍼즐 400스테이지(네 모드 × 100)와 난이도 기준 판(samples-data.js)을 검사한다.

  실행:  python3 tools/verify-stages.py

  검사 항목 (판 하나라도 어긋나면 exit 1)
    · 불변식  : 모든 화살표의 a.dir 이 마지막 한 걸음(머리 - 목) 방향과 같다
                — 화살촉이 가리키는 쪽과 실제로 나가는 쪽이 갈라지면 안 된다 (2026-12-14 버그)
    · 풀림    : solvable() — 열린 화살표를 순서대로 빼면 전부 빠진다
    · 화살표 수: 모드 안에서 1 → 100 스테이지 동안 한 번도 줄지 않는다
    · 판 모양 : 화살표 칸이 모두 판(모양) 안쪽이고 서로 겹치지 않는다
"""
import os, sys
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
MODES = ["easy", "normal", "hard", "hell"]
LABEL = {"easy": "이지", "normal": "노멀", "hard": "하드", "hell": "헬"}

CHECK = """
(modes) => {
  const A = window.APGen;
  const out = { ok: true, modes: {}, problems: [] };
  for (const mode of modes) {
    const list = window.AP_STAGES[mode] || [];
    const row = { n: list.length, arrows: [], free: [], depth: [], size: [], badDir: 0, unsolved: [], dips: [], overlap: 0 };
    let prev = 0;
    for (let i = 0; i < list.length; i++) {
      const spec = A.specFor(mode, i + 1);
      let st;
      try { st = A.decodeStage(list[i], spec); } catch (e) { out.ok = false; out.problems.push(mode + ' ' + (i + 1) + ' decode: ' + e); continue; }
      const bad = A.checkStage(st);
      row.badDir += bad.length;
      if (bad.length) { out.ok = false; out.problems.push(mode + ' ' + (i + 1) + ' dir≠head-neck: ' + bad.slice(0, 5)); }
      if (!A.solvable(st)) { row.unsolved.push(i + 1); out.ok = false; out.problems.push(mode + ' ' + (i + 1) + ' unsolvable'); }
      // 칸이 모양 안쪽인지 · 겹치지 않는지
      const seen = new Set();
      for (const a of st.arrows) {
        for (const c of a.cells) {
          const k = c[1] * st.w + c[0];
          if (!st.mask[k]) { row.overlap++; out.ok = false; out.problems.push(mode + ' ' + (i + 1) + ' cell outside mask'); }
          if (seen.has(k)) { row.overlap++; out.ok = false; out.problems.push(mode + ' ' + (i + 1) + ' cell overlap'); }
          seen.add(k);
        }
      }
      row.arrows.push(st.stats.arrows); row.free.push(st.stats.free);
      row.depth.push(st.stats.depth); row.size.push(st.w);
      if (i > 0 && st.stats.arrows < prev) { row.dips.push([i, prev, st.stats.arrows]); out.ok = false; }
      prev = st.stats.arrows;
    }
    out.modes[mode] = row;
  }
  // 난이도 기준 판(samples-data.js)은 아래 SAMPLES_CHECK 에서 따로 본다
  return out;
}
"""

SAMPLES_CHECK = """
() => {
  const A = window.APGen, out = [];
  if (!window.AP_SAMPLES) return out;
  for (const smp of window.AP_SAMPLES) {
    let rec, st, bad = [], solv = false, err = null;
    try {
      rec = A.encodeStage({ w: smp.w, shape: smp.shape, arrows: smp.arrows });
      st = A.decodeStage(rec, smp.spec || { n: 0, mode: 'easy', maxLen: 6, kinds: {} });
      bad = A.checkStage(st);
      solv = A.solvable(st);
    } catch (e) { err = String(e); }
    out.push({ key: smp.key, arrows: smp.arrows.length, badDir: bad.length, solvable: solv, err: err });
  }
  return out;
}
"""

def main():
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page()
        pg.goto("about:blank")
        pg.add_script_tag(path=os.path.join(GAME, "js", "gen.js"))
        for m in MODES:
            pg.add_script_tag(path=os.path.join(GAME, "js", f"stages-{m}.js"))
        res = pg.evaluate(CHECK, MODES)
        samples = pg.evaluate(SAMPLES_CHECK)
        b.close()

    total = 0
    print("모드   판   화살표        처음 열린    깊이      크기       dir 불일치  풀림")
    for m in MODES:
        r = res["modes"].get(m, {})
        if r.get("n", 0) != 100:
            res["ok"] = False
            res["problems"].append(f"{m}: {r.get('n', 0)}판뿐")
        total += r.get("n", 0)
        print(f'{LABEL[m]:5s} {r.get("n",0):3d}  {min(r["arrows"])}→{max(r["arrows"])}      '
              f'{min(r["free"])}~{max(r["free"])}       {min(r["depth"])}~{max(r["depth"])}     '
              f'{min(r["size"])}~{max(r["size"])}     {r["badDir"]:6d}     '
              f'{"실패 " + str(r["unsolved"][:5]) if r["unsolved"] else "전부 풀림"}')
    if samples:
        for s in samples:
            print(f'샘플 {s["key"]:6s} 화살표 {s["arrows"]:3d}  dir 불일치 {s["badDir"]}  {"풀림" if s["solvable"] else "안 풀림"}')
            if s["badDir"] or not s["solvable"]:
                res["ok"] = False
    print()
    print(f'합계 {total}판 / 400 · dir 불일치 {"0" if res["ok"] and all(res["modes"][m]["badDir"] == 0 for m in MODES) else "있음"}')
    if res["problems"]:
        print("문제:", res["problems"][:12])
    print("검사 통과" if res["ok"] else "검사 실패")
    return 0 if res["ok"] else 1

if __name__ == "__main__":
    sys.exit(main())
