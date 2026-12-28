# 💣 지뢰찾기 (/games/minesweeper/) — 샘플 체험판

입체 클레이 타일(닫힌 칸: 세이지 그린)과 따뜻한 크림 오목 칸(열린 칸) 위에서 즐기는 **지뢰찾기**입니다.
`/games/minesweeper/` 폴더 안에서만 완결되는 **단독 샘플**이며, 대문(`index.html`·`games.js`·`portal.js`·`sitemap.xml`)에는 아직 등록하지 않았습니다(`noindex, nofollow` · `샘플 체험판` 알약).

- 이미지·오디오 파일 **0장** — 타일·숫자·아이콘은 CSS 그라디언트와 인라인 SVG 심볼, 소리는 Web Audio 합성음
- 유료 이미지 생성 도구 **0회**

## 모드 (모바일 390×844 세로 한 화면 핏)

| 모드 | 판 | 지뢰 | 힌트 | 칸 크기(390×844) |
|------|----|------|------|------------------|
| 🌱 초급 | 9×9 | 10 | 2회 | 약 38px |
| ☕ 중급 | 가로 12 × 세로 16 | 30 | 1회 | 약 29.5px |
| 🔥 고급 | 가로 14 × 세로 22 | 55 | 1회 | 약 25px |
| 📅 오늘의 판 | 10×10 | 14 | 1회 | 약 35px |

- **오늘의 판**은 KST 날짜 시드 — 매일 자정(한국 시간) 새 판, 같은 날 같은 첫 칸이면 누구나 같은 지뢰 배치.
- 판 크기와 칸 크기는 화면(390×844)에 맞춰 JS가 계산해 **스크롤 0 · 가로 넘침 0**을 보장합니다.

## 첫 클릭 안전 + 추측 없는 판(No-Guess Solver)

- **첫 클릭 안전**: 첫 탭 이후 그 칸과 주변 8칸(3×3)에는 지뢰가 절대 놓이지 않아 항상 시원하게 열립니다.
- **추측 없는 판 우선 생성**: 첫 클릭 결과에서 시작해 논리만으로 끝까지 풀리는 배치를 찾을 때까지 재시도(초급 최대 600 · 중급 450 · 오늘의 판 500 · 고급 220회).
  - 논리 솔버 규칙: ① 단일 숫자 규칙(남은 지뢰 0 → 전부 안전 / 남은 칸 수 = 남은 지뢰 → 전부 지뢰) ② **부분집합(포함 관계) 규칙**(A ⊆ B 이면 B∖A 에는 `needB − needA` 개의 지뢰) ③ 전체 지뢰 수 규칙
  - 제한 시도 안에 통과하지 못하면 **첫 클릭 안전판으로 폴백**하고, 안내 문구와 결과 모달에 `첫 클릭 안전판`이라고 솔직히 표시합니다(`추측 없는 판`이면 🧠 배지 문구).
- 단위 테스트 실측: 초급·중급·오늘의 판 각 25판 + 고급 10판 **전부 No-Guess 통과**, 솔버 오추론 0, 가장 느린 판 생성 13ms 이하.

## 모바일 엄지 최적화 UX

- **큰 원터치 `⛏ 발굴 / 🚩 깃발` 모드 스위치**(하단)
- **길게 눌러 깃발 (320ms)** — 어느 모드에서든 칸을 0.32초 누르면 깃발 → 물음표 → 없음 순환, `navigator.vibrate(25)`.
  - 손을 뗄 때 생기는 click 이벤트를 완전히 차단해 **깃발을 꽂은 뒤 발굴 오클릭이 일어나지 않습니다**.
- **코드(Chording)** — 이미 열린 숫자를 탭할 때 주변 깃발 수가 숫자와 같으면 나머지 닫힌 이웃 칸을 동시에 오픈. 부족하면 칸이 가볍게 펄스하고 `깃발이 N개 더 필요해요` 안내.
- **💡 힌트** — 안전한 닫힌 칸 1곳을 초록 테두리로 하이라이트(논리로 증명되는 안전 칸 우선, 없으면 실제 지뢰 배치 기준 안전 칸).
- **상단 HUD** — 남은 지뢰 카운터(`지뢰 − 깃발`), 얼굴 리셋 버튼(😊 😮 😎 😵, 누르면 같은 모드 새 판), 타이머
- **자동 저장/이어하기** — 새로고침해도 홈의 `▶ 이어하기`로 지뢰 배치·열린 칸·깃발·타이머·힌트 횟수까지 그대로 복원
- **최고 기록**(초급·중급·고급) · **결과 모달**(시간·모드·힌트·판 종류·최고 기록) · **📋 도전장 공유**(클립보드 복사) · 전체 게임 링크
- **소리** — Web Audio 합성음(톡·연쇄·깃발/물음표/해제·부족 펄스·힌트·승리 팡파르·폭발 노이즈), 음소거 토글(`cb.minesweeper.mute.v1`)

## 규칙 엔진 (js/engine.js — window.MinesweeperEngine)

| 함수 | 내용 |
|------|------|
| `CONFIGS` | beginner / intermediate / expert / daily 설정 |
| `kstDateStr` · `dailySeed` | KST 날짜 시드 |
| `placeMines` · `safeZone` | 안전 지대 제외 무작위 지뢰 배치 + 인접 숫자 계산 |
| `floodReveal` · `reveal` | 열기(0이면 연쇄 플러드) · 지뢰 밟음 판정 · 승리 판정(남은 지뢰 자동 깃발) |
| `toggleFlag` | 깃발(1) → 물음표(2) → 없음(0) 순환, 깃발만 카운터에 포함 |
| `chord` | 코드: 깃발 수 == 숫자면 나머지 이웃 동시 오픈(잘못된 깃발이면 지뢰 밟음) |
| `computeDeductions` · `logicSolve` | 추론 규칙 3종 · 논리만으로 끝까지 풀리는지 시뮬레이션(검증 모드 지원) |
| `generateBoard` · `startGame` | No-Guess 우선 생성 + 첫 클릭 안전판 폴백 |
| `findSafeHint` | 안전 힌트 칸 |
| `serialize` · `deserialize` | localStorage 저장/복원 |

## 모바일 · 다크 모드

- **다크 모드 3중 방어**: `<meta name="color-scheme" content="light only">` + `supported-color-schemes` + CSS `color-scheme: light only !important; forced-color-adjust: none` + `@media (prefers-color-scheme: dark)` 고정 색
- `hancum-track.js` 연결 · 좌측 상단 `전체 게임`(`../../`, 공용 `exit.css`)

## 파일

```
games/minesweeper/
  index.html            화면 골격 + SVG 아이콘 심볼(깃발·지뢰·물음표)
  styles.css            클레이 타일/크림 오목 칸 테마 · 다크 방어 · 390×844
  js/engine.js          규칙·No-Guess 솔버 엔진(순수 함수) — window.MinesweeperEngine
  js/game.js            화면·터치(탭/길게/코드)·저장·소리·QA 훅(window.__ms)
  tools/test_engine.py  엔진 단위 테스트 (44개 · 판 85개)
  tools/qa_local.py     390×844 Playwright QA (122개, 로컬/라이브)
  README.md
```

## 검증 방법

```bash
python3 games/minesweeper/tools/test_engine.py       # 엔진 단위 테스트
python3 games/minesweeper/tools/qa_local.py          # 로컬 390×844 QA
python3 games/minesweeper/tools/qa_local.py live     # 라이브 QA (https://play.hancum.com/games/minesweeper/)
```

## 저장 키 (localStorage)

`cb.minesweeper.save.v1`(진행 중인 판) · `cb.minesweeper.best.v1`(모드별 최고 기록) · `cb.minesweeper.mute.v1`
