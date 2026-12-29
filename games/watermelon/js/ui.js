/* =====================================================================
   수박 합치기 — 화면
   ---------------------------------------------------------------------
   나무 상자 · 과일 · 조준선 · 위험선 · 과즙 튀김 · 점수 팝업을 그린다.
   손가락으로 끌어 위치를 잡고 떼면 떨어진다. (한 손가락)
   ===================================================================== */
(function (global) {
  'use strict';

  var WM = global.WM = global.WM || {};
  var P = WM.physics;
  var G = WM.game;
  var S = WM.sound;

  var TAU = Math.PI * 2;

  var JUICE = {
    1: ['#E7122F', '#FF7C8C', '#9C0E22'],
    2: ['#E62A3D', '#FF8B95', '#FFD86B'],
    3: ['#7B3CC0', '#B981F0', '#4A1C86'],
    4: ['#FF8A0D', '#FFC24A', '#D96A00'],
    5: ['#F0641B', '#FFA24A', '#B8480A'],
    6: ['#DF2232', '#FF7C6C', '#FFE0A0'],
    7: ['#C9D93F', '#EFF68C', '#9AAA28'],
    8: ['#FF8090', '#FFC3B6', '#FF5B7C'],
    9: ['#F5B70A', '#FFDD62', '#4CAF50'],
    10: ['#3FBF6B', '#9BEFB4', '#E9FFD6'],
    11: ['#249B45', '#5AD07C', '#FF5C6E']
  };

  var UI = {
    dpr: 1,
    cssW: 360,
    cssH: 560,
    scale: 1,
    worldW: 360,
    worldH: 560,
    aiming: false,
    shake: 0,
    t: 0,
    last: 0,
    particles: [],
    popups: [],
    rings: [],
    flashes: [],
    hintDone: false,
    inited: false
  };

  var el = {};
  var ctx = null;

  /* ------------------------------------------------------------ 도구 */
  function fmt(n) {
    return (Math.round(n) || 0).toLocaleString('ko-KR');
  }

  function roundPath(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  /* ------------------------------------------------------------ 크기 */
  function layout() {
    var wrap = el.wrap;
    if (!wrap) return;
    var rect = wrap.getBoundingClientRect();
    var cssW = Math.max(200, Math.round(rect.width));
    var cssH = Math.max(240, Math.round(rect.height));

    UI.dpr = Math.min(global.devicePixelRatio || 1, 2.5);
    UI.cssW = cssW;
    UI.cssH = cssH;
    UI.scale = cssW / 360;
    UI.worldW = 360;
    UI.worldH = cssH / UI.scale;

    el.canvas.width = Math.round(cssW * UI.dpr);
    el.canvas.height = Math.round(cssH * UI.dpr);
    el.canvas.style.width = cssW + 'px';
    el.canvas.style.height = cssH + 'px';

    P.setWorld(UI.worldW, UI.worldH, UI.scale);
    P.world.floor = Math.round(Math.max(14, 16 * UI.scale));
    G.DANGER_Y = Math.round(Math.min(152, Math.max(116, UI.worldH * 0.235)));
    G.aimX = G.clampAim(G.aimX);
  }

  function resize() {
    layout();
    draw();
  }

  /* ------------------------------------------------------------ 놀이판 */
  /* 참고 영상처럼: 따뜻한 크림 바탕 + 얇은 나무 벽 + 꿀빛 나무 바닥 */
  function drawPlayfield() {
    var w = UI.worldW, h = UI.worldH;
    var wall = P.world.wall, floor = P.world.floor;
    var floorY = h - floor;

    // 바탕
    var bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#FDF5DA');
    bg.addColorStop(0.38, '#FDF1CC');
    bg.addColorStop(1, '#FBE7B4');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 위에서 내려오는 은은한 빛
    var glow = ctx.createRadialGradient(w * 0.5, -h * 0.16, 8, w * 0.5, -h * 0.16, h * 0.8);
    glow.addColorStop(0, 'rgba(255,255,255,.55)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // 좌우 얇은 나무 벽
    var wl = ctx.createLinearGradient(0, 0, wall, 0);
    wl.addColorStop(0, '#D09A5C');
    wl.addColorStop(0.26, '#EFCB94');
    wl.addColorStop(0.66, '#DDAB6C');
    wl.addColorStop(1, '#C08A4C');
    ctx.fillStyle = wl;
    ctx.fillRect(0, 0, wall, floorY);

    var wr = ctx.createLinearGradient(w, 0, w - wall, 0);
    wr.addColorStop(0, '#D09A5C');
    wr.addColorStop(0.26, '#EFCB94');
    wr.addColorStop(0.66, '#DDAB6C');
    wr.addColorStop(1, '#C08A4C');
    ctx.fillStyle = wr;
    ctx.fillRect(w - wall, 0, wall, floorY);

    // 벽 안쪽 얇은 그늘
    var shL = ctx.createLinearGradient(wall, 0, wall + 9, 0);
    shL.addColorStop(0, 'rgba(150,100,50,.16)');
    shL.addColorStop(1, 'rgba(150,100,50,0)');
    ctx.fillStyle = shL;
    ctx.fillRect(wall, 0, 9, floorY);

    var shR = ctx.createLinearGradient(w - wall, 0, w - wall - 9, 0);
    shR.addColorStop(0, 'rgba(150,100,50,.16)');
    shR.addColorStop(1, 'rgba(150,100,50,0)');
    ctx.fillStyle = shR;
    ctx.fillRect(w - wall - 9, 0, 9, floorY);

    // 벽 가장자리 실선
    ctx.fillStyle = 'rgba(120,78,36,.55)';
    ctx.fillRect(0, 0, 1, floorY);
    ctx.fillRect(w - 1, 0, 1, floorY);
    ctx.fillStyle = 'rgba(120,78,36,.34)';
    ctx.fillRect(wall - 1, 0, 1, floorY);
    ctx.fillRect(w - wall, 0, 1, floorY);

    // 꿀빛 나무 바닥
    var fg = ctx.createLinearGradient(0, floorY, 0, h);
    fg.addColorStop(0, '#F6D19A');
    fg.addColorStop(0.20, '#E8BC7C');
    fg.addColorStop(0.70, '#D5A263');
    fg.addColorStop(1, '#BE8749');
    ctx.fillStyle = fg;
    ctx.fillRect(0, floorY, w, floor);

    // 바닥 윗선 하이라이트
    ctx.fillStyle = 'rgba(255,242,206,.95)';
    ctx.fillRect(0, floorY, w, 1.8);
    ctx.fillStyle = 'rgba(126,82,38,.32)';
    ctx.fillRect(0, floorY + 1.8, w, 1);

    // 나뭇결
    ctx.lineWidth = 0.8;
    for (var i = 0; i < 3; i++) {
      var y = floorY + 3.4 + i * 3.4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.32, y - 0.8, w * 0.66, y + 0.8, w, y);
      ctx.strokeStyle = 'rgba(140,94,46,' + (i % 2 ? 0.10 : 0.14) + ')';
      ctx.stroke();
    }

    // 바닥 아래쪽 그늘
    var fsh = ctx.createLinearGradient(0, floorY, 0, h);
    fsh.addColorStop(0, 'rgba(120,74,32,0)');
    fsh.addColorStop(1, 'rgba(120,74,32,.20)');
    ctx.fillStyle = fsh;
    ctx.fillRect(0, floorY, w, floor);

    // 모서리 테두리
    roundPath(ctx, 0.7, 0.7, w - 1.4, h - 1.4, 17.4);
    ctx.strokeStyle = 'rgba(150,104,56,.34)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  /* ------------------------------------------------------------ 위험선 */
  function drawDanger() {
    var a = G.dangerAlpha;
    if (a < 0.04) return;                 // 평소에는 보이지 않는다
    var y = G.DANGER_Y;
    var x0 = P.world.wall + 5, x1 = UI.worldW - P.world.wall - 5;
    var pulse = 0.6 + Math.sin(UI.t * 7) * 0.4;

    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -(UI.t * 42) % 30;
    ctx.lineWidth = 2 + a * 1.6;
    ctx.strokeStyle = 'rgba(216,58,48,' + (0.30 + a * 0.6) * pulse + ')';
    ctx.shadowColor = 'rgba(230,60,50,' + (0.55 * a) + ')';
    ctx.shadowBlur = 14 * a * pulse;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    ctx.restore();

    if (a > 0.12) {
      ctx.save();
      ctx.font = '800 10px ' + FONT;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(206,44,38,' + (0.55 + a * 0.45) * pulse + ')';
      ctx.fillText('위험', x1 - 2, y - 5);
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------ 조준 */
  function landingY(x, r) {
    var y = UI.worldH - P.world.floor;
    var list = P.bodies;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var dx = Math.abs(x - b.x);
      var rr = r + b.r;
      if (dx < rr) {
        var top = b.y - Math.sqrt(rr * rr - dx * dx);
        if (top < y) y = top;
      }
    }
    return y;
  }

  function drawGuide() {
    if (G.over || G.paused) return;
    var r = G.radiusOf(G.current);
    var x = G.aimX;
    var from = Math.max(P.world.wall + 2, G.DROP_Y - r * 0.2);
    var to = landingY(x, r) - r * 0.86;
    if (to < from) to = from;

    var on = UI.aiming;
    ctx.save();
    ctx.setLineDash([5, 9]);
    ctx.lineCap = 'round';
    ctx.lineWidth = on ? 2.2 : 1.7;
    ctx.strokeStyle = 'rgba(255,255,255,' + (on ? 0.98 : 0.70) + ')';
    ctx.shadowColor = 'rgba(146,96,46,' + (on ? 0.40 : 0.24) + ')';
    ctx.shadowBlur = 2.4;
    ctx.beginPath();
    ctx.moveTo(x, from);
    ctx.lineTo(x, to);
    ctx.stroke();
    ctx.restore();

    if (on) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x, to + r * 0.9, r * 0.8, r * 0.24, 0, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,.26)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------ 과일 */
  function drawShadow(b) {
    var y = b.y + b.r * 0.9;
    ctx.save();
    ctx.translate(b.x, y);
    ctx.scale(1, 0.26);
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, b.r * 1.08);
    g.addColorStop(0, 'rgba(96,60,26,.26)');
    g.addColorStop(0.6, 'rgba(96,60,26,.12)');
    g.addColorStop(1, 'rgba(96,60,26,0)');
    ctx.beginPath();
    ctx.arc(0, 0, b.r * 1.08, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
  }

  function drawBodies() {
    var list = P.bodies;
    for (var i = 0; i < list.length; i++) drawShadow(list[i]);
    for (var j = 0; j < list.length; j++) {
      var b = list[j];
      if (b.justMerged > 0) {
        // 합쳐질 때 살짝 부풀었다 자리 잡는 느낌
        var k = b.justMerged / 0.16;
        WM.drawSprite(ctx, b.tier, b.x, b.y, b.r * (1 + 0.16 * k), b.rot);
      } else {
        WM.drawSprite(ctx, b.tier, b.x, b.y, b.r, b.rot);
      }
    }
  }

  function drawHeld() {
    if (G.over || G.paused) return;
    var r = G.radiusOf(G.current);
    var x = G.aimX;
    var bob = Math.sin(UI.t * 2.4) * 1.8;
    var y = G.DROP_Y + bob;

    // 과일 그림자 느낌의 안내 (아주 옅게)
    ctx.save();
    ctx.globalAlpha = 0.5;
    var sg = ctx.createRadialGradient(x, y + r * 1.0, 1, x, y + r * 1.0, r * 0.9);
    sg.addColorStop(0, 'rgba(120,84,48,.16)');
    sg.addColorStop(1, 'rgba(120,84,48,0)');
    ctx.beginPath();
    ctx.ellipse(x, y + r * 1.0, r * 0.9, r * 0.2, 0, 0, TAU);
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.restore();

    WM.drawSprite(ctx, G.current, x, y, r, Math.sin(UI.t * 1.4) * 0.05);
  }

  /* ------------------------------------------------------------ 효과 */
  function spawnMergeFX(tier, x, y, points, combo) {
    var colors = JUICE[tier] || JUICE[1];
    var n = 10 + Math.min(10, tier * 2);

    for (var i = 0; i < n; i++) {
      var a = Math.random() * TAU;
      var sp = 60 + Math.random() * (110 + tier * 12);
      UI.particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        r: 2.2 + Math.random() * (2.4 + tier * 0.32),
        life: 0.5 + Math.random() * 0.5,
        max: 1,
        color: colors[i % colors.length],
        kind: 'drop'
      });
    }
    for (var k = 0; k < 6 + Math.floor(tier / 2); k++) {
      var ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      var sp2 = 80 + Math.random() * 120;
      UI.particles.push({
        x: x, y: y,
        vx: Math.cos(ang) * sp2,
        vy: Math.sin(ang) * sp2,
        r: 2.2 + Math.random() * 2.2,
        life: 0.55 + Math.random() * 0.45,
        max: 1,
        color: k % 3 === 0 ? '#FFF3B8' : '#FFFFFF',
        kind: 'spark',
        rot: Math.random() * TAU,
        spin: (Math.random() - 0.5) * 8
      });
    }
    UI.rings.push({ x: x, y: y, r: 6, life: 0.45, max: 0.45, color: colors[0] });
    UI.flashes.push({ x: x, y: y, r: Math.max(10, tier * 2.4), life: 0.26, max: 0.26 });

    var label = '+' + fmt(points);
    var jx = (Math.random() - 0.5) * 16;
    var jy = (Math.random() - 0.5) * 12 - (WM.FRUITS[Math.min(11, Math.max(1, tier))].r * 0.55 + 12);
    // 이미 가까운 팝업이 있으면 위로 비켜 쌓지 않는다
    for (var q = 0; q < UI.popups.length; q++) {
      var o = UI.popups[q];
      if (Math.abs(o.x - (x + jx)) < 34 && Math.abs(o.y - (y + jy)) < 26) jy -= 24;
    }
    var px = Math.max(48, Math.min(UI.worldW - 48, x + jx));
    UI.popups.push({
      x: px, y: y - 8 + jy, text: label, life: 0.8, max: 0.8,
      size: 16 + Math.min(6, tier * 0.55),
      color: '#4A2A12',
      sub: combo > 1 ? '콤보 ×' + Math.min(5, combo) : ''
    });

    if (tier >= 7 && tier <= 11) {
      var name = WM.FRUITS[tier].name;
      UI.popups.push({
        x: UI.worldW / 2, y: UI.worldH * 0.36,
        text: (tier === 11 ? '🍉 ' : '') + name + (tier === 11 ? ' 완성!' : ' 등장!'),
        life: 1.3, max: 1.3, size: 19, color: '#3B2412', center: true, sub: ''
      });
    } else if (tier > 11) {
      UI.popups.push({
        x: UI.worldW / 2, y: UI.worldH * 0.36,
        text: '🍉 수박 보너스!',
        life: 1.4, max: 1.4, size: 20, color: '#2E8E4A', center: true, sub: ''
      });
    }

    UI.shake = Math.min(7, 2 + tier * 0.4);
  }

  function updateFX(dt) {
    var i;
    for (i = UI.particles.length - 1; i >= 0; i--) {
      var p = UI.particles[i];
      p.life -= dt;
      if (p.life <= 0) { UI.particles.splice(i, 1); continue; }
      p.vy += (p.kind === 'drop' ? 900 : 260) * dt;
      p.vx *= 0.985;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'spark') p.rot += p.spin * dt;
    }
    for (i = UI.rings.length - 1; i >= 0; i--) {
      var r = UI.rings[i];
      r.life -= dt;
      if (r.life <= 0) UI.rings.splice(i, 1);
      else r.r += 190 * dt;
    }
    for (i = UI.flashes.length - 1; i >= 0; i--) {
      var fl = UI.flashes[i];
      fl.life -= dt;
      if (fl.life <= 0) UI.flashes.splice(i, 1);
    }
    for (i = UI.popups.length - 1; i >= 0; i--) {
      var u = UI.popups[i];
      u.life -= dt;
      if (u.life <= 0) UI.popups.splice(i, 1);
      else u.y -= (u.center ? 14 : 26) * dt;
    }
    if (UI.shake > 0) UI.shake = Math.max(0, UI.shake - dt * 26);
  }

  function drawFX() {
    var i;

    // 합쳐지는 순간의 하얀 섬광
    for (i = 0; i < UI.flashes.length; i++) {
      var fl = UI.flashes[i];
      var fa = fl.life / fl.max;
      var fr = fl.r * (1.5 - fa * 0.5);
      var fg2 = ctx.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, fr);
      fg2.addColorStop(0, 'rgba(255,255,255,' + (0.95 * fa) + ')');
      fg2.addColorStop(0.45, 'rgba(255,252,232,' + (0.55 * fa) + ')');
      fg2.addColorStop(1, 'rgba(255,246,214,0)');
      ctx.beginPath();
      ctx.arc(fl.x, fl.y, fr, 0, TAU);
      ctx.fillStyle = fg2;
      ctx.fill();
    }

    for (i = 0; i < UI.rings.length; i++) {
      var r = UI.rings[i];
      var a = r.life / r.max;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, TAU);
      ctx.strokeStyle = hexA(r.color, 0.5 * a);
      ctx.lineWidth = 3 * a + 0.6;
      ctx.stroke();
    }

    for (i = 0; i < UI.particles.length; i++) {
      var p = UI.particles[i];
      var t = p.life / p.max;
      if (p.kind === 'spark') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.min(1, t * 1.5);
        ctx.fillStyle = p.color;
        star(ctx, 0, 0, p.r * 1.2, p.r * 0.45, 4);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.6 + t * 0.6), 0, TAU);
        ctx.fillStyle = hexA(p.color, Math.min(1, t * 1.3));
        ctx.fill();
      }
    }

    for (i = 0; i < UI.popups.length; i++) {
      var u = UI.popups[i];
      var life = u.life / u.max;
      var alpha = life > 0.75 ? (1 - life) / 0.25 : Math.min(1, life / 0.45);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.textAlign = u.center ? 'center' : 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 ' + u.size + 'px ' + FONT;
      var x = u.center ? UI.worldW / 2 : u.x;
      var y = u.y;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,250,238,.9)';
      ctx.strokeText(u.text, x, y);
      ctx.fillStyle = u.color;
      ctx.fillText(u.text, x, y);
      if (u.sub) {
        ctx.font = '800 12px ' + FONT;
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgba(255,250,238,.9)';
        ctx.strokeText(u.sub, x, y + u.size * 0.72);
        ctx.fillStyle = '#C2412F';
        ctx.fillText(u.sub, x, y + u.size * 0.72);
      }
      ctx.restore();
    }
  }

  function star(c, x, y, R, r, n) {
    c.beginPath();
    for (var i = 0; i < n * 2; i++) {
      var ang = (i * Math.PI) / n - Math.PI / 2;
      var rad = i % 2 ? r : R;
      if (i === 0) c.moveTo(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad);
      else c.lineTo(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad);
    }
    c.closePath();
  }

  function hexA(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  /* ------------------------------------------------------------ 그리기 */
  var FONT = "'Pretendard','Pretendard Variable','Apple SD Gothic Neo','Noto Sans KR',system-ui,-apple-system,sans-serif";

  function draw() {
    if (!ctx) return;
    var dpr = UI.dpr * UI.scale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, el.canvas.width, el.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var sx = 0, sy = 0;
    if (UI.shake > 0.2) {
      sx = (Math.random() - 0.5) * UI.shake;
      sy = (Math.random() - 0.5) * UI.shake;
    }
    ctx.save();
    ctx.translate(sx, sy);

    drawPlayfield();
    drawDanger();
    drawGuide();

    // 과일은 상자 안쪽만 (잎이 나무 테두리를 덮지 않게)
    var wall = P.world.wall;
    ctx.save();
    ctx.beginPath();
    ctx.rect(wall - 1, -30, UI.worldW - (wall - 1) * 2, UI.worldH - P.world.floor - wall + 31);
    ctx.clip();
    drawBodies();
    drawFX();
    drawHeld();
    ctx.restore();

    ctx.restore();
  }

  /* ------------------------------------------------------------ HUD */
  function paintNext(tier) {
    WM.drawIcon(el.nextCanvas, tier, 0.4);
    if (el.nextName) el.nextName.textContent = WM.FRUITS[tier].name;
    if (el.nextCard) {
      el.nextCard.classList.remove('pop');
      void el.nextCard.offsetWidth;
      el.nextCard.classList.add('pop');
    }
  }

  function buildEvo() {
    if (!el.evo) return;
    el.evo.innerHTML = '';
    el.evoItems = [];
    for (var t = 1; t <= 11; t++) {
      var d = document.createElement('div');
      d.className = 'evo-i';
      d.setAttribute('data-tier', t);
      d.title = WM.FRUITS[t].name;
      var cv = document.createElement('canvas');
      cv.width = 52;
      cv.height = 52;
      cv.setAttribute('aria-label', WM.FRUITS[t].name);
      d.appendChild(cv);
      el.evo.appendChild(d);
      el.evoItems.push({ el: d, canvas: cv, tier: t });
    }
    paintEvo();
  }

  function paintEvo() {
    if (!el.evoItems) return;
    for (var i = 0; i < el.evoItems.length; i++) {
      var it = el.evoItems[i];
      it.el.classList.toggle('on', it.tier <= G.biggest);
      it.el.classList.toggle('next', it.tier === G.biggest + 1);
      WM.drawIcon(it.canvas, it.tier, 0.40);
    }
  }

  function bumpScore() {
    if (!el.scoreVal) return;
    el.scoreVal.classList.remove('bump');
    void el.scoreVal.offsetWidth;
    el.scoreVal.classList.add('bump');
  }

  function setScore(score, best) {
    if (el.scoreVal) el.scoreVal.textContent = fmt(score);
    if (el.bestVal) {
      el.bestVal.textContent = fmt(best);
      el.bestVal.classList.toggle('live', score > 0 && score >= best);
    }
  }

  /* ------------------------------------------------------------ 오버레이 */
  var toastTimer = 0;

  function toast(msg, ms) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.toast.classList.remove('show');
    }, ms || 1800);
  }

  function showOver(info) {
    if (!el.overScrim) return;
    var biggestName = WM.FRUITS[Math.min(11, Math.max(1, info.biggest))].name;
    el.overScore.textContent = fmt(info.score);
    el.overBest.textContent = fmt(info.best);
    el.overBiggest.textContent = biggestName;
    el.overNew.hidden = !info.newRecord;
    el.overEyebrow.textContent = info.newRecord ? 'NEW RECORD' : 'GAME OVER';
    var chBtn = document.getElementById('btnOverChallenge');
    if (chBtn) {
      chBtn.setAttribute('data-challenge-text',
        '수박 합치기 ' + fmt(info.score) + '점! 가장 큰 과일은 ' + biggestName +
        (info.newRecord ? ' (새 최고 기록!)' : '') + '. 내 점수 이길 수 있어?');
    }
    WM.drawIcon(el.biggestCanvas, Math.min(11, Math.max(1, info.biggest)), 0.44);
    el.overScrim.hidden = false;
    requestAnimationFrame(function () { el.overScrim.classList.add('show'); });

    // 🏆 랭킹 (ranking.js) — watermelon
    try {
      if (window.PlayRanking) {
        PlayRanking.result('watermelon', info.score, { into: '#overCard' });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
    if (info.newRecord) S.best();
    else S.over();
    el.live.textContent = '게임 오버. 점수 ' + fmt(info.score) + '점.';
  }

  function hideOver() {
    el.overScrim.classList.remove('show');
    setTimeout(function () { el.overScrim.hidden = true; }, 220);
  }

  function askRestart() {
    if (G.over) { doRestart(); return; }
    if (G.score <= 0 && P.bodies.length === 0) { doRestart(); return; }
    el.askScrim.hidden = false;
    requestAnimationFrame(function () { el.askScrim.classList.add('show'); });
  }

  function closeAsk() {
    el.askScrim.classList.remove('show');
    setTimeout(function () { el.askScrim.hidden = true; }, 180);
  }

  function doRestart() {
    S.tap();
    hideOver();
    closeAsk();
    G.reset();
    paintNext(G.next);
    paintEvo();
    setScore(0, G.best);
    el.live.textContent = '새로 시작합니다.';
  }

  /* ------------------------------------------------------------ 입력 */
  function worldX(clientX) {
    var rect = el.canvas.getBoundingClientRect();
    if (!rect.width) return G.aimX;
    return ((clientX - rect.left) / rect.width) * UI.worldW;
  }

  function onDown(e) {
    if (G.over) return;
    S.unlock();
    UI.aiming = true;
    UI.pointerId = e.pointerId;
    try { el.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    G.aimX = G.clampAim(worldX(e.clientX));
    hideHint();
    if (G.paused) G.resume();
    draw();
  }

  function onMove(e) {
    if (!UI.aiming) return;
    G.aimX = G.clampAim(worldX(e.clientX));
  }

  function onUp(e) {
    if (!UI.aiming) return;
    UI.aiming = false;
    try { el.canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    G.aimX = G.clampAim(worldX(e.clientX));
    if (G.drop()) {
      S.drop();
      if (el.aimHint) el.aimHint.classList.add('gone');
    }
  }

  function hideHint() {
    if (UI.hintDone) return;
    UI.hintDone = true;
    if (el.aimHint) {
      el.aimHint.classList.add('gone');
      setTimeout(function () { if (el.aimHint) el.aimHint.hidden = true; }, 500);
    }
  }

  function onKey(e) {
    if (G.over) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      G.aimX = G.clampAim(G.aimX + (e.key === 'ArrowLeft' ? -14 : 14));
      UI.aiming = true;
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      S.unlock();
      if (G.drop()) {
        S.drop();
        hideHint();
      }
    }
  }

  /* ------------------------------------------------------------ 시작 */
  function frame(ts) {
    if (!UI.last) UI.last = ts;
    var dt = (ts - UI.last) / 1000;
    UI.last = ts;
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(dt, 0.05);
    UI.t += dt;

    if (!G.paused && !G.over) {
      P.step(dt);
      G.update(dt);
    }
    updateFX(dt);
    draw();
    requestAnimationFrame(frame);
  }

  function init() {
    if (UI.inited) return;
    UI.inited = true;

    el.wrap = document.getElementById('boardWrap');
    el.canvas = document.getElementById('board');
    el.scoreVal = document.getElementById('scoreVal');
    el.bestVal = document.getElementById('bestVal');
    el.nextCanvas = document.getElementById('nextCanvas');
    el.nextName = document.getElementById('nextName');
    el.nextCard = document.getElementById('nextCard');
    el.evo = document.getElementById('evoStrip');
    el.aimHint = document.getElementById('aimHint');
    el.overScrim = document.getElementById('overScrim');
    el.overScore = document.getElementById('overScore');
    el.overBest = document.getElementById('overBest');
    el.overBiggest = document.getElementById('overBiggest');
    el.overNew = document.getElementById('overNew');
    el.overEyebrow = document.getElementById('overEyebrow');
    el.biggestCanvas = document.getElementById('biggestCanvas');
    el.askScrim = document.getElementById('askScrim');
    el.toast = document.getElementById('toast');
    el.live = document.getElementById('live');

    ctx = el.canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    WM.warmSprites();

    layout();
    buildEvo();

    // 콜백
    G.onScore = function (score, best) { setScore(score, best); };
    G.onNext = function (cur, next) { paintNext(next); };
    G.onMerge = function (tier, x, y, points, combo) {
      spawnMergeFX(tier, x, y, points, combo);
      S.pop(tier, combo);
      bumpScore();
      paintEvo();
      var shown = Math.min(11, Math.max(1, tier));
      if (tier === 11) toast('🍉 수박 완성!', 2200);
      else if (tier > 11) toast('🍉 수박 보너스!', 1600);
      else if (tier >= 7) toast(WM.FRUITS[shown].name + ' 등장!', 1100);
    };
    G.onOver = function (info) { showOver(info); paintEvo(); };
    G.onLand = function (body, speed) {
      S.land(body.r / 12);
    };

    // 첫 화면
    paintNext(G.next);
    setScore(G.score, G.best);
    paintEvo();

    // 입력
    el.canvas.addEventListener('pointerdown', onDown);
    el.canvas.addEventListener('pointermove', onMove);
    el.canvas.addEventListener('pointerup', onUp);
    el.canvas.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey);

    el.canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    document.getElementById('btnAgain').addEventListener('click', doRestart);
    document.getElementById('btnRestart').addEventListener('click', function () {
      S.unlock(); S.tap(); askRestart();
    });
    document.getElementById('btnAskNo').addEventListener('click', function () { S.unlock(); S.tap(); closeAsk(); });
    document.getElementById('btnAskYes').addEventListener('click', function () { S.unlock(); doRestart(); });
    // 게임 안내 모달 (조작법·규칙)
    var guideScrim = document.getElementById('guideScrim');
    function openGuide() {
      if (!guideScrim) return;
      guideScrim.hidden = false;
      requestAnimationFrame(function () { guideScrim.classList.add('show'); });
    }
    function closeGuide() {
      if (!guideScrim) return;
      guideScrim.classList.remove('show');
      setTimeout(function () { guideScrim.hidden = true; }, 180);
    }
    document.getElementById('btnGuide').addEventListener('click', function () { S.unlock(); S.tap(); openGuide(); });
    document.getElementById('btnGuideClose').addEventListener('click', closeGuide);
    guideScrim.addEventListener('click', function (e) { if (e.target === guideScrim) closeGuide(); });
    el.overScrim.addEventListener('click', function (e) {
      if (e.target === el.overScrim) return;
    });

    // 소리
    var btnSound = document.getElementById('btnSound');
    function paintSound() {
      var muted = WM.store.muted;
      btnSound.setAttribute('aria-pressed', muted ? 'false' : 'true');
      btnSound.setAttribute('aria-label', muted ? '소리 꺼짐' : '소리 켜짐');
      btnSound.classList.toggle('off', muted);
    }
    btnSound.addEventListener('click', function () {
      WM.store.muted = !WM.store.muted;
      S.setMuted(WM.store.muted);
      if (!WM.store.muted) { S.unlock(); S.tap(); }
      paintSound();
    });
    paintSound();
    S.setMuted(WM.store.muted);

    // 화면 가리면 멈춤
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        G.pause();
        S.suspend();
        UI.aiming = false;
      } else {
        UI.last = 0;
        S.resume();
        if (!G.over) G.resume();
      }
    });
    window.addEventListener('pagehide', function () { G.pause(); });
    window.addEventListener('beforeunload', function () { G.save(true); });

    // 크기
    var rt = 0;
    function onResize() {
      clearTimeout(rt);
      rt = setTimeout(function () {
        var before = UI.cssW;
        layout();
        paintNext(G.next);
        paintEvo();
        if (before !== UI.cssW) G.save(true);
      }, 120);
    }
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    if (global.ResizeObserver) {
      var ro = new ResizeObserver(function () {
        if (Math.abs(el.wrap.clientWidth - UI.cssW) > 1) onResize();
      });
      ro.observe(el.wrap);
    }

    // 저장된 판 이어서
    WM.store.init();
    var saved = WM.store.memory;
    var boot = function (data) {
      if (data && data.bodies && data.bodies.length) {
        G.restore(data);
        toast('하던 판을 이어서 시작해요', 1900);
      } else {
        G.reset();
      }
      paintNext(G.next);
      paintEvo();
      setScore(G.score, G.best);
      UI.last = 0;
      requestAnimationFrame(frame);
      setTimeout(function () {
        if (el.aimHint) {
          if (UI.hintDone) { el.aimHint.hidden = true; return; }
          el.aimHint.classList.add('show');
        }
      }, 500);
      setTimeout(function () {
        var b = document.getElementById('boot');
        if (b) b.classList.add('done');
      }, 260);
      setTimeout(function () {
        if (el.aimHint && !UI.hintDone) el.aimHint.classList.add('gone');
      }, 6800);
    };

    if (saved) boot(saved);
    else WM.store.recover().then(function (v) { boot(v); });
  }

  WM.ui = { init: init, layout: layout, resize: resize, UI: UI };
})(window);
