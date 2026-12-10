#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Cross-stitch patterns, authored with painter.Canvas."""
import math
from painter import Canvas

PATTERNS = []


def add(**kw):
    PATTERNS.append(kw)


# =====================================================================  CAT
def cat():
    c = Canvas(16, 16)
    # ears (left + mirrored)
    for m in (0, 1):
        f = (lambda x: 15 - x) if m else (lambda x: x)
        c.tri((f(0.4), 6.8), (f(2.5), -0.2), (f(5.7), 4.8), 'f')
    # head
    c.ellipse(7.5, 9.4, 6.9, 5.9, 'f')
    # ear inner pink
    for m in (0, 1):
        f = (lambda x: 15 - x) if m else (lambda x: x)
        c.tri((f(2.1), 5.0), (f(2.9), 2.2), (f(4.1), 4.8), 'p')
    c.outline('o', src={'f', 'p'})
    # muzzle
    c.ellipse(7.5, 12.8, 3.6, 2.1, 'w')
    # eyes
    for ex in (3, 11):
        c.rect(ex, 6, ex + 1, 7, 'E')
        c.set(ex + 1, 6, 'W')
    # nose + mouth
    c.set(7, 10, 'p'); c.set(8, 10, 'p')
    c.set(7, 11, 'o'); c.set(8, 11, 'o')
    c.set(6, 12, 'o'); c.set(9, 12, 'o')
    # fur shading along the jaw
    for x in range(4, 12):
        if c.get(x, 14) == 'o':
            c.set(x, 13, 's')
    c.set(3, 13, 's'); c.set(12, 13, 's')
    return dict(id='cat', name='귀여운 고양이', emoji='🐱', difficulty='쉬움',
                grid=c.rows(), colors={
                    'o': ('#4a3226', '진한 갈색'),
                    'f': ('#f4b06a', '살구색'),
                    's': ('#dd8f4e', '주황 갈색'),
                    'w': ('#fff6e6', '아이보리'),
                    'W': ('#ffffff', '흰색'),
                    'E': ('#3a2a20', '검은 눈'),
                    'p': ('#e88f8f', '분홍'),
                })


# =================================================================== TULIP
TULIP_ROWS = [
    '.......oo.......',
    '......ohho......',
    '......ohho......',
    '...oo.ohho.oo...',
    '..ohhoohhoohho..',
    '..ohhohhhhohho..',
    '.ohhhhhhhhhhhho.',
    '.ohhhhhhhhhhhho.',
    '..ohhhhhhhhhho..',
    '...oooooooooo...',
    '......oggo......',
    '......oggo......',
    '......oggo......',
    '......oggo......',
    '......oggo......',
    '.....ooggoo.....',
]

def tulip():
    c = Canvas.from_rows(TULIP_ROWS)
    # shading on the bloom
    c.vline(12, 5, 8, 'd')
    c.vline(13, 5, 6, 'd')
    c.vline(6, 6, 8, 'd')
    # highlights
    c.set(3, 4, 'p'); c.set(3, 5, 'p'); c.set(4, 5, 'p')
    c.set(7, 2, 'p'); c.set(8, 2, 'p')
    c.vline(2, 6, 7, 'p')
    c.set(11, 5, 'p')
    return dict(id='tulip', name='봄의 튤립', emoji='🌷', difficulty='쉬움',
                grid=c.rows(), colors={
                    'o': ('#8c2438', '진한 자주'),
                    'h': ('#e8566d', '튤립 빨강'),
                    'd': ('#b8354c', '진홍'),
                    'p': ('#f7b3bf', '분홍'),
                    'g': ('#4e8c53', '잎 초록'),
                    'G': ('#74b06f', '연둣빛'),
                    'D': ('#2f6b3a', '잎 진초록'),
                })
    return dict(id='tulip', name='봄의 튤립', emoji='🌷', difficulty='쉬움',
                grid=c.rows(), colors={
                    'o': ('#8c2438', '진한 자주'),
                    'h': ('#e8566d', '튤립 빨강'),
                    'd': ('#b8354c', '진홍'),
                    'p': ('#f7b3bf', '분홍'),
                    'g': ('#4e8c53', '잎 초록'),
                    'G': ('#74b06f', '연둣빛'),
                })


# ============================================================== STRAWBERRY
def strawberry():
    w = h = 20
    c = Canvas(w, h)
    c.ellipse(9.5, 10.6, 7.2, 6.4, 'r')
    c.tri((2.2, 12.0), (16.8, 12.0), (9.5, 19.0), 'r')
    c.outline('o', src={'r'})
    # shading right + highlight left
    c.ellipse(11.0, 10.8, 5.0, 4.8, 'd')
    c.ellipse(9.0, 10.2, 5.9, 5.0, 'r')
    c.ellipse(6.6, 9.2, 1.8, 2.3, 'l')
    # leaves
    c.ellipse(9.5, 5.2, 5.8, 2.2, 'g')
    c.tri((2.8, 6.4), (9.5, 1.8), (9.5, 6.4), 'g')
    c.tri((16.2, 6.4), (9.5, 1.8), (9.5, 6.4), 'g')
    c.tri((6.2, 6.4), (9.5, 2.2), (12.8, 6.4), 'G')
    c.outline('o', src={'g', 'G'})
    c.vline(9, 1, 3, 'o')
    c.set(10, 1, 'o')
    # seeds
    for (x, y) in [(6, 9), (9, 9), (12, 9), (4, 11), (7, 11), (10, 11), (13, 11),
                   (5, 13), (8, 13), (11, 13), (14, 13), (7, 15), (10, 15), (12, 15),
                   (9, 17)]:
        c.set(x, y, 's')
        c.set(x + 1, y, 's')
    return dict(id='strawberry', name='딸기', emoji='🍓', difficulty='쉬움',
                grid=c.rows(), colors={
                    'o': ('#7a1725', '진한 빨강'),
                    'r': ('#e03a4a', '딸기 빨강'),
                    'd': ('#b02637', '붉은 그늘'),
                    'l': ('#f68a92', '분홍 하이라이트'),
                    'g': ('#3f7c46', '잎 초록'),
                    'G': ('#74b46a', '연둣빛'),
                    's': ('#ffe6a8', '씨 노랑'),
                })


# ================================================================ BUTTERFLY
def butterfly():
    w = h = 24
    c = Canvas(w, h)
    cx = 11.5
    # antennae
    c.line(cx - 1, 7, 7, 2, 'o')
    c.line(7, 2, 6, 1, 'o')
    # upper wings
    c.ellipse(6.6, 8.8, 5.4, 5.0, 'v')
    c.tri((7, 13), (11, 11), (11, 6), 'v')
    # lower wings
    c.ellipse(7.2, 15.2, 4.2, 3.8, 'v')
    c.outline('o', src={'v'})
    c.sym()
    # wing inner tone
    c.ellipse(6.2, 7.8, 3.4, 3.0, 'V')
    c.ellipse(6.9, 15.6, 2.2, 2.0, 'V')
    c.sym()
    # wing veins
    c.line(11, 9, 4, 5, 'o')
    c.line(11, 11, 3, 11, 'o')
    c.line(11, 13, 4, 16, 'o')
    c.line(11, 12, 7, 18, 'o')
    c.sym()
    # wing spots
    for (sx, sy, col) in [(5, 6, 'c'), (8, 9, 'm'), (5, 15, 'c'), (3, 12, 'c')]:
        c.set(sx, sy, col); c.set(sx + 1, sy, col)
        c.set(w - 1 - sx, sy, col); c.set(w - 2 - sx, sy, col)
    # body
    c.ellipse(cx, 12.0, 1.9, 6.0, 'b')
    c.rect(11, 8, 12, 17, 'b')
    c.ellipse(cx, 6.4, 2.5, 2.4, 'o')
    c.ellipse(cx, 6.4, 1.9, 1.8, 'b')
    c.outline('o', src={'b'})
    c.set(11, 10, 'B'); c.set(12, 10, 'B')
    c.set(11, 12, 'B'); c.set(12, 12, 'B')
    c.set(11, 14, 'B'); c.set(12, 14, 'B')
    c.set(11, 16, 'B'); c.set(12, 16, 'B')
    # garden sprigs in the corners
    for (bx, flip) in ((2, 1), (21, -1)):
        c.set(bx, 22, 'g'); c.set(bx + flip * 1, 21, 'g')
        c.set(bx - flip * 1, 21, 'G'); c.set(bx, 20, 'm')
    return dict(id='butterfly', name='나비와 정원', emoji='🦋', difficulty='보통',
                grid=c.rows(), colors={
                    'o': ('#33224a', '먹보라'),
                    'v': ('#7d5bc6', '보라'),
                    'V': ('#a98ae8', '연보라'),
                    'b': ('#3d2b57', '몸통'),
                    'B': ('#6a5490', '몸통 무늬'),
                    'c': ('#ffe6a6', '크림'),
                    'm': ('#ec6f9e', '분홍'),
                    'g': ('#3f7c46', '잎 초록'),
                    'G': ('#74b46a', '연둣빛'),
                })


# =============================================================== SUNFLOWER
def sunflower():
    w = h = 24
    c = Canvas(w, h)
    cx, cy = 11.5, 10.0
    # stem
    c.rect(11, 14, 12, 23, 'g')
    c.outline('o', src={'g'})
    # leaves
    c.ellipse(4.5, 19.6, 2.6, 1.1, 'G')
    c.ellipse(18.4, 21.0, 2.4, 1.0, 'g')
    c.outline('o', src={'G', 'g'})
    c.line(6, 19, 3, 20, 'D')
    c.line(20, 21, 17, 21, 'D')
    # twelve petals drawn as radial strokes with rounded tips
    n = 12
    for i in range(n):
        a = -math.pi / 2 + i * 2 * math.pi / n
        ix, iy = cx + 4.6 * math.cos(a), cy + 4.2 * math.sin(a)
        ox, oy = cx + 8.2 * math.cos(a), cy + 7.4 * math.sin(a)
        col = 'y' if i % 2 == 0 else 'd'
        c.line(ix, iy, ox, oy, col, thick=3)
        c.ellipse(ox, oy, 1.5, 1.3, col)
    c.outline('o', src={'y', 'd'})
    # light on the petal tips
    for i in range(n):
        a = -math.pi / 2 + i * 2 * math.pi / n
        px, py = cx + 8.2 * math.cos(a), cy + 7.4 * math.sin(a)
        if c.get(round(px), round(py)) in ('y', 'd'):
            c.set(round(px), round(py), 'Y' if i % 2 == 0 else 'l')
    # centre disc
    c.ellipse(cx, cy, 5.2, 5.0, 'o')
    c.ellipse(cx, cy, 4.6, 4.4, 'b')
    for y in range(h):
        for x in range(w):
            if math.hypot(x - cx, y - cy) <= 4.1:
                m = (x * 3 + y * 5) % 7
                c.set(x, y, 'k' if m == 0 else ('n' if m in (1, 4) else 'b'))
    return dict(id='sunflower', name='해바라기', emoji='🌻', difficulty='보통',
                grid=c.rows(), colors={
                    'o': ('#7d4f12', '꽃잎 테두리'),
                    'y': ('#f7bf2e', '노랑'),
                    'Y': ('#ffdb63', '밝은 노랑'),
                    'd': ('#d99a16', '노랑 그늘'),
                    'l': ('#efc14a', '그늘 밝음'),
                    'b': ('#7a4a1e', '씨앗 갈색'),
                    'n': ('#95602a', '씨앗 밝음'),
                    'k': ('#542f10', '씨앗 어두움'),
                    'g': ('#3f7c46', '줄기 초록'),
                    'G': ('#74b46a', '잎 연둣빛'),
                    'D': ('#2f6b3a', '잎 진초록'),
                })


# ================================================================== BRUNCH
def brunch():
    c = Canvas(24, 24)
    # ---- saucer
    c.ellipse(6.0, 18.2, 5.6, 1.6, 'p')
    c.ellipse(6.0, 17.9, 4.7, 1.1, 'P')
    c.ellipse(6.0, 18.1, 3.8, 0.8, 'p')
    # ---- cup body
    for y in range(9, 16):
        t = (y - 9) / 7.0
        hw = 4.4 - 1.1 * t
        c.hline(6.0 - hw, 6.0 + hw, y, 'p')
    # rim + coffee + latte cream
    c.ellipse(6.0, 9.0, 4.7, 1.4, 'p')
    c.ellipse(6.0, 9.0, 3.9, 0.9, 'b')
    c.ellipse(5.6, 8.8, 1.8, 0.4, 'c')
    c.set(5, 9, 'c'); c.set(6, 9, 'c')
    # handle
    c.ellipse(11.4, 11.4, 2.0, 1.9, 'p')
    c.ellipse(11.4, 11.4, 1.0, 0.9, '.')
    # cup shading
    for y in range(10, 16):
        c.set(8, y, 'P')
    # ---- toast with butter
    c.rect(12, 8, 22, 18, 'K')
    c.rect(13, 9, 21, 17, 'l')
    for (cx, cy) in [(12, 8), (22, 8), (12, 18), (22, 18)]:
        c.set(cx, cy, '.')
    c.set(12, 9, '.'); c.set(22, 9, '.'); c.set(12, 17, '.'); c.set(22, 17, '.')
    # butter pat
    c.rect(15, 12, 19, 15, 'y')
    c.hline(15, 19, 12, 'Y')
    c.outline('o', src={'p', 'P', 'b', 'c', 'K', 'l', 'y', 'Y'})
    # ---- steam
    for (sx, sy) in [(2, 4), (3, 3), (2, 2), (7, 4), (8, 3), (7, 2)]:
        c.set(sx, sy, 's')
    return dict(id='brunch', name='브런치 타임', emoji='🥐', difficulty='보통',
                grid=c.rows(), colors={
                    'o': ('#5a4433', '갈색 테두리'),
                    'p': ('#f7f1e4', '도자기'),
                    'P': ('#e0d4c0', '도자기 그늘'),
                    'b': ('#6b3b1e', '커피'),
                    'c': ('#e8cba6', '라떼 크림'),
                    's': ('#d9d0c2', '김'),
                    'K': ('#c98a3f', '빵 껍질'),
                    'l': ('#f7e2b0', '빵 속'),
                    'y': ('#f5cf3f', '버터'),
                    'Y': ('#ffe98a', '버터 밝음'),
                })


# =============================================================== NIGHT SKY
def nightsky():
    w = h = 32
    c = Canvas(w, h)
    # ---- solid sky bands, darkest at the top
    bands = [(0, '1'), (4, '2'), (9, '3'), (13, '4'), (17, '5'), (20, '6')]
    for y in range(24):
        col = bands[0][1]
        for (by, bc) in bands:
            if y >= by:
                col = bc
        for x in range(w):
            c.set(x, y, col)
    # ---- stars
    stars = [(3, 2, 'W'), (7, 5, 'C'), (11, 2, 'w'), (16, 1, 'W'), (20, 4, 'd'),
             (28, 2, 'W'), (30, 5, 'C'), (5, 8, 'd'), (9, 8, 'w'), (14, 6, 'W'),
             (17, 10, 'C'), (26, 11, 'w'), (30, 9, 'W'), (2, 11, 'C'), (12, 12, 'd'),
             (18, 14, 'w'), (5, 13, 'd'), (16, 17, 'w'), (29, 14, 'C'),
             (3, 16, 'w'), (21, 16, 'd'), (31, 12, 'W'), (1, 6, 'w'), (10, 15, 'C'),
             (8, 11, 'W'), (24, 2, 'd')]
    for (x, y, col) in stars:
        c.set(x, y, col)
    for (x, y) in [(8, 3), (27, 6), (18, 8)]:
        for (dx, dy) in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
            c.set(x + dx, y + dy, 'W')
        for (dx, dy) in ((2, 0), (-2, 0), (0, 2), (0, -2)):
            c.set(x + dx, y + dy, 'C')
    # ---- thin crescent moon
    mx, my = 24.0, 7.0
    for y in range(h):
        for x in range(w):
            d1 = math.hypot(x - mx, y - my)
            d2 = math.hypot(x - (mx + 1.9), y - (my - 1.1))
            if d1 <= 4.3 and d2 >= 4.2:
                c.set(x, y, 'm')
            elif d1 <= 4.3 and 3.7 <= d2 < 4.2:
                c.set(x, y, 'M')
    # ---- far range
    peaks = [(6, 14), (13, 17), (21, 14), (28, 16)]
    for x in range(w):
        top = min(round(py + abs(x - px) * 0.75) for (px, py) in peaks)
        top = min(top, 23)
        for y in range(top, 24):
            c.set(x, y, 'f')
    for (px, py) in peaks:
        for dx in (-1, 0, 1):
            x = px + dx
            if not (0 <= x < w):
                continue
            top = min(round(py2 + abs(x - px2) * 0.75) for (px2, py2) in peaks)
            if top > py + 2:
                continue
            for y in range(top, min(top + 2 + (1 if dx == 0 else 0), 24)):
                c.set(x, y, 'S')
    # ---- near range
    npeaks = [(2, 20), (10, 18), (17, 20), (25, 17), (31, 20)]
    for x in range(w):
        top = min(round(py + abs(x - px) * 0.9) for (px, py) in npeaks)
        for y in range(top, 26):
            c.set(x, y, 'n')
    # ---- lake
    for y in range(24, h):
        for x in range(w):
            c.set(x, y, 'a')
    for (ry, xs) in [(26, 1), (28, 6), (30, 2)]:
        for x in range(xs, w, 9):
            for i in range(4):
                c.set(x + i, ry, 'b')
    for (rx, ry, ln) in [(2, 27, 4), (9, 29, 5), (15, 26, 3), (5, 31, 4), (27, 27, 3)]:
        for i in range(ln):
            c.set(rx + i, ry, 'l')
    # moon reflection column
    for y in range(24, h):
        half = 2 if y < 27 else 1
        for x in range(24 - half, 25 + half):
            if (x + y) % 3 != 0:
                c.set(x, y, 'R')
        if y % 3 == 1:
            c.set(24 - half - 1, y, 'R')
            c.set(25 + half + 1, y, 'R')
    # ---- pines on the left shore
    def pine(tx, ty, size, col):
        for i in range(size):
            y = ty + i
            half = 0 if i < 2 else (1 if i < 4 else 2)
            for x in range(tx - half, tx + half + 1):
                c.set(x, y, col)
        c.set(tx, ty + size, col)
        c.set(tx, ty + size + 1, col)
    pine(3, 17, 6, 't')
    pine(7, 20, 4, 't')
    return dict(id='nightsky', name='별빛 호수', emoji='🌌', difficulty='어려움',
                grid=c.rows(), colors={
                    '1': ('#111a3c', '먹빛 하늘'),
                    '2': ('#182652', '짙은 남색'),
                    '3': ('#223468', '남색 하늘'),
                    '4': ('#2f457c', '밤 하늘'),
                    '5': ('#3d568f', '푸른 하늘'),
                    '6': ('#4d69a3', '지평선'),
                    'W': ('#fffaf0', '별'),
                    'C': ('#cfe0ff', '푸른 별'),
                    'w': ('#ffe9b0', '노란 별'),
                    'd': ('#8fb4e8', '어스름 별'),
                    'm': ('#fff6cc', '달'),
                    'M': ('#ffdf8a', '달 그늘'),
                    'f': ('#17253f', '먼 산'),
                    'n': ('#0b1326', '가까운 산'),
                    'S': ('#dfe9f7', '눈'),
                    'a': ('#1b2b4d', '호수'),
                    'b': ('#243d66', '호수 물결'),
                    'l': ('#3a5d8f', '호수 빛'),
                    'R': ('#ffe9a8', '달빛 반영'),
                    't': ('#070c18', '소나무'),
                })


if __name__ == '__main__':
    for fn in (cat, tulip, strawberry, butterfly, sunflower):
        p = fn()
        w = len(p['grid'][0])
        bad = [(i, len(r)) for i, r in enumerate(p['grid']) if len(r) != w]
        print(p['id'], f'{w}x{len(p["grid"])}', 'BAD' if bad else 'ok', bad[:4])
