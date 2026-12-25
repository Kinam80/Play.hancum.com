# 🛗 한밤의 복도 승강기 — 그래픽 에셋 슬롯 안내

뼈대 샘플은 `js/art.js`의 **SVG 임시 실루엣**으로 돌아갑니다.
집 PC(GTX 1660)에서 아래 PNG들을 만들어 이 폴더에 **파일 이름 그대로 덮어쓰고**,
`asset-manifest.json`의 `"enabled": false` → `true` 로 바꾸면 **코드를 한 줄도 고치지 않고** 바로 교체됩니다.
(파일 하나가 비어 있거나 깨지면 그 슬롯만 자동으로 SVG 임시 그림으로 돌아갑니다.)

## 1. 교체 순서 (집 PC에서)

1. 아래 표의 **파일 이름**으로 PNG 저장 → `assets/` 폴더에 넣기
2. `assets/asset-manifest.json` 맨 위 `"enabled": false` 를 `true` 로 저장
3. `git add games/elevator/assets && git commit && git push origin main`
4. `https://play.hancum.com/games/elevator/` 새로고침 (캐시가 남으면 `?v=2` 붙여서)

## 2. 규격 (모든 캐릭터 공통)

| 항목 | 값 |
|------|----|
| 구도 비율 | **4 : 7** (임시 실루엣 viewBox 240×420과 동일) |
| 권장 해상도 | **960 × 1680 px** |
| 형식 | **투명 배경 PNG** (RGBA, 알파 0 배경, sRGB) |
| 발 위치 | 캐릭터 **발바닥을 이미지 맨 아래 가장자리**에 맞추고 **가로 가운데 정렬** |
| 여백 | 좌우 8% 정도는 비워 두기 (문틀에 잘리지 않게) |
| 용량 | 한 장 400KB 이하 권장 |
| 톤 | 밤 복도의 누런 형광등 역광이 뒤에서 비치는 **어두운 실루엣**. 1초 안에 소품·자세로 구분되게 |
| 화면 표시 크기 | 폰 390×844에서 세로 약 460px(화면 폭의 약 68%) — 얼굴·손·소품이 작게 보여도 읽혀야 함 |

**복도 배경 1장** (`bg_corridor.png`)

| 항목 | 값 |
|------|----|
| 비율 / 해상도 | **390 : 610 (9 : 14.08)** → **1170 × 1830 px** |
| 형식 | 불투명 JPG/PNG, 야간 톤, 500KB 이하 권장 |
| 구도 | 화면 가운데 80%×아래 85%는 승강기 문짝·문틀이 덮음. **복도 끝 창문·형광등·양쪽 벽·바닥**이 가운데에 오게 |
| 요소 | 누런 절전형 형광등 3개, 철제 방화문(301·302·303호), 오른쪽 밤하늘 복도 창문, 자전거, 폐지 상자·신문 뭉치 |

## 3. 슬롯 목록

### 배경 (1장)
| 파일 | 이름 | 내용 |
|------|------|------|
| `bg_corridor.png` | 낡은 복도식 아파트 복도 | 한국 복도식 아파트의 밤 복도. 누런 형광등, 철제 방화문, 밤하늘 복도 창문, 자전거·폐지 상자 |

### 정상 주민 10종 (`resident_01` ~ `resident_10`) — 반드시 **열림(탑승)**
| 파일 | 이름 | 그림 단서 |
|------|------|-----------|
| `resident_01.png` | 택배 기사 | 야구모자, 택배 상자 두 개를 안고 있음 |
| `resident_02.png` | 강아지 산책 이웃 | 목줄 + 작은 강아지(이미지 안에 함께) |
| `resident_03.png` | 야근 직장인 | 느슨한 넥타이, 서류 가방 |
| `resident_04.png` | 분리수거 어르신 | 살짝 굽은 등, 지팡이, 폐지 수레 |
| `resident_05.png` | 편의점 봉투 학생 | 후드티, 이어폰, 편의점 봉투 |
| `resident_06.png` | 장 본 아주머니 | 양손 장바구니, 앞치마, 쪽머리 |
| `resident_07.png` | 아이와 함께 | 어른 + 손잡고 선 아이 |
| `resident_08.png` | 늦은 학원생 | 작은 키, 책가방, 학원 가방 |
| `resident_09.png` | 치킨 배달원 | 헬멧, 보온 가방 |
| `resident_10.png` | 우산 쓴 이웃 | 접이식 우산을 펴 들고 있음 |

### 괴담·이상현상 15종 (`ghost_01` ~ `ghost_15`) — 반드시 **닫힘 연타**
| 파일 | 이름 | 그림 단서 | 층·배경 단서(`cues`) |
|------|------|-----------|----------------------|
| `ghost_01.png` | 긴 목 손님 | 목이 천장까지 길게 늘어남 | `floorF` |
| `ghost_02.png` | 긴 팔 손님 | 양팔이 무릎 아래까지 | `redlight` |
| `ghost_03.png` | 꺾인 고개 손님 | 고개 90° 꺾임, 머리카락 축 늘어짐 | `shadowWrong` |
| `ghost_04.png` | 우산 얼굴 없는 손님 | 우산 아래 얼굴 없음 | `floorF`, `redlight` |
| `ghost_05.png` | 떠 있는 택배 상자 | 상자를 들었는데 발이 떠 있음 | `shadowWrong` |
| `ghost_06.png` | 복도 기어오는 것 | 낮고 넓게 네 팔로 기어옴 | `redlight` |
| `ghost_07.png` | 빨간 마스크 | 창백한 얼굴 + 빨간 마스크 | `floorF` |
| `ghost_08.png` | 찢어진 입 | 귀까지 찢어진 입과 이빨 | `redlight` |
| `ghost_09.png` | 낡은 교복 | 교복 치마, 발이 없음, 긴 머리 | `floorF`, `shadowWrong` |
| `ghost_10.png` | 소복 처녀 | 하얀 소복, 긴 머리 | `redlight`, `floorF` |
| `ghost_11.png` | 젖은 아낙 | 물에 흠뻑 젖음, 물방울 | `shadowWrong` |
| `ghost_12.png` | 쌍둥이 | 한 몸에 머리 둘·팔 셋 | `floorF` |
| `ghost_13.png` | 휠체어 할머니 | 휠체어, 옆으로 축 처진 고개 | `redlight` |
| `ghost_14.png` | 천장에 매달린 것 | 거꾸로 매달림 — **이미지 맨 위에 발이 붙어야 함** | `shadowWrong` |
| `ghost_15.png` | 그림자 없는 손님 | 중절모, 키 큰 코트, 그림자 없음 | `shadowWrong`, `redlight` |

> `cues` 는 게임이 자동으로 연출하는 층·배경 단서입니다(층수 표시가 `F`로 깜빡임 / 형광등 붉게 깜빡임 / 그림자 없음·반대).
> 그림 자체는 `assets/id` 만 맞으면 되고, `cues` 를 바꾸려면 `js/data.js` 의 같은 슬롯 `cues` 도 함께 맞춰 주세요.

## 4. 집 PC GPU 이미지 생성 가이드 (100% 창작 원칙)

### ⚠️ 저작권·초상권 기준 (반드시 지킬 것)
- **원작·기존 게임·영화·드라마·웹툰의 캐릭터, 로고, 제목, 특정 명장면 구도, 대사를 절대 모방하지 않는다.** 이 게임의 모든 그림은 **한국 복도식 아파트 괴담을 소재로 한 100% 창작**이다.
- **실제 연예인·유명인·인터넷 스타의 얼굴을 닮게 만들지 않는다** (실사 사진 학습/얼굴 복제 금지).
- 브랜드 로고(편의점·치킨 프랜차이즈·택배사 등)는 그리지 말고 **무지 봉투·무지 상자**로.
- 기존 유명 캐릭터 이름을 프롬프트에 넣지 않는다. "한국 아파트", "한국 교복", "소복" 같은 **문화·복식 묘사**만 사용한다.
- 결과물은 사람이 한 번 더 눈으로 확인하고 올린다(닮은꼴·로고·부적절한 요소 점검).

### 권장 워크플로 (GTX 1660 6GB 기준)
- 모델: SDXL(1024×1536, 25~30스텝) 또는 SD 1.5 계열(512×896 → 업스케일) 중 편한 것. VRAM이 빠듯하면 1024×1024 생성 후 4:7로 크롭·확장.
- 배경 제거: `rembg`(isnet-general-use) 또는 생성 시 흰/검은 단색 배경 → 알파 정리 → 960×1680 리사이즈.
- 저장: PNG(RGBA)로 `assets/`에 넣고 `asset-manifest.json` `enabled: true`.

### 공통 스타일 프롬프트 (Positive)
```
Korean old corridor-style apartment at midnight, dim sickly yellow fluorescent light,
grainy horror atmosphere, muted olive-green wallpaper, wet vinyl floor, film grain,
soft backlight from behind creating a dark rim-lit silhouette,
original Korean urban legend character design, full body, centered, feet at bottom edge,
plain neutral dark background for easy cutout, no text, no logo, no watermark
```
### 공통 네거티브 (Negative)
```
text, letters, logo, brand name, watermark, signature, real person, celebrity face,
photo of a famous actor, copyrighted character, existing game character, anime mascot,
bright daylight, colorful cartoon, extra legs, extra heads, cropped feet, blurry, lowres
```

### 배경용 프롬프트 예시
```
First-person view from inside an old Korean apartment elevator looking out at the corridor,
aged corridor-style apartment hallway at midnight, flickering dim yellow fluorescent tubes,
steel fire doors numbered 301 302 303, corridor window with deep blue night sky and moonlight,
old bicycle, stacked cardboard and newspaper bundles, stained olive-green walls, cracked tiles,
wide shot, symmetrical one-point perspective, no people, no text, no logo, cinematic horror
```

### 주민·괴담용 프롬프트 템플릿
```
[공통 스타일] + <아래 대상 묘사> + full body, standing straight, silhouette lit from behind
```
- 택배 기사: `a friendly Korean delivery courier in a baseball cap carrying two plain cardboard boxes, casual work jacket`
- 강아지 산책 이웃: `a Korean neighbor in a padded jacket holding a leash, a small shaggy dog standing beside them`
- 야근 직장인: `a tired Korean office worker with a loosened necktie and a leather briefcase`
- 분리수거 어르신: `an elderly Korean neighbor slightly hunched, holding a cane, pulling a cart stacked with flattened cardboard`
- 편의점 봉투 학생: `a Korean high school student in a hoodie and earphones holding a plain unbranded plastic bag`
- 장 본 아주머니: `a Korean auntie with a hair bun and apron carrying two full grocery bags, one in each hand`
- 아이와 함께: `a Korean parent holding hands with a small sleepy child with pigtails`
- 늦은 학원생: `a small Korean elementary school kid with a big backpack and an academy bag, sleepy`
- 치킨 배달원: `a Korean food delivery rider wearing a motorcycle helmet and a plain insulated delivery bag`
- 우산 쓴 이웃: `a Korean neighbor holding an open folding umbrella, ordinary raincoat`
- 긴 목: `tall slender figure with an impossibly long stretched neck, head touching the door frame, dark silhouette`
- 긴 팔: `figure with both arms hanging past the knees, long fingers scraping the floor`
- 꺾인 고개: `figure with head bent 90 degrees onto the shoulder, long hair hanging straight down`
- 우산 얼굴 없음: `figure under an open umbrella with no face and no head, only an empty coat collar`
- 떠 있는 택배 상자: `courier figure holding a plain box, feet floating above the floor with a gap`
- 복도 기어오는 것: `low crawling figure on four long limbs, long wet hair dragging on the floor, wide silhouette`
- 빨간 마스크: `pale figure wearing a red cloth mask, long dark hair`
- 찢어진 입: `figure with a mouth torn ear to ear showing teeth, sunken eyes`
- 낡은 교복: `figure in a worn Korean school uniform skirt, no feet visible, very long hair`
- 소복 처녀: `figure in a white Korean hanbok mourning shroud, long black hair covering the face`
- 젖은 아낙: `drenched figure with wet hair plastered over the face, dripping water, puddle at the feet`
- 쌍둥이: `one wide figure with two heads side by side and three arms`
- 휠체어 할머니: `old woman slumped sideways in a manual wheelchair, head drooping`
- 천장에 매달린 것: `figure hanging upside down from the ceiling, feet attached at the top edge, long arms reaching down, hair hanging toward the floor` (이미지 맨 위에 발이 붙어야 함)
- 그림자 없는 손님: `very tall thin figure in a long coat and a fedora hat, tiny pale eyes, no shadow under the feet`

## 5. 파일 이름 요약
```
assets/
  bg_corridor.png
  resident_01.png … resident_10.png
  ghost_01.png … ghost_15.png
  asset-manifest.json   ← enabled: true 로 바꾸면 PNG 사용 시작
```
