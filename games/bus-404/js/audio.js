/* =====================================================================
   404번 막차 — 사운드 (v5: 실제 버스 문 에어 바람소리 · v4 빗소리·와이퍼·엔진·변신 충격음)
   - 배경음악: assets/audio/bgm_horror.mp3 (music 생성 · 어두운 공포 앰비언트, 75초 루프)
   - 귀신 목소리: assets/audio/ghost_{laugh,please,why_close,not_human}.mp3
       (speech 생성 + ffmpeg 저음 피치·이중 에코·리버브·밴드패스 변조 → HTMLAudio 재생)
   - v4/v5 생성 음원 (ffmpeg 합성 · 유료 도구 0건):
       assets/audio/sfx_rain.mp3        — 16초 seamless 루프 빗소리 (핑크/브라운 노이즈 3레이어 → WebAudio 디코드 루프)
       assets/audio/sfx_morph_sting.mp3 — 변신 순간 전용 충격음 (서브 쿵 + 금속 스크리치 + 들숨 노이즈 + 글리치 크랙)
       assets/audio/sfx_door_open.mp3   — v5 실제 시내버스 문 열림: 금속 래치 '찰칵!' + 압축공기 방출 '치이익—'(1.8~5.5kHz 스윕)
                                          + 접이식 도어 레일 슬라이드 + 끝단 완충 '툭' (1.35초)
       assets/audio/sfx_door_close.mp3  — v5 실제 시내버스 문 닫힘: 에어 실린더 가압 '치익—' + 도어 모터/레일
                                          + 1.05초 지점에 무거운 고무패킹 '철컥/쿵!' 밀착 (1.55초)
   - v5 문 닫힘 싱크: doorClosing(dur) 이 0.95~1.15초면, sfx_door_close.mp3 의 에어·레일 구간을
       재생속도 base/dur 로 맞춰 정확히 dur 초에 끝내고, '철컥/쿵!' 구간은 t0+dur 에 정확히 1:1 로 예약한다.
   - v4 Web Audio 합성: 와이퍼 스윽+찍찍(wiper), 버스 엔진 저음(setEngine), 거리 비례 묵직한 발소리(step 'heavy'),
       에어브레이크 '취익—'(airBrake), 유리창 '쾅!!'(glassSlam) + 금속 긁힘,
       교통카드 '삑!', 단말기 '삐—이—', 변이음, 하차벨, 심장박동, 점프스케어, 스팅(sting).
   - 음소거 토글은 localStorage 'bus404.mute.v1' 에 기억. 첫 터치(운행 시작)에서 오디오 언락.
   ===================================================================== */
window.BUS_SFX = (function () {
  var ctx = null, master = null, noiseBuf = null;
  var rainGain = null, ambientOn = false;
  var RAIN_SRC = 'assets/audio/sfx_rain.mp3';
  var MORPH_SRC = 'assets/audio/sfx_morph_sting.mp3';
  var DOOR_OPEN_SRC = 'assets/audio/sfx_door_open.mp3';
  var DOOR_CLOSE_SRC = 'assets/audio/sfx_door_close.mp3';
  var DOOR_CLOSE_THUMP_T = 1.05;   /* sfx_door_close.mp3 안에서 '철컥/쿵!' 밀착 타격이 시작되는 지점(초) */
  var RAIN_LEVEL = 0.22;
  var rainRaw = null, rainBuf = null, rainDecoding = false, rainBufGain = null, rainBufSrc = null;
  var morphRaw = null, morphBuf = null, morphDecoding = false;
  var doorOpenRaw = null, doorCloseRaw = null, doorOpenBuf = null, doorCloseBuf = null;
  var doorDecoding = { open: false, close: false };
  var doorCloseNodes = [], closeFileActive = false;
  var engine = null;
  var sfxCounts = { wiper: 0, wiperOut: 0, wiperBack: 0, morphSting: 0, morphFile: 0, step: 0, airBrake: 0, doorOpen: 0, doorOpenFile: 0, doorClose: 0, doorCloseFile: 0, doorThump: 0, doorSlam: 0, jump: 0 };
  var wiperLog = [], morphLog = [], doorLog = [];
  function nowMs() { return Math.round((window.performance && performance.now) ? performance.now() : Date.now()); }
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

  function fetchBinary(url, key) {
    try {
      if (typeof fetch !== 'function') return;
      fetch(url).then(function (r) { return r.ok ? r.arrayBuffer() : null; }).then(function (ab) {
        if (!ab) return;
        if (key === 'rain') rainRaw = ab;
        else if (key === 'morph') morphRaw = ab;
        else if (key === 'doorOpen') doorOpenRaw = ab;
        else if (key === 'doorClose') doorCloseRaw = ab;
        if (ctx) decodeKey(key);
      }).catch(function () {});
    } catch (e) {}
  }
  function decodeKey(key) {
    if (!ctx || typeof ctx.decodeAudioData !== 'function') return;
    try {
      if (key === 'rain') {
        if (!rainRaw || rainBuf || rainDecoding) return;
        rainDecoding = true;
        var r0 = rainRaw; rainRaw = null;
        var pr = ctx.decodeAudioData(r0);
        if (pr && pr.then) pr.then(function (buf) { rainBuf = buf; rainDecoding = false; startRainBuffer(); }, function () { rainDecoding = false; });
        else rainDecoding = false;
      } else if (key === 'morph') {
        if (!morphRaw || morphBuf || morphDecoding) return;
        morphDecoding = true;
        var m0 = morphRaw; morphRaw = null;
        var pm = ctx.decodeAudioData(m0);
        if (pm && pm.then) pm.then(function (buf) { morphBuf = buf; morphDecoding = false; }, function () { morphDecoding = false; });
        else morphDecoding = false;
      } else if (key === 'doorOpen') {
        if (!doorOpenRaw || doorOpenBuf || doorDecoding.open) return;
        doorDecoding.open = true;
        var d0 = doorOpenRaw; doorOpenRaw = null;
        var pd0 = ctx.decodeAudioData(d0);
        if (pd0 && pd0.then) pd0.then(function (buf) { doorOpenBuf = buf; doorDecoding.open = false; }, function () { doorDecoding.open = false; });
        else doorDecoding.open = false;
      } else if (key === 'doorClose') {
        if (!doorCloseRaw || doorCloseBuf || doorDecoding.close) return;
        doorDecoding.close = true;
        var d1 = doorCloseRaw; doorCloseRaw = null;
        var pd1 = ctx.decodeAudioData(d1);
        if (pd1 && pd1.then) pd1.then(function (buf) { doorCloseBuf = buf; doorDecoding.close = false; }, function () { doorDecoding.close = false; });
        else doorDecoding.close = false;
      }
    } catch (e) { rainDecoding = false; morphDecoding = false; doorDecoding.open = false; doorDecoding.close = false; }
  }

  function initAudioFiles() {
    try {
      fetchBinary(RAIN_SRC, 'rain');
      fetchBinary(MORPH_SRC, 'morph');
      fetchBinary(DOOR_OPEN_SRC, 'doorOpen');
      fetchBinary(DOOR_CLOSE_SRC, 'doorClose');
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

  /* ------------------------- v4: 버스 엔진 저음 ------------------------- */
  function setupEngine() {
    if (!ctx || engine) return;
    try {
      var eg = ctx.createGain(); eg.gain.value = 0.0001; eg.connect(master);
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 140; lp.Q.value = 0.8; lp.connect(eg);
      var o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 40;
      var g1 = ctx.createGain(); g1.gain.value = 0.42; o1.connect(g1); g1.connect(lp);
      var o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = 60;
      var g2 = ctx.createGain(); g2.gain.value = 0.30; o2.connect(g2); g2.connect(lp);
      var ns = ctx.createBufferSource(); ns.buffer = noiseBuf; ns.loop = true;
      var nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 115; nf.Q.value = 0.5;
      var ng = ctx.createGain(); ng.gain.value = 0.5; ns.connect(nf); nf.connect(ng); ng.connect(eg);
      var lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 7.6;
      var lg = ctx.createGain(); lg.gain.value = 0.30; lfo.connect(lg); lg.connect(g1.gain);
      var t = t0();
      o1.start(t); o2.start(t); ns.start(t); lfo.start(t);
      engine = { gain: eg, osc1: o1, osc2: o2, lp: lp, level: 0 };
    } catch (e) { engine = null; }
  }

  function startRainBuffer() {
    if (!ctx || !rainBuf) return;
    try {
      if (!rainBufGain) { rainBufGain = ctx.createGain(); rainBufGain.gain.value = 0.0001; rainBufGain.connect(master); }
      if (!rainBufSrc) {
        rainBufSrc = ctx.createBufferSource(); rainBufSrc.buffer = rainBuf; rainBufSrc.loop = true;
        rainBufSrc.connect(rainBufGain); rainBufSrc.start(t0());
      }
      if (ambientOn) rainBufGain.gain.setTargetAtTime(muted ? 0.0001 : RAIN_LEVEL, t0(), 0.9);
    } catch (e) {}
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
    setupEngine();
    decodeKey('rain'); decodeKey('morph'); decodeKey('doorOpen'); decodeKey('doorClose');
    if (ambientOn) { if (rainBuf) startRainBuffer(); }
    return ctx;
  }
  function t0() { return ctx ? ctx.currentTime : 0; }
  function nowCtx() { return ctx ? +ctx.currentTime.toFixed(3) : 0; }
  function logDoor(type, data) {
    var rec = { type: type, at: nowMs(), t: nowCtx() };
    if (data) Object.keys(data).forEach(function (k) { rec[k] = data[k]; });
    doorLog.push(rec); if (doorLog.length > 40) doorLog.shift();
  }
  /* 생성 음원 버퍼 재생 (when/offset/dur 은 버퍼 시간 초). 성공 시 노드 반환 */
  function playBuf(buf, when, offset, dur, gain, rate) {
    if (!ctx || !buf) return null;
    try {
      var s = ctx.createBufferSource(); s.buffer = buf;
      if (rate) { try { s.playbackRate.value = rate; } catch (e) {} }
      var g = ctx.createGain(); g.gain.value = gain == null ? 1 : gain;
      s.connect(g); g.connect(master);
      var w = (when == null) ? t0() : Math.max(t0(), when);
      var off = offset || 0;
      if (dur != null) s.start(w, off, dur); else s.start(w, off);
      return s;
    } catch (e) { return null; }
  }
  function cancelDoorCloseAudio() {
    if (!doorCloseNodes.length) return;
    doorCloseNodes.forEach(function (n) { try { n.stop(0); } catch (e) {} try { n.disconnect(); } catch (e) {} });
    logDoor('cancel', { n: doorCloseNodes.length });
    doorCloseNodes = [];
  }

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

  /* v4: 빗소리 — sfx_rain.mp3 루프(디코드 완료 시) 우선, 실패 시 노이즈 폴백. 볼륨은 은은하게(RAIN_LEVEL) */
  function startAmbient() {
    if (!ensure()) return;
    ambientOn = true;
    if (rainBuf) { startRainBuffer(); }
    if (!rainGain) {
      try {
        var t = t0();
        var rsrc = ctx.createBufferSource(); rsrc.buffer = noiseBuf; rsrc.loop = true;
        var rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 1300;
        rainGain = ctx.createGain(); rainGain.gain.value = 0.0001;
        rsrc.connect(rf); rf.connect(rainGain); rainGain.connect(master);
        rsrc.start(t);
        rainGain.gain.setTargetAtTime(rainBuf ? 0.0001 : 0.035, t, 0.6);
      } catch (e) {}
    } else {
      try { rainGain.gain.setTargetAtTime(rainBuf ? 0.0001 : 0.035, t0(), 0.4); } catch (e) {}
    }
  }
  function stopAmbient() {
    ambientOn = false;
    if (!ctx) return;
    try { if (rainBufGain) rainBufGain.gain.setTargetAtTime(0.0001, t0(), 0.25); } catch (e) {}
    try { if (rainGain) rainGain.gain.setTargetAtTime(0.0001, t0(), 0.25); } catch (e) {}
  }
  function setEngine(level, rev) {
    /* v4: 버스 엔진 저음(디젤 럼블) — 주행 중엔 묵직하게, 정차 중엔 잔떨림만 */
    if (!ctx) return;
    level = level == null ? 0.04 : level;
    if (!engine) setupEngine();
    if (engine) {
      try {
        var t = t0();
        var g = (level <= 0.025) ? 0.0001 : (0.02 + level * 0.9);
        engine.gain.gain.setTargetAtTime(g, t, 0.35);
        var f = 39 + (rev || 0) * 22;
        engine.osc1.frequency.setTargetAtTime(f, t, 0.4);
        engine.osc2.frequency.setTargetAtTime(f * 1.51, t, 0.4);
        engine.lp.frequency.setTargetAtTime(120 + (rev || 0) * 170, t, 0.4);
        engine.level = level;
      } catch (e) {}
    }
    if (rainGain && !rainBuf) { try { rainGain.gain.setTargetAtTime(0.035, t0(), 0.4); } catch (e) {} }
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
      else if (ambientOn && rainBuf) startRainBuffer();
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

    /* v4: 에어 브레이크 '취익—' — 정류장 정차 + 문 열린 채 출발 경고음 */
    airBrake: function () {
      if (!ensure()) return; var t = t0();
      sfxCounts.airBrake++;
      noise(t, 0.70, 0.20, 'bandpass', 3800, 1400, 1.3, 0.1);
      beep('triangle', 2350, 1250, t + 0.02, 0.42, 0.050, master, 0.1);
      beep('triangle', 3120, 1700, t + 0.05, 0.30, 0.026, master, 0.1);
      noise(t + 0.52, 0.16, 0.12, 'bandpass', 950, 480, 1.0);
      beep('sine', 120, 58, t + 0.60, 0.14, 0.11);
      noise(t + 0.62, 0.22, 0.06, 'highpass', 4200, 2400, 0.8);
    },

    /* v4: 변신 순간 전용 충격음 — 서브 쿵 + 금속 스크리치 + 들숨 + 글리치 크랙 (morph 프레임에 1:1) */
    morphSting: function (kind) {
      if (!ensure() || muted) return;
      var t = t0();
      sfxCounts.morphSting++;
      morphLog.push({ kind: kind || '', at: nowMs() }); if (morphLog.length > 40) morphLog.shift();
      if (morphBuf) {
        try {
          var s = ctx.createBufferSource(); s.buffer = morphBuf;
          var rate = kind === 'longRush' ? 1.14 : kind === 'invert' ? 0.86 : kind === 'snapNeck' ? 1.06 : kind === 'splitFace' ? 0.96 : 1.0;
          try { s.playbackRate.value = rate; } catch (e) {}
          var g = ctx.createGain(); g.gain.value = 0.62;
          s.connect(g); g.connect(master); s.start(t);
          sfxCounts.morphFile++;
        } catch (e) {}
      } else {
        /* 폴백: 즉석 합성 충격음 */
        beep('sine', 74, 26, t, 0.55, 0.5);
        beep('sine', 120, 44, t, 0.30, 0.30);
        noise(t, 0.07, 0.30, 'highpass', 4800, 2000, 1.0);
        noise(t, 0.42, 0.22, 'bandpass', 3600, 2400, 1.2);
        beep('sawtooth', 1850, 260, t + 0.01, 0.36, 0.16);
        noise(t + 0.02, 0.30, 0.14, 'bandpass', 900, 2400, 1.4);
      }
    },

    /* v4: 와이퍼 스윽— + 고무 '찍찍' — 게임의 와이퍼 애니메이션 스윕 시작에 1:1 로 호출 */
    wiper: function (dir, dur) {
      if (!ensure() || muted) return;
      var t = t0(); dur = Math.max(0.3, dur || 0.5);
      sfxCounts.wiper++; sfxCounts[dir === 'back' ? 'wiperBack' : 'wiperOut']++;
      wiperLog.push({ dir: dir === 'back' ? 'back' : 'out', at: nowMs() }); if (wiperLog.length > 40) wiperLog.shift();
      var pan = dir === 'back' ? 0.12 : -0.12;
      /* 젖은 유리를 쓸고 가는 스윽— */
      noise(t, dur * 0.95, 0.050, 'lowpass', 780, 460, 0.7, pan);
      noise(t, dur * 0.80, 0.028, 'bandpass', 2100, 1300, 1.1, pan);
      /* 고무가 유리에 걸려 찍— (스틱슬립), 스윕 끝 회전 직전 */
      var sq = t + dur * 0.70;
      beep('triangle', 2520, 1750, sq, 0.085, 0.030, master, pan);
      beep('triangle', 2360, 1640, sq + 0.105, 0.055, 0.019, master, pan);
      noise(sq, 0.07, 0.040, 'bandpass', 2900, 1900, 5.0, pan);
      noise(sq + 0.105, 0.05, 0.026, 'bandpass', 2600, 1800, 5.0, pan);
      beep('sine', 1760, 1400, sq + 0.22, 0.05, 0.014, master, pan);
    },

    /* v5: 실제 시내버스 문 열림 — 금속 래치 '찰칵!' + 압축공기 방출 '치이익—' + 레일 슬라이드 (sfx_door_open.mp3)
       로드 전/실패 시에는 기존 Web Audio 합성으로 폴백 */
    doorOpen: function () {
      if (!ensure()) return; var t = t0();
      sfxCounts.doorOpen++;
      if (!muted && doorOpenBuf) {
        var s = playBuf(doorOpenBuf, t, 0, null, 0.82, 1.0);
        if (s) {
          sfxCounts.doorOpenFile++;
          logDoor('open', { file: 'sfx_door_open.mp3', dur: +doorOpenBuf.duration.toFixed(3) });
          return;
        }
      }
      noise(t, 0.34, 0.13, 'highpass', 2200, 900, 0.8);
      beep('sine', 110, 62, t + 0.02, 0.16, 0.16);
      beep('square', 74, 60, t + 0.06, 0.09, 0.05);
    },
    /* v5: 문 닫힘 마무리 — sfx_door_close.mp3 의 '철컥/쿵!' 이 t0+dur 에 이미 정확히 예약돼 있으면 중복 재생하지 않는다.
       파일이 없을 때만 합성 마무리음으로 폴백 */
    doorClose: function () {
      if (!ensure()) return; var t = t0();
      if (closeFileActive) { closeFileActive = false; logDoor('close-hit', { by: 'file-schedule' }); return; }
      noise(t, 0.26, 0.15, 'bandpass', 1600, 600, 1.1);
      beep('sine', 96, 46, t + 0.05, 0.20, 0.26);
      noise(t + 0.18, 0.10, 0.14, 'lowpass', 420, 160, 0.8);
    },

    /* v5: 묵직한 문 닫힘 '치익— 철컥/쿵!' — dur(0.95~1.15초) 동안 에어 실린더 가압·도어 레일이 달리고,
       문이 완전히 닫히는 정확히 t0+dur 에 고무패킹 '철컥/쿵!' 이 1:1 로 터진다 (sfx_door_close.mp3) */
    doorClosing: function (dur) {
      if (!ensure()) return; var t = t0();
      dur = Math.max(0.8, dur || 1.05);
      cancelDoorCloseAudio();
      closeFileActive = false;
      sfxCounts.doorClose++;
      if (!muted && doorCloseBuf && doorCloseBuf.duration > DOOR_CLOSE_THUMP_T + 0.05) {
        var base = DOOR_CLOSE_THUMP_T;
        var rate = base / dur;                 /* 에어·레일 구간(0~1.05초)을 정확히 dur 초에 끝내도록 재생속도 보정 */
        var s1 = playBuf(doorCloseBuf, t, 0, base, 0.70, rate);
        var s2 = playBuf(doorCloseBuf, t + dur, base, null, 0.95, 1.0);   /* '철컥/쿵!' — 문 닫힘 완료 순간 */
        doorCloseNodes = [s1, s2].filter(function (n) { return !!n; });
        closeFileActive = doorCloseNodes.length > 0;
        sfxCounts.doorCloseFile++;
        sfxCounts.doorThump++;
        logDoor('close', { file: 'sfx_door_close.mp3', dur: +dur.toFixed(3), rate: +rate.toFixed(3), thumpAt: +(t + dur).toFixed(3), scheduled: doorCloseNodes.length });
        if (closeFileActive) return;
      }
      /* 폴백: 기존 합성 (파일 로드 전/디코드 실패 시) */
      noise(t, dur * 0.98, 0.27, 'bandpass', 3400, 480, 1.3, 0.18);
      noise(t, dur * 0.5, 0.10, 'highpass', 5200, 1800, 0.9, 0.12);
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
      noise(t + dur * 0.16, dur * 0.52, 0.07, 'bandpass', 1350, 760, 4.0, 0.2);
      noise(t + dur * 0.30, dur * 0.36, 0.065, 'bandpass', 2200, 900, 6.0, 0.22);
      noise(t + dur * 0.86, 0.12, 0.17, 'lowpass', 700, 240, 1.0, 0.1);
    },
    /* v5: 닫히는 도중 문을 다시 열면 예약된 '철컥/쿵' 소리를 취소한다 */
    cancelDoorClose: function () { cancelDoorCloseAudio(); closeFileActive = false; },

    /* 문 닫기 '쾅!' — 묵직한 타격감 */
    doorSlam: function () {
      if (!ensure()) return; var t = t0();
      sfxCounts.doorSlam++;
      noise(t, 0.30, 0.44, 'lowpass', 460, 90, 0.7);
      beep('sine', 78, 34, t, 0.34, 0.42);
      noise(t, 0.09, 0.24, 'bandpass', 2500, 900, 1.4);
      noise(t + 0.05, 0.20, 0.20, 'bandpass', 900, 280, 1.0);
      beep('square', 160, 60, t + 0.01, 0.08, 0.10);
      /* v4: 유리창이 쨍그랑 흔들리는 여운 + 금속 레일 긁힘 '꺼익' */
      noise(t + 0.01, 0.22, 0.16, 'bandpass', 3100, 1300, 3.6, 0.1);
      beep('triangle', 2300, 1500, t + 0.02, 0.12, 0.035);
      noise(t + 0.08, 0.30, 0.10, 'highpass', 5200, 3200, 1.0);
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
      noise(t + 0.14, 0.45, 0.10, 'highpass', 4600, 2800, 1.4, 0.1);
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

    /* 발소리 — dist 0(멀리)~1(코앞), 거리 비례 볼륨 */
    step: function (dist, kind, pan) {
      if (!ensure() || muted) return; var t = t0();
      dist = Math.max(0, Math.min(1, dist == null ? 0.4 : dist));
      sfxCounts.step++;
      var g = 0.020 + 0.22 * dist;
      pan = pan || 0;
      if (kind === 'heavy') {
        /* v4: 저 멀리서 다가오는 묵직한 발소리 — 거리 비례 서브 쿵 */
        beep('sine', 58, 30, t, 0.20, g * 1.05, master, pan);
        noise(t, 0.20, g * 1.15, 'lowpass', 150 + 220 * dist, 70, 0.8, pan);
        noise(t + 0.02, 0.10, g * 0.5, 'bandpass', 800 + 700 * dist, 380, 1.4, pan);
        return;
      }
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
      sfxCounts.jump++;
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
        ctxState: ctx ? ctx.state : 'none',
        rain: {
          src: RAIN_SRC, loaded: !!rainBuf, decoding: rainDecoding,
          duration: rainBuf ? +rainBuf.duration.toFixed(2) : 0, fallback: !rainBuf,
          ambientOn: ambientOn, level: rainBufGain ? +rainBufGain.gain.value.toFixed(3) : 0
        },
        wiper: { played: sfxCounts.wiper, out: sfxCounts.wiperOut, back: sfxCounts.wiperBack, log: wiperLog.slice(-8) },
        morphSting: {
          src: MORPH_SRC, loaded: !!morphBuf, duration: morphBuf ? +morphBuf.duration.toFixed(2) : 0,
          played: sfxCounts.morphSting, filePlayed: sfxCounts.morphFile, log: morphLog.slice(-8)
        },
        door: {
          openSrc: DOOR_OPEN_SRC, closeSrc: DOOR_CLOSE_SRC, thumpT: DOOR_CLOSE_THUMP_T,
          openLoaded: !!doorOpenBuf, closeLoaded: !!doorCloseBuf,
          openDuration: doorOpenBuf ? +doorOpenBuf.duration.toFixed(3) : 0,
          closeDuration: doorCloseBuf ? +doorCloseBuf.duration.toFixed(3) : 0,
          openPlayed: sfxCounts.doorOpen, openFilePlayed: sfxCounts.doorOpenFile,
          closePlayed: sfxCounts.doorClose, closeFilePlayed: sfxCounts.doorCloseFile, thumpScheduled: sfxCounts.doorThump,
          closeFileActive: closeFileActive, log: doorLog.slice(-16)
        },
        engine: { on: !!engine, level: engine ? engine.level : 0, gain: engine ? +engine.gain.gain.value.toFixed(4) : 0 },
        counts: { wiper: sfxCounts.wiper, morphSting: sfxCounts.morphSting, step: sfxCounts.step, airBrake: sfxCounts.airBrake, doorOpen: sfxCounts.doorOpen, doorOpenFile: sfxCounts.doorOpenFile, doorClose: sfxCounts.doorClose, doorCloseFile: sfxCounts.doorCloseFile, doorThump: sfxCounts.doorThump, doorSlam: sfxCounts.doorSlam, jump: sfxCounts.jump }
      };
    }
  };
  return api;
})();
