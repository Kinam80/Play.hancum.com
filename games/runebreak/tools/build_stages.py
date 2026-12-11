#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
RUNEBREAK 스테이지 빌더 — Easy / Normal / Hard 각 100 (총 300)
==============================================================

`data/stages.json` 을 만든다. 기획서 1.8 로드맵 구간을 세 난이도에 모두 적용하고,
난이도마다 타일 수·레이어·유물 종류·장애물 밀도·별점 컷을 다르게 잡는다.

  * 1–5    기본 선택·슬롯·3매칭
  * 6–10   레이어와 가려진 유물
  * 11–15  폭발 룬
  * 16–20  열쇠 룬 · 색상 봉인
  * 21–30  무지개 수정 · 순간이동 룬(26~)
  * 31–45  얼음 봉인 · 금속 핀(38~) · 저주받은 상자(41~)
  * 46–60  두 가지 이상 장애물 조합
  * 61–80  레이어 증가 · 슬롯 압박 · 행동 제한(난이도 높은 쪽)
  * 81–100 복합 봉인 · 고난도 전략

모든 스테이지는 만들자마자 `verify_stages.py` 의 솔버로 "클리어 가능 경로"를
증명하고, 증명되지 않은 판은 버리고 다시 만든다.

    python3 tools/build_stages.py                 # 300개 생성 + 검증
    python3 tools/build_stages.py --diff hard     # 하드만
    python3 tools/build_stages.py --only hard-37  # 한 판만
    python3 tools/build_stages.py --dry           # 저장하지 않고 통계만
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

from verify_stages import Puzzle, BASE_TYPES, DIFFICULTIES  # noqa: E402

# 레이어별로 놓을 수 있는 위치 (반칸 단위, 유물은 2×2 반칸을 차지)
LAYER_POS = [
    [(c, r) for c in (0, 2, 4, 6, 8) for r in (0, 2, 4, 6, 8, 10)],   # L0 30
    [(c, r) for c in (1, 3, 5, 7) for r in (1, 3, 5, 7, 9)],          # L1 20
    [(c, r) for c in (0, 2, 4, 6, 8) for r in (1, 3, 5, 7, 9)],       # L2 25
    [(c, r) for c in (1, 3, 5, 7) for r in (0, 2, 4, 6, 8, 10)],      # L3 24
]

# ---------------------------------------------------------------- 난이도 설정
DIFF_CFG = {
    "easy": dict(label="이지", tile_base=12, tile_slope=0.26, types_start=3,
                 types_step=9, undo=4, hint=4, star_bonus=40, reward=11, reward_step=1,
                 min_peak=(2, 4, 4), obstacle_scale=0.62),
    "normal": dict(label="노말", tile_base=15, tile_slope=0.34, types_start=4,
                   types_step=7, undo=3, hint=3, star_bonus=120, reward=22, reward_step=2,
                   min_peak=(3, 5, 5), obstacle_scale=1.0),
    "hard": dict(label="하드", tile_base=18, tile_slope=0.40, types_start=4,
                 types_step=5, undo=2, hint=2, star_bonus=200, reward=33, reward_step=3,
                 min_peak=(4, 5, 6), obstacle_scale=1.35),
}

# (시작, 끝, 보통 난이도 기준 기믹 수)
BANDS = [
    (1, 10, dict()),
    (11, 15, dict(bombs=1)),
    (16, 20, dict(bombs=1, keys=1, seals=2)),
    (21, 25, dict(bombs=1, keys=1, seals=2, rainbows=2)),
    (26, 30, dict(bombs=1, keys=1, seals=2, rainbows=2, teleports=1)),
    (31, 37, dict(bombs=1, keys=1, seals=3, rainbows=2, teleports=1, ice=3)),
    (38, 40, dict(bombs=1, keys=1, seals=3, rainbows=2, teleports=1, ice=3, pins=1)),
    (41, 45, dict(bombs=1, keys=2, seals=3, rainbows=2, teleports=1, ice=3, pins=1, chests=1)),
    (46, 55, dict(bombs=2, keys=2, seals=4, rainbows=3, teleports=1, ice=4, pins=2, chests=1)),
    (56, 60, dict(bombs=2, keys=2, seals=4, rainbows=3, teleports=2, ice=4, pins=2, chests=2)),
    (61, 70, dict(bombs=2, keys=2, seals=4, rainbows=3, teleports=2, ice=5, pins=2, chests=2)),
    (71, 80, dict(bombs=2, keys=3, seals=5, rainbows=3, teleports=2, ice=6, pins=3, chests=2)),
    (81, 90, dict(bombs=3, keys=3, seals=6, rainbows=3, teleports=2, ice=6, pins=3, chests=3)),
    (91, 100, dict(bombs=3, keys=3, seals=6, rainbows=4, teleports=3, ice=7, pins=3, chests=3)),
]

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
    "tight": "슬롯 압박이 심한 구간이에요. 3개를 모을 수 있는 유물부터 정확히 고르세요.",
    "limit": "이번 유적은 행동 수가 정해져 있어요. 남은 수를 보며 최선의 한 수만 두세요.",
    "final": "모든 봉인이 모였습니다. 하나씩 풀어 유적의 심장을 여세요.",
}

# 구간 이름 (스테이지 목록의 챕터 머리글)
CHAPTERS = [
    (1, 10, "입문 · 룬의 기초"),
    (11, 20, "폭발 룬과 열쇠"),
    (21, 30, "무지개와 순간이동"),
    (31, 45, "얼음과 금속 핀"),
    (46, 60, "복합 장애물"),
    (61, 80, "높은 탑 · 슬롯 압박"),
    (81, 100, "복합 봉인 · 최종 구간"),
]


def band_of(no):
    for a, b, f in BANDS:
        if a <= no <= b:
            return dict(f)
    return {}


def chapter_of(no):
    for a, b, title in CHAPTERS:
        if a <= no <= b:
            return title
    return ""


def feature_counts(diff, no):
    f = band_of(no)
    sc = DIFF_CFG[diff]["obstacle_scale"]
    out = dict(bombs=0, keys=0, seals=0, rainbows=0, teleports=0, ice=0, pins=0, chests=0)
    for k, v in f.items():
        if k in ("seals", "ice", "pins", "chests"):
            v = int(round(v * sc)) if sc != 1.0 else v
            if v <= 0 and f.get(k):
                v = 1
        if k == "teleports":
            v = min(v, 1) if diff == "easy" else v
            if diff == "hard" and v:
                v = min(2, v)
        if k == "rainbows" and diff == "easy":
            v = min(v, 3)
        if k == "bombs" and diff != "hard":
            v = min(v, 2)
        out[k] = v
    return out


def layer_plan(diff, no):
    """[L0, L1, L2, L3] 비율."""
    if diff == "easy":
        if no <= 5:
            return [1, 0, 0, 0]
        if no <= 25:
            return [0.74, 0.26, 0, 0]
        if no <= 55:
            return [0.58, 0.30, 0.12, 0]
        return [0.52, 0.28, 0.20, 0]
    if diff == "normal":
        if no <= 4:
            return [1, 0, 0, 0]
        if no <= 20:
            return [0.64, 0.36, 0, 0]
        if no <= 45:
            return [0.52, 0.30, 0.18, 0]
        if no <= 80:
            return [0.44, 0.28, 0.18, 0.10]
        return [0.40, 0.26, 0.20, 0.14]
    if no <= 3:
        return [1, 0, 0, 0]
    if no <= 12:
        return [0.62, 0.38, 0, 0]
    if no <= 35:
        return [0.46, 0.30, 0.24, 0]
    if no <= 70:
        return [0.40, 0.26, 0.20, 0.14]
    return [0.36, 0.26, 0.22, 0.16]


def tile_total(diff, no):
    c = DIFF_CFG[diff]
    n = c["tile_base"] + int(round(no * c["tile_slope"]))
    return n


def spread(total, fr):
    """비율을 정수 개수로 바꾸고, 레이어 용량을 넘지 않게 조정."""
    caps = [len(p) for p in LAYER_POS]
    counts = [0, 0, 0, 0]
    acc = 0
    used = 0
    for i in range(4):
        acc += fr[i]
        want = int(round(total * acc)) - used
        counts[i] = max(0, min(want, caps[i]))
        used += counts[i]
    # 남거나 모자라면 뒤 레이어부터 채운다
    diffn = total - sum(counts)
    guard = 0
    while diffn != 0 and guard < 200:
        guard += 1
        if diffn > 0:
            for i in (0, 2, 3, 1):
                if counts[i] < caps[i]:
                    counts[i] += 1
                    diffn -= 1
                    break
            else:
                break
        else:
            for i in (3, 2, 1, 0):
                if counts[i] > 0:
                    counts[i] -= 1
                    diffn += 1
                    break
            else:
                break
    return counts


def make_positions(diff, no, rng):
    total = tile_total(diff, no)
    fr = layer_plan(diff, no)
    counts = spread(total, fr)

    feats = feature_counts(diff, no)
    obstacles = feats["pins"] + feats["chests"]
    specials = feats["bombs"] + feats["keys"] + feats["teleports"]

    # 특수·장애물을 빼고 남은 기본 유물이 3의 배수(≥6)가 되게 조정
    def ok():
        left = sum(counts) - specials - obstacles
        return left >= 6 and left % 3 == 0

    guard = 0
    while not ok() and guard < 400:
        guard += 1
        if sum(counts) - specials - obstacles < 6:
            for i in (0, 2, 3, 1):
                if counts[i] < len(LAYER_POS[i]):
                    counts[i] += 1
                    break
            else:
                break
        else:
            for i in (3, 2, 1, 0):
                if counts[i] > 2:
                    counts[i] -= 1
                    break
            else:
                break
    if not ok():
        raise RuntimeError("cannot satisfy tile-count constraint for %s-%s" % (diff, no))

    total = sum(counts)
    positions = []
    cx, cy = 4.5, 5.5
    for layer in range(4):
        pool = LAYER_POS[layer][:]
        rng.shuffle(pool)
        pool.sort(key=lambda p: (abs(p[0] - cx) + abs(p[1] - cy)) + rng.random() * 3.4)
        for (c, r) in pool[:counts[layer]]:
            positions.append({"c": c, "r": r, "l": layer})
    return positions, feats


def build_geometry(positions, skip=()):
    n = len(positions)
    c = [p["c"] for p in positions]
    r = [p["r"] for p in positions]
    l = [p["l"] for p in positions]
    above = [0] * n
    for i in range(n):
        for j in range(n):
            if l[j] <= l[i]:
                continue
            if c[i] < c[j] + 2 and c[j] < c[i] + 2 and r[i] < r[j] + 2 and r[j] < r[i] + 2:
                above[i] |= 1 << j
    skipmask = 0
    for i in skip:
        skipmask |= 1 << i
    covers = [0] * n
    for i in range(n):
        m = above[i]
        while m:
            b = m & -m
            covers[b.bit_length() - 1] += 1
            m ^= b
    return above, covers, skipmask


def peel_order(n, above, skipmask, rng):
    mask = ((1 << n) - 1) & ~skipmask
    order = []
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
            return None
        # 아래를 많이 덮는(위층) 타일을 조금 더 앞에 두고, 상위 4개 중 무작위
        cands.sort(key=lambda i: (-bin(above[i]).count("1"), rng.random()))
        i = cands[rng.randrange(min(len(cands), 4))]
        order.append(i)
        mask &= ~(1 << i)
    return order


def pick_from_range(order, lo, hi, k, exclude, rng):
    lo_i = int(len(order) * lo)
    hi_i = max(lo_i + k, int(len(order) * hi))
    pool = [i for i in order[lo_i:hi_i] if i not in exclude]
    if len(pool) < k:
        pool = [i for i in order if i not in exclude]
    if len(pool) < k:
        return []
    return rng.sample(pool, k)


def make_stage(diff, no, seed):
    rng = random.Random(seed)
    positions, feats = make_positions(diff, no, rng)
    n = len(positions)
    above, covers, _ = build_geometry(positions)

    # 1) 전체 공간 순서 (장애물 없이) — 특수/장애물 자리 고르기
    base_order = peel_order(n, above, 0, rng)
    if base_order is None:
        return None

    special_idx = set()
    teleport_idx = set()
    bomb_idx = set()
    key_idx = set()
    if feats["bombs"]:
        bomb_idx = set(pick_from_range(base_order, 0.04, 0.42, feats["bombs"], special_idx, rng))
        special_idx |= bomb_idx
    if feats["keys"]:
        key_idx = set(pick_from_range(base_order, 0.16, 0.52, feats["keys"], special_idx, rng))
        special_idx |= key_idx
    if feats["teleports"]:
        teleport_idx = set(pick_from_range(base_order, 0.30, 0.62, feats["teleports"], special_idx, rng))
        special_idx |= teleport_idx

    # 2) 장애물 자리: 아래를 적게 덮고, 순서상 뒤쪽
    obs_want = feats["pins"] + feats["chests"]
    obs_pool = [i for i in base_order[int(len(base_order) * 0.42):] if i not in special_idx]
    # 특수 타일을 덮는 자리는 피한다 (특수가 갇히면 답답하다)
    def covers_special(i):
        for j in special_idx:
            if above[j] & (1 << i):
                return True
        return False
    obs_pool = [i for i in obs_pool if not covers_special(i)]
    obs_pool.sort(key=lambda i: (covers[i], -positions[i]["l"], rng.random()))
    obs = obs_pool[:obs_want]
    if len(obs) < obs_want:
        rest = [i for i in range(n) if i not in special_idx and i not in obs]
        rng.shuffle(rest)
        obs += rest[:obs_want - len(obs)]
    chest_idx = set(obs[:feats["chests"]])
    pin_idx = set(obs[feats["chests"]:feats["chests"] + feats["pins"]])
    obstacle_idx = chest_idx | pin_idx

    # 3) 장애물을 뺀 나머지의 최종 순서
    skipmask = 0
    for i in obstacle_idx:
        skipmask |= 1 << i
    order = peel_order(n, above, skipmask, rng)
    if order is None:
        return None

    # 4) 기본 유물 타입 배정 (순서대로 3개씩 같은 타입)
    base_seq = [i for i in order if i not in special_idx]
    present = min(6, DIFF_CFG[diff]["types_start"] + no // DIFF_CFG[diff]["types_step"])
    pool = list(BASE_TYPES[: max(3, present)])

    m_triples = len(base_seq) // 3
    triple_types = [pool[k % len(pool)] for k in range(m_triples)]
    rng.shuffle(triple_types)
    type_of = {}
    for k, i in enumerate(base_seq[:m_triples * 3]):
        type_of[i] = triple_types[k // 3]

    # 5) 무지개: 서로 다른 트리플에서 하나씩 기본 유물을 무지개로
    rainbows = min(feats["rainbows"], max(0, m_triples - 1))
    rainbow_idx = set()
    if rainbows:
        picks = rng.sample(range(m_triples), rainbows)
        for pk in picks:
            i = base_seq[pk * 3 + 2]
            rainbow_idx.add(i)
            type_of.pop(i, None)

    # 6) 타일 목록 만들기
    tiles = []
    for i, p in enumerate(positions):
        tp = type_of.get(i)
        if i in bomb_idx:
            tp = "bomb"
        elif i in key_idx:
            tp = "key"
        elif i in teleport_idx:
            tp = "teleport"
        elif i in chest_idx:
            tp = "chest"
        elif i in pin_idx:
            tp = "pin"
        elif i in rainbow_idx:
            tp = "rainbow"
        if tp is None:
            return None
        tiles.append({"c": p["c"], "r": p["r"], "l": p["l"], "t": tp})

    # 7) 열쇠 색 — 실제로 보드에 있는 기본 타입에서
    present_types = sorted({t["t"] for t in tiles if t["t"] in BASE_TYPES})
    base_types_present = present_types
    for k, i in enumerate(sorted(key_idx)):
        tiles[i]["keyColor"] = present_types[k % len(present_types)]

    # 8) 얼음 — 최종 순서 뒤쪽의 기본 유물 (얼굴이 늦게 나와야 녹일 시간이 있다)
    base_positions = [i for i in base_seq if tiles[i]["t"] in BASE_TYPES or tiles[i]["t"] == "rainbow"]
    order_pos = {i: k for k, i in enumerate(order)}
    ice_pool = [i for i in base_positions if order_pos.get(i, 0) > len(order) * 0.52]
    rng.shuffle(ice_pool)
    ice_pool.sort(key=lambda i: order_pos.get(i, 0))
    ice_n = min(feats["ice"], max(0, len(ice_pool) - 2))
    ice_idx = set(ice_pool[:ice_n])
    for i in ice_idx:
        tiles[i]["ice"] = 2 if (no >= 61 and order_pos.get(i, 0) > len(order) * 0.72) else 1

    # 9) 색상 봉인 — 열쇠보다 뒤에 나오는 기본 유물
    seal_n = min(feats["seals"], max(0, len(base_positions) - len(ice_idx) - 2))
    seal_pool = []
    for i in base_positions:
        if i in ice_idx:
            continue
        if any(above[i] & (1 << k) for k in key_idx):
            continue  # 열쇠를 덮는 유물에는 봉인하지 않는다
        kpos = min([order_pos.get(k, 10 ** 6) for k in key_idx] or [0])
        if order_pos.get(i, 0) > kpos + 2:
            seal_pool.append(i)
    if len(seal_pool) < seal_n:
        seal_pool += [i for i in base_positions if i not in ice_idx and i not in seal_pool]
    rng.shuffle(seal_pool)
    seal_idx = set(seal_pool[:seal_n])
    key_colors = [tiles[i]["keyColor"] for i in sorted(key_idx)] or [present_types[0]]
    for k, i in enumerate(sorted(seal_idx)):
        tiles[i]["seal"] = key_colors[k % len(key_colors)]

    # 10) 순간이동 룬 — 앞쪽/뒤쪽의 봉인 없는 기본 유물 두 개를 맞바꾼다
    plain_base = [j for j in base_positions if "seal" not in tiles[j] and "ice" not in tiles[j]]
    for i in sorted(teleport_idx):
        early = [j for j in plain_base if order_pos.get(j, 0) < len(order) * 0.32]
        late = [j for j in plain_base if order_pos.get(j, 0) > len(order) * 0.52]
        if not early:
            early = plain_base
        if not late:
            late = plain_base
        pair = None
        for a in rng.sample(early, len(early)):
            for b in rng.sample(late, len(late)):
                if a != b:
                    pair = (a, b)
                    break
            if pair:
                break
        if pair:
            tiles[i]["swap"] = [pair[0], pair[1]]
        else:
            # 맞바꿀 두 유물이 없으면 이 룬은 기본 유물로 바꾼다 (검증에서 다시 판정)
            tiles[i] = {"c": tiles[i]["c"], "r": tiles[i]["r"], "l": tiles[i]["l"],
                        "t": base_types_present[0] if base_types_present else "flame"}

    # 11) 금속 핀 — 연결 유물은 앞쪽(곧 사라질) 기본 유물
    early_base = [i for i in base_seq if order_pos.get(i, 0) < len(order) * 0.32
                  and tiles[i]["t"] in BASE_TYPES]
    for i in sorted(pin_idx):
        k = 2 if no < 60 else 3
        need = rng.sample(early_base, min(k, len(early_base))) if early_base else []
        if not need:
            need = rng.sample([j for j in base_seq if tiles[j]["t"] in BASE_TYPES], 2)
        tiles[i]["needs"] = need

    # 12) 저주받은 상자 — 매치 n회면 열림
    for i in sorted(chest_idx):
        tiles[i]["needs"] = 2 if no < 50 else (3 if no < 80 else 4)

    return tiles


def stage_spec(diff, no, tiles, res):
    cfg = DIFF_CFG[diff]
    matches = sum(1 for t in tiles if t["t"] in BASE_TYPES or t["t"] == "rainbow") // 3
    tools = {"undo": cfg["undo"], "hint": cfg["hint"],
             "bomb": 2 if (diff != "hard" and any(t["t"] == "bomb" for t in tiles)) else
                     (1 if any(t["t"] == "bomb" for t in tiles) else 0)}
    star2 = matches * 100 + cfg["star_bonus"]
    limit = None
    if (diff == "hard" and no >= 61) or (diff == "normal" and no >= 81):
        limit = max(res["moves"] + 6, int(res["moves"] * 1.2))
    tip = TIPS["base"]
    for key, rng_ in (("chest", (41, 45)), ("pin", (38, 40)), ("ice", (31, 37)),
                      ("teleport", (26, 30)), ("rainbow", (21, 25)), ("key", (16, 20)),
                      ("bomb", (11, 15))):
        if rng_[0] <= no <= rng_[1]:
            tip = TIPS[key]
            break
    else:
        if no >= 81:
            tip = TIPS["final"]
        elif no >= 61:
            tip = TIPS["limit"] if limit else TIPS["tight"]
        elif no >= 46:
            tip = TIPS["mix"]
        elif no >= 6:
            tip = TIPS["layer"]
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
    }


def min_peak_for(diff, no):
    a, b, c = DIFF_CFG[diff]["min_peak"]
    if no <= 3:
        return a
    if no <= 10:
        return b
    return c


def try_stage(diff, no, attempts=90, verbose=False):
    t0 = time.time()
    for k in range(attempts):
        seed = (no * 7919 + k * 104729 + (DIFFICULTIES.index(diff) + 1) * 3571)
        tiles = make_stage(diff, no, seed)
        if not tiles:
            continue
        stage = {"id": no, "tiles": tiles}
        try:
            p = Puzzle(stage)
        except Exception:
            continue
        r = p.solve(node_limit=90000, time_limit=2.0)
        if not r["solved"]:
            continue
        if r["peak"] < min_peak_for(diff, no) and k < attempts - 10:
            continue
        if verbose:
            print("    %s-%d seed#%d peak=%d moves=%d nodes=%d" % (diff, no, k, r["peak"], r["moves"], r["nodes"]))
        return stage_spec(diff, no, tiles, r), k + 1, time.time() - t0
    return None, attempts, time.time() - t0


def worker(job):
    diff, no, verbose = job
    spec, tries, secs = try_stage(diff, no, verbose=verbose)
    if spec is None:
        return diff, no, None, tries, secs
    return diff, no, spec, tries, secs


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--diff", choices=list(DIFFICULTIES) + ["all"], default="all")
    ap.add_argument("--only", default=None, help="예: hard-37")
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
            jobs.append((d, no, args.verbose))

    if not jobs:
        print("no jobs")
        return 2

    t0 = time.time()
    results = {}
    if args.jobs > 1 and len(jobs) > 1:
        with mp.Pool(args.jobs) as pool:
            for diff, no, spec, tries, secs in pool.imap_unordered(worker, jobs):
                results[(diff, no)] = (spec, tries, secs)
                mark = "OK " if spec else "FAIL"
                if spec:
                    print("%s %-6s %3d  tiles=%2d tries=%2d %5.2fs  moves=%2d" % (
                        mark, diff, no, len(spec["tiles"]), tries, secs, spec["par"]))
                else:
                    print("%s %-6s %3d  (%d tries, %.1fs)" % (mark, diff, no, tries, secs))
                sys.stdout.flush()
    else:
        for job in jobs:
            diff, no, spec, tries, secs = worker(job)
            results[(diff, no)] = (spec, tries, secs)
            print("%s %-6s %3d" % ("OK " if spec else "FAIL", diff, no))

    failed = [k for k, v in results.items() if v[0] is None]
    print("\n%d/%d generated in %.1fs" % (len(jobs) - len(failed), len(jobs), time.time() - t0))
    if failed:
        print("FAILED:", failed, file=sys.stderr)
        return 1
    if args.dry:
        return 0

    data = {"schemaVersion": 2, "gameId": "runebreak",
            "board": {"cols": 5, "rows": 6, "unit": 2, "layers": 4},
            "difficulties": {}}
    gid = 1
    for d in DIFFICULTIES:
        arr = []
        for no in range(1, 101):
            spec = results[(d, no)][0]
            spec["id"] = gid
            gid += 1
            arr.append(spec)
        data["difficulties"][d] = arr

    if args.only:
        # 기존 파일에서 한 판만 교체
        with open(args.out, "r", encoding="utf-8") as fp:
            old = json.load(fp)
        d, no = args.only.split("-")
        no = int(no)
        idx = no - 1
        old["difficulties"][d][idx] = data["difficulties"][d][idx]
        data = old

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fp:
        json.dump(data, fp, ensure_ascii=False, separators=(",", ":"))
        fp.write("\n")
    size = os.path.getsize(args.out)
    print("wrote %s (%d stages, %.1f KB)" % (args.out, gid - 1, size / 1024.0))
    return 0


if __name__ == "__main__":
    sys.exit(main())
