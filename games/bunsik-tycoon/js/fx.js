/* =====================================================================
   🍢 골목 분식 푸드트럭 v3 — FX 레이어 (Phaser 3.90 WebGL/Canvas 파티클 씬 + Canvas2D 폴백)
   · 투명 Phaser.Game 오버레이: 김/기포 · 코인 포물선 폭발 · 황금 스파클 · 떠다니는 팁 텍스트
     · 비 빗방울 · 야시장 등불 빛가루 · 피버 불꽃 · 축하 꽃가루 · 화면 셰이크
   · window.Phaser 가 없으면(오프라인·CDN 차단) 동일 API 를 Canvas2D 로 그린다.
   ===================================================================== */
(function () {
  'use strict';

  const POP_COLORS = {
    '': '#ffffff', gold: '#ffe066', money: '#9cff8a', bad: '#ff9d8a',
    tip: '#b6f0ff', vip: '#ffd54a', fever: '#ffb347', staff: '#c7f7d0',
  };

  /* -------------------------------------------------------------
   * 1. Phaser 백엔드
   * ------------------------------------------------------------- */
  function createPhaserBackend(opts) {
    const Phaser = window.Phaser;
    if (!Phaser) return null;
    const mountEl = opts.mount, appEl = opts.appEl;
    let W = opts.width || 390, H = opts.height || 844;
    const K = Math.min(2, window.devicePixelRatio || 1);   // 선명한 파티클·텍스트용 캔버스 픽셀 배율
    let PW = Math.max(1, Math.round(W * K)), PH = Math.max(1, Math.round(H * K));
    const state = { spawned: 0, fps: 60, ready: false, scene: null, game: null };

    class FxScene extends Phaser.Scene {
      constructor() { super('FxScene'); }
      create() {
        state.scene = this;
        const g = this.make.graphics({ x: 0, y: 0, add: false });
        // --- 코인 ---
        g.fillStyle(0xffd54a, 1); g.fillCircle(9, 9, 8.5);
        g.lineStyle(2, 0xb97c10, 1); g.strokeCircle(9, 9, 8.5);
        g.fillStyle(0xfff4b8, 0.95); g.fillCircle(7, 6.5, 2.6);
        g.generateTexture('pcoin', 18, 18); g.clear();
        // --- 반짝 별 ---
        g.fillStyle(0xffffff, 1);
        g.fillTriangle(10, 0, 12.6, 7.4, 17.4, 10);
        g.fillTriangle(10, 20, 12.6, 12.6, 17.4, 10);
        g.fillTriangle(0, 10, 7.4, 7.4, 10, 7.4);
        g.fillTriangle(0, 10, 10, 12.6, 7.4, 12.6);
        g.fillCircle(10, 10, 3.2);
        g.generateTexture('pstar', 20, 20); g.clear();
        // --- 부드러운 김 ---
        g.fillStyle(0xffffff, 0.30); g.fillCircle(16, 16, 15);
        g.fillStyle(0xffffff, 0.35); g.fillCircle(14, 14, 10);
        g.fillStyle(0xffffff, 0.4); g.fillCircle(13, 13, 5);
        g.generateTexture('ppuff', 32, 32); g.clear();
        // --- 기포 ---
        g.lineStyle(2.2, 0xffffff, 0.95); g.strokeCircle(8, 8, 6.4);
        g.fillStyle(0xffffff, 0.35); g.fillCircle(6, 6, 1.8);
        g.generateTexture('pbubble', 16, 16); g.clear();
        // --- 빗방울 ---
        g.fillStyle(0x9fdcff, 0.95);
        g.fillRoundedRect(1, 0, 3.2, 14, 1.6);
        g.generateTexture('pdrop', 6, 14); g.clear();
        // --- 등불 빛가루 ---
        g.fillStyle(0xffd27a, 0.25); g.fillCircle(12, 12, 12);
        g.fillStyle(0xffe6a8, 0.55); g.fillCircle(12, 12, 7);
        g.fillStyle(0xfff6d8, 0.95); g.fillCircle(12, 12, 3);
        g.generateTexture('pglow', 24, 24); g.clear();
        // --- 피버 불꽃 ---
        g.fillStyle(0xff7a1a, 0.9); g.fillCircle(6, 7, 5);
        g.fillStyle(0xffd24a, 0.95); g.fillCircle(6, 8, 2.8);
        g.generateTexture('pember', 12, 14); g.clear();
        // --- 꽃가루 ---
        g.fillStyle(0xffffff, 1); g.fillRect(0, 0, 8, 12);
        g.generateTexture('pconf', 8, 12); g.destroy();

        this.steamE = this.add.particles(0, 0, 'ppuff', {
          lifespan: { min: 700, max: 1150 }, speedY: { min: -78 * K, max: -32 * K }, speedX: { min: -20 * K, max: 20 * K },
          scale: { start: 0.35 * K, end: 1.25 * K }, alpha: { start: 0.5, end: 0 }, emitting: false,
        }).setDepth(10);
        this.bubE = this.add.particles(0, 0, 'pbubble', {
          lifespan: { min: 450, max: 780 }, speedY: { min: -95 * K, max: -40 * K }, speedX: { min: -16 * K, max: 16 * K },
          scale: { start: 0.45 * K, end: 0.95 * K }, alpha: { start: 0.95, end: 0 }, emitting: false,
        }).setDepth(11);
        this.sparkE = this.add.particles(0, 0, 'pstar', {
          lifespan: { min: 380, max: 680 }, speed: { min: 70 * K, max: 230 * K }, angle: { min: 0, max: 360 },
          scale: { start: 0.85 * K, end: 0.15 * K }, alpha: { start: 1, end: 0 }, rotate: { min: 0, max: 300 },
          tint: [0xffe066, 0xffd54a, 0xfff3b0, 0xffa53d], emitting: false, blendMode: 'ADD',
        }).setDepth(22);
        this.coinE = this.add.particles(0, 0, 'pcoin', {
          lifespan: { min: 620, max: 920 }, speed: { min: 170 * K, max: 380 * K }, angle: { min: -155, max: -25 },
          gravityY: 760 * K, scale: { start: 0.95 * K, end: 0.55 * K }, rotate: { min: -180, max: 180 },
          alpha: { start: 1, end: 0.15 }, emitting: false,
        }).setDepth(26);
        this.confE = this.add.particles(0, 0, 'pconf', {
          lifespan: { min: 750, max: 1250 }, speed: { min: 130 * K, max: 340 * K }, angle: { min: -160, max: -20 },
          gravityY: 540 * K, scale: { min: 0.55 * K, max: 1.05 * K }, rotate: { min: 0, max: 360 },
          tint: [0xffd54a, 0xff6b6b, 0x4fc3f7, 0x81c784, 0xf48fb1, 0xffffff], emitting: false,
        }).setDepth(38);
        this.rainE = this.add.particles(0, 0, 'pdrop', {
          lifespan: { min: 900, max: 1300 }, speedY: { min: 520 * K, max: 700 * K }, speedX: { min: -46 * K, max: -16 * K },
          scaleY: { min: 0.55 * K, max: 1.05 * K }, scaleX: 0.55 * K, alpha: { start: 0.78, end: 0.25 }, emitting: false,
        }).setDepth(60);
        this.glowE = this.add.particles(0, 0, 'pglow', {
          lifespan: { min: 1800, max: 2900 }, speedY: { min: -18 * K, max: -4 * K }, speedX: { min: -12 * K, max: 12 * K },
          scale: { start: 0.3 * K, end: 1.05 * K }, alpha: { start: 0.75, end: 0 }, emitting: false, blendMode: 'ADD',
        }).setDepth(12);
        this.emberE = this.add.particles(0, 0, 'pember', {
          lifespan: { min: 850, max: 1450 }, speedY: { min: -320 * K, max: -170 * K }, speedX: { min: -34 * K, max: 34 * K },
          scale: { start: 1 * K, end: 0.2 * K }, alpha: { start: 0.95, end: 0 }, emitting: false, blendMode: 'ADD',
        }).setDepth(56);

        this.flags = { rain: false, glow: false, embers: false };
        this.accRain = 0; this.accGlow = 0; this.accEmber = 0;
        this.emitters = [this.steamE, this.bubE, this.sparkE, this.coinE, this.confE, this.rainE, this.glowE, this.emberE];
        state.ready = true;
      }

      update(time, delta) {
        state.fps = Math.round(this.game.loop.actualFps || 60);
        const f = this.flags;
        if (f.rain) {
          this.accRain += delta;
          while (this.accRain >= 34) {
            this.accRain -= 34;
            this.rainE.emitParticleAt((Math.random() * (W + 130) - 12) * K, -12 * K, 1);
            state.spawned++;
          }
        }
        if (f.embers) {
          this.accEmber += delta;
          while (this.accEmber >= 65) {
            this.accEmber -= 65;
            this.emberE.emitParticleAt((16 + Math.random() * (W - 32)) * K, (H + 6) * K, 1);
            state.spawned++;
          }
        }
        if (f.glow) {
          this.accGlow += delta;
          while (this.accGlow >= 230) {
            this.accGlow -= 230;
            this.glowE.emitParticleAt(Math.random() * W * K, (56 + Math.random() * 180) * K, 1);
            state.spawned++;
          }
        }
      }
    }

    const config = {
      type: Phaser.AUTO,
      parent: mountEl,
      width: PW, height: PH,
      transparent: true,
      banner: false,
      audio: { noAudio: true },
      input: { keyboard: false, mouse: false, touch: false, gamepad: false },
      render: { antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' },
      scale: { mode: Phaser.Scale.NONE, autoCenter: Phaser.Scale.NO_CENTER },
      scene: [FxScene],
    };
    let game;
    try {
      game = new Phaser.Game(config);
    } catch (e) {
      return null;
    }
    state.game = game;

    function scene() { return state.scene; }
    function emitter(key) { const s = scene(); return s ? s[key] : null; }
    function alive() {
      const s = scene(); if (!s) return 0;
      let n = 0;
      for (let i = 0; i < s.emitters.length; i++) {
        try { n += s.emitters[i].getAliveParticleCount(); } catch (e) {}
      }
      return n;
    }

    const backend = {
      engine: 'phaser',
      version: Phaser.VERSION || '',
      renderer: () => (game && game.renderer ? (game.renderer.type === 2 ? 'webgl' : 'canvas') : 'none'),
      ready: () => state.ready,
      resize: function (w, h) {
        W = Math.max(1, w); H = Math.max(1, h);
        PW = Math.round(W * K); PH = Math.round(H * K);
        try { game.scale.resize(PW, PH); } catch (e) {}
      },
      pop: function (x, y, text, cls) {
        const s = scene(); if (!s) return;
        const fever = cls === 'fever';
        const size = fever ? 19 : (cls === 'gold' || cls === 'vip') ? 18 : (cls === 'money' ? 17 : 16);
        const px = x * K, py = Math.max(118, y) * K;
        const t = s.add.text(px, py, text, {
          fontFamily: '"Pretendard","Malgun Gothic","Noto Sans KR",sans-serif',
          fontSize: (size * K) + 'px', fontStyle: 'bold',
          color: POP_COLORS[cls] || POP_COLORS[''],
          stroke: cls === 'staff' ? '#1c5a2a' : '#4a2208', strokeThickness: 4 * K,
          align: 'center',
        }).setOrigin(0.5).setDepth(70).setResolution(K);
        s.tweens.add({
          targets: t, y: py - (cls === 'vip' ? 54 : 38) * K,
          scale: { from: 1.0, to: 1.1 }, duration: fever ? 900 : 780, ease: 'Cubic.easeOut',
        });
        s.tweens.add({
          targets: t, alpha: { from: 1, to: 0 }, delay: fever ? 520 : 400, duration: fever ? 420 : 360, ease: 'Quad.easeIn',
          onComplete: function () { t.destroy(); },
        });
        state.spawned++;
      },
      sparkle: function (x, y, n) {
        const e = emitter('sparkE'); if (!e) return;
        e.emitParticleAt(x * K, y * K, n || 9);
        state.spawned += (n || 9);
      },
      coins: function (x, y, n) {
        const e = emitter('coinE'); if (!e) return;
        e.emitParticleAt(x * K, y * K, n || 12);
        state.spawned += (n || 12);
      },
      confetti: function (x, y) {
        const e = emitter('confE'); if (!e) return;
        e.emitParticleAt(x * K, y * K, 26);
        state.spawned += 26;
      },
      ring: function (x, y) {
        const s = scene(); if (!s) return;
        const c = s.add.circle(x * K, y * K, 40 * K, 0xffd54a, 0).setStrokeStyle(3.4 * K, 0xffd54a, 1).setDepth(20).setScale(0.22);
        s.tweens.add({
          targets: c, scale: 1.55, alpha: { from: 0.95, to: 0 }, duration: 460, ease: 'Cubic.easeOut',
          onComplete: function () { c.destroy(); },
        });
      },
      steam: function (x, y, kind) {
        const s = scene(); if (!s) return;
        const px = x * K, py = y * K;
        if (kind === 'bubble') { s.bubE.emitParticleAt(px, py, 1); state.spawned++; }
        else if (kind === 'frost') {
          s.steamE.emitParticleAt(px, py, 1); s.bubE.emitParticleAt(px + (Math.random() * 14 - 7) * K, py, 1); state.spawned += 2;
        } else if (kind === 'spark') { s.sparkE.emitParticleAt(px, py, 1); state.spawned++; }
        else { s.steamE.emitParticleAt(px, py, 1); state.spawned++; }
      },
      setRain: function (on) { const s = scene(); if (s) s.flags.rain = !!on; },
      setGlow: function (on) { const s = scene(); if (s) s.flags.glow = !!on; },
      setEmbers: function (on) { const s = scene(); if (s) s.flags.embers = !!on; },
      clear: function () {
        const s = scene(); if (!s) return;
        s.flags.rain = false; s.flags.glow = false; s.flags.embers = false;
        for (let i = 0; i < s.emitters.length; i++) { try { s.emitters[i].killAll(); } catch (e) {} }
      },
      texts: function () {
        const s = scene(); if (!s) return [];
        return s.children.list.filter(function (o) { return o.type === 'Text'; }).map(function (o) {
          return { text: o.text, x: Math.round(o.x), y: Math.round(o.y), alpha: +o.alpha.toFixed(2), depth: o.depth };
        });
      },
      stats: function () {
        const s = scene();
        return {
          engine: 'phaser', phaserVersion: Phaser.VERSION || '', renderer: backend.renderer(),
          ready: state.ready, fps: state.fps, spawned: state.spawned, alive: alive(),
          flags: s ? Object.assign({}, s.flags) : null,
          canvas: (() => { const c = mountEl.querySelector('canvas'); return c ? { w: c.width, h: c.height } : null; })(),
        };
      },
    };
    return backend;
  }

  /* -------------------------------------------------------------
   * 2. Canvas2D 폴백 백엔드 (Phaser 없을 때 동일 API)
   * ------------------------------------------------------------- */
  function createCanvas2DBackend(opts) {
    const mountEl = opts.mount, appEl = opts.appEl;
    let W = opts.width || 390, H = opts.height || 844;
    const cv = document.createElement('canvas');
    cv.className = 'fx2d-canvas';
    mountEl.appendChild(cv);
    const ctx = cv.getContext('2d');
    function fit() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    fit();
    const parts = [], texts = [], rings = [];
    const state = { spawned: 0, fps: 60 };
    const flags = { rain: false, glow: false, embers: false };
    let acc = 0, last = 0;
    function add(p) { if (parts.length < 420) parts.push(p); state.spawned++; }
    function loop(ts) {
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, (ts - (last || ts)) / 1000 || 0.016);
      last = ts; state.fps = Math.round(1 / Math.max(0.001, dt));
      ctx.clearRect(0, 0, W, H);
      acc += dt * 1000;
      if (flags.rain && acc > 34) { acc = 0; add({ t: 'drop', x: Math.random() * (W + 120) - 10, y: -12, vx: -30, vy: 600, g: 0, life: 1.3, max: 1.3, size: 3 }); }
      if (flags.embers) { const e = Date.now() % 65 < 16; if (e) add({ t: 'ember', x: 16 + Math.random() * (W - 32), y: H + 6, vx: Math.random() * 40 - 20, vy: -240, g: 0, life: 1.2, max: 1.2, size: 5 }); }
      if (flags.glow) { const g2 = Date.now() % 230 < 16; if (g2) add({ t: 'glow', x: Math.random() * W, y: 56 + Math.random() * 180, vx: 0, vy: -10, g: 0, life: 2.2, max: 2.2, size: 10 }); }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; }
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        const k = p.life / p.max, a = Math.max(0, Math.min(1, k * 1.5));
        ctx.globalAlpha = a;
        if (p.t === 'coin') {
          ctx.fillStyle = '#ffd54a'; ctx.strokeStyle = '#b97c10'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.283); ctx.fill(); ctx.stroke();
        } else if (p.t === 'star') {
          ctx.fillStyle = p.color || '#ffe066';
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * k, 0, 6.283); ctx.fill();
        } else if (p.t === 'steam') {
          ctx.fillStyle = 'rgba(255,255,255,' + (0.45 * k) + ')';
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.5 - k * 0.7), 0, 6.283); ctx.fill();
        } else if (p.t === 'bubble') {
          ctx.strokeStyle = 'rgba(255,255,255,' + (0.9 * k) + ')'; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.283); ctx.stroke();
        } else if (p.t === 'drop') {
          ctx.fillStyle = 'rgba(159,220,255,' + (0.75 * k) + ')';
          ctx.fillRect(p.x, p.y, 2.4, 13);
        } else if (p.t === 'ember') {
          ctx.fillStyle = 'rgba(255,150,40,' + (0.9 * k) + ')';
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * k, 0, 6.283); ctx.fill();
        } else if (p.t === 'glow') {
          ctx.fillStyle = 'rgba(255,214,120,' + (0.4 * k) + ')';
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.283); ctx.fill();
        } else if (p.t === 'conf') {
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.life * 8); ctx.fillStyle = p.color;
          ctx.globalAlpha = a; ctx.fillRect(-4, -6, 8, 12); ctx.restore();
        }
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]; r.t += dt;
        const k = r.t / 0.46; if (k >= 1) { rings.splice(i, 1); continue; }
        ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(r.x, r.y, 10 + k * 52, 0, 6.283); ctx.stroke();
      }
      for (let i = texts.length - 1; i >= 0; i--) {
        const t = texts[i]; t.t += dt;
        const k = t.t / 0.9; if (k >= 1) { texts.splice(i, 1); continue; }
        ctx.globalAlpha = 1 - k * k; ctx.font = '900 ' + t.size + 'px Pretendard, Malgun Gothic, sans-serif';
        ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#4a2208';
        ctx.strokeText(t.s, t.x, t.y - k * 52); ctx.fillStyle = t.color; ctx.fillText(t.s, t.x, t.y - k * 52);
      }
      ctx.globalAlpha = 1;
    }
    requestAnimationFrame(loop);
    const COLORS = POP_COLORS;
    return {
      engine: 'canvas2d', version: '', renderer: () => 'canvas2d', ready: () => true,
      resize: function (w, h) { W = Math.max(1, w); H = Math.max(1, h); fit(); },
      pop: function (x, y, text, cls) { texts.push({ x: x, y: y, s: text, color: COLORS[cls] || '#fff', size: cls === 'fever' ? 19 : 16, t: 0 }); state.spawned++; },
      sparkle: function (x, y, n) { n = n || 9; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, sp = 70 + Math.random() * 150; add({ t: 'star', x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 0, life: 0.55, max: 0.55, size: 4 }); } },
      coins: function (x, y, n) { n = n || 12; for (let i = 0; i < n; i++) { add({ t: 'coin', x: x, y: y, vx: (Math.random() - 0.5) * 340, vy: -140 - Math.random() * 240, g: 760, life: 0.8, max: 0.8, size: 6 }); } },
      confetti: function (x, y) { const cs = ['#ffd54a', '#ff6b6b', '#4fc3f7', '#81c784', '#f48fb1', '#fff']; for (let i = 0; i < 26; i++) { add({ t: 'conf', x: x, y: y, vx: (Math.random() - 0.5) * 300, vy: -120 - Math.random() * 260, g: 540, life: 1.0, max: 1.0, size: 5, color: cs[i % cs.length] }); } },
      ring: function (x, y) { rings.push({ x: x, y: y, t: 0 }); },
      steam: function (x, y, kind) {
        if (kind === 'bubble') add({ t: 'bubble', x: x, y: y, vx: Math.random() * 24 - 12, vy: -65, g: 0, life: 0.6, max: 0.6, size: 3.4 });
        else if (kind === 'frost') { add({ t: 'steam', x: x, y: y, vx: Math.random() * 16 - 8, vy: -40, g: 0, life: 0.8, max: 0.8, size: 8 }); add({ t: 'bubble', x: x, y: y, vx: Math.random() * 24 - 12, vy: -70, g: 0, life: 0.6, max: 0.6, size: 3.2 }); }
        else if (kind === 'spark') add({ t: 'star', x: x, y: y, vx: Math.random() * 40 - 20, vy: -30, g: 0, life: 0.5, max: 0.5, size: 3 });
        else add({ t: 'steam', x: x, y: y, vx: Math.random() * 20 - 10, vy: -55 - Math.random() * 25, g: 0, life: 0.9, max: 0.9, size: 9 });
      },
      setRain: function (on) { flags.rain = !!on; },
      setGlow: function (on) { flags.glow = !!on; },
      setEmbers: function (on) { flags.embers = !!on; },
      clear: function () { parts.length = 0; texts.length = 0; rings.length = 0; flags.rain = flags.glow = flags.embers = false; },
      stats: function () { return { engine: 'canvas2d', phaserVersion: '', renderer: 'canvas2d', ready: true, fps: state.fps, spawned: state.spawned, alive: parts.length, flags: Object.assign({}, flags), canvas: { w: cv.width, h: cv.height } }; },
    };
  }

  /* -------------------------------------------------------------
   * 3. 파사드 (셰이크 포함)
   * ------------------------------------------------------------- */
  window.BunsikFx = {
    create: function (opts) {
      let backend = null;
      try { backend = createPhaserBackend(opts); } catch (e) { backend = null; }
      if (!backend) {
        try { backend = createCanvas2DBackend(opts); } catch (e2) { backend = null; }
      }
      if (!backend) {
        backend = { engine: 'none', version: '', renderer: () => 'none', ready: () => false, resize: function () {}, pop: function () {}, sparkle: function () {}, coins: function () {}, confetti: function () {}, ring: function () {}, steam: function () {}, setRain: function () {}, setGlow: function () {}, setEmbers: function () {}, clear: function () {}, stats: function () { return { engine: 'none', fps: 0, spawned: 0, alive: 0 }; } };
      }
      const appEl = opts.appEl;
      let shakeTimer = 0;
      backend.shake = function (power) {
        if (!appEl) return;
        const cls = power === 'lg' ? 'shake-lg' : 'shake-sm';
        appEl.classList.remove('shake-sm', 'shake-lg');
        // 강제 리플로우로 애니메이션 재시작
        void appEl.offsetWidth;
        appEl.classList.add(cls);
        clearTimeout(shakeTimer);
        shakeTimer = setTimeout(function () { appEl.classList.remove(cls); }, power === 'lg' ? 520 : 340);
      };
      return backend;
    },
  };
})();
