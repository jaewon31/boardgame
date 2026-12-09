# 7-2-5 상태 복제·정산 호출 경로와 FT-BUG-027 안전성 제약

기준 HEAD `6f0adbc`. 코드 위치는 `apps/server/src` 기준이다. "확인"은 코드를 읽어 확인한 것이고, "실측"은 이번 측정의 trace에서 순서와 횟수를 관찰한 것이다(측정 도구 `scripts/measure-settlement.cjs`). 7-2-4의 [call-paths.md](../7-2-4/call-paths.md)와 [ft-bug-027-constraints.md](../7-2-4/ft-bug-027-constraints.md)를 전제로 하며, 여기서는 정산에 특유한 부분만 다룬다.

## 1. 게임 명령 1건의 실제 순서 (확인 + 실측)

| # | 구간 | 위치 | 하는 일 | FT-BUG-027에서의 역할 |
| --- | --- | --- | --- | --- |
| 1 | 명령 수신 | `lobby.ts` message 처리 → `authorize`(비동기) → `parseClientMessage`(JSON.parse) | 프레임 해석·인증 | – |
| 2 | **변경 전 gameState** | `roomOperation` 649 → `gameState` 636 = `JSON.stringify([roomCheckpoint(room), settledHandId])` | 방 1개 checkpoint를 만들고(진행 핸드는 `hand.checkpoint()` = `structuredClone`) 문자열로 보관 | 실패 시 A(불변)/B(변경) 분류의 기준. 문자열은 성공 시 버려진다 |
| 3 | 명령 실행 | `hand.act` → `atomic` 428 | ① `structuredClone({...this})` 핸드 전체 스냅샷 ② `chipTotal()` ③ 실행 ④ `chipTotal()` 재계산 + 모든 stack/roundBet/totalBet의 안전 정수·음수 검사 | 실패하면 스냅샷으로 되돌림(롤백). 되돌리기 실패 시 `HandIntegrityError` → B |
| 3a | 정산 계산(핸드 종료 액션만) | `finish` 371 (atomic 안) | `potStructure`(초과 베팅 환불·메인/사이드 팟), `evaluate`(쇼다운), 분할·잔여 칩 분배, 결과 불변식 5종(팟=지급, 환불+팟=베팅, 전후 칩 합 동일, 모든 금액 안전 정수·비음수, 팟마다 승자) 검사 후 대입만으로 확정 | "완료됐지만 미지급" 상태를 만들지 않는다 |
| 4 | 칩 반영 | `syncGame` 818–826 | 핸드 stack → 멤버 stack 복사, 정산이면 `settledHandId`·다음 판 시각 설정(`hand_settled`) | – |
| 5 | 복기 저장(정산만) | 835–842 `saveReview` → `reviewFor('')`(viewFor + `structuredClone(reviewEvents)`) | 방의 보관 복기 10건 갱신 | – |
| 6 | 정산 후 처리 | `settleStanding`·`applyRebuys`·`auditChips`(정산만, Number 합계 `roomChips`)·`scheduleNextHand` | 칩 감사는 기록만 하고 상태를 바꾸지 않는다 | 칩 생성·소실 탐지(로그) |
| 7 | **1차 checkpoint** | `broadcast` 544 → `confirmSettlement` 796 → `persist` | 로비 전체 저장(7-2-4 측정 대상) | 이 저장이 정산 확정 시점 |
| 8 | 결과 구성(정산만) | `recordResult` 747–755 | 참가자별 `netChips = stack − 시작 stack`, `won`은 `viewFor('')`(참가자마다 1회), `dailyWith`: 오늘 결과를 **사본**에 BigInt로 정확히 누적 | 실패해도 방은 저장 상태 그대로(결과 미반영 상태로 남음) |
| 9 | **전적 트랜잭션** | `recordHand` → `FriendStatsStore.record` (`BEGIN IMMEDIATE`, `synchronous=FULL`) | `recorded_hands`에 hand id를 넣고 계정별 결과 삽입. 이미 있으면 저장된 행과 비교해 같으면 통과, 다르면 `STATS_CONFLICT` | 멱등: 같은 결과 재기록은 무변경, 다른 결과는 방 정지(B) |
| 10 | 결과 확정 대입 | 763–764 | `room.daily`, `room.scoredHandId` 두 대입(예외 없음) | 1차 저장과 2차 저장 사이 장애 시 "결과 미반영(owed)"으로 남아 재시도된다 |
| 11 | **2차 checkpoint** | `confirmSettlement` 802 | 로비 전체 저장 | 오늘 결과·`scoredHandId`의 영속화 |
| 12 | 결과 전송 | `broadcast` 545–548 | 수신자별 `snapshot` → `JSON.stringify` → `ws.send` | 저장 성공 후에만 전송 |
| 13 | 예외 처리 | `roomOperation` 652–659 | 실패 시 gameState를 다시 만들어 2의 문자열과 비교: 같으면 A(`roomFailed`: 저장 1회·오류 안내), 다르면 B(`roomQuarantined`: 저장소에서 마지막 저장본 `load` → 그 상태로 정지·저장) | 마지막 정상 상태 보존 |

실측 순서(정산 액션 trace의 hook 시각): `gameState → act(atomic 스냅샷 → finish) → hand_settled → review_saved → checkpoint_saving(1) → daily_row×참가자 → daily_computed → before_stats → stats_recorded → before_commit → checkpoint_saving(2) → before_send → room 송신`. 순서는 코드로 확인했고, 실측은 정산 작업 전부(5장면 × 2표본 320건)가 저장 2회·전적 tx 1회·복기 clone 1회였으며 일반 액션은 저장 1회였다는 횟수다. 구간 시간은 이 hook 시각의 차이로 계산했다.

추정과 구분: `atomic`의 실패 롤백, `roomOperation`의 비교·B 분류, 재시작 재조정(1712)은 이번 측정에서 실행되지 않았다(장애 주입 없음). 7-1-1·7-2-4 census에서 확인된 경로를 코드로 다시 읽었을 뿐이다.

## 2. 두 DB의 순서와 멱등 경계 (확인)

- 순서: **checkpoint(정산 확정) → 전적 DB commit → checkpoint(결과 반영 표시)**. 전적 DB는 항상 "이미 저장된 정산"만 가리킨다. 반대 순서면 checkpoint가 되돌릴 수 있는 정산을 전적이 참조하게 된다(R711-R2-01).
- 경계 1(1차 저장 후 ~ 전적 commit 전 장애): 재시작 시 `scoredHandId ≠ hand.id` → `restart_reconcile`가 저장된 핸드에서 같은 결과를 다시 계산해 기록.
- 경계 2(전적 commit 후 ~ 2차 저장 전 장애): 재시작 시 다시 기록 → `recorded_hands` 충돌 → 저장 행과 동일하므로 무변경 통과(멱등). 오늘 결과도 저장된 핸드에서 다시 계산되므로 중복 가산 없음.
- 결과가 다르면 `STATS_CONFLICT` → 방 정지. 조용히 무시하지 않는다.
- 재입장(1490)·재시작(1712) 경로도 같은 `confirmSettlement`/`recordResult`를 `roomOperation` 안에서 호출한다.

## 3. 상태 복제·직렬화의 종류 (확인 + 실측 횟수)

| 복제·직렬화 | 위치 | 횟수(실측) | 크기(실측, 아래 SUMMARY) | 성격 |
| --- | --- | --- | --- | --- |
| gameState용 `hand.checkpoint()` clone + 방 1개 `JSON.stringify` | `roomOperation` 649 | 명령·타이머 작업당 1회(진행 핸드가 있을 때 clone) | 방 1개, 복기 수에 비례 | **FT-BUG-027 추가 비용**(A/B 분류) |
| `atomic` 스냅샷 `structuredClone({...this})` | hand.ts 436 | 핸드 변경 작업당 1회(중첩 없음) | 핸드 1개(덱·좌석·현재 핸드 복기 이벤트) | **FT-BUG-027 추가 비용**(롤백) |
| `chipTotal()` ×2 + 금액 검사 | hand.ts 436·440 | 핸드 변경 작업당 2회 | – | **FT-BUG-027 추가 비용**(무결성) |
| 결과 불변식 5종 | `finish` 393–401 | 정산당 1회 | – | **FT-BUG-027 추가 비용** |
| 저장용 `hand.checkpoint()` clone | `checkpoint()` → `roomCheckpoint` | 저장당 **방 수만큼** | 방마다 | 기존 구조(로비 전체 저장, 7-2-4) |
| 저장 `JSON.stringify` | `SqliteStateStore.save` | 저장당 1회 | 로비 전체 | 기존 구조 |
| 2차 저장 | `confirmSettlement` 802 | 정산당 1회 | 로비 전체 | **FT-BUG-027 추가 비용**(정산 원자성) |
| 복기 `reviewFor('')`(viewFor + reviewEvents clone) | `saveReview` | 정산당 1회 | – | 기존 기능(복기) |
| 결과용 `viewFor('')` | `recordResult` 749(참가자마다), `dailyWith` 771 | 정산당 참가자 수 + 1 | – | 7-1-1 이후 구현 형태(결과는 같은 값을 반복 계산) |
| 오늘 결과 BigInt 누적 | `dailyWith` 780–782 | 정산당 참가자 수 | – | **FT-BUG-027 추가 비용**(R711-03 정확 합산) |
| 수신자별 `snapshot` + `JSON.stringify` | `broadcast` 548 | 브로드캐스트당 수신자 수 | 방 1개 화면 상태 | 기존 구조 |
| `JSON.parse(before)` | `roomOperation` 657 | **실패 후 B 분류 때만** | – | 정상 경로 비용 없음 |

Map/Set 변환(`revealed`·`shown`·`visible` → 배열·객체)은 `hand.checkpoint()` 인자 구성에 포함돼 위 clone 시간에 들어간다. 칩 합산·무결성 검사는 **모두 Number**다(`MAX_TABLE_CHIPS` = 1e11 ≪ `Number.MAX_SAFE_INTEGER`, 덧셈 결과가 항상 정확하도록 한도를 둔 설계). BigInt는 정산 경로에서 `dailyWith`의 오늘 결과 누적에만 쓰이고, 그 밖에는 친구 전적 조회(`FriendStatsStore.compare`, 정산 경로 아님)에서만 쓰인다.

## 4. 바꾸면 안 되는 것 (이번 지시 · FT-BUG-027)

- BigInt 정확 합산 제거·Number 대체, 변경 전후 gameState 비교 제거, A/B 분류 근거 제거, 롤백 스냅샷 생략.
- checkpoint 횟수·순서, 정산 트랜잭션 원자성, 영속화 전 전송, quarantine 약화, 멱등 저장 정책.
- 같은 데이터를 여러 번 직렬화하더라도 목적이 다르다: gameState(실패 분류용 방 1개, 작업 **전** 상태), 저장(로비 전체, 작업 **후** 상태), 브로드캐스트(수신자별 화면). 시점과 범위가 달라 서로 대체할 수 없다.

## 5. 이론상 바꿀 수 있는 곳 (구현하지 않음)

- 저장 결과 바이트가 같고 실패 경로·순서에 영향이 없는 내부 계산만: 예) `recordResult`의 참가자별 `viewFor('')` 반복을 1회로 줄이기, `finish`의 `payouts.find` 반복. 측정상 비용이 극히 작다(README 9절).
