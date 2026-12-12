/* =====================================================================
   MERGE KINGDOM — 게임 데이터
   ---------------------------------------------------------------
   기획서(GDD v1.0 2026.12.11) 2장 MERGE KINGDOM 의 수치를 그대로 옮겨
   두었다. 규칙·아이템·건물·퀘스트·지역 수치는 모두 이 파일에만 있고,
   코드는 이 데이터를 읽어서 움직인다. (GDD 0장: 수치는 코드에 하드코딩하지
   않고 JSON 데이터로 분리한다)
   ===================================================================== */
(function (global) {
  'use strict';

  var COLS = 7;   // GDD 2.9 — 머지 보드 7×9, 63칸
  var ROWS = 9;

  /* ---------------------------------------------------------------- 계보 */
  var CHAINS = {
    wood: {
      name: '목재', id: 'wood', order: 1,
      tint: '#c58f52', deep: '#7a4a22', pale: '#f0d3a8',
      tiers: ['통나무', '장작', '목재 묶음', '제재목', '고급 목재', '마법의 목재'],
      lore: ['베어 낸 지 얼마 안 된 통나무.', '도끼로 쪼갠 장작. 잘 탄다.',
        '끈으로 단단히 묶은 목재.', '대패로 곧게 밀어 낸 판재.',
        '옹이 없이 고른 귀한 목재.', '스스로 빛을 머금은 전설의 목재.']
    },
    stone: {
      name: '석재', id: 'stone', order: 2,
      tint: '#9aa7b4', deep: '#5b6875', pale: '#e2e9ef',
      tiers: ['자갈', '돌', '석재', '벽돌', '대리석', '마법석'],
      lore: ['발밑에 흔한 작은 자갈.', '한 손에 쥘 만한 돌덩이.',
        '네모로 다듬은 석재.', '가마에서 구워 낸 단단한 벽돌.',
        '결이 고운 흰 대리석.', '푸른 빛이 흐르는 마법의 돌.']
    },
    mineral: {
      name: '광물', id: 'mineral', order: 3,
      tint: '#a98f7c', deep: '#6b5243', pale: '#e8d8c6',
      tiers: ['철광석', '구리괴', '철괴', '강철', '금괴', '마력 금속'],
      lore: ['붉은 기운이 밴 광석.', '녹여 굳힌 구리 덩이.',
        '불에 단련한 철 덩이.', '담금질을 거듭한 강철.',
        '빛을 머금은 순금 덩이.', '마력이 스며든 신비한 금속.']
    },
    food: {
      name: '식량', id: 'food', order: 4,
      tint: '#d9a844', deep: '#8d6418', pale: '#f7e3b0',
      tiers: ['밀', '곡물', '밀가루', '빵', '연회 음식', '왕실 만찬'],
      lore: ['이삭이 팬 고운 밀.', '타작해 모은 곡물 자루.',
        '곱게 빻은 밀가루.', '갓 구워 낸 둥근 빵.',
        '잔치상에 오를 풍성한 요리.', '왕관을 올린 최고의 만찬.']
    },
    magic: {
      name: '마법', id: 'magic', order: 5,
      tint: '#a58ad8', deep: '#5d4691', pale: '#e5dbff',
      tiers: ['마력 가루', '마력 조각', '마력 결정', '마법 수정', '고대 정수', '신성한 핵'],
      lore: ['손끝에 붙는 반짝이는 가루.', '깨진 마력의 조각.',
        '푸르게 빛나는 결정.', '빛을 굴절시키는 수정.',
        '고대의 힘이 농축된 정수.', '신의 빛을 담은 핵.']
    },
    treasure: {
      name: '보물', id: 'treasure', order: 6,
      tint: '#e0b93f', deep: '#8f6a12', pale: '#fff2c2',
      tiers: ['동전', '은화', '금화', '보석 주머니', '보물 상자', '왕실 유물'],
      lore: ['주머니 속 동전 한 닢.', '은빛이 고운 은화.',
        '반짝이는 금화.', '보석이 쏟아질 듯한 주머니.',
        '자물쇠가 달린 낡은 상자.', '왕가에 전해 내려온 유물.']
    }
  };

  /* ---------------------------------------------------------------- 아이템 */
  var SELL = [2, 6, 16, 40, 100, 240];
  var ITEMS = {};
  var CHAIN_LIST = ['wood', 'stone', 'mineral', 'food', 'magic', 'treasure'];

  Object.keys(CHAINS).forEach(function (key) {
    var c = CHAINS[key];
    var mult = key === 'treasure' ? 1.5 : key === 'magic' ? 1.2 : 1;
    c.items = [];
    for (var t = 1; t <= 6; t++) {
      var id = key + '_0' + t;
      var it = {
        id: id,
        chain: key,
        tier: t,
        name: c.tiers[t - 1],
        lore: c.lore[t - 1],
        sell: Math.round(SELL[t - 1] * mult),
        mergeTo: t < 6 ? key + '_0' + (t + 1) : null
      };
      ITEMS[id] = it;
      c.items.push(id);
    }
  });

  /* ---------------------------------------------------------------- 생산기
     GDD 2.5 — 농장 60초 · 제재소 90초 · 채석장 120초 · 광산 180초 ·
              마법탑 240초 · 보물 창고 300초
     충전 5~8회, 생산 비용 3 에너지. 마법탑은 GDD 표의 '마력 조각'을
     기본 생산으로 두면 계보 1단계(마력 가루)를 얻을 길이 없어지므로,
     기본은 마력 가루로 하고 네 번에 한 번 마력 조각을 보너스로 준다.  */
  var PRODUCERS = [
    { id: 'farm', name: '농장', item: 'food_01', period: 60, max: 8, energy: 3, region: 'meadow',
      note: '밀·식량', bonus: { item: 'food_02', every: 5 }, art: 'farm' },
    { id: 'sawmill', name: '제재소', item: 'wood_01', period: 90, max: 7, energy: 3, region: 'meadow',
      note: '통나무', bonus: { item: 'wood_02', every: 6 }, art: 'sawmill' },
    { id: 'quarry', name: '채석장', item: 'stone_01', period: 120, max: 7, energy: 3, region: 'meadow',
      note: '돌', bonus: { item: 'stone_02', every: 6 }, art: 'quarry' },
    { id: 'mine', name: '광산', item: 'mineral_01', period: 180, max: 6, energy: 3, region: 'meadow',
      note: '철광석', bonus: { item: 'mineral_02', every: 5 }, art: 'mine' },
    { id: 'tower', name: '마법탑', item: 'magic_01', period: 240, max: 5, energy: 3, region: 'meadow',
      note: '마력 가루', bonus: { item: 'magic_02', every: 4 }, art: 'tower' },
    { id: 'vault', name: '보물 창고', item: 'treasure_01', period: 300, max: 5, energy: 2, region: 'meadow',
      note: '동전', bonus: { item: 'treasure_02', every: 4 }, art: 'vault' },

    /* 지역 생산기 — GDD 2.7 '새 지역에서 새로운 생산 자원' */
    { id: 'spring', name: '생명의 샘', item: 'wood_02', period: 150, max: 5, energy: 3, region: 'forest',
      note: '장작', bonus: { item: 'wood_03', every: 4 }, art: 'spring', regionOnly: true },
    { id: 'vein', name: '은빛 광맥', item: 'mineral_02', period: 210, max: 5, energy: 3, region: 'mountain',
      note: '구리괴', bonus: { item: 'mineral_03', every: 4 }, art: 'vein', regionOnly: true },
    { id: 'crystal', name: '수정 샘', item: 'magic_02', period: 240, max: 5, energy: 3, region: 'valley',
      note: '마력 조각', bonus: { item: 'magic_03', every: 4 }, art: 'crystal', regionOnly: true },
    { id: 'frost', name: '서리 결정', item: 'stone_04', period: 300, max: 4, energy: 4, region: 'ice',
      note: '벽돌', bonus: { item: 'stone_05', every: 4 }, art: 'frost', regionOnly: true },
    { id: 'altar', name: '천공의 제단', item: 'treasure_03', period: 360, max: 4, energy: 4, region: 'sky',
      note: '금화', bonus: { item: 'treasure_04', every: 3 }, art: 'altar', regionOnly: true }
  ];

  /* ---------------------------------------------------------------- 건물
     GDD 2.6 — 건물 12종, 각 5단계 업그레이드                            */
  var BUILDINGS = [
    { id: 'keep', name: '본성', req: 1, gold: 0, mats: [], region: 'meadow', start: 1,
      effect: '왕국 레벨 · 주요 해금', effectPer: '모든 생산 +4%', xp: 0, art: 'keep' },
    { id: 'house', name: '주택', req: 1, gold: 40, mats: [{ id: 'wood_01', n: 3 }, { id: 'stone_01', n: 2 }],
      region: 'meadow', effect: '주민 수 증가', effectPer: '주민 +4명', xp: 35, art: 'house' },
    { id: 'farm', name: '농장', req: 1, gold: 60, mats: [{ id: 'wood_01', n: 4 }],
      region: 'meadow', effect: '식량 생산', effectPer: '식량 생산 +8%', xp: 40, art: 'farm', producer: 'farm' },
    { id: 'sawmill', name: '제재소', req: 4, gold: 140, mats: [{ id: 'wood_01', n: 4 }, { id: 'stone_01', n: 2 }],
      region: 'meadow', effect: '목재 생산', effectPer: '목재 생산 +8%', xp: 55, art: 'sawmill', producer: 'sawmill' },
    { id: 'quarry', name: '채석장', req: 5, gold: 180, mats: [{ id: 'wood_02', n: 2 }, { id: 'stone_01', n: 2 }],
      region: 'meadow', effect: '석재 생산', effectPer: '석재 생산 +8%', xp: 60, art: 'quarry', producer: 'quarry' },
    { id: 'wall', name: '성벽', req: 6, gold: 220, mats: [{ id: 'stone_02', n: 3 }, { id: 'wood_02', n: 2 }],
      region: 'meadow', effect: '방어 · 지역 해금', effectPer: '지역 해금 조건', xp: 70, art: 'wall' },
    { id: 'mine', name: '광산', req: 7, gold: 260, mats: [{ id: 'stone_02', n: 2 }, { id: 'wood_02', n: 2 }],
      region: 'meadow', effect: '광물 생산', effectPer: '광물 생산 +8%', xp: 75, art: 'mine', producer: 'mine' },
    { id: 'smithy', name: '대장간', req: 8, gold: 340, mats: [{ id: 'stone_02', n: 2 }, { id: 'mineral_01', n: 3 }],
      region: 'meadow', effect: '금속 생산 · 제작', effectPer: '광물 생산 +6%', xp: 85, art: 'smithy' },
    { id: 'market', name: '시장', req: 10, gold: 460, mats: [{ id: 'wood_03', n: 1 }, { id: 'treasure_01', n: 3 }],
      region: 'meadow', effect: '거래 · 경제 보상', effectPer: '판매가 +10%', xp: 95, art: 'market' },
    { id: 'warehouse', name: '창고', req: 11, gold: 520, mats: [{ id: 'wood_03', n: 2 }, { id: 'stone_02', n: 3 }],
      region: 'meadow', effect: '보관 공간 증가', effectPer: '보관함 +5칸', xp: 100, art: 'warehouse' },
    { id: 'tower', name: '마법탑', req: 13, gold: 700, mats: [{ id: 'stone_03', n: 1 }, { id: 'magic_01', n: 3 }, { id: 'treasure_02', n: 2 }],
      region: 'meadow', effect: '마법 자원 생산', effectPer: '마법 생산 +10%', xp: 120, art: 'tower', producer: 'tower' },
    { id: 'lab', name: '연구소', req: 14, gold: 900, mats: [{ id: 'magic_02', n: 1 }, { id: 'mineral_02', n: 1 }],
      region: 'meadow', effect: '기술 · 생산력 강화', effectPer: '합성 경험치 +10%', xp: 140, art: 'lab' }
  ];

  var BUILDING_UP = {
    max: 5,
    goldMul: 1.65,
    matTierStep: 0.5,    // 두 단계마다 요구 재료 단계 +1
    xpMul: 0.6
  };

  /* ---------------------------------------------------------------- 지역
     GDD 2.7 · 2.10                                                    */
  var REGIONS = [
    { id: 'meadow', name: '초록의 평원', theme: '초기 마을', req: 1, gold: 0, mats: [],
      bonus: 0, art: 'meadow', desc: '기초 자원, 주택, 농장, 본성' },
    { id: 'forest', name: '고대의 숲', theme: '마법 숲', req: 16, gold: 900,
      mats: [{ id: 'wood_04', n: 2 }, { id: 'stone_03', n: 2 }],
      bonus: 0.08, art: 'forest', desc: '희귀 목재, 생명의 마법', producer: 'spring' },
    { id: 'mountain', name: '은빛 산맥', theme: '광산 지대', req: 19, gold: 1400,
      mats: [{ id: 'mineral_03', n: 2 }, { id: 'wood_04', n: 2 }],
      bonus: 0.08, art: 'mountain', desc: '광물, 금속, 대장간 확장', producer: 'vein' },
    { id: 'valley', name: '수정 계곡', theme: '마력 지대', req: 22, gold: 2000,
      mats: [{ id: 'magic_03', n: 2 }, { id: 'stone_04', n: 2 }],
      bonus: 0.1, art: 'valley', desc: '마법 자원, 연구 시설', producer: 'crystal' },
    { id: 'ice', name: '얼음 왕국', theme: '설원 왕국', req: 26, gold: 2800,
      mats: [{ id: 'stone_05', n: 1 }, { id: 'magic_04', n: 1 }],
      bonus: 0.12, art: 'ice', desc: '희귀 자원, 고급 건축', producer: 'frost' },
    { id: 'sky', name: '천공의 왕국', theme: '하늘의 왕국', req: 29, gold: 3800,
      mats: [{ id: 'magic_05', n: 1 }, { id: 'treasure_05', n: 1 }],
      bonus: 0.15, art: 'sky', desc: '최종 지역, 신화급 건축', producer: 'altar' }
  ];

  /* ---------------------------------------------------------------- 주민
     GDD 2.8 — 직업별 배치와 주민 수에 따라 생산 효율이 증가                */
  var JOBS = [
    { id: 'farmer', name: '농부', chain: 'food', bonus: 0.07, art: 'wheat' },
    { id: 'carpenter', name: '목수', chain: 'wood', bonus: 0.07, art: 'plank' },
    { id: 'miner', name: '광부', chain: 'mineral', bonus: 0.07, art: 'pick' },
    { id: 'smith', name: '대장장이', chain: 'stone', bonus: 0.06, art: 'hammer' },
    { id: 'mage', name: '마법사', chain: 'magic', bonus: 0.08, art: 'wand' },
    { id: 'merchant', name: '상인', chain: 'treasure', bonus: 0.07, art: 'coin' }
  ];

  /* ---------------------------------------------------------------- 레벨
     GDD 2.10 왕국 레벨 로드맵 — 1~30, 누적 경험치                       */
  var XP_TABLE = [0, 45, 120, 230, 370, 540, 740, 970, 1230, 1520, 1840, 2190,
    2570, 2980, 3420, 3890, 4390, 4920, 5480, 6070, 6690, 7340, 8020, 8730,
    9470, 10240, 11040, 11870, 12730, 13620, 14540];

  /* ---------------------------------------------------------------- 퀘스트
     GDD 2.8 — 왕국 건설 / 머지 / 장기 성장 3가지 유형                     */
  var QUESTS = [
    { id: 'q01', type: '생산', text: '농장에서 밀을 3개 거둔다', goal: 3,
      prog: function (s) { return count(s, 'produced:food_01'); },
      reward: { gold: 30, xp: 25, energy: 10 } },
    { id: 'q02', type: '머지', text: '밀을 합쳐 곡물을 만든다', goal: 1,
      prog: function (s) { return count(s, 'made:food_02'); },
      reward: { gold: 40, xp: 30, energy: 8 } },
    { abs: true, id: 'q03', type: '건설', text: '첫 주택을 세운다', goal: 1,
      prog: function (s) { return has(s, 'house') ? 1 : 0; },
      reward: { gold: 60, xp: 45, items: [{ id: 'wood_01', n: 4 }] } },
    { id: 'q04', type: '머지', text: '통나무를 합쳐 장작을 만든다', goal: 1,
      prog: function (s) { return count(s, 'made:wood_02'); },
      reward: { gold: 60, xp: 40, items: [{ id: 'wood_01', n: 2 }, { id: 'stone_01', n: 2 }] } },
    { abs: true, id: 'q05', type: '성장', text: '왕국 레벨 4를 달성한다', goal: 4,
      prog: function (s) { return s.level; },
      reward: { gold: 90, xp: 0, items: [{ id: 'wood_01', n: 4 }, { id: 'stone_01', n: 2 }] } },
    { abs: true, id: 'q06', type: '건설', text: '제재소를 세운다 (왕국 Lv.4)', goal: 1,
      prog: function (s) { return has(s, 'sawmill') ? 1 : 0; },
      reward: { gold: 120, xp: 90, items: [{ id: 'wood_02', n: 2 }] } },
    { id: 'q07', type: '머지', text: '밀가루로 빵을 굽는다', goal: 1,
      prog: function (s) { return count(s, 'made:food_04'); },
      reward: { gold: 140, xp: 100, energy: 15 } },
    { abs: true, id: 'q08', type: '건설', text: '채석장을 세운다 (왕국 Lv.5)', goal: 1,
      prog: function (s) { return has(s, 'quarry') ? 1 : 0; },
      reward: { gold: 150, xp: 110, items: [{ id: 'stone_02', n: 2 }] } },
    { abs: true, id: 'q09', type: '건설', text: '성벽을 쌓는다 (왕국 Lv.6)', goal: 1,
      prog: function (s) { return has(s, 'wall') ? 1 : 0; },
      reward: { gold: 220, xp: 150, energy: 20 } },
    { id: 'q10', type: '머지', text: '벽돌을 구워 낸다', goal: 1,
      prog: function (s) { return count(s, 'made:stone_04'); },
      reward: { gold: 200, xp: 140, items: [{ id: 'mineral_01', n: 2 }] } },
    { abs: true, id: 'q11', type: '건설', text: '광산을 연다 (왕국 Lv.7)', goal: 1,
      prog: function (s) { return has(s, 'mine') ? 1 : 0; },
      reward: { gold: 240, xp: 160, items: [{ id: 'stone_02', n: 3 }] } },
    { id: 'q12', type: '생산', text: '광물을 8개 캐낸다', goal: 8,
      prog: function (s) { return chainMade(s, 'mineral'); },
      reward: { gold: 260, xp: 170, energy: 20 } },
    { abs: true, id: 'q13', type: '건설', text: '대장간을 세운다 (왕국 Lv.8)', goal: 1,
      prog: function (s) { return has(s, 'smithy') ? 1 : 0; },
      reward: { gold: 300, xp: 200, items: [{ id: 'mineral_02', n: 2 }] } },
    { abs: true, id: 'q14', type: '성장', text: '왕국 레벨 10을 달성한다', goal: 10,
      prog: function (s) { return s.level; },
      reward: { gold: 340, xp: 0, items: [{ id: 'treasure_01', n: 3 }] } },
    { abs: true, id: 'q15', type: '건설', text: '시장을 연다 (왕국 Lv.10)', goal: 1,
      prog: function (s) { return has(s, 'market') ? 1 : 0; },
      reward: { gold: 380, xp: 250, items: [{ id: 'treasure_02', n: 2 }] } },
    { abs: true, id: 'q16', type: '건설', text: '창고를 세운다 (왕국 Lv.11)', goal: 1,
      prog: function (s) { return has(s, 'warehouse') ? 1 : 0; },
      reward: { gold: 420, xp: 260, energy: 25 } },
    { id: 'q17', type: '머지', text: '제재목을 만든다', goal: 1,
      prog: function (s) { return count(s, 'made:wood_04'); },
      reward: { gold: 460, xp: 300, items: [{ id: 'stone_03', n: 2 }] } },
    { abs: true, id: 'q18', type: '건설', text: '마법탑을 세운다 (왕국 Lv.13)', goal: 1,
      prog: function (s) { return has(s, 'tower') ? 1 : 0; },
      reward: { gold: 520, xp: 340, items: [{ id: 'magic_02', n: 2 }] } },
    { abs: true, id: 'q19', type: '건설', text: '연구소를 세운다 (왕국 Lv.14)', goal: 1,
      prog: function (s) { return has(s, 'lab') ? 1 : 0; },
      reward: { gold: 600, xp: 380, energy: 30 } },
    { abs: true, id: 'q20', type: '성장', text: '주민 14명을 모은다', goal: 14,
      prog: function (s) { return residents(s); },
      reward: { gold: 640, xp: 400, items: [{ id: 'treasure_02', n: 4 }] } },
    { id: 'q21', type: '머지', text: '마력 결정을 만든다', goal: 1,
      prog: function (s) { return count(s, 'made:magic_03'); },
      reward: { gold: 700, xp: 430, energy: 30 } },
    { abs: true, id: 'q22', type: '성장', text: '건물 6채를 Lv.2로 올린다', goal: 6,
      prog: function (s) { return builtCount(s); },
      reward: { gold: 800, xp: 480, items: [{ id: 'mineral_03', n: 2 }] } },
    { id: 'q23', type: '머지', text: '고급 목재를 만든다', goal: 1,
      prog: function (s) { return count(s, 'made:wood_05'); },
      reward: { gold: 900, xp: 550, energy: 35 } },
    { abs: true, id: 'q24', type: '지역', text: '고대의 숲을 개방한다 (왕국 Lv.16)', goal: 1,
      prog: function (s) { return s.regions.indexOf('forest') >= 0 ? 1 : 0; },
      reward: { gold: 1000, xp: 600, items: [{ id: 'wood_05', n: 1 }] } },
    { id: 'q25', type: '머지', text: '대리석을 만든다', goal: 1,
      prog: function (s) { return count(s, 'made:stone_05'); },
      reward: { gold: 1100, xp: 650, items: [{ id: 'treasure_03', n: 2 }] } },
    { abs: true, id: 'q26', type: '지역', text: '은빛 산맥을 개방한다 (왕국 Lv.19)', goal: 1,
      prog: function (s) { return s.regions.indexOf('mountain') >= 0 ? 1 : 0; },
      reward: { gold: 1400, xp: 800, items: [{ id: 'mineral_04', n: 1 }] } },
    { id: 'q27', type: '머지', text: '마법 수정을 만든다', goal: 1,
      prog: function (s) { return count(s, 'made:magic_04'); },
      reward: { gold: 1500, xp: 850, items: [{ id: 'magic_03', n: 3 }] } },
    { abs: true, id: 'q28', type: '지역', text: '수정 계곡을 개방한다 (왕국 Lv.22)', goal: 1,
      prog: function (s) { return s.regions.indexOf('valley') >= 0 ? 1 : 0; },
      reward: { gold: 2000, xp: 1100, energy: 40 } },
    { id: 'q29', type: '머지', text: '왕실 만찬을 차린다', goal: 1,
      prog: function (s) { return count(s, 'made:food_06'); },
      reward: { gold: 2400, xp: 1300, items: [{ id: 'treasure_04', n: 1 }] } },
    { abs: true, id: 'q30', type: '지역', text: '얼음 왕국을 개방한다 (왕국 Lv.26)', goal: 1,
      prog: function (s) { return s.regions.indexOf('ice') >= 0 ? 1 : 0; },
      reward: { gold: 2800, xp: 1500, energy: 50 } },
    { id: 'q31', type: '머지', text: '고대 정수를 얻는다', goal: 1,
      prog: function (s) { return count(s, 'made:magic_05'); },
      reward: { gold: 3200, xp: 1800, items: [{ id: 'magic_04', n: 1 }] } },
    { abs: true, id: 'q32', type: '지역', text: '천공의 왕국을 개방한다 (왕국 Lv.29)', goal: 1,
      prog: function (s) { return s.regions.indexOf('sky') >= 0 ? 1 : 0; },
      reward: { gold: 4000, xp: 2200, energy: 60 } },
    { id: 'q33', type: '머지', text: '신성한 핵을 만든다', goal: 1,
      prog: function (s) { return count(s, 'made:magic_06'); },
      reward: { gold: 5000, xp: 3000, items: [{ id: 'treasure_05', n: 1 }] } },
    { id: 'q34', type: '머지', text: '왕실 유물을 완성한다', goal: 1,
      prog: function (s) { return count(s, 'made:treasure_06'); },
      reward: { gold: 8000, xp: 5000, energy: 99 } }
  ];

  function count(s, key) { return (s.counts && s.counts[key]) || 0; }
  function has(s, id) { return !!(s.buildings && s.buildings[id]); }
  function residents(s) {
    var n = 0;
    if (s.buildings && s.buildings.house) n += 4 * s.buildings.house;
    if (s.buildings && s.buildings.keep) n += 2 * s.buildings.keep;
    return n;
  }
  function builtCount(s) {
    var n = 0;
    Object.keys(s.buildings || {}).forEach(function (k) { if (s.buildings[k] >= 2) n++; });
    return n;
  }
  function chainMade(s, chain) {
    var total = 0;
    for (var t = 1; t <= 6; t++) total += count(s, 'made:' + chain + '_0' + t);
    return total;
  }

  /* ---------------------------------------------------------------- 초기 보드
     새 왕국을 열 때 손에 쥐여 주는 씨앗 아이템. 63칸 중 9칸만 채워
     약 54칸을 비워 둔다. (GDD 2.9 '초기 빈 공간 약 40칸' 목표보다 넉넉하게
     시작해 첫 합성 손맛을 막지 않는다)                                    */
  var START_ITEMS = ['wood_01', 'wood_01', 'wood_01', 'stone_01', 'stone_01',
    'food_01', 'food_01', 'treasure_01'];

  var BALANCE = {
    energyMax: 100,
    energyRegenSec: 180,      // 3분당 1
    produceEnergy: 3,
    storageBase: 10,
    storagePerLevel: 5,
    energyRefillGem: 1,       // 보석 1개 = 에너지 30
    energyRefillAmount: 30
  };

  global.MK = global.MK || {};
  global.MK.Data = {
    COLS: COLS, ROWS: ROWS, CELLS: COLS * ROWS,
    CHAINS: CHAINS, CHAIN_LIST: CHAIN_LIST, ITEMS: ITEMS,
    PRODUCERS: PRODUCERS, BUILDINGS: BUILDINGS, BUILDING_UP: BUILDING_UP,
    REGIONS: REGIONS, JOBS: JOBS, XP_TABLE: XP_TABLE, QUESTS: QUESTS,
    START_ITEMS: START_ITEMS, BALANCE: BALANCE,
    helper: { count: count, has: has, residents: residents, builtCount: builtCount, chainMade: chainMade }
  };
})(window);
