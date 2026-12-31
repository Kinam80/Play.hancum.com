/* =====================================================================
   2048 화면·입력·소리·저장 (/games/game-2048/js/game.js)
   - 4모드: 클래식 4×4 · 오늘의 도전(KST 시드) · 3×3 스피드 · 5×5 빅보드
   - 터치 스와이프(24px) · PC 방향키/WASD · U 되돌리기 · R 새 게임
   - 타일 슬라이드(transform 110ms) · 새 타일 pop-in · 합치기 pulse · +N 플로팅
   - 진행 중 판 자동 저장·복원 · 승리/게임 오버 오버레이 · 기록 공유 복사
   - Web Audio 합성음 (효과음 ON/OFF)
   ===================================================================== */
(function () {
  'use strict';

  var E = window.Engine2048;
  var $ = function (id) { return document.getElementById(id); };

  var LS = {
    best: 'ph.g2048.best.v1',
    save: 'ph.g2048.save.v1',
    set: 'ph.g2048.set.v1',
    daily: 'ph.g2048.daily.v1'
  };
  var MODE_LABEL = { classic: '클래식 4×4', daily: '오늘의 도전', speed: '3×3 스피드', big: '5×5 빅보드' };
  var DAY_KO = ['일', '월', '화', '수', '목', '금', '토'];

  var state = {
    screen: 'home',
    mode: null,
    game: null,
    busy: false,
    mute: false,
    best: {},
    dailyRecord: null,
    overlay: null,
    resumeMode: null
  };

  var els = {};
  var tileList = [];
  var cellTile = [];
  var boardPx = { n: 4, gap: 8, pad: 9, tile: 70, radius: 12 };
  var moveTimer = null;
  var toastTimer = null;
  var swipeStart = null;

  /* ------------------------------------------------------------ 저장 도우미 */
  function readJSON(key, fallback) {
    try { var s = localStorage.getItem(key); return s ? JSON.parse(s) : fallback; } catch (e) { return fallback; }
  }
  function writeJSON(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
  function removeKey(key) { try { localStorage.removeItem(key); } catch (e) {} }

  /* ------------------------------------------------------------ 소리 (Web Audio 합성) */
  var AC = null;
  function audio() {
    if (state.mute) return null;
    try {
      if (!AC) {
        var C = window.AudioContext || window.webkitAudioContext;
        if (!C) return null;
        AC = new C();
      }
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
      g.gain.exponentialRampToValueAtTime(vol || 0.07, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(a.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (e) {}
  }
  var sfx = {
    tap: function () { tone(620, 0.05, 'triangle', 0.05); },
    move: function () { tone(250, 0.06, 'triangle', 0.04, 0, 180); },
    merge: function (val) {
      var lv = Math.max(0, Math.round(Math.log2(val || 4)) - 2);
      var f = 320 * Math.pow(1.055, lv);
      tone(f, 0.09, 'sine', 0.075);
      tone(f * 1.5, 0.12, 'sine', 0.045, 0.045);
    },
    undo: function () { tone(430, 0.08, 'triangle', 0.05, 0, 310); tone(310, 0.09, 'triangle', 0.04, 0.05, 240); },
    win: function () {
      [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.2, 'sine', 0.08, i * 0.09); tone(f / 2, 0.2, 'triangle', 0.04, i * 0.09); });
    },
    over: function () { [392, 330, 262, 196].forEach(function (f, i) { tone(f, 0.22, 'triangle', 0.07, i * 0.12); }); },
    nope: function () { tone(140, 0.07, 'square', 0.025); }
  };
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

  /* ------------------------------------------------------------ 토스트 */
  function showToast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.hidden = true; }, 1900);
  }

  /* ------------------------------------------------------------ 날짜 표기 */
  function fmtKoreanDate(ymd) {
    var p = ymd.split('-');
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return (+p[1]) + '월 ' + (+p[2]) + '일 ' + DAY_KO[d.getUTCDay()] + '요일';
  }

  /* ------------------------------------------------------------ 보드 배치 계산 */
  function metrics() {
    var g = state.game;
    var n = g ? g.n : 4;
    var bw = els.board.clientWidth || 360;
    var gap = n === 5 ? 6 : (n === 3 ? 10 : 8);
    var pad = n === 5 ? 6 : (n === 3 ? 10 : 9);
    var radius = n === 5 ? 9 : (n === 3 ? 14 : 12);
    var tile = (bw - pad * 2 - gap * (n - 1)) / n;
    return { n: n, gap: gap, pad: pad, radius: radius, tile: tile };
  }
  function posFor(idx, m) {
    var r = Math.floor(idx / m.n), c = idx % m.n;
    return { x: m.pad + c * (m.tile + m.gap), y: m.pad + r * (m.tile + m.gap) };
  }
  function tileTransform(idx, m) {
    var p = posFor(idx, m);
    return 'translate(' + p.x.toFixed(2) + 'px,' + p.y.toFixed(2) + 'px)';
  }
  function tileClass(val, g) {
    var cls = val >= 4096 ? 't4096' : ('t' + val);
    if (g && val === g.target) cls += ' is-goal';
    return cls;
  }
  function sizeTile(el, val, m) {
    el.style.width = m.tile + 'px';
    el.style.height = m.tile + 'px';
    var d = String(val).length;
    var k = d <= 2 ? 0.46 : (d === 3 ? 0.36 : (d === 4 ? 0.29 : 0.235));
    el.style.fontSize = Math.round(m.tile * k) + 'px';
  }

  function applyBoardChrome(m) {
    els.board.style.setProperty('--n', m.n);
    els.board.style.setProperty('--gap', m.gap + 'px');
    els.board.style.setProperty('--pad', m.pad + 'px');
    els.board.style.setProperty('--radius', m.radius + 'px');
    if (els.bgGrid.children.length !== m.n * m.n) {
      els.bgGrid.innerHTML = '';
      for (var i = 0; i < m.n * m.n; i++) {
        var d = document.createElement('div');
        d.className = 'bg-cell';
        els.bgGrid.appendChild(d);
      }
    }
  }

  function addTile(idx, val, isNew) {
    var m = boardPx;
    var el = document.createElement('div');
    el.className = 'tile ' + tileClass(val, state.game) + (isNew ? ' new' : '');
    sizeTile(el, val, m);
    el.style.transform = tileTransform(idx, m);
    el.textContent = val;
    el.dataset.val = String(val);
    els.tileLayer.appendChild(el);
    var tile = { el: el, idx: idx, val: val };
    tileList.push(tile);
    cellTile[idx] = tile;
    if (isNew) setTimeout(function () { el.classList.remove('new'); }, 230);
    return tile;
  }
  function removeTile(t) {
    var i = tileList.indexOf(t);
    if (i >= 0) tileList.splice(i, 1);
    if (t.el && t.el.parentNode) t.el.parentNode.removeChild(t.el);
  }

  function renderAll() {
    clearTimeout(moveTimer);
    moveTimer = null;
    state.busy = false;
    var g = state.game;
    if (!g) return;
    var m = metrics();
    boardPx = m;
    applyBoardChrome(m);
    els.tileLayer.innerHTML = '';
    els.floatLayer.innerHTML = '';
    tileList = [];
    cellTile = new Array(g.n * g.n).fill(null);
    for (var i = 0; i < g.board.length; i++) if (g.board[i]) addTile(i, g.board[i], false);
    updateHud();
  }

  function applyBoardMetrics() {
    if (!state.game) return;
    var m = metrics();
    boardPx = m;
    applyBoardChrome(m);
    tileList.forEach(function (t) {
      t.el.classList.add('no-anim');
      sizeTile(t.el, t.val, m);
      t.el.style.transform = tileTransform(t.idx, m);
    });
    requestAnimationFrame(function () {
      tileList.forEach(function (t) { t.el.classList.remove('no-anim'); });
    });
  }

  /* ------------------------------------------------------------ HUD */
  function bestFor(mode) {
    if (mode === 'daily') {
      var today = E.kstDateStr();
      return (state.dailyRecord && state.dailyRecord.date === today) ? (state.dailyRecord.score | 0) : 0;
    }
    return state.best[mode] | 0;
  }
  function commitBest() {
    var g = state.game; if (!g) return;
    if (g.mode === 'daily') {
      var today = E.kstDateStr();
      var rec = (state.dailyRecord && state.dailyRecord.date === today) ? state.dailyRecord : { date: today, score: 0, bestTile: 0, won: false, moves: 0 };
      if (g.score > rec.score) {
        rec.score = g.score; rec.bestTile = E.maxTile(g.board); rec.won = !!g.won; rec.moves = g.moves;
        state.dailyRecord = rec;
        writeJSON(LS.daily, rec);
      }
    } else if (g.score > (state.best[g.mode] | 0)) {
      state.best[g.mode] = g.score;
      writeJSON(LS.best, state.best);
    }
  }

  function updateHud() {
    var g = state.game; if (!g) return;
    els.hudScore.textContent = E.fmt(g.score);
    els.hudBest.textContent = E.fmt(Math.max(bestFor(g.mode), g.score));
    els.hudGoal.textContent = E.fmt(g.target);
    els.modePill.textContent = g.label;
    els.undoCount.textContent = String(g.undoLeft);
    els.btnUndo.disabled = !(g.undoLeft > 0 && g.undoStack && g.undoStack.length > 0);
    els.app.dataset.mode = g.mode;
    els.app.dataset.n = String(g.n);
  }

  function updateMuteUi() {
    var icon = state.mute ? '🔇' : '🔊';
    els.btnMuteHome.textContent = icon;
    els.btnMuteHome.setAttribute('aria-pressed', state.mute ? 'false' : 'true');
    els.btnSound.querySelector('.tb-ico').textContent = icon;
    els.btnSound.setAttribute('aria-pressed', state.mute ? 'false' : 'true');
    els.btnSound.classList.toggle('is-on', !state.mute);
  }
  function toggleMute() {
    state.mute = !state.mute;
    writeJSON(LS.set, { mute: state.mute });
    updateMuteUi();
    if (!state.mute) sfx.tap();
  }

  /* ------------------------------------------------------------ 게임 흐름 */
  function saveGame() {
    var g = state.game; if (!g) return;
    var saves = readJSON(LS.save, {}) || {};
    var obj = JSON.parse(E.serialize(g));
    if (g.mode === 'daily') obj.date = g.date;
    saves[g.mode] = obj;
    writeJSON(LS.save, saves);
  }
  function clearSave(mode) {
    var saves = readJSON(LS.save, {}) || {};
    if (saves[mode]) { delete saves[mode]; writeJSON(LS.save, saves); }
  }

  function showScreen(name) {
    state.screen = name;
    els.screenHome.hidden = name !== 'home';
    els.screenPlay.hidden = name !== 'play';
    els.app.dataset.screen = name;
  }

  function hideOverlays() {
    ['winOverlay', 'overOverlay', 'rulesOverlay'].forEach(function (k) { if (els[k]) els[k].hidden = true; });
    state.overlay = null;
  }
  function showOverlay(id) {
    hideOverlays();
    els[id].hidden = false;
    state.overlay = id;
  }

  function startGame(mode) {
    hideOverlays();
    clearTimeout(moveTimer); moveTimer = null; state.busy = false;
    state.mode = mode;
    var today = E.kstDateStr();
    var g;
    if (mode === 'daily') {
      g = E.createGame({ mode: 'daily', seed: E.dailySeed(today), date: today });
    } else {
      g = E.createGame({ mode: mode, seed: ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) });
    }
    state.game = g;
    showScreen('play');
    renderAll();
    saveGame();
    if (mode === 'daily') els.hintLine.textContent = '오늘의 도전 — 같은 날 모두 같은 판 · 되돌리기 없음';
    else if (mode === 'speed') els.hintLine.textContent = '3×3 스피드 — 목표 512! 닿는 대로 밀어 보세요';
    else if (mode === 'big') els.hintLine.textContent = '5×5 빅보드 — 목표 4096! 되돌리기 3회';
    else els.hintLine.textContent = '스와이프 · 방향키(WASD)로 타일을 밀어 보세요';
  }

  function resumeGame(mode) {
    var saves = readJSON(LS.save, {}) || {};
    var g = E.deserialize(saves[mode]);
    if (!g || g.over) { startGame(mode); return; }
    if (mode === 'daily' && g.date !== E.kstDateStr()) { startGame('daily'); return; }
    hideOverlays();
    clearTimeout(moveTimer); moveTimer = null; state.busy = false;
    state.mode = mode;
    state.game = g;
    showScreen('play');
    renderAll();
    els.hintLine.textContent = '이어서 하는 중 — ' + g.label;
  }

  function backToHome() {
    hideOverlays();
    clearTimeout(moveTimer); moveTimer = null; state.busy = false;
    showScreen('home');
    renderHome();
  }

  function newGame() {
    sfx.tap();
    startGame(state.mode || 'classic');
  }

  function doUndo() {
    var g = state.game;
    if (!g || state.busy || state.screen !== 'play') return;
    if (!E.undo(g)) {
      sfx.nope();
      showToast(g.undoLeft <= 0 ? '되돌리기를 다 썼어요' : '되돌릴 수 없어요');
      return;
    }
    hideOverlays();
    renderAll();
    sfx.undo();
    commitBest();
    saveGame();
    els.hintLine.textContent = '되돌렸어요 · 남은 되돌리기 ' + g.undoLeft + '회';
  }

  function addFloat(text, idx) {
    var m = boardPx, p = posFor(idx, m);
    var d = document.createElement('div');
    d.className = 'float-score';
    d.textContent = text;
    d.style.left = (p.x + m.tile / 2) + 'px';
    d.style.top = (p.y + m.tile / 2) + 'px';
    els.floatLayer.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 700);
  }

  function doMove(dir) {
    var g = state.game;
    if (!g || state.busy || state.overlay || state.screen !== 'play') return;
    if (g.over) return;
    var res = E.applyMove(g, dir);
    if (!res.moved) {
      sfx.nope();
      if (g.over) { afterGameEnd(g, res); }
      return;
    }
    state.busy = true;
    sfx.move();
    var m = boardPx;
    var dest = {};
    for (var i = 0; i < res.transitions.length; i++) {
      var tr = res.transitions[i];
      var t = cellTile[tr.from];
      if (!t) continue;
      cellTile[tr.from] = null;
      t.el.style.transform = tileTransform(tr.to, m);
      t.idx = tr.to;
      (dest[tr.to] = dest[tr.to] || []).push(t);
    }
    updateHud();
    clearTimeout(moveTimer);
    moveTimer = setTimeout(function () {
      moveTimer = null;
      if (state.game !== g) return;
      finalizeMove(g, res, dest);
    }, 115);
  }

  function finalizeMove(g, res, dest) {
    var m = boardPx;
    // 1) 합치기: 같은 칸으로 모인 타일 중 하나만 남기고 나머지 제거 + 값 갱신 + pulse
    var mergeMap = {};
    res.merges.forEach(function (mg) { mergeMap[mg.to] = mg.value; });
    Object.keys(dest).forEach(function (k) {
      var to = +k, arr = dest[k];
      if (arr.length === 1) {
        cellTile[to] = arr[0];
        return;
      }
      var keep = arr[0];
      for (var j = 1; j < arr.length; j++) removeTile(arr[j]);
      var nv = mergeMap[to] != null ? mergeMap[to] : g.board[to];
      keep.val = nv;
      keep.el.className = 'tile ' + tileClass(nv, g);
      sizeTile(keep.el, nv, m);
      keep.el.textContent = nv;
      keep.el.dataset.val = String(nv);
      keep.el.classList.add('merged');
      (function (el) { setTimeout(function () { el.classList.remove('merged'); }, 270); })(keep.el);
      cellTile[to] = keep;
      addFloat('+' + E.fmt(nv), to);
      sfx.merge(nv);
      buzz(8);
    });
    // 2) 새 타일
    if (res.spawned) {
      cellTile[res.spawned.index] = null;
      addTile(res.spawned.index, res.spawned.value, true);
    }
    // 3) 상태 대조 (어긋나면 전체 다시 그리기)
    var ok = true;
    for (var i = 0; i < g.board.length; i++) {
      var t = cellTile[i];
      if (g.board[i] ? (!t || t.val !== g.board[i]) : !!t) { ok = false; break; }
    }
    if (!ok) renderAll();
    state.busy = false;
    commitBest();
    updateHud();
    if (g.over) clearSave(g.mode); else saveGame();
    afterGameEnd(g, res);
  }

  function afterGameEnd(g, res) {
    if (res && res.wonNewly) {
      sfx.win();
      showWinOverlay(g);
      return;
    }
    if (g.over) {
      sfx.over();
      showOverOverlay(g);
    }
  }

  function emojiLines(g) {
    var rows = [];
    for (var r = 0; r < g.n; r++) {
      var line = '';
      for (var c = 0; c < g.n; c++) line += E.emojiFor(g.board[r * g.n + c]);
      rows.push(line);
    }
    return rows.join('\n');
  }

  function showWinOverlay(g) {
    els.winSub.textContent = g.label + (g.date ? ' · ' + g.date : '');
    els.winDetail.innerHTML = '🏆 <b>' + E.fmt(g.target) + '</b> 달성!<br>점수 <b>' + E.fmt(g.score) + '</b> · 최고 타일 <b>' + E.fmt(E.maxTile(g.board)) + '</b> · ' + g.moves + '수';
    showOverlay('winOverlay');
    updateHud();
    // 🏆 랭킹 (ranking.js) — 2048 · 한 판 점수
    try {
      if (window.PlayRanking && g.score > 0) {
        PlayRanking.result('game-2048', g.score, { into: document.querySelector('#winOverlay .win-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }

  function showOverOverlay(g) {
    els.overEmoji.textContent = g.won ? '🎊' : '😵';
    els.overTitle.textContent = g.won ? '여기까지!' : '게임 오버';
    els.overSub.textContent = g.label + (g.date ? ' · ' + g.date : '') + ' · ' + g.moves + '수';
    els.overBoard.textContent = emojiLines(g);
    els.overDetail.innerHTML = '점수 <b>' + E.fmt(g.score) + '</b> · 최고 타일 <b>' + E.fmt(E.maxTile(g.board)) + '</b><br>이 모드 최고 <b>' + E.fmt(bestFor(g.mode)) + '</b>점';
    showOverlay('overOverlay');
    updateHud();
    // 🏆 랭킹 (ranking.js) — 2048 · 한 판 점수
    try {
      if (window.PlayRanking && g.score > 0) {
        PlayRanking.result('game-2048', g.score, { into: document.querySelector('#overOverlay .result-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }

  /* ------------------------------------------------------------ 공유 복사 */
  function fallbackCopy(txt) {
    try {
      var ta = document.createElement('textarea');
      ta.value = txt;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-999px'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  function copyText(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(txt).then(function () { return true; }).catch(function () { return fallbackCopy(txt); });
    }
    return Promise.resolve(fallbackCopy(txt));
  }
  function doShare() {
    var g = state.game; if (!g) return;
    var txt = E.shareText(g);
    copyText(txt).then(function (ok) {
      showToast(ok ? '📋 기록을 복사했어요! 붙여넣기 해 보세요' : '복사가 안 됐어요. 길게 눌러 복사해 주세요');
    });
  }

  /* ------------------------------------------------------------ 홈 그리기 */
  function renderHome() {
    var best = state.best || {};
    els.bestClassic.textContent = (best.classic | 0) ? ('최고 ' + E.fmt(best.classic) + '점') : '아직 기록 없음';
    els.bestSpeed.textContent = (best.speed | 0) ? ('최고 ' + E.fmt(best.speed) + '점') : '아직 기록 없음';
    els.bestBig.textContent = (best.big | 0) ? ('최고 ' + E.fmt(best.big) + '점') : '아직 기록 없음';
    var today = E.kstDateStr();
    els.dailyDate.textContent = fmtKoreanDate(today) + ' · 모두 같은 판';
    var dr = state.dailyRecord;
    els.bestDaily.textContent = (dr && dr.date === today) ? ('오늘 최고 ' + E.fmt(dr.score) + '점') : '오늘 기록 없음';

    var saves = readJSON(LS.save, {}) || {};
    var order = ['classic', 'speed', 'big', 'daily'];
    var cand = null;
    for (var i = 0; i < order.length; i++) {
      var md = order[i], s = saves[md];
      if (!s || s.over) continue;
      if (md === 'daily' && s.date !== today) continue;
      if ((s.moves | 0) <= 0) continue;
      cand = { mode: md, s: s };
      break;
    }
    if (cand) {
      state.resumeMode = cand.mode;
      els.btnResume.hidden = false;
      els.resumeInfo.textContent = MODE_LABEL[cand.mode] + ' · ' + E.fmt(cand.s.score) + '점 · ' + cand.s.moves + '수';
    } else {
      state.resumeMode = null;
      els.btnResume.hidden = true;
    }
  }

  /* ------------------------------------------------------------ 입력 이벤트 */
  function bind() {
    document.querySelectorAll('.mode-btn').forEach(function (b) {
      b.addEventListener('click', function () { sfx.tap(); startGame(b.dataset.mode); });
    });
    els.btnResume.addEventListener('click', function () {
      sfx.tap();
      if (state.resumeMode) resumeGame(state.resumeMode);
    });
    els.btnMuteHome.addEventListener('click', toggleMute);
    els.btnSound.addEventListener('click', toggleMute);
    els.btnUndo.addEventListener('click', function () { sfx.tap(); doUndo(); });
    els.btnNew.addEventListener('click', newGame);
    els.btnBackHome.addEventListener('click', function () { sfx.tap(); backToHome(); });
    els.btnRules.addEventListener('click', function () { sfx.tap(); showOverlay('rulesOverlay'); });
    els.btnRulesClose.addEventListener('click', function () { sfx.tap(); hideOverlays(); });
    els.btnContinue.addEventListener('click', function () {
      sfx.tap(); hideOverlays();
      var g = state.game;
      if (g && g.over) { showOverOverlay(g); return; }
      els.hintLine.textContent = '계속 도전! 더 큰 타일을 만들어 보세요';
    });
    els.btnWinShare.addEventListener('click', doShare);
    els.btnWinNew.addEventListener('click', function () { startGame(state.mode || 'classic'); });
    els.btnShare.addEventListener('click', doShare);
    els.btnRetry.addEventListener('click', function () { startGame(state.mode || 'classic'); });
    els.btnHome.addEventListener('click', function () { sfx.tap(); backToHome(); });

    // 스와이프 (Pointer Events — 터치·마우스 모두)
    els.board.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button > 0) return;
      if (state.busy || state.overlay) return;
      swipeStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    els.board.addEventListener('pointerup', function (e) {
      if (!swipeStart || e.pointerId !== swipeStart.id) { swipeStart = null; return; }
      var dx = e.clientX - swipeStart.x, dy = e.clientY - swipeStart.y;
      swipeStart = null;
      var adx = Math.abs(dx), ady = Math.abs(dy);
      if (Math.max(adx, ady) < 24) return;
      if (adx > ady) doMove(dx > 0 ? 'right' : 'left');
      else doMove(dy > 0 ? 'down' : 'up');
    });
    els.board.addEventListener('pointercancel', function () { swipeStart = null; });
    els.board.addEventListener('pointerleave', function () { swipeStart = null; });
    els.board.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });

    // PC 키보드
    var KEYMAP = {
      ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
      KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down'
    };
    window.addEventListener('keydown', function (e) {
      if (state.screen !== 'play') return;
      if (state.overlay) {
        if (e.code === 'Escape' && state.overlay === 'rulesOverlay') hideOverlays();
        return;
      }
      var dir = KEYMAP[e.code];
      if (dir) { e.preventDefault(); doMove(dir); return; }
      if (e.code === 'KeyU') { e.preventDefault(); doUndo(); }
      else if (e.code === 'KeyR') { e.preventDefault(); newGame(); }
      else if (e.code === 'KeyM') { e.preventDefault(); toggleMute(); }
    });

    window.addEventListener('resize', function () { if (state.screen === 'play' && state.game) applyBoardMetrics(); });
    window.addEventListener('orientationchange', function () { setTimeout(function () { if (state.screen === 'play' && state.game) applyBoardMetrics(); }, 120); });
  }

  /* ------------------------------------------------------------ 초기화 */
  function init() {
    [
      'app', 'screenHome', 'screenPlay', 'board', 'bgGrid', 'tileLayer', 'floatLayer',
      'hudScore', 'hudBest', 'hudGoal', 'modePill', 'undoCount', 'btnUndo', 'btnNew', 'btnSound', 'btnRules', 'btnBackHome',
      'btnMuteHome', 'btnResume', 'resumeInfo', 'bestClassic', 'bestDaily', 'bestSpeed', 'bestBig', 'dailyDate',
      'winOverlay', 'winSub', 'winDetail', 'btnContinue', 'btnWinShare', 'btnWinNew',
      'overOverlay', 'overEmoji', 'overTitle', 'overSub', 'overBoard', 'overDetail', 'btnShare', 'btnRetry', 'btnHome',
      'rulesOverlay', 'btnRulesClose', 'toast', 'hintLine'
    ].forEach(function (id) { els[id] = $(id); });

    state.best = readJSON(LS.best, {}) || {};
    var st = readJSON(LS.set, {}) || {};
    state.mute = !!st.mute;
    state.dailyRecord = readJSON(LS.daily, null) || null;

    bind();
    updateMuteUi();
    showScreen('home');
    renderHome();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* ------------------------------------------------------------ QA 훅 */
  window.__g2048 = {
    engine: E,
    info: function () {
      return {
        screen: state.screen, mode: state.mode, overlay: state.overlay, busy: state.busy, mute: state.mute,
        best: JSON.parse(JSON.stringify(state.best)), dailyRecord: state.dailyRecord, resumeMode: state.resumeMode,
        day: E.kstDateStr(), tiles: tileList.length, tileEls: els.tileLayer.children.length,
        boardPx: { n: boardPx.n, tile: boardPx.tile, gap: boardPx.gap, pad: boardPx.pad }, hints: els.hintLine.textContent
      };
    },
    state: function () {
      var g = state.game;
      if (!g) return null;
      return {
        mode: g.mode, n: g.n, target: g.target, board: g.board.slice(), score: g.score, moves: g.moves,
        won: g.won, over: g.over, undoLeft: g.undoLeft, undoStack: g.undoStack.length, rngState: g.rngState,
        seed: g.seed, date: g.date || null
      };
    },
    start: function (mode) { startGame(mode); },
    resume: function (mode) { resumeGame(mode); },
    move: function (dir) { doMove(dir); },
    undo: doUndo,
    newGame: newGame,
    home: backToHome,
    share: doShare,
    hideOverlays: hideOverlays,
    tiles: function () {
      return tileList.map(function (t) {
        return { idx: t.idx, val: t.val, cls: t.el.className, txt: t.el.textContent, transform: t.el.style.transform, w: t.el.style.width, fs: t.el.style.fontSize };
      });
    },
    setBoard: function (arr, opts) {
      opts = opts || {};
      var g = state.game; if (!g) return;
      g.board = arr.slice();
      g.won = !!opts.won;
      g.over = opts.over != null ? !!opts.over : !E.canMove(g.board, g.n);
      if (opts.score != null) g.score = opts.score;
      if (opts.moves != null) g.moves = opts.moves;
      renderAll();
      saveGame();
    },
    saveNow: saveGame
  };
})();
