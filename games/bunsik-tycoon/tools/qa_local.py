#!/usr/bin/env python3
"""🍢 골목 분식 푸드트럭 v2 — 390×844 모바일 Playwright 전수 QA
사용:
  python3 games/bunsik-tycoon/tools/qa_local.py                 # 로컬 서버(http://127.0.0.1:8985)
  python3 games/bunsik-tycoon/tools/qa_local.py live            # https://play.hancum.com/games/bunsik-tycoon/
  python3 games/bunsik-tycoon/tools/qa_local.py live outdir
검수 항목:
  - 타이틀: noindex/nofollow · color-scheme light only 3중 방어 · 390×844 스크롤 0 · 가이드 4줄
  - 1일차 실제 플레이(손가락 DOM 톡): 손님 입장·주문 말풍선·인내심 감소 → 재료 톡 → 조리 → 완성 톡(황금)
    → 트레이 톡 → 손님 톡 서빙 → 매출/팁/콤보 → 영업 종료 → 결과·상점 → 다음 일차 진행
  - 상점: 조리기구/가게 탭 · 구매(금액 차감·레벨 반영) · 390×844 스크롤 0
  - 업그레이드 체감(시드 픽스처): 5일차 풀메뉴 · 3구 슬롯 · 자동 조리(Lv.4/음료 Lv.3 자동 채움) ·
    Lv.3 떡볶이 황동 아트 교체 · 토핑 주문 등장 · 피버 이벤트
  - 5일차 ★1 클리어 → 무한 경영 해금 · 6일차 목표 스케일(×1.12)
  - 강제 다크(emulate color_scheme=dark): 타이틀 픽셀 차이 0 · 계산 색 유지
  - 모든 화면 390×844 스크롤 0 · 가로 넘침 0 · 콘솔/페이지/HTTP 에러 0 · 대문 미등록
스크린샷: 01_title.png · 02_play_core_loop.png · 03_upgrade_shop.png · 04_upgraded_auto_play.png (+ extras)
"""
import os, sys, json, time, threading, http.server, socketserver, io, re
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8985
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}
os.environ.setdefault("LD_LIBRARY_PATH", ENV["LD_LIBRARY_PATH"])
SLUG = "bunsik-tycoon"

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else os.environ.get("BUNSIK_V2_SHOTS", "/workspace/work/bunsik_v2_qa/shots")
os.makedirs(OUT, exist_ok=True)
BASE = "https://play.hancum.com" if LIVE else ("http://127.0.0.1:%d" % PORT)
URL = (BASE + "/games/%s/?notrack=1&v=%d" % (SLUG, int(time.time()))) if LIVE else (BASE + "/games/%s/?qa=1" % SLUG)

if not LIVE:
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=REPO, **kw)
        def log_message(self, *a):
            pass
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), H)
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

fails = []
shots = []
report = {"url": URL, "live": LIVE, "started": time.strftime("%Y-%m-%d %H:%M:%S"), "checks": []}
TOP_FOR = {"tteok": ["cheese", "egg"], "gimbap": ["cheese"], "fry": ["cheese"], "eomuk": ["egg"]}


def check(cond, label, detail=""):
    tag = "PASS" if cond else "FAIL"
    if not cond:
        fails.append(label + ((" — " + str(detail)) if detail != "" else ""))
    report["checks"].append({"ok": bool(cond), "label": label, "detail": "" if cond else str(detail)})
    print("  [%s] %s%s" % (tag, label, (" — " + str(detail)) if (detail != "" and not cond) else ""), flush=True)
    return cond


def shot(pg, name):
    p = os.path.join(OUT, name)
    pg.screenshot(path=p)
    if p not in shots:
        shots.append(p)
    print("  [SHOT]", p, flush=True)
    return p


def st(pg):
    return pg.evaluate("() => window.__BT ? window.__BT.state() : null")


def dom_click(pg, sel):
    return pg.evaluate("(sel) => { const e = document.querySelector(sel); if (e && !e.disabled) { e.click(); return true; } return false; }", sel)


def wait_phase(pg, want, timeout=9000, poll=60):
    t0 = time.monotonic()
    while True:
        s = st(pg)
        if s and s.get("phase") == want:
            return s
        if (time.monotonic() - t0) * 1000 > timeout:
            raise RuntimeError("phase %s timeout (now %s)" % (want, st(pg)))
        pg.wait_for_timeout(poll)


def fit(pg, label):
    d = pg.evaluate("""() => ({ ih: innerHeight, iw: innerWidth,
        dh: document.documentElement.scrollHeight, dw: document.documentElement.scrollWidth,
        bh: document.body.scrollHeight, bw: document.body.scrollWidth })""")
    ok = d["dh"] <= d["ih"] + 1 and d["dw"] <= d["iw"] + 1 and d["bh"] <= d["ih"] + 2 and d["bw"] <= d["iw"] + 1
    check(ok, "390×844 스크롤 0 · 가로 넘침 0 — " + label, d)
    return d


def auto_step(pg):
    """사람 손가락 흉내: 화면의 실제 버튼을 DOM click 으로 톡톡."""
    s = st(pg)
    if not s or s.get("phase") != "play" or s.get("ending") or s.get("paused"):
        return False
    custs = [c for c in s["custs"] if c.get("state") == "wait"]
    tray = s["tray"]
    needs = [it for c in custs for it in c["order"] if not it["done"]]
    # 1) 바로 서빙할 수 있는 트레이 접시
    for ti, d in enumerate(tray):
        if not d:
            continue
        if any(n["menu"] == d["menu"] and (n["top"] or None) == (d["top"] or None) for n in needs):
            if dom_click(pg, '.tray-slot[data-idx="%d"]' % ti):
                return True
    # 2) 토핑 올리기
    for ti, d in enumerate(tray):
        if d and not d["top"]:
            for n in needs:
                if n["menu"] == d["menu"] and n["top"] and d["menu"] in TOP_FOR and n["top"] in TOP_FOR[d["menu"]]:
                    if dom_click(pg, '.top-chip[data-top="%s"]' % n["top"]):
                        return True
    # 2.5) 트레이가 가득 차 막혔으면 아무도 안 찾는 접시 버리기
    if all(d is not None for d in tray):
        need_menus = set(n["menu"] for n in needs)
        cand = [ti for ti, d in enumerate(tray) if d and d["menu"] not in need_menus]
        if not cand:
            cand = [ti for ti, d in enumerate(tray) if d and not any(n["menu"] == d["menu"] and (n["top"] or None) == (d["top"] or None) for n in needs)]
        if cand:
            if dom_click(pg, '.tray-slot[data-idx="%d"] .t-del' % cand[0]):
                return True
    # 3) 완성된 조리기구 톡 → 트레이로
    for stt in s["stations"]:
        if not stt["menuUnlocked"]:
            continue
        if any(x["state"] == "ready" for x in stt["slots"]):
            if sum(1 for d in tray if d is not None) < s["trayCount"]:
                if dom_click(pg, '.station[data-st="%s"]' % stt["id"]):
                    return True
    # 4) 재료 톡 → 조리 시작
    inv = {}
    for d in tray:
        if d:
            inv[d["menu"]] = inv.get(d["menu"], 0) + 1
    for stt in s["stations"]:
        if not stt["menuUnlocked"]:
            continue
        for x in stt["slots"]:
            if x["state"] in ("cooking", "ready"):
                inv[stt["menu"]] = inv.get(stt["menu"], 0) + 1
    for n in needs:
        m = n["menu"]
        if inv.get(m, 0) <= 0:
            stt = [x for x in s["stations"] if x["menu"] == m][0]
            if any(x["state"] == "idle" for x in stt["slots"]):
                if dom_click(pg, '.ing-chip[data-menu="%s"]' % m):
                    return True
    # 5) 미리 조리 (여유 있게 1개씩)
    for stt in s["stations"]:
        if not stt["menuUnlocked"]:
            continue
        if any(x["state"] == "idle" for x in stt["slots"]) and inv.get(stt["menu"], 0) < 1:
            if dom_click(pg, '.ing-chip[data-menu="%s"]' % stt["menu"]):
                return True
    return False


def autoplay(pg, seconds, on_tick=None, shot_when=None):
    """seconds 동안 자동 플레이. shot_when(state)->bool 이면 그 순간 스크린샷."""
    t0 = time.monotonic()
    shot_done = False
    while time.monotonic() - t0 < seconds:
        s = st(pg)
        if not s or s.get("phase") != "play":
            break
        if shot_when and not shot_done and shot_when(s):
            pg.wait_for_timeout(120)
            shot(pg, "02e_play_live_state.png")
            shot_done = True
        if on_tick:
            on_tick(s)
        auto_step(pg)
        pg.wait_for_timeout(70)
    return st(pg)


def new_page(ctx, errors, url=URL):
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append("console:" + m.type + ":" + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("pageerror:" + str(e)))
    pg.on("requestfailed", lambda r: errors.append("reqfail:" + r.url) if "hancum-track" not in r.url and "notrack" not in r.url else None)
    if LIVE:
        pg.on("response", lambda r: errors.append("http%d:%s" % (r.status, r.url)) if r.status >= 400 and "hancum-track" not in r.url and "favicon" not in r.url else None)
    return pg


def seed_save(pg, obj):
    pg.evaluate("(o) => { if (o === null) localStorage.removeItem('bunsik.save.v2'); else localStorage.setItem('bunsik.save.v2', JSON.stringify(o)); }", obj)


def main():
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--no-sandbox"])
        ctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True, is_mobile=True)
        errors = []
        pg = new_page(ctx, errors)
        pg.goto(URL, wait_until="load")
        pg.wait_for_timeout(500)
        seed_save(pg, None)
        pg.reload(wait_until="load")
        pg.wait_for_timeout(500)

        print("== 1. 타이틀 ==")
        check(pg.evaluate("() => { const m = document.querySelector('meta[name=robots]'); return m && /noindex/.test(m.content) && /nofollow/.test(m.content); }"), "타이틀 noindex, nofollow")
        check(pg.evaluate("() => { const a = document.querySelector('meta[name=color-scheme]'); const b = document.querySelector('meta[name=supported-color-schemes]'); const cs = getComputedStyle(document.documentElement).colorScheme || ''; return !!a && /light only/.test(a.content) && !!b && /light/.test(b.content) && /light/.test(cs); }"), "다크 모드 3중 방어 메타/CSS(color-scheme light only)")
        check(pg.locator(".guide-card .gc-row").count() == 4, "가이드 4줄(재료→완성→트레이→업그레이드)")
        check(pg.locator("#screenHome .hero-img").count() == 1 and pg.evaluate("() => document.querySelector('.hero-img').naturalWidth > 0"), "타이틀 GPU 일러스트 로드")
        fit(pg, "타이틀")
        s0 = st(pg)
        check(s0["phase"] == "home" and s0["day"] == 1 and s0["coins"] == 0, "새 세이브 = 1일차 · 0원", s0)
        shot(pg, "01_title.png")

        # ---------- 2. 1일차 실제 플레이 ----------
        print("== 2. 1일차 플레이 (재료 톡 → 조리 → 완성 톡 → 트레이 톡 → 손님 톡) ==")
        dom_click(pg, "#btnStart")
        wait_phase(pg, "intro")
        check(pg.locator("#introOverlay").is_visible(), "영업 준비(오늘의 이벤트) 카드 표시")
        check(pg.locator("#introGoals .ig-row").count() == 4, "준비 카드 목표 4줄(시간·메뉴·자리·★1)")
        fit(pg, "준비 카드")
        dom_click(pg, "#btnIntroStart")
        s = wait_phase(pg, "play")
        # 일시정지 · 소리 토글 · 일시정지 중 시간 정지
        dom_click(pg, "#btnPause")
        pg.wait_for_timeout(150)
        sp = st(pg)
        check(sp["paused"] is True and pg.locator("#pauseOverlay").is_visible(), "일시정지 오버레이 표시")
        t_p = sp["timeLeft"]
        pg.wait_for_timeout(350)
        check(abs(st(pg)["timeLeft"] - t_p) < 0.05, "일시정지 중에는 시간이 흐르지 않는다", (t_p, st(pg)["timeLeft"]))
        dom_click(pg, "#btnResume")
        pg.wait_for_timeout(120)
        check(st(pg)["paused"] is False, "계속하기 → 다시 진행")
        dom_click(pg, "#btnMutePlay")
        pg.wait_for_timeout(90)
        check(st(pg)["sound"] is False, "음소거 토글 동작")
        dom_click(pg, "#btnMutePlay")
        pg.wait_for_timeout(60)
        check(st(pg)["sound"] is True, "소리 다시 켜기")
        check(pg.locator(".station").count() == 5, "조리기구 5종 카드 존재")
        check(pg.locator(".station.locked").count() == 3, "1일차: 김밥·튀김·음료 잠금(3개)", pg.locator(".station.locked").count())
        check(pg.locator(".ing-chip[data-menu]").count() == 2, "1일차 재료함: 떡·어묵 2종")

        # 손님 입장/말풍선
        pg.wait_for_timeout(1400)
        s = st(pg)
        waiting = [c for c in s["custs"] if c.get("state") == "wait"]
        check(len(waiting) >= 1, "손님이 창문 앞에 입장", s["custs"])
        check(pg.locator(".cust-slot .bubble .o-item").count() >= 1, "주문 말풍선에 음식 아이콘 표시")
        check(pg.locator(".cust-slot .pat-wrap").count() >= 1, "인내심 게이지 표시")

        # 인내심 감소(시간 흐름)
        p_before = waiting[0]["patience"]
        pg.wait_for_timeout(700)
        s2 = st(pg)
        c2 = s2["custs"][waiting[0]["slot"]]
        check(c2["state"] == "wait" and c2["patience"] < p_before, "시간이 흐르면 손님 인내심이 줄어든다", (p_before, c2["patience"]))

        # 재료 톡 → 조리 시작 (첫 대기 손님이 원하는 메뉴)
        need_menu = c2["left"][0].split("+")[0]
        check(dom_click(pg, '.ing-chip[data-menu="%s"]' % need_menu), "재료함 '%s' 칩 톡" % need_menu)
        pg.wait_for_timeout(150)
        s3 = st(pg)
        stt = [x for x in s3["stations"] if x["menu"] == need_menu][0]
        check(stt["slots"][0]["state"] == "cooking", "재료 톡 → %s 조리기구가 조리 시작" % need_menu, stt)

        # 완성까지 대기
        t0 = time.monotonic()
        while time.monotonic() - t0 < 5:
            s3 = st(pg)
            stt = [x for x in s3["stations"] if x["menu"] == need_menu][0]
            if stt["slots"][0]["state"] == "ready":
                break
            pg.wait_for_timeout(100)
        check(stt["slots"][0]["state"] == "ready", "조리 완료 → '완성' 상태", stt)
        check(stt["slots"][0]["gold"] is True, "완성 직후 황금(3초) 타이밍 활성")
        check(pg.locator('.station[data-st="%s"] .st-ready-badge' % need_menu).is_visible(), "완성 배지 '✨ 완성! 톡' 표시")
        shot(pg, "02_play_core_loop.png")

        # 완성 톡 → 트레이
        rev_before = s3["revenue"]
        dom_click(pg, '.station[data-st="%s"]' % need_menu)
        pg.wait_for_timeout(150)
        s4 = st(pg)
        check(any(d is not None for d in s4["tray"]), "완성 톡 → 서빙 트레이에 접시가 올라감", s4["tray"])
        check(sum(1 for d in s4["tray"] if d and d["gold"]) >= 1, "황금 타이밍 안에 담아 황금 접시 획득")

        # 트레이 톡 → 손님 서빙 (매출 증가)
        served_ok = False
        need_items = [{"menu": x.split("+")[0], "top": (x.split("+")[1] if "+" in x else None)} for x in c2["left"]]
        for ti, d in enumerate(s4["tray"]):
            if d and any(n["menu"] == d["menu"] and (n["top"] or None) == (d["top"] or None) for n in need_items):
                dom_click(pg, '.tray-slot[data-idx="%d"]' % ti)
                served_ok = True
                break
        pg.wait_for_timeout(200)
        s5 = st(pg)
        check(served_ok and s5["revenue"] > rev_before, "트레이 접시 톡 → 손님에게 서빙되어 매출 상승", (rev_before, s5["revenue"]))
        check(s5["stats"]["items"] >= 1, "판매 수량 기록", s5["stats"])

        # 손님 톡 서빙 경로도 확인 (다음 주문)
        # 자동 플레이로 1일차 끝까지
        print("  … 1일차 자동 플레이(손가락 톡) 진행")
        s_end = autoplay(pg, 75)
        check(s_end and s_end.get("phase") == "shop", "영업시간 종료 → 결과·상점 화면 전환", s_end and s_end.get("phase"))
        wait_phase(pg, "shop")
        s_shop = st(pg)
        check(s_shop["day"] == 2, "1일차 ★1 이상 클리어 → 다음 날(2일차)로 진행", s_shop["day"])
        check(s_shop["coins"] > 0, "번 돈이 보유 금액에 누적", s_shop["coins"])
        check(pg.locator("#resStars .s.on").count() >= 1, "결과 카드에 별 1개 이상")
        fit(pg, "결과·상점")

        # ---------- 3. 상점 ----------
        print("== 3. 업그레이드 상점 ==")
        check(pg.locator("#upList .up-row").count() == 5, "조리기구 탭: 업그레이드 5종")
        dom_click(pg, "#tabHouse")
        pg.wait_for_timeout(150)
        check(pg.locator("#upList .up-row").count() == 4, "가게 탭: 업그레이드 4종")
        dom_click(pg, "#tabStations")
        pg.wait_for_timeout(150)
        coins_before = s_shop["coins"]
        # 구매 가능한 첫 버튼 찾기
        buy = pg.evaluate("""() => { const b = document.querySelector('#upList .up-btn[data-buy]:not([disabled])');
            if (!b) return null; const k = b.dataset.buy; b.click(); return k; }""")
        pg.wait_for_timeout(200)
        s_after = st(pg)
        check(buy is not None and (s_after["coins"] < coins_before), "상점 구매: 금액 차감", (buy, coins_before, s_after["coins"]))
        if buy:
            if buy.startswith("st_"):
                check(s_after["st"][buy[3:]] >= 2, "조리기구 레벨 상승 반영", s_after["st"])
            else:
                check(s_after["house"][buy[2:]] >= 1, "가게 레벨 상승 반영", s_after["house"])
        shot(pg, "03_upgrade_shop.png")
        fit(pg, "상점(구매 후)")

        # ---------- 4. 업그레이드 체감(시드 픽스처) ----------
        print("== 4. 업그레이드 외형·자동화·토핑·피버 (5일차 픽스처) ==")
        fixture = {"v": 2, "day": 5, "coins": 80000, "sound": False,
                   "st": {"tteok": 4, "eomuk": 3, "gimbap": 3, "fry": 2, "drink": 3},
                   "house": {"sign": 3, "music": 2, "service": 2, "interior": 2},
                   "best": {"1": {"stars": 2, "revenue": 50000}, "2": {"stars": 2, "revenue": 75000}, "3": {"stars": 2, "revenue": 100000}, "4": {"stars": 2, "revenue": 140000}},
                   "infiniteUnlocked": False}
        pg.evaluate("(o) => localStorage.setItem('bunsik.save.v2', JSON.stringify(o))", fixture)
        pg.reload(wait_until="load")
        pg.wait_for_timeout(400)
        dom_click(pg, "#btnStart")
        wait_phase(pg, "intro")
        si = st(pg)
        check(si["prepared"]["eventId"] == "fever", "5일차 고정 이벤트 = 황금 피버 타임", si["prepared"])
        check(si["prepared"]["topRate"] > 0, "4일차~ 토핑 주문 등장 설정")
        dom_click(pg, "#btnIntroStart")
        s = wait_phase(pg, "play")
        check(s["trayCount"] == 3, "인테리어 Lv.2 → 서빙 트레이 3칸", s["trayCount"])
        check(s["slotsCount"] == 3, "손님 3자리")
        stt = {x["id"]: x for x in s["stations"]}
        check(len(stt["tteok"]["slots"]) == 3 and stt["tteok"]["autoOn"] is True, "떡볶이 Lv.4: 3구 + 자동 조리", stt["tteok"])
        check(stt["drink"]["autoOn"] is True and len(stt["drink"]["slots"]) == 2, "음료 Lv.3: 자동 채움 + 2구", stt["drink"])
        check(stt["fry"]["autoOn"] is False, "튀김 Lv.2: 아직 수동", stt["fry"])
        check(pg.evaluate("() => document.querySelector('.station[data-st=tteok] .st-art').getAttribute('src').indexOf('lv3') >= 0"), "떡볶이 Lv.3+ 황동·인덕션 외형 아트 교체")
        check(pg.locator(".top-chip").count() == 2, "토핑 칩 2종(치즈·계란) 표시")
        # 자동 조리: 재료 톡 없이도 조리 시작
        pg.wait_for_timeout(900)
        s_auto = st(pg)
        stt2 = {x["id"]: x for x in s_auto["stations"]}
        check(any(x["state"] in ("cooking", "ready") for x in stt2["tteok"]["slots"]), "떡볶이 Lv.4 자동 조리 시작(재료 톡 없이)", stt2["tteok"]["slots"])
        check(any(x["state"] in ("cooking", "ready") for x in stt2["drink"]["slots"]), "음료 Lv.3 자동 채움(재료 톡 없이)", stt2["drink"]["slots"])
        check(all(x["state"] == "idle" for x in stt2["fry"]["slots"]), "튀김 Lv.2는 자동 아님(대기 유지)", stt2["fry"]["slots"])
        fit(pg, "영업(업그레이드)")
        # 자동으로 차오른 완성품을 톡톡 눌러 서빙까지 해 보기
        pg.wait_for_timeout(1500)
        shot(pg, "04_upgraded_auto_play.png")
        s_mid = autoplay(pg, 9, shot_when=lambda x: x["stats"]["items"] >= 3 and any(c.get("state") == "wait" and any(i["top"] for i in c["order"]) for c in x["custs"]))
        check(s_mid["stats"]["items"] >= 1, "업그레이드 상태에서 서빙 동작(판매 ≥ 1)", s_mid["stats"])
        fit(pg, "영업(자동화 후반)")

        # ---------- 5. 5일차 클리어 → 무한 경영 ----------
        print("== 5. 5일차 클리어 → 무한 경영 해금 · 6일차 스케일 ==")
        fixture5 = dict(fixture)
        fixture5["st"] = {"tteok": 4, "eomuk": 4, "gimbap": 4, "fry": 4, "drink": 4}
        fixture5["coins"] = 500000
        pg.evaluate("(o) => localStorage.setItem('bunsik.save.v2', JSON.stringify(o))", fixture5)
        pg.reload(wait_until="load")
        pg.wait_for_timeout(400)
        dom_click(pg, "#btnStart"); wait_phase(pg, "intro"); dom_click(pg, "#btnIntroStart"); wait_phase(pg, "play")
        # 빨리 끝내기 위해 시간을 흘려보내며 자동 플레이(고속: 80초→ 대기 대신 시간 왜곡 불가하므로 자동 플레이만 반복)
        s5 = autoplay(pg, 95)
        check(s5 and s5.get("phase") == "shop", "5일차 영업 종료", s5 and s5.get("phase"))
        wait_phase(pg, "shop")
        s_shop5 = st(pg)
        b5 = (s_shop5.get("best") or {}).get("5")
        check(s_shop5["infiniteUnlocked"] is True, "5일차 ★1 클리어 → 무한 경영 해금 (5일차 최고 매출 %s)" % (b5,), b5)
        check(s_shop5["day"] == 6, "다음 날 = 6일차", s_shop5["day"])
        check(pg.locator("#resBanner").is_visible() and "무한 경영" in pg.locator("#resBanner").inner_text(), "결과 배너 '🏆 골목 맛집 등극! — 무한 경영 해금'", pg.locator("#resBanner").inner_text())
        dom_click(pg, "#btnNextDay")
        wait_phase(pg, "intro")
        s6 = st(pg)
        check(s6["prepared"]["day"] == 6 and s6["prepared"]["eventId"] in ("rain", "school", "tv", "picnic", "fever"), "6일차 무한 경영: 랜덤 이벤트 5종 중 하나", s6["prepared"])
        check(s6["prepared"]["targets"][0] == 151000, "6일차 ★1 목표 = 5일차 135,000 × 1.12 = 151,000", s6["prepared"]["targets"])
        dom_click(pg, "#btnIntroStart"); wait_phase(pg, "play")
        s6p = st(pg)
        check(s6p["infinite"] is True and len(s6p["tray"]) >= 2 and len([x for x in s6p["stations"] if x["menuUnlocked"]]) == 5, "6일차: 무한 경영 · 5종 풀메뉴")
        pg.wait_for_timeout(1200)
        shot(pg, "05_infinite_day6_play.png")

        # ---------- 6. 강제 다크 ----------
        print("== 6. 강제 다크(색 반전) 방어 ==")
        dctx = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True, is_mobile=True, color_scheme="dark")
        dpg = new_page(dctx, errors)
        pg.evaluate("() => localStorage.removeItem('bunsik.save.v2')")
        pg.reload(wait_until="load"); pg.wait_for_timeout(500)
        light_home = pg.screenshot()
        dpg.goto(URL, wait_until="load"); dpg.wait_for_timeout(500)
        dpg.evaluate("() => localStorage.removeItem('bunsik.save.v2')"); dpg.reload(wait_until="load"); dpg.wait_for_timeout(500)
        dark_home = dpg.screenshot()
        same = (light_home == dark_home)
        check(same, "강제 다크에서도 타이틀 픽셀 동일(반전 0)")
        if not same:
            from PIL import Image, ImageChops
            a = Image.open(io.BytesIO(light_home)).convert("RGB"); b = Image.open(io.BytesIO(dark_home)).convert("RGB")
            diff = ImageChops.difference(a, b).getbbox()
            check(False, "다크 픽셀 차이 bbox", diff)
            shot(dpg, "06_dark_title.png")
        else:
            shot(dpg, "06_dark_title.png")
        dom_click(dpg, "#btnStart"); wait_phase(dpg, "intro"); dom_click(dpg, "#btnIntroStart"); wait_phase(dpg, "play")
        dpg.wait_for_timeout(1400)
        dk = dpg.evaluate("() => ({ bg: getComputedStyle(document.getElementById('app')).backgroundColor, body: getComputedStyle(document.body).backgroundColor, hud: getComputedStyle(document.querySelector('.hud')).backgroundColor, cs: getComputedStyle(document.documentElement).colorScheme })")
        check("rgb(255, 250, 240)" in dk["body"] or "rgb(243, 223, 196)" in dk["body"], "강제 다크에서도 밝은 배경 계산값 유지", dk)
        check("light" in (dk["cs"] or ""), "color-scheme light only 유지", dk)
        shot(dpg, "06b_dark_play.png")
        dctx.close()

        # ---------- 7. 대문 미등록 ----------
        print("== 7. 대문 미등록(noindex 유지) ==")
        if not LIVE:
            for fn in ("index.html", "games.js", "sitemap.xml", "portal.js"):
                pth = os.path.join(REPO, fn)
                try:
                    txt = open(pth, encoding="utf-8", errors="ignore").read()
                    check("bunsik-tycoon" not in txt, "대문 파일 미등록 유지: " + fn)
                except FileNotFoundError:
                    pass
            import subprocess
            r = subprocess.run(["git", "-C", REPO, "diff", "--name-only", "HEAD", "--", "index.html", "games.js", "sitemap.xml", "portal.js"], capture_output=True, text=True)
            check(r.stdout.strip() == "", "루트 index.html·games.js·sitemap.xml·portal.js 수정 0", r.stdout.strip())

        print("== 8. 콘솔·페이지·요청 에러 ==")
        check(len([e for e in errors if "hancum-track" not in e]) == 0, "콘솔/페이지/HTTP 에러 0", errors[:5])
        pg.evaluate("() => window.scrollTo(0, 0)")
        br.close()

    report["fails"] = fails
    report["shots"] = shots
    report["finished"] = time.strftime("%Y-%m-%d %H:%M:%S")
    rp = os.path.join(OUT, "qa_report.json")
    json.dump(report, open(rp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    total = len(report["checks"]); passed = sum(1 for c in report["checks"] if c["ok"])
    print("\n==== QA 결과: %d/%d PASS · FAIL %d ====" % (passed, total, len(fails)))
    for f in fails:
        print("  FAIL:", f)
    print("report:", rp)
    sys.exit(0 if not fails else 1)


if __name__ == "__main__":
    main()
