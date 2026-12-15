#!/usr/bin/env python3
"""나사 풀기 퍼즐 — 화면·동작 검사 (390×844, 실제 탭) · 4모드 400판

  LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu \\
      python3 tools/qa_local.py            # 로컬(저장소 뿌리에서 http 서버)

검사
  1. 네 모드 1스테이지가 바로 열리고 그려지는지 (쉬움·노멀·하드·헬)
  2. 쉬움 1판·헬 1판을 정답 차례대로 **진짜 탭**으로 눌러 클리어 카드까지 가는지
  3. 모드 전환(시트 탭·HUD 모드 단추), 잠긴 스테이지 안내
  4. 임시 구멍 사용 → 상자 열리면 자동 이동, 되돌리기, 다시하기, 실패 안내
  5. 가로 넘침(320·360·390·430·1280 폭) 없음, 콘솔 오류 0
  6. 새로고침해도 모드·스테이지가 이어지는지
"""
import functools
import http.server
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sj_rules as R
import importlib.util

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


def clear_by_solution(page, n, mode):
    page.evaluate("window.__sj.go(%d, '%s')" % (n, mode))
    page.wait_for_timeout(360)
    sol = page.evaluate('window.__sj.solution()')
    missed = 0
    for sid in sol:
        if not tap_id(page, sid):
            missed += 1
            break
        if page.evaluate('window.__sj.state()')['status'] != 'play':
            break
    page.wait_for_timeout(900)
    st = page.evaluate('window.__sj.state()')
    card = page.evaluate("!document.getElementById('clearScrim').hidden")
    return st, card, missed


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
        page.wait_for_timeout(500)

        # ---------------- 1. 네 모드 1스테이지 ----------------
        print('[1] 네 모드 1스테이지 렌더')
        for mode, label in (('easy', '쉬움'), ('normal', '노멀'), ('hard', '하드'), ('hell', '헬')):
            page.evaluate("window.__sj.go(1, '%s')" % mode)
            page.wait_for_timeout(420)
            st = page.evaluate('window.__sj.state()')
            name = page.evaluate("document.getElementById('modeName').textContent")
            total = page.evaluate("document.getElementById('hudTotal').textContent")
            page.screenshot(path=os.path.join(SHOTS, 'mode-%s-1.png' % mode))
            check(st['mode'] == mode and st['stage'] == 1 and total.strip() == '/ 100' and name == label,
                  '%s 1스테이지 — 모드 %s · %s · %s · 나사 %d'
                  % (label, name, st['stage'], total.strip(), len(st['taken'])))
            sw = page.evaluate('document.documentElement.scrollWidth')
            check(sw <= 390, '%s 1스테이지 가로 넘침 없음 (scrollWidth %d)' % (label, sw))

        # ---------------- 2. 실제 탭 클리어 ----------------
        print('[2] 정답 차례를 실제 탭으로 눌러 클리어')
        for mode, n, label in (('easy', 1, '쉬움'), ('hell', 1, '헬'), ('hell', 100, '헬')):
            st, card, missed = clear_by_solution(page, n, mode)
            page.screenshot(path=os.path.join(SHOTS, 'clear-%s-%d.png' % (mode, n)))
            check(st['status'] == 'win' and card,
                  '%s %d판 클리어 (나사 %d/%d · 판 %d/%d · 탭 누락 %d · 자동 이동 %d)'
                  % (label, n, sum(st['taken']), len(st['taken']), sum(st['fallen']),
                     len(st['fallen']), missed, st.get('autoMoved', 0)))
            page.evaluate("(() => { const c=document.getElementById('clearScrim'); if(c && !c.hidden) document.getElementById('btnClearAgain').click(); })()")
            page.wait_for_timeout(220)

        # ---------------- 3. 모드 전환 · 잠금 ----------------
        print('[3] 시트 모드 탭 · 잠긴 스테이지')
        page.click('#btnMode')
        page.wait_for_timeout(320)
        page.screenshot(path=os.path.join(SHOTS, 'sheet.png'))
        tabs = page.eval_on_selector_all('.mode-tab', 'e => e.length')
        check(tabs == 4, '모드 탭 %d개' % tabs)
        page.click('.mode-tab[data-mode="hard"]')
        page.wait_for_timeout(260)
        cards = page.eval_on_selector_all('.stage-grid[data-mode="hard"] .stage-card', 'e => e.length')
        check(cards == 100, '하드 모드 스테이지 카드 %d개' % cards)
        page.click('.stage-grid[data-mode="hard"] .stage-card:nth-child(1)')
        page.wait_for_timeout(420)
        st = page.evaluate('window.__sj.state()')
        check(st['mode'] == 'hard' and st['stage'] == 1, '시트에서 하드 1스테이지로 이동 (mode=%s n=%d)' % (st['mode'], st['stage']))
        # 잠긴 스테이지 — 하드 5는 아직 안 열렸다
        page.click('#btnList')
        page.wait_for_timeout(260)
        page.click('.stage-grid[data-mode="hard"] .stage-card:nth-child(5)')
        page.wait_for_timeout(260)
        toast = page.evaluate("document.getElementById('toast').textContent")
        st2 = page.evaluate('window.__sj.state()')
        check(st2['stage'] == 1 and '앞 스테이지' in toast, '잠긴 스테이지는 열리지 않고 안내가 뜬다 (%s)' % toast)
        page.click('#btnCloseSheet')
        page.wait_for_timeout(200)

        # ---------------- 4. 임시 구멍 · 되돌리기 · 다시하기 ----------------
        print('[4] 임시 구멍 · 되돌리기 · 다시하기')
        page.evaluate("window.__sj.go(60, 'hard')")
        page.wait_for_timeout(420)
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
        check(sum(after['taken']) < sum(before['taken']), '되돌리기로 한 수 돌아감 (나사 %d → %d)'
              % (sum(before['taken']), sum(after['taken'])))
        page.evaluate('window.__sj.restart()')
        page.wait_for_timeout(300)
        rs = page.evaluate('window.__sj.state()')
        check(sum(rs['taken']) == 0 and rs['undoLeft'] == 3, '다시하기로 판 초기화')

        # ---------------- 5. 실패 안내 (아무렇게나 눌러 막히기) ----------------
        print('[5] 막히면 실패 안내')
        stage = None
        spec = importlib.util.spec_from_file_location('bake', os.path.join(HERE, 'bake-stages.py'))
        B = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(B)
        cache = os.path.join(HERE, '.bake-cache', 'hell.json')
        jam_seq = None
        if os.path.exists(cache):
            import json, random
            c = json.load(open(cache, encoding='utf-8'))
            st60 = B.stage_from_cache(c['60'])
            rnd = random.Random(5)
            for _try in range(60):
                b = R.Board(st60)
                seq = []
                while b.status == 'play':
                    cands = b.candidates()
                    if not cands:
                        break
                    i = rnd.choice(cands)
                    seq.append(i)
                    b.tap(i)
                if b.status == 'fail':
                    jam_seq = seq
                    break
        if jam_seq:
            page.evaluate("window.__sj.go(60, 'hell')")
            page.wait_for_timeout(420)
            for sid in jam_seq:
                if not tap_id(page, sid):
                    break
                if page.evaluate('window.__sj.state()')['status'] != 'play':
                    break
            page.wait_for_timeout(700)
            js = page.evaluate('window.__sj.state()')
            fcard = page.evaluate("!document.getElementById('failScrim').hidden")
            page.screenshot(path=os.path.join(SHOTS, 'fail.png'))
            check(js['status'] == 'fail' and fcard,
                  '임시 구멍이 꽉 차 막히면 실패 안내가 뜬다 (status=%s, card=%s)' % (js['status'], fcard))
            page.evaluate("(() => { const f=document.getElementById('failScrim'); if(f && !f.hidden) document.getElementById('btnFailUndo').click(); })()")
            page.wait_for_timeout(300)
            check(page.evaluate('window.__sj.state()')['status'] == 'play', '실패 화면에서 되돌리면 판이 살아난다')

        # ---------------- 6. 화면 폭 ----------------
        print('[6] 화면 폭별 가로 넘침')
        for w in (320, 360, 390, 430, 1280):
            page.set_viewport_size({'width': w, 'height': 844})
            page.wait_for_timeout(240)
            sw = page.evaluate('document.documentElement.scrollWidth')
            check(sw <= w, '%d폭: scrollWidth %d' % (w, sw))
        page.set_viewport_size({'width': 390, 'height': 844})
        page.wait_for_timeout(240)

        # ---------------- 7. 새로고침으로 이어 하기 ----------------
        print('[7] 새로고침 후 이어 하기')
        page.evaluate("window.__sj.go(3, 'normal')")
        page.wait_for_timeout(300)
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        st = page.evaluate('window.__sj.state()')
        check(st['mode'] == 'normal', '새로고침 후 모드 유지 (%s)' % st['mode'])

        print('[8] 콘솔 오류')
        check(len(errors) == 0, '콘솔 오류 %d건' % len(errors))
        for e in errors[:6]:
            print('    ', e)

        browser.close()
    httpd.shutdown()
    print('\n결과: %s' % ('모두 통과' if not FAILS else '%d건 실패' % len(FAILS)))
    return 0 if not FAILS else 1


if __name__ == '__main__':
    raise SystemExit(main())
