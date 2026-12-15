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
                """([mode, tries]) => {
                  const out = [];
                  let maxDepth = 0;
                  for (let n = 1; n <= CarOutGen.TOTAL; n++) {
                    const spec = CarOutGen.specFor(mode, n);
                    /* 앞 판보다 사슬이 얕아지지 않게 씨앗을 바꿔 가며 고른다.
                       (판마다 씨앗이 달라 깊이가 ±2 흔들리는데, 그대로 두면
                        뒤 판이 앞 판보다 쉬워 보인다.) */
                    let best = null, salt = -1;
                    for (let k = 0; k < 16; k++) {
                      const sp = Object.assign({}, spec, { seed: (spec.seed + k * 104729) >>> 0 });
                      const b = CarOutGen.buildBest(sp, tries);
                      if (!b) continue;
                      if (b.stats.cars !== spec.cars) continue;
                      if (b.stats.free > spec.free + 1) continue;
                      /* 지금까지 나온 가장 깊은 사슬보다 1겹 넘게 얕아지지 않게,
                         목표보다 1겹 넘게 깊어지지도 않게 (뒤 판이 급히 어려워지면
                         그 깊이가 족쇄가 되어 다음 판을 못 빚는다). */
                      if (b.stats.depth < maxDepth - 1) continue;
                      if (b.stats.depth > spec.depth + 1) continue;
                      best = b; salt = k; break;
                    }
                    if (!best) { out.push({n: n, fail: 'build'}); continue; }
                    if (best.stats.depth > maxDepth) maxDepth = best.stats.depth;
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
                      perCar: a.perCar,
                      solved: a.solved, same: same, enc: enc
                    });
                  }
                  return out;
                }""",
                [mode, args.tries],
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
                print(f"{s['n']:>3}  !! 빚지 못했다")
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
            if s["free"] > sp["free"] + 1:
                flags.append(f"열림 {sp['free']}→{s['free']}")
            if s["depth"] < sp["depth"] - 2 or s["depth"] > sp["depth"] + 2:
                flags.append(f"깊이 {sp['depth']}→{s['depth']}")
            if s["cross"] < 0.60:
                flags.append(f"90° 막힘 {s['cross'] * 100:.0f}%")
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
            "cross": round(s["cross"], 3), "beside": round(s["beside"], 3)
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
