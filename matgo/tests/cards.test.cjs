/* 치매예방 한판 맞고 — 화투 패 그림 지도·에셋 검증 (node matgo/tests/cards.test.cjs) */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const C = require('../cards.js');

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

const CARDS_DIR = path.join(__dirname, '..', 'cards');
const MONTH_EN = {
  1: 'January', 2: 'February', 3: 'March', 4: 'April', 5: 'May', 6: 'June',
  7: 'July', 8: 'August', 9: 'September', 10: 'October', 11: 'November', 12: 'December'
};

// 한국 화투 12달 — 달마다 실제 그림이 맞는지(광·열끗·띠·피) 기대 지도
const EXPECT = {
  hw01_gwang: 'Hwatu January Hikari.svg',
  hw01_hongdan: 'Hwatu January Tanzaku.svg',
  hw02_yeol: 'Hwatu February Tane.svg',
  hw03_gwang: 'Hwatu March Hikari.svg',
  hw04_yeol: 'Hwatu April Tane.svg',
  hw04_chodan: 'Hwatu April Tanzaku.svg',
  hw05_yeol: 'Hwatu May Tane.svg',
  hw05_chodan: 'Hwatu May Tanzaku.svg',
  hw06_yeol: 'Hwatu June Tane.svg',
  hw06_cheongdan: 'Hwatu June Tanzaku.svg',
  hw07_yeol: 'Hwatu July Tane.svg',
  hw07_chodan: 'Hwatu July Tanzaku.svg',
  hw08_gwang: 'Hwatu August Hikari.svg',
  hw08_yeol: 'Hwatu August Tane.svg',
  hw09_gujin: 'Hwatu September Tane.svg',
  hw09_cheongdan: 'Hwatu September Tanzaku.svg',
  hw10_yeol: 'Hwatu October Tane.svg',
  hw10_cheongdan: 'Hwatu October Tanzaku.svg',
  hw11_gwang: 'Hwatu November Hikari.svg',
  hw11_ssangpi: 'Hwatu November Kasu 2.svg',
  hw12_gwang: 'Hwatu December Hikari.svg',
  hw12_yeol: 'Hwatu December Tane.svg',
  hw12_bitti: 'Hwatu December Tanzaku.svg',
  hw12_ssangpi: 'Hwatu December Kasu.svg'
};

console.log('▶ 패 그림 지도');

test('50장 모두 그림 지도(CARD_ART)와 실제 SVG 파일이 있다', () => {
  assert.strictEqual(C.CARDS.length, 50);
  assert.strictEqual(Object.keys(C.CARD_ART).length, 50);
  for (const c of C.CARDS) {
    const art = C.CARD_ART[c.id];
    assert(art, c.id + ' 그림 지도 없음');
    assert(art.file.startsWith('cards/') && art.file.endsWith('.svg'), c.id + ' 경로');
    const full = path.join(__dirname, '..', art.file);
    assert(fs.existsSync(full), c.id + ' 파일 없음: ' + full);
    const size = fs.statSync(full).size;
    assert(size > 500, c.id + ' 파일이 너무 작음: ' + size);
    const svg = fs.readFileSync(full, 'utf8');
    assert(svg.includes('viewBox="0 0 103.2 168.2"'), c.id + ' viewBox');
    assert(svg.includes('<svg') && svg.trim().endsWith('</svg>'), c.id + ' svg 형식');
  }
});

test('그림 지도의 달(month)이 카드 정의와 같고 파일이 겹치지 않는다', () => {
  const files = new Set();
  for (const c of C.CARDS) {
    const art = C.CARD_ART[c.id];
    assert.strictEqual(art.month, c.month, c.id + ' 달');
    assert(!files.has(art.file), '같은 파일을 두 카드가 씀: ' + art.file);
    files.add(art.file);
    if (c.month >= 1) {
      assert(art.source && art.source.startsWith('Hwatu ' + MONTH_EN[c.month] + ' '), c.id + ' 원본 달 이름');
    } else {
      assert.strictEqual(art.source, null, c.id + ' 보너스는 자체 그림');
    }
  }
});

test('전통 화투 핵심 그림이 정확히 매핑됐다 (송학·매조·벚꽃…비광·쌍피)', () => {
  for (const id in EXPECT) {
    assert.strictEqual(C.CARD_ART[id].source, EXPECT[id], id);
  }
  // 11월=오동광 + 쌍피(Kasu 2), 12월=비광 + 비 쌍피(Kasu) — 한국 화투 고유 배열
  assert.strictEqual(C.CARD_ART.hw11_gwang.source, 'Hwatu November Hikari.svg');
  assert.strictEqual(C.CARD_ART.hw12_gwang.source, 'Hwatu December Hikari.svg');
  assert.strictEqual(C.CARD_ART.hw11_ssangpi.source, 'Hwatu November Kasu 2.svg');
  assert.strictEqual(C.CARD_ART.hw12_ssangpi.source, 'Hwatu December Kasu.svg');
  // 고도리 3장 = 2월 꾀꼬리 · 4월 두견 · 8월 기러기
  for (const id of ['hw02_yeol', 'hw04_yeol', 'hw08_yeol']) assert(C.CARD_MAP[id].bird, id + ' 고도리');
  // 48장은 Wikimedia Commons(CC BY-SA 4.0) 원본, 보너스 2장은 자체 그림
  const sourced = Object.values(C.CARD_ART).filter((a) => a.source);
  assert.strictEqual(sourced.length, 48);
  for (const a of sourced) assert(/^Hwatu (January|February|March|April|May|June|July|August|September|October|November|December) .+\.svg$/.test(a.source), a.source);
});

test('cards 폴더에는 지도에 있는 50장 + 출처 문서만 있다', () => {
  const onDisk = fs.readdirSync(CARDS_DIR).filter((f) => !f.startsWith('.'));
  const expected = new Set(Object.values(C.CARD_ART).map((a) => path.basename(a.file)));
  expected.add('ATTRIBUTION.md');
  for (const f of onDisk) assert(expected.has(f), '지도에 없는 파일: ' + f);
  for (const f of expected) assert(onDisk.includes(f), '빠진 파일: ' + f);
  const attr = fs.readFileSync(path.join(CARDS_DIR, 'ATTRIBUTION.md'), 'utf8');
  assert(attr.includes('CC BY-SA 4.0') && attr.includes('commons.wikimedia.org/wiki/Category:SVG_Hwatu'), '출처 문서');
  assert(attr.includes('Spenĉjo') && attr.includes('Louie Mantia'), '원작자 표시');
});

console.log('▶ 카드 그리기 (그림 + 보조 표시)');

test('모든 카드가 그림 파일을 가리키는 SVG로 그려지고 월 배지·족보 칩이 있다', () => {
  for (const c of C.CARDS) {
    const svg = C.cardSvg(c.id);
    assert(svg.startsWith('<svg') && svg.endsWith('</svg>'), c.id);
    assert(svg.includes('href="' + C.CARD_ART[c.id].file + '"'), c.id + ' 그림 링크');
    assert(svg.includes('class="h-art"'), c.id + ' 그림 요소');
    assert(svg.includes('class="kind-chip"'), c.id + ' 족보 칩');
    if (c.kind !== 'bonus') assert(svg.includes('m-num'), c.id + ' 월 숫자');
    else assert(svg.includes('m-star'), c.id + ' 별 배지');
  }
  assert(C.cardBackSvg().includes('<svg') && C.cardBackSvg().includes('viewBox="0 0 103.2 168.2"'));
});

test('족보 힌트 칩 글자가 카드 종류와 맞다', () => {
  const svg = (id) => C.cardSvg(id);
  assert(svg('hw01_gwang').includes('>광<'));
  assert(svg('hw02_yeol').includes('>열끗·고도리<'));
  assert(svg('hw05_yeol').includes('>열끗<'));
  assert(svg('hw01_hongdan').includes('>홍단<'));
  assert(svg('hw06_cheongdan').includes('>청단<'));
  assert(svg('hw04_chodan').includes('>초단<'));
  assert(svg('hw12_bitti').includes('>비띠<'));
  assert(svg('hw09_gujin').includes('>국진·쌍피<'));
  assert(svg('hw11_ssangpi').includes('>쌍피<'));
  assert(svg('hw01_pi_a').includes('>피<'));
  assert(svg('bonus2').includes('>보너스<'));
  assert(svg('bonus3').includes('>보너스<'));
  // 없는 id는 빈 문자열
  assert.strictEqual(C.cardSvg('nope'), '');
});

console.log('\n✅ 통과: ' + passed + '개 테스트');
