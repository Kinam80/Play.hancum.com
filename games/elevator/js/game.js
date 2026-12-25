/* =====================================================================
   한밤의 복도 승강기 — 게임 루프 · 판정 · 연출
   흐름: travel(하강) → window(유리창 실루엣) → opening(문 열림) →
         open(3초 판별) → resolve(결과) → 다음 층 … → 1층 도착(생존 엔딩)
   ===================================================================== */
(function () {
  var D = window.ELEV_DATA;
  var ART = window.ELEV_ART;
  var SFX = window.ELEV_SFX;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------------------------- DOM ---------------------------- */
  var el = {
    app: $('app'),
    screenTitle: $('screenTitle'), screenGame: $('screenGame'),
    titleBg: $('titleBg'), btnStart: $('btnStart'), bestLine: $('bestLine'), verNum: $('verNum'),
    btnMute: $('btnMute'), btnMuteTitle: $('btnMuteTitle'),
    scene: $('scene'), bgLayer: $('bgLayer'), doorway: $('doorway'),
    figure: $('figure'), fgArt: $('figArt'), fgShadow: $('fgShadow'),
    doorL: $('doorL'), doorR: $('doorR'),
    mental: $('mental'), route: $('route'),
    floorNum: $('floorNum'), floorDisplay: $('floorDisplay'), plateFloor: $('plateFloor'),
    feedback: $('feedback'),
    timerRow: $('timerRow'), timerFill: $('timerFill'), timerNum: $('timerNum'), panelHint: $('panelHint'),
    btnClose: $('btnClose'), btnOpen: $('btnOpen'), closeSub: $('closeSub'), openSub: $('openSub'),
    jumpscare: $('jumpscare'), jsFigure: $('jsFigure'), jsGlitch: $('jsGlitch'),
    overGame: $('overGame'), overTitle: $('overTitle'), overSub: $('overSub'), overStats: $('overStats'), overFace: $('overFace'),
    btnRestartOver: $('btnRestartOver'), btnTitleOver: $('btnTitleOver'),
    overEnd: $('overEnd'), endSub: $('endSub'), endStars: $('endStars'), endStats: $('endStats'),
    endRank: $('endRank'), endBest: $('endBest'), btnShare: $('btnShare'),
    btnRestartEnd: $('btnRestartEnd'), btnTitleEnd: $('btnTitleEnd'),
    toast: $('toast')
  };

  var BEST_KEY = 'elev.best.v1';
  var TOTAL_STOPS = 28;

  /* ---------------------------- 상태 ---------------------------- */
  var S = {
    phase: 'title',
    encounters: [], nextIdx: 0, enc: null,
    floor: D.startFloor, shownFloor: D.startFloor,
    mental: D.mentalMax, mistakes: 0, blocked: 0, boarded: 0, passed: 0, ghostsTotal: 0, resTotal: 0,
    timer: D.timerSec, taps: 0, openV: 0,
    phaseT: 0, phaseDur: 0,
    travelFrom: D.startFloor, travelTo: D.startFloor, travelNext: null, toEnding: false,
    resolveAction: 'advance', jsReason: '',
    startTime: 0, elapsed: 0, endElapsed: 0,
    timescale: 1, fast: false, seed: 0,
    manifest: null, imagesEnabled: false,
    glitchT: 0, glitchShown: false, hbT: 0,
    fbTimer: null, last: 0, endedShown: false
  };

  /* ---------------------------- 유틸 ---------------------------- */
  function fmtTime(sec) {
    sec = Math.max(0, sec);
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    if (m > 0) return m + '분 ' + (s < 10 ? '0' : '') + s + '초';
    return s + '.' + Math.floor((sec % 1) * 10) + '초';
  }
  function fmtBest(sec) {
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + '분 ' + (s < 10 ? '0' : '') + s + '초';
  }
  function loadBest() {
    try { var v = JSON.parse(localStorage.getItem(BEST_KEY) || 'null'); return v && typeof v.time === 'number' ? v : null; }
    catch (e) { return null; }
  }
  function saveBest(rec) { try { localStorage.setItem(BEST_KEY, JSON.stringify(rec)); } catch (e) {} }
  function clearSave() { try { localStorage.removeItem(BEST_KEY); } catch (e) {} }

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rnd) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  /* 층별 만남 28개(29층~2층): 괴담 15 + 주민 13(10종 + 3종 반복)
     첫 층은 주민, 마지막 층은 괴담, 괴담 3연속 없음 */
  function buildEncounters(seed) {
    var rnd = mulberry32((seed >>> 0) || 1);
    var stops = [];
    for (var f = D.startFloor - 1; f >= 2; f--) stops.push(f);
    var kinds = null, t, i;
    for (t = 0; t < 400 && !kinds; t++) {
      var k = [];
      for (i = 0; i < 13; i++) k.push('resident');
      for (i = 0; i < 15; i++) k.push('ghost');
      shuffle(k, rnd);
      if (k[0] !== 'resident' || k[k.length - 1] !== 'ghost') continue;
      var ok = true, run = 0;
      for (i = 0; i < k.length; i++) {
        run = k[i] === 'ghost' ? run + 1 : 0;
        if (run >= 3) { ok = false; break; }
      }
      if (ok) kinds = k;
    }
    if (!kinds) {
      kinds = [];
      for (i = 0; i < 13; i++) kinds.push('resident', 'ghost');
      kinds.splice(9, 0, 'ghost'); kinds.splice(19, 0, 'ghost');
    }
    var ghosts = shuffle(D.ghosts.slice(), rnd);
    var resPool = shuffle(D.residents.slice(), rnd).concat(shuffle(D.residents.slice(), rnd).slice(0, 3));
    var gi = 0, ri = 0, out = [];
    for (i = 0; i < stops.length; i++) {
      var kind = kinds[i];
      var slot = kind === 'ghost' ? ghosts[gi++] : resPool[ri++];
      out.push({ floor: stops[i], kind: kind, slot: slot });
    }
    return out;
  }

  /* ---------------------------- 화면 그리기 ---------------------------- */
  function corridorHTML() {
    return ART.corridor();
  }
  function setupBackgrounds() {
    el.titleBg.innerHTML = corridorHTML();
    el.bgLayer.innerHTML = corridorHTML();
  }
  function loadManifest() {
    fetch('assets/asset-manifest.json?v=' + D.version).then(function (r) {
      return r.ok ? r.json() : null;
    }).then(function (m) {
      if (!m) return;
      S.manifest = m;
      S.imagesEnabled = !!m.enabled;
      if (S.imagesEnabled) {
        /* 배경 PNG 가 있으면 교체, 없으면 SVG 유지 */
        var img = new Image();
        img.className = 'bg-img'; img.alt = '';
        img.onload = function () {
          el.bgLayer.innerHTML = ''; el.bgLayer.appendChild(img);
          var t = img.cloneNode(); el.titleBg.innerHTML = ''; el.titleBg.appendChild(t);
        };
        img.src = (m.bg && m.bg.file) || 'assets/bg_corridor.png';
      }
    }).catch(function () { /* 매니페스트 없으면 SVG 유지 */ });
  }

  function setFloorDisplay(v, glitch) {
    el.floorNum.textContent = String(v);
    el.floorDisplay.classList.toggle('glitch', !!glitch);
    el.plateFloor.textContent = glitch ? 'F층' : v + 'F';
  }
  function updateRoute() {
    el.route.textContent = S.floor + 'F → 1F';
  }
  function updateMental(animate) {
    var html = '';
    for (var i = 0; i < D.mentalMax; i++) {
      var on = i < S.mental;
      html += '<span class="heart' + (on ? ' on' : ' off') + '">' + (on ? '♥' : '♡') + '</span>';
    }
    el.mental.innerHTML = html;
    el.mental.setAttribute('aria-label', '정신력 ' + S.mental + ' / ' + D.mentalMax);
    if (animate && S.mental < D.mentalMax) {
      el.mental.classList.remove('hit');
      void el.mental.offsetWidth;
      el.mental.classList.add('hit');
    }
  }
  function renderTimer() {
    var sc = Math.max(0, Math.min(1, S.timer / D.timerSec));
    el.timerFill.style.transform = 'scaleX(' + sc + ')';
    el.timerNum.textContent = S.timer.toFixed(1);
    el.timerRow.classList.toggle('danger', S.phase === 'open' && S.timer < 1.0);
  }
  function resetTimerUI(idle) {
    S.timer = D.timerSec;
    el.timerFill.style.transform = 'scaleX(1)';
    el.timerNum.textContent = D.timerSec.toFixed(1);
    el.timerRow.classList.toggle('danger', false);
    el.timerRow.classList.toggle('idle', !!idle);
  }
  function setDoorOpen(v) {
    S.openV = v;
    el.scene.style.setProperty('--open', String(v));
    el.scene.classList.toggle('door-open', v > 0.5);
  }
  function enableButtons(on) {
    el.btnOpen.disabled = !on;
    el.btnClose.disabled = !on;
    el.btnOpen.classList.toggle('ready', !!on);
    el.btnClose.classList.toggle('ready', !!on);
  }
  function setHint(t) { el.panelHint.textContent = t; }
  function feedback(main, cls, sub, dur) {
    if (S.fbTimer) clearTimeout(S.fbTimer);
    el.feedback.className = 'feedback';
    void el.feedback.offsetWidth;
    el.feedback.innerHTML = main + (sub ? '<small>' + sub + '</small>' : '');
    el.feedback.className = 'feedback show ' + cls;
    S.fbTimer = setTimeout(function () { el.feedback.className = 'feedback'; }, dur || 950);
  }
  function clearCues() {
    el.scene.classList.remove('cue-redlight', 'cue-shadowwrong');
    el.fgShadow.classList.remove('wrong');
    el.glitchShown = false;
    el.floorDisplay.classList.remove('glitch');
  }
  function clearFigure() {
    el.fgArt.innerHTML = '';
    el.figure.className = 'figure hidden';
    el.fgShadow.classList.remove('wrong');
  }
  function renderFigure(enc) {
    var slot = enc.slot, ghost = enc.kind === 'ghost';
    var cls = 'figure ' + (ghost ? 'ghost ' : 'resident ');
    if (slot.art && slot.art.anchor === 'top') cls += 'anchor-top ';
    if (slot.art && slot.art.noShadow) cls += 'no-shadow ';
    el.figure.className = cls;
    el.figure.setAttribute('data-slot', slot.id);
    el.fgArt.innerHTML = '';
    if (S.imagesEnabled) {
      var img = document.createElement('img');
      img.className = 'fg-img'; img.alt = '';
      img.onerror = function () { el.fgArt.innerHTML = ART.figure(slot); };
      img.src = slot.file;
      el.fgArt.appendChild(img);
    } else {
      el.fgArt.innerHTML = ART.figure(slot);
    }
    var cues = slot.cues || [];
    el.fgShadow.classList.toggle('wrong', cues.indexOf('shadowWrong') >= 0);
  }

  /* ---------------------------- 흐름 ---------------------------- */
  function startGame() {
    SFX.unlock();
    SFX.hum(true);
    el.screenTitle.hidden = true;
    el.screenGame.hidden = false;
    el.overGame.hidden = true;
    el.overEnd.hidden = true;
    el.jumpscare.hidden = true;
    el.app.classList.remove('jumpshake');

    var seedParam = 0;
    try { seedParam = parseInt(new URLSearchParams(location.search).get('seed') || '0', 10) || 0; } catch (e) {}
    S.seed = seedParam || (Date.now() & 0x7fffffff);
    S.encounters = buildEncounters(S.seed);
    S.ghostsTotal = S.encounters.filter(function (e) { return e.kind === 'ghost'; }).length;
    S.resTotal = S.encounters.length - S.ghostsTotal;
    S.nextIdx = 0; S.enc = null;
    S.floor = D.startFloor; S.shownFloor = D.startFloor;
    S.mental = D.mentalMax; S.mistakes = 0; S.blocked = 0; S.boarded = 0; S.passed = 0;
    S.toEnding = false; S.endedShown = false; S.taps = 0;
    S.startTime = performance.now(); S.elapsed = 0; S.endElapsed = 0;
    S.fast = false; S.timescale = 1;
    S.phase = 'init';

    el.scene.classList.remove('dawn', 'fast-close', 'slam', 'cue-redlight', 'cue-shadowwrong', 'shake-sm', 'jump');
    el.feedback.className = 'feedback';
    clearCues(); clearFigure();
    setDoorOpen(0);
    enableButtons(false);
    el.closeSub.textContent = '문 닫기';
    el.openSub.textContent = '문 열고 탑승';
    updateMental(false);
    updateRoute();
    setFloorDisplay(D.startFloor, false);
    resetTimerUI(true);
    setHint('승강기가 내려가요…');

    prepEncounter(0);
  }

  function prepEncounter(idx) {
    var enc = S.encounters[idx];
    S.enc = enc;
    S.taps = 0;
    S.glitchT = 0;
    S.hbT = 0;
    el.closeSub.textContent = '문 닫기';
    resetTimerUI(true);
    enableButtons(false);
    setHint('승강기가 내려가요…');
    startTravel(S.floor, enc.floor, 0.9, function () { arriveAtEncounter(enc); });
  }

  function startTravel(from, to, dur, next) {
    S.phase = 'travel';
    S.phaseT = 0; S.phaseDur = dur;
    S.travelFrom = from; S.travelTo = to; S.travelNext = next;
    el.scene.classList.remove('fast-close', 'slam', 'dawn');
    setDoorOpen(0);
    clearCues();
    clearFigure();
    resetTimerUI(true);
    enableButtons(false);
  }

  function arriveAtEncounter(enc) {
    S.floor = enc.floor;
    S.shownFloor = enc.floor;
    setFloorDisplay(enc.floor, false);
    updateRoute();
    SFX.ding();
    beginWindow(enc);
  }

  function beginWindow(enc) {
    S.phase = 'window';
    S.phaseT = 0; S.phaseDur = 1.15;
    var slot = enc.slot, cues = slot.cues || [], ghost = enc.kind === 'ghost';
    renderFigure(enc);
    S.glitchT = 0; S.glitchShown = false;
    if (ghost) {
      if (cues.indexOf('redlight') >= 0) el.scene.classList.add('cue-redlight');
      if (cues.indexOf('shadowWrong') >= 0) el.scene.classList.add('cue-shadowwrong');
    }
    resetTimerUI(true);
    enableButtons(false);
    setHint('유리창 너머 실루엣…');
    if (!ghost) SFX.steps();   /* 주민은 발소리가 들린다. 괴담은 조용하다. */
  }

  function beginOpening() {
    S.phase = 'opening';
    S.phaseT = 0; S.phaseDur = 0.48;
    SFX.doorOpen();
    el.scene.classList.remove('fast-close', 'slam');
    setDoorOpen(1);
    setHint('문이 열렸어요!');
  }

  function beginDecide() {
    S.phase = 'open';
    S.phaseT = 0;
    S.timer = D.timerSec;
    S.hbT = 0;
    el.timerRow.classList.remove('idle');
    renderTimer();
    enableButtons(true);
    setHint('주민이면 열림 · 괴담이면 닫힘 연타!');
  }

  function actOpen() {
    if (S.phase !== 'open' || !S.enc) return;
    SFX.click();
    if (S.enc.kind === 'resident') residentBoarded();
    else doJumpscare('boarded');
  }

  function actClose() {
    if (S.phase !== 'open' || !S.enc) return;
    SFX.click();
    if (S.enc.kind === 'resident') { residentMiss('wrongclose'); return; }
    S.taps++;
    el.scene.classList.add('fast-close');
    if (S.taps === 1) SFX.doorClose(); else SFX.block();
    setDoorOpen(Math.max(0, 1 - S.taps / D.ghostTaps));
    el.closeSub.textContent = '쾅! ' + S.taps + '/' + D.ghostTaps;
    el.scene.classList.remove('shake-sm'); void el.scene.offsetWidth; el.scene.classList.add('shake-sm');
    if (S.taps >= D.ghostTaps) ghostBlocked();
    else setHint('문이 잘 안 닫혀요! 계속 연타!');
  }

  function residentBoarded() {
    S.phase = 'resolve';
    S.phaseT = 0; S.phaseDur = 0.95;
    S.resolveAction = 'advance';
    enableButtons(false);
    SFX.board();
    el.figure.classList.add('boarding');
    S.boarded++; S.passed++;
    clearCues();
    feedback('탑승 완료 ✓', 'ok', '주민이 무사히 들어왔어요');
    setHint('주민을 태웠어요 · 다음 층으로');
  }

  function residentMiss(reason) {
    S.phase = 'resolve';
    S.phaseT = 0; S.phaseDur = 1.05;
    enableButtons(false);
    S.mental = Math.max(0, S.mental - 1);
    S.mistakes++;
    updateMental(true);
    el.scene.classList.add('fast-close');
    setDoorOpen(0);
    SFX.doorClose(); SFX.warn();
    clearCues();
    el.figure.classList.add('hidden');
    if (reason === 'timeout') {
      feedback('문이 저절로 닫혔다', 'warn', '시간 초과 · 정신력 -1');
      setHint('3초가 지나 문이 닫혔어요');
    } else {
      feedback('경고! 주민을 놓쳤다', 'warn', '닫으면 안 될 사람이었어요 · 정신력 -1');
      setHint('주민을 그냥 보냈어요');
    }
    S.resolveAction = S.mental <= 0 ? 'collapse' : 'advance';
  }

  function ghostBlocked() {
    S.phase = 'resolve';
    S.phaseT = 0; S.phaseDur = 0.95;
    S.resolveAction = 'advance';
    enableButtons(false);
    el.scene.classList.remove('fast-close', 'shake-sm');
    el.scene.classList.add('slam');
    setDoorOpen(0);
    SFX.slam();
    S.blocked++; S.passed++;
    clearFigure();
    clearCues();
    el.closeSub.textContent = '문 닫힘';
    feedback('차단 완료 ✕', 'block', '문 밖으로 사라졌다');
    setHint('괴담을 차단했어요 · 다음 층으로');
  }

  function timeout() {
    if (!S.enc) return;
    if (S.enc.kind === 'ghost') doJumpscare('timeout');
    else residentMiss('timeout');
  }

  function afterResolve() {
    if (S.resolveAction === 'collapse') { gameOver('collapse'); return; }
    advance();
  }

  function advance() {
    if (S.nextIdx + 1 < S.encounters.length) {
      S.nextIdx++;
      prepEncounter(S.nextIdx);
    } else {
      S.toEnding = true;
      S.enc = null;
      setHint('1층으로 내려가요…');
      startTravel(S.floor, 1, 0.95, beginFloor1);
    }
  }

  function beginFloor1() {
    S.floor = 1; S.shownFloor = 1;
    setFloorDisplay(1, false);
    updateRoute();
    SFX.ding();
    SFX.doorOpen();
    el.scene.classList.add('dawn');
    setDoorOpen(1);
    resetTimerUI(false);
    el.timerRow.classList.add('idle');
    el.timerNum.textContent = '1F';
    setHint('1층 도착!');
    S.phase = 'ending_wait';
    S.phaseT = 0; S.phaseDur = 1.0;
  }

  /* ---------------------------- 점프스케어 · 게임오버 · 엔딩 ---------------------------- */
  function doJumpscare(reason) {
    if (S.phase === 'jumpscare') return;
    S.phase = 'jumpscare';
    S.jsReason = reason;
    S.endElapsed = (performance.now() - S.startTime) / 1000;
    enableButtons(false);
    clearCues();
    SFX.hum(false);
    SFX.jumpscare();
    if (S.enc) {
      el.jsFigure.innerHTML = ART.figure(S.enc.slot);
    }
    var lines = ['도망쳐', '같이 가자', '나도 태워줘'];
    el.jsGlitch.textContent = lines[Math.floor(Math.random() * lines.length)];
    el.jumpscare.hidden = false;
    el.app.classList.add('jumpshake');
    setTimeout(finishJumpscare, 1000);
  }

  function finishJumpscare() {
    el.app.classList.remove('jumpshake');
    el.jumpscare.hidden = true;
    gameOver(S.jsReason || 'boarded');
  }

  function gameOver(reason) {
    S.phase = 'gameover';
    S.elapsed = S.endElapsed || (performance.now() - S.startTime) / 1000;
    SFX.hum(false);
    var title = '승강기가 멈췄다', sub = '', face = '😱';
    if (reason === 'boarded') {
      title = '괴담을 태웠다'; sub = '문이 열린 순간 — 그건 사람이 아니었어요.'; face = '😱';
    } else if (reason === 'timeout') {
      title = '3초를 놓쳤다'; sub = '문 앞의 것이 먼저 들어왔어요.'; face = '😱';
    } else {
      title = '정신력을 모두 잃었다'; sub = '주민을 세 번 놓쳐서 승강기가 30층으로 되돌아갔어요.'; face = '🫥';
    }
    el.overTitle.textContent = title;
    el.overSub.textContent = sub;
    if (el.overFace) el.overFace.textContent = face;
    el.overStats.innerHTML = statHTML([
      ['도달 층', S.floor + '층'],
      ['통과한 층', S.passed + ' / ' + TOTAL_STOPS],
      ['실수', S.mistakes + '회'],
      ['걸린 시간', fmtTime(S.elapsed)]
    ]);
    el.overEnd.hidden = true;
    el.overGame.hidden = false;
    try { el.btnRestartOver.focus({ preventScroll: true }); } catch (e) {}
  }

  function statHTML(rows) {
    var h = '';
    for (var i = 0; i < rows.length; i++) {
      h += '<div class="stat"><span class="stat-k">' + rows[i][0] + '</span><b class="stat-v">' + rows[i][1] + '</b></div>';
    }
    return h;
  }

  function ending() {
    S.phase = 'ending';
    S.endedShown = true;
    S.endElapsed = (performance.now() - S.startTime) / 1000;
    S.elapsed = S.endElapsed;
    SFX.hum(false);
    SFX.cleared();

    var rank, stars;
    if (S.mistakes === 0) { rank = '완벽한 야간 순찰'; stars = 3; }
    else if (S.mistakes === 1) { rank = '침착한 생존자'; stars = 2; }
    else { rank = '아슬아슬한 생존자'; stars = 1; }

    var starHtml = '';
    for (var i = 0; i < 3; i++) starHtml += '<span class="' + (i < stars ? 'on' : 'off') + '">★</span>';
    el.endStars.innerHTML = starHtml;
    el.endRank.textContent = '등급 · ' + rank;

    el.endStats.innerHTML = statHTML([
      ['걸린 시간', fmtTime(S.endElapsed)],
      ['통과한 층', S.passed + ' / ' + TOTAL_STOPS],
      ['실수', S.mistakes + '회'],
      ['차단한 괴담', S.blocked + ' / ' + S.ghostsTotal]
    ]);

    var best = loadBest();
    var isNew = false;
    if (!best || S.endElapsed < best.time) {
      best = { time: S.endElapsed, mistakes: S.mistakes, rank: rank, at: Date.now() };
      saveBest(best);
      isNew = true;
    }
    el.endBest.innerHTML = (isNew ? '<b class="new">🏆 신기록!</b> ' : '') +
      '최고 기록 ' + fmtBest(best.time) + ' · 실수 ' + best.mistakes + '회';

    S._rank = rank; S._stars = stars;
    el.overGame.hidden = true;
    el.overEnd.hidden = false;
    updateTitleBest();
    try { el.btnShare.focus({ preventScroll: true }); } catch (e) {}
  }

  function updateTitleBest() {
    var best = loadBest();
    if (best) {
      el.bestLine.innerHTML = '🏆 최고 기록 · <b>' + fmtBest(best.time) + '</b> · 실수 ' + best.mistakes + '회';
    } else {
      el.bestLine.textContent = '아직 도착 기록이 없어요';
    }
  }

  function shareResult() {
    var url = location.href.split('?')[0];
    var text = D.shareText + '\n⏱ ' + fmtTime(S.endElapsed) + ' · 실수 ' + S.mistakes + '회 · ' + (S._rank || '') + '\n' + url;
    var copy = function () {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () { toast('기록을 복사했어요!'); }, function () { legacyCopy(text); });
          return;
        }
      } catch (e) {}
      legacyCopy(text);
    };
    if (navigator.share) {
      navigator.share({ title: D.title, text: text }).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        copy();
      });
    } else copy();
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); document.body.removeChild(ta);
      toast('기록을 복사했어요!');
    } catch (e) { toast('공유 문구를 준비했어요'); }
  }
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    el.toast.classList.remove('show'); void el.toast.offsetWidth; el.toast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.hidden = true; }, 2200);
  }

  function showTitle() {
    S.phase = 'title';
    S.enc = null;
    SFX.hum(false);
    el.jumpscare.hidden = true;
    el.overGame.hidden = true;
    el.overEnd.hidden = true;
    el.app.classList.remove('jumpshake');
    el.screenGame.hidden = true;
    el.screenTitle.hidden = false;
    clearCues(); clearFigure();
    setDoorOpen(0);
    updateTitleBest();
    updateMuteUI();
  }

  /* ---------------------------- 음소거 ---------------------------- */
  function updateMuteUI() {
    var m = SFX.isMuted();
    var txt = m ? '🔇' : '🔊';
    el.btnMute.textContent = txt;
    el.btnMuteTitle.textContent = txt;
    el.btnMute.setAttribute('aria-label', m ? '소리 켜기' : '소리 끄기');
    el.btnMuteTitle.setAttribute('aria-label', m ? '소리 켜기' : '소리 끄기');
  }
  function onMute() {
    SFX.unlock();
    SFX.toggleMute();
    updateMuteUI();
    if (!SFX.isMuted()) SFX.click();
  }

  /* ---------------------------- 프레임 루프 ---------------------------- */
  function heartbeatTick(dt, interval, strength) {
    S.hbT += dt;
    if (S.hbT >= interval) {
      S.hbT = 0;
      SFX.heartbeat(strength);
    }
  }
  function glitchTick(dt) {
    if (!S.enc || S.enc.kind !== 'ghost') return;
    var cues = S.enc.slot.cues || [];
    if (cues.indexOf('floorF') < 0) return;
    S.glitchT += dt;
    var cyc = S.glitchT % 0.62;
    var showF = cyc < 0.24;
    if (showF !== S.glitchShown) {
      S.glitchShown = showF;
      el.floorNum.textContent = showF ? 'F' : String(S.floor);
      el.floorDisplay.classList.toggle('glitch', showF);
      el.plateFloor.textContent = showF ? 'F층' : S.floor + 'F';
    }
  }

  function step(dt) {
    var p, shown;
    switch (S.phase) {
      case 'travel':
        S.phaseT += dt;
        p = Math.min(1, S.phaseT / S.phaseDur);
        shown = Math.round(S.travelFrom + (S.travelTo - S.travelFrom) * p);
        if (shown !== S.shownFloor) {
          S.shownFloor = shown;
          el.floorNum.textContent = String(shown);
          el.plateFloor.textContent = shown + 'F';
        }
        if (p >= 1) {
          var next = S.travelNext; S.travelNext = null;
          if (next) next();
        }
        break;
      case 'window':
        S.phaseT += dt;
        heartbeatTick(dt, 0.8, 0.85);
        if (S.phaseT >= S.phaseDur) beginOpening();
        break;
      case 'opening':
        S.phaseT += dt;
        if (S.phaseT >= S.phaseDur) beginDecide();
        break;
      case 'open':
        S.timer -= dt;
        if (S.timer < 0) S.timer = 0;
        renderTimer();
        heartbeatTick(dt, S.timer < 1.15 ? 0.3 : 0.56, S.timer < 1.15 ? 1.15 : 0.8);
        glitchTick(dt);
        if (S.timer <= 0) timeout();
        break;
      case 'resolve':
        S.phaseT += dt;
        if (S.phaseT >= S.phaseDur) afterResolve();
        break;
      case 'ending_wait':
        S.phaseT += dt;
        if (S.phaseT >= S.phaseDur) ending();
        break;
      default:
        break;
    }
  }

  function loop(now) {
    requestAnimationFrame(loop);
    var raw = S.last ? (now - S.last) / 1000 : 0;
    S.last = now;
    if (raw > 0.1) raw = 0.1;
    if (S.phase === 'title' || S.phase === 'gameover' || S.phase === 'ending' || S.phase === 'jumpscare') return;
    var dt = raw * (S.timescale > 0 ? S.timescale : 1);
    step(dt);
  }

  /* ---------------------------- 입력 ---------------------------- */
  function bind() {
    el.btnStart.addEventListener('click', function () { SFX.click(); startGame(); });
    el.btnOpen.addEventListener('click', actOpen);
    el.btnClose.addEventListener('click', actClose);
    el.btnMute.addEventListener('click', onMute);
    el.btnMuteTitle.addEventListener('click', onMute);
    el.btnRestartOver.addEventListener('click', function () { SFX.click(); startGame(); });
    el.btnTitleOver.addEventListener('click', function () { SFX.click(); showTitle(); });
    el.btnRestartEnd.addEventListener('click', function () { SFX.click(); startGame(); });
    el.btnTitleEnd.addEventListener('click', function () { SFX.click(); showTitle(); });
    el.btnShare.addEventListener('click', function () { SFX.click(); shareResult(); });

    document.addEventListener('keydown', function (ev) {
      if (S.phase === 'open') {
        if (ev.key === 'ArrowLeft' || ev.key === 'c' || ev.key === 'C') { ev.preventDefault(); actClose(); }
        else if (ev.key === 'ArrowRight' || ev.key === 'o' || ev.key === 'O' || ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); actOpen(); }
      } else if (S.phase === 'title' && (ev.key === 'Enter' || ev.key === ' ')) {
        ev.preventDefault(); startGame();
      }
    });
  }

  /* ---------------------------- 검증용 훅 ---------------------------- */
  window.__EL = {
    state: function () {
      return {
        phase: S.phase,
        floor: S.floor,
        encIndex: S.nextIdx,
        total: S.encounters.length,
        kind: S.enc ? S.enc.kind : null,
        name: S.enc ? S.enc.slot.name : null,
        slotId: S.enc ? S.enc.slot.id : null,
        cues: S.enc ? (S.enc.slot.cues || []) : [],
        mental: S.mental, mistakes: S.mistakes, passed: S.passed, blocked: S.blocked, boarded: S.boarded,
        timer: Math.round(S.timer * 100) / 100, taps: S.taps,
        open: S.openV, timescale: S.timescale,
        elapsed: Math.round(((S.phase === 'ending' || S.phase === 'gameover' ? (S.endElapsed || 0) : (performance.now() - S.startTime)) / 1000) * 10) / 10,
        titleHidden: el.screenTitle.hidden, gameHidden: el.screenGame.hidden,
        jumpscareHidden: el.jumpscare.hidden, overGameHidden: el.overGame.hidden, overEndHidden: el.overEnd.hidden,
        feedback: el.feedback.textContent,
        floorText: el.floorNum.textContent,
        floorGlitch: el.floorDisplay.classList.contains('glitch'),
        hint: el.panelHint.textContent,
        figureSlot: el.figure.getAttribute('data-slot'),
        figureVisible: !el.figure.classList.contains('hidden'),
        imagesEnabled: S.imagesEnabled,
        scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth,
        err: window.__EL_ERR || []
      };
    },
    start: startGame,
    title: showTitle,
    timeScale: function (v) { S.timescale = Math.max(0.1, Number(v) || 1); return S.timescale; },
    clickOpen: actOpen,
    clickClose: actClose,
    encounters: function () {
      return S.encounters.map(function (e) { return { floor: e.floor, kind: e.kind, id: e.slot.id, name: e.slot.name, cues: e.slot.cues || [] }; });
    },
    buildEncounters: buildEncounters,
    clearSave: clearSave,
    setMental: function (n) { S.mental = Math.max(1, Math.min(D.mentalMax, n | 0)); updateMental(false); return S.mental; }
  };

  /* ---------------------------- 시작 ---------------------------- */
  window.addEventListener('error', function (e) { (window.__EL_ERR = window.__EL_ERR || []).push(String(e.message || e)); });
  setupBackgrounds();
  el.verNum.textContent = D.version;
  bind();
  updateTitleBest();
  updateMuteUI();
  loadManifest();
  showTitle();
  requestAnimationFrame(loop);
})();
