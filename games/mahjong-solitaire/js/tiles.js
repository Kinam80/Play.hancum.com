/* =====================================================================
   1인 마작 짝맞추기 — 마작패 42종과 순수 SVG 패 그림 (tiles.js)
   ---------------------------------------------------------------------
   · 외부 이미지 0장 · 유료 생성 도구 0건 — 모든 패를 SVG 도형/글자로 직접 그림
   · 정통 표준 기호: 통(구슬) 1~9 · 삭(대나무) 1~9 · 만(숫자+만) 1~9
     · 바람(동·남·서·북) · 삼원(홍·청·백) · 꽃(매화·난초·국화·대나무) · 계절(봄·여름·가을·겨울)
   · 맞춤 규칙: 같은 그림끼리. 꽃패는 꽃끼리, 계절패는 계절끼리 서로 맞춰도 된다.
   · 어르신도 헷갈리지 않게 굵은 획 · 큰 글자 · 높은 대비, 통/삭에는 작은 이름 힌트
   ===================================================================== */
(function () {
  'use strict';

  var FONT = "'Noto Sans CJK KR','Pretendard','Apple SD Gothic Neo','Nanum Gothic','Malgun Gothic',sans-serif";
  var C = {
    blue: '#1d5fbf', sky: '#2563eb', green: '#15803d', deepgreen: '#166534',
    red: '#c62828', orange: '#c2410c', yellow: '#eab308', purple: '#7c3aed',
    pink: '#db2777', teal: '#0f766e', slate: '#475569', navy: '#1e3a8a',
    brown: '#7c4a21'
  };

  var KINDS = {};
  var LIST = [];
  function add(k) {
    k.flower = k.group === 'flower';
    k.season = k.group === 'season';
    KINDS[k.id] = k;
    LIST.push(k);
  }

  /* ---------------- 통 · 삭 · 만 1~9 ---------------- */
  var i, r;
  for (r = 1; r <= 9; r++) add({ id: 'dot' + r, group: 'dot', suit: '통', rank: r, name: r + '통', label: r + '통', showLabel: true });
  for (r = 1; r <= 9; r++) add({ id: 'bam' + r, group: 'bamboo', suit: '삭', rank: r, name: r + '삭', label: r + '삭', showLabel: true });
  for (r = 1; r <= 9; r++) add({ id: 'man' + r, group: 'man', suit: '만', rank: r, name: r + '만', label: r + '만', showLabel: false });

  /* ---------------- 바람 4종 ---------------- */
  [['wind_e', '동', '東'], ['wind_s', '남', '南'], ['wind_w', '서', '西'], ['wind_n', '북', '北']].forEach(function (w) {
    add({ id: w[0], group: 'wind', hanja: w[2], name: w[1], label: w[1], showLabel: false });
  });

  /* ---------------- 삼원 3종 ---------------- */
  [['dragon_red', '홍', '中', C.red], ['dragon_green', '청', '發', C.green], ['dragon_white', '백', '白', C.blue]].forEach(function (d) {
    add({ id: d[0], group: 'dragon', color: d[3], hanja: d[2], name: d[1], label: d[1], showLabel: false });
  });

  /* ---------------- 꽃패 4종 ---------------- */
  [['flower_mae', '매화', 17], ['flower_nan', '난초', 17], ['flower_guk', '국화', 17], ['flower_juk', '대나무', 12.5]].forEach(function (f) {
    add({ id: f[0], group: 'flower', name: f[1], label: '꽃', showLabel: false, nameSize: f[2] });
  });

  /* ---------------- 계절패 4종 ---------------- */
  [['season_spring', '봄'], ['season_summer', '여름'], ['season_autumn', '가을'], ['season_winter', '겨울']].forEach(function (s) {
    add({ id: s[0], group: 'season', name: s[1], label: '계절', showLabel: false });
  });

  /* ---------------- 맞춤 규칙 ----------------
     같은 그림 = 같은 종류. 꽃패는 꽃패끼리, 계절패는 계절패끼리 서로 맞춰도 된다. */
  function kindsMatch(a, b) {
    if (a === b) return true;
    var ka = KINDS[a], kb = KINDS[b];
    if (!ka || !kb) return false;
    if (ka.group === 'flower' && kb.group === 'flower') return true;
    if (ka.group === 'season' && kb.group === 'season') return true;
    return false;
  }
  function groupOf(id) { return KINDS[id].group; }
  /* 짝 계산용 묶음 키: 꽃·계절은 한 묶음으로 센다 */
  function pairKey(id) {
    var k = KINDS[id];
    if (k.group === 'flower') return '__flower';
    if (k.group === 'season') return '__season';
    return id;
  }

  /* =====================================================================
     SVG 패 그림 — viewBox 0 0 100 136 (패 비율 1 : 1.36)
     ===================================================================== */
  var FONT_ATTR = ' font-family="' + FONT.replace(/"/g, '&quot;') + '"';

  function svgText(x, y, size, weight, fill, txt, extra) {
    return '<text x="' + x + '" y="' + y + '" text-anchor="middle" font-size="' + size +
      '" font-weight="' + weight + '" fill="' + fill + '"' + FONT_ATTR + (extra || '') + '>' + txt + '</text>';
  }

  /* ---------- 통(구슬) ---------- */
  var DOT_LAYOUT = {
    1: [[50, 58, 28]],
    2: [[50, 34, 20], [50, 84, 20]],
    3: [[26, 26, 16], [50, 58, 16], [74, 90, 16]],
    4: [[29, 32, 18], [71, 32, 18], [29, 88, 18], [71, 88, 18]],
    5: [[26, 28, 16], [74, 28, 16], [50, 58, 18], [26, 88, 16], [74, 88, 16]],
    6: [[30, 24, 15], [70, 24, 15], [30, 58, 15], [70, 58, 15], [30, 92, 15], [70, 92, 15]],
    7: [[22, 22, 11], [50, 22, 11], [78, 22, 11], [30, 58, 15], [70, 58, 15], [30, 94, 15], [70, 94, 15]],
    8: [[30, 18, 12.5], [70, 18, 12.5], [30, 46, 12.5], [70, 46, 12.5], [30, 74, 12.5], [70, 74, 12.5], [30, 102, 12.5], [70, 102, 12.5]],
    9: [[22, 24, 11.5], [50, 24, 11.5], [78, 24, 11.5], [22, 62, 11.5], [50, 62, 11.5], [78, 62, 11.5], [22, 100, 11.5], [50, 100, 11.5], [78, 100, 11.5]]
  };
  function dotColor(idx, rank) {
    if (rank === 1) return C.red;
    if (rank === 5 && idx === 2) return C.red;
    if (rank === 7 && idx < 3) return C.red;
    if (rank === 9 && idx === 4) return C.red;
    return (idx % 2 === 0) ? C.blue : C.green;
  }
  function dotSvg(cx, cy, rad, col) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + rad + '" fill="' + col + '"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (rad * 0.68).toFixed(1) + '" fill="#fffdf5"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (rad * 0.34).toFixed(1) + '" fill="' + col + '"/>' +
      '<circle cx="' + (cx - rad * 0.26).toFixed(1) + '" cy="' + (cy - rad * 0.3).toFixed(1) + '" r="' + (rad * 0.14).toFixed(1) + '" fill="#ffffff" opacity=".85"/>';
  }
  function drawDots(rank) {
    var pts = DOT_LAYOUT[rank], s = '';
    for (var k = 0; k < pts.length; k++) {
      s += dotSvg(pts[k][0], pts[k][1], pts[k][2], dotColor(k, rank));
    }
    return s;
  }

  /* ---------- 삭(대나무) ---------- */
  var BAM_LAYOUT = {
    1: [[50, 56, 24, 76, 'red']],
    2: [[36, 56, 16, 84, 'green'], [64, 56, 16, 84, 'blue']],
    3: [[50, 26, 15, 38, 'red'], [34, 86, 15, 46, 'green'], [66, 86, 15, 46, 'blue']],
    4: [[33, 32, 15, 46, 'green'], [67, 32, 15, 46, 'blue'], [33, 88, 15, 46, 'green'], [67, 88, 15, 46, 'blue']],
    5: [[28, 27, 14, 38, 'green'], [72, 27, 14, 38, 'green'], [50, 58, 14, 38, 'red'], [28, 89, 14, 38, 'green'], [72, 89, 14, 38, 'green']],
    6: [[26, 34, 14, 44, 'green'], [50, 34, 14, 44, 'blue'], [74, 34, 14, 44, 'green'], [26, 88, 14, 44, 'green'], [50, 88, 14, 44, 'blue'], [74, 88, 14, 44, 'green']],
    7: [[50, 21, 13, 28, 'red'], [26, 56, 13, 32, 'green'], [50, 56, 13, 32, 'blue'], [74, 56, 13, 32, 'green'], [26, 92, 13, 32, 'green'], [50, 92, 13, 32, 'blue'], [74, 92, 13, 32, 'green']],
    8: [[20, 33, 12, 46, 'green'], [40, 33, 12, 46, 'blue'], [60, 33, 12, 46, 'green'], [80, 33, 12, 46, 'blue'], [20, 86, 12, 46, 'green'], [40, 86, 12, 46, 'blue'], [60, 86, 12, 46, 'green'], [80, 86, 12, 46, 'blue']],
    9: [[24, 25, 12, 30, 'green'], [50, 25, 12, 30, 'blue'], [76, 25, 12, 30, 'green'], [24, 59, 12, 30, 'green'], [50, 59, 12, 30, 'red'], [76, 59, 12, 30, 'green'], [24, 93, 12, 30, 'green'], [50, 93, 12, 30, 'blue'], [76, 93, 12, 30, 'green']]
  };
  function bamColor(name) { return name === 'red' ? C.red : (name === 'blue' ? C.blue : C.green); }
  function bambooSvg(cx, cy, w, h, cname) {
    var col = bamColor(cname);
    var x = cx - w / 2, y = cy - h / 2;
    var node = Math.max(2, w * 0.34);
    return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w + '" height="' + h + '" rx="' + (w / 2).toFixed(1) + '" fill="' + col + '" stroke="#0b2f1c" stroke-opacity=".35" stroke-width=".8"/>' +
      '<rect x="' + x.toFixed(1) + '" y="' + (cy - h * 0.26).toFixed(1) + '" width="' + w + '" height="' + node.toFixed(1) + '" fill="#000" opacity=".22"/>' +
      '<rect x="' + x.toFixed(1) + '" y="' + (cy + h * 0.08).toFixed(1) + '" width="' + w + '" height="' + node.toFixed(1) + '" fill="#000" opacity=".22"/>' +
      '<rect x="' + (x + w * 0.2).toFixed(1) + '" y="' + (y + w * 0.45).toFixed(1) + '" width="' + (w * 0.26).toFixed(1) + '" height="' + Math.max(4, h - w * 1.1).toFixed(1) + '" rx="' + (w * 0.13).toFixed(1) + '" fill="#fff" opacity=".38"/>';
  }
  function drawBamboo(rank) {
    var pts = BAM_LAYOUT[rank], s = '';
    if (rank === 1) {
      /* 1삭 — 굵은 대나무 한 대에 잎 두 장 (새 대신 잎으로 꾸밈) */
      s += '<path d="M50 28 Q30 18 16 24 Q34 30 50 38 Z" fill="#15803d"/>' +
        '<path d="M50 28 Q70 18 84 24 Q66 30 50 38 Z" fill="#2b8a4e"/>' +
        '<path d="M50 76 Q28 74 14 86 Q34 90 50 84 Z" fill="#15803d"/>' +
        '<path d="M50 76 Q72 74 86 86 Q66 90 50 84 Z" fill="#2b8a4e"/>';
    }
    for (var k = 0; k < pts.length; k++) s += bambooSvg(pts[k][0], pts[k][1], pts[k][2], pts[k][3], pts[k][4]);
    return s;
  }

  /* ---------- 만(숫자 + 만) ---------- */
  function drawMan(rank) {
    return '<rect x="10" y="10" width="80" height="116" rx="9" fill="none" stroke="#c62828" stroke-opacity=".22" stroke-width="2.4"/>' +
      '<rect x="10" y="82" width="80" height="2.4" fill="#c62828" opacity=".35"/>' +
      svgText(50, 68, 56, 900, C.navy, String(rank)) +
      svgText(50, 118, 34, 900, C.red, '만');
  }

  /* ---------- 바람(동·남·서·북) ---------- */
  function drawWind(kind) {
    return '<rect x="9" y="9" width="82" height="118" rx="10" fill="#1d5fbf" opacity=".08"/>' +
      '<rect x="9" y="9" width="82" height="118" rx="10" fill="none" stroke="#1d5fbf" stroke-opacity=".45" stroke-width="2.6"/>' +
      svgText(50, 36, 22, 800, C.slate, kind.hanja) +
      svgText(50, 100, 54, 900, C.navy, kind.name);
  }

  /* ---------- 삼원(홍·청·백) ---------- */
  function drawDragon(kind) {
    var col = kind.color;
    if (kind.id === 'dragon_white') {
      /* 백판 — 푸른 사각 테두리 */
      return '<rect x="14" y="14" width="72" height="108" rx="8" fill="none" stroke="' + col + '" stroke-width="7"/>' +
        '<rect x="24" y="24" width="52" height="88" rx="4" fill="none" stroke="' + col + '" stroke-opacity=".35" stroke-width="2"/>' +
        svgText(50, 36, 20, 800, C.slate, kind.hanja) +
        svgText(50, 94, 46, 900, col, kind.name);
    }
    return '<rect x="9" y="9" width="82" height="118" rx="10" fill="' + col + '" opacity=".08"/>' +
      '<rect x="9" y="9" width="82" height="118" rx="10" fill="none" stroke="' + col + '" stroke-opacity=".45" stroke-width="2.6"/>' +
      svgText(50, 36, 22, 800, C.slate, kind.hanja) +
      svgText(50, 100, 54, 900, col, kind.name);
  }

  /* ---------- 꽃패(매화·난초·국화·대나무) ---------- */
  function petals(cx, cy, dist, rad, n, fill, stroke, rot) {
    var s = '';
    for (var k = 0; k < n; k++) {
      var a = (Math.PI * 2 * k / n) - Math.PI / 2 + (rot || 0);
      var px = cx + Math.cos(a) * dist, py = cy + Math.sin(a) * dist;
      s += '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="' + rad + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.4"/>';
    }
    return s;
  }
  function flowerIcon(id) {
    if (id === 'flower_mae') {
      /* 매화 — 갈색 가지 위 분홍 다섯 꽃잎 */
      return '<path d="M22 108 Q36 80 48 58" stroke="' + C.brown + '" stroke-width="5.5" fill="none" stroke-linecap="round"/>' +
        '<path d="M42 74 Q62 70 78 52" stroke="' + C.brown + '" stroke-width="4.5" fill="none" stroke-linecap="round"/>' +
        petals(52, 52, 12, 10.5, 5, '#f472b6', '#be185d', 0.2) +
        '<circle cx="52" cy="52" r="7" fill="#fde047" stroke="#ca8a04" stroke-width="1.5"/>' +
        '<circle cx="74" cy="40" r="5" fill="#fb7185"/>';
    }
    if (id === 'flower_nan') {
      /* 난초 — 길게 휘는 잎 + 보라 꽃 */
      return '<path d="M28 108 Q18 68 46 34" stroke="#15803d" stroke-width="6" fill="none" stroke-linecap="round"/>' +
        '<path d="M52 110 Q62 70 84 40" stroke="#2b8a4e" stroke-width="5.5" fill="none" stroke-linecap="round"/>' +
        '<path d="M42 110 Q42 74 26 48" stroke="#166534" stroke-width="4.5" fill="none" stroke-linecap="round"/>' +
        petals(58, 58, 8, 8, 5, '#c084fc', '#7e22ce', 0.5) +
        '<circle cx="58" cy="58" r="4.5" fill="#fde047"/>';
    }
    if (id === 'flower_guk') {
      /* 국화 — 노랑 꽃잎이 빙 둘러 핀 모양 */
      return '<path d="M50 92 L50 108" stroke="#15803d" stroke-width="5" stroke-linecap="round"/>' +
        '<path d="M50 100 Q34 96 26 84 Q42 86 50 94 Z" fill="#15803d"/>' +
        '<path d="M50 100 Q66 96 74 84 Q58 86 50 94 Z" fill="#2b8a4e"/>' +
        petals(50, 56, 16, 8, 12, '#facc15', '#ca8a04', 0) +
        petals(50, 56, 7, 6, 8, '#fb923c', '#c2410c', 0.3) +
        '<circle cx="50" cy="56" r="6" fill="#b45309"/>';
    }
    /* 대나무 — 마디 있는 줄기와 잎 */
    return '<path d="M50 110 L50 26" stroke="#15803d" stroke-width="9" stroke-linecap="round"/>' +
      '<rect x="45" y="52" width="10" height="4" fill="#0b3b20" opacity=".45"/>' +
      '<rect x="45" y="82" width="10" height="4" fill="#0b3b20" opacity=".45"/>' +
      '<path d="M50 46 Q28 34 14 42 Q32 52 50 54 Z" fill="#15803d"/>' +
      '<path d="M50 46 Q72 34 86 42 Q68 52 50 54 Z" fill="#2b8a4e"/>' +
      '<path d="M50 70 Q30 62 18 72 Q36 78 50 76 Z" fill="#2b8a4e"/>' +
      '<path d="M50 70 Q70 62 82 72 Q64 78 50 76 Z" fill="#15803d"/>';
  }
  /* ---------- 계절패(봄·여름·가을·겨울) ---------- */
  function seasonIcon(id) {
    if (id === 'season_spring') {
      return '<path d="M50 96 Q48 74 50 58" stroke="#15803d" stroke-width="5.5" fill="none" stroke-linecap="round"/>' +
        '<path d="M50 84 Q32 76 22 62 Q40 68 50 78 Z" fill="#22a06b"/>' +
        '<path d="M50 84 Q68 76 78 62 Q60 68 50 78 Z" fill="#15803d"/>' +
        petals(50, 48, 12, 10.5, 5, '#f9a8d4', '#db2777', 0) +
        '<circle cx="50" cy="48" r="6.5" fill="#fde047"/>';
    }
    if (id === 'season_summer') {
      return '<circle cx="50" cy="52" r="20" fill="#facc15" stroke="#eab308" stroke-width="2"/>' +
        '<g stroke="#f59e0b" stroke-width="5" stroke-linecap="round">' +
        '<path d="M50 18 L50 26"/><path d="M50 78 L50 86"/><path d="M16 52 L24 52"/><path d="M76 52 L84 52"/>' +
        '<path d="M26 28 L32 34"/><path d="M74 28 L68 34"/><path d="M26 76 L32 70"/><path d="M74 76 L68 70"/></g>' +
        '<path d="M20 102 Q32 92 44 102 T68 102 T84 102" stroke="#2563eb" stroke-width="5" fill="none" stroke-linecap="round"/>';
    }
    if (id === 'season_autumn') {
      /* 가을 — 붉은 단풍잎 */
      return '<path d="M50 100 L50 78" stroke="' + C.brown + '" stroke-width="5" stroke-linecap="round"/>' +
        '<path d="M50 82 L26 74 L36 64 L18 48 L38 50 L42 30 L50 44 L58 30 L62 50 L82 48 L64 64 L74 74 Z" fill="#ea580c" stroke="#9a3412" stroke-width="2" stroke-linejoin="round"/>' +
        '<path d="M50 76 L50 44 M50 62 L34 56 M50 62 L66 56" stroke="#9a3412" stroke-width="2.4" fill="none" stroke-linecap="round"/>';
    }
    /* 겨울 — 푸른 눈송이 */
    var s = '';
    for (var k = 0; k < 6; k++) {
      var a = Math.PI * k / 3;
      var dx = Math.cos(a), dy = Math.sin(a);
      var x1 = 50 + dx * 8, y1 = 56 + dy * 8, x2 = 50 + dx * 34, y2 = 56 + dy * 34;
      s += '<path d="M' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' L' + x2.toFixed(1) + ' ' + y2.toFixed(1) + '" stroke="#2563eb" stroke-width="5" stroke-linecap="round"/>';
      var bx = 50 + dx * 24, by = 56 + dy * 24;
      var p1x = bx + Math.cos(a + 0.75) * 10, p1y = by + Math.sin(a + 0.75) * 10;
      var p2x = bx + Math.cos(a - 0.75) * 10, p2y = by + Math.sin(a - 0.75) * 10;
      s += '<path d="M' + bx.toFixed(1) + ' ' + by.toFixed(1) + ' L' + p1x.toFixed(1) + ' ' + p1y.toFixed(1) + '" stroke="#2563eb" stroke-width="4" stroke-linecap="round"/>';
      s += '<path d="M' + bx.toFixed(1) + ' ' + by.toFixed(1) + ' L' + p2x.toFixed(1) + ' ' + p2y.toFixed(1) + '" stroke="#2563eb" stroke-width="4" stroke-linecap="round"/>';
    }
    s += '<circle cx="50" cy="56" r="7" fill="#93c5fd" stroke="#2563eb" stroke-width="2"/>';
    return s;
  }

  function groupBadge(kind) {
    if (kind.group === 'flower') {
      return '<rect x="64" y="5" width="30" height="18" rx="9" fill="#db2777"/>' + svgText(79, 18.5, 12, 900, '#ffffff', '꽃');
    }
    if (kind.group === 'season') {
      return '<rect x="56" y="5" width="38" height="18" rx="9" fill="#0f766e"/>' + svgText(75, 18.5, 11.5, 900, '#ffffff', '계절');
    }
    return '';
  }

  /* ---------- 패 한 장의 얼굴 SVG ---------- */
  function faceSvg(kindId, opts) {
    var kind = KINDS[kindId];
    if (!kind) return '';
    var showLabel = opts && opts.hintLabels && kind.showLabel;
    var inner = '';
    if (kind.group === 'dot') inner = drawDots(kind.rank);
    else if (kind.group === 'bamboo') inner = drawBamboo(kind.rank);
    else if (kind.group === 'man') inner = drawMan(kind.rank);
    else if (kind.group === 'wind') inner = drawWind(kind);
    else if (kind.group === 'dragon') inner = drawDragon(kind);
    else if (kind.group === 'flower') {
      inner = flowerIcon(kind.id) + groupBadge(kind) +
        svgText(50, 128, kind.nameSize || 16, 900, '#9d174d', kind.name);
    } else if (kind.group === 'season') {
      inner = seasonIcon(kind.id) + groupBadge(kind) +
        svgText(50, 129, 17, 900, '#0f5f58', kind.name);
    }
    if (showLabel) {
      inner += '<rect x="17" y="113" width="66" height="21" rx="10.5" fill="#edf2f8" stroke="#b9c6d6" stroke-width="1.2"/>' +
        svgText(50, 129, 16, 800, '#3f4c60', kind.label);
    }
    return '<svg class="tf" viewBox="0 0 100 136" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">' +
      inner + '</svg>';
  }

  function shortName(kindId) {
    var k = KINDS[kindId];
    if (!k) return '';
    if (k.group === 'flower') return '꽃(' + k.name + ')';
    if (k.group === 'season') return '계절(' + k.name + ')';
    return k.name;
  }

  window.MJTiles = {
    KINDS: KINDS,
    LIST: LIST,
    kindsMatch: kindsMatch,
    groupOf: groupOf,
    pairKey: pairKey,
    faceSvg: faceSvg,
    shortName: shortName
  };
})();
