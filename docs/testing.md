# 개발·검증 절차

확인: 2026-11-17 KST. package.json·CI·테스트 실행기 기준. PowerShell 실행 정책 문제 시 npm.cmd 사용. 아래 명령은 이번 문서 작업에서 재실행한 테스트 결과가 아니다.

## 버전과 설치

| 항목 | manifest | lock / 설치 확인 |
| --- | --- | --- |
| Node | >=24 <25 | 실행 환경 24.19.0 |
| Expo | ~58.0.22 | 58.0.22 |
| React | 19.3.0 | 19.3.0 |
| React Native | 0.88.1 | 0.88.1 |
| React Native Web | ^0.21.4 | 0.21.4 |
| TypeScript | ~6.0.3 | 6.0.3 |
| Supabase JS | ^2.118.0 | 2.118.0 |
| ws (server) | ^8.21.3 | 8.22.1 |

루트의 다른 의존성용 ws 7.5.13을 서버 버전으로 오인하지 않는다. apps/server에서 resolve한 패키지 기준이다. SDK 57 지침은 폐기한다. 설치가 필요할 때 저장소 루트에서 npm ci로 lockfile을 재현한다. 문서 작업만을 위해 기존 환경을 재설치하지 않는다.

## 자동 검증

```powershell
npm run typecheck
npm test
npm run test --workspace=@boardgame/mobile
npm run export:web --workspace=@boardgame/mobile
npm run export:mobile
```

typecheck는 모든 workspace의 tsc --noEmit. npm test는 서버 test/*.test.ts이며 카드/오디오 클라이언트 로직 테스트도 포함한다. 모바일 test/*.test.cjs는 별도 명령이 필요하다. export:mobile은 Android/iOS JS·에셋 번들이며 APK/IPA 또는 실기기 통과가 아니다.
[CI](../.github/workflows/check.yml)는 기본 웹 출력에 아래 정적 검사도 한다.

```powershell
node scripts/check-web-release.cjs apps/mobile/dist
node -e "require('./scripts/build-pages.cjs').checkPages('apps/mobile/dist')"
```

배포용 환경/빌드는 [기존 배포 절차](web-deployment.md)에 둔다. 빌드 성공은 배포 성공이 아니다.

## Playwright 입력 fixture

Chrome 설치와 로컬 loopback 허용 필요. npm Playwright script는 없으므로 실제 실행기를 사용한다. 필요 시 ignored .qa-web에만 테스트 도구를 설치한다.

```powershell
npm install --prefix .qa-web --no-save playwright@1.65.1 esbuild@0.28.2
node scripts/test-input-browser.cjs
```

[실행기](../scripts/test-input-browser.cjs)는 실제 화면을 번들링하고 로컬 WS/친구 스텁을 사용한다. 영문/숫자/Enter/Backspace, CDP IME, revision 갱신, 가로/세로 viewport를 확인한다. 운영 로그인 E2E나 실제 키보드는 검증하지 않는다. fixture/실행기는 P1 작업의 미커밋 파일이다.

## 로컬 4인 브라우저 게임 E2E (카드 공개·효과음)

```powershell
node scripts/test-game-e2e.cjs
```

[실행기](../scripts/test-game-e2e.cjs)는 실제 웹 게임 경로(`useRoom`·`RoomClient`·`useGameAudio`·`GameScreen`, [fixture](../apps/mobile/test/browser/game-e2e-fixture.jsx))를 esbuild로 번들링하고, 127.0.0.1의 로컬 게임 서버(`attachLobby`, 메모리 로비)와 실제 Chrome 4개를 실행한다. 인증은 이 번들 안에서만 `authClient`를 대체하고, 서버는 실행마다 새로 만든 테스트 토큰 4개만 받는다. 운영 Supabase·Railway·Cloudflare에 연결하지 않으며 배포 환경 변수(`NODE_ENV=production`, `RAILWAY_ENVIRONMENT`, `CF_PAGES`)가 있으면 실행을 거부한다. 앱 빌드·서버가 이 파일들을 참조하지 않는지는 `apps/mobile/test/e2e-isolation.test.cjs`가 검사한다. 7핸드(빠른 체크/콜·레이즈·올인 런아웃+리버 스퀴즈·사운드 ON/OFF·칩 초기화 후 재시작)를 진행하고 `.qa-web/game-e2e/report.json`에 카드 값 없는 타이밍만 기록한다. 기본 경로는 `.qa-web/node_modules`의 esbuild·Playwright와 설치된 Chrome이며 `ESBUILD_PATH`·`PLAYWRIGHT_PATH`·`CHROME_PATH`로 바꿀 수 있다. headless에서는 소리를 듣지 않으므로 청취 품질은 별도 확인이 필요하다.

4명은 시작 전에 실제 좌석 UI로 착석한다(방장 1번 직접 선택, 나머지는 요청 후 방장 승인).

## 좌석·재접속·리바이 서버 테스트

`apps/server/test/seats.test.ts`(좌석 선택·승인), `seat-hold.test.ts`(3분 보존·칩 잔액), `reconnect-turn.test.ts`(다른 기기 인계·늦은 메시지 차단·끊긴 차례 즉시 처리·`RECONNECT_MS` 하한), `rebuy.test.ts`(리바이 C안·다음 핸드 참여), `grace-limit.test.ts`(연결 끊김 2초 유예·재접속 경쟁·재시작, 방 설정 리바이 최대 수량, 방장 본인 리바이, 요청 ID 중복 방지), `seat-events.test.ts`(좌석 진단 로그 6종·민감 정보 배제·상한·칩 총합 감사). 공용 하네스 `test/support/seat-harness.ts`는 `test/*.test.ts` 패턴에 포함되지 않는다. 서버 전체 명령(`node --test test/*.test.ts`)에 함께 실행된다.

### Windows 최종 자동화 테스트 (2026-11-26 11:30~11:31 KST, 사용자 PC Windows·Node 24.19.0·npm 12.2.1, `feature/seat-management` `48fa536` = 코드 `3a28b09`)

- 실행기: `.qa-web/seat-check/run-windows-checks-final.cmd`(검토·승인된 `run-windows-checks-ft007.cmd`와 같은 명령, 결과 파일 이름만 다름), 결과 `windows-results-final-20261126.txt`(git 무시)
- 결과: 타입 검사 통과(exit 0) · 서버 277/277 · 모바일 72/72 · 좌석 브라우저 E2E 29/29 PASS · 4인 게임 브라우저 E2E 7핸드 통과(콘솔 오류 0·페이지 오류 0, 사운드 ON 상태→공개 p50 5.1 ms·max 9.4 ms). 모든 단계 exit 0
- 경고: Node `MODULE_TYPELESS_PACKAGE_JSON` 안내(모바일 테스트가 `.ts`를 직접 불러올 때, 실패 아님)만
- 11-25 1차 Windows 실행에서 PC 절전으로 중단됐던 4인 E2E를 포함해 최종 코드 전 단계 통과 → "Windows 최종 코드 재실행 필요" 항목 해소
- 실기기 검증(`FT-TEST-012`)은 2026-11-26 사용자 결정으로 최대 인원 확장·UI 개선 후 통합 테스트(`FT-TEST-013`)로 이관

### 테스트 환경 배포 검증 (2026-11-25 18:00 KST, `3a28b09`, 상세 [좌석 관리](seat-management.md) 12.6)

- 배포 전: `server_stats` 17:50~17:52 방 0·연결 0, `/data` 파일 11-23 이후 미변경, 백업 SHA-256 일치·`integrity_check` ok
- 서버: 테스트 Railway 배포 `e6a6ab8b-b39f-462e-aea1-cee2f46befbc`(CLI, 17:55:35 KST 업로드, 17:56:03 `server_started durable:true`). Active, `/health` 200, `durable:true`, 볼륨 `/data` 연결 유지
- Origin·인증: Preview 별칭 Origin → WS 열림·토큰 없는 `currentRoom`에 `AUTH_REQUIRED` 후 4003 종료 / 운영 Pages Origin·테스트 서버 자체 Origin → 업그레이드 거부(1006). 운영 Origin 검사는 정적 파일(`/favicon.ico`)에서만 실행(운영 앱 미실행)
- 웹 결과물: 22파일, `checkPages` 통과, 테스트 WSS·테스트 Supabase URL·키만 포함(운영 값 0), 기능 코드(`standUp`·`requestRebuy`·`resolveRebuyRequest`·`maxRebuy`) 포함, E2E 식별자 0, `sb_secret_`·`localhost:9999`는 Supabase 라이브러리 상수
- Preview 실제 동작(내장 브라우저, 테스트 계정 1개): 초기화·익명 세션(테스트 Supabase)·WSS "연결됨" → 방 생성 → 1번 좌석 착석 → 칩 추가 1,500은 "1회 최대 1,000칩" 안내로 차단 → 500 방장 즉시 지급(보유 1,500) → 일어나기(칩 1,500 유지) → 방 나가기. `/join/<코드>` 200(앱 반환), 없는 자산 404. 브라우저 콘솔 오류 0
- 서버 로그: `rebuy`(phase host_granted, amount 500)·`seat_released`(reason voluntary, stack 1500) 출력, 해시 식별자만(방 코드·닉네임 없음), error·warn 0
- 미검증: 2인 이상(좌석 승인·리바이 승인·재접속·2초 유예 자동 처리·다른 기기 인계·칩 감사 정산), 실기기 → `FT-TEST-012`

### SQLite 백업·복구 리허설 (2026-11-25 17:15 KST, 테스트 Railway DB 사본, 대상 코드 `3a28b09`)

- 방법·절차·중단 범위 상세: [좌석 관리](seat-management.md) 12.5. Railway DB·변수·배포 변경 없음, 복원·서버 실행은 사용자 PC VM 격리 임시 폴더.
- 통과: 백업 2회 해시 동일(`boardgame.sqlite` `4e10c0a3…0845`, `stats.sqlite` `bf4bc263…4ef8`) · 사용자 PC 저장본 해시 일치 · 격리 복원 전체 SHA-256 일치 · `integrity_check` ok(시작 전·종료 후) · `3a28b09` 서버가 `STATE_DB_PATH`·`STATS_DB_PATH`의 복원 사본을 실제로 엶(배타 잠금·fd 확인, 기본 경로 파일 없음) · `/health` ok · error 0 · 종료 후 전적 파일 바이트 동일(58핸드·176결과·14계정)·체크포인트 방 0 유지 · 서버 코드로 전적 읽기 정상
- 백업 방법: 전적 DB는 실행 중 백업 API·`VACUUM INTO` 가능, 체크포인트 DB는 배타 잠금으로 불가 → 방 0개일 때 파일 복사. 실행 중 제자리 덮어쓰기는 DB 손상 재현(금지)
- 미검증: Railway Files Upload의 바이트 보존, 경로 변수 변경 후 Railway 재시작 실제 동작, 재시작 중단 시간(첫 배포에서 측정)

### 배포 전 점검 결과 (2026-11-25 14:30 KST, `feature/seat-management` 미커밋)

| 실행 | 환경 | 결과 |
| --- | --- | --- |
| 서버 `node --test test/*.test.ts` | VM Node 22 / 클라우드 Node 24 | 277/277 / 277/277 (진단 로그·칩 감사 +6) |
| 모바일 `node --test test/*.test.cjs` | 클라우드 Node 24 | 72/72 |
| `tsc --noEmit` | VM(저장소 node_modules) | shared·server·mobile 오류 0. 클라우드 mobile은 의존성 묶음에 타입 선언 2종이 없어 TS7016만 발생(환경 문제) |
| 좌석 E2E / 4인 E2E | 클라우드 Chrome 153, 최종 코드 | 29/29 / 통과(16/16) |
| Windows `.qa-web/seat-check/run-windows-checks-ft007.cmd`(1차, 진단 로그 추가 전 코드) | Windows Node v24.19.0, npm 12.2.1, Chrome 157 | 타입 검사 0, 서버 271/271(종료 0), 모바일 72/72(0), 좌석 E2E 29/29(0), **4인 E2E 종료 1**: 5/7핸드 후 "plan incomplete". 실행 중 PC 절전(연결 끊김 00:10, 종료 07:50)으로 8분 벽시계 기한 초과로 판단, 진행된 핸드의 결과 순서 12/12·콘솔/페이지 오류 0. 결과 원문 `windows-results-ft007-run1.txt` |
| Windows 최종 코드 재실행 | — | 미실시(PC 잠금 상태). **미검증** |
| SQLite 호환성 | 테스트 DB 사본, 이전 서버 `290cb8a`·`595cd676` | [좌석 관리](seat-management.md) 12.4절: 이전→새 정상, 새→이전 동작하나 새 상태 손실, 새→이전→새 정상 |

실사용 테스트 항목: [좌석 실사용 테스트 체크리스트](seat-playtest-checklist.md).

### 좌석·재접속·리바이 검증 결과 (2026-11-25 00:30 KST, `feature/seat-management` 미커밋)

| 실행 | 환경 | 결과 |
| --- | --- | --- |
| 서버 `node --test test/*.test.ts` | 사용자 PC VM 사본, Node 22.23.5 | 271/271 |
| 서버 같은 명령 | 클라우드 Linux, Node 24.22.3 | 271/271 × 3회 연속 |
| 모바일 `node --test test/*.test.cjs` | VM Node 22 / 클라우드 Node 24 | 72/72 / 72/72 |
| `tsc --noEmit` shared·server·mobile | VM Node 22 + 저장소 node_modules | 오류 0 |
| `node scripts/test-seat-e2e.cjs` | 클라우드, Chrome headless ×4(+다른 기기 1), 로컬 127.0.0.1 | 29/29, 스크린샷 19장 |
| `node scripts/test-game-e2e.cjs` (기존 4인 회귀) | 같은 환경 | 통과, 결과 순서 16/16 |

신규·변경 서버 테스트 범위: 2초 이내 재접속(같은 기기·다른 기기) 시 자동 행동 취소, 기본 2초 후 폴드(1950~3000 ms), 체크 가능 시 체크, 유예 중 차례 도달 시 남은 유예만 대기, 오래 끊긴 플레이어는 즉시, 닫힘·재접속 경쟁(새 소켓 먼저/동시/중복 종료), 실행된 폴드 미복구, 재시작 중 유예(복구 구간 동안 미처리·이후 처리·복구 구간 내 복귀 정상 조작), 리바이 한도 초과 거부, 설정 검증·저장·재시작 복원, 한도만 변경 시 칩 유지·그 외 변경 시 기존 초기화, 구 클라이언트 설정 저장 시 한도 유지, 한도 하향 시 대기 요청 재검증, 한도 변경 후 떠난 계정 잔액 복구, 방장 즉시 리바이·핸드 중 보류·한도 적용·타인 목록 미표시, 같은 요청 ID 재전송·재접속 후 재전송 1회 지급.

미검증: Windows Node 24, 실기기·모바일 브라우저·네이티브(키보드와 입력창 겹침 포함), Preview/테스트 서버 배포, 실제 3분 대기, 30초 복구 구간 실제 길이(테스트는 `recoveryMs` 단축), 방 설정 5단계 편집기의 브라우저 조작(단위 테스트만), 빈 좌석을 건너뛰는 딜러 순환 전용 테스트. 추적: `FT-TEST-012`.

## 로컬 좌석 선택·방장 승인 브라우저 E2E

```powershell
node scripts/test-seat-e2e.cjs
```

[실행기](../scripts/test-seat-e2e.cjs)는 위와 같은 fixture·격리(127.0.0.1, 테스트 토큰, 운영 접속 차단)로 Chrome 4개를 띄워 운영 경로(`autoSeat` 없음)의 방장 직접 착석, 요청·거절, 같은 좌석 동시 요청, 새로고침 복원, 게임 중 승인 후 다음 핸드 참여, 그리고 끊김 중 좌석 보존·유예 내 재접속 복구·"자리에서 일어나기" 버튼·핸드 후 해제·관전자 재착석 승인(FT-FEAT-003·004), 칩 추가 요청 입력·방장 승인/거절·게임 중 승인 보류·칩 총합, 같은 계정 다른 기기 복구·이전 세션 종료, 차례 중 연결 끊김 2초 유예 후 처리, 방장 본인 칩 추가(FT-FEAT-005·006, FT-BUG-004)를 확인하고 `.qa-web/seat-e2e/`에 결과(`report.json`)와 휴대폰 크기 스크린샷을 남긴다. 설계·정책은 [좌석 관리](seat-management.md).

## 수동·통합 점검

[실기기 목록](web-device-checklist.md)과 [P1 목록](p1-input-layout-report.md)을 재사용한다.

- PC Chrome/Edge: 실제 한글 조합·후보·Enter/Backspace·붙여넣기, 프로필 재조회/WS 갱신 중 포커스.
- iPhone Safari와 홈 화면 PWA 각각: 주소창·safe area·키보드·회전·모달 스크롤·히스토리·백그라운드 복귀.
- Android Chrome 및 Android/iOS native: 입력·터치·공통 Enter 회귀·키보드·레이아웃, 오디오 fade/피치/시청각 동기 실청취.
- 복수 테스트 계정: 생성→초대→최대 6인→레이즈/올인/폴드→사이드 팟/동률/칩 합계 정산. 타인의 비공개 카드 비노출.
- 단절→기한 내 동일 자리/최신 상태/nextHandAt 복귀. 명시적 퇴장, 만료, 새 로그인, 서버 checkpoint 복원은 별도 시나리오. 재시작은 격리 로컬 데이터로 검증하고 운영 재시작은 승인 후 수행.
- 전적: 미인증 거부, 수락된 친구만 허용, 친구 해제 후 거부. P2 제3자 비교는 세 accepted 관계를 모두 검사. 테스트는 운영 RLS 적용 증거가 아니다.

## 실패 대응과 기록 양식

테스트를 삭제/무력화하지 않는다. 코드 결함과 환경·loopback 권한 실패를 구분하고 최초 실패/원인/재실행을 함께 기록한다. 문서만 변경했다면 링크·버전·상태·보존 검증으로 충분하며 전체 테스트는 필수가 아니다.

```text
날짜(KST) / 담당:
브랜치 / HEAD / dirty 여부:
범위 / 대상 빌드·서버 식별자:
명령 또는 시나리오 / 환경·기기·버전:
결과: 통과·실패·차단·미실행 / 개수 / 근거:
실패 원인 / 재실행 결과:
미검증·잔여 위험:
배포: 없음 또는 승인·환경·배포 SHA (검증과 분리):
관련 문서 갱신:
```

## P2 로컬 검증 — 2026-11-17

codex/tempo-hand-history / 89229f5 / dirty. [상세 결과·실패 이력·캡처](p2-ui-friend-comparison-report.md).

- typecheck 통과, 최종 서버 176/176, 모바일 50/50. 서버 재검사 중 기존 세션 교체 timeout 1회 후 분리 7/7 및 전체 재실행 통과(간헐적 실패 이력 보존).
- Expo Web 및 Android/iOS JS·에셋 export 통과. 배포/실기기 아님.
- 기존 P1 브라우저 실행기 통과. 신규 P2는 Chrome 157.0.8103.79에서 1366×768, 1920×1080, 375×812, 390×844, 430×932, 844×390 검증.
- P2 fixture의 친구/인증/통계 응답은 stub. 서버 테스트는 실제 HTTP+SQLite와 로컬 PGlite SQL을 연결한다. 원격 Supabase 설정 검증은 아님.

재현: 기존 .qa-web Playwright/esbuild 설치 후 다음을 실행한다.

```powershell
node scripts/test-p2-browser.cjs
node --test apps/server/test/friend-comparison.test.ts
```

서버/브라우저 실행에는 로컬 loopback 권한이 필요하다. P2 실행기는 89229f5의 카드/대기실 소스로 이전 화면을 번들링하여 현재 화면과 같은 fixture로 비교한다. 자동 migration 폴더 밖의 supabase/drafts/007_friend_stats_permission.sql만 로컬 메모리 DB에 적용한다. 원격 DB에 적용하지 않는다. 전체 캡처/로그는 ignored .qa-web, 대표 근거는 docs/assets/p2.

iPhone Safari/PWA의 실제 키보드·회전·safe area·터치, Android/iOS native는 미검증. 스테이징/운영 배포 없음.

## P2 RPC 보안 후속 검증

2026-11-17 / codex/tempo-hand-history / 89229f5 dirty. TypeScript, 서버 178/178, 모바일 50/50 통과. [보안 결과](p2-rpc-security-review.md). UI 변경이 없어 브라우저/번들 빌드는 재실행하지 않았다.

```powershell
node --test apps/server/test/friend-comparison.test.ts apps/server/test/friend-stats-security.test.ts
```

001~006 실제 로컬 SQL, owner/ACL·역할·세션·RLS 보존·fail-closed/store 미호출·우회 URL을 검사한다. JWT claims는 PostgREST가 검증한 값을 모사하며 서명/운영 gateway 검증이 아니다. 최초 fixture dollar quoting 오타 수정 후 통과. 운영 읽기 전용 점검 SQL은 로컬 구문 검증만 완료. 운영 적용/배포 없음.

## 2026-11-18 P2 RPC 설치 후 재실행

[검증 보고서](p2-rpc-verification-2026-11-18.md): TypeScript PASS, 서버 178/178 PASS, 모바일 50/50 PASS, 웹 export PASS, 기존 P1 및 P2 Playwright PASS, diff check PASS. 이번 실행 실패 0. friend-comparison.test.ts에 본인-친구 허용 및 본인-비친구 거부(기존/두 대상 API) assertion을 추가했다. 운영 ACL은 사용자 확인이며 실제 JWT 검증을 통과한 것으로 간주하지 않는다. 운영 current_account_session 호출은 쓰기를 일으킬 수 있어 미실행했다.

## 2026-11-27 FT-FEAT-007 최대 인원 확장

Windows Node 24.19.0, Chrome 157.0.8103.80 / feature/seat-management / d8deebb + 미커밋 수정. 모든 자동화는 로컬 loopback·임시/메모리 DB·가짜 인증. 운영/실사용 환경에 접속하지 않는다.

| 명령 | 최종 결과 |
| --- | --- |
| npm.cmd run typecheck | shared·server·mobile 통과 |
| npm.cmd test | 서버 305/305 (capacity.test.ts 신규 28개 포함) |
| npm.cmd run test --workspace=@boardgame/mobile | 74/74 |
| node scripts/test-capacity-e2e.cjs | 20/20, 21개 독립 브라우저 컨텍스트, 10인 1핸드 |
| node scripts/test-seat-e2e.cjs | 29/29 |
| node scripts/test-game-e2e.cjs | 4인 7핸드 통과, 결과 순서 16/16, 늦은 액션음 0/168 |

capacity.test.ts: 정원 2~10·기본 6·잘못된 값 거부, 10번 자리 선택, 승인 슬롯 제한·취소/거절·방장 우회 거부, 20인 입장·21번째 거부·가득 찬 방 재접속, 리바이, 구 6석 합성 fixture를 임시 SQLite에 저장/재기동, 새 10석 복구, 중복 좌석·멤버 검증, 10명 전원의 턴·블라인드·딜러 순환, 불균등 올인·다중 사이드팟·칩 보존·핸드 복구.

신규 E2E는 기존 좌석 E2E의 bundle/startServer를 재사용하며 127.0.0.1·임의 테스트 토큰·메모리 로비만 사용한다. 실제 HomeScreen 정원 선택·좌석 승인·입장 제한·게임 표시·재접속·정산 검증. 375×667·390×844·1366×768의 좌석 겹침과 본인 카드 접근 확인. 공용 fixture는 앱과 같은 useWebLayout을 적용한다. 결과는 .qa-web/capacity-e2e/ 및 ft007-*.log, 기존 결과는 seat-e2e/·game-e2e/에 기록(Git 무시).

첫 개발 타입 검사 실패(PokerTable 반환문 누락)는 수정 후 통과. 최종 테스트 실패 0. 실기기·네이티브 빌드·실제 청취·실사용 DB 사본·배포·구 서버 역방향 복구는 검증하지 않았다. 상세 [인계](ai/HANDOFF.md#2026-11-27-kst--codex--구현ft-feat-007).

## 2026-11-27 FT-FEAT-008 좌석·방 관리 UX (2단계)

Claude Code. 사용자 PC Cowork VM Node 22.23.5(타입·단위) + 클라우드 작업 공간 Linux Node 24.22.3·Chrome headless(단위·브라우저 E2E) / feature/seat-management / `a91e6c5` + 미커밋 수정. 모든 자동화는 127.0.0.1·메모리 로비·테스트 토큰. 운영/실사용 환경 접속 없음. Windows Node 24는 미실행.

| 명령 | 결과 |
| --- | --- |
| 워크스페이스별 `tsc --noEmit` | shared·server·mobile 오류 0 (Node 22·24) |
| `npm test` (서버) | 312/312 (신규 `profit.test.ts` 7개, Node 22·24) |
| 모바일 `node --test test/*.test.cjs` | 81/81 (신규 `seat-ux.test.cjs` 7개, Node 22·24) |
| `node scripts/test-table-ux-e2e.cjs` (신규) | 38/38 |
| `node scripts/test-seat-e2e.cjs` | 29/29 (새 UI 경로로 조작만 변경, 검사 항목 동일) |
| `node scripts/test-capacity-e2e.cjs` | 26/26 (기존 20 + 화면 크기별 메뉴 접근 6) |
| `node scripts/test-game-e2e.cjs` | 4인 7핸드, 결과 순서 16/16 |

`test-table-ux-e2e.cjs`: 게임 전 테이블·10석 표시, 착석 정원 3 경계와 관전 상태, 빈자리 터치 → 바이인 시트(추가 칩) → 착석+칩 요청, 방장 메뉴 배지(강제 팝업 없음)·승인 패널, 방장 승인 두 번 탭 시 1회만 착석, 방장 본인 착석·추가 칩 즉시 지급, 핸드 중 순위표 불변·핸드 후 `net = stack − paidIn`·합계 0·내림차순 표시, 게임 중 빈자리 깜빡임(불투명도 변화 측정), 거절·재요청·다음 핸드 대기, 일어서기 후 순수익 유지, 끊김 시 좌석 보존 표시·재접속 복구, 메뉴 토글·복기 토글·액션 바 비중첩과 패널 사용 후 액션, 메뉴 초대 공유·코드 복사, 콘솔 오류 0, 로컬 외 접속 0. 결과·스크린샷은 `.qa-web/table-ux-e2e/`(Git 무시).

기존 E2E 3종은 좌석 버튼 클릭 뒤 바이인 시트 확인, 승인·일어서기·칩 추가를 왼쪽 메뉴에서 하도록 조작 도우미(`sit`·`inMenu`)만 추가했다. 검사(assert) 항목은 그대로다. 초대 링크 공유는 웹 빌드가 https 초대 링크만 만들기 때문에 loopback http에서는 "공유 창을 열지 못했어요" 안내가 정상 결과다(기존 대기실 동작과 동일). 실기기·네이티브(Animated 깜빡임 포함)·Windows Node 24는 미검증. 상세 [인계](ai/HANDOFF.md).

### 2026-11-27 FT-FEAT-008 보완 후 재검증

클라우드 Linux Node 24.22.3 + Chrome headless(전부) / 사용자 PC VM Node 22.23.5(타입·서버·모바일). Windows Node 24는 이 세션에서 실행할 수 없어 `.qa-web/claude-ft008/run-windows-checks-ft008.cmd`(Git 무시)를 준비했다. 결과는 같은 폴더의 `windows-results-ft008.txt`에 남는다(미실행).

| 명령 | 결과 |
| --- | --- |
| `tsc --noEmit` ×3 | 오류 0 (Node 22·24) |
| 서버 `node --test test/*.test.ts` | 323/323 (신규 `buyin.test.ts` 8·`hand-seats.test.ts` 3, Node 22·24) |
| 모바일 `node --test test/*.test.cjs` | 86/86 (`seat-panel.test.cjs` 13개 → `table-seating.test.cjs` 18개로 이전·확장, Node 22·24) |
| `node scripts/test-capacity-e2e.cjs` | 26/26 |
| `node scripts/test-seat-e2e.cjs` | 29/29 |
| `node scripts/test-table-ux-e2e.cjs` | 43/43 |
| `node scripts/test-game-e2e.cjs` | 4인 7핸드, 결과 순서 16/16 |

- `buyin.test.ts`: 착석+바이인을 한 요청·한 줄로 처리, 승인 시 1회만 지급(재승인 거부·재접속 후 잔액 동일·방 칩 합계), 거절·취소·퇴장 시 미지급, 한도 초과·잘못된 값·대기 중 리바이·정원 초과는 사전 검사로 아무 요청도 남기지 않음, 방장 즉시 착석·칩과 한도 초과 시 미착석, 보유 칩 재착석(+추가)과 핸드 중 승인(즉시 지급·다음 핸드부터 딜), 연결된 리바이의 직접 승인 거부와 고아 정리, 재시작 후 연결 유지·1회 지급·착석 요청 없는 저장본의 칩 미지급.
- `hand-seats.test.ts`: 명시적 퇴장(폴드·좌석·팟 기여 유지, 다음 핸드에서 정리), 올인 후 퇴장(자격 유지·정산 후 칩 3000 보존), 연결 끊김·일어서기(멤버와 좌석 유지), `handSeats` 저장·복구와 이전 저장본 대체 복구.
- `test-table-ux-e2e.cjs` 추가 검사: 바이인 요청 1건·배지 1건·방장 한 줄 승인·별도 칩 승인 버튼 없음, 거절 시 칩 미지급, 두 번 승인 시 1회 지급, 핸드 중 퇴장한 플레이어가 핸드 끝까지 좌석·"퇴장" 표시, 다음 핸드에서 정리.
