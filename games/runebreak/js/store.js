/* =====================================================================
   RUNEBREAK — 저장 (IndexedDB + localStorage fallback)
   ---------------------------------------------------------------
   * 원본 저장: IndexedDB 'runebreak' > 'save' > 'progress'
   * 설정/간단 플래그와 포털 배지: localStorage
   * schemaVersion 2 — Easy / Normal / Hard 진행을 따로 저장한다.
     (1 → 2 마이그레이션: 예전 20스테이지 기록을 Easy 1~20 으로 옮긴다)
   * 로그인 없음 — 모든 기록은 이 브라우저에만 남는다.
   ===================================================================== */
(function (global) {
  'use strict';

  var DB_NAME = 'runebreak';
  var DB_VERSION = 1;
  var STORE = 'save';
  var KEY = 'progress';
  var LS_SAVE = 'rb.save.v1';
  var LS_SAVE2 = 'rb.save.v2';
  var LS_QUICK = 'rb.quick.v1';
  var LS_SETTINGS = 'rb.settings.v1';
  var SCHEMA = 2;
  var DIFFS = ['easy', 'normal', 'hard'];

  function blankDiff() {
    return { unlocked: 1, stars: {}, best: {}, current: 1 };
  }

  function defaults() {
    return {
      gameId: 'runebreak',
      schemaVersion: SCHEMA,
      difficulty: 'easy',
      diffs: { easy: blankDiff(), normal: blankDiff(), hard: blankDiff() },
      coins: 0,
      settings: { sound: true },
      lastSavedAt: null
    };
  }

  function clampStage(n) {
    n = Math.floor(Number(n) || 1);
    return Math.max(1, Math.min(100, n));
  }

  function cleanMap(obj, max) {
    var out = {};
    if (!obj || typeof obj !== 'object') return out;
    for (var k in obj) {
      if (!Object.prototype.hasOwnProperty.call(obj, k)) continue;
      var n = parseInt(k, 10);
      if (!isFinite(n) || n < 1 || n > max) continue;
      var v = Number(obj[k]);
      if (!isFinite(v)) continue;
      out[n] = v;
    }
    return out;
  }

  function migrate(raw) {
    var out = defaults();
    if (!raw || typeof raw !== 'object') return out;

    if (raw.diffs && typeof raw.diffs === 'object') {
      // schemaVersion 2
      for (var i = 0; i < DIFFS.length; i++) {
        var d = DIFFS[i];
        var src = raw.diffs[d];
        if (!src || typeof src !== 'object') continue;
        out.diffs[d].unlocked = clampStage(src.unlocked);
        out.diffs[d].current = clampStage(src.current || src.unlocked);
        out.diffs[d].stars = cleanMap(src.stars, 100);
        out.diffs[d].best = cleanMap(src.best, 100);
      }
      if (DIFFS.indexOf(raw.difficulty) >= 0) out.difficulty = raw.difficulty;
    } else {
      // schemaVersion 1 — 단일 20스테이지 기록을 Easy 로 옮긴다
      var easy = out.diffs.easy;
      easy.unlocked = clampStage(raw.unlockedStage);
      easy.current = clampStage(raw.currentStage);
      easy.stars = cleanMap(raw.stageStars, 100);
      easy.best = cleanMap(raw.bestScores, 100);
    }
    if (typeof raw.coins === 'number') out.coins = raw.coins;
    if (raw.settings && typeof raw.settings === 'object') {
      out.settings.sound = raw.settings.sound !== false;
    }
    out.lastSavedAt = raw.lastSavedAt || null;
    out.schemaVersion = SCHEMA;
    return out;
  }

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) { reject(new Error('no-idb')); return; }
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; reject(new Error('idb-timeout')); } }, 2500);
      var req;
      try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { clearTimeout(timer); reject(e); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = function () {
        if (done) { try { req.result.close(); } catch (e) {} return; }
        done = true; clearTimeout(timer); resolve(req.result);
      };
      req.onerror = function () {
        if (done) return;
        done = true; clearTimeout(timer); reject(req.error || new Error('idb-error'));
      };
      req.onblocked = function () {
        if (done) return;
        done = true; clearTimeout(timer); reject(new Error('idb-blocked'));
      };
    });
  }

  function readLS(key) {
    try {
      var raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeLS(key, value) {
    try { global.localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }

  var Store = {
    DIFFS: DIFFS,
    defaults: defaults,
    migrate: migrate,
    LS_QUICK: LS_QUICK,
    SCHEMA: SCHEMA,

    load: function () {
      var self = this;
      return openDB().then(function (db) {
        return new Promise(function (resolve) {
          var tx, req;
          try {
            tx = db.transaction(STORE, 'readonly');
            req = tx.objectStore(STORE).get(KEY);
          } catch (e) { db.close(); resolve(migrate(readLS(LS_SAVE2) || readLS(LS_SAVE))); return; }
          req.onsuccess = function () { db.close(); resolve(migrate(req.result || readLS(LS_SAVE2) || readLS(LS_SAVE))); };
          req.onerror = function () { db.close(); resolve(migrate(readLS(LS_SAVE2) || readLS(LS_SAVE))); };
        });
      }).catch(function () {
        return migrate(readLS(LS_SAVE2) || readLS(LS_SAVE));
      }).then(function (p) {
        // 설정은 localStorage 우선(빠른 토글)
        var s = readLS(LS_SETTINGS);
        if (s && typeof s.sound === 'boolean') p.settings.sound = s.sound;
        self.writeQuick(p);
        return p;
      });
    },

    save: function (progress) {
      progress.schemaVersion = SCHEMA;
      progress.gameId = 'runebreak';
      progress.lastSavedAt = new Date().toISOString();
      writeLS(LS_SAVE2, progress);
      writeLS(LS_SETTINGS, progress.settings || { sound: true });
      this.writeQuick(progress);
      var data = JSON.parse(JSON.stringify(progress));
      return openDB().then(function (db) {
        return new Promise(function (resolve) {
          var tx;
          try { tx = db.transaction(STORE, 'readwrite'); }
          catch (e) { db.close(); resolve(false); return; }
          tx.objectStore(STORE).put(data, KEY);
          tx.oncomplete = function () { db.close(); resolve(true); };
          tx.onerror = function () { db.close(); resolve(false); };
          tx.onabort = function () { db.close(); resolve(false); };
        });
      }).catch(function () { return true; });
    },

    /* 포털 카드 배지용 요약 (localStorage) */
    writeQuick: function (p) {
      var stars = 0, cleared = 0;
      var diffs = p.diffs || {};
      for (var i = 0; i < DIFFS.length; i++) {
        var d = diffs[DIFFS[i]] || {};
        var st = d.stars || {};
        for (var k in st) {
          if (!Object.prototype.hasOwnProperty.call(st, k)) continue;
          stars += st[k] || 0;
          if ((st[k] || 0) > 0) cleared++;
        }
      }
      var cur = diffs[p.difficulty] || { unlocked: 1 };
      writeLS(LS_QUICK, {
        gameId: 'runebreak',
        difficulty: p.difficulty || 'easy',
        currentStage: cur.current || 1,
        unlockedStage: cur.unlocked || 1,
        stars: stars,
        cleared: cleared,
        coins: p.coins,
        savedAt: new Date().toISOString()
      });
    },

    setSound: function (on) {
      var s = readLS(LS_SETTINGS) || {};
      s.sound = !!on;
      writeLS(LS_SETTINGS, s);
    },

    readQuick: function () { return readLS(LS_QUICK); },

    /* 브라우저에 "이 사이트 기록은 지우지 마세요" 요청 (거절·미지원이여도 그냥 넘어간다). */
    askPersist: function () {
      try {
        var st = global.navigator && global.navigator.storage;
        if (!st || !st.persist) return;
        if (st.persisted) {
          st.persisted().then(function (ok) {
            if (!ok) { try { st.persist(); } catch (e) {} }
          }).catch(function () {});
        } else {
          st.persist();
        }
      } catch (e) {}
    },

    /** 테스트·복구용 */
    clear: function () {
      try {
        global.localStorage.removeItem(LS_SAVE);
        global.localStorage.removeItem(LS_SAVE2);
        global.localStorage.removeItem(LS_QUICK);
      } catch (e) {}
      return openDB().then(function (db) {
        return new Promise(function (resolve) {
          var tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).delete(KEY);
          tx.oncomplete = function () { db.close(); resolve(true); };
          tx.onerror = function () { db.close(); resolve(false); };
        });
      }).catch(function () { return false; });
    }
  };

  global.RB = global.RB || {};
  global.RB.Store = Store;
})(window);
