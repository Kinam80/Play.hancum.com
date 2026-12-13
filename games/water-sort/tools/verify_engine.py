#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""컬러 워터 소트 — 브라우저 안에서 300 스테이지를 실제 엔진으로 다시 풀어 본다.

    LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu \\
        python3 tools/verify_engine.py            # 로컬 파일
    LD_LIBRARY_PATH=... python3 tools/verify_engine.py --live   # play.hancum.com

파이썬 풀이기(wsolver.solve)가 찾은 해를, 화면이 실제로 쓰는 WSEngine 의
canPour/pour 로 한 수씩 다시 두어 본다. 300개 모두 isClear 가 되면
'데이터 · 규칙 · 엔진' 이 서로 어긋나지 않는다는 뜻이다.
"""

import functools
import http.server
import os
import socketserver
import sys
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wsolver import solve  # noqa: E402

from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = "/workspace/Play.hancum.com"
LIVE = "--live" in sys.argv
FAILS = []

REPLAY = """([n, moves]) => {
    const E = window.WSEngine;
    const d = E.stageData(n);
    if (!d) return { ok: false, why: 'no data' };
    let b = d.bottles.map(function (x) { return x.slice(); });
    for (let m = 0; m < moves.length; m++) {
        const i = moves[m][0], j = moves[m][1], k = moves[m][2];
        const c = E.canPour(b, i, j);
        if (c !== k) return { ok: false, why: 'move ' + m + ' canPour ' + c + ' != ' + k };
        b = E.pour(b, i, j, k).bottles;
    }
    return { ok: E.isClear(b), why: E.isClear(b) ? '' : 'not clear',
             colors: d.colors, add: d.add, par: d.par, bottles: d.bottles.length };
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


def main():
    httpd = None
    if LIVE:
        base = "https://play.hancum.com/games/water-sort/"
    else:
        httpd, port = serve()
        base = "http://127.0.0.1:%d/games/water-sort/" % port

    errors = []
    rows = []
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--disable-dev-shm-usage"])
        ctx = browser.new_context(viewport={"width": 390, "height": 844},
                                  device_scale_factor=2, is_mobile=True, has_touch=True)
        page = ctx.new_page()
        page.on("console", lambda m: errors.append((m.type, m.text)) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(("pageerror", str(e))))
        page.goto(base, wait_until="domcontentloaded")
        page.wait_for_function("() => window.WSGame && WSGame.state.ready", timeout=15000)
        total = page.evaluate("() => WSGame.state && window.WS_STAGES.total")
        sig = page.evaluate("() => window.WS_STAGES.sig")

        t0 = time.time()
        for n in range(1, (total or 300) + 1):
            layout = page.evaluate("(n) => WSEngine.stageData(n).bottles", n)
            path, _ = solve(layout, seed=n, budget=300000, restarts=5)
            if not path:
                FAILS.append("스테이지 %d: 파이썬 풀이 실패" % n)
                continue
            res = page.evaluate(REPLAY, [n, path])
            rows.append((n, len(path), res))
            if not res.get("ok"):
                FAILS.append("스테이지 %d: 엔진 재현 실패 (%s)" % (n, res.get("why")))
            if n % 50 == 0:
                print("  ... %3d/300  (%.1fs)" % (n, time.time() - t0))

        # 마지막 스테이지 수치는 화면 데이터에서 직접 확인
        last = rows[-1][2] if rows else {}
        print("")
        print("마지막 스테이지: 색 %s · 병 %s · 보너스 %s회 · 기준 %s수"
              % (last.get("colors"), last.get("bottles"), last.get("add"), last.get("par")))
        print("데이터 서명:", sig)
        browser.close()
    if httpd:
        httpd.shutdown()

    ok = sum(1 for _n, _l, r in rows if r.get("ok"))
    print("엔진 재현 성공: %d/%d" % (ok, len(rows)))
    print("콘솔 오류: %s" % (errors[:5] if errors else "없음"))
    if errors:
        FAILS.append("콘솔 오류 %d건" % len(errors))
    if FAILS:
        print("\n문제:")
        for f in FAILS[:20]:
            print("  -", f)
        return 1
    print("\n결과: 300개 모두 화면 엔진으로 다시 풀립니다.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
