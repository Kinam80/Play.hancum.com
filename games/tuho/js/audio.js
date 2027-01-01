/* =====================================================================
   한 발 투호 — Web Audio 합성음 (음원 파일 0)
   release / in_near · in_mid · in_far / ear / rim / earrim / body / ground
   combo1 · combo2 · combo3 / tick / go / result / ui
   첫 pointerdown에서 AudioContext.resume() · 소리 OFF면 컨텍스트를 만들지 않는다
   ===================================================================== */
(function (root) {
  'use strict';
  var ctx = null, master = null, enabled = true, noiseBuf = null;
  var MASTER_GAIN = 0.25;

  function AC() { return root.AudioContext || root.webkitAudioContext || null; }

  function ensure() {
    if (!enabled) return null;
    if (ctx) return ctx;
    var C = AC();
    if (!C) return null;
    try {
      ctx = new C();
      master = ctx.createGain();
      master.gain.value = MASTER_GAIN;
      master.connect(ctx.destination);
    } catch (e) { ctx = null; }
    return ctx;
  }

  function unlock() {
    var c = ensure();
    if (c && c.state === 'suspended' && c.resume) {
      try { var p = c.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* ignore */ }
    }
  }

  function tone(freq, dur, type, vol, delay, to) {
    var c = ensure();
    if (!c) return;
    try {
      var t0 = c.currentTime + (delay || 0);
      var o = c.createOscillator();
      var g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.6 * (vol == null ? 1 : vol)), t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) { /* ignore */ }
  }

  function noise(dur, freq, vol, delay, type, freqTo) {
    var c = ensure();
    if (!c) return;
    try {
      if (!noiseBuf) {
        var len = Math.floor(c.sampleRate * 0.5);
        noiseBuf = c.createBuffer(1, len, c.sampleRate);
        var data = noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      var t0 = c.currentTime + (delay || 0);
      var src = c.createBufferSource();
      src.buffer = noiseBuf;
      var f = c.createBiquadFilter();
      f.type = type || 'lowpass';
      f.frequency.setValueAtTime(freq || 800, t0);
      if (freqTo) f.frequency.exponentialRampToValueAtTime(Math.max(30, freqTo), t0 + dur);
      var g = c.createGain();
      g.gain.setValueAtTime(0.6 * (vol == null ? 1 : vol), t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t0); src.stop(t0 + dur + 0.02);
    } catch (e) { /* ignore */ }
  }

  root.TuhoAudio = {
    unlock: unlock,
    setEnabled: function (b) { enabled = !!b; if (!enabled && ctx && ctx.suspend) { try { ctx.suspend(); } catch (e) { /* ignore */ } } },
    isEnabled: function () { return enabled; },
    hasContext: function () { return !!ctx; },
    release: function () { noise(0.12, 800, 0.3, 0, 'bandpass', 300); },
    inNear: function () { tone(320, 0.14, 'sine', 0.9, 0, 180); noise(0.04, 900, 0.5); },
    inMid: function () { tone(270, 0.14, 'sine', 0.9, 0, 150); noise(0.04, 900, 0.5); },
    inFar: function () { tone(220, 0.14, 'sine', 0.9, 0, 120); noise(0.04, 900, 0.5); },
    ear: function () { tone(660, 0.18, 'sine', 0.95, 0, 990); tone(1320, 0.06, 'sine', 0.6, 0.14); },
    rim: function () { tone(520, 0.09, 'triangle', 0.9); noise(0.03, 2400, 0.5); },
    earRim: function () { tone(640, 0.07, 'triangle', 0.9); },
    body: function () { tone(110, 0.08, 'square', 0.85); },
    ground: function () { noise(0.12, 500, 0.9); },
    combo1: function () { tone(784, 0.06, 'sine', 0.9); },
    combo2: function () { tone(880, 0.06, 'sine', 0.9); },
    combo3: function () { tone(988, 0.06, 'sine', 0.9); },
    tick: function () { tone(600, 0.04, 'sine', 0.8); },
    go: function () { tone(880, 0.09, 'sine', 0.9); },
    result: function () { tone(523.25, 0.09, 'sine', 0.8, 0); tone(659.25, 0.09, 'sine', 0.8, 0.09); tone(783.99, 0.14, 'sine', 0.9, 0.18); },
    ui: function () { tone(440, 0.03, 'sine', 0.55); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
