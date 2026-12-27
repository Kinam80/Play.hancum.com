/* =====================================================================
   치매예방 한판 맞고 — 규칙 엔진 (브라우저 로컬 AI 대전용 / Node 테스트용)
   ---------------------------------------------------------------------
   서버(office-server-v2/services/matgo_engine.py)와 **같은 규칙**을 그대로
   옮긴 자바스크립트 판본입니다. 상태 구조·이벤트·점수 계산·마스킹이 1:1 입니다.
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./cards.js'));
  else root.MatgoEngine = factory(root.MatgoCards);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';

  var MIN_STOP_SCORE = 7;
  var HAND_SIZE = 10;
  var FLOOR_SIZE = 8;
  var MAX_EVENTS = 60;

  var CARDS_BY_ID = C.CARD_MAP;
  var DECK_IDS = C.DECK_IDS;
  var MONTH_NAMES = C.MONTH_NAMES;

  var GODEORI_IDS = ['hw02_yeol', 'hw04_yeol', 'hw08_yeol'];
  var HONGDAN_IDS = ['hw01_hongdan', 'hw02_hongdan', 'hw03_hongdan'];
  var CHEONGDAN_IDS = ['hw06_cheongdan', 'hw09_cheongdan', 'hw10_cheongdan'];
  var CHODAN_IDS = ['hw04_chodan', 'hw05_chodan', 'hw07_chodan'];
  var GUJIN_ID = 'hw09_gujin';
  var RAIN_GWANG_ID = 'hw12_gwang';

  function MatgoError(message, status, code) {
    var e = new Error(message);
    e.name = 'MatgoError';
    e.message = message;
    e.status = status || 400;
    e.code = code || 'invalid';
    return e;
  }

  function emptyCaptured() { return { gwang: [], yeolkkeut: [], tti: [], pi: [] }; }

  function hasAll(list, ids) {
    for (var i = 0; i < ids.length; i++) if (list.indexOf(ids[i]) < 0) return false;
    return true;
  }

  /* ------------------------------------------------------------ 점수 계산 */
  function scoreWithMode(captured, gujinAsPi) {
    var gwangIds = (captured.gwang || []).slice();
    var yeolIds = (captured.yeolkkeut || []).filter(function (cid) { return !(cid === GUJIN_ID && gujinAsPi); });
    var ttiIds = (captured.tti || []).slice();
    var piIds = (captured.pi || []).slice();
    var hasGujin = (captured.yeolkkeut || []).indexOf(GUJIN_ID) >= 0;
    var lines = [];

    var gwangN = gwangIds.length;
    var rain = gwangIds.indexOf(RAIN_GWANG_ID) >= 0;
    var gwangScore = 0;
    if (gwangN >= 5) { gwangScore = 15; lines.push({ group: 'gwang', label: '5광 (오광)', points: 15 }); }
    else if (gwangN === 4) { gwangScore = 4; lines.push({ group: 'gwang', label: '4광', points: 4 }); }
    else if (gwangN === 3) {
      if (rain) { gwangScore = 2; lines.push({ group: 'gwang', label: '비 3광', points: 2 }); }
      else { gwangScore = 3; lines.push({ group: 'gwang', label: '3광', points: 3 }); }
    }

    var yeolN = yeolIds.length;
    var yeolScore = 0;
    if (yeolN >= 5) { yeolScore = yeolN - 4; lines.push({ group: 'yeolkkeut', label: '열끗 ' + yeolN + '장', points: yeolN - 4 }); }
    var godeori = hasAll(yeolIds, GODEORI_IDS);
    if (godeori) { yeolScore += 5; lines.push({ group: 'yeolkkeut', label: '고도리 (새 3장)', points: 5 }); }

    var ttiN = ttiIds.length;
    var ttiScore = 0;
    if (ttiN >= 5) { ttiScore = ttiN - 4; lines.push({ group: 'tti', label: '띠 ' + ttiN + '장', points: ttiN - 4 }); }
    var hongdan = hasAll(ttiIds, HONGDAN_IDS);
    var cheongdan = hasAll(ttiIds, CHEONGDAN_IDS);
    var chodan = hasAll(ttiIds, CHODAN_IDS);
    if (hongdan) { ttiScore += 3; lines.push({ group: 'tti', label: '홍단', points: 3 }); }
    if (cheongdan) { ttiScore += 3; lines.push({ group: 'tti', label: '청단', points: 3 }); }
    if (chodan) { ttiScore += 3; lines.push({ group: 'tti', label: '초단', points: 3 }); }

    var peTotal = 0;
    for (var i = 0; i < piIds.length; i++) peTotal += Number(CARDS_BY_ID[piIds[i]].pe_value || 0);
    if (gujinAsPi && hasGujin) peTotal += 2;
    var piScore = 0;
    if (peTotal >= 10) { piScore = peTotal - 9; lines.push({ group: 'pi', label: '피 ' + peTotal + '장', points: peTotal - 9 }); }

    var total = gwangScore + yeolScore + ttiScore + piScore;
    return {
      total: total, gwang: gwangScore, gwang_count: gwangN, rain_gwang: rain,
      yeolkkeut: yeolScore, yeolkkeut_count: yeolN, godeori: godeori,
      tti: ttiScore, tti_count: ttiN, hongdan: hongdan, cheongdan: cheongdan, chodan: chodan,
      pi: piScore, pe_total: peTotal,
      gujin_mode: hasGujin ? (gujinAsPi ? 'pi' : 'yeolkkeut') : null,
      has_gujin: hasGujin, lines: lines
    };
  }

  function scoreCaptured(captured, gujinPref) {
    gujinPref = gujinPref || 'auto';
    var hasGujin = (captured.yeolkkeut || []).indexOf(GUJIN_ID) >= 0;
    if (!hasGujin) return scoreWithMode(captured, false);
    var asYeol = scoreWithMode(captured, false);
    var asPi = scoreWithMode(captured, true);
    var chosen;
    if (gujinPref === 'pi') chosen = asPi;
    else if (gujinPref === 'yeolkkeut') chosen = asYeol;
    else chosen = asPi.total > asYeol.total ? asPi : asYeol;
    var result = {};
    for (var k in chosen) result[k] = chosen[k];
    result.lines = chosen.lines.map(function (l) { return Object.assign({}, l); });
    result.gujin_options = { yeolkkeut_total: asYeol.total, pi_total: asPi.total };
    return result;
  }

  /* ------------------------------------------------------------ 난수 */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rng) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  /* ------------------------------------------------------------ 상태 생성 */
  function newRoomState(code) {
    var now = Date.now() / 1000;
    return {
      room_code: code || '0000',
      round: 0,
      phase: 'waiting', // waiting | turn | go_stop | round_over
      turn: 0,
      dealer: 0,
      deck: [],
      hands: { 0: [], 1: [] },
      floor: [],
      captured: { 0: emptyCaptured(), 1: emptyCaptured() },
      shakes: { 0: [], 1: [] },
      bombs: { 0: 0, 1: 0 },
      bbuck: { 0: 0, 1: 0 },
      bbuck_floor: {},
      bbuck_owner: {},
      pending_choice: null,
      go_count: { 0: 0, 1: 0 },
      go_threshold: { 0: 0, 1: 0 },
      gujin_pref: { 0: 'auto', 1: 'auto' },
      last_actor: null,
      last_capturer: null,
      turn_count: 0,
      seq: 0,
      events: [],
      result: null,
      rematch: { 0: false, 1: false },
      names: { 0: '플레이어 1', 1: '플레이어 2' },
      joined: [true, false],
      tokens: {},
      created_at: now,
      updated_at: now,
      started_at: null,
      round_history: []
    };
  }

  function pushEvent(state, event) {
    state.seq += 1;
    var ev = {};
    for (var k in event) ev[k] = event[k];
    ev.seq = state.seq;
    state.events.push(ev);
    if (state.events.length > MAX_EVENTS) state.events = state.events.slice(-MAX_EVENTS);
  }

  function pushEvents(state, events) {
    for (var i = 0; i < events.length; i++) pushEvent(state, events[i]);
    events.length = 0;
  }

  function dealCards(state, deck, dealer) {
    state.round = (state.round || 0) + 1;
    state.deck = deck.slice();
    var hands = { 0: [], 1: [] };
    for (var i = 0; i < HAND_SIZE; i++) {
      hands[0].push(state.deck.pop());
      hands[1].push(state.deck.pop());
    }
    var floor = [];
    for (var j = 0; j < FLOOR_SIZE; j++) floor.push(state.deck.pop());
    state.hands = hands;
    state.floor = floor;
    state.captured = { 0: emptyCaptured(), 1: emptyCaptured() };
    state.shakes = { 0: [], 1: [] };
    state.bombs = { 0: 0, 1: 0 };
    state.bbuck = { 0: 0, 1: 0 };
    state.bbuck_floor = {};
    state.bbuck_owner = {};
    state.pending_choice = null;
    state.go_count = { 0: 0, 1: 0 };
    state.go_threshold = { 0: 0, 1: 0 };
    state.gujin_pref = { 0: 'auto', 1: 'auto' };
    state.last_actor = null;
    state.last_capturer = null;
    state.turn_count = 0;
    state.result = null;
    state.rematch = { 0: false, 1: false };

    function maxGroup(p) {
      var counts = {};
      state.hands[p].forEach(function (cid) {
        var m = CARDS_BY_ID[cid].month;
        if (m) counts[m] = (counts[m] || 0) + 1;
      });
      var best = [0, 0];
      Object.keys(counts).forEach(function (m) {
        var c = counts[m], mm = Number(m);
        if (c > best[0] || (c === best[0] && mm > best[1])) best = [c, mm];
      });
      return best;
    }
    var c0 = maxGroup(0), c1 = maxGroup(1);
    var fallback = dealer === undefined || dealer === null ? Number(state.dealer || 0) : Number(dealer);
    var first;
    if (c0[0] >= 3 && (c0[0] > c1[0] || (c0[0] === c1[0] && c0[1] >= c1[1]))) first = 0;
    else if (c1[0] >= 3) first = 1;
    else first = fallback;
    state.dealer = first;
    state.turn = first;
    state.phase = 'turn';
    if (state.started_at === null) state.started_at = Date.now() / 1000;

    // 바닥의 보너스 패 → 선이 가져가고, 더미에서 새 패로 바닥을 채움
    var takenBonus = [];
    var idx = 0;
    while (idx < state.floor.length) {
      var cid = state.floor[idx];
      if (CARDS_BY_ID[cid].kind === 'bonus') {
        state.floor.splice(idx, 1);
        state.captured[first].pi.push(cid);
        takenBonus.push(cid);
      } else idx++;
    }
    while (state.floor.length < FLOOR_SIZE && state.deck.length) {
      var nxt = state.deck.pop();
      if (CARDS_BY_ID[nxt].kind === 'bonus') {
        state.captured[first].pi.push(nxt);
        takenBonus.push(nxt);
      } else state.floor.push(nxt);
    }

    var firstCount = first === 0 ? c0[0] : c1[0];
    pushEvent(state, {
      type: 'round_start', round: state.round, dealer: first, bonus_taken: takenBonus,
      chongtong: firstCount >= 4,
      message: firstCount >= 4 ? ('🎉 총통! ' + state.names[first] + ' 님이 같은 월 4장을 들고 선(先)으로 시작합니다.') : null
    });
  }

  function startRound(state, opts) {
    opts = opts || {};
    var deck = DECK_IDS.slice();
    var rng = opts.seed !== undefined && opts.seed !== null ? mulberry32(opts.seed) : Math.random;
    shuffle(deck, rng);
    var dealer = opts.dealer;
    if ((dealer === undefined || dealer === null) && state.round >= 1) dealer = 1 - Number(state.dealer || 0);
    dealCards(state, deck, dealer);
    return state;
  }

  function startRoundWithDeck(state, deck, dealer) {
    dealCards(state, deck.slice(), dealer === undefined ? 0 : dealer);
    return state;
  }

  /* ------------------------------------------------------------ 내부 도구 */
  function capture(state, player, cardId) {
    var card = CARDS_BY_ID[cardId];
    var kind = card.kind;
    if (kind === 'gujin') state.captured[player].yeolkkeut.push(cardId);
    else if (kind === 'bonus') state.captured[player].pi.push(cardId);
    else if (kind === 'gwang' || kind === 'yeolkkeut' || kind === 'tti' || kind === 'pi') state.captured[player][kind].push(cardId);
    else state.captured[player].pi.push(cardId);
  }
  function uncapture(state, player, cardId) {
    var card = CARDS_BY_ID[cardId];
    var key = card.kind === 'gujin' ? 'yeolkkeut' : (card.kind === 'bonus' ? 'pi' : card.kind);
    var lst = state.captured[player][key] || [];
    var i = lst.indexOf(cardId);
    if (i >= 0) lst.splice(i, 1);
  }
  function stealPe(state, thief, victim, count) {
    count = count === undefined ? 1 : count;
    var stolen = [];
    var pool = state.captured[victim].pi;
    for (var n = 0; n < count; n++) {
      if (!pool.length) break;
      var sorted = pool.slice().sort(function (a, b) {
        var pa = Number(CARDS_BY_ID[a].pe_value), pb = Number(CARDS_BY_ID[b].pe_value);
        if (pa !== pb) return pa - pb;
        return a < b ? -1 : (a > b ? 1 : 0);
      });
      var pick = sorted[0];
      pool.splice(pool.indexOf(pick), 1);
      state.captured[thief].pi.push(pick);
      stolen.push(pick);
    }
    return stolen;
  }
  function rawScore(state, player) { return scoreCaptured(state.captured[player], state.gujin_pref[player]); }
  function canGoStop(state, player) {
    var raw = Number(rawScore(state, player).total);
    return raw >= MIN_STOP_SCORE && raw > Number(state.go_threshold[player]);
  }

  function floorMatches(state, month) {
    return state.floor.filter(function (cid) { return CARDS_BY_ID[cid].month === month; });
  }

  /* 바닥에 깔린 같은 월 3장(뻑)을 4번째 패로 모두 먹는다.
     · 뻑을 깐 사람(bbuck_owner)이 아니면 → 상대 피 1장 뺏기
     · 뻑을 깐 사람이 자기 뻑을 먹으면(자뻑) → 상대 피 2장 뺏기
     · 어느 쪽이든 바닥 3장 + 4번째 패 = 4장을 모두 가진다 */
  function takeBbuckFloor(state, player, month, floorIds, ownCard, how) {
    floorIds.forEach(function (cid) {
      state.floor.splice(state.floor.indexOf(cid), 1);
      capture(state, player, cid);
    });
    capture(state, player, ownCard);
    var key = String(month);
    var owner = state.bbuck_owner ? state.bbuck_owner[key] : undefined;
    var selfBbuck = owner !== undefined && owner !== null && Number(owner) === Number(player);
    delete state.bbuck_floor[key];
    if (state.bbuck_owner) delete state.bbuck_owner[key];
    state.last_capturer = player;
    var want = selfBbuck ? 2 : 1;
    var stole = stealPe(state, player, 1 - player, want);
    var msg;
    if (selfBbuck) {
      msg = '자뻑! 내가 깐 뻑 ' + month + '월 4장을 모두 먹고 상대 피 두 장을 뺏습니다.'
        + (stole.length >= 2 ? '' : (stole.length ? ' (상대 피가 한 장뿐)' : ' (상대 피가 없음)'));
    } else {
      msg = '뻑 먹기! ' + month + '월 4장을 모두 먹고 상대 피 한 장을 뺏습니다.' + (stole.length ? '' : ' (상대 피가 없음)');
    }
    return {
      type: how === 'play' ? 'play' : 'draw', player: player, card: ownCard, result: 'bbuck_eat',
      captured: floorIds.concat([ownCard]), pe_stolen: stole, self_bbuck: selfBbuck, message: msg
    };
  }

  function drawOne(state, player, ctx, events) {
    var playedId = ctx.played || null;
    var playMatched = !!ctx.play_matched;
    var remainingSame = Number(ctx.remaining_floor_same || 0);
    var guard = 0;
    while (guard++ < 100) {
      if (!state.deck.length) {
        events.push({ type: 'draw', player: player, card: null, result: 'empty' });
        return 'ok';
      }
      var did = state.deck.pop();
      var dcard = CARDS_BY_ID[did];

      if (dcard.kind === 'bonus') {
        capture(state, player, did);
        state.last_capturer = player;
        events.push({
          type: 'draw', player: player, card: did, result: 'bonus', captured: [did],
          message: '보너스 패! 피 ' + dcard.pe_value + '장 — 한 번 더 뒤집습니다.'
        });
        continue;
      }

      var played = playedId ? CARDS_BY_ID[playedId] : null;
      var matches = floorMatches(state, dcard.month);

      // 1) 쪽 — 낸 패가 바닥에 놓였고(짝 없음) 뒤집은 패가 그 월
      if (played && !playMatched && state.floor.indexOf(playedId) >= 0 && played.month === dcard.month) {
        state.floor.splice(state.floor.indexOf(playedId), 1);
        capture(state, player, playedId);
        capture(state, player, did);
        state.last_capturer = player;
        var stole = stealPe(state, player, 1 - player, 1);
        events.push({
          type: 'draw', player: player, card: did, result: 'jjok', captured: [playedId, did], pe_stolen: stole,
          message: '쪽! 두 장 모두 가져오고 상대 피 한 장을 뺏습니다.' + (stole.length ? '' : ' (상대 피가 없어 뺏을 피는 없음)')
        });
        return 'ok';
      }

      // 2) 낸 패가 바닥과 맞았고 뒤집은 패도 같은 월
      if (played && playMatched && dcard.month === played.month) {
        if (remainingSame >= 1) {
          var remainIds = state.floor.filter(function (cid) { return CARDS_BY_ID[cid].month === played.month; }).slice(0, remainingSame);
          var takenFloor = [];
          remainIds.forEach(function (cid) {
            state.floor.splice(state.floor.indexOf(cid), 1);
            capture(state, player, cid);
            takenFloor.push(cid);
          });
          capture(state, player, did);
          state.last_capturer = player;
          var stoleD = stealPe(state, player, 1 - player, 1);
          events.push({
            type: 'draw', player: player, card: did, result: 'ddadak', captured: takenFloor.concat([did]), pe_stolen: stoleD,
            message: '따닥! 4장을 모두 가져오고 상대 피 한 장을 뺏습니다.' + (stoleD.length ? '' : ' (상대 피가 없음)')
          });
          return 'ok';
        }
        // 뻑(설사·자뻑): 방금 가져온 내 패·바닥 패를 되돌리고 뒤집은 패까지 3장을 바닥에
        var capturedPlay = ctx.captured_play || [];
        var returned = [];
        capturedPlay.forEach(function (cid) {
          uncapture(state, player, cid);
          state.floor.push(cid);
          returned.push(cid);
        });
        state.floor.push(did);
        var monthKey = String(played.month);
        state.bbuck_floor[monthKey] = state.floor.filter(function (cid) { return CARDS_BY_ID[cid].month === played.month; }).length;
        if (!state.bbuck_owner) state.bbuck_owner = {};
        state.bbuck_owner[monthKey] = player;
        state.bbuck[player] = Number(state.bbuck[player]) + 1;
        var gave = stealPe(state, 1 - player, player, 1);
        events.push({
          type: 'draw', player: player, card: did, result: 'bbuck', returned: returned.concat([did]), pe_given: gave,
          message: '뻑! ' + played.month + '월 3장이 바닥에 깔리고 상대에게 피 한 장을 줍니다.' + (gave.length ? '' : ' (줄 피가 없음)')
        });
        return 'ok';
      }

      // 3) 바닥에 같은 월이 있을 때
      if (matches.length >= 3) {
        // 바닥에 같은 월 3장(뻑) → 뒤집은 패까지 4장을 모두 먹는다 (누가 깐 뻑이든)
        events.push(takeBbuckFloor(state, player, dcard.month, matches.slice(0, 3), did, 'draw'));
        return 'ok';
      }
      if (matches.length === 2) {
        // 바닥에 같은 월 2장 → 어느 것을 가져갈지 플레이어가 직접 고른다 (선택 대기)
        var optionIds = [matches[0], matches[1]];
        state.pending_choice = { player: player, card: did, month: dcard.month, options: optionIds };
        state.phase = 'choose';
        state.turn = player;
        events.push({
          type: 'draw', player: player, card: did, result: 'choice', options: optionIds.slice(),
          message: '뒤집은 ' + dcard.name + ' — 바닥의 ' + dcard.month + '월 패 2장 중 어느 것을 가져갈까요?'
        });
        return 'pause';
      }
      if (matches.length === 1) {
        var chosen = matches[0];
        state.floor.splice(state.floor.indexOf(chosen), 1);
        capture(state, player, chosen);
        capture(state, player, did);
        state.last_capturer = player;
        events.push({
          type: 'draw', player: player, card: did, result: 'match', captured: [chosen, did],
          message: dcard.month + '월 맞춰 ' + CARDS_BY_ID[chosen].name + ' · ' + dcard.name + ' 획득'
        });
        return 'ok';
      }

      // 4) 맞는 패 없음 → 바닥에
      state.floor.push(did);
      events.push({
        type: 'draw', player: player, card: did, result: 'floor',
        message: dcard.name + ' — 바닥에 놓았습니다.'
      });
      return 'ok';
    }
    return 'ok';
  }

  function rawScoreCard(state, player) { return rawScore(state, player); }

  function settleNaegari(state, events) {
    state.result = {
      winner: null, loser: null, reason: 'naegari', label: '나가리', final_points: 0, base: 0,
      go_count: 0, go_bonus: 0, go_multiplier: 1, multipliers: [], multiplier_total: 1,
      score: rawScoreCard(state, 0), opponent_score: rawScoreCard(state, 1),
      message: '아무도 7점을 넘지 못해 나가리(무효)입니다.'
    };
    state.phase = 'round_over';
    state.round_history.push(Object.assign({}, state.result));
    events.push({ type: 'round_over', result: state.result, message: '나가리! 이번 판은 무효입니다.' });
  }

  function settleStop(state, winner) {
    var loser = 1 - winner;
    var ws = rawScoreCard(state, winner);
    var ls = rawScoreCard(state, loser);
    var goN = Number(state.go_count[winner]);
    var base = Number(ws.total);
    var baseWithGo = base + goN;
    var multipliers = [];
    if (Number(state.go_count[loser]) > 0) multipliers.push({ name: '고박', detail: '상대가 고를 외친 뒤 졌습니다', factor: 2 });
    if (Number(ws.yeolkkeut_count) >= 7) multipliers.push({ name: '멍박', detail: '열끗 ' + ws.yeolkkeut_count + '장 (멍텅구리)', factor: 2 });
    if (Number(ws.pi) > 0 && Number(ls.pe_total) >= 1 && Number(ls.pe_total) <= MIN_STOP_SCORE - 1) multipliers.push({ name: '피박', detail: '상대 피 ' + ls.pe_total + '장', factor: 2 });
    if (Number(ws.gwang) > 0 && Number(ls.gwang_count) === 0) multipliers.push({ name: '광박', detail: '상대가 광을 한 장도 못 먹음', factor: 2 });
    var shakeN = state.shakes[winner].length;
    if (shakeN > 0) {
      var months = state.shakes[winner].map(function (m) { return MONTH_NAMES[m] || String(m); }).join(', ');
      multipliers.push({ name: '흔들기', detail: months + '월 흔들기 ' + shakeN + '번', factor: Math.pow(2, shakeN) });
    }
    var goMultiplier = 1;
    if (goN >= 3) {
      goMultiplier = Math.pow(2, goN - 2);
      multipliers.push({ name: goN + '고', detail: '3고부터 한 번 더 외칠 때마다 ×2', factor: goMultiplier });
    }
    var multiplierTotal = 1;
    multipliers.forEach(function (m) { multiplierTotal *= Number(m.factor); });
    var finalPoints = baseWithGo * multiplierTotal;
    var result = {
      winner: winner, loser: loser, reason: 'stop', label: '스톱',
      base: base, go_count: goN, go_bonus: goN, go_multiplier: goMultiplier, score_with_go: baseWithGo,
      multipliers: multipliers, multiplier_total: multiplierTotal, final_points: finalPoints,
      score: ws, opponent_score: ls,
      message: state.names[winner] + ' 님이 ' + baseWithGo + '점' + (multiplierTotal > 1 ? ' × ' + multiplierTotal + '배' : '') + ' = ' + finalPoints + '점으로 이겼습니다!'
    };
    state.result = result;
    state.phase = 'round_over';
    state.round_history.push(Object.assign({}, result));
    pushEvent(state, { type: 'round_over', result: result, message: result.message });
    return result;
  }

  function finishTurn(state, player, events, turnOpts) {
    state.last_actor = player;
    if (Number(state.bbuck[player]) >= 3) {
      var r = {
        winner: player, loser: 1 - player, reason: 'three_bbuck', label: '쓰리뻑',
        final_points: MIN_STOP_SCORE, base: MIN_STOP_SCORE, go_count: Number(state.go_count[player]), go_bonus: 0,
        go_multiplier: 1, multipliers: [], multiplier_total: 1,
        score: rawScoreCard(state, player), opponent_score: rawScoreCard(state, 1 - player)
      };
      state.result = r;
      state.phase = 'round_over';
      state.round_history.push(Object.assign({}, r));
      events.push({ type: 'round_over', result: r, message: '쓰리뻑! 뻑을 세 번 내서 바로 이겼습니다.' });
      return;
    }

    var handsEmpty = state.hands[0].length === 0 && state.hands[1].length === 0;
    if (handsEmpty) {
      if (state.floor.length && state.last_capturer !== null) {
        var owner = Number(state.last_capturer);
        var leftovers = state.floor.slice();
        leftovers.forEach(function (cid) { capture(state, owner, cid); });
        state.floor = [];
        events.push({
          type: 'floor_left', player: owner, cards: leftovers,
          message: '더미가 다 떨어져 남은 바닥 ' + leftovers.length + '장은 마지막에 먹은 사람이 가져갑니다.'
        });
      }
      if (canGoStop(state, player)) {
        state.turn = player; state.phase = 'go_stop';
        events.push({ type: 'go_stop_prompt', player: player });
        return;
      }
      var otherP = 1 - player;
      if (canGoStop(state, otherP)) {
        state.turn = otherP; state.phase = 'go_stop';
        events.push({ type: 'go_stop_prompt', player: otherP });
        return;
      }
      settleNaegari(state, events);
      return;
    }

    // 쓸(판쓸이): 이번 차례에 바닥의 마지막 패까지 가져가 바닥이 완전히 비면 상대 피 1장을 뺏는다
    // (마지막 턴 — 양쪽 손패가 모두 떨어진 판 종료 차례 — 은 제외)
    if (turnOpts && Number(turnOpts.floorBefore) > 0 && state.floor.length === 0) {
      var swept = stealPe(state, player, 1 - player, 1);
      events.push({
        type: 'sweep', player: player, pe_stolen: swept,
        message: '쓸! 바닥을 모두 쓸어 담아 상대 피 한 장을 뺏습니다.' + (swept.length ? '' : ' (상대 피가 없음)')
      });
    }

    if (canGoStop(state, player)) {
      state.turn = player; state.phase = 'go_stop';
      events.push({ type: 'go_stop_prompt', player: player });
      return;
    }

    var other = 1 - player;
    if (!state.hands[other].length && state.hands[player].length) {
      state.turn = player; state.phase = 'turn';
      events.push({ type: 'turn', turn: player, skip: other });
      return;
    }
    state.turn = other; state.phase = 'turn';
    events.push({ type: 'turn', turn: state.turn });
  }

  /* ------------------------------------------------------------ 합법 행동 */
  function handMonthCounts(state, player) {
    var counts = {};
    state.hands[player].forEach(function (cid) {
      var m = CARDS_BY_ID[cid].month;
      if (m) counts[m] = (counts[m] || 0) + 1;
    });
    return counts;
  }

  function legalMoves(state, player) {
    var legal = { can_play: false, can_go: false, can_stop: false, can_choose: false, choose_options: [], shake_months: [], bomb_months: [], gujin_pref: state.gujin_pref[player], can_gujin: false };
    if (state.phase === 'choose' && state.pending_choice && Number(state.pending_choice.player) === player && Number(state.turn) === player) {
      legal.can_choose = true;
      legal.choose_options = state.pending_choice.options.slice();
    }
    if (state.phase === 'turn' && Number(state.turn) === player) {
      legal.can_play = true;
      legal.can_gujin = true;
      var counts = handMonthCounts(state, player);
      var already = state.shakes[player].map(Number);
      Object.keys(counts).map(Number).sort(function (a, b) { return a - b; }).forEach(function (month) {
        if (counts[month] >= 3 && already.indexOf(month) < 0) legal.shake_months.push(month);
      });
      var floorMonths = {};
      state.floor.forEach(function (cid) {
        var m = CARDS_BY_ID[cid].month;
        if (m) floorMonths[m] = (floorMonths[m] || 0) + 1;
      });
      state.shakes[player].forEach(function (month) {
        month = Number(month);
        if ((counts[month] || 0) >= 3 && floorMonths[month] === 1) legal.bomb_months.push(month);
      });
    } else if (state.phase === 'go_stop' && Number(state.turn) === player) {
      if (canGoStop(state, player)) {
        legal.can_stop = true;
        legal.can_go = state.hands[player].length > 0;
      }
    }
    return legal;
  }

  function applyPlay(state, player, cardId, floorChoice) {
    if (state.phase !== 'turn') throw MatgoError('지금은 패를 낼 수 있는 차례가 아닙니다.', 409, 'not_turn');
    if (Number(state.turn) !== player) throw MatgoError('상대 차례입니다. 잠시 기다려 주세요.', 409, 'not_your_turn');
    if (typeof cardId !== 'string' || state.hands[player].indexOf(cardId) < 0) throw MatgoError('손에 없는 패입니다.', 400, 'card_not_in_hand');
    var card = CARDS_BY_ID[cardId];
    var matches = floorMatches(state, card.month);
    if (floorChoice !== undefined && floorChoice !== null && matches.indexOf(floorChoice) < 0) {
      throw MatgoError('바닥에서 고른 패가 이 월과 맞지 않습니다.', 400, 'bad_floor_choice');
    }
    var events = [];
    var floorBefore = state.floor.length;
    state.hands[player].splice(state.hands[player].indexOf(cardId), 1);
    state.turn_count = Number(state.turn_count) + 1;

    if (card.kind === 'bonus') {
      capture(state, player, cardId);
      state.last_capturer = player;
      events.push({
        type: 'play', player: player, card: cardId, result: 'bonus', captured: [cardId],
        message: card.name + ' — 피 ' + card.pe_value + '장 획득, 한 번 더 뒤집습니다.'
      });
      var bonusDraw = drawOne(state, player, { played: null, play_matched: false }, events);
      pushEvents(state, events);
      if (bonusDraw === 'pause') return; // 뒤집은 패가 바닥 2장과 맞아 플레이어 선택을 기다림
      finishTurn(state, player, events, { floorBefore: floorBefore });
      pushEvents(state, events);
      return;
    }

    if (!matches.length) {
      state.floor.push(cardId);
      events.push({
        type: 'play', player: player, card: cardId, result: 'floor', captured: [],
        message: card.name + ' — 바닥에 놓았습니다.'
      });
      var floorDraw = drawOne(state, player, { played: cardId, play_matched: false, remaining_floor_same: 0 }, events);
      pushEvents(state, events);
      if (floorDraw === 'pause') return;
      finishTurn(state, player, events, { floorBefore: floorBefore });
      pushEvents(state, events);
      return;
    }

    if (matches.length >= 3) {
      // 바닥에 같은 월 3장(뻑) → 낸 패까지 4장을 모두 먹는다 (누가 깐 뻑이든)
      events.push(takeBbuckFloor(state, player, card.month, matches.slice(0, 3), cardId, 'play'));
      var bbuckDraw = drawOne(state, player, { played: null, play_matched: false }, events);
      pushEvents(state, events);
      if (bbuckDraw === 'pause') return;
      finishTurn(state, player, events, { floorBefore: floorBefore });
      pushEvents(state, events);
      return;
    }

    var chosen = floorChoice !== undefined && floorChoice !== null && matches.indexOf(floorChoice) >= 0 ? floorChoice : matches[0];
    state.floor.splice(state.floor.indexOf(chosen), 1);
    capture(state, player, cardId);
    capture(state, player, chosen);
    state.last_capturer = player;
    var remainingSame = floorMatches(state, card.month).length;
    events.push({
      type: 'play', player: player, card: cardId, result: 'match', captured: [chosen, cardId],
      message: card.name + ' ↔ ' + CARDS_BY_ID[chosen].name + ' 짝 맞춤!'
    });
    var matchDraw = drawOne(state, player, { played: cardId, play_matched: true, remaining_floor_same: remainingSame, captured_play: [cardId, chosen] }, events);
    pushEvents(state, events);
    if (matchDraw === 'pause') return; // 맞춤 뒤 뒤집은 패가 바닥 2장과 맞아 선택 대기
    finishTurn(state, player, events, { floorBefore: floorBefore });
    pushEvents(state, events);
  }

  function applyShake(state, player, month) {
    if (state.phase !== 'turn' || Number(state.turn) !== player) throw MatgoError('흔들기는 자기 차례에만 할 수 있습니다.', 409, 'not_your_turn');
    month = Number(month);
    if (!(month >= 1 && month <= 12)) throw MatgoError('흔들 수 없는 달입니다.', 400, 'bad_month');
    if (state.shakes[player].map(Number).indexOf(month) >= 0) throw MatgoError('이미 흔든 달입니다.', 409, 'already_shaken');
    if ((handMonthCounts(state, player)[month] || 0) < 3) throw MatgoError('같은 월 패 3장을 손에 들고 있어야 흔들 수 있습니다.', 400, 'cannot_shake');
    state.shakes[player].push(month);
    pushEvent(state, { type: 'shake', player: player, month: month, message: MONTH_NAMES[month] + '월 흔들기! 이 판을 이기면 점수 2배!' });
  }

  function applyBomb(state, player, month) {
    if (state.phase !== 'turn' || Number(state.turn) !== player) throw MatgoError('폭탄은 자기 차례에만 쓸 수 있습니다.', 409, 'not_your_turn');
    month = Number(month);
    if (!(month >= 1 && month <= 12)) throw MatgoError('폭탄을 쓸 수 없는 달입니다.', 400, 'bad_month');
    if (state.shakes[player].map(Number).indexOf(month) < 0) throw MatgoError('먼저 그 달을 흔들기로 선언해야 폭탄을 쓸 수 있습니다.', 400, 'not_shaken');
    var handIds = state.hands[player].filter(function (cid) { return CARDS_BY_ID[cid].month === month; });
    var floorIds = state.floor.filter(function (cid) { return CARDS_BY_ID[cid].month === month; });
    if (handIds.length < 3) throw MatgoError('폭탄으로 낼 같은 월 패 3장이 손에 없습니다.', 400, 'cannot_bomb');
    if (floorIds.length !== 1) throw MatgoError('바닥에 그 달의 4번째 패가 한 장 있어야 폭탄을 쓸 수 있습니다.', 400, 'cannot_bomb');

    var events = [];
    var floorBefore = state.floor.length;
    var three = handIds.slice(0, 3);
    three.forEach(function (cid) {
      state.hands[player].splice(state.hands[player].indexOf(cid), 1);
      capture(state, player, cid);
    });
    state.floor.splice(state.floor.indexOf(floorIds[0]), 1);
    capture(state, player, floorIds[0]);
    state.last_capturer = player;
    state.bombs[player] = Number(state.bombs[player]) + 1;
    state.turn_count = Number(state.turn_count) + 1;
    var stole = stealPe(state, player, 1 - player, 1);
    events.push({
      type: 'bomb', player: player, month: month, cards: three.concat([floorIds[0]]), pe_stolen: stole,
      message: '💥 ' + MONTH_NAMES[month] + '월 폭탄! 4장을 한꺼번에 가져오고 상대 피 한 장을 뺏습니다. 두 번 더 뒤집습니다.'
    });
    var paused = false;
    for (var i = 0; i < 2; i++) {
      if (!state.deck.length) break;
      if (drawOne(state, player, { played: null, play_matched: false }, events) === 'pause') { paused = true; break; }
    }
    pushEvents(state, events);
    if (paused) return; // 두 번 뒤집은 패가 바닥 2장과 맞아 플레이어 선택을 기다림
    finishTurn(state, player, events, { floorBefore: floorBefore });
    pushEvents(state, events);
  }

  /* 바닥에 같은 월 2장일 때 뒤집은 패로 맞추기 — 플레이어가 고른 바닥 패로 짝을 맺는다 */
  function applyChoose(state, player, floorCardId) {
    var pc = state.pending_choice;
    if (state.phase !== 'choose' || !pc) throw MatgoError('지금은 패를 고를 때가 아닙니다.', 409, 'not_choosing');
    if (Number(pc.player) !== player || Number(state.turn) !== player) throw MatgoError('상대 차례입니다. 잠시 기다려 주세요.', 409, 'not_your_turn');
    if (typeof floorCardId !== 'string' || (pc.options || []).indexOf(floorCardId) < 0) {
      throw MatgoError('바닥에서 고른 패가 이 월과 맞지 않습니다.', 400, 'bad_floor_choice');
    }
    var events = [];
    var floorBefore = state.floor.length;
    var drawn = CARDS_BY_ID[pc.card];
    var chosen = CARDS_BY_ID[floorCardId];
    state.pending_choice = null;
    state.phase = 'turn';
    state.turn = player;
    state.floor.splice(state.floor.indexOf(floorCardId), 1);
    capture(state, player, floorCardId);
    capture(state, player, pc.card);
    state.last_capturer = player;
    events.push({
      type: 'choose', player: player, card: pc.card, floor_card: floorCardId, result: 'match',
      captured: [floorCardId, pc.card],
      message: drawn.name + ' ↔ ' + chosen.name + ' 짝 맞춤! ' + chosen.name + ' · ' + drawn.name + ' 획득'
    });
    pushEvents(state, events);
    finishTurn(state, player, events, { floorBefore: floorBefore });
    pushEvents(state, events);
  }

  function applyGo(state, player) {
    if (state.phase !== 'go_stop' || Number(state.turn) !== player) throw MatgoError('지금은 고를 외칠 수 없습니다.', 409, 'cannot_go');
    if (!canGoStop(state, player)) throw MatgoError('7점 이상이고 이전 고보다 점수가 높아야 고를 외칠 수 있습니다.', 400, 'score_too_low');
    if (!state.hands[player].length) throw MatgoError('손에 패가 없으면 고를 외칠 수 없습니다. 스톱하거나 나가리입니다.', 400, 'no_cards_left');
    var raw = Number(rawScore(state, player).total);
    state.go_count[player] = Number(state.go_count[player]) + 1;
    state.go_threshold[player] = raw;
    var nextP = 1 - player;
    // 상대가 손패를 다 써서 낼 패가 없으면(예: 폭탄으로 내 손패만 먼저 다 쓴 경우) 건너뛰고 내가 이어서 친다
    var skipP = !state.hands[nextP].length ? nextP : null;
    state.turn = skipP === null ? nextP : player;
    state.phase = 'turn';
    pushEvent(state, {
      type: 'go', player: player, go_count: state.go_count[player], score: raw + Number(state.go_count[player]),
      skip: skipP,
      message: '고! (' + state.go_count[player] + '고) — 점수 +' + state.go_count[player] + ', 한 판 더 갑니다!'
        + (skipP === null ? '' : ' 상대가 낼 패가 없어 이어서 칩니다.')
    });
  }

  function applyStop(state, player) {
    if (state.phase !== 'go_stop' || Number(state.turn) !== player) throw MatgoError('지금은 스톱할 수 없습니다.', 409, 'cannot_stop');
    if (!canGoStop(state, player)) throw MatgoError('7점 이상이고 이전 고보다 점수가 높아야 스톱할 수 있습니다.', 400, 'score_too_low');
    settleStop(state, player);
  }

  function applyGujin(state, player, pref) {
    if (state.phase !== 'turn' || Number(state.turn) !== player) throw MatgoError('국진 선택은 자기 차례에만 바꿀 수 있습니다.', 409, 'not_your_turn');
    if (['auto', 'yeolkkeut', 'pi'].indexOf(pref) < 0) throw MatgoError('국진 선택 값이 올바르지 않습니다.', 400, 'bad_gujin');
    state.gujin_pref[player] = pref;
    var label = pref === 'auto' ? '자동(점수가 높은 쪽)' : (pref === 'yeolkkeut' ? '열끗' : '쌍피');
    pushEvent(state, { type: 'gujin', player: player, pref: pref, message: '9월 국진 사용법을 바꿨습니다: ' + label });
  }

  function applyRematch(state, player, opts) {
    if (state.phase !== 'round_over') throw MatgoError('판이 끝난 뒤에만 다시 대전할 수 있습니다.', 409, 'round_not_over');
    state.rematch[player] = true;
    pushEvent(state, { type: 'rematch_wait', player: player, message: '재대전을 신청했습니다. 상대를 기다리는 중…' });
    if (state.rematch[0] && state.rematch[1]) {
      var nextDealer = 1 - Number(state.dealer);
      startRound(state, Object.assign({ dealer: nextDealer }, opts || {}));
    }
  }

  function applyAction(state, player, action, opts) {
    if (!state.joined[player]) throw MatgoError('이 방의 플레이어가 아닙니다.', 403, 'not_player');
    if (state.phase === 'waiting') throw MatgoError('상대가 입장하길 기다리는 중입니다.', 409, 'waiting_for_opponent');
    var kind = String(action.type || '').trim().toLowerCase();
    if (kind === 'play') applyPlay(state, player, String(action.card || ''), action.floor_choice);
    else if (kind === 'choose') applyChoose(state, player, String(action.card || action.floor_card || ''));
    else if (kind === 'shake') applyShake(state, player, action.month);
    else if (kind === 'bomb') applyBomb(state, player, action.month);
    else if (kind === 'go') applyGo(state, player);
    else if (kind === 'stop') applyStop(state, player);
    else if (kind === 'gujin') applyGujin(state, player, String(action.pref || action.gujin || 'auto'));
    else if (kind === 'rematch') applyRematch(state, player, opts);
    else throw MatgoError('알 수 없는 행동입니다.', 400, 'unknown_action');
    state.updated_at = Date.now() / 1000;
  }

  /* ------------------------------------------------------------ 마스킹 */
  function publicScores(state) {
    var out = {};
    [0, 1].forEach(function (p) {
      var s = Object.assign({}, rawScore(state, p));
      s.go_count = Number(state.go_count[p]);
      s.go_threshold = Number(state.go_threshold[p]);
      s.display_total = Number(s.total) + Number(state.go_count[p]);
      out[String(p)] = s;
    });
    return out;
  }

  function maskState(state, player) {
    var other = 1 - player;
    return {
      room_code: state.room_code,
      round: Number(state.round),
      phase: state.phase,
      turn: Number(state.turn),
      dealer: Number(state.dealer),
      you: player,
      joined: state.joined.slice(),
      names: Object.assign({}, state.names),
      hand: state.hands[player].slice(),
      hand_count: { '0': state.hands[0].length, '1': state.hands[1].length },
      opponent_hand_count: state.hands[other].length,
      floor: state.floor.slice(),
      deck_count: state.deck.length,
      captured: {
        '0': { gwang: state.captured[0].gwang.slice(), yeolkkeut: state.captured[0].yeolkkeut.slice(), tti: state.captured[0].tti.slice(), pi: state.captured[0].pi.slice() },
        '1': { gwang: state.captured[1].gwang.slice(), yeolkkeut: state.captured[1].yeolkkeut.slice(), tti: state.captured[1].tti.slice(), pi: state.captured[1].pi.slice() }
      },
      scores: publicScores(state),
      shakes: { '0': state.shakes[0].map(Number), '1': state.shakes[1].map(Number) },
      bombs: { '0': Number(state.bombs[0]), '1': Number(state.bombs[1]) },
      bbuck: { '0': Number(state.bbuck[0]), '1': Number(state.bbuck[1]) },
      bbuck_floor: Object.assign({}, state.bbuck_floor),
      pending_choice: state.pending_choice ? JSON.parse(JSON.stringify(state.pending_choice)) : null,
      gujin_pref: { '0': state.gujin_pref[0], '1': state.gujin_pref[1] },
      last_actor: state.last_actor,
      last_capturer: state.last_capturer,
      turn_count: Number(state.turn_count),
      seq: Number(state.seq),
      events: state.events.slice(-16),
      result: state.result ? JSON.parse(JSON.stringify(state.result)) : null,
      rematch: { '0': !!state.rematch[0], '1': !!state.rematch[1] },
      legal: legalMoves(state, player),
      waiting: state.phase === 'waiting'
    };
  }

  /* ------------------------------------------------------------ 로컬(AI) 대전 */
  function createLocalState(names, seed) {
    var st = newRoomState('AI');
    st.joined = [true, true];
    st.names = { 0: (names && names[0]) || '나', 1: (names && names[1]) || 'AI' };
    st._rngSeed = seed;
    startRound(st, { seed: seed, dealer: 0 });
    return st;
  }

  return {
    MIN_STOP_SCORE: MIN_STOP_SCORE,
    CARDS_BY_ID: CARDS_BY_ID,
    DECK_IDS: DECK_IDS,
    MONTH_NAMES: MONTH_NAMES,
    MatgoError: MatgoError,
    emptyCaptured: emptyCaptured,
    scoreCaptured: scoreCaptured,
    publicScores: publicScores,
    legalMoves: legalMoves,
    canGoStop: canGoStop,
    rawScore: rawScore,
    newRoomState: newRoomState,
    startRound: startRound,
    startRoundWithDeck: startRoundWithDeck,
    applyPlay: applyPlay,
    applyChoose: applyChoose,
    applyShake: applyShake,
    applyBomb: applyBomb,
    applyGo: applyGo,
    applyStop: applyStop,
    applyGujin: applyGujin,
    applyRematch: applyRematch,
    applyAction: applyAction,
    settleStop: settleStop,
    maskState: maskState,
    createLocalState: createLocalState,
    mulberry32: mulberry32
  };
});
