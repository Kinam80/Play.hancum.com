/* =====================================================================
   한밤의 복도 승강기 — 효과음 (Web Audio API 합성 전용)
   - 외부 mp3/wav 파일 0건. 딩동·문 여닫기·버튼·심장박동·점프스케어를
     모두 오실레이터/노이즈로 즉석 합성한다.
   - 음소거 토글은 localStorage 'elev.mute.v1' 에 기억.
   ===================================================================== */
window.ELEV_SFX = (function () {
  var ctx = null, master = null, noiseBuf = null, humGain = null, humOn = false;
  var muted = false;
  try { muted = localStorage.getItem('elev.mute.v1') === '1'; } catch (e) {}

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      return ctx;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { return null; }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ctx.destination);

    var len = Math.floor(ctx.sampleRate * 1.2);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    /* 형광등 지직거림 (BGM 대용 저음 험) */
    humGain = ctx.createGain();
    humGain.gain.value = 0;
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 220;
    try {
      var o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 60;
      var o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 120;
      var g2 = ctx.createGain(); g2.gain.value = 0.5;
      o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(humGain); humGain.connect(master);
      o1.start(); o2.start();
      if (humOn) humGain.gain.setTargetAtTime(0.035, ctx.currentTime, 0.1);
    } catch (e) {}
    return ctx;
  }

  function t0() { return ctx ? ctx.currentTime : 0; }

  function beep(type, f0, f1, t, dur, gain, dest) {
    if (!ctx || muted) return;
    try {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(Math.max(20, f0), t);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest || master);
      o.start(t); o.stop(t + dur + 0.04);
    } catch (e) {}
  }

  function noise(t, dur, gain, ftype, f0, f1, q) {
    if (!ctx || muted) return;
    try {
      var src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      var flt = ctx.createBiquadFilter();
      flt.type = ftype || 'bandpass';
      flt.frequency.setValueAtTime(Math.max(30, f0 || 800), t);
      if (f1) flt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
      flt.Q.value = q || 1;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(flt); flt.connect(g); g.connect(master);
      src.start(t); src.stop(t + dur + 0.06);
    } catch (e) {}
  }

  return {
    unlock: function () { ensure(); if (ctx) { try { ctx.resume(); } catch (e) {} } },
    isMuted: function () { return muted; },
    setMuted: function (m) {
      muted = !!m;
      try { localStorage.setItem('elev.mute.v1', muted ? '1' : '0'); } catch (e) {}
      if (ensure() && master) {
        try { master.gain.setTargetAtTime(muted ? 0 : 0.6, ctx.currentTime, 0.03); } catch (e) {}
      }
      return muted;
    },
    toggleMute: function () { return this.setMuted(!muted); },

    click: function () {
      if (!ensure()) return; var t = t0();
      beep('square', 1300, 900, t, 0.045, 0.07);
      beep('sine', 520, 520, t, 0.05, 0.05);
    },
    ding: function () {
      if (!ensure()) return; var t = t0();
      beep('sine', 880, 880, t, 0.24, 0.26);
      beep('triangle', 1760, 1760, t, 0.2, 0.04);
      beep('sine', 660, 660, t + 0.22, 0.42, 0.28);
      beep('triangle', 1320, 1320, t + 0.22, 0.3, 0.035);
    },
    doorOpen: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.44, 0.15, 'bandpass', 260, 1150, 0.9);
      beep('sawtooth', 82, 132, t, 0.4, 0.045);
    },
    doorClose: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.15, 0.17, 'lowpass', 620, 200, 0.8);
      beep('sine', 125, 45, t, 0.17, 0.28);
    },
    slam: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.24, 0.3, 'lowpass', 760, 110, 0.8);
      beep('sine', 98, 36, t, 0.24, 0.42);
      beep('square', 240, 120, t, 0.09, 0.06);
    },
    steps: function () {
      if (!ensure()) return; var t = t0();
      beep('sine', 74, 50, t, 0.11, 0.16);
      noise(t, 0.08, 0.05, 'lowpass', 260, 120, 0.7);
      beep('sine', 70, 48, t + 0.3, 0.11, 0.13);
      noise(t + 0.3, 0.08, 0.04, 'lowpass', 240, 110, 0.7);
    },
    warn: function () {
      if (!ensure()) return; var t = t0();
      beep('square', 220, 200, t, 0.13, 0.1);
      beep('square', 180, 150, t + 0.16, 0.16, 0.1);
    },
    board: function () {
      if (!ensure()) return; var t = t0();
      beep('sine', 523, 523, t, 0.12, 0.15);
      beep('sine', 784, 784, t + 0.1, 0.2, 0.16);
    },
    block: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.09, 0.2, 'bandpass', 1500, 900, 2);
      beep('triangle', 190, 140, t, 0.16, 0.2);
    },
    heartbeat: function (strength) {
      if (!ensure()) return; var t = t0(); var s = Math.max(0.3, Math.min(1.2, strength || 1));
      beep('sine', 64, 38, t, 0.12, 0.3 * s);
      beep('sine', 58, 36, t + 0.15, 0.1, 0.2 * s);
    },
    jumpscare: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.55, 0.46, 'highpass', 900, 300, 0.7);
      beep('sawtooth', 640, 52, t, 0.88, 0.22);
      beep('square', 470, 430, t, 0.5, 0.1);
      beep('sine', 44, 40, t, 0.9, 0.5);
      beep('sawtooth', 311, 300, t + 0.24, 0.5, 0.12);
    },
    cleared: function () {
      if (!ensure()) return; var t = t0();
      var notes = [523, 659, 784, 1046];
      for (var i = 0; i < notes.length; i++) beep('sine', notes[i], notes[i], t + i * 0.11, 0.26, 0.16);
    },
    hum: function (on) {
      humOn = !!on;
      if (!ensure() || !humGain) return;
      try { humGain.gain.setTargetAtTime(humOn && !muted ? 0.035 : 0, ctx.currentTime, 0.25); } catch (e) {}
    }
  };
})();
