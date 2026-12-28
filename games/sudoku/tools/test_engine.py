#!/usr/bin/env python3
"""스도쿠 규칙 엔진 단위 테스트 (Playwright Chromium 위에서 js/engine.js 직접 실행)

사용: python3 games/sudoku/tools/test_engine.py
  - 난이도별 25판(총 100판): 힌트 수 범위(쉬움 42~44 · 보통 34~36 · 어려움 28~30 · 전문가 24~26)
  - 유일해 100% (countSolutions(puzzle, 2) == 1) · 정답 일치 · 완성판 규칙 유효 · 퍼즐⊂정답
  - '오늘의 스도쿠' KST 날짜 시드 결정성(같은 날=같은 판, 다음 날=다른 판) · 자정 경계
  - 충돌 판정 · 후보 비트마스크 · 남은 개수 · 완성 판정 · 힌트 이유 · 시간 표기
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
  const E = window.SudokuEngine;
  const diff = args[0], count = args[1], salt = args[2];
  const out = [];
  const t0 = performance.now();
  for (let k = 0; k < count; k++) {
    const seed = (Math.imul(0x9e3779b1, k + 1) + salt * 7919 + diff.length * 104729) >>> 0;
    const pz = E.generatePuzzle(diff, seed);
    const clues = pz.puzzle.filter(v => v).length;
    const uniq = E.countSolutions(pz.puzzle, 2);
    const solved = E.solve(pz.puzzle);
    const validSol = E.isValidSolution(pz.solution);
    const validPuz = E.isValidSolution(pz.puzzle.map(v => v || 0).map(() => 0)) === false; // 퍼즐 자체는 빈칸이 있어 false가 정상
    const sub = pz.puzzle.every((v, i) => v === 0 || v === pz.solution[i]);
    const solvedOk = !!solved && solved.every((v, i) => v === pz.solution[i]);
    const solHasZero = pz.solution.some(v => !v);
    out.push({ clues, uniq, solvedOk, validSol, sub, solHasZero, attempts: pz.attempts, reportedClues: pz.clues, pzCluesOk: pz.clues === clues });
  }
  return { ms: performance.now() - t0, out };
}"""

with sync_playwright() as p:
    b = p.chromium.launch(env=ENV)
    pg = b.new_page()
    pg.goto("about:blank")
    pg.add_script_tag(path=ENGINE)
    loaded = pg.evaluate("() => !!window.SudokuEngine && Object.keys(window.SudokuEngine).length")
    ok(loaded and loaded > 20, "engine.js 로드 (window.SudokuEngine)", loaded)

    # ---------- 1) 난이도별 25판 = 100판 ----------
    ranges = {"easy": (42, 44), "normal": (34, 36), "hard": (28, 30), "expert": (24, 26)}
    total_puzzles = 0
    total_ok = 0
    for diff, (lo, hi) in ranges.items():
        r = pg.evaluate(GEN_JS, [diff, 25, list(ranges.keys()).index(diff) + 1])
        out = r["out"]
        total_puzzles += len(out)
        n_range = sum(1 for x in out if lo <= x["clues"] <= hi and x["pzCluesOk"])
        n_uniq = sum(1 for x in out if x["uniq"] == 1)
        n_solved = sum(1 for x in out if x["solvedOk"])
        n_valid = sum(1 for x in out if x["validSol"] and not x["solHasZero"])
        n_sub = sum(1 for x in out if x["sub"])
        for x in out:
            if lo <= x["clues"] <= hi and x["pzCluesOk"] and x["uniq"] == 1 and x["solvedOk"] and x["validSol"] and not x["solHasZero"] and x["sub"]:
                total_ok += 1
        clues_list = [x["clues"] for x in out]
        att_max = max(x["attempts"] for x in out)
        print("  · %s: 25판 %.1fms · 힌트 %d~%d · 시도 최대 %d" % (diff, r["ms"], min(clues_list), max(clues_list), att_max))
        ok(n_range == 25, "[%s] 힌트 수 %d~%d 범위 25/25 (실제 %d~%d)" % (diff, lo, hi, min(clues_list), max(clues_list)), clues_list)
        ok(n_uniq == 25, "[%s] 유일해 25/25 (countSolutions==1)" % diff, n_uniq)
        ok(n_solved == 25, "[%s] solve(puzzle) == 정답 25/25" % diff, n_solved)
        ok(n_valid == 25, "[%s] 완성판 규칙(행·열·3×3 1~9) 25/25" % diff, n_valid)
        ok(n_sub == 25, "[%s] 퍼즐 ⊂ 정답 25/25" % diff, n_sub)
    ok(total_puzzles >= 100 and total_ok == total_puzzles, "총 %d판 전부 통과 (%d/%d)" % (total_puzzles, total_ok, total_puzzles), total_ok)

    # ---------- 1-1) 추가 무작위 스트레스 100판 (드문 느린 판·범위 이탈 방지) ----------
    stress = pg.evaluate(r"""() => {
      const E = window.SudokuEngine;
      const LO = { easy: 42, normal: 34, hard: 28, expert: 24 }, HI = { easy: 44, normal: 36, hard: 30, expert: 26 };
      const diffs = ['easy', 'normal', 'hard', 'expert'];
      const t0 = performance.now(); let bad = 0, maxMs = 0, maxDiff = '';
      for (let k = 0; k < 100; k++) {
        const d = diffs[k % 4];
        const t = performance.now();
        const p = E.generatePuzzle(d, E.hashStr('stress-' + k));
        const dt = performance.now() - t;
        if (dt > maxMs) { maxMs = dt; maxDiff = d; }
        const cl = p.puzzle.filter(v => v).length;
        if (cl < LO[d] || cl > HI[d] || E.countSolutions(p.puzzle, 2) !== 1) bad++;
      }
      return { ms: performance.now() - t0, bad, maxMs, maxDiff };
    }""")
    print("  · 스트레스 100판: %.0fms · 가장 느린 판 %.0fms (%s)" % (stress["ms"], stress["maxMs"], stress["maxDiff"]))
    ok(stress["bad"] == 0, "추가 무작위 100판: 힌트 범위·유일해 100/100", stress)
    ok(stress["maxMs"] < 3000, "가장 느린 판도 3초 미만 (%.0fms · %s)" % (stress["maxMs"], stress["maxDiff"]), stress)

    # ---------- 2) 오늘의 스도쿠 (KST 날짜 시드) ----------
    daily = pg.evaluate(r"""() => {
      const E = window.SudokuEngine;
      const a = E.generatePuzzle('normal', E.dailySeed('2026-12-28'));
      const b = E.generatePuzzle('normal', E.dailySeed('2026-12-28'));
      const c = E.generatePuzzle('normal', E.dailySeed('2026-12-29'));
      const same = JSON.stringify(a.puzzle) === JSON.stringify(b.puzzle) && JSON.stringify(a.solution) === JSON.stringify(b.solution);
      const diff = JSON.stringify(a.puzzle) !== JSON.stringify(c.puzzle);
      const d1 = E.kstDateStr(Date.UTC(2026, 11, 27, 14, 59, 59)); // 23:59:59 KST
      const d2 = E.kstDateStr(Date.UTC(2026, 11, 27, 15, 0, 0));  // 00:00:00 KST (자정)
      const d3 = E.kstDateStr(Date.UTC(2026, 11, 28, 14, 59, 59));
      return { same, diff, d1, d2, d3, uniq: E.countSolutions(a.puzzle, 2), clues: a.puzzle.filter(v=>v).length };
    }""")
    ok(daily["same"], "오늘의 스도쿠: 같은 KST 날짜 → 같은 문제", daily)
    ok(daily["diff"], "오늘의 스도쿠: 다음 날 → 다른 문제", daily)
    ok(daily["uniq"] == 1 and 34 <= daily["clues"] <= 36, "오늘의 스도쿠: 유일해 · 힌트 34~36", daily)
    ok(daily["d1"] == "2026-12-27" and daily["d2"] == "2026-12-28" and daily["d3"] == "2026-12-28", "KST 자정(UTC 15:00)에 날짜가 바뀜", daily)

    # ---------- 3) 판 분석 도우미 ----------
    ana = pg.evaluate(r"""() => {
      const E = window.SudokuEngine;
      const sol = E.generateSolved(E.mulberry32(42));
      const g = Array.from(sol);
      // 완성판: 완성 판정 true, 충돌 없음, 후보 0, 남은 개수 0
      const complete = E.isComplete(g);
      const noConflict = E.allConflicts(g).reduce((a,b)=>a+b,0) === 0;
      const rem0 = E.remainingCounts(g).every(v => v === 0);
      // 두 칸 비우고 같은 숫자 넣어 행 충돌
      const emptyIdx = 0, other = 1;
      const g2 = Array.from(sol); g2[emptyIdx] = 0; g2[other] = 0;
      const cand = E.candidateMask(g2, emptyIdx);
      const expectMask = 0x3FE & ~(1 << g2[0] ? 0 : 0);
      // 행에 이미 있는 숫자 제거 확인
      let used = 0; E.PEERS[emptyIdx].forEach(p => { if (g2[p]) used |= 1 << g2[p]; });
      const candOk = cand === (0x3FE & ~used);
      // 충돌: 같은 행의 두 칸에 같은 값 넣기
      const g3 = Array.from(g2); g3[emptyIdx] = g3[2] || sol[2]; g3[2] = g3[emptyIdx];
      const conf = E.conflictsAt(g3, emptyIdx);
      const confOk = conf.length >= 1 && conf.every(p => E.NR[p] === E.NR[emptyIdx] || E.NC[p] === E.NC[emptyIdx] || E.NB[p] === E.NB[emptyIdx]);
      const allBad = E.allConflicts(g3);
      const badOk = allBad[emptyIdx] === 1;
      // 남은 개수: 9를 하나 빼면 9의 남은 개수 1
      const g4 = Array.from(sol); const i9 = sol.indexOf(9); g4[i9] = 0;
      const rem = E.remainingCounts(g4);
      const remOk = rem[8] === 1 && rem[0] === 0;
      const notComplete = E.isComplete(g4) === false;
      // 잘못된 퍼즐(행 중복)은 해 없음
      const g5 = Array.from(sol); g5[1] = g5[0];
      const noSol = E.solve(g5) === null && E.countSolutions(g5, 2) === 0;
      // 힌트 이유: 유일 후보(네이키드 싱글) 판에서
      const g6 = Array.from(sol); g6[emptyIdx] = 0;
      const reason = E.hintReason(g6, emptyIdx, sol[emptyIdx]);
      const pick = E.pickHintCell(g6, sol, -1);
      const pickOk = pick && g6[pick.idx] !== sol[pick.idx] && pick.value === sol[pick.idx];
      const pickPref = E.pickHintCell(g6, sol, emptyIdx);
      const pickPrefOk = pickPref && pickPref.idx === emptyIdx && pickPref.value === sol[emptyIdx];
      const fmt = [E.formatTime(0), E.formatTime(65), E.formatTime(3600)];
      return { complete, noConflict, rem0, candOk, confOk, badOk, remOk, notComplete, noSol, reason, pickOk, pickPrefOk, fmt };
    }""")
    ok(ana["complete"] and ana["noConflict"] and ana["rem0"], "완성판: isComplete true · 충돌 0 · 남은 개수 0", ana)
    ok(ana["candOk"], "candidateMask: 행·열·박스에 없는 숫자만 후보", ana["candOk"])
    ok(ana["confOk"] and ana["badOk"], "conflictsAt / allConflicts: 같은 행 중복 검출", ana)
    ok(ana["remOk"], "remainingCounts: 빈칸 하나 → 해당 숫자 남은 개수 1", ana["remOk"])
    ok(ana["notComplete"], "isComplete: 빈칸이 있으면 false", ana["notComplete"])
    ok(ana["noSol"], "중복 퍼즐은 해 0 (solve null · countSolutions 0)", ana["noSol"])
    ok("하나뿐" in ana["reason"] or "여기뿐" in ana["reason"], "hintReason: 한국어 한 줄 이유 생성", ana["reason"])
    ok(ana["pickOk"] and ana["pickPrefOk"], "pickHintCell: 빈칸 선택 · 선택 칸 우선", ana)

    b.close()

passed = sum(1 for r in results if r["ok"])
print("\n스도쿠 엔진 단위 테스트: %d/%d PASS%s" % (passed, len(results), "" if passed == len(results) else " · FAIL: " + "; ".join(r["name"] for r in results if not r["ok"])))
sys.exit(0 if passed == len(results) else 1)
