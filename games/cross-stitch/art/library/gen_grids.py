#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build the 34 grid prompts (3x3 icons each) from the catalogue."""
import json, os, sys
from catalog import S, SCENE

HERE = os.path.dirname(os.path.abspath(__file__))
ORDER = ['동물', '꽃·식물', '음식', '사물', '사람·캐릭터', '풍경·자연', '탈것·건물', '우주·판타지']


def grids():
    out = []
    for theme in ORDER:
        items = [s for s in S if s[3] == theme]
        assert len(items) % 9 == 0, (theme, len(items))
        for k in range(0, len(items), 9):
            out.append((theme, k // 9, items[k:k + 9]))
    return out


def prompt(theme, items):
    rows = []
    for r in range(3):
        rows.append('; '.join(it[5] for it in items[r * 3:r * 3 + 3]))
    if theme == SCENE:
        head = ('A neat 3x3 grid of nine separate small square landscape illustrations, '
                'each scene filling its own cell edge to edge, the nine squares packed together '
                'with no gaps and no borders, no text, no labels, no words. '
                'Soft flat illustration style, warm colors, simple shapes, cross-stitch pattern friendly.')
    else:
        head = ('A neat 3x3 grid of nine separate cute icon illustrations on a flat cream background '
                '(#f7f1e6), evenly spaced with wide margins, each icon fully inside its own cell, '
                'not touching the cell edges, no text, no labels, no numbers, no borders. '
                'Flat vector sticker style, soft shading, thin dark brown outlines, warm cheerful colors, '
                'cross-stitch pattern friendly, whole subject visible.')
    body = ' Row 1: %s. Row 2: %s. Row 3: %s.' % tuple(rows)
    return head + body


if __name__ == '__main__':
    gs = grids()
    print(len(gs), 'grids')
    plan = []
    for i, (theme, k, items) in enumerate(gs):
        gid = 'g%02d' % i
        p = prompt(theme, items)
        plan.append({'grid': gid, 'theme': theme, 'ids': [s[0] for s in items], 'prompt': p})
    with open(os.path.join(HERE, 'grids.json'), 'w', encoding='utf-8') as f:
        json.dump(plan, f, ensure_ascii=False, indent=1)
    for r in plan[:2]:
        print(r['grid'], r['prompt'][:300])
