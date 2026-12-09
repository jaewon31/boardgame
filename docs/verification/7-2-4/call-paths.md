# 7-2-4 실제 호출 경로 분석 — checkpoint·broadcast (HEAD `d167a7f`)

코드로 확인한 관계(**확인**)와 측정에서 관찰했지만 코드상 일반화하지 않은 관계(**관찰**), 추정(**추정**)을 구분한다. 줄 번호는 HEAD `d167a7f` 기준이다. 이벤트별 횟수는 [census 결과](results/)의 실제 실행 집계다(6명 착석 + 관전 1명, 방 1개, 실제 SQLite).

## 1. 저장 경로 (확인)

| 단계 | 위치 | 내용 |
| --- | --- | --- |
| 저장 진입 | `lobby.ts:1625` `persist()` | `stopping`이면 false. store가 없으면 true(메모리 서버). `options.store.save(checkpoint())` 실패 시 `stop()` + `persistence_failed` + `onFatal`(C등급). |
| 범위 | `lobby.ts:1610` `checkpoint()` | **모든 방**을 순회해 `roomCheckpoint(room)`(정지 방은 `quarantine.saved` 사본). 저장 1회 = 로비 전체. |
| 방 직렬화 | `lobby.ts:1613` `roomCheckpoint()` | 멤버·좌석·리바이·장부·`reviews`(최근 10핸드 복기 전체)·`daily`·`preActionSeen`(핸드당 최대 1,024) 등 참조 + `hand.checkpoint()` |
| 핸드 복제 | `holdem/hand.ts:120` `checkpoint()` | `structuredClone`(덱·복기 이벤트·공개 이력 포함). **저장 1회마다 모든 방의 진행 핸드가 복제된다** (측정: 방 3개에서 저장 69회 → 복제 207회). |
| 직렬화·SQL | `stateStore.ts:25` `save()` | `JSON.stringify(로비 전체)` → `INSERT … ON CONFLICT(id) DO UPDATE`(단일 행 `id=1`, TEXT 한 칸). |
| DB 설정 | `stateStore.ts:16` | `journal_mode=DELETE`, `synchronous=FULL`, `locking_mode=EXCLUSIVE`, 자동 커밋(저장 1회 = 트랜잭션 1회 = fsync 포함). |
| 실행 방식 | `node:sqlite` `DatabaseSync` | **동기**. 저장이 끝날 때까지 이벤트 루프 전체(모든 방·모든 소켓)가 멈춘다. |
| 읽기 | `stateStore.ts:21` `load()` | 시작 시 1회, 그리고 방 정지(`roomQuarantined`, `lobby.ts:675`) 때 마지막 저장본에서 그 방을 찾기 위해 **전체 로비를 읽고 JSON.parse**. |
| 전적 | `FriendStatsStore.ts:46` `record()` | 별도 파일 `stats.sqlite`, `BEGIN IMMEDIATE`·`synchronous=FULL`, 동기. 정산 핸드당 1회(`recordResult`, `lobby.ts:744`). |

## 2. 전송 경로 (확인)

| 단계 | 위치 | 내용 |
| --- | --- | --- |
| 방 브로드캐스트 | `lobby.ts:540` `broadcast(room)` | 정지 방이면 아무것도 안 함 → `dropOrphanRebuys` → **`confirmSettlement(room)`(저장)** → `before_send` → 접속 멤버마다 `send({type:'room', room: snapshot(room, id)})`. |
| 저장 결합 | `lobby.ts:795` `confirmSettlement()` | `persist()` 1회. 결과 미반영 정산 핸드(`resultOwed`)면 `recordResult`(전적 DB) → `persist()` 1회 더. 실패 시 false → **전송하지 않음**. |
| 수신자별 스냅샷 | `lobby.ts:499` `snapshot()` | 수신자마다 새로 생성: `hand.viewFor(viewer)`(합법 행동·본인 카드), 복기 목록(신 클라이언트 `handReviewIndex` 요약 / 구 클라이언트 `reviewFor` 수신자별 `structuredClone` 10건), 멤버 목록·순손익, 좌석·리바이 요청 뷰, 개인 알림. `serverNow: Date.now()` 포함. |
| 직렬화·송신 | `lobby.ts:495` `send()` | 수신자마다 `JSON.stringify` 1회 → `ws.send`. `bufferedAmount > 256KB`면 연결 종료(backpressure). `ws.send`는 소켓 버퍼에 넣고 반환(실제 네트워크 전송·수신 완료가 아님). |
| 가벼운 전달 | `lobby.ts:1048` `relay()` | 채팅·리액션·오류 안내: 저장·스냅샷 없음. 같은 메시지 객체를 수신자마다 다시 `JSON.stringify`(작은 메시지라 비용 미미, 측정에서 확인). |
| 입장 응답 | `lobby.ts:1577`·`1492` | `joined`(스냅샷 1) + `chatPage` + `broadcast`(입장자에게도 `room` 스냅샷 1 더). |

## 3. 게임 처리와 저장의 순서 (확인)

한 요청의 처리 순서(일반 액션 `act`):

1. 소켓 메시지 → 소켓별 Promise 큐(`lobby.ts:1186`) → `handle()`.
2. `await options.authorize(token)` — **매 메시지** Supabase RPC(`accountSession.ts`, 비동기, 캐시 없음). 이 대기는 이벤트 루프를 막지 않지만 요청 지연에 더해진다(로컬 측정에서는 가짜 인증이라 제외).
3. 이후 끝까지 **동기**: `roomOperation`(`lobby.ts:646`)이 `gameState(room)` = `JSON.stringify([roomCheckpoint(room), settledHandId])`(해당 방만, 핸드 복제 포함)로 연산 전 상태를 기록 → `hand.act()`(`atomic`: `structuredClone({...this})` + 칩 총량 검사) → `syncGame()` → 리뷰 저장(정산 시) → `broadcast()` → `persist()`(로비 전체, fsync) → [정산 시 전적 DB 트랜잭션 + `persist()`] → 수신자별 스냅샷·직렬화·`ws.send`.
4. 따라서 **저장 → 전송** 순서이며 저장 중에는 다른 방의 요청·타이머·heartbeat 처리도 대기한다(단일 스레드).

타이머(턴 만료, 런아웃 단계, 다음 판, 좌석 유지 만료, 멤버십 만료, 끊김 유예, 재시작 복구)는 `guarded()` → `roomOperation()` → `syncGame()`으로 같은 경로를 탄다.

## 4. 이벤트별 저장·전송 호출표

census 실행(방 1개, 착석 6 + 관전 1, `reviewIndex` 클라이언트) 실측 횟수. "저장" 열의 모든 저장은 **로비 전체** 범위다. "savedAt만 다름" = 직전 저장과 `savedAt`을 제외하면 바이트 단위로 같은 저장. 스냅샷 = `snapshot()` 생성 수(브로드캐스트 수신자 + `joined` + 브로드캐스트 밖 전송). stringify = 전체 `JSON.stringify` 호출 수(로그 포함).

| 이벤트 | 저장 | savedAt만 다름 | 전적 tx | 브로드캐스트 | 스냅샷 | stringify | gameState | 비고 (코드 근거) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 방 생성 | 2 | 1 | 0 | 1 | 2 | 7 | 0 | `persist()` 후 `joined`, 다시 `broadcast`→`persist()` (`1576`·`1579`) |
| 입장(관전자 포함) | 2 | 1 | 0 | 1 | 접속자+1 | 8~13 | 0 | 같은 경로. 입장자는 `joined`와 `room` 스냅샷을 모두 받음 |
| 착석(방장 즉시)·착석 요청·승인 | 각 1 | 0 | 0 | 1 | 접속자 | 7 | 0 | `1367`·`1368` |
| 일어서기(핸드 중) | 1 | 0 | 0 | 1 | 접속자 | 8 | 0 | 좌석은 핸드 종료 후 해제 |
| 리바이 요청·승인 | 각 1 | 0 | 0 | 1 | 접속자 | 8~10 | 0 | `1400`·`1401` |
| 채팅·리액션 | **0** | – | 0 | 0 | 0 | 7 | 0 | `relay()`만 (저장·스냅샷 없음, 의도된 설계: decisions FT-FEAT-011) |
| 앱 ping / transport heartbeat | **0** | – | 0 | 0 | 0 | 1 / 0 | 0 | pong 1개 / `socket.ping()` |
| 핸드 시작(방장) | 1 | 0 | 0 | 1 | 접속자 | 9 | 1 | |
| 일반 액션 | **1** | 0 | 0 | 1 | 접속자 | 9 | 1 | 스트리트 전환 액션도 동일(5액션 = 저장 5) |
| 사전 예약 설정·취소 | 1 | 0 | 0 | 1 | 접속자 | 8 | 0 | |
| 사전 예약 **중복 요청**(같은 requestId) | 1 | **1** | 0 | 1 | 접속자 | 9 | 0 | `1309`: 상태 변화 없이 저장 + 전체 재전송(재전송 응답 확인용) |
| 턴 시간 만료 | 1 | 0 | 0 | 1 | 접속자 | 4~5 | 1 | 정산을 일으키면 아래 정산 행과 같음 |
| 올인 후 런아웃 단계(플랍·턴·리버 공개 타이머, 리버 쪼기 공개) | 단계당 1 | 0 | 0 | 단계당 1 | 단계당 접속자 | 8 | 단계당 1 | 1핸드 런아웃 = 저장 6(5 + 정산 추가 1) |
| **핸드 종료(정산)** | **2** | 0 | **1** | 1 | 접속자 | 10 | 1 | 1차: 정산 핸드 저장(확정) → 전적 DB → 2차: 결과 반영 저장 (`confirmSettlement`) |
| 다음 핸드(타이머) | 1 | 0 | 0 | 1 | 접속자 | 10 | 1 | |
| 연결 끊김 | 1 | 0 | 0 | 1 | 남은 접속자 | 11 | 1 | `roomOperation('disconnect')` → `syncGame` |
| 재접속 `resume` | 2 | 1 | 0 | 1 | 접속자+1 | 19 | 0 | `persist()` + `joined` + `chatPage` + `broadcast` |
| 재접속 `currentRoom`(끊김 포함) | 3 | 1 | 0 | 2 | 2×접속자 | 26 | 1 | 끊김 1 + 복원 2 |
| 칩 초기화 | 1 | 0 | 0 | 1 | 접속자 | 10 | 1 | |
| 방 설정 변경 | 2 | 1 | 0 | 1 | 접속자 | 11 | 0 | 설정 저장 `persist()`(실패 시 되돌림) + `broadcast` |
| 나가기 | 2 | 1 | 0 | 1 | 남은 접속자 | 15 | 0 | `remove`→`syncGame`→`broadcast` 저장 + `leave`의 `persist()` |
| 방 삭제(마지막 멤버 퇴장) | 2 | 1 | 0 | 0 | 0 | – | 0 | `rooms.delete` → `persist()` + `leave`의 `persist()` (6명 연속 퇴장 합계: 저장 12, savedAt만 다름 6) |
| 정상 종료(SIGTERM) | 1 | 1 | 0 | 0 | 0 | 3 | 0 | `lobby.close()` |
| 재시작 복구 | load 1 + 저장 1 | – | 미반영 정산 시 1 | 0 | 0 | – | 0 | `restart_reconcile` → `persist()` (`1712`·`1718`) |
| 방 장애 A등급(타이머, 상태 불변) | 1 | **1** | 0 | 0 | 접속자(브로드캐스트 밖) | 9 | 2 | `roomFailed`: 저장 후 오류 안내 + 스냅샷 전송(`632`) |
| 방 장애 B등급(정지) | **load 1** + 1 | 1 | 0 | 0 | 0 | 6 | 2 | `roomQuarantined`: 마지막 저장본을 찾으려 전체 로비 load + `persist()` |

관찰: 저장 바이트 수는 방의 복기 누적에 따라 커진다(같은 방 1개에서 핸드 시작 6.3KB → 정산 직후 15KB → 여러 핸드 뒤 23KB). 다방 장면에서는 방 수에 비례해 저장 1회 크기가 커진다(측정 결과는 [README](README.md) 5절).

## 5. 저장과 전송이 결합된 이유 (정책·테스트 근거)

- **영속화 전 응답 금지**: `persist()` 주석 "Never acknowledge state that cannot be made durable", decisions R711-R2-01 "사용자에게는 저장 후에만 전송한다". 저장 실패 시 `onFatal`로 서버를 멈추고 전송하지 않는다 → `broadcast()` 안에서 저장을 먼저 하는 구조가 이 보장을 한곳에서 지킨다.
- **정산 확정 시점**: "정산된 핸드를 담은 체크포인트 저장이 성공한 순간"(decisions 2026-12-07 2차 재수정). 전적 DB·일일 결과는 확정 저장 뒤에만 기록하고 다시 저장한다(B안, 두 SQLite 파일은 한 트랜잭션으로 묶지 않음). 그래서 정산 핸드는 저장 2회 + 전적 tx 1회가 필수다.
- **정지 방의 기준 상태**: B등급 정지 방은 "마지막으로 저장된 상태"를 보존한다(R711-R2-01). 현재 구현은 이것을 `store.load()`로 전체 로비 저장본에서 찾는다.
- **A/B 등급 분류**: 방 연산 전후를 `gameState()`(방 체크포인트 직렬화)로 비교한다. 연산 전 직렬화는 매 게임 명령·타이머마다 실행된다.
- 관련 테스트(제품 코드 무변경이라 재실행하지 않음, HEAD에서 통과 기록): `apps/server/test/` FT-BUG-027 관련(`chip-limits`, 정산 원자성·장애 주입·재시작 재반영·정지 방 검사), `docs/verification/7-1-1/codex/r1~r4` 독립 검증 스크립트(`checkpoint_saving`/`checkpoint_saved`/`before_send` 장애 주입 지점).

## 6. 추정과 확인의 구분

| 관계 | 구분 |
| --- | --- |
| 저장 1회 = 로비 전체 직렬화 + fsync 1회(+journal) | 확인(코드 + 측정: 방 수 × 저장 수 = 핸드 복제 수) |
| 저장 중 다른 방의 요청이 대기한다 | 확인(동기 API, 단일 스레드) + 측정(요청 창 분해: 다른 방 저장 시간이 겹침) |
| 저장 비용은 방 수·복기 누적에 비례 | 측정으로 확인(README 5·6절) |
| 운영 Railway 볼륨의 fsync 비용이 로컬과 같다 | **추정 불가·미측정**(운영 접근 금지). 로컬 Windows NVMe 값만 있음 |
| 인증 RPC 지연(운영 매 요청) | 코드 확인, 지연 크기 **미측정**(로컬 가짜 인증) |
