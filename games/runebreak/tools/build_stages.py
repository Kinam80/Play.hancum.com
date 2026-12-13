#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
RUNEBREAK 스테이지 빌더 v3 — Easy / Normal / Hard 각 100 (총 300)
=================================================================

v2 와 달리 **해답을 먼저 만들어 놓고 판을 짠다.**

  1) 판의 기하(타일 수 · 2~9층 · 겹침)를 고른다.
  2) 특수 룬(폭발·열쇠·순간이동·무지개)·장애물(핀·상자)·얼음·봉인의 자리를 고른다.
  3) **앞으로 한 수씩 두는 시뮬레이션**으로 7칸 슬롯 안에서 실제로 클리어되는
     수 순서(해답)를 만든다. 이때 유물 종류를 고를 때마다 '몇 종류를 동시에
     들고 가게 할지'를 조절해 슬롯 압박(peak)을 원하는 값까지 끌어올린다.
  4) 만들어진 해답을 `solution` 에 저장한다 → 스테이지마다 수학적 증명이 따라붙는다.
  5) `verify_stages.Puzzle` 로 다시 한 번 재생·탐색·탐욕 봇을 돌려 조건 미달이면 버린다.

난이도 축
  * 타일 수     이지 16→62 · 노말 34→78 · 하드 52→90
  * 겹침 층     이지 2→6  · 노말 5→7  · 하드 6→9
  * 룬 종류     이지 4→10 · 노말 8→12 · 하드 10→12 (기본) + 특수/장애물
  * 슬롯 압박   이지 2→6  · 노말 4→7  · 하드 5→7
  * 행동 제한   노말 91~ · 하드 46~

    python3 tools/build_stages.py                    # 300개 생성 + 검증
    python3 tools/build_stages.py --diff hard        # 하드만
    python3 tools/build_stages.py --only hard-37     # 한 판만
    python3 tools/build_stages.py --diff hard --from-no 51 --to-no 100
    python3 tools/build_stages.py --dry              # 저장하지 않고 통계만
"""

import argparse
import json
import multiprocessing as mp
import os
import random
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
sys.path.insert(0, GAME)

from verify_stages import Puzzle, BASE_TYPES, DIFFICULTIES, SLOT_CAP  # noqa: E402

# ---------------------------------------------------------------- 기하
# 5×6 칸 보드. 유물은 반칸(0.5칸) 단위 2×2 를 차지한다.
# 네 가지 격자를 층마다 번갈아 쓰고, 4층마다 같은 격자가 다시 와서 '바로 위에
# 겹겹이 쌓인 탑'이 만들어진다.
LATTICE = [
    [(c, r) for c in (0, 2, 4, 6, 8) for r in (0, 2, 4, 6, 8, 10)],   # 30
    [(c, r) for c in (1, 3, 5, 7) for r in (1, 3, 5, 7, 9)],          # 20
    [(c, r) for c in (0, 2, 4, 6, 8) for r in (1, 3, 5, 7, 9)],        # 25
    [(c, r) for c in (1, 3, 5, 7) for r in (0, 2, 4, 6, 8, 10)],       # 24
]
MAX_LAYERS = 9
CX, CY = 4.0, 5.0


def lattice(layer):
    return LATTICE[layer % len(LATTICE)]


# ---------------------------------------------------------------- 난이도 표
def band(a, b, tiles, layers, base, peak, tip, greedy_pass=False, limit=False, **feats):
    return dict(a=a, b=b, tiles=tiles, layers=layers, base=base, peak=peak,
                tip=tip, greedy_pass=greedy_pass, limit=limit, feats=feats)


EASY_BANDS = [
    band(1, 10, (16, 20), 2, 4, (2, 3), "base", greedy_pass=True, rainbows=1),
    band(11, 20, (20, 26), 3, 5, (3, 3), "bomb", greedy_pass=True, bombs=1, rainbows=1),
    band(21, 35, (26, 32), 3, 6, (3, 4), "key", greedy_pass=True, bombs=1, keys=1, seals=2, rainbows=1),
    band(36, 50, (32, 38), 4, 7, (4, 4), "ice", bombs=1, keys=1, seals=3, ice=2, rainbows=1),
    band(51, 65, (38, 44), 4, 8, (4, 5), "pin", bombs=2, keys=1, seals=3, ice=2, rainbows=1, pins=1),
    band(66, 80, (44, 50), 5, 9, (5, 5), "mix", bombs=2, keys=2, seals=4, ice=3, rainbows=1, pins=1),
    band(81, 90, (50, 56), 5, 9, (5, 5), "mix", bombs=2, keys=2, seals=4, ice=3, rainbows=1, pins=1, chests=1),
    band(91, 100, (56, 62), 6, 10, (5, 6), "final", bombs=2, keys=2, seals=5, ice=4, rainbows=1, pins=2, chests=1),
]

NORMAL_BANDS = [
    band(1, 12, (34, 40), 5, 8, (4, 5), "mix", bombs=1, keys=1, seals=2, ice=2, pins=1, chests=1),
    band(13, 28, (40, 48), 5, 9, (5, 5), "tight", bombs=1, keys=1, seals=3, ice=3, pins=1, chests=1,
         teleports=1),
    band(29, 45, (48, 55), 6, 10, (5, 6), "tight", bombs=2, keys=2, seals=4, ice=3, pins=2, chests=1,
         teleports=1),
    band(46, 62, (55, 62), 6, 10, (6, 6), "tight", bombs=2, keys=2, seals=4, ice=4, pins=2, chests=2,
         teleports=1),
    band(63, 78, (62, 68), 7, 11, (6, 6), "final", bombs=2, keys=2, seals=5, ice=4, pins=2, chests=2,
         teleports=1),
    band(79, 90, (68, 74), 7, 11, (6, 7), "final", bombs=2, keys=3, seals=5, ice=5, pins=3, chests=2,
         teleports=1),
    band(91, 100, (72, 78), 7, 12, (7, 7), "final", limit=True, bombs=2, keys=3, seals=5, ice=5,
         pins=3, chests=2, teleports=1),
]

HARD_BANDS = [
    band(1, 15, (52, 58), 6, 10, (5, 6), "hard", bombs=1, keys=1, seals=3, ice=3, pins=1, chests=1,
         teleports=1),
    band(16, 30, (58, 64), 7, 11, (6, 6), "hard", bombs=2, keys=2, seals=4, ice=4, pins=2, chests=2,
         teleports=1),
    band(31, 45, (64, 70), 7, 11, (6, 7), "tight", bombs=2, keys=2, seals=4, ice=4, pins=2, chests=2,
         teleports=1),
    band(46, 60, (70, 76), 8, 12, (7, 7), "tight", limit=True, bombs=2, keys=2, seals=5, ice=5,
         pins=3, chests=2, teleports=2),
    band(61, 75, (76, 81), 8, 12, (7, 7), "tight", limit=True, bombs=3, keys=2, seals=5, ice=5,
         pins=3, chests=2, teleports=2),
    band(76, 90, (81, 85), 9, 12, (7, 7), "final", limit=True, bombs=3, keys=3, seals=6, ice=6,
         pins=3, chests=3, teleports=2),
    band(91, 100, (85, 90), 9, 12, (7, 7), "final", limit=True, bombs=3, keys=3, seals=6, ice=6,
         pins=4, chests=3, teleports=2),
]

DIFF_BANDS = {"easy": EASY_BANDS, "normal": NORMAL_BANDS, "hard": HARD_BANDS}

DIFF_CFG = {
    "easy": dict(label="이지", undo=5, hint=5, star_bonus=40, reward=11, reward_step=1),
    "normal": dict(label="노말", undo=3, hint=3, star_bonus=120, reward=22, reward_step=2),
    "hard": dict(label="하드", undo=2, hint=2, star_bonus=200, reward=33, reward_step=3),
}

NAMES = [
    "첫 번째 룬", "다섯 빛 조각", "여섯 룬의 방", "겹친 유적", "두 겹의 비밀",
    "무너진 제단", "세 겹의 봉인", "고대의 회랑", "룬의 미궁", "유적의 심장",
    "폭발의 룬", "균열의 손길", "열쇠의 노래", "색의 봉인", "봉인과 균열",
    "무지개 수정", "무지개와 봉인", "얼음의 숨결", "얼어붙은 제단", "룬브레이크",
    "무지개의 방", "일곱 빛 회랑", "수정의 낙원", "무지개 다리", "빛의 미로",
    "순간이동의 문", "뒤바뀐 유적", "공간의 틈", "두 자리의 비밀", "전이의 제단",
    "얼음의 성벽", "서리 갈림길", "빙결의 회랑", "얼어붙은 심장", "한겨울 유적",
    "서릿발 미궁", "빙하의 문", "핀의 방", "쇠사슬 유적", "못과 사슬",
    "저주받은 상자", "봉인된 보물", "상자와 열쇠", "저주의 회랑", "상자의 심장",
    "겹친 시련", "두 겹의 저주", "얼음과 사슬", "폭발과 봉인", "혼합 유적",
    "무지개 상자", "순간이동의 미로", "서리와 못", "삼중 봉인", "혼돈의 회랑",
    "겹겹의 함정", "봉인의 탑", "빙결의 사슬", "폭발의 미궁", "유적의 관문",
    "높은 탑", "세 겹의 심장", "네 겹의 봉인", "슬롯의 압박", "아슬아슬한 다리",
    "좁은 문", "룬의 계단", "유적의 정점", "촛불 하나", "마지막 숨결",
    "깊은 유적", "침묵의 회랑", "봉인된 시간", "서리 왕좌", "무너지는 탑",
    "못 박힌 심장", "얼음 감옥", "저주의 정원", "빛과 어둠", "유적의 시련",
    "대봉인", "다섯 겹의 문", "룬의 왕좌", "심연의 제단", "빙결의 왕관",
    "사슬의 미궁", "상자의 심연", "순간이동의 탑", "최후의 봉인", "룬브레이크 성소",
    "고대의 심장", "영원의 회랑", "봉인의 끝", "빛의 정점", "심연의 문",
    "유적의 왕", "룬의 심연", "마지막 수호자", "룬브레이크", "유적의 심장을 열다",
]

TIPS = {
    "base": "같은 유물 3개를 모으면 사라져요. 빈 칸이 7개뿐이니 순서를 잘 고르세요.",
    "layer": "위에 덮인 유물은 어둡게 보여요. 덮은 유물을 먼저 치워야 아래를 꺼낼 수 있어요.",
    "bomb": "폭발 룬을 누르면 주변 유물이 한 번에 정리돼요. 슬롯을 차지하지 않아요.",
    "key": "열쇠 룬은 같은 색 봉인을 풀어요. 열쇠와 봉인은 슬롯을 차지하지 않아요.",
    "rainbow": "무지개 수정은 어떤 유물과도 짝이 돼요. 모자란 한 개를 채워 줍니다.",
    "teleport": "순간이동 룬은 지정된 두 유물의 자리를 맞바꿔요. 깊이 묻힌 유물을 끌어올릴 수 있어요.",
    "ice": "얼음 봉인은 3매치가 일어날 때마다 한 겹씩 녹아요.",
    "pin": "금속 핀은 연결된 유물을 모두 치우면 함께 풀려요. 핀이 덮은 아래가 열립니다.",
    "chest": "저주받은 상자는 정해진 횟수만큼 3매치를 하면 열려요. 열려야 아래가 드러납니다.",
    "mix": "장애물이 겹치면 순서가 전부예요. 열쇠·폭발·매치를 아껴 쓰세요.",
    "hard": "봉인·얼음·핀·상자·순간이동이 처음부터 모두 나와요. 덮인 유물을 먼저 드러내고, 슬롯 일곱 칸을 늘 세면서 고르세요.",
    "tight": "슬롯 압박이 심한 구간이에요. 3개를 모을 수 있는 유물부터 정확히 고르세요.",
    "limit": "이번 유적은 행동 수가 정해져 있어요. 남은 수를 보며 최선의 한 수만 두세요.",
    "final": "모든 봉인이 모였습니다. 하나씩 풀어 유적의 심장을 여세요.",
}

# 스테이지 목록의 챕터 머리글 — 세 난이도 공통, js/ui.js 와 같게 유지
CHAPTERS = [
    (1, 10, "입문 · 룬의 기초"),
    (11, 25, "봉인과 열쇠"),
    (26, 45, "얼음과 겹겹의 유적"),
    (46, 60, "복합 장애물"),
    (61, 80, "높은 탑 · 슬롯 압박"),
    (81, 100, "복합 봉인 · 최종 구간"),
]


def band_of(diff, no):
    for b in DIFF_BANDS[diff]:
        if b["a"] <= no <= b["b"]:
            return b
    return DIFF_BANDS[diff][-1]


def lerp_int(lo, hi, a, b, no):
    if b <= a or lo == hi:
        return int(lo)
    t = (no - a) / float(b - a)
    return int(round(lo + (hi - lo) * t))


# ---------------------------------------------------------------- 기하 생성
def split_layers(total, nlayers):
    """아래층을 두껍게 — 탑처럼 쌓는다."""
    caps = [len(lattice(l)) for l in range(nlayers)]
    weights = [max(0.55, 1.0 - 0.045 * l) for l in range(nlayers)]
    s = sum(weights)
    counts = [0] * nlayers
    left = total
    for l in range(nlayers):
        want = int(round(total * weights[l] / s))
        counts[l] = max(1, min(caps[l], want))
    # 총합 맞추기
    guard = 0
    while sum(counts) != total and guard < 800:
        guard += 1
        if sum(counts) < total:
            order = sorted(range(nlayers), key=lambda l: counts[l] / float(caps[l]))
            for l in order:
                if counts[l] < caps[l]:
                    counts[l] += 1
                    break
            else:
                break
        else:
            order = sorted(range(nlayers), key=lambda l: -counts[l])
            for l in order:
                if counts[l] > 1:
                    counts[l] -= 1
                    break
            else:
                break
    if sum(counts) < total:
        raise RuntimeError("not enough room for %d tiles in %d layers" % (total, nlayers))
    return counts


def make_positions(total, nlayers, rng):
    counts = split_layers(total, nlayers)
    pos = []
    used = {}          # (c,r) -> set(layers)
    spot_layers = {}   # (c,r) -> [layers]
    for l in range(nlayers):
        pool = lattice(l)[:]
        def key(p):
            centre = abs(p[0] - CX) + abs(p[1] - CY)
            # 위층은 아래 타일과 살짝만 포개고, 판 전체로 퍼지게 (보이는 면이 넓어야
            # 고를 거리가 생긴다)
            stack = -1.4 if (l >= 4 and p in spot_layers) else 0.0
            return centre * 0.55 + stack + rng.random() * 7.0
        pool.sort(key=key)
        chosen = pool[:counts[l]]
        for (c, r) in chosen:
            pos.append({"c": c, "r": r, "l": l})
            spot_layers.setdefault((c, r), []).append(l)
        used[l] = chosen
    return pos


def build_geometry(pos):
    n = len(pos)
    above = [0] * n
    covers = [0] * n
    for i in range(n):
        for j in range(n):
            if pos[j]["l"] <= pos[i]["l"]:
                continue
            if (pos[i]["c"] < pos[j]["c"] + 2 and pos[j]["c"] < pos[i]["c"] + 2 and
                    pos[i]["r"] < pos[j]["r"] + 2 and pos[j]["r"] < pos[i]["r"] + 2):
                above[i] |= 1 << j
    for i in range(n):
        m = above[i]
        while m:
            b = m & -m
            covers[b.bit_length() - 1] += 1
            m ^= b
    return above, covers


def peel_rank(pos, above, rng):
    """기하만 보고 만든 위→아래 순서의 위치(0=먼저 나옴). 특수 배치에 쓴다."""
    n = len(pos)
    mask = (1 << n) - 1
    rank = [0.0] * n
    k = 0
    while mask:
        cands = []
        m = mask
        while m:
            b = m & -m
            i = b.bit_length() - 1
            m ^= b
            if mask & above[i]:
                continue
            cands.append(i)
        if not cands:
            break
        cands.sort(key=lambda i: (-bin(above[i]).count("1"), rng.random()))
        i = cands[rng.randrange(min(len(cands), 3))]
        rank[i] = k / float(max(1, n))
        k += 1
        mask &= ~(1 << i)
    return rank


def pick_by_rank(rank, lo, hi, k, exclude, rng):
    pool = [i for i in range(len(rank)) if lo <= rank[i] <= hi and i not in exclude]
    if len(pool) < k:
        pool = [i for i in range(len(rank)) if i not in exclude]
    if len(pool) < k:
        return []
    return rng.sample(pool, k)


# ---------------------------------------------------------------- 해답 시뮬레이터
OBSTACLES = ("chest", "pin")


class Planner:
    """한 수씩 실제로 두면서 해답(수 순서)을 만든다.

    유물 종류는 '집는 순간' 정해지므로, 슬롯에 몇 종류를 동시에 들고 갈지를
    마음대로 조절할 수 있다. 그 값이 곧 이 판의 슬롯 압박이다.
    """

    def __init__(self, pos, above, kind, ice0, seal, keycol, pin_need,
                 chest_need, peak, pool, rng, max_steps=400):
        self.pos = pos
        self.n = len(pos)
        self.above = above
        self.kind = kind
        self.ice = list(ice0)
        self.ice0 = list(ice0)
        self.seal = list(seal)
        self.keycol = list(keycol)
        self.pin_need = list(pin_need)
        self.chest_need = list(chest_need)
        self.peak = peak
        self.pool = pool
        self.rng = rng
        self.max_steps = max_steps

        self.alive = [True] * self.n
        self.type_of = [None] * self.n
        self.pre_type = {}     # 순간이동 짝의 '바꾸기 전' 종류 (JSON 에 저장)
        self.inv = {}          # type -> count (1 or 2)
        self.wild = 0
        self.unlocked = set()
        self.mcnt = 0
        self.plan = []
        self.need = {}
        self.max_slots = 0
        self.decoys = 0
        self.why = ""
        self.bad = False

    # ------------------------------------------------------------ 기본
    def is_plain(self, i):
        return self.kind[i] == "plain"

    def covered(self, i):
        m = self.above[i] & self.alive_mask
        return m != 0

    @property
    def alive_mask(self):
        m = 0
        for i in range(self.n):
            if self.alive[i]:
                m |= 1 << i
        return m

    def available(self):
        out = []
        for i in range(self.n):
            if not self.alive[i] or self.kind[i] in OBSTACLES:
                continue
            if self.covered(i):
                continue
            if self.seal[i] is not None and self.seal[i] not in self.unlocked:
                continue
            if self.ice[i] > 0:
                continue
            out.append(i)
        return out

    def remaining_plain(self):
        return sum(1 for i in range(self.n) if self.alive[i] and self.is_plain(i))

    def remaining_base(self):
        return sum(1 for i in range(self.n) if self.alive[i] and self.kind[i] in ("plain", "rainbow"))

    def slots(self):
        return sum(self.inv.values()) + self.wild

    def sweep(self):
        opened = []
        for i in range(self.n):
            if not self.alive[i]:
                continue
            if self.kind[i] == "chest":
                if self.mcnt >= self.chest_need[i]:
                    self.alive[i] = False
                    opened.append(i)
            elif self.kind[i] == "pin":
                if all(not self.alive[j] for j in self.pin_need[i]):
                    self.alive[i] = False
                    opened.append(i)
        return opened

    def melt(self, chains):
        if not chains:
            return
        for i in range(self.n):
            if self.alive[i] and self.ice[i] > 0:
                self.ice[i] = max(0, self.ice[i] - chains)

    def resolve(self):
        chains = 0
        guard = 0
        while guard < 20:
            guard += 1
            done = False
            for t, c in list(self.inv.items()):
                if c >= 3:
                    self.inv[t] = c - 3
                    if self.inv[t] == 0:
                        del self.inv[t]
                    chains += 1
                    done = True
            if done:
                continue
            if self.wild >= 3:
                self.wild -= 3
                chains += 1
                continue
            if self.wild >= 1:
                pair = next((t for t, c in self.inv.items() if c == 2), None)
                if pair is not None:
                    del self.inv[pair]
                    self.wild -= 1
                    self.need[pair] = max(0, self.need.get(pair, 0) - 1)
                    chains += 1
                    continue
            if self.wild >= 2:
                one = next((t for t, c in self.inv.items() if c == 1), None)
                if one is not None:
                    del self.inv[one]
                    self.wild -= 2
                    self.need[one] = max(0, self.need.get(one, 0) - 2)
                    chains += 1
                    continue
            break
        if chains:
            self.mcnt += chains
            self.melt(chains)
        return chains

    def replan_budget(self):
        """남은 기본 유물 수에 맞춰 '종류별 남은 개수'를 다시 배분한다.

        열린 세트(슬롯에 들고 있는 1~2개)의 남은 몫은 그 종류로 고정하고,
        나머지는 3의 배수로 새 세트에 나눈다.
        """
        need = {}
        for t, c in self.inv.items():
            need[t] = 3 - c
        fixed = sum(need.values())
        pending = sum(1 for i in range(self.n) if self.alive[i] and self.is_plain(i)
                      and self.type_of[i] is not None)
        free = self.remaining_base() - pending - fixed
        if free < 0:
            return False
        sets = free // 3
        if sets * 3 != free:
            return False
        # 새 세트를 종류별로 고르게 나눈다
        types = list(self.pool)
        self.rng.shuffle(types)
        for k in range(sets):
            t = types[k % len(types)]
            need[t] = need.get(t, 0) + 3
        self.need = need
        return True

    # ------------------------------------------------------------ 선택
    def place(self, i, t):
        """타일 i 를 종류 t 로 집는다. (t=None 이면 무지개)"""
        self.alive[i] = False
        self.plan.append(i)
        if t is None:
            self.kind[i] = "rainbow"
            self.wild += 1
        else:
            if self.type_of[i] is None:
                self.need[t] = self.need.get(t, 0) - 1
                if self.need[t] < 0:
                    self.why = "need<0 t=%s need=%d inv=%s slots=%d" % (t, self.need[t], dict(self.inv), self.slots())
                    return False
                self.type_of[i] = t
            self.inv[t] = self.inv.get(t, 0) + 1
        self.resolve()
        self.max_slots = max(self.max_slots, self.slots())
        if self.slots() >= SLOT_CAP:
            self.why = "cap"
            return False
        self.sweep()
        return True

    def pick_special(self, i):
        k = self.kind[i]
        self.alive[i] = False
        self.plan.append(i)
        if k == "key":
            self.unlocked.add(self.keycol[i])
        elif k == "bomb":
            c, r = self.pos[i]["c"], self.pos[i]["r"]
            for j in range(self.n):
                if not self.alive[j]:
                    continue
                if abs(self.pos[j]["c"] - c) <= 2 and abs(self.pos[j]["r"] - r) <= 2:
                    # 열쇠·순간이동·상자·핀은 폭발로 지우지 않는다(규칙상 지워지지만
                    # 해답이 깨지므로 이런 자리에는 폭발을 놓지 않는다)
                    self.alive[j] = False
            if not self.replan_budget():
                self.bad = True
        elif k == "teleport":
            pass
        self.sweep()

    def rainbow_blocks(self, i):
        m = self.above[i]
        while m:
            b = m & -m
            j = b.bit_length() - 1
            m ^= b
            if self.alive[j] and self.is_plain(j):
                return True
        return False

    def stuck_report(self):
        cov = sum(1 for i in range(self.n) if self.alive[i] and self.covered(i))
        obs = sum(1 for i in range(self.n) if self.alive[i] and self.kind[i] in OBSTACLES)
        seal = sum(1 for i in range(self.n) if self.alive[i] and self.seal[i] and self.seal[i] not in self.unlocked)
        ice = sum(1 for i in range(self.n) if self.alive[i] and self.ice[i] > 0)
        alive = [i for i in range(self.n) if self.alive[i]]
        top = [i for i in alive if not self.covered(i)]
        sample = [(i, self.kind[i], self.pos[i]["l"], bin(self.above[i] & self.alive_mask).count("1")) for i in top[:4]]
        return "alive=%d cov=%d obs=%d seal=%d ice=%d top=%s avail=%d typed=%d inv=%s wild=%d mcnt=%d" % (
            len(alive), cov, obs, seal, ice, sample, len(self.available()),
            sum(1 for i in alive if self.is_plain(i) and self.type_of[i] is not None),
            dict(self.inv), self.wild, self.mcnt)

    def bomb_safe(self, i):
        c, r = self.pos[i]["c"], self.pos[i]["r"]
        for j in range(self.n):
            if not self.alive[j] or j == i:
                continue
            if abs(self.pos[j]["c"] - c) <= 2 and abs(self.pos[j]["r"] - r) <= 2:
                if self.kind[j] != "plain":
                    return False
        return True

    def bomb_plain_damage(self, i):
        c, r = self.pos[i]["c"], self.pos[i]["r"]
        n = 0
        for j in range(self.n):
            if j != i and self.alive[j] and self.is_plain(j):
                if abs(self.pos[j]["c"] - c) <= 2 and abs(self.pos[j]["r"] - r) <= 2:
                    n += 1
        return n

    def bomb_harmless(self, i):
        """지금 눌러도 잃는 기본 유물이 1개 이하인가."""
        c, r = self.pos[i]["c"], self.pos[i]["r"]
        lost = 0
        for j in range(self.n):
            if self.alive[j] and j != i and self.is_plain(j):
                if abs(self.pos[j]["c"] - c) <= 2 and abs(self.pos[j]["r"] - r) <= 2:
                    lost += 1
        return lost <= 1

    # ------------------------------------------------------------ 본체
    def run(self):
        if not self.replan_budget():
            self.why = "budget"
            return None
        steps = 0
        while self.remaining_base() > 0:
            steps += 1
            if steps > self.max_steps:
                self.why = "max-steps"
                return None
            if self.bad:
                self.why = "bomb-budget"
                return None
            self.sweep()
            avail = self.available()
            plains = [i for i in avail if self.is_plain(i) and self.type_of[i] is None]
            typed = [i for i in avail if self.is_plain(i) and self.type_of[i] is not None]
            wilds = [i for i in avail if self.kind[i] == "rainbow"]
            keys = [i for i in avail if self.kind[i] == "key"]
            bombs = [i for i in avail if self.kind[i] == "bomb"]
            ports = [i for i in avail if self.kind[i] == "teleport"]

            sealed_left = any(self.alive[i] and self.seal[i] is not None and
                              self.seal[i] not in self.unlocked for i in range(self.n))

            # 폭발 룬은 슬롯이 빈 처음에, 지우는 수가 3의 배수일 때만 처리한다
            if bombs and not self.inv and not self.wild:
                b = next((x for x in bombs if self.bomb_plain_damage(x) % 3 == 0), None)
                if b is not None:
                    self.pick_special(b)
                    if self.bad:
                        self.why = "bomb-budget"
                        return None
                    continue

            # 순간이동도 처음에 처리해 '진짜 자리바꿈'을 남긴다
            if ports and not self.inv and not self.wild:
                if self.do_teleport(ports[0], plains):
                    continue

            if sealed_left and keys:
                self.pick_special(keys[0])
                continue

            # 이미 정해진 타입이 있는 타일은 먼저 처리(순간이동 짝)
            cur_slots = self.slots()
            def typed_ok(i):
                t = self.type_of[i]
                c = self.inv.get(t, 0)
                if c >= 2:
                    return True                      # 집으면 바로 3매칭
                if self.need.get(t, 0) <= 0:
                    return False                     # 남은 몫이 없다
                return cur_slots < SLOT_CAP - 1 or c == 2
            safe_typed = [i for i in typed if typed_ok(i)]
            if safe_typed and self.rng.random() < 0.7:
                i = safe_typed[0]
                if not self.place(i, self.type_of[i]):
                    self.why = self.why or "typed-place"
                    return None
                continue

            # 무지개를 낄 수 있으면(짝이 있으면) 무지개로 닫는다
            pair_types = [t for t, c in self.inv.items() if c == 2 and self.need.get(t, 0) >= 1]
            if (wilds and self.wild == 0 and pair_types and
                    (self.rng.random() < 0.8 or self.rainbow_blocks(wilds[0]))):
                if not self.place(wilds[0], None):
                    self.why = "rainbow-place"
                    return None
                continue

            if not plains and not wilds:
                if bombs:
                    b = next((x for x in bombs if self.bomb_plain_damage(x) % 3 == 0), None)
                    if b is None:
                        self.why = "bomb-unsafe"
                        return None
                    self.pick_special(b)
                    if self.bad:
                        self.why = "bomb-budget"
                        return None
                    continue
                if ports:
                    if self.do_teleport(ports[0], plains):
                        continue
                self.why = "stuck-no-plain: " + self.stuck_report()
                return None

            slots = self.slots()
            if slots + 1 >= SLOT_CAP:
                # 반드시 닫아야 한다
                closed = False
                for t, c in list(self.inv.items()):
                    if c == 2 and self.need.get(t, 0) >= 1 and plains:
                        i = self.rng.choice(plains)
                        if not self.place(i, t):
                            self.why = "close-place"
                            return None
                        closed = True
                        break
                if closed:
                    continue
                if wilds and self.wild == 0:
                    for t, c in list(self.inv.items()):
                        if c == 2 and self.need.get(t, 0) == 1:
                            if not self.place(wilds[0], None):
                                self.why = "close-wild"
                                return None
                            closed = True
                            break
                if closed:
                    continue
                # 닫을 수 없으면 새로 열지 않고 보류 → 다른 수
                if ports and self.do_teleport(ports[0], plains):
                    continue
                if bombs and self.bomb_safe(bombs[0]) and self.bomb_harmless(bombs[0]):
                    self.pick_special(bombs[0])
                    continue
                self.why = "cap-no-action"
                return None

            if not plains:
                # 무지개만 남았는데 짝이 없다 → 이 시드는 버린다
                self.why = "rainbow-alone"
                return None

            # 정책: 목표 슬롯(peak)을 넘지 않게 — 넘으면 반드시 닫는다
            pair_now = [t for t, c in self.inv.items() if c == 2 and self.need.get(t, 0) >= 1]
            if slots >= self.peak or slots >= SLOT_CAP - 2:
                # 6칸: 반드시 닫기 / 5칸: 한 짝을 만들어 두기
                if pair_now:
                    want = "close"
                elif any(c == 1 for c in self.inv.values()):
                    want = "extend"
                else:
                    self.why = "peak-no-close slots=%d" % slots
                    return None
            elif slots == self.peak - 1:
                want = "close" if pair_now else "extend"
            else:
                r = self.rng.random()
                if r < 0.40:
                    want = "open"
                elif r < 0.78:
                    want = "extend"
                else:
                    want = "close"

            if want == "close":
                cands = [t for t, c in self.inv.items() if c == 2 and self.need.get(t, 0) >= 1]
                if cands:
                    t = self.rng.choice(cands)
                    i = self.rng.choice(plains)
                    if not self.place(i, t):
                        self.why = "want-close-place"
                        return None
                    continue
                # 무지개로 닫기
                if wilds and self.wild == 0:
                    cands = [t for t, c in self.inv.items() if c == 2 and self.need.get(t, 0) == 1]
                    if cands:
                        if not self.place(wilds[0], None):
                            self.why = "want-close-wild"
                            return None
                        continue
                want = "extend"

            if want == "extend":
                cands = [t for t, c in self.inv.items() if c == 1 and self.need.get(t, 0) >= 1]
                if wilds and self.wild == 0:
                    pair_making = [t for t in cands if self.need.get(t, 0) >= 2]
                    if pair_making:
                        cands = pair_making
                if cands:
                    t = self.rng.choice(cands)
                    i = self.rng.choice(plains)
                    if not self.place(i, t):
                        self.why = "extend-place"
                        return None
                    continue
                want = "open"

            # 새 세트 열기 — 남은 몫이 3의 배수인 종류만 (끝까지 채울 수 있을 때만)
            pending_n = sum(1 for i in range(self.n) if self.alive[i] and self.is_plain(i)
                            and self.type_of[i] is not None)
            spare = (self.remaining_plain() - pending_n -
                     sum(3 - c for c in self.inv.values()))
            if spare < 3:
                want = "extend"
                cands = []
            else:
                cands = [t for t, v in self.need.items() if v >= 3 and t not in self.inv]
            if not cands:
                cands = [t for t, v in self.need.items() if v >= 1 and self.inv.get(t, 0) == 0]
            if not cands:
                # 열 수 있는 게 없으면 닫기/늘리기
                t = self.rng.choice(list(self.inv.keys())) if self.inv else None
                if t is None:
                    self.why = "no-open-type"
                    return None
                i = self.rng.choice(plains)
                if not self.place(i, t):
                    self.why = "open-fallback-place"
                    return None
                continue
            t = self.rng.choice(cands)
            i = self.rng.choice(plains)
            if not self.place(i, t):
                self.why = "open-place"
                return None

        # 남은 슬롯은 비어 있어야 클리어
        if self.inv or self.wild:
            self.why = "leftover inv=%s wild=%d need=%d base=%d %s" % (
                dict(self.inv), self.wild, sum(self.need.values()),
                self.remaining_base(), self.stuck_report())
            return None
        return self.plan

    def do_teleport(self, i, plains):
        """살아 있는 기본 유물 둘의 종류를 (가능하면 미리 정해) 맞바꾼다."""
        pool = [j for j in range(self.n) if self.alive[j] and self.is_plain(j)
                and not self.seal[j] and self.ice0[j] == 0]
        if len(pool) < 2:
            # 짝이 될 유물이 모자라면 그냥 집는다 (짝은 조립 단계에서 채운다)
            self.alive[i] = False
            self.plan.append(i)
            self.sweep()
            return True
        untyped = [j for j in pool if self.type_of[j] is None]
        if len(untyped) < 2:
            self.alive[i] = False
            self.plan.append(i)
            self.sweep()
            return True

        a, b = self.rng.sample(untyped, 2)
        types = [t for t, v in self.need.items() if v >= 3 and self.inv.get(t, 0) == 0]
        self.alive[i] = False
        self.plan.append(i)
        if len(types) >= 2:
            ta, tb = self.rng.sample(types, 2)
            self.pre_type[a] = ta
            self.pre_type[b] = tb
            self.need[ta] -= 1
            self.need[tb] -= 1
            self.type_of[a], self.type_of[b] = tb, ta
        self.pos_swap = getattr(self, "pos_swap", {})
        self.pos_swap[i] = (a, b)
        self.sweep()
        return True


LAST_FAIL = [None]


def make_stage(diff, no, seed):
    """한 판을 만든다. 실패하면 None (이유는 LAST_FAIL)."""
    rng = random.Random(seed)
    b = band_of(diff, no)
    base_total = lerp_int(b["tiles"][0], b["tiles"][1], b["a"], b["b"], no)
    nlayers = b["layers"]
    feats = b["feats"]
    want_bombs = feats.get("bombs", 0)
    want_keys = feats.get("keys", 0)
    want_ports = feats.get("teleports", 0)
    obstacles = feats.get("pins", 0) + feats.get("chests", 0)
    rainbows = feats.get("rainbows", 0)

    total = base_total
    for adj in range(6):
        built = _try_total(diff, no, b, rng, total, nlayers, feats, want_bombs,
                           want_keys, want_ports, obstacles, rainbows)
        if built == "parity":
            # 기본 유물 수가 3의 배수가 되게 타일을 0~2개 늘려 다시 짠다
            total += 1
            continue
        if built is None:
            return None
        return built
    LAST_FAIL[0] = "geometry"
    return None


def _try_total(diff, no, b, rng, total, nlayers, feats, want_bombs, want_keys,
               want_ports, obstacles, rainbows):
    positions = make_positions(total, nlayers, rng)
    n = len(positions)
    above, covers = build_geometry(positions)
    rank = peel_rank(positions, above, rng)

    kind = ["plain"] * n
    ice0 = [0] * n
    seal = [None] * n
    keycol = [None] * n
    pin_need = [[] for _ in range(n)]
    chest_need = [0] * n
    taken = set()

    # ---- 폭발: 처음부터 집을 수 있고(위가 빈), 3×3 안 타일 수가 3의 배수이며
    #      서로 겹치지 않는 자리. 해답의 3매칭 산수를 깨지 않는다.
    def area_tiles(i):
        c, r = positions[i]["c"], positions[i]["r"]
        return [j for j in range(n) if j != i and
                abs(positions[j]["c"] - c) <= 2 and abs(positions[j]["r"] - r) <= 2]

    bombs = []
    bomb_area = set()
    cand = [i for i in range(n) if above[i] == 0]
    cand.sort(key=lambda i: (len(area_tiles(i)) % 3 != 0, len(area_tiles(i)),
                             -positions[i]["l"], rng.random()))
    for i in cand:
        if len(bombs) >= want_bombs:
            break
        area = set(area_tiles(i))
        if len(area) % 3 != 0 or (area & bomb_area):
            continue
        bombs.append(i)
        bomb_area |= area
        taken.add(i)

    def in_bomb_area(i):
        c, r = positions[i]["c"], positions[i]["r"]
        for bb in bombs:
            if abs(positions[bb]["c"] - c) <= 2 and abs(positions[bb]["r"] - r) <= 2:
                return True
        return False

    # ---- 열쇠: 앞쪽 · 위를 적게 덮는 자리
    key_cand = [i for i in range(n) if 0.04 <= rank[i] <= 0.45 and i not in taken]
    key_cand.sort(key=lambda i: (covers[i], rank[i], rng.random()))
    keys = [i for i in key_cand if not in_bomb_area(i)][:want_keys]
    if len(keys) < want_keys:
        LAST_FAIL[0] = "keys"
        return None
    taken |= set(keys)

    # ---- 순간이동
    port_cand = [i for i in range(n) if 0.05 <= rank[i] <= 0.60 and i not in taken]
    # 처음부터 집을수 있는(위가 빈) 자리를 먼저 — 순간이동이 진짜로 자리를 바꾸게
    port_cand.sort(key=lambda i: (above[i] != 0, covers[i], rng.random()))
    ports = [i for i in port_cand if not in_bomb_area(i)][:want_ports]
    if len(ports) < want_ports:
        LAST_FAIL[0] = "ports"
        return None
    taken |= set(ports)

    # ---- 장애물(핀·상자): 위를 적게 덮고, 특수를 덮지 않는 자리
    obs_pool = [i for i in range(n) if i not in taken and not in_bomb_area(i)]
    obs_pool.sort(key=lambda i: (covers[i], -rank[i], rng.random()))
    obs = []
    for i in obs_pool:
        if len(obs) >= obstacles:
            break
        if covers[i] > 8 or rank[i] < 0.30:
            continue
        if any((above[i] >> j) & 1 for j in taken):
            continue
        obs.append(i)
        taken.add(i)
    if len(obs) < obstacles:
        LAST_FAIL[0] = "obstacles"
        return None
    chests = obs[:feats.get("chests", 0)]
    pins = obs[feats.get("chests", 0):]

    for i in bombs:
        kind[i] = "bomb"
    for i in keys:
        kind[i] = "key"
    for i in ports:
        kind[i] = "teleport"
    for i in chests:
        kind[i] = "chest"
    for i in pins:
        kind[i] = "pin"

    # ---- 무지개: 아무것도 덮지 않는(위가 빈) 타일 중 뒤쪽
    if rainbows:
        free_top = [i for i in range(n) if i not in taken and above[i] == 0 and not in_bomb_area(i)]
        free_top.sort(key=lambda i: -rank[i])
        if len(free_top) < rainbows:
            LAST_FAIL[0] = "rainbow"
            return None
        for i in free_top[:rainbows]:
            kind[i] = "rainbow"
            taken.add(i)

    plain_pool = [i for i in range(n) if kind[i] == "plain"]

    # ---- 기본 유물 수 확인
    plain_count = len(plain_pool)
    base_count = plain_count + sum(1 for i in range(n) if kind[i] == "rainbow")
    if base_count % 3 != 0:
        return "parity"
    if plain_count < 6:
        LAST_FAIL[0] = "too-few-plain"
        return None

    # ---- 얼음: 뒤쪽 기본 유물
    ice_n = feats.get("ice", 0)
    ice_pool = sorted([i for i in plain_pool if rank[i] > 0.45], key=lambda i: -rank[i])
    for i in ice_pool[:min(ice_n, max(0, len(ice_pool) - 3))]:
        ice0[i] = 2 if (no >= 61 and rank[i] > 0.75) else 1
    iced = set(i for i in plain_pool if ice0[i])

    # 어떤 타일 위에 (겹겹이) 봉인이 있으면 그 아래는 열쇠로도 못 연다 → 봉인 금지
    def over_closure(i):
        out = set()
        stack = [i]
        while stack:
            cur = stack.pop()
            m = above[cur]
            while m:
                b2 = m & -m
                j = b2.bit_length() - 1
                m ^= b2
                if j not in out:
                    out.add(j)
                    stack.append(j)
        return out

    # ---- 색상 봉인: 열쇠 뒤쪽, 얼음이 아니고 열쇠를 덮지 않는 기본 유물
    seal_n = feats.get("seals", 0)
    colors = [BASE_TYPES[k % len(BASE_TYPES)] for k in range(len(keys))]
    for kk, ki in enumerate(sorted(keys)):
        keycol[ki] = colors[kk]
    if seal_n:
        if not keys:
            LAST_FAIL[0] = "seal-no-key"
            return None
        kpos = min(rank[k] for k in keys)
        # 열쇠 위에(겹겹이) 봉인이 있으면 열쇠를 영영 못 꺼낸다 → 그 자리는 봉인 금지
        above_keys = set()
        for k in keys:
            above_keys |= over_closure(k)
        seal_pool = [i for i in plain_pool
                     if i not in iced and rank[i] > kpos + 0.01
                     and i not in above_keys]
        seal_pool.sort(key=lambda i: rank[i])
        rng.shuffle(seal_pool)
        seal_pool.sort(key=lambda i: rank[i])
        for idx, i in enumerate(seal_pool[:seal_n]):
            seal[i] = colors[idx % len(colors)]

    # ---- 핀·상자 조건
    early_plain = sorted(plain_pool, key=lambda i: rank[i])
    for i in pins:
        k = 2 if no < 60 else 3
        need = [j for j in early_plain if j != i][:k]
        if len(need) < 2:
            LAST_FAIL[0] = "pin-need"
            return None
        pin_need[i] = need
    for i in chests:
        chest_need[i] = 2 if no < 50 else (3 if no < 80 else 4)

    # ---- 이 판에서 쓸 기본 룬 종류
    ntypes = min(len(BASE_TYPES), max(4, int(b["base"])))
    pool = list(BASE_TYPES)
    rng.shuffle(pool)
    pool = pool[:ntypes]
    for c in colors:
        if c not in pool:
            pool.append(c)

    peak = rng.randint(int(b["peak"][0]), int(b["peak"][1]))

    P = Planner(positions, above, kind, ice0, seal, keycol, pin_need, chest_need,
                peak, pool, rng)
    plan = P.run()
    if plan is None:
        LAST_FAIL[0] = "plan:" + P.why
        return None

    tiles = []
    swap = getattr(P, "pos_swap", {})
    for i, p in enumerate(positions):
        t = {"c": p["c"], "r": p["r"], "l": p["l"]}
        k = P.kind[i]
        if k == "plain":
            if i in P.pre_type:
                t["t"] = P.pre_type[i]
            elif P.type_of[i] is None:
                if P.alive[i]:
                    LAST_FAIL[0] = "untyped-alive"
                    return None
                t["t"] = rng.choice(list(BASE_TYPES))
            else:
                t["t"] = P.type_of[i]
        else:
            t["t"] = k
        if keycol[i]:
            t["keyColor"] = keycol[i]
        if seal[i]:
            t["seal"] = seal[i]
        if ice0[i]:
            t["ice"] = ice0[i]
        if chest_need[i]:
            t["needs"] = chest_need[i]
        if pin_need[i]:
            t["needs"] = pin_need[i]
        if i in swap:
            t["swap"] = list(swap[i])
        tiles.append(t)

    # 순간이동 룬에는 반드시 짝이 있어야 한다 (안 집혔으면 아무 기본 둘)
    for i, t in enumerate(tiles):
        if t["t"] != "teleport" or "swap" in t:
            continue
        spare = [j for j in range(n) if tiles[j]["t"] in BASE_TYPES and j != i
                 and not tiles[j].get("seal") and not tiles[j].get("ice")]
        by_type = {}
        for j in spare:
            by_type.setdefault(tiles[j]["t"], []).append(j)
        if len(by_type) < 2:
            LAST_FAIL[0] = "teleport-pair"
            return None
        a = by_type[sorted(by_type.keys())[0]][0]
        b = by_type[sorted(by_type.keys())[1]][0]
        t["swap"] = [a, b]

    return {"tiles": tiles, "plan": plan, "peak_plan": P.max_slots, "peak": peak,
            "kinds": ntypes, "layers": nlayers}


def stage_spec(diff, no, built, res):
    cfg = DIFF_CFG[diff]
    b = band_of(diff, no)
    tiles = built["tiles"]
    nbase = sum(1 for t in tiles if t["t"] in BASE_TYPES or t["t"] == "rainbow")
    matches = nbase // 3
    has_bomb = any(t["t"] == "bomb" for t in tiles)
    tools = {"undo": cfg["undo"], "hint": cfg["hint"],
             "bomb": (2 if diff != "hard" else 1) if has_bomb else 0}
    star2 = matches * 100 + cfg["star_bonus"]
    limit = None
    if b["limit"]:
        limit = built["plan_len"] + (2 if no >= 91 else 3)
        if diff == "normal" and no < 91:
            limit = None
    tip = TIPS[b["tip"]]
    if limit:
        tip = TIPS["limit"]
    return {
        "id": 0,
        "difficulty": diff,
        "no": no,
        "name": NAMES[(no - 1) % len(NAMES)],
        "tip": tip,
        "tools": tools,
        "star2": star2,
        "reward": cfg["reward"] + no * cfg["reward_step"],
        "par": res["moves"],
        "limit": limit,
        "tiles": tiles,
        "solution": built["plan"],
    }


# ---------------------------------------------------------------- 검증·선택
def evaluate(diff, no, built):
    stage = {"id": no, "tiles": built["tiles"]}
    p = Puzzle(stage)
    rep = p.run_path(built["plan"])
    if not rep["ok"]:
        return None
    r = p.solve(node_limit=260000, time_limit=6.0)
    if not r["solved"]:
        # 해답 재생으로 이미 증명됐지만, 탐색도 되면 더 좋다
        r["solved_by_plan"] = True
        r["moves"] = len(built["plan"])
        r["peak"] = rep.get("peak", built["peak_plan"])
    greedy = p.greedy_clear()
    b = band_of(diff, no)
    if not b["greedy_pass"] and greedy:
        return None
    lo, hi = b["peak"]
    if r["solved"] and not (lo <= r["peak"] <= hi):
        # 해답 경로 자체가 목표 압박을 보여주면 통과
        if not (lo <= built["peak_plan"] <= SLOT_CAP):
            return None
    return r


def try_stage(diff, no, attempts=90, verbose=False):
    t0 = time.time()
    b = band_of(diff, no)
    for k in range(attempts):
        seed = (no * 7919 + k * 104729 + (DIFFICULTIES.index(diff) + 1) * 3571)
        built = make_stage(diff, no, seed)
        if not built:
            continue
        built["plan_len"] = len(built["plan"])
        r = evaluate(diff, no, built)
        if not r:
            continue
        spec = stage_spec(diff, no, built, r)
        meta = dict(tries=k + 1, secs=time.time() - t0, peak=r["peak"],
                    plan_peak=built["peak_plan"], moves=r["moves"], greedy=False,
                    solved=r["solved"], nodes=r["nodes"])
        if verbose:
            print("    %s-%d seed#%d tiles=%d kinds=%d layers=%d peak=%d plan=%d greedy=%s solved=%s" % (
                diff, no, k, len(built["tiles"]), built["kinds"], built["layers"],
                r["peak"], built["peak_plan"], False, r["solved"]))
        return spec, meta
    return None, dict(tries=attempts, secs=time.time() - t0)


def worker(job):
    diff, no, verbose = job
    spec, meta = try_stage(diff, no, verbose=verbose)
    return diff, no, spec, meta


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--diff", choices=list(DIFFICULTIES) + ["all"], default="all")
    ap.add_argument("--only", default=None, help="예: hard-37")
    ap.add_argument("--from-no", type=int, default=1)
    ap.add_argument("--to-no", type=int, default=100)
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--verbose", action="store_true")
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--out", default=os.path.join(GAME, "data", "stages.json"))
    args = ap.parse_args(argv)

    diffs = list(DIFFICULTIES) if args.diff == "all" else [args.diff]
    jobs = []
    for d in diffs:
        for no in range(1, 101):
            if args.only and args.only != "%s-%d" % (d, no):
                continue
            if not (args.from_no <= no <= args.to_no):
                continue
            jobs.append((d, no, args.verbose))

    if not jobs:
        print("no jobs")
        return 2

    t0 = time.time()
    results = {}
    if args.jobs > 1 and len(jobs) > 1:
        with mp.Pool(args.jobs) as pool:
            for diff, no, spec, meta in pool.imap_unordered(worker, jobs):
                results[(diff, no)] = (spec, meta)
                if spec:
                    print("OK  %-6s %3d  tiles=%2d kinds=%2d layers=%d peak=%d plan=%d tries=%2d %5.1fs" % (
                        diff, no, len(spec["tiles"]), len({t["t"] for t in spec["tiles"]}),
                        len({t["l"] for t in spec["tiles"]}), meta["peak"], meta["plan_peak"],
                        meta["tries"], meta["secs"]))
                else:
                    print("FAIL %-6s %3d (%d tries, %.1fs)" % (diff, no, meta["tries"], meta["secs"]))
                sys.stdout.flush()
    else:
        for job in jobs:
            diff, no, spec, meta = worker(job)
            results[(diff, no)] = (spec, meta)
            print("%s %-6s %3d" % ("OK " if spec else "FAIL", diff, no))

    failed = [k for k, v in results.items() if v[0] is None]
    print("\n%d/%d generated in %.1fs" % (len(jobs) - len(failed), len(jobs), time.time() - t0))
    if failed:
        print("FAILED:", failed, file=sys.stderr)
        return 1
    if args.dry:
        return 0

    old = None
    partial = (args.diff != "all" or args.from_no != 1 or args.to_no != 100 or args.only)
    if os.path.exists(args.out) and partial:
        with open(args.out, "r", encoding="utf-8") as fp:
            old = json.load(fp)

    data = {"schemaVersion": 3, "gameId": "runebreak",
            "board": {"cols": 5, "rows": 6, "unit": 2, "layers": MAX_LAYERS},
            "difficulties": {}}
    gid = 1
    for d in DIFFICULTIES:
        arr = []
        for no in range(1, 101):
            spec = results.get((d, no), (None,))[0]
            if spec is None:
                keep = (old or {}).get("difficulties", {}).get(d) or []
                if len(keep) < no:
                    print("missing %s-%d and no saved stage to keep" % (d, no), file=sys.stderr)
                    return 1
                spec = keep[no - 1]
            spec["id"] = gid
            gid += 1
            arr.append(spec)
        data["difficulties"][d] = arr

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fp:
        json.dump(data, fp, ensure_ascii=False, separators=(",", ":"))
        fp.write("\n")
    size = os.path.getsize(args.out)
    print("wrote %s (%d stages, %.1f KB)" % (args.out, gid - 1, size / 1024.0))
    return 0


if __name__ == "__main__":
    sys.exit(main())
