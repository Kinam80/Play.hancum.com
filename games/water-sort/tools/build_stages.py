#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""물감 정렬 300 스테이지 생성기.

  python3 tools/build_stages.py            # js/stages.js 새로 만들기
  python3 tools/build_stages.py --check    # 만들어진 파일만 검사

난이도는 '색 수' 와 '섞인 정도(색 덩어리 수)' 로 조절한다. 스테이지가 올라갈수록
색이 하나씩 늘고, 같은 색 수 안에서도 판이 조금씩 더 섞인다.
모든 판은 만들 때 DFS 풀이로 '정말 풀 수 있는지' 를 확인한 뒤에만 파일에 들어간다.
"""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wsolver import CAP, colors_for_stage, solve, scramble

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "js", "stages.js")
TOTAL = 300
LETTERS = "abcdefghijkl"

# 섞는 횟수 후보 — 목표 '색 덩어리 수' 에 가장 가까운 판을 고른다
LADDER = [1, 1, 2, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 18, 22, 27, 33, 40,
          49, 60, 74, 92, 115, 145]


def segments(state):
    """색 덩어리 수. 한 색이 한 덩어리면 그 색은 이미 정리된 상태다."""
    total = 0
    for b in state:
        if not b:
            continue
        total += 1
        for a, c in zip(b, b[1:]):
            if a != c:
                total += 1
    return total


def mix_target(stage, colors):
    """스테이지별 목표 색 덩어리 수."""
    lo = colors * 2 + 0.4           # 병마다 두 색 정도로만 섞인 판
    hi = colors * 3.6               # 거의 다 섞인 판
    d = ((stage - 1) / (TOTAL - 1)) ** 0.55
    return lo + (hi - lo) * d


def encode(state):
    return {
        "c": len({u for b in state for u in b}),
        "e": sum(1 for b in state if not b),
        "b": ["".join(LETTERS[u] for u in b) for b in state],
    }


def decode(entry):
    return [[LETTERS.index(ch) for ch in s] for s in entry["b"]]


def looks_fair(state):
    for b in state:
        if b and len(b) == CAP and len(set(b)) == 1:
            return False  # 시작부터 완성된 병은 없다
    return True


def empties_for_stage(stage):
    # 빈 병 두 개가 기본. (1개짜리는 풀이가 막히는 판이 많아 쓰지 않는다)
    return 2


def build():
    stages = []
    failures = []
    for n in range(1, TOTAL + 1):
        colors = colors_for_stage(n)
        empties = empties_for_stage(n)
        tgt = mix_target(n, colors) + (1.2 if empties == 1 else 0)
        best = None
        for step, k in enumerate(LADDER):
            for variant in range(4):
                if best is not None and best[0] < 0.55:
                    break
                seed = 20261212 + n * 7919 + step * 977 + variant * 5779
                st = scramble(colors, k, seed, empties)
                if not looks_fair(st):
                    continue
                segs = segments(st)
                gap = abs(segs - tgt)
                if best is not None and gap >= best[0]:
                    continue
                path, _ = solve(st, seed=seed + 5)
                if not path:
                    continue
                best = (gap, st, len(path), segs)
        if best is None:
            failures.append(n)
            for step in range(40):
                seed = 20261212 + n * 7919 + 70000 + step * 311
                st = scramble(colors, 2 + step * 3, seed, empties)
                path, _ = solve(st, seed=seed)
                if path:
                    best = (0, st, len(path), segments(st))
                    break
        if best is None:
            raise SystemExit("스테이지 %d 를 만들지 못했습니다" % n)
        _, st, sol, segs = best
        entry = {"n": n, "p": sol + 3}
        entry.update(encode(st))
        stages.append(entry)
        print("stage %3d  colors %2d  segs %2d/%2d  sol %2d  par %2d"
              % (n, entry["c"], segs, entry["c"] * 4, sol, entry["p"]))

    data = {"v": 1, "cap": CAP, "total": TOTAL, "stages": stages}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("/* 물감 정렬 스테이지 1~300 — tools/build_stages.py 가 생성. 직접 고치지 마세요. */\n")
        f.write("window.WS_STAGES = ")
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    print("\n저장:", OUT)
    if failures:
        print("목표 범위를 못 맞춘 스테이지:", failures)
    return data


def load():
    with open(OUT, encoding="utf-8") as f:
        txt = f.read()
    start = txt.index("{")
    end = txt.rindex("}")
    return json.loads(txt[start:end + 1])


def check(data):
    bad = []
    prev_segs = 0
    for entry in data["stages"]:
        st = decode(entry)
        colors = len({u for b in st for u in b})
        units = [u for b in st for u in b]
        ok = (len(st) == entry["c"] + entry["e"]
              and all(len(b) <= CAP for b in st)
              and all(units.count(u) == CAP for u in set(units))
              and colors == entry["c"])
        path, _ = solve(st, seed=entry["n"])
        segs = segments(st)
        if not path:
            bad.append((entry["n"], "풀이 실패"))
            continue
        if not ok:
            bad.append((entry["n"], "데이터 불일치"))
        if segs + 4 < prev_segs:
            bad.append((entry["n"], "섞임 역행 %d < %d" % (segs, prev_segs)))
        prev_segs = max(prev_segs, segs)
        print("stage %3d  colors %2d  empties %d  segs %2d  sol %2d  par %2d  %s"
              % (entry["n"], colors, entry["e"], segs, len(path), entry["p"],
                 "OK" if ok else "BAD"))
    return bad


if __name__ == "__main__":
    if "--check" in sys.argv:
        data = load()
        bad = check(data)
        print("\n검사 결과:", "300개 모두 풀 수 있음" if not bad else bad)
        sys.exit(1 if bad else 0)
    build()
