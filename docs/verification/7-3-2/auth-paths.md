# 7-3-2 현재 인증 경로 (기준 `540a8a6`, 코드로 확인)

7-3-1의 [auth-paths.md](../7-3-1/auth-paths.md)(기준 `74540cf`)를 FT-BUG-033 반영 후 코드로 다시 확인한 결과다. 줄 번호는 `540a8a6` 기준이다. 인증 캐시·인증 타이머·서버 주도 재인증은 **현재 코드에 없다**(`grep` 확인: `lobby.ts`에 인증 결과를 보존하는 자료 구조 없음, 인증 관련 타이머는 15초 `authTimeout`(최초 입장 제한)뿐).

## 1. 공통 구성

| 구성 | 위치 | 내용 |
|---|---|---|
| 인증 함수 | `apps/server/src/accountSession.ts:31-66` `accountSessionVerifier` | `POST /rest/v1/rpc/current_account_session`, `AbortSignal.timeout(4000)`. 200+UUID = 성공, 200+`null` = `session_ended`, 401 = `invalid`, 토큰 없음 = `missing`, 그 밖(4초 timeout·네트워크·5xx·429·408·기타 4xx·형식 오류) = `AuthUnavailableError` |
| 세션 ID | 같은 파일 `:60-63` | RPC 성공 **후에만** JWT payload의 `session_id`를 신뢰(서명 검증은 PostgREST가 수행). `exp` 등 다른 클레임은 현재 읽지 않음 |
| HTTP용 래퍼 | `:72-78` `accountAuthorizer` | 거절 → `null`, 장애 → throw (friendStatsApi 401/503) |
| 배선 | `apps/server/src/index.ts:102-104` | WebSocket은 `accountSessionVerifier`, HTTP는 `accountAuthorizer`. 두 경로가 인증 결과를 공유하지 않음 |
| SQL | `supabase/migrations/005_repair_account_session.sql`(003과 같은 정의) | `current_account_session()` = `auth.uid()`·JWT `session_id`·계정별 advisory xact lock·최신 `auth.sessions`를 `account_sessions`에 단조 기록(INSERT … ON CONFLICT DO UPDATE WHERE 더 새로움)·현재 세션과 최신 로그인 일치 + 세션 행 존재 시 `uid`, 아니면 `null`. **VOLATILE·쓰기 포함** |
| 읽기 전용 대안 | `006_readonly_session_policies.sql` `read_account_session()` | 같은 판정을 쓰기 없이 수행(STABLE). 현재 RLS 정책 전용이며 서버는 호출하지 않음. 최신 로그인 기록(`account_sessions`)이 먼저 갱신돼 있어야 성공 |

신뢰 가능한 정보(RPC 성공 시): 계정 ID(응답), 그 JWT가 PostgREST에서 서명·만료 검증을 통과했다는 사실, 그 시점에 그 `session_id`가 계정의 최신이자 살아 있는 로그인이라는 사실. **응답에는 만료 시각이 없다.** 만료 시각은 검증된 JWT의 `exp` 클레임에서만 얻을 수 있다(서버가 아직 읽지 않음). RPC가 "언제 시점"의 상태를 봤는지는 요청 시작~응답 도착 사이 어딘가이며 정확히 알 수 없다.

## 2. WebSocket (`apps/server/src/lobby.ts`)

연결 수락(`:1184-1200`): Origin 검사 → 연결 상한 240(`wss.clients.size`)·IP당 24 → 15초 안에 멤버가 되지 않으면 1008(`authTimeout`, `:1206`). **수락 단계에는 인증 RPC가 없다.**

메시지 처리(`:1224-1230`, `handle` `:1258`): 소켓별 Promise 체인으로 **직렬 처리**, 대기 30개 초과 시 1008. `handle`은 rate limit(10초 30개, RPC 전) → 파싱(실패 시 RPC 없음) → **모든 메시지마다 `authorize()` 1회**(`:1291-1324`) → 메시지별 처리. 클라이언트는 모든 메시지에 그 시점의 `accessToken`을 붙인다(`RoomClient.ts:391-410`, 토큰은 매번 `authClient.auth.getSession()`, `useRoom.ts:27-32`).

인증 결과 처리(공통, `:1296-1324`):
- `authOrder = ++loginOrder`를 RPC 시작 전에 뽑고 `authPending`에 등록, `finally`에서 제거·`pruneLogins()`(7-3-1 R2).
- 장애(throw) → `AUTH_UNAVAILABLE`(멤버면 `recoverable: true`, 연결 유지 / 비멤버면 1013 종료).
- 응답 후 `stopping`·`authRefused`·소켓 닫힘·소유권 상실이면 무시(`stale_socket`).
- 거절, 또는 멤버의 계정·로그인 불일치 → `refuseAuthentication`(`:1238`): 소켓 분리 → `markOffline`(3분 좌석 보호·2초 유예 경로) → `AUTH_REQUIRED` → 4004.
- 인증 결과는 **그 요청 하나에만** 쓰이고 저장되지 않는다(`accountId`·`loginId`는 `handle`의 지역 변수).

| 요청 | RPC 호출 | 시점·중복 | 결과 사용 범위 | 소켓·세션 관계 | 실패 시 | 기존 제한 |
|---|---|---|---|---|---|---|
| WebSocket 최초 연결 | 없음 | — | — | `connection` 메시지만 전송(serverId) | — | 240·IP 24·Origin |
| 최초 인증(첫 메시지) | 1회 | 첫 메시지 처리 시. 앱은 `enter()`에서 `currentRoom`을 먼저 보내고 방이 없으면 `create`/`join`을 이어 보냄 → **입장당 2회**(`RoomClient.ts:500-506`) | 그 메시지 | 이 시점까지 소켓은 비멤버 | 거절 4004(비멤버 안내) · 장애 1013 | 10초 30개 |
| 방 생성 `create` | 1회 | 위와 동일 | 계정 중복 참여 검사·멤버 생성(`accountId`·`loginId` 기록) | 멤버 생성 후 `noteLogin` | 동일 | `maxRooms` |
| 방 입장 `join` | 1회 | 동일 | 같은 계정 다른 로그인의 인계(`takeOver`)·다른 방 멤버 제거 | `:1546-1568` | 동일 + `superseded`면 4003 | 동일 |
| `currentRoom` | 1회 | 앱 시작·재접속·4004 복구마다 | `accountId`+`loginId`로 멤버 조회 → `restoreMembership` | 같은 로그인만 복귀(`:1592-1604`) | 동일 | 동일 |
| 기존 방 복귀 `resume` | 1회 | 토큰 없는 구형 경로·초대 | 멤버 토큰 + 같은 계정 | `:1610-1625`, 이전 소켓 4001 | 동일 | 동일 |
| 앱 heartbeat `ping` | **1회** | 5초마다(이전 pong 수신 후에만 새 ping, `RoomClient.ts:547-574`). 포그라운드 복귀 시 즉시 1회(`roomLifecycle.ts`) | 비멤버면 SESSION_EXPIRED, 멤버면 `pong` | 현재 멤버 소켓 | 거절 4004 · 장애 `AUTH_UNAVAILABLE`(pong 없음 → 앱 15초 후 재접속) | 동일 |
| 게임 액션 `act`·`startHand`·`revealRiver`·`revealCards`·`resetChips`·`preAction` | 1회 | 매 요청. 직전 ping의 RPC가 진행 중이면 그 뒤에서 대기 | 그 요청 | 소유 멤버 소켓만 | 동일(자동 재전송 없음) | 동일 |
| 착석·리바이·방장 승인·설정 | 1회 | 매 요청 | 동일 | 동일 | 동일 | 동일 |
| 채팅·이모지 | 1회 | 매 요청 | 동일 | 동일 | 동일 | 위 + 채팅 초당 2·반응 3초 |
| 카드 공개 `showCard`·`setShownCards` | 1회 | 매 요청 | 동일 | 동일 | 동일 | 위 + 초당 상한 |
| 복기 조회 `handReview`·`chatHistory`·`rabbitHunt` | 1회 | 요청 시(앱은 복기 패널·새 index 시) | 동일 | 동일 | 동일 | 10초 30개 |
| 방 나가기 `leave` | 1회 | 요청 시 | 인증 성공 후에만 `remove` | 동일 | 거절이면 퇴장 대신 4004 | 동일 |
| 연결 종료(close) | 없음 | — | — | `markOffline`(소유 소켓일 때만) | — | — |
| 계정 변경(앱) | 없음(서버) | 앱이 `RoomClient.dispose()` 후 새 계정으로 새 연결(`useRoom.ts:14-46`) | 새 연결의 첫 메시지 | 이전 연결 close → 이전 멤버 오프라인 | — | — |
| 다른 기기 인계 | 새 기기의 `join`/`currentRoom`/`resume` 1회 | 새 기기가 이 서버에 접속할 때 **즉시** | `takeOver`·`replaceSocket(4003)` | 이전 소켓은 즉시 소유권 상실 | 늦은 이전 응답은 `superseded` → 4003 | — |
| 다른 기기 로그인만(이 서버 미접속) | 없음 | 이전 기기의 **다음 메시지** RPC가 `null` | — | — | 4004 + 3분 보호 | — |
| 서버 transport ping/pong | 없음 | 15초(`:1693-1702`) | 연결 생존만 | — | pong 없으면 terminate | — |

## 3. HTTP 친구 통계 (`apps/server/src/friendStatsApi.ts`)

`GET /friends/:id/stats`·`/friends/:a/:b/stats`: 요청마다 `accountAuthorizer`(current_account_session) 1회 + 권한 RPC 1회(`list_friends` 또는 `can_compare_friend_stats`, 둘 다 DB 안에서 세션 판정을 다시 수행). 거절 401·장애 503·IP/계정 버킷 분당 30회(429). 사용자가 통계 화면을 열 때만 호출(`FriendStatsScreen.tsx:72`). WebSocket 인증 결과와 공유하지 않는다.

## 4. 서버 → 클라이언트 게임 데이터 송신 경로 (인증 만료 시 차단 대상)

모든 방 데이터는 `send(socket, …)`(`:534`)를 거치며, 방 전체 송신은 **`member.socket`이 있는 멤버**에게만 간다. `member.socket`을 떼면(현재 `markOffline`·`refuseAuthentication`·`takeOver`) 그 소켓은 더 이상 방 데이터를 받지 않는다.

| 경로 | 위치 | 내용 | 수신 대상 |
|---|---|---|---|
| `broadcast(room)` | `:579-589` | 방 snapshot(본인 홀카드·`preAction`·복기 index/본문·칩·좌석·요청) | 모든 `member.socket` |
| 장애 통지 | `:670-671` | `GAME_ERROR` + snapshot | 동일 |
| 정지 통지 | `:732` | `ROOM_SUSPENDED` | 동일 |
| `relay(room, …)` | `:1088-1090` | 채팅(`:1121`)·반응(`:1137`)·카드 공개 이벤트 | 동일 |
| 요청 응답 | `handle`·`handleSocial` | `joined`(snapshot), `chatPage`, `handReview`(복기 본문·본인 카드), `rabbit`, `settingsUpdated`, `pong`, 오류 | 요청한 소켓(그 요청은 이미 인증됨) |
| 타이머 기인 송신 | `syncGame`(`:843`) → `broadcast` | 턴 timeout·다음 판·런아웃·오프라인 유예·재시작 복구 | 모든 `member.socket` |

**현재 결함(7-3-1 잔존 조건):** 요청 응답은 요청마다 인증되지만, `broadcast`·`relay`·타이머 송신은 **각 소켓의 인증 시점과 무관**하다. 메시지를 보내지 않는 소켓은 마지막 인증 이후 무기한 snapshot(본인 홀카드 포함)·채팅을 받는다. transport ping/pong(`ws` 라이브러리 자동 응답)은 연결 생존만 확인한다. 로컬 재현은 [baseline-measurements.md](baseline-measurements.md) P1.

## 5. 클라이언트 인증 상태 (`RoomClient.ts`, `useRoom.ts`)

- 토큰: 메시지마다 `getSession()`(Supabase가 만료 전 자동 갱신) → 토큰이 바뀌면 서버는 새 토큰을 처음 보게 된다(같은 `session_id`).
- `AUTH_UNAVAILABLE`: 방에 들어간 상태(`joined`)면 `recoverable`이라 **오류 문구만 표시하고 연결 유지**(`:718`). 실패한 ping은 pong이 없으므로 15초 뒤 `pong_timeout` → `connectionLost` → 1초 간격 `currentRoom` 재접속(재시도 창 5분). 재접속 중 장애가 계속되면 서버가 비멤버 소켓을 1013으로 닫아 재시도가 반복된다(재시도마다 RPC 1회).
- 4004/`AUTH_REQUIRED`: 복구 회차당 `refreshSession` 1회 → `currentRoom`(7-3-1, `:752-794`).
- 4003·4001: 자동 복구 중단.
- 계정 변경·로그아웃: `useRoom` effect 정리에서 `dispose()`.

## 6. 개선 대상과 변경하면 안 되는 경로

| 구분 | 경로 |
|---|---|
| **개선 대상** | 모든 메시지의 RPC(특히 5초 heartbeat와 게임 액션): 인증 결과 재사용 후보 · 소켓별 직렬 대기로 인한 게임 요청 지연 · 메시지 없는 소켓의 무기한 수신(서버 주도 재인증·유효기간 필요) · 닫힌 소켓의 대기 RPC(취소 없음) · 같은 토큰 동시 RPC(병합 없음) |
| **변경 금지(재사용)** | 입장·`currentRoom`·`resume`·`join`의 인증과 인계 판정(`takeOver`·`superseded`·`loginChanges` 순서 검사) · `refuseAuthentication`(4004 + `markOffline`) · 3분 좌석 보호·2초 유예·자동 체크/폴드 · 4001·4003 · 4분류(`accountSession.ts`) · `AUTH_UNAVAILABLE` 거절 · 앱 회차당 갱신 1회 · 실패 요청 자동 재전송 금지 · rate limit(10초 30개)·연결 상한 · friendStatsApi 동작 |
| 검토 필요(정책) | 유효기간 만료 + 인증 장애 시 연결·수신 처리(D3~D5) · 재인증에 `read_account_session` 사용 여부(D9) |
