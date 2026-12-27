/* 치매예방 한판 맞고 — 브라우저 규칙 엔진 + AI 자동 테스트 (node matgo/tests/engine.test.cjs) */
'use strict';

const assert = require('assert');
const C = require('../cards.js');
const E = require('../engine.js');
const AI = require('../ai.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('  ✓ ' + name);
  } catch (err) {
    console.error('  ✗ ' + name);
    throw err;
  }
}

function cap(extra) {
  const c = E.emptyCaptured();
  if (extra) for (const k in extra) c[k] = extra[k].slice();
  return c;
}

function stateWith(hand0, hand1, floor, deck, opts) {
  opts = opts || {};
  const st = E.newRoomState('1234');
  st.joined = [true, true];
  st.round = 1;
  st.phase = opts.phase || 'turn';
  st.turn = opts.turn === undefined ? 0 : opts.turn;
  st.dealer = st.turn;
  st.hands = { 0: hand0.slice(), 1: hand1.slice() };
  st.floor = floor.slice();
  st.deck = deck.slice();
  st.captured = { 0: cap(opts.cap0), 1: cap(opts.cap1) };
  return st;
}

console.log('▶ 패 구성');
test('48장 화투 + 보너스 2장 = 50장', () => {
  assert.strictEqual(C.CARDS.length, 50);
  assert.strictEqual(new Set(C.DECK_IDS).size, 50);
  const months = {};
  const kinds = {};
  for (const c of C.CARDS) {
    months[c.month] = (months[c.month] || 0) + 1;
    kinds[c.kind] = (kinds[c.kind] || 0) + 1;
  }
  for (let m = 1; m <= 12; m++) assert.strictEqual(months[m], 4, m + '월');
  assert.strictEqual(months[0], 2);
  assert.strictEqual(kinds.gwang, 5);
  assert.strictEqual(kinds.yeolkkeut, 8);
  assert.strictEqual(kinds.gujin, 1);
  assert.strictEqual(kinds.tti, 10);
  assert.strictEqual(kinds.pi, 24);
  assert.strictEqual(kinds.bonus, 2);
});

test('모든 카드가 SVG로 그려진다', () => {
  for (const c of C.CARDS) {
    const svg = C.cardSvg(c.id);
    assert(svg.startsWith('<svg') && svg.endsWith('</svg>'), c.id);
    if (c.kind !== 'bonus') assert(svg.includes('m-num'), c.id);
  }
  assert(C.cardBackSvg().includes('<svg'));
});

console.log('▶ 족보 점수');
test('광 3/비3/4/5광', () => {
  assert.strictEqual(E.scoreCaptured(cap({ gwang: ['hw01_gwang', 'hw03_gwang', 'hw08_gwang'] })).gwang, 3);
  assert.strictEqual(E.scoreCaptured(cap({ gwang: ['hw01_gwang', 'hw03_gwang', 'hw12_gwang'] })).gwang, 2);
  assert.strictEqual(E.scoreCaptured(cap({ gwang: ['hw01_gwang', 'hw03_gwang', 'hw08_gwang', 'hw12_gwang'] })).gwang, 4);
  assert.strictEqual(E.scoreCaptured(cap({ gwang: ['hw01_gwang', 'hw03_gwang', 'hw08_gwang', 'hw11_gwang', 'hw12_gwang'] })).total, 15);
});
test('열끗 5장 + 고도리', () => {
  const s = E.scoreCaptured(cap({ yeolkkeut: ['hw02_yeol', 'hw04_yeol', 'hw08_yeol', 'hw05_yeol', 'hw06_yeol'] }));
  assert.strictEqual(s.yeolkkeut_count, 5);
  assert.strictEqual(s.godeori, true);
  assert.strictEqual(s.yeolkkeut, 6);
  const s7 = E.scoreCaptured(cap({ yeolkkeut: ['hw02_yeol', 'hw04_yeol', 'hw08_yeol', 'hw05_yeol', 'hw06_yeol', 'hw07_yeol', 'hw10_yeol'] }));
  assert.strictEqual(s7.yeolkkeut, 8);
});
test('홍단·청단·초단, 비띠는 초단 아님, 띠 5장', () => {
  assert.strictEqual(E.scoreCaptured(cap({ tti: ['hw01_hongdan', 'hw02_hongdan', 'hw03_hongdan'] })).tti, 3);
  assert.strictEqual(E.scoreCaptured(cap({ tti: ['hw06_cheongdan', 'hw09_cheongdan', 'hw10_cheongdan'] })).tti, 3);
  assert.strictEqual(E.scoreCaptured(cap({ tti: ['hw04_chodan', 'hw05_chodan', 'hw07_chodan'] })).tti, 3);
  const s = E.scoreCaptured(cap({ tti: ['hw04_chodan', 'hw05_chodan', 'hw12_bitti'] }));
  assert.strictEqual(s.chodan, false);
  assert.strictEqual(s.tti, 0);
  assert.strictEqual(E.scoreCaptured(cap({ tti: ['hw01_hongdan', 'hw02_hongdan', 'hw03_hongdan', 'hw04_chodan', 'hw05_chodan'] })).tti, 4);
});
test('피 10장부터 · 쌍피 2 · 보너스 3', () => {
  const ten = [];
  for (let m = 1; m <= 10; m++) ten.push('hw' + String(m).padStart(2, '0') + '_pi_a');
  assert.strictEqual(E.scoreCaptured(cap({ pi: ten })).pi, 1);
  assert.strictEqual(E.scoreCaptured(cap({ pi: ten.slice(0, 9) })).pi, 0);
  const mixed = ten.slice(0, 8).concat(['hw11_ssangpi']);
  assert.strictEqual(E.scoreCaptured(cap({ pi: mixed })).pe_total, 10);
  assert.strictEqual(E.scoreCaptured(cap({ pi: ten.slice(0, 9).concat(['bonus3']) })).pi, 3);
});
test('국진 auto: 더 높은 쪽 선택', () => {
  const yeol = ['hw09_gujin', 'hw05_yeol', 'hw06_yeol', 'hw07_yeol', 'hw10_yeol'];
  const pi9 = [];
  for (let m = 1; m <= 9; m++) pi9.push('hw' + String(m).padStart(2, '0') + '_pi_a');
  const capped = cap({ yeolkkeut: yeol, pi: pi9 });
  const auto = E.scoreCaptured(capped, 'auto');
  assert.strictEqual(auto.gujin_mode, 'pi');
  assert.strictEqual(auto.total, 2);
  const forced = E.scoreCaptured(capped, 'yeolkkeut');
  assert.strictEqual(forced.gujin_mode, 'yeolkkeut');
  assert.strictEqual(forced.total, 1);
  assert.deepStrictEqual(auto.gujin_options, { yeolkkeut_total: 1, pi_total: 2 });
});

console.log('▶ 진행 규칙');
test('쪽 — 두 장 획득 + 상대 피 1장', () => {
  const st = stateWith(['hw01_pi_a', 'hw05_pi_a'], ['hw05_chodan', 'hw06_pi_a'], ['hw02_pi_a', 'hw03_pi_a'], ['hw08_pi_a', 'hw01_pi_b'], { cap1: { pi: ['hw09_pi_a'] } });
  E.applyPlay(st, 0, 'hw01_pi_a');
  assert(st.captured[0].pi.includes('hw01_pi_a') && st.captured[0].pi.includes('hw01_pi_b'));
  assert(st.captured[0].pi.includes('hw09_pi_a'));
  assert(st.events.some((e) => e.result === 'jjok'));
  assert.strictEqual(st.turn, 1);
});
test('따닥 — 4장 획득 + 상대 피 1장', () => {
  const st = stateWith(['hw01_hongdan', 'hw05_pi_a'], ['hw05_chodan', 'hw06_pi_a'], ['hw01_pi_a', 'hw01_pi_b', 'hw02_pi_a'], ['hw04_pi_a', 'hw01_gwang'], { cap1: { pi: ['hw09_pi_a'] } });
  E.applyPlay(st, 0, 'hw01_hongdan', 'hw01_pi_a');
  assert(st.captured[0].pi.includes('hw01_pi_a') && st.captured[0].pi.includes('hw01_pi_b'));
  assert(st.captured[0].gwang.includes('hw01_gwang'));
  assert(st.captured[0].pi.includes('hw09_pi_a'));
  assert(st.events.some((e) => e.result === 'ddadak'));
});
test('뻑 → 3장 바닥 + 피 1장 / 뻑 먹기 → 4장 + 피 1장', () => {
  const st = stateWith(['hw01_hongdan', 'hw05_pi_a', 'hw06_pi_b'], ['hw01_pi_b', 'hw07_pi_a'], ['hw01_pi_a', 'hw02_pi_a', 'hw03_pi_a'], ['hw04_pi_a', 'hw01_gwang'], { cap0: { pi: ['hw09_pi_a'] } });
  E.applyPlay(st, 0, 'hw01_hongdan');
  assert.strictEqual(st.bbuck[0], 1);
  assert.strictEqual(st.floor.filter((c) => C.CARD_MAP[c].month === 1).length, 3);
  assert(st.captured[1].pi.includes('hw09_pi_a'));
  st.deck = ['hw08_pi_a', 'hw10_pi_a'];
  E.applyPlay(st, 1, 'hw01_pi_b');
  assert(st.captured[1].pi.includes('hw01_pi_b') && st.captured[1].pi.includes('hw01_pi_a'));
  assert(st.captured[1].gwang.includes('hw01_gwang'));
  assert(st.captured[1].tti.includes('hw01_hongdan'));
  assert(st.events.some((e) => e.result === 'bbuck_eat'));
  assert.deepStrictEqual(st.bbuck_floor, {});
});
test('바닥 선택이 월과 다르면 오류 + 상태 불변', () => {
  const st = stateWith(['hw01_hongdan', 'hw05_pi_a'], ['hw05_chodan', 'hw06_pi_a'], ['hw01_pi_a', 'hw01_pi_b', 'hw02_pi_a'], ['hw04_pi_a', 'hw07_pi_a']);
  const before = JSON.stringify(st);
  assert.throws(() => E.applyPlay(st, 0, 'hw01_hongdan', 'hw02_pi_a'), /맞지 않습니다/);
  assert.strictEqual(JSON.stringify(st), before);
});
test('흔들기 + 폭탄(두 번 더 뒤집기)', () => {
  const st = stateWith(
    ['hw01_gwang', 'hw01_hongdan', 'hw01_pi_a', 'hw05_pi_a', 'hw05_pi_b', 'hw06_pi_a'],
    ['hw06_pi_b', 'hw07_pi_a', 'hw07_pi_b'],
    ['hw01_pi_b', 'hw02_pi_a', 'hw03_pi_a'],
    ['hw04_pi_a', 'hw05_chodan', 'hw08_pi_a', 'hw10_pi_a'],
    { cap1: { pi: ['hw09_pi_a', 'hw09_pi_b'] } }
  );
  assert.deepStrictEqual(E.legalMoves(st, 0).shake_months, [1]);
  E.applyShake(st, 0, 1);
  assert.deepStrictEqual(E.legalMoves(st, 0).bomb_months, [1]);
  E.applyBomb(st, 0, 1);
  assert(st.captured[0].gwang.includes('hw01_gwang'));
  assert(st.captured[0].tti.includes('hw01_hongdan'));
  assert(st.captured[0].pi.includes('hw09_pi_a'));
  assert(st.floor.includes('hw08_pi_a') && st.floor.includes('hw10_pi_a'));
  assert.strictEqual(st.bombs[0], 1);
  assert.strictEqual(st.turn, 1);
});
test('고·스톱 흐름과 고 보너스', () => {
  const st = stateWith(
    ['hw05_pi_a', 'hw01_hongdan'],
    ['hw07_pi_a', 'hw08_pi_a'],
    ['hw01_pi_a', 'hw02_pi_a', 'hw03_pi_a', 'hw06_pi_a'],
    ['hw04_pi_a', 'hw03_pi_b', 'hw06_pi_b', 'hw10_pi_a', 'hw09_pi_a'],
    {
      cap0: {
        gwang: ['hw03_gwang', 'hw08_gwang', 'hw11_gwang'],
        yeolkkeut: ['hw02_yeol', 'hw04_yeol', 'hw08_yeol'],
        tti: ['hw02_hongdan', 'hw03_hongdan']
      }
    }
  );
  E.applyPlay(st, 0, 'hw05_pi_a');
  assert.strictEqual(st.phase, 'go_stop');
  assert(E.legalMoves(st, 0).can_go && E.legalMoves(st, 0).can_stop);
  E.applyGo(st, 0);
  assert.strictEqual(st.go_count[0], 1);
  assert.strictEqual(st.go_threshold[0], 8);
  assert.strictEqual(st.turn, 1);
  E.applyPlay(st, 1, 'hw07_pi_a');
  assert.strictEqual(st.turn, 0);
  E.applyPlay(st, 0, 'hw01_hongdan');
  assert.strictEqual(st.phase, 'go_stop');
  E.applyStop(st, 0);
  const r = st.result;
  assert.strictEqual(r.winner, 0);
  assert.strictEqual(r.base, 11);
  assert.strictEqual(r.go_bonus, 1);
  assert.strictEqual(r.score_with_go, 12);
  assert.deepStrictEqual(r.multipliers.map((m) => m.name), ['광박']);
  assert.strictEqual(r.final_points, 24);
});
test('고를 외칠 때 상대가 손패를 다 썼으면(폭탄 등) 건너뛰고 내가 이어서 친다', () => {
  const st = stateWith(['hw05_pi_a'], [], ['hw02_pi_a', 'hw03_pi_a'], ['hw04_pi_a', 'hw06_pi_a'], {
    phase: 'go_stop',
    cap0: { gwang: ['hw01_gwang', 'hw03_gwang', 'hw08_gwang'], yeolkkeut: ['hw02_yeol', 'hw04_yeol', 'hw08_yeol'] }
  });
  assert(E.legalMoves(st, 0).can_go);
  E.applyGo(st, 0);
  assert.strictEqual(st.phase, 'turn');
  assert.strictEqual(st.turn, 0, '상대(1) 손이 비었으니 내가 이어서');
  const g = st.events[st.events.length - 1];
  assert.strictEqual(g.type, 'go');
  assert.strictEqual(g.skip, 1);
  E.applyPlay(st, 0, 'hw05_pi_a');
  assert.strictEqual(st.phase, 'round_over');
});

test('나가리', () => {
  const st = stateWith(['hw05_pi_a'], ['hw06_pi_b'], ['hw02_pi_a', 'hw03_pi_a'], ['hw07_pi_a', 'hw08_pi_a']);
  E.applyPlay(st, 0, 'hw05_pi_a');
  E.applyPlay(st, 1, 'hw06_pi_b');
  assert.strictEqual(st.phase, 'round_over');
  assert.strictEqual(st.result.winner, null);
  assert.strictEqual(st.result.reason, 'naegari');
});
test('배수: 고박·멍박·피박·광박·흔들기', () => {
  const st = E.newRoomState('1234');
  st.joined = [true, true]; st.phase = 'go_stop'; st.turn = 0;
  const piW = [];
  for (let m = 1; m <= 9; m++) piW.push('hw' + String(m).padStart(2, '0') + '_pi_a');
  piW.push('hw11_ssangpi');
  st.captured[0] = cap({
    gwang: ['hw01_gwang', 'hw03_gwang', 'hw08_gwang'],
    yeolkkeut: ['hw02_yeol', 'hw04_yeol', 'hw08_yeol', 'hw05_yeol', 'hw06_yeol', 'hw07_yeol', 'hw10_yeol'],
    tti: ['hw01_hongdan', 'hw02_hongdan', 'hw03_hongdan'],
    pi: piW
  });
  st.captured[1] = cap({ pi: ['hw10_pi_a', 'hw10_pi_b', 'hw11_pi_a'] });
  st.go_count[1] = 1;
  st.shakes[0] = [5];
  const r = E.settleStop(st, 0);
  const names = r.multipliers.map((m) => m.name);
  for (const n of ['고박', '멍박', '피박', '광박', '흔들기']) assert(names.includes(n), n);
  assert.strictEqual(r.base, 16);
  assert.strictEqual(r.multiplier_total, 32);
  assert.strictEqual(r.final_points, 512);
});
test('3고 배수', () => {
  const st = E.newRoomState('1234');
  st.joined = [true, true]; st.phase = 'go_stop'; st.turn = 0;
  st.captured[0] = cap({ gwang: ['hw01_gwang', 'hw03_gwang', 'hw08_gwang'] });
  st.captured[1] = cap({ gwang: ['hw12_gwang'], pi: ['hw11_ssangpi'] });
  st.go_count[0] = 3;
  const r = E.settleStop(st, 0);
  assert.strictEqual(r.final_points, 12);
});
test('쓰리뻑 즉시 승리', () => {
  const st = stateWith(['hw01_hongdan', 'hw05_pi_a'], ['hw06_pi_b', 'hw07_pi_a'], ['hw01_pi_a', 'hw02_pi_a'], ['hw04_pi_a', 'hw01_gwang']);
  st.bbuck[0] = 2;
  E.applyPlay(st, 0, 'hw01_hongdan');
  assert.strictEqual(st.phase, 'round_over');
  assert.strictEqual(st.result.reason, 'three_bbuck');
  assert.strictEqual(st.result.final_points, 7);
});

console.log('▶ 규칙 보강 — 뻑 4장 먹기·자뻑·쓸·뒤집은 패 2장 선택');
test('바닥에 같은 월 3장(처음부터 깔린 뻑) + 손패 4번째 패 → 고르지 않고 4장 모두 + 상대 피 1장', () => {
  const st = stateWith(['hw01_gwang', 'hw05_pi_a'], ['hw01_pi_b', 'hw06_pi_a'], ['hw01_hongdan', 'hw01_pi_a', 'hw01_pi_b', 'hw02_pi_a'], ['hw04_pi_a', 'hw07_pi_a'], { cap1: { pi: ['hw09_pi_a'] } });
  assert.strictEqual(st.bbuck_floor['1'], undefined);
  E.applyPlay(st, 0, 'hw01_gwang');
  assert(st.captured[0].gwang.includes('hw01_gwang'));
  assert(st.captured[0].tti.includes('hw01_hongdan'));
  assert(st.captured[0].pi.includes('hw01_pi_a') && st.captured[0].pi.includes('hw01_pi_b'));
  assert(st.captured[0].pi.includes('hw09_pi_a'), '상대 피 1장 뺏기');
  assert(!st.captured[1].pi.includes('hw09_pi_a'));
  assert.strictEqual(st.floor.filter((c) => C.CARD_MAP[c].month === 1).length, 0, '1월 3장 모두 바닥에서 사라짐');
  assert(st.events.some((e) => e.type === 'play' && e.result === 'bbuck_eat'), '뻑 먹기 이벤트');
});
test('바닥 3장 뻑 + 4번째 패에 floor_choice를 함께 보내도 4장 모두 획득(옛 클라이언트 호환)', () => {
  const st = stateWith(['hw01_gwang', 'hw05_pi_a'], ['hw01_pi_b', 'hw06_pi_a'], ['hw01_hongdan', 'hw01_pi_a', 'hw01_pi_b', 'hw02_pi_a'], ['hw04_pi_a', 'hw07_pi_a'], { cap1: { pi: ['hw09_pi_a'] } });
  E.applyPlay(st, 0, 'hw01_gwang', 'hw01_pi_a');
  assert(st.captured[0].gwang.includes('hw01_gwang'));
  assert(st.captured[0].tti.includes('hw01_hongdan'));
  assert(st.captured[0].pi.includes('hw01_pi_a') && st.captured[0].pi.includes('hw01_pi_b'));
  assert(st.captured[0].pi.includes('hw09_pi_a'));
  assert.strictEqual(st.floor.filter((c) => C.CARD_MAP[c].month === 1).length, 0);
});
test('덱에서 뒤집은 패가 바닥 3장(뻑)과 맞아도 4장 모두 + 상대 피 1장', () => {
  const st = stateWith(['hw05_pi_a', 'hw06_pi_b'], ['hw07_pi_a', 'hw08_pi_a'], ['hw01_hongdan', 'hw01_pi_a', 'hw01_pi_b', 'hw02_pi_a'], ['hw03_pi_a', 'hw01_gwang'], { cap1: { pi: ['hw09_pi_a'] } });
  E.applyPlay(st, 0, 'hw05_pi_a');
  assert(st.captured[0].gwang.includes('hw01_gwang'));
  assert(st.captured[0].tti.includes('hw01_hongdan'));
  assert(st.captured[0].pi.includes('hw01_pi_a') && st.captured[0].pi.includes('hw01_pi_b'));
  assert(st.captured[0].pi.includes('hw09_pi_a'), '상대 피 1장 뺏기');
  assert.strictEqual(st.floor.filter((c) => C.CARD_MAP[c].month === 1).length, 0);
  assert(st.events.some((e) => e.type === 'draw' && e.result === 'bbuck_eat'));
});
test('자뻑 — 내가 깐 뻑을 내가 먹으면 상대 피 2장', () => {
  const st = stateWith(
    ['hw01_hongdan', 'hw01_gwang', 'hw05_pi_a', 'hw06_pi_b'],
    ['hw07_pi_a', 'hw08_pi_a'],
    ['hw01_pi_a', 'hw02_pi_a', 'hw03_pi_a'],
    ['hw10_pi_a', 'hw09_pi_a', 'hw01_pi_b'],
    { cap0: { pi: ['hw11_pi_a'] }, cap1: { pi: ['hw12_ssangpi', 'hw10_pi_b', 'hw11_pi_b'] } }
  );
  E.applyPlay(st, 0, 'hw01_hongdan');
  assert.strictEqual(st.bbuck[0], 1);
  assert.strictEqual(st.bbuck_owner['1'], 0);
  assert(st.captured[1].pi.includes('hw11_pi_a'), '뻑을 싸면 상대에게 피 1장');
  assert(!st.captured[0].pi.includes('hw11_pi_a'));
  E.applyPlay(st, 1, 'hw07_pi_a');
  assert.strictEqual(st.turn, 0);
  E.applyPlay(st, 0, 'hw01_gwang');
  const ev = st.events.find((e) => e.result === 'bbuck_eat');
  assert(ev && ev.self_bbuck === true, '자뻑 이벤트');
  assert.strictEqual(st.captured[0].pi.length, 4, '뻑 4장에 든 피 2장 + 상대 피 2장');
  assert(st.captured[0].pi.includes('hw10_pi_b') && st.captured[0].pi.includes('hw11_pi_a'), '상대 피 2장을 가져온다');
  assert(!st.captured[1].pi.includes('hw10_pi_b') && !st.captured[1].pi.includes('hw11_pi_a'));
  assert(st.captured[0].gwang.includes('hw01_gwang'));
  assert(st.captured[0].tti.includes('hw01_hongdan'));
  assert.deepStrictEqual(st.bbuck_floor, {});
  assert.deepStrictEqual(st.bbuck_owner, {});
  assert.strictEqual(st.floor.filter((c) => C.CARD_MAP[c].month === 1).length, 0);
});
test('쓸(판쓸이) — 바닥을 다 비우면 상대 피 1장, 판의 마지막 턴은 제외', () => {
  const st = stateWith(['hw05_pi_b', 'hw07_pi_a'], ['hw08_pi_a', 'hw09_pi_a'], ['hw05_pi_a', 'hw06_pi_a'], ['hw06_pi_b'], { cap1: { pi: ['hw10_pi_a'] } });
  E.applyPlay(st, 0, 'hw05_pi_b');
  assert.strictEqual(st.floor.length, 0, '바닥이 완전히 비었다');
  assert(st.events.some((e) => e.type === 'sweep'), '쓸 이벤트');
  assert(st.captured[0].pi.includes('hw10_pi_a'), '상대 피 1장 뺏기');
  assert(!st.captured[1].pi.includes('hw10_pi_a'));
  assert.strictEqual(st.turn, 1);

  const st2 = stateWith(['hw05_pi_b'], [], ['hw05_pi_a', 'hw06_pi_a'], ['hw06_pi_b'], { cap1: { pi: ['hw10_pi_a'] } });
  E.applyPlay(st2, 0, 'hw05_pi_b');
  assert(!st2.events.some((e) => e.type === 'sweep'), '마지막 턴은 쓸 아님');
  assert(!st2.captured[0].pi.includes('hw10_pi_a'));
  assert.strictEqual(st2.phase, 'round_over');
});
test('덱에서 뒤집은 패가 바닥의 같은 월 2장과 맞으면 선택 대기 → 고른 1장 + 뒤집은 패만 획득', () => {
  const st = stateWith(['hw05_pi_a', 'hw07_pi_a'], ['hw08_pi_a', 'hw09_pi_a'], ['hw01_pi_a', 'hw01_pi_b', 'hw02_pi_a'], ['hw03_pi_a', 'hw01_gwang'], { cap1: { pi: ['hw10_pi_a'] } });
  E.applyPlay(st, 0, 'hw05_pi_a');
  assert.strictEqual(st.phase, 'choose');
  assert.strictEqual(st.turn, 0);
  assert.strictEqual(st.pending_choice.card, 'hw01_gwang');
  assert.deepStrictEqual(st.pending_choice.options.slice().sort(), ['hw01_pi_a', 'hw01_pi_b']);
  assert(st.floor.includes('hw01_pi_a') && st.floor.includes('hw01_pi_b'), '고르기 전에는 두 장이 바닥에 그대로');
  assert(!st.captured[0].gwang.includes('hw01_gwang'), '아직 획득 전');
  assert(st.events.some((e) => e.type === 'draw' && e.result === 'choice'));
  assert.strictEqual(E.maskState(st, 0).pending_choice.card, 'hw01_gwang', '화면(view)에도 선택 대기가 보인다');
  assert(E.legalMoves(st, 0).can_choose && !E.legalMoves(st, 0).can_play);
  // 잘못된 선택은 거절
  assert.throws(() => E.applyChoose(st, 1, 'hw01_pi_a'));
  assert.throws(() => E.applyChoose(st, 0, 'hw02_pi_a'));
  assert.throws(() => E.applyPlay(st, 0, 'hw07_pi_a'), '선택 대기 중에는 새 패를 낼 수 없다');
  assert.strictEqual(st.phase, 'choose');
  // 고른 1장 + 뒤집은 패만 획득, 나머지 1장은 바닥에 남는다
  E.applyChoose(st, 0, 'hw01_pi_b');
  assert.strictEqual(st.phase, 'turn');
  assert.strictEqual(st.turn, 1);
  assert.strictEqual(st.pending_choice, null);
  assert.deepStrictEqual(st.captured[0].gwang, ['hw01_gwang']);
  assert.deepStrictEqual(st.captured[0].pi, ['hw01_pi_b']);
  assert(st.floor.includes('hw01_pi_a'), '고르지 않은 1장은 바닥에 남는다');
  assert(!st.floor.includes('hw01_pi_b') && !st.floor.includes('hw01_gwang'));
  assert(!st.captured[0].pi.includes('hw01_pi_a'));
  assert(st.events.some((e) => e.type === 'choose' && e.floor_card === 'hw01_pi_b'));
});
test('손패로 바닥의 같은 월 2장 중 고른 1장만 획득 + 나머지는 바닥에', () => {
  const st = stateWith(['hw01_gwang', 'hw05_pi_a'], ['hw07_pi_a', 'hw08_pi_a'], ['hw01_pi_a', 'hw01_pi_b', 'hw02_pi_a'], ['hw09_pi_a']);
  E.applyPlay(st, 0, 'hw01_gwang', 'hw01_pi_b');
  assert(st.captured[0].gwang.includes('hw01_gwang'));
  assert(st.captured[0].pi.includes('hw01_pi_b'));
  assert(!st.captured[0].pi.includes('hw01_pi_a'));
  assert(st.floor.includes('hw01_pi_a'));
  assert(!st.floor.includes('hw01_pi_b'));
});
test('국진 선택 변경', () => {
  const pi9 = [];
  for (let m = 1; m <= 9; m++) pi9.push('hw' + String(m).padStart(2, '0') + '_pi_a');
  const st = stateWith(['hw05_pi_a', 'hw05_pi_b'], ['hw06_pi_b', 'hw07_pi_a'], ['hw02_pi_a', 'hw03_pi_a'], ['hw04_pi_a', 'hw08_pi_a'], {
    cap0: { yeolkkeut: ['hw09_gujin', 'hw05_yeol', 'hw06_yeol', 'hw07_yeol', 'hw10_yeol'], pi: pi9 }
  });
  assert.strictEqual(E.maskState(st, 0).scores['0'].gujin_mode, 'pi');
  E.applyGujin(st, 0, 'yeolkkeut');
  assert.strictEqual(E.maskState(st, 0).scores['0'].gujin_mode, 'yeolkkeut');
  assert.strictEqual(E.maskState(st, 0).scores['0'].total, 1);
});
test('마스킹: 상대 손패는 보이지 않는다', () => {
  const st = E.createLocalState({ 0: '나', 1: 'AI' }, 42);
  const view = E.maskState(st, 0);
  assert.strictEqual(view.hand.length, 10);
  assert.strictEqual(view.opponent_hand_count, 10);
  assert.strictEqual(view.deck_count + view.hand.length + view.floor.length + view.opponent_hand_count, 50);
  assert(!('tokens' in view));
  assert(!('deck' in view));
  assert(!JSON.stringify(view).includes('"hands"'));
});

console.log('▶ AI 대전 시뮬레이션');
function randomTurn(state, rng) {
  const p = state.turn;
  if (state.phase === 'choose') {
    const opts = (state.pending_choice && state.pending_choice.options) || [];
    return { type: 'choose', card: opts[Math.floor(rng() * opts.length)] };
  }
  if (state.phase === 'go_stop') {
    return rng() < 0.25 ? { type: 'go' } : { type: 'stop' };
  }
  const legal = E.legalMoves(state, p);
  if (legal.bomb_months.length && rng() < 0.7) return { type: 'bomb', month: legal.bomb_months[0] };
  if (legal.shake_months.length && rng() < 0.2) return { type: 'shake', month: legal.shake_months[0] };
  const card = state.hands[p][Math.floor(rng() * state.hands[p].length)];
  const month = C.CARD_MAP[card].month;
  const matches = state.floor.filter((c) => C.CARD_MAP[c].month === month);
  return { type: 'play', card, floor_choice: matches.length ? matches[Math.floor(rng() * matches.length)] : undefined };
}

function playFullGame(levelA, levelB, seed) {
  const rng = E.mulberry32(seed);
  const st = E.createLocalState({ 0: 'A', 1: 'B' }, seed);
  st.names = { 0: 'A', 1: 'B' };
  let steps = 0;
  let guard = 0;
  while (st.phase !== 'round_over' && steps < 500) {
    steps += 1;
    const p = st.turn;
    let action;
    if (st.phase === 'go_stop') {
      const lvl = p === 0 ? levelA : levelB;
      action = lvl === 'random' ? randomTurn(st, rng) : AI.chooseAction(st, p, lvl, rng);
    } else {
      const lvl = p === 0 ? levelA : levelB;
      action = lvl === 'random' ? randomTurn(st, rng) : AI.chooseAction(st, p, lvl, rng);
    }
    assert(action, 'action exists');
    E.applyAction(st, p, action);
    if (st.phase === 'round_over') break;
    // 무한 루프 방지: 같은 플레이어가 고를 여러 번 외쳐도 결국 스톱/나가리
    guard += 1;
  }
  assert(st.phase === 'round_over', 'game ' + seed + ' finished (steps=' + steps + ')');
  assert(st.result, 'result exists');
  if (st.result.reason === 'stop') assert(st.result.final_points >= 7);
  return st;
}

test('초급/중급/고수 AI vs 무작위 — 60판 모두 정상 종료', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    for (let i = 0; i < 20; i++) {
      playFullGame(level, 'random', 1000 + i * 7 + level.length);
    }
  }
});

test('AI vs AI — 난이도 조합 12판 모두 정상 종료', () => {
  const combos = [['hard', 'easy'], ['hard', 'medium'], ['medium', 'easy'], ['hard', 'random'], ['medium', 'medium'], ['easy', 'easy']];
  for (const combo of combos) {
    for (let i = 0; i < 3; i++) playFullGame(combo[0], combo[1], 500 + i + combo.join('').length * 13);
  }
});

test('AI 수가 합법인지 — 고수 30국면 검사', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const rng = E.mulberry32(seed * 31 + 7);
    const st = E.createLocalState({ 0: 'A', 1: 'B' }, seed * 17);
    for (let step = 0; step < 30 && st.phase !== 'round_over'; step++) {
      const p = st.turn;
      const action = AI.chooseAction(st, p, 'hard', rng);
      assert(action, 'action');
      if (action.type === 'play') assert(st.hands[p].includes(action.card));
      if (action.type === 'shake') assert(E.legalMoves(st, p).shake_months.includes(action.month));
      if (action.type === 'bomb') assert(E.legalMoves(st, p).bomb_months.includes(action.month));
      if (action.type === 'go' || action.type === 'stop') assert(st.phase === 'go_stop');
      if (action.type === 'choose') assert(st.pending_choice.options.includes(action.card));
      E.applyAction(st, p, action);
    }
  }
});

test('선 결정(3장) + 바닥 보너스 패는 선이 가져감 (시작 처리)', () => {
  const hand0 = ['hw04_yeol', 'hw04_chodan', 'hw04_pi_a', 'hw05_pi_a', 'hw05_pi_b', 'hw06_pi_a', 'hw06_pi_b', 'hw07_pi_a', 'hw07_pi_b', 'hw08_pi_a'];
  const hand1 = ['hw09_pi_a', 'hw09_pi_b', 'hw10_pi_a', 'hw10_pi_b', 'hw11_pi_a', 'hw11_pi_b', 'hw12_yeol', 'hw12_bitti', 'hw08_pi_b', 'hw03_gwang'];
  const floorCards = ['bonus2', 'hw01_pi_a', 'hw02_pi_a', 'hw03_pi_a', 'hw01_pi_b', 'hw02_pi_b', 'hw03_pi_b', 'hw01_gwang'];
  const used = new Set([...hand0, ...hand1, ...floorCards]);
  const remaining = C.DECK_IDS.filter((id) => !used.has(id));
  assert.strictEqual(remaining.length, 22);
  if (remaining.includes('bonus3')) { remaining.splice(remaining.indexOf('bonus3'), 1); remaining.unshift('bonus3'); }
  const deck = remaining.concat(new Array(28).fill(null));
  for (let i = 0; i < 10; i++) { deck[49 - 2 * i] = hand0[i]; deck[48 - 2 * i] = hand1[i]; }
  for (let j = 0; j < 8; j++) deck[29 - j] = floorCards[j];
  const st = E.newRoomState('1234');
  st.joined = [true, true];
  E.startRoundWithDeck(st, deck, 0);
  assert.strictEqual(st.dealer, 0);
  assert.strictEqual(st.turn, 0);
  assert.deepStrictEqual(st.hands[0], hand0);
  assert.deepStrictEqual(st.hands[1], hand1);
  assert.strictEqual(st.floor.length, 8);
  assert(!st.floor.includes('bonus2'));
  assert.deepStrictEqual(st.captured[0].pi, ['bonus2']);
  assert.strictEqual(st.deck.length, 21);
  assert(st.floor.includes(remaining[remaining.length - 1]));
});

test('재대전 — 새 판 10장씩', () => {
  const st = E.createLocalState({ 0: '나', 1: 'AI' }, 5);
  // 판을 빨리 끝내기 위해 결과를 직접 만들지 않고, 정지 상태에서 rematch 동작만 확인
  st.phase = 'round_over';
  st.result = { winner: 0 };
  E.applyAction(st, 0, { type: 'rematch' });
  assert.strictEqual(st.phase, 'round_over');
  E.applyAction(st, 1, { type: 'rematch' });
  assert.strictEqual(st.round, 2);
  assert.strictEqual(st.hands[0].length, 10);
  assert.strictEqual(st.hands[1].length, 10);
  assert.strictEqual(st.floor.length, 8);
});

console.log('\n✅ 통과: ' + passed + '개 테스트');
