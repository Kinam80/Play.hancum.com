/* =====================================================================
   골목 제기왕 — 화면·입력·상태 머신·캔버스 렌더·공유 UI
   상태: BOOT → HOME → COUNTDOWN → PLAYING → (SUSPENDED) → RESULT
   입력: 화면 아무 곳이나 pointerdown(첫 손가락만) · Space/Enter
   ===================================================================== */
(function (root) {
  'use strict';
  var E = root.JegiEngine, A = root.JegiAudio, S = root.JegiShare, St = root.JegiStorage;
  var FONT = '"Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var COUNT_LABELS = ['3', '2', '1', '탁!'];

  function $(id) { return document.getElementById(id); }
  function show(el) { if (el) el.hidden = false; }
  function hide(el) { if (el) el.hidden = true; }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  /* ---------- 요소 ---------- */
  var app = $('app');
  var screenHome = $('screenHome'), screenPlay = $('screenPlay'), screenResult = $('screenResult');
  var btnMuteHome = $('btnMuteHome'), btnMuteResult = $('btnMuteResult');
  var btnMuteHomeEls = [btnMuteHome, btnMuteResult];
  var modeBasic = $('modeBasic'), modeChallenge = $('modeChallenge'), modeDaily = $('modeDaily');
  var bestBasic = $('bestBasic'), bestChallenge = $('bestChallenge'), bestDaily = $('bestDaily');
  var dailyDate = $('dailyDate'), streakBadge = $('streakBadge');
  var incomingBanner = $('incomingBanner'), incomingText = $('incomingText'), btnIncomingGo = $('btnIncomingGo');
  var btnHomeChallenge = $('btnHomeChallenge'), homeRankList = $('homeRankList');
  var nickInput = $('nickInput');
  var canvas = $('gameCanvas');
  var ctx = canvas.getContext('2d');
  var hudScore = $('hudScore'), hudCombo = $('hudCombo'), hudTimer = $('hudTimer'), hudBar = $('hudBar');
  var hudWind = $('hudWind'), hudPerfect = $('hudPerfect'), hudTarget = $('hudTarget');
  var practiceGuide = $('practiceGuide'), practiceCount = $('practiceCount'), btnSkipPractice = $('btnSkipPractice');
  var countdownOverlay = $('countdownOverlay'), countdownText = $('countdownText');
  var suspendedOverlay = $('suspendedOverlay'), ariaLive = $('ariaLive');
  var resBadge = $('resBadge'), resMode = $('resMode'), resCompare = $('resCompare');
  var resGrade = $('resGrade'), resScore = $('resScore'), resStats = $('resStats'), resBonus = $('resBonus'), resMeme = $('resMeme');
  var btnShare = $('btnShare'), btnSaveCard = $('btnSaveCard'), btnRetry = $('btnRetry'), btnMakeChallenge = $('btnMakeChallenge');
  var shareCaption = $('shareCaption'), resRankHead = $('resRankHead'), resRankList = $('resRankList'), btnResultHome = $('btnResultHome');
  var toastEl = $('toast'), challengeModal = $('challengeModal'), challengeDesc = $('challengeDesc');
  var challengeLink = $('challengeLink'), btnCopyChallenge = $('btnCopyChallenge'), btnCloseModal = $('btnCloseModal');

  /* ---------- 상태 ---------- */
  var state = 'BOOT';
  var currentMode = 'basic';
  var run = null;
  var runContext = { mode: 'basic', seed: 0, target: null, incoming: null, from: '' };
  var pendingIncoming = null;
  var lastResult = null;
  var countdown = { idx: 0, t: 0 };
  var countdownLabel = '3';
  var countIn = 0;
  var suspendedFrom = null;
  var pointerLock = null;
  var shake = 0;
  var shoeAnim = 0;
  var parts = [];
  var nowSec = 0;
  var lastTs = 0;
  var toastTimer = null;
  var reduceMotion = false;
  try { reduceMotion = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { reduceMotion = false; }

  /* ---------- 캔버스 준비 ---------- */
  var DPR = 1;
  var bgCanvas = document.createElement('canvas');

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

  function setupCanvas() {
    DPR = Math.min(root.devicePixelRatio || 1, 2);
    canvas.width = Math.round(390 * DPR);
    canvas.height = Math.round(844 * DPR);
    bgCanvas.width = canvas.width;
    bgCanvas.height = canvas.height;
    drawBackground(bgCanvas.getContext('2d'));
  }

  /* 겨울 골목 배경 — 한지 하늘 · 문방구 담벼락 · 눈 — 1회만 그려 캐시 */
  function drawBackground(c) {
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    var sky = c.createLinearGradient(0, 0, 0, 500);
    sky.addColorStop(0, '#F8F1E0');
    sky.addColorStop(0.55, '#EFE3C8');
    sky.addColorStop(1, '#E2D1AC');
    c.fillStyle = sky;
    c.fillRect(0, 0, 390, 844);

    /* 겨울 해 */
    c.fillStyle = 'rgba(255,248,230,.92)';
    c.beginPath(); c.arc(316, 132, 44, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(178,140,70,.35)'; c.lineWidth = 2.5; c.stroke();

    /* 눈송이 */
    var rnd = E.mulberry32(4242);
    c.fillStyle = 'rgba(255,255,255,.85)';
    for (var i = 0; i < 46; i++) {
      var x = rnd() * 390, y = 84 + rnd() * 360, rad = 1.2 + rnd() * 2.2;
      c.beginPath(); c.arc(x, y, rad, 0, Math.PI * 2); c.fill();
    }

    /* 먼 지붕 실루엣 */
    c.fillStyle = 'rgba(107,92,73,.30)';
    c.beginPath();
    c.moveTo(0, 470); c.lineTo(0, 422);
    c.quadraticCurveTo(40, 406, 74, 386);
    c.quadraticCurveTo(108, 406, 148, 422);
    c.lineTo(148, 470); c.closePath(); c.fill();
    c.beginPath();
    c.moveTo(250, 470); c.lineTo(250, 430);
    c.quadraticCurveTo(292, 414, 328, 394);
    c.quadraticCurveTo(360, 414, 390, 426);
    c.lineTo(390, 470); c.closePath(); c.fill();
    c.fillRect(150, 432, 98, 38);
    c.strokeStyle = 'rgba(42,33,24,.35)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(0, 426); c.quadraticCurveTo(40, 410, 74, 390); c.quadraticCurveTo(108, 410, 148, 426); c.stroke();
    c.beginPath(); c.moveTo(250, 434); c.quadraticCurveTo(292, 418, 328, 398); c.quadraticCurveTo(360, 416, 390, 428); c.stroke();

    /* 담벼락 */
    c.fillStyle = '#E9DBBE'; c.fillRect(0, 470, 390, 336);
    c.fillStyle = '#8A7457'; c.fillRect(0, 460, 390, 14);
    c.strokeStyle = '#2A2118'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, 460); c.lineTo(390, 460); c.stroke();
    c.strokeStyle = 'rgba(120,95,60,.20)'; c.lineWidth = 1.5;
    for (var row = 0; row < 10; row++) {
      var yy = 492 + row * 34;
      c.beginPath(); c.moveTo(0, yy); c.lineTo(390, yy); c.stroke();
      var off = (row % 2) ? 0 : 31;
      for (var xx = off; xx < 390; xx += 62) {
        c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx, yy + 34); c.stroke();
      }
    }

    /* 문방구 간판 + 어닝 */
    c.save();
    c.translate(90, 512);
    c.rotate(-0.02);
    c.fillStyle = '#2A2118'; rrC(c, -62, -22, 132, 52, 8); c.fill();
    c.fillStyle = '#C6523D'; rrC(c, -59, -19, 126, 46, 6); c.fill();
    c.fillStyle = '#FFF8E6'; c.font = '900 28px ' + FONT;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('문방구', 2, 5);
    c.fillStyle = '#2A2118';
    c.beginPath(); c.arc(-47, 1, 2.5, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(55, 1, 2.5, 0, Math.PI * 2); c.fill();
    c.restore();
    for (var a = 0; a < 8; a++) {
      c.fillStyle = (a % 2) ? '#F3E7CB' : '#C6523D';
      c.fillRect(26 + a * 16, 540, 16, 20);
    }
    c.strokeStyle = '#2A2118'; c.lineWidth = 2.5; c.strokeRect(26, 540, 128, 20);

    /* 담벼락 포스터 */
    c.save();
    c.translate(320, 528);
    c.rotate(0.03);
    c.fillStyle = '#FFF8E6'; c.fillRect(-32, -34, 64, 76);
    c.strokeStyle = 'rgba(42,33,24,.55)'; c.lineWidth = 2; c.strokeRect(-32, -34, 64, 76);
    c.fillStyle = '#2F6B4F'; c.font = '900 22px ' + FONT;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('제기', 0, -10);
    c.strokeStyle = '#D2452F'; c.lineWidth = 2.5;
    c.beginPath(); c.arc(0, 17, 11, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(0, 17, 4, 0, Math.PI * 2); c.stroke();
    c.restore();

    /* 지면 */
    c.fillStyle = '#B9A88B'; c.fillRect(0, 806, 390, 38);
    c.fillStyle = '#2A2118'; c.fillRect(0, 804, 390, 4);
    c.fillStyle = 'rgba(255,250,238,.65)';
    c.beginPath(); c.ellipse(70, 826, 46, 7, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(304, 829, 54, 7, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(196, 837, 42, 5, 0, 0, Math.PI * 2); c.fill();
  }

  /* ---------- 각 존 ---------- */
  function drawZones(c) {
    c.fillStyle = 'rgba(47,107,79,0.10)';
    c.fillRect(141, 560, 108, 240);
    c.strokeStyle = 'rgba(47,107,79,0.62)'; c.lineWidth = 2; c.setLineDash([8, 7]);
    c.strokeRect(142, 561, 106, 238);
    c.setLineDash([]);
    c.fillStyle = 'rgba(226,169,59,0.24)';
    c.fillRect(177, 560, 36, 240);
    c.strokeStyle = 'rgba(176,122,18,0.95)'; c.lineWidth = 2.5;
    c.strokeRect(178, 561, 34, 238);
    c.font = '900 10px ' + FONT; c.textBaseline = 'alphabetic';
    c.textAlign = 'center'; c.fillStyle = '#8A5E10';
    c.fillText('PERFECT', 195, 576);
    c.textAlign = 'left'; c.fillStyle = 'rgba(47,107,79,0.95)';
    c.font = '900 10px ' + FONT;
    c.fillText('KICK ZONE', 146, 597);
  }

  function drawLandingGuide(c, run) {
    var sh = run.shuttle;
    if (!sh.active) return;
    var sm = E.speedMul(run.combo);
    var g = E.GRAVITY_BASE * sm * sm;
    var pred = E.landXFor(sh.x, sh.y, sh.vy, sh.vx, g);
    if (!pred) return;
    var lx = pred.x;
    var inZone = lx >= 141 && lx <= 249;
    var isPerf = lx >= 177 && lx <= 213;
    c.save();
    c.strokeStyle = isPerf ? 'rgba(176,122,18,0.60)' : (inZone ? 'rgba(47,107,79,0.55)' : 'rgba(210,69,47,0.70)');
    c.lineWidth = 2; c.setLineDash([4, 7]);
    c.beginPath(); c.moveTo(lx, Math.max(110, sh.y + 24)); c.lineTo(lx, 746); c.stroke();
    c.setLineDash([]);
    c.beginPath(); c.ellipse(lx, 750, 12, 4.5, 0, 0, Math.PI * 2);
    c.fillStyle = isPerf ? 'rgba(226,169,59,.6)' : (inZone ? 'rgba(47,107,79,.35)' : 'rgba(210,69,47,.45)');
    c.fill();
    c.restore();
  }

  /* ---------- 신발 ---------- */
  function drawShoe(c, anim) {
    c.save();
    var lift = anim * 14;
    c.translate(195, 806 - lift);
    c.rotate(-anim * 0.10);
    c.translate(-195, -806);
    /* 밑창 */
    c.fillStyle = '#2A2118';
    rrC(c, 138, 790, 114, 16, 7); c.fill();
    c.fillStyle = '#FFF8E6';
    rrC(c, 143, 789, 104, 7, 3); c.fill();
    /* 갑피 */
    c.beginPath();
    c.moveTo(148, 791);
    c.quadraticCurveTo(139, 762, 156, 753);
    c.lineTo(178, 749);
    c.quadraticCurveTo(187, 759, 201, 761);
    c.quadraticCurveTo(225, 765, 248, 783);
    c.quadraticCurveTo(254, 789, 248, 793);
    c.lineTo(148, 793);
    c.closePath();
    c.fillStyle = '#FFF8E6'; c.fill();
    c.strokeStyle = '#2A2118'; c.lineWidth = 3.5; c.lineJoin = 'round'; c.stroke();
    /* 앞코 선 (신발 안쪽) */
    c.beginPath(); c.moveTo(222, 786); c.quadraticCurveTo(236, 787, 246, 792);
    c.strokeStyle = '#2A2118'; c.lineWidth = 3; c.lineCap = 'round'; c.stroke();
    /* 단청 줄무늬 */
    c.lineCap = 'round';
    c.strokeStyle = '#D2452F'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(174, 760); c.lineTo(196, 785); c.stroke();
    c.strokeStyle = '#2F6B4F';
    c.beginPath(); c.moveTo(187, 756); c.lineTo(210, 783); c.stroke();
    /* 끈 */
    c.strokeStyle = '#2A2118'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(200, 765); c.lineTo(212, 761); c.moveTo(208, 772); c.lineTo(221, 768); c.stroke();
    /* 깃 라인 */
    c.beginPath(); c.moveTo(160, 755); c.lineTo(178, 751);
    c.strokeStyle = '#2A2118'; c.lineWidth = 3; c.stroke();
    c.restore();
  }

  /* ---------- 제기 (엽전 + 한지 끈) ---------- */
  var STRIPS = [
    { a: -0.55, len: 36, col: '#D2452F' },
    { a: -0.28, len: 44, col: '#2F6B4F' },
    { a: 0.0, len: 50, col: '#E2A93B' },
    { a: 0.28, len: 44, col: '#D2452F' },
    { a: 0.55, len: 36, col: '#2F6B4F' }
  ];
  function drawJegi(c, x, y, t, vx, vy) {
    c.save();
    c.translate(x, y);
    var tilt = Math.max(-0.35, Math.min(0.35, vx / 320)) + Math.sin(t * 3) * 0.04;
    c.rotate(tilt);
    var k = vy < 0 ? Math.max(0.18, 1 + vy / 1000) : 1;
    for (var i = 0; i < STRIPS.length; i++) {
      var s = STRIPS[i];
      var wave = Math.sin(t * 13 + i * 1.7) * 5;
      var ex = Math.sin(s.a) * s.len + wave;
      var ey = -Math.cos(s.a) * s.len * k;
      var mx = Math.sin(s.a) * s.len * 0.5 + wave * 0.3;
      var my = -Math.cos(s.a) * s.len * 0.55 * k;
      c.lineCap = 'round';
      c.strokeStyle = '#2A2118'; c.lineWidth = 9;
      c.beginPath(); c.moveTo(0, -10); c.quadraticCurveTo(mx, my, ex, ey); c.stroke();
      c.strokeStyle = s.col; c.lineWidth = 5.5;
      c.beginPath(); c.moveTo(0, -10); c.quadraticCurveTo(mx, my, ex, ey); c.stroke();
    }
    /* 엽전 동전 */
    c.beginPath(); c.arc(0, 2, 18, 0, Math.PI * 2);
    c.fillStyle = '#E2A93B'; c.fill();
    c.strokeStyle = '#2A2118'; c.lineWidth = 3.5; c.stroke();
    c.beginPath(); c.arc(0, 2, 12, 0, Math.PI * 2);
    c.strokeStyle = 'rgba(42,33,24,.45)'; c.lineWidth = 2; c.stroke();
    c.fillStyle = '#2A2118';
    c.fillRect(-4.5, -2.5, 9, 9);
    c.beginPath(); c.arc(-5, -4, 5, Math.PI * 0.9, Math.PI * 1.6);
    c.strokeStyle = 'rgba(255,248,230,.85)'; c.lineWidth = 2.5; c.lineCap = 'round'; c.stroke();
    c.restore();
  }

  /* ---------- 파티클·플로터 ---------- */
  function addText(x, y, text, color, size) {
    if (parts.length > 90) parts.shift();
    parts.push({ kind: 'text', x: x, y: y, vx: 0, vy: -54, life: 0.85, max: 0.85, text: text, color: color, size: size || 24 });
  }
  function addDust(x, y, n, color) {
    for (var i = 0; i < n; i++) {
      if (parts.length > 90) parts.shift();
      var ang = Math.PI + Math.random() * Math.PI;
      var sp = 60 + Math.random() * 120;
      parts.push({
        kind: 'dot', x: x + (Math.random() - 0.5) * 16, y: y + (Math.random() - 0.5) * 8,
        vx: Math.cos(ang) * sp * 0.6, vy: Math.sin(ang) * sp * 0.5 - 40,
        life: 0.35 + Math.random() * 0.25, max: 0.6, size: 1.8 + Math.random() * 2.4, color: color
      });
    }
  }
  function addRing(x, y, color) {
    if (parts.length > 90) parts.shift();
    parts.push({ kind: 'ring', x: x, y: y, life: 0.36, max: 0.36, color: color });
  }
  function drawParts(c, dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.x += (p.vx || 0) * dt;
      p.y += (p.vy || 0) * dt;
      if (p.kind === 'dot') p.vy = (p.vy || 0) + 420 * dt;
      var k = Math.max(0, Math.min(1, p.life / p.max));
      c.save();
      if (p.kind === 'text') {
        c.globalAlpha = Math.min(1, k * 1.8);
        c.font = '900 ' + p.size + 'px ' + FONT;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.lineWidth = 5; c.strokeStyle = 'rgba(255,248,230,.92)';
        c.strokeText(p.text, p.x, p.y);
        c.fillStyle = p.color; c.fillText(p.text, p.x, p.y);
      } else if (p.kind === 'ring') {
        var rad = 14 + (1 - k) * 46;
        c.globalAlpha = k;
        c.strokeStyle = p.color; c.lineWidth = 6 * k + 1.5;
        c.beginPath(); c.arc(p.x, p.y, rad, 0, Math.PI * 2); c.stroke();
      } else {
        c.globalAlpha = k;
        c.fillStyle = p.color;
        c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI * 2); c.fill();
      }
      c.restore();
    }
  }

  /* ---------- 그리기 ---------- */
  function drawPlay(dt) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#B9A88B';
    ctx.fillRect(0, 0, 390, 844);
    ctx.save();
    if (shake > 0) {
      ctx.translate((Math.random() - 0.5) * 10 * shake, (Math.random() - 0.5) * 10 * shake);
      shake = Math.max(0, shake - dt * 2.2);
    }
    ctx.drawImage(bgCanvas, 0, 0, 390, 844);
    drawZones(ctx);
    if (run) {
      if (run.shuttle.active) drawLandingGuide(ctx, run);
      if (shoeAnim > 0) shoeAnim = Math.max(0, shoeAnim - dt * 7);
      drawShoe(ctx, shoeAnim);
      if (run.shuttle.active) drawJegi(ctx, run.shuttle.x, run.shuttle.y, nowSec, run.shuttle.vx, run.shuttle.vy);
      if (run.practice && run.shuttle.active && run.shuttle.vy > 0 &&
          run.shuttle.y >= 560 && run.shuttle.y <= 800 && Math.abs(run.shuttle.x - 195) <= 54) {
        var pulse = 0.5 + 0.5 * Math.sin(nowSec * 18);
        ctx.save();
        ctx.strokeStyle = 'rgba(210,69,47,' + (0.5 + 0.4 * pulse).toFixed(3) + ')';
        ctx.lineWidth = 5 + pulse * 2;
        rrC(ctx, 139 - pulse * 4, 558 - pulse * 4, 112 + pulse * 8, 244, 16); ctx.stroke();
        ctx.fillStyle = '#D2452F'; ctx.font = '900 30px ' + FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        ctx.fillText('탭!', 195, 542);
        ctx.restore();
      }
    }
    drawParts(ctx, dt || 0);
    ctx.restore();
  }

  /* ---------- HUD ---------- */
  function fmtClock(sec) {
    sec = Math.max(0, sec);
    var s = Math.ceil(sec);
    return Math.floor(s / 60) + ':' + pad2(s % 60);
  }
  function fmtClockFloor(sec) {
    sec = Math.max(0, sec);
    var s = Math.floor(sec);
    return Math.floor(s / 60) + ':' + pad2(s % 60);
  }
  function updateHud() {
    if (!run) return;
    var r = run;
    hudScore.textContent = String(r.score);
    if (r.practice) {
      hudCombo.textContent = '연습 중';
      hudCombo.classList.remove('hot');
      hudTimer.textContent = '연습';
      hudBar.style.width = '0%';
      hudBar.parentNode.style.visibility = 'visible';
      hudPerfect.textContent = 'PERFECT 0';
      hudTarget.hidden = true;
    } else {
      hudCombo.textContent = (r.combo >= 5 ? '🔥 ' : '') + '콤보 ' + r.combo;
      hudCombo.classList.toggle('hot', r.combo >= 5);
      if (r.cfg.durationSec != null) {
        hudTimer.textContent = fmtClock(r.remaining);
        var pct = Math.max(0, Math.min(100, (r.remaining / r.cfg.durationSec) * 100));
        hudBar.style.width = pct.toFixed(1) + '%';
        hudBar.parentNode.style.visibility = 'visible';
      } else {
        hudTimer.textContent = fmtClockFloor(r.elapsed);
        hudBar.style.width = '100%';
        hudBar.parentNode.style.visibility = 'hidden';
      }
      hudPerfect.textContent = 'PERFECT ' + r.perfects;
      if (r.target != null) { hudTarget.hidden = false; hudTarget.textContent = '목표 ' + r.target; }
      else hudTarget.hidden = true;
    }
    var w = r.wind || 0;
    var mag = Math.abs(w);
    if (mag < 1) hudWind.textContent = '바람 없음';
    else {
      var str = mag < 20 ? '약' : (mag < 40 ? '중' : '강');
      hudWind.textContent = w > 0 ? '바람 → ' + str : '← 바람 ' + str;
    }
  }

  /* ---------- 사운드·진동 ---------- */
  function vibrate(pattern) {
    if (!St.getSettings().haptic) return;
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch (e) { /* ignore */ }
  }
  function live(msg) { ariaLive.textContent = msg; }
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

  /* ---------- 이벤트 처리 ---------- */
  function handleEvents(r) {
    var evs = E.drainEvents(r);
    for (var i = 0; i < evs.length; i++) {
      var ev = evs[i];
      if (ev.type === 'kick') {
        shoeAnim = 1;
        if (ev.perfect) A.perfect(); else A.kick();
        if (!reduceMotion) {
          if (ev.perfect) { addRing(ev.x, ev.y, '#E2A93B'); addDust(ev.x, ev.y + 12, 8, '#E2A93B'); }
          else addDust(ev.x, ev.y + 12, 6, '#FFF8E6');
        }
        if (ev.practice) {
          addText(ev.x, ev.y - 30, ev.perfect ? 'PERFECT!' : '좋아!', ev.perfect ? '#B07A12' : '#2F6B4F', 26);
          if (practiceCount) practiceCount.textContent = String(ev.practiceKicks);
          live('연습 ' + ev.practiceKicks + ' / ' + E.PRACTICE_KICKS + ' — ' + (ev.perfect ? 'PERFECT' : '좋아요'));
        } else {
          if (ev.perfect) addText(ev.x, ev.y - 50, 'PERFECT', '#B07A12', 28);
          addText(ev.x + 18, ev.y - 18, '+' + ev.gain, ev.perfect ? '#B07A12' : '#2A2118', 24);
          live((ev.perfect ? 'PERFECT ' : '') + '+' + ev.gain + '점, 콤보 ' + ev.combo);
        }
        vibrate(10);
      } else if (ev.type === 'whiff') {
        A.whiff();
        if (!reduceMotion) shake = Math.max(shake, 0.14);
        addText(195, 688, '헛발!', '#D2452F', 34);
        live('헛발! 콤보 초기화');
      } else if (ev.type === 'miss') {
        A.miss();
        vibrate([15, 30, 15]);
        if (!reduceMotion) { shake = Math.max(shake, 0.3); addDust(ev.x, 786, 10, '#8A7457'); }
        addText(ev.x, 740, '앗!', '#D2452F', 36);
        live(ev.practice ? '앗! 다시 내려와요' : '놓침! ' + ev.misses + '번째');
      } else if (ev.type === 'practiceDone') {
        finishPractice();
        return;
      }
    }
  }

  /* ---------- 상태 전이 ---------- */
  function showScreen(name) {
    app.setAttribute('data-screen', name);
    screenHome.hidden = name !== 'home';
    screenPlay.hidden = name !== 'play';
    screenResult.hidden = name !== 'result';
  }

  function beginPractice(mode, incoming) {
    currentMode = mode;
    runContext = { mode: mode, seed: 0, target: null, incoming: incoming || null, from: incoming ? incoming.from : '' };
    run = E.createRun({ mode: 'basic', seed: E.randomSeed(), practice: true });
    parts = []; shake = 0; shoeAnim = 0; countIn = 0;
    state = 'PLAYING';
    showScreen('play');
    hide(countdownOverlay); hide(suspendedOverlay);
    practiceCount.textContent = '0';
    show(practiceGuide);
    updateHud();
    drawPlay(0);
    live('연습 첫 킥 — 제기가 신발 위로 내려오면 탭!');
  }

  function finishPractice() {
    St.setTutorialDone();
    hide(practiceGuide);
    var mode = runContext.mode, inc = runContext.incoming;
    live('연습 끝! 진짜 한 판 시작');
    beginRun(mode, inc);
  }

  function beginRun(mode, incoming) {
    currentMode = mode;
    var seed;
    if (incoming && typeof incoming.seed === 'number') seed = incoming.seed;
    else if (mode === 'daily') seed = E.kstSeed();
    else seed = E.randomSeed();
    var target = incoming ? incoming.target : null;
    run = E.createRun({ mode: mode, seed: seed, target: target });
    runContext = { mode: mode, seed: seed, target: target, incoming: incoming || null, from: incoming ? incoming.from : '' };
    parts = []; shake = 0; shoeAnim = 0;
    showScreen('play');
    hide(practiceGuide);
    startCountdown();
  }

  function startCountdown() {
    state = 'COUNTDOWN';
    countdown.idx = 0; countdown.t = 0;
    countdownLabel = COUNT_LABELS[0];
    countdownOverlay.classList.remove('resume');
    countdownText.textContent = countdownLabel;
    restartAnim(countdownText);
    show(countdownOverlay);
    hide(suspendedOverlay);
    A.tick();
    updateHud();
    drawPlay(0);
  }
  function restartAnim(el) {
    try { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } catch (e) { /* ignore */ }
  }
  function updateCountdown(dt) {
    countdown.t += dt;
    var dur = countdown.idx >= 3 ? 0.3 : 0.6;
    if (countdown.t >= dur) {
      countdown.t -= dur;
      countdown.idx++;
      if (countdown.idx > 3) {
        hide(countdownOverlay);
        state = 'PLAYING';
        countIn = 0;
        live('시작! 제기가 내려오면 탭!');
        return;
      }
      countdownLabel = COUNT_LABELS[countdown.idx];
      countdownText.textContent = countdownLabel;
      restartAnim(countdownText);
      A.tick();
    }
  }

  function startMode(mode) {
    if (!E.MODES[mode]) mode = 'basic';
    A.unlock();
    var inc = null;
    if (pendingIncoming && pendingIncoming.mode === mode) inc = pendingIncoming;
    if (inc) { St.clearIncoming(); pendingIncoming = null; }
    if (!St.isTutorialDone()) beginPractice(mode, inc);
    else beginRun(mode, inc);
  }

  function retry() {
    var ctx0 = runContext;
    var mode = ctx0.mode, inc = ctx0.incoming;
    var seed;
    if (inc) seed = inc.seed;
    else if (mode === 'daily') seed = E.kstSeed();
    else seed = E.randomSeed();
    var target = inc ? inc.target : null;
    currentMode = mode;
    run = E.createRun({ mode: mode, seed: seed, target: target });
    runContext = { mode: mode, seed: seed, target: target, incoming: inc || null, from: inc ? inc.from : '' };
    parts = []; shake = 0; shoeAnim = 0;
    showScreen('play');
    hide(practiceGuide);
    startCountdown();
  }

  function doTap() {
    if (state !== 'PLAYING' || !run || run.over) return;
    E.tap(run);
    handleEvents(run);
    if (!run) return;
    updateHud();
  }

  function endRun() {
    if (!run || !run.over) return;
    var res = E.finish(run);
    var mode = run.mode;
    var settings = St.getSettings();
    var bestSave = St.saveBest(mode, res);
    St.addRank(mode, { score: res.score, kicks: res.kicks, maxCombo: res.maxCombo, at: res.at, name: settings.nickname });
    var today = E.kstDateStr();
    St.recordPlay(today, E.dayBefore(today));
    lastResult = {
      result: res, mode: mode, isNew: bestSave.isNew, prev: bestSave.prev,
      best: bestSave.best, incoming: runContext.incoming, from: runContext.from, target: runContext.target
    };
    state = 'RESULT';
    A.result();
    hide(countdownOverlay); hide(suspendedOverlay); hide(practiceGuide);
    renderResult();
    showScreen('result');

    // 🏆 랭킹 (ranking.js) — jegi · 한 판 점수
    try {
      if (window.PlayRanking && res.score > 0) {
        PlayRanking.result('jegi', res.score, { before: document.querySelector('#screenResult .res-grid') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }

  function goHome() {
    state = 'HOME';
    run = null;
    lastResult = null;
    hide(countdownOverlay); hide(practiceGuide); hide(suspendedOverlay); hide(challengeModal);
    showScreen('home');
    renderHome();
  }

  /* ---------- 홈 렌더 ---------- */
  function fmtMD(ts) {
    var p = E.kstParts(ts ? new Date(ts) : new Date());
    return pad2(p.m) + '.' + pad2(p.day);
  }
  function fmtDateShort(d) {
    var p = E.kstParts(d || new Date());
    return pad2(p.m) + '.' + pad2(p.day) + ' (' + DOW[p.dow] + ')';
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
      empty.textContent = '아직 기록이 없어요 — 첫 제기를 차 보세요!';
      ol.appendChild(empty);
      return;
    }
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var li = document.createElement('li');
      var num = document.createElement('span'); num.className = 'rp-no'; num.textContent = (i + 1) + '.';
      var sc = document.createElement('b'); sc.textContent = it.score + '점';
      li.appendChild(num); li.appendChild(sc);
      li.appendChild(document.createTextNode(' · ' + it.kicks + '개 · ' + fmtMD(it.at) + ' · ' + (it.name ? it.name : '나')));
      if (withMode && it.mode) {
        var sp = document.createElement('span'); sp.className = 'rp-mode';
        sp.textContent = E.MODES[it.mode].short;
        li.appendChild(sp);
      }
      ol.appendChild(li);
    }
  }

  function fillHomeRank() {
    var all = [];
    for (var m in E.MODES) {
      if (!Object.prototype.hasOwnProperty.call(E.MODES, m)) continue;
      var list = St.getRank(m);
      for (var i = 0; i < list.length; i++) {
        var it = list[i];
        all.push({ score: it.score, kicks: it.kicks, maxCombo: it.maxCombo, at: it.at, name: it.name, mode: m });
      }
    }
    all.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (b.kicks !== a.kicks) return b.kicks - a.kicks;
      return b.maxCombo - a.maxCombo;
    });
    fillRankList(homeRankList, all.slice(0, 3), true);
  }

  function syncMuteButtons() {
    var on = St.getSettings().sound;
    for (var i = 0; i < btnMuteHomeEls.length; i++) {
      var b = btnMuteHomeEls[i];
      if (!b) continue;
      b.textContent = on ? '🔊' : '🔇';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function renderHome() {
    var settings = St.getSettings();
    var bB = St.getBest('basic'), bC = St.getBest('challenge'), bD = St.getBest('daily');
    bestBasic.textContent = bB ? '최고 ' + bB.score + '점' : '최고 —';
    bestChallenge.textContent = bC ? '최고 ' + bC.score + '점 · 콤보 ' + bC.maxCombo : '최고 —';
    bestDaily.textContent = bD ? '오늘 최고 ' + bD.score + '점' : '오늘 최고 —';
    dailyDate.textContent = fmtDateShort(new Date());

    if (pendingIncoming) {
      var pi = pendingIncoming;
      incomingText.textContent = (pi.from ? pi.from + ' 님의' : '친구의') + ' 기록 ' + pi.target + '점 (' + pi.kicks + '개) — 넘어 보세요!';
      btnIncomingGo.textContent = E.MODES[pi.mode].short + ' 도전';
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
    if (document.activeElement !== nickInput) nickInput.value = settings.nickname || '';
    syncMuteButtons();
  }

  /* ---------- 결과 렌더 ---------- */
  function renderResult() {
    var L = lastResult;
    if (!L) return;
    var r = L.result, cfg = E.MODES[L.mode];
    resBadge.hidden = !L.isNew;
    resMode.textContent = cfg.label;
    resGrade.textContent = '「 ' + r.grade.label + ' 」';
    resScore.textContent = String(r.score);
    resStats.textContent = r.kicks + '개 · 최고 콤보 ' + r.maxCombo + ' · PERFECT ' + r.perfects + ' · 놓침 ' + r.misses;
    if (r.bonus > 0) {
      resBonus.textContent = '무실점 클리어 보너스 +' + r.bonus;
      show(resBonus);
    } else {
      hide(resBonus);
    }
    resMeme.textContent = '"' + r.grade.meme + '"';

    var inc = L.incoming;
    if (inc && inc.mode === L.mode) {
      resCompare.textContent = S.compareText({ fromName: inc.from, target: inc.target, score: r.score });
      resCompare.className = 'res-compare ' + (r.score > inc.target ? 'win' : (r.score < inc.target ? 'lose' : 'tie'));
      show(resCompare);
    } else {
      hide(resCompare);
    }

    var best = St.getBest(L.mode) || L.best || r;
    shareCaption.textContent = '보낼 기록: 최고 ' + best.score + '점' + (L.mode === 'challenge' ? ' · 최고 콤보 ' + best.maxCombo : '');
    resRankHead.textContent = '이 브라우저 기록 (' + cfg.short + ')';
    fillRankList(resRankList, St.getRank(L.mode).slice(0, 5), false);
    syncMuteButtons();
  }

  /* ---------- 카드 · 공유 · 도전장 ---------- */
  function makeCardBlob(rec, opts) {
    var canvasEl = document.createElement('canvas');
    var g = E.grade(rec.score);
    var data = {
      score: rec.score, kicks: rec.kicks, maxCombo: rec.maxCombo, perfects: rec.perfects || 0,
      gradeLabel: g.label, meme: g.meme, modeLabel: E.MODES[opts.mode].label,
      dateStr: fmtDateDot(new Date(rec.at || Date.now())),
      name: St.getSettings().nickname || '',
      victory: opts.victory || null, story: false
    };
    S.drawCard(canvasEl, data);
    return S.cardBlob(canvasEl);
  }

  function onShareClick() {
    if (!lastResult) return;
    var L = lastResult, mode = L.mode, settings = St.getSettings();
    var best = St.getBest(mode) || L.best || L.result;
    var url = S.buildChallengeUrl({
      mode: mode, seed: L.result.seed, score: best.score, kicks: best.kicks,
      maxCombo: best.maxCombo, name: settings.nickname
    });
    var g = E.grade(best.score);
    var inc = L.incoming;
    var victory = !!(inc && inc.mode === mode && best.score > inc.target);
    var text = victory
      ? S.buildVictoryText({ fromName: inc.from || '친구', target: inc.target, score: best.score, maxCombo: best.maxCombo, gradeLabel: g.label, url: url })
      : S.buildShareText({ modeLabel: E.MODES[mode].label, score: best.score, kicks: best.kicks, maxCombo: best.maxCombo, gradeLabel: g.label, meme: g.meme, url: url });
    var filename = 'jegi-card-' + dateCompact(new Date()) + '.png';
    var cardDone = makeCardBlob({ score: best.score, kicks: best.kicks, maxCombo: best.maxCombo, perfects: best.perfects, at: best.at || Date.now() }, {
      mode: mode, victory: victory ? { fromName: inc.from || '친구', target: inc.target } : null
    }).catch(function () { return null; });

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
            ? navigator.share({ files: [file], text: text, title: '골목 제기왕' })
            : navigator.share({ title: '골목 제기왕', text: text });
          if (p && p.then) {
            p.then(function () {
              /* 파일 공유를 지원하지 않는 기기에서는 카드 PNG도 함께 저장 */
              if (!useFile && blob) downloadBlob(blob, filename);
            }, function (e) {
              if (e && e.name === 'AbortError') return;   /* 사용자가 공유 시트를 닫음 */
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
    makeCardBlob(r, { mode: lastResult.mode, victory: null }).then(function (blob) {
      downloadBlob(blob, 'jegi-result-' + dateCompact(new Date()) + '.png');
      toast('결과 카드 PNG를 저장했어요');
    }, function () {
      toast('카드 저장에 실패했어요 — 화면을 길게 눌러 캡처해 주세요');
    });
  }

  function openChallengeModal(desc, url, text) {
    challengeDesc.textContent = desc;
    challengeLink.value = text || url;
    show(challengeModal);
  }

  function buildBestChallenge(mode, seed, best, settings) {
    var url = S.buildChallengeUrl({
      mode: mode, seed: seed, score: best.score, kicks: best.kicks,
      maxCombo: best.maxCombo, name: settings.nickname
    });
    var g = E.grade(best.score);
    var text = S.buildShareText({
      modeLabel: E.MODES[mode].label, score: best.score, kicks: best.kicks,
      maxCombo: best.maxCombo, gradeLabel: g.label, meme: g.meme, url: url
    });
    return { url: url, text: text, grade: g };
  }

  function onMakeChallenge() {
    if (!lastResult) return;
    var L = lastResult, mode = L.mode, settings = St.getSettings();
    var best = St.getBest(mode) || L.best || L.result;
    var b = buildBestChallenge(mode, L.result.seed, best, settings);
    var desc = (L.incoming && L.incoming.mode === mode && L.incoming.from)
      ? '「' + L.incoming.from + ' 님에게 역도전」 내 최고 ' + best.score + '점 — 같은 바람으로 다시 붙어 보라고 보내세요.'
      : '친구가 같은 바람으로 도전해요. 내 최고 ' + best.score + '점을 넘어 보라고 보내세요.';
    openChallengeModal(desc, b.url, b.text);
  }

  function onHomeChallenge() {
    var picks = [];
    var ids = ['basic', 'challenge', 'daily'];
    for (var i = 0; i < ids.length; i++) {
      var b = St.getBest(ids[i]);
      if (b) picks.push({ mode: ids[i], best: b });
    }
    if (!picks.length) { toast('먼저 한 판 차고 도전장을 만들어요!'); return; }
    picks.sort(function (x, y) { return y.best.score - x.best.score; });
    var top = picks[0];
    var settings = St.getSettings();
    var bld = buildBestChallenge(top.mode, E.randomSeed(), top.best, settings);
    openChallengeModal('친구가 같은 바람으로 도전해요. 내 최고 ' + top.best.score + '점(' + E.MODES[top.mode].short + ')을 넘어 보라고 보내세요.', bld.url, bld.text);
  }

  /* ---------- 입력 ---------- */
  function onMuteClick() {
    var s = St.getSettings();
    var next = !s.sound;
    St.setSettings({ sound: next });
    A.setEnabled(next);
    if (next) { A.unlock(); A.click(); }
    syncMuteButtons();
    toast(next ? '소리 켜짐' : '소리 꺼짐');
  }

  function bind() {
    modeBasic.addEventListener('click', function () { A.click(); startMode('basic'); });
    modeChallenge.addEventListener('click', function () { A.click(); startMode('challenge'); });
    modeDaily.addEventListener('click', function () { A.click(); startMode('daily'); });
    btnIncomingGo.addEventListener('click', function () {
      if (pendingIncoming) { A.click(); startMode(pendingIncoming.mode); }
    });
    btnHomeChallenge.addEventListener('click', function () { A.click(); onHomeChallenge(); });
    btnMuteHome.addEventListener('click', onMuteClick);
    btnMuteResult.addEventListener('click', onMuteClick);
    btnSkipPractice.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (state === 'PLAYING' && run && run.practice) {
        St.setTutorialDone();
        hide(practiceGuide);
        beginRun(runContext.mode, runContext.incoming);
      }
    });
    btnShare.addEventListener('click', function () { A.click(); onShareClick(); });
    btnSaveCard.addEventListener('click', function () { A.click(); onSaveCard(); });
    btnRetry.addEventListener('click', function () { A.click(); retry(); });
    btnMakeChallenge.addEventListener('click', function () { A.click(); onMakeChallenge(); });
    btnResultHome.addEventListener('click', function () { A.click(); goHome(); });
    btnCloseModal.addEventListener('click', function () { hide(challengeModal); });
    btnCopyChallenge.addEventListener('click', function () {
      copyText(challengeLink.value).then(function (ok) {
        toast(ok ? '복사했어요 — 카톡에 붙여넣기' : '복사에 실패했어요 — 길게 눌러 복사해 주세요');
      });
    });
    challengeModal.addEventListener('click', function (ev) {
      if (ev.target === challengeModal) hide(challengeModal);
    });

    nickInput.addEventListener('input', function () {
      St.setSettings({ nickname: S.sanitizeName(nickInput.value) });
    });
    nickInput.addEventListener('blur', function () {
      nickInput.value = S.sanitizeName(nickInput.value);
      St.setSettings({ nickname: nickInput.value });
    });

    /* 플레이 화면 아무 곳이나 탭 — pointerdown 즉각 반응(지연 0ms) */
    screenPlay.addEventListener('pointerdown', function (ev) {
      A.unlock();
      if (ev.target && ev.target.closest && ev.target.closest('button')) return;
      if (state !== 'PLAYING') return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      if (pointerLock !== null) return;
      pointerLock = ev.pointerId;
      if (countIn > 0) return;
      doTap();
    });
    window.addEventListener('pointerup', function (ev) { if (pointerLock === ev.pointerId) pointerLock = null; });
    window.addEventListener('pointercancel', function (ev) { if (pointerLock === ev.pointerId) pointerLock = null; });

    window.addEventListener('keydown', function (ev) {
      if (ev.code !== 'Space' && ev.code !== 'Enter') return;
      var ae = document.activeElement;
      if (ae && /^(BUTTON|INPUT|TEXTAREA|A|SELECT)$/.test(ae.tagName)) return;
      if (state === 'PLAYING') {
        ev.preventDefault();
        A.unlock();
        if (countIn > 0) return;
        doTap();
      }
    });

    /* 백그라운드 전환: 타이머·물리 정지, 복귀 시 0.6초 카운트인 후 재개 */
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (state === 'PLAYING' || state === 'COUNTDOWN') {
          suspendedFrom = state;
          state = 'SUSPENDED';
          show(suspendedOverlay);
        }
      } else if (state === 'SUSPENDED') {
        hide(suspendedOverlay);
        lastTs = 0;
        if (suspendedFrom === 'COUNTDOWN') {
          startCountdown();
        } else {
          state = 'PLAYING';
          countIn = 0.6;
          countdownOverlay.classList.add('resume');
          countdownText.textContent = '이어서!';
          show(countdownOverlay);
        }
      }
    });
    document.addEventListener('pointerdown', function () { A.unlock(); }, { passive: true });
    window.addEventListener('resize', function () { setupCanvas(); if (state === 'PLAYING' || state === 'COUNTDOWN' || state === 'RESULT') drawPlay(0); });
  }

  /* ---------- 루프 ---------- */
  function frame(ts) {
    var dt = lastTs ? (ts - lastTs) / 1000 : 0;
    lastTs = ts;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.25) dt = 0.25;
    nowSec += dt;

    if (state === 'COUNTDOWN') {
      updateCountdown(dt);
    } else if (state === 'PLAYING') {
      if (countIn > 0) {
        countIn -= dt;
        if (countIn <= 0) { countIn = 0; hide(countdownOverlay); }
        updateHud();
        drawPlay(dt);
      } else if (run && !run.over) {
        E.step(run, dt);
        handleEvents(run);
        if (state === 'PLAYING' && run && run.over) {
          endRun();
        } else {
          updateHud();
          drawPlay(dt);
        }
      } else if (run && run.over) {
        drawPlay(dt);
      }
    }
    requestAnimationFrame(frame);
  }

  /* ---------- 부트 ---------- */
  function boot() {
    setupCanvas();
    var settings = St.getSettings();
    A.setEnabled(settings.sound);

    var parsed = S.parseParams(location.search);
    if (parsed.incoming) {
      pendingIncoming = parsed.incoming;
      St.setIncoming(parsed.incoming);
    } else if (!parsed.hasAnyChallenge) {
      var saved = St.getIncoming();
      if (saved) pendingIncoming = saved;
    }

    bind();
    state = 'HOME';
    showScreen('home');
    renderHome();
    requestAnimationFrame(frame);
  }

  /* ---------- QA 훅 (읽기 + 시간 건너뛰기) ---------- */
  root.__jegi = {
    info: function () {
      return {
        state: state, mode: currentMode, countIn: countIn, countdownIdx: countdown.idx, countdownLabel: countdownLabel,
        reduceMotion: reduceMotion,
        run: run ? {
          mode: run.mode, seed: run.seed, practice: run.practice,
          score: run.score, kicks: run.kicks, combo: run.combo, maxCombo: run.maxCombo,
          perfects: run.perfects, misses: run.misses, whiffs: run.whiffs, practiceKicks: run.practiceKicks,
          elapsed: run.elapsed, remaining: run.remaining, stun: run.stun, respawn: run.respawn,
          wind: run.wind, windIndex: run.windIndex, over: run.over, endReason: run.endReason,
          target: run.target, kicked: !!run.lastKick,
          shuttle: { x: run.shuttle.x, y: run.shuttle.y, vx: run.shuttle.vx, vy: run.shuttle.vy, active: run.shuttle.active }
        } : null,
        context: { mode: runContext.mode, seed: runContext.seed, target: runContext.target, from: runContext.from, hasIncoming: !!runContext.incoming },
        pendingIncoming: pendingIncoming,
        lastResult: lastResult ? {
          score: lastResult.result.score, kickScore: lastResult.result.kickScore, bonus: lastResult.result.bonus,
          kicks: lastResult.result.kicks, maxCombo: lastResult.result.maxCombo, perfects: lastResult.result.perfects,
          misses: lastResult.result.misses, grade: lastResult.result.grade.label, gradeId: lastResult.result.grade.id,
          mode: lastResult.mode, isNew: lastResult.isNew, seed: lastResult.result.seed, endReason: lastResult.result.endReason
        } : null,
        settings: St.getSettings(),
        storageOk: St.isPersistent(),
        audioCtx: A.hasContext(),
        audioEnabled: A.isEnabled()
      };
    },
    fastForward: function (sec) {
      if (state !== 'PLAYING' || !run) return false;
      var left = Math.max(0, +sec || 0);
      var guard = 0;
      while (left > 0 && !run.over && state === 'PLAYING' && guard++ < 4000) {
        var d = Math.min(1 / 60, left);
        E.step(run, d);
        handleEvents(run);
        left -= d;
      }
      updateHud();
      if (state === 'PLAYING' && run && run.over) endRun();
      return true;
    },
    startMode: function (mode) { startMode(mode); },
    goHome: function () { goHome(); },
    drawCardToDataURL: function (data, w, h) {
      var cv = document.createElement('canvas');
      S.drawCard(cv, data);
      return { w: cv.width, h: cv.height, url: cv.toDataURL('image/png') };
    }
  };

  boot();
})(window);
