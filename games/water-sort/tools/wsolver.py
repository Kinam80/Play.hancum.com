#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""물감 정렬(Water Sort) 스테이지 생성·검증 공용 도구.

- CAP = 병 하나에 들어가는 물감 단위 수 (4)
- deal(): 시드로 결정되는 '완전히 섞인' 판을 만든다. 색마다 4칸을 병마다
  흩뿌려 담기 때문에 처음부터 같은 색이 나란히 붙은 덩어리가 거의 없다.
- solve(): 깊이 우선 탐색(DFS)으로 실제 해를 찾는다. 해를 찾았다는 것 자체가
  '풀 수 있다'는 증명이다.
- BANDS: 스테이지 구간별 색 수와 '+빈 병' 보너스 횟수 (난이도 계단).
"""

import random

CAP = 4
TOTAL = 300

# --------------------------------------------------------------------------
# 난이도 계단
# --------------------------------------------------------------------------
# (첫 스테이지, 끝 스테이지, 색 수, 빈 병 보너스 횟수)
# 색이 하나 늘 때마다 판이 한 단계 커지고, 같은 색 수 안에서는 점점 더 깊게
# 섞인다. 151부터는 보너스가 1회, 256부터는 아예 없다(진짜 실력 구간).
BANDS = [
    (1, 4, 3, 2),
    (5, 8, 4, 2),
    (9, 12, 5, 2),
    (13, 20, 6, 2),
    (21, 30, 7, 2),
    (31, 45, 8, 2),
    (46, 62, 9, 2),
    (63, 82, 10, 2),
    (83, 108, 11, 2),
    (109, 150, 12, 2),
    (151, 210, 12, 1),
    (211, 255, 13, 1),
    (256, 300, 13, 0),
]

# 구간 안에서 목표로 하는 최소 해 길이의 범위 (앞 → 뒤)
TARGET_SOL = {
    3: (7, 12),
    4: (14, 19),
    5: (18, 24),
    6: (22, 28),
    7: (26, 32),
    8: (30, 36),
    9: (34, 41),
    10: (38, 45),
    11: (42, 49),
    12: (46, 54),
    13: (50, 60),
}


def band_for(stage):
    for first, last, colors, add in BANDS:
        if first <= stage <= last:
            return {"first": first, "last": last, "colors": colors, "add": add}
    raise ValueError("스테이지 범위 밖: %d" % stage)


def colors_for_stage(stage):
    return band_for(stage)["colors"]


def add_for_stage(stage):
    return band_for(stage)["add"]


def target_solution(stage):
    b = band_for(stage)
    lo, hi = TARGET_SOL[b["colors"]]
    span = max(1, b["last"] - b["first"])
    p = (stage - b["first"]) / span
    return int(round(lo + (hi - lo) * p))


# --------------------------------------------------------------------------
# 규칙
# --------------------------------------------------------------------------

def top_run(bottle):
    if not bottle:
        return 0, None
    c = bottle[-1]
    n = 1
    while n < len(bottle) and bottle[-1 - n] == c:
        n += 1
    return n, c


def legal_moves(state, cap=CAP, rng=None, jitter=0.0):
    """가능한 '붓기' 를 점수 순으로 돌려준다.

    반환: [(score, src, dst, amount)]  — 점수가 높을수록 먼저 시도할 만한 수.
    """
    n = len(state)
    first_empty = None
    for i, b in enumerate(state):
        if not b:
            first_empty = i
            break

    out = []
    for i, src in enumerate(state):
        if not src:
            continue
        run, c = top_run(src)
        # 이미 완성된 병은 건드리지 않는다
        if run == len(src) == cap:
            continue
        for j, dst in enumerate(state):
            if i == j or len(dst) >= cap:
                continue
            if dst and dst[-1] != c:
                continue
            if not dst:
                # 빈 병은 서로 구별되지 않으므로 하나만 고려
                if j != first_empty:
                    continue
                # 순수한 병을 통째로 빈 병에 옮기는 것은 의미 없는 수
                if run == len(src):
                    continue
            k = min(run, cap - len(dst))
            score = 0.0
            # 병이 완성되는 수
            if len(dst) + k == cap and (not dst or len(set(dst)) == 1):
                score += 100
            # 같은 색 위에 붓는 수
            if dst:
                score += 20
            # 한 덩어리를 전부 붓는 수
            if k == run:
                score += 10
            # 병 하나를 비우는 수
            if k == len(src):
                score += 8
            if not dst:
                score -= 5
            if jitter and rng:
                score += rng.random() * jitter
            out.append((score, i, j, k))
    out.sort(key=lambda m: -m[0])
    return out


def apply_move(state, i, j, k):
    st = [list(b) for b in state]
    for _ in range(k):
        st[j].append(st[i].pop())
    return st


def is_solved(state, cap=CAP):
    for b in state:
        if not b:
            continue
        if len(b) != cap or len(set(b)) != 1:
            return False
    return True


def state_key(state):
    # 병은 서로 구별되지 않으므로 정렬한 모양으로 방문 여부를 확인한다
    return tuple(sorted(tuple(b) for b in state))


# --------------------------------------------------------------------------
# 풀이 (DFS)
# --------------------------------------------------------------------------

def _dfs(state, cap, seen, path, nodes, budget, rng, jitter, depth_cap):
    if is_solved(state, cap):
        return True
    if nodes[0] >= budget or len(path) >= depth_cap:
        return False
    key = state_key(state)
    if key in seen:
        return False
    seen.add(key)
    nodes[0] += 1

    for score, i, j, k in legal_moves(state, cap, rng, jitter):
        nxt = apply_move(state, i, j, k)
        path.append((i, j, k))
        if _dfs(nxt, cap, seen, path, nodes, budget, rng, jitter, depth_cap):
            return True
        path.pop()
    return False


def solve(bottles, cap=CAP, budget=240000, seed=0, restarts=5):
    """해를 찾으면 [(src,dst,k), ...] 와 탐색 노드 수를 돌려준다. 못 찾으면 (None, nodes)."""
    rng = random.Random(seed)
    total_nodes = 0
    start = [list(b) for b in bottles]
    depth_cap = max(40, sum(len(b) for b in bottles) + 24)
    for r in range(restarts):
        seen = set()
        path = []
        nodes = [0]
        jitter = 0.0 if r == 0 else 6.0 + r
        if _dfs(start, cap, seen, path, nodes, budget, rng, jitter, depth_cap):
            return path, total_nodes + nodes[0]
        total_nodes += nodes[0]
    return None, total_nodes


def greedy_play(bottles, cap=CAP, seed=0, jitter=0.0, limit=400):
    """눈앞의 좋은 수만 골라 붓는 '사람 흉내' 봇. 성공하면 이동 수, 아니면 None."""
    rng = random.Random(seed)
    st = [list(b) for b in bottles]
    for moves in range(limit):
        if is_solved(st, cap):
            return moves
        mv = legal_moves(st, cap, rng, jitter)
        if not mv:
            return None
        _, i, j, k = mv[0]
        st = apply_move(st, i, j, k)
    return None


# --------------------------------------------------------------------------
# 판 만들기 · 재기
# --------------------------------------------------------------------------

def deal(colors, empties=2, rng=None):
    """색마다 4칸을 병마다 흩뿌려 담고 병 순서까지 섞는다.

    네 번의 '라운드' 로 나눠, 라운드마다 색과 병을 1:1로 짝지어 한 칸씩 담는다.
    그래서 색 하나의 네 칸은 언제나 서로 다른 네 병에 들어가고(최대한 흩어짐),
    색이 4가지 이상이면 병 하나에 서로 다른 네 색이 들어가 처음부터 같은 색이
    나란히 붙은 '공짜 덩어리' 가 생기지 않는다. 이게 이 게임의 진짜 난이도다.
    """
    rng = rng or random.Random(0)
    bottles = [[] for _ in range(colors)]

    def assign(c, seen, match):
        order = list(range(colors))
        rng.shuffle(order)
        for i in order:
            if i in seen or c in bottles[i]:
                continue
            seen.add(i)
            if match[i] < 0 or assign(match[i], seen, match):
                match[i] = c
                return True
        return False

    for r in range(CAP):
        if r < colors:
            # 색-병 1:1 짝짓기. 병마다 서로 다른 색이 하나씩 들어간다.
            match = [-1] * colors
            players = list(range(colors))
            rng.shuffle(players)
            for c in players:
                assign(c, set(), match)
            for i, c in enumerate(match):
                if c >= 0:
                    bottles[i].append(c)
        else:
            # 색이 4가지 미만일 때만 오는 마지막 라운드 — 같은 색이 또 들어간다
            perm = list(range(colors))
            rng.shuffle(perm)
            for i, c in enumerate(perm):
                bottles[i].append(c)

    for b in bottles:
        rng.shuffle(b)
    rng.shuffle(bottles)
    return bottles + [[] for _ in range(empties)]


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


def pairs(state):
    """나란히 붙은 같은 색 쌍의 수 — '공짜로 주는 덩어리'."""
    return sum(1 for b in state for a, c in zip(b, b[1:]) if a == c)


def spread(state):
    """한 색이 몇 개의 병에 흩어져 있는지 (가장 적은 색 기준)."""
    where = {}
    for i, b in enumerate(state):
        for c in b:
            where.setdefault(c, set()).add(i)
    return min(len(v) for v in where.values()) if where else 0


def looks_fair(state):
    for b in state:
        if b and len(b) == CAP and len(set(b)) == 1:
            return False  # 시작부터 완성된 병은 없다
    return True


def difficulty(entry, sol_len):
    """스테이지 난이도 지수 (표시·검증용). 색 수가 가장 크게, 그다음 해 길이,
    보너스 횟수가 적을수록 높다."""
    return round(entry["c"] * 10 + sol_len * 0.8 + (2 - entry["a"]) * 6, 1)


if __name__ == "__main__":
    for n in (1, 10, 30, 60, 100, 150, 200, 260, 300):
        b = band_for(n)
        print(n, b, "target sol", target_solution(n))
