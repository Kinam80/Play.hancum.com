#!/usr/bin/env python3
"""나사 풀기 퍼즐 — 4모드 × 100스테이지 빚기(bake)

  python3 tools/bake-stages.py                 # 네 모드 1~100 (오래 걸린다)
  python3 tools/bake-stages.py easy            # 한 모드만
  python3 tools/bake-stages.py hell 1 20       # 한 모드의 한 구간만
  python3 tools/bake-stages.py --report easy   # 파일 쓰지 않고 숫자만
  python3 tools/bake-stages.py --assemble      # 빚어 둔 판으로 js 파일만 다시 쓰기

  · 목표(모드·스테이지 번호 → 나사 수·판 수·층·색 수·가림 비율·임시 구멍 압박)는
    아래 CURVES 가 정한다 (notes/play-hancum-difficulty-template.md 의 네 단계 계단).
  · 빚은 판은 tools/.bake-cache/<모드>.json 에 하나씩 쌓인다. 나눠 돌려도 이어서 쌓이고,
    구간을 다시 돌리면 그 구간만 새로 빚는다.
  · 판 하나는 이렇게 만든다.
      1. 목표에 맞는 '판 구성'(층마다 어떤 판을 몇 장)을 고른다.
      2. 판을 아래층부터 놓는다. 위층 판은 아래층 나사를 덮도록 자리를 잡는다.
      3. 색을 나눠 준다 — 색은 판·이웃 칸에 몰리지 않게 흩뿌린다(아래 COLOR_RULES).
         첫 상자 색은 아래층에 숨은 나사로도 나뉘게 해서, 보이는 나사만으로 3개가
         바로 차지 않게 한다.
      4. sj_rules.structural_check + solve 로 검사하고, 임시 구멍을 몇 칸까지 써야 풀리는지
         (tempMin) 잰다. 목표 범위에 드는 판만 저장한다.
  · 스테이지가 뒤로 갈수록 나사 수가 줄지 않는다(빌드가 스스로 검사하고, 줄면 다시 빚는다).
"""

import json
import math
import os
import random
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sj_rules as R

ROOT = os.path.dirname(HERE)          # games/screw-jam
CACHE_DIR = os.path.join(HERE, '.bake-cache')

MAX_TEMP_IN_SOLUTION = 5              # 정답이 쓰는 임시 구멍 칸 수 상한 (화면의 5칸 그대로)
SCREWS_MIN, SCREWS_MAX = 9, 90

# 파스텔 나사 색 — 이름도 함께 (화면 색 점·접근성 문구에 쓴다)
PALETTE = [
    ("#E2554B", "빨강"),
    ("#3D7BD3", "파랑"),
    ("#E3A81F", "노랑"),
    ("#43A263", "초록"),
    ("#8A5FD4", "보라"),
    ("#E88238", "주황"),
    ("#25A8A8", "청록"),
    ("#DE6595", "분홍"),
]

# ---------------------------------------------------------------- 네 모드
# 1스테이지 → 100스테이지 목표. (시작값, 끝값) 을 스테이지 번호로 잇는다.
#   screws  : 나사 수          plates : 판 수        layers : 겹친 층 수
#   colors  : 나사 색 수        cover  : 처음부터 가려진 나사 비율
#   tempMin : 임시 구멍을 이만큼은 써야 풀리게 (압박)   tempMax : 이보다 크면 너무 빡빡
CURVES = {
    'easy': dict(name='쉬움', en='EASY', accent='#3FA96B',
                 screws=(18, 27), plates=(3, 5), layers=(3, 4), colors=(4, 6),
                 cover=(0.18, 0.32), temp=(1, 2), flow=(1, 2), mix=(0.40, 0.62), flowFloor=1),
    'normal': dict(name='노멀', en='NORMAL', accent='#D9A21B',
                   screws=(30, 45), plates=(5, 7), layers=(4, 5), colors=(5, 7),
                   cover=(0.24, 0.42), temp=(2, 3), flow=(3, 4), mix=(0.58, 0.86), flowFloor=3),
    'hard': dict(name='하드', en='HARD', accent='#E07A2E',
                 screws=(45, 57), plates=(7, 9), layers=(5, 6), colors=(6, 8),
                 cover=(0.30, 0.46), temp=(3, 4), flow=(4, 5), mix=(0.64, 0.90), flowFloor=4),
    'hell': dict(name='헬', en='HELL', accent='#D2453C',
                 screws=(57, 75), plates=(9, 11), layers=(6, 7), colors=(7, 8),
                 cover=(0.36, 0.52), temp=(4, 5), flow=(4.5, 5), mix=(0.68, 0.92), flowFloor=4),
}

# ---------------------------------------------------------------- 색 규칙
# 사용자 지적(2026-12-15): "색깔이 화면 위에 연속적으로 있으면 풀기가 쉽다 — 헬이
# 아니다. 한 판에 같은 색이 나란히 몰려 있으면 안 된다." 그래서 색은 이제
# '위층부터 3개씩' 붙이지 않고 아래 규칙을 지키게 흩뿌린다(맞바꿈 대신 SA).
#   R1. 한 판(플레이트)에 같은 색은 **최대 2개** — 3개 이상 몰리는 판 0건.
#       (판 하나에 나사 2×색수 개까지만 놓는다 — build_plan 이 판 종류를 제한한다)
#   R2. 같은 판에서 **칸으로 이웃(대각 포함)한 같은 색 금지** — 나란히·붙어 있는 쌍 0건.
#   R3. 첫 두 상자 색은 보이는 나사가 **각각 2개 이하** — 하나 이상은 아래층에 숨는다.
#       보이는 나사만으로 첫 상자가 3개 채워져 날아가는 일이 없게.
#   R4. 임시 구멍 압박(tempMin): 이 판을 풀려면 임시 구멍을 최소 몇 칸 써야 하는가.
#       예전에는 '위층부터 차례로' 누르는 흐름의 최대 사용량(flow)을 봤는데, 그 차례를
#       벗어난 더 나은 차례가 있어 실제로는 0~1칸으로 풀리는 판이 많았다(헬인데 쉽다).
#       이제는 솔버로 k칸씩 늘려 가며 찾은 **최소 k** 를 난이도로 삼는다.
COLOR_RULES = dict(plate_max=2, neighbor_min=2.0, first_boxes=2, first_visible_max=2)

# 모드별 '임시 구멍 압박' 구간 — 이 판을 풀려면 임시 구멍을 최소 몇 칸 써야 하는가(tempMin).
#   쉽움 2~4 · 노멀 3~4 · 하드·헬 4~5.  색을 흩뿌리면 '보이는 나사만으로' 풀리는 판이
#   거의 없어져서 tempMin 0~1 인 판은 이제 나오지 않는다(예전 헬의 실제 값이 0~1이었다).
TEMP_BAND = {'easy': (2, 4), 'normal': (3, 4), 'hard': (4, 5), 'hell': (4, 5)}

COLOR_HARD = 1e6        # R1·R2·R3 위반은 절대 남기지 않는다
NEIGHBOR = 1.05         # 칸 단위 — 이보다 가까우면 판 안에서 이웃한 나사
MODE_ORDER = ['easy', 'normal', 'hard', 'hell']
TOTAL = 100
# 판이 무거운 모드일수록 배치가 까다로워 한 판에 더 많은 씨앗을 시도한다
ATTEMPTS = {'easy': 22, 'normal': 28, 'hard': 36, 'hell': 48}

TIPS = {
    'easy': [
        '열린 상자와 같은 색 나사를 톡 누르면 상자로 날아가요',
        '판을 잡은 나사가 모두 빠지면 판이 아래로 떨어져요',
        '맞는 상자가 없으면 아래 임시 구멍으로 내려가요',
        '상자가 3칸 차면 다음 색 상자가 열려요',
    ],
    'normal': [
        '임시 구멍이 꽉 차기 전에 같은 색 상자를 열어 주세요',
        '위층 판부터 차례로 벗겨 내면 아래층이 드러나요',
        '어떤 나사를 먼저 뽑을지 미리 생각해 보세요',
        '다음에 열릴 상자 색을 보고 순서를 정해요',
    ],
    'hard': [
        '임시 구멍 5칸은 아껴 써야 해요 — 순서를 바꿔 보세요',
        '가려진 나사가 많은 판은 위층을 먼저 벗겨야 풀려요',
        '같은 색 세 개가 한 상자예요 — 세 개를 모아야 상자가 닫혀요',
        '되돌리기는 3번, 생각하며 천천히 누르세요',
    ],
    'hell': [
        '한 번 잘못 누르면 임시 구멍이 막혀요 — 차례를 미리 그려 보세요',
        '네 겹·다섯 겹 판은 위층부터 정확히 벗겨야 해요',
        '상자 순서와 나사 색을 함께 보며 누를 차례를 정하세요',
        '임시 구멍을 끝까지 쓰는 판이에요 — 아껴 쓰면 더 빨라요',
    ],
}


def lerp(a, b, t):
    return a + (b - a) * t


def targets(mode, n):
    c = CURVES[mode]
    t = (n - 1) / float(TOTAL - 1)
    out = dict(
        screws=int(round(lerp(c['screws'][0], c['screws'][1], t))),
        plates=int(round(lerp(c['plates'][0], c['plates'][1], t))),
        layers=int(round(lerp(c['layers'][0], c['layers'][1], t))),
        colors=int(round(lerp(c['colors'][0], c['colors'][1], t))),
        cover=lerp(c['cover'][0], c['cover'][1], t),
        flow=lerp(c['flow'][0], c['flow'][1], t),
        flowFloor=c['flowFloor'],
        mix=lerp(c['mix'][0], c['mix'][1], t),
        t=t,
    )
    out['screws'] = max(SCREWS_MIN, min(SCREWS_MAX, out['screws']))
    return out


# ---------------------------------------------------------------- 판 모양
def rect(layer, c0, r0, c1, r1):
    return {"layer": layer, "shape": "rect", "parts": [[c0, r0, c1, r1]]}


def lpl(layer, c0, r0):
    """L자 판 — 세로 한 칸 팔 + 아래로 누운 두 칸 팔 (3×3 칸)"""
    return {"layer": layer, "shape": "L",
            "parts": [[c0, r0, c0, r0 + 2], [c0 + 1, r0 + 2, c0 + 2, r0 + 2]]}


def circ(layer, c, r):
    return {"layer": layer, "shape": "circle", "circle": [c, r, R.CIRCLE_R]}


def pluspl(layer, c0, r0):
    """십자 판 (3×3 칸) — 가운데 칸 + 네 팔"""
    return {"layer": layer, "shape": "plus",
            "parts": [[c0 + 1, r0, c0 + 1, r0], [c0, r0 + 1, c0 + 2, r0 + 1],
                      [c0 + 1, r0 + 2, c0 + 1, r0 + 2]]}


def upl(layer, c0, r0):
    """U자 판 (3×3 칸) — 두 기둥 + 아래 팔"""
    return {"layer": layer, "shape": "U",
            "parts": [[c0, r0, c0, r0 + 2], [c0 + 1, r0 + 2, c0 + 2, r0 + 2],
                      [c0 + 2, r0, c0 + 2, r0 + 2]]}


def tpl(layer, c0, r0):
    """T자 판 (3×2 칸) — 위 막대 + 가운데 기둥"""
    return {"layer": layer, "shape": "T",
            "parts": [[c0, r0, c0 + 2, r0], [c0 + 1, r0 + 1, c0 + 1, r0 + 1]]}


# 판 종류 → (가로 칸, 세로 칸)
SHAPES = {
    "r2x2": (2, 2),
    "r3x2": (3, 2),
    "r2x3": (2, 3),
    "r3x3": (3, 3),
    "r4x2": (4, 2),
    "r5x2": (5, 2),
    "r4x3": (4, 3),
    "r5x3": (5, 3),
    "r6x2": (6, 2),
    "r6x3": (6, 3),
    "r4x4": (4, 4),
    "circ": (3, 3),
    "L": (3, 3),
    "plus": (3, 3),
    "U": (3, 3),
    "T": (3, 2),
}


def make_plate(kind, layer, c0, r0):
    if kind == "circ":
        return {"layer": layer, "shape": "circle", "circle": [c0 + 1.0, r0 + 1.0, R.CIRCLE_R]}
    if kind == "L":
        return lpl(layer, c0, r0)
    if kind == "plus":
        return pluspl(layer, c0, r0)
    if kind == "U":
        return upl(layer, c0, r0)
    if kind == "T":
        return tpl(layer, c0, r0)
    w, h = SHAPES[kind]
    return rect(layer, c0, r0, c0 + w - 1, r0 + h - 1)


def kind_screws(kind):
    """그 판 하나에 놓이는 나사 수 (자리와 무관 — 크기로 정해진다)"""
    return len(R.plate_screws(make_plate(kind, 0, 0, 0)))


KIND_SCREWS = {k: kind_screws(k) for k in SHAPES}
KIND_CELLS = {k: SHAPES[k][0] * SHAPES[k][1] for k in SHAPES}

BASE_KINDS = ['r6x3', 'r5x3', 'r6x2', 'r4x3', 'r5x2', 'r4x4', 'r4x2', 'r3x3', 'r3x2']          # 아래층 큰 판
UPPER_KINDS = ['r4x2', 'r3x3', 'circ', 'r3x2', 'L', 'plus', 'U', 'r2x2', 'T', 'r4x3']


# ---------------------------------------------------------------- 판 놓기
def bbox_hit(a, b, gap=0):
    ax0, ay0, ax1, ay1 = a
    bx0, by0, bx1, by1 = b
    return not (ax1 + gap < bx0 or bx1 + gap < ax0 or ay1 + gap < by0 or by1 + gap < ay0)


def scene_ok(bbox):
    return bbox[0] >= -10 and bbox[1] >= -10 and bbox[2] <= 420 and bbox[3] <= 420


def screw_dist_ok(new_plate, new_screws, plates, screws):
    """새 판의 나사가 이미 놓인 나사와 26px 보다 가까이 붙는지 (가려지면 괜찮다)"""
    lay = new_plate["layer"]
    for (x, y) in new_screws:
        px, py = R.cell_x(x), R.cell_x(y)
        for s in screws:
            qx, qy = R.cell_x(s["x"]), R.cell_x(s["y"])
            if (px - qx) ** 2 + (py - qy) ** 2 >= 26 * 26:
                continue
            other = plates[s["plate"]]
            if other["layer"] < lay and R.contains(new_plate, qx, qy):
                continue
            if other["layer"] > lay and R.contains(other, px, py):
                continue
            return False
    return True


def place_plates(plan, seed, cover_target=1.0, tries=90):
    """판을 아래층부터 놓는다.

    plan: [(layer, kind)] — 이 순서대로 놓는다(아래층 먼저).
    cover_target: 위층 판 하나가 덮어야 할 '아직 안 덮인 아래층 나사' 수 목표.
    """
    rnd = random.Random(seed)
    plates = []
    screws = []          # {"x","y","plate"}
    covered = [set() for _ in plates]   # 다시 계산하므로 아래에서 초기화
    for (layer, kind) in plan:
        w, h = SHAPES[kind]
        own = KIND_SCREWS[kind]
        if own < 4:
            return None
        best, best_score = None, -1e9
        cands = []
        # 자리 후보 — 아래층 나사 근처(가림을 만들 자리) + 판 전체 고르게
        for _ in range(tries):
            if layer > 0 and screws and any(p["layer"] < layer for p in plates):
                lower = [s for s in screws if plates[s["plate"]]["layer"] < layer]
                if lower and rnd.random() < 0.72:
                    s = rnd.choice(lower)
                    c0 = round((s["x"] - rnd.uniform(0.6, w - 0.6)) * 2) / 2
                    r0 = round((s["y"] - rnd.uniform(0.6, h - 0.6)) * 2) / 2
                else:
                    c0 = round(rnd.uniform(-0.5, 6.5 - w + 0.5) * 2) / 2
                    r0 = round(rnd.uniform(-0.5, 6.5 - h + 0.5) * 2) / 2
            else:
                c0 = round(rnd.uniform(-0.5, 6.5 - w + 0.5) * 2) / 2
                r0 = round(rnd.uniform(-0.5, 6.5 - h + 0.5) * 2) / 2
            cands.append((c0, r0))
        if layer == 0 and not plates:
            # 첫 판은 화면 가운데 즈음
            cands += [(2, 2), (1.5, 2), (2.5, 1.5), (2, 1.5), (1.5, 2.5), (2.5, 2.5), (1, 1), (2, 1)]
        for (c0, r0) in cands:
            plate = make_plate(kind, layer, c0, r0)
            bb = R.plate_bbox(plate)
            if not scene_ok(bb):
                continue
            same = [p for p in plates if p["layer"] == layer]
            if any(bbox_hit(bb, R.plate_bbox(p), 8) for p in same):
                continue
            own_screws = R.plate_screws(plate)
            if len(own_screws) < 4:
                continue
            new_cover = 0
            if layer > 0:
                lower_idx = [i for i, p in enumerate(plates) if p["layer"] < layer]
                if not lower_idx:
                    continue
                for s_i, s in enumerate(screws):
                    if plates[s["plate"]]["layer"] >= layer:
                        continue
                    if s_i in covered_all:
                        continue
                    if R.contains(plate, R.cell_x(s["x"]), R.cell_x(s["y"])):
                        new_cover += 1
            if layer > 0 and new_cover < 1:
                continue
            if not screw_dist_ok(plate, own_screws, plates, screws):
                continue
            grow = 0.0
            if plates:
                ex = [R.plate_bbox(p) for p in plates]
                cx0 = min(b[0] for b in ex); cy0 = min(b[1] for b in ex)
                cx1 = max(b[2] for b in ex); cy1 = max(b[3] for b in ex)
                grow = (max(0.0, bb[2] - cx1) + max(0.0, cx0 - bb[0]) +
                        max(0.0, bb[3] - cy1) + max(0.0, cy0 - bb[1]))
            # 판이 판 바탕(가운데)에서 너무 멀리 벌어지지 않게 — 빈 곳이 크게 남으면 허전해 보인다
            cdist = math.hypot((bb[0] + bb[2]) / 2 - R.BOARD / 2, (bb[1] + bb[3]) / 2 - R.BOARD / 2)
            if layer > 0:
                score = -abs(new_cover - cover_target) * 2.6 - cdist * 0.045 + grow * 0.08
            else:
                spread = 0.0
                for p in plates:
                    pb = R.plate_bbox(p)
                    spread += min(130, math.hypot((bb[0] + bb[2]) / 2 - (pb[0] + pb[2]) / 2,
                                                  (bb[1] + bb[3]) / 2 - (pb[1] + pb[3]) / 2))
                score = spread * 0.012 - cdist * 0.06 + grow * 0.12
            score += rnd.random() * 0.7
            if score > best_score:
                best_score, best = score, plate
        if best is None:
            return None
        plates.append(best)
        base = len(screws)
        for (x, y) in R.plate_screws(best):
            screws.append({"x": x, "y": y, "plate": len(plates) - 1})
        # 가려진 나사 장부 갱신
        for s_i in range(base):
            s = screws[s_i]
            if plates[s["plate"]]["layer"] < layer and R.contains(best, R.cell_x(s["x"]), R.cell_x(s["y"])):
                covered_all.add(s_i)
    return plates, screws


covered_all = set()


# ---------------------------------------------------------------- 색
def make_queue(boxes, colors, rnd):
    """상자 색 순서 — 색마다 고르게 나누되 **앞 두 상자는 나사가 가장 적은 색**으로.

    색 하나의 나사 수는 그 색 상자 수 × 3 이다. 앞 두 상자 색의 나사가 적어야(3개)
    그중 하나를 아래층에 숨겨 '보이는 나사만으로 첫 상자가 차는' 일을 막기 쉽다(R3).
    같은 색 상자가 연달아 열리지 않게도 한다.
    """
    colors = list(colors)
    if not colors:
        return []
    boxes = max(len(colors), boxes)
    occ = {c: 1 for c in colors}
    cap = int(math.ceil(boxes / float(len(colors)))) + 1
    left = boxes - len(colors)
    while left > 0:
        pool = [c for c in colors if occ[c] < cap]
        if not pool:
            pool = colors
        c = rnd.choice(pool)
        occ[c] += 1
        left -= 1
    # 앞 두 상자 색 — 상자가 하나뿐인(나사 3개) 색부터
    singles = [c for c in colors if occ[c] == 1]
    rnd.shuffle(singles)
    head = singles[:2]
    if len(head) < 2:
        rest = sorted([c for c in colors if c not in head], key=lambda c: occ[c])
        head += rest[:2 - len(head)]
    seq = []
    left_occ = dict(occ)
    for c in head:
        seq.append(c)
        left_occ[c] -= 1
    prev = seq[-1] if seq else None
    while sum(left_occ.values()) > 0:
        picks = [c for c in colors if left_occ[c] > 0 and c != prev]
        if not picks:
            picks = [c for c in colors if left_occ[c] > 0]
        picks.sort(key=lambda c: -left_occ[c])
        top = [c for c in picks if left_occ[c] == left_occ[picks[0]]]
        c = rnd.choice(top)
        seq.append(c)
        left_occ[c] -= 1
        prev = c
    return seq


def canonical_order(plates, screws):
    """'위층 판부터 차례로' 푸는 차례 — 통계·되짚기용."""
    def key(i):
        s = screws[i]
        return (-plates[s["plate"]]["layer"], s["plate"], s["y"], s["x"])
    return sorted(range(len(screws)), key=key)


def quota_colors(queue):
    out = []
    for c in queue:
        out += [c] * R.BOX_SLOTS
    return out


def plate_members(screws):
    per = {}
    for i, s in enumerate(screws):
        per.setdefault(s["plate"], []).append(i)
    return per


def neighbor_list(stage):
    """판 안에서 칸으로 이웃한(대각 포함) 나사 — nbr[i] = [j, ...]"""
    screws = stage["screws"]
    per = plate_members(screws)
    nbr = [[] for _ in screws]
    for _pi, idxs in per.items():
        for a in range(len(idxs)):
            for b in range(a + 1, len(idxs)):
                i, j = idxs[a], idxs[b]
                dx = abs(screws[i]["x"] - screws[j]["x"])
                dy = abs(screws[i]["y"] - screws[j]["y"])
                if max(dx, dy) <= NEIGHBOR:
                    nbr[i].append(j)
                    nbr[j].append(i)
    return nbr


def color_stats(stage):
    """색 뭉침 지표 — 검사(verify-stages.py)·보고에 같은 값을 쓴다."""
    screws = stage["screws"]
    b = R.Board(stage)
    vis = [b.visible(i) for i in range(len(screws))]
    per = plate_members(screws)
    max_plate = 2 * max(1, len(set(s["color"] for s in screws)))
    triples = triples_vis = 0
    for pi, idxs in per.items():
        cnt = {}
        for i in idxs:
            cnt[screws[i]["color"]] = cnt.get(screws[i]["color"], 0) + 1
        if max(cnt.values()) > COLOR_RULES['plate_max']:
            triples += 1
            if any(vis[i] for i in idxs):
                triples_vis += 1
    nbr = neighbor_list(stage)
    adj = 0
    straight = 0
    for i in range(len(screws)):
        for j in nbr[i]:
            if j <= i or screws[i]["color"] != screws[j]["color"]:
                continue
            adj += 1
            if (abs(screws[i]["x"] - screws[j]["x"]) < 1e-6 or
                    abs(screws[i]["y"] - screws[j]["y"]) < 1e-6):
                straight += 1
    q = stage["queue"]
    first = [sum(1 for i, s in enumerate(screws) if vis[i] and s["color"] == c)
             for c in q[:COLOR_RULES['first_boxes']]]
    free = 0
    seen = set()
    for c in q[:COLOR_RULES['first_boxes']]:
        if sum(1 for i, s in enumerate(screws) if vis[i] and s["color"] == c) >= R.BOX_SLOTS:
            free += 1
    return dict(plate3=triples, plate3_vis=triples_vis, adj=adj, straight=straight,
                first_vis=first, free_boxes=free, visible=sum(1 for v in vis if v))


def color_violations(stage, target_band=None):
    """R1·R2·R3 위반 목록 — 비어 있으면 규칙을 지킨 판."""
    s = color_stats(stage)
    bad = []
    if s['plate3']:
        bad.append('한 판 같은 색 3개 이상 %d판' % s['plate3'])
    if s['adj']:
        bad.append('판 안 이웃 같은 색 %d쌍' % s['adj'])
    for k, v in enumerate(s['first_vis']):
        if v > COLOR_RULES['first_visible_max']:
            bad.append('첫 상자 %d 색 보이는 나사 %d개' % (k + 1, v))
    return bad


def recolor_sa(stage, seed, iters=26000):
    """색을 흩뿌린다 — 판·이웃에 같은 색이 몰리지 않게(담금질).

    나사마다 색을 새로 정하는 것이 아니라, 상자 순서가 정한 색 개수(색마다 3×상자수)를
    그대로 두고 **자리만 맞바꾼다**. 그래서 구조 검사(색 개수·상자 수)는 언제나 맞는다.
    """
    screws = stage["screws"]
    n = len(screws)
    quota = quota_colors(stage["queue"])
    rnd = random.Random(seed)
    rnd.shuffle(quota)
    for s, c in zip(screws, quota):
        s["color"] = c
    per = plate_members(screws)
    # 판마다 색 개수 / 색마다 보이는 나사 수
    pc = {pi: {} for pi in per}
    for i, s in enumerate(screws):
        pc[s["plate"]][s["color"]] = pc[s["plate"]].get(s["color"], 0) + 1
    b = R.Board(stage)
    vis = [b.visible(i) for i in range(n)]
    vc = {}
    for i, s in enumerate(screws):
        if vis[i]:
            vc[s["color"]] = vc.get(s["color"], 0) + 1
    nbr = neighbor_list(stage)
    q = stage["queue"]
    early = q[:COLOR_RULES['first_boxes']]
    over_w, adj_w, early_w, line_w = 1000.0, 300.0, 400.0, 3.0

    def plate_over(pi):
        return sum(max(0, v - COLOR_RULES['plate_max']) for v in pc[pi].values())

    def adj_in(group):
        g = set(group)
        t = 0
        for a in g:
            for bb in nbr[a]:
                if bb in g and a < bb and screws[a]["color"] == screws[bb]["color"]:
                    t += 1
        return t

    def early_pen():
        t = 0.0
        for c in early:
            v = vc.get(c, 0)
            if v > COLOR_RULES['first_visible_max']:
                t += (v - COLOR_RULES['first_visible_max']) * early_w
            if v == 0:
                t += 12.0          # 아예 안 보이면 첫 상자를 시작하기 어렵다
        return t

    def line_pen(group):
        g = set(group)
        t = 0.0
        for a in g:
            for bb in nbr[a]:
                if bb in g and a < bb and screws[a]["color"] == screws[bb]["color"]:
                    if (abs(screws[a]["x"] - screws[bb]["x"]) < 1e-6 or
                            abs(screws[a]["y"] - screws[bb]["y"]) < 1e-6):
                        t += line_w
        return t

    def local(group):
        plates = set(screws[i]["plate"] for i in group)
        return (sum(plate_over(pi) for pi in plates) * over_w +
                adj_in(group) * adj_w + line_pen(group))

    cost = (sum(plate_over(pi) for pi in pc) * over_w +
            adj_in(range(n)) * adj_w + line_pen(range(n)) + early_pen())
    best, best_cols = cost, [s["color"] for s in screws]
    T0 = 30.0
    for it in range(iters):
        T = T0 * (1 - it / float(iters)) + 0.05
        i = rnd.randrange(n)
        j = rnd.randrange(n)
        if screws[i]["color"] == screws[j]["color"]:
            continue
        group = set([i, j]) | set(nbr[i]) | set(nbr[j])
        before = local(group) + early_pen()
        ci, cj = screws[i]["color"], screws[j]["color"]
        # 적용
        for k, old, new in ((i, ci, cj), (j, cj, ci)):
            pc[screws[k]["plate"]][old] -= 1
            if pc[screws[k]["plate"]][old] == 0:
                del pc[screws[k]["plate"]][old]
            pc[screws[k]["plate"]][new] = pc[screws[k]["plate"]].get(new, 0) + 1
            if vis[k]:
                vc[old] -= 1
                vc[new] = vc.get(new, 0) + 1
        screws[i]["color"], screws[j]["color"] = cj, ci
        after = local(group) + early_pen()
        delta = after - before
        if delta <= 0 or rnd.random() < math.exp(-delta / T):
            cost += delta
            if cost < best - 1e-9:
                best = cost
                best_cols = [s["color"] for s in screws]
        else:
            for k, old, new in ((i, cj, ci), (j, ci, cj)):
                pc[screws[k]["plate"]][old] -= 1
                if pc[screws[k]["plate"]][old] == 0:
                    del pc[screws[k]["plate"]][old]
                pc[screws[k]["plate"]][new] = pc[screws[k]["plate"]].get(new, 0) + 1
                if vis[k]:
                    vc[old] -= 1
                    vc[new] = vc.get(new, 0) + 1
            screws[i]["color"], screws[j]["color"] = ci, cj
    for s, c in zip(screws, best_cols):
        s["color"] = c
    return best


def temp_min_solve(stage, hi=R.TEMP_SLOTS, lo_cap=40000, hi_cap=160000):
    """임시 구멍을 최소 몇 칸 써야 풀리는가 (0..hi) + 그때의 정답.

    k 칸으로 풀리는지를 k=0 부터 차례로 본다 — 처음 풀린 k 가 tempMin.
    낮은 k 는 탐색이 금방 끝나므로 cap 을 작게 준다.
    """
    for k in range(hi + 1):
        cap = lo_cap if k < hi else hi_cap
        sol, _nodes = R.solve_fast(dict(stage), cap=cap, temp_slots=k)
        if sol is not None:
            return k, sol
    return None, None


def latest_temp(stage, sol):
    """정답 차례가 실제로 쓴 임시 구멍 최대 칸 수"""
    b = R.Board(stage)
    for i in sol:
        b.tap(i)
    return b.max_temp


def mix_ratio(stage):
    """'위층부터 차례로' 차례에서 색이 바뀌는 비율 (색이 얼마나 섞였나)"""
    order = canonical_order(stage['plates'], stage['screws'])
    cols = [stage['screws'][i]['color'] for i in order]
    changes = sum(1 for i in range(1, len(cols)) if cols[i] != cols[i - 1])
    return changes / float(max(1, len(cols) - 1))


def trim_to_multiple(plates, screws):
    """나사 수를 3의 배수로 맞춘다 — 나사가 가장 많은 판에서 보이는 나사 하나를 덜어 낸다."""
    while len(screws) % R.BOX_SLOTS:
        counts = {}
        for s in screws:
            counts[s["plate"]] = counts.get(s["plate"], 0) + 1
        cands = [s for s in screws if counts[s["plate"]] > 1]
        if not cands:
            break
        st = {"plates": plates, "screws": screws, "queue": [0] * max(1, len(screws) // 3)}
        b = R.Board(st)
        cands.sort(key=lambda s: (-counts[s["plate"]], 0 if b.visible(screws.index(s)) else 1, -s["y"]))
        screws.remove(cands[0])
    return screws


def flow_play(stage):
    """'위층부터 차례로 벗겨 내기' 흐름 — 통계용(예전 난이도 잣대)."""
    b = R.Board(stage)
    order = canonical_order(stage['plates'], stage['screws'])
    for i in order:
        if b.status != 'play':
            break
        if not b.can_tap(i):
            return 6, mix_ratio(stage), None
        b.tap(i)
    if b.status != 'win':
        return 6, mix_ratio(stage), None
    return b.max_temp, mix_ratio(stage), order


def compactness(plates):
    """판들이 모인 모양이 얼마나 알찬가 — 판이 덮는 칸 / 감싸는 사각형 넓이 (0~1)."""
    cells = set()
    for p in plates:
        cells |= set(R.plate_cells(p))
    if not cells:
        return 0.0
    xs = [c[0] for c in cells]; ys = [c[1] for c in cells]
    w = max(xs) - min(xs) + 1
    h = max(ys) - min(ys) + 1
    return len(cells) / float(max(1, w * h))


def build_plan(P, L, S, mode, n, rnd, colors=8):
    """판 수 P, 층 수 L, 나사 목표 S 에 맞는 판 구성을 고른다.

    판 하나의 나사 수는 2×색수 를 넘지 않게 한다 — 그래야 '한 판에 같은 색 최대 2개'
    규칙(R1)을 어떤 판에서도 예외 없이 지킬 수 있다.
    """
    plate_cap = 2 * max(1, colors)
    lower_pool = [k for k in (BASE_KINDS if mode in ('easy', 'normal') else BASE_KINDS[:4])
                  if 4 <= KIND_SCREWS[k] <= plate_cap]
    upper_pool = [k for k in (UPPER_KINDS if mode in ('hard', 'hell') else UPPER_KINDS[:6])
                  if 4 <= KIND_SCREWS[k] <= plate_cap]
    if not lower_pool or not upper_pool:
        return None
    P = max(1, P)
    L = max(1, min(L, P))
    best, best_score = None, 1e9
    for _attempt in range(40):
        # 층마다 판 수 나누기 — 아래층이 넓고 위층이 좁게
        layers = [[] for _ in range(L)]
        order = list(range(L))
        left = P
        for i in order:
            layers[i].append(None)      # 층마다 최소 한 장
            left -= 1
        while left > 0:
            # 아래층에 조금 더 몰아준다
            w = [1.0 / (i + 1.2) for i in range(L)]
            pick = rnd.choices(order, weights=w)[0]
            layers[pick].append(None)
            left -= 1
        plan = []
        nominal = 0
        for li in range(L):
            for _pi in range(len(layers[li])):
                pool = lower_pool if li == 0 else upper_pool
                kind = rnd.choice(pool)
                plan.append((li, kind))
                nominal += KIND_SCREWS[kind]
        # 나사 목표에 가깝게 — 큰 판/작은 판을 서로 바꿔 본다
        for _fix in range(60):
            diff = nominal - S
            if abs(diff) <= 2:
                break
            idx = rnd.randrange(len(plan))
            li, kind = plan[idx]
            pool = lower_pool if li == 0 else upper_pool
            if diff > 0:
                smaller = [k for k in pool if KIND_SCREWS[k] < KIND_SCREWS[kind]]
                if not smaller:
                    continue
                new = rnd.choice(smaller)
            else:
                bigger = [k for k in pool if KIND_SCREWS[k] > KIND_SCREWS[kind]]
                if not bigger:
                    continue
                new = rnd.choice(bigger)
            nominal += KIND_SCREWS[new] - KIND_SCREWS[kind]
            plan[idx] = (li, new)
        score = abs(nominal - S) + (0.6 if nominal % 3 else 0)
        if score < best_score:
            best_score, best = score, plan
        if best_score <= 0.6:
            break
    return best


def _pack(stage, sol, mode, n, plates, screws, queue, cnt, boxes, colors,
          covered0, cov_ratio, used, s2, k, flow, mix):
    st = dict(stage)
    st["solution"] = list(sol)
    b = R.Board(st)
    for i in sol:
        b.tap(i)
    cs = color_stats(st)
    meta = {
        "mode": mode, "compact": round(compactness(plates), 2), "screws": cnt, "boxes": boxes,
        "layers": max(p["layer"] for p in plates) + 1, "plateCount": len(plates),
        "colors": len(colors), "swaps": used, "seed": s2,
        "flow": flow, "mix": round(mix, 3), "maxTemp": b.max_temp,
        "tempMin": k, "colorSeed": used,
        "plate3": cs['plate3'], "adj": cs['adj'], "straight": cs['straight'],
        "firstVis": cs['first_vis'],
        "visible0": cnt - covered0, "covered": covered0,
        "coverRatio": round(cov_ratio, 3),
    }
    return dict(stage=st, meta=meta)


REQUIRE_FRESH = False       # --fresh: 저장된 정답 말고 '새로 풀기'로도 풀리는 판만 쓴다


def make_stage(mode, n, target=None, attempts=26, verbose=False, require_fresh=None):
    """한 판 빚기 — 판을 놓고, 색을 흩뿌리고, 솔버로 난이도(임시 구멍 칸)를 맞춘다."""
    tg = target or targets(mode, n)
    lo_k, hi_k = TEMP_BAND.get(mode, (0, R.TEMP_SLOTS))
    best = None            # 색 규칙은 지켰지만 난이도가 목표 밖인 판 (뒤에서 후보)
    best_score = 1e9
    log = []
    base_seed = n * 7919 + MODE_ORDER.index(mode) * 104729 + 11
    for att in range(attempts):
        rnd = random.Random(base_seed + att * 31)
        colors_target = min(tg['colors'], len(PALETTE))
        plan = build_plan(tg['plates'], tg['layers'], tg['screws'], mode, n, rnd, colors_target)
        if not plan:
            log.append('판 구성 실패')
            continue
        est_screws = sum(KIND_SCREWS[k] for _l, k in plan)
        upper = sum(1 for l, _k in plan if l > 0)
        cov_each = max(1.0, tg['cover'] * est_screws / max(1, upper))
        global covered_all
        res = None
        for ps in range(3):
            covered_all = set()
            res = place_plates(plan, base_seed + att * 97 + ps * 13, cover_target=cov_each)
            if res:
                break
        if not res:
            log.append('배치 실패')
            continue
        plates, screws = res
        screws = [dict(s) for s in screws]
        screws.sort(key=lambda s: (s["y"], s["x"]))
        screws = trim_to_multiple(plates, screws)
        cnt = len(screws)
        if cnt < SCREWS_MIN or cnt > SCREWS_MAX:
            log.append('나사 %d개' % cnt)
            continue
        if abs(cnt - tg['screws']) > 3 and att < attempts - 6:
            log.append('나사 %d (목표 %d)' % (cnt, tg['screws']))
            continue
        boxes = cnt // R.BOX_SLOTS
        colors = list(range(min(tg['colors'], boxes, len(PALETTE))))
        st_base = {"plates": plates, "screws": screws, "queue": [0] * boxes}
        b = R.Board(st_base)
        covered0 = sum(1 for i in range(b.n) if not b.visible(i))
        cov_ratio = covered0 / float(cnt)
        if abs(cov_ratio - tg['cover']) > 0.14 and att < attempts - 6:
            log.append('가림 %.2f (목표 %.2f)' % (cov_ratio, tg['cover']))
            continue
        comp = compactness(plates)
        if comp < 0.44 and att < attempts - 6:
            log.append('판이 흩어짐 %.2f' % comp)
            continue
        # ---- 색 흩뿌리기 + 난이도(임시 구멍 tempMin) 맞추기
        for qs in range(3):
            rnd2 = random.Random(base_seed + att * 61 + qs * 977)
            queue = make_queue(boxes, colors, rnd2)
            for ss in range(3):
                stage = {
                    "n": n, "mode": mode,
                    "plates": [dict(p) for p in plates],
                    "screws": [dict(s) for s in screws],
                    "queue": list(queue),
                }
                cseed = base_seed * 7 + att * 131 + qs * 17 + ss
                cost = recolor_sa(stage, cseed, iters=26000 if ss == 0 else 16000)
                bad = color_violations(stage)
                if bad:
                    log.append('색 규칙: ' + bad[0])
                    continue
                probs = R.structural_check(stage)
                if probs:
                    log.append('구조: ' + probs[0])
                    continue
                k, sol = temp_min_solve(stage)
                if sol is None:
                    log.append('임시 구멍 5칸으로 못 품')
                    continue
                ok, why = R.replay(stage, sol)
                if not ok:
                    log.append('정답 되짚기 실패: ' + why)
                    continue
                # 독립 솔버 검사(verify-stages.py 와 같은 잣대) — 저장된 정답 말고
                # 처음부터 풀어도 5칸으로 풀려야 쓴다.
                fast, fnodes = R.solve_fast(dict(stage), cap=120000, temp_slots=R.TEMP_SLOTS)
                if fast is None:
                    log.append('새로 풀기 실패 (%d 노드)' % fnodes)
                    continue
                okf, whyf = R.replay(stage, fast)
                if not okf:
                    log.append('새로 푼 정답 되짚기 실패: ' + whyf)
                    continue
                in_band = lo_k <= k <= hi_k
                gap = 0 if in_band else min(abs(k - lo_k), abs(k - hi_k))
                cand = _pack(stage, sol, mode, n, plates, screws, queue, cnt, boxes, colors,
                             covered0, cov_ratio, cseed, 0, k,
                             flow_play(dict(stage))[0], mix_ratio(stage))
                if in_band:
                    best, best_score = cand, -1
                    break
                if gap < best_score:
                    best, best_score = cand, gap
                    log.append('임시 구멍 %d칸 (목표 %d~%d)' % (k, lo_k, hi_k))
            if best_score < 0:
                break
        if best_score < 0:
            break
    if best is None:
        raise SystemExit('%s %d 판을 못 빚었습니다:\n  %s' % (mode, n, '\n  '.join(log[-6:])))
    return best['stage'], best['meta']


# ---------------------------------------------------------------- 이름
SHAPE_WORD = {
    'circ': '동그라미', 'circle': '동그라미', 'L': 'L자', 'plus': '십자', 'U': 'U자', 'T': 'T자',
    'r5x3': '큰 판', 'r4x3': '넓은 판', 'r5x2': '긴 판', 'r4x2': '긴 판',
    'r3x3': '네모 판', 'r3x2': '작은 판', 'r2x2': '작은 판', 'r2x3': '세로 판',
    'rect': '네모 판',
}
LAYER_WORD = ['한 겹', '두 겹', '세 겹', '네 겹', '다섯 겹', '여섯 겹', '일곱 겹']


def _area(p):
    bx = R.plate_bbox(p)
    return (bx[2] - bx[0]) * (bx[3] - bx[1])


def title_for(stage):
    plates = stage['plates']
    layers = max(p['layer'] for p in plates) + 1
    # 가장 눈에 띄는 판 — 위층에서 가장 큰 판
    top_layer = layers - 1
    cands = [p for p in plates if p['layer'] == top_layer]
    top = max(cands, key=_area) if cands else plates[0]
    shape = top.get('shape') or 'rect'
    word = SHAPE_WORD.get(shape, '네모 판')
    if shape == 'rect':
        bbx = R.plate_bbox(top)
        w = round((bbx[2] - bbx[0]) / R.CELL)
        h = round((bbx[3] - bbx[1]) / R.CELL)
        if w >= 5 and h >= 3:
            word = '큰 판'
        elif w >= 5 or (w >= 4 and h >= 2):
            word = '긴 판'
        elif w >= 3 and h >= 3:
            word = '네모 판'
        else:
            word = '작은 판'
    return '%s %s' % (word, LAYER_WORD[min(layers - 1, len(LAYER_WORD) - 1)])


# ---------------------------------------------------------------- 쓰기
def js_data(stages):
    out = []
    for st in stages:
        out.append({
            "n": st["n"], "title": st["title"], "tip": st["tip"],
            "plates": st["plates"],
            "screws": [[round(s["x"], 2), round(s["y"], 2), s["color"], s["plate"]] for s in st["screws"]],
            "queue": st["queue"],
            "solution": st["solution"],
        })
    return out


def write_mode_js(mode, stages):
    c = CURVES[mode]
    colors = [x for x, _n in PALETTE]
    names = [n for _c, n in PALETTE]
    body = json.dumps(js_data(stages), ensure_ascii=False, separators=(",", ":"))
    txt = (
        "/* =====================================================================\n"
        "   SCREW JAM — 나사 풀기 퍼즐 · %s 모드 %d스테이지 (자동 생성 파일)\n"
        "   ---------------------------------------------------------------------\n"
        "   tools/bake-stages.py 가 만듭니다. 손으로 고치지 마세요.\n"
        "   모두 sj_rules.solve() 로 '클리어 가능'을 확인한 판이고, solution 은\n"
        "   그 확인에 쓴 누르는 차례(나사 번호)입니다.\n"
        "   screws: [x(칸), y(칸), color, plate]  ·  queue: 상자 색 순서\n"
        "   ===================================================================== */\n"
        "window.SJ_STAGES = window.SJ_STAGES || {};\n"
        "window.SJ_STAGES.%s = {\n"
        "  mode: '%s',\n"
        "  name: '%s',\n"
        "  total: %d,\n"
        "  cell: %d,\n"
        "  origin: %d,\n"
        "  board: %d,\n"
        "  colors: %s,\n"
        "  colorNames: %s,\n"
        "  stages: %s\n"
        "};\n"
    ) % (c['name'], len(stages), mode, mode, c['name'], len(stages),
         R.CELL, R.ORIGIN, R.BOARD, json.dumps(colors), json.dumps(names, ensure_ascii=False), body)
    path = os.path.join(ROOT, 'js', 'stages-%s.js' % mode)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(txt)
    return path


def cache_path(mode):
    os.makedirs(CACHE_DIR, exist_ok=True)
    return os.path.join(CACHE_DIR, '%s.json' % mode)


def load_cache(mode):
    p = cache_path(mode)
    if not os.path.exists(p):
        return {}
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def save_cache(mode, data):
    with open(cache_path(mode), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False)


def stage_from_cache(raw):
    return {
        'n': raw['n'], 'title': raw['title'], 'tip': raw['tip'], 'mode': raw['mode'],
        'plates': raw['plates'], 'queue': raw['queue'],
        'screws': [{'x': a[0], 'y': a[1], 'color': a[2], 'plate': a[3]} for a in raw['screws']],
        'solution': raw['solution'],
    }


def bake_range(mode, lo, hi, report_only=False, quiet=False, jobs=1):
    cache = load_cache(mode)
    t0 = time.time()
    prev = None
    todo = [n for n in range(lo, hi + 1) if not (str(n) in cache and cache[str(n)].get('mode') == mode)]
    if jobs > 1 and len(todo) > 1:
        import multiprocessing as mp
        with mp.Pool(jobs) as pool:
            for n, st, meta, why in pool.imap_unordered(_bake_one, [(mode, n, None, ATTEMPTS.get(mode, 26)) for n in todo]):
                if st is None:
                    if not quiet:
                        print('  ! %s %d 병렬 빚기 실패 — 뒤에서 다시 시도한다: %s'
                              % (mode, n, why.replace('\n', ' ')[:160]), flush=True)
                    continue
                st['title'] = title_for(st)
                st['tip'] = TIPS[mode][(n - 1) % len(TIPS[mode])]
                meta['title'] = st['title']
                meta['tip'] = st['tip']
                cache[str(n)] = dict(n=n, mode=mode, title=st['title'], tip=st['tip'],
                                     plates=st['plates'], queue=st['queue'],
                                     screws=[[s['x'], s['y'], s['color'], s['plate']] for s in st['screws']],
                                     solution=st['solution'], meta=meta)
                if not quiet:
                    print('  %s %3d %-12s 나사 %2d · 판 %d · 층 %d · 색 %d · 가림 %.0f%% · tempMin %s · 판내3+ %d · 이웃같은 %d · 첫상자 %s · 섞임 %.2f'
                          % (mode, n, st['title'], meta['screws'], meta['plateCount'], meta['layers'],
                             meta['colors'], meta['coverRatio'] * 100, meta.get('tempMin'),
                             meta.get('plate3', 0), meta.get('adj', 0), meta.get('firstVis'),
                             meta.get('mix', 0)), flush=True)
        save_cache(mode, cache)
    # 병렬로 못 빚은 판은 여기서 더 많은 씨앗으로 다시 시도한다
    for n in range(lo, hi + 1):
        key = str(n)
        if key in cache and cache[key].get('mode') == mode:
            continue
        st, meta = make_stage(mode, n, targets(mode, n), attempts=160)
        st['title'] = title_for(st)
        st['tip'] = TIPS[mode][(n - 1) % len(TIPS[mode])]
        meta['title'] = st['title']
        meta['tip'] = st['tip']
        cache[key] = dict(n=n, mode=mode, title=st['title'], tip=st['tip'],
                          plates=st['plates'], queue=st['queue'],
                          screws=[[s['x'], s['y'], s['color'], s['plate']] for s in st['screws']],
                          solution=st['solution'], meta=meta)
        save_cache(mode, cache)
        if not quiet:
            print('  ~ %s %d 다시 빚음 — 나사 %d' % (mode, n, meta['screws']), flush=True)
    for n in range(lo, hi + 1):
        key = str(n)
        if key in cache and cache[key].get('mode') == mode:
            st = stage_from_cache(cache[key])
            meta = dict(cache[key].get('meta') or {})
            if not meta.get('title'):
                st['title'] = title_for(st)
                meta['title'] = st['title']
        elif jobs > 1:
            continue          # 병렬로 빚은 판은 위에서 이미 찍었다
        else:
            tg = targets(mode, n)
            st, meta = make_stage(mode, n, tg, attempts=ATTEMPTS.get(mode, 26))
            st['title'] = meta.get('title') or title_for(st)
            st['tip'] = meta.get('tip') or TIPS[mode][(n - 1) % len(TIPS[mode])]
            meta['title'] = st['title']
            meta['tip'] = st['tip']
            cache[key] = dict(n=n, mode=mode, title=st['title'], tip=st['tip'],
                              plates=st['plates'], queue=st['queue'],
                              screws=[[s['x'], s['y'], s['color'], s['plate']] for s in st['screws']],
                              solution=st['solution'], meta=meta)
            save_cache(mode, cache)
        if prev is not None and meta.get('screws', 0) < prev:
            if not quiet:
                print('  ! %s %d 나사 수가 앞 스테이지보다 적다 (%d < %d)' % (mode, n, meta['screws'], prev))
        prev = meta.get('screws', 0)
        if not quiet and not (jobs > 1 and str(n) in cache and cache[str(n)].get('_printed')):
            print('  %s %3d %-12s 나사 %2d · 상자 %2d · 판 %d · 층 %d · 색 %d · 보임 %2d (가림 %2d, %.0f%%) · tempMin %s · 판내3+ %d · 이웃같은 %d · 첫상자 %s · 섞임 %.2f'
                  % (mode, n, st['title'], meta['screws'], meta['boxes'], meta['plateCount'],
                     meta['layers'], meta['colors'], meta['visible0'], meta['covered'],
                     meta['coverRatio'] * 100, meta.get('tempMin'), meta.get('plate3', 0),
                     meta.get('adj', 0), meta.get('firstVis'), meta.get('mix', 0)))
    # 스테이지가 뒤로 갈수록 나사 수가 줄지 않게 — 줄어든 판은 앞 판의 나사 수를 목표로 다시 빚는다
    if lo == 1 and hi == TOTAL:
        for _pass in range(2):
            fixed = 0
            for n in range(2, TOTAL + 1):
                a = cache.get(str(n - 1)); b = cache.get(str(n))
                if not a or not b:
                    continue
                prev_n = (a.get('meta') or {}).get('screws', 0)
                if (b.get('meta') or {}).get('screws', 0) < prev_n:
                    tg = targets(mode, n)
                    tg['screws'] = prev_n
                    try:
                        st, meta = make_stage(mode, n, tg, attempts=24)
                    except SystemExit:
                        continue          # 못 빚으면 그대로 두고 다음 판으로
                    st['title'] = title_for(st)
                    st['tip'] = TIPS[mode][(n - 1) % len(TIPS[mode])]
                    meta['title'] = st['title']
                    meta['tip'] = st['tip']
                    cache[str(n)] = dict(n=n, mode=mode, title=st['title'], tip=st['tip'],
                                         plates=st['plates'], queue=st['queue'],
                                         screws=[[s['x'], s['y'], s['color'], s['plate']] for s in st['screws']],
                                         solution=st['solution'], meta=meta)
                    fixed += 1
                    if not quiet:
                        print('  ~ %s %d 다시 빚음 — 나사 %d' % (mode, n, meta['screws']))
            save_cache(mode, cache)
            if not fixed:
                break
    if not report_only:
        stages = [stage_from_cache(cache[str(n)]) for n in range(1, TOTAL + 1) if str(n) in cache]
        if len(stages) == TOTAL:
            p = write_mode_js(mode, stages)
            if not quiet:
                print('  wrote', p, '(%.1fKB)' % (os.path.getsize(p) / 1024.0))
    if not quiet:
        print('  %s %d~%d · %.0fs' % (mode, lo, hi, time.time() - t0))


def _bake_one(arg):
    mode, n, tg, attempts = arg
    try:
        st, meta = make_stage(mode, n, tg, attempts=attempts)
    except SystemExit as e:
        return n, None, None, str(e)
    return n, st, meta, None


def main():
    args = [a for a in sys.argv[1:]]
    report_only = '--report' in args
    global REQUIRE_FRESH
    if '--fresh' in args:
        REQUIRE_FRESH = True
    assemble = '--assemble' in args
    retitle = '--retitle' in args
    jobs = 1
    for a in list(args):
        if a.startswith('--jobs='):
            jobs = max(1, int(a.split('=')[1]))
    args = [a for a in args if not a.startswith('--')]
    modes = MODE_ORDER
    if args and args[0] in CURVES:
        modes = [args[0]]
        args = args[1:]
    lo, hi = 1, TOTAL
    if len(args) >= 2:
        lo, hi = int(args[0]), int(args[1])
    elif len(args) == 1:
        lo = hi = int(args[0])
    if retitle:
        for mode in modes:
            cache = load_cache(mode)
            n_ch = 0
            for n in range(1, TOTAL + 1):
                if str(n) not in cache:
                    continue
                st = stage_from_cache(cache[str(n)])
                t = title_for(st)
                if cache[str(n)].get('title') != t:
                    cache[str(n)]['title'] = t
                    cache[str(n)].setdefault('meta', {})['title'] = t
                    n_ch += 1
            save_cache(mode, cache)
            print('%s: 제목 %d개 고침' % (mode, n_ch))
        return
    if assemble:
        for mode in modes:
            cache = load_cache(mode)
            stages = [stage_from_cache(cache[str(n)]) for n in range(1, TOTAL + 1) if str(n) in cache]
            if not stages:
                print('%s: 빚어 둔 판이 없습니다' % mode)
                continue
            if not report_only:
                p = write_mode_js(mode, stages)
                print('wrote', p, '(%.1fKB)' % (os.path.getsize(p) / 1024.0))
        return
    for mode in modes:
        bake_range(mode, lo, hi, report_only=report_only, jobs=jobs)


if __name__ == '__main__':
    main()
