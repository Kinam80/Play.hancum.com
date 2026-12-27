/* =====================================================================
   치매예방 한판 맞고 — AI 상대 (초급 / 중급 / 고수)
   ---------------------------------------------------------------------
   chooseAction(state, player, difficulty, rng) → { type, card?, floor_choice?, month? }
   · easy(초급)   : 거의 무작위로 내고, 흔들기·폭탄·고를 쓰지 않으며 7점이면 스톱
   · medium(중급) : 먹을 수 있는 패·점수 높은 패 위주, 폭탄/흔들기 조금, 7점이면 스톱
   · hard(고수)   : 족보 완성·점수 기대값 계산, 흔들기·폭탄 활용, 7~9점은 상황 따라 고!
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./cards.js'), require('./engine.js'));
  else root.MatgoAI = factory(root.MatgoCards, root.MatgoEngine);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C, E) {
  'use strict';

  var BY_ID = C.CARD_MAP;

  function cardValue(id) {
    var c = BY_ID[id];
    if (!c) return 0;
    if (c.kind === 'bonus') return 8;
    if (c.kind === 'gwang') return c.rain ? 7 : 10;
    if (c.kind === 'gujin') return 6;
    if (c.kind === 'yeolkkeut') return c.bird ? 8 : 7;
    if (c.kind === 'tti') return 6;
    if (c.ssang) return 5;
    return 1; // 일반 피
  }

  function cloneCaptured(cap) {
    return { gwang: cap.gwang.slice(), yeolkkeut: cap.yeolkkeut.slice(), tti: cap.tti.slice(), pi: cap.pi.slice() };
  }

  function addToCaptured(cap, id) {
    var c = BY_ID[id];
    if (!c) return;
    var key = c.kind === 'gujin' ? 'yeolkkeut' : (c.kind === 'bonus' ? 'pi' : c.kind);
    if (cap[key]) cap[key].push(id);
  }

  function pickFloorChoice(state, cardId) {
    var month = BY_ID[cardId].month;
    var matches = state.floor.filter(function (cid) { return BY_ID[cid].month === month; });
    if (!matches.length) return undefined;
    // 값이 가장 높은 바닥 패를 고릅니다(같은 달이라 결과는 같지만 표시용).
    matches.sort(function (a, b) { return cardValue(b) - cardValue(a); });
    return matches[0];
  }

  function playScore(state, player, cardId, difficulty) {
    var card = BY_ID[cardId];
    var matches = state.floor.filter(function (cid) { return BY_ID[cid].month === card.month; });
    var before = E.scoreCaptured(state.captured[player], state.gujin_pref[player]);
    var floorPick = matches.length ? pickFloorChoice(state, cardId) : null;

    // 였던 점수 → 이 카드로 얻는 즉시 점수 증가
    var sim = cloneCaptured(state.captured[player]);
    addToCaptured(sim, cardId);
    if (card.kind === 'bonus') {
      // 보너스 패는 피 값 + 한 번 더 뒤집기
      return 6 + card.pe_value * 2;
    }
    if (floorPick) {
      addToCaptured(sim, floorPick);
      var after = E.scoreCaptured(sim, state.gujin_pref[player]);
      var delta = Math.max(0, after.total - before.total);
      var gain = 7 + delta * 12 + cardValue(cardId) + cardValue(floorPick) * 1.5;
      // 바닥에 같은 달이 2장이면 하나만 먹고 하나는 남음 → 상대에게 열려 있음
      if (matches.length >= 2) gain -= 2.5;
      if (difficulty === 'medium') gain += (Math.random() - 0.5) * 3;
      return gain;
    }
    // 못 먹는 패: 손에서 버리는 비용 + 상대에게 줄 위험
    var cost = cardValue(cardId) * 1.2;
    // 상대가 그 달을 먹고 있을수록 버리면 아깝다 (이미 먹은 패 가치 무시하지만 단순화)
    var oppCap = state.captured[1 - player];
    var threat = 0;
    if (card.kind === 'gwang') threat = 2.5;
    if (card.kind === 'yeolkkeut' && card.bird) threat = 2;
    if (card.kind === 'tti' && card.band) threat = 1.5;
    if (difficulty === 'medium') cost += (Math.random() - 0.5) * 4;
    if (difficulty === 'hard') {
      // 같은 달 패가 바닥에 없으니 2장 더 남아 상대가 먹을 가능성
      threat += 1;
    }
    return -cost - threat * 0.4;
  }

  function choosePlay(state, player, difficulty, rng) {
    var hand = state.hands[player].slice();
    if (!hand.length) return null;
    var legal = E.legalMoves(state, player);

    // 흔들기 / 폭탄
    if (difficulty !== 'easy') {
      if (legal.bomb_months.length) {
        return { type: 'bomb', month: legal.bomb_months[0] };
      }
      if (legal.shake_months.length) {
        var pickMonth = null;
        for (var i = 0; i < legal.shake_months.length; i++) {
          var m = legal.shake_months[i];
          var hasFloor4th = state.floor.some(function (cid) { return BY_ID[cid].month === m; });
          var valuable = [1, 2, 3, 8, 9, 11, 12].indexOf(m) >= 0;
          if (hasFloor4th || (difficulty === 'hard') || (valuable && rng() < 0.5)) { pickMonth = m; break; }
        }
        if (pickMonth !== null) return { type: 'shake', month: pickMonth };
      }
    } else if (legal.bomb_months.length && rng() < 0.5) {
      return { type: 'bomb', month: legal.bomb_months[0] };
    }

    if (difficulty === 'easy') {
      // 쉬움: 무작위, 가끔 보너스/광은 아낌
      var idx = Math.floor(rng() * hand.length);
      var cid = hand[idx];
      return { type: 'play', card: cid, floor_choice: pickFloorChoice(state, cid) };
    }

    var best = hand[0], bestScore = -Infinity;
    for (var k = 0; k < hand.length; k++) {
      var sc = playScore(state, player, hand[k], difficulty);
      if (sc > bestScore) { bestScore = sc; best = hand[k]; }
    }
    return { type: 'play', card: best, floor_choice: pickFloorChoice(state, best) };
  }

  function chooseGoStop(state, player, difficulty, rng) {
    var legal = E.legalMoves(state, player);
    var raw = E.scoreCaptured(state.captured[player], state.gujin_pref[player]).total;
    var goN = Number(state.go_count[player]);
    if (difficulty === 'easy' || difficulty === 'medium') {
      return { type: legal.can_stop ? 'stop' : 'go' };
    }
    // 고수: 10점 이상이면 바로 스톱, 7~9점이면 고를 부를지 고민
    if (legal.can_stop && (raw >= 10 || goN >= 2 || !legal.can_go || state.hands[player].length <= 1)) {
      return { type: 'stop' };
    }
    if (legal.can_go && raw <= 9 && goN < 3) {
      // 손에 점수 높은 패가 남아 있으면 고!
      var hasStrong = state.hands[player].some(function (cid) { return cardValue(cid) >= 7; });
      if (hasStrong && rng() < 0.75) return { type: 'go' };
      if (goN === 0 && rng() < 0.35) return { type: 'go' };
    }
    return { type: 'stop' };
  }

  function chooseAction(state, player, difficulty, rng) {
    rng = rng || Math.random;
    if (Number(state.turn) !== player) return null;
    if (state.phase === 'choose') {
      // 바닥에 같은 월 2장 중 어느 것을 가져갈지 고르는 차례 — 점수 가치가 높은 패를 고릅니다
      var pc = state.pending_choice;
      if (!pc || !pc.options || !pc.options.length) return null;
      var opts = pc.options.slice().sort(function (a, b) { return cardValue(b) - cardValue(a); });
      return { type: 'choose', card: opts[0] };
    }
    if (state.phase === 'go_stop') return chooseGoStop(state, player, difficulty, rng);
    if (state.phase === 'turn') {
      var act = choosePlay(state, player, difficulty, rng);
      if (act) return act;
    }
    return null;
  }

  return { chooseAction: chooseAction, cardValue: cardValue };
});
