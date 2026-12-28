/* =====================================================================
   지뢰찾기 (/games/minesweeper/) — 순수 규칙 엔진 (window.MinesweeperEngine)
   - 4모드: 초급 9×9·10 / 중급 16×12·30 / 고급 22×14·55 / 오늘의 판 10×10·14
   - 첫 클릭 3×3 안전 지대 보장
   - 추측 없는 판(No-Guess): 단일 숫자 규칙 + 부분집합(포함 관계) 규칙 +
     전체 지뢰 수 규칙 논리 솔버로 풀리는 배치를 우선 생성(실패 시 첫 클릭 안전판 + 솔직한 표시)
   - 열기(연쇄 플러드) · 깃발/물음표 · 코드(Chording) · 승리 판정 · 안전 힌트
   외부 의존 0 · DOM 0 (단위 테스트에서 그대로 실행)
   ===================================================================== */
(function (global) {
  'use strict';

  const CONFIGS = {
    beginner: { key: 'beginner', label: '초급', rows: 9, cols: 9, mines: 10, hints: 2, attempts: 600 },
    intermediate: { key: 'intermediate', label: '중급', rows: 16, cols: 12, mines: 30, hints: 1, attempts: 450 },
    expert: { key: 'expert', label: '고급', rows: 22, cols: 14, mines: 55, hints: 1, attempts: 220 },
    daily: { key: 'daily', label: '오늘의 판', rows: 10, cols: 10, mines: 14, hints: 1, attempts: 500 },
  };
  const MODE_ORDER = ['daily', 'beginner', 'intermediate', 'expert'];

  // ---------------- 시드 · 날짜 ----------------
  function mulberry32(a) {
    let t = a >>> 0;
    return function () {
      t = (t + 0x6D2B79F5) >>> 0;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }
  function kstDateStr(now) {
    const d = new Date((now === undefined ? Date.now() : now) + 9 * 3600 * 1000);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }
  function dailySeed(dateStr) {
    return (hashStr('minesweeper-daily:' + dateStr) ^ 0x27d4eb2f) >>> 0;
  }
  function randomSeed() {
    return (Math.random() * 4294967296) >>> 0;
  }

  // ---------------- 이웃 칸 (설정별 캐시) ----------------
  const NB_CACHE = {};
  function neighbors(idx, rows, cols) {
    const key = rows + 'x' + cols;
    let tbl = NB_CACHE[key];
    if (!tbl) {
      tbl = new Array(rows * cols);
      for (let i = 0; i < rows * cols; i++) {
        const r = (i / cols) | 0, c = i % cols;
        const list = [];
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const rr = r + dr, cc = c + dc;
          if (rr >= 0 && rr < rows && cc >= 0 && cc < cols) list.push(rr * cols + cc);
        }
        tbl[i] = list;
      }
      NB_CACHE[key] = tbl;
    }
    return tbl[idx];
  }

  function resolveCfg(cfg) {
    if (typeof cfg === 'string') return CONFIGS[cfg];
    return cfg;
  }

  // ---------------- 상태 만들기 ----------------
  function createState(cfg) {
    const c = resolveCfg(cfg);
    const total = c.rows * c.cols;
    return {
      key: c.key, rows: c.rows, cols: c.cols, mines: c.mines, hints: c.hints,
      mine: new Uint8Array(total), adj: new Uint8Array(total),
      revealed: new Uint8Array(total), flags: new Uint8Array(total),
      started: false, over: false, won: false, firstIdx: -1,
      revealedCount: 0, noGuess: false, attempts: 0, seed: 0,
    };
  }

  // ------------- 지뢰 배치 (안전 지대 제외) -------------
  function placeMines(rows, cols, mines, safeSet, rand) {
    const total = rows * cols;
    const cand = [];
    for (let i = 0; i < total; i++) if (!safeSet.has(i)) cand.push(i);
    const n = Math.min(mines, cand.length);
    for (let k = 0; k < n; k++) {
      const j = k + ((rand() * (cand.length - k)) | 0);
      const t = cand[k]; cand[k] = cand[j]; cand[j] = t;
    }
    const m = new Uint8Array(total);
    for (let k = 0; k < n; k++) m[cand[k]] = 1;
    const adj = new Uint8Array(total);
    for (let i = 0; i < total; i++) {
      if (!m[i]) continue;
      const nb = neighbors(i, rows, cols);
      for (let k = 0; k < nb.length; k++) adj[nb[k]]++;
    }
    return { mine: m, adj: adj };
  }

  // ---------------- 열기 (0이면 연쇄 플러드) ----------------
  // 반환: 연 칸 수 · 지뢰를 열었으면 -1
  function floodReveal(st, idx) {
    const rows = st.rows, cols = st.cols;
    if (st.revealed[idx] || st.flags[idx] === 1) return 0;
    if (st.mine[idx]) {
      st.revealed[idx] = 1; st.revealedCount++;
      return -1;
    }
    let opened = 0;
    const stack = [];
    st.revealed[idx] = 1; st.revealedCount++; opened++;
    if (st.adj[idx] === 0) stack.push(idx);
    while (stack.length) {
      const c = stack.pop();
      const nb = neighbors(c, rows, cols);
      for (let k = 0; k < nb.length; k++) {
        const n = nb[k];
        if (st.revealed[n] || st.flags[n] === 1) continue;
        st.revealed[n] = 1; st.revealedCount++; opened++;
        if (st.adj[n] === 0) stack.push(n);
      }
    }
    return opened;
  }

  function finishIfWon(st) {
    const total = st.rows * st.cols;
    if (st.revealedCount >= total - st.mines) {
      st.over = true; st.won = true;
      // 남은 지뢰에 자동으로 깃발 표시
      for (let i = 0; i < total; i++) {
        if (st.mine[i] && !st.revealed[i]) st.flags[i] = 1;
        else if (!st.mine[i] && !st.revealed[i] && st.flags[i] !== 0) st.flags[i] = 0;
      }
      return true;
    }
    return false;
  }

  // ---------------- 논리 솔버 (한 번의 추론 묶음) ----------------
  // revealed / flagged(1=지뢰 확정) 를 보고 이번 단계에서 확실한 안전 칸·지뢰 칸 집합을 돌려준다.
  function computeDeductions(rows, cols, total, totalMines, adj, revealed, flagged) {
    const cons = [];
    for (let i = 0; i < total; i++) {
      if (!revealed[i] || adj[i] === 0) continue;
      const nb = neighbors(i, rows, cols);
      let cells = null, fl = 0;
      for (let k = 0; k < nb.length; k++) {
        const n = nb[k];
        if (revealed[n]) continue;
        if (flagged[n] === 1) { fl++; continue; }
        if (!cells) cells = [];
        cells.push(n);
      }
      if (!cells) continue;
      const need = adj[i] - fl;
      if (need < 0) return { safe: null, mines: null, inconsistent: true };
      cons.push({ cells: cells, need: need });
    }
    const safe = new Set(), mines = new Set();
    const m = cons.length;
    // 1) 단일 숫자 규칙
    for (let i = 0; i < m; i++) {
      const c = cons[i];
      if (c.need === 0) { for (let k = 0; k < c.cells.length; k++) safe.add(c.cells[k]); }
      else if (c.need === c.cells.length) { for (let k = 0; k < c.cells.length; k++) mines.add(c.cells[k]); }
    }
    // 2) 부분집합(포함 관계) 규칙: A ⊆ B 이면 B\A 에는 (needB − needA) 개의 지뢰
    const mark = new Int32Array(total);
    for (let i = 0; i < m; i++) {
      const A = cons[i];
      const stamp = i + 1;
      for (let k = 0; k < A.cells.length; k++) mark[A.cells[k]] = stamp;
      for (let j = 0; j < m; j++) {
        if (i === j) continue;
        const B = cons[j];
        if (B.cells.length <= A.cells.length) continue;
        let sub = true;
        for (let k = 0; k < B.cells.length; k++) if (mark[B.cells[k]] !== stamp) { sub = false; break; }
        if (!sub) continue;
        const val = B.need - A.need;
        let diff = null, diffLen = 0;
        for (let k = 0; k < B.cells.length; k++) {
          if (mark[B.cells[k]] !== stamp) { if (!diff) diff = []; diff.push(B.cells[k]); diffLen++; }
        }
        if (val === 0) { for (let k = 0; k < diffLen; k++) safe.add(diff[k]); }
        else if (val === diffLen) { for (let k = 0; k < diffLen; k++) mines.add(diff[k]); }
      }
    }
    // 3) 전체 지뢰 수 규칙
    let flaggedCount = 0, unknownCount = 0;
    for (let i = 0; i < total; i++) {
      if (flagged[i] === 1) flaggedCount++;
      else if (!revealed[i]) unknownCount++;
    }
    const rem = totalMines - flaggedCount;
    if (rem === 0) {
      for (let i = 0; i < total; i++) if (!revealed[i] && flagged[i] !== 1) safe.add(i);
    } else if (rem === unknownCount) {
      for (let i = 0; i < total; i++) if (!revealed[i] && flagged[i] !== 1) mines.add(i);
    }
    for (const n of mines) safe.delete(n);
    return { safe: safe, mines: mines, inconsistent: false, cons: m };
  }

  // 논리만으로 끝까지 풀 수 있는지 시뮬레이션 (verify=true 면 실제 지뢰 배치와 대조)
  function logicSolve(st, verify) {
    const rows = st.rows, cols = st.cols, total = rows * cols;
    const revealed = Uint8Array.from(st.revealed);
    const flagged = new Uint8Array(total);
    for (let i = 0; i < total; i++) if (st.flags[i] === 1) flagged[i] = 1;
    let revealedCount = 0;
    for (let i = 0; i < total; i++) if (revealed[i]) revealedCount++;
    const target = total - st.mines;
    let wrong = 0, steps = 0;

    function openCell(idx) {
      if (revealed[idx] || flagged[idx] === 1) return;
      revealed[idx] = 1; revealedCount++;
      if (st.adj[idx] !== 0) return;
      const stack = [idx];
      while (stack.length) {
        const c = stack.pop();
        const nb = neighbors(c, rows, cols);
        for (let k = 0; k < nb.length; k++) {
          const n = nb[k];
          if (revealed[n] || flagged[n] === 1) continue;
          revealed[n] = 1; revealedCount++;
          if (st.adj[n] === 0) stack.push(n);
        }
      }
    }

    let flagCount0 = 0;
    for (let i = 0; i < total; i++) if (flagged[i] === 1) flagCount0++;
    let flaggedCount = flagCount0;

    while (revealedCount < target) {
      steps++;
      if (steps > 4000) return { solved: false, stuck: true, wrong: wrong, steps: steps };
      const d = computeDeductions(rows, cols, total, st.mines, st.adj, revealed, flagged);
      if (d.inconsistent) return { solved: false, stuck: true, inconsistent: true, wrong: wrong, steps: steps };
      let applied = 0;
      for (const n of d.mines) {
        if (revealed[n] || flagged[n] === 1) continue;
        if (verify && st.mine && !st.mine[n]) wrong++;
        flagged[n] = 1; flaggedCount++; applied++;
      }
      for (const n of d.safe) {
        if (revealed[n] || flagged[n] === 1) continue;
        if (verify && st.mine && st.mine[n]) wrong++;
        openCell(n); applied++;
      }
      if (!applied) return { solved: revealedCount >= target, stuck: true, wrong: wrong, steps: steps };
    }
    return { solved: true, stuck: false, wrong: wrong, steps: steps };
  }

  // ---------------- 판 생성 (추측 없는 판 우선) ----------------
  function safeZone(rows, cols, firstIdx) {
    const s = new Set([firstIdx]);
    const nb = neighbors(firstIdx, rows, cols);
    for (let k = 0; k < nb.length; k++) s.add(nb[k]);
    return s;
  }

  function generateBoard(cfg, firstIdx, seed, maxAttempts) {
    const c = resolveCfg(cfg);
    const rows = c.rows, cols = c.cols, mines = c.mines, total = rows * cols;
    const rand = mulberry32((seed >>> 0) || 1);
    let zone = safeZone(rows, cols, firstIdx);
    if (total - zone.size < mines) zone = new Set([firstIdx]);
    const tries = maxAttempts || c.attempts || 300;
    let fallback = null;
    let attempts = 0;
    for (let a = 1; a <= tries; a++) {
      attempts = a;
      const b = placeMines(rows, cols, mines, zone, rand);
      if (!fallback) fallback = { mine: b.mine, adj: b.adj };
      const st = createState(c);
      st.mine = b.mine; st.adj = b.adj; st.firstIdx = firstIdx; st.seed = seed >>> 0;
      floodReveal(st, firstIdx);
      const res = logicSolve(st, false);
      if (res.solved) {
        return { mine: b.mine, adj: b.adj, attempts: a, noGuess: true, noGuessTries: tries };
      }
    }
    return { mine: fallback.mine, adj: fallback.adj, attempts: attempts, noGuess: false, noGuessTries: tries };
  }

  // ---------------- 첫 판 시작 (첫 클릭 안전 + 판 생성) ----------------
  function startGame(cfg, firstIdx, seed, maxAttempts) {
    const c = resolveCfg(cfg);
    const st = createState(c);
    const total = c.rows * c.cols;
    if (firstIdx < 0 || firstIdx >= total) firstIdx = (c.rows >> 1) * c.cols + (c.cols >> 1);
    const g = generateBoard(c, firstIdx, seed, maxAttempts);
    st.mine = g.mine; st.adj = g.adj; st.noGuess = g.noGuess; st.attempts = g.attempts;
    st.seed = seed >>> 0; st.firstIdx = firstIdx; st.started = true;
    st.revealedCount = 0;
    floodReveal(st, firstIdx);
    finishIfWon(st);
    return st;
  }

  // ---------------- 플레이 동작 ----------------
  function reveal(st, idx) {
    if (st.over || st.revealed[idx] || st.flags[idx] === 1) return { ok: false };
    if (!st.started) return { ok: false, reason: 'not-started' };
    const r = floodReveal(st, idx);
    if (r < 0) {
      st.over = true; st.won = false;
      return { ok: true, boom: true, opened: 1, win: false };
    }
    const win = finishIfWon(st);
    return { ok: true, boom: false, opened: r, win: win };
  }

  function toggleFlag(st, idx) {
    if (st.over || st.revealed[idx]) return { ok: false, flag: st.flags[idx] };
    if (!st.started) return { ok: false, reason: 'not-started', flag: st.flags[idx] };
    const next = st.flags[idx] === 0 ? 1 : (st.flags[idx] === 1 ? 2 : 0);
    st.flags[idx] = next;
    return { ok: true, flag: next };
  }

  // 코드(Chording): 열린 숫자 칸을 탭 → 주변 깃발 수 == 숫자면 나머지 닫힌 이웃 칸 동시 오픈
  function chord(st, idx) {
    if (st.over || !st.revealed[idx] || st.adj[idx] === 0) return { ok: false, reason: 'not-number' };
    const nb = neighbors(idx, st.rows, st.cols);
    let flags = 0, hidden = [];
    for (let k = 0; k < nb.length; k++) {
      const n = nb[k];
      if (st.revealed[n]) continue;
      if (st.flags[n] === 1) flags++;
      else if (st.flags[n] !== 2) hidden.push(n);   // 물음표 칸도 코드 대상
    }
    if (flags < st.adj[idx]) return { ok: false, reason: 'short', need: st.adj[idx] - flags, flags: flags };
    if (!hidden.length) return { ok: false, reason: 'none', flags: flags };
    let boom = false, opened = 0;
    for (let k = 0; k < hidden.length; k++) {
      const n = hidden[k];
      if (st.revealed[n] || st.flags[n] === 1) continue;
      if (st.adj[n] === 0 && !st.mine[n]) {
        const r = floodReveal(st, n);
        opened += r > 0 ? r : 0;
      } else {
        const r = floodReveal(st, n);
        if (r < 0) boom = true;
        else opened += r;
      }
      if (boom) break;
    }
    if (boom) {
      st.over = true; st.won = false;
      return { ok: true, boom: true, opened: opened, win: false };
    }
    const win = finishIfWon(st);
    return { ok: true, boom: false, opened: opened, win: win };
  }

  // ---------------- 힌트: 안전한 칸 1곳 ----------------
  function findSafeHint(st) {
    if (st.over) return -1;
    const rows = st.rows, cols = st.cols, total = rows * cols;
    if (!st.started) return -1;
    const revealed = st.revealed;
    const flagged = new Uint8Array(total);
    for (let i = 0; i < total; i++) if (st.flags[i] === 1) flagged[i] = 1;
    // 1) 논리 추론으로 증명되는 안전 칸 우선 (열린 숫자 옆일수록 좋음)
    const d = computeDeductions(rows, cols, total, st.mines, st.adj, revealed, flagged);
    if (d && !d.inconsistent && d.safe && d.safe.size) {
      let best = -1, bestAdj = -1;
      for (const n of d.safe) {
        if (revealed[n] || flagged[n] === 1) continue;
        let touch = 0;
        const nb = neighbors(n, rows, cols);
        for (let k = 0; k < nb.length; k++) if (revealed[nb[k]]) touch++;
        if (touch > bestAdj) { bestAdj = touch; best = n; }
      }
      if (best >= 0) return best;
    }
    // 2) 논리로 못 찾으면 실제 지뢰 배치 기준 안전한 칸 (열린 숫자 옆 우선)
    let best = -1, bestTouch = -1;
    for (let i = 0; i < total; i++) {
      if (revealed[i] || flagged[i] === 1 || st.mine[i]) continue;
      let touch = 0;
      const nb = neighbors(i, rows, cols);
      for (let k = 0; k < nb.length; k++) if (revealed[nb[k]]) touch++;
      if (touch > bestTouch) { bestTouch = touch; best = i; }
    }
    return best;
  }

  function countFlags(st) {
    let n = 0;
    for (let i = 0; i < st.flags.length; i++) if (st.flags[i] === 1) n++;
    return n;
  }
  function remainingMines(st) { return st.mines - countFlags(st); }
  function isWon(st) { return st.revealedCount >= st.rows * st.cols - st.mines; }

  // 직렬화 (localStorage 저장용 · QA)
  function serialize(st) {
    return {
      key: st.key, rows: st.rows, cols: st.cols, mines: st.mines, hints: st.hints,
      mine: Array.from(st.mine), adj: Array.from(st.adj), revealed: Array.from(st.revealed), flags: Array.from(st.flags),
      started: st.started, over: st.over, won: st.won, firstIdx: st.firstIdx,
      revealedCount: st.revealedCount, noGuess: st.noGuess, attempts: st.attempts, seed: st.seed,
    };
  }
  function deserialize(o) {
    const st = createState(CONFIGS[o.key] || o);
    st.rows = o.rows; st.cols = o.cols; st.mines = o.mines; st.hints = o.hints;
    st.mine = Uint8Array.from(o.mine); st.adj = Uint8Array.from(o.adj);
    st.revealed = Uint8Array.from(o.revealed); st.flags = Uint8Array.from(o.flags);
    st.started = !!o.started; st.over = !!o.over; st.won = !!o.won; st.firstIdx = o.firstIdx;
    st.revealedCount = o.revealedCount || 0; st.noGuess = !!o.noGuess; st.attempts = o.attempts || 0; st.seed = o.seed >>> 0;
    return st;
  }

  const E = {
    CONFIGS, MODE_ORDER, mulberry32, hashStr, kstDateStr, dailySeed, randomSeed,
    neighbors, resolveCfg, createState, placeMines, floodReveal, safeZone,
    computeDeductions, logicSolve, generateBoard, startGame, reveal, toggleFlag, chord,
    findSafeHint, countFlags, remainingMines, isWon, serialize, deserialize,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
  global.MinesweeperEngine = E;
})(typeof window !== 'undefined' ? window : globalThis);
