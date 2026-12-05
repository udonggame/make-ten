# UDONG GAME · Make Ten

사이트 메인에서 Make Ten, 초감각 게임, 동서남북을 선택할 수 있습니다.

| 위치 | 내용 |
| --- | --- |
| `/` 또는 `/index.html` | 게임 선택 메인 화면 |
| `/make-ten/index.html` | Make Ten 게임과 리더보드 |
| `/directions/index.html` | 동서남북 게임과 전용 리더보드 |
| 초감각 게임 선택 | 기존 `https://chogamgak-game.netlify.app/`로 이동 |

초감각 게임은 기존 사이트를 연결하므로 소스 코드는 기존 비공개 저장소에서 관리합니다. 두 게임의 기록은 각각 기존 Netlify 프로젝트에 남습니다. Make Ten의 저장소 이름과 리더보드 API 경로도 유지합니다.

초감각 게임 주소는 `src/hub-config.json`에서 변경할 수 있습니다. 초감각 게임의 `메인 화면` 링크는 `https://make-ten-josi.netlify.app/`로 연결됩니다.

Make Ten은 5×5 숫자판에서 선택한 숫자의 합을 10으로 만드는 웹게임입니다.

## 게임 규칙

- 게임 선택 화면에서 Make Ten을 고르면 숫자판과 리더보드가 보이고, 숫자판 중앙의 `게임 시작` 버튼으로 시작 안내를 엽니다.
- 시작 안내 및 게임 종료 창에서는 시작·`Again?` 버튼 옆의 `메인 화면` 버튼으로 전체 게임 선택 화면에 돌아갑니다. 상단의 `메인 화면` 링크도 같은 곳으로 연결됩니다.
- Make Ten을 다시 선택하면 새로운 게임을 준비하며 저장된 리더보드 기록은 유지됩니다.
- 각 칸에는 1부터 9까지의 숫자가 표시됩니다.
- `게임 시작`을 누른 순간부터 경과 시간을 측정합니다.
- 임의의 여러 칸을 차례로 누르면 선택 색이 바뀌고 합계가 올라갑니다. 인접한 칸일 필요는 없습니다.
- 이미 선택한 칸은 다시 눌러도 더해지지 않습니다. 선택 취소는 없습니다.
- 합계가 정확히 10이면 선택한 칸만 새 숫자로 바뀌며 10점을 얻습니다.
- 합계가 10을 넘으면 즉시 Fail입니다. `Again?`으로 다시 시작합니다.
- 100점에 도달한 순간 시간을 멈춥니다. TOP 10에 해당하면 이름을 입력해 저장합니다.
- 기록이 10개보다 적으면 완주 기록을 등록할 수 있습니다. 10위와 같은 시간은 기존 기록을 우선합니다.
- 시간은 밀리초 단위로 기록하며 빠른 순서로 정렬합니다.
- 매우 드물게 합계 10을 만들 수 없는 판이 되면, 새로 채우는 칸만 다시 추첨해 진행 가능한 상태를 유지합니다.

## 동서남북 게임 규칙

- 3×3 배열에서 북·동·남·서 네 칸만 색칠되어 있고 나머지 다섯 칸은 비어 있습니다.
- 각 라운드가 시작되면 약 0.1초 간격으로 무작위 칸이 밝아집니다.
- 2초가 지나면 한 칸이 별도의 노란색으로 고정됩니다. 이때부터 사용자의 입력까지 반응시간을 측정합니다.
- 방향키로 해당 방향을 선택합니다. 휴대폰에서는 해당 칸을 터치해도 됩니다.
- 고정 신호 전에 누르거나 다른 방향을 누르면 즉시 Fail입니다.
- 성공하면 반응시간을 기록하고, 잠깐의 성공 표시 후 같은 방식으로 다음 라운드를 시작합니다.
- 다섯 번 모두 성공하면 종료합니다. 점수는 **5회 반응시간 합계(초) × 100**이며 낮을수록 좋습니다. 예: 합계 1.050초는 105.0점입니다.
- 각 반응시간은 밀리초 단위로 기록합니다. 같은 합계 기록은 먼저 등록한 기록을 우선합니다.
- TOP 10에 해당하면 이름을 입력해 저장합니다. 순위 밖이면 `Again?`으로 바로 재도전할 수 있습니다.
- 시작 안내와 종료 창에서 `Again?` 또는 시작 버튼 옆의 `메인 화면` 링크로 전체 게임 선택 화면에 돌아갈 수 있습니다.
- 키를 계속 누를 때의 자동 반복 입력은 반응으로 처리하지 않습니다. 다음 입력을 위해 키를 놓고 다시 눌러주세요.

동서남북 기록은 `GET/POST /api/direction-leaderboard`와 별도의 Netlify Blobs 저장소 `direction-reaction-v1`의 `top-ten` 키에 저장합니다. Make Ten이나 초감각 게임의 기록과 섞이지 않습니다. HTML 파일로 실행할 때는 브라우저의 `direction-reaction-best-v1`에 저장합니다.

소스는 `src/directions/`에 있으며 빌드하면 `dist/directions/index.html` 한 파일로 생성됩니다. 별도의 GitHub 저장소나 Netlify 사이트를 만들 필요 없이 기존 프로젝트에서 배포됩니다.

## 컴퓨터에서 바로 실행

`dist/index.html`을 더블클릭하면 게임 선택 페이지가 열립니다. `dist` 폴더와 하위 폴더를 함께 보관하세요. Make Ten은 필요한 화면과 코드를 한 파일에 포함하며, 초감각 게임은 기존 웹사이트에 연결되므로 인터넷 연결이 필요합니다.

이때 명예의 전당은 **현재 브라우저의 localStorage**에 저장됩니다. 브라우저 데이터를 지우거나 다른 브라우저를 사용하면 같은 기록을 볼 수 없습니다. Netlify 배포 후 공유 기록과도 별개입니다.

## GitHub에 등록

1. GitHub 로그인 후 오른쪽 위 `+` → `New repository`를 선택합니다.
2. 저장소 이름은 `make-ten`으로 정합니다. 공개 여부는 원하는 대로 선택합니다.
3. 저장소를 만든 후 `uploading an existing file` 또는 `Add file` → `Upload files`를 선택합니다.
4. 이 프로젝트 폴더 **안의 파일과 하위 폴더**를 올립니다. 저장소 최상위에 `package.json`, `netlify.toml`, `src`, `scripts`, `netlify`, `dist`가 있어야 합니다.
5. `Commit changes`로 저장합니다. ZIP 자체만 업로드하면 실행되지 않습니다. ZIP을 먼저 풀어주세요.

## Netlify에 연결

1. Netlify 로그인 후 `Add new project` → `Import a Git repository`를 선택합니다.
2. GitHub를 선택하고 `make-ten` 저장소 접근을 허용합니다.
3. `make-ten` 저장소를 선택합니다.
4. Base directory는 비워두고, Build command는 `npm run build`, Publish directory는 `dist`인지 확인합니다. `netlify.toml`에 설정되어 있습니다.
5. `Publish`로 배포합니다. 필요한 패키지와 서버 함수를 Netlify가 함께 준비합니다.
6. 방문자가 접근할 수 있는 공개 상태인지 확인하고 제공된 사이트 주소를 공유합니다. 새 계정은 비공개로 시작할 수 있습니다.

GitHub 파일을 수정하고 Commit하면 Netlify가 연결된 브랜치를 다시 배포합니다.

**공유 명예의 전당을 사용하려면 위의 GitHub 연결 배포를 사용하세요.** `dist/index.html`만 수동 업로드하거나 GitHub Pages에 올리면 서버 저장 기능이 포함되지 않습니다.

## 기록 저장 구조

- 사이트의 `GET /api/leaderboard`: 현재 TOP 10을 불러옵니다.
- `POST /api/leaderboard`: 이름, 시간, 완료한 게임의 선택 내역을 검증한 후 순위에 들면 등록합니다.
- Netlify Functions와 `@netlify/blobs`의 사이트 공용 저장소를 사용합니다. 별도 데이터베이스 가입이나 비밀키 입력이 필요하지 않습니다.
- 저장소 이름: `make-ten-v1`, 키: `top-ten`. 새 배포를 해도 같은 Netlify 프로젝트의 기록이 유지됩니다.
- 조건부 쓰기와 재시도로 동시 등록 시 기존 기록이 덮어써지는 것을 방지합니다.
- 등록 요청을 반복해도 같은 게임 ID는 중복 등록하지 않습니다.
- 네트워크 오류가 발생하면 저장 성공으로 표시하지 않으며, 같은 기록을 재시도할 수 있습니다.
- 개인용 캐주얼 게임 수준의 검증입니다. 선택 내역과 100점 완주는 서버에서 확인하지만, 브라우저에서 보고하는 시간이나 자동 플레이를 엄격하게 보증하는 대회용 검증은 아닙니다.
- 기록은 방문자가 볼 수 있는 이름과 시간으로 공개됩니다. 닉네임을 사용해도 됩니다.

## 소스 수정과 확인

Node.js 22 이상에서:

```sh
npm install
npm run build
npm test
```

`src/hub.html`은 게임 선택 화면입니다. Make Ten의 `src/index.html`, `src/style.css`, `src/core.js`, `src/app.js`를 수정하고 빌드하면 `dist/make-ten/index.html`에 반영됩니다. 리더보드 API는 기존과 동일한 `/api/leaderboard`입니다.

테스트는 Make Ten의 기본 규칙과 완주, 동서남북의 2초 신호·방향 입력·5회 합계·오답·빠른 입력, 게임별 순위 정렬, 저장 실패, 중복 등록과 동시 등록을 검사합니다. 실제 배포 후에는 다른 브라우저에서 공유 기록을 불러오는지도 확인하세요.

## 공식 안내

- GitHub 저장소 만들기: https://docs.github.com/en/get-started/start-your-journey/creating-a-repository-for-your-project-on-github
- Netlify 저장소 연결 배포: https://docs.netlify.com/start/quickstarts/deploy-from-repository/
- Netlify Blobs: https://docs.netlify.com/build/data-and-storage/netlify-blobs/
