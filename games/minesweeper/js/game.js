/* =====================================================================
   지뢰찾기 (/games/minesweeper/) — 화면 · 터치(탭·길게 누르기·코드) · 저장 · 소리 · QA 훅
   window.MinesweeperEngine 규칙 엔진 위에 클레이 타일 DOM 판 · 발굴/깃발 모드 ·
   길게 눌러 깃발(320ms) · 코드(Chording) · 힌트 · 자동 저장/이어하기 · 도전장 공유
   ===================================================================== */
(function () {
  'use strict';
  const E = window.MinesweeperEngine;
  const $ = (id) => document.getElementById(id);

  const K_SAVE = 'cb.minesweeper.save.v1';
  const K_BEST = 'cb.minesweeper.best.v1';
  const K_MUTE = 'cb.minesweeper.mute.v1';
  const LONG_MS = 320;
  const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const BEST_KEYS = ['beginner', 'intermediate', 'expert'];

  const ui = {
    screen: 'home', key: null, cfg: null, ms: null,
    seed: 0, dateStr: null, mode: 'dig',
    elapsed: 0, running: false, hintsLeft: 0, hintCell: -1,
    muted: false, tick: null,
  };
  let best = {};
  let cells = [];
  let toastTimer = null, msgTimer = null;
  const press = { idx: -1, timer: null, x: 0, y: 0, fired: false, active: false };
  let suppressClick = false;

  // ---------------- 저장소 ----------------
  function lsGet(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function lsJson(k, d) { try { const v = lsGet(k, ''); return v ? JSON.parse(v) : d; } catch (e) { return d; } }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
  }
  function kstDateLabel(dateStr) {
    const p = dateStr.split('-').map(Number);
    const wd = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
    return p[1] + '월 ' + p[2] + '일 ' + WEEKDAYS[wd] + '요일';
  }
  function buzz(pattern) { try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {} }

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
      if (ui.muted) return;
      const c = ac();
      if (!c) return;
      try {
        const t = c.currentTime + (when || 0);
        const o = c.createOscillator(), g = c.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, t);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(gain || 0.05, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(c.destination);
        o.start(t); o.stop(t + dur + 0.04);
      } catch (e) {}
    }
    function noise(dur, gain, cutoff) {
      if (ui.muted) return;
      const c = ac();
      if (!c) return;
      try {
        const len = Math.max(1, Math.floor(c.sampleRate * dur));
        const buf = c.createBuffer(1, len, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = c.createBufferSource(); src.buffer = buf;
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff || 800;
        const g = c.createGain();
        g.gain.setValueAtTime(gain, c.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
        src.connect(f); f.connect(g); g.connect(c.destination);
        src.start();
      } catch (e) {}
    }
    return {
      unlock() { ac(); },
      tap() { tone(560, 0.05, 'sine', 0.04); },
      tick() { tone(520, 0.06, 'sine', 0.05); },
      cascade(n) {
        const k = Math.max(1, Math.min(7, n || 1));
        for (let i = 0; i < k; i++) tone(440 + i * 58, 0.055, 'triangle', 0.038, i * 0.034);
      },
      flag() { tone(680, 0.08, 'triangle', 0.07, 0, 940); },
      q() { tone(500, 0.07, 'triangle', 0.05, 0, 620); },
      unflag() { tone(600, 0.06, 'triangle', 0.045, 0, 400); },
      short() { tone(280, 0.09, 'sine', 0.05, 0, 220); },
      hint() { tone(660, 0.1, 'sine', 0.055); tone(880, 0.1, 'sine', 0.05, 0.08); tone(1175, 0.16, 'sine', 0.045, 0.16); },
      win() { [523, 659, 784, 1047, 1319].forEach((f, i) => { tone(f, 0.2, 'sine', 0.075, i * 0.1); tone(f * 2, 0.14, 'triangle', 0.02, i * 0.1); }); },
      boom() { noise(0.42, 0.22, 620); tone(150, 0.42, 'sawtooth', 0.14, 0, 38); tone(70, 0.3, 'triangle', 0.1, 0.02, 32); },
    };
  })();

  // ---------------- DOM ----------------
  const app = $('app');
  const screenHome = $('screenHome'), screenPlay = $('screenPlay');
  const resultOverlay = $('resultOverlay');
  const boardEl = $('board'), boardWrap = $('boardWrap');
  const toastEl = $('toast'), msgEl = $('msgLine');
  const modePill = $('modePill');
  const faceBtn = $('btnFace');
  const timerText = $('timerText');

  function buildCells() {
    const ms = ui.ms;
    boardEl.innerHTML = '';
    cells = [];
    const total = ms.rows * ms.cols;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < total; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cell';
      b.dataset.idx = String(i);
      b.setAttribute('role', 'gridcell');
      frag.appendChild(b);
      cells.push({ el: b, sig: '', html: '' });
    }
    boardEl.appendChild(frag);
  }

  function fitBoard() {
    const ms = ui.ms;
    if (!ms || ui.screen !== 'play') return;
    const cols = ms.cols, rows = ms.rows;
    const wrapW = boardWrap.clientWidth, wrapH = boardWrap.clientHeight;
    if (!wrapW || !wrapH) return;
    const gap = cols >= 14 ? 1 : (cols >= 12 ? 1.5 : 2.5);
    const pad = cols >= 14 ? 4 : 5;
    const availW = wrapW - 4, availH = wrapH - 4;
    const cw = (availW - 2 * pad - (cols - 1) * gap) / cols;
    const ch = (availH - 2 * pad - (rows - 1) * gap) / rows;
    let cell = Math.min(cw, ch);
    cell = Math.max(14, Math.floor(cell * 2) / 2);
    boardEl.style.setProperty('--cols', String(cols));
    boardEl.style.setProperty('--cell', cell + 'px');
    boardEl.style.setProperty('--gap', gap + 'px');
    boardEl.style.setProperty('--pad', pad + 'px');
  }

  // ---------------- 메시지 · 토스트 · 얼굴 ----------------
  function setMsg(text, tone) {
    msgEl.textContent = text || '';
    msgEl.classList.toggle('is-soft', tone === 'soft');
    msgEl.classList.toggle('is-warn', tone === 'warn');
    if (msgTimer) { clearTimeout(msgTimer); msgTimer = null; }
    if (tone === 'temp') {
      // 잠시 보여 주고 기본(판 종류) 안내로 복귀
      msgEl.classList.remove('is-soft', 'is-warn');
      msgEl.classList.add('is-soft');
      msgTimer = setTimeout(function () {
        msgTimer = null;
        if (ui.ms && ui.screen === 'play') applyTrustMsg();
      }, 2200);
    }
  }
  function applyTrustMsg() {
    if (!ui.ms) return;
    if (!ui.ms.started) {
      setMsg(ui.key === 'daily' ? kstDateLabel(ui.dateStr) + ' 오늘의 판 — 첫 칸을 눌러 시작!' : '첫 칸을 누르면 주변 3×3은 안전해요', 'soft');
    } else if (ui.ms.noGuess) {
      setMsg('🧠 추측 없는 판 — 논리만으로 끝까지 풀려요');
    } else {
      setMsg('🛡️ 첫 클릭 안전판 — 첫 칸과 주변 8칸은 지뢰가 없어요', 'soft');
    }
  }
  function showToast(text, ms) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, ms || 1700);
  }
  function setFace(e) {
    if (faceBtn.textContent !== e) faceBtn.textContent = e;
  }
  function pulseCell(idx) {
    const c = cells[idx];
    if (!c) return;
    c.el.classList.remove('pulse');
    void c.el.offsetWidth;
    c.el.classList.add('pulse');
    setTimeout(function () { if (cells[idx]) cells[idx].el.classList.remove('pulse'); }, 520);
  }
  function shakeCell(idx) {
    const c = cells[idx];
    if (!c) return;
    c.el.classList.remove('shake');
    void c.el.offsetWidth;
    c.el.classList.add('shake');
    setTimeout(function () { if (cells[idx]) cells[idx].el.classList.remove('shake'); }, 280);
  }

  // ---------------- 렌더 ----------------
  function render() {
    const ms = ui.ms;
    if (!ms || ui.screen !== 'play') return;
    const over = ms.over, won = ms.won, started = ms.started;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const el = c.el;
      let cls = 'cell', icon = '', text = '';
      if (!started) {
        cls = 'cell';
      } else if (ms.revealed[i]) {
        if (ms.mine[i]) {
          cls = 'cell open boom';
          icon = 'mine';
        } else {
          cls = 'cell open' + (ms.adj[i] ? ' n' + ms.adj[i] : '');
          text = ms.adj[i] ? String(ms.adj[i]) : '';
        }
      } else if (over && !won) {
        if (ms.mine[i] && ms.flags[i] !== 1) { cls = 'cell open shown-mine'; icon = 'mine'; }
        else if (ms.flags[i] === 1 && !ms.mine[i]) { cls = 'cell flag wrong-flag'; icon = 'flag'; }
        else if (ms.flags[i] === 1) { cls = 'cell flag'; icon = 'flag'; }
        else if (ms.flags[i] === 2) { cls = 'cell q'; icon = 'q'; }
      } else if (won && ms.flags[i] === 1) {
        cls = 'cell flag win-flag'; icon = 'flag';
      } else if (ms.flags[i] === 1) {
        cls = 'cell flag'; icon = 'flag';
      } else if (ms.flags[i] === 2) {
        cls = 'cell q'; icon = 'q';
      }
      if (ui.hintCell === i && !ms.revealed[i] && !over) cls += ' hint';
      const html = icon ? '<svg aria-hidden="true"><use href="#i-' + icon + '"/></svg>' : text;
      const sig = cls + '|' + html;
      if (sig !== c.sig) {
        c.sig = sig;
        el.className = cls;
        if (html !== c.html) { c.html = html; el.innerHTML = html; }
      }
    }
    // HUD
    const remain = started ? E.remainingMines(ms) : ms.mines;
    $('mineLeft').textContent = String(remain);
    $('mineCounter').classList.toggle('is-low', started && remain < 0);
    timerText.textContent = fmtTime(ui.elapsed);
    const bh = $('btnHint');
    $('hintCount').textContent = String(ui.hintsLeft);
    bh.disabled = (!started && false) || ui.hintsLeft <= 0 || over;
    const bd = $('btnDig'), bf = $('btnFlag');
    bd.classList.toggle('is-on', ui.mode === 'dig');
    bf.classList.toggle('is-on', ui.mode === 'flag');
    bd.setAttribute('aria-pressed', String(ui.mode === 'dig'));
    bf.setAttribute('aria-pressed', String(ui.mode === 'flag'));
  }

  // ---------------- 화면 전환 · 홈 ----------------
  function refreshHome() {
    const today = E.kstDateStr();
    $('dailyDate').textContent = kstDateLabel(today) + ' · 10×10 · 지뢰 14 · 매일 자정 새 판';
    for (const k of BEST_KEYS) {
      const el = $('best' + k.charAt(0).toUpperCase() + k.slice(1));
      if (el) el.textContent = best[k] ? '🏆 최고 ' + fmtTime(best[k].time) : '';
    }
    const sv = loadSave();
    const btnResume = $('btnResume');
    if (sv) {
      const c = E.CONFIGS[sv.key];
      btnResume.hidden = false;
      $('resumeInfo').textContent = (sv.key === 'daily' ? '오늘의 판' : c.label) + ' · ' + fmtTime(sv.elapsed) +
        ' · 연 칸 ' + sv.state.revealedCount + ' · 남은 지뢰 ' + E.remainingMines(E.deserialize(sv.state));
    } else btnResume.hidden = true;
  }
  function switchScreen(name) {
    ui.screen = name;
    app.dataset.screen = name;
    screenHome.hidden = name !== 'home';
    screenPlay.hidden = name !== 'play';
    if (name === 'home') { stopTimer(); refreshHome(); }
  }

  // ---------------- 시작 / 이어하기 / 저장 ----------------
  function startGame(key) {
    if (!E.CONFIGS[key]) key = 'beginner';
    Snd.unlock();
    ui.key = key;
    ui.cfg = E.CONFIGS[key];
    ui.ms = E.createState(ui.cfg);
    ui.dateStr = key === 'daily' ? E.kstDateStr() : null;
    ui.seed = key === 'daily' ? E.dailySeed(ui.dateStr) : E.randomSeed();
    ui.mode = 'dig';
    ui.elapsed = 0;
    ui.running = false;
    ui.hintsLeft = ui.cfg.hints;
    ui.hintCell = -1;
    stopTimer();
    resultOverlay.hidden = true;
    modePill.textContent = key === 'daily' ? '오늘의 판' : ui.cfg.label;
    buildCells();
    switchScreen('play');
    fitBoard();
    setFace('😊');
    applyTrustMsg();
    render();
    save();
    requestAnimationFrame(fitBoard);
  }

  function loadSave() {
    const sv = lsJson(K_SAVE, null);
    if (!sv || sv.v !== 1 || !sv.state || !E.CONFIGS[sv.key]) return null;
    if (sv.key === 'daily' && sv.dateStr !== E.kstDateStr()) { lsDel(K_SAVE); return null; }
    if (sv.state.over || !sv.state.started) { lsDel(K_SAVE); return null; }
    return sv;
  }
  function resumeGame() {
    const sv = loadSave();
    if (!sv) { refreshHome(); return; }
    Snd.unlock();
    ui.key = sv.key;
    ui.cfg = E.CONFIGS[sv.key];
    ui.ms = E.deserialize(sv.state);
    ui.seed = sv.seed >>> 0;
    ui.dateStr = sv.dateStr || null;
    ui.elapsed = sv.elapsed || 0;
    ui.hintsLeft = sv.hintsLeft === undefined ? ui.cfg.hints : sv.hintsLeft;
    ui.mode = sv.mode === 'flag' ? 'flag' : 'dig';
    ui.hintCell = -1;
    ui.running = !ui.ms.over;
    resultOverlay.hidden = true;
    modePill.textContent = ui.key === 'daily' ? '오늘의 판' : ui.cfg.label;
    buildCells();
    switchScreen('play');
    fitBoard();
    setFace('😊');
    applyTrustMsg();
    render();
    startTimer();
    requestAnimationFrame(fitBoard);
  }
  function save() {
    if (!ui.ms || !ui.ms.started || ui.ms.over) { lsDel(K_SAVE); return; }
    lsSet(K_SAVE, JSON.stringify({
      v: 1, key: ui.key, seed: ui.seed, dateStr: ui.dateStr, elapsed: ui.elapsed,
      hintsLeft: ui.hintsLeft, mode: ui.mode, state: E.serialize(ui.ms),
    }));
  }

  // ---------------- 타이머 ----------------
  function stopTimer() { if (ui.tick) { clearInterval(ui.tick); ui.tick = null; } }
  function startTimer() {
    stopTimer();
    ui.tick = setInterval(function () {
      if (ui.running && ui.ms && !ui.ms.over) {
        ui.elapsed++;
        timerText.textContent = fmtTime(ui.elapsed);
        if (ui.elapsed % 5 === 0) save();
      }
    }, 1000);
  }

  // ---------------- 게임 동작 ----------------
  function firstTap(idx) {
    const cfg = ui.cfg;
    ui.ms = E.startGame(cfg, idx, ui.seed);
    ui.running = true;
    ui.elapsed = 0;
    Snd.cascade(Math.min(7, ui.ms.revealedCount));
    setFace('😊');
    applyTrustMsg();
    startTimer();
    render();
    save();
    if (ui.ms.won) finishGame(true);
  }

  function revealAt(idx) {
    const ms = ui.ms;
    const r = E.reveal(ms, idx);
    if (!r.ok) return;
    if (ui.hintCell === idx) ui.hintCell = -1;
    if (r.boom) {
      Snd.boom(); buzz([60, 40, 90]);
      shakeCell(idx);
      finishGame(false);
      return;
    }
    if (r.win) { Snd.win(); finishGame(true); return; }
    if (r.opened > 1) Snd.cascade(r.opened); else Snd.tick();
    render(); save();
  }

  function toggleFlagAt(idx) {
    const ms = ui.ms;
    if (!ms) return;
    const r = E.toggleFlag(ms, idx);
    if (!r.ok) {
      if (r.reason === 'not-started') showToast('첫 칸을 먼저 눌러 주세요 — 첫 칸은 항상 안전해요');
      else if (r.flag !== undefined) pulseCell(idx);
      return;
    }
    buzz(25);
    if (r.flag === 1) {
      Snd.flag();
      setMsg('🚩 깃발 ' + E.countFlags(ms) + '개 — 열린 숫자를 탭하면 주변을 한꺼번에 열어요', 'temp');
    } else if (r.flag === 2) {
      Snd.q();
      setMsg('❓ 물음표 — 지뢰 개수에는 세지 않아요', 'temp');
    } else {
      Snd.unflag();
      if (msgTimer) { clearTimeout(msgTimer); msgTimer = null; }
      applyTrustMsg();
    }
    if (ui.hintCell === idx) ui.hintCell = -1;
    render(); save();
  }

  function chordAt(idx) {
    const ms = ui.ms;
    if (!ms || !ms.started) return;
    const r = E.chord(ms, idx);
    if (!r.ok) {
      if (r.reason === 'short') {
        pulseCell(idx); Snd.short();
        setMsg('깃발이 ' + r.need + '개 더 필요해요', 'temp');
      }
      return;
    }
    if (ui.hintCell >= 0 && ms.revealed[ui.hintCell]) ui.hintCell = -1;
    if (r.boom) {
      Snd.boom(); buzz([60, 40, 90]);
      finishGame(false);
      return;
    }
    if (r.win) { Snd.win(); finishGame(true); return; }
    Snd.cascade(Math.max(1, r.opened));
    render(); save();
  }

  function onCellTap(idx) {
    const ms = ui.ms;
    if (!ms || ms.over || !resultOverlay.hidden) return;
    if (!ms.started) { firstTap(idx); return; }
    if (ui.mode === 'flag') {
      if (!ms.revealed[idx]) toggleFlagAt(idx);
      else chordAt(idx);
      return;
    }
    if (ms.revealed[idx]) { chordAt(idx); return; }
    revealAt(idx);
  }

  function doHint() {
    const ms = ui.ms;
    if (!ms || ms.over) return;
    if (!ms.started) { showToast('첫 칸을 먼저 눌러 주세요 — 첫 칸은 항상 안전해요'); return; }
    if (ui.hintsLeft <= 0) { showToast('힌트를 모두 썼어요'); return; }
    const idx = E.findSafeHint(ms);
    if (idx < 0) { showToast('열 수 있는 안전한 칸이 없어요'); return; }
    ui.hintsLeft--;
    ui.hintCell = idx;
    Snd.hint();
    setMsg('💡 초록 테두리 칸은 100% 안전해요', 'temp');
    showToast('💡 초록 테두리 칸은 안전해요', 1700);
    render(); save();
  }

  function setMode(m) {
    if (m !== 'dig' && m !== 'flag') return;
    ui.mode = m;
    Snd.tap();
    render();
  }

  function finishGame(won) {
    const ms = ui.ms;
    ui.running = false;
    stopTimer();
    lsDel(K_SAVE);
    let newBest = false, prevBest = null;
    if (won) {
      setFace('😎');
      if (ui.key !== 'daily') {
        const k = ui.key;
        prevBest = best[k] ? best[k].time : null;
        if (prevBest === null || ui.elapsed < prevBest) {
          newBest = true;
          best[k] = { time: ui.elapsed, date: E.kstDateStr() };
          lsSet(K_BEST, JSON.stringify(best));
        }
      }
      setMsg(ui.ms.noGuess ? '🧠 추측 없는 판을 완성했어요!' : '🎉 완성!');
    } else {
      setFace('😵');
      setMsg('💥 지뢰를 밟았어요', 'warn');
    }
    render();
    showResult(won, newBest, prevBest);

    // 🏆 랭킹 (ranking.js) — minesweeper
    try {
      if (window.PlayRanking && won) {
        PlayRanking.result('minesweeper', ui.elapsed, { into: document.querySelector('#resultOverlay .result-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }

  function showResult(won, newBest, prevBest) {
    const ms = ui.ms;
    const label = ui.key === 'daily' ? '오늘의 판' : ui.cfg.label;
    $('resEmoji').textContent = won ? '🧹' : '💥';
    $('resEmoji').classList.toggle('spin', won);
    $('resTitle').textContent = won ? '완성!' : '펑!';
    $('resSub').textContent = won
      ? label + ' ' + ms.cols + '×' + ms.rows + ' · ' + fmtTime(ui.elapsed) + (newBest && ui.key !== 'daily' ? ' · 신기록!' : '')
      : label + ' ' + ms.cols + '×' + ms.rows + ' · 지뢰를 밟았어요';
    const rows = [];
    rows.push(['⏱ 시간', fmtTime(ui.elapsed), false]);
    if (won) {
      rows.push(['🧩 모드', label + ' ' + ms.cols + '×' + ms.rows + ' · 지뢰 ' + ms.mines, false]);
    } else {
      rows.push(['⛏ 연 칸', ms.revealedCount + ' / ' + (ms.rows * ms.cols - ms.mines) + '칸', false]);
    }
    rows.push(['💡 힌트 사용', (ui.cfg.hints - ui.hintsLeft) + '번', false]);
    rows.push(['🧠 판 종류', ms.noGuess ? '추측 없는 판' : '첫 클릭 안전판', false]);
    if (won && ui.key !== 'daily') {
      if (newBest) rows.push(['🏆 최고 기록', fmtTime(ui.elapsed) + ' (신기록!)', true]);
      else if (prevBest !== null) rows.push(['🏆 최고 기록', fmtTime(prevBest), false]);
    }
    $('resDetail').innerHTML = rows.map(function (r) {
      return '<div class="res-row' + (r[2] ? ' is-best' : '') + '"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>';
    }).join('');
    $('btnShare').hidden = !won;
    $('btnRetry').textContent = won ? '다시 하기' : '다시 도전';
    resultOverlay.hidden = false;
  }

  function shareText() {
    const ms = ui.ms;
    const label = ui.key === 'daily' ? '오늘의 판' : ui.cfg.label;
    return '💣 지뢰찾기 · ' + label + ' ' + ms.cols + '×' + ms.rows + ' · ' + fmtTime(ui.elapsed) + ' · 힌트 ' + (ui.cfg.hints - ui.hintsLeft) +
      '\nhttps://play.hancum.com/games/minesweeper/';
  }
  async function copyText(t) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(t); return true; }
    } catch (e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = t; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }
  async function shareChallenge() {
    const ok = await copyText(shareText());
    showToast(ok ? '📋 도전장을 복사했어요! 친구에게 붙여넣어 보내 보세요' : '복사가 안 됐어요 — 화면을 캡처해 보내 주세요', 2200);
  }

  function setMuted(m) {
    ui.muted = !!m;
    lsSet(K_MUTE, ui.muted ? '1' : '0');
    [$('btnMuteHome'), $('btnMutePlay')].forEach(function (b) {
      b.textContent = ui.muted ? '🔇' : '🔊';
      b.setAttribute('aria-pressed', String(!ui.muted));
    });
  }

  // ---------------- 포인터 (탭 · 길게 눌러 깃발 · 코드) ----------------
  function cancelPress() {
    if (press.timer) { clearTimeout(press.timer); press.timer = null; }
    if (press.idx >= 0 && cells[press.idx]) cells[press.idx].el.classList.remove('pressing');
    press.active = false;
  }
  function endPress() {
    if (!press.active) return;
    press.active = false;
    if (press.timer) { clearTimeout(press.timer); press.timer = null; }
    if (press.idx >= 0 && cells[press.idx]) cells[press.idx].el.classList.remove('pressing');
    const ms = ui.ms;
    if (ms && ms.over) setFace(ms.won ? '😎' : '😵'); else setFace('😊');
    if (press.fired) {
      suppressClick = true;
      setTimeout(function () { suppressClick = false; }, 450);
    }
  }

  function bind() {
    $('btnDaily').addEventListener('click', function () { startGame('daily'); });
    $('btnResume').addEventListener('click', resumeGame);
    Array.prototype.forEach.call(document.querySelectorAll('.diff-btn'), function (b) {
      b.addEventListener('click', function () { startGame(b.dataset.key); });
    });
    $('btnMuteHome').addEventListener('click', function () { setMuted(!ui.muted); });
    $('btnMutePlay').addEventListener('click', function () { setMuted(!ui.muted); });
    faceBtn.addEventListener('click', function () { startGame(ui.key || 'beginner'); });
    $('btnDig').addEventListener('click', function () { setMode('dig'); });
    $('btnFlag').addEventListener('click', function () { setMode('flag'); });
    $('btnHint').addEventListener('click', doHint);
    $('btnHome').addEventListener('click', function () {
      stopTimer();
      ui.running = false;
      switchScreen('home');
    });

    boardEl.addEventListener('pointerdown', function (e) {
      const cell = e.target.closest ? e.target.closest('.cell') : null;
      if (!cell) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const ms = ui.ms;
      if (!ms || ms.over || !resultOverlay.hidden) return;
      const idx = parseInt(cell.dataset.idx, 10);
      cancelPress();
      press.idx = idx; press.x = e.clientX; press.y = e.clientY; press.fired = false; press.active = true;
      cell.classList.add('pressing');
      setFace('😮');
      press.timer = setTimeout(function () {
        if (!press.active) return;
        press.fired = true;
        press.timer = null;
        if (cells[press.idx]) cells[press.idx].el.classList.remove('pressing');
        const m = ui.ms;
        if (!m || m.over) { setFace('😊'); return; }
        if (!m.started) { setFace('😊'); showToast('첫 칸을 먼저 눌러 주세요 — 첫 칸은 항상 안전해요'); return; }
        setFace('😊');
        if (!m.revealed[press.idx]) toggleFlagAt(press.idx);
      }, LONG_MS);
    });
    window.addEventListener('pointermove', function (e) {
      if (!press.active) return;
      const dx = e.clientX - press.x, dy = e.clientY - press.y;
      if (dx * dx + dy * dy > 144) { cancelPress(); setFace('😊'); }
    });
    window.addEventListener('pointerup', endPress);
    window.addEventListener('pointercancel', endPress);
    window.addEventListener('blur', function () { cancelPress(); });
    boardEl.addEventListener('click', function (e) {
      const cell = e.target.closest ? e.target.closest('.cell') : null;
      if (!cell) return;
      if (suppressClick) { suppressClick = false; return; }
      onCellTap(parseInt(cell.dataset.idx, 10));
    });
    boardEl.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    $('btnShare').addEventListener('click', shareChallenge);
    $('btnRetry').addEventListener('click', function () {
      resultOverlay.hidden = true;
      startGame(ui.key || 'beginner');
    });
    $('btnResultHome').addEventListener('click', function () {
      resultOverlay.hidden = true;
      stopTimer(); ui.running = false;
      switchScreen('home');
    });

    window.addEventListener('resize', function () { if (ui.screen === 'play') fitBoard(); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') save();
    });
    window.addEventListener('pagehide', function () { save(); });
  }

  // ---------------- QA 훅 ----------------
  window.__ms = {
    info: function () {
      const ms = ui.ms;
      return {
        screen: ui.screen, key: ui.key, mode: ui.mode,
        started: ms ? ms.started : false, over: ms ? ms.over : false, won: ms ? ms.won : false,
        elapsed: ui.elapsed, hintsLeft: ui.hintsLeft, hintsMax: ui.cfg ? ui.cfg.hints : 0,
        mineLeft: ms ? E.remainingMines(ms) : 0, flags: ms ? E.countFlags(ms) : 0,
        revealed: ms ? ms.revealedCount : 0, rows: ms ? ms.rows : 0, cols: ms ? ms.cols : 0, mines: ms ? ms.mines : 0,
        noGuess: ms ? ms.noGuess : false, attempts: ms ? ms.attempts : 0,
        face: faceBtn.textContent, muted: ui.muted, overlay: !resultOverlay.hidden, resTitle: $('resTitle').textContent,
        hintCell: ui.hintCell, msg: msgEl.textContent, seed: ui.seed, dateStr: ui.dateStr, overlayHidden: resultOverlay.hidden,
      };
    },
    state: function () { return ui.ms ? E.serialize(ui.ms) : null; },
    start: startGame, resume: resumeGame, tap: onCellTap, flag: toggleFlagAt, chord: chordAt, hint: doHint, setMode: setMode,
    // QA 전용: 첫 클릭 전에 시드를 고정해 결정적인 판으로 검증
    startSeed: function (key, seed) { startGame(key); ui.seed = seed >>> 0; save(); return ui.seed; },
    hiddenSafe: function () {
      const ms = ui.ms; if (!ms || !ms.started) return [];
      const out = [];
      for (let i = 0; i < ms.rows * ms.cols; i++) if (!ms.revealed[i] && !ms.mine[i]) out.push(i);
      return out;
    },
    hiddenMines: function () {
      const ms = ui.ms; if (!ms || !ms.started) return [];
      const out = [];
      for (let i = 0; i < ms.rows * ms.cols; i++) if (!ms.revealed[i] && ms.mine[i]) out.push(i);
      return out;
    },
    hiddenAll: function () {
      const ms = ui.ms; if (!ms || !ms.started) return [];
      const out = [];
      for (let i = 0; i < ms.rows * ms.cols; i++) if (!ms.revealed[i]) out.push(i);
      return out;
    },
    cellInfo: function (idx) { const c = cells[idx]; return c ? { cls: c.el.className, html: c.el.innerHTML, text: c.el.textContent } : null; },
    // QA 전용: 마지막 한 칸만 남기고 안전 칸을 모두 연다 (승리 직전 상태)
    // 어느 칸을 남겨야 연쇄 열림으로 저절로 열리지 않는지는 복제 판에서 먼저 시험해 고른다.
    revealAllSafeExcept: function (keep) {
      const ms = ui.ms; if (!ms || !ms.started || ms.over) return -1;
      const total = ms.rows * ms.cols;
      function tryKeep(k) {
        const clone = E.deserialize(E.serialize(ms));
        for (let i = 0; i < total; i++) {
          if (i === k || clone.mine[i] || clone.revealed[i]) continue;
          E.reveal(clone, i);
          if (clone.won || clone.revealed[k]) return false;
        }
        return !clone.won && !clone.revealed[k];
      }
      let last = keep;
      if (last === undefined || last < 0) {
        last = -1;
        for (let i = 0; i < total; i++) {
          if (ms.revealed[i] || ms.mine[i]) continue;
          if (tryKeep(i)) { last = i; break; }
        }
      }
      if (last < 0) return -1;
      for (let i = 0; i < total; i++) {
        if (i === last || ms.mine[i] || ms.revealed[i]) continue;
        E.reveal(ms, i);
        if (ms.won || ms.revealed[last]) break;
      }
      ui.hintCell = -1;
      if (ms.won) { finishGame(true); } else { render(); save(); }
      return last;
    },
    setMute: setMuted,
  };

  // ---------------- 시작 ----------------
  function boot() {
    best = lsJson(K_BEST, {});
    ui.muted = lsGet(K_MUTE, '0') === '1';
    bind();
    setMuted(ui.muted);
    switchScreen('home');
  }
  boot();
})();
