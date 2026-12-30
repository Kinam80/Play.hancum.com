# ⚡ 반응속도 테스트 (/games/reaction-test/) — 샘플 체험판

화면이 **초록색**이 되는 순간 최대한 빨리 탭해 반응속도를 재는 게임입니다.
`/games/reaction-test/` 폴더 안에서만 완결되는 **단독 샘플**이며, 대문(`index.html`·`games.js`·`portal.js`·`sitemap.xml`)에는 등록하지 않았습니다(`noindex, nofollow` · `샘플 체험판` 알약).

- 이미지·오디오 파일 **0장** — 전부 HTML/CSS/캔버스 + Web Audio 합성음
- 유료 이미지 생성 도구 **0회**

## 4단계 모드

| 모드 | 회차 | 내용 |
|---|---:|---|
| 🎯 기본 5회 | 5 | 5회 측정 → 평균·중앙값·최고·편차 |
| ⚡ 스피드 3회 | 3 | 짧은 릴스·모임 내기용 3회 |
| 🔥 지구력 10회 | 10 | 10회 집중력 · 회차별 변동 확인 |
| 🚦 신호등 3색 | 5 | **초록불만 탭!** 노랑·파랑 함정 신호는 **1.2초 참으면 성공** (5회 = 초록 3 + 함정 2, 순서 무작위) |

## 정밀 측정 · 공정 규칙

- **대기 시간**: `crypto.getRandomValues` 기반 무작위 **1500~4500ms** (예측 불가)
- **측정 시작**: 초록 화면으로 바꾼 뒤 `requestAnimationFrame`으로 그려지는 프레임 시점의 `performance.now()` 기록
- **입력**: `click`이 아닌 **`pointerdown` 첫 터치 순간**
- **부정 출발**: 색이 바뀌기 전 입력, 또는 바뀐 뒤 **100ms 미만** 예측 입력 → `너무 빨랐어요! 부정 출발` · **그 회차 재시도** · **연속 3회**면 `숨을 고르고 차분히 기다려 보세요` 안내
- **이탈**: **2000ms 초과** 입력(또는 초록불 뒤 2.5초 무입력)은 평균에서 제외하고 **그 회차 재시도**
- **탭/백그라운드 전환**(`visibilitychange`): 진행 중인 회차를 타이머째 **안전 취소** → 같은 회차 `탭해서 시작`으로 복귀
- 경계값: `100ms` 정확히는 유효 · `2000ms` 정확히는 유효 · `2000ms` 초과는 이탈

## 결과 · 비교 · 공유

- **Human Benchmark 공개 평균 284ms · 중앙값 273ms**와 비교 문구 표시
- 안내 문구 명시: `기기·터치 지연이 수십 ms 포함될 수 있어 의학적 검사가 아닌 재미용 기록입니다`
- **5등급 표**: `⚡ 번개 (<200ms)` · `🚀 빠름 (200~249ms)` · `😊 평균 (250~299ms)` · `🐢 보통 (300~349ms)` · `☕ 여유 (350ms+)`
- 회차별 **막대 그래프** (등급 색 · 신호등 모드는 함정 성공 ✓ / 실패 ✗)
- 통계: 평균 · 중앙값 · 최고 단발 · 편차(표준편차) — 신호등 모드는 편차 자리에 **함정 신호 성공 n/m**
- **최고 평균**·**최고 단발** `localStorage` 저장(`ph.reaction.v1`) · 신기록 표시
- **도전장 문구 복사** · **Canvas 결과 카드 PNG 다운로드**(720×1040 · `reaction-test-YYYYMMDD.png`)
- Web Audio 합성음: 대기/신호 비프 · 정답 차임 · 부정 출발 버저 · 함정 성공음 · 완료 팡파르 (음소거 토글)

## 화면

- 측정 판이 모바일 390×844에서 화면 중앙에 크게 들어오고 **스크롤 0 · 가로 넘침 0**
- 상태별 색: `ready`(흰/파랑) · `wait`(주황빛 대기) · `go`(초록 `지금 탭!`) · `trap`(노랑/파랑 함정 + 1.2초 바) · `hit`(측정값 + 등급) · `false`/`slow`(안내)
- 강제 다크 모드 3중 방어: `<meta name="color-scheme" content="light only">` + `supported-color-schemes` + CSS `color-scheme: light only !important; forced-color-adjust: none` + `@media (prefers-color-scheme: dark)` 고정 색
- `hancum-track.js` 연결 · `visits.js`(`data-game="reaction-test"`) · 좌측 상단 `전체 게임`(`../../`, 공용 `exit.css`)

## 규칙 엔진 (js/engine.js — `window.ReactionEngine`)

- `waitMs`(crypto uint32 → 1500~4500) · `waitMsFromUnit` · `classify`(false / valid / slow / invalid) · `isAccepted`
- `trapResult`(함정 1.2초) · `buildTrafficSequence` · `countSeq`
- `stats`(n·mean·median·best·worst·stdev·spread, 원본 불변) · `grade`(5등급 경계) · `compare` · `compareText`
- `HB_AVG=284` · `HB_MEDIAN=273` · `WAIT_MIN=1500` · `WAIT_MAX=4500` · `FALSE_MIN=100` · `SLOW_MAX=2000` · `TRAP_HOLD=1200`
- `buildShareText` · `kstDateStr` · `MODES` · `GRADES`

## 파일

```
games/reaction-test/
  index.html            화면 골격 (타이틀·측정 판·결과 모달·토스트)
  styles.css            슬레이트 블루 · 신호등 3색 상태 · 다크 방어 · 390×844
  js/engine.js          규칙 엔진 — window.ReactionEngine
  js/game.js            측정 상태 기계·rAF/pointerdown·사운드·결과 카드 캔버스·QA 훅(window.__rt)
  tools/test_engine.py  엔진 단위 테스트 (47개)
  tools/qa_local.py     390×844·1280×800·다크 Playwright QA (95개, 로컬/라이브)
  README.md
```
