/* =====================================================================
   ARROW PUZZLE — 소리 (audio.js)
   ---------------------------------------------------------------------
   WebAudio 로 그때그때 만들어 내는 부드러운 소리. 파일 없음.
   · 화살표가 빠져나갈 때: 낮은 숨소리 + 맑은 종소리 (한 음씩 올라간다)
   · 가로막혔을 때: 아주 여린 "톡"
   · 판을 다 풀었을 때: 세 음 아르페지오
   ===================================================================== */
(function (global) {
  'use strict';

  var ctx = null;
  var master = null;
  var muted = false;
  var noteIdx = 0;

  /* 펜타토닉 (부드럽게 이어지는 음들) */
  var SCALE = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50];

  function ensure() {
    if (ctx) return ctx;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.9;
      master.connect(ctx.destination);
    } catch (e) { ctx = null; }
    return ctx;
  }

  function now() { return ctx.currentTime; }

  function tone(freq, t0, dur, gain, type, glideTo) {
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur * 0.9);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.02, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  function noise(t0, dur, gain, freq) {
    var len = Math.floor(ctx.sampleRate * dur);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq || 1400;
    bp.Q.value = 0.9;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(t0);
  }

  var Sfx = {
    setMuted: function (m) {
      muted = !!m;
      if (master) master.gain.value = muted ? 0 : 0.9;
    },
    unlock: function () {
      var c = ensure();
      if (!c) return;
      if (c.state === 'suspended') c.resume();
    },
    /* 화살표가 빠져나갈 때 — "스르르" + 맑은 종소리 */
    slide: function (step) {
      if (!ensure() || muted) return;
      var t = now();
      noise(t, 0.26, 0.05, 900 + Math.random() * 500);
      var f = SCALE[(noteIdx++) % SCALE.length] * (step && step > 0 ? 1 : 1);
      tone(f, t + 0.02, 0.34, 0.055, 'sine');
      tone(f * 2, t + 0.03, 0.22, 0.018, 'sine');
      tone(f * 0.5, t, 0.26, 0.03, 'triangle');
    },
    /* 가로막혔을 때 — 아주 여린 톡 */
    bump: function () {
      if (!ensure() || muted) return;
      var t = now();
      tone(190, t, 0.14, 0.07, 'sine', 120);
      noise(t, 0.08, 0.03, 420);
    },
    tap: function () {
      if (!ensure() || muted) return;
      var t = now();
      tone(880, t, 0.06, 0.018, 'sine', 660);
    },
    hint: function () {
      if (!ensure() || muted) return;
      var t = now();
      tone(880, t, 0.16, 0.03, 'sine');
      tone(1320, t + 0.06, 0.2, 0.022, 'sine');
    },
    clear: function () {
      if (!ensure() || muted) return;
      var t = now();
      var notes = [523.25, 659.25, 783.99, 1046.50];
      for (var i = 0; i < notes.length; i++) {
        tone(notes[i], t + i * 0.085, 0.5, 0.05, 'sine');
        tone(notes[i] * 2, t + i * 0.085 + 0.01, 0.3, 0.014, 'sine');
      }
      noise(t + 0.05, 0.5, 0.02, 2600);
    },
    /* 저장/복구 같은 조용한 알림 */
    tick: function () {
      if (!ensure() || muted) return;
      tone(660, now(), 0.08, 0.02, 'sine');
    }
  };

  global.APSfx = Sfx;
})(window);
