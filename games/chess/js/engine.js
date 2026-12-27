/* =====================================================================
   체스 규칙 엔진 (순수 함수 · UI 없음) — Play.hancum /games/chess/
   ---------------------------------------------------------------------
   보드: 64칸 배열. 0 = 빈칸. 흰색(플레이어)은 대문자 'PNBRQK',
   검은색(AI)은 소문자 'pnbrqk'. 인덱스 0 = a8, 63 = h1.
   흰색은 위(행 감소)로, 검은색은 아래(행 증가)로 움직인다.

   지원: 모든 말 행마 · 캐슬링(킹사이드/퀸사이드) · 앙파상 ·
         프로모션(Q/R/B/N) · 체크/체크메이트/스테일메이트 ·
         기물부족 무승부 · 50수 무승부 · 알파-베타 AI(3단계)

   브라우저에서는 window.ChessEngine, Node 에서는 module.exports 로 노출.
   ===================================================================== */
(function (global) {
  'use strict';

  var FILES = 'abcdefgh';
  var KNIGHT_OFF = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  var KING_OFF = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  var BISHOP_DIR = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  var ROOK_DIR = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  var PROMO_PIECES = ['Q', 'R', 'B', 'N'];

  var VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  var CAP_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 20 };

  /* 위치 테이블 (a8 → h1 순서, 흰색 기준 — 검은색은 행을 뒤집어 사용) */
  var PST = {
    p: [
      0, 0, 0, 0, 0, 0, 0, 0,
      50, 50, 50, 50, 50, 50, 50, 50,
      10, 10, 20, 30, 30, 20, 10, 10,
      5, 5, 10, 25, 25, 10, 5, 5,
      0, 0, 0, 20, 20, 0, 0, 0,
      5, -5, -10, 0, 0, -10, -5, 5,
      5, 10, 10, -20, -20, 10, 10, 5,
      0, 0, 0, 0, 0, 0, 0, 0
    ],
    n: [
      -50, -40, -30, -30, -30, -30, -40, -50,
      -40, -20, 0, 0, 0, 0, -20, -40,
      -30, 0, 10, 15, 15, 10, 0, -30,
      -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30,
      -30, 5, 10, 15, 15, 10, 5, -30,
      -40, -20, 0, 5, 5, 0, -20, -40,
      -50, -40, -30, -30, -30, -30, -40, -50
    ],
    b: [
      -20, -10, -10, -10, -10, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 10, 10, 5, 0, -10,
      -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10,
      -10, 10, 10, 10, 10, 10, 10, -10,
      -10, 5, 0, 0, 0, 0, 5, -10,
      -20, -10, -10, -10, -10, -10, -10, -20
    ],
    r: [
      0, 0, 0, 0, 0, 0, 0, 0,
      5, 10, 10, 10, 10, 10, 10, 5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      0, 0, 0, 5, 5, 0, 0, 0
    ],
    q: [
      -20, -10, -10, -5, -5, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 5, 5, 5, 0, -10,
      -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5,
      -10, 5, 5, 5, 5, 5, 0, -10,
      -10, 0, 5, 0, 0, 0, 0, -10,
      -20, -10, -10, -5, -5, -10, -10, -20
    ],
    k: [
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -20, -30, -30, -40, -40, -30, -30, -20,
      -10, -20, -20, -20, -20, -20, -20, -10,
      20, 20, 0, 0, 0, 0, 20, 20,
      20, 30, 10, 0, 0, 10, 30, 20
    ]
  };

  function colorOf(p) {
    if (!p) return null;
    return (p >= 'A' && p <= 'Z') ? 'w' : 'b';
  }
  function other(c) { return c === 'w' ? 'b' : 'w'; }

  function parseSquare(name) {
    if (typeof name !== 'string' || name.length !== 2) return -1;
    var c = FILES.indexOf(name[0].toLowerCase());
    var r = 8 - parseInt(name[1], 10);
    if (c < 0 || r < 0 || r > 7) return -1;
    return r * 8 + c;
  }
  function squareName(i) {
    return FILES[i & 7] + (8 - (i >> 3));
  }

  function initialState() {
    var b = new Array(64).fill(0);
    var back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
    for (var c = 0; c < 8; c++) {
      b[c] = back[c];
      b[8 + c] = 'p';
      b[48 + c] = 'P';
      b[56 + c] = back[c].toUpperCase();
    }
    return { board: b, turn: 'w', castling: { wK: true, wQ: true, bK: true, bQ: true }, ep: -1, half: 0, full: 1 };
  }

  function emptyState(turn) {
    return {
      board: new Array(64).fill(0),
      turn: turn || 'w',
      castling: { wK: false, wQ: false, bK: false, bQ: false },
      ep: -1, half: 0, full: 1
    };
  }

  function cloneState(s) {
    return {
      board: s.board.slice(),
      turn: s.turn,
      castling: { wK: s.castling.wK, wQ: s.castling.wQ, bK: s.castling.bK, bQ: s.castling.bQ },
      ep: s.ep, half: s.half, full: s.full
    };
  }

  function symOf(s) {
    return s.board.map(function (p) { return p || '.'; }).join('');
  }
  function stateFromString(str, turn, castling, ep) {
    var s = emptyState(turn || 'w');
    for (var i = 0; i < 64; i++) {
      var ch = str[i];
      s.board[i] = (ch && ch !== '.') ? ch : 0;
    }
    if (castling) {
      s.castling.wK = castling.indexOf('K') >= 0;
      s.castling.wQ = castling.indexOf('Q') >= 0;
      s.castling.bK = castling.indexOf('k') >= 0;
      s.castling.bQ = castling.indexOf('q') >= 0;
    }
    s.ep = (typeof ep === 'number') ? ep : (ep ? parseSquare(ep) : -1);
    return s;
  }

  function findKing(board, color) {
    var k = color === 'w' ? 'K' : 'k';
    for (var i = 0; i < 64; i++) if (board[i] === k) return i;
    return -1;
  }

  /* sq 칸이 by 색의 공격을 받는가 */
  function isAttacked(state, sq, by) {
    var b = state.board, r = sq >> 3, c = sq & 7, i, p, nr, nc;
    /* 폰: 흰 폰은 아래쪽(행+1)에서 위로 공격 */
    var pr = by === 'w' ? r + 1 : r - 1;
    if (pr >= 0 && pr < 8) {
      for (i = -1; i <= 1; i += 2) {
        nc = c + i;
        if (nc < 0 || nc > 7) continue;
        p = b[pr * 8 + nc];
        if (p && p.toLowerCase() === 'p' && colorOf(p) === by) return true;
      }
    }
    /* 나이트 */
    for (i = 0; i < 8; i++) {
      nr = r + KNIGHT_OFF[i][0]; nc = c + KNIGHT_OFF[i][1];
      if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
      p = b[nr * 8 + nc];
      if (p && p.toLowerCase() === 'n' && colorOf(p) === by) return true;
    }
    /* 킹 */
    for (i = 0; i < 8; i++) {
      nr = r + KING_OFF[i][0]; nc = c + KING_OFF[i][1];
      if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
      p = b[nr * 8 + nc];
      if (p && p.toLowerCase() === 'k' && colorOf(p) === by) return true;
    }
    /* 직선 슬라이더 (룩/퀸) */
    for (i = 0; i < 4; i++) {
      var dr = ROOK_DIR[i][0], dc = ROOK_DIR[i][1];
      nr = r + dr; nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        p = b[nr * 8 + nc];
        if (p) {
          if (colorOf(p) === by && (p.toLowerCase() === 'r' || p.toLowerCase() === 'q')) return true;
          break;
        }
        nr += dr; nc += dc;
      }
    }
    /* 대각 슬라이더 (비숍/퀸) */
    for (i = 0; i < 4; i++) {
      var br = BISHOP_DIR[i][0], bc = BISHOP_DIR[i][1];
      nr = r + br; nc = c + bc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        p = b[nr * 8 + nc];
        if (p) {
          if (colorOf(p) === by && (p.toLowerCase() === 'b' || p.toLowerCase() === 'q')) return true;
          break;
        }
        nr += br; nc += bc;
      }
    }
    return false;
  }

  function isInCheck(state, color) {
    var k = findKing(state.board, color);
    if (k < 0) return false;
    return isAttacked(state, k, other(color));
  }

  function mkMove(from, to, piece, extra) {
    var m = { from: from, to: to, piece: piece, captured: 0, promo: '', castle: '', ep: false, epSq: -1, double: false };
    if (extra) for (var k in extra) m[k] = extra[k];
    return m;
  }

  /* 유사 합법수 (자기 킹 안전은 따지지 않음) */
  function genPseudo(state, color) {
    var b = state.board, list = [], i, r, c, p, t;
    for (i = 0; i < 64; i++) {
      p = b[i];
      if (!p || colorOf(p) !== color) continue;
      r = i >> 3; c = i & 7;
      var t0 = p.toLowerCase();
      if (t0 === 'p') {
        var dir = color === 'w' ? -1 : 1;
        var startRow = color === 'w' ? 6 : 1;
        var promoRow = color === 'w' ? 0 : 7;
        var nr = r + dir;
        if (nr >= 0 && nr < 8) {
          t = nr * 8 + c;
          if (!b[t]) {
            if (nr === promoRow) {
              for (var k = 0; k < 4; k++) list.push(mkMove(i, t, p, { promo: PROMO_PIECES[k] }));
            } else {
              list.push(mkMove(i, t, p));
              if (r === startRow) {
                var t2 = (r + dir * 2) * 8 + c;
                if (!b[t2]) list.push(mkMove(i, t2, p, { double: true }));
              }
            }
          }
          for (var s = -1; s <= 1; s += 2) {
            var nc = c + s;
            if (nc < 0 || nc > 7) continue;
            t = nr * 8 + nc;
            if (b[t] && colorOf(b[t]) !== color) {
              if (nr === promoRow) {
                for (var k2 = 0; k2 < 4; k2++) list.push(mkMove(i, t, p, { captured: b[t], promo: PROMO_PIECES[k2] }));
              } else list.push(mkMove(i, t, p, { captured: b[t] }));
            } else if (t === state.ep && !b[t]) {
              var capSq = r * 8 + nc;
              var cp = b[capSq];
              if (cp && cp.toLowerCase() === 'p' && colorOf(cp) !== color) {
                list.push(mkMove(i, t, p, { captured: cp, ep: true, epSq: capSq }));
              }
            }
          }
        }
      } else if (t0 === 'n') {
        for (var n = 0; n < 8; n++) {
          var nRow = r + KNIGHT_OFF[n][0], nCol = c + KNIGHT_OFF[n][1];
          if (nRow < 0 || nRow > 7 || nCol < 0 || nCol > 7) continue;
          t = nRow * 8 + nCol;
          if (!b[t]) list.push(mkMove(i, t, p));
          else if (colorOf(b[t]) !== color) list.push(mkMove(i, t, p, { captured: b[t] }));
        }
      } else if (t0 === 'b' || t0 === 'r' || t0 === 'q') {
        var dirs = t0 === 'b' ? BISHOP_DIR : (t0 === 'r' ? ROOK_DIR : ROOK_DIR.concat(BISHOP_DIR));
        for (var d = 0; d < dirs.length; d++) {
          var dr = dirs[d][0], dc = dirs[d][1];
          var rr = r + dr, cc = c + dc;
          while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
            t = rr * 8 + cc;
            if (!b[t]) list.push(mkMove(i, t, p));
            else {
              if (colorOf(b[t]) !== color) list.push(mkMove(i, t, p, { captured: b[t] }));
              break;
            }
            rr += dr; cc += dc;
          }
        }
      } else if (t0 === 'k') {
        for (var kk = 0; kk < 8; kk++) {
          var kRow = r + KING_OFF[kk][0], kCol = c + KING_OFF[kk][1];
          if (kRow < 0 || kRow > 7 || kCol < 0 || kCol > 7) continue;
          t = kRow * 8 + kCol;
          if (!b[t]) list.push(mkMove(i, t, p));
          else if (colorOf(b[t]) !== color) list.push(mkMove(i, t, p, { captured: b[t] }));
        }
        /* 캐슬링 */
        var opp = other(color);
        var row = color === 'w' ? 7 : 0;
        var eSq = row * 8 + 4;
        if (i === eSq && !isAttacked(state, eSq, opp)) {
          var rs = color === 'w' ? 'R' : 'r';
          var rightK = color === 'w' ? state.castling.wK : state.castling.bK;
          var rightQ = color === 'w' ? state.castling.wQ : state.castling.bQ;
          if (rightK && b[row * 8 + 7] === rs && !b[row * 8 + 5] && !b[row * 8 + 6] &&
              !isAttacked(state, row * 8 + 5, opp) && !isAttacked(state, row * 8 + 6, opp)) {
            list.push(mkMove(eSq, row * 8 + 6, p, { castle: 'K' }));
          }
          if (rightQ && b[row * 8 + 0] === rs && !b[row * 8 + 1] && !b[row * 8 + 2] && !b[row * 8 + 3] &&
              !isAttacked(state, row * 8 + 3, opp) && !isAttacked(state, row * 8 + 2, opp)) {
            list.push(mkMove(eSq, row * 8 + 2, p, { castle: 'Q' }));
          }
        }
      }
    }
    return list;
  }

  /* 보드에 실제로 수를 적용 (원본 state 를 변경) — 되돌리기 정보 반환 */
  function makeMoveInPlace(s, m) {
    var b = s.board;
    var p = b[m.from];
    var u = {
      turn: s.turn,
      castling: { wK: s.castling.wK, wQ: s.castling.wQ, bK: s.castling.bK, bQ: s.castling.bQ },
      ep: s.ep, half: s.half, full: s.full,
      piece: p, captured: 0, capturedSq: -1
    };
    var color = colorOf(p);
    b[m.from] = 0;
    var capSq = m.to;
    if (m.ep) capSq = (m.epSq !== undefined && m.epSq >= 0) ? m.epSq : ((m.from >> 3) * 8 + (m.to & 7));
    if (b[capSq]) { u.captured = b[capSq]; b[capSq] = 0; }
    u.capturedSq = capSq;
    /* 프로모션 */
    var placed = p;
    if (p.toLowerCase() === 'p' && ((color === 'w' && (m.to >> 3) === 0) || (color === 'b' && (m.to >> 3) === 7))) {
      var pr = (m.promo || 'Q').toUpperCase();
      placed = color === 'w' ? pr : pr.toLowerCase();
    }
    b[m.to] = placed;
    /* 캐슬링 룩 이동 */
    if (m.castle) {
      var row = m.from >> 3;
      var rf = row * 8 + (m.castle === 'K' ? 7 : 0);
      var rt = row * 8 + (m.castle === 'K' ? 5 : 3);
      b[rt] = b[rf]; b[rf] = 0;
      u.rookFrom = rf; u.rookTo = rt;
    }
    /* 캐슬링 권리 갱신 */
    if (p === 'K') { s.castling.wK = false; s.castling.wQ = false; }
    if (p === 'k') { s.castling.bK = false; s.castling.bQ = false; }
    if (m.from === 63 || m.to === 63) s.castling.wK = false;
    if (m.from === 56 || m.to === 56) s.castling.wQ = false;
    if (m.from === 7 || m.to === 7) s.castling.bK = false;
    if (m.from === 0 || m.to === 0) s.castling.bQ = false;
    /* 앙파상 칸 */
    s.ep = m.double ? (m.from + (color === 'w' ? -8 : 8)) : -1;
    /* 50수 규칙 */
    s.half = (p.toLowerCase() === 'p' || u.captured) ? 0 : s.half + 1;
    if (s.turn === 'b') s.full += 1;
    s.turn = other(s.turn);
    return u;
  }

  function unmakeMoveInPlace(s, m, u) {
    var b = s.board;
    b[m.to] = 0;
    if (u.captured) b[u.capturedSq] = u.captured;
    b[m.from] = u.piece;
    if (m.castle) {
      b[u.rookFrom] = b[u.rookTo];
      b[u.rookTo] = 0;
    }
    s.castling.wK = u.castling.wK; s.castling.wQ = u.castling.wQ;
    s.castling.bK = u.castling.bK; s.castling.bQ = u.castling.bQ;
    s.ep = u.ep; s.half = u.half; s.full = u.full; s.turn = u.turn;
  }

  /* 합법수 목록 */
  function legalMoves(state, color) {
    var moving = color || state.turn;
    var pseudo = genPseudo(state, moving);
    var out = [];
    var opp = other(moving);
    for (var i = 0; i < pseudo.length; i++) {
      var m = pseudo[i];
      var u = makeMoveInPlace(state, m);
      var k = findKing(state.board, moving);
      var ok = k >= 0 && !isAttacked(state, k, opp);
      unmakeMoveInPlace(state, m, u);
      if (ok) out.push(m);
    }
    return out;
  }

  /* 원본을 바꾸지 않고 수를 적용한 새 state 반환 */
  function applyMove(state, move) {
    var s = cloneState(state);
    var m = move;
    if (!m.piece) m = Object.assign({}, move, { piece: s.board[move.from] });
    makeMoveInPlace(s, m);
    return s;
  }

  function insufficientMaterial(state) {
    var b = state.board, minors = [], bishops = [], knights = 0, otherPieces = 0;
    for (var i = 0; i < 64; i++) {
      var p = b[i];
      if (!p) continue;
      var t = p.toLowerCase();
      if (t === 'k') continue;
      if (t === 'b') bishops.push((i >> 3) + (i & 7));
      else if (t === 'n') knights++;
      else otherPieces++;
    }
    if (otherPieces) return false;
    if (knights === 0 && bishops.length === 0) return true;           /* K vs K */
    if (knights === 1 && bishops.length === 0) return true;           /* K+N vs K */
    if (knights === 0 && bishops.length === 1) return true;           /* K+B vs K */
    if (knights === 0 && bishops.length > 0) {
      /* 같은 색 칸 비숍만 남으면 무승부 (K+B vs K+B 같은 색 포함) */
      var first = bishops[0] % 2, same = true;
      for (var j = 1; j < bishops.length; j++) if (bishops[j] % 2 !== first) { same = false; break; }
      if (same) return true;
    }
    return false;
  }

  function getGameStatus(state) {
    var check = isInCheck(state, state.turn);
    var moves = legalMoves(state);
    if (moves.length === 0) {
      if (check) return { over: true, result: other(state.turn), reason: 'checkmate', check: true, moves: 0 };
      return { over: true, result: 'draw', reason: 'stalemate', check: false, moves: 0 };
    }
    if (insufficientMaterial(state)) return { over: true, result: 'draw', reason: 'insufficient', check: check, moves: moves.length };
    if (state.half >= 100) return { over: true, result: 'draw', reason: 'fifty', check: check, moves: moves.length };
    return { over: false, result: null, reason: null, check: check, moves: moves.length };
  }

  /* ---------------- 평가 · 탐색 ---------------- */

  function evaluate(s) {
    var score = 0, b = s.board;
    for (var i = 0; i < 64; i++) {
      var p = b[i];
      if (!p) continue;
      var t = p.toLowerCase();
      var white = (p === p.toUpperCase());
      var idx = white ? i : (i ^ 56);
      var v = VALUE[t] + (t === 'k' ? 0 : PST[t][idx]);
      score += white ? v : -v;
    }
    return s.turn === 'w' ? score : -score;
  }

  function orderMoves(s, moves) {
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      var sc = 0;
      if (m.captured) sc += 10000 + CAP_VALUE[m.captured.toLowerCase()] * 100 - CAP_VALUE[m.piece.toLowerCase()];
      if (m.promo) sc += 8000 + CAP_VALUE[m.promo.toLowerCase()] * 50;
      if (m.castle) sc += 300;
      m._ord = sc;
    }
    moves.sort(function (a, b) { return b._ord - a._ord; });
  }

  var MATE = 1000000;
  var QUIESCE_DEPTH = 4;

  function quiesce(s, alpha, beta, ply, ctx, qd) {
    ctx.nodes++;
    if ((ctx.nodes & 1023) === 0 && Date.now() > ctx.deadline) ctx.abort = true;
    if (ctx.abort) return 0;
    var stand = evaluate(s);
    if (qd <= 0) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    var all = legalMoves(s);
    var caps = [];
    for (var i = 0; i < all.length; i++) if (all[i].captured || all[i].promo) caps.push(all[i]);
    orderMoves(s, caps);
    var best = stand;
    for (var j = 0; j < caps.length; j++) {
      var m = caps[j];
      var u = makeMoveInPlace(s, m);
      var sc = -quiesce(s, -beta, -alpha, ply + 1, ctx, qd - 1);
      unmakeMoveInPlace(s, m, u);
      if (ctx.abort) return 0;
      if (sc > best) best = sc;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) break;
    }
    return best;
  }

  function negamax(s, depth, alpha, beta, ply, ctx) {
    ctx.nodes++;
    if ((ctx.nodes & 1023) === 0 && Date.now() > ctx.deadline) ctx.abort = true;
    if (ctx.abort) return 0;
    var moves = legalMoves(s);
    if (moves.length === 0) {
      return isInCheck(s, s.turn) ? (-MATE + ply) : 0;
    }
    if (depth <= 0) return quiesce(s, alpha, beta, ply, ctx, QUIESCE_DEPTH);
    orderMoves(s, moves);
    var best = -Infinity;
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      var u = makeMoveInPlace(s, m);
      var sc = -negamax(s, depth - 1, -beta, -alpha, ply + 1, ctx);
      unmakeMoveInPlace(s, m, u);
      if (ctx.abort) return 0;
      if (sc > best) best = sc;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) break;
    }
    return best;
  }

  /* level: 'easy' | 'normal' | 'hard' */
  function chooseMove(state, level, opts) {
    var moves = legalMoves(state);
    if (!moves.length) return null;
    var lvl = level === 'hard' ? 3 : (level === 'normal' ? 2 : 1);
    if (lvl === 1) {
      /* 쉬움: 가벼운 기물 평가 + 큰 무작위성 (잡을 수 있는 말은 대체로 잡는다) */
      var best1 = null, bestSc = -Infinity;
      for (var i = 0; i < moves.length; i++) {
        var m = moves[i];
        var sc = Math.random() * 150;
        if (m.captured) sc += CAP_VALUE[m.captured.toLowerCase()] * 14;
        if (m.promo) sc += 240;
        if (m.castle) sc += 30;
        if (sc > bestSc) { bestSc = sc; best1 = m; }
      }
      return best1;
    }
    var ctx = {
      nodes: 0,
      deadline: Date.now() + ((opts && opts.timeMs) || (lvl === 3 ? 1500 : 450)),
      abort: false
    };
    var s = cloneState(state);
    orderMoves(s, moves);
    var bestMove = moves[0];
    for (var d = 1; d <= lvl; d++) {
      var alpha = -Infinity, iterBest = null, iterScore = -Infinity;
      var scored = [];
      for (var k = 0; k < moves.length; k++) {
        var mm = moves[k];
        var u = makeMoveInPlace(s, mm);
        var val = -negamax(s, d - 1, -Infinity, -alpha, 1, ctx);
        unmakeMoveInPlace(s, mm, u);
        if (ctx.abort) break;
        scored.push({ m: mm, v: val });
        if (val > iterScore) { iterScore = val; iterBest = mm; }
        if (val > alpha) alpha = val;
      }
      if (ctx.abort && !iterBest) break;
      if (iterBest) {
        /* 같은 점수권 후보 중 무작위 선택(매번 같은 수만 두지 않게) — 메이트 권은 정확히 같은 점수만 */
        var near = scored.filter(function (x) {
          if (iterScore >= MATE - 1000) return x.v === iterScore;
          return x.v >= iterScore - 8;
        });
        bestMove = near[Math.floor(Math.random() * near.length)].m;
        if (opts && opts.debug) opts.debug.push({ d: d, score: iterScore, abort: ctx.abort, nodes: ctx.nodes, scored: scored.map(function (x) { return moveToUci(x.m) + ':' + x.v; }) });
        /* 다음 깊이에서 이번 최선수를 먼저 탐색 */
        moves.sort(function (a, b) {
          if (a === bestMove) return -1;
          if (b === bestMove) return 1;
          return (b._ord || 0) - (a._ord || 0);
        });
      }
      if (ctx.abort) break;
    }
    return bestMove;
  }

  /* 같은 수 반복/기보 표기용 */
  function moveToUci(m) {
    return squareName(m.from) + squareName(m.to) + (m.promo ? m.promo.toLowerCase() : '');
  }
  function moveFromUci(state, uci) {
    var from = parseSquare(uci.slice(0, 2)), to = parseSquare(uci.slice(2, 4));
    var promo = uci.length > 4 ? uci[4].toUpperCase() : '';
    var list = legalMoves(state);
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.from === from && m.to === to && (m.promo ? m.promo === promo : !promo)) return m;
    }
    return null;
  }

  var api = {
    initial: initialState,
    initialState: initialState,
    emptyState: emptyState,
    cloneState: cloneState,
    stateFromString: stateFromString,
    symOf: symOf,
    parseSquare: parseSquare,
    squareName: squareName,
    colorOf: colorOf,
    findKing: findKing,
    isAttacked: isAttacked,
    isInCheck: isInCheck,
    genPseudo: genPseudo,
    legalMoves: legalMoves,
    applyMove: applyMove,
    makeMoveInPlace: makeMoveInPlace,
    unmakeMoveInPlace: unmakeMoveInPlace,
    insufficientMaterial: insufficientMaterial,
    getGameStatus: getGameStatus,
    evaluate: evaluate,
    chooseMove: chooseMove,
    moveToUci: moveToUci,
    moveFromUci: moveFromUci,
    pieceValue: VALUE
  };

  global.ChessEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
