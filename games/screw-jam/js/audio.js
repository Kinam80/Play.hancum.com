/* =====================================================================
   SCREW JAM — 나사 풀기 퍼즐 · 효과음 (audio.js)
   ---------------------------------------------------------------------
   나사를 드릴로 뽑는 '지지직', 상자에 꽂히는 '톡', 임시 구멍에 놓는
   '토둑', 판이 떨어지는 '쿵', 클리어 아르페지오를 WebAudio 로 만든다.
   샘플 파일을 쓰지 않으므로 받을 것도, 라이선스도 없다.

   소리 규칙 (notes/play-hancum-error-notes.md §3)
     · 시작은 35ms 이상 부드럽게 부풀린다 — '탕' 하고 튀는 소리 금지
     · 700~900Hz 위는 로우패스로 자른다, Q 높은 밴드패스 금지
     · 엔벨로프는 0에서 시작해 정확히 0으로 끝난다
     · 기관단총 같은 연속 타격 금지 — 동작 하나에 소리 하나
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
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    return ctx;
  }

  /* 브라운 잡음 — 몸통이 부드럽다 */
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

  function lowpass(freq, q) {
    var f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    f.Q.value = q || 0.6;
    return f;
  }

  /* 0 → peak → 0 (양끝이 정확히 0) */
  function swell(gainNode, t, atk, hold, rel, peak) {
    var g = gainNode.gain;
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(peak, t + atk);
    g.setValueAtTime(peak, t + atk + hold);
    g.linearRampToValueAtTime(0, t + atk + hold + rel);
  }

  function tone(freq, t, atk, len, peak, type, freqTo) {
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (freqTo) o.frequency.exponentialRampToValueAtTime(freqTo, t + atk + len);
    swell(g, t, atk, len * 0.45, len * 0.55, peak);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + atk + len + 0.06);
  }

  var Sfx = {
    unlock: function () { ensure(); },
    setMuted: function (m) { muted = !!m; },
    isMuted: function () { return muted; },

    /* 나사를 뽑는다 — 드릴이 짧게 지지직 (낮은 로우패스 + 느린 트레몰로) */
    drill: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.01;
      var src = ctx.createBufferSource();
      src.buffer = noiseBuf(0.3);
      var lp = lowpass(880, 0.7);
      var g = ctx.createGain();
      var trem = ctx.createOscillator();
      var tremGain = ctx.createGain();
      trem.type = 'sine';
      trem.frequency.value = 5.4;
      tremGain.gain.value = 0.02;
      trem.connect(tremGain);
      tremGain.connect(g.gain);
      swell(g, t, 0.04, 0.09, 0.12, 0.15);
      src.connect(lp);
      lp.connect(g);
      g.connect(master);
      src.start(t);
      src.stop(t + 0.3);
      trem.start(t);
      trem.stop(t + 0.3);
      /* 금속이 살짝 울리는 몸통 */
      tone(430, t + 0.02, 0.045, 0.1, 0.035, 'triangle', 360);
    },

    /* 상자에 꽂힌다 — 부드러운 '톡' */
    seat: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.005;
      tone(640, t, 0.038, 0.09, 0.1, 'sine', 520);
      tone(960, t + 0.006, 0.042, 0.06, 0.03, 'sine');
    },

    /* 임시 구멍에 놓는다 — 조금 낮은 '토둑' */
    park: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.005;
      tone(380, t, 0.04, 0.11, 0.11, 'sine', 300);
    },

    /* 판이 떨어진다 — 낮게 가라앉는 '쿵' */
    fall: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.01;
      tone(170, t, 0.05, 0.26, 0.16, 'sine', 92);
      var src = ctx.createBufferSource();
      src.buffer = noiseBuf(0.4);
      var lp = lowpass(420, 0.5);
      var g = ctx.createGain();
      swell(g, t, 0.06, 0.1, 0.2, 0.08);
      src.connect(lp);
      lp.connect(g);
      g.connect(master);
      src.start(t);
      src.stop(t + 0.4);
    },

    /* 임시 구멍에서 상자로 저절로 올라간다 — 사르르 */
    lift: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.005;
      tone(520, t, 0.045, 0.12, 0.07, 'sine', 720);
    },

    /* 누를 수 없을 때 — 아주 짧은 '틱' */
    block: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.005;
      tone(220, t, 0.04, 0.05, 0.07, 'sine', 180);
    },

    /* 판을 다 풀었다 — 아르페지오 종소리 */
    win: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.02;
      var notes = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) {
        tone(notes[i], t + i * 0.1, 0.05, 0.3, 0.09, 'sine');
        tone(notes[i] * 2, t + i * 0.1 + 0.01, 0.05, 0.14, 0.022, 'sine');
      }
    },

    /* 막혔다 — 낮게 두 음 내려앉는 소리 */
    fail: function () {
      if (muted || !ensure()) return;
      var t = ctx.currentTime + 0.02;
      tone(392, t, 0.06, 0.22, 0.1, 'sine', 370);
      tone(311, t + 0.16, 0.06, 0.3, 0.09, 'sine', 290);
    }
  };

  global.SJSfx = Sfx;
})(window);
