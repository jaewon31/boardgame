# 10-3 · Table Mate 정식 운영 배포 (2026-12-15, Claude Code)

> 사용자 최종 승인("Table Mate 정식 운영 배포")에 따라 실행했다. 별도 TEST 웹 배포는 생략하고, 운영 서버 배포·검증 → 운영 웹 배포 순서로 진행했다.
> 결론: **운영 서버와 운영 웹 모두 `566d605`로 배포 완료, 스모크 핵심 항목 PASS, 롤백 조건 해당 없음.**
> 실기기·실제 사람 다수 플레이·접근성 검증은 **실행하지 않았다(PASS 아님)**. 이 항목들은 아래 9절 체크리스트로 사용자 실사용 안정화 단계에서 확인한다.
> 비밀값(JWT·키·DB 비밀번호)과 개인정보는 기록하지 않았다. Supabase는 읽기 전용 집계만 조회했다.

## 1. 배포 결과 요약

| 구분 | 배포 전 | 배포 후 |
|---|---|---|
| 운영 웹 주소 | https://friends-table-staging.pages.dev (변경 없음) | 동일 |
| 운영 웹 배포 | Cloudflare Pages `bfdb7be7` (`f6f34f4`) | **`6b1d1229-03c6-4a73-b2cd-13d229616b03`** (`566d605`, Production, 브랜치 `deploy/web-staging`) |
| 운영 웹 번들 | `index-308db4ca….js` | `index-7d6b0ce95fb0ab8cb2da6b497757a97e.js` |
| TEST 웹 별칭 `test.` | `6b9c16b8` (`f6f34f4`) | **변경 없음**(그대로 구버전, 같은 운영 서버 사용) |
| 게임 서버 주소 | https://boardgameserver-production.up.railway.app (변경 없음) | 동일 |
| Railway 배포 | `42aa3a25-4a79-4689-9c37-70bba06012c6` (`f6f34f4`) | **`a0a3c887-77ab-4d1d-8455-9fc8a28bef2f`** (`566d605`, CLI 업로드) |
| Railway 이미지 | — | `sha256:76313561f3dc6a29c366e98488f74d787f9e58360673e2752ffbcd24f4a0f1be` |
| `MAX_CONNECTIONS_PER_IP` | 미설정(기본 60) | **240** (`--skip-deploys`로 설정 후 배포 시 반영, 컨테이너에서 240 확인) |
| 서버 전체 한도·기타 변수 | 기본 240, `TRUSTED_PROXY_IPS` 미설정 | **변경 없음** |
| SQLite 볼륨 `/data` | 유지 | 유지(같은 볼륨 마운트, 기존 파일 그대로 사용) |
| Supabase | — | **SQL·설정 변경 없음** |

시각(UTC): 변수 설정 09:02 → Railway 빌드·배포 09:02:47 생성, 09:03:35 `server_started`(`durable:true`) → 구 웹 스모크 09:04~09:09 → Pages 배포 약 09:10 → 신 웹 스모크 09:10~09:13.

## 2. 배포 직전 확인 (§2)

| 항목 | 결과 |
|---|---|
| 로컬·원격 HEAD | 둘 다 `566d6058b4b0cebc923d4d519a4c5f92a81ee333`, 작업 트리 깨끗(미추적 `.agents/`·webm만) |
| 배포 소스 | `git archive 566d605`를 스크래치 폴더에 풀어 업로드(로컬 미커밋 파일 미포함, `.env*`는 예시 파일만). 배포 후 컨테이너의 서버·shared 핵심 파일 6개 SHA-256이 `566d605`와 일치 |
| 제품 코드 | `16b47f4..566d605` 사이 `apps`·`packages`·`scripts`·`.github`·`package*.json` 차이 없음 |
| CI | 566d605: Check project · Verify server image 모두 success(10-2 마감 시 확인) |
| 운영 방·연결 | 배포 직전 `server_stats` 3회 연속 rooms 0 · connections 0 (08:59~09:01Z) |
| 점검 공지 | 에이전트는 공지 채널이 없어 **수행하지 않음**. 배포 시점 접속자 0이라 영향 없음 |
| 백업 이후 데이터 변경 | `/data` 세 파일 SHA-256이 백업 세트 `ft-ops-014-f6f34f4-20261215T083736Z`와 **완전히 동일** → 추가 백업 불필요, 기존 세트 유효 |
| 웹 빌드 입력 | 로컬 운영 빌드 값 3개가 Pages Production 환경 변수와 일치(값 미출력), 서버=운영 Railway, Supabase=운영 프로젝트 |
| Pages 설정 | 운영 브랜치 `deploy/web-staging`, Git 자동 운영 배포 꺼짐 확인 |
| 복구 대상 | 서버 `42aa3a25`(f6f34f4), 웹 `bfdb7be7`(f6f34f4), DB 백업 세트(로컬, Git 밖) |

## 3. Railway 서버 배포 (§3)

1. `railway variable set MAX_CONNECTIONS_PER_IP=240 --skip-deploys` → 재배포 발생 없음 확인(배포 목록 불변), 값 240 확인.
2. `railway up <566d605 archive> --path-as-root --service <@boardgame/server> --environment <production> --ci` → 빌드·배포 성공, 이전 배포 `42aa3a25`는 REMOVED(기록 보존, 롤백 가능).

배포 후 확인:

| 항목 | 결과 |
|---|---|
| `/health` | 200 `{"status":"ok"}` |
| 시작 로그 | `server_started` 1회, `durable:true`, 재시작 0회 |
| 오류 로그 | 배포 이후 전체 로그 level이 모두 `info`(warn·error 0건) |
| WSS·실제 인증 | 실제 Supabase JWT로 `ws_authenticated` 40건, 실패·거부 0, 인증 재확인 실패 0(`recheckRejected` 0) |
| 연결 제한 | 컨테이너 환경 변수 240 확인. 스모크 중 같은 주소 동시 연결 최대 2 |
| 기존 데이터 로드 | 상태 DB checkpoint 정상 로드(방 0), `stats.sqlite` 무결성 ok |
| 메모리 | 서버 자체 지표 RSS 약 102~104 MB |
| Railway 메트릭 | `railway metrics` 호출이 이번에는 권한 오류로 실패 → **미확인**(서버 자체 지표로 대체) |

## 4. 구 운영 웹(`f6f34f4`) + 신 서버 스모크 (§4)

검증용 익명 계정 `QA검증A`, `QA검증B`를 운영 웹에서 새로 만들어 사용했다(분리된 Chrome 프로필 2개, Playwright headless). 실제 사용자 전적은 건드리지 않았다.

| 항목 | 결과 |
|---|---|
| 계정 생성·인증 | PASS (닉네임 시작 → 홈, 서버 WSS 인증) |
| 방 만들기 | PASS (방 코드 `DCNHRUMJ`) |
| 초대 링크 입장 | PASS (`/join/DCNHRUMJ`로 B 입장) |
| 재접속 | PASS (두 계정 새로고침 후 같은 방으로 자동 복귀) |
| 착석·승인 | PASS (A 바로 앉기, B 착석 요청 → A 승인) |
| 기본 게임 | PASS (3판 진행, 쇼다운 지급 40 정확, `chip_audit` 정상) |
| 구 예약 호환 | PASS — 구 웹 "콜 예약"(BB, 낼 칩 0)이 신 서버에서 체크 전용으로 처리돼 상대 콜 후 자동 체크로 플롭 진행(10-1 2.1절 정책대로) |
| 오늘 결과 | PASS (A +20 / B −20, 판 수·승수 일치) |
| 방 나가기 | PASS (B → A 순서, 두 계정 홈 복귀, 방 정리) |
| 친구 요청·수락 | PASS (친구 코드로 요청 → 수락) |
| 친구 전적 비교 | PASS (함께한 4판, 팟 획득 3/1, 순손익 +30/−30 — 서버 전적 API와 007 권한 함수 경유) |
| 구 웹의 신기능 | 구 웹에는 친구 접속 상태·직접 초대 UI가 없음(예상대로, 오류 없음) |

## 5. Cloudflare 운영 웹 배포 (§5)

- 빌드: `566d605` 작업 트리(깨끗)에서 `node --env-file=apps/mobile/.env.pages-production.local scripts/build-pages.cjs` → "Pages build verified: 40 static files", `check-web-release.cjs` PASS.
- 번들 확인: 운영 Railway 주소·운영 Supabase 참조 포함, 테스트 Supabase 참조 0, `service_role` 0. (`sb_secret` 문자열 1건은 Supabase 라이브러리의 키 형식 판별 코드로, 구 운영 번들에도 동일하게 있음 — 비밀값 아님.)
- 배포: `wrangler pages deploy apps/mobile/dist-web --project-name friends-table-staging --branch deploy/web-staging --commit-hash 566d605…` → Production `6b1d1229`.
- TEST 별칭(`test.`)은 배포하지 않았고 여전히 `6b9c16b8`(구 번들)임을 확인.

배포 후 확인:

| 항목 | 결과 |
|---|---|
| HTTPS·정적 파일 | `/` 200, 새 번들 200, `manifest.webmanifest` 200, 없는 파일 404 |
| `/join/*` 라우팅 | `/join/ABCDEFGH` 200(앱 셸) |
| 캐시 헤더 | `Cache-Control: no-cache`, `X-Content-Type-Options: nosniff` |
| 새로고침 시 최신 버전 | 기존 프로필 두 개가 다시 열었을 때 새 번들 `index-7d6b0ce9…` 로드 |
| 기존 계정 복원 | PASS (두 검증 계정이 같은 닉네임으로 자동 로그인) |
| 친구 접속 상태 | PASS (A 친구 목록에서 B "온라인") |
| 직접 게임 초대 | PASS (A 방 메뉴 "QA검증B 게임 초대" → B 홈에 초대 카드 → 수락 시 방 `HRYJW8GZ` 입장) |
| 게임·체크 예약 | PASS (BB "체크 예약" → 상대 콜 시 자동 체크, 쇼다운 지급 40 정확) |
| 정산·퇴장 | PASS (B 1,020 / A 980, 두 계정 퇴장 후 홈) |
| 브라우저 콘솔 | 오류(pageerror·console.error)·HTTP 4xx/5xx **0건**. 경고는 headless 환경의 효과음 자동재생 실패(`game_audio` error 5건)와 RN Web 개발 경고(`useNativeDriver`, `apple-mobile-web-app-capable`)뿐 |
| 서버 오류 | 0건(전체 info) |

## 6. 데이터 보존 비교

| 데이터 | 배포 전(백업) | 배포 후 | 판정 |
|---|---|---|---|
| `recorded_hands` | 488 | 493 (+5 = 검증 계정 판) | 기존 488행 내용 해시 일치 |
| `account_results` | 1121 | 1131 (+10) | 기존 1121행 내용 해시 일치 |
| 전적 보유 계정 | 15 | 17 (+2 검증 계정) | 기존 계정 변화 없음 |
| `stats.sqlite` 무결성 | ok | ok | — |
| Supabase 사용자 | 85 (익명 83) | 87 (익명 85) | +2 검증 계정 |
| 프로필 | 85 | 87 (09:00 이전 생성분 85 그대로) | — |
| 수락된 친구 관계 | 6 | 7 (+1 검증 계정 쌍) | — |
| 계정 세션 | 81 | 83 | +2 검증 계정 |

데이터 손실·중복 정산·권한 우회 없음 → §6 중단·롤백 조건 해당 없음.

## 7. 남는 결함·미검증 항목

- **실행하지 않음(PASS 아님)**: iOS·Android 실기기, 설치형 PWA, 백그라운드 복귀, 실제 효과음 청취, 스크린리더·접근성, 실제 사람 3~6인 다기기 플레이, 사이드팟·올인 실기기, 타임아웃 자동 폴드 실관찰, 5분 재접속 경계.
- 스모크는 단일 PC headless Chrome에서 두 계정으로만 진행했다. 효과음 오류 경고는 headless 자동재생 제한으로 보이며 실기기에서 확인이 필요하다.
- Railway 대시보드 메트릭(CPU·네트워크)은 미확인.
- 검증 계정 2개(`QA검증A`, `QA검증B`)와 이들의 친구 관계·5판 전적이 운영 DB에 남아 있다(삭제 금지 지시에 따라 유지). 실제 사용자 통계에는 영향이 없다.
- 점검 공지는 수행하지 않았다(접속자 0 상태에서 배포).
- TEST 별칭(`test.`)은 구 웹이며 신 서버와 함께 동작한다(구 예약 호환 정책 적용). 필요하면 별도 승인으로 갱신한다.
- 이번 배포 결과와 문서 변경은 **커밋·push하지 않았다**(별도 승인 필요). `main` 병합 없음 — Railway가 `main` 자동 배포에 연결돼 있으므로 병합 시 배포 영향을 먼저 확인해야 한다.

## 8. 롤백 절차 (필요 시, 사용자 판단)

| 대상 | 절차 |
|---|---|
| 운영 웹 | Cloudflare Pages `friends-table-staging` → Deployments에서 `bfdb7be7`를 Rollback(또는 같은 결과물 재배포). 서버와 독립적으로 가능 |
| 서버 | Railway에서 `42aa3a25` Redeploy 또는 `git archive f6f34f4` 업로드. **반드시 `MAX_CONNECTIONS_PER_IP` 변수 삭제**(`railway variable delete MAX_CONNECTIONS_PER_IP`)로 기존 상태 복원. 신→구 롤백 시 체크·무조건 콜 예약만 사라짐(P-3 검증) |
| 순서 | 서버만 되돌리면 신 웹은 예약 버튼·접속 상태가 꺼진 채 동작. 웹·서버 모두 되돌릴 때는 웹 먼저 권장 |
| DB | **자동 복원하지 않음.** 복원 시 배포 이후 정상 전적이 사라지므로 별도 승인 후 백업 세트 `C:\Users\jwseo\TableMateBackups\ft-ops-014-f6f34f4-20261215T083736Z`(SHA-256 manifest 포함) 사용 |

## 9. 사용자 실기기 확인 체크리스트 (실사용 안정화)

- [ ] iPhone Safari·Android Chrome에서 기존 계정으로 접속 시 새 화면(버튼 "방 만들기"/"방 입장")이 보이는지. 이전 화면이면 앱을 완전히 닫고 다시 열기
- [ ] 설치형 PWA 재실행 시 새 버전 적용·계정 유지
- [ ] 친구 접속 상태(온라인·게임 중·오프라인) 표시와 직접 게임 초대 수락
- [ ] 3~6인 실제 플레이: 체크 예약·무조건 콜 예약, 올인·사이드팟, 타임아웃 자동 폴드, 리바이
- [ ] 화면 잠금·앱 전환 후 복귀, 5분 이상 이탈 후 재접속
- [ ] 효과음·애니메이션 체감(누락·지연)
- [ ] 문제가 생기면 시각·방 코드·기기·화면을 기록해 전달(서버 로그는 약 하루만 보존)

## 10. 이번 작업에서 하지 않은 것

신규 기능·디자인 개발, Supabase SQL·설정 변경, 데이터 삭제·초기화, `main` 병합, TEST 서버·TEST 웹 삭제·중지·변경, 커밋·push, DB 복원.
