#!/usr/bin/env python3
"""지뢰찾기 규칙 엔진 단위 테스트 (Playwright Chromium 위에서 js/engine.js 직접 실행)

사용: python3 games/minesweeper/tools/test_engine.py
  - 초급·중급·오늘의 판 각 25판(총 75판) + 고급 10판:
      첫 클릭 3×3 안전 지대 · 지뢰 수 정확 · 추측 없는 판(No-Guess) 논리 솔버 100% ·
      솔버 추론이 실제 지뢰 배치와 100% 일치(오추론 0) · 승리 판정 · 자동 깃발
  - 깃발/물음표 순환 · 물음표는 카운터에서 제외 · 열린 칸 깃발 무시
  - 코드(Chording): 깃발 수 == 숫자 → 주변 동시 오픈 / 부족 → 거절 / 잘못된 깃발 → 지뢰 밟음
  - 힌트(findSafeHint): 안전한 닫힌 칸 · 지뢰 아님 · 다 열면 -1
  - 오늘의 판 KST 날짜 시드 결정성 · KST 자정 경계
  - 첫 클릭 안전만 보장하는 폴백(maxAttempts=1)도 지뢰 수·안전 지대 정확
  - 직렬화/복원 왕복
"""
import os, sys, json, time
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.join(os.path.dirname(HERE), "js", "engine.js")
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

results = []
def ok(cond, name, detail=""):
    results.append({"ok": bool(cond), "name": name, "detail": "" if cond else str(detail)})
    print(("  [PASS] " if cond else "  [FAIL] ") + name + ((" — " + str(detail)) if (not cond and detail != "") else ""))

GEN_JS = r"""(args) => {
  const E = window.MinesweeperEngine;
  const key = args[0], count = args[1], salt = args[2];
  const cfg = E.CONFIGS[key];
  const total = cfg.rows * cfg.cols;
  const out = [];
  const t0 = performance.now();
  let worst = 0;
  for (let k = 0; k < count; k++) {
    const firstIdx = (k * 53 + 11 + salt * 7) % total;
    const seed = (Math.imul(0x9e3779b1, k + 1) + salt * 7919 + key.length * 104729) >>> 0;
    const ts = performance.now();
    const st = E.startGame(key, firstIdx, seed);
    const dt = performance.now() - ts;
    if (dt > worst) worst = dt;
    // 첫 클릭 안전: 클릭 칸 + 주변 8칸 지뢰 0, 클릭 칸 adj 0, 3×3 모두 열림
    const zone = [firstIdx].concat(E.neighbors(firstIdx, cfg.rows, cfg.cols));
    const zoneSafe = zone.every(i => st.mine[i] === 0);
    const zoneRevealed = zone.every(i => st.revealed[i] === 1);
    const clickAdj0 = st.adj[firstIdx] === 0;
    // 지뢰 수 정확
    let mineCount = 0;
    for (let i = 0; i < total; i++) mineCount += st.mine[i];
    // adj 정확성: 각 칸의 adj == 주변 지뢰 수
    let adjOk = true;
    for (let i = 0; i < total; i++) {
      let c = 0;
      for (const n of E.neighbors(i, cfg.rows, cfg.cols)) c += st.mine[n];
      if (st.adj[i] !== c) { adjOk = false; break; }
    }
    // 솔버 검증(오추론 0 · 끝까지 풀림 · 해가 있는 판정)
    const fresh = E.startGame(key, firstIdx, seed);
    const sv = E.logicSolve(fresh, true);
    // 승리 판정: 모든 안전 칸 열기
    const wi = E.createState(cfg);
    // 실제 플레이처럼 reveal() 로 안전 칸 모두 열기
    const play = E.deserialize(E.serialize(st));
    let winOk = false, boom = false, flagsAfter = 0;
    for (let i = 0; i < total; i++) {
      if (play.mine[i] || play.revealed[i]) continue;
      const r = E.reveal(play, i);
      if (r.boom) boom = true;
      if (play.won) break;
    }
    winOk = play.won === true && play.over === true && play.revealedCount === total - cfg.mines;
    for (let i = 0; i < total; i++) if (play.mine[i] && play.flags[i] === 1) flagsAfter++;
    const autoFlag = flagsAfter === cfg.mines;
    out.push({
      noGuess: st.noGuess, attempts: st.attempts, zoneSafe, zoneRevealed, clickAdj0, mineCount, adjOk,
      solved: sv.solved, wrong: sv.wrong, winOk, boom, autoFlag, revealedCount: st.revealedCount,
      firstRevealedOk: st.revealedCount >= zone.length,
    });
  }
  return { ms: performance.now() - t0, worst, out };
}"""

with sync_playwright() as p:
    b = p.chromium.launch(env=ENV)
    pg = b.new_page()
    pg.goto("about:blank")
    pg.add_script_tag(path=ENGINE)
    loaded = pg.evaluate("() => !!window.MinesweeperEngine && Object.keys(window.MinesweeperEngine).length")
    ok(loaded and loaded > 20, "engine.js 로드 (window.MinesweeperEngine)", loaded)

    # ---------- 1) 모드별 판 생성 · 첫 클릭 안전 · 지뢰 수 · 솔버 · 승리 ----------
    plan = [("beginner", 25, 10), ("intermediate", 25, 30), ("daily", 25, 14), ("expert", 10, 55)]
    total_boards = 0
    for salt, (key, count, mines) in enumerate(plan, start=1):
        r = pg.evaluate(GEN_JS, [key, count, salt])
        out = r["out"]
        total_boards += len(out)
        n_zone = sum(1 for x in out if x["zoneSafe"] and x["zoneRevealed"] and x["clickAdj0"] and x["firstRevealedOk"])
        n_mines = sum(1 for x in out if x["mineCount"] == mines and x["adjOk"])
        n_ng = sum(1 for x in out if x["noGuess"])
        n_solver = sum(1 for x in out if x["solved"] and x["wrong"] == 0)
        n_win = sum(1 for x in out if x["winOk"] and not x["boom"] and x["autoFlag"])
        att = [x["attempts"] for x in out]
        print("  · %s: %d판 %.0fms (가장 느린 판 %.0fms) · No-Guess %d/%d · 시도 %d~%d" % (key, count, r["ms"], r["worst"], n_ng, count, min(att), max(att)))
        ok(n_zone == count, "[%s] 첫 클릭 3×3 안전 지대 + 연쇄 열림 %d/%d" % (key, n_zone, count), [x for x in out if not (x["zoneSafe"] and x["zoneRevealed"] and x["clickAdj0"])][:2])
        ok(n_mines == count, "[%s] 지뢰 수 정확히 %d개 · adj 계산 일치 %d/%d" % (key, mines, n_mines, count))
        ok(n_ng == count, "[%s] 추측 없는 판(No-Guess) 생성 %d/%d" % (key, n_ng, count), [x for x in out if not x["noGuess"]][:2])
        ok(n_solver == count, "[%s] 논리 솔버가 끝까지 풀음 + 오추론 0 %d/%d" % (key, n_solver, count), [x for x in out if not (x["solved"] and x["wrong"] == 0)][:2])
        ok(n_win == count, "[%s] 안전 칸 모두 열면 승리 · 남은 지뢰 자동 깃발 %d/%d" % (key, n_win, count), [x for x in out if not x["winOk"]][:2])
    ok(total_boards == 85, "총 %d판 검증 (초급 25 · 중급 25 · 오늘의 판 25 · 고급 10)" % total_boards, total_boards)
    ok(r["worst"] < 1500, "가장 느린 판 생성 %.0fms (< 1500ms)" % r["worst"], r["worst"])

    # ---------- 2) 오늘의 판 KST 날짜 시드 ----------
    daily = pg.evaluate(r"""() => {
      const E = window.MinesweeperEngine;
      const a = E.generateBoard('daily', 45, E.dailySeed('2026-12-28'));
      const b = E.generateBoard('daily', 45, E.dailySeed('2026-12-28'));
      const c = E.generateBoard('daily', 45, E.dailySeed('2026-12-29'));
      const same = Array.from(a.mine).join('') === Array.from(b.mine).join('');
      const diff = Array.from(a.mine).join('') !== Array.from(c.mine).join('');
      const d1 = E.kstDateStr(Date.UTC(2026, 11, 27, 14, 59, 59));
      const d2 = E.kstDateStr(Date.UTC(2026, 11, 27, 15, 0, 0));
      const d3 = E.kstDateStr(Date.UTC(2026, 11, 28, 14, 59, 59));
      return { same, diff, d1, d2, d3, noGuess: a.noGuess, cfg: E.CONFIGS.daily };
    }""")
    ok(daily["same"], "오늘의 판: 같은 KST 날짜 → 같은 지뢰 배치", daily)
    ok(daily["diff"], "오늘의 판: 다음 날 → 다른 지뢰 배치", daily)
    ok(daily["noGuess"], "오늘의 판: 추측 없는 판 생성", daily["noGuess"])
    ok(daily["d1"] == "2026-12-27" and daily["d2"] == "2026-12-28" and daily["d3"] == "2026-12-28", "KST 자정(UTC 15:00)에 날짜가 바뀜", daily)
    cfgd = daily["cfg"]
    ok(cfgd["rows"] == 10 and cfgd["cols"] == 10 and cfgd["mines"] == 14, "오늘의 판 설정 10×10 · 지뢰 14", cfgd)

    # ---------- 3) 깃발 · 물음표 · 카운터 ----------
    flg = pg.evaluate(r"""() => {
      const E = window.MinesweeperEngine;
      const st = E.startGame('beginner', 40, 12345);
      let hidden = -1;
      for (let i = 0; i < 81; i++) if (!st.revealed[i] && !st.mine[i]) { hidden = i; break; }
      const r0 = E.remainingMines(st);
      const a = E.toggleFlag(st, hidden);
      const r1 = E.remainingMines(st);
      const b = E.toggleFlag(st, hidden);
      const r2 = E.remainingMines(st);
      const c = E.toggleFlag(st, hidden);
      const r3 = E.remainingMines(st);
      const rev = st.revealed.findIndex(v => v === 1);
      const d = E.toggleFlag(st, rev);
      const revFlag = st.flags[rev];
      // 깃발 꽂은 칸은 열리지 않음
      const f2 = E.toggleFlag(st, hidden);   // 0 → 1 (깃발)
      const before = st.revealedCount;
      const e = E.reveal(st, hidden);
      const after = st.revealedCount;
      return { r0, r1, r2, r3, flags: [a.flag, b.flag, c.flag], d, revFlag, blocked: f2.flag === 1 && e.ok === false && before === after && !st.over };
    }""")
    ok(flg["flags"] == [1, 2, 0], "깃발 → 물음표 → 없음 순환", flg["flags"])
    ok(flg["r0"] == 10 and flg["r1"] == 9 and flg["r2"] == 10 and flg["r3"] == 10, "남은 지뢰 = 지뢰 − 깃발(물음표는 제외)", flg)
    ok(flg["d"]["ok"] is False and flg["revFlag"] == 0, "열린 칸에는 깃발 불가", flg)
    ok(flg["blocked"], "깃발 꽂은 칸은 탭해도 열리지 않음")

    # ---------- 4) 코드(Chording) ----------
    ch = pg.evaluate(r"""() => {
      const E = window.MinesweeperEngine;
      // 코드 성공: 열린 숫자 칸 주변 지뢰에 모두 깃발 → 나머지 안전 칸 동시 오픈
      let okCase = null, boomCase = null, shortCase = null;
      for (let seed = 1; seed < 60 && !(okCase && boomCase && shortCase); seed++) {
        const st = E.startGame('beginner', 40, seed * 977 + 3);
        for (let i = 0; i < 81; i++) {
          if (!st.revealed[i] || st.adj[i] === 0) continue;
          const nb = E.neighbors(i, 9, 9);
          const mines = nb.filter(n => !st.revealed[n] && st.mine[n]);
          const safe = nb.filter(n => !st.revealed[n] && !st.mine[n]);
          if (mines.length && safe.length) {
            if (!shortCase) {
              // 깃발 부족
              const s2 = E.deserialize(E.serialize(st));
              // 깃발을 하나도 안 꽂았거나 일부만
              const flagsSet = mines.slice(0, mines.length - 1);
              for (const m of flagsSet) E.toggleFlag(s2, m);
              const r = E.chord(s2, i);
              if (r.ok === false && r.reason === 'short' && r.need === 1) shortCase = { i, need: r.need };
            }
            if (!okCase) {
              const s3 = E.deserialize(E.serialize(st));
              for (const m of mines) E.toggleFlag(s3, m);
              const r = E.chord(s3, i);
              const allSafeOpen = safe.every(n => s3.revealed[n] === 1);
              if (r.ok && !r.boom && allSafeOpen) okCase = { i, opened: r.opened, safe: safe.length, flags: mines.length };
            }
            if (!boomCase && mines.length >= 1 && safe.length >= 1) {
              // 잘못된 깃발: 안전 칸 하나에 깃발, 지뢰 하나는 깃발 없음 (깃발 수는 같음)
              const s4 = E.deserialize(E.serialize(st));
              for (const m of mines.slice(1)) E.toggleFlag(s4, m);
              E.toggleFlag(s4, safe[0]);
              const r = E.chord(s4, i);
              if (r.ok && r.boom && s4.over && !s4.won) boomCase = { i };
            }
          }
        }
      }
      return { okCase, boomCase, shortCase };
    }""")
    ok(ch["okCase"] is not None and ch["okCase"]["opened"] >= ch["okCase"]["safe"], "코드: 깃발 수 == 숫자 → 주변 안전 칸 동시 오픈", ch["okCase"])
    ok(ch["shortCase"] is not None, "코드: 깃발 부족 → 거절(need 반환)", ch["shortCase"])
    ok(ch["boomCase"] is not None, "코드: 잘못된 깃발이면 지뢰를 밟아 실패 판정", ch["boomCase"])

    # ---------- 5) 힌트 ----------
    hint = pg.evaluate(r"""() => {
      const E = window.MinesweeperEngine;
      const st = E.startGame('beginner', 40, 777);
      const h = E.findSafeHint(st);
      const hintOk = h >= 0 && !st.mine[h] && !st.revealed[h] && st.flags[h] !== 1;
      // 첫 클릭 전에는 -1
      const pre = E.createState('beginner');
      const preHint = E.findSafeHint(pre);
      // 다 열면 -1
      const s2 = E.deserialize(E.serialize(st));
      for (let i = 0; i < 81; i++) if (!s2.mine[i] && !s2.revealed[i]) E.reveal(s2, i);
      const endHint = E.findSafeHint(s2);
      // 여러 판에서 힌트 칸이 항상 지뢰가 아닌지
      let allSafe = true;
      for (let k = 0; k < 15; k++) {
        const s = E.startGame('intermediate', (k * 37 + 50) % 192, k * 131 + 5);
        const hh = E.findSafeHint(s);
        if (hh < 0 || s.mine[hh] || s.revealed[hh]) allSafe = false;
      }
      return { h, hintOk, preHint, endHint, allSafe, wonAfter: s2.won };
    }""")
    ok(hint["hintOk"], "힌트: 안전한 닫힌 칸 하나 반환 (지뢰 아님)", hint)
    ok(hint["preHint"] == -1 and hint["endHint"] == -1, "힌트: 시작 전·다 연 뒤에는 -1", hint)
    ok(hint["allSafe"], "힌트 15판 모두 지뢰 아닌 칸", hint)

    # ---------- 6) 폴백(첫 클릭 안전만 보장 · maxAttempts=1) ----------
    fb = pg.evaluate(r"""() => {
      const E = window.MinesweeperEngine;
      const cfg = E.CONFIGS.beginner;
      let found = null;
      for (let seed = 1; seed <= 300 && !found; seed++) {
        const g = E.generateBoard(cfg, 40, seed * 7919, 1);
        if (g.noGuess !== false) continue;
        const zone = [40].concat(E.neighbors(40, 9, 9));
        const safe = zone.every(i => g.mine[i] === 0);
        let cnt = 0; for (let i = 0; i < 81; i++) cnt += g.mine[i];
        found = { seed, noGuess: g.noGuess, attempts: g.attempts, tries: g.noGuessTries, safe, cnt };
      }
      return found || { none: true };
    }""")
    ok(fb and fb.get("safe") and fb.get("cnt") == 10 and fb.get("noGuess") is False and fb.get("attempts") == 1 and fb.get("tries") == 1, "폴백(maxAttempts=1): 첫 클릭 안전 · 지뢰 10 · noGuess=false 솔직 표시", fb)

    # ---------- 7) 직렬화/복원 ----------
    ser = pg.evaluate(r"""() => {
      const E = window.MinesweeperEngine;
      const st = E.startGame('daily', 45, 999);
      E.reveal(st, st.revealed.findIndex((v, i) => !v && !st.mine[i]));
      E.toggleFlag(st, st.mine.findIndex((v, i) => v && !st.revealed[i]));
      const s = JSON.stringify(E.serialize(st));
      const st2 = E.deserialize(JSON.parse(s));
      const same = st.mine.join('') === st2.mine.join('') && st.revealed.join('') === st2.revealed.join('') && st.flags.join('') === st2.flags.join('') && st.revealedCount === st2.revealedCount && st.noGuess === st2.noGuess && st.seed === st2.seed;
      return { same, n: s.length };
    }""")
    ok(ser["same"], "직렬화 → 복원 왕복 완전 일치", ser)

    # ---------- 8) 설정 값 (요구 난이도) ----------
    cfgs = pg.evaluate("() => window.MinesweeperEngine.MODE_ORDER.map(k => { const c = window.MinesweeperEngine.CONFIGS[k]; return { k, rows: c.rows, cols: c.cols, mines: c.mines, hints: c.hints }; })")
    cm = { c["k"]: c for c in cfgs }
    ok(cm["beginner"]["rows"] == 9 and cm["beginner"]["cols"] == 9 and cm["beginner"]["mines"] == 10 and cm["beginner"]["hints"] == 2, "초급 9×9 · 지뢰 10 · 힌트 2", cm["beginner"])
    ok(cm["intermediate"]["rows"] == 16 and cm["intermediate"]["cols"] == 12 and cm["intermediate"]["mines"] == 30 and cm["intermediate"]["hints"] == 1, "중급 12×16(가로 12·세로 16) · 지뢰 30 · 힌트 1", cm["intermediate"])
    ok(cm["expert"]["rows"] == 22 and cm["expert"]["cols"] == 14 and cm["expert"]["mines"] == 55, "고급 14×22(가로 14·세로 22) · 지뢰 55", cm["expert"])
    ok(cm["daily"]["rows"] == 10 and cm["daily"]["cols"] == 10 and cm["daily"]["mines"] == 14 and cm["daily"]["hints"] == 1, "오늘의 판 10×10 · 지뢰 14 · 힌트 1", cm["daily"])

    b.close()

passed = sum(1 for r in results if r["ok"])
print("\n지뢰찾기 엔진 단위 테스트: %d/%d PASS%s" % (passed, len(results), "" if passed == len(results) else " · FAIL: " + "; ".join(r["name"] for r in results if not r["ok"])))
sys.exit(0 if passed == len(results) else 1)
