# 7-2-3 FT-BUG-031 진단 로그 최적화 — 측정·검증 자료

2026-12-09 Claude Code 구현·로컬 검증, Codex 독립 검증 FAIL(R723-C01·C02) 후 보완(13절), Codex 2차 검증 FAIL(R723-R2-01·02) 후 C02 재보완(14절), Codex 최종 검증 CONDITIONAL PASS(R2-01·02 PASS) → 2026-12-09 사용자 최종 승인으로 **VERIFIED**(15절, 잔존 조건 승인). 이 표와 2절은 **최종 정책** 기준이며, 13·14절은 라운드별 역사 기록이다(당시 정책 서술 포함). 기준 HEAD `1eff37c`. 요약은 [testing.md 7-2-3](../../testing.md#2026-12-09-7-2-3-ft-bug-031-진단-로그-최적화-claude-code), 항목은 [체크리스트 FT-BUG-031](../../DEVELOPMENT_CHECKLIST.md)이 기준이며, 이 폴더는 근거 자료다.

- R71-12 원문은 저장소 문서에 없다(R71-04·R71-11과 같은 상황). 지시서 기술과 HEAD 코드, 7-2-1의 `client_board_restore` 관찰로 조사했다.
- 개인정보: 결과 JSON의 로컬 경로에 있는 Windows 사용자 이름을 `<user>`로 바꿨다. 토큰은 실행마다 무작위로 만든 로컬 전용 값이며 결과에 기록하지 않는다. 운영 인증값·운영 데이터는 없다.
- 제외: 변경 전 소스 사본(`.qa-web/logs-723/head`, `git archive 1eff37c apps packages`), 스모크·파일럿 실행, 임시 사본(`mut/`), Expo export 산출물.

## 1. 기존 로그 구조 (HEAD `1eff37c`)

| 위치 | 출력 | 활성 조건 | 생성 방식 |
| --- | --- | --- | --- |
| 서버 `lobby.ts` `diagnostic()` (`ws_*`) | stdout `console.info(JSON.stringify(logRecord(...)))` | **항상** (`options.diagnostic` 주입 시 대체) | 이벤트마다 객체 + `new Date().toISOString()` + 직렬화 |
| 서버 `seatEvents.ts` (`seat_*`·`rebuy`·`auto_action`·`chip_audit`…) | stdout/stderr | `SEAT_EVENT_LOG` 기본 켜짐, 방당 분당 120건 상한(오류는 무제한) | sink 없으면 즉시 반환 |
| 서버 `gameTiming.ts` (`game_*`) | stdout | `GAME_TIMING_LOG=1`일 때만 | 꺼지면 호출부에서 `timing.enabled`로 생략(확인) |
| 서버 `index.ts`·`lobby.ts` 고정 로그 | `server_started`·`server_stats`(60초)·`server_event_loop`(15초)·`server_error`·`room_error`·`room_state_lost`·`persistence_failed`·`stats_persistence_failed`·`server_shutdown` | 항상 | 고정 필드 |
| 클라이언트 `RoomClient` `diagnostic()` (`client_*`) | `console.info(JSON.stringify(...))` | **항상** | 이벤트마다 객체·시각·직렬화 |
| 클라이언트 `useGameAudio` `trace` (`game_audio` play_requested/finished/cancelled/error) | `console.info` | **항상** | 효과음마다 2줄 |
| 클라이언트 `useGameAudio` 생성 실패·복구 (`create_failed`·`create_recovered`) | warn/info | 항상(실패 묶음당 1회, FT-BUG-030) | 고정 |
| 클라이언트 `useRoom` `client_account` | info | 계정당 1회 | 해시 16자 |
| 클라이언트 `gameTiming.ts` (`client_room_received`·`client_board_restore`·`client_audio_*`…) | info | `EXPO_PUBLIC_GAME_TIMING_LOG=1` 또는 localStorage `friends-table.diagnostics.game-timing`=1 | 꺼지면 대부분 생략. 단 `roomReceived` 인자(`String(event.data).length`)는 항상 계산 |
| 클라이언트 `authClient`·`authErrors`·`useAccount` | info/warn | `__DEV__`만 | 고정 필드 |

측정 도구·테스트·배포 스크립트 출력은 제품 런타임 로그와 별개로 분류에서 제외했다.

## 2. 이벤트 분류 (변경 후)

| 이벤트 | 빈도(변경 전) | 변경 후 수준 | 비고 |
| --- | --- | --- | --- |
| `ws_message_enqueued`·`ws_request_started`·`ws_auth_completed` | 요청마다 각 1줄 | **debug** | `ws_request_started`(큐 대기)·`ws_auth_completed`(인증)는 1초 이상이면 기본에서도 **warn** |
| `ws_app_ping_received`·`ws_app_pong_sent` | 클라이언트당 5초마다 | **debug** | |
| `ws_transport_ping`·`ws_transport_pong` | 클라이언트당 15초마다 | **debug** | 왕복 1초 이상 pong은 **warn** |
| `ws_open`·`ws_admitted`·`ws_authenticated`·`ws_membership`·`ws_no_room`·`ws_cleanup`·`ws_replaced`·`ws_close_requested`·`ws_close` | 연결 수명 단위 | info | 유지 |
| `ws_transport_timeout`·`ws_terminate`(종료 사유 shutdown 제외)·`ws_auth_rejected`·`ws_auth_unavailable` | 이상 시 | **warn** | 기존 info |
| `ws_request_rejected` | 거부 시 | info, `RATE_LIMITED`는 **warn** | |
| `server_*`·`room_error`·`room_state_lost`·`persistence_failed`·`stats_persistence_failed` | 낮음 | 기존 그대로(info/error) | FT-BUG-027 진단 필드 변경 없음 |
| `seat_*`·`rebuy`·`auto_action`·`pre_action`·`membership_takeover`·`chip_audit` | 방당 분당 ≤120 | 기존 그대로 | 승인된 정책(2026-11-25) 유지 |
| `game_*`(서버 timing) | 옵트인 | 기존 그대로 | |
| `client_heartbeat_tick`·`client_ping_queued`·`client_ping_sent`·`client_pong`·`client_request_sent`·`client_token_wait_started` | 5초마다·요청마다 | **debug** | 1초 이상 늦은 타이머·pong·전송 대기는 **warn** |
| `client_connect`·`client_open`·`client_server_connection`·`client_close`·`client_cleanup`·`client_retry_scheduled` | 연결·재시도마다 | info | 한 장애 안에서 1~3번째·10번째마다 재시도는 전부 출력, 그 밖에는 장애 안에서 처음 나온 원인만 출력. 원인 = 고정 원인 분류(1,052비트, 14·15절)의 칸(이벤트 + 정규화 사유·실패 분류·닫힘 코드 분류 + 수준). 오래된 소켓 줄은 현재 장애 집계에서 제외 |
| `client_connection_lost`·`client_timeout`·`client_socket_error`·`client_auth_unavailable`·`client_session_rejected` | 이상 시 | **warn** | 위와 같은 재시도 집계 |
| `client_retry_summary` (신규) | 장애 종료 시 1회 | info(recovered·cancelled·no_room·left·disposed)/warn(gave_up·auth_required·session_expired·rejected·account_replaced·session_replaced·connect_failed) | `attempts`(재시도 수)·`suppressed`(현재 소켓의 **생략된 로그 줄 수**, 생략된 재시도 수가 아님, 오래된 소켓 줄 제외)·`durationMs`(첫 손실 → 종료)·`outcome`·`causes`(현재 소켓에서 본 서로 다른 원인·수준 조합 수). 디버그에서는 집계하지 않아 `causes`·`suppressed` = 0. **`untracked`는 R2에서 폐지**(R723-C 시점에만 있던 필드, 13절) |
| `client_joined`·`client_request_rejected`·`client_app_state`·`client_account` | 상태 변화 | info | |
| `game_audio` play_requested/finished/cancelled | 효과음마다 | **debug** | |
| `game_audio` error | 재생 실패 | **warn** | 기존 info |
| `game_audio` create_failed/create_recovered | 실패 묶음당 1회/복구 1회 | 그대로 | FT-BUG-030 정책 유지 |
| `client_board_restore`(timing 옵트인) | 끊김 중 250ms마다 | 같은 손·revision·보드 반복은 1회 | 복원 동작은 매번 실행 |

## 3. R71-12 / `client_board_restore`

- 원인: `useGameAudio`의 250ms 시계가 연결이 끊긴 동안(`connected=false`, 화면 표시·앱 활성) `visuals.restore(hand)`를 초당 4회 호출하고, `CardPresentation.restore`가 상태 변화와 무관하게 매번 관찰자에 보고했다. 7-2-1(FT-BUG-029)에서 렌더링은 막았지만(동일 상태면 새 객체 없음) 보고는 그대로였다. 관찰자는 game timing 옵트인일 때만 있으므로 기본 배포에서는 출력되지 않는다.
- 변경: 보고 키(손·revision·보드 수)가 같으면 보고하지 않는다(문자열 하나만 보관, `prepare`가 초기화). 관찰자가 없으면 키도 만들지 않는다. 복원 처리 자체는 그대로 실행된다.
- 측정(timing 옵트인, 끊긴 6인 게임 30초): `client_board_restore` 120 → 0(표본 구간 전 1회), 전체 300 → 21줄.

## 4. 반복 로그의 주요 원인

1. 서버 `ws_*` 요청 단위·heartbeat 진단이 항상 켜짐: 요청 1건 = 3줄(`ws_message_enqueued`·`ws_request_started`·`ws_auth_completed`), app ping 1건 = 5줄, transport ping/pong = 2줄. 액션당 약 5.6~7.3줄.
2. 클라이언트 heartbeat 5초마다 5줄(`tick`·`ping_queued`·`token_wait_started`·`ping_sent`·`pong`)과 요청마다 2줄.
3. 클라이언트 오디오 trace: 효과음마다 2줄(재생 요청 + 완료/취소), 진행 게임에서 분당 약 470~520줄.
4. 연결 장애 중 1초마다 재시도 1회당 6줄(같은 실패 반복).
5. timing 옵트인 시 끊긴 동안 `client_board_restore` 초당 4회.

## 5. 측정 조건

- Windows 11, Node v24.19.0, 설치된 Chrome(headless), 127.0.0.1 로컬 서버(메모리 로비), 실행마다 무작위 가짜 토큰. 외부 요청 차단. 측정 중 다른 부하 테스트 병렬 실행 없음(파일럿 1회는 TypeScript 검사와 겹쳐 제외).
- 버전: before = `1eff37c` 사본(`git archive`), after = 작업본. `@boardgame/shared`는 두 버전 모두 작업본을 쓴다(변경은 타입·상수 추가뿐이며 before 코드는 새 export를 쓰지 않음).
- **서버** [`scripts/measure-server-logs.cjs`](../../../scripts/measure-server-logs.cjs): 자식 프로세스 stdout = pipe(운영과 같은 기본 sink), `index.ts`와 같은 sink 구성(seat 이벤트 켜짐, timing 꺼짐, 60초 `server_stats`). 봇은 RoomClient처럼 5초 app ping, 차례 300ms 뒤 체크/콜. 장면 7개 × 45초, **ABBA**(버전별 2표본). CPU = `process.cpuUsage`(Windows 15.6ms 단위), ELU = `performance.eventLoopUtilization`, 지연 = `monitorEventLoopDelay`(Windows 타이머 해상도 때문에 평균은 약 15.5ms로 고정되어 차이만 의미). 처리량 = 관찰 봇이 본 수락 액션(`audioAction` revision)·완료 핸드.
- **클라이언트** [`scripts/measure-client-render.cjs --logs`](../../../scripts/measure-client-render.cjs): 실제 `App.tsx` production React 번들, 플레이어 A 390×844. 모든 console 호출을 문자열 배열에 쌓고(감싸기 비용만) 표본 구간 밖에서 이벤트별로 집계. 장면 8개 × 30초, **ABBA**(A1·B1·B2·A2). Playwright가 CDP Runtime을 켜 두므로 console 호출 비용은 DevTools 없는 실제 브라우저보다 크게 측정된다.
- 측정 도구 왜곡: 클라이언트 console 감싸기·서버 stdout 읽기는 두 버전에 같게 적용되고, 로그가 많은 before 쪽 비용을 약간 키운다. 메모리 내 가짜 logger(단위 테스트)와 실제 stdout/console 출력 측정은 구분했다.

## 6. 결과 — 서버 (ABBA 평균, 45초 × 2)

| 장면 | 줄/분 | KB/분 | 줄/액션 | 줄/핸드 | CPU % | ELU % | 지연 p99/max ms | 액션/분 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 대기실 6명 | 405 → **4** | 129.2 → 0.8 | – | – | 0.28 → 0.28 | 0.21 → 0.19 | 16.4/16.7 → 16.4/16.7 | 0 |
| 6인 정적 게임 | 412 → **4** | 131.4 → 0.8 | – | – | 0.16 → 0.31 | 0.18 → 0.16 | 16.4/18.5 → 16.4/17.8 | 0 |
| 6인 진행 | 895 → **11** | 288.8 → 2.3 | 5.60 → 0.07 | 134.3 → 1.6 | 1.34 → 1.35 | 1.20 → 1.16 | 16.4/20.5 → 16.5/21.8 | 160 = 160 |
| 10인 진행 | 1,201 → **8** | 387.3 → 1.7 | 6.93 → 0.05 | 300.3 → 2.0 | 1.63 → 1.27 | 1.41 → 1.35 | 16.4/21.3 → 16.5/20.9 | 173 = 173 |
| 관전자 4 + 6인 진행 | 1,173 → **11** | 377.6 → 2.3 | 7.30 → 0.07 | 175.9 → 1.6 | 1.56 → 1.42 | 1.37 → 1.35 | 16.3/20.2 → 16.4/21.2 | 161 → 160 |
| 정상 재접속(10초마다) | 927 → **53** | 295.1 → 13.2 | 5.80 → 0.33 | 139.1 → 8.0 | 1.25 → 1.44 | 1.16 → 1.20 | 16.4/21.5 → 16.5/19.6 | 160 = 160 |
| 멀티룸 5방 × 6인 | 4,486 → **37** | 1,449.1 → 8.2 | 5.58 → 0.05 | 134.6 → 1.1 | 4.13 → 4.13 | 4.59 → 4.43 | 16.6/21.5 → 16.7/21.4 | 804 = 804 |

- 변경 후 남은 줄: `server_event_loop`(15초), `chip_audit`(핸드마다), 재접속 장면은 `ws_open`·`ws_close`·`ws_cleanup`·`seat_hold`·`membership_takeover` 등 연결 수명 줄. 원본 [`results/server-abba-*.json`](results/), [`logs/server-abba.txt`](logs/server-abba.txt).
- `DEBUG_LOG=1`(after): 대기실 405·6인 892·10인 1,201·멀티룸 4,483줄/분 — 변경 전과 같은 상세 진단이 돌아온다([`logs/server-debug.txt`](logs/server-debug.txt)).
- **CPU는 의미 있게 달라지지 않았다.** 차이는 표본 간 흔들림(같은 버전 두 표본 사이 최대 ±0.6%p) 안이다. 한 줄 비용 측정([`scripts/line-cost.cjs`](scripts/line-cost.cjs): `logRecord` + `JSON.stringify` + `console.info` → pipe)이 약 2.3~2.7µs CPU이므로 멀티룸 4,486줄/분도 분당 약 12ms(약 0.02%)에 그친다. 이번 개선의 효과는 **로그 양(저장·수집·검색 부담, Railway 로그 처리량)** 이며 CPU 절감으로 해석하지 않는다. 운영 Railway의 로그 수집 비용은 측정하지 않았다.

## 7. 결과 — 클라이언트 (ABBA, 30초, 실행별 값)

| 장면 | console 호출/분 (A1, A2 → B1, B2) | KB/분 | 호출/액션 | CPU % | script ms/분 | 액션/분 |
| --- | --- | --- | --- | --- | --- | --- |
| 홈 | 0, 0 → 0, 0 | 0 → 0 | – | 0.04, 0.04 → 0.03, 0.05 | 0 → 0 | – |
| 대기실 | 60, 60 → **0, 0** | 16.6 → 0 | – | 0.06 → 0.06 | 4, 6 → 2, 2 | – |
| 6인 정적 게임 | 60, 60 → **0, 0** | 16.6 → 0 | – | 1.08, 1.10 → 1.05, 1.11 | 434, 446 → 418, 452 | – |
| 6인 진행 | 645, 643 → **0, 0** | 66.0 → 0 | 3.44 → 0 | 7.53, 7.27 → 7.38, 7.40 | 2646, 2548 → 2613, 2560 | 188 |
| 10인 진행 | 565, 565 → **0, 0** | 55.6 → 0 | 2.99 → 0 | 8.04, 7.97 → 8.08, 8.00 | 2941, 2931 → 2949, 2938 | 189 |
| 관전자(6인 진행) | 468, 468 → **0, 0** | 40.8 → 0 | 2.85 → 0 | 5.52, 5.50 → 5.52, 5.50 | 2028, 2004 → 1976, 1984 | 164 |
| 정상 재접속(10초마다 소켓 종료) | 643, 631 → **44, 44** | 69.0 → 10.3 | 3.40 → 0.23 | 7.84, 7.79 → 7.87, 7.60 | 2807, 2749 → 2766, 2686 | 188 |
| 장애 지속(서버 도달 불가, 게임 화면) | 360, 360 → **42, 42** | 64.8 → 7.6 | – | 1.56, 1.52 → 1.31, 1.46 | 709, 702 → 569, 656 | – |

- 원본 [`results/client-*.json`](results/), 실행 로그 [`logs/client-*.txt`](logs/). 처리량(액션·핸드)은 같다.
- 디버그 켬(after, localStorage `friends-table.diagnostics.debug`=1): 6인 진행 642/분, 장애 360/분 — 변경 전과 같은 줄이 돌아온다(`client-after-debug`).
- timing 옵트인(before → after): 6인 진행 1,910 → 1,272/분(timing 이벤트 수는 같고 heartbeat·audio trace만 빠짐), 장애 600 → 42/분(`client_board_restore` 반복 120/30초 → 0).
- **CPU·script 시간은 장애 장면의 소폭 감소(표본 간 흔들림과 겹침)를 빼면 차이가 없다.** 실제 모바일 배터리·전력 감소로 해석하지 않는다.

## 8. 비활성 로그의 계산 비용

- 서버: debug 이벤트는 호출부에서 `if (debugLog …)`로 막아 객체·시각·직렬화가 0건이다(테스트가 `JSON.stringify` 감시로 debug 이벤트 직렬화 0을 확인). 꺼진 가드 비용 약 0.005µs/회.
- 클라이언트: heartbeat·전송·pong debug 이벤트는 `if (this.debug …)`로 객체 생성 0, 오디오 trace는 꺼짐일 때 error 외에는 직렬화 0(테스트 확인). `gameTiming.roomReceived`는 `gameTiming.enabled`일 때만 호출(인자 계산 생략). `client_board_restore`는 관찰자가 없으면 키도 만들지 않는다.
- 로그 생성 과정의 부수 효과 확인: 대상 호출부는 값을 읽기만 한다(`Date.now()`·`performance.now()`). 생략돼도 제품 상태가 바뀌지 않는다. 장애 집계 카운터는 로그 전용이며 재시도·상태 전환에 영향이 없다(테스트에서 재시도 횟수 동일 확인).

## 9. 검증

| 검사 | 결과 |
| --- | --- |
| TypeScript(`npm run typecheck`) | 통과 |
| 서버 전체(`npm test`) | **528/528**(기존 514 + 신규 `diagnostic-log-level.test.ts` 14) |
| 모바일 전체 | **225/225** |
| Expo web export + `check-web-release` | 통과([`logs/export-723.txt`](logs/export-723.txt)). 번들에 `EXPO_PUBLIC_DEBUG_LOG` 미설정(인라인 제거), localStorage 키만 존재 |
| 브라우저 게임 흐름 | `test-seat-e2e`·`test-game-e2e`·`test-betting-e2e`(34)·`test-social-e2e`(65) 통과([`logs/e2e-*.txt`](logs/)) |
| `git diff --check` | 통과 |
| 고의 결함 주입 [`scripts/mutate-723.cjs`](scripts/mutate-723.cjs) (`.qa-web` 사본) | **12/12 검출** ([`results/mutation-results.json`](results/mutation-results.json)) |

기존 테스트 변경: `connection-diagnostics.test.ts`·`diagnostic-observability.test.ts`의 ping/pong·요청 상관 검사 2건은 이제 debug 수준이라 `debugLog: true`로 켜고 같은 단정을 유지했다. 기존 "모든 기본 출력 level=info" 단정은 이벤트별 정확한 수준(debug/warn/info) 단정으로 바꿨다(더 엄격). 기본 출력에 이 줄이 없음은 신규 테스트가 확인한다. 삭제한 단정은 없다.

결함 주입: M1·M2 수준 검사 제거(서버·클라이언트), M3·M4 비활성 직렬화 강제(서버·오디오), M5 장애 재시도 집계 제거, M6 restore 중복 억제 제거, M7 `ws_transport_timeout` 제거, M8 `room_error` 제거(기존 `chip-limits.test.ts`가 검출), M9 rate limit 수준 하향, M10·M11 가짜 토큰·방 코드 출력(서버·클라이언트), M12 logger 예외 전파.

## 10. 민감정보 점검

- 서버 로그 필드는 고정 이벤트명·숫자·해시(`accountRef`·`sessionRef` SHA-256 16자, `roomRef` HMAC)·임시 연결 ID다. 토큰·원본 UUID·닉네임·방 코드·IP·payload·카드 없음(기존 테스트 + 신규 테스트의 가짜 토큰·계정·닉네임·카드 문자열 검사).
- `room_error.errorMessage`(최대 200자)·`errorAt`(스택 3줄): 현재 서버 코드가 던지는 메시지는 고정 문구이며 보간되는 값은 설정 키 이름·최소 레이즈 금액뿐이다(카드·토큰 없음). **다만 예외 객체가 외부 문자열을 담으면 그대로 출력된다** — Codex가 가짜 JWT로 HEAD에서도 재현(R723-C04, 기존 위험·이번 회귀 아님). 후속 [FT-BUG-032](../../DEVELOPMENT_CHECKLIST.md).
- 클라이언트: 닫힘 사유는 허용 목록 외 `redacted`, 네이티브 오류는 고정 분류만. `game_audio` 생성 실패의 `error`는 오류 이름·메시지 160자다. 네이티브 예외 메시지에 가짜 JWT·이메일을 넣으면 그대로 출력된다(Codex 재현, HEAD 동일, FT-BUG-032). 홀카드·보드·덱·snapshot을 출력하는 경로 없음.
- 이번 변경이 만든 로그(debug 수준 조정·장애 요약·원인 판별)에는 노출 경로가 없다(13절 C04 검사). 기존 예외 문자열 경로는 위와 같이 남아 있으므로 "모든 오류 경로 민감정보 보호"로 단정하지 않는다. 인증 구조·게임 데이터 공개 정책은 변경하지 않았다.

## 11. 남은 위험·미검증

- `client_retry_summary`는 새 이벤트다. 장애 중 4번째 이후 같은 원인의 반복은 10번째마다만 출력된다(새 원인은 즉시, 생략 줄 수는 요약, 디버그로 전부 복원). 원인은 고정 분류(14절)의 칸으로 판별해 가득 차는 일이 없고, 오래된 소켓의 줄은 현재 장애 집계에 들어가지 않는다(시도 규칙으로만 출력, 생략 수에 미포함).
- 7-3 heartbeat 상관 분석 절차([multiplayer-heartbeat-followup.md](../../multiplayer-heartbeat-followup.md))는 이제 서버 `DEBUG_LOG=1`·클라이언트 디버그 스위치가 필요하다. 운영 Railway에 변수를 넣는 것은 별도 승인 대상이다.
- `ws_transport_timeout`·`ws_terminate` 등의 `level`이 info → warn으로 바뀌어 Railway 화면 표시 수준이 달라진다. 저장소 안에는 `ws_*`·`client_*` 로그를 읽는 분석 스크립트가 없다(검색 확인). 문서의 Railway 필터 예시는 `@event:`·`@connectionId:` 기준이라 수준 변경의 영향을 받지 않는다.
- CPU·배터리 개선은 확인되지 않았다(로그 양만 감소). 실기기(Android logcat·iOS Safari)·운영 Railway 로그 수집량은 측정하지 않았다.
- 개선 후보: `seat_events` sink 꺼짐 시 호출부 객체 생성(`SEAT_EVENT_LOG=0`일 때만 해당, 기본 켜짐이라 이번 범위 밖), `server_event_loop` 15초 주기 유지(7-4 부하 시험용).

## 12. 7-2-6 재사용

```
node scripts/measure-server-logs.cjs --label <이름> --versions before=<사본>,after=. --order ABBA --seconds 45
node scripts/measure-server-logs.cjs --summarize <결과.json>
node scripts/measure-client-render.cjs --logs --label <이름> [--src <사본>] --reps 1 --seconds 30
node scripts/measure-client-render.cjs --logs-compare <A1.json> <A2.json> <B1.json> <B2.json>
```

사본은 저장소 안에서 `git archive <커밋> apps packages | tar -x -C .qa-web/<폴더>` 후 `apps/server/node_modules`를 junction으로 연결한다. 결과는 `.qa-web/logs-723/`(git 제외)에 저장된다.

## 13. R723-C01~C04 보완 (Codex 독립 검증 FAIL 후, 2026-12-09)

Codex 검증 자료: 사용자 로컬 `verification-723`(저장소 밖) REPORT.txt·independent-final.log. 독립 신규 23건 중 10건 실패(C01 7·C02 2·C03 1), 기존 집중 198/198·독립 결함 6/6 PASS.

### C01 장애 종료·카운터 초기화 (수정)

- 원인: `endOutage`가 joined·포기·dispose에서만 호출돼 취소·방 없음·인증 거절·세션 대체·최종 거절·초기 연결 예외에서 요약이 빠지고, 이전 장애 카운터가 남아 다음 장애 첫 손실이 억제되거나 dispose 때 엉뚱한 결과·유휴 시간이 포함된 기간으로 요약됐다.
- 수정(`RoomClient.ts`): 최종 종료 경로마다 장애를 끝낸다. `disconnect(reason)`에서 최종 사유(cancel·no_room·left·account_replaced·session_replaced·dispose)면 정리 줄보다 먼저 종료하고, 재시도 내부 사유(new_attempt·connection_lost)는 종료하지 않는다. 비복구 오류는 `auth_required`·`session_expired`·`rejected`, 소켓 생성 예외는 `connect_failed`, 재시도 창 만료·세션 없음은 `gave_up`, joined는 `recovered`. 종료는 멱등이며 상태를 먼저 비우고(요약 출력이 실패해도 정리됨) 그 시각으로 기간을 잰다. 오래된 소켓의 콜백은 기존 generation 검사로 걸러져 새 장애를 시작·계산·종료하지 못한다. 네트워크 요청·재시도 간격·heartbeat·인증 정책은 그대로다.

| 종료 경로 | outcome | level | 확인 |
| --- | --- | --- | --- |
| 정상 joined(복구) | recovered | info | 단위·실제 App |
| 연결 취소(`cancel`, 방 없는 `leave`) | cancelled | info | 단위·실제 App(5,027ms, 취소 후 유휴 4초 제외) |
| noRoom | no_room | info | 단위·실제 App(생성 중 장애 후 재시도가 방을 못 찾음, 기존 동작) |
| AUTH_REQUIRED / SESSION_EXPIRED | auth_required / session_expired | warn | 단위 |
| 그 밖의 비복구 오류(최종 거절) | rejected | warn | 단위 |
| close 4003 / 4001 | account_replaced / session_replaced | warn | 단위 |
| 소켓 생성 예외 | connect_failed | warn | 단위 |
| 재시도 창 만료, 세션 없는 첫 실패 | gave_up | warn | 단위 |
| dispose(계정 변경·unmount: useRoom cleanup) | disposed | info | 단위 |

### C02 새 원인·심각도 (수정)

- 원인 키 = `event|reason|failureCategory|close code|level`. 사유는 내부 고정값, 닫힘 사유는 허용 목록(그 밖은 `redacted`), 실패는 고정 분류만 쓰므로 오류 원문·토큰·가변 문자열은 키에 들어가지 않는다.
- (R2에서 대체됨 — 14절) 장애마다 고정 크기(16) 배열에 기록. 1~3번째·10번째마다 재시도는 종전대로 전부 출력하고, 그 밖에는 장애 안에서 처음 나온 원인만 출력하며 같은 원인 반복만 센다. 원인표는 퇴출하지 않으므로(가득 차면 추가 안 함) 원인이 교대로 나와도 매번 새 원인으로 다시 출력되지 않는다. 장애가 끝나면 함께 비워진다. 디버그에서는 종전대로 전부 출력.
- 결과(단위): 반복 실패 후 TLS 오류·join_timeout 즉시 기록(warn), 같은 원인 반복은 10번째까지 생략, 닫힘 코드 변경 즉시 기록, 교대 원인 40회 출력 ≤ 단일 원인 + 1, 60개 서로 다른 원인에서 원인표 16·`untracked` 집계(R2에서 원인표·`untracked` 폐지, 14절), 새 장애에서 원인 초기화, 디버그 전부 출력·생략 0.

### C03 카드 복원 진단 경계 (검토 — 제품 변경 없음)

- 서버 불변성(코드 확인 + 신규 테스트): 핸드 ID는 `randomUUID()`, 보드는 `board.push`로만 늘어나며(`hand.ts`), 보드가 바뀌는 모든 전이(액션·런아웃·리버 공개)에서 `revision`이 증가한다. 체크포인트 복원도 같은 revision에 같은 보드를 복원한다. 따라서 같은 handId·revision·보드 수에서 카드만 바뀌는 snapshot은 정상 protocol에서 생기지 않는다. 신규 테스트가 300핸드(2~6인, 무작위 폴드·콜·레이즈·올인·런아웃·스퀴즈, 7스텝마다 체크포인트 왕복)에서 "보드는 덧붙이기만·보드 변경엔 새 revision·revision당 보드 1개·핸드 ID 고유"를 확인한다.
- 경계: 방 변경은 `restore(null)`(손 없음) 또는 다른 핸드 ID로 새 보고, 정상 연결 복귀는 `prepare`가 키를 비워 다음 복원이 새 보고, 계정 변경은 (R2 정정) 같은 `useGameAudio` 훅·`CardPresentation` 인스턴스가 유지되고, `useRoom`의 `roomStateForAccount`가 이전 계정의 room을 null로 가리므로 그 null 경계에서 복원 상태가 초기화되어 다음 복원이 보고된다(테스트). 처음 작성한 "새 훅 인스턴스" 설명은 실제 App 구조와 달라 정정했다.
- Codex 경계 테스트(같은 revision에 카드만 바꾼 snapshot → 보고 2회 기대)는 위 불변성을 어기는 입력이라 1회로 남는다(의도). 카드 값을 키에 넣지 않았다.

### C04 기존 민감정보 위험 (등록)

- `room_error.errorMessage`·오디오 `create_failed`의 예외 문자열 노출 가능성은 [FT-BUG-032](../../DEVELOPMENT_CHECKLIST.md)로 등록(7-3 인증·네트워크 안정화에서 검토). 이번에는 정산·quarantine·오디오 오류 처리를 바꾸지 않았다.
- 신규 로그 검사: 가짜 JWT·이메일·토큰 marker를 닫힘 사유·소켓 오류·비복구 오류 메시지에 넣어도 장애 로그·요약에 나오지 않는다(요약 필드는 허용 목록과 정확히 일치).

### 검증 (Claude 직접 실행, 원시 로그 [`logs/r723c/`](logs/r723c/))

| 검사 | 결과 |
| --- | --- |
| TypeScript(`npm run typecheck`) | 통과 |
| 신규 `diagnostic-outage-lifecycle.test.ts` | 27/27 (C01 17·C02 7·C03 2·C04 1) |
| 집중(신규 + diagnostic-log-level·connection-diagnostics·diagnostic-observability·heartbeat-diagnostics·reconnect-turn·mobile-client·cardPresentation·audioScheduler) | 121/121 |
| Codex 독립 테스트 `codex-independent.test.ts`(임시 복사 실행 후 삭제) | 14/15 — C01 7·C02 2 실패 해소, C03 경계 1건은 위 설명대로 의도 |
| 서버 전체 | **555/555**(528 + 27) — 결과 줄 [`server-full-results.txt`](logs/r723c/server-full-results.txt) |
| 모바일 전체 | **225/225** |
| Expo web export + `check-web-release` | 통과 |
| `git diff --check` | 통과 |
| 고의 결함 R723-C [`mutations-723c.cjs`](scripts/mutations-723c.cjs) | **6/6**(최종 경로 초기화 제거·거절 경로 초기화 제거·새 원인 예외 제거·이전 카운터 재사용·오래된 소켓이 새 장애 종료·원인표 무제한) |
| 기존 결함 12종 재실행(현재 코드, M5 패턴 갱신) | **12/12** |

결함 판정은 Codex 기준에 맞춰 강화했다: 기대한 실패(기본 `ERR_ASSERTION`, M12는 전파된 logger 예외)로 실패해야 검출이며 구문 오류·timeout·취소는 검출로 세지 않는다.

### 실제 App (headless Chrome, production React 번들, 로컬 서버, 기본·디버그 각 1회)

`node scripts/measure-client-render.cjs --logs --outage-lifecycle` → [`results/client-r723c-outage-*.json`](results/)

| 단계 | 재시도 소켓(기본/디버그) | 기본 출력 | 요약(기본) |
| --- | --- | --- | --- |
| B 방 만들기 중 장애 5초 → 연결 취소 → 4초 유휴 → 참여 상태 다시 확인 | 6 / 6 | 27줄(디버그 38) | cancelled, attempts 5, 5,027ms |
| C 새 장애(방 만들기 중 3.5초) → 방 생성 | 6 / 6 | 30줄 | no_room, attempts 4(새 장애 1부터) |
| A 대기실 14초 닫힘 → 19초 무응답(join_timeout) → 복구 | 17 / 17 | 32줄(디버그 119): join_timeout 첫 발생 기록, 반복 2회 생략 | recovered, attempts 17, suppressed 79, 41,186ms |
| D 연결 유지 20초 | 0 | 0줄(디버그 20) | – |

pageerror 0, 타이머: 홈 시작 [10000] → 종료 [5000(연결 heartbeat), 10000], timeout 0. 로그량(1회 표본, 전체 ABBA 반복 안 함): 6인 진행 0줄/30초, 정상 재접속 22줄/30초, 장애 지속 21줄/30초 — 보완 전 값(0·44/분·42/분)과 같다.

### 직접 실행과 재사용 구분

- 이번 직접 실행: 위 표 전부. 원시 로그 보존(서버 전체는 결과 줄만, 테스트 자체 JSON 출력 제거).
- 재사용(이번 미실행): E2E 4종(`logs/e2e-*.txt`, 보완 전), 서버 ABBA·클라이언트 ABBA(5~7절). 보완이 바꾼 것은 장애 중 클라이언트 로그 판별·종료뿐이라 정상 게임 경로와 서버는 영향이 없다.
- 첫 구현 보고의 서버 528/528·모바일 225/225는 원시 로그가 보존되지 않았다(Codex 지적). 이번 555/555·225/225가 그것을 대신하는 직접 실행 기록이다.

## 14. R723-R2-01·02 C02 재보완 (Codex 2차 검증 FAIL 후, 2026-12-09)

Codex 2차 검증 자료: 사용자 로컬 `verification-723-r2`(저장소 밖) REPORT.txt·`codex-r2-probes.test.ts`·r2-probes-final.log. 판정 FAIL — C01 PASS, C02 결함 2건(R2-01 원인표 포화 후 새 WARN 누락, R2-02 오래된 소켓의 원인표 오염), C03 정상 protocol 범위 수용(인위적 입력 1건 FAIL 유지), C04 BACKLOG 확인. 이번 수정 범위는 R2-01·02뿐이다(C01 연결 처리·C03 카드 로직·C04 미변경).

### R2-01 원인 분류와 고정 저장 (수정)

- 원인: 16칸 문자열 표를 재시도 수명 이벤트(connect·open·cleanup·retry_scheduled 등)와 장애 원인이 함께 쓰고, 정규화 원인 도메인에 16개 이하라는 불변성이 없어 표가 차면 새 원인(예: 14번째 시도의 첫 TLS WARN)이 반복으로 취급돼 생략됐다.
- 수정(`RoomClient.ts`): 상한을 키우지 않고 **유한 원인 분류(taxonomy)마다 고정 비트 1개**를 둔다. 장애 상태는 카운터 + `Uint32Array(33)`(1,052비트, 132바이트) 하나이며 장애마다 새로 만든다(종료 시 버림).

| 이벤트 | 판별 필드(정규화 값) | 칸 수 |
| --- | --- | --- |
| 재시도 수명(connect·open·server_connection·cleanup·retry_scheduled) | 이벤트만 | 5 |
| `client_socket_error` | `transportFailure` 분류 7종 + 그 밖 1 | 8 |
| `client_timeout` | RoomClient가 넘기는 사유 14종 + 그 밖 1 | 15 |
| `client_connection_lost` | 같은 사유 목록 + 그 밖 1 | 15 |
| `client_close` | 닫힘 코드 9종(1000·1001·1005·1006·1008·1011·1013·4001·4003) + 그 밖 1 × 세부 22(`safeCloseReason` 값 13 + 그 밖 1, 1006은 실패 분류 7 + 그 밖 1) | 220 |
| 합계 × 수준 4(debug·info·warn·error) | | 263 × 4 = 1,052비트 |

- 근거: 값은 모두 고정 생산자에서 온다 — `transportFailure`(7분류), `safeCloseReason`(허용 목록 11 + `empty`·`redacted`), RoomClient 내부 사유 상수, 로비·브라우저가 쓰는 닫힘 코드. 목록 밖 값(임의 close code, 모르는 사유·분류, 긴 문자열)은 해당 목록의 **"그 밖" 칸 하나**로 모이므로 입력이 무엇이든 칸이 늘지 않고, 칸끼리 서로 밀어내지 않는다(모든 알려진 원인이 서로 다른 비트임을 테스트로 확인). 오류 원문·토큰·이메일은 키에 쓰이지 않는다(분류 결과만 사용).
- 출력 규칙은 그대로다: 1~3번째·10번째마다 재시도는 전부, 그 밖에는 장애 안에서 처음 나온 원인만 즉시 출력하고 같은 원인 반복은 센다. 수준이 다르면 다른 원인(심각도 변화 첫 발생 보존). 디버그는 전부 출력하고 추적하지 않는다.
- 요약 필드: `causes` = 장애 중 현재 소켓에서 본 **서로 다른 원인 수**(비트 수). `untracked`는 저장 공간 부족이 없어져 **폐지**했다. `suppressed` = 생략된 현재 소켓 로그 줄 수(재시도 수 아님). 분석 도구 호환: 저장소 안에서 요약을 읽는 곳은 `scripts/measure-client-render.cjs` 하나이며 `untracked` 참조를 지웠다(다른 필드 무변경).

### R2-02 오래된 소켓 이벤트 분리 (수정)

- 원인: `onerror`·`onclose`의 진단이 generation 검사보다 먼저 호출되고 원인 키에 세대 구분이 없어, 이전 소켓의 늦은 이벤트가 현재 장애의 원인표를 채워 현재 소켓의 첫 오류·닫힘 출력을 막았다.
- 수정: 진단에 이미 실리는 `stale` 표시(= 기존 generation 비교)를 재사용해, 장애 중 오래된 소켓의 줄은 **현재 장애 상태를 전혀 바꾸지 않는다**(attempts·suppressed·causes·기간·outcome 불변). 기본 모드에서는 시도 규칙(1~3·10번째마다)에 해당할 때만 `stale: true`로 출력하고 생략해도 세지 않는다. 디버그에서는 전부 출력. 상태 전이용 generation 검사·소켓 수명·재시도 간격·heartbeat·인증·종료 정책은 그대로다.

### C03·C04 (변경 없음, 문서 정정)

- C03: 카드 복원 로직 미변경. 13절의 "계정 변경은 새 훅 인스턴스" 설명을 정정했다 — 실제로는 같은 `useGameAudio`·`CardPresentation`이 유지되고, `useRoom`의 `roomStateForAccount`가 이전 계정 room을 null로 가려 그 null 경계에서 복원 상태가 초기화된다. 신규 테스트 주석·단정도 같은 근거로 고쳤다. Codex의 인위적 입력(같은 handId·revision·보드 수에서 카드만 변경) 검사는 **여전히 FAIL**(1 ≠ 2)이며 숨기지 않는다.
- C04: FT-BUG-032 **BACKLOG 유지**(기존 예외 문자열 위험 미해결). 새 원인 판별·요약 출력에 가짜 JWT·이메일·토큰 marker가 나오지 않음을 기본·디버그 모두 확인(아래 테스트·Codex probe).

### 검증 (Claude 직접 실행, 원시 로그 [`logs/r723r2/`](logs/r723r2/))

| 검사 | 결과 |
| --- | --- |
| TypeScript(`npm run typecheck`) | 통과 |
| `diagnostic-outage-lifecycle.test.ts` | **33/33**(기존 27 + R2 6: 포화 후 첫 TLS·포화 후 첫 join_timeout·분류 전 칸 고유·장기 교대 300회·stale/live 경합·디버그 stale) |
| 집중 서버 7파일(lifecycle·diagnostic-log-level·connection-diagnostics·diagnostic-observability·heartbeat-diagnostics·reconnect-turn·mobile-client) | 101/101 |
| 집중 모바일(card-animation·audio-hook) | 15/15 |
| Codex R2 probe(`codex-r2-probes.test.ts`, 임시 복사 후 삭제) | 9/9 통과·1 건너뜀 — 아래 조정 참조 |
| Codex 1차 독립(`codex-independent.test.ts`) | 14/15 — C01 7·C02 2 통과 유지, C03 인위적 입력 1건 FAIL(의도·숨기지 않음) |
| Codex R2 카드 5건 · 훅 경계 1건 | 5/5 · 1/1 |
| 서버 전체 / 모바일 전체 | **561/561**(555 + 6) / **225/225** |
| `git diff --check` | 통과(줄바꿈 안내만) |
| 고의 결함 R2 [`mutations-723r2.cjs`](scripts/mutations-723r2.cjs) | **4/4** |
| R723-C 재실행 · 기존 12종 재실행 | **5/5**(C5 원인표 무제한은 표가 없어져 제거 — R2-M2·M4로 대체) · **12/12** |

- Codex probe 조정([`codex-r2-probes-adapt.diff`](logs/r723r2/codex-r2-probes-adapt.diff)): 제품 동작 단정은 그대로 두고, 폐지된 내부 구조를 읽는 부분만 바꿨다. ① probe 1·2의 사전 조건 `outage.causes.length === 16`(16칸 표가 찼는지) 제거 — 같은 이벤트열·attempts 14를 그대로 재생하고 첫 TLS·첫 join_timeout 출력 단정은 유지(요약 `causes` 17로 옛 상한 초과 확인). ② logger 예외 probe의 "이전 TLS 원인이 남지 않음" 단정을 비트셋 검사로 바꿈. ③ `untracked` 의미 probe는 필드 폐지로 건너뜀.
- 결함 주입 R2(기대한 `ERR_ASSERTION`으로만 검출 인정): M1 중요 원인 최초 출력 제거 → C02 8건 실패, M2 16칸 상한 재도입(저장 공간 포화 시 WARN 억제) → R2-01 포화 2건 실패, M3 stale 이벤트를 현재 원인에 반영 → R2-02 경합 실패, M4 장애 종료 후 원인 상태 유지 → 원인 초기화 2건 실패.
- 모의와 실제 구분: 포화·stale 경합은 실제 `RoomClient` 코드에 **모의 native/브라우저 WebSocket 이벤트**를 넣은 단위 검사다. 실기기의 실제 DNS·TLS 연쇄 장애는 재현하지 않았다.

### 실제 App (headless Chrome, production React 번들, 로컬 서버, 기본·디버그, 2회 실행)

`node scripts/measure-client-render.cjs --logs --outage-lifecycle` → [`results/client-r723r2-outage-*.json`](results/)

| 단계 | 재시도 소켓(기본/디버그) | 기본 출력(디버그) | 요약(기본) |
| --- | --- | --- | --- |
| B 장애 지속 → 연결 취소 → 4초 유휴 → 다시 확인 | 6 / 6 (1회차 디버그 7, 아래) | 27줄(38) | cancelled, attempts 5, 4,955·5,020ms, suppressed 9, causes 6 |
| C 취소 후 새 장애 → 방 생성 | 6 / 6 | 30줄(40) | no_room, attempts 4(1부터), causes 8 |
| A 원인 변경(닫힘 14초 → join_timeout 19초) → 정상 복구 | 17 / 17 | 31줄(119): join_timeout 첫 발생 1회, 반복 2회 생략 | recovered, attempts 17, suppressed 77, causes 10 |
| D 연결 유지 20초 | 0 | 0줄(20) | – |

- 각 장애 요약 1회, pageerror 0, 타이머 홈 [10000] → 연결 후 [5000(heartbeat), 10000], timeout 0, 새 상시 타이머·상태 누적 없음.
- 1회차 B 디버그 소켓 7개는 취소 시각(5,026ms)이 1초 재시도 경계에 걸린 장면 타이밍 차이다. 같은 장면 2회차는 6/6이고, 단위 검사(디버그 켜고 끈 소켓 수 동일)도 통과한다.
- R723-C 대비 기본 A 32 → 31줄·suppressed 79 → 77: 오래된 소켓 줄이 더는 현재 장애 생략 수에 들어가지 않기 때문이다(재시도·소켓 수 동일).
- 정상 6인 진행(`--logs --only game6-active --reps 1 --seconds 20`): console 0줄, 승인 액션 64, 완료 핸드 2, pageerror 0.

### 직접 실행과 재사용

- 직접: 위 표 전부(서버 전체·모바일 전체 포함).
- 재사용(이번 미실행): Expo web export·`check-web-release`(13절, 이번 변경은 RoomClient 진단 판별과 측정 스크립트 필드 1개), E2E 4종, 서버·클라이언트 ABBA(반복하지 않음).

## 15. 최종 마감 (Codex 최종 검증 CONDITIONAL PASS → 사용자 승인 VERIFIED, 2026-12-09)

Codex 최종 집중 재검증([codex/r3/REPORT.txt](codex/r3/REPORT.txt)): **CONDITIONAL PASS** — R2-01 PASS, R2-02 PASS, C01 PASS 유지. 조건: C03 정상 protocol 범위 수용, C04 BACKLOG 유지, 문서의 폐지된 `untracked` 설명 정리(2절 표를 이번에 정정). 사용자가 2026-12-09 최종 정책과 잔존 조건을 승인해 FT-BUG-031 **VERIFIED**, R71-12 진단 로그 최적화 완료.

### 최종 정책 (실제 코드 기준)

- DEBUG 기본 꺼짐. 필요 시 서버 `DEBUG_LOG=1`, 앱 `EXPO_PUBLIC_DEBUG_LOG=1` 또는 웹 localStorage 스위치로 켠다. 꺼진 debug 로그는 호출부에서 막아 객체 생성·직렬화가 없다.
- 반복되는 정상 로그는 debug로 내리고, 1초 이상 지연·이상 종료는 warn으로 남긴다.
- 장애 중 재시도: 1~3번째와 10번째마다는 전부 출력. 그 밖에는 장애 안에서 처음 나온 원인만 출력하고 같은 원인 반복은 생략·집계한다.
- 원인 = 고정 원인 분류의 칸(이벤트 + 정규화 사유·실패 분류·닫힘 코드 분류, × 수준 4). 263원인 × 4 = 1,052비트이며 장애마다 `Uint32Array(33)` 하나를 새로 만든다(데이터 영역 132바이트. 객체·헤더를 포함한 전체 힙 크기를 뜻하지는 않는다). 목록 밖 값은 목록별 "그 밖" 칸 하나로 모여, 포화되거나 서로 밀어내지 않는다.
- 오래된 소켓(`stale: true`)의 줄은 현재 장애의 attempts·suppressed·causes·기간·outcome을 바꾸지 않는다. 기본 모드에서는 시도 규칙에 해당할 때만 출력하고, 생략해도 세지 않는다.
- 최종 종료(복구·취소·방 없음·나가기·인증 만료/거절·최종 거절·세션/계정 대체·소켓 생성 예외·재시도 포기·dispose)마다 `client_retry_summary`를 정확히 1회 쓰고 상태를 즉시 비운다.
- 요약 필드 의미:
  - `attempts`: 재시도 수.
  - `suppressed`: 기본 모드에서 생략된 현재 소켓 재시도 로그 줄 수.
  - `causes`: 기본 모드에서 현재 소켓의 재시도 로그(재시도 수명 이벤트 포함)에서 본 서로 다른 원인·수준 조합 수. 재시도 횟수나 원문 오류 종류 수가 아니다.
  - `durationMs`, `outcome`.
  - 디버그 모드에서는 모든 줄을 출력하고 원인을 추적하지 않는다. 그래서 `causes`·`suppressed`는 0이지만, "원인이 없었다"는 뜻은 아니다. `attempts`·`durationMs`·`outcome`은 같게 기록된다.
  - `untracked`는 폐지.
- FT-BUG-027 장애·정산 진단, 인증·네트워크 진단 정보는 유지한다. 신규 로그에는 원문 오류·토큰·이메일이 없다. 게임·네트워크·인증·오디오 정책은 바꾸지 않았다.

### 승인된 잔존 조건

- **C03:** 정상 protocol의 handId(UUID)·append-only board·revision 불변성을 근거로 제품 무수정으로 수용한다. 같은 handId·revision·보드 수에서 카드만 바꾼 인위적 입력 검사는 **FAIL 그대로 보존**(expected 2, actual 1). 악성이나 손상된 snapshot까지 검증한 것은 아니다.
- **C04:** FT-BUG-032 P2 **BACKLOG**. 기존 `room_error.errorMessage`/`errorAt`·오디오 `create_failed`의 raw exception 문자열 노출 가능성은 미해결이며 7-3에서 검토한다. 실제 운영 인증값 유출이 확인된 것은 아니다.
- **실기기·운영:** 미검증 — iOS·Android·Safari·설치형 PWA의 장애 진단, 실제 DNS/TLS 장애 연쇄, 운영 Railway 로그 수집량·비용, 모바일 배터리·발열. CPU 성능 개선은 확인되지 않았다(로그 양만 감소).

### 검증 결과 (주체·라운드별, 합산하지 않음)

| 주체·라운드 | 직접 실행 | 결과 |
| --- | --- | --- |
| Claude R2 재보완(14절) | 서버 전체 · 모바일 전체 · `diagnostic-outage-lifecycle` · 결함 주입 R2 · 실제 App 장애 수명(기본·디버그 2회) · 정상 6인 20초 | 561/561 · 225/225 · 33/33 · 4/4 · PASS · console 0, pageerror 0, 승인 액션 64, 완료 핸드 2 |
| Codex 최종(r3) | 1,052 비트 인덱스 전수·전체 word 경계(31/32·63/64·bit 1051) · 기존 포화 실패 probe · stale 격리 · C01 · heartbeat/reconnect | PASS(`focused.log` 62건 중 61 PASS·0 FAIL·1 SKIP `untracked` N/A) · 26/26 |
| Codex 최종(r3) | 이전 독립 검사(`codex-independent`) | 14/15 — 과거 C01/C02 실패 9건 통과, C03 인위적 입력 1건 FAIL 보존 |
| Codex 최종(r3) | 독립 결함 주입(word 계산·최초 원인 예외·stale 분기·종료 초기화) | 4/4 |
| Codex 최종(r3) | 실제 App 장애 수명·정상 6인 20초 | PASS(소켓 기본=디버그 6·6·17·0, 요약 각 1회) · console 0, 액션 64, 핸드 2, pageerror 0 |

- R2 2차 검증의 기존 실패 3건(포화 후 첫 TLS·포화 후 첫 join_timeout·stale/live)은 Codex r3에서 모두 해소됐다.
- Codex는 Claude의 서버 561·모바일 225·결함 R2 4/4·App 결과를 **보존 로그 확인으로 재사용**했고(`codex/r3/reuse-evidence.json`), 독립 실행 수에 합산하지 않았다.
- 마감 단계에서는 로컬 검사를 다시 실행하지 않았다. 커밋 전에는 Codex 최종 검증 시점의 파일 해시와 대조해(1,120개, 변경 0) 제품·테스트 코드가 바뀌지 않았음을 확인했고, `git diff --check`를 실행했다.
- 전체 ABBA·Expo export·E2E 4종은 이전 라운드 결과를 재사용한다.

### Codex 검증 자료 보존 ([`codex/`](codex/))

- `codex/r1/`: 1차 독립 검증(FAIL, R723-C01~04) — REPORT, 독립 테스트(`tests/`), 결함 주입·성능 요약·보안 probe 스크립트와 로그, App 결과 JSON(`results/`).
- `codex/r2/`: 2차 검증(FAIL, R723-R2-01·02) — REPORT, `codex-r2-probes`·card·hook 테스트, 결함 주입 R2-M1~M4 로그, App 검사.
- `codex/r3/`: 최종 검증(CONDITIONAL PASS) — REPORT, `codex-r3.test.ts`(1,052 비트 전수), 조정 probe·준비 스크립트(`prepare.cjs`), 결함 주입 R3-M1~M4, App 검사, `roomclient-r2-r3.diff`, 재사용 근거.
- 제외: 격리 사본 전체(`after/` 트리), 원본 HEAD tar, 파일 해시 manifest, node_modules, 임시 DB. `git diff --check`를 통과하도록 4개 파일(`r2/tests/codex-r2-hook.test.cjs`·`r3/check-app-results.cjs`·`r3/roomclient-r2-r3.diff`·`logs/r723r2/codex-prior-independent.txt`)의 줄 끝 공백·끝 빈 줄만 지웠다(내용 무변경). Windows 사용자 이름은 `<user>`로 바꿨다. 인증값·운영 데이터는 없다(가짜 marker만).
- CI(커밋 후): GitHub Actions(`d518e03`): Check project PASS(run 48296773992 — TypeScript·서버 561/561·모바일 225/225·Expo export(dist·dist-web)·Pages 릴리스 검증) · Verify server image PASS(run 48296774276). 실제 배포 미발생(Railway 운영·테스트 저장소 트리거 0·마지막 배포 변화 없음(운영 2026-11-23 `e230511`), Cloudflare Pages는 `d518e03` Preview 기록 Idle·빌드 미실행, Production `deploy/web-staging` `e230511` 유지).
- 7-2-6 재사용: ABBA 측정 결과(`results/`, 5~7절)와 도구(`scripts/measure-server-logs.cjs`, `scripts/measure-client-render.cjs --logs [--outage-lifecycle]`)를 유지한다(12절).
