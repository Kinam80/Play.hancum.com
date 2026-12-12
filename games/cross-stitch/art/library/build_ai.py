#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build cross-stitch patterns from the illustrated (3x3 grid) sources."""
import hashlib, json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pipeline as PL
from pipeline import (color_gap, color_dist, hue_name, components, solid_components,
                      empty_components, touches_border, content_bbox, crop_to_content,
                      merge_specks, fill_pinholes, prune_fragments, bridge_gaps, CHARS, thumb)


def flood_outside(arr, bg, tol):
    """pixels connected to the cell border that match the cloth colour"""
    h, w, _ = arr.shape
    like = np.sqrt(((arr - bg) ** 2).sum(axis=2)) <= tol
    out = np.zeros((h, w), bool)
    stack = []
    for x in range(w):
        for y in (0, h - 1):
            if like[y, x]:
                stack.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if like[y, x]:
                stack.append((y, x))
    while stack:
        y, x = stack.pop()
        if out[y, x] or not like[y, x]:
            continue
        out[y, x] = True
        if y > 0: stack.append((y - 1, x))
        if y < h - 1: stack.append((y + 1, x))
        if x > 0: stack.append((y, x - 1))
        if x < w - 1: stack.append((y, x + 1))
    return out


def enclosed_holes(arr, bg, outside, tol=12.0, lo=0.012, hi=0.09):
    """cloth-coloured pockets fully inside the subject (donut hole, mug handle, …)"""
    h, w, _ = arr.shape
    like = np.sqrt(((arr - bg) ** 2).sum(axis=2)) <= tol
    like &= ~outside
    seen = np.zeros((h, w), bool)
    kill = np.zeros((h, w), bool)
    for y in range(h):
        for x in range(w):
            if not like[y, x] or seen[y, x]:
                continue
            comp = [(y, x)]
            seen[y, x] = True
            q = [(y, x)]
            border = False
            while q:
                cy, cx = q.pop()
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = cy + dy, cx + dx
                    if not (0 <= ny < h and 0 <= nx < w):
                        border = True
                        continue
                    if like[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        comp.append((ny, nx))
                        q.append((ny, nx))
            frac = len(comp) / float(h * w)
            if border or not (lo <= frac <= hi):
                continue
            ys = [c[0] for c in comp]; xs = [c[1] for c in comp]
            reg = arr[ys, xs]
            if float(reg.std()) > 3.0:
                continue
            for cy, cx in comp:
                kill[cy, cx] = True
    return kill


def keep_centre_components(alpha, frac=0.30, min_area=0.02):
    """drop fragments of neighbouring icons that crept in at the cell edges"""
    h, w = alpha.shape
    seen = np.zeros((h, w), bool)
    keep = np.zeros((h, w), bool)
    comps = []
    for y0 in range(h):
        row = alpha[y0]
        for x0 in np.where(row & ~seen[y0])[0]:
            if seen[y0, x0] or not alpha[y0, x0]:
                continue
            comp = [(y0, int(x0))]
            seen[y0, x0] = True
            q = [(y0, int(x0))]
            while q:
                cy, cx = q.pop()
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < h and 0 <= nx < w and alpha[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        comp.append((ny, nx))
                        q.append((ny, nx))
            ys = [c[0] for c in comp]; xs = [c[1] for c in comp]
            comps.append((comp, (min(xs), min(ys), max(xs), max(ys)), len(comp)))
    if not comps:
        return keep
    biggest = max(c[2] for c in comps)
    for comp, (x0, y0, x1, y1), area in comps:
        cx = ((x0 + x1) * 0.5) / w
        cy = ((y0 + y1) * 0.5) / h
        near = abs(cx - 0.5) < frac and abs(cy - 0.5) < frac
        if near or area > 0.35 * biggest or area / float(h * w) > 0.10:
            for c in comp:
                keep[c] = True
    return keep


def palette_from_hist(pix, k, min_frac=0.0035, merge=18.0):
    """palette from the most used colours of the artwork (flat art → exact fills)"""
    q = (pix // 8).astype(np.int32)
    key = q[:, 0] * 4096 + q[:, 1] * 64 + q[:, 2]
    uniq, inv, cnt = np.unique(key, return_inverse=True, return_counts=True)
    sums = np.zeros((len(uniq), 3), np.float32)
    for c in range(3):
        sums[:, c] = np.bincount(inv, weights=pix[:, c], minlength=len(uniq))
    mean = sums / np.maximum(cnt[:, None], 1)
    order = np.argsort(-cnt)
    thr = max(12, int(min_frac * len(pix)))
    buckets = []
    for i in order:
        if cnt[i] < thr:
            break
        c = mean[i]
        hit = None
        for j, b in enumerate(buckets):
            if color_gap(c, b['c']) < merge:
                hit = j
                break
        if hit is None:
            buckets.append({'c': c, 'n': int(cnt[i])})
        else:
            b = buckets[hit]
            t = b['n'] / float(b['n'] + cnt[i])
            b['c'] = b['c'] * t + c * (1 - t)
            b['n'] += int(cnt[i])
    buckets.sort(key=lambda b: -b['n'])
    return [(float(b['c'][0]), float(b['c'][1]), float(b['c'][2])) for b in buckets[:k]]


def greedy_palette(cellcol, cellcov, k, bg, min_gap=11.5):
    """distinct palette: most used cell colour first, then the farthest distinct one"""
    idx = np.where(cellcov >= (0.24 if k > 0 else 0.0))[0]
    if not len(idx):
        idx = np.arange(len(cellcol))
    cols = cellcol[idx]
    # merge cells that look the same, weighted by cell count
    groups = []
    order = np.argsort(-cellcov[idx])
    for i in order:
        c = cols[i]
        hit = None
        for g in groups:
            if color_gap(c, g['c']) < min_gap:
                hit = g
                break
        if hit is None:
            groups.append({'c': c.astype(np.float32), 'n': 0, 'sum': np.zeros(3, np.float32)})
            hit = groups[-1]
        w = 1.0
        hit['n'] += w
        hit['sum'] += c * w
    for g in groups:
        g['c'] = g['sum'] / max(1e-6, g['n'])
    groups.sort(key=lambda g: -g['n'])
    return [(float(g['c'][0]), float(g['c'][1]), float(g['c'][2])) for g in groups[:k]]


def build(spec, src, verbose=False):
    pid, name, emoji, theme, diff, n, ncolors, masked = spec
    im = Image.open(src).convert('RGB')
    arr = np.asarray(im).astype(np.float32)
    h, w, _ = arr.shape
    edge = np.concatenate([arr[0], arr[-1], arr[:, 0], arr[:, -1]])
    bg = np.median(edge, axis=0)

    if masked:
        outside = flood_outside(arr, bg, 13.0)
        holes = enclosed_holes(arr, bg, outside)
        alpha = ~(outside | holes)
        alpha = keep_centre_components(alpha)
        ys, xs = np.where(alpha)
    else:
        # full-frame scene: keep the exact cell (the split left 14% of a neighbour around it)
        inset = int(round(w * 0.14 / 1.28))
        arr = arr[inset:h - inset, inset:w - inset]
        h, w, _ = arr.shape
        alpha = np.ones((h, w), bool)
        ys, xs = np.where(np.ones((h, w), bool))

    # crop the subject with a little cloth around it, then a square
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    pad = int(max(y1 - y0, x1 - x0) * 0.04)
    y0, y1 = max(0, y0 - pad), min(h - 1, y1 + pad)
    x0, x1 = max(0, x0 - pad), min(w - 1, x1 + pad)
    cw, ch = x1 - x0 + 1, y1 - y0 + 1
    side = int(max(cw, ch) * 1.04)
    canvas = np.zeros((side, side, 3), np.float32); canvas[:, :] = bg
    m = np.zeros((side, side), np.float32)
    ox, oy = (side - cw) // 2, (side - ch) // 2
    canvas[oy:oy + ch, ox:ox + cw] = arr[y0:y1 + 1, x0:x1 + 1]
    m[oy:oy + ch, ox:ox + cw] = alpha[y0:y1 + 1, x0:x1 + 1]



    # per-cell coverage + the cell's own colour (median keeps lines crisp)
    ma = Image.fromarray((m * 255).astype(np.uint8), 'L')
    sa = np.asarray(ma.resize((n, n), Image.BOX)).astype(np.float32) / 255.0
    cellcol = np.zeros((n * n, 3), np.float32)
    cellcov = sa.reshape(-1)
    cell = side // n
    for gy in range(n):
        for gx in range(n):
            blk = canvas[gy * cell:(gy + 1) * cell, gx * cell:(gx + 1) * cell].reshape(-1, 3)
            mb = m[gy * cell:(gy + 1) * cell, gx * cell:(gx + 1) * cell].reshape(-1)
            sel = blk[mb > 0.5]
            if len(sel):
                # cells on the silhouette edge take the darker part of their pixels
                # so the outline survives the downsample instead of fading to a halo
                lum = sel[:, 0] * 0.3 + sel[:, 1] * 0.55 + sel[:, 2] * 0.15
                dark = sel[lum <= np.percentile(lum, 35)]
                edge_zone = (gy in (0, n - 1) or gx in (0, n - 1) or
                             cellcov[gy * n + gx] < 0.85)
                if edge_zone and len(dark):
                    cellcol[gy * n + gx] = np.median(dark, axis=0)
                else:
                    cellcol[gy * n + gx] = sel.mean(axis=0)
            else:
                cellcol[gy * n + gx] = bg

    # palette: distinct colours, greedily chosen from the most used cell colours
    pal = greedy_palette(cellcol, cellcov, int(ncolors), bg)
    P = np.array(pal, dtype=np.float32)

    def rgb_of(i):
        return tuple(int(round(v)) for v in pal[i])

    px = []
    for i in range(n * n):
        if masked and cellcov[i] < 0.24:
            px.append(-1)
            continue
        c = cellcol[i]
        d = (2 * (c[0] - P[:, 0]) ** 2 + 4 * (c[1] - P[:, 1]) ** 2 + 3 * (c[2] - P[:, 2]) ** 2)
        px.append(int(d.argmin()))

    def rgb_of(i):
        return tuple(int(round(v)) for v in pal[i])

    if masked:
        px = fill_pinholes(px, n, 5)
        px = prune_fragments(px, n, 0.10, 8)
    px = merge_specks(px, n, rgb_of, 2, 34.0)
    px = bridge_gaps(px, n, rgb_of, 60.0)
    px = fill_pinholes(px, n, 5)
    px = merge_specks(px, n, rgb_of, 2, 26.0)

    counts = {}
    for v in px:
        if v >= 0:
            counts[v] = counts.get(v, 0) + 1
    if not counts:
        raise SystemExit(pid + ': empty pattern')
    keep = [v for v, c in counts.items() if c >= 7]
    if len(keep) < 8:
        keep = [v for v, _ in sorted(counts.items(), key=lambda kv: -kv[1])[:8]]
    for v in [v for v in counts if v not in keep]:
        best = min(keep, key=lambda k: color_dist(rgb_of(v), rgb_of(k)))
        for j, cur in enumerate(px):
            if cur == v:
                px[j] = best

    if masked:
        # a clean one-cell contour around the silhouette — the illustrated contours are
        # thinner than a stitch, so the pattern gets its own sewing outline
        ink = len(pal)
        pal = list(pal) + [(47.0, 36.0, 28.0)]
        grow = list(px)
        for y in range(n):
            for x in range(n):
                i = y * n + x
                if px[i] >= 0:
                    continue
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < n and 0 <= nx < n and px[ny * n + nx] >= 0:
                        grow[i] = ink
                        break
        px = grow

    bbox = content_bbox(px, n, n)
    full = px
    px, ww, hh = crop_to_content(px, n, n)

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
    out = {'id': pid, 'name': name, 'emoji': emoji, 'theme': theme, 'difficulty': diff,
           'w': ww, 'h': hh, 'total': total, 'colors': colors, 'grid': grid, 'sig': sig}
    out['_canvas'] = (canvas, m, bbox)
    out['_px'] = px
    out['_n'] = n
    return out
