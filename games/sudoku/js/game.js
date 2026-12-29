/* =====================================================================
   스도쿠 (/games/sudoku/) — 화면 · 입력 · 저장 · 소리 · QA 훅
   window.SudokuEngine 규칙 엔진 위에 81칸 DOM 그리드 · 메모 · 되돌리기 ·
   실수 체크 · 힌트 · 자동 저장/이어하기 · 최고 기록 · 도전장 공유
   ===================================================================== */
(function () {
  'use strict';
  const SE = window.SudokuEngine;
  const $ = (id) => document.getElementById(id);
  const N = 81;

  const K_SAVE = 'cb.sudoku.save.v1';
  const K_BEST = 'cb.sudoku.best.v1';
  const K_MUTE = 'cb.sudoku.mute.v1';
  const K_SET = 'cb.sudoku.settings.v1';

  const DIFF_LABEL = { daily: '오늘의 스도쿠', easy: '쉬움', normal: '보통', hard: '어려움', expert: '전문가' };
  const HINTS_PER_GAME = 3;
  const BEST_KEYS = ['easy', 'normal', 'hard', 'expert'];
  const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  // ---------------- 상태 ----------------
  const st = {
    screen: 'home', mode: null, difficulty: 'normal', dateStr: null, seed: 0,
    puzzle: [], solution: [], grid: [], notes: [],
    selected: -1, notesMode: false, checkOn: true, mistakeLimit: false,
    mistakes: 0, hintsLeft: HINTS_PER_GAME, elapsed: 0, running: false, over: false, won: false,
    history: [], hintIdx: -1, muted: false,
  };
  let tickHandle = null;
  let toastTimer = null, hintTimer = null;
  let best = {};
  let cells = [];

  // ---------------- 저장소 ----------------
  function lsGet(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 저장 불가 환경 무시 */ } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function lsJson(k, d) { try { const v = lsGet(k, ''); return v ? JSON.parse(v) : d; } catch (e) { return d; } }

  // ---------------- 소리 (Web Audio 합성음) ----------------
  const Snd = (function () {
    let ctx = null;
    function ac() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }
    function tone(freq, dur, type, gain, when, slideTo) {
      if (st.muted) return;
      const c = ac();
      if (!c) return;
      try {
        const t = c.currentTime + (when || 0);
        const o = c.createOscillator(), g = c.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, t);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(gain || 0.06, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(c.destination);
        o.start(t); o.stop(t + dur + 0.04);
      } catch (e) { /* 무음 환경 무시 */ }
    }
    return {
      unlock() { ac(); },
      tap() { tone(540, 0.07, 'sine', 0.045); },
      place() { tone(620, 0.08, 'sine', 0.06); tone(930, 0.09, 'sine', 0.035, 0.04); },
      note() { tone(780, 0.05, 'triangle', 0.04); },
      erase() { tone(340, 0.07, 'sine', 0.05, 0, 260); },
      undo() { tone(500, 0.07, 'sine', 0.045, 0, 380); },
      wrong() { tone(235, 0.17, 'triangle', 0.085, 0, 150); },
      hint() { tone(660, 0.1, 'sine', 0.055); tone(880, 0.1, 'sine', 0.05, 0.08); tone(1175, 0.16, 'sine', 0.045, 0.16); },
      win() { [523, 659, 784, 1047].forEach((f, i) => { tone(f, 0.22, 'sine', 0.075, i * 0.11); tone(f * 2, 0.16, 'triangle', 0.02, i * 0.11); }); },
      lose() { [392, 311, 233].forEach((f, i) => tone(f, 0.24, 'triangle', 0.075, i * 0.14)); },
    };
  })();

  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

  // ---------------- DOM ----------------
  const app = $('app');
  const screenHome = $('screenHome'), screenPlay = $('screenPlay');
  const resultOverlay = $('resultOverlay');
  const boardEl = $('board'), numpadEl = $('numpad');
  const toastEl = $('toast'), hintLineEl = $('hintLine');
  const modePill = $('modePill');

  function buildBoard() {
    boardEl.innerHTML = '';
    cells = [];
    const frag = document.createDocumentFragment();
    for (let i = 0; i < N; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cell';
      b.dataset.idx = String(i);
      b.setAttribute('role', 'gridcell');
      const val = document.createElement('span');
      val.className = 'val';
      const nt = document.createElement('span');
      nt.className = 'nt';
      const bs = [];
      for (let d = 1; d <= 9; d++) {
        const s = document.createElement('b');
        s.textContent = String(d);
        nt.appendChild(s); bs.push(s);
      }
      b.appendChild(val); b.appendChild(nt);
      frag.appendChild(b);
      cells.push({ el: b, val: val, bs: bs });
    }
    boardEl.appendChild(frag);
  }
  function buildNumpad() {
    numpadEl.innerHTML = '';
    for (let n = 1; n <= 9; n++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'num-btn';
      b.dataset.n = String(n);
      b.setAttribute('aria-label', '숫자 ' + n);
      b.innerHTML = '<span class="nd">' + n + '</span><span class="nb"></span>';
      numpadEl.appendChild(b);
    }
  }

  // ---------------- 홈 ----------------
  function kstDateLabel(dateStr) {
    const p = dateStr.split('-').map(Number);
    const wd = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
    return p[1] + '월 ' + p[2] + '일 ' + WEEKDAYS[wd] + '요일';
  }
  function refreshHome() {
    const today = SE.kstDateStr();
    $('dailyDate').textContent = kstDateLabel(today) + ' · 매일 자정 새 문제';
    for (const k of BEST_KEYS) {
      const el = $('best' + k.charAt(0).toUpperCase() + k.slice(1));
      if (!el) continue;
      el.textContent = best[k] ? '🏆 최고 ' + SE.formatTime(best[k].time) : '';
    }
    const sv = loadSave();
    const btnResume = $('btnResume');
    if (sv && sv.mode && !sv.over) {
      const empty = sv.grid ? sv.grid.filter((v) => !v).length : 0;
      if (empty > 0) {
        btnResume.hidden = false;
        $('resumeInfo').textContent = DIFF_LABEL[sv.mode] + ' · ' + SE.formatTime(sv.elapsed) + ' · 남은 칸 ' + empty;
      } else btnResume.hidden = true;
    } else btnResume.hidden = true;
    $('chkLimit').checked = !!st.mistakeLimit;
  }
  function switchScreen(name) {
    st.screen = name;
    app.dataset.screen = name;
    screenHome.hidden = name !== 'home';
    screenPlay.hidden = name !== 'play';
    if (name === 'home') { stopTick(); refreshHome(); }
  }

  // ---------------- 게임 시작 / 이어하기 ----------------
  function startGame(mode) {
    if (!DIFF_LABEL[mode]) mode = 'easy';
    Snd.unlock();
    let seed, dateStr = null;
    if (mode === 'daily') {
      dateStr = SE.kstDateStr();
      seed = SE.dailySeed(dateStr);
    } else {
      seed = SE.randomSeed();
    }
    const diff = SE.difficultyOf(mode);
    const pz = SE.generatePuzzle(diff, seed);
    st.mode = mode;
    st.difficulty = pz.difficulty;
    st.dateStr = dateStr;
    st.seed = pz.seed;
    st.puzzle = pz.puzzle.slice();
    st.solution = pz.solution.slice();
    st.grid = pz.puzzle.slice();   // 주어진 숫자(힌트)를 판에 올려 둔 채로 시작
    st.notes = new Array(N).fill(0);
    st.selected = -1;
    st.notesMode = false;
    st.checkOn = true;
    st.mistakes = 0;
    st.hintsLeft = HINTS_PER_GAME;
    st.elapsed = 0;
    st.over = false;
    st.won = false;
    st.history = [];
    st.hintIdx = -1;
    st.running = true;
    modePill.textContent = mode === 'daily' ? '오늘의 스도쿠' : DIFF_LABEL[mode];
    resultOverlay.hidden = true;
    setHintLine(mode === 'daily' ? kstDateLabel(dateStr) + ' 오늘의 스도쿠 — 빈칸을 골라 숫자를 넣어 보세요' : '빈칸을 골라 숫자를 넣어 보세요', true);
    switchScreen('play');
    render();
    saveGame();
    startTick();
  }

  function loadSave() {
    const sv = lsJson(K_SAVE, null);
    if (!sv || sv.v !== 1 || !Array.isArray(sv.grid) || sv.grid.length !== N) return null;
    if (sv.mode === 'daily' && sv.dateStr !== SE.kstDateStr()) { lsDel(K_SAVE); return null; }
    return sv;
  }

  function resumeGame() {
    const sv = loadSave();
    if (!sv) { refreshHome(); return; }
    Snd.unlock();
    st.mode = sv.mode;
    st.difficulty = sv.difficulty || SE.difficultyOf(sv.mode);
    st.dateStr = sv.dateStr || null;
    st.seed = sv.seed >>> 0;
    st.puzzle = sv.puzzle.slice();
    st.solution = sv.solution.slice();
    st.grid = sv.grid.slice();
    st.notes = (sv.notes && sv.notes.length === N) ? sv.notes.slice() : new Array(N).fill(0);
    st.selected = -1;
    st.notesMode = false;
    st.checkOn = sv.checkOn !== false;
    st.mistakes = sv.mistakes || 0;
    st.hintsLeft = sv.hintsLeft === undefined ? HINTS_PER_GAME : sv.hintsLeft;
    st.elapsed = sv.elapsed || 0;
    st.history = Array.isArray(sv.history) ? sv.history.slice(-40) : [];
    st.hintIdx = -1;
    st.over = false;
    st.won = false;
    st.running = true;
    modePill.textContent = st.mode === 'daily' ? '오늘의 스도쿠' : DIFF_LABEL[st.mode];
    resultOverlay.hidden = true;
    setHintLine('이어서 풀어요 — 빈칸을 골라 숫자를 넣어 보세요', true);
    switchScreen('play');
    render();
    startTick();
  }

  function saveGame() {
    if (!st.mode || st.over) { lsDel(K_SAVE); return; }
    lsSet(K_SAVE, JSON.stringify({
      v: 1, mode: st.mode, difficulty: st.difficulty, dateStr: st.dateStr, seed: st.seed,
      puzzle: st.puzzle, solution: st.solution, grid: st.grid, notes: st.notes,
      mistakes: st.mistakes, hintsLeft: st.hintsLeft, elapsed: st.elapsed, checkOn: st.checkOn,
      history: st.history.slice(-40),
    }));
  }

  // ---------------- 타이머 ----------------
  function stopTick() { if (tickHandle) { clearInterval(tickHandle); tickHandle = null; } }
  function startTick() {
    stopTick();
    tickHandle = setInterval(function () {
      if (st.running && !st.over) {
        st.elapsed++;
        const t = $('hudTime');
        if (t) t.innerHTML = '⏱ <b>' + SE.formatTime(st.elapsed) + '</b>';
        if (st.elapsed % 5 === 0) saveGame();
      }
    }, 1000);
  }

  // ---------------- 렌더 ----------------
  function setHintLine(text, soft) {
    hintLineEl.textContent = text || '';
    hintLineEl.classList.toggle('is-soft', !!soft);
  }
  function showToast(text, ms) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, ms || 1700);
  }

  function render() {
    if (st.screen !== 'play') return;
    const sel = st.selected;
    const selVal = sel >= 0 ? st.grid[sel] : 0;
    const selR = sel >= 0 ? SE.NR[sel] : -1, selC = sel >= 0 ? SE.NC[sel] : -1, selB = sel >= 0 ? SE.NB[sel] : -1;

    for (let i = 0; i < N; i++) {
      const c = cells[i];
      const v = st.grid[i] || 0;
      const given = st.puzzle[i] !== 0;
      const el = c.el;
      const cls = el.classList;
      let showVal = v ? String(v) : '';
      if (c.val.textContent !== showVal) c.val.textContent = showVal;
      cls.toggle('given', given);
      cls.toggle('hintv', i === st.hintIdx && v !== 0);
      cls.toggle('sel', i === sel);
      cls.toggle('peer', i !== sel && sel >= 0 && (SE.NR[i] === selR || SE.NC[i] === selC || SE.NB[i] === selB));
      cls.toggle('same', i !== sel && v !== 0 && selVal !== 0 && v === selVal);
      cls.toggle('wrong', !given && v !== 0 && st.checkOn && v !== st.solution[i]);
      cls.toggle('hl', i === st.hintIdx);
      const nm = v ? 0 : (st.notes[i] || 0);
      cls.toggle('has-notes', nm !== 0);
      if (nm !== 0) {
        for (let d = 0; d < 9; d++) c.bs[d].classList.toggle('on', !!(nm & (1 << (d + 1))));
      }
      if (el.getAttribute('aria-label') !== (v ? '값 ' + v : (nm ? '메모 칸' : '빈칸'))) {
        el.setAttribute('aria-label', '행 ' + (SE.NR[i] + 1) + ' 열 ' + (SE.NC[i] + 1) + ' ' + (v ? '값 ' + v : (nm ? '메모' : '빈칸')));
      }
    }

    // 숫자 패드 남은 개수 배지
    const left = SE.remainingCounts(st.grid);
    const btns = numpadEl.children;
    for (let d = 0; d < 9; d++) {
      const b = btns[d];
      if (!b) continue;
      const nb = b.querySelector('.nb');
      const done = left[d] === 0;
      const txt = done ? '완료' : '남은 ' + left[d];
      if (nb.textContent !== txt) nb.textContent = txt;
      b.classList.toggle('is-done', done);
    }

    // HUD
    $('hudTime').innerHTML = '⏱ <b>' + SE.formatTime(st.elapsed) + '</b>';
    const hm = $('hudMistake');
    hm.innerHTML = st.checkOn ? '실수 <b>' + st.mistakes + '</b>' : '실수 체크 <b>꺼짐</b>';
    hm.classList.toggle('is-warn', st.checkOn && st.mistakeLimit && st.mistakes >= 2);
    $('hudHints').innerHTML = '💡 <b>' + st.hintsLeft + '</b>';
    let empty = 0;
    for (let i = 0; i < N; i++) if (!st.grid[i]) empty++;
    $('hudProgress').innerHTML = '남은 칸 <b>' + empty + '</b>';
    $('hintCount').textContent = String(st.hintsLeft);

    const bn = $('btnNotes');
    bn.classList.toggle('is-on', st.notesMode);
    bn.setAttribute('aria-pressed', String(st.notesMode));
    const bc = $('btnCheck');
    bc.classList.toggle('is-on', st.checkOn);
    bc.classList.toggle('is-off', !st.checkOn);
    bc.setAttribute('aria-pressed', String(st.checkOn));
    const bh = $('btnHint');
    bh.disabled = st.hintsLeft <= 0 || st.over;
  }

  // ---------------- 동작 ----------------
  function snapshot() {
    st.history.push({ grid: st.grid.slice(), notes: st.notes.slice() });
    if (st.history.length > 200) st.history.shift();
  }

  function selectCell(idx) {
    if (st.over || idx < 0 || idx >= N) return;
    st.selected = idx;
    Snd.tap();
    render();
  }

  function popCell(idx) {
    const el = cells[idx].el;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    setTimeout(function () { el.classList.remove('pop'); }, 220);
  }
  function shakeCell(idx) {
    const el = cells[idx].el;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    setTimeout(function () { el.classList.remove('shake'); }, 280);
  }

  function inputNumber(n) {
    if (st.over || st.screen !== 'play') return;
    Snd.unlock();
    if (st.selected < 0) { showToast('칸을 먼저 골라 주세요'); return; }
    const i = st.selected;
    if (st.puzzle[i] !== 0) { showToast('처음부터 주어진 숫자예요'); return; }

    if (st.notesMode) {
      if (st.grid[i]) { showToast('메모는 빈칸에만 적을 수 있어요'); return; }
      snapshot();
      st.notes[i] ^= (1 << n);
      st.hintIdx = -1;
      Snd.note();
      render(); saveGame();
      return;
    }

    if (st.grid[i] === n) {
      // 같은 숫자를 다시 누르면 지우기
      snapshot();
      st.grid[i] = 0;
      st.hintIdx = -1;
      Snd.erase();
      render(); saveGame();
      return;
    }

    snapshot();
    st.grid[i] = n;
    st.notes[i] = 0;
    st.hintIdx = -1;
    // 같은 행·열·박스의 후보에서 n 자동 제거
    const P = SE.PEERS[i];
    for (let k = 0; k < P.length; k++) {
      const p = P[k];
      if (st.notes[p] & (1 << n)) st.notes[p] &= ~(1 << n);
    }
    let wrong = false;
    if (st.checkOn && n !== st.solution[i]) {
      wrong = true;
      st.mistakes++;
      Snd.wrong();
      buzz(40);
      shakeCell(i);
    } else {
      Snd.place();
      popCell(i);
    }
    render(); saveGame();
    if (wrong && st.mistakeLimit && st.mistakes >= 3) {
      finishGame(false);
      return;
    }
    if (wrong) {
      setHintLine('앗, 이 칸의 정답이 아니에요 — 되돌리기(↩)로 고칠 수 있어요', true);
    } else if (st.hintsLeft >= 0) {
      // 정답을 넣으면 남은 칸/후보 안내만 갱신
    }
    if (SE.isComplete(st.grid)) finishGame(true);
  }

  function eraseCell() {
    if (st.over || st.screen !== 'play') return;
    const i = st.selected;
    if (i < 0) { showToast('지울 칸을 먼저 골라 주세요'); return; }
    if (st.puzzle[i] !== 0) { showToast('처음부터 주어진 숫자는 지울 수 없어요'); return; }
    if (!st.grid[i] && !st.notes[i]) return;
    snapshot();
    st.grid[i] = 0;
    st.notes[i] = 0;
    st.hintIdx = -1;
    Snd.erase();
    render(); saveGame();
  }

  function undo() {
    if (st.over || st.screen !== 'play') return;
    if (!st.history.length) { showToast('되돌릴 것이 없어요'); return; }
    const snap = st.history.pop();
    st.grid = snap.grid.slice();
    st.notes = snap.notes.slice();
    st.hintIdx = -1;
    Snd.undo();
    setHintLine('되돌렸어요', true);
    render(); saveGame();
  }

  function doHint() {
    if (st.over || st.screen !== 'play') return;
    if (st.hintsLeft <= 0) { showToast('힌트를 모두 썼어요'); return; }
    const pick = SE.pickHintCell(st.grid, st.solution, st.selected);
    if (!pick) { showToast('이미 다 맞혀 있어요'); return; }
    snapshot();
    st.grid[pick.idx] = pick.value;
    st.notes[pick.idx] = 0;
    const P = SE.PEERS[pick.idx];
    for (let k = 0; k < P.length; k++) {
      const p = P[k];
      if (st.notes[p] & (1 << pick.value)) st.notes[p] &= ~(1 << pick.value);
    }
    st.hintsLeft--;
    st.hintIdx = pick.idx;
    st.selected = pick.idx;
    Snd.hint();
    popCell(pick.idx);
    setHintLine('💡 ' + pick.reason, false);
    showToast('힌트: ' + pick.value + ' — ' + pick.reason, 2600);
    render(); saveGame();
    if (SE.isComplete(st.grid)) finishGame(true);
  }

  function toggleNotes() {
    if (st.over || st.screen !== 'play') return;
    st.notesMode = !st.notesMode;
    Snd.tap();
    setHintLine(st.notesMode ? '✏️ 메모 모드 — 숫자를 누르면 후보로 적혀요 (다시 누르면 지워져요)' : '숫자 입력 모드', true);
    render();
  }

  function toggleCheck() {
    if (st.over || st.screen !== 'play') return;
    st.checkOn = !st.checkOn;
    Snd.tap();
    setHintLine(st.checkOn ? '실수 체크 켜짐 — 틀린 숫자는 빨갛게 표시되고 실수로 세요' : '실수 체크 꺼짐 — 오답 표시와 실수 기록을 멈춰요', true);
    render(); saveGame();
  }

  function finishGame(won) {
    st.over = true;
    st.won = !!won;
    st.running = false;
    stopTick();
    lsDel(K_SAVE);
    let newBest = false, prevBest = null;
    if (won) {
      Snd.win();
      if (st.mode !== 'daily') {
        const k = st.mode;
        prevBest = best[k] ? best[k].time : null;
        if (prevBest === null || st.elapsed < prevBest) {
          newBest = true;
          best[k] = { time: st.elapsed, date: SE.kstDateStr() };
          lsSet(K_BEST, JSON.stringify(best));
        }
      }
    } else {
      Snd.lose();
      buzz([40, 60, 40]);
    }
    render();
    showResult(won, newBest, prevBest);

    // 🏆 랭킹 (ranking.js) — sudoku
    try {
      if (window.PlayRanking && won) {
        PlayRanking.result('sudoku', st.elapsed, { into: document.querySelector('#resultOverlay .result-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }

  function showResult(won, newBest, prevBest) {
    $('resEmoji').textContent = won ? '🎉' : '😵';
    $('resEmoji').classList.toggle('spin', won);
    $('resTitle').textContent = won ? '완성!' : '아쉬워요!';
    const label = st.mode === 'daily' ? '오늘의 스도쿠' : DIFF_LABEL[st.mode];
    $('resSub').textContent = won
      ? label + ' · ' + SE.formatTime(st.elapsed) + (newBest && st.mode !== 'daily' ? ' · 신기록!' : '')
      : label + ' · 실수 3번 제한에 걸렸어요';
    const rows = [];
    rows.push(['⏱ 시간', SE.formatTime(st.elapsed), false]);
    rows.push(['✏️ 실수', st.mistakes + '번', false]);
    rows.push(['💡 힌트 사용', (HINTS_PER_GAME - st.hintsLeft) + '번', false]);
    if (won && st.mode !== 'daily') {
      if (newBest) rows.push(['🏆 최고 기록', SE.formatTime(st.elapsed) + ' (신기록!)', true]);
      else if (prevBest !== null) rows.push(['🏆 최고 기록', SE.formatTime(prevBest), false]);
    }
    $('resDetail').innerHTML = rows.map(function (r) {
      return '<div class="res-row' + (r[2] ? ' is-best' : '') + '"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>';
    }).join('');
    $('btnShare').hidden = !won;
    $('btnRetry').textContent = won ? '새 판' : '다시 도전';
    resultOverlay.hidden = false;
  }

  function shareText() {
    const label = st.mode === 'daily' ? '오늘의 스도쿠' : DIFF_LABEL[st.mode];
    return '🧩 스도쿠 · ' + label + ' · ' + SE.formatTime(st.elapsed) + ' · 실수 ' + st.mistakes + ' · 힌트 ' + (HINTS_PER_GAME - st.hintsLeft) +
      '\nhttps://play.hancum.com/games/sudoku/';
  }
  async function copyText(t) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(t); return true; }
    } catch (e) { /* fallback */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = t; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }
  async function shareChallenge() {
    const ok = await copyText(shareText());
    showToast(ok ? '📋 도전장을 복사했어요! 친구에게 붙여넣어 보내 보세요' : '복사가 안 됐어요 — 화면을 캡처해 보내 주세요', 2200);
  }

  // ---------------- 음소거 ----------------
  function setMuted(m) {
    st.muted = !!m;
    lsSet(K_MUTE, st.muted ? '1' : '0');
    [$('btnMuteHome'), $('btnMutePlay')].forEach(function (b) {
      b.textContent = st.muted ? '🔇' : '🔊';
      b.setAttribute('aria-pressed', String(!st.muted));
    });
  }

  // ---------------- 이벤트 연결 ----------------
  function bind() {
    $('btnDaily').addEventListener('click', function () { startGame('daily'); });
    $('btnResume').addEventListener('click', resumeGame);
    Array.prototype.forEach.call(document.querySelectorAll('.diff-btn'), function (b) {
      b.addEventListener('click', function () { startGame(b.dataset.mode); });
    });
    $('chkLimit').addEventListener('change', function (e) {
      st.mistakeLimit = !!e.target.checked;
      lsSet(K_SET, JSON.stringify({ mistakeLimit: st.mistakeLimit }));
    });
    $('btnMuteHome').addEventListener('click', function () { setMuted(!st.muted); });
    $('btnMutePlay').addEventListener('click', function () { setMuted(!st.muted); });

    boardEl.addEventListener('click', function (e) {
      const cell = e.target.closest ? e.target.closest('.cell') : null;
      if (!cell) return;
      selectCell(parseInt(cell.dataset.idx, 10));
    });
    numpadEl.addEventListener('click', function (e) {
      const b = e.target.closest ? e.target.closest('.num-btn') : null;
      if (!b) return;
      inputNumber(parseInt(b.dataset.n, 10));
    });
    $('btnNotes').addEventListener('click', toggleNotes);
    $('btnUndo').addEventListener('click', undo);
    $('btnErase').addEventListener('click', eraseCell);
    $('btnHint').addEventListener('click', doHint);
    $('btnCheck').addEventListener('click', toggleCheck);

    $('btnShare').addEventListener('click', shareChallenge);
    $('btnRetry').addEventListener('click', function () {
      resultOverlay.hidden = true;
      startGame(st.mode || 'easy');
    });
    $('btnHome').addEventListener('click', function () {
      resultOverlay.hidden = true;
      st.over = true; st.running = false; stopTick();
      switchScreen('home');
    });

    document.addEventListener('keydown', function (e) {
      if (st.screen !== 'play' || !resultOverlay.hidden) return;
      if (e.key >= '1' && e.key <= '9') { inputNumber(parseInt(e.key, 10)); e.preventDefault(); return; }
      if (e.key === 'Backspace' || e.key === 'Delete') { eraseCell(); e.preventDefault(); return; }
      if (e.key === 'n' || e.key === 'N') { toggleNotes(); return; }
      if (e.key === 'z' || e.key === 'Z') { undo(); return; }
      if (e.key === 'h' || e.key === 'H') { doHint(); return; }
      if (e.key.indexOf('Arrow') === 0) {
        if (st.selected < 0) { selectCell(40); return; }
        let r = SE.NR[st.selected], c = SE.NC[st.selected];
        if (e.key === 'ArrowUp') r = (r + 8) % 9;
        if (e.key === 'ArrowDown') r = (r + 1) % 9;
        if (e.key === 'ArrowLeft') c = (c + 8) % 9;
        if (e.key === 'ArrowRight') c = (c + 1) % 9;
        selectCell(r * 9 + c);
        e.preventDefault();
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') saveGame();
    });
    window.addEventListener('pagehide', function () { saveGame(); });
  }

  // ---------------- QA 훅 ----------------
  window.__sudoku = {
    info: function () {
      let empty = 0, wrong = 0;
      for (let i = 0; i < N; i++) {
        if (!st.grid[i]) empty++;
        else if (st.grid[i] !== st.solution[i]) wrong++;
      }
      return {
        screen: st.screen, mode: st.mode, difficulty: st.difficulty, dateStr: st.dateStr, seed: st.seed,
        selected: st.selected, notesMode: st.notesMode, checkOn: st.checkOn, mistakeLimit: st.mistakeLimit,
        mistakes: st.mistakes, hintsLeft: st.hintsLeft, elapsed: st.elapsed, over: st.over, won: st.won,
        empty: empty, wrong: wrong, muted: st.muted, hintText: hintLineEl.textContent,
        overlay: !resultOverlay.hidden, resTitle: $('resTitle').textContent,
        historyLen: st.history.length, puzzleClues: st.puzzle.filter(function (v) { return v; }).length,
      };
    },
    state: function () {
      return { grid: st.grid.slice(), notes: st.notes.slice(), puzzle: st.puzzle.slice(), solution: st.solution.slice(), seed: st.seed, mode: st.mode };
    },
    start: startGame,
    select: selectCell,
    input: inputNumber,
    toggleNotes: toggleNotes,
    toggleCheck: toggleCheck,
    erase: eraseCell,
    undo: undo,
    hint: doHint,
    resume: resumeGame,
    setMistakeLimit: function (v) { st.mistakeLimit = !!v; $('chkLimit').checked = st.mistakeLimit; lsSet(K_SET, JSON.stringify({ mistakeLimit: st.mistakeLimit })); },
    fillExceptOne: function () {
      let last = -1;
      for (let i = 0; i < N; i++) if (st.grid[i] !== st.solution[i]) last = i;
      if (last < 0) return -1;
      snapshot();
      for (let i = 0; i < N; i++) {
        if (i !== last) { st.grid[i] = st.solution[i]; st.notes[i] = 0; }
        else { st.grid[i] = 0; st.notes[i] = 0; }
      }
      st.selected = last; st.hintIdx = -1;
      render(); saveGame();
      return last;
    },
  };

  // ---------------- 시작 ----------------
  function boot() {
    buildBoard();
    buildNumpad();
    best = lsJson(K_BEST, {});
    st.muted = lsGet(K_MUTE, '0') === '1';
    const settings = lsJson(K_SET, {});
    st.mistakeLimit = !!settings.mistakeLimit;
    bind();
    setMuted(st.muted);
    switchScreen('home');
    render();
  }
  boot();
})();
