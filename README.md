# HUB — 개인 자동화 대시보드 (발췌본)

> 이 저장소는 개인 자동화 모노레포의 대시보드(HUB) 코드를 발췌한 것입니다.
> **원본 저장소의 수집 모듈(`naver-blog`, `threads` 등)에 의존하는 발췌본이라 단독 실행되지 않습니다.**
> 블로그 ID·계정·도메인·경로는 모두 `blog-a`, `example.com`, `$REPO` 같은 자리표시자로 바꿨고,
> 개인 데이터(재무·라이프로그·주식·설정 화면)는 제외했습니다. 코드를 읽고 구조를 참고하는 용도입니다.

## 풀려는 문제

자동화(크론·봇)가 늘어나면 어느 하나가 조용히 멈춰도 알아채기 어렵습니다.
HUB 는 "보여주기"보다 **고장과 할 일을 한 화면에서 확인**하는 것을 1차 목적으로 둡니다.
맨 위 "확인 필요" 칸에 크론·로그인·수집 지연·오늘 할당량 같은 항목을 모으고, 성과 지표는 보조로 둡니다.

## 구조

```
cron(5분)  build.py / platforms.py / infra.py ... → web/data/*.json   (정적 JSON)
정적 서버(Caddy 등) ── web/ 를 그대로 서빙          ← 브라우저가 60초마다 JSON 재조회
외부 기기 ── Cloudflare ingest Worker(KV 수신함) ← 서버가 cron 으로 가져가고 지움
```

- **상시 프로세스 0개.** 수집은 cron, 화면은 정적 파일, 새로고침 단추는 systemd socket 이 요청마다 `refresh.py` 를 띄웠다가 끝나면 사라집니다.
- `web/` — HTML + 공통 JS/CSS (`common.js` 메뉴·데이터 조회, `dashboard.css`). 외부 번들러 없음.
- `build.py` — 블로그 장부·로그를 읽어 `naver-blog.json` 생성. `platforms.py` — 그 밖 플랫폼별 JSON. `infra.py` — 외부 API 사용량·서버 상태.
- `alerts.py` / `alert_feed.py` — 빨간 항목을 디스코드로 알림(웹훅 주소는 환경변수·`~/.config`, 저장소에 없음).
- `suggest.py` — 매일 1회 LLM 으로 개선 "제안"만 만듭니다(아무것도 자동으로 바꾸지 않음).
- `ingest-worker/` — 쓰기 전용 토큰(SEND)과 읽기·삭제 토큰(PULL)을 분리한 Cloudflare Worker + KV 수신함. 시크릿은 `wrangler secret put` 으로만 넣습니다.
- `systemd/`, `crontab.example` — 배포 예시(경로는 자리표시자).

## 판정 규칙

- **크론 성공은 종료코드가 아니라 "성공 때만 찍히는 로그 줄"로 판정합니다.** 예정 시각 + 여유 시간 안에 그 줄이 없으면 실패입니다.
- **15분 넘게 갱신이 없거나**, 조회 실패·형식 이상·`errors` 비어 있지 않음이면 그 플랫폼의 확인 칸을 "데이터" 칸 하나로 바꿉니다. 오래된 수치로 정상 표시하지 않습니다.
- 자동 개선 제안은 표본이 적으면(5건 미만) "판단 보류"로 둡니다.

## 새 플랫폼 추가

1. `platforms.py` 에 `checks`·`links` 를 담은 dict 를 돌려주는 함수 추가, `PLATFORMS` 에 한 줄 등록.
2. `web/assets/common.js` 의 `PAGES` 에 한 줄 추가.
3. 기존 HTML 을 본떠 `<body data-page="...">` 인 페이지 하나 추가 (`platform.js` 가 공통 렌더링).

## 검증

```
cd dashboard
python3 alerts.py --selftest
python3 platforms.py --selftest   # threads 모듈 등 원본 의존으로 발췌본에서는 실패할 수 있음
python3 test_refresh_review.py
```

화면은 헤드리스 브라우저로 1440px·390px 폭 스크린샷을 찍어 콘솔 오류와 가로 스크롤(`scrollWidth`)을 확인합니다.
`build.py --selftest` 등은 원본의 `config` 모듈이 필요해 발췌본에서는 돌지 않습니다.

## 라이선스

MIT — `LICENSE` 참고.
