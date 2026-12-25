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
    return {
      W: W, H: H,
      room: { x: 97, y: 50, w: 196, h: 84 },
      side: { x: 246, y: 152, w: 142, h: 216 },
      sign: { x: 262, y: 372, w: 126, h: 24 },
      door: { x: 258, y: 400, w: 132, h: 210 },
      dashTop: dash,
      term: { x: 12, y: dash + 8, w: 136, h: 78 }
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
     인체 실루엣 — 100단위(키 100) 좌표계. 발바닥이 (0,0).
     kind: 정상 8종 + 이상현상 8종
     ===================================================================== */
  function paintFigure(ctx, kind, opt) {
    var ghost = !!opt.ghost;
    var walk = opt.walk || 0;
    var rimKind = opt.rim || 'warm';
    var rimA = (opt.rimAlpha == null ? 1 : opt.rimAlpha) * (ghost ? 0.3 : 1);
    var dark = (kind === 'redEyes' || kind === 'blackChaser');
    var female = (kind === 'nurse' || kind === 'ajumma' || kind === 'student');
    var pad = (kind === 'ajumma' || kind === 'worker') ? 1.5 : 0;

    /* ---- 색 ---- */
    var fillTop = '#05080c', fillMid = '#0a1015', fillBot = '#030507';
    if (kind === 'wet') { fillTop = '#081214'; fillMid = '#102024'; fillBot = '#050a0c'; }
    if (kind === 'raincoat') { fillTop = '#12120a'; fillMid = '#1f1d0f'; fillBot = '#090905'; }
    if (kind === 'worker') { fillTop = '#080d11'; fillMid = '#101920'; fillBot = '#04070a'; }
    if (dark) { fillTop = '#010203'; fillMid = '#020304'; fillBot = '#000000'; }
    var fill = ctx.createLinearGradient(0, -108, 0, 4);
    fill.addColorStop(0, fillTop); fill.addColorStop(0.55, fillMid); fill.addColorStop(1, fillBot);
    var limbFill = dark ? '#010203' : fillMid;

    var rimRGB = rimKind === 'cold' ? '128,186,212' : rimKind === 'red' ? '255,92,66' : rimKind === 'dim' ? '168,166,150' : '255,172,86';
    /* 림 라이트는 왼쪽 가장자리에만 가늘게 — 외곽선(만화 느낌) 방지 */
    var rimGrad = ctx.createLinearGradient(-17, 0, 10, 0);
    rimGrad.addColorStop(0, 'rgba(' + rimRGB + ',' + (0.50 * rimA).toFixed(3) + ')');
    rimGrad.addColorStop(0.09, 'rgba(' + rimRGB + ',' + (0.26 * rimA).toFixed(3) + ')');
    rimGrad.addColorStop(0.22, 'rgba(' + rimRGB + ',' + (0.045 * rimA).toFixed(3) + ')');
    rimGrad.addColorStop(0.34, 'rgba(' + rimRGB + ',0)');

    var parts = [], limbs = [], backParts = [], frontOverlays = [];

    var sw = (female ? 12.2 : 13.8) + pad;
    var waist = (female ? 9.3 : 10.2) + pad * 0.8;

    /* 보폭 */
    var sw1 = Math.sin(walk) * 2.0, sw2 = Math.sin(walk + Math.PI) * 2.0;
    var bob = Math.abs(Math.sin(walk)) * 0.5;

    /* ---------- 몸 뒤 소품 ---------- */
    if (kind === 'student' || kind === 'rider') {
      var bp = new Path2D();
      var bx1 = kind === 'rider' ? -13.5 : -11, bx2 = kind === 'rider' ? 13 : 11;
      var by1 = kind === 'rider' ? -79 : -80, by2 = kind === 'rider' ? -47 : -55;
      bp.moveTo(bx1 + 3.4, by1); bp.quadraticCurveTo(bx1, by1, bx1, by1 + 4.4);
      bp.lineTo(bx1, by2 - 3.4); bp.quadraticCurveTo(bx1, by2, bx1 + 3.4, by2);
      bp.lineTo(bx2 - 3.4, by2); bp.quadraticCurveTo(bx2, by2, bx2, by2 - 3.4);
      bp.lineTo(bx2, by1 + 4.4); bp.quadraticCurveTo(bx2, by1, bx2 - 3.4, by1);
      bp.closePath();
      backParts.push(bp);
    }
    if (kind === 'grandma') {
      backParts.push(ellPath(-9, -67, 8.8, 10));
      backParts.push(ellPath(-11.5, -56, 5.6, 4.8));
    }
    if (kind === 'raincoat') {
      /* 펼친 우산 */
      var um = new Path2D();
      um.moveTo(-17, -110); um.quadraticCurveTo(-15, -129, 6, -131);
      um.quadraticCurveTo(28, -129, 33, -108);
      um.quadraticCurveTo(23, -112.5, 14, -109);
      um.quadraticCurveTo(6, -113.5, -2, -109);
      um.quadraticCurveTo(-9, -113.5, -17, -110);
      um.closePath();
      backParts.push(um);
      limbs.push({ d: 'M 12,-47 L 13.4,-76 L 6.5,-128', w: 1.2, color: '#07090c' });
    }
    if (kind === 'bentNeck') {
      var hair = new Path2D();
      hair.moveTo(8.4, -84.4); hair.quadraticCurveTo(6.2, -68, 8.0, -48);
      hair.quadraticCurveTo(11, -64, 12.2, -78); hair.quadraticCurveTo(13.4, -64, 13.0, -47);
      hair.quadraticCurveTo(16.4, -63, 16.8, -76); hair.quadraticCurveTo(18.6, -66, 18.2, -50);
      hair.quadraticCurveTo(21.4, -64, 20.6, -78); hair.closePath();
      backParts.push(hair);
    }
    if (kind === 'wet') {
      var wh = new Path2D();
      wh.moveTo(-5.8, -97); wh.quadraticCurveTo(-7.8, -78, -5.2, -63);
      wh.quadraticCurveTo(-2.2, -79, -1.2, -90); wh.quadraticCurveTo(1, -75, 2, -61);
      wh.quadraticCurveTo(5.2, -77, 5.2, -92); wh.quadraticCurveTo(7.2, -80, 8.2, -65);
      wh.quadraticCurveTo(9.4, -84, 6.4, -98); wh.closePath();
      backParts.push(wh);
    }
    if (kind === 'noFace') {
      limbs.push({ d: 'M -4,-97 Q -7.2,-86 -5,-75', w: 1.5, color: '#05080b' });
      limbs.push({ d: 'M 4.2,-97 Q 7.2,-86 5.6,-77', w: 1.3, color: '#05080b' });
    }
    /* 긴 머리 (여성 정상 승객 등) */
    if (kind === 'nurse' || kind === 'ajumma' || kind === 'student' || kind === 'grandma') {
      var hl = new Path2D();
      hl.moveTo(-5.6, -95); hl.quadraticCurveTo(-7.2, -86, -5.8, -79);
      hl.lineTo(5.8, -79); hl.quadraticCurveTo(7.2, -86, 5.6, -95); hl.closePath();
      backParts.push(hl);
    }

    /* ---------- 머리 · 목 ---------- */
    if (kind === 'longNeck') {
      parts.push(polyPath([[-2.7, -86], [2.7, -86], [3.9, -112], [-1.7, -115]]));
      ctx.save(); ctx.translate(1.2, -122); ctx.rotate(0.20);
      parts.push(ellPath(0, 0, 4.9, 6.6));
      ctx.restore();
      frontOverlays.push({ fn: function () {
        var g = ctx.createRadialGradient(1.6, -121.5, 0.4, 1.6, -121.5, 5.2);
        g.addColorStop(0, 'rgba(176,176,164,0.25)'); g.addColorStop(1, 'rgba(176,176,164,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(1.6, -121.5, 4.5, 5.9, 0.2, 0, Math.PI * 2); ctx.fill();
      }});
    } else if (kind === 'bentNeck') {
      /* 목이 어깨 바깥으로 꺾여 머리가 옆으로 매달린 형체 */
      parts.push(polyPath([[-2.4, -85.4], [2.4, -85.4], [11.4, -80.6], [10.4, -77.6], [0, -81]]));
      ctx.save(); ctx.translate(12.6, -79.4); ctx.rotate(1.50);
      parts.push(ellPath(0, 0, 5.0, 6.6));
      var bg2 = ctx.createRadialGradient(0.4, -0.6, 0.3, 0, 0, 4.8);
      bg2.addColorStop(0, 'rgba(168,170,158,0.28)'); bg2.addColorStop(1, 'rgba(168,170,158,0)');
      ctx.fillStyle = bg2; ctx.beginPath(); ctx.ellipse(0, -0.4, 4.2, 5.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (kind === 'redEyes' || kind === 'blackChaser') {
      parts.push(ellPath(0, -92.4, 5.0, 6.7));
      parts.push(polyPath([[-2.3, -87], [2.3, -87], [3.0, -81.5], [-3.0, -81.5]]));
    } else {
      if (kind === 'rider') {
        parts.push(ellPath(0, -93.2, 6.4, 7.3));
        parts.push(polyPath([[-5.8, -92.5], [6.6, -93.4], [5.6, -89.2], [-5, -88.6]]));
      } else if (kind === 'raincoat') {
        parts.push(ellPath(0, -92.4, 6.0, 7.4));
        parts.push(polyPath([[-2.6, -86.4], [2.6, -86.4], [3.2, -81.5], [-3.2, -81.5]]));
      } else {
        /* 머리카락 덩어리 + 얼굴 */
        parts.push(ellPath(-0.3, -93.2, 5.7, 7.3));
        parts.push(ellPath(0, -91.8, 4.8, 6.2));
        parts.push(polyPath([[-2.4, -87], [2.4, -87], [3.0, -81.5], [-3.0, -81.5]]));
      }
      if (kind === 'grandma') {
        backParts.push(ellPath(0, -93.4, 6.8, 7.4));
        backParts.push(polyPath([[-6.8, -89], [6.8, -89], [4.6, -82], [-4.6, -82]]));
      }
      if (kind === 'student') backParts.push(ellPath(0, -92.8, 7.2, 8.1));
      if (kind === 'worker') parts.push(polyPath([[-6.4, -96], [-4.8, -101.8], [0, -103.4], [5, -101.8], [6.4, -96], [8.2, -95.2], [-8.2, -95.2]]));
      if (kind === 'nurse') parts.push(polyPath([[-3.7, -99.8], [3.9, -99.8], [2.9, -103.6], [-2.7, -103.6]]));

      if (kind === 'noFace') {
        frontOverlays.push({ fn: function () {
          var g = ctx.createRadialGradient(0.4, -92, 0.4, 0, -92, 5.4);
          g.addColorStop(0, 'rgba(168,172,164,0.34)'); g.addColorStop(0.55, 'rgba(140,148,142,0.20)'); g.addColorStop(1, 'rgba(120,130,126,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, -92.2, 4.8, 6.2, 0.08, 0, Math.PI * 2); ctx.fill();
        }});
      } else if (kind === 'wet') {
        frontOverlays.push({ fn: function () {
          var g = ctx.createRadialGradient(0, -91.5, 0.3, 0, -91.5, 4.8);
          g.addColorStop(0, 'rgba(150,168,160,0.20)'); g.addColorStop(1, 'rgba(150,168,160,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, -91.5, 4.2, 5.7, 0, 0, Math.PI * 2); ctx.fill();
        }});
      } else {
        /* 일반인: 아주 희미한 얼굴 윤곽만 */
        frontOverlays.push({ fn: function () {
          var g = ctx.createRadialGradient(-0.4, -91.5, 0.3, 0, -91.5, 4.0);
          g.addColorStop(0, 'rgba(150,148,132,0.10)'); g.addColorStop(1, 'rgba(150,148,132,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, -91.5, 3.4, 4.8, 0, 0, Math.PI * 2); ctx.fill();
        }});
      }
      if (kind === 'office') {
        frontOverlays.push({ fn: function () {
          ctx.fillStyle = 'rgba(66,24,20,0.42)';
          ctx.beginPath(); ctx.moveTo(-1.2, -82); ctx.lineTo(1.4, -82); ctx.lineTo(2.0, -65); ctx.lineTo(0.2, -61.5); ctx.lineTo(-1.6, -66); ctx.closePath(); ctx.fill();
        }});
      }
      if (kind === 'worker') {
        frontOverlays.push({ fn: function () {
          ctx.fillStyle = 'rgba(160,178,150,0.16)';
          ctx.fillRect(-8.4, -70, 16.8, 1.7); ctx.fillRect(-8.8, -60, 17.6, 1.7);
        }});
      }
      if (kind === 'student') {
        frontOverlays.push({ fn: function () {
          ctx.strokeStyle = 'rgba(120,140,150,0.26)'; ctx.lineWidth = 0.7;
          ctx.beginPath(); ctx.moveTo(-5, -85); ctx.quadraticCurveTo(-6, -74, -3.6, -62); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(5, -85); ctx.quadraticCurveTo(6, -74, 3.8, -62); ctx.stroke();
        }});
      }
    }

    /* ---------- 몸통 (+ 긴 외투는 한 덩어리로) ---------- */
    if (kind === 'bentNeck' || kind === 'longNeck' || kind === 'noFace' || kind === 'redEyes' || kind === 'wet') {
      sw = Math.min(sw, 12.2); waist = Math.min(waist, 9.0);
    }
    if (kind === 'blackChaser') { sw = 11.6; waist = 7.8; }
    var coatKinds = { raincoat: -28, office: -42, nurse: -39, wet: -40, bentNeck: -38, noFace: -42, redEyes: -36, longNeck: -38, blackChaser: -34 };
    var cb = coatKinds[kind];
    var torso = new Path2D();
    torso.moveTo(-sw, -82.4);
    torso.bezierCurveTo(-sw - 1.2, -75, -sw + 0.2, -66, -waist, -58);
    if (cb != null) {
      var flare = kind === 'raincoat' ? 3.2 : 1.8;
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
    parts.push(torso);

    /* ---------- 다리 ---------- */
    function legPath(side, swx) {
      var hxo = 8.9 + pad * 0.3, hxi = 1.1;
      var hx = side * hxo, hi = side * hxi;
      var ko = side * (7.0 + pad * 0.2) + swx * 0.35, ki = side * 2.2 + swx * 0.35;
      var ao = side * 5.6 + swx, ai = side * 2.2 + swx;
      return polyPath([[hx, -48], [hi, -48], [ki, -27], [ai, -3], [ao, -3], [ko, -27]]);
    }
    parts.push(legPath(-1, sw1));
    parts.push(legPath(1, sw2));
    parts.push(ellPath(-4.1 + sw1, -1.5, 3.5, 1.6));
    parts.push(ellPath(4.1 + sw2, -1.5, 3.5, 1.6));

    /* ---------- 팔 ---------- */
    var longArms = (kind === 'longArms' || kind === 'blackChaser');
    var armW = 4.2;
    function arm(side, pts, w) {
      var p = new Path2D();
      p.moveTo(pts[0][0] * side, pts[0][1]);
      for (var i = 1; i < pts.length; i++) p.lineTo(pts[i][0] * side, pts[i][1]);
      limbs.push({ path: p, w: w || armW, hand: pts[pts.length - 1] });
    }
    if (longArms) {
      var reach = kind === 'blackChaser' ? -14 : -18;
      arm(-1, [[sw - 1.2, -80], [sw + 2.0, -58], [sw + 1.6, -38], [sw + 0.8, reach]]);
      arm(1, [[sw - 1.2, -80], [sw + 1.8, -58], [sw + 1.4, -37], [sw + 0.4, reach + 1]]);
      limbs.push({ d: 'M -' + (sw + 0.8) + ',' + reach + ' l -0.6,-6 M -' + (sw + 0.4) + ',' + reach + ' l 0.8,-6.5 M -' + (sw + 1.6) + ',' + reach + ' l -1.8,-5.4', w: 1.0, color: null });
      limbs.push({ d: 'M ' + (sw + 0.4) + ',' + (reach + 1) + ' l 0.6,-6 M ' + (sw + 0.6) + ',' + (reach + 1) + ' l -0.8,-6.4 M ' + (sw + 1.4) + ',' + (reach + 1) + ' l 1.8,-5.2', w: 1.0, color: null });
    } else {
      var aw = Math.sin(walk) * 1.3;
      arm(-1, [[sw - 0.9, -80.5], [sw + 1.5 + aw * 0.4, -67], [sw + 0.5 + aw, -51.5]]);
      arm(1, [[sw - 0.9, -80.5], [sw + 1.3 - aw * 0.4, -67], [sw + 0.3 - aw, -51.5]]);
    }

    /* ---------- 손 소품 ---------- */
    if (kind === 'office') {
      var bc = new Path2D(); rrTo(bc, 7.8, -46, 11, 13.5, 1.6); backParts.push(bc);
      limbs.push({ d: 'M 10.6,-46 q 2.7,-4.4 5.4,0', w: 1.1, color: '#07090c' });
    }
    if (kind === 'ajumma') {
      backParts.push(polyPath([[-16.5, -44], [-8.6, -44], [-6.8, -27.5], [-17.6, -27.5]]));
      backParts.push(polyPath([[8.6, -44], [16.5, -44], [17.6, -27.5], [6.8, -27.5]]));
      limbs.push({ d: 'M -12.2,-44 q 3.8,-3.4 3.8,0', w: 1.0, color: '#07090c' });
      limbs.push({ d: 'M 12.2,-44 q -3.8,-3.4 -3.8,0', w: 1.0, color: '#07090c' });
    }
    if (kind === 'nurse') {
      var bag = new Path2D(); rrTo(bag, -17.5, -46, 7.6, 10.8, 1.4); backParts.push(bag);
      limbs.push({ d: 'M -11.8,-50 q 0,-4 2.6,-3.2', w: 1.0, color: '#07090c' });
    }
    if (kind === 'grandma') backParts.push(ellPath(-13, -40, 4.8, 5.4));
    if (kind === 'worker') {
      var tb = new Path2D(); rrTo(tb, 9.6, -42, 8.2, 9.2, 1.2); backParts.push(tb);
    }

    /* ===================== 그리기 ===================== */
    function fillPart(p) { ctx.fillStyle = fill; ctx.fill(p); }
    backParts.forEach(fillPart);
    parts.forEach(fillPart);
    /* 림 라이트: 큰 덩어리(몸통·머리)에만 가는 스트로크 — 왼쪽 가장자리만 밝다 */
    if (!dark) {
      ctx.strokeStyle = rimGrad; ctx.lineWidth = 0.45; ctx.lineJoin = 'round';
      parts.forEach(function (p, i) { if (i < 4) ctx.stroke(p); });
    }

    /* 팔·다리 */
    limbs.forEach(function (L) {
      if (L.path) {
        ctx.strokeStyle = limbFill; ctx.lineWidth = L.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.stroke(L.path);
        if (L.hand) {
          ctx.fillStyle = limbFill;
          ctx.beginPath(); ctx.ellipse(L.hand[0], L.hand[1], 2.0, 2.6, 0, 0, Math.PI * 2); ctx.fill();
        }
      } else if (L.d) {
        var p2 = new Path2D(L.d);
        ctx.strokeStyle = L.color || limbFill;
        ctx.lineWidth = L.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.stroke(p2);
      }
    });

    /* 옷 주름(아주 흐린 어두운 선) */
    if (!dark) {
      ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 0.7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-waist * 0.35, -60); ctx.quadraticCurveTo(-waist * 0.45, -50, -waist * 0.3, cb != null ? cb + 4 : -48); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(waist * 0.3, -62); ctx.quadraticCurveTo(waist * 0.42, -52, waist * 0.25, cb != null ? cb + 2 : -48); ctx.stroke();
    }
    frontOverlays.forEach(function (o) { o.fn(); });

    /* 시선 (redEyes / blackChaser) */
    if (kind === 'redEyes' || kind === 'blackChaser') {
      var ex1 = -1.85, ey1 = -92.9, ex2 = 1.7, ey2 = -92.4;
      if (kind === 'blackChaser') { ey1 = -93.2; ey2 = -92.7; }
      ctx.save();
      ctx.shadowColor = 'rgba(255,58,42,0.9)'; ctx.shadowBlur = 3.2;
      ctx.fillStyle = 'rgba(255,70,50,0.82)'; ctx.beginPath(); ctx.arc(ex1, ey1, 0.70, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,70,50,0.52)'; ctx.beginPath(); ctx.arc(ex2, ey2, 0.54, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (kind === 'wet') {
      ctx.fillStyle = 'rgba(170,190,190,0.32)';
      [[-4, -60], [1, -56], [5, -58]].forEach(function (d) { ctx.beginPath(); ctx.ellipse(d[0], d[1], 0.55, 1.5, 0, 0, Math.PI * 2); ctx.fill(); });
    }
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
    ctx.scale(scl, scl);
    if (opt.lean) ctx.rotate(opt.lean);
    if (kind === 'blackChaser' || kind === 'redEyes') {
      /* 어둠이 뭉개지는 잔상 (느린 캔버스 필터 없이 반투명 겹침으로) */
      for (var sm = 2; sm >= 1; sm--) {
        ctx.save();
        ctx.globalAlpha *= (sm === 2 ? 0.10 : 0.20);
        ctx.translate(-sm * 2.4, -sm * 0.4);
        paintFigure(ctx, kind, Object.assign({}, opt, { ghost: true }));
        ctx.restore();
      }
    }
    paintFigure(ctx, kind, Object.assign({}, opt, { ghost: false }));
    ctx.restore();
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
    var horizon = 352;
    /* PNG 배경 교체 슬롯 */
    if (bgImg && bgImg.ok && bgImg.naturalWidth) {
      var r = Math.max(Wd / bgImg.naturalWidth, Hd / bgImg.naturalHeight);
      var iw = bgImg.naturalWidth * r, ih = bgImg.naturalHeight * r;
      ctx.drawImage(bgImg, (Wd - iw) / 2, (Hd - ih) / 2, iw, ih);
      return;
    }
    /* 하늘 */
    var sky = ctx.createLinearGradient(0, 0, 0, horizon + 40);
    sky.addColorStop(0, '#05090e'); sky.addColorStop(0.55, '#0c161d'); sky.addColorStop(1, '#1a2a30');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, Wd, horizon + 50);
    /* 옅은 달무리 */
    var moon = ctx.createRadialGradient(64, 212, 4, 64, 212, 120);
    moon.addColorStop(0, 'rgba(150,180,190,0.15)'); moon.addColorStop(1, 'rgba(150,180,190,0)');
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
    [[28, 300], [332, 318], [300, 330]].forEach(function (tr, i) {
      ctx.beginPath(); ctx.ellipse(tr[0], tr[1], 16 + i * 3, 34 + i * 4, 0, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillRect(212, 236, 2.4, 120);
    ctx.fillRect(200, 246, 26, 2);

    /* 도로 (소실점 204, 354) */
    var road = ctx.createLinearGradient(0, horizon, 0, Hd);
    road.addColorStop(0, '#131e24'); road.addColorStop(0.35, '#0c1318'); road.addColorStop(1, '#070b0e');
    ctx.fillStyle = road;
    ctx.beginPath();
    ctx.moveTo(196, horizon); ctx.lineTo(214, horizon);
    ctx.lineTo(470, Hd); ctx.lineTo(-90, Hd); ctx.closePath(); ctx.fill();
    /* 왼쪽 인도 */
    ctx.fillStyle = '#0a1014';
    ctx.beginPath(); ctx.moveTo(196, horizon); ctx.lineTo(150, horizon); ctx.lineTo(-90, Hd); ctx.lineTo(-90, Hd - 120); ctx.closePath(); ctx.fill();
    /* 노란 중앙선 (젖은 아스팔트 반사) */
    ctx.save();
    ctx.strokeStyle = 'rgba(196,150,54,0.26)'; ctx.lineWidth = 2.2; ctx.setLineDash([14, 20]);
    ctx.lineDashOffset = -(v.driving ? v.roadScroll * 240 : 0);
    ctx.beginPath(); ctx.moveTo(201, horizon + 16); ctx.lineTo(150, Hd); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(170,190,196,0.10)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(213, horizon + 10); ctx.lineTo(368, Hd); ctx.stroke();

    if (!v.driving) {
      /* 가로등 (정류장) — 주황 나트륨 */
      var lamp = v.lamp == null ? 1 : v.lamp;
      var lx = 152, ly = 158;
      /* 빛기둥/안개 번짐 */
      var halo = ctx.createRadialGradient(lx, ly + 8, 2, lx, ly + 8, 150);
      halo.addColorStop(0, 'rgba(255,176,84,' + (0.44 * lamp).toFixed(3) + ')');
      halo.addColorStop(0.3, 'rgba(255,150,60,' + (0.16 * lamp).toFixed(3) + ')');
      halo.addColorStop(1, 'rgba(255,140,50,0)');
      ctx.fillStyle = halo; ctx.fillRect(0, 20, 320, 350);
      /* 콘 빛줄기 */
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      var cone = ctx.createLinearGradient(lx, ly, lx + 18, 520);
      cone.addColorStop(0, 'rgba(255,168,76,' + (0.20 * lamp).toFixed(3) + ')');
      cone.addColorStop(1, 'rgba(255,168,76,0)');
      ctx.fillStyle = cone;
      ctx.beginPath(); ctx.moveTo(lx - 4, ly); ctx.lineTo(lx + 8, ly); ctx.lineTo(lx + 96, 540); ctx.lineTo(lx - 84, 540); ctx.closePath(); ctx.fill();
      ctx.restore();
      /* 기둥 */
      ctx.fillStyle = '#0d1114';
      ctx.fillRect(168, ly + 6, 4.4, 352);
      ctx.beginPath(); ctx.moveTo(168, ly + 10); ctx.quadraticCurveTo(166, ly - 2, lx + 2, ly); ctx.lineTo(lx + 2, ly + 5); ctx.quadraticCurveTo(166, ly + 4, 172, ly + 14); ctx.closePath(); ctx.fill();
      /* 갓 */
      ctx.fillStyle = '#1b1a14';
      ctx.beginPath(); ctx.ellipse(lx, ly + 3, 10, 3.4, -0.08, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,214,140,' + (0.95 * lamp).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(lx, ly + 4.4, 6.4, 2.1, -0.08, 0, Math.PI * 2); ctx.fill();
      /* 젖은 노면 반사 */
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      var refl = ctx.createLinearGradient(0, 420, 0, 600);
      refl.addColorStop(0, 'rgba(255,160,70,' + (0.20 * lamp).toFixed(3) + ')');
      refl.addColorStop(1, 'rgba(255,160,70,0)');
      ctx.fillStyle = refl; ctx.beginPath(); ctx.moveTo(172, 430); ctx.lineTo(196, 430); ctx.lineTo(232, 610); ctx.lineTo(136, 610); ctx.closePath(); ctx.fill();
      ctx.restore();

      /* 정류소 표지판 */
      var sx = 108, sy = 398;
      ctx.fillStyle = '#0c1114'; ctx.fillRect(sx + 15, sy + 6, 3.2, 108);
      ctx.fillStyle = '#162630'; rr(ctx, sx, sy, 44, 30, 3); ctx.fill();
      ctx.strokeStyle = 'rgba(140,176,190,0.5)'; ctx.lineWidth = 1.2; rr(ctx, sx, sy, 44, 30, 3); ctx.stroke();
      ctx.fillStyle = 'rgba(255,206,120,0.85)'; ctx.font = 'bold 9px "Malgun Gothic","Noto Sans KR",sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('버스', sx + 22, sy + 12);
      ctx.fillStyle = 'rgba(214,228,232,0.9)'; ctx.font = 'bold 10px "Malgun Gothic","Noto Sans KR",sans-serif';
      var sn = (v.stopName || '').slice(0, 5);
      ctx.fillText(sn, sx + 22, sy + 24);
      /* 작은 쉼터 */
      ctx.fillStyle = 'rgba(8,12,15,0.92)'; ctx.fillRect(4, 420, 62, 5); ctx.fillRect(8, 425, 3, 86); ctx.fillRect(58, 425, 3, 86);
      ctx.fillStyle = 'rgba(22,30,34,0.9)'; ctx.fillRect(14, 428, 42, 3);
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
    var lowfog = ctx.createLinearGradient(0, 330, 0, 560);
    lowfog.addColorStop(0, 'rgba(120,150,160,0)'); lowfog.addColorStop(0.5, 'rgba(120,150,160,0.12)'); lowfog.addColorStop(1, 'rgba(120,150,160,0.02)');
    ctx.fillStyle = lowfog; ctx.fillRect(0, 330, Wd, 240);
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

  /* =====================================================================
     사이드미러 (오른쪽 바깥 거울) — 다가오는 승객이 실시간으로 커진다
     ===================================================================== */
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
    ctx.rotate(-0.035);
    /* 검은 플라스틱 하우징 */
    var bg = ctx.createLinearGradient(0, -m.h / 2, 0, m.h / 2);
    bg.addColorStop(0, '#1b2127'); bg.addColorStop(0.5, '#0b0e12'); bg.addColorStop(1, '#14191f');
    ctx.fillStyle = bg; rr(ctx, -m.w / 2, -m.h / 2, m.w, m.h, 13); ctx.fill();
    ctx.strokeStyle = 'rgba(170,190,200,0.20)'; ctx.lineWidth = 1.4; rr(ctx, -m.w / 2, -m.h / 2, m.w, m.h, 13); ctx.stroke();

    /* 유리 안쪽 반사 장면 */
    var ix = -m.w / 2 + 6, iy = -m.h / 2 + 6, iw = m.w - 12, ih = m.h - 12;
    ctx.save();
    rr(ctx, ix, iy, iw, ih, 10); ctx.clip();

    /* 반사된 밤 도로 — 차가 뒤로 멀어지는 각도 */
    var mg = ctx.createLinearGradient(0, iy, 0, iy + ih);
    mg.addColorStop(0, '#2a3d47'); mg.addColorStop(0.45, '#1a2a33'); mg.addColorStop(0.62, '#101a20'); mg.addColorStop(1, '#070c10');
    ctx.fillStyle = mg; ctx.fillRect(ix, iy, iw, ih);
    /* 반사된 하늘/안개 */
    var hz = iy + ih * 0.5;
    var mfog = ctx.createLinearGradient(0, iy + ih * 0.2, 0, iy + ih * 0.72);
    mfog.addColorStop(0, 'rgba(160,190,200,0)'); mfog.addColorStop(0.55, 'rgba(160,190,200,0.18)'); mfog.addColorStop(1, 'rgba(160,190,200,0)');
    ctx.fillStyle = mfog; ctx.fillRect(ix, iy, iw, ih);
    /* 반사된 도로 원근 */
    ctx.fillStyle = 'rgba(8,13,17,0.52)';
    ctx.beginPath(); ctx.moveTo(ix + iw * 0.38, hz - 4); ctx.lineTo(ix + iw * 0.56, hz - 4);
    ctx.lineTo(ix + iw * 1.06, iy + ih); ctx.lineTo(ix + iw * 0.12, iy + ih); ctx.closePath(); ctx.fill();
    ctx.save();
    ctx.strokeStyle = 'rgba(198,152,58,0.22)'; ctx.lineWidth = 1.3; ctx.setLineDash([6, 8]);
    ctx.beginPath(); ctx.moveTo(ix + iw * 0.47, hz + 2); ctx.lineTo(ix + iw * 0.68, iy + ih); ctx.stroke();
    ctx.restore();
    /* 반사된 먼 능선 */
    ctx.fillStyle = 'rgba(8,15,20,0.45)';
    ctx.beginPath(); ctx.moveTo(ix, hz);
    for (var mx = 0; mx <= iw; mx += 14) ctx.lineTo(ix + mx, hz - 8 - Math.sin(mx * 0.12 + 1.4) * 5 - hash(mx) * 4);
    ctx.lineTo(ix + iw, hz); ctx.closePath(); ctx.fill();
    /* 먼 가로등 점 */
    var ml = 0.6 + 0.4 * Math.sin(t * 9.1) * (hash(Math.floor(t * 7)) > 0.86 ? 0.2 : 1);
    var mglow = ctx.createRadialGradient(ix + iw * 0.22, hz - ih * 0.16, 1, ix + iw * 0.22, hz - ih * 0.16, 42);
    mglow.addColorStop(0, 'rgba(255,170,80,' + (0.30 + 0.30 * ml).toFixed(3) + ')'); mglow.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = mglow; ctx.fillRect(ix, iy, iw, ih);
    /* 반사된 가로등 기둥 */
    ctx.fillStyle = 'rgba(6,9,12,0.75)'; ctx.fillRect(ix + iw * 0.21, hz - ih * 0.12, 2, ih * 0.34);
    /* 젖은 도로 반사광 */
    ctx.fillStyle = 'rgba(255,170,80,0.08)';
    ctx.beginPath(); ctx.moveTo(ix + iw * 0.22, hz + 6); ctx.lineTo(ix + iw * 0.34, hz + 6); ctx.lineTo(ix + iw * 0.36, iy + ih); ctx.lineTo(ix + iw * 0.02, iy + ih); ctx.closePath(); ctx.fill();

    /* --- 다가오는 승객들 (안개 원경 → 근경) --- */
    var list = (v.candidates || []).filter(function (c) {
      return c.state === 'approach' || c.state === 'atdoor' || c.state === 'waiting' || c.state === 'boarding' || c.state === 'blocked' || c.state === 'threat';
    });
    /* 먼 것부터 */
    list.slice().sort(function (a, b) { return a.p - b.p; }).forEach(function (c, idx) {
      var p = Math.max(0, Math.min(1, c.p));
      if (p < 0.015) return;
      var lane = (c.lane || 0);
      var cx = ix + iw * (0.33 + 0.30 * Math.pow(p, 1.15) + lane * 0.085);
      var baseY = iy + ih * (0.50 + 0.50 * Math.pow(p, 1.3));
      var hgt = ih * (0.13 + 0.86 * Math.pow(p, 1.5));
      var a = (c.alpha == null ? 1 : c.alpha);
      var mirrorKind = c.mirrorArt;
      if (mirrorKind === null) {
        /* 거울에 비치지 않는 승객 — 옅은 일그러짐만 남는다 */
        ctx.save();
        ctx.globalAlpha = 0.55 * a;
        var dg = ctx.createRadialGradient(cx, baseY - hgt * 0.5, 2, cx, baseY - hgt * 0.5, hgt * 0.42);
        dg.addColorStop(0, 'rgba(4,8,12,0.55)'); dg.addColorStop(0.6, 'rgba(6,12,16,0.25)'); dg.addColorStop(1, 'rgba(6,12,16,0)');
        ctx.fillStyle = dg; ctx.beginPath(); ctx.ellipse(cx, baseY - hgt * 0.5, hgt * 0.24, hgt * 0.46, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        return;
      }
      var isMonster = c.isMonster;
      var mAlpha = a * (c.state === 'blocked' ? (1 - (c.fade || 0)) : 1);
      if (isMonster && mAlpha > 0.05) {
        /* 괴물 반사 뒤의 차가운/붉은 역광 번짐 */
        var mg2 = ctx.createRadialGradient(cx, baseY - hgt * 0.52, 2, cx, baseY - hgt * 0.52, hgt * 0.62);
        mg2.addColorStop(0, 'rgba(255,90,64,' + (0.20 * mAlpha).toFixed(3) + ')');
        mg2.addColorStop(0.5, 'rgba(160,60,50,' + (0.10 * mAlpha).toFixed(3) + ')');
        mg2.addColorStop(1, 'rgba(160,60,50,0)');
        ctx.fillStyle = mg2; ctx.beginPath(); ctx.ellipse(cx, baseY - hgt * 0.52, hgt * 0.55, hgt * 0.66, 0, 0, Math.PI * 2); ctx.fill();
      }
      drawFigure(ctx, mirrorKind, cx, baseY, hgt, { rim: isMonster ? 'red' : 'cold', alpha: mAlpha, walk: c.walk || 0, time: t, rimAlpha: isMonster ? 1.35 : 0.95 });
    });

    /* 반사광 유리 질감 */
    var glass = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
    glass.addColorStop(0, 'rgba(150,200,220,0.10)'); glass.addColorStop(0.35, 'rgba(120,170,190,0.02)');
    glass.addColorStop(0.55, 'rgba(200,230,240,0.07)'); glass.addColorStop(1, 'rgba(10,20,26,0.18)');
    ctx.fillStyle = glass; ctx.fillRect(ix, iy, iw, ih);
    /* 유리 위 빗방울 자국 */
    ctx.strokeStyle = 'rgba(200,225,232,0.14)'; ctx.lineWidth = 0.9;
    for (var d = 0; d < 7; d++) {
      var ddx = ix + hash(d * 4.3) * iw, ddy = iy + hash(d * 8.9) * ih;
      ctx.beginPath(); ctx.moveTo(ddx, ddy); ctx.lineTo(ddx - 0.8, ddy + 9 + hash(d) * 10); ctx.stroke();
    }
    if (threat) {
      ctx.fillStyle = 'rgba(180,30,22,0.20)'; ctx.fillRect(ix, iy, iw, ih);
      ctx.fillStyle = 'rgba(255,70,50,' + (0.10 + 0.08 * Math.sin(t * 30)).toFixed(3) + ')'; ctx.fillRect(ix, iy, iw, ih);
    }
    /* 스캔라인 (심야 CCTV/블랙박스 질감) */
    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    for (var sl = 0; sl < ih; sl += 4) ctx.fillRect(ix, iy + sl, iw, 1);
    ctx.restore();

    /* 유리 테두리 */
    ctx.strokeStyle = 'rgba(190,215,225,0.24)'; ctx.lineWidth = 1.2; rr(ctx, ix, iy, iw, ih, 10); ctx.stroke();
    /* 미러 히터선 */
    ctx.strokeStyle = 'rgba(160,190,200,0.06)'; ctx.lineWidth = 1;
    for (var hl = 1; hl < 5; hl++) { ctx.beginPath(); ctx.moveTo(ix + 4, iy + ih * hl / 5); ctx.lineTo(ix + iw - 4, iy + ih * hl / 5); ctx.stroke(); }
    ctx.restore();

    /* 작은 라벨 */
    ctx.save();
    ctx.fillStyle = 'rgba(168,196,206,0.55)'; ctx.font = 'bold 7.5px ui-monospace,monospace'; ctx.textAlign = 'left';
    ctx.fillText('SIDE MIRROR', m.x + 8, m.y - 4);
    ctx.restore();
  }

  /* =====================================================================
     룸미러 (실내 거울) — 이미 탄 승객들. 이동 중 반전 이벤트.
     ===================================================================== */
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
    fr.addColorStop(0, '#1b2126'); fr.addColorStop(1, '#0a0d10');
    ctx.fillStyle = fr; rr(ctx, r.x, r.y, r.w, r.h, 11); ctx.fill();
    ctx.strokeStyle = 'rgba(175,195,205,0.22)'; ctx.lineWidth = 1.3; rr(ctx, r.x, r.y, r.w, r.h, 11); ctx.stroke();

    var ix = r.x + 6, iy = r.y + 6, iw = r.w - 12, ih = r.h - 12;
    ctx.save();
    rr(ctx, ix, iy, iw, ih, 7); ctx.clip();

    /* 차내 천장·좌석 */
    var cg = ctx.createLinearGradient(0, iy, 0, iy + ih);
    cg.addColorStop(0, active ? '#191310' : '#10161b'); cg.addColorStop(0.4, '#0c1217'); cg.addColorStop(1, '#06090c');
    ctx.fillStyle = cg; ctx.fillRect(ix, iy, iw, ih);
    /* 천장 실내등 */
    var flick = active ? (0.25 + 0.75 * (hash(Math.floor(t * 22)) > 0.45 ? 1 : 0.12)) : (0.75 + 0.25 * Math.sin(t * 2.2));
    var lightC = active ? '190,150,120' : '180,160,110';
    var lg = ctx.createLinearGradient(ix, iy, ix, iy + ih * 0.5);
    lg.addColorStop(0, 'rgba(' + lightC + ',' + (0.30 * flick).toFixed(3) + ')'); lg.addColorStop(1, 'rgba(' + lightC + ',0)');
    ctx.fillStyle = lg; ctx.fillRect(ix, iy, iw, ih * 0.5);
    /* 천장 등 줄 */
    ctx.fillStyle = 'rgba(230,220,190,' + (0.22 * flick).toFixed(3) + ')';
    ctx.fillRect(ix + iw * 0.14, iy + 5, iw * 0.72, 2.4);
    /* 좌석 등받이 실루엣 (뒤에서 보이는 창틀·좌석) */
    ctx.fillStyle = 'rgba(14,20,26,0.95)';
    [0.08, 0.34, 0.62, 0.86].forEach(function (px, i) {
      rr(ctx, ix + iw * px, iy + ih * 0.46, iw * 0.20, ih * 0.42, 5); ctx.fill();
    });
    /* 창문 밖 지나가는 빛 (달리는 중) */
    if (v.driving) {
      var pass = (v.roadScroll * 1.4) % 1;
      var wb = ctx.createLinearGradient(ix + iw * (pass * 1.2 - 0.2), 0, ix + iw * (pass * 1.2 + 0.08), 0);
      wb.addColorStop(0, 'rgba(255,170,80,0)'); wb.addColorStop(0.5, 'rgba(255,170,80,0.16)'); wb.addColorStop(1, 'rgba(255,170,80,0)');
      ctx.fillStyle = wb; ctx.fillRect(ix, iy + ih * 0.30, iw, ih * 0.34);
    }

    /* 이미 탄 승객들 (최대 4명) — 상반신이 거울을 채우도록 크게 */
    var boarded = (v.boarded || []).slice(-4);
    var seatsX = [0.20, 0.40, 0.61, 0.80, 0.50];
    boarded.forEach(function (b, i) {
      var sxF = seatsX[i % seatsX.length];
      var isTarget = active && cab.targetId === b.id;
      var bx = ix + iw * sxF;
      var kindToDraw = (b.trans && isTarget) ? b.trans : b.art;
      var hgt = ih * (isTarget ? 2.15 : 1.85);
      var topY = iy + ih * (isTarget ? 0.04 : 0.15);
      ctx.save();
      ctx.beginPath(); ctx.rect(ix, iy, iw, ih * 0.93); ctx.clip();
      if (isTarget && active) {
        /* 변장한 승객 뒤 붉은 역광 + 글리치 스캔 */
        var rg = ctx.createRadialGradient(bx, topY + hgt * 0.30, 2, bx, topY + hgt * 0.30, ih * 0.62);
        rg.addColorStop(0, 'rgba(255,84,58,' + (0.34 + 0.14 * Math.sin(t * 24)).toFixed(3) + ')');
        rg.addColorStop(0.55, 'rgba(170,40,30,0.16)'); rg.addColorStop(1, 'rgba(170,40,30,0)');
        ctx.fillStyle = rg; ctx.fillRect(ix, iy, iw, ih);
      }
      drawFigure(ctx, kindToDraw, bx, topY + hgt, hgt, {
        rim: (b.trans && isTarget) ? 'red' : 'cold',
        alpha: isTarget ? 1 : 0.97, time: t, rimAlpha: isTarget ? 1.5 : 0.9, walk: 0
      });
      if (isTarget && active) {
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        var sy2 = iy + ((Math.sin(t * 33) * 0.5 + 0.5) * ih * 0.7);
        ctx.fillRect(bx - iw * 0.12, sy2, iw * 0.24, 1.6);
        ctx.fillStyle = 'rgba(255,80,60,0.30)'; ctx.fillRect(bx - iw * 0.12, sy2 + 3, iw * 0.24, 1);
      }
      ctx.restore();
      /* 좌석 등받이 앞면 */
      ctx.fillStyle = active ? 'rgba(20,15,13,0.94)' : 'rgba(10,15,20,0.94)';
      rr(ctx, bx - iw * 0.105, iy + ih * 0.86, iw * 0.21, ih * 0.16, 4); ctx.fill();
    });
    if (!boarded.length) {
      ctx.fillStyle = 'rgba(150,170,180,0.34)'; ctx.font = 'bold 8px "Malgun Gothic",sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('탑승객 없음', ix + iw / 2, iy + ih * 0.38);
    }

    /* 반사 유리 광택 */
    var gl = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
    gl.addColorStop(0, 'rgba(180,205,215,0.08)'); gl.addColorStop(0.5, 'rgba(180,205,215,0.0)'); gl.addColorStop(1, 'rgba(180,205,215,0.05)');
    ctx.fillStyle = gl; ctx.fillRect(ix, iy, iw, ih);
    /* 스캔라인 */
    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    for (var sl = 0; sl < ih; sl += 4) ctx.fillRect(ix, iy + sl, iw, 1);
    if (active) {
      ctx.fillStyle = 'rgba(160,24,18,' + (0.14 + 0.10 * Math.sin(t * 26)).toFixed(3) + ')'; ctx.fillRect(ix, iy, iw, ih);
    }
    ctx.restore();
    ctx.restore();

    /* 라벨 */
    ctx.save();
    ctx.fillStyle = active ? 'rgba(255,110,90,0.9)' : 'rgba(168,196,206,0.55)';
    ctx.font = 'bold 7.5px ui-monospace,monospace'; ctx.textAlign = 'left';
    ctx.fillText('ROOM MIRROR · 실내', r.x + 4, r.y + r.h + 10);
    ctx.restore();
  }

  /* =====================================================================
     앞문 (오른쪽 접이식 도어) + 문 앞 승객
     ===================================================================== */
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
    og.addColorStop(0, '#16242c'); og.addColorStop(0.5, '#0d171d'); og.addColorStop(1, '#080d11');
    ctx.fillStyle = og; ctx.fillRect(ix, iy, iw, ih);
    /* 바깥 가로등 빛 번짐 */
    var hl2 = ctx.createRadialGradient(ix + iw * 0.22, iy + ih * 0.3, 4, ix + iw * 0.22, iy + ih * 0.3, 120);
    hl2.addColorStop(0, 'rgba(255,170,80,' + (0.16 * (v.lamp == null ? 1 : v.lamp)).toFixed(3) + ')'); hl2.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = hl2; ctx.fillRect(ix, iy, iw, ih);
    /* 발판 계단 */
    ctx.fillStyle = '#11161a'; ctx.fillRect(ix, iy + ih - 26, iw, 26);
    ctx.fillStyle = 'rgba(220,170,90,0.10)'; ctx.fillRect(ix, iy + ih - 26, iw, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(ix, iy + ih - 13, iw, 1.5);

    /* 실내등 (문 열리면 안쪽 계단·복도가 드러난다) */
    if (open > 0.02) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, open * 1.15);
      var ig2 = ctx.createLinearGradient(0, iy, 0, iy + ih);
      ig2.addColorStop(0, '#241910'); ig2.addColorStop(0.32, '#15100c'); ig2.addColorStop(0.7, '#0b0c0d'); ig2.addColorStop(1, '#06080a');
      ctx.fillStyle = ig2; ctx.fillRect(ix, iy, iw, ih);
      /* 천장 실내등 불빛 */
      ctx.fillStyle = 'rgba(255,206,140,0.62)'; ctx.fillRect(ix + iw * 0.22, iy + 4, iw * 0.56, 2.6);
      var lgl = ctx.createLinearGradient(0, iy, 0, iy + ih * 0.6);
      lgl.addColorStop(0, 'rgba(255,196,120,0.26)'); lgl.addColorStop(1, 'rgba(255,196,120,0)');
      ctx.fillStyle = lgl; ctx.fillRect(ix, iy, iw, ih * 0.6);
      /* 안쪽 좌석·손잡이 실루엣 */
      ctx.fillStyle = 'rgba(5,7,9,0.82)';
      rr(ctx, ix + iw * 0.60, iy + ih * 0.42, iw * 0.26, ih * 0.34, 5); ctx.fill();
      ctx.fillStyle = 'rgba(4,6,8,0.7)'; ctx.fillRect(ix + iw * 0.06, iy + ih * 0.18, iw * 0.14, ih * 0.5);
      /* 손잡이 봉 */
      ctx.strokeStyle = 'rgba(190,176,140,0.34)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ix + iw * 0.88, iy + ih * 0.12); ctx.lineTo(ix + iw * 0.90, iy + ih * 0.72); ctx.stroke();
      /* 계단 3칸 */
      for (var st = 0; st < 3; st++) {
        var sy2 = iy + ih - 10 - st * 9;
        ctx.fillStyle = 'rgba(16,18,19,0.95)'; ctx.fillRect(ix, sy2, iw, 9);
        ctx.fillStyle = 'rgba(255,196,120,' + (0.16 - st * 0.03).toFixed(2) + ')'; ctx.fillRect(ix, sy2, iw, 1.2);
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
      var gx = ix + iw * (0.10 + 0.42 * k + (c.lane || 0) * 0.08);
      var gy = iy + ih - 12;
      var gh = ih * 0.88;
      drawFigure(ctx, c.frontArt, gx, gy, gh, {
        rim: c.isMonster ? 'red' : 'warm', alpha: a, walk: c.walk || 0, time: t,
        rimAlpha: c.isMonster ? 0.9 : 0.85
      });
    });
    /* 창문에 붙은 얼굴 (빈 정류장 페이크) */
    if (v.hollow && v.hollow.faceAlpha > 0.01) {
      drawWindowFace(ctx, ix + iw * 0.5, iy + ih * 0.36, iw * 0.82, ih * 0.56, v.hollow.faceAlpha, t);
    }

    /* 접이식 문짝 2짝 — 닫히면 화면을 덮고, 열리면 양옆으로 접힌다 */
    var leafW = iw / 2;
    var fold = open * (leafW - 13);
    /* 왼쪽 문짝 */
    drawLeaf(ctx, ix - fold, iy, leafW, ih, 'L', open, v);
    /* 오른쪽 문짝 */
    drawLeaf(ctx, ix + iw - leafW + fold, iy, leafW, ih, 'R', open, v);

    /* 문 상단 경광등 */
    var stCol = threat ? 'rgba(255,60,44,' + (0.65 + 0.35 * Math.sin(t * 20)).toFixed(3) + ')' : (open > 0.5 ? 'rgba(110,230,160,0.55)' : 'rgba(255,170,80,0.35)');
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
     점프스케어 (캔버스) — 만화 얼굴 금지: 흐릿한 창백 면 + 깊은 눈 구멍
     ===================================================================== */
  function drawJumpscare(ctx, Wd, Hd, kind, p, t) {
    ctx.save();
    ctx.fillStyle = 'rgba(2,3,5,0.94)'; ctx.fillRect(0, 0, Wd, Hd);
    var fl = Math.max(0, 1 - p * 6);
    var zoom = 1 + p * 0.55;
    ctx.translate(Wd / 2, Hd * 0.44);
    ctx.scale(zoom, zoom);
    ctx.translate(-Wd / 2, -Hd * 0.44);
    /* 얼굴: 흐릿하고 창백한 면 (이목구비 최소) */
    ctx.filter = 'blur(' + (3 + p * 6) + 'px)';
    var fg = ctx.createRadialGradient(Wd * 0.5, Hd * 0.42, 20, Wd * 0.5, Hd * 0.45, Wd * 0.52);
    fg.addColorStop(0, 'rgba(196,200,190,0.92)');
    fg.addColorStop(0.55, 'rgba(120,134,132,0.72)');
    fg.addColorStop(0.85, 'rgba(30,40,44,0.55)');
    fg.addColorStop(1, 'rgba(4,6,8,0)');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.ellipse(Wd * 0.5, Hd * 0.42, Wd * 0.40, Hd * 0.30, 0.05, 0, Math.PI * 2); ctx.fill();
    /* 깊은 눈 구멍 */
    ctx.filter = 'blur(' + (2 + p * 3) + 'px)';
    ctx.fillStyle = 'rgba(1,2,4,0.96)';
    ctx.beginPath(); ctx.ellipse(Wd * 0.36, Hd * 0.37, Wd * 0.075, Hd * 0.042, -0.16, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(Wd * 0.64, Hd * 0.365, Wd * 0.075, Hd * 0.044, 0.16, 0, Math.PI * 2); ctx.fill();
    if (kind === 'redEyes' || kind === 'blackChaser') {
      ctx.fillStyle = 'rgba(255,62,44,0.85)';
      ctx.beginPath(); ctx.arc(Wd * 0.365, Hd * 0.372, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(Wd * 0.635, Hd * 0.368, 3.0, 0, Math.PI * 2); ctx.fill();
    }
    /* 입: 작고 어두운 구멍 — 이빨/웃음 없음 */
    ctx.fillStyle = 'rgba(2,3,5,0.84)';
    ctx.beginPath(); ctx.ellipse(Wd * 0.5, Hd * 0.55, Wd * 0.055, Hd * 0.035, 0.04, 0, Math.PI * 2); ctx.fill();
    /* 젖은 머리카락 */
    ctx.strokeStyle = 'rgba(2,4,6,0.85)';
    ctx.lineWidth = 7;
    for (var i = 0; i < 6; i++) {
      var hx = Wd * (0.24 + i * 0.105);
      ctx.beginPath(); ctx.moveTo(hx, Hd * 0.16);
      ctx.quadraticCurveTo(hx + (i % 2 ? 14 : -14), Hd * 0.36, hx + (i % 2 ? -8 : 9), Hd * 0.62); ctx.stroke();
    }
    ctx.filter = 'none';
    /* 플래시·노이즈·스캔라인 */
    if (fl > 0.02) { ctx.fillStyle = 'rgba(235,240,235,' + (0.5 * fl).toFixed(3) + ')'; ctx.fillRect(0, 0, Wd, Hd); }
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
    vg.addColorStop(0, 'rgba(120,10,8,0)'); vg.addColorStop(1, 'rgba(120,10,8,0.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, Wd, Hd);
    ctx.restore();
  }

  /* =====================================================================
     전체 장면 렌더
     ===================================================================== */
  function render(ctx, Wd, Hd, v, t) {
    var L = layout(Wd, Hd);
    ctx.clearRect(0, 0, Wd, Hd);
    /* 미세한 카메라 흔들림 */
    ctx.save();
    if (v.shake) { ctx.translate(Math.sin(t * 71) * v.shake * 3, Math.cos(t * 63) * v.shake * 2.2); }

    /* 1. 앞유리 밖 야간 국도 */
    drawEnvironment(ctx, Wd, Hd, v, t);

    /* 2. 앞유리 너머로 걸어오는 승객 (원경 → 중경, p<0.88) */
    var dash = L.dashTop;
    (v.candidates || []).forEach(function (c) {
      if (c.p < 0.015 || c.p >= 0.78) return;
      if (c.state === 'done') return;
      var p = c.p;
      var a = (c.alpha == null ? 1 : c.alpha);
      if (c.state === 'blocked') a *= Math.max(0, 1 - (c.fade || 0) * 1.3);
      if (a <= 0.02) return;
      /* 문 앞에 도달할수록 문 앞 왼쪽 계단으로 다가오며 커진다 (원경 0.25 스케일 → 문 안쪽과 이어짐) */
      var kk = Math.min(1, p / 0.78);
      var x = 168 + 105 * Math.pow(kk, 1.35);
      var baseY = 470 + 124 * Math.pow(kk, 1.5);
      var hgt = 54 + 124 * Math.pow(kk, 1.4);
      /* 젖은 노면 그림자 */
      ctx.save();
      ctx.globalAlpha = 0.5 * a;
      ctx.fillStyle = '#020405';
      ctx.beginPath(); ctx.ellipse(x, baseY + 1, hgt * 0.20, hgt * 0.045, 0, 0, Math.PI * 2); ctx.fill();
      /* 반사 그림자 */
      var sh = ctx.createLinearGradient(0, baseY, 0, baseY + hgt * 0.34);
      sh.addColorStop(0, 'rgba(2,4,6,0.4)'); sh.addColorStop(1, 'rgba(2,4,6,0)');
      ctx.fillStyle = sh; ctx.fillRect(x - hgt * 0.1, baseY, hgt * 0.2, hgt * 0.34);
      ctx.restore();
      var fadeNear = p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.06) : 1;
      drawFigure(ctx, c.frontArt, x, baseY, hgt, {
        rim: c.isMonster ? 'red' : 'warm', alpha: a * fadeNear, walk: c.walk || 0, time: t,
        rimAlpha: c.p < 0.4 ? 0.75 : 0.95
      });
      /* 먼 안개 가림 (원경은 안개에 더 묻힌다) */
      if (p < 0.4) {
        ctx.save();
        ctx.globalAlpha = (0.4 - p) * 0.9;
        var fgm = ctx.createRadialGradient(x, baseY - hgt * 0.45, 4, x, baseY - hgt * 0.45, hgt * 0.6);
        fgm.addColorStop(0, 'rgba(120,150,160,0.5)'); fgm.addColorStop(1, 'rgba(120,150,160,0)');
        ctx.fillStyle = fgm; ctx.beginPath(); ctx.ellipse(x, baseY - hgt * 0.45, hgt * 0.55, hgt * 0.6, 0, 0, Math.PI * 2); ctx.fill();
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
    /* 와이퍼 (쉬는 자세) */
    ctx.save();
    ctx.strokeStyle = '#04070a'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    var wph = v.driving ? Math.sin(t * 5.5) * 0.45 + 0.3 : 0;
    ctx.translate(46, dash + 2); ctx.rotate(-0.82 + wph);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(150, 0); ctx.stroke();
    ctx.strokeStyle = 'rgba(150,175,186,0.12)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(18, -2.5); ctx.lineTo(146, -2.5); ctx.stroke();
    ctx.restore();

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

    /* 10. 비네트 · 필름 그레인 */
    if (!v.jumpscare) {
      var vg = ctx.createRadialGradient(Wd / 2, Hd * 0.48, Wd * 0.30, Wd / 2, Hd * 0.5, Hd * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(0.72, 'rgba(0,0,0,0.34)'); vg.addColorStop(1, 'rgba(0,0,0,0.72)');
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
