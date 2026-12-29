/* =====================================================================
   404번 막차: 안개 낀 국도 심야버스 — 게임 상태 기계 (v4: 비·와이퍼·문 열린 출발 차단·원거리 공포)
   phase: title → transit → stop → transit → … → ending / gameover
   - 정류장에 도착하면 문이 자동으로 열린다(치익—). 걸어오는 손님을 보고 판단:
       정상 승객 → 그대로 두면 걸어와 '삑! 승차입니다' → 구출 → 액셀 출발
       수상하면 '문 닫기' → 문이 묵직하게 0.95~1.15초에 걸쳐 '치이익—' 닫히는 동안
         괴물이 갑자기 가속해 유리창 코앞까지 달려들고, 문이 닫히는 순간 '쾅!!' 막힌다.
         위협 유예가 1.0초 이하로 남았을 때 닫으면 '아슬아슬 차단! (+보너스 40점)'.
   - v4 문 열린 채 출발 금지: 문이 열린 상태로 '액셀 출발'을 누르면
       · 귀신·위험 승객이 문 밖에 있으면 → 버스가 덜컹거리다 열린 문으로 괴물 난입(점프스케어 → 운행 중단)
       · 정상 승객만 있거나 아무도 없으면 → 출발 차단 + 버튼 흔들림 + 에어브레이크 경고 + '문을 먼저 닫으세요!'
       문이 완전히 닫힌 뒤에만 안전 출발.
   - v4 원거리 공포: 도중 돌변은 먼 안개 도로(p=0.22, 미러 스케일 0.25~0.35)에서부터 기괴한 자세로
       드러나 morph(0→1, 0.4~0.55초)로 겹쳐 떨리며 변한 뒤(전용 충격음 morphSting 1:1) 점점 커지며 걸어온다.
   - v4 앞유리 와이퍼가 실제로 왔다 갔다 하며 스윕 시작에 1:1 싱크로 '스윽— 찍찍' 소리를 낸다.
   - 거울 반전형(사이드미러)·단말기 이상형·추격자·빈 정류장 페이크·룸미러 변장은 v3 그대로.
   검증 훅: window.__B404
   ===================================================================== */
(function () {
  'use strict';
  var D = window.BUS_DATA, ART = window.BUS_ART, SFX = window.BUS_SFX;
  var R = D.RULES;
  var $ = function (id) { return document.getElementById(id); };

  var el = {};
  var S = {
    screen: 'title',
    phase: 'title',
    seed: 1019,
    clock: 0,
    elapsed: 0,
    stopIdx: 0,
    stopName: '',
    stopSub: '',
    stopTime: 0,
    stopPlan: null,
    candidates: [],
    pending: [],
    boarded: [],
    doorOpen: false,
    doorAmt: 0,
    doorState: 'closed',      /* closed | open | closing */
    doorClosing: null,        /* { t, dur, startAmt, reason, art, lastMoment, monster, done } */
    glassSlam: null,          /* 문 닫힘 순간 유리창 충돌 연출 { t, dur, art, bonus } */
    fx: { flash: 0, flashCol: '235,240,255', dark: 0, red: 0, glitch: 0, heart: 0, crack: 0 },
    bonus: 0,
    lastFb: null,
    mental: 3, rescued: 0, blocked: 0, cabinSaved: 0, missed: 0, score: 0,
    threat: null,
    stopHintSpawn: false,
    hollowState: null,
    hollowFace: 0,
    cabinEvent: null,
    transitT: 0, transitDur: 2.4, nextStopIdx: 0, lastDepartedIdx: -1,
    roadScroll: 0,
    wiperT: 0, wiperPhase: null, wiper: { a: 0, moving: false, dir: 0 },
    doorWarn: null, openDoorPunish: null,
    terminal: { state: 'idle', line1: '카드를 대 주세요', line2: '', glitch: 0, flash: 0, holdUntil: 0 },
    jumpscare: null,
    shake: 0,
    hbT: 0,
    result: null,
    frozen: false,
    best: null,
    fbTimer: null,
    cid: 0
  };

  /* ---------------------------- 공용 UI ---------------------------- */
  function feedback(main, cls, sub, dur) {
    S.lastFb = { main: main, sub: sub || '', cls: cls || '', at: +S.clock.toFixed(2) };
    if (!el.feedback) return;
    el.feedback.className = 'feedback';
    void el.feedback.offsetWidth;
    el.feedback.innerHTML = main + (sub ? '<small>' + sub + '</small>' : '');
    el.feedback.className = 'feedback show ' + (cls || '');
    clearTimeout(S.fbTimer);
    S.fbTimer = setTimeout(function () { el.feedback.className = 'feedback'; }, dur || 950);
  }
  function setHint(t) { if (el.hint) el.hint.textContent = t; }
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    el.toast.classList.remove('show'); void el.toast.offsetWidth; el.toast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.hidden = true; }, 2200);
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function updateMuteBtn() {
    var m = SFX.isMuted();
    if (el.btnMute) el.btnMute.textContent = m ? '🔇' : '🔊';
    if (el.btnMuteTitle) el.btnMuteTitle.textContent = m ? '🔇' : '🔊';
  }

  /* ---------------------------- HUD ---------------------------- */
  function updateHUD() {
    if (!el.hudStop) return;
    if (S.phase === 'transit') {
      var nx = D.STOPS[S.nextStopIdx];
      el.hudStop.innerHTML = '<b>→ ' + (S.nextStopIdx) + '/12</b> ' + (nx ? nx.name : '');
      el.hudSub.textContent = '운행 중';
    } else {
      el.hudStop.innerHTML = '<b>' + (S.stopIdx + 1) + '/12</b> ' + S.stopName;
      el.hudSub.textContent = S.stopSub || '';
    }
    el.hudRescued.innerHTML = '구출 <b>' + S.rescued + '</b><span>/' + R.minRescued + '</span>';
    el.hudMissed.innerHTML = '민원 <b class="' + (S.missed >= R.missLimit ? 'max' : S.missed > 0 ? 'has' : '') + '">' + S.missed + '</b>/' + R.missLimit;
    var hearts = '';
    for (var i = 0; i < R.mentalMax; i++) hearts += '<span class="heart ' + (i < S.mental ? 'on' : 'off') + '">' + (i < S.mental ? '♥' : '♡') + '</span>';
    el.mental.innerHTML = hearts;
    el.mental.setAttribute('aria-label', '정신력 ' + S.mental + ' / ' + R.mentalMax);
  }
  function mentalHitAnim() {
    el.mental.classList.remove('hit'); void el.mental.offsetWidth; el.mental.classList.add('hit');
  }
  function updateButtons() {
    var isStop = S.phase === 'stop';
    var hasThreat = !!(S.threat && S.threat.active);
    var cabinActive = !!(S.cabinEvent && S.cabinEvent.active);
    var closing = !!(S.doorClosing && !S.doorClosing.done);
    el.btnOpen.disabled = !(isStop && (!S.doorOpen || closing) && !S.jumpscare);
    el.btnClose.disabled = !(isStop && S.doorOpen && !closing && !S.jumpscare);
    el.btnGo.disabled = !(isStop && !closing && !S.jumpscare);
    el.btnBell.disabled = !(cabinActive && !S.jumpscare);
    /* 문은 도착 즉시 자동으로 열린다 → 기본 활성은 '문 닫기'.
       걸어오는 손님이 다 사라지면(탑승 완료·차단 완료) '액셀 출발'이 빛난다 */
    var coming = (S.pending || []).some(function (p) { return p.kind !== 'chaser'; }) ||
      (S.candidates || []).some(function (c) { return c.state === 'approach' || c.state === 'waiting' || c.state === 'boarding'; });
    el.btnOpen.classList.toggle('ready', !el.btnOpen.disabled && !closing);
    el.btnClose.classList.toggle('ready', !el.btnClose.disabled && !hasThreat);
    el.btnClose.classList.toggle('hot', isStop && S.doorOpen && hasThreat && !closing);
    el.btnClose.classList.toggle('closing', closing);
    el.btnGo.classList.toggle('ready', !el.btnGo.disabled && !coming && !hasThreat && !S.doorOpen && S.doorAmt < 0.05);
    el.btnGo.classList.toggle('needs-close', isStop && S.doorOpen && !closing);
    el.btnGo.classList.toggle('hot', isStop && S.doorOpen && hasThreat && !closing);
    el.btnBell.classList.toggle('ringing', cabinActive);
    el.hint.classList.toggle('danger', hasThreat || closing || (S.hollowState && S.hollowState.phase === 'threat') || cabinActive);
  }

  /* ---------------------------- v3 공포 연출(fx) ---------------------------- */
  function fxBurst(flash, dark, glitch, col) {
    if (flash != null) S.fx.flash = Math.max(S.fx.flash, flash);
    if (dark != null) S.fx.dark = Math.max(S.fx.dark, dark);
    if (glitch != null) S.fx.glitch = Math.max(S.fx.glitch, glitch);
    if (col) S.fx.flashCol = col;
  }
  function heartbeat() { S.fx.heart = 1; SFX.heart(); }
  function updateFx(dt) {
    var fx = S.fx;
    fx.flash = Math.max(0, fx.flash - dt * 4.6);
    fx.dark = Math.max(0, fx.dark - dt * 5.0);
    fx.glitch = Math.max(0, fx.glitch - dt * 2.2);
    fx.heart = Math.max(0, fx.heart - dt * 2.1);
    fx.crack = Math.max(0, fx.crack - dt * 1.5);
    var threatOn = !!(S.threat && S.threat.active) || !!(S.cabinEvent && S.cabinEvent.active) ||
      !!(S.hollowState && S.hollowState.phase === 'threat') || !!(S.doorClosing && !S.doorClosing.done);
    var targetRed = threatOn ? ((S.doorClosing && !S.doorClosing.done) ? 0.85 : 0.62) : 0;
    fx.red += (targetRed - fx.red) * Math.min(1, dt * (targetRed > fx.red ? 7 : 2.6));
    if (S.glassSlam) { S.glassSlam.t += dt; if (S.glassSlam.t >= S.glassSlam.dur) S.glassSlam = null; }
  }
  function syncFxLayer() {
    if (!el.fxLayer) return;
    var closing = !!(S.doorClosing && !S.doorClosing.done);
    var pulse = !!(S.threat && S.threat.active) || !!(S.cabinEvent && S.cabinEvent.active) ||
      !!(S.hollowState && S.hollowState.phase === 'threat') || closing;
    el.fxLayer.classList.toggle('pulse', pulse);
    el.fxLayer.classList.toggle('glitch', S.fx.glitch > 0.15);
    el.fxLayer.classList.toggle('closing', closing);
  }

  /* ---------------------------- 단말기 ---------------------------- */
  function setTerminal(state, line1, line2, holdSec) {
    S.terminal = {
      state: state, line1: line1, line2: line2 || '',
      glitch: state === 'err' ? 1 : 0, flash: 1,
      holdUntil: S.clock + (holdSec == null ? 1.3 : holdSec)
    };
  }
  function updateTerminal(dt) {
    var tm = S.terminal;
    tm.glitch = Math.max(0, tm.glitch - dt * 0.8);
    tm.flash = Math.max(0, tm.flash - dt * 2.4);
    if (S.clock >= tm.holdUntil && tm.state !== 'idle') {
      S.terminal = { state: 'idle', line1: '카드를 대 주세요', line2: '', glitch: 0, flash: 0, holdUntil: 0 };
    }
  }

  /* ---------------------------- 시드 ---------------------------- */
  function hashSeed(n) { var s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); }

  /* ---------------------------- 런 시작 ---------------------------- */
  function startRun(seed) {
    S.seed = (seed == null || isNaN(seed)) ? (Math.floor(Date.now() % 100000) + 1019) : Number(seed);
    S.phase = 'transit'; S.screen = 'game';
    S.clock = 0; S.elapsed = 0;
    S.stopIdx = 0; S.stopName = ''; S.stopSub = ''; S.stopTime = 0; S.stopPlan = null;
    S.candidates = []; S.pending = [];
    S.boarded = [];
    S.doorOpen = false; S.doorAmt = 0; S.doorState = 'closed'; S.doorClosing = null; S.glassSlam = null;
    S.fx = { flash: 0, flashCol: '235,240,255', dark: 0, red: 0, glitch: 0, heart: 0, crack: 0 };
    S.bonus = 0; S.lastFb = null;
    S.mental = R.mentalMax; S.rescued = 0; S.blocked = 0; S.cabinSaved = 0; S.missed = 0; S.score = 0;
    S.threat = null; S.hollowState = null; S.hollowFace = 0; S.cabinEvent = null;
    S.transitT = 0; S.transitDur = 2.2; S.nextStopIdx = 0; S.lastDepartedIdx = -1;
    S.roadScroll = 0; S.jumpscare = null; S.shake = 0; S.hbT = 0; S.result = null; S.cid = 0;
    S.wiperT = 0; S.wiperPhase = null; S.wiper = { a: 0, moving: false, dir: 0 };
    S.doorWarn = null; S.openDoorPunish = null;
    S.terminal = { state: 'idle', line1: '카드를 대 주세요', line2: '', glitch: 0, flash: 0, holdUntil: 0 };
    showScreen('game');
    updateHUD(); updateButtons();
    setHint('출발 — 안개 낀 국도, 첫 정류장 구봉교로 향합니다');
    SFX.ensure(); SFX.startAmbient(); SFX.playBgm(); SFX.start(); SFX.setEngine(0.08, 0.5); SFX.depart();
  }

  function showScreen(which) {
    el.screenTitle.hidden = which !== 'title';
    el.screenGame.hidden = which !== 'game';
    el.overGame.hidden = true; el.overEnd.hidden = true;
    if (which === 'game') { resizeCanvas(); }
  }
  function toTitle() {
    S.phase = 'title'; S.screen = 'title';
    S.doorClosing = null; S.doorState = 'closed';
    SFX.setEngine(0.02, 0);
    SFX.stopBgm(); SFX.stopGhosts();
    showScreen('title');
    refreshBestLine();
    resizeTitle();
  }

  /* ---------------------------- 정류장 계획 ---------------------------- */
  function buildStopPlan(idx) {
    var def = D.STOPS[idx];
    var plan = [];
    var lastNormalId = null;
    (def.plan || []).forEach(function (p, i) {
      var id = 'c' + (++S.cid);
      if (p.t === 'normal') {
        plan.push({ id: id, kind: 'normal', art: p.art, delay: p.delay, dur: R.walkSec });
        lastNormalId = id;
      } else if (p.t === 'cardErr') {
        plan.push({ id: id, kind: 'cardErr', disguise: p.disguise, reveal: p.reveal, msg: p.msg, delay: p.delay, dur: R.walkSec });
      } else if (p.t === 'mirror') {
        var mk = p.mirrorKind;
        if (idx === 8) {
          var opts = ['wet', 'noFace', 'bentNeck', 'redEyes'];
          mk = opts[S.seed % opts.length];
        }
        plan.push({ id: id, kind: 'mirror', disguise: p.disguise, mirrorKind: mk, delay: p.delay, dur: R.walkSec });
      } else if (p.t === 'midwalk') {
        plan.push({ id: id, kind: 'midwalk', sub: p.sub, disguise: p.disguise, delay: p.delay, dur: R.walkSec });
      } else if (p.t === 'chaser') {
        plan.push({ id: id, kind: 'chaser', art: p.art, label: p.label, after: lastNormalId, dur: R.walkSecChaser });
      }
    });
    return { def: def, items: plan, hollow: !!def.hollow, terminal: !!def.terminal };
  }

  function arriveStop(idx) {
    var def = D.STOPS[idx];
    S.stopIdx = idx; S.stopName = def.name; S.stopSub = def.sub || '';
    S.stopTime = 0;
    /* v2: 정류장에 도착하면 버스 문이 자동으로 열린다 (치익—) */
    S.doorOpen = true; S.doorAmt = Math.max(S.doorAmt, 0.06);
    S.doorState = 'open'; S.doorClosing = null; S.glassSlam = null;
    S.threat = null; S.hollowState = null; S.hollowFace = 0; S.cabinEvent = null;
    S.stopPlan = buildStopPlan(idx);
    S.candidates = []; S.pending = S.stopPlan.items.slice();
    S.stopHintSpawn = false;
    S.wiperT = 0; S.wiperPhase = 'stop';
    S.terminal = { state: 'idle', line1: '카드를 대 주세요', line2: '', glitch: 0, flash: 0, holdUntil: 0 };
    S.phase = 'stop';
    SFX.airBrake(); SFX.setEngine(0.05, 0.04); SFX.doorOpen();
    if (S.stopPlan.hollow) { S.hollowState = { phase: 'idle', t: 0 }; setHint('안개 다리 — 인적이 없다. 문이 열렸다 — 수상하면 즉시 닫아라'); }
    else setHint('정류장 도착 — 문 열림! 걸어오는 손님을 확인하세요');
    updateHUD(); updateButtons();
    feedback(def.name, 'stopname', (def.sub || '') + ' · 문 열림', 950);
  }

  function spawnCandidate(it) {
    var c = {
      id: it.id, kind: it.kind, sub: it.sub || null,
      art: it.art || it.disguise,
      frontArt: it.art || it.disguise,
      mirrorArt: null,
      disguise: it.disguise || null, reveal: it.reveal || null,
      mirrorKind: it.mirrorKind || null, msg: it.msg || '', label: it.label || '',
      dur: it.dur || R.walkSec,
      p: 0, state: 'approach', walk: 0, lane: 0, alpha: 1, fade: 0,
      isMonster: false, boardT: 0, after: it.after || null, glitch: 0, _monsterMirror: false,
      transformed: false, mw: null, monsterArt: null, transformP: R.midTransformP, speedMul: 1, jolt: 0,
      morph: it.kind === 'midwalk' ? 0 : 1, postMorphSpeed: 1, stepT: 0.12, stepGap: 0.42
    };
    if (c.kind === 'normal') { c.mirrorArt = c.art; }
    else if (c.kind === 'cardErr') { c.mirrorArt = null; /* 거울에 비치지 않는 흔적 */ c._monsterMirror = false; }
    else if (c.kind === 'mirror') { c.mirrorArt = c.mirrorKind; c.isMonster = true; c._monsterMirror = true; }
    else if (c.kind === 'midwalk') {
      var mw = D.MIDWALK[it.sub] || D.MIDWALK.splitFace;
      c.mw = mw; c.monsterArt = mw.art;
      c.mirrorArt = c.disguise; /* 변이 전까지는 거울에도 평범한 사람 */
      c.transformP = R.midTransformP;
    }
    else if (c.kind === 'chaser') { c.mirrorArt = c.art; c.frontArt = c.art; c.isMonster = true; c._monsterMirror = true; c.p = R.chaserStartP; c.state = 'approach'; c.lane = 0; c.stepGap = 0.34; }
    if (c.mirrorKind) { c.frontArt = c.disguise; }
    /* 같은 정류장에서 연달아 오는 승객은 사이드미러·앞유리에서 서로 다른 자리로 — 절대 겹치지 않게 */
    var lanePad = [0, 1.5, -1.6, -0.8];   /* v5: 앞유리·미러 도로 안에서 좌우로 흩어져 겹치지 않게 */
    if (c.kind !== 'chaser') c.lane = lanePad[S.candidates.length % lanePad.length];
    S.candidates.push(c);
    return c;
  }

  function findCand(id) { for (var i = 0; i < S.candidates.length; i++) if (S.candidates[i].id === id) return S.candidates[i]; return null; }

  /* ---------------------------- 정류장 업데이트 ---------------------------- */
  function updateStop(dt) {
    S.stopTime += dt;

    /* v3: 문이 묵직하게 닫히는 중 — 닫히는 틈으로 괴물이 달려든다 */
    if (S.doorClosing && !S.doorClosing.done) updateDoorClosing(dt);

    /* 빈 정류장 페이크 */
    if (S.stopPlan && S.stopPlan.hollow && S.hollowState) {
      var hs = S.hollowState;
      hs.t += dt;
      if (hs.phase === 'idle' && S.stopTime >= R.hollowDelay) {
        hs.phase = 'face'; hs.t = 0; S.hollowFace = 1;
        heartbeat(); SFX.glitch(); SFX.sting(); SFX.ghost('please');
        fxBurst(0.75, 0.85, 1, '215,228,255');
        S.shake = 0.6;
        feedback('…유리창 코앞에 얼굴', 'warn', '빈 정류장인 줄 알았다', 1000);
        if (S.doorOpen) startHollowThreat();
        else setHint('가로등이 꺼졌다 켜졌다 — 유리창에 얼굴이 붙어 있다');
      } else if (hs.phase === 'face') {
        if (hs.t > 1.9) { hs.phase = 'safe'; hs.t = 0; setHint('…빈 정류장이었다. 출발하자'); }
      } else if (hs.phase === 'safe') {
        S.hollowFace = Math.max(0, S.hollowFace - dt * 1.4);
        if (hs.t > 0.8) S.hollowFace = Math.max(0, S.hollowFace - dt * 2.5);
      } else if (hs.phase === 'fail') {
        S.hollowFace = Math.max(0, S.hollowFace - dt * 1.2);
      }
    }

    /* 대기 중인 승객 등장 */
    for (var i = S.pending.length - 1; i >= 0; i--) {
      var it = S.pending[i];
      if (it.kind === 'chaser') continue; /* 앞 승객 탑승 후 등장 */
      if (S.stopTime >= (it.delay || 0)) {
        S.pending.splice(i, 1);
        var nc = spawnCandidate(it);
        if (nc.kind === 'mirror') SFX.ghost('please', 220);
        if (!S.stopHintSpawn && !(S.stopPlan && S.stopPlan.hollow) && nc.kind !== 'midwalk') {
          S.stopHintSpawn = true;
          setHint('걸어오는 손님 — 수상하면 즉시 문 닫기!');
        }
      }
    }

    /* 다가오는 승객 이동 */
    var dcAct = !!(S.doorClosing && !S.doorClosing.done);
    for (var j = 0; j < S.candidates.length; j++) {
      var c = S.candidates[j];
      if (c.jolt > 0) c.jolt = Math.max(0, c.jolt - dt);
      /* v4: 변이 진행 — 위장 모습과 괴물이 겹쳐 떨리며 자연스럽게(0.4~0.55초) 뒤틀린다 (순간이동 금지) */
      var morphing = (c.kind === 'midwalk' && c.transformed && c.morph < 1);
      if (morphing) {
        var mSec = (c.mw && c.mw.morphSec) || R.midMorphSec || 0.5;
        c.morph = Math.min(1, c.morph + dt / mSec);
        c.walk += dt * 15;
        if (c.morph >= 1) {
          c.frontArt = c.mw.art; c.mirrorArt = c.mw.art;
          c.speedMul = c.postMorphSpeed == null ? 1 : c.postMorphSpeed;
          c.jolt = Math.max(c.jolt, 0.25);
        }
      }
      /* v4: 발소리 — 거리(p) 비례 볼륨, 괴물은 묵직한 무거운 발소리 */
      if (c.state === 'approach' && c.p > 0.02 && c.p < 0.97 && !morphing) {
        c.stepT += dt;
        if (c.stepT >= c.stepGap) {
          c.stepT = 0;
          var pan = Math.max(-0.5, Math.min(0.5, (c.lane || 0) * 0.16 + 0.12));
          if (c.kind === 'chaser' || (c.kind === 'midwalk' && c.transformed)) SFX.step(c.p, 'heavy', pan);
          else if (c.kind === 'cardErr') SFX.step(c.p * 0.8, 'heavy', pan);
          else if (c.kind === 'mirror') SFX.step(c.p, 'heavy', pan);
          else SFX.step(c.p, c.art === 'grandma' ? 'slipper' : (c.art === 'student' ? 'drag' : 'heel'), pan);
        }
      }
      var isMonsterC = c.kind === 'chaser' || c.kind === 'mirror' || (c.kind === 'midwalk' && c.transformed) ||
        (c.state === 'threat' && S.threat && S.threat.cand === c && c.frontArt !== c.disguise);
      /* v3: 문이 닫히는 동안 괴물이 갑자기 가속해 유리창 코앞까지 달려든다 */
      if (dcAct && isMonsterC && c.p < 1 && (c.state === 'approach' || c.state === 'threat' || c.state === 'atdoor' || c.state === 'waiting')) {
        var rushT = Math.max(0.07, S.doorClosing.dur * R.doorRushT - S.doorClosing.t);
        c.p = Math.min(1, c.p + (1 - c.p) * Math.min(1, dt / rushT * 1.25));
        c.walk += dt * 18;
        if (!c.monsterArt) c.monsterArt = c.frontArt || c.mirrorArt || 'redEyes';
        if (c.p >= 0.999) {
          c.p = 1;
          if (c.state === 'approach' || c.state === 'waiting') c.state = 'atdoor';
        }
        continue;
      }
      if (c.state === 'approach') {
        var mul = c.speedMul == null ? 1 : c.speedMul;
        var closeBoost = (dcAct && c.kind === 'normal') ? 1.18 : 1;
        if (morphing) { c.p += 0; }
        else c.p += dt / c.dur * mul * closeBoost;
        var ws = c.kind === 'chaser' ? 11 : (c.kind === 'midwalk' && c.transformed) ? (c.sub === 'longRush' ? 15 : 8.6) : c.kind === 'cardErr' ? 6.2 : 6.6;
        c.walk += dt * ws * (mul <= 0 ? 0.25 : 1);
        if (c.kind === 'midwalk' && !c.transformed && c.p >= c.transformP) {
          c.p = c.transformP;
          c.walk = 0;
          midTransform(c);
          if (c.state !== 'approach') continue;
        }
        if (c.p >= 1) { c.p = 1; arriveAtDoor(c); }
      } else if (c.state === 'boarding') {
        c.boardT -= dt;
        c.walk += dt * 4;
        if (c.boardT <= 0) finishBoard(c);
      } else if (c.state === 'blocked') {
        c.fade += dt * 1.6;
        if (c.fade >= 1) { c.fade = 1; c.state = 'done'; }
      } else if (c.state === 'atdoor' || c.state === 'waiting' || c.state === 'threat') {
        /* 대기 중 미세한 움직임 — v4: 돌변 괴물은 멈추지 않고 천천히 커지며 다가온다 */
        c.walk += dt * 0.4;
        if (c.state === 'threat' && !morphing && c.kind === 'midwalk' && c.transformed && c.p < 1) {
          var tmul = c.speedMul == null ? 1 : c.speedMul;
          c.p = Math.min(1, c.p + dt / c.dur * tmul);
          c.walk += dt * 6.5;
        }
      }
    }

    /* 위협 카운트다운 — 문이 닫히는 동안에는 멈춘다(닫히면 그때 차단 확정) */
    if (S.threat && S.threat.active && !dcAct) {
      S.threat.remain -= dt;
      S.hbT += dt;
      if (S.hbT >= 0.46) { S.hbT = 0; heartbeat(); }
      if (S.threat.remain <= 0) resolveThreatFail();
    } else if (S.hollowState && S.hollowState.phase === 'threat') {
      /* hollow 위협은 S.threat 로 통합 관리됨 */
    }

    updateTerminal(dt);
    if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 2.4);
  }

  function arriveAtDoor(c) {
    c.p = 1;
    /* v3: 문이 닫히는 중 — 닫히는 틈으로 정상 승객만 아슬아슬하게 올라탈 수 있다 */
    var dcAct = !!(S.doorClosing && !S.doorClosing.done);
    if (dcAct) {
      if (c.kind === 'normal' && S.doorAmt >= R.doorGapBoard) {
        startBoard(c);
        feedback('아슬아슬 탑승!', 'warn', '문이 닫히기 직전에 올라탔다', 900);
        setHint('아슬아슬하게 탑승! — 문이 닫힌다');
        return;
      }
      if (c.kind === 'normal' || c.kind === 'cardErr' || (c.kind === 'midwalk' && !c.transformed)) {
        c.state = 'waiting'; SFX.knock();
        setHint(c.kind === 'normal' ? '닫히는 문에 막혔다 — 문 열기를 눌러 맞이하라' : '닫히는 문 앞에서 기다린다 — 문 열기!');
        return;
      }
      /* 괴물류는 유리창에 달라붙어 문이 다 닫히기를 기다린다 (slam은 finalizeDoorClose) */
      c.state = 'atdoor';
      return;
    }
    if (c.kind === 'normal') {
      if (S.doorOpen && !S.threat) { startBoard(c); }
      else { c.state = 'waiting'; if (S.doorOpen) { setHint('단말기 앞이 막혔다 — 먼저 처리하라'); } else { SFX.knock(); setHint('승객이 문 앞에서 기다린다 — 문 열기!'); } }
    } else if (c.kind === 'cardErr') {
      if (S.doorOpen) { c.state = 'threat'; startCardThreat(c); }
      else { c.state = 'waiting'; SFX.knock(); setHint('승객이 문 앞에서 기다린다 — 문 열기!'); }
    } else if (c.kind === 'mirror') {
      if (!S.doorOpen) { blockCandidate(c, '거울 반사 차단', '문을 닫아 괴물을 차 밖에 두었다', true); }
      else { c.state = 'threat'; failMirror(c); }
    } else if (c.kind === 'midwalk') {
      if (!S.doorOpen) { blockCandidate(c, '차단 성공!', '문이 닫혀 있어 못 들어온다', true); }
      else if (c.transformed) { c.state = 'threat'; failMidwalk(c); }
      else { c.state = 'approach'; c.p = Math.max(0, c.transformP - 0.02); }
    } else if (c.kind === 'chaser') {
      if (!S.doorOpen) { blockCandidate(c, '추격자 차단', '문을 닫아 검은 형체를 차 밖에 두었다', true); }
      else { c.state = 'threat'; failChaser(c); }
    }
  }

  function startBoard(c) {
    c.state = 'boarding'; c.boardT = R.boardSec;
    SFX.step(1, c.art === 'grandma' ? 'slipper' : (c.art === 'student' ? 'drag' : 'heel'), 0.4);
  }
  function finishBoard(c) {
    if (c.state === 'done') return;
    c.state = 'done'; c.alpha = 0;
    S.rescued++;
    var bid = 'b' + S.rescued;
    S.boarded.push({ id: bid, art: c.art, trans: null });
    S.score += 100;
    setTerminal('ok', '삑! 승차입니다', '', 1.25);
    SFX.beepOk();
    feedback('삑! 승차입니다', 'ok', '구출 ' + S.rescued + '명', 900);
    setHint('탑승 완료 — 다음 손님을 확인하거나, 출발하세요');
    /* 같은 정류장의 연결 추격자 등장 */
    for (var i = S.pending.length - 1; i >= 0; i--) {
      if (S.pending[i].kind === 'chaser' && S.pending[i].after === c.id) {
        var it = S.pending.splice(i, 1)[0];
        var ch = spawnCandidate(it);
        ch.state = 'approach';
        SFX.glitch(); SFX.step(0.6, 'chaser', 0.35); SFX.ghost('laugh');
        fxBurst(0.55, 0.35, 1, '225,235,255');
        feedback('사이드미러에 검은 형체!!', 'block', '문 닫고 출발!', 1100);
        setHint('⚠ 추격자가 따라붙는다! 문 닫고 출발!');
        S.shake = 0.55;
        break;
      }
    }
    updateHUD(); updateButtons();
  }

  /* 단말기 에러형 */
  function startCardThreat(c) {
    c.state = 'threat';
    c.frontArt = c.reveal; c.isMonster = true; c.glitch = 1;
    S.threat = { active: true, type: 'card', cand: c, remain: R.cardThreatSec, max: R.cardThreatSec };
    S.terminal = { state: 'err', line1: '삐—이—', line2: c.msg || '사람이 아닙니다', glitch: 1, flash: 1, holdUntil: S.clock + 2.4 };
    SFX.beepErr(); SFX.glitch(); SFX.sting(); SFX.ghost('notHuman'); S.shake = 0.85;
    fxBurst(0.9, 0.55, 1, '235,240,255');
    feedback('삐—이—', 'block', c.msg || '사람이 아닙니다', 1150);
    setHint('⚠ 단말기 빨간불! 즉시 문 닫기!');
    updateButtons();
  }

  /* 거울 반전형 — 사이드미러에서 이미 괴물. 문을 열어 두면 문 앞에서 실패 */
  function failMirror(c) {
    setTerminal('err', '삐—이—', '거울을 봤어야 했다', 2.0);
    feedback('거울 속 모습이 진짜였다', 'block', '사이드미러를 확인하라', 1100);
    c.state = 'done'; c.alpha = 0;
    hitMental('mirror', c.mirrorKind || 'bentNeck', '위장 승객이 문을 열고 들어왔다 — 정신력 -1');
  }
  function failChaser(c) {
    setTerminal('err', '삐—이—', '따라 들어왔다', 2.0);
    feedback('검은 형체가 문을 열고 들어왔다', 'block', '탑승 직후 바로 문 닫기!', 1100);
    c.state = 'done'; c.alpha = 0;
    hitMental('chaser', c.art || 'blackChaser', '추격자를 놓쳤다 — 정신력 -1');
  }

  /* 도중 돌변 — 평범하게 걸어오던 승객이 중경에서 갑자기 변한다 */
  var JS_OF_ART = { splitFace: 'redEyes', bentNeck: 'bentNeck', longArms: 'longArms', invert: 'noFace', noFace: 'noFace', longNeck: 'longNeck', redEyes: 'redEyes', blackChaser: 'blackChaser', wet: 'wet' };
  function midTransform(c) {
    var mw = c.mw || D.MIDWALK.splitFace;
    c.transformed = true;
    c.morph = 0;
    c.monsterArt = mw.art;
    c.postMorphSpeed = (mw.speedMul == null ? 1 : mw.speedMul);
    c.speedMul = 0;                 /* 변이하는 동안 제자리에서 경련하듯 떨다가, 끝나면 다시 걸어온다 */
    c.frontArt = c.disguise || c.frontArt;
    c.mirrorArt = c.disguise || c.mirrorArt;
    c.isMonster = true;
    c.jolt = 0.65;
    S.shake = Math.max(S.shake, 0.9);
    /* v4: 변이 "바로 그 프레임" 전용 충격음(서브 쿵 + 금속 스크리치 + 들숨 + 크랙) + 기존 변이음·스팅·귀신 목소리 */
    SFX.morphSting(mw.id);
    if (mw.sound && SFX[mw.sound]) SFX[mw.sound](); else SFX.glitch();
    SFX.sting(); heartbeat();
    fxBurst(1, 0.95, 1, '215,228,255');
    var mwVoice = { splitFace: 'notHuman', snapNeck: 'laugh', longRush: 'laugh', invert: 'whyClose' };
    if (mwVoice[mw.id]) SFX.ghost(mwVoice[mw.id]);
    feedback(mw.text, 'block', mw.sub, 1150);
    if (S.doorOpen && !S.threat && !S.jumpscare) {
      c.state = 'threat';
      S.threat = { active: true, type: 'midwalk', cand: c, remain: R.midThreatSec, max: R.midThreatSec, mw: mw };
      setHint('⚠ ' + mw.name + '! ' + (mw.id === 'longRush' ? '달려온다 — 문 닫아!' : '즉시 문 닫기!'));
    } else if (!S.doorOpen) {
      setHint('⚠ ' + mw.name + '! 문은 닫혀 있다 — 문 앞에서 막아선다');
    } else {
      setHint('⚠ ' + mw.name + '! 문 닫고 출발!');
    }
    updateButtons();
  }
  function failMidwalk(c) {
    if (S.threat && S.threat.type === 'midwalk' && S.threat.cand === c) S.threat = null;
    c.state = 'done'; c.alpha = 0;
    setTerminal('err', '삐—이—', '변이를 막지 못했다', 2.0);
    feedback(c.mw ? c.mw.text : '변이 승객이 들어왔다', 'block', '변이를 보면 즉시 문 닫기!', 1100);
    hitMental('midwalk', JS_OF_ART[c.monsterArt] || 'noFace', '변이 승객을 막지 못했다 — 정신력 -1');
  }
  function startHollowThreat() {
    var hs = S.hollowState; if (!hs) return;
    hs.phase = 'threat';
    S.threat = { active: true, type: 'hollow', cand: null, remain: R.hollowThreatSec, max: R.hollowThreatSec };
    SFX.beepErr(); SFX.glitch(); SFX.sting(); SFX.ghost('laugh'); S.shake = 0.85;
    fxBurst(0.85, 0.5, 1, '235,240,255');
    feedback('유리창에 얼굴이 붙었다!', 'block', '문 닫아!', 1000);
    setHint('⚠ 유리창 얼굴 — 문 닫아!');
    updateButtons();
  }

  function hitMental(kind, jsKind, text) {
    S.mental = Math.max(0, S.mental - 1);
    mentalHitAnim(); updateHUD(); updateButtons();
    SFX.jumpscare(); SFX.ghost('laugh');
    fxBurst(1, 1, 1, '255,235,225');
    S.shake = 1;
    startJumpscare(jsKind || 'noFace', 1.0, function () {
      if (text) feedback('정신력 -1', 'block', text, 1100);
      if (S.mental <= 0) { gameOver('mind'); return; }
      updateButtons();
      if (S.stopPlan && S.stopPlan.hollow && S.hollowState && S.hollowState.phase === 'threat') {
        S.hollowState.phase = 'fail';
        S.threat = null;
      }
      updateHUD();
    });
  }

  function startJumpscare(kind, dur, after) {
    S.jumpscare = { kind: kind, t: 0, dur: dur, after: after };
    fxBurst(1, 1, 1, '255,235,225');
    updateButtons();
  }
  function updateJumpscare(dt) {
    var js = S.jumpscare; if (!js) return;
    js.t += dt;
    if (js.t >= js.dur) {
      S.jumpscare = null;
      var fn = js.after; if (fn) fn();
      updateButtons();
    }
  }

  function blockCandidate(c, main, sub, credit, quiet) {
    c.state = 'blocked'; c.fade = 0;
    if (credit) {
      S.blocked++; S.score += 120;
      setTerminal('block', '차단 완료', '출발하세요', 1.9);
      SFX.success();
      if (!quiet) {
        feedback(main, 'ok', sub, 1050);
        if (!S.threat) setHint('차단 완료 — 바로 출발하세요');
      }
    }
    updateHUD(); updateButtons();
  }

  /* ---------------------------- 문 열기 / 닫기 / 출발 ---------------------------- */
  function openDoor() {
    if (S.phase !== 'stop' || S.jumpscare) return;
    var closingNow = !!(S.doorClosing && !S.doorClosing.done);
    if (!closingNow && S.doorOpen) return;
    if (closingNow && SFX.cancelDoorClose) SFX.cancelDoorClose();
    SFX.click(); SFX.doorOpen();
    if (closingNow) { S.doorClosing = null; S.doorState = 'open'; }
    S.doorOpen = true;
    setHint('문이 다시 열렸다 — 승객을 맞이한다');
    /* 문 앞에서 기다리던 승객들 처리 */
    var waiting = S.candidates.filter(function (c) { return c.state === 'waiting'; }).sort(function (a, b) { return a.id < b.id ? -1 : 1; });
    for (var i = 0; i < waiting.length; i++) {
      var c = waiting[i];
      if (c.kind === 'normal') {
        if (S.threat) break;
        startBoard(c);
      } else if (c.kind === 'cardErr') {
        c.state = 'threat'; startCardThreat(c); break;
      }
    }
    /* 닫히는 동안 유리창에 달라붙어 있던 괴물은 문이 다시 열리는 순간 들어온다 */
    var stuck = S.candidates.filter(function (c) { return c.state === 'atdoor' && (c.kind === 'chaser' || c.kind === 'mirror' || (c.kind === 'midwalk' && c.transformed)); });
    if (stuck.length && !S.threat) { stuck[0].state = 'threat'; failChaserOrMirror(stuck[0]); }
    /* 빈 정류장 얼굴이 유리창에 붙어 있는데 문을 열면… */
    if (S.hollowState && S.hollowState.phase === 'face') startHollowThreat();
    updateButtons();
  }
  function failChaserOrMirror(c) {
    if (c.kind === 'mirror') { failMirror(c); }
    else if (c.kind === 'midwalk') { failMidwalk(c); }
    else { failChaser(c); }
  }

  function closeDoor() {
    if (S.phase !== 'stop' || S.jumpscare) return;
    if (S.doorClosing && !S.doorClosing.done) return;
    if (!S.doorOpen) return;
    SFX.click();
    startDoorClosing('user');
  }

  /* v3: 아슬아슬한 문 닫힘 스릴 — 문이 묵직하게 0.95~1.15초에 걸쳐 닫히는 동안
     괴물은 갑자기 가속해 유리창 코앞까지 달려오고, 문이 닫히는 순간 쾅!! 막힌다 */
  function startDoorClosing(reason) {
    if (S.doorClosing && !S.doorClosing.done) return;
    var th = (S.threat && S.threat.active) ? S.threat : null;
    var nearMonster = null, maxP = 0;
    S.candidates.forEach(function (c) {
      var mon = c.kind === 'chaser' || c.kind === 'mirror' || (c.kind === 'midwalk' && c.transformed) || (th && th.cand === c);
      if (mon && c.state !== 'blocked' && c.state !== 'done' && c.p > maxP) { maxP = c.p; nearMonster = c; }
    });
    var dur = R.doorCloseMin + Math.random() * (R.doorCloseMax - R.doorCloseMin);
    if (th) dur = R.doorCloseMin + Math.random() * 0.12; /* 위협 시 0.95~1.07초 — 더 묵직하게 */
    var remain = th ? th.remain : 0;
    var lastMoment = !!(th && remain <= R.doorBonusWindow) || (!th && nearMonster && maxP >= 0.70);
    var art = null;
    if (th) {
      if (th.type === 'hollow') art = 'windowFace';
      else if (th.type === 'card' && th.cand) art = th.cand.reveal || 'noFace';
      else if (th.type === 'midwalk' && th.cand) art = th.cand.monsterArt || th.cand.frontArt || 'redEyes';
    } else if (nearMonster) {
      art = nearMonster.kind === 'mirror' ? (nearMonster.mirrorArt || 'redEyes') : (nearMonster.monsterArt || nearMonster.frontArt || 'redEyes');
    }
    S.doorClosing = {
      t: 0, dur: dur, startAmt: Math.max(0.08, S.doorAmt), reason: reason || 'user',
      threatType: th ? th.type : null, art: art, lastMoment: lastMoment,
      monster: !!(th || nearMonster), done: false
    };
    S.doorOpen = false; S.doorState = 'closing';
    S.fx.glitch = Math.max(S.fx.glitch, 0.45);
    SFX.doorClosing(dur);
    setHint(art ? '문이 무겁게 닫힌다… 괴물이 달려든다!' : '문이 무겁게 닫힌다 — 치이익—');
    updateButtons();
  }

  function updateDoorClosing(dt) {
    var dc = S.doorClosing; if (!dc || dc.done) return;
    dc.t = Math.min(dc.dur, dc.t + dt);
    if (!dc.art) {
      for (var i = 0; i < S.candidates.length; i++) {
        var c = S.candidates[i];
        var mon = c.kind === 'chaser' || c.kind === 'mirror' || (c.kind === 'midwalk' && c.transformed);
        if (mon && (c.state === 'approach' || c.state === 'atdoor') && c.p > 0.45) {
          dc.art = c.monsterArt || c.mirrorArt || c.frontArt || 'redEyes';
          dc.monster = true; break;
        }
      }
    }
    if (dc.t >= dc.dur - 0.0005) finalizeDoorClose();
  }

  function finalizeDoorClose() {
    var dc = S.doorClosing; if (!dc || dc.done) return;
    dc.done = true;
    S.doorAmt = 0; S.doorState = 'closed';
    var hadThreat = !!(S.threat && S.threat.active);
    var thType = hadThreat ? S.threat.type : null;
    var blockedNow = 0;
    var monsterArt = dc.art;
    /* 1) 위협 카운트다운 → 차단 확정 */
    if (hadThreat) { resolveThreatBlock(true); blockedNow++; }
    /* 2) 닫히는 동안 유리창에 달라붙은 괴물(추격자·거울 반전·변이) 차단 */
    var stuck = [];
    S.candidates.forEach(function (c) {
      if ((c.kind === 'chaser' || c.kind === 'mirror' || (c.kind === 'midwalk' && c.transformed)) &&
          (c.state === 'atdoor' || c.state === 'approach' || c.state === 'threat') && !c.isCredited) {
        c.isCredited = true; stuck.push(c);
      }
    });
    if (stuck.length) {
      S.blocked += stuck.length; S.score += 120 * stuck.length;
      stuck.forEach(function (c) { c.state = 'blocked'; c.fade = 0; });
      if (!hadThreat) { setTerminal('block', '차단 완료', '출발하세요', 1.9); SFX.success(); }
      blockedNow += stuck.length;
      if (!monsterArt) monsterArt = stuck[0].monsterArt || stuck[0].mirrorArt || stuck[0].frontArt || 'redEyes';
    }
    if (blockedNow > 0) {
      if (dc.lastMoment) { S.bonus++; S.score += R.doorBonus; }
      S.shake = Math.max(S.shake, dc.lastMoment ? 1.3 : 0.95);
      fxBurst(dc.lastMoment ? 1 : 0.55, dc.lastMoment ? 0.75 : 0.15, 0.9, '255,225,205');
      S.fx.crack = 1;
      S.glassSlam = { t: 0, dur: dc.lastMoment ? 0.8 : 0.56, art: monsterArt || 'redEyes', bonus: !!dc.lastMoment };
      SFX.doorSlam(); SFX.glassSlam();
      if (dc.lastMoment) {
        SFX.ghost('laugh'); S.fx.red = 1;
        feedback('아슬아슬 차단!', 'block', '+보너스 ' + R.doorBonus + '점 · 코앞에서 문이 닫혔다!', 1250);
        setHint('아슬아슬 차단! (+' + R.doorBonus + ') — 바로 출발하세요');
      } else {
        feedback('쾅!! 차단 성공', 'ok', '괴물이 유리창에 부딪혀 막혔다 — 출발하세요', 1100);
        setHint('차단 완료 — 바로 출발하세요');
      }
      if (dc.monster && !dc.lastMoment && (thType === 'hollow' || thType === 'card' || thType === 'midwalk')) {
        SFX.ghost((thType === 'card' || thType === 'hollow') ? 'notHuman' : 'whyClose');
      }
    } else {
      SFX.doorClose();
      feedback('문 닫힘', '', '', 700);
      setHint('문 닫힘 — 승객을 살핀 뒤 출발할 수 있다');
    }
    S.doorClosing = null;
    /* 3) 탑승 중이던 정상 승객 마무리 */
    S.candidates.forEach(function (c) { if (c.state === 'boarding') finishBoard(c); });
    updateHUD(); updateButtons();
    /* (v4: 문 열린 채 출발은 depart()에서 차단되므로 reason==='depart' 경로는 더 이상 쓰지 않는다) */
    if (dc.reason === 'depart') completeDepart();
  }

  function resolveThreatBlock(fromSlam) {
    var th = S.threat; if (!th) return;
    S.threat = null;
    if (th.type === 'card' && th.cand) {
      blockCandidate(th.cand, '쾅! 차단 성공', '문을 닫아 승객을 막았다 — 출발하세요', true, !!fromSlam);
    } else if (th.type === 'midwalk' && th.cand) {
      blockCandidate(th.cand, '쾅! 차단 성공', '문을 닫아 변이 승객을 막았다 — 출발하세요', true, !!fromSlam);
    } else if (th.type === 'hollow') {
      S.blocked++; S.score += 120;
      setTerminal('block', '차단 완료', '', 1.7);
      SFX.success();
      if (S.hollowState) { S.hollowState.phase = 'safe'; S.hollowState.t = 0; }
      if (!fromSlam) {
        feedback('간신히 닫았다', 'ok', '유리창 얼굴이 사라졌다', 1000);
        setHint('문 닫힘 — 서둘러 출발하자');
      }
      updateHUD();
    }
    updateButtons();
  }
  function resolveThreatFail() {
    var th = S.threat; if (!th) return;
    S.threat = null;
    if (th.type === 'card' && th.cand) {
      var c = th.cand; c.state = 'done'; c.alpha = 0;
      setTerminal('err', c.msg || '사람이 아닙니다', '', 2.0);
      hitMental('card', c.reveal || 'noFace', '단말기 경고를 무시했다 — 정신력 -1');
    } else if (th.type === 'hollow') {
      if (S.hollowState) S.hollowState.phase = 'fail';
      setTerminal('err', '유리창 얼굴', '', 1.8);
      hitMental('hollow', 'windowFace', '유리창 얼굴을 마주했다 — 정신력 -1');
    } else if (th.type === 'midwalk' && th.cand) {
      failMidwalk(th.cand);
    }
    updateButtons();
  }

  /* v4: 문이 열린 채 '출발'을 누를 때 — 문 밖에 귀신·위험 승객이 있는지 */
  function openDoorDanger() {
    if (S.threat && S.threat.active) {
      var th = S.threat, art = 'redEyes';
      if (th.type === 'card' && th.cand) art = th.cand.reveal || 'noFace';
      else if (th.type === 'midwalk' && th.cand) art = th.cand.monsterArt || th.cand.frontArt || 'redEyes';
      else if (th.type === 'hollow') art = 'windowFace';
      return { kind: th.type, cand: th.cand || null, art: JS_OF_ART[art] || art };
    }
    if (S.hollowState && (S.hollowState.phase === 'face' || S.hollowState.phase === 'threat')) {
      return { kind: 'hollow', cand: null, art: 'windowFace' };
    }
    var mon = null;
    S.candidates.forEach(function (c) {
      if (c.state === 'blocked' || c.state === 'done' || c.state === 'boarding') return;
      var isMon = c.kind === 'chaser' || c.kind === 'mirror' || c.kind === 'cardErr' || (c.kind === 'midwalk' && c.transformed);
      if (isMon && (!mon || c.p > mon.p)) mon = c;
    });
    if (mon) {
      var mart = mon.kind === 'mirror' ? (mon.mirrorKind || 'redEyes') : (mon.kind === 'cardErr' ? (mon.reveal || 'noFace') : (mon.monsterArt || mon.frontArt || 'redEyes'));
      return { kind: mon.kind, cand: mon, art: JS_OF_ART[mart] || mart };
    }
    return null;
  }

  /* v4: 문 열린 채 출발 — 귀신이 열린 문으로 즉시 난입 (점프스케어 → 운행 중단, 살아서 못 도망감) */
  function punishOpenDepart(info) {
    if (S.jumpscare || S.phase !== 'stop') return;
    S.openDoorPunish = { at: +S.clock.toFixed(2), kind: (info && info.kind) || 'unknown', art: (info && info.art) || 'redEyes' };
    var c = info && info.cand;
    if (c) {
      c.p = 1; c.morph = 1;
      if (c.monsterArt) { c.frontArt = c.monsterArt; c.mirrorArt = c.monsterArt; }
      if (c.kind === 'mirror') { c.frontArt = c.mirrorKind || 'redEyes'; }
      if (c.kind === 'cardErr') { c.frontArt = c.reveal || 'noFace'; }
      c.state = 'done'; c.alpha = 0; c.isMonster = true;
    }
    S.doorOpen = true; S.doorState = 'open';
    S.threat = null;
    S.mental = 0; mentalHitAnim();
    SFX.airBrake(); SFX.buzz();
    S.shake = 1.5;
    fxBurst(1, 0.95, 1, '255,232,222');
    S.fx.red = 1;
    setTerminal('err', '문 열린 채 출발', '귀신 난입', 2.4);
    feedback('문 열린 채 출발!', 'block', '열린 문으로 귀신이 뛰어든다', 1150);
    setHint('⚠ 문을 닫지 않고 출발했다 — 열린 문으로 귀신이 난입!');
    SFX.jumpscare(); SFX.ghost('laugh');
    updateHUD(); updateButtons();
    startJumpscare((info && info.art) || 'redEyes', R.openDoorPunishSec || 1.25, function () {
      if (S.phase === 'stop') gameOver('dooropen');
    });
  }

  /* v4: 문 열린 채 출발(귀신 없음) — 출발 차단 + 버튼 흔들림 + 에어브레이크 경고 + 안내 */
  function warnDoorOpen() {
    S.doorWarn = { at: +S.clock.toFixed(2), count: ((S.doorWarn && S.doorWarn.count) || 0) + 1 };
    if (el.btnGo) {
      el.btnGo.classList.remove('shake'); void el.btnGo.offsetWidth; el.btnGo.classList.add('shake');
      clearTimeout(warnDoorOpen._t);
      warnDoorOpen._t = setTimeout(function () { if (el.btnGo) el.btnGo.classList.remove('shake'); }, R.goShakeMs || 520);
    }
    SFX.airBrake(); SFX.buzz();
    S.shake = Math.max(S.shake, 0.28);
    feedback('문을 먼저 닫으세요!', 'warn', '문이 열린 채로는 출발할 수 없습니다', 1150);
    setHint('⚠ 문을 먼저 닫으세요! — 문이 완전히 닫힌 뒤에만 출발할 수 있습니다');
  }

  function depart() {
    if (S.phase !== 'stop' || S.jumpscare) return;
    if (S.doorClosing && !S.doorClosing.done) return;
    SFX.click();
    /* v4: 문이 열려 있으면 출발 불가 — 위험 승객이 남아 있으면 열린 문으로 난입(운행 중단) */
    if (S.doorOpen || S.doorAmt > 0.02) {
      var danger = openDoorDanger();
      if (danger) { punishOpenDepart(danger); return; }
      warnDoorOpen();
      return;
    }
    /* 문이 완전히 닫힌 뒤에만 안전 출발 */
    completeDepart();
  }

  function completeDepart() {
    /* 탑승 중인 정상 승객은 마무리 */
    S.candidates.forEach(function (c) { if (c.state === 'boarding') finishBoard(c); });

    /* 문 밖에 남은 괴물·추격자·변이 승객은 차단 인정 (문을 닫고 떠났으므로) */
    var credited = false;
    S.candidates.forEach(function (c) {
      if ((c.kind === 'chaser' || c.kind === 'mirror' || (c.kind === 'midwalk' && c.transformed)) &&
          (c.state === 'approach' || c.state === 'atdoor') && !c.isCredited) {
        c.state = 'blocked'; c.fade = 0; c.isCredited = true; credited = true;
      }
    });
    if (credited) { S.blocked++; S.score += 120; }

    /* 정상 승객을 두고 출발 → 놓친 승객(민원) + 멘탈 하락 */
    var leftNormals = S.candidates.filter(function (c) {
      return c.kind === 'normal' && (c.state === 'approach' || c.state === 'waiting' || c.state === 'atdoor');
    }).length + S.pending.filter(function (p) { return p.kind === 'normal'; }).length;
    if (leftNormals > 0) {
      S.missed++;
      S.mental = Math.max(0, S.mental - 1);
      mentalHitAnim();
      S.score = Math.max(0, S.score - 120);
      S.shake = 0.8;
      SFX.fail();
      setTerminal('warn', '놓친 승객', '민원 ' + S.missed + '건', 1.8);
      feedback('놓친 승객 신고!', 'block', '민원 ' + S.missed + '건 / 정신력 -1 / 3건이면 배차 실패', 1200);
      updateHUD();
      if (S.missed >= R.missLimit) { gameOver('dispatch'); return; }
      if (S.mental <= 0) { gameOver('mind'); return; }
    }
    startTransit();
  }

  function startTransit() {
    S.lastDepartedIdx = S.stopIdx;
    S.nextStopIdx = S.stopIdx + 1;
    S.phase = 'transit'; S.doorOpen = false; S.threat = null; S.hollowState = null; S.hollowFace = 0;
    S.doorState = 'closed'; S.doorClosing = null; S.glassSlam = null;
    S.candidates = []; S.pending = [];
    S.transitT = 0;
    var armed = D.TRANSIT_EVENT_AFTER.indexOf(S.lastDepartedIdx) >= 0 && S.boarded.length > 0;
    S.transitDur = armed ? R.transitEventSec : R.transitSec;
    S.cabinEvent = armed ? { armed: true, active: false, done: false, targetId: null, kind: null, remain: 0, max: R.cabinWindow, _started: false } : null;
    SFX.depart(); SFX.setEngine(0.085, 0.65);
    feedback('출발!', '', '다음 정류장 → ' + D.STOPS[S.nextStopIdx].name, 750);
    setHint('운행 중 — 다음 정류장 ' + D.STOPS[S.nextStopIdx].name);
    updateHUD(); updateButtons();
  }

  /* ---------------------------- 이동 구간 ---------------------------- */
  function updateTransit(dt) {
    S.transitT += dt;
    S.roadScroll += dt * 0.62;
    S.elapsed += dt;
    var ce = S.cabinEvent;
    if (ce && ce.armed && !ce._started && S.transitT >= R.cabinStart) {
      ce._started = true;
      var len = S.boarded.length;
      if (len > 0) {
        var ti = (S.lastDepartedIdx + Math.floor(S.seed / 7)) % len;
        var kinds = D.TRANSIT_KINDS;
        var kd = kinds[(S.lastDepartedIdx + Math.floor(S.seed / 3)) % kinds.length];
        var target = S.boarded[ti];
        target.trans = kd;
        ce.active = true; ce.targetId = target.id; ce.kind = kd; ce.remain = R.cabinWindow; ce.max = R.cabinWindow;
        SFX.glitch(); SFX.sting(); heartbeat(); SFX.ghost('whyClose');
        fxBurst(0.7, 0.5, 1, '230,235,255'); S.shake = 0.65;
        feedback('룸미러 속 승객이 바뀌었다!', 'block', '하차벨을 눌러라!', 1200);
        setHint('⚠ 룸미러 이상! 하차벨!');
        updateButtons();
      } else ce.done = true;
    }
    if (ce && ce.active) {
      ce.remain -= dt;
      S.hbT += dt;
      if (S.hbT >= 0.46) { S.hbT = 0; heartbeat(); }
      if (ce.remain <= 0) resolveCabinFail();
    }
    if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 2.4);
    updateTerminal(dt);
    if (S.transitT >= S.transitDur && !(ce && ce.active)) {
      if (S.nextStopIdx >= D.STOPS.length - 1) { arriveTerminal(); }
      else arrivalOrTerminal(S.nextStopIdx);
    }
  }
  function arrivalOrTerminal(idx) {
    if (D.STOPS[idx].terminal || idx >= D.STOPS.length - 1) { arriveTerminal(); return; }
    arriveStop(idx);
  }
  function arriveTerminal() {
    S.stopIdx = D.STOPS.length - 1; S.stopName = D.STOPS[D.STOPS.length - 1].name; S.stopSub = D.STOPS[D.STOPS.length - 1].sub;
    S.phase = 'ending'; S.doorOpen = false; S.cabinEvent = null; S.threat = null;
    SFX.airBrake(); SFX.setEngine(0.03, 0);
    finishRun();
  }

  function bell() {
    if (S.phase === 'transit' && S.cabinEvent && S.cabinEvent.active && !S.jumpscare) {
      var ce = S.cabinEvent;
      ce.active = false; ce.done = true;
      var target = null;
      for (var i = 0; i < S.boarded.length; i++) if (S.boarded[i].id === ce.targetId) target = S.boarded[i];
      if (target) S.boarded = S.boarded.filter(function (b) { return b.id !== ce.targetId; });
      S.cabinSaved++; S.score += 150;
      SFX.bell(); SFX.success();
      setTerminal('block', '하차 완료', '비상 정차', 1.6);
      feedback('비상 정차!', 'ok', '위험 승객을 하차시켰다', 1000);
      setHint('위기 탈출 — 잠시 후 다음 정류장');
      S.transitT = Math.max(S.transitT, S.transitDur - 0.95);
      S.shake = 0;
    } else {
      SFX.buzz();
      setHint('지금은 하차벨을 누를 때가 아니다');
    }
    updateButtons();
  }
  function resolveCabinFail() {
    var ce = S.cabinEvent; if (!ce) return;
    ce.active = false; ce.done = true;
    S.boarded = S.boarded.filter(function (b) { return b.id !== ce.targetId; });
    setTerminal('err', '놓쳤다', '차내 변장 승객', 2.0);
    hitMental('cabin', ce.kind || 'noFace', '차내 변장 승객을 놓쳤다 — 정신력 -1');
    updateButtons();
  }

  /* ---------------------------- 점수 · 종료 ---------------------------- */
  function calcResult(success) {
    var grade = 'C', stars = 1;
    if (success) {
      if (S.rescued >= 15 && S.blocked >= 10 && S.mental >= R.mentalMax && S.missed === 0) { grade = 'S'; stars = 3; }
      else if (S.rescued >= 14 && S.missed === 0) { grade = 'A'; stars = 3; }
      else if (S.rescued >= 11) { grade = 'B'; stars = 2; }
      else { grade = 'C'; stars = 1; }
    } else { grade = 'F'; stars = 0; }
    return { success: success, grade: grade, stars: stars, rescued: S.rescued, blocked: S.blocked, cabinSaved: S.cabinSaved, missed: S.missed, mental: S.mental, elapsed: Math.floor(S.elapsed), score: S.score, bonus: S.bonus };
  }
  function loadBest() {
    try { var s = localStorage.getItem('bus404.best.v1'); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  function saveBest(res) {
    var prev = loadBest();
    var better = !prev || res.grade > prev.grade || (res.grade === prev.grade && res.score > (prev.score || 0));
    if (better) { try { localStorage.setItem('bus404.best.v1', JSON.stringify(res)); } catch (e) {} return true; }
    return false;
  }
  function refreshBestLine() {
    var b = loadBest();
    if (el.bestLine) {
      el.bestLine.innerHTML = b ? ('최고 기록 — <b>' + b.grade + '등급</b> · 구출 ' + b.rescued + '명 · 차단 ' + b.blocked + '건 · ' + fmtTime(b.elapsed)) : '아직 도착 기록이 없어요';
    }
  }
  function finishRun() {
    S.phase = 'ending';
    var success = S.rescued >= R.minRescued;
    var res = calcResult(success);
    res.isBest = success ? saveBest(res) : false;
    S.result = res;
    updateHUD(); updateButtons();

    el.endKicker.textContent = success ? '종점 도착 · 운행 완료' : '종점 도착 · 인원 미달';
    el.endTitle.textContent = success ? '안개 터미널에 도착했다' : '인원이 모자랐다';
    el.endSub.textContent = success
      ? '앞문이 닫히고, 안개가 걷힌다. 오늘 밤 국도에 남은 것은 아무도 없다.'
      : '최소 구출 인원 ' + R.minRescued + '명을 채우지 못했다. 배차 기록에 오늘 밤 운행은 무효로 남는다.';
    var st = '';
    for (var i = 0; i < 3; i++) st += '<span class="star ' + (i < res.stars ? 'on' : 'off') + '">' + (i < res.stars ? '★' : '☆') + '</span>';
    el.endStars.innerHTML = st;
    el.endStats.innerHTML =
      stat('구출 승객', S.rescued + '명', '목표 ' + R.minRescued + '명') +
      stat('차단', S.blocked + '건', '단말기·거울·추격자·변이·유리창') +
      stat('차내 하차', S.cabinSaved + '건', '룸미러 변장') +
      stat('놓친 승객', S.missed + '건', '민원 ' + S.missed + '/3') +
      stat('정신력', S.mental + ' / ' + R.mentalMax, '') +
      stat('운행 시간', fmtTime(S.elapsed), '점수 ' + S.score) +
      stat('아슬아슬 차단', S.bonus + '건', '+' + (S.bonus * R.doorBonus) + '점 · 코앞에서 닫기');
    el.endRank.innerHTML = success
      ? ('등급 <b>' + res.grade + '</b> · ' + (res.grade === 'S' ? '안개를 꿰뚫는 베테랑 기사' : res.grade === 'A' ? '노련한 심야 기사' : res.grade === 'B' ? '무사히 종점에 닿은 기사' : '아슬아슬하게 살아남은 기사'))
      : '다시 한 번 도전해 보자';
    el.endBest.textContent = res.isBest ? '🏆 새 최고 기록!' : (loadBest() ? '최고 기록: ' + loadBest().grade + '등급 · 구출 ' + loadBest().rescued + '명' : '');

    // 🏆 랭킹 (ranking.js) — bus-404
    try {
      if (window.PlayRanking) {
        PlayRanking.result('bus-404', S.score, { into: document.querySelector('#overEnd .end-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
    el.overEnd.hidden = false;
    if (success) SFX.success(); else SFX.fail();
    SFX.duckBgm(0.3);
  }
  function stat(k, v, s) {
    return '<div class="stat"><span class="st-k">' + k + '</span><b class="st-v">' + v + '</b>' + (s ? '<small>' + s + '</small>' : '') + '</div>';
  }

  function gameOver(reason) {
    S.phase = 'gameover';
    S.result = { reason: reason, rescued: S.rescued, blocked: S.blocked, cabinSaved: S.cabinSaved, missed: S.missed, mental: S.mental, elapsed: Math.floor(S.elapsed), score: S.score, bonus: S.bonus };
    updateButtons();
    var kicker = 'GAME OVER', title = '운행 중단', sub = '';
    if (reason === 'dispatch') {
      title = '배차 실패 — 운행 중단';
      sub = '정상 승객을 두고 출발한 민원이 3건 쌓였다. 배차실 무전이 끊이지 않는다.';
    } else if (reason === 'mind') {
      title = '정신력 소진 — 운행 불가';
      sub = '핸들을 잡을 수 없다. 안개가 앞유리를 삼키고, 차는 국도 한가운데 멈춘다.';
    } else if (reason === 'dooropen') {
      title = '문 열린 채 출발 — 귀신 난입';
      sub = '문을 닫지 않고 출발하려 한 순간, 열려 있던 문으로 괴물이 뛰어들었다. 문이 완전히 닫히기 전에는 절대 출발할 수 없다.';
    }
    el.overKicker.textContent = kicker;
    el.overTitle.textContent = title;
    el.overSub.textContent = sub;
    el.overStats.innerHTML =
      stat('구출 승객', S.rescued + '명', '목표 ' + R.minRescued + '명') +
      stat('차단', S.blocked + '건', '') +
      stat('놓친 승객', S.missed + '건', '민원 3건 초과') +
      stat('정신력', S.mental + ' / ' + R.mentalMax, '');

    // 🏆 랭킹 (ranking.js) — bus-404
    try {
      if (window.PlayRanking) {
        PlayRanking.result('bus-404', S.score, { into: document.querySelector('#overGame .over-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
    el.overGame.hidden = false;
    SFX.fail(); SFX.setEngine(0.02, 0); SFX.duckBgm(0.22);
  }

  function shareResult() {
    var r = S.result; if (!r) return;
    var text = D.shareText + '\n🚌 구출 ' + r.rescued + '명 · 차단 ' + r.blocked + '건 · ' + (r.grade || '') + '등급 · ⏱ ' + fmtTime(r.elapsed) + '\nhttps://play.hancum.com/games/bus-404/';
    if (navigator.share) {
      var done = false;
      try {
        navigator.share({ title: D.title, text: text }).then(function () { done = true; }).catch(function () {});
      } catch (e) {}
      setTimeout(function () { if (!done) copyShare(text); }, 600);
    } else copyShare(text);
  }
  function copyShare(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('기록을 복사했어요!'); }, function () { legacyCopy(text); });
    } else legacyCopy(text);
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      toast('기록을 복사했어요!');
    } catch (e) { toast('공유 문구를 준비했어요'); }
  }

  /* ---------------------------- 렌더 준비 ---------------------------- */
  function lampValue(t) {
    var base = 0.86 + 0.14 * Math.sin(t * 11.3) * 0.5 + 0.07 * Math.sin(t * 3.1);
    var f = Math.floor(t * 13);
    if (hashSeed(f) < 0.05) base *= 0.35;
    if (S.hollowState && (S.hollowState.phase === 'face' || S.hollowState.phase === 'threat')) base = (Math.floor(t * 16) % 2 === 0) ? 0.18 : 0.95;
    return Math.max(0.05, Math.min(1, base));
  }
  function buildView(t) {
    var cands = S.candidates.map(function (c) {
      return {
        id: c.id, kind: c.kind, state: c.state, p: c.p, lane: c.lane || 0,
        frontArt: c.state === 'threat' && c.kind === 'cardErr' ? c.reveal : c.frontArt,
        mirrorArt: c.mirrorArt, isMonster: c.isMonster, alpha: c.alpha, fade: c.fade, walk: c.walk,
        sub: c.sub || null, transformed: !!c.transformed, jolt: c.jolt || 0,
        morph: (c.kind === 'midwalk') ? (c.transformed ? c.morph : 0) : 1,
        monsterArt: c.monsterArt || null, disguiseArt: c.disguise || null,
        base: (c.kind === 'cardErr' && c.state === 'threat') ? c.disguise : (c.kind === 'midwalk' && c.transformed ? c.disguise : null),
        lean: (c.kind === 'midwalk' && c.transformed && c.sub === 'longRush') ? 0.16 : 0
      };
    });
    return {
      driving: S.phase === 'transit',
      doorAmt: S.doorAmt,
      wiper: S.wiper,
      candidates: cands,
      boarded: S.boarded,
      cabin: (S.cabinEvent && S.cabinEvent.active)
        ? { active: true, targetId: S.cabinEvent.targetId, kind: S.cabinEvent.kind, remain: S.cabinEvent.remain, max: S.cabinEvent.max }
        : {},
      threat: S.threat,
      terminal: S.terminal,
      hollow: { faceAlpha: S.hollowFace, kind: 'windowFace' },
      lamp: lampValue(t),
      roadScroll: S.roadScroll,
      shake: S.shake,
      jumpscare: S.jumpscare ? { kind: S.jumpscare.kind, p: Math.min(1, S.jumpscare.t / S.jumpscare.dur) } : null,
      doorClosing: (S.doorClosing && !S.doorClosing.done)
        ? { active: true, k: Math.min(1, S.doorClosing.t / S.doorClosing.dur), dur: S.doorClosing.dur, art: S.doorClosing.art, bonus: !!S.doorClosing.lastMoment }
        : null,
      glassSlam: S.glassSlam ? { t: S.glassSlam.t, dur: S.glassSlam.dur, art: S.glassSlam.art, bonus: !!S.glassSlam.bonus } : null,
      fx: {
        flash: S.fx.flash, flashCol: S.fx.flashCol, dark: S.fx.dark, red: S.fx.red,
        glitch: S.fx.glitch, heart: S.fx.heart, crack: S.fx.crack
      },
      stopName: S.stopName
    };
  }

  /* ---------------------------- 캔버스 ---------------------------- */
  var sceneCtx = null, titleCtx = null, canvasW = 390, canvasH = 844, titleW = 390, titleH = 844;
  function resizeCanvas() {
    var cv = el.scene; if (!cv) return;
    var rect = cv.getBoundingClientRect();
    if (rect.width < 10) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(rect.width * dpr);
    cv.height = Math.round(rect.height * dpr);
    sceneCtx = cv.getContext('2d');
    canvasW = 390; canvasH = 390 * (rect.height / rect.width);
    var sc = cv.width / canvasW;
    sceneCtx.setTransform(sc, 0, 0, sc, 0, 0);
  }
  function resizeTitle() {
    var cv = el.titleCanvas; if (!cv) return;
    var rect = cv.getBoundingClientRect();
    if (rect.width < 10) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(rect.width * dpr);
    cv.height = Math.round(rect.height * dpr);
    titleCtx = cv.getContext('2d');
    titleW = 390; titleH = 390 * (rect.height / rect.width);
    var sc = cv.width / titleW;
    titleCtx.setTransform(sc, 0, 0, sc, 0, 0);
  }

  /* ---------------------------- v4: 앞유리 와이퍼 (애니메이션 + 찍찍 사운드 1:1) ---------------------------- */
  function wiperCycle() {
    return (S.phase === 'transit') ? { P: 2.15, outDur: 0.50, backAt: 0.90, backDur: 0.50 }
      : { P: 2.60, outDur: 0.54, backAt: 1.08, backDur: 0.54 };
  }
  function easeW(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function updateWiper(dt) {
    if (S.phase !== 'stop' && S.phase !== 'transit') { S.wiper = { a: 0, moving: false, dir: 0 }; return; }
    if (S.wiperPhase !== S.phase) { S.wiperPhase = S.phase; S.wiperT = 0; }
    var w = wiperCycle();
    var off = 0.75;
    var prevC = (S.wiperT + off) % w.P;
    S.wiperT += dt;
    var curC = (S.wiperT + off) % w.P;
    var a = 0, moving = false, dir = 0;
    if (curC < w.outDur) { a = easeW(curC / w.outDur); moving = true; dir = 1; }
    else if (curC < w.backAt) { a = 1; }
    else if (curC < w.backAt + w.backDur) { a = 1 - easeW((curC - w.backAt) / w.backDur); moving = true; dir = -1; }
    else { a = 0; }
    /* 스윕 시작 순간에 사운드 호출 — 화면 와이퍼 움직임과 1:1 싱크 */
    if (curC < prevC) SFX.wiper('out', w.outDur);
    if (prevC < w.backAt && curC >= w.backAt) SFX.wiper('back', w.backDur);
    S.wiper = { a: +a.toFixed(3), moving: moving, dir: dir };
  }

  /* ---------------------------- 메인 루프 ---------------------------- */
  var lastNow = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var t = now / 1000;
    var dt = Math.min(0.05, (now - lastNow) / 1000);
    if (!lastNow) dt = 0.016;
    lastNow = now;

    if (S.screen === 'title') {
      if (titleCtx && el.titleCanvas.offsetParent !== null) ART.renderTitle(titleCtx, titleW, titleH, t);
      return;
    }
    if (!S.frozen) {
      S.clock += dt;
      updateFx(dt);
      if (S.phase === 'stop' || S.phase === 'transit') {
        S.elapsed += dt;
        if (S.jumpscare) updateJumpscare(dt);
        else if (S.phase === 'stop') updateStop(dt);
        else if (S.phase === 'transit') updateTransit(dt);
        updateWiper(dt);
        if (S.doorClosing && !S.doorClosing.done) {
          /* v3: 묵직하게 닫히는 문 — 천천히 좁혀지다 끝에서 쾅 */
          var ck = Math.min(1, S.doorClosing.t / S.doorClosing.dur);
          S.doorAmt = S.doorClosing.startAmt * (1 - Math.pow(ck, 1.75));
        } else if (S.doorOpen) {
          S.doorAmt += (1 - S.doorAmt) * Math.min(1, dt * 11);
        } else {
          S.doorAmt += (0 - S.doorAmt) * Math.min(1, dt * 16);
        }
        if (S.doorAmt < 0.005) S.doorAmt = 0;
        if (S.doorAmt > 0.995) S.doorAmt = 1;
      } else {
        S.doorAmt += (0 - S.doorAmt) * Math.min(1, dt * 8);
      }
    }
    syncFxLayer();
    if (sceneCtx) ART.render(sceneCtx, canvasW, canvasH, buildView(t), t);
  }

  /* ---------------------------- 검증 훅 ---------------------------- */
  window.__B404 = {
    state: function () {
      return {
        phase: S.phase, screen: S.screen, seed: S.seed,
        stopIdx: S.stopIdx, stopName: S.stopName, stopSub: S.stopSub, stopTime: +S.stopTime.toFixed(2),
        doorOpen: S.doorOpen, doorAmt: +S.doorAmt.toFixed(2), doorState: S.doorState,
        wiper: { a: S.wiper.a, moving: S.wiper.moving, dir: S.wiper.dir },
        doorWarn: S.doorWarn ? { at: S.doorWarn.at, count: S.doorWarn.count } : null,
        openDoorPunish: S.openDoorPunish ? { at: S.openDoorPunish.at, kind: S.openDoorPunish.kind, art: S.openDoorPunish.art } : null,
        hint: el.hint ? el.hint.textContent : '',
        goShake: !!(el.btnGo && el.btnGo.classList.contains('shake')),
        doorClosing: S.doorClosing ? {
          active: !S.doorClosing.done, t: +S.doorClosing.t.toFixed(3), dur: +S.doorClosing.dur.toFixed(2),
          k: +(Math.min(1, S.doorClosing.t / S.doorClosing.dur)).toFixed(2), art: S.doorClosing.art || null,
          bonus: !!S.doorClosing.lastMoment, reason: S.doorClosing.reason, threatType: S.doorClosing.threatType || null,
          startAmt: +S.doorClosing.startAmt.toFixed(2)
        } : null,
        glassSlam: S.glassSlam ? { t: +S.glassSlam.t.toFixed(2), dur: +S.glassSlam.dur.toFixed(2), art: S.glassSlam.art || null, bonus: !!S.glassSlam.bonus } : null,
        fx: { flash: +S.fx.flash.toFixed(2), dark: +S.fx.dark.toFixed(2), red: +S.fx.red.toFixed(2), glitch: +S.fx.glitch.toFixed(2), heart: +S.fx.heart.toFixed(2), crack: +S.fx.crack.toFixed(2) },
        bonus: S.bonus, lastFb: S.lastFb,
        mental: S.mental, rescued: S.rescued, blocked: S.blocked, cabinSaved: S.cabinSaved, missed: S.missed, score: S.score,
        elapsed: +S.elapsed.toFixed(1),
        candidates: S.candidates.map(function (c) {
          return { id: c.id, kind: c.kind, sub: c.sub || null, state: c.state, p: +c.p.toFixed(3), frontArt: c.frontArt, mirrorArt: c.mirrorArt, reveal: c.reveal, msg: c.msg, isMonster: c.isMonster, lane: c.lane, transformed: !!c.transformed, speedMul: c.speedMul, morph: +(c.morph == null ? 1 : c.morph).toFixed(2), monsterArt: c.monsterArt || null };
        }),
        pending: S.pending.map(function (p) { return { kind: p.kind, delay: p.delay || 0 }; }),
        threat: S.threat ? { type: S.threat.type, remain: +S.threat.remain.toFixed(2), max: S.threat.max, msg: S.threat.cand ? S.threat.cand.msg : '', sub: (S.threat.mw && S.threat.mw.id) || null } : null,
        terminal: { state: S.terminal.state, line1: S.terminal.line1, line2: S.terminal.line2, glitch: +S.terminal.glitch.toFixed(2) },
        cabin: S.cabinEvent ? { armed: S.cabinEvent.armed, active: S.cabinEvent.active, done: S.cabinEvent.done, remain: +S.cabinEvent.remain.toFixed(2), max: S.cabinEvent.max, targetId: S.cabinEvent.targetId, kind: S.cabinEvent.kind } : null,
        hollow: S.hollowState ? { phase: S.hollowState.phase, face: +S.hollowFace.toFixed(2) } : null,
        boarded: S.boarded.map(function (b) { return { id: b.id, art: b.art, trans: b.trans || null }; }),
        jumpscare: S.jumpscare ? { kind: S.jumpscare.kind, t: +S.jumpscare.t.toFixed(2), dur: S.jumpscare.dur } : null,
        result: S.result,
        stopsTotal: D.STOPS.length,
        scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth
      };
    },
    clearSave: function () { try { localStorage.removeItem('bus404.best.v1'); } catch (e) {} refreshBestLine(); },
    freeze: function (v) { S.frozen = !!v; },
    audio: function () { return SFX.status ? SFX.status() : null; },
    /* QA용: 와이퍼 사이클 위치를 강제로 맞춘다 (0=cycle 시작, 0.25=스윕 중반) */
    wiperSet: function (frac) {
      var w = wiperCycle(); var off = 0.75;
      var cyc = Math.max(0, Math.min(0.999, frac || 0)) * w.P;
      S.wiperT = (cyc - off + w.P * 4) % w.P;
      S.wiperPhase = S.phase;
      var a = (cyc < w.outDur) ? easeW(cyc / w.outDur) : (cyc < w.backAt ? 1 : (cyc < w.backAt + w.backDur ? 1 - easeW((cyc - w.backAt) / w.backDur) : 0));
      S.wiper = { a: +a.toFixed(3), moving: cyc < w.outDur || (cyc >= w.backAt && cyc < w.backAt + w.backDur), dir: cyc < w.outDur ? 1 : (cyc >= w.backAt ? -1 : 0) };
      return S.wiper;
    },
    /* QA용: 후보의 진행도(p)·걸음 위상(walk)을 고정해 특정 순간 화면을 캡처한다 (게임 규칙에는 관여하지 않음) */
    qaCand: function (idx, p, opts) {
      var c = S.candidates[idx]; if (!c) return null;
      opts = opts || {};
      if (p != null) c.p = Math.max(0, Math.min(1, p));
      if (opts.state) c.state = opts.state;
      if (opts.walk != null) c.walk = opts.walk;
      return { id: c.id, p: +c.p.toFixed(3), state: c.state, walk: +c.walk.toFixed(2) };
    },
    version: D.version
  };

  /* ---------------------------- 초기화 ---------------------------- */
  function init() {
    ['screenTitle', 'screenGame', 'titleCanvas', 'scene', 'btnStart', 'bestLine', 'btnMuteTitle', 'btnMute',
     'hudStop', 'hudSub', 'hudRescued', 'hudMissed', 'mental', 'hint', 'feedback', 'jumpscare', 'jsText',
     'btnOpen', 'btnClose', 'btnGo', 'btnBell', 'overGame', 'overKicker', 'overTitle', 'overSub', 'overStats',
     'btnRestartOver', 'btnTitleOver', 'overEnd', 'endKicker', 'endTitle', 'endSub', 'endStars', 'endStats', 'endRank', 'endBest',
     'btnShare', 'btnRestartEnd', 'btnTitleEnd', 'toast', 'verNum', 'titleTop', 'fxLayer'].forEach(function (id) { el[id] = $(id); });
    if (el.verNum) el.verNum.textContent = D.version;
    updateMuteBtn(); refreshBestLine();

    el.btnStart.addEventListener('click', function () {
      var q = new URLSearchParams(location.search);
      var seed = q.get('seed');
      startRun(seed != null ? Number(seed) : null);
    });
    el.btnOpen.addEventListener('click', openDoor);
    el.btnClose.addEventListener('click', closeDoor);
    el.btnGo.addEventListener('click', depart);
    el.btnBell.addEventListener('click', bell);
    el.btnMute.addEventListener('click', function () { SFX.toggleMute(); updateMuteBtn(); });
    el.btnMuteTitle.addEventListener('click', function () { SFX.toggleMute(); updateMuteBtn(); });
    el.btnRestartOver.addEventListener('click', function () { startRun(S.seed); });
    el.btnTitleOver.addEventListener('click', toTitle);
    el.btnRestartEnd.addEventListener('click', function () { startRun(S.seed); });
    el.btnTitleEnd.addEventListener('click', toTitle);
    el.btnShare.addEventListener('click', shareResult);
    window.addEventListener('resize', function () { if (S.screen === 'title') resizeTitle(); else resizeCanvas(); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) SFX.setEngine(0.02, 0); else if (S.screen === 'game') SFX.setEngine(S.phase === 'transit' ? 0.085 : 0.05, 0.3);
    });

    ART.loadManifest();
    resizeTitle();
    requestAnimationFrame(frame);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
