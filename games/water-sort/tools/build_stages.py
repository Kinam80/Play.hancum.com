#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""물감 정렬 300 스테이지 생성기 (v2 — 난이도 대폭 상향).

  python3 tools/build_stages.py            # js/stages.js 새로 만들기
  python3 tools/build_stages.py --check    # 만들어진 파일만 검사

난이도는 세 가지로 조절한다.
  1) 색 수 — 3색에서 13색까지, 구간마다 '딱' 끊어서 한 색씩 늘린다.
  2) +빈 병 보너스 — 뒤로 갈수록 2회 → 1회 → 0회로 줄인다.
  3) 섞인 정도 — 판을 만들 때부터 색마다 네 칸을 서로 다른 네 병에 흩뿌려,
     같은 색이 나란히 붙은 '공짜 덩어리' 를 만들지 않는다. 같은 색 수 안에서도
     뒤로 갈수록 더 긴 해가 필요한 판을 고른다.

모든 판은 만들 때 DFS 풀이로 '정말 풀 수 있는지' 를 확인한 뒤에만 파일에 들어간다.
"""

import json
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wsolver import (BANDS, CAP, TOTAL, band_for, deal, is_solved, looks_fair,  # noqa: E402
                     pairs, segments, solve, spread, target_solution)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "js", "stages.js")
LETTERS = "abcdefghijklm"
SIG = "20261213c"

SOLVE_BUDGET = 300000
SOLVE_RESTARTS = 5
MAX_TRIES = 900
MAX_SOLVES = 60


def par_for(sol_len, colors):
    """기준 수 — 3별을 노릴 수 있는 선. 뒤로 갈수록 여유를 조금 준다."""
    return sol_len + (3 if colors <= 6 else 4)


def encode(state, stage, colors, add, par):
    return {
        "n": stage,
        "c": colors,
        "e": sum(1 for b in state if not b),
        "a": add,
        "p": par,
        "b": ["".join(LETTERS[u] for u in b) for b in state],
    }


def decode(entry):
    return [[LETTERS.index(ch) for ch in s] for s in entry["b"]]


def build():
    stages = []
    warnings = []
    for n in range(1, TOTAL + 1):
        band = band_for(n)
        colors, add = band["colors"], band["add"]
        tgt = target_solution(n)
        need_pairs = 1 if n <= 4 else 0
        need_spread = 2 if colors <= 4 else 3
        seed_base = 20261213 + n * 7919

        best = None
        solved = 0
        tries = 0
        for v in range(MAX_TRIES):
            if solved >= MAX_SOLVES:
                break
            tries += 1
            rng = random.Random(seed_base + v * 104729)
            st = deal(colors, 2, rng)
            if not looks_fair(st) or is_solved(st):
                continue
            if pairs(st) > need_pairs or spread(st) < need_spread:
                continue
            path, _ = solve(st, seed=seed_base + 11, budget=SOLVE_BUDGET,
                            restarts=SOLVE_RESTARTS)
            if not path:
                continue
            solved += 1
            length = len(path)
            if length < tgt:
                continue
            gap = abs(length - (tgt + 2))
            if best is None or gap < best[0]:
                best = (gap, st, length)
            if gap <= 1:
                break

        if best is None:
            # 목표 해 길이를 못 맞추면 기준을 낮춰 마지막 후보들을 다시 훑는다
            warnings.append((n, "목표 해 %d수를 못 맞춤 — 다시 탐색" % tgt))
            for v in range(4000):
                rng = random.Random(seed_base + 5000000 + v * 15485863)
                st = deal(colors, 2, rng)
                if not looks_fair(st) or is_solved(st):
                    continue
                if pairs(st) > need_pairs or spread(st) < need_spread:
                    continue
                path, _ = solve(st, seed=seed_base + 31, budget=SOLVE_BUDGET,
                                restarts=SOLVE_RESTARTS)
                if not path:
                    continue
                if best is None or len(path) > best[2]:
                    best = (0, st, len(path))
                if best[2] >= tgt:
                    break
        if best is None:
            raise SystemExit("스테이지 %d 를 만들지 못했습니다" % n)

        _, st, length = best
        entry = encode(st, n, colors, add, par_for(length, colors))
        stages.append(entry)
        print("stage %3d  colors %2d  add %d  pairs %d  spread %d  sol %2d  par %2d"
              % (n, colors, add, pairs(st), spread(st), length, entry["p"]))

    data = {
        "v": 2,
        "cap": CAP,
        "total": TOTAL,
        "sig": SIG,
        "bands": [{"from": f, "to": l, "colors": c, "add": a} for f, l, c, a in BANDS],
        "stages": stages,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fhandle:
        fhandle.write("/* 물감 정렬 스테이지 1~300 — tools/build_stages.py 가 생성. 직접 고치지 마세요. */\n")
        fhandle.write("window.WS_STAGES = ")
        json.dump(data, fhandle, ensure_ascii=False, separators=(",", ":"))
        fhandle.write(";\n")
    print("\n저장:", OUT)
    if warnings:
        print("기준을 낮춘 스테이지:", warnings)
    return data


def load():
    with open(OUT, encoding="utf-8") as fhandle:
        txt = fhandle.read()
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
        print("stage %3d  colors %2d  add %d  empties %d  pairs %d  segs %2d  sol %2d  par %2d  %s"
              % (entry["n"], colors, entry["a"], entry["e"], pairs(st), segs,
                 len(path), entry["p"], "OK" if ok else "BAD"))
    return bad


if __name__ == "__main__":
    if "--check" in sys.argv:
        data = load()
        bad = check(data)
        print("\n검사 결과:", "300개 모두 풀 수 있음" if not bad else bad)
        sys.exit(1 if bad else 0)
    build()
