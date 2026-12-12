/* =====================================================================
   MERGE KINGDOM — 소리
   ---------------------------------------------------------------
   전부 WebAudio 로 합성한다. 외부 음원 파일이 없어 로딩도 404도 없다.

   · 효과음은 '중세 악기' 질감 — 하프/류트 뜯는 소리, 나무를 두드리는
     소리, 종소리, 양피지 넘기는 소리. 삐- 하는 전자음은 쓰지 않는다.
   · 배경음은 하프 아르페지오 + 낮은 현 + 부드러운 패드의 8마디 루프.
   · 화면이 가려지면(전화 수신·앱 전환) 배경음을 멈추고 돌아오면 잇는다.
   ===================================================================== */
(function (global) {
  'use strict';

  var A = {
    ctx: null,
    master: null,
    comp: null,
    sfxBus: null,
    musicBus: null,
    reverb: null,
    wet: null,
    muted: false,
    hidden: false,
    musicOn: true,
    started: false,
    _timer: 0,
    _nextNote: 0,
    _bar: 0,
    _suspendTimer: 0
  };

  var SFX_VOL = 0.85;
  var MUSIC_VOL = 0.30;

  function now() { return A.ctx ? A.ctx.currentTime : 0; }

  /* ---------------------------------------------------------- 초기화 */
  A.init = function () {
    if (A.ctx) {
      if (A.ctx.state === 'suspended' && !A.hidden) {
        A.ctx.resume().catch(function () {});
      }
      return;
    }
    var C = global.AudioContext || global.webkitAudioContext;
    if (!C) return;
    try { A.ctx = new C(); } catch (e) { A.ctx = null; return; }
    var ctx = A.ctx;

    A.comp = ctx.createDynamicsCompressor();
    if (A.comp.threshold) {
      A.comp.threshold.value = -16;
      A.comp.knee.value = 24;
      A.comp.ratio.value = 2.4;
      A.comp.attack.value = 0.008;
      A.comp.release.value = 0.25;
    }
    A.comp.connect(ctx.destination);

    A.master = ctx.createGain();
    A.master.gain.value = 0.9;
    A.master.connect(A.comp);

    A.sfxBus = ctx.createGain();
    A.sfxBus.gain.value = SFX_VOL;
    A.sfxBus.connect(A.master);

    A.musicBus = ctx.createGain();
    A.musicBus.gain.value = 0;
    A.musicBus.connect(A.master);

    // 홀 리버브 — 성당의 잔향을 아주 얇게.
    try {
      A.reverb = ctx.createConvolver();
      A.reverb.buffer = makeIR(2.2, 2.6);
      A.wet = ctx.createGain();
      A.wet.gain.value = 0.34;
      A.reverb.connect(A.wet);
      A.wet.connect(A.master);
    } catch (e) { A.reverb = null; }

    A.started = true;
    A.startMusic();
  };

  function makeIR(seconds, decay) {
    var ctx = A.ctx;
    var rate = ctx.sampleRate;
    var len = Math.max(1, Math.floor(rate * seconds));
    var buf = ctx.createBuffer(2, len, rate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      var last = 0;
      for (var i = 0; i < len; i++) {
        var t = i / len;
        var n = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
        last = last * 0.66 + n * 0.34;
        var fade = i < rate * 0.02 ? i / (rate * 0.02) : 1;
        d[i] = last * fade;
      }
    }
    return buf;
  }

  /* ---------------------------------------------------------- 기본 음 */
  function env(gain, t, a, d, peak) {
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(0.0008, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0008, peak), t + a);
    gain.gain.exponentialRampToValueAtTime(0.0006, t + a + d);
  }

  /** 하프·류트처럼 뜯는 소리 */
  function pluck(freq, t, dur, gain, send, bright) {
    var ctx = A.ctx;
    if (!ctx) return;
    var out = ctx.createGain();
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(bright || 2600, t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(420, (bright || 2600) * 0.35), t + dur);
    lp.Q.value = 0.7;
    out.connect(lp);
    lp.connect(A.sfxBus);
    if (send) {
      var s = ctx.createGain();
      s.gain.value = send;
      lp.connect(s);
      s.connect(A.reverb);
    }
    var detunes = [-4, 0, 5];
    for (var i = 0; i < 3; i++) {
      var o = ctx.createOscillator();
      o.type = i === 0 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(freq * (1 + detunes[i] / 1200), t);
      var g = ctx.createGain();
      g.gain.value = i === 0 ? 1 : 0.45;
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    env(out, t, 0.008, dur, gain);
  }

  /** 종소리 (비화성 배음) */
  function bell(freq, t, dur, gain, send) {
    var ctx = A.ctx;
    if (!ctx) return;
    var out = ctx.createGain();
    out.connect(A.sfxBus);
    if (send !== 0) {
      var s = ctx.createGain();
      s.gain.value = send == null ? 0.5 : send;
      out.connect(s);
      s.connect(A.reverb);
    }
    [[1, 1], [2.01, 0.5], [3.02, 0.22], [4.16, 0.12]].forEach(function (p) {
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * p[0];
      var g = ctx.createGain();
      g.gain.value = p[1];
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + dur + 0.05);
    });
    env(out, t, 0.006, dur, gain);
  }

  var noiseBuf = null;
  function noise() {
    if (noiseBuf) return noiseBuf;
    var ctx = A.ctx, len = Math.floor(ctx.sampleRate * 0.5);
    var b = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = b.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    noiseBuf = b;
    return b;
  }

  /** 나무를 두드리는 소리 */
  function knock(t, gain, freq, dur) {
    var ctx = A.ctx;
    if (!ctx) return;
    var src = ctx.createBufferSource();
    src.buffer = noise();
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq || 620;
    bp.Q.value = 1.6;
    var g = ctx.createGain();
    src.connect(bp); bp.connect(g); g.connect(A.sfxBus);
    var s = ctx.createGain(); s.gain.value = 0.4;
    g.connect(s); s.connect(A.reverb);
    env(g, t, 0.004, dur || 0.13, gain);
    src.start(t); src.stop(t + (dur || 0.13) + 0.06);
    pluck(freq * 0.22, t, (dur || 0.13) * 1.4, gain * 0.5, 0.18, 900);
  }

  /** 바람·종이 스치는 소리 */
  function air(t, gain, dur, f0, f1) {
    var ctx = A.ctx;
    if (!ctx) return;
    var src = ctx.createBufferSource();
    src.buffer = noise();
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(f0 || 700, t);
    bp.frequency.exponentialRampToValueAtTime(f1 || 2200, t + dur);
    bp.Q.value = 0.9;
    var g = ctx.createGain();
    src.connect(bp); bp.connect(g); g.connect(A.sfxBus);
    env(g, t, dur * 0.3, dur, gain);
    src.start(t); src.stop(t + dur + 0.05);
  }

  /* ---------------------------------------------------------- 효과음 */
  var BASE = 293.66; // D4

  function play(name, opt) {
    if (!A.ctx || A.muted) return;
    opt = opt || {};
    var t = now() + 0.001;
    switch (name) {
      case 'tap':
        pluck(BASE * 2, t, 0.16, 0.10, 0.15, 2200);
        break;
      case 'pick':
        pluck(BASE * 1.5, t, 0.2, 0.14, 0.2, 2400);
        break;
      case 'drop':
        knock(t, 0.16, 520, 0.1);
        break;
      case 'spawn':
        pluck(BASE, t, 0.22, 0.13, 0.22, 1600);
        pluck(BASE * 1.5, t + 0.05, 0.24, 0.09, 0.24, 1800);
        break;
      case 'merge': {
        var tier = Math.max(1, Math.min(6, opt.tier || 1));
        var step = (tier - 1);
        var f = BASE * Math.pow(2, step / 12) * 1.5;
        pluck(f, t, 0.34, 0.20, 0.28, 3000);
        pluck(f * 1.5, t + 0.06, 0.42, 0.15, 0.3, 3200);
        bell(f * 2, t + 0.02, 0.9, 0.10, 0.45);
        if (tier >= 5) bell(f * 3, t + 0.12, 1.3, 0.10, 0.5);
        break;
      }
      case 'coin':
        bell(1174.66, t, 0.5, 0.11, 0.4);
        bell(1567.98, t + 0.045, 0.45, 0.07, 0.4);
        break;
      case 'build':
        knock(t, 0.20, 340, 0.16);
        knock(t + 0.16, 0.17, 300, 0.16);
        knock(t + 0.32, 0.14, 380, 0.18);
        pluck(BASE * 1.25, t + 0.36, 0.5, 0.10, 0.3, 2200);
        break;
      case 'quest':
        [1, 1.25, 1.5, 2].forEach(function (m, i) {
          bell(BASE * m * 1.3, t + i * 0.09, 1.1, 0.10, 0.5);
        });
        break;
      case 'levelup':
        [1, 1.25, 1.5, 2, 2.5].forEach(function (m, i) {
          pluck(BASE * m, t + i * 0.07, 0.7, 0.16, 0.35, 3000);
        });
        bell(BASE * 3, t + 0.3, 1.6, 0.12, 0.55);
        break;
      case 'error':
        pluck(BASE * 0.5, t, 0.2, 0.13, 0.1, 700);
        break;
      case 'page':
        air(t, 0.10, 0.24, 900, 2600);
        break;
      case 'energy':
        pluck(BASE * 2, t, 0.24, 0.10, 0.24, 2600);
        bell(BASE * 4, t + 0.03, 0.5, 0.06, 0.4);
        break;
      case 'region':
        air(t, 0.12, 0.7, 400, 1800);
        [1, 1.5, 2, 3].forEach(function (m, i) {
          bell(BASE * m, t + 0.1 + i * 0.12, 1.6, 0.09, 0.6);
        });
        break;
      default:
        break;
    }
  }

  /* ---------------------------------------------------------- 배경음
     8마디 루프. D 도리안 — 중세풍이면서도 편안한 진행.
     Dm - B♭ - F - C - Dm - Gm - B♭ - A                              */
  var PROG = [
    { bass: 146.83, chord: [293.66, 349.23, 440.00] },  // Dm
    { bass: 116.54, chord: [233.08, 293.66, 349.23] },  // Bb
    { bass: 174.61, chord: [349.23, 440.00, 523.25] },  // F
    { bass: 130.81, chord: [261.63, 329.63, 392.00] },  // C
    { bass: 146.83, chord: [293.66, 349.23, 440.00] },  // Dm
    { bass: 98.00, chord: [196.00, 233.08, 293.66] },   // Gm
    { bass: 116.54, chord: [233.08, 293.66, 349.23] },  // Bb
    { bass: 110.00, chord: [220.00, 277.18, 329.63] }   // A
  ];
  var BEAT = 60 / 72;          // 72 BPM
  var BAR = BEAT * 4;

  function scheduleBar(barIdx, t0) {
    var ctx = A.ctx;
    var bar = PROG[barIdx % PROG.length];
    var loop = Math.floor(barIdx / PROG.length);

    // 낮은 현 — 마디 첫 박, 길게
    var bassG = ctx.createGain();
    bassG.connect(A.musicBus);
    var bo = ctx.createOscillator();
    bo.type = 'sine';
    bo.frequency.value = bar.bass;
    var bo2 = ctx.createOscillator();
    bo2.type = 'triangle';
    bo2.frequency.value = bar.bass * 2;
    var b2g = ctx.createGain(); b2g.gain.value = 0.18;
    bo.connect(bassG); bo2.connect(b2g); b2g.connect(bassG);
    bassG.gain.setValueAtTime(0.0001, t0);
    bassG.gain.exponentialRampToValueAtTime(0.20, t0 + 0.16);
    bassG.gain.exponentialRampToValueAtTime(0.0001, t0 + BAR * 1.02);
    bo.start(t0); bo.stop(t0 + BAR * 1.05);
    bo2.start(t0); bo2.stop(t0 + BAR * 1.05);

    // 패드 — 아주 여린 화음
    var padG = ctx.createGain();
    padG.connect(A.musicBus);
    var padLp = ctx.createBiquadFilter();
    padLp.type = 'lowpass';
    padLp.frequency.value = 1200;
    padG.connect(padLp);
    padLp.connect(A.wet || A.musicBus);
    bar.chord.forEach(function (f) {
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * 0.5;
      var g = ctx.createGain();
      g.gain.value = 0.16;
      o.connect(g); g.connect(padG);
      o.start(t0); o.stop(t0 + BAR * 1.05);
    });
    padG.gain.setValueAtTime(0.0001, t0);
    padG.gain.linearRampToValueAtTime(0.05, t0 + 0.7);
    padG.gain.linearRampToValueAtTime(0.0001, t0 + BAR);

    // 하프 아르페지오 — 여덟 잇단음
    var pattern = [0, 1, 2, 1, 2, 0, 1, 2];
    for (var i = 0; i < 8; i++) {
      var tt = t0 + i * (BEAT / 2);
      var note = bar.chord[pattern[i]];
      if (i === 4) note *= 2;
      var vel = 0.055 + (i % 4 === 0 ? 0.02 : 0) + (loop > 0 && i === 6 ? 0.006 : 0);
      harp(note, tt, 0.7, vel);
    }

    // 두 마디마다 종소리 한 번
    if (barIdx % 2 === 1) {
      var cb = ctx.createGain();
      cb.gain.value = 0.9;
      cb.connect(A.musicBus);
      bell2(bar.chord[2] * 2, t0 + BEAT * 2, 1.8, 0.035);
    }
  }

  function harp(freq, t, dur, gain) {
    var ctx = A.ctx;
    var out = ctx.createGain();
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(700, t + dur);
    out.connect(lp);
    lp.connect(A.musicBus);
    var s = ctx.createGain(); s.gain.value = 0.5;
    lp.connect(s); s.connect(A.reverb || A.musicBus);
    var o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    var o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2.002;
    var g2 = ctx.createGain(); g2.gain.value = 0.22;
    o.connect(out); o2.connect(g2); g2.connect(out);
    o.start(t); o.stop(t + dur + 0.05);
    o2.start(t); o2.stop(t + dur + 0.05);
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  function bell2(freq, t, dur, gain) {
    var ctx = A.ctx;
    var out = ctx.createGain();
    out.connect(A.musicBus);
    var s = ctx.createGain(); s.gain.value = 0.8;
    out.connect(s); s.connect(A.reverb || A.musicBus);
    [[1, 1], [2.01, 0.4], [3.02, 0.15]].forEach(function (p) {
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * p[0];
      var g = ctx.createGain(); g.gain.value = p[1];
      o.connect(g); g.connect(out);
      o.start(t); o.stop(t + dur + 0.05);
    });
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(gain, t + 0.03);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  A.startMusic = function () {
    if (!A.ctx || !A.musicOn) return;
    if (A._timer) return;
    A._nextNote = A.ctx.currentTime + 0.15;
    A._bar = 0;
    A.applyMusicGain(2.4);
    A._timer = setInterval(function () {
      if (!A.ctx) return;
      if (A.ctx.state !== 'running') return;
      var horizon = A.ctx.currentTime + 0.55;
      while (A._nextNote < horizon) {
        scheduleBar(A._bar, A._nextNote);
        A._nextNote += BAR;
        A._bar++;
      }
    }, 180);
  };

  A.stopMusic = function () {
    if (A._timer) { clearInterval(A._timer); A._timer = 0; }
    A.applyMusicGain(0.5);
  };

  A.applyMusicGain = function (ramp) {
    if (!A.ctx || !A.musicBus) return;
    var t = A.ctx.currentTime;
    var target = (A.muted || A.hidden || !A.musicOn) ? 0 : MUSIC_VOL;
    try {
      A.musicBus.gain.cancelScheduledValues(t);
      A.musicBus.gain.setValueAtTime(Math.max(0.0001, A.musicBus.gain.value), t);
      A.musicBus.gain.linearRampToValueAtTime(target, t + (ramp || 0.6));
    } catch (e) { A.musicBus.gain.value = target; }
  };

  A.setMuted = function (m) {
    A.muted = !!m;
    if (!A.ctx) return;
    var t = A.ctx.currentTime;
    A.master.gain.cancelScheduledValues(t);
    A.master.gain.setValueAtTime(Math.max(0.0001, A.master.gain.value), t);
    A.master.gain.linearRampToValueAtTime(A.muted ? 0 : 0.9, t + 0.14);
    A.applyMusicGain(0.3);
    if (!A.muted && A.ctx.state === 'suspended' && !A.hidden) A.ctx.resume().catch(function () {});
  };

  A.setMusic = function (on) {
    A.musicOn = !!on;
    if (A.musicOn) { A.startMusic(); A.applyMusicGain(1.2); }
    else A.stopMusic();
  };

  A.hide = function () {
    A.hidden = true;
    if (!A.ctx) return;
    A.applyMusicGain(0.4);
    clearTimeout(A._suspendTimer);
    A._suspendTimer = setTimeout(function () {
      if (!A.ctx || !A.hidden) return;
      if (A.ctx.suspend) { try { A.ctx.suspend().catch(function () {}); } catch (e) {} }
    }, 420);
  };

  A.show = function () {
    A.hidden = false;
    clearTimeout(A._suspendTimer);
    if (!A.ctx) return;
    var after = function () { A.applyMusicGain(1.4); };
    if (A.ctx.state === 'suspended') {
      A.ctx.resume().then(after).catch(after);
    } else after();
  };

  A.play = play;
  A.status = function () {
    return {
      ctx: !!A.ctx, state: A.ctx ? A.ctx.state : 'none',
      muted: A.muted, music: !!A._timer, musicOn: A.musicOn
    };
  };

  global.MK = global.MK || {};
  global.MK.Audio = A;
})(window);
