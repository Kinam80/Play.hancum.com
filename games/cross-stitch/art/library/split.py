#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Split every 3x3 grid into nine cells and report how each subject sits in its cell."""
import json, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'src')
os.makedirs(SRC, exist_ok=True)
plan = json.load(open(os.path.join(HERE, 'grids.json'), encoding='utf-8'))

report = []
for g in plan:
    path = os.path.join(HERE, 'grids', g['grid'] + '.png')
    if not os.path.exists(path):
        continue
    im = Image.open(path).convert('RGB')
    W, H = im.size
    cw, ch = W / 3.0, H / 3.0
    for k, pid in enumerate(g['ids']):
        r, c = divmod(k, 3)
        mx, my = cw * 0.14, ch * 0.14
        cell = im.crop((max(0, int(c * cw - mx)), max(0, int(r * ch - my)),
                        min(W, int((c + 1) * cw + mx)), min(H, int((r + 1) * ch + my))))
        cell.save(os.path.join(SRC, pid + '.png'))
        a = np.asarray(cell).astype(np.float32)
        h, w, _ = a.shape
        edge = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
        bg = np.median(edge, axis=0)
        like = np.sqrt(((a - bg) ** 2).sum(axis=2)) <= 16
        fg = ~like
        # opening: drop isolated pixels
        ys, xs = np.where(fg)
        touch = None
        if len(xs):
            touch = (xs.min() < 2 or ys.min() < 2 or xs.max() > w - 3 or ys.max() > h - 3)
            fill = fg.sum() / float(w * h)
        else:
            fill = 0.0
        report.append({'id': pid, 'grid': g['grid'], 'theme': g['theme'],
                       'fill': round(float(fill), 3), 'edge': bool(touch),
                       'bg': [int(v) for v in bg]})

json.dump(report, open(os.path.join(HERE, 'cells.json'), 'w'), ensure_ascii=False, indent=1)
bad = [r for r in report if r['edge'] or r['fill'] < 0.10 or r['fill'] > 0.95]
print(len(report), 'cells;', len(bad), 'need a look')
for r in bad[:40]:
    print(' ', r['id'], r['grid'], 'fill', r['fill'], 'edge', r['edge'])
