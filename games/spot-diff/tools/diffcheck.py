#!/usr/bin/env python3
"""For every stage: render A and B SVGs side by side at high res, diff pixels,
verify each declared diff has a visible change near its (x,y) within r,
and list any changed clusters that no declared diff covers."""
import os, io, json, threading, http.server, socketserver, time
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops
HERE=os.path.dirname(os.path.abspath(__file__)); GAME=os.path.dirname(HERE); REPO=os.path.dirname(os.path.dirname(GAME)); PORT=8944; OUT=os.environ.get("SPOTDIFF_SHOTS", "/workspace/spot-diff-shots"); os.makedirs(OUT, exist_ok=True)
ENV={"LD_LIBRARY_PATH":"/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw): super().__init__(*a,directory=REPO,**kw)
    def log_message(self,*a): pass
socketserver.TCPServer.allow_reuse_address=True
httpd=http.server.HTTPServer(("127.0.0.1",PORT),H); threading.Thread(target=httpd.serve_forever,daemon=True).start()
SCALE=2  # 400x300 -> 800x600
res={}
with sync_playwright() as p:
    for attempt in range(8):
        try:
            b=p.chromium.launch(env={**os.environ,**ENV},args=["--single-process","--no-zygote","--disable-gpu","--disable-dev-shm-usage"])
            pg=b.new_page(viewport={"width":900,"height":1400}); break
        except Exception as e: time.sleep(4)
    pg.goto(f"http://127.0.0.1:{PORT}/games/spot-diff/?qa=1"); pg.wait_for_timeout(300)
    for m in ["easy","normal","hard","hell"]:
        for i in range(3):
            pg.evaluate(f"__SD.start('{m}',{i})"); pg.wait_for_timeout(150)
            pg.evaluate("""()=>{document.querySelectorAll('.toolbar,.msg,.hud,.portal-bar').forEach(e=>e.style.display='none');
              document.getElementById('boards').style.cssText='display:block;position:fixed;left:0;top:0;background:#fff;padding:0';
              for (const id of ['panelA','panelB']){const p=document.getElementById(id); p.style.cssText='position:relative;width:800px;height:600px;border:none;border-radius:0;box-shadow:none;margin:0';
                p.querySelector('svg').style.cssText='width:800px;height:600px;display:block'; p.querySelector('.tag').style.display='none';}
            }""")
            pg.wait_for_timeout(80)
            a=pg.locator('#panelA svg').screenshot(); bb=pg.locator('#panelB svg').screenshot()
            ia=Image.open(io.BytesIO(a)).convert('RGB'); ib=Image.open(io.BytesIO(bb)).convert('RGB')
            diff=ImageChops.difference(ia,ib).convert('L').point(lambda v: 255 if v>18 else 0)
            data=diff.load(); W,H=diff.size
            # connected components via BFS on downsampled grid (4px cell)
            import numpy as np
            arr=(np.array(diff)>0)
            # collect changed pixel coords
            ys,xs=np.nonzero(arr)
            diffs=pg.evaluate("__SD.diffs()")
            # For each declared diff: count changed pixels within r (in viewBox units) -> px = *SCALE
            info=[]
            for d in diffs:
                cx,cy=d['x']*W/400, d['y']*H/300; rr=max(d['r'],16)*W/400
                x0,x1=int(max(0,cx-rr)),int(min(W,cx+rr)); y0,y1=int(max(0,cy-rr)),int(min(H,cy+rr))
                sub=arr[y0:y1,x0:x1]
                cnt=int(sub.sum())
                # bbox center of changed pixels within window
                info.append({'id':d['id'],'changed_px':cnt,'r':d['r'],'kind':d['kind']})
            # Uncovered changed pixels: changed pixels farther than max(r,40)*scale from every diff center
            tot=int(arr.sum())
            explained=0
            # build mask coverage approximation: for each diff mark pixels within radius max(r, 34)
            mask=np.zeros_like(arr)
            for d in diffs:
                cx,cy=d['x']*W/400, d['y']*H/300; rr=max(d['r'],34)*W/400
                yy,xx=np.ogrid[:H,:W]
                mask |= ((xx-cx)**2+(yy-cy)**2) <= rr*rr
            uncovered=int((arr & ~mask).sum())
            res[f"{m}#{i+1}"]={'title':pg.evaluate("__SD.state()")['title'],'total_changed':tot,'uncovered':uncovered,'diffs':info}
            if m=='hell' and i==0: diff.save(f"{OUT}/diffmask_hell0.png")
    b.close()
bad=[]
for k,v in res.items():
    print(f"\n{k} {v['title']}  changed_px={v['total_changed']}  uncovered={v['uncovered']} ({100*v['uncovered']/max(1,v['total_changed']):.1f}%)")
    for d in v['diffs']:
        flag='' if d['changed_px']>25 else '  <-- LOW!'
        if d['changed_px']<=25: bad.append((k,d['id'],d['changed_px']))
        print(f"   {d['id']:18s} {d['kind']:8s} r={d['r']:3d} changed_px={d['changed_px']:5d}{flag}")
print("\nLOW diffs:", bad)
json.dump(res,open(f"{OUT}/diffcheck.json","w"),ensure_ascii=False,indent=1)
