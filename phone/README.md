# 교사 위젯 폰 화면

PC 위젯이 OneDrive에 저장한 `teacher-widget-phone.json`을 폰에서 보여 주는 웹 앱(PWA)입니다.

- 주소: **https://kinggodgirl.github.io/teacher-widget/**
- 보이는 것: 오늘 수업(+진도 다음 차시), 주간 시간표, 할 일·내 일정, 진도, 메모, 급식·학사일정
- 쿨메신저 쪽지, 할 일의 원래 쪽지 글, 파일 경로, 스킨 그림은 PC 밖으로 내보내지 않습니다.
- 이 페이지는 GitHub에 올라가 있지만, 선생님 자료는 **폰 ↔ 선생님 OneDrive** 사이에서만 오갑니다. 로그인 권한은 `Files.ReadWrite`(읽고 쓰기)입니다. 폰에서 적은 할 일·체크를 OneDrive에 올리기 때문입니다.

## 1. PC 위젯 설정

⚙ 설정 → **폰으로 보기 (OneDrive)** → "폰에서 볼 수 있게 OneDrive에 저장하기"를 켭니다.
OneDrive 폴더를 자동으로 찾아 `OneDrive\교사위젯\teacher-widget-phone.json`에 저장합니다.
(내용이 바뀌면 몇 초 뒤, 그리고 30분마다 다시 저장)

## 2. Microsoft 앱 등록 (처음 한 번)

Microsoft 로그인을 쓰려면 "앱 등록"이 하나 필요합니다. 비용은 들지 않습니다.

1. PC에서 https://entra.microsoft.com 에 **학교 계정**으로 로그인
2. 왼쪽 **앱 등록**(App registrations) → **새 등록**
3. 이름: `교사 위젯 폰`
4. 지원되는 계정 유형: **모든 조직 디렉터리의 계정 및 개인 Microsoft 계정**
5. 리디렉션 URI: 플랫폼 **단일 페이지 애플리케이션(SPA)**, 주소 `https://kinggodgirl.github.io/teacher-widget/`
6. **등록** → 개요 화면의 **애플리케이션(클라이언트) ID**를 복사
7. (선택) **API 사용 권한**에 Microsoft Graph → 위임된 권한 → `Files.ReadWrite` 추가

"앱 등록 권한이 없습니다"가 나오면 학교(교육청) 관리자가 막아 둔 것입니다. 이때는
개인 Microsoft 계정으로 https://azure.microsoft.com/free 무료 가입을 하면 생기는 디렉터리에서 같은 순서로 등록하면 됩니다.

복사한 ID는 `phone/config.js`의 `clientId`에 넣거나(그러면 폰에서 입력할 필요 없음), 폰에서 처음 열 때 화면에 붙여 넣으면 됩니다.

## 3. 폰에서

1. 크롬으로 주소를 열고 Microsoft 계정으로 로그인 (PC 위젯이 저장하는 OneDrive와 같은 계정)
2. 크롬 메뉴 ⋮ → **홈 화면에 추가** → 앱처럼 아이콘이 생깁니다

### 학교 계정 로그인에서 "관리자 승인 필요"가 나오면

학교(교육청) Microsoft 365가 외부 앱 연결을 막아 둔 경우입니다. 두 가지 방법이 있습니다.

- 학교 정보부(관리자)에게 "교사 위젯 폰" 앱의 Files.ReadWrite 권한 승인을 부탁하기
- **개인 Microsoft 계정의 OneDrive** 쓰기: PC에 개인 계정 OneDrive도 로그인해 두고, 위젯 설정에서 "다른 폴더…"로 개인 OneDrive 안의 폴더를 고른 뒤, 폰에서는 개인 계정으로 로그인

## 개발 메모

- `main` 브랜치에서 `phone/` 이 바뀌면 `.github/workflows/pages.yml`이 GitHub Pages로 올립니다.
- 로그인: `@azure/msal-browser` 4.30.0 (`msal-browser.min.js`, MIT, `msal-browser.LICENSE.txt`) 리디렉트 방식, 토큰은 폰 브라우저 localStorage.
- 파일 찾기: 기억해 둔 파일 ID → `config.js`의 경로 → OneDrive 전체에서 이름으로 검색.
## 폰에서 적기 (1.19.0)

- 오늘·할 일 화면 위 입력 칸에 적으면 PC 위젯의 할 일 **수집함**으로 들어갑니다. 마감은 PC처럼 기본 오늘(내일·없음으로 바꿀 수 있음).
- 할 일 앞 ☐를 누르면 완료(다시 누르면 풀기).
- 폰은 `교사위젯/phone-inbox/` 폴더에 작은 파일을 하나씩 올리고, PC 위젯(`src/phone-inbox.js`)이 1분마다 읽어 반영한 뒤 그 파일을 지웁니다. PC가 꺼져 있으면 파일이 남아 있다가 다음에 켤 때 들어갑니다.
- PC가 반영한 새 파일이 오기 전까지 폰은 적은 것을 흐리게 "PC로 보내는 중"으로 보여 줍니다.
- 예전 버전에서 로그인했던 폰은 처음 한 번 쓰기 권한 동의 창이 다시 뜹니다.
