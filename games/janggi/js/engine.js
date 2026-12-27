/* =====================================================================
   한국 장기 규칙 엔진 (순수 함수 · UI 없음) — Play.hancum /games/janggi/
   ---------------------------------------------------------------------
   판: 9줄(열 0..8) × 10행(행 0..9). 인덱스 = 행*9 + 열.
   행 0 = 맨 위(한, 漢 · 소문자 'k a r c h e p'), 행 9 = 맨 아래(초, 楚 · 대문자).
   초가 먼저 두고 위로(행 감소) 전진, 한은 아래로(행 증가) 전진.
   궁성: 초 = 행 7..9 · 열 3..5 / 한 = 행 0..2 · 열 3..5 (대각선 X자 포함).

   행마:  차(직선 + 궁성 대각선) · 포(정확히 1개 기물 넘기, 포는 못 넘음,
         궁성 대각선 넘기) · 마(직선1+대각선1, 멱) · 상(직선1+대각선2, 멱 2곳) ·
         궁/사(궁성 안, 대각선 포함) · 졸/병(전진·좌우 + 상대 궁성 대각선 전진)
   특수:  장군/멍군 · 외통 · 한수 쉼(패스) · 연속 패스/50수 무포획 → 점수 판정
         (차13·포7·마5·상3·사3·졸2 + 한 덤 1.5) · 알파-베타 AI 3단계
   ===================================================================== */
(function (global) {
  'use strict';

  var COLS = 9, ROWS = 10, N = 90;
  var CHO = 'cho', HAN = 'han';

  var VALUE = { k: 0, a: 3, e: 3, h: 5, r: 13, c: 7, p: 2 };
  var PIECE_NAME_KO = { k: '궁', a: '사', r: '차', c: '포', h: '마', e: '상', p: '병' };
  var PIECE_HANJA = {
    cho: { k: '楚', a: '士', r: '車', c: '包', h: '馬', e: '象', p: '卒' },
    han: { k: '漢', a: '士', r: '車', c: '包', h: '馬', e: '象', p: '兵' }
  };

  var CHARIM = {
    an:     { id: 'an',     name: '안상 · 원앙마',  pattern: '마·상·상·마', arr: ['H', 'E', 'E', 'H'] },
    bakkat: { id: 'bakkat', name: '바깥상 · 양귀마', pattern: '상·마·마·상', arr: ['E', 'H', 'H', 'E'] },
    left:   { id: 'left',   name: '왼상차림',       pattern: '상·마·상·마', arr: ['E', 'H', 'E', 'H'] },
    right:  { id: 'right',  name: '오른상차림',     pattern: '마·상·마·상', arr: ['H', 'E', 'H', 'E'] }
  };
  var CHARIM_LIST = [CHARIM.an, CHARIM.bakkat, CHARIM.left, CHARIM.right];

  function idx(r, c) { return r * COLS + c; }
  function rowOf(i) { return Math.floor(i / COLS); }
  function colOf(i) { return i % COLS; }
  function inBoard(r, c) { return r >= 0 && r < ROWS && c >= 0 && c < COLS; }
  function colorOf(p) {
    if (!p) return null;
    return (p >= 'A' && p <= 'Z') ? CHO : HAN;
  }
  function other(color) { return color === CHO ? HAN : CHO; }
  function inPalace(color, r, c) {
    if (c < 3 || c > 5) return false;
    return color === CHO ? (r >= 7 && r <= 9) : (r >= 0 && r <= 2);
  }
  function palaceCenter(color) { return color === CHO ? 8 : 1; }

  /* 궁성 안에서 선을 따라 한 칸 (직선 + 대각선) */
  function palaceNeighbors(color, r, c) {
    var out = [], d, nr, nc;
    var orth = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (d = 0; d < 4; d++) {
      nr = r + orth[d][0]; nc = c + orth[d][1];
      if (inPalace(color, nr, nc)) out.push([nr, nc]);
    }
    var mid = palaceCenter(color);
    var top = color === CHO ? 7 : 0, bot = color === CHO ? 9 : 2;
    /* 중심 ↔ 네 모서리 대각선 */
    if (r === mid && c === 4) {
      var corners = [[top, 3], [top, 5], [bot, 3], [bot, 5]];
      for (d = 0; d < 4; d++) out.push(corners[d]);
    } else if ((r === top || r === bot) && (c === 3 || c === 5)) {
      out.push([mid, 4]);
    }
    return out;
  }

  /* 궁성 대각선 3칸 줄 [모서리A, 중심, 모서리B] — 그 칸이 대각선 위면 반환 */
  function palaceDiagLine(r, c) {
    for (var s = 0; s < 2; s++) {
      var color = s === 0 ? CHO : HAN;
      if (!inPalace(color, r, c)) continue;
      var mid = palaceCenter(color);
      var top = color === CHO ? 7 : 0, bot = color === CHO ? 9 : 2;
      if (c === 4 && r === mid) {
        /* 중심이면 대각선 두 줄 모두 통과 — 차/포는 한 번에 한 방향만 고른다 */
        return [
          [[top, 3], [mid, 4], [bot, 5]],
          [[top, 5], [mid, 4], [bot, 3]]
        ];
      }
      if ((c === 3 || c === 5) && (r === top || r === bot)) {
        var oc = c === 3 ? 5 : 3;
        var oRow = r === top ? bot : top;
        return [[[r, c], [mid, 4], [oRow, oc]]];
      }
    }
    return [];
  }

  function makeBoard(charimId) {
    var ch = CHARIM[charimId] || CHARIM.an;
    var a = ch.arr;
    var b = new Array(N).fill(0);
    /* 초 (아래): 궁은 궁성 한가운데(8,4), 사는 궁성 뒷줄 양 모서리(9,3·9,5) */
    var choBack = ['R', a[0], a[1], 'A', 0, 'A', a[2], a[3], 'R'];
    for (var c = 0; c < 9; c++) b[idx(9, c)] = choBack[c];
    b[idx(8, 4)] = 'K';
    b[idx(7, 1)] = 'C'; b[idx(7, 7)] = 'C';
    b[idx(6, 0)] = 'P'; b[idx(6, 2)] = 'P'; b[idx(6, 4)] = 'P'; b[idx(6, 6)] = 'P'; b[idx(6, 8)] = 'P';
    /* 한 (위, 행 0·2·3) — 한의 왼쪽부터 차림이므로 좌우를 뒤집어 놓는다 */
    var hanBack = ['r', a[3].toLowerCase(), a[2].toLowerCase(), 'a', 0, 'a', a[1].toLowerCase(), a[0].toLowerCase(), 'r'];
    for (c = 0; c < 9; c++) b[idx(0, c)] = hanBack[c];
    b[idx(1, 4)] = 'k';
    b[idx(2, 1)] = 'c'; b[idx(2, 7)] = 'c';
    b[idx(3, 0)] = 'p'; b[idx(3, 2)] = 'p'; b[idx(3, 4)] = 'p'; b[idx(3, 6)] = 'p'; b[idx(3, 8)] = 'p';
    return b;
  }

  function initialState(charimId) {
    return {
      board: makeBoard(charimId || 'an'),
      turn: CHO,
      passStreak: 0,
      noCapture: 0,
      moveCount: 0,
      lastMove: null,
      charim: CHARIM[charimId] ? charimId : 'an'
    };
  }

  function cloneState(s) {
    return {
      board: s.board.slice(),
      turn: s.turn,
      passStreak: s.passStreak,
      noCapture: s.noCapture,
      moveCount: s.moveCount,
      lastMove: s.lastMove ? { from: s.lastMove.from, to: s.lastMove.to, pass: !!s.lastMove.pass, piece: s.lastMove.piece, captured: s.lastMove.captured || 0 } : null,
      charim: s.charim || 'an'
    };
  }

  function findKing(board, color) {
    var k = color === CHO ? 'K' : 'k';
    for (var i = 0; i < N; i++) if (board[i] === k) return i;
    return -1;
  }

  /* ---------------- 유사 합법수 생성 ---------------- */
  function genPseudo(state, color) {
    var b = state.board, list = [], i, r, c, p, t, m;
    var enemy = other(color);
    function add(from, to, piece, captured) {
      list.push({ from: from, to: to, piece: piece, captured: captured || 0, pass: false });
    }
    function tryStep(from, nr, nc, piece) {
      if (!inBoard(nr, nc)) return;
      var tt = idx(nr, nc), q = b[tt];
      if (!q) add(from, tt, piece, 0);
      else if (colorOf(q) !== color) add(from, tt, piece, q);
    }
    /* 직선(차/포) — 궁성 대각선 포함 */
    function slide(from, r0, c0, piece, isCannon) {
      var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      var lines = [], d, k;
      for (d = 0; d < 4; d++) lines.push(dirs[d]);
      /* 궁성 대각선: 한 칸씩(모서리→중심→반대 모서리) 이동 방향으로 */
      var dls = palaceDiagLine(r0, c0);
      for (k = 0; k < dls.length; k++) {
        var ln = dls[k], pos = -1;
        for (var z = 0; z < 3; z++) if (ln[z][0] === r0 && ln[z][1] === c0) pos = z;
        if (pos < 0) continue;
        /* 중심이면 양쪽 모서리 방향 둘 다, 모서리면 중심 방향 하나 */
        var steps = [];
        if (pos > 0) steps.push([ln[pos - 1][0] - r0, ln[pos - 1][1] - c0]);
        if (pos < 2) steps.push([ln[pos + 1][0] - r0, ln[pos + 1][1] - c0]);
        for (var si = 0; si < steps.length; si++) {
          var sr = steps[si][0], sc = steps[si][1];
          lines.push([sr > 0 ? 1 : (sr < 0 ? -1 : 0), sc > 0 ? 1 : (sc < 0 ? -1 : 0), 'diag', ln]);
        }
      }
      for (d = 0; d < lines.length; d++) {
        var dir = lines[d];
        var dr = dir[0], dc = dir[1];
        if (dir[2] === 'diag') {
          var line = dir[3], idxPos = -1;
          for (var q = 0; q < 3; q++) if (line[q][0] === r0 && line[q][1] === c0) idxPos = q;
          var nr = r0 + dr, nc = c0 + dc, jumped = 0;
          while (inBoard(nr, nc)) {
            /* 궁성 대각선은 그 3칸 줄 안에서만 */
            var found = false;
            for (q = 0; q < 3; q++) if (line[q][0] === nr && line[q][1] === nc) found = true;
            if (!found) break;
            var tt = idx(nr, nc), qq = b[tt];
            if (!isCannon) {
              if (!qq) add(from, tt, piece, 0);
              else { if (colorOf(qq) !== color) add(from, tt, piece, qq); break; }
            } else {
              if (!qq) { if (jumped === 1) add(from, tt, piece, 0); }
              else if (jumped === 0) { if (qq.toLowerCase() === 'c') break; jumped = 1; }
              else { if (colorOf(qq) !== color && qq.toLowerCase() !== 'c') add(from, tt, piece, qq); break; }
            }
            nr += dr; nc += dc;
          }
          continue;
        }
        /* 직선 */
        var rr = r0 + dr, cc = c0 + dc, screen = 0;
        while (inBoard(rr, cc)) {
          var target = idx(rr, cc), o = b[target];
          if (!isCannon) {
            if (!o) add(from, target, piece, 0);
            else { if (colorOf(o) !== color) add(from, target, piece, o); break; }
          } else {
            if (!o) { if (screen === 1) add(from, target, piece, 0); }
            else if (screen === 0) { if (o.toLowerCase() === 'c') break; screen = 1; }
            else { if (colorOf(o) !== color && o.toLowerCase() !== 'c') add(from, target, piece, o); break; }
          }
          rr += dr; cc += dc;
        }
      }
    }

    for (i = 0; i < N; i++) {
      p = b[i];
      if (!p || colorOf(p) !== color) continue;
      r = rowOf(i); c = colOf(i);
      t = p.toLowerCase();
      if (t === 'k' || t === 'a') {
        var pn = palaceNeighbors(color, r, c);
        for (var pi = 0; pi < pn.length; pi++) tryStep(i, pn[pi][0], pn[pi][1], p);
      } else if (t === 'r') {
        slide(i, r, c, p, false);
      } else if (t === 'c') {
        slide(i, r, c, p, true);
      } else if (t === 'h') {
        var hoff = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
        for (var hi = 0; hi < 8; hi++) {
          var hr = r + hoff[hi][0], hc = c + hoff[hi][1];
          if (!inBoard(hr, hc)) continue;
          var legR, legC;
          if (Math.abs(hoff[hi][0]) === 2) { legR = r + (hoff[hi][0] > 0 ? 1 : -1); legC = c; }
          else { legR = r; legC = c + (hoff[hi][1] > 0 ? 1 : -1); }
          if (b[idx(legR, legC)]) continue; /* 멱 막힘 */
          tryStep(i, hr, hc, p);
        }
      } else if (t === 'e') {
        var eoff = [[-3, -2], [-3, 2], [-2, -3], [-2, 3], [2, -3], [2, 3], [3, -2], [3, 2]];
        for (var ei = 0; ei < 8; ei++) {
          var er = r + eoff[ei][0], ec = c + eoff[ei][1];
          if (!inBoard(er, ec)) continue;
          var s1r, s1c, s2r, s2c;
          if (Math.abs(eoff[ei][0]) === 3) {
            var vr = eoff[ei][0] > 0 ? 1 : -1;
            s1r = r + vr; s1c = c;
            s2r = r + vr * 2; s2c = c + (eoff[ei][1] > 0 ? 1 : -1);
          } else {
            var vc = eoff[ei][1] > 0 ? 1 : -1;
            s1r = r; s1c = c + vc;
            s2r = r + (eoff[ei][0] > 0 ? 1 : -1); s2c = c + vc * 2;
          }
          if (b[idx(s1r, s1c)] || b[idx(s2r, s2c)]) continue; /* 멱 2곳 막힘 */
          tryStep(i, er, ec, p);
        }
      } else if (t === 'p') {
        var fw = color === CHO ? -1 : 1;
        tryStep(i, r + fw, c, p);
        tryStep(i, r, c - 1, p);
        tryStep(i, r, c + 1, p);
        if (inPalace(enemy, r, c)) {
          var pn2 = palaceNeighbors(enemy, r, c);
          for (var qi = 0; qi < pn2.length; qi++) {
            var pr = pn2[qi][0], pc = pn2[qi][1];
            /* 대각선 이웃만 (직선 이웃은 위에서 이미 넣었음) */
            if (pr !== r && pc !== c && pr - r === fw) tryStep(i, pr, pc, p);
          }
        }
      }
    }
    return list;
  }

  /* ---------------- 공격 판정 (킹이 공격받는지 등) ---------------- */
  function isSquareAttacked(state, sq, by) {
    var b = state.board;
    var r = rowOf(sq), c = colOf(sq);
    var i, nr, nc, p, rr, cc, screen, o;

    /* 1) 차 — 직선 */
    var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (i = 0; i < 4; i++) {
      rr = r + dirs[i][0]; cc = c + dirs[i][1];
      while (inBoard(rr, cc)) {
        o = b[idx(rr, cc)];
        if (o) { if (colorOf(o) === by && o.toLowerCase() === 'r') return true; break; }
        rr += dirs[i][0]; cc += dirs[i][1];
      }
    }
    /* 2) 차 · 포 — 궁성 대각선 */
    var dls = palaceDiagLine(r, c);
    for (var dl = 0; dl < dls.length; dl++) {
      var ln = dls[dl], pos = 0;
      for (i = 0; i < 3; i++) if (ln[i][0] === r && ln[i][1] === c) pos = i;
      for (var sdir = -1; sdir <= 1; sdir += 2) {
        var jumped = 0;
        for (var k = pos + sdir; k >= 0 && k < 3; k += sdir) {
          o = b[idx(ln[k][0], ln[k][1])];
          if (!o) continue;
          if (jumped === 0) {
            if (colorOf(o) === by && o.toLowerCase() === 'r') return true;
            if (o.toLowerCase() === 'c') break; /* 포는 포를 넘지 못함 */
            jumped = 1;
          } else {
            if (colorOf(o) === by && o.toLowerCase() === 'c') return true;
            break;
          }
        }
      }
    }
    /* 3) 포 — 직선 (기물 하나를 넘어야) */
    for (i = 0; i < 4; i++) {
      rr = r + dirs[i][0]; cc = c + dirs[i][1]; screen = 0;
      while (inBoard(rr, cc)) {
        o = b[idx(rr, cc)];
        if (o) {
          if (screen === 0) { if (o.toLowerCase() === 'c') break; screen = 1; }
          else { if (colorOf(o) === by && o.toLowerCase() === 'c') return true; break; }
        }
        rr += dirs[i][0]; cc += dirs[i][1];
      }
    }
    /* 4) 마 — 나이트 자리에서 나를 향해 오는 마 */
    var hoff = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
    for (i = 0; i < 8; i++) {
      var hr = r + hoff[i][0], hc = c + hoff[i][1];
      if (!inBoard(hr, hc)) continue;
      o = b[idx(hr, hc)];
      if (!o || colorOf(o) !== by || o.toLowerCase() !== 'h') continue;
      /* 마(hr,hc) → (r,c) 로 올 때의 멱 */
      var tr = r - hr, tc = c - hc, legR, legC;
      if (Math.abs(tr) === 2) { legR = hr + (tr > 0 ? 1 : -1); legC = hc; }
      else { legR = hr; legC = hc + (tc > 0 ? 1 : -1); }
      if (!b[idx(legR, legC)]) return true;
    }
    /* 5) 상 */
    var eoff = [[-3, -2], [-3, 2], [-2, -3], [-2, 3], [2, -3], [2, 3], [3, -2], [3, 2]];
    for (i = 0; i < 8; i++) {
      var er = r + eoff[i][0], ec = c + eoff[i][1];
      if (!inBoard(er, ec)) continue;
      o = b[idx(er, ec)];
      if (!o || colorOf(o) !== by || o.toLowerCase() !== 'e') continue;
      var etr = r - er, etc = c - ec, b1r, b1c, b2r, b2c;
      if (Math.abs(etr) === 3) {
        var evr = etr > 0 ? 1 : -1;
        b1r = er + evr; b1c = ec;
        b2r = er + evr * 2; b2c = ec + (etc > 0 ? 1 : -1);
      } else {
        var evc = etc > 0 ? 1 : -1;
        b1r = er; b1c = ec + evc;
        b2r = er + (etr > 0 ? 1 : -1); b2c = ec + evc * 2;
      }
      if (!b[idx(b1r, b1c)] && !b[idx(b2r, b2c)]) return true;
    }
    /* 6) 졸/병 (앞·옆 + 상대 궁성 대각선 앞) */
    var fw = by === CHO ? 1 : -1; /* 나를 공격하는 졸은 나의 row + fw 위치에서 전진해 온다 */
    var pcands = [[r + fw, c], [r, c - 1], [r, c + 1]];
    var defPalace = by === CHO ? HAN : CHO;
    if (inPalace(defPalace, r, c)) {
      pcands.push([r + fw, c - 1]);
      pcands.push([r + fw, c + 1]);
    }
    for (i = 0; i < pcands.length; i++) {
      nr = pcands[i][0]; nc = pcands[i][1];
      if (!inBoard(nr, nc)) continue;
      o = b[idx(nr, nc)];
      if (o && colorOf(o) === by && o.toLowerCase() === 'p') {
        /* 대각선 공격은 공격하는 졸이 상대 궁성(즉 나의 궁성) 안에 있을 때만 */
        if (nc !== c) return true;
        return true;
      }
    }
    /* 7) 궁 · 사 — 궁성 안 이웃 */
    var kn = palaceNeighbors(colorForPalaceAt(r, c), r, c);
    for (i = 0; i < kn.length; i++) {
      o = b[idx(kn[i][0], kn[i][1])];
      if (o && colorOf(o) === by && (o.toLowerCase() === 'k' || o.toLowerCase() === 'a')) return true;
    }
    return false;
  }

  function colorForPalaceAt(r, c) {
    if (c >= 3 && c <= 5 && r >= 7 && r <= 9) return CHO;
    if (c >= 3 && c <= 5 && r >= 0 && r <= 2) return HAN;
    return CHO;
  }

  function isInCheck(state, color) {
    var k = findKing(state.board, color);
    if (k < 0) return false;
    return isSquareAttacked(state, k, other(color));
  }

  function makeMoveInPlace(s, m) {
    var b = s.board;
    var u = {
      turn: s.turn, passStreak: s.passStreak, noCapture: s.noCapture, moveCount: s.moveCount,
      lastMove: s.lastMove, piece: b[m.from], captured: b[m.to], capturedSq: m.to
    };
    b[m.to] = b[m.from];
    b[m.from] = 0;
    s.noCapture = u.captured ? 0 : s.noCapture + 1;
    s.passStreak = 0;
    s.moveCount = s.moveCount + 1;
    s.lastMove = { from: m.from, to: m.to, pass: false, piece: u.piece, captured: u.captured || 0 };
    s.turn = other(s.turn);
    return u;
  }

  function unmakeMoveInPlace(s, m, u) {
    var b = s.board;
    b[m.from] = u.piece;
    b[m.to] = u.captured || 0;
    s.turn = u.turn; s.passStreak = u.passStreak; s.noCapture = u.noCapture; s.moveCount = u.moveCount;
    s.lastMove = u.lastMove;
  }

  function legalMoves(state, color) {
    var moving = color || state.turn;
    var opp = other(moving);
    var pseudo = genPseudo(state, moving);
    var out = [];
    for (var i = 0; i < pseudo.length; i++) {
      var m = pseudo[i];
      var u = makeMoveInPlace(state, m);
      var k = findKing(state.board, moving);
      var ok = k >= 0 && !isSquareAttacked(state, k, opp);
      unmakeMoveInPlace(state, m, u);
      if (ok) out.push(m);
    }
    return out;
  }

  function applyMove(state, move) {
    var s = cloneState(state);
    var m = move;
    if (!m.piece) m = Object.assign({}, move, { piece: s.board[move.from], captured: s.board[move.to] || 0 });
    makeMoveInPlace(s, m);
    return s;
  }

  /* 한수 쉼(패스): 장군을 받지 않았을 때만 가능 */
  function canPass(state, color) {
    var c = color || state.turn;
    return !isInCheck(state, c);
  }
  function applyPass(state) {
    var s = cloneState(state);
    s.passStreak = s.passStreak + 1;
    s.noCapture = s.noCapture + 1;
    s.moveCount = s.moveCount + 1;
    s.lastMove = { from: -1, to: -1, pass: true, piece: 0, captured: 0 };
    s.turn = other(s.turn);
    return s;
  }

  function score(state) {
    var cho = 0, han = 0, b = state.board;
    for (var i = 0; i < N; i++) {
      var p = b[i];
      if (!p) continue;
      var v = VALUE[p.toLowerCase()] || 0;
      if (colorOf(p) === CHO) cho += v; else han += v;
    }
    han += 1.5; /* 후수(한) 덤 1.5점 */
    return { cho: cho, han: han };
  }

  function getGameStatus(state) {
    var check = isInCheck(state, state.turn);
    var moves = legalMoves(state);
    if (moves.length === 0 && check) {
      return { over: true, result: other(state.turn), reason: 'checkmate', check: true, score: score(state), moves: 0 };
    }
    if (state.passStreak >= 2) {
      var sc = score(state);
      var res = sc.cho > sc.han ? CHO : (sc.han > sc.cho ? HAN : 'draw');
      return { over: true, result: res, reason: 'score', check: check, score: sc, moves: moves.length };
    }
    if (state.noCapture >= 100) {
      var sc2 = score(state);
      var res2 = sc2.cho > sc2.han ? CHO : (sc2.han > sc2.cho ? HAN : 'draw');
      return { over: true, result: res2, reason: 'score', check: check, score: sc2, moves: moves.length };
    }
    return { over: false, result: null, reason: null, check: check, score: score(state), moves: moves.length };
  }

  /* ---------------- AI ---------------- */
  var MATE = 1000000;

  function evaluate(s) {
    /* 현재 둘 차례 쪽 관점 점수 (센티폰 단위) */
    var b = s.board, sc = 0, i, p, t, v;
    for (i = 0; i < N; i++) {
      p = b[i];
      if (!p) continue;
      t = p.toLowerCase();
      var col = colorOf(p);
      var r = rowOf(i), c = colOf(i);
      v = VALUE[t] * 100;
      /* 위치 보너스 */
      if (t === 'p') {
        var adv = col === CHO ? (6 - r) : (r - 3);
        v += adv * 8; /* 전진할수록 조금 더 */
        if (inPalace(other(col), r, c)) v += 25;
      } else if (t === 'r' || t === 'c') {
        v += (4 - Math.abs(c - 4)) * 3; /* 중앙 줄 선호 */
      } else if (t === 'h' || t === 'e') {
        v += ((4 - Math.abs(c - 4)) + (4 - Math.min(4, Math.abs(r - 4.5) | 0))) * 2;
      } else if (t === 'k') {
        v += 0;
      }
      sc += col === CHO ? v : -v;
    }
    return s.turn === CHO ? sc : -sc;
  }

  function orderMoves(s, moves) {
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      var sc = 0;
      if (m.captured) sc += 10000 + VALUE[m.captured.toLowerCase()] * 100 - VALUE[m.piece.toLowerCase()] * 10;
      m._ord = sc;
    }
    moves.sort(function (a, b) { return b._ord - a._ord; });
  }

  function negamax(s, depth, alpha, beta, ply, ctx) {
    ctx.nodes++;
    if ((ctx.nodes & 255) === 0 && Date.now() > ctx.deadline) ctx.abort = true;
    if (ctx.abort) return 0;
    var moves = legalMoves(s);
    if (moves.length === 0) return isInCheck(s, s.turn) ? (-MATE + ply) : 0;
    if (depth <= 0) return evaluate(s);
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
    var lvl = level === 'hard' ? 4 : (level === 'normal' ? 2 : 1);
    if (lvl === 1) {
      /* 쉬움: 가벼운 기물 평가 + 큰 무작위성 */
      var best1 = null, bestSc = -Infinity;
      for (var i = 0; i < moves.length; i++) {
        var m = moves[i];
        var sc = Math.random() * 160;
        if (m.captured) sc += VALUE[m.captured.toLowerCase()] * 18;
        var rr = rowOf(m.to), cc = colOf(m.to);
        if (inPalace(other(state.turn), rr, cc)) sc += 25;
        if (sc > bestSc) { bestSc = sc; best1 = m; }
      }
      return best1;
    }
    var ctx = {
      nodes: 0,
      deadline: Date.now() + ((opts && opts.timeMs) || (lvl === 4 ? 800 : 450)),
      abort: false
    };
    var s = cloneState(state);
    orderMoves(s, moves);
    var bestMove = moves[0];
    for (var d = 1; d <= lvl; d++) {
      var alpha = -Infinity, iterBest = null, iterScore = -Infinity, scored = [];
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
        var near = scored.filter(function (x) {
          if (iterScore >= MATE - 1000) return x.v === iterScore;
          return x.v >= iterScore - 10;
        });
        bestMove = near[Math.floor(Math.random() * near.length)].m;
        if (opts && opts.debug) opts.debug.push({ d: d, score: iterScore, abort: ctx.abort, nodes: ctx.nodes });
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

  /* 테스트/기보용 도우미 */
  function posName(i) { return String.fromCharCode(97 + colOf(i)) + (10 - rowOf(i)); }
  function parsePos(name) {
    if (!name || name.length < 2) return -1;
    var c = name.charCodeAt(0) - 97;
    var r = 10 - parseInt(name.slice(1), 10);
    if (c < 0 || c > 8 || r < 0 || r > 9) return -1;
    return idx(r, c);
  }
  function stateFromString(rowsStr, turn) {
    /* rowsStr: 10줄을 '/' 로 이은 것, '.'=빈칸 */
    var s = initialState('an');
    var rows = rowsStr.split('/');
    for (var r = 0; r < 10; r++) {
      for (var c = 0; c < 9; c++) {
        var ch = rows[r] ? rows[r][c] : '.';
        s.board[idx(r, c)] = (ch && ch !== '.') ? ch : 0;
      }
    }
    if (turn) s.turn = turn;
    return s;
  }

  var api = {
    COLS: COLS, ROWS: ROWS, N: N, CHO: CHO, HAN: HAN,
    CHARIM: CHARIM, CHARIM_LIST: CHARIM_LIST,
    PIECE_NAME_KO: PIECE_NAME_KO, PIECE_HANJA: PIECE_HANJA, VALUE: VALUE,
    initialState: initialState, cloneState: cloneState, makeBoard: makeBoard,
    idx: idx, rowOf: rowOf, colOf: colOf, inBoard: inBoard, colorOf: colorOf, other: other,
    inPalace: inPalace, palaceNeighbors: palaceNeighbors, palaceDiagLine: palaceDiagLine,
    findKing: findKing, genPseudo: genPseudo, legalMoves: legalMoves,
    isAttacked: isSquareAttacked, isInCheck: isInCheck,
    makeMoveInPlace: makeMoveInPlace, unmakeMoveInPlace: unmakeMoveInPlace,
    applyMove: applyMove, canPass: canPass, applyPass: applyPass,
    score: score, getGameStatus: getGameStatus, evaluate: evaluate, chooseMove: chooseMove,
    posName: posName, parsePos: parsePos, stateFromString: stateFromString
  };

  global.JanggiEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
