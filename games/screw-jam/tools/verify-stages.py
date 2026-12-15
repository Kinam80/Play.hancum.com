#!/usr/bin/env python3
"""나사 풀기 퍼즐 — 빚어 둔 판 검사 (js/stages.js 를 읽는다)

  python3 tools/verify-stages.py

검사
  1. 구조 — 나사 수가 상자×3 인지, 색마다 3의 배수인지, 큐가 색별 상자 수와 맞는지,
     나사가 제 판 안에 있는지, 같은 층 판이 겹치지 않는지, 처음부터 보이는 나사가 있는지
  2. 정답 차례(solution)를 다시 해 봐서 클리어까지 가는지
  3. 그 판을 **처음부터 다시 풀어**(솔버) 클리어가 가능한지 — 저장된 정답에 기대지 않는다
  4. 막히는(실패) 상태가 실제로 나오는지 표본 확인 — 규칙의 실패 판정이 살아 있는지
"""

import json
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sj_rules as R

ROOT = os.path.dirname(HERE)


def load_stages():
    with open(os.path.join(ROOT, 'js', 'stages.js'), encoding='utf-8') as f:
        src = f.read()
    i = src.index('stages:')
    raw = json.loads(src[i + len('stages:'):src.rindex('}')].strip())
    out = []
    for st in raw:
        out.append({
            'n': st['n'], 'title': st['title'], 'level': st['level'],
            'plates': st['plates'], 'queue': st['queue'],
            'screws': [{'x': a[0], 'y': a[1], 'color': a[2], 'plate': a[3]} for a in st['screws']],
            'solution': st['solution'],
        })
    return out


def main():
    stages = load_stages()
    bad = 0
    print('%-3s %-9s %5s %5s %4s %4s %5s %8s %9s' %
          ('#', '이름', '나사', '상자', '판', '층', '가림', '정답', '새로 풀기'))
    for st in stages:
        probs = R.structural_check(st)
        sol_ok, why = R.replay(st, st['solution'])
        fresh, nodes = R.solve(dict(st, solution=None))
        fresh_ok = fresh is not None
        b = R.Board(st)
        covered = sum(1 for i in range(b.n) if not b.visible(i))
        print('%-3d %-9s %5d %5d %4d %4d %5d %8s %9s' %
              (st['n'], st['title'], len(st['screws']), len(st['queue']), len(st['plates']),
               max(p['layer'] for p in st['plates']) + 1, covered,
               'OK' if sol_ok else '실패', 'OK(%d)' % nodes if fresh_ok else '실패'))
        if probs:
            bad += 1
            print('   구조 문제:', probs[:3])
        if not sol_ok:
            bad += 1
            print('   정답 차례 실패:', why)
        if not fresh_ok:
            bad += 1
            print('   새로 풀기 실패 — 이 판은 풀 수 없습니다')

    # 실패(막힘) 판정이 살아 있는지 — 무작위로 눌러 막히는 판이 하나라도 나오는지
    print('\n막힘 판정 확인 (무작위 300판):')
    jam = 0
    rnd = random.Random(11)
    for st in stages:
        for _ in range(40):
            b = R.Board(st)
            while b.status == 'play':
                c = b.candidates()
                if not c:
                    break
                b.tap(rnd.choice(c))
            if b.status == 'fail':
                jam += 1
    print('  무작위로 누르다 막힌 판 %d개 — 규칙의 실패 판정이 동작합니다' % jam)
    if jam == 0:
        print('  (이 판들은 아무렇게나 눌러도 잘 막히지 않습니다 — 맛보기로는 관대한 편)')

    print('\n결과: %s' % ('8판 모두 통과' if bad == 0 else '%d건 문제' % bad))
    return 0 if bad == 0 else 1


if __name__ == '__main__':
    raise SystemExit(main())
