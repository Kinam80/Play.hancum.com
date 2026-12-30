# 🎫 골목 제기왕 (+ 제기차기) — `/games/jegi/` 샘플 체험판

한국 민속놀이 **제기차기**를 1버튼(탭) 타이밍 아케이드로 만든 정적 웹게임입니다.
권희재(`@kwonhuijae99`)님 측 기획서 `play-hancum-new-game-proposal.md` · `game-spec.json` v1.0을 그대로 구현했습니다.

- **100% 한국형 오리지널 · 저작권 위험 0%**: 코드·Canvas 그래픽·WebAudio 합성음·카피·등급명 모두 신규 작성. 외부 이미지·폰트·음원·라이브러리·SDK **0**
- **로그인·서버·비용 0원**: 정적 HTML/CSS/JS/Canvas + `localStorage`(+`sessionStorage` 도전장) + Web Audio 합성 SFX
- **부제 병기**: 로고 아래 `제기차기 · 탁! 떨어지기 전에 탭` — '제기' 은어 오해 방지
- **첫 실행 3킥 연습**: `제기가 신발 위로 내려오면 탭!` 안내 + Kick Zone에 제기가 들어오면 붉은 `탭!` 펄스 (건너뛰기 가능)
- `/games/jegi/` 안에서만 완결되는 **단독 샘플** — `index.html`·`games.js`·`portal.js`·`sitemap.xml`·`ranking.js` 무수정, `noindex, nofollow` + `샘플 체험판` 배지
- 좌측 상단 `전체 게임`(`../../`, 공용 `exit.css`) · `visits.js(data-game="jegi")` · `hancum-track.js` 연결

## 조작

- **화면 아무 곳이나 탭(pointerdown, 지연 0ms)** — 제기가 Kick Zone 안에 있고 **내려오는 중(vy>0)** 이면 킥 성공
- 데스크톱: 마우스 클릭 또는 `Space` / `Enter`
- 첫 `pointerId`만 사용(멀티터치 두 번째 손가락 무시) · 드래그 없음 · `touch-action: manipulation`
- 백그라운드 전환(`visibilitychange`): 타이머·물리 정지, 복귀 시 **0.6초 "이어서!" 카운트인** 후 재개

## 판정 · 물리 (논리 좌표 390×844)

| 항목 | 값 |
|---|---|
| 발 중심 / 신발 윗선 / 지면 | `FOOT_X=195` · `KICK_LINE_Y=750` · `GROUND_Y=806` |
| Kick Zone | `|x−195| ≤ 54`(141~249) · `560 ≤ y ≤ 800` · `vy>0` |
| PERFECT | Kick Zone 안이면서 `|x−195| ≤ 18`(177~213) |
| 놓침 | 제기 중심 `y ≥ 788` (`GROUND_Y−18`) |
| 헛발 | 조건 밖 탭 → 스턴 0.30초 · 콤보 리셋 · 놓침 아님 |
| 킥 물리 | `vy = −810×speedMul`, `g = 1250×speedMul²` → **정점 262.44px 고정, 체공 1.296/speedMul** |
| speedMul | `min(1 + 0.05×floor(combo/5), 1.8)` (5킥마다 +5%, 80+ 상한 1.8) |
| 좌우 흔들림 | `vx = wind + rand(−60,60)` · PERFECT `wind×0.5 + rand×0.4` · 벽(36~354) 반발 1.0 |
| 바람 | ±55px/s, 8킥마다 새 값 · **첫 5킥은 ±15 이하** · 시드 전용 RNG 스트림(같은 시드 = 같은 바람 순서) |
| 서브/리스폰 | 첫 낙하 y=150 · 놓침 뒤 0.70초 후 y=170 · 시드 PRNG(mulberry32) |
| dt | 물리 `min(dt, 1/30)` · 타이머는 실경과 누적 |

### 기획 스펙과 다르게 둔 두 가지 (공정성 보정 — README 명시)

1. **서브 착지 보정**: 스펙의 `x = 195 + rand(−120,120)` 그대로면 서브의 50% 이상이 Kick Zone 밖(±54)에 떨어져 **아무것도 못 하고 놓침**이 됩니다. 그래서 `landX = 195 + rand(−48,48)`로 발 위 착지점을 먼저 정하고 `spawnX = landX − wind × tFall`로 스폰 위치를 계산합니다(여전히 시드 결정적).
2. **킥 착지 보정(`ensureReachable`)**: 바람·랜덤 vx로 다음 착지 예상 x가 Kick Zone(±54)을 벗어나면 존 안쪽 경계(145~245)로만 살짝 밀어 줍니다. **손으로 조절할 수단이 없는 요소 때문에 영영 닿지 못하는 강제 놓침**을 없애기 위함이며, PERFECT의 안정성·점수 우위는 그대로입니다.
3. **시드 자릿수**: 스펙 표에는 `s` 최대 99,999,999로 적혀 있으나 같은 스펙의 예시 URL이 `s=731204915`(9자리)라서, 파싱·생성 모두 **0~999,999,999(9자리)** 을 허용합니다. 새 런의 시드는 0~99,999,999 범위에서 생성됩니다.
4. 이 밖에 `sitemap`·대문 그리드·카테고리('순발력') 등록과 `postMessage` 완료 이벤트 연동은 기획서상 1차 제외/브리프상 무수정 대상이라 하지 않았습니다.

## 3모드

| 모드 | 키 | 제한 시간 | 놓침 한도 | 특징 |
|---|---|---|---|---|
| **한 판 60초** | `basic` / `b` | 60.0초 | 3회 | 무실점 클리어 보너스 **+100** |
| **헐랭이** | `challenge` / `c` | 없음(경과 표시) | 1회 | 속도 상한 1.8배까지 가속 · 최고 콤보 도전 · 보너스 0 |
| **오늘의 제기** | `daily` / `d` | 60.0초 | 3회 | 날짜 시드 `YYYYMMDD`(KST) → 오늘 모두 같은 바람 · 오늘 최고만 기록 |

## 점수 · 등급

- `콤보 c ← c+1`(킥 성공 시) · `mult(c) = 1 + 0.25×min(floor(c/5), 4)` → 1.00/1.25/1.50/1.75/2.00(c≥20)
- `킥 점수 = round((10 + PERFECT?5:0) × mult(c))` · 최대 30점(c≥20 PERFECT)
- `최종 = Σ킥 점수 + (무실점 && basic|daily ? 100 : 0)`
- 등급 6단계: `0~199 제기가 나를 떠났다` · `200~449 문방구 구경꾼` · `450~799 골목 제기 소년` · `800~1199 제기 명인` · `1200~1999 헐랭이` · `2000+ 골목 제기왕`
- 콤보 리셋: 놓침·헛발

## 공유 · 도전장 (서버 0)

- **공유 버튼 하나(`공유하기`)**: 항상 *그 모드의 최고 기록*으로 문구·링크 생성 → `navigator.share`(파일 공유 지원 시 카드 PNG 포함) 또는 클립보드 복사 + 결과 카드 PNG 다운로드
- 결과 카드: Canvas 2D **1080×1350** (스토리 1080×1920 옵션 `story:true`) — 한지 `#F6EFDD` · 단청 적 `#D2452F`/청 `#2F6B4F`/황 `#E2A93B` · 점수·등급 도장·3칸 통계·밈·날짜·URL. 외부 이미지·폰트 0 → `canvas.toBlob('image/png')`
- 도전장 URL: `https://play.hancum.com/games/jegi/?v=1&m=<b|c|d>&s=<시드>&t=<점수>&k=<개수>&c=<콤보>&n=<퍼센트 인코딩 닉네임>` (`n`은 맨 뒤 — 채팅앱이 이름에서 링크를 끊어도 점수는 남음)
- 검증: 범위 밖·형식 위반 파라미터는 **그 항목만 무시** · 닉네임은 `[가-힣A-Za-z0-9_ ]` 8자 이하, `<>"'&;` 포함 시 통째로 폐기, 모든 표시는 `textContent`(HTML 주입 불가)
- 수신: 홈 배너 `찬드 님의 기록 812점 (47개) — 넘어 보세요!` → 도전하기 → **같은 시드(같은 바람)·목표 점수**로 플레이 → HUD `목표 812` → 결과 비교 배너 `찬드 812점 vs 나 905점 — 이겼다! 🎉` / 도전 성공 공유 문구 / 원래 보낸 사람에게 역도전 링크(`도전장 만들기`)
- 도전장 소비: URL로 들어오면 `sessionStorage`(`hancum.jegi.v1.incoming`)에 1회용 저장, 판 시작 시 소비

## 저장 (`localStorage` 키 `hancum.jegi.v1.*`)

| 키 | 내용 |
|---|---|
| `best.basic` / `best.challenge` / `best.daily` | `{score,kicks,maxCombo,perfects,misses,at[,durationSec/date]}` — daily는 오늘 날짜만 인정 |
| `rank.basic` / `.challenge` / `.daily` | `[{score,kicks,maxCombo,at,name}]` 최대 5 · 동점은 개수→최고 콤보 순 |
| `settings` | `{sound:true,haptic:true,nickname:""}` (닉네임 최대 8자) |
| `stats` | `{plays,lastPlayDate,streak}` — 연속 출석 끈(🔥 N일 연속, 2일+) |
| `tut` | 첫 실행 3킥 연습 완료 플래그 |
| `sessionStorage: incoming` | 도전장 1회용 |

`localStorage`/`sessionStorage` 접근이 막히면(시크릿 모드 등) **메모리 저장으로 자동 대체**하고 게임은 정상 진행됩니다. 서버 전송 없음.

## 파일

```
games/jegi/
  index.html            마크업 + OG 메타(고정) + 인라인 SVG
  style.css             한지·단청 테마 · 390×844 스크롤 0 · 강제 다크 3중 방어 · reduced-motion
  js/storage.js         window.JegiStorage — localStorage 래퍼(메모리 대체)
  js/audio.js           window.JegiAudio — WebAudio 합성음 6종 + 클릭음
  js/game.js            window.JegiEngine — 물리·판정·점수·시드·상태(순수 로직, DOM 없음)
  js/share.js           window.JegiShare — 공유 문구·URL 검증/생성·결과 카드 Canvas
  js/main.js            화면·입력·상태 머신·캔버스 렌더·공유 UI·QA 훅(window.__jegi)
  assets/og-jegi.png    OG 이미지 1200×630 (PIL 도형·글자, make_og.py)
  assets/icon.svg       파비콘 48×48
  tools/test_engine.py  규칙·저장·공유 단위 테스트 107개
  tools/qa_local.py     로컬/라이브 Playwright QA 175개
  tools/make_og.py      OG 이미지 생성 스크립트
  README.md
```

## 사운드 (전부 합성, 음원 파일 0)

`kick` triangle 220→110Hz 90ms + noise 30ms · `perfect` sine 880Hz 120ms + 1320Hz 60ms · `whiff` square 140Hz 60ms · `miss` noise lowpass 400Hz 200ms · `countdownTick` sine 600Hz 40ms · `result` chime 523→659→784Hz · masterGain 0.25. 소리는 첫 `pointerdown`에서 `AudioContext.resume()`, **OFF면 컨텍스트를 만들지 않음**, 설정 저장. 진동은 Android `navigator.vibrate`(킥 10ms · 놓침 [15,30,15]).

## 디자인 · 접근성

- 겨울 골목 배경(한지 하늘·눈·먼 지붕·문방구 간판·담벼락·포스터)은 시드 고정 절차 그래픽으로 1회 캐시
- 제기 = 엽전(둥근 동전 + 네모 구멍) + 단청 3색 한지 끈 5가닥 · 신발 = 흰 운동화 + 단청 줄무늬
- 낙하 예상 착지선 점선 + 발 위치 타원(초보자도 1초 이해), 첫 연습에는 `탭!` 펄스 추가
- `prefers-reduced-motion: reduce` → 화면 흔들림·파티클 생략 · 키보드 포커스 링 · `aria-live="polite"` 피드백
- 강제 다크 3중 방어: `<meta name="color-scheme" content="light only">` + `supported-color-schemes` + CSS `color-scheme: light only !important; forced-color-adjust: none` + `@media (prefers-color-scheme: dark)` 고정 색

## QA 결과 (2026-12-30)

- `python3 games/jegi/tools/test_engine.py` → **107/107 PASS**
  (상수·모드·speedMul/comboMult/kickScore 표·체공·정점·등급 경계·classifyTap 경계 141/177/213/249 · 560/800 · vy≤0 · KST 시드/날짜 · PRNG · 서브 착지 60시드 · 결정성 · 헛발/놓침/리스폰 · 60초 타이머 60.000초 · 무실점 +100 · 헐랭이 1놓침 종료 · 저장소·랭크·연속 출석 끈 · 도전장 파싱/변조/왕복 · 카드 PNG 1080×1350)
- `python3 games/jegi/tools/qa_local.py` (로컬 390×844) → **175/175 PASS**
  (홈·연습 3킥·카운트다운 3→2→1→탁!·타이머 실측 1.10초·실제 터치 킥/헛발/놓침/멀티터치 무시·결과·공유 클립보드+카드 PNG·도전장 모달·다시 하기·헐랭이·오늘의 제기·도전장 수신/비교 배너/도전 성공·변조 URL·저장소 차단·다크 모드·reduced-motion·360×780/430×932/1280×800 스크롤 0·용량 gzip 34.1KB ≤ 60KB·콘솔 에러 0·외부 도메인 요청 0)
- `python3 games/jegi/tools/qa_local.py live` → 라이브 `https://play.hancum.com/games/jegi/` 동일 QA 결과와 캡처 3장은 최종 보고 참조

## 참고

- 이 문서는 법률 자문이 아님 — 상표("제기왕/골목 제기왕/헐랭이") KIPRIS 검색과 대문 등록은 기획서 3.11의 다음 단계로 남겨 둠
- 문의·수정: 권희재님 측 기획서(`memory/clones/f66c7443-kwonhuijae99/pickle/2026-12-30-2214/received/1-game-spec.json`) 기준
