/* =====================================================================
   CAR OUT — 저장 (store.js)
   ---------------------------------------------------------------------
   · 즉시 저장: localStorage 'co.save.v2' (+ 직전 정상본 'co.save.bak')
   · 백업: IndexedDB 'car-out' > 'save' > 'auto'
   · 설정(소리)은 'co.settings.v1'

   저장 모양 (v2 — 모드마다 1~100 스테이지)
     { v:2, mode:'easy',
       modes: { easy: {unlocked:12, current:12, cleared:{"1":{stars:3,bumps:0}}}, … },
       plays: 34, legacy: null }

   · 2026-12-15 이전의 8판 맛보기 저장(v1)은 판 배치가 완전히 달라졌으므로
     그대로 두고(키 'co.save.v1'), 새 저장은 네 모드 모두 1스테이지부터 시작한다.
     v1의 별은 'legacy'에 담아 두기만 하고 화면에는 쓰지 않는다 — 예전 판의
     별을 지금 판에 붙이면 안 깬 판이 깬 것으로 보인다.
   ===================================================================== */
(function (global) {
  'use strict';

  var LS = 'co.save.v2';
  var LS_OLD = 'co.save.v1';
  var LS_BAK = 'co.save.bak';
  var LS_SET = 'co.settings.v1';
  var DB = 'car-out';
  var STORE = 'save';
  var KEY = 'auto';
  var SCHEMA = 2;
  var MODE_IDS = ['easy', 'normal', 'hard', 'hell'];
  var STAGES = 100;

  var S = { db: null, mem: null, idbTimer: 0 };

  function blankMode() {
    return { unlocked: 1, current: 1, cleared: {} };
  }

  function blank() {
    var modes = {};
    for (var i = 0; i < MODE_IDS.length; i++) modes[MODE_IDS[i]] = blankMode();
    return { v: SCHEMA, mode: 'easy', modes: modes, plays: 0, legacy: null };
  }

  function clampStage(n) {
    n = Math.floor(Number(n) || 1);
    return n < 1 ? 1 : (n > STAGES ? STAGES : n);
  }

  function readLS(key) {
    try {
      var raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeLS(key, obj) {
    try { global.localStorage.setItem(key, JSON.stringify(obj)); return true; }
    catch (e) { return false; }
  }

  function openDB() {
    return new Promise(function (res, rej) {
      if (!global.indexedDB) return rej(new Error('no idb'));
      var req;
      try { req = global.indexedDB.open(DB, 1); } catch (e) { return rej(e); }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = function () { S.db = req.result; res(S.db); };
      req.onerror = function () { rej(req.error || new Error('idb open')); };
      setTimeout(function () { rej(new Error('idb timeout')); }, 1500);
    });
  }

  function idbPut(obj) {
    return new Promise(function (res, rej) {
      if (!S.db) return rej(new Error('no db'));
      try {
        var tx = S.db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(obj, KEY);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
      } catch (e) { rej(e); }
    });
  }

  function idbGet() {
    return new Promise(function (res, rej) {
      if (!S.db) return rej(new Error('no db'));
      try {
        var tx = S.db.transaction(STORE, 'readonly');
        var rq = tx.objectStore(STORE).get(KEY);
        rq.onsuccess = function () { res(rq.result || null); };
        rq.onerror = function () { rej(rq.error); };
      } catch (e) { rej(e); }
    });
  }

  function scheduleIdb(obj) {
    clearTimeout(S.idbTimer);
    S.idbTimer = setTimeout(function () {
      if (!S.db) return;
      idbPut(JSON.parse(JSON.stringify(obj))).catch(function () {});
    }, 700);
  }

  function isSave(o) {
    return o && typeof o === 'object' && o.v === SCHEMA && o.modes && typeof o.modes === 'object';
  }

  function isOld(o) {
    return o && typeof o === 'object' && o.v === 1 && o.cleared && typeof o.cleared === 'object';
  }

  function cleanMode(raw) {
    var m = blankMode();
    if (!raw || typeof raw !== 'object') return m;
    m.unlocked = Math.max(1, Math.min(STAGES, Math.floor(Number(raw.unlocked) || 1)));
    m.current = Math.max(1, Math.min(STAGES, Math.floor(Number(raw.current) || 1)));
    if (raw.cleared && typeof raw.cleared === 'object') {
      for (var k in raw.cleared) {
        if (!Object.prototype.hasOwnProperty.call(raw.cleared, k)) continue;
        var n = parseInt(k, 10);
        if (!isFinite(n) || n < 1 || n > STAGES) continue;
        var v = raw.cleared[k] || {};
        m.cleared[String(n)] = {
          stars: Math.max(1, Math.min(3, (v.stars | 0) || 1)),
          bumps: Math.max(0, (v.bumps | 0) || 0)
        };
      }
    }
    for (var key in m.cleared) {
      var cn = parseInt(key, 10);
      if (cn + 1 > m.unlocked) m.unlocked = Math.min(STAGES, cn + 1);
    }
    if (m.current > m.unlocked) m.current = m.unlocked;
    return m;
  }

  function clean(raw) {
    var out = blank();
    if (!raw || typeof raw !== 'object') return out;
    out.plays = Number(raw.plays) || 0;
    for (var i = 0; i < MODE_IDS.length; i++) {
      var id = MODE_IDS[i];
      out.modes[id] = cleanMode(raw.modes && raw.modes[id]);
    }
    if (raw.mode && MODE_IDS.indexOf(raw.mode) >= 0) out.mode = raw.mode;
    if (raw.legacy) out.legacy = raw.legacy;
    return out;
  }

  var Store = {
    STAGES: STAGES,
    MODE_IDS: MODE_IDS,
    blank: blank,

    init: function () {
      try {
        if (global.navigator && navigator.storage && navigator.storage.persist) {
          navigator.storage.persisted().then(function (p) {
            if (!p) navigator.storage.persist().catch(function () {});
          }).catch(function () {});
        }
      } catch (e) {}
      return openDB().then(idbGet).catch(function () { return null; })
        .then(function (backup) {
          var ls = readLS(LS), bak = readLS(LS_BAK);
          var old = readLS(LS_OLD);
          if (isSave(ls)) S.mem = clean(ls);
          else if (isSave(bak)) S.mem = clean(bak);
          else if (isSave(backup)) S.mem = clean(backup);
          else {
            S.mem = blank();
            /* 예전 8판 저장은 지우지 않고 별만 옮겨 담아 둔다 */
            if (isOld(old)) {
              S.mem.legacy = {};
              for (var k in old.cleared) {
                if (Object.prototype.hasOwnProperty.call(old.cleared, k)) {
                  S.mem.legacy[k] = old.cleared[k];
                }
              }
            }
            writeLS(LS, S.mem);
          }
          return S.mem;
        });
    },

    get: function () { return S.mem || blank(); },

    save: function (obj) {
      obj.v = SCHEMA;
      obj.updatedAt = Date.now();
      var prev = S.mem;
      S.mem = obj;
      if (prev) writeLS(LS_BAK, prev);
      writeLS(LS, obj);
      scheduleIdb(obj);
      return obj;
    },

    flush: function () {
      if (!S.mem) return;
      writeLS(LS, S.mem);
      if (S.db) idbPut(S.mem).catch(function () {});
    },

    mode: function (id) {
      var s = Store.get();
      if (!s.modes[id]) s.modes[id] = blankMode();
      return s.modes[id];
    },

    stars: function (mode, n) {
      var c = Store.mode(mode).cleared[String(n)];
      return c ? (c.stars || 1) : 0;
    },

    clearedCount: function (mode) {
      return Object.keys(Store.mode(mode).cleared).length;
    },

    totalCleared: function () {
      var n = 0;
      for (var i = 0; i < MODE_IDS.length; i++) n += Store.clearedCount(MODE_IDS[i]);
      return n;
    },

    settings: function () {
      var s = readLS(LS_SET);
      return { muted: !!(s && s.muted) };
    },

    saveSettings: function (s) { writeLS(LS_SET, { muted: !!s.muted }); }
  };

  global.COStore = Store;
})(window);
