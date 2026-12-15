#!/usr/bin/env python3
"""CAR OUT — 빚어 둔 판이 얼마나 '얽혔는지' 숫자로 잰다.

판이 쉽게 느껴지는 이유는 두 가지다.
  · 시작부터 너무 많은 차가 빠져나간다 (처음 열린 차 비율이 높다)
  · 막는 차가 같은 방향으로 나란히 서 있어서, 겉부터 톡톡 누르면 줄줄이 빠진다
그래서 두 가지를 잰다.

  열린 차 비율  = 처음 열린 차 / 전체 차
  90° 막힘 비율 = (막는 차와 막히는 차의 축이 수직인 막힘) / (모든 막힘)
  90° 로 막힌 차 비율 = 수직으로 막히는 차가 한 대라도 있는 차 / 전체 차
  나란한 막힘 비율 = 축이 같은(평행) 막힘 / 모든 막힘   ← 낮을수록 좋다
  옆에 붙은 같은 방향 차 = 좌우(위아래)로 붙어 있는 같은 축 차가 있는 차 / 전체 차
  차당 막는 차 = 모든 막힘 / 전체 차  (클수록 촘촘히 얽혔다)

  같은 방향 연속 배치 (2026-12-15 추가)
    줄줄이   = 같은 줄에서 앞뒤가 맞닿은 같은 축 차가 이어지는 최대 수
    나란히   = 바로 옆 줄에서 범위가 겹쳐 맞닿은 같은 축 차가 이어지는 최대 수
    짝       = 2대가 맞닿아 있는 판의 수 / 그 판들의 맞닿은 쌍 수
  3대 이상은 어느 판에도 없어야 한다(생성기가 막는다).

  python3 games/car-out/tools/measure-tangle.py             (지금 저장된 판)
  python3 games/car-out/tools/measure-tangle.py --dir old   (다른 폴더의 판)
  python3 games/car-out/tools/measure-tangle.py --json out.json
"""
import argparse
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)

DIRS = {"up": (-1, 0), "down": (1, 0), "left": (0, -1), "right": (0, 1)}
DIR_LIST = ["up", "down", "left", "right"]
AX = {"up": "v", "down": "v", "left": "h", "right": "h"}
MODES = [("easy", "쉬움"), ("normal", "노멀"), ("hard", "하드"), ("hell", "헬")]


def load_mode(js, mode):
    src = open(os.path.join(js, "stages-%s.js" % mode), encoding="utf-8").read()
    m = re.search(r"window\.CO_STAGES\['%s'\]\s*=\s*(\[.*?\]);\s*\n" % mode, src, re.S)
    if not m:
        raise SystemExit("stages-%s.js 에서 판을 찾지 못했다" % mode)
    return json.loads(m.group(1))


def decode(enc):
    return {
        "w": enc["w"], "h": enc["h"],
        "cars": [{"r": a[0], "c": a[1], "len": a[2], "dir": DIR_LIST[a[3] % 4]} for a in enc["c"]],
        "pillars": enc.get("p", []),
    }


def cells(car):
    dr, dc = DIRS[car["dir"]]
    return [(car["r"] + dr * i, car["c"] + dc * i) for i in range(car["len"])]


def path(car, w, h):
    dr, dc = DIRS[car["dir"]]
    r, c = car["r"] + dr * (car["len"] - 1), car["c"] + dc * (car["len"] - 1)
    r += dr
    c += dc
    out = []
    while 0 <= r < h and 0 <= c < w:
        out.append((r, c))
        r += dr
        c += dc
    return out


def run_metrics(cars, w, h):
    """같은 방향 연속 배치 — 맞닿은 차끼리만 잇는다(줄줄이 / 나란히 / 합침)."""
    n = len(cars)
    box = []
    for car in cars:
        cs = cells(car)
        rs = [p[0] for p in cs]
        co = [p[1] for p in cs]
        box.append((min(rs), max(rs), min(co), max(co)))

    def axis(c):
        return AX[c["dir"]]

    e2e = [set() for _ in range(n)]
    side = [set() for _ in range(n)]
    for i in range(n):
        for j in range(i + 1, n):
            if axis(cars[j]) != axis(cars[i]):
                continue
            a, b = box[i], box[j]
            if axis(cars[i]) == "h":
                if a[0] == b[0] and (a[3] + 1 == b[2] or b[3] + 1 == a[2]):
                    e2e[i].add(j); e2e[j].add(i)
                if abs(a[0] - b[0]) == 1 and a[3] >= b[2] and b[3] >= a[2]:
                    side[i].add(j); side[j].add(i)
            else:
                if a[2] == b[2] and (a[1] + 1 == b[0] or b[1] + 1 == a[0]):
                    e2e[i].add(j); e2e[j].add(i)
                if abs(a[2] - b[2]) == 1 and a[1] >= b[0] and b[1] >= a[0]:
                    side[i].add(j); side[j].add(i)

    def biggest(adj):
        seen, best = set(), 0
        for s0 in range(n):
            if s0 in seen:
                continue
            stack, size = [s0], 0
            seen.add(s0)
            while stack:
                v = stack.pop(); size += 1
                for o in adj[v]:
                    if o not in seen:
                        seen.add(o); stack.append(o)
            best = max(best, size)
        return best

    return {
        "line": biggest(e2e), "stack": biggest(side),
        "runs": sum(len(s) for s in e2e) // 2 + sum(len(s) for s in side) // 2,
    }


def measure(st):
    w, h, cars = st["w"], st["h"], st["cars"]
    occ = {}
    for (r, c) in st["pillars"]:
        occ[(r, c)] = "p"
    for i, car in enumerate(cars):
        for cell in cells(car):
            occ[cell] = i

    free = [i for i, car in enumerate(cars)
            if all(cell not in occ for cell in path(car, w, h))]
    blockers = []
    pairs = 0
    cross = 0
    for i, car in enumerate(cars):
        s = set()
        for cell in path(car, w, h):
            j = occ.get(cell)
            if isinstance(j, int) and j != i:
                s.add(j)
        blockers.append(s)
        for j in s:
            pairs += 1
            if AX[cars[j]["dir"]] != AX[car["dir"]]:
                cross += 1

    crossBlocked = sum(1 for i in range(len(cars)) if any(
        AX[cars[j]["dir"]] != AX[cars[i]["dir"]] for j in blockers[i]))

    # 옆에 붙은 같은 방향 차 (같은 축으로 나란히 붙은 차)
    beside = 0
    for i, car in enumerate(cars):
        hit = False
        cs = cells(car)
        for (r, c) in cs:
            for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                j = occ.get((r + dr, c + dc))
                if isinstance(j, int) and j != i and AX[cars[j]["dir"]] == AX[car["dir"]]:
                    # 축이 같고 그 차가 내 옆(수직 방향)에 있으면 '나란히'
                    if (AX[car["dir"]] == "v" and dc != 0) or (AX[car["dir"]] == "h" and dr != 0):
                        hit = True
        beside += 1 if hit else 0

    runs = run_metrics(cars, w, h)
    return {
        "cars": len(cars), "free": len(free),
        "pairs": pairs, "cross": cross, "crossBlocked": crossBlocked,
        "beside": beside, "w": w, "h": h,
        "line": runs["line"], "stack": runs["stack"], "runPairs": runs["runs"],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=None, help="stages-*.js 가 있는 폴더 (기본 js/)")
    ap.add_argument("--json", default=None, help="잰 값을 json 으로 남길 경로")
    args = ap.parse_args()

    js = args.dir or os.path.join(GAME, "js")
    out = {}
    print("%-4s %5s %8s %9s %11s %10s %9s %6s %8s %8s" % (
        "모드", "판", "열린비율", "90°막힘", "90°막힌차", "나란한막힘", "옆같은차", "차당막힘",
        "줄줄이", "나란히"))
    for mode, label in MODES:
        rows = [measure(decode(enc)) for enc in load_mode(js, mode)]
        n = len(rows)
        cars = sum(r["cars"] for r in rows) / n
        free_r = sum(r["free"] / r["cars"] for r in rows) / n
        pairs = sum(r["pairs"] for r in rows)
        cross = sum(r["cross"] for r in rows) / max(1, pairs)
        crossb = sum(r["crossBlocked"] / r["cars"] for r in rows) / n
        par = 1 - cross
        beside = sum(r["beside"] / r["cars"] for r in rows) / n
        per = pairs / max(1, sum(r["cars"] for r in rows))
        line_max = max(r["line"] for r in rows)
        stack_max = max(r["stack"] for r in rows)
        pair_stages = sum(1 for r in rows if r["runPairs"])
        out[mode] = {
            "stages": n, "cars": round(cars, 1), "openRatio": round(free_r, 3),
            "lineMax": line_max, "stackMax": stack_max, "pairStages": pair_stages,
            "crossRatio": round(cross, 3), "crossBlockedRatio": round(crossb, 3),
            "parallelRatio": round(par, 3), "besideRatio": round(beside, 3),
            "blockersPerCar": round(per, 3),
            "freeMin": min(r["free"] for r in rows), "freeMax": max(r["free"] for r in rows),
        }
        print("%-4s %5d %7.1f%% %8.1f%% %10.1f%% %9.1f%% %8.1f%% %6.2f %8s %8s" % (
            label, n, free_r * 100, cross * 100, crossb * 100, par * 100, beside * 100, per,
            "%d대" % line_max, "%d대" % stack_max))
        print("      └ 2대(짝) 있는 판 %d/%d · 3대 이상 0" % (pair_stages, n))

    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, indent=2)
        print("\n%s 에 남겼다" % args.json)
    return 0


if __name__ == "__main__":
    sys.exit(main())
