#!/usr/bin/env python3
"""나사 풀기 퍼즐 — 라이브(play.hancum.com) 검사

  LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu \
      python3 tools/qa_live.py

390×844 로 https://play.hancum.com/games/screw-jam/ 에 접속해
  1. 콘솔 오류·404 없음, 가로 넘침 없음
  2. 1번 판을 실제 탭으로 끝까지 풀어 판이 떨어지고 클리어 카드가 뜨는지
  3. 8번 판에서 나사 뽑기·임시 구멍·판 떨어짐을 눈으로 볼 스크린샷
  4. ← 전체 게임 버튼이 대문으로 가는지
"""
import os
import sys

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.environ.get('QA_SHOTS', os.path.join(os.path.dirname(HERE), 'qa-live'))
os.makedirs(SHOTS, exist_ok=True)
URL = 'https://play.hancum.com/games/screw-jam/?qa=1'

FAILS = []


def check(cond, msg):
    print(('  OK   ' if cond else '  FAIL ') + msg)
    if not cond:
        FAILS.append(msg)


def main():
    errors, bad = [], []
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        page = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append('pageerror: %s' % e))
        page.on('response', lambda r: bad.append('%s %s' % (r.status, r.url)) if r.status >= 400 else None)
        page.goto(URL, wait_until='networkidle')
        page.wait_for_timeout(900)

        check(page.title().startswith('나사 풀기 퍼즐'), '제목: %s' % page.title())
        sw = page.evaluate('document.documentElement.scrollWidth')
        check(sw == 390, '가로 넘침 없음 (scrollWidth=%d)' % sw)
        page.screenshot(path=os.path.join(SHOTS, 'live-stage1.png'))

        # 1번 판 실제 탭으로 끝까지
        sol = page.evaluate('window.__sj.solution()')
        for k, sid in enumerate(sol):
            vis = {v['id'] for v in page.evaluate('window.__sj.visible()')}
            if sid not in vis:
                break
            p = page.evaluate('window.__sj.pos(%d)' % sid)
            page.mouse.click(p['x'], p['y'])
            page.wait_for_timeout(120)
            if k == 1:
                page.screenshot(path=os.path.join(SHOTS, 'live-tap.png'))
        page.wait_for_timeout(900)
        st = page.evaluate('window.__sj.state()')
        card = page.evaluate("!document.getElementById('clearScrim').hidden")
        check(st['status'] == 'win' and card,
              '1번 판 클리어 (나사 %d/%d · 떨어진 판 %d)' % (sum(st['taken']), len(st['taken']), sum(st['fallen'])))
        page.screenshot(path=os.path.join(SHOTS, 'live-clear.png'))

        # 8번 판 — 중간까지 눌러 판이 떨어지는 장면
        page.evaluate("(() => { const c=document.getElementById('clearScrim'); if(c && !c.hidden) document.getElementById('btnClearAgain').click(); })()")
        page.wait_for_timeout(200)
        page.evaluate('window.__sj.go(8)')
        page.wait_for_timeout(500)
        page.screenshot(path=os.path.join(SHOTS, 'live-stage8.png'))
        sol8 = page.evaluate('window.__sj.solution()')
        fell_at = None
        for k, sid in enumerate(sol8):
            vis = {v['id'] for v in page.evaluate('window.__sj.visible()')}
            if sid not in vis:
                break
            p = page.evaluate('window.__sj.pos(%d)' % sid)
            page.mouse.click(p['x'], p['y'])
            page.wait_for_timeout(110)
            s = page.evaluate('window.__sj.state()')
            if fell_at is None and sum(s['fallen']) > 0:
                fell_at = k
                page.screenshot(path=os.path.join(SHOTS, 'live-fall.png'))
            if s['status'] != 'play':
                break
        page.wait_for_timeout(900)
        page.screenshot(path=os.path.join(SHOTS, 'live-stage8-end.png'))
        s8 = page.evaluate('window.__sj.state()')
        check(sum(s8['fallen']) == len(s8['fallen']),
              '8번 판에서 네 판이 모두 떨어져 사라졌다 (%d/%d, %d번째 탭부터)'
              % (sum(s8['fallen']), len(s8['fallen']), fell_at if fell_at is not None else -1))
        check(s8['status'] == 'win', '8번 판 클리어 (나사 %d/%d)' % (sum(s8['taken']), len(s8['taken'])))
        page.screenshot(path=os.path.join(SHOTS, 'live-stage8-clear.png'))
        page.evaluate("(() => { const c=document.getElementById('clearScrim'); if(c && !c.hidden) document.getElementById('btnClearList').click(); })()")
        page.wait_for_timeout(300)
        page.evaluate("(() => { const sh=document.getElementById('stageSheet'); if (sh && !sh.hidden) document.getElementById('btnCloseSheet').click(); })()")
        page.wait_for_timeout(200)

        # ← 전체 게임
        href = page.get_attribute('.portal-exit', 'href')
        check(href == '../../', '전체 게임 버튼 href=%s' % href)

        check(len(bad) == 0, '404 없음 (%s)' % (bad[:3] if bad else ''))
        check(len(errors) == 0, '콘솔 오류 %d건' % len(errors))
        for e in errors[:5]:
            print('    ', e)

        # 대문이 그대로인지 (초대 문구 한 줄만 건드렸다)
        page.goto('https://play.hancum.com/?notrack=1', wait_until='networkidle')
        page.wait_for_timeout(700)
        portal_cards = page.eval_on_selector_all('.card, .game-card', 'els => els.length')
        ver = page.inner_text('#verBadge') if page.query_selector('#verBadge') else '(없음)'
        check(portal_cards >= 8, '대문 카드 %d개 · 버전 %s' % (portal_cards, ver))
        check(len(errors) == 0, '대문 콘솔 오류 %d건' % len(errors))

        b.close()
    print('\n결과: %s' % ('모두 통과' if not FAILS else '%d건 실패' % len(FAILS)))
    return 0 if not FAILS else 1


if __name__ == '__main__':
    raise SystemExit(main())
