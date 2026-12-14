# 보석 그림 출처 (모두 무료 · CC0)

보석 십자수는 칸마다 박히는 보석을 **사람이 그린 무료 보석 그림**으로 그립니다.
게임 코드는 이 그림의 **결정면 명암만** 남기고 색을 도안 색으로 다시 칠해서 씁니다
(`app.js` 의 `gemPaint()`). 즉 면·광택·컷은 아래 원본 그림 그대로입니다.

## gem-cut.svg / gem-cut.png — 브릴리언트 컷 보석

| 항목 | 내용 |
| --- | --- |
| 원본 | `diamond` by **belier** — https://openclipart.org/detail/183273 (2013-09-10) |
| 받은 곳 | OpenGameArt **CC0 Gem Icons** (AntumDeluge) — https://opengameart.org/content/cc0-gem-icons · `gem-ocal-scalable.zip` |
| 라이선스 | **CC0 1.0 (퍼블릭 도메인)** — https://creativecommons.org/publicdomain/zero/1.0/ |
| 파일 | `gem-cut.svg` = 받은 원본 그대로, `gem-cut.png` = 그 SVG를 512px로 구운 그림(투명 PNG) |
| SHA-256 | `gem-cut.png` `b2a6fc0a…3aed1d09b0` · `gem-cut.svg` `5bceaafe…51d9c01f` |

CC0 이므로 출처 표기는 의무가 아니지만, 원작자에게 고마운 마음으로 남깁니다.

## 쓰는 방법

- `gemPaint(hex)` 가 원본의 밝기를 0~1 톤으로 읽어(`measureGemArt()` 가 잰 2%·98.5% 지점)
  도안 색의 색상·채도로 다시 칠하고, 가장 밝게 날아간 면만 흰 스펙큘러로 남깁니다.
- 결과는 칸 크기(74px) 캔버스에 색마다 한 번만 만들어 캐시합니다(`gemTints`).
- 그림을 못 받으면(오프라인·404) 예전에 코드로 그리던 보석(`paintGemDrawn()`)으로 자동 대체됩니다.
