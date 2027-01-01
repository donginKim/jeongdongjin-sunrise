# 정동진 온라인 해넘이

2027년 1월 1일 오후 5시 16분에 맞춰 새해 첫 해가 지고, 참여자의 새해 소망이 모두의 화면에 떠오르는 1회성 웹앱입니다. 서버는 외부 패키지 없이 Node 20.11 이상에서 돌아갑니다.

    ADMIN_TOKEN=긴암호 npm start    # http://localhost:3000
    npm test

부적절한 소망은 `/admin`에서 암호를 넣고 지웁니다.

| 환경 변수 | 뜻 | 기본값 |
|---|---|---|
| `ADMIN_TOKEN` | 관리자 암호. 없으면 지우기를 쓸 수 없음 | 없음 |
| `TRUST_PROXY` | 앞단 프록시 수. Railway는 2. `/api/admin/ip`로 확인 | 0 |
| `POSTS_PER_MINUTE` | IP당 분당 소망 수. 한 사람은 따로 5, 10, 20, 30초씩 기다린다 | 30 |
| `MAX_CLIENTS` | 동시 접속 상한 | 5000 |
| `ALLOW_ORIGIN` | 화면을 다른 주소(GitHub Pages)에 둘 때 그 주소 | 없음 |
| `DATA_FILE` | 소망 저장 파일 | `data/wishes.jsonl` |

접속자 목록이 메모리에 있으므로 **인스턴스는 1개**로 띄워야 합니다. 요청이 없을 때 잠드는 요금제나 서버리스 환경은 맞지 않습니다. 영구 디스크가 없으면 재시작할 때 소망이 사라집니다.

화면은 `main`에 push하면 GitHub Pages에 올라가고, 소망 서버는 Railway에서 돌아갑니다. 서버 주소는 `src/main.js`와 `public/app.js`의 `API`에 있습니다.

## 1:1 정동진

`src/`의 three.js 코드를 고친 뒤에는 묶음 파일 `public/world.js`를 다시 만들어 함께 커밋합니다.

    npm install && npm run build

WebGL2를 쓸 수 없는 기기에서는 2D 화면(`public/app.js`)이 대신 나옵니다.

- 실제 자료: 해안선, 지형 높이, 건물 위치와 바닥 모양, 철길, 도로. 1단위가 1m입니다.
- 어림한 것: 건물 높이와 외벽, 나무와 사람의 위치, 모래시계 크기, 해의 크기(실제의 약 4배). 해의 방위와 높이는 시각으로 계산한 값이고, 큰 해가 일몰 시각에 다 사라지도록 지평선 가까이에서만 0.7도까지 낮춥니다.
- 지어낸 것: 해변 카페, 거실, 술집, 처음 서는 자리의 3m 모래 언덕.
- 뺀 것: 서쪽의 먼 산. 실제 해변에서는 능선이 약 5.5도 높이라 해가 일몰보다 30분 넘게 먼저 가려집니다.
- 날씨: [Open-Meteo](https://open-meteo.com/)의 지금 날씨(CC BY 4.0, 비상업용 무료)를 서버가 10분마다 받습니다. 화면에는 날씨, 기온, 바람을 적고 눈과 비만 내리게 합니다. 하늘과 구름은 바꾸지 않습니다. `WEATHER_URL`을 비우면 끕니다.
- 하얀 사람 모형: 지금 함께 보고 있는 사람 수(나 제외). PC는 300명, 휴대폰은 120명까지 그립니다.

지도 자료 © [OpenStreetMap](https://www.openstreetmap.org/copyright) 기여자(ODbL). 고도 자료는 [Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)입니다. 손, 배, 소나무, 사람 모델은 Higgsfield로 생성했습니다.
