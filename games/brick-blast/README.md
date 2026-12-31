# 🧱 벽돌깨기 도파민형 (/games/brick-blast/) — 샘플 체험판

`+3` / `×3` 캡슐로 공을 불려 벽돌을 쓸어 버리는 **도파민형 벽돌깨기**입니다.
`/games/brick-blast/` 폴더 안에서만 완결되는 **단독 샘플**이며, 대문(`index.html`·`games.js`·`portal.js`·`sitemap.xml`)에는 등록하지 않았습니다(`noindex, nofollow` · `샘플 체험판` 알약).

- 이미지·오디오 파일 **0장** — 전부 Canvas 2D + Web Audio 합성음
- 유료 이미지 생성 도구 **0회**
- 웹 조사 근거: `pixelarena.app`, `auragameslab.com/games/ionizer`, `Ball vs Block` Poki 케이스 스터디 (공 분열·캡슐 파워업·콤보 배수·짧은 세션의 아케이드 쾌감)

## 4가지 코스

| 코스 | 스테이지 | 패들 폭 | 공 속도 | 특징 |
|---|---:|---:|---:|---|
| 🧱 쉬움 | 5 | 78 | 235→283 | 클래식 벽 (전부 hp1 · 캡슐은 확률 드롭) |
| 🚇 보통 | 5 | 70 | 265→321 | **터널**(빈 길) + **배수 벽**(노란 `×2`, 점수 2배) + **캡슐 벽**(흰 점, 확정 드롭) · 드롭률 가장 높음 |
| 💀 하드 | 5 | 62 | 300→364 | **다중 HP**(hp2 빨강 · hp3 보라) + **움직이는 벽**(`↔`, 행 전체가 좌우 사인 이동) |
| ♾️ 무한 챌린지 | ∞ | 68 | 265→355 상한 | 스테이지마다 **보스 벽**(hp 8 → 12 → 16 …, BOSS 체력 바) · 일반 벽 절차 생성 · 속도 +10씩 상승 |

- 공 속도: 유한 코스는 스테이지마다 +12~16 · 무한은 +10 (최대 +90)
- 목숨 3 공통 · 별점: 올클리어 ★★★ / 3스테이지+ ★★ / 1스테이지+ ★ (무한: 5클리어+ ★★★ · 2+ ★★ · 1+ ★)

## 핵심 쾌감 · 물리

- **공 분열 캡슐**: `+3` (공 3개 추가) · `×3` (가진 공 전부 3배) — **최대 120공 성능 cap** (초과분 무시 → 저사양 모바일도 부드러움)
- **파워업 캡슐** (확률 가중치 합 100):
  - 🔥 **파이어볼** 9초 — 벽돌을 반사 없이 **관통**하며 피해 2 (통과당 1회)
  - ↔ **넓은 패들** 12초 — 패들 폭 ×1.5
  - 🛡 **하단 방패** 12초 — 바닥 직전에서 공을 튕겨 올림 (한 번도 안 잃음)
  - 💣 **폭탄** — 캡슐이 나온 벽돌 자리에서 반경 88 폭발 (피해 3 · 보스 5)
- **예측 점선 조준 가이드**: 공이 패들에 붙어 있을 때(`aim`) 벽돌/천장까지의 경로를 점선으로 그리고 목표 링 표시 · `탭해서 발사!`
- **sub-stepped 충돌**: 한 서브스텝 이동 ≤ 4px, 최대 64 서브스텝 (고속 뚫림 방지 — 1500px/s 공도 39px 벽돌을 그냥 지나가지 않음)
- **입사각 클램프**: 모든 반사 뒤 `|vy| ≥ speed × 0.24` 로 보정 (무한 수평 튕김 방지) · 패들 반사 최대 65° (중앙 0° → 끝 ±65°)
- **콤보 배수 ×1~×12**: 2.2초 안에 벽돌을 연달아 부수면 상승 · 점수 = 기본점(10×hp×배수벽2) × 콤보 · 보스 300×스테이지
- **피치 상승 타격음**: 콤보에 따라 펜타토닉 12음계로 피치가 올라가는 Web Audio 합성음 (타격 · 패들 · 벽 · 폭탄 노이즈 · 클리어 팡파르)
- **미세 화면 흔들림 & 파티클**: 벽돌 파괴 파티클 10개 · 보스/폭탄은 강한 흔들림 + 26개 파티클
- **모바일 터치/드래그 패들**: 캔버스 아무 곳이나 드래그하면 손가락 x가 패들 x로 그대로 매핑 · 패들은 바닥에서 **58px 위**(y=542)라 **손가락에 가리지 않음** · 탭 = 발사 · PC는 마우스 호버/방향키/스페이스

## 결과 · 공유

- 결과 오버레이: 등급(🏆 ALL CLEAR / 🔥 아깝다 한 판 더 / 💥 좋은 감각이야 / 💫 다음엔 더 멀리) · 점수 · ★별점 · 스테이지 · 부순 벽돌 · 최대 콤보 · 최대 공 · 최고 점수
- **공유 문구 복사**(점수 콤마 · 최대 콤보 · 별점 · 링크) · 다시 도전 · 코스 선택
- 코스별 최고 점수 `localStorage`(`ph.brickblast.v1`) · 음소거 저장

## 화면 · 접근성

- 논리 무대 360×600 → 캔버스 720×1200(2× DPR)을 **3:5 비율**로 남은 공간에 맞춰 배치 (390×844 → 370×616 · 데스크톱 1280×800 → 397×661)
- **390×844 스크롤 0 · 가로 넘침 0** · 캔버스 `touch-action: none`
- 강제 다크 모드 3중 방어: `<meta name="color-scheme" content="light only">` + `supported-color-schemes` + CSS `color-scheme: light only !important; forced-color-adjust: none` + `@media (prefers-color-scheme: dark)` 고정 색
- `hancum-track.js` 연결 · `visits.js`(`data-game="brick-blast"`) · 좌측 상단 `전체 게임`(`../../`, 공용 `exit.css`) · `샘플 체험판` 알약

## 물리·규칙 엔진 (js/engine.js — `window.BBEngine`)

- `createGame(modeKey, {seed})` · `buildStage(st)` · `launch(st)` · `movePaddle(st, x)` · `stepWorld(st, dt)` · `advanceStage(st)`
- `aimPath(st)` (점선 경로) · `clampAngle(ball)` · `spawnCapsule(st, kind, x, y)` · `collectCapsule(st, c)` · `addBalls` · `tripleBalls` · `explode` · `hurtBrick`
- `speedFor(st)` · `starsFor(modeKey, st)` · `buildShareText(res)` · `MODES` · `CAPSULES` · `LAYOUTS` · `HARD_MOVE_ROWS`
- `stepWorld` 은 `st.events` 로 `launch / paddle / wall / hit / brick / capsule / bomb / shield / ballLost / lifeLost / clear / win / stage / gameover` 를 돌려줌 (game.js 가 사운드·토스트로 소비)

## 파일

```
games/brick-blast/
  index.html            화면 골격 (타이틀·플레이·결과 모달·토스트)
  styles.css            라벤더 라이트 페이지 + 네온 아케이드 캔버스 · 390×844 · 다크 방어
  js/engine.js          물리·규칙 엔진 — window.BBEngine
  js/game.js            캔버스 렌더·입력·사운드·오토파일럿(QA 훅)·결과 (QA 훅 window.__bb)
  tools/test_engine.py  엔진 단위 테스트 (107개)
  tools/qa_local.py     390×844·1280×800·다크 Playwright QA (104개, 로컬/라이브)
  README.md
```
