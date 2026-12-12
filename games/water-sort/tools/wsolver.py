#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""물감 정렬(Water Sort) 스테이지 생성·검증 공용 도구.

- CAP = 병 하나에 들어가는 물감 단위 수 (4)
- generate_stage(): 시드로 결정되는 스테이지 판을 만들고, 해를 찾아 '풀 수 있음'을
  증명한 뒤 (판, 해 길이) 를 돌려준다.
- solve(): 깊이 우선 탐색(DFS)으로 실제 해를 찾는다. 해를 찾았다는 것 자체가
  '풀 수 있다'는 증명이다.
"""

import random

CAP = 4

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
    depth_cap = max(40, sum(len(b) for b in bottles) + 20)
    for r in range(restarts):
        seen = set()
        path = []
        nodes = [0]
        jitter = 0.0 if r == 0 else 6.0 + r
        if _dfs(start, cap, seen, path, nodes, budget, rng, jitter, depth_cap):
            return path, total_nodes + nodes[0]
        total_nodes += nodes[0]
    return None, total_nodes



# --------------------------------------------------------------------------
# 스테이지 생성 도구
# --------------------------------------------------------------------------

# 스테이지 → 색 수 (점진적 난이도)
def colors_for_stage(stage):
    if stage <= 5:
        return 3
    if stage <= 18:
        return 4
    if stage <= 34:
        return 5
    if stage <= 54:
        return 6
    if stage <= 78:
        return 7
    if stage <= 106:
        return 8
    if stage <= 138:
        return 9
    if stage <= 174:
        return 10
    if stage <= 214:
        return 11
    return 12


def scramble(colors, swaps, seed, empties=2):
    """완성된 판에서 두 병의 물감 한 칸씩을 맞바꿔 섞는다.

    병은 항상 '가득 찬 색 병 colors 개 + 빈 병 empties 개' 로 유지된다.
    swaps 가 많을수록 더 고르게 섞인다.
    """
    rng = random.Random(seed)
    st = [[c] * CAP for c in range(colors)] + [[] for _ in range(empties)]
    full = list(range(colors))
    for _ in range(swaps):
        i, j = rng.sample(full, 2)
        ai, aj = rng.randrange(CAP), rng.randrange(CAP)
        st[i][ai], st[j][aj] = st[j][aj], st[i][ai]
    rng.shuffle(st)
    return st


if __name__ == "__main__":
    for n in (1, 10, 60, 150, 300):
        print(n, colors_for_stage(n))
