/* =====================================================================
   한 발 투호 — 화면·입력·상태 머신·캔버스 렌더·공유 UI
   상태: BOOT → HOME → COUNTDOWN → READY → AIMING → FLYING → RESOLVE → (READY …) → RESULT
   입력: 뒤로 당겼다 놓기(첫 pointerId) · 키보드 ←→↑↓ Space/Enter
   ===================================================================== */
(function (root) {
  'use strict';
  var E = root.TuhoEngine, A = root.TuhoAudio, S = root.TuhoShare, St = root.TuhoStorage;
  var FONT = '"Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var W = 390, H = 844;

  function $(id) { return document.getElementById(id); }
  function show(el) { if (el) el.hidden = false; }
  function hide(el) { if (el) el.hidden = true; }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  /* ---------- 요소 ---------- */
  var app = $('app');
  var screenHome = $('screenHome'), screenPlay = $('screenPlay'), screenResult = $('screenResult');
  var btnMuteHome = $('btnMuteHome'), btnMuteResult = $('btnMuteResult'), btnMutePlay = $('btnMutePlay');
  var btnMutes = [btnMuteHome, btnMuteResult, btnMutePlay];
  var modeBasic = $('modeBasic'), modeDaily = $('modeDaily'), modeWind = $('modeWind'), modePractice = $('modePractice');
  var bestBasic = $('bestBasic'), bestDaily = $('bestDaily'), bestWind = $('bestWind'), bestPractice = $('bestPractice');
  var dailyDate = $('dailyDate'), streakBadge = $('streakBadge');
  var incomingBanner = $('incomingBanner'), incomingText = $('incomingText'), btnIncomingGo = $('btnIncomingGo');
  var btnHomeChallenge = $('btnHomeChallenge'), homeRankList = $('homeRankList'), nickInput = $('nickInput');
  var adHomeBottom = $('ad-home-bottom'), adResultBottom = $('ad-result-bottom'), adResultWrap = $('adResultWrap');
  var canvas = $('gameCanvas');
  var ctx = canvas.getContext('2d');
  var hudScore = $('hudScore'), hudArrows = $('hudArrows'), hudPips = $('hudPips'), hudWind = $('hudWind');
  var hudStreak = $('hudStreak'), hudTarget = $('hudTarget');
  var countdownOverlay = $('countdownOverlay'), countdownText = $('countdownText');
  var suspendedOverlay = $('suspendedOverlay'), ariaLive = $('ariaLive');
  var resBadge = $('resBadge'), resMode = $('resMode'), resCompare = $('resCompare');
  var resGrade = $('resGrade'), resScore = $('resScore'), resSummary = $('resSummary');
  var resStats = $('resStats'), resMeme = $('resMeme');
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
  var countdown = { labels: E.COUNTDOWN.labels, times: E.COUNTDOWN.times, idx: 0, t: 0, quick: false };
  var aim = { active: false, phi: 72, power: 0.30, pull: 0, p0: { x: 0, y: 0 }, pointerId: null, prevPhi: 72, prevPower: 0.30 };
  var flightAcc = 0;
  var resolveTimer = 0;
  var suspendedFrom = null;
  var hintAlpha = 1, hintFading = false;
  var windFlash = 0;
  var popups = [];
  var particles = [];
  var jarWobble = { near: 0, mid: 0, far: 0 };
  var earWobble = { earL: 0, earR: 0 };
  var nowSec = 0, lastTs = 0;
  var toastTimer = null, adTimer = null;
  var reduceMotion = false;
  var tutorialHint = true;   /* 첫 화살 힌트 표시 여부(캐시) */
  try { reduceMotion = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { reduceMotion = false; }

  /* ---------- 캔버스 ---------- */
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
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    bgCanvas.width = canvas.width;
    bgCanvas.height = canvas.height;
    drawBackground(bgCanvas.getContext('2d'));
  }

  /* 궁궐 마당 겨울 오후 배경 — 한지 하늘 · 궁궐 담장 · 겨울 소나무 · 마당 (1회 캐시) */
  function drawBackground(c) {
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    var i;
    var sky = c.createLinearGradient(0, 100, 0, 560);
    sky.addColorStop(0, '#FAF4E4');
    sky.addColorStop(0.5, '#F1E6CC');
    sky.addColorStop(1, '#E6D5B2');
    c.fillStyle = sky;
    c.fillRect(0, 0, W, H);

    /* 겨울 해 */
    c.fillStyle = 'rgba(255,250,235,.95)';
    c.beginPath(); c.arc(292, 152, 36, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(196,158,84,.4)'; c.lineWidth = 2.5; c.stroke();
    c.fillStyle = 'rgba(255,244,214,.35)';
    c.beginPath(); c.arc(292, 152, 52, 0, Math.PI * 2); c.fill();

    /* 먼 산 실루엣 */
    c.fillStyle = 'rgba(107,92,73,.14)';
    c.beginPath();
    c.moveTo(0, 420); c.lineTo(0, 352);
    c.quadraticCurveTo(70, 300, 150, 344);
    c.quadraticCurveTo(230, 306, 310, 350);
    c.quadraticCurveTo(352, 330, 390, 348);
    c.lineTo(390, 420); c.closePath(); c.fill();

    /* 겨울 소나무 (왼쪽 · 담장 뒤) */
    drawPine(c, 62, 372, 1.0);
    drawPine(c, 104, 392, 0.72);

    /* 궁궐 담장 */
    var wallTop = 404, wallBot = 560;
    /* 기와 지붕 캡 */
    c.fillStyle = '#4B4038';
    c.beginPath();
    c.moveTo(0, wallTop + 10);
    c.quadraticCurveTo(195, wallTop - 14, 390, wallTop + 10);
    c.lineTo(390, wallTop + 26);
    c.quadraticCurveTo(195, wallTop + 2, 0, wallTop + 26);
    c.closePath(); c.fill();
    c.strokeStyle = '#2A2118'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(0, wallTop + 26); c.quadraticCurveTo(195, wallTop + 2, 390, wallTop + 26); c.stroke();
    /* 기와 골 */
    c.strokeStyle = 'rgba(255,248,230,.22)'; c.lineWidth = 2;
    for (i = 8; i < 390; i += 17) {
      var ry = wallTop + 12 - Math.abs(195 - i) / 195 * 12;
      c.beginPath(); c.moveTo(i, ry - 2); c.lineTo(i, ry + 16); c.stroke();
    }
    /* 눈 얹힌 기와 */
    c.fillStyle = 'rgba(255,252,244,.88)';
    for (i = 16; i < 390; i += 34) {
      c.beginPath(); c.ellipse(i, wallTop + 6 - Math.abs(195 - i) / 195 * 10, 14, 4, 0, 0, Math.PI * 2); c.fill();
    }

    /* 담장 벽면 */
    var wg = c.createLinearGradient(0, wallTop + 24, 0, wallBot);
    wg.addColorStop(0, '#EFE1C4');
    wg.addColorStop(1, '#E2CFAC');
    c.fillStyle = wg;
    c.fillRect(0, wallTop + 24, W, wallBot - wallTop - 24);
    /* 벽돌 결 */
    c.strokeStyle = 'rgba(120,95,60,.16)'; c.lineWidth = 1.2;
    for (var row = 0; row < 4; row++) {
      var yy = wallTop + 52 + row * 26;
      c.beginPath(); c.moveTo(0, yy); c.lineTo(W, yy); c.stroke();
      var off = (row % 2) ? 0 : 30;
      for (var xx = off; xx < W; xx += 58) {
        c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx, yy + 26); c.stroke();
      }
    }
    /* 담장 기둥 */
    c.fillStyle = 'rgba(138,116,87,.55)';
    c.fillRect(0, wallTop + 26, 9, wallBot - wallTop - 26);
    c.fillRect(W - 9, wallTop + 26, 9, wallBot - wallTop - 26);
    /* 담장 아래 돌 기단 */
    c.fillStyle = '#B9A88B'; c.fillRect(0, wallBot - 12, W, 14);
    c.strokeStyle = '#2A2118'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, wallBot - 12); c.lineTo(W, wallBot - 12); c.stroke();

    /* 마당 (땅) */
    var gg = c.createLinearGradient(0, wallBot, 0, H);
    gg.addColorStop(0, '#D9C4A0');
    gg.addColorStop(0.5, '#CDB58E');
    gg.addColorStop(1, '#BFA47C');
    c.fillStyle = gg;
    c.fillRect(0, wallBot + 2, W, H - wallBot);

    /* 마당 원근 결 */
    c.strokeStyle = 'rgba(120,95,60,.12)'; c.lineWidth = 1.5;
    for (i = 0; i < 8; i++) {
      var ly = wallBot + 18 + i * 24;
      c.beginPath(); c.moveTo(0, ly); c.lineTo(W, ly); c.stroke();
    }
    c.strokeStyle = 'rgba(120,95,60,.08)';
    for (i = 0; i < 10; i++) {
      var tx = 20 + i * 42;
      c.beginPath(); c.moveTo(tx, wallBot + 2); c.lineTo(tx - 24 + i * 6, H); c.stroke();
    }
    /* 마당의 작은 돌·마른 풀 */
    var rnd = E.mulberry32(1717);
    for (i = 0; i < 26; i++) {
      var px = 12 + rnd() * 366, py = wallBot + 26 + rnd() * 250;
      c.fillStyle = 'rgba(255,248,230,' + (0.25 + rnd() * 0.25).toFixed(2) + ')';
      c.beginPath(); c.ellipse(px, py, 2 + rnd() * 5, 1 + rnd() * 2, 0, 0, Math.PI * 2); c.fill();
    }
    /* 담장 앞 눈 둔덕 */
    c.fillStyle = 'rgba(255,252,244,.7)';
    c.beginPath(); c.ellipse(30, wallBot + 6, 34, 6, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(352, wallBot + 8, 40, 7, 0, 0, Math.PI * 2); c.fill();

    /* 던지는 자리 — 짚자리 */
    c.fillStyle = '#A98B5C';
    c.beginPath(); c.ellipse(40, 728, 46, 13, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(42,33,24,.65)'; c.lineWidth = 2.4; c.stroke();
    c.strokeStyle = 'rgba(255,248,230,.4)'; c.lineWidth = 1.4;
    c.beginPath(); c.ellipse(40, 728, 34, 8.5, 0, 0, Math.PI * 2); c.stroke();
  }

  function drawPine(c, x, baseY, s) {
    c.save();
    c.translate(x, baseY);
    c.scale(s, s);
    /* 줄기 */
    c.strokeStyle = '#5A3A24'; c.lineWidth = 9; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-10, -70, 6, -150); c.stroke();
    c.strokeStyle = '#2A2118'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(4.5, -6); c.quadraticCurveTo(-5, -70, 11, -146); c.stroke();
    /* 가지·솔잎 뭉치 */
    var clusters = [[-24, -118, 34, 15], [30, -136, 36, 16], [-16, -160, 30, 14], [22, -176, 28, 13], [0, -198, 26, 12]];
    for (var i = 0; i < clusters.length; i++) {
      var cl = clusters[i];
      c.fillStyle = '#2F6B4F';
      c.beginPath(); c.ellipse(cl[0], cl[1], cl[2], cl[3], -0.08, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(255,252,244,.85)';
      c.beginPath(); c.ellipse(cl[0] - 4, cl[1] - cl[3] * 0.45, cl[2] * 0.62, cl[3] * 0.34, -0.08, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(42,33,24,.35)'; c.lineWidth = 1.6;
      c.beginPath(); c.ellipse(cl[0], cl[1], cl[2], cl[3], -0.08, 0, Math.PI * 2); c.stroke();
    }
    c.restore();
  }

  /* ---------- 항아리 · 귀 ---------- */
  function jarBodyPath(c, jar) {
    var N = 18, i, s, y, w;
    c.beginPath();
    c.moveTo(jar.cx - jar.rx, jar.rimY);
    for (i = 1; i <= N; i++) {
      s = i / N; y = jar.rimY + s * jar.height; w = E.halfWidth(jar, y);
      c.lineTo(jar.cx - w, y);
    }
    for (i = N; i >= 0; i--) {
      s = i / N; y = jar.rimY + s * jar.height; w = E.halfWidth(jar, y);
      c.lineTo(jar.cx + w, y);
    }
    c.closePath();
  }

  function wobbleAngle(key, dur, timers) {
    var t = timers[key] || 0;
    if (t <= 0) return { rot: 0, scale: 1 };
    var k = t / dur;
    var osc = Math.sin((dur - t) * 46);
    return { rot: osc * 2.4 * k, scale: 1 + Math.abs(osc) * 0.03 * k };
  }

  function drawJar(c, jar) {
    var wb = wobbleAngle(jar.id, 0.25, jarWobble);
    c.save();
    c.translate(jar.cx, jar.baseY);
    c.rotate(wb.rot * Math.PI / 180);
    c.scale(wb.scale, 1);
    c.translate(-jar.cx, -jar.baseY);

    /* 그림자 */
    c.fillStyle = 'rgba(42,33,24,.20)';
    c.beginPath(); c.ellipse(jar.cx, jar.baseY + 2, jar.belly * 0.92, 6.5, 0, 0, Math.PI * 2); c.fill();

    /* 몸통 */
    jarBodyPath(c, jar);
    var bg = c.createLinearGradient(jar.cx - jar.belly, 0, jar.cx + jar.belly, 0);
    bg.addColorStop(0, '#5C3320');
    bg.addColorStop(0.42, '#A6653A');
    bg.addColorStop(0.68, '#8A4E2B');
    bg.addColorStop(1, '#4F2A17');
    c.fillStyle = bg;
    c.fill();
    c.lineJoin = 'round';
    c.lineWidth = 3;
    c.strokeStyle = '#2A2118';
    c.stroke();

    /* 옹기 광택 */
    c.strokeStyle = 'rgba(255,240,210,.30)'; c.lineWidth = 3.2; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(jar.cx - jar.belly * 0.62, jar.rimY + jar.height * 0.34);
    c.quadraticCurveTo(jar.cx - jar.belly * 0.78, jar.rimY + jar.height * 0.5, jar.cx - jar.belly * 0.6, jar.rimY + jar.height * 0.66);
    c.stroke();

    /* 배 점 문양 (1·2·3점) */
    var dy = jar.rimY + jar.height * 0.56;
    var gap = 10;
    for (var i = 0; i < jar.dots; i++) {
      var ox = jar.cx + (i - (jar.dots - 1) / 2) * gap * 2;
      c.beginPath(); c.arc(ox, dy, 3.4, 0, Math.PI * 2);
      c.fillStyle = '#FFF8E6'; c.fill();
      c.lineWidth = 1.3; c.strokeStyle = '#2A2118'; c.stroke();
    }

    /* 입구 타원 + 림 테두리(두께 ≈ 5px = 판정 두께) */
    c.beginPath();
    c.ellipse(jar.cx, jar.rimY, jar.rx + 2.5, jar.ry + 1.8, 0, 0, Math.PI * 2);
    c.fillStyle = '#C98A4B'; c.fill();
    c.lineWidth = 2; c.strokeStyle = '#2A2118'; c.stroke();
    c.beginPath();
    c.ellipse(jar.cx, jar.rimY, Math.max(2, jar.rx - 1.5), Math.max(1, jar.ry - 1.2), 0, 0, Math.PI * 2);
    c.fillStyle = '#2A1810'; c.fill();
    c.lineWidth = 1.4; c.strokeStyle = '#2A2118'; c.stroke();

    c.restore();

    /* 점수 숫자 라벨 (색에 의존하지 않음) */
    c.save();
    c.font = '900 12px ' + FONT;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 3.4; c.strokeStyle = 'rgba(255,248,230,.92)';
    c.strokeText(jar.pts + '점', jar.cx, jar.rimY - 17);
    c.fillStyle = '#2A2118';
    c.fillText(jar.pts + '점', jar.cx, jar.rimY - 17);
    c.restore();

    /* 먼 항아리 귀 고리 2개 (찰랑 연출) */
    if (jar.id === 'far') {
      for (var e = 0; e < E.EARS.length; e++) drawEar(c, E.EARS[e]);
    }
  }

  function drawEar(c, ear) {
    var t = earWobble[ear.id] || 0;
    var rot = 0, sc = 1;
    /* 잔잔한 대기 흔들림 + 맞았을 때 큰 찰랑임 */
    rot += Math.sin(nowSec * 2.4 + (ear.id === 'earL' ? 0 : 1.8)) * 3.2;
    if (t > 0) {
      var k = t / 0.2;
      rot += Math.sin((0.2 - t) * 58) * 15 * k;
      sc += Math.abs(Math.sin((0.2 - t) * 58)) * 0.12 * k;
    }
    c.save();
    c.translate(ear.cx, ear.cy);
    c.rotate(rot * Math.PI / 180);
    c.scale(sc, sc);
    c.beginPath(); c.arc(0, 0, ear.rOut, 0, Math.PI * 2);
    c.fillStyle = '#C98A4B'; c.fill();
    c.lineWidth = 2.4; c.strokeStyle = '#2A2118'; c.stroke();
    c.beginPath(); c.arc(0, 0, ear.rIn, 0, Math.PI * 2);
    c.fillStyle = '#2A1810'; c.fill();
    c.lineWidth = 1.6; c.strokeStyle = '#2A2118'; c.stroke();
    c.strokeStyle = 'rgba(255,240,210,.45)'; c.lineWidth = 1.4;
    c.beginPath(); c.arc(0, 0, (ear.rIn + ear.rOut) / 2, -2.5, -1.2); c.stroke();
    c.restore();
  }

  /* ---------- 화살 ---------- */
  function drawArrow(c, tipX, tipY, angleRad, len, alpha) {
    c.save();
    c.globalAlpha = alpha == null ? 1 : alpha;
    var ca = Math.cos(angleRad), sa = Math.sin(angleRad);
    var tailX = tipX - ca * len, tailY = tipY - sa * len;
    /* 깃살 (단청 3색) */
    var fx = tailX + ca * 12, fy = tailY + sa * 12;
    var nx = -sa, ny = ca;
    c.lineCap = 'round';
    c.strokeStyle = '#D2452F'; c.lineWidth = 2.6;
    c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx - ca * 12 + nx * 8, fy - sa * 12 + ny * 8); c.stroke();
    c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx - ca * 12 - nx * 8, fy - sa * 12 - ny * 8); c.stroke();
    c.strokeStyle = '#2F6B4F'; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(fx + ca * 5, fy + sa * 5); c.lineTo(fx - ca * 8 + nx * 6, fy - sa * 8 + ny * 6); c.stroke();
    c.beginPath(); c.moveTo(fx + ca * 5, fy + sa * 5); c.lineTo(fx - ca * 8 - nx * 6, fy - sa * 8 - ny * 6); c.stroke();
    c.strokeStyle = '#E2A93B'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(fx + ca * 10, fy + sa * 10); c.lineTo(fx - ca * 3 + nx * 4.5, fy - sa * 3 + ny * 4.5); c.stroke();
    c.beginPath(); c.moveTo(fx + ca * 10, fy + sa * 10); c.lineTo(fx - ca * 3 - nx * 4.5, fy - sa * 3 - ny * 4.5); c.stroke();
    /* 대나무 살대 */
    c.strokeStyle = '#2A2118'; c.lineWidth = 3.4;
    c.beginPath(); c.moveTo(tailX, tailY); c.lineTo(tipX - ca * 5, tipY - sa * 5); c.stroke();
    c.strokeStyle = '#E2A93B'; c.lineWidth = 1.1;
    c.beginPath(); c.moveTo(tailX + ca * 3, tailY + sa * 3); c.lineTo(tipX - ca * 7, tipY - sa * 7); c.stroke();
    /* 촉 (청동) */
    var bx = tipX - ca * 9, by = tipY - sa * 9;
    c.beginPath();
    c.moveTo(tipX, tipY);
    c.lineTo(bx + nx * 3.4, by + ny * 3.4);
    c.lineTo(bx - nx * 3.4, by - ny * 3.4);
    c.closePath();
    c.fillStyle = '#C98A4B'; c.fill();
    c.lineWidth = 1.4; c.strokeStyle = '#2A2118'; c.lineJoin = 'round'; c.stroke();
    c.restore();
  }

  function drawWindFlag(c) {
    var lv = run ? (run.windLevel || 0) : 0;
    var lvl = E.clamp(lv, -3, 3);
    var poleX = 364, topY = 138, botY = 176;
    c.save();
    c.strokeStyle = '#2A2118'; c.lineWidth = 2.6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(poleX, botY); c.lineTo(poleX, topY); c.stroke();
    var dir = lvl === 0 ? 0 : (lvl > 0 ? 1 : -1);
    var len = lvl === 0 ? 6 : 10 + Math.abs(lvl) * 9;
    var wave = Math.sin(nowSec * (4 + Math.abs(lvl) * 2.2)) * 2.2 * (lvl === 0 ? 0.4 : 1);
    c.beginPath();
    c.moveTo(poleX, topY + 2);
    c.quadraticCurveTo(poleX + dir * len * 0.5, topY - 2 + wave, poleX + dir * len, topY + 8 + wave);
    c.quadraticCurveTo(poleX + dir * len * 0.5, topY + 10 - wave, poleX, topY + 15);
    c.closePath();
    c.fillStyle = lvl === 0 ? 'rgba(107,92,73,.55)' : (lvl > 0 ? '#D2452F' : '#2F6B4F');
    c.fill();
    c.lineWidth = 1.6; c.strokeStyle = '#2A2118'; c.stroke();
    /* 바람 핍 점 (2칸) */
    for (var i = 0; i < 2; i++) {
      var filled = i < (Math.abs(lvl) >= 2 ? 2 : (Math.abs(lvl) === 1 ? 1 : 0));
      c.beginPath(); c.arc(poleX - 7, botY + 8 + i * 8, 2.6, 0, Math.PI * 2);
      c.fillStyle = filled ? '#2A2118' : 'rgba(42,33,24,.18)';
      c.fill();
    }
    c.restore();
  }

  function drawPreview(c) {
    var wl = run ? run.windLevel : 0;
    var pts = E.previewPoints(aim.phi, aim.power, wl);
    var n = pts.length;
    if (!n) return;
    for (var i = 0; i < n; i++) {
      var p = pts[i];
      var alpha = 0.9 - (0.9 - 0.35) * (i / Math.max(1, E.PREVIEW_DOTS - 1));
      if (p.stop) {
        c.save();
        c.globalAlpha = 0.9;
        c.beginPath(); c.arc(p.x, p.y, p.kind === 'hit' ? 5 : 3.5, 0, Math.PI * 2);
        c.fillStyle = p.kind === 'hit' ? '#2F6B4F' : '#8A7457';
        c.fill();
        c.lineWidth = 1.6; c.strokeStyle = '#2A2118'; c.stroke();
        c.restore();
      } else {
        c.save();
        c.globalAlpha = alpha;
        c.beginPath(); c.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
        c.fillStyle = '#2A2118'; c.fill();
        c.restore();
      }
    }
  }

  function drawTrail(c, shot) {
    var tr = shot.trail;
    if (!tr || tr.length < 2) return;
    c.save();
    for (var i = 0; i < tr.length; i += 3) {
      var k = i / tr.length;
      c.globalAlpha = 0.10 + k * 0.3;
      c.beginPath(); c.arc(tr[i].x, tr[i].y, 1.7, 0, Math.PI * 2);
      c.fillStyle = '#2F6B4F'; c.fill();
    }
    c.restore();
  }

  function drawGauge(c) {
    var gx = 344, gy = 566, gw = 16, gh = 134;
    c.save();
    rrC(c, gx, gy, gw, gh, 7);
    c.fillStyle = 'rgba(255,248,230,.86)'; c.fill();
    c.lineWidth = 2; c.strokeStyle = '#2A2118'; c.stroke();
    var p = E.clamp(aim.power, 0, 1);
    if (p > 0.005) {
      var fh = Math.max(3, (gh - 5) * p);
      c.save();
      rrC(c, gx + 2.5, gy + 2.5, gw - 5, gh - 5, 4.5);
      c.clip();
      var grad = c.createLinearGradient(0, gy + gh, 0, gy);
      grad.addColorStop(0, '#2F6B4F');
      grad.addColorStop(0.6, '#E2A93B');
      grad.addColorStop(1, '#D2452F');
      c.fillStyle = grad;
      c.fillRect(gx + 2, gy + gh - 2.5 - fh, gw - 4, fh);
      c.restore();
    }
    /* 눈금 */
    c.strokeStyle = 'rgba(42,33,24,.28)'; c.lineWidth = 1;
    for (var k = 1; k <= 3; k++) {
      var ty = gy + 2 + (gh - 4) * (k / 4);
      c.beginPath(); c.moveTo(gx + 2, ty); c.lineTo(gx + 5.5, ty); c.stroke();
    }
    c.restore();
  }

  function drawReadout(c) {
    var txt = '각도 ' + Math.round(aim.phi) + '° · 힘 ' + Math.round(aim.power * 100) + '%';
    c.save();
    c.font = '900 13px ' + FONT;
    c.textAlign = 'right'; c.textBaseline = 'alphabetic';
    c.lineWidth = 3.4; c.strokeStyle = 'rgba(255,248,230,.9)'; c.lineJoin = 'round';
    c.strokeText(txt, 336, 718);
    c.fillStyle = state === 'AIMING' ? '#2A2118' : 'rgba(42,33,24,.78)';
    c.fillText(txt, 336, 718);
    c.restore();
  }

  function drawBottomHint(c) {
    if (hintAlpha <= 0.01) return;
    c.save();
    c.globalAlpha = hintAlpha;
    c.font = '800 13px ' + FONT;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    var txt = '화살을 누르고 뒤로 당겼다 놓으세요';
    c.lineWidth = 4; c.strokeStyle = 'rgba(255,248,230,.92)'; c.lineJoin = 'round';
    c.strokeText(txt, 195, 816);
    c.fillStyle = '#4A3F32';
    c.fillText(txt, 195, 816);
    c.restore();
  }

  function drawFirstHint(c) {
    if (!run || run.arrowIndex !== 0) return;
    if (!tutorialHint) return;
    if (state !== 'READY' && state !== 'AIMING') return;
    c.save();
    c.globalAlpha = 0.92;
    /* 당기는 방향 화살표 (왼쪽 아래로) */
    var x0 = 86, y0 = 706, x1 = 62, y1 = 744;
    c.strokeStyle = '#D2452F'; c.lineWidth = 3.2; c.lineCap = 'round';
    c.setLineDash([5, 4]);
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    c.setLineDash([]);
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 + 9, y1 - 2); c.lineTo(x1 + 2, y1 - 10); c.closePath();
    c.fillStyle = '#D2452F'; c.fill();
    c.font = '900 12px ' + FONT;
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.lineWidth = 3.4; c.strokeStyle = 'rgba(255,248,230,.92)';
    c.strokeText('뒤로 ↘ 당겼다 놓기', 94, 748);
    c.fillStyle = '#8C2A1B';
    c.fillText('뒤로 ↘ 당겼다 놓기', 94, 748);
    c.restore();
  }

  function drawPopups(c) {
    for (var i = 0; i < popups.length; i++) {
      var p = popups[i];
      var a = Math.max(0, Math.min(1, p.life / (p.maxLife * 0.5)));
      c.save();
      c.globalAlpha = a;
      c.font = '900 ' + p.size + 'px ' + FONT;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 4.5; c.strokeStyle = 'rgba(255,248,230,.95)'; c.lineJoin = 'round';
      c.strokeText(p.text, p.x, p.y);
      c.fillStyle = p.color;
      c.fillText(p.text, p.x, p.y);
      c.restore();
    }
  }

  function drawParticles(c) {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var a = Math.max(0, p.life / p.maxLife);
      c.save();
      c.globalAlpha = a;
      c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fillStyle = p.color; c.fill();
      c.restore();
    }
  }

  function drawPlay(dt) {
    if (!ctx) return;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(bgCanvas, 0, 0, W, H);

    drawWindFlag(ctx);

    for (var i = 0; i < E.JARS.length; i++) drawJar(ctx, E.JARS[i]);

    if (state === 'AIMING') {
      drawPreview(ctx);
    } else if (state === 'READY' && run && run.arrowIndex === 0 && tutorialHint) {
      drawPreview(ctx);
    }

    if (state === 'FLYING' && run && run.shot) {
      drawTrail(ctx, run.shot);
      drawArrow(ctx, run.shot.x, run.shot.y, Math.atan2(run.shot.vy, run.shot.vx), 54, 1);
    } else if (state === 'AIMING') {
      var ang = -aim.phi * Math.PI / 180;
      var gl = 36 + 70 * aim.power;
      drawArrow(ctx, E.LAUNCH.x + Math.cos(ang) * gl, E.LAUNCH.y + Math.sin(ang) * gl, ang, gl, 0.45);
    } else if (state === 'READY' || state === 'RESOLVE' || state === 'COUNTDOWN') {
      var ang2 = -aim.phi * Math.PI / 180;
      drawArrow(ctx, E.LAUNCH.x + Math.cos(ang2) * 52, E.LAUNCH.y + Math.sin(ang2) * 52, ang2, 52, 0.95);
    }

    drawGauge(ctx);
    drawReadout(ctx);
    drawBottomHint(ctx);
    drawFirstHint(ctx);
    drawPopups(ctx);
    drawParticles(ctx);
  }

  /* ---------- 효과 ---------- */
  function addText(x, y, text, color, size, life) {
    popups.push({ x: x, y: y, text: text, color: color || '#2A2118', size: size || 22, life: life || 0.8, maxLife: life || 0.8 });
    if (popups.length > 14) popups.shift();
  }
  function addDust(x, y, n, colors) {
    if (reduceMotion) return;
    for (var i = 0; i < n; i++) {
      if (particles.length >= 12) particles.shift();
      var a = Math.random() * Math.PI * 2;
      var sp = 30 + Math.random() * 70;
      particles.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
        life: 0.45, maxLife: 0.45, r: 1.8 + Math.random() * 1.6,
        color: colors[(Math.random() * colors.length) | 0]
      });
    }
  }
  function updateFx(dt) {
    var k;
    for (k in jarWobble) if (jarWobble[k] > 0) jarWobble[k] = Math.max(0, jarWobble[k] - dt);
    for (k in earWobble) if (earWobble[k] > 0) earWobble[k] = Math.max(0, earWobble[k] - dt);
    if (windFlash > 0) windFlash = Math.max(0, windFlash - dt);
    if (hintFading && hintAlpha > 0) hintAlpha = Math.max(0, hintAlpha - dt / 0.4);
    for (var i = popups.length - 1; i >= 0; i--) {
      var p = popups[i];
      p.life -= dt;
      if (!reduceMotion) p.y -= 22 * dt;
      if (p.life <= 0) popups.splice(i, 1);
    }
    for (var j = particles.length - 1; j >= 0; j--) {
      var q = particles[j];
      q.life -= dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 190 * dt;
      if (q.life <= 0) particles.splice(j, 1);
    }
  }
  function resetFx() {
    popups = []; particles = [];
    jarWobble = { near: 0, mid: 0, far: 0 };
    earWobble = { earL: 0, earR: 0 };
    windFlash = 0;
  }

  /* ---------- HUD ---------- */
  function updateHud() {
    if (!run) return;
    var r = run;
    hudScore.textContent = String(r.score);
    hudArrows.textContent = '화살 ' + Math.min(r.arrowIndex + 1, r.arrowsTotal) + '/' + r.arrowsTotal;
    var resolved = r.outcomes.length;
    var total = r.arrowsTotal;
    /* 남은 화살 = 채움, 쓴 화살(정산 완료) = 빈 원 */
    var pips = '';
    for (var j = 0; j < total; j++) pips += (j < (total - resolved) ? '●' : '○');
    hudPips.textContent = pips;

    var wi = E.windInfo(r.windLevel);
    hudWind.textContent = wi.text;
    var cls = 'hud-wind';
    if (wi.level === 0) cls += ' w0'; else if (wi.level < 0) cls += ' wneg';
    if (windFlash > 0) cls += ' flash';
    hudWind.className = cls;
    hudWind.setAttribute('aria-label', wi.text + ' ' + wi.pips + '칸');

    var hint = E.hudNextHint(r.streak);
    var last = r.lastOutcome;
    var bonusTxt = '';
    if (last && last.hit && last.streak === r.streak && last.bonus > 0) bonusTxt = ' (+' + last.bonus + ')';
    if (r.streak >= 1) hudStreak.textContent = (r.streak >= 2 ? '🔥 ' : '') + r.streak + '연속' + bonusTxt + ' · ' + hint;
    else hudStreak.textContent = '연속 0 · ' + hint;
    hudStreak.className = 'hud-streak' + (r.streak >= 2 ? ' hot' : '');

    if (r.target != null) { hudTarget.hidden = false; hudTarget.textContent = '목표 ' + r.target + '점'; }
    else hudTarget.hidden = true;
  }

  /* ---------- 사운드 · 진동 · 토스트 · 클립보드 ---------- */
  function vibrate(pattern) {
    if (!St.getSettings().haptic) return;
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) { /* ignore */ }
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

  /* ---------- 상태 전이 ---------- */
  function showScreen(name) {
    app.setAttribute('data-screen', name);
    screenHome.hidden = name !== 'home';
    screenPlay.hidden = name !== 'play';
    screenResult.hidden = name !== 'result';
  }

  function modeIsDaily(mode) { return mode === 'daily'; }

  function beginRun(mode, incoming, opts) {
    opts = opts || {};
    if (!E.MODES[mode]) mode = 'basic';
    var seed;
    if (incoming && typeof incoming.seed === 'number' && !modeIsDaily(mode)) seed = incoming.seed;
    else if (modeIsDaily(mode)) seed = E.kstSeed();
    else seed = E.randomSeed();
    var target = incoming ? incoming.target : null;
    currentMode = mode;
    run = E.createRun({ mode: mode, seed: seed, target: target });
    runContext = { mode: mode, seed: run.seed, target: target, incoming: incoming || null, from: incoming ? incoming.from : '' };
    resetFx();
    aim.active = false; aim.pointerId = null; aim.pull = 0;
    aim.phi = 72; aim.power = 0.30;
    hintAlpha = 1; hintFading = false;
    flightAcc = 0;
    hide(adResultBottom);
    adResultWrap.classList.remove('ad-on');
    clearTimeout(adTimer);
    showScreen('play');
    startCountdown(!!opts.quick);
  }

  function startCountdown(quick) {
    state = 'COUNTDOWN';
    countdown.quick = !!quick;
    countdown.labels = quick ? [E.COUNTDOWN.retryLabel] : E.COUNTDOWN.labels.slice();
    countdown.times = quick ? [E.COUNTDOWN.retrySec] : E.COUNTDOWN.times.slice();
    countdown.idx = 0; countdown.t = 0;
    countdownOverlay.classList.toggle('go', countdown.labels[0] === '쏘아!');
    countdownText.textContent = countdown.labels[0];
    restartAnim(countdownText);
    show(countdownOverlay);
    hide(suspendedOverlay);
    if (countdown.labels[0] === '쏘아!') A.go(); else A.tick();
    updateHud();
    drawPlay(0);
  }
  function restartAnim(el) {
    try { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } catch (e) { /* ignore */ }
  }
  function updateCountdown(dt) {
    countdown.t += dt;
    var dur = countdown.times[countdown.idx];
    if (countdown.t >= dur) {
      countdown.t -= dur;
      countdown.idx++;
      if (countdown.idx >= countdown.labels.length) {
        hide(countdownOverlay);
        state = 'READY';
        onReady();
        return;
      }
      var lbl = countdown.labels[countdown.idx];
      countdownText.textContent = lbl;
      countdownOverlay.classList.toggle('go', lbl === '쏘아!');
      restartAnim(countdownText);
      if (lbl === '쏘아!') A.go(); else A.tick();
    }
  }
  function onReady() {
    windFlash = 0.35;
    updateHud();
    var wi = E.windInfo(run.windLevel);
    live('화살 ' + (run.arrowIndex + 1) + '/' + run.arrowsTotal + ' — ' + wi.text + ' — 누르고 뒤로 당겼다 놓으세요');
    drawPlay(0);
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
    var inc = rc.incoming;
    beginRun(rc.mode, inc, { quick: true });
  }

  function goHome() {
    state = 'HOME';
    run = null;
    lastResult = null;
    aim.active = false; aim.pointerId = null;
    clearTimeout(adTimer);
    hide(adResultBottom);
    adResultWrap.classList.remove('ad-on');
    hide(countdownOverlay); hide(suspendedOverlay); hide(challengeModal);
    showScreen('home');
    renderHome();
  }

  /* ---------- 플레이: 발사·판정 ---------- */
  function cancelAim() {
    aim.phi = aim.prevPhi;
    aim.power = aim.prevPower;
    aim.pull = 0;
    aim.active = false;
    state = 'READY';
    live('취소 — 다시 당겨 주세요');
  }

  function fireShot(phi, power) {
    if (!run || run.phase !== 'READY' || (state !== 'READY' && state !== 'AIMING')) return false;
    aim.phi = E.clamp(phi, E.ELEV_MIN, E.ELEV_MAX);
    aim.power = E.clamp(power, 0, 1);
    var shot = E.beginShot(run, aim.phi, aim.power);
    if (!shot) return false;
    state = 'FLYING';
    flightAcc = 0;
    A.release();
    if (!St.getSettings().tutorialSeen) { St.setSettings({ tutorialSeen: true }); tutorialHint = false; }
    if (hintAlpha > 0) hintFading = true;
    live('발사!');
    updateHud();
    return true;
  }

  function handleBounceEvents(evs) {
    for (var i = 0; i < evs.length; i++) {
      var ev = evs[i];
      if (ev.type === 'rim') {
        A.rim();
        jarWobble[ev.jar] = 0.25;
        addText(ev.x, ev.y - 20, '튕겼다!', '#D2452F', 16, 0.7);
        live('림에 맞아 튕겼습니다');
      } else if (ev.type === 'earrim') {
        A.earRim();
        earWobble[ev.ear] = 0.2;
        var ear = E.earById(ev.ear);
        if (ear) addText(ear.cx, ear.cy - 20, '튕겼다!', '#D2452F', 13, 0.6);
        live('귀 테두리에 맞아 튕겼습니다');
      } else if (ev.type === 'body') {
        A.body();
        jarWobble[ev.jar] = 0.2;
        addText(ev.x, ev.y - 4, '통!', '#6B3B22', 15, 0.6);
      }
    }
  }

  function onShotOutcome(out) {
    state = 'RESOLVE';
    resolveTimer = out.hit ? E.RESOLVE_HIT_SEC : E.RESOLVE_MISS_SEC;
    var cfg = run.cfg;
    if (out.kind === 'ear') {
      var ear = E.earById(out.ear) || { cx: 304, cy: 542 };
      earWobble[out.ear] = 0.2;
      A.ear();
      vibrate([10, 20, 25]);
      addText(ear.cx, ear.cy - 30, '귀 통과! +' + out.gain, '#8A5E10', 20, 1.0);
      if (out.bonus > 0) addText(ear.cx, ear.cy - 8, out.streak + '연속 +' + out.bonus, '#2F6B4F', 13, 0.9);
      if (!reduceMotion) addDust(out.xc, ear.cy, 6, ['#E2A93B', '#FFF8E6', '#D2452F']);
      live('귀 통과, ' + out.gain + '점');
    } else if (out.kind === 'hit') {
      var jar = E.jarById(out.jar) || { name: '항아리', cx: out.xc, rimY: out.y };
      jarWobble[out.jar] = 0.25;
      if (out.jar === 'near') A.inNear(); else if (out.jar === 'mid') A.inMid(); else A.inFar();
      vibrate(10);
      addText(jar.cx, jar.rimY - 34, '+' + out.gain, '#2A2118', 26, 1.0);
      if (out.bonus > 0) {
        addText(jar.cx, jar.rimY - 12, out.streak + '연속 +' + out.bonus, '#8A5E10', 14, 0.9);
        if (out.streak === 2) A.combo1(); else if (out.streak === 3) A.combo2(); else if (out.streak === 4) A.combo3();
      }
      if (!reduceMotion) addDust(out.xc, jar.rimY, 5, ['#D2452F', '#2F6B4F', '#E2A93B', '#FFF8E6']);
      live(jar.name + ' 명중, ' + out.pts + '점');
    } else {
      var reason = out.reason || 'ground';
      if (reason === 'ground') {
        A.ground();
        vibrate(6);
        addText(E.clamp(out.x, 36, 354), 688, '땅!', '#8C2A1B', 26, 0.8);
      } else {
        vibrate(6);
        addText(E.clamp(out.x, 30, 360), 210, '허공!', '#8C2A1B', 26, 0.8);
      }
      live('빗나감');
    }
    updateHud();
  }

  function updateFlight(dt) {
    if (!run || run.phase !== 'FLYING') return;
    flightAcc += Math.min(dt, E.FRAME_DT_CLAMP);
    var steps = 0;
    while (flightAcc >= E.FIXED_DT && steps < E.MAX_SUBSTEPS && run.phase === 'FLYING') {
      var out = E.stepFlight(run, E.FIXED_DT);
      flightAcc -= E.FIXED_DT;
      steps++;
      handleBounceEvents(E.drainShotEvents(run));
      if (out) { onShotOutcome(out); break; }
    }
    if (flightAcc > E.FIXED_DT * 2) flightAcc = 0;
  }

  function afterResolve() {
    var adv = E.advanceArrow(run);
    if (adv.finished) { endRun(); return; }
    state = 'READY';
    aim.active = false; aim.pull = 0; aim.pointerId = null;
    windFlash = 0.35;
    updateHud();
    var wi = E.windInfo(run.windLevel);
    live('화살 ' + (run.arrowIndex + 1) + '/' + run.arrowsTotal + ' — ' + wi.text);
  }

  function endRun() {
    if (!run) return;
    var res = E.finish(run);
    var cfg = run.cfg;
    var settings = St.getSettings();
    var bestSave = St.saveBest(cfg.key, res);
    St.addRank(cfg.key, { score: res.score, hits: res.hits, maxStreak: res.maxStreak, at: res.at, name: settings.nickname });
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

    /* 🏆 공용 랭킹 (ranking.js) — 실서버 자동 반영. 연습 모드는 제외 */
    try {
      if (root.PlayRanking && res.score > 0 && cfg.ranked) {
        root.PlayRanking.result('tuho', res.score, { before: document.querySelector('#screenResult .res-rank') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }

  /* ---------- 홈 렌더 ---------- */
  function fmtDateShort(d) {
    var p = E.kstParts(d || new Date());
    return pad2(p.m) + '.' + pad2(p.day) + ' (' + DOW[p.dow] + ')';
  }
  function fmtMD(ts) {
    var p = E.kstParts(ts ? new Date(ts) : new Date());
    return pad2(p.m) + '.' + pad2(p.day);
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
      empty.textContent = '아직 기록이 없어요 — 첫 화살을 던져 보세요!';
      ol.appendChild(empty);
      return;
    }
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var li = document.createElement('li');
      var num = document.createElement('span'); num.className = 'rp-no'; num.textContent = (i + 1) + '.';
      var sc = document.createElement('b'); sc.textContent = it.score + '점';
      li.appendChild(num); li.appendChild(sc);
      li.appendChild(document.createTextNode(' · 명중 ' + it.hits + ' · ' + fmtMD(it.at) + ' · ' + (it.name ? it.name : '나')));
      if (withMode && it.mode) {
        var sp = document.createElement('span'); sp.className = 'rp-mode';
        sp.textContent = E.MODES[it.mode].tag || E.MODES[it.mode].short;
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
        all.push({ score: it.score, hits: it.hits, maxStreak: it.maxStreak, at: it.at, name: it.name, mode: m });
      }
    }
    all.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (b.hits !== a.hits) return b.hits - a.hits;
      if (b.maxStreak !== a.maxStreak) return b.maxStreak - a.maxStreak;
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
    var bB = St.getBest('b'), bD = St.getBest('d'), bW = St.getBest('w'), bP = St.getBest('p');
    bestBasic.textContent = bB ? '최고 ' + bB.score + '점' : '최고 —';
    bestDaily.textContent = bD ? '오늘 최고 ' + bD.score + '점' : '오늘 최고 —';
    bestWind.textContent = bW ? '최고 ' + bW.score + '점' : '최고 —';
    bestPractice.textContent = bP ? '최고 ' + bP.score + '점' : '최고 —';
    dailyDate.textContent = fmtDateShort(new Date());

    if (pendingIncoming) {
      var pi = pendingIncoming;
      var mod = E.URL_MODE[pi.mode] || 'basic';
      var arrows = E.MODES[mod].arrows;
      incomingText.textContent = (pi.from ? pi.from + ' 님의' : '친구의') + ' 투호 ' + arrows + '발 ' + pi.target + '점 — 던져보기';
      btnIncomingGo.textContent = '던져보기';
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
  function statBox(value, label) {
    var s = document.createElement('span');
    s.className = 'stat';
    var b = document.createElement('b'); b.textContent = String(value);
    var i = document.createElement('i'); i.textContent = label;
    s.appendChild(b); s.appendChild(i);
    return s;
  }

  function renderResult() {
    var L = lastResult;
    if (!L) return;
    var r = L.result, cfg = L.cfg;
    /* 지난 판의 랭킹 인라인 칸이 남지 않게 (이번 판에 PlayRanking.result 가 새로 붙인다) */
    try {
      var oldInline = document.querySelector('#screenResult .pr-inline[data-pr-inline]');
      if (oldInline && oldInline.parentNode) oldInline.parentNode.removeChild(oldInline);
    } catch (e) { /* ignore */ }
    if (L.isNew) {
      resBadge.textContent = L.first ? '🎉 첫 기록!' : '🎉 새 최고!';
      resBadge.hidden = false;
    } else {
      resBadge.hidden = true;
    }
    resMode.textContent = cfg.label;
    resGrade.textContent = '「 ' + r.grade.label + ' 」';
    resScore.textContent = String(r.score);
    resSummary.textContent = '투호 ' + r.arrowsTotal + '발 ' + r.score + '점 · 명중 ' + r.hits + '/' + r.arrowsTotal;
    while (resStats.firstChild) resStats.removeChild(resStats.firstChild);
    resStats.appendChild(statBox(r.hits + '/' + r.arrowsTotal, '명중'));
    resStats.appendChild(statBox(r.maxStreak, '최고 연속'));
    resStats.appendChild(statBox(r.ears, '귀'));
    resStats.appendChild(statBox(r.farHits, '먼 항아리'));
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
    resRankHead.textContent = '이 브라우저 기록 (' + cfg.short + ')';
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
    var g = E.grade(rec.score);
    var cfg = E.MODES[opts.mode] || E.MODES.basic;
    var data = {
      score: rec.score, hits: rec.hits, arrows: rec.arrowsTotal || cfg.arrows,
      maxStreak: rec.maxStreak, ears: rec.ears || 0, farHits: rec.farHits || 0,
      gradeLabel: g.label, meme: g.meme, modeLabel: cfg.label,
      dateStr: fmtDateDot(new Date(rec.at || Date.now())),
      name: St.getSettings().nickname || '',
      victory: opts.victory || null
    };
    S.drawCard(cv, data);
    return S.cardBlob(cv);
  }

  function onShareClick() {
    if (!lastResult) return;
    var L = lastResult, mode = L.mode, cfg = L.cfg, settings = St.getSettings();
    var best = St.getBest(cfg.key) || L.best || L.result;
    var url = S.buildChallengeUrl({
      mode: mode, seed: L.result.seed, score: best.score, hits: best.hits, name: settings.nickname
    });
    var g = E.grade(best.score);
    var inc = L.incoming;
    var victory = !!(inc && inc.mode === cfg.key && best.score > inc.target);
    var text = victory
      ? S.buildVictoryText({ fromName: inc.from || '친구', target: inc.target, score: best.score, meme: g.meme, url: url })
      : S.buildShareText({
        modeLabel: cfg.label, arrows: cfg.arrows, score: best.score, hits: best.hits,
        maxStreak: best.maxStreak, gradeLabel: g.label, meme: g.meme, url: url
      });
    var filename = 'tuho-card-' + dateCompact(new Date()) + '.png';
    var cardDone = makeCardBlob(
      { score: best.score, hits: best.hits, arrowsTotal: cfg.arrows, maxStreak: best.maxStreak, ears: best.ears, farHits: best.farHits, at: best.at || Date.now() },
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
            ? navigator.share({ files: [file], text: text, title: '한 발 투호' })
            : navigator.share({ title: '한 발 투호', text: text });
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
      downloadBlob(blob, 'tuho-result-' + dateCompact(new Date()) + '.png');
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
    var cfg = E.MODES[mode] || E.MODES.basic;
    var url = S.buildChallengeUrl({
      mode: mode, seed: seed, score: best.score, hits: best.hits, name: settings.nickname
    });
    var g = E.grade(best.score);
    var text = S.buildShareText({
      modeLabel: cfg.label, arrows: cfg.arrows, score: best.score, hits: best.hits,
      maxStreak: best.maxStreak, gradeLabel: g.label, meme: g.meme, url: url
    });
    return { url: url, text: text, grade: g };
  }

  function onMakeChallenge() {
    if (!lastResult) return;
    var L = lastResult, mode = L.mode, cfg = L.cfg, settings = St.getSettings();
    var best = St.getBest(cfg.key) || L.best || L.result;
    var b = buildBestChallenge(mode, L.result.seed, best, settings);
    var desc = (L.incoming && L.incoming.mode === cfg.key && L.incoming.from)
      ? '「' + L.incoming.from + ' 님에게 역도전」 내 최고 ' + best.score + '점 — 같은 바람으로 다시 붙어 보라고 보내세요.'
      : '친구가 같은 바람으로 도전해요. 내 최고 ' + best.score + '점을 넘어 보라고 보내세요.';
    openChallengeModal(desc, b.url, b.text);
  }

  function onHomeChallenge() {
    var picks = [];
    var ids = ['basic', 'daily', 'windday'];
    for (var i = 0; i < ids.length; i++) {
      var cfg = E.MODES[ids[i]];
      var b = St.getBest(cfg.key);
      if (b) picks.push({ mode: ids[i], best: b, cfg: cfg });
    }
    if (!picks.length) { toast('먼저 한 판 던져 보고 도전장을 만들어요!'); return; }
    picks.sort(function (x, y) { return y.best.score - x.best.score; });
    var top = picks[0];
    var settings = St.getSettings();
    var seed = top.mode === 'daily' ? E.kstSeed() : E.randomSeed();
    var bld = buildBestChallenge(top.mode, seed, top.best, settings);
    openChallengeModal('친구가 같은 바람으로 도전해요. 내 최고 ' + top.best.score + '점(' + top.cfg.short + ')을 넘어 보라고 보내세요.', bld.url, bld.text);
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
  function onPointerDown(ev) {
    A.unlock();
    if (state !== 'READY' || !run) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    if (aim.pointerId !== null) return;
    aim.pointerId = ev.pointerId;
    aim.p0 = toLogical(ev.clientX, ev.clientY);
    aim.prevPhi = aim.phi;
    aim.prevPower = aim.power;
    aim.active = true;
    aim.pull = 0;
    aim.power = 0;
    state = 'AIMING';
    try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    live('조준 중 — 뒤로 당겼다 놓으세요');
  }
  function onPointerMove(ev) {
    if (state !== 'AIMING' || ev.pointerId !== aim.pointerId) return;
    var p = toLogical(ev.clientX, ev.clientY);
    var dx = p.x - aim.p0.x, dy = p.y - aim.p0.y;
    var a = E.aimFromDrag(dx, dy);
    aim.pull = a.len;
    aim.power = a.power;
    if (a.len > 0.5) aim.phi = a.phi;
  }
  function onPointerUp(ev) {
    if (ev.pointerId !== aim.pointerId) return;
    var pid = aim.pointerId;
    aim.pointerId = null;
    if (state !== 'AIMING') { aim.active = false; return; }
    aim.active = false;
    try { canvas.releasePointerCapture(pid); } catch (e) { /* ignore */ }
    if (aim.pull < E.PULL_DEAD) {
      cancelAim();
      return;
    }
    if (!fireShot(aim.phi, aim.power)) {
      cancelAim();
    }
  }
  function onPointerCancel(ev) {
    if (ev.pointerId !== aim.pointerId) return;
    aim.pointerId = null;
    if (state === 'AIMING') cancelAim();
  }

  function bind() {
    modeBasic.addEventListener('click', function () { A.unlock(); A.ui(); startMode('basic'); });
    modeDaily.addEventListener('click', function () { A.unlock(); A.ui(); startMode('daily'); });
    modeWind.addEventListener('click', function () { A.unlock(); A.ui(); startMode('windday'); });
    modePractice.addEventListener('click', function () { A.unlock(); A.ui(); startMode('practice'); });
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

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });

    window.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' || ev.code === 'Escape') {
        if (!challengeModal.hidden) { hide(challengeModal); ev.preventDefault(); }
        return;
      }
      if (state !== 'READY' || !run) return;
      if (ev.code === 'ArrowLeft' || ev.code === 'ArrowRight') {
        ev.preventDefault(); A.unlock();
        aim.phi = E.clamp(aim.phi + (ev.code === 'ArrowRight' ? 1 : -1), E.ELEV_MIN, E.ELEV_MAX);
        if (aim.power <= 0) aim.power = 0.30;
      } else if (ev.code === 'ArrowUp' || ev.code === 'ArrowDown') {
        ev.preventDefault(); A.unlock();
        aim.power = E.clamp(aim.power + (ev.code === 'ArrowDown' ? -0.02 : 0.02), 0, 1);
      } else if (ev.code === 'Space' || ev.code === 'Enter') {
        var ae = document.activeElement;
        if (ae && /^(BUTTON|INPUT|TEXTAREA|A|SELECT)$/.test(ae.tagName)) return;
        ev.preventDefault(); A.unlock();
        if (aim.power <= 0) aim.power = 0.30;
        fireShot(aim.phi, aim.power);
      }
    });

    document.addEventListener('pointerdown', function () { A.unlock(); }, { passive: true });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (state === 'COUNTDOWN' || state === 'READY' || state === 'AIMING' || state === 'FLYING' || state === 'RESOLVE') {
          suspendedFrom = state;
          state = 'SUSPENDED';
          if (aim.pointerId !== null) { aim.pointerId = null; aim.active = false; }
          show(suspendedOverlay);
        }
      } else if (state === 'SUSPENDED') {
        hide(suspendedOverlay);
        lastTs = 0;
        if (suspendedFrom === 'AIMING') {
          state = 'READY';
          aim.phi = aim.prevPhi; aim.power = aim.prevPower; aim.pull = 0;
        } else {
          state = suspendedFrom || 'READY';
          if (state === 'FLYING') flightAcc = 0;
        }
      }
    });
    window.addEventListener('resize', function () {
      setupCanvas();
      if (state !== 'HOME' && state !== 'RESULT' && state !== 'BOOT') drawPlay(0);
    });
  }

  /* ---------- 루프 ---------- */
  function update(dt) {
    if (state === 'COUNTDOWN') {
      updateCountdown(dt);
    } else if (state === 'FLYING') {
      updateFlight(dt);
    } else if (state === 'RESOLVE') {
      resolveTimer -= dt;
      if (resolveTimer <= 0) {
        resolveTimer = 0;
        afterResolve();
      }
    }
    if (state === 'COUNTDOWN' || state === 'READY' || state === 'AIMING' || state === 'FLYING' || state === 'RESOLVE') {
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
    if (state !== 'HOME' && state !== 'RESULT' && state !== 'BOOT') drawPlay(dt);
    requestAnimationFrame(frame);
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
        hits: parsed.incoming.hits, mode: parsed.incoming.modeKey, seed: parsed.incoming.seed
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
    requestAnimationFrame(frame);
  }

  /* ---------- QA 훅 (읽기 + 시간 건너뛰기 + 조준/발사) ---------- */
  root.__tuho = {
    info: function () {
      return {
        state: state, mode: currentMode, countdownIdx: countdown.idx, countdownLabel: countdownText.textContent,
        countdownQuick: countdown.quick, reduceMotion: reduceMotion,
        aim: { active: aim.active, phi: aim.phi, power: aim.power, pull: aim.pull, pointerId: aim.pointerId },
        run: run ? {
          mode: run.mode, seed: run.seed, arrowIndex: run.arrowIndex, arrowsTotal: run.arrowsTotal,
          phase: run.phase, score: run.score, hits: run.hits, streak: run.streak, maxStreak: run.maxStreak,
          ears: run.ears, farHits: run.farHits, nearHits: run.nearHits, midHits: run.midHits, misses: run.misses,
          bonusTotal: run.bonusTotal, windSeq: run.windSeq.slice(), windLevel: run.windLevel,
          target: run.target, outcomes: run.outcomes.slice(),
          lastOutcome: run.lastOutcome ? { kind: run.lastOutcome.kind, jar: run.lastOutcome.jar || null, ear: run.lastOutcome.ear || null, reason: run.lastOutcome.reason || null, gain: run.lastOutcome.gain, pts: run.lastOutcome.pts || 0, bonus: run.lastOutcome.bonus || 0, streak: run.lastOutcome.streak || 0, hit: run.lastOutcome.hit } : null,
          shot: run.shot ? { x: run.shot.x, y: run.shot.y, vx: run.shot.vx, vy: run.shot.vy, t: run.shot.t, active: run.shot.active } : null
        } : null,
        context: { mode: runContext.mode, seed: runContext.seed, target: runContext.target, from: runContext.from, hasIncoming: !!runContext.incoming },
        pendingIncoming: pendingIncoming,
        lastResult: lastResult ? {
          score: lastResult.result.score, hits: lastResult.result.hits, arrowsTotal: lastResult.result.arrowsTotal,
          maxStreak: lastResult.result.maxStreak, ears: lastResult.result.ears, farHits: lastResult.result.farHits,
          misses: lastResult.result.misses, grade: lastResult.result.grade.label, gradeId: lastResult.result.grade.id,
          mode: lastResult.mode, modeKey: lastResult.cfg.key, isNew: lastResult.isNew, first: lastResult.first,
          seed: lastResult.result.seed, windSeq: lastResult.result.windSeq
        } : null,
        settings: St.getSettings(),
        storageOk: St.isPersistent(),
        audioCtx: A.hasContext(),
        audioEnabled: A.isEnabled(),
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
      while (left > 0.000001 && guard++ < 40000) {
        var d = Math.min(dtStep, left);
        nowSec += d;
        update(d);
        left -= d;
        if (state === 'HOME' || state === 'RESULT') break;
      }
      return state;
    },
    startMode: function (mode) { startMode(mode); },
    retry: function () { if (state === 'RESULT') retry(); },
    goHome: function () { goHome(); },
    setAim: function (phi, power) {
      if (typeof phi === 'number' && isFinite(phi)) aim.phi = E.clamp(phi, E.ELEV_MIN, E.ELEV_MAX);
      if (typeof power === 'number' && isFinite(power)) aim.power = E.clamp(power, 0, 1);
      return { phi: aim.phi, power: aim.power };
    },
    fire: function () {
      if (state !== 'READY') return false;
      return fireShot(aim.phi, aim.power);
    },
    drawCardToDataURL: function (data) {
      var cv = document.createElement('canvas');
      S.drawCard(cv, data);
      var url = cv.toDataURL('image/png');
      return { w: cv.width, h: cv.height, prefix: url.slice(0, 22), len: url.length };
    },
    simulate: function (opts) { return E.simulateShot(opts); }
  };

  boot();
})(window);
