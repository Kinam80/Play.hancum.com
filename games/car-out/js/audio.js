/* =====================================================================
   CAR OUT — 주차장 탈출 · 효과음 (audio.js)
   ---------------------------------------------------------------------
   경적('빵'), 출발하는 엔진('부르릉'), 부딪힘('툭'), 탈출을 다 했을 때의
   아르페지오를 WebAudio 로 만든다. 샘플 파일을 쓰지 않으므로 받을 것도,
   라이선스도 없다.

   소리 규칙 (notes/play-hancum-error-notes.md)
     · 시작은 35ms 이상 부드럽게 부풀린다 — '탕' 하고 튀는 소리 금지
     · 700~900Hz 위는 로우패스로 자른다, Q 높은 밴드패스 금지
     · 엔벨로프는 0에서 시작해 정확히 0으로 끝난다
     · 동작 하나에 소리 하나 — 연속 타격 금지
   ===================================================================== */
(function (global) {
  'use strict';

  var ctx = null, master = null, muted = false;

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

  /* 브라운 잡음 한 덩이 — 부드러운 몸통 */
  function noiseBuf(sec) {
    var n = Math.floor(ctx.sampleRate * sec);
    var buf = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = buf.getChannelData(0), last = 0, i, w;
    for (i = 0; i < n; i++) {
      w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.0;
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

  function hornPulse(t, peak) {
    /* 두 음을 겹친 둥근 경적 — 392Hz(솔) + 494Hz(시) */
    var freqs = [392, 494];
    for (var i = 0; i < freqs.length; i++) {
      var o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freqs[i] * 1.01, t);
      o.frequency.linearRampToValueAtTime(freqs[i], t + 0.05);
      var lp = lowpass(1500, 0.6);
      var g = ctx.createGain();
      env(g, t, 0.04, 0.05, 0.13, peak * (i ? 0.62 : 0.9));
      o.connect(lp).connect(g).connect(master);
      o.start(t); o.stop(t + 0.26);
    }
  }

  var Sfx = {
    unlock: function () { ensure(); },
    setMuted: function (m) { muted = !!m; },
    isMuted: function () { return muted; },

    /* 차가 나갈 때의 짧은 경적 — '빵' 한 번, 부드럽게 */
    honk: function (again) {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.01;
      hornPulse(t, 0.075);
      if (again) hornPulse(t + 0.17, 0.05);
    },

    /* 출발하는 엔진 — 낮게 부르릉 올라가는 소리 */
    engine: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.02;
      var o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(72, t);
      o.frequency.linearRampToValueAtTime(96, t + 0.1);
      o.frequency.linearRampToValueAtTime(142, t + 0.34);
      var lp = lowpass(620, 0.8);
      var g = ctx.createGain();
      env(g, t, 0.08, 0.1, 0.3, 0.055);
      o.connect(lp).connect(g).connect(master);
      o.start(t); o.stop(t + 0.5);

      var n = ctx.createBufferSource();
      n.buffer = noiseBuf(0.5);
      var lp2 = lowpass(760, 0.6);
      lp2.frequency.setValueAtTime(520, t);
      lp2.frequency.linearRampToValueAtTime(900, t + 0.3);
      var ng = ctx.createGain();
      env(ng, t, 0.09, 0.06, 0.26, 0.032);
      n.connect(lp2).connect(ng).connect(master);
      n.start(t); n.stop(t + 0.54);
    },

    /* 부딪힘 — 낮고 둔탁한 '툭', 뾰족하지 않게 */
    bump: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.005;
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(132, t);
      o.frequency.exponentialRampToValueAtTime(64, t + 0.13);
      var g = ctx.createGain();
      env(g, t, 0.035, 0.01, 0.15, 0.17);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.22);

      var n = ctx.createBufferSource();
      n.buffer = noiseBuf(0.16);
      var lp = lowpass(620, 0.7);
      var ng = ctx.createGain();
      env(ng, t, 0.03, 0.005, 0.09, 0.05);
      n.connect(lp).connect(ng).connect(master);
      n.start(t); n.stop(t + 0.18);
    },

    /* 주차장을 다 비웠을 때 — 네 음 아르페지오 */
    clear: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.02;
      var notes = [659.3, 830.6, 987.8, 1318.5];
      for (var i = 0; i < notes.length; i++) {
        var o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = notes[i];
        var lp = lowpass(2600, 0.5);
        var g = ctx.createGain();
        env(g, t + i * 0.1, 0.05, 0.05, 0.6, 0.07);
        o.connect(lp).connect(g).connect(master);
        o.start(t + i * 0.1); o.stop(t + i * 0.1 + 0.75);
      }
    },

    /* 되돌리기 · 다시하기 — 낮게 굴러가는 소리 */
    soft: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.01;
      var src = ctx.createBufferSource();
      src.buffer = noiseBuf(0.3);
      var lp = lowpass(560, 0.6);
      var g = ctx.createGain();
      env(g, t, 0.06, 0.03, 0.18, 0.055);
      src.connect(lp).connect(g).connect(master);
      src.start(t); src.stop(t + 0.32);
    },

    /* 힌트 — 은은한 두 음 */
    hint: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.01;
      var fr = [880, 1318.5];
      for (var i = 0; i < fr.length; i++) {
        var o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = fr[i];
        var g = ctx.createGain();
        env(g, t + i * 0.06, 0.05, 0.01, 0.3, 0.04);
        o.connect(g).connect(master);
        o.start(t + i * 0.06); o.stop(t + i * 0.06 + 0.38);
      }
    }
  };

  global.COSfx = Sfx;
})(window);
