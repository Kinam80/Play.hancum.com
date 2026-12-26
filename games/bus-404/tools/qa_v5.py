#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
404번 막차 v5 — 실제 버스 문 에어음(sfx_door_open/close.mp3) + 도로 보행 동선(접지·원근·클램프·라벨)
390×844 Playwright 검증 + 스크린샷 (work/bus404_v5_shots)
  python3 games/bus-404/tools/qa_v5.py            # 로컬(http://127.0.0.1:8977)
  python3 games/bus-404/tools/qa_v5.py live       # https://play.hancum.com/games/bus-404/
"""
import os, sys, json, time, threading, http.server, socketserver, traceback
from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
PORT = 8977
OUT = os.environ.get('BUS404_V5_SHOTS', '/workspace/work/bus404_v5_shots')
os.makedirs(OUT, exist_ok=True)
args = [a for a in sys.argv[1:] if not a.startswith('-')]
LIVE = 'live' in args
SEED = 1019
URL = ('https://play.hancum.com/games/bus-404/?notrack=1&seed=%d&v=%d' % (SEED, int(time.time()))) if LIVE \
      else ('http://127.0.0.1:%d/games/bus-404/?qa=1&seed=%d' % (PORT, SEED))

if not LIVE:
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=REPO, **kw)
        def log_message(self, *a):
            pass
    socketserver.TCPServer.allow_reuse_address = True
    httpd = http.server.HTTPServer(("127.0.0.1", PORT), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

fails = []
passes = []
shots = []
report = {}


def check(cond, label, detail=""):
    (passes if cond else fails).append(label)
    print("  [%s] %s%s" % ("PASS" if cond else "FAIL", label, (" — %s" % detail) if (detail != "" and not cond) else ""))
    return cond


def st(pg):
    return pg.evaluate("() => window.__B404.state()")


def aud(pg):
    return pg.evaluate("() => window.__B404.audio()")


def shot(pg, name, freeze=False):
    p = os.path.join(OUT, name)
    if freeze:
        pg.evaluate("() => __B404.freeze(true)")
        pg.wait_for_timeout(60)
    pg.screenshot(path=p)
    if freeze:
        pg.evaluate("() => __B404.freeze(false)")
    shots.append(p)
    print("  [SHOT]", p)
    return p


def wait_js(pg, js, timeout=20000, poll=30):
    pg.wait_for_function("() => { const s = window.__B404 && window.__B404.state(); return !!s && (" + js + "); }", timeout=timeout, polling=poll)
    return st(pg)


def click_btn(pg, sel, timeout=2500):
    t0 = time.time()
    while time.time() - t0 < timeout / 1000.0:
        try:
            if pg.evaluate("(s) => { const e = document.querySelector(s); return !!e && !e.disabled; }", sel):
                pg.click(sel, timeout=600)
                return True
        except Exception:
            pass
        time.sleep(0.03)
    return False


def close_and_wait(pg, timeout=3500):
    click_btn(pg, '#btnClose', 1500)
    try:
        wait_js(pg, "!s.doorOpen && !s.doorClosing && s.doorState === 'closed'", timeout, 15)
    except Exception:
        s = st(pg)
        print('   close_and_wait timeout state:', json.dumps({k: s[k] for k in ('phase', 'doorOpen', 'doorState', 'jumpscare', 'threat', 'hint')}, ensure_ascii=False))
        raise
    return st(pg)


def depart_and_wait(pg, timeout=9000):
    # 문이 완전히 닫힌 뒤 출발
    click_btn(pg, '#btnGo', 1500)
    wait_js(pg, "s.phase === 'transit' || s.phase === 'stop' || s.phase === 'ending' || s.phase === 'gameover'", timeout, 30)
    # 다음 정류장 도착까지
    wait_js(pg, "s.phase !== 'transit'", timeout, 40)
    return st(pg)


def main():
    global report
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg = ctx.new_page()
        console_errors, page_errors, failed_reqs, bad_resps = [], [], [], []
        pg.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: page_errors.append(str(e)))
        pg.on('requestfailed', lambda r: failed_reqs.append(r.url + ' :: ' + str(r.failure)))
        pg.on('response', lambda r: bad_resps.append((r.status, r.url)) if r.status >= 400 else None)
        audio_resp = {}
        def on_resp(r):
            for fn in ('sfx_door_open.mp3', 'sfx_door_close.mp3', 'sfx_rain.mp3', 'sfx_morph_sting.mp3'):
                if r.url.endswith(fn) or (fn in r.url):
                    audio_resp[fn] = r.status
        pg.on('response', on_resp)

        print('== 1) 타이틀 로드:', URL)
        pg.goto(URL, wait_until='load')
        pg.wait_for_timeout(500)
        pg.screenshot(path=os.path.join(OUT, 'v5_00_title.png')); shots.append(os.path.join(OUT, 'v5_00_title.png'))
        info = pg.evaluate("""() => ({
            ver: window.__B404 && __B404.version,
            verNum: document.getElementById('verNum') && document.getElementById('verNum').textContent,
            qg: document.querySelectorAll('#quickGuide .qg-row').length,
            cs: getComputedStyle(document.documentElement).colorScheme || ''
        })""")
        check(info['ver'] == '20261226a' and info['verNum'] == '20261226a', '버전 v20261226a 배지', info)
        check(info['qg'] == 3, '타이틀 3줄 조작 가이드 유지', info['qg'])

        # 강제 다크 컨텍스트(삼성 인터넷 자동 다크 방어)로도 타이틀 확인
        dctx = browser.new_context(viewport={'width': 390, 'height': 844}, color_scheme='dark')
        dpg = dctx.new_page(); dpg.goto(URL, wait_until='load'); dpg.wait_for_timeout(400)
        dqg = dpg.evaluate("() => ({ qg: document.querySelectorAll('#quickGuide .qg-row').length, bg: getComputedStyle(document.querySelector('.quick-guide, #quickGuide')).backgroundColor })")
        check(dqg['qg'] == 3, '강제 다크에서도 3줄 가이드 표시(반전 방어)', dqg)
        dctx.close()

        print('== 2) 운행 시작 — 문 열림 에어음')
        pg.click('#btnStart')
        wait_js(pg, "s.phase === 'stop' && s.candidates.length > 0", 15000, 30)
        pg.wait_for_timeout(900)   # 에어음·문 열림 반영
        a = aud(pg)
        door = a and a.get('door') or {}
        check(door.get('openLoaded') is True, 'sfx_door_open.mp3 디코드 로드', door)
        check(door.get('closeLoaded') is True, 'sfx_door_close.mp3 디코드 로드', door)
        check(abs((door.get('openDuration') or 0) - 1.35) < 0.06, '열림 음원 길이 ≈1.35초', door.get('openDuration'))
        check(abs((door.get('closeDuration') or 0) - 1.55) < 0.06, '닫힘 음원 길이 ≈1.55초', door.get('closeDuration'))
        check(door.get('openFilePlayed', 0) >= 1, '정류장 도착 자동 문 열림 → sfx_door_open.mp3 실제 재생', door.get('openFilePlayed'))
        open_logs = [x for x in door.get('log', []) if x.get('type') == 'open' and x.get('file') == 'sfx_door_open.mp3']
        check(len(open_logs) >= 1, '열림 재생 로그(file) 기록', door.get('log'))
        check(a.get('ctxState') == 'running', 'AudioContext running', a.get('ctxState'))

        print('== 3) 승객 접근 스크린샷 (p=0.15 / 0.50 / 0.78 / 0.90) — 390×844')
        # 두 번째 승객(학생) 등장까지 대기 (delay 1.30s)
        try:
            wait_js(pg, "s.candidates.length >= 2", 4000, 40)
        except Exception:
            pass
        pg.evaluate("() => __B404.freeze(true)")
        def cand_set(i, p, walk=1.5, state=None):
            opt = "{walk:%s}" % walk
            if state:
                opt = "{walk:%s,state:'%s'}" % (walk, state)
            pg.evaluate("() => __B404.qaCand(%d, %s, %s)" % (i, p, opt))
        cand_set(0, 0.15, 1.2); cand_set(1, 0.07, 0.7)
        pg.wait_for_timeout(140); pg.screenshot(path=os.path.join(OUT, 'v5_01_approach_p15.png')); shots.append(os.path.join(OUT, 'v5_01_approach_p15.png'))
        cand_set(0, 0.50, 2.4); cand_set(1, 0.30, 1.8)
        pg.wait_for_timeout(140); pg.screenshot(path=os.path.join(OUT, 'v5_02_approach_p50.png')); shots.append(os.path.join(OUT, 'v5_02_approach_p50.png'))
        cand_set(0, 0.78, 3.1); cand_set(1, 0.55, 2.0)
        pg.wait_for_timeout(140); pg.screenshot(path=os.path.join(OUT, 'v5_03_approach_p78.png')); shots.append(os.path.join(OUT, 'v5_03_approach_p78.png'))
        cand_set(0, 0.90, 4.0); cand_set(1, 0.66, 2.6)
        pg.wait_for_timeout(140); pg.screenshot(path=os.path.join(OUT, 'v5_04_atdoor_p90.png')); shots.append(os.path.join(OUT, 'v5_04_atdoor_p90.png'))
        cand_set(0, 0.985, 5.2); cand_set(1, 0.74, 3.0)
        pg.wait_for_timeout(140); pg.screenshot(path=os.path.join(OUT, 'v5_05_atdoor_p985.png')); shots.append(os.path.join(OUT, 'v5_05_atdoor_p985.png'))
        pg.evaluate("() => __B404.freeze(false)")

        print('== 4) 두 정상 승객 탑승 대기 → 문 닫힘 에어음 1:1 싱크')
        wait_js(pg, "s.rescued >= 2", 12000, 40)
        pg.wait_for_timeout(200)
        # 닫힘 직전 스냅샷: 문 닫기 버튼 클릭 → 닫힘 35% 지점에서 그 자리(JS 타이머)로 즉시 freeze 후 캡처
        a0 = aud(pg)['door']
        dcl = pg.evaluate("""() => new Promise(res => {
            const btn = document.getElementById('btnClose');
            btn.click();
            const iv = setInterval(() => {
                const s = window.__B404.state();
                if (s.doorClosing && s.doorClosing.k >= 0.35) { clearInterval(iv); window.__B404.freeze(true); res(s.doorClosing); }
                else if (!s.doorClosing && s.doorState === 'closed') { clearInterval(iv); window.__B404.freeze(true); res(s.doorClosing); }
            }, 12);
        })""")
        check(dcl is not None and dcl.get('active'), '문 닫힘 시작(doorClosing active)', dcl)
        pg.wait_for_timeout(60)
        pg.screenshot(path=os.path.join(OUT, 'v5_06_door_closing.png')); shots.append(os.path.join(OUT, 'v5_06_door_closing.png'))
        pg.evaluate("() => __B404.freeze(false)")
        wait_js(pg, "!s.doorOpen && !s.doorClosing && s.doorState === 'closed'", 3500, 10)
        a1 = aud(pg)['door']
        closes = [x for x in a1.get('log', []) if x.get('type') == 'close' and x.get('file') == 'sfx_door_close.mp3']
        check(len(closes) >= 1, '문 닫힘 → sfx_door_close.mp3 재생 로그', a1.get('log'))
        if closes:
            c = closes[-1]
            check(0.95 <= c.get('dur', 0) <= 1.15, '문 닫힘 지속시간 0.95~1.15초', c)
            check(abs(c.get('thumpAt', 0) - c.get('t', 0) - c.get('dur', 0)) < 0.004, "'철컥/쿵!' 예약 시각 = t0 + dur (정확 1:1)", c)
            check(abs(c.get('rate', 0) - 1.05 / c.get('dur', 1)) < 0.005, '에어·레일 구간 재생속도 = 1.05 / dur', c)
            check(c.get('scheduled') == 2, '에어 구간 + 타격 구간 2노드 예약', c.get('scheduled'))
            report['close_log'] = c
        check(a1.get('closeFilePlayed', 0) >= 1, '닫힘 파일 재생 카운트 증가', a1.get('closeFilePlayed'))
        check(a1.get('thumpScheduled', 0) >= 1, '문 닫힘 타격 스케줄 카운트 증가', a1.get('thumpScheduled'))
        pg.wait_for_timeout(500)
        pg.screenshot(path=os.path.join(OUT, 'v5_07_door_closed.png')); shots.append(os.path.join(OUT, 'v5_07_door_closed.png'))
        a2 = aud(pg)
        check(any(x.get('type') == 'close-hit' for x in a2['door'].get('log', [])), '닫힘 완료 시 중복 타격 없이 파일 예약분으로 마무리', a2['door'].get('log')[-3:])
        check(a2['counts'].get('doorSlam', 0) == 0 and a2['counts'].get('glassSlam', 0) == 0, '정상 문 닫힘에는 유리 쾅 연출 없음', a2['counts'])

        print('== 5) 닫히는 도중 문 다시 열기 → 예약 타격 취소 + 열림 에어음')
        open_n0 = aud(pg)['door'].get('openFilePlayed', 0)
        pg.evaluate("""() => new Promise(res => {
            document.getElementById('btnOpen').click();
            setTimeout(() => {
                document.getElementById('btnClose').click();
                setTimeout(() => {
                    const mid = window.__B404.state();
                    document.getElementById('btnOpen').click();
                    setTimeout(() => res({ midClosing: !!(mid.doorClosing && mid.doorClosing.active), open: window.__B404.state().doorOpen, dc: window.__B404.state().doorClosing }), 140);
                }, 260);
            }, 320);
        })""")
        pg.wait_for_timeout(120)
        open_n1 = aud(pg)['door'].get('openFilePlayed', 0)
        check(open_n1 >= open_n0 + 2, '문 다시 열기 → sfx_door_open.mp3 재생(2회)', (open_n0, open_n1))
        a3 = aud(pg)['door']
        check(any(x.get('type') == 'cancel' for x in a3.get('log', [])), '닫힘 도중 열기 → 예약된 철컥/쿵 취소 로그', a3.get('log')[-4:])
        s_now = st(pg)
        check(s_now['doorOpen'] is True and s_now['doorClosing'] is None, '닫힘 도중 열기 → 문 열림 상태 복귀', (s_now['doorOpen'], s_now['doorClosing']))
        close_and_wait(pg, 3500)

        print('== 6) 출발 → 정류장 2·3 통과 → 정류장 4(갈대 습지) 귀신(거울 반전) 접근')
        s1 = depart_and_wait(pg, 8000)
        check(s1['stopName'] == '폐교 삼거리', '정류장 2 도착: 폐교 삼거리', s1['stopName'])
        # 학생 탑승 대기
        try:
            wait_js(pg, "s.rescued >= 3", 9000, 40)
        except Exception:
            pass
        # 단말기 이상형 위협 등장 → 문 닫기
        try:
            wait_js(pg, "s.threat && s.threat.type === 'card'", 7000, 30)
        except Exception:
            pass
        s2 = close_and_wait(pg, 3500)
        check(s2['doorState'] == 'closed', '정류장 2 단말기 이상형 문 닫기 완료', s2['doorState'])
        pg.wait_for_timeout(200)
        s3 = depart_and_wait(pg, 8000)
        check(s3['stopName'] == '느티나무', '정류장 3 도착: 느티나무', s3['stopName'])
        try:
            wait_js(pg, "[...s.candidates].some(c => c.kind === 'chaser')", 12000, 40)
            wait_js(pg, "[...s.candidates].some(c => c.kind === 'chaser' && c.p >= 0.55)", 8000, 25)
        except Exception as e:
            print('   (chaser wait skip)', str(e)[:80])
        s4 = close_and_wait(pg, 3500)
        pg.wait_for_timeout(250)
        s5 = depart_and_wait(pg, 8000)
        check(s5['stopName'] == '갈대 습지', '정류장 4 도착: 갈대 습지', s5['stopName'])
        # 거울 반전(bentNeck) 등장 대기
        wait_js(pg, "[...s.candidates].some(c => c.kind === 'mirror' && c.p >= 0.04)", 8000, 25)
        pg.evaluate("() => __B404.freeze(true)")
        idx_m = pg.evaluate("() => __B404.state().candidates.findIndex(c => c.kind === 'mirror')")
        print('   mirror candidate index =', idx_m)
        for nm, pv, wk in [('v5_08_ghost_mirror_p15.png', 0.15, 1.2), ('v5_09_ghost_mirror_p50.png', 0.50, 2.4),
                           ('v5_10_ghost_mirror_p80.png', 0.80, 3.4), ('v5_11_ghost_mirror_p90.png', 0.90, 4.2)]:
            pg.evaluate("(a) => __B404.qaCand(a[0], a[1], {walk:a[2]})", [idx_m, pv, wk])
            pg.wait_for_timeout(140)
            pg.screenshot(path=os.path.join(OUT, nm)); shots.append(os.path.join(OUT, nm))
        # 문 앞으로 달려들기 전에 잠시 중경으로 돌려놓고 실제 게임으로 진행
        pg.evaluate("(a) => __B404.qaCand(a[0], 0.50, {walk:2.4})", [idx_m])
        pg.evaluate("() => __B404.freeze(false)")
        try:
            wait_js(pg, "[...s.candidates].some(c => c.kind === 'mirror' && c.p >= 0.60)", 9000, 25)
        except Exception:
            pass
        close_and_wait(pg, 3500)
        pg.wait_for_timeout(140)
        pg.screenshot(path=os.path.join(OUT, 'v5_12_ghost_blocked.png')); shots.append(os.path.join(OUT, 'v5_12_ghost_blocked.png'))
        s6 = st(pg)
        check(s6['blocked'] >= 1, '거울 반전 괴물 차단 확인', s6['blocked'])
        check(s6['doorState'] == 'closed', '괴물 차단 후 문 닫힘', s6['doorState'])

        print('== 7) 오류 집계')
        report['console_errors'] = console_errors
        report['page_errors'] = page_errors
        report['failed_requests'] = failed_reqs
        report['bad_responses'] = bad_resps
        report['audio_responses'] = audio_resp
        check(len(console_errors) == 0, '콘솔 에러 0건', console_errors[:5])
        check(len(page_errors) == 0, '페이지 에러 0건', page_errors[:5])
        check(len(failed_reqs) == 0, '실패 요청 0건', failed_reqs[:5])
        check(len(bad_resps) == 0, 'HTTP 4xx/5xx 0건', bad_resps[:5])
        check(audio_resp.get('sfx_door_open.mp3') in (200, 206), 'sfx_door_open.mp3 HTTP 200/206', audio_resp)
        check(audio_resp.get('sfx_door_close.mp3') in (200, 206), 'sfx_door_close.mp3 HTTP 200/206', audio_resp)
        ctx.close()

        print('== 8) 실제 폰 높이(390×675) 컴팩트 레이아웃 확인 스크린샷')
        cctx = browser.new_context(viewport={'width': 390, 'height': 675}, device_scale_factor=2)
        cpg = cctx.new_page()
        cerrs = []
        cpg.on('console', lambda m: cerrs.append(m.text) if m.type == 'error' else None)
        cpg.on('pageerror', lambda e: cerrs.append(str(e)))
        cpg.goto(URL, wait_until='load'); cpg.wait_for_timeout(400)
        cpg.click('#btnStart')
        wait_js(cpg, "s.phase === 'stop' && s.candidates.length > 1", 15000, 30)
        cpg.wait_for_timeout(400)
        cpg.evaluate("() => __B404.freeze(true)")
        cpg.evaluate("() => { __B404.qaCand(0, 0.50, {walk:2.4}); __B404.qaCand(1, 0.30, {walk:1.8}); }")
        cpg.wait_for_timeout(140); cpg.screenshot(path=os.path.join(OUT, 'v5_13_compact675_p50.png')); shots.append(os.path.join(OUT, 'v5_13_compact675_p50.png'))
        cpg.evaluate("() => { __B404.qaCand(0, 0.90, {walk:4.0}); __B404.qaCand(1, 0.62, {walk:2.6}); }")
        cpg.wait_for_timeout(140); cpg.screenshot(path=os.path.join(OUT, 'v5_14_compact675_p90.png')); shots.append(os.path.join(OUT, 'v5_14_compact675_p90.png'))
        cpg.evaluate("() => __B404.freeze(false)")
        wait_js(cpg, "s.rescued >= 2", 12000, 40)
        cpg.evaluate("""() => new Promise(res => {
            document.getElementById('btnClose').click();
            const iv = setInterval(() => {
                const s = window.__B404.state();
                if (s.doorClosing && s.doorClosing.k >= 0.35) { clearInterval(iv); window.__B404.freeze(true); res(s.doorClosing); }
            }, 12);
        })""")
        cpg.wait_for_timeout(60)
        cpg.screenshot(path=os.path.join(OUT, 'v5_15_compact675_door_closing.png')); shots.append(os.path.join(OUT, 'v5_15_compact675_door_closing.png'))
        cpg.evaluate("() => __B404.freeze(false)")
        check(len(cerrs) == 0, '컴팩트(390×675) 콘솔 에러 0건', cerrs[:5])
        cctx.close()
        browser.close()

    report['passes'] = len(passes)
    report['fails'] = fails
    report['shots'] = shots
    report['audio_responses'] = report.get('audio_responses')
    with open(os.path.join(OUT, 'v5_report.json'), 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print('\n===== %d PASS / %d FAIL =====' % (len(passes), len(fails)))
    if fails:
        print('FAILS:')
        for x in fails:
            print('  -', x)
        sys.exit(1)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(2)
