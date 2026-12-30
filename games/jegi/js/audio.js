/* =====================================================================
   골목 제기왕 — Web Audio 합성음 (음원 파일 0)
   kick / perfect / whiff / miss / countdownTick / result / click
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
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.5 * (vol == null ? 1 : vol)), t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) { /* ignore */ }
  }

  function noise(dur, freq, vol, delay) {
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
      f.type = 'lowpass';
      f.frequency.value = freq || 800;
      var g = c.createGain();
      g.gain.setValueAtTime(0.5 * (vol == null ? 1 : vol), t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t0); src.stop(t0 + dur + 0.02);
    } catch (e) { /* ignore */ }
  }

  root.JegiAudio = {
    unlock: unlock,
    setEnabled: function (b) { enabled = !!b; if (!enabled && ctx && ctx.suspend) { try { ctx.suspend(); } catch (e) {} } },
    isEnabled: function () { return enabled; },
    hasContext: function () { return !!ctx; },
    kick: function () { tone(220, 0.09, 'triangle', 1, 0, 110); noise(0.03, 2000, 0.6); },
    perfect: function () { tone(880, 0.12, 'sine', 0.9, 0); tone(1320, 0.06, 'sine', 0.7, 0.1); },
    whiff: function () { tone(140, 0.06, 'square', 0.8); },
    miss: function () { noise(0.2, 400, 1); },
    tick: function () { tone(600, 0.04, 'sine', 0.8); },
    result: function () { tone(523.25, 0.16, 'sine', 0.8, 0); tone(659.25, 0.16, 'sine', 0.8, 0.12); tone(783.99, 0.22, 'sine', 0.9, 0.24); },
    click: function () { tone(760, 0.03, 'sine', 0.5); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
