/* =====================================================================
   오목 / 렌주 규칙 엔진 (순수 함수 · UI 없음) — Play.hancum /games/omok/
   ---------------------------------------------------------------------
   판: 15×15 (인덱스 = 행*15 + 열). 0 = 빈칸, 1 = 흑(선수), 2 = 백(후수).
   규칙:
     · 일반 오목(자유룰): 흑·백 모두 5개 이상 이으면 승리.
     · 렌주룰: 흑은 3-3(이중 삼), 4-4(이중 사), 장목(6개 이상)이 금수 —
       금수 자리는 착수 차단. 정확히 5목이면 승리(오목·장목과 동시면 금수).
       백은 자유롭게 두고 5개 이상 이으면 승리.
   AI: 위협 패턴 평가(5연·열린 4·막힌 4·열린 3·막힌 3·중앙 가중) 3단계.
   ===================================================================== */
(function (global) {
  'use strict';

  var SIZE = 15, N = 225;
  var DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
  var BLACK = 1, WHITE = 2;

  function idx(r, c) { return r * SIZE + c; }
  function rowOf(i) { return Math.floor(i / SIZE); }
  function colOf(i) { return i % SIZE; }
  function inBoard(r, c) { return r >= 0 && r < SIZE && c >= 0 && c < SIZE; }

  function initialState(rule) {
    return {
      board: new Array(N).fill(0),
      turn: BLACK,
      rule: rule === 'renju' ? 'renju' : 'free',
      lastMove: -1,
      winner: 0,
      winLine: null,
      moves: []
    };
  }

  function cloneState(s) {
    return {
      board: s.board.slice(), turn: s.turn, rule: s.rule, lastMove: s.lastMove,
      winner: s.winner, winLine: s.winLine ? s.winLine.slice() : null, moves: s.moves.slice()
    };
  }

  /* (r,c) 에 p 돌이 있다고 볼 때 dr,dc 방향으로 이어진 돌 정보 */
  function runInfo(board, r, c, dr, dc, p) {
    var count = 1, a = 0, b = 0, k, rr, cc;
    rr = r + dr; cc = c + dc;
    while (inBoard(rr, cc) && board[idx(rr, cc)] === p) { count++; rr += dr; cc += dc; }
    var endA = inBoard(rr, cc) && board[idx(rr, cc)] === 0;
    rr = r - dr; cc = c - dc;
    while (inBoard(rr, cc) && board[idx(rr, cc)] === p) { count++; rr -= dr; cc -= dc; }
    var endB = inBoard(rr, cc) && board[idx(rr, cc)] === 0;
    return { count: count, openA: endA, openB: endB };
  }

  /* (r,c) 에 놓인 돌이 포함된 연속 줄의 인덱스 목록 (이어져 있는 만큼) */
  function runCells(board, r, c, dr, dc, p) {
    var cells = [idx(r, c)], rr = r + dr, cc = c + dc;
    while (inBoard(rr, cc) && board[idx(rr, cc)] === p) { cells.push(idx(rr, cc)); rr += dr; cc += dc; }
    rr = r - dr; cc = c - dc;
    while (inBoard(rr, cc) && board[idx(rr, cc)] === p) { cells.unshift(idx(rr, cc)); rr -= dr; cc -= dc; }
    return cells;
  }

  function runContains(board, qr, qc, tr, tc, dr, dc, p) {
    var rr = qr, cc = qc;
    while (inBoard(rr, cc) && board[idx(rr, cc)] === p) {
      if (rr === tr && cc === tc) return true;
      rr += dr; cc += dc;
    }
    rr = qr - dr; cc = qc - dc;
    while (inBoard(rr, cc) && board[idx(rr, cc)] === p) {
      if (rr === tr && cc === tc) return true;
      rr -= dr; cc -= dc;
    }
    return false;
  }

  /* 방금 (r,c) 에 둔 p 의 승리 여부 → 이긴 줄(인덱스 배열) 또는 null */
  function findWin(board, r, c, p, rule) {
    for (var d = 0; d < 4; d++) {
      var info = runInfo(board, r, c, DIRS[d][0], DIRS[d][1], p);
      var win;
      if (rule === 'renju' && p === BLACK) win = (info.count === 5);
      else win = (info.count >= 5);
      if (win) {
        var cells = runCells(board, r, c, DIRS[d][0], DIRS[d][1], p);
        return cells.length > 5 ? cells.slice(0, 5) : cells;
      }
    }
    return null;
  }

  /* ---------------- 렌주 금수 판정 (흑 전용) ---------------- */
  /* board 에 (r,c) 가 흑으로 놓였다고 가정하고, 그 방향의 '사'(한 수로 정확히 5가 되는 자리 존재) 여부 */
  function isFourDir(board, r, c, dr, dc) {
    for (var k = -4; k <= 4; k++) {
      if (k === 0) continue;
      var qr = r + k * dr, qc = c + k * dc;
      if (!inBoard(qr, qc)) continue;
      var qi = idx(qr, qc);
      if (board[qi] !== 0) continue;
      board[qi] = BLACK;
      var info = runInfo(board, qr, qc, dr, dc, BLACK);
      var ok = false;
      if (info.count === 5) ok = runContains(board, qr, qc, r, c, dr, dc, BLACK);
      board[qi] = 0;
      if (ok) return true;
    }
    return false;
  }

  function countOverlineAt(board, qr, qc) {
    for (var d = 0; d < 4; d++) {
      var info = runInfo(board, qr, qc, DIRS[d][0], DIRS[d][1], BLACK);
      if (info.count >= 6) return true;
    }
    return false;
  }

  function isFourCount(board, qr, qc) {
    var n = 0;
    for (var d = 0; d < 4; d++) if (isFourDir(board, qr, qc, DIRS[d][0], DIRS[d][1])) n++;
    return n;
  }

  /* 열린 삼: 한 수를 더 두어 '열린 사'(양 끝이 열린 4연)를 만들 수 있는 3연 */
  function isOpenThreeDir(board, r, c, dr, dc) {
    for (var k = -4; k <= 4; k++) {
      if (k === 0) continue;
      var qr = r + k * dr, qc = c + k * dc;
      if (!inBoard(qr, qc)) continue;
      var qi = idx(qr, qc);
      if (board[qi] !== 0) continue;
      board[qi] = BLACK;
      /* q 가 장목을 만드는 금수면 이 길은 열린 삼이 아니다 */
      var bad = countOverlineAt(board, qr, qc);
      var ok = false;
      if (!bad) {
        var info = runInfo(board, qr, qc, dr, dc, BLACK);
        if (info.count === 4 && info.openA && info.openB) {
          ok = runContains(board, qr, qc, r, c, dr, dc, BLACK);
          /* 열린 사를 만드는 q 가 이중 사(4-4) 금수이면 열린 삼이 아니다 */
          if (ok && isFourCount(board, qr, qc) >= 2) ok = false;
        }
      }
      board[qi] = 0;
      if (ok) return true;
    }
    return false;
  }

  /* (r,c) 빈칸에 흑이 둘 때의 금수: null | {type, label} */
  function forbiddenType(board, r, c) {
    if (!inBoard(r, c)) return null;
    var i = idx(r, c);
    if (board[i] !== 0) return null;
    board[i] = BLACK;
    var d, info, over = false, five = false;
    for (d = 0; d < 4; d++) {
      info = runInfo(board, r, c, DIRS[d][0], DIRS[d][1], BLACK);
      if (info.count >= 6) over = true;
      else if (info.count === 5) five = true;
    }
    if (over) { board[i] = 0; return { type: 'overline', label: '장목(6개 이상)' }; }
    if (five) { board[i] = 0; return null; } /* 정확히 오목이면 승리 — 금수 아님 */
    var fours = 0, threes = 0;
    for (d = 0; d < 4; d++) {
      if (isFourDir(board, r, c, DIRS[d][0], DIRS[d][1])) fours++;
      else if (isOpenThreeDir(board, r, c, DIRS[d][0], DIRS[d][1])) threes++;
    }
    board[i] = 0;
    if (fours >= 2) return { type: 'four-four', label: '4-4(이중 사)' };
    if (threes >= 2) return { type: 'three-three', label: '3-3(이중 삼)' };
    return null;
  }

  /* 현재 차례가 흑이고 렌주룰일 때만 금수 */
  function forbiddenForTurn(state, r, c) {
    if (state.rule !== 'renju' || state.turn !== BLACK) return null;
    return forbiddenType(state.board, r, c);
  }

  /* 판 위의 모든 금수 자리 (렌주 흑 차례) — 돌 근처만 */
  function listForbidden(state) {
    var out = [];
    if (state.rule !== 'renju' || state.turn !== BLACK || state.winner) return out;
    var b = state.board;
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        if (b[idx(r, c)] !== 0) continue;
        if (!nearStone(b, r, c, 4)) continue;
        var f = forbiddenType(b, r, c);
        if (f) out.push({ r: r, c: c, type: f.type, label: f.label });
      }
    }
    return out;
  }

  function nearStone(board, r, c, dist) {
    for (var dr = -dist; dr <= dist; dr++) {
      for (var dc = -dist; dc <= dist; dc++) {
        var rr = r + dr, cc = c + dc;
        if (inBoard(rr, cc) && board[idx(rr, cc)] !== 0) return true;
      }
    }
    return false;
  }

  /* 착수 가능 여부 확인 */
  function checkMove(state, r, c) {
    if (state.winner) return { ok: false, error: 'over', label: '이미 끝난 대국' };
    if (!inBoard(r, c)) return { ok: false, error: 'bounds', label: '판 밖' };
    if (state.board[idx(r, c)] !== 0) return { ok: false, error: 'occupied', label: '이미 돌이 있음' };
    var f = forbiddenForTurn(state, r, c);
    if (f) return { ok: false, error: 'forbidden', label: f.label, type: f.type };
    return { ok: true, error: null, label: '' };
  }

  function applyMove(state, r, c) {
    var s = cloneState(state);
    var p = s.turn;
    var i = idx(r, c);
    s.board[i] = p;
    s.moves.push(i);
    s.lastMove = i;
    var win = findWin(s.board, r, c, p, s.rule);
    if (win) { s.winner = p; s.winLine = win; }
    else s.turn = p === BLACK ? WHITE : BLACK;
    return s;
  }

  function undoLast(state) {
    var s = cloneState(state);
    if (!s.moves.length) return s;
    var i = s.moves.pop();
    s.board[i] = 0;
    s.winner = 0; s.winLine = null;
    s.turn = s.turn === BLACK ? WHITE : BLACK;
    s.lastMove = s.moves.length ? s.moves[s.moves.length - 1] : -1;
    return s;
  }

  function getStatus(state) {
    if (state.winner) return { over: true, winner: state.winner, winLine: state.winLine, draw: false };
    if (state.moves.length >= N) return { over: true, winner: 0, winLine: null, draw: true };
    return { over: false, winner: 0, winLine: null, draw: false };
  }

  /* ---------------- 평가 · AI ---------------- */
  var WIN_SCORE = 1000000;

  function lineString(board, r, c, dr, dc, p) {
    /* 중심에서 -4..+4, 9글자: 'x'=p, '.'=빈칸, 'o'=상대/판 밖. 중심은 p 로 가정 */
    var s = '';
    for (var k = -4; k <= 4; k++) {
      var rr = r + k * dr, cc = c + k * dc;
      if (k === 0) { s += 'x'; continue; }
      if (!inBoard(rr, cc)) { s += 'o'; continue; }
      var v = board[idx(rr, cc)];
      s += v === 0 ? '.' : (v === p ? 'x' : 'o');
    }
    return s;
  }

  function dirPatternScore(s) {
    if (s.indexOf('xxxxx') >= 0) return WIN_SCORE;            /* 5연 */
    if (s.indexOf('.xxxx.') >= 0) return 200000;              /* 열린 4 */
    if (s.indexOf('xxxx.') >= 0 || s.indexOf('.xxxx') >= 0 ||
        s.indexOf('xxx.x') >= 0 || s.indexOf('x.xxx') >= 0 || s.indexOf('xx.xx') >= 0) return 15000; /* 막힌 4 */
    /* 열린 3 (한 수로 열린 4가 되는 모양) */
    if (s.indexOf('..xxx.') >= 0 || s.indexOf('.xxx..') >= 0 ||
        s.indexOf('.x.xx.') >= 0 || s.indexOf('.xx.x.') >= 0) return 6000;
    /* 막힌 3 */
    if (s.indexOf('xxx.') >= 0 || s.indexOf('.xxx') >= 0 || s.indexOf('x.xx') >= 0 ||
        s.indexOf('xx.x') >= 0 || s.indexOf('x.x.x') >= 0) return 700;
    /* 열린 2 · 막힌 2 */
    if (s.indexOf('..xx.') >= 0 || s.indexOf('.xx..') >= 0 || s.indexOf('.x.x.') >= 0) return 420;
    if (s.indexOf('xx.') >= 0 || s.indexOf('.xx') >= 0 || s.indexOf('x.x') >= 0) return 60;
    if (s.indexOf('.x.') >= 0) return 12;
    return 2;
  }

  /* 빈칸 (r,c) 에 p 가 둘 때의 공격 점수 (4방향 합) */
  function scorePoint(board, r, c, p) {
    var total = 0;
    for (var d = 0; d < 4; d++) {
      var s = lineString(board, r, c, DIRS[d][0], DIRS[d][1], p);
      total += dirPatternScore(s);
    }
    return total;
  }

  function candidates(board, limit) {
    /* 돌 근처(체비셰프 2) 빈칸. 판이 비면 중앙 */
    var list = [], hasStone = false, r, c;
    for (var i = 0; i < N; i++) if (board[i]) { hasStone = true; break; }
    if (!hasStone) return [{ r: 7, c: 7 }];
    var seen = {};
    for (i = 0; i < N; i++) {
      if (!board[i]) continue;
      var br = rowOf(i), bc = colOf(i);
      for (var dr = -2; dr <= 2; dr++) {
        for (var dc = -2; dc <= 2; dc++) {
          r = br + dr; c = bc + dc;
          if (!inBoard(r, c)) continue;
          var j = idx(r, c);
          if (board[j] !== 0 || seen[j]) continue;
          seen[j] = 1;
          list.push({ r: r, c: c });
        }
      }
    }
    return list;
  }

  function centerBonus(r, c) {
    var d = Math.abs(r - 7) + Math.abs(c - 7);
    return Math.max(0, 14 - d) * 3;
  }

  /* level: 'easy' | 'normal' | 'hard' */
  function chooseMove(state, level) {
    if (state.winner) return null;
    var board = state.board, me = state.turn, opp = me === BLACK ? WHITE : BLACK;
    var cands = candidates(board);
    var renjuBlack = (state.rule === 'renju' && me === BLACK);
    var scored = [];
    for (var i = 0; i < cands.length; i++) {
      var r = cands[i].r, c = cands[i].c;
      if (renjuBlack && forbiddenType(board, r, c)) continue;
      var atk = scorePoint(board, r, c, me);
      var def = scorePoint(board, r, c, opp);
      scored.push({ r: r, c: c, atk: atk, def: def, cb: centerBonus(r, c) });
    }
    if (!scored.length) {
      /* 금수밖에 없으면 아무 빈칸이나 */
      for (var rr = 0; rr < SIZE; rr++) for (var cc = 0; cc < SIZE; cc++) if (!board[idx(rr, cc)]) return { r: rr, c: cc };
      return null;
    }
    if (level === 'easy') {
      /* 쉬움: 공격 위주로 보되 무작위성이 크고 수비를 자주 놓친다 */
      var bestE = null, bestES = -Infinity;
      for (var e = 0; e < scored.length; e++) {
        var x = scored[e];
        var sc = x.atk * 0.9 + x.def * 0.35 + x.cb + Math.random() * 2600;
        if (sc > bestES) { bestES = sc; bestE = x; }
      }
      return { r: bestE.r, c: bestE.c };
    }
    /* 즉시 승리 */
    var winNow = null;
    for (var w = 0; w < scored.length; w++) if (scored[w].atk >= WIN_SCORE) { winNow = scored[w]; break; }
    if (winNow) return { r: winNow.r, c: winNow.c };
    /* 상대 즉시 승리 차단 (막을 자리 중 가장 좋은 곳) */
    var blockBest = null;
    for (var b = 0; b < scored.length; b++) {
      if (scored[b].def >= WIN_SCORE) {
        if (!blockBest || scored[b].atk + scored[b].cb > blockBest.atk + blockBest.cb) blockBest = scored[b];
      }
    }
    if (blockBest) return { r: blockBest.r, c: blockBest.c };
    if (level === 'normal') {
      var bestN = null, bestNS = -Infinity;
      for (var n = 0; n < scored.length; n++) {
        var y = scored[n];
        var sN = y.atk + y.def * 1.08 + y.cb + Math.random() * 40;
        if (sN > bestNS) { bestNS = sN; bestN = y; }
      }
      return { r: bestN.r, c: bestN.c };
    }
    /* 어려움: 상위 후보에 대해 2수 앞(내 수 → 상대 최선 응수)을 얕게 내다본다 */
    scored.sort(function (a, b) { return (b.atk + b.def * 1.1 + b.cb) - (a.atk + a.def * 1.1 + a.cb); });
    var top = scored.slice(0, 12);
    var bestH = null, bestHV = -Infinity;
    for (var t = 0; t < top.length; t++) {
      var m = top[t];
      var mi = idx(m.r, m.c);
      board[mi] = me;
      /* 상대 최선 응수: 후보를 다시 추리고 점수 최대 */
      var oppCands = candidates(board);
      var oppScored = [];
      for (var o = 0; o < oppCands.length; o++) {
        var or = oppCands[o].r, oc = oppCands[o].c;
        if (state.rule === 'renju' && opp === BLACK && forbiddenType(board, or, oc)) continue;
        var oAtk = scorePoint(board, or, oc, opp);
        var oDef = scorePoint(board, or, oc, me);
        oppScored.push({ atk: oAtk, def: oDef, val: oAtk + oDef * 1.0 + centerBonus(or, oc) });
      }
      oppScored.sort(function (a, b) { return b.val - a.val; });
      var oppBestVal = 0;
      for (var p = 0; p < Math.min(8, oppScored.length); p++) if (oppScored[p].val > oppBestVal) oppBestVal = oppScored[p].val;
      board[mi] = 0;
      // 내 수의 가치: 내 공격 + 상대 위협 차단 - 상대 최선 응수
      var v = m.atk * 1.0 + m.def * 1.05 + m.cb - oppBestVal * 0.86 + Math.random() * 30;
      if (v > bestHV) { bestHV = v; bestH = m; }
    }
    return { r: bestH.r, c: bestH.c };
  }

  var api = {
    SIZE: SIZE, N: N, BLACK: BLACK, WHITE: WHITE, DIRS: DIRS, WIN_SCORE: WIN_SCORE,
    idx: idx, rowOf: rowOf, colOf: colOf, inBoard: inBoard,
    initialState: initialState, cloneState: cloneState,
    runInfo: runInfo, findWin: findWin,
    forbiddenType: forbiddenType, forbiddenForTurn: forbiddenForTurn, listForbidden: listForbidden,
    checkMove: checkMove, applyMove: applyMove, undoLast: undoLast, getStatus: getStatus,
    scorePoint: scorePoint, dirPatternScore: dirPatternScore, chooseMove: chooseMove
  };

  global.OmokEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
