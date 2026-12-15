#!/usr/bin/env python3
"""CAR OUT — 빚어 둔 네 모드 400판을 따로 검사한다 (gen.js 를 쓰지 않는 독립 검사).

  · 판 모양: 차가 격자 안에 있고, 서로 겹치지 않고, 기둥과도 겹치지 않는다
  · 100% 풀림: 지금 앞길이 빈 차를 하나씩 빼 나가서 차가 0대가 되는지
    (벗겨 보기 — 어떤 순서로 빼도 된다. 빼는 것은 막는 것을 늘리지 않으므로
     이 검사는 '정말 다 빠지는가'를 그대로 보여 준다)
  · 처음 열린 차 수와 막힘 깊이를 다시 세어 stages-<모드>.js 의 CO_META 와 맞는지
  · 난이도 계단: 모드 안에서 차 수가 줄지 않는지, 깊이가 되돌아가지 않는지,
    모드가 올라갈수록 차 수·깊이가 올라가고 처음 열린 차 수는 줄어드는지

  python3 games/car-out/tools/verify-stages.py
  python3 games/car-out/tools/verify-stages.py --verbose   (400줄 모두)
"""
import argparse
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
JS = os.path.join(GAME, "js")

DIRS = {"up": (-1, 0), "down": (1, 0), "left": (0, -1), "right": (0, 1)}
DIR_LIST = ["up", "down", "left", "right"]
MODES = [("easy", "쉬움"), ("normal", "노멀"), ("hard", "하드"), ("hell", "헬")]


def load_mode(mode):
    src = open(os.path.join(JS, "stages-%s.js" % mode), encoding="utf-8").read()
    m = re.search(r"window\.CO_STAGES\['%s'\]\s*=\s*(\[.*?\]);\s*\n" % mode, src, re.S)
    if not m:
        raise SystemExit("stages-%s.js 에서 CO_STAGES['%s'] 를 찾지 못했다" % (mode, mode))
    stages = json.loads(m.group(1))
    m2 = re.search(r"window\.CO_META\['%s'\]\s*=\s*(\[.*?\]);\s*\n" % mode, src, re.S)
    meta = json.loads(m2.group(1)) if m2 else []
    return stages, meta


def decode(enc):
    cars = []
    for a in enc["c"]:
        cars.append({"r": a[0], "c": a[1], "len": a[2], "dir": DIR_LIST[a[3] % 4]})
    return {"w": enc["w"], "h": enc["h"], "cars": cars, "pillars": enc.get("p", [])}


def cells(car):
    dr, dc = DIRS[car["dir"]]
    return [(car["r"] + dr * i, car["c"] + dc * i) for i in range(car["len"])]


def head(car):
    dr, dc = DIRS[car["dir"]]
    return (car["r"] + dr * (car["len"] - 1), car["c"] + dc * (car["len"] - 1))


def path(car, w, h):
    dr, dc = DIRS[car["dir"]]
    r, c = head(car)
    r += dr
    c += dc
    out = []
    while 0 <= r < h and 0 <= c < w:
        out.append((r, c))
        r += dr
        c += dc
    return out


def check(st):
    w, h = st["w"], st["h"]
    problems = []
    grid = [[None] * w for _ in range(h)]
    for (r, c) in st["pillars"]:
        if not (0 <= r < h and 0 <= c < w):
            problems.append("기둥 (%d,%d) 이 격자 밖" % (r, c))
        elif grid[r][c] is not None:
            problems.append("기둥 (%d,%d) 이 겹침" % (r, c))
        else:
            grid[r][c] = "pillar"

    for i, car in enumerate(st["cars"]):
        if car["len"] < 2:
            problems.append("%d번 차 길이 %d" % (i, car["len"]))
        for (r, c) in cells(car):
            if not (0 <= r < h and 0 <= c < w):
                problems.append("%d번 차가 격자 밖 (%d,%d)" % (i, r, c))
                continue
            if grid[r][c] is not None:
                problems.append("%d번 차가 (%d,%d) 에서 겹침" % (i, r, c))
            grid[r][c] = i

    # 벗겨 보기 — 앞길이 빈 차를 하나씩
    order = []
    alive = set(range(len(st["cars"])))
    free0 = [i for i in alive if all(grid[r][c] is None for (r, c) in path(st["cars"][i], w, h))]
    while alive:
        pick = None
        for i in sorted(alive):
            if all(grid[r][c] is None for (r, c) in path(st["cars"][i], w, h)):
                pick = i
                break
        if pick is None:
            break
        for (r, c) in cells(st["cars"][pick]):
            grid[r][c] = None
        alive.discard(pick)
        order.append(pick)

    # 막힘 깊이 (지금 판 기준)
    blockers = {}
    for i, car in enumerate(st["cars"]):
        s = set()
        for (r, c) in path(car, w, h):
            for j, other in enumerate(st["cars"]):
                if j != i and (r, c) in cells(other):
                    s.add(j)
        blockers[i] = s

    depth = {}

    def d(i, seen):
        if i in depth:
            return depth[i]
        if i in seen:
            return 0
        seen = seen | {i}
        mx = 0
        for j in blockers[i]:
            mx = max(mx, d(j, seen))
        depth[i] = mx + 1 if blockers[i] else 0
        return depth[i]

    maxd = max([d(i, set()) for i in range(len(st["cars"]))] or [0])
    return {
        "ok": not problems and not alive,
        "problems": problems,
        "cars": len(st["cars"]),
        "left": len(alive),
        "free": len(free0),
        "depth": maxd,
        "pillars": len(st["pillars"]),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--verbose", action="store_true")
    args = ap.parse_args()

    bad = 0
    total = 0
    summary = []

    for mode, label in MODES:
        stages, meta = load_mode(mode)
        if len(stages) != 100:
            print("!! %s 판이 %d장이다 (100장이어야 한다)" % (label, len(stages)))
            bad += 1
        rows = []
        prev_cars, prev_depth, prev_cells = 0, -1, 0
        mode_bad = 0
        for i, enc in enumerate(stages):
            st = decode(enc)
            res = check(st)
            n = i + 1
            total += 1
            note = "통과" if res["ok"] else "실패"
            flags = []
            if not res["ok"]:
                flags.append("; ".join(res["problems"][:3]) + (" / 남은 차 %d" % res["left"] if res["left"] else ""))
            if i < len(meta):
                m = meta[i]
                if (m["cars"], m["free"], m["depth"], m["pillars"]) != (
                        res["cars"], res["free"], res["depth"], res["pillars"]):
                    flags.append("CO_META 와 다르다: meta=%s" % m)
                if m.get("n") != n:
                    flags.append("meta 번호 %s" % m.get("n"))
            if res["cars"] < prev_cars:
                flags.append("차 수가 줄었다 %d→%d" % (prev_cars, res["cars"]))
            if res["depth"] < prev_depth - 1:
                flags.append("깊이가 되돌아갔다 %d→%d" % (prev_depth, res["depth"]))
            if st["w"] * st["h"] < prev_cells:
                flags.append("격자가 작아졌다")
            prev_cars = max(prev_cars, res["cars"])
            prev_depth = max(prev_depth, res["depth"])
            prev_cells = max(prev_cells, st["w"] * st["h"])
            if flags:
                mode_bad += 1
                note = "실패 / " + " · ".join(flags)
            rows.append((n, st, res, note))
            if args.verbose or flags:
                print("%s %3d %dx%-2d 차 %2d 열림 %d 깊이 %2d 기둥 %d  %s" % (
                    label, n, st["w"], st["h"], res["cars"], res["free"],
                    res["depth"], res["pillars"], note))
        bad += mode_bad
        cars = [r[2]["cars"] for r in rows]
        frees = [r[2]["free"] for r in rows]
        depths = [r[2]["depth"] for r in rows]
        cells = [r[1]["w"] * r[1]["h"] for r in rows]
        dens = [r[2]["cars"] * 2.2 / (r[1]["w"] * r[1]["h"]) * 100 for r in rows]
        summary.append((label, len(rows), cars, frees, depths, cells, dens, mode_bad))
        print("%-4s %3d판 · 차 %d→%d · 열림 %d~%d · 깊이 %d→%d · 칸 %d~%d · 밀도 %.0f~%.0f%% · 실패 %d" % (
            label, len(rows), cars[0], max(cars), min(frees), max(frees),
            depths[0], max(depths), min(cells), max(cells), min(dens), max(dens), mode_bad))

    # 모드 사이의 계단
    print()
    for a in range(len(summary) - 1):
        la, _, ca, fa, da, _, _, _ = summary[a]
        lb, _, cb, fb, db, _, _, _ = summary[a + 1]
        msgs = []
        if max(cb) <= max(ca):
            msgs.append("차 수가 안 올라간다")
        if max(db) <= max(da):
            msgs.append("깊이가 안 올라간다")
        if min(fb) > min(fa):
            msgs.append("열린 차가 안 줄어든다")
        print("%s → %s : 차 %d→%d · 열린 %d~%d → %d~%d · 깊이 %d→%d  %s" % (
            la, lb, max(ca), max(cb), min(fa), max(fa), min(fb), max(fb), max(da), max(db),
            "OK" if not msgs else "!! " + " · ".join(msgs)))
        if msgs:
            bad += 1

    print("\n%d판 검사 · 실패 %d건" % (total, bad))
    if bad:
        return 1
    print("400판 모두 100% 풀린다 — 배포해도 된다.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
