#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Turn the flat-vector artworks into cross-stitch patterns (grid + palette + thumb)."""
import hashlib, json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import engine
from engine import BG, Art

CHARS = '0123456789abcdefghijklmnopqrstuvwxyz'
BG_ARR = np.array(BG, dtype=np.float32)


# ---------------------------------------------------------------- helpers
def color_gap(c1, c2):
    dr, dg, db = float(c1[0]) - c2[0], float(c1[1]) - c2[1], float(c1[2]) - c2[2]
    return ((2 * dr * dr + 4 * dg * dg + 3 * db * db) / 9.0) ** 0.5


def color_dist(c1, c2):
    return sum((float(c1[i]) - c2[i]) ** 2 for i in range(3)) ** 0.5


def hue_name(r, g, b):
    import colorsys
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
    if v < 0.30:
        return '진한 ' + base
    if v > 0.90 and s < 0.35:
        return '밝은 ' + base
    if s < 0.30:
        return '연한 ' + base
    return base


def components(px, n):
    seen = [False] * (n * n)
    out = []
    for i in range(n * n):
        if seen[i]:
            continue
        v = px[i]
        q = [i]; seen[i] = True; cells = []
        while q:
            c = q.pop(); cells.append(c)
            x, y = c % n, c // n
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if not (dx or dy):
                        continue
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < n and 0 <= ny < n:
                        ni = ny * n + nx
                        if not seen[ni] and px[ni] == v:
                            seen[ni] = True; q.append(ni)
        out.append((v, cells))
    return out


def solid_components(px, n):
    seen = [False] * (n * n); out = []
    for i in range(n * n):
        if seen[i] or px[i] < 0:
            continue
        comp = [i]; seen[i] = True; q = [i]
        while q:
            c = q.pop()
            x, y = c % n, c // n
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < n and 0 <= ny < n:
                    ni = ny * n + nx
                    if not seen[ni] and px[ni] >= 0:
                        seen[ni] = True; comp.append(ni); q.append(ni)
        out.append(comp)
    return out


def empty_components(px, n):
    seen = [False] * (n * n); out = []
    for i in range(n * n):
        if seen[i] or px[i] >= 0:
            continue
        comp = [i]; seen[i] = True; q = [i]
        while q:
            c = q.pop()
            x, y = c % n, c // n
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < n and 0 <= ny < n:
                    ni = ny * n + nx
                    if not seen[ni] and px[ni] < 0:
                        seen[ni] = True; comp.append(ni); q.append(ni)
        out.append(comp)
    return out


def touches_border(cells, n):
    return any(c % n in (0, n - 1) or c // n in (0, n - 1) for c in cells)


def content_bbox(px, w, h):
    xs = [i % w for i, v in enumerate(px) if v >= 0]
    ys = [i // w for i, v in enumerate(px) if v >= 0]
    if not xs:
        return 0, 0, w - 1, h - 1
    return min(xs), min(ys), max(xs), max(ys)


def crop_to_content(px, w, h):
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


def merge_specks(px, n, rgb_of, max_cells=2, tol=52.0, rounds=3):
    px = list(px)
    for _ in range(rounds):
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


def fill_pinholes(px, n, max_cells=4):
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
            f = max(vote.items(), key=lambda kv: kv[1])[0]
            for c in cells:
                px[c] = f
    return px


def prune_fragments(px, n, min_frac=0.10, min_cells=8):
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


def bridge_gaps(px, n, rgb_of, tol=80.0):
    px = list(px)
    for _ in range(2):
        size_of = {}
        for v, cells in components(px, n):
            for c in cells:
                size_of[c] = len(cells)
        changed = False
        for y in range(1, n - 1):
            for x in range(1, n - 1):
                i = y * n + x
                if size_of[i] > 2:
                    continue
                for dx, dy in ((1, 0), (0, 1), (1, 1), (1, -1)):
                    ax, ay = x - dx, y - dy
                    bx, by = x + dx, y + dy
                    if not (0 <= ax < n and 0 <= ay < n and 0 <= bx < n and 0 <= by < n):
                        continue
                    a, b = ay * n + ax, by * n + bx
                    if px[a] == px[b] and px[a] != px[i] and size_of[a] >= 4:
                        if color_dist(rgb_of(px[i]), rgb_of(px[a])) <= tol:
                            px[i] = px[a]; changed = True
                            break
        if not changed:
            break
    return px


# ------------------------------------------------------------------ build
def _kmeans(pix, k, iters=14):
    """tiny weighted k-means in weighted-RGB space (deterministic)"""
    k = int(max(4, min(k, len(pix))))
    idx = np.linspace(0, len(pix) - 1, k).astype(int)
    cent = pix[idx].copy()
    w = np.array([2.0, 4.0, 3.0], dtype=np.float32) / 9.0
    for _ in range(iters):
        d = ((pix[:, None, :] - cent[None, :, :]) ** 2 * w).sum(axis=2)
        lab = d.argmin(axis=1)
        for j in range(k):
            m = lab == j
            if m.any():
                cent[j] = pix[m].mean(axis=0)
    return cent


def build(spec):
    pid, name, emoji, theme, diff, n, ncolors, fn = spec[:8]
    masked = spec[8] if len(spec) > 8 else True
    S = 3.2
    im = engine.render(fn, n, ss=3, px=14)
    arr = np.asarray(im.convert('RGB')).astype(np.float32)
    H = arr.shape[0]
    fg = np.sqrt(((arr - BG_ARR) ** 2).sum(axis=2)) > 7.0

    # --- crop to the subject, leave a breath of cloth around it
    ys, xs = np.where(fg)
    if not len(xs):
        raise SystemExit(pid + ': nothing drawn')
    x0, x1 = xs.min(), xs.max(); y0, y1 = ys.min(), ys.max()
    cw, ch = x1 - x0 + 1, y1 - y0 + 1
    side = int(max(cw, ch) * 1.10)
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    sx0, sy0 = int(cx - side / 2), int(cy - side / 2)
    canvas = np.zeros((side, side, 3), np.float32)
    canvas[:, :] = BG_ARR
    mask = np.zeros((side, side), np.float32)
    ax0, ay0 = max(0, sx0), max(0, sy0)
    ax1, ay1 = min(H, sx0 + side), min(H, sy0 + side)
    canvas[ay0 - sy0:ay1 - sy0, ax0 - sx0:ax1 - sx0] = arr[ay0:ay1, ax0:ax1]
    mask[ay0 - sy0:ay1 - sy0, ax0 - sx0:ax1 - sx0] = fg[ay0:ay1, ax0:ax1]

    # --- palette: the flat fills the artwork actually uses (AA blends are ignored)
    flat = np.clip(np.round(canvas[mask > 0.5]), 0, 255).astype(np.int16)
    uniq, cnt = np.unique(flat, axis=0, return_counts=True)
    order = np.argsort(-cnt)
    thresh = max(20, int(0.00012 * len(flat)))
    cand = [uniq[i] for i in order if cnt[i] >= thresh]
    if not cand:
        cand = [uniq[order[0]]]
    pal = []
    for c in cand:
        hit = None
        for k, p in enumerate(pal):
            if color_gap(c, p) < 26.0:
                hit = k
                break
        if hit is None:
            pal.append((float(c[0]), float(c[1]), float(c[2])))
    # cap the palette at the requested colour count — least used colours go first
    while len(pal) > ncolors:
        use = [0] * len(pal)
        for k, p in enumerate(pal):
            use[k] = int(((flat[:, 0] - p[0]) ** 2 + (flat[:, 1] - p[1]) ** 2 +
                          (flat[:, 2] - p[2]) ** 2).sum())
        pal.pop(min(range(len(pal)), key=lambda k: use[k]))

    P = np.array(pal, dtype=np.float32)

    def nearest_arr(chunk):
        d = (2 * (chunk[:, 0:1] - P[None, :, 0]) ** 2 +
             4 * (chunk[:, 1:2] - P[None, :, 1]) ** 2 +
             3 * (chunk[:, 2:3] - P[None, :, 2]) ** 2)
        return d.argmin(axis=1)

    # every artwork pixel snaps to its flat colour; each cell takes the majority
    flatpx = canvas.reshape(-1, 3)
    lab = np.empty(flatpx.shape[0], dtype=np.int32)
    step = 200000
    for i in range(0, flatpx.shape[0], step):
        lab[i:i + step] = nearest_arr(flatpx[i:i + step])
    lab = lab.reshape(canvas.shape[0], canvas.shape[1])
    cell = canvas.shape[0] // n
    px = []
    for gy in range(n):
        for gx in range(n):
            blk = lab[gy * cell:(gy + 1) * cell, gx * cell:(gx + 1) * cell]
            mblk = mask[gy * cell:(gy + 1) * cell, gx * cell:(gx + 1) * cell]
            cover = float(mblk.mean())
            if masked and cover < 0.45:
                px.append(-1)
                continue
            filled = blk[mblk > 0.5]
            if not len(filled):
                px.append(-1)
                continue
            vals, cts = np.unique(filled, return_counts=True)
            px.append(int(vals[cts.argmax()]))

    def rgb_of(i):
        return tuple(int(round(v)) for v in pal[i])

    if masked:
        px = fill_pinholes(px, n, 4)
        px = prune_fragments(px, n, 0.08, 10)
    px = merge_specks(px, n, rgb_of, 2, 48.0)
    px = bridge_gaps(px, n, rgb_of, 72.0)
    px = fill_pinholes(px, n, 4)
    px = merge_specks(px, n, rgb_of, 2, 40.0)

    # --- keep only colours that carry weight; renumber by area
    counts = {}
    for v in px:
        if v >= 0:
            counts[v] = counts.get(v, 0) + 1
    if not counts:
        raise SystemExit(pid + ': everything removed')
    keep = [v for v, c in counts.items() if c >= 4]
    if len(keep) < max(8, int(ncolors * 0.6)):
        keep = [v for v, _ in sorted(counts.items(), key=lambda kv: -kv[1])[:max(8, int(ncolors * 0.6))]]
    for v in [v for v in counts if v not in keep]:
        best = min(keep, key=lambda k: color_dist(rgb_of(v), rgb_of(k)))
        for j, cur in enumerate(px):
            if cur == v:
                px[j] = best

    # --- crop the empty ring, then pad so the design sits on a clean grid
    bbox = content_bbox(px, n, n)
    px, w, h = crop_to_content(px, n, n)

    counts = {}
    for v in px:
        if v >= 0:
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
    out = {'id': pid, 'name': name, 'emoji': emoji, 'theme': theme,
           'difficulty': diff, 'w': w, 'h': h, 'total': total,
           'colors': colors, 'grid': grid, 'sig': sig}
    out['_canvas'] = (canvas, mask, bbox)
    out['_px'] = px
    out['_n'] = n
    return out


def thumb(p, canvas, mask, bbox, k=7):
    """high-res black & white sketch for the gallery card (same coords as the grid)"""
    side = canvas.shape[0]
    im = Image.fromarray(canvas.astype(np.uint8), 'RGB')
    w, h = p['w'], p['h']
    bx0, by0, bx1, by1 = bbox
    cell = side / float(p['_n'])
    region = (bx0 * cell, by0 * cell, (bx1 + 1) * cell, (by1 + 1) * cell)
    im = im.crop([int(round(v)) for v in region]).resize((w * k, h * k), Image.LANCZOS)
    im = im.filter(ImageFilter.GaussianBlur(1.2 * k / 6.0))
    im = ImageEnhance.Color(im).enhance(1.02)
    im = ImageEnhance.Contrast(im).enhance(1.06)
    im = im.filter(ImageFilter.UnsharpMask(radius=2 * k / 6.0, percent=130, threshold=2))
    a = np.asarray(im.convert('RGB')).astype(np.float32) / 255.0
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    y = 0.2126 * lin[:, :, 0] + 0.7152 * lin[:, :, 1] + 0.0722 * lin[:, :, 2]
    L = np.where(y > 0.008856, 116.0 * np.power(y, 1.0 / 3.0) - 16.0, 903.3 * y)
    gy, gx = np.gradient(np.asarray(im.convert('L'), dtype=np.float32))
    p2, p98 = np.percentile(L, 2.0), np.percentile(L, 98.0)
    span = max(7.0, float(p98 - p2))
    t = np.clip((L - p2) / span, 0.0, 1.0) ** 0.78
    g = 70.0 + 182.0 * t
    soft = np.asarray(Image.fromarray(np.clip(g, 0, 255).astype(np.uint8), 'L')
                      .filter(ImageFilter.GaussianBlur(1.6)), dtype=np.float32)
    g = g + 0.16 * (g - soft)
    edge = np.clip((np.hypot(gx, gy) - 8.0) / 30.0, 0.0, 1.0) ** 1.2
    g = g * (1.0 - 0.45 * edge)
    img = Image.fromarray(np.clip(g, 0, 255).astype(np.uint8), 'L')
    if any(v < 0 for v in p['_px']):
        m = Image.new('L', (w, h), 0)
        md = ImageDraw.Draw(m)
        for i, v in enumerate(p['_px']):
            if v < 0:
                md.rectangle([i % w, i // w, i % w, i // w], fill=255)
        m = m.resize((w * k, h * k), Image.NEAREST).filter(ImageFilter.GaussianBlur(k * 0.45))
        img = Image.composite(Image.new('L', (w * k, h * k), 255), img, m)
    return img


def render_pattern(p, scale=10, bg=(255, 255, 255)):
    w, h = p['w'], p['h']
    img = Image.new('RGB', (w * scale, h * scale), bg)
    d = ImageDraw.Draw(img)
    for i, ch in enumerate(p['grid']):
        nn = int(ch, 36)
        if not nn:
            continue
        col = tuple(int(p['colors'][nn - 1]['hex'][k:k + 2], 16) for k in (1, 3, 5))
        x, y = (i % w) * scale, (i // w) * scale
        d.rectangle([x, y, x + scale - 1, y + scale - 1], fill=col)
    return img
