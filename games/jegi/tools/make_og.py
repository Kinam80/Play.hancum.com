#!/usr/bin/env python3
"""골목 제기왕 OG 이미지(1200×630) 생성 — 외부 이미지 0, PIL 도형·글자만 사용

사용: python3 games/jegi/tools/make_og.py
"""
import math, os, random
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), "assets", "og-jegi.png")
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


def font(path, size):
    return ImageFont.truetype(path, size)


def bold_text(d, xy, text, f, fill, anchor="la", sw=2, stroke=None):
    d.text(xy, text, font=f, fill=fill, anchor=anchor, stroke_width=sw, stroke_fill=stroke or fill)


img = Image.new("RGB", (W, H), PAPER)
d = ImageDraw.Draw(img)

# 한지 결
rnd = random.Random(20261230)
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

# ---- 오른쪽 그림: 제기 + 신발 ----
cx, cy = 950, 250
# 운동 궤적 점선
for i in range(11):
    t = i / 10.0
    px = 690 + t * 190
    py = 430 - math.sin(t * math.pi) * 150
    d.ellipse([px - 4, py - 4, px + 4, py + 4], fill=GREEN)

# 제기 끈 5가닥
strips = [(-0.55, 92, RED), (-0.28, 112, GREEN), (0.0, 128, OCHRE), (0.28, 112, RED), (0.55, 92, GREEN)]
for ang, ln, col in strips:
    ex = cx + math.sin(ang) * ln
    ey = cy - 22 - math.cos(ang) * ln
    mx = cx + math.sin(ang) * ln * 0.5 + 8
    my = cy - 22 - math.cos(ang) * ln * 0.55
    d.line([(cx, cy - 22), (mx, my), (ex, ey)], fill=INK, width=20, joint="curve")
for ang, ln, col in strips:
    ex = cx + math.sin(ang) * ln
    ey = cy - 22 - math.cos(ang) * ln
    mx = cx + math.sin(ang) * ln * 0.5 + 8
    my = cy - 22 - math.cos(ang) * ln * 0.55
    d.line([(cx, cy - 22), (mx, my), (ex, ey)], fill=col, width=12, joint="curve")

# 엽전 동전
r = 50
d.ellipse([cx - r, cy - r + 10, cx + r, cy + r + 10], fill=OCHRE, outline=INK, width=9)
d.ellipse([cx - 34, cy - 24, cx + 34, cy + 44], outline=(180, 130, 40), width=4)
d.rectangle([cx - 13, cy - 2, cx + 13, cy + 24], fill=INK)

# 신발 (오른쪽 아래)
sx, sy = 960, 565
# 밑창
d.rounded_rectangle([sx - 170, sy - 14, sx + 170, sy + 26], radius=16, fill=INK)
d.rounded_rectangle([sx - 150, sy - 8, sx + 150, sy + 6], radius=6, fill=CREAM)
# 갑피
upper = [(sx - 150, sy - 14), (sx - 120, sy - 110), (sx - 56, sy - 138), (sx - 8, sy - 82),
         (sx + 60, sy - 72), (sx + 150, sy - 26), (sx + 160, sy - 4), (sx - 150, sy - 4)]
d.polygon(upper, fill=CREAM, outline=INK)
d.line(upper + [upper[0]], fill=INK, width=9, joint="curve")
# 줄무늬
d.line([(sx - 76, sy - 100), (sx - 18, sy - 24)], fill=RED, width=16)
d.line([(sx - 26, sy - 108), (sx + 36, sy - 28)], fill=GREEN, width=16)
# 끈
d.line([(sx - 8, sy - 84), (sx + 30, sy - 96)], fill=INK, width=7)
d.line([(sx + 10, sy - 70), (sx + 52, sy - 82)], fill=INK, width=7)

# ---- 왼쪽 글자 ----
d.text((92, 96), "PLAY.HANCUM.COM · 60초 제기차기", font=font(SANS, 30), fill=MUTED)
bold_text(d, (86, 142), "골목 제기왕", font(SERIF, 122), INK, sw=3)
bold_text(d, (92, 300), "제기가 신발 위로 내려오면 탭!", font(SANS, 46), RED, sw=1)
bold_text(d, (92, 366), "떨어뜨리면 끝 — 60초 안에 몇 개 찰 수 있나", font(SANS, 34), INK, sw=1)
d.text((92, 426), "로그인 없이 바로 한 판 · 무료 · 모바일 웹", font=font(SANS, 28), fill=MUTED)

# 모드 칩 3개
chips = ["한 판 60초", "헐랭이", "오늘의 제기"]
x = 92
for i, c in enumerate(chips):
    f = font(SANS, 30)
    tw = d.textlength(c, font=f)
    col = [GREEN, RED, (138, 94, 16)][i]
    d.rounded_rectangle([x, 496, x + tw + 44, 556], radius=30, fill=col)
    d.text((x + 22, 526), c, font=f, fill=CREAM, anchor="lm")
    x += tw + 44 + 16

os.makedirs(os.path.dirname(OUT), exist_ok=True)
img.save(OUT, "PNG", optimize=True)
print("saved", OUT, img.size, os.path.getsize(OUT), "bytes")
