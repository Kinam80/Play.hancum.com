#!/usr/bin/env python3
"""CAR OUT — 네 모드 400판을 미리 빚어 모드별 파일로 쓴다.

  js/stages-easy.js · js/stages-normal.js · js/stages-hard.js · js/stages-hell.js
  (한 파일에 100판. 화면은 쓰는 모드의 파일만 그때 불러온다.)

빌드할 때 한 번만 돌린다(화면에서는 글자만 풀어 쓴다).
빚은 판은 그 자리에서 바로 검사한다.

  · CarOutGen.analyze() 로 100% 다 빠지는지 (벗겨 보기)
  · 글자로 줄였다가 되살렸을 때 판이 똑같은지 (encode → decode)
  · 목표(차 수 · 열린 차 수 · 깊이)에 맞게 빚어졌는지
  · 모드 안에서 차 수가 줄지 않는지

  python3 games/car-out/tools/bake-stages.py                (모든 모드)
  python3 games/car-out/tools/bake-stages.py --mode hell    (한 모드만)
  python3 games/car-out/tools/bake-stages.py --tries 40     (더 골라서)
"""
import argparse
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
GEN = os.path.join(GAME, "js", "gen.js")

ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

MODES = [
    ("easy", "쉬움"),
    ("normal", "노멀"),
    ("hard", "하드"),
    ("hell", "헬"),
]

HEADER = """/* =====================================================================
   CAR OUT — 주차장 탈출 · {mode_label} {total}판 (stages-{mode}.js)
   ---------------------------------------------------------------------
   tools/bake-stages.py 가 만든 파일이다. 손으로 고치지 않는다.
   cars: [r, c, 길이, 방향(0=위 1=아래 2=왼 3=오), 차종, 색]
   판은 '거꾸로 놓기'로 빚었으므로 놓인 역순으로 빼면 반드시 다 빠진다.
   ===================================================================== */
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tries", type=int, default=60)
    ap.add_argument("--salts", type=int, default=20, help="씨앗을 몇 번 바꿔 볼지")
    ap.add_argument("--mode", default=None, help="easy/normal/hard/hell 중 하나만")
    ap.add_argument("--dry", action="store_true", help="파일을 쓰지 않고 성적만 본다")
    args = ap.parse_args()

    modes = [m for m in MODES if (args.mode is None or m[0] == args.mode)]
    if not modes:
        print("그런 모드가 없다:", args.mode)
        return 2

    t_all = time.time()
    results = {}
    with sync_playwright() as p:
        b = p.chromium.launch(env={**os.environ, **ENV})
        pg = b.new_page()
        pg.goto("about:blank")
        pg.add_script_tag(path=GEN)

        for mode, label in modes:
            t0 = time.time()
            data = pg.evaluate(
                """([mode, tries, salts]) => {
                  const out = [];
                  const SALTS = salts;
                  const used = new Set();

                  /* 판의 '모양' 서명 — 회전 4가지 × 좌우 뒤집기 2가지(8가지)를
                     모두 해 보고 가장 작은 글자열을 고른다. 두 판의 서명이 같으면
                     자리를 돌리거나 뒤집어서 겹치는 같은 판이다. (차종·색은 뺀다) */
                  function canon(st) {
                    const ROT = [3, 2, 0, 1];   /* 시계 90°: 위→오, 아래→왼, 왼→위, 오→아래 */
                    const FLIP = [0, 1, 3, 2];  /* 좌우 뒤집기: 왼↔오 */
                    let minSig = null;
                    for (let f = 0; f < 2; f++) {
                      for (let r = 0; r < 4; r++) {
                        const W0 = st.w, H0 = st.h;
                        const Wf = (r % 2 === 0) ? W0 : H0;
                        const Hf = (r % 2 === 0) ? H0 : W0;
                        const tf = (rr, cc, d) => {
                          let W = W0, H = H0;
                          if (f) { cc = W - 1 - cc; if (d != null) d = FLIP[d]; }
                          for (let q = 0; q < r; q++) {
                            const nr = cc, nc = H - 1 - rr;
                            rr = nr; cc = nc;
                            if (d != null) d = ROT[d];
                            const t = W; W = H; H = t;
                          }
                          return [rr, cc, d];
                        };
                        const cs = st.c.map(a => tf(a[0], a[1], a[3]).concat([a[2]]));
                        cs.sort((x, y) => {
                          for (let q = 0; q < x.length; q++) if (x[q] !== y[q]) return x[q] - y[q];
                          return 0;
                        });
                        const ps = (st.p || []).map(p => tf(p[0], p[1], null).slice(0, 2));
                        ps.sort((x, y) => x[0] !== y[0] ? x[0] - y[0] : x[1] - y[1]);
                        const sig = JSON.stringify([Wf, Hf, cs, ps]);
                        if (minSig === null || sig < minSig) minSig = sig;
                      }
                    }
                    return minSig;
                  }

                  let lastDepth = 0;
                  for (let n = 1; n <= CarOutGen.TOTAL; n++) {
                    const spec = CarOutGen.specFor(mode, n);
                    /* 씨앗을 바꿔 여러 번 빚어 보고, 목표(차 수·열린 차·깊이)에 가장
                       가까운 판을 고른다.
                       2026-12-25: 씨앗을 '더하기'로 바꾸면 판 n+1 의 시도들이 판 n 의
                       시도들과 98% 겹쳐(예전: spec.seed + k*104729, buildBest 가 + t*7919,
                       specFor 가 + n*7919) 이웃한 판이 같은 판을 골랐다.
                       이제 salt 씨앗도 seedMix 로 섞고, 이미 쓴 모양(회전·뒤집기 포함)은
                       다시 쓰지 않는다. */
                    let best = null, salt = -1, bestScore = -1e9, near = null;
                    for (let k = 0; k < SALTS; k++) {
                      const sp = Object.assign({}, spec, { seed: CarOutGen.seedMix(spec.seed, 0x5000 + k) });
                      const b = CarOutGen.buildBest(sp, tries);
                      if (!b) continue;
                      if (b.stats.cars !== spec.cars) continue;
                      if (!near || Math.abs(b.stats.depth - spec.depth) < Math.abs(near.d - spec.depth)) {
                        near = {d: b.stats.depth, f: b.stats.free};
                      }
                      if (b.stats.free > spec.free + 2) continue;
                      /* 깊이는 앞 판에서 3겹 넘게 내려가지도, 4겹 넘게 뛰지도 않게 */
                      const lo = Math.max(spec.depth - 4, lastDepth ? lastDepth - 3 : 0);
                      const hi = spec.depth + 4;
                      if (b.stats.depth < lo) continue;
                      if (b.stats.depth > hi) continue;
                      /* 쉬움·노멀·하드는 같은 방향으로 맞닿은 차(2대 연속)가 한 쌍도 없어야 한다 */
                      if (mode !== 'hell' && b.stats.adjPairs > 0) continue;
                      const sig = canon(CarOutGen.encodeStage(b.stage));
                      if (used.has(sig)) continue;
                      let sc = 0;
                      sc -= Math.abs(b.stats.depth - spec.depth) * 12;
                      sc -= Math.abs(b.stats.free - spec.free) * 6;
                      sc += b.stats.crossRatio * 40;
                      sc -= b.stats.adjPairs * 60;
                      if (sc > bestScore) { bestScore = sc; best = b; salt = k; best.sig = sig; }
                      break;   /* 첫 합격판을 쓴다 — 씨앗이 판마다 독립이라 다음 씨앗도 같은 분포 */
                    }
                    if (!best) { out.push({n: n, fail: 'build', near: near, maxDepth: lastDepth}); continue; }
                    lastDepth = best.stats.depth;
                    used.add(best.sig);
                    const enc = CarOutGen.encodeStage(best.stage);
                    const back = CarOutGen.decodeStage(JSON.parse(JSON.stringify(enc)));
                    const a = CarOutGen.analyze(back);
                    const pos = (st) => JSON.stringify(st.cars.map(c => [c.r, c.c, c.len, c.dir]))
                              + '|' + JSON.stringify(st.pillars);
                    const same = pos(back) === pos(best.stage);
                    out.push({
                      n: n, salt: salt,
                      spec: {cars: spec.cars, free: spec.free, depth: spec.depth,
                                   w: spec.w, h: spec.h, pillars: spec.pillars},
                      cars: a.cars, free: a.free, depth: a.depth, pillars: a.pillars,
                      cross: a.crossRatio, crossB: a.crossBlockedRatio, beside: a.besideRatio,
                      adj: a.adjMax, adjPairs: a.adjPairs, line: a.lineMax, stack: a.stackMax,
                      tri: best.stage.tri || 0,
                      perCar: a.perCar,
                      solved: a.solved, same: same, enc: enc
                    });
                  }
                  return out;
                }""",
                [mode, args.tries, args.salts],
            )
            results[mode] = data
            print(f"[{label}] {len(data)}판 빚었다 · {time.time() - t0:.1f}s")
        b.close()

    ok = True
    for mode, label in modes:
        data = results[mode]
        print(f"\n=== {label} ({mode}) ===")
        print(f"{'판':>3} {'격자':>6} {'차':>4}/{'-':<4} {'열림':>4} {'깊이':>4}/{'-':<4} {'밀도':>5}  결과")
        prev_cars = 0
        for s in data:
            if s.get("fail"):
                print(f"{s['n']:>3}  !! 빚지 못했다  (가까운 판 {s.get('near')} · 지금까지 최고 깊이 {s.get('maxDepth')})")
                ok = False
                continue
            sp = s["spec"]
            cells = sp["w"] * sp["h"]
            dens = s["cars"] * 2.2 / cells * 100
            flags = []
            if not s["solved"]:
                flags.append("안 풀림")
            if not s["same"]:
                flags.append("왕복 불일치")
            if s["cars"] != sp["cars"]:
                flags.append(f"차 {sp['cars']}→{s['cars']}")
            if s["free"] > sp["free"] + 2:
                flags.append(f"열림 {sp['free']}→{s['free']}")
            if s["depth"] < sp["depth"] - 4 or s["depth"] > sp["depth"] + 6:
                flags.append(f"깊이 {sp['depth']}→{s['depth']}")
            if s["cross"] < 0.60:
                flags.append(f"90° 막힘 {s['cross'] * 100:.0f}%")
            if s.get("line", 1) >= 3:
                flags.append(f"같은 줄 3대 연속({s['line']})")
            if s.get("stack", 1) >= 3:
                flags.append(f"나란히 3대 연속({s['stack']})")
            if s["pillars"] != sp["pillars"]:
                flags.append(f"기둥 {sp['pillars']}→{s['pillars']}")
            if s["cars"] < prev_cars:
                flags.append(f"차 수 감소 {prev_cars}→{s['cars']}")
            prev_cars = max(prev_cars, s["cars"])
            if flags:
                ok = False
                print(f"{s['n']:>3} {sp['w']}x{sp['h']:<3} {s['cars']:>4}/{sp['cars']:<4} {s['free']:>4} "
                      f"{s['depth']:>4}/{sp['depth']:<4} {dens:>4.0f}%  !! " + " · ".join(flags))
        good = [s for s in data if not s.get("fail")]
        if good:
            print(f"  차 {min(s['cars'] for s in good)}→{max(s['cars'] for s in good)} · "
                  f"열림 {min(s['free'] for s in good)}~{max(s['free'] for s in good)} · "
                  f"깊이 {min(s['depth'] for s in good)}→{max(s['depth'] for s in good)} · "
                  f"칸 {min(s['spec']['w'] for s in good)}~{max(s['spec']['w'] for s in good)}폭 · "
                  f"밀도 {min(s['cars'] * 2.2 / (s['spec']['w'] * s['spec']['h']) * 100 for s in good):.0f}~"
                  f"{max(s['cars'] * 2.2 / (s['spec']['w'] * s['spec']['h']) * 100 for s in good):.0f}%")
            print(f"  얽힘 — 90° 막힘 {min(s['cross'] for s in good) * 100:.0f}~{max(s['cross'] for s in good) * 100:.0f}% "
                  f"(평균 {sum(s['cross'] for s in good) / len(good) * 100:.0f}%) · "
                  f"90°로 막힌 차 {sum(s['crossB'] for s in good) / len(good) * 100:.0f}% · "
                  f"나란한 막힘 {(1 - sum(s['cross'] for s in good) / len(good)) * 100:.0f}% · "
                  f"옆에 붙은 같은 방향 차 {sum(s['beside'] for s in good) / len(good) * 100:.0f}% · "
                  f"차당 막는 차 {sum(s['perCar'] for s in good) / len(good):.2f}")
            print(f"  연속 배치 — 같은 줄 최대 {max(s.get('line', 0) for s in good)}대 · "
                  f"나란히 최대 {max(s.get('stack', 0) for s in good)}대 · "
                  f"2대(짝) 있는 판 {sum(1 for s in good if s['adj'] >= 2)}/{len(good)} · "
                  f"ㄱ자 3대 {sum(1 for s in good if (s.get('tri') or 0) > 0)}/{len(good)}")

    if not ok:
        print("\n검사에 걸렸다 — 파일을 쓰지 않았다. (--dry 로 성적만 볼 수 있다)")
        return 1

    if args.dry:
        print("\n--dry — 파일을 쓰지 않았다.")
        return 0

    total_bytes = 0
    for mode, label in modes:
        data = results[mode]
        stages = [s["enc"] for s in data]
        meta = [{
            "n": s["n"], "tier": mode,
            "note": f"차 {s['cars']}대 · 사슬 {s['depth']}겹",
            "w": s["spec"]["w"], "h": s["spec"]["h"],
            "cars": s["cars"], "free": s["free"], "depth": s["depth"], "pillars": s["pillars"],
            "cross": round(s["cross"], 3), "beside": round(s["beside"], 3),
            "run": s.get("line", 0), "stack": s.get("stack", 0)
        } for s in data]
        body = HEADER.format(mode=mode, mode_label=label, total=len(data))
        body += "window.CO_STAGES = window.CO_STAGES || {};\n"
        body += "window.CO_META = window.CO_META || {};\n"
        body += "window.CO_STAGES['" + mode + "'] = " + \
            json.dumps(stages, ensure_ascii=False, separators=(",", ":")) + ";\n"
        body += "window.CO_META['" + mode + "'] = " + \
            json.dumps(meta, ensure_ascii=False, separators=(",", ":")) + ";\n"
        out = os.path.join(GAME, "js", "stages-" + mode + ".js")
        with open(out, "w", encoding="utf-8") as f:
            f.write(body)
        size = os.path.getsize(out)
        total_bytes += size
        print(f"stages-{mode}.js 썼다 ({size} bytes)")

    print(f"\n네 파일 모두 {total_bytes} bytes · {time.time() - t_all:.1f}s · 다음: verify-stages.py")
    return 0


if __name__ == "__main__":
    sys.exit(main())
