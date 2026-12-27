/* =====================================================================
   시장바구니 기억하기 — 어르신 두뇌 깨우는 장보기 목록 기억 훈련 (game.js)
   ---------------------------------------------------------------------
   · '외우기' 단계: 장바구니 목록에 담긴 친숙한 식재료(이모지 + 한글 이름)를
     3.5→2.5초 동안 외운다.
   · '고르기' 단계: 목록이 가려지면 섞인 진열대에서 '방금 본 것만' 골라
     장바구니에 담는다(정확히 N개). '다 담았어요!'를 누르면 바로 채점.
   · 라운드 결과: 정답 ✓ · 오답 ✕ · 놓친 품목을 카드에 바로 표시하고
     '틀린 품목 / 놓친 품목'을 이름까지 알려 준다.
   · 모드 3가지
       ① 연습(쉬움)   : 5라운드 · 3개 · 3.5초 · 진열대 6장 · 하트/시간 없음
       ② 실전(보통)   : 8라운드 · 4→5개 · 3.5→3.0초 · 진열대 8~9장
                        · ❤️ 하트 3개 (한 라운드라도 틀리거나 놓치면 1개 감소,
                          하트 0 → 끝) · 비슷한 품목 최대 2개 섞음
       ③ 두뇌 도전    : 10라운드 · 5→7개 · 3.0→2.5초 · 진열대 12장
                        · 비슷한(같은 색감·같은 코너) 품목 묶음으로 진열대 구성
                        · 고르기 제한시간 게이지 12/14/16초 (초과 = 시간 초과)
                        · 연속 완벽 보너스(3연속 +5 · 5연속 +10 · 8연속 +15)
   · 점수: 맞힌 품목 1개 × 10점 · 완벽 라운드 +10점 · (두뇌 도전) 연속 보너스
   · 소리: Web Audio API 합성음(담기 톡 · 빼기 · 쓱 가림 · 딩동 정답 · 띠용 오답 ·
     시간 초과 · 째깍 · 완료 팡파르). 음소거는 이 기기에 저장.
   · 기록: localStorage 'mm.save.v1' — 모드별 최고 기록 + 소리 설정.
   ===================================================================== */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  /* ------------------------------ 장보기 품목 33종 ------------------------------ */
  /* group = 헷갈리기 쉬운 '같은 색감·같은 코너' 묶음 (두뇌 도전에서 섞어 놓는다) */
  var ITEMS = [
    { id: 'apple',      name: '사과',     emoji: '🍎', group: 'redFruit' },
    { id: 'tomato',     name: '토마토',   emoji: '🍅', group: 'redFruit' },
    { id: 'strawberry', name: '딸기',     emoji: '🍓', group: 'redFruit' },
    { id: 'tangerine',  name: '귤',       emoji: '🍊', group: 'yellowFruit' },
    { id: 'lemon',      name: '레몬',     emoji: '🍋', group: 'yellowFruit' },
    { id: 'banana',     name: '바나나',   emoji: '🍌', group: 'yellowFruit' },
    { id: 'watermelon', name: '수박',     emoji: '🍉', group: 'sweetFruit' },
    { id: 'peach',      name: '복숭아',   emoji: '🍑', group: 'sweetFruit' },
    { id: 'grape',      name: '포도',     emoji: '🍇', group: 'sweetFruit' },
    { id: 'kiwi',       name: '키위',     emoji: '🥝', group: 'sweetFruit' },
    { id: 'cabbage',    name: '배추',     emoji: '🥬', group: 'greenVeg' },
    { id: 'broccoli',   name: '브로콜리', emoji: '🥦', group: 'greenVeg' },
    { id: 'cucumber',   name: '오이',     emoji: '🥒', group: 'greenVeg' },
    { id: 'carrot',     name: '당근',     emoji: '🥕', group: 'rootVeg' },
    { id: 'sweetpotato', name: '고구마',  emoji: '🍠', group: 'rootVeg' },
    { id: 'potato',     name: '감자',     emoji: '🥔', group: 'rootVeg' },
    { id: 'onion',      name: '양파',     emoji: '🧅', group: 'rootVeg' },
    { id: 'garlic',     name: '마늘',     emoji: '🧄', group: 'rootVeg' },
    { id: 'egg',        name: '달걀',     emoji: '🥚', group: 'dairy' },
    { id: 'milk',       name: '우유',     emoji: '🥛', group: 'dairy' },
    { id: 'cheese',     name: '치즈',     emoji: '🧀', group: 'dairy' },
    { id: 'butter',     name: '버터',     emoji: '🧈', group: 'dairy' },
    { id: 'fish',       name: '생선',     emoji: '🐟', group: 'seafood' },
    { id: 'shrimp',     name: '새우',     emoji: '🦐', group: 'seafood' },
    { id: 'squid',      name: '오징어',   emoji: '🦑', group: 'seafood' },
    { id: 'bread',      name: '빵',       emoji: '🍞', group: 'bakery' },
    { id: 'baguette',   name: '바게트',   emoji: '🥖', group: 'bakery' },
    { id: 'gimbap',     name: '김밥',     emoji: '🍙', group: 'bakery' },
    { id: 'beef',       name: '소고기',   emoji: '🥩', group: 'meat' },
    { id: 'chicken',    name: '닭고기',   emoji: '🍗', group: 'meat' },
    { id: 'mushroom',   name: '버섯',     emoji: '🍄', group: 'pantry' },
    { id: 'peanut',     name: '땅콩',     emoji: '🥜', group: 'pantry' },
    { id: 'honey',      name: '꿀',       emoji: '🍯', group: 'pantry' }
  ];
  var ITEM_BY_ID = {};
  ITEMS.forEach(function (it) { ITEM_BY_ID[it.id] = it; });

  /* ------------------------------ 모드별 라운드 계획 ------------------------------ */
  var PRACTICE_PLAN = [];
  for (var pr = 0; pr < 5; pr++) PRACTICE_PLAN.push({ count: 3, viewMs: 3500, shelf: 6, pickMs: 0 });

  var NORMAL_PLAN = [];
  for (var nr = 0; nr < 8; nr++) {
    if (nr < 4) NORMAL_PLAN.push({ count: 4, viewMs: 3500, shelf: 8, pickMs: 0 });
    else NORMAL_PLAN.push({ count: 5, viewMs: 3000, shelf: 9, pickMs: 0 });
  }

  /* 두뇌 도전: 5→7개 · 보기 3.0→2.5초(10ms 단위 반올림) · 고르기 12/14/16초 */
  var HARD_PLAN = [];
  for (var hr = 1; hr <= 10; hr++) {
    var hCount = hr <= 2 ? 5 : (hr <= 5 ? 6 : 7);
    var hView = Math.round((3000 - (hr - 1) * 500 / 9) / 10) * 10;
    var hPick = 12000 + (hCount - 5) * 2000;
    HARD_PLAN.push({ count: hCount, viewMs: hView, shelf: 12, pickMs: hPick });
  }

  var MODES = {
    practice: {
      key: 'practice', name: '연습', tag: '쉬움', emoji: '🌱',
      ink: '#15803d', soft: '#dcfce7', line: '#bbf7d0',
      rounds: 5, hearts: 0, combo: false, confusable: 'none', plan: PRACTICE_PLAN,
      desc: '5라운드 · 3개 · 3.5초 · 6장 중 고르기',
      tip: '하트·시간 없이 편하게 연습해요'
    },
    normal: {
      key: 'normal', name: '실전', tag: '보통', emoji: '⏱️',
      ink: '#b45309', soft: '#fef3c7', line: '#fde68a',
      rounds: 8, hearts: 3, combo: false, confusable: 'some', plan: NORMAL_PLAN,
      desc: '8라운드 · 4→5개 기억(3.5→3.0초)',
      tip: '❤️ 하트 3개 · 8~9장 중 고르기'
    },
    hard: {
      key: 'hard', name: '두뇌 도전', tag: '빠름', emoji: '🔥',
      ink: '#be123c', soft: '#ffe4e6', line: '#fecdd3',
      rounds: 10, hearts: 0, combo: true, confusable: 'many', plan: HARD_PLAN,
      desc: '10라운드 · 5→7개(3.0→2.5초) · 12장',
      tip: '비슷한 품목 섞임 · 제한시간 게이지 · 연속 보너스'
    }
  };
  var MODE_KEYS = ['practice', 'normal', 'hard'];

  var SAVE_KEY = 'mm.save.v1';

  /* ------------------------------ 상태 ------------------------------ */
  var state = {
    screen: 'home',
    mode: 'practice',
    phase: 'idle',          // idle | ready | memorize | pick | feedback | end
    paused: false,
    locked: true,
    round: 0,               // 1..rounds
    plan: null,
    targets: [],            // 이번 라운드에 외워야 할 품목 [{id,name,emoji,group}]
    shelfItems: [],         // 진열대 카드 (섞임)
    picked: {},             // id -> true
    pickOrder: [],          // 고른 순서
    hearts: 0,
    viewLeft: 0, pickLeft: 0,
    lastTickSec: -1,
    correctTotal: 0, wrongTotal: 0, missedTotal: 0, targetTotal: 0,
    perfectRounds: 0, combo: 0, maxCombo: 0, bonus: 0, score: 0,
    lastRound: null, history: [],
    lastTargets: [],
    save: { sound: true, best: {}, plays: 0 },
    result: null,
    timers: [],
    hudCache: {}, pbCache: {}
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
  var AC = null;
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
      g.gain.exponentialRampToValueAtTime(vol || 0.11, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(AC.destination);
      o.start(t0); o.stop(t0 + dur + 0.04);
    } catch (e) {}
  }
  /* 정답 — 맑은 두 음 차임 */
  function sfxCorrect() {
    tone(1318.5, 0, 0.13, 'sine', 0.11);
    tone(1568.0, 0.07, 0.17, 'sine', 0.11);
    tone(2093.0, 0.13, 0.2, 'triangle', 0.05);
  }
  /* 오답 — 낮은 띠용 */
  function sfxWrong() {
    tone(220, 0, 0.16, 'sine', 0.13, 130);
    tone(180, 0.09, 0.2, 'triangle', 0.06, 110);
  }
  function sfxTimeout() {
    tone(300, 0, 0.16, 'square', 0.06, 180);
    tone(200, 0.15, 0.24, 'triangle', 0.09, 110);
  }
  function sfxTick() { tone(1040, 0, 0.045, 'triangle', 0.065); }
  /* 장바구니 쏙 담기 — 톡 올라가는 소리 */
  function sfxPut() { tone(520, 0, 0.07, 'triangle', 0.1, 820); tone(980, 0.05, 0.07, 'sine', 0.055); }
  /* 장바구니에서 빼기 — 내려가는 짧은 소리 */
  function sfxRemove() { tone(520, 0, 0.08, 'sine', 0.075, 330); }
  /* 가득 참 / 빈 장바구니 — 톡톡 */
  function sfxFull() { tone(330, 0, 0.07, 'square', 0.045); tone(330, 0.09, 0.07, 'square', 0.04); }
  /* 목록이 나타날 때 — 또로롱 */
  function sfxLook() { tone(660, 0, 0.08, 'sine', 0.07, 880); tone(990, 0.07, 0.1, 'sine', 0.055); }
  /* 목록이 가려지고 진열대가 열릴 때 — 쓱 */
  function sfxReveal() { tone(760, 0, 0.16, 'sine', 0.075, 320); tone(1240, 0.04, 0.07, 'triangle', 0.04); }
  /* '다 외웠어요' 건너뛰기 */
  function sfxSkip() { tone(880, 0, 0.06, 'triangle', 0.07); tone(1100, 0.06, 0.08, 'triangle', 0.06); }
  function sfxCount(go) { tone(go ? 880 : 620, 0, go ? 0.22 : 0.09, 'sine', 0.09); }
  function sfxFanfare() {
    var notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach(function (f, i) { tone(f, i * 0.11, 0.32, i === 4 ? 'triangle' : 'sine', 0.11); });
    tone(1568, 0.58, 0.5, 'sine', 0.07);
  }

  /* =====================================================================
     타이머 관리
     ===================================================================== */
  function schedule(fn, ms) {
    var id = setTimeout(function () {
      var i = state.timers.indexOf(id);
      if (i >= 0) state.timers.splice(i, 1);
      fn();
    }, ms);
    state.timers.push(id);
    return id;
  }
  function clearTimers() {
    state.timers.forEach(function (id) { clearTimeout(id); });
    state.timers = [];
  }

  /* =====================================================================
     화면 전환 · 단계 테마
     ===================================================================== */
  function showScreen(name) {
    state.screen = name;
    $('screenHome').hidden = name !== 'home';
    $('screenPlay').hidden = name !== 'play';
    $('screenResult').hidden = name !== 'result';
    if (name === 'home') { setPhase('home'); renderModeList(); }
  }
  function setPhase(p) {
    $('app').dataset.phase = p;
    document.body.dataset.phase = p;
  }

  /* =====================================================================
     홈 — 모드 카드
     ===================================================================== */
  function bestLine(key) {
    var b = state.save.best[key];
    if (!b) return '아직 기록이 없어요 — 첫 도전!';
    return '최고 ' + b.score + '점 · 정확도 ' + b.acc + '% · 두뇌 나이 ' + b.brainAge + '세';
  }

  function renderModeList() {
    var host = $('modeList');
    var html = '';
    MODE_KEYS.forEach(function (k) {
      var M = MODES[k];
      html += '<button class="mode-card" type="button" data-mode="' + k + '"'
        + ' style="--mc-ink:' + M.ink + ';--mc-soft:' + M.soft + ';--mc-line:' + M.line + '"'
        + ' aria-label="' + M.name + ' 모드 시작 — ' + M.desc + '">'
        + '<span class="mode-head">'
        +   '<span class="mode-emoji" aria-hidden="true">' + M.emoji + '</span>'
        +   '<span class="mode-name-row"><span class="mode-name">' + M.name + '</span><span class="mode-tag">' + M.tag + '</span></span>'
        +   '<span class="mode-go" aria-hidden="true">▶</span>'
        + '</span>'
        + '<span class="mode-desc">' + M.desc + '</span>'
        + '<span class="mode-tip">' + M.tip + '</span>'
        + '<span class="mode-best">' + bestLine(k) + '</span>'
        + '</button>';
    });
    host.innerHTML = html;
    Array.prototype.forEach.call(host.querySelectorAll('.mode-card'), function (btn) {
      btn.addEventListener('click', function () {
        ensureAudio();
        startRound(btn.getAttribute('data-mode'));
      });
    });
  }

  /* =====================================================================
     무작위 도우미
     ===================================================================== */
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* 두뇌 도전 진열대 — 비슷한(같은 색감·같은 코너) 묶음 3~4개로 12장을 채운다 */
  function pickHardShelf() {
    var groups = {};
    ITEMS.forEach(function (it) { (groups[it.group] = groups[it.group] || []).push(it); });
    var names = Object.keys(groups);
    shuffle(names);
    names.sort(function (a, b) { return groups[b].length - groups[a].length; });
    var chosen = [];
    var gi = 0;
    while (chosen.length < 12 && gi < names.length) {
      var g = shuffle(groups[names[gi]].slice());
      for (var k = 0; k < g.length && chosen.length < 12; k++) chosen.push(g[k]);
      gi++;
    }
    return chosen;
  }

  function makeRound() {
    var M = MODES[state.mode];
    var plan = state.plan;
    var targets, shelfItems;
    if (M.confusable === 'many') {
      shelfItems = pickHardShelf();
      /* 진열대의 모든 묶음에서 최소 1개씩은 기억 품목이 되게 그룹 라운드로빈으로 고른다
         → 오답(방해) 품목 전부가 기억 품목과 같은 묶음(같은 색감·같은 코너)이 된다 */
      var fg = {};
      shelfItems.forEach(function (it) { (fg[it.group] = fg[it.group] || []).push(it); });
      var gnames = shuffle(Object.keys(fg));
      gnames.forEach(function (g) {
        var arr = shuffle(fg[g]);
        arr.sort(function (a, b) {
          return (state.lastTargets.indexOf(a.id) >= 0 ? 1 : 0) - (state.lastTargets.indexOf(b.id) >= 0 ? 1 : 0);
        });
        fg[g] = arr;
      });
      var ordered = [], rIdx = 0;
      while (ordered.length < shelfItems.length) {
        var added = false;
        for (var gi = 0; gi < gnames.length; gi++) {
          var ga = fg[gnames[gi]];
          if (rIdx < ga.length) { ordered.push(ga[rIdx]); added = true; }
        }
        if (!added) break;
        rIdx++;
      }
      targets = ordered.slice(0, plan.count);
      shelfItems = shuffle(shelfItems.slice());
    } else {
      var pool = ITEMS.filter(function (it) { return state.lastTargets.indexOf(it.id) < 0; });
      shuffle(pool);
      targets = pool.slice(0, plan.count);
      var tIds = targets.map(function (t) { return t.id; });
      var tGroups = {};
      targets.forEach(function (t) { tGroups[t.group] = true; });
      var cand = ITEMS.filter(function (it) { return tIds.indexOf(it.id) < 0; });
      shuffle(cand);
      var same = [], other = [];
      cand.forEach(function (it) { (tGroups[it.group] ? same : other).push(it); });
      var need = plan.shelf - plan.count;
      var dist;
      if (M.confusable === 'some') {
        var k = Math.min(2, same.length, need);
        dist = same.slice(0, k).concat(other.slice(0, need - k));
      } else {
        dist = other.slice(0, need);
        if (dist.length < need) dist = dist.concat(same.slice(0, need - dist.length));
      }
      shelfItems = shuffle(targets.concat(dist));
    }
    state.targets = targets;
    state.shelfItems = shelfItems;
    state.picked = {};
    state.pickOrder = [];
  }

  /* =====================================================================
     그리기 — 외우기 목록 · 진열대 · 장바구니
     ===================================================================== */
  function renderMemorize() {
    var n = state.targets.length;
    var cols = n <= 3 ? n : (n === 4 ? 2 : (n <= 6 ? 3 : 4));
    var grid = $('memGrid');
    grid.dataset.cols = String(cols);
    grid.style.setProperty('--cols', String(cols));
    grid.innerHTML = state.targets.map(function (t) {
      return '<div class="mem-item" data-id="' + t.id + '">'
        + '<span class="mi-emoji" aria-hidden="true">' + t.emoji + '</span>'
        + '<span class="mi-name">' + t.name + '</span></div>';
    }).join('');
    Array.prototype.forEach.call(grid.querySelectorAll('.mem-item'), function (el, i) {
      el.style.animationDelay = Math.min(i, 6) * 18 + 'ms';
    });
    $('memCount').textContent = n + '개';
  }

  function renderShelf() {
    var m = state.shelfItems.length;
    var cols = (m === 6 || m === 9) ? 3 : 4;
    var shelf = $('shelf');
    shelf.dataset.cols = String(cols);
    shelf.style.gridTemplateColumns = 'repeat(' + cols + ', 1fr)';
    shelf.innerHTML = state.shelfItems.map(function (it) {
      return '<button class="shelf-card" type="button" data-id="' + it.id + '" aria-label="' + it.name + '">'
        + '<span class="sc-emoji" aria-hidden="true">' + it.emoji + '</span>'
        + '<span class="sc-name">' + it.name + '</span>'
        + '<span class="sc-mark" aria-hidden="true"></span></button>';
    }).join('');
    Array.prototype.forEach.call(shelf.querySelectorAll('.shelf-card'), function (b) {
      b.addEventListener('click', function () { onCardTap(b.getAttribute('data-id')); });
    });
  }

  function cardEl(id) {
    return document.querySelector('#shelf .shelf-card[data-id="' + id + '"]');
  }

  function renderBasket() {
    var n = state.plan ? state.plan.count : 0;
    var slots = '';
    for (var i = 0; i < n; i++) {
      var id = state.pickOrder[i];
      if (id) {
        var it = ITEM_BY_ID[id];
        slots += '<span class="slot filled" data-id="' + id + '" aria-label="' + it.name + ' 담김">' + it.emoji + '</span>';
      } else {
        slots += '<span class="slot empty" aria-hidden="true">+</span>';
      }
    }
    $('basketSlots').innerHTML = slots;
    var cnt = state.pickOrder.length;
    $('basketCount').textContent = cnt + ' / ' + n;
    var full = cnt >= n;
    $('basket').classList.toggle('is-full', full);
    $('pickPanel').classList.toggle('is-full', full);
    var btn = $('btnConfirm');
    btn.setAttribute('aria-disabled', full ? 'false' : 'true');
    btn.classList.toggle('is-ready', full);
  }

  /* =====================================================================
     HUD · 단계 배지 · 게이지
     ===================================================================== */
  function fmtSec(ms) { return (ms / 1000).toFixed(1); }

  function heartsHtml() {
    var M = MODES[state.mode];
    var s = '';
    for (var i = 0; i < M.hearts; i++) s += i < state.hearts ? '❤️' : '🤍';
    return '<span class="pb-hearts" id="pbHearts">' + s + '</span>';
  }
  function refreshHearts(animate) {
    var M = MODES[state.mode];
    var el = $('pbHearts');
    if (!el) return;
    var s = '';
    for (var i = 0; i < M.hearts; i++) s += i < state.hearts ? '❤️' : '🤍';
    el.textContent = s;
    if (animate) {
      el.classList.remove('lost'); void el.offsetWidth; el.classList.add('lost');
    }
  }

  function updatePhaseUi(mode) {
    var M = MODES[state.mode];
    var plan = state.plan || { count: 0, viewMs: 0, pickMs: 0 };
    var badge = $('phaseBadge');
    var html = '';
    if (mode === 'ready') {
      badge.dataset.phase = 'memorize'; setPhase('memorize');
      $('pbIco').textContent = '🧺'; $('pbWord').textContent = '준비하세요!';
      $('pbSub').textContent = '곧 장보기 목록이 나타나요!';
      if (M.hearts) html = heartsHtml();
    } else if (mode === 'memorize') {
      badge.dataset.phase = 'memorize'; setPhase('memorize');
      $('pbIco').textContent = '👀'; $('pbWord').textContent = '기억하세요!';
      $('pbSub').textContent = fmtSec(plan.viewMs) + '초 안에 장보기 목록을 외워요';
      html = (M.hearts ? heartsHtml() : '') + '<span class="pb-time" id="pbTime"></span>';
    } else if (mode === 'pick') {
      badge.dataset.phase = 'pick'; setPhase('pick');
      $('pbIco').textContent = '🛒'; $('pbWord').textContent = '골라 담으세요!';
      $('pbSub').textContent = '방금 본 ' + plan.count + '개만 — 진열대에서 고르세요';
      html = (M.hearts ? heartsHtml() : '') + (plan.pickMs ? '<span class="pb-time" id="pbTime"></span>' : '');
    } else if (mode === 'ok' || mode === 'bad') {
      badge.dataset.phase = mode; setPhase(mode);
      var lr = state.lastRound;
      if (mode === 'ok') {
        $('pbIco').textContent = '🎉';
        $('pbWord').textContent = (lr && lr.combo >= 3) ? ('딱 맞았어요! ' + lr.combo + '연속!') : '딱 맞았어요!';
        $('pbSub').textContent = '장바구니를 완벽하게 채웠어요!';
      } else if (lr && lr.timedOut) {
        $('pbIco').textContent = '⏰'; $('pbWord').textContent = '시간 초과!';
        $('pbSub').textContent = '놓친 품목을 확인해 보세요';
      } else {
        $('pbIco').textContent = '🧐'; $('pbWord').textContent = '아쉬워요!';
        $('pbSub').textContent = '틀린 품목과 놓친 품목을 확인해 보세요';
      }
      if (M.hearts) html = heartsHtml();
    }
    $('pbExtra').innerHTML = html;
    state.pbCache = {};
    updatePbTime(true);
    updatePhaseBar(true);
  }

  function updatePbTime(force) {
    var el = $('pbTime');
    if (!el) return;
    var txt = '', warn = false;
    if (state.phase === 'memorize') {
      txt = (Math.max(0, state.viewLeft) / 1000).toFixed(1) + '초';
      warn = state.viewLeft <= 1000;
    } else if (state.phase === 'pick' && state.plan && state.plan.pickMs) {
      txt = Math.ceil(Math.max(0, state.pickLeft) / 1000) + '초';
      warn = state.pickLeft <= 3000;
    }
    if (state.pbCache.time !== txt) { state.pbCache.time = txt; el.textContent = txt; }
    if (force || state.pbCache.timeWarn !== warn) { state.pbCache.timeWarn = warn; el.classList.toggle('warn', warn); }
  }

  function updatePhaseBar(force) {
    var bar = $('phaseBar'), fill = $('phaseBarFill');
    var show = false, frac = 0;
    if (state.screen === 'play' && state.plan) {
      if (state.phase === 'memorize') { show = true; frac = state.viewLeft / state.plan.viewMs; }
      else if (state.phase === 'pick' && state.plan.pickMs) { show = true; frac = state.pickLeft / state.plan.pickMs; }
    }
    frac = Math.max(0, Math.min(1, frac));
    bar.style.visibility = show ? 'visible' : 'hidden';
    fill.style.width = (frac * 100).toFixed(1) + '%';
    var lvl = frac > 0.5 ? 'high' : (frac > 0.25 ? 'mid' : 'low');
    if (force || bar.dataset.level !== lvl) bar.dataset.level = lvl;
  }

  function updateHud(force) {
    var M = MODES[state.mode];
    if (!M) return;
    var c = state.hudCache;
    var r = Math.max(1, state.round || 1);
    if (force || c.round !== r || c.mode !== state.mode) {
      c.round = r; c.mode = state.mode;
      $('hudMain').innerHTML = r + '<small> / ' + M.rounds + '</small>';
    }
    var label = state.phase === 'pick' ? '고르기' : ((state.phase === 'feedback' || state.phase === 'end') ? '결과' : '외우기');
    var sub = M.name + ' · ' + label;
    if (force || c.sub !== sub) { c.sub = sub; $('hudSub').textContent = sub; }
    var done = (state.phase === 'feedback' || state.phase === 'end') ? r : r - 1;
    var pct = Math.round(Math.max(0, Math.min(100, done / M.rounds * 100)));
    if (force || c.pct !== pct) { c.pct = pct; $('hudBarFill').style.width = pct + '%'; }
  }

  function flashBadge() {
    var b = $('phaseBadge');
    b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash');
    schedule(function () { b.classList.remove('flash'); }, 640);
  }
  function bounce(el, cls) {
    if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    schedule(function () { el.classList.remove(cls); }, 460);
  }

  /* =====================================================================
     라운드 시작 · 준비 카운트다운 · 외우기
     ===================================================================== */
  function startRound(modeKey) {
    var M = MODES[modeKey];
    if (!M) return;
    ensureAudio();
    clearTimers();
    state.mode = modeKey;
    state.round = 0;
    state.phase = 'idle';
    state.paused = false;
    state.locked = true;
    state.hearts = M.hearts;
    state.correctTotal = 0; state.wrongTotal = 0; state.missedTotal = 0; state.targetTotal = 0;
    state.perfectRounds = 0; state.combo = 0; state.maxCombo = 0; state.bonus = 0; state.score = 0;
    state.history = []; state.lastTargets = []; state.lastRound = null; state.result = null;
    state.picked = {}; state.pickOrder = []; state.targets = []; state.shelfItems = [];
    state.viewLeft = 0; state.pickLeft = 0; state.lastTickSec = -1;
    state.hudCache = {}; state.pbCache = {};
    $('pauseOverlay').hidden = true;
    $('heartPop').hidden = true;
    $('redFlash').classList.remove('show');
    $('countDown').hidden = true;
    $('roundFb').hidden = true;
    $('memPanel').hidden = true;
    $('pickPanel').hidden = true;
    $('basket').hidden = false;
    $('btnConfirm').hidden = false;
    $('pickPanel').classList.remove('is-full');
    $('shelf').innerHTML = ''; $('memGrid').innerHTML = ''; $('basketSlots').innerHTML = '';
    $('toast').hidden = true;
    showScreen('play');
    nextRound();
  }

  function nextRound() {
    var M = MODES[state.mode];
    if (state.round >= M.rounds || (M.hearts && state.hearts <= 0)) { finishRound(); return; }
    clearTimers();
    state.round++;
    state.plan = M.plan[state.round - 1];
    makeRound();
    state.lastRound = null;
    state.pbCache = {};
    $('redFlash').classList.remove('show');
    $('heartPop').hidden = true;
    $('roundFb').hidden = true;
    $('memPanel').hidden = true;
    $('pickPanel').hidden = true;
    $('shelf').innerHTML = '';
    $('memGrid').innerHTML = '';
    $('pickPanel').classList.remove('is-full');
    state.phase = 'ready';
    state.locked = true;
    updateHud(true);
    updatePhaseUi('ready');
    runReady(state.round === 1 ? ['3', '2', '1', '시작!'] : ['준비!']);
  }

  function runReady(seq) {
    var cd = $('countDown'), num = $('cdNum');
    var i = 0;
    function step() {
      if (state.screen !== 'play' || state.phase !== 'ready') { cd.hidden = true; return; }
      if (i >= seq.length) { cd.hidden = true; beginMemorize(); return; }
      var txt = seq[i];
      num.textContent = txt;
      cd.classList.toggle('go', txt === '시작!' || txt === '준비!');
      cd.hidden = false;
      cd.classList.remove('pop'); void cd.offsetWidth; cd.classList.add('pop');
      sfxCount(txt === '시작!');
      var wait = txt === '준비!' ? 700 : (txt === '시작!' ? 460 : 560);
      i++;
      schedule(step, wait);
    }
    step();
  }

  function beginMemorize() {
    if (state.phase !== 'ready') return;
    state.phase = 'memorize';
    state.viewLeft = state.plan.viewMs;
    state.lastTickSec = -1;
    $('memPanel').hidden = false;
    $('pickPanel').hidden = true;
    renderMemorize();
    updatePhaseUi('memorize');
    updateHud(true);
    sfxLook();
    state.locked = false;
  }

  /* =====================================================================
     고르기 단계
     ===================================================================== */
  function beginPick(skipped) {
    if (state.phase !== 'memorize') return;
    state.phase = 'pick';
    state.viewLeft = 0;
    state.pickLeft = state.plan.pickMs || 0;
    state.lastTickSec = -1;
    $('memPanel').hidden = true;
    $('pickPanel').hidden = false;
    $('roundFb').hidden = true;
    $('basket').hidden = false;
    $('btnConfirm').hidden = false;
    $('pickPanel').classList.remove('is-full');
    renderShelf();
    renderBasket();
    updatePhaseUi('pick');
    updateHud(true);
    if (skipped) sfxSkip(); else sfxReveal();
    flashBadge();
    state.locked = false;
  }

  function skipView() {
    if (state.screen !== 'play' || state.phase !== 'memorize' || state.locked || state.paused) return;
    beginPick(true);
  }

  function onCardTap(id) {
    if (state.screen !== 'play' || state.phase !== 'pick' || state.locked || state.paused) return;
    if (!ITEM_BY_ID[id]) return;
    var idx = state.pickOrder.indexOf(id);
    var card = cardEl(id);
    if (idx >= 0) {
      state.pickOrder.splice(idx, 1);
      delete state.picked[id];
      if (card) {
        card.classList.remove('picked', 'pop');
        var mk0 = card.querySelector('.sc-mark'); if (mk0) mk0.textContent = '';
      }
      sfxRemove();
      renderBasket();
      return;
    }
    if (state.pickOrder.length >= state.plan.count) {
      sfxFull();
      bounce($('basket'), 'shake');
      toast('장바구니가 가득 찼어요!\n하나를 빼고 다시 골라 주세요');
      if (card) bounce(card, 'nudge');
      return;
    }
    state.pickOrder.push(id);
    state.picked[id] = true;
    if (card) {
      card.classList.remove('picked', 'pop'); void card.offsetWidth;
      card.classList.add('picked', 'pop');
      var mk1 = card.querySelector('.sc-mark'); if (mk1) mk1.textContent = '✓';
    }
    sfxPut();
    renderBasket();
  }

  function confirmPick() {
    if (state.screen !== 'play' || state.phase !== 'pick' || state.locked || state.paused) return;
    var n = state.plan.count;
    if (state.pickOrder.length < n) {
      sfxFull();
      bounce($('btnConfirm'), 'shake');
      toast('장바구니에 ' + n + '개를 채워 주세요! (' + state.pickOrder.length + ' / ' + n + ')');
      return;
    }
    evaluateRound(false);
  }

  /* =====================================================================
     채점 · 라운드 결과
     ===================================================================== */
  function markShelf(correct, wrong, missed) {
    $('pickPanel').classList.remove('is-full');
    Array.prototype.forEach.call(document.querySelectorAll('#shelf .shelf-card'), function (c) {
      var id = c.getAttribute('data-id');
      c.classList.remove('pop', 'nudge', 'picked');
      var mark = c.querySelector('.sc-mark');
      if (correct.indexOf(id) >= 0) { c.classList.add('res-ok'); mark.textContent = '✓'; }
      else if (wrong.indexOf(id) >= 0) { c.classList.add('res-bad'); mark.textContent = '✕'; }
      else if (missed.indexOf(id) >= 0) { c.classList.add('res-miss'); mark.textContent = '놓침'; }
      else { c.classList.add('res-dim'); mark.textContent = ''; }
    });
  }

  function fillRoundFb(lr) {
    var fb = $('roundFb');
    fb.classList.remove('ok', 'bad');
    fb.classList.add(lr.perfect ? 'ok' : 'bad');
    var M = MODES[state.mode];
    var ico, title;
    if (lr.perfect) {
      ico = lr.comboBonus > 0 ? '🔥' : '🎉';
      title = (lr.combo >= 3) ? ('딱 맞아요! ' + lr.combo + '연속!') : '딱 맞아요!';
    } else if (lr.timedOut) { ico = '⏰'; title = '시간 초과!'; }
    else if (lr.correct.length > 0) { ico = '🧐'; title = '거의 다 왔어요!'; }
    else { ico = '😢'; title = '아쉬워요!'; }
    $('rfbEmoji').textContent = ico;
    $('rfbTitle').textContent = title;
    $('rfbPoints').textContent = '+' + lr.roundPoints + '점';

    var detail = '';
    if (lr.perfect) {
      detail = lr.correct.length + '개 모두 기억했어요!';
      var extras = ['완벽 보너스 +10'];
      if (lr.comboBonus > 0) extras.push(lr.combo + '연속 보너스 +' + lr.comboBonus);
      detail += ' · ' + extras.join(' · ');
    } else {
      var parts = [lr.correct.length + '개 맞힘'];
      if (lr.wrong.length) parts.push(lr.wrong.length + '개 틀림');
      if (lr.missed.length) parts.push(lr.missed.length + '개 놓침');
      if (lr.heartsLost) parts.push('❤️ 하트 -1');
      detail = parts.join(' · ');
    }
    $('rfbDetail').textContent = detail;

    var lines = [];
    function nm(id) { var it = ITEM_BY_ID[id]; return it.emoji + ' ' + it.name; }
    if (lr.wrong.length) lines.push('<div>❌ 틀린 품목: ' + lr.wrong.map(nm).join(' · ') + '</div>');
    if (lr.missed.length) lines.push('<div>💡 놓친 품목: ' + lr.missed.map(nm).join(' · ') + '</div>');
    $('rfbMissed').innerHTML = lines.join('');

    var endNow = (state.round >= M.rounds) || (M.hearts && state.hearts <= 0);
    $('btnNext').textContent = endNow ? '결과 보기 🏁' : '다음 라운드 ▶';
  }

  function showHeartPop() {
    var hp = $('heartPop');
    hp.hidden = false;
    hp.classList.remove('show'); void hp.offsetWidth; hp.classList.add('show');
    schedule(function () { hp.hidden = true; }, 900);
  }
  function flashRed() {
    var rf = $('redFlash');
    rf.classList.remove('show'); void rf.offsetWidth; rf.classList.add('show');
  }

  function evaluateRound(timedOut) {
    if (state.phase !== 'pick') return;
    var M = MODES[state.mode], plan = state.plan;
    state.locked = true;
    state.phase = 'feedback';
    state.pickLeft = 0;

    var pickedIds = state.pickOrder.slice();
    var targetIds = state.targets.map(function (t) { return t.id; });
    var correct = [], wrong = [], missed = [];
    pickedIds.forEach(function (id) {
      if (targetIds.indexOf(id) >= 0) correct.push(id); else wrong.push(id);
    });
    targetIds.forEach(function (id) {
      if (pickedIds.indexOf(id) < 0) missed.push(id);
    });

    var perfect = !timedOut && wrong.length === 0 && missed.length === 0;
    var roundScore = correct.length * 10;
    var comboBonus = 0, heartsLost = 0;
    if (perfect) {
      roundScore += 10;
      state.combo++;
      if (state.combo > state.maxCombo) state.maxCombo = state.combo;
      state.perfectRounds++;
      if (M.combo) {
        if (state.combo >= 8) comboBonus = 15;
        else if (state.combo >= 5) comboBonus = 10;
        else if (state.combo >= 3) comboBonus = 5;
        state.bonus += comboBonus;
      }
    } else {
      state.combo = 0;
      if (M.hearts) { heartsLost = 1; state.hearts = Math.max(0, state.hearts - 1); }
    }
    var total = roundScore + comboBonus;
    state.score += total;
    state.correctTotal += correct.length;
    state.wrongTotal += wrong.length;
    state.missedTotal += missed.length;
    state.targetTotal += plan.count;
    state.lastTargets = targetIds.slice();

    state.lastRound = {
      round: state.round, perfect: perfect, timedOut: !!timedOut,
      correct: correct, wrong: wrong, missed: missed,
      roundScore: roundScore, comboBonus: comboBonus, roundPoints: total,
      heartsLost: heartsLost, combo: state.combo
    };
    state.history.push(state.lastRound);

    markShelf(correct, wrong, missed);
    $('toast').hidden = true;
    $('basket').hidden = true;
    $('btnConfirm').hidden = true;
    $('roundFb').hidden = false;
    fillRoundFb(state.lastRound);
    updatePhaseUi(perfect ? 'ok' : 'bad');
    updateHud(true);

    if (timedOut) { sfxTimeout(); flashRed(); }
    else if (perfect) { sfxCorrect(); }
    else { sfxWrong(); }
    if (heartsLost) { refreshHearts(true); showHeartPop(); }
  }

  function advanceFromFeedback() {
    if (state.screen !== 'play' || state.phase !== 'feedback') return;
    var M = MODES[state.mode];
    if (state.round >= M.rounds || (M.hearts && state.hearts <= 0)) { finishRound(); return; }
    nextRound();
  }

  /* =====================================================================
     시간 흐름 (요청 프레임 루프)
     ===================================================================== */
  var lastFrame = performance.now();
  function loop() {
    var now = performance.now();
    var dt = now - lastFrame;
    lastFrame = now;
    if (dt > 200) dt = 200;
    if (state.screen === 'play' && !state.paused && !state.locked) {
      if (state.phase === 'memorize') {
        state.viewLeft = Math.max(0, state.viewLeft - dt);
        var sec = Math.ceil(state.viewLeft / 1000);
        if (state.viewLeft <= 2000 && sec !== state.lastTickSec) {
          state.lastTickSec = sec;
          if (sec > 0) sfxTick();
        }
        updatePhaseBar(false);
        updatePbTime(false);
        if (state.viewLeft <= 0) beginPick(false);
      } else if (state.phase === 'pick' && state.plan && state.plan.pickMs) {
        state.pickLeft = Math.max(0, state.pickLeft - dt);
        var ps = Math.ceil(state.pickLeft / 1000);
        if (state.pickLeft <= 3000 && ps !== state.lastTickSec) {
          state.lastTickSec = ps;
          if (ps > 0) sfxTick();
        }
        updatePhaseBar(false);
        updatePbTime(false);
        if (state.pickLeft <= 0) evaluateRound(true);
      }
    }
    requestAnimationFrame(loop);
  }

  /* =====================================================================
     잠시 쉬기 · 그만하기
     ===================================================================== */
  function pauseGame() {
    if (state.screen !== 'play' || state.paused) return;
    if (state.phase !== 'memorize' && state.phase !== 'pick') return;
    if (state.locked) return;
    state.paused = true;
    $('pauseOverlay').hidden = false;
  }
  function resumeGame() {
    if (!state.paused) return;
    state.paused = false;
    $('pauseOverlay').hidden = true;
  }
  function quitToHome() {
    clearTimers();
    state.paused = false;
    state.phase = 'idle';
    state.locked = true;
    $('pauseOverlay').hidden = true;
    $('countDown').hidden = true;
    showScreen('home');
  }

  /* =====================================================================
     결과 계산과 저장
     ===================================================================== */
  function cheerOf(acc) {
    if (acc >= 90) return { emoji: '🌟', title: '어메이징! 기억력 최고!', cheer: '방금 본 품목을 척척! 두뇌가 반짝반짝 젊어졌어요.' };
    if (acc >= 75) return { emoji: '🎉', title: '참 잘했어요!', cheer: '장바구니를 알차게 챙겼어요. 오늘 두뇌를 든든하게 깨웠어요.' };
    if (acc >= 55) return { emoji: '👍', title: '잘하고 계세요!', cheer: '한 품목 한 품목이 두뇌에 좋은 운동이에요. 내일 한 번 더 해 볼까요?' };
    return { emoji: '🌱', title: '첫걸음부터 멋져요!', cheer: '오늘도 두뇌를 깨운 것만으로 충분해요. 천천히 하면 더 좋아져요.' };
  }

  function isBetter(res, prev) {
    if (!prev) return true;
    if (res.score !== prev.score) return res.score > (prev.score || 0);
    if (res.acc !== prev.acc) return res.acc > (prev.acc || 0);
    if (res.perfect !== prev.perfect) return res.perfect > (prev.perfect || 0);
    return false;
  }

  function finishRound() {
    if (state.phase === 'end' || state.screen !== 'play') return;
    state.phase = 'end';
    state.locked = true;
    clearTimers();
    state.paused = false;
    $('pauseOverlay').hidden = true;
    $('countDown').hidden = true;

    var M = MODES[state.mode];
    var played = state.history.length;
    var acc = state.targetTotal ? Math.round(state.correctTotal / state.targetTotal * 100) : 0;
    var perfectRate = played ? state.perfectRounds / played : 0;
    var outOfHearts = !!(M.hearts && state.hearts <= 0);
    var brainAge = Math.max(28, Math.min(68, Math.round(30 + (100 - acc) * 0.45 + (1 - perfectRate) * 8)));
    var res = {
      mode: state.mode,
      roundsTotal: M.rounds,
      roundsPlayed: played,
      correct: state.correctTotal,
      targets: state.targetTotal,
      wrong: state.wrongTotal,
      missed: state.missedTotal,
      acc: acc,
      perfect: state.perfectRounds,
      score: state.score,
      bonus: state.bonus,
      maxCombo: state.maxCombo,
      heartsLeft: state.hearts,
      heartsMax: M.hearts,
      outOfHearts: outOfHearts,
      brainAge: brainAge
    };
    var prev = state.save.best[state.mode] || null;
    res.prevBest = prev;
    res.isNewBest = isBetter(res, prev);
    if (res.isNewBest) {
      state.save.best[state.mode] = {
        score: res.score, acc: res.acc, correct: res.correct, targets: res.targets,
        perfect: res.perfect, rounds: res.roundsPlayed, maxCombo: res.maxCombo,
        brainAge: res.brainAge, date: Date.now()
      };
    }
    state.save.plays = (state.save.plays || 0) + 1;
    persist();
    res.best = state.save.best[state.mode];
    state.result = res;
    sfxFanfare();
    schedule(function () { showResult(res); }, 620);
  }

  /* =====================================================================
     결과 화면
     ===================================================================== */
  function statCard(label, valueHtml, note, highlight) {
    return '<div class="stat' + (highlight ? ' highlight' : '') + '">'
      + '<div class="s-label">' + label + '</div>'
      + '<div class="s-value">' + valueHtml + '</div>'
      + (note ? '<div class="s-note">' + note + '</div>' : '')
      + '</div>';
  }

  function showResult(r) {
    var M = MODES[r.mode];
    var ch = cheerOf(r.acc);
    $('resEmoji').textContent = r.outOfHearts ? '❤️‍🩹' : ch.emoji;
    $('resTitle').textContent = r.outOfHearts ? '하트를 다 썼어요!' : ch.title;
    $('resMode').textContent = M.name + ' · ' + r.roundsPlayed + '라운드' + (r.outOfHearts ? ' · 하트 소진' : '');
    $('brainAgeNum').textContent = r.brainAge + '세';
    $('resCheer').textContent = r.outOfHearts ? ('하트를 다 써서 여기까지 왔어요. ' + ch.cheer) : ch.cheer;
    $('newRecord').hidden = !r.isNewBest;

    var html = '';
    var scoreNote = r.bonus > 0 ? ('연속 보너스 +' + r.bonus + '점') : '품목 10점 · 완벽 +10점';
    html += statCard('기억 점수', r.score + '<small>점</small>', scoreNote, true);
    html += statCard('맞힌 품목', r.correct + '<small> / ' + r.targets + '개</small>', '틀림 ' + r.wrong + ' · 놓침 ' + r.missed);
    html += statCard('정확도', r.acc + '<small>%</small>', '');
    html += statCard('완벽 라운드', r.perfect + '<small> / ' + r.roundsPlayed + '판</small>', '');
    html += statCard('최고 연속', r.maxCombo + '<small>연속</small>', '');
    html += statCard('최고 기록', r.best.score + '<small>점</small>', r.isNewBest ? '🏆 새 기록!' : '이 모드 최고', r.isNewBest);
    $('stats').innerHTML = html;
    showScreen('result');
    setPhase('home');
  }

  /* =====================================================================
     공유 (클립보드 텍스트)
     ===================================================================== */
  function shareText(r) {
    var M = MODES[r.mode];
    var lines = [];
    lines.push('🛒 시장바구니 기억하기 — ' + M.name + '(' + M.tag + ')');
    lines.push('기억 점수 ' + r.score + '점 · 정확도 ' + r.acc + '% · 완벽 ' + r.perfect + '/' + r.roundsPlayed + '라운드');
    lines.push('최고 ' + r.maxCombo + '연속 · 두뇌 나이 ' + r.brainAge + '세');
    lines.push('나도 도전해 볼래? https://play.hancum.com/games/market-memory/');
    return lines.join('\n');
  }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2400);
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      toast(ok ? '기록을 복사했어요!\n가족·친구에게 붙여 보내세요' : '공유 문구를 만들지 못했어요. 화면을 찍어 보내 주세요');
    } catch (e) {
      toast('공유 문구를 만들지 못했어요. 화면을 찍어 보내 주세요');
    }
  }
  function copyShare() {
    if (!state.result) return;
    var text = shareText(state.result);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('기록을 복사했어요!\n가족·친구에게 붙여 보내세요');
      }, function () { legacyCopy(text); });
    } else {
      legacyCopy(text);
    }
  }

  /* =====================================================================
     소리 켜기/끄기
     ===================================================================== */
  function renderMute() {
    var on = !!state.save.sound;
    ['btnMuteHome', 'btnMutePlay', 'btnMuteResult'].forEach(function (id) {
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
    if (state.save.sound) { ensureAudio(); sfxTick(); }
  }

  /* =====================================================================
     이벤트 연결
     ===================================================================== */
  function bind() {
    $('btnMuteHome').addEventListener('click', toggleMute);
    $('btnMutePlay').addEventListener('click', toggleMute);
    $('btnMuteResult').addEventListener('click', toggleMute);

    $('btnPause').addEventListener('click', pauseGame);
    $('btnResume').addEventListener('click', resumeGame);
    $('btnQuit').addEventListener('click', quitToHome);

    $('btnSkipView').addEventListener('click', skipView);
    $('btnConfirm').addEventListener('click', confirmPick);
    $('btnNext').addEventListener('click', advanceFromFeedback);

    $('btnRetry').addEventListener('click', function () {
      ensureAudio();
      startRound(state.result ? state.result.mode : state.mode);
    });
    $('btnOtherMode').addEventListener('click', function () { showScreen('home'); });
    $('btnResultHome').addEventListener('click', function () { showScreen('home'); });
    $('btnShare').addEventListener('click', copyShare);

    // 더블탭 확대 방지
    document.addEventListener('dblclick', function (e) { e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

    // 다른 앱으로 갔다 오면 시간이 흐르지 않도록 자동으로 잠시 쉬기
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && state.screen === 'play' && !state.paused &&
          (state.phase === 'memorize' || state.phase === 'pick') && !state.locked) pauseGame();
    });
  }

  /* =====================================================================
     검증용 훅
     ===================================================================== */
  window.__MM = {
    state: function () {
      var M = MODES[state.mode];
      return {
        screen: state.screen, mode: state.mode, phase: state.phase, paused: state.paused, locked: state.locked,
        round: state.round, rounds: M ? M.rounds : 0,
        plan: state.plan ? { count: state.plan.count, viewMs: state.plan.viewMs, shelf: state.plan.shelf, pickMs: state.plan.pickMs } : null,
        targets: state.targets.map(function (t) { return { id: t.id, name: t.name, emoji: t.emoji, group: t.group }; }),
        shelf: state.shelfItems.map(function (t) { return { id: t.id, name: t.name, emoji: t.emoji, group: t.group }; }),
        pickOrder: state.pickOrder.slice(),
        hearts: state.hearts, heartsMax: M ? M.hearts : 0,
        viewLeft: Math.round(state.viewLeft), pickLeft: Math.round(state.pickLeft),
        correctTotal: state.correctTotal, wrongTotal: state.wrongTotal, missedTotal: state.missedTotal,
        targetTotal: state.targetTotal, perfectRounds: state.perfectRounds,
        combo: state.combo, maxCombo: state.maxCombo, bonus: state.bonus, score: state.score,
        lastRound: state.lastRound,
        history: state.history.map(function (h) {
          return { round: h.round, perfect: h.perfect, timedOut: h.timedOut, correct: h.correct.slice(), wrong: h.wrong.slice(), missed: h.missed.slice(), roundScore: h.roundScore, comboBonus: h.comboBonus, roundPoints: h.roundPoints, heartsLost: h.heartsLost, combo: h.combo };
        }),
        result: state.result,
        save: state.save,
        audio: !!AC,
        audioState: AC ? AC.state : null,
        appPhase: $('app').dataset.phase
      };
    },
    modes: MODE_KEYS.map(function (k) {
      var M = MODES[k];
      return { key: M.key, name: M.name, tag: M.tag, rounds: M.rounds, hearts: M.hearts, combo: M.combo, confusable: M.confusable, desc: M.desc, tip: M.tip, plan: M.plan };
    }),
    items: ITEMS
  };

  /* =====================================================================
     시작
     ===================================================================== */
  loadSave();
  renderMute();
  bind();
  setPhase('home');
  renderModeList();
  requestAnimationFrame(loop);
})();
