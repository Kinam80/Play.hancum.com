/* =====================================================================
   문방구 뽑기방 — 공유 문구 · 도전장 URL 인코딩/검증 · 결과 카드 Canvas(1080×1350)
   외부 이미지·폰트·라이브러리 0
   ===================================================================== */
(function (root) {
  'use strict';
  var BASE_URL = 'https://play.hancum.com/games/ppopgi/';
  var PALETTE = {
    paper: '#FFF8E6', ink: '#2A2118', teal: '#2F8F83', red: '#D2452F',
    ochre: '#E2A93B', muted: '#6B5C49', sky: '#CFE8E4', cream: '#FFF8E6'
  };
  var FONT = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", "Noto Sans CJK KR", sans-serif';
  var URL_MODE = { b: 'basic', d: 'daily' };
  var MODE_URL = { basic: 'b', daily: 'd' };
  var ALLOWED_CH = /[가-힣A-Za-z0-9_ ]/;

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function kstSeed(ts) {
    var d = ts instanceof Date ? ts : new Date(ts || Date.now());
    var k = new Date(d.getTime() + 9 * 3600 * 1000);
    return k.getUTCFullYear() * 10000 + (k.getUTCMonth() + 1) * 100 + k.getUTCDate();
  }
  function randSeed() {
    try {
      if (root.crypto && root.crypto.getRandomValues) return root.crypto.getRandomValues(new Uint32Array(1))[0] >>> 0;
    } catch (e) { /* ignore */ }
    return ((Date.now() ^ (Math.random() * 4294967296)) >>> 0);
  }

  /* ---------- 닉네임 정리 (최대 8자 · 허용 문자만, 금지 문자 있으면 통째로 버림) ---------- */
  function sanitizeName(raw) {
    if (raw == null) return '';
    var s = String(raw).trim();
    if (!s) return '';
    if (/[<>"'`&;\\\/]/.test(s)) return '';
    var chars = Array.from(s);
    var out = [];
    for (var i = 0; i < chars.length; i++) {
      if (ALLOWED_CH.test(chars[i])) out.push(chars[i]);
      if (out.length >= 8) break;
    }
    return out.join('').trim().slice(0, 8);
  }
  function toInt(v, min, max) {
    if (v == null) return null;
    v = String(v).trim();
    if (!/^[0-9]{1,9}$/.test(v)) return null;
    var n = parseInt(v, 10);
    if (!isFinite(n) || n < min || n > max) return null;
    return n;
  }

  /* ---------- URL 파라미터 파싱·검증 (실패한 파라미터만 무시하고 기본값) ---------- */
  function parseParams(search) {
    var q;
    try { q = new URLSearchParams(search || ''); } catch (e) { q = new URLSearchParams(''); }
    var vRaw = q.get('v');
    var mRaw = q.get('m');
    var modeKey = mRaw === 'd' ? 'd' : 'b';
    var mode = modeKey === 'd' ? 'daily' : 'basic';
    var seed = toInt(q.get('s'), 0, 999999999);
    var target = toInt(q.get('t'), 0, 150);
    var caught = toInt(q.get('p'), 0, 5);
    var name = sanitizeName(q.get('n'));
    var v = vRaw === '1' ? 1 : 0;
    var hasAnyChallenge = (vRaw != null || mRaw != null || q.get('s') != null || q.get('t') != null || q.get('p') != null || q.get('n') != null);
    var incoming = null;
    if (v === 1 && target !== null) {
      incoming = {
        from: name, target: target, caught: caught == null ? 0 : caught,
        mode: modeKey, seed: modeKey === 'd' ? kstSeed() : (seed == null ? randSeed() : seed)
      };
    }
    return {
      v: v, hasAnyChallenge: hasAnyChallenge, mode: mode, modeKey: modeKey,
      seed: seed, target: target, caught: caught, name: name, incoming: incoming
    };
  }

  /* ---------- 도전장 URL (n은 맨 뒤 — 채팅앱이 이름에서 링크를 끊어도 점수는 남는다) ---------- */
  function buildChallengeUrl(o) {
    o = o || {};
    var mk = MODE_URL[o.mode] || o.mode || 'b';
    if (mk !== 'b' && mk !== 'd') mk = 'b';
    var seed = Math.floor(Math.abs(o.seed || 0)) % 1000000000;
    var score = Math.max(0, Math.min(150, Math.floor(o.score || 0)));
    var caught = Math.max(0, Math.min(5, Math.floor(o.caught || 0)));
    var name = sanitizeName(o.name);
    var u = BASE_URL + '?v=1&m=' + mk + '&s=' + seed + '&t=' + score + '&p=' + caught;
    if (name) u += '&n=' + encodeURIComponent(name);
    return u;
  }

  function oneLinePhrase(o) {
    return '뽑기 ' + (o.score || 0) + '점 · ' + (o.caught || 0) + '/5개';
  }

  function buildShareText(o) {
    var prize = o.bestPrizeName ? ' · 최고 상품 ' + o.bestPrizeName : '';
    return '🕹️ 문방구 뽑기방 · ' + o.modeLabel + '\n' +
      oneLinePhrase(o) + prize + ' · 「' + o.gradeLabel + '」\n' +
      '"' + o.meme + '"\n' +
      '👉 ' + o.url;
  }
  function buildVictoryText(o) {
    return '🕹️ 문방구 뽑기방 · 도전 성공!\n' +
      o.fromName + ' 님의 ' + o.target + '점을 ' + o.score + '점으로 넘었다\n' +
      '"' + o.meme + '"\n' +
      '👉 ' + o.url;
  }
  function compareText(o) {
    var from = o.fromName || '친구';
    var tail = o.score > o.target ? '이겼다! 🎉' : (o.score < o.target ? '졌다… 다시!' : '비겼다!');
    return from + ' ' + o.target + '점 vs 나 ' + o.score + '점 — ' + tail;
  }
  function compareClass(score, target) {
    return score > target ? 'win' : (score < target ? 'lose' : 'tie');
  }

  /* ---------- 결과 카드 Canvas (1080×1350) ---------- */
  function grainPrng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  /* 카드용 상품 그림 (판정 원 위) */
  function cardPrize(c, id, x, y, r) {
    c.save();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    if (id === 'marbles') {
      c.beginPath(); c.arc(x, y, r * 0.94, 0, Math.PI * 2); c.fillStyle = '#EAD6A8'; c.fill();
      c.lineWidth = Math.max(3, r * 0.14); c.strokeStyle = PALETTE.ink; c.stroke();
      var cols = ['#2F8F83', '#D2452F', '#E2A93B'];
      for (var i = 0; i < 3; i++) {
        var mx = x + (i - 1) * r * 0.5, my = y + (i === 1 ? -r * 0.05 : r * 0.2);
        c.beginPath(); c.arc(mx, my, r * 0.34, 0, Math.PI * 2); c.fillStyle = cols[i]; c.fill();
        c.lineWidth = Math.max(2, r * 0.09); c.strokeStyle = PALETTE.ink; c.stroke();
        c.beginPath(); c.arc(mx - r * 0.1, my - r * 0.1, r * 0.09, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill();
      }
    } else if (id === 'ttakji') {
      c.beginPath(); c.arc(x, y, r * 0.94, 0, Math.PI * 2); c.fillStyle = '#F1E2BE'; c.fill();
      c.lineWidth = Math.max(3, r * 0.14); c.strokeStyle = PALETTE.ink; c.stroke();
      c.save(); c.translate(x - r * 0.12, y + r * 0.08); c.rotate(-0.25);
      c.fillStyle = '#D2452F'; rr(c, -r * 0.5, -r * 0.5, r, r, r * 0.12); c.fill();
      c.lineWidth = Math.max(2, r * 0.09); c.strokeStyle = PALETTE.ink; c.stroke(); c.restore();
      c.save(); c.translate(x + r * 0.16, y - r * 0.1); c.rotate(0.3);
      c.fillStyle = '#E2A93B'; rr(c, -r * 0.46, -r * 0.46, r * 0.92, r * 0.92, r * 0.12); c.fill();
      c.lineWidth = Math.max(2, r * 0.09); c.strokeStyle = PALETTE.ink; c.stroke(); c.restore();
    } else if (id === 'eraser') {
      c.beginPath(); c.arc(x, y, r * 0.94, 0, Math.PI * 2); c.fillStyle = '#E4F2EF'; c.fill();
      c.lineWidth = Math.max(3, r * 0.14); c.strokeStyle = PALETTE.ink; c.stroke();
      rr(c, x - r * 0.7, y - r * 0.46, r * 1.4, r * 0.92, r * 0.16); c.fillStyle = '#FFFDF5'; c.fill();
      c.lineWidth = Math.max(2, r * 0.11); c.strokeStyle = PALETTE.ink; c.stroke();
      c.fillStyle = PALETTE.teal; c.fillRect(x - r * 0.7, y - r * 0.12, r * 1.4, r * 0.26);
      c.fillStyle = PALETTE.ink; c.font = '800 ' + Math.round(r * 0.34) + 'px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('지우개', x, y + r * 0.28);
    } else if (id === 'plush') {
      c.beginPath(); c.arc(x - r * 0.62, y - r * 0.62, r * 0.36, 0, Math.PI * 2); c.fillStyle = '#B9793F'; c.fill();
      c.lineWidth = Math.max(2, r * 0.12); c.strokeStyle = PALETTE.ink; c.stroke();
      c.beginPath(); c.arc(x + r * 0.62, y - r * 0.62, r * 0.36, 0, Math.PI * 2); c.fillStyle = '#B9793F'; c.fill(); c.stroke();
      c.beginPath(); c.arc(x, y, r * 0.82, 0, Math.PI * 2); c.fillStyle = '#C98A4B'; c.fill(); c.stroke();
      c.beginPath(); c.ellipse(x, y + r * 0.28, r * 0.34, r * 0.26, 0, 0, Math.PI * 2); c.fillStyle = '#F2DDB8'; c.fill(); c.stroke();
      c.beginPath(); c.arc(x - r * 0.3, y - r * 0.16, r * 0.1, 0, Math.PI * 2); c.fillStyle = PALETTE.ink; c.fill();
      c.beginPath(); c.arc(x + r * 0.3, y - r * 0.16, r * 0.1, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(x, y + r * 0.2, r * 0.11, 0, Math.PI * 2); c.fillStyle = PALETTE.ink; c.fill();
    } else {
      /* 로봇 */
      c.beginPath(); c.arc(x, y, r * 0.94, 0, Math.PI * 2); c.fillStyle = '#D9E7E4'; c.fill();
      c.lineWidth = Math.max(3, r * 0.14); c.strokeStyle = PALETTE.ink; c.stroke();
      c.beginPath(); c.moveTo(x, y - r * 0.62); c.lineTo(x, y - r * 0.88); c.strokeStyle = PALETTE.ink; c.lineWidth = Math.max(2, r * 0.1); c.stroke();
      c.beginPath(); c.arc(x, y - r * 0.92, r * 0.12, 0, Math.PI * 2); c.fillStyle = PALETTE.red; c.fill(); c.stroke();
      rr(c, x - r * 0.58, y - r * 0.52, r * 1.16, r * 0.98, r * 0.16); c.fillStyle = '#9FC7C1'; c.fill(); c.stroke();
      rr(c, x - r * 0.4, y - r * 0.3, r * 0.3, r * 0.24, r * 0.05); c.fillStyle = PALETTE.ink; c.fill();
      rr(c, x + r * 0.1, y - r * 0.3, r * 0.3, r * 0.24, r * 0.05); c.fill();
      c.beginPath(); c.arc(x + r * 0.74, y - r * 0.05, r * 0.26, 0, Math.PI * 2); c.fillStyle = 'none'; c.lineWidth = Math.max(2, r * 0.1); c.strokeStyle = PALETTE.ochre; c.stroke();
    }
    c.restore();
  }

  function drawCard(canvas, d) {
    var W = 1080, H = 1350;
    d = d || {};
    canvas.width = W; canvas.height = H;
    var c = canvas.getContext('2d');
    var i;

    /* 크림 배경 + 종이 결 */
    c.fillStyle = PALETTE.paper; c.fillRect(0, 0, W, H);
    var rnd = grainPrng(20270102);
    for (i = 0; i < 420; i++) {
      var gx = rnd() * W, gy = rnd() * H, gl = 6 + rnd() * 24;
      c.strokeStyle = 'rgba(107,92,73,' + (0.03 + rnd() * 0.05).toFixed(3) + ')';
      c.lineWidth = 1 + rnd() * 1.5;
      c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx + gl, gy + (rnd() - 0.5) * 6); c.stroke();
    }

    /* 상단 띠 (청록 · 노랑 · 빨강) */
    var bw = W / 3;
    c.fillStyle = PALETTE.teal; c.fillRect(0, 0, bw, 26);
    c.fillStyle = PALETTE.ochre; c.fillRect(bw, 0, bw, 26);
    c.fillStyle = PALETTE.red; c.fillRect(bw * 2, 0, bw, 26);

    /* 테두리 */
    c.strokeStyle = PALETTE.ink; c.lineWidth = 6;
    rr(c, 34, 44, W - 68, H - 88, 34); c.stroke();
    c.strokeStyle = 'rgba(42,33,24,.28)'; c.lineWidth = 2;
    rr(c, 52, 62, W - 104, H - 124, 24); c.stroke();

    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = PALETTE.ink;
    c.font = '800 42px ' + FONT;
    c.fillText('PLAY.HANCUM.COM · 문방구 뽑기방', W / 2, 110, W - 120);

    /* ---------- 기계 일러스트 y 200~580 ---------- */
    var mx = 150, mw = 780, my = 200, mh = 370;
    /* 간판 */
    rr(c, mx + 90, my, mw - 180, 56, 14); c.fillStyle = PALETTE.teal; c.fill();
    c.lineWidth = 5; c.strokeStyle = PALETTE.ink; c.stroke();
    c.fillStyle = PALETTE.cream; c.font = '900 32px ' + FONT;
    c.fillText('문방구 뽑기방', mx + mw / 2, my + 30);
    for (i = 0; i < 6; i++) {
      var bx = mx + 140 + i * 100;
      c.beginPath(); c.arc(bx, my + 8, 8, 0, Math.PI * 2);
      c.fillStyle = i % 2 ? PALETTE.ochre : PALETTE.cream; c.fill();
      c.lineWidth = 2; c.strokeStyle = PALETTE.ink; c.stroke();
    }
    /* 유리 진열장 */
    var gx0 = mx + 20, gy0 = my + 68, gw = mw - 40, gh = 262;
    rr(c, gx0, gy0, gw, gh, 16); c.fillStyle = PALETTE.sky; c.fill();
    c.lineWidth = 6; c.strokeStyle = PALETTE.ink; c.stroke();
    /* 유리 반사 */
    c.save(); rr(c, gx0, gy0, gw, gh, 16); c.clip();
    c.fillStyle = 'rgba(255,255,255,.30)';
    c.beginPath(); c.moveTo(gx0 + 90, gy0); c.lineTo(gx0 + 190, gy0); c.lineTo(gx0 + 40, gy0 + gh); c.lineTo(gx0 - 60, gy0 + gh); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(gx0 + 250, gy0); c.lineTo(gx0 + 290, gy0); c.lineTo(gx0 + 140, gy0 + gh); c.lineTo(gx0 + 100, gy0 + gh); c.closePath(); c.fill();
    c.restore();
    /* 레일 + 집게 */
    var railY = gy0 + 22;
    c.strokeStyle = PALETTE.ink; c.lineWidth = 9; c.lineCap = 'round';
    c.beginPath(); c.moveTo(gx0 + 22, railY); c.lineTo(gx0 + gw - 22, railY); c.stroke();
    var cxClaw = gx0 + 330;
    rr(c, cxClaw - 34, railY - 6, 68, 34, 10); c.fillStyle = PALETTE.ochre; c.fill(); c.lineWidth = 5; c.strokeStyle = PALETTE.ink; c.stroke();
    c.strokeStyle = PALETTE.ink; c.lineWidth = 6;
    c.beginPath(); c.moveTo(cxClaw, railY + 28); c.lineTo(cxClaw, railY + 86); c.stroke();
    /* 잡은 로봇 */
    var heldY = railY + 130;
    c.beginPath(); c.moveTo(cxClaw - 46, railY + 86); c.quadraticCurveTo(cxClaw - 70, heldY - 30, cxClaw - 32, heldY + 8); c.stroke();
    c.beginPath(); c.moveTo(cxClaw + 46, railY + 86); c.quadraticCurveTo(cxClaw + 70, heldY - 30, cxClaw + 32, heldY + 8); c.stroke();
    c.beginPath(); c.moveTo(cxClaw, railY + 86); c.lineTo(cxClaw, heldY + 24); c.stroke();
    cardPrize(c, 'robot', cxClaw, heldY, 40);
    /* 바닥 진열 상품 4종 남음 */
    var floorY = gy0 + gh - 8;
    var shelf = [['marbles', gx0 + 100, 26], ['ttakji', gx0 + 175, 28], ['eraser', gx0 + 470, 30], ['plush', gx0 + 555, 35]];
    for (i = 0; i < shelf.length; i++) cardPrize(c, shelf[i][0], shelf[i][1], floorY - shelf[i][2], shelf[i][2]);
    /* 출구 */
    rr(c, gx0 + 18, floorY - 58, 64, 58, 8); c.fillStyle = '#3A2A20'; c.fill(); c.lineWidth = 4; c.strokeStyle = PALETTE.ink; c.stroke();
    c.fillStyle = PALETTE.cream; c.font = '800 20px ' + FONT; c.fillText('출구', gx0 + 50, floorY - 26);
    /* 바닥선 */
    c.strokeStyle = PALETTE.ink; c.lineWidth = 5;
    c.beginPath(); c.moveTo(gx0 + 8, floorY); c.lineTo(gx0 + gw - 8, floorY); c.stroke();

    /* ---------- 점수 620~800 ---------- */
    var scoreStr = String(d.score == null ? 0 : d.score);
    c.font = '900 196px ' + FONT;
    var sw = c.measureText(scoreStr).width;
    c.font = '900 72px ' + FONT;
    var jw = c.measureText('점').width;
    var sx = W / 2 - (sw + 16 + jw) / 2;
    c.textAlign = 'left';
    c.fillStyle = PALETTE.ink;
    c.font = '900 196px ' + FONT;
    c.fillText(scoreStr, sx, 690);
    c.font = '900 72px ' + FONT;
    c.fillText('점', sx + sw + 16, 732);
    c.textAlign = 'center';

    /* 한 줄 요약 y 830 */
    c.fillStyle = PALETTE.ink;
    c.font = '800 56px ' + FONT;
    c.fillText('뽑기 ' + (d.score || 0) + '점 · ' + (d.caught || 0) + '/5개', W / 2, 830, W - 120);

    /* 등급 도장 900~1010 */
    c.save();
    c.translate(W / 2, 955);
    c.rotate(-3 * Math.PI / 180);
    var gtxt = '「 ' + (d.gradeLabel || '') + ' 」';
    c.font = '900 84px ' + FONT;
    var gw2 = Math.min(W - 110, c.measureText(gtxt).width + 92);
    var gh2 = 118;
    c.strokeStyle = PALETTE.red; c.lineWidth = 10;
    rr(c, -gw2 / 2, -gh2 / 2, gw2, gh2, 20); c.stroke();
    c.lineWidth = 3;
    rr(c, -gw2 / 2 + 13, -gh2 / 2 + 13, gw2 - 26, gh2 - 26, 11); c.stroke();
    c.fillStyle = PALETTE.red;
    c.fillText(gtxt, 0, 4, gw2 - 54);
    c.restore();

    /* 통계 3칸 1040~1130 */
    var stats = [
      { v: '뽑음 ' + (d.caught || 0) + '/5', l: '뽑은 상품' },
      { v: d.bestPrizeName ? (d.bestPrizeName + ' ' + (d.bestPrizePts || 0) + '점') : '—', l: '최고 상품' },
      { v: '미끄러짐 ' + (d.slipCount || 0), l: '미끄러짐' }
    ];
    var bw3 = 296, gap3 = 26, x0 = (W - (bw3 * 3 + gap3 * 2)) / 2, by = 1034;
    for (i = 0; i < 3; i++) {
      var bx3 = x0 + i * (bw3 + gap3);
      c.fillStyle = 'rgba(255,248,230,.9)';
      rr(c, bx3, by, bw3, 100, 22); c.fill();
      c.strokeStyle = PALETTE.ink; c.lineWidth = 4;
      rr(c, bx3, by, bw3, 100, 22); c.stroke();
      c.fillStyle = PALETTE.ink;
      c.font = '900 ' + (i === 1 ? 38 : 46) + 'px ' + FONT;
      c.fillText(stats[i].v, bx3 + bw3 / 2, by + 42, bw3 - 24);
      c.fillStyle = PALETTE.muted;
      c.font = '800 24px ' + FONT;
      c.fillText(stats[i].l, bx3 + bw3 / 2, by + 80);
    }

    /* 밈 한 줄 1160~1200 */
    c.fillStyle = PALETTE.ink;
    c.font = '900 50px ' + FONT;
    c.fillText('"' + (d.meme || '') + '"', W / 2, 1168, W - 120);

    /* 날짜 (+ 이름은 입력한 경우에만) 1220 */
    var sub = (d.dateStr || '') + (d.name ? ' · ' + d.name + ' 님' : '');
    c.fillStyle = PALETTE.muted;
    c.font = '700 36px ' + FONT;
    c.fillText(sub, W / 2, 1220);

    /* 하단 URL 1270~1310 */
    c.fillStyle = PALETTE.ochre;
    rr(c, W / 2 - 320, 1248, 640, 8, 4); c.fill();
    c.fillStyle = PALETTE.ink;
    c.font = '900 36px ' + FONT;
    c.fillText('play.hancum.com/games/ppopgi/', W / 2, 1280);

    return canvas;
  }

  function blobFromDataUrl(dataUrl) {
    var parts = String(dataUrl).split(',');
    var mime = /data:([^;]+)/.exec(parts[0]);
    var bin = atob(parts[1]);
    var len = bin.length;
    var arr = new Uint8Array(len);
    for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime ? mime[1] : 'image/png' });
  }
  function cardBlob(canvas) {
    return new Promise(function (resolve, reject) {
      try {
        if (canvas.toBlob) {
          canvas.toBlob(function (b) {
            if (b) { resolve(b); return; }
            try { resolve(blobFromDataUrl(canvas.toDataURL('image/png'))); } catch (e) { reject(e); }
          }, 'image/png');
        } else {
          resolve(blobFromDataUrl(canvas.toDataURL('image/png')));
        }
      } catch (e) { reject(e); }
    });
  }

  root.PpopgiShare = {
    BASE_URL: BASE_URL, PALETTE: PALETTE, FONT: FONT, URL_MODE: URL_MODE, MODE_URL: MODE_URL,
    sanitizeName: sanitizeName, toInt: toInt, parseParams: parseParams,
    buildChallengeUrl: buildChallengeUrl, oneLinePhrase: oneLinePhrase,
    buildShareText: buildShareText, buildVictoryText: buildVictoryText,
    compareText: compareText, compareClass: compareClass,
    drawCard: drawCard, cardBlob: cardBlob
  };
})(typeof window !== 'undefined' ? window : globalThis);
