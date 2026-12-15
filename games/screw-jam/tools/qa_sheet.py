#!/usr/bin/env python3
"""네 모드의 판을 한 장에 모아 본다 (검토용) — 모드마다 1·25·50·75·100.

  LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu python3 tools/qa_sheet.py
  → qa-shots/sheet-<모드>.png
"""
import functools
import http.server
import os
import socketserver
import threading

from playwright.sync_api import sync_playwright
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
SHOTS = os.path.join(os.path.dirname(HERE), 'qa-shots')
os.makedirs(SHOTS, exist_ok=True)
PICKS = [1, 25, 50, 75, 100]
MODES = [('easy', '쉬움'), ('normal', '노멀'), ('hard', '하드'), ('hell', '헬')]

h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=REPO)
httpd = socketserver.TCPServer(('127.0.0.1', 0), h)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
base = 'http://127.0.0.1:%d' % httpd.server_address[1]

out = []
with sync_playwright() as pw:
    b = pw.chromium.launch()
    p = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=1)
    p.goto(base + '/games/screw-jam/?notrack=1', wait_until='networkidle')
    p.wait_for_timeout(400)
    for mode, label in MODES:
        files = []
        for n in PICKS:
            p.evaluate("window.__sj.go(%d, '%s')" % (n, mode))
            p.wait_for_timeout(420)
            r = p.evaluate("(() => { const r=document.getElementById('stageWrap').getBoundingClientRect(); return r.toJSON(); })()")
            path = os.path.join(SHOTS, 'board-%s-%d.png' % (mode, n))
            p.screenshot(path=path, clip={'x': r['x'], 'y': r['y'], 'width': r['width'], 'height': r['height']})
            files.append(path)
        ims = [Image.open(f) for f in files]
        cw = max(i.width for i in ims)
        ch = max(i.height for i in ims)
        sheet = Image.new('RGB', (cw * len(ims), ch), (240, 233, 219))
        for k, im in enumerate(ims):
            sheet.paste(im, (k * cw, 0))
        dest = os.path.join(SHOTS, 'sheet-%s.png' % mode)
        sheet.save(dest)
        out.append(dest)
        print('wrote', dest)
    b.close()
httpd.shutdown()
