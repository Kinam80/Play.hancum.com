/* =====================================================================
   문방구 뽑기방 — localStorage 래퍼 (시크릿 모드 등 차단 시 메모리 자동 대체)
   키 접두사: hancum.ppopgi.v1.   ·  모드 키: b(한 판) d(오늘의 뽑기방)
   ===================================================================== */
(function (root) {
  'use strict';
  var PREFIX = 'hancum.ppopgi.v1.';
  var DEFAULTS = { sound: true, haptic: true, nickname: '', tutorialSeen: false };
  var RANK_MAX = 5;
  var NICK_MAX = 8;
  var MODE_KEYS = ['b', 'd'];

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
  function isModeKey(mk) { return MODE_KEYS.indexOf(mk) >= 0; }

  /* ---------- 설정 ---------- */
  function getSettings() {
    var s = readJson(local.store, PREFIX + 'settings');
    var out = { sound: DEFAULTS.sound, haptic: DEFAULTS.haptic, nickname: DEFAULTS.nickname, tutorialSeen: false };
    if (s && typeof s === 'object') {
      out.sound = s.sound !== false;
      out.haptic = s.haptic !== false;
      out.nickname = typeof s.nickname === 'string' ? s.nickname.slice(0, NICK_MAX) : '';
      out.tutorialSeen = s.tutorialSeen === true;
    }
    return out;
  }
  function setSettings(patch) {
    var cur = getSettings();
    if (patch && typeof patch === 'object') {
      if (typeof patch.sound === 'boolean') cur.sound = patch.sound;
      if (typeof patch.haptic === 'boolean') cur.haptic = patch.haptic;
      if (typeof patch.nickname === 'string') cur.nickname = patch.nickname.slice(0, NICK_MAX);
      if (typeof patch.tutorialSeen === 'boolean') cur.tutorialSeen = patch.tutorialSeen;
    }
    writeJson(local.store, PREFIX + 'settings', cur);
    return cur;
  }

  /* ---------- 최고 기록 ---------- */
  function getBest(mk) {
    if (!isModeKey(mk)) return null;
    var b = readJson(local.store, PREFIX + 'best.' + mk);
    if (!b || typeof b !== 'object') return null;
    if (mk === 'd' && b.date !== kstDateStr()) return null;   /* 오늘 날짜 기록만 */
    if (typeof b.score !== 'number' || !isFinite(b.score)) return null;
    return b;
  }
  /* 동점 처리: ① 점수 ② 뽑은 개수 ③ 최고 상품 점수 ④ 먼저 달성 */
  function better(a, b) {
    if (!b) return true;
    if (a.score !== b.score) return a.score > b.score;
    if ((a.caught || 0) !== (b.caught || 0)) return (a.caught || 0) > (b.caught || 0);
    if ((a.bestPrizePts || 0) !== (b.bestPrizePts || 0)) return (a.bestPrizePts || 0) > (b.bestPrizePts || 0);
    return false;
  }
  function saveBest(mk, rec) {
    if (!isModeKey(mk)) return { isNew: false, prev: null, best: null, first: false };
    var todayStr = kstDateStr();
    var prev = getBest(mk);
    var item = {
      score: rec.score || 0, caught: rec.caught || 0,
      bestPrizeId: rec.bestPrizeId || null, bestPrizePts: rec.bestPrizePts || 0,
      at: rec.at || Date.now()
    };
    if (mk === 'd') {
      item.date = rec.date || todayStr;
      if (item.date !== todayStr) return { isNew: false, prev: prev, best: prev, first: false };
    }
    var first = !prev;
    var isNew = better(item, prev);
    if (isNew) writeJson(local.store, PREFIX + 'best.' + mk, item);
    return { isNew: !!isNew, prev: prev, best: isNew ? item : prev, first: first };
  }

  /* ---------- 로컬 Top 5 ---------- */
  function getRank(mk) {
    if (!isModeKey(mk)) return [];
    var arr = readJson(local.store, PREFIX + 'rank.' + mk);
    if (!Array.isArray(arr)) return [];
    var todayStr = kstDateStr();
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (!it || typeof it.score !== 'number') continue;
      if (mk === 'd' && kstDateStr(it.at || 0) !== todayStr) continue;
      out.push({
        score: it.score, caught: it.caught || 0, bestPrizePts: it.bestPrizePts || 0,
        at: it.at || 0, name: typeof it.name === 'string' ? it.name.slice(0, NICK_MAX) : ''
      });
    }
    return out;
  }
  function addRank(mk, item) {
    if (!isModeKey(mk)) return [];
    var list = getRank(mk);
    list.push({
      score: item.score || 0, caught: item.caught || 0, bestPrizePts: item.bestPrizePts || 0,
      at: item.at || Date.now(), name: typeof item.name === 'string' ? item.name.slice(0, NICK_MAX) : ''
    });
    list.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (b.caught !== a.caught) return b.caught - a.caught;
      if (b.bestPrizePts !== a.bestPrizePts) return b.bestPrizePts - a.bestPrizePts;
      return a.at - b.at;
    });
    list = list.slice(0, RANK_MAX);
    writeJson(local.store, PREFIX + 'rank.' + mk, list);
    return list;
  }

  /* ---------- 연속 출석 ---------- */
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
    if (!/^(b|d)$/.test(o.mode || '')) return null;
    return {
      from: typeof o.from === 'string' ? o.from.slice(0, NICK_MAX) : '',
      target: Math.max(0, Math.min(150, Math.floor(o.target))),
      caught: Math.max(0, Math.min(5, Math.floor(o.caught || 0))),
      mode: o.mode,
      seed: Math.max(0, Math.min(999999999, Math.floor(o.seed)))
    };
  }
  function setIncoming(obj) {
    if (!obj) { clearIncoming(); return; }
    writeJson(session.store, PREFIX + 'incoming', {
      from: obj.from || '', target: obj.target, caught: obj.caught || 0,
      mode: obj.mode, seed: obj.seed
    });
  }
  function clearIncoming() {
    try { session.store.removeItem(PREFIX + 'incoming'); } catch (e) { /* ignore */ }
  }

  root.PpopgiStorage = {
    PREFIX: PREFIX, DEFAULTS: DEFAULTS, RANK_MAX: RANK_MAX, NICK_MAX: NICK_MAX, MODE_KEYS: MODE_KEYS,
    isPersistent: function () { return local.persistent; },
    sessionPersistent: function () { return session.persistent; },
    getSettings: getSettings, setSettings: setSettings,
    getBest: getBest, saveBest: saveBest, better: better,
    getRank: getRank, addRank: addRank,
    getStats: getStats, recordPlay: recordPlay,
    getIncoming: getIncoming, setIncoming: setIncoming, clearIncoming: clearIncoming,
    kstDateStr: kstDateStr
  };
})(typeof window !== 'undefined' ? window : globalThis);
