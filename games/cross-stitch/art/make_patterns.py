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
]

MASK_TOL = 55.0        # 가장자리 배경색과 이 정도로 비슷하면 배경으로 본다
MASK_MIN_FRAC = 0.05   # 이보다 적게 지워지면 그림 모양이 되지 않는다 — 네모 유지
MASK_MAX_FRAC = 0.58   # 이보다 많이 지워지면 그림이 사라진다 — 네모 유지
MASK_KEEP_FRAC = 0.03  # 배경 위에 떠 있는 이 비율보다 작은 조각은 지운다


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


def mask_background(px, n, rgb_of):
    """도안 가장자리와 이어진 배경을 빈 칸(-1)으로 만든다.

    가장자리에서 4방향으로 번지며 배경색과 비슷한 칸만 지운다. 그래서
    고양이 흰 털·소녀 눈처럼 안쪽에 갇힌 밝은 색은 그대로 실로 놓을 수 있다.
    """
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
    q = [i for i in border if same_ish(rgb_of(px[i]), bgc)]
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
                if not seen[ni] and same_ish(rgb_of(px[ni]), bgc):
                    seen[ni] = True
                    q.append(ni)

    frac = sum(1 for v in out if v < 0) / float(n * n)
    if frac < MASK_MIN_FRAC or frac > MASK_MAX_FRAC:
        return px, 0.0, '배경 비율 %.0f%% — 네모 유지' % (frac * 100)

    # 배경색과 비슷한 잔점(도트 무늬·얼룩)은 함께 지운다
    for _ in range(4):
        changed = False
        for v, cells in components(out, n):
            if v < 0 or len(cells) > 10:
                continue
            if all(same_ish(rgb_of(out[c]), bgc, MASK_TOL * 1.7) for c in cells):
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


def build(spec):
    pid, name, emoji, theme, diff, n, ncolors, want_mask = spec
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
        px, frac, mask_note = mask_background(px, n, rgb_of)
    else:
        mask_note = '풍경 도안 — 네모 유지'

    # 그림에 꼭 맞게 바깥 빈 줄을 잘라 낸다
    px, w, h = crop_to_content(px, n, n)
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
    return {'id': pid, 'name': name, 'emoji': emoji, 'theme': theme,
            'difficulty': diff, 'w': w, 'h': h, 'total': total,
            'colors': colors, 'grid': grid, 'sig': sig}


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
    pats = [build(s) for s in SPECS]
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


if __name__ == '__main__':
    main()
