/* =====================================================================
   문방구 뽑기방 — Web Audio 합성음 14종 (음원 파일 0)
   coin · motor · clack · grab · whiff · beatPerfect · beatGood · beatMiss
   slip · drop · success · strong · result · ui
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

  function tone(freq, dur, type, vol, delay, to, filter) {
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
      if (filter) {
        var f = c.createBiquadFilter();
        f.type = filter.type || 'lowpass';
        f.frequency.setValueAtTime(filter.freq || 800, t0);
        o.connect(f); f.connect(g);
      } else {
        o.connect(g);
      }
      g.connect(master);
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
      src.loop = true;
      var f = c.createBiquadFilter();
      f.type = type || 'bandpass';
      f.frequency.setValueAtTime(freq || 1200, t0);
      if (freqTo) f.frequency.exponentialRampToValueAtTime(Math.max(30, freqTo), t0 + dur);
      var g = c.createGain();
      g.gain.setValueAtTime(0.6 * (vol == null ? 1 : vol), t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t0); src.stop(t0 + dur + 0.02);
    } catch (e) { /* ignore */ }
  }

  root.PpopgiAudio = {
    unlock: unlock,
    setEnabled: function (b) { enabled = !!b; if (!enabled && ctx && ctx.suspend) { try { ctx.suspend(); } catch (e) { /* ignore */ } } },
    isEnabled: function () { return enabled; },
    hasContext: function () { return !!ctx; },
    coin: function () { tone(1320, 0.04, 'triangle', 0.85, 0); tone(1320, 0.04, 'triangle', 0.85, 0.06); },
    motor: function () { tone(110, 0.05, 'sawtooth', 0.6, 0, null, { type: 'lowpass', freq: 420 }); },
    clack: function () { noise(0.06, 1200, 0.8, 0, 'bandpass'); },
    grab: function () { tone(220, 0.07, 'square', 0.8); noise(0.05, 900, 0.45, 0, 'lowpass'); },
    whiff: function () { tone(110, 0.12, 'square', 0.75); },
    beatPerfect: function () { tone(880, 0.06, 'sine', 0.95); },
    beatGood: function () { tone(660, 0.05, 'sine', 0.9); },
    beatMiss: function () { tone(330, 0.03, 'sine', 0.35); },
    slip: function () { tone(500, 0.30, 'sawtooth', 0.8, 0, 150); },
    drop: function () { tone(140, 0.10, 'sine', 0.9); },
    success: function () { tone(523.25, 0.09, 'sine', 0.85, 0); tone(659.25, 0.09, 'sine', 0.85, 0.09); tone(783.99, 0.09, 'sine', 0.9, 0.18); },
    strong: function () { tone(440, 0.15, 'sine', 0.95, 0, 880); },
    result: function () { tone(392, 0.09, 'sine', 0.8, 0); tone(523.25, 0.09, 'sine', 0.8, 0.09); tone(659.25, 0.09, 'sine', 0.8, 0.18); tone(783.99, 0.12, 'sine', 0.9, 0.27); },
    ui: function () { tone(440, 0.03, 'sine', 0.55); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
