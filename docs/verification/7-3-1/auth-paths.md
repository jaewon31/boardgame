# 7-3-1 현재 인증 호출 경로 (기준 `74540cf`, 코드로 확인)

표기: **[코드]** 코드로 확인한 사실, **[실행]** 재현 스크립트로 확인, **[추정]** 미검증 추정.

## 1. 인증 함수 — `apps/server/src/accountSession.ts` `accountAuthorizer(url, key)`

- 설정 검사: URL이 `https://*.supabase.co`, 키가 `sb_publishable_`로 시작하지 않으면 시작 시 throw. [코드]
- 호출: `POST {SUPABASE_URL}/rest/v1/rpc/current_account_session`, 헤더 `apikey`·`Authorization: Bearer <access token>`, 본문 `{}`, `AbortSignal.timeout(4000)`. [코드]
- 반환 형태:

| 조건 | 반환 |
| --- | --- |
| 토큰 없음·8192자 초과 | `null` |
| `fetch` reject(timeout `TimeoutError`, DNS·TLS·연결 거절·중단 `TypeError`) | **throw**(원래 예외 그대로 전파) |
| status ≥ 500, 404, 429 | **throw** `Error('Authentication unavailable')` |
| 그 밖의 비정상 status(400·401·403·408·409·422 …) | `null` |
| 200 + 본문 JSON 파싱 실패 | **throw**(`response.json()` 예외) |
| 200 + UUID 문자열이 아닌 JSON(`null`, 객체 등) | `null` |
| 200 + UUID, JWT payload의 `session_id` 파싱 실패·UUID 아님 | `null` |
| 200 + UUID + `session_id` UUID | `{accountId, sessionId}` |

- RPC `current_account_session()`(최신 정의 `supabase/migrations/005_repair_account_session.sql`): `auth.uid()` 없음·`session_id` claim 없음·계정의 최신 세션이 아님(다른 로그인)·`auth.sessions`에 세션 없음(로그아웃·취소)이면 `null`, 아니면 `uid`. JWT 서명·만료 검사는 PostgREST가 RPC 실행 전에 하며 실패 시 401. [코드] 401 본문 코드(PGRST301/303)와 GoTrue 장애 시 동작은 [추정·미검증].
- **합쳐지는 지점:** 서버 쪽은 "throw / null / 성공" 3분류뿐이다. 401(만료)·401(위조)·403(게이트웨이)·408·형식 오류·200 `null`(세션 취소/교체)이 모두 같은 `null`이 된다. 예외는 lobby에서 `catch {}`(바인딩 없음)로 버려지므로 원인 구분이 남지 않는다(민감정보는 기록되지 않음 — FT-BUG-032 범위 확대 없음). [코드]

## 2. WebSocket — `apps/server/src/lobby.ts`

- 연결 수립 시에는 인증하지 않는다. 연결 상한(1013 `Server busy`/`Too many connections`), 15초 안에 멤버가 안 되면 1008 `Join timeout`. [코드]
- **메시지마다 인증**(1216~1240행): 메시지의 `accessToken` 필드로 `options.authorize` 호출. 소켓별 직렬 큐(대기 30개 초과 1008), 10초 30개 초과 `RATE_LIMITED` + 1008. [코드]
  - **throw** → `ws_auth_unavailable`(warn, 원인 없음) + `error{code:'AUTH_UNAVAILABLE', recoverable: !!membership}`. 멤버면 **연결 유지·요청만 거절**, 멤버가 아니면 1013 `Authentication unavailable`로 종료. [코드·실행 S01~S08·S20]
  - **null 또는 계정/세션 불일치**(`membership.member.accountId!==accountId || loginId!==loginId`) → `ws_auth_rejected` + `error{code:'AUTH_REQUIRED', recoverable:false}` + 멤버면 **`remove(room, member)` 즉시** + 4003 `Account session expired`. [코드·실행 S09~S15·S19·S21]
  - 성공 → 요청 처리. 같은 소켓이 아직 멤버 소유인지 인증 후 다시 확인(늦은 메시지 차단). [코드]
- `remove()`(1009행~): 격리(quarantine) 방이면 아무것도 안 함. 아니면 `room.hand.depart(id)` → **진행 중 핸드에서 즉시 폴드**(올인·런아웃 제외), 핸드 스택 반영, 계정 있으면 잔액을 `chipLedger`에 보존, 리바이·요청 정리, 좌석 보호 타이머 해제, 멤버 목록에서 제거, 방장이면 다른 멤버로 이동(1032행). [코드·실행]
- **연결 종료 경로(대조):** `socket.on('close')` → `markOffline(…, true)` → `offlineAt` 기록·`seatRetentionMs` 만료 예약·`holdSeat`(3분). 차례는 `offlineGraceMs`(2초) 뒤 자동 체크/폴드. 3분 뒤 진행 중 핸드면 `standPending='expired'`로 핸드 끝까지 유지. [코드·실행 S22]
- **입장 시 같은 계정 다른 세션**(1467행~): 같은 방으로 돌아오는 요청(`currentRoom`·같은 코드 `join`·`resume`)이면 `takeOver`(좌석·칩 유지, 이전 소켓 4003 `Account replaced`), 다른 방이면 이전 멤버 `remove`. [코드·실행 S18b]
- `ping`도 같은 인증을 거친다(heartbeat 5초마다 RPC 1회 — R71-03/FT-BUG-005). 인증 실패한 ping에는 `pong`이 없다. [코드]

## 3. HTTP — `apps/server/src/friendStatsApi.ts`

- 전적 비교 API만 인증: `Authorization: Bearer`. throw → 503 `STATS_UNAVAILABLE`, null → 401 `AUTH_REQUIRED`(익명 한도 초과 시 429). 게임 좌석과 무관. [코드]

## 4. 클라이언트

- 세션: `apps/mobile/src/services/authClient.ts` — supabase-js 2.118 `createClient(… {persistSession:true, autoRefreshToken:true, flowType:'pkce'})`. [코드]
- 토큰 공급: `useRoom.ts` `connection.accessToken = async () => (await authClient.auth.getSession()).data.session.access_token`, 계정 불일치·세션 없음이면 throw `AUTH_REQUIRED`. [코드]
  - auth-js `__loadSession`: 만료 90초(`EXPIRY_MARGIN_MS` = 3×30초) 이내면 갱신 시도. **갱신 실패라도 저장된 토큰이 실제 만료 전이면 그 토큰을 반환**하고, 실제 만료 후면 `session:null`. [코드: `node_modules/@supabase/auth-js/dist/main/GoTrueClient.js` 2540~2575행]
- 전송: `RoomClient.send`가 모든 명령(ping 포함)에 `accessToken`을 붙여 직렬 `sendQueue`로 보냄. 토큰 함수 throw → `client_auth_unavailable` → `connectionLost('auth_or_send_failed')` → 소켓 종료·재접속 루프(1초 간격, 5분 창). 이 경우 서버는 일반 연결 종료로 보고 **3분 보호가 적용**된다. [코드]
- 서버 오류 처리(`RoomClient.ts` 676~690행):
  - `recoverable && joined` → 오류 문구만 표시(멤버 상태의 `AUTH_UNAVAILABLE`). ping 실패면 pong이 없어 `heartbeatTimeoutMs`(15초) 뒤 `pong_timeout` → 재접속. [코드·실행 S22]
  - `AUTH_UNAVAILABLE`·`RATE_LIMITED`·`SERVER_FULL`(비복구) → `connectionLost` → 재시도. [코드]
  - `AUTH_REQUIRED`·`SESSION_EXPIRED` → `replaced=true`, 저장 세션 삭제, `status:'error'`, **자동 재시도·토큰 갱신 없음**. 사용자가 직접 다시 시도해야 함. [코드·실행 S23]
- close 처리: 4003 → "다른 기기에서 로그인하여 접속이 종료됐어요." + 재시도 중단, 4001 → "다른 연결에서 같은 자리에 접속했어요." + 재시도 중단, 그 밖 → 재접속. 401 만료로 닫혀도 사용자에게는 **"다른 기기 로그인"으로 표시**된다(원인 오표시). [코드]
- 로그인 화면 복귀: 게임 서버의 `AUTH_REQUIRED`는 Supabase 세션을 지우지 않는다(로그아웃 아님). 계정 변경·로그아웃은 `useRoom`의 `accountId` 변경으로 `connection.dispose()`. [코드]

## 5. close code · error code (현재)

| 코드 | 의미 | 클라이언트 |
| --- | --- | --- |
| 4001 `Session replaced` | 같은 계정·같은 세션이 다른 연결에서 같은 자리 접속 | 재시도 중단 |
| 4003 `Account replaced` | 같은 계정 새 로그인이 멤버를 인계 | 재시도 중단 |
| 4003 `Account session expired` | 메시지 인증 `null`/불일치 | 재시도 중단(같은 4003) |
| 1013 `Authentication unavailable` | 비멤버 요청 인증 throw | 재시도 |
| 1013 `Server busy`/`Too many connections`, 1008 `Join timeout`/`Rate limit`/`Too many pending requests`, 1011 `Request failed` | 연결·요청 제한 | 재시도 |
| error `AUTH_UNAVAILABLE` | 인증 throw | 멤버: 문구만 / 비멤버: 재시도 |
| error `AUTH_REQUIRED` | 인증 null·불일치·토큰 누락 | 종료 |
| error `SESSION_EXPIRED` | 멤버 아님(ping), resume 실패 | 종료 |

4003 하나가 "정상 계정 인계"와 "인증 무효"를 함께 뜻해 클라이언트가 구분하지 못한다.
