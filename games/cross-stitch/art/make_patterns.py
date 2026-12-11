#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Generate patterns.js from the illustrated pixel-art sources.

각 도안의 원화(cs-art/*.png)를 목표 칸 수로 줄이고 팔레트로 정리해
십자수 도안(grid + colors)으로 바꾼다. gen.py 와 같은 출력 형식을 쓴다.
"""
import colorsys, hashlib, json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'source')      # 도안 원화 (480px)
GAME = os.path.dirname(HERE)           # games/cross-stitch
PREVIEW = os.path.join(HERE, 'preview')
THUMB = os.path.join(HERE, 'thumb')     # 갤러리 카드용 고해상도 흑백 스케치
THUMB_K = 7                             # 한 칸 = 7×7 픽셀 (40칸 도안 → 280px 스케치)
CHARS = '0123456789abcdefghijklmnopqrstuvwxyz'

# id, 파일, 이름, 이모지, 주제, 난이도, 칸 수, 색 수, 바깥 배경을 빈 칸으로?
# mask=True  → 그림이 배경 위에 떠 있는 그림(고양이·나비·소녀…). 바깥 배경을 지워
#               '고양이는 고양이 모양' 도안으로 만든다.
# mask=False → 하늘·들판이 그림의 일부인 풍경(튤립·해바라기·별빛 호수). 네모를 유지한다.
SPECS = [
    ('cat',        '귀여운 고양이',   '🐱', '동물', '쉬움',  40, 30, True),
    ('tulip',      '봄의 튤립',       '🌷', '꽃',   '쉬움',  40, 30, False),
    ('strawberry', '딸기 바구니',     '🍓', '음식', '쉬움',  40, 28, True),
    ('butterfly',  '나비와 정원',     '🦋', '동물', '보통',  42, 32, True),
    ('sunflower',  '해바라기',        '🌻', '꽃',   '보통',  42, 30, False),
    ('brunch',     '브런치 타임',     '🍳', '음식', '보통',  42, 32, True),
    ('camera',     '빈티지 카메라',   '📷', '사물', '보통',  40, 28, True),
    ('girl',       '리본 소녀',       '🎀', '사람', '보통',  42, 32, True),
    ('nightsky',   '별빛 호수',       '🌙', '풍경', '어려움', 44, 34, False),
    # 12월 일일 도안 — 겨울·크리스마스 (배경 위에 떠 있는 그림이라 실루엣으로 오린다)
    ('xmastree',   '크리스마스 트리', '🎄', '겨울', '쉬움',  44, 32, True, 0.80),
    ('ornament',   '오너먼트 볼',     '🪩', '겨울', '쉬움',  36, 30, True, 0.80),
    ('snowman',    '눈사람',          '⛄', '겨울', '보통',  44, 32, True, 0.80),
    ('mittens',    '겨울 털장갑',     '🧤', '겨울', '보통',  42, 30, True, 0.80),
    ('stocking',   '산타 양말',       '🧦', '겨울', '보통',  40, 30, True, 0.80),
    ('giftbox',    '선물 상자',       '🎁', '겨울', '보통',  40, 30, True, 0.80),
    ('ginger',     '진저브레드 쿠키', '🍪', '겨울', '쉬움',  38, 30, True, 0.80),
    ('bell',       '징글벨',          '🔔', '겨울', '쉬움',  36, 28, True, 0.80),
    # 12월 1~31일을 꽉 채우는 나머지 겨울 도안 (하루에 하나씩)
    ('santahat',   '산타 모자',       '🎅', '겨울', '쉬움',  40, 30, True, 0.80),
    ('reindeer',   '루돌프',          '🦌', '겨울', '보통',  40, 30, True, 0.80),
    ('candle',     '크리스마스 촛불', '🕯️', '겨울', '보통',  38, 30, True, 0.80),
    ('wreath',     '크리스마스 리스', '🎀', '겨울', '보통',  40, 30, True, 0.80),
    ('snowflake',  '눈결정',          '❄️', '겨울', '보통',  40, 30, True, 0.80),
    ('scarf',      '겨울 목도리',     '🧣', '겨울', '쉬움',  42, 30, True, 0.80),
    ('hotchoco',   '핫초코 머그',     '☕', '겨울', '쉬움',  38, 30, True, 0.80),
    ('gingerhouse','진저브레드 하우스','🏠', '겨울', '어려움', 42, 30, True, 0.80),
    ('bethstar',   '베들레헴 별',     '⭐', '겨울', '쉬움',  40, 30, True, 0.80),
    ('snowglobe',  '스노우글로브',    '⛄', '겨울', '보통',  40, 30, True, 0.80),
    ('walnutpie',  '호두파이',        '🥧', '겨울', '보통',  40, 30, True, 0.80),
    ('fireplace',  '벽난로',          '🔥', '겨울', '어려움', 44, 30, True, 0.80),
    ('penguin',    '겨울 펭귄',       '🐧', '겨울', '쉬움',  38, 30, True, 0.80),
    ('polarbear',  '북극곰',          '🐻‍❄️', '겨울', '쉬움',  38, 30, True, 0.80),
    ('owl',        '겨울 부엉이',     '🦉', '겨울', '보통',  38, 30, True, 0.80),
    ('snowpine',   '눈 덮인 소나무',  '🌲', '겨울', '보통',  40, 30, True, 0.80),
    ('trumpet',    '팡파레 나팔',     '🎺', '겨울', '보통',  42, 30, True, 0.80),
    ('newyearclock','새해 종소리 시계','🕰️', '겨울', '보통',  38, 30, True, 0.80),
    ('toast',      '연말 건배',       '🥂', '겨울', '보통',  44, 30, True, 0.80),
    ('fireworks',  '불꽃놀이',        '🎆', '겨울', '어려움', 40, 30, True, 0.80),
    ('firecracker','폭죽',            '🎇', '겨울', '보통',  38, 30, True, 0.80),
    ('beanie',     '겨울 털모자',     '🧶', '겨울', '쉬움',  38, 30, True, 0.80),
    ('sleigh',     '산타 썰매',       '🛷', '겨울', '어려움', 44, 30, True, 0.80),
]

# 일일 탭에 놓이는 12월 날짜 (그날의 도안). 탭·날짜 정보가 없는 도안은 라이브러리에 남는다.
# 12월 1일 ~ 31일 하루에 하나씩 — 원래 있던 8개는 날짜를 그대로 둔다(진행 기록 보존).
DAILY_DAY = {
    'xmastree': 1,
    'santahat': 2,
    'reindeer': 3,
    'ornament': 4,
    'candle': 5,
    'wreath': 6,
    'snowman': 7,
    'snowflake': 8,
    'scarf': 9,
    'hotchoco': 10,
    'mittens': 11,
    'gingerhouse': 12,
    'bethstar': 13,
    'snowglobe': 14,
    'stocking': 15,
    'walnutpie': 16,
    'fireplace': 17,
    'penguin': 18,
    'giftbox': 19,
    'polarbear': 20,
    'owl': 21,
    'ginger': 22,
    'snowpine': 23,
    'bell': 24,
    'trumpet': 25,
    'newyearclock': 26,
    'toast': 27,
    'fireworks': 28,
    'firecracker': 29,
    'beanie': 30,
    'sleigh': 31,
}

# 배경 위에 떠 있는 그림은 칸으로 줄이기 전에 그림 둘레를 먼저 잘라
# 그림이 격자를 꽉 채우게 한다 (작은 디테일이 살아남는다).
PRECROP = set(DAILY_DAY)

# 일일 도안은 배경을 라벤더빛으로 바꿔 두고 좁은 색 톨러런스로 지운다.
# 크림 배경 위의 흰 눈사람·흰 눈처럼 배경과 색이 가까운 부분까지 함께 지워지지 않게 하려는 것.
TINT_RGB = (185, 167, 232)
DAILY_MASK_TOL = 16.0
CLUSTER_TOL = 14.0        # 이만큼 가까운 색은 한 색으로 본다 (작을수록 색이 많아진다)


MASK_TOL = 55.0        # 가장자리 배경색과 이 정도로 비슷하면 배경으로 본다
MASK_MIN_FRAC = 0.05   # 이보다 적게 지워지면 그림 모양이 되지 않는다 — 네모 유지
MASK_MAX_FRAC = 0.58   # 이보다 많이 지워지면 그림이 사라진다 — 네모 유지
MASK_KEEP_FRAC = 0.03  # 배경 위에 떠 있는 이 비율보다 작은 조각은 지운다

SPECKLE_TOL = 125.0    # 이만큼 비슷한 색이면 잡티로 보고 녹인다
SPECKLE_MAX = 3        # 이만큼 작은 덩어리만
BRIDGE_TOL = 96.0      # 한 칸 틈을 사이에 둔 같은 색을 이어 줄 때의 색 차이
PALETTE_TOL = 30.0     # 눈에 거의 같은 색 합치기 (팔레트 중복 정리)
MIN_COLORS = 20        # 도안이 유지할 최소 색 수


def tint_background(im, rgb=TINT_RGB):
    """테두리와 이어진 배경만 라벤더로 갈아 끼운다 (윤곽 틈으로 새지 않게).

    배경을 눈에 띄게 다른 색으로 바꿔 두면 흰 눈·크림 쿠프처럼 배경과 색이
    거의 같은 부분도 배경만 정확히 지울 수 있다. 원화의 검은 윤곽을 벽으로 보고
    벽을 5px 부풀려(틈 막기) 그 사이로 번지는 배경만 칠한다.
    """
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    h, w, _ = a.shape
    edge = np.concatenate([a[0, :, :], a[-1, :, :], a[:, 0, :], a[:, -1, :]]).reshape(-1, 3)
    cols, counts = np.unique(edge, axis=0, return_counts=True)
    bg = cols[counts.argmax()].astype(np.float32)
    d = a - bg
    gap = ((2.0 * d[:, :, 0] ** 2 + 4.0 * d[:, :, 1] ** 2 + 3.0 * d[:, :, 2] ** 2) / 9.0) ** 0.5
    wall = Image.fromarray(((gap > 9.0).astype(np.uint8) * 255), 'L')
    wall = wall.filter(ImageFilter.MaxFilter(5))          # 윤곽 1~2칸 틈을 막는다

    mask = Image.new('L', (w, h), 0)
    mask.paste(wall, (0, 0))
    for seed in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        if mask.getpixel(seed) == 0:
            ImageDraw.floodfill(mask, seed, 255, thresh=0)
    flooded = np.asarray(mask) == 255
    flooded &= ~(np.asarray(wall) == 255)

    out = a.copy()
    out[flooded] = np.array(rgb, dtype=np.float32)
    return Image.fromarray(out.astype(np.uint8))


def hue_name(r, g, b):
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    deg = h * 360
    if s < 0.12:
        base = '회색'
    elif s < 0.28 and v < 0.45:
        base = '잿빛'
    elif deg < 12 or deg >= 345:
        base = '빨강'
    elif deg < 40:
        base = '주황'
    elif deg < 66:
        base = '노랑'
    elif deg < 160:
        base = '초록'
    elif deg < 200:
        base = '청록'
    elif deg < 250:
        base = '파랑'
    elif deg < 290:
        base = '보라'
    else:
        base = '분홍'
    if v < 0.3:
        return '진한 ' + base
    if v > 0.9 and s < 0.35:
        return '밝은 ' + base
    if s < 0.3:
        return '연한 ' + base
    return base


def components(px, n):
    """8방향으로 이어진 같은 색 덩어리 목록 [(색, [칸...]), ...]"""
    seen = [False] * (n * n)
    out = []
    for i in range(n * n):
        if seen[i]:
            continue
        v = px[i]
        q = [i]
        seen[i] = True
        cells = []
        while q:
            c = q.pop()
            cells.append(c)
            x, y = c % n, c // n
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if not (dx or dy):
                        continue
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < n and 0 <= ny < n:
                        ni = ny * n + nx
                        if not seen[ni] and px[ni] == v:
                            seen[ni] = True
                            q.append(ni)
        out.append((v, cells))
    return out


def color_dist(c1, c2):
    return ((c1[0] - c2[0]) ** 2 + (c1[1] - c2[1]) ** 2 + (c1[2] - c2[2]) ** 2) ** 0.5


def color_gap(c1, c2):
    """눈에 보이는 색 차이 (초록에 가중치를 둔 근사치)"""
    dr, dg, db = c1[0] - c2[0], c1[1] - c2[1], c1[2] - c2[2]
    return ((2 * dr * dr + 4 * dg * dg + 3 * db * db) / 9.0) ** 0.5


# 사진을 줄이다 보면 흰색이 다섯 가지, 주황이 여섯 가지로 갈라져
# 같은 배경에 비슷한 숫자가 점박이처럼 흩어진다. 눈에 거의 같은 색은 하나로 모은다.
def merge_close_colors(px, n, rgb_of, tol, min_colors=20):
    counts = {}
    for v in px:
        counts[v] = counts.get(v, 0) + 1
    for t in (tol, tol * 0.85, tol * 0.7, tol * 0.55, tol * 0.4):
        keep, remap = [], {}
        for i in sorted(counts, key=lambda i: -counts[i]):
            hit = None
            for k in keep:
                if color_gap(rgb_of(i), rgb_of(k)) < t:
                    hit = k
                    break
            if hit is None:
                keep.append(i)
                remap[i] = i
            else:
                remap[i] = hit
        if len(keep) >= min_colors:
            return [remap[v] for v in px]
    return px


# 같은 색이 흩어져 있으면 한 칸씩 따로 눌러야 해서 손이 아프다.
# 눈·입·윤곽처럼 대비가 큰 디테일은 건드리지 않고,
# 비슷한 색이 한두 칸 튀는 잡티만 옆 색에 녹여 덩어리를 키운다.
SPECKLE_TOL = 125.0    # 이만큼 비슷한 색이면 잡티로 보고 녹인다
SPECKLE_MAX = 3        # 이만큼 작은 덩어리만
BRIDGE_TOL = 96.0      # 한 칸 틈을 사이에 둔 같은 색을 이어 줄 때의 색 차이
PALETTE_TOL = 30.0     # 눈에 거의 같은 색 합치기 (팔레트 중복 정리)
MIN_COLORS = 20        # 도안이 유지할 최소 색 수


def merge_speckles(px, n, rgb_of):
    px = list(px)
    counts = {}
    for v in px:
        counts[v] = counts.get(v, 0) + 1
    for _ in range(6):
        comps = sorted(components(px, n), key=lambda c: len(c[1]))
        changed = False
        for v, cells in comps:
            if len(cells) > SPECKLE_MAX:
                continue
            vote = {}
            for c in cells:
                x, y = c % n, c // n
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        if not (dx or dy):
                            continue
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < n and 0 <= ny < n:
                            q = ny * n + nx
                            if px[q] != v:
                                vote[px[q]] = vote.get(px[q], 0) + (2 if (dx and dy) else 1)
            if not vote:
                continue
            best = max(vote.items(), key=lambda kv: (kv[1], counts.get(kv[0], 0)))[0]
            if color_dist(rgb_of(v), rgb_of(best)) > SPECKLE_TOL:
                continue                      # 대비가 큰 점 = 눈·입·윤곽, 그대로 둔다
            if counts[v] <= len(cells) and len(counts) <= MIN_COLORS:
                continue                      # 마지막 남은 색은 팔레트가 빈약해지지 않게 지킨다
            for c in cells:
                px[c] = best
            counts[v] -= len(cells)
            counts[best] += len(cells)
            changed = True
        if not changed:
            break
    return px


def bridge_gaps(px, n, rgb_of):
    """같은 색 덩어리가 한 칸 틈을 사이에 두고 마주 보면 그 틈을 메워 잇는다.
    (틈이 잡색 한 칸일 때만 — 도안의 큰 윤곽은 그대로 둔다)"""
    px = list(px)
    for _ in range(3):
        size_of = {}
        for v, cells in components(px, n):
            for c in cells:
                size_of[c] = len(cells)
        changed = False
        for y in range(1, n - 1):
            for x in range(1, n - 1):
                i = y * n + x
                if size_of[i] > 3:
                    continue
                for dx, dy in ((1, 0), (0, 1), (1, 1), (1, -1)):
                    ax, ay = x - dx, y - dy
                    bx, by = x + dx, y + dy
                    if not (0 <= ax < n and 0 <= ay < n and 0 <= bx < n and 0 <= by < n):
                        continue
                    a, b = ay * n + ax, by * n + bx
                    if px[a] == px[b] and px[a] != px[i] and size_of[a] >= 5:
                        if color_dist(rgb_of(px[i]), rgb_of(px[a])) <= BRIDGE_TOL:
                            px[i] = px[a]
                            changed = True
                            break
        if not changed:
            break
    return px


def same_ish(c1, c2, tol=MASK_TOL):
    return color_gap(c1, c2) <= tol


def mask_background(px, n, rgb_of, max_frac=None, tol=None):
    """도안 가장자리와 이어진 배경을 빈 칸(-1)으로 만든다.

    가장자리에서 4방향으로 번지며 배경색과 비슷한 칸만 지운다. 그래서
    고양이 흰 털·소녀 눈처럼 안쪽에 갇힌 밝은 색은 그대로 실로 놓을 수 있다.
    """
    if tol is None:
        tol = MASK_TOL
    if max_frac is None:
        max_frac = MASK_MAX_FRAC
    border = [i for i in range(n * n) if (i % n in (0, n - 1)) or (i // n in (0, n - 1))]
    counts = {}
    for i in border:
        counts[px[i]] = counts.get(px[i], 0) + 1
    bg = max(counts.items(), key=lambda kv: kv[1])[0]
    if counts[bg] < len(border) * 0.30:
        return px, 0.0, '가장자리가 여러 색(풍경)'      # 배경이 한 색으로 둘러싸이지 않음
    bgc = rgb_of(bg)

    out = list(px)
    seen = [False] * (n * n)
    q = [i for i in border if same_ish(rgb_of(px[i]), bgc, tol)]
    for i in q:
        seen[i] = True
    while q:
        c = q.pop()
        out[c] = -1
        x, y = c % n, c // n
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < n and 0 <= ny < n:
                ni = ny * n + nx
                if not seen[ni] and same_ish(rgb_of(px[ni]), bgc, tol):
                    seen[ni] = True
                    q.append(ni)

    frac = sum(1 for v in out if v < 0) / float(n * n)
    if frac < MASK_MIN_FRAC or frac > max_frac:
        return px, 0.0, '배경 비율 %.0f%% — 네모 유지' % (frac * 100)

    # 배경색과 비슷한 잔점(도트 무늬·얼룩)은 함께 지운다
    for _ in range(4):
        changed = False
        for v, cells in components(out, n):
            if v < 0 or len(cells) > 10:
                continue
            if all(same_ish(rgb_of(out[c]), bgc, tol * 1.7) for c in cells):
                for c in cells:
                    out[c] = -1
                changed = True
        if not changed:
            break

    # 배경 위에 떠 있는 작은 조각 (원화의 장식 점·먼지)은 지운다
    keep_min = max(18, int(n * n * MASK_KEEP_FRAC))
    for cells in solid_components(out, n):
        if len(cells) < keep_min:
            for c in cells:
                out[c] = -1

    # 도안 안쪽에 갇힌 한두 칸짜리 구멍은 옆 색으로 메운다 (찌꺼기 구멍)
    for cells in empty_components(out, n):
        if len(cells) > 6 or touches_border(cells, n):
            continue
        vote = {}
        for c in cells:
            x, y = c % n, c // n
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < n and 0 <= ny < n:
                    v = out[ny * n + nx]
                    if v >= 0:
                        vote[v] = vote.get(v, 0) + 1
        if vote:
            fill = max(vote.items(), key=lambda kv: kv[1])[0]
            for c in cells:
                out[c] = fill

    frac = sum(1 for v in out if v < 0) / float(n * n)
    return out, frac, '배경 지움 %.0f%%' % (frac * 100)


def solid_components(px, n):
    """색과 상관없이 맞닿아 있는 칸 덩어리 (배경을 지운 뒤 남은 그림 조각)"""
    seen = [False] * (n * n)
    out = []
    for i in range(n * n):
        if seen[i] or px[i] < 0:
            continue
        comp = [i]
        seen[i] = True
        q = [i]
        while q:
            c = q.pop()
            x, y = c % n, c // n
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < n and 0 <= ny < n:
                    ni = ny * n + nx
                    if not seen[ni] and px[ni] >= 0:
                        seen[ni] = True
                        comp.append(ni)
                        q.append(ni)
        out.append(comp)
    return out


def empty_components(px, n):
    """빈 칸(-1) 끼리 맞닿은 덩어리"""
    seen = [False] * (n * n)
    out = []
    for i in range(n * n):
        if seen[i] or px[i] >= 0:
            continue
        comp = [i]
        seen[i] = True
        q = [i]
        while q:
            c = q.pop()
            x, y = c % n, c // n
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < n and 0 <= ny < n:
                    ni = ny * n + nx
                    if not seen[ni] and px[ni] < 0:
                        seen[ni] = True
                        comp.append(ni)
                        q.append(ni)
        out.append(comp)
    return out


def touches_border(cells, n):
    for c in cells:
        if c % n in (0, n - 1) or c // n in (0, n - 1):
            return True
    return False


def content_bbox(px, w, h):
    """그림이 차지하는 사각 범위 (빈 칸만 남은 바깥 줄을 잘라 내기 전)."""
    xs = [i % w for i, v in enumerate(px) if v >= 0]
    ys = [i // w for i, v in enumerate(px) if v >= 0]
    if not xs:
        return 0, 0, w - 1, h - 1
    return min(xs), min(ys), max(xs), max(ys)


def crop_to_content(px, w, h):
    """빈 칸만 남은 바깥 줄을 잘라 낸다 (그림에 꼭 맞는 도안)."""
    xs = [i % w for i, v in enumerate(px) if v >= 0]
    ys = [i // w for i, v in enumerate(px) if v >= 0]
    if not xs:
        return px, w, h
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    if (x0, y0, x1, y1) == (0, 0, w - 1, h - 1):
        return px, w, h
    out = []
    for y in range(y0, y1 + 1):
        out.extend(px[y * w + x0:y * w + x1 + 1])
    return out, x1 - x0 + 1, y1 - y0 + 1


def crop_to_subject(im, n, tol=42.0, resample=Image.LANCZOS, with_meta=False):
    """단색 배경을 잘라 내고, 그림에 꼭 맞춰 n×n 칸 판 가운데에 놓는다.

    사진을 그대로 n×n 으로 줄이면 그림 둘레의 빈 배경이 칸을 잡아먹어
    작은 장식·별·눈이 뭉개진다. 먼저 잘라 두면 같은 칸 수로도 훨씬 선명하다.

    with_meta=True 이면 칸 좌표 → 원화 픽셀 좌표를 되짚을 수 있는 meta 를 함께 돌려준다
    (고해상도 카드 스케치를 원화에서 직접 잘라 오기 위해).
    """
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    h, w, _ = a.shape
    edge = np.concatenate([a[0, :, :], a[-1, :, :], a[:, 0, :], a[:, -1, :]])
    cols, counts = np.unique(edge.reshape(-1, 3), axis=0, return_counts=True)
    bg = cols[counts.argmax()].astype(np.float32)
    d = a - bg
    gap = ((2.0 * d[:, :, 0] ** 2 + 4.0 * d[:, :, 1] ** 2 + 3.0 * d[:, :, 2] ** 2) / 9.0) ** 0.5
    fg = gap > tol
    ys, xs = np.where(fg)
    if not len(xs):
        return (None, tuple(int(v) for v in bg), None) if with_meta else (None, tuple(int(v) for v in bg))
    pad = int(min(h, w) * 0.015)
    x0, x1 = max(0, int(xs.min()) - pad), min(w - 1, int(xs.max()) + pad)
    y0, y1 = max(0, int(ys.min()) - pad), min(h - 1, int(ys.max()) + pad)
    sub = im.crop((x0, y0, x1 + 1, y1 + 1))
    sw, sh = sub.size
    s = min(n / float(sw), n / float(sh)) * 0.9      # 둘레에 배경 여백을 남긴다
    sub = sub.resize((max(1, int(round(sw * s))), max(1, int(round(sh * s)))), resample)
    canvas = Image.new('RGB', (n, n), tuple(int(v) for v in bg))
    px_, py_ = (n - sub.size[0]) // 2, (n - sub.size[1]) // 2
    canvas.paste(sub, (px_, py_))
    meta = {'x0': x0, 'y0': y0, 's': s, 'px': px_, 'py': py_, 'w': w, 'h': h}
    if with_meta:
        return canvas, tuple(int(v) for v in bg), meta
    return canvas, tuple(int(v) for v in bg)


def snap_to_source_palette(im, ncolors):
    """안티앨리어싱으로 생긴 회색 테를 원래 색 중 가장 가까운 색으로 붙인다.

    큰 그림을 칸 수만큼 줄이면 검은 윤곽과 크림 배경 사이에 회색 띠가 생기고,
    그 띠가 도안에서는 엉뚱한 회색 숫자로 남는다. 원화의 팔레트로 다시 붙이면
    경계가 도안 색 둘 중 하나로 딱 떨어진다.
    """
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    h, w, _ = a.shape
    q = im.quantize(colors=ncolors, method=Image.MEDIANCUT, dither=Image.Dither.NONE)
    pal = np.array(q.getpalette()[:ncolors * 3], dtype=np.float32).reshape(-1, 3)
    flat = a.reshape(-1, 3)
    out = np.empty_like(flat)
    step = 150000
    for i in range(0, flat.shape[0], step):
        chunk = flat[i:i + step]
        d = ((chunk[:, None, :] - pal[None, :, :]) ** 2).sum(axis=2)
        out[i:i + step] = pal[d.argmin(axis=1)]
    return Image.fromarray(out.reshape(h, w, 3).astype(np.uint8))


def merge_specks(px, n, rgb_of, max_cells=2, tol=60.0):
    """한두 칸짜리 잡티를 옆 색에 녹인다 (눈·단추처럼 대비 큰 점은 그대로)."""
    px = list(px)
    for _ in range(3):
        changed = False
        for v, cells in sorted(components(px, n), key=lambda c: len(c[1])):
            if v < 0 or len(cells) > max_cells:
                continue
            vote = {}
            for c in cells:
                x, y = c % n, c // n
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        if not (dx or dy):
                            continue
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < n and 0 <= ny < n:
                            q = px[ny * n + nx]
                            if q >= 0 and q != v:
                                vote[q] = vote.get(q, 0) + (2 if (dx and dy) else 1)
            if not vote:
                continue
            best = max(vote.items(), key=lambda kv: kv[1])[0]
            if color_dist(rgb_of(v), rgb_of(best)) > tol:
                continue
            for c in cells:
                px[c] = best
            changed = True
        if not changed:
            break
    return px


def prune_fragments(px, n, min_frac=0.12, min_cells=10):
    """그림에서 떨어져 나온 작은 조각을 지운다 (가장 큰 덩어리 대비 min_frac 미만)."""
    comps = solid_components(px, n)
    if not comps:
        return px
    biggest = max(len(c) for c in comps)
    limit = max(min_cells, int(biggest * min_frac))
    out = list(px)
    for cells in comps:
        if len(cells) < limit:
            for c in cells:
                out[c] = -1
    return out


def drop_tint(px, rgb_of, tol=24.0):
    """라벤더빛으로 바꿔 둔 배경 칸을 모두 빈 칸으로 만든다.

    배경을 눈에 띄는 색으로 바꿨으니 가장자리에서 번지는 방식이 아니라
    색만 보고 지운다. 실타래 사이처럼 안쪽에 갇힌 배경도 확실히 사라진다.
    """
    tint = np.array(TINT_RGB, dtype=np.float32)
    out = []
    for v in px:
        if v < 0:
            out.append(-1)
            continue
        c = np.array(rgb_of(v), dtype=np.float32)
        d = c - tint
        out.append(-1 if float(((2 * d[0] ** 2 + 4 * d[1] ** 2 + 3 * d[2] ** 2) / 9.0) ** 0.5) <= tol else v)
    return out


def fill_pinholes(px, n, max_cells=3):
    """배경을 지운 뒤 안쪽에 남은 바늘구망 같은 빈 칸을 옆 색으로 메운다."""
    px = list(px)
    for cells in empty_components(px, n):
        if len(cells) > max_cells or touches_border(cells, n):
            continue
        vote = {}
        for c in cells:
            x, y = c % n, c // n
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < n and 0 <= ny < n:
                    v = px[ny * n + nx]
                    if v >= 0:
                        vote[v] = vote.get(v, 0) + 1
        if vote:
            fill = max(vote.items(), key=lambda kv: kv[1])[0]
            for c in cells:
                px[c] = fill
    return px


def clean_gray_edge(px, n, cols):
    """실루엣 가이에 섮인 중간 회색(안티엘리어싱 때)을 옆 색으로 덮는다.

    검은 윤곽과 크림 배경 사이에 생기는 회색 띠가 도안에 엉뚝한 숫자로 남는 것을 막는다.
    """
    import colorsys
    px = list(px)
    for i, v in enumerate(px):
        if v < 0:
            continue
        r, g, b = cols[v]
        h, s, val = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
        if s > 0.12 or val < 0.32 or val > 0.86:
            continue
        x, y = i % n, i // n
        nb, touches_empty = {}, False
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if not (dx or dy):
                    continue
                nx, ny = x + dx, y + dy
                if not (0 <= nx < n and 0 <= ny < n):
                    continue
                q = px[ny * n + nx]
                if q < 0:
                    touches_empty = True
                elif q != v:
                    nb[q] = nb.get(q, 0) + 1
        if touches_empty and nb:
            px[i] = max(nb.items(), key=lambda kv: kv[1])[0]
    return px


def build_small(spec):
    """격자에 딱 맞춰 줄여 둔 그림(PRECROP)에서 도안을 만든다.

    사진 축소용 필터(흐림·양방향 필터·잡티 녹이기)는 작은 그림을 뭉개므로 쓰지 않고,
    배경 지우기 · 실루엣 자르기 · 색 정리만 한다. 픽셀 하나가 칸 하나다.
    """
    pid, name, emoji, theme, diff, n, ncolors, want_mask = spec[:8]
    max_frac = spec[8] if len(spec) > 8 else MASK_MAX_FRAC
    src = os.path.join(SRC, pid + '.jpg')
    if not os.path.exists(src):
        src = os.path.join(SRC, pid + '.png')
    im = Image.open(src).convert('RGB')
    im = tint_background(im)
    # 근접 이웃으로 줄여 원화의 색을 그대로 한 칸 한 칸에 담는다 (회색 번짐 없음)
    pre, _bgc, meta = crop_to_subject(im, n, resample=Image.NEAREST, with_meta=True)
    if pre is None:
        pre = im.resize((n, n), Image.LANCZOS)
        meta = None

    # 원화가 이미 팔레트 그림이라 색을 새로 뽑지 않고 그대로 센다.
    # (MEDIANCUT 은 큰 단색 면을 여러 비슷한 색으로 쪼개고, 작은 금색 별은 삼켜 버린다)
    arr = np.asarray(pre).astype(np.int16)
    flat = arr.reshape(-1, 3)
    uniq, inv, ucnt = np.unique(flat, axis=0, return_inverse=True, return_counts=True)
    cols = [tuple(int(v) for v in c) for c in uniq]
    ucnt = [int(c) for c in ucnt]
    # 색 뭉치: 눈에 거의 같은 색(크림 배경의 미세한 얼룩)은 하나로 모으되,
    # 금색 별·빨간 볼처럼 눈에 띄게 다른 색은 몇 칸뿐이어도 그대로 남긴다.
    order = sorted(range(len(cols)), key=lambda i: (-ucnt[i], i))
    reps, remap = [], {}
    for i in order:
        hit = None
        for r in reps:
            if color_gap(cols[i], cols[r]) < CLUSTER_TOL:
                hit = r
                break
        if hit is None:
            reps.append(i)
            remap[i] = i
        else:
            remap[i] = hit
    px = [remap[int(v)] for v in inv]

    def rgb_of(i):
        return cols[i]

    # 고립된 한 칸 튀는 색 정리
    out = list(px)
    for y in range(n):
        for x in range(n):
            i = y * n + x
            nb = [px[(y + dy) * n + (x + dx)]
                  for dy in (-1, 0, 1) for dx in (-1, 0, 1)
                  if 0 <= x + dx < n and 0 <= y + dy < n and (dx or dy)]
            if nb.count(px[i]) <= 1 and len(set(nb)) <= 3:
                out[i] = max(set(nb), key=nb.count)
    px = out

    mask_note = '그림 모양 유지'
    if want_mask:
        # 배경만 라벤더로 갈아 끼워 두었으니 색으로 정확히 지운다.
        # 크림 쿠프·흰 눈처럼 배경과 색이 비슷한 부분도 함께 사라지지 않는다.
        px = drop_tint(px, rgb_of)
        px = fill_pinholes(px, n)
        mask_note = '배경 지움'
    px = merge_specks(px, n, rgb_of, 2, 60.0)
    px = prune_fragments(px, n, 0.12, 12)
    px = clean_gray_edge(px, n, cols)
    px = merge_specks(px, n, rgb_of, 3, 85.0)
    bbox = content_bbox(px, n, n)
    px, w, h = crop_to_content(px, n, n)

    # 카드 미리보기도 라이브러리와 같은 7× 고해상도 스케치로 — 원화에서 도안과 같은
    # 사각형만큼 다시 잘라 와 그림 결이 살아 있게 한다.
    thumb_path = None
    if meta:
        bx0, by0, bx1, by1 = bbox
        m, s = meta, meta['s']
        region = (m['x0'] + (bx0 - m['px']) / s,
                  m['y0'] + (by0 - m['py']) / s,
                  m['x0'] + (bx1 + 1 - m['px']) / s,
                  m['y0'] + (by1 + 1 - m['py']) / s)
        thumb_path = write_thumb(pid, n, bbox, px, w, h, region=region)

    counts = {}
    for v in px:
        if v < 0:
            continue
        counts[v] = counts.get(v, 0) + 1
    if not counts:
        raise SystemExit(pid + ': 그림이 모두 지워졌다')

    keep = [v for v, c in counts.items() if c >= 5]
    if len(keep) < 20:
        keep = [v for v, _ in sorted(counts.items(), key=lambda kv: -kv[1])[:20]]
    for v in [v for v in counts if v not in keep]:
        best = min(keep, key=lambda k: color_dist(rgb_of(v), rgb_of(k)))
        for j, cur in enumerate(px):
            if cur == v:
                px[j] = best

    counts = {}
    for v in px:
        if v < 0:
            continue
        counts[v] = counts.get(v, 0) + 1
    order = sorted(counts.keys(), key=lambda i: (-counts[i], i))
    num = {c: k + 1 for k, c in enumerate(order)}
    colors = []
    for i in order:
        r, g, b = rgb_of(i)
        colors.append({'hex': '#%02x%02x%02x' % (r, g, b), 'name': hue_name(r, g, b),
                       'count': counts[i]})
    grid = ''.join('0' if v < 0 else CHARS[num[v]] for v in px)
    total = sum(counts.values())
    sig = hashlib.sha1((grid + '|' + ','.join(c['hex'] for c in colors)).encode('utf-8')).hexdigest()[:10]
    print('   ', mask_note, '—', len(colors), '색')
    out = {'id': pid, 'name': name, 'emoji': emoji, 'theme': theme,
           'difficulty': diff, 'w': w, 'h': h, 'total': total,
           'colors': colors, 'grid': grid, 'sig': sig}
    if thumb_path:
        out['thumb'] = thumb_path
    if pid in DAILY_DAY:
        out['tab'] = 'daily'
        out['day'] = DAILY_DAY[pid]
    return out


def _lstar(im):
    """CIE L* (0~100) — 사람이 느끼는 밝기. 빨강·초록처럼 RGB 값은 달라도
    밝기가 비슷한 색이 한 덩어리로 뭉개지 않게 한다."""
    a = np.asarray(im.convert('RGB')).astype(np.float32) / 255.0
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    y = 0.2126 * lin[:, :, 0] + 0.7152 * lin[:, :, 1] + 0.0722 * lin[:, :, 2]
    return np.where(y > 0.008856, 116.0 * np.power(y, 1.0 / 3.0) - 16.0, 903.3 * y)


def write_thumb(pid, n, bbox, px, w, h, k=THUMB_K, region=None):
    """카드 미리보기용 고해상도 흑백 스케치를 art/thumb/<id>.png 로 저장한다.

    40×40 격자를 그대로 확대하면 그림이 뭉개지므로, 같은 원화를 k배 해상도로
    한 번 더 줄여 '칸보다 섬세한' 밝기 그림을 얻는다. 도안 격자와 같은 좌표·같은
    실루엣을 쓰고, 흑백 대비를 크게 벌리고 윤곽을 진하게 해서
    한눈에 무슨 그림인지 알아볼 수 있게 한다.

    region 이 있으면 (원화에서 미리 잘라 n×n 으로 줄인 일일 도안처럼) 그 원화
    사각형(x0,y0,x1,y1)을 k× 해상도로 다시 잘라 스케치를 만든다. 그래야 라이브러리
    도안과 꼭 같은 7× 선명도가 나온다.
    """
    src = os.path.join(SRC, pid + '.jpg')
    if not os.path.exists(src):
        src = os.path.join(SRC, pid + '.png')
    im = Image.open(src).convert('RGB')
    if region is not None:
        box = tuple(int(round(v)) for v in region)
        box = (max(0, box[0]), max(0, box[1]), min(im.size[0], box[2]), min(im.size[1], box[3]))
        im = im.crop(box).resize((w * k, h * k), Image.LANCZOS)
        im = im.filter(ImageFilter.GaussianBlur(1.2 * k / 6.0))
        im = ImageEnhance.Color(im).enhance(1.02)
        im = ImageEnhance.Contrast(im).enhance(1.06)
        im = im.filter(ImageFilter.UnsharpMask(radius=2 * k / 6.0, percent=130, threshold=2))
        L = _lstar(im)
        gy, gx = np.gradient(np.asarray(im.convert('L'), dtype=np.float32))
    else:
        big = n * k
        im = im.resize((big, big), Image.LANCZOS)
        im = im.filter(ImageFilter.GaussianBlur(1.2 * k / 6.0))
        im = ImageEnhance.Color(im).enhance(1.02)
        im = ImageEnhance.Contrast(im).enhance(1.06)
        im = im.filter(ImageFilter.UnsharpMask(radius=2 * k / 6.0, percent=130, threshold=2))

        x0, y0, _x1, _y1 = bbox
        L = _lstar(im)[y0 * k:(y0 + h) * k, x0 * k:(x0 + w) * k]

        # 윤곽을 살작 진하게 — 칸 경계가 아니라 원화의 선을 따라가므로 그림이 또렷해진다
        gy, gx = np.gradient(np.asarray(im.convert('L'), dtype=np.float32))
        gx = gx[y0 * k:(y0 + h) * k, x0 * k:(x0 + w) * k]
        gy = gy[y0 * k:(y0 + h) * k, x0 * k:(x0 + w) * k]

    # 사람이 보는 밝기 범위로 늘려 흰 바탕·진한 윤곽의 선명한 스케치를 만든다
    p2, p98 = np.percentile(L, 2.0), np.percentile(L, 98.0)
    span = max(7.0, float(p98 - p2))
    t = np.clip((L - p2) / span, 0.0, 1.0) ** 0.78
    g = 70.0 + 182.0 * t
    # 국소 대비(언샤프) — 은은하게만. 과하면 비닐처럼 번들거린다
    soft = np.asarray(Image.fromarray(np.clip(g, 0, 255).astype(np.uint8), 'L')
                      .filter(ImageFilter.GaussianBlur(1.6)), dtype=np.float32)
    g = g + 0.16 * (g - soft)

    edge = np.clip((np.hypot(gx, gy) - 8.0) / 30.0, 0.0, 1.0) ** 1.2
    g = g * (1.0 - 0.45 * edge)

    img = Image.fromarray(np.clip(g, 0, 255).astype(np.uint8), 'L')

    # 도안이 비어 있는 칸은 흰 바탕 — 격자 실루엣과 카드 그림자가 정확히 맞는다
    if any(v < 0 for v in px):
        mask = Image.new('L', (w, h), 0)
        md = ImageDraw.Draw(mask)
        for i, v in enumerate(px):
            if v < 0:
                md.rectangle([i % w, i // w, i % w, i // w], fill=255)
        mask = mask.resize((w * k, h * k), Image.NEAREST)
        mask = mask.filter(ImageFilter.GaussianBlur(k * 0.45))
        white = Image.new('L', (w * k, h * k), 255)
        img = Image.composite(white, img, mask)

    os.makedirs(THUMB, exist_ok=True)
    path = os.path.join(THUMB, pid + '.png')
    # 회색 단계를 16단계로 정리 — 그림은 그대로, 파일은 가볍게
    img.quantize(colors=16, method=Image.MEDIANCUT, dither=Image.Dither.NONE).save(path, optimize=True)
    return 'art/thumb/' + pid + '.png'


def build(spec):
    pid, name, emoji, theme, diff, n, ncolors, want_mask = spec[:8]
    max_frac = spec[8] if len(spec) > 8 else MASK_MAX_FRAC
    src = os.path.join(SRC, pid + '.jpg')
    if not os.path.exists(src):
        src = os.path.join(SRC, pid + '.png')
    im = Image.open(src).convert('RGB')
    if pid in PRECROP:
        pre, _bgc = crop_to_subject(im, n)
        if pre is not None:
            im = pre
    im = im.filter(ImageFilter.GaussianBlur(1.2))          # 천 결 노이즈 제거
    if pid not in PRECROP:
        im = im.resize((n, n), Image.LANCZOS)
    im = ImageEnhance.Color(im).enhance(1.02)              # 색 살리기
    im = ImageEnhance.Contrast(im).enhance(1.06)
    im = im.filter(ImageFilter.UnsharpMask(radius=2, percent=130, threshold=2))  # 윤곽 살리기

    q = im.quantize(colors=ncolors, method=Image.MEDIANCUT, dither=Image.Dither.NONE)
    pal = q.getpalette()
    px = list(q.getdata())

    def rgb_of(i):
        return tuple(pal[i * 3:i * 3 + 3])

    # 고립된 한 칸 튀는 색 정리 (이웃 8칸과 다르면 이웃 색으로)
    for _ in range(2):
        out = list(px)
        for y in range(n):
            for x in range(n):
                i = y * n + x
                nb = [px[(y + dy) * n + (x + dx)]
                      for dy in (-1, 0, 1) for dx in (-1, 0, 1)
                      if 0 <= x + dx < n and 0 <= y + dy < n and (dx or dy)]
                if nb.count(px[i]) <= 2 and len(set(nb)) <= 3:
                    out[i] = max(set(nb), key=nb.count)
        px = out

    # 팔레트 공간 양방향 필터 — 평평한 면은 매끄럽게, 윤곽은 그대로
    used = sorted(set(px))
    cols = [rgb_of(v) for v in px]
    sig = 46.0
    for _ in range(3):
        sm = list(cols)
        for y in range(n):
            for x in range(n):
                i = y * n + x
                sr = sg = sb = ws = 0.0
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        xx, yy = x + dx, y + dy
                        if not (0 <= xx < n and 0 <= yy < n):
                            continue
                        c = cols[yy * n + xx]
                        d2 = (c[0] - cols[i][0]) ** 2 + (c[1] - cols[i][1]) ** 2 + (c[2] - cols[i][2]) ** 2
                        w = 2.718281828 ** (-d2 / (2 * sig * sig))
                        if dx and dy:
                            w *= 0.7
                        elif dx or dy:
                            w *= 0.85
                        sr += c[0] * w; sg += c[1] * w; sb += c[2] * w; ws += w
                sm[i] = (sr / ws, sg / ws, sb / ws)
        out = []
        for c in sm:
            best, bd = used[0], 1e12
            for v in used:
                p = rgb_of(v)
                d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2
                if d < bd:
                    bd, best = d, v
            out.append(best)
        px = out

    counts = {}
    for v in px:
        counts[v] = counts.get(v, 0) + 1

    # 너무 적게 쓰인 색은 가장 가까운 색으로 합친다 (시각적 잡음 제거)
    keep = [i for i, c in counts.items() if c >= 10]
    if len(keep) < 6:
        keep = [i for i, _ in sorted(counts.items(), key=lambda kv: -kv[1])[:ncolors]]
    drop = [i for i in counts if i not in keep]
    for i in drop:
        r, g, b = rgb_of(i)
        best, bd = keep[0], 1e9
        for k in keep:
            kr, kg, kb = rgb_of(k)
            d = (r - kr) ** 2 + (g - kg) ** 2 + (b - kb) ** 2
            if d < bd:
                bd, best = d, k
        for j, v in enumerate(px):
            if v == i:
                px[j] = best

    counts = {}
    for v in px:
        counts[v] = counts.get(v, 0) + 1

    # 흩어진 1~2칸 잡티를 옆 색에 녹이고, 한 칸 틈으로 떨어진 같은 색을 이어 준다
    px = merge_close_colors(px, n, rgb_of, PALETTE_TOL, min_colors=MIN_COLORS)
    px = merge_speckles(px, n, rgb_of)
    px = bridge_gaps(px, n, rgb_of)

    # 병합 뒤에 거의 사라진 색은 가장 가까운 색으로 넘긴다 (단, 20색 이상 유지)
    counts = {}
    for v in px:
        counts[v] = counts.get(v, 0) + 1
    big = [i for i, c in counts.items() if c >= 6]
    if len(big) < 20:
        big = [i for i, _ in sorted(counts.items(), key=lambda kv: -kv[1])[:20]]
    drop = [i for i in counts if i not in big]
    for i in drop:
        best = min(big, key=lambda k: color_dist(rgb_of(i), rgb_of(k)))
        for j, v in enumerate(px):
            if v == i:
                px[j] = best

    # 배경을 빈 칸으로 — 그림 모양 도안
    mask_note = ''
    if want_mask:
        px, frac, mask_note = mask_background(px, n, rgb_of, max_frac)
    else:
        mask_note = '풍경 도안 — 네모 유지'

    # 그림에 꼭 맞게 바깥 빈 줄을 잘라 낸다
    bbox = content_bbox(px, n, n)
    px, w, h = crop_to_content(px, n, n)
    thumb_path = write_thumb(pid, n, bbox, px, w, h)
    n = None  # 이제 w*h 격자를 쓴다

    counts = {}
    for v in px:
        if v < 0:
            continue
        counts[v] = counts.get(v, 0) + 1

    # 많이 쓰인 색부터 1번 — 처음 누르는 숫자부터 크게 이어져 물결이 시원하게 번진다
    order = sorted(counts.keys(), key=lambda i: (-counts[i], i))
    num = {c: k + 1 for k, c in enumerate(order)}
    colors = []
    for i in order:
        r, g, b = rgb_of(i)
        colors.append({'hex': '#%02x%02x%02x' % (r, g, b), 'name': hue_name(r, g, b),
                       'count': counts[i]})
    grid = ''.join('0' if v < 0 else CHARS[num[v]] for v in px)
    total = sum(counts.values())
    sig = hashlib.sha1((grid + '|' + ','.join(c['hex'] for c in colors)).encode('utf-8')).hexdigest()[:10]
    print('   ', mask_note)
    out = {'id': pid, 'name': name, 'emoji': emoji, 'theme': theme,
           'difficulty': diff, 'w': w, 'h': h, 'total': total,
           'colors': colors, 'grid': grid, 'sig': sig, 'thumb': thumb_path}
    if pid in DAILY_DAY:
        out['tab'] = 'daily'
        out['day'] = DAILY_DAY[pid]
    return out


def render_pattern(p, path, scale=10):
    """도안을 그대로 픽셀로 그려 검토용 PNG 로 저장"""
    w, h = p['w'], p['h']
    img = Image.new('RGB', (w * scale, h * scale), (255, 255, 255))
    d = ImageDraw.Draw(img)
    for i, ch in enumerate(p['grid']):
        n = int(ch, 36)
        if not n:
            continue
        col = tuple(int(p['colors'][n - 1]['hex'][k:k + 2], 16) for k in (1, 3, 5))
        x, y = (i % w) * scale, (i // w) * scale
        d.rectangle([x, y, x + scale - 1, y + scale - 1], fill=col)
    img.save(path)
    return img


def sheet(pats, path, cell=300):
    cols = 3
    rows = (len(pats) + cols - 1) // cols
    out = Image.new('RGB', (cell * cols, cell * rows), (255, 255, 255))
    for k, p in enumerate(pats):
        im = render_pattern(p, os.path.join(PREVIEW, '_' + p['id'] + '.png'), scale=8)
        im = im.resize((cell, cell), Image.LANCZOS)
        out.paste(im, ((k % cols) * cell, (k // cols) * cell))
    out.save(path)


def main():
    pats = [build_small(s) if s[0] in PRECROP else build(s) for s in SPECS]
    body = json.dumps(pats, ensure_ascii=False, separators=(',', ':'))
    js = ("/* 숫자 십자수 — 도안 데이터 (자동 생성 file: games/cross-stitch/art/make_patterns.py)\n"
          "   grid: 패턴 가로*세로, 한 글자 = 한 칸. '0' = 도안 바깥 빈 칸(천도 숫자도 없음),\n"
          "   '1'..'9','a'..'z' = colors 배열의 index+1 */\n"
          "const PATTERNS = " + body + ";\n")
    with open(os.path.join(GAME, 'patterns.js'), 'w', encoding='utf-8') as f:
        f.write(js)
    os.makedirs(PREVIEW, exist_ok=True)
    sheet(pats, os.path.join(PREVIEW, 'sheet.png'))
    for p in pats:
        render_pattern(p, os.path.join(PREVIEW, p['id'] + '.png'), scale=12)
        print(p['id'], p['w'], 'x', p['h'], len(p['colors']), 'colors', p['total'], 'stitches')
    sheet(pats, os.path.join(PREVIEW, 'sheet-all.png'))


if __name__ == '__main__':
    main()
