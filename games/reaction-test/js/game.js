/* =====================================================================
   반응속도 테스트 (/games/reaction-test/) — 화면 · 측정 · 사운드 · 결과 카드
   ---------------------------------------------------------------------
   · 대기: crypto 난수 1500~4500ms
   · 측정 시작: 초록 화면을 그리는 requestAnimationFrame 시점의 performance.now()
   · 입력: click 이 아닌 pointerdown 첫 터치 순간
   · 100ms 미만 = 부정 출발(재시도) · 2000ms 초과 = 이탈(평균 제외·재시도)
   ===================================================================== */
(function () {
  'use strict';

  var RE = window.ReactionEngine;
  var STORE_KEY = 'ph.reaction.v1';
  var SHARE_URL = 'https://play.hancum.com/games/reaction-test/';

  function $(id) { return document.getElementById(id); }

  var app = $('app');
  var screenHome = $('screenHome'), screenPlay = $('screenPlay');
  var resultOverlay = $('resultOverlay');
  var modePill = $('modePill');
  var hudProg = $('hudProg'), hudAvg = $('hudAvg'), hudThird = $('hudThird'), hudThirdLbl = $('hudThirdLbl');
  var progDots = $('progDots');
  var pad = $('pad'), padIco = $('padIco'), padTitle = $('padTitle'), padSub = $('padSub');
  var padBig = $('padBig'), padTrapBar = $('padTrapBar'), padTrapFill = $('padTrapFill');
  var feedback = $('feedback');
  var toastEl = $('toast');

  /* ------------------------------------------------------------ 저장 */
  function defaultStore() {
    return { bestAvg: { basic: 0, speed: 0, endurance: 0, traffic: 0 }, bestSingle: 0, muted: false, plays: 0, lastMode: 'basic' };
  }
  function loadStore() {
    var d = defaultStore();
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (s && typeof s === 'object') {
        if (s.bestAvg) for (var k in d.bestAvg) if (typeof s.bestAvg[k] === 'number') d.bestAvg[k] = s.bestAvg[k];
        if (typeof s.bestSingle === 'number') d.bestSingle = s.bestSingle;
        d.muted = !!s.muted; d.plays = s.plays || 0; d.lastMode = s.lastMode || 'basic';
      }
    } catch (e) {}
    return d;
  }
  function saveStore() { try { localStorage.setItem(STORE_KEY, JSON.stringify(S.store)); } catch (e) {} }

  var S = {
    screen: 'home', mode: null, seq: [], round: 0, state: 'idle', roundList: [], samples: [],
    falseStreak: 0, session: 0,
    waitTimer: null, goTimer: null, trapTimer: null, advanceTimer: null, rafId: 0,
    goAt: 0, goPending: false, trapColor: null, trapShownAt: 0, lastResult: null,
    store: loadStore()
  };

  /* ------------------------------------------------------------ 사운드 (Web Audio 합성) */
  var AudioFX = (function () {
    var ctx = null;
    function ac() {
      if (!ctx) {
        var C = window.AudioContext || window.webkitAudioContext;
        if (!C) return null;
        try { ctx = new C(); } catch (e) { return null; }
      }
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      return ctx;
    }
    function tone(freq, at, dur, type, vol, slideTo) {
      if (S.store.muted) return;
      var c = ac(); if (!c) return;
      var t0 = c.currentTime + (at || 0);
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(c.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    }
    return {
      go: function () { tone(880, 0, 0.07, 'triangle', 0.16); },
      trap: function () { tone(466, 0, 0.09, 'triangle', 0.14); tone(415, 0.06, 0.1, 'triangle', 0.12); },
      hit: function () { tone(988, 0, 0.1, 'triangle', 0.16); tone(1319, 0.07, 0.22, 'sine', 0.14); },
      trapPass: function () { tone(659, 0, 0.1, 'triangle', 0.14); tone(988, 0.08, 0.2, 'sine', 0.12); },
      buzzer: function () { tone(160, 0, 0.22, 'sawtooth', 0.08, 110); tone(120, 0.16, 0.24, 'square', 0.06); },
      slow: function () { tone(392, 0, 0.14, 'triangle', 0.10, 294); tone(294, 0.13, 0.2, 'triangle', 0.09); },
      finish: function () {
        var notes = [523, 659, 784, 1047];
        for (var i = 0; i < notes.length; i++) tone(notes[i], i * 0.1, i === notes.length - 1 ? 0.36 : 0.16, 'triangle', 0.14);
      }
    };
  })();

  /* ------------------------------------------------------------ 공통 UI */
  var toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 1900);
  }
  function showScreen(name) {
    S.screen = name;
    app.setAttribute('data-screen', name);
    screenHome.hidden = name !== 'home';
    screenPlay.hidden = name !== 'play';
    if (name === 'home') refreshHome();
  }
  function updateMuteButtons() {
    var m = !!S.store.muted;
    ['btnMuteHome', 'btnMutePlay'].forEach(function (id) {
      var b = $(id); if (!b) return;
      b.textContent = m ? '🔇' : '🔊';
      b.setAttribute('aria-pressed', m ? 'false' : 'true');
    });
  }
  function refreshHome() {
    var names = { basic: 'Basic', speed: 'Speed', endurance: 'Endurance', traffic: 'Traffic' };
    for (var m in names) {
      var el = $('best' + names[m]); if (!el) continue;
      var b = S.store.bestAvg[m] || 0;
      el.textContent = b > 0 ? (m === 'traffic' ? '최고 평균 ' + b + 'ms' : '최고 평균 ' + b + 'ms') : '아직 기록 없음';
    }
    updateMuteButtons();
  }

  /* ------------------------------------------------------------ 타이머 정리 */
  function clearTimers() {
    if (S.waitTimer) { clearTimeout(S.waitTimer); S.waitTimer = null; }
    if (S.goTimer) { clearTimeout(S.goTimer); S.goTimer = null; }
    if (S.trapTimer) { clearTimeout(S.trapTimer); S.trapTimer = null; }
    if (S.advanceTimer) { clearTimeout(S.advanceTimer); S.advanceTimer = null; }
    if (S.rafId) { cancelAnimationFrame(S.rafId); S.rafId = 0; }
  }
  function advance(fn, ms) {
    if (S.advanceTimer) clearTimeout(S.advanceTimer);
    var sess = S.session;
    S.advanceTimer = setTimeout(function () {
      S.advanceTimer = null;
      if (sess === S.session) fn();
    }, ms);
  }

  /* ------------------------------------------------------------ 측정 판 그리기 */
  function setPad(cls, ico, title, sub, opts) {
    opts = opts || {};
    pad.className = 'pad ' + cls;
    padIco.textContent = ico || '';
    padIco.hidden = !!opts.noIco;
    padTitle.textContent = title || '';
    padSub.textContent = sub || '';
    padSub.hidden = !sub;
    padBig.hidden = !opts.big;
    if (opts.big) padBig.innerHTML = opts.big;
    padTrapBar.hidden = !opts.trapbar;
    if (opts.trapbar) {
      padTrapFill.style.animation = 'none';
      void padTrapFill.offsetWidth;
      padTrapFill.style.animation = 'trapDrain ' + (RE.TRAP_HOLD / 1000) + 's linear forwards';
    }
  }
  function setFeedback(msg, cls) {
    feedback.textContent = msg || '';
    feedback.className = 'feedback' + (cls ? ' ' + cls : '');
  }

  function cryptoRandInt(n) {
    try {
      var a = new Uint32Array(1);
      crypto.getRandomValues(a);
      return a[0] % n;
    } catch (e) { return Math.floor(Math.random() * n); }
  }

  /* ------------------------------------------------------------ 게임 시작 */
  function startMode(mode) {
    if (!RE.MODES[mode]) return;
    var cfg = RE.MODES[mode];
    S.session++;
    clearTimers();
    S.mode = mode;
    S.round = 0; S.roundList = []; S.samples = []; S.falseStreak = 0;
    S.lastResult = null;
    S.seq = cfg.traps ? RE.buildTrafficSequence(function (n) { return cryptoRandInt(n); }, cfg.rounds)
                      : (function () { var a = []; for (var i = 0; i < cfg.rounds; i++) a.push('green'); return a; })();
    resultOverlay.hidden = true;
    modePill.textContent = cfg.name;
    hudThirdLbl.textContent = cfg.traps ? '함정 성공' : '최고';
    showScreen('play');
    updateHud();
    buildDots();
    padReady();
    setFeedback('준비됐으면 측정 판을 탭하세요', '');
  }

  function padReady() {
    S.state = 'ready';
    S.trapColor = null;
    setPad('is-ready', '👆', '탭해서 시작', '화면이 초록색이 되면 바로 탭!');
  }

  function updateHud() {
    var total = S.seq.length || RE.MODES[S.mode].rounds;
    var cur = Math.min(S.round + 1, total);
    hudProg.textContent = cur + '/' + total;
    var ms = S.samples.map(function (s) { return s.ms; });
    var st = RE.stats(ms);
    hudAvg.textContent = st.n ? Math.round(st.mean) + 'ms' : '—';
    if (RE.MODES[S.mode].traps) {
      var trapsSeen = S.roundList.filter(function (r) { return r.trap; });
      var ok = trapsSeen.filter(function (r) { return r.ok; }).length;
      hudThird.textContent = trapsSeen.length ? ok + '/' + trapsSeen.length : '—';
    } else {
      hudThird.textContent = st.n ? Math.round(st.best) + 'ms' : '—';
    }
  }

  function buildDots() {
    progDots.innerHTML = '';
    var total = S.seq.length;
    for (var i = 0; i < total; i++) {
      var d = document.createElement('span');
      d.className = 'pdot';
      if (i < S.roundList.length) {
        var r = S.roundList[i];
        d.className += r.trap ? (r.ok ? ' trapok' : ' miss') : (r.ok ? ' done' : ' miss');
      } else if (i === S.round) {
        d.className += ' cur';
      }
      progDots.appendChild(d);
    }
  }

  /* ------------------------------------------------------------ 라운드 진행 */
  function onPadDown(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (S.screen !== 'play') return;
    if (S.state === 'ready') { beginWait(); return; }
    if (S.state === 'wait' || S.state === 'go-pending') { falseStart(); return; }
    if (S.state === 'go') { onGoTap(); return; }
    if (S.state === 'trap') { onTrapTap(); return; }
    // hit · false · slow · result 상태에서는 무시
  }

  function beginWait() {
    if (S.state !== 'ready') return;
    clearTimers();
    S.state = 'wait';
    var cfg = RE.MODES[S.mode];
    setPad('is-wait', '⏳', '기다리세요…', cfg.traps ? '초록불만 탭! 노랑·파랑은 참아요' : '초록색이 되면 바로 탭!');
    setFeedback('기다리세요… 초록색을 노려 보세요', '');
    var delay = RE.waitMs();
    S.waitDelay = delay;
    S.waitTimer = setTimeout(fireSignal, delay);
  }

  function fireSignal() {
    S.waitTimer = null;
    if (S.state !== 'wait') return;
    var sig = S.seq[S.round] || 'green';
    if (sig === 'green') {
      // 화면을 먼저 바꾸고, 실제로 그려지는 rAF 프레임 시점을 측정 시작으로 기록
      S.state = 'go-pending';
      setPad('is-go', '⚡', '지금 탭!', '바로 탭하세요!');
      setFeedback('지금!', 'ok');
      AudioFX.go();
      S.rafId = requestAnimationFrame(function () {
        S.rafId = 0;
        if (S.state !== 'go-pending') return;
        S.goAt = performance.now();
        S.state = 'go';
        S.goTimer = setTimeout(onGoMissed, RE.GO_TIMEOUT);
      });
    } else {
      S.state = 'trap';
      S.trapColor = sig;
      S.trapShownAt = performance.now();
      var info = RE.TRAP_COLORS[sig];
      setPad(sig === 'yellow' ? 'is-trap-yellow' : 'is-trap-blue', info.icon, '함정 신호!', info.name + ' — 1.2초 동안 누르지 말고 참으세요', { trapbar: true });
      setFeedback('누르지 말고 참으세요!', 'warn');
      AudioFX.trap();
      S.trapTimer = setTimeout(onTrapHeld, RE.TRAP_HOLD);
    }
  }

  function onGoTap() {
    if (S.state !== 'go') return;
    var elapsed = performance.now() - S.goAt;
    if (S.goTimer) { clearTimeout(S.goTimer); S.goTimer = null; }
    var cls = RE.classify(elapsed);
    if (cls === 'false') { falseStart(); return; }
    if (cls === 'slow') { slowRetry(elapsed); return; }
    onValidHit(elapsed);
  }

  function onGoMissed() {
    S.goTimer = null;
    if (S.state !== 'go') return;
    slowRetry(null);
  }

  function onValidHit(ms) {
    clearTimers();
    S.state = 'hit';
    S.falseStreak = 0;
    var r = { kind: 'green', trap: false, ok: true, ms: ms };
    S.roundList.push(r);
    S.samples.push({ round: S.round + 1, ms: ms });
    var g = RE.grade(ms);
    setPad('is-hit', '', g ? g.icon + ' ' + g.name : '측정 완료',
      RE.compareText(ms), { noIco: true, big: Math.round(ms) + '<small>ms</small>' });
    setFeedback('+' + Math.round(ms) + 'ms' + (g ? ' · ' + g.icon + ' ' + g.name + ' (' + g.desc + ')' : ''), 'ok');
    AudioFX.hit();
    updateHud(); buildDots();
    advance(nextRound, 1150);
  }

  function falseStart() {
    clearTimers();
    S.state = 'false';
    S.falseStreak++;
    setPad('is-false', '😅', '너무 빨랐어요!', '부정 출발 — 이 회차를 다시 잴게요');
    AudioFX.buzzer();
    if (S.falseStreak >= 3) {
      setFeedback('연속 3회 부정 출발! 숨을 고르고 차분히 기다려 보세요', 'bad');
    } else {
      setFeedback('너무 빨랐어요! 부정 출발 — 다시 시도해요 (' + S.falseStreak + '/3)', 'bad');
    }
    advance(function () { if (S.state === 'false') padReady(); }, 1100);
  }

  function slowRetry(elapsed) {
    clearTimers();
    S.state = 'slow';
    setPad('is-slow', '🐢', '너무 늦었어요', '2000ms가 넘어 평균에서 빼고 이 회차를 다시 잴게요');
    AudioFX.slow();
    if (elapsed == null) setFeedback('놓쳤어요! 이번 회차는 다시 잴게요', 'warn');
    else setFeedback(Math.round(elapsed) + 'ms — 2000ms를 넘어 이번 회차는 다시 재요', 'warn');
    advance(function () { if (S.state === 'slow') padReady(); }, 1200);
  }

  function onTrapTap() {
    if (S.state !== 'trap') return;
    if (S.trapTimer) { clearTimeout(S.trapTimer); S.trapTimer = null; }
    var elapsed = performance.now() - S.trapShownAt;
    var tr = RE.trapResult(elapsed);
    if (tr.ok) { onTrapHeld(); return; }
    clearTimers();
    S.state = 'false';
    S.roundList.push({ kind: S.trapColor, trap: true, ok: false });
    var info = RE.TRAP_COLORS[S.trapColor];
    setPad('is-false', '💥', '함정 신호에 눌렀어요!', info.name + '은 초록불이 아니에요 — 다음 회차엔 참아 봐요');
    setFeedback('함정 신호에 눌렀어요! 이 회차는 실패예요', 'bad');
    AudioFX.buzzer();
    updateHud(); buildDots();
    advance(nextRound, 1250);
  }

  function onTrapHeld() {
    if (S.state !== 'trap') return;
    if (S.trapTimer) { clearTimeout(S.trapTimer); S.trapTimer = null; }
    clearTimers();
    S.state = 'trap-ok';
    S.roundList.push({ kind: S.trapColor, trap: true, ok: true });
    var info = RE.TRAP_COLORS[S.trapColor];
    setPad('is-hit', '✅', '잘 참았어요!', info.name + ' 함정 넘기기 성공');
    setFeedback('잘 참았어요! 함정 신호를 넘겼어요', 'ok');
    AudioFX.trapPass();
    updateHud(); buildDots();
    advance(nextRound, 850);
  }

  function nextRound() {
    if (S.screen !== 'play') return;
    S.round++;
    if (S.round >= S.seq.length) { finish(); return; }
    padReady();
    updateHud(); buildDots();
    setFeedback('측정 판을 탭하면 다음 회차가 시작돼요', '');
  }

  /* ------------------------------------------------------------ 결과 */
  function finish() {
    clearTimers();
    S.state = 'result';
    var cfg = RE.MODES[S.mode];
    var msList = S.samples.map(function (s) { return s.ms; });
    var st = RE.stats(msList);
    var traps = S.roundList.filter(function (r) { return r.trap; });
    var trapOk = traps.filter(function (r) { return r.ok; }).length;
    var trapTotal = traps.length;
    var g = st.n ? RE.grade(st.mean) : null;

    var prevAvg = S.store.bestAvg[S.mode] || 0;
    var newAvg = st.n && (prevAvg === 0 || st.mean < prevAvg);
    if (newAvg) S.store.bestAvg[S.mode] = Math.round(st.mean);
    var prevSingle = S.store.bestSingle || 0;
    var newSingle = st.n && st.best != null && (prevSingle === 0 || st.best < prevSingle);
    if (newSingle) S.store.bestSingle = Math.round(st.best);
    S.store.plays = (S.store.plays || 0) + 1;
    S.store.lastMode = S.mode;
    saveStore();

    var res = {
      mode: S.mode, modeName: cfg.name, avg: st.mean, median: st.median, best: st.best, stdev: st.stdev,
      grade: g, trapOk: trapOk, trapTotal: trapTotal, newAvg: !!newAvg, newSingle: !!newSingle,
      samples: S.roundList.slice(), dateStr: RE.kstDateStr ? RE.kstDateStr() : ''
    };
    S.lastResult = res; S.lastStats = st;
    renderResult(res);
    resultOverlay.hidden = false;
    AudioFX.finish();

    // 🏆 랭킹 (ranking.js) — reaction-test · 평균 반응속도 ms (빠를수록 좋다)
    try {
      if (window.PlayRanking && res.avg != null && isFinite(res.avg) && res.avg > 0) {
        PlayRanking.result('reaction-test', Math.round(res.avg), { into: document.querySelector('#resultOverlay .result-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }

  function renderResult(res) {
    var cfg = RE.MODES[res.mode];
    $('resEmoji').textContent = res.grade ? res.grade.icon : '🚦';
    $('resTitle').textContent = res.grade ? res.grade.name + '형!' : '신호등 도전 완료!';
    $('resSub').textContent = cfg.icon + ' ' + cfg.name + ' · ' + cfg.rounds + '회 측정';
    $('resAvg').textContent = res.avg != null ? Math.round(res.avg) : '—';
    var rg = $('resGrade');
    if (res.grade) {
      rg.textContent = res.grade.icon + ' ' + res.grade.name + ' · ' + res.grade.desc;
      rg.style.color = res.grade.color; rg.style.background = res.grade.soft; rg.style.borderColor = res.grade.color + '55';
      rg.hidden = false;
    } else { rg.hidden = true; }
    $('resCompare').textContent = res.avg != null ? RE.compareText(res.avg) + ' (중앙값 273ms)' : '';
    $('resMedian').textContent = res.median != null ? Math.round(res.median) + 'ms' : '—';
    $('resBestOne').textContent = res.best != null ? Math.round(res.best) + 'ms' : '—';
    if (cfg.traps) {
      $('resThirdLbl').textContent = '함정 신호 성공';
      $('resThird').textContent = res.trapOk + '/' + res.trapTotal;
    } else {
      $('resThirdLbl').textContent = '편차';
      $('resThird').textContent = res.stdev != null ? Math.round(res.stdev) + 'ms' : '—';
    }

    // 회차별 막대 그래프
    var bars = $('resBars');
    bars.innerHTML = '';
    var vals = res.samples.filter(function (s) { return !s.trap && s.ok; }).map(function (s) { return s.ms; });
    var scale = Math.max(400, vals.length ? Math.max.apply(null, vals) : 400);
    res.samples.forEach(function (s, i) {
      var col = document.createElement('div'); col.className = 'bar-col';
      var v = document.createElement('span'); v.className = 'bar-val';
      var track = document.createElement('div'); track.className = 'bar-track';
      var bar = document.createElement('div'); bar.className = 'bar';
      var idx = document.createElement('span'); idx.className = 'bar-idx'; idx.textContent = String(i + 1);
      if (s.trap) {
        v.textContent = s.ok ? '✓' : '✗';
        bar.style.height = s.ok ? '82%' : '40%';
        bar.style.background = s.kind === 'yellow' ? '#f2b705' : '#3f7be0';
        bar.style.opacity = s.ok ? '0.95' : '0.45';
      } else {
        var gg = RE.grade(s.ms) || { color: '#3f7be0' };
        v.textContent = Math.round(s.ms);
        bar.style.height = Math.max(8, Math.min(100, s.ms / scale * 100)) + '%';
        bar.style.background = gg.color;
      }
      track.appendChild(bar);
      col.appendChild(v); col.appendChild(track); col.appendChild(idx);
      bars.appendChild(col);
    });

    // 5등급 표
    var gt = $('gradeTable');
    gt.innerHTML = '';
    RE.GRADES.forEach(function (gr) {
      var row = document.createElement('div');
      row.className = 'gt-row' + (res.grade && res.grade.key === gr.key ? ' on' : '');
      if (res.grade && res.grade.key === gr.key) { row.style.color = gr.color; row.style.background = gr.soft; }
      row.innerHTML = '<span class="gt-l">' + gr.icon + ' ' + gr.name + '</span><span class="gt-r">' + gr.desc + '</span>';
      gt.appendChild(row);
    });

    var bestTxt = '최고 평균 <b>' + (S.store.bestAvg[res.mode] || '—') + 'ms</b> · 최고 단발 <b>' + (S.store.bestSingle || '—') + 'ms</b>';
    if (res.newAvg) bestTxt = '🎉 최고 평균 신기록! ' + bestTxt;
    else if (res.newSingle) bestTxt = '🎉 최고 단발 신기록! ' + bestTxt;
    $('resBest').innerHTML = bestTxt;
    $('btnRetry').textContent = '다시 하기';
  }

  /* ------------------------------------------------------------ 공유 · PNG 카드 */
  function copyShare() {
    var r = S.lastResult; if (!r) return;
    var txt = RE.buildShareText(r);
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        toast(ok ? '도전장 문구를 복사했어요' : '복사하지 못했어요');
      } catch (e) { toast('복사하지 못했어요'); }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function () { toast('도전장 문구를 복사했어요'); }, fallback);
      } else fallback();
    } catch (e) { fallback(); }
  }

  function drawResultCard(res) {
    var W = 720, H = 1040;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var x = c.getContext('2d');
    function roundRect(ctx, rx, ry, rw, rh, rad) {
      ctx.beginPath();
      ctx.moveTo(rx + rad, ry);
      ctx.arcTo(rx + rw, ry, rx + rw, ry + rh, rad);
      ctx.arcTo(rx + rw, ry + rh, rx, ry + rh, rad);
      ctx.arcTo(rx, ry + rh, rx, ry, rad);
      ctx.arcTo(rx, ry, rx + rw, ry, rad);
      ctx.closePath();
    }
    function text(str, px, py, size, color, weight, align) {
      x.fillStyle = color;
      x.font = (weight || 800) + ' ' + size + 'px "Pretendard","Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR","Malgun Gothic",sans-serif';
      x.textAlign = align || 'center';
      x.textBaseline = 'middle';
      x.fillText(str, px, py);
    }
    var grad = x.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#ffffff'); grad.addColorStop(1, '#e6effc');
    x.fillStyle = grad; x.fillRect(0, 0, W, H);

    // 머리띠
    x.fillStyle = '#263650'; x.fillRect(0, 0, W, 150);
    text('반응속도 테스트', W / 2, 66, 46, '#ffffff', 900);
    text(RE.MODES[res.mode].icon + ' ' + RE.MODES[res.mode].name + ' · ' + (res.dateStr || ''), W / 2, 114, 24, '#a9c4f5', 800);

    // 큰 평균
    text(res.avg != null ? String(Math.round(res.avg)) : '—', W / 2 - 26, 268, 148, '#2a5cc2', 900);
    text('ms', W / 2 + 116, 300, 40, '#2a5cc2', 900, 'left');
    text('평균 반응속도', W / 2, 362, 26, '#5c6d8a', 800);

    // 등급 알약
    if (res.grade) {
      x.fillStyle = res.grade.soft;
      roundRect(x, W / 2 - 170, 396, 340, 62, 31); x.fill();
      x.strokeStyle = res.grade.color; x.lineWidth = 3; x.stroke();
      text(res.grade.icon + ' ' + res.grade.name + ' (' + res.grade.desc + ')', W / 2, 428, 28, res.grade.color, 900);
    }

    // 통계 상자 3개
    var boxes = [
      ['중앙값', res.median != null ? Math.round(res.median) + 'ms' : '—'],
      ['최고 단발', res.best != null ? Math.round(res.best) + 'ms' : '—'],
      RE.MODES[res.mode].traps ? ['함정 신호 성공', res.trapOk + '/' + res.trapTotal] : ['편차', res.stdev != null ? Math.round(res.stdev) + 'ms' : '—']
    ];
    for (var i = 0; i < 3; i++) {
      var bx = 40 + i * 220, by = 486, bw = 200, bh = 90;
      x.fillStyle = '#ffffff'; roundRect(x, bx, by, bw, bh, 18); x.fill();
      x.strokeStyle = '#d5e0f3'; x.lineWidth = 2; x.stroke();
      text(boxes[i][0], bx + bw / 2, by + 28, 20, '#93a1b8', 800);
      text(boxes[i][1], bx + bw / 2, by + 62, 30, '#1f3050', 900);
    }

    // 막대 그래프
    var gx = 40, gy = 596, gw = 640, gh = 150;
    x.fillStyle = '#ffffff'; roundRect(x, gx, gy, gw, gh, 18); x.fill();
    x.strokeStyle = '#d5e0f3'; x.lineWidth = 2; x.stroke();
    var vals = res.samples.filter(function (s) { return !s.trap && s.ok; }).map(function (s) { return s.ms; });
    var scale = Math.max(400, vals.length ? Math.max.apply(null, vals) : 400);
    var n = res.samples.length || 1;
    var slot = (gw - 32) / n;
    res.samples.forEach(function (s, k) {
      var cx = gx + 16 + slot * k + slot / 2;
      var bwid = Math.min(42, slot * 0.62);
      var hgt, colr, label;
      if (s.trap) {
        hgt = s.ok ? 78 : 36;
        colr = s.kind === 'yellow' ? '#f2b705' : '#3f7be0';
        label = s.ok ? '✓' : '✗';
      } else {
        var gg = RE.grade(s.ms) || { color: '#3f7be0' };
        hgt = Math.max(8, Math.min(104, s.ms / scale * 104));
        colr = gg.color; label = String(Math.round(s.ms));
      }
      x.fillStyle = colr;
      roundRect(x, cx - bwid / 2, gy + gh - 22 - hgt, bwid, hgt, 6); x.fill();
      text(label, cx, gy + gh - 34 - hgt, 16, '#5c6d8a', 900);
      text(String(k + 1), cx, gy + gh - 12, 15, '#93a1b8', 800);
    });

    // 비교 문구
    if (res.avg != null) text(RE.compareText(res.avg), W / 2, 786, 26, '#2a5cc2', 900);
    text('Human Benchmark 평균 284ms · 중앙값 273ms', W / 2, 824, 20, '#5c6d8a', 800);

    // 최고 기록
    text('최고 평균 ' + (S.store.bestAvg[res.mode] || '—') + 'ms · 최고 단발 ' + (S.store.bestSingle || '—') + 'ms', W / 2, 878, 22, '#5c6d8a', 800);

    // 안내 · 주소
    text('기기·터치 지연이 수십 ms 포함될 수 있는 재미용 기록입니다', W / 2, 946, 18, '#93a1b8', 700);
    text('play.hancum.com/games/reaction-test', W / 2, 992, 24, '#2a5cc2', 900);
    return c;
  }

  function downloadCard() {
    var r = S.lastResult; if (!r) return;
    try {
      var c = drawResultCard(r);
      var name = 'reaction-test-' + (r.dateStr || 'card').replace(/-/g, '') + '.png';
      if (c.toBlob) {
        c.toBlob(function (blob) {
          if (!blob) { toast('카드를 만들지 못했어요'); return; }
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a'); a.href = url; a.download = name;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
          toast('결과 카드 PNG를 저장했어요');
        }, 'image/png');
      } else {
        var a2 = document.createElement('a'); a2.href = c.toDataURL('image/png'); a2.download = name;
        document.body.appendChild(a2); a2.click(); a2.remove();
        toast('결과 카드 PNG를 저장했어요');
      }
    } catch (e) { toast('카드를 만들지 못했어요'); }
  }

  /* ------------------------------------------------------------ 이벤트 */
  document.querySelectorAll('.mode-btn').forEach(function (b) {
    b.addEventListener('click', function () { startMode(b.getAttribute('data-mode')); });
  });
  pad.addEventListener('pointerdown', onPadDown);
  pad.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPadDown(); }
  });
  $('btnQuit').addEventListener('click', function () {
    S.session++; clearTimers(); S.state = 'idle'; resultOverlay.hidden = true; showScreen('home');
  });
  $('btnShare').addEventListener('click', copyShare);
  $('btnCard').addEventListener('click', downloadCard);
  $('btnRetry').addEventListener('click', function () { resultOverlay.hidden = true; startMode(S.mode); });
  $('btnHome').addEventListener('click', function () { resultOverlay.hidden = true; showScreen('home'); });
  ['btnMuteHome', 'btnMutePlay'].forEach(function (id) {
    $(id).addEventListener('click', function () {
      S.store.muted = !S.store.muted; saveStore(); updateMuteButtons();
    });
  });

  // 탭 전환·백그라운드 이동 시 진행 중인 회차를 안전하게 취소
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) return;
    if (S.screen !== 'play') return;
    if (S.state === 'wait' || S.state === 'go-pending' || S.state === 'go' || S.state === 'trap') {
      clearTimers();
      padReady();
      setFeedback('화면을 벗어나서 회차를 취소했어요 — 다시 탭해서 시작하세요', 'warn');
    }
  });

  refreshHome();

  /* QA · 단위 점검용 훅 */
  window.__rt = {
    engine: RE,
    startMode: startMode,
    info: function () {
      return {
        screen: S.screen, mode: S.mode, round: S.round, total: S.seq.length, state: S.state, seq: S.seq.slice(),
        roundList: S.roundList.slice(), samples: S.samples.slice(), falseStreak: S.falseStreak,
        goAt: S.goAt, waitDelay: S.waitDelay || null,
        overlay: !resultOverlay.hidden, lastResult: S.lastResult, store: JSON.parse(JSON.stringify(S.store)),
        padClass: pad.className, padTitle: padTitle.textContent, feedback: feedback.textContent,
        hud: { prog: hudProg.textContent, avg: hudAvg.textContent, third: hudThird.textContent, thirdLbl: hudThirdLbl.textContent }
      };
    },
    forceSignal: function () {
      // QA 전용: 대기 타이머를 건너뛰고 바로 신호를 띄운다
      if (S.state === 'wait' && S.waitTimer) { clearTimeout(S.waitTimer); S.waitTimer = null; fireSignal(); }
      return S.state;
    },
    cardDataURL: function () { return S.lastResult ? drawResultCard(S.lastResult).toDataURL('image/png') : ''; }
  };
})();
