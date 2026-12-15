#!/usr/bin/env python3
"""모든 스테이지 판을 한 장에 모아 본다 (검토용)."""
import functools, http.server, os, socketserver, threading
from playwright.sync_api import sync_playwright
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
SHOTS = os.path.join(os.path.dirname(HERE), 'qa-shots')
os.makedirs(SHOTS, exist_ok=True)

h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=REPO)
httpd = socketserver.TCPServer(('127.0.0.1', 0), h)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
base = 'http://127.0.0.1:%d' % httpd.server_address[1]

files = []
with sync_playwright() as pw:
    b = pw.chromium.launch()
    p = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    p.goto(base + '/games/screw-jam/', wait_until='networkidle')
    p.wait_for_timeout(300)
    for n in range(1, 9):
        p.evaluate('window.__sj.go(%d)' % n)
        p.wait_for_timeout(360)
        r = p.evaluate("(() => { const r=document.getElementById('stageWrap').getBoundingClientRect(); return r.toJSON(); })()")
        path = os.path.join(SHOTS, 'board%d.png' % n)
        p.screenshot(path=path, clip={'x': r['x'], 'y': r['y'], 'width': r['width'], 'height': r['height']})
        files.append(path)
    b.close()
httpd.shutdown()

ims = [Image.open(f) for f in files]
w = max(i.width for i in ims)
cols, rows = 4, 2
cw = ims[0].width
ch = max(i.height for i in ims)
sheet = Image.new('RGB', (cw * cols, ch * rows), (240, 233, 219))
for k, im in enumerate(ims):
    sheet.paste(im, ((k % cols) * cw, (k // cols) * ch))
sheet = sheet.resize((sheet.width // 2, sheet.height // 2))
out = os.path.join(SHOTS, 'sheet.png')
sheet.save(out)
print(out, sheet.size)
