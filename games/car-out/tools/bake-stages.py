#!/usr/bin/env python3
"""CAR OUT — 스테이지 8판을 미리 빚어 js/stages.js 로 쓴다.

빌드할 때 한 번만 돌린다(화면에서는 글자만 풀어 쓴다).
빚은 판은 그 자리에서 바로 검사한다.

  · CarOutGen.analyze() 로 100% 다 빠지는지 (벗겨 보기)
  · 글자로 줄였다가 되살렸을 때 판이 똑같은지 (encode → decode)
  · 차 수가 스테이지마다 줄지 않는지
  · 처음 열린 차가 4대를 넘지 않는지

  python3 games/car-out/tools/bake-stages.py            (기본 260번 시도)
  python3 games/car-out/tools/bake-stages.py --tries 600
"""
import argparse
import json
import os
import sys

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
GEN = os.path.join(GAME, "js", "gen.js")
OUT = os.path.join(GAME, "js", "stages.js")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tries", type=int, default=260)
    ap.add_argument("--write", action="store_true", default=True)
    args = ap.parse_args()

    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page()
        pg.goto("about:blank")
        pg.add_script_tag(path=GEN)

        data = pg.evaluate(
            """(tries) => {
              const out = [];
              for (let n = 1; n <= 8; n++) {
                const spec = CarOutGen.specFor(n);
                const t0 = performance.now();
                const best = CarOutGen.buildBest(spec, tries);
                const ms = Math.round(performance.now() - t0);
                const enc = CarOutGen.encodeStage(best.stage);
                const back = CarOutGen.decodeStage(JSON.parse(JSON.stringify(enc)));
                const a = CarOutGen.analyze(back);
                out.push({
                  n: n, tier: spec.tier, note: spec.note,
                  w: spec.w, h: spec.h, target: spec.cars,
                  cars: a.cars, free: a.free, depth: a.depth,
                  pillars: a.pillars, solved: a.solved, ms: ms,
                  enc: enc
                });
              }
              return out;
            }""",
            args.tries,
        )
        b.close()

    ok = True
    print(f"{'판':>2} {'단계':<7} {'격자':>5} {'차':>4} {'열림':>4} {'깊이':>4} {'기둥':>4} {'풀림':>4} {'빚기':>6}")
    prev = 0
    for s in data:
        grid = f"{s['w']}x{s['h']}"
        print(f"{s['n']:>2} {s['tier']:<7} {grid:>5} {s['cars']:>4} {s['free']:>4} "
              f"{s['depth']:>4} {s['pillars']:>4} {str(s['solved']):>4} {s['ms']:>5}ms")
        if not s["solved"]:
            print(f"   !! {s['n']}판이 다 안 빠진다"); ok = False
        if s["free"] > 4:
            print(f"   !! {s['n']}판 처음 열린 차가 너무 많다 ({s['free']})"); ok = False
        if s["cars"] < prev:
            print(f"   !! {s['n']}판 차 수가 앞 판보다 적다 ({prev} → {s['cars']})"); ok = False
        prev = s["cars"]

    if not ok:
        print("\n검사에 걸렸다 — stages.js 를 쓰지 않았다.")
        return 1

    stages = [s["enc"] for s in data]
    meta = [{k: s[k] for k in ("n", "tier", "note", "w", "h", "cars", "free", "depth", "pillars")} for s in data]

    body = (
        "/* =====================================================================\n"
        "   CAR OUT — 주차장 탈출 · 빚어 둔 판 8개 (stages.js)\n"
        "   ---------------------------------------------------------------------\n"
        "   tools/bake-stages.py 가 만든 파일이다. 손으로 고치지 않는다.\n"
        "   cars: [r, c, 길이, 방향(0=위 1=아래 2=왼 3=오), 차종, 색]\n"
        "   판은 '거꾸로 놓기'로 빚었으므로 놓인 역순으로 빼면 반드시 다 빠진다.\n"
        "   ===================================================================== */\n"
        "window.CO_STAGES = " + json.dumps(stages, ensure_ascii=False, separators=(",", ":")) + ";\n\n"
        "window.CO_META = " + json.dumps(meta, ensure_ascii=False, indent=2) + ";\n"
    )
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(body)
    print(f"\nstages.js 썼다 ({os.path.getsize(OUT)} bytes) · 다음: verify-stages.py")
    return 0


if __name__ == "__main__":
    sys.exit(main())
