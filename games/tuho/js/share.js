/* =====================================================================
   한 발 투호 — 공유 문구 · 도전장 URL 인코딩/검증 · 결과 카드 Canvas(1080×1350)
   외부 이미지·폰트·라이브러리 0
   ===================================================================== */
(function (root) {
  'use strict';
  var BASE_URL = 'https://play.hancum.com/games/tuho/';
  var PALETTE = {
    paper: '#F6EFDD', ink: '#2A2118', red: '#D2452F', green: '#2F6B4F',
    ochre: '#E2A93B', cream: '#FFF8E6', muted: '#6B5C49'
  };
  var FONT = '"Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  var URL_MODE = { b: 'basic', d: 'daily', w: 'windday', p: 'practice' };
  var MODE_URL = { basic: 'b', daily: 'd', windday: 'w', practice: 'p' };
  var ALLOWED_CH = /[가-힣A-Za-z0-9_ ]/;

  /* ---------- 닉네임 정리 (최대 8자, HTML/스크립트 문자 제거) ---------- */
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

  /* ---------- URL 파라미터 파싱·검증 (형식·범위 위반은 그 파라미터만 무시) ---------- */
  function parseParams(search) {
    var q;
    try { q = new URLSearchParams(search || ''); } catch (e) { q = new URLSearchParams(''); }
    var vRaw = q.get('v');
    var mRaw = q.get('m');
    var mode = URL_MODE[mRaw] || 'basic';
    var modeKey = URL_MODE[mRaw] ? mRaw : 'b';
    var seed = toInt(q.get('s'), 0, 999999999);
    var target = toInt(q.get('t'), 0, 999);
    var hits = toInt(q.get('h'), 0, 10);
    var name = sanitizeName(q.get('n'));
    var v = vRaw === '1' ? 1 : 0;
    var hasAnyChallenge = (vRaw != null || q.get('s') != null || q.get('t') != null);
    var incoming = null;
    if (v === 1 && seed !== null && target !== null) {
      incoming = {
        from: name, target: target, hits: hits == null ? 0 : hits,
        mode: mode, modeKey: modeKey, seed: seed
      };
    }
    return {
      v: v, hasAnyChallenge: hasAnyChallenge, mode: mode, modeKey: modeKey,
      seed: seed, target: target, hits: hits, name: name, incoming: incoming
    };
  }

  /* ---------- 도전장 URL (n은 맨 뒤 — 채팅앱이 이름에서 링크를 끊어도 점수는 남음) ---------- */
  function buildChallengeUrl(o) {
    o = o || {};
    var mk = MODE_URL[o.mode] || 'b';
    var seed = Math.max(0, Math.min(999999999, Math.floor(o.seed || 0)));
    var score = Math.max(0, Math.min(999, Math.floor(o.score || 0)));
    var hits = Math.max(0, Math.min(10, Math.floor(o.hits || 0)));
    var name = sanitizeName(o.name);
    var u = BASE_URL + '?v=1&m=' + mk + '&s=' + seed + '&t=' + score + '&h=' + hits;
    if (name) u += '&n=' + encodeURIComponent(name);
    return u;
  }

  function oneLinePhrase(o) {
    return '투호 ' + (o.arrows || 10) + '발 ' + o.score + '점';
  }

  function buildShareText(o) {
    var arrows = o.arrows || 10;
    return '🏹 한 발 투호 · ' + o.modeLabel + '\n' +
      '투호 ' + arrows + '발 ' + o.score + '점 · 명중 ' + o.hits + '/' + arrows + ' · 최고 ' + o.maxStreak + '연속 · 「' + o.gradeLabel + '」\n' +
      '"' + o.meme + '"\n' +
      '👉 ' + o.url;
  }

  function buildVictoryText(o) {
    return '🏹 한 발 투호 · 도전 성공!\n' +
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
  function hw(jar, y) {
    var s = (y - jar.rimY) / jar.height;
    if (s < 0) s = 0; else if (s > 1) s = 1;
    if (s < 0.32) {
      var t = s / 0.32;
      return jar.rx + (jar.belly - jar.rx) * (1 - (1 - t) * (1 - t));
    }
    var t2 = (s - 0.32) / 0.68;
    var e = t2 < 0.5 ? 2 * t2 * t2 : 1 - Math.pow(-2 * t2 + 2, 2) / 2;
    return jar.belly + (jar.foot - jar.belly) * e;
  }

  /* 카드용 항아리 일러스트 — 게임 좌표(390×844)를 k배해 옮긴다 */
  function drawCardJar(c, jar, mapX, mapY, k) {
    var i, s, y, w;
    var X = function (x) { return mapX(jar.cx) + x * k; };
    var Y = function (yy) { return mapY(yy); };
    var N = 16;

    /* 그림자 */
    c.save();
    c.fillStyle = 'rgba(42,33,24,.16)';
    c.beginPath();
    c.ellipse(X(0), Y(jar.baseY) + 2, jar.belly * k * 0.95, 9 * k * 0.5, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();

    /* 몸통 */
    c.beginPath();
    c.moveTo(X(-jar.rx), Y(jar.rimY));
    for (i = 1; i <= N; i++) {
      s = i / N; y = jar.rimY + s * jar.height; w = hw(jar, y);
      c.lineTo(X(-w), Y(y));
    }
    for (i = N; i >= 0; i--) {
      s = i / N; y = jar.rimY + s * jar.height; w = hw(jar, y);
      c.lineTo(X(w), Y(y));
    }
    c.closePath();
    var bg = c.createLinearGradient(X(-jar.belly), 0, X(jar.belly), 0);
    bg.addColorStop(0, '#5C3320');
    bg.addColorStop(0.42, '#A6653A');
    bg.addColorStop(0.68, '#8A4E2B');
    bg.addColorStop(1, '#4F2A17');
    c.fillStyle = bg;
    c.fill();
    c.lineJoin = 'round';
    c.lineWidth = Math.max(4, 3.4 * k * 0.85);
    c.strokeStyle = PALETTE.ink;
    c.stroke();

    /* 배 점 문양 (1·2·3개) */
    var dy = jar.rimY + jar.height * 0.56;
    var dotR = 4.4 * k * 0.62;
    var gap = 11 * k * 0.62;
    for (i = 0; i < jar.dots; i++) {
      var ox = (i - (jar.dots - 1) / 2) * gap * 2;
      c.beginPath();
      c.arc(X(ox), Y(dy), dotR, 0, Math.PI * 2);
      c.fillStyle = PALETTE.cream;
      c.fill();
      c.lineWidth = Math.max(2, 1.4 * k);
      c.strokeStyle = PALETTE.ink;
      c.stroke();
    }

    /* 먼 항아리 귀 고리 2개 */
    if (jar.id === 'far') {
      var ears = [{ cx: 271, cy: 542 }, { cx: 337, cy: 542 }];
      for (i = 0; i < ears.length; i++) {
        var ex = mapX(ears[i].cx);
        var ey = Y(ears[i].cy);
        c.beginPath();
        c.arc(ex, ey, 13 * k, 0, Math.PI * 2);
        c.fillStyle = '#B9793F';
        c.fill();
        c.lineWidth = Math.max(4, 2.4 * k);
        c.strokeStyle = PALETTE.ink;
        c.stroke();
        c.beginPath();
        c.arc(ex, ey, 8 * k, 0, Math.PI * 2);
        c.fillStyle = '#2A1810';
        c.fill();
        c.lineWidth = Math.max(2, 1.4 * k);
        c.strokeStyle = PALETTE.ink;
        c.stroke();
      }
    }

    /* 입구(입술면 타원) — 림 두께 5px 상당 */
    c.beginPath();
    c.ellipse(X(0), Y(jar.rimY), jar.rx * k + Math.max(4, 5 * k * 0.55), jar.ry * k + Math.max(3, 2.2 * k), 0, 0, Math.PI * 2);
    c.fillStyle = '#C98A4B';
    c.fill();
    c.lineWidth = Math.max(3, 2 * k);
    c.strokeStyle = PALETTE.ink;
    c.stroke();
    c.beginPath();
    c.ellipse(X(0), Y(jar.rimY), Math.max(2, jar.rx * k - 3), Math.max(1, jar.ry * k - 2), 0, 0, Math.PI * 2);
    c.fillStyle = '#2A1810';
    c.fill();
  }

  function drawCard(canvas, d) {
    var W = 1080, H = 1350;
    d = d || {};
    var arrows = d.arrows || 10;
    canvas.width = W; canvas.height = H;
    var c = canvas.getContext('2d');
    var i;

    /* 한지 배경 + 결 */
    c.fillStyle = PALETTE.paper; c.fillRect(0, 0, W, H);
    var rnd = grainPrng(20270101);
    for (i = 0; i < 460; i++) {
      var gx = rnd() * W, gy = rnd() * H, gl = 6 + rnd() * 24;
      c.strokeStyle = 'rgba(150,120,70,' + (0.03 + rnd() * 0.05).toFixed(3) + ')';
      c.lineWidth = 1 + rnd() * 1.5;
      c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx + gl, gy + (rnd() - 0.5) * 6); c.stroke();
    }

    /* 상단 단청 띠(적·청·황) */
    var bw = W / 3;
    c.fillStyle = PALETTE.red; c.fillRect(0, 0, bw, 26);
    c.fillStyle = PALETTE.green; c.fillRect(bw, 0, bw, 26);
    c.fillStyle = PALETTE.ochre; c.fillRect(bw * 2, 0, bw, 26);

    /* 테두리 */
    c.strokeStyle = PALETTE.ink; c.lineWidth = 6;
    rr(c, 34, 44, W - 68, H - 88, 34); c.stroke();
    c.strokeStyle = 'rgba(42,33,24,.32)'; c.lineWidth = 2;
    rr(c, 52, 62, W - 104, H - 124, 24); c.stroke();

    c.textAlign = 'center'; c.textBaseline = 'middle';

    /* 상단 라벨 y 110 */
    c.fillStyle = PALETTE.ink;
    c.font = '800 42px ' + FONT;
    c.fillText('PLAY.HANCUM.COM · 한 발 투호', W / 2, 110);

    /* 항아리 일러스트 y 220~560 */
    var k = 1.9;
    var mapX = function (x) { return 108.7 + k * x; };
    var mapY = function (y) { return 217 + k * (y - 524); };
    /* 궤적 점선 장식 */
    for (i = 0; i <= 15; i++) {
      var t = i / 15;
      var tx = (1 - t) * (1 - t) * 96 + 2 * (1 - t) * t * 300 + t * t * (mapX(304) - 6);
      var ty = (1 - t) * (1 - t) * 548 + 2 * (1 - t) * t * 96 + t * t * (mapY(524) - 8);
      c.beginPath();
      c.arc(tx, ty, i === 15 ? 12 : 7, 0, Math.PI * 2);
      c.fillStyle = i === 15 ? PALETTE.red : 'rgba(47,107,79,' + (0.85 - t * 0.5).toFixed(3) + ')';
      c.fill();
    }
    var jars = (root.TuhoEngine && root.TuhoEngine.JARS) || [];
    for (i = jars.length - 1; i >= 0; i--) drawCardJar(c, jars[i], mapX, mapY, k);

    /* 점수 620~800 */
    var scoreStr = String(d.score == null ? 0 : d.score);
    c.font = '900 196px ' + FONT;
    var sw = c.measureText(scoreStr).width;
    c.font = '900 76px ' + FONT;
    var jw = c.measureText('점').width;
    var sx = W / 2 - (sw + 16 + jw) / 2;
    c.textAlign = 'left';
    c.fillStyle = PALETTE.ink;
    c.font = '900 196px ' + FONT;
    c.fillText(scoreStr, sx, 700);
    c.font = '900 76px ' + FONT;
    c.fillText('점', sx + sw + 16, 744);
    c.textAlign = 'center';

    /* 한 줄 요약 y 830 */
    c.fillStyle = PALETTE.ink;
    c.font = '800 52px ' + FONT;
    c.fillText('투호 ' + arrows + '발 ' + (d.score || 0) + '점 · 명중 ' + (d.hits || 0) + '/' + arrows, W / 2, 832, W - 120);

    /* 등급 도장 900~1010 */
    c.save();
    c.translate(W / 2, 952);
    c.rotate(-3 * Math.PI / 180);
    var gtxt = '「 ' + (d.gradeLabel || '') + ' 」';
    c.font = '900 84px ' + FONT;
    var gw = Math.min(W - 110, c.measureText(gtxt).width + 92);
    var gh = 118;
    c.strokeStyle = PALETTE.red; c.lineWidth = 10;
    rr(c, -gw / 2, -gh / 2, gw, gh, 20); c.stroke();
    c.lineWidth = 3;
    rr(c, -gw / 2 + 13, -gh / 2 + 13, gw - 26, gh - 26, 11); c.stroke();
    c.fillStyle = PALETTE.red;
    c.fillText(gtxt, 0, 4, gw - 54);
    c.restore();

    /* 통계 3칸 1040~1130 */
    var stats = [
      { v: (d.hits || 0) + '/' + arrows, l: '명중' },
      { v: String(d.maxStreak || 0), l: '최고 연속' },
      { v: String(d.ears || 0), l: '귀' }
    ];
    var bw3 = 296, gap3 = 30, x0 = (W - (bw3 * 3 + gap3 * 2)) / 2, by = 1032;
    for (i = 0; i < 3; i++) {
      var bx = x0 + i * (bw3 + gap3);
      c.fillStyle = 'rgba(255,248,230,.9)';
      rr(c, bx, by, bw3, 104, 22); c.fill();
      c.strokeStyle = PALETTE.ink; c.lineWidth = 4;
      rr(c, bx, by, bw3, 104, 22); c.stroke();
      c.fillStyle = PALETTE.ink;
      c.font = '900 50px ' + FONT;
      c.fillText(stats[i].v, bx + bw3 / 2, by + 38, bw3 - 24);
      c.fillStyle = PALETTE.muted;
      c.font = '800 26px ' + FONT;
      c.fillText(stats[i].l, bx + bw3 / 2, by + 80);
    }

    /* 밈 한 줄 1160~1200 */
    c.fillStyle = PALETTE.ink;
    c.font = '900 50px ' + FONT;
    c.fillText('"' + (d.meme || '') + '"', W / 2, 1168, W - 120);

    /* 날짜 (+이름 선택) 1220 */
    var sub = (d.dateStr || '') + (d.name ? ' · ' + d.name + ' 님' : '');
    c.fillStyle = PALETTE.muted;
    c.font = '700 36px ' + FONT;
    c.fillText(sub, W / 2, 1220);

    /* 하단 URL 1250~1280 (안쪽 테두리 안에 들어오게) */
    c.fillStyle = PALETTE.ochre;
    rr(c, W / 2 - 320, 1244, 640, 8, 4); c.fill();
    c.fillStyle = PALETTE.ink;
    c.font = '900 36px ' + FONT;
    c.fillText('play.hancum.com/games/tuho/', W / 2, 1274);

    return canvas;
  }

  function cardBlob(canvas) {
    return new Promise(function (resolve, reject) {
      try {
        if (canvas.toBlob) {
          canvas.toBlob(function (b) {
            if (b) { resolve(b); return; }
            try { resolve(dataUrlToBlob(canvas.toDataURL('image/png'))); } catch (e) { reject(e); }
          }, 'image/png');
        } else {
          resolve(dataUrlToBlob(canvas.toDataURL('image/png')));
        }
      } catch (e) { reject(e); }
    });
  }
  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl).split(',');
    var mime = /data:([^;]+)/.exec(parts[0]);
    var bin = atob(parts[1]);
    var len = bin.length;
    var arr = new Uint8Array(len);
    for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime ? mime[1] : 'image/png' });
  }

  root.TuhoShare = {
    BASE_URL: BASE_URL, PALETTE: PALETTE, FONT: FONT, URL_MODE: URL_MODE, MODE_URL: MODE_URL,
    sanitizeName: sanitizeName, toInt: toInt, parseParams: parseParams,
    buildChallengeUrl: buildChallengeUrl, oneLinePhrase: oneLinePhrase,
    buildShareText: buildShareText, buildVictoryText: buildVictoryText,
    compareText: compareText, compareClass: compareClass,
    drawCard: drawCard, cardBlob: cardBlob
  };
})(typeof window !== 'undefined' ? window : globalThis);
