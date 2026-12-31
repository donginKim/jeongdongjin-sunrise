# 정동진 온라인 해돋이

2027년 1월 1일 오전 7시 39분에 맞춰 해가 뜨고, 참여자의 새해 소망이 모두의 화면에 떠오르는 1회성 웹앱입니다. 외부 패키지 없이 Node 20.11 이상에서 돌아갑니다.

    ADMIN_TOKEN=긴암호 npm start    # http://localhost:3000
    npm test

부적절한 소망은 `/admin`에서 암호를 넣고 지웁니다.

| 환경 변수 | 뜻 | 기본값 |
|---|---|---|
| `ADMIN_TOKEN` | 관리자 암호. 없으면 지우기를 쓸 수 없음 | 없음 |
| `TRUST_PROXY` | 앞단 프록시 수. Railway는 2. `/api/admin/ip`로 확인 | 0 |
| `POSTS_PER_MINUTE` | IP당 분당 소망 수 | 10 |
| `MAX_CLIENTS` | 동시 접속 상한 | 5000 |
| `ALLOW_ORIGIN` | 화면을 다른 주소(GitHub Pages)에 둘 때 그 주소 | 없음 |
| `DATA_FILE` | 소망 저장 파일 | `data/wishes.jsonl` |

접속자 목록이 메모리에 있으므로 **인스턴스는 1개**로 띄워야 합니다. 요청이 없을 때 잠드는 요금제나 서버리스 환경은 맞지 않습니다. 영구 디스크가 없으면 재시작할 때 소망이 사라집니다.

화면(`public/index.html`, `public/app.js`)은 `main`에 push하면 GitHub Pages에 올라가고, 소망 서버는 Railway에서 돌아갑니다. 서버 주소는 `public/app.js`의 `API`에 있습니다.
