#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Write data/{id}.json + the pattern index into the game folder."""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from catalog import S

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.join(HERE, 'repo', 'games', 'cross-stitch')
DATA = os.path.join(GAME, 'data')
os.makedirs(DATA, exist_ok=True)

# the weakest illustrations — dropped so the library holds exactly 300 patterns
DROP = ['f-bellflower', 'f-olive', 'f-fern', 'f-pine', 'e-candy', 'o-telescope', 'x-wand',
        'p-detective', 'p-ninja', 'p-penguinchar', 'x-alien2', 'x-mermaid2', 'x-fairy2',
        'f-mushroom2', 'f-sunflower2']

THEME_FIX = {'꽃': '꽃·식물', '사람': '사람·캐릭터', '풍경': '풍경·자연'}
SIZE_LABEL = {'s': '작음', 'm': '보통', 'l': '큼'}
ORDER = ['동물', '꽃·식물', '음식', '사물', '사람·캐릭터', '풍경·자연', '탈것·건물', '우주·판타지']


def read_old():
    src = open(os.path.join(GAME, 'patterns.js'), encoding='utf-8').read()
    body = src[src.index('const PATTERNS = ') + len('const PATTERNS = '):src.rindex(';')]
    return json.loads(body)


def main():
    old = read_old()
    old_lib = [p for p in old if p.get('tab') != 'daily']
    old_daily = [p for p in old if p.get('tab') == 'daily']
    for p in old_lib:
        p['theme'] = THEME_FIX.get(p['theme'], p['theme'])
        p['ncol'] = len(p['colors'])
        if 'size' not in p:
            p['size'] = 'l' if max(p['w'], p['h']) >= 38 else ('m' if max(p['w'], p['h']) >= 28 else 's')
        p['sizeLabel'] = SIZE_LABEL[p['size']]

    built = json.load(open(os.path.join(HERE, 'built.json'), encoding='utf-8'))
    meta = {e[0]: e for e in S}
    new = []
    for p in built:
        if p['id'] in DROP:
            continue
        entry = meta[p['id']]
        spec_size = entry[4]
        d = {'id': p['id'], 'name': p['name'], 'emoji': p['emoji'], 'theme': p['theme'],
             'difficulty': p['difficulty'], 'w': p['w'], 'h': p['h'], 'total': p['total'],
             'ncol': len(p['colors']), 'sig': p['sig'], 'size': spec_size,
             'sizeLabel': SIZE_LABEL[spec_size],
             'thumb': 'art/thumb/%s.png' % p['id']}
        with open(os.path.join(DATA, p['id'] + '.json'), 'w', encoding='utf-8') as f:
            json.dump({'id': p['id'], 'sig': p['sig'], 'w': p['w'], 'h': p['h'],
                       'total': p['total'], 'colors': p['colors'][:], 'grid': p['grid']},
                      f, ensure_ascii=False, separators=(',', ':'))
        new.append(d)

    order = {t: i for i, t in enumerate(ORDER)}
    new.sort(key=lambda p: (order.get(p['theme'], 99), -p['total']))
    lib = old_lib + new
    pats = lib + old_daily

    head = ("/* 숫자 십자수 — 도안 데이터 (자동 생성 file: games/cross-stitch/art/make_library.py)\n"
            "   라이브러리 도안은 목록용 정보만 여기에 있고, 격자·팔레트는 data/{id}.json 에서\n"
            "   도안을 열 때 불러온다. 12월 일일 도안은 예전처럼 격자까지 함께 담는다.\n"
            "   grid: 패턴 가로*세로, 한 글자 = 한 칸. '0' = 도안 바깥 빈 칸, '1'..'9','a'..'z' = colors index+1 */\n")
    body = json.dumps(pats, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(GAME, 'patterns.js'), 'w', encoding='utf-8') as f:
        f.write(head + 'const PATTERNS = ' + body + ';\n')

    print('library', len(lib), '(old %d + new %d)' % (len(old_lib), len(new)), 'daily', len(old_daily),
          'total', len(pats))
    from collections import Counter
    print(Counter(p['theme'] for p in lib))
    print(Counter(p.get('sizeLabel') or p.get('size') for p in lib))
    print('index size %.0f KB' % (os.path.getsize(os.path.join(GAME, 'patterns.js')) / 1024.0))
    print('data files', len(os.listdir(DATA)))


if __name__ == '__main__':
    main()
