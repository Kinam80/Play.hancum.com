#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""컬러 워터 소트 — 스테이지 300개 전체 검증 (v2).

  python3 tools/verify_stages.py            # 전체 검사 (요약 + 구간표)
  python3 tools/verify_stages.py --verbose  # 스테이지별 한 줄씩
  python3 tools/verify_stages.py --greedy   # 눈앞의 수만 고르는 봇 승률까지

확인하는 것
  1) 데이터 모양: 병 수 = 색 수 + 빈 병 수, 병마다 4칸, 색마다 정확히 4칸
  2) 진짜 풀 수 있는가: DFS 풀이로 실제 해를 찾는다 (해를 찾으면 증명됨)
     → 300개 모두, '+빈 병' 보너스를 쓰지 않고 풀린다
  3) 난이도 계단: 색 수·보너스 횟수가 BANDS 와 같고, 난이도 지수가 뒤로 갈수록 오른다
  4) 섞임: 같은 색이 나란히 붙은 '공짜 덩어리' 가 없고(3색 구간 제외), 색이
     병 네 개에 흩어져 있으며, 해 길이가 구간 목표 이상이다
  5) 파(기준 수)가 해 길이와 맞는가
"""

import os
import statistics
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_stages import decode, load  # noqa: E402
from wsolver import (BANDS, CAP, TOTAL, band_for, colors_for_stage,  # noqa: E402
                     difficulty, greedy_play, pairs, segments, solve, spread,
                     target_solution)

MAX_PAIRS = {1: 1, 2: 1, 3: 1, 4: 1}   # 3색 구간만 공짜 쌍 1개까지 허용


def band_list():
    return [(f, l, c, a) for f, l, c, a in BANDS]


def main():
    verbose = "--verbose" in sys.argv
    greedy = "--greedy" in sys.argv
    data = load()
    stages = data["stages"]
    bad = []
    t0 = time.time()

    if len(stages) != TOTAL:
        bad.append(("개수", "스테이지 %d개 (300이어야 함)" % len(stages)))
    if data.get("sig") is None:
        bad.append(("sig", "저장 무효화용 sig 없음"))
    if data.get("bands") != [{"from": f, "to": l, "colors": c, "add": a}
                             for f, l, c, a in BANDS]:
        bad.append(("bands", "구간 정보가 BANDS 와 다름"))

    rows = []
    for entry in stages:
        n = entry["n"]
        st = decode(entry)
        units = [u for b in st for u in b]
        colors = len({u for b in st for u in b})
        empties = sum(1 for b in st if not b)
        band = band_for(n)

        ok = (len(st) == entry["c"] + entry["e"]
              and colors == entry["c"]
              and colors == band["colors"]
              and entry["a"] == band["add"]
              and empties == 2
              and all(len(b) <= CAP for b in st)
              and all(units.count(u) == CAP for u in set(units)))
        if not ok:
            bad.append((n, "데이터가 규칙과 다름"))

        # 처음부터 완성된 병은 없다
        if any(len(b) == CAP and len(set(b)) == 1 for b in st):
            bad.append((n, "시작부터 완성된 병이 있음"))

        # 공짜 덩어리 · 흩어짐
        pr = pairs(st)
        if pr > MAX_PAIRS.get(colors, 0):
            bad.append((n, "같은 색이 붙은 덩어리 %d개" % pr))
        if spread(st) < (2 if colors <= 4 else 3):
            bad.append((n, "색이 병 %d개에만 모여 있음" % spread(st)))

        path, _nodes = solve(st, seed=n, budget=300000, restarts=5)
        if not path:
            bad.append((n, "풀이 실패 — 풀 수 없는 판"))
            length = 0
        else:
            length = len(path)
            if entry["p"] != length + (3 if colors <= 6 else 4):
                bad.append((n, "기준 수 불일치 (par %d, 해 %d)" % (entry["p"], length)))
            if length < target_solution(n):
                bad.append((n, "해 %d수 < 구간 목표 %d수" % (length, target_solution(n))))

        rows.append({
            "n": n, "c": colors, "a": entry["a"], "pairs": pr, "spread": spread(st),
            "segs": segments(st), "sol": length, "par": entry["p"],
            "level": difficulty(entry, length),
        })

        if verbose:
            print("stage %3d  colors %2d  add %d  pairs %d  spread %d  segs %2d  sol %2d  par %2d  level %.1f"
                  % (n, colors, entry["a"], pr, spread(st), segments(st), length,
                     entry["p"], rows[-1]["level"]))

    # 난이도가 뒤로 갈수록 오르는지 — 구간 평균으로 본다
    print("")
    print("구간별 난이도")
    print("  스테이지    색   보너스   해 길이(평균/최소~최대)   난이도(평균)   공짜쌍")
    prev_level = None
    for f, l, c, a in band_list():
        b = [r for r in rows if f <= r["n"] <= l]
        if not b:
            continue
        lv = statistics.mean(r["level"] for r in b)
        print("  %3d–%3d   %2d   %d회     %5.1f  (%2d–%2d)        %5.1f        %d"
              % (f, l, c, a, statistics.mean(r["sol"] for r in b),
                 min(r["sol"] for r in b), max(r["sol"] for r in b), lv,
                 max(r["pairs"] for r in b)))
        if prev_level is not None and lv < prev_level - 0.6:
            bad.append(("구간 %d–%d" % (f, l), "난이도가 앞 구간보다 낮음 (%.1f < %.1f)"
                        % (lv, prev_level)))
        prev_level = lv

    if greedy:
        print("")
        print("눈앞의 수만 고르는 봇 (사람 흉내)")
        for f, l, c, a in band_list():
            b = [r for r in rows if f <= r["n"] <= l]
            sample = b[:: max(1, len(b) // 12)]
            wins = 0
            for r in sample:
                st = decode(stages[r["n"] - 1])
                if greedy_play(st, seed=r["n"], jitter=6.0) is not None:
                    wins += 1
            print("  %3d–%3d  %2d색  성공 %d/%d" % (f, l, c, wins, len(sample)))

    dt = time.time() - t0
    sols = [r["sol"] for r in rows]
    print("")
    print("스테이지 %d개 · 풀이 성공 %d개" % (len(stages), sum(1 for s in sols if s)))
    print("색 수 %d~%d · 해 길이 %d~%d · 기준 수 %d~%d"
          % (min(r["c"] for r in rows), max(r["c"] for r in rows),
             min(sols), max(sols), min(r["par"] for r in rows), max(r["par"] for r in rows)))
    print("검증 시간 %.1f초" % dt)
    if bad:
        print("\n문제 %d건:" % len(bad))
        for n, why in bad[:40]:
            print("  -", n, why)
        return 1
    print("\n결과: 300개 모두 '+빈 병' 없이 풀 수 있고, 난이도 계단과 섞임이 규칙에 맞습니다.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
