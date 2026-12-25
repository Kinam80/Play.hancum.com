/* =====================================================================
   404번 막차 — 효과음 (Web Audio API 합성 전용 · 외부 음원 0건)
   - 저음 디젤 엔진 공회전, 빗소리, 에어 브레이크 '치익—', 발소리(거리감),
     교통카드 '삑!', 단말기 에러 '삐—이—', 하차벨, 심장박동, 점프스케어.
   - 음소거 토글은 localStorage 'bus404.mute.v1' 에 기억.
   ===================================================================== */
window.BUS_SFX = (function () {
  var ctx = null, master = null, noiseBuf = null;
  var engineGain = null, engineFilter = null, engineStarted = false;
  var rainGain = null, ambientOn = false;
  var muted = false;
  try { muted = localStorage.getItem('bus404.mute.v1') === '1'; } catch (e) {}

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      return ctx;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { return null; }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
    var len = Math.floor(ctx.sampleRate * 2.0);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  function t0() { return ctx ? ctx.currentTime : 0; }

  function beep(type, f0, f1, t, dur, gain, dest, pan) {
    if (!ctx || muted) return;
    try {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(Math.max(20, f0), t);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      if (pan !== undefined && ctx.createStereoPanner) {
        var p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
        o.connect(g); g.connect(p); p.connect(dest || master);
      } else { o.connect(g); g.connect(dest || master); }
      o.start(t); o.stop(t + dur + 0.05);
    } catch (e) {}
  }

  function noise(t, dur, gain, ftype, f0, f1, q, pan, dest) {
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
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      if (pan !== undefined && ctx.createStereoPanner) {
        var p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
        src.connect(flt); flt.connect(g); g.connect(p); p.connect(dest || master);
      } else { src.connect(flt); flt.connect(g); g.connect(dest || master); }
      src.start(t); src.stop(t + dur + 0.06);
    } catch (e) {}
  }

  function startAmbient() {
    if (!ensure()) return;
    ambientOn = true;
    if (!engineStarted) {
      engineStarted = true;
      try {
        var t = t0();
        engineFilter = ctx.createBiquadFilter();
        engineFilter.type = 'lowpass'; engineFilter.frequency.value = 150; engineFilter.Q.value = 0.7;
        engineGain = ctx.createGain(); engineGain.gain.value = 0.0001;
        var o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 41;
        var o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = 82;
        var g2 = ctx.createGain(); g2.gain.value = 0.45;
        var o3 = ctx.createOscillator(); o3.type = 'sine'; o3.frequency.value = 23;
        var g3 = ctx.createGain(); g3.gain.value = 0.9;
        o1.connect(engineFilter); o2.connect(g2); g2.connect(engineFilter); o3.connect(g3); g3.connect(engineFilter);
        engineFilter.connect(engineGain); engineGain.connect(master);
        o1.start(t); o2.start(t); o3.start(t);
        /* 엔진 떨림 LFO */
        var lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 5.2;
        var lg = ctx.createGain(); lg.gain.value = 0.012;
        lfo.connect(lg); lg.connect(engineGain.gain); lfo.start(t);
        engineGain.gain.setTargetAtTime(0.05, t, 0.4);

        /* 빗소리 */
        var rsrc = ctx.createBufferSource(); rsrc.buffer = noiseBuf; rsrc.loop = true;
        var rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 1400;
        rainGain = ctx.createGain(); rainGain.gain.value = 0.0001;
        rsrc.connect(rf); rf.connect(rainGain); rainGain.connect(master);
        rsrc.start(t);
        rainGain.gain.setTargetAtTime(0.035, t, 0.6);
      } catch (e) {}
    }
  }
  function stopAmbient() {
    ambientOn = false;
    if (!ctx) return;
    try {
      if (engineGain) engineGain.gain.setTargetAtTime(0.0001, t0(), 0.25);
      if (rainGain) rainGain.gain.setTargetAtTime(0.0001, t0(), 0.25);
    } catch (e) {}
  }
  function setEngine(level, rev) {
    if (!ctx || !engineGain) return;
    try {
      var t = t0();
      engineGain.gain.setTargetAtTime(level, t, 0.3);
      if (engineFilter) engineFilter.frequency.setTargetAtTime(150 + (rev || 0) * 260, t, 0.25);
    } catch (e) {}
  }

  var api = {
    ensure: ensure,
    isMuted: function () { return muted; },
    toggleMute: function () {
      muted = !muted;
      try { localStorage.setItem('bus404.mute.v1', muted ? '1' : '0'); } catch (e) {}
      if (master) { try { master.gain.value = muted ? 0 : 0.55; } catch (e) {} }
      return muted;
    },
    startAmbient: startAmbient,
    stopAmbient: stopAmbient,
    setEngine: setEngine,

    click: function () { if (!ensure()) return; beep('square', 620, 480, t0(), 0.045, 0.06); },

    /* 에어 브레이크 '치익—' */
    airBrake: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.62, 0.22, 'bandpass', 3600, 1100, 1.4, 0.1);
      noise(t + 0.48, 0.12, 0.10, 'bandpass', 900, 500, 1.0);
      beep('sine', 120, 60, t + 0.55, 0.12, 0.10);
    },

    doorOpen: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.34, 0.13, 'highpass', 2200, 900, 0.8);
      beep('sine', 110, 62, t + 0.02, 0.16, 0.16);
      beep('square', 74, 60, t + 0.06, 0.09, 0.05);
    },
    doorClose: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.26, 0.15, 'bandpass', 1600, 600, 1.1);
      beep('sine', 96, 46, t + 0.05, 0.20, 0.26);
      noise(t + 0.18, 0.10, 0.14, 'lowpass', 420, 160, 0.8);
    },

    /* 문 닫기 '쾅!' — 괴물 앞에서 문을 닫아 막았을 때의 묵직한 타격감 */
    doorSlam: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.30, 0.44, 'lowpass', 460, 90, 0.7);
      beep('sine', 78, 34, t, 0.34, 0.42);
      noise(t, 0.09, 0.24, 'bandpass', 2500, 900, 1.4);
      noise(t + 0.05, 0.20, 0.20, 'bandpass', 900, 280, 1.0);
      beep('square', 160, 60, t + 0.01, 0.08, 0.10);
    },

    /* 도중 돌변 1 — 얼굴이 착— 갈라짐 */
    crack: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.05, 0.30, 'highpass', 4200, 1800, 2.0);
      noise(t + 0.05, 0.24, 0.17, 'bandpass', 2600, 700, 2.8);
      beep('sawtooth', 1900, 190, t + 0.03, 0.30, 0.10);
      beep('sine', 58, 40, t, 0.42, 0.28);
    },

    /* 도중 돌변 2 — 목이 뚝— 꺾임 */
    snap: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.045, 0.32, 'bandpass', 1500, 500, 2.4);
      beep('square', 250, 70, t, 0.07, 0.13);
      noise(t + 0.06, 0.17, 0.14, 'bandpass', 700, 260, 1.6);
      beep('sine', 70, 42, t + 0.05, 0.30, 0.24);
    },

    /* 도중 돌변 3 — 팔이 늘어나며 급접근 */
    rush: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.5, 0.22, 'bandpass', 600, 2600, 1.2);
      beep('sawtooth', 90, 260, t, 0.5, 0.11);
      beep('sawtooth', 260, 80, t + 0.5, 0.35, 0.10);
      noise(t + 0.1, 0.32, 0.11, 'lowpass', 380, 140, 0.8);
    },

    /* 도중 돌변 4 — 몸이 거꾸로 뒤집힘 */
    creak: function () {
      if (!ensure()) return; var t = t0();
      beep('sawtooth', 110, 62, t, 0.46, 0.11);
      beep('triangle', 330, 180, t + 0.06, 0.42, 0.07);
      noise(t, 0.36, 0.10, 'bandpass', 520, 200, 3.2);
      noise(t + 0.3, 0.12, 0.12, 'highpass', 1800, 900, 1.2);
    },

    /* 정상 승객 교통카드 '삑!' */
    beepOk: function () {
      if (!ensure()) return; var t = t0();
      beep('sine', 1240, 1240, t, 0.065, 0.22);
      beep('sine', 1680, 1680, t + 0.08, 0.11, 0.20);
      beep('triangle', 840, 840, t, 0.05, 0.06);
    },

    /* 단말기 이상 '삐—이—' 글리치 */
    beepErr: function () {
      if (!ensure()) return; var t = t0();
      beep('sawtooth', 980, 260, t, 0.55, 0.16);
      beep('square', 1320, 1300, t + 0.02, 0.08, 0.07);
      beep('square', 1220, 1200, t + 0.22, 0.07, 0.06);
      beep('sawtooth', 180, 90, t + 0.08, 0.5, 0.13);
      noise(t, 0.5, 0.09, 'bandpass', 2400, 800, 3.0);
    },

    /* 발소리 — dist 0(멀리)~1(코앞) */
    step: function (dist, kind, pan) {
      if (!ensure() || muted) return; var t = t0();
      var g = 0.035 + 0.20 * Math.max(0, Math.min(1, dist));
      if (kind === 'chaser') {
        noise(t, 0.16, g * 1.5, 'lowpass', 260 + 240 * dist, 80, 0.8, pan || 0.3);
        beep('sine', 62, 38, t, 0.18, g * 1.2, master, pan || 0.3);
        noise(t + 0.09, 0.12, g * 0.9, 'bandpass', 500, 200, 1.0, pan || 0.3);
        return;
      }
      if (kind === 'slipper' || kind === 'drag') {
        noise(t, 0.16, g * 0.9, 'bandpass', 420 + 220 * dist, 240, 1.2, pan || 0);
        noise(t + 0.05, 0.13, g * 0.5, 'lowpass', 360, 180, 0.8, pan || 0);
      } else {
        noise(t, 0.075, g, 'bandpass', 1050 + 500 * dist, 520, 2.0, pan || 0);
        beep('sine', 96, 58, t, 0.07, g * 0.8, master, pan || 0);
      }
    },

    knock: function () {
      if (!ensure()) return; var t = t0();
      for (var i = 0; i < 3; i++) {
        noise(t + i * 0.17, 0.06, 0.16, 'bandpass', 420, 240, 2.2);
        beep('sine', 120, 70, t + i * 0.17, 0.08, 0.12);
      }
    },

    /* 하차벨 '딩동' */
    bell: function () {
      if (!ensure()) return; var t = t0();
      beep('sine', 988, 988, t, 0.32, 0.2);
      beep('sine', 1976, 1976, t, 0.26, 0.05);
      beep('sine', 784, 784, t + 0.26, 0.5, 0.2);
      beep('sine', 1568, 1568, t + 0.26, 0.36, 0.04);
    },

    buzz: function () {
      if (!ensure()) return; var t = t0();
      beep('square', 140, 140, t, 0.12, 0.07);
    },

    warnTick: function () {
      if (!ensure()) return; var t = t0();
      beep('square', 880, 880, t, 0.05, 0.09);
    },

    heart: function () {
      if (!ensure() || muted) return; var t = t0();
      beep('sine', 60, 44, t, 0.13, 0.22);
      beep('sine', 54, 40, t + 0.17, 0.16, 0.16);
    },

    depart: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.4, 0.14, 'highpass', 1800, 700, 0.8);
      beep('sawtooth', 44, 118, t + 0.05, 0.55, 0.10);
      beep('sawtooth', 118, 62, t + 0.62, 0.7, 0.08);
      noise(t, 0.6, 0.08, 'lowpass', 320, 180, 0.8);
    },

    glitch: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.14, 0.10, 'bandpass', 3200, 1200, 4.0);
      beep('sawtooth', 1600, 200, t, 0.14, 0.07);
    },

    jumpscare: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.9, 0.42, 'highpass', 300, 2400, 0.6);
      noise(t, 0.7, 0.30, 'bandpass', 1800, 500, 0.9);
      beep('sawtooth', 1500, 70, t, 0.85, 0.28);
      beep('square', 180, 54, t, 0.95, 0.20);
      beep('sine', 46, 30, t, 1.0, 0.36);
      beep('sawtooth', 2200, 400, t + 0.22, 0.2, 0.12);
    },

    success: function () {
      if (!ensure()) return; var t = t0();
      beep('triangle', 523, 523, t, 0.16, 0.13);
      beep('triangle', 659, 659, t + 0.14, 0.16, 0.13);
      beep('triangle', 784, 784, t + 0.28, 0.42, 0.14);
    },
    fail: function () {
      if (!ensure()) return; var t = t0();
      beep('sawtooth', 392, 370, t, 0.24, 0.12);
      beep('sawtooth', 277, 247, t + 0.24, 0.26, 0.12);
      beep('sawtooth', 196, 150, t + 0.5, 0.5, 0.13);
    },
    start: function () {
      if (!ensure()) return; var t = t0();
      beep('triangle', 392, 392, t, 0.2, 0.1);
      beep('triangle', 523, 523, t + 0.16, 0.2, 0.1);
      beep('triangle', 659, 659, t + 0.32, 0.34, 0.12);
    }
  };
  return api;
})();
