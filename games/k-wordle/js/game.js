/* =====================================================================
   한글 워들 화면·입력·소리·저장 (/games/k-wordle/js/game.js)
   - 두 글자 낱말을 자모 6칸으로 추리 · 6번의 기회
   - 두벌식 화면 자판(⇧ 쌍자음 토글 · 입력 · 삭제) + PC 물리 키보드(한/영 무관, KeyCode 위치)
   - 입력 중인 자모를 줄 오른쪽에 두 글자 한글 미리보기로 실시간 조합
   - 중복 자모 2단계 판정(초록→노랑→회색) · 키 색 우선순위(초록>노랑>회색)
   - 모드: 오늘의 단어(KST 시드·하루 1회) · 쉬움(힌트 1회) · 연습 무제한 · 어려움(추측 규칙)
   - 고대비 색약 모드(초록/노랑 → 파랑/주황) · 통계(플레이·승률·연속·분포) · 도전장 공유
   ===================================================================== */
(function () {
  'use strict';

  var W = window.KWordle;
  var $ = function (id) { return document.getElementById(id); };

  var LS = {
    stats: 'ph.kwordle.stats.v1',
    daily: 'ph.kwordle.daily.v1',
    set: 'ph.kwordle.set.v1',
    save: 'ph.kwordle.save.v1'
  };
  var MODE_CFG = {
    daily: { label: '오늘의 단어', short: '오늘의 단어', hint: false, hard: false, practice: false },
    easy: { label: '쉬움 (힌트)', short: '쉬움 · 힌트', hint: true, hard: false, practice: false },
    practice: { label: '연습 무제한', short: '연습 무제한', hint: false, hard: false, practice: true },
    hard: { label: '어려움 (추측 규칙)', short: '어려움 · 규칙', hint: false, hard: true, practice: false }
  };
  var DAY_KO = ['일', '월', '화', '수', '목', '금', '토'];
  var KB_ROWS = [
    ['ㅂ', 'ㅈ', 'ㄷ', 'ㄱ', 'ㅅ', 'ㅛ', 'ㅕ', 'ㅑ', 'ㅐ', 'ㅔ'],
    ['ㅁ', 'ㄴ', 'ㅇ', 'ㄹ', 'ㅎ', 'ㅗ', 'ㅓ', 'ㅏ', 'ㅣ'],
    ['SHIFT', 'ㅋ', 'ㅌ', 'ㅊ', 'ㅍ', 'ㅠ', 'ㅜ', 'ㅡ', 'BACK']
  ];
  var SHIFT_MAP = { 'ㅂ': 'ㅃ', 'ㅈ': 'ㅉ', 'ㄷ': 'ㄸ', 'ㄱ': 'ㄲ', 'ㅅ': 'ㅆ', 'ㅐ': 'ㅒ', 'ㅔ': 'ㅖ' };
  var CODE_MAP = {
    KeyQ: 'ㅂ', KeyW: 'ㅈ', KeyE: 'ㄷ', KeyR: 'ㄱ', KeyT: 'ㅅ', KeyY: 'ㅛ', KeyU: 'ㅕ', KeyI: 'ㅑ', KeyO: 'ㅐ', KeyP: 'ㅔ',
    KeyA: 'ㅁ', KeyS: 'ㄴ', KeyD: 'ㅇ', KeyF: 'ㄹ', KeyG: 'ㅎ', KeyH: 'ㅗ', KeyJ: 'ㅓ', KeyK: 'ㅏ', KeyL: 'ㅣ',
    KeyZ: 'ㅋ', KeyX: 'ㅌ', KeyC: 'ㅊ', KeyV: 'ㅍ', KeyB: 'ㅠ', KeyN: 'ㅜ', KeyM: 'ㅡ'
  };

  function defaultStats() { return { played: 0, wins: 0, streak: 0, maxStreak: 0, dist: [0, 0, 0, 0, 0, 0] }; }

  var state = {
    screen: 'home', mode: null, cfg: null,
    word: null, answerJ: [],
    guesses: [], results: [], cur: [],
    row: 0, over: false, won: false,
    hintUsed: false, contrast: false, mute: false, shift: false,
    busy: false, overlay: null, date: null,
    stats: defaultStats(), daily: null, resumeMode: null
  };

  var els = {};
  var keyEls = [];
  var rowEls = [];
  var toastTimer = null;

  /* ------------------------------------------------------------ 저장 도우미 */
  function readJSON(key, fallback) { try { var s = localStorage.getItem(key); return s ? JSON.parse(s) : fallback; } catch (e) { return fallback; } }
  function writeJSON(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }

  /* ------------------------------------------------------------ 소리 (Web Audio 합성) */
  var AC = null;
  function audio() {
    if (state.mute) return null;
    try {
      if (!AC) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C(); }
      if (AC.state === 'suspended') AC.resume();
      return AC;
    } catch (e) { return null; }
  }
  function tone(freq, dur, type, vol, when, slideTo) {
    var a = audio(); if (!a) return;
    try {
      var t0 = a.currentTime + (when || 0);
      var o = a.createOscillator(), g = a.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.06, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(a.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (e) {}
  }
  var sfx = {
    tap: function () { tone(640, 0.04, 'triangle', 0.045); },
    key: function () { tone(720, 0.035, 'triangle', 0.045); },
    del: function () { tone(430, 0.05, 'triangle', 0.04, 0, 340); },
    reveal: function () { tone(380, 0.08, 'triangle', 0.05); tone(520, 0.1, 'sine', 0.04, 0.09); },
    hint: function () { tone(820, 0.09, 'sine', 0.06); tone(1040, 0.12, 'sine', 0.05, 0.07); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.2, 'sine', 0.075, i * 0.09); tone(f / 2, 0.2, 'triangle', 0.04, i * 0.09); }); },
    lose: function () { [392, 330, 262].forEach(function (f, i) { tone(f, 0.2, 'triangle', 0.06, i * 0.12); }); },
    nope: function () { tone(150, 0.07, 'square', 0.025); }
  };
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.hidden = true; }, 1900);
  }

  function fmtKoreanDate(ymd) {
    var p = ymd.split('-');
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return (+p[1]) + '월 ' + (+p[2]) + '일 ' + DAY_KO[d.getUTCDay()] + '요일';
  }

  function findWord(w) {
    for (var i = 0; i < W.POOL.length; i++) if (W.POOL[i].w === w) return W.POOL[i];
    return null;
  }
  function pickRandom() {
    var prev = state.word ? state.word.w : null;
    for (var k = 0; k < 20; k++) {
      var it = W.POOL[Math.floor(Math.random() * W.POOL.length)];
      if (it && it.w !== prev) return it;
    }
    return W.POOL[Math.floor(Math.random() * W.POOL.length)];
  }

  /* ------------------------------------------------------------ 저장 / 복원 */
  function getSave(mode) {
    var saves = readJSON(LS.save, {}) || {};
    return saves[mode] || null;
  }
  function clearSave(mode) {
    var saves = readJSON(LS.save, {}) || {};
    if (saves[mode]) { delete saves[mode]; writeJSON(LS.save, saves); }
  }
  function saveState() {
    if (!state.mode) return;
    if (state.over) { clearSave(state.mode); return; }
    var saves = readJSON(LS.save, {}) || {};
    saves[state.mode] = {
      word: state.word.w, guesses: state.guesses, results: state.results, cur: state.cur,
      hintUsed: state.hintUsed, date: state.date
    };
    writeJSON(LS.save, saves);
  }
  function restoreFrom(sv) {
    state.word = findWord(sv.word);
    state.guesses = (sv.guesses || []).map(function (g) { return g.slice(); });
    state.results = (sv.results || []).map(function (r) { return r.slice(); });
    state.cur = (sv.cur || []).slice();
    state.hintUsed = !!sv.hintUsed;
    state.row = state.guesses.length;
    state.over = false; state.won = false;
    state.date = sv.date || null;
  }
  function clearBoard() {
    state.guesses = []; state.results = []; state.cur = [];
    state.row = 0; state.over = false; state.won = false; state.hintUsed = false;
  }

  /* ------------------------------------------------------------ 화면 전환 */
  function showScreen(name) {
    state.screen = name;
    els.screenHome.hidden = name !== 'home';
    els.screenPlay.hidden = name !== 'play';
    els.app.dataset.screen = name;
  }
  function hideOverlays() {
    els.resultOverlay.hidden = true;
    state.overlay = null;
  }
  function showOverlay(id) {
    hideOverlays();
    els[id].hidden = false;
    state.overlay = id;
  }

  /* ------------------------------------------------------------ 판 그리기 */
  function buildBoard() {
    els.board.innerHTML = '';
    rowEls = [];
    for (var r = 0; r < 6; r++) {
      var row = document.createElement('div');
      row.className = 'row';
      row.dataset.row = String(r);
      var cells = document.createElement('div');
      cells.className = 'cells';
      var cellArr = [];
      for (var c = 0; c < 6; c++) {
        var cell = document.createElement('span');
        cell.className = 'cell';
        cell.dataset.c = String(c);
        cells.appendChild(cell);
        cellArr.push(cell);
      }
      var prev = document.createElement('span');
      prev.className = 'preview';
      prev.setAttribute('aria-label', '조합 미리보기');
      row.appendChild(cells);
      row.appendChild(prev);
      els.board.appendChild(row);
      rowEls.push({ row: row, cells: cellArr, preview: prev });
    }
  }

  function renderBoard(animRow) {
    for (var r = 0; r < 6; r++) {
      var R = rowEls[r], c;
      if (r < state.guesses.length) {
        var g = state.guesses[r], res = state.results[r];
        for (c = 0; c < 6; c++) {
          var cell = R.cells[c];
          cell.textContent = g[c] || '';
          cell.className = 'cell filled st-' + res[c] + (animRow === r ? ' flip' : '');
          cell.style.animationDelay = (animRow === r) ? (c * 50) + 'ms' : '';
        }
        R.preview.textContent = W.compose(g);
        R.preview.className = 'preview shown past';
      } else if (r === state.row && !state.over) {
        for (c = 0; c < 6; c++) {
          var ch = state.cur[c] || '';
          R.cells[c].textContent = ch;
          R.cells[c].className = 'cell' + (ch ? ' filled cur' : '');
          R.cells[c].style.animationDelay = '';
        }
        var p = W.compose(state.cur);
        R.preview.textContent = p;
        R.preview.className = 'preview' + (p ? ' shown' : '');
      } else {
        for (c = 0; c < 6; c++) {
          R.cells[c].textContent = '';
          R.cells[c].className = 'cell';
          R.cells[c].style.animationDelay = '';
        }
        R.preview.textContent = '';
        R.preview.className = 'preview';
      }
    }
    updateHud();
  }

  function shakeRow(r) {
    var R = rowEls[r];
    if (!R) return;
    R.row.classList.remove('shake');
    void R.row.offsetWidth;
    R.row.classList.add('shake');
    setTimeout(function () { R.row.classList.remove('shake'); }, 360);
  }

  /* ------------------------------------------------------------ 키보드 */
  function buildKeyboard() {
    els.keyboard.innerHTML = '';
    keyEls = [];
    KB_ROWS.forEach(function (row) {
      var rowEl = document.createElement('div');
      rowEl.className = 'kb-row';
      row.forEach(function (k) {
        var b = document.createElement('button');
        b.type = 'button';
        b.dataset.k = k;
        if (k === 'SHIFT') {
          b.className = 'key wide shift';
          b.textContent = '⇧';
          b.setAttribute('aria-label', '쌍자음 토글');
          b.setAttribute('aria-pressed', 'false');
        } else if (k === 'BACK') {
          b.className = 'key wide';
          b.textContent = '⌫';
          b.setAttribute('aria-label', '삭제');
        } else {
          b.className = 'key';
          b.textContent = k;
          b.setAttribute('aria-label', k);
        }
        b.addEventListener('click', function () { onKey(k); });
        rowEl.appendChild(b);
        keyEls.push(b);
      });
      els.keyboard.appendChild(rowEl);
    });
  }
  function emitJamo(k) { return state.shift ? (SHIFT_MAP[k] || k) : k; }
  function updateKeyboard() {
    var map = W.keyboardStatus(state.guesses, state.results);
    keyEls.forEach(function (b) {
      var k = b.dataset.k;
      if (k === 'SHIFT') {
        b.classList.toggle('on', state.shift);
        b.setAttribute('aria-pressed', state.shift ? 'true' : 'false');
        return;
      }
      if (k === 'BACK') return;
      var j = emitJamo(k);
      b.textContent = j;
      b.setAttribute('aria-label', j);
      b.className = 'key' + (map[j] ? ' st-' + map[j] : '');
    });
  }
  function onKey(k) {
    if (k === 'SHIFT') { state.shift = !state.shift; sfx.tap(); updateKeyboard(); return; }
    if (k === 'BACK') { backspace(); return; }
    pressKey(emitJamo(k));
  }
  function setShift(on) { state.shift = !!on; updateKeyboard(); }

  /* ------------------------------------------------------------ 입력 */
  function pressKey(j) {
    if (state.screen !== 'play' || state.over || state.busy) return;
    if (state.cur.length >= 6) { shakeRow(state.row); sfx.nope(); showToast('6칸이 가득 찼어요 · 입력하거나 지워 주세요'); return; }
    state.cur.push(j);
    sfx.key(); buzz(4);
    renderBoard();
    updateEnterBtn();
    saveState();
  }
  function backspace() {
    if (state.screen !== 'play' || state.over || state.busy) return;
    if (!state.cur.length) return;
    state.cur.pop();
    sfx.del();
    renderBoard();
    updateEnterBtn();
    saveState();
  }
  function updateEnterBtn() {
    els.btnEnter.classList.toggle('ready', state.cur.length === 6 && !state.over);
  }

  function submitGuess() {
    if (state.screen !== 'play' || state.over || state.busy) return;
    if (state.cur.length < 6) {
      shakeRow(state.row); sfx.nope();
      showToast('6칸을 모두 채워 주세요 · 지금 ' + state.cur.length + '칸');
      return;
    }
    var g = state.cur.slice();
    if (state.cfg.hard) {
      var h = W.hardModeOk(state.guesses, state.results, g);
      if (!h.ok) {
        shakeRow(state.row); sfx.nope();
        showToast(h.why === 'pos' ? ('어려움 규칙: ' + (h.i + 1) + '번째 칸은 ' + h.jamo + ' 그대로!') : ('어려움 규칙: ' + h.jamo + ' 자모를 꼭 넣어야 해요'));
        return;
      }
    }
    var res = W.judge(state.answerJ, g);
    var r = state.guesses.length;
    state.guesses.push(g);
    state.results.push(res);
    state.cur = [];
    state.row = r + 1;
    state.busy = true;
    renderBoard(r);
    updateKeyboard();
    updateEnterBtn();
    sfx.reveal();
    setTimeout(function () {
      state.busy = false;
      finishTurn();
    }, 6 * 50 + 320);
  }

  function finishTurn() {
    var last = state.results[state.results.length - 1];
    var solved = W.isWin(last);
    var tries = state.guesses.length;
    if (solved) { state.won = true; state.over = true; }
    else if (tries >= 6) { state.won = false; state.over = true; }
    renderBoard();
    if (state.over) {
      recordStats(state.won, tries);
      if (state.mode === 'daily') {
        writeJSON(LS.daily, { date: state.date, word: state.word.w, guesses: state.guesses, results: state.results, won: state.won, tries: tries });
        state.daily = readJSON(LS.daily, null);
      }
      clearSave(state.mode);
      if (state.won) { sfx.win(); buzz([10, 40, 12]); } else { sfx.lose(); buzz(30); }
      showResult();
    } else {
      saveState();
    }
  }

  function recordStats(won, tries) {
    var st = state.stats || defaultStats();
    st.played += 1;
    if (won) {
      st.wins += 1; st.streak += 1;
      if (st.streak > st.maxStreak) st.maxStreak = st.streak;
      st.dist[tries - 1] = (st.dist[tries - 1] || 0) + 1;
    } else {
      st.streak = 0;
    }
    state.stats = st;
    writeJSON(LS.stats, st);
  }

  /* ------------------------------------------------------------ HUD · 안내 줄 */
  function winRate(st) { return st.played ? Math.round(st.wins / st.played * 100) : 0; }

  function updateHud() {
    if (!state.cfg) return;
    els.hudTry.textContent = String(state.over ? state.guesses.length : Math.min(state.guesses.length + 1, 6));
    els.hudMode.textContent = state.cfg.short;
    els.btnHint.hidden = !state.cfg.hint;
    els.btnHint.disabled = state.hintUsed || state.over || state.busy;
    els.btnContrast.setAttribute('aria-pressed', state.contrast ? 'true' : 'false');
    els.btnContrast.classList.toggle('is-on', state.contrast);
  }

  function updateHintLine() {
    var cfg = state.cfg; if (!cfg) return;
    els.hintLine.classList.remove('is-hint');
    if (cfg.hint) {
      if (state.hintUsed) {
        els.hintLine.textContent = '💡 힌트: ' + W.hintFor(state.word.w) + ' — 초성과 모음이에요';
        els.hintLine.classList.add('is-hint');
      } else {
        els.hintLine.textContent = '💡 힌트 버튼을 누르면 두 글자의 초성·모음을 알려 줘요 (1회)';
      }
    } else if (cfg.hard) {
      els.hintLine.textContent = '🔥 어려움 규칙: 초록·노랑 힌트를 다음 줄에 꼭 포함!';
    } else if (state.mode === 'daily') {
      els.hintLine.textContent = '📅 오늘의 단어 — 같은 날 모두 같은 낱말 · 매일 자정 새 단어';
    } else {
      els.hintLine.textContent = '두 글자 낱말을 자모 6칸으로! 오른쪽에 조합된 글자가 보여요';
    }
  }

  function useHint() {
    if (!state.cfg || !state.cfg.hint || state.hintUsed || state.over || state.busy) return false;
    state.hintUsed = true;
    sfx.hint();
    updateHintLine();
    updateHud();
    showToast('💡 힌트 1회 사용!');
    saveState();
    return true;
  }

  /* ------------------------------------------------------------ 결과 · 통계 */
  function emojiSet() { return state.contrast ? W.EMOJI.contrast : W.EMOJI.normal; }
  function shareLines() {
    var set = emojiSet();
    return state.results.map(function (r) { return r.map(function (st) { return set[st]; }).join(''); }).join('\n');
  }

  function renderDist(st, hiTry) {
    els.resDist.innerHTML = '';
    var max = 1;
    for (var i = 0; i < 6; i++) max = Math.max(max, st.dist[i] || 0);
    for (i = 0; i < 6; i++) {
      var v = st.dist[i] || 0;
      var row = document.createElement('div');
      row.className = 'dist-row' + ((i + 1) === hiTry ? ' hi' : '');
      var dn = document.createElement('span'); dn.className = 'dn'; dn.textContent = String(i + 1);
      var wrap = document.createElement('span'); wrap.className = 'dist-bar-wrap';
      var bar = document.createElement('span'); bar.className = 'dist-bar';
      bar.style.display = 'block'; bar.style.width = Math.max(v ? 4 : 0, Math.round(v / max * 100)) + '%';
      wrap.appendChild(bar);
      var dc = document.createElement('span'); dc.className = 'dc'; dc.textContent = String(v);
      row.appendChild(dn); row.appendChild(wrap); row.appendChild(dc);
      els.resDist.appendChild(row);
    }
  }

  function showResult() {
    var st = state.stats || defaultStats();
    var tries = state.guesses.length;
    els.resEmoji.textContent = state.won ? (tries <= 2 ? '🏆' : tries <= 4 ? '🎉' : '✨') : '😢';
    els.resTitle.textContent = state.won ? (tries === 1 ? '한 번에 정답!' : tries + '번 만에 정답!') : '아쉬워요!';
    els.resSub.textContent = state.cfg.label + (state.date ? ' · ' + state.date : '');
    els.resAnswer.innerHTML = '';
    var b = document.createElement('b'); b.textContent = state.word.w;
    var sp = document.createElement('span'); sp.textContent = state.word.m || '';
    els.resAnswer.appendChild(b); els.resAnswer.appendChild(sp);
    els.resBoard.textContent = shareLines();
    els.resDetail.innerHTML = '플레이 <b>' + st.played + '</b>판 · 승률 <b>' + winRate(st) + '%</b> · 연속 정답 <b>' + st.streak + '</b> (최고 ' + st.maxStreak + ')';
    renderDist(st, state.won ? tries : -1);
    els.btnNext.hidden = !state.cfg.practice;
    els.btnRetry.hidden = state.mode === 'daily';
    showOverlay('resultOverlay');
    updateHud();

    // 🏆 랭킹 (ranking.js) — k-wordle · 정답까지 걸린 시도 (적을수록 좋다)
    try {
      if (window.PlayRanking && state.won && tries > 0) {
        PlayRanking.result('k-wordle', tries, { into: document.querySelector('#resultOverlay .result-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }

  function copyFallback(txt) {
    try {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-999px'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  function copyText(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(txt).then(function () { return true; }).catch(function () { return copyFallback(txt); });
    }
    return Promise.resolve(copyFallback(txt));
  }
  function doShare() {
    if (!state.cfg || !state.word) return;
    var txt = W.shareText({
      modeLabel: state.cfg.label, date: state.date, results: state.results,
      won: state.won, tries: state.guesses.length, contrast: state.contrast
    });
    copyText(txt).then(function (ok) {
      showToast(ok ? '📋 도전장을 복사했어요! 붙여넣기 해 보세요' : '복사가 안 됐어요. 길게 눌러 복사해 주세요');
    });
  }

  /* ------------------------------------------------------------ 모드 시작 */
  function enterPlay() {
    showScreen('play');
    renderBoard();
    updateKeyboard();
    updateHintLine();
    updateEnterBtn();
    updateHud();
  }

  function startMode(mode) {
    hideOverlays();
    state.mode = mode;
    state.cfg = MODE_CFG[mode];
    state.busy = false;
    state.shift = false;
    state.date = (mode === 'daily') ? W.kstDateStr() : null;
    if (mode === 'daily') {
      var rec = readJSON(LS.daily, null);
      if (rec && rec.date === state.date) {
        state.word = findWord(rec.word) || { w: rec.word, m: '' };
        state.answerJ = W.decompose(state.word.w);
        state.guesses = rec.guesses || []; state.results = rec.results || []; state.cur = [];
        state.row = state.guesses.length; state.won = !!rec.won; state.over = true; state.hintUsed = false;
        showScreen('play');
        renderBoard(); updateKeyboard(); updateHintLine(); updateEnterBtn();
        showResult();
        return;
      }
      var sv = getSave('daily');
      if (sv && sv.date === state.date && findWord(sv.word)) restoreFrom(sv);
      else { state.word = W.dailyWord(state.date); clearBoard(); }
    } else {
      var s2 = getSave(mode);
      if (s2 && findWord(s2.word)) restoreFrom(s2);
      else { state.word = pickRandom(); clearBoard(); }
    }
    state.answerJ = W.decompose(state.word.w);
    enterPlay();
    saveState();
  }

  function nextPractice() {
    if (!state.cfg || !state.cfg.practice) return;
    hideOverlays();
    state.word = pickRandom();
    state.answerJ = W.decompose(state.word.w);
    clearBoard();
    state.busy = false; state.shift = false;
    renderBoard(); updateKeyboard(); updateHintLine(); updateEnterBtn();
    saveState();
  }

  function backToHome() {
    hideOverlays();
    state.busy = false;
    showScreen('home');
    renderHome();
  }

  /* ------------------------------------------------------------ 설정 · 홈 */
  function saveSettings() { writeJSON(LS.set, { mute: state.mute, contrast: state.contrast }); }
  function updateMuteUi() {
    var icon = state.mute ? '🔇' : '🔊';
    els.btnMuteHome.textContent = icon;
    els.btnMuteHome.setAttribute('aria-pressed', state.mute ? 'false' : 'true');
    els.btnMutePlay.textContent = icon;
    els.btnMutePlay.setAttribute('aria-pressed', state.mute ? 'false' : 'true');
  }
  function toggleMute() {
    state.mute = !state.mute;
    saveSettings(); updateMuteUi();
    if (!state.mute) sfx.tap();
  }
  function setContrast(on) {
    state.contrast = !!on;
    els.app.classList.toggle('hc', state.contrast);
    els.chkContrast.checked = state.contrast;
    els.btnContrast.setAttribute('aria-pressed', state.contrast ? 'true' : 'false');
    els.btnContrast.classList.toggle('is-on', state.contrast);
    saveSettings();
    if (state.screen === 'play' && state.cfg) {
      renderBoard();
      if (state.over) els.resBoard.textContent = shareLines();
    }
  }

  function renderHome() {
    var today = W.kstDateStr();
    els.dailyDate.textContent = fmtKoreanDate(today) + ' · 같은 단어';
    var rec = state.daily;
    var svD = getSave('daily');
    if (rec && rec.date === today) {
      els.bestDaily.textContent = (rec.won ? '오늘 완료 ✓ ' : '오늘 도전 완료 · ') + rec.tries + '/6';
    } else if (svD && svD.date === today && (svD.guesses || []).length) {
      els.bestDaily.textContent = '오늘 ' + svD.guesses.length + '줄 시도 중 — 이어서!';
    } else {
      els.bestDaily.textContent = '오늘 기록 없음';
    }
    var st = state.stats || defaultStats();
    els.bestEasy.textContent = st.played ? ('플레이 ' + st.played + ' · 승률 ' + winRate(st) + '%') : '아직 기록 없음';
    els.bestPractice.textContent = st.played ? ('연속 정답 ' + st.streak + ' · 최고 ' + st.maxStreak) : '아직 기록 없음';
    els.bestHard.textContent = st.played ? ('플레이 ' + st.played + '판') : '아직 기록 없음';

    var saves = readJSON(LS.save, {}) || {};
    var order = ['daily', 'easy', 'practice', 'hard'];
    var cand = null;
    for (var i = 0; i < order.length; i++) {
      var md = order[i], s = saves[md];
      if (!s || !s.word) continue;
      if (md === 'daily' && (s.date !== today || (rec && rec.date === today))) continue;
      if (!(s.guesses && s.guesses.length) && !(s.cur && s.cur.length)) continue;
      cand = { mode: md, s: s };
      break;
    }
    if (cand) {
      state.resumeMode = cand.mode;
      els.btnResume.hidden = false;
      els.resumeInfo.textContent = MODE_CFG[cand.mode].label + ' · ' + (cand.s.guesses || []).length + '줄 시도함';
    } else {
      state.resumeMode = null;
      els.btnResume.hidden = true;
    }
  }

  /* ------------------------------------------------------------ 이벤트 */
  function bind() {
    document.querySelectorAll('.mode-btn').forEach(function (b) {
      b.addEventListener('click', function () { sfx.tap(); startMode(b.dataset.mode); });
    });
    els.btnResume.addEventListener('click', function () {
      sfx.tap();
      if (state.resumeMode) startMode(state.resumeMode);
    });
    els.btnMuteHome.addEventListener('click', toggleMute);
    els.btnMutePlay.addEventListener('click', toggleMute);
    els.chkContrast.addEventListener('change', function () { setContrast(els.chkContrast.checked); if (state.contrast) { sfx.tap(); } });
    els.btnContrast.addEventListener('click', function () { sfx.tap(); setContrast(!state.contrast); });
    els.btnHint.addEventListener('click', useHint);
    els.btnBackHome.addEventListener('click', function () { sfx.tap(); backToHome(); });
    els.btnEnter.addEventListener('click', function () { submitGuess(); });
    els.btnShare.addEventListener('click', doShare);
    els.btnNext.addEventListener('click', function () { sfx.tap(); nextPractice(); });
    els.btnRetry.addEventListener('click', function () { sfx.tap(); startMode(state.mode); });
    els.btnModalHome.addEventListener('click', function () { sfx.tap(); backToHome(); });
    els.resultOverlay.addEventListener('click', function (e) { /* 배경 탭으로는 닫지 않음 (결과 유지) */ });

    window.addEventListener('keydown', function (e) {
      if (state.screen !== 'play') return;
      if (state.overlay) {
        if (e.code === 'Escape') hideOverlays();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); submitGuess(); return; }
      if (e.code === 'Backspace') { e.preventDefault(); backspace(); return; }
      if (e.key === 'Shift') { return; }
      var base = CODE_MAP[e.code];
      if (base) {
        e.preventDefault();
        var j = e.shiftKey ? (SHIFT_MAP[base] || base) : base;
        pressKey(j);
      }
    });

    window.addEventListener('resize', function () { /* 셀 크기는 CSS 로 자동 */ });
  }

  function init() {
    ['app', 'screenHome', 'screenPlay', 'board', 'keyboard', 'btnEnter', 'hudTry', 'hudMode', 'btnHint', 'btnContrast', 'btnBackHome',
      'hintLine', 'resultOverlay', 'resEmoji', 'resTitle', 'resSub', 'resAnswer', 'resBoard', 'resDetail', 'resDist',
      'btnShare', 'btnNext', 'btnRetry', 'btnModalHome', 'resHomeLink', 'toast',
      'btnMuteHome', 'btnMutePlay', 'btnResume', 'resumeInfo', 'dailyDate', 'bestDaily', 'bestEasy', 'bestPractice', 'bestHard', 'chkContrast'
    ].forEach(function (id) { els[id] = $(id); });

    state.stats = readJSON(LS.stats, null) || defaultStats();
    state.daily = readJSON(LS.daily, null) || null;
    var st = readJSON(LS.set, {}) || {};
    state.mute = !!st.mute;
    state.contrast = !!st.contrast;

    buildBoard();
    buildKeyboard();
    bind();
    updateMuteUi();
    setContrast(state.contrast);
    showScreen('home');
    renderHome();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* ------------------------------------------------------------ QA 훅 */
  window.__kw = {
    engine: W,
    info: function () {
      return {
        screen: state.screen, mode: state.mode, overlay: state.overlay, busy: state.busy,
        contrast: state.contrast, mute: state.mute, shift: state.shift,
        word: state.word ? state.word.w : null, meaning: state.word ? state.word.m : null,
        answerJ: state.answerJ.slice(), guesses: state.guesses.map(function (g) { return g.slice(); }),
        results: state.results.map(function (r) { return r.slice(); }), cur: state.cur.slice(),
        row: state.row, over: state.over, won: state.won, hintUsed: state.hintUsed, date: state.date,
        stats: JSON.parse(JSON.stringify(state.stats)), daily: state.daily, resumeMode: state.resumeMode,
        day: W.kstDateStr(), hint: els.hintLine.textContent, tryTxt: els.hudTry.textContent
      };
    },
    start: startMode,
    press: pressKey,
    backspace: backspace,
    submit: submitGuess,
    setShift: setShift,
    hint: useHint,
    home: backToHome,
    hideOverlays: hideOverlays,
    share: doShare,
    nextWord: nextPractice,
    preview: function () { return W.compose(state.cur); },
    setWord: function (w) {
      var it = findWord(w); if (!it) return false;
      hideOverlays();
      state.word = it; state.answerJ = W.decompose(w);
      clearBoard(); state.busy = false;
      renderBoard(); updateKeyboard(); updateHintLine(); updateEnterBtn();
      saveState();
      return true;
    },
    type: function (str) { state.cur = Array.from(str); renderBoard(); updateEnterBtn(); saveState(); }
  };
})();
