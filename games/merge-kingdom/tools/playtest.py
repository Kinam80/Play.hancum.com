#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
MERGE KINGDOM 모바일(390×844) 플레이테스트 — Playwright
실제로 생산·드래그 합성·3개 합성·퀘스트 수령·건설·지역 화면·저장/복구를
플레이해 보며 확인한다.

    LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu \
        python3 tools/playtest.py
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = "/workspace/Play.hancum.com"
GAME_DIR = os.path.join(ROOT, "games", "merge-kingdom")
SHOTS = os.environ.get("MK_SHOTS", "/workspace/.work/shots-merge")
os.makedirs(SHOTS, exist_ok=True)

FAILS = []
NOTES = []


def check(cond, msg):
    if cond:
        print("  OK   %s" % msg)
    else:
        print("  FAIL %s" % msg)
        FAILS.append(msg)


def note(msg):
    NOTES.append(msg)
    print("  ..   %s" % msg)


def shot(page, name):
    path = os.path.join(SHOTS, name)
    page.screenshot(path=path)
    return path


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, httpd.server_address[1]


def main():
    httpd, port = serve()
    base = "http://127.0.0.1:%d/games/merge-kingdom/" % port
    console_errors = []
    failed_requests = []

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(
            viewport={"width": 390, "height": 844},
            device_scale_factor=2,
            is_mobile=True,
            has_touch=True,
        )
        page = ctx.new_page()
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: console_errors.append("PAGEERROR " + str(e)))
        page.on("response", lambda r: failed_requests.append("%s %s" % (r.status, r.url)) if r.status >= 400 else None)

        print("\n== 1. 첫 화면 ==")
        page.goto(base, wait_until="networkidle")
        page.wait_for_timeout(800)
        check(page.evaluate("document.documentElement.scrollWidth") == 390, "scrollWidth === 390")
        summary = page.evaluate("__mk.summary()")
        check(summary["empty"] >= 45, "보드 빈 칸 %d개 (63칸 중)" % summary["empty"])
        check(summary["level"] == 1, "새 왕국 레벨 1")
        shot(page, "01-start.png")

        print("\n== 2. 생산기 ==")
        before = page.evaluate("__mk.summary()")
        page.locator('#prodStrip .prod').first.click()
        page.wait_for_timeout(300)
        after = page.evaluate("__mk.summary()")
        check(after["filled"] == before["filled"] + 1, "농장 생산 → 보드 +1칸")
        check(after["energy"] == before["energy"] - 3, "에너지 -3 (%d → %d)" % (before["energy"], after["energy"]))
        charges = page.evaluate("MK.Engine.state.producers.farm.charges")
        check(charges == 7, "농장 충전 8 → 7")
        shot(page, "02-produce.png")

        print("\n== 3. 드래그 합성 (밀 2개 → 곡물) ==")
        cells = page.evaluate(
            """() => {
              const b = MK.Engine.state.board;
              const out = [];
              b.forEach((it, i) => { if (it && it.id === 'food_01') out.push(i); });
              return out;
            }"""
        )
        check(len(cells) >= 2, "밀 2개 이상 (지금 %d개)" % len(cells))
        box = page.evaluate(
            """(cells) => {
              const ui = MK.UI, cv = document.getElementById('board');
              const r = cv.getBoundingClientRect();
              const pos = (c) => ({
                x: r.left + ui.ox + (c % 7) * ui.cell + ui.cell / 2,
                y: r.top + ui.oy + Math.floor(c / 7) * ui.cell + ui.cell / 2
              });
              return [pos(cells[0]), pos(cells[1])];
            }""",
            cells
        )
        page.mouse.move(box[0]["x"], box[0]["y"])
        page.mouse.down()
        page.mouse.move(box[0]["x"] + 8, box[0]["y"] - 8, steps=3)
        page.mouse.move(box[1]["x"], box[1]["y"], steps=10)
        page.mouse.up()
        page.wait_for_timeout(450)
        merged = page.evaluate(
            """() => {
              const b = MK.Engine.state.board;
              let food = 0, grain = 0;
              b.forEach((it) => { if (!it) return; if (it.id === 'food_01') food++; if (it.id === 'food_02') grain++; });
              return { food, grain, merges: MK.Engine.state.stats.merges };
            }"""
        )
        check(merged["grain"] >= 1, "곡물(food_02) 생성")
        check(merged["merges"] >= 1, "합성 카운터 %d" % merged["merges"])
        shot(page, "03-merge.png")

        print("\n== 4. 3개 합성 (같은 아이템 3개 → 2개) ==")
        page.evaluate("""() => {
          const E = MK.Engine, s = E.state;
          s.board = new Array(63).fill(null);
          s.board[30] = {id:'wood_01', born:Date.now()-900};
          s.board[31] = {id:'wood_01', born:Date.now()-900};
          s.board[32] = {id:'wood_01', born:Date.now()-900};
          E.emit('change',{reason:'test'});
        }""")
        page.wait_for_timeout(200)
        box = page.evaluate(
            """() => {
              const ui = MK.UI, cv = document.getElementById('board');
              const r = cv.getBoundingClientRect();
              const pos = (c) => ({
                x: r.left + ui.ox + (c % 7) * ui.cell + ui.cell / 2,
                y: r.top + ui.oy + Math.floor(c / 7) * ui.cell + ui.cell / 2
              });
              return [pos(30), pos(31)];
            }"""
        )
        page.mouse.move(box[0]["x"], box[0]["y"])
        page.mouse.down()
        page.mouse.move(box[0]["x"] + 6, box[0]["y"] + 6, steps=2)
        page.mouse.move(box[1]["x"], box[1]["y"], steps=8)
        page.mouse.up()
        page.wait_for_timeout(400)
        three = page.evaluate(
            """() => {
              const b = MK.Engine.state.board;
              let logs = 0, split = 0;
              b.forEach((it) => { if (!it) return; if (it.id === 'wood_01') logs++; if (it.id === 'wood_02') split++; });
              return { logs, split };
            }"""
        )
        check(three["split"] == 2, "3개 합성 → 장작 2개 (실제 %d)" % three["split"])
        check(three["logs"] == 0, "통나무 3개 모두 소모")
        shot(page, "04-merge3.png")

        print("\n== 5. 퀘스트 ==")
        page.evaluate("""() => {
          const E = MK.Engine; E.state.counts['produced:food_01'] = 5;
          E.emit('change',{reason:'test'});
        }""")
        page.wait_for_timeout(500)
        quest = page.evaluate("MK.Engine.quest()")
        check(quest.get("ready") is True, "q01 보상 준비 완료")
        page.locator('#questLine .qclaim').click()
        page.wait_for_timeout(500)
        after_q = page.evaluate("__mk.summary()")
        check(after_q["questIdx"] == 1, "퀘스트 진행 %d" % after_q["questIdx"])
        check(after_q["gold"] > 120, "보상 골드 지급 (%d G)" % after_q["gold"])

        print("\n== 6. 건설 (주택) ==")
        page.locator('.tabbar button[data-tab="map"]').click()
        page.wait_for_timeout(500)
        page.evaluate("() => { __mk.give('wood_01', 3); __mk.give('stone_01', 3); }")
        page.wait_for_timeout(200)
        page.locator('[data-bld="house"]').click()
        page.wait_for_timeout(400)
        shot(page, "05-build-sheet.png")
        can = page.evaluate("MK.Engine.canBuild('house')")
        note("주택 건설 가능: %s" % json.dumps(can, ensure_ascii=False)[:120])
        if can.get("ok"):
            page.locator('[data-act="do-build"]').click()
            page.wait_for_timeout(500)
            built = page.evaluate("MK.Engine.state.buildings.house")
            check(built == 1, "주택 건설 완료")
            check(page.evaluate("MK.Engine.residents()") >= 4, "주민 %d명 (본성+주택)" % page.evaluate("MK.Engine.residents()"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        shot(page, "06-map.png")

        print("\n== 7. 도감 · 퀘스트 화면 ==")
        page.locator('.tabbar button[data-tab="dex"]').click()
        page.wait_for_timeout(400)
        dex = page.evaluate("document.querySelectorAll('#dexGrid .dcell').length")
        check(dex == 36, "도감 36칸 (실제 %d)" % dex)
        shot(page, "07-dex.png")
        page.locator('.tabbar button[data-tab="quest"]').click()
        page.wait_for_timeout(400)
        qn = page.evaluate("document.querySelectorAll('#questList .qitem').length")
        check(qn == 34, "퀘스트 34개 (실제 %d)" % qn)
        shot(page, "08-quest.png")

        print("\n== 8. 설정 시트 ==")
        page.locator('.tabbar button[data-tab="settings"]').click()
        page.wait_for_timeout(400)
        check(page.locator('#sheet .toggle').count() == 2, "설정 시트에 소리 토글 2개")
        shot(page, "09-settings.png")
        page.locator('#scrim').click()
        page.wait_for_timeout(300)
        page.locator('.tabbar button[data-tab="kingdom"]').click()
        page.wait_for_timeout(300)

        print("\n== 8-1. 장터 ==")
        gold0 = page.evaluate("MK.Engine.state.gold")
        filled0 = page.evaluate("MK.Engine.state.board.filter(Boolean).length")
        page.locator('#btnShop').click()
        page.wait_for_timeout(400)
        check(page.locator('#sheet .shopcell').count() == 6, "장터에 기본 재료 6종")
        page.locator('#sheet .shopcell').first.click()
        page.wait_for_timeout(400)
        check(page.evaluate("MK.Engine.state.gold") == gold0 - 30, "구입 후 골드 -30")
        check(page.evaluate("MK.Engine.state.board.filter(Boolean).length") == filled0 + 1, "구입 아이템 보드에 놓임")
        page.locator('#sheet .icon-close').click()
        page.wait_for_timeout(300)

        print("\n== 8-2. 보관함 ==")
        page.evaluate("""() => {
          const E = MK.Engine;
          E.state.board = new Array(63).fill(null);
          E.state.board[30] = { id: 'wood_01', born: Date.now() - 900 };
          E.emit('change', { reason: 'test' });
        }""")
        page.wait_for_timeout(300)
        pos = page.evaluate("""() => {
          const ui = MK.UI, r = document.getElementById('board').getBoundingClientRect();
          return { x: r.left + ui.ox + (30 % 7) * ui.cell + ui.cell / 2,
                   y: r.top + ui.oy + Math.floor(30 / 7) * ui.cell + ui.cell / 2 };
        }""")
        page.mouse.click(pos["x"], pos["y"])
        page.wait_for_timeout(300)
        check(page.locator('#selBar').is_visible(), "아이템 탭 → 선택 바")
        page.locator('#selBar [data-act="sel-store"]').click()
        page.wait_for_timeout(300)
        check(page.evaluate("MK.Engine.state.storage.length") == 1, "보관함에 1개")
        page.locator('#btnStorage').click()
        page.wait_for_timeout(400)
        check(page.locator('#sheet .storecell').count() == 1, "보관함 시트에 아이템")
        page.locator('#sheet .storecell').first.click()
        page.wait_for_timeout(400)
        check(page.evaluate("MK.Engine.state.storage.length") == 0, "꺼내면 보관함 0")

        print("\n== 8-3. 주민 배치 ==")
        page.evaluate("""() => {
          const E = MK.Engine;
          E.state.buildings.house = 3;
          E.emit('change', { reason: 'test' });
        }""")
        res = page.evaluate("MK.Engine.residents()")
        check(res == 14, "주택 Lv.3 → 주민 %d명" % res)
        page.locator('.tabbar button[data-tab="map"]').click()
        page.wait_for_timeout(400)
        page.locator('#btnJobs').click()
        page.wait_for_timeout(400)
        page.locator('#sheet [data-act="job"][data-id="farmer"][data-d="1"]').click()
        page.wait_for_timeout(400)
        check(page.evaluate("MK.Engine.state.jobs.farmer") == 1, "농부 1명 배치")
        b0 = page.evaluate("MK.Engine.chainBonus('food')")
        check(b0 > 0.05, "식량 생산 보너스 %.2f" % b0)
        page.locator('#sheet .icon-close').click()
        page.wait_for_timeout(300)

        print("\n== 8-4. 건물 업그레이드 ==")
        page.evaluate("""() => {
          const E = MK.Engine;
          E.state.gold = 5000;
          ['wood_02','wood_02','wood_02','wood_02','wood_02','wood_02','wood_02','stone_02','stone_02','stone_02','stone_02','stone_02','stone_02'].forEach((id) => __mk.give(id, 1));
          E.emit('change', { reason: 'test' });
        }""")
        page.wait_for_timeout(300)
        page.locator('[data-bld="house"]').click()
        page.wait_for_timeout(400)
        lv0 = page.evaluate("MK.Engine.state.buildings.house")
        if page.locator('[data-act="do-upgrade"]').count() and not page.locator('[data-act="do-upgrade"]').is_disabled():
            page.locator('[data-act="do-upgrade"]').click()
            page.wait_for_timeout(400)
            check(page.evaluate("MK.Engine.state.buildings.house") == lv0 + 1, "주택 Lv.%d → Lv.%d" % (lv0, lv0 + 1))
        else:
            check(False, "업그레이드 버튼 사용 가능")
        page.keyboard.press("Escape")
        page.wait_for_timeout(350)

        print("\n== 8-5. 지역 개방 (고대의 숲) ==")
        page.evaluate("""() => {
          const E = MK.Engine;
          E.state.level = 20; E.state.gold = 9000; E.state.buildings.wall = 1;
          ['wood_04','wood_04','stone_03','stone_03'].forEach((id) => __mk.give(id, 1));
          E.emit('change', { reason: 'test' });
        }""")
        page.wait_for_timeout(400)
        node = page.evaluate("""() => {
          const ui = MK.UI, cv = document.getElementById('mapCanvas'), r = cv.getBoundingClientRect();
          const n = MK.Art.mapNodes(ui.mapW, ui.mapH).find((x) => x.id === 'forest');
          return { x: r.left + n.x, y: r.top + n.y };
        }""")
        page.mouse.click(node["x"], node["y"])
        page.wait_for_timeout(500)
        check(page.locator('#sheet [data-act="do-region"]').count() == 1, "지역 시트 열림")
        page.locator('#sheet [data-act="do-region"]').click()
        page.wait_for_timeout(600)
        check('forest' in page.evaluate("MK.Engine.state.regions"), "고대의 숲 개방")
        page.locator('.tabbar button[data-tab="kingdom"]').click()
        page.wait_for_timeout(500)
        names = page.evaluate("[...document.querySelectorAll('#prodStrip .prod-name')].map(e=>e.textContent)")
        check('생명의 샘' in names, "지역 생산기 '생명의 샘' 등장: %s" % names)
        shot(page, "11-region-forest.png")

        print("\n== 9. 저장/복구 ==")
        page.evaluate("MK.UI.saveNow()")
        page.wait_for_timeout(400)
        before_reload = page.evaluate("__mk.summary()")
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(900)
        after_reload = page.evaluate("__mk.summary()")
        check(after_reload["level"] == before_reload["level"], "레벨 유지 %d" % after_reload["level"])
        check(after_reload["gold"] == before_reload["gold"], "골드 유지 %d" % after_reload["gold"])
        check(after_reload["filled"] == before_reload["filled"], "보드 유지 %d칸" % after_reload["filled"])
        check(after_reload["questIdx"] == before_reload["questIdx"], "퀘스트 진행 유지")
        check(after_reload["buildings"] == before_reload["buildings"], "건물 유지")
        shot(page, "10-reload.png")

        print("\n== 10. 레이아웃 ==")
        layout = page.evaluate(
            """() => {
              const app = document.querySelector('.app').getBoundingClientRect();
              const hud = document.querySelector('.hud').getBoundingClientRect();
              const dock = document.querySelector('.dock').getBoundingClientRect();
              const nav = document.querySelector('.tabbar').getBoundingClientRect();
              const board = document.getElementById('board').getBoundingClientRect();
              return {app:[app.width,app.height], hud:[hud.top,hud.bottom], board:[board.top,board.bottom],
                      dock:[dock.top,dock.bottom], nav:[nav.top,nav.bottom],
                      scrollW: document.documentElement.scrollWidth};
            }"""
        )
        check(layout["scrollW"] == 390, "가로 스크롤 없음")
        check(abs(layout["hud"][0] - 0) < 1, "HUD가 화면 맨 위")
        check(layout["board"][1] <= layout["dock"][0] + 1, "보드와 독이 겹치지 않음")
        check(abs(layout["nav"][1] - 844) < 1.5, "내비게이션이 화면 맨 아래 (%.1f)" % layout["nav"][1])
        note("레이아웃 %s" % json.dumps(layout))

        print("\n== 결과 ==")
        check(not console_errors, "콘솔 에러 없음: %s" % (console_errors[:3] if console_errors else "0건"))
        check(not failed_requests, "404/실패 요청 없음: %s" % (failed_requests[:3] if failed_requests else "0건"))
        browser.close()

    httpd.shutdown()
    print("\n실패 %d건 / 참고 %d건" % (len(FAILS), len(NOTES)))
    if FAILS:
        for f in FAILS:
            print("  - " + f)
        sys.exit(1)


if __name__ == "__main__":
    main()
