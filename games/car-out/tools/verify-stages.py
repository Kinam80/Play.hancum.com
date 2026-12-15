#!/usr/bin/env python3
"""CAR OUT — 빚어 둔 8판을 따로 검사한다 (gen.js 를 쓰지 않는 독립 검사).

  · 판 모양: 차가 격자 안에 있고, 서로 겹치지 않고, 기둥과도 겹치지 않는다
  · 100% 풀림: 지금 앞길이 빈 차를 하나씩 빼 나가서 차가 0대가 되는지
    (벗겨 보기 — 어떤 순서로 빼도 된다. 빼는 것은 막는 것을 늘리지 않으므로
     이 검사는 '정말 다 빠지는가'를 그대로 보여 준다)
  · 처음 열린 차 수와 막힘 깊이를 다시 세어 stages.js 의 CO_META 와 맞는지

  python3 games/car-out/tools/verify-stages.py
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
STAGES_JS = os.path.join(GAME, "js", "stages.js")

DIRS = {"up": (-1, 0), "down": (1, 0), "left": (0, -1), "right": (0, 1)}
DIR_LIST = ["up", "down", "left", "right"]


def load_js():
    src = open(STAGES_JS, encoding="utf-8").read()
    m = re.search(r"window\.CO_STAGES\s*=\s*(\[.*?\])\s*;", src, re.S)
    if not m:
        raise SystemExit("stages.js 에서 CO_STAGES 를 찾지 못했다")
    stages = json.loads(m.group(1))
    m2 = re.search(r"window\.CO_META\s*=\s*(\[.*?\])\s*;\s*$", src, re.S)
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


def check(n, st):
    w, h = st["w"], st["h"]
    problems = []
    grid = [[None] * w for _ in range(h)]
    for (r, c) in st["pillars"]:
        if not (0 <= r < h and 0 <= c < w):
            problems.append(f"기둥 ({r},{c}) 이 격자 밖")
        elif grid[r][c] is not None:
            problems.append(f"기둥 ({r},{c}) 이 겹침")
        else:
            grid[r][c] = "pillar"

    for i, car in enumerate(st["cars"]):
        if car["len"] < 2:
            problems.append(f"{i}번 차 길이 {car['len']}")
        for (r, c) in cells(car):
            if not (0 <= r < h and 0 <= c < w):
                problems.append(f"{i}번 차가 격자 밖 ({r},{c})")
                continue
            if grid[r][c] is not None:
                problems.append(f"{i}번 차가 ({r},{c}) 에서 겹침")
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
    stages, meta = load_js()
    bad = 0
    print(f"{'판':>2} {'격자':>5} {'차':>4} {'열림':>4} {'깊이':>4} {'기둥':>4}  결과")
    for i, enc in enumerate(stages):
        st = decode(enc)
        res = check(i + 1, st)
        note = "통과" if res["ok"] else "실패"
        if not res["ok"]:
            bad += 1
            note += " / " + "; ".join(res["problems"][:3]) + (f" / 남은 차 {res['left']}" if res["left"] else "")
        print(f"{i + 1:>2} {st['w']}x{st['h']:>3} {res['cars']:>4} {res['free']:>4} {res['depth']:>4} {res['pillars']:>4}  {note}")
        if i < len(meta):
            m = meta[i]
            if (m["cars"], m["free"], m["depth"], m["pillars"]) != (res["cars"], res["free"], res["depth"], res["pillars"]):
                print(f"   !! CO_META 와 다르다: meta={m}")
                bad += 1

    total = sum(len(e["c"]) for e in stages)
    print(f"\n{len(stages)}판 · 차 {total}대 · 실패 {bad}건")
    if bad:
        return 1
    print("모든 판이 100% 풀린다 — 배포해도 된다.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
