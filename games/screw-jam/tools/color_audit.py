#!/usr/bin/env python3
"""나사 풀기 퍼즐 — 색 뭉침 지표 재기 (검사용 라이브러리 + 명령)

  python3 tools/color_audit.py                 # 네 모드 400판 요약
  python3 tools/color_audit.py hell            # 한 모드만
  python3 tools/color_audit.py --detail hell 1 20   # 판마다 한 줄씩

무엇을 재나 — 사용자 지적(2026-12-15): "나사 풀기가 색깔이 화면 위에 연속적으로 있으면
풀기가 쉽잖아. 헬이라는 의미가 없어. 색깔도 뒤죽박죽 섞여 있어야지."

  1. 판내3+  한 판(플레이트)에 같은 색 나사가 3개 이상인 판 수 — 0이어야 한다.
     '보이는3+' 는 그중 스테이지 시작에 나사가 하나라도 보이는 판.
  2. 이웃같은  같은 판에서 칸으로 이웃(대각 포함)한 두 나사가 같은 색인 쌍의 비율 — 0%여야 한다.
     '나란한%' 는 그중 가로·세로로 바로 붙은 쌍의 비율.
  3. 줄연속    한 판에서 가로로 같은 색이 2칸 이상 이어지는 줄이 있는 판 수 — 0이어야 한다.
  4. 즉시상자  처음부터 보이는 나사만으로 3칸을 채울 수 있는 상자(앞 두 상자 중)가 있는 판 수 — 0이어야 한다.
     '첫상자보임' 은 첫 상자 색의 처음 보이는 나사 수(평균). 2 이하여야 한다.

bake-stages.py 가 빚을 때 지키는 규칙(COLOR_RULES)과 같은 잣대이며,
verify-stages.py 가 400판을 검사할 때 이 모듈의 audit() 을 그대로 쓴다.
"""

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sj_rules as R

ROOT = os.path.dirname(HERE)
MODES = ['easy', 'normal', 'hard', 'hell']
LABEL = {'easy': '쉬움', 'normal': '노멀', 'hard': '하드', 'hell': '헬'}
TOTAL = 100

NEIGH = 1.05       # 칸 단위 — 이보다 가까우면 판 안에서 이웃한 나사
PLATE_MAX = 2      # 한 판에 같은 색 최대 개수
FIRST_VISIBLE_MAX = 2   # 첫 상자 색의 처음 보이는 나사 최대


def load_mode(mode):
    path = os.path.join(ROOT, 'js', 'stages-%s.js' % mode)
    with open(path, encoding='utf-8') as f:
        src = f.read()
    i = src.index('stages:')
    raw = json.loads(src[i + len('stages:'):src.rindex('}')].strip())
    return [{
        'n': st['n'], 'title': st['title'], 'plates': st['plates'], 'queue': st['queue'],
        'screws': [{'x': a[0], 'y': a[1], 'color': a[2], 'plate': a[3]} for a in st['screws']],
        'solution': st['solution'],
    } for st in raw]


def audit(stage):
    """한 판의 색 뭉침 지표"""
    b = R.Board(stage)
    plates = stage['plates']
    screws = stage['screws']
    vis = [b.visible(i) for i in range(len(screws))]
    per = {}
    for i, s in enumerate(screws):
        per.setdefault(s['plate'], []).append(i)

    triple_all = triple_vis = 0
    adj_same = adj_pairs = 0
    straight_same = straight_pairs = 0
    run_max = 0
    run_count = 0
    plate_worst = 0
    for pi, idxs in per.items():
        cnt = {}
        for i in idxs:
            cnt[screws[i]['color']] = cnt.get(screws[i]['color'], 0) + 1
        worst = max(cnt.values())
        plate_worst = max(plate_worst, worst)
        if worst > PLATE_MAX:
            triple_all += 1
            if any(vis[i] for i in idxs):
                triple_vis += 1
        # 판 안 이웃 쌍
        for a in range(len(idxs)):
            for c in range(a + 1, len(idxs)):
                sa, sc = screws[idxs[a]], screws[idxs[c]]
                dx = abs(sa['x'] - sc['x'])
                dy = abs(sa['y'] - sc['y'])
                if max(dx, dy) > NEIGH:
                    continue
                adj_pairs += 1
                same = sa['color'] == sc['color']
                if same:
                    adj_same += 1
                if (dx < 1e-6 and abs(dy - 1) < 1e-6) or (dy < 1e-6 and abs(dx - 1) < 1e-6):
                    straight_pairs += 1
                    if same:
                        straight_same += 1
        # 가로줄 연속
        rows = {}
        for i in idxs:
            rows.setdefault(round(screws[i]['y'], 2), []).append(i)
        for _r, line in rows.items():
            line.sort(key=lambda i: screws[i]['x'])
            run = 1
            for k in range(1, len(line)):
                if (screws[line[k]]['color'] == screws[line[k - 1]]['color'] and
                        abs(screws[line[k]]['x'] - screws[line[k - 1]]['x'] - 1) < 1e-6):
                    run += 1
                else:
                    if run >= 2:
                        run_count += 1
                        run_max = max(run_max, run)
                    run = 1
            if run >= 2:
                run_count += 1
                run_max = max(run_max, run)
    # 첫 상자들 — 보이는 나사만으로 3칸을 채울 수 있는가
    q = stage['queue']
    first_vis = sum(1 for i, s in enumerate(screws) if vis[i] and s['color'] == q[0])
    second_vis = sum(1 for i, s in enumerate(screws) if vis[i] and s['color'] == q[1]) if len(q) > 1 else 0
    free_boxes = (1 if first_vis >= 3 else 0) + (1 if second_vis >= 3 else 0)
    return dict(
        triples_all=triple_all, triples_vis=triple_vis, plate_worst=plate_worst,
        adj_same=adj_same, adj_pairs=adj_pairs,
        straight_same=straight_same, straight_pairs=straight_pairs,
        run_count=run_count, run_max=run_max,
        first_vis=first_vis, second_vis=second_vis, free_boxes=free_boxes,
        screws=len(screws), plates=len(plates), visible=sum(1 for v in vis if v),
    )


def summarize(rows):
    n = max(1, len(rows))

    def pct(k, tot):
        s = sum(r[k] for r in rows)
        t = sum(r[tot] for r in rows)
        return 100.0 * s / t if t else 0.0

    return dict(
        n=n,
        triple_stages=sum(1 for r in rows if r['triples_all'] > 0),
        triple_vis_stages=sum(1 for r in rows if r['triples_vis'] > 0),
        plate_worst=max(r['plate_worst'] for r in rows),
        adjRatio=pct('adj_same', 'adj_pairs'),
        straightRatio=pct('straight_same', 'straight_pairs'),
        runStages=sum(1 for r in rows if r['run_max'] >= 2),
        runMax=max(r['run_max'] for r in rows),
        freeStages=sum(1 for r in rows if r['free_boxes'] > 0),
        firstVis=sum(r['first_vis'] for r in rows) / float(n),
        firstVisMax=max(r['first_vis'] for r in rows),
    )


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    detail = '--detail' in sys.argv
    modes = [a for a in args if a in MODES] or MODES
    print('%-6s %5s %10s %10s %8s %8s %8s %8s %8s' %
          ('모드', '판', '판내3+판', '보이는3+', '이웃같은%', '나란한%', '줄연속판', '즉시상자판', '첫상자보임'))
    for mode in modes:
        stages = load_mode(mode)
        rows = [audit(st) for st in stages]
        s = summarize(rows)
        print('%-6s %5d %10d %10d %8.1f %8.1f %8d %8d %8.2f' %
              (LABEL[mode], s['n'], s['triple_stages'], s['triple_vis_stages'],
               s['adjRatio'], s['straightRatio'], s['runStages'], s['freeStages'], s['firstVis']))
        if detail:
            for st, r in zip(stages, rows):
                print('   S%-3d %-12s 판내3+ %d · 이웃같은 %d/%d · 나란한 %d · 줄연속 %d(최대 %d) · 첫상자보임 %d · 둘째 %d'
                      % (st['n'], st['title'], r['triples_all'], r['adj_same'], r['adj_pairs'],
                         r['straight_same'], r['run_count'], r['run_max'], r['first_vis'], r['second_vis']))


if __name__ == '__main__':
    main()
