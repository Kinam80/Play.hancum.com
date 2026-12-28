/* =====================================================================
   스도쿠 (/games/sudoku/) — 순수 규칙 엔진 (window.SudokuEngine)
   - 비트마스크 MRV 백트래킹 완성판 생성
   - 칸 제거 + 해 개수 세기(limit 2)로 유일해 100% 보장 퍼즐 생성
   - KST 날짜 시드 '오늘의 스도쿠'
   - 충돌·후보·힌트 이유 계산
   외부 의존 0 · DOM 0 (단위 테스트에서 그대로 실행)
   ===================================================================== */
(function (global) {
  'use strict';

  const N = 81;
  const PC = new Uint8Array(1024);
  for (let i = 0; i < 1024; i++) PC[i] = PC[i >> 1] + (i & 1);

  // 셀 → 행/열/박스 (매 셀 계산을 피하려고 미리 표로)
  const NR = new Uint8Array(N), NC = new Uint8Array(N), NB = new Uint8Array(N);
  const PEERS = new Array(N);
  for (let i = 0; i < N; i++) {
    const r = (i / 9) | 0, c = i % 9, b = ((r / 3) | 0) * 3 + ((c / 3) | 0);
    NR[i] = r; NC[i] = c; NB[i] = b;
  }
  for (let i = 0; i < N; i++) {
    const set = [];
    for (let j = 0; j < N; j++) {
      if (j === i) continue;
      if (NR[j] === NR[i] || NC[j] === NC[i] || NB[j] === NB[i]) set.push(j);
    }
    PEERS[i] = set;
  }

  const CLUES = {
    easy: [42, 44],
    normal: [34, 36],
    hard: [28, 30],
    expert: [24, 26],
  };
  const LABELS = { daily: '오늘의 스도쿠', easy: '쉬움', normal: '보통', hard: '어려움', expert: '전문가' };
  const TARGETS = { easy: 43, normal: 35, hard: 29, expert: 25 };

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
  // 한국 표준시(KST, UTC+9) 기준 날짜 문자열 YYYY-MM-DD
  function kstDateStr(now) {
    const d = new Date((now === undefined ? Date.now() : now) + 9 * 3600 * 1000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }
  function dailySeed(dateStr) {
    return (hashStr('sudoku-daily:' + dateStr) ^ 0x5bd1e995) >>> 0;
  }
  function randomSeed() {
    return (Math.random() * 4294967296) >>> 0;
  }
  function difficultyOf(mode) {
    return mode === 'daily' ? 'normal' : mode;
  }

  // ---------------- 완성판 생성 (무작위 MRV 백트래킹 · 노드 예산 + 재시작) ----------------
  // MRV 무작위 탐색은 아주 드물게 깊은 막다른 가지에 빠질 수 있어(실측 1판이 60초),
  // 한 번의 시도에 15,000노드 예산을 걸고 넘으면 새 난수로 다시 시작한다.
  function generateSolved(rand) {
    for (let round = 0; round < 40; round++) {
      const g = new Uint8Array(N);
      const rows = new Int32Array(9), cols = new Int32Array(9), boxes = new Int32Array(9);
      const vals = new Int32Array(9);
      let nodes = 0, aborted = false;
      function rec() {
        if (aborted) return false;
        if (++nodes > 15000) { aborted = true; return false; }
        let best = -1, bestMask = 0, bestCount = 10;
        for (let i = 0; i < N; i++) {
          if (g[i]) continue;
          const mask = 0x3FE & ~(rows[NR[i]] | cols[NC[i]] | boxes[NB[i]]);
          const cnt = PC[mask];
          if (cnt === 0) return false;
          if (cnt < bestCount) {
            bestCount = cnt; best = i; bestMask = mask;
            if (cnt === 1) break;
          }
        }
        if (best < 0) return true;
        let n = 0;
        for (let v = 1; v <= 9; v++) if (bestMask & (1 << v)) vals[n++] = v;
        for (let k = n - 1; k > 0; k--) {
          const j = (rand() * (k + 1)) | 0;
          const tmp = vals[k]; vals[k] = vals[j]; vals[j] = tmp;
        }
        const r = NR[best], c = NC[best], b = NB[best];
        for (let k = 0; k < n; k++) {
          const v = vals[k], bit = 1 << v;
          g[best] = v; rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
          if (rec()) return true;
          if (aborted) return false;
          g[best] = 0; rows[r] &= ~bit; cols[c] &= ~bit; boxes[b] &= ~bit;
        }
        return false;
      }
      if (rec()) return g;
    }
    // 마지막 안전망: 정규 기본 격자(행·열·박스 1~9) — 여기까지 올 일은 사실상 없음
    const base = new Uint8Array(N);
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) base[r * 9 + c] = ((r * 3 + ((r / 3) | 0) + c) % 9) + 1;
    return base;
  }

  // ---------------- 해 개수 세기 (비트마스크 MRV, limit 까지만) ----------------
  // nodeLimit 를 주면 탐색 노드가 그 값을 넘는 순간 -1(판정 보류)을 돌려준다.
  // 퍼즐 생성 때 '유일해를 예산 안에 증명한 칸만 제거'하는 데 쓴다(최악 시간 보장).
  function countSolutions(grid, limit, solutionOut, nodeLimit) {
    limit = limit || 2;
    const budget = nodeLimit || 0;
    let nodes = 0;
    const g = new Uint8Array(N);
    const rows = new Int32Array(9), cols = new Int32Array(9), boxes = new Int32Array(9);
    for (let i = 0; i < N; i++) {
      const v = grid[i] | 0;
      g[i] = v;
      if (!v) continue;
      if (v < 1 || v > 9) return 0;
      const bit = 1 << v;
      if ((rows[NR[i]] & bit) || (cols[NC[i]] & bit) || (boxes[NB[i]] & bit)) return 0;
      rows[NR[i]] |= bit; cols[NC[i]] |= bit; boxes[NB[i]] |= bit;
    }
    let count = 0;
    let aborted = false;
    function rec() {
      if (aborted) return;
      if (budget && ++nodes > budget) { aborted = true; return; }
      let best = -1, bestMask = 0, bestCount = 10;
      for (let i = 0; i < N; i++) {
        if (g[i]) continue;
        const mask = 0x3FE & ~(rows[NR[i]] | cols[NC[i]] | boxes[NB[i]]);
        const cnt = PC[mask];
        if (cnt === 0) return;
        if (cnt < bestCount) {
          bestCount = cnt; best = i; bestMask = mask;
          if (cnt === 1) break;
        }
      }
      if (best < 0) {
        count++;
        if (solutionOut && count === 1) for (let i = 0; i < N; i++) solutionOut[i] = g[i];
        return;
      }
      const r = NR[best], c = NC[best], b = NB[best];
      for (let v = 1; v <= 9; v++) {
        const bit = 1 << v;
        if (!(bestMask & bit)) continue;
        g[best] = v; rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
        rec();
        g[best] = 0; rows[r] &= ~bit; cols[c] &= ~bit; boxes[b] &= ~bit;
        if (count >= limit || aborted) return;
      }
    }
    rec();
    return aborted ? -1 : count;
  }

  function solve(grid) {
    const out = new Uint8Array(N);
    const c = countSolutions(grid, 1, out);
    return c === 1 ? Array.from(out) : null;
  }

  // ---------------- 퍼즐 생성 (유일해 100% 보장) ----------------
  function generatePuzzle(difficulty, seed) {
    const diff = CLUES[difficulty] ? difficulty : 'normal';
    const lo = CLUES[diff][0], hi = CLUES[diff][1];
    const target = TARGETS[diff];
    const rand = mulberry32((seed >>> 0) || 1);
    const maxAttempts = diff === 'expert' ? 60 : diff === 'hard' ? 24 : diff === 'normal' ? 8 : 3;
    let fallback = null;
    const order = new Uint8Array(N);
    for (let i = 0; i < N; i++) order[i] = i;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const solution = generateSolved(rand);
      const puzzle = Uint8Array.from(solution);
      // 칸 제거 순서 섞기
      for (let k = N - 1; k > 0; k--) {
        const j = (rand() * (k + 1)) | 0;
        const t = order[k]; order[k] = order[j]; order[j] = t;
      }
      let clues = N;
      for (let k = 0; k < N && clues > target; k++) {
        const idx = order[k];
        const old = puzzle[idx];
        puzzle[idx] = 0;
        // 예산(30,000 노드) 안에 유일해를 증명한 칸만 지운다 → 최악 생성 시간 보장
        if (countSolutions(puzzle, 2, null, 30000) === 1) clues--;
        else puzzle[idx] = old;
      }
      if (clues >= lo && clues <= hi) {
        return { puzzle: Array.from(puzzle), solution: Array.from(solution), difficulty: diff, clues, attempts: attempt, seed: seed >>> 0 };
      }
      // 목표 범위 밖이면 더 가까운 후보를 기억해 두고 다시 시도
      const miss = clues < lo ? lo - clues : clues - hi;
      if (!fallback || miss < fallback.miss) {
        fallback = { puzzle: Array.from(puzzle), solution: Array.from(solution), difficulty: diff, clues, attempts: attempt, seed: seed >>> 0, miss };
      }
    }
    // 극히 드물게 실패하면: 가장 가까운 판을 쓰되, 범위 안으로 들어오도록 보정하지 않고 그대로 보고
    const fb = fallback;
    delete fb.miss;
    return fb;
  }

  // ---------------- 판 분석 도우미 ----------------
  function emptyGrid() { return new Array(N).fill(0); }

  function isValidSolution(grid) {
    if (!grid || grid.length !== N) return false;
    for (let u = 0; u < 9; u++) {
      let r = 0, c = 0, b = 0;
      for (let k = 0; k < 9; k++) {
        const vr = grid[u * 9 + k], vc = grid[k * 9 + u];
        const br = ((u / 3) | 0) * 3 + ((k / 3) | 0), bc = (u % 3) * 3 + (k % 3);
        const vb = grid[br * 9 + bc];
        if (!vr || !vc || !vb) return false;
        if (vr < 1 || vr > 9 || vc < 1 || vc > 9 || vb < 1 || vb > 9) return false;
        const B = (v) => 1 << v;
        if (r & B(vr)) return false; r |= B(vr);
        if (c & B(vc)) return false; c |= B(vc);
        if (b & B(vb)) return false; b |= B(vb);
      }
    }
    return true;
  }

  function candidateMask(grid, idx) {
    if (grid[idx]) return 0;
    let used = 0;
    const P = PEERS[idx];
    for (let k = 0; k < P.length; k++) {
      const v = grid[P[k]];
      if (v) used |= 1 << v;
    }
    return 0x3FE & ~used;
  }

  function conflictsAt(grid, idx) {
    const v = grid[idx];
    if (!v) return [];
    const out = [];
    const P = PEERS[idx];
    for (let k = 0; k < P.length; k++) {
      if (grid[P[k]] === v) out.push(P[k]);
    }
    return out;
  }

  function allConflicts(grid) {
    const bad = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (!grid[i]) continue;
      if (conflictsAt(grid, i).length) bad[i] = 1;
    }
    return bad;
  }

  function remainingCounts(grid) {
    const cnt = new Array(9).fill(0);
    for (let i = 0; i < N; i++) {
      const v = grid[i];
      if (v >= 1 && v <= 9) cnt[v - 1]++;
    }
    const left = new Array(9);
    for (let d = 0; d < 9; d++) left[d] = Math.max(0, 9 - cnt[d]);
    return left;
  }

  function isComplete(grid) {
    for (let i = 0; i < N; i++) if (!grid[i]) return false;
    return isValidSolution(grid);
  }

  // 힌트 한 줄 이유 — 실제 후보/고정 숫자 규칙으로 계산
  function hintReason(grid, idx, value) {
    const P = PEERS[idx];
    let used = 0;
    for (let k = 0; k < P.length; k++) { const v = grid[P[k]]; if (v) used |= 1 << v; }
    const mask = 0x3FE & ~used;
    if (PC[mask] === 1 && (mask & (1 << value))) {
      return '가로·세로·3×3에 없는 숫자는 ' + value + ' 하나뿐이에요';
    }
    // 숨은 단일수: 같은 행/열/박스의 빈칸 중 value가 들어갈 수 있는 칸이 이 칸뿐인지
    const others = [];
    for (let k = 0; k < N; k++) if (k !== idx) others.push(k);
    const checkUnit = (sameFn, name) => {
      let count = 0;
      for (let k = 0; k < N; k++) {
        if (k === idx || grid[k] || !sameFn(k)) continue;
        if (candidateMask(grid, k) & (1 << value)) count++;
      }
      return count === 0 ? name : null;
    };
    const rowName = checkUnit((k) => NR[k] === NR[idx], '이 가로줄');
    if (rowName) return rowName + '에서 ' + value + '가 들어갈 수 있는 칸은 여기뿐이에요';
    const colName = checkUnit((k) => NC[k] === NC[idx], '이 세로줄');
    if (colName) return colName + '에서 ' + value + '가 들어갈 수 있는 칸은 여기뿐이에요';
    const boxName = checkUnit((k) => NB[k] === NB[idx], '이 3×3 박스');
    if (boxName) return boxName + '에서 ' + value + '가 들어갈 수 있는 칸은 여기뿐이에요';
    return '이 칸의 정답은 ' + value + '예요 — 후보를 지우며 풀어 보세요';
  }

  // 힌트 칸 고르기: 선택한 빈칸(오답 포함) 우선 → 후보가 가장 적은 빈칸
  function pickHintCell(grid, solution, preferIdx) {
    if (preferIdx >= 0 && preferIdx < N && grid[preferIdx] !== solution[preferIdx]) {
      return { idx: preferIdx, value: solution[preferIdx], reason: hintReason(grid, preferIdx, solution[preferIdx]) };
    }
    let best = -1, bestCount = 10;
    for (let i = 0; i < N; i++) {
      if (grid[i] === solution[i]) continue;
      const g2 = grid.slice();
      g2[i] = 0;
      const cnt = PC[candidateMask(g2, i)];
      if (cnt < bestCount) { bestCount = cnt; best = i; if (cnt === 1) break; }
    }
    if (best < 0) return null;
    const g2 = grid.slice(); g2[best] = 0;
    return { idx: best, value: solution[best], reason: hintReason(g2, best, solution[best]) };
  }

  function formatTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(sec / 60), s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  const E = {
    N, PC, NR, NC, NB, PEERS, CLUES, LABELS, TARGETS,
    mulberry32, hashStr, kstDateStr, dailySeed, randomSeed, difficultyOf,
    generateSolved, countSolutions, solve, generatePuzzle,
    emptyGrid, isValidSolution, candidateMask, conflictsAt, allConflicts,
    remainingCounts, isComplete, hintReason, pickHintCell, formatTime,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
  global.SudokuEngine = E;
})(typeof window !== 'undefined' ? window : globalThis);
