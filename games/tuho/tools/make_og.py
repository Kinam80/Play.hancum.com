#!/usr/bin/env python3
"""한 발 투호 OG 이미지(1200×630) 생성 — 외부 이미지 0, PIL 도형·글자만 사용

사용: python3 games/tuho/tools/make_og.py
"""
import math, os, random
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), "assets", "og-tuho.png")
SANS = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"
SERIF = "/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf"

W, H = 1200, 630
PAPER = (246, 239, 221)
INK = (42, 33, 24)
RED = (210, 69, 47)
GREEN = (47, 107, 79)
OCHRE = (226, 169, 59)
CREAM = (255, 248, 230)
MUTED = (107, 92, 73)
CLAY = (201, 138, 75)
DARK = (42, 24, 16)


def font(path, size):
    return ImageFont.truetype(path, size)


def bold_text(d, xy, text, f, fill, anchor="la", sw=2, stroke=None):
    d.text(xy, text, font=f, fill=fill, anchor=anchor, stroke_width=sw, stroke_fill=stroke or fill)


def jar_points(cx, rim_y, rx, ry, h, belly, foot, n=16):
    """게임 항아리 반폭 함수와 같은 실루엣 포인트"""
    def hw(s):
        if s < 0.32:
            t = s / 0.32
            return rx + (belly - rx) * (1 - (1 - t) ** 2)
        t = (s - 0.32) / 0.68
        e = 2 * t * t if t < 0.5 else 1 - ((-2 * t + 2) ** 2) / 2
        return belly + (foot - belly) * e
    left = []
    right = []
    for i in range(n + 1):
        s = i / n
        y = rim_y + s * h
        w = hw(s)
        left.append((cx - w, y))
        right.append((cx + w, y))
    return left, right


def draw_jar(d, cx, rim_y, scale, rx, ry, h, belly, foot, dots, ears=False):
    rim_y = rim_y * scale
    h = h * scale
    rx *= scale; ry *= scale; belly *= scale; foot *= scale
    # 그림자
    d.ellipse([cx - belly * 0.95, rim_y + h - 6, cx + belly * 0.95, rim_y + h + 16], fill=(196, 176, 142))
    left, right = jar_points(cx, rim_y, rx, ry, h, belly, foot)
    poly = left + right[::-1]
    d.polygon(poly, fill=(138, 78, 43), outline=INK)
    d.line(poly + [poly[0]], fill=INK, width=8, joint="curve")
    # 옹기 광택
    d.line([(cx - belly * 0.6, rim_y + h * 0.3), (cx - belly * 0.75, rim_y + h * 0.52)], fill=(180, 112, 66), width=10)
    # 점 문양
    dy = rim_y + h * 0.56
    gap = 22 * scale
    for i in range(dots):
        ox = cx + (i - (dots - 1) / 2) * gap
        r = 8 * scale
        d.ellipse([ox - r, dy - r, ox + r, dy + r], fill=CREAM, outline=INK, width=3)
    # 귀 고리
    if ears:
        for ex in (cx - 33 * scale, cx + 33 * scale):
            ey = rim_y + 18 * scale
            d.ellipse([ex - 13 * scale, ey - 13 * scale, ex + 13 * scale, ey + 13 * scale], fill=CLAY, outline=INK, width=5)
            d.ellipse([ex - 8 * scale, ey - 8 * scale, ex + 8 * scale, ey + 8 * scale], fill=DARK, outline=INK, width=3)
    # 입구
    d.ellipse([cx - rx - 8, rim_y - ry - 6, cx + rx + 8, rim_y + ry + 6], fill=CLAY, outline=INK, width=5)
    d.ellipse([cx - rx + 4, rim_y - ry + 3, cx + rx - 4, rim_y + ry - 3], fill=DARK)


img = Image.new("RGB", (W, H), PAPER)
d = ImageDraw.Draw(img)

# 한지 결
rnd = random.Random(20270101)
for _ in range(520):
    x = rnd.randrange(W); y = rnd.randrange(H); ln = rnd.randrange(8, 28)
    c = (150 + rnd.randrange(40), 120 + rnd.randrange(40), 70 + rnd.randrange(40))
    d.line([(x, y), (x + ln, y + rnd.randrange(-3, 4))], fill=c, width=1)

# 단청 삼색 상단 띠
d.rectangle([0, 0, W // 3, 24], fill=RED)
d.rectangle([W // 3, 0, W * 2 // 3, 24], fill=GREEN)
d.rectangle([W * 2 // 3, 0, W, 24], fill=OCHRE)

# 테두리
d.rounded_rectangle([28, 44, W - 28, H - 28], radius=28, outline=INK, width=5)
d.rounded_rectangle([44, 60, W - 44, H - 44], radius=20, outline=(190, 175, 150), width=2)

# ---- 오른쪽 그림: 항아리 3개 + 화살 궤적 ----
scale = 0.78
base_x = 800
ox = 520
# 궤적 점선 (왼쪽 아래 → 먼 항아리 입구)
for i in range(14):
    t = i / 13.0
    px = 600 + t * 380
    py = 560 - math.sin(t * math.pi * 0.78) * 330 - t * 60
    d.ellipse([px - 6, py - 6, px + 6, py + 6], fill=GREEN if i < 13 else RED)

# 먼 항아리 (뒤) → 가운데 → 가까운
draw_jar(d, ox + 520 * scale, 524, scale, 16, 6, 60, 29, 15.1, 3, ears=True)
draw_jar(d, ox + 330 * scale, 566, scale, 20, 7, 72, 36, 18.7, 2)
draw_jar(d, ox + 110 * scale, 610, scale, 24, 8, 84, 44, 22.9, 1)

# 날아가는 화살 (촉이 오른쪽 위)
tx, ty = ox + 400 * scale, 210
ang = math.radians(-52)
ca, sa = math.cos(ang), math.sin(ang)
nx, ny = -sa, ca
L = 190
tail = (tx - ca * L, ty - sa * L)
d.line([tail, (tx - ca * 16, ty - sa * 16)], fill=INK, width=11)
d.line([tail, (tx - ca * 16, ty - sa * 16)], fill=OCHRE, width=4)
# 촉
d.polygon([(tx, ty), (tx - ca * 30 + nx * 11, ty - sa * 30 + ny * 11), (tx - ca * 30 - nx * 11, ty - sa * 30 - ny * 11)], fill=CLAY, outline=INK)
# 깃살
for k, col in ((0, RED), (14, GREEN), (28, OCHRE)):
    bx, by = tail[0] + ca * (k + 12), tail[1] + sa * (k + 12)
    d.line([(bx, by), (bx - ca * 26 + nx * 20, by - sa * 26 + ny * 20)], fill=col, width=8)
    d.line([(bx, by), (bx - ca * 26 - nx * 20, by - sa * 26 - ny * 20)], fill=col, width=8)

# ---- 왼쪽 글자 ----
d.text((92, 96), "PLAY.HANCUM.COM · 전통놀이 아케이드", font=font(SANS, 30), fill=MUTED)
bold_text(d, (86, 140), "한 발 투호", font(SERIF, 132), INK, sw=3)
bold_text(d, (92, 310), "화살을 당겨 놓아 항아리에 쏙", font(SANS, 46), RED, sw=1)
bold_text(d, (92, 374), "가까움 1점 · 가운데 2점 · 먼 항아리 3점 · 귀에 걸리면 8점", font(SANS, 30), INK, sw=1)
d.text((92, 432), "열 발의 승부 · 바람을 읽고 던져라 · 로그인 없이 바로 한 판", font=font(SANS, 26), fill=MUTED)

# 모드 칩 4개
chips = ["한 판 10발", "오늘의 투호", "바람의 날", "연습 무풍"]
x = 92
for i, c in enumerate(chips):
    f = font(SANS, 28)
    tw = d.textlength(c, font=f)
    col = [RED, (138, 94, 16), GREEN, MUTED][i]
    d.rounded_rectangle([x, 496, x + tw + 40, 552], radius=28, fill=col)
    d.text((x + 20, 524), c, font=f, fill=CREAM, anchor="lm")
    x += tw + 40 + 12

os.makedirs(os.path.dirname(OUT), exist_ok=True)
img.save(OUT, "PNG", optimize=True)
print("saved", OUT, img.size, os.path.getsize(OUT), "bytes")
