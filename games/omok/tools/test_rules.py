#!/usr/bin/env python3
"""오목 · 렌주 규칙 엔진 단위 테스트 (Playwright Chromium 위에서 engine.js 실행)

사용: python3 games/omok/tools/test_rules.py
  - 5목 승리(가로·세로·대각선) · 자유룰 6목 이상 승리
  - 렌주: 흑 장목 금수 · 3-3 금수 · 4-4 금수 · 4-3 허용 · 정확히 5목 승리 · 백 6목 승리
  - 금수 자리 착수 차단(checkMove) · listForbidden
  - AI: 즉시 승리 · 즉시 차단 · 열린 3 차단 · 렌주 흑 금수 회피 · 3단계 합법 착수
"""
import os, sys
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.join(os.path.dirname(HERE), "js", "engine.js")

JS = r"""
() => {
  const E = window.OmokEngine;
  const res = [];
  function ok(cond, name, detail) { res.push({ ok: !!cond, name, detail: detail === undefined ? '' : String(detail) }); }
  function I(r, c) { return r * 15 + c; }
  function st(rule, turn) {
    const s = E.initialState(rule || 'free');
    s.turn = turn || 1;
    return s;
  }
  function put(s, cells, val) { for (const [r, c] of cells) s.board[I(r, c)] = val; }

  // 1) 5목 승리 (자유룰) — 가로 · 세로 · 대각선
  for (const [nm, cells] of [
    ['가로', [[7,3],[7,4],[7,5],[7,6],[7,8]]],
    ['세로', [[3,7],[4,7],[5,7],[6,7],[8,7]]],
    ['대각선↘', [[3,3],[4,4],[5,5],[6,6],[8,8]]],
    ['대각선↗', [[8,3],[7,4],[6,5],[5,6],[3,8]]],
  ]) {
    let s = st('free', 1);
    put(s, cells, 1);
    ok(!E.findWin(s.board, cells[0][0], cells[0][1], 1, 'free'), nm + ' 4개만으로는 승리 아님');
    const last = nm === '가로' ? [7,7] : nm === '세로' ? [7,7] : nm === '대각선↘' ? [7,7] : [4,7];
    const after = E.applyMove(Object.assign(s, { turn: 1 }), last[0], last[1]);
    ok(after.winner === 1 && after.winLine && after.winLine.length === 5, nm + ' 5목 완성 → 흑 승리 · 승리 줄 5칸', JSON.stringify(after.winLine));
  }
  // 자유룰은 6목 이상도 승리
  {
    let s = st('free', 1);
    put(s, [[7,3],[7,4],[7,5],[7,6],[7,7]], 1);
    const a = E.applyMove(s, 7, 8);
    ok(a.winner === 1, '자유룰: 6목 이상도 승리');
    const b = E.applyMove(s, 7, 2);
    ok(b.winner === 1, '자유룰: 반대쪽으로 이어도 승리');
  }

  // 2) 렌주: 흑 장목(6개) 금수
  {
    let s = st('renju', 1);
    put(s, [[7,3],[7,4],[7,5],[7,6],[7,7]], 1);
    let f = E.forbiddenType(s.board, 7, 8);
    ok(f && f.type === 'overline', '렌주 흑: 6목이 되는 자리는 장목 금수', f && f.type);
    f = E.forbiddenType(s.board, 7, 2);
    ok(f && f.type === 'overline', '렌주 흑: 반대쪽 6목도 장목 금수');
    const chk = E.checkMove(s, 7, 8);
    ok(!chk.ok && chk.error === 'forbidden', '렌주 흑: 장목 자리 착수 차단(checkMove)', JSON.stringify(chk));
    // 정확히 5목이면 승리 — 금수 아님
    let s2 = st('renju', 1);
    put(s2, [[7,3],[7,4],[7,5],[7,6]], 1);
    ok(E.forbiddenType(s2.board, 7, 7) === null, '렌주 흑: 정확히 5목 되는 자리는 금수 아님');
    const a2 = E.applyMove(s2, 7, 7);
    ok(a2.winner === 1 && a2.winLine.length === 5, '렌주 흑: 정확히 5목 → 승리');
  }

  // 3) 렌주: 백은 장목도 승리
  {
    let s = st('renju', 2);
    put(s, [[7,3],[7,4],[7,5],[7,6],[7,7]], 2);
    ok(E.forbiddenType(s.board, 7, 8) === null, '렌주 백: 금수 없음(장목 자리도 자유)');
    const a = E.applyMove(s, 7, 8);
    ok(a.winner === 2, '렌주 백: 6목 이상도 승리');
  }

  // 4) 렌주: 3-3 금수
  {
    let s = st('renju', 1);
    // (7,7) 에 두면 가로 3연(7,5·7,6·7,7) + 세로 3연(5,7·6,7·7,7) → 이중 삼
    put(s, [[7,5],[7,6],[5,7],[6,7]], 1);
    let f = E.forbiddenType(s.board, 7, 7);
    ok(f && f.type === 'three-three', '렌주 흑: 3-3(이중 삼) 금수', f && f.type);
    ok(!E.checkMove(s, 7, 7).ok, '렌주 흑: 3-3 자리 착수 차단');
    ok(E.checkMove(Object.assign(E.cloneState(s), { turn: 2 }), 7, 7).ok, '같은 자리도 백 차례에는 허용');
    // 한쪽이 막힌 3은 이중 삼이 아니다: 가로 (7,3)·(7,9)=백 이 양쪽을 막아 막힌 3
    let s2 = st('renju', 1);
    put(s2, [[7,5],[7,6],[5,7],[6,7]], 1);
    s2.board[I(7, 3)] = 2; s2.board[I(7, 9)] = 2; // 가로 양 끝을 백 돌로 막음 → 가로는 (7,4)/(7,8) 어느 쪽도 열린 4가 안 됨
    const f2 = E.forbiddenType(s2.board, 7, 7);
    ok(f2 === null, '양 끝 막힌 3 + 열린 3 은 3-3 금수가 아님', f2 && f2.type);
  }

  // 5) 렌주: 4-4 금수 · 4-3 허용
  {
    let s = st('renju', 1);
    // (7,7) 에 두면 가로 열린 4 (7,4·7,5·7,6·7,7) + 세로 열린 4 (4,7·5,7·6,7·7,7)
    put(s, [[7,4],[7,5],[7,6],[4,7],[5,7],[6,7]], 1);
    let f = E.forbiddenType(s.board, 7, 7);
    ok(f && f.type === 'four-four', '렌주 흑: 4-4(이중 사) 금수', f && f.type);
    ok(!E.checkMove(s, 7, 7).ok, '렌주 흑: 4-4 자리 착수 차단');
    // 4-3: 가로 4 + 세로 3 → 허용
    let s2 = st('renju', 1);
    put(s2, [[7,4],[7,5],[7,6],[5,7],[6,7]], 1);
    const f2 = E.forbiddenType(s2.board, 7, 7);
    ok(f2 === null, '렌주 흑: 4-3(사+삼)은 허용', f2 && f2.type);
    ok(E.checkMove(s2, 7, 7).ok, '렌주 흑: 4-3 자리는 착수 가능');
  }

  // 6) 금수 자리 목록
  {
    let s = st('renju', 1);
    put(s, [[7,5],[7,6],[5,7],[6,7]], 1);
    const list = E.listForbidden(s);
    ok(list.some(x => x.r === 7 && x.c === 7 && x.type === 'three-three'), 'listForbidden 에 (7,7) 3-3 포함', list.length);
    ok(E.listForbidden(Object.assign(E.cloneState(s), { turn: 2 })).length === 0, '백 차례에는 금수 목록 없음');
  }

  // 7) 점유·범위·이미 끝난 판
  {
    let s = st('free', 1);
    put(s, [[7,7]], 1);
    ok(E.checkMove(s, 7, 7).error === 'occupied', '이미 돌이 있는 자리 불가');
    ok(E.checkMove(s, -1, 7).error === 'bounds', '판 밖 불가');
  }

  // 8) AI — 빈 판은 천원(중앙)
  {
    const s = E.initialState('free');
    for (const lv of ['easy', 'normal', 'hard']) {
      const m = E.chooseMove(s, lv);
      ok(m && m.r === 7 && m.c === 7, 'AI ' + lv + ': 빈 판 첫 수는 천원(7,7)', JSON.stringify(m));
    }
  }

  // 9) AI — 즉시 승리
  {
    let s = st('free', 2); // 백 차례, 백 4연 + 양 끝 열림
    put(s, [[7,4],[7,5],[7,6],[7,7],[6,5],[6,6]], 2);
    put(s, [[5,7],[5,8],[4,7]], 1);
    for (const lv of ['normal', 'hard']) {
      const m = E.chooseMove(s, lv);
      ok((m.r === 7 && m.c === 3) || (m.r === 7 && m.c === 8), 'AI ' + lv + ': 즉시 승리(5목) 착수', JSON.stringify(m));
      const a = E.applyMove(s, m.r, m.c);
      ok(a.winner === 2, 'AI ' + lv + ': 착수 후 실제 승리');
    }
  }

  // 10) AI — 상대 즉시 5목 차단
  {
    let s = st('free', 2); // 백 차례, 흑이 4연(한쪽 끝 열림)
    put(s, [[7,4],[7,5],[7,6],[7,7]], 1);
    put(s, [[9,9],[10,10],[9,11]], 2);
    for (const lv of ['normal', 'hard']) {
      const m = E.chooseMove(s, lv);
      ok((m.r === 7 && m.c === 3) || (m.r === 7 && m.c === 8), 'AI ' + lv + ': 상대 5목 자리 차단', JSON.stringify(m));
    }
  }

  // 11) AI 어려움 — 열린 3 차단 (다음 수에 상대가 열린 4를 만들지 못하게)
  {
    let s = st('free', 2); // 백 차례, 흑 열린 3: (7,5),(7,6),(7,7)
    put(s, [[7,5],[7,6],[7,7]], 1);
    put(s, [[9,9],[10,10],[9,11],[8,12]], 2);
    const m = E.chooseMove(s, 'hard');
    ok(!!m && m.r >= 0 && s.board[I(m.r, m.c)] === 0, 'AI hard: 빈칸 착수', JSON.stringify(m));
    const s2 = E.applyMove(s, m.r, m.c);
    // 흑 차례: 다음 한 수로 열린 4(200000)를 만들 자리가 없어야 한다
    let maxAtk = 0;
    for (let r = 0; r < 15; r++) for (let c = 0; c < 15; c++) {
      if (s2.board[I(r, c)] !== 0) continue;
      maxAtk = Math.max(maxAtk, E.scorePoint(s2.board, r, c, 1));
    }
    ok(maxAtk < 200000, 'AI hard: 흑 열린 3 차단 — 다음 수 열린 4 자리 없음 (최대 공격점수 ' + maxAtk + ', 착수 ' + E.idx(m.r, m.c) + ')');
  }

  // 12) AI 3단계 — 합법 착수 · 렌주 흑 금수 회피
  {
    let s = st('renju', 1);
    put(s, [[7,5],[7,6],[5,7],[6,7],[6,5],[8,9]], 1);
    put(s, [[9,9],[10,10],[9,11]], 2);
    for (const lv of ['easy', 'normal', 'hard']) {
      const t0 = performance.now();
      const m = E.chooseMove(s, lv);
      const dt = Math.round(performance.now() - t0);
      const chk = E.checkMove(s, m.r, m.c);
      ok(chk.ok, 'AI ' + lv + ' (렌주 흑): 금수 아닌 합법 착수 (' + m.r + ',' + m.c + ', ' + dt + 'ms)', chk.label + ' ' + dt + 'ms');
    }
  }

  // 13) 되돌리기 · 상태
  {
    let s = E.initialState('free');
    s = E.applyMove(s, 7, 7); s = E.applyMove(s, 7, 8);
    ok(s.turn === 1 && s.moves.length === 2 && s.lastMove === I(7, 8), 'applyMove: 차례·기보 갱신');
    const u = E.undoLast(s);
    ok(u.turn === 2 && u.board[I(7, 8)] === 0 && u.board[I(7, 7)] === 1 && u.lastMove === I(7, 7), 'undoLast: 마지막 돌 제거·차례 복원');
    const full = E.initialState('free'); full.moves = new Array(225).fill(0);
    ok(E.getStatus(full).draw === true, '판이 가득 차면(225수) 무승부 상태');
    ok(E.getStatus(E.initialState('free')).over === false, '초기 상태는 진행 중');
  }

  return { results: res, total: res.length, passed: res.filter(r => r.ok).length };
}
"""

def main():
    with sync_playwright() as p:
        b = p.chromium.launch(env={"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"})
        pg = b.new_page()
        pg.set_content("<html><body></body></html>")
        pg.add_script_tag(path=ENGINE)
        out = pg.evaluate(JS)
        b.close()
    fails = [r for r in out["results"] if not r["ok"]]
    for r in out["results"]:
        print(("  [PASS] " if r["ok"] else "  [FAIL] ") + r["name"] + ((" — " + r["detail"]) if (r["detail"] and not r["ok"]) else ""))
    print("\n오목·렌주 규칙 테스트: %d/%d PASS" % (out["passed"], out["total"]))
    sys.exit(0 if not fails else 1)

if __name__ == "__main__":
    main()
