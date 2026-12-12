/* =====================================================================
   MERGE KINGDOM — 저장
   ---------------------------------------------------------------
   GDD 3.1 저장 데이터 요구사항
   · 원본: IndexedDB 'merge-kingdom' > 'save' > 'auto'
   · 즉시 복구용: localStorage 'mk.save.v2' + 직전 정상본 'mk.save.bak'
   · 설정(소리)은 localStorage 'mk.settings.v1'
   · navigator.storage.persist() 로 브라우저가 저장소를 비우지 않게 요청
   · schemaVersion 을 두고, 예전 저장본은 migrate() 에서 옮긴다.
   ===================================================================== */
(function (global) {
  'use strict';

  var DB_NAME = 'merge-kingdom';
  var DB_VER = 1;
  var STORE = 'save';
  var KEY = 'auto';
  var LS = 'mk.save.v2';
  var LS_OLD = 'mk.save.v1';
  var LS_BAK = 'mk.save.bak';
  var LS_SET = 'mk.settings.v1';
  var SCHEMA = 2;

  var S = { db: null, ready: false, lastErr: null };

  function openDB() {
    return new Promise(function (res, rej) {
      if (!global.indexedDB) return rej(new Error('no idb'));
      var req = global.indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = function () { S.db = req.result; res(S.db); };
      req.onerror = function () { rej(req.error || new Error('idb open')); };
      req.onblocked = function () { rej(new Error('idb blocked')); };
      setTimeout(function () { rej(new Error('idb timeout')); }, 1500);
    });
  }

  function idbGet() {
    return new Promise(function (res, rej) {
      if (!S.db) return rej(new Error('no db'));
      var tx = S.db.transaction(STORE, 'readonly');
      var req = tx.objectStore(STORE).get(KEY);
      req.onsuccess = function () { res(req.result || null); };
      req.onerror = function () { rej(req.error); };
    });
  }

  function idbPut(val) {
    return new Promise(function (res, rej) {
      if (!S.db) return rej(new Error('no db'));
      var tx = S.db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(val, KEY);
      tx.oncomplete = function () { res(true); };
      tx.onerror = function () { rej(tx.error); };
    });
  }

  function migrate(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var out = raw;
    if (!out.v) out.v = 1;
    if (out.v < 2) {
      // v1 → v2: 저장 구조만 정리 (보드/건물은 그대로 쓴다)
      out.v = 2;
    }
    return out;
  }

  function readLS(key) {
    try {
      var raw = global.localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) { return null; }
  }

  function writeLS(key, val) {
    try { global.localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { S.lastErr = e; return false; }
  }

  /* ---------------------------------------------------------- 불러오기 */
  S.load = function () {
    var local = migrate(readLS(LS) || readLS(LS_OLD));
    var bak = migrate(readLS(LS_BAK));
    return openDB().then(function () {
      S.ready = true;
      return idbGet();
    }).then(function (dbRaw) {
      var fromDb = migrate(dbRaw);
      var best = pick(local, fromDb) || bak;
      return best;
    }).catch(function (e) {
      S.ready = false;
      S.lastErr = e;
      return local || bak;
    });
  };

  function pick(a, b) {
    if (!a) return b;
    if (!b) return a;
    var ta = a.lastSavedAt || 0, tb = b.lastSavedAt || 0;
    return tb > ta ? b : a;
  }

  /* ---------------------------------------------------------- 저장 */
  var writeQueued = false;
  S.save = function (snap) {
    if (!snap) return;
    var prev = readLS(LS);
    if (prev && prev.lastSavedAt && (!snap.lastSavedAt || prev.lastSavedAt < snap.lastSavedAt)) {
      writeLS(LS_BAK, prev);
    }
    writeLS(LS, snap);
    if (!writeQueued) {
      writeQueued = true;
      setTimeout(function () {
        writeQueued = false;
        if (S.db) idbPut(snap).catch(function (e) { S.lastErr = e; });
      }, 40);
    }
  };

  S.saveNow = function (snap) {
    S.save(snap);
    if (S.db) return idbPut(snap).catch(function () { return false; });
    return Promise.resolve(false);
  };

  S.clear = function () {
    try { global.localStorage.removeItem(LS); global.localStorage.removeItem(LS_BAK); } catch (e) {}
    if (S.db) {
      try {
        var tx = S.db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(KEY);
      } catch (e) {}
    }
  };

  /* ---------------------------------------------------------- 설정 */
  S.settings = function () {
    var d = { muted: false, music: true };
    var raw = readLS(LS_SET);
    if (raw && typeof raw === 'object') {
      if (raw.muted !== undefined) d.muted = !!raw.muted;
      if (raw.music !== undefined) d.music = !!raw.music;
    }
    return d;
  };
  S.saveSettings = function (set) { writeLS(LS_SET, set); };

  /* ---------------------------------------------------------- 영구 저장 */
  S.persist = function () {
    try {
      if (navigator.storage && navigator.storage.persist) {
        return navigator.storage.persist().catch(function () { return false; });
      }
    } catch (e) {}
    return Promise.resolve(false);
  };

  S.info = function () {
    return { idb: !!S.db, ready: S.ready, err: S.lastErr ? String(S.lastErr) : null };
  };

  global.MK.Store = S;
})(window);
