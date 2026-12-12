#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""컬러 워터 소트 — 스테이지 300개 전체 검증.

  python3 tools/verify_stages.py            # 전체 검사 (요약 + 실패 목록)
  python3 tools/verify_stages.py --verbose  # 스테이지별 한 줄씩

확인하는 것
  1) 데이터 모양: 병 수 = 색 수 + 빈 병 수, 병마다 4칸 이하, 색마다 정확히 4칸
  2) 진짜 풀 수 있는가: DFS 풀이로 실제 해를 찾는다 (해를 찾으면 증명됨)
  3) 난이도 곡선: 색이 하나씩 늘고, 색 덩어리 수(섞인 정도)가 뒤로 갈수록 늘어난다
  4) 파(기준 수)가 해 길이와 맞는가
"""

import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_stages import decode, load, segments  # noqa: E402
from wsolver import CAP, colors_for_stage, solve  # noqa: E402

TOTAL = 300


def main():
    verbose = "--verbose" in sys.argv
    data = load()
    stages = data["stages"]
    bad = []
    t0 = time.time()
    prev_segs = 0
    colors_seen = []
    pars = []
    solves = 0

    if len(stages) != TOTAL:
        bad.append(("개수", "스테이지 %d개 (300이어야 함)" % len(stages)))

    for entry in stages:
        n = entry["n"]
        st = decode(entry)
        units = [u for b in st for u in b]
        colors = len({u for b in st for u in b})
        empties = sum(1 for b in st if not b)
        segs = segments(st)
        colors_seen.append(colors)
        pars.append(entry["p"])

        ok = (len(st) == entry["c"] + entry["e"]
              and colors == entry["c"]
              and colors == colors_for_stage(n))
        ok = ok and all(len(b) <= CAP for b in st)
        ok = ok and all(units.count(u) == CAP for u in set(units))
        ok = ok and all(entry["e"] == 2 for _ in [0])
        if not ok:
            bad.append((n, "데이터가 규칙과 다름"))

        path, _nodes = solve(st, seed=n)
        if not path:
            bad.append((n, "풀이 실패 — 풀 수 없는 판"))
        else:
            solves += 1
            if entry["p"] != len(path) + 3:
                bad.append((n, "기준 수 불일치 (par %d, 해 %d)" % (entry["p"], len(path))))

        if segs + 4 < prev_segs:
            bad.append((n, "섞임 정도가 뒤로 감 (%d < %d)" % (segs, prev_segs)))
        prev_segs = max(prev_segs, segs)

        if verbose:
            print("stage %3d  colors %2d  empties %d  segs %2d  sol %2d  par %2d  %s"
                  % (n, colors, empties, segs, len(path) if path else -1,
                     entry["p"], "OK" if not bad or bad[-1][0] != n else "BAD"))

    dt = time.time() - t0
    print("")
    print("스테이지 %d개 · 풀이 성공 %d개" % (len(stages), solves))
    print("색 수 %d~%d · 기준 수 %d~%d"
          % (min(colors_seen), max(colors_seen), min(pars), max(pars)))
    print("검증 시간 %.1f초" % dt)
    if bad:
        print("\n문제 %d건:" % len(bad))
        for n, why in bad[:40]:
            print("  -", n, why)
        return 1
    print("\n결과: 300개 모두 풀 수 있고, 데이터와 난이도 곡선이 규칙에 맞습니다.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
