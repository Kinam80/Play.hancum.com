#!/usr/bin/env python3
"""문방구 뽑기방 OG 이미지(1200×630) 생성 — 외부 이미지 0, PIL 도형·글자만 사용

사용: python3 games/ppopgi/tools/make_og.py
"""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), "assets", "og-ppopgi.png")
SANS = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"

W, H = 1200, 630
PAPER = (255, 248, 230)
INK = (42, 33, 24)
TEAL = (47, 143, 131)
TEAL_D = (31, 101, 92)
RED = (210, 69, 47)
OCHRE = (226, 169, 59)
CREAM = (255, 248, 230)
MUTED = (107, 92, 73)
SKY = (207, 232, 228)
DARK = (58, 42, 32)


def font(size):
    return ImageFont.truetype(SANS, size)


def text_bold(d, xy, s, f, fill, anchor="la", sw=2, stroke=None):
    d.text(xy, s, font=f, fill=fill, anchor=anchor, stroke_width=sw, stroke_fill=stroke or fill)


def rr(d, box, r, fill=None, outline=None, width=1):
    d.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=width)


def prize(d, kind, cx, cy, r):
    """카드·게임과 같은 다섯 상품 그림(간단 도형)"""
    lw = max(3, int(r * 0.1))
    if kind == "marbles":
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(234, 214, 168), outline=INK, width=lw)
        for i, c in enumerate([TEAL, RED, OCHRE]):
            mx = cx + (i - 1) * int(r * 0.5)
            my = cy + (-int(r * 0.08) if i == 1 else int(r * 0.2))
            mr = int(r * 0.34)
            d.ellipse([mx - mr, my - mr, mx + mr, my + mr], fill=c, outline=INK, width=max(2, lw - 2))
    elif kind == "ttakji":
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(242, 227, 192), outline=INK, width=lw)
        s = int(r * 0.9)
        rr(d, [cx - int(r * 0.5), cy - int(r * 0.3), cx - int(r * 0.5) + s, cy - int(r * 0.3) + s], 8, RED, INK, max(2, lw - 2))
        rr(d, [cx - int(r * 0.1), cy - int(r * 0.6), cx - int(r * 0.1) + s, cy - int(r * 0.6) + s], 8, OCHRE, INK, max(2, lw - 2))
    elif kind == "eraser":
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(225, 241, 238), outline=INK, width=lw)
        rr(d, [cx - int(r * 0.72), cy - int(r * 0.48), cx + int(r * 0.72), cy + int(r * 0.5)], int(r * 0.18), (255, 253, 245), INK, max(2, lw - 2))
        d.rectangle([cx - int(r * 0.72), cy - int(r * 0.12), cx + int(r * 0.72), cy + int(r * 0.15)], fill=TEAL)
    elif kind == "plush":
        for sx in (-1, 1):
            d.ellipse([cx + sx * int(r * 0.62) - int(r * 0.36), cy - int(r * 0.6) - int(r * 0.36),
                       cx + sx * int(r * 0.62) + int(r * 0.36), cy - int(r * 0.6) + int(r * 0.36)], fill=(185, 121, 63), outline=INK, width=max(2, lw - 2))
        d.ellipse([cx - int(r * 0.82), cy - int(r * 0.82), cx + int(r * 0.82), cy + int(r * 0.82)], fill=(201, 138, 75), outline=INK, width=lw)
        d.ellipse([cx - int(r * 0.35), cy - int(r * 0.02), cx + int(r * 0.35), cy + int(r * 0.56)], fill=(242, 221, 184), outline=INK, width=max(2, lw - 2))
        for sx in (-1, 1):
            ex = cx + sx * int(r * 0.3)
            d.ellipse([ex - int(r * 0.11), cy - int(r * 0.27), ex + int(r * 0.11), cy - int(r * 0.05)], fill=INK)
    else:  # robot
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(217, 231, 228), outline=INK, width=lw)
        d.line([cx, cy - int(r * 0.62), cx, cy - int(r * 0.9)], fill=INK, width=max(2, lw - 2))
        d.ellipse([cx - int(r * 0.12), cy - int(r * 0.95) - int(r * 0.12), cx + int(r * 0.12), cy - int(r * 0.95) + int(r * 0.12)], fill=RED, outline=INK, width=2)
        rr(d, [cx - int(r * 0.6), cy - int(r * 0.52), cx + int(r * 0.6), cy + int(r * 0.48)], int(r * 0.16), (159, 199, 193), INK, lw)
        rr(d, [cx - int(r * 0.42), cy - int(r * 0.3), cx - int(r * 0.12), cy - int(r * 0.06)], 3, INK, INK, 1)
        rr(d, [cx + int(r * 0.12), cy - int(r * 0.3), cx + int(r * 0.42), cy - int(r * 0.06)], 3, INK, INK, 1)
        d.ellipse([cx + int(r * 0.74) - int(r * 0.28), cy - int(r * 0.06) - int(r * 0.28), cx + int(r * 0.74) + int(r * 0.28), cy - int(r * 0.06) + int(r * 0.28)], outline=OCHRE, width=max(3, lw))


def main():
    img = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(img)

    # 상단 띠 (청록 · 노랑 · 빨강)
    d.rectangle([0, 0, W // 3, 18], fill=TEAL)
    d.rectangle([W // 3, 0, 2 * W // 3, 18], fill=OCHRE)
    d.rectangle([2 * W // 3, 0, W, 18], fill=RED)

    # 왼쪽: 로고 · 부제 · 문구
    text_bold(d, (64, 96), "문방구 뽑기방", font(92), INK, "la", 3)
    text_bold(d, (68, 206), "동전 5개 · 진열장 5칸", font(44), TEAL_D, "la", 2)
    text_bold(d, (68, 286), "집게를 상품 위에 맞추고,", font(38), INK, "la", 2)
    text_bold(d, (68, 340), "잡히면 박자에 맞춰 꽉!", font(38), RED, "la", 2)
    # 특징 배지
    badges = [("동전 5개", TEAL_D), ("박자 꽉!", RED), ("150점 만점", (138, 94, 16))]
    bx = 68
    for s, c in badges:
        f = font(30)
        w = int(d.textlength(s, font=f)) + 44
        rr(d, [bx, 424, bx + w, 480], 28, c, INK, 3)
        text_bold(d, (bx + w // 2, 452), s, f, CREAM, "mm", 1)
        bx += w + 14
    text_bold(d, (68, 540), "play.hancum.com/games/ppopgi/", font(34), MUTED, "la", 2)

    # 오른쪽: 뽑기 기계
    mx0, my0, mx1, my1 = 720, 88, 1140, 560
    # 간판
    rr(d, [mx0 + 40, my0, mx1 - 40, my0 + 62], 14, TEAL, INK, 6)
    text_bold(d, ((mx0 + mx1) // 2, my0 + 32), "문방구 뽑기방", font(34), CREAM, "mm", 2)
    for i in range(6):
        bxx = mx0 + 76 + i * 47
        d.ellipse([bxx - 6, my0 + 8, bxx + 6, my0 + 20], fill=CREAM if i % 2 else OCHRE, outline=INK, width=2)
    # 유리
    gx0, gy0, gx1, gy1 = mx0 + 16, my0 + 76, mx1 - 16, my1 - 40
    rr(d, [gx0, gy0, gx1, gy1], 18, SKY, INK, 7)
    # 반사
    d.polygon([(gx0 + 70, gy0), (gx0 + 130, gy0), (gx0 + 30, gy1), (gx0 - 30, gy1)], fill=(236, 247, 245))
    # 레일 + 집게
    rail = gy0 + 26
    d.line([gx0 + 22, rail, gx1 - 22, rail], fill=INK, width=10)
    cx = gx0 + 190
    rr(d, [cx - 30, rail - 6, cx + 30, rail + 26], 8, OCHRE, INK, 5)
    d.line([cx, rail + 26, cx, rail + 76], fill=INK, width=6)
    dip = gy1 - 150
    d.line([cx, rail + 30, cx, dip], fill=INK, width=10)
    d.rectangle([cx - 26, dip - 18, cx + 26, dip - 2], fill=INK)
    # 잡힌 곰인형
    prize(d, "plush", cx, dip + 42, 40)
    for sx in (-1, 1):
        d.arc([cx + sx * 44 - 26, dip + 10, cx + sx * 44 + 26, dip + 86], 180 if sx < 0 else 270, 360 if sx < 0 else 90, fill=INK, width=7)
    # 바닥 상품 + 출구
    floor = gy1 - 4
    rr(d, [gx0 + 16, floor - 62, gx0 + 76, floor], 8, DARK, INK, 5)
    text_bold(d, (gx0 + 46, floor - 28), "출구", font(20), CREAM, "mm", 1)
    prize(d, "robot", gx0 + 122, floor - 34, 30)
    prize(d, "eraser", gx0 + 196, floor - 28, 26)
    prize(d, "ttakji", gx0 + 262, floor - 26, 24)
    prize(d, "marbles", gx0 + 318, floor - 22, 22)
    d.line([gx0 + 8, floor, gx1 - 8, floor], fill=INK, width=6)
    # 기둥
    rr(d, [mx0, my0 + 66, mx0 + 16, my1 - 34], 6, OCHRE, INK, 5)
    rr(d, [mx1 - 16, my0 + 66, mx1, my1 - 34], 6, OCHRE, INK, 5)
    # 받침
    rr(d, [mx0 + 40, my1 - 40, mx1 - 40, my1], 10, OCHRE, INK, 5)

    img.save(OUT, "PNG", optimize=True)
    print("saved", OUT, os.path.getsize(OUT), "bytes", img.size)


if __name__ == "__main__":
    main()
