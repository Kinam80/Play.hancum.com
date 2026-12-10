#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Cross-stitch patterns — 20~35 colours each, authored with painter.Canvas.

그림마다 그라데이션·음영·하이라이트를 넣어 실제 자수 도안처럼 보이게 했습니다.
색 수는 도안마다 20~35개이고, gen.py 가 칸 수가 적은 색부터 번호를 매깁니다.
"""
import math
from painter import Canvas

PATTERNS = []

BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def add(**kw):
    PATTERNS.append(kw)


# ------------------------------------------------------------------ helpers
def gradient(c, x0, y0, x1, y1, tones, axis='y', dither=True):
    """Smooth dithered gradient over a rectangle."""
    n = len(tones)
    if n == 1:
        c.rect(x0, y0, x1, y1, tones[0])
        return
    span = max(1, (y1 - y0) if axis == 'y' else (x1 - x0))
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            t = ((y - y0) if axis == 'y' else (x - x0)) / span
            v = max(0.0, min(1.0, t)) * (n - 1)
            i = int(v)
            f = v - i
            if i >= n - 1:
                col = tones[-1]
            elif dither and f > (BAYER[y % 4][x % 4] + 0.5) / 16.0:
                col = tones[i + 1]
            else:
                col = tones[i]
            c.set(x, y, col)


def shade(c, chars, lx, ly, tones, reach, dither=True):
    """Recolour cells in `chars` by distance from a light point."""
    n = len(tones)
    for y in range(c.h):
        for x in range(c.w):
            if c.g[y][x] not in chars:
                continue
            d = math.hypot(x - lx, y - ly) / max(1.0, reach)
            v = max(0.0, min(0.999, d)) * (n - 1)
            i = int(v)
            f = v - i
            if i >= n - 1:
                col = tones[-1]
            elif dither and f > (BAYER[y % 4][x % 4] + 0.5) / 16.0:
                col = tones[i + 1]
            else:
                col = tones[i]
            c.g[y][x] = col


def stamp(c, x, y, rows, mapping=None):
    for dy, row in enumerate(rows):
        for dx, ch in enumerate(row):
            if ch == ' ':
                continue
            c.set(x + dx, y + dy, mapping.get(ch, ch) if mapping else ch)


def mirrored(c, fn):
    fn(0)
    fn(1)


# =====================================================================  CAT
EYE = [
    '..oooo..',
    '.oIIIIo.',
    'oIiIIIIo',
    'oIIPPIIo',
    'oIIPPIIo',
    '.oIIIIo.',
    '..oooo..',
]


def cat():
    W = H = 28
    c = Canvas(W, H)

    # 벽지 — 따뜻한 크림에서 살구빛으로
    gradient(c, 0, 0, W - 1, H - 1, ['b0', 'b1', 'b2', 'b3'], axis='y')
    # 벽지 물방울 무늬
    for gy in range(2, H, 7):
        for gx in range(3, W, 7):
            c.set(gx, gy, 'd0')
            c.set(gx + 1, gy, 'd0')
            c.set(gx, gy + 1, 'd1')
            c.set(gx + 1, gy + 1, 'd1')

    # 귀 — 테두리 실루엣 먼저
    def ear_outline(m):
        f = (lambda x: W - 1 - x) if m else (lambda x: x)
        c.tri((f(5.0), 12.4), (f(2.2), 2.4), (f(12.0), 9.4), 'o')

    def ear_fill(m):
        f = (lambda x: W - 1 - x) if m else (lambda x: x)
        c.tri((f(5.6), 11.6), (f(3.4), 4.0), (f(11.2), 9.2), 'F')

    mirrored(c, ear_outline)
    mirrored(c, ear_fill)

    # 머리
    c.ellipse(13.5, 16.0, 10.1, 8.8, 'o')
    c.ellipse(13.5, 16.0, 9.2, 8.0, 'F')
    # 털 음영 — 왼쪽 위에서 빛이 든다
    shade(c, {'F'}, 10.0, 10.2, ['f0', 'f1', 'f2', 'f3', 'f4'], 15.5)

    # 귀 안쪽
    def inner_a(m):
        f = (lambda x: W - 1 - x) if m else (lambda x: x)
        c.tri((f(5.2), 10.9), (f(3.7), 5.4), (f(9.8), 9.2), 'p1')

    def inner_b(m):
        f = (lambda x: W - 1 - x) if m else (lambda x: x)
        c.tri((f(5.2), 9.9), (f(4.1), 6.4), (f(8.6), 9.1), 'p2')

    mirrored(c, inner_a)
    mirrored(c, inner_b)

    # 눈
    for ex in (5, 16):
        stamp(c, ex, 11, EYE)
        # 반짝임
        c.set(ex + 2, 12, 'W')
        c.set(ex + 3, 12, 'W')
        c.set(ex + 2, 13, 'w')
        c.set(ex + 5, 16, 'w')

    # 코·입
    c.tri((12.0, 19.0), (15.0, 19.0), (13.5, 21.0), 'n1')
    c.set(13, 20, 'n2')
    c.hline(13, 14, 21, 'o')
    c.set(12, 22, 'o'); c.set(13, 22, 'o')
    c.set(14, 22, 'o'); c.set(15, 22, 'o')

    # 주둥이
    c.ellipse(13.5, 22.0, 4.6, 2.5, 'o')
    c.ellipse(13.5, 21.9, 4.0, 2.0, 'm1')
    c.ellipse(12.8, 21.2, 2.0, 0.9, 'm2')

    # 수염
    for (y0, y1, side) in ((19, 19, -1), (20, 21, -1), (21, 23, -1),
                           (19, 19, 1), (20, 21, 1), (21, 23, 1)):
        x0 = 13.5 + side * 4
        x1 = 13.5 + side * 11
        c.line(x0, y0, x1, y1, 'm4', thick=1)

    # 목걸이와 방울
    c.rect(6, 24, 21, 25, 'c1')
    c.hline(6, 21, 25, 'c2')
    c.ellipse(13.5, 25.6, 1.6, 1.2, 'c3')
    c.set(13, 25, 'c4')

    return dict(id='cat', theme='동물', name='귀여운 고양이', emoji='🐱', difficulty='쉬움',
                **c.pack({
                    'o': ('#5a3520', '진한 갈색 테두리'),
                    'b0': ('#fdf6ea', '벽지 밝음'),
                    'b1': ('#fbf0df', '벽지'),
                    'b2': ('#f8ead5', '벽지 따뜻한'),
                    'b3': ('#f4e3ca', '벽지 그늘'),
                    'f0': ('#ffe6bd', '털 하이라이트'),
                    'f1': ('#ffd49b', '털 밝은'),
                    'f2': ('#f5bd7e', '털'),
                    'f3': ('#e29a58', '털 그늘'),
                    'f4': ('#c97c3c', '털 진한 그늘'),
                    'p1': ('#f2a9b4', '귀 안쪽'),
                    'p2': ('#d97f92', '귀 그늘'),
                    'I': ('#7cc294', '눈동자 연둣빛'),
                    'i': ('#4f9b6e', '눈동자 초록'),
                    'P': ('#2a1d16', '눈동자 검정'),
                    'W': ('#ffffff', '눈 반짝임'),
                    'w': ('#d8f0e0', '눈 반짝임 작은'),
                    'n1': ('#e88f9b', '코 분홍'),
                    'n2': ('#c1657a', '코 그늘'),
                    'm1': ('#fff6e6', '주둥이'),
                    'm2': ('#f0dcc2', '주둥이 그늘'),
                    'm4': ('#cba98a', '수염'),
                    'c1': ('#c2453f', '목걸이'),
                    'c2': ('#8f2d2a', '목걸이 그늘'),
                    'c3': ('#f2c14e', '방울'),
                    'c4': ('#b98a2c', '방울 그늘'),
                    'd0': ('#efd6b6', '벽지 무늬'),
                    'd1': ('#e8c9a4', '벽지 무늬 그늘'),
                }))


# =================================================================== TULIP
TULIP_STAMP = [
    '.o...o.',
    'oPo.oPo',
    'oPPPPPo',
    'oPPPPPo',
    'oPPPPPo',
    '.oPPPo.',
    '..ooo..',
]


def tulip_bloom(c, cx, top, light, base, dark):
    x0 = int(round(cx - 3))
    for dy, row in enumerate(TULIP_STAMP):
        for dx, ch in enumerate(row):
            if ch == '.':
                continue
            c.set(x0 + dx, top + dy, 'o' if ch == 'o' else 'F')
    for dy in range(len(TULIP_STAMP)):
        for dx in range(7):
            x = x0 + dx
            if c.get(x, top + dy) != 'F':
                continue
            rel = x - cx
            col = light if rel < -1.2 else (dark if rel > 1.2 else base)
            c.set(x, top + dy, col)
    # 꽃잎이 갈라진 결
    c.set(int(round(cx)), top + 2, dark)
    c.set(x0 + 1, top + 2, light)
    c.set(x0 + 2, top + 1, light)


def tulip():
    W, H = 28, 28
    c = Canvas(W, H)

    # 하늘
    gradient(c, 0, 0, W - 1, 17, ['k0', 'k1', 'k2', 'k3'], axis='y')
    # 해
    c.ellipse(23.0, 4.2, 4.2, 4.0, 'h0')
    c.ellipse(23.0, 4.2, 3.3, 3.1, 'h1')
    c.ellipse(23.0, 4.2, 2.4, 2.2, 'h2')
    # 구름
    c.ellipse(5.6, 5.0, 3.4, 1.4, 'cl')
    c.ellipse(8.2, 4.4, 2.2, 1.2, 'cl')
    c.hline(2, 9, 6, 'cld')
    # 먼 언덕
    c.ellipse(7.0, 20.0, 11.0, 6.0, 'f1')
    c.ellipse(22.0, 20.6, 10.0, 5.6, 'f2')
    # 잔디
    gradient(c, 0, 18, W - 1, H - 1, ['gg0', 'gg1', 'gg2'], axis='y')
    for (gx, gy, ln) in [(2, 22, 3), (7, 24, 2), (12, 23, 3), (17, 25, 2),
                         (21, 23, 3), (25, 25, 2), (4, 26, 2), (14, 26, 3),
                         (24, 27, 2)]:
        c.line(gx, gy, gx, gy - ln, 'g1', thick=1)
        c.set(gx + 1, gy - 1, 'g2')

    # 줄기
    for (cx, top) in ((5.5, 9), (14.0, 4), (22.5, 9)):
        sx = int(round(cx))
        c.rect(sx, top + 7, sx + 1, 22, 's1')
        c.vline(sx + 1, top + 7, 22, 's2')

    # 잎
    c.tri((3, 22), (6, 15), (7, 22), 'l3')
    c.tri((4, 22), (6.4, 16.5), (6.6, 22), 'l2')
    c.tri((10, 22), (13, 16), (14, 22), 'l1')
    c.tri((11, 22), (13.2, 17), (13.6, 22), 'l4')
    c.tri((17, 22), (20, 15), (21, 22), 'l3')
    c.tri((18, 22), (20.2, 16.5), (20.6, 22), 'l2')
    c.tri((24, 22), (27, 17), (27, 22), 'l1')
    c.tri((24.6, 22), (26.8, 18), (27, 22), 'l4')

    # 세 송이
    tulip_bloom(c, 5.5, 9, 'r1', 'r2', 'r3')
    tulip_bloom(c, 14.0, 4, 'p1', 'p2', 'p3')
    tulip_bloom(c, 22.5, 9, 'y1', 'y2', 'y3')

    return dict(id='tulip', theme='꽃', name='봄의 튤립', emoji='🌷', difficulty='쉬움',
                **c.pack({
                    'k0': ('#bfe0f2', '하늘 위'),
                    'k1': ('#d3e9f5', '하늘'),
                    'k2': ('#e6f2f7', '하늘 아래'),
                    'k3': ('#f6f7ee', '지평선 하늘'),
                    'gg0': ('#9ccb7f', '잔디 밝은'),
                    'gg1': ('#86bb6c', '잔디'),
                    'gg2': ('#6ea65a', '잔디 그늘'),
                    'h0': ('#fdf3cf', '해 무리'),
                    'h1': ('#ffe9a3', '해'),
                    'h2': ('#ffd873', '해 중심'),
                    'cl': ('#ffffff', '구름'),
                    'cld': ('#e8f0f2', '구름 그늘'),
                    'f1': ('#a9cf96', '먼 언덕'),
                    'f2': ('#93c184', '먼 언덕 그늘'),
                    'g1': ('#77b264', '잔디 결'),
                    'g2': ('#a3d18b', '잔디 하이라이트'),
                    's1': ('#4f8f4a', '줄기'),
                    's2': ('#3c743c', '줄기 그늘'),
                    'l1': ('#6fae5f', '잎'),
                    'l2': ('#8cc878', '잎 밝은'),
                    'l3': ('#5c9a52', '잎 그늘'),
                    'l4': ('#7fbf6a', '잎 중간'),
                    'o': ('#8e2540', '꽃 테두리'),
                    'r1': ('#ff9dad', '빨강 하이라이트'),
                    'r2': ('#ef5c78', '튤립 빨강'),
                    'r3': ('#c33a58', '빨강 그늘'),
                    'p1': ('#ffd3de', '분홍 하이라이트'),
                    'p2': ('#f4a4bb', '튤립 분홍'),
                    'p3': ('#cf7896', '분홍 그늘'),
                    'y1': ('#fff0b8', '노랑 하이라이트'),
                    'y2': ('#f7cf5e', '튤립 노랑'),
                    'y3': ('#d9a833', '노랑 그늘'),
                }))


# ============================================================== STRAWBERRY
def strawberry():
    W = H = 28
    c = Canvas(W, H)

    # 체크 식탁보
    c.rect(0, 0, W - 1, H - 1, 't0')
    for y in range(H):
        for x in range(W):
            a = (x // 4) % 2
            b = (y // 4) % 2
            if a and b:
                c.set(x, y, 't3')
            elif a:
                c.set(x, y, 't1')
            elif b:
                c.set(x, y, 't2')
    # 천 접힘
    for y in range(0, H, 9):
        c.hline(0, W - 1, y, 't2')

    # 그림자
    c.ellipse(14.0, 24.0, 8.0, 2.2, 'sh1')
    c.ellipse(14.0, 23.6, 6.2, 1.6, 'sh2')

    # 잎 (뒤쪽)
    c.tri((3.0, 8.0), (14.0, 1.0), (14.0, 8.0), 'v0')
    c.tri((25.0, 8.0), (14.0, 1.0), (14.0, 8.0), 'v0')
    c.ellipse(14.0, 6.4, 7.0, 2.6, 'v0')
    c.tri((3.6, 8.2), (14.0, 1.6), (14.0, 8.2), 'v1')
    c.tri((24.4, 8.2), (14.0, 1.6), (14.0, 8.2), 'v1')

    # 몸통
    c.ellipse(14.0, 14.5, 8.4, 7.4, 'r0')
    c.tri((5.6, 16.0), (22.4, 16.0), (14.0, 26.0), 'r0')
    c.ellipse(14.0, 14.2, 7.6, 6.6, 'r2')
    c.tri((6.6, 16.0), (21.4, 16.0), (14.0, 25.0), 'r2')
    # 음영과 하이라이트
    c.ellipse(16.0, 15.4, 5.8, 5.4, 'r3')
    c.ellipse(14.0, 14.6, 6.4, 5.4, 'r2')
    c.ellipse(10.6, 11.6, 2.6, 2.8, 'r1')
    c.set(9, 10, 'r1'); c.set(10, 9, 'r1')
    c.set(8, 11, 'r5'); c.set(9, 9, 'r5')
    # 아래쪽 진한 그늘
    for x in range(9, 20):
        if c.get(x, 22) in ('r2', 'r3'):
            c.set(x, 22, 'r4')
    c.set(10, 21, 'r4'); c.set(18, 21, 'r4')

    # 씨 — 노란 점과 그림자
    seeds = [(7, 11), (10, 10), (13, 9), (16, 10), (19, 11),
             (8, 14), (11, 13), (15, 12), (18, 13), (20, 14),
             (9, 17), (12, 16), (16, 15), (19, 16),
             (11, 19), (15, 18), (17, 19),
             (13, 21), (14, 23)]
    for (sx, sy) in seeds:
        c.set(sx, sy, 'sd1')
        c.set(sx + 1, sy, 'sd2')
        c.set(sx, sy + 1, 'sd2')

    # 꼭지
    c.rect(13, 2, 14, 5, 'v2')
    c.set(13, 2, 'v3')
    # 잎맥
    c.line(14, 6, 7, 4, 'v2')
    c.line(14, 6, 21, 4, 'v2')
    c.line(14, 6, 14, 2, 'v3')
    # 잎 하이라이트
    c.set(9, 4, 'v4'); c.set(10, 3, 'v4'); c.set(11, 2, 'v5')
    c.set(18, 4, 'v4'); c.set(19, 3, 'v4')
    c.set(2, 2, 't4'); c.set(24, 2, 't4')
    c.hline(0, 3, 0, 't4'); c.hline(24, 27, 0, 't4')

    return dict(id='strawberry', theme='음식', name='딸기', emoji='🍓', difficulty='쉬움',
                **c.pack({
                    't0': ('#fdf5ee', '식탁보'),
                    't1': ('#f9dade', '체크 분홍'),
                    't2': ('#f4c9cf', '체크 진분홍'),
                    't3': ('#ecb3bc', '체크 겹침'),
                    't4': ('#fffaf4', '식탁보 빛'),
                    'sh1': ('#e6c9c4', '그림자'),
                    'sh2': ('#d9b3ae', '그림자 진한'),
                    'r0': ('#7e1b28', '딸기 테두리'),
                    'r1': ('#ff9aa4', '딸기 하이라이트'),
                    'r2': ('#e63c52', '딸기 빨강'),
                    'r3': ('#b81f36', '딸기 그늘'),
                    'r4': ('#8f1526', '딸기 진한 그늘'),
                    'r5': ('#ffc2c8', '딸기 밝은 빛'),
                    'sd1': ('#ffe9b0', '씨'),
                    'sd2': ('#e8b95e', '씨 그늘'),
                    'v0': ('#2f5c34', '잎 테두리'),
                    'v1': ('#4f8f4a', '잎'),
                    'v2': ('#37703a', '잎 그늘'),
                    'v3': ('#6fae5f', '잎 밝은'),
                    'v4': ('#9ed184', '잎 하이라이트'),
                    'v5': ('#b7e3a0', '잎 끝빛'),
                }))


# ================================================================ BUTTERFLY
def butterfly():
    W = H = 30
    c = Canvas(W, H)
    cx = 14.5

    # 하늘과 초원
    gradient(c, 0, 0, W - 1, 11, ['k0', 'k1', 'k2'], axis='y')
    c.ellipse(4.0, 12.6, 9.0, 5.0, 'h1')
    c.ellipse(25.0, 12.0, 9.0, 5.4, 'h2')
    gradient(c, 0, 12, W - 1, H - 1, ['m0', 'm1', 'm2', 'm3'], axis='y')
    for (gx, gy, ln) in [(2, 20, 3), (6, 24, 4), (11, 21, 3), (16, 26, 3),
                         (21, 22, 4), (27, 25, 3), (8, 28, 2), (24, 28, 2)]:
        c.line(gx, gy, gx, gy - ln, 'g1', thick=1)
        c.set(gx + 1, gy - ln + 1, 'g2')

    # 작은 들꽃
    for (fx, fy, petal) in [(4, 17, 'f1'), (25, 16, 'f2'), (9, 14, 'f1'), (21, 25, 'f2')]:
        c.set(fx - 1, fy, petal); c.set(fx + 1, fy, petal)
        c.set(fx, fy - 1, petal); c.set(fx, fy + 1, petal)
        c.set(fx, fy, 'fy')

    # 날개 — 위/아래, 좌우 대칭
    for side in (0, 1):
        f = (lambda x: W - 1 - x) if side else (lambda x: x)

        # 위날개 실루엣
        c.ellipse(f(8.2), 11.6, 6.7, 6.1, 'w0')
        c.tri((f(8.0), 15.6), (f(13.6), 8.6), (f(13.6), 16.4), 'w0')
        # 아래날개 실루엣
        c.ellipse(f(9.4), 20.4, 4.9, 4.5, 'w1')
        c.tri((f(9.0), 17.6), (f(13.6), 17.0), (f(13.6), 23.0), 'w1')

        # 채색
        c.ellipse(f(8.2), 11.6, 5.9, 5.3, 'w2')
        c.tri((f(8.4), 15.0), (f(13.2), 9.4), (f(13.2), 15.8), 'w2')
        c.ellipse(f(9.4), 20.4, 4.1, 3.7, 'w2')
        c.tri((f(9.2), 18.2), (f(13.2), 17.6), (f(13.2), 22.2), 'w2')

        # 안쪽 밝은 결
        c.ellipse(f(7.8), 10.8, 3.7, 3.3, 'w3')
        c.ellipse(f(7.2), 10.2, 2.3, 2.0, 'w4')
        c.ellipse(f(9.2), 20.4, 2.7, 2.5, 'w3')

        # 무늬
        c.ellipse(f(6.8), 10.0, 1.4, 1.4, 'w5')
        c.ellipse(f(10.6), 14.8, 1.0, 1.0, 'w5')
        c.ellipse(f(9.2), 20.6, 1.3, 1.3, 'w5')
        c.ellipse(f(5.2), 13.4, 1.0, 1.0, 'w6')
        c.ellipse(f(6.2), 8.4, 0.9, 0.9, 'w6')

    # 몸통
    c.ellipse(cx, 15.2, 1.8, 7.8, 'b0')
    c.ellipse(cx, 6.9, 2.9, 2.7, 'b0')
    c.ellipse(cx, 6.9, 2.1, 1.9, 'b1')
    c.vline(13, 10, 21, 'b1')
    c.set(14, 14, 'b2'); c.set(14, 17, 'b2'); c.set(14, 20, 'b2')
    # 더듬이
    c.line(13, 5, 9, 1, 'b0')
    c.line(16, 5, 20, 1, 'b0')
    c.set(9, 0, 'b2'); c.set(20, 0, 'b2')

    return dict(id='butterfly', theme='동물', name='나비와 정원', emoji='🦋', difficulty='보통',
                **c.pack({
                    'k0': ('#cfe7f4', '하늘'),
                    'k1': ('#e0eff6', '하늘 연한'),
                    'k2': ('#f1f6ef', '수평선'),
                    'm0': ('#a8d18c', '풀밭 밝은'),
                    'm1': ('#8ec074', '풀밭'),
                    'm2': ('#74ab5f', '풀밭 중간'),
                    'm3': ('#5f9450', '풀밭 그늘'),
                    'h1': ('#bcd9a8', '먼 풀밭'),
                    'h2': ('#9dc886', '먼 풀밭 그늘'),
                    'g1': ('#4f8a46', '풀결'),
                    'g2': ('#c2e6a4', '풀 하이라이트'),
                    'f1': ('#fff3f6', '흰 꽃'),
                    'f2': ('#ffd6e2', '분홍 꽃'),
                    'fy': ('#ffe08a', '꽃술'),
                    'w0': ('#33224a', '날개 테두리'),
                    'w1': ('#4c3572', '아래날개 테두리'),
                    'w2': ('#7d5bc6', '보라 날개'),
                    'w3': ('#9c7ddc', '연보라'),
                    'w4': ('#bfa6ef', '밝은 연보라'),
                    'w5': ('#ffe6a6', '크림 무늬'),
                    'w6': ('#ec6f9e', '분홍 무늬'),
                    'b0': ('#2c1f3d', '몸통 테두리'),
                    'b1': ('#5a4478', '몸통'),
                    'b2': ('#a98ae8', '더듬이 끝'),
                }))


# =============================================================== SUNFLOWER
def sunflower():
    W = H = 28
    c = Canvas(W, H)
    cx, cy = 13.5, 11.0

    # 하늘
    gradient(c, 0, 0, W - 1, H - 1, ['k0', 'k1', 'k2', 'k3'], axis='y')
    # 햇살 무리
    c.ellipse(cx, cy, 13.6, 13.2, 's0')
    c.ellipse(cx, cy, 12.2, 11.8, 's1')
    c.ellipse(cx, cy, 10.6, 10.2, 's2')

    # 줄기
    c.rect(13, 17, 14, 27, 'g0')
    c.rect(14, 17, 14, 27, 'g1')
    # 잎
    c.tri((1.0, 23.0), (11.0, 18.0), (12.0, 24.0), 'g2')
    c.tri((2.0, 22.6), (11.0, 19.0), (11.4, 23.0), 'g3')
    c.tri((27.0, 24.0), (17.0, 19.0), (16.0, 25.0), 'g4')
    c.tri((26.0, 23.6), (17.0, 20.0), (16.6, 24.0), 'g5')
    c.line(12, 20, 3, 22, 'g1')
    c.line(17, 21, 26, 23, 'g1')

    # 꽃잎 두 겹
    n = 12
    for layer, (ri, ro, col, tip) in enumerate((
            (4.8, 8.6, 'y3', 'y2'),
            (6.2, 9.6, 'y5', 'y4'))):
        for i in range(n):
            a = -math.pi / 2 + i * 2 * math.pi / n + (0.26 if layer else 0)
            ix, iy = cx + ri * math.cos(a), cy + ri * math.sin(a) * 0.94
            ox, oy = cx + ro * math.cos(a), cy + ro * math.sin(a) * 0.94
            c.line(ix, iy, ox, oy, col, thick=3)
            c.ellipse(ox, oy, 1.5, 1.4, tip)
            c.set(round(ox), round(oy) - 1, 'y1')

    # 꽃 중심 — 씨앗 결
    c.ellipse(cx, cy, 5.6, 5.4, 'b0')
    c.ellipse(cx, cy, 5.0, 4.8, 'b1')
    for y in range(H):
        for x in range(W):
            if math.hypot(x - cx, (y - cy) * 1.05) <= 4.4:
                m = (x * 3 + y * 5) % 9
                col = 'b2' if m in (0, 1) else ('b3' if m in (4, 5, 7) else 'b1')
                c.set(x, y, col)
    c.ellipse(cx - 1.4, cy - 1.6, 1.6, 1.4, 'b4')

    return dict(id='sunflower', theme='꽃', name='해바라기', emoji='🌻', difficulty='보통',
                **c.pack({
                    'k0': ('#cfe8f6', '하늘'),
                    'k1': ('#e4f1f5', '하늘 연한'),
                    'k2': ('#f7f4e2', '따뜻한 하늘'),
                    'k3': ('#fdf3d8', '햇살 하늘'),
                    's0': ('#fdf0c4', '햇살 가장자리'),
                    's1': ('#fbe6ac', '햇살'),
                    's2': ('#f8dc94', '햇살 안쪽'),
                    'y1': ('#fff3b0', '꽃잎 끝빛'),
                    'y2': ('#ffe17a', '꽃잎 밝은'),
                    'y3': ('#ffc93f', '꽃잎 노랑'),
                    'y4': ('#f7b62c', '꽃잎 중간'),
                    'y5': ('#e09a1c', '꽃잎 그늘'),
                    'b0': ('#4e2d11', '씨앗 테두리'),
                    'b1': ('#7a4a1e', '씨앗 갈색'),
                    'b2': ('#a5712f', '씨앗 밝은'),
                    'b3': ('#5f3815', '씨앗 어두운'),
                    'b4': ('#c98f4a', '씨앗 하이라이트'),
                    'g0': ('#2f6636', '줄기 그늘'),
                    'g1': ('#4f8f4a', '줄기'),
                    'g2': ('#5c9a52', '잎 그늘'),
                    'g3': ('#7fbf6a', '잎'),
                    'g4': ('#6fae5f', '잎 중간'),
                    'g5': ('#a3d18b', '잎 하이라이트'),
                }))


# ================================================================== BRUNCH
def brunch():
    W = H = 28
    c = Canvas(W, H)

    # 나무 식탁
    gradient(c, 0, 0, W - 1, H - 1, ['wd0', 'wd1', 'wd2', 'wd3'], axis='x')
    for (yy, x0, x1) in [(4, 0, 27), (10, 0, 27), (17, 0, 27), (24, 0, 27)]:
        c.hline(x0, x1, yy, 'w0')
        c.hline(x0, x1, yy + 1, 'w1')
    # 나뭇결
    for (x, y, ln) in [(3, 6, 5), (14, 2, 6), (20, 8, 4), (7, 14, 7), (23, 19, 4), (4, 25, 6)]:
        c.line(x, y, x + ln, y, 'w2', thick=1)
        c.set(x + 2, y + 1, 'w3')

    # 그림자
    c.ellipse(13.0, 23.0, 11.0, 3.0, 'sh1')
    c.ellipse(13.0, 22.4, 8.0, 2.0, 'sh2')

    # 컵 받침
    c.ellipse(8.0, 20.0, 6.4, 2.2, 'p0')
    c.ellipse(8.0, 19.6, 5.4, 1.7, 'p1')
    c.ellipse(8.0, 19.6, 4.2, 1.2, 'p2')

    # 컵
    for y in range(11, 19):
        t = (y - 11) / 8.0
        hw = 4.2 - 1.0 * t
        c.hline(8.0 - hw, 8.0 + hw, y, 'p2')
    c.vline(11, 12, 18, 'p3')
    c.vline(5, 12, 17, 'p4')
    # 손잡이
    c.ellipse(12.6, 14.0, 2.2, 2.0, 'p2')
    c.ellipse(12.6, 14.0, 1.2, 1.0, '.')
    c.ellipse(12.6, 14.0, 1.0, 0.8, '.')

    # 커피
    c.ellipse(8.0, 11.2, 4.6, 1.6, 'p2')
    c.ellipse(8.0, 11.2, 3.9, 1.2, 'k1')
    c.ellipse(7.4, 11.0, 2.2, 0.7, 'k2')
    c.ellipse(7.0, 10.9, 1.2, 0.4, 'k3')
    c.ellipse(8.4, 11.4, 2.6, 0.8, 'k0')

    # 김이 피어오른다
    c.set(5, 8, 'st'); c.set(4, 7, 'st'); c.set(5, 6, 'st'); c.set(6, 5, 'st')
    c.set(9, 7, 'st'); c.set(10, 6, 'st'); c.set(9, 5, 'st'); c.set(8, 4, 'st')

    # 접시
    c.ellipse(20.0, 17.0, 8.2, 7.6, 'd0')
    c.ellipse(20.0, 17.0, 7.3, 6.7, 'd1')
    c.ellipse(20.0, 17.0, 6.4, 5.8, 'd2')
    c.ellipse(20.0, 17.0, 6.0, 5.4, 'd3')

    # 크루아상 — 접시 위에 놓인 초승달
    for i in range(34):
        a = math.radians(200 + i * (140 / 33))
        px = 19.6 + 4.9 * math.cos(a)
        py = 17.2 + 3.5 * math.sin(a)
        c.ellipse(px, py, 1.9, 1.9, 'c0')
    for i in range(34):
        a = math.radians(200 + i * (140 / 33))
        px = 19.6 + 4.6 * math.cos(a)
        py = 17.2 + 3.2 * math.sin(a)
        c.ellipse(px, py, 1.5, 1.5, 'c2')
    # 결
    for i in range(0, 34, 4):
        a = math.radians(200 + i * (140 / 33))
        px = 19.6 + 4.9 * math.cos(a)
        py = 17.2 + 3.5 * math.sin(a)
        c.set(int(round(px)), int(round(py)), 'c1')
        c.set(int(round(px)), int(round(py)) - 1, 'c3')
    # 버터
    c.rect(18, 13, 21, 14, 'bu1')
    c.hline(18, 21, 13, 'bu2')
    c.hline(18, 21, 14, 'bu3')

    return dict(id='brunch', theme='음식', name='브런치 타임', emoji='🥐', difficulty='보통',
                **c.pack({
                    'wd0': ('#d9a86a', '나무 밝은'),
                    'wd1': ('#cf9a5c', '나무'),
                    'wd2': ('#c48c4f', '나무 중간'),
                    'wd3': ('#b87f45', '나무 그늘'),
                    'w0': ('#b87f45', '나무 그늘'),
                    'w1': ('#c48c4f', '나무 결'),
                    'w2': ('#a9713c', '나뭇결 선'),
                    'w3': ('#e0b57e', '나뭇결 빛'),
                    'sh1': ('#a06a38', '그림자'),
                    'sh2': ('#8f5d2f', '그림자 진한'),
                    'p0': ('#8e8172', '도자기 테두리'),
                    'p1': ('#d8cec0', '도자기 그늘'),
                    'p2': ('#f7f1e4', '도자기'),
                    'p3': ('#e0d4c0', '도자기 음영'),
                    'p4': ('#fffaef', '도자기 빛'),
                    'k0': ('#3a2416', '커피 진한'),
                    'k1': ('#6b3b1e', '커피'),
                    'k2': ('#8f5730', '커피 크레마'),
                    'k3': ('#e8cba6', '라떼 크림'),
                    'st': ('#ffffff', '김'),
                    'd0': ('#b9a58c', '접시 테두리'),
                    'd1': ('#d9cbb8', '접시'),
                    'd2': ('#efe6d6', '접시 안쪽'),
                    'd3': ('#fbf6ec', '접시 빛'),
                    'c0': ('#8a4f1c', '크루아상 테두리'),
                    'c1': ('#b06f2c', '크루아상 결'),
                    'c2': ('#d99a45', '크루아상'),
                    'c3': ('#e8b264', '크루아상 밝은'),
                    'c4': ('#f7d08a', '크루아상 하이라이트'),
                    'bu1': ('#f5cf3f', '버터'),
                    'bu2': ('#ffe98a', '버터 빛'),
                    'bu3': ('#d9a833', '버터 그늘'),
                }))


# =============================================================== NIGHT SKY
def nightsky():
    W = H = 34
    c = Canvas(W, H)

    # 밤하늘 — 여덟 단계 그라데이션
    gradient(c, 0, 0, W - 1, 25,
             ['k0', 'k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7'], axis='y')

    # 별
    stars = [(3, 2, 's1'), (8, 6, 's2'), (12, 2, 's3'), (17, 1, 's1'),
             (21, 4, 's2'), (30, 3, 's1'), (32, 6, 's3'), (5, 9, 's2'),
             (10, 9, 's3'), (15, 6, 's1'), (18, 11, 's2'), (28, 12, 's3'),
             (32, 10, 's1'), (2, 12, 's3'), (13, 13, 's2'), (19, 15, 's3'),
             (6, 14, 's2'), (17, 18, 's3'), (31, 15, 's2'), (4, 17, 's3'),
             (22, 17, 's2'), (33, 13, 's1'), (1, 7, 's3'), (11, 16, 's2'),
             (9, 12, 's1'), (26, 2, 's2')]
    for (x, y, col) in stars:
        c.set(x, y, col)
    # 십자 별
    for (x, y) in [(8, 3), (29, 7), (18, 8)]:
        for (dx, dy) in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
            c.set(x + dx, y + dy, 's1')
        for (dx, dy) in ((2, 0), (-2, 0), (0, 2), (0, -2)):
            c.set(x + dx, y + dy, 's3')

    # 초승달
    mx, my = 25.0, 7.5
    for y in range(H):
        for x in range(W):
            d1 = math.hypot(x - mx, y - my)
            d2 = math.hypot(x - (mx + 2.1), y - (my - 1.3))
            if d1 <= 4.8 and d2 >= 4.5:
                c.set(x, y, 'm1')
            elif d1 <= 4.8 and 4.0 <= d2 < 4.5:
                c.set(x, y, 'm2')
            elif d1 <= 3.2 and d2 >= 4.5:
                c.set(x, y, 'm3')

    # 먼 산맥
    fp = [(4, 16), (11, 19), (19, 15), (27, 18), (33, 16)]
    for x in range(W):
        top = min(round(py + abs(x - px) * 0.8) for (px, py) in fp)
        top = min(top, 24)
        for y in range(top, 25):
            c.set(x, y, 'f1')
    for (px, py) in fp:
        for dx in (-1, 0, 1):
            x = px + dx
            if 0 <= x < W:
                top = min(round(p2 + abs(x - q2) * 0.8) for (q2, p2) in fp)
                if top <= py + 2:
                    for y in range(top, min(top + 2 + (dx == 0), 25)):
                        c.set(x, y, 'sn')

    # 가까운 산
    np_ = [(0, 21), (8, 19), (16, 22), (24, 18), (33, 21)]
    for x in range(W):
        top = min(round(py + abs(x - px) * 0.95) for (px, py) in np_)
        for y in range(top, 27):
            c.set(x, y, 'n1')
    for (px, py) in np_:
        for dx in (-1, 0, 1):
            x = px + dx
            if 0 <= x < W:
                top = min(round(p2 + abs(x - q2) * 0.95) for (q2, p2) in np_)
                if top <= py + 2:
                    for y in range(top, min(top + 2, 27)):
                        c.set(x, y, 'n2')

    # 호수
    gradient(c, 0, 25, W - 1, H - 1, ['lk0', 'lk1', 'lk2', 'lk3'], axis='y')
    # 물결
    for (ry, xs, ln) in [(27, 1, 4), (29, 7, 5), (31, 2, 6), (33, 14, 4),
                         (27, 15, 4), (29, 24, 5), (31, 20, 4), (33, 27, 4)]:
        for i in range(ln):
            c.set(xs + i, ry, 'l1')
        c.set(xs + 1, ry + 1, 'l2')

    # 달빛 반영
    for y in range(25, H):
        half = 2 if y < 29 else 1
        for x in range(25 - half, 26 + half):
            if (x + y) % 3 != 0:
                c.set(x, y, 'rf1')
        if y % 3 == 1:
            c.set(25 - half - 1, y, 'rf2')
            c.set(26 + half + 1, y, 'rf2')

    # 소나무
    def pine(tx, ty, size, col, light):
        for i in range(size):
            y = ty + i
            half = 0 if i < 2 else (1 if i < 4 else 2)
            for x in range(tx - half, tx + half + 1):
                c.set(x, y, col)
            if half:
                c.set(tx - half, y, light)
        c.set(tx, ty + size, col)
        c.set(tx, ty + size + 1, col)

    pine(2, 20, 7, 't1', 't2')
    pine(6, 23, 5, 't1', 't2')

    return dict(id='nightsky', theme='풍경', name='별빛 호수', emoji='🌌', difficulty='어려움',
                **c.pack({
                    'k0': ('#0b1326', '밤하늘 가장 어두운'),
                    'k1': ('#111a3c', '밤하늘 어두운'),
                    'k2': ('#16234a', '밤하늘'),
                    'k3': ('#1b2b55', '밤하늘 중간'),
                    'k4': ('#223468', '남색 하늘'),
                    'k5': ('#2a4275', '푸른 하늘'),
                    'k6': ('#345182', '밝아지는 하늘'),
                    'k7': ('#42628f', '지평선 하늘'),
                    'lk0': ('#243d66', '호수'),
                    'lk1': ('#1f355c', '호수 중간'),
                    'lk2': ('#1a2c50', '호수 그늘'),
                    'lk3': ('#162544', '호수 깊은 곳'),
                    's1': ('#fffaf0', '별'),
                    's2': ('#cfe0ff', '푸른 별'),
                    's3': ('#ffe9b0', '노란 별'),
                    'm1': ('#fff6cc', '달'),
                    'm2': ('#ffdf8a', '달 그늘'),
                    'm3': ('#fffdf0', '달 빛'),
                    'f1': ('#17253f', '먼 산'),
                    'sn': ('#c9d8ea', '눈'),
                    'n1': ('#0b1326', '가까운 산'),
                    'n2': ('#132038', '가까운 산 빛'),
                    'l1': ('#3a5d8f', '호수 빛'),
                    'l2': ('#2a4772', '호수 물결'),
                    'rf1': ('#ffe9a8', '달빛 반영'),
                    'rf2': ('#f7d988', '달빛 반영 그늘'),
                    't1': ('#070c18', '소나무'),
                    't2': ('#14223a', '소나무 빛'),
                }))




# ================================================================== CAMERA
def camera():
    W = H = 28
    c = Canvas(W, H)

    # 벽 — 차분한 세이지
    gradient(c, 0, 0, W - 1, H - 1, ['k0', 'k1', 'k2', 'k3'], axis='y')
    for gy in range(3, H, 8):
        for gx in range(4, W, 8):
            c.set(gx, gy, 'k1')
            c.set(gx + 1, gy, 'k1')

    # 그림자
    c.ellipse(14.0, 23.6, 9.6, 2.2, 'sd0')
    c.ellipse(14.0, 23.2, 7.4, 1.5, 'sd1')

    # 스트랩
    c.line(5, 9, 3, 3, 'S0')
    c.line(3, 3, 7, 1, 'S1')
    c.line(23, 9, 25, 3, 'S0')
    c.line(25, 3, 21, 1, 'S1')

    # 상단 플레이트
    c.rect(4, 8, 23, 10, 'M2')
    c.hline(4, 23, 8, 'M3')
    c.hline(4, 23, 10, 'M1')

    # 뷰파인더
    c.rect(7, 5, 12, 8, 'o')
    c.rect(8, 6, 11, 8, 'M1')
    c.rect(8, 6, 10, 7, 'G0')
    c.set(9, 6, 'G3')

    # 셔터 버튼
    c.ellipse(18.0, 7.0, 1.8, 1.2, 'o')
    c.ellipse(18.0, 7.0, 1.2, 0.8, 'A2')
    c.set(18, 6, 'A1')

    # 다이얼
    c.ellipse(22.0, 8.4, 1.6, 1.2, 'o')
    c.ellipse(22.0, 8.4, 1.1, 0.8, 'A0')
    c.set(22, 8, 'A1')

    # 몸통
    c.rect(3, 10, 24, 22, 'o')
    c.rect(4, 11, 23, 21, 'L1')
    c.hline(4, 23, 21, 'L0')
    c.vline(23, 11, 21, 'L2')
    # 가죽 질감
    for (tx, ty) in [(5, 12), (8, 13), (6, 19), (21, 12), (19, 20), (22, 16),
                     (9, 20), (16, 21), (7, 15), (17, 12)]:
        c.set(tx, ty, 'L2')
        c.set(tx + 1, ty + 1, 'L0')

    # 렌즈
    c.ellipse(13.5, 16.5, 5.9, 5.9, 'o')
    c.ellipse(13.5, 16.5, 5.3, 5.3, 'M0')
    c.ellipse(13.5, 16.5, 4.7, 4.7, 'M4')
    c.ellipse(13.5, 16.5, 3.9, 3.9, 'G1')
    c.ellipse(13.5, 16.5, 3.0, 3.0, 'G2')
    c.ellipse(13.5, 16.5, 1.8, 1.8, 'G0')
    c.ellipse(11.9, 14.9, 1.2, 1.2, 'G3')
    c.set(11, 14, 'G4')
    c.set(12, 13, 'G4')
    # 렌즈 링 빛
    for i in range(26):
        a = math.radians(196 + i * 5)
        c.set(13.5 + 5.0 * math.cos(a), 16.5 + 5.0 * math.sin(a), 'M3')

    # 작은 각인
    c.hline(5, 9, 20, 'M1')
    c.set(5, 19, 'M1')

    return dict(id='camera', theme='사물', name='빈티지 카메라', emoji='📷', difficulty='보통',
                **c.pack({
                    'k0': ('#dfe9dc', '벽 밝은'),
                    'k1': ('#e9f0e4', '벽'),
                    'k2': ('#f3f6ec', '벽 따뜻한'),
                    'k3': ('#faf8ef', '벽 빛'),
                    'sd0': ('#b9c4b0', '그림자'),
                    'sd1': ('#a7b39e', '그림자 진한'),
                    'S0': ('#6b4a2f', '스트랩'),
                    'S1': ('#8a6440', '스트랩 빛'),
                    'o': ('#2a2118', '테두리'),
                    'L0': ('#33251c', '가죽 그늘'),
                    'L1': ('#4a3a2e', '가죽'),
                    'L2': ('#5c4838', '가죽 밝은'),
                    'M0': ('#8a8272', '메탈'),
                    'M1': ('#a8a193', '메탈 중간'),
                    'M2': ('#c9c2b4', '메탈 밝은'),
                    'M3': ('#e2ddd2', '메탈 하이라이트'),
                    'M4': ('#6a6355', '메탈 그늘'),
                    'G0': ('#1d3247', '렌즈 깊은 곳'),
                    'G1': ('#2e4a6b', '렌즈'),
                    'G2': ('#4a7196', '렌즈 중간'),
                    'G3': ('#7fa8c9', '렌즈 빛'),
                    'G4': ('#cfe6f2', '렌즈 하이라이트'),
                    'A0': ('#b8862f', '다이얼 금색'),
                    'A1': ('#e8c05a', '다이얼 빛'),
                    'A2': ('#8f2d2a', '셔터 버튼'),
                }))


# ==================================================================== GIRL
def girl():
    W = H = 28
    c = Canvas(W, H)

    # 배경
    gradient(c, 0, 0, W - 1, H - 1, ['b0', 'b1', 'b2', 'b3'], axis='y')
    for gy in range(2, H, 7):
        for gx in range(3, W, 7):
            c.set(gx, gy, 'b4')
            c.set(gx + 1, gy, 'b4')

    # 뒤머리
    c.ellipse(14.0, 14.0, 10.4, 10.2, 'o')
    c.ellipse(14.0, 14.0, 9.6, 9.4, 'h1')
    # 옷
    c.ellipse(14.0, 26.0, 9.0, 5.0, 'o')
    c.ellipse(14.0, 25.6, 8.4, 4.4, 'c1')
    c.ellipse(14.0, 27.5, 7.0, 3.0, 'c0')
    # 목
    c.rect(12, 20, 16, 24, 'o')
    c.rect(12, 20, 15, 24, 's2')
    c.rect(13, 20, 14, 23, 's1')
    # 얼굴
    c.ellipse(14.0, 15.5, 7.2, 7.6, 'o')
    c.ellipse(14.0, 15.5, 6.6, 7.0, 's0')
    c.ellipse(15.4, 16.4, 5.0, 6.0, 's1')
    c.ellipse(13.6, 15.0, 5.4, 6.2, 's0')
    # 앞머리
    c.ellipse(14.0, 9.6, 8.4, 4.2, 'o')
    c.ellipse(14.0, 9.8, 7.8, 3.6, 'h2')
    c.ellipse(14.0, 10.4, 6.6, 2.2, 'h1')
    # 옆머리
    c.rect(4, 10, 7, 21, 'o')
    c.rect(5, 10, 7, 20, 'h2')
    c.rect(21, 10, 23, 21, 'o')
    c.rect(21, 10, 22, 20, 'h2')
    c.set(6, 12, 'h3'); c.set(6, 16, 'h3'); c.set(21, 13, 'h3'); c.set(21, 18, 'h3')
    # 머리카락 결
    c.line(14, 5, 14, 9, 'h3')
    c.line(10, 7, 9, 10, 'h3')
    c.line(18, 7, 19, 10, 'h3')
    c.set(12, 6, 'h4'); c.set(16, 6, 'h4')

    # 눈
    for ex in (10, 17):
        c.rect(ex, 15, ex + 2, 16, 'o')
        c.set(ex, 15, 'e0')
        c.set(ex + 1, 16, 'e1')
    c.set(10, 14, 'e0'); c.set(11, 14, 'e0'); c.set(12, 14, 'e0')
    c.set(17, 14, 'e0'); c.set(18, 14, 'e0'); c.set(19, 14, 'e0')
    c.set(11, 15, 'w0'); c.set(18, 15, 'w0')
    # 눈썹
    c.hline(10, 12, 12, 'h0')
    c.hline(17, 19, 12, 'h0')
    # 코·입
    c.set(14, 18, 's2')
    c.set(13, 20, 'l0'); c.set(14, 20, 'l0')
    # 볼
    c.ellipse(9.6, 18.6, 1.8, 1.0, 's4')
    c.ellipse(18.4, 18.6, 1.8, 1.0, 's4')
    # 리본
    c.tri((21, 6), (25, 4), (25, 8), 'r1')
    c.tri((21, 6), (24, 5), (24, 7), 'r2')
    c.ellipse(21.4, 6.0, 1.1, 1.0, 'r0')
    c.set(21, 5, 'r1')
    # 옷깃
    c.tri((9, 23), (14, 26), (11, 27), 'c4')
    c.tri((19, 23), (14, 26), (17, 27), 'c4')
    c.line(14, 24, 14, 27, 'c3')

    return dict(id='girl', theme='사람', name='리본 소녀', emoji='👧', difficulty='보통',
                **c.pack({
                    'b0': ('#fbe7ea', '배경 밝은'),
                    'b1': ('#f9dde3', '배경'),
                    'b2': ('#f6d3da', '배경 따뜻한'),
                    'b3': ('#f2c8d2', '배경 그늘'),
                    'b4': ('#eeb6c2', '배경 무늬'),
                    'o': ('#3a2420', '테두리'),
                    'h0': ('#3d2418', '머리 진한'),
                    'h1': ('#5a3826', '머리'),
                    'h2': ('#7a4e33', '머리 밝은'),
                    'h3': ('#9a6742', '머리 결'),
                    'h4': ('#b98555', '머리 하이라이트'),
                    's0': ('#ffd9c2', '살색'),
                    's1': ('#f7c4a8', '살색 그늘'),
                    's2': ('#e8a98a', '살색 진한'),
                    's4': ('#f29b9b', '볼터치'),
                    'e0': ('#2c1b14', '눈동자'),
                    'e1': ('#6b4a2e', '눈 홍채'),
                    'w0': ('#ffffff', '눈 반짝임'),
                    'l0': ('#c95c6a', '입술'),
                    'c0': ('#2f5d6b', '옷 그늘'),
                    'c1': ('#3f7a8c', '옷'),
                    'c3': ('#7fb9c6', '옷 빛'),
                    'c4': ('#f2e6cf', '옷깃'),
                    'r0': ('#8f2d2a', '리본 매듭'),
                    'r1': ('#e8736c', '리본'),
                    'r2': ('#c2453f', '리본 그늘'),
                }))


if __name__ == '__main__':
    for fn in (cat, tulip, strawberry, butterfly, sunflower, brunch, camera, girl, nightsky):
        p = fn()
        w = len(p['grid'][0])
        used = set(ch for row in p['grid'] for ch in row) - {'.'}
        missing = [ch for ch in used if ch not in p['colors']]
        unused = [ch for ch in p['colors'] if ch not in used]
        print(p['id'], f'{w}x{len(p["grid"])}', 'colors:', len(used),
              'MISSING' if missing else '', missing, 'UNUSED', unused)
