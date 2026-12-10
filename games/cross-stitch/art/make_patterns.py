#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Generate patterns.js from the illustrated pixel-art sources.

각 도안의 원화(cs-art/*.png)를 목표 칸 수로 줄이고 팔레트로 정리해
십자수 도안(grid + colors)으로 바꾼다. gen.py 와 같은 출력 형식을 쓴다.
"""
import colorsys, hashlib, json, os, sys
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'source')      # 도안 원화 (480px)
GAME = os.path.dirname(HERE)           # games/cross-stitch
PREVIEW = os.path.join(HERE, 'preview')
CHARS = '0123456789abcdefghijklmnopqrstuvwxyz'

# id, 파일, 이름, 이모지, 주제, 난이도, 칸 수, 색 수
SPECS = [
    ('cat',        '귀여운 고양이',   '🐱', '동물', '쉬움',  40, 30),
    ('tulip',      '봄의 튤립',       '🌷', '꽃',   '쉬움',  40, 30),
    ('strawberry', '딸기 바구니',     '🍓', '음식', '쉬움',  40, 28),
    ('butterfly',  '나비와 정원',     '🦋', '동물', '보통',  42, 32),
    ('sunflower',  '해바라기',        '🌻', '꽃',   '보통',  42, 30),
    ('brunch',     '브런치 타임',     '🍳', '음식', '보통',  42, 32),
    ('camera',     '빈티지 카메라',   '📷', '사물', '보통',  40, 28),
    ('girl',       '리본 소녀',       '🎀', '사람', '보통',  42, 32),
    ('nightsky',   '별빛 호수',       '🌙', '풍경', '어려움', 44, 34),
]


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


def build(spec):
    pid, name, emoji, theme, diff, n, ncolors = spec
    src = os.path.join(SRC, pid + '.jpg')
    if not os.path.exists(src):
        src = os.path.join(SRC, pid + '.png')
    im = Image.open(src).convert('RGB')
    im = im.filter(ImageFilter.GaussianBlur(1.2))          # 천 결 노이즈 제거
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

    # 적게 쓰인 색부터 번호를 매긴다 (빨리 끝나는 색부터 손대도록)
    order = sorted(counts.keys(), key=lambda i: (counts[i], i))
    num = {c: k + 1 for k, c in enumerate(order)}
    colors = []
    for i in order:
        r, g, b = rgb_of(i)
        colors.append({'hex': '#%02x%02x%02x' % (r, g, b), 'name': hue_name(r, g, b),
                       'count': counts[i]})
    grid = ''.join(CHARS[num[v]] for v in px)
    total = sum(counts.values())
    sig = hashlib.sha1((grid + '|' + ','.join(c['hex'] for c in colors)).encode('utf-8')).hexdigest()[:10]
    return {'id': pid, 'name': name, 'emoji': emoji, 'theme': theme,
            'difficulty': diff, 'w': n, 'h': n, 'total': total,
            'colors': colors, 'grid': grid, 'sig': sig}


def render_pattern(p, path, scale=10):
    """도안을 그대로 픽셀로 그려 검토용 PNG 로 저장"""
    w, h = p['w'], p['h']
    img = Image.new('RGB', (w * scale, h * scale), (242, 246, 253))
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
    pats = [build(s) for s in SPECS]
    body = json.dumps(pats, ensure_ascii=False, separators=(',', ':'))
    js = ("/* 숫자 십자수 — 도안 데이터 (자동 생성 file: games/cross-stitch/art/make_patterns.py)\n"
          "   grid: 패턴 가로*세로, 한 글자 = 한 칸. '0' = 비어 있는 아이다 천,\n"
          "   '1'..'9','a'..'z' = colors 배열의 index+1 */\n"
          "const PATTERNS = " + body + ";\n")
    with open(os.path.join(GAME, 'patterns.js'), 'w', encoding='utf-8') as f:
        f.write(js)
    os.makedirs(PREVIEW, exist_ok=True)
    sheet(pats, os.path.join(PREVIEW, 'sheet.png'))
    for p in pats:
        render_pattern(p, os.path.join(PREVIEW, p['id'] + '.png'), scale=12)
        print(p['id'], p['w'], 'x', p['h'], len(p['colors']), 'colors', p['total'], 'stitches')


if __name__ == '__main__':
    main()
