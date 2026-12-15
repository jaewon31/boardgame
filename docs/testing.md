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

## 테스트 단계 (2026-12-08, 7-1 후속 정리)

새 스크립트·프레임워크 없이 기존 명령을 세 단계로 나눠 쓴다. Windows에서 실행·확인했다. Linux는 CI(ubuntu-latest)가 1단계를 실행하지만 2·3단계의 Linux 실행은 아직 확인하지 않았다.

| 단계 | 언제 | 명령 (저장소 루트 기준) | 시간(Windows, 2026-12-08) |
| --- | --- | --- | --- |
| 1. 기본 회귀 | 모든 변경, CI(push·PR) | `npm run typecheck` · `npm test`(서버 `test/*.test.ts`) · `npm run test --workspace=@boardgame/mobile` | 9초 · 44초(514) · 24초(190) |
| 2. 집중 검사 | 해당 영역 변경 시 | `cd apps/server && node --test test/<파일>.test.ts`, 이름 필터 `--test-name-pattern="^R4 "`. 정산 `settlement-commit`·`settlement-faults`·`chip-limits`, 저장 형식 `storage-format`, 연결 `mobile-client`, 비공개 카드 `runout` | 파일당 수 초 |
| 2-느린 환경 | 타이밍 민감 검사 변경 시 | `cd apps/server && node --import ./test/support/slow-timers.mjs --test test/mobile-client.test.ts` (`SLOW_TIMERS_FACTOR` 기본 3, `SLOW_TIMERS_JITTER_MS` 기본 30) | 약 10초 |
| 3. 심층(수동) | 엔진·정산·저장 경로 변경 시, 단계 마감 전 | `node apps/server/test/deep/engine-oracle.ts --seed 710048 --hands 2000 [--out 결과.json]` · `node --test apps/server/test/deep/process-restart.test.ts` | 6.6초 · 6초 |

- `test/deep/`은 `npm test`의 `test/*.test.ts`에 포함되지 않지만 typecheck 대상이다. CI는 심층 검사를 실행하지 않는다.
- `--import` 선행 모듈은 상대 경로(`./test/support/…`) 또는 `file:///C:/…` URL로 준다. Windows 절대 경로(`C:…`, `/c/…`)는 URL로 해석돼 실패한다.
- 결과 읽기: 엔진 오라클은 마지막 줄 `ENGINE ORACLE PASS: N hands, seed S` 또는 `ENGINE ORACLE FAIL at hand X step Y (seed S)`. 실패 시 JSON의 `failure.reproduce`가 재현 명령이고 `failure.hand`에 그 판의 시작 스택·딜러·덱·행동 순서가 있다. 같은 seed·핸드 수는 같은 결과를 낸다(seed 710048·2,000핸드: 행동 20,163·복원 5,120·다중 팟 1,800·최대 팟 9). 족보 평가기(`evaluate`)는 제품과 공유하므로 족보 판정 공통 결함은 검출하지 못한다(지급 분배만 독립).
- 실제 프로세스 재시작 검사는 OS 임시 폴더에 SQLite를 만들고 끝나면(실패·제한 시간 초과 포함) 서버 프로세스를 먼저 종료한 뒤 지운다(`KEEP_DATA=1`이면 보존·경로 출력). 종료 지점은 `test/support/crash-server.ts`의 `CRASH_AT`·`CRASH_NTH`·`CRASH_ARMED`.
- 성능 측정(7-2)·장시간 부하(7-4)·큰 전적 화면(7-5)은 이 단계에 넣지 않았다([검증 보존본](verification/7-1-1/README.md)).

## 통합 안정성·장시간 검사 (7-3-7 + 7-4, 2026-12-11)

수동 실행. 로컬 자식 서버(운영 기본 설정값)·가짜 인증·임시 SQLite만 쓰고 배포 환경 변수가 있으면 거부한다. 상세·결과는 [검증 자료](verification/7-3-7-to-4/README.md).

```text
node docs/verification/7-3-7-to-4/scripts/soak.cjs six --minutes 12      # 6인 기능 전체(약 13분)
node docs/verification/7-3-7-to-4/scripts/soak.cjs soak --minutes 150    # 20연결·2방 장시간(장애 구간 고정 약 19분 포함)
node docs/verification/7-3-7-to-4/scripts/soak.cjs restart               # 실제 프로세스 종료·재시작 6장면
node docs/verification/7-3-7-to-4/scripts/soak.cjs backup                # 두 SQLite 백업·복원
node docs/verification/7-3-7-to-4/scripts/analyze.cjs soak-<label>       # 구간별 지표·자원
node --test docs/verification/7-3-7-to-4/scripts/midnight.test.ts        # 자정 경계(시계 제어, 약 1분)
```

2026-12-11 Windows 보존 결과는 six 9핸드, soak 150.2분·199핸드·유효 요청 4,443건, 실제 재시작 6/6·Deep 8/8, 백업·복원 정상, 자정 3/3, 칩 무결성 위반 0이다. 기준 서버 719/719·모바일 235/235·TypeScript 성공 로그를 재사용했다. Codex는 장시간 검사를 반복하지 않고 제품 파일 239개 해시와 원시 로그를 대조했다.

FT-BUG-036 재현은 `node --test docs/verification/7-3-7-to-4/scripts/auth-recovered-outage.repro.test.ts`로 실행한다. Codex 재확인 2/2는 복구 뒤 1013 종료와 조기 복구 대조군의 연결 유지가 각각 예상대로 관찰됐다는 뜻이다. [검증 마감](verification/7-3-7-to-4/README.md#15-로컬-마감)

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
- 복수 테스트 계정: 생성(착석 정원 2~10명, 기본 6)→초대→착석 최대 10인·입장 최대 20인(21번째 거절)→레이즈/올인/폴드→사이드 팟/동률/칩 합계 정산. 타인의 비공개 카드 비노출.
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

## 2026-11-27 FT-FEAT-009 베팅 시스템 (3단계)

클라우드 Linux Node 24.22.3 + Chrome headless(전부) / 사용자 PC VM Node 22.23.5(타입·서버·모바일). 모든 자동화는 127.0.0.1·메모리 로비·테스트 토큰. Windows Node 24는 미실행이며 `.qa-web/claude-ft008/run-windows-checks-ft009.cmd`(Git 무시, 결과 `windows-results-ft009.txt`)를 준비했다.

| 명령 | 결과 |
| --- | --- |
| `tsc --noEmit` ×3 | 오류 0 (Node 22·24) |
| 서버 `node --test test/*.test.ts` | 336/336 (신규 `pre-action.test.ts` 8·`betting-presets.test.ts` 5, Node 22·24) |
| 모바일 `node --test test/*.test.cjs` | 95/95 (신규 `betting-ui.test.cjs` 9, Node 22·24) |
| `node scripts/test-betting-e2e.cjs` (신규) | 25/25 |
| `node scripts/test-capacity-e2e.cjs` | 26/26 |
| `node scripts/test-seat-e2e.cjs` | 29/29 |
| `node scripts/test-table-ux-e2e.cjs` | 43/43 |
| `node scripts/test-game-e2e.cjs` | 4인 7핸드, 결과 순서 16/16 |

- `pre-action.test.ts`: 예약·교체(폴드⇄콜 배타)·취소·본인만 표시, 상대 레이즈 후 무조건 콜, 숏스택 올인 콜과 무베팅 시 체크, 재접속 후 유지와 연결 끊김 자동 폴드보다 우선, 이전 핸드 ID·폴드 플레이어 거부와 새 핸드 초기화, 차례 도달과 예약·중복·늦은 취소의 경합(1회 실행), 재시작 시 저장·복구와 다른 핸드 예약 제거, 순수 규칙(실패한 실행은 재시도하지 않음).
- `betting-presets.test.ts`: 실제 `HoldemHand`로 웹의 프리셋 계산을 검증한다. 프리플랍 2x/3x/4x와 재레이즈, 포스트플랍 무베팅 시 팟 비율과 베팅 후 2x/3x/4x, 최소 베팅 보정과 숏스택 올인 보정, 불완전 레이즈로 레이즈가 다시 열리지 않는 경우, 완전 레이즈로 다시 열리는 경우와 최소 재레이즈, 다중 사이드팟 칩 보존을 확인한다. 이 과정에서 총액이 엔진에 그대로 기록되는지(중복 가산 없음)도 확인한다.
- `betting-ui.test.cjs`: 프리셋·보정, BB↔칩 변환과 10회 반복 전환, 입력 검증, 게이지 매핑과 왕복 일치, 레이즈 패널 BB 모드(프리셋·범위·입력·제출 버튼 BB, 서버로는 정수 칩), 게이지 드래그(PanResponder 시뮬레이션: 중간·맨 위·맨 아래, 드래그로는 제출 안 함, Enter 제출), 액션 바(체크/콜/베팅/레이즈/올인 표시, 예약 토글·배타·강조·안내, 폴드·올인·오프라인 비활성).
- `test-betting-e2e.cjs`: 실제 브라우저 3개로 확인한다. 상시 액션 바와 차례 밖 레이즈 예약 불가, 콜 예약 강조와 2초 안내 자동 사라짐, 취소·폴드⇄콜 교체, 새로고침 후 예약 유지를 본다. BB 모드 레이즈 패널은 프리셋·범위·입력이 BB로 표시되고, 마우스로 게이지를 끌면 최대(50 BB)가 되며 드래그만으로는 제출되지 않는지 확인한다. 3 BB를 입력하고 Enter로 제출하면 서버에 60칩이 기록되는지, 예약된 폴드와 무조건 콜이 차례에 실행되는지(20 → 60 콜), 폴드한 플레이어의 버튼이 비활성인지, 포스트플랍 팟 프리셋 130의 표시와 제출이 일치하는지, 칩이 보존되는지, 콘솔 오류 0·로컬 외 접속 0인지도 확인한다.
- 기존 E2E 4종은 수정 없이 통과했다(액션 바 레이블·접근성 이름 유지).


## 2026-11-27 Codex FT-FEAT-009 최종 보완 검증 (Windows)

앞 절은 Claude 최초 검증 기록이며 아래가 최종 보완본 결과다. Windows Node 24.19.0, 로컬 Chrome headless, loopback 테스트 서버와 격리된 저장소/테스트 인증만 사용했다. 운영/실사용 DB·환경변수·배포 설정은 접근하거나 변경하지 않았다.

| 검사 | 결과 |
| --- | --- |
| npm run typecheck | 3개 workspace 오류 0 |
| 서버 전체 | 343/343 |
| 모바일 전체 | 101/101 |
| 베팅 E2E | 30/30 |
| 최대 인원 E2E | 26/26 |
| 좌석 E2E | 29/29 |
| 테이블 UX E2E | 43/43 |
| 4인 게임 E2E | 7핸드, 결과 순서 16/16 |

- P1 재현: 오프라인 A 자동 폴드 후 연결된 B의 CALL 예약이 남거나, 끊긴 B가 예약 대신 폴드했다. 수정 후 pre-action 14/14: 자동 액션 뒤 연결/비연결 예약자, 타임아웃 이후 연속 예약, 오래된 타이머, 재접속/끊김 경합, 취소·중복 재전송·재시작, 이전 스트리트/핸드 거절, 본인만 예약 열람을 포함한다. 기존 기본 2초 유예 검증도 유지했다.
- betting-presets 6개: flop/turn/river 진입 시 roundBet 초기화 및 프리셋 전환, BB/칩 무관, 최소/최대 합법 범위. betting-unit 5개: 기본/잘못된 값·복원·비동기 읽기 경합·순서 있는 쓰기·저장 실패·웹 저장소 namespace. betting-ui 10개: 단위 전환 후 반올림된 BB 표시와 무관하게 선택된 1001칩 유지 포함.
- 베팅 E2E의 기존 25개 조건 유지 + 로컬 저장, 새로고침, 재입장, 다른 방 이동, 칩 복원 5개 추가.
- 첫 최대 인원 E2E는 375px 좌석 겹침으로 실패했다. 진단 좌표에서 행 간격 128px 대비 블라인드 좌석 높이 128.59375px 확인, 134px 간격으로 수정(FT-BUG-010). 기존 겹침/카드 접근성 조건은 삭제·완화하지 않았다. 진단 좌표와 스크린샷을 실패 시 남긴다.
- 로컬 증거: .qa-web/ft009-*.log, .qa-web/{betting,capacity,seat,table-ux,game}-e2e/ (Git 제외). 초기 pre-action 실행의 이전 핸드 테스트는 완료된 스트리트 값을 보낸 테스트 봉투 오류로 1건 실패했고, 원래 요청 당시 스트리트를 보내도록 정정 후 통과했다(검증 조건 유지).
- FOLD는 체크 가능해도 폴드. CALL은 추가 레이즈와 무관하게 콜, 부족하면 올인 콜, 낼 금액이 없으면 체크. 유효한 현재 차례 요청은 즉시 실행. 서버가 수락한 예약은 연결 종료·재접속에도 유지하며 핸드 종료 시 초기화한다.
- BB/칩은 기존 settingsStorage를 사용하여 table-betting-unit 키의 bb/chips 값으로 로컬 저장한다(웹 기존 namespace, 네이티브 SecureStore). 없거나 잘못된 값은 기존 기본값 칩. 앱 재실행·새로고침·방 이동·재입장 시 복구하며 늦은 읽기가 사용자의 최신 선택을 덮지 않는다. 쓰기는 순서대로 처리하고 저장 실패 시 세션 내 선택은 유지한다. 서버 DB/표시 설정 프로토콜 변경 및 레이즈 UI의 추가 토글 없음. 단위 전환은 선택된 실제 칩 금액을 바꾸지 않는다.
- 호환성: 예약 요청에 street와 requestId(UUID)를 추가했다. 이전 핸드/스트리트의 지연 요청을 거절하고 처리 ID를 체크포인트에 보존하여 재전송·재시작 중복 실행을 막는다. 핸드당 1024개 요청 ID를 보존하며 초과 요청은 거절한다. 미완성 3단계 클라이언트의 필드 없는 요청은 INVALID_REQUEST이므로 클라이언트와 서버를 함께 갱신해야 한다. 기존 예약 기능 없는 클라이언트와 기존 저장본(예약/처리 ID 없음)은 유지된다. 구 서버로 롤백하면 예약·중복 방지 정보가 소실되며 기존 10석 저장본의 역방향 호환 제한도 유지된다.
- 미검증: 실제 Android/iOS SecureStore 및 앱 재실행, 실제 OS 백그라운드 전환, 터치 드래그/키보드의 실기기 사용감, 실제 서비스 저장본 및 배포, 실제 오디오 청취. FT-TEST-013에서 별도 검증.

## 2026-11-28 FT-FEAT-010 4단계 최종 로컬 검증

2026-11-27 착수 → 11-28 완료 / Codex / feature/seat-management @ 3a1fc63 + 미커밋. Windows Node 24.19.0 / Chrome 157.0.8103.80 headless. 로컬 loopback·메모리/임시 테스트 저장소·가짜 인증만 사용. 실사용 환경 접근·push·배포·DB 변경 없음.

| 검사 / 명령 | 결과 |
| --- | --- |
| npm.cmd run typecheck | shared/server/mobile 오류 0 |
| npm.cmd test | 서버 351/351 (기존 343 + 신규 8) |
| npm.cmd run test --workspace=@boardgame/mobile | 모바일 114/114 (기존 101 + 신규 13) |
| node scripts/test-information-e2e.cjs | 신규 정보 E2E 20/20 |
| node scripts/test-betting-e2e.cjs | 기존 베팅 30/30 |
| node scripts/test-capacity-e2e.cjs | 기존 최대 인원 26/26 |
| node scripts/test-seat-e2e.cjs | 기존 좌석 29/29 |
| node scripts/test-table-ux-e2e.cjs | 기존 테이블 UX 43/43 |
| node scripts/test-game-e2e.cjs | 기존 4인 7핸드, 결과 순서 16/16, 늦은 액션음 0/178 |
| git diff --check | 통과 (기존 파일의 LF→CRLF 안내만, 공백 오류 없음) |

신규 서버 game-information.test.ts: 주요 족보 9종·wheel·키커·무늬 무관 동률, 최종 5장 재평가 일치, 홀 0/1/2장 사용, 보드 플레이 공동 승리, 다중 사이드팟·폴드 기여·미콜/자격 없는 단계 반환, 2~10인 불균등 올인에서 상세와 실제 지급·승리 자격·칩 보존, 베팅 중 일부 올인의 비공개 유지, 일반/리버 올인/폴드 종료 구별, 기존 version 1 체크포인트 복구를 확인했다. 기존 서버 테스트를 바꾸지 않았다.

신규 모바일 game-information.test.cjs: 프리플랍 포켓페어 미표시·플랍 트리플→턴 풀하우스→리버 포카드·새 핸드 초기화·기존 폴드 카드 정책, 공개 입력 whitelist와 비공개 폴드/덱/미래 카드/리버 째기 카드 독립성, 헤즈업 턴 정확한 2/44 아웃·플랍 990/턴 44/리버 1 조합, 3인 사이드팟·공동 1위·분할 지분·합계 보존, 잘못된 입력 거부, 지연 결과 세대 검사/취소, 10인 성능·이벤트 루프 진행, AA/KK 근사 타당성, 공개 승자 강조 카드, 예약에 따른 actor/deadline 전환, 기기 시각 오차/변경 배제, 구 서버 사용자 지정 턴 길이를 확인했다. 실제 UI가 테스트한 latestEquityRunner를 사용한다.

신규 정보 E2E는 결정적 덱·실제 3개 브라우저를 사용했다. 베팅 중 승률 비노출, 베팅 종료 후 공개, 프리플랍 족보 없음/플랍 표시, 메인팟 3,000·사이드팟 1,000·미콜 500 및 자격자, BB 전환(150/50/25 BB), 턴 42개/리버 1개 전수 갱신, 서로 다른 두 팟 승자와 각 5장 강조/2장 약화, 마지막 승자 카드 스크롤 접근, 칩 4,500 보존, 새 핸드 정보 초기화, 예약 2건 연속 실행 뒤 최종 actor에 타이머 1개만 존재, 비로컬 요청·콘솔 오류 0을 검증했다. 캡처 winning-five.png·pot-details.png를 직접 확인했다. 기존 card-animation/game-ui/table-seating 단위 테스트는 새 컴포넌트를 실제 렌더링하는 import 하네스와 POT 터치 래퍼의 탐색 경로만 변경했고 카드 5장·팟 금액/보드 위 순서·라벨 무배경·기존 액션/좌석 검사는 유지했다. 기존 E2E 파일은 변경하지 않았다.

### 10인 승률 성능과 정확도

단독 재현: node --test --test-name-pattern='ten-player' apps/mobile/test/game-information.test.cjs. 알려진 홀 카드 20장, 공개 보드 0/3/4/5장. 벽시계 시간은 이벤트 루프 양보 대기를 포함하며 표의 ms는 반올림이다.

| 공개 보드 | 방식 / 계산 수 | 경과 | 최대 동기 실행 구간 |
| --- | --- | --- | --- |
| 프리플랍 0장 | 근사 2,000회 | 2,098ms | 5ms |
| 플랍 3장 | 전수 406개 | 454ms | 4ms |
| 턴 4장 | 전수 28개 | 16ms | 4ms |
| 리버 5장 | 전수 1개 | 1ms 미만 | 1ms 미만 |

계산 중 1ms 간격 이벤트 루프 heartbeat 170회 진행. 초기/전체 검증에서 프리플랍 약 1.99~2.58초, 플랍 약 0.44~0.51초였고, 최대 동기 구간 4~6ms였다. 서버 게임 진행은 이 모듈을 호출하지 않는다. 기존 4인 E2E의 공개 상태→카드 공개 최대 11.8ms, 서버 액션→broadcast 최대 3.7ms로 통과했다. 이 수치는 해당 Windows PC 로컬 측정이며 저성능 실기기나 최대 10개 브라우저의 동시 승률 계산 성능 보장은 아니다.

1,500개 이하 전수/그 이상 2,000회 표본, 근사 ‘약’ 표시·개별 비율의 95% 정규근사 약 ±2.2%p, 팟별 단독 승리/공동 1위/분할 지분 및 금액 가중 전체 지분의 의미는 [decisions](decisions.md#2026-11-28--4단계-ft-feat-010-게임-정보쇼다운)에 기록했다. 정산의 홀수 칩은 기존 서버 규칙대로 지급하며 확률 표시는 이상적 분할 비율이다.

실패/수정 이력: 최초 모바일 실행은 새 GameInformation/gameInformation import를 기존 얕은 테스트 하네스가 처리하지 못해 실패했다. 실제 컴포넌트를 로드하고 기존 검증을 유지해 최종 통과했다. 신규 서버 테스트 2개는 합법 레이즈가 없는 마지막 플레이어에게 allIn을 요청한 fixture 오류였으며 legal.canAllIn이 false이면 call하도록 수정했다. 프로덕션 게임 규칙은 바꾸지 않았다. Node의 mobile TS 직접 import에 MODULE_TYPELESS_PACKAGE_JSON 경고가 있으며 테스트 실패/앱 번들 오류는 아니다. 패키지 타입/의존성은 변경하지 않았다.

증거: .qa-web/ft010-{types,server,mobile,capacity,information-e2e,betting-e2e,seat-e2e,table-ux-e2e,game-e2e,performance}.log 및 .qa-web/{information,capacity,betting,seat,table-ux,game}-e2e/report.json (모두 Git 무시).

미검증: Android/iOS 네이티브 실행/번들, 실제 iPhone Safari/PWA·터치·백그라운드 복귀·저성능 기기에서의 10인 계산, 실제 네트워크 지연/시계 동기화 오차, 실사용 저장 데이터·스테이징/운영 배포·실제 오디오 청취. 독립 검토 전이며 IMPLEMENTED로만 기록한다. 기존 미추적 SQL SHA-256 89CCBA7A1054846E1689020E39045B91736B9996C9CE96BAC1B5695A06F63C49 불변.

## 2026-11-28 FT-FEAT-010 독립 검토 후 최종 보완 검증

Windows Node 24.19.0 / Chrome 157.0.8103.80 headless / feature/seat-management / 부모 3a1fc63 + 4단계 전체. Claude의 검토 결과를 사용자에게 전달받아 P1을 실제 코드로 재현·수정했다. Claude의 원본 무작위 실행기는 이 작업본에서 찾지 못해 같은 검증 건수의 재현 가능한 시드 고정 비교 실행기를 추가했다. 기존 테스트를 삭제하거나 성공 조건을 낮추지 않았다.

| 검사 | 결과 |
| --- | --- |
| npm.cmd run typecheck | 3 workspace 통과 |
| npm.cmd test | 서버 357/357 (직전 351 + 팟 표시 6) |
| npm.cmd run test --workspace=@boardgame/mobile | 모바일 120/120 (직전 114 + 공개 시드/정책 4 + 스케줄러 2) |
| node scripts/test-information-e2e.cjs | 정보 25/25 (기존 20 유지 + 5 추가) |
| 기존 betting / capacity / seat / table-ux E2E | 30/30 · 26/26 · 29/29 · 43/43 |
| 기존 test-game-e2e.cjs | 4인 7핸드, 결과 순서 16/16, 늦은 액션음 0/172 |
| node scripts/compare-holdem.cjs | 정산 4,000핸드, 족보 20,000건 일치 |
| node scripts/benchmark-equity.cjs | 2/6/10인 × 프리플랍/플랍 × CPU 1/4/6배 × 전후 36사례 및 runout 3사례 완료 |

정산 비교: Git 3a1fc63의 원본 hand.ts/cards.ts를 .qa-web/ft010-compare에 읽어 두 엔진에 같은 덱·스택·버튼·합법 행동을 전달한다. 2~10인 4,000핸드, 액션 33,141회, 올인 10,166회, 공동 승리 포함 핸드 375개. 매 행동과 완료 시 공개 게임 상태·payouts·refunds·원시 pots·칩 보존을 비교하고 최종 표시 팟 합계가 실제 지급 합계 및 원시 팟 합계와 일치함을 확인했다. 별도로 무작위 5/6/7장 20,000건의 점수/이름/강조한 5장의 점수를 원본 평가기와 비교했다. 보완 시작 시점의 finish·pots.ts·공용 평가기 본문 SHA-256도 고정해 변경 없음을 검사한다. 이 검증은 기존 홀수 칩 문제의 규칙상 타당성을 승인하는 것이 아니라 동작 보존을 확인한다.

신규 팟 회귀: 헤즈업 시작 직후 메인팟 0/진행 베팅 30/반환 없음, 블라인드 폴드, 일반 레이즈·콜·폴드 기여의 가상 사이드팟 재현과 통합, 행동 가능한 플레이어의 자격, 단일/다중 올인 한도, 같은 자격의 연속 기여 단계 통합, 런아웃 반환 500을 제외한 상단/상세 합계 4,000, 공동 승자의 표시 번호 및 실제 지급 보존. 모바일은 카드·참가자 순서/숫자 표현 정규화, 공개 시드의 반복 일치와 모듈러 편향 제거, 폴드한 뷰어/관전자의 공개 입력 일치, 완료 입력 차단 및 합쳐진 팟 번호를 확인한다. E2E는 진행 베팅/반환 미표시, 런아웃 POT 4,000, 완료 승률 종료, 폴드 후 카드 유지·족보 숨김, 폴드한 사람의 올인 확률 접근을 추가했다. 기존 반환 문구 검사와 폴드 족보 검사는 사용자 변경 정책에 맞춰 더 구체적인 조건으로 바꿨다.

### Chrome 전후 성능 (ms)

동일한 공용 평가기, 같은 공개 fixture, 각 사례 프레임 시작 후 측정. 보완 전 계산기는 apps/mobile/test/fixtures/equity-before-ft010.ts에 보존했고 앱에서 사용하지 않는다. 전후 모두 프리플랍 2,000회, 플랍 2인 990/6인 666/10인 406개 전수다. 경과는 양보 대기 포함, 최대 구간은 계산 중 performance.now로 측정한다. 아래 2초 판정은 이 측정 사례의 완료 시간이며 실기기 보장이 아니다.

| CPU 제한 | 인원 | 프리플랍 전 → 후 ms | 플랍 전 → 후 ms | 개선본 최대 동기 구간(프리/플랍) ms | 2초 내(프리/플랍) |
| --- | --- | --- | --- | --- | --- |
| 1배 | 2인 | 253 → 118 | 96 → 55 | 8.3 / 8.0 | 가능 / 가능 |
| 1배 | 6인 | 612 → 310 | 176 → 96 | 8.2 / 8.1 | 가능 / 가능 |
| 1배 | 10인 | 973 → 488 | 185 → 91 | 8.5 / 8.1 | 가능 / 가능 |
| 4배 | 2인 | 1727 → 699 | 774 → 321 | 8.8 / 8.6 | 가능 / 가능 |
| 4배 | 6인 | 4657 → 2233 | 1610 → 685 | 9.3 / 9.0 | 초과 / 가능 |
| 4배 | 10인 | 7135 → 3898 | 1559 → 690 | 11.6 / 9.0 | 초과 / 가능 |
| 6배 | 2인 | 2826 → 1417 | 1682 → 833 | 9.7 / 13.1 | 가능 / 가능 |
| 6배 | 6인 | 7557 → 3903 | 2289 → 1285 | 9.8 / 10.0 | 초과 / 가능 |
| 6배 | 10인 | 11275 → 7752 | 2916 → 1870 | 11.0 / 12.6 | 초과 / 가능 |

개선본 최대 동기 구간은 전체 사례에서 13.1ms였다. 실행 중 16ms 타이머로 버튼 클릭·텍스트 갱신을 계속 처리했고 rAF도 기록했다. headless/OS 스케줄링 변동이 있어 개별 수치는 벤치마크 샘플이며 하드 실시간 상한이 아니다. 낮은 CPU 성능에서 프리플랍 전체 완료가 늦더라도 계산 결과를 기다리도록 서버/카드 시간을 바꾸지 않는다.

실제 기본값과 같은 2,000ms 타이머에 공개 보드를 갱신하고 이전 입력 계산을 취소하는 별도 10인 사례:

| CPU 제한 | 계산 종료까지 | 결과 | 2초 공개 타이머 지연 |
| --- | --- | --- | --- |
| 1배 | 457.7ms | 완료 | +9.7ms |
| 4배 | 2019.4ms | 취소 | +16.9ms |
| 6배 | 2019.1ms | 취소 | +14.1ms |

카드 갱신은 계산의 전체 완료를 기다리지 않았다. 전체 시간과 별도 취소 사례는 시드/실행 편차가 있어 4배 경계 사례의 완료 여부가 다를 수 있다. 기존 4인 실제 앱 E2E에서도 공개 상태→카드 공개 및 서버 액션→broadcast 지연 기준, 늦은 액션음 0을 검증했다. 고속 7장 평가기 필요성/기대 효과는 decisions 최신 절에 기록했으며 구현하지 않았다.

실패 이력: 첫 추가 E2E의 폴드 숨김 검사는 WebSocket 요청 전송 직후 서버 반영 전에 DOM을 검사해 실패했다. 서버의 folded 확인 및 DOM 숨김까지 기다린 뒤 같은 조건으로 25/25 통과했다. 초기 성능 측정의 일부 rAF 비활성 구간은 각 사례를 foreground/프레임 시작에 맞춘 실행기로 보완했다. 기존 Node MODULE_TYPELESS_PACKAGE_JSON 경고는 테스트 TS 로딩 안내이며 실패가 아니다. 최종 재측정 전 CPU 4배 카드 공개 타이머 지연이 150ms 미만 조건을 초과해 실패했다. MessageChannel 연속 작업을 최대 3회로 제한하고 네 번째는 timer로 양보하도록 보완했다. 같은 150ms 조건을 유지한 최종 측정에서 1/4/6배 공개 지연은 9.7/16.9/14.1ms로 통과했다. 실패 로그도 보존했다. 최대 동기 구간은 목표 약 8~12ms를 일부 초과할 수 있으며 위 측정값을 기준으로 판단한다. 최종 실패 0.

로그/증거: .qa-web/ft010-final-{types,server,mobile,compare,benchmark,information-e2e,betting-e2e,capacity-e2e,seat-e2e,table-ux-e2e,game-e2e}.log, .qa-web/ft010-{compare,benchmark}/report.json, 기존 각 E2E report.json/캡처. Git 제외.

미검증: 실기기 Android/iOS 네이티브 및 native 번들, 실제 Safari/PWA·저성능 휴대폰·다중 기기 동시 계산, 실네트워크·실사용 저장본·배포·오디오 실청취. CPU 제한은 Windows Chrome 합성 조건이다. 런아웃/리버 째기/다음 핸드 서버 시계 연동은 FT-TEST-013, 좌석 높이·스크롤은 FT-UI-008, 홀수 칩은 FT-RULE-001로 이관했다. 자동화 필수 검증은 모두 실행했으며 승인된 보완 범위에 미해결 P0/P1 없음. 단일 커밋 대상, push·배포·DB 변경·실사용 접근·5단계 없음.

## 2026-11-28 FT-FEAT-011 5단계 자체 검증 (Claude Code)

환경: 사용자 PC(Windows)의 Claude 데스크톱 Linux VM(Ubuntu 22.04), **Node 22.23.5**(프로젝트 요구 Node 24 아님), feature/seat-management / 기준 `8cb9dfa` + 5단계 변경. VM은 Windows `node_modules`의 workspace 정션(`@boardgame/*`)을 읽지 못해, VM 안 `~/ft/repo`에 추적·신규 파일 사본을 만들고 `node_modules`는 실제 저장소 항목에 심볼릭 링크, `@boardgame/*`만 사본으로 다시 연결했다(외부 전송 없음, 의존성·Node 요구사항 변경 없음). 실행 직후 실제 저장소와 사본의 모든 추적·신규 파일 SHA-256이 일치함을 확인했다.

| 검사 | 결과 |
| --- | --- |
| `tsc --noEmit` (shared / server / mobile) | 0 / 0 / 0 |
| 서버 `node --test test/*.test.ts` | 377/377 (기존 357 + `social` 17 + `social-client` 3) |
| 모바일 `node --test test/*.test.cjs` | 126/126 (기존 120 + `social-ui` 6) |
| 신규 서버 시간 테스트 반복 | `social`·`social-client` 3회 연속 통과 |

실패 이력: 1차 전체 실행에서 기존 `multiplayer.test.ts` "new login replaces only its own account…"가 간헐 실패(단독 6회 중 4회)했다. 원인은 5단계 클라이언트가 `joined` 직후 보내던 `chatHistory` 요청이 계정 교체 중의 인증 검사에 걸려 멤버십을 끊은 것(신규 코드의 회귀). 서버가 `joined` 직후 최신 페이지를 직접 보내도록 바꿔 클라이언트의 추가 요청을 없앴다. 기존 테스트 조건은 바꾸지 않았고, 수정 후 단독 6/6, 관련 파일(multiplayer·mobile-client·reconnect-turn) 3회 연속, 전체 377/377 통과.

신규 테스트가 다루는 필수 검증(지시문 9절):
- 채팅: 100개 초과(130개) 유지·30개 페이지·처음 메시지까지 역순 페이지, 중간 입장·재접속 페이지 조회, 관전자 채팅, 다른 방 격리, 초당 2회 제한(연결 유지), 핸드 종료 후 유지, 새 경기 준비 시 새 세션·방 삭제 시 정리, 서버 재시작 후 빈 세션, 발신자 위조 무시, 제어/양방향 문자 제거, HTML 문자열은 텍스트 그대로, 체크포인트 미저장, 실제 RoomClient의 페이지 병합·전송 제한·세션 교체.
- 이모티콘: 일반 표시와 좌석 번호, 상대 지정형(보낸/받는 좌석), 모든 클라이언트 같은 이벤트 ID, 공통 3초 쿨타임, 관전자 발신·자기 자신·관전자 대상·없는 대상·일어선 대상 거절, 재접속 시 재생 없음, 게임 상태·체크포인트 무변화, 클라이언트 중복 제거·쿨타임.
- 래빗 헌팅: 정산 전 거절, 리버 종료 핸드 거절, 실제 덱 순서(번 포함) 카드, 요청자에게만 전송(다른 클라이언트 메시지에 카드 없음), 보드·덱·지급·복기 불변, 최초 요청 5→8초(축척 400→900ms) 1회 연장, 동시 요청 1회 연장, 기본 시간 이후 추가 요청 처리, 다음 핸드 1회만 시작, 이전 핸드 지연 요청 거절, 다음 핸드 미예약 시 마감, 다음 핸드에서 클라이언트 래빗 상태 초기화.
- 카드 공개: 두 번째 카드만·이어서 첫 번째(두 장) 공개, 승자(무쇼다운)·폴드 플레이어 공개, 미공개 카드가 다른 클라이언트·리뷰 데이터에 없음, 정산 전·중복·관전자·잘못된 인덱스·이전 핸드 요청 거절, 클라이언트 카드 값 무시, 대기 시간 미연장, 복기 반영, 다음 핸드 초기화, 쇼다운 공개 카드 재공개 불가.
- 복기: 구조화 액션(금액·당시 스택·팟·콜 금액)·블라인드·시작 스택, 시간 초과·퇴장 표시, 올인 기록, 옛 리뷰·체크포인트 복구(없는 값은 비움), 포지션(2/3/6/10인), 스트리트 묶음, 옛 텍스트 표시, 최종 족보, 팟 표시, 이전/다음 탐색, BB 단위, 비공개 카드 뒷면.

### Codex에게 위임한 검증 (미실행 = 미검증)

Windows Node 24에서 다음을 실행한다(모두 127.0.0.1·메모리 로비·테스트 토큰, 원격 접근 없음):

```
npm.cmd run typecheck
npm.cmd test
npm.cmd run test --workspace=@boardgame/mobile
node scripts/test-social-e2e.cjs        # 신규: 채팅·이모티콘·래빗·카드 공개·복기 (Claude 작성, 미실행)
node scripts/test-information-e2e.cjs
node scripts/test-betting-e2e.cjs
node scripts/test-capacity-e2e.cjs      # 10인 착석 + 관전 포함 최대 20인
node scripts/test-seat-e2e.cjs
node scripts/test-table-ux-e2e.cjs
node scripts/test-game-e2e.cjs          # 4인 연속 7핸드
node scripts/test-input-browser.cjs     # 모바일 뷰포트·키보드 레이아웃
```

`test-social-e2e.cjs`는 작성자가 실행하지 못했다. 선택자·대기 조건이 실제 화면과 다르면 조건을 약화하지 말고 실패 원인을 기록한 뒤 수정한다. 결과는 `.qa-web/social-e2e/report.json`과 화면 캡처.

미검증: 위 전부, Node 24 동작, 실제 브라우저 렌더링(이모지 글꼴, 이동 애니메이션, 카드 뒤집기), 모바일 실제 키보드에서 테이블이 밀리지 않는지, 실기기 Android/iOS, 다중 기기·실네트워크, 실사용 저장본·배포.

## 2026-11-28 FT-FEAT-011 독립 검증 후 보완 자체 검증 (Claude Code)

환경은 직전 절과 같다(사용자 PC Linux VM, **Node 22.23.5**, VM 안 테스트 사본, 실제 저장소와 396개 파일 해시 일치). Codex의 외부 검증 파일(`C:\Users\jwseo\Documents\ChatGPT\앱\ft011-*`)은 폴더 접근 요청이 자동 분류기에서 거부되어 읽지 못했고, 보고서의 재현 조건으로 회귀 테스트를 새로 만들었다.

| 검사 | 결과 |
| --- | --- |
| tsc shared / server / mobile | 0 / 0 / 0 |
| 서버 전체 | 392/392 (직전 377 + `rabbit-timer` 4 + `social-client` 6 + `review-transport` 5). VM 호출 시간 제한 때문에 파일을 2~3묶음으로 나눠 실행, 2회 반복 통과 |
| 모바일 전체 | 129/129 (직전 126 + 지연 복기 패널·공개 출처·채팅 패널 크기 3) |

구 코드로 회귀 확인: `9c32875`의 `lobby.ts`를 사본에 넣으면 `rabbit-timer` 4개 중 3개(Codex 재현 포함)가, `RoomClient.ts`를 넣으면 채팅 누락 31·120개와 seq1 보유 캐시 경우가 실패했다. 수정본은 모두 통과.

실패 이력: 1차 서버 전체 실행에서 기존 `lobby.test.ts` "countdown retains its server deadline across disconnect and overdue reconnect"가 실패했다. 확정 시각이 지난 뒤에도 "지금 + 5초"를 적용한 첫 수정 때문이었다. 확정 시각 이후에는 기존 정책을 그대로 따르도록 고쳤고 기존 테스트 조건은 바꾸지 않았다.

### 복기 전송량 (실측, `review-transport.test.ts`)

loopback 실제 lobby/WebSocket에 리뷰 10개(무작위 check/call/raise 핸드를 현재 멤버 ID로 생성, Codex와 같은 방식이지만 같은 표본은 아님)를 넣은 체크포인트를 복구하고, 수신자가 받은 WebSocket payload 바이트를 더했다(framing 제외).

| 착석/수신 | 일반 액션 1회 방 전체 (기존 → 지연 복기) | 리뷰 0개 기준 (기존 / 지연) | 방장 1명 | 핸드 종료~다음 핸드 방 전체 | 패널 첫 조회 / 같은 핸드 재조회 |
| --- | --- | --- | --- | --- | --- |
| 4/4 | 273,736 → 17,719 | 13,503 / 13,517 | 68,431 → 4,433 | 1,083,140 → 73,072 | 3,353 / 93 |
| 6/6 | 557,488 → 31,618 | 25,290 / 25,317 | 92,813 → 5,177 | 3,324,567 → 193,287 | 4,241 / 93 |
| 10/10 | 1,605,854 → 69,501 | 58,963 / 59,002 | 160,500 → 6,857 | 15,942,509 → 697,084 | 6,017 / 94 |
| 10/20 | 3,242,508 → 174,802 | 153,722 / 153,800 | 162,129 → 8,697 | 32,192,020 → 1,752,263 | 6,017 / 94 |

리뷰 10개가 있어도 지연 방식의 일반 액션 전송량은 리뷰 0개보다 수신자당 약 1KB(색인)만 많다. 즉 리뷰 상세 크기에 비례하지 않는다. Codex의 10/20 측정(3,192,374 B)과 기존 방식 수치가 같은 규모다. 카드 공개 뒤 갱신은 그 핸드 하나만 다시 받는다(`client cache` 테스트에서 요청 2회 확인).

### Codex 최종 검증 명령 (Windows Node 24, 미실행 = 미검증)

```
npm.cmd run typecheck
npm.cmd test
npm.cmd run test --workspace=@boardgame/mobile
node scripts/test-social-e2e.cjs     # 보강: 실제 5/8초, 원문 WS 프레임, 가로 키보드 채팅, 콘솔 오류
node scripts/test-input-browser.cjs  # 5번째 설정 입력 추가
node scripts/test-information-e2e.cjs
node scripts/test-betting-e2e.cjs
node scripts/test-capacity-e2e.cjs
node scripts/test-seat-e2e.cjs
node scripts/test-table-ux-e2e.cjs
node scripts/test-game-e2e.cjs
```

추가 확인 요청: Codex 독립 테스트(`ft011-independent.test.mjs`, `ft011-wire.mjs`, `ft011-benchmark.cjs`)를 수정본에 다시 실행. 새 클라이언트와 `8cb9dfa`/`9c32875` 서버의 혼합 조합, 구 클라이언트와 새 서버의 조합. 가로 키보드에서 채팅 패널의 실제 모습(PNG).

미검증: 위 전부, Node 24, 실제 브라우저 렌더링·키보드, 실기기, 실사용 저장본·배포.


## 2026-11-29 FT-FEAT-011 최종 독립 재검증 (Codex)

2026-11-29 Codex 최종 독립 재검증: HEAD `5adf453`, Windows Node 24.19.0. 타입 0·서버 392/392·모바일 129/129·필수 E2E 전부 통과(social 도구 shim 수정 후 42). A/B/C 해결 확인, D 구 공개/옛 체크포인트 출처 잔여(FT-BUG-015), E 응답 유실 후 복기 로딩 고착 신규(FT-BUG-016)로 **최종 완료 보류**. 10석20인·리뷰10개 액션 3,192,375→174,351B(94.5% 감소). 제품 수정·커밋·push·배포·실사용 접근 없음. 6단계 미착수. [상세 수치·실패·재현 명령](ft-feat-011-final-review.txt).

- Windows Node v24.19.0: npm.cmd run typecheck(3 workspace) PASS, npm.cmd test 392/392, npm.cmd run test --workspace=@boardgame/mobile 129/129.
- scripts/test-social-e2e.cjs: 원본 shim 오류 실패 → 도구만 수정 후42/42; test-input-browser.cjs PASS; information25, betting30, capacity26, seat29, table-ux43, game4인7핸드/결과16/16 PASS. social/game pageErrors0, favicon404 및 웹 native-driver fallback 경고 별도 기록.
- 작업공간 ft011-final-independent.test.mjs 4/4, 기존 boundary2/2, 실제 구/신 RoomClient/lobby 혼합6/6 PASS. ft011-final-extra.test.mjs는3/5(공개 출처2건 실패), ft011-final-review-reconnect.cjs는 실제 응답 유실+소켓 종료 후 로딩 고착 실패. 전체 회귀 PASS로 이 추가 실패를 숨기지 않음.
- 실측 WS 4/4·6/6·10/10·10/20, 리뷰0/10, 일반 액션/종료→다음/상세/조건부 재조회. 리뷰10개 액션92.2~95.6% 감소. 성공 캐시 재열기는0요청, raw knownRevision은93~94B 응답. 구 클라이언트는 기존 full detail 유지.
- 이전 독립 도구 원본 보존. 페이지 복구를 끝낸 뒤 기존 전체 메시지 assertion 유지한 사본으로 재검증. social 조건 삭제 없음.
- 캡처: 작업공간 ft011-chat-844-keyboard.png(이전) / ft011-final-chat-844-keyboard.png(현재), panel y-77/h280→y12/h191. 390px 세로도 유지. 실기기·운영·전체 구버전 브라우저 UI 매트릭스·저속 CPU 렌더 프로파일 미검증.

## 2026-11-29 FT-FEAT-011 잔여 P2 보완 자체 검증 (Claude Code)

환경: 사용자 PC Linux VM, **Node 22.23.5**, VM 안 테스트 사본(실제 저장소와 399개 파일 해시 일치). Codex의 미커밋 문서와 social E2E shim 수정은 보존했다.

| 검사 | 결과 |
| --- | --- |
| tsc shared / server / mobile | 0 / 0 / 0 |
| 서버 전체 | 405/405 (직전 392 + `reveal-source` 6 + `review-recovery` 7). VM 호출 시간 제한 때문에 3묶음(97·158·150)으로 실행, 2회 반복 통과 |
| 모바일 전체 | 130/130 (직전 129 + 패널 복구 1) |

- `reveal-source.test.ts`(FT-BUG-015): legacy `revealCards`의 자발 공개 기록과 쇼다운 승자 구분, 한 장 공개 후 legacy 전체 공개(혼합), 올인 노출은 자발 공개 아님, 옛 정산 핸드 체크포인트 복원 시 unknown 유지와 복원 뒤 새 공개는 정확히 기록, 옛 미정산 핸드는 known, 서버를 통한 구 클라이언트 요청·저장 리뷰·재시작 후 상세 응답, 정산 불변. `5adf453`의 `hand.ts`를 사본에 넣으면 6개 중 5개 실패(올인 1개는 원래도 통과).
- `review-recovery.test.ts`(FT-BUG-016, 실제 lobby와 실제 RoomClient, 첫 응답을 버리고 소켓 종료): 최초 요청 유실 후 복구(재요청 1회, 그 뒤 유효 캐시는 요청 없음), 재접속 중 revision 변경, 유실 후 패널 닫기 → 재접속 때 요청 없음 → 다시 열면 조회, 반복 끊김(재접속마다 1회만), 재접속 중 다른 핸드 선택, 응답 없음 → 타임아웃·실패 상태·재조회·늦은 응답 무시, 게임 세션 변경과 방 이동 시 무효화. `5adf453`의 `RoomClient.ts`를 사본에 넣으면 7개 모두 실패.
- 기존 복기 캐시·정보 유출 테스트(`review-transport`, `social`, `social-client`)는 변경 없이 통과.

### Codex 최종 확인 명령 (Windows Node 24, 미실행 = 미검증)

```
npm.cmd run typecheck
npm.cmd test
npm.cmd run test --workspace=@boardgame/mobile
node scripts/test-social-e2e.cjs
node --experimental-strip-types --test "C:\Users\jwseo\Documents\ChatGPT\앱\ft011-final-extra.test.mjs"
node "C:\Users\jwseo\Documents\ChatGPT\앱\ft011-final-review-reconnect.cjs"
```

미검증: Windows Node 24, 실제 브라우저의 복기 복구(Codex 재현 스크립트), 혼합 버전 조합, 실기기.


## 2026-11-29 FT-FEAT-011 최종 집중 검증 (Codex, 15b3e83)

2026-11-29 Codex 집중 검증 (`15b3e83` 대 `5adf453`): FT-BUG-015 해결 확인. FT-BUG-016 최초 응답 유실·재접속은 해결됐지만, 캐시가 있는 핸드의 갱신 응답 유실 시 타임아웃 후 ↻가 나타나지 않는 P2 잔여 결함으로 5단계 완료 보류. Windows Node 24.19.0 타입0·서버405/405·모바일130/130·social42·information25·기존 독립5/5·기존 브라우저 재접속42 PASS. 제품 수정 없음, 6단계 미착수. [최신 근거](ft-feat-011-final-review.txt).
- 타입3workspace PASS, 서버405/405·모바일130/130·Social42·Information25·기존 독립 extra5/5·기존 브라우저 재접속42 PASS. 구/신 공개 요청 실제 소스4조합 PASS. 광범위 기존 E2E는 반복하지 않음.
- 추가 명령: node scripts/test-review-focus-browser.cjs (저장소 루트, 로컬 fake auth/실제useRoom). 결과11/12, exit1: stale 캐시 갱신 응답 유실→8초→↻ 없음. 계정 변경/타이머 격리·기본 timeout/초기 retry·캐시0요청 PASS. .qa-web/review-focus/report.json 및 stale-review-timeout.png. 기존 assertion 약화 없음.
- 10석20인·리뷰10개 WS CALL1회 3,192,374→174,355B(94.5% 감소), 종료→다음6,000,651→382,455B(93.6%). 새 상태 상세0/비요청 상세 수신0. 작업공간 ft011-close-wire.json.
- logs: 작업공간 ft011-close-{types,server,mobile,social,information,extra,reconnect,compat,browser-confirm,wire}.log. 실기기 등9단계 이월, FT-UI-008 UI 단계 이월. 신규 잔여 기능 결함은5단계에서 보완 필요.

## 2026-11-29 FT-BUG-016 마지막 잔여 자체 검증 (Claude Code)

기준 `53f7496`(제품 코드 `15b3e83`). VM Node 22.23.5, 저장소 밖 사본(해시 400개 일치).

| 항목 | 결과 |
| --- | --- |
| tsc (shared·server·mobile) | 0 |
| 서버 전체 | 412/412 (직전 405 + `review-recovery` 7). 3묶음(97·158·157) |
| 모바일 전체 | 131/131 (직전 130 + 패널 1) |

- `review-recovery.test.ts` 추가 7개(실제 lobby·RoomClient, `commandTimeoutMs` 300): 캐시 후 갱신 성공, 갱신 응답 유실 → 타임아웃 → 기존 복기 유지·실패 상태·자동 반복 없음 → 재시도 중에도 실패 유지 → 최신(공개 카드·SHOW) 반영, 재시도 중 revision 재변경(앞선 응답은 실패를 지우지 않고 최신 응답이 지움, 응답 보류 훅), 실패 후 패널 닫고 다시 열기, 갱신 중 연결 끊김 → 재접속 1회 재요청, 실패 후 재접속 재시도도 유실 → 실패 유지 → 다음 재접속에 성공, 유효 캐시 다시 열기 요청 0. 최초 조회 성공·실패는 기존 1·6번 테스트.
- `social-ui.test.cjs` 추가 1개: 캐시가 있는 상태에서 갱신 중엔 기존 복기만, 실패면 ↻ + 기존 복기(새 SHOW 없음), 자동 요청 없음, ↻ 탭 1회 요청, 성공 후 ↻ 사라지고 SHOW·공개 카드 표시.
- 구 코드 대조: `53f7496`의 `RoomClient.ts` → 새 서버 테스트 4개 실패(9·10·11·13), `HandReview.tsx` → 새 패널 테스트 실패. 수정 후 모두 통과.
- Codex 재현(`scripts/test-review-focus-browser.cjs`의 stale 캐시 갱신 timeout → ↻)과 같은 조건을 위 단위 테스트로 옮겼다. 브라우저 실행은 하지 않았다.

미검증: Windows Node 24, `node scripts/test-review-focus-browser.cjs`, Codex 작업공간 `ft011-close-browser.cjs`(접근 불가), 혼합 버전, 실기기.

## 2026-11-29 FT-BUG-016 P3 이전 요청 거절 자체 검증 (Claude Code)

기준 `badd649`. VM Node 22.23.5, 저장소 밖 사본(해시 400개 일치).

| 항목 | 결과 |
| --- | --- |
| tsc (shared·server·mobile) | 0 |
| 서버 전체 | 416/416 (직전 412 + `review-recovery` 4). 3묶음(97·158·161) |
| 모바일 전체 | 131/131 (변경 없음) |

- `review-recovery.test.ts` 추가 4개(실제 lobby·RoomClient, `nextHandMs` 150, 요청 송신 보류 훅 `holdRequest`): 복기 10개 누적 → 가장 오래된 핸드 조회(요청 지연) → 최신 핸드로 이동 → 11번째 핸드 정산으로 오래된 복기 제거 → 지연된 요청의 not_found 수신 시 ① 최신 캐시 유지·실패 없음·재요청 없음 ② (이동하지 않은 경우) 보여 주는 핸드의 실제 거절은 실패로 표시 ③ 그 뒤 보여 주는 핸드의 실제 응답 유실은 8초 후 실패·↻로 로드 ④ 거절이 진행 중인 최신 핸드 요청을 끝내지 않음(요청 1회로 로드).
- 구 코드 대조: `badd649`의 `RoomClient.ts` → ①③④ 실패, ②는 양쪽 통과(기존 동작 보존 확인용).

Windows 최종 확인(사용자 직접 수행, 저장소 루트):

```
npm.cmd run typecheck
npm.cmd test
npm.cmd run test --workspace=@boardgame/mobile
node scripts/test-review-focus-browser.cjs
node scripts/test-social-e2e.cjs
```

예상: 타입 0, 서버 416/416, 모바일 131/131, 집중 브라우저 12/12, social 42/42. 미검증: Windows Node 24, 브라우저 전체, 혼합 버전, 실기기.

## 2026-11-29 FT-FEAT-011 5단계 최종 완료 (사용자 Windows 검증)

사용자가 Windows Node 24.19.0에서 HEAD `9da134b`를 직접 검증했다(2026-11-29 03:03 KST 보고).

| 항목 | 결과 |
| --- | --- |
| TypeScript (shared·server·mobile) | 오류 0 |
| 서버 전체 (`npm.cmd test`) | 416/416 PASS |
| 모바일 전체 | 131/131 PASS |
| `node scripts/test-review-focus-browser.cjs` | 12/12 PASS |
| `node scripts/test-social-e2e.cjs` | 42/42 PASS |
| 브라우저 오류 | 0건 |

- 판정: 5단계(FT-FEAT-011) 완료. 전체 성능 벤치마크는 전송 구조 변경이 없어 반복하지 않았다(직전 10석20인·리뷰10개 일반 액션 약 174KB 유지).
- 9단계(FT-TEST-013) 이월: FT-UI-008, Android/iOS 실기기, 장시간 멀티플레이·부하, 최종 버전 혼합 호환성, 복기 요청의 예외적 응답 순서 불일치 가능성.


## 2026-11-29 6-1단계 Table Mate 리브랜딩 (Codex)

Windows Node 24.19.0, Chrome 157.0.8103.80, feature/seat-management, `7dbe96f` + 리브랜딩 작업본. 타입0, 서버416/416, 모바일131/131, Expo 웹 export·PWA·Pages 정적 검사, input·seat29·UX43·game4인7핸드·social42·review12·betting30·capacity26·information25 모두 PASS. 모바일 첫 실행5건 실패는 새 브랜드 import를 차단한 FriendsScreen 단위 하네스에 실제 상수 모듈 로딩을 추가해 해결(기존 assertion 유지). 실행 명령·근거·미검증은 [보고서](table-mate-rebranding.md).


## 2026-11-29 6-2 공통 디자인 시스템 (Codex)

Windows Node24.19.0·Chrome157, f037ec0+작업본. 타입0·서버416/416·모바일131/131·웹/PWA·input·seat29·UX43·betting30·신규 `node scripts/test-design-system.cjs` 28/28 PASS. 신규 스크립트는 loopback 갤러리, 외부 요청 차단, `.qa-web/design-system`에 상태/반응형/모달/확대 캡처와 report.json 저장. 최초 서버415/416 및 하네스/접근성/확대 보완 내역, 실행 명령과 미검증 범위는 [보고서](table-mate-design-system.md). 실기기/원격 배포 검증 아님.

## 2026-11-30 FT-UI-021 카드·칩 게임 적용 (Claude Code)

| 명령 | 결과 (Windows Node 24.19.0) |
| --- | --- |
| `node scripts/test-ingame-card-chip.cjs after --expect-new` (신규) | 126장(2~10인 × 6개 폭 + 엣지 상황), 문제 1장(변경 전부터 있던 것), 기능 확인 5/5 |
| `node scripts/test-card-chip-preview.cjs` | 62/62 |
| `node scripts/capture-ingame.cjs .qa-web/ingame-after` | 43장, 레이아웃 문제 0 |
| 타입 · 서버 단위 · 모바일 단위 | 0 · 416/416 · 138/138 |
| 기존 E2E | input·game·seat 통과, betting 30, capacity 26, table-ux 43, information 25, social 42, review-focus 통과 |
| `test-design-system` · `test-p2-browser` | 실패. HEAD 소스에서도 재현(FT-BUG-019·FT-BUG-020) |

엣지 하네스는 `--serve`로 실행해 http://127.0.0.1:4175/?seats=10&scenario=bets 를 열 수 있다(scenario: bets|sidepot|runout|showdown|rabbit). 상세는 [디자인 시스템 6-3-2](table-mate-design-system.md).

### FT-UI-021 Codex 독립 검증 (2026-11-30)

| 항목 | 결과 |
| --- | --- |
| 신규 치명적 문제 · 카드 적용 누락 · 칩 금액 오류 | 없음 |
| 서버 · 프로토콜 · 게임 로직 변경 | 없음 |
| 타입 검사 · 모바일 단위 | 0 · 138/138 |
| `node scripts/test-ingame-card-chip.cjs` | 126장 중 겹침 1장(기존 320×568 6인 사이드팟, 종료 코드 1), 기능 확인 5/5 |
| 나머지 E2E · 전체 스크린샷 검토 | Codex 사용량 제한으로 생략. 해당 범위는 위 Claude Code 실행 결과만 있음 |

판정: 로컬 검증 범위 완료(FT-UI-021 VERIFIED). 실기기·설치형 PWA는 9단계 FT-TEST-013, 남은 겹침은 FT-UI-016, FT-BUG-019·020은 기존 결함으로 유지한다.

## 2026-12-01 FT-UI-012 기능성 아이콘 인게임 적용 (Claude Code)

| 명령 | 결과 (Windows Node 24.19.0) |
| --- | --- |
| `npm run typecheck` · 모바일 단위 | 0 · 159/159 |
| `node scripts/test-icon-preview.cjs` (6-4-2 신규) | 46/46 |
| `node scripts/test-ingame-icons.cjs after` (신규) | 115/115 |
| `node scripts/test-ingame-card-chip.cjs after-icons --expect-new` | 126장 중 2장(320px 9·10인 베팅, 변경 전과 같음), 기능 5/5 |
| `CAPTURE_ONLY=1 node scripts/capture-ingame.cjs .qa-web/ingame-after-icons` | 43장, 문제 0 |
| E2E table-ux · social · seat · game · review-focus · input · betting · capacity | 43 · 42 · 통과 · 통과 · 통과 · 통과 · 30 · 26 |

## 6-5-1 공통 버튼 디자인 개편 (FT-UI-031, 2026-12-02)

Claude Code · Windows Node 24.19.0 · Chrome headless · 로컬만(127.0.0.1, 배포 없음). 중간에 PC 재부팅이 있었고, 재부팅 뒤 변경 파일 41개가 온전한지(`git diff --check`, 타입·단위 테스트) 확인하고 실패하던 브라우저 검사를 다시 돌렸다.

| 명령 | 결과 |
| --- | --- |
| `npm run typecheck` · `npm test`(서버) · `npm run test --workspace=@boardgame/mobile` | 0 · 428/428 · 178/178 |
| `npm run export:web --workspace=@boardgame/mobile` · `node scripts/check-web-release.cjs apps/mobile/dist` | 통과 · 통과(로컬 빌드만) |
| `node scripts/test-unified-buttons.cjs before` / `after` / `compare`(신규) | 각 39장, 검사 실패 0. 320·360·390·1440에서 테이블·좌석·내 패널·보드·팟·푸터·액션 버튼·헤더·리본·토글 위치·크기가 HEAD와 **완전히 같음**(12개 비교 0 차이). 누름 시 폴드 상자 변화 0·어두운 막만·액션 전송 없음, 거절·승인 동작, 폴드 후 예약 버튼 3개 비활성, 버튼 면 전부 `flat`, 반경 5px |
| `test-menu-approval` · `test-ingame-icons` · `test-raise-ingame` · `test-ingame-ux` · `test-ingame-card-chip` | 53/53 · 115/115 · 93/93 · 128/128 · 통과 |
| `test-seat-e2e` · `test-social-e2e` · `test-game-e2e` · `test-table-ux-e2e` · `test-capacity-e2e` · `test-betting-e2e` · `test-input-browser` | 모두 통과(social 65) |
| `test-design-system` · `test-raise-panel-preview` · `test-icon-preview` · `test-card-chip-preview` · `test-card-reveal-preview` | 48/48 · 130/130 · 46/46 · 통과 · 36/36(첫 실행 1280 예약 취소 1건은 재실행에서 통과, 타이밍) |
| `test-p2-browser` | 844×390만 실패: 알려진 FT-BUG-024(6-4와 같음). 1366·1920·375·390·430 통과 |

- 승인된 새 디자인에 맞춰 바꾼 검사(삭제·무력화 없음): 토큰 색(`action-finish`·`function-icons` 단위, `test-raise-panel-preview` SPEC·잉크·올인 색, `test-icon-preview` 위험 기호 색), 마감 판별(`test-raise-ingame` v2→flat, `test-design-system` 초점 링·마감 층·기준 색), 버튼 이름(`test-p2-browser` "취소 ✕"→"취소"), 설명 문구(`test-menu-approval`). `test-icon-preview`의 "누르면 1px 내려감"은 6-4-5부터 이동 0 정책이라 이미 맞지 않던 검사였고 "이동 0 + 어두운 막"으로 고쳤다.
- 단위 테스트 하네스: 디자인 모듈 간 새 의존(`GemSurface`·`actionFinish`)과 `TableButton`·`GemSurface` 스텁 추가, 함수 컴포넌트를 펼쳐 보는 walker(웹 확인 창·사운드 설정).
- 실제 App 전 화면 재촬영(모바일 103·PC 32, `.qa-web/ui-651-after/`)과 이전/이후 비교 모음 3장(`overview/compare-0*.png`). 이 촬영은 "새 경기 준비" 확인의 최종 버튼을 루비로 바꾸기 전이라 촬영 094는 녹색이다(코드는 루비).
- 미검증: 실기기(iOS Safari·Android·설치형 PWA), 네이티브 `Alert` 모양(OS가 그림), 스크린리더 실제 낭독, 고대비 모드.

### 6-5-1 정리 검증 (2026-12-03, 사용자 최종 승인 후 미사용 코드 정리)

정리 범위는 [디자인 시스템 6-5-1](table-mate-design-system.md#6-5-1-공통-버튼-디자인-개편-ft-ui-031) "정리 완료". 서버 무변경이라 서버 전체 테스트는 다시 돌리지 않았다(직전 428/428).

| 명령 | 결과 |
| --- | --- |
| `git diff --check` · `npm run typecheck` · `tsc --noEmit --noUnusedLocals`(모바일) | 통과 · 0 · 0 |
| `npm run test --workspace=@boardgame/mobile` | 176/176 |
| `npm run export:web --workspace=@boardgame/mobile` · `node scripts/check-web-release.cjs apps/mobile/dist` | 통과 · 통과 |
| `test-unified-buttons.cjs after` + `compare`(정리 전 HEAD `bfbb8c6` 대비) | 레이아웃 12개 비교 차이 0, 검사 22/22 |
| `test-design-system` · `test-menu-approval` · `test-ingame-icons` · `test-icon-preview` · `test-raise-panel-preview` · `test-raise-ingame` | 48/48 · 53/53 · 115/115 · 46/46 · 128/128 · 93/93 |
| `test-ingame-ux` · `test-social-e2e` · `test-seat-e2e` · `test-input-browser` | 128/128 · 65 · 통과 · 통과 |
| `test-p2-browser` | 844×390만 실패(알려진 FT-BUG-024), 나머지 폭 통과 |

- 테스트 이관(삭제한 검사의 유효 범위 유지):
  - `table-seating` 메뉴 테스트는 금속 버튼 기준으로 바꿨다. 제목·비활성 규칙·처리기 검사는 그대로이고, 두 모양 비교 검사는 "하나의 모양: 이름·오프라인 비활성·처리기" 검사로 바꿨다.
  - `action-finish` 단위: 삭제된 `GEM_PRESSED`·v2 광택 검사 2건을 뺐다. 누름은 어두워지기만, 이동 값 없음, 절제된 빛 검사는 `BUTTON_FACE` 검사에 이미 있다. 결과 178 → 176.
  - `test-raise-panel-preview`: v1→v2 비교 절을 현재 면 절로 바꿨다. 토큰 색, 테두리 1개(샴페인·골드 위 크림·비활성 회색), 그라데이션 id 고유, 필터·애니메이션·광택 층 없음, 레이즈 글자색, 실제 배경 위 글자 대비 4.5 이상(휴대폰·PC)을 이관했다. v2 전용 볼록 빛 분포 검사는 디자인 자체가 없어져 뺐다. 130 → 128.
- 정리 중 첫 실행에서 레이즈 프리뷰의 새 테두리 검사가 비활성 버튼의 회색 테두리를 허용하지 않아 1건 실패했다. 검사의 허용 목록을 디자인대로 고쳐 128/128.

## 2026-12-02 6-4 마무리 검증 (Claude Code)

| 명령 | 결과 (Windows Node 24.19.0, Chrome) |
| --- | --- |
| `npm run typecheck` · `npm test` · `npm run test --workspace=@boardgame/mobile` | 0 · 서버 428/428 · 모바일 177/177(신규: 게임 바 BB 전송·단위 전환 정확성. 이관: RaiseSheet BB 표시·게이지 동기화·단위 전환) |
| `npm run export:web --workspace=@boardgame/mobile` · `check-web-release` · `checkPages` | 통과 · 통과 · 통과 (로컬 빌드만, 배포 없음) |
| `test-raise-ingame` · `test-ingame-card-chip` · `test-card-reveal-preview` | 93/93 · 126장 문제 0 · 36/36 |
| `test-social-e2e` · `test-table-ux-e2e` · `test-capacity-e2e` · `test-ingame-ux` | 65 · 43 · 26 · 128/128(가로 844×390·932×430 스크롤 접근 3건 추가) |
| `test-raise-panel-preview` · `test-card-chip-preview` (정리 영향) | 130/130(6-4-5 소스도 130) · 62/62 |
| `test-p2-browser` | 844×390에서 실패: 알려진 제약 FT-BUG-024(내 카드가 첫 화면 아래, 스크롤로 접근 가능). 나머지 폭 통과 |

- 서버 코드 변경 없음(서버 테스트는 지시대로 실행).
- 미검증: 실기기 전반(체크리스트 9절 "실기기·안정화 단계").

## 2026-12-02 6-4-6 인게임 최종 안정화 (Claude Code)

| 명령 | 결과 (Windows Node 24.19.0, Chrome) |
| --- | --- |
| `npm run typecheck` · `node --test apps/mobile/test/*.test.cjs` | 0 · 176/176. 신규·강화: `bet-placement` 팟·베팅 겹침 검사(2~10인 × 6화면, 큰 금액), 320px 9·10인 예외 제거(모든 좌석 배치), `betting-ui` 최초 1회 안내, `table-seating` 좌석 상태를 현재 패널 상태로 검사(구 `handPlayerStatus` 대체) |
| `node scripts/test-ingame-ux.cjs after-646` | 125/125. 추가: 터치 영역은 스크롤·잘림을 반영한 실제 터치 가능 영역으로 겹침 검사, 크기는 스크롤했을 때 기준. 레이즈 시트가 열린 상태에서 팟 알약 전체가 눌리는지 |
| `node scripts/test-ingame-card-chip.cjs` (2~10인 × 320/360/390/430/768/1440) | 126장 문제 0 (변경 전 `before-646`: 2장, 320px 9·10인 베팅 겹침) |
| `test-p2-browser` | 1366·1920·375·390·430 통과(FT-BUG-020 해결, 그 뒤에 가려 있던 복기 표시 오류도 해결). 844×390 가로 화면에서 실패: FT-BUG-024(내 홀카드가 스크롤 아래) |
| `menu-approval` · `table-ux` · `social` · `seat` · `game` · `capacity` · `betting` | 53/53 · 43 · 65 · 통과 · 통과 · 26 · 34 |
| `raise-ingame` · `review-focus` · `input-browser` · `information` · `card-reveal-preview` · `ingame-icons` · `player-panel-game` · `design-system` | 93/93 · 통과 · 통과 · 26 · 36/36 · 115/115 · 13/13 · 48/48 |

- p2-browser 진행 중 새로 드러난 것: (1) 픽스처가 같은 카드를 보드와 좌석에 동시에 줘 복기 족보 계산이 예외를 던지며 화면이 내려갔다. 화면 표시용 계산을 예외 없이 생략하도록 보호하고, 픽스처 카드를 겹치지 않게 고쳤다. (2) 844×390 가로 화면은 테이블이 스크롤되어 내 카드가 첫 화면 밖이다(FT-BUG-024, 검사 기준은 바꾸지 않음).
- 서버 코드 변경 없음.
- 미검증: 실기기(iOS·Android) 터치·색·막대 번짐, 네이티브 좌석 터치 2px 안쪽, 스크린리더 턴 알림, 기기 저장소의 최초 안내 기록(네이티브).

## 2026-12-02 6-4-5 터치 영역·중복 정리·승리 상태·동작 줄이기 (Claude Code)

| 명령 | 결과 (Windows Node 24.19.0, Chrome) |
| --- | --- |
| `npm run typecheck` · `node --test apps/mobile/test/*.test.cjs` | 0 · 175/175 (신규 `win-highlight.test.cjs` 7: 단일·보드 플레이·분할·동점 다른 5장·다른 보드 카드·강조 없음 조건, `TableButton` 역할·상태. `rebuy-panel` 방장 검사는 승인 영역(`ApprovalPanel`)으로 옮기고 칩 추가 패널에 승인 버튼이 없음을 추가 확인) |
| `node scripts/test-ingame-ux.cjs after` (신규) | 105/105 — 320/360/375/390/1440: 버튼 44px 미만 0, 누를 때 이동 0(헤더·액션·메뉴·시트), 메뉴·리뷰·채팅·사운드 열고 닫기 테이블 좌표 Δ0, 승리 단일·분할·사이드 팟, 다음 판 초기화, 동작 줄이기(실행 중 애니메이션 0) |
| `node scripts/test-ingame-ux.cjs before --src=.qa-web/head-src` (`38bfe45` 소스 + 현재 픽스처) | 비교용: 헤더 버튼 누를 때 1px 이동, 팟 상세 99×28, 칩 추가 시트 닫기 1px 이동, 초대 아이콘 2개, '★ … 승리' 표시 |
| `test-menu-approval` · `table-ux-e2e` · `social-e2e` · `seat-e2e` · `game-e2e` · `review-focus-browser` · `information-e2e` | 53/53 · 43 · 65 · 통과 · 통과 · 통과 · 25 |
| `card-reveal-preview` · `raise-ingame` · `ingame-icons` · `betting-e2e` · `capacity-e2e` · `input-browser` · `player-panel-game` | 36/36 · 93/93 · 115/115 · 31 · 26 · 통과 · 13/13 |
| `test-ingame-card-chip` · `test-p2-browser` | 기존 실패만: 320px 9·10인 베팅 겹침(FT-UI-025) · 쇼다운 미니 카드 겹침(FT-BUG-020) |

- `raise-ingame`은 처음에 320×568에서 3건 실패했다. 원인은 팟의 44px 터치 상자다. 이 투명 영역은 그려진 알약보다 8px 아래로 뻗어 레이즈 시트 밑에 들어간다. 그려진 팟 알약(`pot-pill`)은 가려지지 않는다(실측 위치·높이 30px 그대로). 검사가 팟을 그려진 알약 기준으로 재도록 고쳤고, 나머지 검사는 그대로다.
- 서버 코드 변경 없음. 전체 서버 테스트는 돌리지 않았다.
- 미검증: 실기기 터치감·색, 네이티브에서 늘어난 팟 터치 영역(부모 영역 밖), iOS·Android 동작 줄이기, 스크린리더 승자 알림.

## 2026-12-02 6-4-4 마무리 FT-UI-027 (Claude Code)

| 명령 | 결과 (Windows Node 24.19.0, Chrome) |
| --- | --- |
| `npm run typecheck` | 0 (mobile·server·shared) |
| `npm test` (서버 전체) | 428/428 (`card-visibility.test.ts` 10: 쇼다운 패배자 공개·숨기기·재공개·정산 불변 신규, 구 `revealCards` = 자발 공개라 숨김 가능으로 갱신, 방 단위 구·신 메시지 상호 호환 신규) |
| `npm run test --workspace=@boardgame/mobile` | 168/168 (`fold-reveal`에 쇼다운 패배자 터치·골드, 공개 버튼·문구 없음 추가. `rebuy-panel`·`seat-ux`·`table-seating`은 `ApprovalButtons` 계약 대역(`design-stubs.cjs approvalButtons`)으로 기존 승인·거절 호출 검사 유지) |
| `node scripts/test-menu-approval.cjs [label]` (신규, 320·360·390·1440) | after 53/53. before는 같은 검사로 이전 상태 기록(누를 때 1px 이동, 승인 버튼 보석 마감·처리 중 상태 없음) |
| `test-seat-e2e` · `test-social-e2e` · `test-table-ux-e2e` · `test-capacity-e2e` · `test-game-e2e` · `test-betting-e2e` · `test-raise-ingame` · `test-ingame-icons` · `test-review-focus-browser` · `test-card-reveal-preview` · `test-input-browser` | 통과 · 65/65 · 43/43 · 26/26 · 통과 · 31/31 · 93/93 · 115/115 · 통과 · 36/36 · 통과 |
| `node scripts/test-ingame-card-chip.cjs` | 126장 중 2장(320px 9·10인 베팅, 기존 잔여 FT-UI-025 동일), 기능 5/5 |

- 기존 테스트 변경: `reveal-source.test.ts`의 "구 체크포인트" 검사가 새 체크포인트에서 필드를 지워 옛 데이터를 흉내 냈는데, 이제 `revealCards`가 `revealed`에 넣지 않으므로 옛 버전이 실제로 저장하던 모양(`revealed`에 공개자 포함, `visible` 없음)으로 맞췄다. 검사 내용(출처 미상 유지·여전히 공개)은 그대로다. `card-visibility.test.ts`의 "구 패 공개는 숨길 수 없음"을 새 정책(숨길 수 있음)으로 바꿨다.
- 미검증: 실기기(iOS·Android) 메뉴·승인 버튼 터치감과 색, 처리 중 잠금의 실서버 지연 상황(브라우저 대역으로만 확인), 로비 화면의 승인 버튼 모양(같은 컴포넌트, 로비 배경에서 미캡처).

## 2026-12-01 FT-UI-026 카드 공개·숨기기·재공개 완성 (Claude Code)

서버·프로토콜 변경 포함(`setShownCards`, `cardVisibility`). 정책은 [완성 결정](decisions.md#2026-12-01--카드-공개숨기기재공개-서버-변경과-뒤집기-효과음-사용자-승인--ft-ui-026-완성).

| 명령 | 결과 (Windows Node 24.19.0, Chrome) |
| --- | --- |
| `npm run typecheck` | 0 (mobile·server·shared) |
| `npm test` (서버 전체, `apps/server`) | 426/426 (신규 `card-visibility.test.ts` 8, `audioScheduler` 1) |
| `cd apps/server && node --test test/card-visibility.test.ts` | 8/8 (신규: 폴드·무쇼다운 승자 공개·숨기기·재공개, 왼쪽·오른쪽 독립, 두 장 한 이벤트 = revision 1, 중복 무변경, 쇼다운 승자·올인·기존 패 공개 숨김 거절, 핸드 중 거절, 체크포인트 왕복·구 체크포인트 = 모두 공개, 방 프로토콜: 정산 전 `not_settled`, 관전자 `not_allowed`, 다른 플레이어 지정 불가, 숨긴 카드 미전송, 복기 이력 유지, 형식 오류 `INVALID_REQUEST`, 빠른 7연속 순서 적용, 재접속·새 관전자 현재 상태, 초당 제한 `rate`, 다음 핸드 `stale_hand`·초기화, 대기 시간 불변, 정산 결과 불변) |
| `node --test test/soundEvents.test.ts test/audioScheduler.test.ts` | 11/11 · 19/19 (갱신: 400ms 묶음 제거, 0ms 간격 두 터치 = 2회, 두 장 한 이벤트 = 1회, 숨기기·재공개 각 1회, 중복·이전 revision·복원·재접속 무음. 신규: `flip` 레인이 재생 중인 뒤집기를 멈추고 처음부터 재생, 다른 효과음 미중단, 같은 이벤트 1회, 음소거 시 없음) |
| `npm run test --workspace=@boardgame/mobile` | 168/168 (`fold-reveal.test.cjs` 3: 공개 카드 터치 = 숨기기 라벨·selected, 숨긴 폴드 카드 회색, 숨긴 승자 카드 일반 앞면, 이력만으로 앞면 미표시, 게임 공개와 자발 공개 구분) |
| `node scripts/test-social-e2e.cjs` (실서버 4브라우저) | 65/65 (신규: 예약 카드를 한 `setShownCards` 이벤트로 전송, 공개 카드 터치 → 숨기기 → 모든 화면에서 숨김·본인 회색 88%·상대 회색 뒷면, 다시 공개, 숨기기·재공개 = 카드 하나씩 두 이벤트, **다른 화면에서 숨기기·재공개 때 rotateY 회전 확인**, 숨기는 동안 다른 카드 미전송, 대기 시간 불변. 기존: 예약·취소·새로고침 복원, 핸드 중 미전송, 미예약 카드 미전달, 관전자) |
| `test-game-e2e` · `test-betting-e2e` · `test-capacity-e2e` · `test-table-ux-e2e` · `test-raise-ingame` · `test-review-focus-browser` · `test-seat-e2e` · `test-card-reveal-preview` | 통과 · 31/31 · 26/26 · 43/43 · 93/93 · 통과 · 통과 · 36/36 |
| `node scripts/test-ingame-card-chip.cjs` | 126장 중 2장(320px 9·10인 베팅 겹침, 이전 기록과 같은 기존 잔여 FT-UI-025), 기능 5/5, 종료 코드 1 |

- 기존 테스트 변경: `soundEvents.test.ts`의 FT-UI-026 테스트를 새 규칙으로 다시 썼다(400ms 묶음 → 이벤트당 1회). `fold-reveal.test.cjs`에서 없앤 `cardsToSend` 검사를 지우고 공개·숨기기 검사를 더했다. 다른 기존 테스트는 바꾸지 않았다.
- 미검증: 실기기(iOS·Android) 터치·Reduce Motion·SecureStore, 효과음 실제 청취(재시작 체감·겹침 없음은 스케줄러 단위 테스트로만 확인), Android 금빛 그림자, 다른 기기 재접속 복구(범위 밖), 테스트 서버(Railway Preview) 배포 검증.

## 2026-12-01 FT-UI-026 폴드·카드 공개 게임 적용 (Claude Code)

| 명령 | 결과 (Windows Node 24.19.0, Chrome) |
| --- | --- |
| `npx tsc -p apps/mobile --noEmit` · `npm run test --workspace=@boardgame/mobile` | 0 · 167/167 (신규 `fold-reveal.test.cjs` 2: 시점별 카드 상태·예약 토글·저장 규칙. `sound-settings`·`audio-hook` 기대값에 `cardShow` 추가(15→16 효과음, 플레이어 순서 유지). `design-stubs`에 `FoldRevealCard`·`showReserve` 추가, `game-ui` 하네스에 `useShowReservations` 스텁) |
| `cd apps/server && node --test test/soundEvents.test.ts test/cardPresentation.test.ts test/client-game-timing.test.ts` | 26/26 (신규 1: 공개 효과음 1회, 예약 2장 묶음 1회, 순차 2회, 중복·복원·쇼다운 무음) |
| `node scripts/test-card-reveal-preview.cjs` (`--serve` = :4179) | 36/36 (+예약 취소, 두 장 예약 = 소리 1회, 골드 3/2px·후광) |
| `node scripts/test-social-e2e.cjs` (실서버 4브라우저) | 58 통과 (신규: 폴드 회색, 상대 회색 뒷면, 예약·취소, **새로고침 복원**, 저장값에 카드 없음, 핸드 중 `showCard` 미전송·상대 프레임에 카드 없음, 종료 시 1회 전송, 미예약 카드 미전달, 관전자 반영) |
| `node scripts/test-raise-ingame.cjs` · `test-game-e2e` · `test-betting-e2e` · `test-capacity-e2e` · `test-table-ux-e2e` · `test-review-focus-browser` | 93/93 · 통과 · 31/31 · 26/26 · 43/43 · 통과 |

- 서버 코드는 바뀌지 않았다(`soundEvents.ts`는 모바일 파일, 테스트만 서버 폴더에 있음). 전체 서버 테스트는 돌리지 않았다.
- 미검증: 실기기(iOS·Android) 터치·Reduce Motion·SecureStore 저장, 네이티브 금빛 그림자(Android는 두 줄 후광만), 효과음 실제 청취.

## 2026-12-01 FT-UI-017 · FT-UI-023 게임 적용 · FT-BUG-023 · FT-UI-026 프리뷰 (Claude Code)

| 명령 | 결과 (Windows Node 24.19.0, Chrome) |
| --- | --- |
| `npx tsc -p apps/mobile --noEmit` · `npm run test --workspace=@boardgame/mobile` | 0 · 165/165 (`game-ui.test.cjs` 레이즈 4건을 A안 동작으로 갱신: 바 확정, Enter 미전송, 올인 확인, 원형 X) |
| `node scripts/test-raise-ingame.cjs` (신규, 실제 GameScreen) | 93/93. 2·6·10인 × 5화면 15단계 테이블 변화 0, 게이지 위치·가림, "보유 N", 폴드 전후 Δ0(FT-BUG-023), 실제 바 광택·누름 |
| `node scripts/test-raise-panel-preview.cjs` | 130/130 |
| `node scripts/test-card-reveal-preview.cjs` (신규, `--serve` = :4179) | 27/27 (390·1280·390 Reduce Motion) |
| `node scripts/test-betting-e2e.cjs` | 31/31 (갱신: 2×/3×/4×, 한계 = 게이지 알약, 확정 = "레이즈 N 확정", Enter 미전송 신규, 예약 표시 = 샴페인 링) |
| `node scripts/test-game-e2e.cjs` · `node scripts/test-input-browser.cjs` | 통과 · 통과 (갱신: 레이즈 확정 = 바 버튼, Enter 미전송, 닫기 = `raise-close`) |
| `node scripts/test-capacity-e2e.cjs` (FT-BUG-022 성능 유지 확인) · `node scripts/test-table-ux-e2e.cjs` | 26/26 · 43/43 |

- 서버·shared 코드는 바뀌지 않아 서버 테스트는 돌리지 않았다. seat·social·information·review-focus E2E도 영향 범위 밖이라 생략했다.
- `capture-ingame.cjs`는 닫기 선택자만 갱신하고 실행하지 않았다(대체 캡처: `.qa-web/raise-ingame/`).

## 2026-12-01 FT-UI-017 · FT-UI-023 보완 — 테이블 고정·게이지 분리·광택 v2 (Claude Code)

| 명령 | 결과 (Windows, Chrome) |
| --- | --- |
| `npx tsc -p apps/mobile --noEmit` · `npm run test --workspace=@boardgame/mobile` | 0 · 165/165 (`action-finish.test.cjs` +2: v2 정지점, `gaugeDock`) |
| `node scripts/test-raise-panel-preview.cjs` | 130/130. 컴포넌트 페이지(광택 v1/v2 대비·밝기 분포, 동기화, Enter·[완료] = 베팅 없음) + 테이블 페이지 6·10인 × 5화면(단계별 테이블 좌표 변화 0, 게이지 가림, 키보드 레이어) |
| `node scripts/test-raise-panel-preview.cjs --serve` | 수동 보기: `/` 컴포넌트, `/table` 휴대폰 4종 + PC iframe, `/frame?seats=6` |

- 게임 코드(`GameScreen`·`PokerTable`·`RaisePanel`·`RaiseGauge`)는 이번 보완에서 바꾸지 않아 betting 등 E2E는 다시 돌리지 않았다.
- 폴드 단계의 내 영역 이동은 INFO로 분리 보고(FT-BUG-023). 키보드는 가정 레이어이며 실기기 미검증.

## 2026-12-01 FT-UI-017 · FT-UI-023 레이즈 시트·보석 버튼 독립 프리뷰 (Claude Code)

| 명령 | 결과 (Windows Node 24.19.0) |
| --- | --- |
| `npx tsc --noEmit` (apps/mobile) · 모바일 단위 | 0 · 163/163 (신규 `action-finish.test.cjs` 4) |
| `node scripts/test-raise-panel-preview.cjs` (신규, `--serve` = 수동 보기 :4178) | 154/154 |
| `node scripts/test-betting-e2e.cjs` (`RaiseGauge` 변경 회귀) | 30/30 |
| `test-p2-browser` | 기존 실패(FT-BUG-020, 쇼다운 미니 카드 겹침) |

## 2026-11-30 FT-UI-022 플레이어 패널 게임 적용 (Claude Code)

| 명령 | 결과 (Windows Node 24.19.0) |
| --- | --- |
| `npm run typecheck` · 서버 · 모바일 단위 | 0 · 416/416 · 148/148(`player-panel.test.cjs` 11건, 기존 VM 스텁은 `design-stubs.cjs`에 실제 패널 추가) |
| `npm run export:web --workspace=@boardgame/mobile` · `check-web-release` | 통과 |
| `node scripts/test-player-panel-preview.cjs` | 88/88(KNOWN 1건, 임시 허용) |
| `node scripts/test-player-panel-game.cjs` (신규) | 9/9: 턴 이동 20회 네온 위치, 턴 없음, 애니메이션 프레임 수 일정, 동작 줄이기·저사양 대체, 정산 후 발광 없음 |
| `node scripts/test-ingame-card-chip.cjs after-022 --expect-new` | 126장 중 4장 베팅 겹침(320·10인, 320·9인, 360·7인), 320 6인 사이드팟 해결, 기능 5/5 |
| `node scripts/capture-ingame.cjs .qa-web/ingame-after-022` | 43장, 레이아웃 문제 0(패널은 보이는 부분 단위로 측정) |
| E2E input·game·seat·betting·table-ux·information·social·review-focus·카드칩 프리뷰 | 통과 |
| `test-capacity-e2e` | 간헐 실패(FT-BUG-022). HEAD 3/3·정적 발광 3/3 통과, 애니메이션 약 50% |
| `test-design-system` · `test-p2-browser` | 변경 전과 같은 실패(FT-BUG-019·020) |

두 인게임 검사 스크립트(`test-ingame-card-chip.cjs`, `capture-ingame.cjs`)는 이제 새 패널을 보이는 부분(패널·아바타·카드 뒷면·배지·상태 알약·빈자리 원) 단위로 잰다. 좌석 전체 사각형으로 재면 카드 뒷면 줄 옆의 빈 공간까지 겹침으로 잡히기 때문이다. 부분이 없는 요소는 이전처럼 전체 상자로 잰다.

### FT-UI-022 베팅 배치 재설계 (2026-11-30, FT-UI-025 앞당김)

| 명령 | 결과 (Windows Node 24.19.0) |
| --- | --- |
| `node scripts/test-ingame-card-chip.cjs after-placement --expect-new` | 126장 중 문제 2장(변경 전 54장, `before-placement`), 펠트 밖 베팅 0 |
| `node scripts/capture-ingame.cjs .qa-web/ingame-after-placement` | 43장, 문제 0(펠트 검사 포함) |
| `node --test apps/mobile/test/bet-placement.test.cjs` (신규) | 5/5 |
| 모바일 단위 · 타입 | 153/153 · 0 |
| E2E game·seat·betting·capacity·table-ux·information·social, `test-player-panel-game` | 통과(capacity 26, information 25, social 42, 패널 13/13) |

두 인게임 검사 스크립트는 `scripts/felt-check.cjs`로 베팅 알약의 네 모서리가 펠트 다각형(`tableSkins.ts`의 `felt`) 안에 있는지 검사한다.

## 6-5-2 승인 Matte 디자인 검증 (2026-12-03)

- TypeScript, 모바일 177/177, 서버 428/428, 디자인 시스템 48/48, 실제 게임 레이즈 93/93, 베팅 E2E 34/34, 테이블 UX E2E 43/43, 웹 내보내기와 릴리스 검사 통과.
- 로컬 Chromium에서 FOLD 누름 시 위치·크기 불변과 어두워짐, 폴드·콜 예약 선택, 폴드 후 비활성, 레이즈 입력·프리셋·게이지, 올인 확인·취소를 확인했다. 변경 직전과 4개 뷰포트의 테이블·액션 좌표 비교를 수행했다. 기존 PC 기록 버튼의 라벨 변경은 액션 좌표 비교 대상이 아니다.
- 액션 기본·눌림 대비 최저 6.60:1, 비활성 5.50:1. 기존 테스트 레퍼런스의 6-5-1 SVG 검사는 따로 유지하고, 제품 슬롯에는 Matte 색상·테두리·동작 검사를 적용했다.
- 320×568에서 레이즈 패널이 열리면 기존 배치상 내 카드·패널과 일부 좌석이 가려질 수 있다. 실기기 키보드, 스크린리더, iOS/Android 터치, 네이티브 Alert 및 설치 PWA 업데이트는 7단계 FT-TEST-013에서 확인한다.
- 최종 캡처 39장, 상태 검사 22개 실패 0, 보호 대상 좌표 12묶음 차이 0. 레이즈 프리뷰 128/128 통과.

## 6-5-3 FT-UI-032 인게임 일반 인터페이스

2026-12-04 · `e044193` + 작업본 · Windows Chrome, 로컬 루프백 서버 및 테스트 계정.

| 검사 | 결과 |
| --- | --- |
| TypeScript · 모바일 단위 · 서버 단위 | 통과 · 177/177 · 428/428 |
| 디자인 시스템 · 인게임 UX · 인게임 아이콘 · 레이즈 UI · 레이즈 미리보기 | 48/48 · 128/128 · 115/115 · 93/93 · 128/128 |
| 테이블 UX · 복기 집중 E2E | 47/47 · 15/15. 참여 영역/터치, 결과 공유, 단일 복기 UI와 상세 요청 1회, 캐시와 조회 실패, 비공개 카드 정책을 확인 |
| 착석 · 게임 정보 · 소셜 · 베팅 E2E | 통과 · 26/26 · 65/65 · 34/34 |
| Expo 웹 export 및 PWA/Pages 정적 검사 | 예시 환경값 사용, 정적 파일 31개 검증 |
| `test-input-browser.cjs` | 통과. 현재 메인 화면에서 코드 직접 입력·Enter 제출을 확인하고, IME·입력·포커스·방 설정 Enter 제출·레이즈 확인·모의 키보드 조건을 유지 |

실플레이에서는 320×568/844, 360/390/430/768×844, 1440×900에서 관전·착석 대기 안내와 테이블·버튼이 겹치지 않았고 채팅과 복기를 실제로 열고 닫았다. 4인 결과 페이지, 프리플랍 종료와 쇼다운, 3인 채팅·읽지 않음·줄바꿈, 올인 메인 팟 3,000칩·사이드 팟 1,000칩, 승인과 퇴장 확인을 확인했다. 모바일 실기기, 실제 소프트 키보드, 설치형 PWA, 스크린리더는 FT-TEST-013에서 확인한다.

최종 승인 반영으로 복기 열림 중 아래 화살표가 렌더링되지 않고 상단 닫기 뒤 다시 나타나는지 확인했다. 방 설정의 숫자 입력에는 기존 저장·검증 함수로 연결되는 Enter 제출을 복구했다. 효과음 설정의 세부 조작 UX는 8단계 FT-ANIM-019에 남긴다.

### 2026-12-04 · FT-UI-021 클래식 네이비 카드 뒷면

- TypeScript, 모바일 단위 177/177, 카드·칩 미리보기 62/62, 카드 공개 애니메이션·효과음 36/36, 인게임 정보 26/26, 복기 집중 15/15, 소셜 65/65 재실행 통과.
- 카드·칩 매트릭스 126화면, 기능 5/5, 브라우저 오류 0. 320px에서 베팅 칩 SVG 누락 판정 5건은 이전 카드 뒷면으로 실행한 결과와 일치한다. 기존 판정 조건은 유지했다.
- 로컬 Expo 웹/PWA 정적 검사 32개 파일 통과. 뒷면은 320×448, 38,196바이트 투명 PNG 1개로 출력됐다. 캐시를 켠 로컬 브라우저에서 화면 5개를 오가는 동안 이미지 HTTP 요청 1회. 실기기 렌더링·메모리 및 설치형 PWA 오프라인은 미검증.
- 전후 스크린샷은 로컬 임시 폴더 `C:/Users/jwseo/AppData/Local/Temp/table-mate-navy-card/index.html`에 저장했다.

2026-12-06 승인 마감. 320px 베팅 칩 검사 실패 5건은 수정 범위에서 제외했다. 실기기 렌더링·메모리·설치형 PWA 오프라인 검증을 7단계 FT-TEST-013에 포함한다.

## 6-5-4 FT-UI-033 친구·전적·프로필

2026-12-06 · 기준 `33721c2` + 작업본 · 로컬 Chromium/Chrome 테스트 계정. Supabase RPC와 전적 HTTP 응답은 고정 데이터로 대체했다. 기존 서버 단위 검사에서 권한과 집계 정책을 별도 회귀 확인했다.

- TypeScript 통과. 모바일 단위 177/177, 서버 단위 428/428, 디자인 시스템 48/48, 소셜 65/65, 인게임 정보 26/26, 입력 브라우저 통과. 로컬 웹/PWA 정적 파일 32개 검사 통과.
- 320·360·390·430·768·1440px에서 친구 목록, 받은·보낸 요청, 코드 입력, 프로필, 비교 선택·결과의 가로 넘침과 주요 동작을 확인했다. 45명 목록에서 마지막 친구까지 스크롤했다.
- 코드 공유·오류·Enter 전송, 수락·거절·취소·삭제 확인, 닉네임 저장, 두 친구 비교와 한 대상 교체, 중복 선택 차단 및 본인이 오른쪽일 때 수치 순서를 확인했다.
- 테스트 전적 128판, 80/70회, 62.5%/54.7%, +12,345,678/−4,300,000과 0을 그대로 표시했다. 빈 기록·로딩·403 오류·재시도도 확인했다.
- 전후 갤러리 `C:/Users/jwseo/AppData/Local/Temp/table-mate-654/index.html`. 실기기, 설치형 PWA, 운영 데이터 검증은 수행하지 않았다.

최종 검토 반영 후 TypeScript, 모바일 단위 178/178, 입력 E2E, 소셜 E2E 65/65 재실행, 웹/PWA 정적 32개 검사 통과. 소셜 최초 실행의 카드 값 문자열 검사는 임의 식별자와의 부분 문자열 충돌로 실패했고, 테스트 코드 변경 없이 재실행했다. 로컬 Chrome에서 화면 이동·새로고침 후 아바타 일치, 연속 재시도 요청 1회, 정상 새로고침 및 웹 공유 지원 유무와 버튼 스타일을 확인했다.

최종 승인 마감: 예약 저장 레코드를 실제 플레이어·방·핸드 키, 불리언 두 개와 타임스탬프로 정확히 대조한다. 임의 식별자 내부 부분 문자열은 별도 카드 값으로 간주하지 않는다. 추가·중복 필드는 허용하지 않으며 WebSocket 비공개 카드 및 예약 전송 검사는 유지했다. 수정 후 소셜 E2E 3회 연속 65/65 통과.

## 6-5-5 FT-UI-029 사운드 설정

2026-12-06 · `7a32d13` + 작업본. TypeScript, 모바일 단위 179/179, 디자인 시스템 48/48, 인게임 E2E, 카드 공개·효과음 36/36, 입력 브라우저, 웹/PWA 정적 파일 32개 검사 통과.

로컬 Chrome에서 320×568 모달의 네 행 높이 44px 이상과 무스크롤, 상하 닫기, Space·Enter 조작, 브라우저 새로고침 복원, 전체 음소거 전후 게임 상태 보존, 기존 master·개별 gain 및 스피커 표시, Reduce Motion 설정을 확인했다. 게임 비활성 상태에서 대기 중인 소리가 시작되지 않고, 게임 설정을 복원하면 다시 재생되는지 오디오 단위 검사에서 확인했다. 모바일 실기기 청취와 설치형 PWA 재시작은 미검증이다.

2026-12-06 승인 마감. 제거된 사용자 볼륨·미리 듣기 UI의 미사용 스타일을 점검했고 내부 gain·카탈로그·미리 듣기 회귀를 재검증했다. 실기기 청취와 설치형 PWA 설정 복원은 7단계 FT-TEST-013에 기록했다.

## 6-5-6 FT-UI-028 최종 디자인 통일·UI 안정화

2026-12-06 · Claude Code · 기준 `a3a29aa` + 작업본(미커밋). 검증 환경: 사용자 PC 작업본은 읽기만 하고, 같은 HEAD의 소스와 필요한 `node_modules`를 격리된 클라우드 작업 공간(Linux, Node 22.23.5, Chrome 158, Playwright·esbuild는 해당 환경 설치본)에 복사해 127.0.0.1 로컬 서버로만 실행했다. Windows Node 24 재실행은 아래 "남은 재실행"에 둔다.

| 검사 | 결과 |
| --- | --- |
| TypeScript(mobile, strict) · 미사용 선언(`--noUnusedLocals --noUnusedParameters`) | 오류 0 · 0(변경 전과 동일) |
| 모바일 단위 `node --test test/*.test.cjs` | 183/183(신규 `design-656.test.cjs` 4건 포함) |
| 서버 단위 | 420/426. 실패 6건은 `@electric-sql/pglite`(Supabase SQL 시험 DB)가 격리 환경에 없어서이며 서버 코드는 6-5-1 이후 변경 없음 |
| `test-raise-ingame` | 93/93(검사·배치 코드 모두 `a3a29aa`와 같음. 320×568에서 내 카드 일시 가림은 기존과 동일하며 사용자 결정으로 허용) |
| `test-ingame-card-chip --expect-new` | 126장 0문제(변경 전 5장 실패: 320px `short` 베팅을 '칩 그림 없음'으로 오판) · 기능 5/5 |
| `test-matte-sweep`(신규) | 85/85: 320×568·390×844·1440×900에서 게임·메뉴·기록·사운드·채팅·복기·팟 상세·레이즈·예약·리버 째기·래빗·홈·대기실(+메뉴·방 설정)·친구·계정·방 설정에 6-5-1 면·6-4-2 금속 틀 0, 예약 취소·프리셋·사운드 스위치 클릭 후 선택 링 없음, 키보드 `:focus-visible` 2px 외곽선. 변경 전 코드에서는 예약·스위치 선택 링 잔존으로 실패 재현 |
| `test-unified-buttons before/after/compare` | 12개 상태 테이블 좌표·버튼 상자 차이 0 |
| `test-design-system` | 48/48(6-5-1 면 기대값을 승인 Matte 기대값으로 교체: 액션 Matte 색·flat 면 0) |
| `test-menu-approval` | 53/53(6-5-2 이후 남아 있던 6-5-1 딥그린 기대값을 승인 Matte로 교체. 변경 전 49/53) |
| `test-ingame-ux` · `test-ingame-icons` · `test-icon-preview` | 128/128 · 115/115 · 46/46(`test-ingame-ux`는 `a3a29aa`와 같음, 아이콘 24종) |
| `test-raise-panel-preview` · `test-card-reveal-preview` · `test-card-chip-preview` | 128/128 · 36/36 · 통과 |
| E2E seat · social · game · table-ux · betting · information · input · review-focus | 통과 · 65 · 통과 · 47 · 34 · 26 · 통과 · 통과 |

**수정판 v2(2026-12-06):** 2026-12-06 사용자 결정: 레이즈 패널은 기존 하단 고정 배치를 유지하고, 패널이 열린 동안의 일시적인 게임 화면 가림(작은 화면의 내 카드·패널 포함)을 허용한다. 6-5-6에서 시험한 상단 이동 로직과 이에 딸린 가림 실패 조건은 승인되지 않아 제거했고, 레이즈 배치 코드와 검사(`RaiseControls.tsx`·`test-raise-ingame.cjs`·`test-ingame-ux.cjs`)는 `a3a29aa`와 같다. v2 재실행: 모바일 단위 183/183, TypeScript·미사용 선언 0, `test-raise-ingame` 93/93, `test-ingame-ux` 128/128, `test-matte-sweep` 85/85, `test-raise-panel-preview` 128/128, betting E2E 34, `test-unified-buttons before/after/compare` 12개 상태 차이 0.

변경 전과 같은 기존 실패(이번 변경과 무관, 변경 전 코드에서 같은 결과): `test-player-panel-preview` 85/88(320px·10인 KNOWN 임시 허용), `test-player-panel-game` 9/13(격리 환경 Chrome에서 발광 애니메이션 판정, 저사양·CPU 조건 의심), `test-capacity-e2e`(6-5-2에서 제거된 홈 '착석 정원 줄이기' 버튼을 찾음 — 검사 갱신 필요).

미실행: `test-p2-browser`(git 이력의 기준 커밋을 읽는 검사라 격리 환경에서 실행 불가, 844×390은 FT-BUG-024 기존 실패), 웹/PWA 내보내기·`check-web-release`(Expo 내보내기 도구 미복사), 실기기·설치형 PWA·스크린리더(FT-TEST-013).

남은 재실행(Windows 작업본, Node 24): `npm.cmd run typecheck`, `npm.cmd run test --workspace=@boardgame/mobile`, `npm.cmd test`, `node scripts/test-matte-sweep.cjs`, `node scripts/test-raise-ingame.cjs`, `node scripts/test-ingame-card-chip.cjs --expect-new`, `node scripts/test-unified-buttons.cjs before|after|compare`, `node scripts/test-p2-browser.cjs`, `npm.cmd run export:web --workspace=@boardgame/mobile` 후 `node scripts/check-web-release.cjs apps/mobile/dist`.

### 6-5-6 v2 Windows Node 24 재검증 (2026-12-06, 사용자 승인 방향)

Windows 작업본(HEAD `a3a29aa` + v2 패치 적용, Node 24.19.0 · npm 12.2.1)에서 `.qa-web/claude-656/run-656.ps1`로 실행했다(로그는 `.qa-web/claude-656/win/`, git 제외). 적용 상태는 변경 61개·신규 2개가 v2와 일치(48개 바이트 동일, 15개는 줄바꿈만 CRLF, 내용 동일), 레이즈 배치 파일 3개는 `a3a29aa`와 동일. `GameScreen.tsx` 끝 공백을 지워 `git diff --check` 통과.

| 검사 | 결과 |
| --- | --- |
| `npm.cmd run typecheck`(mobile·server·shared) | 통과 |
| 모바일 단위 | 183/183 |
| 서버 단위 `npm.cmd test` | 428/428(격리 환경의 pglite 미설치 6건 포함 전부 통과) |
| `export:web` · `check-web-release` | 통과(`apps/mobile/dist`, 배포 없음) |
| `test-ingame-card-chip --expect-new` | 126장 0문제 · 기능 5/5 |
| `test-raise-ingame` | 93/93(하단 고정 배치, `a3a29aa`와 같은 검사) |
| `test-matte-sweep` | 85/85 |
| `test-capacity-e2e` | 27 통과. 6-5-2에서 홈 정원 ±가 방 설정 창 −/＋로 옮겨진 뒤 남아 있던 옛 진입 경로를 수정(2~10 경계·서버 10명 확인 유지, 홈 표시 정원 확인 1건 추가) |
| `test-player-panel-game` | 통과(격리 Linux 환경의 9/13은 환경 차이) |
| `test-player-panel-preview` | 88/88(320px·10인 베팅 KNOWN 2건은 기존 임시 허용 표시) |
| `test-p2-browser` | **실패(기존 검사 노후, 6-5-6 회귀 아님):** 1366 폭의 로비 설정·카드·겹침·복기 단계는 통과한 뒤, 친구 비교 단계에서 `'동일 이름 · 친구 1'` 버튼을 찾지 못함. 이 이름은 6-5-4(`7a32d13`)에서 비교 화면이 대상 슬롯 방식(`첫 번째 대상 선택`)으로 바뀌면서 사라졌고, 검사 파일은 그 이전(`327a8e4`) 이후 갱신되지 않았다. 6-5-6은 이 화면의 접근성 이름을 바꾸지 않았다(글꼴 토큰만). 첫 폭에서 중단되어 나머지 폭과 844×390(FT-BUG-024)은 이번에 미실행 |

후속: `test-p2-browser`의 친구 비교 단계를 6-5-4 화면 흐름으로 갱신(별도 승인 후). 실기기·설치형 PWA·FT-UI-008은 FT-TEST-013 계획 유지.

### 6-5-6 최종 마감: test-p2-browser 갱신과 결함 분류 (2026-12-06)

- 검사 갱신(사용자 승인): 친구 비교 단계를 6-5-4 대상 슬롯 흐름(첫 번째 대상 선택 → 목록에서 선택 → '전적 비교하기', '첫 대상 변경', 친구 행 '전적')으로 바꿨다. 두 친구 비교 요청 주소, 403 오류, 빈 결과, 나와 친구 비교 요청 주소 검증은 유지했다. 같은 닉네임 두 친구는 목록 순서·서로 다른 아바타·'다른 대상에 선택됨' 비활성·서버 계정 ID로 구분한다. 제품 코드·접근성 이름은 바꾸지 않았다.
- Windows `test-p2-browser`(Node 24): 1366×768·1920×1080·375×812·390×844·430×932 통과, 844×390에서 내 홀 카드 2장이 y 409로 화면 밖 → **FT-BUG-024(기존 보류)**. 신규 회귀 없음.
- 진단 `.qa-web/claude-656/p2-diag.cjs`(검사 사본, 화면 밖·겹침을 기록만): 6개 폭 × 2~6인에서 쇼다운 카드 겹침 0 → **FT-BUG-020 해결 확인**. 화면 밖 카드는 844×390의 내 홀 카드 2장뿐이며 친구 비교 단계도 844×390에서 통과.
- 320px·10인 베팅 KNOWN 2건: `test-player-panel-preview`의 6-4-1 프리뷰 전용 배치(`betPlace`)에서만 표시된다. 실제 게임 배치(FT-UI-025)는 `test-ingame-card-chip` 126장 0문제(320px 9·10인 포함). 실기기는 FT-TEST-013.
- 분류: 기존 보류 결함 FT-BUG-024·FT-UI-008, 검사 노후(해결) p2 친구 비교 단계·정원 E2E 진입 경로, 신규 회귀 없음. 새로 보고한 접근성 문제 FT-BUG-025(동일 닉네임 접근성 이름)·FT-BUG-026(비교 슬롯 선택 상태 미노출)는 7단계.

## 6-6 FT-UI-034 A2 제품 적용

2026-12-06 Windows Node24.19.0, db96f54 + 미커밋. TypeScript 통과·모바일186/186·디자인48/48·무광85/85·웹39정적파일·앱24뷰포트+웹초기6뷰포트 통과. Expo native in-memory 설정 및 Android splash 5밀도 안전 원 통과. 실제 설치형 PWA/네이티브 스플래시 미검증→FT-TEST-013. 명령·환경·초기 실패·스크린샷은 [보고서](brand-a2-implementation.md).

### 2026-12-07 최종 승인·마감 확인

A2 및 실제 화면 사용자 최종 승인으로 FT-UI-034 VERIFIED, 6단계 디자인 완료. 위 구현 검증 후 디자인·제품 코드 변경 없음. 승인 원본33개·public8개 일치, 참조/중복·미사용 에셋·git diff --check와 변경 파일을 최종 확인한다. 설치형 PWA 아이콘 갱신 및 네이티브 실기기 검증은 FT-TEST-013에 그대로 남긴다. GitHub 백업은 배포 검증을 의미하지 않는다. [자동 배포 확인 및 범위](brand-a2-implementation.md#최종-승인과-백업-사전-확인).

최종 staged 검사에서 코드 파일 끝 빈 줄2개를 제거했다. 원본 OFL의 행끝 공백2개는 원문 보존을 위해 기존 라이선스 정책처럼 해당 파일만 whitespace 예외로 두었다. .gitattributes로 승인 SVG/OFL 줄바꿈 변환을 막아 다른 OS에서도 해시를 유지한다. 최종 git diff --cached --check 통과.

## 2026-12-07 FT-BUG-027 7-1-1 칩 한도·방 단위 장애 격리 (Claude Code)

Windows Node 24.19.0, 48a84f6 + 미커밋. Codex와 충돌하지 않도록 E2E는 저장소 밖 사본(출력 경로만 임시 폴더로 바꾼 동일 스크립트, 포트 0)으로 실행했다.

| 검사 | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| `cd apps/server && node --test test/*.test.ts` | 440/440 (기존 428 + 신규 `chip-limits.test.ts` 12) |
| `npm run test --workspace=@boardgame/mobile` | 186/186 |
| `test-seat-e2e` · `test-game-e2e` · `test-capacity-e2e` · `test-betting-e2e` · `test-menu-approval` | 통과 · 통과 · 27 · 34 · 53/53 |
| `git diff --check` | 통과 |
| R71-01 재현(7-1 스크립트) | 변경 전: 수동 시작 "참가자 수" 오류, 자동 다음 판에서 프로세스 exit 1 → 변경 후: 2,001,000칩으로 수동 시작·자동 다음 판 정상, 종료 없음 |
| 대형 스택 반복 플레이(6인 80판, 리바이 1,000,000~5,000,000, SQLite 체크포인트) | 칩 감사 68판 실패 0, 최대 스택 324,898,642, 서버 오류·종료 없음 |

신규 테스트 범위: 엔진 999,999/1,000,000/1,000,001/2,000,000/한도 경계·초과·비정수 거부, 10인 합계=한도 올인, 대형 스택 다중 올인·사이드팟·데드 머니·홀수 칩 분배, 미콜 올인 환급, 무작위 400판 칩 보존, 지급 한도 경계(테이블·누적), 로비 수동·자동 시작(R71-01), 1,000,000 초과 승리 후 다음 판, 체크포인트·재시작 후 다음 판, 한도 도달 시 요청·승인·방장 지급·입장 거부(상태 불변), 한도 초과 옛 잔액(절삭 없음·1회 기록·재시도 없음·일어서기 후 진행), 방 A 다음 판 예외 중 방 B 진행·칩 불변·재시도 없음·상태 변화 후 복구, 저장 실패 시 onFatal 유지.

참고: 기존 `runout.test.ts` "turn loser…"는 핸드 UUID에 우연히 '13d'가 포함되면(약 0.46%) 문자열 검사로 실패하는 간헐 검사다. 1회 관찰, 재실행 5회·전체 재실행 통과. 이번 변경과 무관하며 수정하지 않았다(검사 정밀화 후보).

미검증: 실기기·스테이징·운영 배포(실행하지 않음), 사용자 실플레이.

### 7-1-1 추가: 시작 칩 최대 1,000,000 (2026-12-07)

| 검사 | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| 서버 전체 | 443/443 (신규 3: 설정 경계, 방 생성·설정 변경 경계, 10인 × 1,000,000 일반 판 → 자동 다음 판 10인 전원 올인 칩 보존). 첫 실행에서 `mobile-client.test.ts` "wrong heartbeat IDs…"(20~100ms 타이밍 의존, 이번 변경과 무관) 1회 실패, 단독 6회·전체 재실행 통과 |
| 모바일 | 187/187 (신규: 클라이언트·공통 경계 199/200/100,001/999,999/1,000,000/1,000,001, 입력 7자리, 안내 문구, 리바이 미설정 시 시작 칩) |
| `test-input-browser`(신규 단계: 8자리 입력 시 1000000까지만, 1,000,000 저장, 1,000,001 거부 안내, 999,999 저장) · 좌석 · 게임 · 정원 27 · 베팅 34 · 메뉴 승인 53/53 | 통과(저장소 밖 사본, 포트 0) |
| `git diff --check` | 통과 |

### 7-1-1 재수정: Codex 독립 검증 R711-01~03 (2026-12-07)

Windows Node 24.19.0, 48a84f6 + 미커밋 최신 작업본(재부팅 후 전체 재실행). E2E는 앞 절과 같이 저장소 밖 사본(출력 경로만 다름)으로 실행했다.

| 검사 | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| 서버 전체 | 467/467 (신규 `settlement-faults.test.ts` 16, `stats-precision.test.ts` 5, `chip-limits.test.ts` R711-02 3개 추가로 18) |
| 모바일 | 190/190 (신규 `chip-text.test.cjs` 3) |
| Codex `independent-faults.test.mjs`(검증 사본 → 임시 폴더 실행 후 제거) | 타이머 5종 포착 통과. 부분 정산 재현: 변경 전 `street=complete`·멤버 총량 0 → 변경 후 `street=river`·총량 2,000 보존(결함 재현 단정이 실패 = 결함 해소) |
| Codex `independent-boundaries.test.mjs` | 3/3 (승인 경쟁, 기존 한도 초과 잔액, 재시작당 1회 재시도) |
| Codex `repro.mjs` | R711-02: 두 번째 100칩 지급 거절, `paidIn` = 10^15 정확히(변경 전 10^15+100). R711-03: 91,000핸드 합계 `netChipsText` ±9,099,999,999,909,000(변경 전 ERR_OUT_OF_RANGE) |
| Codex 독립 엔진 `engine.mjs` | seed 710048, 2,000핸드·20,163액션·복원 5,120회 통과 |
| E2E 좌석 · 게임 · 정원 · 베팅 · 메뉴 승인 · 입력 | 통과 · 통과 · 27 · 34 · 53/53 · 통과 |
| `test-p2-browser` | 1366·1920·375·390·430 전적 비교 단계 통과, 844×390에서 기존 FT-BUG-024(내 홀 카드 y 409)로 중단(6-5-6 기록과 동일, 이번 변경 무관) |
| 큰 전적 표시(임시 probe, p2 번들 재사용, 320·360) | ±9,099,999,999,909,000 · 안전 정수 경계 ±9,007,199,254,740,991/2: 잘림·겹침 없음, 두 줄 줄바꿈, 손익 색 구분 |
| `git diff --check` | 통과 |

미검증: 오늘의 결과 모달의 범위 밖 값 브라우저 표시(단위 테스트만), 범위 밖 값의 기존 배포 클라이언트 표시, 실기기·스테이징·배포. 엔진 원자성 복제(`structuredClone`)의 성능 영향은 7-2에서 측정.

### 7-1-1 2차 재수정: Codex 2차 독립 검증 R711-R2-01~04 (2026-12-07)

Windows Node 24.19.0, 48a84f6 + 미커밋. "변경 전"은 Codex 2차 검증 사본(`verify-711-r2`)의 이전 서버 소스를 저장소 밖 임시 폴더에 복사해 같은 신규 테스트를 실행한 결과다.

| 검사 | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| 서버 전체 | 495/495 (신규 `settlement-commit.test.ts` 20, `quarantine-leave.test.ts` 4, `settlement-faults` atomic 3개 추가로 19, `stats-precision` rowid 1개 추가로 6) |
| 모바일 | 190/190 |
| `settlement-commit`: 실제 임시 SQLite 체크포인트·전적 파일, 장애 지점 8곳(핸드 정산 반영·복기·보류 리바이 반영·체크포인트 저장 직전/직후·전적 저장 직전/직후·전송 직전) × 충돌(이후 영속 쓰기 소실)/예외 2방식, 재시작 후 **다른 합법 액션** 시도 | 16/16. 확정 전 지점은 미정산 핸드로 복귀해 다른 결과로 1회 기록, 확정 후 지점은 저장된 정산 유지·다른 액션 거부. 잔액·지급·복기·일일 결과·친구 전적 일치, 확정 전 전송 없음 |
| 재시작 복구 중 장애(충돌 → 전적 기록 직후 충돌 → 예외), 다른 결과가 이미 기록된 handId(충돌 → 방 정지), 전적 저장 실패(onFatal 1회 → 재시작 후 1회 기록), Codex 시나리오 실제 자식 프로세스 `process.exit`·새 프로세스 재시작 | 4/4 |
| 변경 전 코드에 같은 테스트 | `rebuys_applied` 충돌/예외: 전적 −10 ≠ 잔액 +20, `stats_recorded`·실제 프로세스: 정산 전으로 되돌아감(결함 재현). 새 장애 지점은 이전 코드에 없어 비교 불가 |
| `quarantine-leave` 4 | 전원 leave 후 전적 0·저장 상태 불변·재시작 후 1회 정산 / 연결 종료·좌석 유지·멤버십 만료 경과 후 불변, 정상 방은 기존대로 만료 정리 / 정지 방 계정의 다른 방 생성 거부·인증 거절 경로 불변 / 엔진 복원 실패 시 방 정지(HandIntegrityError)·미신뢰 핸드 미저장. 변경 전: leave가 전적 기록, 다른 방 입장 우회 |
| `stats-precision` R2-04 | rowid −550..549(Codex 재현), −2,000..2,000 부호 혼합, 그룹 경계·±2^53: 그룹 최대 1,000행·정확한 합. 변경 전: 그룹 0이 1,100행, `integer overflow` |
| Codex `independent-r2`·`isolation-r2`·`extra-r2`(저장소 밖 junction 실행) | 정상 assertion 19 통과. DEFECT/LIMITATION 5건은 결함 단정이 실패(=해소). 정상 assertion 2건(`NORMAL B … stats_recorded`의 "연산 전 상태", `NORMAL C stats storage failure`의 "미완료 핸드 저장")은 새 확정 정책(정산 체크포인트 먼저 저장)과 다른 기대값이며 onFatal·healthy 조건은 통과 |
| Codex 독립 엔진 2,000핸드(seed 710048) | 20,163액션·복원 5,120회 통과 |
| E2E 좌석 · 게임 · 정원 · 베팅 · 메뉴 승인(리바이 포함) | 통과 · 통과 · 27 · 34 · 53/53 |
| `git diff --check` | 통과 |

기존 테스트 기대값 조정 2건: `friend-stats.test.ts` 같은 handId 다른 결과의 "조용한 무시" → 충돌 거부(저장값 불변 검사 유지, 같은 결과 재처리 허용 검사 추가). `settlement-faults.test.ts` class B `stats_recorded` → 저장된 정산 유지·재시작 후 1회 반영(나머지 두 지점은 기존 기대값 그대로).

미검증: 운영 DB·서버, 실기기, 모든 내부 문장·OOM 전수 장애 주입, 두 SQLite 파일이 서로 다른 시점으로 백업·복원되는 운영 절차, 외부에서 잡아 둔 엔진 플레이어 객체 참조(Codex LIMITATION, 현 로비는 장기 참조 없음).

### 7-1-1 3차 보완: Codex 3차 독립 검증 R711-R3-01 (2026-12-08)

Windows Node 24.19.0, 48a84f6 + 미커밋. "변경 전"은 Codex 3차 검증 사본(`verify-711-r3`, 원본과 SHA-256 일치 확인본)의 서버 소스를 저장소 밖 임시 폴더에 두고 같은 테스트를 실행한 결과다.

| 검사 | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| 서버 전체 | 503/503 (`settlement-commit` 28 = 기존 20 + R3 8) |
| 모바일 | 190/190 |
| R3 Codex 재현(실제 SQLite 파일): A/B 1,000칩, 폴드 확정 체크포인트 저장 직후 종료 → 재시작 첫 `before_stats` 예외 → 재접속 재시도에서 첫 일일 행 계산 직후 예외 → 파일 재오픈·재시작 | 통과. 모든 체크포인트 저장을 감시해 부분 일일 결과 저장 0건, 재접속 화면에 부분 집계 없음, 서버 정상. 최종 A/B −10/+10(폴드한 쪽 −10), 일일 hands 1씩, 전적·일일·복기·잔액 일치 |
| 실패 지점 `daily_row` 첫/마지막 참가자·`daily_computed`·`before_stats`·`stats_recorded`·`before_commit` × (1회 실패 후 같은 프로세스 재시도 / 매 시도 반복 실패 후 정상 재시작) | 6/6. 누락·중복 없음, 저장본은 항상 "미반영(행 0)" 또는 "반영(행 전체)" |
| 3인 첫/중간/마지막 참가자 행에서 실패(정상 진행 중, B등급 정지) + 다른 방 생성·입장·채팅·착석 요청으로 전체 체크포인트 반복 저장 | 통과. 정지 방 저장 내용 불변, 재시작 후 3행 hands 1·합 0·일일=잔액=전적 |
| Codex `independent-r3.test.mjs`(저장소 밖 junction 실행) | 12/12 통과(정상 기대값 `NORMAL recovery second exception…` 포함). 해당 사례 저장 결과: `scoredHandId` 없음·일일 행 0·전적 0(미반영 유지), 재시작 후 2행 |
| 변경 전 코드에 R3 테스트 8개 | 8개 모두 실패. 재현 사례: 시작 시 오류 처리(`roomFailed`)가 정산을 다시 실행해 반영 표시 저장. 나머지 7개는 새 장애 주입 지점이 이전 코드에 없어 생긴 실패라 결함 재현으로 세지 않음(부분 일일 결과 자체는 Codex 3차 보고서의 expected 2 / actual 1) |
| `settlement-faults` · `quarantine-leave` · `friend-stats` | 19 · 4 · 11 통과(기존 기대값 변경 없음) |
| `git diff --check` | 통과 |

미검증: 운영 DB·서버, 실기기, 엔진 2,000핸드·브라우저 E2E 재실행(이번 변경은 로비의 결과 기록 경로만 바꿈, 직전 2차 결과 유지).

### 7-1-1 최종 검증 요약·마감 (2026-12-08, FT-BUG-027 VERIFIED)

2026-12-08 사용자 최종 승인. 결함 이력·결과의 근거 자료는 [검증 자료 보존본](verification/7-1-1/README.md)(Codex 보고서 4회·재현 스크립트·Claude 대조 로그).

**R711 결함 해결 이력**

| 회차 | 발견(Codex) | 보완(Claude Code) | 재검증 |
| --- | --- | --- | --- |
| r1 (12-07) | R711-01 부분 정산 예외 저장 · R711-02 보류 리바이 누적 한도 우회 · R711-03 누적 전적 정밀도 | 엔진 원자성·방 장애 A/B/C · `paidIn+pendingRebuy` 검사 · BigInt 집계·`netChipsText` | r2에서 3건 해소 확인 |
| r2 (12-07) | R711-R2-01 정산 영속화 원자성 · R2-02 정지 방 leave 우회 · R2-03 atomic 준비 단계 누수 · R2-04 음수 rowid 부분 합 | 정산 체크포인트 저장 = 확정, 전적 멱등 재처리·`STATS_CONFLICT` · 정지 방 변경 차단 · try/finally·`HandIntegrityError` · 내림 나눗셈 그룹 | r3에서 R2-02~04 PASS, R2-01은 R3-01로 이어짐 |
| r3 (12-08) | R711-R3-01 복구 중 이중 예외의 부분 일일 결과 + 반영 표시 저장 | 일일 결과 복사본 계산 후 반영 표시와 동시 확정 · `roomFailed`의 정산 재진입 제거 · 재접속 반영을 `roomOperation` 안에서 | r4 PASS |
| r4 (12-08) | 없음(집중 검증 PASS) | — | — |

**실행 주체별 최종 결과 (최신 코드 = 3차 보완 후)**

| 실행 | 검사 | 결과 |
| --- | --- | --- |
| Claude Code | 타입 검사 · 서버 전체 · 모바일 전체 | 통과 · 503/503 · 190/190 |
| Claude Code | `settlement-commit`(실제 프로세스 종료·재시작 포함) · `settlement-faults` · `quarantine-leave` · `friend-stats` | 28 · 19 · 4 · 11 통과 |
| Claude Code | Codex `independent-r3.test.mjs` 재사용 · 변경 전 코드 대조 | 12/12 · R3 회귀 8개 모두 실패(결함 재현 1건, 나머지는 새 장애 지점 부재) |
| Codex (r4 직접) | 타입 검사(server·mobile·shared) · 제품 집중 테스트 97개 · `independent-r3` 12 · 실제 프로세스 검사 8(자식 프로세스 34회) · 새 `focused-r4` 7 · 저장본 지급 감사 8조건 · `git diff --check` | 모두 통과 |
| Codex (r4 재사용) | Claude의 서버 503·모바일 190 로그 확인 | Codex가 직접 실행한 결과 아님 |

**최신 코드에서 재실행하지 않은 검사(이전 코드 결과를 최신으로 표기하지 않음)**

- 독립 엔진 2,000핸드(seed 710048): Claude는 2차 재수정 코드(12-07), Codex는 r3 사본(R2 보완 코드)에서 실행해 통과. 3차 보완은 로비의 결과 기록 경로만 바꿨고 엔진은 바꾸지 않았지만, 최신 코드로 재실행하지 않았다.
- 브라우저 E2E(좌석·게임·정원·베팅·메뉴 승인): Claude가 2차 재수정 코드(12-07)에서 통과. 최신 코드로 재실행하지 않았다.
- 칩 상한·SQL 정밀도 전수(91,000핸드 등)·UI/브랜드 검사: r2/r3 시점 결과. 최신 코드로 재설계·재실행하지 않았다.

**미검증(후속 항목):** 운영 서버·DB, 실기기(FT-TEST-013), 두 SQLite 파일의 서로 다른 시점 백업·복원(FT-OPS-014), 자정 경계(FT-TEST-015), 상태 복제·추가 저장 성능(FT-TEST-016), 구버전 큰 전적 표시(FT-TEST-014), 디스크 손상·OOM 전수 장애 주입, 외부에서 오래 잡은 엔진 객체 참조. 기존 간헐 테스트 FT-BUG-017(UUID)·FT-BUG-028(하트비트), CI `feature/**` 누락(FT-OPS-013).

## 2026-12-08 7-1 후속 CI·테스트 환경 정비 (Claude Code)

Windows 11 · Node 24.19.0 · `feature/seat-management` `6b1c80a` + 미커밋. 제품 코드 변경 없음. 사용자 승인·Codex 집중 검증 전(VERIFIED 아님).

| 항목 | 변경 전 | 변경 후 |
| --- | --- | --- |
| FT-BUG-017 `runout` | 핸드 id를 `0000013d-…`로 고정(시험용 선행 모듈)하면 9개 중 1개 실패, 30회 0/30 | 구조적 카드 위치 검사. 같은 조건 10/10, 30회 30/30, 일반 30/30 |
| FT-BUG-028 `mobile-client` 하트비트 | Codex 지연 조건(220→800ms 대기)에서 실패, 30회 0/30 | 서버 요청 기록·상태 이력으로 판정. 일반 30/30(28초), slow-timers×3 30/30(62초), Codex 지연 30/30(28초). 파일 종료 시 남은 소켓·타이머 없음 |
| 고의 결함(저장소 밖 사본) | — | 리버 전원 공개·추가 필드 유출 → 새 runout 실패, 어긋난 pong 수락·정상 pong 거부 → 새 하트비트 실패(후자는 기존 검사 통과), 홀수 칩 분배 변경 → 엔진 오라클 hand 1 실패, 재시작 반영 비활성 → process-restart 실패, 전적 인덱스 변경 → storage-format 실패. 원본 복구 확인 |

| 최종 실행 | 결과 |
| --- | --- |
| `npm run typecheck` | 통과(9초) |
| 서버 `node --test test/*.test.ts` | 514/514(44초). 503 + runout 1 + 하트비트 1 + settlement-commit R4 6 + storage-format 3 |
| 모바일 | 190/190(24초) |
| 엔진 오라클 seed 710048·2,000핸드 | PASS(6.6초), Codex r1 기록과 수치 일치 |
| `test/deep/process-restart.test.ts` | 8/8(16초): 7개 종료 지점 + 시작 중 4회 연속 종료 |
| CI YAML 파싱·브랜치 필터 모의 | `feature/seat-management`·`feature/a/b` 포함, `deploy/web-staging`·`features/x` 제외 |
| `git diff --check` | 통과 |

미검증: GitHub Actions 실제 실행(push 안 함), Linux에서의 2·3단계, 실기기 체크리스트(전 항목 미실행), UI·E2E 재실행(범위 밖).

### 2026-12-08 Codex 독립 검증 발견 사항 보완 (F71-01~03, Claude Code)

Codex 7-1 후속 검증(`FT-BUG-017` PASS, `FT-BUG-028` CONDITIONAL, `FT-TEST-013` 문서 FAIL, 검사기 편입 CONDITIONAL)의 세 발견 사항만 보완했다. 제품 코드 변경 없음. 서버 전체 회귀는 이번에 재실행하지 않았다(직전 514/514 유지, 이번 변경은 테스트 2개 파일·문서).

| ID | 변경 전 | 변경 후 | 확인 |
| --- | --- | --- | --- |
| F71-01 하트비트 close 대기 | `once(socket,'close')`를 제한 없이 대기. close 누락 결함 주입 시 테스트가 반환하지 않아 외부 10초 제한으로 종료(Codex `mutation-no-close.log`) | `closeWatch`: 종료를 미리 기록하고 `wait`가 4초(serverLog.until·state.wait와 같은 기준) 안에 안 오면 `Socket close timeout (4 s)` 오류. 타이머·리스너는 성공·실패 모두 해제 | close 누락 주입(Codex `heartbeat-mutation.mjs` 재사용): 4.3초에 테스트 자체 오류로 실패, 종료 시 남은 핸들 0. 일반 10회 220/220(48초), slow-timers×3 10회 220/220(133초), 모두 남은 핸들 0 |
| F71-02 PWA 체크리스트 정원 | `web-device-checklist.md` "최대 6명", 회전 "6인 좌석" | 착석 정원 2~10(기본 6)·착석 최대 10·입장 최대 20(10+10)·21번째 거절·중복 좌석 없음. `seat-playtest-checklist` 2.3에 중복 좌석 없음 명시, 이 문서 수동 점검 절의 "최대 6인" 갱신 | 전 항목 미실행 유지. 과거 시점 기록(체크리스트 2.1 "2026-11-23 상태", staging 계획)은 그대로 둠 |
| F71-03 재시작 검사 타이머 | `exitCode`의 10초 제한 타이머가 정상 종료 뒤에도 남아 파일 전체 약 16초. 추가 발견: 제한 시간 초과 경로에서 폴더 삭제 훅이 서버 종료 훅보다 먼저 실행돼(Windows 파일 잠금) 임시 폴더가 남고 살아 있는 자식 때문에 실행이 끝나지 않음 | 제한 타이머를 결과와 무관하게 해제. 테스트별 서버 목록을 두어 정리 시 서버를 모두 종료한 뒤 폴더 삭제(`maxRetries` 5). 제한 시간·검사 기대값 불변 | 정상 8/8 3회 각 5.9초(변경 전 15.9초), 남은 핸들·자식·폴더 0. 제한 시간 초과 경로(결과 미반영 결함 주입): 변경 전 150초 외부 제한까지 매달림·폴더 2개 잔존 → 변경 후 21초에 2건 실패로 종료·폴더 0·자식 0. node 테스트 제한 시간 초과 시에도 `t.after`가 실행됨을 별도 확인. `settlement-commit` 크래시 서버 사용 검사 10/10 |

기타: `npm run typecheck` 통과, `git diff --check` 통과. 이전 실행에서 남은 `tablemate-process-*` 임시 폴더 10개(SQLite만 포함, 결함 주입 실행분)는 삭제했다. 재실행하지 않은 항목: UUID 검사, 엔진 2,000핸드, SQL 정밀도, 모바일 전체, UI·브라우저 E2E, 서버 전체(514/514 기준).

### 2026-12-08 7-1 후속 마감 (사용자 승인)

Codex F71 최종 집중 재검증 PASS 확인 후 사용자 승인. 상태: FT-BUG-017·FT-BUG-028 VERIFIED, FT-TEST-013 체크리스트 작성 VERIFIED(실기기 실행 미검증), FT-OPS-013 LOCAL PASS(GitHub Actions 실제 실행 확인 후 VERIFIED). 심층 검사기(엔진 오라클·실제 프로세스 재시작) 편입 완료, F71-01~03 해결. 자료 [보존본](verification/7-1-followup/README.md).

| 실행 주체 | 검사 | 결과 | 비고 |
| --- | --- | --- | --- |
| Claude | 서버 전체 | 514/514 | **F71 보완 이전** 실행(이후 테스트 2개 파일만 변경, 재실행 안 함) |
| Claude | 모바일 전체 | 190/190 | F71 보완 이전 실행 |
| Claude | 엔진 오라클 seed 710048·2,000핸드 | PASS | 6.6초 |
| Claude | 하트비트 `mobile-client` 반복 | 보완 전 30회×3환경 통과, F71-01 후 일반 10회·지연 10회 각 220/220 | close 누락 주입 시 4초 자체 실패 |
| Claude | 실제 프로세스 재시작(F71-03 후) | 8/8 ×3회, 각 5.9초 | 제한 시간 초과 경로 정리 확인 |
| Codex | 초기 집중 검사 | 69/69 | runout 10·mobile-client 22·settlement-commit 34·storage-format 3 |
| Codex | 독립 엔진 | 2,000핸드 + 150핸드(다른 seed) PASS | |
| Codex | F71 최종 집중 재검증 | PASS | 하트비트 일반·지연 각 66/66, closeWatch 독립 3/3, 재시작 8/8(7.3초), settlement-commit 34/34, TypeScript·`git diff --check` PASS, 의도적 장애에서 자체 실패·자원 정리 |

마감 시 재실행하지 않은 검사: 서버·모바일 전체, UUID, 엔진, SQL 정밀도, UI·브라우저 E2E. 미검증: GitHub Actions 실제 실행(push 후 확인), Linux 집중·심층 실행, 실기기 전 항목.

GitHub Actions(마감 커밋 `025a047` push, 2026-12-08): Check project(47963449971) success — typecheck, 서버 514/514(심층 검사 미포함), 모바일 190/190, mobile export, Pages fixture build. Verify server image(47963449957) success — Compose 인증 환경 검사, 로컬 이미지 빌드, 설정 누락 거부, 동적 포트·health·재시작, 프록시 설정. 배포·레지스트리 push 단계 없음. FT-OPS-013 VERIFIED. 이 문서 갱신 커밋의 CI는 별도 실행(보고 참조).

## 2026-12-08 7-2-1 FT-BUG-029 App 루트 렌더링 최적화 (Claude Code)

Windows 11 · Node 24.19.0 · Chrome 158.0.8127.108(headless, Playwright) · `feature/seat-management` `1ea3831` + 미커밋. 서버·게임 규칙·UI 변경 없음. 아래 Claude 측정은 Codex 독립 검증·사용자 승인 전 기록이다(2026-12-08 VERIFIED — [최종 요약](#7-2-1-최종-검증-요약마감-2026-12-08-ft-bug-029-verified)). **실기기·네이티브 앱에서 측정하지 않았으므로 실제 모바일 성능 개선은 확정하지 않는다.**

측정 방법: `node scripts/measure-client-render.cjs`([스크립트](../scripts/measure-client-render.cjs), 7-2-6 재사용). 실제 `App.tsx`를 esbuild로 묶은 production React(축소 없음, Expo export 산출물 아님), 127.0.0.1 로컬 서버(`autoSeat`)·WebSocket 봇, `authClient`만 로컬 대역(Supabase 통신 없음). 뷰포트 390×844, 장면마다 3초 안정 후 30초 표본, 2회 반복(평균) + 4배 CPU 제한(home·lobby·game6-static·game6-active 1회). 계측: 이름 붙은 컴포넌트 렌더 카운터(번들에 삽입, 렌더 1회당 속성 증가 1회), React commit 수(DevTools 훅), CDP `Performance.getMetrics`(TaskDuration=메인 스레드 사용, ScriptDuration, 강제 GC 후 JSHeapUsedSize), 타이머 래퍼(활성 interval·timeout·rAF), 클릭(pointerup)→화면 변화 지연(rAF마다 확인). 계측 비용은 변경 전후 동일. 정적 게임 = A 차례에서 아무도 행동하지 않음(차례 120초), 진행 게임 = 봇 300ms 후 체크/콜·A도 체크/콜·다음 판 1.5초(카드 공개·정산 포함). 결과 원본: `.qa-web/perf-7-2/`(로컬, 커밋 안 함).

변경 전(HEAD) → 후, 분당 값(2회 평균):

| 장면 | App 루트(Screens) | GameScreen | 좌석(Seat) | commit | CPU % | 스크립트 ms | 힙 MB | interval(ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 로그인(닉네임 설정) | 486 → 0 | — | — | 486 → 0 | 2.56 → 0.23 | 1332 → 50 | 14.9 → 12.3 | 16/250/10000 → 16/10000 |
| 홈 | 486 → 0 | — | — | 486 → 0 | 2.95 → 0.21 | 1568 → 46 | 15.5 → 12.9 | 16/250/10000 → 16/10000 |
| 친구 목록 | 486 → 0 | — | — | 486 → 0 | 3.23 → 0.21 | 1682 → 47 | 16.0 → 13.4 | 250 제거 |
| 친구 전적 | 486 → 0 | — | — | 486 → 0 | 2.66 → 0.23 | 1440 → 53 | 15.7 → 13.3 | 250 제거 |
| 프로필 | 486 → 0 | — | — | 486 → 0 | 2.78 → 0.22 | 1483 → 50 | 15.4 → 13.1 | 250 제거 |
| 방 생성·설정 | 486 → 0 | — | — | 486 → 0 | 3.65 → 0.23 | 2026 → 50 | 16.4 → 13.7 | 250 제거 |
| 대기실 | 246 → 0 | — | — | 246 → 0 | 2.48 → 0.21 | 1315 → 45 | 17.0 → 14.2 | 16/250/5000/10000 → 16/5000/10000 |
| 2인 정적 | 246 → 0 | 300 → 60 | 300 → 60 | 306 → 60 | 3.78 → 0.97 | 1961 → 360 | 18.5 → 16.5 | 동일(16/250/250/5000/10000) |
| 6인 정적 | 246 → 0 | 300 → 60 | 1499 → 300 | 306 → 60 | 4.37 → 1.19 | 2213 → 451 | 19.4 → 19.0 | 동일 |
| 10인 정적 | 246 → 0 | 300 → 60 | 2698 → 540 | 306 → 60 | 4.71 → 1.32 | 2420 → 482 | 20.3 → 20.0 | 동일 |
| 관전 6인 정적 | 246 → 0 | 300 → 60 | 1798 → 360 | 306 → 60 | 4.30 → 1.04 | 2229 → 394 | 19.1 → 17.1 | 동일 |
| 2인 진행 | 577 → 333 | 728 → 450 | 652 → 372 | 5635 → 6186 | 12.48 → 11.06 | 4775 → 3619 | 18.7 → 17.7 | 동일 |
| 6인 진행 | 497 → 257 | 581 → 297 | 2796 → 1335 | 3009 → 2850 | 12.79 → 9.31 | 5346 → 3331 | 20.1 → 18.2 | 동일 |
| 10인 진행 | 475 → 235 | 552 → 257 | 4810 → 2155 | 2078 → 1974 | 13.03 → 9.44 | 5714 → 3538 | 19.1 → 18.9 | 동일 |
| 관전 6인 진행 | 439 → 200 | 502 → 209 | 3008 → 1252 | 2743 → 2815 | 9.96 → 7.11 | 4348 → 2568 | 19.5 → 17.7 | 동일 |
| 홈 CPU×4 | 455 → 0 | — | — | 455 → 0 | 12.99 → 0.39 | 7462 → 86 | 15.5 → 12.9 | 250 제거 |
| 대기실 CPU×4 | 240 → 0 | — | — | 240 → 0 | 11.06 → 0.45 | 6240 → 116 | 17.0 → 14.2 | 250 제거 |
| 6인 정적 CPU×4 | 245 → 0 | 301 → 60 | 1456 → 300 | 307 → 60 | 20.15 → 5.14 | 11136 → 2308 | 19.4 → 19.1 | 동일 |
| 6인 진행 CPU×4 | 473 → 236 | 544 → 276 | 2641 → 1240 | 1858 → 2302 | 50.26 → 39.26 | 23837 → 15684 | 18.5 → 20.0 | 동일 |

- 정적 게임의 GameScreen 분당 60회 = 남은 초 표시가 바뀌는 횟수(초당 1회)이며 필요한 갱신이다. 게임 중 250ms interval 2개(오디오 시계·표시 시계)는 남지만 값이 바뀌지 않으면 렌더하지 않는다.
- 진행 게임 commit 수는 같은 코드에서도 회차마다 크게 다르다(6인 진행 변경 전 1354·1671). 같은 순서로 번갈아 3회씩 다시 잰 6인 진행(변경 전 코드는 HEAD 사본): ×1 commit 1597→1478, CPU 12.5→9.1%, 액션 지연 중앙값 25.5→19.8ms(각 18회) / ×4 commit 881→973, CPU 55.4→39.4%, 액션 지연 중앙값 106.1→105.6ms. ×4에서 commit이 늘어난 것은 계측하지 않은 컴포넌트(애니메이션·Pressable)의 갱신이며, 같은 구간 16ms tick 수도 916→976으로 늘어 메인 스레드 여유가 생겨 처리된 프레임이 늘어난 것으로 본다(원인 추정, 컴포넌트별 commit 원인은 미계측). 지연 악화는 없음.
- 화면 전환 지연(클릭→화면 변화): 친구 18→19ms, 전적 7→7ms, 프로필 13→13ms, 방 설정 14→16ms, 대기실 32→33ms(1~2ms 차이는 회차 편차 범위). 게임 액션 지연 2인 20→21ms, 6인 21→21ms, 10인 25→24ms.
- 개발 모드(React development) 측정은 하지 않았다(`--dev`로 가능). production React profiling 빌드(`--profiling`) commit 시간도 미측정. 수치는 이 PC·headless Chrome 기준이다.

수명 주기(`--lifecycle`, 같은 페이지에서 새로고침 없이 반복):

| 항목 | 변경 전 | 변경 후 |
| --- | --- | --- |
| 홈 시작 interval | 16/250/10000 | 16/10000 |
| 친구 화면 10회 왕복 후 | 16/250/10000 | 16/10000 |
| 방 생성·나가기 5회(방 안 / 후) | 16/250/5000/10000 / 16/250/10000 | 16/5000/10000 / 16/10000 |
| 6인 게임 입장·나가기 5회(게임 중 / 후) | 16/250/250/5000/10000 / 16/250/10000 | 16/250/250/5000/10000 / 16/10000 |
| 반복 후 대기 timeout·rAF | 0 · 0 | 0 · 0 |
| 힙(GC 후, 시작→끝) | 15.13 → 17.88MB | 13.01 → 16.14MB |
| 백그라운드 10초(내 차례, 6인): 렌더 Screens·GameScreen·Seat | 82 · 92 · 460 | 2 · 2 · 10(숨김 전환 1회) |
| 백그라운드 10초: 스크립트 · 250ms tick | 639ms · 80 | 29ms · 40(표시 시계는 즉시 반환) |
| 복귀 직후 남은 초(기대 109) | 109, 20.8ms 뒤 108 | 첫 프레임(13.9ms) 108. 같은 작업 안 동기 읽기는 118(직전 값) |

백그라운드는 페이지 안에서 `document.visibilityState`·`visibilitychange`로 흉내 냈다(React Native Web `AppState`가 읽는 값). 실제 브라우저 탭 숨김의 타이머 제한·네이티브 앱 백그라운드는 확인하지 않았다. 반복 중 timer 누적은 전후 모두 없음. 힙은 전후 모두 약 3MB 늘었으며(방·채팅 상태 보존 여부 미분석) 이번 변경과의 관련은 확인되지 않음.

회귀:

| 실행 | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| 모바일 `npm test --workspace=@boardgame/mobile` | 198/198(기존 190 + 신규 `render-clock.test.cjs` 8). `game-ui.test.cjs` 하네스에 새 모듈 `useDisplayClock`을 실제 소스로 연결(기존 단정 변경 없음) |
| 서버 `node --test test/*.test.ts` | 514/514(44초). 서버 코드 변경 없음 |
| 고의 결함(저장소 밖 사본) | HEAD 코드 → 신규 5개 실패, 오디오 시계 차단(경고음 미재생) → 1개, 표시 시계 갱신 차단 → 1개, 매 tick 갱신 → 2개, 같은 상태 복원도 갱신 → 2개. 복구 후 8/8 |
| 브라우저 E2E(변경 후 코드) | `test-game-e2e` 4인 7핸드·결과 순서 16/16·오류 0(58초), `test-seat-e2e` 29/29(좌석 보류·재접속·리바이), `test-betting-e2e` 34(예약·베팅), `test-capacity-e2e` 27(2·6·10인 정원), `test-social-e2e` 65(반응·래빗·공개), `test-ingame-ux` 128/128·페이지 오류 0(364초) |
| `git diff --check` · 신규 파일 끝 공백 | 통과 · 0 |
| 엔진 2,000핸드 · 재시작 심층 검사 | 미실행(엔진·정산 코드 변경 없음, 지시 범위) |

### 7-2-1 최종 검증 요약·마감 (2026-12-08, FT-BUG-029 VERIFIED)

2026-12-08 사용자 최종 승인. Codex 독립 검증 PASS(Windows·headless Chrome 로컬 검증 범위). 기준 `1ea3831` + 7-2-1 미커밋 구현, 마감 단계에서 제품 코드 추가 수정 없음. R656-03(전체 리렌더링)·R71-04의 렌더링 관련 개선 완료. 다음 7-2-2 오디오 초기화 최적화는 사용자 지시 대기(7-2-3 진단 로그도 미착수). 측정 자료: [검증 자료 보존본](verification/7-2-1/README.md)(Claude·Codex 보고서·성능 요약·처리량 정규화·수명 주기 결과·Codex 실행 스크립트, 사용자 이름 마스킹). 원본은 Claude `.qa-web/perf-7-2/`(로컬, 커밋 안 함)와 Codex 검증 작업 폴더(저장소 밖).

**측정 주체 구분.** 위 절의 표는 Claude 측정(장면당 30초, 2회 평균, 분당 환산), 아래 표는 Codex 측정(장면당 20초, HEAD A1 → 최신 B1 → 최신 B2 → HEAD A2 ABBA 교차, 버전별 2표본 평균, 20초 구간 원수치). 두 측정은 구간·환산이 달라 수치를 직접 합치지 않는다.

Codex 대표 측정(변경 전 HEAD → 변경 후):

| 장면 | Screens 렌더 | GameScreen 렌더 | Seat 렌더 | CPU proxy % | JS 스크립트 ms | GC 후 heap MB |
| --- | --- | --- | --- | --- | --- | --- |
| 홈 | 162 → 0 | 0 → 0 | 0 → 0 | 2.99 → 0.21 | 521.5 → 14.5 | 15.46 → 12.95 |
| 대기실 | 82 → 0 | 0 → 0 | 0 → 0 | 2.58 → 0.22 | 442 → 16 | 16.91 → 14.19 |
| 6인 정적 | 82 → 0 | 100 → 20 | 500 → 100 | 4.18 → 1.25 | 719 → 161 | 19.33 → 18.98 |
| 10인 진행 | 161 → 80 | 186.5 → 87 | 1629 → 729 | 13.21 → 9.35 | 1894 → 1174.5 | 18.88 → 18.71 |
| 6인 진행 CPU×4 | 159 → 81.5 | 179.5 → 93.5 | 872.5 → 427.5 | 55.49 → 40.64 | 8827.5 → 5825.5 | 18.39 → 18.07 |

처리량 정규화(Codex, 격리 사본의 서버 수락 액션·완료 핸드 관찰 카운터, 양쪽 동일 적용·제품 정산 변경 없음):

| 장면 | 수락 액션 · 완료 핸드 | GameScreen 렌더/액션 | 메인 스레드 busy ms/액션 | 액션 화면 반영 지연 중앙값 |
| --- | --- | --- | --- | --- |
| 10인 진행 | 65 → 64 · 1 → 1 | 2.87 → 1.36 | 41.00 → 29.28 | 22.1 → 23.0ms |
| 6인 진행 CPU×4 | 58.5 → 59.5 · 2 → 2 | 3.07 → 1.57 | 192.57 → 139.81 | 102.8 → 105.2ms |

백그라운드·수명 주기(Codex, `--lifecycle` 재사용): 모의 숨김 10초 동안 Screens 82→2, GameScreen 92→2, Seat 460→10, 스크립트 647→31ms(변경 후 오디오 시계 정지, 표시 시계는 활성 검사 후 즉시 반환). 복귀 후 다음 관찰 프레임(약 17.9ms)에 현재 값 반영. 친구 왕복 10·방 생성/나가기 5·6인 게임 입장/나가기 5 오류 0, 반복에 따른 timer·rAF 누적 없음, 홈 interval 16/250/10000 → 16/10000. 실제 App 브라우저 검사(음소거·계정 종료·unmount 후 timer 정리) PASS·페이지 오류 0.

측정 조건과 한계:
- 20초 측정, ABBA 교차 실행, 버전별 2표본(Codex). Claude는 30초 × 2회 + 6인 진행 교차 3회.
- CPU 지표는 Chrome 메인 스레드 busy proxy(TaskDuration/경과 시간)이며 OS 전체 CPU·전력이 아니다. heap은 강제 GC 후 JavaScript heap(프로세스 RSS 아님).
- 개선은 이름이 `App`인 바깥 컴포넌트가 아니라 `App.tsx`의 `Screens`와 그 하위 트리 렌더링이다(바깥 `App`은 전후 모두 0회).
- 실제 모바일 전력·발열·배터리 개선은 확정하지 않는다(실기기·네이티브 앱 미측정, FT-TEST-013).
- 실제 브라우저 탭 숨김은 미검증(headless에서 다른 탭 전환 시에도 visible 유지). 백그라운드 근거는 `visibilitychange` 모의와 hook `AppState` 모의 검사이며 실제 탭 숨김 검증과 구분한다.
- 일부 액션 지연은 소폭 증가(Codex 10인 +0.9ms, CPU×4 +2.4ms). 표본 2회라 지연의 유의한 개선·악화를 통계적으로 확정하지 않는다. 렌더·CPU 감소 방향은 처리량 정규화 후에도 일관.
- Claude 측정의 6인 진행 CPU×4 commit 증가(881→973)와 반복 후 heap 증가 차이는 Codex 재측정에서 재현되지 않았다(commit 682.5→516, heap 18.39→18.07MB). 원인은 확정하지 않는다. 수명 주기 반복 전후 heap 증가(HEAD +2.77MB, 최신 +3.19MB)는 양쪽 공통이며 누수 여부는 미확정.
- 측정은 로컬 서버·WebSocket 봇·로컬 인증 대역 기준이며 운영 네트워크·실사용 분포를 대표하지 않는다.

검증 결과(실행 주체 구분):

| 주체 | 실행 | 결과 |
| --- | --- | --- |
| Claude | TypeScript | PASS |
| Claude | 서버 전체 | 514/514 |
| Claude | 모바일 전체 | 198/198 |
| Claude | 브라우저 E2E 6종(game·seat·betting·capacity·social·ingame-ux) | PASS |
| Codex | 관련 테스트(render-clock·game-ui·audio-hook·card-animation·card-chip·check-audio·fold-reveal·sound-settings 41, game-information·social-ui 31) | 72/72 |
| Codex | 독립 시간·오디오·카드 경계 검사 | 8/8 |
| Codex | TypeScript(server·mobile·shared) | PASS |
| Codex | Expo web export | PASS(로컬 export, 배포·실기기 성공 의미 아님) |
| Codex | 고의 결함 검출(오디오 callback 차단·표시 갱신 차단·매 tick 갱신·restore 동일성 제거) | 4종 모두 검출 |

Codex는 서버 514·모바일 198·E2E 6종을 재실행하지 않고 Claude 결과를 재사용했다. 엔진 2,000핸드·재시작 심층 검사는 양쪽 모두 미실행(엔진·정산 무변경).

## 2026-12-08 7-2-2 FT-BUG-030 오디오 초기화·자원·유휴 tick 최적화 (Claude Code)

상태 **IMPLEMENTED**(Codex 독립 검증·사용자 승인 대기, VERIFIED 아님). 기준 HEAD `cc40c81`. 원본 자료·측정 도구: [검증 자료 보존본](verification/7-2-2/README.md). 7-1 사전 조사 R71-11 원문은 저장소 문서에 없어(R71-04와 같은 상황) 지시서 기술과 현재 코드를 기준으로 조사했다.

### 기존 구조 (HEAD 코드 확인)

`App.tsx`의 `Screens`가 모든 화면에서 `useGameAudio`를 호출하고, 훅은 `useAudioPlayer` 16개를 무조건 만들었다(웹: 플레이어마다 `new Audio(uri)` 1개 → 즉시 파일 요청·디코딩, 네이티브: 플레이어마다 네이티브 객체·자산 로딩). App 시작부터 종료까지 유지하고 unmount 때만 해제. 16ms `setInterval(scheduler.tick)`도 App 마운트부터 항상 동작(백그라운드 포함). 효과음은 손(`hand`)이 있고 연결·전경·소리 켜짐일 때만 재생되며 게임 화면 밖(로그인·홈·친구·전적·프로필·대기실)에서 쓰는 소리는 없다. 미리 듣기(`preview`)는 제품 UI에서 호출하지 않는다(테스트 전용 경로). 사운드 설정 창은 게임 화면에만 있다.

| 플레이어(레인) | 자산 · 크기 | 재생 이벤트 |
| --- | --- | --- |
| deal(board) | deal-user.wav 31.8KB | 새 핸드 배분 |
| flopReveal·turnReveal·riverReveal(board) | deal-user.wav (같은 파일, 각자 플레이어) | 보드 공개 |
| cardShow(flip) | deal-user.wav | FT-UI-026 공개·숨기기·재공개 |
| check(action) | check-user.wav 63.6KB | 체크 |
| call·bet(action) | bet-user.wav 36.1KB (각자 플레이어) | 콜·베팅 |
| raise(action) | raise-user.wav 67.8KB | 레이즈 |
| fold(action) | cards-fold.wav 61.2KB | 폴드 |
| allIn(action) | allin-user.wav 85.3KB | 올인 |
| potCollect(result) | pot-collect.wav 73.6KB | 팟 획득 |
| victory(result) | win.wav 83.8KB | 내 승리 |
| shuffle(result) | shuffle-user.wav 501.8KB | 다음 핸드 셔플(5초 창) |
| myTurn(notice) | turn.wav 42.4KB | 내 차례 |
| warning(notice) | warning.wav 39.7KB | 차례 5초 경고 |

고유 파일 11개 1,061KB, 웹 요청은 요소마다 따로 나가 16요청 1,221KB(같은 파일 deal-user 5회·bet-user 2회). 재사용 방식: 효과음마다 플레이어 1개를 멈추고 처음부터 다시 재생. 웹 expo-audio는 `currentStatus.isLoaded`가 항상 true라 미로딩 요소도 바로 `play()`되고 로딩 후 재생된다. 네이티브는 `isLoaded`가 false인 동안 scheduler가 기존 대기 한도(`maxWaitMs`, 액션·보드 500ms) 안에서 기다린다.

**초기화 비용의 원인:** ① 게임 밖 화면에서도 App 시작 즉시 16개 플레이어·1.2MB 다운로드·디코딩(음소거여도 동일). ② 할 일이 없어도 16ms tick이 분당 3,750회(백그라운드 10초에도 628회).

### 변경

- 신규 `src/services/audioPlayers.ts` `AudioPlayerPool`: 효과음별 플레이어를 동기적으로 한 번만 생성(같은 효과음 중복 생성 불가), 생성 실패는 보관하지 않고 다음 요청에서 재시도, `release()`로 일괄 해제.
- `useGameAudio`: `useAudioPlayer` 16개 → `createAudioPlayer`(같은 생성 경로, 같은 자산·순서). 인자 `inRoom`·`accountId` 추가(App이 `!!room.room`, `account.user?.id` 전달). **방에 처음 들어갈 때(대기실·초대·재접속, 소리 켜짐) 16개 준비 → 방을 나가도 유지·재사용 → 계정 변경(로그아웃·다른 계정)과 unmount에서 해제.** 입장 시 음소거면 만들지 않고 소리를 켤 때 만든다. 음소거·백그라운드에서는 해제하지 않는다(반복 시 재생성 방지). 준비는 첫 스냅샷 표시보다 먼저 실행(같은 커밋).
- `AudioScheduler`: 선택적 `TickTimer`를 받으면 대기·재생 중인 cue가 있을 때만 16ms 타이머를 직접 켜고, 둘 다 비면 즉시 끈다(중복 타이머 없음, `dispose()`). 타이머를 주지 않으면 기존처럼 소유자가 `tick()` 호출(서버 테스트 등 기존 호출자 동작 불변). 활성 구간의 16ms 주기·대기 한도·결과 레인 400ms 양보·셔플 페이드 계산은 그대로.
- 사운드 정책·자산·볼륨·레인·우선순위·카드 공개 정책·silent restore·애니메이션·UI 무변경. 신규 의존성 없음.

**해제 방식 검토(측정 근거):** 1차안(방 퇴장 시 해제)은 재입장마다 16개 파일을 다시 받았다(재입장 10회 누적 176요청·13.4MB, ETag 304 재검증 0회 — Chrome 미디어 요청이 캐시 재검증으로 처리되지 않음). 그래서 제한적 재사용으로 바꿨다: 재입장 10회 누적 16요청·1.2MB, 잔존 요소 항상 16개 이하. 대가: 한 번 방에 들어간 뒤에는 홈에서도 16개가 남는다(변경 전과 같은 수, 누적 없음). 1차안 측정은 보존본의 `*-superseded` 파일.

### 측정 (변경 전 HEAD `cc40c81` → 최종, 장면당 20초 × 2회 평균, 실제 소리 활성 조건 포함)

| 장면 | 오디오 요소(생성/잔존) | 오디오 요청·KB | 16ms 호출/분 | CPU proxy % | 스크립트 ms/분 |
| --- | --- | --- | --- | --- | --- |
| 로그인·홈·친구·전적 | 16/16 → 0/0 | 16·1,221 → 0·0 | 3,749 → 0 | 0.20~0.21 → 0.03~0.04 | 42~48 → 0 |
| 홈 CPU×4 | 16/16 → 0/0 | 16·1,221 → 0·0 | 1,114 → 0 | 0.46 → 0.09 | 108 → 3 |
| 대기실 | 16/16 → 16/16 | 16·1,221 → 16·1,221 | 3,749 → 0 | 0.21 → 0.04 | 48 → 6 |
| 홈·대기실 음소거 | 16/16 → 0/0 | 16·1,221 → 0·0 | 3,749 → 0 | 0.24~0.27 → 0.03~0.04 | 52~67 → 0~6 |
| 6인 정적(내 차례 대기) | 16 → 16 | 동일 | 3,749 → 0 | 1.19 → 1.04 | 457 → 412 |
| 6인 진행 | 16 → 16 | 동일 | 3,724 → 3,614 | 8.32 → 8.09 | 2,852 → 2,791 |
| 10인 진행 | 16 → 16 | 동일 | 3,713 → 3,571 | 9.01 → 8.30 | 3,102 → 2,928 |
| 관전 6인 진행 | 16 → 16 | 동일 | 3,734 → 3,609 | 6.50 → 5.95 | 2,221 → 2,084 |
| 진행 중 입장 6인 | 16 → 16 | 동일 | 3,728 → 3,625 | 7.95 → 7.46 | 2,626 → 2,546 |
| 6인 진행 음소거 | 16/16 → 0/0 | 16·1,221 → 0·0 | 3,727 → 0 | 8.10 → 7.70 | 2,758 → 2,692 |
| 6인 진행 CPU×4 | 16 → 16 | 동일 | 2,030 → 2,026 | 37.96 → 34.14 | 14,367 → 13,365 |

- 진행 게임에서는 봇이 300ms마다 행동해 효과음이 거의 끊이지 않으므로 16ms tick이 필요한 구간이며 호출 수는 약 3% 줄었다(소리 사이 빈 구간만). 진행 게임 CPU 차이(-0.2~-0.7%p, CPU×4 -3.8%p)는 2회 표본이라 확정하지 않는다.
- GC 후 JS heap 차이는 0.15MB 이하(미디어 버퍼는 JS heap 밖이라 측정 불가).
- 재생 수(봇 행동에 따른 변동)는 6인 진행 91→93, 10인 88→88, 관전 79→79, 진행 중 입장 92→92 — 누락 없음.

**첫 효과음과 재생 지연(웹 `play()`→`playing` 이벤트 기준, 스피커 출력 아님):**
- 연속 효과음 `play()`→`playing` 중앙값 1.4~1.8ms → 1.4~1.8ms, WebSocket 수신→`play()` 중앙값 7.0~8.1 → 7.5~7.8ms(변화 없음).
- **첫 배분음(입장 직후 수십 ms 안에 핸드 시작하는 최악 조건): 플레이어가 아직 로딩 중일 때 `play()`가 호출됨(게임 장면 1회차마다 1건), 수신→`playing` 합계 중앙값 71.7 → 93.4ms(약 +22ms, 9표본).** 소리는 누락되지 않았고 기존 대기 한도(500ms) 안이다. 측정 장면은 봇 방장이 입장 확인 즉시 시작하는 인위적 조건이며, 실제로는 대기실에서 방장이 시작 버튼을 누르기까지 시간이 있어 미리 로딩된다(대기실 장면의 가장 느린 로딩 완료 174~207ms). 진행 중 입장은 첫 소리 지연 변화 없음(26.3/8.0 → 26.4/12.3, 24.7/7.5ms). 네이티브는 미로딩 동안 재생 대기 → 500ms 안에 로딩되지 않으면 기존 규칙대로 생략되며 실기기 로딩 시간은 미측정. 대응 후보: 입장 요청 시점(연결 중)으로 준비 앞당기기, 첫 핸드 소리(deal·myTurn) 우선 생성.

**수명 주기(`--audio --lifecycle`, 같은 페이지에서 반복):** 친구 10회 후 오디오 요소 0·타이머 `[10000]`(변경 전 16개·`[16,10000]`) · 방 생성/퇴장 5회 · 게임 입장/퇴장 5회 · 게임 중 음소거 ON/OFF 10회 동안 잔존 16·생성 누적 16·요청 누적 16(1,221KB), 16ms 타이머는 소리가 날 때만 · 모의 백그라운드 10초 16ms 호출 628 → 0(250ms 시계 40회는 7-2-1 표시 시계 경로, 기존과 동일) · 백그라운드/복귀 5회 후 요소 16 유지·과거 효과음 재생 없음(재생 수 4 그대로) · root unmount 후 타이머 0·잔존 요소 0 · 반복 전후 heap 7.88→11.18MB(변경 전 8.02→11.28, 같은 경향).

### 회귀 검사

| 실행 | 결과 |
| --- | --- |
| TypeScript 전체(`npm run typecheck`) | PASS |
| 모바일 전체 | 214/214(기존 198 + 신규 `audio-init.test.cjs` 16) |
| 서버 전체(`audioScheduler.test.ts` 포함) | 514/514 |
| Expo web export + `check-web-release` | PASS |
| 브라우저 E2E game·social(65)·seat·betting(34)·ingame-ux(128/128) | PASS |
| 고의 결함 8종(방 입장 준비 누락·중복 생성·로그아웃 해제 누락·퇴장마다 해제(재다운로드)·로딩 중 대기 cue에 tick 없음(첫 소리 누락)·tick 재시작 누락·tick 정지 누락·음소거 시 해제(반복 생성)) | 8/8 검출 |
| `git diff --check` | PASS |

신규 검사(`audio-init.test.cjs`): 게임 밖 플레이어·타이머 0, 방 입장 시 16개 1회 생성(순서·자산), 재렌더·재연결·백그라운드에서 중복 없음, 퇴장/재입장 5회 재사용, 계정 변경 해제·반복 로그인/로그아웃 누적 없음, 로딩 중 첫 배분음 재생, 손만 있어도 준비, 방 밖 미리 듣기는 해당 플레이어 1개만, 입장 시 음소거면 0개·켜면 준비 후 다음 cue 재생, 로딩 중 음소거 반복에도 재생성·해제 없음, 로딩·seek 중 퇴장·로그아웃 시 늦은 재생 없음, 생성 실패 재시도, 게임 중 tick 정지·재시작 5회·백그라운드 5회, unmount 정리, scheduler 단위(타이머 1개·정지·재시작·dispose, 결과 레인 순서와 400ms 양보 시점 = 수동 tick과 같은 순서·첫 16ms tick 안, 미로딩 대기 tick 유지·한도 후 정지, 셔플 페이드 매 tick 갱신·창 종료 정지, 타이머 없는 기존 호출 방식).

**기존 테스트 변경(단정 삭제·약화 없음):** `audio-hook.test.cjs`·`render-clock.test.cjs` 하네스의 `useAudioPlayer` 대역을 같은 동작의 `createAudioPlayer` 대역으로 교체하고 `audio-hook` 하네스는 방 안(`inRoom=true`)으로 호출. `render-clock.test.cjs`의 타이머 목록 기대값 5곳은 7-2-1 당시 항상 켜져 있던 16ms tick을 포함했으므로 새 동작에 맞춰 바꿨다: 손 없음 `[16]`→`[]`, 손 있음·소리 종료 후 `[16,250]`→`[250]`, 손 사라짐 `[16]`→`[]`, 백그라운드 `[16]`→`[]`, 복귀 `[16,250]`→`[250]`(모두 더 엄격한 정확 일치). `game-e2e-fixture.jsx`는 App과 같은 인자(`!!room.room`) 전달.

**생략:** 엔진 2,000핸드·정산 재시작 심층·디자인 전수 검사(엔진·정산·UI 무변경).

**미검증:** iOS Safari(사용자 제스처 제한, HTMLAudioElement 생성 시점이 방 입장으로 바뀐 영향)·Android·설치형 PWA·네이티브 앱의 실제 청취와 플레이어 로딩 시간, 실제 탭 숨김, 오디오 메모리(네이티브·디코딩 버퍼), 새로고침 후 진행 중 게임 복귀의 실기기 동작. 웹 자동 검사 범위에서는 재생 경로가 타이머·WebSocket 이벤트 기반으로 변경 전과 같고(사용자 제스처 안에서 재생하는 경로 없음) 추가 터치·안내·권한 UI를 만들지 않았다.

**명령:** `node scripts/measure-client-render.cjs --audio --label <이름> [--reps 2] [--seconds 20]`, `--audio --lifecycle`, `--audio-compare <전.json> <후.json>`(결과 `.qa-web/perf-7-2-2/`), 회귀 `node --test apps/mobile/test/audio-init.test.cjs`, 결함 주입 `node docs/verification/7-2-2/scripts/mutate-722.cjs <repo> <out.json>`.

## 2026-12-08 7-2-2 R722-01~03 보완 (Codex 독립 검증 FAIL 후속, Claude Code)

상태: FT-BUG-030 **IMPLEMENTED 유지**(Codex 재검증·사용자 승인 대기). 기준 `cc40c81`, 미커밋. 서버·공유·규칙·자산·볼륨·UI·인증·네트워크 무변경. 원자료 [verification/7-2-2](verification/7-2-2/README.md#r722-보완-자료). 비교 대상: **HEAD**(`cc40c81`, 시작 때 16개 생성), **1차**(Codex가 FAIL 판정한 첫 7-2-2 구현, Codex 보존본에서 제품 파일 4개 복원), **보완**(이번). 1차·HEAD는 `git archive` 임시 사본에 같은 측정 도구를 넣어 같은 세션·같은 기기에서 순차 실행했다(병렬 실행 없음).

### 변경

- **R722-01 생성 실패 격리:** `AudioPlayerPool.get`은 예외를 던지지 않는다. 실패하면 아무것도 저장하지 않고 `undefined`를 돌려주며, 효과음별로 **200ms → ×4 → 최대 30s** back-off 전에는 다시 만들지 않는다(16ms tick마다 재시도 불가. 재시도는 그 효과음이 실제로 필요할 때·준비 호출 때만). 실패 경고는 연속 실패 묶음마다 1회(`game_audio create_failed`, 효과음 이름과 오류 `name: message` 160자), 복구 시 1회(`create_recovered`). `release`(계정 변경·unmount)는 실패 기록과 진행 중 준비도 지운다. `AudioScheduler`는 port의 player 획득·로딩 확인을 `voice()`로 감싸 throw·누락을 "준비 안 됨"으로 처리한다(대기 cue는 기존 maxWaitMs 후 stale 제거, 다른 lane 무영향). 시작 직전 사라진 player는 `unavailable`로 조용히 끝낸다.
- **R722-02 사전 준비(D안: A+B+C):** (A) App이 방 만들기·입장·초대 입장 요청과 함께 `audio.prepareRoom()`을 호출한다. 요청 순간에는 아무것도 만들지 않고 다음 task부터 1개씩 생성한다(탭 비용 0). (B) 생성 순서를 첫 핸드 순서로 바꿨다: `deal`·`myTurn` → 액션(check·call·bet·raise·fold·allIn·warning) → 공개(flop·turn·river reveal·cardShow) → 결과(pot·victory·shuffle). 근거: 7-2-2 측정의 실제 재생 순서(6인 진행 게임: 첫 소리는 홀카드 배분 `deal-user`, 다음 `bet/check`·`turn`(내 차례), 공개 `deal-user`, 결과 `pot-collect`·`shuffle`은 핸드 끝). (C) 방이 요청 없이 보이는 경로(복원·재접속·진행 중 입장, 또는 단계 생성이 덜 끝났을 때)는 layout effect에서 `deal`·`myTurn` 2개만 즉시 만들고 나머지는 task마다 1개. 음소거·퇴장·계정 변경·unmount는 단계 생성을 멈춘다(이미 만든 것은 계정 정책대로 유지). 요청 실패·취소 시 만든 플레이어는 계정 단위로 남는다(다음 시도에 재사용).
- 500ms stale 한도, 사운드 타이밍·정책, 계정 단위 재사용, 홈 0개는 그대로다.

### R722-01 결과

실제 React(Codex `react-races.cjs`와 같은 mock·production React DOM, [react-races-r722.cjs](verification/7-2-2/scripts/react-races-r722.cjs)), 방 입장 직후부터 실패, 이후 500ms마다 액션 snapshot 40회:

| 조건 | HEAD | 1차 | 보완 |
| --- | --- | --- | --- |
| 17회 연속 실패(Codex 재현) | 실패 없음(홈에서 이미 생성) · 오류 0 | **pageerror 1**·생성 시도 33 | 오류 0 · 시도 19 · check/call 각 20회 재생, 첫 deal은 stale 제거 |
| 300ms 일시 실패 | 오류 0 | **pageerror 1** | 오류 0 · 시도 19 · 이후 정상 재생 |
| `deal-user.wav`만 영구 실패 | 오류 0(실패 전 생성) | **pageerror 1** | 오류 0 · 시도 17 · 다른 효과음 정상 |
| 전체 영구 실패 → 8s 후 해제 | 오류 0 | **pageerror 8**·시도 154 | 오류 0 · 시도 25 · 해제 후 back-off 경과 시 복구(check·call 각 3회) |
| 실패 중 로그아웃 → 다음 계정 | — | pageerror 1 | 오류 0 · 로그아웃 후 시도 0 · 새 계정 16개 즉시 |
| 실패 중 unmount | — | pageerror 1 | 오류 0 · live 0 · 리스너 0 · unmount 후 시도 0 |

실제 App(측정 도구 `--audio-fail`, 6인 진행 게임 15초, A가 체크/콜 진행, 끝에 root unmount):

| 조건 | HEAD | 1차 | 보완 |
| --- | --- | --- | --- |
| `joined` 후 17회 연속 | 정상 · play 68 | **게임 화면 timeout(진입 실패)** | 게임 표시 · 액션 8 · 핸드 2 · play 62 · 오류 0 · 주입 17/시도 27 |
| `joined` 후 300ms 일시 | 정상 · play 67 | **timeout** | 정상 · play 67 · 주입 8/시도 21 |
| `deal-user.wav` 영구 | **앱 시작 때 중단(A 입장 실패)** | **timeout** | 정상 · play 60 · 주입 13/시도 24 |
| `joined` 후 전체 영구 | 정상(이미 생성) · play 68 | **timeout** | 정상 · 액션 8 · play 58(시작 전 만든 6개만) · 주입 24/시도 30 |
| 전체 실패 8s 후 해제 | 정상 · play 67 | **timeout** | 정상 · play 65 · 주입 13/시도 25 |

모든 보완 실행: pageerror 0, unmount 후 interval 0·timeout 0·live 오디오 0. HEAD도 시작 때 생성이 실패하면 화면이 중단된다(기존 위험, 이번 보완으로 해소). 플레이 수 차이는 실패한 효과음이 빠진 몫과 봇 행동 차이다.

### R722-02 결과 (실제 React 로딩 모형: player가 생성 `load`ms 후 loaded, 첫 배분음 = snapshot→play ms)

| 조건 | HEAD | 1차 | 보완 |
| --- | --- | --- | --- |
| load 300 · 즉시 시작(입장 10ms 뒤 핸드) | 0.4 | 290.0 | 289.4 |
| load 480 · 즉시 | 0.5 | 481.3 | 466.3 |
| load 510 · 즉시 | 0.5 | 497.5 | 497.3 |
| load 800 · 즉시 | 1.1 | **누락** | **누락** |
| load 800 · 요청 150ms 전 | 0.6 | 누락 | **누락** |
| load 800 · 요청 300ms 전 | 1.0 | 누락 | 482.6 |
| load 800 · 요청 400ms 전 | 1.1 | 누락 | 385.2 |
| load 300 · 요청 150ms 전 | 0.5 | 289.0 | 129.0 |
| load 800 · 대기실 950ms | 1.2 | 1.4 | 1.4 |
| load 800 · 요청 150ms + 대기실 3s(일반 시작) | 1.2 | 1.2 | 0.8 |
| 음소거 입장 → 해제 50ms 후 액션(load 300) | 0.9 | 241.3 | 241.4(음소거 중 생성 0) |
| 진행 중 입장 +100ms 액션(load 800) | 0.6 | 누락 | **누락** |
| 진행 중 입장 +1000ms 액션(load 800) | 0.9 | 0.9 | 0.5 |
| 재접속(콜드 마운트) +100ms 액션(load 800) | 0.5 | 누락 | **누락** |

- 판정: 500ms 한도를 유지하면 **(생성 시작 → cue) 선행 시간 + 500ms ≥ 로딩 시간**일 때만 재생된다. 보완은 선행 시간을 입장 요청 시점까지 늘렸다(요청→입장 응답→첫 snapshot). load 800ms에서 선행 300ms 이상이면 재생, 미만이면 **물리적으로 재생 불가**(기다리면 이미 지나간 배분 소리를 뒤늦게 내게 되므로 한도를 늘리지 않았다). 요청 없이 방이 나타나는 경로(복원·콜드 재접속·진행 중 입장 직후 100ms 액션)는 HEAD와 달리 누락이 남는다. 이미 방에 있던 같은 세션의 재접속은 플레이어를 유지하므로 해당 없음.
- 실제 App 웹(WAV 응답 800ms 지연, `--audio-delay-ms 800`): 정적 게임 첫 deal play→playing HEAD 696.9 / 1차 837.3 / 보완 816.8ms, 진행 중 입장 첫 소리 433.3 / 745.4 / 488.5ms, 모두 누락 0(웹은 `isLoaded`가 항상 true라 로딩 전 play 요청 후 브라우저가 기다림, 기존과 같음).
- 웹 실제 App 대표 측정에서 초대 입장 요청 시점 준비 덕분에 정적 게임 첫 deal play→playing은 HEAD 75.6/57.4 → 보완 7.2/6.3ms(아래 ABBA).

### R722-03 결과 (실제 App ABBA: HEAD → 보완 → 1차 → 1차 → 보완 → HEAD, 장면별 15초 × 버전별 2표본, CPU 제한 없음)

| 장면 | 지표 | HEAD | 1차 | 보완 |
| --- | --- | --- | --- | --- |
| 첫 대기실 | UI 응답(탭→화면) | 24.4 / 23.0ms | 109.7 / 126.7ms | **26.0 / 26.0ms** |
| 홈 | 오디오 요소·요청 | 16·16(1,221KB) | 0·0 | 0·0 |
| 홈 | 16ms tick/분 · CPU | 3,749 · 0.20% | 0 · 0.065% | 0 · 0.055% |
| 대기실 | 요소·요청 · tick/분 | 16·16 · 3,750 | 16·16 · 0 | 16·16 · 0 |
| 정적 6인 | 첫 deal WS→play / play→playing | 8.4/75.6, 26.1/57.4 | 28.1/62.1, 30.4/64.1 | 9.0/7.2, 9.3/6.3 |
| 진행 6인 | play 수 · WS→play 중앙값 · play→playing 중앙값 · 액션 응답 중앙값 | 67·68 · 7.4 · 1.7 · 14.0ms | 67·68 · 7.3 · 1.7 · 13.8ms | 67·71 · 7.2 · 1.8 · 13.8ms |
| 진행 6인 | 16ms tick/분 · CPU | 3,728 · 7.54% | 3,612 · 7.87% | 3,619 · 7.92% |

- 첫 대기실 지연은 HEAD와 같은 수준으로 돌아왔다(1차의 16개 동기 생성 제거, 요청 시점 단계 생성). 진행 게임 CPU 차이(±0.4%p)는 2표본 범위로 판단하지 않는다. 렌더 수는 진행 게임 한 표본(보완 2번째)이 핸드 진행 차이로 Screens 66·Seat 350, 나머지 62·325로 7-2-1 구조 회귀 없음.
- 반복 입퇴장(보완 `--audio --lifecycle`): 친구 10회 요청 0, 방 생성/퇴장 5회·게임 입장/퇴장 5회 누적 요청 16(1,250,440 bytes)·잔존 16, 음소거 토글 10회 잔존 16, 백그라운드 5회 숨김 중 16ms tick 없음, root unmount 후 interval 0·live 0.

### 회귀

- 직접 실행: TypeScript(모바일·서버·공유) PASS · 모바일 219/219(`audio-init` 21: 신규 R722 7개 포함, `audio-hook` 13, `render-clock` 8) · Expo web export + `check-web-release apps/mobile/dist` PASS · `test-game-e2e.cjs` PASS · `git diff --check` PASS.
- 고의 결함 19종 모두 검출(1차 8종 패턴 갱신 + R722 11종: pool 예외 전파, scheduler 미격리, back-off 제거, 재시도마다 경고, release 후 실패 기록 잔존, 실패 객체 저장, 요청 시 준비 안 함, 음소거 시 단계 생성 미중단, 퇴장 시 미중단, 16개 동기 생성, 첫 핸드 순서 아님). `results/mutation-results-r722.json`.
- 기존 테스트 변경: `audio-hook`·`render-clock` 하네스만 수정(대역 player에 효과음 이름 표시, 단계 생성용 지연 실행). assertion 무변경·삭제 없음. `audio-init` 기존 테스트는 단계 생성 대기(`settle`)와 효과음 이름 기반 조회로 갱신, "방 퇴장 시 단계 생성 중단" 단정 추가.
- 재사용(재실행 안 함, 서버 무변경): 서버 514/514, 엔진·정산 심층, ingame-ux 128·social 65·betting 34·seat E2E(7-2-2 1차 보존 로그).

### 남은 위험·미검증

- 콜드 경로 첫 소리: 요청 없이 방이 보이는 경로(앱 재시작 후 방 복원, 진행 중 입장 직후 즉시 액션)와 요청 후 300ms 안에 첫 핸드가 오고 로딩이 800ms 이상인 경우 첫 효과음이 생략될 수 있다(HEAD는 홈에서 미리 만들어 재생). 웹은 생략이 아닌 지연. 네이티브 실제 로딩 시간 미측정.
- 실패한 효과음은 사용 시점에만 back-off 후 재생성한다. 오래 실패하면 복구 후 첫 재생이 back-off(최대 30s)만큼 늦을 수 있다.
- 실기기(iOS Safari 제스처·Android·설치형 PWA·네이티브 로딩·디코딩), 실제 탭 숨김, 오디오 메모리 미검증. 측정은 Windows headless Chrome 로컬.

명령: `node docs/verification/7-2-2/scripts/react-races-r722.cjs <out.json> head=<dir> prev=<dir> now=.`, `node scripts/measure-client-render.cjs --audio --audio-fail joined:17 --only game6-active --reps 1 --seconds 15 --no-throttle`(모드: `joined:N`·`joined-ms:MS`·`file:NAME`·`all`·`all-until:MS`), `--audio-delay-ms 800`, `node docs/verification/7-2-2/scripts/mutate-722.cjs <repo> <out.json>`.

## 2026-12-08 7-2-2 R722-R2-01 보완 (Codex 2차 재검증 후속, Claude Code)

상태: FT-BUG-030 **IMPLEMENTED 유지**(Codex 재검증·사용자 승인 대기). Codex 2차: R722-01 PASS, R722-03 PASS, R722-02 개선 확인(800ms 콜드 잔여 위험은 이번 범위 제외), **R722-R2-01 FAIL** — 입장 실패·취소 후에도 `prepareRoom`이 시작한 분할 준비가 계속돼 16개까지 생성(잘못된 코드 6→16, 연결 취소 0→16). 원자료 [verification/7-2-2](verification/7-2-2/README.md#r722-r2-01-자료).

### 변경 (요청 수명과 준비 작업 연결)

- `App.tsx`: `useGameAudio`에 7번째 인자 `entering` = `room.status`가 `connecting`·`reconnecting`(입장 요청 진행 중). 네트워크·인증·입장 정책 무변경.
- `useGameAudio.ts`: `prepareRoom`이 요청 번호(`request`, 계속 증가하는 `serial`)를 기록하고 상태(`requests`)를 갱신한다. layout effect가 현재 상태만 보고 판정한다.
  - 방이 나타나면(`needed`) 요청 소유를 해제하고 방 effect가 준비를 이어받는다. 이미 입장한 방의 준비는 이전 요청 정리로 멈추지 않는다.
  - 방 없이 `entering`이 끝나면(서버 거절, 오류, `연결 취소`, 요청을 시작하지 못한 경우) `pool.stopPreparing()`으로 남은 예약을 멈춘다. 이미 만든 플레이어는 계정 단위로 유지한다.
  - 상태 기반이라 이전 요청의 늦은 응답은 현재 진행 중인 요청을 실제로 끝내지 않는 한 새 요청을 멈추지 못한다(RoomClient는 진행 중 입장이 있으면 새 입장을 시작하지 않는다).
  - 계정 변경은 요청 소유도 지운다. 재입장은 `prepare`가 없는 것만 만든다(기존 동작).
- `audioPlayers.ts` 무변경(`stopPreparing` 재사용).

### 테스트 정정과 추가

- **정정:** R722 보완 때 `audio-init.test.cjs`를 재구성하면서 기존 정상 검사 2개('in a game the 16 ms tick runs only while a sound is queued or playing…'(재생 중 idle 재시작·background 5회), 'unmount while a sound plays…')가 **실수로 빠졌다**(앞 절 "audio-init 21"에 포함되지 않음). 원문 assertion 그대로 현재 sound-tag·분할 생성 하네스에 맞춰 복원했다(`tag(h)`→`h.sound()`, 진입 후 `settle`, 같은 revision의 `action()` 헬퍼).
- **정정:** 앞 절의 'R722-02 entry request, then failure/cancel…' 테스트는 실제 실패·취소 신호 없이 16개 완료만 확인해 이 결함을 잡지 못했다. 실제 신호(`entering` true→false)와 시간 경과로 검사하는 테스트로 교체했다.
- 신규 R722-R2-01 테스트 5개(시간을 5초 진행해 생성 시도 0·예약 0 확인):
  - 일부(3개) 생성 후 거절 → 이후 0, 재입장 시 같은 3개 객체 유지 + 부족한 13개만 생성 → 16, deal 재생.
  - 생성 전 취소 0개, 생성 도중(7개) 취소 → 7 유지.
  - 시작되지 않은 요청(RoomClient가 무시) → 0.
  - 연속 요청: A 거절 직후 B, B 진행 중 A의 늦은 응답 → B 16. A 진행 중 두 번째 탭 후 A 입장 → 16. 입장한 방에서 재연결 깜빡임 → 16 유지.
  - 정상 입장 16 · 요청 중 로그아웃(해제·예약 0) · unmount(0) · 음소거(1개에서 중단).
- `audio-init` 27(정상 2 복원 + R2 5 포함), `audio-hook` 13, `render-clock` 8. assertion 삭제·약화 없음.

### 실제 App (로컬 서버·봇, [app-entry-r2.cjs](verification/7-2-2/scripts/app-entry-r2.cjs))

| 조건 | 실패·취소 시점 생성 수 | 3초 뒤 | 이후 실제 게임 입장 | pageerror · unmount 후 |
| --- | --- | --- | --- | --- |
| A 존재하지 않는 코드 `ZZZZZZZZ`(서버 오류 문구 관측, 365.6ms) | 6 | **6(추가 0)** | 게임 표시 · 누적 16(6 유지+10) · deal·bet·turn 재생 | 0 · interval 0·timeout 0·live 0 |
| B 생성 요청 1.5s 지연 중 실제 `연결 취소` 클릭(340.8ms) | 0 | **0(추가 0)** | 게임 표시 · 16 · 재생 | 0 · 0 |
| D1 거절 직후 정상 코드 입장 | 6 | — | 16 · 재생 | 0 · 0 |
| D2 입장 요청 800ms 지연 중 버튼 재탭 | — | — | 16 · 재생 | 0 · 0 |

Codex 2차 측정(보완 전): A 6→16, B 0→16.

### 회귀

- 직접: TypeScript PASS · 모바일 225/225 · 고의 결함 **23/23 검출**(기존 19 + R2 4: 요청 종료와 준비 미연결(Codex 지적 결함), 입장 방의 준비 인수 누락, 요청 재렌더 누락, 취소 시 생성된 플레이어 해제) · `git diff --check` PASS.
- 재실행 안 함(이번 변경의 직접 영향 없음, 지시대로 재사용): 생성 실패 전체 재현, ABBA, 첫 대기실 응답, 로딩 지연 조건, 서버 514, 엔진 심층, 정산 재시작, 전체 E2E, Expo export.
- 정책 유지: 홈 생성 0, 유휴 tick 0, 계정 단위 최대 16 재사용, 500ms stale, back-off(최대 30s는 사용자 정책 승인 대상), 카드·셔플 정책, R722-01 격리, R722-03 동기 생성 2개.
- 남은 위험: 800ms 콜드 첫 효과음 생략(범위 제외, 앞 절). 실기기 미검증.

명령: `node docs/verification/7-2-2/scripts/app-entry-r2.cjs . <out.json>`, `node docs/verification/7-2-2/scripts/mutate-722.cjs <repo> <out.json>`.

### 7-2-2 최종 검증 요약·마감 (2026-12-09, FT-BUG-030 VERIFIED)

2026-12-09 사용자 최종 승인. Codex 최종 집중 재검증: **R722-R2-01 PASS, 7-2-2 전체 CONDITIONAL PASS**. 사용자가 아래 잔존 위험을 명시적으로 승인해 FT-BUG-030을 VERIFIED로 마감했다. **검증 범위는 Windows·로컬 Chrome(headless)·실제 React 로딩 모형 및 집중 회귀 검사**이며 iOS·Android·설치형 PWA·네이티브 앱 실기기는 미검증이다. 기준 `cc40c81` + 7-2-2 미커밋 구현, 마감 단계에서 제품 코드 추가 수정 없음. 7-2-3 진단 로그는 미착수. 자료: [검증 자료 보존본](verification/7-2-2/README.md)(Claude 측정·회귀 + Codex 3라운드 `codex/review`·`codex/recheck`·`codex/final`).

**판정(Codex 라운드별):**

| 항목 | 1차 독립 검증(`codex/review`) | 2차 재검증(`codex/recheck`) | 최종 재검증(`codex/final`) |
| --- | --- | --- | --- |
| 전체 | FAIL | FAIL | **CONDITIONAL PASS** |
| R722-01 생성 실패가 화면·게임에 전파 | 발견 | PASS | PASS 유지(관련 구현 해시 동일) |
| R722-02 콜드 입장 첫 효과음 누락 | 발견(로딩 모형) | 사전 준비로 개선, 800ms 콜드 잔존 | 잔존 위험 → **사용자 승인** |
| R722-03 첫 대기실 응답 지연 | 발견(24.05→113.4ms) | PASS(HEAD 27.75 → 보완 27.40ms) | PASS 유지 |
| R722-R2-01 입장 실패·취소 후 분할 준비 지속 | — | 발견(6→16, 0→16) | **PASS** |
| 누락됐던 정상 hook 검사 2개 | 누락 지적 | — | 복원 확인(assertion 19/19 동일) |
| FT-BUG-029 회귀 | 구조적 회귀 없음 | — | render-clock 직접 PASS, 회귀 없음 |

R722-02는 "사전 준비 개선 + 잔존 위험 승인"이며 모든 플랫폼에서 완전히 해결된 것이 아니다.

**확정 정책(사용자 승인, [결정 기록](decisions.md#2026-12-08--7-2-2-오디오-플레이어-생성해제-시점과-유휴-tick-ft-bug-030-2026-12-09-사용자-승인)):** 게임 밖 최초 화면에서 게임 오디오 초기화 금지 · 방 입장 요청 시 분할 사전 준비 · 첫 핸드 효과음 우선 · 계정 단위 최대 16개 재사용 · 입장 실패·취소 시 예약된 추가 생성 중단, 이미 만든 플레이어는 계정 단위 유지 · 계정 변경·unmount 시 전체 해제 · 유휴 scheduler 정지 · 500ms stale 한도 유지(준비 부족으로 한도를 넘은 효과음은 생략, 지나간 효과음 catch-up 금지) · 생성 실패 back-off 최대 30초 · 오디오 실패로 화면·게임 진행이 중단되지 않음.

**승인한 잔존 위험:**
- 충분한 사전 준비 없는 콜드 로딩(모형 800ms)에서 500ms 한도로 첫 효과음이 생략될 수 있음(요청 선행 ≥300ms면 재생, 복원·진행 중 즉시 입장 등 요청 없는 경로는 생략 가능).
- 생성 실패 후 최대 30초 back-off 동안 일부 효과음 생략 가능.
- iOS Safari 사용자 제스처·자동재생, iOS/Android 브라우저·PWA·네이티브의 실제 로딩·재생·스피커 출력 미검증. 로컬 `play`/`playing`은 HTMLMediaElement 이벤트이며 스피커 청취가 아니다.
- 후속 실기기 검사: [실기기 체크리스트 10절](seat-playtest-checklist.md#10-효과음오디오-7-2-2-후속-실) `[실]`(미실행). 누락이 잦거나 복구 지연이 실제 플레이에 영향을 주면 추가 개선 항목으로 등록한다.

**검증 결과(실행 주체·라운드 구분, 라운드 간 수치를 합산하지 않음):**

| 주체·시점 | 실행 | 결과 |
| --- | --- | --- |
| Claude (1차 구현) | 서버 전체 | 514/514(이후 서버 무변경, 재실행 안 함) |
| Claude (1차 구현) | E2E 5종·Expo web export·결함 8/8 | PASS |
| Claude (R722) | 모바일 219/219 · 결함 19/19 · export · game E2E | PASS |
| Claude (R2, 최신 코드) | TypeScript · 모바일 **225/225** · 결함 23/23 · 실제 App 입장 실패·취소 4조건 · `git diff --check` | PASS |
| Codex 1차 | 실제 App ABBA(HEAD A1→1차 B1→B2→HEAD A2, 5장면×15초, 버전별 2표본) | 로그인·홈 플레이어 16→0·tick 3,749→0/분·요청 16→0, 대기실 tick 3,752→0, 진행 게임 연속 효과음 지연 변화 없음. 단 R722-01·03 발견 |
| Codex 2차 | R722-01 실제 App 실패 5모드, R722-03 첫 대기실 응답(HEAD→보완→보완→HEAD 각 2회) | PASS · **27.8→27.4ms**(27.75→27.40) |
| Codex 최종(최신 코드 직접) | TypeScript(mobile·server·shared) · `git diff --check` | PASS |
| Codex 최종 | 집중 단위: audio-init+audio-hook+render-clock 48 + AudioScheduler 19 | **67/67** |
| Codex 최종 | 독립 결함 주입(실패·취소 종료 연결 제거, 방 준비 인계 guard 제거, 지연 cleanup 경쟁) | **3/3 검출**, 원복 후 48/48 |
| Codex 최종 | 복원한 정상 테스트 2개 assertion 대조 | 19/19 동일·누락 0, 실행 PASS |
| Codex 최종 | 실제 App: 잘못된 코드(6→3초 뒤 6)·연결 취소(0→0)·실패 직후 재입장·늦은 이전 응답 주입·연결 중 재탭 | PASS. 재입장 누적 16·액션 4·play 25, pageerror 0 |
| Codex 최종 | 실제 React batching 5조건(미시작 요청·같은 commit 시작/종료·A 종료+B 시작·방 인계·계정 전환) | PASS |
| Codex 최종 | unmount 후 | 플레이어 live 0·interval/timeout 0·rAF 0 |

Codex는 서버 514·모바일 225·결함 23종·전체 ABBA·로딩 모형 전체·E2E·export를 최종 라운드에서 재실행하지 않고 해당 구현의 해시 동일성을 확인해 이전 결과를 재사용했다. Claude 측정 비교표는 [compare.md](verification/7-2-2/compare.md)(장면별 2회, 1차 구현 기준)이며 Codex ABBA(15초 구간)와 측정 조건이 달라 합치지 않는다.

**CI(커밋 후, 2026-12-09):** GitHub Actions(`79249e0`): Check project PASS(run 48195322229 — TypeScript·서버 514/514·모바일 225/225·Expo export(dist·dist-web)·Pages 릴리스 검증) · Verify server image PASS(run 48195323115). 실제 배포 미발생(Railway 운영·테스트 저장소 트리거 0·마지막 배포 변화 없음, Cloudflare Pages는 Preview 기록 Idle·빌드 미실행, Production `deploy/web-staging` `e230511` 유지).

## 2026-12-09 7-2-3 FT-BUG-031 진단 로그 최적화 (Claude Code)

상태 **IMPLEMENTED**(Codex 독립 검증·사용자 승인 대기, VERIFIED 아님). 기준 HEAD `1eff37c`. 측정 조건·원본·이벤트 분류 전체: [검증 자료](verification/7-2-3/README.md). 7-1 사전 조사 R71-12 원문은 저장소에 없어 지시서 기술과 코드로 조사했다.

### 변경

- 수준 정책: debug(상세 개발 진단, 기본 꺼짐) · info(상태 전환·운영) · warn(이상·복구 가능) · error(장애·무결성). 공통 `LogLevel`·`DIAGNOSTIC_SLOW_MS`(1초) — `packages/shared/src/connectionDiagnostics.ts`. 새 로깅 라이브러리 없음.
- 서버: 요청 단위·heartbeat `ws_*` 7종을 debug로(`DEBUG_LOG=1`로 복원, `config.ts`·`lobby.ts` 호출부 가드). 1초 이상 큐 대기·인증·transport 왕복은 기본에서도 warn. `ws_transport_timeout`·`ws_terminate`·`ws_auth_rejected`·`ws_auth_unavailable`·rate limit 거부는 warn. `server_started`에 진단 스위치 상태(이름·켜짐 여부만) 추가. 정산·`room_error`·저장 실패·seat 이벤트·서버 timing은 변경 없음.
- 클라이언트: `services/diagnosticsLog.ts`(`EXPO_PUBLIC_DEBUG_LOG=1` 또는 웹 localStorage `friends-table.diagnostics.debug`=1, 기존 game-timing 스위치와 같은 방식). `RoomClient` heartbeat·전송·pong 6종 debug(늦은 타이머·pong·전송 대기 ≥1초는 warn), 이상 이벤트 warn(console.warn), 한 장애 안 재시도는 1~3번째·10번째마다만 출력하고 종료 시 `client_retry_summary` 1회. 오디오 trace는 debug, 재생 오류만 warn. FT-BUG-030 생성 실패·복구 로그 정책 유지. `client_board_restore`(timing 옵트인)는 같은 손·revision·보드 반복 보고 1회(복원 처리는 매번 실행). `gameTiming.roomReceived`는 켜졌을 때만 호출.

### 결과 (로컬, ABBA·버전별 2표본)

| 장면 | 서버 줄/분 (45초) | 클라이언트 console/분 (30초) |
| --- | --- | --- |
| 홈 | – | 0 → 0 |
| 대기실 | 405 → 4 | 60 → 0 |
| 6인 정적 | 412 → 4 | 60 → 0 |
| 6인 진행 | 895 → 11 (액션당 5.60 → 0.07) | 644 → 0 (액션당 3.44 → 0) |
| 10인 진행 | 1,201 → 8 (6.93 → 0.05) | 565 → 0 |
| 관전자 | 1,173 → 11 | 468 → 0 |
| 정상 재접속 | 927 → 53 (연결 수명 줄 유지) | 637 → 44 |
| 장애 지속(서버 도달 불가) | – | 360 → 42 |
| 멀티룸 5방 | 4,486 → 37 (KB/분 1,449 → 8.2) | – |

- 처리량(수락 액션·완료 핸드)은 버전 간 같다. `DEBUG_LOG=1`·클라이언트 디버그 스위치를 켜면 변경 전과 같은 줄 수가 돌아온다.
- timing 옵트인 + 끊김: `client_board_restore` 30초 120 → 0(반복분).
- **CPU·event loop·script 시간은 의미 있는 차이가 없다**(표본 간 흔들림 안). 한 줄 비용 약 2.5µs(서버 pipe 출력 기준)라 로그 양 감소가 CPU로는 거의 나타나지 않는다. 효과는 로그 양(저장·수집·검색 부담)이며, 실제 모바일 배터리·전력 개선으로 해석하지 않는다.

### 회귀·검증 (Claude 실행)

TypeScript 통과 · 서버 **528/528**(신규 `diagnostic-log-level.test.ts` 14) · 모바일 **225/225** · Expo web export + `check-web-release` 통과 · E2E `test-seat-e2e`·`test-game-e2e`·`test-betting-e2e`(34)·`test-social-e2e`(65) 통과 · `git diff --check` 통과 · 고의 결함 주입 **12/12 검출**(수준 검사 제거 2·비활성 직렬화 강제 2·반복 억제 제거 2·필수 warn/error 로그 제거 2·rate limit 수준 하향·가짜 토큰/방 코드 출력 2·logger 예외 전파). 기존 테스트 2건은 debug 체인 단정을 유지한 채 `debugLog: true`로 켜고, "기본 출력 전부 info" 단정은 이벤트별 정확한 수준 단정으로 바꿨다(삭제 없음). 정산 오류 처리 경로를 바꾸지 않아 엔진 2,000핸드·정산 재시작 심층 검증·디자인 전수 검사는 생략했다.

### 측정 도구 (7-2-6 재사용)

`scripts/measure-server-logs.cjs`(신규: 실제 lobby·운영 sink·자식 stdout pipe·봇 부하, `--summarize`), `scripts/measure-client-render.cjs --logs`·`--logs-compare`·`--src`(console 호출 집계, 재접속·장애 장면). 실행 예는 [검증 자료 12절](verification/7-2-3/README.md#12-7-2-6-재사용).

### 남은 위험·미검증

7-3 heartbeat 상관 분석은 이제 `DEBUG_LOG=1`·클라이언트 디버그 스위치가 필요(운영 Railway 변수 설정은 별도 승인). 장애 중 4번째 이후 재시도 개별 줄은 10번째마다만 기본 출력. 일부 이벤트의 `level` info → warn으로 Railway 표시 변경. 실기기·운영 Railway 로그 수집량 미측정.

### 7-2-3 보완 R723-C01~C04 (2026-12-09, Codex 독립 검증 FAIL 후, Claude Code)

Codex 독립 검증: FAIL(신규 23건 중 10건 실패 — C01 7·C02 2·C03 1, 기존 집중 198/198·독립 결함 6/6 PASS). 상태는 **IMPLEMENTED** 유지(Codex 재검증·사용자 승인 대기). 상세·원시 로그: [검증 자료 13절](verification/7-2-3/README.md#13-r723-c01c04-보완-codex-독립-검증-fail-후-2026-12-09).

- **C01 수정:** 모든 최종 종료 경로가 장애를 정확히 1회 끝낸다(`disconnect`의 최종 사유 + 비복구 오류·소켓 생성 예외). outcome: recovered·cancelled·no_room·left·disposed(info), gave_up·auth_required·session_expired·rejected·account_replaced·session_replaced·connect_failed(warn). 상태를 먼저 비우고 종료 시각으로 기간 측정. 재시도 내부 끊김은 종료가 아니며, 오래된 소켓은 기존 generation 검사로 걸러진다. 네트워크·재시도·heartbeat·인증 정책 무변경.
- **C02 수정:** 1~3번째·10번째마다 규칙에 더해 장애 안에서 처음 나온 원인(`event|reason|failureCategory|close code|level`, 정규화 값만)은 기본 모드에서도 즉시 기록. 장애당 고정 16칸(퇴출 없음, 넘치면 `untracked` 집계), 장애 종료 시 초기화. `suppressed`는 생략된 **로그 줄 수**(재시도 수 아님).
- **C03 검토(제품 무변경):** 핸드 ID `randomUUID`, 보드는 덧붙이기만, 보드 변경 전이마다 revision 증가 → `handId:revision:boardCount` 키는 정상 protocol에서 충돌하지 않음. 300핸드 무작위 진행·체크포인트 왕복 불변성 테스트와 방·계정·재연결 경계 테스트 추가. Codex의 "같은 revision에서 카드만 변경" 입력은 불변성 위반 입력이라 1회 보고로 남음(의도).
- **C04 등록:** `room_error.errorMessage`·오디오 `create_failed` 예외 문자열 노출 가능성(HEAD에서도 재현, 이번 회귀 아님) → FT-BUG-032(7-3 검토). 신규 로그에는 가짜 marker 미출력(테스트).

| 검사(Claude 직접) | 결과 |
| --- | --- |
| TypeScript | 통과 |
| 신규 `diagnostic-outage-lifecycle.test.ts` | 27/27 |
| 집중 9파일(진단·heartbeat·reconnect·mobile-client·cardPresentation·audioScheduler) | 121/121 |
| Codex `codex-independent.test.ts`(임시 실행) | 14/15(C03 경계 1건 의도) |
| 서버 전체 / 모바일 전체 | **555/555** / **225/225** |
| Expo web export + `check-web-release` · `git diff --check` | 통과 · 통과 |
| 고의 결함 R723-C 6종 · 기존 12종 재실행 | **6/6** · **12/12**(기대 실패로만 검출 인정) |
| 실제 App 장애 수명(`--outage-lifecycle`, 기본·디버그) | 취소 cancelled 5,027ms(유휴 제외)·새 장애 1부터·cause 변경 join_timeout 첫 발생 기록·반복 생략·recovered 1회, 재시도 소켓 기본=디버그(6·6·17), 연결 중 기본 0줄, pageerror 0 |
| 로그량 1회 표본 | 6인 진행 0·재접속 44/분·장애 42/분(보완 전과 동일) |

재사용(이번 미실행): E2E 4종·서버/클라이언트 ABBA(보완은 장애 중 클라이언트 로그 판별·종료만 변경). 첫 보고 528/225는 원시 로그 미보존 — 이번 555/225 원시 결과를 `verification/7-2-3/logs/r723c/`에 보존.

### 7-2-3 C02 재보완 R723-R2-01·02 (2026-12-09, Codex 2차 검증 FAIL 후, Claude Code)

Codex 2차 검증: FAIL(C01 PASS, C02 결함 2건, C03 정상 protocol 범위 수용·인위적 입력 1건 FAIL 유지, C04 BACKLOG 확인). 상태는 **IMPLEMENTED** 유지(Codex 재검증·사용자 승인 대기). 상세·원시 로그: [검증 자료 14절](verification/7-2-3/README.md#14-r723-r2-0102-c02-재보완-codex-2차-검증-fail-후-2026-12-09).

- **R2-01 수정:** 16칸 문자열 원인표 → 유한 원인 분류마다 고정 비트 1개(263원인 × 수준 4 = 1,052비트, `Uint32Array(33)`, 장애마다 새로 만듦). 목록 밖 값(임의 close code·모르는 사유·분류)은 목록별 "그 밖" 칸 하나로 모여 칸이 늘지 않고 서로 밀어내지 않으므로, 저장 공간 때문에 새 WARN·ERROR가 생략되는 일이 없다. 출력 규칙(1~3·10번째마다·새 원인 즉시·디버그 전부) 유지. 요약 `causes` = 서로 다른 원인 수, `untracked` 폐지(측정 스크립트 참조 제거), `suppressed` = 생략된 현재 소켓 로그 줄 수.
- **R2-02 수정:** 장애 중 오래된 소켓(`stale: true`)의 줄은 현재 장애의 attempts·suppressed·causes·기간·outcome을 바꾸지 않는다. 기본 모드는 시도 규칙에 해당할 때만 출력(생략해도 세지 않음), 디버그는 전부. generation 검사·재시도·heartbeat·인증·종료 정책 무변경.
- **C03 문서 정정:** 계정 변경 시 "새 훅 인스턴스"가 아니라 같은 `useGameAudio`·`CardPresentation`이 유지되고 `roomStateForAccount`의 null 마스킹 경계에서 복원 상태가 초기화된다(테스트 주석·단정 정정). 카드 로직 무변경, Codex 인위적 입력 검사는 여전히 FAIL.
- **C04:** FT-BUG-032 BACKLOG 유지. 새 원인 판별·요약에 가짜 marker 미출력(기본·디버그).

| 검사(Claude 직접) | 결과 |
| --- | --- |
| TypeScript · `git diff --check` | 통과 · 통과 |
| `diagnostic-outage-lifecycle.test.ts` | 33/33(R2 신규 6) |
| 집중 서버 7파일 · 모바일 2파일 | 101/101 · 15/15 |
| Codex R2 probe(내부 구조 사전 조건만 조정, diff 보존) · 1차 독립 · R2 카드·훅 | 9/9(+1 건너뜀: `untracked` 폐지) · 14/15(C03 인위적 입력 FAIL 유지) · 5/5·1/1 |
| 서버 전체 / 모바일 전체 | **561/561** / **225/225** |
| 고의 결함 R2 4종 · R723-C 5종 · 기존 12종 | **4/4** · **5/5** · **12/12**(기대 assertion 실패로만 검출) |
| 실제 App 장애 수명(기본·디버그, 2회) | 취소 cancelled·새 장애 1부터·원인 변경 join_timeout 첫 발생 기록·반복 생략·recovered, 요약 각 1회, 재시도 소켓 기본=디버그(6·6·17, 1회차 B 디버그 7은 취소 시각 경계 타이밍), 연결 중 0줄, pageerror 0 |
| 정상 6인 진행 20초 | console 0줄, 액션 64, 핸드 2, pageerror 0 |

재사용(이번 미실행): Expo web export·`check-web-release`, E2E 4종, 전체 ABBA. 포화·stale 경합은 모의 native/브라우저 이벤트 단위 검사이며 실기기 DNS·TLS 연쇄 장애는 미검증.

### 7-2-3 최종 검증 요약·마감 (2026-12-09, FT-BUG-031 VERIFIED)

Codex 최종 집중 재검증 **CONDITIONAL PASS**(R2-01·02 PASS) → 사용자 최종 승인으로 FT-BUG-031 **VERIFIED**, R71-12 진단 로그 최적화 완료. 최종 정책·잔존 조건·라운드별 결과는 [검증 자료 15절](verification/7-2-3/README.md#15-최종-마감-codex-최종-검증-conditional-pass--사용자-승인-verified-2026-12-09)이 기준이다. 위 R723-C·R2 절은 라운드별 기록이며, 그 시점의 정책(16칸 원인표·`untracked`)을 포함한다.

| 주체·라운드 | 결과(합산하지 않음) |
| --- | --- |
| Claude R2(직접) | 서버 561/561 · 모바일 225/225 · `diagnostic-outage-lifecycle` 33/33 · 결함 R2 4/4 · 실제 App 장애 수명 PASS · 정상 6인 20초 console 0, pageerror 0, 승인 액션 64, 완료 핸드 2 |
| Codex 1차(r1) | FAIL — 독립 신규 23건 중 10건 실패(C01 7·C02 2·C03 1) |
| Codex 2차(r2) | FAIL — C01 PASS, C02 결함 2건(R2-01·02), probe 3건 실패 |
| Codex 최종(r3, 직접) | R2-01·02 PASS(기존 실패 3건 해소), 1,052 비트 인덱스·전체 word 경계 PASS, stale 격리 PASS, C01 PASS, heartbeat/reconnect 26/26, 독립 결함 4/4, 실제 App 장애 수명·정상 6인 PASS. 이전 독립 14/15(C03 인위적 입력 FAIL 보존) |
| Codex 최종(r3, 재사용) | Claude 서버 561·모바일 225·결함 4/4·App 결과를 보존 로그로 확인(독립 수치에 미합산) |

- 마감 단계에서는 로컬 재실행이 없었다. Codex 최종 시점의 파일 해시(1,120개)와 대조해 변경 0을 확인했고, 커밋 전에 `git diff --check`만 실행했다. GitHub Actions 결과는 push 후 기록한다.
- 잔존 조건:
  - C03 인위적 입력 FAIL 보존(정상 protocol 기준 수용).
  - C04 FT-BUG-032 BACKLOG(7-3).
  - 실기기·실제 DNS/TLS·운영 수집량·배터리 미검증, CPU 개선 미확인.
  - 후속: [실기기 체크리스트 11절](seat-playtest-checklist.md#11-연결-장애-진단-로그-7-2-3-후속-실).
- Codex 3라운드 자료: [`verification/7-2-3/codex/`](verification/7-2-3/codex/).

**CI(커밋 후, 2026-12-09):** GitHub Actions(`d518e03`): Check project PASS(run 48296773992 — TypeScript·서버 561/561·모바일 225/225·Expo export(dist·dist-web)·Pages 릴리스 검증) · Verify server image PASS(run 48296774276). 실제 배포 미발생(Railway 운영·테스트 저장소 트리거 0·마지막 배포 변화 없음(운영 2026-11-23 `e230511`), Cloudflare Pages는 `d518e03` Preview 기록 Idle·빌드 미실행, Production `deploy/web-staging` `e230511` 유지).

## 2026-12-09 7-2-4 checkpoint·브로드캐스트 병목 조사 (Claude Code, FT-TEST-017)

측정 전용, 제품 코드 무변경(기준 `d167a7f`, 추적 334파일 sha256 전후 동일). 상세·결과·한계는 [검증 자료](verification/7-2-4/README.md).

| 명령 | 결과 |
| --- | --- |
| `node docs/verification/7-2-4/scripts/measure-persist-broadcast.cjs census --label census` | 이벤트 33종 저장·브로드캐스트·스냅샷·stringify 횟수, 장애 A/B·재시작 포함 |
| `… scenes --only <주요 12장면> --samples 2 --seconds 40 --label main` | 24회, 거절 0·치명 0 |
| `… scenes --only s1x6mem,s5x6mem,s5x6off,s10x6off,s1x6legacy --samples 1 --label control` | 5회 |
| `… scenes --only <6장면> --samples 1 --seconds 30 --mode analysis --label analysis` | 6회(중복 분류 전용, 시간 수치 미사용) |
| `node docs/verification/7-2-4/scripts/summarize-724.cjs …/scenes-*.json` | `results/SUMMARY.md` |
| `git diff --check` | 통과 |

서버·모바일 단위 테스트, E2E, 엔진 심층 검사는 제품 코드가 바뀌지 않아 재실행하지 않았다(직전 기록: 서버 561/561·모바일 225/225, Actions 두 workflow PASS).

### 7-2-4 마감 (2026-12-09, 사용자 A안 승인 · FT-TEST-017 VERIFIED)

제품 코드 무변경 재확인: 추적 제품 파일 334개(`apps`·`packages`·`scripts`, `apps/mobile/assets` 제외) sha256 전후 동일. `git diff --check`, `node --check docs/verification/7-2-4/scripts/measure-persist-broadcast.cjs`·`summarize-724.cjs` 통과. 지시에 따라 전체 회귀·부하 측정은 다시 실행하지 않았다. 재평가는 FT-TEST-018(7-4). 커밋 후 GitHub Actions 결과는 최종 보고에만 남긴다(기록용 추가 커밋 없음).

## 2026-12-10 7-2-5 상태 복제·정산 저장 비용 조사 (Claude Code, FT-TEST-016)

측정 전용, 제품 코드 무변경(기준 `6f0adbc`, 추적 334파일 sha256 전후 동일). 7-2-4 측정은 재사용했다. 상세·결과·한계는 [검증 자료](verification/7-2-5/README.md).

| 명령 | 결과 |
| --- | --- |
| `node docs/verification/7-2-5/scripts/measure-settlement.cjs scenes --only st6,st10,st10allin,st10allinbig,s5settle --samples 2 --label main` | 10회. st6·st10·s5settle 6회 단언 PASS. all-in 4회는 방장 승인이 메시지 상한(10초 30개)에 걸려 방 정지 → 단언 FAIL, 집계 제외(파일 보존) |
| `… scenes --only st10allin,st10allinbig --samples 2 --label allin` (승인 500 ms 간격) | 4회 단언 PASS |
| `… bigint --label main` | 마이크로벤치마크(게임 경로 아님) |
| `node docs/verification/7-2-5/scripts/summarize-725.cjs …` | `results/SUMMARY.md` |
| `git diff --check`, `node --check`(스크립트 2개) | 통과 |

서버 561·모바일 225·엔진 2,000핸드·정산 재시작 fault-injection·E2E·7-2-4 부하 측정은 제품 코드가 바뀌지 않아 재실행하지 않았다.

마감(2026-12-10 사용자 A안 승인, FT-TEST-016 VERIFIED): 유효 10회·무효 4회(합산 제외)·정산 320건 결과를 그대로 보존한다. 마감 시 확인: 제품 파일 334개 sha256 무변경, `git diff --check`, 측정 스크립트 `node --check` 통과. 이 성능 측정은 FT-BUG-027 기능 검증(7-1-1)과 별개다.

## 2026-12-10 7-2-6 누적 성능 개선 효과 및 최종 회귀 검증 (Claude Code, FT-TEST-019)

측정·검증 전용, 제품 코드 무변경(기준 `c17f5e9`, 추적 334파일 sha256 전후 동일). Before `1ea3831` / After `c17f5e9`. 상세·수치·한계는 [검증 자료](verification/7-2-6/README.md), 표는 [SUMMARY](verification/7-2-6/results/SUMMARY.md).

| 명령 | 결과 |
| --- | --- |
| `node docs/verification/7-2-6/scripts/prepare-versions.cjs before=1ea3831 after=c17f5e9 --harness c17f5e9` | 격리 사본 2개, blob 대조 일치(OFL.txt 줄 끝 필터 1건 제외, 바이트 동일) |
| `node docs/verification/7-2-6/scripts/verify-resolution.cjs before after` | 제품 파일 사본 밖 로드 0, shared 각 사본, 의존성 집합 동일 |
| `node docs/verification/7-2-6/scripts/run-726.cjs --phase all --seconds 25` | 17단계 exit 0(클라이언트·CPU×4·서버 ABBA, 서버 로그 ABBA, 상호 회귀, 수명 주기, 장애 복구) |
| `node docs/verification/7-2-6/scripts/run-726.cjs --phase serveroff` | 4단계 exit 0(서버 계측 끔 ABBA) |
| `git diff --check`, `node --check`(신규 스크립트 4개) | 통과 |

재사용: CI `c17f5e9`(서버 561/561·모바일 225/225·Expo export·Pages release·서버 이미지), 7-2-3 E2E, 각 단계 Codex 검증, 7-1-1 FT-BUG-027 검증. 재실행하지 않음: 전체 회귀·엔진 2,000핸드·fault-injection·7-2-4 12장면·7-2-5 정산 측정. 실기기·운영 환경 미검증.

마감(2026-12-10 사용자 CONDITIONAL PASS 승인, FT-TEST-019 VERIFIED, 7-2 전체 완료): 원시 집계 21개·runs.json·SUMMARY·실행 로그·소스 확인 결과를 보존한다. 마감 시 확인: 제품 파일 334개 sha256 무변경, `git diff --check`, 신규 스크립트 4개 `node --check` 통과. 전체 성능 측정·로컬 회귀는 반복하지 않았다. 잔존 조건은 [검증 자료 14절](verification/7-2-6/README.md#14-최종-마감-2026-12-10-사용자-conditional-pass-승인--ft-test-019-verified--7-2-전체-완료).

## 2026-12-10 7-3-1 인증 장애 처리 및 좌석 보호 (Claude Code, FT-BUG-033 P0)

구현(IMPLEMENTED · 미커밋 · 기준 `74540cf`). 로컬 자동 검증만이며 실제 Supabase·네트워크·실기기·운영 환경은 검증하지 않았다. 상세 [구현 자료](verification/7-3-1/IMPLEMENTATION.md), 로그 `verification/7-3-1/results/after-fix/logs/`.

| 명령 (저장소 루트) | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| `npm test` | 서버 612/612 (기존 561 + 신규 `auth-recovery` 33 · `auth-classification` 7 · `auth-client-recovery` 10 · `auth-quarantine` 1) |
| `npm run test --workspace=@boardgame/mobile` | 225/225 |
| `node --test docs/verification/7-3-1/scripts/auth-failure-after.test.ts` | 27/27 (원 24장면 정책 기준 재검증 + 구형 `74540cf` 클라이언트 L1–L3) |
| `node --test docs/verification/7-3-1/scripts/auth-failure-repro.test.ts` | 원본 보존: 수정 후 12 통과·12 실패(구 결함 고정 장면, 예상값) |
| `node docs/verification/7-3-1/scripts/app-auth-recovery.cjs` | 2/2 (실제 App 번들, 로컬 headless Chrome: 갱신 성공 시 같은 좌석 복귀, 실패 시 1회 후 정지·좌석 보호) |
| 집중 회귀(settlement-commit·settlement-faults·quarantine-leave·seat*·rebuy·heartbeat-diagnostics·friend-stats*·diagnostic-outage-lifecycle 등 14파일) | 164/164 |
| `node --test apps/server/test/deep/process-restart.test.ts` | 8/8 |
| `npm run export:web --workspace=@boardgame/mobile` · `check-web-release` · `checkPages` · `npm run export:mobile` | 통과(로컬 빌드만) |
| `git diff --check` | 통과 |

반복 안정성: 신규 서버 테스트 8회, docs 재검증 스크립트 9회, 구형 클라이언트 장면 10회 통과(L1 테스트 쪽 토큰 전환 경합 1회 발견 후 결정적으로 수정).

### 7-3-1 R1 Codex 1차 FAIL 보완 (2026-12-10, Claude Code, FT-BUG-033)

로컬 자동 검증·로컬 headless Chrome만. 상세 [R1-FIX.md](verification/7-3-1/R1-FIX.md), 로그 `verification/7-3-1/results/after-r1/logs/`, 테스트 대상 25파일 sha256 `manifest-before-run.sha256`(실행 전후 일치).

| 명령 (저장소 루트) | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| `npm test` | 서버 635/635 (신규 `auth-takeover-race` 10 · `auth-client-retry` 11 · `auth-classification` +2) |
| `npm run test --workspace=@boardgame/mobile` | 225/225 |
| `node --test docs/verification/7-3-1/scripts/auth-failure-after.test.ts` | 27/27 |
| `node --test docs/verification/7-3-1/codex-r1/rerun/*.test.ts docs/verification/7-3-1/codex-r1/rerun/*.cjs` | 24/26 (원본 auto-race는 대기 조건, leave는 상태 전용 단언 때문 — 조정본 `*.adapted.test.ts` 2/2) |
| `node docs/verification/7-3-1/scripts/app-auth-retry-leave.cjs` · `app-auth-recovery.cjs` | 실제 Chrome 2/2 · 2/2 |
| 집중 회귀 18파일 · `test/deep/process-restart.test.ts` | 228/228 · 8/8 |
| export:web · check-web-release · checkPages · export:mobile · `git diff --check` | 통과 |

### 7-3-1 R2 Codex 2차 FAIL 보완 (2026-12-10, Claude Code, FT-BUG-033)

로컬 자동 검증·로컬 headless Chrome만. 상세 [R2-FIX.md](verification/7-3-1/R2-FIX.md), 로그 `verification/7-3-1/results/after-r2/logs/`, 테스트 대상 29파일 sha256 `manifest-before-run.sha256`(실행 전후 일치).

| 명령 (저장소 루트) | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| `npm test` | 서버 675/675 (신규 `auth-handover-lifetime` 11 · `auth-client-episode` 29) |
| `npm run test --workspace=@boardgame/mobile` | 225/225 |
| `node --test docs/verification/7-3-1/codex-r2/rerun/independent.adapted.test.ts` | 2/2 (Codex 2차 실패 장면) |
| `node --test docs/verification/7-3-1/scripts/auth-failure-after.test.ts` | 27/27 |
| `node --test docs/verification/7-3-1/codex-r1/rerun/*.test.ts docs/verification/7-3-1/codex-r1/rerun/*.cjs` | 24/26 (R1과 같은 원본 2건) |
| `node docs/verification/7-3-1/scripts/app-auth-retry-leave.cjs after-r2` | 실제 Chrome 2/2 |
| 집중 회귀 21파일 · `test/deep/process-restart.test.ts` | 277/277 · 8/8 |
| `node docs/verification/7-3-1/scripts/r2-mutations.cjs <격리 사본>` | 결함 2종 모두 검출(7건·15건 실패), 사본 복구 확인 |
| export:web · check-web-release · checkPages · export:mobile · `git diff --check` | 통과 |

### 7-3-1 최종: Codex 3차 독립 검증 CONDITIONAL PASS → FT-BUG-033 VERIFIED (2026-12-10)

자료 [codex-r3](verification/7-3-1/codex-r3/REPORT.md). 3차 검증 이후 제품·테스트 코드 무변경(Codex `after.sha256` 1,406파일 · 29파일 매니페스트 일치 · `git diff` 동일)을 확인했으므로 전체 로컬 테스트·성능 검사·결함 주입은 다시 실행하지 않았다.

| 항목 | 결과 | 실행 |
| --- | --- | --- |
| TypeScript · 서버 675/675 · 모바일 225/225 · 정책 27/27 · 집중 277/277 · 재시작 8/8 · web/native export·release | 통과 | 재사용(Claude R2, `results/after-r2/logs/`) |
| 결함 주입 2종(7건·15건 실패 검출) · Codex 1차 묶음 24/26 + 조정본 2/2 | 기존 해석 유지 | 재사용 |
| Codex 3차 집중 104/104 · 2차 원본 실패 2/2 · 독립 경계 3/3 · 실제 Chrome 2/2 · 원본 1,406파일 무결성 | 통과 | Codex 직접 실행 |
| `node --test docs/verification/7-3-1/codex-r3/rerun/independent.adapted.test.ts` | 3/3 | Claude 직접(마감 시) |
| `git diff --check` | 통과 | Claude 직접(마감 시) |

## 2026-12-10 7-3-2 인증 RPC 최적화·인증 유효기간 관리 (Claude Code, FT-BUG-005 · VERIFIED)

자료 [IMPLEMENTATION.md](verification/7-3-2/IMPLEMENTATION.md) · 로그 `docs/verification/7-3-2/results/impl/logs/`. 기준 `540a8a6`, 미커밋. 모두 로컬·가상 인증 기준이며 실제 Supabase·네트워크·실기기·운영은 미검증이다.

| 명령 (저장소 루트) | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| `npm test` (서버) | 698/698 (신규 `auth-validity.test.ts` 23) |
| `npm run test --workspace=@boardgame/mobile` | 225/225 |
| `node --test apps/server/test/auth-validity.test.ts` | 23/23 (3회 반복) |
| 집중 회귀 29파일 (정산·quarantine·좌석·rebuy·heartbeat·친구 통계·진단·인증) | 365/365 |
| `node --test apps/server/test/deep/process-restart.test.ts` | 8/8 |
| `node --test docs/verification/7-3-2/scripts/7-3-1-policy-adapted.test.ts` | 27/27 (7-3-1 원본은 장애 주입 방식 때문에 8/27, 원본 무수정) |
| `node --test docs/verification/7-3-2/scripts/codex-r1-independent-adapted.test.ts` | 13/14 (남은 1건은 7-3-1부터 알려진 원본 leave, 조정본 통과) |
| 7-3-1 Codex R2·R3 독립 조정본 | 2/2 · 3/3 |
| `node docs/verification/7-3-2/scripts/app-auth-recheck.cjs` · `node docs/verification/7-3-1/scripts/app-auth-retry-leave.cjs ../../7-3-2/results/impl/chrome-retry-leave` (실제 앱 headless Chrome) | 2/2 · 2/2 |
| `node docs/verification/7-3-2/scripts/fault-injection.mjs <격리 사본>` | 변이 6/6 검출 (control 140/141, 1건은 알려진 원본) |
| `node docs/verification/7-3-2/scripts/measure-auth-rpc.mjs` (전후 2회 교차) | 6인 활성 129 → 39.5회/분 (−69.4%) |
| `export:web` · `check-web-release` · `checkPages` · `export:mobile` · `git diff --check` | 통과 |

주의: 7-3-1 원본 검증 스크립트(`auth-failure-after.test.ts`, `app-auth-recovery.cjs`)는 7-3-1 결과 폴더에 씁니다. 재실행하지 말고 7-3-2 조정본이나 래퍼를 쓰세요.

### 7-3-2 최종: Codex 독립 검증 CONDITIONAL PASS → FT-BUG-005 VERIFIED (2026-12-10)

| 항목 | 결과 | 실행 |
| --- | --- | --- |
| `node --test apps/server/test/auth-validity.test.ts` · 복구 회차 단일 검사 | 23/23 · 1/1 | Codex 직접 |
| 서버 698/698 · 모바일 225/225 · 집중 365/365 · deep 8/8 · 정책 조정본 27/27 · Chrome 2/2+2/2 | 통과 | 재사용(Claude 구현 단계, 로그는 manifest 밖) |
| 7-3-1 원본 정책 스크립트 on 7-3-2 | 8/27 (장애 주입 방식 사유, 실패 이력 보존) | 재사용 |
| 독립 검증 manifest 20개 파일 해시 | 일치 | Codex |
| `node --test apps/server/test/auth-takeover-race.test.ts` (M3 장면 3개 편입) | 13/13. 격리 사본 M3 변이에서 3건 실패(검출) | Claude 직접(마감 시) |
| `sha256sum -c docs/verification/7-3-2/results/impl/manifest.sha256` · `git diff --check` | 39/39 일치 · 통과 | Claude 직접(마감 시) |

서버 테스트는 701개(698 + 3)이다. 서버 전체는 마감 때 다시 실행하지 않았다. 결함 주입 M6은 900초 timeout이라 전체 완료로 표시하지 않는다.

## 2026-12-10 7-3-3~7-3-6 통합 구현 (Claude Code, FT-BUG-034·FT-BUG-032·FT-UI-035 · IMPLEMENTED)

근거·로그: [검증 자료](verification/7-3-3-to-6/README.md) 13~15절. 기준 `d20c4a2`, 미커밋, 로컬만.

| 명령 | 결과 |
| --- | --- |
| `npm test`(apps/server) | 713/713 |
| `npm test`(apps/mobile) | 231/231 |
| `node --test test/request-limits.test.ts test/log-redaction.test.ts`(apps/server) | 12/12 |
| `node --test test/host-crown.test.cjs test/table-seating.test.cjs test/game-ui.test.cjs test/audio-init.test.cjs`(apps/mobile) | 60/60 |
| `node --test ../../docs/verification/7-3-3-to-6/scripts/repro.test.ts`(apps/server) | After: RL-1·CONN-1·LOG-1 실패 = 해소, RL-2는 대기 큐 상한 1008, HOST-1 유지 |
| `node docs/verification/7-3-3-to-6/scripts/capture-host-crown.cjs` | 9장면 겹침 0 · 페이지 오류 0 |
| `npm run typecheck` | 통과 |
| `npm run export:web --workspace=@boardgame/mobile` · `check-web-release` · `checkPages` | 통과 · 통과 · 통과 (로컬 빌드만, 배포 없음) |
| `git diff --check` | 통과 |

미실행: 성능 Before/After·soak·엔진·오디오 대규모 재실행(지시), 실제 Railway·Supabase·실기기·네트워크.

## 2026-12-10 7-3 최종 보완 (Claude Code, FT-FEAT-014·FT-UI-035·FT-BUG-035 · IMPLEMENTED)

근거·로그: [검증 자료](verification/7-3-3-to-6/README.md) 22~23절. 기준 `d20c4a2`, 미커밋, 로컬만. 최종 상태 기준 각 1회.

| 명령 | 결과 |
| --- | --- |
| `node --test test/host-transfer.test.ts test/seat-*.test.ts test/rebuy.test.ts test/lobby.test.ts test/hand-seats.test.ts test/grace-limit.test.ts test/reconnect-turn.test.ts test/request-limits.test.ts`(apps/server) | 107/107 |
| `node --test test/table-seating.test.cjs test/seat-ux.test.cjs test/host-crown.test.cjs test/game-ui.test.cjs test/function-icons.test.cjs test/player-panel.test.cjs`(apps/mobile) | 57/57 |
| `npm test`(apps/server) | 718/718 |
| `npm test`(apps/mobile) | 235/235 |
| `npm run typecheck` | 통과 |
| `npm run export:web --workspace=@boardgame/mobile` · `check-web-release` · `checkPages` | 통과 · 통과 · 통과 (로컬 빌드만, 배포 없음) |
| `node docs/verification/7-3-3-to-6/scripts/capture-final-ui.cjs` | 35/35 · 페이지 오류 0 |
| `git diff --check` | 통과 |

## 2026-12-11 7-3-3~7-3-6 마감 (Claude Code)

| 명령 | 결과 |
| --- | --- |
| `node --test test/host-transfer.test.ts`(신규 저장 실패 회귀 포함) | 6/6 |
| `node --test test/host-transfer.test.ts test/request-limits.test.ts test/log-redaction.test.ts test/diagnostic-log-level.test.ts test/seat-*.test.ts test/rebuy.test.ts test/lobby.test.ts test/hand-seats.test.ts test/chip-limits.test.ts test/settlement-commit.test.ts`(apps/server) | 151/151 |
| `npx tsc --noEmit -p .`(apps/server) | 통과 |
| 전체 서버·모바일 suite | 반복 안 함(2026-12-10 최종 718/718·235/235 재사용, 이후 제품 코드 무변경) |

## 2026-12-11 7-3 CI 실패 수정 (테스트 전용)

| 명령 | 결과 |
| --- | --- |
| `node --test --test-name-pattern="4004 -> one refresh" test/auth-client-recovery.test.ts` × 20 (apps/server) | 20/20 (구 lobby 한도 30에서도 20/20) |
| `node --test test/auth-*.test.ts test/host-transfer.test.ts` | 146/146 |
| `npx tsc --noEmit -p .`(apps/server) | 통과 |
| `git diff --check` | 통과 |

## 2026-12-13 7-5 실전 플레이 피드백 PLAY-01~07 (Claude Code, 미커밋)

| 명령 | 결과 (Windows Node 24.19.0, Chrome) |
| --- | --- |
| `npm test` | 729/729 (신규 `river-autoreveal.test.ts` 2, pre-action PLAY-02, cardPresentation PLAY-07) |
| `node --test test/*.test.cjs` (apps/mobile) | 240/240 (신규 `play-7-5.test.cjs` 4, betting-ui 1) |
| `npm run typecheck` | 통과 |
| `node scripts/test-play-7-5-e2e.cjs` (신규, 3브라우저·로컬 서버) | 32/32 |
| `test-input-browser` · `test-matte-sweep` · `test-betting-e2e` · `test-information-e2e` · `test-unified-buttons` · `test-capacity-e2e` · `test-game-e2e` · `test-social-e2e` · `test-seat-e2e` | 통과 · 85/85 · 37/37 · 26/26 · 통과 · 통과 · 통과 · 65 · 통과 |
| `node docs/verification/7-5/scripts/equity-independent.mjs` | 28/28 PASS |
| `npm run export:web --workspace=@boardgame/mobile` · `check-web-release` · `checkPages(apps/mobile/dist)` | 통과 (로컬 빌드만, 배포 없음) |
| `git diff --check` | 통과 |

정책 변경으로 수정한 기존 기대값과 이유: [7-5 검증 2.1절](verification/7-5/README.md#21-정책-변경으로-바뀐-기존-기대값-약화-아님-이유-기록). 미실행: `measure-client-render`(문자열만 교체), soak·벤치마크(범위 제외), 실기기.

## 2026-12-13 7-5 R1 C75-01 (Claude Code, 미커밋)

| 명령 | 결과 |
| --- | --- |
| `node --test test/c75-01-reservation.test.ts` (apps/server, 신규) | 8/8 (3회 동일) |
| `node --test test/pre-action.test.ts test/river-autoreveal.test.ts` | 21/21 · 3/3 (river 5회 반복, 다음 핸드 nextHandAt 후 4~6 ms 1회) |
| `node --test docs/verification/7-5/r1/compat-matrix.mjs` (구 f6f34f4 클라이언트·서버 포함 4조합) | 7/7 |
| `node --test docs/verification/7-5/codex-review/independent.mjs` (Codex 원본, 무수정) | 4/5: 실패 1건은 결함 재현 시험(수정 후 기대값 변경이 정상) |
| `npm test` · 모바일 전체 · `npm run typecheck` | 738/738 · 241/241 · 통과 |
| `test-play-7-5-e2e` · `test-betting-e2e` · `test-information-e2e` | 32/32 · 37/37 · 26/26 |
| `export:web` · `check-web-release` · `checkPages` · `git diff --check` | 통과 (배포 없음) |

미실행(범위 제외): 나머지 E2E 6종 반복, 벤치마크, soak.

## 2026-12-13 7-5 R1 추가 보완 (Claude Code, 미커밋)

| 명령 | 결과 |
| --- | --- |
| `node --test test/c75-01-reservation.test.ts` (apps/server) | 12/12 (3회) |
| `node --test test/pre-action.test.ts test/river-autoreveal.test.ts` | 24/24 |
| `node --test test/betting-ui.test.cjs test/play-7-5.test.cjs` (apps/mobile) | 16/16 |
| `node --test docs/verification/7-5/r1/compat-matrix.mjs` | 7/7 |
| `npm test` · 모바일 전체 · `npm run typecheck` | 742/742 · 241/241 · 통과 |
| `node scripts/test-play-7-5-e2e.cjs` | 32/32 |
| `export:web` · `check-web-release` · `checkPages` · `git diff --check` | 통과 (배포 없음) |

## 2026-12-13 7-5 최종 마감 (재실행 없음)

제품 코드·테스트를 더 수정하지 않았다. R1 추가 보완 최종 실행(서버 742/742 · 모바일 241/241 · typecheck · play-7-5 E2E 32/32 · 웹 빌드·릴리스·Pages)과 Codex 독립 검증([7-5](verification/7-5/codex-review/REPORT.md), [R1](verification/7-5/codex-review-r1/REPORT.md))을 재사용한다. 마감 시 `git diff --check`만 다시 실행했다. Codex 원본 `codex-review/independent.mjs`는 R1 이후 3/5가 정상이다(두 타임아웃은 수정 전 결함 동작을 기다리는 재현 단언).

## 2026-12-13 8-1 사운드 최종 개선 (Claude Code, 미커밋)

| 명령 | 결과 |
| --- | --- |
| `npm run typecheck` | 0 오류 |
| `npm test` (apps/server) | 743/743 (S81-01 1개 추가) |
| `node --test test/*.test.cjs` (apps/mobile) | 257/257 (신규: `ui-sound.test.cjs` 10, `audio-init` 5, `fold-reveal` 1) |
| `node scripts/test-sound-8-1-e2e.cjs` (신규, Chrome 3브라우저 · A 390×844 세로 터치) | 48/48 |
| `test-play-7-5-e2e` · `test-betting-e2e` · `test-social-e2e` · `test-game-e2e` | 32/32 · 37 · 65 · PASSED |
| `test-table-ux-e2e` · `test-raise-ingame` · `test-menu-approval` · `test-information-e2e` · `test-seat-e2e` | 47 · 93/93 · 53/53 · 26 · PASSED |
| `export:web` · `check-web-release apps/mobile/dist` · `git diff --check` | 통과 (배포 없음) |

클릭음 에셋 재생성: `node scripts/generate-ui-click.cjs`(결정적 출력). 재생 호출 검증만이며 실제 청취·실기기는 미검증. 상세 [8-1 검증 자료](verification/8-1/README.md).

8-1 후속(클릭음 후보 A 적용): `generate-ui-click.cjs` 재생성 해시 동일 · 오디오 집중 시험 6파일 69/69 · `test-sound-8-1-e2e` 48/48 · `git diff --check` 통과. 전체 회귀는 사용자 지시로 반복하지 않았다.

## 2026-12-13 8-1 R1 (Codex C81-01~04 수정, Claude Code, 미커밋)

| 명령 | 결과 |
| --- | --- |
| `node --test test/ui-sound.test.cjs test/audio-init.test.cjs test/audio-hook.test.cjs test/render-clock.test.cjs test/sound-settings.test.cjs test/fold-reveal.test.cjs` (apps/mobile) | 76/76 |
| `node --test test/game-ui.test.cjs test/play-7-5.test.cjs` | 13/13 |
| `node --test test/*.test.cjs` (apps/mobile) | 264/264 |
| `node scripts/test-sound-8-1-r1-e2e.cjs` (신규, 수동 리버 공개 UI 클릭 0·리버음 1·공개 요청 1·정산) | 7/7 |
| `node scripts/test-sound-8-1-e2e.cjs` | 48/48 |
| `npm run typecheck` · `export:web` · `check-web-release apps/mobile/dist` · `git diff --check` | 통과 (배포 없음) |

서버 코드·시험 무변경으로 743/743 재사용. 상세 [8-1 R1](verification/8-1/r1/README.md).

## 2026-12-13 8-1 R2 (C81-04-R1 네이티브 seek 경합, Claude Code, 미커밋)

| 명령 | 결과 |
| --- | --- |
| `node --test test/ui-sound.test.cjs` (apps/mobile) | 19/19 |
| `node --test test/ui-sound.test.cjs test/audio-hook.test.cjs test/audio-init.test.cjs` | 66/66 |
| `npm run typecheck` · `git diff --check` | 통과 |

전체 모바일·서버·E2E·웹 빌드는 관련 코드 무변경으로 R1 결과 재사용. 상세 [8-1 R2](verification/8-1/r2/README.md).

## 2026-12-13 8-1 최종 마감

`node --test test/*.test.cjs` (apps/mobile) 267/267. 제품 코드는 R2 이후 바뀌지 않았다. 서버 743/743·E2E·웹 빌드는 R1/R2 결과를 재사용했다.

## 2026-12-13 8-2 칩 이동·게임 애니메이션 (Claude Code, 미커밋)

| 명령 | 결과 |
| --- | --- |
| `node --test test/table-motion.test.cjs test/table-motion-render.test.cjs` (apps/mobile, 신규) | 23/23 |
| `node --test test/*.test.cjs` (apps/mobile) | 290/290 |
| `node scripts/test-motion-8-2-e2e.cjs` (신규, Chrome 1280·390·320·768 관전자 + 10인 320, 결과 `.qa-web/motion-8-2/`) | 28/28 |
| 기존 `test-game-e2e` · `test-sound-8-1-e2e` · `test-sound-8-1-r1-e2e` · `test-play-7-5-e2e` · `test-table-ux-e2e` | 통과 · 48/48 · 7/7 · 32/32 · 47 |
| `npm run export:web --workspace=@boardgame/mobile` · `node scripts/check-web-release.cjs apps/mobile/dist` · `git diff --check` | 통과 · 통과 · 통과 |

서버 743/743은 서버 코드 무변경으로 재사용. 자동화 검증만이며 사람이 보는 확인·실기기는 미검증. 상세 [8-2](verification/8-2/README.md).

## 2026-12-14 8-2 R1 사용자 피드백 AN82-01~04 (Claude Code, 미커밋)

| 명령 | 결과 |
| --- | --- |
| `node --test test/table-motion-r1.test.cjs` (apps/mobile, 신규) | 17/17 (`TABLE_MOTION_SRC=<8-2 빌드>`로 실행 시 10 실패: 수정 전 재현) |
| `node --test test/*.test.cjs` (apps/mobile) | 307/307 |
| `node scripts/test-motion-8-2-e2e.cjs` (R1 단언 포함) | 38/38 |
| `node scripts/test-play-7-5-e2e.cjs` · `node scripts/test-sound-8-1-r1-e2e.cjs` | 32/32 · 7/7 |
| `npm run export:web --workspace=@boardgame/mobile` · `node scripts/check-web-release.cjs apps/mobile/dist` · `git diff --check` | 통과 · 통과 · 통과 |

서버 743/743 재사용(무변경). 상세 [8-2 R1](verification/8-2/r1/README.md).

2026-12-14 ALL IN 워드마크 보완(관련 집중만): `node --test test/table-motion-render.test.cjs test/table-motion.test.cjs test/table-motion-r1.test.cjs` 40/40 · typecheck 통과 · `node scripts/test-motion-8-2-e2e.cjs` 38/38. [8-2 R1 §10](verification/8-2/r1/README.md)

## 2026-12-14 8-2 R2 독립 UX 검수 승인 5건 (Claude Code, 미커밋)

| 명령 | 결과 |
| --- | --- |
| `node --test test/table-motion-r2.test.cjs` (apps/mobile, 신규) | 12/12 (`R2_SRC=<R2 이전 src>`로 실행 시 0/12: 수정 전 재현) |
| `node --test test/*.test.cjs` (apps/mobile) | 319/319 |
| `npx tsc -p tsconfig.json --noEmit` (apps/mobile) | 통과 |
| `node scripts/test-motion-8-2-e2e.cjs` (R2 단언 포함) | 60/60 (R2 이전 빌드: R2 단언 11 실패) |
| `node scripts/test-sound-8-1-e2e.cjs` · `node scripts/test-sound-8-1-r1-e2e.cjs` | 48/48 · 7/7 |
| `node scripts/test-play-7-5-e2e.cjs` · `node scripts/test-game-e2e.cjs` | 32/32 · 통과 |
| `npm run export:web --workspace=@boardgame/mobile` · `node scripts/check-web-release.cjs apps/mobile/dist` · `git diff --check` | 통과 · 통과 · 통과 |

서버 743/743 재사용(무변경). 지급–팟 효과음 Δ와 화면 비교는 [8-2 R2](verification/8-2/r2/README.md).

## 2026-12-14 8-2 R3 Codex 최종 검증 결함 C82-F01~03 (Claude Code, 미커밋)

| 명령 | 결과 |
| --- | --- |
| `node --test test/table-motion-r3.test.cjs` (apps/mobile, 신규) | 17/17 (`R3_SRC=<R3 이전 src>`: 14 실패) |
| `node docs/verification/8-2/r3/evidence/probe-r3.cjs [<src>]` | 이후 0 실패 · 이전 3 실패 |
| `node --test test/*.test.cjs` (apps/mobile) | 336/336 |
| `npm test --workspace=apps/server` (신규 `pot-awards` 3 포함) | 746/746 |
| `npm run typecheck` (전 워크스페이스) | 통과 |
| `node scripts/test-motion-8-2-e2e.cjs` (R3 단언 포함, 62개) | R3 단언 통과 · 전체 59/62 · 59/62 · 57/62 · 59/62 (환경 부하로 시간 단언 실패, R3 이전 클라이언트 대조 56/62 동일 유형) → 재실행 필요 |
| `node scripts/test-sound-8-1-e2e.cjs` · `test-sound-8-1-r1-e2e.cjs` · `test-play-7-5-e2e.cjs` · `test-game-e2e.cjs` | 48/48 · 7/7 · 32/32 · 통과 |
| `npm run export:web --workspace=@boardgame/mobile` · `node scripts/check-web-release.cjs apps/mobile/dist` · `git diff --check` | 통과 · 통과 · 통과 |

상세 [8-2 R3](verification/8-2/r3/README.md).

## 2026-12-14 8-2 최종 마감 집계 (사용자 승인, Codex R3 최종 PASS)

전체 테스트는 다시 실행하지 않았다(사용자 지시). 아래는 마감에 사용한 최종 결과다.

| 대상 | 결과 | 근거 |
| --- | --- | --- |
| 서버 전체 | 746/746 | [R3](verification/8-2/r3/README.md) |
| 모바일 전체 | 336/336 | [R3](verification/8-2/r3/README.md) |
| 8-2 Chrome E2E | 62/62 (2026-12-14 14:27 KST 낮은 부하 재실행. 이전 59/62·57/62는 프레임 지연, 외부 원인 미확정) | [R3 8절](verification/8-2/r3/README.md#8-낮은-동시-부하-조건에서-8-2-chrome-e2e-재검증) |
| 8-1 Chrome · 8-1 R1 · 7-5 Chrome | 48/48 · 7/7 · 32/32 | [R3](verification/8-2/r3/README.md) |
| TypeScript · web export · release check | PASS | [R3](verification/8-2/r3/README.md) |
| Codex R3 최종 독립 검증 | PASS | [Codex R3](verification/8-2/codex-r3/README.md) |

실기기·실제 청취·Safari/PWA/native·장기 성능은 10단계로 이관한다.

## 9-1 친구 접속 상태·직접 게임 초대 (2026-12-14, IMPLEMENTED)

| 명령 | 결과 | 근거 |
| --- | --- | --- |
| `node --test apps/server/test/presence.test.ts apps/server/test/presence-limits.test.ts` | 20/20 | [9-1](verification/9-1/README.md) |
| `npm test --workspace=@boardgame/server` | 766/766 | 〃 |
| `npm test --workspace=@boardgame/mobile` | 342/342 | 〃 |
| `node scripts/test-friends-9-1-e2e.cjs` (실제 App.tsx · Chrome 다계정) | 19/19 | [결과](verification/9-1/e2e-result.json) |
| `node scripts/test-game-e2e.cjs` · typecheck · export:web · check-web-release · `git diff --check` | PASS | 〃 |

### 9-1 최종 마감 (2026-12-15)

| 검증 | 결과 | 근거 |
| --- | --- | --- |
| 서버 전체 · 모바일 전체 · Chrome E2E | 826/826 · 354/354 · 21/21 | [R5](verification/9-1/r5/README.md) |
| presence 집중 · 인증·세션 인계 집중 | 80/80 · 81/81 | 〃 |
| R5 신규 서버 · 모바일 | 5/5 · 8/8 | 〃 |
| Codex R5 독립 서버 · 모바일 | 15/15 · 11/11 | [Codex R5](verification/9-1/codex-r5/README.md) |
| TypeScript · web export · release check · `git diff --check` | PASS | [R5](verification/9-1/r5/README.md) |
| 4인 게임 E2E | R3 PASS 참조(게임 경로 무변경) | [R3](verification/9-1/r3/README.md) |

CI 실패 수정(2026-12-15): 최초 push `567cbfe`의 GitHub Actions Check project 실패: `apps/mobile/test/presence-client.test.cjs:135`가 `../src/services/roomClient.ts`를 읽었으나 실제 파일은 `RoomClient.ts`다. 대소문자를 구분하지 않는 Windows 로컬(모바일 354/354)에서는 통과했고 Linux CI에서 ENOENT로 모바일 테스트 1건이 실패했다. Verify server image는 성공. 테스트 경로만 `RoomClient.ts`로 수정(제품 코드 무변경). 9-1 추가·변경 테스트 11개 파일과 E2E 스크립트의 경로 리터럴 56개를 대소문자 정확 일치로 검사해 불일치 0(수정 전 파일은 1건 검출). 관련 모바일 테스트 46/46, `git diff --check` 통과. 커밋 `fix(test): correct RoomClient filename casing for Linux CI`. [7.1](verification/9-1/r5/README.md#71-ci-실패-수정-2026-12-15)

마감 시 전체 테스트는 재실행하지 않았다(사용자 지시). 실제 Supabase RPC·iOS·Android 실기기·설치형 PWA·백그라운드·스크린리더는 10단계 필수 검증.

### 9-1 R5 (2026-12-14)

| 명령 | 결과 | 근거 |
| --- | --- | --- |
| `node --test apps/server/test/presence-r5.test.ts` (실제 lobby + 실제 PresenceClient) | 5/5 | [9-1 R5](verification/9-1/r5/README.md) |
| `node --test apps/mobile/test/presence-client-r5.test.cjs apps/mobile/test/presence-client-r5-repro.test.cjs` | 8/8 (R4 구현: 재현 2 FAIL) | 〃 |
| presence 집중(서버 R5~R1) · 인증 집중 · 서버 전체 · 모바일 전체 | 80/80 · 81/81 · 826/826 · 354/354 | 〃 |
| `node scripts/test-friends-9-1-e2e.cjs --out docs/verification/9-1/r5/e2e` · typecheck · export · release · `git diff --check` | 21/21 · PASS | [결과](verification/9-1/r5/e2e/e2e-result.json) |

### 9-1 R4 (2026-12-14)

| 명령 | 결과 | 근거 |
| --- | --- | --- |
| `node --test apps/server/test/presence-r4.test.ts` · `node --test apps/mobile/test/presence-client-r4.test.cjs` | 10/10 · 3/3 (R3 구현: 8 FAIL · 2 FAIL) | [9-1 R4](verification/9-1/r4/README.md) |
| presence 집중(R4~R1·presence·제한) · 인증 집중 | 75/75 · 81/81 | 〃 |
| 서버 전체 · 모바일 전체 | 821/821 · 346/346 | 〃 |
| `node scripts/test-friends-9-1-e2e.cjs --out docs/verification/9-1/r4/e2e` | 21/21 | [결과](verification/9-1/r4/e2e/e2e-result.json) |
| typecheck · export:web · check-web-release · `git diff --check` | PASS | 〃 |

### 9-1 R3 (2026-12-14)

| 명령 | 결과 | 근거 |
| --- | --- | --- |
| `node --test apps/server/test/presence-r3.test.ts` (R2-01~03, 친구 RPC·인증 시계 제어) | 10/10 (R2 구현: 9 FAIL) | [9-1 R3](verification/9-1/r3/README.md) |
| presence 집중(R3·R2·R1·presence·제한) · 인증 집중(`auth-validity`·`auth-recovery`·`auth-takeover-race`·`auth-handover-lifetime`·`auth-quarantine`) | 65/65 · 81/81 | 〃 |
| `npm test --workspace=@boardgame/server` · `--workspace=@boardgame/mobile` | 811/811 · 343/343 | 〃 |
| `node scripts/test-friends-9-1-e2e.cjs --out docs/verification/9-1/r3/e2e` | 21/21 | [결과](verification/9-1/r3/e2e/e2e-result.json) |
| `node scripts/test-game-e2e.cjs` · typecheck · export:web · check-web-release · `git diff --check` | PASS | 〃 |

### 9-1 R2 (2026-12-14)

| 명령 | 결과 | 근거 |
| --- | --- | --- |
| `node --test apps/server/test/presence-r2.test.ts` (R1-01~04 경합, 친구 RPC·인증 시계 제어) | 14/14 (R1 구현·R1 형식 `PRESENCE_PROTOCOL=r1`: 7 FAIL) | [9-1 R2](verification/9-1/r2/README.md) |
| `node --test apps/server/test/presence-r1.test.ts apps/server/test/presence.test.ts apps/server/test/presence-limits.test.ts` | 41/41 | 〃 |
| `npm test --workspace=@boardgame/server` · `--workspace=@boardgame/mobile` | 801/801 · 343/343 | 〃 |
| `node scripts/test-friends-9-1-e2e.cjs --out docs/verification/9-1/r2/e2e` | 21/21 | [결과](verification/9-1/r2/e2e/e2e-result.json) |
| `node scripts/test-game-e2e.cjs` · typecheck · export:web · check-web-release · `git diff --check` | PASS | 〃 |

### 9-1 R1 (2026-12-14)

| 명령 | 결과 | 근거 |
| --- | --- | --- |
| `node --test apps/server/test/presence-r1.test.ts` (C91-01~04 경합, 친구 RPC 시점 제어) | 18/18 (수정 전 코드: 14 FAIL) | [9-1 R1](verification/9-1/r1/README.md) |
| `node --test apps/server/test/presence.test.ts apps/server/test/presence-limits.test.ts` | 23/23 | 〃 |
| `node --test apps/server/test/support/measure-presence-r1.ts` (RPC·메시지량 측정, npm test 제외) | 측정표 | 〃 5절 |
| `npm test --workspace=@boardgame/server` · `--workspace=@boardgame/mobile` | 787/787 · 343/343 | 〃 |
| `node scripts/test-friends-9-1-e2e.cjs` (진행 중 게임 초대·관전·착석 요청 추가) | 21/21 | [결과](verification/9-1/e2e-result.json) |
| `node scripts/test-game-e2e.cjs` · typecheck · export:web · check-web-release · `git diff --check` | PASS | 〃 |

로컬 사용자 테스트: `node scripts/test-friends-9-1-e2e.cjs --serve --port 8191` 후 `http://127.0.0.1:8191/?user=A`(B·C 친구, D 대기, E 비친구). 실기기·운영 Supabase 경로는 미검증.
