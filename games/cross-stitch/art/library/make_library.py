#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Assemble the finished library: pattern json files, thumbnails and the index."""
import hashlib, json, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_ai
from catalog import S, SCENE

REPO = os.path.join(HERE, 'repo')
GAME = os.path.join(REPO, 'games', 'cross-stitch')
DATA = os.path.join(GAME, 'data')
THUMB = os.path.join(GAME, 'art', 'thumb')
os.makedirs(DATA, exist_ok=True)
os.makedirs(THUMB, exist_ok=True)

SIZE_N = {'s': (20, 26, 15, 18), 'm': (28, 36, 20, 24), 'l': (38, 46, 24, 30)}
DIFF = {'s': '쉬움', 'm': '보통', 'l': '어려움'}


def pick_n(pid, lo, hi):
    h = int(hashlib.sha1(pid.encode()).hexdigest()[:6], 16)
    return lo + h % (hi - lo + 1)


def spec_for(entry):
    pid, name, emoji, theme, size, prompt = entry
    lo, hi, c0, c1 = SIZE_N[size]
    n = pick_n(pid, lo, hi)
    ncolors = pick_n(pid + 'c', c0, c1)
    return (pid, name, emoji, theme, DIFF[size], n, ncolors, theme != SCENE)


def build_one(entry, write_thumb=True):
    spec = spec_for(entry)
    src = os.path.join(HERE, 'src', entry[0] + '.png')
    p = build_ai.build(spec, src)
    canvas, mask, bbox = p['_canvas']
    img = build_ai.thumb(p, canvas, mask, bbox)
    if write_thumb:
        img.quantize(colors=16, method=Image.MEDIANCUT, dither=Image.Dither.NONE).save(
            os.path.join(THUMB, entry[0] + '.png'), optimize=True)
    return p


if __name__ == '__main__':
    only = sys.argv[1:] or None
    out = []
    for entry in S:
        if only and entry[0] not in only:
            continue
        try:
            p = build_one(entry)
        except SystemExit as e:
            print('FAIL', entry[0], e)
            continue
        print('%-14s %2dx%-2d %2d색 %5d칸  %s' % (p['id'], p['w'], p['h'], len(p['colors']),
                                                  p['total'], p['theme']))
        out.append(p)
    json.dump([{k: v for k, v in p.items() if not k.startswith('_')} for p in out],
              open(os.path.join(HERE, 'built.json'), 'w'), ensure_ascii=False, indent=1)
