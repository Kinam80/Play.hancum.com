/* =====================================================================
   404번 막차: 안개 낀 국도 심야버스 — Canvas 일러스트 (100% 코드 아트)
   - 실사 비율의 어두운 인체 실루엣 + 안개 역광 림라이트 + 이목구비가
     없는 깊은 그림자 얼굴(pitch-black void). 만화/개그 요소 배제.
   - 무대: 기사석 1인칭 앞유리 · 오른쪽 접이식 앞문 · 오른쪽 사이드미러
     (다가오는 승객이 비치는 바깥 거울) · 상단 룸미러(이미 탄 승객) ·
     하단 교통카드 단말기.
   - 나중에 assets/*.png 를 enabled:true 로 켜면 같은 슬롯이 PNG로 교체됨.
   ===================================================================== */
window.BUS_ART = (function () {
  var W = 390, H = 844;
  var imgs = {};          /* kind -> HTMLImageElement (PNG 교체용) */
  var bgImg = null;

  /* ---------------------------- 작은 유틸 ---------------------------- */
  function layout(w, h) {
    W = w || 390; H = h || 844;
    var dash = H - 236;
    /* v5: 실제 폰 브라우저 높이(≈620~740)에서도 룸미러·사이드미러·행선판·문이 대시보드/조작 버튼 위에
       모두 들어오도록 세로 스택을 자동 압축한다 (H=844 기준 설계는 그대로 유지). */
    var k = Math.max(0.60, Math.min(1, (H - 280) / 564));      /* 844 → 1 */
    var roomY = 46;
    var roomH = Math.round(92 * k);
    var roomW = Math.round(222 * (0.86 + 0.14 * k));
    var gap1 = Math.round(8 * k);
    var sideTop = roomY + roomH + gap1;
    var remain = Math.max(180, dash - 2 - sideTop);
    var r = Math.max(0.5, Math.min(1, remain / 464));           /* 844: 460/464 ≈ 0.99 */
    var gapS = Math.max(2, Math.round(4 * (0.6 + 0.4 * r)));
    var signH = Math.round(24 * (0.82 + 0.18 * r));
    var sideH = Math.round(222 * r);
    var sideW = Math.round(188 * (0.84 + 0.16 * r));
    var signW = Math.round(126 * (0.84 + 0.16 * r));
    var doorW = Math.round(132 * (0.84 + 0.16 * r));
    var doorH = Math.max(96, remain - sideH - signH - gapS * 2);
    var signY = sideTop + sideH + gapS;
    var doorY = signY + signH + gapS;
    return {
      W: W, H: H,
      room: { x: Math.round((W - roomW) / 2), y: roomY, w: roomW, h: roomH },
      side: { x: W - 2 - sideW, y: sideTop, w: sideW, h: sideH },
      sign: { x: W - 2 - signW, y: signY, w: signW, h: signH },
      door: { x: W - doorW, y: doorY, w: doorW, h: doorH },
      dashTop: dash,
      term: { x: 12, y: dash + 8, w: 136, h: 78 },
      compact: k < 0.999
    };
  }
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  function rrTo(p, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    p.moveTo(x + r, y);
    p.lineTo(x + w - r, y); p.quadraticCurveTo(x + w, y, x + w, y + r);
    p.lineTo(x + w, y + h - r); p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    p.lineTo(x + r, y + h); p.quadraticCurveTo(x, y + h, x, y + h - r);
    p.lineTo(x, y + r); p.quadraticCurveTo(x, y, x + r, y);
    p.closePath();
    return p;
  }
  function ellPath(cx, cy, rx, ry) {
    var p = new Path2D();
    p.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    return p;
  }
  function polyPath(pts, close) {
    var p = new Path2D();
    p.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
    if (close !== false) p.closePath();
    return p;
  }
  function hash(n) { var s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

  /* 고정 노이즈 타일 (필름 그레인) */
  var grainCv = null;
  function grainPattern(ctx) {
    if (!grainCv) {
      grainCv = document.createElement('canvas');
      grainCv.width = 96; grainCv.height = 96;
      var g = grainCv.getContext('2d');
      var id = g.createImageData(96, 96);
      for (var i = 0; i < id.data.length; i += 4) {
        var v = Math.random() * 255;
        id.data[i] = v; id.data[i + 1] = v; id.data[i + 2] = v; id.data[i + 3] = 46;
      }
      g.putImageData(id, 0, 0);
    }
    return ctx.createPattern(grainCv, 'repeat');
  }

  /* 고정 빗방울 좌표 (앞유리에 맺힌 물방울) */
  var DROPS = [];
  for (var di = 0; di < 46; di++) {
    DROPS.push({ x: hash(di * 3.1) * 390, y: 60 + hash(di * 7.7) * 500, r: 1.2 + hash(di * 5.3) * 2.4, sp: 0.4 + hash(di * 9.1) * 1.4, ph: hash(di * 11.3) });
  }

  /* =====================================================================
     인체 — 100단위(키 100) 좌표계. 발바닥이 (0,0). 실사 비율 · 저채도 조명 톤
     - 정상 8종: 피부·머리·옷 색, 가방·소품, 자세가 또렷이 보이게 채색
     - 이상현상: 창백한 살결 / 꺾인 목 / 긴 팔 / 검은 실루엣 + 붉은 시선
     - 도중 돌변: splitFace(얼굴 갈라짐) · invert(거꾸로) — opt.base 옷을 그대로 유지
     - 만화 눈·과장 금지: 작고 어두운 실사 비율의 이목구비
     ===================================================================== */
  var PAL = {
    office:  { hair: '#191b1f', hairHi: '#363a41', skin: '#d2ab8c', skinSh: '#a17c62', top: '#4a596d', topHi: '#66788f', topLo: '#2b3545', bottom: '#2d3542', bottomLo: '#1b212b', shoe: '#0d0e11', acc: '#8a2f28', acc2: '#d6dade', bag: '#6e4f35', bagLo: '#3d2b1d' },
    student: { hair: '#18191e', hairHi: '#33343c', skin: '#dcb595', skinSh: '#ab8569', top: '#3e4f72', topHi: '#5a6d94', topLo: '#253049', bottom: '#2b3242', bottomLo: '#1b202c', shoe: '#111216', acc: '#dde1e4', acc2: '#b23d3d', bag: '#454b56', bagLo: '#282c33' },
    grandma: { hair: '#c4c2ba', hairHi: '#e6e4dc', skin: '#cfb09a', skinSh: '#9b7f6c', top: '#a89b88', topHi: '#c8bca8', topLo: '#6f6458', bottom: '#565049', bottomLo: '#35312d', shoe: '#1b1917', acc: '#e0d9c9', acc2: '#8b6a4f' },
    raincoat:{ hair: '#1c1d21', hairHi: '#36383e', skin: '#d2aa8c', skinSh: '#a17c62', top: '#c9aa3c', topHi: '#efd268', topLo: '#8a7322', bottom: '#2e3239', bottomLo: '#1d2025', shoe: '#131518', acc: '#e0cf7a', acc2: '#1c1d20' },
    rider:   { hair: '#15161a', hairHi: '#2d3037', skin: '#cfa88a', skinSh: '#9e7b61', top: '#46596d', topHi: '#647a92', topLo: '#283543', bottom: '#2a3038', bottomLo: '#1a1e24', shoe: '#0d0e10', helmet: '#56616d', helmetHi: '#94a2b0', acc: '#e8eeee', bag: '#31707f', bagLo: '#1e4855' },
    nurse:   { hair: '#2e231c', hairHi: '#4c3c30', skin: '#e2bd9e', skinSh: '#b08a70', top: '#84c4ad', topHi: '#b0e6d1', topLo: '#4e8a76', bottom: '#d3dbd5', bottomLo: '#a0aba4', shoe: '#e2e6e1', acc: '#f1f5f1', bag: '#c9bda6', bagLo: '#8f836c' },
    ajumma:  { hair: '#241c18', hairHi: '#44352c', skin: '#d6af92', skinSh: '#a58067', top: '#7d5871', topHi: '#a07a95', topLo: '#523649', bottom: '#383b42', bottomLo: '#22242a', shoe: '#151517', acc: '#cfc4a4', acc2: '#b24d3c' },
    worker:  { hair: '#17181b', hairHi: '#31343a', skin: '#cfa88a', skinSh: '#9e7b61', top: '#4b5a6b', topHi: '#677b90', topLo: '#2c3743', bottom: '#2e343c', bottomLo: '#1c2026', shoe: '#3d2f1f', helmet: '#dbaa32', helmetHi: '#f6d477', vest: '#c8d14a', vestHi: '#e8ef78', acc: '#eef1f1', bag: '#3a4048' }
  };
  var ANOM = {
    noFace:   { skin: '#c8c6ba', skinSh: '#95938a', hair: '#121317', hairHi: '#2c2e35', top: '#3e444d', topHi: '#5b636e', topLo: '#252a31', bottom: '#2a2f36', bottomLo: '#191d22', shoe: '#0d0e10' },
    bentNeck: { skin: '#bcb9ad', skinSh: '#8a887f', hair: '#0f1013', hairHi: '#292b31', top: '#40464e', topHi: '#5d6570', topLo: '#252a30', bottom: '#2b3037', bottomLo: '#1a1e23', shoe: '#0d0e10' },
    longNeck: { skin: '#c2bfb2', skinSh: '#8e8c82', hair: '#101115', hairHi: '#2b2d33', top: '#3d434c', topHi: '#59616c', topLo: '#242930', bottom: '#2a2e35', bottomLo: '#191d22', shoe: '#0d0e10' },
    wet:      { skin: '#a9c0be', skinSh: '#728a8b', hair: '#0a0e10', hairHi: '#1f2a2e', top: '#354b52', topHi: '#53737c', topLo: '#1c2b30', bottom: '#222e33', bottomLo: '#141d21', shoe: '#0b0e10' },
    longArms: { skin: '#b5ac9f', skinSh: '#837a6e', hair: '#131417', hairHi: '#2d2f36', top: '#4b5159', topHi: '#6a727d', topLo: '#2b3037', bottom: '#2b2f35', bottomLo: '#191c21', shoe: '#0c0d0f' },
    redEyes:  { skin: '#07090c', skinSh: '#030405', hair: '#020304', hairHi: '#0c1117', top: '#030508', topHi: '#0c1117', topLo: '#010203', bottom: '#020304', bottomLo: '#000000', shoe: '#000000' },
    blackChaser: { skin: '#05070a', skinSh: '#020304', hair: '#010203', hairHi: '#0a0f15', top: '#020407', topHi: '#0b1016', topLo: '#000000', bottom: '#010203', bottomLo: '#000000', shoe: '#000000' }
  };

  /* =====================================================================
     v4: 귀신 질감 도우미 — 창백하고 수척한 피부 · 깊게 패인 검은 눈구멍 · 비대칭 동공 ·
         핏줄 · 젖은 머리카락 커튼 (종류마다 다른 공포 얼굴을 만들기 위한 재료)
     ===================================================================== */
  function ghostSkinBase(ctx, cx, cy, rw, rh, pal) {
    var g = ctx.createRadialGradient(cx - rw * 0.34, cy - rh * 0.36, rw * 0.10, cx + rw * 0.1, cy + rh * 0.2, rh * 1.25);
    g.addColorStop(0, '#dcd8c9');
    g.addColorStop(0.42, pal.skin || '#bdb9ab');
    g.addColorStop(0.82, pal.skinSh || '#7f7d74');
    g.addColorStop(1, '#34363a');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2); ctx.fill();
  }
  function ghostSkinTex(ctx, cx, cy, rw, rh, seed) {
    seed = seed || 1;
    ctx.save();
    ctx.beginPath(); ctx.ellipse(cx, cy, rw * 0.97, rh * 0.97, 0, 0, Math.PI * 2); ctx.clip();
    /* 얼룩 — 핏기 없는 반점 */
    for (var i = 0; i < 7; i++) {
      var a = hash(seed * 3.1 + i * 7.7) * 6.283, rr2 = Math.sqrt(hash(seed + i * 2.3)) * 0.8;
      var bx = cx + Math.cos(a) * rw * rr2, by = cy + Math.sin(a) * rh * rr2;
      var br = rw * (0.16 + hash(seed + i * 5.1) * 0.24);
      var bg = ctx.createRadialGradient(bx, by, 0.1, bx, by, br);
      bg.addColorStop(0, i % 3 === 0 ? 'rgba(72,86,92,0.36)' : 'rgba(52,44,58,0.30)');
      bg.addColorStop(1, 'rgba(60,70,76,0)');
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
    }
    /* 핏줄 — 관자놀이·눈 아래로 가는 검푸른 실핏줄 */
    ctx.strokeStyle = 'rgba(46,58,74,0.55)'; ctx.lineCap = 'round';
    for (var v = 0; v < 3; v++) {
      ctx.lineWidth = 0.16 + hash(seed + v) * 0.10;
      var sx = cx + (v === 0 ? -rw * 0.72 : v === 1 ? rw * 0.66 : -rw * 0.30);
      var sy = cy - rh * (0.66 - v * 0.12);
      ctx.beginPath(); ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(sx + rw * 0.24 * (v === 1 ? -1 : 1), sy + rh * 0.22, sx - rw * 0.10, sy + rh * 0.40, sx + rw * 0.10 * (v === 0 ? -1 : 1), sy + rh * 0.62);
      ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx + rw * 0.05, sy + rh * 0.30); ctx.lineTo(sx + rw * 0.30 * (v === 0 ? -1 : 1), sy + rh * 0.40); ctx.stroke();
    }
    /* 젖은 하이라이트 */
    var hl = ctx.createLinearGradient(cx - rw, cy - rh, cx + rw * 0.2, cy + rh * 0.3);
    hl.addColorStop(0, 'rgba(226,238,238,0.24)'); hl.addColorStop(0.5, 'rgba(226,238,238,0)');
    ctx.fillStyle = hl; ctx.beginPath(); ctx.ellipse(cx - rw * 0.32, cy - rh * 0.36, rw * 0.36, rh * 0.22, -0.5, 0, Math.PI * 2); ctx.fill();
    /* 광대·관자놀이 함몰 그림자 */
    var hlw = ctx.createRadialGradient(cx - rw * 0.62, cy + rh * 0.22, 0.2, cx - rw * 0.62, cy + rh * 0.22, rw * 0.5);
    hlw.addColorStop(0, 'rgba(10,12,16,0.44)'); hlw.addColorStop(1, 'rgba(10,12,16,0)');
    ctx.fillStyle = hlw; ctx.fillRect(cx - rw, cy - rh, rw * 2, rh * 2);
    var hrw = ctx.createRadialGradient(cx + rw * 0.62, cy + rh * 0.22, 0.2, cx + rw * 0.62, cy + rh * 0.22, rw * 0.5);
    hrw.addColorStop(0, 'rgba(10,12,16,0.44)'); hrw.addColorStop(1, 'rgba(10,12,16,0)');
    ctx.fillStyle = hrw; ctx.fillRect(cx - rw, cy - rh, rw * 2, rh * 2);
    ctx.restore();
  }
  function ghostSocket(ctx, cx, cy, rx, ry, rot, opt) {
    opt = opt || {};
    ctx.save();
    /* 패인 눈구멍 — 가장자리가 주먹 눌린 듯 어둡게 꺼진다 */
    var sg = ctx.createRadialGradient(cx, cy, rx * 0.15, cx, cy, ry * 1.55);
    sg.addColorStop(0, 'rgba(0,1,2,0.99)'); sg.addColorStop(0.60, 'rgba(2,3,5,0.95)');
    sg.addColorStop(0.84, 'rgba(22,16,20,0.62)'); sg.addColorStop(1, 'rgba(30,22,26,0)');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx * 1.55, ry * 1.55, rot || 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(0,1,2,0.97)';
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, rot || 0, 0, Math.PI * 2); ctx.fill();
    if (!opt.noRim) {
      ctx.strokeStyle = 'rgba(244,236,222,0.30)'; ctx.lineWidth = 0.20; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.ellipse(cx, cy + ry * 0.25, rx * 1.08, ry * 1.1, rot || 0, 0.35, Math.PI - 0.35); ctx.stroke();
    }
    /* 비대칭 동공 — 한쪽만 비뚤게 빛난다 */
    if (opt.pupil) {
      ctx.shadowColor = opt.pupilCol || 'rgba(255,240,220,0.9)'; ctx.shadowBlur = 2.4;
      ctx.fillStyle = opt.pupilCol || 'rgba(238,232,214,0.92)';
      var pr = opt.pupilR || Math.min(rx, ry) * 0.34;
      ctx.beginPath(); ctx.ellipse(cx + (opt.pupilDx || 0), cy + (opt.pupilDy || 0), pr, pr * 1.15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      if (opt.pupil2) {
        ctx.fillStyle = opt.pupil2Col || 'rgba(220,220,210,0.55)';
        ctx.beginPath(); ctx.arc(cx + opt.pupil2[0], cy + opt.pupil2[1], pr * 0.42, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
  function wetHair(ctx, hairC, hairHi, strands, seed, opt) {
    opt = opt || {};
    var dir = opt.dir === -1 ? -1 : 1;
    ctx.save();
    ctx.lineCap = 'round';
    for (var i = 0; i < strands; i++) {
      var hx = -5.2 + (i / Math.max(1, strands - 1)) * 10.4 + (hash(seed + i * 3.7) - 0.5) * 0.9;
      var top = dir > 0 ? (-100.6 + hash(seed + i * 1.3) * 1.6) : (-94.6 + hash(seed + i * 1.3) * 1.4);
      var len = (opt.len || 19) * (0.72 + hash(seed + i * 5.9) * 0.46);
      var swing = (hash(seed + i * 9.1) - 0.5) * (opt.spread || 3.4);
      var c1x = hx + swing * 0.4, c1y = top + dir * len * 0.36;
      var c2x = hx + swing, c2y = top + dir * len * 0.72;
      var ex = hx + swing * 0.55, ey = top + dir * len;
      ctx.strokeStyle = i % 4 === 0 ? hairHi : hairC;
      ctx.globalAlpha = opt.alpha == null ? 1 : opt.alpha;
      ctx.lineWidth = (opt.w || 0.72) * (0.7 + hash(seed + i * 2.2) * 0.6);
      ctx.beginPath(); ctx.moveTo(hx, top); ctx.bezierCurveTo(c1x, c1y, c2x, c2y, ex, ey); ctx.stroke();
      if (i % 3 === 0) {
        ctx.strokeStyle = 'rgba(150,180,190,0.30)'; ctx.lineWidth = (opt.w || 0.72) * 0.4;
        ctx.beginPath(); ctx.moveTo(hx + 0.2, top + dir * 1); ctx.bezierCurveTo(c1x + 0.2, c1y, c2x + 0.1, c2y, ex + 0.1, ey - dir * 1.2); ctx.stroke();
      }
    }
    ctx.restore();
  }

  /* v4: 종류별로 확실히 다른 공포 얼굴 (로컬 100단위 좌표 · 머리 중심 −92)
     noFace=퀭한 무안구 · longNeck=깊은 눈구멍 · bentNeck=비틀린 고개 · splitFace=어긋나게 찢어진 턱
     wet=젖은 머리카락 커튼 사이 외눈 응시 · longArms=과도하게 늘어난 미소 실루엣 · redEyes/blackChaser=순검은 형체 · invert=거꾸로 뜬 눈 */
  function anomalyHead(ctx, kind, pal, opt) {
    opt = opt || {};
    var hairC = pal.hair || '#0d0f12', hairHi = pal.hairHi || '#272b32';
    var t = opt.time || 0, seed = opt.seed || 1;
    var tw = Math.sin(t * 2.1 + seed);
    var cx = 0, cy = -92.0, rw = 4.95, rh = 6.45;
    function hairCap(rx, ry, cyy) {
      ctx.fillStyle = hairC;
      ctx.beginPath(); ctx.ellipse(-0.2, (cyy == null ? -93.7 : cyy), rx || 6.0, ry || 7.2, 0, 0, Math.PI * 2); ctx.fill();
    }
    if (kind === 'redEyes' || kind === 'blackChaser') {
      ctx.fillStyle = '#04060a';
      ctx.fill(polyPath([[-2.3, -87], [2.3, -87], [3.0, -81.5], [-3.0, -81.5]]));
      ctx.fillStyle = '#05070a';
      ctx.fill(ellPath(0, -92.4, 5.3, 7.0));
      ctx.fillStyle = 'rgba(3,5,8,0.9)';
      ctx.fill(polyPath([[-3.2, -87.2], [2.9, -86.6], [3.4, -82.2], [-1.0, -81.0], [-3.0, -84.0]]));
      return;
    }
    if (kind === 'noFace') {
      /* 「퀭한 무안구」 — 안구 없이 피부가 빈 눈두덩 위로 팽팽하게 달라붙은 얼굴 */
      hairCap(6.0, 7.2, -93.8);
      ghostSkinBase(ctx, cx, cy, rw, rh, pal);
      ghostSkinTex(ctx, cx, cy, rw, rh, seed + 3);
      [-1, 1].forEach(function (s) {
        var ex = s * 2.05, ey = -92.9 + (s < 0 ? 0.12 : -0.12);
        var dg = ctx.createRadialGradient(ex, ey, 0.15, ex, ey, 1.9);
        dg.addColorStop(0, 'rgba(2,3,4,0.90)'); dg.addColorStop(0.5, 'rgba(22,26,30,0.62)'); dg.addColorStop(0.82, 'rgba(84,88,88,0.24)'); dg.addColorStop(1, 'rgba(120,120,116,0)');
        ctx.fillStyle = dg; ctx.beginPath(); ctx.ellipse(ex, ey, 1.9, 1.35, s * 0.16, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(236,232,216,0.34)'; ctx.lineWidth = 0.17; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.ellipse(ex, ey + 0.42, 1.44, 0.86, s * 0.16, 0.25, Math.PI - 0.25); ctx.stroke();
        ctx.strokeStyle = 'rgba(20,22,24,0.35)'; ctx.lineWidth = 0.2;
        ctx.beginPath(); ctx.moveTo(ex - 1.2 * s, ey - 0.95); ctx.quadraticCurveTo(ex, ey - 1.2, ex + 1.15 * s, ey - 0.9); ctx.stroke();
      });
      /* 코 없이 매끈한 얼굴 — 꿰맨 입 (축 처진 일자) */
      ctx.strokeStyle = 'rgba(36,26,28,0.88)'; ctx.lineWidth = 0.45;
      ctx.beginPath(); ctx.moveTo(-1.6, -87.75); ctx.quadraticCurveTo(0, -88.15, 1.65, -87.8); ctx.stroke();
      ctx.strokeStyle = 'rgba(232,226,210,0.45)'; ctx.lineWidth = 0.16;
      for (var sS = 0; sS < 4; sS++) { ctx.beginPath(); ctx.moveTo(-1.15 + sS * 0.74, -88.6); ctx.lineTo(-1.05 + sS * 0.74, -87.6); ctx.stroke(); }
      wetHair(ctx, hairC, hairHi, 5, seed + 11, { len: 9.5, w: 0.58, spread: 2.6 });
      wetHair(ctx, hairC, hairHi, 4, seed + 31, { len: 6.0, w: 0.5, spread: 1.4, alpha: 0.82 });
      return;
    }
    if (kind === 'longNeck') {
      /* 「깊은 눈구멍」 — 창백한 얼굴에 푹 패인 검은 눈구멍, 축 늘어진 턱 */
      hairCap(5.8, 7.0, -94.0);
      ghostSkinBase(ctx, cx, cy + 0.2, rw, rh + 0.35, pal);
      ghostSkinTex(ctx, cx, cy, rw, rh, seed + 7);
      ghostSocket(ctx, -2.05, -93.4, 1.42, 1.05, -0.16, { pupil: true, pupilCol: 'rgba(236,232,214,0.85)', pupilR: 0.34, pupilDx: 0.25 + tw * 0.1, pupilDy: 0.12 });
      ghostSocket(ctx, 1.95, -93.0, 1.18, 0.95, 0.14, {});
      ctx.fillStyle = 'rgba(14,10,12,0.72)';
      ctx.beginPath(); ctx.ellipse(-0.42, -89.7, 0.3, 0.22, 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0.42, -89.7, 0.3, 0.22, -0.2, 0, Math.PI * 2); ctx.fill();
      var jg = ctx.createRadialGradient(0, -86.2, 0.2, 0, -86.2, 2.3);
      jg.addColorStop(0, 'rgba(2,2,3,0.98)'); jg.addColorStop(0.62, 'rgba(8,5,6,0.92)'); jg.addColorStop(1, 'rgba(30,24,26,0)');
      ctx.fillStyle = jg; ctx.beginPath(); ctx.ellipse(0.1 + tw * 0.1, -86.4, 2.1, 1.35, 0.05, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(228,220,204,0.32)'; ctx.lineWidth = 0.18;
      ctx.beginPath(); ctx.ellipse(0.1, -86.2, 1.75, 1.1, 0.05, 0.15, Math.PI - 0.15); ctx.stroke();
      wetHair(ctx, hairC, hairHi, 4, seed + 17, { len: 12.5, w: 0.62, spread: 3.0 });
      wetHair(ctx, hairC, hairHi, 3, seed + 41, { len: 8.5, w: 0.5, spread: 1.6, alpha: 0.85 });
      return;
    }
    if (kind === 'bentNeck') {
      /* 「비틀린 고개」 — 90도로 꺾인 목, 옆으로 기운 얼굴 위로 젖은 머리카락 */
      hairCap(5.9, 7.2, -93.8);
      ghostSkinBase(ctx, cx, cy, rw, rh, pal);
      ghostSkinTex(ctx, cx, cy, rw, rh, seed + 5);
      ghostSocket(ctx, -2.1, -93.2, 1.38, 1.0, -0.18, { pupil: true, pupilCol: 'rgba(232,228,212,0.8)', pupilR: 0.32, pupilDx: -0.3, pupilDy: 0.1 });
      ghostSocket(ctx, 2.0, -92.4, 1.1, 0.9, 0.2, {});
      ctx.fillStyle = 'rgba(4,3,4,0.92)';
      ctx.beginPath(); ctx.ellipse(0.5, -86.9, 1.75, 0.95, -0.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(230,222,206,0.3)'; ctx.lineWidth = 0.18;
      ctx.beginPath(); ctx.ellipse(0.5, -86.8, 1.45, 0.78, -0.2, 0.1, Math.PI - 0.1); ctx.stroke();
      wetHair(ctx, hairC, hairHi, 5, seed + 21, { len: 13, w: 0.66, spread: 3.6 });
      return;
    }
    if (kind === 'splitFace') {
      /* 「어긋나게 찢어진 턱」 — 세로로 찢어진 얼굴, 좌우 반쪽이 위아래로 어긋났다 */
      hairCap(6.0, 7.2, -93.8);
      [1, -1].forEach(function (sd) {
        ctx.save();
        ctx.beginPath(); ctx.rect(sd < 0 ? -11 : 0, -108, 11, 32); ctx.clip();
        ctx.translate(sd * 0.9, sd < 0 ? -1.15 : 1.35);
        ctx.translate(0, -91.8); ctx.rotate(sd * 0.085); ctx.translate(0, 91.8);
        ghostSkinBase(ctx, cx, cy, rw, rh + 0.5, pal);
        ghostSkinTex(ctx, cx, cy, rw, rh, seed + (sd < 0 ? 3 : 8));
        ghostSocket(ctx, sd * 2.1, -93.0, 1.3, 1.0, sd * 0.16, {});
        ctx.fillStyle = 'rgba(4,3,4,0.9)';
        ctx.beginPath(); ctx.ellipse(sd * 1.5, -86.4, 1.5, 0.85, sd * 0.25, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      });
      var cleft = new Path2D();
      cleft.moveTo(0.1, -101.6); cleft.quadraticCurveTo(-2.9, -92, 0, -82.8); cleft.quadraticCurveTo(2.9, -92, 0.1, -101.6); cleft.closePath();
      ctx.fillStyle = '#020304'; ctx.fill(cleft);
      ctx.strokeStyle = 'rgba(248,234,214,0.62)'; ctx.lineWidth = 0.36; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-0.4, -100.8); ctx.quadraticCurveTo(-2.6, -92, -0.4, -84.0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0.5, -100.8); ctx.quadraticCurveTo(2.6, -92, 0.5, -84.0); ctx.stroke();
      ctx.strokeStyle = 'rgba(120,24,20,0.85)'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(-0.75, -97.4); ctx.quadraticCurveTo(-1.8, -92, -0.7, -86.6); ctx.stroke();
      ctx.save();
      ctx.shadowColor = 'rgba(255,48,36,0.95)'; ctx.shadowBlur = 3.8;
      ctx.fillStyle = 'rgba(255,82,60,0.96)';
      ctx.beginPath(); ctx.arc(-0.72, -94.6, 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(0.78, -90.2, 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(6,7,9,0.88)'; ctx.lineWidth = 0.4;
      ctx.beginPath(); ctx.moveTo(0, -100.9); ctx.lineTo(-1.8, -104.6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0.1, -100.9); ctx.lineTo(1.6, -104.9); ctx.stroke();
      wetHair(ctx, hairC, hairHi, 3, seed + 29, { len: 9, w: 0.55, spread: 2.2 });
      return;
    }
    if (kind === 'wet') {
      /* 「젖은 머리카락 커튼 사이 외눈 응시」 — 물에 불은 창백한 얼굴, 머리카락 사이로 한쪽 눈만 */
      hairCap(6.1, 7.3, -93.6);
      ghostSkinBase(ctx, cx, cy, rw, rh, pal);
      ghostSkinTex(ctx, cx, cy, rw, rh, seed + 9);
      var ex2 = 0.55, ey2 = -92.6;
      ctx.save();
      ctx.fillStyle = 'rgba(4,5,7,0.92)';
      ctx.beginPath(); ctx.ellipse(ex2, ey2, 1.75, 1.25, 0.08, 0, Math.PI * 2); ctx.fill();
      var sgw = ctx.createRadialGradient(ex2 - 0.2, ey2 - 0.15, 0.1, ex2, ey2, 1.25);
      sgw.addColorStop(0, 'rgba(232,228,212,0.96)'); sgw.addColorStop(0.65, 'rgba(176,178,168,0.9)'); sgw.addColorStop(1, 'rgba(84,86,84,0.85)');
      ctx.fillStyle = sgw; ctx.beginPath(); ctx.ellipse(ex2, ey2, 1.28, 0.86, 0.08, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(150,26,22,0.72)'; ctx.lineWidth = 0.15; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(ex2 - 1.2, ey2 + 0.2); ctx.quadraticCurveTo(ex2 - 0.5, ey2 - 0.1, ex2 - 0.25, ey2 + 0.15); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ex2 + 1.15, ey2 - 0.1); ctx.quadraticCurveTo(ex2 + 0.55, ey2 + 0.05, ex2 + 0.35, ey2 - 0.12); ctx.stroke();
      ctx.fillStyle = 'rgba(3,4,6,0.98)';
      ctx.beginPath(); ctx.arc(ex2 + 0.22 + tw * 0.1, ey2 - 0.2, 0.52, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(240,244,240,0.85)';
      ctx.beginPath(); ctx.arc(ex2 + 0.36, ey2 - 0.34, 0.12, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      wetHair(ctx, hairC, hairHi, 7, seed + 13, { len: 15.5, w: 0.95, spread: 3.8 });
      wetHair(ctx, hairC, hairHi, 5, seed + 47, { len: 10.5, w: 0.7, spread: 2.2, alpha: 0.9 });
      ctx.fillStyle = 'rgba(186,224,232,0.6)';
      [[-2.2, -87.6 + ((t * 3) % 1) * 1.2], [1.8, -86.4], [0.1, -85.2]].forEach(function (d) { ctx.beginPath(); ctx.ellipse(d[0], d[1], 0.28, 0.72, 0, 0, Math.PI * 2); ctx.fill(); });
      ctx.strokeStyle = 'rgba(120,140,150,0.75)'; ctx.lineWidth = 0.34;
      ctx.beginPath(); ctx.moveTo(-1.1, -88.0); ctx.quadraticCurveTo(0, -87.4, 1.1, -88.1); ctx.stroke();
      return;
    }
    if (kind === 'longArms') {
      /* 「과도하게 늘어난 미소 실루엣」 — 입가가 볼·귀까지 길게 찢어 올라간 검은 미소 */
      hairCap(6.0, 7.2, -93.8);
      ghostSkinBase(ctx, cx, cy, rw, rh, pal);
      ghostSkinTex(ctx, cx, cy, rw, rh, seed + 4);
      ghostSocket(ctx, -2.05, -94.2, 1.32, 1.0, -0.22, { pupil: true, pupilCol: 'rgba(232,228,212,0.78)', pupilR: 0.30, pupilDx: 0.2 });
      ghostSocket(ctx, 2.0, -94.0, 1.32, 1.0, 0.22, {});
      ctx.save();
      ctx.strokeStyle = 'rgba(2,3,4,0.95)'; ctx.lineWidth = 0.85; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-3.9, -90.6); ctx.quadraticCurveTo(-1.8, -86.2, 0, -86.6); ctx.quadraticCurveTo(1.8, -86.2, 3.9, -90.6); ctx.stroke();
      ctx.strokeStyle = 'rgba(228,218,204,0.36)'; ctx.lineWidth = 0.2;
      ctx.beginPath(); ctx.moveTo(-3.6, -90.9); ctx.quadraticCurveTo(-1.7, -86.7, 0, -87.1); ctx.quadraticCurveTo(1.7, -86.7, 3.6, -90.9); ctx.stroke();
      ctx.strokeStyle = 'rgba(70,18,16,0.8)'; ctx.lineWidth = 0.3;
      ctx.beginPath(); ctx.moveTo(-3.9, -90.6); ctx.lineTo(-4.6, -92.2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(3.9, -90.6); ctx.lineTo(4.6, -92.2); ctx.stroke();
      ctx.restore();
      wetHair(ctx, hairC, hairHi, 4, seed + 19, { len: 11, w: 0.6, spread: 2.8 });
      return;
    }
    if (kind === 'invert') {
      /* 「거꾸로 뜬 눈」 — 뒤집힌 얼굴, 거꾸로 뜬 눈으로 응시, 머리카락이 바닥으로 흘러내린다 */
      hairCap(6.0, 7.2, -93.6);
      ghostSkinBase(ctx, cx, cy, rw, rh, pal);
      ghostSkinTex(ctx, cx, cy, rw, rh, seed + 6);
      ghostSocket(ctx, -2.0, -92.6, 1.32, 1.02, -0.14, { pupil: true, pupilCol: 'rgba(236,240,232,0.9)', pupilR: 0.34, pupilDx: 0.0, pupilDy: 0.2, pupil2: [1.45, 0.1], pupil2Col: 'rgba(236,240,232,0.6)' });
      ghostSocket(ctx, 1.98, -92.2, 1.3, 1.0, 0.14, { pupil: true, pupilCol: 'rgba(236,240,232,0.82)', pupilR: 0.3, pupilDx: 0.1, pupilDy: -0.1 });
      ctx.fillStyle = 'rgba(3,3,4,0.94)';
      ctx.beginPath(); ctx.ellipse(0, -86.6, 1.9, 1.15, 0.02, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(230,222,206,0.3)'; ctx.lineWidth = 0.18;
      ctx.beginPath(); ctx.ellipse(0, -86.5, 1.6, 0.92, 0.02, 0.15, Math.PI - 0.15); ctx.stroke();
      wetHair(ctx, hairC, hairHi, 6, seed + 23, { len: 15, w: 0.7, spread: 3.4, alpha: 0.95, dir: -1 });
      return;
    }
    hairCap(6.0, 7.2, -93.7);
    ghostSkinBase(ctx, cx, cy, rw, rh, pal);
  }

  function paintFigure(ctx, kind, opt) {
    opt = opt || {};
    var ghost = !!opt.ghost;
    var walk = opt.walk || 0;
    var rimKind = opt.rim || 'warm';
    var rimA = (opt.rimAlpha == null ? 1 : opt.rimAlpha) * (ghost ? 0.3 : 1);
    var inverted = (kind === 'invert');
    if (inverted) {
      /* 거꾸로 뒤집힌 몸 — 몸통 가운데를 축으로 180° 돌려 머리가 땅에, 다리가 위로 */
      ctx.save();
      ctx.translate(0, -50); ctx.rotate(Math.PI); ctx.translate(0, 50);
    }
    var ANOM_ART = { noFace: 1, bentNeck: 1, longNeck: 1, wet: 1, longArms: 1, splitFace: 1, redEyes: 1, blackChaser: 1, invert: 1 };
    var isAnom = !!ANOM_ART[kind];
    var useBase = !inverted && !!opt.base && !!PAL[opt.base] && isAnom;
    var bk = inverted ? (opt.base || 'office') : (useBase ? opt.base : kind);
    var dark = (kind === 'redEyes' || kind === 'blackChaser');
    var female = (bk === 'nurse' || bk === 'ajumma' || bk === 'student');
    var pad = (bk === 'ajumma' || bk === 'worker') ? 1.5 : 0;

    var pal = Object.assign({}, (isAnom && ANOM[kind]) ? ANOM[kind] : (PAL[bk] || PAL.office));
    if (useBase) {
      var bp = PAL[opt.base];
      ['top', 'topHi', 'topLo', 'bottom', 'bottomLo', 'shoe', 'vest', 'vestHi', 'acc', 'acc2', 'bag', 'bagLo', 'helmet', 'helmetHi'].forEach(function (k) { if (bp[k] != null) pal[k] = bp[k]; });
    }
    if (inverted) { pal.skin = '#c6c1b0'; pal.skinSh = '#94907f'; }
    var skin = pal.skin || '#d2ab8c', skinSh = pal.skinSh || skin;
    var hairC = pal.hair || '#17181c', hairHi = pal.hairHi || '#34363d';

    var rimRGB = rimKind === 'cold' ? '156,206,228' : rimKind === 'red' ? '255,92,66' : rimKind === 'cabin' ? '255,220,160' : rimKind === 'dim' ? '168,166,150' : rimKind === 'headlight' ? '206,228,255' : '255,200,128';
    var rimGrad = ctx.createLinearGradient(-18, 0, 12, 0);
    rimGrad.addColorStop(0, 'rgba(' + rimRGB + ',' + (0.78 * rimA).toFixed(3) + ')');
    rimGrad.addColorStop(0.10, 'rgba(' + rimRGB + ',' + (0.36 * rimA).toFixed(3) + ')');
    rimGrad.addColorStop(0.24, 'rgba(' + rimRGB + ',' + (0.08 * rimA).toFixed(3) + ')');
    rimGrad.addColorStop(0.36, 'rgba(' + rimRGB + ',0)');

    var sw = (female ? 12.2 : 13.8) + pad;
    var waist = (female ? 9.3 : 10.2) + pad * 0.8;
    /* v5: 걸을 때는 보폭과 발 들어 올림이 또렷하게 (정지·룸미러 앉은 자세는 기존 그대로) */
    var walking = !!walk;
    var swAmp = walking ? 3.6 : 2.0;
    var sw1 = Math.sin(walk) * swAmp, sw2 = Math.sin(walk + Math.PI) * swAmp;
    var lift1 = walking ? Math.max(0, Math.sin(walk)) * 2.3 : 0;
    var lift2 = walking ? Math.max(0, -Math.sin(walk)) * 2.3 : 0;

    var backParts = [];
    function addBack(p, fill) { backParts.push({ p: p, fill: fill }); }
    var gTop = ctx.createLinearGradient(0, -106, 0, 2);
    gTop.addColorStop(0, pal.topHi || pal.top); gTop.addColorStop(0.5, pal.top); gTop.addColorStop(1, pal.topLo || pal.top);
    var gBot = ctx.createLinearGradient(0, -50, 0, 2);
    gBot.addColorStop(0, pal.bottom || '#2c3038'); gBot.addColorStop(1, pal.bottomLo || pal.bottom || '#1a1d22');

    /* ---------- 몸 뒤 소품 ---------- */
    if (bk === 'student' || bk === 'rider') {
      var bpk = new Path2D();
      var bx1 = bk === 'rider' ? -14.6 : -11, bx2 = bk === 'rider' ? 14.2 : 11;
      var by1 = bk === 'rider' ? -81 : -80, by2 = bk === 'rider' ? -45 : -55;
      bpk.moveTo(bx1 + 3.4, by1); bpk.quadraticCurveTo(bx1, by1, bx1, by1 + 4.4);
      bpk.lineTo(bx1, by2 - 3.4); bpk.quadraticCurveTo(bx1, by2, bx1 + 3.4, by2);
      bpk.lineTo(bx2 - 3.4, by2); bpk.quadraticCurveTo(bx2, by2, bx2, by2 - 3.4);
      bpk.lineTo(bx2, by1 + 4.4); bpk.quadraticCurveTo(bx2, by1, bx2 - 3.4, by1);
      bpk.closePath();
      var gBag = ctx.createLinearGradient(0, by1, 0, by2);
      gBag.addColorStop(0, pal.topHi || pal.bag); gBag.addColorStop(1, pal.bagLo || '#22262c');
      addBack(bpk, gBag);
    }
    if (bk === 'grandma') {
      var gBun = ctx.createLinearGradient(0, -77, 0, -55);
      gBun.addColorStop(0, pal.acc || '#c9bda6'); gBun.addColorStop(1, pal.acc2 || '#6e5640');
      addBack(ellPath(-10, -66, 9.4, 10.6), gBun);
      addBack(polyPath([[-18, -73], [-3, -75], [-4, -66], [-17, -63]]), pal.acc2 || '#8b6a4f');
    }
    if (bk === 'nurse') {
      var bagN = new Path2D(); rrTo(bagN, -18.2, -46, 8.2, 11.4, 1.6);
      addBack(bagN, pal.bag || '#c9bda6');
    }
    if (kind === 'bentNeck') {
      var hairP = new Path2D();
      hairP.moveTo(8.4, -84.4); hairP.quadraticCurveTo(6.2, -68, 8.0, -47);
      hairP.quadraticCurveTo(11, -64, 12.2, -78); hairP.quadraticCurveTo(13.4, -64, 13.0, -46);
      hairP.quadraticCurveTo(16.4, -63, 16.8, -76); hairP.quadraticCurveTo(18.6, -66, 18.2, -49);
      hairP.quadraticCurveTo(21.4, -64, 20.6, -78); hairP.closePath();
      addBack(hairP, hairC);
    }
    if (kind === 'wet') {
      var wh = new Path2D();
      wh.moveTo(-6.4, -97); wh.quadraticCurveTo(-8.6, -78, -5.6, -61);
      wh.quadraticCurveTo(-2.2, -79, -1.2, -90); wh.quadraticCurveTo(1, -75, 2.2, -59);
      wh.quadraticCurveTo(5.6, -77, 5.6, -92); wh.quadraticCurveTo(7.6, -80, 8.8, -63);
      wh.quadraticCurveTo(10.2, -84, 6.8, -98); wh.closePath();
      addBack(wh, hairC);
    }
    if (kind === 'splitFace') {
      /* 갈라진 머리카락 — 정수리부터 머리카락이 좌우로 벌어져 있다 */
      var sph = new Path2D();
      sph.moveTo(-5.8, -96.2); sph.quadraticCurveTo(-4.4, -104.6, -1.6, -104.2);
      sph.quadraticCurveTo(-2.8, -100, -1.4, -95.6); sph.lineTo(-3.4, -90.6); sph.closePath();
      addBack(sph, hairC);
      var sph2 = new Path2D();
      sph2.moveTo(5.8, -96.2); sph2.quadraticCurveTo(4.4, -104.6, 1.6, -104.2);
      sph2.quadraticCurveTo(2.8, -100, 1.4, -95.6); sph2.lineTo(3.4, -90.6); sph2.closePath();
      addBack(sph2, hairC);
    }
    if (inverted) {
      /* 거꾸로 — 바닥(로컬 위쪽)에 흘러내린 머리카락 */
      var ih1 = new Path2D();
      ih1.moveTo(-5.4, -95.6); ih1.quadraticCurveTo(-7.4, -103, -5.2, -109.4);
      ih1.quadraticCurveTo(-2.4, -103.4, -1.6, -98.6); ih1.quadraticCurveTo(0.8, -104.4, 1.8, -110.2);
      ih1.quadraticCurveTo(4.8, -104, 5.2, -99.2); ih1.quadraticCurveTo(7.2, -104.6, 8.4, -108.4);
      ih1.quadraticCurveTo(8.8, -101.4, 5.8, -95.4); ih1.closePath();
      addBack(ih1, hairC);
    }
    /* 긴 머리 (여성 승객) — 뒷머리가 어깨 위로 보인다 */
    if ((bk === 'nurse' || bk === 'ajumma' || bk === 'student' || bk === 'grandma') && kind !== 'bentNeck' && kind !== 'longNeck' && !inverted) {
      var hl = new Path2D();
      hl.moveTo(-5.8, -94.6); hl.quadraticCurveTo(-8.6, -86, -7.2, -77.6);
      hl.quadraticCurveTo(0, -74.6, 7.2, -77.6); hl.quadraticCurveTo(8.6, -86, 5.8, -94.6); hl.closePath();
      addBack(hl, hairC);
    }

    /* ---------- 얼굴 그리기 (100단위 로컬 좌표) ---------- */
    function face(cx, cy, rw, rh, style) {
      var fg = ctx.createRadialGradient(cx - rw * 0.32, cy - rh * 0.28, rw * 0.12, cx, cy + rh * 0.1, rh * 1.15);
      fg.addColorStop(0, skin); fg.addColorStop(0.55, skin); fg.addColorStop(1, skinSh);
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2); ctx.fill();
      var shd = ctx.createLinearGradient(cx + rw * 0.05, 0, cx + rw * 1.05, 0);
      shd.addColorStop(0, 'rgba(16,10,8,0)'); shd.addColorStop(1, 'rgba(16,10,8,0.36)');
      ctx.save(); ctx.beginPath(); ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = shd; ctx.fillRect(cx - rw, cy - rh, rw * 2, rh * 2); ctx.restore();
      if (style === 'blank') return;
      var hollow = (style === 'hollow' || style === 'split');
      ctx.fillStyle = hollow ? 'rgba(6,5,5,0.88)' : 'rgba(24,15,12,0.82)';
      var ey = cy - rh * 0.02, erx = rw * (hollow ? 0.26 : 0.18), ery = rh * (hollow ? 0.12 : 0.07);
      ctx.beginPath(); ctx.ellipse(cx - rw * 0.40, ey, erx, ery, -0.06, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + rw * 0.40, ey, erx, ery, 0.06, 0, Math.PI * 2); ctx.fill();
      if (!hollow) {
        ctx.fillStyle = 'rgba(236,216,186,0.55)';
        ctx.beginPath(); ctx.arc(cx - rw * 0.44, ey - rh * 0.03, rw * 0.045, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(cx + rw * 0.36, ey - rh * 0.03, rw * 0.045, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(28,19,15,0.55)'; ctx.lineWidth = 0.55; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - rw * 0.66, cy - rh * 0.25); ctx.lineTo(cx - rw * 0.20, cy - rh * 0.29); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + rw * 0.20, cy - rh * 0.29); ctx.lineTo(cx + rw * 0.66, cy - rh * 0.25); ctx.stroke();
      ctx.strokeStyle = 'rgba(86,54,40,0.4)'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(cx - rw * 0.04, cy - rh * 0.02); ctx.lineTo(cx - rw * 0.16, cy + rh * 0.28); ctx.quadraticCurveTo(cx, cy + rh * 0.37, cx + rw * 0.15, cy + rh * 0.28); ctx.stroke();
      if (style === 'open') {
        ctx.fillStyle = 'rgba(12,6,6,0.8)';
        ctx.beginPath(); ctx.ellipse(cx, cy + rh * 0.60, rw * 0.22, rh * 0.15, 0, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(92,48,42,0.66)'; ctx.lineWidth = 0.55;
        ctx.beginPath(); ctx.moveTo(cx - rw * 0.30, cy + rh * 0.60);
        ctx.quadraticCurveTo(cx, cy + rh * (style === 'hollow' ? 0.52 : 0.66), cx + rw * 0.30, cy + rh * 0.60); ctx.stroke();
      }
      if (style === 'old') {
        ctx.strokeStyle = 'rgba(70,44,32,0.45)'; ctx.lineWidth = 0.4;
        ctx.beginPath(); ctx.moveTo(cx - rw * 0.62, cy - rh * 0.40); ctx.lineTo(cx - rw * 0.20, cy - rh * 0.42); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + rw * 0.20, cy - rh * 0.42); ctx.lineTo(cx + rw * 0.62, cy - rh * 0.40); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx - rw * 0.34, cy + rh * 0.42); ctx.lineTo(cx - rw * 0.46, cy + rh * 0.52); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + rw * 0.34, cy + rh * 0.42); ctx.lineTo(cx + rw * 0.46, cy + rh * 0.52); ctx.stroke();
      }
      if (style === 'tired') {
        ctx.strokeStyle = 'rgba(60,40,40,0.45)'; ctx.lineWidth = 0.45;
        ctx.beginPath(); ctx.moveTo(cx - rw * 0.58, cy + rh * 0.10); ctx.quadraticCurveTo(cx - rw * 0.40, cy + rh * 0.16, cx - rw * 0.24, cy + rh * 0.10); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + rw * 0.24, cy + rh * 0.10); ctx.quadraticCurveTo(cx + rw * 0.40, cy + rh * 0.16, cx + rw * 0.58, cy + rh * 0.10); ctx.stroke();
      }
    }
    function fringe(femaleStyle) {
      ctx.fillStyle = hairC; ctx.beginPath();
      ctx.moveTo(-4.9, -94.4); ctx.quadraticCurveTo(-4.2, -98.6, 0, -99.2); ctx.quadraticCurveTo(4.4, -98.6, 4.9, -94.2);
      if (femaleStyle) { ctx.quadraticCurveTo(2.4, -95.8, 0.4, -93.8); ctx.quadraticCurveTo(-1.6, -96.2, -3.6, -94.2); }
      else { ctx.quadraticCurveTo(1.8, -95.8, -0.6, -94.6); ctx.quadraticCurveTo(-2.8, -96.2, -4.9, -94.4); }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,214,160,0.22)'; ctx.lineWidth = 0.55; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-3.6, -96.4); ctx.quadraticCurveTo(-1.4, -98.2, 1.4, -97.8); ctx.stroke();
    }

    /* ---------- 머리 · 목 (v4: 이상현상별 전용 공포 얼굴) ---------- */
    var rimHead = null;
    var tSec = opt.time || 0;
    if (kind === 'longNeck') {
      var neckG = ctx.createLinearGradient(-3, 0, 4.5, 0);
      neckG.addColorStop(0, skin); neckG.addColorStop(0.55, skin); neckG.addColorStop(1, skinSh);
      ctx.fillStyle = neckG;
      ctx.fill(polyPath([[-2.7, -86], [2.7, -86], [3.9, -112], [-1.7, -115]]));
      ctx.strokeStyle = 'rgba(64,52,44,0.55)'; ctx.lineWidth = 0.45;
      ctx.beginPath(); ctx.moveTo(-1.1, -88); ctx.quadraticCurveTo(-0.4, -100, -0.2, -112); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(1.0, -88); ctx.quadraticCurveTo(1.7, -100, 1.9, -111); ctx.stroke();
      /* 목뼈 마디·핏줄 */
      ctx.strokeStyle = 'rgba(26,24,28,0.58)'; ctx.lineWidth = 0.32;
      [-92, -98, -104, -109].forEach(function (vy) { ctx.beginPath(); ctx.moveTo(-2.2, vy); ctx.quadraticCurveTo(0.4, vy - 0.9, 2.9, vy); ctx.stroke(); });
      ctx.strokeStyle = 'rgba(58,72,86,0.55)'; ctx.lineWidth = 0.22;
      ctx.beginPath(); ctx.moveTo(-1.6, -90); ctx.quadraticCurveTo(0.2, -99, -1.0, -108); ctx.stroke();
      ctx.save(); ctx.translate(1.2 + Math.sin(tSec * 2.3) * 0.5, -30); ctx.rotate(0.20 + Math.sin(tSec * 1.9) * 0.06);
      anomalyHead(ctx, 'longNeck', pal, Object.assign({}, opt, { seed: 2 }));
      rimHead = ellPath(0.2, -122, 5.4, 6.8);
      ctx.restore();
    } else if (kind === 'bentNeck') {
      ctx.fillStyle = skinSh;
      ctx.fill(polyPath([[-2.4, -85.4], [2.4, -85.4], [11.4, -80.6], [10.4, -77.6], [0, -81]]));
      /* 꺾여 튀어나온 목뼈 */
      ctx.fillStyle = 'rgba(206,202,188,0.75)';
      [[2.0, -83.6], [4.0, -82.8], [6.0, -82.0], [8.0, -81.2]].forEach(function (v) { ctx.beginPath(); ctx.ellipse(v[0], v[1], 0.75, 0.55, -0.22, 0, Math.PI * 2); ctx.fill(); });
      ctx.save(); ctx.translate(12.6, 12.6); ctx.rotate(1.50);
      anomalyHead(ctx, 'bentNeck', pal, Object.assign({}, opt, { seed: 5 }));
      rimHead = ellPath(0.2, -79.4, 5.5, 6.8);
      ctx.restore();
    } else if (isAnom) {
      /* noFace · longNeck · splitFace · wet · longArms · redEyes · blackChaser · invert — 종류별 전용 얼굴 */
      anomalyHead(ctx, kind, pal, Object.assign({}, opt, { seed: kind.length + 1 }));
      rimHead = ellPath(0, -92.3, 5.4, 6.9);
    } else {
      /* 정상 승객 · 변장 유지 (bk 기준) — 머리카락 → 귀 → 얼굴 → 앞머리 → 모자/후드 */
      if (bk === 'raincoat') {
        ctx.fillStyle = gTop;
        ctx.beginPath(); ctx.ellipse(0, -92.6, 7.8, 9.0, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = pal.topHi; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.ellipse(0, -92.6, 7.5, 8.7, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = hairC;
      ctx.beginPath(); ctx.ellipse(-0.3, -93.6, 5.9, 7.1, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = skinSh;
      ctx.beginPath(); ctx.ellipse(-4.5, -92.0, 0.8, 1.3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(4.5, -92.0, 0.8, 1.3, 0, 0, Math.PI * 2); ctx.fill();
      rimHead = ellPath(-0.3, -93.6, 5.9, 7.1);
      face(0, -91.8, 4.6, 6.0, inverted ? 'hollow' : (bk === 'grandma' ? 'old' : bk === 'office' ? 'tired' : 'normal'));
      if (bk !== 'worker' && bk !== 'rider' && !inverted) fringe(bk === 'student');
      if (bk === 'student') {
        ctx.fillStyle = '#eef1f2';
        ctx.beginPath(); ctx.arc(-4.9, -91.6, 0.78, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(4.9, -91.6, 0.78, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(236,240,242,0.8)'; ctx.lineWidth = 0.5;
        ctx.beginPath(); ctx.moveTo(-4.9, -90.8); ctx.quadraticCurveTo(-5.6, -80, -1.8, -71); ctx.stroke();
      }
      if (bk === 'nurse') {
        ctx.fillStyle = pal.acc;
        ctx.beginPath(); ctx.moveTo(-4.4, -99.2); ctx.lineTo(4.2, -99.2); ctx.lineTo(5.4, -102.6); ctx.lineTo(-3.4, -102.6); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(90,120,110,0.4)'; ctx.lineWidth = 0.4;
        ctx.beginPath(); ctx.moveTo(-4.4, -99.2); ctx.lineTo(4.2, -99.2); ctx.stroke();
      }
      if (bk === 'grandma') {
        var gTw = ctx.createLinearGradient(0, -101, 0, -90);
        gTw.addColorStop(0, '#f0e9d9'); gTw.addColorStop(1, '#b3ab9a');
        ctx.fillStyle = gTw;
        ctx.beginPath(); ctx.ellipse(0, -96.4, 6.9, 5.2, 0, Math.PI, 0); ctx.lineTo(6.9, -93.8);
        ctx.quadraticCurveTo(0, -95.8, -6.9, -93.8); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(120,110,92,0.5)'; ctx.lineWidth = 0.5;
        ctx.beginPath(); ctx.moveTo(-6.6, -94.1); ctx.quadraticCurveTo(0, -96.1, 6.6, -94.1); ctx.stroke();
        ctx.fillStyle = hairC;
        ctx.beginPath(); ctx.ellipse(-4.7, -92.6, 1.5, 3.0, 0.2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(4.7, -92.6, 1.5, 3.0, -0.2, 0, Math.PI * 2); ctx.fill();
      }
      if (bk === 'worker' && !inverted) {
        ctx.fillStyle = pal.helmet;
        ctx.beginPath(); ctx.ellipse(0, -95.8, 6.9, 6.4, 0, Math.PI, 0); ctx.lineTo(6.9, -95.2); ctx.lineTo(-6.9, -95.2); ctx.closePath(); ctx.fill();
        var hg = ctx.createLinearGradient(-6, -102, 4, -95);
        hg.addColorStop(0, pal.helmetHi); hg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = hg; ctx.beginPath(); ctx.ellipse(-2.6, -99.4, 3.4, 2.4, -0.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#8a6a1e'; rr(ctx, -8.6, -96.3, 17.2, 1.9, 0.9); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.moveTo(-6.4, -98.6); ctx.lineTo(6.4, -98.6); ctx.stroke();
        ctx.strokeStyle = 'rgba(90,66,16,0.6)'; ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.moveTo(0, -102.4); ctx.lineTo(0, -96.2); ctx.stroke();
        rimHead = ellPath(0, -95.8, 6.9, 6.6);
      }
      if (bk === 'rider' && !inverted) {
        ctx.fillStyle = pal.helmet;
        ctx.beginPath(); ctx.ellipse(0, -93.8, 6.8, 7.4, 0, 0, Math.PI * 2); ctx.fill();
        var hg2 = ctx.createLinearGradient(-6, -101, 4, -90);
        hg2.addColorStop(0, pal.helmetHi); hg2.addColorStop(0.6, 'rgba(255,255,255,0)');
        ctx.fillStyle = hg2; ctx.beginPath(); ctx.ellipse(-2.4, -97.6, 3.4, 2.6, -0.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(10,14,18,0.92)';
        ctx.beginPath(); ctx.moveTo(-5.6, -94.6); ctx.quadraticCurveTo(0, -97.2, 5.6, -94.6); ctx.quadraticCurveTo(4.8, -91.2, 0, -91.0); ctx.quadraticCurveTo(-4.8, -91.2, -5.6, -94.6); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(190,220,235,0.5)'; ctx.lineWidth = 0.55;
        ctx.beginPath(); ctx.moveTo(-4.6, -94.9); ctx.quadraticCurveTo(-1.6, -96.2, 1.6, -95.9); ctx.stroke();
        ctx.strokeStyle = 'rgba(20,22,26,0.85)'; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(-5.8, -91.8); ctx.quadraticCurveTo(0, -84.8, 5.8, -91.8); ctx.stroke();
        rimHead = ellPath(0, -93.8, 6.8, 7.4);
      }
      if (bk === 'ajumma' && !inverted) {
        ctx.fillStyle = hairHi;
        [[-5.2, -94.4], [5.2, -94.4], [-4.2, -98.4], [4.2, -98.4], [0, -100.2]].forEach(function (pp) { ctx.beginPath(); ctx.arc(pp[0], pp[1], 2.0, 0, Math.PI * 2); ctx.fill(); });
        ctx.fillStyle = hairC;
        [[-5.4, -94.6], [5.4, -94.6], [-4.4, -98.8], [4.4, -98.8], [0, -100.6]].forEach(function (pp) { ctx.beginPath(); ctx.arc(pp[0], pp[1], 1.35, 0, Math.PI * 2); ctx.fill(); });
      }
    }
    /* 목 */
    if (kind !== 'longNeck' && kind !== 'bentNeck' && kind !== 'redEyes' && kind !== 'blackChaser' && !inverted) {
      ctx.fillStyle = skinSh;
      ctx.fill(polyPath([[-2.5, -86.6], [2.5, -86.6], [3.0, -81.6], [-3.0, -81.6]]));
    }

    /* ---------- 다리 · 신발 ---------- */
    function legPath(side, swx, lift) {
      var hxo = 8.9 + pad * 0.3, hxi = 1.1;
      var hx = side * hxo, hi = side * hxi;
      var ko = side * (7.0 + pad * 0.2) + swx * 0.35, ki = side * 2.2 + swx * 0.35;
      var ao = side * 5.6 + swx, ai = side * 2.2 + swx;
      var lf = lift || 0;
      return polyPath([[hx, -48], [hi, -48], [ki, -27], [ai, -3 - lf], [ao, -3 - lf], [ko, -27]]);
    }
    ctx.fillStyle = gBot;
    ctx.fill(legPath(-1, sw1, lift1)); ctx.fill(legPath(1, sw2, lift2));
    ctx.save(); ctx.globalAlpha *= 0.16; ctx.fillStyle = pal.topHi || '#ffffff';
    ctx.fill(polyPath([[-8.8, -46], [-3.6, -46], [-4.6, -28], [-7.8, -28]]));
    ctx.fill(polyPath([[3.6, -46], [8.8, -46], [7.8, -28], [4.6, -28]]));
    ctx.restore();
    ctx.fillStyle = pal.shoe || '#0e0f12';
    ctx.beginPath(); ctx.ellipse(-4.1 + sw1, -1.6 - lift1, 3.7, 1.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(4.1 + sw2, -1.6 - lift2, 3.7, 1.8, 0, 0, Math.PI * 2); ctx.fill();

    /* ---------- 몸통 ---------- */
    if (isAnom && !useBase) {
      sw = Math.min(sw, 12.6); waist = Math.min(waist, 9.2);
    }
    if (kind === 'blackChaser') { sw = 11.6; waist = 7.8; }
    var coatKinds = { raincoat: -27, office: -40, nurse: -38, wet: -40, bentNeck: -38, noFace: -41, redEyes: -36, longNeck: -38, blackChaser: -34, longArms: -36, splitFace: -40, student: -47, grandma: -42, ajumma: -49, worker: -47, rider: -44 };
    var cb = coatKinds[bk];
    if (kind === 'longArms' || kind === 'blackChaser' || kind === 'longNeck' || kind === 'noFace' || kind === 'bentNeck' || kind === 'redEyes' || kind === 'wet') cb = coatKinds[kind] != null ? coatKinds[kind] : cb;
    if (inverted) cb = coatKinds[opt.base || 'office'];
    var torso = new Path2D();
    torso.moveTo(-sw, -82.4);
    torso.bezierCurveTo(-sw - 1.2, -75, -sw + 0.2, -66, -waist, -58);
    if (cb != null) {
      var flare = (bk === 'raincoat' ? 3.2 : 1.8);
      torso.lineTo(-waist - flare + 0.2, cb + 12);
      torso.quadraticCurveTo(-waist - flare, cb + 3, -waist - flare + 0.6, cb);
      torso.quadraticCurveTo(0, cb - 2.4, waist + flare - 0.6, cb);
      torso.quadraticCurveTo(waist + flare, cb + 3, waist + flare - 0.2, cb + 12);
      torso.lineTo(waist, -58);
    } else {
      torso.lineTo(-waist + 0.3, -47);
      torso.lineTo(waist - 0.3, -47);
    }
    torso.bezierCurveTo(sw - 0.2, -66, sw + 1.2, -75, sw, -82.4);
    torso.bezierCurveTo(sw * 0.55, -86.2, 0, -86.4, -sw, -82.4);
    torso.closePath();
    var torsoGrad = gTop;
    if (bk === 'worker') {
      torsoGrad = ctx.createLinearGradient(0, -104, 0, 2);
      torsoGrad.addColorStop(0, pal.vestHi); torsoGrad.addColorStop(0.5, pal.vest); torsoGrad.addColorStop(1, pal.topLo);
    }
    ctx.fillStyle = torsoGrad; ctx.fill(torso);

    /* ---------- 옷 디테일 ---------- */
    if (bk === 'office') {
      ctx.fillStyle = pal.acc2 || '#d6dade';
      ctx.beginPath(); ctx.moveTo(-4.4, -82.6); ctx.lineTo(4.4, -82.6); ctx.lineTo(0.6, -70.8); ctx.lineTo(-0.8, -71.6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = pal.acc || '#8a2f28';
      ctx.beginPath(); ctx.moveTo(-1.1, -82.2); ctx.lineTo(1.4, -82.2); ctx.lineTo(2.2, -67.2); ctx.lineTo(0.2, -63.4); ctx.lineTo(-1.8, -67.8); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(10,14,18,0.5)'; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(-4.8, -82.8); ctx.lineTo(-1.2, -70.4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(4.8, -82.8); ctx.lineTo(1.8, -70.4); ctx.stroke();
    } else if (bk === 'student') {
      ctx.fillStyle = pal.acc || '#dde1e4';
      ctx.beginPath(); ctx.moveTo(-3.8, -82.6); ctx.lineTo(3.8, -82.6); ctx.lineTo(0.2, -75.0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(205,215,225,0.55)'; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(0, -75.0); ctx.lineTo(0.3, -48); ctx.stroke();
      ctx.strokeStyle = pal.bagLo || '#282c33'; ctx.lineWidth = 2.0; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-6.8, -81); ctx.quadraticCurveTo(-8.2, -70, -6.4, -58); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(6.8, -81); ctx.quadraticCurveTo(8.2, -70, 6.4, -58); ctx.stroke();
    } else if (bk === 'nurse') {
      ctx.fillStyle = pal.acc || '#f1f5f1';
      ctx.beginPath(); ctx.moveTo(-3.8, -82.8); ctx.lineTo(3.8, -82.8); ctx.lineTo(0, -74.4); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.42)'; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(-7.6, -63.8); ctx.lineTo(-2.6, -63.8); ctx.lineTo(-2.6, -57.6); ctx.lineTo(-7.6, -57.6); ctx.closePath(); ctx.stroke();
    } else if (bk === 'ajumma') {
      ctx.strokeStyle = 'rgba(0,0,0,0.30)'; ctx.lineWidth = 0.55;
      for (var qy = -78; qy < -52; qy += 5.2) {
        ctx.beginPath(); ctx.moveTo(-sw + 0.8, qy); ctx.quadraticCurveTo(0, qy + 1.6, sw - 0.8, qy); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,220,235,0.16)'; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(-sw + 1.8, -79.4); ctx.quadraticCurveTo(-waist - 0.4, -70, -waist + 0.2, -58); ctx.stroke();
      ctx.strokeStyle = 'rgba(20,14,18,0.55)'; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(0.4, -82.4); ctx.lineTo(0.4, -49); ctx.stroke();
    } else if (bk === 'worker') {
      ctx.fillStyle = 'rgba(28,34,40,0.85)';
      ctx.beginPath(); ctx.moveTo(-1.6, -82.4); ctx.lineTo(1.4, -82.4); ctx.lineTo(1.4, -48); ctx.lineTo(-1.6, -48); ctx.closePath(); ctx.fill();
      ctx.fillStyle = pal.acc || '#eef1f1';
      ctx.fillRect(-waist - 1.2, -70.4, waist * 2 + 2.4, 2.2);
      ctx.fillRect(-waist - 0.8, -60.0, waist * 2 + 1.6, 2.2);
      ctx.fillStyle = 'rgba(225,235,240,0.6)';
      ctx.fillRect(-7.4, -81.4, 2.0, 12.4); ctx.fillRect(5.4, -81.4, 2.0, 12.4);
    } else if (bk === 'raincoat') {
      ctx.strokeStyle = 'rgba(70,54,10,0.55)'; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(0.2, -82); ctx.lineTo(0.2, -27); ctx.stroke();
      ctx.fillStyle = 'rgba(255,244,200,0.30)';
      for (var bz = -76; bz < -36; bz += 7.2) { ctx.beginPath(); ctx.arc(1.9, bz, 0.7, 0, Math.PI * 2); ctx.fill(); }
      ctx.strokeStyle = 'rgba(240,225,170,0.8)'; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(-1.8, -82); ctx.quadraticCurveTo(-2.3, -74, -1.8, -66); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(1.8, -82); ctx.quadraticCurveTo(2.3, -74, 1.8, -66); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,250,220,0.30)'; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(-sw + 1.6, -80); ctx.quadraticCurveTo(-sw + 0.2, -60, -waist - 1.6, -32); ctx.stroke();
    } else if (bk === 'rider') {
      ctx.strokeStyle = 'rgba(10,14,18,0.6)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(0, -82.4); ctx.lineTo(0, -48); ctx.stroke();
      ctx.fillStyle = pal.acc || '#e8eeee';
      ctx.fillRect(-waist - 0.6, -72.4, waist * 2 + 1.2, 1.8);
      ctx.fillRect(-sw + 1.0, -79.4, 3.0, 1.6); ctx.fillRect(sw - 4.0, -79.4, 3.0, 1.6);
    } else if (bk === 'grandma') {
      ctx.fillStyle = 'rgba(214,190,180,0.55)';
      ctx.beginPath(); ctx.moveTo(-3.2, -82.4); ctx.lineTo(3.2, -82.4); ctx.lineTo(0, -70.4); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(40,32,26,0.4)'; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(0, -70.4); ctx.lineTo(0, -42); ctx.stroke();
    } else if (kind === 'splitFace' || kind === 'invert' || kind === 'bentNeck' || kind === 'longNeck' || kind === 'noFace' || kind === 'wet') {
      /* 옷 주름만 어둡게 */
      ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 0.7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-waist * 0.35, -60); ctx.quadraticCurveTo(-waist * 0.45, -50, -waist * 0.3, cb != null ? cb + 4 : -48); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(waist * 0.3, -62); ctx.quadraticCurveTo(waist * 0.42, -52, waist * 0.25, cb != null ? cb + 2 : -48); ctx.stroke();
    }

    /* ---------- 팔 ---------- */
    var armTop = pal.top || '#3a4654';
    var armHi = pal.topHi || armTop;
    var longArms = (kind === 'longArms' || kind === 'blackChaser' || inverted);
    var armList = [];
    function arm(side, pts, w) {
      var p = new Path2D();
      p.moveTo(pts[0][0] * side, pts[0][1]);
      for (var i = 1; i < pts.length; i++) p.lineTo(pts[i][0] * side, pts[i][1]);
      armList.push({ path: p, w: w || 4.4, hand: [pts[pts.length - 1][0] * side, pts[pts.length - 1][1]] });
    }
    if (longArms) {
      if (inverted) {
        /* 거꾸로 — 두 손이 땅(로컬 위쪽)을 짚는다 */
        arm(-1, [[sw - 1.4, -80.5], [sw + 1.8, -90], [sw + 0.6, -98.2]]);
        arm(1, [[sw - 1.4, -80.5], [sw + 1.6, -90], [sw + 0.2, -97.8]]);
      } else {
        var reach = kind === 'blackChaser' ? -14 : -18;
        arm(-1, [[sw - 1.2, -80], [sw + 2.0, -58], [sw + 1.6, -38], [sw + 0.8, reach]]);
        arm(1, [[sw - 1.2, -80], [sw + 1.8, -58], [sw + 1.4, -37], [sw + 0.4, reach + 1]]);
      }
    } else if (isAnom && !useBase && !inverted) {
      /* v4: 비정상적 관절 비율 — 팔이 무릎까지 늘어지고 팔꿈치가 뒤로 꺾인다 */
      var aw3 = Math.sin(walk) * 1.6;
      arm(-1, [[sw - 0.9, -80.5], [sw + 2.4 + aw3 * 0.4, -64], [sw + 0.9 + aw3, -44.5]]);
      arm(1, [[sw - 0.9, -80.5], [sw + 2.2 - aw3 * 0.4, -64], [sw + 0.7 - aw3, -44.3]]);
    } else {
      var aw = Math.sin(walk) * 1.3;
      arm(-1, [[sw - 0.9, -80.5], [sw + 1.5 + aw * 0.4, -67], [sw + 0.5 + aw, -51.5]]);
      arm(1, [[sw - 0.9, -80.5], [sw + 1.3 - aw * 0.4, -67], [sw + 0.3 - aw, -51.5]]);
    }
    armList.forEach(function (L) {
      ctx.strokeStyle = armTop;
      ctx.lineWidth = L.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.stroke(L.path);
      ctx.save();
      ctx.globalAlpha *= 0.5;
      ctx.strokeStyle = armHi;
      ctx.lineWidth = Math.max(1.0, L.w * 0.34);
      ctx.stroke(L.path);
      ctx.restore();
      if (L.hand && !longArms) {
        ctx.fillStyle = skin;
        ctx.beginPath(); ctx.ellipse(L.hand[0], L.hand[1], 1.9, 2.5, 0, 0, Math.PI * 2); ctx.fill();
      }
      if (L.hand && inverted) {
        ctx.fillStyle = skin;
        ctx.beginPath(); ctx.ellipse(L.hand[0], L.hand[1], 2.5, 1.9, 0, 0, Math.PI * 2); ctx.fill();
      }
    });
    if (kind === 'longArms' || kind === 'blackChaser') {
      var reach2 = kind === 'blackChaser' ? -14 : -18;
      ctx.strokeStyle = dark ? '#04060a' : skinSh; ctx.lineWidth = 1.0; ctx.lineCap = 'round';
      ctx.stroke(new Path2D('M ' + (-(sw + 0.8)) + ',' + reach2 + ' l -0.6,-6 M ' + (-(sw + 0.8)) + ',' + reach2 + ' l 0.8,-6.5 M ' + (-(sw + 1.4)) + ',' + reach2 + ' l -1.8,-5.4 M ' + (-(sw + 0.8)) + ',' + reach2 + ' l 2.0,-5.6'));
      ctx.stroke(new Path2D('M ' + (sw + 0.4) + ',' + (reach2 + 1) + ' l 0.6,-6 M ' + (sw + 0.4) + ',' + (reach2 + 1) + ' l -0.8,-6.4 M ' + (sw + 1.2) + ',' + (reach2 + 1) + ' l 1.8,-5.2 M ' + (sw + 0.4) + ',' + (reach2 + 1) + ' l 2.2,-5.0'));
    }

    /* ---------- 손 소품 · 가방 ---------- */
    if (bk === 'office') {
      var gBc = ctx.createLinearGradient(8, -46, 20, -32);
      gBc.addColorStop(0, pal.bagHi || pal.bag || '#6e4f35'); gBc.addColorStop(1, pal.bagLo || '#3d2b1d');
      var bc = new Path2D(); rrTo(bc, 8.2, -46, 11.4, 14.2, 1.8);
      ctx.fillStyle = gBc; ctx.fill(bc);
      ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 0.7; ctx.stroke(bc);
      ctx.fillStyle = 'rgba(255,224,176,0.20)'; ctx.fillRect(9.0, -45.2, 2.0, 12.6);
      ctx.strokeStyle = pal.bagLo || '#2c1f14'; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(11.2, -46); ctx.quadraticCurveTo(13.9, -50.6, 16.6, -46); ctx.stroke();
      ctx.fillStyle = 'rgba(226,206,156,0.75)'; ctx.fillRect(13.0, -39.8, 1.8, 1.2);
    } else if (bk === 'ajumma') {
      var gB1 = ctx.createLinearGradient(0, -44, 0, -26);
      gB1.addColorStop(0, '#ddd5bd'); gB1.addColorStop(1, '#8a8169');
      ctx.fillStyle = gB1; ctx.fill(polyPath([[-18.6, -44], [-9.6, -44], [-7.6, -26.5], [-19.8, -26.5]]));
      ctx.strokeStyle = '#5f8a4a'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-14.6, -44); ctx.quadraticCurveTo(-15.6, -49, -14.4, -52); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-13.2, -44); ctx.quadraticCurveTo(-12.4, -49, -12.8, -51); ctx.stroke();
      ctx.strokeStyle = 'rgba(40,36,30,0.6)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(-15.6, -44); ctx.quadraticCurveTo(-14.0, -49, -12.2, -44); ctx.stroke();
      var gB2 = ctx.createLinearGradient(0, -44, 0, -27);
      gB2.addColorStop(0, '#c4675a'); gB2.addColorStop(1, '#7f3328');
      ctx.fillStyle = gB2; ctx.fill(polyPath([[9.2, -44], [18.4, -44], [20.0, -27.5], [7.8, -27.5]]));
      ctx.fillStyle = 'rgba(236,156,72,0.9)'; ctx.beginPath(); ctx.arc(13.6, -40.4, 2.0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(110,160,90,0.9)'; ctx.beginPath(); ctx.ellipse(16.0, -41.6, 1.6, 1.1, -0.4, 0, Math.PI * 2); ctx.fill();
    } else if (bk === 'grandma') {
      var gPl = ctx.createLinearGradient(0, -44, 0, -24);
      gPl.addColorStop(0, 'rgba(226,222,212,0.92)'); gPl.addColorStop(1, 'rgba(150,146,138,0.92)');
      ctx.fillStyle = gPl; ctx.fill(polyPath([[-16.8, -43], [-8.8, -43], [-7.6, -29], [-18.2, -29]]));
      ctx.fillStyle = 'rgba(160,60,50,0.8)'; ctx.beginPath(); ctx.ellipse(-12.6, -38, 1.8, 2.4, 0.2, 0, Math.PI * 2); ctx.fill();
    } else if (bk === 'worker') {
      var gTb = ctx.createLinearGradient(0, -44, 0, -33);
      gTb.addColorStop(0, '#9a5a26'); gTb.addColorStop(1, '#5e3614');
      var tb2 = new Path2D(); rrTo(tb2, 9.6, -44, 10.0, 10.4, 1.4);
      ctx.fillStyle = gTb; ctx.fill(tb2);
      ctx.strokeStyle = 'rgba(30,18,8,0.6)'; ctx.lineWidth = 0.8; ctx.stroke(tb2);
      ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(11.4, -44); ctx.quadraticCurveTo(14.6, -48.4, 17.8, -44); ctx.stroke();
      ctx.fillStyle = 'rgba(255,230,190,0.28)'; ctx.fillRect(10.4, -43.2, 1.6, 8.8);
    } else if (bk === 'raincoat') {
      /* 접은 우산 — 오른손에 대각선으로 */
      ctx.strokeStyle = '#2a2d33'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sw + 0.2, -50); ctx.lineTo(sw + 3.6, -17); ctx.stroke();
      ctx.strokeStyle = 'rgba(230,236,240,0.55)'; ctx.lineWidth = 0.55;
      ctx.beginPath(); ctx.moveTo(sw + 0.5, -48); ctx.lineTo(sw + 3.4, -19); ctx.stroke();
      ctx.strokeStyle = '#1a1c20'; ctx.lineWidth = 1.7;
      ctx.beginPath(); ctx.arc(sw + 0.2, -52.6, 1.9, 0.2, Math.PI - 0.2); ctx.stroke();
    } else if (bk === 'nurse') {
      ctx.strokeStyle = 'rgba(190,170,130,0.7)'; ctx.lineWidth = 1.0;
      ctx.beginPath(); ctx.moveTo(-11.8, -49); ctx.quadraticCurveTo(-12, -45, -14.4, -46); ctx.stroke();
    }

    /* ---------- v4: 이상현상 인체 디테일 — 마른 갈비뼈·젖은 옷자국·관절 돌출·긴 손가락 ---------- */
    if (isAnom) {
      ctx.save();
      ctx.strokeStyle = 'rgba(0,0,0,0.30)'; ctx.lineWidth = 0.55; ctx.lineCap = 'round';
      for (var rb2 = 0; rb2 < 3; rb2++) {
        var ry2 = -74 + rb2 * 4.4;
        ctx.beginPath(); ctx.moveTo(-waist * 0.72, ry2); ctx.quadraticCurveTo(-waist * 0.2, ry2 + 1.5, waist * 0.16, ry2 + 0.4); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(150,180,190,0.14)'; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(-sw * 0.5, -80); ctx.quadraticCurveTo(-sw * 0.62, -66, -waist * 0.72, -52); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sw * 0.34, -78); ctx.quadraticCurveTo(sw * 0.42, -64, waist * 0.6, -50); ctx.stroke();
      ctx.restore();
      if (!inverted) {
        ctx.fillStyle = 'rgba(8,9,11,0.42)';
        [[-6.4 + Math.sin(walk) * 0.9, -27.5], [6.4 + Math.sin(walk + Math.PI) * 0.9, -27.5]].forEach(function (k) { ctx.beginPath(); ctx.ellipse(k[0], k[1], 1.7, 1.25, 0, 0, Math.PI * 2); ctx.fill(); });
      }
      if (!longArms && !inverted) {
        /* 갈라진 긴 손가락 */
        ctx.strokeStyle = dark ? '#04060a' : skinSh; ctx.lineWidth = 0.62; ctx.lineCap = 'round';
        [-1, 1].forEach(function (s) {
          var hy = -44.5;
          ctx.beginPath();
          ctx.moveTo(s * (sw + 0.7), hy); ctx.lineTo(s * (sw + 0.4), hy + 3.4);
          ctx.moveTo(s * (sw + 1.05), hy); ctx.lineTo(s * (sw + 1.3), hy + 3.0);
          ctx.moveTo(s * (sw + 0.35), hy); ctx.lineTo(s * (sw - 0.05), hy + 3.2);
          ctx.stroke();
        });
      }
      if (inverted) {
        /* 거꾸로 — 땅을 찍은 두 손의 길고 창백한 손가락 */
        ctx.strokeStyle = skinSh; ctx.lineWidth = 0.66; ctx.lineCap = 'round';
        [-1, 1].forEach(function (s) {
          var hx2 = s * (sw + (s < 0 ? 0.6 : 0.2)), hy2 = -97.8;
          ctx.beginPath();
          ctx.moveTo(hx2, hy2); ctx.lineTo(hx2 + s * 0.5, hy2 - 3.8);
          ctx.moveTo(hx2 + s * 0.7, hy2); ctx.lineTo(hx2 + s * 1.5, hy2 - 3.4);
          ctx.moveTo(hx2 - s * 0.4, hy2); ctx.lineTo(hx2 - s * 0.9, hy2 - 3.5);
          ctx.stroke();
        });
      }
    }

    /* ---------- 림 라이트 — 왼쪽 가장자리 가는 빛 ---------- */
    ctx.save();
    ctx.strokeStyle = rimGrad; ctx.lineWidth = 0.55; ctx.lineJoin = 'round';
    ctx.stroke(torso);
    if (rimHead) ctx.stroke(rimHead);
    ctx.restore();
    /* 어깨 위쪽 빛 */
    ctx.save();
    ctx.strokeStyle = 'rgba(' + rimRGB + ',' + (0.30 * rimA).toFixed(3) + ')'; ctx.lineWidth = 0.7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-sw + 1.2, -83.2); ctx.quadraticCurveTo(0, -86.6, sw - 1.6, -82.8); ctx.stroke();
    ctx.restore();

    /* 붉은 시선 (redEyes / blackChaser) */
    if (kind === 'redEyes' || kind === 'blackChaser') {
      var ex1 = -1.85, ey1 = -92.9, ex2 = 1.7, ey2 = -92.4;
      ctx.save();
      ctx.shadowColor = 'rgba(255,58,42,0.95)'; ctx.shadowBlur = 3.6;
      ctx.fillStyle = 'rgba(255,74,54,0.92)';
      ctx.beginPath(); ctx.arc(ex1, ey1, 0.78, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,74,54,0.62)';
      ctx.beginPath(); ctx.arc(ex2, ey2, 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (kind === 'wet') {
      ctx.fillStyle = 'rgba(190,220,225,0.40)';
      [[-4, -60], [1, -56], [5, -58], [-2, -40], [3.4, -34]].forEach(function (d) { ctx.beginPath(); ctx.ellipse(d[0], d[1], 0.55, 1.6, 0, 0, Math.PI * 2); ctx.fill(); });
    }
    if (inverted) ctx.restore();
  }

  function drawFigure(ctx, kind, x, baseY, height, opt) {
    opt = opt || {};
    var alpha = opt.alpha == null ? 1 : opt.alpha;
    if (!kind || alpha <= 0.01) return;
    /* PNG 교체 슬롯 (있으면 PNG 우선) */
    var im = imgs[kind];
    if (im && im.ok && im.naturalWidth) {
      ctx.save();
      ctx.globalAlpha *= alpha;
      var w = height * (im.naturalWidth / im.naturalHeight);
      ctx.drawImage(im, x - w / 2, baseY - height, w, height);
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x, baseY);
    var s = height / 100;
    ctx.scale(s, s);
    if (opt.flip) ctx.scale(-1, 1);
    ctx.translate(0, -(opt.bob || 0));
    var scl = 1;
    if (kind === 'blackChaser') scl = 1.13;
    if (kind === 'grandma') scl = 0.87;
    if (kind === 'splitFace') scl = 0.99;
    ctx.scale(scl, scl);
    if (opt.lean) ctx.rotate(opt.lean);
    else if (kind === 'bentNeck' || kind === 'longArms' || kind === 'blackChaser' || kind === 'invert' || kind === 'splitFace' || kind === 'wet' || kind === 'noFace') {
      /* 뒤틀린 보행 — 좌우로 기우뚱 */
      var swk = (kind === 'invert' ? 0.075 : kind === 'splitFace' || kind === 'wet' || kind === 'noFace' ? 0.038 : 0.055);
      ctx.rotate(Math.sin(opt.walk || 0) * swk);
    }
    /* v4: 미세한 틱(떨림) — 괴물은 프레임마다 아주 작게 떨린다 */
    if (opt.monster) {
      var tt = opt.time || 0;
      ctx.translate(Math.sin(tt * 57 + (x || 0) * 0.13) * 0.46 + Math.sin(tt * 113) * 0.2, Math.cos(tt * 49) * 0.14);
    }
    var ECHO_KINDS = { redEyes: 1, blackChaser: 1, noFace: 1, bentNeck: 1, longNeck: 1, wet: 1, longArms: 1, splitFace: 1, invert: 1 };
    if (opt.monster && ECHO_KINDS[kind] && height > 40) {
      /* v4: 어둠이 뭉개지는 잔상(고스트 에코) — 반투명 겹침, 괴물류 전체로 확장 */
      var sway = Math.sin((opt.time || 0) * 1.7) * 2.2;
      for (var sm = 2; sm >= 1; sm--) {
        ctx.save();
        ctx.globalAlpha *= (sm === 2 ? 0.11 : 0.21);
        ctx.translate(-sm * 2.6 + sway * 0.4, -sm * 0.4);
        paintFigure(ctx, kind, Object.assign({}, opt, { ghost: true }));
        ctx.restore();
      }
    }
    paintFigure(ctx, kind, Object.assign({}, opt, { ghost: false }));
    ctx.restore();
  }

  /* v4: 후보(승객/괴물) 그리기 — midwalk 변이 중(morph 0→1)에는 위장 모습과 괴물이 겹쳐 떨린다 */
  function drawCandFigure(ctx, c, x, baseY, hgt, opt) {
    opt = opt || {};
    var morph = (c.morph == null) ? 1 : c.morph;
    var art = opt.art || c.frontArt;
    if (c.kind === 'midwalk' && c.transformed && morph < 0.999) {
      var tm = opt.time || 0;
      var dis = opt.disguiseArt || c.disguiseArt || c.base || 'student';
      var mon = c.monsterArt || art;
      var a0 = opt.alpha == null ? 1 : opt.alpha;
      var jit = Math.sin(tm * 61) * (1.7 + 2.6 * morph);
      drawFigure(ctx, dis, x + jit, baseY, hgt, Object.assign({}, opt, { alpha: a0 * (1 - morph * 0.82), monster: false, rim: opt.rimWarm || 'warm', rimAlpha: opt.rimAlpha }));
      drawFigure(ctx, mon, x - jit, baseY, hgt * (1 + 0.06 * Math.sin(morph * Math.PI)), Object.assign({}, opt, { alpha: a0 * Math.min(1, 0.32 + morph), monster: true, rim: opt.rim || 'headlight' }));
    } else {
      drawFigure(ctx, art, x, baseY, hgt, Object.assign({}, opt, { monster: !!c.isMonster }));
    }
  }

  /* =====================================================================
     창문에 붙은 얼굴 (windowFace) — 유리 뒤로 눌린 흐릿한 창백한 면
     ===================================================================== */
  function drawWindowFace(ctx, cx, cy, w, h, alpha, t) {
    if (alpha <= 0.01) return;
    var wim = imgs['windowFace'];
    if (wim && wim.ok && wim.naturalWidth) {
      ctx.save(); ctx.globalAlpha *= alpha * 0.95;
      ctx.drawImage(wim, cx - w / 2, cy - h / 2, w, h); ctx.restore(); return;
    }
    ctx.save();
    ctx.globalAlpha *= alpha;
    /* 김 서린 입김 자국 */
    var fog = ctx.createRadialGradient(cx, cy, w * 0.08, cx, cy, w * 0.62);
    fog.addColorStop(0, 'rgba(180,196,200,0.20)');
    fog.addColorStop(0.7, 'rgba(150,170,178,0.10)');
    fog.addColorStop(1, 'rgba(150,170,178,0)');
    ctx.fillStyle = fog;
    ctx.beginPath(); ctx.ellipse(cx, cy + h * 0.05, w * 0.62, h * 0.62, 0, 0, Math.PI * 2); ctx.fill();
    /* 눌린 얼굴 윤곽 */
    ctx.filter = 'blur(' + Math.max(1.2, w * 0.035) + 'px)';
    var fg = ctx.createRadialGradient(cx - w * 0.06, cy - h * 0.05, w * 0.02, cx, cy, w * 0.42);
    fg.addColorStop(0, 'rgba(196,204,198,0.60)');
    fg.addColorStop(0.55, 'rgba(150,164,162,0.42)');
    fg.addColorStop(1, 'rgba(120,134,136,0)');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.34, h * 0.42, 0.04, 0, Math.PI * 2); ctx.fill();
    /* 이목구비: 깊은 눈 구멍 두 개 + 흐릿한 입 자국 (이빨/웃음 없음) */
    ctx.fillStyle = 'rgba(6,9,12,0.82)';
    ctx.beginPath(); ctx.ellipse(cx - w * 0.13, cy - h * 0.08, w * 0.075, h * 0.055, -0.12, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + w * 0.13, cy - h * 0.075, w * 0.075, h * 0.058, 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(8,10,12,0.55)';
    ctx.beginPath(); ctx.ellipse(cx + w * 0.01, cy + h * 0.16, w * 0.055, h * 0.028, 0.05, 0, Math.PI * 2); ctx.fill();
    /* 비에 젖은 머리카락 몇 가닥 */
    ctx.strokeStyle = 'rgba(5,8,10,0.72)'; ctx.lineWidth = Math.max(0.8, w * 0.018); ctx.lineCap = 'round';
    for (var i = 0; i < 5; i++) {
      var hx = cx - w * 0.22 + i * w * 0.11;
      ctx.beginPath(); ctx.moveTo(hx, cy - h * 0.34);
      ctx.quadraticCurveTo(hx + (i % 2 ? 2 : -2), cy - h * 0.08, hx + (i % 2 ? -1.5 : 1.5), cy + h * 0.2);
      ctx.stroke();
    }
    ctx.filter = 'none';
    ctx.restore();
  }

  /* =====================================================================
     야간 국도 배경 (앞유리 너머)
     ===================================================================== */
  function drawEnvironment(ctx, Wd, Hd, v, t) {
    var Lenv0 = layout(Wd, Hd);
    /* v5: 짧은 화면(브라우저 높이 ≈640~740)에서는 지평선을 조금 올려 대시보드 위 노면을 넓힌다 (844는 그대로 352) */
    var horizon = v.driving ? 352 : Math.min(352, Lenv0.dashTop - 112);
    var hShift = horizon - 352;
    /* PNG 배경 교체 슬롯 */
    if (bgImg && bgImg.ok && bgImg.naturalWidth) {
      var r = Math.max(Wd / bgImg.naturalWidth, Hd / bgImg.naturalHeight);
      var iw = bgImg.naturalWidth * r, ih = bgImg.naturalHeight * r;
      ctx.drawImage(bgImg, (Wd - iw) / 2, (Hd - ih) / 2, iw, ih);
      return;
    }
    /* 하늘 */
    var sky = ctx.createLinearGradient(0, 0, 0, horizon + 40);
    sky.addColorStop(0, '#05090e'); sky.addColorStop(0.55, '#0c161d'); sky.addColorStop(1, '#1d2f36');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, Wd, horizon + 50);
    /* 옅은 달무리 */
    var moon = ctx.createRadialGradient(64, 212, 4, 64, 212, 120);
    moon.addColorStop(0, 'rgba(150,180,190,0.17)'); moon.addColorStop(1, 'rgba(150,180,190,0)');
    ctx.fillStyle = moon; ctx.fillRect(0, 80, 240, 280);

    /* 먼 산·나무 능선 */
    ctx.fillStyle = '#081015';
    ctx.beginPath(); ctx.moveTo(0, horizon + 14);
    for (var x = 0; x <= Wd; x += 18) {
      var n = Math.sin(x * 0.045 + 1.3) * 10 + Math.sin(x * 0.11) * 6 + hash(x) * 5;
      ctx.lineTo(x, horizon - 14 - n);
    }
    ctx.lineTo(Wd, horizon + 40); ctx.lineTo(0, horizon + 40); ctx.closePath(); ctx.fill();
    /* 전선주·나무 실루엣 */
    ctx.fillStyle = '#050a0d';
    [[28, 300 + hShift * 0.85], [332, 318 + hShift * 0.85], [300, 330 + hShift * 0.85]].forEach(function (tr, i) {
      ctx.beginPath(); ctx.ellipse(tr[0], tr[1], 16 + i * 3, 34 + i * 4, 0, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillRect(212, 236 + hShift * 0.85, 2.4, 120);
    ctx.fillRect(200, 246 + hShift * 0.85, 26, 2);

    /* 도로 (소실점 204, 352) — v5: 정차 중에는 도로 오른쪽 경계가 버스 탑승문 발판 쪽으로 이어진다 */
    var Lenv = layout(Wd, Hd);
    var envDash = Lenv.dashTop;
    var stopDoorY = envDash + 34;
    var stopRightX = Lenv.door.x + Lenv.door.w * 0.62;
    function roadRightAt(y) {
      if (v.driving) return 214 + (y - horizon) * (470 - 214) / (Hd - horizon);
      return 214 + (y - horizon) * (stopRightX - 214) / Math.max(1, stopDoorY - horizon);
    }
    function roadLeftAt(y) {
      if (v.driving) return 196 + (y - horizon) * (-90 - 196) / (Hd - horizon);
      return 196 + (y - horizon) * (-90 - 196) / (Hd - horizon);
    }
    /* 왼쪽 정류장 인도(보도) — 보도블록 + 연석 */
    if (!v.driving) {
      var swgL = ctx.createLinearGradient(0, horizon, 0, Hd);
      swgL.addColorStop(0, '#1c2b33'); swgL.addColorStop(0.55, '#16242c'); swgL.addColorStop(1, '#0d161c');
      ctx.fillStyle = swgL;
      ctx.beginPath(); ctx.moveTo(148, horizon); ctx.lineTo(196, horizon); ctx.lineTo(-90, Hd); ctx.lineTo(-90, horizon); ctx.closePath(); ctx.fill();
      /* 보도블록 줄눈 */
      ctx.save();
      ctx.beginPath(); ctx.moveTo(148, horizon); ctx.lineTo(196, horizon); ctx.lineTo(-90, Hd); ctx.lineTo(-90, horizon); ctx.closePath(); ctx.clip();
      ctx.strokeStyle = 'rgba(150,178,190,0.12)'; ctx.lineWidth = 1;
      for (var pr = 0.16; pr < 1.02; pr += 0.115) {
        var py2 = horizon + (Hd - horizon) * Math.pow(pr, 1.35);
        ctx.beginPath(); ctx.moveTo(-90, py2); ctx.lineTo(roadLeftAt(py2) + 30, py2); ctx.stroke();
      }
      for (var pc = 1; pc <= 5; pc++) {
        var f2 = pc / 6;
        var bxx = -90 + (roadLeftAt(Hd) + 90) * f2;
        ctx.beginPath(); ctx.moveTo(196 - (196 - (150 - 90 * f2)) * 0.04, horizon); ctx.lineTo(bxx, Hd); ctx.stroke();
      }
      ctx.restore();
      /* 연석 띠 */
      ctx.strokeStyle = 'rgba(150,172,182,0.40)'; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(196, horizon); ctx.lineTo(-90, Hd); ctx.stroke();
      ctx.strokeStyle = 'rgba(8,14,18,0.55)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(197, horizon); ctx.lineTo(-88, Hd); ctx.stroke();
    } else {
      ctx.fillStyle = '#0b1216';
      ctx.beginPath(); ctx.moveTo(196, horizon); ctx.lineTo(150, horizon); ctx.lineTo(-90, Hd); ctx.lineTo(-90, Hd - 120); ctx.closePath(); ctx.fill();
    }
    /* 아스팔트 차도 */
    var road = ctx.createLinearGradient(0, horizon, 0, Hd);
    road.addColorStop(0, '#16242b'); road.addColorStop(0.35, '#0e161c'); road.addColorStop(1, '#090d11');
    ctx.fillStyle = road;
    ctx.beginPath();
    ctx.moveTo(196, horizon); ctx.lineTo(214, horizon);
    ctx.lineTo(roadRightAt(Hd), Hd); ctx.lineTo(-90, Hd); ctx.closePath(); ctx.fill();
    /* 오른쪽 보도(정차 중) — 연석↔보도블록, 버스 문 앞 발판으로 이어짐 */
    if (!v.driving) {
      var swgR = ctx.createLinearGradient(0, horizon, 0, Hd);
      swgR.addColorStop(0, '#24343c'); swgR.addColorStop(0.6, '#1b2a32'); swgR.addColorStop(1, '#111c22');
      ctx.fillStyle = swgR;
      ctx.beginPath(); ctx.moveTo(214, horizon); ctx.lineTo(220, horizon);
      ctx.lineTo(Wd + 140, Hd); ctx.lineTo(roadRightAt(Hd), Hd); ctx.closePath(); ctx.fill();
      ctx.save();
      ctx.beginPath(); ctx.moveTo(214, horizon); ctx.lineTo(220, horizon);
      ctx.lineTo(Wd + 140, Hd); ctx.lineTo(roadRightAt(Hd), Hd); ctx.closePath(); ctx.clip();
      ctx.strokeStyle = 'rgba(170,196,206,0.14)'; ctx.lineWidth = 1;
      for (var pr2 = 0.14; pr2 < 1.02; pr2 += 0.10) {
        var py3 = horizon + (Hd - horizon) * Math.pow(pr2, 1.42);
        ctx.beginPath(); ctx.moveTo(roadRightAt(py3) - 4, py3); ctx.lineTo(Wd + 140, py3); ctx.stroke();
      }
      ctx.restore();
      /* 오른쪽 연석 띠 */
      ctx.strokeStyle = 'rgba(160,182,192,0.44)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(214, horizon); ctx.lineTo(roadRightAt(Hd), Hd); ctx.stroke();
      ctx.strokeStyle = 'rgba(8,14,18,0.55)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(212.5, horizon); ctx.lineTo(roadRightAt(Hd) - 1.5, Hd); ctx.stroke();
    }
    /* 노란 중앙선 (젖은 아스팔트 반사) */
    ctx.save();
    ctx.strokeStyle = 'rgba(206,158,58,0.30)'; ctx.lineWidth = 2.2; ctx.setLineDash([14, 20]);
    ctx.lineDashOffset = -(v.driving ? v.roadScroll * 240 : 0);
    ctx.beginPath(); ctx.moveTo(201, horizon + 16); ctx.lineTo(150, Hd); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(170,190,196,0.12)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(213, horizon + 10); ctx.lineTo(roadRightAt(Hd) - 6, Hd); ctx.stroke();

    if (!v.driving) {
      /* ---------- 버스 헤드라이트 빛줄기 — 정차 중 앞 도로와 정류장을 밝힌다 ---------- */
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      var beamY = envDash + 4;
      var hlG = ctx.createLinearGradient(0, horizon, 0, beamY);
      hlG.addColorStop(0, 'rgba(255,240,208,0)');
      hlG.addColorStop(0.42, 'rgba(255,240,208,0.10)');
      hlG.addColorStop(0.78, 'rgba(255,242,214,0.22)');
      hlG.addColorStop(1, 'rgba(255,244,220,0.36)');
      ctx.fillStyle = hlG;
      ctx.beginPath(); ctx.moveTo(196, horizon + 2); ctx.lineTo(214, horizon + 2); ctx.lineTo(452, beamY); ctx.lineTo(-52, beamY); ctx.closePath(); ctx.fill();
      var beamC = ctx.createRadialGradient(128, beamY, 6, 128, beamY, 300);
      beamC.addColorStop(0, 'rgba(255,244,214,0.32)'); beamC.addColorStop(0.5, 'rgba(255,240,205,0.11)'); beamC.addColorStop(1, 'rgba(255,240,205,0)');
      ctx.fillStyle = beamC; ctx.beginPath(); ctx.ellipse(128, beamY - 52, 150, 200, 0.42, 0, Math.PI * 2); ctx.fill();
      var beamR = ctx.createRadialGradient(252, beamY - 2, 6, 252, beamY - 2, 300);
      beamR.addColorStop(0, 'rgba(255,244,214,0.28)'); beamR.addColorStop(0.5, 'rgba(255,240,205,0.10)'); beamR.addColorStop(1, 'rgba(255,240,205,0)');
      ctx.fillStyle = beamR; ctx.beginPath(); ctx.ellipse(258, beamY - 54, 140, 200, -0.42, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      /* 가로등 (정류장) — 주황 나트륨, 승객을 비추는 메인 조명 */
      var lamp = v.lamp == null ? 1 : v.lamp;
      var lx = 150, ly = 158;
      var halo = ctx.createRadialGradient(lx, ly + 8, 2, lx, ly + 8, 172);
      halo.addColorStop(0, 'rgba(255,190,100,' + (0.64 * lamp).toFixed(3) + ')');
      halo.addColorStop(0.3, 'rgba(255,162,70,' + (0.25 * lamp).toFixed(3) + ')');
      halo.addColorStop(1, 'rgba(255,140,50,0)');
      ctx.fillStyle = halo; ctx.fillRect(0, 10, 344, 384);
      /* 콘 빛줄기 */
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      var coneY = Math.min(598, envDash + 2);
      var cone = ctx.createLinearGradient(lx, ly, lx + 40, coneY - 6);
      cone.addColorStop(0, 'rgba(255,190,100,' + (0.46 * lamp).toFixed(3) + ')');
      cone.addColorStop(0.5, 'rgba(255,174,84,' + (0.21 * lamp).toFixed(3) + ')');
      cone.addColorStop(1, 'rgba(255,168,76,0)');
      ctx.fillStyle = cone;
      ctx.beginPath(); ctx.moveTo(lx - 4, ly); ctx.lineTo(lx + 8, ly); ctx.lineTo(lx + 140, coneY); ctx.lineTo(lx - 124, coneY); ctx.closePath(); ctx.fill();
      ctx.restore();
      /* 기둥 */
      ctx.fillStyle = '#0d1114';
      ctx.fillRect(168, ly + 6, 4.4, 352);
      ctx.beginPath(); ctx.moveTo(168, ly + 10); ctx.quadraticCurveTo(166, ly - 2, lx + 2, ly); ctx.lineTo(lx + 2, ly + 5); ctx.quadraticCurveTo(166, ly + 4, 172, ly + 14); ctx.closePath(); ctx.fill();
      /* 갓 */
      ctx.fillStyle = '#1b1a14';
      ctx.beginPath(); ctx.ellipse(lx, ly + 3, 10, 3.4, -0.08, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,226,164,' + (0.98 * lamp).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(lx, ly + 4.4, 6.6, 2.2, -0.08, 0, Math.PI * 2); ctx.fill();
      /* 젖은 노면 반사 (가로등) */
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      var ry0 = Math.max(horizon + 44, envDash - 188), ry1 = envDash + 4;
      var refl = ctx.createLinearGradient(0, ry0, 0, ry1);
      refl.addColorStop(0, 'rgba(255,172,82,' + (0.32 * lamp).toFixed(3) + ')');
      refl.addColorStop(1, 'rgba(255,160,70,0)');
      ctx.fillStyle = refl; ctx.beginPath(); ctx.moveTo(158, ry0 + 10); ctx.lineTo(216, ry0 + 10); ctx.lineTo(256, ry1); ctx.lineTo(108, ry1); ctx.closePath(); ctx.fill();
      ctx.restore();

      /* 정류소 표지판 — 지평선·대시보드 높이에 맞춰 위로 (짧은 화면에서도 보이게) */
      var sx = 108, sy = Math.max(horizon + 26, Math.min(398, envDash - 50));
      ctx.fillStyle = '#0c1114'; ctx.fillRect(sx + 15, sy + 6, 3.2, 108);
      ctx.fillStyle = '#162630'; rr(ctx, sx, sy, 44, 30, 3); ctx.fill();
      ctx.strokeStyle = 'rgba(140,176,190,0.5)'; ctx.lineWidth = 1.2; rr(ctx, sx, sy, 44, 30, 3); ctx.stroke();
      ctx.fillStyle = 'rgba(255,206,120,0.85)'; ctx.font = 'bold 9px "Malgun Gothic","Noto Sans KR",sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('버스', sx + 22, sy + 12);
      ctx.fillStyle = 'rgba(214,228,232,0.9)'; ctx.font = 'bold 10px "Malgun Gothic","Noto Sans KR",sans-serif';
      var sn = (v.stopName || '').slice(0, 5);
      ctx.fillText(sn, sx + 22, sy + 24);
      /* 작은 쉼터 */
      var shy0 = sy + 22;
      ctx.fillStyle = 'rgba(8,12,15,0.92)'; ctx.fillRect(4, shy0, 62, 5); ctx.fillRect(8, shy0 + 5, 3, 86); ctx.fillRect(58, shy0 + 5, 3, 86);
      ctx.fillStyle = 'rgba(22,30,34,0.9)'; ctx.fillRect(14, shy0 + 8, 42, 3);
    } else {
      /* 달리는 중: 지나가는 가로등 빛줄기 */
      var pass = (v.roadScroll * 1.6) % 1;
      for (var k = 0; k < 2; k++) {
        var ph = (pass + k * 0.5) % 1;
        var gx = -60 + ph * 520;
        var gl = ctx.createLinearGradient(gx, 0, gx + 140, 0);
        gl.addColorStop(0, 'rgba(255,160,70,0)'); gl.addColorStop(0.5, 'rgba(255,160,70,0.13)'); gl.addColorStop(1, 'rgba(255,160,70,0)');
        ctx.fillStyle = gl; ctx.fillRect(gx - 10, 150, 160, 420);
      }
    }

    /* 안개 레이어 (천천히 흐르는 반투명 띠) */
    for (var f = 0; f < 5; f++) {
      var fy = 300 + f * 54;
      var fx = ((t * (8 + f * 3) + f * 120) % 620) - 140;
      var fg = ctx.createRadialGradient(fx, fy, 10, fx, fy, 200);
      fg.addColorStop(0, 'rgba(150,180,190,' + (0.10 - f * 0.012).toFixed(3) + ')');
      fg.addColorStop(1, 'rgba(150,180,190,0)');
      ctx.fillStyle = fg; ctx.fillRect(fx - 210, fy - 70, 420, 140);
    }
    var lowfog = ctx.createLinearGradient(0, horizon - 22, 0, horizon + 208);
    lowfog.addColorStop(0, 'rgba(120,150,160,0)'); lowfog.addColorStop(0.5, 'rgba(120,150,160,0.12)'); lowfog.addColorStop(1, 'rgba(120,150,160,0.02)');
    ctx.fillStyle = lowfog; ctx.fillRect(0, horizon - 22, Wd, 240);
  }
  /* 앞유리 비 · 물방울 */
  function drawRain(ctx, Wd, Hd, t, intensity) {
    var n = Math.floor(52 * intensity);
    ctx.save();
    ctx.strokeStyle = 'rgba(178,202,210,0.16)'; ctx.lineWidth = 1;
    for (var i = 0; i < n; i++) {
      var rx = (hash(i * 2.7) * (Wd + 60)) - 30 + t * 26 * (0.5 + hash(i));
      rx = ((rx % (Wd + 60)) + (Wd + 60)) % (Wd + 60) - 30;
      var ry = (hash(i * 5.1) * 700 + t * (420 + hash(i * 3.3) * 320)) % 660;
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 2.4, ry + 14 + hash(i) * 8); ctx.stroke();
    }
    /* 유리에 맺힌 물방울 (천천히 흘러내림) */
    for (var d = 0; d < DROPS.length; d++) {
      var dr = DROPS[d];
      var dy = ((dr.y + t * dr.sp * 5) % 560) + 50;
      var dg = ctx.createRadialGradient(dr.x - dr.r * 0.3, dy - dr.r * 0.3, 0.2, dr.x, dy, dr.r);
      dg.addColorStop(0, 'rgba(190,214,220,0.30)'); dg.addColorStop(0.6, 'rgba(120,150,160,0.10)'); dg.addColorStop(1, 'rgba(80,110,120,0)');
      ctx.fillStyle = dg; ctx.beginPath(); ctx.ellipse(dr.x, dy, dr.r, dr.r * 1.7, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  /* v5: 사이드미러 유리 안의 밤 도로·보도 투시 — 지평선 소실점에서 미러 하단(버스 옆면)으로
     또렷하게 넓어지는 아스팔트 + 노란 점선 + 보도블록/연석 + 가로등 기둥과 바닥 그림자.
     반환값의 tY(p)·walkX(p)·kerbX(p)·edgeX(p) 로 승객의 발바닥 좌표를 지면 위에 정확히 고정한다. */
  function drawMirrorGround(ctx, ix, iy, iw, ih, t, lampK) {
    var hz = iy + ih * 0.44;                 /* 지평선 */
    var vpx = ix + iw * 0.44;                /* 소실점 x */
    var gb = iy + ih;                        /* 유리 하단 */
    var kerbBottom = ix + iw * 0.58;         /* 차도↔보도 연석 (하단) */
    var walkBottom = ix + iw * 0.66;         /* 걷는 동선 중심 (하단, 버스 문 쪽) */
    function tY(p) { return hz + (gb - 6 - hz) * Math.pow(p, 1.12); }
    function kerbX(p) { return vpx + (kerbBottom - vpx) * p; }
    function edgeX(p) { return vpx + (ix + iw - vpx) * p; }
    function walkX(p) { return vpx + (walkBottom - vpx) * Math.pow(p, 0.92); }

    /* 하늘 · 안개 */
    var sky = ctx.createLinearGradient(0, iy, 0, hz);
    sky.addColorStop(0, '#35505f'); sky.addColorStop(0.62, '#28414e'); sky.addColorStop(1, '#3a5662');
    ctx.fillStyle = sky; ctx.fillRect(ix, iy, iw, hz - iy + 1);
    /* 먼 능선 */
    ctx.fillStyle = 'rgba(12,22,29,0.72)';
    ctx.beginPath(); ctx.moveTo(ix, hz + 1);
    for (var mx = 0; mx <= iw; mx += 12) ctx.lineTo(ix + mx, hz - 7 - Math.sin(mx * 0.12 + 1.4) * 4.5 - hash(mx) * 4);
    ctx.lineTo(ix + iw, hz + 1); ctx.closePath(); ctx.fill();

    /* 지면 전체 (갓길/풀 어두운 바탕) */
    var gr = ctx.createLinearGradient(0, hz, 0, gb);
    gr.addColorStop(0, '#1b303b'); gr.addColorStop(0.5, '#13232b'); gr.addColorStop(1, '#0b151b');
    ctx.fillStyle = gr; ctx.fillRect(ix, hz, iw, gb - hz);

    /* 아스팔트 차도 — 소실점에서 하단으로 확실히 넓어진다 */
    var rg = ctx.createLinearGradient(0, hz, 0, gb);
    rg.addColorStop(0, '#39596a'); rg.addColorStop(0.42, '#243e4b'); rg.addColorStop(1, '#101f27');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.moveTo(vpx - 3, hz); ctx.lineTo(vpx + 2, hz);
    ctx.lineTo(kerbBottom, gb); ctx.lineTo(ix - 4, gb); ctx.closePath(); ctx.fill();
    /* 젖은 아스팔트 결 */
    ctx.save();
    ctx.beginPath(); ctx.moveTo(vpx - 3, hz); ctx.lineTo(vpx + 2, hz);
    ctx.lineTo(kerbBottom, gb); ctx.lineTo(ix - 4, gb); ctx.closePath(); ctx.clip();
    ctx.strokeStyle = 'rgba(190,220,232,0.05)'; ctx.lineWidth = 1;
    for (var wsr = 0; wsr < 6; wsr++) {
      var wy = hz + (gb - hz) * (0.20 + wsr * 0.15);
      ctx.beginPath(); ctx.moveTo(ix, wy); ctx.lineTo(ix + iw, wy + 2); ctx.stroke();
    }
    ctx.restore();

    /* 보도(인도) — 연석 오른쪽 */
    var swg = ctx.createLinearGradient(0, hz, 0, gb);
    swg.addColorStop(0, '#4d646d'); swg.addColorStop(0.5, '#33474f'); swg.addColorStop(1, '#1e3037');
    ctx.fillStyle = swg;
    ctx.beginPath(); ctx.moveTo(vpx + 2, hz); ctx.lineTo(vpx + 4, hz);
    ctx.lineTo(ix + iw + 2, gb); ctx.lineTo(kerbBottom, gb); ctx.closePath(); ctx.fill();
    /* 보도블록 줄눈 (원근 격자) */
    ctx.save();
    ctx.beginPath(); ctx.moveTo(vpx + 2, hz); ctx.lineTo(vpx + 4, hz);
    ctx.lineTo(ix + iw + 2, gb); ctx.lineTo(kerbBottom, gb); ctx.closePath(); ctx.clip();
    ctx.strokeStyle = 'rgba(9,19,25,0.46)'; ctx.lineWidth = 0.8;
    for (var rp = 0.09; rp < 1.03; rp += 0.082) {
      var ry = tY(rp), rx0 = kerbX(rp), rx1 = edgeX(rp);
      ctx.beginPath(); ctx.moveTo(rx0, ry); ctx.lineTo(rx1, ry); ctx.stroke();
    }
    for (var cj = 1; cj <= 3; cj++) {
      var fj = cj / 4;
      var bx = kerbBottom + (ix + iw + 2 - kerbBottom) * fj;
      ctx.beginPath(); ctx.moveTo(vpx + 3 + (bx - vpx - 3) * 0.03, hz); ctx.lineTo(bx, gb); ctx.stroke();
    }
    ctx.restore();
    /* 연석(kerb) — 밝은 띠 + 어두운 경계 */
    ctx.fillStyle = 'rgba(156,176,184,0.66)';
    ctx.beginPath(); ctx.moveTo(vpx + 1.4, hz); ctx.lineTo(vpx + 3.4, hz);
    ctx.lineTo(kerbBottom + 3.4, gb); ctx.lineTo(kerbBottom - 1.0, gb); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(14,26,32,0.62)'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(kerbBottom - 1.0, gb); ctx.lineTo(vpx + 1.4, hz); ctx.stroke();

    /* 노란 점선 중앙선 — 소실점에서 하단 왼쪽으로 뚜렷하게 */
    ctx.save();
    ctx.strokeStyle = 'rgba(236,186,76,0.78)'; ctx.lineWidth = 1.7; ctx.setLineDash([5, 7]);
    ctx.beginPath(); ctx.moveTo(vpx - 1, hz + 2); ctx.lineTo(ix + iw * 0.20, gb); ctx.stroke();
    ctx.restore();
    /* 흰 가장자리선 */
    ctx.strokeStyle = 'rgba(210,226,232,0.30)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(vpx + 0.4, hz + 2); ctx.lineTo(ix + iw * 0.50, gb); ctx.stroke();

    /* 가로등 기둥 + 바닥 그림자 (연석 위 p≈0.56) */
    var pp = 0.56, py = tY(pp), px = kerbX(pp) + 0.4;
    /* 기둥 그림자 — 발치에서 앞쪽(하단 왼쪽)으로 길게 */
    var shg = ctx.createLinearGradient(px, py, px - iw * 0.22, gb);
    shg.addColorStop(0, 'rgba(2,6,9,0.68)'); shg.addColorStop(0.7, 'rgba(2,6,9,0.34)'); shg.addColorStop(1, 'rgba(2,6,9,0.04)');
    ctx.fillStyle = shg;
    ctx.beginPath(); ctx.moveTo(px - 1.1, py); ctx.lineTo(px + 1.1, py);
    ctx.lineTo(px - iw * 0.15, gb); ctx.lineTo(px - iw * 0.23, gb); ctx.closePath(); ctx.fill();
    var poleTopY = hz - (gb - hz) * 0.70;
    ctx.fillStyle = 'rgba(7,12,16,0.94)';
    ctx.beginPath(); ctx.moveTo(px - 1.1, py); ctx.lineTo(px + 1.1, py); ctx.lineTo(px + 0.5, poleTopY); ctx.lineTo(px - 0.5, poleTopY); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(7,12,16,0.94)'; ctx.lineWidth = 1.7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px, poleTopY + 2); ctx.quadraticCurveTo(px - 1, poleTopY - 4, px - iw * 0.09, poleTopY - 2); ctx.stroke();
    var lampX = px - iw * 0.09, lampY = poleTopY - 1;
    var lgl = ctx.createRadialGradient(lampX, lampY, 1, lampX, lampY, ih * 0.36);
    lgl.addColorStop(0, 'rgba(255,234,184,' + (0.95 * lampK).toFixed(3) + ')');
    lgl.addColorStop(0.16, 'rgba(255,198,110,' + (0.58 * lampK).toFixed(3) + ')');
    lgl.addColorStop(0.52, 'rgba(255,174,86,' + (0.20 * lampK).toFixed(3) + ')');
    lgl.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = lgl; ctx.beginPath(); ctx.arc(lampX, lampY, ih * 0.36, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,242,208,' + (0.96 * lampK).toFixed(3) + ')';
    ctx.beginPath(); ctx.ellipse(lampX, lampY + 1.2, 3.4, 1.4, 0, 0, Math.PI * 2); ctx.fill();

    /* 젖은 노면 반사광 (가로등 따뜻한 풀) */
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    var pool = ctx.createRadialGradient(ix + iw * 0.54, hz + (gb - hz) * 0.74, 3, ix + iw * 0.54, hz + (gb - hz) * 0.74, iw * 0.56);
    pool.addColorStop(0, 'rgba(255,198,122,' + (0.30 * lampK).toFixed(3) + ')');
    pool.addColorStop(0.55, 'rgba(255,178,98,' + (0.11 * lampK).toFixed(3) + ')');
    pool.addColorStop(1, 'rgba(255,176,96,0)');
    ctx.fillStyle = pool; ctx.fillRect(ix, hz, iw, gb - hz);
    ctx.restore();

    /* 지평선 안개 띠 + 가까운 저안개 */
    var mfog = ctx.createLinearGradient(0, hz - ih * 0.16, 0, hz + ih * 0.22);
    mfog.addColorStop(0, 'rgba(190,218,228,0)'); mfog.addColorStop(0.5, 'rgba(190,218,228,0.26)'); mfog.addColorStop(1, 'rgba(190,218,228,0)');
    ctx.fillStyle = mfog; ctx.fillRect(ix, hz - ih * 0.16, iw, ih * 0.38);

    return { hz: hz, gb: gb, vpx: vpx, tY: tY, kerbX: kerbX, edgeX: edgeX, walkX: walkX };
  }

  function drawSideMirror(ctx, Wd, Hd, L, v, t) {
    var m = L.side;
    var threat = !!(v.threat && v.threat.active);
    var jx = threat ? Math.sin(t * 55) * 0.9 : Math.sin(t * 1.7) * 0.25;
    var jy = threat ? Math.cos(t * 47) * 0.7 : 0;

    /* 거치대 (차체와 연결) */
    ctx.save();
    ctx.strokeStyle = '#0a0d10'; ctx.lineWidth = 8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(m.x + m.w - 10, m.y + m.h * 0.42); ctx.lineTo(L.door.x + L.door.w - 2, m.y + m.h * 0.34); ctx.stroke();
    ctx.strokeStyle = 'rgba(120,140,150,0.16)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(m.x + m.w - 10, m.y + m.h * 0.42 - 2); ctx.lineTo(L.door.x + L.door.w - 2, m.y + m.h * 0.34 - 2); ctx.stroke();

    ctx.translate(m.x + m.w / 2 + jx, m.y + m.h / 2 + jy);
    ctx.rotate(-0.03);
    /* 검은 플라스틱 하우징 */
    var bg = ctx.createLinearGradient(0, -m.h / 2, 0, m.h / 2);
    bg.addColorStop(0, '#1d242b'); bg.addColorStop(0.5, '#0b0e12'); bg.addColorStop(1, '#161c22');
    ctx.fillStyle = bg; rr(ctx, -m.w / 2, -m.h / 2, m.w, m.h, 13); ctx.fill();
    ctx.strokeStyle = 'rgba(176,196,206,0.24)'; ctx.lineWidth = 1.4; rr(ctx, -m.w / 2, -m.h / 2, m.w, m.h, 13); ctx.stroke();

    /* 유리 안쪽 반사 장면 */
    var ix = -m.w / 2 + 5, iy = -m.h / 2 + 5, iw = m.w - 10, ih = m.h - 10;
    ctx.save();
    rr(ctx, ix, iy, iw, ih, 10); ctx.clip();

    var lampK = 0.80 + 0.20 * Math.sin(t * 9.1) * (hash(Math.floor(t * 7)) > 0.86 ? 0.2 : 1);
    var M = drawMirrorGround(ctx, ix, iy, iw, ih, t, lampK);

    /* --- 다가오는 승객들 (안개 원경 → 근경) — 모두 보도 위를 실제로 걸어온다 --- */
    var list = (v.candidates || []).filter(function (c) {
      return c.state === 'approach' || c.state === 'atdoor' || c.state === 'waiting' || c.state === 'boarding' || c.state === 'blocked' || c.state === 'threat';
    }).filter(function (c) { return Math.max(0, Math.min(1, c.p)) >= 0.015; });
    list.sort(function (a, b) { return b.p - a.p; });
    var n = list.length;
    var slots = n >= 4 ? [0.82, -0.78, 0.36, -0.36] : n === 3 ? [0.80, -0.74, 0.04] : n === 2 ? [0.72, -0.72] : [0];
    var shrink = n >= 3 ? 0.92 : 1;
    list.forEach(function (c, idx) {
      var p = Math.max(0, Math.min(1, c.p));
      var slot = slots[Math.min(idx, slots.length - 1)];
      var gy = M.tY(p);                                   /* 발바닥 = 보도 지면 좌표 */
      var hgt = ih * (0.14 + 0.66 * Math.pow(p, 1.15)) * shrink;
      var cx = M.walkX(p) + slot * iw * (0.06 + 0.05 * p);
      /* 유리·도로·보도 경계 안으로 클램핑 — 밖으로 날아가지 않는다 */
      var halfW = hgt * 0.13;
      cx = Math.max(ix + 4 + halfW, Math.min(ix + iw - 4 - halfW, cx));
      var a = (c.alpha == null ? 1 : c.alpha);
      var mirrorKind = c.mirrorArt;
      if (mirrorKind === null) {
        /* 거울에 비치지 않는 승객 — 사람은 옅고 일그러진 그림자만 남는다 */
        ctx.save();
        ctx.globalAlpha = 0.72 * a;
        var dg = ctx.createRadialGradient(cx, gy - hgt * 0.5, 2, cx, gy - hgt * 0.5, hgt * 0.46);
        dg.addColorStop(0, 'rgba(5,9,13,0.62)'); dg.addColorStop(0.6, 'rgba(7,13,17,0.30)'); dg.addColorStop(1, 'rgba(7,13,17,0)');
        ctx.fillStyle = dg; ctx.beginPath(); ctx.ellipse(cx, gy - hgt * 0.5, hgt * 0.22, hgt * 0.47, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(194,224,234,0.24)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(cx - hgt * 0.10, gy - hgt * 0.86); ctx.quadraticCurveTo(cx + hgt * 0.12, gy - hgt * 0.5, cx - hgt * 0.06, gy - hgt * 0.08); ctx.stroke();
        /* 바닥 접지 그림자 */
        ctx.globalAlpha = 0.6 * a; ctx.fillStyle = 'rgba(1,4,6,0.7)';
        ctx.beginPath(); ctx.ellipse(cx, gy, hgt * 0.20, Math.max(2, hgt * 0.055), 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        return;
      }
      var isMonster = c.isMonster;
      var mAlpha = a * (c.state === 'blocked' ? (1 - (c.fade || 0)) : 1);
      if (isMonster && mAlpha > 0.05) {
        /* 괴물 반사 뒤의 붉은 역광 번짐 */
        var mg2 = ctx.createRadialGradient(cx, gy - hgt * 0.52, 2, cx, gy - hgt * 0.52, hgt * 0.64);
        mg2.addColorStop(0, 'rgba(255,90,64,' + (0.25 * mAlpha).toFixed(3) + ')');
        mg2.addColorStop(0.5, 'rgba(170,60,50,' + (0.12 * mAlpha).toFixed(3) + ')');
        mg2.addColorStop(1, 'rgba(170,60,50,0)');
        ctx.fillStyle = mg2; ctx.beginPath(); ctx.ellipse(cx, gy - hgt * 0.52, hgt * 0.5, hgt * 0.64, 0, 0, Math.PI * 2); ctx.fill();
      }
      /* v5: 발밑 접지 그림자 — 부드러운 타원 그림자 + 짙은 접지점 (공중 부양감 0%) */
      ctx.save();
      ctx.globalAlpha = Math.min(1, mAlpha * 0.96);
      var sr = hgt * (isMonster ? 0.33 : 0.27) + 3;
      var shy = Math.max(1.6, hgt * (isMonster ? 0.085 : 0.060));
      var sh = ctx.createRadialGradient(cx, gy, 0.5, cx, gy, sr);
      sh.addColorStop(0, 'rgba(1,4,6,0.84)'); sh.addColorStop(0.52, 'rgba(2,6,9,0.46)'); sh.addColorStop(1, 'rgba(2,6,9,0)');
      ctx.fillStyle = sh; ctx.beginPath(); ctx.ellipse(cx, gy + 0.5, sr, shy, 0, 0, Math.PI * 2); ctx.fill();
      if (isMonster) {
        ctx.fillStyle = 'rgba(1,3,5,0.72)';
        ctx.beginPath(); ctx.ellipse(cx - hgt * 0.18, gy + 1, hgt * 0.28, shy * 0.85, -0.05, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(1,3,5,0.74)';
      ctx.beginPath(); ctx.ellipse(cx, gy + 0.6, Math.max(2.2, hgt * 0.105), Math.max(1.1, hgt * 0.026), 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      drawCandFigure(ctx, c, cx, gy, hgt, {
        art: mirrorKind, rim: isMonster ? 'headlight' : 'cold', rimWarm: 'cold', alpha: mAlpha,
        walk: c.walk || 0, time: t, rimAlpha: isMonster ? 1.45 : 1.0, base: c.base || null, lean: c.lean || 0,
        bob: c.walk ? Math.abs(Math.sin(c.walk)) * 1.5 : 0
      });
      /* 먼 안개 가림 — 원경(p<0.32)은 지평선 안개 속에서 걸어 나오는 것처럼 */
      if (p < 0.32) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.85, (0.32 - p) * 2.3) * mAlpha;
        var fgm = ctx.createRadialGradient(cx, gy - hgt * 0.45, 2, cx, gy - hgt * 0.45, hgt * 0.85);
        fgm.addColorStop(0, 'rgba(164,196,208,0.60)'); fgm.addColorStop(1, 'rgba(164,196,208,0)');
        ctx.fillStyle = fgm; ctx.beginPath(); ctx.ellipse(cx, gy - hgt * 0.45, hgt * 0.85, hgt * 0.9, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    });

    /* 반사광 유리 질감 */
    var glass = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
    glass.addColorStop(0, 'rgba(150,200,220,0.08)'); glass.addColorStop(0.35, 'rgba(120,170,190,0.02)');
    glass.addColorStop(0.55, 'rgba(200,230,240,0.06)'); glass.addColorStop(1, 'rgba(10,20,26,0.16)');
    ctx.fillStyle = glass; ctx.fillRect(ix, iy, iw, ih);
    /* 유리 위 빗방울 자국 */
    ctx.strokeStyle = 'rgba(200,225,232,0.14)'; ctx.lineWidth = 0.9;
    for (var d = 0; d < 7; d++) {
      var ddx = ix + hash(d * 4.3) * iw, ddy = iy + hash(d * 8.9) * ih;
      ctx.beginPath(); ctx.moveTo(ddx, ddy); ctx.lineTo(ddx - 0.8, ddy + 9 + hash(d) * 10); ctx.stroke();
    }
    if (threat) {
      ctx.fillStyle = 'rgba(180,30,22,0.18)'; ctx.fillRect(ix, iy, iw, ih);
      ctx.fillStyle = 'rgba(255,70,50,' + (0.09 + 0.07 * Math.sin(t * 30)).toFixed(3) + ')'; ctx.fillRect(ix, iy, iw, ih);
    }
    /* 스캔라인 (심야 CCTV/블랙박스 질감) */
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (var sl = 0; sl < ih; sl += 4) ctx.fillRect(ix, iy + sl, iw, 1);
    ctx.restore();

    /* 유리 테두리 */
    ctx.strokeStyle = 'rgba(190,215,225,0.28)'; ctx.lineWidth = 1.2; rr(ctx, ix, iy, iw, ih, 10); ctx.stroke();
    /* 미러 히터선 */
    ctx.strokeStyle = 'rgba(160,190,200,0.06)'; ctx.lineWidth = 1;
    for (var hl = 1; hl < 5; hl++) { ctx.beginPath(); ctx.moveTo(ix + 4, iy + ih * hl / 5); ctx.lineTo(ix + iw - 4, iy + ih * hl / 5); ctx.stroke(); }

    /* v5: 라벨은 룸미러와 겹치지 않게 사이드미러 유리 안쪽 상단에 깔끔히 */
    ctx.save();
    ctx.fillStyle = 'rgba(5,10,14,0.58)'; rr(ctx, ix + 5, iy + 5, 70, 13, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(176,204,214,0.20)'; ctx.lineWidth = 0.8; rr(ctx, ix + 5, iy + 5, 70, 13, 5); ctx.stroke();
    ctx.fillStyle = 'rgba(196,222,232,0.86)'; ctx.font = 'bold 7.5px ui-monospace,monospace'; ctx.textAlign = 'left';
    ctx.fillText('SIDE MIRROR', ix + 9, iy + 14.4);
    ctx.restore();

    ctx.restore();
  }
  function drawRoomMirror(ctx, Wd, Hd, L, v, t) {
    var r = L.room;
    var cab = v.cabin || {};
    var active = !!cab.active;
    var jx = active ? Math.sin(t * 61) * 1.1 : Math.sin(t * 1.3) * 0.2;

    /* 천장 지지대 */
    ctx.fillStyle = '#070a0d';
    ctx.beginPath(); ctx.moveTo(r.x + r.w * 0.22, r.y); ctx.lineTo(r.x + r.w * 0.78, r.y); ctx.lineTo(r.x + r.w * 0.70, r.y - 6); ctx.lineTo(r.x + r.w * 0.30, r.y - 6); ctx.closePath(); ctx.fill();
    ctx.save();
    ctx.translate(jx, 0);
    /* 프레임 */
    var fr = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    fr.addColorStop(0, '#252d34'); fr.addColorStop(1, '#0c1013');
    ctx.fillStyle = fr; rr(ctx, r.x, r.y, r.w, r.h, 11); ctx.fill();
    ctx.strokeStyle = active ? 'rgba(255,110,90,0.8)' : 'rgba(180,200,210,0.30)'; ctx.lineWidth = 1.5; rr(ctx, r.x, r.y, r.w, r.h, 11); ctx.stroke();

    var ix = r.x + 5, iy = r.y + 5, iw = r.w - 10, ih = r.h - 10;
    ctx.save();
    rr(ctx, ix, iy, iw, ih, 7); ctx.clip();

    /* 밝아진 차내 — 천장등이 켜져 있어 승객의 얼굴·옷 색이 또렷하다 */
    var cg = ctx.createLinearGradient(0, iy, 0, iy + ih);
    if (active) { cg.addColorStop(0, '#4c2c24'); cg.addColorStop(0.45, '#2c1d19'); cg.addColorStop(1, '#150f0e'); }
    else { cg.addColorStop(0, '#3c4d5a'); cg.addColorStop(0.42, '#2b3b47'); cg.addColorStop(1, '#19242d'); }
    ctx.fillStyle = cg; ctx.fillRect(ix, iy, iw, ih);
    /* 차내 창문 띠 (밤 안개 — 승객 뒤 배경) */
    var winG = ctx.createLinearGradient(0, iy + ih * 0.20, 0, iy + ih * 0.62);
    if (active) { winG.addColorStop(0, 'rgba(130,76,64,0.38)'); winG.addColorStop(1, 'rgba(64,32,28,0.10)'); }
    else { winG.addColorStop(0, 'rgba(134,176,194,0.36)'); winG.addColorStop(1, 'rgba(72,104,120,0.10)'); }
    ctx.fillStyle = winG; ctx.fillRect(ix + iw * 0.04, iy + ih * 0.20, iw * 0.92, ih * 0.42);
    ctx.fillStyle = 'rgba(14,20,26,0.85)';
    [0.30, 0.55, 0.80].forEach(function (fx) { ctx.fillRect(ix + iw * fx, iy + ih * 0.20, 2.2, ih * 0.42); });

    /* 천장 실내등 — 환하게 */
    var flick = active ? (0.55 + 0.45 * (hash(Math.floor(t * 22)) > 0.45 ? 1 : 0.2)) : (0.92 + 0.08 * Math.sin(t * 2.2));
    var lampGl = ctx.createLinearGradient(0, iy, 0, iy + ih * 0.8);
    if (active) {
      lampGl.addColorStop(0, 'rgba(255,120,96,' + (0.42 * flick).toFixed(3) + ')');
      lampGl.addColorStop(0.45, 'rgba(255,150,120,' + (0.16 * flick).toFixed(3) + ')');
    } else {
      lampGl.addColorStop(0, 'rgba(255,240,206,' + (0.48 * flick).toFixed(3) + ')');
      lampGl.addColorStop(0.45, 'rgba(255,232,190,' + (0.18 * flick).toFixed(3) + ')');
    }
    lampGl.addColorStop(1, 'rgba(255,226,180,0)');
    ctx.fillStyle = lampGl; ctx.fillRect(ix, iy, iw, ih * 0.8);
    ctx.fillStyle = active ? 'rgba(255,176,146,' + (0.9 * flick).toFixed(3) + ')' : 'rgba(255,250,228,' + (0.92 * flick).toFixed(3) + ')';
    rr(ctx, ix + iw * 0.14, iy + 4, iw * 0.72, 3.0, 1.5); ctx.fill();
    /* 좌석 등받이 실루엣 */
    ctx.fillStyle = active ? 'rgba(34,20,18,0.95)' : 'rgba(18,28,36,0.95)';
    [0.04, 0.28, 0.52, 0.76].forEach(function (px) {
      rr(ctx, ix + iw * px, iy + ih * 0.52, iw * 0.20, ih * 0.52, 5); ctx.fill();
    });
    ctx.fillStyle = 'rgba(255,240,210,0.10)';
    [0.04, 0.28, 0.52, 0.76].forEach(function (px) { ctx.fillRect(ix + iw * px + 2, iy + ih * 0.52, iw * 0.20 - 4, 1.6); });
    /* 창문 밖 지나가는 빛 (달리는 중) */
    if (v.driving) {
      var pass = (v.roadScroll * 1.4) % 1;
      var wb = ctx.createLinearGradient(ix + iw * (pass * 1.2 - 0.2), 0, ix + iw * (pass * 1.2 + 0.08), 0);
      wb.addColorStop(0, 'rgba(255,180,90,0)'); wb.addColorStop(0.5, 'rgba(255,180,90,0.20)'); wb.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = wb; ctx.fillRect(ix, iy + ih * 0.22, iw, ih * 0.4);
    }

    /* 이미 탄 승객들 (최대 4명) — 상반신이 거울을 채우도록 크게 */
    var boarded = (v.boarded || []).slice(-4);
    var seatsX = [0.14, 0.38, 0.62, 0.86, 0.5];
    boarded.forEach(function (b, i) {
      var sxF = seatsX[i % seatsX.length];
      var isTarget = active && cab.targetId === b.id;
      var bx = ix + iw * sxF;
      var kindToDraw = (b.trans && isTarget) ? b.trans : b.art;
      var hgt = ih * (isTarget ? 2.05 : 1.9);
      var topY = iy + ih * (isTarget ? 0.06 : 0.14);
      ctx.save();
      ctx.beginPath(); ctx.rect(ix, iy, iw, ih * 0.95); ctx.clip();
      if (isTarget && active) {
        /* 변장한 승객 뒤 붉은 역광 + 글리치 스캔 */
        var rg = ctx.createRadialGradient(bx, topY + hgt * 0.30, 2, bx, topY + hgt * 0.30, ih * 0.7);
        rg.addColorStop(0, 'rgba(255,84,58,' + (0.42 + 0.16 * Math.sin(t * 24)).toFixed(3) + ')');
        rg.addColorStop(0.55, 'rgba(170,40,30,0.20)'); rg.addColorStop(1, 'rgba(170,40,30,0)');
        ctx.fillStyle = rg; ctx.fillRect(ix, iy, iw, ih);
      }
      drawFigure(ctx, kindToDraw, bx, topY + hgt, hgt, {
        rim: (b.trans && isTarget) ? 'red' : 'cabin',
        alpha: 1, time: t, rimAlpha: isTarget ? 1.6 : 1.05, walk: 0, monster: !!(b.trans && isTarget)
      });
      if (isTarget && active) {
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        var sy2 = iy + ((Math.sin(t * 33) * 0.5 + 0.5) * ih * 0.7);
        ctx.fillRect(bx - iw * 0.12, sy2, iw * 0.24, 1.6);
        ctx.fillStyle = 'rgba(255,80,60,0.34)'; ctx.fillRect(bx - iw * 0.12, sy2 + 3, iw * 0.24, 1);
      }
      ctx.restore();
      /* 좌석 등받이 앞면 */
      ctx.fillStyle = active ? 'rgba(26,16,14,0.95)' : 'rgba(14,22,28,0.95)';
      rr(ctx, bx - iw * 0.095, iy + ih * 0.88, iw * 0.19, ih * 0.14, 4); ctx.fill();
    });
    if (!boarded.length) {
      ctx.fillStyle = 'rgba(190,210,220,0.6)'; ctx.font = 'bold 8px "Malgun Gothic",sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('탑승객 없음', ix + iw / 2, iy + ih * 0.42);
    }

    /* 반사 유리 광택 */
    var gl = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
    gl.addColorStop(0, 'rgba(190,215,225,0.07)'); gl.addColorStop(0.5, 'rgba(190,215,225,0)'); gl.addColorStop(1, 'rgba(190,215,225,0.05)');
    ctx.fillStyle = gl; ctx.fillRect(ix, iy, iw, ih);
    /* 스캔라인 */
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (var sl = 0; sl < ih; sl += 4) ctx.fillRect(ix, iy + sl, iw, 1);
    if (active) {
      /* 붉은 경고등 점멸 + 경고 스트립 + 남은 시간 바 */
      var strobe = 0.5 + 0.5 * Math.sin(t * 18);
      ctx.fillStyle = 'rgba(255,60,44,' + (0.16 + 0.10 * strobe).toFixed(3) + ')'; ctx.fillRect(ix, iy, iw, ih);
      var bg3 = ctx.createLinearGradient(0, iy, 0, iy + ih * 0.42);
      bg3.addColorStop(0, 'rgba(255,70,50,' + (0.42 + 0.26 * strobe).toFixed(3) + ')'); bg3.addColorStop(1, 'rgba(255,70,50,0)');
      ctx.fillStyle = bg3; ctx.fillRect(ix, iy, iw, ih * 0.42);
      ctx.fillStyle = 'rgba(255,92,70,' + (0.70 + 0.30 * strobe).toFixed(3) + ')';
      rr(ctx, ix + iw * 0.30, iy + 2, iw * 0.40, 3.2, 1.6); ctx.fill();
      var ck = Math.max(0, Math.min(1, (cab.remain || 0) / (cab.max || 4)));
      ctx.fillStyle = 'rgba(10,4,4,0.8)'; rr(ctx, ix + 10, iy + ih - 9, iw - 20, 4.4, 2.2); ctx.fill();
      ctx.fillStyle = ck > 0.4 ? 'rgba(255,186,90,0.96)' : 'rgba(255,70,50,0.98)';
      rr(ctx, ix + 10, iy + ih - 9, (iw - 20) * ck, 4.4, 2.2); ctx.fill();
      ctx.fillStyle = 'rgba(255,214,204,' + (0.65 + 0.35 * strobe).toFixed(3) + ')';
      ctx.font = 'bold 8.5px ui-monospace,"Malgun Gothic",monospace'; ctx.textAlign = 'right';
      ctx.fillText('⚠ 하차벨!', ix + iw - 8, iy + 14);
    }
    ctx.restore();
    ctx.restore();

    /* 라벨 */
    ctx.save();
    ctx.fillStyle = active ? 'rgba(255,110,90,0.92)' : 'rgba(176,204,214,0.66)';
    ctx.font = 'bold 7.5px ui-monospace,monospace'; ctx.textAlign = 'left';
    ctx.fillText('ROOM MIRROR · 실내', r.x + 4, r.y + r.h + 10);
    ctx.restore();
  }
  /* =====================================================================
     v3: 닫히는 문틈의 공포 — 창백한 손·얼굴 실루엣 / 붉은 눈 확대
     (문 클립 안에 그려지므로 좁혀지는 문짝 사이 틈으로만 보인다)
     ===================================================================== */
  function drawGapHorror(ctx, ix, iy, iw, ih, k, art, t) {
    var type = art || 'windowFace';
    var jit = Math.sin(t * 47) * 1.6 + Math.sin(t * 91) * 0.8;
    var cx = ix + iw * (0.5 + 0.015 * Math.sin(t * 23));
    var cy = iy + ih * (0.46 - 0.06 * k);
    var zoom = 0.72 + 0.55 * Math.pow(k, 1.25);
    var ghost = type === 'redEyes' || type === 'blackChaser';
    var darkFace = type === 'longArms';
    var fr = iw * 0.24 * zoom, frh = ih * 0.27 * zoom;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.04 + 0.05 * Math.sin(t * 13));
    ctx.translate(jit, 0);
    /* 뒤에서 새어 나오는 어둠 그림자 */
    var sh = ctx.createRadialGradient(0, 0, 8, 0, 0, iw * 0.72 * zoom);
    sh.addColorStop(0, (ghost || darkFace) ? 'rgba(0,0,0,0.94)' : 'rgba(10,14,16,0.76)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh;
    ctx.beginPath(); ctx.ellipse(0, ih * 0.06, iw * 0.66 * zoom, ih * 0.6 * zoom, 0, 0, Math.PI * 2); ctx.fill();

    if (type === 'invert') ctx.rotate(Math.PI);
    else if (type === 'bentNeck') ctx.rotate(0.34 + Math.sin(t * 3) * 0.03);
    else if (type === 'longArms') ctx.rotate(0.05);

    /* ----- 얼굴 바탕: 창백하고 수척한 피부(핏기 없음) 또는 순검은 실루엣 ----- */
    if (ghost) {
      var gg = ctx.createRadialGradient(-fr * 0.2, -frh * 0.15, fr * 0.1, 0, 0, fr * 1.9);
      gg.addColorStop(0, 'rgba(14,16,20,0.99)'); gg.addColorStop(0.62, 'rgba(4,6,9,0.98)'); gg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gg;
    } else if (darkFace) {
      var dg = ctx.createRadialGradient(-fr * 0.2, -frh * 0.2, fr * 0.1, 0, 0, fr * 1.9);
      dg.addColorStop(0, 'rgba(58,64,68,0.98)'); dg.addColorStop(0.5, 'rgba(22,26,30,0.98)'); dg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = dg;
    } else {
      var fg = ctx.createRadialGradient(-fr * 0.26, -frh * 0.28, fr * 0.08, fr * 0.05, frh * 0.12, fr * 1.9);
      if (type === 'wet') { fg.addColorStop(0, 'rgba(188,208,206,0.97)'); fg.addColorStop(0.5, 'rgba(128,150,150,0.94)'); fg.addColorStop(0.86, 'rgba(44,58,60,0.8)'); fg.addColorStop(1, 'rgba(10,12,14,0)'); }
      else { fg.addColorStop(0, 'rgba(236,231,214,0.98)'); fg.addColorStop(0.5, 'rgba(176,176,162,0.95)'); fg.addColorStop(0.86, 'rgba(58,64,64,0.8)'); fg.addColorStop(1, 'rgba(10,12,14,0)'); }
      ctx.fillStyle = fg;
    }
    ctx.beginPath(); ctx.ellipse(0, 0, fr, frh, 0.03, 0, Math.PI * 2); ctx.fill();

    if (!ghost) {
      /* 얼룩·핏줄·광대 함몰 — 수척한 피부 질감 */
      ctx.save();
      ctx.beginPath(); ctx.ellipse(0, 0, fr, frh, 0.03, 0, Math.PI * 2); ctx.clip();
      for (var m = 0; m < 6; m++) {
        var ma = hash(m * 3.3) * 6.283, mr = Math.sqrt(hash(m * 7.1 + 2)) * 0.78;
        var mx = Math.cos(ma) * fr * mr, my = Math.sin(ma) * frh * mr, mrr = fr * (0.14 + hash(m * 5.7) * 0.22);
        var mg = ctx.createRadialGradient(mx, my, 0.5, mx, my, mrr);
        mg.addColorStop(0, m % 2 ? 'rgba(64,78,86,0.32)' : 'rgba(52,42,58,0.30)'); mg.addColorStop(1, 'rgba(60,70,76,0)');
        ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, mrr, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = darkFace ? 'rgba(12,14,18,0.6)' : 'rgba(52,64,82,0.6)'; ctx.lineCap = 'round';
      for (var vv = 0; vv < 4; vv++) {
        ctx.lineWidth = Math.max(1, fr * (0.016 + hash(vv) * 0.012));
        var vx = (vv < 2 ? -1 : 1) * fr * (0.45 + (vv % 2) * 0.2), vy = -frh * 0.62;
        ctx.beginPath(); ctx.moveTo(vx, vy);
        ctx.bezierCurveTo(vx + fr * 0.18, vy + frh * 0.2, vx - fr * 0.08, vy + frh * 0.36, vx + fr * 0.1, vy + frh * 0.56);
        ctx.stroke();
      }
      var ckL = ctx.createRadialGradient(-fr * 0.62, frh * 0.28, 1, -fr * 0.62, frh * 0.28, fr * 0.55);
      ckL.addColorStop(0, 'rgba(8,10,14,0.46)'); ckL.addColorStop(1, 'rgba(8,10,14,0)');
      ctx.fillStyle = ckL; ctx.fillRect(-fr, -frh, fr * 2, frh * 2);
      var ckR = ctx.createRadialGradient(fr * 0.62, frh * 0.28, 1, fr * 0.62, frh * 0.28, fr * 0.55);
      ckR.addColorStop(0, 'rgba(8,10,14,0.46)'); ckR.addColorStop(1, 'rgba(8,10,14,0)');
      ctx.fillStyle = ckR; ctx.fillRect(-fr, -frh, fr * 2, frh * 2);
      ctx.restore();
    }

    /* ----- 눈·입: 종류마다 다르다 ----- */
    var eyeY = -frh * 0.16;
    var exL = -fr * 0.42, exR = fr * 0.42;
    function socket(ex, ey, rx, ry, rot) {
      var sg = ctx.createRadialGradient(ex, ey, rx * 0.15, ex, ey, ry * 1.7);
      sg.addColorStop(0, 'rgba(0,1,2,0.99)'); sg.addColorStop(0.62, 'rgba(2,3,5,0.96)'); sg.addColorStop(0.88, 'rgba(20,14,18,0.55)'); sg.addColorStop(1, 'rgba(20,14,18,0)');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.ellipse(ex, ey, rx * 1.6, ry * 1.6, rot, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(0,1,2,0.97)'; ctx.beginPath(); ctx.ellipse(ex, ey, rx, ry, rot, 0, Math.PI * 2); ctx.fill();
    }
    function redPoints(ex1, ey1, ex2, ey2, r) {
      var redGlow = 0.65 + 0.35 * Math.sin(t * 19);
      ctx.save();
      ctx.shadowColor = 'rgba(255,40,28,0.95)'; ctx.shadowBlur = 14 * zoom;
      ctx.fillStyle = 'rgba(255,' + Math.round(50 + 40 * redGlow) + ',36,' + (0.85 + 0.15 * redGlow).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(ex1, ey1, r, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(ex2, ey2, r * 0.9, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (type === 'redEyes' || type === 'blackChaser') {
      redPoints(exL, eyeY, exR, eyeY - fr * 0.02, fr * (0.085 + 0.05 * k));
    } else if (type === 'longArms') {
      /* 과도하게 늘어난 검은 미소 — 입가가 귀까지 찢어 올라간다 */
      socket(exL, eyeY - fr * 0.04, fr * 0.2, fr * 0.15, -0.2);
      socket(exR, eyeY - fr * 0.02, fr * 0.2, fr * 0.15, 0.2);
      ctx.save();
      ctx.strokeStyle = 'rgba(0,1,2,0.98)'; ctx.lineWidth = fr * 0.11; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-fr * 0.92, -frh * 0.02); ctx.quadraticCurveTo(-fr * 0.45, frh * 0.62, 0, frh * 0.48); ctx.quadraticCurveTo(fr * 0.45, frh * 0.62, fr * 0.92, -frh * 0.02); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,230,210,0.34)'; ctx.lineWidth = fr * 0.02;
      ctx.beginPath(); ctx.moveTo(-fr * 0.86, frh * 0.02); ctx.quadraticCurveTo(-fr * 0.42, frh * 0.56, 0, frh * 0.42); ctx.quadraticCurveTo(fr * 0.42, frh * 0.56, fr * 0.86, frh * 0.02); ctx.stroke();
      ctx.restore();
    } else if (type === 'noFace') {
      /* 퀭한 무안구 — 안구 없이 꺼진 눈두덩 */
      [-1, 1].forEach(function (s) {
        var ex = s * fr * 0.4, ey = eyeY + (s < 0 ? fr * 0.02 : -fr * 0.02);
        var dg2 = ctx.createRadialGradient(ex, ey, 1, ex, ey, fr * 0.38);
        dg2.addColorStop(0, 'rgba(4,6,8,0.82)'); dg2.addColorStop(0.5, 'rgba(34,38,42,0.5)'); dg2.addColorStop(1, 'rgba(120,120,116,0)');
        ctx.fillStyle = dg2; ctx.beginPath(); ctx.ellipse(ex, ey, fr * 0.38, fr * 0.27, s * 0.16, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(244,238,220,0.36)'; ctx.lineWidth = Math.max(1, fr * 0.025);
        ctx.beginPath(); ctx.ellipse(ex, ey + fr * 0.09, fr * 0.28, fr * 0.17, s * 0.16, 0.3, Math.PI - 0.3); ctx.stroke();
      });
      ctx.strokeStyle = 'rgba(36,26,28,0.85)'; ctx.lineWidth = Math.max(1.5, fr * 0.06); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-fr * 0.3, frh * 0.5); ctx.quadraticCurveTo(0, frh * 0.56, fr * 0.31, frh * 0.5); ctx.stroke();
    } else if (type === 'splitFace') {
      /* 어긋나게 찢어진 턱 — 두 반쪽이 위아래로 어긋난 얼굴 + 붉은 시선 */
      [1, -1].forEach(function (sd) {
        ctx.save();
        ctx.beginPath(); ctx.rect(sd < 0 ? -fr * 2 : 0, -frh * 2, fr * 2, frh * 4); ctx.clip();
        ctx.translate(sd * fr * 0.16, sd < 0 ? -frh * 0.16 : frh * 0.2);
        socket(sd < 0 ? exL : exR, eyeY, fr * 0.24, fr * 0.18, sd * 0.16);
        ctx.fillStyle = 'rgba(3,2,3,0.9)';
        ctx.beginPath(); ctx.ellipse(sd * fr * 0.34, frh * 0.5, fr * 0.3, fr * 0.17, sd * 0.25, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      });
      ctx.fillStyle = '#020304';
      ctx.beginPath(); ctx.moveTo(fr * 0.02, -frh * 1.02); ctx.quadraticCurveTo(-fr * 0.42, 0, 0, frh * 0.98); ctx.quadraticCurveTo(fr * 0.42, 0, fr * 0.02, -frh * 1.02); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(250,236,214,0.66)'; ctx.lineWidth = Math.max(1.2, fr * 0.04); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-fr * 0.06, -frh * 0.96); ctx.quadraticCurveTo(-fr * 0.38, 0, -fr * 0.06, frh * 0.9); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(fr * 0.08, -frh * 0.96); ctx.quadraticCurveTo(fr * 0.38, 0, fr * 0.08, frh * 0.9); ctx.stroke();
      redPoints(-fr * 0.1, -frh * 0.22, fr * 0.12, -frh * 0.18, fr * (0.07 + 0.04 * k));
    } else if (type === 'wet') {
      /* 젖은 머리카락 커튼 사이 외눈 응시 */
      var ex3 = fr * 0.12, ey3 = eyeY + fr * 0.04;
      ctx.fillStyle = 'rgba(3,4,6,0.94)'; ctx.beginPath(); ctx.ellipse(ex3, ey3, fr * 0.36, fr * 0.26, 0.08, 0, Math.PI * 2); ctx.fill();
      var sgw2 = ctx.createRadialGradient(ex3 - fr * 0.05, ey3 - fr * 0.04, 1, ex3, ey3, fr * 0.28);
      sgw2.addColorStop(0, 'rgba(236,232,214,0.97)'); sgw2.addColorStop(0.66, 'rgba(176,178,168,0.92)'); sgw2.addColorStop(1, 'rgba(84,86,84,0.86)');
      ctx.fillStyle = sgw2; ctx.beginPath(); ctx.ellipse(ex3, ey3, fr * 0.26, fr * 0.18, 0.08, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(3,4,6,0.98)'; ctx.beginPath(); ctx.arc(ex3 + fr * 0.05, ey3 - fr * 0.05, fr * 0.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(244,248,244,0.88)'; ctx.beginPath(); ctx.arc(ex3 + fr * 0.08, ey3 - fr * 0.08, fr * 0.024, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'invert') {
      /* 거꾸로 뜬 두 눈 — 흰자가 크게 드러난 채 위로 뜬 눈 */
      socket(exL, eyeY, fr * 0.24, fr * 0.18, -0.14);
      socket(exR, eyeY, fr * 0.24, fr * 0.18, 0.14);
      ctx.save();
      ctx.shadowColor = 'rgba(236,244,238,0.9)'; ctx.shadowBlur = 6 * zoom;
      ctx.fillStyle = 'rgba(238,242,234,0.92)';
      ctx.beginPath(); ctx.arc(exL - fr * 0.05, eyeY + fr * 0.04, fr * (0.07 + 0.03 * k), 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(exR + fr * 0.04, eyeY - fr * 0.03, fr * (0.06 + 0.03 * k), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(3,3,4,0.94)';
      ctx.beginPath(); ctx.ellipse(0, frh * 0.5, fr * 0.34, frh * 0.2, 0.02, 0, Math.PI * 2); ctx.fill();
    } else {
      /* bentNeck · longNeck · windowFace — 깊은 눈구멍 + 비대칭 동공 + 벌어지는 입 */
      socket(exL, eyeY, fr * 0.26, fr * 0.19, -0.2);
      socket(exR, eyeY - fr * 0.02, fr * 0.26, fr * 0.19, 0.2);
      ctx.save();
      ctx.shadowColor = 'rgba(238,234,220,0.9)'; ctx.shadowBlur = 5 * zoom;
      ctx.fillStyle = 'rgba(236,232,216,0.86)';
      ctx.beginPath(); ctx.arc(exL + fr * 0.04, eyeY + fr * 0.02, fr * (0.045 + 0.03 * k), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(2,3,5,0.92)';
      ctx.beginPath(); ctx.ellipse(fr * 0.02, frh * 0.46, fr * (0.12 + 0.10 * k), frh * (0.10 + 0.16 * k), 0.03, 0, Math.PI * 2); ctx.fill();
    }

    /* ----- 젖은 머리카락 — 얼굴을 반쯤 가리는 커튼 ----- */
    var hairN = type === 'wet' ? 10 : 7;
    ctx.strokeStyle = ghost ? 'rgba(0,0,0,0.92)' : 'rgba(6,8,10,0.88)';
    ctx.lineWidth = Math.max(2, fr * (type === 'wet' ? 0.13 : 0.085)); ctx.lineCap = 'round';
    for (var i = 0; i < hairN; i++) {
      var hx = -fr * 0.95 + (i / (hairN - 1)) * fr * 1.9;
      ctx.beginPath(); ctx.moveTo(hx, -frh * 1.15);
      ctx.quadraticCurveTo(hx + (i % 2 ? fr * 0.28 : -fr * 0.28), -frh * 0.2, hx + (i % 2 ? -fr * 0.18 : fr * 0.2), frh * 0.95);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(150,182,192,0.22)'; ctx.lineWidth = Math.max(1, fr * 0.018);
    for (var hi2 = 0; hi2 < 3; hi2++) {
      var hx3 = -fr * 0.6 + hi2 * fr * 0.55;
      ctx.beginPath(); ctx.moveTo(hx3, -frh * 1.05); ctx.quadraticCurveTo(hx3 + fr * 0.15, -frh * 0.2, hx3 - fr * 0.08, frh * 0.7); ctx.stroke();
    }

    /* 창백한 손 — 문틈 양쪽에서 안으로 뻗어 나온다 (긴 손가락 + 마디 + 핏기 없는 손톱) */
    var reach = 0.3 + 0.7 * Math.pow(k, 1.1);
    [-1, 1].forEach(function (s) {
      var hx2 = s * iw * (0.42 - 0.16 * reach) * (0.75 + 0.25 * zoom);
      var hy2 = ih * (0.52 + 0.05 * s);
      ctx.save();
      ctx.translate(hx2, hy2);
      ctx.rotate(s * (0.55 - 0.35 * reach));
      var handG = ctx.createLinearGradient(-fr * 0.4, -fr * 0.4, fr * 0.4, fr * 0.6);
      if (ghost) { handG.addColorStop(0, 'rgba(18,20,24,0.96)'); handG.addColorStop(1, 'rgba(4,6,8,0.96)'); }
      else { handG.addColorStop(0, 'rgba(226,220,204,0.95)'); handG.addColorStop(0.6, 'rgba(186,182,166,0.93)'); handG.addColorStop(1, 'rgba(96,98,94,0.9)'); }
      ctx.fillStyle = handG;
      ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 6;
      ctx.beginPath(); ctx.ellipse(0, 0, fr * 0.42, fr * 0.52, 0, 0, Math.PI * 2); ctx.fill();
      for (var f = 0; f < 4; f++) {
        var fa = (f - 1.5) * 0.28;
        ctx.save(); ctx.rotate(fa); ctx.translate(0, -fr * 0.42);
        ctx.fillStyle = handG;
        ctx.beginPath(); ctx.ellipse(0, -fr * 0.55, fr * 0.085, fr * 0.62, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = ghost ? 'rgba(0,0,0,0.8)' : 'rgba(96,92,84,0.5)';
        ctx.beginPath(); ctx.ellipse(0, -fr * 0.5, fr * 0.07, fr * 0.035, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0, -fr * 0.86, fr * 0.06, fr * 0.03, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(20,16,18,0.85)';
        ctx.beginPath(); ctx.ellipse(0, -fr * 1.12, fr * 0.05, fr * 0.12, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    });
    /* 김 서린 입김 */
    var br = ctx.createRadialGradient(0, frh * 0.5, 2, 0, frh * 0.5, fr * 0.9);
    br.addColorStop(0, 'rgba(200,220,222,' + (0.10 + 0.10 * Math.sin(t * 7)).toFixed(3) + ')'); br.addColorStop(1, 'rgba(200,220,222,0)');
    ctx.fillStyle = br; ctx.beginPath(); ctx.ellipse(0, frh * 0.5, fr * 0.9, fr * 0.7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  /* v3: 괴물이 유리창에 '쾅!!' — 충격 섬광 + 금 간 유리 */
  function drawGlassCrack(ctx, ix, iy, iw, ih, amount, t) {
    if (amount <= 0.01) return;
    var cx = ix + iw * 0.5, cy = iy + ih * 0.42;
    ctx.save();
    ctx.globalAlpha = Math.min(1, amount * 1.25);
    var fl = ctx.createRadialGradient(cx, cy, 2, cx, cy, iw * 0.78);
    fl.addColorStop(0, 'rgba(255,250,240,' + (0.85 * amount).toFixed(2) + ')');
    fl.addColorStop(0.3, 'rgba(255,190,170,' + (0.35 * amount).toFixed(2) + ')');
    fl.addColorStop(1, 'rgba(255,120,100,0)');
    ctx.fillStyle = fl; ctx.fillRect(ix, iy, iw, ih);
    ctx.strokeStyle = 'rgba(235,245,250,' + (0.88 * Math.min(1, amount * 1.4)).toFixed(2) + ')';
    ctx.lineWidth = 1.2;
    for (var i = 0; i < 11; i++) {
      var a = (i / 11) * Math.PI * 2 + hash(i + 3) * 0.4;
      var len = iw * (0.32 + hash(i * 2.7) * 0.5) * (0.5 + 0.5 * amount);
      ctx.beginPath(); ctx.moveTo(cx, cy);
      for (var s = 1; s <= 3; s++) {
        var rr2 = len * s / 3;
        ctx.lineTo(cx + Math.sin(a) * rr2 + (hash(i * 5 + s) - 0.5) * 14, cy + Math.cos(a) * rr2 + (hash(i * 7 + s) - 0.5) * 14);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(235,245,250,' + (0.55 * amount).toFixed(2) + ')';
    for (var r = 1; r <= 2; r++) {
      ctx.beginPath(); ctx.ellipse(cx, cy, iw * 0.18 * r, ih * 0.14 * r, 0.2, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  function drawDoor(ctx, Wd, Hd, L, v, t) {
    var d = L.door;
    var open = Math.max(0, Math.min(1, v.doorAmt || 0));
    var threat = !!(v.threat && v.threat.active);

    /* 문틀 */
    ctx.fillStyle = '#0a0d10'; rr(ctx, d.x - 4, d.y - 4, d.w + 8, d.h + 8, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(120,140,150,0.18)'; ctx.lineWidth = 1.2; rr(ctx, d.x - 4, d.y - 4, d.w + 8, d.h + 8, 8); ctx.stroke();

    var ix = d.x + 4, iy = d.y + 4, iw = d.w - 8, ih = d.h - 8;
    ctx.save();
    rr(ctx, ix, iy, iw, ih, 5); ctx.clip();

    /* 문 뒤 바깥 (안개) */
    var og = ctx.createLinearGradient(0, iy, 0, iy + ih);
    og.addColorStop(0, '#1e303a'); og.addColorStop(0.5, '#13212a'); og.addColorStop(1, '#0b1319');
    ctx.fillStyle = og; ctx.fillRect(ix, iy, iw, ih);
    /* 바깥 가로등 빛 번짐 */
    var hl2 = ctx.createRadialGradient(ix + iw * 0.22, iy + ih * 0.3, 4, ix + iw * 0.22, iy + ih * 0.3, 128);
    hl2.addColorStop(0, 'rgba(255,178,86,' + (0.26 * (v.lamp == null ? 1 : v.lamp)).toFixed(3) + ')'); hl2.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = hl2; ctx.fillRect(ix, iy, iw, ih);
    /* 발판 계단 */
    ctx.fillStyle = '#12181c'; ctx.fillRect(ix, iy + ih - 26, iw, 26);
    ctx.fillStyle = 'rgba(220,170,90,0.12)'; ctx.fillRect(ix, iy + ih - 26, iw, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(ix, iy + ih - 13, iw, 1.5);

    /* 열린 문 안의 따뜻한 실내등 — 걸어 들어오는 승객을 노랗게 비춘다 */
    if (open > 0.02) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, open * 1.15);
      var ig2 = ctx.createLinearGradient(0, iy, 0, iy + ih);
      ig2.addColorStop(0, '#4c3824'); ig2.addColorStop(0.3, '#34271b'); ig2.addColorStop(0.7, '#1b1613'); ig2.addColorStop(1, '#0b0c0d');
      ctx.fillStyle = ig2; ctx.fillRect(ix, iy, iw, ih);
      /* 천장 실내등 (밝은 백색-노랑) */
      ctx.fillStyle = 'rgba(255,230,178,0.94)'; rr(ctx, ix + iw * 0.20, iy + 3, iw * 0.60, 3.2, 1.6); ctx.fill();
      var lgl = ctx.createLinearGradient(0, iy, 0, iy + ih * 0.82);
      lgl.addColorStop(0, 'rgba(255,216,152,0.62)'); lgl.addColorStop(0.5, 'rgba(255,198,122,0.22)'); lgl.addColorStop(1, 'rgba(255,196,120,0)');
      ctx.fillStyle = lgl; ctx.fillRect(ix, iy, iw, ih * 0.82);
      /* 안쪽 좌석·손잡이 실루엣 */
      ctx.fillStyle = 'rgba(8,10,12,0.8)';
      rr(ctx, ix + iw * 0.60, iy + ih * 0.42, iw * 0.26, ih * 0.34, 5); ctx.fill();
      ctx.fillStyle = 'rgba(6,8,10,0.66)'; ctx.fillRect(ix + iw * 0.06, iy + ih * 0.18, iw * 0.14, ih * 0.5);
      /* 손잡이 봉 */
      ctx.strokeStyle = 'rgba(212,198,162,0.46)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ix + iw * 0.88, iy + ih * 0.12); ctx.lineTo(ix + iw * 0.90, iy + ih * 0.72); ctx.stroke();
      /* 계단 3칸 */
      for (var st = 0; st < 3; st++) {
        var sy2 = iy + ih - 10 - st * 9;
        ctx.fillStyle = 'rgba(24,22,20,0.95)'; ctx.fillRect(ix, sy2, iw, 9);
        ctx.fillStyle = 'rgba(255,214,150,' + (0.30 - st * 0.05).toFixed(2) + ')'; ctx.fillRect(ix, sy2, iw, 1.2);
      }
      ctx.restore();
    }

    /* 문 앞/계단의 승객 (p>=0.78 에서 문 안쪽 왼편부터 서서히 걸어 들어와 가운데로) */
    var atDoor = (v.candidates || []).filter(function (c) {
      return c.p >= 0.78 && (c.state === 'approach' || c.state === 'atdoor' || c.state === 'waiting' || c.state === 'boarding' || c.state === 'threat' || c.state === 'blocked');
    }).sort(function (a, b) { return a.p - b.p; });
    atDoor.forEach(function (c) {
      var k = Math.max(0, Math.min(1, (c.p - 0.78) / 0.22));
      var appear = Math.max(0, Math.min(1, (c.p - 0.78) / 0.06));
      var a = (c.alpha == null ? 1 : c.alpha) * appear;
      if (c.state === 'blocked') a *= Math.max(0, 1 - (c.fade || 0) * 1.3);
      if (a <= 0.02) return;
      var gx = ix + iw * (0.16 + 0.34 * k + (c.lane || 0) * 0.10);
      var gy = iy + ih - 10;
      var gh = ih * 0.88;
      /* 문틀 안으로 클램핑 — 문 밖으로 날아가지 않는다 */
      gx = Math.max(ix + gh * 0.17, Math.min(ix + iw - gh * 0.17, gx));
      /* v5: 발판(계단) 위 접지 그림자 */
      ctx.save();
      ctx.globalAlpha = a;
      var adr = gh * 0.24 + 2;
      var ash = ctx.createRadialGradient(gx, gy, 0.5, gx, gy, adr);
      ash.addColorStop(0, 'rgba(2,3,4,0.80)'); ash.addColorStop(0.55, 'rgba(2,3,4,0.40)'); ash.addColorStop(1, 'rgba(2,3,4,0)');
      ctx.fillStyle = ash; ctx.beginPath(); ctx.ellipse(gx, gy + 0.5, adr, Math.max(1.6, gh * 0.055), 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      drawCandFigure(ctx, c, gx, gy, gh, {
        rim: c.isMonster ? 'headlight' : 'warm', rimWarm: 'warm', alpha: a, walk: c.walk || 0, time: t,
        rimAlpha: 0.95, base: c.base || null, lean: c.lean || 0, art: c.frontArt,
        bob: c.walk ? Math.abs(Math.sin(c.walk)) * 1.5 : 0
      });
    });
    /* 창문에 붙은 얼굴 (빈 정류장 페이크) */
    if (v.hollow && v.hollow.faceAlpha > 0.01) {
      drawWindowFace(ctx, ix + iw * 0.5, iy + ih * 0.36, iw * 0.82, ih * 0.56, v.hollow.faceAlpha, t);
    }
    /* v3: 닫히는 문틈의 괴물 — 문짝이 좁혀지는 틈으로 얼굴·손·붉은 눈이 보인다 */
    if (v.doorClosing && v.doorClosing.active && v.doorClosing.art) {
      drawGapHorror(ctx, ix, iy, iw, ih, v.doorClosing.k, v.doorClosing.art, t);
    }

    /* 접이식 문짝 2짝 — 닫히면 화면을 덮고, 열리면 양옆으로 접힌다 */
    var leafW = iw / 2;
    var fold = open * (leafW - 13);
    /* 왼쪽 문짝 */
    drawLeaf(ctx, ix - fold, iy, leafW, ih, 'L', open, v);
    /* 오른쪽 문짝 */
    drawLeaf(ctx, ix + iw - leafW + fold, iy, leafW, ih, 'R', open, v);

    /* v3: 괴물이 유리창에 '쾅!!' 부딪힌 순간 — 유리 금·충격 섬광과 눌린 괴물 얼굴 */
    if (v.glassSlam) {
      var gs = v.glassSlam;
      var gAmt = Math.max(0, 1 - gs.t / gs.dur);
      if (gs.bonus) {
        ctx.save(); ctx.globalAlpha = Math.min(1, gAmt * 1.7);
        drawGapHorror(ctx, ix, iy, iw, ih, 0.84, gs.art || 'redEyes', t);
        ctx.restore();
      }
      drawGlassCrack(ctx, ix, iy, iw, ih, gAmt, t);
    }

    /* 문 상단 경광등 */
    var stCol = threat ? 'rgba(255,60,44,' + (0.65 + 0.35 * Math.sin(t * 20)).toFixed(3) + ')' : (open > 0.5 ? 'rgba(110,230,160,0.6)' : 'rgba(255,170,80,0.35)');
    ctx.fillStyle = stCol; rr(ctx, ix + iw * 0.3, iy + 4, iw * 0.4, 3.4, 2); ctx.fill();
    if (threat) { ctx.fillStyle = 'rgba(255,70,50,0.14)'; ctx.fillRect(ix, iy, iw, ih); }

    ctx.restore();

    /* 문 위 LED 행선판 */
    var sg = L.sign;
    ctx.fillStyle = '#07090b'; rr(ctx, sg.x, sg.y, sg.w, sg.h, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(120,100,60,0.35)'; ctx.lineWidth = 1; rr(ctx, sg.x, sg.y, sg.w, sg.h, 3); ctx.stroke();
    ctx.save();
    ctx.fillStyle = 'rgba(255,188,84,' + (0.82 + 0.12 * Math.sin(t * 31)).toFixed(3) + ')';
    ctx.font = 'bold 11px ui-monospace,"Malgun Gothic",monospace'; ctx.textAlign = 'center';
    ctx.fillText('404  안개 터미널', sg.x + sg.w / 2, sg.y + sg.h - 7);
    /* 도트 스캔라인 */
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (var y = sg.y + 1; y < sg.y + sg.h; y += 3) ctx.fillRect(sg.x + 2, y, sg.w - 4, 1);
    ctx.restore();
  }

  function drawLeaf(ctx, lx, ly, lw, lh, side, open, v) {
    /* 금속 도어 프레임 — 유리창 부분은 실제로 뚫어 바깥(승객·얼굴)이 보이게 */
    var wx = lx + lw * 0.14, wy = ly + lh * 0.10, ww = lw * 0.72, wh = lh * 0.56;
    var fgd = ctx.createLinearGradient(lx, 0, lx + lw, 0);
    fgd.addColorStop(0, '#20272d'); fgd.addColorStop(0.5, '#12171c'); fgd.addColorStop(1, '#1b2127');
    var frame = new Path2D();
    rrTo(frame, lx, ly, lw, lh, 3);
    frame.rect(wx, wy, ww, wh);
    ctx.fillStyle = fgd; ctx.fill(frame, 'evenodd');
    ctx.strokeStyle = 'rgba(160,180,190,0.16)'; ctx.lineWidth = 1; rr(ctx, lx, ly, lw, lh, 3); ctx.stroke();
    /* 유리창: 바깥이 비쳐 보이고, 유리에 비친 반사·빗물만 살짝 덮는다 */
    var gg = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
    gg.addColorStop(0, 'rgba(96,140,158,0.20)'); gg.addColorStop(0.45, 'rgba(30,52,64,0.08)'); gg.addColorStop(1, 'rgba(120,160,175,0.14)');
    ctx.fillStyle = gg; rr(ctx, wx, wy, ww, wh, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(150,180,192,0.32)'; ctx.lineWidth = 1.4; rr(ctx, wx, wy, ww, wh, 3); ctx.stroke();
    /* 빗물 자국 */
    ctx.strokeStyle = 'rgba(190,215,222,0.15)'; ctx.lineWidth = 1;
    for (var i = 0; i < 3; i++) {
      var dx = wx + ww * (0.25 + i * 0.25), dy = wy + 4 + i * 5;
      ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(dx - 1, dy + wh * 0.5); ctx.stroke();
    }
    /* 아래 판넬 */
    ctx.fillStyle = 'rgba(8,11,14,0.58)'; rr(ctx, wx, ly + lh * 0.72, ww, lh * 0.22, 2); ctx.fill();
    /* 고무 씰 */
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    if (side === 'L') ctx.fillRect(lx + lw - 2, ly, 2, lh); else ctx.fillRect(lx, ly, 2, lh);
  }

  /* =====================================================================
     교통카드 단말기
     ===================================================================== */
  function drawTerminal(ctx, Wd, Hd, L, v, t) {
    var T = L.term, tm = v.terminal || { line1: '카드를 대 주세요', line2: '', state: 'idle', glitch: 0, flash: 0 };
    var col = tm.state === 'ok' ? '120,240,170' : tm.state === 'err' ? '255,86,64' : tm.state === 'block' ? '120,214,255' : tm.state === 'warn' ? '255,190,90' : '118,224,248';
    /* 본체 */
    var bodyG = ctx.createLinearGradient(0, T.y, 0, T.y + T.h);
    bodyG.addColorStop(0, '#222a31'); bodyG.addColorStop(0.25, '#11161b'); bodyG.addColorStop(1, '#070a0d');
    ctx.fillStyle = '#05070a'; rr(ctx, T.x - 3, T.y - 3, T.w + 6, T.h + 6, 10); ctx.fill();
    ctx.fillStyle = bodyG; rr(ctx, T.x, T.y, T.w, T.h, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(150,175,188,0.22)'; ctx.lineWidth = 1.2; rr(ctx, T.x, T.y, T.w, T.h, 8); ctx.stroke();
    /* 받침대 */
    ctx.fillStyle = '#0a0d10'; ctx.beginPath(); ctx.moveTo(T.x + 18, T.y + T.h); ctx.lineTo(T.x + T.w - 18, T.y + T.h); ctx.lineTo(T.x + T.w - 6, T.y + T.h + 8); ctx.lineTo(T.x + 6, T.y + T.h + 8); ctx.closePath(); ctx.fill();

    /* LED 화면 */
    var sx = T.x + 9, sy = T.y + 8, sw = T.w - 18, sh = 38;
    ctx.fillStyle = '#04070a'; rr(ctx, sx, sy, sw, sh, 4); ctx.fill();
    ctx.strokeStyle = 'rgba(' + col + ',0.35)'; ctx.lineWidth = 1; rr(ctx, sx, sy, sw, sh, 4); ctx.stroke();
    /* 화면 배경 광 */
    var glow = ctx.createLinearGradient(sx, 0, sx + sw, 0);
    glow.addColorStop(0, 'rgba(' + col + ',' + ((tm.state === 'err' ? 0.20 : 0.10) * (tm.flash || 0.6)).toFixed(3) + ')');
    glow.addColorStop(1, 'rgba(' + col + ',0.02)');
    ctx.fillStyle = glow; ctx.fillRect(sx + 1, sy + 1, sw - 2, sh - 2);

    ctx.save();
    rr(ctx, sx, sy, sw, sh, 4); ctx.clip();
    ctx.textAlign = 'center';
    var gl = tm.glitch || 0;
    var jit = gl > 0.05 ? Math.sin(t * 90) * (1.2 + gl * 2.2) : 0;
    ctx.font = 'bold 13px ui-monospace,"Malgun Gothic","Noto Sans KR",monospace';
    ctx.shadowColor = 'rgba(' + col + ',0.9)'; ctx.shadowBlur = 7;
    if (gl > 0.3) {
      /* RGB 글리치 분리 */
      ctx.fillStyle = 'rgba(255,40,40,0.55)'; ctx.fillText(tm.line1, sx + sw / 2 - 2 + jit, sy + 16);
      ctx.fillStyle = 'rgba(40,200,255,0.5)'; ctx.fillText(tm.line1, sx + sw / 2 + 2 - jit, sy + 16);
    }
    ctx.fillStyle = 'rgba(' + col + ',0.96)';
    ctx.fillText(tm.line1, sx + sw / 2 + jit, sy + 16);
    if (tm.line2) {
      ctx.font = 'bold 10.5px ui-monospace,"Malgun Gothic","Noto Sans KR",monospace';
      ctx.fillStyle = 'rgba(' + col + ',0.86)';
      ctx.fillText(tm.line2, sx + sw / 2 - jit * 0.6, sy + 32);
    }
    /* 글리치 가로 노이즈 */
    if (gl > 0.05) {
      for (var i = 0; i < 3; i++) {
        var gy = sy + ((Math.sin(t * 40 + i * 2.2) * 0.5 + 0.5) * sh);
        ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(sx, gy, sw, 1.5);
      }
    }
    ctx.restore();

    /* 상태 LED 램프 */
    var ledOn = tm.state === 'ok' || tm.state === 'err' || tm.state === 'block' || tm.state === 'warn';
    ctx.beginPath(); ctx.arc(T.x + T.w - 13, T.y + 13, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = ledOn ? 'rgba(' + col + ',0.95)' : 'rgba(' + col + ',0.35)'; ctx.fill();
    if (ledOn) { ctx.shadowColor = 'rgba(' + col + ',0.9)'; ctx.shadowBlur = 10; ctx.fill(); ctx.shadowBlur = 0; }

    /* 카드 대는 곳 (NFC 패드) */
    var py = T.y + 52, px = T.x + 12, pw = T.w - 24, ph = 18;
    ctx.fillStyle = 'rgba(10,15,20,0.9)'; rr(ctx, px, py, pw, ph, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(' + col + ',0.28)'; ctx.lineWidth = 1; rr(ctx, px, py, pw, ph, 5); ctx.stroke();
    /* 카드 아이콘 */
    ctx.fillStyle = 'rgba(' + col + ',0.55)'; rr(ctx, px + 8, py + 4, 17, 11, 2); ctx.fill();
    ctx.fillStyle = 'rgba(4,8,12,0.75)'; ctx.fillRect(px + 8, py + 7, 17, 2);
    /* 전파 표시 */
    var pulse = (t * 1.4) % 1;
    ctx.strokeStyle = 'rgba(' + col + ',' + (0.5 * (1 - pulse)).toFixed(3) + ')'; ctx.lineWidth = 1.2;
    for (var w = 0; w < 3; w++) {
      ctx.beginPath(); ctx.arc(px + 34, py + 9.5, 3 + ((pulse + w * 0.33) % 1) * 8, -0.7, 0.7); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(' + col + ',0.62)'; ctx.font = 'bold 8.5px "Malgun Gothic","Noto Sans KR",sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('교통카드', px + pw - 8, py + 12.5);

    /* 위협 카운트다운 바 (단말기 위) */
    if (v.threat && v.threat.active) {
      var th = v.threat;
      var k = Math.max(0, Math.min(1, th.remain / th.max));
      ctx.fillStyle = 'rgba(20,6,6,0.85)'; rr(ctx, T.x, T.y - 14, T.w, 8, 4); ctx.fill();
      ctx.fillStyle = 'rgba(255,70,50,0.95)'; rr(ctx, T.x + 1.5, T.y - 12.5, (T.w - 3) * k, 5, 2.5); ctx.fill();
    }
  }

  /* =====================================================================
     점프스케어 (캔버스) — v4: 종류별 귀신 얼굴 + 창백한 피부 질감·핏줄·긴 손가락
     ===================================================================== */
  function drawJumpscare(ctx, Wd, Hd, kind, p, t) {
    kind = kind || 'windowFace';
    ctx.save();
    ctx.fillStyle = 'rgba(2,3,5,0.94)'; ctx.fillRect(0, 0, Wd, Hd);
    var fl = Math.max(0, 1 - p * 6);
    var zoom = 1 + p * 0.55;
    var darkK = (kind === 'redEyes' || kind === 'blackChaser');
    var grinK = (kind === 'longArms');
    var cx = Wd * 0.5, cy = Hd * 0.42, fr = Wd * 0.40, frh = Hd * 0.30;
    ctx.translate(Wd / 2, Hd * 0.44);
    ctx.scale(zoom, zoom);
    ctx.translate(-Wd / 2, -Hd * 0.44);
    ctx.save();
    if (kind === 'invert') { ctx.translate(cx, cy); ctx.rotate(Math.PI); ctx.translate(-cx, -cy); }
    else if (kind === 'bentNeck') { ctx.translate(cx, cy); ctx.rotate(0.34); ctx.translate(-cx, -cy); }
    else if (grinK) { ctx.translate(cx, cy); ctx.rotate(0.05); ctx.translate(-cx, -cy); }
    /* 얼굴 바탕 */
    ctx.filter = 'blur(' + (3 + p * 5) + 'px)';
    if (darkK) {
      var dg = ctx.createRadialGradient(cx - Wd * 0.06, cy - Hd * 0.04, 12, cx, cy, Wd * 0.5);
      dg.addColorStop(0, 'rgba(20,24,30,0.99)'); dg.addColorStop(0.55, 'rgba(6,8,12,0.98)'); dg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = dg;
    } else if (grinK) {
      var dg2 = ctx.createRadialGradient(cx - Wd * 0.06, cy - Hd * 0.05, 12, cx, cy, Wd * 0.5);
      dg2.addColorStop(0, 'rgba(84,92,96,0.98)'); dg2.addColorStop(0.5, 'rgba(32,38,42,0.98)'); dg2.addColorStop(1, 'rgba(2,3,5,0)');
      ctx.fillStyle = dg2;
    } else {
      var fg = ctx.createRadialGradient(cx - fr * 0.28, cy - frh * 0.3, 14, cx + Wd * 0.02, cy + Hd * 0.02, Wd * 0.52);
      if (kind === 'wet') { fg.addColorStop(0, 'rgba(200,220,218,0.97)'); fg.addColorStop(0.5, 'rgba(124,148,148,0.94)'); fg.addColorStop(0.86, 'rgba(30,44,48,0.7)'); fg.addColorStop(1, 'rgba(4,6,8,0)'); }
      else { fg.addColorStop(0, 'rgba(240,234,216,0.97)'); fg.addColorStop(0.5, 'rgba(172,172,158,0.94)'); fg.addColorStop(0.85, 'rgba(40,48,50,0.68)'); fg.addColorStop(1, 'rgba(4,6,8,0)'); }
      ctx.fillStyle = fg;
    }
    ctx.beginPath(); ctx.ellipse(cx, cy, fr, frh, 0.05, 0, Math.PI * 2); ctx.fill();
    ctx.filter = 'none';
    if (!darkK) {
      /* 얼룩·핏줄·광대 함몰 */
      ctx.save();
      ctx.beginPath(); ctx.ellipse(cx, cy, fr, frh, 0.05, 0, Math.PI * 2); ctx.clip();
      for (var m = 0; m < 8; m++) {
        var ma = hash(m * 3.7) * 6.283, mr = Math.sqrt(hash(m * 7.9 + 3)) * 0.78;
        var mx = cx + Math.cos(ma) * fr * mr, my = cy + Math.sin(ma) * frh * mr, mr2 = fr * (0.14 + hash(m * 5.3) * 0.24);
        var mg = ctx.createRadialGradient(mx, my, 1, mx, my, mr2);
        mg.addColorStop(0, m % 2 ? 'rgba(60,76,86,0.32)' : 'rgba(52,40,58,0.30)'); mg.addColorStop(1, 'rgba(60,70,76,0)');
        ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, mr2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(44,58,78,0.62)'; ctx.lineCap = 'round';
      for (var v = 0; v < 6; v++) {
        ctx.lineWidth = 1.4 + hash(v * 2.2) * 1.2;
        var vx = cx + (v < 3 ? -1 : 1) * fr * (0.42 + (v % 3) * 0.16), vy = cy - frh * 0.72;
        ctx.beginPath(); ctx.moveTo(vx, vy);
        ctx.bezierCurveTo(vx + fr * 0.16, vy + frh * 0.22, vx - fr * 0.08, vy + frh * 0.42, vx + fr * 0.12, vy + frh * 0.66);
        ctx.stroke();
      }
      var ckL = ctx.createRadialGradient(cx - fr * 0.66, cy + frh * 0.3, 2, cx - fr * 0.66, cy + frh * 0.3, fr * 0.6);
      ckL.addColorStop(0, 'rgba(6,8,12,0.5)'); ckL.addColorStop(1, 'rgba(6,8,12,0)');
      ctx.fillStyle = ckL; ctx.fillRect(cx - fr, cy - frh, fr * 2, frh * 2);
      var ckR = ctx.createRadialGradient(cx + fr * 0.66, cy + frh * 0.3, 2, cx + fr * 0.66, cy + frh * 0.3, fr * 0.6);
      ckR.addColorStop(0, 'rgba(6,8,12,0.5)'); ckR.addColorStop(1, 'rgba(6,8,12,0)');
      ctx.fillStyle = ckR; ctx.fillRect(cx - fr, cy - frh, fr * 2, frh * 2);
      ctx.restore();
    }
    /* 눈·입: 종류별 */
    var eL = cx - fr * 0.42, eR = cx + fr * 0.42, eY = cy - frh * 0.16;
    function jsSocket(ex, ey, rx, ry, rot) {
      var sg = ctx.createRadialGradient(ex, ey, rx * 0.15, ex, ey, ry * 1.8);
      sg.addColorStop(0, 'rgba(0,1,2,0.99)'); sg.addColorStop(0.62, 'rgba(2,3,5,0.96)'); sg.addColorStop(0.88, 'rgba(20,14,18,0.55)'); sg.addColorStop(1, 'rgba(20,14,18,0)');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.ellipse(ex, ey, rx * 1.7, ry * 1.7, rot, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(0,1,2,0.97)'; ctx.beginPath(); ctx.ellipse(ex, ey, rx, ry, rot, 0, Math.PI * 2); ctx.fill();
    }
    ctx.filter = 'blur(' + (1.5 + p * 2.5) + 'px)';
    if (darkK) {
      ctx.save();
      ctx.shadowColor = 'rgba(255,40,28,0.95)'; ctx.shadowBlur = 18;
      ctx.fillStyle = 'rgba(255,62,44,0.92)';
      ctx.beginPath(); ctx.arc(eL, eY, fr * 0.075, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(eR, eY - fr * 0.02, fr * 0.065, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (grinK) {
      jsSocket(eL, eY - fr * 0.03, fr * 0.2, fr * 0.14, -0.2);
      jsSocket(eR, eY - fr * 0.02, fr * 0.2, fr * 0.14, 0.2);
      ctx.strokeStyle = 'rgba(0,1,2,0.98)'; ctx.lineWidth = fr * 0.11; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - fr * 0.95, cy - frh * 0.04); ctx.quadraticCurveTo(cx - fr * 0.45, cy + frh * 0.66, cx, cy + frh * 0.5); ctx.quadraticCurveTo(cx + fr * 0.45, cy + frh * 0.66, cx + fr * 0.95, cy - frh * 0.04); ctx.stroke();
    } else if (kind === 'noFace') {
      [-1, 1].forEach(function (s) {
        var ex = cx + s * fr * 0.4, ey = eY;
        var dg3 = ctx.createRadialGradient(ex, ey, 2, ex, ey, fr * 0.4);
        dg3.addColorStop(0, 'rgba(4,6,8,0.84)'); dg3.addColorStop(0.5, 'rgba(34,38,42,0.52)'); dg3.addColorStop(1, 'rgba(120,120,116,0)');
        ctx.fillStyle = dg3; ctx.beginPath(); ctx.ellipse(ex, ey, fr * 0.4, fr * 0.28, s * 0.16, 0, Math.PI * 2); ctx.fill();
      });
      ctx.strokeStyle = 'rgba(36,26,28,0.85)'; ctx.lineWidth = fr * 0.045; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - fr * 0.28, cy + frh * 0.5); ctx.quadraticCurveTo(cx, cy + frh * 0.56, cx + fr * 0.29, cy + frh * 0.5); ctx.stroke();
    } else if (kind === 'splitFace') {
      [1, -1].forEach(function (sd) {
        ctx.save();
        ctx.beginPath(); ctx.rect(sd < 0 ? cx - fr * 2 : cx, cy - frh * 2, fr * 2, frh * 4); ctx.clip();
        ctx.translate(sd * fr * 0.14, sd < 0 ? -frh * 0.16 : frh * 0.2);
        jsSocket(sd < 0 ? eL : eR, eY, fr * 0.24, fr * 0.18, sd * 0.16);
        ctx.restore();
      });
      ctx.fillStyle = '#020304';
      ctx.beginPath(); ctx.moveTo(cx + fr * 0.02, cy - frh * 1.02); ctx.quadraticCurveTo(cx - fr * 0.42, cy, cx, cy + frh * 0.98); ctx.quadraticCurveTo(cx + fr * 0.42, cy, cx + fr * 0.02, cy - frh * 1.02); ctx.closePath(); ctx.fill();
      ctx.save();
      ctx.shadowColor = 'rgba(255,40,28,0.95)'; ctx.shadowBlur = 18;
      ctx.fillStyle = 'rgba(255,78,56,0.94)';
      ctx.beginPath(); ctx.arc(cx - fr * 0.08, cy - frh * 0.2, fr * 0.07, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + fr * 0.12, cy - frh * 0.14, fr * 0.06, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (kind === 'wet') {
      var ex3 = cx + fr * 0.12, ey3 = eY + fr * 0.04;
      ctx.fillStyle = 'rgba(3,4,6,0.94)'; ctx.beginPath(); ctx.ellipse(ex3, ey3, fr * 0.36, fr * 0.26, 0.08, 0, Math.PI * 2); ctx.fill();
      var sgw = ctx.createRadialGradient(ex3 - fr * 0.05, ey3 - fr * 0.04, 2, ex3, ey3, fr * 0.28);
      sgw.addColorStop(0, 'rgba(236,232,214,0.97)'); sgw.addColorStop(0.66, 'rgba(176,178,168,0.92)'); sgw.addColorStop(1, 'rgba(84,86,84,0.86)');
      ctx.fillStyle = sgw; ctx.beginPath(); ctx.ellipse(ex3, ey3, fr * 0.26, fr * 0.18, 0.08, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(3,4,6,0.98)'; ctx.beginPath(); ctx.arc(ex3 + fr * 0.05, ey3 - fr * 0.05, fr * 0.1, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'invert') {
      jsSocket(eL, eY, fr * 0.24, fr * 0.18, -0.14);
      jsSocket(eR, eY, fr * 0.24, fr * 0.18, 0.14);
      ctx.save();
      ctx.shadowColor = 'rgba(236,244,238,0.9)'; ctx.shadowBlur = 10;
      ctx.fillStyle = 'rgba(238,242,234,0.92)';
      ctx.beginPath(); ctx.arc(eL - fr * 0.05, eY + fr * 0.04, fr * 0.07, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(eR + fr * 0.04, eY - fr * 0.03, fr * 0.06, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(3,3,4,0.94)';
      ctx.beginPath(); ctx.ellipse(cx, cy + frh * 0.5, fr * 0.34, frh * 0.2, 0.02, 0, Math.PI * 2); ctx.fill();
    } else {
      jsSocket(eL, eY, fr * 0.26, fr * 0.19, -0.2);
      jsSocket(eR, eY - fr * 0.02, fr * 0.26, fr * 0.19, 0.2);
      ctx.save();
      ctx.shadowColor = 'rgba(238,234,220,0.9)'; ctx.shadowBlur = 8;
      ctx.fillStyle = 'rgba(236,232,216,0.86)';
      ctx.beginPath(); ctx.arc(eL + fr * 0.04, eY + fr * 0.02, fr * 0.045, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(2,3,5,0.9)';
      ctx.beginPath(); ctx.ellipse(cx, cy + frh * 0.46, fr * 0.14, frh * (0.1 + 0.08 * p), 0.03, 0, Math.PI * 2); ctx.fill();
    }
    ctx.filter = 'none';
    /* 젖은 머리카락 */
    var hn = kind === 'wet' ? 11 : 7;
    ctx.strokeStyle = darkK ? 'rgba(0,0,0,0.92)' : 'rgba(2,4,6,0.88)';
    ctx.lineWidth = kind === 'wet' ? 11 : 7; ctx.lineCap = 'round';
    for (var i = 0; i < hn; i++) {
      var hx = cx - fr * 0.95 + (i / (hn - 1)) * fr * 1.9;
      ctx.beginPath(); ctx.moveTo(hx, cy - frh * 1.25);
      ctx.quadraticCurveTo(hx + (i % 2 ? fr * 0.24 : -fr * 0.24), cy - frh * 0.1, hx + (i % 2 ? -fr * 0.15 : fr * 0.16), cy + frh * 1.18); ctx.stroke();
    }
    ctx.restore();
    /* 창백한 손가락 — 화면 아래 양옆에서 뻗어 나온다 */
    [-1, 1].forEach(function (side) {
      for (var f2 = 0; f2 < 3; f2++) {
        var fx = Wd * (0.5 + side * (0.34 + f2 * 0.07)), fy0 = Hd * 0.86, len = Hd * (0.2 + 0.05 * Math.sin(p * 6 + f2));
        ctx.save();
        ctx.translate(fx, fy0); ctx.rotate(side * (0.19 + f2 * 0.11));
        var fgd = ctx.createLinearGradient(0, 0, 0, -len);
        fgd.addColorStop(0, 'rgba(168,164,150,0.92)'); fgd.addColorStop(0.7, 'rgba(204,200,184,0.94)'); fgd.addColorStop(1, 'rgba(84,84,80,0.9)');
        ctx.fillStyle = fgd;
        ctx.beginPath(); ctx.ellipse(0, -len * 0.5, Wd * 0.036, len * 0.56, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(20,16,18,0.88)';
        ctx.beginPath(); ctx.ellipse(0, -len * 0.98, Wd * 0.026, len * 0.1, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    });
    /* 플래시·노이즈·스캔라인 */
    if (fl > 0.02) { ctx.fillStyle = 'rgba(255,236,226,' + (0.68 * fl).toFixed(3) + ')'; ctx.fillRect(0, 0, Wd, Hd); }
    /* RGB 글리치 가로 띠 */
    for (var rb = 0; rb < 4; rb++) {
      var ry = (0.15 + 0.2 * rb + 0.03 * Math.sin(t * 37 + rb)) * Hd;
      ctx.fillStyle = 'rgba(255,40,30,' + (0.20 + 0.18 * Math.sin(t * 61 + rb)).toFixed(3) + ')';
      ctx.fillRect(0, ry, Wd, 2 + hash(rb + Math.floor(t * 30)) * 5);
    }
    for (var n = 0; n < 14; n++) {
      var ny = hash(n + Math.floor(t * 50)) * Hd;
      var nh = 2 + hash(n * 3.1 + Math.floor(t * 40)) * 22;
      ctx.fillStyle = 'rgba(0,0,0,' + (0.25 + hash(n * 5) * 0.35).toFixed(2) + ')';
      ctx.fillRect(0, ny, Wd, nh);
    }
    /* 노이즈 TV */
    var gp = grainPattern(ctx);
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.25 * Math.sin(t * 60);
    ctx.translate(Math.random() * 30 - 15, Math.random() * 30 - 15);
    ctx.fillStyle = gp; ctx.scale(3, 3); ctx.fillRect(-20, -20, Wd, Hd); ctx.restore();
    /* 붉은 비네트 */
    var vg = ctx.createRadialGradient(Wd / 2, Hd / 2, Wd * 0.2, Wd / 2, Hd / 2, Hd * 0.62);
    vg.addColorStop(0, 'rgba(120,10,8,0)'); vg.addColorStop(1, 'rgba(150,10,8,0.72)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, Wd, Hd);
    ctx.restore();
  }

  /* =====================================================================
     v4: 앞유리 와이퍼 — 실제로 왔다 갔다 하며 빗물을 쓸어낸다
     스윕 시작 순간에 게임 루프가 SFX.wiper('out'|'back') 를 호출해 '스윽— 찍찍' 과 1:1 싱크
     ===================================================================== */
  function drawWipers(ctx, Wd, L, v, t) {
    var dash = L.dashTop;
    var wp = v.wiper || { a: 0, moving: false, dir: 0 };
    var a = Math.max(0, Math.min(1, wp.a || 0));
    ctx.save();
    /* 앞유리 영역만 (앞문·사이드미러 위로 넘어가지 않게) */
    ctx.beginPath(); ctx.rect(0, 44, 262, dash - 30); ctx.clip();
    /* 스윕 중 쓸려 내려간 자리 — 옅은 물막 */
    if (wp.moving) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      var trail = ctx.createLinearGradient(0, dash - 30, 0, 330);
      trail.addColorStop(0, 'rgba(170,205,215,' + (0.055 * (0.4 + 0.6 * a)).toFixed(3) + ')');
      trail.addColorStop(1, 'rgba(170,205,215,0)');
      ctx.fillStyle = trail; ctx.fillRect(6, 330, 254, dash - 360);
      ctx.restore();
    }
    var parked = -1.22;
    function oneWiper(px, py, len, sweep, scale) {
      var ang = parked + a * sweep;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      /* 암(금속) — 가늘고 어둡게 */
      var armG = ctx.createLinearGradient(0, -3, 0, 3);
      armG.addColorStop(0, '#1c2329'); armG.addColorStop(0.5, '#070a0d'); armG.addColorStop(1, '#12181d');
      ctx.fillStyle = armG;
      ctx.beginPath(); ctx.moveTo(0, -3.2 * scale); ctx.lineTo(len * 0.98, -1.6 * scale); ctx.lineTo(len * 0.98, 1.6 * scale); ctx.lineTo(0, 3.2 * scale); ctx.closePath(); ctx.fill();
      /* 블레이드(고무) */
      ctx.strokeStyle = '#03060a'; ctx.lineWidth = 5.4 * scale; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(len * 0.16, 0); ctx.lineTo(len, 0); ctx.stroke();
      ctx.strokeStyle = 'rgba(150,180,192,' + (wp.moving ? 0.34 : 0.2).toFixed(3) + ')'; ctx.lineWidth = 1.2 * scale;
      ctx.beginPath(); ctx.moveTo(len * 0.2, -2.2 * scale); ctx.lineTo(len * 0.97, -2.2 * scale); ctx.stroke();
      /* 블레이드에 맺힌 물방울 (스윕 중 반짝) */
      if (wp.moving) {
        ctx.fillStyle = 'rgba(196,228,236,0.34)';
        for (var d = 0; d < 4; d++) { var dx = len * (0.3 + d * 0.18); ctx.beginPath(); ctx.arc(dx, 1.8, 1.3, 0, Math.PI * 2); ctx.fill(); }
      }
      /* 피벗 너트 */
      ctx.fillStyle = '#0a0e12'; ctx.beginPath(); ctx.arc(0, 0, 6.2 * scale, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(140,165,178,0.28)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, 6.2 * scale, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    oneWiper(38, dash + 8, 176, 0.74, 1.0);
    oneWiper(148, dash + 8, 126, 0.62, 0.92);
    ctx.restore();
  }

  function render(ctx, Wd, Hd, v, t) {
    var L = layout(Wd, Hd);
    ctx.clearRect(0, 0, Wd, Hd);
    /* 미세한 카메라 흔들림 */
    ctx.save();
    if (v.shake) { ctx.translate(Math.sin(t * 71) * v.shake * 3, Math.cos(t * 63) * v.shake * 2.2); }

    /* 1. 앞유리 밖 야간 국도 */
    drawEnvironment(ctx, Wd, Hd, v, t);

    /* 1b. 열린 문의 실내등이 밖으로 새어 나와 문 앞·도로를 비춘다 */
    if ((v.doorAmt || 0) > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      var spill = ctx.createRadialGradient(L.door.x + L.door.w * 0.42, L.door.y + L.door.h * 0.74, 6, L.door.x + L.door.w * 0.42, L.door.y + L.door.h * 0.74, 220);
      spill.addColorStop(0, 'rgba(255,216,154,' + (0.36 * v.doorAmt).toFixed(3) + ')');
      spill.addColorStop(0.55, 'rgba(255,196,120,' + (0.13 * v.doorAmt).toFixed(3) + ')');
      spill.addColorStop(1, 'rgba(255,196,120,0)');
      ctx.fillStyle = spill; ctx.fillRect(0, 300, Wd, 330);
      ctx.restore();
    }

    /* 2. 앞유리 너머로 걸어오는 승객 (원경 → 중경, p<0.78) — v4: 먼 안개 도로에서 작게 시작해 점점 커진다 */
    var dash = L.dashTop;
    (v.candidates || []).forEach(function (c) {
      if (c.p < 0.012 || c.p >= 0.78) return;
      if (c.state === 'done') return;
      var p = c.p;
      var a = (c.alpha == null ? 1 : c.alpha);
      if (c.state === 'blocked') a *= Math.max(0, 1 - (c.fade || 0) * 1.3);
      if (a <= 0.02) return;
      /* v5: 정류장 노면 위를 실제로 걸어 버스 오른쪽 탑승문 발판으로 — 발바닥(baseY)은 항상 대시보드 위
         보이는 노면에 머물고, x는 도로 경계 안으로 클램핑된다 (짧은 화면 높이에서도 대시보드 뒤로 꺼지지 않음) */
      var kk = Math.min(1, p / 0.78);
      var lane = (c.lane || 0);
      var walkEndX = L.door.x - 14;
      var walkEndY = dash - 8;
      var hEnd = Math.max(74, 0.88 * (L.door.h - 8) * 0.94);
      /* v5: 지평선을 화면 높이에 맞춰 고정 (drawEnvironment 와 같은 값) */
      var hzWalk = Math.min(352, dash - 112);
      var startY = hzWalk + 32;
      var baseY = startY + Math.max(40, walkEndY - startY) * Math.pow(kk, 1.42);
      var hgt = 36 + (hEnd - 36) * Math.pow(kk, 1.22);
      if (c.jolt > 0) hgt *= 1 + 0.18 * Math.sin(Math.min(1, c.jolt / 0.45) * Math.PI);
      var x = 205 + (walkEndX - 205) * Math.pow(kk, 1.12) + lane * hgt * 0.30;
      /* 도로 왼쪽/오른쪽 경계 안으로 클램핑 (앞유리 밖·허공으로 벗어나지 않게) */
      var rl = 196 + (baseY - hzWalk) * (-286) / Math.max(1, Hd - hzWalk);
      var rr2 = 214 + (baseY - hzWalk) * (L.door.x + L.door.w * 0.62 - 214) / Math.max(1, dash + 34 - hzWalk);
      x = Math.max(rl + hgt * 0.12, Math.min(Math.min(rr2, L.door.x - 4) - hgt * 0.10, x));
      /* 괴물 뒤 헤드라이트 역광 번짐 */
      if (c.isMonster) {
        var bg2 = ctx.createRadialGradient(x, baseY - hgt * 0.5, 2, x, baseY - hgt * 0.5, hgt * 0.8);
        bg2.addColorStop(0, 'rgba(186,214,255,' + (0.20 * a).toFixed(3) + ')');
        bg2.addColorStop(0.45, 'rgba(255,74,54,' + (0.13 * a).toFixed(3) + ')');
        bg2.addColorStop(1, 'rgba(255,80,60,0)');
        ctx.fillStyle = bg2; ctx.beginPath(); ctx.ellipse(x, baseY - hgt * 0.5, hgt * 0.6, hgt * 0.8, 0, 0, Math.PI * 2); ctx.fill();
      }
      /* 젖은 노면 발밑 접지 그림자 — 부드러운 타원 그림자 + 짙은 접지점 */
      ctx.save();
      var srxFront = hgt * (c.isMonster ? 0.35 : 0.27) + 3;
      var sryFront = Math.max(1.6, hgt * (c.isMonster ? 0.090 : 0.060));
      var shf = ctx.createRadialGradient(x, baseY + 1, 0.5, x, baseY + 1, srxFront);
      shf.addColorStop(0, 'rgba(1,4,6,' + (0.84 * a).toFixed(3) + ')');
      shf.addColorStop(0.52, 'rgba(2,6,9,' + (0.46 * a).toFixed(3) + ')');
      shf.addColorStop(1, 'rgba(2,6,9,0)');
      ctx.fillStyle = shf; ctx.beginPath(); ctx.ellipse(x, baseY + 1, srxFront, sryFront, 0, 0, Math.PI * 2); ctx.fill();
      if (c.isMonster) {
        ctx.fillStyle = 'rgba(1,3,5,' + (0.72 * a).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(x - hgt * 0.18, baseY + 2, hgt * 0.28, sryFront * 0.85, -0.05, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(1,3,5,' + (0.74 * a).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(x, baseY + 1.2, Math.max(2.2, hgt * 0.105), Math.max(1.1, hgt * 0.026), 0, 0, Math.PI * 2); ctx.fill();
      var sh = ctx.createLinearGradient(0, baseY, 0, baseY + hgt * 0.34);
      sh.addColorStop(0, 'rgba(2,4,6,0.36)'); sh.addColorStop(1, 'rgba(2,4,6,0)');
      ctx.fillStyle = sh; ctx.fillRect(x - hgt * 0.1, baseY, hgt * 0.2, hgt * 0.34);
      ctx.restore();
      var fadeNear = p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.06) : 1;
      drawCandFigure(ctx, c, x, baseY, hgt, {
        rim: c.isMonster ? 'headlight' : 'warm', rimWarm: 'warm', alpha: a * fadeNear, walk: c.walk || 0, time: t,
        rimAlpha: c.isMonster ? 1.35 : 1.0, base: c.base || null, lean: c.lean || 0, art: c.frontArt,
        bob: c.walk ? Math.abs(Math.sin(c.walk)) * 1.5 : 0
      });
      /* 먼 안개 가림 — 원경 괴물은 안개 속에 반쯤 덮여 있다 */
      if (p < 0.36) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.9, (0.36 - p) * 1.9);
        var fgm = ctx.createRadialGradient(x, baseY - hgt * 0.45, 4, x, baseY - hgt * 0.45, hgt * 0.8);
        fgm.addColorStop(0, 'rgba(128,158,168,0.52)'); fgm.addColorStop(1, 'rgba(128,158,168,0)');
        ctx.fillStyle = fgm; ctx.beginPath(); ctx.ellipse(x, baseY - hgt * 0.45, hgt * 0.8, hgt * 0.85, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    });

    /* 3. 비 · 앞유리 물방울 */
    drawRain(ctx, Wd, Hd, t, v.driving ? 1.2 : 1);

    /* 4. 앞유리 프레임 · 와이퍼 · 대시보드 */
    /* 상단 지붕 틀 */
    var roof = ctx.createLinearGradient(0, 0, 0, 52);
    roof.addColorStop(0, '#05070a'); roof.addColorStop(1, 'rgba(5,7,10,0)');
    ctx.fillStyle = roof; ctx.fillRect(0, 0, Wd, 52);
    /* 왼쪽 A필러 */
    var pil = ctx.createLinearGradient(0, 0, 26, 0);
    pil.addColorStop(0, '#04060a'); pil.addColorStop(1, 'rgba(4,6,10,0)');
    ctx.fillStyle = pil; ctx.beginPath(); ctx.moveTo(0, 40); ctx.lineTo(26, 40); ctx.lineTo(12, dash); ctx.lineTo(0, dash); ctx.closePath(); ctx.fill();
    /* 대시보드 */
    var db = ctx.createLinearGradient(0, dash - 8, 0, dash + 60);
    db.addColorStop(0, '#0a0e12'); db.addColorStop(0.4, '#12171c'); db.addColorStop(1, '#070a0d');
    ctx.fillStyle = db;
    ctx.beginPath(); ctx.moveTo(0, dash);
    ctx.quadraticCurveTo(Wd * 0.34, dash - 12, Wd * 0.62, dash - 4);
    ctx.lineTo(Wd, dash + 2); ctx.lineTo(Wd, Hd); ctx.lineTo(0, Hd); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(140,165,178,0.12)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, dash); ctx.quadraticCurveTo(Wd * 0.34, dash - 12, Wd * 0.62, dash - 4); ctx.lineTo(Wd, dash + 2); ctx.stroke();
    /* v4: 앞유리 와이퍼 — 실제로 왔다 갔다 하며 빗물을 쓸어낸다 (소리는 게임 루프에서 1:1 싱크) */
    drawWipers(ctx, Wd, L, v, t);

    /* 5. 룸미러 (이미 탄 승객) */
    drawRoomMirror(ctx, Wd, Hd, L, v, t);

    /* 6. 오른쪽 접이식 앞문 + 문 앞 승객 */
    drawDoor(ctx, Wd, Hd, L, v, t);

    /* 7. 사이드미러 (다가오는 승객) */
    drawSideMirror(ctx, Wd, Hd, L, v, t);

    /* 8. 교통카드 단말기 */
    drawTerminal(ctx, Wd, Hd, L, v, t);

    /* 9. 점프스케어 */
    if (v.jumpscare) drawJumpscare(ctx, Wd, Hd, v.jumpscare.kind, v.jumpscare.p, t);

    /* 9b. v3 공포 연출 — 심장 박동 테두리 펄스 · 강한 붉은 비네팅 */
    var fx = v.fx || {};
    if (!v.jumpscare && ((fx.heart || 0) > 0.01 || (fx.red || 0) > 0.01)) {
      var pl = Math.min(1, Math.max(0, fx.heart || 0));
      var red = Math.min(1, fx.red || 0);
      var hv = ctx.createRadialGradient(Wd / 2, Hd * 0.48, Math.min(Wd, Hd) * 0.22, Wd / 2, Hd * 0.5, Hd * 0.72);
      hv.addColorStop(0, 'rgba(120,0,0,0)');
      hv.addColorStop(0.68, 'rgba(150,10,8,' + (red * 0.16 + pl * 0.12).toFixed(3) + ')');
      hv.addColorStop(1, 'rgba(190,12,8,' + Math.min(0.85, red * 0.55 + pl * 0.45).toFixed(3) + ')');
      ctx.fillStyle = hv; ctx.fillRect(0, 0, Wd, Hd);
      ctx.save();
      ctx.globalAlpha = Math.min(1, red * 0.45 + pl * 0.62);
      ctx.strokeStyle = 'rgba(255,46,32,0.92)';
      ctx.lineWidth = 6 + pl * 16;
      ctx.shadowColor = 'rgba(255,40,28,0.9)'; ctx.shadowBlur = 22 + pl * 30;
      ctx.strokeRect(3, 3, Wd - 6, Hd - 6);
      ctx.restore();
    }

    /* 10. 비네트 · 필름 그레인 */
    if (!v.jumpscare) {
      var vg = ctx.createRadialGradient(Wd / 2, Hd * 0.48, Wd * 0.30, Wd / 2, Hd * 0.5, Hd * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(0.72, 'rgba(0,0,0,0.30)'); vg.addColorStop(1, 'rgba(0,0,0,0.70)');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, Wd, Hd);
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.globalCompositeOperation = 'overlay';
      var gp = grainPattern(ctx);
      ctx.fillStyle = gp;
      ctx.translate(-Math.random() * 96, -Math.random() * 96);
      ctx.fillRect(0, 0, Wd + 96, Hd + 96);
      ctx.restore();
    }

    /* 11. v3 글리치 주사선·RGB 분리 (돌변·위협 순간) */
    if (!v.jumpscare && (fx.glitch || 0) > 0.08) {
      var gl = Math.min(1, fx.glitch);
      for (var s = 0; s < 6; s++) {
        var sy = (hash(s + Math.floor(t * 37)) * 0.8 + 0.1) * Hd;
        var sh2 = 2 + hash(s * 3.3 + Math.floor(t * 29)) * 12;
        var dx = (hash(s * 7.1 + Math.floor(t * 41)) - 0.5) * 30 * gl;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = 'rgba(255,30,30,' + (0.18 * gl).toFixed(3) + ')'; ctx.fillRect(dx, sy, Wd, sh2);
        ctx.fillStyle = 'rgba(40,200,255,' + (0.15 * gl).toFixed(3) + ')'; ctx.fillRect(-dx, sy + sh2 * 0.6, Wd, sh2 * 0.7);
        ctx.restore();
      }
      ctx.fillStyle = 'rgba(0,0,0,' + (0.24 * gl).toFixed(3) + ')';
      for (var ly = 0; ly < Hd; ly += 4) ctx.fillRect(0, ly, Wd, 1);
    }

    /* 12. v3 암전 깜빡임 → 번개/섬광 플래시 (가장 위) */
    if (!v.jumpscare) {
      if ((fx.dark || 0) > 0.01) {
        var dk = Math.min(1, fx.dark);
        var flick = (Math.floor(t * 46) % 2 === 0) ? 1 : 0.68;
        ctx.fillStyle = 'rgba(0,0,0,' + Math.min(0.96, dk * 1.05 * flick).toFixed(3) + ')';
        ctx.fillRect(0, 0, Wd, Hd);
      }
      if ((fx.flash || 0) > 0.01) {
        ctx.fillStyle = 'rgba(' + (fx.flashCol || '235,240,255') + ',' + Math.min(0.9, fx.flash * 0.85).toFixed(3) + ')';
        ctx.fillRect(0, 0, Wd, Hd);
      }
    }
    ctx.restore();
  }

  /* 타이틀 배경 (안개 낀 빈 정류장 + 가로등) */
  function renderTitle(ctx, Wd, Hd, t) {
    ctx.clearRect(0, 0, Wd, Hd);
    var v = { driving: false, driving2: false, lamp: 0.86 + 0.14 * Math.sin(t * 2.1) * (hash(Math.floor(t * 3.7)) > 0.82 ? 0.25 : 1), stopName: '구봉교', roadScroll: 0, candidates: [], boarded: [], cabin: {}, doorAmt: 0, terminal: { line1: '', state: 'idle' } };
    drawEnvironment(ctx, Wd, Hd, v, t);
    drawRain(ctx, Wd, Hd, t, 1);
    /* 멀리 가로등 아래 서 있는 형체 하나 (아주 작게) */
    drawFigure(ctx, 'redEyes', 140, 486, 46, { rim: 'red', alpha: 0.55, rimAlpha: 0.6 });
    /* v3: 이따금 번개가 국도를 비춘다 */
    var lt = t % 6.7;
    if (lt < 0.16) {
      var la = lt < 0.05 ? 0.55 : lt < 0.1 ? 0.12 : 0.4;
      ctx.fillStyle = 'rgba(190,215,235,' + (la * (1 - lt / 0.16)).toFixed(3) + ')';
      ctx.fillRect(0, 0, Wd, Hd);
    }
    var vg = ctx.createRadialGradient(Wd / 2, Hd * 0.42, Wd * 0.2, Wd / 2, Hd * 0.5, Hd * 0.78);
    vg.addColorStop(0, 'rgba(2,4,6,0.10)'); vg.addColorStop(0.6, 'rgba(2,4,6,0.52)'); vg.addColorStop(1, 'rgba(2,4,6,0.86)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, Wd, Hd);
    ctx.save();
    ctx.globalAlpha = 0.4; ctx.globalCompositeOperation = 'overlay';
    var gp = grainPattern(ctx); ctx.fillStyle = gp; ctx.translate(-Math.random() * 96, -Math.random() * 96);
    ctx.fillRect(0, 0, Wd + 96, Hd + 96);
    ctx.restore();
  }

  /* =====================================================================
     PNG 교체(asset-manifest) 로더
     ===================================================================== */
  function loadManifest() {
    fetch('assets/asset-manifest.json?v=' + (window.BUS_DATA ? BUS_DATA.version : '1'))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (m) {
        if (!m || !m.enabled) return;
        var all = [];
        if (m.bg && m.bg.file) all.push({ key: 'bg', file: m.bg.file });
        (m.figures || []).forEach(function (f) { all.push({ key: f.id, file: f.file }); });
        all.forEach(function (it) {
          var im = new Image();
          im.onload = function () {
            im.ok = true;
            if (it.key === 'bg') bgImg = im; else imgs[it.key] = im;
          };
          im.src = it.file;
        });
      }).catch(function () {});
  }

  return {
    layout: layout, render: render, renderTitle: renderTitle,
    drawFigure: drawFigure, drawWindowFace: drawWindowFace,
    drawJumpscare: drawJumpscare, loadManifest: loadManifest
  };
})();
