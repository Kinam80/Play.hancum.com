/* =====================================================================
   틀린 그림 찾기 — 화면과 놀이 (game.js)
   ---------------------------------------------------------------------
   · 모드 4가지(쉬움·노멀·하드·헬) × 스테이지 3개 = 12판 (샘플).
   · 왼쪽 그림 A는 원본, 오른쪽 그림 B는 모든 차이가 적용된 그림.
   · A·B 어느 쪽이든 다른 곳을 톡 누르면 찾은 것으로 표시된다.
   · 틀리면 기회(하트)가 하나 줄고, 0이 되면 실패 카드.
   · 힌트는 남은 차이 하나에 노란 점선 고리를 보여 준다.
   · 확대 보기(2배)에서 끌어 옮기며 미세한 차이를 찾을 수 있다.
   · 클리어 기록과 소리 설정은 localStorage('sd.save.v1')에 남는다.
   ===================================================================== */
(function () {
  'use strict';

  var ART = window.SDArt;
  var $ = function (id) { return document.getElementById(id); };

  var SAVE_KEY = 'sd.save.v1';
  var META = {
    easy: { name: '쉬움', emoji: '🌿', color: '#3fae7d', soft: '#dcf3e8',
      title: '쉬움 — 한눈에 보이는 큰 차이 3곳',
      line: '큼직한 색 변화·사라진 물건 <b>3곳</b> · 실수 <b>5번</b>까지 · 힌트 <b>3번</b>' },
    normal: { name: '노멀', emoji: '🌙', color: '#d99a22', soft: '#fdf0d2',
      title: '노멀 — 소품의 변화 5곳',
      line: '색·방향·개수·모양·무늬 <b>5곳</b> · 실수 <b>4번</b>까지 · 힌트 <b>3번</b>' },
    hard: { name: '하드', emoji: '🍂', color: '#e8743c', soft: '#fde3d3',
      title: '하드 — 빽빽한 장면 속 작은 차이 7곳',
      line: '비슷한 색·작은 디테일·각도·크기 <b>7곳</b> · 실수 <b>3번</b>까지 · 힌트 <b>2번</b>' },
    hell: { name: '헬', emoji: '🔥', color: '#d94b5f', soft: '#fadfe3',
      title: '헬 — 고밀도 장면 속 미세한 차이 10곳',
      line: '색조·각도·눈빛·개수 미세 변화 <b>10곳</b> · 실수 <b>2번</b>까지 · 힌트 <b>1번</b>' }
  };

  var state = {
    screen: 'home',
    mode: 'easy',
    idx: 0,
    scene: null,
    found: [],
    chances: 0, maxChances: 0,
    hints: 0, maxHints: 0,
    mistakes: 0, hintsUsed: 0,
    locked: false,
    wrong: null,
    hint: null,
    zoomOpen: false, zoomPanel: 'a',
    save: { cleared: {}, sound: true }
  };

  var uid = 0;
  var el = {};
  var timers = { wrong: 0, hint: 0, end: 0 };

  /* =====================================================================
     효과음 (아주 부드러운 사인파 차임 — 귀를 찌르지 않게 낮은 음량)
     ===================================================================== */
  var AC = null;
  function actx() {
    if (!state.save.sound) return null;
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
  function blip(freq, delay, dur, vol, type, toFreq) {
    var a = actx(); if (!a) return;
    try {
      var t0 = a.currentTime + (delay || 0);
      var o = a.createOscillator(), g = a.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (toFreq) o.frequency.exponentialRampToValueAtTime(toFreq, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.05, t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(a.destination);
      o.start(t0); o.stop(t0 + dur + 0.04);
    } catch (e) { /* 소리는 덤 — 실패해도 게임은 진행 */ }
  }
  var sfx = {
    found: function (n) {
      var step = Math.min(Math.max(n - 1, 0), 9);
      var base = 523.25 * Math.pow(2, step / 12);
      blip(base, 0, 0.22, 0.065, 'sine');
      blip(base * 1.5, 0.07, 0.3, 0.05, 'sine');
    },
    wrong: function () { blip(210, 0, 0.22, 0.065, 'triangle', 140); },
    hint: function () { blip(880, 0, 0.28, 0.045, 'sine'); blip(1174.7, 0.1, 0.32, 0.035, 'sine'); },
    clear: function () { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(function (f, i) { blip(f, i * 0.095, 0.42, 0.055, 'sine'); }); },
    fail: function () { [392, 329.6, 261.6].forEach(function (f, i) { blip(f, i * 0.14, 0.36, 0.05, 'sine'); }); }
  };

  /* =====================================================================
     저장
     ===================================================================== */
  function ensureSaveShape() {
    ART.MODES.forEach(function (m) {
      if (!Array.isArray(state.save.cleared[m.id])) state.save.cleared[m.id] = [false, false, false];
    });
  }
  function loadSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          state.save.sound = o.sound !== false;
          var c = o.cleared || {};
          ART.MODES.forEach(function (m) {
            var arr = [false, false, false];
            if (Array.isArray(c[m.id])) for (var i = 0; i < 3; i++) arr[i] = !!c[m.id][i];
            state.save.cleared[m.id] = arr;
          });
        }
      }
    } catch (e) { /* 저장이 막혀 있어도 게임은 그대로 동작 */ }
    ensureSaveShape();
  }
  function persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ cleared: state.save.cleared, sound: state.save.sound }));
    } catch (e) { /* 무시 */ }
  }

  /* =====================================================================
     공통 도우미
     ===================================================================== */
  function modeIndex(id) {
    for (var i = 0; i < ART.MODES.length; i++) if (ART.MODES[i].id === id) return i;
    return 0;
  }
  function diffById(id) {
    var ds = state.scene ? state.scene.diffs : [];
    for (var i = 0; i < ds.length; i++) if (ds[i].id === id) return ds[i];
    return null;
  }
  function markR(d) {
    if (d.mr) return d.mr;
    return Math.min(42, Math.max(15, d.r * 0.8));
  }
  function clearTimers() {
    if (timers.wrong) { clearTimeout(timers.wrong); timers.wrong = 0; }
    if (timers.hint) { clearTimeout(timers.hint); timers.hint = 0; }
    if (timers.end) { clearTimeout(timers.end); timers.end = 0; }
  }
  function setMsg(text, cls) {
    var m = el.msg;
    if (!m) return;
    m.textContent = text;
    m.className = 'msg' + (cls ? ' ' + cls : '');
    // 다시 튀어 오르는 애니메이션
    m.classList.remove('bump');
    void m.offsetWidth;
    if (text) m.classList.add('bump');
  }
  function rectOf(sel) {
    var e = document.querySelector(sel);
    if (!e) return null;
    var r = e.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  }

  /* =====================================================================
     그림 위 표시(찾음 · 힌트 · 오답)
     ===================================================================== */
  function sparkles(cx, cy, r) {
    var spots = [[-0.74, -0.74, 5.4, 1], [0.8, -0.48, 4.4, 2], [0.5, 0.82, 5.0, 3], [-0.82, 0.52, 4.0, 2]];
    var out = '';
    spots.forEach(function (q, i) {
      var x = Math.round((cx + q[0] * r) * 10) / 10, y = Math.round((cy + q[1] * r) * 10) / 10, s = q[2];
      out += '<path class="spark s' + q[3] + '" style="animation-delay:' + (i * 0.22) + 's" d="M ' + x + ' ' + (y - s) + ' Q ' + x + ' ' + y + ' ' + (x + s) + ' ' + y + ' Q ' + x + ' ' + y + ' ' + x + ' ' + (y + s) + ' Q ' + x + ' ' + y + ' ' + (x - s) + ' ' + y + ' Q ' + x + ' ' + y + ' ' + x + ' ' + (y - s) + ' Z"/>';
    });
    return out;
  }

  function foundMarkSvg(d) {
    var r = markR(d);
    var bx = Math.round((d.x + r * 0.76) * 10) / 10;
    var by = Math.round((d.y - r * 0.76) * 10) / 10;
    return '<g class="found-mark">' +
      '<circle class="ring-halo" cx="' + d.x + '" cy="' + d.y + '" r="' + r + '"/>' +
      '<circle class="ring-shine" cx="' + d.x + '" cy="' + d.y + '" r="' + (r + 5) + '"/>' +
      '<circle class="ring-line" cx="' + d.x + '" cy="' + d.y + '" r="' + r + '"/>' +
      '<g transform="translate(' + bx + ' ' + by + ')">' +
      '<circle r="8.4" fill="#2fae7c" stroke="#ffffff" stroke-width="2.4"/>' +
      '<path d="M -3.8 0.2 L -1.1 2.9 L 3.9 -2.9" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</g>' + sparkles(d.x, d.y, r) + '</g>';
  }

  function marksHtml(key) {
    if (!state.scene) return '';
    var s = '';
    state.found.forEach(function (id) {
      var d = diffById(id);
      if (d) s += foundMarkSvg(d);
    });
    if (state.hint && state.hint.d) {
      var h = state.hint.d, hr = Math.max(markR(h) + 7, 27);
      s += '<circle class="hint-halo" cx="' + h.x + '" cy="' + h.y + '" r="' + hr + '"/>' +
        '<circle class="hint-ring" cx="' + h.x + '" cy="' + h.y + '" r="' + hr + '"/>' +
        '<circle class="hint-ring" cx="' + h.x + '" cy="' + h.y + '" r="' + Math.round(hr * 0.56) + '" style="animation-direction:reverse"/>';
    }
    if (state.wrong && state.wrong.panel === key) {
      var w = state.wrong, sz = 11;
      s += '<g class="wrong-mark">' +
        '<circle class="wrong-halo" cx="' + w.x + '" cy="' + w.y + '" r="20"/>' +
        '<circle cx="' + w.x + '" cy="' + w.y + '" r="23" fill="none" stroke="#ff4d6d" stroke-width="2.4" opacity=".5"/>' +
        '<path class="wrong-x" d="M ' + (w.x - sz) + ' ' + (w.y - sz) + ' L ' + (w.x + sz) + ' ' + (w.y + sz) + ' M ' + (w.x + sz) + ' ' + (w.y - sz) + ' L ' + (w.x - sz) + ' ' + (w.y + sz) + '"/>' +
        '</g>';
    }
    return s;
  }

  function paintPanels() {
    var sc = state.scene; if (!sc) return;
    var all = sc.diffs.map(function (d) { return d.id; });
    uid++;
    el.svgA.innerHTML = ART.renderInner(sc, [], 'a' + uid + '_') + marksHtml('a');
    el.svgB.innerHTML = ART.renderInner(sc, all, 'b' + uid + '_') + marksHtml('b');
    if (state.zoomOpen) paintZoom();
  }
  function paintZoom() {
    var sc = state.scene; if (!sc) return;
    var all = sc.diffs.map(function (d) { return d.id; });
    uid++;
    el.svgZoom.innerHTML = ART.renderInner(sc, state.zoomPanel === 'b' ? all : [], 'z' + uid + '_') + marksHtml('z');
  }

  /* =====================================================================
     입력 판정 (화면 좌표 → viewBox 좌표)
     ===================================================================== */
  function hitTest(key, clientX, clientY) {
    if (state.locked || !state.scene || state.screen !== 'play') return;
    var svg = key === 'z' ? el.svgZoom : (key === 'a' ? el.svgA : el.svgB);
    var pt, ctm, loc;
    try {
      pt = svg.createSVGPoint(); pt.x = clientX; pt.y = clientY;
      ctm = svg.getScreenCTM();
      if (!ctm) return;
      loc = pt.matrixTransform(ctm.inverse());
    } catch (e) { return; }
    var scale = Math.sqrt(Math.abs(ctm.a * ctm.d - ctm.b * ctm.c)) || 1;
    var minR = 30 / scale;                 // 화면 기준 최소 30px 반경

    var best = null, bestRatio = 9;
    state.scene.diffs.forEach(function (d) {
      var th = Math.max(d.r, minR);
      var dist = Math.sqrt((loc.x - d.x) * (loc.x - d.x) + (loc.y - d.y) * (loc.y - d.y));
      if (dist <= th) {
        var ratio = dist / th;
        if (ratio < bestRatio) { bestRatio = ratio; best = d; }
      }
    });

    if (!best) { wrongTap(loc, key); return; }
    if (state.found.indexOf(best.id) >= 0) return;   // 이미 찾은 곳을 다시 눌러도 기회를 잃지 않는다
    foundTap(best, key);
  }

  function foundTap(d, key) {
    if (state.found.indexOf(d.id) >= 0) return;
    state.found.push(d.id);
    state.wrong = null;
    if (state.hint && state.hint.d && state.hint.d.id === d.id) { state.hint = null; if (timers.hint) { clearTimeout(timers.hint); timers.hint = 0; } }
    sfx.found(state.found.length);
    var label = String(d.desc || '').split(' (')[0];
    var total = state.scene.diffs.length;
    if (state.found.length >= total) {
      setMsg('와! 모두 찾았어요 ✨', 'good');
    } else {
      setMsg('찾았어요! ' + label + ' ✨', 'good');
    }
    updateHud(true);
    paintPanels();
    if (state.found.length >= total) {
      state.locked = true;
      updateTools();
      timers.end = setTimeout(function () { timers.end = 0; showClear(); }, 950);
    }
  }

  function wrongTap(loc, key) {
    if (state.chances <= 0) return;
    state.chances--;
    state.mistakes++;
    state.wrong = { x: Math.round(loc.x * 10) / 10, y: Math.round(loc.y * 10) / 10, panel: key, t: Date.now() };
    sfx.wrong();
    var left = state.chances;
    setMsg(left > 0 ? ('앗, 다른 곳이 아니에요! 기회 ' + left + '번 남았어요') : '기회를 모두 잃었어요…', 'bad');
    // 흔들기
    var target = key === 'a' ? el.panelA : (key === 'b' ? el.panelB : el.zoomView);
    if (target) {
      target.classList.remove('shake');
      void target.offsetWidth;
      target.classList.add('shake');
      setTimeout(function () { target.classList.remove('shake'); }, 460);
    }
    updateHud(false);
    paintPanels();
    var wt = state.wrong.t;
    timers.wrong = setTimeout(function () {
      timers.wrong = 0;
      if (state.wrong && state.wrong.t === wt) { state.wrong = null; paintPanels(); }
    }, 640);
    if (left <= 0) {
      state.locked = true;
      updateTools();
      timers.end = setTimeout(function () { timers.end = 0; showFail(); }, 820);
    }
  }

  /* =====================================================================
     HUD · 도구
     ===================================================================== */
  function updateHud(bump) {
    var meta = META[state.mode], sc = state.scene;
    if (!sc) return;
    el.hudModeName.textContent = meta.name;
    el.hudTitle.textContent = sc.title;
    el.foundTotal.textContent = sc.diffs.length;
    el.foundNum.textContent = state.found.length;
    var done = state.found.length >= sc.diffs.length;
    el.hudFound.classList.toggle('done', done);
    if (bump) {
      el.hudFound.classList.remove('bump');
      void el.hudFound.offsetWidth;
      el.hudFound.classList.add('bump');
    }
    var left = state.maxChances - state.mistakes;
    var h = '';
    for (var i = 0; i < state.maxChances; i++) {
      h += '<span class="heart' + (i < left ? '' : ' lost') + '">♥</span>';
    }
    el.hudHearts.innerHTML = h;
    el.hudHearts.setAttribute('aria-label', '남은 기회 ' + left + '번');
    el.hintCount.textContent = state.hints;
    var rem = sc.diffs.length - state.found.length;
    el.hudSub.textContent = left <= 0 ? '기회를 모두 잃었어요'
      : (state.found.length === 0
        ? '두 그림에서 다른 곳을 찾아 톡 누르세요'
        : ('🎯 ' + rem + '곳 남음 · 실수 ' + left + '번 가능'));
    updateTools();
  }

  function updateTools() {
    el.hintCount.textContent = state.hints;
    el.btnHint.disabled = (state.hints <= 0) || state.locked;
    el.btnHint.setAttribute('aria-label', state.hints > 0 ? ('힌트 — ' + state.hints + '번 남았어요') : '힌트를 모두 썼어요');
  }

  function updateSoundBtn() {
    var on = state.save.sound;
    el.soundLabel.textContent = on ? '소리 켜짐' : '소리 꺼짐';
    el.btnSound.classList.toggle('off', !on);
    el.soundIco.innerHTML = on
      ? '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18 6.5a7.6 7.6 0 0 1 0 11"/>'
      : '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>';
  }

  /* =====================================================================
     화면 전환
     ===================================================================== */
  function renderHome() {
    var meta = META[state.mode];
    el.modeTabs.innerHTML = ART.MODES.map(function (m) {
      var mt = META[m.id];
      var on = m.id === state.mode;
      return '<button type="button" class="mode-tab' + (on ? ' on' : '') + '" role="tab" aria-selected="' + on + '" data-mode="' + m.id + '" style="--mc:' + mt.color + '">' +
        '<i></i>' + mt.name + '<small>' + ART.STAGES[m.id][0].count + '곳</small></button>';
    }).join('');
    el.modeDesc.style.setProperty('--mc', meta.color);
    el.modeDesc.innerHTML = '<div class="md-emoji" style="--mc-soft:' + meta.soft + '">' + meta.emoji + '</div>' +
      '<div class="md-txt"><div class="md-title">' + meta.title + '</div><div class="md-line">' + meta.line + '</div></div>';

    var list = ART.STAGES[state.mode];
    var cleared = state.save.cleared[state.mode] || [];
    el.stageList.innerHTML = list.map(function (st, i) {
      var scene = ART.buildStage(state.mode, i);
      var inner = ART.renderInner(scene, [], 'th' + state.mode + i + '_');
      var ok = !!cleared[i];
      return '<button type="button" class="stage-card" data-idx="' + i + '" style="--mc:' + meta.color + ';--mc-soft:' + meta.soft + '" aria-label="' + st.title + ' 시작하기">' +
        '<div class="stage-thumb"><svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' + inner + '</svg></div>' +
        '<div class="stage-info">' +
        '<div class="stage-name"><span class="num">' + (i + 1) + '</span>' + st.title + '</div>' +
        '<div class="stage-sub">' + (scene.sub || '') + '</div>' +
        '<div class="stage-meta"><span class="chip diff">🔍 다른 곳 ' + st.count + '곳</span><span class="chip">실수 ' + st.chances + '번</span>' + (ok ? '<span class="chip cleared">✓ 클리어</span>' : '') + '</div>' +
        '</div>' +
        '<span class="stage-go" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></span>' +
        '</button>';
    }).join('');
  }

  function showHome() {
    clearTimers();
    state.screen = 'home';
    state.locked = false;
    state.zoomOpen = false;
    state.wrong = null; state.hint = null;
    el.zoomModal.hidden = true;
    el.resultModal.hidden = true;
    el.screenPlay.hidden = true;
    el.screenHome.hidden = false;
    renderHome();
  }

  function startStage(mode, idx) {
    clearTimers();
    state.mode = mode;
    state.idx = idx;
    state.scene = ART.buildStage(mode, idx);
    var meta = state.scene.meta;
    state.found = [];
    state.maxChances = meta.chances;
    state.chances = meta.chances;
    state.maxHints = meta.hints;
    state.hints = meta.hints;
    state.mistakes = 0;
    state.hintsUsed = 0;
    state.locked = false;
    state.wrong = null;
    state.hint = null;
    state.zoomOpen = false;
    state.zoomPanel = 'a';
    state.screen = 'play';
    el.resultModal.hidden = true;
    el.zoomModal.hidden = true;
    el.screenHome.hidden = true;
    el.screenPlay.hidden = false;
    var mt = META[mode];
    el.screenPlay.style.setProperty('--mc', mt.color);
    el.screenPlay.style.setProperty('--mc-soft', mt.soft);
    setMsg('두 그림에서 다른 곳을 찾아 톡 누르세요', '');
    updateHud(false);
    updateSoundBtn();
    paintPanels();
    fitBoards();
    requestAnimationFrame(fitBoards);
    setTimeout(fitBoards, 120);
    setTimeout(fitBoards, 380);
  }

  /* 그림 두 장을 화면에 꼭 맞춤(4:3 비율 유지, 위아래로 나란히) */
  function fitBoards() {
    if (state.screen !== 'play' || el.screenPlay.hidden) return;
    var wrap = el.boards;
    var availH = wrap.clientHeight;
    var availW = wrap.clientWidth - 16; // 좌우 padding 8px 씩
    if (!availH || !availW) return;
    var h = Math.min((availH - 8) / 2, availW * 0.75);
    var w = h / 0.75;
    if (w > availW) { w = availW; h = w * 0.75; }
    w = Math.max(120, Math.floor(w)); h = Math.floor(h);
    el.panelA.style.width = w + 'px'; el.panelA.style.height = h + 'px';
    el.panelB.style.width = w + 'px'; el.panelB.style.height = h + 'px';
  }

  /* =====================================================================
     힌트
     ===================================================================== */
  function useHint() {
    if (state.screen !== 'play' || state.locked || !state.scene) return;
    if (state.hints <= 0) { setMsg('힌트를 모두 썼어요', 'hint'); return; }
    var unfound = state.scene.diffs.filter(function (d) { return state.found.indexOf(d.id) < 0; });
    if (!unfound.length) return;
    var d = unfound[Math.floor(Math.random() * unfound.length)];
    state.hints--;
    state.hintsUsed++;
    if (state.hint && timers.hint) clearTimeout(timers.hint);
    state.hint = { d: d, t: Date.now() };
    sfx.hint();
    setMsg('노란 점선 안을 살펴보세요! (힌트 ' + state.hints + '번 남음)', 'hint');
    updateTools();
    paintPanels();
    var ht = state.hint.t;
    timers.hint = setTimeout(function () {
      timers.hint = 0;
      if (state.hint && state.hint.t === ht) {
        state.hint = null;
        paintPanels();
        if (!state.locked) {
          var left = state.maxChances - state.mistakes;
          var rem = state.scene.diffs.length - state.found.length;
          setMsg('🎯 ' + rem + '곳 남음 · 실수 ' + left + '번 가능', '');
        }
      }
    }, 2800);
  }

  /* =====================================================================
     확대 보기
     ===================================================================== */
  var z = { tx: 0, ty: 0, w: 0, h: 0, iw: 0, ih: 0 };
  function zoomMetrics() {
    var vw = el.zoomView.clientWidth, vh = el.zoomView.clientHeight;
    var iw = Math.round(vw * 2);
    var ih = Math.round(iw * 0.75);
    z.w = vw; z.h = vh; z.iw = iw; z.ih = ih;
    el.zoomInner.style.width = iw + 'px';
  }
  function clampZoom() {
    var minX = Math.min(0, z.w - z.iw), minY = Math.min(0, z.h - z.ih);
    z.tx = Math.max(minX, Math.min(0, z.tx));
    z.ty = Math.max(minY, Math.min(0, z.ty));
    el.zoomInner.style.transform = 'translate(' + Math.round(z.tx) + 'px,' + Math.round(z.ty) + 'px)';
  }
  function resetZoomCenter() {
    zoomMetrics();
    z.tx = (z.w - z.iw) / 2;
    z.ty = (z.h - z.ih) / 2;
    clampZoom();
  }
  function openZoom() {
    if (state.screen !== 'play' || !state.scene) return;
    state.zoomOpen = true;
    el.zoomModal.hidden = false;
    setZoomTab(state.zoomPanel);
    requestAnimationFrame(function () { resetZoomCenter(); paintZoom(); });
  }
  function closeZoom() {
    if (!state.zoomOpen) return;
    state.zoomOpen = false;
    el.zoomModal.hidden = true;
    paintPanels();
  }
  function setZoomTab(p) {
    state.zoomPanel = p;
    Array.prototype.forEach.call(el.zoomTabs.querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-z') === p);
    });
    paintZoom();
    requestAnimationFrame(resetZoomCenter);
  }

  /* =====================================================================
     결과 카드
     ===================================================================== */
  function showClear() {
    if (state.screen !== 'play' || !state.scene) return;
    state.locked = true;
    var sc = state.scene;
    var arr = state.save.cleared[state.mode];
    if (!arr) { arr = state.save.cleared[state.mode] = [false, false, false]; }
    arr[state.idx] = true;
    persist();

    var stars = state.mistakes === 0 ? 3 : (state.mistakes === 1 ? 2 : 1);
    el.resBurst.textContent = state.mistakes === 0 ? '🏆' : '🎉';
    el.resTitle.textContent = state.mistakes === 0 ? '완벽해요!' : '찾았어요!';
    el.resSub.textContent = '‘' + sc.title + '’의 다른 곳 ' + sc.diffs.length + '곳을 모두 찾았어요!';
    el.resStars.innerHTML = '<span class="st' + (stars >= 1 ? ' on' : '') + '">★</span>' +
      '<span class="st' + (stars >= 2 ? ' on' : '') + '">★</span>' +
      '<span class="st' + (stars >= 3 ? ' on' : '') + '">★</span>';
    el.resStats.textContent = '실수 ' + state.mistakes + '번 · 힌트 ' + state.hintsUsed + '번 사용';

    var mi = modeIndex(state.mode);
    if (state.idx < 2) {
      el.btnNext.hidden = false;
      el.btnNext.textContent = '다음 스테이지 ▸';
      el.btnNext.dataset.go = 'next';
    } else if (mi < ART.MODES.length - 1) {
      el.btnNext.hidden = false;
      el.btnNext.textContent = META[ART.MODES[mi + 1].id].name + ' 모드 도전 ▸';
      el.btnNext.dataset.go = 'nextmode';
    } else {
      el.btnNext.hidden = true;
      el.btnNext.dataset.go = '';
    }
    el.btnNext.className = 'rbtn primary';
    el.btnAgain.className = 'rbtn';
    el.btnAgain.textContent = '다시 보기';
    el.btnToList.className = 'rbtn ghost';
    el.resultModal.hidden = false;
    sfx.clear();
  }

  function showFail() {
    if (state.screen !== 'play' || !state.scene) return;
    state.locked = true;
    var sc = state.scene;
    var rem = sc.diffs.length - state.found.length;
    el.resBurst.textContent = '💧';
    el.resTitle.textContent = '기회를 모두 잃었어요';
    el.resSub.textContent = '아직 ' + rem + '곳이 더 숨어 있어요. 괜찮아요, 다시 도전해 봐요!';
    el.resStars.innerHTML = '';
    el.resStats.textContent = '찾은 곳 ' + state.found.length + '/' + sc.diffs.length + ' · 힌트 ' + state.hintsUsed + '번 사용';
    el.btnNext.hidden = true;
    el.btnAgain.className = 'rbtn primary';
    el.btnAgain.textContent = '다시 도전';
    el.btnToList.className = 'rbtn ghost';
    el.resultModal.hidden = false;
    sfx.fail();
  }

  /* =====================================================================
     이벤트 연결
     ===================================================================== */
  function bindTap(target, fn) {
    var id = null, sx = 0, sy = 0, moved = false;
    target.addEventListener('pointerdown', function (e) {
      id = e.pointerId; sx = e.clientX; sy = e.clientY; moved = false;
    });
    target.addEventListener('pointermove', function (e) {
      if (id === null || e.pointerId !== id) return;
      if (Math.sqrt((e.clientX - sx) * (e.clientX - sx) + (e.clientY - sy) * (e.clientY - sy)) > 10) moved = true;
    });
    target.addEventListener('pointerup', function (e) {
      if (id === null || e.pointerId !== id) return;
      id = null;
      if (!moved) fn(e.clientX, e.clientY, e);
    });
    target.addEventListener('pointercancel', function () { id = null; });
  }

  function bindEvents() {
    el.modeTabs.addEventListener('click', function (e) {
      var b = e.target.closest('.mode-tab');
      if (!b) return;
      var m = b.getAttribute('data-mode');
      if (m && m !== state.mode) { state.mode = m; renderHome(); }
    });
    el.stageList.addEventListener('click', function (e) {
      var b = e.target.closest('.stage-card');
      if (!b) return;
      var i = parseInt(b.getAttribute('data-idx'), 10);
      if (!isNaN(i)) startStage(state.mode, i);
    });

    el.btnBack.addEventListener('click', function () { showHome(); });
    el.btnRestart.addEventListener('click', function () {
      if (state.screen === 'play' && !state.zoomOpen) startStage(state.mode, state.idx);
    });
    el.btnHint.addEventListener('click', useHint);
    el.btnZoom.addEventListener('click', function () { openZoom(); });
    el.btnSound.addEventListener('click', function () {
      state.save.sound = !state.save.sound;
      persist();
      updateSoundBtn();
      if (state.save.sound) sfx.hint();
    });

    bindTap(el.panelA, function (x, y) { hitTest('a', x, y); });
    bindTap(el.panelB, function (x, y) { hitTest('b', x, y); });

    /* 확대 모달: 끌어 옮기기 + 톡 누르면 판정 */
    el.zoomTabs.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-z]');
      if (!b) return;
      setZoomTab(b.getAttribute('data-z'));
    });
    el.zoomClose.addEventListener('click', closeZoom);
    el.zoomReset.addEventListener('click', function () { resetZoomCenter(); });
    el.zoomModal.addEventListener('click', function (e) { if (e.target === el.zoomModal) closeZoom(); });

    var zdrag = null;
    el.zoomView.addEventListener('pointerdown', function (e) {
      if (state.locked) { zdrag = null; return; }
      zdrag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, tx: z.tx, ty: z.ty, moved: false };
      try { el.zoomView.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    el.zoomView.addEventListener('pointermove', function (e) {
      if (!zdrag || e.pointerId !== zdrag.id) return;
      var dx = e.clientX - zdrag.sx, dy = e.clientY - zdrag.sy;
      if (Math.sqrt(dx * dx + dy * dy) > 8) zdrag.moved = true;
      if (!zdrag.moved) return;
      z.tx = zdrag.tx + dx; z.ty = zdrag.ty + dy;
      clampZoom();
    });
    function zoomEnd(e, cancelled) {
      if (!zdrag || e.pointerId !== zdrag.id) return;
      var d = zdrag; zdrag = null;
      if (!cancelled && !d.moved) hitTest('z', e.clientX, e.clientY);
    }
    el.zoomView.addEventListener('pointerup', function (e) { zoomEnd(e, false); });
    el.zoomView.addEventListener('pointercancel', function (e) { zoomEnd(e, true); });

    /* 결과 카드 버튼 */
    el.btnNext.addEventListener('click', function () {
      var go = el.btnNext.dataset.go;
      el.resultModal.hidden = true;
      if (go === 'next') startStage(state.mode, state.idx + 1);
      else if (go === 'nextmode') {
        var ni = Math.min(modeIndex(state.mode) + 1, ART.MODES.length - 1);
        startStage(ART.MODES[ni].id, 0);
      }
    });
    el.btnAgain.addEventListener('click', function () {
      el.resultModal.hidden = true;
      startStage(state.mode, state.idx);
    });
    el.btnToList.addEventListener('click', function () { showHome(); });
    el.resultModal.addEventListener('click', function (e) { if (e.target === el.resultModal) { /* 결과는 버튼으로만 닫는다 */ } });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (state.zoomOpen) closeZoom();
      }
    });

    /* 화면 크기·방향·주소창 변화에 다시 맞춤 */
    function relayout() {
      fitBoards();
      if (state.zoomOpen) { zoomMetrics(); clampZoom(); }
    }
    window.addEventListener('resize', relayout);
    window.addEventListener('orientationchange', function () { setTimeout(relayout, 80); setTimeout(relayout, 380); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
    window.addEventListener('pageshow', function () { setTimeout(relayout, 60); setTimeout(relayout, 360); });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { setTimeout(relayout, 80); setTimeout(relayout, 380); }
    });
  }

  /* =====================================================================
     시작
     ===================================================================== */
  function init() {
    el = {
      screenHome: $('screenHome'), screenPlay: $('screenPlay'),
      modeTabs: $('modeTabs'), modeDesc: $('modeDesc'), stageList: $('stageList'),
      btnBack: $('btnBack'), hudMode: $('hudMode'), hudModeName: $('hudModeName'), hudTitle: $('hudTitle'), hudSub: $('hudSub'),
      hudFound: $('hudFound'), foundNum: $('foundNum'), foundTotal: $('foundTotal'), hudHearts: $('hudHearts'),
      boards: $('boards'), panelA: $('panelA'), panelB: $('panelB'), svgA: $('svgA'), svgB: $('svgB'), msg: $('msg'),
      btnHint: $('btnHint'), hintCount: $('hintCount'), btnZoom: $('btnZoom'), btnSound: $('btnSound'), soundLabel: $('soundLabel'), soundIco: $('soundIco'), btnRestart: $('btnRestart'),
      zoomModal: $('zoomModal'), zoomTabs: $('zoomTabs'), zoomClose: $('zoomClose'), zoomView: $('zoomView'), zoomInner: $('zoomInner'), svgZoom: $('svgZoom'), zoomReset: $('zoomReset'),
      resultModal: $('resultModal'), resBurst: $('resBurst'), resTitle: $('resTitle'), resSub: $('resSub'), resStars: $('resStars'), resStats: $('resStats'),
      btnNext: $('btnNext'), btnAgain: $('btnAgain'), btnToList: $('btnToList')
    };
    loadSave();
    bindEvents();
    updateSoundBtn();
    showHome();
  }

  /* ---------- 검증용 디버그 훅 (읽기 + 화면 좌표 계산) ---------- */
  window.__SD = {
    state: function () {
      var sc = state.scene;
      return {
        screen: state.screen, mode: state.mode, idx: state.idx, title: sc && sc.title,
        found: state.found.length, total: sc ? sc.diffs.length : 0,
        chances: state.chances, maxChances: state.maxChances, hints: state.hints, maxHints: state.maxHints,
        mistakes: state.mistakes, hintsUsed: state.hintsUsed, locked: state.locked,
        zoomOpen: state.zoomOpen, zoomPanel: state.zoomPanel,
        scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth,
        panelA: rectOf('#panelA'), panelB: rectOf('#panelB'), msg: el.msg ? el.msg.textContent : ''
      };
    },
    diffs: function () {
      return state.scene ? state.scene.diffs.map(function (d) {
        return { id: d.id, tier: d.tier, kind: d.kind, x: d.x, y: d.y, r: d.r, desc: d.desc };
      }) : [];
    },
    items: function () {
      if (!state.scene) return 0;
      var n = 0, sc = state.scene;
      sc.items.forEach(function (it) { var st = it.base || {}; if (!st.hidden) n++; });
      // 배경(defs 제외)에 그려진 도형 수(장식 밀도 참고용)
      return { items: n, bgShapes: (sc.bg.match(/<(rect|circle|ellipse|path|line|polygon)/g) || []).length };
    },
    screenPos: function (i, panel) {
      var d = state.scene.diffs[i];
      var svg = panel === 'b' ? el.svgB : el.svgA;
      var pt = svg.createSVGPoint(); pt.x = d.x; pt.y = d.y;
      var q = pt.matrixTransform(svg.getScreenCTM());
      return { x: q.x, y: q.y, id: d.id };
    },
    zoomPos: function (i) {
      var d = state.scene.diffs[i];
      var pt = el.svgZoom.createSVGPoint(); pt.x = d.x; pt.y = d.y;
      var q = pt.matrixTransform(el.svgZoom.getScreenCTM());
      return { x: q.x, y: q.y, id: d.id };
    },
    start: function (m, i) { startStage(m, i); },
    home: function () { showHome(); },
    openZoom: function (p) { if (p) state.zoomPanel = p; openZoom(); },
    closeZoom: function () { closeZoom(); },
    clearSave: function () { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
