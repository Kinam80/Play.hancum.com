/* =====================================================================
   치매예방 한판 맞고 — 화투 48장 + 보너스 2장 (오리지널 SVG 패)
   ---------------------------------------------------------------------
   · 한국 화투 규격(1~12월 × 4장)을 그대로 따르며, 그림은 이 게임을 위해
     새로 그린 오리지널 벡터(SVG)입니다.
   · 큰 월 숫자 배지(.m-num)는 "월 숫자 크게 보기" 설정에서 CSS 로 커집니다.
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
  var MONTH_ACCENT = {
    1: '#2e7d32', 2: '#d81b60', 3: '#e91e63', 4: '#6a3fb5', 5: '#1e6fd9', 6: '#c2185b',
    7: '#d84315', 8: '#37474f', 9: '#e6a100', 10: '#e65100', 11: '#5e35b1', 12: '#00796b', 0: '#b8860b'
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

  /* ------------------------------------------------------------ 공통 그림 도구 */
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
  function leaf(cx, cy, rx, ry, rot, fill) {
    return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + fill + '" transform="rotate(' + rot + ' ' + cx + ' ' + cy + ')"/>';
  }

  /* ------------------------------------------------------------ 월별 배경 그림 */
  var MOTIFS = {
    1: function () { // 송학 — 소나무와 붉은 해
      return '<circle cx="92" cy="26" r="14" fill="#f6b23c" opacity=".85"/>' +
        '<path d="M30 128 C34 100 40 78 48 58 C52 48 58 40 66 34" fill="none" stroke="#7a4a21" stroke-width="8" stroke-linecap="round"/>' +
        '<path d="M44 86 C56 80 70 80 82 86 M48 66 C60 60 74 60 88 68 M56 48 C66 42 80 42 92 50" fill="none" stroke="#7a4a21" stroke-width="4" stroke-linecap="round"/>' +
        [30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map(function (d) {
          var a = (d * Math.PI) / 180;
          return '<line x1="62" y1="44" x2="' + (62 + Math.cos(a) * 20).toFixed(1) + '" y2="' + (44 + Math.sin(a) * 20).toFixed(1) + '" stroke="#1b6b2e" stroke-width="2.6" stroke-linecap="round"/>';
        }).join('') +
        '<circle cx="62" cy="44" r="4" fill="#0e4d1e"/>' +
        '<path d="M18 128 h84" stroke="#2e7d32" stroke-width="3" opacity=".35"/>';
    },
    2: function () { // 매조 — 홍매화 가지
      return '<path d="M14 112 C36 92 48 74 70 60 C82 52 96 46 108 34" fill="none" stroke="#6d4c41" stroke-width="6" stroke-linecap="round"/>' +
        '<path d="M52 78 C46 62 52 50 62 42 M78 58 C84 64 92 70 100 72" fill="none" stroke="#6d4c41" stroke-width="4" stroke-linecap="round"/>' +
        blossom(42, 84, 15, '#f06292', '#ffd54f', 5) +
        blossom(68, 56, 16, '#ec407a', '#fff176', 5) +
        blossom(94, 40, 12, '#f48fb1', '#ffd54f', 5) +
        blossom(92, 78, 10, '#f8bbd0', '#ffe082', 5) +
        '<circle cx="30" cy="72" r="5" fill="#e91e63"/><circle cx="56" cy="102" r="4.5" fill="#e91e63"/>';
    },
    3: function () { // 벚꽃
      return blossom(38, 48, 19, '#f8bbd0', '#f06292', 5) +
        blossom(78, 72, 21, '#fce4ec', '#f48fb1', 5) +
        blossom(96, 34, 13, '#f8bbd0', '#ec407a', 5) +
        blossom(28, 96, 13, '#fce4ec', '#f06292', 5) +
        blossom(64, 108, 10, '#f8bbd0', '#f48fb1', 5) +
        '<path d="M60 24 C70 32 76 40 82 50" fill="none" stroke="#8d6e63" stroke-width="3.5" stroke-linecap="round"/>' +
        leaf(16, 70, 9, 4, -30, '#a5d6a7') + leaf(104, 98, 9, 4, 40, '#a5d6a7');
    },
    4: function () { // 흑싸리 — 등나무 꽃
      return '<path d="M18 20 C40 26 60 22 78 30 C92 36 100 46 104 60" fill="none" stroke="#5d4037" stroke-width="5" stroke-linecap="round"/>' +
        [[36, 30, 6], [50, 34, 7], [64, 36, 6], [78, 42, 7], [90, 52, 6], [44, 50, 5], [58, 54, 6], [72, 60, 6], [84, 70, 5], [52, 74, 5], [66, 82, 6], [78, 92, 5], [62, 104, 5]].map(function (p) {
          return '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="' + p[2] + '" ry="' + (p[2] * 1.5) + '" fill="#7e57c2" opacity=".88"/>';
        }).join('') +
        leaf(24, 56, 16, 7, -35, '#66bb6a') + leaf(96, 92, 15, 6, 30, '#66bb6a');
    },
    5: function () { // 난초 — 붓꽃
      return '<path d="M20 126 C28 90 36 64 46 34 M36 126 C40 94 46 68 54 46 M70 126 C72 96 78 72 86 52" fill="none" stroke="#2e7d32" stroke-width="5" stroke-linecap="round"/>' +
        leaf(30, 100, 22, 5, -62, '#43a047') + leaf(80, 104, 20, 5, 64, '#43a047') +
        '<path d="M46 34 C30 22 26 42 40 50 C46 54 54 50 58 44 C54 38 50 34 46 34Z" fill="#5c6bc0"/>' +
        '<path d="M46 36 C52 20 64 26 60 42 C58 48 50 48 46 36Z" fill="#7986cb"/>' +
        '<circle cx="47" cy="42" r="4" fill="#fff176"/>' +
        '<path d="M86 52 C72 42 68 60 80 66 C86 69 94 66 96 58 C94 54 90 52 86 52Z" fill="#3f51b5"/>' +
        '<circle cx="86" cy="58" r="3.5" fill="#fff176"/>';
    },
    6: function () { // 모란
      return leaf(26, 84, 22, 10, -32, '#43a047') + leaf(94, 90, 22, 10, 30, '#43a047') + leaf(60, 110, 24, 10, 0, '#66bb6a') +
        blossom(60, 62, 34, '#ec407a', '#ffd54f', 7, -Math.PI / 2) +
        blossom(60, 62, 22, '#f8bbd0', '#f06292', 6) +
        '<circle cx="60" cy="62" r="8" fill="#ffd54f"/>' +
        blossom(28, 44, 10, '#f48fb1', '#fff176', 5) + blossom(94, 46, 10, '#f48fb1', '#fff176', 5);
    },
    7: function () { // 홍싸리
      return '<path d="M18 124 C34 96 34 68 24 42 M44 124 C52 92 60 64 78 40 M74 124 C84 98 98 76 108 58" fill="none" stroke="#558b2f" stroke-width="4" stroke-linecap="round"/>' +
        [[24, 44], [20, 58], [30, 56], [28, 72], [78, 42], [68, 52], [88, 52], [72, 64], [84, 68], [64, 78], [78, 84], [106, 58], [96, 70], [104, 80]].map(function (p) {
          return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="6" fill="#e53935"/>';
        }).join('') +
        leaf(52, 104, 16, 6, -28, '#7cb342') + leaf(94, 104, 14, 6, 34, '#7cb342');
    },
    8: function () { // 공산 — 달과 억새, 기러기
      return '<circle cx="82" cy="42" r="26" fill="#f7c948" opacity=".9"/><circle cx="82" cy="42" r="26" fill="none" stroke="#f0b429" stroke-width="2"/>' +
        '<path d="M12 126 C26 104 30 80 26 56 M30 126 C42 104 48 84 46 64 M52 126 C56 108 60 96 66 86 M88 126 C88 110 92 98 98 88 M104 126 C102 112 104 102 108 94" fill="none" stroke="#8d6e63" stroke-width="3" stroke-linecap="round"/>' +
        [[26, 56], [30, 66], [22, 70], [46, 64], [42, 76], [50, 78], [66, 86], [60, 94], [98, 88], [92, 98], [108, 94], [102, 104]].map(function (p) {
          return '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="5" ry="2.4" fill="#cfd8dc" stroke="#90a4ae" stroke-width="1" transform="rotate(-30 ' + p[0] + ' ' + p[1] + ')"/>';
        }).join('') +
        '<path d="M34 26 q6 -6 12 0 q6 -6 12 0 M62 20 q5 -5 10 0 q5 -5 10 0" fill="none" stroke="#455a64" stroke-width="2.4" stroke-linecap="round"/>';
    },
    9: function () { // 국화
      return leaf(24, 96, 20, 9, -30, '#43a047') + leaf(96, 92, 20, 9, 30, '#43a047') +
        blossom(58, 64, 32, '#ffca28', '#f57f17', 10, -Math.PI / 2) +
        blossom(58, 64, 20, '#ffe082', '#fb8c00', 8) +
        blossom(92, 34, 11, '#ffd54f', '#f57f17', 8) + blossom(28, 44, 10, '#ffe082', '#fb8c00', 8);
    },
    10: function () { // 단풍잎
      var mleaf = function (cx, cy, s, rot, fill) {
        return '<g transform="translate(' + cx + ' ' + cy + ') rotate(' + rot + ') scale(' + s + ')">' +
          '<path d="M0 0 L-6 10 L-18 8 L-12 16 L-22 22 L-8 24 L-6 34 L0 26 L6 34 L8 24 L22 22 L12 16 L18 8 L6 10 Z" fill="' + fill + '"/>' +
          '<path d="M0 4 L0 30" stroke="#6d4c41" stroke-width="1.6"/></g>';
      };
      return mleaf(34, 38, 1.5, -18, '#e53935') + mleaf(82, 44, 1.7, 16, '#fb8c00') + mleaf(56, 82, 1.5, 4, '#f4511e') + mleaf(98, 96, 1.1, 30, '#ffb300');
    },
    11: function () { // 오동 — 큰 잎과 보라 꽃
      return leaf(30, 52, 24, 16, -28, '#43a047') + leaf(90, 60, 24, 16, 28, '#66bb6a') + leaf(60, 104, 26, 14, 0, '#2e7d32') +
        '<path d="M60 110 C58 80 58 56 60 28" fill="none" stroke="#5d4037" stroke-width="5" stroke-linecap="round"/>' +
        [[42, 34], [58, 26], [76, 34], [50, 46], [68, 46]].map(function (p, i) {
          return '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="10" ry="12" fill="' + (i % 2 ? '#9575cd' : '#7e57c2') + '"/><circle cx="' + p[0] + '" cy="' + p[1] + '" r="3" fill="#fff176"/>';
        }).join('');
    },
    12: function () { // 비 — 버드나무와 빗줄기
      return '<path d="M20 18 C40 20 70 22 104 18" fill="none" stroke="#4e342e" stroke-width="5" stroke-linecap="round"/>' +
        '<path d="M30 20 C26 46 32 70 24 98 M48 22 C44 50 50 76 42 104 M66 22 C64 48 68 74 62 96 M84 20 C84 46 88 68 84 92 M98 20 C100 40 96 56 98 74" fill="none" stroke="#26a69a" stroke-width="3" stroke-linecap="round"/>' +
        [30, 48, 66, 84, 98].map(function (x, i) {
          return '<ellipse cx="' + (x - (i % 2 ? 4 : -2)) + '" cy="' + (36 + i * 12) + '" rx="7" ry="3" fill="#80cbc4" transform="rotate(65 ' + x + ' ' + (36 + i * 12) + ')"/>';
        }).join('') +
        '<path d="M14 60 L10 72 M74 44 L70 56 M104 70 L100 82 M40 112 L36 124" stroke="#4dd0e1" stroke-width="2.4" stroke-linecap="round"/>';
    }
  };

  /* ------------------------------------------------------------ 열끗 아이콘 */
  function yeolIcon(card) {
    var m = card.month;
    if (m === 2) { // 꾀꼬리
      return '<path d="M40 72 C46 54 66 50 76 62 C84 60 90 66 92 72 L80 74 C76 84 56 86 46 78 Z" fill="#fdd835" stroke="#8d6e00" stroke-width="2"/>' +
        '<circle cx="68" cy="62" r="2.6" fill="#333"/><path d="M78 64 L90 66 L78 70 Z" fill="#ef6c00"/>' +
        '<path d="M46 78 L32 88 M52 82 L40 94" stroke="#8d6e00" stroke-width="3" stroke-linecap="round"/>';
    }
    if (m === 4) { // 두견새
      return '<path d="M36 70 C46 54 70 54 80 66 L94 60 L86 74 C78 86 52 88 42 78 Z" fill="#78909c" stroke="#37474f" stroke-width="2"/>' +
        '<circle cx="72" cy="64" r="2.4" fill="#fff"/><path d="M82 68 L94 68 L82 74 Z" fill="#ffb300"/>' +
        '<path d="M40 78 L26 90 M48 84 L34 96" stroke="#37474f" stroke-width="3" stroke-linecap="round"/>';
    }
    if (m === 5) { // 물가 다리
      return '<path d="M18 84 C30 64 90 64 102 84 L102 92 L18 92 Z" fill="#8d6e63"/>' +
        '<path d="M30 76 L30 92 M44 70 L44 92 M58 68 L58 92 M72 68 L72 92 M86 70 L86 92" stroke="#5d4037" stroke-width="3"/>' +
        '<path d="M18 92 C30 102 90 102 102 92" fill="none" stroke="#29b6f6" stroke-width="4"/>' +
        '<path d="M22 84 C34 66 86 66 98 84" fill="none" stroke="#6d4c41" stroke-width="3"/>';
    }
    if (m === 6) { // 나비
      return '<ellipse cx="46" cy="64" rx="20" ry="15" fill="#ba68c8" stroke="#6a1b9a" stroke-width="2" transform="rotate(-25 46 64)"/>' +
        '<ellipse cx="74" cy="64" rx="20" ry="15" fill="#ce93d8" stroke="#6a1b9a" stroke-width="2" transform="rotate(25 74 64)"/>' +
        '<ellipse cx="50" cy="84" rx="13" ry="10" fill="#ab47bc" transform="rotate(20 50 84)"/>' +
        '<ellipse cx="70" cy="84" rx="13" ry="10" fill="#ba68c8" transform="rotate(-20 70 84)"/>' +
        '<rect x="57" y="58" width="6" height="34" rx="3" fill="#4a148c"/>' +
        '<path d="M57 60 C50 48 44 46 40 46 M63 60 C70 48 76 46 80 46" fill="none" stroke="#4a148c" stroke-width="2"/>';
    }
    if (m === 7) { // 멧돼지
      return '<ellipse cx="62" cy="72" rx="30" ry="20" fill="#6d4c41"/>' +
        '<circle cx="90" cy="70" r="12" fill="#795548"/><ellipse cx="100" cy="72" rx="5" ry="6" fill="#ef9a9a"/>' +
        '<path d="M96 80 L101 90 L92 84 Z" fill="#fff" stroke="#333" stroke-width="1"/>' +
        '<circle cx="90" cy="64" r="2.6" fill="#212121"/>' +
        '<path d="M62 54 C64 46 70 46 72 52 M74 54 C78 46 84 46 84 54" fill="none" stroke="#4e342e" stroke-width="4" stroke-linecap="round"/>' +
        '<rect x="34" y="72" width="8" height="22" rx="4" fill="#5d4037"/><rect x="56" y="74" width="8" height="22" rx="4" fill="#5d4037"/><rect x="78" y="74" width="8" height="22" rx="4" fill="#5d4037"/>';
    }
    if (m === 8) { // 기러기
      return '<path d="M22 76 Q36 58 50 74 Q64 56 80 72 Q92 58 104 70" fill="none" stroke="#263238" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<path d="M40 48 Q50 36 60 46 Q70 34 82 44" fill="none" stroke="#37474f" stroke-width="4" stroke-linecap="round"/>';
    }
    if (m === 9) { // 국진 — 술잔
      return '<path d="M34 56 L86 56 L78 80 L42 80 Z" fill="#e53935" stroke="#8e0000" stroke-width="2.5"/>' +
        '<path d="M44 58 L48 78 M58 58 L58 78 M72 58 L68 78" stroke="#ffcdd2" stroke-width="1.6" opacity=".7"/>' +
        '<rect x="56" y="80" width="8" height="16" fill="#8e0000"/><rect x="42" y="94" width="36" height="7" rx="3" fill="#8e0000"/>' +
        '<text x="60" y="73" text-anchor="middle" font-size="15" font-weight="900" fill="#fff">菊</text>';
    }
    if (m === 10) { // 사슴
      return '<ellipse cx="62" cy="74" rx="24" ry="16" fill="#a1887f"/><circle cx="86" cy="62" r="11" fill="#a1887f"/>' +
        '<ellipse cx="94" cy="66" rx="6" ry="5" fill="#d7ccc8"/>' +
        '<path d="M82 52 C78 40 72 38 68 32 M82 52 C84 40 90 36 94 30 M86 50 C90 42 98 42 102 36" fill="none" stroke="#5d4037" stroke-width="3" stroke-linecap="round"/>' +
        '<circle cx="88" cy="60" r="2.2" fill="#212121"/>' +
        '<path d="M44 88 L42 106 M60 88 L60 106 M78 88 L80 106" stroke="#6d4c41" stroke-width="5" stroke-linecap="round"/>';
    }
    if (m === 12) { // 제비
      return '<path d="M34 68 C46 52 70 54 80 66 L106 54 L92 74 L102 86 L78 78 C62 86 42 82 34 68 Z" fill="#37474f"/>' +
        '<circle cx="56" cy="64" r="2.2" fill="#fff"/><path d="M42 70 L28 64 L38 76 Z" fill="#ef6c00"/>' +
        '<path d="M56 70 C58 76 62 78 66 76" fill="none" stroke="#eceff1" stroke-width="3"/>';
    }
    return '';
  }

  /* ------------------------------------------------------------ 카드 SVG */
  function cardSvg(id) {
    var c = CARD_MAP[id];
    if (!c) return '';
    var bg = MONTH_BG[c.month] || '#f7f1e6';
    var accent = MONTH_ACCENT[c.month] || '#a1662f';
    var out = '<svg class="h-card-svg" viewBox="0 0 120 180" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + c.name + '">';
    // 바탕 + 테두리
    out += '<rect x="2" y="2" width="116" height="176" rx="10" fill="' + bg + '" stroke="#8a6a44" stroke-width="3"/>';
    out += '<rect x="6" y="6" width="108" height="168" rx="7" fill="none" stroke="' + accent + '" stroke-width="1.2" opacity=".35"/>';

    if (c.kind === 'bonus') {
      out += '<rect x="2" y="2" width="116" height="176" rx="10" fill="#fff3c4" stroke="#c9922e" stroke-width="3"/>';
      out += '<path d="M60 30 L70 58 L100 60 L77 78 L85 108 L60 90 L35 108 L43 78 L20 60 L50 58 Z" fill="#f6b23c" stroke="#b8860b" stroke-width="3" stroke-linejoin="round"/>';
      out += '<text x="60" y="92" text-anchor="middle" font-size="42" font-weight="900" fill="#fff" stroke="#b8860b" stroke-width="1.5">' + c.bonus_value + '</text>';
      out += '<text x="60" y="138" text-anchor="middle" font-size="17" font-weight="900" fill="#8a5a00">보너스 ' + (c.bonus_value === 2 ? '쌍피' : '삼피') + '</text>';
      out += '<text x="60" y="158" text-anchor="middle" font-size="12" font-weight="800" fill="#a1662f">피 ' + c.bonus_value + '장 값</text>';
      out += '<circle cx="24" cy="26" r="16" fill="#f6b23c" stroke="#b8860b" stroke-width="2"/><text x="24" y="33" text-anchor="middle" font-size="20" font-weight="900" fill="#fff">★</text>';
      out += '</svg>';
      return out;
    }

    // 월별 그림
    var motif = (MOTIFS[c.month] || function () { return ''; })();
    out += '<g opacity="' + (c.kind === 'gwang' ? '.82' : '.95') + '">' + motif + '</g>';

    // 광 — 금빛 테두리 + 光 인장
    if (c.kind === 'gwang') {
      if (c.rain) {
        out += '<path d="M14 118 C24 104 40 102 50 112 C58 104 74 104 82 112 C92 104 106 108 108 120 C104 130 92 134 78 130 C68 138 50 138 40 130 C28 134 16 128 14 118 Z" fill="#546e7a" opacity=".55"/>';
        out += '<path d="M30 138 l-4 10 M48 138 l-4 10 M66 138 l-4 10 M84 138 l-4 10" stroke="#4dd0e1" stroke-width="2.4" stroke-linecap="round"/>';
      }
      out += '<circle cx="88" cy="30" r="22" fill="#d32f2f" stroke="#ffd54f" stroke-width="3"/>';
      out += '<text x="88" y="39" text-anchor="middle" font-size="24" font-weight="900" fill="#fff6d6">光</text>';
      out += '<circle cx="88" cy="30" r="26" fill="none" stroke="#f6b23c" stroke-width="2" stroke-dasharray="3 4"/>';
      out += '<circle cx="16" cy="22" r="3" fill="#f6b23c"/><circle cx="24" cy="12" r="2" fill="#f6b23c"/><circle cx="10" cy="34" r="2" fill="#f6b23c"/>';
    }

    // 열끗 — 동물/사물 아이콘 + 파란 표
    if (c.kind === 'yeolkkeut') {
      out += '<rect x="14" y="42" width="92" height="64" rx="14" fill="#ffffff" opacity=".82"/>';
      out += '<rect x="14" y="42" width="92" height="64" rx="14" fill="none" stroke="#1e6fd9" stroke-width="2" opacity=".5"/>';
      out += yeolIcon(c);
      if (c.bird) out += '<text x="104" y="102" text-anchor="end" font-size="12" font-weight="900" fill="#1565c0">고도리</text>';
    }

    // 띠 — 대각선 색 띠
    if (c.kind === 'tti') {
      var bandFill = c.band === 'hongdan' ? '#d32f2f' : (c.band === 'cheongdan' ? '#1565c0' : '#e53935');
      var bandText = c.band === 'hongdan' ? '홍단' : (c.band === 'cheongdan' ? '청단' : (c.band === 'chodan' ? '초단' : '비띠'));
      out += '<g transform="rotate(-28 60 88)">';
      out += '<rect x="-8" y="66" width="136" height="36" fill="' + bandFill + '" opacity="' + (c.band === 'bitti' ? '.72' : '.95') + '"/>';
      if (c.band === 'chodan' || c.band === 'bitti') out += '<rect x="-8" y="66" width="136" height="36" fill="none" stroke="#ffebee" stroke-width="2.5" stroke-dasharray="8 5"/>';
      out += '<text x="60" y="92" text-anchor="middle" font-size="24" font-weight="900" fill="#fff" letter-spacing="3">' + bandText + '</text>';
      out += '</g>';
      if (c.band === 'bitti') out += '<text x="60" y="152" text-anchor="middle" font-size="11" font-weight="800" fill="#b71c1c">초단 아님</text>';
    }

    // 국진 — 술잔(열끗) + 쌍피 선택 표시
    if (c.kind === 'gujin') {
      out += '<rect x="14" y="42" width="92" height="64" rx="14" fill="#fff" opacity=".85"/>';
      out += yeolIcon(c);
      out += '<rect x="20" y="106" width="80" height="18" rx="9" fill="#ff8f00"/>';
      out += '<text x="60" y="119" text-anchor="middle" font-size="12" font-weight="900" fill="#fff">열끗 ↔ 쌍피</text>';
    }

    // 쌍피 — 붉은 리본 + 2
    if (c.ssang) {
      out += '<g transform="rotate(-14 60 120)"><rect x="10" y="104" width="100" height="34" rx="8" fill="#c62828"/>';
      out += '<text x="60" y="128" text-anchor="middle" font-size="20" font-weight="900" fill="#fff">쌍피 2</text></g>';
    }

    // 위쪽 월 배지 + 종류 칩
    var kindLabel = c.kind === 'gwang' ? '광' : (c.kind === 'yeolkkeut' ? '열끗' : (c.kind === 'tti' ? (c.band === 'hongdan' ? '홍단' : c.band === 'cheongdan' ? '청단' : c.band === 'chodan' ? '초단' : '비띠') : (c.kind === 'gujin' ? '국진' : (c.ssang ? '쌍피' : '피'))));
    var chipFill = c.kind === 'gwang' ? '#b8860b' : (c.kind === 'yeolkkeut' || c.kind === 'gujin' ? '#1565c0' : (c.kind === 'tti' ? (c.band === 'cheongdan' ? '#1565c0' : '#c62828') : (c.ssang ? '#c62828' : '#6d5a45')));
    out += '<circle class="m-badge" cx="24" cy="24" r="18" fill="#ffffff" stroke="' + accent + '" stroke-width="2.5"/>';
    out += '<text class="m-num" x="24" y="32" text-anchor="middle" font-size="23" font-weight="900" fill="' + accent + '" font-family="sans-serif">' + c.month + '</text>';

    // 아래 종류 칩 + 월 이름
    out += '<rect x="28" y="150" width="64" height="20" rx="10" fill="' + chipFill + '"/>';
    out += '<text x="60" y="165" text-anchor="middle" font-size="12" font-weight="900" fill="#fff">' + kindLabel + '</text>';
    out += '<text x="60" y="143" text-anchor="middle" font-size="11" font-weight="800" fill="#5d4037" opacity=".8">' + MONTH_NAMES[c.month] + '</text>';

    out += '</svg>';
    return out;
  }

  function cardBackSvg() {
    return '<svg class="h-card-svg" viewBox="0 0 120 180" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<rect x="2" y="2" width="116" height="176" rx="10" fill="#7b1d1d" stroke="#f0c36a" stroke-width="3"/>' +
      '<rect x="9" y="9" width="102" height="162" rx="7" fill="none" stroke="#f0c36a" stroke-width="1.4" opacity=".65" stroke-dasharray="4 4"/>' +
      '<circle cx="60" cy="90" r="34" fill="none" stroke="#f0c36a" stroke-width="2" opacity=".8"/>' +
      blossom(60, 90, 22, '#c2453f', '#f0c36a', 5) +
      '<text x="60" y="97" text-anchor="middle" font-size="20" font-weight="900" fill="#fff0c9">花</text>' +
      '</svg>';
  }

  return {
    MONTH_NAMES: MONTH_NAMES,
    MONTH_BG: MONTH_BG,
    MONTH_ACCENT: MONTH_ACCENT,
    CARDS: CARDS,
    CARD_MAP: CARD_MAP,
    DECK_IDS: DECK_IDS,
    cardSvg: cardSvg,
    cardBackSvg: cardBackSvg
  };
});
