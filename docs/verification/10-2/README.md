# 10-2 · 서버·인증·DB 종합 검증 및 백업 준비 (읽기 전용 조사)

- 작성: 2026-12-15 KST · Claude Code
- 기준: 브랜치 `feature/seat-management`, HEAD `16b47f40f6bb39a83430a3d2f3f960fd7c3ebb86`(로컬 = origin). 운영 배포는 `f6f34f4`(2026-12-11).
- 선행: [10-1 조사·계획](../10-1/README.md) 승인(2026-12-15).
- 범위: 사용자가 승인한 R-1~R-5 **읽기 전용** 조회(Railway CLI, Cloudflare wrangler/API GET, Supabase MCP `supabase_read_only_user`, 공개 health URL). 원격 설정·DB·배포·백업 실행 없음. 제품 코드 변경 없음. 커밋·push 없음.
- 재사용: 로컬 검증 결과와 HEAD `16b47f4`의 GitHub Actions 2종 PASS([9-1 기록](../9-1/README.md))를 그대로 인용한다. 이번 단계에서는 테스트를 다시 실행하지 않았다.
- 표기: **[확인]** 원격에서 실제로 조회한 사실, **[코드]** 저장소 코드에서 확인한 사실, **[추정]** 근거가 있는 추론, **[미확인]** 접근 제한·보존 기간·승인 범위 때문에 확인하지 못한 항목.
- 보안: 키·토큰·비밀번호·URL에 포함된 비밀값은 기록하지 않았다. 환경변수는 이름과 비밀이 아닌 설정값만 적었다. 사용자 데이터는 집계 숫자만 조회했다. 접속자 IP와 연결 ID는 익명 별칭으로 바꿔 대조했고 원문은 보고서에 남기지 않았다(작업용 임시 파일은 로컬 scratch에만 있음).

## 0. 사용자 확정 사항 (2026-12-15)

| ID | 결정 |
| --- | --- |
| D-2 | TEST·운영 환경 공유를 유지한다. 별도의 상시 테스트 서버를 구축하지 않는다. 따라서 10-3의 서버 배포는 **실제 운영 변경**으로 취급한다. |
| D-3 | 7-6 철회. 기존 미검증 항목은 10단계에 유지한다. |
| D-4 | 007 SQL은 실제 설치 상태와 저장소 파일을 비교한 뒤 정식 등록 여부를 결정한다(→ 4절). |
| D-9 | 10-2 완료 후 10단계 문서와 12-11 배포 기록을 **분리 커밋**한다(커밋은 별도 실행 승인). |
| 기타 | 신규 기능 BACKLOG는 출시 이후로 보류한다. 과거 배포 정책은 철회하되 기존 배포 사실, 데이터 보존·복구 절차는 보존한다. |

## 1. 현재 운영 환경 실측

| 항목 | 결과 | 구분 |
| --- | --- | --- |
| Railway 프로젝트·환경·서비스 | `Friends Table` / `production` / `@boardgame/server`, 상태 Online, 리전 Southeast Asia | [확인] |
| 현재 배포 | `42aa3a25…` SUCCESS(2026-12-11 18:00 KST). 직전 `4bccac0b…`(12-11 유지보수 배포)·`31138bb5…`(11-23)는 REMOVED | [확인] |
| 서버 health | `GET /health` 200, `{"status":"ok"}` 약 0.33초 | [확인] |
| Volume | `/data`, 사용 154~158MB / 5GB, Ready. 변수 `STATE_DB_PATH=/data/boardgame.sqlite`, `STATS_DB_PATH=/data/stats.sqlite` | [확인] |
| 배포 겹침 | `RAILWAY_DEPLOYMENT_OVERLAP_SECONDS=0`, `DRAINING_SECONDS=15`. 새 배포 시 구 인스턴스를 먼저 내리는 방식이라 **배포 중 짧은 연결 끊김이 생긴다** | [확인] |
| 설정 변수 | `NODE_ENV=production`, `PORT=3000`, `HOST=0.0.0.0`, `WEB_ALLOWED_ORIGINS`=운영·TEST 두 주소. `SUPABASE_URL`·`SUPABASE_PUBLISHABLE_KEY` 설정됨(값 미기록) | [확인] |
| 미설정 변수 | `TRUSTED_PROXY_IPS`, `MAX_CONNECTIONS`, `MAX_CONNECTIONS_PER_IP`, `MAX_ROOMS`, `RECONNECT_MS`, `DEBUG_LOG`, `SEAT_EVENT_LOG`, `GAME_TIMING_LOG` → 코드 기본값(전체 240, 주소당 60, 방 100, 재접속 300초, 좌석 이벤트 로그 켜짐) | [확인]+[코드] |
| Railway가 가리키는 Supabase | 운영 프로젝트 `Friends Table`(ref `znnmzo…`). 테스트 프로젝트 `friends-table-mp-test`가 아님 | [확인] |
| 자원 사용(최근 12시간) | CPU < 0.01 vCPU / 3 vCPU, 메모리 58MB / 3GB, HTTP 5xx 0 | [확인] |
| 자원 사용(12-11~12-15) | 1분 간격 `server_stats` 5,000건: 최대 방 1, 최대 동시 연결 2, 최대 RSS 85MB, 인스턴스 1개(재시작 없음) | [확인] |
| 더 긴 기간 지표 | Railway CLI가 12시간 넘는 창에서 `stepSeconds` 오류를 내 대시보드 수준의 장기 지표는 조회하지 못함 | [미확인] |
| Cloudflare Pages | 프로젝트 `friends-table-staging`, 운영 브랜치 `deploy/web-staging`, canonical = `bfdb7be7…`(f6f34f4, ad_hoc 업로드). TEST 별칭 `test.` = `6b9c16b8…`(f6f34f4) | [확인] |
| Pages 자동 배포 | Git 연결은 있으나 `production_deployments_enabled=false`, `preview_deployment_setting=none`. 브랜치 push로 생긴 미리보기(16b47f4 포함)는 모두 `queued:idle`이라 빌드·게시되지 않음 | [확인] |
| Pages 환경변수 | 운영·미리보기 모두 같은 게임 서버(운영 Railway)와 같은 Supabase(운영) 값을 가짐. 이름: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_WEB_GAME_SERVER_URL`, `NODE_VERSION=24.19.0`, `SKIP_DEPENDENCY_INSTALL` | [확인] |
| 웹 health | 운영·TEST 주소 모두 200 | [확인] |
| 이전 테스트 자원 | Railway `friends-table-mp-test`/`boardgame-server-test` 배포 `e6a6ab8b…` SUCCESS(11-25)로 계속 실행 중. Supabase `friends-table-mp-test`도 ACTIVE. Pages `ft-invite-check-20261122` 프로젝트 존재. 모두 현재 운영 경로에서는 쓰이지 않음 | [확인] (정리는 D-10, 별도 승인) |

## 2. 핵심 검증 결과

### 2.1 Railway 실제 접속자 IP 판정과 주소당 연결 제한 60개 (항목 1)

**결론 [확인]: 서버가 보는 접속 주소는 실제 사용자 IP가 아니라 Railway 내부 프록시 주소다. 서로 다른 사용자가 같은 "주소당 60개" 한도를 함께 쓴다.**

근거(2026-12-12 18:50~19:30 UTC 실플레이 구간, 익명화 대조):

1. Railway 네트워크 흐름 로그에서 서버 포트 3000으로 들어온 연결의 출발지는 모두 `peerKind=service`인 내부 IPv6(ULA) 주소였고, 40분 동안 서로 다른 프록시 주소 11개가 쓰였다.
2. 같은 구간 HTTP 로그의 실제 클라이언트는 공인 IPv4 2개였다(데스크톱 1, iOS 1).
3. 서버 진단 로그 `ws_admitted.connectionsForIp`와 HTTP 로그를 연결 시간으로 짝지었다.
   - 18:56:33 iOS 연결이 들어올 때 데스크톱 연결(18:56:10~19:00:48)이 열려 있었고, 서버 카운터는 `2`였다.
   - 19:10:13 데스크톱 연결이 들어올 때 iOS 연결(19:03:36~19:11:01)이 열려 있었고, 카운터는 `2`였다.
   - 반대로 19:12:44 iOS 연결은 데스크톱 연결이 열려 있었는데도 `1`이었다. 이때는 다른 프록시 주소로 들어온 것이다.
4. 코드 [코드] `network.ts` `clientIp()`는 `TRUSTED_PROXY_IPS`에 **정확히 일치하는 주소**가 있을 때만 `X-Forwarded-For`를 믿는다. 운영에는 이 변수가 없어 소켓 주소(프록시)가 그대로 키가 된다.

영향:

- 한도 60은 "사용자 IP당"이 아니라 "프록시 주소당"으로 동작한다. 사용자들이 소수의 프록시 주소에 몰리면 지인 전체가 60개를 나눠 쓴다. 전체 상한 240은 그대로다.
- `TRUSTED_PROXY_IPS`로는 해결하기 어렵다 [추정]. 프록시 주소가 40분에 11개로 바뀌었고, 현재 코드는 CIDR이 아닌 정확한 주소만 받는다. 고정 목록을 넣으면 목록에 없는 프록시로 들어온 연결은 여전히 프록시 키로 집계된다.
- 지금까지 실제로 거절된 사례는 없다 [확인]: 12-11 이후 `Too many connections`·`Server busy` 종료와 오류 로그가 0건이다.

### 2.2 게임·소셜 연결 동시 사용 시 최대 접속 수 (항목 2)

[코드] 9-1 이후 웹/앱 한 개는 로그인 상태면 친구 접속 상태 연결 1개를 항상 유지하고, 방에 들어가면 게임 연결 1개가 추가된다(방 연결은 presence를 등록하지 않음). 네이티브 앱은 백그라운드에서 presence를 끊지만 웹은 숨긴 탭에서도 유지한다. 끊긴 소켓은 15초 전송 ping 실패 전까지 남을 수 있다.

| 상황(10-4 지인 테스트 기준) | 정상 연결 수 | 재접속 잔여 포함 최악 [추정] | 전체 240 | 프록시 주소 하나에 모두 몰릴 때 60 |
| --- | --- | --- | --- | --- |
| 6인 착석 + 관전 2 | 16 | 약 24~32 | 여유 | 여유 |
| 10인 착석 + 관전 4 | 28 | 약 42~56 | 여유 | **한계 근접** |
| 10인 착석 + 관전 10(20인 입장) | 40 | 약 60~80 | 여유 | **초과 가능** |
| 한 사람이 탭 2~3개 | ×2~3 | — | — | 위험 증가 |

- 현재 운영 서버(f6f34f4)에는 presence가 없으므로 이 증가분은 **16b47f4 배포 후** 생긴다.
- 메모리·CPU는 현재 사용량(85MB, CPU 거의 0)으로 보아 문제가 되지 않는다 [추정].

**권고(R-9, 별도 승인):** 10-3 서버 배포와 함께 Railway 변수 `MAX_CONNECTIONS_PER_IP=240`(= 전체 상한)을 설정해 프록시 키 한도를 사실상 끈다. 이는 코드 변경이 아니라 기존 설정 범위(2~6000) 안의 값 변경이다. 전체 상한 240과 방·메시지 속도 제한은 그대로 남는다. 설정하지 않는 경우에는 10-4를 6인 이하, 1인 1탭으로 시작하고 `Too many connections` 로그를 중단 조건으로 둔다.

### 2.3 실제 Supabase 설치 함수와 저장소 SQL 비교 (항목 3)

조회는 `supabase_read_only_user`로만 수행했다 [확인].

| 대상 | 운영 설치 상태 | 저장소 대응 | 판정 |
| --- | --- | --- | --- |
| 마이그레이션 기록 | `supabase_migrations` 기록 **0건**. SQL을 대시보드 등에서 직접 적용한 것으로 보임 | — | [확인] 기록 없음 |
| `create_account_profile` | SECURITY DEFINER, search_path='', 실행 권한 postgres만 | 001 | 본문 일치(공백 정규화) |
| `current_account_session` | 위와 같음, authenticated 실행 | 003·005 | 일치 |
| `list_friends`·`request_friend`·`respond_friend`·`remove_friend` | authenticated 실행, anon·service_role 불가 | 003·005(002는 이전 버전) | 일치 |
| `read_account_session` | authenticated 실행 | 006 | 일치 |
| `can_compare_friend_stats` | SECURITY DEFINER, STABLE, search_path='', owner postgres, ACL `{postgres=X, authenticated=X}` | 007(drafts·migrations 동일 본문) | 공백 제거 비교로 **본문 일치**, ACL도 007의 기대 계약과 일치 |
| `rls_auto_enable` + 이벤트 트리거 `ensure_rls` | Supabase 플랫폼이 만든 함수(anon/authenticated 실행 가능으로 advisor 경고) | 저장소에 없음 | 프로젝트 SQL 대상 아님 [추정: 플랫폼 기본 기능] |
| 테이블 RLS | `profiles`·`friendships`·`account_sessions`·`friend_request_limits` 모두 RLS 켜짐 | 001~006 | 일치 |
| 정책 | `profiles`: read own / edit own / only current session(restrictive, `read_account_session()=id`). `friendships`: participants read / only current session(restrictive) | 001·002·003·005·006 | 일치(006의 `read_account_session` 기반) |
| 테이블 권한 | anon 전부 없음. authenticated는 `profiles`·`friendships` SELECT, `profiles`의 `display_name`·`nickname_setup_complete` 컬럼 UPDATE만 | 001·004 | 일치 |
| 트리거 | `auth.users` → `create_account_profile` 활성 | 001 | 일치 |
| Advisor 보안 경고 | SECURITY DEFINER RPC가 authenticated에 열려 있음(의도된 설계), 정책 없는 RLS 테이블 2개(의도: 직접 접근 차단), 익명 로그인 허용 정책(의도), 유출 비밀번호 보호 꺼짐 | — | 정책상 의도된 항목. 유출 비밀번호 보호는 인증 설정 변경이라 이번 범위 밖(출시 후 검토 후보) |
| Health issues | 경고 이상 없음 | — | [확인] |

### 2.4 007 SQL 정식 등록 필요성과 안전성 (항목 4)

- 운영에는 007과 **같은 본문·같은 권한**의 `can_compare_friend_stats`가 이미 설치돼 있다 [확인]. 따라서 **재적용이 필요 없다**.
- 미추적 파일 `supabase/migrations/007_friend_stats_permission.sql`은 `supabase/drafts/007_…`와 머리 주석 2줄만 다르고 SQL은 같다 [확인]. 주석의 "Production already has an equivalent definition (verified 2026-11-22)"은 오늘 조회와도 일치한다.
- 권고: 미추적 migrations 사본을 **"설치 상태 기록용"으로 정식 등록(커밋)** 한다. 서버 코드(`friendStatsApi`)가 이 RPC에 의존하므로, 저장소만 보고 새 환경을 재구성할 때 누락되지 않게 하는 목적이다. drafts 파일은 이력으로 남긴다.
- 안전성: 파일 등록은 DB에 영향이 없다. 만약 나중에 실제로 적용하더라도 `create or replace`라 동작은 같고, 예상 밖 권한이 있으면 트랜잭션이 실패하도록 작성돼 있다 [코드]. 다만 **이번에도 이후에도 운영 재실행은 권하지 않는다**(AGENTS "기존 DB에 설치된 SQL을 무조건 재실행하지 않는다").
- 남은 위험: 마이그레이션 기록이 0건이라 Supabase CLI로 `db push`를 하면 001~007을 처음부터 다시 적용하려 할 수 있다 [추정]. 운영에서 CLI 마이그레이션 명령을 쓰지 않는다는 규칙을 문서에 유지한다.
- 커밋 시점: D-9에 따라 10단계 문서 커밋과 함께 하거나 별도 커밋(사용자 선택, 커밋은 별도 승인).

### 2.5 기존 계정·친구·전적 데이터 보존 계획 (항목 5)

현재 규모 [확인, 집계만]: Auth 사용자 85(익명 83, 이메일 등 2), 프로필 85, 수락된 친구 관계 6, 대기 요청 0, 단일 세션 기록 81. 전적은 Railway Volume의 `stats.sqlite`에 있고 원격에서 내용은 조회하지 않았다 [미확인].

| 데이터 | 저장 위치 | 10-3~10-6에서 바뀌는가 | 보존 방법 |
| --- | --- | --- | --- |
| 계정·프로필·친구 | Supabase 운영 | 아니오(스키마·RPC 변경 없음, 후보 diff에 SQL 없음 [코드]) | 변경 금지 유지. Supabase 자체 일일 백업 여부는 요금제에 따름 [미확인] |
| 익명 계정의 로그인 상태 | 각 브라우저의 해당 주소(origin) 저장소 | 웹 주소가 같으면 유지 | **운영·TEST 웹 주소를 바꾸지 않는다.** 주소가 다르면 같은 사람도 다른 익명 계정이 된다(운영 ↔ TEST 계정은 별개) |
| 전적 | `/data/stats.sqlite` | 스키마 변경 없음 [코드] | 배포 직전 동일 세트 백업(2.6) |
| 방·좌석·칩 체크포인트 | `/data/boardgame.sqlite` | 체크포인트 내용 일부 확장(예약 종류, 팟 분배 표시) | 방 0개일 때 배포. 백업(2.6) |

### 2.6 SQLite 백업·복구 및 무결성 검증 절차 (항목 6)

12-11에 실제로 수행한 FT-OPS-014 절차를 그대로 재사용한다 [기록: web-existing-server-runbook.md, web-deployment.md]. 실행은 **R-6 별도 승인** 대상이며 이번에는 하지 않았다.

1. `server_stats` 로그로 `rooms=0`, `connections=0`을 확인하고, 지인에게 점검 시간을 알린다.
2. 같은 서비스·같은 Volume에 유지보수 배포를 올려 게임 프로세스를 정상 종료한다(12-11 방식). 서비스 중단이 발생한다.
3. 두 DB를 같은 시점에 복사해 한 세트로 둔다. `-journal`·`-wal`·`-shm` 파일이 없는지 확인한다.
4. 두 파일 각각 `PRAGMA integrity_check`=ok, SHA-256을 기록한다. 세트 ID, 시각, 배포 버전(f6f34f4)을 함께 적는다.
5. 로컬로 내려받아 해시와 무결성을 다시 확인한다(다운로드도 R-6 승인 범위). 비공개 위치에 보관하고 Git에는 넣지 않는다.
6. 그 다음에 후보 서버를 배포한다(2.8).

복구(별도 승인): 같은 Volume에 백업 세트를 함께 되돌린 뒤 `42aa3a25…`(f6f34f4)를 재배포하고, health·`server_started`·`rooms` 수, 전적 조회를 확인한다. 한 파일만 되돌리지 않는다.

- 12-11 SSH 세션 1건이 배포 로그에 남아 있다(exit 0) [확인]. Railway SSH가 쓸 수 있다는 근거다.
- 2026-12-11 08:58:44Z 백업 세트가 로컬 어디에 있는지는 이번에 열람하지 않았다 [미확인]. 10-3 직전 새 백업을 만드는 것을 기본으로 한다.

### 2.7 구버전 웹·신규 서버 혼용 및 rollback 호환성 (항목 7)

D-2와 10-1 계획에 따라 10-3에서 서버만 `16b47f4`로 올리고 운영 웹은 10-6까지 `f6f34f4`로 남는다. 즉 **10-3~10-6 동안 운영 웹 사용자는 구 웹 + 신 서버 조합**을 쓴다.

| 조합 | 동작 | 구분 |
| --- | --- | --- |
| 구 웹(f6f34f4) → 신 서버 | 입장·게임·전적 API·인증 메시지는 그대로 [코드: 공유 프로토콜은 추가만 있음]. 구 웹의 "체크/콜 예약"(`call`)은 **아무것도 내지 않아도 될 때만 체크로 저장**되고, 칩을 내야 하면 예약이 거절된다. 칩 손실 없이 "직접 선택" 안내가 뜬다. 구 웹은 친구 접속 상태·초대를 쓰지 않는다 | [코드] (10-3에서 실제 확인 필요) |
| 신 웹 → 구 서버 | 새 요청(`callAny`, `presence` 등)이 `INVALID_REQUEST`로 거절됨 | [코드] → **서버 먼저 배포** |
| 신 서버 → 구 서버 rollback, 체크포인트 | 구 서버 `restorePreActions`는 `fold`·`call`만 읽으므로 저장된 `check`·`callAny` 예약은 **버려진다**(예약만 사라지고 게임은 계속). 팟 `awards` 필드는 구 서버가 그대로 통과시키고 구 웹은 무시 | [코드] |
| 신 서버 → 구 서버 rollback, 전적 DB | 두 버전 사이 SQLite 스키마 변경 없음 | [코드] |
| 실제 rollback 재현 | 신 서버 체크포인트를 구 서버로 다시 읽는 로컬 재현은 아직 하지 않음 | [미확인] → 10-3 착수 조건 P-3 |

### 2.8 서버 → 웹 순서 배포 계획 (항목 8)

모든 단계는 각각 별도 실행 승인 대상이다.

| 순서 | 작업 | 확인 | 승인 |
| --- | --- | --- | --- |
| 0 | 10-3 착수 조건(3절) 충족 | — | — |
| 1 | 점검 공지, `rooms=0`·`connections=0` 확인 | `server_stats` | — |
| 2 | 동일 세트 백업(2.6) | 해시·무결성 | R-6 |
| 3 | (권고) `MAX_CONNECTIONS_PER_IP=240` 설정 | 변수 이름·값 | R-9 |
| 4 | Railway 서버 `16b47f4` 배포(`railway up`, 같은 서비스·Volume) | health 200, `server_started durable:true`, 오류 로그 없음 | R-7 |
| 5 | 구 운영 웹(f6f34f4)으로 혼용 스모크: 로그인, 방 생성·입장, 한 핸드, 예약, 전적 | 2.7 표 | — |
| 6 | Pages TEST `16b47f4` 게시(`--branch test`만) | TEST 웹 health, WSS, Origin | R-8 |
| 7 | 10-3 실기기 검증 → 10-4 지인 테스트 → 10-5 수정 | — | — |
| 8 | 10-6 운영 웹 게시(`--branch deploy/web-staging`) | — | R-10 |

- Pages Git 자동 배포가 꺼져 있으므로 브랜치 push만으로 운영·TEST가 바뀌지 않는다 [확인]. Railway 운영 서비스는 GitHub `jaewon31/boardgame`에 연결돼 있다 [확인]. 12-11 배포 2건은 커밋 정보가 없는 CLI 업로드였고, 11-10~11-23 배포는 `main` 브랜치 커밋(e230511 등)에서 만들어졌으며 `main` push로 생긴 SKIPPED 배포도 있다 [확인]. 따라서 **`main` 병합·push는 운영 서버 자동 배포를 일으킬 수 있다** [추정: 자동 배포 토글 자체는 CLI로 조회되지 않음]. `feature/seat-management` push로 생긴 Railway 배포는 없다 [확인]. 10-3 배포는 `railway up`(CLI 업로드)으로 하고, `main` 병합은 10-6 이후 별도 승인으로 둔다.
- 서버 배포는 겹침 0초라 모든 WebSocket이 한 번 끊기고 재접속한다. 방 0개일 때 하는 이유다.

### 2.9 기존 서버 오류 및 인증 장애 현황 (항목 9)

Railway 배포 로그(12-11 09:00 ~ 12-15 07:26 UTC) [확인]:

| 이벤트 | 건수 | 해석 |
| --- | --- | --- |
| `level=error` | **0** | `persistence_failed`·`room_state_lost`·`stats_persistence_failed`·`room_error`·`server_error` 없음 |
| `ws_auth_rejected`(missing) | 1 | 12-11 09:05, 배포 직후 검증 중 무인증 요청(정상 거절, 4004) |
| `ws_auth_unavailable`(timeout) | 1 | 12-13 10:40, 인증 확인 1회 지연. 이후 재접속 정상 |
| 인증 누적 카운터 | cacheHit 759, cacheMiss 33, rpcStarted 311, recheckOk 278, **recheckRejected 0, recheckUnavailable 0, expired 0** | 인증 장애 없음 |
| 연결 | admitted 27, 비정상 종료(1006) 1, 나머지 정상(1000/1005) | 거절 0 |
| 게임 이벤트 | `chip_audit` 35(이 중 `chip_reset` 2), `pre_action` 12, `rebuy` 2, `seat_hold` 18, `host_transferred` 2 | 칩 감사 실패 이벤트 없음 |

- Supabase 로그는 보존 기간(약 24시간) 때문에 12-14 07:30 UTC 이후만 볼 수 있었다. 그 구간에 Postgres 오류는 이번 조사 쿼리 중 문법 오류 2건(본 작업 자체)뿐이고 Auth 로그는 없었다 [확인]. 그 이전 기간의 Supabase Auth 장애 여부는 [미확인].
- 실제 이용은 적다(4일간 최대 동시 연결 2). 10-4 부하 수준은 아직 운영에서 관찰된 적이 없다.

## 3. 10-3 착수 전 필수 조건과 중단 조건 (항목 10)

### 3.1 착수 전 필수 조건

| ID | 조건 | 수행 | 상태 |
| --- | --- | --- | --- |
| P-1 | 배포 후보 SHA 확정(16b47f4 또는 10-2 이후 문서 커밋만 추가된 SHA), 해당 SHA의 CI 2종 PASS | 에이전트 | 16b47f4 PASS. 문서·SQL 커밋(A·B·C) push 후 그 SHA의 CI 2종 확인(7.4절) |
| P-2 | D-9 분리 커밋 완료(10단계 문서 / 12-11 배포 기록), 필요 시 007 migrations 사본 등록 | 에이전트(커밋·push 승인 후) | 2026-12-15 승인, 7.4절 |
| P-3 | **로컬 rollback 재현**: 16b47f4 서버로 만든 체크포인트(check·callAny 예약, 분할 팟 포함)를 f6f34f4 서버로 재시작해 방이 복구되고 예약만 버려지는지 확인 | 에이전트(로컬, 원격 없음) | **PASS**(7.2절) |
| P-4 | 연결 한도 결정: `MAX_CONNECTIONS_PER_IP=240` 설정(R-9) 또는 10-4 인원 제한 | 사용자 결정 | **방향 승인**(240). 실제 변경은 배포 직전, 별도 실행 승인(7.5절) |
| P-5 | 점검 시간 확보와 지인 공지, `rooms=0`·`connections=0` | 사용자 + 에이전트 | 대기(배포 당일). 2026-12-15 08:3x UTC 기준 rooms 0·connections 0 |
| P-6 | 동일 세트 백업과 해시·무결성 확인(R-6) | 에이전트(승인 후) | **완료**(7.3절, 2026-12-15 세트). 배포 직전 재백업 권장 |
| P-7 | rollback 대상 확인: Railway `42aa3a25…`(f6f34f4), Pages 운영 `bfdb7be7…`·TEST `6b9c16b8…` | 에이전트 | **확인됨**(1절) |
| P-8 | 구 웹 혼용 스모크 시나리오와 테스트 계정 준비(실제 계정 생성은 사용자가 하거나 별도 승인) | 사용자 + 에이전트 | 혼용 스모크 PASS(로컬, 7.2절). 테스트 계정 준비 방법은 7.5절, 실행 대기 |

### 3.2 중단·rollback 조건

다음 중 하나라도 생기면 다음 단계로 가지 않는다. 방이 0개면 즉시 `42aa3a25…`로 되돌리고, 방이 있으면 게임을 마친 뒤 판단한다.

- health 실패, `server_started`가 없거나 `durable:false`.
- `level=error` 로그(`persistence_failed`, `room_state_lost`, `stats_persistence_failed`, `room_error`, `server_error`) 발생.
- 백업 무결성 실패 또는 백업 해시 불일치 → **배포 자체를 하지 않는다.**
- 구 운영 웹에서 로그인·입장·한 핸드 진행 불가, 또는 2.7 표에 없는 혼용 오류.
- 기존 계정 로그인 실패, `recheckRejected`·`recheckUnavailable`·`AUTH_UNAVAILABLE` 반복.
- `chip_audit` 불일치, 전적 누락·중복.
- `Too many connections`·`Server busy` 종료 발생.
- iOS 또는 Android에서 게임 진행 불가(10-3 S2).

## 4. 원격 접근 실행 기록 (이번 단계)

| 승인 ID | 실제 수행 | 변경 여부 |
| --- | --- | --- |
| R-1 | `railway status`, `deployment list`, `variables`(이름과 비밀 아닌 설정값만 출력, 임시 파일 즉시 삭제), `volume list`, `service status` | 없음 |
| R-2 | `railway logs`(배포·HTTP·네트워크 로그, 최대 5,000줄 단위), `railway metrics --since 12h` | 없음 |
| R-3 | `friends-table-mp-test` 배포 목록 | 없음 |
| R-4 | `wrangler pages project list`, `deployment list`, Pages API GET(프로젝트 설정, 배포 목록) | 없음 |
| R-5 | Supabase MCP: 프로젝트 목록, 마이그레이션 목록, `pg_catalog` 조회 SELECT, 집계 COUNT, advisors, issues, 로그 조회(`supabase_read_only_user`) | 없음 |
| 공개 URL | 서버 `/health`, 운영·TEST 웹 첫 페이지 GET | 없음 |

실행하지 않은 것: 백업·다운로드, SSH 접속, SQL 적용, 변수 변경, 배포, 재시작, 계정 생성, 커밋·push.

## 5. 다음 승인 요청 (10-3 준비)

| 순서 | 요청 | 종류 |
| --- | --- | --- |
| 1 | D-9 분리 커밋 2건(10단계 문서·12-11 배포 기록)과 007 migrations 사본 등록 여부, push 여부 | Git 쓰기 |
| 2 | P-3 로컬 rollback 재현(원격 없음) | 로컬 |
| 3 | P-4 `MAX_CONNECTIONS_PER_IP=240` 설정 여부(R-9) | 운영 변수 변경 |
| 4 | 10-3 착수: R-6 백업 → R-7 서버 배포 → 혼용 스모크 → R-8 TEST 웹 | 운영 변경 |

## 6. 문서 반영

- 이 보고서 신규 작성.
- [decisions.md](../../decisions.md): 2026-12-15 절에 D-2·D-3·D-4·D-9 확정 내용 추가.
- [AGENTS.md](../../../AGENTS.md) 6절: D-2로 테스트 환경 공유 유지가 최신 결정임을 한 줄 추가(기존 11-22 결정 문구는 보존).
- [DEVELOPMENT_CHECKLIST.md](../../DEVELOPMENT_CHECKLIST.md), [PROJECT_STATUS.md](../../PROJECT_STATUS.md), [HANDOFF.md](../../ai/HANDOFF.md): 10-2 결과 요약과 링크.
- 상태를 VERIFIED로 바꾼 항목 없음. FT-OPS-008(운영 로그 확인)은 이번 조회로 "12-11 이후 오류 0" 근거가 생겼지만, 신규 서버 배포 후 관찰이 완료 조건이라 상태는 유지한다.

## 7. 10-2 마감 · 10-3 사전 준비 (2026-12-15 추가 승인 작업)

승인 범위: 문서·SQL 커밋과 push, P-3 로컬 검증, R-6 운영 백업. Railway 변수 변경, 서버 배포, Pages 게시, SQL 실행, 운영 DB 수정·복원, main 병합은 하지 않았다.

### 7.1 확정 정책 (사용자 승인)

- TEST·운영 Railway와 Supabase 공유 유지. 9-2·7-6 철회 유지. **기존 운영·TEST 웹 주소 변경 금지**(익명 계정이 주소별 브라우저 저장소에 묶여 있음, 2.5절).
- `supabase/migrations/007_friend_stats_permission.sql` 정식 등록 승인. 운영에 같은 SQL이 이미 설치돼 있으므로 **재실행 금지**, Supabase 마이그레이션 이력 변경과 `db push` 금지.
- `MAX_CONNECTIONS_PER_IP=240` 변경 방향 승인. 서버 전체 상한 240과 기존 인증·요청 제한은 유지. 실제 변경은 운영 백업과 배포 준비가 끝난 뒤 시행(별도 실행 승인).

### 7.2 P-3 로컬 롤백·혼용 검증 — PASS

- 방법: `git archive f6f34f4`로 운영 서버 버전(서버·공유 패키지)을 임시 폴더에 풀고, 신규 서버(`16b47f4`, 작업 트리)와 **같은 격리 SQLite 파일 두 개**(`boardgame.sqlite`, `stats.sqlite`)를 번갈아 읽고 썼다. 실제 저장소(`SqliteStateStore`, `FriendStatsStore`)와 `attachLobby`를 `index.ts`와 같은 방식으로 연결하고 인증만 로컬 스텁(`account:session`)을 썼다. 운영 데이터·네트워크는 쓰지 않았다(127.0.0.1만).
- 스크립트·결과: [p3/](p3/)(`p3.mjs`, `run.sh`, `pipeline.sh`, `result-*.json`. 결과의 ID는 로컬 테스트용 임의 값).

| 단계 | 서버 | 데이터 | 결과 |
| --- | --- | --- | --- |
| 1 | 구(f6f34f4) | 새 파일 | 3인 테이블 생성·착석, 1핸드 정산(전적 1건), 2핸드 진행 중 구형 예약(`call`, `fold`) 저장 — PASS |
| 2 | 신(16b47f4) | 1의 파일 | 방 코드·방장·좌석·칩·진행 중 핸드·칩 총합 **동일**, 로드 시 전적 변화 없음. 구형 `fold` 유지, 구형 `call`은 **체크 전용**으로 복원. 구 웹 형식 코드 입장 허용. 2핸드 정산·전적 정확히 1건 추가, 완료 체크포인트에 `pots[].awards` 기록 — PASS |
| 3 | 신 | 2의 파일 | 3핸드에서 `callAny`(SB)·`check`(BB) 예약 저장 후 핸드 중 종료 — PASS |
| 4 | 구 | 3의 파일(진행 중 핸드) | 정상 시작, 방·칩·좌석·방장·핸드 동일, 전적 변화 없음. `callAny`·`check` 예약 **제거**(알려진 호환성 제약). 핸드 정산 정상, 전적 정확히 1건 추가, 칩 총합 보존 — PASS |
| 5 | 구 | 2의 파일 사본(완료 핸드 + `awards`) | 정상 시작, 완료 핸드 복원(`awards` 필드 무시), 다음 핸드 진행·정산, 전적 1건 추가, 칩 보존 — PASS |
| 4·5 공통 | 구 | — | 신규 웹 요청 `presence`·`joinInvite`·`gameInvite`·`preAction callAny`에 `INVALID_REQUEST`로 거절, 칩 이동 없음, 서버 정상 유지 — PASS |
| 실제 진입점 | 구·신 `index.ts` | 4·5 직후 데이터 사본 | `NODE_ENV=production`으로 네 조합 모두 `server_started durable:true`, `/health` 200(Supabase 값은 형식만 맞춘 가짜 값, 외부 요청 없음) — PASS |

- SQLite 스키마: 다섯 단계 모두 두 DB의 `sqlite_master`가 동일, 체크포인트 버전 1 유지.
- 칩 손실·데이터 손상·서버 시작 실패·중복 정산: **없음**. 배포 준비 중단 조건에 해당하지 않는다.
- **알려진 호환성 제약(기록):** 신 → 구 롤백 시 저장된 체크 예약·무조건 콜 예약은 사라진다(칩·게임 진행 영향 없음, 플레이어가 차례에 직접 선택).
- 구 웹 → 신 서버: 기존 서버 테스트 재실행 `c75-01-reservation`·`pre-action`·`storage-format`·`invite`·`pot-awards` **42/42 PASS**(구 클라이언트의 `call` 메시지를 그대로 고정한 테스트 포함).
- 신 웹 → 구 서버: 클라이언트 테스트 `presence-client`(구 서버 `INVALID_REQUEST` 시 해당 세션에서 기능 끔, 재접속 반복 없음)·`betting-ui`(구 서버에서 체크·콜 예약 버튼 비활성, 폴드 예약 유지)·`social-ui` **31/31 PASS**. 서버 측은 위 4·5 공통 행.
- 직접 초대 미지원 서버(구 서버): 기존 초대 경로인 **방 코드·링크 입장**이 1·2단계에서 정상 동작했고, 새 초대 요청만 거절된다.
- 기존 계정 식별자·친구 정보: 게임 서버는 계정 ID를 인증 결과에서 받아 체크포인트·전적에 그대로 저장한다. 2~5단계에서 같은 토큰으로 재접속해 같은 플레이어·좌석으로 복귀했다. 친구 정보는 Supabase에만 있고 두 서버 버전 모두 읽기만 하며, 후보 diff에 SQL이 없다(2.3·2.5절).

### 7.3 R-6 운영 백업 — 완료

| 항목 | 결과 |
| --- | --- |
| 세트 | `ft-ops-014-f6f34f4-20261215T083736Z` (2026-12-15 08:37:36 UTC, 17:37 KST) |
| 사전 상태 | `server_stats` rooms 0·connections 0(08:31~08:37). 마지막 DB 쓰기 2026-12-12 19:32:33 UTC |
| 방법 | **서버를 멈추거나 재배포하지 않음.** 상태 DB는 서버가 단독 잠금(`locking_mode=EXCLUSIVE`)으로 열고 있어 다른 프로세스가 SQLite로 열 수 없다. 대신 유휴 상태에서 SSH로 세 파일을 컨테이너 `/tmp`(볼륨 아님)에 복사하고, 복사 **전·후 원본 SHA-256이 같고 사본과도 같음**을 확인해 같은 시점임을 증명했다. 서버의 체크포인트 쓰기는 방·좌석·게임 이벤트에서만 일어난다([코드] `lobby.ts` `persist()` 호출 지점) |
| WAL | `-wal`·`-shm` 없음(상태 DB `journal_mode=DELETE`). `boardgame.sqlite-journal` 16,928B는 헤더가 0인 **비활성 저널**(단독 잠금 모드에서 남는 파일, 커밋 완료 상태) |
| 무결성 | 컨테이너 사본과 로컬 사본 모두 `PRAGMA integrity_check` = ok(두 DB) |
| SHA-256 | `boardgame.sqlite` 90,112B `cfed4084…f458f` · `stats.sqlite` 385,024B `23b0945a…a452` · 저널 `25ae1ec2…4b5e`. 원격 원본 = 원격 사본 = 로컬 사본 |
| 내용(집계만) | 체크포인트 버전 1·방 0, 전적 핸드 488·결과 행 1,121 |
| 보관 | Git 밖의 사용자 로컬 폴더(`%USERPROFILE%\TableMateBackups\ft-ops-014-f6f34f4-20261215T083736Z\`, 매니페스트 포함). Git·문서에는 파일을 넣지 않았다 |
| 뒷정리 | 컨테이너 `/tmp`의 임시 사본과 스크립트 삭제(볼륨 `/data`는 읽기만, 12-11 백업 폴더 보존) |
| 사후 상태 | 같은 배포 `42aa3a25…` SUCCESS·재시작 없음, `/health` 200, rooms 0·connections 0, 08:30 UTC 이후 error·warn 로그 0 |

- 복원(별도 승인): 두 `.sqlite`를 **함께** `/data`에 되돌리고(저널 제외) 서버를 재배포한다. 한 파일만 되돌리지 않는다.
- 배포 당일에는 마지막 쓰기 이후 변화가 있으면 같은 방법으로 다시 백업한다(P-6).

### 7.4 커밋·push

- 분리 커밋(D-9): **A** 10단계 문서(9-2·7-6 철회, 10-1·10-2 보고서, 정책·상태 문서, P-3 결과), **B** 12-11 배포 기록(체크리스트·HANDOFF·PROJECT_STATUS의 해당 부분, web 문서 3개와 맨 위 효력 종료 안내), **C** 007 migrations 정식 등록. `.agents/`와 8-2 영상은 제외.
- 자동 SQL 적용 경로 없음 확인: GitHub Actions 두 워크플로(`check.yml`, `server-image.yml`)는 가짜 Supabase 값으로 검사만 하고 SQL·배포 단계가 없다. 저장소에 `supabase/config.toml`이 없고, 운영 Supabase에 개발 브랜치가 없어 GitHub 연동에 의한 마이그레이션 자동 적용도 없다 [확인]. push 대상은 `origin/feature/seat-management`이며 Railway·Pages 모두 이 브랜치로 자동 배포하지 않는다(1·2.8절).
- push 후 두 워크플로 결과는 최종 보고와 다음 인계 기록에 남긴다.

### 7.5 10-3 배포 준비 확인

| 항목 | 결과 |
| --- | --- |
| P-3 롤백 검증 | PASS(7.2) |
| GitHub Actions | push 후 확인(7.4). 배포 SHA는 이 CI가 통과한 SHA로 한다 |
| 운영 백업 | 완료(7.3). 배포 직전 변화가 있으면 재백업 |
| 웹 주소 | 운영 `friends-table-staging.pages.dev`, TEST `test.friends-table-staging.pages.dev` 유지. Pages 프로젝트·브랜치(`deploy/web-staging`, `test`) 변경 없음 |
| 서버 배포 revision | 문서·SQL 커밋 A·B·C는 `apps/`·`packages/`를 바꾸지 않으므로 제품 코드는 `16b47f4`와 같다. **push 후 CI 2종이 통과한 최종 HEAD를 `git archive`로 `railway up`**(12-11과 같은 CLI 업로드). `main` 병합으로 배포하지 않는다 |
| 변수 변경 시 자동 재배포 | Railway CLI `variable set`은 기본적으로 **배포를 새로 일으킨다**(도움말: `--skip-deploys`로 생략 가능) [확인: CLI 도움말]. 대시보드에서 바꾸면 변경이 스테이징되어 배포 시 반영된다 [추정] |
| 변수와 배포 묶기 | ① 방 0 확인 → ② 백업 → ③ `railway variable set MAX_CONNECTIONS_PER_IP=240 --skip-deploys`(재시작 없음) → ④ `railway up`(신규 서버, 새 변수 포함 한 번에 시작) → ⑤ health·`server_started`·`server_stats`. 중단은 ④ 한 번뿐. ③만 하고 ④가 실패하면 변수는 다음 배포까지 적용되지 않으며, 구 서버도 240을 허용 범위로 그대로 읽는다(2~6000) |
| 테스트 계정·JWT | 운영과 TEST가 같은 Supabase를 쓰므로 **새 계정은 실제 운영 계정**이 된다. 권장: (a) 사용자 본인의 기존 계정(이메일)과 (b) 사용자가 TEST 웹을 직접 열어 생기는 익명 계정 1~2개를 10-3 전용으로 쓰고 이름에 `TEST` 표시. 에이전트가 브라우저 자동화로 계정을 만들거나 JWT를 다루는 것은 별도 승인 후에만 하며, 토큰은 출력·저장하지 않는다. 테스트 후 계정 삭제는 운영 데이터 삭제라 하지 않고 남긴다(또는 별도 승인) |
| 서버 복구 | 1순위: Railway 대시보드에서 `42aa3a25…` 재배포/Rollback(이미지 보존 시). 2순위: `git archive f6f34f4` → `railway up`(12-11 방식). 데이터는 P-3 결과대로 그대로 읽히므로 복원 불필요. 데이터 손상 시에만 7.3 세트 복원(별도 승인) |
| 웹 복구 | 10-3에서는 TEST만 바꾼다. TEST 복구 = `f6f34f4` 빌드를 `--branch test`로 재게시(이전 배포 `6b9c16b8…`). 운영 웹은 10-6까지 `bfdb7be7…`(f6f34f4) 유지 |
| 변수 복구 | `MAX_CONNECTIONS_PER_IP` 삭제 시 기본값 60. 삭제·변경 역시 `--skip-deploys`로 다음 배포에 묶을 수 있다 |

P-1(커밋 SHA의 CI)과 P-5(배포 당일 공지·방 0)·P-8(계정 준비 실행)을 빼면 10-3 착수 조건이 충족됐다. 실제 변수 변경(R-9), 서버 배포(R-7), TEST 웹 게시(R-8)는 각각 별도 실행 승인을 기다린다.
