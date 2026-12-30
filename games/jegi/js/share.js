/* =====================================================================
   골목 제기왕 — 공유 문구 · 도전장 URL 인코딩/검증 · 결과 카드 Canvas(1080×1350)
   외부 이미지·폰트·라이브러리 0
   ===================================================================== */
(function (root) {
  'use strict';
  var BASE_URL = 'https://play.hancum.com/games/jegi/';
  var PALETTE = {
    paper: '#F6EFDD', ink: '#2A2118', red: '#D2452F', green: '#2F6B4F',
    ochre: '#E2A93B', cream: '#FFF8E6', muted: '#6B5C49'
  };
  var FONT = '"Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  var URL_MODE = { b: 'basic', c: 'challenge', d: 'daily' };
  var MODE_URL = { basic: 'b', challenge: 'c', daily: 'd' };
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

  /* ---------- URL 파라미터 파싱·검증 ---------- */
  function parseParams(search) {
    var q;
    try { q = new URLSearchParams(search || ''); } catch (e) { q = new URLSearchParams(''); }
    var vRaw = q.get('v');
    var mRaw = q.get('m');
    var mode = URL_MODE[mRaw] || 'basic';
    var seed = toInt(q.get('s'), 0, 999999999);
    var target = toInt(q.get('t'), 0, 999999);
    var kicks = toInt(q.get('k'), 0, 9999);
    var maxCombo = toInt(q.get('c'), 0, 9999);
    var name = sanitizeName(q.get('n'));
    var v = vRaw === '1' ? 1 : 0;
    var hasAnyChallenge = (vRaw != null || q.get('s') != null || q.get('t') != null);
    var incoming = null;
    if (v === 1 && seed !== null && target !== null) {
      incoming = {
        from: name, target: target,
        kicks: kicks == null ? 0 : kicks,
        maxCombo: maxCombo == null ? 0 : maxCombo,
        mode: mode, seed: seed
      };
    }
    return {
      v: v, hasAnyChallenge: hasAnyChallenge, mode: mode,
      modeKey: URL_MODE[mRaw] ? mRaw : 'b',
      seed: seed, target: target, kicks: kicks, maxCombo: maxCombo,
      name: name, incoming: incoming
    };
  }

  /* ---------- 도전장 URL (n은 맨 뒤 — 채팅앱이 이름에서 링크를 끊어도 점수는 남음) ---------- */
  function buildChallengeUrl(o) {
    o = o || {};
    var mk = MODE_URL[o.mode] || 'b';
    var seed = Math.max(0, Math.min(999999999, Math.floor(o.seed || 0)));
    var score = Math.max(0, Math.min(999999, Math.floor(o.score || 0)));
    var kicks = Math.max(0, Math.min(9999, Math.floor(o.kicks || 0)));
    var combo = Math.max(0, Math.min(9999, Math.floor(o.maxCombo || 0)));
    var name = sanitizeName(o.name);
    var u = BASE_URL + '?v=1&m=' + mk + '&s=' + seed + '&t=' + score + '&k=' + kicks + '&c=' + combo;
    if (name) u += '&n=' + encodeURIComponent(name);
    return u;
  }

  function buildShareText(o) {
    return '🎫 골목 제기왕 · ' + o.modeLabel + '\n' +
      o.score + '점 · ' + o.kicks + '개 · 최고 콤보 ' + o.maxCombo + ' · 「' + o.gradeLabel + '」\n' +
      '"' + o.meme + '"\n' +
      '👉 ' + o.url;
  }

  function buildVictoryText(o) {
    return '🎫 골목 제기왕 · 도전 성공!\n' +
      o.fromName + ' 님의 ' + o.target + '점을 ' + o.score + '점으로 넘었다\n' +
      '최고 콤보 ' + o.maxCombo + ' · 「' + o.gradeLabel + '」\n' +
      '👉 ' + o.url;
  }

  function compareText(o) {
    var from = o.fromName || '친구';
    var tail = o.score > o.target ? '이겼다! 🎉' : (o.score < o.target ? '졌다…' : '비겼다');
    return from + ' ' + o.target + '점 vs 나 ' + o.score + '점 — ' + tail;
  }

  /* ---------- 결과 카드 Canvas ---------- */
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

  function drawCard(canvas, d) {
    var story = !!d.story;
    var W = 1080, H = story ? 1920 : 1350;
    var dy = story ? 270 : 0;
    canvas.width = W; canvas.height = H;
    var c = canvas.getContext('2d');

    /* 한지 배경 + 결 */
    c.fillStyle = PALETTE.paper; c.fillRect(0, 0, W, H);
    var rnd = grainPrng(20261230);
    for (var i = 0; i < 460; i++) {
      var gx = rnd() * W, gy = rnd() * H, gl = 6 + rnd() * 24;
      c.strokeStyle = 'rgba(150,120,70,' + (0.03 + rnd() * 0.05).toFixed(3) + ')';
      c.lineWidth = 1 + rnd() * 1.5;
      c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx + gl, gy + (rnd() - 0.5) * 6); c.stroke();
    }

    /* 단청 삼색 띠 */
    var bw = W / 3;
    c.fillStyle = PALETTE.red; c.fillRect(0, 0, bw, 26);
    c.fillStyle = PALETTE.green; c.fillRect(bw, 0, bw, 26);
    c.fillStyle = PALETTE.ochre; c.fillRect(bw * 2, 0, bw, 26);

    /* 테두리 */
    c.strokeStyle = PALETTE.ink; c.lineWidth = 6;
    rr(c, 40, 40, W - 80, H - 80, 34); c.stroke();
    c.strokeStyle = 'rgba(42,33,24,.35)'; c.lineWidth = 2;
    rr(c, 58, 58, W - 116, H - 116, 24); c.stroke();

    c.textAlign = 'center'; c.textBaseline = 'middle';

    /* 상단 라벨 */
    c.fillStyle = PALETTE.ink;
    c.font = '800 34px ' + FONT;
    c.fillText('PLAY.HANCUM.COM · 골목 제기왕', W / 2, 122 + dy);

    /* 모드 칩 */
    var chip = d.modeLabel || '';
    if (chip) {
      c.font = '800 34px ' + FONT;
      var cw = c.measureText(chip).width + 68;
      c.fillStyle = PALETTE.green;
      rr(c, W / 2 - cw / 2, 170 + dy, cw, 58, 29); c.fill();
      c.fillStyle = PALETTE.cream;
      c.fillText(chip, W / 2, 200 + dy);
    }

    /* 점수 */
    var scoreStr = String(d.score);
    c.font = '900 204px ' + FONT;
    var sw = c.measureText(scoreStr).width;
    c.font = '900 72px ' + FONT;
    var jw = c.measureText('점').width;
    var sx = W / 2 - (sw + 16 + jw) / 2;
    c.textAlign = 'left';
    c.fillStyle = PALETTE.ink;
    c.font = '900 204px ' + FONT;
    c.fillText(scoreStr, sx, 356 + dy);
    c.font = '900 72px ' + FONT;
    c.fillText('점', sx + sw + 16, 408 + dy);
    c.textAlign = 'center';

    /* 등급 도장 (살짝 기울임) */
    c.save();
    c.translate(W / 2, 606 + dy);
    c.rotate(-5 * Math.PI / 180);
    var gtxt = '「 ' + d.gradeLabel + ' 」';
    c.font = '900 80px ' + FONT;
    var gw = Math.min(W - 110, c.measureText(gtxt).width + 96);
    var gh = 136;
    c.strokeStyle = PALETTE.red; c.lineWidth = 10;
    rr(c, -gw / 2, -gh / 2, gw, gh, 22); c.stroke();
    c.lineWidth = 3;
    rr(c, -gw / 2 + 14, -gh / 2 + 14, gw - 28, gh - 28, 12); c.stroke();
    c.fillStyle = PALETTE.red;
    c.fillText(gtxt, 0, 4, gw - 56);
    c.restore();

    /* 3칸 통계 */
    var stats = [
      { v: String(d.kicks), l: '찬 개수' },
      { v: String(d.maxCombo), l: '최고 콤보' },
      { v: String(d.perfects), l: 'PERFECT' }
    ];
    var bw3 = 300, gap = 30, x0 = (W - (bw3 * 3 + gap * 2)) / 2, by = 764 + dy;
    for (var s = 0; s < 3; s++) {
      var bx = x0 + s * (bw3 + gap);
      c.fillStyle = 'rgba(255,248,230,.88)';
      rr(c, bx, by, bw3, 160, 24); c.fill();
      c.strokeStyle = PALETTE.ink; c.lineWidth = 4;
      rr(c, bx, by, bw3, 160, 24); c.stroke();
      c.fillStyle = PALETTE.ink;
      c.font = '900 78px ' + FONT;
      c.fillText(stats[s].v, bx + bw3 / 2, by + 66);
      c.fillStyle = PALETTE.muted;
      c.font = '800 32px ' + FONT;
      c.fillText(stats[s].l, bx + bw3 / 2, by + 128);
    }

    /* 승리 배너(조건부) + 밈 한 줄 */
    var y2;
    if (d.victory && d.victory.fromName != null) {
      c.fillStyle = PALETTE.red;
      c.font = '900 46px ' + FONT;
      c.fillText(d.victory.fromName + ' 님의 ' + d.victory.target + '점을 넘었다!', W / 2, 976 + dy, W - 140);
      y2 = 1048 + dy;
    } else {
      y2 = 992 + dy;
    }
    c.fillStyle = PALETTE.ink;
    c.font = '900 56px ' + FONT;
    c.fillText('"' + d.meme + '"', W / 2, y2, W - 120);

    /* 날짜 · 닉네임 */
    var sub = d.dateStr + (d.name ? ' · ' + d.name + ' 님' : '');
    c.fillStyle = PALETTE.muted;
    c.font = '700 36px ' + FONT;
    c.fillText(sub, W / 2, y2 + 76);

    /* 하단 URL */
    var uy = H - 152;
    c.fillStyle = PALETTE.ochre;
    rr(c, W / 2 - 330, uy - 50, 660, 10, 5); c.fill();
    c.fillStyle = PALETTE.ink;
    c.font = '900 46px ' + FONT;
    c.fillText('play.hancum.com/games/jegi/', W / 2, uy);
    c.fillStyle = PALETTE.muted;
    c.font = '700 30px ' + FONT;
    c.fillText('로그인 없이 바로 한 판 · 무료', W / 2, uy + 64);

    return canvas;
  }

  function cardBlob(canvas) {
    return new Promise(function (resolve, reject) {
      try {
        if (canvas.toBlob) {
          canvas.toBlob(function (b) { if (b) resolve(b); else reject(new Error('toBlob failed')); }, 'image/png');
        } else {
          reject(new Error('no toBlob'));
        }
      } catch (e) { reject(e); }
    });
  }

  root.JegiShare = {
    BASE_URL: BASE_URL, PALETTE: PALETTE, FONT: FONT,
    sanitizeName: sanitizeName, toInt: toInt, parseParams: parseParams,
    buildChallengeUrl: buildChallengeUrl, buildShareText: buildShareText,
    buildVictoryText: buildVictoryText, compareText: compareText,
    drawCard: drawCard, cardBlob: cardBlob
  };
})(typeof window !== 'undefined' ? window : globalThis);
