#!/usr/bin/env python3
"""골목 제기왕 — Playwright QA (로컬 서버 / 라이브 공용)

사용:
  python3 games/jegi/tools/qa_local.py                # 로컬 http://127.0.0.1:8992/games/jegi/
  python3 games/jegi/tools/qa_local.py live           # https://play.hancum.com/games/jegi/
  python3 games/jegi/tools/qa_local.py live outdir
"""
import os, sys, json, time, gzip, threading, http.server, socketserver
from urllib.parse import urlparse, parse_qs, unquote
from playwright.sync_api import sync_playwright

try:
    from PIL import Image
except Exception:
    Image = None

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8992
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

args = [a for a in sys.argv[1:]]
LIVE = "live" in args
args = [a for a in args if a not in ("live", "local")]
OUT = args[0] if args else "/workspace/work/game_jegi_20261230/shots"
os.makedirs(OUT, exist_ok=True)
TAG = "live_" if LIVE else "local_"
URL = ("https://play.hancum.com/games/jegi/?notrack=1&v=%d" % int(time.time())) if LIVE else ("http://127.0.0.1:%d/games/jegi/?qa=1" % PORT)
ORIGIN = "https://play.hancum.com" if LIVE else ("http://127.0.0.1:%d" % PORT)
BASE_Q = ORIGIN + "/games/jegi/" + ("?notrack=1" if LIVE else "?qa=1")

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
report = {"url": URL, "live": LIVE, "started": time.strftime("%Y-%m-%d %H:%M:%S"), "checks": []}


def check(cond, label, detail=""):
    ok = bool(cond)
    if not ok:
        fails.append(label + ((" — " + str(detail)) if detail != "" else ""))
    report["checks"].append({"ok": ok, "label": label, "detail": "" if ok else str(detail)})
    print(("  [PASS] " if ok else "  [FAIL] ") + label + ((" — " + str(detail)) if (not ok and detail != "") else ""))
    return ok


def shot(pg, name):
    p = os.path.join(OUT, TAG + name)
    pg.screenshot(path=p)
    print("  [SHOT]", p)
    return p


def attach_logs(pg, bag):
    def on_console(m):
        if m.type == "error":
            loc = (m.location or {}).get("url", "")
            low = (m.text + " " + loc).lower()
            rec = {"kind": "console", "text": m.text[:300], "url": loc}
            if "api.hancum.com" in low or "hancum-track" in low or "visits" in low or "abacus.jasoncameron.dev" in low:
                bag["external"].append(rec)
            else:
                bag["errors"].append(rec)

    def on_pageerror(e):
        bag["errors"].append({"kind": "pageerror", "text": str(e)[:300]})

    def on_response(r):
        u = r.url
        dom = urlparse(u).netloc
        if dom and dom not in urlparse(ORIGIN).netloc and dom != "api.hancum.com" and dom != "abacus.jasoncameron.dev":
            bag["thirdparty"].append(u[:200])
        if r.status >= 400:
            rec = {"kind": "http", "status": r.status, "url": u[:200]}
            if u.startswith(ORIGIN):
                bag["errors"].append(rec)
            else:
                bag["external"].append(rec)

    def on_reqfail(r):
        rec = {"kind": "requestfailed", "url": r.url[:200], "fail": r.failure}
        if r.url.startswith(ORIGIN):
            bag["errors"].append(rec)
        else:
            bag["external"].append(rec)

    pg.on("console", on_console)
    pg.on("pageerror", on_pageerror)
    pg.on("response", on_response)
    pg.on("requestfailed", on_reqfail)


def new_bag():
    return {"errors": [], "external": [], "thirdparty": []}


def assert_logs(bag, label):
    check(not bag["errors"], label + ": 콘솔 에러 0 · 페이지 에러 0 · 같은 출처 실패 요청 0", bag["errors"][:4])
    check(not bag["thirdparty"], label + ": 외부 도메인 요청 0 (사이트 공용 api.hancum.com·visits 카운터 제외)", bag["thirdparty"][:5])


def info(pg):
    return pg.evaluate("() => __jegi.info()")


def screen(pg):
    return pg.evaluate("() => document.getElementById('app').getAttribute('data-screen')")


def wait_state(pg, want, timeout_ms=9000):
    t0 = time.time()
    while (time.time() - t0) * 1000 < timeout_ms:
        if pg.evaluate("() => __jegi.info().state") == want:
            return True
        pg.wait_for_timeout(15)
    return False


def wait_playing(pg, timeout_ms=6000):
    t0 = time.time()
    while (time.time() - t0) * 1000 < timeout_ms:
        inf = info(pg)
        if inf["state"] == "PLAYING" and inf["countIn"] <= 0:
            return True
        pg.wait_for_timeout(15)
    return False


def wait_shuttle(pg, cond, timeout_ms=6000):
    t0 = time.time()
    while (time.time() - t0) * 1000 < timeout_ms:
        ok = pg.evaluate("""(c) => { const i = __jegi.info(); const r = i.run; if (!r || !r.shuttle.active) return false;
            const sh = r.shuttle;
            if (c === 'desc_zone') return sh.vy > 0 && sh.y >= 640 && sh.y <= 750 && Math.abs(sh.x - 195) <= 54;
            if (c === 'desc_center') return sh.vy > 0 && sh.y >= 640 && sh.y <= 750 && Math.abs(sh.x - 195) <= 18;
            if (c === 'asc') return sh.vy < 0;
            if (c === 'respawned') return sh.active && sh.y <= 260 && sh.vy >= 0;
            return false; }""", cond)
        if ok:
            return True
        pg.wait_for_timeout(10)
    return False


def tap_play(pg):
    pg.touchscreen.tap(195, 450)


def overflow_metrics(pg):
    return pg.evaluate("""() => {
      const iw = window.innerWidth, ih = window.innerHeight, bad = [];
      const scr = document.querySelector('.screen:not([hidden])');
      if (scr) scr.querySelectorAll('*').forEach(e => {
        if (e.closest('.modal') || e.closest('.toast')) return;
        const r = e.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.right > iw + 0.5) bad.push((e.id || e.className || e.tagName).toString().slice(0, 30) + ':' + Math.round(r.right));
      });
      return { sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, bw: document.body.scrollWidth, iw, ih, bad: bad.slice(0, 6) };
    }""")


def layout_ok(pg, label):
    m = overflow_metrics(pg)
    check(m["sh"] <= m["ih"] + 1, label + ": 세로 스크롤 0 (scrollHeight %d ≤ %d)" % (m["sh"], m["ih"]), m)
    check(m["sw"] <= m["iw"] and not m["bad"], label + ": 가로 넘침 0", m)


def check_title_meta(pg):
    t = pg.title()
    check("골목 제기왕" in t and "제기차기" in t, "타이틀에 '골목 제기왕'·'제기차기' 포함", t)
    check(pg.get_attribute('meta[name="robots"]', "content") == "noindex, nofollow", "meta robots noindex, nofollow")
    check(pg.get_attribute('meta[name="color-scheme"]', "content") == "light only", "meta color-scheme light only")
    check(pg.get_attribute('meta[name="supported-color-schemes"]', "content") == "light", "meta supported-color-schemes light")
    check(pg.get_attribute("html", "lang") == "ko", "html lang=ko")
    og = pg.evaluate("""() => ({ title: document.querySelector('meta[property="og:title"]')?.content || '', img: document.querySelector('meta[property="og:image"]')?.content || '',
        url: document.querySelector('meta[property="og:url"]')?.content || '', desc: document.querySelector('meta[name="description"]')?.content || '' })""")
    check("골목 제기왕" in og["title"] and og["img"].endswith("/games/jegi/assets/og-jegi.png") and og["url"] == "https://play.hancum.com/games/jegi/", "OG 메타 (제목·이미지·URL)", og)
    check("제기차기" in og["desc"], "메타 설명에 부제 '제기차기' 병기", og["desc"][:40])


def check_home_common(pg):
    st = pg.evaluate("""() => {
      const h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body);
      const q = (s) => document.querySelector(s);
      const rect = (s) => { const e = q(s); if (!e) return null; const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, t: r.top, b: r.bottom, l: r.left, r: r.right }; };
      return {
        cs: h.colorScheme, fca: b.forcedColorAdjust || b.webkitForcedColorAdjust, bodyBg: b.backgroundColor, appBg: getComputedStyle(q('.app')).backgroundColor,
        track: !!Array.from(document.scripts).find(s => (s.src || '').includes('hancum-track.js')),
        visits: !!Array.from(document.scripts).find(s => (s.src || '').includes('visits.js')),
        visitsGame: (Array.from(document.scripts).find(s => (s.src || '').includes('visits.js')) || {}).dataset?.game,
        exitCss: !!q('link[href*="exit.css"]'), icon: q('link[rel="icon"]')?.getAttribute('href'),
        imgs: document.querySelectorAll('img,audio,video,picture,iframe').length,
        exit: q('#screenHome a.portal-exit')?.getAttribute('href'), exitTxt: q('#screenHome a.portal-exit')?.innerText || '',
        pill: q('#screenHome .sample-pill')?.innerText || '', ver: q('#screenHome .ver-badge')?.innerText || '',
        h1: q('#screenHome h1')?.innerText || '', sub: q('#screenHome .home-sub')?.innerText || '',
        modes: document.querySelectorAll('#screenHome [data-mode]').length,
        dailyDate: q('#dailyDate')?.innerText || '',
        foot: q('.foot-note')?.innerText || '',
        rankEmpty: q('#homeRankList')?.innerText || '',
        mute: q('#btnMuteHome')?.getAttribute('aria-pressed'),
        cta: rect('#btnHomeChallenge'), mode: rect('#modeBasic'), daily: rect('#modeDaily'), head: rect('.home-head'),
        hud: !!q('#hud'), canvas: !!q('#gameCanvas')
      }; }""")
    check(st["cs"] == "light only" and st["fca"] == "none", "CSS 다크 방어 (color-scheme light only · forced-color-adjust none)", {k: st[k] for k in ("cs", "fca")})
    check(st["appBg"] == "rgb(246, 239, 221)", "한지 배경색 #F6EFDD", st["appBg"])
    check(st["track"] and st["visits"] and st["visitsGame"] == "jegi", "visits.js(data-game=jegi) · hancum-track.js 연결", st["visitsGame"])
    check(st["exitCss"] and st["exit"] == "../../" and "전체 게임" in st["exitTxt"], "'전체 게임' 나가기 링크(../../) + 공용 exit.css", {k: st[k] for k in ("exitCss", "exit", "exitTxt")})
    check(st["icon"] == "assets/icon.svg", "파비콘 assets/icon.svg", st["icon"])
    check(st["imgs"] == 0, "img/audio/video/iframe 0개 (전부 캔버스·합성음)", st["imgs"])
    check(st["pill"] == "샘플 체험판" and "v1.0" in st["ver"], "'샘플 체험판' 배지 · v1.0", [st["pill"], st["ver"]])
    check(st["h1"] == "골목 제기왕" and "제기차기" in st["sub"] and "탭" in st["sub"], "로고 '골목 제기왕' + 부제 '제기차기 · 탁! 떨어지기 전에 탭'", [st["h1"], st["sub"]])
    check(st["modes"] == 3, "모드 카드 3개 (한 판·헐랭이·오늘의 제기)", st["modes"])
    check("서버 랭킹 아님" in st["foot"] and "로컬" in st["foot"], "로컬 기록 안내 문구 명시", st["foot"])
    check(st["cta"]["h"] >= 48 and st["mode"]["h"] >= 48 and st["daily"]["h"] >= 48, "주요 터치 타깃 48px 이상 (CTA %.0f · 모드 %.0f · 오늘의 제기 %.0f)" % (st["cta"]["h"], st["mode"]["h"], st["daily"]["h"]), st)
    check(st["mute"] == "true", "소리 토글 기본 ON (aria-pressed=true)", st["mute"])
    check(st["hud"] and st["canvas"], "플레이 HUD·캔버스 존재")


def read_clip(pg):
    return pg.evaluate("() => navigator.clipboard.readText()")


def png_info(path):
    if Image is None:
        return None
    try:
        im = Image.open(path)
        return {"w": im.size[0], "h": im.size[1], "fmt": im.format, "bytes": os.path.getsize(path)}
    except Exception as e:
        return {"err": str(e)}


with sync_playwright() as p:
    b = p.chromium.launch(env=ENV)

    # ============================================================
    print("== A) 라이트 · 모바일 390×844 · 첫 실행 연습 → 한 판 → 결과 → 공유 ==")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    pg = ctx.new_page()
    bag = new_bag()
    attach_logs(pg, bag)
    resp = pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(700)
    if resp is not None:
        check(resp.status == 200, "문서 HTTP 200", resp.status)
    check_title_meta(pg)
    check_home_common(pg)
    layout_ok(pg, "홈 390×844")
    check(screen(pg) == "home", "부팅 상태 HOME")
    d = pg.evaluate("() => document.getElementById('dailyDate').innerText")
    kdate = pg.evaluate("() => { const p = JegiEngine.kstParts(); const DOW=['일','월','화','수','목','금','토']; return JegiEngine.pad2(p.m)+'.'+JegiEngine.pad2(p.day)+' ('+DOW[p.dow]+')'; }")
    check(d == kdate, "오늘의 제기 날짜 표시 %s (KST)" % kdate, d)
    check("첫 제기를" in pg.inner_text("#homeRankList"), "기록 없음 안내", pg.inner_text("#homeRankList"))
    shot(pg, "01_start.png")

    # ---- 첫 실행 연습 3킥 ----
    pg.tap("#modeBasic")
    pg.wait_for_timeout(350)
    inf = info(pg)
    check(inf["state"] == "PLAYING" and inf["run"]["practice"] is True, "첫 모드 선택 → 연습(3킥) 시작", {"state": inf["state"], "practice": inf["run"] and inf["run"]["practice"]})
    guide = pg.evaluate("() => ({ hidden: document.getElementById('practiceGuide').hidden, text: document.getElementById('practiceGuide').innerText })")
    check(not guide["hidden"] and "제기가 신발 위로 내려오면 탭!" in guide["text"] and "연습" in guide["text"], "연습 안내 '제기가 신발 위로 내려오면 탭!' + 연습 0/3", guide)
    check(screen(pg) == "play", "플레이 화면 전환")
    for k in range(3):
        got = wait_shuttle(pg, "desc_zone", 5000)
        if not got:
            check(False, "연습 %d번째 제기 하강 대기" % (k + 1))
            break
        tap_play(pg)
        pg.wait_for_timeout(120)
        if k < 2:
            pc = pg.evaluate("() => __jegi.info().run ? __jegi.info().run.practiceKicks : -1")
            check(pc == k + 1, "연습 %d킥 성공 (pointerdown 즉시 반응)" % (k + 1), pc)
        else:
            check(info(pg)["state"] == "COUNTDOWN", "연습 3킥째 성공 → 곧바로 카운트다운", info(pg)["state"])
    pg.wait_for_timeout(120)
    inf = info(pg)
    check(inf["state"] == "COUNTDOWN", "연습 3킥 뒤 → 카운트다운", inf["state"])
    check(pg.evaluate("() => localStorage.getItem('hancum.jegi.v1.tut')") == "1", "연습 완료 플래그 저장(다음엔 연습 생략)")

    # ---- 카운트다운 3→2→1→탁! ----
    seq = []
    t_cd = time.time()
    while time.time() - t_cd < 5:
        inf = info(pg)
        lbl = pg.evaluate("() => document.getElementById('countdownText').innerText")
        if inf["state"] == "COUNTDOWN" and (not seq or seq[-1] != lbl):
            seq.append(lbl)
        if inf["state"] == "PLAYING":
            break
        pg.wait_for_timeout(20)
    cd_sec = time.time() - t_cd
    check(seq == ["3", "2", "1", "탁!"], "카운트다운 3 → 2 → 1 → 탁!", seq)
    check(1.6 <= cd_sec <= 2.9, "카운트다운 길이 ≈ 2.1초 (%.2fs)" % cd_sec, cd_sec)
    inf = info(pg)
    check(inf["state"] == "PLAYING" and inf["run"]["practice"] is False and inf["run"]["mode"] == "basic", "본 게임 시작 — 한 판(basic) 60초", {"state": inf["state"], "mode": inf["run"]["mode"], "practice": inf["run"]["practice"]})
    check(55 <= inf["run"]["remaining"] <= 60, "타이머 60초에서 시작 (%.2f)" % inf["run"]["remaining"], inf["run"]["remaining"])
    check(inf["run"]["seed"] <= 999999999, "시드 0~9자리 생성", inf["run"]["seed"])

    # ---- HUD ----
    hud = pg.evaluate("""() => ({ score: document.getElementById('hudScore').innerText, combo: document.getElementById('hudCombo').innerText,
      timer: document.getElementById('hudTimer').innerText, barW: document.getElementById('hudBar').style.width, wind: document.getElementById('hudWind').innerText,
      perfect: document.getElementById('hudPerfect').innerText, targetHidden: document.getElementById('hudTarget').hidden,
      barVis: document.getElementById('hudBar').parentNode.style.visibility, hudH: document.getElementById('hud').getBoundingClientRect().height })""")
    check(hud["score"] == "0" and "콤보 0" in hud["combo"] and "PERFECT 0" in hud["perfect"], "HUD 초기값 (0점·콤보 0·PERFECT 0)", hud)
    check(hud["timer"].startswith("0:5") or hud["timer"] == "1:00", "HUD 타이머 0:5x 형식", hud["timer"])
    check("바람" in hud["wind"], "HUD 바람 표시 (화살표·세기)", hud["wind"])
    check(hud["targetHidden"] is True, "일반 플레이: 목표 라벨 숨김")
    check(abs(hud["hudH"] - 88) < 2, "HUD 높이 88px", hud["hudH"])

    # ---- 타이머 정확도 (실시간 1.1초) ----
    r1 = info(pg)["run"]["remaining"]
    w1 = float(pg.evaluate("() => parseFloat(document.getElementById('hudBar').style.width)"))
    pg.wait_for_timeout(1100)
    r2 = info(pg)["run"]["remaining"]
    w2 = float(pg.evaluate("() => parseFloat(document.getElementById('hudBar').style.width)"))
    check(abs((r1 - r2) - 1.1) < 0.25, "타이머 1.1초 실경과 감소 (%.2f초)" % (r1 - r2), {"r1": r1, "r2": r2})
    check(w2 < w1, "남은 시간 게이지 감소 (%.1f%% → %.1f%%)" % (w1, w2))

    # ---- 실제 킥 (zone 안 탭) ----
    ok = wait_shuttle(pg, "desc_zone", 5000)
    check(ok, "제기가 Kick Zone 으로 하강")
    if ok:
        # 멀티터치: pointerdown 두 개를 동시에 — 첫 손가락만 킥
        before = info(pg)["run"]
        pg.evaluate("""() => { const el = document.getElementById('screenPlay');
          el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 101, pointerType: 'touch' }));
          el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 102, pointerType: 'touch' }));
          window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 101, pointerType: 'touch' }));
          window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 102, pointerType: 'touch' }));
        }""")
        pg.wait_for_timeout(60)
        after = info(pg)["run"]
        check(after["kicks"] == before["kicks"] + 1 and after["whiffs"] == before["whiffs"], "멀티터치 두 번째 손가락 무시 · 킥 1회만", {"k": after["kicks"], "w": after["whiffs"]})
        check(after["combo"] == 1 and after["score"] > 0, "킥 성공: 콤보 1 · 점수 %d" % after["score"], after["score"])
        pg.wait_for_timeout(120)
        hud2 = pg.evaluate("() => ({ s: document.getElementById('hudScore').innerText, c: document.getElementById('hudCombo').innerText, aria: document.getElementById('ariaLive').innerText })")
        check(hud2["s"] == str(after["score"]) and "콤보 1" in hud2["c"], "HUD 점수·콤보 즉시 갱신", hud2)
        check("콤보" in hud2["aria"] or "점" in hud2["aria"], "aria-live 피드백 안내", hud2["aria"])
        shot(pg, "02_playing.png")

        # ---- 헛발: 상승 중(vy<0) 탭 ----
        if wait_shuttle(pg, "asc", 2500):
            score_before = info(pg)["run"]
            tap_play(pg)
            pg.wait_for_timeout(70)
            w = info(pg)["run"]
            check(w["combo"] == 0 and w["stun"] > 0 and w["whiffs"] >= 1 and w["misses"] == score_before["misses"] and w["score"] == score_before["score"],
                  "헛발(상승 중 탭): 콤보 리셋 · 스턴 · 점수 유지 · 놓침 아님", {"combo": w["combo"], "stun": w["stun"], "misses": [score_before["misses"], w["misses"]]})
            check("헛발" in pg.inner_text("#ariaLive"), "헛발 안내 문구", pg.inner_text("#ariaLive"))
        else:
            check(False, "헛발 시험 — 상승 구간 대기 실패")

        # ---- 놓침: 이번 하강을 그냥 놓치게 둔다 ----
        m0 = info(pg)["run"]["misses"] if info(pg)["state"] == "PLAYING" else 99
        miss_ok = False
        t0 = time.time()
        while time.time() - t0 < 6:
            rr = info(pg)["run"]
            if rr["misses"] > m0 or rr["over"]:
                miss_ok = True
                break
            pg.wait_for_timeout(30)
        rr = info(pg)["run"]
        check(miss_ok and rr["misses"] == m0 + 1, "놓침: 제기가 지면에 닿으면 misses+1 (%d→%d)" % (m0, rr["misses"]), {"misses": rr["misses"]})
        check(("놓침" in pg.inner_text("#ariaLive") or "앗" in pg.inner_text("#ariaLive")) or rr["over"], "놓침 안내(aria-live)", pg.inner_text("#ariaLive"))
        if rr["over"]:
            pass
        else:
            # 리스폰 확인
            okr = wait_shuttle(pg, "respawned", 3000)
            check(okr, "놓침 뒤 0.70초 후 리스폰(y≈170)", info(pg)["run"]["shuttle"])

    # ---- 결과까지 (시간 건너뛰기 — 놓침 3회로 조기 종료) ----
    if info(pg)["state"] != "PLAYING":
        wait_playing(pg, 6000)
    pg.evaluate("() => __jegi.fastForward(45)")
    pg.wait_for_timeout(500)
    inf = info(pg)
    check(inf["state"] == "RESULT" and screen(pg) == "result", "판 종료 → 결과 화면", inf["state"])
    res = inf["lastResult"]
    rs = pg.evaluate("""() => ({ badgeHidden: document.getElementById('resBadge').hidden, badge: document.getElementById('resBadge').innerText,
      mode: document.getElementById('resMode').innerText, grade: document.getElementById('resGrade').innerText, score: document.getElementById('resScore').innerText,
      stats: document.getElementById('resStats').innerText, bonusHidden: document.getElementById('resBonus').hidden, meme: document.getElementById('resMeme').innerText,
      compareHidden: document.getElementById('resCompare').hidden, caption: document.getElementById('shareCaption').innerText,
      rankHead: document.getElementById('resRankHead').innerText, rank: document.getElementById('resRankList').innerText,
      btns: [...document.querySelectorAll('#screenResult button')].filter(b => b.offsetParent !== null).map(b => b.innerText.trim()),
      btnH: document.getElementById('btnRetry').getBoundingClientRect().height, homeH: document.getElementById('btnResultHome').getBoundingClientRect().height })""")
    check(str(res["score"]) == rs["score"], "결과 큰 점수 = 엔진 점수", [res["score"], rs["score"]])
    check(rs["grade"] == "「 " + res["grade"] + " 」", "등급 도장 = 점수 구간 등급 (%s)" % res["grade"], rs["grade"])
    check(res["kicks"].__str__() in rs["stats"] and ("최고 콤보 " + str(res["maxCombo"])) in rs["stats"] and ("PERFECT " + str(res["perfects"])) in rs["stats"] and ("놓침 " + str(res["misses"])) in rs["stats"], "통계줄 (개수·최고 콤보·PERFECT·놓침)", rs["stats"])
    check(res["bonus"] == 0 and rs["bonusHidden"], "놓침이 있어 무실점 보너스 없음", res["bonus"])
    check(len(rs["meme"]) > 4 and rs["meme"].startswith('"'), "밈 한 줄", rs["meme"])
    check(rs["compareHidden"], "일반 판: 도전 비교 배너 숨김")
    check(rs["badgeHidden"] is False and "새 최고" in rs["badge"], "첫 기록 → '새 최고!' 배지", rs["badge"])
    check("한 판 60초" in rs["mode"], "결과 모드 라벨 '한 판 60초'", rs["mode"])
    check("공유하기" in rs["btns"] and "결과 카드 저장" in rs["btns"] and "다시 하기" in rs["btns"] and "도전장 만들기" in rs["btns"] and "홈으로" in rs["btns"], "결과 버튼 5종", rs["btns"])
    check(rs["btnH"] >= 48 and rs["homeH"] >= 40, "결과 버튼 높이 48px 이상", [rs["btnH"], rs["homeH"]])
    check("보낼 기록: 최고 " in rs["caption"], "공유 캡션 '보낼 기록: 최고 N점'", rs["caption"])
    check("1." in rs["rank"] and "이 브라우저 기록 (한 판)" in rs["rankHead"], "이 브라우저 기록 Top 목록", [rs["rankHead"], rs["rank"][:60]])
    layout_ok(pg, "결과 390×844")
    shot(pg, "03_result.png")

    # ---- 닉네임 입력 → 설정 저장 ----
    pg.evaluate("() => __jegi.goHome()")
    pg.wait_for_timeout(250)
    check(screen(pg) == "home" and "최고" in pg.inner_text("#bestBasic") and "점" in pg.inner_text("#bestBasic"), "홈 복귀 · 한 판 최고 기록 표시 (%s)" % pg.inner_text("#bestBasic"))
    check("1." in pg.inner_text("#homeRankList") and "한 판" in pg.inner_text("#homeRankList"), "홈 Top 3 목록에 방금 기록", pg.inner_text("#homeRankList")[:80])
    pg.fill("#nickInput", "찬드")
    pg.dispatch_event("#nickInput", "blur")
    pg.wait_for_timeout(100)
    check(pg.evaluate("() => JSON.parse(localStorage.getItem('hancum.jegi.v1.settings')).nickname") == "찬드", "닉네임 '찬드' 설정 저장", pg.evaluate("() => localStorage.getItem('hancum.jegi.v1.settings')"))

    # 다시 결과로 가기 위해 다시 하기 대신: 홈에서 한 판 다시 → fastForward
    pg.tap("#modeBasic")
    okp = wait_playing(pg, 5000)
    check(okp, "두 번째 판 바로 시작 (연습 생략)")
    pg.evaluate("() => __jegi.fastForward(45)")
    pg.wait_for_timeout(400)
    check(info(pg)["state"] == "RESULT", "두 번째 판 결과")
    res2 = info(pg)["lastResult"]
    check(res2["isNew"] is False, "낮은 점수 → '새 최고' 아님", res2["isNew"])
    check(pg.evaluate("() => document.getElementById('resBadge').hidden") is True, "신기록 배지 숨김")

    # ---- 공유하기: 클립보드 문구 + 결과 카드 PNG 다운로드 ----
    best = pg.evaluate("() => JegiStorage.getBest('basic')")
    got_dl = None
    try:
        with pg.expect_download(timeout=8000) as dl:
            pg.click("#btnShare")
        got_dl = dl.value
    except Exception as e:
        check(False, "공유하기 → 카드 PNG 다운로드 이벤트", str(e)[:120])
    pg.wait_for_timeout(300)
    if got_dl is not None:
        fn = got_dl.suggested_filename
        pth = os.path.join(OUT, TAG + "share_" + fn)
        got_dl.save_as(pth)
        pi = png_info(pth)
        check(fn.startswith("jegi-card-") and fn.endswith(".png"), "공유 카드 파일명 jegi-card-YYYYMMDD.png (%s)" % fn, fn)
        check(pi and pi["w"] == 1080 and pi["h"] == 1350 and pi["fmt"] == "PNG" and pi["bytes"] > 20000, "공유 카드 PNG 1080×1350 (%s bytes)" % (pi and pi.get("bytes")), pi)
    clip = read_clip(pg)
    expected_prefix = "🎫 골목 제기왕 · 한 판 60초\n" + str(best["score"]) + "점 · " + str(best["kicks"]) + "개 · 최고 콤보 " + str(best["maxCombo"]) + " · 「" + pg.evaluate("(s) => JegiEngine.grade(s).label", best["score"]) + "」\n"
    check(clip.startswith(expected_prefix), "공유 문구: 최고 기록 기준 첫 줄·둘째 줄", clip[:80])
    check('"' in clip and "👉 https://play.hancum.com/games/jegi/?v=1&m=b&s=" in clip, "공유 문구에 밈 한 줄 + 도전장 URL", clip[-140:])
    try:
        u = [l for l in clip.split("\n") if l.startswith("👉 ")][0][2:]
        q = parse_qs(urlparse(u).query)
        check(q.get("v") == ["1"] and q.get("m") == ["b"] and q.get("s") == [str(res2["seed"])] and q.get("t") == [str(best["score"])] and q.get("k") == [str(best["kicks"])] and q.get("c") == [str(best["maxCombo"])] and q.get("n") == ["찬드"] and u.endswith("&n=%EC%B0%AC%EB%93%9C"),
              "도전장 URL 파라미터 v·m·s·t·k·c·n(한글 인코딩·맨 뒤) 정확", u)
    except Exception as e:
        check(False, "공유 문구 URL 파싱", str(e)[:100] + " / " + clip[-160:])
    check(pg.evaluate("() => document.getElementById('toast').hidden") is False and "복사" in pg.inner_text("#toast"), "토스트 '복사했어요 — 카톡에 붙여넣기'", pg.inner_text("#toast"))

    # ---- 결과 카드 저장 ----
    got2 = None
    try:
        with pg.expect_download(timeout=8000) as dl2:
            pg.click("#btnSaveCard")
        got2 = dl2.value
    except Exception as e:
        check(False, "결과 카드 저장 다운로드", str(e)[:120])
    if got2 is not None:
        pth2 = os.path.join(OUT, TAG + "card_" + got2.suggested_filename)
        got2.save_as(pth2)
        pi2 = png_info(pth2)
        check(got2.suggested_filename.startswith("jegi-result-") and pi2 and pi2["w"] == 1080 and pi2["h"] == 1350, "결과 카드 저장 PNG 1080×1350 (%s)" % got2.suggested_filename, pi2)

    # ---- 도전장 만들기 모달 ----
    pg.click("#btnMakeChallenge")
    pg.wait_for_timeout(200)
    modal = pg.evaluate("""() => ({ hidden: document.getElementById('challengeModal').hidden, desc: document.getElementById('challengeDesc').innerText,
      val: document.getElementById('challengeLink').value })""")
    check(not modal["hidden"] and "v=1&m=b&s=" in modal["val"] and "👉 https://play.hancum.com/games/jegi/" in modal["val"], "도전장 만들기 모달 (문구+링크)", modal["val"][:80])
    check("내 최고 " + str(best["score"]) + "점" in modal["desc"], "도전장 안내 문구에 내 최고 점수", modal["desc"])
    pg.click("#btnCopyChallenge")
    pg.wait_for_timeout(250)
    clip2 = read_clip(pg)
    check(clip2 == modal["val"], "도전장 '문구·링크 복사' = 모달 내용", clip2[:50])
    pg.click("#btnCloseModal")
    pg.wait_for_timeout(100)
    check(pg.evaluate("() => document.getElementById('challengeModal').hidden") is True, "도전장 모달 닫기")

    # ---- 다시 하기 → 카운트다운 → 플레이 ----
    pg.click("#btnRetry")
    pg.wait_for_timeout(150)
    check(info(pg)["state"] == "COUNTDOWN", "다시 하기 → 카운트다운", info(pg)["state"])
    okp = wait_playing(pg, 5000)
    inf = info(pg)
    check(okp and inf["run"]["score"] == 0 and inf["run"]["kicks"] == 0, "다시 하기 → 새 판 (점수 0)", inf["run"] and inf["run"]["score"])
    pg.evaluate("() => __jegi.fastForward(45)")
    pg.wait_for_timeout(300)
    check(info(pg)["state"] == "RESULT", "다시 하기 판 종료")
    pg.click("#btnResultHome")
    pg.wait_for_timeout(200)
    check(screen(pg) == "home" and info(pg)["state"] == "HOME", "홈으로 → HOME")

    # ---- 헐랭이 (challenge) ----
    pg.tap("#modeChallenge")
    okp = wait_playing(pg, 6000)
    inf = info(pg)
    check(okp and inf["run"]["mode"] == "challenge" and inf["run"]["remaining"] is None, "헐랭이 시작 — 시간 제한 없음", {"mode": inf["run"] and inf["run"]["mode"], "rem": inf["run"] and inf["run"]["remaining"]})
    hb = pg.evaluate("() => ({ barVis: document.getElementById('hudBar').parentNode.style.visibility, timer: document.getElementById('hudTimer').innerText })")
    check(hb["barVis"] == "hidden" and hb["timer"].startswith("0:0"), "헐랭이 HUD: 경과 시간 표시 · 게이지 숨김", hb)
    pg.wait_for_timeout(450)
    inf = info(pg)
    check(info(pg)["state"] == "PLAYING" and inf["run"]["elapsed"] >= 0.35 and inf["run"]["remaining"] is None, "헐랭이 시간 제한 없이 계속 (%.2fs 경과)" % inf["run"]["elapsed"], {"elapsed": inf["run"]["elapsed"], "state": info(pg)["state"]})
    # 한 번 놓치면 즉시 종료
    t0 = time.time()
    while time.time() - t0 < 6 and info(pg)["state"] == "PLAYING":
        pg.wait_for_timeout(60)
    inf = info(pg)
    check(inf["state"] == "RESULT" and inf["lastResult"]["endReason"] == "miss" and inf["lastResult"]["misses"] == 1, "헐랭이: 놓침 1회 → 즉시 종료", inf["state"])
    check(inf["lastResult"]["bonus"] == 0 and "헐랭이" in pg.inner_text("#resMode"), "헐랭이 결과: 보너스 0 · 모드 라벨", [inf["lastResult"]["bonus"], pg.inner_text("#resMode")])
    pg.click("#btnResultHome")
    pg.wait_for_timeout(200)

    # ---- 오늘의 제기 (daily) ----
    pg.tap("#modeDaily")
    okp = wait_playing(pg, 6000)
    inf = info(pg)
    dseed = pg.evaluate("() => JegiEngine.kstSeed()")
    check(okp and inf["run"]["mode"] == "daily" and inf["run"]["seed"] == dseed, "오늘의 제기: 오늘 KST 시드 %d 사용" % dseed, {"seed": inf["run"] and inf["run"]["seed"], "expect": dseed})
    pg.evaluate("() => __jegi.fastForward(45)")
    pg.wait_for_timeout(350)
    bd = pg.evaluate("() => JegiStorage.getBest('daily')")
    check(info(pg)["state"] == "RESULT" and bd and bd.get("date") == pg.evaluate("() => JegiEngine.kstDateStr()"), "오늘의 제기 결과 → 오늘 날짜 최고 기록 저장", bd)

    assert_logs(bag, "시나리오 A")
    ctx.close()

    # ============================================================
    print("== B) 도전장 링크 수신 → 같은 시드·목표·비교 배너·도전 성공 공유 ==")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
    pg = ctx.new_page()
    bag = new_bag()
    attach_logs(pg, bag)
    inc_url = BASE_Q + "&v=1&m=b&s=12345678&t=10&k=3&c=2&n=%EC%B0%AC%EB%93%9C"
    pg.goto(inc_url, wait_until="load")
    pg.wait_for_timeout(600)
    ban = pg.evaluate("() => ({ hidden: document.getElementById('incomingBanner').hidden, text: document.getElementById('incomingText').innerText, btn: document.getElementById('btnIncomingGo').innerText, ss: sessionStorage.getItem('hancum.jegi.v1.incoming') })")
    check(not ban["hidden"] and ban["text"] == "찬드 님의 기록 10점 (3개) — 넘어 보세요!", "홈 도전장 배너 '찬드 님의 기록 10점 (3개) — 넘어 보세요!'", ban)
    check("도전" in ban["btn"] and ban["ss"] and "12345678" in ban["ss"], "도전 버튼 · sessionStorage 1회용 저장", ban["btn"])
    layout_ok(pg, "도전장 배너 홈 390×844")
    shot(pg, "04_incoming_home.png")
    pg.click("#btnIncomingGo")
    pg.wait_for_timeout(350)
    # 첫 실행 연습 → 건너뛰기
    if info(pg)["run"] and info(pg)["run"]["practice"]:
        check(pg.evaluate("() => !document.getElementById('practiceGuide').hidden"), "도전장 진입도 첫 실행 연습 안내")
        pg.click("#btnSkipPractice")
        pg.wait_for_timeout(200)
        check(info(pg)["state"] == "COUNTDOWN", "연습 건너뛰기 → 카운트다운", info(pg)["state"])
    okp = wait_playing(pg, 6000)
    inf = info(pg)
    check(okp and inf["run"]["seed"] == 12345678 and inf["run"]["target"] == 10 and inf["context"]["hasIncoming"], "도전장: 같은 시드(12345678)·목표 10으로 시작", {"seed": inf["run"] and inf["run"]["seed"], "target": inf["run"] and inf["run"]["target"]})
    tg = pg.evaluate("() => ({ hidden: document.getElementById('hudTarget').hidden, text: document.getElementById('hudTarget').innerText })")
    check(not tg["hidden"] and tg["text"] == "목표 10", "HUD '목표 10' 표시", tg)
    check(inf["pendingIncoming"] is None, "도전장 소비(1회용) — pendingIncoming 비움")
    # 2킥 (10 + 10 = 20점) → 10점 넘기기
    for _ in range(2):
        if wait_shuttle(pg, "desc_zone", 5000):
            tap_play(pg)
            pg.wait_for_timeout(120)
    sc = info(pg)["run"]["score"]
    check(sc >= 20, "도전 판에서 2킥 성공 (%d점)" % sc, sc)
    pg.evaluate("() => __jegi.fastForward(45)")
    pg.wait_for_timeout(400)
    inf = info(pg)
    check(inf["state"] == "RESULT", "도전 판 종료")
    cmp = pg.evaluate("() => ({ hidden: document.getElementById('resCompare').hidden, text: document.getElementById('resCompare').innerText, cls: document.getElementById('resCompare').className })")
    check(not cmp["hidden"] and cmp["text"].startswith("찬드 10점 vs 나 ") and "이겼다" in cmp["text"] and "win" in cmp["cls"], "비교 배너 '%s'" % cmp["text"], cmp)
    # 도전 성공 공유 문구
    try:
        with pg.expect_download(timeout=8000) as dl:
            pg.click("#btnShare")
        dl.value.save_as(os.path.join(OUT, TAG + "victory_" + dl.value.suggested_filename))
    except Exception as e:
        check(False, "도전 성공 공유 다운로드", str(e)[:100])
    pg.wait_for_timeout(300)
    ctext = read_clip(pg)
    check(ctext.startswith("🎫 골목 제기왕 · 도전 성공!" + chr(10) + "찬드 님의 10점을 ") and "?v=1&m=b&s=12345678&t=" in ctext and "&n=" not in ctext and ctext.endswith("&c=2"), "도전 성공 공유 문구 템플릿(닉네임 없으면 n 생략)", repr(ctext))
    assert_logs(bag, "시나리오 B")
    ctx.close()

    # ============================================================
    print("== C) 변조 URL 무력화 ==")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page()
    bag = new_bag()
    attach_logs(pg, bag)
    pg.goto(BASE_Q + "&v=1&m=b&s=1&t=9999999&k=1&c=1&n=%3Cscript%3Ewindow.__xss%3D1%3C/script%3E", wait_until="load")
    pg.wait_for_timeout(500)
    r = pg.evaluate("() => ({ hidden: document.getElementById('incomingBanner').hidden, xss: window.__xss || 0, scripts: document.querySelectorAll('script').length, html: document.getElementById('incomingText').innerText, pend: __jegi.info().pendingIncoming })")
    check(r["hidden"] is True and r["pend"] is None and not r["xss"], "t=9999999(범위 밖)·<script> 닉네임 → 도전장 무시·주입 0", r)
    check(pg.title().startswith("골목 제기왕"), "홈 정상 로드")
    pg.goto(URL + "&v=1&m=z&s=abc&t=-5&k=99999&c=1&n=%ED%95%9C%EA%B8%80%EC%9D%B4%EB%A6%84%EB%84%88%EB%AC%B4%EA%B9%80", wait_until="load")
    pg.wait_for_timeout(400)
    r2 = pg.evaluate("() => ({ hidden: document.getElementById('incomingBanner').hidden, pend: __jegi.info().pendingIncoming })")
    check(r2["hidden"] is True and r2["pend"] is None, "m=z·s=abc·t=-5·9자 초과 닉네임 → 전부 무시", r2)
    assert_logs(bag, "시나리오 C")
    ctx.close()

    # ============================================================
    print("== D) localStorage 차단(시크릿 모드)에서도 플레이 ==")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    ctx.add_init_script("""(() => { const thrower = function () { throw new DOMException('blocked', 'SecurityError'); };
      Object.defineProperty(window, 'localStorage', { get: thrower }); Object.defineProperty(window, 'sessionStorage', { get: thrower }); })();""")
    pg = ctx.new_page()
    bag = new_bag()
    attach_logs(pg, bag)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(600)
    inf = info(pg)
    check(screen(pg) == "home" and inf["storageOk"] is False, "저장소 차단 → 메모리 대체로 홈 정상", inf["storageOk"])
    pg.tap("#modeBasic")
    pg.wait_for_timeout(300)
    for _ in range(3):
        if wait_shuttle(pg, "desc_zone", 5000):
            tap_play(pg)
            pg.wait_for_timeout(100)
    pg.wait_for_timeout(150)
    check(info(pg)["state"] == "COUNTDOWN", "차단 환경에서도 연습 3킥 → 카운트다운")
    okp = wait_playing(pg, 6000)
    check(okp, "차단 환경에서도 본 게임 시작")
    pg.evaluate("() => __jegi.fastForward(45)")
    pg.wait_for_timeout(350)
    check(info(pg)["state"] == "RESULT" and info(pg)["lastResult"] is not None, "차단 환경에서도 결과 화면까지 진행")
    assert_logs(bag, "시나리오 D")
    ctx.close()

    # ============================================================
    print("== E) 강제 다크 모드 3중 방어 ==")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, color_scheme="dark")
    pg = ctx.new_page()
    bag = new_bag()
    attach_logs(pg, bag)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(500)
    dk = pg.evaluate("""() => { const cs = getComputedStyle(document.getElementById('app')); const hb = getComputedStyle(document.body);
      const logo = getComputedStyle(document.querySelector('.home-logo'));
      return { appBg: cs.backgroundColor, bodyBg: hb.backgroundColor, bodyColor: hb.color, logo: logo.color, csScheme: getComputedStyle(document.documentElement).colorScheme,
        filter: cs.filter, darkMatch: matchMedia('(prefers-color-scheme: dark)').matches }; }""")
    check(dk["darkMatch"] is True and dk["appBg"] == "rgb(246, 239, 221)" and dk["bodyBg"] == "rgb(220, 205, 174)" and dk["logo"] == "rgb(42, 33, 24)", "다크 환경에서도 한지 배경·먹색 글자 유지", dk)
    check(dk["csScheme"] == "light only" and dk["filter"] == "none", "color-scheme light only · 필터 반전 없음", dk)
    assert_logs(bag, "시나리오 E")
    ctx.close()

    # ============================================================
    print("== F) reduced-motion ==")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, reduced_motion="reduce")
    pg = ctx.new_page()
    bag = new_bag()
    attach_logs(pg, bag)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(400)
    check(info(pg)["reduceMotion"] is True, "prefers-reduced-motion: reduce 감지 → 화면 흔들림·파티클 생략")
    assert_logs(bag, "시나리오 F")
    ctx.close()

    # ============================================================
    print("== G) 다른 화면 크기: 360×780 · 430×932 · 1280×800 ==")
    for (vw, vh, mob) in [(360, 780, True), (430, 932, True), (1280, 800, False)]:
        ctx = b.new_context(viewport={"width": vw, "height": vh}, device_scale_factor=2, is_mobile=mob, has_touch=mob)
        ctx.add_init_script("try { localStorage.setItem('hancum.jegi.v1.tut', '1'); } catch (e) {}")
        pg = ctx.new_page()
        bag = new_bag()
        attach_logs(pg, bag)
        pg.goto(URL, wait_until="load")
        pg.wait_for_timeout(500)
        layout_ok(pg, "홈 %d×%d" % (vw, vh))
        vis = pg.evaluate("""() => { const ih = innerHeight, iw = innerWidth; const ids = ['modeBasic','modeChallenge','modeDaily','btnHomeChallenge','nickInput','ptr']; const out = {};
          for (const id of ['modeBasic','modeChallenge','modeDaily','btnHomeChallenge','nickInput']) { const r = document.getElementById(id).getBoundingClientRect(); out[id] = r.bottom <= ih + 0.5 && r.top >= 0 && r.left >= 0 && r.right <= iw + 0.5; }
          return out; }""")
        check(all(vis.values()), "홈 %d×%d: 모드·CTA·닉네임 입력 모두 화면 안" % (vw, vh), vis)
        (pg.tap if mob else pg.click)("#modeBasic")
        okp = wait_playing(pg, 6000)
        check(okp, "%d×%d: 바로 플레이 진입" % (vw, vh))
        cv = pg.evaluate("() => { const r = document.getElementById('gameCanvas').getBoundingClientRect(); const a = document.querySelector('.app').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), aw: Math.round(a.width), ih: innerHeight }; }")
        check(cv["w"] == cv["aw"] and cv["h"] == cv["ih"], "%d×%d: 캔버스가 앱 화면 전체 채움" % (vw, vh), cv)
        layout_ok(pg, "플레이 %d×%d" % (vw, vh))
        pg.evaluate("() => __jegi.fastForward(45)")
        pg.wait_for_timeout(350)
        check(info(pg)["state"] == "RESULT", "%d×%d: 결과 화면 도달" % (vw, vh))
        layout_ok(pg, "결과 %d×%d" % (vw, vh))
        rb = pg.evaluate("""() => { const ih = innerHeight; const out = {};
          for (const id of ['btnShare','btnSaveCard','btnRetry','btnMakeChallenge','btnResultHome']) { const r = document.getElementById(id).getBoundingClientRect(); out[id] = Math.round(r.bottom) <= ih + 0.5; }
          return out; }""")
        check(all(rb.values()), "%d×%d: 결과 버튼 5개 모두 화면 안(스크롤 0)" % (vw, vh), rb)
        assert_logs(bag, "%d×%d" % (vw, vh))
        ctx.close()

    # ============================================================
    print("== H) 용량 예산 (gzip) ==")
    total_gz = 0
    parts = []
    for rel in ["index.html", "style.css", "js/storage.js", "js/audio.js", "js/game.js", "js/share.js", "js/main.js", "assets/icon.svg"]:
        pth = os.path.join(GAME, rel)
        raw = open(pth, "rb").read()
        gz = len(gzip.compress(raw, 9))
        total_gz += gz
        parts.append("%s %.1fKB→%.1fKB" % (rel, len(raw) / 1024.0, gz / 1024.0))
    print("   ", " · ".join(parts))
    check(total_gz <= 60 * 1024, "HTML+CSS+JS+SVG gzip 합계 %.1fKB ≤ 60KB" % (total_gz / 1024.0), total_gz)

    b.close()

passed = sum(1 for r in report["checks"] if r["ok"])
failed = len(report["checks"]) - passed
report["passed"] = passed
report["failed"] = failed
report["fails"] = fails
out_json = os.path.join(OUT, TAG + "qa_report.json")
with open(out_json, "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)
print("\n=== 골목 제기왕 QA (%s): %d/%d PASS, %d FAIL ===" % ("LIVE" if LIVE else "LOCAL", passed, len(report["checks"]), failed))
if failed:
    for x in fails:
        print("  FAIL:", x)
print("report:", out_json)
sys.exit(1 if failed else 0)
