# 7-3-1 FT-BUG-033 — Codex 2차 FAIL 보완 (R2)

2026-12-10 Claude Code. 기준 HEAD `74540cf`. 1차 구현([IMPLEMENTATION.md](IMPLEMENTATION.md))과 R1 보완([R1-FIX.md](R1-FIX.md)) 위에 미커밋으로 보완했다.

상태:
- **FT-BUG-033 IMPLEMENTED 유지**
- **7-3-1 2차 FAIL 보완 완료**
- **Codex 3차 독립 검증 대기**
- 커밋·push·배포 없음

범위는 2차 검증의 P1 두 건이다. 둘 다 상태 수명 문제다. P2 입력 검증과 방 나가기 정책은 2차에서 통과했으므로 바꾸지 않았다.

## 0. Codex 2차 자료 (원본 보존)

- 원본: Codex 작업 폴더 `ft-bug-033-r2/`(REPORT.md sha256 `7d731099…`). 읽기만 했다.
- 저장소 사본:
  - [codex-r2/REPORT.md](codex-r2/REPORT.md): sha256이 원본과 같다.
  - `codex-r2/evidence/`: 독립 테스트, 실패 로그, Chrome 결과와 화면, 매니페스트 대조, 무결성 결과, 전후 상태·diff·해시. 로컬 사용자 경로만 `<codex-review>`·`<repo>`·`<home>`으로 치환했다.
- `codex-r2/rerun/independent.adapted.test.ts`: 원본에서 import 경로만 바꾼 사본이다(README.txt).
- 1차·2차 FAIL 기록(`codex-r1/`, `codex-r2/`)과 이전 실행 결과(`results/after-fix/`, `results/after-r1/`)는 그대로 두었다. 이번 실행 결과는 `results/after-r2/`에 따로 저장했다.

## 1. P1-01 — 최신 기기의 퇴장이 인계 보호 기록을 없앰

### 원인

R1의 보호 기준 `member.loginSince`는 방 멤버에 붙어 있었다.

멤버가 제거되면 기록도 사라진다. 제거 경로는 정상 퇴장(`leave`→`remove`), 3분 보호 만료, 다른 방 입장으로 인한 퇴출이다. 그래서 그 뒤에 도착한 이전 요청의 늦은 성공 응답을 판별할 근거가 없었다.

Codex 장면:
1. A의 확인이 대기 중이다.
2. B가 인계받는다.
3. B가 퇴장한다.
4. A가 늦게 성공한다.
5. A가 `joined`를 받는다.

### 수정 (`apps/server/src/lobby.ts`)

**계정별 인계 기록을 멤버 수명에서 분리했다.**
- `loginChanges: Map<accountId, {loginId, order}[]>`(`:406`)
- 대기 중인 확인 번호 집합 `authPending: Set<number>`(`:398`)

**기록 생성 (`noteLogin`, `:408`).** 어떤 로그인이 계정의 멤버십을 갖게 되는 순간이다.
- 새 멤버 생성(`:1654`), takeover(`:976`).
- 그 순간 대기 중인 확인이 하나라도 있으면 `{loginId, order}`를 남긴다.
- 대기 중인 확인이 없으면 남기지 않는다. 이후 모든 확인은 이 순간보다 늦게 시작하므로 기록이 의미가 없다.

**판정 (`supersededLogin`, `:416`).**
- 응답이 도착한 시점(`finally`, `:1305`)에 판정한다.
- 이 요청의 확인이 시작된 뒤(`order > authOrder`) **다른 `loginId`**가 이 계정의 멤버십을 가진 적이 있으면 superseded로 판정한다.
- 그 멤버십이 지금 남아 있는지는 보지 않는다. 퇴장·끊김·만료로 사라진 뒤에도 판정이 유지된다.
- 판정 뒤 대기 번호를 제거하고 정리한다. 입장 처리 직전(`:1556`)에 이 판정으로 4003을 보낸다. 응답 이후 입장 처리까지는 `await`가 없어 그 사이에 상태가 바뀌지 않는다.

**정리 (`pruneLogins`, `:420`).**
- 각 확인이 끝날 때 기록을 정리한다. 끝나는 경우는 성공, 거절, 판단 불가, RPC 자체 4초 timeout이다.
- 대기 중인 가장 오래된 확인보다 먼저 생긴 기록은 지운다. 그런 기록은 어떤 대기 확인에도 걸릴 수 없기 때문이다.
- 대기 확인이 모두 끝나면 기록은 0개가 된다.

**서버 종료.** `stop()`에서 모두 지운다(`:1737`). 종료 뒤에는 어떤 요청도 처리되지 않는다.

**관측.** `lobby.stats()`에 개수만 추가했다(`authPending`, `loginChanges`, `:1819`). 계정·로그인 식별자는 없다. 기존 60초 `server_stats` 로그에도 이 개수가 찍힌다.

R1의 `member.loginSince` 필드와 멤버 기반 검사는 제거했다. 새 기록이 그 경우를 모두 포함한다.

### 의미와 한계

- 카운터는 **서버가 관찰한 순서**다. 비교 대상은 RPC 확인 시작과 서버에서 인계가 확정된 순간이다. 실제 Supabase 로그인 최신성을 증명하지 않는다.
- 정말 더 새로운 세션도 확인 중에 다른 세션이 먼저 인계하면 첫 요청이 4003으로 끝날 수 있다. Codex 2차도 이 한계를 확인했다. 사용자 재시도는 새 번호로 시작해 정상 처리된다.
- 인계 이후에 시작한 확인은 막지 않는다. 일괄 거절은 없다. 다음 요청은 모두 정상 처리된다(테스트 §5):
  - 새 기기 접속
  - B 본인의 재입장
  - 같은 세션 재접속
  - 다른 계정
- 같은 `loginId`(같은 세션)는 걸리지 않는다. 기존 4001 대체 규칙 그대로다.

## 2. P1-02 — 서버 복귀 확인 전 재시도가 갱신 제한을 초기화

### 원인

R1의 `reauthLive()`는 토큰 갱신 중(`'refreshing'`)에만 참이었다.

갱신이 끝나면 상태가 `'used'`로 바뀐다. 그러면 currentRoom 서버 확인이 진행 중이어도, 명시적 재시도(`refresh()`)가 `reauth='idle'`로 되돌리고 새 회차를 시작했다. 그 상태에서 서버가 거절하면 같은 미완료 복구에서 refreshSession이 두 번째로 실행됐다.

### 수정 (`apps/mobile/src/services/RoomClient.ts`)

**토큰 갱신 완료와 복구 회차 종료를 분리했다.** `reauth: 'idle' | 'refreshing' | 'rejoining'`(`:374`).
- `'refreshing'`: refreshSession을 실행 중이다.
- `'rejoining'`(`:779`): 갱신을 이미 썼다. 새 소켓, currentRoom, 서버 재인증을 거쳐 `joined`를 기다린다.
- `canReauthenticate()`는 `'idle'`일 때만 참이다. 그래서 같은 회차의 두 번째 4004·AUTH_REQUIRED는 refreshSession 없이 종료된다(기존 실패 문구와 상태).

**회차 종료는 한곳에서 처리한다.** 기존 outage 종료 `endOutage()`(`:152`)가 `endReauth()`를 호출한다. 이 경로는 이미 모든 종료 결과에서 호출되고 있었다:
- `recovered`(joined)
- `cancelled`(cancel)
- `disposed`(로그아웃·계정 변경·unmount)
- `left`
- `no_room`
- `account_replaced`(4003), `session_replaced`(4001)
- `auth_required`(복구 실패·서버 거절)
- `gave_up`(5분 재시도 창 만료)
- `connect_failed`
- `rejected`(그 밖의 종료 오류)

`noRoom`도 기존 `disconnect('no_room')`을 거치므로 명시적인 종료 전이다. 그 밖의 경로에서는 회차가 끝나지 않는다. 특히 다음 경우에도 회차가 유지된다:
- 갱신 완료
- 전송 끊김(`connectionLost`)
- join timeout
- AUTH_UNAVAILABLE 재시도

**재시도 (`refresh()`, `:350`).**
- `'refreshing'` 중: 진행 중 작업을 그대로 재사용한다(R1과 같다).
- `'rejoining'` 중: 기존 수동 재연결 동작을 그대로 수행한다(reconnecting이면 진행 중 시도 유지). 회차와 1회 한도는 유지한다.
- 재시도 버튼을 무효화하지 않는다. 기존 수동 재연결은 그대로다.

**새 회차.** 정상 복구(joined) 뒤의 독립 4004는 새 회차다. refreshSession을 한 번 더 할 수 있다. 명시적 종료(취소·실패) 뒤 사용자 재시도에서 다시 거절되는 경우도 새 회차다.

### 방 나가기 정책 (변경 없음)

인증 복구 중 나가기는 다음과 같이 동작한다. 신규 UI와 문구는 없다.
1. 기존 안내를 표시한다.
2. 복구를 취소하지 않는다.
3. 미연결 상태에서는 leave를 보내지 않는다.
4. 복구 뒤 사용자가 다시 누르면 서버 확인 후 퇴장한다.

회귀 확인: §5 client-episode의 "leave during currentRoom pending" 테스트, R1 client-retry 2건, 실제 Chrome(§6).

## 3. 상태 수명 정리

### 서버 (계정 인계 기록)

| 전이 | 유지 | 생성·삭제 |
|---|---|---|
| 인증 시작 | — | `authOrder = ++loginOrder`, `authPending`에 추가(authorize가 있을 때) |
| 인계 확정(takeover)·새 멤버 생성 | 기존 기록 | `noteLogin`: 대기 확인이 있으면 `{loginId, order}` 추가 |
| 멤버 연결(같은 세션 복귀) | 기록 | 없음(같은 `loginId`는 기록 대상 아님) |
| 멤버 연결 종료(끊김·4004 거절) | 기록, 멤버(3분 보호) | 없음 |
| 멤버 제거(퇴장·만료·퇴출) | **기록 유지** | 멤버만 제거 |
| 대기 인증 완료(성공·거절·판단 불가·RPC timeout) | 남은 대기 확인이 필요로 하는 기록 | 판정 → `authPending`에서 제거 → `pruneLogins` |
| 소켓 종료(대기 중) | 대기 확인과 기록 | 없음. 확인이 끝날 때 정리한다 |
| 인계 보호 기록 정리 | — | 가장 오래된 대기 확인보다 먼저 생긴 기록 삭제. 대기 0이면 전부 삭제 |
| 서버 종료 | — | `loginChanges.clear()` |

수명 상한:
- 기록 하나는 "그보다 먼저 시작해 아직 대기 중인 확인"이 있는 동안만 산다.
- 확인은 RPC 자체 timeout(`AbortSignal.timeout(4000)`, `accountSession.ts`)으로 반드시 끝난다.
- 소켓당 동시 확인은 1개다(요청 순차 처리). 연결 상한은 240이다.
- 임의 TTL은 쓰지 않는다. 기존 RPC timeout이 상한을 만든다.

### 클라이언트 (인증 복구 회차)

| 전이 | `reauth` | 회차 번호 | 유지 | 초기화 |
|---|---|---|---|---|
| 정상 연결 | `idle` | n | — | — |
| 인증 복구 시작(4004·AUTH_REQUIRED, `idle`일 때) | `refreshing` | n+1 | 좌석(서버 보호) | 소켓·대기 명령(재전송 없음) |
| 갱신 진행 중 재시도·나가기 | `refreshing` | n+1 | 진행 중 갱신 | 없음 |
| 갱신 완료 | `rejoining` | n+1 | 회차·1회 한도 | 갱신 타이머 |
| 서버 복귀 대기(새 소켓, currentRoom, 재인증) 중 재시도 | `rejoining` | n+1 | 회차 | 없음(기존 수동 재연결) |
| 전송 끊김·join timeout·AUTH_UNAVAILABLE | `rejoining` | n+1 | 회차 | 소켓(자동 재연결) |
| 복구 성공(joined) | `idle` | n+2 | 방·좌석 | outage |
| 복구 실패(갱신 실패·서버 재거절) | `idle` | n+2 | 서버 좌석 보호 | 로컬 방 상태(기존 실패 화면) |
| 명시적 취소·dispose(로그아웃·계정 변경)·4003·4001·no room·gave up | `idle` | n+2 | — | 늦은 갱신·응답 무시(회차·generation 불일치) |
| 종료 뒤 새 독립 4004 | `refreshing` | n+3 | — | 새 회차, 갱신 1회 |

## 4. Codex 2차 원본 실패 장면 — 수정 후

| 장면 | 수정 전 (Codex) | 수정 후 |
|---|---|---|
| B 인계 → 정상 퇴장 → A 늦은 성공 | A `joined` | **4003**, 멤버 미부활, broadcast 0 |
| 갱신 완료 → currentRoom 대기 중 재시도 → 서버 거절 | refreshSession 2회 | **1회**, 기존 실패 상태로 종료 |

원본 `independent.test.ts`(경로만 바꾼 사본): **2/2 통과**(`results/after-r2/logs/codex-r2-rerun.txt`).


## 5. 신규 경계 검사

**`apps/server/test/auth-handover-lifetime.test.ts` (11, P1-01).** 모든 경쟁은 RPC 시작을 확인한 뒤 응답을 보류해 만든다(`SupabaseFake.gate`).

| 장면 | 확인한 것 |
|---|---|
| Codex 장면: B 인계 → 정상 퇴장 → A 늦은 성공 | 4003. 멤버 미부활. A는 joined·room 0. 관찰자 broadcast 0. 대기 중 기록 1개, 종료 후 0개 |
| B 인계 → 연결 종료(좌석 보호 중) | 4003. 좌석·칩·방장·보호 마감 시각 불변 |
| B 인계 → 좌석 보호 만료(멤버 제거) | 4003. 멤버 없음 유지 |
| B 퇴장 → B 본인 정상 재입장 → A 늦은 응답 → 새 기기 인계 | B 재입장: 같은 player id, ledger 칩 반환. A: 4003. 새 기기: 정상 인계(B는 4003) |
| B 퇴장 뒤, A 대기 중 새 기기 입장 | 새 기기 정상 입장(칩 반환). A: 4003. 일괄 거절 없음 |
| A→B→C 연속 인계, C 퇴장 | A와 B의 대기 확인 모두 4003. 기록 2개 → 0개 |
| 이전 요청 3개 대기(A join, A currentRoom, 다른 이전 로그인), 응답 순서 3가지 | 각각 거절(ok → 4003, 401 → 4004). 마지막 확인이 끝날 때까지 기록 유지, 이후 0개 |
| 정리: 대기 확인 없음 / 소켓 종료 후 판단 불가 응답 / 응답 없음(RPC 4초 timeout) / 서버 종료 | 기록 0 / 소켓이 닫혀도 확인이 끝날 때까지 유지 후 0 / timeout 뒤 0 / `close()` 즉시 0 |
| 같은 세션 재접속, 다른 계정의 다른 방 생성 | 4001 대체 정상. 다른 계정 정상 생성 |

**`apps/server/test/auth-client-episode.test.ts` (29, P1-02).** 실제 lobby와 실제 RoomClient를 쓴다. 각 구간은 관찰한 사건에서 진입한다:
- refresh 프로미스 확정 직전·직후(RoomClient 처리 직후에는 새 소켓이 CONNECTING임을 단언)
- RPC 시작
- 응답 전달

| 장면 | 확인한 것 |
|---|---|
| Codex 2차 원본 장면 | 갱신 1회, 기존 실패 문구로 종료 |
| 5구간 × 재시도 1·5회 × 서버 ok·401 (20개): 갱신 중, 갱신 확정 직전, 갱신 처리 직후(새 소켓 연결 대기), currentRoom 대기, 응답 전달 직후(joined 직전) | 재시도 중 회차 번호·단계 유지. ok → 같은 좌석 복귀. 401 → 기존 실패 문구, 재연결 0, 서버 좌석 보호 유지. 모든 경우 refreshSession 1회, `client_reauth_started` 1회, 종료 후 회차 n+1·`idle` |
| joined 직후 재시도 ×5 | connected 유지, 갱신 없음, 새 회차 없음 |
| 정상 복구 후 새 독립 4004 (두 번) | 회차 +2. 각각 갱신 1회(누적 2, 3) |
| currentRoom 대기 중 cancel·dispose | 회차 즉시 종료. 이전 소켓의 늦은 응답 무영향. 재연결 0. cancel 뒤 명시적 재시도는 정상 복구(이전 소켓이 대체하지 않음) |
| cancel → 재시도 → 새 거절 | 새 회차에서 갱신 1회 |
| 로그아웃·계정 변경(dispose) 중 서버 거절 | 재연결 0, 갱신 1회 |
| 서버 대기 중 다른 기기 인계 | 4003 "다른 기기" 문구, 회차 종료, 갱신 1회 |
| currentRoom 대기 중 나가기 | 기존 안내, leave 미전송, 복구 계속, 이후 나가기는 서버 확인 |

## 6. 실제 Chrome (로컬 headless Chrome, 실제 App 번들)

`node docs/verification/7-3-1/scripts/app-auth-retry-leave.cjs after-r2`: **2/2 PASS**(`results/after-r2/app-retry-leave.json`, 화면 2장).

| 버튼 | 결과 |
|---|---|
| 대기실 "연결 재시도"(갱신 중) | 4,029ms 후 connected, 같은 플레이어, 갱신 1회, 좌석 1·칩 1000 |
| 게임 "나가기"(갱신 중) | 기존 안내 문구, 4,020ms 후 connected(멤버 유지, 갱신 1회). 다시 누르면 서버 확인 후 퇴장, 상대 목록에서 사라짐 |

이 스크립트의 출력 폴더는 이제 인자로 받는다(기본값은 이전과 같은 `after-r1`). 그래서 이번 실행은 R1 결과를 덮어쓰지 않았다. 기존 `app-auth-recovery.cjs`는 `after-fix/`를 덮어쓰므로 이번에는 실행하지 않았다. 해당 경로는 서버·모바일 테스트와 정책 27장면이 포함한다.

## 7. 실행 결과 (모두 로컬, 로그 `results/after-r2/logs/`)

| 명령 | 결과 |
|---|---|
| `npm run typecheck` | 통과 |
| `npm test` (서버) | **675/675** (R1 635 + 신규 40) |
| `npm run test --workspace=@boardgame/mobile` | 225/225 |
| `node --test docs/verification/7-3-1/codex-r2/rerun/independent.adapted.test.ts` | **2/2** (Codex 2차 실패 2건) |
| `node --test docs/verification/7-3-1/scripts/auth-failure-after.test.ts` | 27/27 |
| `node --test docs/verification/7-3-1/codex-r1/rerun/*.test.ts …/*.cjs` | 24/26. R1과 같은 원본 2건(auto-race 대기 조건, leave 상태 전용 단언)만 실패. 사유는 [R1-FIX.md](R1-FIX.md) §5에 있고 Codex 2차도 같은 판단이다. 같은 실행에 포함된 기대 조건 수정 사본(`*.adapted.test.ts`) 2/2 통과 |
| 집중 회귀 21파일(정산·quarantine·좌석·rebuy·heartbeat·friend stats·진단·인증 전체) | 277/277 |
| `test/deep/process-restart.test.ts` | 8/8 |
| 실제 Chrome 재시도·나가기 | 2/2 |
| export:web · check-web-release · checkPages · export:mobile · `git diff --check` | 통과 |

**결함 주입** (`scripts/r2-mutations.cjs`). 저장소 밖 격리 사본에서만 실행했다. 작업본은 건드리지 않았다. 결과: `logs/mutations-r2.json`.

| 주입 결함 | 결과 |
|---|---|
| 멤버 제거 시 인계 보호 기록 삭제(`remove()`에서 `loginChanges.delete`) | **검출**. 7건 실패(Codex 2차 원본, Codex 장면, 보호 만료, 연속 인계, 다중 대기 3) |
| 서버 복귀 확인 전에 복구 회차 초기화(갱신 완료 시 `endReauth`) | **검출**. 15건 실패(Codex 2차 원본, Codex 장면, 401 구간 전체, 다른 기기 인계 등) |

주입 뒤 사본의 두 파일 sha256이 작업본과 같다(복구 확인).

1,184 진단 분류 전수 검사와 이전 전체 결함 주입은 반복하지 않았다. 관련 코드(진단 분류·`accountSession.ts`·shared)가 R1 이후 바뀌지 않았기 때문이다.

## 8. 파일 해시와 증거

- 테스트 대상 29파일(제품·테스트·스크립트) sha256: `results/after-r2/logs/manifest-before-run.sha256`(목록 `manifest-files.txt`).
  - 모든 실행 전에 기록했다.
  - 모든 실행 뒤 다시 대조했다: **29/29 일치**.
- 원시 로그는 실행별로 `results/after-r2/logs/`에 있다. 로컬 사용자 경로는 `<repo>`·`<home>`으로 치환했다.
- 토큰·이메일·JWT 원문은 없다(검색으로 확인).
- 1차·R1 결과(`results/after-fix/`, `results/after-r1/`)와 Codex 원본 폴더는 변경하지 않았다.
- `codex-r2/REPORT.md` sha256 `7d731099…`는 원본과 같다.
- 제외: 격리 사본, node_modules, 임시 DB, 개인정보.

## 9. Codex 3차 재현 안내

```
npm run typecheck && npm test && npm run test --workspace=@boardgame/mobile
node --test apps/server/test/auth-handover-lifetime.test.ts apps/server/test/auth-client-episode.test.ts
node --test docs/verification/7-3-1/codex-r2/rerun/independent.adapted.test.ts
node docs/verification/7-3-1/scripts/app-auth-retry-leave.cjs <run-folder>
node docs/verification/7-3-1/scripts/r2-mutations.cjs <isolated-copy-root> [codex-test-in-copy]
```

검수 요청 지점:
1. 인계 기록 정리 시점. 기록이 "그보다 먼저 시작해 아직 대기 중인 확인"이 있는 동안만 살아 있는가? 응답 도착(`finally`)에서의 판정과 정리 순서는 맞는가?
2. `noteLogin`이 대기 확인이 없을 때 기록하지 않는 판단.
3. 클라이언트 회차 종료를 `endOutage`에 묶었을 때 빠진 종료 경로가 있는가?
4. `rejoining` 중 재시도가 기존 수동 재연결과 같게 동작하는가?

## 10. 변경 파일 (R2)

- `apps/server/src/lobby.ts`:
  - 인계 기록·대기 확인 집합·정리
  - R1 `loginSince` 제거
  - `stats()` 개수 2개 추가
- `apps/mobile/src/services/RoomClient.ts`:
  - `rejoining` 단계
  - `endReauth`
  - `endOutage` 연동
  - `refresh`·`canReauthenticate`·`reauthenticate` 수정
- 신규 테스트: `apps/server/test/auth-handover-lifetime.test.ts`, `apps/server/test/auth-client-episode.test.ts`
- 스크립트:
  - `docs/verification/7-3-1/scripts/app-auth-retry-leave.cjs`: 출력 폴더 인자
  - `scripts/r2-mutations.cjs`: 신규
- 문서: 이 파일, `codex-r2/`, `results/after-r2/`, 체크리스트, PROJECT_STATUS, HANDOFF, decisions, testing

## 11. 남은 위험 (7-3-2 출시 전 필수 해결 조건으로 유지)

- **수동 연결의 게임 데이터 수신.** heartbeat를 보내지 않는 연결은 세션이 끝난 뒤에도 방 데이터를 받는다. heartbeat는 보안 유효기간이 아니다.
- **서버 주도 인증 유효기간 부재.** 서버가 일정 시간마다 인증을 다시 확인하지 않는다.
- **일시 장애 분류에 따른 연결 유지 범위 확대.** 400·403·408·일부 형식 오류도 판단 불가로 분류되어 연결이 유지된다.
- **인계 판정의 한계.** 서버 순서 기준이다. 실제로 더 새로운 세션도 경쟁 창에 걸리면 첫 요청이 4003으로 끝날 수 있다. 재시도하면 통과한다.
- **미검증 범위.** 실제 Supabase(토큰 갱신·세션 종료), 실제 네트워크, 실기기·설치형 PWA, 실제 다중 기기 로그인, 운영은 검증하지 않았다.
- **이번에 하지 않은 것.** 인증 캐시, TTL, 전체 인증 정책은 구현하지 않았다. FT-BUG-032는 미해결이다. 7-3-2는 착수하지 않았다.
