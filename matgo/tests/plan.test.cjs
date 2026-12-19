/* 치매예방 한판 맞고 — 고정 바닥 슬롯 · 한 턴 연출 계획 · CC0 효과음 테스트
   실행: node matgo/tests/plan.test.cjs */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const C = require('../cards.js');
const E = require('../engine.js');
const P = require('../plan.js');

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
  st.captured = { 0: E.emptyCaptured(), 1: E.emptyCaptured() };
  if (opts.cap0) for (const k in opts.cap0) st.captured[0][k] = opts.cap0[k].slice();
  if (opts.cap1) for (const k in opts.cap1) st.captured[1][k] = opts.cap1[k].slice();
  if (opts.shakes0) st.shakes[0] = opts.shakes0.slice();
  return st;
}

/* 한 수를 엔진에 적용하고 (pre, post, 새 이벤트) 를 돌려준다 */
function act(st, player, action, viewer) {
  viewer = viewer === undefined ? 0 : viewer;
  const pre = E.maskState(st, viewer);
  E.applyAction(st, player, action);
  const post = E.maskState(st, viewer);
  const events = post.events.filter((ev) => ev.seq > pre.seq).sort((a, b) => a.seq - b.seq);
  return { pre, post, events };
}

function slotOf(floor, month) {
  return P.groupFloorByMonth(floor)[month - 1];
}

console.log('▶ 고정 슬롯 바닥판');
test('1~12월은 12개 고정 슬롯(달 - 1)에 한 번 정해지면 움직이지 않는다', () => {
  assert.strictEqual(P.SLOT_COUNT, 12);
  assert.strictEqual(P.SLOT_MONTHS.length, 12);
  for (let m = 1; m <= 12; m++) assert.strictEqual(P.slotIndexForMonth(m), m - 1, m + '월');
});

test('같은 달 패는 같은 슬롯에 모이고(겹쳐 쌓임), 다른 달의 슬롯은 그대로다', () => {
  const floor = ['hw01_gwang', 'hw07_yeol', 'hw01_pi_a', 'hw12_gwang', 'hw07_pi_a'];
  const slots = P.groupFloorByMonth(floor);
  assert.strictEqual(slots.length, 12);
  assert.deepStrictEqual(slots[0], ['hw01_gwang', 'hw01_pi_a']);
  assert.deepStrictEqual(slots[6], ['hw07_yeol', 'hw07_pi_a']);
  assert.deepStrictEqual(slots[11], ['hw12_gwang']);
  assert.deepStrictEqual(slots[3], []);
  // 7월 패가 다 빠져도 1월·12월 패는 같은 슬롯(0·11)에 그대로
  const after = P.groupFloorByMonth(floor.filter((id) => C.CARD_MAP[id].month !== 7));
  assert.deepStrictEqual(after[0], ['hw01_gwang', 'hw01_pi_a']);
  assert.deepStrictEqual(after[11], ['hw12_gwang']);
  assert.deepStrictEqual(after[6], []);
});

test('빈 슬롯·한 장·두 장·세 장이 모두 같은 고정 슬롯 규칙을 따른다 (무작위 200판)', () => {
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let g = 0; g < 200; g++) {
    const floor = [];
    const n = 4 + Math.floor(rnd() * 12);
    for (let i = 0; i < n; i++) floor.push(C.DECK_IDS[Math.floor(rnd() * C.DECK_IDS.length)]);
    const before = P.groupFloorByMonth(floor);
    for (let m = 1; m <= 12; m++) {
      for (const id of before[m - 1]) {
        assert.strictEqual(C.CARD_MAP[id].month, m, 'slot ' + m + ' 에 ' + id);
      }
    }
    // 한 달을 통째로 걷어내도 나머지 달의 슬롯 내용은 그대로
    const dropMonth = 1 + Math.floor(rnd() * 12);
    const after = P.groupFloorByMonth(floor.filter((id) => C.CARD_MAP[id].month !== dropMonth));
    for (let m = 1; m <= 12; m++) {
      if (m === dropMonth) assert.deepStrictEqual(after[m - 1], []);
      else assert.deepStrictEqual(after[m - 1], before[m - 1]);
    }
  }
});

console.log('▶ 한 턴 박자: 탁! → 착! → 탁! → 쓰윽');
test('손패 맞춤 + 더미 바닥: 탁! 대기(220~260) → 착!→탁! 대기(240~280) → 쓰윽 회수', () => {
  const st = stateWith(['hw03_gwang', 'hw05_yeol'], ['hw06_yeol'], ['hw03_pi_a', 'hw09_pi_a'], ['hw05_pi_a']);
  const pre = E.maskState(st, 0);
  const { post, events } = act(st, 0, { type: 'play', card: 'hw03_gwang' });
  const plan = P.buildPlan(pre, post, events);
  assert.strictEqual(plan.stages.length, 3, 'play → draw → capture');
  const [s0, s1, s2] = plan.stages;
  assert.strictEqual(s0.kind, 'place');
  assert.strictEqual(s0.from, 'hand');
  assert.strictEqual(s0.label, '탁!');
  assert.strictEqual(s0.result, 'match');
  assert(s0.wait >= 220 && s0.wait <= 260, 'play wait ' + s0.wait);
  assert.strictEqual(s0.pairTop, 'hw03_gwang');
  // 1단계 직후: 낸 패가 바닥의 맞는 패와 같은 슬롯(3월)에 겹쳐 있다
  assert.deepStrictEqual(slotOf(s0.state.floor, 3), ['hw03_pi_a', 'hw03_gwang']);
  assert.strictEqual(s0.state.captured['0'].gwang.length, 0, '아직 회수 전');
  assert.strictEqual(s1.kind, 'place');
  assert.strictEqual(s1.from, 'deck');
  assert.strictEqual(s1.flip, true);
  assert.strictEqual(s1.result, 'floor');
  assert(s1.wait >= 240 && s1.wait <= 280, 'draw wait ' + s1.wait);
  assert.deepStrictEqual(slotOf(s1.state.floor, 5), ['hw05_pi_a']);
  assert.strictEqual(s2.kind, 'capture');
  assert.deepStrictEqual(s2.cards.slice().sort(), ['hw03_gwang', 'hw03_pi_a'].sort());
  assert.strictEqual(s2.state.captured['0'].gwang.includes('hw03_gwang'), true);
  assert.strictEqual(s2.state.captured['0'].pi.includes('hw03_pi_a'), true);
  assert.deepStrictEqual(slotOf(s2.state.floor, 3), []);
  assert.deepStrictEqual(slotOf(s2.state.floor, 5), ['hw05_pi_a']);
  assert.strictEqual(s2.state.deck, 0);
  // 원본 상태를 바꾸지 않는다
  assert.deepStrictEqual(pre.floor, ['hw03_pi_a', 'hw09_pi_a']);
});

test('쪽: 낸 패가 바닥에 놓였다가 뒤집힌 같은 달 패와 겹치고 두 장 + 피 한 장 회수', () => {
  const st = stateWith(['hw05_yeol'], ['hw06_yeol'], ['hw03_pi_a'], ['hw05_pi_a'], { cap1: { pi: ['hw01_pi_a'] } });
  const pre = E.maskState(st, 0);
  const { post, events } = act(st, 0, { type: 'play', card: 'hw05_yeol' });
  const plan = P.buildPlan(pre, post, events);
  assert.strictEqual(plan.stages.length, 3);
  const [s0, s1, s2] = plan.stages;
  assert.strictEqual(s0.result, 'floor');
  assert.deepStrictEqual(slotOf(s0.state.floor, 5), ['hw05_yeol']);
  assert.strictEqual(s1.result, 'jjok');
  assert.strictEqual(s1.pairTop, 'hw05_pi_a');
  assert.deepStrictEqual(slotOf(s1.state.floor, 5), ['hw05_yeol', 'hw05_pi_a']);
  assert.strictEqual(s2.kind, 'capture');
  assert.deepStrictEqual(s2.cards.slice().sort(), ['hw05_yeol', 'hw05_pi_a'].sort());
  assert.deepStrictEqual(s2.steal, ['hw01_pi_a']);
  assert.deepStrictEqual(s2.state.captured['0'].yeolkkeut, ['hw05_yeol']);
  assert.strictEqual(s2.state.captured['0'].pi.includes('hw01_pi_a'), true);
  assert.strictEqual(s2.state.captured['1'].pi.includes('hw01_pi_a'), false);
});

test('따닥: 바닥의 같은 달 두 장 + 낸 패 + 뒤집힌 패 = 4장이 한 슬롯에 겹쳤다가 한꺼번에 회수', () => {
  const st = stateWith(['hw03_gwang'], ['hw06_yeol'], ['hw03_pi_a', 'hw03_pi_b'], ['hw03_hongdan']);
  const pre = E.maskState(st, 0);
  const { post, events } = act(st, 0, { type: 'play', card: 'hw03_gwang', floor_choice: 'hw03_pi_a' });
  const plan = P.buildPlan(pre, post, events);
  assert.strictEqual(plan.stages.length, 3);
  const [s0, s1, s2] = plan.stages;
  assert.strictEqual(s0.result, 'match');
  assert.deepStrictEqual(slotOf(s0.state.floor, 3), ['hw03_pi_a', 'hw03_pi_b', 'hw03_gwang']);
  assert.strictEqual(s1.result, 'ddadak');
  assert.strictEqual(slotOf(s1.state.floor, 3).length, 4);
  assert.strictEqual(s2.kind, 'capture');
  assert.strictEqual(s2.cards.length, 4);
  assert.deepStrictEqual(slotOf(s2.state.floor, 3), []);
  assert.strictEqual(s2.state.captured['0'].gwang.length, 1);
  assert.strictEqual(s2.state.captured['0'].tti.length, 1);
  assert.strictEqual(s2.state.captured['0'].pi.length, 2);
});

test('뻑: 두 장이 바닥에 되돌아와 3장이 깔리고, 회수 없이 피 한 장만 넘긴다', () => {
  const st = stateWith(['hw03_gwang'], ['hw06_yeol'], ['hw03_pi_a'], ['hw03_pi_b'], { cap0: { pi: ['hw01_pi_a'] } });
  const pre = E.maskState(st, 0);
  const { post, events } = act(st, 0, { type: 'play', card: 'hw03_gwang' });
  const plan = P.buildPlan(pre, post, events);
  const kinds = plan.stages.map((s) => s.kind);
  assert.deepStrictEqual(kinds, ['place', 'place', 'capture']);
  const [s0, s1, s2] = plan.stages;
  assert.strictEqual(s0.result, 'match');
  assert.strictEqual(s1.result, 'bbuck');
  assert(s1.sfx.includes('buck'), '뻑 소리');
  assert.strictEqual(s1.pairTop, null);
  assert.strictEqual(slotOf(s1.state.floor, 3).length, 3, '3장이 바닥에 깔린다');
  assert.strictEqual(s2.cards.length, 0, '회수할 패 없음');
  assert.deepStrictEqual(s2.give, ['hw01_pi_a']);
  assert.strictEqual(s2.state.captured['0'].pi.includes('hw01_pi_a'), false);
  assert.strictEqual(s2.state.captured['1'].pi.includes('hw01_pi_a'), true);
  assert.strictEqual(slotOf(s2.state.floor, 3).length, 3);
});

test('뻑 먹기: 바닥 3장에 네 번째 패가 겹쳐 4장이 회수된다', () => {
  const st = stateWith(['hw09_pi_a'], ['hw06_yeol'], ['hw03_pi_a', 'hw03_gwang', 'hw03_pi_b'], [], {});
  st.bbuck_floor = { '3': 3 };
  const pre = E.maskState(st, 0);
  const { post, events } = act(st, 0, { type: 'play', card: 'hw09_pi_a' });
  // 9월 피는 바닥에 없으니 draw event 없음 → 더미 비어 있음(empty) → 단순 배치
  assert.strictEqual(post.floor.length, 4);
  // 이번엔 3월 네 번째 패로 뻑 먹기
  const st2 = stateWith(['hw03_hongdan'], ['hw06_yeol'], ['hw03_pi_a', 'hw03_gwang', 'hw03_pi_b'], []);
  st2.bbuck_floor = { '3': 3 };
  const pre2 = E.maskState(st2, 0);
  const r2 = act(st2, 0, { type: 'play', card: 'hw03_hongdan' });
  const plan = P.buildPlan(pre2, r2.post, r2.events);
  assert.strictEqual(plan.stages[0].kind, 'place');
  assert.strictEqual(plan.stages[0].result, 'bbuck_eat');
  assert.strictEqual(slotOf(plan.stages[0].state.floor, 3).length, 4);
  assert.strictEqual(plan.stages[1].kind, 'capture');
  assert.strictEqual(plan.stages[1].cards.length, 4);
  assert.deepStrictEqual(slotOf(plan.stages[2 - 1].state.floor, 3), []);
});

test('보너스 패: 손패 보너스 → 더미 뒤집기로 이어지고, 보너스는 피 더미로 날아간다', () => {
  const st = stateWith(['bonus2'], ['hw06_yeol'], ['hw03_pi_a'], ['hw05_pi_a']);
  const pre = E.maskState(st, 0);
  const { post, events } = act(st, 0, { type: 'play', card: 'bonus2' });
  const plan = P.buildPlan(pre, post, events);
  assert.strictEqual(plan.stages[0].kind, 'bonus');
  assert.strictEqual(plan.stages[0].card, 'bonus2');
  assert.strictEqual(plan.stages[0].from, 'hand');
  assert.strictEqual(plan.stages[0].state.captured['0'].pi.includes('bonus2'), true);
  assert.strictEqual(plan.stages[1].kind, 'place');
  assert.strictEqual(plan.stages[1].from, 'deck');
  assert.strictEqual(plan.stages[1].flip, true);
  assert.deepStrictEqual(slotOf(plan.stages[1].state.floor, 5), ['hw05_pi_a']);
});

test('폭탄: 손의 같은 달 3장이 바닥 4번째 패 위로 날아가 4장 회수, 이어서 두 번 뒤집기', () => {
  const st = stateWith(['hw03_gwang', 'hw03_pi_a', 'hw03_pi_b', 'hw05_yeol'], ['hw06_yeol'],
    ['hw03_hongdan', 'hw09_pi_a'], ['hw11_pi_a', 'hw02_pi_a'], { shakes0: [3] });
  const pre = E.maskState(st, 0);
  const { post, events } = act(st, 0, { type: 'bomb', month: 3 });
  const plan = P.buildPlan(pre, post, events);
  assert.strictEqual(plan.stages[0].kind, 'bomb');
  assert.strictEqual(plan.stages[0].addCards.length, 3, '손에서 날아가는 3장');
  assert.deepStrictEqual(slotOf(plan.stages[0].state.floor, 3).sort(), ['hw03_gwang', 'hw03_hongdan', 'hw03_pi_a', 'hw03_pi_b'].sort());
  assert.strictEqual(plan.stages[1].kind, 'capture');
  assert.strictEqual(plan.stages[1].cards.length, 4);
  assert.deepStrictEqual(slotOf(plan.stages[1].state.floor, 3), []);
  const draws = plan.stages.filter((s) => s.kind === 'place' && s.from === 'deck');
  assert.strictEqual(draws.length, 2, '폭탄 뒤 두 번 뒤집기');
  assert.strictEqual(plan.stages[plan.stages.length - 1].state.deck, 0);
});

test('AI(상대) 턴도 같은 박자로 재생되고, 낸 패는 상대 쪽에서 날아온다', () => {
  const st = stateWith(['hw06_yeol'], ['hw07_yeol'], ['hw07_pi_a'], ['hw09_pi_a'], { turn: 1 });
  const pre = E.maskState(st, 0);
  const { post, events } = act(st, 1, { type: 'play', card: 'hw07_yeol' });
  const plan = P.buildPlan(pre, post, events);
  assert.strictEqual(plan.stages.length, 3);
  assert.strictEqual(plan.stages[0].from, 'opp');
  assert.strictEqual(plan.stages[0].player, 1);
  assert.strictEqual(plan.stages[0].label, '탁!');
  assert.strictEqual(plan.stages[2].kind, 'capture');
  assert.strictEqual(plan.stages[2].player, 1);
  assert.strictEqual(plan.stages[2].state.captured['1'].yeolkkeut.includes('hw07_yeol'), true);
  assert.deepStrictEqual(slotOf(plan.stages[2].state.floor, 7), []);
});

test('고 이벤트는 큰 배너·소리를 위한 event 단계로 들어간다', () => {
  const st = stateWith(['hw05_yeol'], ['hw06_yeol'], ['hw09_pi_a'], ['hw11_pi_a'], {
    phase: 'go_stop',
    cap0: { gwang: ['hw01_gwang', 'hw03_gwang', 'hw08_gwang'], yeolkkeut: ['hw02_yeol', 'hw04_yeol', 'hw08_yeol'] }
  });
  const pre2 = E.maskState(st, 0);
  const r2 = act(st, 0, { type: 'go' });
  const plan = P.buildPlan(pre2, r2.post, r2.events);
  const goStage = plan.stages.find((s) => s.kind === 'event' && s.evType === 'go');
  assert(goStage, '고 이벤트 단계가 있어야 한다');
  assert.strictEqual(goStage.goCount, 1);
  assert(goStage.sfx.includes('go'));
  assert.strictEqual(goStage.player, 0);
  assert.strictEqual(goStage.state.captured['0'].gwang.length, 3);
  // AI(상대)가 고를 외칠 때도 event 단계로 들어온다
  const st2 = stateWith(['hw05_yeol'], ['hw06_yeol'], ['hw09_pi_a'], ['hw11_pi_a'], {
    phase: 'go_stop', turn: 1,
    cap1: { gwang: ['hw01_gwang', 'hw03_gwang', 'hw08_gwang'], yeolkkeut: ['hw02_yeol', 'hw04_yeol', 'hw08_yeol'] }
  });
  const pre3 = E.maskState(st2, 0);
  const r3 = act(st2, 1, { type: 'go' });
  const plan3 = P.buildPlan(pre3, r3.post, r3.events);
  const go3 = plan3.stages.find((s) => s.kind === 'event' && s.evType === 'go');
  assert(go3 && go3.player === 1 && go3.goCount === 1, 'AI 고 이벤트');
});

console.log('▶ CC0 효과음 파일 · 바닥판 자산');
const MATGO = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(MATGO, 'app.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(MATGO, 'index.html'), 'utf8');
const cssSrc = fs.readFileSync(path.join(MATGO, 'style.css'), 'utf8');

test('app.js 가 참조하는 19개 효과음 파일이 sounds/ 에 모두 있고 MP3 로 읽힌다', () => {
  const block = appSrc.slice(appSrc.indexOf('var SOUND_FILES'), appSrc.indexOf('};', appSrc.indexOf('var SOUND_FILES')));
  const names = [...block.matchAll(/(\w+):\s*'sounds\/([\w-]+\.mp3)'/g)];
  assert.strictEqual(names.length, 19, 'SOUND_FILES 개수 ' + names.length);
  for (const [, key, file] of names) {
    const full = path.join(MATGO, 'sounds', file);
    assert(fs.existsSync(full), key + ' 파일 없음: ' + full);
    const buf = fs.readFileSync(full);
    assert(buf.length > 2500, file + ' 너무 작음 ' + buf.length);
    const mp3 = buf.slice(0, 3).toString('latin1') === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
    assert(mp3, file + ' MP3 헤더 아님');
  }
  ['slap', 'flip', 'sweep', 'go', 'stop', 'win', 'lose', 'bonus', 'bomb', 'special', 'prompt'].forEach((k) => {
    assert(appSrc.includes(k + ': function') || appSrc.includes('Sfx.' + k), 'Sfx.' + k);
  });
});

test('효과음 출처(sounds/ATTRIBUTION.md)에 CC0·Kenney 가 적혀 있다', () => {
  const doc = fs.readFileSync(path.join(MATGO, 'sounds', 'ATTRIBUTION.md'), 'utf8');
  assert(doc.includes('CC0'));
  assert(doc.includes('Kenney'));
  for (const n of ['slap1', 'draw1', 'sweep1', 'go', 'stop', 'win']) assert(doc.includes(n + '.mp3'), n);
});

test('index.html: plan.js 로드 · 고/스톱 오버레이 · 배너 · 예전 하단 바 제거', () => {
  assert(htmlSrc.includes('plan.js?v='));
  assert(htmlSrc.includes('id="goStopOverlay"'));
  assert(htmlSrc.includes('id="btnGoBig"'));
  assert(htmlSrc.includes('id="btnStopBig"'));
  assert(htmlSrc.includes('id="fxBanner"'));
  assert(htmlSrc.includes('id="floorGrid"'));
  assert(htmlSrc.includes('id="flyLayer"'));
  assert(!htmlSrc.includes('id="goStopBar"'), '예전 하단 고/스톱 바는 오버레이로 교체');
  assert(htmlSrc.includes('sounds/ATTRIBUTION.md'));
});

test('style.css: 고정 슬롯 그리드 · 더미 스택 · 날아가는 패 · 고/스톱 오버레이 스타일', () => {
  for (const sel of ['.floor-grid', '.slot', '.slot .card.is-pair-top', '.deck-pile', '.fly-layer', '.fly-card', '.gostop-overlay', '.gs-card', '.fx-banner']) {
    assert(cssSrc.includes(sel), 'CSS ' + sel);
  }
  assert(!cssSrc.includes('.gostop-bar'), '예전 하단 바 CSS 제거');
  const floorBlock = cssSrc.slice(cssSrc.indexOf('.floor {'), cssSrc.indexOf('.floor-grid {'));
  assert(floorBlock.includes('--cols') && floorBlock.includes('--fw'), '고정 바닥판 크기 변수');
});

test('app.js: 연출 잠금 · 단계 연출 · 폴백 구조가 있다', () => {
  assert(appSrc.includes('Plan.buildPlan'));
  assert(appSrc.includes('runPlaceStage') && appSrc.includes('runBonusStage') && appSrc.includes('runBombStage') && appSrc.includes('runCaptureStage'));
  assert(appSrc.includes('app.anim.active'), '연출 잠금');
  assert(appSrc.includes('pendingView'), '연속 상태 대기 큐');
  assert(appSrc.includes('unlockAudio'), '모바일 첫 터치 오디오 잠금 해제');
  assert(appSrc.includes('decodeAudioData'), 'AudioBuffer 재생');
});

test('계획 단계마다 state 스냅샷이 들어 있고 시간 값이 서로 맞는다', () => {
  assert(P.TIMING.PLAY_HOLD >= 220 && P.TIMING.PLAY_HOLD <= 260);
  assert(P.TIMING.DRAW_HOLD >= 240 && P.TIMING.DRAW_HOLD <= 280);
  assert(P.TIMING.PLAY_FLY > 60 && P.TIMING.DRAW_FLY > 60 && P.TIMING.SWEEP_FLY > 60);
  const st = stateWith(['hw03_gwang'], ['hw06_yeol'], ['hw03_pi_a'], ['hw05_pi_a']);
  const pre = E.maskState(st, 0);
  const { post, events } = act(st, 0, { type: 'play', card: 'hw03_gwang' });
  const plan = P.buildPlan(pre, post, events);
  for (const s of plan.stages) {
    assert(s.state && Array.isArray(s.state.floor) && s.state.captured && typeof s.state.deck === 'number', s.kind);
  }
});

console.log('\n✅ plan.test.cjs — ' + passed + '개 테스트 통과');
