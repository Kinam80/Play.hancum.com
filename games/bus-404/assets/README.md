# 🚌 404번 막차: 안개 낀 국도 심야버스 — 그래픽 에셋 슬롯 안내

체험판은 `js/art.js`의 **Canvas 코드 아트**로 돌아갑니다(외부 이미지 0장).
집 PC(GTX 1660 6GB)에서 아래 PNG를 만들어 이 폴더에 **파일 이름 그대로** 넣고 `asset-manifest.json`의 `"enabled": false` → `true` 로 바꾸면 **코드를 한 줄도 고치지 않고** 교체됩니다.
(파일 하나가 없거나 깨지면 그 슬롯만 Canvas 그림으로 돌아갑니다.)

## 1. 교체 순서 (집 PC에서)

1. 아래 표의 **파일 이름**으로 PNG 저장 → `games/bus-404/assets/` 에 넣기
2. `assets/asset-manifest.json` 맨 위 `"enabled": false` 를 `true` 로 저장
3. `git add games/bus-404/assets && git commit && git push origin main preview`
4. `https://play.hancum.com/games/bus-404/?v=2` 새로고침

## 2. 규격

### 배경 1장 (`bg_road_night.png`)
| 항목 | 값 |
|------|----|
| 비율 / 해상도 | 390 : 844 (모바일 전체 화면) → **1170 × 2532 px** |
| 형식 | 불투명 JPG/PNG, 야간 톤, 700KB 이하 |
| 구도 | 앞유리 밖 야간 국도. 가로등·정류장 표지판·도로를 **왼쪽~중앙**에. 아랫부분(세로 72% 아래)은 대시보드·문·버튼에 가림 |

### 승객·이상현상 (`normal_01~08`, `anomaly_01~08`)
| 항목 | 값 |
|------|----|
| 비율 / 해상도 | **4 : 7** → **960 × 1680 px** |
| 형식 | **투명 배경 PNG** (RGBA, sRGB) |
| 발 위치 | 발바닥을 이미지 **맨 아래 가장자리**에, 가로 가운데 정렬 |
| 여백 | 좌우 10% 여백. `longNeck`은 머리가 위로 솟으므로 위 8% 비우기 |
| 용량 | 한 장 450KB 이하 |
| 톤 | 실사 비율의 **어두운 인체 실루엣** + 뒤에서 비치는 **역광 림라이트**(주황 나트륨등/차가운 안개빛). 얼굴은 깊은 그림자에 묻혀 이목구비가 거의 안 보이게 |
| 화면 크기 | 원경 약 54px → 문 앞 약 196px, 사이드미러 안 약 30~200px, 룸미러 좌석 약 40~80px |

**`anomaly_07.png` (windowFace)** 만 예외: 4:5 가로 구도(예: 900×1125)의 반투명 얼굴 — 앞문 유리창 위에 겹쳐 그려집니다.

## 3. 슬롯 목록

| 파일 | id | 이름 | 그림 지시 |
|------|----|------|-----------|
| `bg_road_night.png` | bg_road_night | 안개 낀 국도 404호선 | 주황 나트륨 가로등 1개, 안개, 젖은 도로, 빈 정류소 표지판·쉼터. 사람 없음 |
| `normal_01.png` | office | 야근 끝난 직장인 | 느슨한 넥타이, 서류가방 |
| `normal_02.png` | student | 야자 끝난 고등학생 | 후드집업, 이어폰, 책가방 |
| `normal_03.png` | grandma | 보따리 할머니 | 작은 키, 굽은 등, 머리 수건, 보따리 |
| `normal_04.png` | raincoat | 비옷 입은 행인 | 우비, 머리 위로 펼친 우산 |
| `normal_05.png` | rider | 새벽 배달 기사 | 헬멧, 보온 가방, 반사띠 |
| `normal_06.png` | nurse | 야간 근무 간호사 | 민트 간호복, 간호사 모자, 가방 |
| `normal_07.png` | ajumma | 장 본 아주머니 | 패딩, 양손 장바구니 |
| `normal_08.png` | worker | 밤 조 공장 근로자 | 안전모, 형광 조끼, 공구 가방 |
| `anomaly_01.png` | longNeck | 목 늘어진 승객 | 목이 길게 늘어 머리가 위로 솟음 |
| `anomaly_02.png` | bentNeck | 꺾인 목 승객 | 고개 90° 꺾임, 축 늘어진 긴 머리 |
| `anomaly_03.png` | noFace | 얼굴 없는 승객 | 얼굴이 뭉개진 흐릿한 창백 면 |
| `anomaly_04.png` | redEyes | 붉은 눈의 승객 | 빛 먹는 순검은 실루엣 + 작고 흐린 붉은 시선 두 점 |
| `anomaly_05.png` | longArms | 긴 팔 추격자 | 양팔이 무릎 아래, 손가락이 땅을 긁음 |
| `anomaly_06.png` | blackChaser | 검은 추격자 | 키 크고 마른 검은 형체, 앞으로 기울어 긴 팔 |
| `anomaly_07.png` | windowFace | 창문에 붙은 얼굴 | 유리창에 눌린 창백한 얼굴, 깊은 눈 구멍, 입김 |
| `anomaly_08.png` | wet | 젖은 채 비를 안 맞는 승객 | 젖은 머리카락이 얼굴을 덮음, 창백 면 |

## 4. 집 PC GPU 생성 가이드 (100% 창작 · 한국형 심리 공포)

### ⚠️ 반드시 지킬 것
- **만화·개그·동화풍 0%**: 동그랗고 큰 눈, 과장된 이빨/웃는 입, 뿔, 유령 천, 단순 도형 캐릭터 **금지**.
  "귀신이 웃기게 생김" 지적을 받은 이력이 있으니 **덜 보여 주는 쪽**(검은 실루엣·흐릿한 창백 면·작은 시선 점)으로 그립니다.
- **원작·기존 게임·영화·드라마·웹툰의 캐릭터·로고·명장면을 모방하지 않는다.** 실존 인물·연예인 얼굴을 닮게 만들지 않는다.
- 브랜드 로고(택배사·편의점·치킨 프랜차이즈)는 그리지 않고 무지 가방·무지 상자로.
- 결과물은 사람이 한 번 더 눈으로 확인하고 올립니다.

### 권장 워크플로 (GTX 1660 6GB)
- SDXL(1024×1536, 25~30스텝) 또는 SD 1.5 계열(512×896 → 업스케일). VRAM이 빠듯하면 1024×1024 생성 후 4:7 크롭·확장.
- 배경 제거: `rembg`(isnet-general-use) 또는 검은 단색 배경 → 알파 정리 → 960×1680 리사이즈.
- 어둡게·채도 낮게: 노출 -1.0, contrast +20, film grain 추가. 밝은 낮·컬러풀 카툰이 나오면 버립니다.
- 저장: PNG(RGBA) → `assets/` → `asset-manifest.json` `enabled: true`.

### 공통 스타일 프롬프트 (Positive)
```
found footage horror film still, midnight on a foggy Korean rural highway,
realistic human proportions, near-black silhouette lit only by a dim sodium streetlamp
and cold blue fog rim light from behind, face obscured in deep shadow (pitch-black void),
heavy film grain, motion blur, wet asphalt, muted desaturated teal and amber palette,
full body, standing, feet at bottom edge, centered, plain black background for cutout,
no text, no logo, no watermark
```
### 공통 네거티브 (Negative)
```
cartoon, anime, comic, funny face, big round eyes, goofy grin, big teeth, fangs, horns,
ghost sheet, cute, mascot, chibi, simple geometric shapes, pastel, bright daylight,
colorful, text, letters, logo, brand, watermark, real person, celebrity, extra limbs,
extra heads, cropped feet, blurry subject, lowres, overexposed
```

### 배경 프롬프트
```
first-person view through a bus windshield at night, foggy Korean rural highway 404,
single orange sodium streetlamp glowing in thick fog, empty rusty bus stop sign and small
shelter on the left, wet asphalt with faint reflection, dark hills, power pole, light rain,
no people, cinematic horror, film grain, desaturated teal shadows and amber light, 390:844 vertical
```

### 캐릭터 프롬프트 템플릿
`[공통 스타일] + <대상 묘사> + full body, standing still, rim light from behind, face in shadow`

- office: `a tired Korean office worker, loosened dark necktie, holding a leather briefcase, slumped shoulders`
- student: `a thin Korean high school student in a hoodie, earphone wire, heavy backpack, sleepy posture`
- grandma: `a small hunched elderly Korean woman, head scarf, bundle strapped on her back, one small bundle in hand`
- raincoat: `a Korean pedestrian in a dark yellow raincoat holding an open umbrella above the head`
- rider: `a Korean food delivery rider wearing a motorcycle helmet and a large plain insulated bag on the back`
- nurse: `a Korean night-shift nurse in pale mint scrubs, small nurse cap, tote bag on one shoulder`
- ajumma: `a Korean auntie in a thick padded jacket carrying a grocery bag in each hand`
- worker: `a Korean factory night-shift worker, hard hat, reflective vest stripes, tool bag`
- longNeck: `a tall slender figure whose neck is impossibly stretched upward, head near the top of the frame, faint pale blurred face`
- bentNeck: `a figure with the head folded 90 degrees onto the shoulder, long wet hair hanging straight down covering it`
- noFace: `a figure whose head is a smooth blurred pale featureless blank, no eyes no mouth, wet hair strands`
- redEyes: `a light-eating matte black human silhouette, only two tiny dim dull red pinpoints where eyes would be`
- longArms: `a figure with both arms stretched below the knees, long thin fingers scraping the ground, hunched shoulders`
- blackChaser: `a very tall thin matte black figure leaning forward, extremely long arms, two tiny dim red pinpoints in the dark`
- windowFace: `a pale face pressed against wet glass, foggy breath halo, two deep dark eye hollows, wet hair strands, heavily blurred, translucent`
- wet: `a drenched pale figure with wet hair plastered over the face, water droplets hanging in the air, dry clothes`

## 5. 파일 이름 요약
```
assets/
  bg_road_night.png
  normal_01.png … normal_08.png
  anomaly_01.png … anomaly_08.png
  asset-manifest.json   ← enabled: true 로 바꾸면 PNG 사용 시작
```
