/* =====================================================================
   TANGLE UNTIE — 꼬인 실 풀기 · 효과음 (audio.js)
   ---------------------------------------------------------------------
   실을 집어 드는 '스르륵', 구멍에 들어가는 나무 '톡', 실이 풀릴 때의
   맑은 종소리, 판을 다 풀었을 때의 아르페지오를 WebAudio 로 만든다.
   샘플 파일을 쓰지 않으므로 받을 것도, 라이선스도 없다.

   소리 규칙 (notes/play-hancum-error-notes.md)
     · 시작은 35ms 이상 부드럽게 부풀린다 — '탕' 하고 튀는 소리 금지
     · 700~900Hz 위는 로우패스로 자른다, Q 높은 밴드패스 금지
     · 엔벨로프는 0에서 시작해 정확히 0으로 끝난다
     · 트레몰로·기관단총 같은 연속 타격 금지 — 동작 하나에 소리 하나
   ===================================================================== */
(function (global) {
  'use strict';

  var ctx = null, master = null, muted = false, noise = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return ctx;
    }
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.95;
    master.connect(ctx.destination);
    return ctx;
  }

  /* 브라운 잡음 한 덩이 (부드러운 몸통) */
  function noiseBuf(sec) {
    var n = Math.floor(ctx.sampleRate * sec);
    var buf = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = buf.getChannelData(0), last = 0;
    for (var i = 0; i < n; i++) {
      var w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.2;
    }
    return buf;
  }

  function env(gainNode, t, atk, hold, rel, peak) {
    var g = gainNode.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(peak, t + atk);
    g.setValueAtTime(peak, t + atk + hold);
    g.exponentialRampToValueAtTime(0.0001, t + atk + hold + rel);
  }

  function lowpass(freq, q) {
    var f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    f.Q.value = q || 0.7;
    return f;
  }

  var Sfx = {
    unlock: function () { ensure(); },

    setMuted: function (m) { muted = !!m; },
    isMuted: function () { return muted; },

    /* 실끝을 집어 들 때 — 스르륵 지나가는 바람 */
    lift: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.01;
      var src = ctx.createBufferSource();
      src.buffer = noiseBuf(0.34);
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 0.6;
      bp.frequency.setValueAtTime(420, t);
      bp.frequency.linearRampToValueAtTime(760, t + 0.16);
      bp.frequency.linearRampToValueAtTime(330, t + 0.3);
      var g = ctx.createGain();
      env(g, t, 0.055, 0.05, 0.19, 0.07);
      src.connect(bp).connect(g).connect(master);
      src.start(t); src.stop(t + 0.36);
    },

    /* 구멍에 들어가는 나무 '톡' — 낮고 둥글게 */
    tok: function (strong) {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.005;
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(strong ? 236 : 208, t);
      o.frequency.exponentialRampToValueAtTime(strong ? 132 : 118, t + 0.1);
      var g = ctx.createGain();
      env(g, t, 0.012, 0.008, 0.12, strong ? 0.20 : 0.15);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.16);

      var n = ctx.createBufferSource();
      n.buffer = noiseBuf(0.09);
      var lp = lowpass(820, 0.8);
      var ng = ctx.createGain();
      env(ng, t, 0.014, 0.004, 0.05, 0.05);
      n.connect(lp).connect(ng).connect(master);
      n.start(t); n.stop(t + 0.11);
    },

    /* 실 한 가닥이 다 풀렸을 때 — 맑은 두 음 */
    freed: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.01;
      [1046.5, 1568.0].forEach(function (f, i) {
        var o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f;
        var g = ctx.createGain();
        env(g, t + i * 0.075, 0.045, 0.02, 0.42, 0.055);
        o.connect(g).connect(master);
        o.start(t + i * 0.075); o.stop(t + i * 0.075 + 0.5);
      });
    },

    /* 실이 풀려 사라질 때 — 사르르 감기는 숨소리 + 맑은 종소리 (가닥마다 살짝 늦게) */
    vanish: function (count) {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.01;
      var n = Math.max(1, Math.min(4, count || 1));

      /* 사라지는 결 — 낮게 자른 잡음이 아래로 내려간다. 50ms 부풀림 */
      var src = ctx.createBufferSource();
      src.buffer = noiseBuf(0.24);
      var lp = lowpass(900, 0.6);
      lp.frequency.setValueAtTime(880, t);
      lp.frequency.linearRampToValueAtTime(460, t + 0.2);
      var g = ctx.createGain();
      env(g, t, 0.05, 0.01, 0.16, 0.055);
      src.connect(lp).connect(g).connect(master);
      src.start(t); src.stop(t + 0.26);

      for (var i = 0; i < n; i++) {
        var at = t + i * 0.055;
        [1046.5, 1568.0].forEach(function (f, j) {
          var o = ctx.createOscillator();
          o.type = 'sine';
          o.frequency.value = f;
          var og = ctx.createGain();
          env(og, at + j * 0.07, 0.055, 0.015, 0.4, 0.06);
          o.connect(og).connect(master);
          o.start(at + j * 0.07); o.stop(at + j * 0.07 + 0.5);
        });
      }
    },

    /* 판을 다 풀었을 때 — 네 음 아르페지오 */
    clear: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.02;
      var notes = [784, 988, 1175, 1568];
      notes.forEach(function (f, i) {
        var o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        var lp = lowpass(2600, 0.5);
        var g = ctx.createGain();
        env(g, t + i * 0.11, 0.05, 0.05, 0.6, 0.075);
        o.connect(lp).connect(g).connect(master);
        o.start(t + i * 0.11); o.stop(t + i * 0.11 + 0.75);
      });
    },

    /* 되돌리기 · 다시하기 — 낮게 굴러가는 소리 */
    soft: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.01;
      var src = ctx.createBufferSource();
      src.buffer = noiseBuf(0.3);
      var lp = lowpass(560, 0.6);
      var g = ctx.createGain();
      env(g, t, 0.06, 0.03, 0.18, 0.06);
      src.connect(lp).connect(g).connect(master);
      src.start(t); src.stop(t + 0.32);
    },

    /* 힌트 — 은은한 두 음 */
    hint: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.01;
      [880, 1320].forEach(function (f, i) {
        var o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f;
        var g = ctx.createGain();
        env(g, t + i * 0.06, 0.05, 0.01, 0.3, 0.04);
        o.connect(g).connect(master);
        o.start(t + i * 0.06); o.stop(t + i * 0.06 + 0.36);
      });
    }
  };

  global.TUSfx = Sfx;
})(window);
