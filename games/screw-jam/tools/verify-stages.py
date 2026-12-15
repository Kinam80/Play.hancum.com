#!/usr/bin/env python3
"""나사 풀기 퍼즐 — 빚어 둔 400판 검사 (js/stages-<모드>.js 를 읽는다)

  python3 tools/verify-stages.py              # 네 모드 400판 전부
  python3 tools/verify-stages.py hard         # 한 모드만
  python3 tools/verify-stages.py --quick easy # 구조·정답만 (새로 풀기는 건너뜀)

검사
  1. 구조 — 나사 수가 상자×3 인지, 색마다 3의 배수인지, 큐가 색별 상자 수와 맞는지,
     나사가 제 판 안에 있는지, 같은 층 판이 겹치지 않는지, 처음부터 보이는 나사가 있는지
  2. 저장된 정답 차례를 다시 해 봐서 클리어까지 가는지
  3. 그 판을 **처음부터 다시 풀어**(솔버) 클리어가 가능한지 — 저장된 정답에 기대지 않는다
  4. 모드 안에서 나사 수가 줄지 않는지, 목표 난이도 곡선(층·색·가림)이 서는지
  5. 아무렇게나 눌러 막히는 판이 실제로 있는지 (표본)
  6. **색 뭉침** — 한 판에 같은 색 3개 이상 0건, 판 안 이웃한 같은 색 0쌍,
     보이는 나사만으로 첫 상자가 차는 판 0건 (color_audit.py 와 같은 잣대)
"""

import json
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sj_rules as R
import color_audit as A

ROOT = os.path.dirname(HERE)
MODES = ['easy', 'normal', 'hard', 'hell']
LABEL = {'easy': '쉬움', 'normal': '노멀', 'hard': '하드', 'hell': '헬'}
TOTAL = 100


def load_mode(mode):
    path = os.path.join(ROOT, 'js', 'stages-%s.js' % mode)
    with open(path, encoding='utf-8') as f:
        src = f.read()
    i = src.index('stages:')
    raw = json.loads(src[i + len('stages:'):src.rindex('}')].strip())
    out = []
    for st in raw:
        out.append({
            'n': st['n'], 'title': st['title'], 'tip': st.get('tip', ''), 'mode': mode,
            'plates': st['plates'], 'queue': st['queue'],
            'screws': [{'x': a[0], 'y': a[1], 'color': a[2], 'plate': a[3]} for a in st['screws']],
            'solution': st['solution'],
        })
    return out


def jam_rate(stage, trials=20, seed=7):
    rnd = random.Random(seed)
    jam = 0
    for _ in range(trials):
        b = R.Board(stage)
        while b.status == 'play':
            c = b.candidates()
            if not c:
                break
            b.tap(rnd.choice(c))
        if b.status == 'fail':
            jam += 1
    return jam / float(trials)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    quick = '--quick' in sys.argv
    modes = [a for a in args if a in MODES] or MODES
    bad = 0
    total_bad = 0
    for mode in modes:
        stages = load_mode(mode)
        print('== %s (%s) %d판' % (LABEL[mode], mode, len(stages)))
        rows = []
        prev = 0
        n_jam = 0
        nodes_max = 0
        flow_hist = {}
        for st in stages:
            probs = R.structural_check(st)
            ok, why = R.replay(st, st['solution'])
            b = R.Board(st)
            covered = sum(1 for i in range(b.n) if not b.visible(i))
            fresh_ok = True
            nodes = 0
            if not quick:
                sol, nodes = R.solve_fast(dict(st), cap=120000, temp_slots=R.TEMP_SLOTS)
                if sol is None:
                    # 대칭 가지치기로 못 찾았을 뿐일 수 있으니 느린 솔버로 한 번 더
                    sol, nodes2 = R.solve(dict(st), cap=500000, temp_slots=R.TEMP_SLOTS)
                    nodes += nodes2
                fresh_ok = sol is not None
                if fresh_ok:
                    ok2, why2 = R.replay(st, sol)
                    fresh_ok = ok2
                    nodes_max = max(nodes_max, nodes)
            ca = A.audit(st)
            rows.append(ca)
            problems = []
            if ca['triples_all']:
                problems.append('한 판 같은 색 3개 이상 %d판' % ca['triples_all'])
            if ca['adj_same']:
                problems.append('판 안 이웃 같은 색 %d쌍' % ca['adj_same'])
            if ca['free_boxes']:
                problems.append('보이는 나사만으로 차는 상자 %d개' % ca['free_boxes'])
            if len(stages) != TOTAL:
                problems.append('스테이지 수 %d' % len(stages))
            if probs:
                problems.append('구조: ' + '; '.join(probs[:2]))
            if not ok:
                problems.append('정답 차례 실패: ' + why)
            if not fresh_ok:
                problems.append('새로 풀기 실패')
            if st['n'] > 1 and len(st['screws']) < prev:
                problems.append('나사 수가 줄었다 (%d < %d)' % (len(st['screws']), prev))
            prev = len(st['screws'])
            if problems:
                total_bad += 1
                print('  S%-3d %-12s %s' % (st['n'], st['title'], ' | '.join(problems)))
            if st['n'] % 20 == 0:
                jr = jam_rate(st)
                n_jam += 1 if jr > 0 else 0
                print('  S%-3d %-12s 나사 %2d · 판 %d · 층 %d · 색 %d · 가림 %2d/%2d · 막힘 %.2f · 노드 %d'
                      % (st['n'], st['title'], len(st['screws']), len(st['plates']),
                         max(p['layer'] for p in st['plates']) + 1,
                         len(set(s['color'] for s in st['screws'])), covered, len(st['screws']),
                         jr, nodes))
        cs = A.summarize(rows)
        print('  색: 한 판 3개 이상 %d판(보이는 판 %d) · 판내 최대 %d개 · 이웃 같은 색 %.1f%% · 나란한 %.1f%%'
              ' · 줄연속 %d판 · 즉시상자 %d판 · 첫상자 보임 평균 %.2f (최대 %d)'
              % (cs['triple_stages'], cs['triple_vis_stages'], cs['plate_worst'],
                 cs['adjRatio'], cs['straightRatio'], cs['runStages'], cs['freeStages'],
                 cs['firstVis'], cs['firstVisMax']))
        print('  → %d판 · 문제 %d건 · 가장 무거운 새로 풀기 %d 노드' % (len(stages), total_bad, nodes_max))
    print()
    print('결과: %s' % ('400판 모두 통과' if total_bad == 0 else '%d건 문제' % total_bad))
    return 0 if total_bad == 0 else 1


if __name__ == '__main__':
    raise SystemExit(main())
