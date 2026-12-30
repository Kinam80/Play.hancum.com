/* =====================================================================
   골목 제기왕 — localStorage 래퍼 (시크릿 모드 등 차단 시 메모리로 자동 대체)
   키 접두사: hancum.jegi.v1.
   ===================================================================== */
(function (root) {
  'use strict';
  var PREFIX = 'hancum.jegi.v1.';
  var DEFAULTS = { sound: true, haptic: true, nickname: '' };
  var RANK_MAX = 5;
  var NICK_MAX = 8;

  function memStore() {
    var m = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); },
      removeItem: function (k) { delete m[k]; }
    };
  }
  function pick(kind) {
    try {
      var st = kind === 'session' ? root.sessionStorage : root.localStorage;
      if (!st) return { store: memStore(), persistent: false };
      var probe = PREFIX + '__probe';
      st.setItem(probe, '1');
      st.removeItem(probe);
      return { store: st, persistent: true };
    } catch (e) {
      return { store: memStore(), persistent: false };
    }
  }

  var local = pick('local');
  var session = pick('session');

  function readJson(store, key) {
    try {
      var v = store.getItem(key);
      if (v == null) return null;
      return JSON.parse(v);
    } catch (e) { return null; }
  }
  function writeJson(store, key, val) {
    try { store.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function kstDateStr(ts) {
    var d = ts ? new Date(ts) : new Date();
    var k = new Date(d.getTime() + 9 * 3600 * 1000);
    return k.getUTCFullYear() + '-' + pad2(k.getUTCMonth() + 1) + '-' + pad2(k.getUTCDate());
  }

  /* ---------- 설정 ---------- */
  function getSettings() {
    var s = readJson(local.store, PREFIX + 'settings');
    var out = { sound: DEFAULTS.sound, haptic: DEFAULTS.haptic, nickname: DEFAULTS.nickname };
    if (s && typeof s === 'object') {
      out.sound = s.sound !== false;
      out.haptic = s.haptic !== false;
      out.nickname = typeof s.nickname === 'string' ? s.nickname.slice(0, NICK_MAX) : '';
    }
    return out;
  }
  function setSettings(patch) {
    var cur = getSettings();
    if (patch && typeof patch === 'object') {
      if (typeof patch.sound === 'boolean') cur.sound = patch.sound;
      if (typeof patch.haptic === 'boolean') cur.haptic = patch.haptic;
      if (typeof patch.nickname === 'string') cur.nickname = patch.nickname.slice(0, NICK_MAX);
    }
    writeJson(local.store, PREFIX + 'settings', cur);
    return cur;
  }

  /* ---------- 최고 기록 ---------- */
  function getBest(mode) {
    var b = readJson(local.store, PREFIX + 'best.' + mode);
    if (!b || typeof b !== 'object') return null;
    if (mode === 'daily' && b.date !== kstDateStr()) return null;   /* 오늘 날짜 기록만 */
    if (typeof b.score !== 'number' || !isFinite(b.score)) return null;
    return b;
  }
  function better(a, b) {
    if (!b) return true;
    if (a.score !== b.score) return a.score > b.score;
    if (a.kicks !== b.kicks) return a.kicks > b.kicks;
    return a.maxCombo > b.maxCombo;
  }
  function saveBest(mode, rec) {
    var todayStr = kstDateStr();
    var prev = getBest(mode);
    var item = {
      score: rec.score, kicks: rec.kicks, maxCombo: rec.maxCombo,
      perfects: rec.perfects, misses: rec.misses, at: rec.at || Date.now()
    };
    if (mode === 'challenge') item.durationSec = rec.durationSec;
    if (mode === 'daily') {
      item.date = rec.date || todayStr;
      /* 오늘 날짜가 아닌 기록은 오늘의 제기 최고로 저장하지 않는다 */
      if (item.date !== todayStr) return { isNew: false, prev: prev, best: prev };
    }
    var isNew = better(item, prev);
    if (isNew) writeJson(local.store, PREFIX + 'best.' + mode, item);
    return { isNew: !!isNew, prev: prev, best: isNew ? item : prev };
  }

  /* ---------- 로컬 Top 5 ---------- */
  function getRank(mode) {
    var arr = readJson(local.store, PREFIX + 'rank.' + mode);
    if (!Array.isArray(arr)) return [];
    var todayStr = kstDateStr();
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (!it || typeof it.score !== 'number') continue;
      if (mode === 'daily' && kstDateStr(it.at || 0) !== todayStr) continue;
      out.push({
        score: it.score, kicks: it.kicks || 0, maxCombo: it.maxCombo || 0,
        at: it.at || 0, name: typeof it.name === 'string' ? it.name.slice(0, NICK_MAX) : ''
      });
    }
    return out;
  }
  function addRank(mode, item) {
    var list = getRank(mode);
    list.push({
      score: item.score || 0, kicks: item.kicks || 0, maxCombo: item.maxCombo || 0,
      at: item.at || Date.now(), name: typeof item.name === 'string' ? item.name.slice(0, NICK_MAX) : ''
    });
    list.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (b.kicks !== a.kicks) return b.kicks - a.kicks;
      if (b.maxCombo !== a.maxCombo) return b.maxCombo - a.maxCombo;
      return a.at - b.at;
    });
    list = list.slice(0, RANK_MAX);
    writeJson(local.store, PREFIX + 'rank.' + mode, list);
    return list;
  }

  /* ---------- 출석 끈 ---------- */
  function getStats() {
    var s = readJson(local.store, PREFIX + 'stats');
    if (!s || typeof s !== 'object') return { plays: 0, lastPlayDate: '', streak: 0 };
    return {
      plays: typeof s.plays === 'number' ? s.plays : 0,
      lastPlayDate: typeof s.lastPlayDate === 'string' ? s.lastPlayDate : '',
      streak: typeof s.streak === 'number' ? s.streak : 0
    };
  }
  function recordPlay(todayStr, yesterdayStr) {
    var s = getStats();
    s.plays++;
    if (s.lastPlayDate === todayStr) {
      /* 같은 날 — 끈 유지 */
      if (!s.streak) s.streak = 1;
    } else if (s.lastPlayDate && s.lastPlayDate === yesterdayStr) {
      s.streak += 1;
    } else {
      s.streak = 1;
    }
    s.lastPlayDate = todayStr;
    writeJson(local.store, PREFIX + 'stats', s);
    return s;
  }

  /* ---------- 도전장 (sessionStorage 1회용) ---------- */
  function getIncoming() {
    var o = readJson(session.store, PREFIX + 'incoming');
    if (!o || typeof o !== 'object') return null;
    if (typeof o.seed !== 'number' || typeof o.target !== 'number') return null;
    if (!/^(basic|challenge|daily)$/.test(o.mode || '')) return null;
    return {
      from: typeof o.from === 'string' ? o.from.slice(0, NICK_MAX) : '',
      target: Math.max(0, Math.min(999999, Math.floor(o.target))),
      kicks: Math.max(0, Math.min(9999, Math.floor(o.kicks || 0))),
      maxCombo: Math.max(0, Math.min(9999, Math.floor(o.maxCombo || 0))),
      mode: o.mode,
      seed: Math.max(0, Math.min(999999999, Math.floor(o.seed)))
    };
  }
  function setIncoming(obj) {
    if (!obj) { clearIncoming(); return; }
    writeJson(session.store, PREFIX + 'incoming', {
      from: obj.from || '', target: obj.target, kicks: obj.kicks || 0,
      maxCombo: obj.maxCombo || 0, mode: obj.mode, seed: obj.seed
    });
  }
  function clearIncoming() {
    try { session.store.removeItem(PREFIX + 'incoming'); } catch (e) { /* ignore */ }
  }

  /* ---------- 첫 실행 3킥 연습 완료 ---------- */
  function isTutorialDone() {
    try { return local.store.getItem(PREFIX + 'tut') === '1'; } catch (e) { return false; }
  }
  function setTutorialDone() {
    try { local.store.setItem(PREFIX + 'tut', '1'); } catch (e) { /* ignore */ }
  }

  root.JegiStorage = {
    PREFIX: PREFIX, DEFAULTS: DEFAULTS, RANK_MAX: RANK_MAX, NICK_MAX: NICK_MAX,
    isPersistent: function () { return local.persistent; },
    getSettings: getSettings, setSettings: setSettings,
    getBest: getBest, saveBest: saveBest,
    getRank: getRank, addRank: addRank,
    getStats: getStats, recordPlay: recordPlay,
    getIncoming: getIncoming, setIncoming: setIncoming, clearIncoming: clearIncoming,
    isTutorialDone: isTutorialDone, setTutorialDone: setTutorialDone,
    kstDateStr: kstDateStr
  };
})(typeof window !== 'undefined' ? window : globalThis);
