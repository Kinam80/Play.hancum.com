#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build patterns.js for the web game from the authored patterns."""
import hashlib, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import patterns as PS

GAME = os.path.dirname(HERE)  # 게임 폴더 (art/ 의 한 단계 위 = games/cross-stitch)
CHARS = '0123456789abcdefghijklmnopqrstuvwxyz'


def build(p):
    rows = p['grid']
    h, w = len(rows), len(rows[0])
    # count usage of each colour char
    counts = {}
    for r in rows:
        for ch in r:
            if ch == '.':
                continue
            counts[ch] = counts.get(ch, 0) + 1
    # numbering: fewest stitches first (quick wins, outline early), ties by palette order
    order = sorted(counts.keys(), key=lambda ch: (counts[ch], list(p['colors']).index(ch)))
    num = {ch: i + 1 for i, ch in enumerate(order)}
    if len(num) > 35:
        raise SystemExit(f"{p['id']}: too many colours ({len(num)})")
    colors = []
    for ch in order:
        hexv, name = p['colors'][ch]
        colors.append({'hex': hexv, 'name': name, 'count': counts[ch]})
    grid = ''.join(CHARS[num.get(ch, 0)] if ch != '.' else '0' for r in rows for ch in r)
    total = sum(counts.values())
    sig = hashlib.sha1((grid + '|' + ','.join(c['hex'] for c in colors)).encode('utf-8')).hexdigest()[:10]
    return {
        'id': p['id'], 'name': p['name'], 'emoji': p['emoji'], 'theme': p['theme'],
        'difficulty': p['difficulty'], 'w': w, 'h': h,
        'total': total, 'colors': colors, 'grid': grid, 'sig': sig,
    }


def main():
    out = []
    for fn_name in ('cat', 'tulip', 'strawberry', 'butterfly', 'sunflower', 'brunch', 'camera', 'girl', 'nightsky'):
        fn = getattr(PS, fn_name)
        out.append(build(fn()))
    body = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    js = ("/* 숫자 십자수 — 도안 데이터 (자동 생성 file: games/cross-stitch/art/gen.py)\n"
          "   grid: 패턴 가로*세로, 한 글자 = 한 칸. '0' = 비어 있는 아이다 천,\n"
          "   '1'..'9','a'..'z' = colors 배열의 index+1 */\n"
          f"const PATTERNS = {body};\n")
    path = os.path.join(GAME, 'patterns.js')
    with open(path, 'w', encoding='utf-8') as f:
        f.write(js)
    print('wrote', path, len(js), 'bytes')
    for p in out:
        print(f"  {p['id']:11s} {p['w']}x{p['h']}  colors={len(p['colors']):2d}  stitches={p['total']}")


if __name__ == '__main__':
    main()
