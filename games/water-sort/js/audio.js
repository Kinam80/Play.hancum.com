/* =====================================================================
   COLOR WATER SORT — 소리 (WebAudio 로 그때그때 합성, 음원 파일 없음)
   ---------------------------------------------------------------------
   · 부드러운 물 붓는 소리(노이즈 + 방울), 유리병 톡, 완성 종소리
   · 음소거 설정은 store 가 기억한다
   · 화면이 가려지면(visibilitychange) 소리를 멈춘다
   ===================================================================== */
(function (global) {
  'use strict';

  var A = {
    ctx: null,
    master: null,
    comp: null,
    muted: false,
    noise: null,
    unlocked: false
  };

  function ctx() {
    if (A.ctx) return A.ctx;
    var C = global.AudioContext || global.webkitAudioContext;
    if (!C) return null;
    try {
      A.ctx = new C();
      A.comp = A.ctx.createDynamicsCompressor();
      A.comp.threshold.value = -18;
      A.comp.knee.value = 22;
      A.comp.ratio.value = 3;
      A.comp.attack.value = 0.006;
      A.comp.release.value = 0.24;
      A.master = A.ctx.createGain();
      A.master.gain.value = A.muted ? 0 : 0.5;
      A.master.connect(A.comp);
      A.comp.connect(A.ctx.destination);
      // 1초짜리 부드러운 노이즈 버퍼
      var len = A.ctx.sampleRate;
      var buf = A.ctx.createBuffer(1, len, A.ctx.sampleRate);
      var d = buf.getChannelData(0);
      var last = 0;
      for (var i = 0; i < len; i++) {
        var w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.2;
      }
      A.noise = buf;
    } catch (e) {
      A.ctx = null;
    }
    return A.ctx;
  }

  function ready() {
    var c = ctx();
    false && c;
    if (!c) return false;
    if (c.state === 'suspended' && !A.muted) c.resume();
    return true;
  }

  function gain(v, t0) {
    var g = A.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t0 + 0.012);
    return g;
  }

  function blip(freq, t0, dur, vol, type, glideTo) {
    var c = A.ctx;
    var o = c.createOscillator();
    var g = gain(vol, t0);
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(A.master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
    return o;
  }

  var S = {
    /* ---- 병을 골랐을 때: 맑은 유리 톡 ---- */
    tap: function () {
      if (!ready()) return;
      var t = A.ctx.currentTime;
      blip(1180 + Math.random() * 120, t, 0.09, 0.035, 'triangle');
      blip(2360, t, 0.055, 0.016, 'sine');
    },

    /* ---- 병에 붓기: 물줄기 노이즈 + 보글보글 ---- */
    pour: function (units) {
      if (!ready()) return;
      var c = A.ctx, t0 = c.currentTime;
      var dur = 0.34 + 0.12 * units;

      // 물줄기
      var src = c.createBufferSource();
      src.buffer = A.noise;
      src.loop = true;
      var bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1500, t0);
      bp.frequency.exponentialRampToValueAtTime(620, t0 + dur);
      bp.Q.value = 1.1;
      var ng = c.createGain();
      ng.gain.setValueAtTime(0.0001, t0);
      ng.gain.exponentialRampToValueAtTime(0.05, t0 + 0.04);
      ng.gain.exponentialRampToValueAtTime(0.022, t0 + dur * 0.7);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(bp); bp.connect(ng); ng.connect(A.master);
      src.start(t0); src.stop(t0 + dur + 0.05);

      // 방울 소리
      var n = 2 + units * 2;
      for (var i = 0; i < n; i++) {
        var at = t0 + 0.04 + (dur - 0.1) * (i / n) + Math.random() * 0.045;
        blip(300 + Math.random() * 260, at, 0.07 + Math.random() * 0.05,
             0.02 + Math.random() * 0.015, 'sine', 150 + Math.random() * 80);
      }
      // 마지막 물방울
      blip(210, t0 + dur * 0.86, 0.16, 0.045, 'sine', 96);
    },

    /* ---- 병이 다 찼을 때: 코르크 톡 + 작은 종소리 ---- */
    cork: function () {
      if (!ready()) return;
      var t = A.ctx.currentTime;
      blip(150, t, 0.16, 0.055, 'sine', 84);
      var src = A.ctx.createBufferSource();
      src.buffer = A.noise;
      var lp = A.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      var g = gain(0.035, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      src.connect(lp); lp.connect(g); g.connect(A.master);
      src.start(t); src.stop(t + 0.1);
    },

    /* ---- 한 병 완성: 맑은 종 ---- */
    complete: function () {
      if (!ready()) return;
      var t = A.ctx.currentTime;
      var base = 784; // G5
      [1, 2.01, 2.99, 4.21].forEach(function (m, i) {
        blip(base * m, t + i * 0.005, 0.85 - i * 0.1, 0.05 / (i + 1), 'sine');
      });
      blip(1568, t + 0.03, 0.4, 0.014, 'triangle');
    },

    /* ---- 스테이지 클리어: 네 음 아르페지오 ---- */
    clear: function () {
      if (!ready()) return;
      var t = A.ctx.currentTime;
      var notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach(function (f, i) {
        var at = t + i * 0.11;
        blip(f, at, 0.9, 0.042, 'sine');
        blip(f * 2.005, at, 0.5, 0.012, 'sine');
      });
    },

    /* ---- 빈 병 추가 ---- */
    add: function () {
      if (!ready()) return;
      var t = A.ctx.currentTime;
      blip(520, t, 0.12, 0.03, 'sine', 700);
      blip(1040, t + 0.02, 0.16, 0.018, 'triangle');
    },

    /* ---- 되돌리기 / 다시하기 ---- */
    soft: function () {
      if (!ready()) return;
      var t = A.ctx.currentTime;
      blip(420, t, 0.14, 0.025, 'sine', 300);
    },

    /* ---- 옮길 수 없을 때: 낮은 톡 ---- */
    deny: function () {
      if (!ready()) return;
      var t = A.ctx.currentTime;
      blip(180, t, 0.1, 0.028, 'sine', 140);
    },

    setMuted: function (m) {
      A.muted = !!m;
      if (A.ctx && A.master) {
        A.master.gain.cancelScheduledValues(A.ctx.currentTime);
        A.master.gain.setTargetAtTime(A.muted ? 0 : 0.5, A.ctx.currentTime, 0.02);
      }
    },

    unlock: function () {
      if (A.unlocked) return;
      A.unlocked = true;
      if (ready() && A.ctx.state === 'suspended') A.ctx.resume();
    },

    suspend: function () {
      if (A.ctx && A.ctx.state === 'running') A.ctx.suspend();
    },

    resume: function () {
      if (A.ctx && !A.muted && A.ctx.state === 'suspended') A.ctx.resume();
    }
  };

  global.WSAudio = S;
})(window);
