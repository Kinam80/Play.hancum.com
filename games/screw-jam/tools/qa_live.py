#!/usr/bin/env python3
"""나사 풀기 퍼즐 — 라이브(play.hancum.com) 검사

  LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu \\
      python3 tools/qa_live.py

390×844 로 https://play.hancum.com/games/screw-jam/?notrack=1 에 접속해
  1. 콘솔 오류·404 없음, 가로 넘침 없음
  2. 네 모드(쉬움·노멀·하드·헬) 1스테이지가 바로 열리고 그려지는지 (스크린샷)
  3. 쉬움 1판·헬 1판을 실제 탭으로 끝까지 풀어 클리어 카드까지 가는지
  4. 시트에서 모드 탭 4개·스테이지 100칸이 보이는지
  5. ← 전체 게임 버튼이 대문으로 가는지
  notrack=1 이라 방문자 카운터(Abacus)를 부르지 않는다.
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.environ.get('QA_SHOTS', os.path.join(os.path.dirname(HERE), 'qa-live'))
os.makedirs(SHOTS, exist_ok=True)
URL = 'https://play.hancum.com/games/screw-jam/?notrack=1&qa=1'

FAILS = []


def check(cond, msg):
    print(('  OK   ' if cond else '  FAIL ') + msg)
    if not cond:
        FAILS.append(msg)


def tap_id(page, sid, wait=110):
    v = {x['id'] for x in page.evaluate('window.__sj.visible()')}
    if sid not in v:
        return False
    p = page.evaluate('window.__sj.pos(%d)' % sid)
    page.mouse.click(p['x'], p['y'])
    page.wait_for_timeout(wait)
    return True


def clear(page, mode, n, wait=900):
    page.evaluate("window.__sj.go(%d, '%s')" % (n, mode))
    page.wait_for_timeout(420)
    sol = page.evaluate('window.__sj.solution()')
    missed = 0
    for sid in sol:
        if not tap_id(page, sid):
            missed += 1
            break
        if page.evaluate('window.__sj.state()')['status'] != 'play':
            break
    page.wait_for_timeout(wait)
    st = page.evaluate('window.__sj.state()')
    card = page.evaluate("!document.getElementById('clearScrim').hidden")
    return st, card, missed


def main():
    errors, bad = [], []
    track = []
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        page = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append('pageerror: %s' % e))
        page.on('response', lambda r: bad.append('%s %s' % (r.status, r.url)) if r.status >= 400 else None)
        page.on('request', lambda r: track.append(r.url) if '/hit/' in r.url else None)
        page.goto(URL, wait_until='networkidle')
        page.wait_for_timeout(700)

        print('[1] 대문 링크 · 콘솔 · 가로 넘침')
        title = page.title()
        check('나사 풀기' in title, '페이지 제목: %s' % title)
        sw = page.evaluate('document.documentElement.scrollWidth')
        check(sw <= 390, '390폭 가로 넘침 없음 (scrollWidth %d)' % sw)
        check(len(bad) == 0, '404/오류 응답 %d건' % len(bad))
        for x in bad[:5]:
            print('    ', x)

        print('[2] 네 모드 1스테이지 · 헬 100')
        for mode, n, label in (('easy', 1, '쉬움'), ('normal', 1, '노멀'), ('hard', 1, '하드'),
                               ('hell', 1, '헬'), ('hell', 100, '헬')):
            page.evaluate("window.__sj.go(%d, '%s')" % (n, mode))
            page.wait_for_timeout(520)
            st = page.evaluate('window.__sj.state()')
            name = page.evaluate("document.getElementById('modeName').textContent")
            total = page.evaluate("document.getElementById('hudTotal').textContent").strip()
            page.screenshot(path=os.path.join(SHOTS, 'live-%s-%d.png' % (mode, n)))
            check(st['mode'] == mode and st['stage'] == n and name == label and total == '/ 100',
                  '%s %d스테이지 — %s · 나사 %d칸' % (label, n, name, len(st['taken'])))

        print('[3] 실제 탭 클리어')
        for mode, n, label in (('easy', 1, '쉬움'), ('hell', 1, '헬')):
            st, card, missed = clear(page, mode, n)
            page.screenshot(path=os.path.join(SHOTS, 'live-clear-%s-%d.png' % (mode, n)))
            check(st['status'] == 'win' and card and missed == 0,
                  '%s %d판 실제 탭 클리어 (나사 %d/%d · 판 %d/%d · 누락 %d)'
                  % (label, n, sum(st['taken']), len(st['taken']), sum(st['fallen']), len(st['fallen']), missed))
            page.evaluate("(() => { const c=document.getElementById('clearScrim'); if(c && !c.hidden) document.getElementById('btnClearAgain').click(); })()")
            page.wait_for_timeout(220)

        print('[3b] 화면 폭별 가로 넘침 (헬 100 상태)')
        for w in (320, 360, 390, 430):
            page.set_viewport_size({'width': w, 'height': 844})
            page.wait_for_timeout(300)
            sw = page.evaluate('document.documentElement.scrollWidth')
            check(sw <= w, '%d폭: scrollWidth %d' % (w, sw))
        page.set_viewport_size({'width': 390, 'height': 844})
        page.wait_for_timeout(300)

        print('[4] 시트 — 모드 탭·100칸')
        page.click('#btnMode')
        page.wait_for_timeout(420)
        page.screenshot(path=os.path.join(SHOTS, 'live-sheet.png'))
        tabs = page.eval_on_selector_all('.mode-tab', 'e => e.length')
        cards = page.eval_on_selector_all('.stage-grid .stage-card', 'e => e.length')
        check(tabs == 4, '모드 탭 %d개' % tabs)
        check(cards >= 100, '스테이지 카드 %d개 (모드마다 100칸)' % cards)
        page.click('#btnCloseSheet')
        page.wait_for_timeout(200)

        print('[5] 전체 게임 링크')
        href = page.get_attribute('.portal-exit', 'href')
        check(href == '../../', '← 전체 게임 링크: %s' % href)

        print('[6] 방문자 카운터(Abacus) 증가 없음')
        # notrack=1 이면 visits.js 는 /hit/(증가) 대신 /get/(읽기)만 부른다
        check(len(track) == 0, '증가 요청(/hit/) %d건 — notrack=1 에서는 읽기만' % len(track))

        print('[7] 콘솔 오류')
        check(len(errors) == 0, '콘솔 오류 %d건' % len(errors))
        for e in errors[:6]:
            print('    ', e)

        b.close()
    print('\n결과: %s' % ('모두 통과' if not FAILS else '%d건 실패' % len(FAILS)))
    return 0 if not FAILS else 1


if __name__ == '__main__':
    raise SystemExit(main())
