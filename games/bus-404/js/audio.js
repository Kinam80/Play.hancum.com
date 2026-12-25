/* =====================================================================
   404번 막차 — 사운드 (v3 진짜 공포 사운드 개편)
   - 배경음악: assets/audio/bgm_horror.mp3 (music 생성 · 어두운 공포 앰비언트, 75초 루프)
   - 귀신 목소리: assets/audio/ghost_{laugh,please,why_close,not_human}.mp3
       (speech 생성 + ffmpeg 저음 피치·이중 에코·리버브·밴드패스 변조 → HTMLAudio 재생)
   - 효과음: Web Audio API 합성 — 에어 브레이크 '치익—', 묵직한 문 닫힘 '치이익—'(doorClosing),
       유리창 충돌 '쾅!!'(glassSlam), 발소리, 교통카드 '삑!', 단말기 '삐—이—',
       변이음, 하차벨, 심장박동, 점프스케어, 불협화음 스팅(sting).
   - 기존 전자음 배경 드론(삥삥 41Hz 오실레이터)은 완전히 끄고 빗소리만 보조로 남김.
   - 음소거 토글은 localStorage 'bus404.mute.v1' 에 기억. 첫 터치(운행 시작)에서 오디오 언락.
   ===================================================================== */
window.BUS_SFX = (function () {
  var ctx = null, master = null, noiseBuf = null;
  var rainGain = null, ambientOn = false;
  var muted = false;
  try { muted = localStorage.getItem('bus404.mute.v1') === '1'; } catch (e) {}

  /* ------------------------- 생성 음원 파일 (HTMLAudio) ------------------------- */
  var AUDIO_BASE = 'assets/audio/';
  var BGM_SRC = AUDIO_BASE + 'bgm_horror.mp3';
  var GHOSTS = {
    laugh:    { file: AUDIO_BASE + 'ghost_laugh.mp3',     vol: 0.92, label: '어허허허… 문 열어줘…' },
    please:   { file: AUDIO_BASE + 'ghost_please.mp3',    vol: 0.82, label: '기사님… 저기요… 태워주세요…' },
    whyClose: { file: AUDIO_BASE + 'ghost_why_close.mp3', vol: 0.88, label: '왜 닫아… 이미 탔는데…' },
    notHuman: { file: AUDIO_BASE + 'ghost_not_human.mp3', vol: 0.94, label: '사람이… 아닙니다.' }
  };
  var bgm = null, bgmWanted = false, bgmUnlocked = false, bgmLevel = 0.62, bgmFadeTimer = null;
  var ghostEls = {}, ghostPlayed = {}, ghostLog = [], ghostTimers = {};

  function initAudioFiles() {
    try {
      if (typeof Audio === 'undefined') return;
      if (!bgm) {
        bgm = new Audio(BGM_SRC);
        bgm.loop = true; bgm.preload = 'auto'; bgm.volume = 0.0001; bgm.muted = muted;
        bgm.setAttribute('playsinline', '');
        try { bgm.load(); } catch (e) {}
      }
      Object.keys(GHOSTS).forEach(function (k) {
        if (ghostEls[k]) return;
        var a = new Audio(GHOSTS[k].file);
        a.preload = 'auto'; a.volume = GHOSTS[k].vol; a.muted = muted;
        a.setAttribute('playsinline', '');
        try { a.load(); } catch (e) {}
        ghostEls[k] = a; ghostPlayed[k] = 0;
      });
    } catch (e) {}
  }
  initAudioFiles();

  function bgmFadeTo(to, sec) {
    if (!bgm) return;
    try { clearInterval(bgmFadeTimer); } catch (e) {}
    var from = bgm.volume, t0 = Date.now(), dur = Math.max(60, (sec || 1) * 1000);
    bgmFadeTimer = setInterval(function () {
      if (!bgm) return;
      var k = Math.min(1, (Date.now() - t0) / dur);
      try { bgm.volume = Math.max(0, Math.min(1, from + (to - from) * k)); } catch (e) {}
      if (k >= 1) clearInterval(bgmFadeTimer);
    }, 60);
  }

  function playBgm() {
    initAudioFiles();
    if (!bgm) return;
    bgmWanted = true; bgmUnlocked = true;
    try { bgm.muted = muted; } catch (e) {}
    try {
      var p = bgm.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
    bgmFadeTo(muted ? 0 : bgmLevel, 1.4);
  }
  function stopBgm() {
    bgmWanted = false;
    if (!bgm) return;
    bgmFadeTo(0, 0.5);
    setTimeout(function () { if (!bgmWanted && bgm) { try { bgm.pause(); } catch (e) {} } }, 600);
  }
  function duckBgm(level) {
    if (!bgm) return;
    var to = muted ? 0 : (level == null ? 0.3 : level);
    bgmFadeTo(to, 0.8);
  }

  /* 귀신 목소리 재생 — name: laugh | please | whyClose | notHuman, delay(ms) 선택 */
  function ghost(name, delay) {
    if (muted) return false;
    initAudioFiles();
    var a = ghostEls[name]; if (!a) return false;
    if (delay) {
      try { clearTimeout(ghostTimers[name]); } catch (e) {}
      ghostTimers[name] = setTimeout(function () { ghost(name); }, delay);
      return true;
    }
    Object.keys(ghostEls).forEach(function (k) {
      if (k !== name) { try { ghostEls[k].pause(); } catch (e) {} }
    });
    try {
      a.muted = false;
      try { a.currentTime = 0; } catch (e) {}
      var p = a.play();
      if (p && p.catch) p.catch(function () {});
      ghostPlayed[name] = (ghostPlayed[name] || 0) + 1;
      ghostLog.push({ name: name, at: Math.round((window.performance && performance.now) ? performance.now() : Date.now()) });
      if (ghostLog.length > 60) ghostLog.shift();
      return true;
    } catch (e) { return false; }
  }
  function stopGhosts() {
    Object.keys(ghostEls).forEach(function (k) {
      try { clearTimeout(ghostTimers[k]); } catch (e) {}
      try { ghostEls[k].pause(); } catch (e) {}
    });
  }

  /* ------------------------- Web Audio 합성 효과음 ------------------------- */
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

  /* v3: 전자음 배경 드론 제거 — 빗소리만 보조로 남긴다. BGM은 HTMLAudio가 담당 */
  function startAmbient() {
    if (!ensure()) return;
    ambientOn = true;
    if (!rainGain) {
      try {
        var t = t0();
        var rsrc = ctx.createBufferSource(); rsrc.buffer = noiseBuf; rsrc.loop = true;
        var rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 1300;
        rainGain = ctx.createGain(); rainGain.gain.value = 0.0001;
        rsrc.connect(rf); rf.connect(rainGain); rainGain.connect(master);
        rsrc.start(t);
        rainGain.gain.setTargetAtTime(0.04, t, 0.6);
      } catch (e) {}
    } else {
      try { rainGain.gain.setTargetAtTime(0.04, t0(), 0.4); } catch (e) {}
    }
  }
  function stopAmbient() {
    ambientOn = false;
    if (!ctx) return;
    try { if (rainGain) rainGain.gain.setTargetAtTime(0.0001, t0(), 0.25); } catch (e) {}
  }
  function setEngine(level, rev) {
    /* v3: 전자음 엔진 드론 제거(비활성). BGM 볼륨은 duckBgm 이 조절 */
    if (!ctx || !rainGain) return;
    try {
      var lvl = (level == null ? 0.04 : Math.max(0.02, Math.min(0.12, 0.02 + (level || 0) * 0.5)));
      rainGain.gain.setTargetAtTime(lvl, t0(), 0.4);
    } catch (e) {}
  }

  var api = {
    ensure: ensure,
    isMuted: function () { return muted; },
    toggleMute: function () {
      muted = !muted;
      try { localStorage.setItem('bus404.mute.v1', muted ? '1' : '0'); } catch (e) {}
      if (master) { try { master.gain.value = muted ? 0 : 0.55; } catch (e) {} }
      if (bgm) {
        try {
          bgm.muted = muted;
          if (!muted && bgmWanted && bgm.paused) {
            var p = bgm.play(); if (p && p.catch) p.catch(function () {});
            bgmFadeTo(bgmLevel, 0.4);
          }
        } catch (e) {}
      }
      if (muted) stopGhosts();
      return muted;
    },
    startAmbient: startAmbient,
    stopAmbient: stopAmbient,
    setEngine: setEngine,
    playBgm: playBgm,
    stopBgm: stopBgm,
    duckBgm: duckBgm,
    ghost: ghost,
    stopGhosts: stopGhosts,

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

    /* v3: 묵직한 문 닫힘 '치이익—' — dur(0.95~1.15초) 동안 에어 실린더가 길게 빠지고 문이 무겁게 좁혀진다 */
    doorClosing: function (dur) {
      if (!ensure()) return; var t = t0();
      dur = Math.max(0.8, dur || 1.05);
      /* 에어 실린더 압력 '치이익—' */
      noise(t, dur * 0.98, 0.27, 'bandpass', 3400, 480, 1.3, 0.18);
      noise(t, dur * 0.5, 0.10, 'highpass', 5200, 1800, 0.9, 0.12);
      /* 무거운 도어 모터 웅— */
      if (!muted) {
        try {
          var o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(86, t); o.frequency.linearRampToValueAtTime(50, t + dur);
          f.type = 'lowpass'; f.frequency.value = 240; f.Q.value = 1.2;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(0.14, t + 0.06);
          g.gain.setValueAtTime(0.14, t + dur * 0.78);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
          o.connect(f); f.connect(g); g.connect(master);
          o.start(t); o.stop(t + dur + 0.1);
        } catch (e) {}
      }
      /* 금속 레일 삐걱 */
      noise(t + dur * 0.16, dur * 0.52, 0.07, 'bandpass', 1350, 760, 4.0, 0.2);
      /* 닫히는 끝 — 공기 압축 */
      noise(t + dur * 0.86, 0.12, 0.17, 'lowpass', 700, 240, 1.0, 0.1);
    },

    /* 문 닫기 '쾅!' — 묵직한 타격감 */
    doorSlam: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.30, 0.44, 'lowpass', 460, 90, 0.7);
      beep('sine', 78, 34, t, 0.34, 0.42);
      noise(t, 0.09, 0.24, 'bandpass', 2500, 900, 1.4);
      noise(t + 0.05, 0.20, 0.20, 'bandpass', 900, 280, 1.0);
      beep('square', 160, 60, t + 0.01, 0.08, 0.10);
    },

    /* v3: 괴물이 유리창에 '쾅!!' 부딪히는 충격 — 저역 쿵 + 유리 금 가는 소리 + 차체 흔들림 */
    glassSlam: function () {
      if (!ensure()) return; var t = t0();
      noise(t, 0.42, 0.55, 'lowpass', 520, 70, 0.7);
      beep('sine', 72, 26, t, 0.50, 0.52);
      beep('sine', 128, 42, t, 0.22, 0.30);
      noise(t, 0.12, 0.42, 'highpass', 3600, 1400, 1.0);
      noise(t + 0.015, 0.34, 0.24, 'bandpass', 2800, 4600, 2.2);
      noise(t + 0.05, 0.30, 0.16, 'bandpass', 5200, 2400, 3.0);
      beep('square', 210, 60, t + 0.02, 0.09, 0.13);
      noise(t + 0.09, 0.50, 0.18, 'lowpass', 180, 70, 0.8);
    },

    /* v3: 불협화음 현악 스팅 — 돌변·위협 순간 등골 오싹 */
    sting: function () {
      if (!ensure()) return; var t = t0();
      beep('sawtooth', 880, 934, t, 0.62, 0.10);
      beep('sawtooth', 934, 986, t + 0.012, 0.62, 0.09);
      beep('sawtooth', 1245, 1320, t + 0.02, 0.56, 0.07);
      beep('sawtooth', 110, 72, t, 0.92, 0.22);
      noise(t, 0.5, 0.22, 'highpass', 1200, 5200, 0.8);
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

    /* 심장 박동 — v3: 더 깊고 묵직하게 (두근… 두근…) */
    heart: function () {
      if (!ensure() || muted) return; var t = t0();
      beep('sine', 64, 40, t, 0.14, 0.30);
      beep('sine', 48, 30, t + 0.02, 0.16, 0.20);
      beep('sine', 58, 38, t + 0.18, 0.17, 0.22);
      beep('sine', 44, 28, t + 0.20, 0.18, 0.15);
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
    },

    /* QA·검증용 상태 — 생성 음원 로드/재생 여부 */
    status: function () {
      var gs = {};
      Object.keys(GHOSTS).forEach(function (k) {
        var a = ghostEls[k];
        gs[k] = a ? {
          src: GHOSTS[k].file, readyState: a.readyState, networkState: a.networkState,
          duration: isFinite(a.duration) ? +a.duration.toFixed(2) : 0,
          played: ghostPlayed[k] || 0, error: a.error ? a.error.code : 0,
          currentTime: +a.currentTime.toFixed(2), paused: a.paused
        } : null;
      });
      return {
        muted: muted,
        bgm: bgm ? {
          src: BGM_SRC, readyState: bgm.readyState, networkState: bgm.networkState,
          duration: isFinite(bgm.duration) ? +bgm.duration.toFixed(2) : 0,
          currentTime: +bgm.currentTime.toFixed(2), paused: bgm.paused,
          volume: +bgm.volume.toFixed(2), loop: bgm.loop, muted: bgm.muted,
          error: bgm.error ? bgm.error.code : 0, wanted: bgmWanted, unlocked: bgmUnlocked
        } : null,
        ghosts: gs,
        ghostLog: ghostLog.slice(-16),
        ctxState: ctx ? ctx.state : 'none'
      };
    }
  };
  return api;
})();
