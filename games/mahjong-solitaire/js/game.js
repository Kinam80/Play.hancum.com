/* =====================================================================
   1인 마작 짝맞추기 (Mahjong Solitaire) — game.js
   ---------------------------------------------------------------------
   · 규칙: 표준 마작 솔리테어
       자유 패 = ① 위에 다른 패가 덮고 있지 않고 ② 왼쪽 또는 오른쪽 옆 중
       한쪽 이상이 비어 있는 패.
       자유 패 두 개를 차례로 골라 같은 그림이면 짝 맞춤 성공 → 제거.
       (꽃패는 꽃끼리, 계절패는 계절끼리 서로 맞춰도 된다.)
   · 난이도 3종 — 전부 '역방향 생성'으로 100% 풀리는 배치만 만든다.
       쉬움(입문) : 36패(18쌍) · 2층 · 큰 패
       보통(정석) : 56패(28쌍) · 3층
       도전(성탑) : 96패(48쌍) · 4층
   · 편의 기능: 되돌리기 · 힌트(황금 테두리) · 섞기(풀림 보장) · 남은 패/맞출 짝/
     점수/연속 콤보/타이머 · 클리어 축하 카드 · 최고 기록(localStorage)
   · 소리: Web Audio API 합성음(마작패 '딱/찰칵' 클릭음 · 제거 하모니 · 막힌 패 툭 ·
     힌트 반짝 · 섞기 와르르 · 클리어 팡파르) + 음소거 토글
   · 외부 이미지 0장 · 유료 AI 도구 0건 (마작패는 tiles.js의 SVG)
   ===================================================================== */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var T = window.MJTiles;

  var SAVE_KEY = 'mj.save.v1';
  var COMBO_WINDOW_MS = 6000;

  /* =====================================================================
     난이도 3종
     ===================================================================== */
  var MODE_KEYS = ['easy', 'normal', 'hard'];
  var MODES = {
    easy: {
      key: 'easy', name: '쉬움', tag: '입문', color: '#16a36a',
      tiles: 36, pairs: 18, layers: 2, cols: 6, rows: 4,
      tw: 56, th: 75, shift: 5,
      desc: '36패 · 18쌍 · 2층 피라미드',
      best: '큰 패로 천천히 — 마작이 처음이어도 좋아요',
      specials: { flower: 1, season: 1 }
    },
    normal: {
      key: 'normal', name: '보통', tag: '정석', color: '#d97706',
      tiles: 56, pairs: 28, layers: 3, cols: 7, rows: 4,
      tw: 48, th: 64, shift: 4,
      desc: '56패 · 28쌍 · 3층 피라미드',
      best: '층이 세 겹 — 적당한 손맛의 정석 솔리테어',
      specials: { flower: 1, season: 1 }
    },
    hard: {
      key: 'hard', name: '도전', tag: '성탑', color: '#b91c1c',
      tiles: 96, pairs: 48, layers: 4, cols: 8, rows: 5,
      tw: 42, th: 56, shift: 3,
      desc: '96패 · 48쌍 · 4층 성탑',
      best: '네 층 성탑 — 끝까지 가면 진짜 고수!',
      specials: { flower: 2, season: 2 }
    }
  };

  /* =====================================================================
     상태
     ===================================================================== */
  var state = {
    screen: 'home',
    mode: 'easy',
    phase: 'idle',
    tiles: [],
    tileById: {},
    selected: null,
    hintIds: [],
    score: 0, combo: 0, maxCombo: 0, lastMatchAt: 0,
    matches: 0, totalPairs: 0,
    moves: [],
    witness: [],
    startedAt: 0, finishedAt: 0,
    timerId: null,
    hintTimer: null,
    busy: false,
    result: null,
    save: { sound: true, hintLabels: true, best: {}, plays: 0 }
  };

  /* =====================================================================
     저장 (localStorage)
     ===================================================================== */
  function loadSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return;
      state.save = {
        sound: o.sound !== false,
        hintLabels: o.hintLabels !== false,
        best: (o.best && typeof o.best === 'object') ? o.best : {},
        plays: o.plays | 0
      };
    } catch (e) { /* 저장을 못 읽어도 게임은 그대로 돌아간다 */ }
  }
  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state.save)); } catch (e) {}
  }

  /* =====================================================================
     소리 — Web Audio API 합성음 (오디오 파일 0개)
     ===================================================================== */
  var AC = null, noiseBuf = null;
  function ensureAudio() {
    if (!state.save.sound) return null;
    try {
      if (!AC) {
        var Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        AC = new Ctor();
      }
      if (AC.state === 'suspended' && AC.resume) AC.resume();
    } catch (e) { AC = null; }
    return AC;
  }
  function tone(freq, when, dur, type, vol, freqEnd) {
    if (!AC || !state.save.sound) return;
    try {
      var t0 = AC.currentTime + (when || 0);
      var o = AC.createOscillator();
      var g = AC.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.1, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(AC.destination);
      o.start(t0); o.stop(t0 + dur + 0.04);
    } catch (e) {}
  }
  /* 마작패가 부딪히는 짧은 잡음 — '딱!'의 날카로운 부분 */
  function clackNoise(when, dur, vol, hp) {
    if (!AC || !state.save.sound) return;
    try {
      if (!noiseBuf) {
        var len = Math.floor(AC.sampleRate * 0.4);
        noiseBuf = AC.createBuffer(1, len, AC.sampleRate);
        var data = noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      var t0 = AC.currentTime + (when || 0);
      var src = AC.createBufferSource(); src.buffer = noiseBuf;
      var flt = AC.createBiquadFilter(); flt.type = 'highpass'; flt.frequency.value = hp || 2000;
      var g = AC.createGain();
      g.gain.setValueAtTime(vol || 0.07, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt); flt.connect(g); g.connect(AC.destination);
      src.start(t0, Math.random() * 0.1, dur + 0.02);
    } catch (e) {}
  }
  /* 패 집기 — 맑은 '찰칵' */
  function sfxSelect() {
    clackNoise(0, 0.03, 0.06, 2400);
    tone(1650, 0, 0.045, 'triangle', 0.09, 950);
    tone(2700, 0, 0.022, 'sine', 0.045, 1800);
  }
  function sfxDeselect() {
    tone(900, 0, 0.05, 'triangle', 0.055, 620);
  }
  /* 짝 맞춤 — 패가 '딱' 부딪힌 뒤 고운 하모니 */
  function sfxMatch(combo) {
    clackNoise(0, 0.028, 0.09, 2100);
    tone(1750, 0, 0.045, 'triangle', 0.11, 1050);
    clackNoise(0.05, 0.032, 0.075, 2500);
    tone(2200, 0.05, 0.05, 'triangle', 0.085, 1350);
    var mul = combo >= 5 ? 1.5 : (combo >= 3 ? 1.25 : (combo >= 2 ? 1.12 : 1));
    tone(1318.5 * mul, 0.075, 0.17, 'sine', 0.085);
    tone(1568.0 * mul, 0.145, 0.19, 'sine', 0.08);
    tone(2093.0 * mul, 0.215, 0.22, 'triangle', 0.045);
  }
  /* 연속 콤보 — 살짝 더 높게 반짝 */
  function sfxCombo(combo) {
    var f = 1174.7 * Math.pow(1.05946, Math.min(combo, 8));
    tone(f, 0.30, 0.09, 'sine', 0.075);
    tone(f * 1.5, 0.36, 0.12, 'sine', 0.06);
  }
  /* 잠긴 패 — 낮고 둔탁한 '툭' */
  function sfxBlocked() {
    clackNoise(0, 0.02, 0.05, 500);
    tone(185, 0, 0.075, 'triangle', 0.12, 110);
  }
  /* 다른 그림 — 부드러운 두 번 '툭툭' */
  function sfxWrong() {
    tone(300, 0, 0.075, 'triangle', 0.085, 225);
    tone(235, 0.085, 0.12, 'triangle', 0.08, 170);
  }
  /* 힌트 — 반짝반짝 */
  function sfxHint() {
    tone(1760, 0, 0.09, 'sine', 0.07);
    tone(2217.5, 0.07, 0.1, 'sine', 0.07);
    tone(2637, 0.14, 0.14, 'sine', 0.06);
  }
  /* 되돌리기 — 내려가는 두 음 */
  function sfxUndo() {
    tone(760, 0, 0.07, 'sine', 0.07, 520);
    tone(520, 0.06, 0.1, 'sine', 0.06);
  }
  /* 섞기 — 와르르 */
  function sfxShuffle() {
    for (var i = 0; i < 11; i++) {
      var w = i * 0.036;
      clackNoise(w, 0.026, 0.045, 1400 + Math.random() * 1800);
      tone(560 + Math.random() * 900, w, 0.028, 'triangle', 0.032);
    }
  }
  /* 클리어 팡파르 */
  function sfxFanfare() {
    var notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach(function (f, i) { tone(f, i * 0.11, 0.32, i === 4 ? 'triangle' : 'sine', 0.11); });
    tone(1568, 0.58, 0.5, 'sine', 0.07);
    tone(2093, 0.70, 0.45, 'sine', 0.045);
    clackNoise(0.0, 0.25, 0.02, 5000);
  }

  /* =====================================================================
     판(배치) — 반 단위 좌표계 (x,y 는 정수, 패는 2×2 칸)
     ===================================================================== */
  function buildPositions(modeKey) {
    var list = [];
    function rect(z, x0, y0, cols, rows) {
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) list.push({ x: x0 + c * 2, y: y0 + r * 2, z: z });
      }
    }
    if (modeKey === 'easy') {
      rect(0, 0, 0, 6, 4);   /* 24 */
      rect(1, 2, 1, 4, 3);   /* 12 → 36 */
    } else if (modeKey === 'normal') {
      rect(0, 0, 0, 7, 4);   /* 28 */
      rect(1, 1, 1, 6, 3);   /* 18 */
      rect(2, 2, 2, 5, 2);   /* 10 → 56 */
    } else {
      rect(0, 0, 0, 8, 5);   /* 40 */
      rect(1, 1, 1, 7, 4);   /* 28 */
      rect(2, 2, 2, 6, 3);   /* 18 */
      rect(3, 3, 3, 5, 2);   /* 10 → 96 */
    }
    return list;
  }

  /* 자유 패 판정 — 표준 마작 솔리테어 규칙 */
  function isFreeIn(tile, arr) {
    var i, o;
    /* ① 위에 덮은 패가 있는가 (한 겹이라도 겹치면 막힘) */
    for (i = 0; i < arr.length; i++) {
      o = arr[i];
      if (o === tile || o.removed) continue;
      if (o.z > tile.z && Math.abs(o.x - tile.x) < 2 && Math.abs(o.y - tile.y) < 2) return false;
    }
    /* ② 같은 층의 왼쪽·오른쪽 옆 패 — 둘 다 있으면 막힘 */
    var left = false, right = false;
    for (i = 0; i < arr.length; i++) {
      o = arr[i];
      if (o === tile || o.removed || o.z !== tile.z) continue;
      if (Math.abs(o.y - tile.y) < 2) {
        if (o.x === tile.x - 2) left = true;
        else if (o.x === tile.x + 2) right = true;
      }
    }
    return !(left && right);
  }

  /* ---------- 난수 ---------- */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffleArr(arr, rng) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  /* ---------- 짝 목록 만들기 ----------
     일반 패 34종은 각 2쌍(4장), 꽃·계절은 4종을 섞어 2쌍.
     모드마다 꽃 n쌍 · 계절 n쌍을 먼저 넣고 나머지를 일반 패에서 채운다. */
  function makePairSlots(pairs, rng, specials) {
    var std = [], flowers = [], seasons = [];
    T.LIST.forEach(function (k) {
      if (k.group === 'flower') flowers.push(k.id);
      else if (k.group === 'season') seasons.push(k.id);
      else { std.push([k.id, k.id]); std.push([k.id, k.id]); }
    });
    shuffleArr(std, rng);
    var slots = [];
    function pushGroup(ids, n) {
      var a = shuffleArr(ids.slice(), rng);
      for (var i = 0; i < n; i++) slots.push([a[i * 2], a[i * 2 + 1]]);
    }
    pushGroup(flowers, specials.flower);
    pushGroup(seasons, specials.season);
    var need = pairs - specials.flower - specials.season;
    for (var i = 0; i < need; i++) slots.push(std[i]);
    return shuffleArr(slots, rng);
  }

  /* 남아 있는 패들의 그림으로 다시 짝 목록 만들기 (섞기용) */
  function makeSlotsFromTiles(remaining, rng) {
    var counts = {}, flowers = [], seasons = [];
    remaining.forEach(function (t) {
      var k = T.KINDS[t.kind];
      if (k.group === 'flower') flowers.push(t.kind);
      else if (k.group === 'season') seasons.push(t.kind);
      else counts[t.kind] = (counts[t.kind] || 0) + 1;
    });
    var slots = [];
    Object.keys(counts).forEach(function (id) {
      var n = Math.floor(counts[id] / 2);
      for (var i = 0; i < n; i++) slots.push([id, id]);
    });
    shuffleArr(flowers, rng);
    for (var i = 0; i + 1 < flowers.length; i += 2) slots.push([flowers[i], flowers[i + 1]]);
    shuffleArr(seasons, rng);
    for (var j = 0; j + 1 < seasons.length; j += 2) slots.push([seasons[j], seasons[j + 1]]);
    return shuffleArr(slots, rng);
  }

  /* ---------- 역방향 생성 ----------
     '지금 자유인 두 자리(둘 다 같은 순간에 자유)'를 골라 같은 짝의 그림을 놓은 뒤
     그 두 자리를 지워 나간다. 이 지워 나간 순서가 그대로 풀이 순서가 되므로,
     판은 100% 끝까지 풀 수 있다.
     ※ 두 패는 '동시에' 자유여야 한다(첫 패를 골라도 판에서 빠지지 않으므로).
     ※ 자유 패가 하나뿐인 막다른 모양이 나오면 한 수 되돌려 다시 고른다. */
  function reverseAssign(tileList, pairSlots, rng) {
    var remaining = tileList.slice();
    var slots = pairSlots.slice();
    var placed = [];
    var witness = [];
    var tries = 0;
    function freeList(arr) {
      var f = [];
      for (var i = 0; i < arr.length; i++) if (isFreeIn(arr[i], arr)) f.push(arr[i]);
      return f;
    }
    while (remaining.length > 0) {
      if (++tries > 40000) throw new Error('배치 실패');
      var free = freeList(remaining);
      if (free.length >= 2) {
        var a = free.splice(Math.floor(rng() * free.length), 1)[0];
        var b = free.splice(Math.floor(rng() * free.length), 1)[0];
        var slot = slots.pop();
        var flip = rng() < 0.5;
        a.kind = flip ? slot[1] : slot[0];
        b.kind = flip ? slot[0] : slot[1];
        remaining.splice(remaining.indexOf(a), 1);
        remaining.splice(remaining.indexOf(b), 1);
        placed.push({ a: a, b: b, slot: slot });
        witness.push([a.id, b.id]);
      } else {
        if (!placed.length) throw new Error('배치 실패(막힘)');
        var last = placed.pop();
        witness.pop();
        last.a.kind = null;
        last.b.kind = null;
        slots.push(last.slot);
        remaining.push(last.a, last.b);
        /* 같은 두 자리를 곧바로 다시 고르지 않도록 순서를 섞어 둔다 */
        shuffleArr(remaining, rng);
      }
    }
    return witness;
  }

  /* =====================================================================
     화면 전환 · 타이머
     ===================================================================== */
  function showScreen(name) {
    state.screen = name;
    $('screenHome').hidden = name !== 'home';
    $('screenPlay').hidden = name !== 'play';
    $('app').dataset.screen = name;
    document.body.dataset.screen = name;
    if (name === 'home') {
      stopTimer();
      $('resultOverlay').hidden = true;
      clearHint();
      renderModeList();
    }
  }
  function elapsedMs() {
    if (!state.startedAt) return 0;
    var end = state.finishedAt || performance.now();
    return Math.max(0, end - state.startedAt);
  }
  function fmtTime(sec) {
    var s = Math.max(0, Math.floor(sec));
    var m = Math.floor(s / 60); s = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function tickTimer() { $('hudTimer').textContent = fmtTime(elapsedMs() / 1000); }
  function startTimer() {
    stopTimer();
    state.timerId = setInterval(tickTimer, 250);
    tickTimer();
  }
  function stopTimer() {
    if (state.timerId) { clearInterval(state.timerId); state.timerId = null; }
  }

  /* =====================================================================
     홈 — 난이도 카드
     ===================================================================== */
  function modeIconSvg(key) {
    var n = MODES[key].layers;
    var s = '<svg viewBox="0 0 64 64" aria-hidden="true">';
    for (var i = n - 1; i >= 0; i--) {
      var x = 8 + i * 4.5, y = 42 - i * 9;
      s += '<rect x="' + (x + 2.5) + '" y="' + (y + 3) + '" width="34" height="21" rx="5" fill="#17604f"/>';
      s += '<rect x="' + x + '" y="' + y + '" width="34" height="21" rx="5" fill="#fffdf4" stroke="#c9b88c" stroke-width="1.6"/>';
      s += '<circle cx="' + (x + 17) + '" cy="' + (y + 10.5) + '" r="5" fill="' + (i === 0 ? '#c62828' : (i === 1 ? '#1d5fbf' : '#15803d')) + '"/>';
      s += '<circle cx="' + (x + 17) + '" cy="' + (y + 10.5) + '" r="2.2" fill="#fffdf5"/>';
    }
    s += '</svg>';
    return s;
  }
  function renderModeList() {
    var host = $('modeList');
    if (!host) return;
    host.innerHTML = '';
    MODE_KEYS.forEach(function (key) {
      var M = MODES[key];
      var b = state.save.best[key];
      var bestLine = b ? ('최고 ' + Number(b.score).toLocaleString() + '점 · ' + fmtTime(b.timeSec)) : '아직 기록이 없어요 — 첫 도전!';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mode-card mode-' + key;
      btn.dataset.mode = key;
      btn.setAttribute('aria-label', M.name + ' ' + M.tag + ' — ' + M.desc);
      btn.innerHTML = '<span class="mc-icon" aria-hidden="true">' + modeIconSvg(key) + '</span>' +
        '<span class="mc-body">' +
          '<span class="mc-top"><b class="mc-name">' + M.name + '</b><span class="mc-tag">' + M.tag + '</span><span class="mc-count">' + M.tiles + '패 · ' + M.layers + '층</span></span>' +
          '<span class="mc-desc">' + M.desc + '</span>' +
          '<span class="mc-best">' + bestLine + '</span>' +
        '</span>' +
        '<span class="mc-go" aria-hidden="true">▶</span>';
      btn.addEventListener('click', function () {
        ensureAudio(); sfxSelect();
        startGame(key);
      });
      host.appendChild(btn);
    });
  }

  /* =====================================================================
     새 판 시작
     ===================================================================== */
  function startGame(modeKey) {
    var M = MODES[modeKey];
    clearHint();
    state.mode = modeKey;
    state.phase = 'playing';
    state.selected = null;
    state.moves = [];
    state.score = 0; state.combo = 0; state.maxCombo = 0; state.lastMatchAt = 0;
    state.matches = 0; state.totalPairs = M.pairs;
    state.result = null;
    state.busy = false;
    state.finishedAt = 0;

    var pos = buildPositions(modeKey);
    var tiles = pos.map(function (p, idx) {
      return { id: idx, x: p.x, y: p.y, z: p.z, kind: null, removed: false, free: false, el: null };
    });
    var rng = Math.random;
    var slots = makePairSlots(M.pairs, rng, M.specials);
    state.witness = reverseAssign(tiles, slots, rng);

    state.tiles = tiles;
    state.tileById = {};
    tiles.forEach(function (t) { state.tileById[t.id] = t; });

    /* 판 크기·위치 */
    var board = $('board');
    board.innerHTML = '';
    board.classList.remove('shuffling');
    board.style.width = (M.cols * M.tw) + 'px';
    board.style.height = (M.rows * M.th) + 'px';
    $('popLayer').innerHTML = '';
    $('comboPop').hidden = true;
    $('boardTable').dataset.mode = modeKey;

    tiles.forEach(function (t) { createTileEl(t); });

    /* HUD */
    $('hudModeName').textContent = M.name;
    $('hudModeTag').textContent = M.tag;
    $('hudMode').style.setProperty('--mc', M.color);
    $('hudSub').textContent = M.tiles + '패 · ' + M.pairs + '쌍';
    $('statRemain').textContent = String(M.tiles);
    $('statScore').textContent = '0';
    $('chipCombo').hidden = true;
    $('app').dataset.mode = modeKey;

    $('resultOverlay').hidden = true;
    showScreen('play');
    state.startedAt = performance.now();
    startTimer();
    updateAll();
    setStrip('자유 패 두 개를 같은 그림으로 맞춰 보세요');
  }

  function createTileEl(t) {
    var M = MODES[state.mode];
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tile';
    btn.dataset.id = String(t.id);
    btn.style.left = (t.x * (M.tw / 2) - t.z * M.shift) + 'px';
    btn.style.top = (t.y * (M.th / 2) - t.z * M.shift) + 'px';
    btn.style.width = M.tw + 'px';
    btn.style.height = M.th + 'px';
    btn.style.zIndex = String((t.z + 1) * 100 + Math.round(t.y));
    btn.innerHTML = '<span class="tile-side"></span><span class="tile-face"></span>';
    btn.addEventListener('click', function () { onTileTap(t.id); });
    t.el = btn;
    $('board').appendChild(btn);
    paintTile(t);
  }

  function paintTile(t) {
    var face = t.el.querySelector('.tile-face');
    face.innerHTML = T.faceSvg(t.kind, { hintLabels: state.save.hintLabels });
    t.el.dataset.kind = t.kind;
    t.el.dataset.group = T.groupOf(t.kind);
  }

  /* =====================================================================
     화면 갱신
     ===================================================================== */
  function countRemaining() {
    var n = 0;
    for (var i = 0; i < state.tiles.length; i++) if (!state.tiles[i].removed) n++;
    return n;
  }
  function computeFreeFlags() {
    for (var i = 0; i < state.tiles.length; i++) {
      var t = state.tiles[i];
      t.free = !t.removed && isFreeIn(t, state.tiles);
    }
  }
  function countFreePairs() {
    var cnt = {};
    for (var i = 0; i < state.tiles.length; i++) {
      var t = state.tiles[i];
      if (t.removed || !t.free) continue;
      var key = T.pairKey(t.kind);
      cnt[key] = (cnt[key] || 0) + 1;
    }
    var pairs = 0;
    Object.keys(cnt).forEach(function (k) { pairs += Math.floor(cnt[k] / 2); });
    return pairs;
  }
  function updateAll() {
    computeFreeFlags();
    for (var i = 0; i < state.tiles.length; i++) {
      var t = state.tiles[i];
      if (!t.el) continue;
      var cl = t.el.classList;
      cl.toggle('removed', !!t.removed);
      cl.toggle('free', !t.removed && !!t.free);
      cl.toggle('blocked', !t.removed && !t.free);
      cl.toggle('selected', state.selected === t.id);
      cl.toggle('hint', !t.removed && state.hintIds.indexOf(t.id) >= 0);
      var nm = T.shortName(t.kind);
      t.el.setAttribute('aria-label', nm + (t.removed ? ' (맞춤 완료)' : (t.free ? ' — 자유 패' : ' — 잠긴 패')));
      t.el.setAttribute('aria-hidden', t.removed ? 'true' : 'false');
    }
    var remain = countRemaining();
    var fp = countFreePairs();
    $('statRemain').textContent = String(remain);
    $('statPairs').textContent = String(fp);
    $('statScore').textContent = Number(state.score).toLocaleString();
    $('btnUndo').disabled = state.moves.length === 0 || state.phase !== 'playing';
    if (state.combo >= 2) {
      $('chipCombo').hidden = false;
      $('statCombo').textContent = String(state.combo);
    } else {
      $('chipCombo').hidden = true;
    }
  }

  /* =====================================================================
     안내 문구 · 흔들림 · 반짝임
     ===================================================================== */
  function setStrip(msg, tone) {
    var el = $('hintStrip');
    el.textContent = msg;
    el.dataset.tone = tone || 'info';
  }
  function shake(t) {
    if (!t.el) return;
    t.el.classList.remove('shake');
    void t.el.offsetWidth;
    t.el.classList.add('shake');
    setTimeout(function () { if (t.el) t.el.classList.remove('shake'); }, 360);
  }
  function clearHint() {
    if (state.hintTimer) { clearTimeout(state.hintTimer); state.hintTimer = null; }
    if (state.hintIds && state.hintIds.length) {
      state.hintIds.forEach(function (id) {
        var t = state.tileById[id];
        if (t && t.el) t.el.classList.remove('hint');
      });
    }
    state.hintIds = [];
  }
  function nudge(id) {
    var el = $(id);
    if (!el) return;
    el.classList.remove('nudge');
    void el.offsetWidth;
    el.classList.add('nudge');
    setTimeout(function () { el.classList.remove('nudge'); }, 1000);
  }
  function sparkAt(t) {
    if (!t.el) return;
    var wrap = $('boardWrap'), layer = $('popLayer');
    var wr = wrap.getBoundingClientRect(), r = t.el.getBoundingClientRect();
    var cx = r.left - wr.left + r.width / 2, cy = r.top - wr.top + r.height / 2;
    for (var i = 0; i < 6; i++) {
      var s = document.createElement('span');
      s.className = 'spark';
      var ang = Math.random() * Math.PI * 2, dist = 24 + Math.random() * 28;
      s.style.left = cx + 'px';
      s.style.top = cy + 'px';
      s.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
      s.style.setProperty('--dy', (Math.sin(ang) * dist).toFixed(1) + 'px');
      s.style.background = i % 2 ? '#ffd54a' : '#fff6c9';
      layer.appendChild(s);
      (function (el) { setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 640); })(s);
    }
  }
  function showComboPop(combo, pts) {
    var el = $('comboPop');
    el.textContent = '🔥 ' + combo + '연속! +' + pts;
    el.hidden = false;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(showComboPop._t);
    showComboPop._t = setTimeout(function () { el.hidden = true; el.classList.remove('show'); }, 1000);
  }

  /* =====================================================================
     플레이 — 패 누르기
     ===================================================================== */
  function onTileTap(id) {
    if (state.phase !== 'playing' || state.busy) return;
    var t = state.tileById[id];
    if (!t || t.removed) return;
    ensureAudio();
    clearHint();

    if (!t.free) {
      shake(t);
      sfxBlocked();
      setStrip('위나 양옆이 막혀 있어요', 'warn');
      updateAll();
      return;
    }
    if (state.selected === id) {
      state.selected = null;
      sfxDeselect();
      updateAll();
      setStrip('선택을 풀었어요');
      return;
    }
    if (state.selected == null) {
      state.selected = id;
      sfxSelect();
      updateAll();
      setStrip('같은 그림 패를 하나 더 골라 보세요');
      return;
    }
    var a = state.tileById[state.selected];
    if (!a || a.removed) { state.selected = id; updateAll(); return; }
    if (T.kindsMatch(a.kind, t.kind)) {
      matchPair(a, t);
    } else {
      state.selected = null;
      state.combo = 0;
      state.lastMatchAt = 0;
      shake(a); shake(t);
      sfxWrong();
      updateAll();
      setStrip('그림이 서로 달라요 — 다시 골라 보세요', 'warn');
    }
  }

  function matchPair(a, b) {
    var now = performance.now();
    state.moves.push({
      ids: [a.id, b.id],
      score: state.score, combo: state.combo, maxCombo: state.maxCombo,
      matches: state.matches, lastMatchAt: state.lastMatchAt
    });
    var combo = (state.lastMatchAt && now - state.lastMatchAt <= COMBO_WINDOW_MS && state.combo > 0) ? state.combo + 1 : 1;
    var bonus = combo >= 2 ? Math.min(combo - 1, 6) * 25 : 0;
    var pts = 100 + bonus;
    state.combo = combo;
    if (combo > state.maxCombo) state.maxCombo = combo;
    state.lastMatchAt = now;
    state.score += pts;
    state.matches += 1;
    state.selected = null;

    a.removed = true; b.removed = true;
    [a, b].forEach(function (t) {
      if (!t.el) return;
      t.el.classList.remove('selected', 'free', 'blocked', 'hint');
      t.el.classList.add('matched');
      sparkAt(t);
      setTimeout(function () {
        if (t.removed) {
          t.el.classList.add('removed');
          t.el.classList.remove('matched');
        }
      }, 310);
    });

    /* 6초가 지나면 연속 콤보 표시가 꺼진다 */
    clearTimeout(matchPair._comboT);
    matchPair._comboT = setTimeout(function () {
      if (state.phase === 'playing' && state.combo >= 2 &&
          performance.now() - state.lastMatchAt >= COMBO_WINDOW_MS) {
        state.combo = 0;
        updateAll();
      }
    }, COMBO_WINDOW_MS + 60);

    sfxMatch(combo);
    if (combo >= 2) { sfxCombo(combo); showComboPop(combo, pts); }
    updateAll();
    if (combo >= 2) setStrip(combo + '연속! 멋져요! +' + pts + '점', 'good');
    else setStrip('딱! 짝을 맞췄어요 +' + pts + '점', 'good');

    if (countRemaining() === 0) {
      state.busy = true;
      setTimeout(function () {
        state.busy = false;
        if (state.phase === 'playing') finishGame();
      }, 520);
    } else {
      var fp = countFreePairs();
      if (fp === 0) {
        setTimeout(function () {
          if (state.phase === 'playing' && countRemaining() > 0 && countFreePairs() === 0) {
            setStrip('맞출 수 있는 짝이 없어요 — 섞기를 눌러 보세요', 'warn');
            nudge('btnShuffle');
          }
        }, 380);
      }
    }
  }

  /* =====================================================================
     도구 — 되돌리기 · 힌트 · 섞기
     ===================================================================== */
  function doUndo() {
    if (state.phase !== 'playing' || state.busy) return;
    var mv = state.moves.pop();
    if (!mv) return;
    ensureAudio();
    clearHint();
    state.selected = null;
    mv.ids.forEach(function (id) {
      var t = state.tileById[id];
      if (!t) return;
      t.removed = false;
      if (t.el) t.el.classList.remove('removed', 'matched', 'selected', 'hint');
    });
    state.score = mv.score;
    state.combo = mv.combo;
    state.maxCombo = mv.maxCombo;
    state.matches = mv.matches;
    state.lastMatchAt = mv.lastMatchAt;
    updateAll();
    sfxUndo();
    setStrip('한 수 되돌렸어요');
  }

  function findFreePair() {
    var free = [];
    for (var i = 0; i < state.tiles.length; i++) {
      var t = state.tiles[i];
      if (!t.removed && t.free) free.push(t);
    }
    for (var a = 0; a < free.length; a++) {
      for (var b = a + 1; b < free.length; b++) {
        if (T.kindsMatch(free[a].kind, free[b].kind)) return [free[a], free[b]];
      }
    }
    return null;
  }

  function doHint() {
    if (state.phase !== 'playing' || state.busy) return;
    ensureAudio();
    clearHint();
    var pair = findFreePair();
    if (!pair) {
      sfxBlocked();
      setStrip('지금 바로 맞출 수 있는 짝이 없어요 — 섞기를 눌러 보세요', 'warn');
      nudge('btnShuffle');
      return;
    }
    state.hintIds = [pair[0].id, pair[1].id];
    sfxHint();
    updateAll();
    setStrip('반짝이는 두 패를 차례로 눌러 보세요', 'good');
    state.hintTimer = setTimeout(function () {
      state.hintIds = [];
      state.hintTimer = null;
      updateAll();
    }, 2800);
  }

  function doShuffle() {
    if (state.phase !== 'playing' || state.busy) return;
    var remaining = [];
    for (var i = 0; i < state.tiles.length; i++) if (!state.tiles[i].removed) remaining.push(state.tiles[i]);
    if (remaining.length === 0) return;
    ensureAudio();
    clearHint();
    var rng = Math.random;
    var slots = makeSlotsFromTiles(remaining, rng);
    var witness = reverseAssign(remaining, slots, rng);
    state.witness = witness;
    state.selected = null;
    state.combo = 0;
    state.lastMatchAt = 0;
    state.moves = [];

    var board = $('board');
    board.classList.remove('shuffling');
    void board.offsetWidth;
    board.classList.add('shuffling');
    remaining.forEach(function (t) { paintTile(t); });
    setTimeout(function () { board.classList.remove('shuffling'); }, 480);

    updateAll();
    sfxShuffle();
    setStrip('패를 다시 섞었어요 — 이번에도 반드시 풀려요!', 'good');
    if (countFreePairs() === 0) {
      setTimeout(function () {
        if (state.phase === 'playing' && countFreePairs() === 0) {
          setStrip('맞출 수 있는 짝이 없어요 — 한 번 더 섞어 보세요', 'warn');
        }
      }, 560);
    }
  }

  /* =====================================================================
     클리어 — 축하 카드 · 최고 기록
     ===================================================================== */
  function statCard(label, value, note) {
    return '<div class="rstat"><div class="rs-label">' + label + '</div><div class="rs-value">' + value + '</div>' +
      (note ? '<div class="rs-note">' + note + '</div>' : '') + '</div>';
  }
  function confetti() {
    var layer = $('confettiLayer');
    layer.innerHTML = '';
    var colors = ['#16a36a', '#eab308', '#f97316', '#c62828', '#1d5fbf', '#db2777', '#0f766e'];
    for (var i = 0; i < 18; i++) {
      var s = document.createElement('span');
      s.className = 'confetti';
      s.style.left = (4 + Math.random() * 92) + '%';
      s.style.background = colors[i % colors.length];
      s.style.animationDelay = (Math.random() * 0.5).toFixed(2) + 's';
      s.style.animationDuration = (1.2 + Math.random() * 0.9).toFixed(2) + 's';
      s.style.transform = 'rotate(' + Math.floor(Math.random() * 180) + 'deg)';
      layer.appendChild(s);
    }
    setTimeout(function () { layer.innerHTML = ''; }, 2800);
  }

  function finishGame() {
    state.phase = 'result';
    state.finishedAt = performance.now();
    stopTimer();
    var sec = Math.max(1, Math.round(elapsedMs() / 1000));
    var M = MODES[state.mode];
    var prev = state.save.best[state.mode] || null;
    var isNew = !prev || state.score > prev.score || (state.score === prev.score && sec < prev.timeSec);
    if (isNew) {
      state.save.best[state.mode] = { score: state.score, timeSec: sec, maxCombo: state.maxCombo, date: Date.now() };
    }
    state.save.plays = (state.save.plays || 0) + 1;
    persist();
    var best = state.save.best[state.mode] || { score: state.score, timeSec: sec };
    var res = {
      mode: state.mode, name: M.name, tiles: M.tiles, pairs: M.pairs,
      score: state.score, timeSec: sec, maxCombo: state.maxCombo,
      isNew: isNew, best: best
    };
    state.result = res;

    $('resTitle').textContent = '축하해요!';
    $('resSub').textContent = M.name + ' · ' + M.tiles + '패 모두 맞췄어요';
    $('resNew').hidden = !isNew;
    var bonusMax = state.maxCombo >= 2 ? Math.min(state.maxCombo - 1, 6) * 25 : 0;
    $('resStats').innerHTML =
      statCard('걸린 시간', fmtTime(sec), '') +
      statCard('점수', Number(state.score).toLocaleString() + '<small>점</small>', '패 100점 + 연속 보너스') +
      statCard('최대 연속', state.maxCombo + '<small>연속</small>', bonusMax ? ('연속 보너스 최고 +' + bonusMax + '점') : '2연속부터 보너스') +
      statCard('맞춘 짝', M.pairs + '<small> / ' + M.pairs + '쌍</small>', '남은 패 0');
    $('resBest').textContent = '🏆 최고 기록 ' + Number(best.score).toLocaleString() + '점 · ' + fmtTime(best.timeSec) + ' · 최대 ' + best.maxCombo + '연속';
    $('resultOverlay').hidden = false;

    // 🏆 랭킹 (ranking.js) — mahjong-solitaire
    try {
      if (window.PlayRanking) {
        PlayRanking.result('mahjong-solitaire', state.score, { into: document.querySelector('#resultOverlay .result-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
    confetti();
    sfxFanfare();
    updateAll();
  }

  /* =====================================================================
     음소거 · 이름 힌트 설정
     ===================================================================== */
  function renderMute() {
    var on = !!state.save.sound;
    ['btnMuteHome', 'btnMutePlay'].forEach(function (id) {
      var b = $(id);
      if (!b) return;
      b.textContent = on ? '🔊' : '🔇';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
    });
  }
  function toggleMute() {
    state.save.sound = !state.save.sound;
    persist();
    renderMute();
    if (state.save.sound) { ensureAudio(); sfxSelect(); }
  }
  function renderHintToggle() {
    var c = $('chkNames');
    if (c) c.checked = !!state.save.hintLabels;
  }
  function onHintLabelsChange() {
    state.save.hintLabels = !!$('chkNames').checked;
    persist();
    if (state.screen === 'play' && state.phase === 'playing') {
      state.tiles.forEach(function (t) { if (!t.removed) paintTile(t); });
      updateAll();
    }
  }

  /* =====================================================================
     이벤트 연결
     ===================================================================== */
  function bind() {
    $('btnMuteHome').addEventListener('click', toggleMute);
    $('btnMutePlay').addEventListener('click', toggleMute);
    $('chkNames').addEventListener('change', onHintLabelsChange);
    $('btnUndo').addEventListener('click', doUndo);
    $('btnHint').addEventListener('click', doHint);
    $('btnShuffle').addEventListener('click', doShuffle);
    $('btnHome').addEventListener('click', function () {
      ensureAudio(); sfxDeselect();
      showScreen('home');
    });
    $('btnAgain').addEventListener('click', function () {
      ensureAudio(); sfxSelect();
      $('resultOverlay').hidden = true;
      startGame(state.result ? state.result.mode : state.mode);
    });
    $('btnOther').addEventListener('click', function () {
      $('resultOverlay').hidden = true;
      showScreen('home');
    });
    $('btnHome2').addEventListener('click', function () {
      $('resultOverlay').hidden = true;
      showScreen('home');
    });

    /* 더블탭 확대 방지 */
    document.addEventListener('dblclick', function (e) { e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  }

  /* =====================================================================
     검증용 훅
     ===================================================================== */
  window.__MJ = {
    state: function () {
      var M = MODES[state.mode];
      return {
        screen: state.screen, mode: state.mode, phase: state.phase,
        tilesTotal: state.tiles.length, remaining: countRemaining(),
        pairsTotal: state.totalPairs, matches: state.matches,
        freePairs: (function () { computeFreeFlags(); return countFreePairs(); })(),
        selected: state.selected, hintIds: state.hintIds.slice(),
        score: state.score, combo: state.combo, maxCombo: state.maxCombo,
        seconds: Math.round(elapsedMs() / 1000),
        undoLen: state.moves.length,
        witness: state.witness.map(function (p) { return [p[0], p[1]]; }),
        tiles: state.tiles.map(function (t) {
          return {
            id: t.id, x: t.x, y: t.y, z: t.z, kind: t.kind,
            group: T.groupOf(t.kind), name: T.shortName(t.kind),
            free: !!t.free, removed: !!t.removed,
            selected: state.selected === t.id,
            hint: state.hintIds.indexOf(t.id) >= 0
          };
        }),
        result: state.result,
        save: JSON.parse(JSON.stringify(state.save)),
        audio: !!AC, audioState: AC ? AC.state : null
      };
    },
    modes: MODE_KEYS.map(function (k) {
      var M = MODES[k];
      return {
        key: M.key, name: M.name, tag: M.tag, tiles: M.tiles, pairs: M.pairs, layers: M.layers,
        cols: M.cols, rows: M.rows, tw: M.tw, th: M.th, shift: M.shift,
        desc: M.desc, specials: M.specials
      };
    }),
    kinds: T.LIST.map(function (k) { return { id: k.id, group: k.group, name: k.name }; }),
    debugGenerate: function (modeKey, seed) {
      var M = MODES[modeKey];
      if (!M) throw new Error('unknown mode');
      var rng = mulberry32((seed >>> 0) || 1);
      var pos = buildPositions(modeKey);
      var tiles = pos.map(function (p, i) { return { id: i, x: p.x, y: p.y, z: p.z, kind: null, removed: false }; });
      var slots = makePairSlots(M.pairs, rng, M.specials);
      var witness = reverseAssign(tiles, slots, rng);
      return {
        mode: modeKey, seed: seed,
        tiles: tiles.map(function (t) {
          return { id: t.id, x: t.x, y: t.y, z: t.z, kind: t.kind, group: T.groupOf(t.kind), name: T.shortName(t.kind) };
        }),
        witness: witness
      };
    }
  };

  /* =====================================================================
     시작
     ===================================================================== */
  loadSave();
  renderMute();
  renderHintToggle();
  bind();
  showScreen('home');
})();
