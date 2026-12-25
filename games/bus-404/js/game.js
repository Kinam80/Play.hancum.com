/* =====================================================================
   404번 막차: 안개 낀 국도 심야버스 — 게임 상태 기계 (v2 자동문·시인성 개편)
   phase: title → transit → stop → transit → … → ending / gameover
   - 정류장에 도착하면 문이 자동으로 열린다(치익—). 걸어오는 손님을 보고 판단:
       정상 승객 → 그대로 두면 걸어와 '삑! 승차입니다' → 구출 → 액셀 출발
       수상하면 즉시 '문 닫기' → 쾅! 차단 (잘못 닫았으면 '문 열기'로 다시 연다)
   - 거울 반전형(사이드미러): 앞모습은 평범, 사이드미러 반사가 괴물 → 문 닫으면 차단, 열어 두면 실패(정신력 -1)
   - 도중 돌변형: 평범하게 걸어오다 중경에서 얼굴 갈라짐·목 꺾임·팔 늘어남·거꾸로로 변함
       → 2.0초 안에 문 닫기 (팔 늘어남은 그대로 달려온다)
   - 단말기 이상형: 카드 대는 순간 빨간불 '삐—이—' → 2.0초 안에 문 닫기
   - 추격자: 정상 승객 탑승 직후 사이드미러에 따라붙음 → 문 닫고 출발
   - 빈 정류장 페이크: 가로등이 꺼졌다 켜지면 유리창 코앞에 얼굴 → 2.2초 안에 문 닫기
   - 차내 변장 반전(이동 중): 룸미러 속 기존 승객이 바뀜 → 4.0초 안에 하차벨
   - 무작정 '출발'만 누르면 놓친 승객 민원 3건 → 배차 실패(게임오버)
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
    mental: 3, rescued: 0, blocked: 0, cabinSaved: 0, missed: 0, score: 0,
    threat: null,
    stopHintSpawn: false,
    hollowState: null,
    hollowFace: 0,
    cabinEvent: null,
    transitT: 0, transitDur: 2.4, nextStopIdx: 0, lastDepartedIdx: -1,
    roadScroll: 0,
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
    el.btnOpen.disabled = !(isStop && !S.doorOpen && !S.jumpscare);
    el.btnClose.disabled = !(isStop && S.doorOpen && !S.jumpscare);
    el.btnGo.disabled = !(isStop && !S.jumpscare);
    el.btnBell.disabled = !(cabinActive && !S.jumpscare);
    /* 문은 도착 즉시 자동으로 열린다 → 기본 활성은 '문 닫기'.
       걸어오는 손님이 다 사라지면(탑승 완료·차단 완료) '액셀 출발'이 빛난다 */
    var coming = (S.pending || []).some(function (p) { return p.kind !== 'chaser'; }) ||
      (S.candidates || []).some(function (c) { return c.state === 'approach' || c.state === 'waiting' || c.state === 'boarding'; });
    el.btnOpen.classList.toggle('ready', !el.btnOpen.disabled);
    el.btnClose.classList.toggle('ready', !el.btnClose.disabled && !hasThreat);
    el.btnClose.classList.toggle('hot', isStop && S.doorOpen && hasThreat);
    el.btnGo.classList.toggle('ready', !el.btnGo.disabled && !coming && !hasThreat);
    el.btnGo.classList.toggle('hot', isStop && S.doorOpen && hasThreat);
    el.btnBell.classList.toggle('ringing', cabinActive);
    el.hint.classList.toggle('danger', hasThreat || (S.hollowState && S.hollowState.phase === 'threat') || cabinActive);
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
    S.doorOpen = false; S.doorAmt = 0;
    S.mental = R.mentalMax; S.rescued = 0; S.blocked = 0; S.cabinSaved = 0; S.missed = 0; S.score = 0;
    S.threat = null; S.hollowState = null; S.hollowFace = 0; S.cabinEvent = null;
    S.transitT = 0; S.transitDur = 2.2; S.nextStopIdx = 0; S.lastDepartedIdx = -1;
    S.roadScroll = 0; S.jumpscare = null; S.shake = 0; S.hbT = 0; S.result = null; S.cid = 0;
    S.terminal = { state: 'idle', line1: '카드를 대 주세요', line2: '', glitch: 0, flash: 0, holdUntil: 0 };
    showScreen('game');
    updateHUD(); updateButtons();
    setHint('출발 — 안개 낀 국도, 첫 정류장 구봉교로 향합니다');
    SFX.ensure(); SFX.startAmbient(); SFX.start(); SFX.setEngine(0.08, 0.5); SFX.depart();
  }

  function showScreen(which) {
    el.screenTitle.hidden = which !== 'title';
    el.screenGame.hidden = which !== 'game';
    el.overGame.hidden = true; el.overEnd.hidden = true;
    if (which === 'game') { resizeCanvas(); }
  }
  function toTitle() {
    S.phase = 'title'; S.screen = 'title';
    SFX.setEngine(0.02, 0);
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
    S.threat = null; S.hollowState = null; S.hollowFace = 0; S.cabinEvent = null;
    S.stopPlan = buildStopPlan(idx);
    S.candidates = []; S.pending = S.stopPlan.items.slice();
    S.stopHintSpawn = false;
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
      transformed: false, mw: null, monsterArt: null, transformP: R.midTransformP, speedMul: 1, jolt: 0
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
    else if (c.kind === 'chaser') { c.mirrorArt = c.art; c.frontArt = c.art; c.isMonster = true; c._monsterMirror = true; c.p = R.chaserStartP; c.state = 'approach'; c.lane = 0; }
    /* 같은 정류장에서 연달아 오는 승객은 사이드미러·앞유리에서 서로 다른 자리로 — 절대 겹치지 않게 */
    var lanePad = [0, -1, -2, -1.5];
    if (c.kind !== 'chaser') c.lane = lanePad[S.candidates.length % lanePad.length];
    S.candidates.push(c);
    return c;
  }

  function findCand(id) { for (var i = 0; i < S.candidates.length; i++) if (S.candidates[i].id === id) return S.candidates[i]; return null; }

  /* ---------------------------- 정류장 업데이트 ---------------------------- */
  function updateStop(dt) {
    S.stopTime += dt;

    /* 빈 정류장 페이크 */
    if (S.stopPlan && S.stopPlan.hollow && S.hollowState) {
      var hs = S.hollowState;
      hs.t += dt;
      if (hs.phase === 'idle' && S.stopTime >= R.hollowDelay) {
        hs.phase = 'face'; hs.t = 0; S.hollowFace = 1;
        SFX.heart(); SFX.glitch(); S.shake = 0.5;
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
        if (!S.stopHintSpawn && !(S.stopPlan && S.stopPlan.hollow) && nc.kind !== 'midwalk') {
          S.stopHintSpawn = true;
          setHint('걸어오는 손님 — 수상하면 즉시 문 닫기!');
        }
      }
    }

    /* 다가오는 승객 이동 */
    for (var j = 0; j < S.candidates.length; j++) {
      var c = S.candidates[j];
      if (c.jolt > 0) c.jolt = Math.max(0, c.jolt - dt);
      if (c.state === 'approach') {
        var mul = c.speedMul == null ? 1 : c.speedMul;
        c.p += dt / c.dur * mul;
        var ws = c.kind === 'chaser' ? 11 : (c.kind === 'midwalk' && c.transformed) ? (c.sub === 'longRush' ? 15 : 8.6) : c.kind === 'cardErr' ? 6.2 : 6.6;
        c.walk += dt * ws * (mul <= 0 ? 0.25 : 1);
        if (c.kind === 'midwalk' && !c.transformed && c.p >= c.transformP) {
          c.p = c.transformP;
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
        /* 대기 중 미세한 움직임 */
        c.walk += dt * 0.4;
      }
    }

    /* 위협 카운트다운 */
    if (S.threat && S.threat.active) {
      S.threat.remain -= dt;
      S.hbT += dt;
      if (S.hbT >= 0.48) { S.hbT = 0; SFX.heart(); }
      if (S.threat.remain <= 0) resolveThreatFail();
    } else if (S.hollowState && S.hollowState.phase === 'threat') {
      /* hollow 위협은 S.threat 로 통합 관리됨 */
    }

    updateTerminal(dt);
    if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 2.4);
  }

  function arriveAtDoor(c) {
    c.p = 1;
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
        SFX.glitch(); SFX.step(0.6, 'chaser', 0.35);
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
    SFX.beepErr(); SFX.glitch(); S.shake = 0.8;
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
    c.frontArt = mw.art; c.mirrorArt = mw.art; c.isMonster = true;
    c.jolt = 0.45;
    S.shake = Math.max(S.shake, 0.85);
    if (mw.sound && SFX[mw.sound]) SFX[mw.sound](); else SFX.glitch();
    SFX.heart();
    feedback(mw.text, 'block', mw.sub, 1150);
    if (S.doorOpen && !S.threat && !S.jumpscare) {
      c.state = 'threat';
      S.threat = { active: true, type: 'midwalk', cand: c, remain: R.midThreatSec, max: R.midThreatSec, mw: mw };
      /* '팔 늘어남'은 그대로 달려오고, 나머지는 멈춰 서서 노려보다 문이 닫히면 막힌다 */
      c.speedMul = mw.freeze ? 0 : (mw.speedMul || 1);
      setHint('⚠ ' + mw.name + '! ' + (mw.freeze ? '즉시 문 닫기!' : '달려온다 — 문 닫아!'));
    } else if (!S.doorOpen) {
      c.speedMul = mw.speedMul || 1;
      setHint('⚠ ' + mw.name + '! 문은 닫혀 있다 — 문 앞에서 막아선다');
    } else {
      c.speedMul = mw.speedMul || 1;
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
    SFX.beepErr(); SFX.glitch(); S.shake = 0.8;
    feedback('유리창에 얼굴이 붙었다!', 'block', '문 닫아!', 1000);
    setHint('⚠ 유리창 얼굴 — 문 닫아!');
    updateButtons();
  }

  function hitMental(kind, jsKind, text) {
    S.mental = Math.max(0, S.mental - 1);
    mentalHitAnim(); updateHUD(); updateButtons();
    SFX.jumpscare();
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

  function blockCandidate(c, main, sub, credit) {
    c.state = 'blocked'; c.fade = 0;
    if (credit) {
      S.blocked++; S.score += 120;
      setTerminal('block', '차단 완료', '출발하세요', 1.9);
      SFX.success();
      feedback(main, 'ok', sub, 1050);
      if (!S.threat) setHint('차단 완료 — 바로 출발하세요');
    }
    updateHUD(); updateButtons();
  }

  /* ---------------------------- 문 열기 / 닫기 / 출발 ---------------------------- */
  function openDoor() {
    if (S.phase !== 'stop' || S.doorOpen || S.jumpscare) return;
    SFX.click(); SFX.doorOpen();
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
    /* 빈 정류장 얼굴이 유리창에 붙어 있는데 문을 열면… */
    if (S.hollowState && S.hollowState.phase === 'face') startHollowThreat();
    updateButtons();
  }

  function closeDoor() {
    if (S.phase !== 'stop' || !S.doorOpen || S.jumpscare) return;
    SFX.click(); SFX.doorClose();
    S.doorOpen = false;
    var got = false;
    /* 위협 카운트다운 중이면 문 닫는 순간 차단 성공 */
    if (S.threat && S.threat.active) { resolveThreatBlock(); got = true; }
    /* 문이 닫히는 순간 문 밖에 있던 괴물·추격자·변이 승객은 차 밖에 막힌다 */
    var outside = S.candidates.slice();
    for (var i = 0; i < outside.length; i++) {
      var c = outside[i];
      if (c.state !== 'approach') continue;
      if (c.kind === 'chaser') { blockCandidate(c, '추격자 차단!', '문을 닫아 검은 형체를 차 밖에 두었다', true); got = true; }
      else if (c.kind === 'mirror') { blockCandidate(c, '거울 반사 차단!', '문을 닫아 괴물을 차 밖에 두었다', true); got = true; }
      else if (c.kind === 'midwalk' && c.transformed) { blockCandidate(c, '쾅! 차단 성공!', '문을 닫아 변이 승객을 막았다', true); got = true; }
    }
    /* 탑승 중이던 정상 승객은 마무리 */
    S.candidates.forEach(function (c) { if (c.state === 'boarding') finishBoard(c); });
    if (got) { S.shake = Math.max(S.shake, 1); SFX.doorSlam(); }
    else setHint('문 닫힘 — 승객을 살핀 뒤 출발할 수 있다');
    updateButtons();
  }

  function resolveThreatBlock() {
    var th = S.threat; if (!th) return;
    S.threat = null;
    if (th.type === 'card' && th.cand) {
      blockCandidate(th.cand, '쾅! 차단 성공', '문을 닫아 승객을 막았다 — 출발하세요', true);
    } else if (th.type === 'midwalk' && th.cand) {
      blockCandidate(th.cand, '쾅! 차단 성공', '문을 닫아 변이 승객을 막았다 — 출발하세요', true);
    } else if (th.type === 'hollow') {
      S.blocked++; S.score += 120;
      setTerminal('block', '차단 완료', '', 1.7);
      SFX.success();
      if (S.hollowState) { S.hollowState.phase = 'safe'; S.hollowState.t = 0; }
      feedback('간신히 닫았다', 'ok', '유리창 얼굴이 사라졌다', 1000);
      setHint('문 닫힘 — 서둘러 출발하자');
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

  function depart() {
    if (S.phase !== 'stop' || S.jumpscare) return;
    SFX.click();
    /* 문이 열려 있으면 먼저 닫는다 (위협 중이면 차단 성공으로 처리) */
    if (S.doorOpen) {
      SFX.doorClose();
      S.doorOpen = false;
      if (S.threat && S.threat.active) { resolveThreatBlock(); SFX.doorSlam(); S.shake = 1; }
    }
    /* 탑승 중인 정상 승객은 마무리 */
    S.candidates.forEach(function (c) { if (c.state === 'boarding') finishBoard(c); });

    /* 문 밖에 남은 괴물·추격자·변이 승객은 차단 인정 (문을 닫고 떠났으므로) */
    var credited = false;
    S.candidates.forEach(function (c) {
      if ((c.kind === 'chaser' || c.kind === 'mirror' || (c.kind === 'midwalk' && c.transformed)) && c.state === 'approach') {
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
        SFX.glitch(); SFX.heart(); S.shake = 0.6;
        feedback('룸미러 속 승객이 바뀌었다!', 'block', '하차벨을 눌러라!', 1200);
        setHint('⚠ 룸미러 이상! 하차벨!');
        updateButtons();
      } else ce.done = true;
    }
    if (ce && ce.active) {
      ce.remain -= dt;
      S.hbT += dt;
      if (S.hbT >= 0.46) { S.hbT = 0; SFX.heart(); }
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
    return { success: success, grade: grade, stars: stars, rescued: S.rescued, blocked: S.blocked, cabinSaved: S.cabinSaved, missed: S.missed, mental: S.mental, elapsed: Math.floor(S.elapsed), score: S.score };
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
      stat('운행 시간', fmtTime(S.elapsed), '점수 ' + S.score);
    el.endRank.innerHTML = success
      ? ('등급 <b>' + res.grade + '</b> · ' + (res.grade === 'S' ? '안개를 꿰뚫는 베테랑 기사' : res.grade === 'A' ? '노련한 심야 기사' : res.grade === 'B' ? '무사히 종점에 닿은 기사' : '아슬아슬하게 살아남은 기사'))
      : '다시 한 번 도전해 보자';
    el.endBest.textContent = res.isBest ? '🏆 새 최고 기록!' : (loadBest() ? '최고 기록: ' + loadBest().grade + '등급 · 구출 ' + loadBest().rescued + '명' : '');
    el.overEnd.hidden = false;
    if (success) SFX.success(); else SFX.fail();
  }
  function stat(k, v, s) {
    return '<div class="stat"><span class="st-k">' + k + '</span><b class="st-v">' + v + '</b>' + (s ? '<small>' + s + '</small>' : '') + '</div>';
  }

  function gameOver(reason) {
    S.phase = 'gameover';
    S.result = { reason: reason, rescued: S.rescued, blocked: S.blocked, cabinSaved: S.cabinSaved, missed: S.missed, mental: S.mental, elapsed: Math.floor(S.elapsed), score: S.score };
    updateButtons();
    var kicker = 'GAME OVER', title = '운행 중단', sub = '';
    if (reason === 'dispatch') {
      title = '배차 실패 — 운행 중단';
      sub = '정상 승객을 두고 출발한 민원이 3건 쌓였다. 배차실 무전이 끊이지 않는다.';
    } else if (reason === 'mind') {
      title = '정신력 소진 — 운행 불가';
      sub = '핸들을 잡을 수 없다. 안개가 앞유리를 삼키고, 차는 국도 한가운데 멈춘다.';
    }
    el.overKicker.textContent = kicker;
    el.overTitle.textContent = title;
    el.overSub.textContent = sub;
    el.overStats.innerHTML =
      stat('구출 승객', S.rescued + '명', '목표 ' + R.minRescued + '명') +
      stat('차단', S.blocked + '건', '') +
      stat('놓친 승객', S.missed + '건', '민원 3건 초과') +
      stat('정신력', S.mental + ' / ' + R.mentalMax, '');
    el.overGame.hidden = false;
    SFX.fail(); SFX.setEngine(0.02, 0);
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
        base: (c.kind === 'cardErr' && c.state === 'threat') ? c.disguise : (c.kind === 'midwalk' && c.transformed ? c.disguise : null),
        lean: (c.kind === 'midwalk' && c.transformed && c.sub === 'longRush') ? 0.16 : 0
      };
    });
    return {
      driving: S.phase === 'transit',
      doorAmt: S.doorAmt,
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
      if (S.phase === 'stop' || S.phase === 'transit') {
        S.elapsed += dt;
        if (S.jumpscare) updateJumpscare(dt);
        else if (S.phase === 'stop') updateStop(dt);
        else if (S.phase === 'transit') updateTransit(dt);
        S.doorAmt += ((S.doorOpen ? 1 : 0) - S.doorAmt) * Math.min(1, dt * 13);
        if (S.doorAmt < 0.01) S.doorAmt = 0;
        if (S.doorAmt > 0.99) S.doorAmt = 1;
      } else {
        S.doorAmt += (0 - S.doorAmt) * Math.min(1, dt * 8);
      }
    }
    if (sceneCtx) ART.render(sceneCtx, canvasW, canvasH, buildView(t), t);
  }

  /* ---------------------------- 검증 훅 ---------------------------- */
  window.__B404 = {
    state: function () {
      return {
        phase: S.phase, screen: S.screen, seed: S.seed,
        stopIdx: S.stopIdx, stopName: S.stopName, stopSub: S.stopSub, stopTime: +S.stopTime.toFixed(2),
        doorOpen: S.doorOpen, doorAmt: +S.doorAmt.toFixed(2),
        mental: S.mental, rescued: S.rescued, blocked: S.blocked, cabinSaved: S.cabinSaved, missed: S.missed, score: S.score,
        elapsed: +S.elapsed.toFixed(1),
        candidates: S.candidates.map(function (c) {
          return { id: c.id, kind: c.kind, sub: c.sub || null, state: c.state, p: +c.p.toFixed(3), frontArt: c.frontArt, mirrorArt: c.mirrorArt, reveal: c.reveal, msg: c.msg, isMonster: c.isMonster, lane: c.lane, transformed: !!c.transformed, speedMul: c.speedMul };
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
    version: D.version
  };

  /* ---------------------------- 초기화 ---------------------------- */
  function init() {
    ['screenTitle', 'screenGame', 'titleCanvas', 'scene', 'btnStart', 'bestLine', 'btnMuteTitle', 'btnMute',
     'hudStop', 'hudSub', 'hudRescued', 'hudMissed', 'mental', 'hint', 'feedback', 'jumpscare', 'jsText',
     'btnOpen', 'btnClose', 'btnGo', 'btnBell', 'overGame', 'overKicker', 'overTitle', 'overSub', 'overStats',
     'btnRestartOver', 'btnTitleOver', 'overEnd', 'endKicker', 'endTitle', 'endSub', 'endStars', 'endStats', 'endRank', 'endBest',
     'btnShare', 'btnRestartEnd', 'btnTitleEnd', 'toast', 'verNum', 'titleTop'].forEach(function (id) { el[id] = $(id); });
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
