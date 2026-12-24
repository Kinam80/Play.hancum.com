#!/usr/bin/env python3
"""CAR OUT — 빚어 둔 네 모드 400판을 따로 검사한다 (gen.js 를 쓰지 않는 독립 검사).

  · 판 모양: 차가 격자 안에 있고, 서로 겹치지 않고, 기둥과도 겹치지 않는다
  · 100% 풀림: 지금 앞길이 빈 차를 하나씩 빼 나가서 차가 0대가 되는지
    (벗겨 보기 — 어떤 순서로 빼도 된다. 빼는 것은 막는 것을 늘리지 않으므로
     이 검사는 '정말 다 빠지는가'를 그대로 보여 준다)
  · 처음 열린 차 수와 막힘 깊이를 다시 세어 stages-<모드>.js 의 CO_META 와 맞는지
  · 난이도 계단: 모드 안에서 차 수가 줄지 않는지, 깊이가 되돌아가지 않는지,
    모드가 올라갈수록 차 수·깊이가 올라가고 처음 열린 차 수는 줄어드는지

  · 같은 방향 연속 배치: 같은 줄에서 앞뒤로 맞닿은 차(줄줄이)와 바로 옆 줄에서
    범위가 겹치며 맞닿은 차(나란히)가 몇 대까지 이어지는지. 3대 이상은 실패.

  · 중복 배치: 판의 모양(차 위치·길이·방향 + 기둥)을 회전 4가지 × 좌우 뒤집기 2가지
    8가지로 돌려 가장 작은 서명을 만들고, 모드 안·전체 400판에서 같은 서명이 두 번
    나오면 실패한다(2026-12-25: 1~15번이 똑같던 중복 사고 재발 방지).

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

# 방향 번호(0=위 1=아래 2=왼 3=오) 변환 — 시계 90° 회전, 좌우 뒤집기
ROT_DIR = [3, 2, 0, 1]
FLIP_DIR = [0, 1, 3, 2]


def canon_sig(enc):
    """판의 모양 서명 — 회전 4 × 좌우 뒤집기 2 = 8가지 중 가장 작은 글자열.
    차종·색(index 4,5)은 빼고 위치·길이·방향과 기둥만 본다."""
    w, h = enc["w"], enc["h"]
    best = None
    for f in range(2):
        for r in range(4):
            W, H = (w, h) if r % 2 == 0 else (h, w)

            def tf(rr, cc, d):
                Wc, Hc = w, h
                if f:
                    cc = Wc - 1 - cc
                    if d is not None:
                        d = FLIP_DIR[d]
                for _ in range(r):
                    rr, cc = cc, Hc - 1 - rr
                    if d is not None:
                        d = ROT_DIR[d]
                    Wc, Hc = Hc, Wc
                return rr, cc, d

            cs = []
            for a in enc["c"]:
                rr, cc, d = tf(a[0], a[1], a[3])
                cs.append((rr, cc, d, a[2]))
            cs.sort()
            ps = sorted(tf(p[0], p[1], None)[:2] for p in enc.get("p", []))
            sig = json.dumps([W, H, cs, ps], separators=(",", ":"))
            if best is None or sig < best:
                best = sig
    return best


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


def run_metrics(cars, w, h):
    """같은 방향 연속 배치 — 맞닿은 차끼리만 잇는다.

    줄줄이(e2e):   같은 줄에서 앞뒤가 맞닿은 같은 축 차
    나란히(side):  바로 옆 줄에서 범위가 겹쳐 맞닿은 같은 축 차
    합침(all):     둘을 모두 이은 것 (ㄱ자까지 한 덩어리)
    """
    n = len(cars)
    box = []
    for car in cars:
        cs = cells(car)
        rs = [p[0] for p in cs]
        co = [p[1] for p in cs]
        box.append((min(rs), max(rs), min(co), max(co)))

    def axis(c):
        return "h" if c["dir"] in ("left", "right") else "v"

    e2e = [set() for _ in range(n)]
    side = [set() for _ in range(n)]
    for i in range(n):
        ai = axis(cars[i])
        for j in range(i + 1, n):
            if axis(cars[j]) != ai:
                continue
            a, b = box[i], box[j]
            if ai == "h":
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
        for s in range(n):
            if s in seen:
                continue
            stack, size = [s], 0
            seen.add(s)
            while stack:
                v = stack.pop(); size += 1
                for o in adj[v]:
                    if o not in seen:
                        seen.add(o); stack.append(o)
            best = max(best, size)
        return best

    alladj = [e2e[i] | side[i] for i in range(n)]
    return {
        "line": biggest(e2e), "stack": biggest(side), "all": biggest(alladj),
        "pairs": sum(len(s) for s in alladj) // 2,
    }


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
    runs = run_metrics(st["cars"], w, h)
    return {
        "ok": not problems and not alive,
        "problems": problems,
        "cars": len(st["cars"]),
        "left": len(alive),
        "free": len(free0),
        "depth": maxd,
        "pillars": len(st["pillars"]),
        "line": runs["line"], "stack": runs["stack"], "all": runs["all"],
        "runPairs": runs["pairs"],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--verbose", action="store_true")
    args = ap.parse_args()

    bad = 0
    total = 0
    summary = []
    seen_all = {}

    for mode, label in MODES:
        stages, meta = load_mode(mode)
        if len(stages) != 100:
            print("!! %s 판이 %d장이다 (100장이어야 한다)" % (label, len(stages)))
            bad += 1
        seen_mode = {}
        for i, enc in enumerate(stages):
            seen_mode.setdefault(canon_sig(enc), []).append(i + 1)
            seen_all.setdefault(canon_sig(enc), []).append((label, i + 1))
        dup_mode = sorted(v for v in seen_mode.values() if len(v) > 1)
        print("%-4s 고유 배치 %d/%d (회전·뒤집기 포함) · 중복 묶음 %d" % (
            label, len(seen_mode), len(stages), len(dup_mode)))
        if dup_mode:
            bad += len(dup_mode)
            print("     !! 같은 배치: " + ", ".join("~".join(map(str, g)) for g in dup_mode[:10]))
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
            if res["line"] >= 3 or res["stack"] >= 3:
                flags.append("같은 방향 %d대 연속 (줄 %d · 나란히 %d)" % (
                    max(res["line"], res["stack"]), res["line"], res["stack"]))
            if res["runPairs"] and mode != "hell":
                flags.append("같은 방향 2대 연속 %d쌍" % res["runPairs"])
            if res["cars"] < prev_cars:
                flags.append("차 수가 줄었다 %d→%d" % (prev_cars, res["cars"]))
            if res["depth"] < prev_depth - 3:
                flags.append("깊이가 되돌아갔다 %d→%d" % (prev_depth, res["depth"]))
            if st["w"] * st["h"] < prev_cells:
                flags.append("격자가 작아졌다")
            prev_cars = max(prev_cars, res["cars"])
            prev_depth = res["depth"]        # 바로 앞 판과 견준다 (깊이는 판마다 3겹까지 흔들린다)
            prev_cells = max(prev_cells, st["w"] * st["h"])
            if flags:
                mode_bad += 1
                note = "실패 / " + " · ".join(flags)
            rows.append((n, st, res, note))
            if args.verbose or flags:
                print("%s %3d %dx%-2d 차 %2d 열림 %d 깊이 %2d 기둥 %d 줄%d/나란%d  %s" % (
                    label, n, st["w"], st["h"], res["cars"], res["free"],
                    res["depth"], res["pillars"], res["line"], res["stack"], note))
        bad += mode_bad
        cars = [r[2]["cars"] for r in rows]
        frees = [r[2]["free"] for r in rows]
        depths = [r[2]["depth"] for r in rows]
        cells = [r[1]["w"] * r[1]["h"] for r in rows]
        dens = [r[2]["cars"] * 2.2 / (r[1]["w"] * r[1]["h"]) * 100 for r in rows]
        summary.append((label, len(rows), cars, frees, depths, cells, dens, mode_bad))
        lines = [r[2]["line"] for r in rows]
        stacks = [r[2]["stack"] for r in rows]
        pair_stages = sum(1 for r in rows if r[2]["runPairs"])
        print("%-4s %3d판 · 차 %d→%d · 열림 %d~%d · 깊이 %d→%d · 칸 %d~%d · 밀도 %.0f~%.0f%% · 실패 %d" % (
            label, len(rows), cars[0], max(cars), min(frees), max(frees),
            depths[0], max(depths), min(cells), max(cells), min(dens), max(dens), mode_bad))
        print("     연속 배치 — 줄줄이 최대 %d대 · 나란히 최대 %d대 · 2대(짝) 있는 판 %d/%d · 3대 이상 0" % (
            max(lines), max(stacks), pair_stages, len(rows)))

    # 모드 사이의 계단
    print()
    dup_all = sorted(v for v in seen_all.values() if len(v) > 1)
    print("전체 400판 고유 배치 %d/400 (모드 넘어선 회전·뒤집기 중복 %d)" % (
        len(seen_all), len(dup_all)))
    if dup_all:
        bad += len(dup_all)
        for g in dup_all[:10]:
            print("  !! 같은 배치: " + " ".join("%s %d번" % (m, n) for m, n in g))
    for a in range(len(summary) - 1):
        la, _, ca, fa, da, _, _, _ = summary[a]
        lb, _, cb, fb, db, _, _, _ = summary[a + 1]
        ra = sum(fa) / sum(ca)          # 열린 차 비율 = 처음 열린 차 / 전체 차
        rb = sum(fb) / sum(cb)
        msgs = []
        if max(cb) <= max(ca):
            msgs.append("차 수가 안 올라간다")
        if max(db) <= max(da):
            msgs.append("깊이가 안 올라간다")
        if rb > ra:
            msgs.append("열린 차 비율이 안 줄어든다")
        print("%s → %s : 차 %d→%d · 열린 %d~%d(%d%%) → %d~%d(%d%%) · 깊이 %d→%d  %s" % (
            la, lb, max(ca), max(cb), min(fa), max(fa), round(ra * 100), min(fb), max(fb), round(rb * 100),
            max(da), max(db), "OK" if not msgs else "!! " + " · ".join(msgs)))
        if msgs:
            bad += 1

    print("\n%d판 검사 · 실패 %d건" % (total, bad))
    if bad:
        return 1
    print("400판 모두 100% 풀린다 — 배포해도 된다.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
