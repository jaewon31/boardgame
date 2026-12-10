# 7-3-2 인증 RPC 최적화·인증 유효기간 관리 구현 (FT-BUG-005, D0~D15)

- 기준: `feature/seat-management`, HEAD `540a8a614ad5f3b9175aeaa3a11adfa2a7b7c0f4`(작업 시작 시 `results/impl/head-before.txt`). **미커밋 · push·배포 없음 · 실제 Supabase·운영 접근 없음 · 7-3-3 미착수.**
- 정책: 사용자 승인 D0~D15를 그대로 구현했다. 구현 전 작성한 상태 전이표와 수치는 [APPROVED-POLICY.md](APPROVED-POLICY.md)다.
- 상태: **구현 완료, Codex 독립 검증 대기.** 로컬 자동 검증과 로컬 headless Chrome만 했다. 실제 Supabase 토큰, 실제 네트워크, 실기기, 운영 환경은 검증하지 않았다.
- 보존: `.agents/`와 `supabase/migrations/007_friend_stats_permission.sql`은 손대지 않았다(전후 해시는 15절). 신규 의존성·migration 없음. `read_account_session` 전환 없음. 친구 통계 API 캐시 없음. rate limit·재접속 backoff·방장 승계·3분 보호·2초 유예·방 나가기 정책은 바꾸지 않았다. 클라이언트(`apps/mobile`) 코드와 UI도 바꾸지 않았다.

## 1. 결과 요약

1. **수동 수신 차단(출시 차단 조건 해소).** 송신 시점에 단조 시계로 검사한다. 메시지를 보내지 않는 착석 소켓도 서버 재인증이 세션 종료를 확인하면 곧바로 4004로 끊긴다. 기본 설정(15초)에서 P1 재현은 **세션 종료 후 9.8초(최종 전체 실행의 B2 테스트, 15초 이내)에 거절**됐고, 거절 뒤 프레임은 0개였다. 세션 종료부터 거절까지 받은 13개 프레임은 직전 성공 확인의 유효기간 안에 송신된 것이다. 사전 조사에서는 같은 조건으로 30초 동안 snapshot 8개를 받았다. 유효기간이 끝난 연결에는 방 데이터를 보내지 않는다. 타이머가 늦거나 이벤트 루프가 멈춰도 송신 지점에서 막힌다(A6).
2. **서버 주도 유효기간.** 검증 결과의 유효기간은 그 RPC가 시작된 시각부터 최대 15초다. 토큰 exp가 더 이르면 `exp − 5초`까지만이다. 재확인은 RPC 시작 후 10초에 지터 −1~+0.5초를 더해 시작하며, 클라이언트가 아무것도 보내지 않아도 서버가 실행한다. RPC 성공만 유효기간을 새로 만든다. 캐시 적중·진행 중 재확인·장애·재시도는 유효기간을 연장하지 않는다.
3. **장애.** 유효기간 안의 장애에서는 연결·좌석·데이터를 유지하고, 끝나기 전에 재시도를 1회 한다. 유효기간이 끝날 때까지 확인되지 않으면 1013 `Authentication unavailable`로 종료한다. 이후는 기존 3분 보호·2초 유예·체크/폴드 경로를 그대로 쓰고, 앱은 일반 재접속(currentRoom)을 하며 refreshSession은 하지 않는다.
4. **RPC 감소.** 실측은 10절. 6인 활성 기준 이론값은 130 → 36회/분이다.
5. **병합·취소.** 같은 연결, 같은 토큰의 확인 1개를 요청과 서버 재인증이 공유한다. 입장 요청은 병합하지 않는다. 마지막 대기자가 떠나면 AbortController로 즉시 취소한다. 4초 timeout은 응답 본문 읽기까지 포함한다(E5, 실제 fetch).
6. **7-3-1 안전성 유지.** 인계 순서 검사는 공유 RPC의 시작 순번으로 한다. 이전 연결의 늦은 결과, 교체된 연결, 큐에 남은 요청은 아무것도 바꾸지 못한다(8절, D1·D2 테스트와 7-3-1 회귀).

## 2. 변경 파일

| 파일 | 변경 |
|---|---|
| `apps/server/src/accountSession.ts` | 검증기에 `signal`(취소)을 추가했다. 4초 timeout과 `AbortSignal.any`로 묶고, timeout이 본문 읽기에도 적용된다. RPC 성공 뒤에만 토큰 `exp`를 읽어 `expiresAt`(ms, 형식이 맞지 않으면 null)으로 반환한다. HTTP용 `accountAuthorizer` 반환 형식은 유지했다(`expiresAt` 제외, D11). |
| `apps/server/src/lobby.ts` | 연결별 인증 상태, 공유 확인(병합·취소), 송신 지점 검사, 서버 재인증·만료 타이머, 1013/4004 종료, 정리 경로(교체·close·leave·stop), 집계 카운터(`stats().auth`), 테스트 전용 옵션(`authValidityMs` ≤ 15초, `authRecheckMs`, `authRecheckJitterMs`, `authClock`). |
| `apps/server/test/auth-validity.test.ts` | 신규 23개(A~F, 9절) |
| 기존 테스트 15개 파일·harness 2개 | 메시지마다 RPC가 있다고 가정한 장애 주입을 실제 RPC가 나가는 경로로 옮겼다. 각 테스트의 검증 성질은 유지했다(9.2절). |
| `docs/verification/7-3-2/scripts/` | 측정 harness 토큰에 `exp` 추가, BEFORE 사본 경로 옵션 추가. `fault-injection.mjs`, `app-auth-recheck.cjs` 신규 |

## 3. 정책 대응 (D0~D15)

| ID | 구현 위치 | 내용 |
|---|---|---|
| D0 | `recheck()`·`scheduleAuthTimers()`·`send()` | 서버 주도 재인증 + 송신 지점 만료 검사. 만료 시각이 차단 근거이고, 타이머는 재확인과 연결 처리 결정만 시작한다. |
| D1 | `authValidUntil()` | `validUntil = 시작 + min(15초, exp − 5초 − 시작 wall)`. 단조 시계를 쓰며, wall은 RPC 시작 때 한 번만 읽는다. |
| D2 | `scheduleAuthTimers()` | 재확인 = 시작 + 10초 + U[−1, +0.5]초, 상한 `validUntil − 4.5초`(4초 timeout 포함 만료 전 완료). |
| D3 | `handle()` 인증 블록 | 만료 뒤 요청은 캐시를 쓰지 않는다. 같은 토큰의 진행 중 확인이 있으면 합류하고, 없으면 새 RPC를 시작해 성공한 뒤에만 처리한다. 실패한 요청은 재전송하지 않는다. |
| D4 | `send()`·`roomDataAllowed()` | 제어 프레임(`connection`·`error`·`pong`·`left`·`noRoom`)을 뺀 모든 프레임을 송신 시점에 검사한다(허용 목록 방식, 새 메시지 유형은 기본 차단). 차단되면 `missed` 표시를 남기고, 다음 성공 때 room snapshot과 chatPage를 1회 다시 보낸다. |
| D5 | `recheck()`·`onAuthExpiry()`·`expireUnavailable()` | 유효기간 안 장애: 유지, 가능하면 0.5초 뒤 1회 재시도(남은 시간 ≥ 5초일 때만). 만료 시 확인이 없으면 1013으로 종료한다. 이 경로는 `detachForAuth()`로 기존 오프라인 처리(`markOffline`·`syncGame`)를 따른다. |
| D6 | `acquireAuthCheck()`·연결별 `auth.checks` | 같은 연결, 같은 정확한 토큰의 RPC 1개를 요청과 재인증이 공유한다. 연결 사이에는 공유하지 않는다. |
| D7 | `releaseAuthCheck()` | 마지막 대기자가 떠나면 `cancelled` 표시, 맵에서 제거, `abort()`. 취소된 확인은 재사용하지 않는다. |
| D8 | `auth.end()` ← `replaceSocket`·`close`·`leave`·`detachForAuth`·`stop` | 타이머 2개, 대기, 유효기간을 함께 정리한다. 마지막 대기자면 RPC도 취소한다. |
| D9 | `accountSession.ts` | `current_account_session` 그대로 사용 |
| D10 | `replaceSocket()`·`recheck()` | 같은 서버의 인계는 즉시 반영한다(기존 4003, 이전 연결의 상태를 즉시 종료). 외부 세션 종료는 다음 재확인에서 반영한다(유효기간 안). |
| D11 | `accountAuthorizer` | 친구 통계 HTTP API는 캐시 없이 매 요청 확인한다(기존과 같음). |
| D12 | `authValidUntil()`·`handle()` | 5초 여유. 이미 여유 안에 들어온 토큰은 유효기간 0이므로 4004 `token_expired`이고, 아무것도 처리하지 않는다. exp로 제한된 결과는 같은 토큰으로 연장하지 않으므로 재확인을 예약하지 않고, 만료 시 4004로 끝낸다. exp가 없거나 형식이 틀리면 WebSocket에서 unavailable로 처리한다. |
| D13 | `expireUnavailable()` | 1013 재사용(클라이언트는 기존 `remote_close` 재접속 처리) |
| D14 | — | UI·클라이언트 코드 변경 없음 |
| D15 | `handle()` `entry` | `create`·`join`·`resume`·`currentRoom`은 캐시와 병합을 쓰지 않는다. 항상 그 요청을 위해 시작한 RPC를 쓴다. |

## 4. 상태 전이 (구현)

[APPROVED-POLICY.md 3절](APPROVED-POLICY.md) 표의 상태와 코드의 대응은 다음과 같다.

| 상태 | 코드 표현 |
|---|---|
| UNAUTHENTICATED | `auth.validUntil = −∞`, 대기 없음 |
| AUTHENTICATING | 첫 요청의 `verifyToken()` 대기 중 |
| VALID | `validUntil > now`, 재확인 타이머·만료 타이머 1개씩 |
| REVALIDATING | `validUntil > now` + `auth.waits`에 재확인 대기 |
| EXPIRED | `validUntil ≤ now`(송신 차단), 결과 미확정 |
| UNAVAILABLE | `auth.unavailable = true`(현재 토큰의 확인 실패), 만료 시 1013 |
| INVALID | `refuseAuthentication()` → `detachForAuth()` → 4004 |
| REPLACED | `replaceSocket()`에서 `end('replaced')` → 4003 |
| CLOSED | `end()` 완료, `authStates`에서 제거 |

결과 적용 조건(`applyVerified`)은 세 가지를 모두 만족해야 한다: 상태가 종료되지 않았고, 결과의 토큰이 지금 제시된 토큰이며, 시작 순번이 현재 결과보다 크다. 따라서 오래된 결과나 이전 토큰의 결과가 새 결과를 덮지 않는다.

만료 처리(`onAuthExpiry`)의 결정 순서:
1. 비멤버면 아무것도 하지 않는다.
2. 확인이 진행 중이면 그 결과에 맡긴다.
3. 현재 토큰이 장애 상태면 1013이다.
4. 유효기간이 exp로 제한된 결과면 4004 `token_expired`다.
5. 그 밖에는 즉시 재확인한다(타이머가 늦은 경우).

진행 중이던 확인이 끝났는데도 유효기간이 갱신되지 않았다면(예: 이전 토큰의 결과) 만료 처리를 다시 예약한다. 그래서 연결이 데이터 없이 열린 채로 남지 않는다.

## 5. 수명 주기·정리 경로 (D8)

| 경로 | 정리 |
|---|---|
| 정상 close | close 처리 맨 앞에서 `auth.end('closed')`를 호출한다. 타이머 2개를 해제하고, 이 연결의 대기자를 모두 풀며(마지막 대기자면 abort), `authStates`에서 삭제한다. |
| 다른 기기 인계 | `replaceSocket(old)`에서 `authStates.get(old).end('replaced')`를 호출한다. 이전 연결의 close 핸드셰이크를 기다리지 않는다. |
| 인증 거절(4004)·장애 만료(1013) | `detachForAuth()`가 `authRefused`, `end()`, 멤버 분리를 처리한다. 이후 요청과 늦은 결과는 무시된다. |
| leave | 멤버 해제 뒤 `auth.end('left')`를 호출한다. |
| 서버 종료(`stop`) | 모든 상태 `end()`, 남은 확인 전부 `cancelled` + `abort()` |
| RPC 결과 도착 | 정착 처리가 가장 먼저 등록된다. `settled`, 맵 항목이 자신일 때만 삭제, 대기자가 0이면 `authPending`·인계 기록 정리 |

메모리: 연결당 상태 객체 1개, 타이머 최대 2개, 대기 맵이 있다. 확인 객체는 정착하고 마지막 대기자가 떠나면 참조가 없어진다. `stats()`가 `authStates`(열린 인증 연결 수), `authChecksJoinable`, `authPending`을 노출한다. 테스트 B5·E3·E4가 이 값으로 정리를 확인한다.

## 6. 송신 경로

`socket.send`는 `lobby.ts`의 `send()` 한 곳뿐이다(`grep "\.send("` 결과 1건). 모든 방 데이터 경로가 `send()`를 거친다: `broadcast`(room snapshot), `relay`(chat·reaction), 요청별 응답(`joined`·`chatPage`·`handReview`·`rabbit`·`settingsUpdated`·`requestRejected`), 실패 snapshot, 중단 안내. 송신 검사는 허용 목록 방식이다. `connection`·`error`·`pong`·`left`·`noRoom`만 유효기간과 무관하게 보낸다. 이 다섯 가지에는 방 데이터가 없다. 그 밖의 유형(앞으로 추가될 유형 포함)은 유효기간이 지나면 보내지 않는다.

## 7. 병합·취소 설계

- 확인 객체(`AuthCheck`): token, 시작 순번(`++loginOrder`), 단조/벽시계 시작 시각, AbortController, 소속 연결 맵(`home`), 대기자 Set, promise, `settled`·`cancelled`·`cleaned`.
- 시작할 때 `authPending`에 시작 순번을 넣어 7-3-1 R2 인계 기록을 보존한다. 대기자가 모두 판정을 마친 뒤에만 지운다.
- 합류 조건: 같은 연결, 같은 정확한 토큰, 아직 정착·취소되지 않은 확인, 비입장 요청 또는 재인증. 입장 요청은 항상 새 확인을 시작한다. 단, 그 확인에는 이후 같은 연결의 비입장 요청·재인증이 합류할 수 있다.
- 각 대기자는 결과를 받은 뒤 **자기 연결의 소유권·토큰·순번을 따로 검사한다.** 인계 판정(`supersededLogin`)은 공유 확인의 시작 순번으로 한다(합류 시점이 아님).
- 취소: 대기자 해제는 `awaitCheck`의 finally와 `end()`에서 한다. 마지막 대기자가 해제되면 정착 전 확인은 취소된다. 취소된 확인은 맵에서 지우고 `abort()`하며, 이후 합류 대상이 아니다. abort를 무시하는 authorizer라도 정착할 때 같은 정리만 한다.
- 늦게 정착한 확인이 같은 토큰의 새 확인을 맵에서 지우지 않도록, 맵 항목이 자신일 때만 삭제한다(E4, 결함 주입 M5).
- timeout: `AbortSignal.timeout(4000)`과 호출자 signal을 `AbortSignal.any`로 묶어 fetch에 넘긴다. 이 signal은 본문 스트림에도 적용되므로 헤더만 오고 본문이 멈춘 응답도 4초 안에 `timeout`으로 끝난다(E5, 로컬 HTTP 서버와 실제 fetch).

## 8. 인계 안전성 분석 (7-3-1 P1-01·P1-02·R1·R2)

| 위험 | 7-3-2 이후 |
|---|---|
| 이전 기기의 늦은 성공이 최신 기기를 종료하거나 멤버십을 되살림 (R1 P1-01, R2 P1-01) | 입장 요청은 병합하지 않으므로 순번은 "그 요청을 위해 시작한 확인"이다. 재인증·비입장 요청의 결과는 `applyVerified`·소유권 검사만 통과하며 멤버십을 바꾸는 코드에 닿지 않는다. 늦은 재인증 결과는 `membership.member.socket !== socket`이면 무시한다. 인계 기록은 공유 확인 정착 후 모든 대기자가 판정할 때까지 유지한다. |
| 캐시 결과로 인계 | 캐시는 비입장 요청에만 쓰인다. 캐시 적중도 멤버의 계정·로그인과 일치를 다시 검사한다. |
| 교체된 연결의 캐시 유효기간이 남음 | `replaceSocket`에서 즉시 `end()`한다. 이후 송신은 차단되고 요청은 처음부터 무시된다(D2 테스트). |
| 복구 회차 (R2 P1-02) | 클라이언트 무변경. 1013은 4004가 아니므로 회차를 시작하지 않는다(F1). exp 만료 4004는 회차 1회 refresh(F2). |
| 큐에 남은 이전 연결 요청 | 기존 검사(`membership.member.socket !== socket`, `authRefused`)를 유지했다. 캐시 적중 경로도 같은 검사 뒤에 있다. |

회귀 근거: 기존 `auth-takeover-race`(Codex 1차 장면 10개), `auth-handover-lifetime`(Codex 2차 장면 11개), `auth-client-episode`(29개), 7-3-1 정책 재검증 27/27, Codex 1·2·3차 재실행 묶음(12절).

## 9. 테스트

### 9.1 신규 `auth-validity.test.ts` (23)

| 묶음 | 테스트 |
|---|---|
| A 유효기간 | A1 15초 경계(캐시 적중은 RPC 없음, 경계 후 차단, 새 성공 시 재동기화) · A2 exp 제한(`exp − 5초`, 같은 토큰 재확인 없음, 4004, 좌석 보호) · A3 이미 여유 안의 토큰(멤버 거절·입장 불가) · A4 exp 없음(unavailable, 멤버십 없음) · A5 벽시계 점프(종료도 연장도 없음) · A6 이벤트 루프 정지(송신 시점 차단) |
| B 서버 재인증 | B1 수동 착석자·관전자 세션 종료 → 4004(요청 없이) · B2 **P1 재현, 운영 수치(15초)** · B3 장애 후 회복(연결·좌석·데이터 유지) · B4 지속 장애 → 만료 시 1013, 3분 보호 · B5 연결당 타이머 1개(요청이 RPC를 늘리지 않음, close 후 재확인 없음) · B6 지터 범위 |
| D 다중 기기 | D1 재인증 진행 중 인계 → 늦은 ok/401/null 무영향(3) · D2 교체된 연결의 캐시 무효·큐 요청 무효 |
| E 병합·취소 | E1 만료 후 요청이 재인증에 합류(RPC 1회) · E2 입장 요청은 합류하지 않음 · E3 마지막 대기자 이탈 시 즉시 취소 · E4 연결 간 비공유 + 오래된 확인의 늦은 종료가 새 확인을 지우지 않음 · E5 본문 정지에도 4초 timeout(실제 fetch), 호출자 취소 즉시 반영 |
| F 클라이언트 | F1 1013 → refresh 없이 currentRoom 재접속·같은 좌석 · F2 exp 만료 4004 → refresh 1회 → 같은 좌석 |

C(송신 차단)는 A1·A6·B2와 7-3-1의 "거절 뒤 프레임 0개" 테스트가 함께 다룬다. 구형 클라이언트: 클라이언트 코드를 바꾸지 않았고 프로토콜·close 코드 의미도 같다. 그러므로 현재 RoomClient가 곧 구형 클라이언트다(F1·F2와 7-3-1 legacy L1~L3 재검증 27/27).

### 9.2 기존 테스트 조정 (성질 유지, 삭제·무력화 없음)

| 파일 | 이유 → 조정 |
|---|---|
| `support/auth-harness.ts`, `multiplayer.test.ts` | 실제 Supabase 토큰처럼 `exp`(+3600초)를 넣었다(exp 없는 토큰은 D12로 WebSocket에서 신뢰하지 않음). `refreshed()` 도우미(같은 로그인의 새 토큰)를 추가했고, fake에 RPC 시작 시각과 장애 집합을 추가했다. |
| `auth-classification.test.ts` | 검증기 반환에 `expiresAt: null`(exp 없는 테스트 토큰)을 기대값으로 넣었다. HTTP `accountAuthorizer` 기대값은 그대로다. |
| `auth-recovery.test.ts`, `auth-takeover-race.test.ts`, `auth-quarantine.test.ts`, `quarantine-leave.test.ts`, `reconnect-turn.test.ts`, `diagnostic-*.test.ts` | "다음 요청이 RPC를 탄다"는 가정이 유효기간 안에서는 성립하지 않는다(캐시). 장애·지연을 주입받을 요청이 **같은 로그인의 갱신 토큰**을 쓰게 했다. 실제로 RPC가 나가고 서버 처리(거절 경로, 좌석 보호, 늦은 결과 무시)는 같다. 서버 재인증으로 같은 토큰이 거절되는 경로는 신규 B1·B2·D1이 다룬다. |
| `seat-harness.ts` | `stubAuth`의 폐기를 로그인 단위로 했다(실제 RPC처럼 종료된 세션의 모든 토큰이 null). |
| `lobby.test.ts` (폐기 세션 행동 불가) | `authClock`으로 유효기간(15초)을 지난 뒤 폐기 요청을 보낸다. 같은 토큰, 같은 기대값이다. |
| `auth-client-*.test.ts`, takeover-race 클라이언트 장면 | 같은 토큰의 heartbeat로는 거절이 오지 않는다. 대신 서버 재인증을 150ms로 앞당겨(`FAST_RECHECK`) 같은 거절을 같은 속도로 받는다. 조정 전에는 이 장면이 60ms heartbeat의 rate limit(1008) 재접속을 거쳐 우연히 통과했다(진단 기록). 지금은 재인증 경로로 판정한다(`recheckRejected` 단언 추가). |
| `game-timing.test.ts` | 조정 없음. 캐시 적중도 `game_auth_started`·`game_auth_finished`(outcome `verified`, `source: 'cache'`)를 남겨 기존 로그 순서를 유지한다. |

## 10. 성능 전후 (로컬, 가상 인증)

조건:
- 사전 조사와 같은 harness다(`scripts/measure-auth-rpc.mjs`: 실제 lobby + 실제 검증기 + 가상 인증 서비스, RoomClient 봇, 8초 준비 후 60초 측정).
- BEFORE는 격리 사본(`git archive 540a8a6`, 작업본 밖 scratch 폴더, node_modules junction)이고 AFTER는 작업본이다. 두 사본에 같은 harness를 쓴다(`AUTH_MEASURE_SERVER_ROOT`).
- 실행 순서: BEFORE 1회 → AFTER 1회 → BEFORE 2회 → AFTER 2회(교차).
- 토큰에는 실제 토큰처럼 `exp`(+3600초)를 넣었다. BEFORE 코드는 exp를 무시한다.
- RPC 수는 가상 인증 서비스의 fetch 경계에서 센 실제 호출 수다.

원시 자료: `results/impl/{before,after}-run{1,2}.json`·`*-log.txt`, probe `probes-{before,after}.json`.

| 장면 | BEFORE 1 / 2 (회/분) | AFTER 1 / 2 (회/분) | 평균 변화 | 이론(사전 조사 projections, T=15) |
|---|---|---|---|---|
| idle1 (1명 대기) | 12 / 12 | 7 / 6 | −46% | 약 6 |
| wait2 | 24 / 24 | 14 / 14 | −42% | 12 |
| static6 (6인 정적) | 72 / 72 | 40 / 39 | −45% | 36.1 |
| **active6 (6인 활성, 목표 장면)** | **129 / 129** | **38 / 41** | **−69.4%** | **36.1 (−72%)** |
| active10 | 182 / 183 | 62 / 65 | −65% | 60.2 |
| active10spec10 (10인 + 관전 10) | 301 / 301 | 126 / 127 | −58% | 120.3 |
| multi5x6 (5방 × 6인) | 641.9 / 640.9 | 188 / 187 | −71% | 약 180 |
| reconnect3x6 (18 동시 재접속) | 301.9 / 302 | 118 / 116 | −61% | — |
| slow6 (인증 p50 400 ms) | 113 / 115 | 39 / 42 | −64% | — |
| outage6 (503 15초 + 무응답 15초) | 94.5 / 94.5 | 78 / 82.5 | −15% | — |

해석:
- 목표 장면 6인 활성은 **129 → 39.5회/분(−69.4%)**이다. 이론값 36.1(재확인 간격 10초 가정)보다 조금 많은 이유는 두 가지다. 실제 재확인 간격이 평균 약 9.75초(지터 평균 −0.25초)이고, 60초 창에서 연결별 호출 수를 정수로 세기 때문이다. 정적 6인(39.5)과 활성 6인(39.5)이 같다. 즉 새 방식의 RPC는 게임 활동량과 무관하고 연결 수에 비례한다(연결당 약 6.5회/분).
- 대기 장면은 −42~−46%다. 재확인 주기(약 9.75초)가 기존 heartbeat(5초)의 약 2배이기 때문이다.
- 장애 장면(outage6)은 감소 폭이 작다. 장애 중 재시도, 만료 시 1013 후 재접속 입장 요청(항상 RPC)이 있기 때문이고 의도된 동작이다. close 코드: BEFORE는 클라이언트 pong timeout 1005 × 6 + 재접속 거절 1013 × 12, AFTER는 서버 만료 1013 + 재접속 거절 1013 합계 23(run1)이다. 두 버전 모두 끝에 6명 전원 연결됐다.
- 재접속 장면의 동시 인증 RPC 최대치는 18로 같다(입장 요청은 병합·캐시 불가, D15). `authPendingMax`는 9·14 → 3·5다.

게임 요청 처리시간(`game_request_done`, ms):

| 장면 | total p50 BEFORE → AFTER | total p95 BEFORE → AFTER | 그중 인증 대기 p95 |
|---|---|---|---|
| active6 | 61.6·63.0 → 1.6·1.1 | 126.8·157.4 → 2.1·2.1 | 123.6·155.5 → 0·0 |
| active10 | 65.4·62.9 → 1.8·1.5 | 156.8·144.1 → 2.9·3.2 | → 0 |
| multi5x6 | 64.1·63.3 → 1.0·0.8 | 166.6·170.9 → 1.9·1.9 | → 0 |
| slow6 | 483.7·401.8 → 1.2·1.0 | 1239.3·889.6 → 2.2·1.9 | → 0 |

게임 요청은 유효기간 안이면 캐시 적중이라 인증 대기가 0이다. 같은 60초 동안 처리된 게임 요청 수는 같거나 늘었다(active6 57 → 62, slow6 40·43 → 62). 봇의 생각 시간(800 ms)은 같으므로 증가분은 대기 감소에서 온다.

probe (같은 harness, 30초 관찰):

| probe | BEFORE | AFTER |
|---|---|---|
| P1 수동 착석 소켓, 세션 종료 후 | 연결 유지, snapshot 8개(모두 본인 홀카드 포함) | **연결 종료(4004), snapshot 0개**, 프레임은 거절 오류 1개 |
| P2 heartbeat 앱 연결, 세션 종료 후 감지 | 1.3초(다음 heartbeat의 RPC) | 6.2초(서버 재확인. 유효기간 안에서는 heartbeat가 RPC를 타지 않음, D10 범위) |
| P3 닫힌 소켓의 대기 RPC | 열린 연결 0개에 대기 RPC 20·40·60개, 4초 timeout 뒤 정리 | **0·0·0**(마지막 대기자 이탈 즉시 취소) |
| P4 한 소켓 3요청 동시 | 직렬 RPC 3회 | RPC 0회(캐시 적중) |

P2의 감지 시간은 늘었다. 외부 세션 종료는 유효기간(15초) 안에 반영되는 것이 승인 정책(D10)이다. 최악은 직전 성공 시작 후 약 10.5초 + RPC 시간이고, 그동안 송신된 데이터는 그 세션이 유효기간 안에 있던 것이다.

## 11. 결함 주입

방법:
- `scripts/fault-injection.mjs <격리 사본>`. 작업본을 scratch 폴더에 복사하고(node_modules는 junction) 그 사본의 `lobby.ts` 또는 `RoomClient.ts`에만 변이를 하나씩 적용한다.
- 인증 테스트 7개 파일과 Codex R1 독립 장면(7-3-2 조정본)을 실행한다. 조정본은 교체된 연결의 전송을 OPEN으로 붙잡는다. 소유권 검사 누락은 이 방법으로만 드러난다. 그렇지 않으면 readyState가 먼저 막는다.
- 검출 기준은 control에서 통과하고 변이에서 실패한 테스트다.
- 변이 후 사본을 복원했고, 작업본 제품 파일은 그대로였다(`restored: true`, `productUntouched: true`).
- 원시 결과: `results/impl/fault-injection.json`, `logs/fault-injection.txt`.

| ID | 변이 | 결과 | 잡은 테스트 |
|---|---|---|---|
| control | 없음 | 141 중 140 통과. 1건은 기존 R1 원본 "leave while refresh pending"(7-3-1부터 알려진 상태 단언 조건, 조정본 통과) | — |
| M1 | 송신 시점 유효기간 검사 제거 | **검출(3)** | A1, A5, A6 |
| M2 | 캐시 적중이 유효기간 연장 | **검출(2)** | F1, F2 |
| M3 | 이전 연결 소유권 검사 제거(요청 후 판정·재인증 후 판정·요청 시작·교체 시 상태 종료 4곳) | **검출(3)** | R1 독립 race 401·null·ok |
| M4 | 마지막 대기자 이탈 시 취소 생략 | **검출(1)** | E3 |
| M5 | 오래된 공유 확인의 정리가 새 확인 삭제 | **검출(1)** | E4 |
| M6 | 서버 복귀 확인 전 복구 회차 초기화(`rejoining` 대신 `idle`) | **검출(6)**. 이 실행은 걸린 테스트 때문에 900초 제한에서 종료됐고, 종료 전 실패 6건이 기록됐다 | R2 Codex 장면, 회차 retry ×1·×5(refreshing·refresh settled, 401), 독립 1회차 1회 refresh |

처음 실행(R1 조정본 없이 127개)에서는 M3이 검출되지 않았다(127/127 통과). 기존 7개 파일에서는 교체된 연결이 곧바로 닫혀 readyState 검사가 같은 역할을 하기 때문이다. OPEN 전송을 유지하는 장면을 묶음에 더한 뒤 검출됐다. 따라서 M3의 회귀 방어는 `codex-r1-independent-adapted.test.ts`에 있다. 이 파일은 `docs/verification/7-3-2/scripts/`에 있고 `npm test` 범위 밖이다. 서버 테스트 폴더로 옮길지는 Codex 판단 대상이다(13절 4).

## 12. 회귀·검사 실행 결과

로그 `results/impl/logs/`(최종 코드 기준, 성능 측정이 끝난 뒤 순차 실행).

| 명령 (저장소 루트) | 결과 |
|---|---|
| `npm run typecheck` | 통과(서버·모바일·shared) |
| `npm test`(서버) | **698/698**(기존 675 + 신규 23) |
| `npm run test --workspace=@boardgame/mobile` | 225/225 |
| `node --test apps/server/test/auth-validity.test.ts` | 23/23(반복 3회 포함 모두 통과) |
| 집중 회귀 29파일(정산 commit·fault, quarantine 2, 좌석·보호·이벤트·hand-seats, rebuy·buyin, grace, reconnect-turn, heartbeat, 친구 통계 3, 진단 4, 카드 공개, 인증 전체 9) | 365/365 |
| `node --test apps/server/test/deep/process-restart.test.ts` | 8/8 |
| FT-BUG-033 정책 재검증 — 원본 `7-3-1/scripts/auth-failure-after.test.ts` | 8/27. 실패 19건은 모두 "회원의 현재 토큰에 다음 RPC 장애를 넣는" 주입 방식 때문이다(유효기간 안에서는 RPC가 없음). 원본은 수정하지 않았다. 실행 중 원본이 덮어쓴 7-3-1 결과 파일은 git으로 복원했고, 그 출력은 `logs/7-3-1-policy-repro-results-on-7-3-2.json`에 보존했다. |
| FT-BUG-033 정책 재검증 — 7-3-2 조정본 `scripts/7-3-1-policy-adapted.test.ts` | **27/27**(기대값 무변경, 주입 경로만 실제 RPC로 옮김, 파일 머리말에 조정 내역) |
| Codex 1차 재실행 묶음 `7-3-1/codex-r1/rerun/*` | 18/26. 7-3-1 기준 24/26 대비 6건 추가 실패는 같은 주입 방식 때문이다. 조정본 `scripts/codex-r1-independent-adapted.test.ts` 13/14이고, 남은 1건은 7-3-1부터 알려진 원본 leave(조정본 `codex-leave.adapted` 통과). 조정 후 7-3-1 기준과 같다. |
| Codex 2차 `codex-r2/rerun/independent.adapted.test.ts` · 3차 `codex-r3/rerun/independent.adapted.test.ts` | 2/2 · 3/3(조정 없음) |
| 실제 앱 headless Chrome `scripts/app-auth-recheck.cjs`(7-3-1 harness 재사용, 운영 수치) | 2/2. refresh 성공 시 같은 좌석 복귀, refresh 실패 시 1회 후 정지·좌석 보호. 서버 감지 9.3·9.1초 |
| 실제 앱 headless Chrome `7-3-1/scripts/app-auth-retry-leave.cjs`(출력은 7-3-2 폴더) | 2/2(재시도·나가기) |
| `export:web` · `check-web-release` · `checkPages` · `export:mobile` | 통과 |
| `git diff --check` | 통과 |
| 성능 전후 2회씩 교차(10절) · probe 전후 | 완료 |

## 13. 정책 충돌·편차 보고 (임의 변경 없음)

1. **D6 병합 범위.** 승인 문구는 "같은 토큰의 WebSocket 인증 RPC 병합"이다. 처음 구현은 서버 전체에서 같은 토큰을 공유했다. 사전 조사 추천(같은 WebSocket 안)과 다르다는 것을 측정 전에 발견해 **연결별 맵으로 고쳤다**. 이후의 모든 AFTER 측정·테스트는 연결별 구현으로 했다.
2. **heartbeat 감지 시간 증가(P2 1.3 → 6.2초).** 유효기간 안에서는 같은 토큰의 heartbeat가 RPC를 타지 않는다. 그래서 heartbeat를 보내는 앱 연결도 외부 세션 종료를 서버 재확인 시점(최대 약 10.5초 + RPC)에 알게 된다. D10(외부 세션 종료는 유효기간 안 반영)과 일치하며 정책 변경은 아니다. 다만 7-3-1에서 보던 "다음 heartbeat에 즉시 4004"보다 느려졌다.
3. **기존 테스트·검증 스크립트 조정.** "메시지마다 RPC"를 전제한 장애 주입이 많았다. 성질은 유지하고 주입 경로만 옮겼다(9.2절). 7-3-1 보존 스크립트는 수정하지 않고 7-3-2 조정본을 따로 두었다. 조정의 타당성은 Codex 독립 검토 대상이다.
4. **M3 방어 테스트 위치.** 소유권 검사 누락을 잡는 장면(전송 OPEN 유지)은 처음에는 7-3-2 조정본에만 있고 `npm test`에는 없었다. → 마감 시 일반 서버 테스트에 넣었다(16.3절).
5. **장애 중 연결 처리 주체 변경(D5 의도).** 지속 장애 시 연결을 끝내는 쪽이 클라이언트 pong timeout(15초, 1005)에서 서버 만료(유효기간 끝, 1013)로 바뀌었다. 좌석 경로(3분 보호·2초 유예·체크/폴드)와 클라이언트 처리(refresh 없음)는 같다.
6. **exp 없는 토큰.** WebSocket에서 unavailable로 처리한다(HTTP 친구 통계 API는 영향 없음). 실제 Supabase 액세스 토큰에는 항상 exp가 있다는 전제다. 실제 토큰 검증은 하지 않았다(14절).

## 14. 미검증·잔존

- 실제 Supabase(실제 토큰 exp·자동 갱신 90초 여유와 5초 여유의 상호작용, 시계 오차), 실제 네트워크 장애, 실기기·설치형 PWA, 운영 Railway는 미검증이다. 측정은 모두 로컬·가상 인증 지연 기준이다.
- 서버 재확인의 동시 집중: 18명 동시 재접속 뒤의 재확인 위상은 지터 −1~+0.5초로만 분산된다. 최대 동시 RPC(18)는 입장 요청 때문이며 그대로다. 7-3-3(연결 제한)에서 다룬다.
- FT-BUG-032 미해결(7-3-6). 7-3-3 미착수.
- FT-BUG-005는 **IMPLEMENTED**(Codex 독립 검증·사용자 승인 전, VERIFIED 아님).

## 15. 무결성

- HEAD 전후 `540a8a6` 동일(`results/impl/head-before.txt`·`head-after.txt`). Git 상태 전후 `git-status-before.txt`·`git-status-after.txt`.
- 제품 파일 SHA-256(사전 조사와 같은 432개 목록) 전후: `product-hashes-before.sha256`·`product-hashes-after.sha256`. 바뀐 파일은 정확히 의도한 17개다(`product-changed.txt`: `accountSession.ts`, `lobby.ts`, 테스트 13개, harness 2개). 신규 파일은 `apps/server/test/auth-validity.test.ts` 1개다. 007 SQL 해시는 동일하다.
- `.agents/` 175개 파일 해시 전후 동일(`agents-hashes-before/after.sha256`).
- 7-3-1 자료: 실행 중 덮어쓰인 `7-3-1/results/after-fix/repro-results.json` 1개를 git으로 복원했다(최종 `git status`에 7-3-1 변경 없음).
- 검증 대상 파일 매니페스트: `results/impl/manifest.sha256`(제품·테스트 변경 18개 + 7-3-2 스크립트·문서).

## 16. 최종 마감 (2026-12-10, 사용자 승인)

판정: **Codex 독립 검증 CONDITIONAL PASS, 사용자 수용.** FT-BUG-005 IMPLEMENTED → **VERIFIED**, 7-3-2 완료. 신규 P0/P1은 발견되지 않았다.

### 16.1 검증 결과 (출처 구분)

| 항목 | 결과 | 출처 |
|---|---|---|
| 인증 집중 검사(`auth-validity`) | 23/23 | Codex 직접 실행 |
| 복구 회차 단일 검사 | 1/1 | Codex 직접 실행 |
| 서버 전체 · 모바일 | 698/698 · 225/225 | Claude 구현 단계 결과 재사용(`results/impl/logs/`) |
| 집중 회귀 · deep restart | 365/365 · 8/8 | Claude 결과 재사용 |
| FT-BUG-033 정책 조정본 | 27/27 | Claude 결과 재사용. **7-3-1 원본 스크립트는 7-3-2 코드에서 8/27**이며 그 실패 이력(`logs/7-3-1-policy.txt`·`logs/7-3-1-policy-repro-results-on-7-3-2.json`)은 보존한다. 원본 8/27은 장애 주입 방식 사유이고, 조정본 27/27과 같은 결과로 합치지 않는다. |
| 실제 앱 headless Chrome | 2/2 · 2/2 | Claude 결과 재사용 |
| 독립 검증 manifest 관련 20개 파일 해시 | 일치 | Codex 판정. Codex manifest 파일은 저장소에 없다. 마감 시 Claude가 직접 확인한 것은 `results/impl/manifest.sha256` 39개 항목 전부 일치(`sha256sum -c`)와 그 이후 변경 파일 없음이다. |

**manifest 이후 변경:** `manifest.sha256`은 독립 검증 시점의 상태다. 그 뒤 마감 단계에서 `apps/server/test/auth-takeover-race.test.ts`(M3 장면 편입, 16.3절)와 문서(이 파일, 7-3-2 README, 체크리스트, PROJECT_STATUS, HANDOFF, decisions, testing), `.gitattributes`(원시 로그 공백 예외 1줄)만 바뀌었다. 제품 코드(`lobby.ts`·`accountSession.ts`)는 manifest와 같다.

**검증 한계:** 재사용한 기존 로그 파일 자체는 manifest 해시 대상에 들어 있지 않았다. 따라서 로그가 검증 대상 코드에서 나왔다는 사실은 로그 시각·내용과 코드 해시 일치로 간접 확인한 것이다. 로그를 해시로 묶은 것은 아니다.

### 16.2 결함 주입 기록 정정

- M1~M5는 완료된 실행에서 검출됐다.
- **M6은 900초 timeout으로 실행이 끝났다. 전체 결함 주입 실행 완료로 표시하지 않는다.** 종료 전 기록된 실패 6건으로 검출 사실만 남긴다.
- Codex의 단일 복구 회차 검사 1/1(16.1)은 정상 코드에서 통과한 결과이고, M6 변이 실행과는 별개다.

### 16.3 M3 회귀 검사 편입

- **편입 내용:** `apps/server/test/auth-takeover-race.test.ts` 끝에 R1 독립 race 장면 3개(401·null·ok)와 OPEN 유지 전송 도우미를 옮겼다. 기존 7개 인증 테스트 파일은 M3을 잡지 못했으므로(11절) 중복이 아니다. 단언은 그대로이고, 기존 harness(`setup`·`table`·`view`·`refreshed`)만 썼다. 제품 코드는 바꾸지 않았다.
- **직접 실행:** `node --test apps/server/test/auth-takeover-race.test.ts` 13/13(신규 3개 각 약 155 ms), 서버 `tsc --noEmit` 통과. 로그 `logs/m3-regular-suite.txt`.
- **검출 확인:** 격리 사본에 M3 변이(11절과 같은 4곳)를 넣고 이 파일만 실행했다. control 13/13, M3 10/13이었고 실패 3건은 신규 장면이다. 사본은 복원했다. 로그 `logs/m3-regular-suite-mutation.txt`.
- **전체 실행:** 서버 전체를 다시 돌리지 않았다(마감 지시). 서버 테스트는 701개(698 + 3)이고 직접 실행 확인은 변경 파일 단위다. 제품 코드 변경이 없으므로 추가 Codex 검증은 하지 않는다.

### 16.4 성능 (로컬 가상 인증 기준, 운영 성능 검증 아님)

- 6인 활성 게임 인증 RPC: 129 → 39.5회/분(−69.4%).
- 5개 방(30명) 인증 RPC: 약 641 → 187.5회/분.
- 게임 요청 처리 시간 p50(교대 측정 2회): 61.6·63.0 → 1.6·1.1 ms.
- 60초 동안 처리한 게임 요청: 57 → 62건.
- 정상 장면의 연결 종료: 0건.
- 닫힌 연결에 남은 인증 RPC: 60 → 0개.

추가 대규모 측정은 하지 않는다.

### 16.5 출시 차단 조건 마감 (로컬 검증 범위)

해결(로컬 검증 범위):
- 메시지를 보내지 않는 연결의 무기한 게임 데이터 수신
- 서버 주도 인증 유효기간 부재
- 유효기간 만료 뒤 신규 데이터 송신
- 닫힌 연결에 남는 불필요한 인증 작업

후속 통합 테스트로 유지:
- 실제 Supabase 토큰 갱신과 시계 오차
- 운영 Railway
- 실기기·설치형 PWA

미해결 유지:
- FT-BUG-032
- 요청량 제한 문제
