# ⚫ 오목 (/games/omok/) — 샘플 체험판

따뜻한 원목 15×15 바둑판 위에서 AI와 두거나 한 폰으로 번갈아 두는 **오목**입니다(자유룰 · 렌주룰).
`/games/omok/` 폴더 안에서만 완결되는 **단독 샘플**이며, 대문(`index.html`·`games.js`·`portal.js`·`sitemap.xml`)에는 아직 등록하지 않았습니다(`noindex, nofollow` · `샘플 체험판` 알약).

- 이미지·오디오 파일 **0장** — 나무 판·격자·화점·입체 흑백 돌·금빛 승리 라인은 캔버스, 소리는 Web Audio 합성음
- 유료 이미지 생성 도구 **0회**

## 대국 설정 (홈에서 선택)

| 설정 | 선택지 |
|------|--------|
| 규칙 | **일반 오목(자유룰)** — 흑·백 모두 5개 이상 이으면 승리 / **렌주룰** — 흑은 3-3(이중 삼)·4-4(이중 사)·장목(6개 이상)이 **금수**, 금수 자리는 ⊘ 표시 + 착수 차단. 정확히 5목이면 승리(오목·장목 동시면 금수). 백은 자유롭게 두고 5개 이상이면 승리 |
| 착수 방식 | **바로 착수**(기본, 한 번 탭) / **두 번 탭**(반투명 미리보기 → 같은 곳 다시 탭하면 착수, 다른 곳 탭이면 미리보기 이동) |

> 렌주룰 금수 판정은 실전에서 널리 쓰는 단순화 규칙입니다. 4-4·3-3·장목, 열린 삼의 '열린 사' 확장 가능성과 확장점의 이중 사·장목 금수 여부까지 확인하며, 확장점의 이중 삼 여부까지는 재귀로 보지 않습니다(README·코드 주석 참고).

## AI (3단계)

위협 패턴 평가(5연 · 열린 4 · 막힌 4 · 열린 3 · 막힌 3 · 열린 2 · 중앙 가중) 기반

| 난이도 | 탐색 |
|--------|------|
| 쉬움 | 공격 위주 + 큰 무작위성(수비를 자주 놓침) |
| 보통 | 공격 + 수비 1.08 가중 + 중앙 보너스 |
| 어려움 | 상위 12후보에 대해 **2수 내다보기**(내 수 → 상대 최선 응수) · 즉시 승리/차단 우선 |

AI 대전에서는 플레이어가 **흑(검은 돌)** 으로 먼저 둡니다. 렌주룰에서는 AI(흑)도 금수를 피해 둡니다.

## 화면 · 편의 기능

- 15×15 원목 판 · **화점 5개**(천원 + 네 귀 화점) · 좌표(A~O / 1~15)
- 입체 흑·백 돌(그라디언트 + 광택 + 그림자) · **직전 수 빨간 점**
- 렌주룰 흑 차례: 모든 **금수 자리에 빨간 ⊘** · 탭하면 "금수! 3-3(이중 삼) 자리에는 흑을 놓을 수 없어요" 토스트 + 경고 상태바 · 돌이 놓이지 않음
- 두 번 탭 모드: 반투명 미리보기 돌 + 노란 고리 + 십자선
- **5목 완성** 시 다섯 돌을 잇는 **금빛 빛나는 라인**(흐르는 반짝임) + 승리 돌 고리
- **무르기**(AI 대전 2수 되돌림), **새 판**, **모드 선택**, **음소거**(`localStorage` `cb.omok.mute.v1`), 설정 저장(`cb.omok.rule.v1` · `cb.omok.place.v1` · `cb.omok.diff.v1`)
- 상단 패널에 양쪽 돌 개수 · 규칙/모드 알약
- 대국 결과 모달(승리/패배/무승부 · 총 수 · 규칙) + `다시 하기` · `모드 선택` · **`전체 게임` 홈 링크**
- 소리: 바둑돌 딱 소리(밴드패스 노이즈) · 미리보기 톡 · 금수 낮은 버저 · 승/패/무승부 징글

## 모바일 · 다크 모드

- 390×844에서 **스크롤 0 · 가로 넘침 0** (홈·플레이·결과 모달)
- 오터치 방지: 교차점 중심에서 `0.64 × 칸` 안쪽이면 가장 가까운 교차점으로 착수
- 캔버스는 `devicePixelRatio`(최대 3) 대응
- **다크 모드 3중 방어**: meta `color-scheme: light only` + `supported-color-schemes` + CSS `color-scheme: light only !important; forced-color-adjust: none` + `prefers-color-scheme: dark` 고정. 판·돌은 캔버스 픽셀
- `hancum-track.js` 연결

## 파일

```
games/omok/
  index.html            타이틀(규칙·착수 방식·모드)·플레이·결과 모달
  styles.css            원목 테마 · 다크 방어 · 390×844 스크롤 0
  js/engine.js          규칙 엔진(자유룰·렌주 금수) + AI (window.OmokEngine)
  js/game.js            캔버스 바둑판/돌/금빛 라인/소리/터치/UI (QA 훅 window.__omok)
  tools/test_rules.py   규칙 단위 테스트 (47개)
  tools/qa_local.py     390×844 Playwright QA (로컬/라이브, 57개)
  README.md
```

## 검증 방법

```bash
python3 games/omok/tools/test_rules.py            # 규칙 단위 테스트: 47/47 PASS
python3 games/omok/tools/qa_local.py local        # 로컬 QA (http://127.0.0.1:8983)
python3 games/omok/tools/qa_local.py live         # 라이브 QA (https://play.hancum.com/games/omok/)
```

스크린샷: `/workspace/work/classic_board_games_shots/` (`omok_home.png`, `omok_play.png`, `omok_confirm.png`, `omok_renju.png`, `omok_renju_warn.png`, `omok_win.png`, `omok_result.png`, `omok_dark_*.png` …)
