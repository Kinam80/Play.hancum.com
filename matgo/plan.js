/* =====================================================================
   치매예방 한판 맞고 — 바닥 슬롯 · 한 턴 연출 계획 (순수 로직 · Node 테스트용)
   ---------------------------------------------------------------------
   · 바닥은 1~12월 고정 슬롯 12칸: 패가 늘고 줄어도 다른 달의 패가 움직이지 않는다.
     같은 달 패가 여러 장이면 같은 슬롯 안에 조금씩 어긋나게 겹쳐 쌓인다.
   · 엔진 이벤트(pre → post)를 화면이 따라갈 수 있는 단계(stage) 목록으로 바꾼다.
       1) 손패 내기  "탁!"   (play / bomb)
       2) 더미 뒤집기 "착! → 탁!" (draw)
       3) 먹은 패 정리 "쓰윽!" (capture / floor_left)
   · app.js 는 이 단계를 그대로 재생하고, 테스트는 같은 계획을 검사한다.
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./cards.js'));
  else root.MatgoPlan = factory(root.MatgoCards);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';

  var SLOT_COUNT = 12;
  var SLOT_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  // 한 박자씩 눈으로 따라갈 수 있는 시간(ms) — 브리프 기준(내기 240 · 뒤집기 260 대기)
  var TIMING = {
    PLAY_FLY: 140, PLAY_HOLD: 240,
    DRAW_FLY: 170, DRAW_HOLD: 260,
    BONUS_FLY: 190, BONUS_HOLD: 220,
    SWEEP_FLY: 185, SWEEP_HOLD: 220,
    BOMB_FLY: 130, BOMB_STAGGER: 70, BOMB_HOLD: 260,
    EVENT_HOLD: 120
  };

  /* 월 → 고정 슬롯(0~11). 1월=0, 12월=11 */
  function slotIndexForMonth(month) {
    return (month >= 1 && month <= 12) ? month - 1 : -1;
  }

  /* 바닥 패 배열을 12개 슬롯으로 나눈 것 — 달마다 제자리, 순서는 바닥에 놓인 순서 */
  function groupFloorByMonth(floor) {
    var slots = [];
    for (var i = 0; i < SLOT_COUNT; i++) slots.push([]);
    (floor || []).forEach(function (id) {
      var c = C.CARD_MAP[id];
      if (!c) return;
      var idx = slotIndexForMonth(c.month);
      if (idx >= 0) slots[idx].push(id);
    });
    return slots;
  }

  function kindGroup(id) {
    var c = C.CARD_MAP[id];
    var k = c && c.kind;
    if (k === 'gujin') return 'yeolkkeut';
    if (k === 'bonus') return 'pi';
    if (k === 'gwang' || k === 'yeolkkeut' || k === 'tti' || k === 'pi') return k;
    return 'pi';
  }

  function cloneCaptured(c) {
    var out = {};
    ['0', '1'].forEach(function (p) {
      var src = (c && c[p]) || {};
      out[p] = {
        gwang: (src.gwang || []).slice(),
        yeolkkeut: (src.yeolkkeut || []).slice(),
        tti: (src.tti || []).slice(),
        pi: (src.pi || []).slice()
      };
    });
    return out;
  }

  function cloneState(st) {
    return { floor: st.floor.slice(), captured: cloneCaptured(st.captured), deck: st.deck };
  }

  /**
   * preView(그 전 화면 상태) → postView(새 상태) 사이의 엔진 이벤트를 단계 목록으로 바꾼다.
   * events 는 seq 오름차순.
   * 반환: { stages:[...], pre:{floor,captured,deck} }
   *   stage.kind : 'place' | 'bonus' | 'bomb' | 'capture' | 'event'
   *   stage.state: 이 단계가 끝난 뒤의 화면 상태 스냅샷 { floor, captured, deck }
   */
  function buildPlan(preView, postView, events) {
    var you = Number(postView && postView.you !== undefined ? postView.you : 0);
    var cur = {
      floor: (preView.floor || []).slice(),
      captured: cloneCaptured(preView.captured),
      deck: Number(preView.deck_count) || 0
    };
    var stages = [];
    var pending = [];   // 바닥에서 걷어들일 패(짝이 맞아 겹친 패·폭탄 4장 등)
    var steals = [];    // 상대 피 → 이번 차례 사람
    var gives = [];     // 이번 차례 사람 피 → 상대 (뻑)
    var actor = you;

    function snap() { return cloneState(cur); }
    function push(stage) { stage.state = snap(); stages.push(stage); }

    function flushCapture(message, label, banner) {
      if (!pending.length && !steals.length && !gives.length) return;
      var p = actor;
      var ps = String(p), os = String(1 - p);
      var cards = pending.slice();
      cards.forEach(function (id) {
        var i = cur.floor.indexOf(id);
        if (i >= 0) cur.floor.splice(i, 1);
      });
      steals.forEach(function (id) {
        var from = cur.captured[os].pi;
        var i = from.indexOf(id);
        if (i >= 0) { from.splice(i, 1); cur.captured[ps].pi.push(id); }
      });
      gives.forEach(function (id) {
        var from = cur.captured[ps].pi;
        var i = from.indexOf(id);
        if (i >= 0) { from.splice(i, 1); cur.captured[os].pi.push(id); }
      });
      cards.forEach(function (id) { cur.captured[ps][kindGroup(id)].push(id); });
      push({
        kind: 'capture', player: p, cards: cards,
        steal: steals.slice(), give: gives.slice(),
        startSfx: cards.length ? ['sweep'] : [], sfx: [],
        label: cards.length ? (label || '쓰윽!') : null,
        banner: banner || null,
        wait: TIMING.SWEEP_HOLD, message: message || null, seq: null
      });
      pending = []; steals = []; gives = [];
    }

    (events || []).forEach(function (ev) {
      var t = ev.type;
      if (t === 'play') {
        actor = Number(ev.player);
        var card = ev.card;
        var def = C.CARD_MAP[card];
        if (!def) return;
        var p = String(actor);
        if (ev.result === 'bonus') {
          cur.captured[p].pi.push(card);
          push({
            kind: 'bonus', player: actor, card: card, month: 0,
            from: actor === you ? 'hand' : 'opp', flip: false,
            startSfx: [], sfx: ['bonus'], label: '보너스!',
            wait: TIMING.BONUS_HOLD, message: ev.message || null, seq: ev.seq
          });
          return;
        }
        cur.floor.push(card);
        var pairedPlay = ev.result === 'match' || ev.result === 'bbuck_eat';
        if (pairedPlay) (ev.captured || []).forEach(function (id) { pending.push(id); });
        (ev.pe_stolen || []).forEach(function (id) { steals.push(id); });
        push({
          kind: 'place', player: actor, card: card, month: def.month,
          from: actor === you ? 'hand' : 'opp', flip: false,
          result: ev.result, startSfx: [], sfx: ['slap'], label: '탁!',
          pairTop: pairedPlay ? card : null,
          wait: TIMING.PLAY_HOLD, message: ev.message || null, seq: ev.seq
        });
        return;
      }

      if (t === 'draw') {
        actor = Number(ev.player);
        var dp = String(actor);
        if (!ev.card) return; // 더미가 비었을 때(empty)
        var dcard = ev.card;
        var ddef = C.CARD_MAP[dcard];
        if (!ddef) return;
        var r = ev.result;
        cur.deck = Math.max(0, cur.deck - 1);
        if (r === 'bonus') {
          cur.captured[dp].pi.push(dcard);
          push({
            kind: 'bonus', player: actor, card: dcard, month: 0,
            from: 'deck', flip: true,
            startSfx: ['flip'], sfx: ['bonus'], label: '보너스!',
            wait: TIMING.BONUS_HOLD, message: ev.message || null, seq: ev.seq
          });
          return;
        }
        cur.floor.push(dcard);
        if (r === 'bbuck') {
          // 앞서 맞췄던 두 장이 바닥으로 되돌아와 3장이 깔림 → 걷어들일 것 취소
          pending = []; steals = [];
          (ev.pe_given || []).forEach(function (id) { gives.push(id); });
          push({
            kind: 'place', player: actor, card: dcard, month: ddef.month,
            from: 'deck', flip: true, result: 'bbuck',
            startSfx: ['flip'], sfx: ['slap', 'buck'], label: '뻑!',
            pairTop: null, wait: TIMING.DRAW_HOLD, message: ev.message || null, seq: ev.seq
          });
          flushCapture(null);
          return;
        }
        if (r === 'floor') {
          push({
            kind: 'place', player: actor, card: dcard, month: ddef.month,
            from: 'deck', flip: true, result: 'floor',
            startSfx: ['flip'], sfx: ['slap'], label: '착! → 탁!',
            pairTop: null, wait: TIMING.DRAW_HOLD, message: ev.message || null, seq: ev.seq
          });
          return;
        }
        if (r === 'choice') {
          // 뒤집은 패가 바닥의 같은 월 2장과 맞았다 — 플레이어가 고를 때까지 바닥에 내려놓고 기다린다
          push({
            kind: 'place', player: actor, card: dcard, month: ddef.month,
            from: 'deck', flip: true, result: 'choice',
            startSfx: ['flip'], sfx: ['slap'], label: '착! → 고르기',
            pairTop: null, wait: TIMING.DRAW_HOLD, message: ev.message || null, seq: ev.seq
          });
          return;
        }
        // match · jjok · ddadak · bbuck_eat → 겹쳐 놓고 나중에 한꺼번에 쓸어 담는다
        (ev.captured || []).forEach(function (id) { pending.push(id); });
        (ev.pe_stolen || []).forEach(function (id) { steals.push(id); });
        var special = r === 'jjok' || r === 'ddadak' || r === 'bbuck_eat';
        var lab = r === 'jjok' ? '쪽!' : (r === 'ddadak' ? '따닥!' : (r === 'bbuck_eat' ? '뻑 먹기!' : '착! → 탁!'));
        push({
          kind: 'place', player: actor, card: dcard, month: ddef.month,
          from: 'deck', flip: true, result: r,
          startSfx: ['flip'], sfx: special ? ['slap', 'special'] : ['slap'],
          label: lab, pairTop: dcard,
          wait: TIMING.DRAW_HOLD, message: ev.message || null, seq: ev.seq
        });
        return;
      }

      if (t === 'bomb') {
        actor = Number(ev.player);
        var addCards = (ev.cards || []).filter(function (id) { return cur.floor.indexOf(id) < 0; });
        addCards.forEach(function (id) { cur.floor.push(id); });
        (ev.cards || []).forEach(function (id) { pending.push(id); });
        (ev.pe_stolen || []).forEach(function (id) { steals.push(id); });
        push({
          kind: 'bomb', player: actor, month: Number(ev.month),
          addCards: addCards, cards: (ev.cards || []).slice(),
          startSfx: ['fan'], sfx: ['bomb'], label: '폭탄!',
          wait: TIMING.BOMB_HOLD, message: ev.message || null, seq: ev.seq
        });
        flushCapture(null);
        return;
      }

      if (t === 'floor_left') {
        actor = Number(ev.player);
        flushCapture(null);
        var leftovers = (ev.cards || []).slice();
        var op = String(actor);
        leftovers.forEach(function (id) {
          var i = cur.floor.indexOf(id);
          if (i >= 0) cur.floor.splice(i, 1);
          cur.captured[op][kindGroup(id)].push(id);
        });
        push({
          kind: 'capture', player: actor, cards: leftovers, steal: [], give: [],
          startSfx: leftovers.length ? ['sweep'] : [], sfx: [], label: '쓰윽!',
          wait: TIMING.SWEEP_HOLD, message: ev.message || null, seq: ev.seq
        });
        return;
      }

      if (t === 'choose') {
        // 선택 대기(pending_choice)를 플레이어가 고른 1장으로 맞춘다 — 고른 패 + 뒤집은 패만 회수, 나머지 1장은 바닥에 남는다
        actor = Number(ev.player);
        (ev.captured || []).forEach(function (id) { pending.push(id); });
        (ev.pe_stolen || []).forEach(function (id) { steals.push(id); });
        flushCapture(ev.message || null, '쓰윽!');
        return;
      }

      if (t === 'sweep') {
        // 쓸(판쓸이) — 이번 차례에 먹은 패를 쓸어 담고 상대 피 1장을 함께 뺏는다
        actor = Number(ev.player);
        (ev.pe_stolen || []).forEach(function (id) { steals.push(id); });
        flushCapture(ev.message || null, '쓸!', '쓸!');
        return;
      }

      if (t === 'shake') {
        push({ kind: 'event', evType: 'shake', player: Number(ev.player), month: ev.month, sfx: ['shake'], label: '흔들기!', wait: TIMING.EVENT_HOLD, message: ev.message || null, seq: ev.seq });
        return;
      }
      if (t === 'go') {
        push({ kind: 'event', evType: 'go', player: Number(ev.player), goCount: Number(ev.go_count) || 1, sfx: ['go'], label: (Number(ev.go_count) || 1) + '고!', wait: 420, message: ev.message || null, seq: ev.seq });
        return;
      }
      if (t === 'gujin') {
        push({ kind: 'event', evType: 'gujin', player: Number(ev.player), sfx: ['tap'], label: null, wait: 0, message: ev.message || null, seq: ev.seq });
        return;
      }
      if (t === 'turn' || t === 'go_stop_prompt') {
        flushCapture(null);
        return;
      }
      if (t === 'round_over') {
        flushCapture(null);
        push({ kind: 'event', evType: 'round_over', player: ev.result && ev.result.winner !== null && ev.result.winner !== undefined ? Number(ev.result.winner) : null, sfx: [], label: null, wait: 0, message: ev.message || null, seq: ev.seq });
        return;
      }
      if (t === 'rematch_wait') {
        push({ kind: 'event', evType: 'rematch_wait', sfx: [], label: null, wait: 0, message: ev.message || null, seq: ev.seq });
        return;
      }
      // 그 밖의 이벤트(round_start 등)는 메시지만
      push({ kind: 'event', evType: t || 'event', sfx: [], label: null, wait: 0, message: ev.message || null, seq: ev.seq });
    });
    flushCapture(null);
    return { pre: { floor: (preView.floor || []).slice(), captured: cloneCaptured(preView.captured), deck: Number(preView.deck_count) || 0 }, stages: stages };
  }

  return {
    SLOT_COUNT: SLOT_COUNT,
    SLOT_MONTHS: SLOT_MONTHS,
    TIMING: TIMING,
    slotIndexForMonth: slotIndexForMonth,
    groupFloorByMonth: groupFloorByMonth,
    kindGroup: kindGroup,
    cloneCaptured: cloneCaptured,
    buildPlan: buildPlan
  };
});
