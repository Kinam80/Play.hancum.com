#!/usr/bin/env python3
"""나사 풀기 퍼즐 — 화면·동작 검사 (390×844, 실제 탭)

  LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu \
      python3 tools/qa_local.py            # 로컬(저장소 뿌리에서 http 서버)

검사
  1. 8스테이지 모두 정답 차례를 **진짜 탭**으로 눌러 클리어 카드까지 가는지
  2. 가로 넘침(320·360·390·430·1280 폭) 없음
  3. 임시 구멍 사용 → 상자 열리면 자동 이동, 되돌리기, 다시하기, 실패 안내
  4. 콘솔 오류 0건
"""
import functools
import http.server
import os
import socketserver
import threading

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
SHOTS = os.path.join(os.path.dirname(HERE), 'qa-shots')
os.makedirs(SHOTS, exist_ok=True)

FAILS = []


def check(cond, msg):
    print(('  OK   ' if cond else '  FAIL ') + msg)
    if not cond:
        FAILS.append(msg)


def serve(root):
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=root)
    httpd = socketserver.TCPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def tap_id(page, sid, wait=110):
    v = {x['id'] for x in page.evaluate('window.__sj.visible()')}
    if sid not in v:
        return False
    p = page.evaluate('window.__sj.pos(%d)' % sid)
    page.mouse.click(p['x'], p['y'])
    page.wait_for_timeout(wait)
    return True


def main():
    httpd = serve(REPO)
    base = 'http://127.0.0.1:%d' % httpd.server_address[1]
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append('pageerror: %s' % e))
        page.goto(base + '/games/screw-jam/?notrack=1', wait_until='networkidle')
        page.wait_for_timeout(400)

        # ---------------- 1. 8판 모두 실제 탭으로 클리어 ----------------
        print('[1] 스테이지 1~8 실제 탭 클리어')
        for n in range(1, 9):
            page.evaluate('window.__sj.go(%d)' % n)
            page.wait_for_timeout(320)
            st = page.evaluate('window.__sj.state()')
            page.screenshot(path=os.path.join(SHOTS, 'stage%d-start.png' % n))
            sol = page.evaluate('window.__sj.solution()')
            taken = set()
            missed = 0
            for sid in sol:
                if not tap_id(page, sid):
                    missed += 1
                    break
                s2 = page.evaluate('window.__sj.state()')
                taken = {i for i, t in enumerate(s2['taken']) if t}
                if s2['status'] != 'play':
                    break
            page.wait_for_timeout(800)
            end = page.evaluate('window.__sj.state()')
            card = page.evaluate("!document.getElementById('clearScrim').hidden")
            page.screenshot(path=os.path.join(SHOTS, 'stage%d-clear.png' % n))
            check(end['status'] == 'win' and card,
                  'S%d 클리어 (나사 %d/%d · 판 %d/%d · 탭 누락 %d · 임시→상자 자동 이동 %d)'
                  % (n, sum(end['taken']), len(end['taken']), sum(end['fallen']), len(end['fallen']),
                     missed, end.get('autoMoved', 0)))
            # 클리어 카드 닫기
            page.evaluate("(() => { const c=document.getElementById('clearScrim'); if(c && !c.hidden) document.getElementById('btnClearAgain').click(); })()")
            page.wait_for_timeout(200)

        # ---------------- 2. 가로 넘침 ----------------
        print('[2] 화면 폭별 가로 넘침')
        for w in (320, 360, 390, 430, 1280):
            page.set_viewport_size({'width': w, 'height': 844})
            page.wait_for_timeout(260)
            sw = page.evaluate('document.documentElement.scrollWidth')
            check(sw <= w, '%d폭: scrollWidth %d' % (w, sw))
        page.set_viewport_size({'width': 390, 'height': 844})
        page.wait_for_timeout(260)

        # ---------------- 3. 임시 구멍 · 되돌리기 · 다시하기 · 실패 ----------------
        print('[3] 임시 구멍 · 되돌리기 · 실패')
        page.evaluate('window.__sj.go(7)')
        page.wait_for_timeout(320)
        # 지금 열린 상자 색이 아닌 나사를 찾아 임시 구멍으로 보낸다
        open_colors = {b['color'] for b in page.evaluate('window.__sj.openBoxes()')}
        parked = 0
        for v in page.evaluate('window.__sj.visible()'):
            if v['color'] not in open_colors and parked < 2:
                if tap_id(page, v['id']):
                    parked += 1
        st = page.evaluate('window.__sj.state()')
        check(sum(1 for t in st['temp'] if t is not None) == parked,
              '임시 구멍에 %d개 들어감 (%s)' % (parked, st['temp']))
        page.screenshot(path=os.path.join(SHOTS, 'temp-parked.png'))

        before = page.evaluate('window.__sj.state()')
        page.evaluate('window.__sj.undo()')
        page.wait_for_timeout(260)
        after = page.evaluate('window.__sj.state()')
        check(sum(1 for t in after['temp'] if t is not None) < sum(1 for t in before['temp'] if t is not None)
              or sum(after['taken']) < sum(before['taken']),
              '되돌리기로 한 수 돌아감 (나사 %d → %d, 되돌리기 %d번 남음)'
              % (sum(before['taken']), sum(after['taken']), after['undoLeft']))

        # 다시하기 — 판이 처음으로
        page.evaluate('window.__sj.restart()')
        page.wait_for_timeout(280)
        rs = page.evaluate('window.__sj.state()')
        check(sum(rs['taken']) == 0 and rs['undoLeft'] == 3, '다시하기로 판 초기화')

        # 임시 구멍이 꽉 찼을 때 넣을 곳 없는 나사는 눌리지 않는다
        page.evaluate('window.__sj.go(7)')
        page.wait_for_timeout(300)
        for _ in range(5):
            oc = {b['color'] for b in page.evaluate('window.__sj.openBoxes()')}
            cand = [v for v in page.evaluate('window.__sj.visible()') if v['color'] not in oc]
            if not cand:
                break
            if not tap_id(page, cand[0]['id']):
                break
        st = page.evaluate('window.__sj.state()')
        check(sum(1 for t in st['temp'] if t is not None) == 5, '임시 구멍 5칸이 찼다')
        oc = {b['color'] for b in page.evaluate('window.__sj.openBoxes()')}
        blocked = [v for v in page.evaluate('window.__sj.visible()') if v['color'] not in oc]
        if blocked:
            before = sum(page.evaluate('window.__sj.state()')['taken'])
            page.evaluate('window.__sj.hit(%d)' % blocked[0]['id'])
            page.wait_for_timeout(200)
            after = page.evaluate('window.__sj.state()')
            check(sum(after['taken']) == before, '임시 구멍이 꽉 차면 넣을 곳 없는 나사는 눌리지 않는다')
            check(after['status'] == 'play' or after['status'] == 'fail',
                  '누를 수 없을 때 화면이 멈추지 않는다 (status=%s)' % after['status'])

        # 실패 안내 — 6번 판에서 실제로 막히는 차례(규칙 검사에서 찾은 순서)를 눌러 본다
        print('     (6번 판에서 막히는 차례를 실제로 눌러 본다)')
        JAM = [12, 4, 7, 17, 0, 2, 18, 3, 14, 1, 16, 6, 5, 9, 19]
        page.evaluate('window.__sj.go(6)')
        page.wait_for_timeout(320)
        for sid in JAM:
            if not tap_id(page, sid):
                break
            if page.evaluate('window.__sj.state()')['status'] != 'play':
                break
        page.wait_for_timeout(700)
        js = page.evaluate('window.__sj.state()')
        fcard = page.evaluate("!document.getElementById('failScrim').hidden")
        page.screenshot(path=os.path.join(SHOTS, 'fail.png'))
        check(js['status'] == 'fail' and fcard,
              '임시 구멍이 꽉 차 막히면 실패 안내가 뜬다 (status=%s, card=%s, 임시 %d칸)'
              % (js['status'], fcard, sum(1 for t in js['temp'] if t is not None)))
        page.evaluate("(() => { const f=document.getElementById('failScrim'); if(f && !f.hidden) document.getElementById('btnFailUndo').click(); })()")
        page.wait_for_timeout(300)
        undo_ok = page.evaluate('window.__sj.state()')['status']
        check(undo_ok == 'play', '실패 화면에서 되돌리면 판이 살아난다 (status=%s)' % undo_ok)

        # ---------------- 4. 소리 토글 ----------------
        print('[4] 소리 토글')
        page.click('#btnSound')
        page.wait_for_timeout(120)
        pressed = page.get_attribute('#btnSound', 'aria-pressed')
        check(pressed == 'false', '소리 끔 (aria-pressed=%s)' % pressed)
        page.click('#btnSound')
        page.wait_for_timeout(120)
        check(page.get_attribute('#btnSound', 'aria-pressed') == 'true', '소리 켬')

        # ---------------- 5. 스테이지 목록 ----------------
        print('[5] 스테이지 목록')
        page.click('#btnList')
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(SHOTS, 'stage-list.png'))
        cards = page.eval_on_selector_all('.stage-card', 'els => els.length')
        check(cards == 8, '스테이지 카드 %d개' % cards)
        page.click('#btnCloseSheet')
        page.wait_for_timeout(200)

        print('[6] 콘솔 오류')
        check(len(errors) == 0, '콘솔 오류 %d건' % len(errors))
        for e in errors[:6]:
            print('    ', e)

        browser.close()
    httpd.shutdown()
    print('\n결과: %s' % ('모두 통과' if not FAILS else '%d건 실패' % len(FAILS)))
    return 0 if not FAILS else 1


if __name__ == '__main__':
    raise SystemExit(main())
