# 🎮 Play.hancum

로그인 없이 바로 즐기는 작은 웹게임 오락실입니다.
설치도, 가입도, 광고 팝업도 없이 브라우저에서 바로 플레이하고, 하던 진행은 브라우저(`localStorage`)에 조용히 저장됩니다.

> **https://play.hancum.com**

## 게임

| 게임 | 주소 | 소개 |
| --- | --- | --- |
| 🧵 숫자 십자수 | [`/games/cross-stitch/`](games/cross-stitch/) | 숫자를 따라 한 땀 한 땀, 기본 도안 9종 + 12월 1~31일 하루에 하나씩 열리는 겨울 도안 31종(모두 40종)을 완성하는 컬러링 십자수 |
| 🧩 퍼즐 게임 | 준비 중 | 머리를 쓰는 퍼즐 게임을 만들고 있어요 |
| 🍃 힐링 게임 | 준비 중 | 손끝이 편안해지는 힐링 게임을 준비하고 있어요 |

## 구조

```
/
├─ index.html          포털 (게임 목록)
├─ portal.css          포털 디자인
├─ portal.js           카드 렌더링 · 필터 · 저장된 진행 배지
├─ games.js            게임 레지스트리 (새 게임은 여기에 추가)
└─ games/
   └─ cross-stitch/    게임 #1 — 숫자 십자수
      ├─ index.html
      ├─ styles.css
      ├─ app.js
      ├─ patterns.js   도안 데이터 (자동 생성)
      └─ art/          도안 픽셀 아트 도구 (파이썬)
```

## 새 게임 추가하기

1. 게임을 `games/<폴더>/` 에 올립니다. (정적 파일이면 무엇이든 좋습니다)
2. `games.js` 의 `GAMES` 배열에 항목을 하나 추가합니다.

```js
{
  id: 'my-game',
  status: 'live',                 // 'live' | 'soon'
  emoji: '🎲',
  title: '내 게임',
  subtitle: 'My Game',
  desc: '한 줄 소개.',
  categories: ['퍼즐'],            // 포털 필터에 자동으로 추가됩니다
  meta: ['3단계', '자동 저장'],
  href: './games/my-game/',
  cta: '바로 플레이',
  progress: { key: 'my.progress.v1' }  // 선택 (카드에 진행 배지 표시)
}
```

필터·카드·"N개 플레이 가능" 표시는 `games.js` 를 읽어 자동으로 만들어집니다.

## 광고 자리

포털 하단에 AdSense 를 붙일 수 있도록 높이가 고정된 슬롯(`.ad-slot`)을 두었습니다.
`index.html` 의 `.ad-inner` 주석을 풀고 `data-ad-client` / `data-ad-slot` 값만 바꾸면 되고,
광고가 로드되어도 레이아웃이 밀리지 않습니다. 게임 화면에는 광고가 없습니다.

## 도메인 · 검색 · 광고 기반 파일

커스텀 도메인·애드센스·검색엔진용으로 루트에 다음 파일을 두었습니다. 지우지 말아 주세요.

- `CNAME` — `play.hancum.com` (GitHub Pages 커스텀 도메인)
- `ads.txt` — 애드센스 게시자 `pub-6398827381664797` 승인용
- `robots.txt` · `sitemap.xml` — `https://play.hancum.com/` 기준. 새 게임을 추가하면 `sitemap.xml` 에 주소 한 줄만 더하면 됩니다.

애드센스 로더 스크립트는 `index.html` 의 `<head>` 에 들어 있고, 광고 슬롯은 아래 "광고 자리" 의 `.ad-inner` 주석을 풀고 `data-ad-client` / `data-ad-slot` 만 채우면 됩니다.

## 로컬에서 실행

```bash
python3 -m http.server 8000
# http://localhost:8000        → 포털
# http://localhost:8000/games/cross-stitch/  → 십자수
```

GitHub Pages 는 `preview` 브랜치를 바라보고 있습니다. 수정은 `preview` 와 `main` 양쪽에 푸시하세요.

```bash
git push origin HEAD:preview HEAD:main
```
