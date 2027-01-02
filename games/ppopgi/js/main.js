/* =====================================================================
   문방구 뽑기방 — 부트 · 상태 머신 · Canvas 렌더 · DOM UI · 입력
   390×844 논리 좌표 · 의존성 0
   ===================================================================== */
(function (root) {
  'use strict';

  var E = root.PpopgiEngine, A = root.PpopgiAudio, S = root.PpopgiShare, St = root.PpopgiStorage;
  var C = E.CONST;
  var W = 390, H = 844;
  var FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK KR", "Malgun Gothic", sans-serif';
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var COL = {
    ink: '#2A2118', cream: '#FFF8E6', teal: '#2F8F83', tealDeep: '#1F655C', red: '#D2452F', redDeep: '#8C2A1B',
    ochre: '#E2A93B', ochreDeep: '#8A5E10', sky: '#CFE8E4', muted: '#6B5C49'
  };

  function $(id) { return document.getElementById(id); }
  function show(el) { if (el) el.hidden = false; }
  function hide(el) { if (el) el.hidden = true; }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  var app = $('app'), screenHome = $('screenHome'), screenPlay = $('screenPlay'), screenResult = $('screenResult');
  var canvas = $('gameCanvas');
  var btnMuteHome = $('btnMuteHome'), btnMutePlay = $('btnMutePlay'), btnMuteResult = $('btnMuteResult');
  var btnMutes = [btnMuteHome, btnMutePlay, btnMuteResult];
  var streakBadge = $('streakBadge');
  var incomingBanner = $('incomingBanner'), incomingText = $('incomingText'), btnIncomingGo = $('btnIncomingGo');
  var modeBasic = $('modeBasic'), modeDaily = $('modeDaily'), dailyDate = $('dailyDate'), bestBasic = $('bestBasic'), bestDaily = $('bestDaily');
  var btnHomeChallenge = $('btnHomeChallenge'), homeRankList = $('homeRankList'), nickInput = $('nickInput');
  var adHomeBottom = $('ad-home-bottom'), adResultBottom = $('ad-result-bottom'), adResultWrap = $('adResultWrap');
  var hud = $('hud'), hudScore = $('hudScore'), hudCoins = $('hudCoins'), hudPips = $('hudPips'), hudLeft = $('hudLeft');
  var hudGrip = $('hudGrip'), hudGripBar = $('hudGripBar'), hudGripText = $('hudGripText'), hudPity = $('hudPity'), hudStatus = $('hudStatus'), hudTarget = $('hudTarget');
  var btnGrab = $('btnGrab'), btnLeft = $('btnLeft'), btnRight = $('btnRight'), playHint = $('playHint');
  var countdownOverlay = $('countdownOverlay'), countdownText = $('countdownText'), suspendedOverlay = $('suspendedOverlay'), ariaLive = $('ariaLive');
  var resBadge = $('resBadge'), resMode = $('resMode'), resCompare = $('resCompare'), resGrade = $('resGrade'), resScore = $('resScore');
  var resSummary = $('resSummary'), resStats = $('resStats'), resMeme = $('resMeme');
  var btnShare = $('btnShare'), btnSaveCard = $('btnSaveCard'), btnRetry = $('btnRetry'), btnMakeChallenge = $('btnMakeChallenge');
  var shareCaption = $('shareCaption'), btnResultHome = $('btnResultHome'), resRankHead = $('resRankHead'), resRankList = $('resRankList'), resFootNote = $('resFootNote');
  var challengeModal = $('challengeModal'), challengeTitle = $('challengeTitle'), challengeDesc = $('challengeDesc'), challengeLink = $('challengeLink');
  var btnCopyChallenge = $('btnCopyChallenge'), btnCloseModal = $('btnCloseModal'), toastEl = $('toast');

  /* ---------- 런타임 상태 ---------- */
  var state = 'BOOT';
  var run = null, currentMode = 'basic', runContext = { mode: 'basic', seed: 0, target: null, incoming: null, from: '' };
  var lastResult = null, pendingIncoming = null;
  var clawX = C.CLAW_MIN_X, targetX = C.CLAW_MIN_X, cupY = C.CUP_REST_Y, xLock = C.CLAW_MIN_X;
  var strongClaw = false, closeT = 0, carryAcc = 0, resolveTimer = 0, resolveKind = '', dropT = 0;
  var warnedLow = false, tutorialHint = false, resolveSnap = null;
  var countdown = { quick: false, labels: [], times: [], idx: 0, t: 0 };
  var drag = { active: false, pointerId: null };
  var hold = null;   /* {dir, t, src, code} */
  var popups = [], particles = [];
  var toastTimer = 0, adTimer = 0;
  var nowSec = 0, lastTs = 0;
  var suspendedFrom = null;
  var reduceMotion = false;
  try { reduceMotion = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { reduceMotion = false; }

  /* ---------- Canvas ---------- */
  var ctx = null, bgCanvas = null, DPR = 1;

  function setupCanvas() {
    DPR = Math.min(root.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx = canvas.getContext('2d');
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    bgCanvas = document.createElement('canvas');
    bgCanvas.width = canvas.width; bgCanvas.height = canvas.height;
    var b = bgCanvas.getContext('2d');
    b.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawStaticBackground(b);
  }
  function rrC(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  /* 정적 배경: 벽 · 간판 · 유리 진열장 · 레일 · 출구 트레이 (1회 캐시) */
  function drawStaticBackground(c) {
    var i;
    var g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#F5E4BC'); g.addColorStop(0.55, '#EED7A8'); g.addColorStop(1, '#E6CB96');
    c.fillStyle = g; c.fillRect(0, 0, W, H);

    /* 컨트롤 데크 (y 700~844) */
    c.fillStyle = '#F7E8C6'; c.fillRect(0, 700, W, H - 700);
    for (i = 724; i < H; i += 26) {
      c.strokeStyle = 'rgba(42,33,24,.07)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(0, i); c.lineTo(W, i); c.stroke();
    }
    c.fillStyle = COL.ochre; c.fillRect(0, 700, W, 10);
    c.strokeStyle = COL.ink; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(0, 700); c.lineTo(W, 700); c.stroke();

    /* 좌우 기둥 · 윗틀 */
    c.fillStyle = COL.ochre; c.strokeStyle = COL.ink; c.lineWidth = 2.5;
    rrC(c, 9, 164, 11, 538, 4); c.fill(); c.stroke();
    rrC(c, 370, 164, 11, 538, 4); c.fill(); c.stroke();
    rrC(c, 9, 164, 372, 11, 4); c.fill(); c.stroke();

    /* 유리 x18–372 · y172–628 */
    var gg = c.createLinearGradient(0, 172, 0, 628);
    gg.addColorStop(0, '#EAF6F4'); gg.addColorStop(0.5, '#D3EBE7'); gg.addColorStop(1, '#C3E2DD');
    c.fillStyle = gg; c.fillRect(18, 172, 354, 456);
    c.save();
    c.beginPath(); c.rect(18, 172, 354, 456); c.clip();
    /* 유리 반사 하늘색 대각선 */
    c.fillStyle = 'rgba(255,255,255,.28)';
    c.beginPath(); c.moveTo(60, 172); c.lineTo(118, 172); c.lineTo(30, 628); c.lineTo(-28, 628); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(150, 172); c.lineTo(176, 172); c.lineTo(88, 628); c.lineTo(62, 628); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(330, 172); c.lineTo(352, 172); c.lineTo(264, 628); c.lineTo(242, 628); c.closePath(); c.fill();
    /* 먼지 */
    for (i = 0; i < 26; i++) {
      var dx = 26 + ((i * 97) % 338), dy = 196 + ((i * 53) % 410);
      c.fillStyle = 'rgba(42,33,24,.07)';
      c.beginPath(); c.arc(dx, dy, 1 + (i % 3) * 0.5, 0, Math.PI * 2); c.fill();
    }
    c.restore();
    c.strokeStyle = COL.ink; c.lineWidth = 3;
    c.strokeRect(18, 172, 354, 456);

    /* 진열장 바닥 · 선반 */
    c.fillStyle = '#C9A15E'; c.fillRect(19, 622, 352, 6);
    c.strokeStyle = COL.ink; c.lineWidth = 3;
    c.beginPath(); c.moveTo(18, 628); c.lineTo(372, 628); c.stroke();

    /* 출구 (x20–84 · 바닥 y628의 어두운 구멍) */
    c.fillStyle = '#3A2A20';
    rrC(c, 20, 592, 64, 36, 5); c.fill();
    c.strokeStyle = COL.ink; c.lineWidth = 2.5; c.stroke();
    c.strokeStyle = 'rgba(255,248,230,.25)'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(26, 596); c.lineTo(78, 596); c.stroke();

    /* 배출구 트레이 y640–700 */
    var tg = c.createLinearGradient(0, 640, 0, 700);
    tg.addColorStop(0, '#EFC15F'); tg.addColorStop(1, '#D99A2E');
    c.fillStyle = tg; rrC(c, 18, 640, 68, 60, 8); c.fill();
    c.strokeStyle = COL.ink; c.lineWidth = 2.5; c.stroke();
    c.fillStyle = '#7A4A12'; rrC(c, 27, 648, 50, 24, 5); c.fill();
    c.fillStyle = COL.ink; c.font = '900 12px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('출구', 52, 686);

    /* 레일 y176 · x24–366 */
    c.strokeStyle = COL.ink; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(24, C.RAIL_Y); c.lineTo(366, C.RAIL_Y); c.stroke();
    c.strokeStyle = 'rgba(255,248,230,.55)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(26, C.RAIL_Y - 2); c.lineTo(364, C.RAIL_Y - 2); c.stroke();

    /* 간판 x24–366 · y122–166 */
    var sg = c.createLinearGradient(0, 122, 0, 166);
    sg.addColorStop(0, '#3BA89A'); sg.addColorStop(1, '#2A7F74');
    c.fillStyle = sg; rrC(c, 24, 122, 342, 44, 10); c.fill();
    c.strokeStyle = COL.ink; c.lineWidth = 3; c.stroke();
    c.fillStyle = COL.cream; c.font = '900 20px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('문방구 뽑기방', 195, 152);
  }

  /* ---------- 상품 그림 (판정 원 반지름 r 위에) ---------- */
  function drawPrizeShape(c, id, x, y, r) {
    c.save();
    c.lineJoin = 'round'; c.lineCap = 'round';
    if (id === 'marbles') {
      c.beginPath(); c.arc(x, y, r * 0.96, 0, Math.PI * 2); c.fillStyle = '#EAD6A8'; c.fill();
      c.lineWidth = 2.5; c.strokeStyle = COL.ink; c.stroke();
      /* 주머니 끈 */
      c.beginPath(); c.moveTo(x - r * 0.3, y - r * 0.9); c.lineTo(x, y - r * 1.05); c.lineTo(x + r * 0.3, y - r * 0.9); c.stroke();
      var cols = [COL.teal, COL.red, COL.ochre];
      for (var i = 0; i < 3; i++) {
        var mx = x + (i - 1) * r * 0.5, my = y + (i === 1 ? -r * 0.08 : r * 0.2);
        c.beginPath(); c.arc(mx, my, r * 0.35, 0, Math.PI * 2); c.fillStyle = cols[i]; c.fill();
        c.lineWidth = 1.8; c.strokeStyle = COL.ink; c.stroke();
        c.beginPath(); c.arc(mx - r * 0.11, my - r * 0.11, r * 0.09, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill();
      }
    } else if (id === 'ttakji') {
      c.beginPath(); c.arc(x, y, r * 0.96, 0, Math.PI * 2); c.fillStyle = '#F2E3C0'; c.fill();
      c.lineWidth = 2.5; c.strokeStyle = COL.ink; c.stroke();
      c.save(); c.translate(x - r * 0.14, y + r * 0.1); c.rotate(-0.26);
      c.fillStyle = COL.red; rrC(c, -r * 0.52, -r * 0.52, r, r, r * 0.12); c.fill();
      c.lineWidth = 2; c.strokeStyle = COL.ink; c.stroke();
      c.beginPath(); c.moveTo(-r * 0.52, 0); c.lineTo(r * 0.48, 0); c.stroke(); c.restore();
      c.save(); c.translate(x + r * 0.16, y - r * 0.08); c.rotate(0.32);
      c.fillStyle = COL.ochre; rrC(c, -r * 0.48, -r * 0.48, r * 0.96, r * 0.96, r * 0.12); c.fill();
      c.lineWidth = 2; c.strokeStyle = COL.ink; c.stroke();
      c.beginPath(); c.moveTo(-r * 0.48, 0); c.lineTo(r * 0.48, 0); c.stroke(); c.restore();
    } else if (id === 'eraser') {
      c.beginPath(); c.arc(x, y, r * 0.96, 0, Math.PI * 2); c.fillStyle = '#E1F1EE'; c.fill();
      c.lineWidth = 2.5; c.strokeStyle = COL.ink; c.stroke();
      rrC(c, x - r * 0.72, y - r * 0.48, r * 1.44, r * 0.98, r * 0.18); c.fillStyle = '#FFFDF5'; c.fill();
      c.lineWidth = 2.2; c.strokeStyle = COL.ink; c.stroke();
      c.fillStyle = COL.teal; c.fillRect(x - r * 0.72, y - r * 0.12, r * 1.44, r * 0.27);
      c.fillStyle = COL.ink; c.font = '800 8px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('지우개', x, y + r * 0.29);
    } else if (id === 'plush') {
      c.beginPath(); c.arc(x - r * 0.62, y - r * 0.6, r * 0.36, 0, Math.PI * 2); c.fillStyle = '#B9793F'; c.fill();
      c.lineWidth = 2.2; c.strokeStyle = COL.ink; c.stroke();
      c.beginPath(); c.arc(x + r * 0.62, y - r * 0.6, r * 0.36, 0, Math.PI * 2); c.fillStyle = '#B9793F'; c.fill(); c.stroke();
      c.beginPath(); c.arc(x, y, r * 0.82, 0, Math.PI * 2); c.fillStyle = '#C98A4B'; c.fill(); c.stroke();
      c.beginPath(); c.ellipse(x, y + r * 0.28, r * 0.35, r * 0.27, 0, 0, Math.PI * 2); c.fillStyle = '#F2DDB8'; c.fill(); c.stroke();
      c.beginPath(); c.arc(x - r * 0.3, y - r * 0.16, r * 0.11, 0, Math.PI * 2); c.fillStyle = COL.ink; c.fill();
      c.beginPath(); c.arc(x + r * 0.3, y - r * 0.16, r * 0.11, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(x, y + r * 0.2, r * 0.11, 0, Math.PI * 2); c.fill();
    } else {
      /* 태엽 로봇 */
      c.beginPath(); c.arc(x, y, r * 0.96, 0, Math.PI * 2); c.fillStyle = '#D9E7E4'; c.fill();
      c.lineWidth = 2.5; c.strokeStyle = COL.ink; c.stroke();
      c.beginPath(); c.moveTo(x, y - r * 0.62); c.lineTo(x, y - r * 0.9); c.lineWidth = 2.2; c.stroke();
      c.beginPath(); c.arc(x, y - r * 0.95, r * 0.12, 0, Math.PI * 2); c.fillStyle = COL.red; c.fill(); c.stroke();
      rrC(c, x - r * 0.6, y - r * 0.52, r * 1.2, r * 1.0, r * 0.16); c.fillStyle = '#9FC7C1'; c.fill(); c.lineWidth = 2.4; c.stroke();
      rrC(c, x - r * 0.42, y - r * 0.3, r * 0.3, r * 0.24, r * 0.05); c.fillStyle = COL.ink; c.fill();
      rrC(c, x + r * 0.12, y - r * 0.3, r * 0.3, r * 0.24, r * 0.05); c.fill();
      c.beginPath(); c.moveTo(x - r * 0.26, y + r * 0.2); c.lineTo(x + r * 0.26, y + r * 0.2); c.lineWidth = 2.2; c.stroke();
      /* 태엽 열쇠 */
      c.beginPath(); c.arc(x + r * 0.74, y - r * 0.06, r * 0.28, 0, Math.PI * 2); c.strokeStyle = COL.ochre; c.lineWidth = 2.6; c.stroke();
      c.beginPath(); c.moveTo(x + r * 0.5, y - r * 0.06); c.lineTo(x + r * 0.62, y - r * 0.06); c.stroke();
      /* 볼트 */
      c.beginPath(); c.arc(x - r * 0.68, y + r * 0.3, r * 0.08, 0, Math.PI * 2); c.fillStyle = COL.ink; c.fill();
      c.beginPath(); c.arc(x + r * 0.68, y + r * 0.3, r * 0.08, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }
  function drawPrizeBadge(c, pts, x, y) {
    c.save();
    c.beginPath(); c.arc(x, y, 11, 0, Math.PI * 2);
    c.fillStyle = COL.cream; c.fill();
    c.lineWidth = 1.6; c.strokeStyle = COL.ink; c.stroke();
    c.fillStyle = COL.ink; c.font = '900 12px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(pts), x, y + 0.5);
    c.restore();
  }
  function drawPrize(c, p, x, y) {
    var px = x == null ? p.cx : x, py = y == null ? p.cy : y;
    c.save();
    c.fillStyle = 'rgba(42,33,24,.16)';
    c.beginPath(); c.ellipse(p.cx, C.FLOOR_Y - 2, p.r * 0.92, 4.2, 0, 0, Math.PI * 2); c.fill();
    c.restore();
    drawPrizeShape(c, p.id, px, py, p.r);
    drawPrizeBadge(c, p.pts, px + 0.78 * p.r, py - 0.78 * p.r);
  }

  /* ---------- 집게 ---------- */
  function clawNow() {
    /* 현재 상태에서 집게 컵의 화면 위치 */
    if (run && run.attempt && run.attempt.carry && (state === 'CARRY' || state === 'SUSPENDED' || state === 'DROP')) {
      return clawNowFromCarry(run.attempt);
    }
    if (state === 'RESOLVE' && resolveSnap) return { x: resolveSnap.x, y: resolveSnap.y };
    return { x: clawX, y: cupY };
  }
  function clawNowFromCarry(a) {
    var c = a.carry;
    if (a.empty) {
      if (c.t <= c.TL) return { x: a.xLock, y: a.descTargetY - (c.t / c.TL) * (a.descTargetY - C.CUP_REST_Y) };
      var u0 = Math.min(1, (c.t - c.TL) / c.TT);
      return { x: a.xLock + (C.CHUTE_X - a.xLock) * u0, y: C.CUP_REST_Y };
    }
    if (c.t <= c.TL) return { x: a.xLock, y: a.target.cy - (c.t / c.TL) * (a.target.cy - C.CUP_REST_Y) };
    var u = Math.min(1, (c.t - c.TL) / c.TT);
    return { x: a.xLock + (C.CHUTE_X - a.xLock) * u, y: C.CUP_REST_Y };
  }

  function drawClaw(c, x, y, span, strong, holdingId, holdingR) {
    var ink = strong ? '#7A4A05' : COL.ink;
    var body = strong ? '#F2C14E' : COL.ochre;
    c.save();
    c.lineJoin = 'round'; c.lineCap = 'round';
    /* 바닥 그림자 */
    c.fillStyle = 'rgba(42,33,24,.10)';
    c.beginPath(); c.ellipse(x, C.FLOOR_Y - 2, 16, 4, 0, 0, Math.PI * 2); c.fill();
    /* 캐리지 */
    rrC(c, x - 16, 176, 32, 22, 6); c.fillStyle = body; c.fill();
    c.lineWidth = 2.5; c.strokeStyle = ink; c.stroke();
    if (strong) {
      c.strokeStyle = 'rgba(255,241,184,.95)'; c.lineWidth = 4;
      rrC(c, x - 19, 173, 38, 28, 8); c.stroke();
    }
    /* 팔 */
    c.strokeStyle = ink; c.lineWidth = 4;
    c.beginPath(); c.moveTo(x, 198); c.lineTo(x, y); c.stroke();
    /* 컵 */
    c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.fillStyle = body; c.fill();
    c.lineWidth = 2.5; c.strokeStyle = ink; c.stroke();
    /* 손가락 3개 */
    var len = 26;
    c.lineWidth = 3.6; c.strokeStyle = ink;
    /* 왼쪽 */
    c.beginPath(); c.moveTo(x - 7, y + 4); c.quadraticCurveTo(x - span * 0.9, y + len * 0.55, x - span, y + len); c.stroke();
    /* 오른쪽 */
    c.beginPath(); c.moveTo(x + 7, y + 4); c.quadraticCurveTo(x + span * 0.9, y + len * 0.55, x + span, y + len); c.stroke();
    /* 가운데 */
    c.beginPath(); c.moveTo(x, y + 5); c.lineTo(x, y + len + 2); c.stroke();
    /* 손끝 패드 */
    c.fillStyle = strong ? '#E2A93B' : COL.ink;
    c.beginPath(); c.arc(x - span, y + len, 2.6, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(x + span, y + len, 2.6, 0, Math.PI * 2); c.fill();
    if (holdingId) {
      var pr = holdingR || 24;
      drawPrizeShape(c, holdingId, x, y, pr);
    }
    c.restore();
  }

  function aimInfo() {
    /* READY 조준 중: 집게 아래(|dx|≤r) 상품과 q */
    if (!run) return { q: 0, prize: null };
    for (var i = 0; i < run.prizes.length; i++) {
      var p = run.prizes[i];
      if (!p.alive) continue;
      var d = Math.abs(clawX - p.cx);
      if (d <= p.r) return { q: Math.max(0, 1 - d / p.r), prize: p };
    }
    return { q: 0, prize: null };
  }

  /* ---------- 이펙트 ---------- */
  function addText(x, y, text, color, size, life) {
    popups.push({ x: x, y: y, text: text, color: color, size: size, life: life, maxLife: life });
    if (popups.length > 8) popups.shift();
  }
  function addParticles(x, y, n, colors) {
    if (reduceMotion) return;
    for (var i = 0; i < n && particles.length < 12; i++) {
      var ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      var sp = 60 + Math.random() * 110;
      particles.push({
        x: x + (Math.random() - 0.5) * 20, y: y + (Math.random() - 0.5) * 8,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        life: 0.7 + Math.random() * 0.3, maxLife: 1,
        color: colors[i % colors.length], size: 3 + Math.random() * 3, rot: Math.random() * 6
      });
    }
  }
  function updateFx(dt) {
    var i;
    for (i = popups.length - 1; i >= 0; i--) {
      var p = popups[i];
      p.life -= dt;
      if (!reduceMotion) p.y -= 20 * dt;
      if (p.life <= 0) popups.splice(i, 1);
    }
    for (i = particles.length - 1; i >= 0; i--) {
      var q = particles[i];
      q.life -= dt;
      q.vy += 380 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += 5 * dt;
      if (q.life <= 0) particles.splice(i, 1);
    }
  }
  function resetFx() { popups = []; particles = []; }

  function drawEffects(c) {
    var i;
    for (i = 0; i < particles.length; i++) {
      var q = particles[i];
      c.save();
      c.globalAlpha = Math.max(0, Math.min(1, q.life / 0.4));
      c.translate(q.x, q.y); c.rotate(q.rot);
      c.fillStyle = q.color;
      c.fillRect(-q.size / 2, -q.size / 2, q.size, q.size * 0.7);
      c.restore();
    }
    for (i = 0; i < popups.length; i++) {
      var p = popups[i];
      var a = p.life < 0.25 ? p.life / 0.25 : 1;
      c.save();
      c.globalAlpha = Math.max(0, a);
      c.font = '900 ' + p.size + 'px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = 'rgba(255,248,230,.92)';
      c.strokeText(p.text, p.x, p.y);
      c.fillStyle = p.color;
      c.fillText(p.text, p.x, p.y);
      c.restore();
    }
  }

  /* ---------- 플레이 화면 그리기 ---------- */
  function drawPlay() {
    if (!ctx) return;
    var c = ctx;
    c.clearRect(0, 0, W, H);
    c.drawImage(bgCanvas, 0, 0, W, H);

    /* 간판 전구 6개 (READY에서 은은한 점멸 · reduced-motion이면 고정) */
    for (var b = 0; b < 6; b++) {
      var bx = 54 + b * 56.4, by = 131;
      var glow = reduceMotion ? 1 : (state === 'READY' ? (0.55 + 0.45 * Math.sin(nowSec * 3 + b * 0.9)) : 0.85);
      c.save();
      c.globalAlpha = 0.55 + 0.45 * glow;
      c.beginPath(); c.arc(bx, by, 3.6, 0, Math.PI * 2);
      c.fillStyle = b % 2 ? '#FFF1B8' : '#FFE27A'; c.fill();
      c.restore();
    }

    if (!run) { drawEffects(c); return; }

    var a = run.attempt;
    var held = null, heldR = 0, skipId = null;
    if (a && a.target && a.carry && !a.empty && (state === 'CARRY' || state === 'DROP' || state === 'SUSPENDED')) {
      if (state === 'CARRY' || state === 'SUSPENDED') { held = a.target; heldR = a.target.r; }
      else if (state === 'DROP') skipId = a.target.id;
    }
    /* 진열장 상품 (뒤 → 앞) */
    for (var i = 0; i < run.prizes.length; i++) {
      var p = run.prizes[i];
      if (!p.alive) continue;
      if ((held && held.id === p.id) || skipId === p.id) continue;
      drawPrize(c, p);
    }

    var cpos = clawNow();
    var shake = 0;
    if (state === 'CARRY' && a && a.carry && !a.empty && a.carry.grip < 0.15 && !reduceMotion) {
      shake = Math.sin(nowSec * Math.PI * 2 / 0.12) * 1.0;
    }

    if (state === 'READY') {
      /* 조준 안내선 */
      c.save();
      c.strokeStyle = 'rgba(42,33,24,.15)'; c.lineWidth = 1; c.setLineDash([3, 4]);
      c.beginPath(); c.moveTo(clawX, C.CUP_REST_Y + 6); c.lineTo(clawX, C.FLOOR_Y - 2); c.stroke();
      c.restore();
      /* 그립 링 */
      var ai = aimInfo();
      if (ai.prize) {
        var cxr = ai.prize.cx, cyr = ai.prize.cy, rad = ai.prize.r + 5;
        c.save();
        c.beginPath(); c.arc(cxr, cyr, rad, 0, Math.PI * 2);
        c.strokeStyle = 'rgba(42,33,24,.18)'; c.lineWidth = 3; c.stroke();
        c.beginPath(); c.arc(cxr, cyr, rad, -Math.PI / 2, -Math.PI / 2 + ai.q * Math.PI * 2);
        c.strokeStyle = ai.q < 0.25 ? '#9A8F80' : COL.teal; c.lineWidth = 4; c.stroke();
        c.restore();
      }
    }

    /* 집게 그리기 */
    if (state === 'READY') {
      drawClaw(c, clawX + shake, cupY, 28, strongClaw, null, 0);
    } else if (state === 'DESCEND') {
      drawClaw(c, clawX + shake, cupY, 28, a && a.strong, null, 0);
    } else if (state === 'CLOSE') {
      var span = 28 - (28 - 6) * Math.min(1, closeT / C.CLOSE_SEC);
      drawClaw(c, clawX + shake, cupY, span, a && a.strong, null, 0);
    } else if (state === 'CARRY' || state === 'SUSPENDED') {
      if (a && a.carry) {
        var cp = (state === 'SUSPENDED') ? clawNowFromCarry(a) : cpos;
        var sp = 6;
        var holdId = null, holdRr = 0;
        if (!a.empty) { sp = a.target.r + 4; holdId = a.target.id; holdRr = a.target.r; }
        drawClaw(c, cp.x + shake, cp.y, sp, a.strong, holdId, holdRr);
      }
    } else if (state === 'DROP') {
      drawClaw(c, C.CHUTE_X, C.CUP_REST_Y, 28, a && a.strong, null, 0);
      /* 출구로 낙하하는 상품 */
      if (a && a.target) {
        var u = Math.min(1, dropT / C.DROP_SEC);
        var fy = 236 + (668 - 236) * u;
        var fr = a.target.r * (1 - 0.45 * u);
        c.save();
        c.globalAlpha = 1 - 0.25 * u;
        drawPrizeShape(c, a.target.id, C.CHUTE_X, fy, fr);
        c.restore();
      }
    } else if (state === 'RESOLVE') {
      var rs = resolveSnap || { x: C.CHUTE_X, y: C.CUP_REST_Y, strong: false };
      drawClaw(c, rs.x, rs.y, 28, rs.strong, null, 0);
    } else if (state === 'COUNTDOWN') {
      drawClaw(c, C.CLAW_MIN_X, C.CUP_REST_Y, 28, false, null, 0);
    }

    /* 박자 링 (CARRY) */
    if (state === 'CARRY' && a && a.carry && !a.empty) {
      var car = a.carry;
      var next = -1, prevT = 0;
      for (var k = 0; k < C.BEAT_TIMES.length; k++) {
        var bt = C.BEAT_TIMES[k];
        if (bt > car.T - 0.02) continue;
        if (car.tapsUsed[k]) continue;
        if (bt >= car.t - 0.0005) { next = k; break; }
        prevT = bt;
      }
      if (next >= 0 && car.t < car.T) {
        var rem = Math.max(0, Math.min(1, (C.BEAT_TIMES[next] - car.t) / (C.BEAT_TIMES[next] - prevT)));
        var rad2 = 30 + 16 * rem;
        c.save();
        c.beginPath(); c.arc(cpos.x, cpos.y, rad2, 0, Math.PI * 2);
        c.strokeStyle = COL.teal; c.lineWidth = 3;
        if (!reduceMotion) { c.shadowColor = 'rgba(47,143,131,.45)'; c.shadowBlur = 6; }
        c.stroke();
        c.restore();
      }
    }

    drawEffects(c);
  }

  /* ---------- HUD ---------- */
  function updateHud() {
    if (!run) return;
    var a = run.attempt;
    hudScore.textContent = String(run.score);
    hudCoins.textContent = '동전 ' + run.coinsLeft + '/5';
    var pips = '';
    for (var j = 0; j < C.COINS; j++) pips += (j < run.coinsLeft ? '●' : '○');
    hudPips.textContent = pips;
    hudLeft.textContent = '남은 상품 ' + run.aliveCount;

    var gripPct = 0, low = false, label = '정렬 0%';
    if (state === 'READY') {
      var ai = aimInfo();
      gripPct = Math.round(ai.q * 100);
      label = '정렬 ' + gripPct + '%';
    } else if ((state === 'DESCEND' || state === 'CLOSE') && a) {
      gripPct = Math.round((a.q || 0) * 100);
      label = '정렬 ' + gripPct + '%';
    } else if (a && a.carry && !a.empty && (state === 'CARRY' || state === 'SUSPENDED' || state === 'DROP')) {
      gripPct = Math.max(0, Math.min(100, Math.round(a.carry.grip * 100)));
      label = '집게 힘 ' + gripPct + '%';
      low = a.carry.grip < 0.15;
    } else if (state === 'RESOLVE' && resolveSnap && !resolveSnap.empty) {
      gripPct = Math.max(0, Math.min(100, Math.round(resolveSnap.grip * 100)));
      label = '집게 힘 ' + gripPct + '%';
    } else if (a && a.empty && (state === 'DESCEND' || state === 'CLOSE' || state === 'CARRY' || state === 'RESOLVE' || state === 'DROP')) {
      label = '정렬 0%'; gripPct = 0;
    }
    hudGripText.textContent = label;
    var fill = hudGripBar.firstElementChild || hudGripBar.querySelector('i');
    if (fill) fill.style.width = gripPct + '%';
    hudGrip.className = 'hud-grip' + (low ? ' low' : '');

    var strongPending = (state === 'READY' && strongClaw) || (a && a.strong && state !== 'READY') || (state === 'RESOLVE' && resolveSnap && resolveSnap.strong);
    if (state === 'READY' && strongClaw) {
      hudPity.textContent = '힘센 집게!';
      hudPity.className = 'hud-pity strong';
    } else if ((a && a.strong) || (state === 'RESOLVE' && resolveSnap && resolveSnap.strong)) {
      hudPity.textContent = '힘센 집게!';
      hudPity.className = 'hud-pity strong';
    } else {
      hudPity.textContent = '아쉬움 ' + Math.min(run.missStreak, 3) + '/3';
      hudPity.className = 'hud-pity';
    }

    if (state === 'READY') {
      hudStatus.textContent = strongClaw ? '힘센 집게! 정렬만 맞히면 잡힌다' : '유리를 끌어 집게를 옮기고 [집기]';
      hudStatus.className = 'hud-status' + (strongClaw ? ' strong' : '');
    } else if (state === 'CARRY' && a && !a.empty) {
      hudStatus.textContent = '박자에 맞춰 [꽉!] — 초록 링이 집게에 닿을 때';
      hudStatus.className = 'hud-status';
    } else if (state === 'CARRY' && a && a.empty) {
      hudStatus.textContent = '빈 집게가 돌아옵니다…';
      hudStatus.className = 'hud-status';
    } else if (state === 'DESCEND' || state === 'CLOSE') {
      hudStatus.textContent = '집게가 내려갑니다…';
      hudStatus.className = 'hud-status';
    } else {
      hudStatus.textContent = '';
      hudStatus.className = 'hud-status';
    }

    if (run.target != null) { hudTarget.hidden = false; hudTarget.textContent = '목표 ' + run.target + '점'; }
    else hudTarget.hidden = true;

    /* 집기 / 꽉! 버튼 */
    var isCarryHold = (state === 'CARRY' && a && !a.empty);
    var txt = isCarryHold ? '꽉!' : '집기';
    if (btnGrab.textContent !== txt) btnGrab.textContent = txt;
    btnGrab.setAttribute('aria-label', isCarryHold ? '꽉! 박자에 맞춰 누르기' : '집기');
    btnGrab.className = 'grab-btn' + (isCarryHold ? ' carry' : '') + ((strongClaw || (a && a.strong)) ? ' is-strong' : '');
  }

  /* ---------- 사운드 · 진동 · 토스트 · 클립보드 ---------- */
  function vibrate(pattern) {
    if (!St.getSettings().haptic) return;
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) { /* ignore */ }
  }
  function live(msg) { try { ariaLive.textContent = msg; } catch (e) { /* ignore */ } }
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 2400);
  }
  function copyText(text) {
    return new Promise(function (resolve) {
      var done = function (ok) { resolve(!!ok); };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); });
          return;
        }
      } catch (e) { /* fallthrough */ }
      done(fallbackCopy(text));
    });
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      var ok = document.execCommand && document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }
  function downloadBlob(blob, filename) {
    try {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename; a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
      }, 1500);
    } catch (e) { /* ignore */ }
  }

  /* ---------- 화면 전환 ---------- */
  function showScreen(name) {
    app.setAttribute('data-screen', name);
    screenHome.hidden = name !== 'home';
    screenPlay.hidden = name !== 'play';
    screenResult.hidden = name !== 'result';
  }

  function beginRun(mode, incoming, opts) {
    opts = opts || {};
    if (!E.MODES[mode]) mode = 'basic';
    var seed;
    if (mode === 'daily') seed = E.kstSeed();
    else if (incoming && typeof incoming.seed === 'number' && incoming.mode === 'b') seed = incoming.seed;
    else seed = E.randomSeed();
    var target = (incoming && incoming.mode === E.MODE_URL[mode]) ? incoming.target : null;
    currentMode = mode;
    run = E.createRun({ mode: mode, seed: seed, target: target });
    runContext = { mode: mode, seed: run.seed, target: target, incoming: incoming || null, from: incoming ? incoming.from : '' };
    clawX = C.CLAW_MIN_X; targetX = C.CLAW_MIN_X; cupY = C.CUP_REST_Y; xLock = C.CLAW_MIN_X;
    strongClaw = false; closeT = 0; carryAcc = 0; resolveTimer = 0; dropT = 0; warnedLow = false; hold = null;
    resolveSnap = null; resolveKind = '';
    drag.active = false; drag.pointerId = null;
    resetFx();
    hide(adResultBottom); adResultWrap.classList.remove('ad-on'); clearTimeout(adTimer);
    tutorialHint = !St.getSettings().tutorialSeen;
    if (tutorialHint) show(playHint); else hide(playHint);
    showScreen('play');
    startCountdown(!!opts.quick);
  }

  function restartAnim(el) {
    try { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } catch (e) { /* ignore */ }
  }
  function startCountdown(quick) {
    state = 'COUNTDOWN';
    countdown.quick = !!quick;
    countdown.labels = quick ? ['뽑아!'] : C.COUNTDOWN_LABELS.slice();
    countdown.times = quick ? [C.RETRY_COUNTDOWN_SEC] : C.COUNTDOWN_TIMES.slice();
    countdown.idx = 0; countdown.t = 0;
    countdownOverlay.classList.toggle('go', countdown.labels[0] === '뽑아!');
    countdownText.textContent = countdown.labels[0];
    restartAnim(countdownText);
    show(countdownOverlay); hide(suspendedOverlay);
    if (countdown.labels[0] === '뽑아!') A.coin(); else A.ui();
    updateHud(); drawPlay();
  }
  function updateCountdown(dt) {
    countdown.t += dt;
    var dur = countdown.times[countdown.idx];
    if (countdown.t >= dur) {
      countdown.t -= dur;
      countdown.idx++;
      if (countdown.idx >= countdown.labels.length) {
        hide(countdownOverlay);
        onReady();
        return;
      }
      var lbl = countdown.labels[countdown.idx];
      countdownText.textContent = lbl;
      countdownOverlay.classList.toggle('go', lbl === '뽑아!');
      restartAnim(countdownText);
      if (lbl === '뽑아!') A.coin(); else A.ui();
    }
  }

  function onReady() {
    state = 'READY';
    resolveSnap = null; resolveKind = '';
    clawX = C.CLAW_MIN_X; targetX = C.CLAW_MIN_X; cupY = C.CUP_REST_Y;
    run.attempt = null;
    run.phase = 'READY';
    strongClaw = E.strongNext(run);
    if (strongClaw) {
      A.strong(); vibrate([10, 40, 10]);
      live('힘센 집게! 이번에는 정렬만 맞히면 잡힙니다');
    } else {
      live('집게를 상품 위에 맞추고 집기를 누르세요');
    }
    updateHud(); drawPlay();
  }

  function startMode(mode) {
    if (!E.MODES[mode]) mode = 'basic';
    var mk = E.MODE_URL[mode];
    var inc = (pendingIncoming && pendingIncoming.mode === mk) ? pendingIncoming : null;
    if (inc) { St.clearIncoming(); pendingIncoming = null; }
    beginRun(mode, inc, { quick: false });
  }
  function retry() {
    var rc = runContext;
    beginRun(rc.mode, rc.incoming, { quick: true });
  }
  function goHome() {
    state = 'HOME';
    run = null; lastResult = null;
    drag.active = false; drag.pointerId = null; hold = null;
    clearTimeout(adTimer);
    hide(adResultBottom); adResultWrap.classList.remove('ad-on');
    hide(countdownOverlay); hide(suspendedOverlay); hide(challengeModal); hide(playHint);
    showScreen('home');
    renderHome();
  }

  /* ---------- 플레이 동작 ---------- */
  function actGrab() {
    if (state !== 'READY' || !run) return false;
    var att = E.beginGrab(run, clawX);
    if (!att) return false;
    run.attempt = att;
    xLock = att.xLock;
    closeT = 0; carryAcc = 0; warnedLow = false;
    state = 'DESCEND';
    A.coin(); A.motor();
    live('집게가 내려갑니다');
    updateHud(); drawPlay();
    return true;
  }

  function onTap() {
    if (state !== 'CARRY' || !run || !run.attempt || run.attempt.empty) return null;
    var car = run.attempt.carry;
    if (!car) return null;
    var tTap = Math.min(car.t + carryAcc, car.T);
    var res = E.tapRun(run, tTap);
    if (!res) return null;
    var cp = clawNow();
    if (res.result === 'perfect') {
      A.beatPerfect(); vibrate(6);
      addText(Math.max(60, Math.min(330, cp.x)), cp.y - 38, 'PERFECT!', COL.ochreDeep, 22, 0.5);
      live('PERFECT, 집게 힘을 보탰습니다');
    } else if (res.result === 'good') {
      A.beatGood();
      addText(Math.max(60, Math.min(330, cp.x)), cp.y - 38, 'GOOD!', COL.tealDeep, 20, 0.45);
      live('GOOD');
    } else {
      A.beatMiss();
      addText(Math.max(60, Math.min(330, cp.x)), cp.y - 38, '놓침', COL.muted, 16, 0.4);
    }
    updateHud();
    return res;
  }

  function updateDescend(dt) {
    var a = run && run.attempt;
    if (!a) return;
    cupY += C.V_DOWN * dt;
    if (cupY >= a.descTargetY) {
      cupY = a.descTargetY;
      state = 'CLOSE'; closeT = 0;
    }
  }
  function updateClose(dt) {
    var a = run && run.attempt;
    if (!a) return;
    closeT += dt;
    if (closeT >= C.CLOSE_SEC) {
      closeT = C.CLOSE_SEC;
      A.clack();
      E.closeGrab(run);
      state = 'CARRY'; carryAcc = 0; warnedLow = false;
      if (!a.empty && a.q > 0) {
        A.grab(); vibrate(12);
        live(a.target.name + '을 집었습니다');
      }
      updateHud();
    }
  }
  function clawPosForCarry(a) { return clawNowFromCarry(a); }

  function onCarryEvent(ev) {
    var a = run && run.attempt;
    if (!a) return;
    if (ev.type === 'slip') {
      var cp = clawPosForCarry(a);
      A.slip(); vibrate([8, 30, 15]);
      addText(Math.max(64, Math.min(326, cp.x)), Math.max(230, cp.y - 34), '앗, 떨어졌다!', COL.redDeep, 18, 0.9);
      live('미끄러져 떨어졌습니다');
      finishAttemptLocal('slip');
      return;
    }
    if (ev.type === 'arrived') {
      if (a.empty || !a.target) {
        A.whiff(); vibrate(6);
        addText(92, 596, '허공!', COL.redDeep, 20, 0.9);
        live('헛집기');
        finishAttemptLocal('whiff');
      } else {
        state = 'DROP'; dropT = 0; A.drop();
        updateHud();
      }
    }
  }

  function finishAttemptLocal(kind) {
    var a = run && run.attempt;
    if (a) {
      var cpS = kind === 'slip' ? clawPosForCarry(a) : { x: C.CHUTE_X, y: C.CUP_REST_Y };
      resolveSnap = {
        x: cpS.x, y: cpS.y, strong: !!a.strong, empty: !!a.empty, kind: kind,
        targetId: a.target ? a.target.id : null, targetR: a.target ? a.target.r : 0,
        grip: (a.carry && !a.empty) ? a.carry.grip : 0
      };
    }
    var out = E.finishAttempt(run, kind);
    if (!out) return;
    if (kind === 'catch') {
      A.success(); vibrate(12);
      addText(96, 590, '+' + out.pts + ' ' + out.prize.name, COL.ochreDeep, 17, 0.9);
      addParticles(C.CHUTE_X, 646, 6, [COL.teal, COL.red, COL.ochre, COL.cream]);
      live(out.prize.name + ' 잡음, ' + out.pts + '점');
    }
    if (!St.getSettings().tutorialSeen) {
      St.setSettings({ tutorialSeen: true });
      tutorialHint = false;
      hide(playHint);
    }
    state = 'RESOLVE';
    resolveKind = kind;
    resolveTimer = (kind === 'catch') ? C.RESOLVE_HIT_SEC : C.RESOLVE_MISS_SEC;
    updateHud();
  }

  function updateCarry(dt) {
    var a = run && run.attempt;
    if (!a || !a.carry) return;
    var dtc = Math.min(dt, C.FRAME_DT_CLAMP);
    carryAcc += dtc;
    var steps = 0;
    while (carryAcc >= C.FIXED_DT - 1e-12 && steps < C.MAX_SUBSTEPS && state === 'CARRY') {
      var ev = E.stepRun(run, C.FIXED_DT);
      carryAcc -= C.FIXED_DT;
      steps++;
      if (state !== 'CARRY') break;
      if (!a.empty && a.carry && a.carry.grip < 0.15 && !warnedLow && a.carry.grip > 0) {
        warnedLow = true;
        var cp0 = clawPosForCarry(a);
        addText(Math.max(64, Math.min(326, cp0.x)), Math.max(228, cp0.y - 30), '미끄러져!', COL.redDeep, 16, 0.6);
      }
      if (ev) { onCarryEvent(ev); break; }
    }
    if (carryAcc > C.FIXED_DT * 2) carryAcc = 0;
  }

  function updateDrop(dt) {
    dropT += dt;
    if (dropT >= C.DROP_SEC) {
      dropT = C.DROP_SEC;
      finishAttemptLocal('catch');
    }
  }

  function updateResolve(dt) {
    resolveTimer -= dt;
    if (resolveTimer <= 0) {
      resolveTimer = 0;
      if (E.shouldContinue(run)) {
        onReady();
      } else {
        endRun();
      }
    }
  }

  function endRun() {
    if (!run) return;
    var res = E.finish(run);
    var cfg = E.MODES[run.mode];
    var settings = St.getSettings();
    var bestSave = St.saveBest(cfg.key, res);
    St.addRank(cfg.key, { score: res.score, caught: res.caught, bestPrizePts: res.bestPrizePts, at: res.at, name: settings.nickname });
    var today = E.kstDateStr();
    St.recordPlay(today, E.dayBefore(today));
    lastResult = {
      result: res, mode: run.mode, cfg: cfg, isNew: bestSave.isNew, first: bestSave.first,
      prev: bestSave.prev, best: bestSave.best,
      incoming: runContext.incoming, from: runContext.from, target: runContext.target
    };
    state = 'RESULT';
    A.result();
    hide(countdownOverlay); hide(suspendedOverlay);
    renderResult();
    showScreen('result');

    /* 🏆 공용 랭킹 (ranking.js) — 결과 순간 자동 제출 */
    try {
      if (root.PlayRanking && res.score > 0 && typeof root.PlayRanking.result === 'function') {
        root.PlayRanking.result('ppopgi', res.score, { before: document.querySelector('#screenResult .res-rank') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }

  /* ---------- 홈 렌더 ---------- */
  function fmtDateShort(d) {
    var p = E.kstParts(d || new Date());
    return p.m + '.' + p.day + ' (' + DOW[p.dow] + ')';
  }
  function fmtMD(ts) {
    var p = E.kstParts(ts ? new Date(ts) : new Date());
    return p.m + '.' + p.day;
  }
  function fmtDateDot(d) {
    var p = E.kstParts(d || new Date());
    return p.y + '.' + pad2(p.m) + '.' + pad2(p.day);
  }
  function dateCompact(d) {
    var p = E.kstParts(d || new Date());
    return '' + p.y + pad2(p.m) + pad2(p.day);
  }

  function fillRankList(ol, items, withMode) {
    while (ol.firstChild) ol.removeChild(ol.firstChild);
    if (!items.length) {
      var empty = document.createElement('li');
      empty.className = 'rp-empty';
      empty.textContent = '아직 기록이 없어요 — 첫 동전을 넣어 보세요!';
      ol.appendChild(empty);
      return;
    }
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var li = document.createElement('li');
      var num = document.createElement('span'); num.className = 'rp-no'; num.textContent = (i + 1) + '.';
      var sc = document.createElement('b'); sc.textContent = it.score + '점';
      li.appendChild(num); li.appendChild(sc);
      li.appendChild(document.createTextNode(' · ' + it.caught + '/5 · ' + fmtMD(it.at) + ' · ' + (it.name ? it.name : '나')));
      if (withMode && it.mode) {
        var sp = document.createElement('span'); sp.className = 'rp-mode';
        sp.textContent = E.MODES[it.mode].label;
        li.appendChild(sp);
      }
      ol.appendChild(li);
    }
  }

  function fillHomeRank() {
    var all = [];
    for (var m in E.MODES) {
      if (!Object.prototype.hasOwnProperty.call(E.MODES, m)) continue;
      var list = St.getRank(E.MODES[m].key);
      for (var i = 0; i < list.length; i++) {
        var it = list[i];
        all.push({ score: it.score, caught: it.caught, bestPrizePts: it.bestPrizePts, at: it.at, name: it.name, mode: m });
      }
    }
    all.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (b.caught !== a.caught) return b.caught - a.caught;
      if (b.bestPrizePts !== a.bestPrizePts) return b.bestPrizePts - a.bestPrizePts;
      return a.at - b.at;
    });
    fillRankList(homeRankList, all.slice(0, 3), true);
  }

  function syncMuteButtons() {
    var on = St.getSettings().sound;
    for (var i = 0; i < btnMutes.length; i++) {
      var b = btnMutes[i];
      if (!b) continue;
      b.textContent = on ? '🔊' : '🔇';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function renderHome() {
    var settings = St.getSettings();
    var bB = St.getBest('b'), bD = St.getBest('d');
    bestBasic.textContent = bB ? '최고 ' + bB.score + '점' : '최고 —';
    bestDaily.textContent = bD ? '오늘 최고 ' + bD.score + '점' : '오늘 최고 —';
    dailyDate.textContent = fmtDateShort(new Date());

    if (pendingIncoming) {
      var pi = pendingIncoming;
      incomingText.textContent = (pi.from ? pi.from + ' 님의' : '친구의') + ' 뽑기 ' + pi.target + '점 — 뽑아보기';
      btnIncomingGo.textContent = '뽑아보기';
      show(incomingBanner);
    } else {
      hide(incomingBanner);
    }

    var st = St.getStats();
    var today = E.kstDateStr(), yest = E.dayBefore(today);
    if (st.streak >= 2 && (st.lastPlayDate === today || st.lastPlayDate === yest)) {
      streakBadge.textContent = '🔥 ' + st.streak + '일 연속';
      show(streakBadge);
    } else {
      hide(streakBadge);
    }

    fillHomeRank();
    // 도전장 보내기는 한 판이라도 뽑아 본 뒤에만 보인다 — 첫 방문자에게는 '뽑기 시작'에 집중
    if (btnHomeChallenge) btnHomeChallenge.hidden = !((st.plays > 0) || !!bB || !!bD);
    if (document.activeElement !== nickInput) nickInput.value = settings.nickname || '';
    syncMuteButtons();
  }

  /* ---------- 결과 렌더 ---------- */
  function statBox(value, label, small) {
    var s = document.createElement('span');
    s.className = 'stat' + (small ? ' stat-small' : '');
    var b = document.createElement('b'); b.textContent = String(value);
    var i = document.createElement('i'); i.textContent = label;
    s.appendChild(b); s.appendChild(i);
    return s;
  }

  function renderResult() {
    var L = lastResult;
    if (!L) return;
    var r = L.result, cfg = L.cfg;
    try {
      var oldInline = document.querySelector('#screenResult .pr-inline[data-pr-inline]');
      if (oldInline && oldInline.parentNode) oldInline.parentNode.removeChild(oldInline);
    } catch (e) { /* ignore */ }
    if (L.isNew) {
      resBadge.textContent = L.first ? '첫 기록!' : '🎉 새 최고!';
      resBadge.hidden = false;
    } else {
      resBadge.hidden = true;
    }
    resMode.textContent = cfg.label;
    resGrade.textContent = '「 ' + r.grade.name + ' 」';
    resScore.textContent = String(r.score);
    resSummary.textContent = '뽑기 ' + r.score + '점 · ' + r.caught + '/5개';
    while (resStats.firstChild) resStats.removeChild(resStats.firstChild);
    var bestP = r.bestPrizeId ? E.prizeById(r.bestPrizeId) : null;
    resStats.appendChild(statBox(r.caught + '/5', '뽑은 상품'));
    resStats.appendChild(statBox(bestP ? (bestP.short + ' ' + r.bestPrizePts + '점') : '—', '최고 상품', true));
    resStats.appendChild(statBox(r.slipCount + '번', '미끄러짐'));
    resStats.appendChild(statBox(r.whiffCount + '번', '헛집기'));
    resMeme.textContent = '"' + r.grade.meme + '"';

    var inc = L.incoming;
    if (inc && inc.mode === cfg.key) {
      resCompare.textContent = S.compareText({ fromName: inc.from, target: inc.target, score: r.score });
      resCompare.className = 'res-compare ' + S.compareClass(r.score, inc.target);
      resCompare.hidden = false;
    } else {
      resCompare.hidden = true;
    }

    var best = St.getBest(cfg.key) || L.best || r;
    shareCaption.textContent = '보낼 기록: 최고 ' + best.score + '점';
    resRankHead.textContent = '이 브라우저 기록 (' + cfg.label + ')';
    fillRankList(resRankList, St.getRank(cfg.key).slice(0, 5), false);

    /* 결과 전환 1.2초 동안 광고 슬롯 비움 → 그 뒤 노출 */
    hide(adResultBottom);
    adResultWrap.classList.remove('ad-on');
    clearTimeout(adTimer);
    adTimer = setTimeout(function () {
      if (state === 'RESULT' && lastResult) { show(adResultBottom); adResultWrap.classList.add('ad-on'); }
    }, 1200);

    syncMuteButtons();
  }

  /* ---------- 카드 · 공유 · 도전장 ---------- */
  function makeCardBlob(rec, opts) {
    var cv = document.createElement('canvas');
    var g = E.gradeOfCount(rec.caught);
    var cfg = E.MODES[opts.mode] || E.MODES.basic;
    var bp = rec.bestPrizeId ? E.prizeById(rec.bestPrizeId) : null;
    var data = {
      score: rec.score, caught: rec.caught,
      bestPrizeName: bp ? bp.name : '', bestPrizePts: rec.bestPrizePts || 0,
      slipCount: rec.slipCount || 0, whiffCount: rec.whiffCount || 0,
      gradeLabel: g.name, meme: g.meme, modeLabel: cfg.label,
      dateStr: fmtDateDot(new Date(rec.at || Date.now())),
      name: St.getSettings().nickname || ''
    };
    S.drawCard(cv, data);
    return S.cardBlob(cv);
  }

  function onShareClick() {
    if (!lastResult) return;
    var L = lastResult, mode = L.mode, cfg = L.cfg, settings = St.getSettings();
    var best = St.getBest(cfg.key) || L.best || L.result;
    var url = S.buildChallengeUrl({ mode: mode, seed: L.result.seed, score: best.score, caught: best.caught, name: settings.nickname });
    var g = E.gradeOfCount(best.caught);
    var bp = best.bestPrizeId ? E.prizeById(best.bestPrizeId) : null;
    var inc = L.incoming;
    var victory = !!(inc && inc.mode === cfg.key && best.score > inc.target);
    var text = victory
      ? S.buildVictoryText({ fromName: inc.from || '친구', target: inc.target, score: best.score, meme: g.meme, url: url })
      : S.buildShareText({
        modeLabel: cfg.label, score: best.score, caught: best.caught,
        bestPrizeName: bp ? bp.name : '', gradeLabel: g.name, meme: g.meme, url: url
      });
    var filename = 'ppopgi-' + best.score + 'jeom.png';
    var cardDone = makeCardBlob(
      { score: best.score, caught: best.caught, bestPrizeId: best.bestPrizeId, bestPrizePts: best.bestPrizePts, slipCount: best.slipCount || 0, whiffCount: best.whiffCount || 0, at: best.at || Date.now() },
      { mode: mode }
    ).catch(function () { return null; });

    cardDone.then(function (blob) {
      var finishFallback = function () {
        copyText(text).then(function (copied) {
          if (blob) downloadBlob(blob, filename);
          toast(copied ? '복사했어요 — 카톡에 붙여넣기 · 카드 PNG 저장' : (blob ? '카드 PNG 저장 — 길게 눌러 저장하세요' : '공유 문구를 복사하지 못했어요'));
        });
      };
      if (navigator.share) {
        var useFile = false, file = null;
        try {
          if (blob && typeof File === 'function' && navigator.canShare) {
            file = new File([blob], filename, { type: 'image/png' });
            useFile = !!navigator.canShare({ files: [file] });
          }
        } catch (e) { useFile = false; }
        try {
          var p = useFile
            ? navigator.share({ files: [file], text: text, title: '문방구 뽑기방' })
            : navigator.share({ title: '문방구 뽑기방', text: text });
          if (p && p.then) {
            p.then(function () {
              if (!useFile && blob) downloadBlob(blob, filename);
            }, function (e) {
              if (e && e.name === 'AbortError') return;
              finishFallback();
            });
          } else if (!useFile && blob) {
            downloadBlob(blob, filename);
          }
          return;
        } catch (e2) {
          if (e2 && e2.name === 'AbortError') return;
        }
      }
      finishFallback();
    });
  }

  function onSaveCard() {
    if (!lastResult) return;
    var r = lastResult.result;
    makeCardBlob(r, { mode: lastResult.mode }).then(function (blob) {
      downloadBlob(blob, 'ppopgi-' + r.score + 'jeom.png');
      toast('결과 카드 PNG를 저장했어요');
    }, function () {
      toast('카드 저장에 실패했어요 — 화면을 길게 눌러 캡처해 주세요');
    });
  }

  function openChallengeModal(desc, url, text) {
    challengeTitle.textContent = '도전장 링크';
    challengeDesc.textContent = desc;
    challengeLink.value = text || url;
    show(challengeModal);
  }

  function buildBestChallenge(mode, seed, best, settings) {
    var cfg = E.MODES[mode] || E.MODES.basic;
    var url = S.buildChallengeUrl({ mode: mode, seed: seed, score: best.score, caught: best.caught, name: settings.nickname });
    var g = E.gradeOfCount(best.caught);
    var bp = best.bestPrizeId ? E.prizeById(best.bestPrizeId) : null;
    var text = S.buildShareText({
      modeLabel: cfg.label, score: best.score, caught: best.caught,
      bestPrizeName: bp ? bp.name : '', gradeLabel: g.name, meme: g.meme, url: url
    });
    return { url: url, text: text, grade: g };
  }

  function onMakeChallenge() {
    if (!lastResult) return;
    var L = lastResult, mode = L.mode, cfg = L.cfg, settings = St.getSettings();
    var best = St.getBest(cfg.key) || L.best || L.result;
    var b = buildBestChallenge(mode, L.result.seed, best, settings);
    var desc = (L.incoming && L.incoming.mode === cfg.key && L.incoming.from)
      ? '「' + L.incoming.from + ' 님에게 역도전」 내 최고 ' + best.score + '점 — 같은 진열로 다시 붙어 보라고 보내세요.'
      : '친구가 같은 진열·같은 미끄러짐으로 도전합니다. 내 최고 ' + best.score + '점을 넘어 보라고 링크를 보내 보세요.';
    openChallengeModal(desc, b.url, b.text);
  }

  function onHomeChallenge() {
    var picks = [];
    var ids = ['basic', 'daily'];
    for (var i = 0; i < ids.length; i++) {
      var cfg = E.MODES[ids[i]];
      var b = St.getBest(cfg.key);
      if (b) picks.push({ mode: ids[i], best: b, cfg: cfg });
    }
    if (!picks.length) { toast('먼저 한 판 뽑아 보고 도전장을 만들어요!'); return; }
    picks.sort(function (x, y) { return y.best.score - x.best.score; });
    var top = picks[0];
    var settings = St.getSettings();
    var seed = top.mode === 'daily' ? E.kstSeed() : E.randomSeed();
    var bld = buildBestChallenge(top.mode, seed, top.best, settings);
    openChallengeModal('친구가 같은 진열·같은 미끄러짐으로 도전합니다. 내 최고 ' + top.best.score + '점(' + top.cfg.label + ')을 넘어 보라고 링크를 보내 보세요.', bld.url, bld.text);
  }

  function onMuteClick() {
    var s = St.getSettings();
    var next = !s.sound;
    St.setSettings({ sound: next });
    A.setEnabled(next);
    if (next) { A.unlock(); A.ui(); }
    syncMuteButtons();
    toast(next ? '소리 켜짐' : '소리 꺼짐');
  }

  /* ---------- 입력 ---------- */
  function toLogical(clientX, clientY) {
    var r = canvas.getBoundingClientRect();
    var w = r.width || W, h = r.height || H;
    return { x: (clientX - r.left) / w * W, y: (clientY - r.top) / h * H };
  }
  function onCanvasPointerDown(ev) {
    A.unlock();
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    if (state === 'READY') {
      if (drag.pointerId !== null) return;
      drag.pointerId = ev.pointerId; drag.active = true;
      var p = toLogical(ev.clientX, ev.clientY);
      targetX = E.clamp(p.x, C.CLAW_MIN_X, C.CLAW_MAX_X);
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    } else if (state === 'CARRY') {
      onTap();
    }
  }
  function onCanvasPointerMove(ev) {
    if (state !== 'READY' || !drag.active || ev.pointerId !== drag.pointerId) return;
    var p = toLogical(ev.clientX, ev.clientY);
    targetX = E.clamp(p.x, C.CLAW_MIN_X, C.CLAW_MAX_X);
  }
  function onCanvasPointerUp(ev) {
    if (ev.pointerId !== drag.pointerId) return;
    drag.pointerId = null; drag.active = false;
    try { canvas.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
  }
  function onCanvasPointerCancel(ev) {
    if (ev.pointerId !== drag.pointerId) return;
    drag.pointerId = null; drag.active = false;
  }

  function nudgeTarget(dir) {
    if (state !== 'READY' || !run) return;
    targetX = E.clamp(targetX + dir * 2, C.CLAW_MIN_X, C.CLAW_MAX_X);
  }
  function startHold(dir, src, ref) {
    if (state !== 'READY' || !run) return;
    nudgeTarget(dir);
    hold = { dir: dir, t: 0, src: src, ref: ref };
  }
  function endHold(src, ref) {
    if (hold && hold.src === src && (ref == null || hold.ref === ref)) hold = null;
  }

  function bind() {
    modeBasic.addEventListener('click', function () { A.unlock(); A.ui(); startMode('basic'); });
    modeDaily.addEventListener('click', function () { A.unlock(); A.ui(); startMode('daily'); });
    btnIncomingGo.addEventListener('click', function () {
      if (!pendingIncoming) return;
      A.unlock(); A.ui();
      var modeId = E.URL_MODE[pendingIncoming.mode] || 'basic';
      startMode(modeId);
    });
    btnHomeChallenge.addEventListener('click', function () { A.unlock(); A.ui(); onHomeChallenge(); });
    btnMuteHome.addEventListener('click', onMuteClick);
    btnMuteResult.addEventListener('click', onMuteClick);
    btnMutePlay.addEventListener('click', function (ev) { ev.stopPropagation(); onMuteClick(); });
    [btnMuteHome, btnMutePlay, btnMuteResult].forEach(function (b) {
      if (b) b.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
    });

    /* 집기 / 꽉! — 포인터다운 즉시 반응(박자 정확도) + 키보드·스크린리더 클릭(detail 0) 대응 */
    btnGrab.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      ev.preventDefault();
      A.unlock();
      btnGrab.classList.add('pressed');
      if (state === 'READY') actGrab(); else if (state === 'CARRY') onTap();
    });
    btnGrab.addEventListener('pointerup', function () { btnGrab.classList.remove('pressed'); });
    btnGrab.addEventListener('pointercancel', function () { btnGrab.classList.remove('pressed'); });
    btnGrab.addEventListener('pointerleave', function () { btnGrab.classList.remove('pressed'); });
    btnGrab.addEventListener('click', function (ev) {
      if (ev.detail === 0) { A.unlock(); if (state === 'READY') actGrab(); else if (state === 'CARRY') onTap(); }
    });

    /* ◀ ▶ — 누르고 있으면 60px/s, 짧게 누르면 2px */
    [btnLeft, btnRight].forEach(function (btn) {
      var dir = btn === btnLeft ? -1 : 1;
      btn.addEventListener('pointerdown', function (ev) {
        if (ev.pointerType === 'mouse' && ev.button !== 0) return;
        ev.preventDefault(); A.unlock();
        btn.classList.add('held');
        startHold(dir, 'pointer', btn);
        try { btn.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      });
      btn.addEventListener('pointerup', function () { btn.classList.remove('held'); endHold('pointer', btn); });
      btn.addEventListener('pointercancel', function () { btn.classList.remove('held'); endHold('pointer', btn); });
      btn.addEventListener('click', function (ev) {
        if (ev.detail === 0) { A.unlock(); nudgeTarget(dir); }   /* 키보드·스크린리더 */
      });
    });

    btnShare.addEventListener('click', function () { A.ui(); onShareClick(); });
    btnSaveCard.addEventListener('click', function () { A.ui(); onSaveCard(); });
    btnRetry.addEventListener('click', function () { A.ui(); retry(); });
    btnMakeChallenge.addEventListener('click', function () { A.ui(); onMakeChallenge(); });
    btnResultHome.addEventListener('click', function () { A.ui(); goHome(); });
    btnCloseModal.addEventListener('click', function () { hide(challengeModal); });
    btnCopyChallenge.addEventListener('click', function () {
      copyText(challengeLink.value).then(function (ok) {
        toast(ok ? '복사했어요 — 카톡에 붙여넣기' : '복사에 실패했어요 — 길게 눌러 복사해 주세요');
      });
    });
    challengeModal.addEventListener('click', function (ev) { if (ev.target === challengeModal) hide(challengeModal); });

    nickInput.addEventListener('input', function () {
      St.setSettings({ nickname: S.sanitizeName(nickInput.value) });
    });
    nickInput.addEventListener('blur', function () {
      nickInput.value = S.sanitizeName(nickInput.value);
      St.setSettings({ nickname: nickInput.value });
    });

    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    window.addEventListener('pointermove', onCanvasPointerMove);
    window.addEventListener('pointerup', onCanvasPointerUp);
    window.addEventListener('pointercancel', onCanvasPointerCancel);
    canvas.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    canvas.addEventListener('touchmove', function (ev) { if (state === 'READY' || state === 'CARRY') ev.preventDefault(); }, { passive: false });

    window.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' || ev.code === 'Escape') {
        if (!challengeModal.hidden) { hide(challengeModal); ev.preventDefault(); }
        return;
      }
      var ae = document.activeElement;
      var onControl = ae && /^(BUTTON|INPUT|TEXTAREA|A|SELECT)$/.test(ae.tagName);
      if (state === 'READY' && (ev.code === 'ArrowLeft' || ev.code === 'ArrowRight')) {
        ev.preventDefault(); A.unlock();
        if (!ev.repeat) startHold(ev.code === 'ArrowLeft' ? -1 : 1, 'key', ev.code);
      } else if ((ev.code === 'Space' || ev.code === 'Enter') && !onControl) {
        if (state === 'READY') { ev.preventDefault(); A.unlock(); actGrab(); }
        else if (state === 'CARRY') { ev.preventDefault(); A.unlock(); onTap(); }
      }
    });
    window.addEventListener('keyup', function (ev) {
      if (ev.code === 'ArrowLeft' || ev.code === 'ArrowRight') endHold('key', ev.code);
    });

    document.addEventListener('pointerdown', function (ev) {
      /* 소리 버튼을 누르는 순간에는 컨텍스트를 만들지 않는다(소리 OFF → 미생성) */
      var t = ev.target;
      if (t && t.closest && t.closest('.mute-btn')) return;
      A.unlock();
    }, { passive: true });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (state === 'COUNTDOWN' || state === 'READY' || state === 'DESCEND' || state === 'CLOSE' || state === 'CARRY' || state === 'DROP' || state === 'RESOLVE') {
          suspendedFrom = state;
          state = 'SUSPENDED';
          drag.active = false; drag.pointerId = null; hold = null;
          show(suspendedOverlay);
        }
      } else if (state === 'SUSPENDED') {
        hide(suspendedOverlay);
        lastTs = 0;
        if (suspendedFrom === 'READY') {
          state = 'READY';
          targetX = clawX;
        } else {
          state = suspendedFrom || 'READY';
          if (state === 'CARRY') carryAcc = 0;
        }
        updateHud();
      }
    });
    window.addEventListener('resize', function () {
      setupCanvas();
      if (state !== 'HOME' && state !== 'RESULT' && state !== 'BOOT') drawPlay();
    });
  }

  /* ---------- 루프 ---------- */
  function update(dt) {
    if (state === 'COUNTDOWN') {
      updateCountdown(dt);
    } else if (state === 'READY') {
      var diff = targetX - clawX, maxStep = C.V_MOVE * dt;
      if (Math.abs(diff) <= maxStep) clawX = targetX; else clawX += (diff > 0 ? 1 : -1) * maxStep;
      clawX = E.clamp(clawX, C.CLAW_MIN_X, C.CLAW_MAX_X);
      if (hold) {
        hold.t += dt;
        if (hold.t > 0.25) {
          targetX = E.clamp(targetX + hold.dir * 60 * dt, C.CLAW_MIN_X, C.CLAW_MAX_X);
        }
      }
    } else if (state === 'DESCEND') {
      updateDescend(dt);
    } else if (state === 'CLOSE') {
      updateClose(dt);
    } else if (state === 'CARRY') {
      updateCarry(dt);
    } else if (state === 'DROP') {
      updateDrop(dt);
    } else if (state === 'RESOLVE') {
      updateResolve(dt);
    }
    if (state === 'COUNTDOWN' || state === 'READY' || state === 'DESCEND' || state === 'CLOSE' || state === 'CARRY' || state === 'DROP' || state === 'RESOLVE') {
      updateFx(dt);
      if (state !== 'COUNTDOWN' && run) updateHud();
    }
  }

  function frame(ts) {
    var dt = lastTs ? (ts - lastTs) / 1000 : 0;
    lastTs = ts;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.25) dt = 0.25;
    nowSec += dt;
    update(dt);
    if (state !== 'HOME' && state !== 'RESULT' && state !== 'BOOT') drawPlay();
    root.requestAnimationFrame(frame);
  }

  /* ---------- 부트 ---------- */
  function boot() {
    setupCanvas();
    var settings = St.getSettings();
    tutorialHint = !settings.tutorialSeen;
    A.setEnabled(settings.sound);

    var parsed = S.parseParams(location.search);
    if (parsed.incoming) {
      pendingIncoming = {
        from: parsed.incoming.from, target: parsed.incoming.target,
        caught: parsed.incoming.caught, mode: parsed.incoming.mode, seed: parsed.incoming.seed
      };
      St.setIncoming(pendingIncoming);
    } else if (!parsed.hasAnyChallenge) {
      var saved = St.getIncoming();
      if (saved) pendingIncoming = saved;
    }

    bind();
    state = 'HOME';
    showScreen('home');
    renderHome();
    root.requestAnimationFrame(frame);
  }

  /* ---------- QA 훅 (읽기 + 시간 건너뛰기 + 조작) ---------- */
  root.__ppopgi = {
    info: function () {
      var a = run ? run.attempt : null;
      return {
        state: state, mode: currentMode, suspendedFrom: suspendedFrom,
        countdownIdx: countdown.idx, countdownLabel: countdownText.textContent, countdownQuick: countdown.quick,
        reduceMotion: reduceMotion,
        claw: { x: clawX, cupY: cupY, targetX: targetX, strong: strongClaw },
        drag: { active: drag.active, pointerId: drag.pointerId },
        run: run ? {
          mode: run.mode, seed: run.seed, score: run.score, caught: run.caught, coinsUsed: run.coinsUsed, coinsLeft: run.coinsLeft,
          missStreak: run.missStreak, slipCount: run.slipCount, whiffCount: run.whiffCount, aliveCount: run.aliveCount,
          target: run.target, noises: run.noises.slice(), phase: run.phase, done: run.done,
          prizes: run.prizes.map(function (p) { return { id: p.id, cx: p.cx, cy: p.cy, r: p.r, pts: p.pts, alive: p.alive }; }),
          lastAttempt: run.lastAttempt
        } : null,
        attempt: a ? {
          index: a.index, xLock: a.xLock, strong: a.strong, empty: a.empty,
          targetId: a.target ? a.target.id : null, dx: a.dx, q: a.q, descTargetY: a.descTargetY,
          carry: a.carry ? { t: a.carry.t, T: a.carry.T, TL: a.carry.TL, TT: a.carry.TT, grip: a.carry.grip, k: a.carry.k, tapsUsed: a.carry.tapsUsed.slice(), tapLog: a.carry.tapLog.slice() } : null
        } : null,
        context: { mode: runContext.mode, seed: runContext.seed, target: runContext.target, from: runContext.from, hasIncoming: !!runContext.incoming },
        pendingIncoming: pendingIncoming,
        lastResult: lastResult ? {
          score: lastResult.result.score, caught: lastResult.result.caught, grade: lastResult.result.grade.name, gradeId: lastResult.result.grade.id,
          slipCount: lastResult.result.slipCount, whiffCount: lastResult.result.whiffCount, bestPrizeId: lastResult.result.bestPrizeId,
          bestPrizePts: lastResult.result.bestPrizePts, misses: lastResult.result.misses,
          mode: lastResult.mode, modeKey: lastResult.cfg.key, isNew: lastResult.isNew, first: lastResult.first, seed: lastResult.result.seed
        } : null,
        settings: St.getSettings(),
        storageOk: St.isPersistent(),
        audioCtx: A.hasContext(),
        audioEnabled: A.isEnabled(),
        tutorialHint: tutorialHint,
        playHintHidden: playHint.hidden,
        hud: { score: hudScore.textContent, coins: hudCoins.textContent, pips: hudPips.textContent, left: hudLeft.textContent, gripText: hudGripText.textContent, gripClass: hudGrip.className, pity: hudPity.textContent, pityClass: hudPity.className, status: hudStatus.textContent, target: hudTarget.hidden ? null : hudTarget.textContent },
        grabLabel: btnGrab.textContent, grabClass: btnGrab.className,
        adResultHidden: adResultBottom.hidden,
        adResultWrapH: adResultWrap ? adResultWrap.offsetHeight : 0,
        adHomeBottomH: adHomeBottom.offsetHeight,
        fx: { popups: popups.length, particles: particles.length }
      };
    },
    fastForward: function (sec) {
      var left = Math.max(0, +sec || 0);
      var guard = 0;
      var dtStep = 1 / 60;
      while (left > 0.000001 && guard++ < 60000) {
        var d = Math.min(dtStep, left);
        nowSec += d;
        update(d);
        left -= d;
        if (state === 'HOME' || state === 'RESULT' || state === 'SUSPENDED') break;
      }
      if (state !== 'HOME' && state !== 'RESULT' && state !== 'BOOT') drawPlay();
      return state;
    },
    startMode: function (mode) { startMode(mode); },
    retry: function () { if (state === 'RESULT') retry(); },
    goHome: function () { goHome(); },
    setClaw: function (x) {
      x = E.clamp(+x || 0, C.CLAW_MIN_X, C.CLAW_MAX_X);
      targetX = x; clawX = x;
      if (state === 'READY') { updateHud(); drawPlay(); }
      return clawX;
    },
    grab: function () { return actGrab(); },
    tap: function () { return onTap(); },
    drawCardToDataURL: function (data) {
      var cv = document.createElement('canvas');
      S.drawCard(cv, data);
      var url = cv.toDataURL('image/png');
      return { w: cv.width, h: cv.height, prefix: url.slice(0, 22), len: url.length };
    },
    setReduceMotionForTest: function (v) { reduceMotion = !!v; }
  };

  boot();
})(window);
