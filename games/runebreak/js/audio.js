/* =====================================================================
   RUNEBREAK — 소리 (Web Audio)
   ---------------------------------------------------------------
   · 효과음: CC0 RPG SFX 원본을 다듬어 audio/sfx/*.mp3 (tools/build_audio.py)
   · 배경음: CC0 "Heavenly Loop" 33.6초 앰비언트 루프 (audio/bgm.ogg)
   · 얇은 전자음(사인/사각파) 대신 실제 녹음 소리를 약간의 리버브와 함께 쓴다.
   · 무음 토글은 배경음·효과음 모두에 적용한다.
   · 앱이 화면에서 사라지면(전화 수신 등) 배경음을 멈추고, 돌아오면 이어서 깐다.
   ===================================================================== */
(function (global) {
  'use strict';

  var SFX_BASE = 'audio/sfx/';
  var MUSIC_OGG = 'audio/bgm.ogg';
  var MUSIC_MP3 = 'audio/bgm.mp3';

  // 역할별 게인 — 파일은 피크 -2dBFS 로 맞춰 두었다.
  var G = {
    pick: 0.46,
    drop: 0.26,
    tap: 0.24,
    match: 0.62,
    combo: 0.52,
    seal: 0.60,
    metal: 0.26,
    bomb: 0.60,
    stones: 0.34,
    ice: 0.44,
    error: 0.38,
    win: 0.34,
    fail: 0.46
  };

  var MUSIC_VOL = 0.42;

  var A = {
    ctx: null,
    master: null,
    comp: null,
    sfxBus: null,
    musicBus: null,
    reverb: null,
    muted: false,

    buffers: {},
    loading: {},
    missing: {},

    music: null,
    musicLoading: false,
    musicWanted: false,
    ducked: false,
    suspendedByHide: false,
    _hideTimer: 0,

    /* ------------------------------------------------------------ 초기화 */
    init: function () {
      if (this.ctx) {
        if (this.ctx.state === 'suspended' && !this.suspendedByHide) {
          this.ctx.resume().catch(function () {});
        }
        this.startMusic();
        return;
      }
      var C = global.AudioContext || global.webkitAudioContext;
      if (!C) return;
      try { this.ctx = new C(); } catch (e) { this.ctx = null; return; }
      var ctx = this.ctx;

      this.comp = ctx.createDynamicsCompressor();
      if (this.comp.threshold) {
        this.comp.threshold.value = -18;
        this.comp.knee.value = 22;
        this.comp.ratio.value = 2.6;
        this.comp.attack.value = 0.006;
        this.comp.release.value = 0.24;
      }
      this.comp.connect(ctx.destination);

      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.comp);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 1;
      this.sfxBus.connect(this.master);

      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0;
      this.musicBus.connect(this.master);

      // 짧은 홀 리버브 — 소리에 공간을 주지만 과하지 않게(웻 25%).
      try {
        this.reverb = ctx.createConvolver();
        this.reverb.buffer = this.makeIR(1.7, 2.9);
        var wet = ctx.createGain();
        wet.gain.value = 0.26;
        this.reverb.connect(wet);
        wet.connect(this.master);
      } catch (e) { this.reverb = null; }

      this.preloadSfx();
      this.startMusic();
    },

    makeIR: function (seconds, decay) {
      var ctx = this.ctx;
      var rate = ctx.sampleRate;
      var len = Math.max(1, Math.floor(rate * seconds));
      var buf = ctx.createBuffer(2, len, rate);
      for (var ch = 0; ch < 2; ch++) {
        var d = buf.getChannelData(ch);
        var last = 0;
        for (var i = 0; i < len; i++) {
          var t = i / len;
          var n = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
          // 아주 살짝 저역으로 부드럽게 (하이를 깎아 쇳소리 제거)
          last = last * 0.62 + n * 0.38;
          d[i] = last * (i < rate * 0.012 ? i / (rate * 0.012) : 1);
        }
      }
      return buf;
    },

    /* ------------------------------------------------------------ 로딩 */
    fetchBuffer: function (name, urls, done) {
      var self = this;
      if (this.buffers[name]) { if (done) done(this.buffers[name]); return; }
      if (this.loading[name]) { if (done) this.loading[name].push(done); return; }
      if (this.missing[name]) { if (done) done(null); return; }
      this.loading[name] = done ? [done] : [];

      var ctx = this.ctx;
      var tryAt = function (i) {
        if (i >= urls.length) {
          self.missing[name] = true;
          var cbs = self.loading[name] || [];
          delete self.loading[name];
          cbs.forEach(function (cb) { cb(null); });
          return;
        }
        global.fetch(urls[i], { cache: 'force-cache' }).then(function (r) {
          if (!r.ok) throw new Error('http ' + r.status);
          return r.arrayBuffer();
        }).then(function (ab) {
          return new Promise(function (res, rej) {
            var p = ctx.decodeAudioData(ab, res, rej);
            if (p && p.then) p.then(res, rej);
          });
        }).then(function (buf) {
          self.buffers[name] = buf;
          var cbs = self.loading[name] || [];
          delete self.loading[name];
          cbs.forEach(function (cb) { cb(buf); });
        }).catch(function () {
          tryAt(i + 1);
        });
      };
      tryAt(0);
    },

    preloadSfx: function () {
      var self = this;
      Object.keys(G).forEach(function (name) {
        self.fetchBuffer(name, [SFX_BASE + name + '.mp3']);
      });
    },

    /* ------------------------------------------------------------ 재생 */
    sample: function (name, opt) {
      var ctx = this.ctx;
      if (!ctx) return;
      var buf = this.buffers[name];
      if (!buf) {
        this.fetchBuffer(name, [SFX_BASE + name + '.mp3']);
        return;
      }
      opt = opt || {};
      var t0 = ctx.currentTime + (opt.delay || 0) + 0.002;
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = opt.rate || 1;
      var g = ctx.createGain();
      g.gain.value = opt.gain == null ? (G[name] || 0.4) : opt.gain;
      src.connect(g);
      g.connect(this.sfxBus);
      if (this.reverb && opt.send) {
        var s = ctx.createGain();
        s.gain.value = opt.send;
        g.connect(s);
        s.connect(this.reverb);
      }
      src.start(t0);
    },

    play: function (name, opt) {
      if (!this.ctx || this.muted) return;
      opt = opt || {};
      switch (name) {
        case 'pick':
          this.sample('pick', { gain: G.pick, rate: 0.97 + Math.random() * 0.07, send: 0.16 });
          break;
        case 'drop':
          this.sample('drop', { gain: G.drop * (opt.gain || 1), rate: 0.99 + Math.random() * 0.04, send: 0.18 });
          break;
        case 'tap':
          this.sample('tap', { gain: G.tap, rate: 1.02, send: 0.10 });
          break;
        case 'match':
          // 보석이 부딪히는 반짝임 — 콤보마다 살짝 올려 준다.
          this.sample('match', { gain: G.match, rate: 1 + Math.min(0.18, (opt.step || 0) * 0.03), send: 0.30 });
          break;
        case 'combo':
          this.sample('combo', { gain: G.combo, send: 0.34 });
          this.sample('match', { gain: G.match * 0.55, delay: 0.03, rate: 1.12, send: 0.30 });
          break;
        case 'seal':
          this.sample('seal', { gain: G.seal, send: 0.30 });
          this.sample('metal', { gain: G.metal, delay: 0.02, rate: 1.0, send: 0.34 });
          break;
        case 'bomb':
          this.sample('bomb', { gain: G.bomb, send: 0.20 });
          this.sample('stones', { gain: G.stones, rate: 0.92, delay: 0.01, send: 0.18 });
          break;
        case 'ice':
          this.sample('ice', { gain: G.ice, rate: 1.28, send: 0.34 });
          break;
        case 'error':
          this.sample('error', { gain: G.error, rate: 0.96, send: 0.12 });
          break;
        case 'win':
          // 금빛 아르페지오 — 실제 종소리를 음정만 올려 쌓는다.
          (function (self) {
            var notes = [
              { r: 0.75, d: 0.00, g: 0.42 },
              { r: 1.00, d: 0.09, g: 0.42 },
              { r: 1.25, d: 0.18, g: 0.40 },
              { r: 1.50, d: 0.27, g: 0.38 },
              { r: 2.00, d: 0.38, g: 0.34 }
            ];
            notes.forEach(function (n) {
              self.sample('win', { gain: n.g, rate: n.r, delay: n.d, send: 0.40 });
            });
            self.sample('combo', { gain: 0.22, delay: 0.06, send: 0.40 });
          })(this);
          break;
        case 'fail':
          this.sample('fail', { gain: G.fail, rate: 0.72, send: 0.30 });
          this.sample('stones', { gain: 0.28, rate: 0.58, delay: 0.05, send: 0.24 });
          break;
        default:
          break;
      }
    },

    /* ------------------------------------------------------------ 배경음 */
    startMusic: function () {
      var self = this;
      if (!this.ctx) return;
      this.musicWanted = true;
      if (this.music || this.musicLoading) return;
      this.musicLoading = true;
      this.fetchBuffer('bgm', [MUSIC_OGG, MUSIC_MP3], function (buf) {
        self.musicLoading = false;
        if (!buf || !self.ctx) return;
        var src = self.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.connect(self.musicBus);
        try { src.start(0); } catch (e) { return; }
        self.music = src;
        self.applyMusicGain(3.0);
      });
    },

    musicTarget: function () {
      if (this.muted || this.hidden) return 0;
      return MUSIC_VOL * (this.ducked ? 0.28 : 1);
    },

    applyMusicGain: function (ramp) {
      if (!this.ctx || !this.musicBus) return;
      var t = this.ctx.currentTime;
      var g = this.musicBus.gain;
      try {
        g.cancelScheduledValues(t);
        g.setValueAtTime(Math.max(0.0001, g.value), t);
        g.linearRampToValueAtTime(this.musicTarget(), t + (ramp || 0.6));
      } catch (e) {
        g.value = this.musicTarget();
      }
    },

    duck: function (on) {
      this.ducked = !!on;
      if (this.ctx && !this.suspendedByHide) this.applyMusicGain(0.5);
    },

    /** 전화·앱 전환으로 화면이 가려지면 배경음을 멈춘다. */
    hide: function () {
      var self = this;
      this.hidden = true;
      if (!this.ctx) return;
      this.applyMusicGain(0.40);
      clearTimeout(this._hideTimer);
      this._hideTimer = setTimeout(function () {
        if (!self.ctx || !self.hidden) return;
        self.suspendedByHide = true;
        if (self.ctx.suspend) {
          try { self.ctx.suspend().catch(function () {}); } catch (e) {}
        }
      }, 460);
    },

    /** 돌아오면 이어서 깐다. (첫 제스처 전이면 아무것도 하지 않는다) */
    show: function () {
      var self = this;
      this.hidden = false;
      clearTimeout(this._hideTimer);
      if (!this.ctx) return;
      var after = function () {
        self.suspendedByHide = false;
        self.ducked = false;
        self.applyMusicGain(1.6);
        if (self.musicWanted) self.startMusic();
      };
      if (this.ctx.state === 'suspended') {
        try { this.ctx.resume().then(after).catch(after); } catch (e) { after(); }
      } else {
        after();
      }
    },

    setMuted: function (m) {
      this.muted = !!m;
      if (!this.ctx) return;
      var t = this.ctx.currentTime;
      var g = this.master.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(Math.max(0.0001, g.value), t);
      g.linearRampToValueAtTime(this.muted ? 0 : 0.9, t + 0.16);
      if (this.ctx.state === 'suspended' && !this.muted && !this.suspendedByHide) {
        this.ctx.resume().catch(function () {});
      }
      if (!this.muted && this.musicWanted) this.startMusic();
    },

    /** 디버그/테스트용 상태 */
    status: function () {
      return {
        ctx: !!this.ctx,
        state: this.ctx ? this.ctx.state : 'none',
        muted: this.muted,
        music: !!this.music,
        musicGain: this.musicBus ? this.musicBus.gain.value : 0,
        buffers: Object.keys(this.buffers),
        missing: Object.keys(this.missing)
      };
    }
  };

  global.RB = global.RB || {};
  global.RB.Audio = A;
})(window);
