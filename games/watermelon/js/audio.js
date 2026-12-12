/* =====================================================================
   수박 합치기 — 소리
   ---------------------------------------------------------------------
   음원 파일 없이 WebAudio 로 그때그때 만든다. 딱딱한 전자음 대신
   부드러운 "톡"·"말랑"·"짤랑" 소리. 음소거는 store 가 기억한다.
   ===================================================================== */
(function (global) {
  'use strict';

  var WM = global.WM = global.WM || {};

  var A = {
    ctx: null,
    master: null,
    comp: null,
    muted: false,
    unlocked: false
  };

  function build() {
    if (A.ctx) return A.ctx;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    try {
      A.ctx = new AC();
      A.comp = A.ctx.createDynamicsCompressor();
      A.comp.threshold.value = -20;
      A.comp.knee.value = 26;
      A.comp.ratio.value = 3.2;
      A.comp.attack.value = 0.006;
      A.comp.release.value = 0.26;
      A.master = A.ctx.createGain();
      A.master.gain.value = A.muted ? 0 : 0.55;
      A.master.connect(A.comp);
      A.comp.connect(A.ctx.destination);
    } catch (e) {
      A.ctx = null;
    }
    return A.ctx;
  }

  function ok() {
    var c = build();
    if (!c) return false;
    if (c.state === 'suspended') {
      try { c.resume(); } catch (e) { /* ignore */ }
    }
    return true;
  }

  function env(gain, t0, peak, attack, decay) {
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  }

  function tone(freq, type, t0, peak, attack, decay, opts) {
    var c = A.ctx;
    var o = c.createOscillator();
    var g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (opts && opts.to) {
      o.frequency.exponentialRampToValueAtTime(Math.max(30, opts.to), t0 + (opts.glide || decay));
    }
    env(g, t0, peak, attack, decay);
    var dest = g;
    o.connect(g);
    if (opts && opts.filter) {
      var f = c.createBiquadFilter();
      f.type = opts.filter;
      f.frequency.value = opts.hz || 900;
      f.Q.value = opts.q || 0.8;
      g.connect(f);
      dest = f;
    }
    dest.connect(A.master);
    o.start(t0);
    o.stop(t0 + attack + decay + 0.06);
  }

  function noiseBurst(t0, peak, dur, hz, q) {
    var c = A.ctx;
    var len = Math.max(1, Math.floor(c.sampleRate * dur));
    var buf = c.createBuffer(1, len, c.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    }
    var src = c.createBufferSource();
    src.buffer = buf;
    var f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = hz || 1400;
    f.Q.value = q || 0.9;
    var g = c.createGain();
    g.gain.value = peak;
    src.connect(f); f.connect(g); g.connect(A.master);
    src.start(t0);
  }

  var S = {
    unlock: function () {
      if (!ok()) return;
      A.unlocked = true;
    },

    setMuted: function (m) {
      A.muted = !!m;
      if (A.master && A.ctx) {
        A.master.gain.setTargetAtTime(A.muted ? 0 : 0.55, A.ctx.currentTime, 0.05);
      }
    },

    get muted() { return A.muted; },

    suspend: function () {
      if (A.ctx && A.ctx.state === 'running') {
        try { A.ctx.suspend(); } catch (e) { /* ignore */ }
      }
    },

    resume: function () {
      if (A.ctx && A.ctx.state === 'suspended' && !A.muted) {
        try { A.ctx.resume(); } catch (e) { /* ignore */ }
      }
    },

    /* 과일이 바닥에 닿을 때: 아주 여린 말랑 */
    land: function (size) {
      if (!A.unlocked || !ok() || A.muted) return;
      var t = A.ctx.currentTime;
      var base = 150 - Math.min(60, size * 1.2);
      tone(base, 'sine', t, 0.09, 0.008, 0.13, { to: base * 0.62, glide: 0.12 });
      noiseBurst(t, 0.022, 0.08, 700, 0.7);
    },

    /* 과일을 놓을 때: 공기 빠지는 소리 */
    drop: function () {
      if (!A.unlocked || !ok() || A.muted) return;
      var t = A.ctx.currentTime;
      noiseBurst(t, 0.03, 0.16, 1900, 0.6);
    },

    /* 합쳐질 때: 통통 튀는 음 + 과즙 */
    pop: function (tier, combo) {
      if (!A.unlocked || !ok() || A.muted) return;
      var t = A.ctx.currentTime;
      var scale = [0, 392, 415, 440, 466, 494, 523, 587, 622, 659, 698, 784];
      var f = scale[Math.max(1, Math.min(11, tier))];
      var lift = Math.min(6, (combo || 1) - 1) * 14;

      tone(f + lift, 'sine', t, 0.16, 0.006, 0.22, { to: f * 2.02 + lift, glide: 0.09 });
      tone(f * 0.5 + lift * 0.5, 'sine', t, 0.07, 0.008, 0.2);
      noiseBurst(t, 0.05, 0.17, 2400 + tier * 130, 0.75);

      if (tier >= 8) {
        // 큰 과일: 짤랑 화음
        var chord = [1, 1.26, 1.5];
        for (var i = 0; i < chord.length; i++) {
          tone(f * 2 * chord[i], 'sine', t + 0.045 + i * 0.035, 0.075, 0.012, 0.5);
        }
      }
      if (tier === 11) {
        [0, 0.14, 0.28, 0.44].forEach(function (d, i) {
          tone([523, 659, 784, 1046][i], 'triangle', t + d, 0.085, 0.015, 0.7);
        });
      }
    },

    /* 버튼 */
    tap: function () {
      if (!A.unlocked || !ok() || A.muted) return;
      var t = A.ctx.currentTime;
      tone(660, 'sine', t, 0.06, 0.004, 0.09, { to: 900, glide: 0.05 });
    },

    /* 게임 오버: 부드럽게 내려앉는 세 음 */
    over: function () {
      if (!A.unlocked || !ok() || A.muted) return;
      var t = A.ctx.currentTime;
      var notes = [523.25, 440, 349.23, 261.63];
      notes.forEach(function (f, i) {
        tone(f, 'sine', t + i * 0.17, 0.11, 0.02, 0.65);
        tone(f * 0.5, 'triangle', t + i * 0.17, 0.05, 0.02, 0.7);
      });
    },

    /* 새 최고 기록 */
    best: function () {
      if (!A.unlocked || !ok() || A.muted) return;
      var t = A.ctx.currentTime;
      [659.25, 830.6, 987.77, 1318.5].forEach(function (f, i) {
        tone(f, 'sine', t + i * 0.1, 0.09, 0.012, 0.5);
      });
    }
  };

  WM.sound = S;
})(window);
