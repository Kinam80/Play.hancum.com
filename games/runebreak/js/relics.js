/* =====================================================================
   RUNEBREAK — 유물 정의와 캔버스 드로잉
   색 + 문양을 함께 달리해 색각 차이가 있어도 구분할 수 있게 한다.
   ===================================================================== */
(function (global) {
  'use strict';

  var Relics = {
    list: [],
    map: {},
    sealColors: ['flame', 'water', 'life', 'lightning', 'magic', 'moon',
                 'sun', 'frost', 'ink', 'rose', 'earth', 'bone'],
    baseTypes: ['flame', 'water', 'life', 'lightning', 'magic', 'moon',
                'sun', 'frost', 'ink', 'rose', 'earth', 'bone'],

    load: function (data) {
      this.list = data.types || [];
      this.map = {};
      for (var i = 0; i < this.list.length; i++) this.map[this.list[i].id] = this.list[i];
      if (data.sealColors) this.sealColors = data.sealColors;
      return this;
    },
    def: function (id) { return this.map[id] || this.map.flame; },
    isBase: function (id) { return this.baseTypes.indexOf(id) >= 0; },
    name: function (id) { return this.def(id).name || id; }
  };

  /* ------------------------------------------------------------ 문양 */
  function emblemPath(ctx, kind, inner) {
    ctx.beginPath();
    switch (kind) {
      case 'flame':
        // 큰 불꽃 실루엣
        ctx.moveTo(12.4, 2.2);
        ctx.bezierCurveTo(12.6, 5.6, 15.1, 6.9, 16.6, 9.3);
        ctx.bezierCurveTo(18.4, 12.2, 18.4, 15.6, 16.4, 17.9);
        ctx.bezierCurveTo(14.6, 19.9, 11.6, 20.6, 9.1, 19.5);
        ctx.bezierCurveTo(6.1, 18.1, 4.6, 14.8, 5.6, 11.8);
        ctx.bezierCurveTo(6.3, 9.7, 7.8, 8.6, 9.3, 7.2);
        ctx.bezierCurveTo(10.9, 5.6, 12.1, 4.2, 12.4, 2.2);
        ctx.closePath();
        ctx.fill();
        // 오른쪽으로 피어오르는 작은 불꽃
        ctx.beginPath();
        ctx.moveTo(15.6, 8.6);
        ctx.bezierCurveTo(17.6, 10.6, 18.9, 13.1, 18.4, 15.6);
        ctx.bezierCurveTo(18.1, 17.2, 17.1, 18.5, 15.8, 19.3);
        ctx.bezierCurveTo(16.8, 17.0, 16.5, 14.4, 15.2, 12.1);
        ctx.bezierCurveTo(14.5, 10.9, 15.0, 9.6, 15.6, 8.6);
        ctx.closePath();
        ctx.fill();
        // 불꽃 안쪽의 작은 불씨
        if (inner) {
          ctx.save();
          ctx.globalAlpha = 0.30;
          ctx.fillStyle = inner;
          ctx.beginPath();
          ctx.moveTo(12.1, 12.8);
          ctx.bezierCurveTo(12.5, 14.2, 13.5, 15.3, 13.3, 16.7);
          ctx.bezierCurveTo(13.1, 18.1, 11.9, 19, 10.6, 18.8);
          ctx.bezierCurveTo(9.2, 18.6, 8.3, 17.4, 8.6, 16.1);
          ctx.bezierCurveTo(8.9, 14.7, 10.8, 14.1, 12.1, 12.8);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        break;
      case 'wave':
        ctx.moveTo(3, 9.2);
        ctx.bezierCurveTo(5.4, 5.6, 8.1, 5.6, 10.5, 9.2);
        ctx.bezierCurveTo(12.9, 12.8, 15.6, 12.8, 18, 9.2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(3, 14.6);
        ctx.bezierCurveTo(5.4, 11, 8.1, 11, 10.5, 14.6);
        ctx.bezierCurveTo(12.9, 18.2, 15.6, 18.2, 18, 14.6);
        ctx.stroke();
        break;
      case 'leaf':
        ctx.moveTo(19.2, 3.4);
        ctx.bezierCurveTo(20.2, 10.4, 15.9, 17.2, 9.6, 18.6);
        ctx.bezierCurveTo(6.8, 19.2, 4.4, 17.5, 4.3, 14.9);
        ctx.bezierCurveTo(4.2, 11.6, 6.7, 9.4, 9.4, 8.1);
        ctx.bezierCurveTo(12.8, 6.5, 16.4, 5.8, 19.2, 3.4);
        ctx.closePath();
        ctx.fill();
        // 잎맥
        if (inner) {
          ctx.save();
          ctx.globalAlpha = 0.5;
          ctx.strokeStyle = inner;
          ctx.lineWidth = 1.7;
          ctx.beginPath();
          ctx.moveTo(6.2, 17.6);
          ctx.bezierCurveTo(9.2, 13.2, 12.4, 10.2, 17.2, 7.4);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(9.8, 12.6);
          ctx.lineTo(9.2, 9.9);
          ctx.moveTo(12.6, 10.2);
          ctx.lineTo(12.4, 7.9);
          ctx.stroke();
          ctx.restore();
        }
        break;
      case 'bolt':
        ctx.moveTo(13.4, 2.6);
        ctx.lineTo(5.6, 13.1);
        ctx.lineTo(10.6, 13.1);
        ctx.lineTo(9.4, 21.2);
        ctx.lineTo(17.8, 10.2);
        ctx.lineTo(12.6, 10.2);
        ctx.closePath();
        ctx.fill();
        break;
      case 'star':
        ctx.moveTo(12, 2.4);
        ctx.quadraticCurveTo(13.6, 9.2, 21.4, 12);
        ctx.quadraticCurveTo(13.6, 14.8, 12, 21.6);
        ctx.quadraticCurveTo(10.4, 14.8, 2.6, 12);
        ctx.quadraticCurveTo(10.4, 9.2, 12, 2.4);
        ctx.closePath();
        ctx.fill();
        break;
      case 'crescent':
        ctx.moveTo(14.6, 3.1);
        ctx.bezierCurveTo(9.2, 4.4, 5.6, 8.6, 5.6, 13.1);
        ctx.bezierCurveTo(5.6, 17.6, 9.2, 20.4, 14.6, 20.9);
        ctx.bezierCurveTo(10.4, 18.6, 8.6, 15.8, 8.6, 12);
        ctx.bezierCurveTo(8.6, 8.2, 10.4, 5.4, 14.6, 3.1);
        ctx.closePath();
        ctx.fill();
        break;
      case 'sun':
        // 가운데 원 + 여덟 갈래 빛살
        ctx.arc(12, 12, 5.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.1;
        for (var si = 0; si < 8; si++) {
          var sa = si * Math.PI / 4;
          ctx.beginPath();
          ctx.moveTo(12 + Math.cos(sa) * 7.2, 12 + Math.sin(sa) * 7.2);
          ctx.lineTo(12 + Math.cos(sa) * 10.1, 12 + Math.sin(sa) * 10.1);
          ctx.stroke();
        }
        break;
      case 'snow':
        // 눈꽃 — 세 줄기 + 가지
        ctx.lineWidth = 2.2;
        for (var fi = 0; fi < 3; fi++) {
          var fa = fi * Math.PI / 3;
          var fx = Math.cos(fa), fy = Math.sin(fa);
          ctx.beginPath();
          ctx.moveTo(12 - fx * 8.6, 12 - fy * 8.6);
          ctx.lineTo(12 + fx * 8.6, 12 + fy * 8.6);
          ctx.stroke();
          for (var sgn = -1; sgn <= 1; sgn += 2) {
            var tx = 12 + sgn * fx * 5.2, ty = 12 + sgn * fy * 5.2;
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(tx + Math.cos(fa + 0.9) * 3.4, ty + Math.sin(fa + 0.9) * 3.4);
            ctx.moveTo(tx, ty);
            ctx.lineTo(tx + Math.cos(fa - 0.9) * 3.4, ty + Math.sin(fa - 0.9) * 3.4);
            ctx.stroke();
          }
        }
        break;
      case 'eye':
        // 심연을 들여다보는 눈 — 테두리 + 눈동자
        ctx.lineWidth = 2.2;
        ctx.moveTo(2.8, 12);
        ctx.quadraticCurveTo(12, 3.2, 21.2, 12);
        ctx.quadraticCurveTo(12, 20.8, 2.8, 12);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(12, 12, 3.6, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'petal':
        // 다섯 장미 잎 + 꽃심
        for (var pi = 0; pi < 5; pi++) {
          var pa = pi * Math.PI * 2 / 5 - Math.PI / 2;
          ctx.beginPath();
          ctx.ellipse(12 + Math.cos(pa) * 5.1, 12 + Math.sin(pa) * 5.1, 3.9, 2.9, pa, 0, Math.PI * 2);
          ctx.fill();
        }
        if (inner) {
          ctx.beginPath();
          ctx.arc(12, 12, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = inner;
          ctx.fill();
        }
        break;
      case 'mount':
        // 봉우리 두 개 — 대지
        ctx.moveTo(1.8, 20);
        ctx.lineTo(8.8, 7.2);
        ctx.lineTo(12.6, 13.6);
        ctx.lineTo(15.2, 9.4);
        ctx.lineTo(22.2, 20);
        ctx.closePath();
        ctx.fill();
        if (inner) {
          ctx.save();
          ctx.globalAlpha = 0.55;
          ctx.fillStyle = inner;
          ctx.beginPath();
          ctx.moveTo(6.9, 10.7);
          ctx.lineTo(8.8, 7.2);
          ctx.lineTo(10.7, 10.7);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        break;
      case 'skull':
        // 백골 — 둥근 머리 + 턱 + 눈구멍
        ctx.moveTo(12, 2.6);
        ctx.bezierCurveTo(6.4, 2.6, 3.6, 7.2, 4.2, 12.4);
        ctx.bezierCurveTo(4.6, 15.6, 6.8, 16.8, 7.2, 18.6);
        ctx.lineTo(7.2, 20.4);
        ctx.lineTo(16.8, 20.4);
        ctx.lineTo(16.8, 18.6);
        ctx.bezierCurveTo(17.2, 16.8, 19.4, 15.6, 19.8, 12.4);
        ctx.bezierCurveTo(20.4, 7.2, 17.6, 2.6, 12, 2.6);
        ctx.closePath();
        ctx.fill();
        if (inner) {
          ctx.fillStyle = inner;
          ctx.beginPath();
          ctx.arc(9, 11.2, 2.15, 0, Math.PI * 2);
          ctx.arc(15, 11.2, 2.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(12, 14.4);
          ctx.lineTo(13.3, 16.4);
          ctx.lineTo(10.7, 16.4);
          ctx.closePath();
          ctx.fill();
        }
        break;
      case 'rainbow':
        ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.arc(12, 17.4, 8.6, Math.PI, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(12, 17.4, 5.6, Math.PI, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(12, 17.4, 2.6, Math.PI, Math.PI * 2); ctx.stroke();
        break;
      case 'key':
        ctx.beginPath();
        ctx.arc(8.2, 15.4, 4.4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(11.5, 12.1);
        ctx.lineTo(19.2, 4.4);
        ctx.lineTo(21, 6.2);
        ctx.moveTo(17.2, 6.4);
        ctx.lineTo(19.4, 8.6);
        ctx.moveTo(15.2, 8.4);
        ctx.lineTo(17.4, 10.6);
        ctx.stroke();
        break;
      case 'bomb':
        ctx.beginPath();
        ctx.arc(11.4, 14.4, 6.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(15.4, 9.6);
        ctx.bezierCurveTo(17.2, 7.4, 17.6, 5.4, 19.6, 4.2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(19.6, 2.4);
        ctx.lineTo(20.6, 5.2);
        ctx.lineTo(23.2, 4.2);
        ctx.lineTo(21.2, 6.4);
        ctx.lineTo(23, 8.4);
        ctx.lineTo(20.2, 7.6);
        ctx.lineTo(19.2, 10);
        ctx.lineTo(18.4, 7.2);
        ctx.lineTo(15.8, 7.8);
        ctx.lineTo(17.8, 5.8);
        ctx.closePath();
        ctx.fill();
        break;
      case 'portal':
        // ⇄ 맞바꾸는 두 화살표
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(4.4, 8.4);
        ctx.lineTo(19.4, 8.4);
        ctx.moveTo(16.2, 5.6);
        ctx.lineTo(19.6, 8.4);
        ctx.lineTo(16.2, 11.2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(19.6, 15.6);
        ctx.lineTo(4.6, 15.6);
        ctx.moveTo(7.8, 12.8);
        ctx.lineTo(4.4, 15.6);
        ctx.lineTo(7.8, 18.4);
        ctx.stroke();
        break;
      case 'chest':
        // 뚜껑 달린 상자 + 자물쇠
        roundRect(ctx, 3.6, 10.4, 16.8, 10.4, 1.8);
        ctx.fill();
        roundRect(ctx, 2.8, 5.2, 18.4, 5.4, 2.4);
        ctx.fill();
        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = 'rgba(255, 230, 172, .85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(3.2, 10.6);
        ctx.lineTo(20.8, 10.6);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 230, 172, .95)';
        roundRect(ctx, 10.2, 11.4, 3.6, 5.2, 1);
        ctx.fill();
        ctx.restore();
        break;
      case 'pin':
        // 둥근 머리 + 굵은 몸통 + 사슬 고리
        ctx.beginPath();
        ctx.arc(12, 5.6, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(10.4, 8.6);
        ctx.lineTo(13.6, 8.6);
        ctx.lineTo(12.6, 20);
        ctx.lineTo(11.4, 20);
        ctx.closePath();
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(18, 15, 2.6, 0.5, Math.PI * 1.9);
        ctx.stroke();
        break;
    }
  }

  function drawEmblem(ctx, kind, cx, cy, r, color, lineColor, inner) {
    ctx.save();
    ctx.translate(cx - r, cy - r);
    ctx.scale((r * 2) / 24, (r * 2) / 24);
    ctx.fillStyle = color;
    ctx.strokeStyle = lineColor || color;
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    emblemPath(ctx, kind, inner);
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    function f(v) { return Math.max(0, Math.min(255, Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt)))); }
    return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
  }

  function luminance(hex) {
    var n = parseInt(hex.slice(1), 16);
    var r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  /* ------------------------------------------------------------ 유물 타일 */
  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {string} typeId
   * @param {number} x 좌상단
   * @param {number} y
   * @param {number} s 한 변 길이
   * @param {object} o { dim, seal, sealColor, ice, hint, layer, t }
   */
  function drawTile(ctx, typeId, x, y, s, o) {
    o = o || {};
    var def = Relics.def(typeId);
    var pad = Math.max(1, s * 0.035);
    var size = s - pad * 2;
    var r = size * 0.24;
    var isSpecial = (typeId === 'key' || typeId === 'bomb' || typeId === 'teleport');
    var isObstacle = (typeId === 'chest' || typeId === 'pin');

    ctx.save();

    // 바닥 그림자 (겹친 유물일수록 진하게)
    if (o.layer > 0) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.5)';
      ctx.shadowBlur = Math.max(3, s * 0.12);
      ctx.shadowOffsetY = Math.max(1.5, s * 0.05);
      roundRect(ctx, x + pad, y + pad, size, size, r);
      ctx.fillStyle = 'rgba(10,8,20,.9)';
      ctx.fill();
      ctx.restore();
    }

    // 돌 판
    var g = ctx.createLinearGradient(x, y, x + size * 0.35, y + size);
    if (typeId === 'rainbow') {
      g.addColorStop(0, '#8ff0e2');
      g.addColorStop(0.35, '#8fb9ff');
      g.addColorStop(0.62, '#c79bff');
      g.addColorStop(1, '#f7a5c8');
    } else if (isSpecial) {
      g.addColorStop(0, '#4a3d5e');
      g.addColorStop(0.5, '#2f2742');
      g.addColorStop(1, '#191327');
    } else {
      g.addColorStop(0, def.light);
      g.addColorStop(0.42, def.color);
      g.addColorStop(1, def.deep);
    }
    roundRect(ctx, x + pad, y + pad, size, size, r);
    ctx.fillStyle = g;
    ctx.fill();

    // 테두리 + 윗면 하이라이트 + 아래 그늘
    ctx.lineWidth = Math.max(1, s * 0.028);
    ctx.strokeStyle = isSpecial ? 'rgba(232,180,81,.45)' : 'rgba(255,255,255,.30)';
    ctx.stroke();

    ctx.save();
    roundRect(ctx, x + pad + ctx.lineWidth, y + pad + ctx.lineWidth, size - ctx.lineWidth * 2, size - ctx.lineWidth * 2, r * 0.92);
    ctx.clip();
    var hl = ctx.createLinearGradient(x, y, x, y + size * 0.55);
    hl.addColorStop(0, 'rgba(255,255,255,.38)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hl;
    ctx.fillRect(x, y, size, size * 0.55);
    var sh = ctx.createLinearGradient(x, y + size * 0.55, x, y + size);
    sh.addColorStop(0, 'rgba(0,0,0,0)');
    sh.addColorStop(1, 'rgba(0,0,0,.26)');
    ctx.fillStyle = sh;
    ctx.fillRect(x, y + size * 0.55, size, size * 0.45);
    ctx.restore();

    // 안쪽 면
    var inset = size * 0.135;
    roundRect(ctx, x + pad + inset, y + pad + inset, size - inset * 2, size - inset * 2, r * 0.7);
    ctx.fillStyle = isSpecial ? 'rgba(12,9,22,.30)' : 'rgba(10,8,22,.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.16)';
    ctx.lineWidth = Math.max(0.8, s * 0.014);
    ctx.stroke();

    // 문양
    var cx = x + pad + size / 2;
    var cy = y + pad + size / 2;
    var er = size * 0.305;
    var emColor;
    if (isSpecial) {
      emColor = def.light;
    } else if (luminance(def.color) > 0.62) {
      emColor = def.deep;
    } else {
      emColor = '#fffaf0';
    }
    if (typeId === 'rainbow') {
      ctx.save();
      ctx.globalAlpha = 0.95;
      drawEmblem(ctx, def.emblem, cx, cy, er, '#ffffff', 'rgba(255,255,255,.9)');
      ctx.restore();
    } else {
      ctx.save();
      ctx.shadowColor = isSpecial ? 'rgba(232,180,81,.65)' : 'rgba(0,0,0,.45)';
      ctx.shadowBlur = s * 0.07;
      drawEmblem(ctx, def.emblem, cx, cy, er, emColor, isSpecial ? def.color : 'rgba(0,0,0,.22)', def.deep);
      ctx.restore();
    }

    // 얼음 봉인
    if (o.ice > 0) {
      ctx.save();
      roundRect(ctx, x + pad, y + pad, size, size, r);
      ctx.clip();
      var ig = ctx.createLinearGradient(x, y, x + size, y + size);
      ig.addColorStop(0, 'rgba(196,238,255,.72)');
      ig.addColorStop(0.5, 'rgba(120,196,255,.52)');
      ig.addColorStop(1, 'rgba(220,246,255,.70)');
      ctx.fillStyle = ig;
      ctx.fillRect(x, y, size, size);
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = Math.max(1, s * 0.02);
      ctx.beginPath();
      ctx.moveTo(x + size * 0.18, y + size * 0.24);
      ctx.lineTo(x + size * 0.38, y + size * 0.52);
      ctx.lineTo(x + size * 0.26, y + size * 0.78);
      ctx.moveTo(x + size * 0.62, y + size * 0.16);
      ctx.lineTo(x + size * 0.54, y + size * 0.44);
      ctx.lineTo(x + size * 0.74, y + size * 0.62);
      ctx.lineTo(x + size * 0.64, y + size * 0.88);
      ctx.stroke();
      // 남은 두께
      for (var i = 0; i < o.ice; i++) {
        ctx.beginPath();
        ctx.arc(x + size * 0.5 - (o.ice - 1) * size * 0.05 + i * size * 0.1, y + size * 0.86, size * 0.035, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,.95)';
        ctx.fill();
      }
      ctx.restore();
    }

    // 색상 봉인
    if (o.seal) {
      var sd = Relics.def(o.sealColor || 'flame');
      ctx.save();
      ctx.translate(x + pad + size / 2, y + pad + size / 2);
      ctx.rotate(-0.42);
      var bw = size * 1.24, bh = size * 0.26;
      var sg = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
      sg.addColorStop(0, shade(sd.color, 0.28));
      sg.addColorStop(0.5, sd.color);
      sg.addColorStop(1, sd.deep);
      roundRect(ctx, -bw / 2, -bh / 2, bw, bh, bh * 0.35);
      ctx.fillStyle = sg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.42)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // 자물쇠
      var ls = size * 0.15;
      ctx.strokeStyle = 'rgba(20,14,28,.85)';
      ctx.fillStyle = 'rgba(20,14,28,.85)';
      ctx.lineWidth = Math.max(1.2, size * 0.024);
      ctx.beginPath();
      ctx.arc(0, -ls * 0.18, ls * 0.42, Math.PI, 0);
      ctx.stroke();
      roundRect(ctx, -ls * 0.6, -ls * 0.18, ls * 1.2, ls * 0.9, ls * 0.18);
      ctx.fill();
      ctx.restore();
    }

    // 덮인 유물: 어둡게
    if (o.dim) {
      ctx.save();
      roundRect(ctx, x + pad, y + pad, size, size, r);
      ctx.fillStyle = 'rgba(9,7,18,.52)';
      ctx.fill();
      ctx.restore();
    }

    // 장애물 남은 조건 배지 (상자: 남은 매치, 핀: 남은 연결 유물)
    if (o.badge != null && s > 22) {
      ctx.save();
      var bx = x + pad + size - size * 0.07;
      var by = y + pad + size - size * 0.07;
      var br = size * 0.20;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(12,9,22,.86)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(232,180,81,.8)';
      ctx.lineWidth = Math.max(1, s * 0.018);
      ctx.stroke();
      ctx.fillStyle = '#ffe6ac';
      ctx.font = '900 ' + Math.max(8, Math.round(s * 0.24)) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(o.badge), bx, by + s * 0.008);
      ctx.restore();
    }

    // 힌트 링
    if (o.hint) {
      ctx.save();
      var pulse = 0.5 + 0.5 * Math.sin((o.t || 0) / 180);
      roundRect(ctx, x + pad + 1, y + pad + 1, size - 2, size - 2, r);
      ctx.strokeStyle = 'rgba(255,236,172,' + (0.55 + pulse * 0.45) + ')';
      ctx.lineWidth = Math.max(2, s * 0.05);
      ctx.shadowColor = 'rgba(232,180,81,.9)';
      ctx.shadowBlur = s * (0.12 + pulse * 0.16);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  global.RB = global.RB || {};
  global.RB.Relics = Relics;
  global.RB.drawTile = drawTile;
  global.RB.drawEmblem = drawEmblem;
  global.RB.roundRect = roundRect;
  global.RB.shade = shade;
})(window);
