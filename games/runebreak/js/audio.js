/* =====================================================================
   RUNEBREAK — 소리 (Web Audio)
   부드러운 종·현 소리 위주. 무음 토글을 항상 존중한다.
   ===================================================================== */
(function (global) {
  'use strict';

  var A = {
    ctx: null,
    master: null,
    muted: false,

    init: function () {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      var C = global.AudioContext || global.webkitAudioContext;
      if (!C) return;
      try {
        this.ctx = new C();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.ctx.destination);
      } catch (e) { this.ctx = null; }
    },

    setMuted: function (m) {
      this.muted = !!m;
      if (this.master) this.master.gain.value = m ? 0 : 0.5;
    },

    tone: function (freq, t0, dur, type, gain, glideTo) {
      if (!this.ctx || this.muted) return;
      var ctx = this.ctx;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain || 0.12, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(this.master);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    },

    noise: function (t0, dur, gain, freq) {
      if (!this.ctx || this.muted) return;
      var ctx = this.ctx;
      var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(freq || 1400, t0);
      var g = ctx.createGain();
      g.gain.value = gain || 0.06;
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t0);
    },

    play: function (name) {
      if (!this.ctx || this.muted) return;
      var t = this.ctx.currentTime + 0.001;
      switch (name) {
        case 'pick':
          this.tone(520, t, 0.10, 'sine', 0.07, 700);
          this.tone(1040, t, 0.06, 'triangle', 0.025);
          break;
        case 'drop':
          this.tone(300, t, 0.12, 'sine', 0.07, 220);
          break;
        case 'match':
          [523.25, 659.25, 783.99].forEach(function (f, i) {
            A.tone(f, t + i * 0.045, 0.28, 'triangle', 0.075);
            A.tone(f * 2, t + i * 0.045, 0.18, 'sine', 0.02);
          });
          break;
        case 'combo':
          [659.25, 830.6, 987.77, 1318.5].forEach(function (f, i) {
            A.tone(f, t + i * 0.05, 0.34, 'triangle', 0.07);
          });
          break;
        case 'seal':
          this.tone(880, t, 0.5, 'sine', 0.06, 1760);
          this.noise(t, 0.18, 0.03, 3800);
          break;
        case 'bomb':
          this.tone(120, t, 0.36, 'sine', 0.20, 46);
          this.noise(t, 0.30, 0.10, 900);
          break;
        case 'ice':
          this.tone(1560, t, 0.12, 'sine', 0.05, 2100);
          this.tone(2090, t + 0.02, 0.10, 'sine', 0.03);
          break;
        case 'error':
          this.tone(180, t, 0.13, 'square', 0.05, 130);
          break;
        case 'win':
          [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(function (f, i) {
            A.tone(f, t + i * 0.09, 0.5, 'triangle', 0.08);
            A.tone(f / 2, t + i * 0.09, 0.4, 'sine', 0.03);
          });
          break;
        case 'fail':
          this.tone(392, t, 0.3, 'triangle', 0.08, 330);
          this.tone(261.6, t + 0.18, 0.5, 'sine', 0.08, 196);
          break;
        case 'tap':
          this.tone(760, t, 0.05, 'sine', 0.03);
          break;
      }
    }
  };

  global.RB = global.RB || {};
  global.RB.Audio = A;
})(window);
