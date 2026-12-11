#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
RUNEBREAK 스테이지 빌더 (콘텐츠 생성 + 검증)
=============================================

`data/stages.json` 을 만든다. 모든 스테이지는 만들자마자 `verify_stages.py` 의
솔버로 "클리어 가능 경로"를 증명하고, 증명되지 않은 판은 버리고 다시 만든다.
따라서 이 스크립트의 출력물은 항상 풀 수 있는 스테이지뿐이다.

    python3 tools/build_stages.py            # 20개 생성 + 검증 + 저장
    python3 tools/build_stages.py --only 7   # 한 스테이지만 다시 만들기(디버그)
    python3 tools/build_stages.py --dry      # 저장하지 않고 통계만

수작업 설계를 돕기 위한 보조 도구이며, 게임은 이 JSON 만 읽는다.
"""

import argparse
import json
import os
import random
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
sys.path.insert(0, GAME)

from verify_stages import Puzzle, BASE_TYPES  # noqa: E402

# 레이어별로 놓을 수 있는 위치 (반칸 단위, 유물은 2×2 반칸을 차지)
LAYER_POS = [
    [(c, r) for c in (0, 2, 4, 6, 8) for r in (0, 2, 4, 6, 8, 10)],   # L0
    [(c, r) for c in (1, 3, 5, 7) for r in (1, 3, 5, 7, 9)],          # L1
    [(c, r) for c in (0, 2, 4, 6, 8) for r in (1, 3, 5, 7, 9)],       # L2
    [(c, r) for c in (1, 3, 5, 7) for r in (0, 2, 4, 6, 8, 10)],      # L3
]

STAGES = [
    dict(id=1, name="첫 번째 룬", tip="같은 유물 3개를 모으면 사라져요. 빈 칸이 7개뿐이니 순서를 잘 고르세요.",
         layers=[12, 0, 0, 0], types=4),
    dict(id=2, name="다섯 빛 조각", tip="유물은 색도 다르고 문양도 달라요. 문양을 보고 같은 유물을 찾으세요.",
         layers=[15, 0, 0, 0], types=5),
    dict(id=3, name="여섯 룬의 방", tip="슬롯이 가득 차면 실패예요. 되돌리기로 한 수 되돌릴 수 있어요.",
         layers=[18, 0, 0, 0], types=6),
    dict(id=4, name="겹친 유적", tip="위에 덮인 유물은 어둡게 보여요. 덮은 유물을 먼저 치워야 아래를 꺼낼 수 있어요.",
         layers=[12, 9, 0, 0], types=6),
    dict(id=5, name="두 겹의 비밀", tip="가려진 유물을 드러내면 새로운 3매치가 열려요.",
         layers=[15, 9, 0, 0], types=6),
    dict(id=6, name="무너진 제단", tip="아래층 유물을 노릴 때는 위층부터 차근차근 정리하세요.",
         layers=[15, 12, 0, 0], types=6),
    dict(id=7, name="세 겹의 봉인", tip="겹겹이 쌓인 유적일수록 꺼내는 순서가 승부를 가릅니다.",
         layers=[18, 9, 6, 0], types=6),
    dict(id=8, name="고대의 회랑", tip="힌트를 쓰면 지금 두면 좋은 유물을 짚어 줘요.",
         layers=[18, 12, 6, 0], types=6),
    dict(id=9, name="룬의 미궁", tip="무너지는 유물 더미 속에서 3개를 먼저 모으세요.",
         layers=[20, 12, 9, 0], types=6),
    dict(id=10, name="유적의 심장", tip="네 겹으로 쌓인 심장부. 7칸을 아껴 쓰세요.",
         layers=[20, 12, 9, 4], types=6),
    dict(id=11, name="폭발의 룬", tip="폭발 룬을 누르면 주변 유물이 한 번에 정리돼요. 슬롯을 차지하지 않아요.",
         layers=[18, 12, 6, 0], types=6, bombs=1),
    dict(id=12, name="균열의 손길", tip="폭발 룬은 여러 겹을 통째로 날려요. 아래층을 드러내는 데 쓰세요.",
         layers=[20, 12, 9, 0], types=6, bombs=2),
    dict(id=13, name="열쇠의 노래", tip="열쇠 룬은 같은 색 봉인을 풀어요. 열쇠와 봉인은 슬롯을 차지하지 않아요.",
         layers=[18, 12, 6, 0], types=6, keys=1, seals=3),
    dict(id=14, name="색의 봉인", tip="봉인 색과 같은 열쇠 룬을 찾아 먼저 여세요.",
         layers=[18, 12, 9, 0], types=6, keys=2, seals=4),
    dict(id=15, name="봉인과 균열", tip="열쇠로 봉인을 열고, 폭발 룬으로 길을 뚫으세요.",
         layers=[18, 12, 9, 0], types=6, bombs=1, keys=1, seals=3),
    dict(id=16, name="무지개 수정", tip="무지개 수정은 어떤 유물과도 짝이 돼요. 모자란 한 개를 채워 줍니다.",
         layers=[18, 12, 9, 0], types=6, rainbows=2),
    dict(id=17, name="무지개와 봉인", tip="무지개는 아껴 두면 봉인 뒤에서 큰 힘이 돼요.",
         layers=[18, 12, 9, 0], types=6, rainbows=2, keys=1, seals=3),
    dict(id=18, name="얼음의 숨결", tip="얼음 봉인은 3매치를 할 때마다 한 겹씩 녹아요.",
         layers=[18, 12, 9, 0], types=6, ice=4),
    dict(id=19, name="얼어붙은 제단", tip="얼음을 녹이려면 매치를 이어 가야 해요. 무지개를 활용하세요.",
         layers=[20, 12, 9, 4], types=6, rainbows=3, ice=4),
    dict(id=20, name="룬브레이크", tip="모든 룬을 깨워 유적의 심장을 여세요. 폭발·열쇠·얼음·무지개가 모두 나옵니다.",
         layers=[20, 12, 9, 4], types=6, bombs=1, keys=2, seals=4, rainbows=3, ice=5),
]


def pick_positions(spec, rng):
    counts = list(spec["layers"])
    specials = spec.get("bombs", 0) + spec.get("keys", 0)
    while True:
        n = sum(counts)
        matched = n - specials
        if matched >= 6 and matched % 3 == 0:
            break
        for idx in range(3, -1, -1):
            if counts[idx] > 0:
                counts[idx] -= 1
                break
        else:
            raise RuntimeError("cannot satisfy tile-count constraint for stage %s" % spec["id"])
    positions = []
    cx, cy = 4.5, 5.5
    for layer in range(4):
        pool = LAYER_POS[layer][:]
        rng.shuffle(pool)
        # 가운데에 뭉치도록: 중심에서 가까운 위치 우선 + 약간의 흔들림
        pool.sort(key=lambda p: (abs(p[0] - cx) + abs(p[1] - cy)) + rng.random() * 3.2)
        for (c, r) in pool[:counts[layer]]:
            positions.append({"c": c, "r": r, "l": layer})
    return positions


def peel_order(puzzle, rng):
    """가림 관계만 고려한 '꺼낼 수 있는 순서' 하나를 만든다."""
    mask = (1 << puzzle.n) - 1
    unlocked = (1 << len(BASE_TYPES)) - 1
    ice = (0,) * puzzle.n
    order = []
    while mask:
        av = puzzle.available(mask, unlocked, ice)
        if not av:
            raise RuntimeError("deadlocked layout")
        # 살짝 위층부터 치우는 편이 자연스럽다
        av.sort(key=lambda i: (-puzzle.l[i], rng.random()))
        i = av[rng.randrange(min(len(av), 4))]
        order.append(i)
        mask &= ~(1 << i)
    return order


def assign_types(positions, spec, rng):
    """타입 배정. 먼저 peel 순서로 3개씩 묶어 '반드시 풀리는' 배정을 만든 뒤,
    자연스럽게 보이도록 타입 라벨을 섞는다."""
    n = len(positions)
    bombs = spec.get("bombs", 0)
    keys = spec.get("keys", 0)
    rainbows = spec.get("rainbows", 0)
    pool = list(BASE_TYPES[: spec.get("types", 6)])
    m = (n - bombs - keys) // 3

    # peel 순서 (전체 타일 기준, 타입은 아직 모름)
    tiles = [{"c": p["c"], "r": p["r"], "l": p["l"], "t": "flame"} for p in positions]
    tmp = Puzzle({"id": 0, "tiles": tiles})
    order = peel_order(tmp, rng)

    # 특수 타일 위치: 폭발 룬은 비교적 앞쪽, 열쇠 룬은 중간(조금 묻힌 곳)에 둔다.
    # 열쇠가 너무 쉽게 나오면 색상 봉인이 의미가 없고, 너무 깊으면 교착이 생긴다.
    bomb_idx = set()
    key_idx = set()
    if bombs:
        lo, hi = int(len(order) * 0.05), int(len(order) * 0.45)
        bomb_idx = set(rng.sample(order[lo:max(hi, lo + bombs)], bombs))
    if keys:
        lo, hi = int(len(order) * 0.28), int(len(order) * 0.78)
        cand = [i for i in order[lo:max(hi, lo + keys)] if i not in bomb_idx]
        key_idx = set(rng.sample(cand, keys))
    base_idx = [i for i in range(n) if i not in bomb_idx and i not in key_idx]

    # base 타일을 peel 순서로 늘어놓고 3개씩 트리플에 타입을 준다
    base_in_order = [i for i in order if i in set(base_idx)]
    triples = []
    for k in range(m):
        triples.append(pool[k % len(pool)])
    rng.shuffle(triples)

    type_of = {}
    for k, i in enumerate(base_in_order):
        type_of[i] = triples[k // 3]

    # 무지개: 서로 다른 트리플에서 하나씩 빼서 무지개로 바꾼다
    rainbow_idx = set()
    if rainbows:
        picks = rng.sample(range(m), rainbows)
        for pk in picks:
            i = base_in_order[pk * 3 + 2]
            rainbow_idx.add(i)
            del type_of[i]

    # 자연스럽게 보이도록 타입 라벨을 섞는다 (검증기가 통과해야 채택)
    labels = [type_of[i] for i in base_in_order if i in type_of]
    rng.shuffle(labels)
    it = iter(labels)
    for i in base_in_order:
        if i in type_of:
            type_of[i] = next(it)

    # 키 색: 실제로 존재하는 타입 중에서
    present = sorted(set(type_of.values()))
    key_colors = []
    for k in range(keys):
        key_colors.append(present[k % len(present)])

    for i, p in enumerate(positions):
        p["t"] = type_of.get(i, "rainbow" if i in rainbow_idx else ("bomb" if i in bomb_idx else "key"))
        if i in key_idx:
            p["keyColor"] = key_colors.pop(0) if key_colors else present[0]
    return positions


def add_obstacles(positions, spec, rng):
    keys = [p for p in positions if p["t"] == "key"]
    key_colors = [p["keyColor"] for p in keys]
    base = [p for p in positions if p["t"] in BASE_TYPES]

    # 봉인: 열쇠를 덮고 있는 유물에는 봉인하지 않는다(교착 방지)
    key_set = {(p["c"], p["r"], p["l"]) for p in keys}
    sealed = 0
    if spec.get("seals") and key_colors:
        cand = base[:]
        rng.shuffle(cand)
        for p in cand:
            if sealed >= spec["seals"]:
                break
            # 이 유물이 열쇠를 (간접적으로) 덮고 있으면 건너뛴다
            blocked = False
            for kp in keys:
                if kp["l"] > p["l"] and kp["c"] < p["c"] + 2 and p["c"] < kp["c"] + 2 and \
                        kp["r"] < p["r"] + 2 and p["r"] < kp["r"] + 2:
                    blocked = True
                    break
            if blocked:
                continue
            p["seal"] = key_colors[sealed % len(key_colors)]
            sealed += 1

    if spec.get("ice"):
        cand = [p for p in base if "seal" not in p]
        rng.shuffle(cand)
        for k, p in enumerate(cand[: spec["ice"]]):
            p["ice"] = 1 if k < len(cand[: spec["ice"]]) * 0.6 else 2
    return positions


def make_stage(spec, seed):
    rng = random.Random(seed)
    positions = pick_positions(spec, rng)
    positions = assign_types(positions, spec, rng)
    positions = add_obstacles(positions, spec, rng)
    tiles = []
    for p in positions:
        t = {"c": p["c"], "r": p["r"], "l": p["l"], "t": p["t"]}
        if p.get("keyColor"):
            t["keyColor"] = p["keyColor"]
        if p.get("seal"):
            t["seal"] = p["seal"]
        if p.get("ice"):
            t["ice"] = p["ice"]
        tiles.append(t)
    tiles.sort(key=lambda t: (t["l"], t["c"], t["r"]))
    return tiles


def try_stage(spec, attempts=160, verbose=False):
    t0 = time.time()
    for k in range(attempts):
        seed = spec["id"] * 100003 + k * 7717
        tiles = make_stage(spec, seed * 13 + 5)
        stage = {"id": spec["id"], "tiles": tiles}
        try:
            p = Puzzle(stage)
        except Exception:
            continue
        r = p.solve(node_limit=120000, time_limit=2.5)
        if r["solved"]:
            # 난이도 하한: 슬롯을 여러 칸 써야 하는 판을 선호 (튜토리얼은 예외)
            if spec["id"] <= 3:
                min_peak = 2
            elif spec["id"] <= 10:
                min_peak = 4
            else:
                min_peak = 5
            if r["peak"] < min_peak and k < attempts - 12:
                continue
            if verbose:
                print("  stage %2d: seed#%d tries=%d nodes=%d peak=%d" %
                      (spec["id"], k, k + 1, r["nodes"], r["peak"]))
            return tiles, r, k + 1
    return None, None, attempts


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", type=int, default=None)
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--verbose", action="store_true")
    ap.add_argument("--out", default=os.path.join(GAME, "data", "stages.json"))
    args = ap.parse_args(argv)

    out_stages = []
    ok_all = True
    for spec in STAGES:
        if args.only and spec["id"] != args.only:
            continue
        t0 = time.time()
        tiles, res, tries = try_stage(spec, verbose=args.verbose)
        if tiles is None:
            print("!! stage %d FAILED to generate a solvable board (%d tries)" % (spec["id"], tries))
            ok_all = False
            continue
        matches = sum(1 for t in tiles if t["t"] in BASE_TYPES or t["t"] == "rainbow") // 3
        stage = {
            "id": spec["id"],
            "name": spec["name"],
            "tip": spec["tip"],
            "tools": {"undo": 3, "hint": 3, "bomb": 0 if spec["id"] < 11 else 1},
            "star2": matches * 100 + 100,
            "reward": 20 + spec["id"] * 3,
            "par": res["moves"],
            "tiles": tiles,
        }
        out_stages.append(stage)
        print("stage %2d %-10s tiles=%2d moves=%2d peak=%d tries=%2d %.2fs  OK" % (
            spec["id"], spec["name"], len(tiles), res["moves"], res["peak"], tries, time.time() - t0))

    if args.dry:
        return 0 if ok_all else 1

    if args.only:
        # 기존 파일에 해당 스테이지만 교체
        with open(args.out, "r", encoding="utf-8") as fp:
            data = json.load(fp)
        by_id = {s["id"]: s for s in data["stages"]}
        for st in out_stages:
            by_id[st["id"]] = st
        data["stages"] = [by_id[i] for i in sorted(by_id)]
    else:
        data = {
            "schemaVersion": 1,
            "gameId": "runebreak",
            "board": {"cols": 5, "rows": 6, "unit": 2, "layers": 4},
            "stages": out_stages,
        }

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fp:
        json.dump(data, fp, ensure_ascii=False, indent=1)
        fp.write("\n")
    print("wrote %s (%d stages)" % (args.out, len(data["stages"])))
    return 0 if ok_all else 1


if __name__ == "__main__":
    sys.exit(main())
