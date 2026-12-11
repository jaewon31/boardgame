# 7-3-3~7-3-6 필수 서버·네트워크 통합 조사

2026-12-10 · Claude Code · 기준 `d20c4a2`(feature/seat-management) · **조사 전용**(제품·테스트 코드 무변경, 정책 미확정, 커밋 없음).

> **최종 보완(2026-12-10, 수동 방장 위임·UI 3건)은 [19절 이후](#19-최종-보완-범위와-승인-2026-12-10-사용자)에 있다.** 11~18절은 1차 구현 기록으로 그대로 둔다(테스트 수·해시는 19절 이후가 최종).
> **구현 결과(2026-12-10, 승인 후)는 [11절 이후](#11-승인된-정책-2026-12-10-사용자)에 있다.** 1~10절은 조사 당시 기록으로 그대로 둔다(10절 Git 상태는 조사 시점 기준).

운영 목표 기준: 동시 플레이 최대 10명, 접속 최대 20명, 2개 방, 2~3시간, 기존 인프라.

자료:
- 재현 스크립트: [scripts/repro.test.ts](scripts/repro.test.ts)
- 실행 결과: [results/repro.txt](results/repro.txt) — `node --test docs/verification/7-3-3-to-6/scripts/repro.test.ts`, 5/5 재현, 가짜 계정·가짜 marker만 사용

재사용한 기존 자료(같은 조사를 반복하지 않음):
- 7-2-5 R71-06 관찰(방장 봇 승인 폭주로 30/10초 도달)
- 7-3-1 [classification](../7-3-1/classification.md)(방장 R71-07 연계)
- 7-3-2 재접속 18명 동시 측정(18/18 복귀) · 인증 RPC 연결별 관리
- Codex 7-2-3 R723-C04(FT-BUG-032 재현)
- [cloud-multiplayer-validation](../../cloud-multiplayer-validation.md)·[multiplayer-connection-investigation](../../multiplayer-connection-investigation.md)의 프록시 주의

7-1 R71-05·06·07·14 원문은 저장소에 없어(7-2 단계와 같은 상황) 지시서 기술과 현재 코드로 조사했다.

## 1. 현재 코드와 기존 정책

| 영역 | 현재 값 (코드) |
|---|---|
| 전체 연결 | 240 초과 시 1013 `Server busy` (`lobby.ts:1294`, `MAX_CONNECTIONS`) |
| IP당 연결 | **24**, 초과 시 1013 `Too many connections` (`lobby.ts:1297`, `MAX_CONNECTIONS_PER_IP`). 거절은 입장 요청 처리 **전**이라, 자기 옛 소켓을 대체하려는 재접속도 막힌다 |
| IP 식별 | `TRUSTED_PROXY_IPS`에 정확히 등록된 프록시만 X-Forwarded-For를 신뢰한다(`network.ts`). 운영 문서상 Railway는 **비워 둠** → 소켓 peer(프록시) 주소로 집계될 수 있다(기존 문서에 위험 기록) |
| 메시지 상한 | 소켓당 **10초 30개**, 31번째에서 오류 후 **1008 `Rate limit` 종료**(`lobby.ts:1516`). heartbeat `ping`, 거절된 요청, 형식 오류까지 모두 센다. 대기열 30 초과 시 1008(`lobby.ts:1327`) |
| 유형별 상한 | 채팅 2/초, 카드 공개·숨기기 12/초(거절만, 종료 없음), 리액션 3초 쿨다운(앱 버튼도 쿨다운 중 비활성). **카드 공개·숨기기는 앱에 쿨다운이 없다**(탭 1번 = 메시지 1개) |
| 클라이언트 재접속 | 고정 1초 간격, 5분 창, 지터 없음. 1008·1013·`RATE_LIMITED`·`AUTH_UNAVAILABLE`은 모두 일반 재접속(`RoomClient.ts:720,747,820`). 5분 뒤에는 `disconnected` 상태와 재시도 버튼 |
| heartbeat | 앱 5초 ping, 응답 없으면 15초 뒤 끊김 처리. 서버 전송 ping 15초 주기라, 응답 없는 소켓은 **15~30초 뒤 종료**된다. 7-3-2 이후 앱 ping은 인증 캐시 적중(RPC 없음) |
| 인증 RPC 동시성 | 7-3-2: 연결별 병합·취소, 입장 요청은 항상 새 RPC. 연결 수(최대 240)에 비례 |
| 방장 | 끊겨도 방장을 유지한다. 방장 이전은 `remove()` 안에서만 일어나며, 다음 접속 멤버(입장 순서)가 받는다(`lobby.ts:1173`). `remove`는 멤버 보관 시간(`RECONNECT_MS`, 기본 5분, 최소 3분) 만료 시 실행되고, 방장이 현재 판에 있으면 판이 끝난 뒤 실행된다 |
| 오류 로그 | `room_error`의 `errorMessage`(예외 메시지 200자)·`errorAt`(stack 2~4번째 줄), 앱 `game_audio create_failed`의 `describeError`(이름·메시지 160자)가 예외 문자열을 그대로 기록한다. 그 밖의 로그(인증·close reason·진단 이벤트)는 허용 목록·코드로 정제돼 있다 |

## 2. 재현된 결함 (현재 소스, 로컬)

| ID | 재현 | 결과 |
|---|---|---|
| RL-1 | 착석 플레이어가 카드 공개·숨기기를 초당 4회(12/초 상한 미만) 탭 | **29번째 탭(7.6초)에서 1008 `Rate limit` 종료**. 좌석은 끊김 보호 경로로 유지 |
| RL-2 | ping 29 + 채팅 2(거절됨) | 1008 종료. heartbeat와 거절된 요청도 상한에 포함 |
| CONN-1 | 같은 주소 24개 소켓(멤버 2 + 기타 22) 상태에서 멤버 재접속 | **1013 `Too many connections`**, 옛 소켓이 닫히면 같은 재접속 허용·좌석 복귀 |
| HOST-1 | 방장 끊김(보관 1.5초 설정) + 대기 중 착석 요청 | 보관 만료(1.5초)까지 방장 유지, 다른 멤버의 승인 무효. 만료 직후 첫 접속 멤버에게 이전, 대기 요청 유지, 새 방장 승인 성공 |
| LOG-1 | 판 진행 예외 메시지에 가짜 JWT·Bearer·refresh_token·이메일 삽입 | `room_error.errorMessage`에 **4/4 기록**. `where`·`reason`·`roomRef`·`handRef`·`errorName`은 메시지와 무관하게 남음 |

코드 분석(재현하지 않음):

- **같은 Wi-Fi 순간 끊김**:
  - 20명의 옛 소켓이 서버에서 15~30초 남는다. 이때 재접속 20개가 더해져 IP당 24를 넘는다.
  - 늦게 들어온 사용자는 1초마다 1013 재시도를 반복하고, 옛 소켓이 정리될 때까지(최대 30초) 복귀하지 못한다.
  - Railway 프록시 주소로 집계되는 경우에는 Wi-Fi가 달라도 **서버 전체 사용자가 24개를 공유**할 수 있다. 대표 검증(2개 방, 20명)만으로도 한도에 근접한다.
- **오류 stack**: `errorAt`는 stack 첫 줄만 건너뛴다. 예외 메시지에 줄바꿈이 있으면 메시지 일부가 `errorAt`에도 남는다.
- **방장 연속 승인(R71-06)**: 사람의 승인 속도로는 30/10초에 쉽게 닿지 않는다(10인 방 구성 시 방장 메시지는 약 12개). 다만 카드 탭·사전 액션 토글·ping이 같은 상한을 함께 쓴다. 7-2-5에서는 측정 봇이 실제로 이 상한에 도달했다.

7-3-4(재접속·heartbeat)는 새 결함을 재현하지 못했다.
- 7-3-2에서 18명 동시 재접속은 18/18 복귀했다.
- 4004 복구(회차당 refresh 1회)와 1013 복구(refresh 없이 재접속)는 7-3-1·7-3-2 테스트로 고정돼 있다.
- 네트워크 전환으로 IP가 바뀌면 새 연결이 즉시 멤버십을 넘겨받는다.
- 문제는 같은 IP에서 IP당 한도에 막히는 경우뿐이며, 이것은 CONN-1에 포함된다.

## 3. 게임플레이 영향

| 결함 | 영향 |
|---|---|
| RL-1·RL-2 | 정상 사용자가 강제로 끊긴다. 약 1초 뒤 재접속해 좌석·칩은 유지된다. 자기 차례에 재접속이 2초 유예보다 늦으면 자동 체크·폴드가 된다. 끊김 중 보낸 조작은 재전송되지 않는다. 효과음·애니메이션은 재접속 snapshot으로 다시 맞춰진다 |
| CONN-1 | 재접속이 최대 약 30초 지연된다. 그 사이 차례가 오면 자동 체크·폴드. 3분 좌석 보호 안이면 칩·좌석은 유지된다 |
| HOST-1 | 판 진행·자동 다음 판은 계속된다. 막히는 것은 착석 승인·리바이 승인·방 설정·첫 판 시작·칩 초기화이며, 보관 시간(기본 5분, 방장이 판 중이면 판 종료까지) 동안이다. 칩·정산에는 영향이 없다 |
| LOG-1 | 게임 영향 없음. 예외 문자열에 인증값이 섞이면 운영 로그에 남을 수 있다(실제 유출 증거 없음) |

## 4. 출시 전 필수 수정 (A, 추천안 · 승인 필요)

하나의 통합 구현 작업(서버 중심 + 앱 로그 1곳)으로 묶을 수 있다. 세 변경은 서로 다른 함수에 있고 결합이 약해, 테스트를 각각 둔다.

1. **A1 IP당 연결 기본값 24 → 60.**
   - 변경: `config.ts`·`lobby.ts` 기본값만. 구조와 1013 동작은 유지한다.
   - 이유: 20명 + 순간 끊김 때의 옛 소켓(최대 2배) + 여유를 담는다. 프록시 집계일 때도 사실상의 전체 한도가 60이 된다. 전체 240 상한은 유지한다.
   - 대안: Railway 변수 `MAX_CONNECTIONS_PER_IP=60`만 설정. 코드 변경은 없지만 운영 변경 승인이 필요하고, 저장소 기본값과 어긋난다.
2. **A2 메시지 상한 30 → 60/10초, `ping`은 세지 않음.**
   - 1008 종료(남용 방지)와 대기열 30, 유형별 상한(채팅·카드·리액션)은 유지한다.
   - "무조건 상향"과 "유형별 구분"을 비교하면:
     - 상향만: 1줄 변경이지만 heartbeat가 계속 예산을 먹는다.
     - 완전한 유형별 예산: 구조 변경이 크다.
     - **추천은 둘의 최소 조합**: 상향 + ping 제외. ping은 앱 자신의 생존 확인이고 응답 비용이 거의 없다.
3. **A3 FT-BUG-032 오류 문자열 정제.**
   - 작은 `redactSecrets()`를 기존 `packages/shared/src/connectionDiagnostics.ts`(이미 `safeCloseReason` 있음)에 둔다. 가리는 대상: JWT 형태(`eyJ…​.…​.…`), `Bearer …`, `access/refresh/id token=…`, `authorization: …`, `sb_secret_…`·`sb_publishable_…`, 이메일 → `[redacted]`.
   - 적용 위치:
     - `room_error.errorMessage`(두 곳)
     - `errorAt`: `at `로 시작하는 줄만 남긴다
     - 앱 `describeError`
   - 유지: 오류 이름·위치·`roomRef`·`handRef`·`street`, 엔진 오류의 한국어 메시지, FT-BUG-031 로그 억제·장애 요약·`DEBUG_LOG`, 정산·저장 실패 로그(이미 메시지 없음).

## 5. 제외·보류

| 분류 | 항목 | 이유 |
|---|---|---|
| B | 방장 이전을 3분 좌석 보호 종료 시점으로 앞당김(7-3-5 정책 B) | 현재도 보관 만료(기본 5분) 시 이전되고 판은 계속된다. 실제 플레이에서 승인 대기가 문제될 때 적용한다. 단, 운영 `RECONNECT_MS` 값이 크면(최대 30분) 공백도 커지므로 확인이 필요하다(9절) |
| B | 재접속 소규모 지터(예: 1초 ± 0.3초) | 20명 규모에서는 동시 재시도 부담이 작다(7-3-2에서 18명 동시 복귀). 고정 1초가 복귀는 가장 빠르다 |
| B | 재접속을 IP 한도에서 예외로 처리(같은 계정의 기존 멤버 대체) | A1로 부족할 때만 적용한다. 입장 처리 순서 변경이라 인증 인계(7-3-1/7-3-2)와 결합된다 |
| B | 카드 공개·숨기기 앱 쪽 디바운스 | A2로 충분하다. UI 입력 정책 변경이다 |
| C | 전체 연결 240·인증 RPC 동시성 상한·재접속 backoff·유형별 rate limit 체계·trusted proxy 재설계·방장 투표·관리자 계층·대규모 부하 | 현재 운영 규모에서 불필요하다 |

## 6. 승인이 필요한 정책과 추천안

1. A1: IP당 연결 60(추천). 코드 기본값 변경과 Railway 변수 중 하나를 고른다(추천: 코드 기본값).
2. A2: 메시지 60/10초 + ping 제외(추천). 1008 종료는 유지한다.
3. A3: 정제 규칙(4절 목록)과 적용 범위(서버 2곳 + 앱 1곳).
4. 7-3-5 방장 정책. 세 후보 비교:
   - **A. 현재 유지 (추천)**: 보관 만료 시 이전.
   - B. 3분 보호 종료 시 이전. 후보는 기존 규칙(접속 중 멤버 중 입장 순서 첫 번째)을 재사용하고, 판 중이면 판 종료 후 이전하며, 이전 후 옛 방장이 돌아와도 일반 멤버로 남는다.
   - C. 자발적 퇴장 즉시 이전 / 비정상 종료는 대기: **현재 동작과 같다**(나가기 → `remove` → 즉시 이전).
   - 방장 상황별 동작(현재 코드):
     - 플레이 중·올인: 판이 끝날 때까지 이전을 미룬다.
     - 관전 중: 보관 만료 시 이전.
     - 접속자 없음: 첫 멤버(오프라인 포함)에게 넘어가고 아무도 승인할 수 없다.
     - 대기 중인 착석·리바이 요청: 유지된다(HOST-1).
     - 만료 전 복귀: 방장을 유지한다.

## 7. 예상 변경 파일 (승인 시)

- `apps/server/src/config.ts`·`lobby.ts`: A1 기본값, A2 상한·ping 제외(수 줄), A3 `room_error` 두 곳(수 줄).
- `packages/shared/src/connectionDiagnostics.ts`: `redactSecrets()`(약 15줄).
- `apps/mobile/src/hooks/useGameAudio.ts`: `describeError` 1곳.
- 테스트:
  - `lobby.test.ts`·`diagnostic-log-level.test.ts`의 상한 반복 횟수(30·31 → 61)를 새 값에 맞춘다(약화 아님, 같은 단언).
  - 신규 테스트 1~2개 파일.
- 게임 엔진·족보·정산·UI·인증 흐름 무변경. 신규 의존성·migration 없음.

## 8. 최소 회귀 테스트 계획

- 신규 테스트:
  - 60번째 허용 / 61번째 1008, ping 무제한, 카드 탭 4/초 20초 유지(RL-1 반전)
  - IP당 25~60 허용 / 61 거절, 재접속 대체(CONN-1 반전)
  - 가짜 marker 정제: `room_error` 두 경로·줄바꿈 메시지·앱 `describeError`
  - FT-BUG-027 필드 유지
- 기존 집중: `lobby`·`diagnostic-*`·`connection-diagnostics`·`heartbeat-diagnostics`·`reconnect-turn`·`auth-*`·`seat-*`·`settlement-*`·`friend-stats*`
- 서버 전체·모바일 전체·typecheck 각 1회, `git diff --check`
- 성능 Before/After·부하·2000핸드·soak·Chrome 반복은 **하지 않는다**(A1~A3는 연결 수락·카운터·로그 문자열만 바꾼다)

## 9. 미검증 · 운영 확인 항목 (방법만, 접근하지 않음)

- Railway 변수를 읽기 전용으로 확인: `TRUSTED_PROXY_IPS`, `MAX_CONNECTIONS_PER_IP`, `MAX_CONNECTIONS`, `RECONNECT_MS`, `DEBUG_LOG`.
- Railway 로그에서 서로 다른 네트워크의 두 기기를 접속시킨다. 두 번째 기기의 `ws_admitted.connectionsForIp`가 2 이상이면 프록시 주소로 집계되는 것이다(IP는 로그에 남지 않는다).
- 같은 로그에서 `ws_close_requested` 사유 `Rate limit`·`Too many connections` 발생 수를 확인한다.
- Railway 엣지 프록시의 출발 주소가 고정인지 확인(공식 문서). 고정이 아니면 `TRUSTED_PROXY_IPS`를 쓸 수 없으므로 A1 값이 실질적인 전체 한도가 된다.
- 실제 같은 Wi-Fi 다중 기기, 모바일 네트워크 전환, iOS 백그라운드 끊김, 운영 지연은 미검증이다(7-3-7·7-4 통합 검증 대상).

## 10. Git 상태

- `d20c4a2`, 원격과 같다.
- 신규 파일은 이 폴더뿐이다(`README.md`, `scripts/repro.test.ts`, `results/repro.txt`).
- `.agents/`와 007 SQL은 미추적 상태로 보존했다.
- 체크리스트·PROJECT_STATUS·HANDOFF·decisions는 정책 승인 전이라 갱신하지 않았다.

## 11. 승인된 정책 (2026-12-10 사용자)

- A1: IP당 연결 기본값 24 → **60**(코드 기본값). 전체 240·`MAX_CONNECTIONS_PER_IP` 환경변수·1013 처리 유지. trusted proxy·Railway 변경 없음.
- A2: 소켓당 요청 30 → **60 / 10초**. 실제 정상 heartbeat ping만 제외하되 무제한 허용 금지(별도 최소 상한). 형식 오류·거절 메시지 보호, 1008 종료, 채팅·카드 공개·이모티콘 개별 제한 유지. 클라이언트 탭 디바운스 없음.
- A3(FT-BUG-032): 서버 `room_error` 2곳 + 앱 오디오 오류 로그 1곳. JWT·access/refresh token·Bearer·Authorization 헤더 값·Supabase 키·이메일 마스킹(message·stack 모두), 위치·종류·진단 정보 유지, FT-BUG-031 정책 유지.
- 7-3-4: 조사 결과 제품 변경 없음. 7-3-5: 방장 정책 **A(현재 유지)**.
- 방장 표시: 플레이어 패널 우측 상단 작은 왕관(샴페인 골드·고정 크기·애니메이션·새 문구 없음).

## 12. 구현 요약

| 항목 | 파일 | 내용 |
| --- | --- | --- |
| A1 | `apps/server/src/config.ts`, `lobby.ts` | 기본값 60(범위 2~6000 그대로). 수락 검사 fallback도 60 |
| A2 | `apps/server/src/lobby.ts` | `MESSAGE_LIMIT = 60`, `HEARTBEAT_FREE = 6`. 10초 창마다 형식이 올바른 `ping` 6개까지만 집계 제외(정상 클라이언트는 5초 간격·1개 대기, 창당 약 2개). 7번째부터의 ping·형식 오류 ping(`parseMessage` 실패)은 일반 요청처럼 집계 → ping 폭주도 61번째에서 `RATE_LIMITED` + 1008. 대기 큐 30 상한(`Too many pending requests`)·개별 제한 무변경 |
| A3 | `packages/shared/src/connectionDiagnostics.ts`(+`index.ts`) | 기존 진단 유틸 모듈에 `redactSecrets()`·`stackFrames()` 추가. Authorization/Proxy-Authorization 값, Bearer 값, JWT(`eyJ…`), `sb_secret_`/`sb_publishable_` 키, `access/refresh/id/provider token`·`api key`·`client secret`·`secret`·`password`·`token` = 값, 이메일 |
| A3 | `apps/server/src/lobby.ts` | `room_error` 두 곳(`roomFailed`·`roomQuarantined`): `errorMessage = redactSecrets(message).slice(0,200)`, `errorAt = stackFrames(stack)`(`at` 줄만 → 여러 줄 메시지가 stack 필드로 새지 않음). `where`·`reason`·`roomRef`·`handRef`·`errorName` 유지 |
| A3 | `apps/mobile/src/services/diagnosticsLog.ts`, `hooks/useGameAudio.ts` | `redactSecrets` 재노출(테스트 loader 호환) → `describeError` 정제 후 160자 |
| 왕관 | `apps/mobile/src/components/PlayerPanel.tsx` | `host?: boolean`. 기존 패널 `Icon`/`ICONS` 체계에 `crown` path 추가(신규 의존성 없음), 좌석 10px·내 패널 12px, 색 `panelInk.stack`(=`gold.light` 샴페인 골드, 폴드·퇴장으로 흐려진 패널에서는 `mutedStack`), 패널 상자 안 우상단(`right: GLOW+3`, `top: panelTop+2`), `pointerEvents="none"`. 방장일 때 이름에 오른쪽 여백만 추가(패널 크기 불변) |
| 왕관 | `services/playerPanel.ts` | `panelLabel(..., host)` → "이름, 방장, 보유 …" |
| 왕관 | `PokerTable.tsx`(호출 4곳 + 좌석 라벨 2곳), `TableSeatMap.tsx`(1곳), `TableSeat.tsx` | `host={room.hostId === id}`. 감싸는 버튼이 접근성 이름을 가진 경우(장식 패널) 버튼 라벨에 ", 방장" 추가 |

게임 엔진·정산·인증·재접속·방장 승계·heartbeat 주기·좌석 보호 시간 무변경. 신규 의존성·migration 없음.

## 13. 재현 Before / After

`node --test docs/verification/7-3-3-to-6/scripts/repro.test.ts`(apps/server에서). 각 장면은 "결함이 있다"를 단언하므로 After에서 실패 = 해결.

| 장면 | Before [repro.txt](results/repro.txt) | After [repro-after.txt](results/repro-after.txt) |
| --- | --- | --- |
| RL-1 카드 공개 4/초 → 31번째 1008 | 재현 | **해결**(40회·13.5초 유지) |
| RL-2 ping 29 + 거절 채팅 → 1008 | 재현(Rate limit) | 여전히 1008이지만 사유가 **`Too many pending requests`**(한 tick에 32개 동시 전송 → 유지된 대기 큐 30 상한). 요청량 상한 경로는 아님. 정상 클라이언트는 ping 1개만 대기 |
| CONN-1 IP 24개에서 재접속 거절 | 재현 | **해결**(25개 이상에서도 수락) |
| HOST-1 방장 보관 만료 시 이전 | 재현(현재 정책) | 동일(정책 A 유지 확인) |
| LOG-1 room_error에 가짜 token·이메일 | 재현(4/4 노출) | **해결**(0/4) |

## 14. 신규·수정 테스트와 결과

- 신규 서버 [request-limits.test.ts](../../../apps/server/test/request-limits.test.ts) 8개: IP 60 허용/61 거절 1013, 재접속 대체, 요청 60 유지/61 `RATE_LIMITED`+1008, ping 6개 제외, ping 폭주 1008, 형식 오류 ping 집계, 카드 탭 10/초 55회 유지, 방장 연속 승인(6인 + 34 요청) 유지 후 시작 가능.
- 신규 서버 [log-redaction.test.ts](../../../apps/server/test/log-redaction.test.ts) 4개: 정제 규칙 단위, stack 줄 선택, `room_error` 예외 경로·무결성 경로(가짜 값만).
- 신규 모바일 [host-crown.test.cjs](../../../apps/mobile/test/host-crown.test.cjs) 3개: 방장만 표시·접근성 "방장", 화면 폭 5종 × 좌우 카드 × 좌석/내 패널에서 고정 크기·이름/보유 칩/카드/D·SB·BB/상태 줄과 비겹침, 패널 크기 불변·터치 없음·정적.
- 추가: `table-seating.test.cjs` 대기실 왕관(호스트만·자기 자신·hostId 이동·관전 방장), `game-ui.test.cjs` 테이블 왕관(다른 좌석·내 패널·이동·관전 방장), `audio-init.test.cjs` `create_failed` 마스킹.
- 상한 변경에 맞춘 기존 테스트 반복 횟수: `lobby.test.ts`(30 → 2 + 58, 60에서 열림·61에서 1008), `diagnostic-log-level.test.ts`(31 → 61). 단언은 그대로(약화 아님).
- 개별 제한 유지 근거(기존 테스트, 전체 실행에 포함): `social.test.ts:104` 채팅 2/초, `social.test.ts:150` 반응 3초, `card-visibility.test.ts:231` 카드 공개 상한.

| 실행 | 결과 | 로그 |
| --- | --- | --- |
| 서버 전체 `npm test`(apps/server) | **713/713** | [server-suite.txt](results/server-suite.txt) |
| 모바일 전체 `npm test`(apps/mobile) | **231/231** | [mobile-suite.txt](results/mobile-suite.txt) |
| 신규 서버 2파일 | 12/12 | [new-server-tests.txt](results/new-server-tests.txt) |
| 모바일 관련 4파일 | 60/60 | [new-mobile-tests.txt](results/new-mobile-tests.txt) |
| `npm run typecheck`(전 workspace) | 통과 | [typecheck.txt](results/typecheck.txt) |
| `export:web` · `check-web-release` · `checkPages` | 통과(로컬 빌드만, 배포 없음) | [web-build.txt](results/web-build.txt) |
| `git diff --check` | 통과 | — |

인증·복구(`auth-*`)·좌석·칩·정산·quarantine(`seat-*`·`chip-limits`·`rebuy`·`settlement-*`·`quarantine-leave`·`auth-quarantine`)·진단(`diagnostic-*`·`connection-diagnostics`·`heartbeat-diagnostics`)·`reconnect-turn`·`friend-stats*`는 서버 전체 실행에 포함되어 모두 통과했다. 성능·soak·엔진·오디오 대규모 재실행은 하지 않았다(지시).

## 15. 방장 왕관 화면 검증 (Playwright, headless Chrome)

[scripts/capture-host-crown.cjs](scripts/capture-host-crown.cjs): 실제 `GameScreen`(기존 `ingame-card-chip-fixture.jsx`, 번들 시 방장·시점만 URL로 바꿈 — 파일 무변경)과 실제 `LobbyScreen`([scripts/lobby-host-fixture.jsx](scripts/lobby-host-fixture.jsx)). 왕관마다 이름(보이는 글자)·보유 칩·카드·D/SB/BB·상태 줄과의 겹침과 화면 안 여부를 측정했다. 9장면 **문제 0 · 페이지 오류 0**([results.json](results/host-crown/results.json), [capture.txt](results/host-crown/capture.txt)). 대표 화면 6장만 보존:

| 화면 | 파일 |
| --- | --- |
| 대기실 390, 다른 사람이 방장(긴 이름 말줄임) | [lobby-host-other-390.png](results/host-crown/lobby-host-other-390.png) |
| 대기실 320, 내가 방장 | [lobby-self-host-320.png](results/host-crown/lobby-self-host-320.png) |
| 6인 게임 390, 다른 사람이 방장 | [game-6p-host-other-390.png](results/host-crown/game-6p-host-other-390.png) |
| 6인 게임 430, 내가 방장(내 패널 12px) | [game-6p-self-host-430.png](results/host-crown/game-6p-self-host-430.png) |
| 10인 게임 320 | [game-10p-host-other-320.png](results/host-crown/game-10p-host-other-320.png) |
| 관전자 시점, 착석한 방장 | [game-spectator-sees-host-390.png](results/host-crown/game-spectator-sees-host-390.png) |

측정만 하고 이미지는 버린 장면: 대기실·게임의 관전 중 방장(왕관 0개), 10인 오른쪽 좌석(카드가 패널 끝쪽).

- 왕관은 D/SB/BB 원판(아바타 좌하단, 글자)과 위치·모양·색이 모두 달라 구분된다.
- 방장 변경·이탈·복귀: 왕관은 서버 `room.hostId`만 따른다. 오프라인 방장은 보관 만료 전까지 방장이므로 왕관이 그대로 남고(끊김은 기존 아바타 표시가 담당), 승계되면 새 방장 패널로 옮겨진다(테스트로 확인, 실제 끊김 장면 화면은 미촬영). 폴드·퇴장으로 흐려진 패널에서는 왕관도 같은 흐린 금색이 된다.

## 16. 중복·관찰 보고 (삭제·수정하지 않음)

- **방장 표시 중복(보고, 승인 없이 제거 안 함):**
  - 기존 요소: `TableSeat` `seatInfo().detail`의 "방장 · " 문구가 대기실 좌석 아래 작은 글자로 보인다. 같은 정보가 좌석 버튼 접근성 이름에도 들어간다.
  - 신규 요소: 왕관(대기실·게임 공통).
  - 중복 이유: 대기실에서 같은 좌석에 왕관과 "방장 · 착석"이 함께 보인다.
  - 권장안: 대기실 좌석 아래 문구에서 "방장 · "만 빼고 상태("착석" 등)는 유지. 승인 시 `seatInfo` 한 줄과 기존 테스트 단언(`/방장/`) 조정.
  - 영향 범위: 대기실 좌석 1곳. 홈 "참여 중인 방 · 방장"은 방 목록 맥락이라 중복으로 보지 않는다. 방장 전용 메뉴·승인 패널은 기능이라 해당 없음.
- **관전 중 방장:** 테이블에 패널이 없으므로 왕관이 없다. 현재 앱에는 관전자 목록 화면이 없다(관전 정보는 본인의 "관전 중 · …" 안내 줄뿐). 표시 후보(미구현): ① 게임·대기실 상단 방 정보 줄("ABCD2345 · 100/200 · 착석 6/6") 끝에 방장이 관전 중일 때만 작은 왕관 + 닉네임, ② 방장 본인에게만 "관전 중" 안내 줄 앞에 왕관. 추천은 ①(다른 참가자도 방장을 찾을 수 있고 테이블 고정 좌표에 영향 없음). 둘 다 새 문구·요소라 별도 승인 대상.
- **기존 결함 관찰(이번 변경과 무관, FT-BUG-035로 등록만):** 대기실 `TableSeatMap`은 좌석 상세 문구를 고정 `top: 44`에 그린다. 패널이 44px보다 높아 "착석"·"연결 끊김 · 자리 보존 중" 같은 문구가 패널의 보유 칩 줄과 상태 알약 위에 겹친다(왕관이 없는 좌석에도 같다. 이번 diff는 `host` prop 1개뿐). fixture 화면에서 관찰했고, 실제 앱 대기실 화면에서 재확인이 필요하다.

## 17. 미검증 항목

- 실제 Railway 프록시 뒤 IP 집계(`TRUSTED_PROXY_IPS`)·실제 `MAX_CONNECTIONS_PER_IP`·`RECONNECT_MS` 설정값: 배포 전 읽기 전용 확인으로 남김(9절 방법).
- 실제 같은 Wi-Fi 다중 기기, 실제 네트워크 지연·모바일 망 전환, iOS 백그라운드.
- 실제 Supabase/Railway 예외 문자열 형태(정제 규칙은 가짜 값으로만 검증. 규칙 밖 형식의 비밀값은 걸러지지 않을 수 있음).
- 실기기·설치형 PWA·네이티브(Android/iOS)에서 왕관 렌더링, 실제 스크린리더 낭독.
- 방장 실제 끊김·복귀 화면 촬영(단위 테스트로만 확인).
- Codex 독립 검증 전이므로 **VERIFIED 없음**.

## 18. 파일 해시 · Git 상태

- SHA-256(1차 시점, 이후 일부 파일이 바뀜): [results/sha256-round1.txt](results/sha256-round1.txt). 최종 manifest는 25절.
- 기준 `d20c4a2`, 미커밋·push·배포 없음. `.agents/`와 `supabase/migrations/007_friend_stats_permission.sql`은 미추적 그대로 보존.

## 19. 최종 보완 범위와 승인 (2026-12-10 사용자)

- 최종 승인(1차 구현 그대로 유지): IP당 연결 60, 일반 요청 60/10초, 정상 ping 6회/10초 일반 집계 제외, 개별 요청 제한·대기 큐 상한 유지, FT-BUG-032 마스킹 유지, 자동 방장 승계·재접속 정책 유지, 왕관 좌석 10px·내 패널 12px.
- 이번 범위: 수동 방장 위임, FT-UI-035 중복 문구 제거, 관전 중 방장 상단 표시, FT-BUG-035 대기실 상태 문구 겹침.

## 20. 수동 방장 위임 (FT-FEAT-014 신규 등록)

**구현 여부 확인:** 1차 구현 보고에는 없었고, 코드(`transferHost`·위임 관련 메시지·UI)·체크리스트·decisions 어디에도 없었다(검색 결과: 나가기 안내 문구 "방장이 나가면 다른 참여자에게 위임" 1곳뿐, 자동 승계 설명). 해당 체크리스트 항목이 없어 **FT-FEAT-014**로 새로 등록하고 이번에 구현했다.

| 확정 정책 | 구현 | 근거 테스트 |
| --- | --- | --- |
| 현재 방장만 위임 | `membership.room.hostId !== member.id` → `GAME_ERROR` "방장만 방장을 넘길 수 있어요." | refused(비방장), repeated(두 번째 요청) |
| 접속 중인 다른 착석 플레이어만 | 대상이 방 멤버·본인 아님·`socket` 있음·`seat !== null`·일어나기 대기 아님 | refused(자기·없는 id·관전자·일어나기 중·연결 끊김·퇴장) |
| 수락 절차 없음, 서버 승인 즉시 이전 | `room.hostId = target.id` → `persist()` → `broadcast` | lobby·during a hand |
| 대기실·게임 중 모두 가능(올인 포함) | 핸드 상태 검사 없음 | during a hand(올인 후 위임) |
| 좌측 메뉴 방장 전용 버튼, 대상 선택 후 최종 확인 | `SideMenu` "방장" 구역(방장 + `room.hostTransfer` 서버만) → 대상 목록 → 기존 `Alert` 확인(웹은 `WebDialogs`) → 전송 | table-seating 메뉴 2개, Playwright transfer 4개 |
| 대기 중 착석·리바이 요청 유지 | 요청 목록 무변경 | lobby(위임 전 착석 요청을 새 방장이 승인) |
| 기존 방장 권한 즉시 제거 | 모든 방장 검사가 `room.hostId`만 봄 | lobby(이전 방장의 승인·설정 거절) |
| 자동 승계 유지 | `remove()` 규칙 무변경 | restart 테스트 끝(새 방장 퇴장 → 첫 접속 멤버) |
| 재시작·재접속 후 유지 | `hostId`는 기존 checkpoint 필드 | restart(양쪽 재접속, 서버 재시작 후 두 계정 모두 같은 방장) |
| 위임 성공 시 왕관 이동 | 왕관은 `room.hostId`만 따름 | Playwright transfer-3, game-ui |
| 핸드·턴 타이머·베팅·좌석·칩·정산·카드·기록 무영향 | `syncGame` 미호출(턴 타이머 재설정 경로를 타지 않음), 방장 id 외 변경 없음 | during a hand: `holdem`(deadline·revision·pot·베팅·카드 포함)·handSeats·좌석·칩·요청이 위임 전후 동일 |

- 변경 파일:
  - 프로토콜: `packages/shared/src/index.ts`. `ClientMessage`에 `transferHost`를 추가하고, `LobbyRoom.hostTransfer`로 지원 여부를 알린다.
  - 서버: `apps/server/src/lobby.ts`. 메시지 해석, 처리기, snapshot `hostTransfer: true`, 진단 `host_transferred`(계정 ref만, 닉네임·방 코드 없음).
  - 앱: `RoomClient.ts`·`useRoom.ts`·`App.tsx`·`GameScreen`·`LobbyScreen`·`SideMenu.tsx`(`hostCandidates`, 위임 구역), `design/functionIcons.ts`(`crown` glyph, 패널 왕관과 같은 모양).
- 구형 호환:
  - 구 클라이언트는 메시지를 보내지 않으므로 영향이 없다.
  - 신 클라이언트가 구 서버에 붙으면 `hostTransfer`가 없어 버튼이 보이지 않는다.
- 중복 요청: 요청은 소켓 순서대로 처리한다. 첫 요청이 이전되면 이후 요청은 "방장만" 거절이고, 상태는 첫 대상 그대로다.
- 일반 요청량(60/10초)에 포함된다.
- 확인 문구: "방장을 넘길까요?" / "{닉네임}님이 바로 방장이 되고, 승인과 방 설정은 새 방장이 맡아요." / 취소·넘기기. 정책 문장 외 추가 안내는 넣지 않았다.

## 21. UI 보완 3건

1. **FT-UI-035 대기실 "방장 · " 제거(사용자 승인):**
   - `seatInfo().detail`에서 "방장 · "만 뺐다(착석·연결 상태 문구 유지). 방장은 왕관으로 통일했다.
   - 접근성: 좌석 버튼 이름에 ", 방장"을 유지한다(예: "1번 자리 A, 방장, 착석").
   - 기존 테스트 단언(`seat-ux` "방장 · 착석"·"방장 · 다음 판 참여")은 승인된 변경에 맞춰 "착석"·"다음 판 참여"로 바꾸고, `host` 플래그 단언을 추가했다.
2. **관전 중 방장 상단 표시:**
   - 새 `components/HostMark.tsx`. 방장의 `seat === null`일 때만 작은 `MetalGlyph` 왕관(기존 아이콘 체계, 샴페인 금속 그라데이션)과 닉네임(`gold.light`, 한 줄 말줄임)을 표시한다. 정적이며 접근성 이름은 "방장 {닉네임}"이다.
   - 대기실: 상단 방 정보 줄("텍사스 홀덤 · 비공개 대기실") 끝.
   - 게임: 헤더 제목 줄("홀덤 #12 · 턴") 끝. 메타 줄에 두었을 때 320px에서 이름이 1글자만 보여 제목 줄로 옮겼고, 제목은 줄이지 않는다.
   - 방장이 착석하면 사라지고 패널 왕관만 남는다.
   - 구 서버(`seat` 필드 없음)에서는 착석 여부를 알 수 없어 표시하지 않는다(패널 왕관과의 이중 표시 방지).
   - 관전자 목록은 추가하지 않았다.
3. **FT-BUG-035 대기실 상태 문구 겹침:**
   - 조사 결과, 고정 `top: 44` 문구와 `PlayerPanel` 상태 줄이 같은 의미를 두 번 표시하고 있었다("연결 끊김 · 자리 보존 중" ↔ 패널 "자리 보존" + 아바타 표시, "재접속 대기 중" ↔ "연결 끊김", "이번 판 후 일어남" ↔ "판 후 일어남", 내 대기 요청 "승인 대기 · 예약됨" ↔ 빈 자리 링 "승인 대기").
   - 수정: 별도 고정 문구를 제거했다. 패널 상태 줄에 선택 필드 `note`를 추가해, 더 중요한 상태가 없을 때만 대기실 문구("착석")를 표시한다. 연결·게임 상태가 항상 우선한다. 좌석 버튼 접근성 이름에 전체 문구를 그대로 넣었다. 패널 크기는 그대로다(상태 줄은 원래 예약된 공간).
   - 기존 테스트 단언(보이는 텍스트 "이번 판 후 일어남"·"연결 끊김 · 자리 보존 중")은 같은 정보의 새 위치(좌석 접근성 이름 + 패널 상태)를 단언하도록 옮겼다.
   - 의미 변경·다른 안내 문구 삭제는 없다.

## 22. 최종 화면 검증 (Playwright, headless Chrome)

[scripts/capture-final-ui.cjs](scripts/capture-final-ui.cjs)로 **35/35 통과 · 페이지 오류 0**을 확인했다([results.json](results/final-ui/results.json), [capture.txt](results/final-ui/capture.txt)). 장면은 대기실 390·320·10인 320·관전 방장 320, 게임 6인 390·10인 320·관전 방장 320·관전자 시점, 위임 흐름, 자동 승계 대역이다.

검사 항목:
- 왕관 겹침과 화면 안 여부
- 착석 방장의 상단 표시 없음
- 관전 방장의 패널 왕관 없음·상단 표시·버튼과 글자 비겹침·긴 이름 말줄임
- 게임 제목 비축약
- 대기실의 "방장 · " 없음과 패널 위 글자 없음
- 위임: 후보 5명, 확인 전 미전송, 1회 전송, 왕관 이동, 목록 닫힘
- 자동 승계: 나 → 민수 → 관전자 상단

| 화면 | 파일 |
| --- | --- |
| 대기실 390, 다른 사람이 방장, 상태는 패널 상태 줄 | [lobby-host-other-390.png](results/final-ui/lobby-host-other-390.png) |
| 대기실 320, 10인 전체 착석(긴 이름·자리 보존) | [lobby-10p-320.png](results/final-ui/lobby-10p-320.png) |
| 대기실 320, 관전 중 방장(긴 이름) | [lobby-spectating-host-320.png](results/final-ui/lobby-spectating-host-320.png) |
| 게임 6인 390, 상대 방장 | [game-6p-host-other-390.png](results/final-ui/game-6p-host-other-390.png) |
| 게임 10인 320, 내가 방장 | [game-10p-self-host-320.png](results/final-ui/game-10p-self-host-320.png) |
| 게임 320, 관전 중 방장(제목 줄) | [game-spectating-host-320.png](results/final-ui/game-spectating-host-320.png) |
| 위임 1·2·3: 대상 목록 → 확인 → 왕관 이동 | [1](results/final-ui/transfer-1-list-390.png) · [2](results/final-ui/transfer-2-confirm-390.png) · [3](results/final-ui/transfer-3-after-390.png) |

1차 화면([results/host-crown](results/host-crown/))은 수정 전 기록으로 보존한다(대기실 "방장 · 착석"과 겹침이 보이는 상태).

## 23. 최종 테스트 결과 (최종 상태 기준 각 1회)

| 실행 | 결과 | 로그 |
| --- | --- | --- |
| 신규 서버 `host-transfer.test.ts` 포함 집중 회귀(좌석·리바이·lobby·hand-seats·grace·reconnect-turn·request-limits) | 107/107 | [focused-host-transfer.txt](results/focused-host-transfer.txt) |
| 모바일 집중(table-seating·seat-ux·host-crown·game-ui·function-icons·player-panel) | 57/57 | [focused-mobile-final.txt](results/focused-mobile-final.txt) |
| 서버 전체 `npm test` | **718/718** | [server-suite-final.txt](results/server-suite-final.txt) |
| 모바일 전체 `npm test` | **235/235** | [mobile-suite-final.txt](results/mobile-suite-final.txt) |
| `npm run typecheck` | 통과 | [typecheck-final.txt](results/typecheck-final.txt) |
| `export:web` · `check-web-release` · `checkPages` | 통과(로컬 빌드만) | [web-build-final.txt](results/web-build-final.txt) |
| `git diff --check` + 신규 파일 공백 검사 | 통과 | — |

- 신규·추가 테스트:
  - 서버 `host-transfer.test.ts` 5개: 대기실, 핸드 중 + 올인, 거절 7종 + 형식 오류, 중복 요청, 재접속·재시작·자동 승계.
  - 모바일 `table-seating` 3개: 메뉴 위임 흐름, 표시 조건, 대기실 문구.
  - 모바일 `host-crown` 1개: 상단 표시.
- 수정한 기존 단언: `function-icons` 아이콘 수(24 → 25, crown), `seat-ux`·`table-seating`(21절). `game-ui` 하니스는 새 import 스텁만 추가했다.
- 이미 완료한 성능 계측·대규모 테스트는 반복하지 않았다.

## 24. 미검증 (최종)

- 실기기·네이티브(Android/iOS)의 위임 확인 창(네이티브 `Alert`)과 상단 표시 렌더링, 실제 스크린리더 낭독.
- 실제 여러 기기에서의 위임 직후 승인 경합(로컬 서버 순서 테스트만 했다).
- 실제 Railway 재시작에서의 방장 유지(로컬 memoryStore 재시작만 했다).
- 1차 미검증 항목(17절: Railway 프록시·설정값·실제 네트워크·실제 예외 형태)은 그대로다.
- Codex 통합 독립 검증 전이므로 **VERIFIED 없음**.

## 25. 최종 SHA-256 · Git 상태

- [results/sha256.txt](results/sha256.txt): 최종 변경 제품·테스트 파일, 신규 파일, 갱신 문서, 이 폴더 스크립트와 README.
- 기준 `d20c4a2`. 미커밋이며 push·배포는 없다.
- `.agents/`와 007 SQL은 미추적 상태로 보존했다.
- DB migration·신규 의존성은 없다.

## 26. 마감 (2026-12-11)

- **판정:** Codex R1 독립 검증 CONDITIONAL PASS([codex-r1/REPORT.md](codex-r1/REPORT.md))를 사용자가 수용했다. 신규 P0/P1 없음. 조건이던 위임 중 저장 실패 회귀가 통과해 마감했다.
- **무결성:** 마감 시작 시 25절 manifest 40/40이 현재 파일과 일치했다. 이후 바뀐 파일은 `apps/server/test/host-transfer.test.ts`(회귀 추가)와 문서뿐이고, 제품 코드는 manifest 그대로다. 마감 시점 manifest는 [results/sha256-closing.txt](results/sha256-closing.txt)다(25절 manifest는 보존).
- **한계:** 실행 로그(`results/*.txt`)는 manifest 대상이 아니어서, 로그와 실행 시점 바이트의 암호학적 결속은 보장하지 않는다.

| 구분 | 실행 | 결과 |
| --- | --- | --- |
| Codex 직접 실행 | 서버 집중(host-transfer·request-limits·log-redaction·diagnostic-log-level) | 31/31 |
| Codex 직접 실행 | 모바일 대표(host-crown·table-seating·seat-ux·function-icons) | 38/38 |
| Codex 직접 실행 | 오디오 마스킹 · 게임 화면 왕관 · `git diff --check` | 1/1 · 1/1 · PASS |
| 기존 결과 재사용 | 서버 전체 · 모바일 전체 · Playwright · TypeScript · 웹 빌드 | 718/718 · 235/235 · 35/35 · PASS · PASS |
| 마감 직접 실행(Claude Code) | `host-transfer.test.ts` | 6/6 |
| 마감 직접 실행(Claude Code) | 서버 집중 151개(host-transfer·request-limits·log-redaction·diagnostic-log-level·seat-*·rebuy·lobby·hand-seats·chip-limits·settlement-commit), [closing-focused.txt](results/closing-focused.txt) | 151/151 |
| 마감 직접 실행(Claude Code) | 서버 `tsc --noEmit`, [closing-server-tsc.txt](results/closing-server-tsc.txt) | 통과 |

### 26.1 FT-FEAT-014 저장 실패 회귀

`host-transfer.test.ts`의 "checkpoint save failure during a transfer". 기존 저장 실패 검사 구조(`chip-limits`의 깨지는 store + `onFatal`)를 재사용했다.

장면: 핸드 진행 중이고, 관전자 D의 착석 요청과 B의 칩 요청이 대기 중이다. 저장을 실패하게 만든 뒤 A가 B에게 위임한다.

확인 결과:
- 기존 정책대로 `onFatal`이 1회 호출되고 서버가 중지된다. 복구 가능한 방 오류로 처리되지 않았다.
- 어떤 클라이언트에도 방 snapshot이 전송되지 않았다(B를 방장으로 본 클라이언트 없음).
- 저장된 상태는 마지막 정상 상태와 동일하다. A가 방장이고 요청·핸드(턴 deadline·베팅·팟)·좌석·칩이 그대로다.
- 그 상태로 재시작해도 A가 방장이고 두 요청이 남아 있다. 핸드 id·스택·베팅·좌석·칩이 같고, B의 승인·위임은 "방장만"으로 거절된다.

변형 검사(일시 수정 후 즉시 원복, 해시로 manifest 일치 재확인):
- "저장 전에 방송"과 "처리기 저장 생략" 두 변형 모두에서도 테스트가 통과했다.
- 원인: `broadcast()`가 전송 전에 `confirmSettlement → persist()`로 checkpoint를 먼저 저장하고, 실패하면 아무것도 보내지 않는다.
- 즉 위임 처리기의 저장 실패 되돌림 위에 방송 경로 자체가 한 번 더 보호한다. 이 회귀가 지키는 것은 "실패 시 아무 상태도 나가지 않고, 저장본은 A 방장 그대로"라는 결과 계약이다.
- 제품 코드 수정은 필요 없었다.

### 26.2 완료 항목

- VERIFIED(로컬 범위): FT-BUG-034 · FT-BUG-032 · FT-FEAT-014 · FT-UI-035 · FT-BUG-035. 기존 VERIFIED 항목은 유지한다.
- 단계: 7-3-3 완료 · 7-3-4 조사 완료·변경 불필요 · 7-3-5 완료(자동 승계 유지 + 수동 위임 추가) · 7-3-6 완료.

### 26.3 잔존 미검증 (후속 통합 안정성·실기기 검증, PASS 아님)

실제 Railway proxy·연결 제한 환경변수, 실제 `RECONNECT_MS` 설정, 실제 Supabase·네트워크 장애, 같은 Wi-Fi 다중 기기 연결, 모바일 네트워크 변경, iOS 백그라운드 복귀, 실제 운영 환경 재시작, 실기기 방장 위임 확인 창, 실제 스크린리더 낭독, 여러 실제 기기의 동시 위임 요청, 실제 외부 서비스 예외 메시지 형태.

## 27. CI 실패 수정 (2026-12-11, 테스트 전용)

**실패:** 커밋 `3b53b23` CI Check project 실패(Verify server image 성공). 서버 719개 중 1개 실패: `auth-client-recovery.test.ts` "4004 -> one refresh -> currentRoom"이 `until` 4초 초과로 실패했다. 로그는 [results/ci-3b53b23-check-project-failed.txt](results/ci-3b53b23-check-project-failed.txt)다.

**원인:** 제품 결함이 아니라 테스트 관찰 방식의 경합이다.
- 테스트 클라이언트 heartbeat는 60ms다. 실제 앱은 5초다.
- 4004는 약 143ms에 오고, 갱신 1회 후 같은 좌석으로 즉시 복귀한다.
- 방장 화면의 "연결 끊김" 상태가 짧아, 끊김·복귀 snapshot이 같은 tick에 처리되면 5ms polling이 놓친다.
- 기존 한도 30에서는 60ms heartbeat가 약 2초에 1008로 끊겨, 테스트가 그 끊김을 대신 관찰하고 4초 안에 통과했다.
- 승인된 A2(60/10초 + ping 6회 제외)로 1008이 약 4.25초로 밀리면서 경합이 드러났다.

**비교 측정(로컬, 해당 테스트 20회):**

| 서버 코드 | 실패 |
| --- | --- |
| 현재 | 7/20 |
| `d20c4a2` | 0/20 |
| `d20c4a2` + 요청 한도 해제 | 10/20 |
| 현재 + ping 전부 제외 | 11/20 |

임시 probe에서 방장의 끊김 관찰은 약 145ms 또는 약 4.25초(1008 직후) 두 갈래였다. 측정용 변경은 매번 원복했고 `git diff`로 원복을 확인했다.

**수정 (제품 코드 무변경):**
- `test/support/auth-harness.ts`: 클라이언트가 받은 room snapshot을 순서대로 `rooms`에 기록한다.
- `auth-client-recovery.test.ts`: polling 대신 이 회차의 이력으로 검증한다. 시작 시점의 `rooms`·진단 길이 이후만 보므로, 이전 회차 snapshot은 통과에 쓰이지 않는다.
- 유지·강화한 조건:
  - 이 회차의 연결 종료 코드가 정확히 `[4004]`다(1008이나 다른 종료가 섞이면 실패).
  - 재연결(`client_open`)은 1회다.
  - 방장 이력에서 연결 끊김 + 좌석 보존 + 같은 좌석·칩이 확인되고, 그 뒤 재연결에서도 같은 좌석·칩이다.
  - 회차 내내 멤버를 유지한다.
  - 토큰 갱신은 정확히 1회, 같은 playerId·좌석·칩, `reconnecting` 경유, `error` 없음, 재인증 1회, 요약 `recovered`, 토큰 비노출.
- timeout 증가·sleep·재시도는 없다.

**재검증:**

| 실행 | 결과 | 로그 |
| --- | --- | --- |
| 해당 테스트 20회(현재) | 20/20 | [ci-fix-repeat20.txt](results/ci-fix-repeat20.txt) |
| 해당 테스트 20회(`d20c4a2` `lobby.ts`, 한도 30: 1008 우연 통과 불가 확인) | 20/20 | 같은 파일 |
| 인증 회귀 `auth-*.test.ts` 9개 파일 + `host-transfer` | 146/146 | [ci-fix-auth-regression.txt](results/ci-fix-auth-regression.txt) |
| 서버 `tsc --noEmit` | 통과 | [ci-fix-server-tsc.txt](results/ci-fix-server-tsc.txt) |
| `git diff --check` | 통과 | — |

- 제품 코드(`apps/*/src`, `packages`)와 승인 정책(IP 60·요청 60/10초·ping 6회 제외 등)은 변경 없다.
- 위임 저장 실패 검사는 유지했다.
- 전체 로컬 반복과 추가 Codex 검증은 지시대로 생략했다.
- 커밋: "test: make authentication recovery assertion deterministic". **최종 완료는 이 커밋의 Check project·Verify server image 성공으로 확정한다**(결과는 HANDOFF·최종 보고에 기록).
