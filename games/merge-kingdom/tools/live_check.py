#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""라이브 검증: https://play.hancum.com/games/merge-kingdom/ + 포털 카드"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

OUT = "/workspace/.work/shots-merge"
os.makedirs(OUT, exist_ok=True)
FAILS = []


def check(cond, msg):
    print(("  OK   " if cond else "  FAIL ") + msg)
    if not cond:
        FAILS.append(msg)


def main():
    errors = []
    bad = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                            is_mobile=True, has_touch=True)
        page = ctx.new_page()
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)))
        page.on("response", lambda r: bad.append("%s %s" % (r.status, r.url)) if r.status >= 400 else None)

        print("\n== 라이브 게임 페이지 ==")
        r = page.goto("https://play.hancum.com/games/merge-kingdom/", wait_until="networkidle", timeout=45000)
        check(r.status == 200, "HTTP %d" % r.status)
        page.wait_for_timeout(1200)
        check("머지 킹덤" in page.title(), "title: %s" % page.title())
        check(page.evaluate("document.documentElement.scrollWidth") == 390, "scrollHeight/width 390")
        s = page.evaluate("__mk && __mk.summary()")
        check(bool(s), "게임 초기화: %s" % json.dumps(s, ensure_ascii=False)[:120])
        # 생산 + 합성
        page.locator('#prodStrip .prod').first.click()
        page.wait_for_timeout(400)
        after = page.evaluate("__mk.summary()")
        check(after["filled"] == s["filled"] + 1, "생산 동작 (보드 %d→%d)" % (s["filled"], after["filled"]))
        page.evaluate("""() => {
          const E = MK.Engine;
          E.state.board = new Array(63).fill(null);
          E.state.board[30] = {id:'wood_01', born: Date.now()-900};
          E.state.board[31] = {id:'wood_01', born: Date.now()-900};
          E.emit('change',{reason:'test'});
        }""")
        page.wait_for_timeout(250)
        pos = page.evaluate("""() => {
          const ui = MK.UI, r = document.getElementById('board').getBoundingClientRect();
          const q = (c) => ({x: r.left + ui.ox + (c%7)*ui.cell + ui.cell/2,
                             y: r.top + ui.oy + Math.floor(c/7)*ui.cell + ui.cell/2});
          return [q(30), q(31)];
        }""")
        page.mouse.move(pos[0]["x"], pos[0]["y"]); page.mouse.down()
        page.mouse.move(pos[0]["x"]+7, pos[0]["y"]+7, steps=2)
        page.mouse.move(pos[1]["x"], pos[1]["y"], steps=8)
        page.mouse.up()
        page.wait_for_timeout(500)
        merged = page.evaluate("MK.Engine.state.stats.merges")
        tier2 = page.evaluate("MK.Engine.state.board.filter(i=>i&&i.id==='wood_02').length")
        check(merged >= 1 and tier2 == 1, "드래그 합성 (merges=%d, wood_02=%d)" % (merged, tier2))
        page.evaluate("MK.UI.saveNow()")
        page.wait_for_timeout(300)
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(900)
        kept = page.evaluate("MK.Engine.state.board.filter(i=>i&&i.id==='wood_02').length")
        check(kept == 1, "새로고침 후 진행 유지")
        page.screenshot(path=OUT + "/30-live-game.png")

        print("\n== 라이브 포털 ==")
        page.goto("https://play.hancum.com/", wait_until="networkidle", timeout=45000)
        page.wait_for_timeout(1800)
        check(page.evaluate("document.documentElement.scrollWidth") <= 390, "포털 가로 스크롤 없음")
        cnt = page.evaluate("document.querySelectorAll('.game-card').length")
        check(cnt >= 3, "게임 카드 %d장" % cnt)
        card = page.locator('[data-id="merge-kingdom"]')
        check(card.count() == 1, "머지 킹덤 카드 존재")
        check("머지 킹덤" in card.inner_text(), "카드 제목 노출")
        page.locator('[data-id="merge-kingdom"]').scroll_into_view_if_needed()
        page.wait_for_timeout(800)
        page.screenshot(path=OUT + "/31-live-portal.png")
        card.screenshot(path=OUT + "/32-live-card.png")
        href = card.get_attribute("href")
        check("/games/merge-kingdom/" in href, "카드 링크 %s" % href)

        check(not errors, "콘솔 에러 없음: %s" % (errors[:3] if errors else "0건"))
        check(not bad, "404/실패 없음: %s" % (bad[:3] if bad else "0건"))
        b.close()

    print("\n실패 %d건" % len(FAILS))
    if FAILS:
        sys.exit(1)


if __name__ == "__main__":
    main()
