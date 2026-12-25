/* =====================================================================
   한밤의 복도 승강기 — 뼈대 샘플용 SVG 미술
   - 복도 배경 1장(corridor) + 임시 실루엣 25종(figure)
   - 전부 100% 창작: 한국형 낡은 복도식 아파트와 K-괴담 오리지널 실루엣.
   - 나중에 assets/*.png 를 덮어쓰고 asset-manifest.json 의 enabled 를
     true 로 바꾸면 이 SVG 대신 PNG 가 쓰인다(코드 수정 없음).
   ===================================================================== */
(function () {
  var INK = '#07090c';
  var INK2 = '#12161c';
  var INK3 = '#1b2129';
  var PALE = '#e6e2d8';
  var RED = '#a8231c';
  var TEETH = '#d9d3c5';
  var EYE = '#c9d2d8';

  /* ------------------------------------------------------------------
     복도 배경 (viewBox 390×610)
     ------------------------------------------------------------------ */
  function corridor() {
    var tiles = '';
    var xs = [0, 96, 196, 294, 390];
    for (var i = 0; i < xs.length; i++) {
      tiles += '<path d="M' + xs[i] + ' 610 L' + (150 + (xs[i] / 390) * 90) + ' 386"/>';
    }
    tiles += '<path d="M20 560 H370 M58 512 H332 M102 468 H288 M132 430 H258 M144 404 H246"/>';

    return '' +
    '<svg class="corridor-svg" viewBox="0 0 390 610" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="evWallL" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#716a3b"/><stop offset=".55" stop-color="#504d2b"/><stop offset="1" stop-color="#3a3922"/></linearGradient>' +
        '<linearGradient id="evWallR" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#5f5931"/><stop offset=".55" stop-color="#464426"/><stop offset="1" stop-color="#34331e"/></linearGradient>' +
        '<linearGradient id="evCeil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a1d15"/><stop offset="1" stop-color="#303222"/></linearGradient>' +
        '<linearGradient id="evFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3c392b"/><stop offset=".5" stop-color="#25231a"/><stop offset="1" stop-color="#13120d"/></linearGradient>' +
        '<linearGradient id="evDoor" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4b5259"/><stop offset=".5" stop-color="#2e3338"/><stop offset="1" stop-color="#1b1f23"/></linearGradient>' +
        '<linearGradient id="evNight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#091220"/><stop offset="1" stop-color="#1e3550"/></linearGradient>' +
        '<radialGradient id="evGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff4b8" stop-opacity=".85"/><stop offset=".45" stop-color="#ffe98f" stop-opacity=".3"/><stop offset="1" stop-color="#ffe98f" stop-opacity="0"/></radialGradient>' +
        '<radialGradient id="evMoon" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#cfe4ff" stop-opacity=".6"/><stop offset="1" stop-color="#cfe4ff" stop-opacity="0"/></radialGradient>' +
      '</defs>' +

      /* 천장 · 벽 · 바닥 */
      '<polygon points="0,0 390,0 240,236 150,236" fill="url(#evCeil)"/>' +
      '<polygon points="0,0 150,236 150,386 0,610" fill="url(#evWallL)"/>' +
      '<polygon points="390,0 240,236 240,386 390,610" fill="url(#evWallR)"/>' +
      '<polygon points="0,610 390,610 240,386 150,386" fill="url(#evFloor)"/>' +
      '<g stroke="#0c0b08" stroke-opacity=".5" stroke-width="1.4" fill="none">' + tiles + '</g>' +

      /* 천장 절전형 형광등 3개 */
      '<g class="ev-fluors">' +
        '<ellipse class="ev-fluor-glow" cx="195" cy="46" rx="96" ry="44" fill="url(#evGlow)"/>' +
        '<ellipse class="ev-fluor-glow" cx="198" cy="110" rx="58" ry="25" fill="url(#evGlow)"/>' +
        '<ellipse class="ev-fluor-glow" cx="198" cy="168" rx="36" ry="15" fill="url(#evGlow)"/>' +
        '<polygon class="ev-fluor" points="150,26 240,26 230,44 160,44" fill="#f4ebb4"/>' +
        '<polygon class="ev-fluor" points="172,98 226,98 220,110 178,110" fill="#f4ebb4"/>' +
        '<polygon class="ev-fluor" points="186,158 212,158 208,168 190,168" fill="#f4ebb4"/>' +
      '</g>' +

      /* 복도 끝 벽 · 창문 · 계단문 */
      '<rect x="150" y="236" width="90" height="150" fill="#4c4a2c"/>' +
      '<rect x="150" y="236" width="90" height="10" fill="#22241a"/>' +
      '<rect x="166" y="262" width="58" height="74" fill="url(#evNight)" stroke="#15170f" stroke-width="4"/>' +
      '<path d="M195 262 V336 M166 299 H224" stroke="#15170f" stroke-width="3"/>' +
      '<circle cx="212" cy="280" r="16" fill="url(#evMoon)"/>' +
      '<circle cx="212" cy="280" r="7" fill="#d8e6ff" opacity=".8"/>' +
      '<rect x="160" y="350" width="30" height="36" fill="#262a26" stroke="#12140f" stroke-width="2"/>' +
      '<circle cx="184" cy="370" r="2" fill="#0b0d0f"/>' +

      /* 왼쪽 벽 철제 방화문 3개 (301·302·303호) */
      '<polygon points="8,47 62,132 62,513 8,594" fill="url(#evDoor)" stroke="#101214" stroke-width="3"/>' +
      '<polygon points="14,66 56,136 56,500 14,570" fill="none" stroke="#1b1f23" stroke-width="2"/>' +
      '<circle cx="52" cy="336" r="4" fill="#0b0d0f"/>' +
      '<polygon points="30,214 52,246 52,296 30,270" fill="#c9c2a2" opacity=".8"/>' +
      '<polygon points="34,224 48,246 48,284 34,266" fill="none" stroke="#8c3b2f" stroke-width="1.4"/>' +
      '<polygon points="66,128 106,187 106,450 66,509" fill="url(#evDoor)" stroke="#101214" stroke-width="3"/>' +
      '<polygon points="72,142 100,184 100,440 72,488" fill="none" stroke="#1b1f23" stroke-width="2"/>' +
      '<circle cx="98" cy="330" r="3" fill="#0b0d0f"/>' +
      '<polygon points="114,198 142,230 142,399 114,438" fill="url(#evDoor)" stroke="#101214" stroke-width="3"/>' +
      '<circle cx="136" cy="330" r="2.2" fill="#0b0d0f"/>' +

      /* 오른쪽 벽 복도 창문(밤하늘) */
      '<polygon points="272,262 352,214 352,420 272,368" fill="url(#evNight)" stroke="#14170f" stroke-width="4"/>' +
      '<path d="M312 238 V394 M272 315 L352 317" stroke="#14170f" stroke-width="4"/>' +
      '<path d="M278 270 L278 362 M346 222 L346 414" stroke="#3c5775" stroke-width="2" opacity=".5"/>' +
      '<polygon points="272,368 352,420 250,524 168,524" fill="#a9c8e8" opacity=".07"/>' +

      /* 자전거 · 폐지 상자 · 신문 뭉치 */
      '<g fill="none" stroke="#0c0e10" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="298" cy="514" r="23"/><circle cx="348" cy="526" r="21"/>' +
        '<path d="M298 514 L320 480 L344 482 L348 526 M320 480 L316 514 L298 514 M316 514 L339 514 M344 482 L340 458 L352 454"/>' +
      '</g>' +
      '<g fill="#231f16" stroke="#0e0d09" stroke-width="2">' +
        '<rect x="300" y="556" width="62" height="40" rx="2"/>' +
        '<rect x="308" y="532" width="44" height="24" rx="2"/>' +
        '<rect x="232" y="566" width="46" height="30" rx="2"/>' +
        '<path d="M312 556 h38 M320 532 h20" stroke="#3b3424" stroke-width="3"/>' +
      '</g>' +
      '<g fill="#2a271c" stroke="#0e0d09" stroke-width="2">' +
        '<rect x="14" y="566" width="52" height="26" rx="2"/>' +
        '<rect x="20" y="548" width="40" height="18" rx="2" fill="#322e20"/>' +
        '<path d="M40 548 v44" stroke="#473f2b" stroke-width="2.5"/>' +
      '</g>' +

      /* 벽 얼룩 · 금간 자국 · 걸레받이 */
      '<g fill="#0d0e0a" opacity=".22">' +
        '<path d="M62 120 Q82 160 72 210 Q66 240 76 270 L68 280 Q56 240 64 200 Q72 160 56 126 Z"/>' +
        '<path d="M300 152 Q320 222 306 292 Q298 342 312 382 L304 390 Q286 342 296 288 Q310 222 292 156 Z"/>' +
      '</g>' +
      '<g stroke="#0d0e0a" stroke-width="1.6" fill="none" opacity=".5">' +
        '<path d="M126 250 l10 14 -6 12 12 18"/>' +
        '<path d="M252 422 l-8 16 6 10 -10 16"/>' +
      '</g>' +
      '<path d="M0 594 L150 384 M390 594 L240 384" stroke="#14150f" stroke-width="5" fill="none"/>' +
    '</svg>';
  }

  /* ------------------------------------------------------------------
     실루엣 공통 뼈대 (viewBox 240×420, 발바닥 y≈402)
     ------------------------------------------------------------------ */
  function head(cx, cy, rx, ry) {
    return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '"/>';
  }
  function legsNormal() {
    return '<path d="M92 248 L88 392 L113 392 L115 250 Z"/>' +
           '<path d="M148 248 L152 392 L127 392 L125 250 Z"/>' +
           '<rect x="82" y="388" width="34" height="14" rx="6"/>' +
           '<rect x="124" y="388" width="34" height="14" rx="6"/>';
  }
  function torsoNormal() {
    return '<path d="M84 118 Q120 104 156 118 L162 250 Q120 262 78 250 Z"/>';
  }
  function armsNormal() {
    return '<path d="M88 122 Q68 132 62 184 L58 238 Q64 246 74 240 L80 184 L94 140 Z"/>' +
           '<path d="M152 122 Q172 132 178 184 L182 238 Q176 246 166 240 L160 184 L146 140 Z"/>';
  }
  function bodyNormal(extra) {
    return '<g fill="' + INK + '">' +
      head(120, 76, 25, 28) +
      '<rect x="109" y="98" width="22" height="18"/>' +
      torsoNormal() + armsNormal() + legsNormal() +
      (extra || '') +
    '</g>';
  }
  function eyes(cx1, cx2, cy, r) {
    return '<circle cx="' + cx1 + '" cy="' + cy + '" r="' + (r || 2.4) + '" fill="' + EYE + '"/>' +
           '<circle cx="' + cx2 + '" cy="' + cy + '" r="' + (r || 2.4) + '" fill="' + EYE + '"/>';
  }

  /* ------------------------------------------------------------------
     정상 주민 10종
     ------------------------------------------------------------------ */
  var RES = {
    /* 택배 기사: 야구모자 + 상자 두 개를 안고 있음 */
    courier: function () {
      return '<g fill="' + INK + '">' +
        head(120, 76, 25, 28) +
        '<path d="M93 60 Q120 38 147 60 L152 70 L88 70 Z"/>' +
        '<path d="M138 64 Q160 64 170 72 L168 78 L138 74 Z"/>' +
        '<rect x="109" y="98" width="22" height="18"/>' + torsoNormal() + legsNormal() +
        '<rect x="68" y="166" width="104" height="88" rx="4"/>' +
        '<rect x="115" y="166" width="10" height="88" fill="#20242b"/>' +
        '<rect x="80" y="184" width="26" height="18" fill="#20242b"/>' +
        '<path d="M88 122 Q62 134 58 186 Q56 210 78 212 L82 196 Q72 192 74 176 L94 140 Z"/>' +
        '<path d="M152 122 Q178 134 182 186 Q184 210 162 212 L158 196 Q168 192 166 176 L146 140 Z"/>' +
      '</g>';
    },
    /* 강아지 산책 이웃: 목줄 + 강아지 */
    dogwalker: function () {
      return bodyNormal() +
        '<path d="M180 232 Q214 272 200 334" fill="none" stroke="' + INK + '" stroke-width="4.5" stroke-linecap="round"/>' +
        '<g fill="' + INK + '">' +
          '<ellipse cx="196" cy="352" rx="34" ry="19"/>' +
          '<ellipse cx="230" cy="330" rx="15" ry="13"/>' +
          '<path d="M223 320 L228 300 L238 318 Z"/>' +
          '<rect x="172" y="362" width="9" height="34" rx="4"/>' +
          '<rect x="186" y="364" width="9" height="32" rx="4"/>' +
          '<rect x="204" y="364" width="9" height="32" rx="4"/>' +
          '<rect x="218" y="362" width="9" height="34" rx="4"/>' +
          '<path d="M164 344 Q144 334 148 312" fill="none" stroke="' + INK + '" stroke-width="7" stroke-linecap="round"/>' +
        '</g>';
    },
    /* 야근 직장인: 넥타이 + 서류 가방 */
    office: function () {
      return bodyNormal() +
        '<path d="M113 122 L127 122 L124 170 L120 184 L116 170 Z" fill="' + INK3 + '"/>' +
        '<path d="M104 116 L120 132 L136 116 L130 112 L120 124 L110 112 Z" fill="#1a2129"/>' +
        '<g fill="' + INK + '">' +
          '<rect x="28" y="224" width="56" height="42" rx="5"/>' +
          '<path d="M44 224 v-10 h20 v10" fill="none" stroke="' + INK + '" stroke-width="5"/>' +
          '<rect x="52" y="234" width="16" height="14" rx="5"/>' +
        '</g>';
    },
    /* 분리수거 어르신: 살짝 굽은 등 + 지팡이 + 폐지 수레 */
    recycle: function () {
      return '<g fill="' + INK + '">' +
        '<circle cx="152" cy="64" r="11"/>' +
        head(132, 82, 23, 25) +
        '<path d="M122 100 L140 104 L136 122 L118 116 Z"/>' +
        '<path d="M84 124 Q116 100 162 122 L166 246 Q122 260 78 248 Z"/>' +
        '<path d="M86 126 Q64 144 60 196 L56 240 Q62 248 72 242 L76 196 L94 142 Z"/>' +
        '<path d="M158 128 Q178 144 182 190 L184 232 Q178 240 168 234 L164 190 L150 144 Z"/>' +
        '<path d="M92 248 L88 392 L113 392 L115 250 Z"/>' +
        '<path d="M148 248 L152 392 L127 392 L125 250 Z"/>' +
        '<rect x="82" y="388" width="34" height="14" rx="6"/>' +
        '<rect x="124" y="388" width="34" height="14" rx="6"/>' +
        '<path d="M56 238 L46 398" fill="none" stroke="' + INK + '" stroke-width="6" stroke-linecap="round"/>' +
        '<rect x="176" y="284" width="58" height="42" rx="2"/>' +
        '<rect x="184" y="246" width="46" height="38" rx="2"/>' +
        '<rect x="190" y="220" width="34" height="26" rx="2" fill="' + INK3 + '"/>' +
        '<path d="M176 326 L176 372 L238 372" fill="none" stroke="' + INK + '" stroke-width="6" stroke-linecap="round"/>' +
        '<circle cx="184" cy="390" r="12" fill="none" stroke="' + INK + '" stroke-width="6"/>' +
        '<circle cx="228" cy="390" r="12" fill="none" stroke="' + INK + '" stroke-width="6"/>' +
      '</g>';
    },
    /* 편의점 봉투 학생: 후드티 + 이어폰 + 봉투 */
    student: function () {
      return '<g fill="' + INK + '">' +
        '<path d="M90 100 Q118 68 150 100 Q154 114 142 116 L98 116 Q86 114 90 100 Z" fill="' + INK2 + '"/>' +
        head(120, 76, 25, 28) +
        '<rect x="109" y="98" width="22" height="18"/>' + torsoNormal() + armsNormal() + legsNormal() +
        '<path d="M92 72 Q120 42 148 72" fill="none" stroke="' + INK + '" stroke-width="5"/>' +
        '<circle cx="92" cy="82" r="8"/><circle cx="148" cy="82" r="8"/>' +
        '<path d="M96 196 h48" stroke="#1a2028" stroke-width="3"/>' +
        '<path d="M166 240 Q196 236 202 268 L208 320 Q184 330 164 318 L162 270 Q160 248 166 240 Z"/>' +
        '<path d="M174 246 Q176 228 186 226 Q196 228 198 246" fill="none" stroke="' + INK + '" stroke-width="4"/>' +
        '<rect x="168" y="284" width="38" height="9" fill="#1d232b"/>' +
      '</g>';
    },
    /* 장 본 아주머니: 양손 장바구니 + 앞치마 + 쪽머리 */
    grocery: function () {
      return '<g fill="' + INK + '">' +
        '<circle cx="120" cy="42" r="13"/>' +
        head(120, 76, 25, 28) +
        '<rect x="109" y="98" width="22" height="18"/>' + torsoNormal() + armsNormal() + legsNormal() +
        '<path d="M98 158 H142 L148 244 Q120 252 92 244 Z" fill="#11151b"/>' +
        '<path d="M56 238 Q30 242 28 276 L26 320 Q48 330 68 316 L68 276 Q68 250 56 238 Z"/>' +
        '<path d="M42 242 Q42 224 52 222 Q62 224 62 242" fill="none" stroke="' + INK + '" stroke-width="4"/>' +
        '<rect x="34" y="282" width="30" height="8" fill="#1d232b"/>' +
        '<path d="M184 238 Q210 242 212 276 L214 320 Q192 330 172 316 L172 276 Q172 250 184 238 Z"/>' +
        '<path d="M198 242 Q198 224 188 222 Q178 224 178 242" fill="none" stroke="' + INK + '" stroke-width="4"/>' +
        '<rect x="176" y="282" width="30" height="8" fill="#1d232b"/>' +
      '</g>';
    },
    /* 아이와 함께: 어른 + 손잡고 선 아이 */
    parent: function () {
      return '<g fill="' + INK + '">' +
        head(120, 76, 25, 28) +
        '<rect x="109" y="98" width="22" height="18"/>' + torsoNormal() + armsNormal() + legsNormal() +
        '<ellipse cx="208" cy="258" rx="19" ry="20"/>' +
        '<circle cx="190" cy="244" r="8"/><circle cx="226" cy="244" r="8"/>' +
        '<path d="M188 276 Q208 266 228 276 L232 344 Q208 350 184 344 Z"/>' +
        '<rect x="192" y="342" width="11" height="52" rx="4"/>' +
        '<rect x="212" y="342" width="11" height="52" rx="4"/>' +
        '<rect x="186" y="388" width="20" height="12" rx="5"/><rect x="210" y="388" width="20" height="12" rx="5"/>' +
        '<path d="M176 230 Q194 240 198 270" fill="none" stroke="' + INK + '" stroke-width="9" stroke-linecap="round"/>' +
      '</g>';
    },
    /* 늦은 학원생: 작은 키 + 책가방 + 학원 가방 */
    kid: function () {
      return '<g transform="translate(120 402) scale(0.68) translate(-120 -402)">' +
        '<g fill="' + INK + '">' +
          '<path d="M82 122 Q56 136 58 208 Q60 222 76 220 L86 210 L88 140 Z"/>' +
          head(120, 76, 25, 28) +
          '<path d="M94 68 Q120 40 146 68 L146 60 Q120 30 94 60 Z"/>' +
          '<rect x="109" y="98" width="22" height="18"/>' + torsoNormal() + armsNormal() + legsNormal() +
          '<path d="M100 124 Q92 160 94 200" stroke="#1a2028" stroke-width="4" fill="none"/>' +
          '<rect x="176" y="228" width="26" height="34" rx="4"/>' +
          '<path d="M181 228 Q189 212 197 228" fill="none" stroke="' + INK + '" stroke-width="4"/>' +
        '</g>' +
      '</g>';
    },
    /* 치킨 배달원: 헬멧 + 보온 가방 */
    chicken: function () {
      return '<g fill="' + INK + '">' +
        '<circle cx="120" cy="72" r="32"/>' +
        '<path d="M96 70 Q120 56 144 70 L142 86 Q120 76 98 86 Z" fill="' + INK3 + '"/>' +
        '<rect x="109" y="98" width="22" height="18"/>' + torsoNormal() + legsNormal() +
        '<path d="M88 122 Q68 132 62 184 L58 238 Q64 246 74 240 L80 184 L94 140 Z"/>' +
        '<rect x="138" y="172" width="82" height="80" rx="10"/>' +
        '<rect x="146" y="190" width="66" height="10" fill="' + INK3 + '"/>' +
        '<path d="M166 172 Q178 152 190 172" fill="none" stroke="' + INK + '" stroke-width="6"/>' +
        '<path d="M152 122 Q178 132 186 172 L188 214 Q182 224 170 218 L162 176 L146 140 Z"/>' +
      '</g>';
    },
    /* 우산 쓴 이웃: 접이식 우산 */
    umbrella: function () {
      return '<g fill="' + INK + '">' +
        '<rect x="147" y="10" width="6" height="20" rx="3"/>' +
        '<path d="M62 104 Q150 6 238 104 Q216 90 194 102 Q172 88 150 102 Q128 88 106 102 Q84 90 62 104 Z"/>' +
        head(120, 78, 24, 27) +
        '<rect x="109" y="100" width="22" height="16"/>' + torsoNormal() + legsNormal() +
        '<path d="M88 122 Q68 132 62 184 L58 238 Q64 246 74 240 L80 184 L94 140 Z"/>' +
        '<rect x="147" y="98" width="6" height="142" rx="3"/>' +
        '<path d="M152 122 Q174 134 170 190 Q166 224 150 232 L144 220 Q158 208 160 186 L146 140 Z"/>' +
        '<ellipse cx="150" cy="230" rx="11" ry="8"/>' +
      '</g>';
    }
  };

  /* ------------------------------------------------------------------
     한국형 괴담 · 이상현상 15종
     ------------------------------------------------------------------ */
  var GHO = {
    /* 01 긴 목 손님 */
    longneck: function () {
      return '<g fill="' + INK + '">' +
        head(120, 26, 23, 26) +
        '<path d="M110 134 L112 40 Q120 28 128 40 L130 134 Z"/>' +
        torsoNormal() + armsNormal() + legsNormal() +
      '</g>' +
      '<path d="M113 62 h14 M112 82 h16 M113 102 h14" stroke="' + INK3 + '" stroke-width="2.5" fill="none"/>' +
      eyes(112, 129, 25, 2.6);
    },
    /* 02 긴 팔 손님 */
    longarms: function () {
      return '<g fill="' + INK + '">' +
        head(120, 76, 25, 28) +
        '<rect x="109" y="98" width="22" height="18"/>' + torsoNormal() +
        '<path d="M88 122 Q62 132 56 200 L48 372 Q44 392 58 396 L70 388 L72 300 L80 200 L94 140 Z"/>' +
        '<path d="M152 122 Q178 132 184 200 L192 372 Q196 392 182 396 L170 388 L168 300 L160 200 L146 140 Z"/>' +
        legsNormal() +
      '</g>' +
      '<path d="M50 392 v-22 M58 396 v-26 M66 392 v-22 M190 392 v-22 M182 396 v-26 M174 392 v-22" stroke="' + INK + '" stroke-width="4" stroke-linecap="round" fill="none"/>' +
      eyes(111, 129, 74, 2.4);
    },
    /* 03 꺾인 고개 손님 */
    tilted: function () {
      return '<g fill="' + INK + '">' +
        '<path d="M106 116 Q116 102 130 94 L140 104 Q128 112 118 124 Z"/>' +
        torsoNormal() + armsNormal() + legsNormal() +
      '</g>' +
      '<g fill="' + INK + '" transform="rotate(74 142 96)">' + head(142, 70, 23, 27) + '</g>' +
      '<path d="M150 104 Q162 160 152 224 Q146 250 136 262" fill="none" stroke="' + INK + '" stroke-width="9" stroke-linecap="round"/>' +
      '<path d="M163 112 Q174 168 166 230" fill="none" stroke="' + INK + '" stroke-width="6" stroke-linecap="round"/>' +
      '<circle cx="150" cy="104" r="2.4" fill="' + EYE + '"/>';
    },
    /* 04 우산 얼굴 없는 손님 */
    umbrellaGhost: function () {
      return '<g fill="' + INK + '">' +
        '<rect x="117" y="8" width="6" height="20" rx="3"/>' +
        '<path d="M26 122 Q120 4 214 122 Q190 104 165 120 Q142 102 120 120 Q98 102 75 120 Q52 104 26 122 Z"/>' +
        '<path d="M104 122 L100 138 Q120 150 140 138 L136 122 Z" fill="' + INK2 + '"/>' +
        '<path d="M82 134 Q120 118 158 134 L166 256 Q120 268 74 256 Z"/>' +
        '<path d="M86 138 Q64 148 60 196 L58 240 Q64 248 74 242 L80 196 L96 152 Z"/>' +
        '<path d="M154 138 Q172 148 176 190 L170 230 Q164 238 154 232 L156 190 L144 152 Z"/>' +
        '<rect x="117" y="112" width="6" height="136" rx="3"/>' +
        '<ellipse cx="120" cy="232" rx="10" ry="8"/>' +
        legsNormal() +
      '</g>' +
      '<path d="M34 124 v16 M58 112 v14 M80 122 v18 M160 122 v18 M182 110 v16 M206 124 v16" stroke="#3a5f80" stroke-width="2.5" stroke-linecap="round" opacity=".7" fill="none"/>';
    },
    /* 05 떠 있는 택배 상자 */
    floatBox: function () {
      return '<g transform="rotate(-3 120 220)">' +
        '<g fill="' + INK + '">' +
          head(120, 76, 25, 28) +
          '<path d="M93 60 Q120 38 147 60 L152 70 L88 70 Z"/>' +
          '<path d="M138 64 Q160 64 170 72 L168 78 L138 74 Z"/>' +
          '<rect x="109" y="98" width="22" height="18"/>' + torsoNormal() +
          '<rect x="68" y="166" width="104" height="88" rx="4"/>' +
          '<rect x="115" y="166" width="10" height="88" fill="#20242b"/>' +
          '<rect x="80" y="184" width="26" height="18" fill="#20242b"/>' +
          '<path d="M88 122 Q62 134 58 186 Q56 210 78 212 L82 196 Q72 192 74 176 L94 140 Z"/>' +
          '<path d="M152 122 Q178 134 182 186 Q184 210 162 212 L158 196 Q168 192 166 176 L146 140 Z"/>' +
          '<path d="M94 248 L98 320 L112 320 L115 250 Z"/>' +
          '<path d="M146 248 L142 320 L128 320 L125 250 Z"/>' +
          '<rect x="92" y="316" width="30" height="13" rx="6"/>' +
          '<rect x="126" y="316" width="30" height="13" rx="6"/>' +
        '</g>' +
      '</g>' +
      '<path d="M104 346 v16 M136 348 v16" stroke="' + INK + '" stroke-width="3" stroke-linecap="round" opacity=".45" fill="none"/>';
    },
    /* 06 복도 기어오는 것 */
    crawler: function () {
      return '<g fill="' + INK + '">' +
        '<path d="M36 338 Q92 292 170 312 Q214 324 220 356 Q188 392 104 386 Q50 380 36 338 Z"/>' +
        '<ellipse cx="46" cy="332" rx="27" ry="23"/>' +
        '<path d="M22 330 Q8 372 20 404 L34 404 Q26 372 36 342 Z"/>' +
        '<path d="M60 356 Q46 384 30 400 L42 404 Q64 390 78 362 Z"/>' +
        '<path d="M96 380 Q90 394 72 404 L86 406 Q110 398 118 382 Z"/>' +
        '<path d="M150 382 Q160 394 178 402 L190 396 Q172 388 164 376 Z"/>' +
        '<path d="M206 342 Q228 362 232 392 L218 394 Q212 370 194 354 Z"/>' +
      '</g>' +
      eyes(36, 52, 326, 2.4);
    },
    /* 07 빨간 마스크 */
    redmask: function () {
      return '<g fill="' + INK + '">' +
        '<path d="M90 66 Q120 34 150 66 L160 170 Q146 150 142 104 L98 104 Q94 150 80 170 Z"/>' +
        head(120, 76, 25, 28) +
        '<rect x="109" y="98" width="22" height="18"/>' + torsoNormal() + armsNormal() + legsNormal() +
      '</g>' +
      '<rect x="98" y="62" width="44" height="30" rx="10" fill="' + RED + '"/>' +
      '<path d="M98 72 L82 66 M142 72 L158 66" stroke="' + RED + '" stroke-width="3.5" fill="none"/>' +
      '<path d="M110 66 v22 M120 64 v26 M130 66 v22" stroke="#7d1812" stroke-width="2" fill="none"/>' +
      '<rect x="105" y="56" width="10" height="4" rx="2" fill="' + INK + '"/>' +
      '<rect x="125" y="56" width="10" height="4" rx="2" fill="' + INK + '"/>';
    },
    /* 08 찢어진 입 */
    tornmouth: function () {
      return '<g fill="' + INK + '">' +
        head(120, 74, 27, 29) +
        '<rect x="109" y="98" width="22" height="18"/>' + torsoNormal() + armsNormal() + legsNormal() +
      '</g>' +
      '<path d="M86 82 Q120 102 154 82 Q146 122 120 120 Q94 122 86 82 Z" fill="#1d0709"/>' +
      '<path d="M94 86 L102 98 L108 88 L116 100 L124 88 L132 100 L140 88 L148 86" fill="none" stroke="' + TEETH + '" stroke-width="3.2" stroke-linecap="round"/>' +
      eyes(107, 133, 60, 3) +
      '<path d="M58 238 v14 M64 241 v12 M72 239 v12 M182 238 v14 M176 241 v12 M168 239 v12" stroke="' + INK + '" stroke-width="3.5" stroke-linecap="round" fill="none"/>';
    },
    /* 09 낡은 교복 */
    uniform: function () {
      return '<g fill="' + INK + '">' +
        '<path d="M94 60 Q80 110 86 176 Q90 200 100 196 Q102 130 104 84 Z"/>' +
        '<path d="M146 60 Q160 110 154 176 Q150 200 140 196 Q138 130 136 84 Z"/>' +
        head(120, 76, 25, 28) +
        '<rect x="109" y="98" width="22" height="18"/>' +
        '<path d="M88 118 Q120 106 152 118 L156 208 H84 Z"/>' +
        armsNormal() +
        '<path d="M84 204 H156 L174 300 H66 Z"/>' +
        '<path d="M96 298 L92 372 L98 388 L106 372 L110 298 Z"/>' +
        '<path d="M144 298 L148 372 L142 388 L134 372 L130 298 Z"/>' +
        '<path d="M98 118 L120 152 L142 118 L134 114 L120 138 L106 114 Z" fill="#161b22"/>' +
        '<path d="M114 146 L120 160 L126 146 L120 150 Z" fill="#222933"/>' +
      '</g>';
    },
    /* 10 소복 처녀 */
    hanbok: function () {
      return '<g fill="' + PALE + '">' +
        '<path d="M86 194 Q60 300 40 398 H200 Q180 300 154 194 Z"/>' +
        '<path d="M86 116 Q120 102 154 116 L160 200 Q120 212 80 200 Z"/>' +
        '<path d="M88 124 Q62 140 56 196 Q54 214 66 220 L80 214 Q74 178 94 142 Z"/>' +
        '<path d="M152 124 Q178 140 184 196 Q186 214 174 220 L160 214 Q166 178 146 142 Z"/>' +
      '</g>' +
      '<path d="M104 120 Q120 138 136 120" fill="none" stroke="#b9b3a4" stroke-width="5"/>' +
      '<path d="M114 142 L120 176 L126 142 Z" fill="#7a2a2a"/>' +
      '<g fill="' + INK + '">' +
        '<path d="M92 66 Q120 28 148 66 L156 180 Q140 200 134 170 L132 96 L108 96 L106 170 Q100 200 84 180 Z"/>' +
      '</g>' +
      '<ellipse cx="120" cy="76" rx="20" ry="24" fill="#cfcabd"/>' +
      '<path d="M98 68 Q120 38 142 68 Q132 56 120 63 Q108 56 98 68 Z" fill="' + INK + '"/>' +
      '<circle cx="112" cy="80" r="3.4" fill="' + INK + '"/><circle cx="128" cy="80" r="3.4" fill="' + INK + '"/>' +
      '<ellipse cx="120" cy="92" rx="4.5" ry="6" fill="#0b0d10"/>';
    },
    /* 11 젖은 아낙 */
    wet: function () {
      return '<g fill="' + INK + '">' +
        '<path d="M92 58 Q120 34 148 58 L158 276 Q136 292 120 286 Q104 292 82 276 Z"/>' +
        '<path d="M92 130 Q120 112 148 130 L150 300 Q120 314 90 300 Z"/>' +
        '<path d="M92 134 Q70 146 66 200 L64 270 Q70 280 80 274 L82 200 L98 148 Z"/>' +
        '<path d="M148 134 Q168 146 174 200 L178 268 Q172 280 162 274 L158 200 L142 148 Z"/>' +
        '<path d="M94 300 L90 394 L112 394 L114 302 Z"/>' +
        '<path d="M146 300 L150 394 L128 394 L126 302 Z"/>' +
        '<rect x="84" y="390" width="32" height="13" rx="6"/>' +
        '<rect x="124" y="390" width="32" height="13" rx="6"/>' +
      '</g>' +
      '<ellipse cx="120" cy="402" rx="74" ry="9" fill="#0b1118"/>' +
      '<path d="M68 288 v30 M86 296 v22 M166 284 v34 M150 294 v20 M120 292 v24" stroke="' + INK + '" stroke-width="3.5" stroke-linecap="round" fill="none"/>' +
      eyes(112, 128, 90, 2.3);
    },
    /* 12 쌍둥이 */
    twins: function () {
      return '<g fill="' + INK + '">' +
        head(100, 80, 23, 25) +
        head(143, 70, 22, 24) +
        '<rect x="100" y="98" width="20" height="18"/>' +
        '<rect x="134" y="88" width="18" height="18"/>' +
        '<path d="M84 122 Q122 102 162 120 L170 252 Q122 266 74 252 Z"/>' +
        '<path d="M86 124 Q64 136 60 190 L58 238 Q64 246 74 240 L80 190 L96 140 Z"/>' +
        '<path d="M160 122 Q182 134 186 190 L188 238 Q182 246 172 240 L166 190 L150 140 Z"/>' +
        '<path d="M114 146 Q104 200 106 268 Q112 276 122 268 Q120 204 128 148 Z"/>' +
        '<path d="M92 250 L90 392 L114 392 L116 252 Z"/>' +
        '<path d="M148 252 L150 392 L126 392 L124 250 Z"/>' +
        '<rect x="82" y="388" width="34" height="14" rx="6"/>' +
        '<rect x="124" y="388" width="34" height="14" rx="6"/>' +
      '</g>' +
      eyes(93, 107, 80, 2.4) + eyes(136, 150, 70, 2.4);
    },
    /* 13 휠체어 할머니 */
    wheelchair: function () {
      return '<g fill="none" stroke="' + INK + '">' +
        '<circle cx="122" cy="336" r="58" stroke-width="10"/>' +
        '<path d="M122 280 v112 M68 336 h108 M84 298 L160 374 M160 298 L84 374" stroke-width="3"/>' +
        '<circle cx="196" cy="380" r="15" stroke-width="7"/>' +
        '<path d="M86 250 L86 350 L122 350 M86 320 L176 320 L186 376 M176 320 L188 250" stroke-width="8" stroke-linecap="round"/>' +
      '</g>' +
      '<g fill="' + INK + '">' +
        '<path d="M92 168 Q116 152 138 174 L150 262 L96 270 Z"/>' +
        '<g transform="rotate(64 116 178)">' + head(116, 158, 21, 24) + '</g>' +
        '<circle cx="88" cy="176" r="10"/>' +
        '<path d="M138 188 Q168 214 168 260 Q160 270 150 262 Q148 224 128 204 Z"/>' +
        '<path d="M96 268 Q146 254 178 276 L172 318 Q128 322 96 314 Z"/>' +
      '</g>' +
      '<path d="M150 210 Q158 240 150 266" fill="none" stroke="' + INK + '" stroke-width="7" stroke-linecap="round"/>';
    },
    /* 14 천장에 매달린 것 (문 위 천장에서 거꾸로) */
    hanging: function () {
      return '<g fill="' + INK + '">' +
        '<path d="M100 0 L104 56 L118 56 L118 0 Z"/>' +
        '<path d="M140 0 L136 56 L122 56 L122 0 Z"/>' +
        '<rect x="94" y="0" width="28" height="12" rx="4"/>' +
        '<rect x="118" y="0" width="28" height="12" rx="4"/>' +
        '<path d="M84 52 Q120 42 156 52 L160 182 Q120 194 80 182 Z"/>' +
        '<path d="M88 56 Q62 70 58 130 L54 250 Q60 260 72 252 L78 140 L96 78 Z"/>' +
        '<path d="M152 56 Q178 70 182 130 L186 250 Q180 260 168 252 L162 140 L146 78 Z"/>' +
        '<rect x="109" y="176" width="22" height="24"/>' +
        head(120, 220, 25, 27) +
        '<path d="M96 230 Q88 290 98 330 Q104 350 112 356 L118 350 Q110 320 112 296 Q120 320 128 296 Q130 320 124 350 L130 356 Q138 350 144 330 Q154 290 144 230 Z"/>' +
      '</g>' +
      '<path d="M58 252 L60 284 M66 254 L66 282 M74 250 L74 276 M182 252 L180 284 M174 254 L174 282 M166 250 L166 276" stroke="' + INK + '" stroke-width="4" stroke-linecap="round" fill="none"/>' +
      eyes(112, 128, 216, 2.6);
    },
    /* 15 그림자 없는 손님 */
    noshadow: function () {
      return '<g fill="' + INK + '">' +
        '<ellipse cx="120" cy="30" rx="32" ry="7"/>' +
        '<path d="M94 30 Q94 6 120 6 Q146 6 146 30 Z"/>' +
        head(120, 58, 20, 23) +
        '<rect x="112" y="78" width="16" height="20"/>' +
        '<path d="M94 98 Q120 88 146 98 L152 280 Q120 292 88 280 Z"/>' +
        '<path d="M96 100 Q70 112 64 170 L58 350 Q54 372 66 376 L76 368 L80 280 L92 140 Z"/>' +
        '<path d="M144 100 Q170 112 176 170 L182 350 Q186 372 174 376 L164 368 L160 280 L148 140 Z"/>' +
        '<path d="M100 282 L98 392 L114 392 L118 284 Z"/>' +
        '<path d="M142 282 L144 392 L128 392 L124 284 Z"/>' +
        '<rect x="92" y="388" width="28" height="13" rx="5"/>' +
        '<rect x="122" y="388" width="28" height="13" rx="5"/>' +
      '</g>' +
      eyes(113, 128, 56, 2.8);
    }
  };

  function figure(slot) {
    var type = slot && slot.art && slot.art.type;
    var isGhost = !!(slot && slot.cues);
    var inner;
    if (isGhost && GHO[type]) inner = GHO[type]();
    else if (RES[type]) inner = RES[type]();
    else inner = bodyNormal();
    return '<svg class="fig-svg-inner" viewBox="0 0 240 420" preserveAspectRatio="xMidYMax meet" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + inner + '</svg>';
  }

  window.ELEV_ART = { corridor: corridor, figure: figure };
})();
