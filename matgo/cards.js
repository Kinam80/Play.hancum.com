/* =====================================================================
   치매예방 한판 맞고 — 화투 48장 + 보너스 2장 (전통 화투 그림 패)
   ---------------------------------------------------------------------
   · 한국 화투 규격(1~12월 × 4장)을 그대로 따르며, 패 그림은 Wikimedia
     Commons 의 한국식 화투(SVG Hwatu) 세트를 카드별 파일로 담았습니다.
     (CC BY-SA 4.0 — 자세한 출처와 조건은 cards/ATTRIBUTION.md)
   · 보너스 쌍피·삼피 2장과 패 뒷면은 이 게임을 위해 새로 그렸습니다.
   · 그림 위의 월 숫자 배지(.m-badge)·족보 힌트 칩(.kind-chip)은 그림이
     아니라 이 게임이 얹는 "치매예방 보조 표시"입니다.
   · 카드 정의는 services/matgo_engine.py 와 1:1 로 같습니다.
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MatgoCards = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MONTH_NAMES = { 0: '보너스', 1: '송학', 2: '매조', 3: '벚꽃', 4: '흑싸리', 5: '난초', 6: '모란', 7: '홍싸리', 8: '공산', 9: '국화', 10: '단풍', 11: '오동', 12: '비' };

  var MONTH_BG = {
    1: '#eef6e6', 2: '#fdeff2', 3: '#fff0f5', 4: '#f3eefc', 5: '#eaf4fd', 6: '#fdeef4',
    7: '#fdece8', 8: '#eef2f8', 9: '#fffbe3', 10: '#fff1e4', 11: '#f4f0fb', 12: '#e8f5f0', 0: '#fff4d6'
  };
  /* 월 숫자 배지 색 — 흰 바탕 위에서 또렷이 읽히도록 어둡고 진한 색만 씁니다 */
  var MONTH_ACCENT = {
    1: '#1b6b3a', 2: '#b0124a', 3: '#c2185b', 4: '#5b3aa8', 5: '#1258c4', 6: '#b0124a',
    7: '#b83a12', 8: '#263840', 9: '#8a5a00', 10: '#b8420f', 11: '#4a2fa0', 12: '#00695c', 0: '#8a5a00'
  };

  /* 카드 그림 파일 지도 — id → { file, month, source }
     · source: 원본 Wikimedia Commons 파일 이름 (한국식 화투 세트, CC BY-SA 4.0)
     · source 가 null 인 카드(bonus2·bonus3)는 이 게임용으로 새로 그린 그림 */
  var CARD_ART = {
    hw01_gwang: { file: 'cards/hw01_gwang.svg', month: 1, source: 'Hwatu January Hikari.svg' },
    hw01_hongdan: { file: 'cards/hw01_hongdan.svg', month: 1, source: 'Hwatu January Tanzaku.svg' },
    hw01_pi_a: { file: 'cards/hw01_pi_a.svg', month: 1, source: 'Hwatu January Kasu 1.svg' },
    hw01_pi_b: { file: 'cards/hw01_pi_b.svg', month: 1, source: 'Hwatu January Kasu 2.svg' },

    hw02_yeol: { file: 'cards/hw02_yeol.svg', month: 2, source: 'Hwatu February Tane.svg' },
    hw02_hongdan: { file: 'cards/hw02_hongdan.svg', month: 2, source: 'Hwatu February Tanzaku.svg' },
    hw02_pi_a: { file: 'cards/hw02_pi_a.svg', month: 2, source: 'Hwatu February Kasu 1.svg' },
    hw02_pi_b: { file: 'cards/hw02_pi_b.svg', month: 2, source: 'Hwatu February Kasu 2.svg' },

    hw03_gwang: { file: 'cards/hw03_gwang.svg', month: 3, source: 'Hwatu March Hikari.svg' },
    hw03_hongdan: { file: 'cards/hw03_hongdan.svg', month: 3, source: 'Hwatu March Tanzaku.svg' },
    hw03_pi_a: { file: 'cards/hw03_pi_a.svg', month: 3, source: 'Hwatu March Kasu 1.svg' },
    hw03_pi_b: { file: 'cards/hw03_pi_b.svg', month: 3, source: 'Hwatu March Kasu 2.svg' },

    hw04_yeol: { file: 'cards/hw04_yeol.svg', month: 4, source: 'Hwatu April Tane.svg' },
    hw04_chodan: { file: 'cards/hw04_chodan.svg', month: 4, source: 'Hwatu April Tanzaku.svg' },
    hw04_pi_a: { file: 'cards/hw04_pi_a.svg', month: 4, source: 'Hwatu April Kasu 1.svg' },
    hw04_pi_b: { file: 'cards/hw04_pi_b.svg', month: 4, source: 'Hwatu April Kasu 2.svg' },

    hw05_yeol: { file: 'cards/hw05_yeol.svg', month: 5, source: 'Hwatu May Tane.svg' },
    hw05_chodan: { file: 'cards/hw05_chodan.svg', month: 5, source: 'Hwatu May Tanzaku.svg' },
    hw05_pi_a: { file: 'cards/hw05_pi_a.svg', month: 5, source: 'Hwatu May Kasu 1.svg' },
    hw05_pi_b: { file: 'cards/hw05_pi_b.svg', month: 5, source: 'Hwatu May Kasu 2.svg' },

    hw06_yeol: { file: 'cards/hw06_yeol.svg', month: 6, source: 'Hwatu June Tane.svg' },
    hw06_cheongdan: { file: 'cards/hw06_cheongdan.svg', month: 6, source: 'Hwatu June Tanzaku.svg' },
    hw06_pi_a: { file: 'cards/hw06_pi_a.svg', month: 6, source: 'Hwatu June Kasu 1.svg' },
    hw06_pi_b: { file: 'cards/hw06_pi_b.svg', month: 6, source: 'Hwatu June Kasu 2.svg' },

    hw07_yeol: { file: 'cards/hw07_yeol.svg', month: 7, source: 'Hwatu July Tane.svg' },
    hw07_chodan: { file: 'cards/hw07_chodan.svg', month: 7, source: 'Hwatu July Tanzaku.svg' },
    hw07_pi_a: { file: 'cards/hw07_pi_a.svg', month: 7, source: 'Hwatu July Kasu 1.svg' },
    hw07_pi_b: { file: 'cards/hw07_pi_b.svg', month: 7, source: 'Hwatu July Kasu 2.svg' },

    hw08_gwang: { file: 'cards/hw08_gwang.svg', month: 8, source: 'Hwatu August Hikari.svg' },
    hw08_yeol: { file: 'cards/hw08_yeol.svg', month: 8, source: 'Hwatu August Tane.svg' },
    hw08_pi_a: { file: 'cards/hw08_pi_a.svg', month: 8, source: 'Hwatu August Kasu 1.svg' },
    hw08_pi_b: { file: 'cards/hw08_pi_b.svg', month: 8, source: 'Hwatu August Kasu 2.svg' },

    hw09_gujin: { file: 'cards/hw09_gujin.svg', month: 9, source: 'Hwatu September Tane.svg' },
    hw09_cheongdan: { file: 'cards/hw09_cheongdan.svg', month: 9, source: 'Hwatu September Tanzaku.svg' },
    hw09_pi_a: { file: 'cards/hw09_pi_a.svg', month: 9, source: 'Hwatu September Kasu 1.svg' },
    hw09_pi_b: { file: 'cards/hw09_pi_b.svg', month: 9, source: 'Hwatu September Kasu 2.svg' },

    hw10_yeol: { file: 'cards/hw10_yeol.svg', month: 10, source: 'Hwatu October Tane.svg' },
    hw10_cheongdan: { file: 'cards/hw10_cheongdan.svg', month: 10, source: 'Hwatu October Tanzaku.svg' },
    hw10_pi_a: { file: 'cards/hw10_pi_a.svg', month: 10, source: 'Hwatu October Kasu 1.svg' },
    hw10_pi_b: { file: 'cards/hw10_pi_b.svg', month: 10, source: 'Hwatu October Kasu 2.svg' },

    hw11_gwang: { file: 'cards/hw11_gwang.svg', month: 11, source: 'Hwatu November Hikari.svg' },
    hw11_pi_a: { file: 'cards/hw11_pi_a.svg', month: 11, source: 'Hwatu November Kasu 1.svg' },
    hw11_pi_b: { file: 'cards/hw11_pi_b.svg', month: 11, source: 'Hwatu November Kasu 3.svg' },
    hw11_ssangpi: { file: 'cards/hw11_ssangpi.svg', month: 11, source: 'Hwatu November Kasu 2.svg' },

    hw12_gwang: { file: 'cards/hw12_gwang.svg', month: 12, source: 'Hwatu December Hikari.svg' },
    hw12_yeol: { file: 'cards/hw12_yeol.svg', month: 12, source: 'Hwatu December Tane.svg' },
    hw12_bitti: { file: 'cards/hw12_bitti.svg', month: 12, source: 'Hwatu December Tanzaku.svg' },
    hw12_ssangpi: { file: 'cards/hw12_ssangpi.svg', month: 12, source: 'Hwatu December Kasu.svg' },

    bonus2: { file: 'cards/bonus2.svg', month: 0, source: null },
    bonus3: { file: 'cards/bonus3.svg', month: 0, source: null }
  };

  function buildCards() {
    var list = [];
    function add(id, month, kind, name, extra) {
      var c = { id: id, month: month, kind: kind, name: name, band: null, bird: false, rain: false, ssang: false, pe_value: 0, bonus_value: 0 };
      if (extra) for (var k in extra) c[k] = extra[k];
      list.push(c);
    }
    add('hw01_gwang', 1, 'gwang', '1월 송학광');
    add('hw01_hongdan', 1, 'tti', '1월 홍단', { band: 'hongdan' });
    add('hw01_pi_a', 1, 'pi', '1월 피', { pe_value: 1 });
    add('hw01_pi_b', 1, 'pi', '1월 피', { pe_value: 1 });

    add('hw02_yeol', 2, 'yeolkkeut', '2월 매조 새', { bird: true });
    add('hw02_hongdan', 2, 'tti', '2월 홍단', { band: 'hongdan' });
    add('hw02_pi_a', 2, 'pi', '2월 피', { pe_value: 1 });
    add('hw02_pi_b', 2, 'pi', '2월 피', { pe_value: 1 });

    add('hw03_gwang', 3, 'gwang', '3월 벚꽃광');
    add('hw03_hongdan', 3, 'tti', '3월 홍단', { band: 'hongdan' });
    add('hw03_pi_a', 3, 'pi', '3월 피', { pe_value: 1 });
    add('hw03_pi_b', 3, 'pi', '3월 피', { pe_value: 1 });

    add('hw04_yeol', 4, 'yeolkkeut', '4월 흑싸리 새', { bird: true });
    add('hw04_chodan', 4, 'tti', '4월 초단', { band: 'chodan' });
    add('hw04_pi_a', 4, 'pi', '4월 피', { pe_value: 1 });
    add('hw04_pi_b', 4, 'pi', '4월 피', { pe_value: 1 });

    add('hw05_yeol', 5, 'yeolkkeut', '5월 난초 다리');
    add('hw05_chodan', 5, 'tti', '5월 초단', { band: 'chodan' });
    add('hw05_pi_a', 5, 'pi', '5월 피', { pe_value: 1 });
    add('hw05_pi_b', 5, 'pi', '5월 피', { pe_value: 1 });

    add('hw06_yeol', 6, 'yeolkkeut', '6월 모란 나비');
    add('hw06_cheongdan', 6, 'tti', '6월 청단', { band: 'cheongdan' });
    add('hw06_pi_a', 6, 'pi', '6월 피', { pe_value: 1 });
    add('hw06_pi_b', 6, 'pi', '6월 피', { pe_value: 1 });

    add('hw07_yeol', 7, 'yeolkkeut', '7월 홍싸리 멧돼지');
    add('hw07_chodan', 7, 'tti', '7월 초단', { band: 'chodan' });
    add('hw07_pi_a', 7, 'pi', '7월 피', { pe_value: 1 });
    add('hw07_pi_b', 7, 'pi', '7월 피', { pe_value: 1 });

    add('hw08_gwang', 8, 'gwang', '8월 공산광');
    add('hw08_yeol', 8, 'yeolkkeut', '8월 공산 기러기', { bird: true });
    add('hw08_pi_a', 8, 'pi', '8월 피', { pe_value: 1 });
    add('hw08_pi_b', 8, 'pi', '8월 피', { pe_value: 1 });

    add('hw09_gujin', 9, 'gujin', '9월 국진');
    add('hw09_cheongdan', 9, 'tti', '9월 청단', { band: 'cheongdan' });
    add('hw09_pi_a', 9, 'pi', '9월 피', { pe_value: 1 });
    add('hw09_pi_b', 9, 'pi', '9월 피', { pe_value: 1 });

    add('hw10_yeol', 10, 'yeolkkeut', '10월 단풍 사슴');
    add('hw10_cheongdan', 10, 'tti', '10월 청단', { band: 'cheongdan' });
    add('hw10_pi_a', 10, 'pi', '10월 피', { pe_value: 1 });
    add('hw10_pi_b', 10, 'pi', '10월 피', { pe_value: 1 });

    add('hw11_gwang', 11, 'gwang', '11월 오동광');
    add('hw11_pi_a', 11, 'pi', '11월 피', { pe_value: 1 });
    add('hw11_pi_b', 11, 'pi', '11월 피', { pe_value: 1 });
    add('hw11_ssangpi', 11, 'pi', '11월 오동 쌍피', { ssang: true, pe_value: 2 });

    add('hw12_gwang', 12, 'gwang', '12월 비광', { rain: true });
    add('hw12_yeol', 12, 'yeolkkeut', '12월 비 제비');
    add('hw12_bitti', 12, 'tti', '12월 비띠', { band: 'bitti' });
    add('hw12_ssangpi', 12, 'pi', '12월 비 쌍피', { ssang: true, pe_value: 2 });

    add('bonus2', 0, 'bonus', '보너스 쌍피 (2)', { pe_value: 2, bonus_value: 2 });
    add('bonus3', 0, 'bonus', '보너스 삼피 (3)', { pe_value: 3, bonus_value: 3 });
    return list;
  }

  var CARDS = buildCards();
  var CARD_MAP = {};
  CARDS.forEach(function (c) { CARD_MAP[c.id] = c; });
  var DECK_IDS = CARDS.map(function (c) { return c.id; });

  /* ------------------------------------------------------------ 공통 그림 도구 (뒷면) */
  function blossom(cx, cy, r, petal, center, petals, rot) {
    petals = petals || 5; rot = rot || -Math.PI / 2;
    var out = '', i, a;
    for (i = 0; i < petals; i++) {
      a = rot + (Math.PI * 2 * i) / petals;
      out += '<circle cx="' + (cx + Math.cos(a) * r * 0.58).toFixed(1) + '" cy="' + (cy + Math.sin(a) * r * 0.58).toFixed(1) + '" r="' + (r * 0.46).toFixed(1) + '" fill="' + petal + '"/>';
    }
    out += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.26).toFixed(1) + '" fill="' + center + '"/>';
    return out;
  }

  /* ------------------------------------------------------------ 족보 힌트 칩 */
  function kindLabel(c) {
    if (c.kind === 'gwang') return '광';
    if (c.kind === 'yeolkkeut') return c.bird ? '열끗·고도리' : '열끗';
    if (c.kind === 'gujin') return '국진·쌍피';
    if (c.kind === 'tti') {
      if (c.band === 'hongdan') return '홍단';
      if (c.band === 'cheongdan') return '청단';
      if (c.band === 'chodan') return '초단';
      return '비띠';
    }
    if (c.kind === 'pi') return c.ssang ? '쌍피' : '피';
    if (c.kind === 'bonus') return '보너스';
    return '';
  }
  /* 족보 칩 바탕 — 흰 글씨가 또렷이 보이도록 진한 색 + 흰 테두리 */
  function kindFill(c) {
    if (c.kind === 'gwang' || c.kind === 'bonus') return '#8a5a00';
    if (c.kind === 'yeolkkeut' || c.kind === 'gujin') return '#0d47a1';
    if (c.kind === 'tti') return c.band === 'cheongdan' ? '#0d47a1' : '#b0122a';
    if (c.kind === 'pi') return c.ssang ? '#b0122a' : '#4a3f2f';
    return '#4a3f2f';
  }
  function chipWidth(label) {
    var w = 0;
    for (var i = 0; i < label.length; i++) w += (label.charAt(i) === '·' ? 7 : 14.2);
    return Math.min(95, Math.max(46, w + 18));
  }
  var SVG_FONT = "'Pretendard','Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif";
  var VB_W = 103.2, VB_H = 168.2;

  /* ------------------------------------------------------------ 보조 표시(월 배지 + 족보 칩) 마크업
     · 어르신이 먼저 보는 숫자·등급 표시입니다: 큰 원 + 굵은 테두리 + 큰 글씨
     · 이 표시는 아래에서 그림 한 장(데이터 URI 이미지)으로 묶어 <img>로 얹습니다 */
  function badgeMarkup(c) {
    var accent = MONTH_ACCENT[c.month] || '#8a5a00';
    var out = '';
    if (c.kind === 'bonus') {
      out += '<circle class="m-badge m-star" cx="21" cy="21" r="16.5" fill="#f6b23c" stroke="#8a5a00" stroke-width="2.6"/>';
      out += '<text class="m-star-t" x="21" y="28" text-anchor="middle" font-size="19" font-weight="900" fill="#ffffff">★</text>';
    } else {
      out += '<circle class="m-badge" cx="21" cy="21" r="17.5" fill="#ffffff" stroke="' + accent + '" stroke-width="3.4"/>';
      out += '<text class="m-num" x="21" y="29.4" text-anchor="middle" font-size="25" font-weight="900" fill="' + accent + '" font-family="' + SVG_FONT + '">' + c.month + '</text>';
    }
    var label = kindLabel(c);
    var cw = chipWidth(label);
    var chipY = 132.5, chipH = 22;
    out += '<rect class="kind-chip" x="' + (VB_W / 2 - cw / 2).toFixed(1) + '" y="' + chipY + '" width="' + cw.toFixed(1) + '" height="' + chipH + '" rx="' + (chipH / 2).toFixed(1) + '" fill="' + kindFill(c) + '" stroke="#ffffff" stroke-width="1.6"/>';
    out += '<text class="kind-chip-t" x="' + (VB_W / 2).toFixed(1) + '" y="' + (chipY + 15.8).toFixed(1) + '" text-anchor="middle" font-size="13.2" font-weight="900" fill="#ffffff" font-family="' + SVG_FONT + '">' + label + '</text>';
    return out;
  }

  /* 작은 SVG 문자열 → 데이터 URI (btoa는 한글을 못 담아 UTF-8로 먼저 바꿈) */
  function svgDataUri(svg) {
    try { return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg))); }
    catch (e) { return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); }
  }

  /* ------------------------------------------------------------ 카드 SVG (그림 파일 + 보조 표시) */
  function cardSvg(id) {
    var c = CARD_MAP[id];
    if (!c) return '';
    var art = CARD_ART[id];
    var out = '<svg class="h-card-svg" viewBox="0 0 ' + VB_W + ' ' + VB_H + '" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" role="img" aria-label="' + c.name + '">';
    out += '<image class="h-art" href="' + art.file + '" xlink:href="' + art.file + '" x="0" y="0" width="' + VB_W + '" height="' + VB_H + '" preserveAspectRatio="none"/>';
    out += badgeMarkup(c);
    out += '</svg>';
    return out;
  }

  /* 보조 표시만 따로 — 투명한 카드 크기 SVG 한 장으로 묶어 <img>로 얹습니다.
     (삼성 인터넷 강제 다크 모드는 인라인 SVG를 글자처럼 뒤집지만, <img> 그림은 건드리지 않습니다) */
  var overlayCache = {};
  function cardOverlaySvg(id) {
    var c = CARD_MAP[id];
    if (!c) return '';
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + VB_W + '" height="' + VB_H + '" viewBox="0 0 ' + VB_W + ' ' + VB_H + '">' + badgeMarkup(c) + '</svg>';
  }
  function cardOverlayUri(id) {
    if (!CARD_MAP[id]) return '';
    if (!overlayCache[id]) overlayCache[id] = svgDataUri(cardOverlaySvg(id));
    return overlayCache[id];
  }

  function cardBackSvg() {
    return '<svg class="h-card-svg" viewBox="0 0 ' + VB_W + ' ' + VB_H + '" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<rect x="2" y="2" width="99.2" height="164.2" rx="9" fill="#7b1d1d" stroke="#f0c36a" stroke-width="3"/>' +
      '<rect x="8" y="8" width="87.2" height="152.2" rx="6" fill="none" stroke="#f0c36a" stroke-width="1.4" opacity=".65" stroke-dasharray="4 4"/>' +
      '<circle cx="51.6" cy="84" r="30" fill="none" stroke="#f0c36a" stroke-width="2" opacity=".8"/>' +
      blossom(51.6, 84, 20, '#c2453f', '#f0c36a', 5) +
      '<text x="51.6" y="91" text-anchor="middle" font-size="18" font-weight="900" fill="#fff0c9">花</text>' +
      '</svg>';
  }
  var backUriCache = null;
  function cardBackUri() {
    if (!backUriCache) backUriCache = svgDataUri(cardBackSvg());
    return backUriCache;
  }

  return {
    MONTH_NAMES: MONTH_NAMES,
    MONTH_BG: MONTH_BG,
    MONTH_ACCENT: MONTH_ACCENT,
    CARD_ART: CARD_ART,
    CARDS: CARDS,
    CARD_MAP: CARD_MAP,
    DECK_IDS: DECK_IDS,
    cardSvg: cardSvg,
    cardOverlaySvg: cardOverlaySvg,
    cardOverlayUri: cardOverlayUri,
    cardBackSvg: cardBackSvg,
    cardBackUri: cardBackUri
  };
});
