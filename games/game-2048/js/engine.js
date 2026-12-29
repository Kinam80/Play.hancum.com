/* =====================================================================
   2048 규칙 엔진 (/games/game-2048/js/engine.js) — window.Engine2048
   순수 함수(보드 이동·병합·생성) + 게임 상태 헬퍼(이동/되돌리기/저장)
   핵심 불변식:
     - 한 번의 이동에서 합쳐진 타일은 같은 이동에서 다시 합쳐지지 않는다
       ([2,2,2,2] → [4,4,0,0], [2,2,4,0] → [4,4,0,0], [8,0,0,0] 금지)
     - 유효 이동(moved)일 때만 빈 칸에 2(90%) 또는 4(10%) 생성
     - 목표 타일 달성 시 won = true (sticky — 이후에도 계속 플레이 가능)
     - 패배: 빈 칸 0 && 상하좌우 인접 동일 타일 0
   ===================================================================== */
(function (global) {
  'use strict';

  var E = {};

  E.DIRS = ['left', 'right', 'up', 'down'];

  E.MODES = {
    classic: { n: 4, target: 2048, undo: 3, label: '클래식 4×4', emoji: '🎮' },
    daily:   { n: 4, target: 2048, undo: 0, label: '오늘의 도전', emoji: '📅' },
    speed:   { n: 3, target: 512,  undo: 0, label: '3×3 스피드', emoji: '⚡' },
    big:     { n: 5, target: 4096, undo: 3, label: '5×5 빅보드', emoji: '🧱' }
  };

  /* ------------------------------------------------------------ KST 날짜 */
  E.kstDateStr = function (d) {
    d = d || new Date();
    var t = new Date(d.getTime() + 9 * 3600 * 1000);
    var y = t.getUTCFullYear();
    var m = ('0' + (t.getUTCMonth() + 1)).slice(-2);
    var dd = ('0' + t.getUTCDate()).slice(-2);
    return y + '-' + m + '-' + dd;
  };

  /* 문자열 → 32bit 시드 (xmur3 해시) */
  E.hashSeed = function (str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  };

  /* KST 날짜 기반 오늘의 도전 시드 — 같은 날 모두 같은 시작 판·같은 순서 */
  E.dailySeed = function (dateStr) {
    return E.hashSeed('ph-2048-daily:' + (dateStr || E.kstDateStr()));
  };

  /* 상태 저장형 mulberry32 — 게임 객체의 rngState 를 진행시킨다 */
  E.nextRand = function (g) {
    g.rngState = (g.rngState + 0x6D2B79F5) >>> 0;
    var t = g.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /* ------------------------------------------------------------ 한 줄 슬라이드
     line = [a,b,c,d...] (0=빈칸). 왼쪽으로 밀며 인접한 같은 값이 딱 한 번씩 합쳐진다.
     반환: { line, gained, moved, transitions:[{from,to,merged}], merges:[{to,value}] } */
  E.slideLineDetailed = function (line) {
    var n = line.length;
    var res = new Array(n);
    for (var z = 0; z < n; z++) res[z] = 0;
    var items = [];
    for (var i = 0; i < n; i++) if (line[i]) items.push({ val: line[i], from: i });
    var trans = [], merges = [], gained = 0, outPos = 0;
    i = 0;
    while (i < items.length) {
      if (i + 1 < items.length && items[i].val === items[i + 1].val) {
        var v = items[i].val * 2;
        res[outPos] = v;
        trans.push({ from: items[i].from, to: outPos, merged: true });
        trans.push({ from: items[i + 1].from, to: outPos, merged: true });
        merges.push({ to: outPos, value: v });
        gained += v;
        outPos += 1;
        i += 2;
      } else {
        res[outPos] = items[i].val;
        trans.push({ from: items[i].from, to: outPos, merged: false });
        outPos += 1;
        i += 1;
      }
    }
    var moved = false;
    for (i = 0; i < n; i++) if (res[i] !== line[i]) { moved = true; break; }
    return { line: res, gained: gained, moved: moved, transitions: trans, merges: merges };
  };

  E.slideLine = function (line) { return E.slideLineDetailed(line); };

  /* ------------------------------------------------------------ 보드 이동
     board: 길이 n*n 배열, dir: left|right|up|down
     반환: { board, gained, moved, transitions:[{from,to,merged}], merges:[{to,value}] } */
  E.moveBoard = function (board, n, dir) {
    var nb = new Array(n * n);
    for (var z = 0; z < n * n; z++) nb[z] = 0;
    var gained = 0, moved = false, transitions = [], merges = [];
    for (var l = 0; l < n; l++) {
      var idxs = [];
      for (var k = 0; k < n; k++) {
        if (dir === 'left') idxs.push(l * n + k);
        else if (dir === 'right') idxs.push(l * n + (n - 1 - k));
        else if (dir === 'up') idxs.push(k * n + l);
        else idxs.push((n - 1 - k) * n + l);
      }
      var line = [];
      for (var q = 0; q < n; q++) line.push(board[idxs[q]]);
      var r = E.slideLineDetailed(line);
      for (var p = 0; p < n; p++) nb[idxs[p]] = r.line[p];
      gained += r.gained;
      if (r.moved) moved = true;
      for (var a = 0; a < r.transitions.length; a++) {
        var t = r.transitions[a];
        transitions.push({ from: idxs[t.from], to: idxs[t.to], merged: t.merged });
      }
      for (var b = 0; b < r.merges.length; b++) {
        merges.push({ to: idxs[r.merges[b].to], value: r.merges[b].value });
      }
    }
    return { board: nb, gained: gained, moved: moved, transitions: transitions, merges: merges };
  };

  /* ------------------------------------------------------------ 판정 */
  E.canMove = function (board, n) {
    for (var i = 0; i < n * n; i++) {
      if (!board[i]) return true;
      var r = Math.floor(i / n), c = i % n;
      if (c + 1 < n && board[i] === board[i + 1]) return true;
      if (r + 1 < n && board[i] === board[i + n]) return true;
    }
    return false;
  };

  E.maxTile = function (board) {
    var m = 0;
    for (var i = 0; i < board.length; i++) if (board[i] > m) m = board[i];
    return m;
  };

  E.hasWon = function (board, target) { return E.maxTile(board) >= (target || 2048); };

  /* ------------------------------------------------------------ 타일 생성
     빈 칸 중 하나를 rng 로 고르고 2(90%) / 4(10%) 를 놓는다. g.rngState 진행. */
  E.spawn = function (board, n, g) {
    var empties = [];
    for (var i = 0; i < n * n; i++) if (!board[i]) empties.push(i);
    if (!empties.length) return null;
    var pick = Math.floor(E.nextRand(g) * empties.length);
    if (pick >= empties.length) pick = empties.length - 1;
    if (pick < 0) pick = 0;
    var idx = empties[pick];
    var v = E.nextRand(g) < 0.9 ? 2 : 4;
    var nb = board.slice();
    nb[idx] = v;
    return { board: nb, index: idx, value: v };
  };

  /* ------------------------------------------------------------ 게임 상태 */
  E.createGame = function (opts) {
    opts = opts || {};
    var mode = opts.mode || 'classic';
    var cfg = E.MODES[mode] || E.MODES.classic;
    var g = {
      mode: mode,
      n: cfg.n,
      target: cfg.target,
      label: cfg.label,
      board: new Array(cfg.n * cfg.n).fill(0),
      score: 0,
      moves: 0,
      won: false,
      over: false,
      undoLeft: opts.undoLeft != null ? opts.undoLeft : cfg.undo,
      undoStack: [],
      seed: opts.seed != null ? (opts.seed >>> 0) : ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0),
      rngState: 0,
      startBoard: null,
      date: opts.date || null
    };
    g.rngState = g.seed;
    var s1 = E.spawn(g.board, g.n, g);
    if (s1) g.board = s1.board;
    var s2 = E.spawn(g.board, g.n, g);
    if (s2) g.board = s2.board;
    g.startBoard = g.board.slice();
    return g;
  };

  /* 한 방향 이동. 반환: { moved, gained, merges, transitions, spawned, wonNewly, over } */
  E.applyMove = function (g, dir) {
    if (!g || g.over) {
      return { moved: false, gained: 0, merges: [], transitions: [], spawned: null, wonNewly: false, over: !!(g && g.over) };
    }
    var r = E.moveBoard(g.board, g.n, dir);
    if (!r.moved) {
      // 이동은 없지만 판이 꽉 차고 합칠 쌍도 없으면 패배로 판정한다
      if (!g.over && !E.canMove(g.board, g.n)) g.over = true;
      return { moved: false, gained: 0, merges: [], transitions: [], spawned: null, wonNewly: false, over: g.over };
    }
    var snap = { board: g.board.slice(), score: g.score, moves: g.moves, won: g.won, over: g.over, rngState: g.rngState };
    g.board = r.board;
    g.score += r.gained;
    g.moves += 1;
    var sp = E.spawn(g.board, g.n, g);
    if (sp) g.board = sp.board;
    var wonNewly = false;
    if (!g.won && E.hasWon(g.board, g.target)) { g.won = true; wonNewly = true; }
    if (!E.canMove(g.board, g.n)) g.over = true;
    if (g.undoLeft > 0) {
      g.undoStack.push(snap);
      while (g.undoStack.length > g.undoLeft) g.undoStack.shift();
    }
    return {
      moved: true,
      gained: r.gained,
      merges: r.merges,
      transitions: r.transitions,
      spawned: sp ? { index: sp.index, value: sp.value } : null,
      wonNewly: wonNewly,
      over: g.over
    };
  };

  /* 되돌리기 — 마지막 이동 직전의 판·점수·수·승리/종료·rng 상태로 복원 */
  E.undo = function (g) {
    if (!g || !g.undoStack || !g.undoStack.length || g.undoLeft <= 0) return false;
    var s = g.undoStack.pop();
    g.board = s.board.slice();
    g.score = s.score;
    g.moves = s.moves;
    g.won = s.won;
    g.over = s.over;
    g.rngState = s.rngState;
    g.undoLeft -= 1;
    return true;
  };

  /* ------------------------------------------------------------ 저장 / 복원 */
  E.serialize = function (g) {
    return JSON.stringify({
      v: 1,
      mode: g.mode,
      board: g.board,
      score: g.score,
      moves: g.moves,
      won: g.won,
      over: g.over,
      undoLeft: g.undoLeft,
      undoStack: g.undoStack,
      seed: g.seed,
      rngState: g.rngState,
      startBoard: g.startBoard || null,
      date: g.date || null
    });
  };

  E.deserialize = function (str) {
    try {
      var o = typeof str === 'string' ? JSON.parse(str) : str;
      if (!o || o.v !== 1 || !E.MODES[o.mode]) return null;
      var cfg = E.MODES[o.mode];
      if (!Array.isArray(o.board) || o.board.length !== cfg.n * cfg.n) return null;
      for (var i = 0; i < o.board.length; i++) {
        var v = o.board[i];
        if (typeof v !== 'number' || v < 0 || (v !== 0 && (v < 2 || v % 2 !== 0))) return null;
      }
      var g = {
        mode: o.mode,
        n: cfg.n,
        target: cfg.target,
        label: cfg.label,
        board: o.board.slice(),
        score: o.score | 0,
        moves: o.moves | 0,
        won: !!o.won,
        over: !!o.over,
        undoLeft: Math.max(0, Math.min(cfg.undo, o.undoLeft | 0)),
        undoStack: Array.isArray(o.undoStack) ? o.undoStack : [],
        seed: o.seed >>> 0,
        rngState: o.rngState >>> 0,
        startBoard: Array.isArray(o.startBoard) ? o.startBoard.slice() : null,
        date: o.date || null
      };
      return g;
    } catch (e) {
      return null;
    }
  };

  /* ------------------------------------------------------------ 공유 텍스트 */
  E.EMOJI = { 0: '⬛', 2: '⬜', 4: '🟨', 8: '🟧', 16: '🟧', 32: '🟥', 64: '🟥', 128: '🟩', 256: '🟩', 512: '🟦', 1024: '🟦', 2048: '🟪' };

  E.emojiFor = function (v) {
    if (!v) return '⬛';
    if (v >= 4096) return '🟪';
    return E.EMOJI[v] || '🟪';
  };

  E.fmt = function (num) {
    var s = String(Math.round(num || 0));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  };

  E.shareText = function (g) {
    var rows = [];
    for (var r = 0; r < g.n; r++) {
      var line = '';
      for (var c = 0; c < g.n; c++) line += E.emojiFor(g.board[r * g.n + c]);
      rows.push(line);
    }
    var head = '🎮 2048 · ' + g.label + (g.date ? ' (' + g.date + ')' : '');
    var badge = g.won ? '🏆 ' + g.target + ' 달성! ' : (g.over ? '😵 게임 오버 ' : '');
    var stat = badge + '점수 ' + E.fmt(g.score) + ' · 최고 타일 ' + E.maxTile(g.board) + ' · ' + g.moves + '수';
    return head + '\n' + stat + '\n' + rows.join('\n') + '\n👉 https://play.hancum.com/games/game-2048/';
  };

  global.Engine2048 = E;
})(typeof window !== 'undefined' ? window : this);
