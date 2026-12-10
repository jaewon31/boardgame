# 7-3-1 FT-BUG-033 — Codex 1차 FAIL 보완 (R1)

2026-12-10 Claude Code. 기준 HEAD `74540cf`, 1차 구현([IMPLEMENTATION.md](IMPLEMENTATION.md)) 위의 미커밋 보완. 상태: **FT-BUG-033 IMPLEMENTED 유지 · 7-3-1 1차 FAIL 보완 완료 · Codex 2차 독립 검증 대기.** 커밋·push·배포 없음. 범위: P1-01, P1-02, P2-01과 수동 수신 위험 기록 정정. 그 밖의 제품 변경 없음.

## 0. Codex 1차 자료 (원본 보존)

- 원본: Codex 작업 폴더 `ft-bug-033-review/`(REPORT.md sha256 `0789b4d7…`). 읽기만 했다(수정 없음).
- 저장소 사본: [codex-r1/REPORT.md](codex-r1/REPORT.md)(sha256 동일), `codex-r1/evidence/`(실패 로그·Chrome 결과·화면·결함 주입 기록 그대로. 로컬 사용자 경로만 `<codex-review>`·`<home>`·`<repo>`로 치환), `codex-r1/tests/`(Codex 독립 테스트 원본), `mutations.cjs`, `build-app-probe.cjs`. 전체 격리 사본(`copy/`)과 node_modules는 제외.
- `codex-r1/rerun/`: 원본 테스트를 작업본에 실행하기 위한 사본. import 경로만 바꿨다(README.txt). 아래 2건은 `*.adapted.test.ts`로 따로 두었다(원본은 그대로 실행).

## 1. P1-01 — 이전 기기의 늦은 자동 복구가 최신 기기를 종료

**원인.**
- 인증 응답 뒤 소유권 검사(`membership.member.socket !== socket`)는 이미 멤버인 소켓만 보호한다.
- 4004 이후 복구 소켓은 아직 비멤버다. 그래서 늦게 도착한 성공 응답이 takeover 반복문(`lobby.ts`의 같은 계정·다른 `loginId` 탐색)에 들어갔다. 그 결과 최신 로그인 B에게서 멤버십을 되찾고, B는 4003으로 종료됐다.
- 서버의 비멤버 인계 경쟁은 HEAD에도 있었다. FT-BUG-033의 자동 복구가 이 경로를 사용자 개입 없이 여는 트리거가 됐다.

**신뢰할 수 있는 인계 정보 조사.**
- `current_account_session`(005)은 계정 UUID만 돌려준다. 세션 생성 순서나 버전은 돌려주지 않는다.
- JWT claim(`iat`, `session_id`)은 RPC가 검증하지만, 같은 세션의 갱신 토큰은 `iat`이 더 새로울 수 있다. 그래서 로그인 순서로 쓸 수 없다.
- 새 migration은 금지 범위다.
- 따라서 **서버 자신이 관찰한 순서**만 쓴다. 클라이언트 값도, 응답 도착 순서도 쓰지 않는다.

**수정** (`apps/server/src/lobby.ts`):
- 서버 내부 단조 증가 카운터 `loginOrder`(`:399`)를 둔다.
- 인증이 필요한 모든 요청은 **인증 확인을 시작하기 전에** 번호(`authOrder`, `:1259`)를 받는다.
- 멤버의 로그인이 바뀌는 순간에도 같은 카운터에서 번호(`member.loginSince`, `:34`)를 받는다. 해당 순간은 입장으로 멤버 생성(`:1615`)과 takeover(`:948`)다.
- 입장·복귀 요청 처리 직전(`:1517`)에 같은 계정의 멤버를 확인한다. 그 멤버가 **다른 `loginId`**를 가졌고 `loginSince > authOrder`이면 이 요청을 적용하지 않는다. 즉 이 요청의 확인이 시작된 뒤에 다른 로그인이 멤버십을 가져간 경우다.
  - 오래된 요청은 진단 `ws_auth_superseded`(command만 기록)를 남기고 `4003 'Account replaced'`로 끝난다. 기존 의미 그대로 "다른 기기가 인수"다.
  - 이 요청은 방 데이터를 받지 않는다. 좌석·칩·방장·핸드 revision·보호 상태·오프라인 타이머도 바꾸지 않는다(broadcast 0).
- 응답이 실패(401·null)한 경우는 원래대로 비멤버 4004만 받는다.
- 같은 `loginId`(같은 세션의 재접속·복귀)는 이 검사에 걸리지 않는다.
- 번호는 메모리에만 있다. 재시작 뒤 복원된 멤버는 0으로 시작하고, 이후 요청은 항상 더 새롭다.

**판단 근거.**
- 확인 시작이 인계보다 앞선 응답은 인계 이전 상태를 말하고 있을 수 있다. 그래서 그 응답으로 인계를 뒤집지 않는다.
- 이 규칙은 응답 도착 순서를 로그인 순서로 보지 않는다. 확인 시작 이후에 서버가 직접 확정한 인계만 기준이다.
- 정말 더 새로운 로그인인데 우연히 이 창에 걸린 경우가 있을 수 있다. 이때는 다음 시도(사용자 재시도)에서 새 번호로 정상 인계된다.
- 오래된 로그인이면 실제 SQL이 다음 확인에서 `null`을 돌려주므로 4004로 끝난다.

**테스트** `apps/server/test/auth-takeover-race.test.ts` 10건 (deferred RPC gate, `fake.started`로 RPC 시작 확인, 순서용 sleep 없음):

| 조건 | 결과 |
| --- | --- |
| A 확인 시작 → B 인계 → A 늦은 성공 / 401 / null | B 유지(pong), A는 4003 / 4004 / 4004, room frame 0, 관전자 시점 상태 동일 |
| A의 늦은 `create`(다른 방 생성) | B 멤버십 해제 안 됨, A 4003 |
| 순서 반전: B 확인 먼저 시작, A 응답 먼저 도착 | A 복귀 → B 인계(A 4003). 기존 규칙 유지 |
| 연속 A→B→C | B 4003(C 인계), A 늦은 성공 4003, C 유지 |
| 기존 멤버의 늦은 응답 | 무시(상태 동일) |
| 최신 기기의 일반 재접속(같은 세션) · 같은 세션의 정상 복귀 | 허용 |
| 다른 계정 토큰 | 멤버 소켓은 4004 + 보호, 다른 계정 입장은 별개 멤버 |
| 클라이언트: 이전 기기 자동 복구 | 4003 문구로 종료, refresh 1회, 이후 재접속 없음, 최신 기기 좌석 유지 |
| 기존 소켓의 늦은 close | 기존 `auth-recovery` race D·Codex `independent race 401/null/ok` 통과 |

**결함 주입:** 검사 조건을 `&& false`로 무력화하면 성공 경로 4건이 실패한다(late ok·chain·create·client). 원복 후 sha256이 같음을 확인했다.

## 2. P1-02 — 갱신 중 재시도·나가기 시 reconnecting 고착

**원인.**
- `refresh()`(연결 재시도, 그리고 연결이 없을 때 `leave()`가 내부에서 부름)가 무조건 `reauthEpisode++`를 했다.
- 진행 중인 갱신 작업은 에피소드 불일치로 결과를 버렸다.
- 그런데 상태가 `reconnecting`이라 `refresh()`는 새 연결도 만들지 않았다(`checkConnection`). 결국 소켓도 타이머도 없는 `reconnecting`이 남았다.

**수정** (`apps/mobile/src/services/RoomClient.ts`):
- `reauthLive()`(`:371`): 갱신이 `refreshing` 상태이고, 그 연결 세대(`reauthGeneration`)가 현재 세대이며, dispose·교체되지 않았으면 살아 있는 작업으로 본다.
- `refresh()`(`:344`): 살아 있는 작업이 있으면 **그 작업을 재사용**하고 아무것도 무효화하지 않는다. `refreshSession` 중복 호출도 없다. 끝나면 그 작업이 재접속하거나 종료 상태로 보낸다.
- 취소(`cancel`)·dispose·4003 교체로 세대가 바뀐 작업은 살아 있지 않다. 이후 사용자 재시도는 새 시도가 되어 막히지 않는다.
- 작업 시작마다 에피소드 번호를 새로 받는다(`:754`). 버려진 작업의 늦은 결과는 어떤 경우에도 반영되지 않는다.

**나가기 정책.** 기존 규칙을 그대로 유지했다.
- 연결이 없을 때의 나가기: "서버에 연결한 뒤 방 나가기를 다시 눌러 주세요. 참여 상태는 유지됩니다." 표시, `leave`는 보내지 않고 재시도.
- 이 재시도가 진행 중인 복구를 재사용하므로 고착되지 않는다.
- 복구 뒤 나가기를 다시 누르면 서버 확인(`left`)으로 끝난다. 서버 확인 없이 나간 것으로 표시하지 않고, `leave`를 자동 재전송하지 않는다.

**지시와 다른 점 (확인 부탁드립니다).** 지시 §3-B는 "기존 복구 작업을 안전하게 취소"였다. 그대로 취소하면 문제가 생긴다.
- 기존 토큰으로 다시 4004를 받는다. 그러면 새 에피소드에서 `refreshSession`을 한 번 더 부르게 된다.
- 또는 사용자가 연결 없는 상태에 남는다.

그래서 기존 "연결 후 다시 나가기" 규칙과 같은 방식인 재사용을 택했다. 고착 금지·서버 확인·재전송 금지 조건은 모두 만족한다.

**테스트.**
- `apps/server/test/auth-client-retry.test.ts` 11건, 실제 서버 + 실제 RoomClient. 아래 항목은 모두 갱신이 진행 중일 때의 조작이다.
  - 재시도 / 재시도 5회 반복 / 성공 직전·실패 직전 재시도: refresh 1회, 같은 좌석으로 복귀 또는 명확한 종료.
  - 방 나가기: 안내 표시 → 복구 → 멤버 유지 → 다시 나가기는 서버 확인으로 처리.
  - 방 나가기 후 갱신 실패: 종료 상태, 멤버 유지, `leave` 미전송.
  - 취소·dispose 후 늦은 성공: 재접속 0. 취소 뒤 재시도는 추가 refresh 없이 복구.
  - 로그아웃·계정 변경(dispose + 실패): 재접속 0.
  - 복구 성공 뒤 새 독립 장애: 새 에피소드에서 refresh 1회.
  - 액션·승인·rebuy·일어서기를 자동 재전송하지 않음.
  - 다른 기기 로그인으로 세션 종료: 비멤버 `AUTH_REQUIRED` 문구로 종료, 반복 0, 새 기기 유지.
  - 4003·4001 문구 유지.
- 결함 주입: 재사용 줄을 제거하면 5건과 Codex 원본 2건(`explicit refresh`, `leave`)이 실패한다. 원복 sha256이 같음을 확인했다.
- 실제 Chrome(로컬 headless, 실제 App 번들·화면): `scripts/app-auth-retry-leave.cjs`, 결과 [after-r1/app-retry-leave.json](results/after-r1/app-retry-leave.json), 화면 [retry_button.png](results/after-r1/retry_button.png)·[leave_button.png](results/after-r1/leave_button.png).
  - 대기실 **연결 재시도** 버튼: 갱신 4초 진행 중 클릭 → 약 4.0초 뒤 connected, refresh 1, 같은 좌석·칩.
  - 게임 화면 **나가기** 버튼: 클릭 → 위 안내 표시 → 약 4.1초 뒤 connected, refresh 1, 같은 좌석, 멤버 유지(칩 980 = 진행 중 핸드의 블라인드). 다시 클릭 → 서버 확인으로 나감(상대 화면에서도 제거).
  - Codex 관측(17초 뒤에도 reconnecting)은 재현되지 않았다.

## 3. P2-01 — 인증 RPC 응답 검증 (HEAD부터 있던 문제)

`apps/server/src/accountSession.ts`:
- UUID는 PostgreSQL `uuid`의 표준 텍스트 형식 `8-4-4-4-12` hex로 검사한다(`:24`). version·variant는 제한하지 않는다(nil·임의 nibble 허용, 대소문자 허용). 계정 ID와 `session_id` claim 둘 다 적용한다.
- 성공은 **HTTP 200만** 인정한다(`:49`). 그 밖의 상태:
  - 401은 기존대로 무효.
  - 그 밖의 2xx·3xx는 새 사유 `http_status`로 판단 불가(AUTH_UNAVAILABLE). 기존 좌석 보호 정책 그대로다.

테스트(`auth-classification.test.ts`):
- 표준 UUID 6종 허용, 비표준 8종 거절(`malformed`), claim 비표준 5종 거절, 201·202·203·204·206·226 → `http_status`.
- PGlite에서 `uuid::text`가 표준 형식인지 확인(001~006의 RPC 계약 유지).
- Codex `independent malformed schema and unexpected successful HTTP status` 통과.

## 4. 수동 수신 위험 — 정정 (해결 아님)

1차 문서의 "정상 클라이언트는 5초 heartbeat를 보내므로 최대 노출은 heartbeat 1주기"라는 설명을 **정정한다.**
- Codex HEAD 대조([passive-sdk-v2.txt](codex-r1/evidence/passive-sdk-v2.txt)): 앱 heartbeat를 보내지 않는 연결은 세션 종료 5.2초 뒤에도 방 데이터를 받았다.
- WebSocket transport ping/pong은 로그인 상태를 확인하지 않는다. heartbeat 주기는 클라이언트가 정하므로 **보안 유효기간이 아니다.**
- 연속 인증 장애(판단 불가) 중에도 기존 연결은 방 데이터를 계속 받는다. 1차 구현에서 400·403·408과 일부 비정상 응답이 HEAD의 종료 경로에서 연결 유지로 바뀌었으므로, 이 범위는 **넓어졌다.**
- 인증 거절 확정 뒤의 전송 차단은 유지되고 약해지지 않았다(Codex 확인, 이번 테스트 재확인).

**7-3-2 필수 검토 및 출시 전 해결 조건:** 서버 주도 인증 유효기간, 서버 송신 시 인증 상태 관리, 권한 취소·세션 교체 반영, heartbeat 미전송 소켓 처리, 인증 서비스 장애 시 제한 정책. 이번에는 인증 캐시·TTL·새 인증 정책을 구현하지 않았다.

## 5. 실행 결과 (모두 로컬, 로그 `results/after-r1/logs/`)

| 명령 | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| `npm test` (서버) | **635/635** (1차 612 + 신규 23: takeover-race 10, client-retry 11, classification 2) |
| `npm run test --workspace=@boardgame/mobile` | 225/225 |
| `node --test docs/verification/7-3-1/scripts/auth-failure-after.test.ts` | 27/27 |
| `node --test docs/verification/7-3-1/codex-r1/rerun/*.test.ts *.cjs` | 24/26. 실패 2건은 아래 참고 |
| 집중 회귀 18파일(정산·quarantine·좌석·rebuy·heartbeat·friend stats·진단·인증 전체) | 228/228 |
| `test/deep/process-restart.test.ts` | 8/8 |
| `app-auth-recovery.cjs` · `app-auth-retry-leave.cjs` (실제 Chrome) | 2/2 · 2/2 |
| export:web · check-web-release · checkPages · export:mobile | 통과 |
| `git diff --check` | 통과 |

**Codex 원본 2건이 실패하는 이유 (수정 후에도 원본은 그대로 실행):**
- `P1 automatic 4004 recovery`(codex-auto-race): 대기 조건이 "B 종료 또는 A connected"뿐이다. 수정 후 결과(A는 4003으로 `error`, B 유지)로는 대기가 끝나지 않아 4초 시간 초과가 난다.
  - 출력은 `{"refreshCount":1,"oldRecoveryStatus":"error"}`이고 `newestCloseCode`는 없다. 즉 B는 닫히지 않았다.
  - 대기 조건에 `error`만 더한 `codex-auto-race.adapted.test.ts`의 단언(B 4003 아님)은 통과한다.
- `independent leave while refresh pending`: 가짜 소켓이 열리지 않는 환경에서 60초 뒤 상태가 `reconnecting`이 아니어야 한다는 단언이다.
  - 수정 후에는 복구 작업이 살아 있어 재시도 창(5분) 안에서 정상적으로 `reconnecting`을 유지한다(소켓 2→6개 계속 생성).
  - 단언 메시지가 요구하는 "살아 있는 복구"를 검사하는 `codex-leave.adapted.test.ts`(소켓 계속 생성, `leave` 미전송, 열리면 `currentRoom` → connected)는 통과한다.
  - 실제 Chrome 나가기 검사도 통과했다.
- 진단 분류(bitset)는 바뀌지 않아 1,184개 전수 검사·결함 주입 전체 반복은 다시 하지 않았다(지시). Codex taxonomy 테스트는 재실행해 통과했다.

## 6. 파일 해시와 증거

- 테스트 대상 제품·테스트·스크립트 파일 25개의 sha256: [manifest-before-run.sha256](results/after-r1/logs/manifest-before-run.sha256).
- 모든 실행이 끝난 뒤 `sha256sum -c`로 25개 모두 일치를 확인했다. 테스트 이후 제품 코드 변경은 없다(이 문서·체크리스트 등 문서만 이후 수정).
- `results/after-fix/app-auth-recovery.json`은 R1 실행에서 같은 스크립트가 다시 썼다. 시나리오와 결과는 같고(2/2 PASS), 사본은 `results/after-r1/`에 있다. 1차 실행 출력은 IMPLEMENTATION.md 9절에 남아 있다.
- 원본 재현 스크립트·결과(`auth-failure-repro.test.ts` `e246b3fb…`, `results/repro-results.json` `b0b50cf0…`)와 007 SQL(`89ccba7a…`)은 바뀌지 않았다.

## 7. 변경 파일 (R1)

- 제품: `apps/server/src/lobby.ts`(P1-01), `apps/server/src/accountSession.ts`(P2-01), `apps/mobile/src/services/RoomClient.ts`(P1-02).
- 테스트: `auth-takeover-race.test.ts`·`auth-client-retry.test.ts`(신규), `auth-classification.test.ts`(P2 2건 + PGlite 형식).
- 문서·도구: 이 문서, `codex-r1/`, `scripts/app-auth-retry-leave.cjs`(신규), `scripts/app-auth-recovery.cjs`(도우미 export, 동작 동일), `results/after-r1/`.

## 8. 남은 위험

- 수동 수신(4절): 7-3-2 필수, 출시 전 해결 조건.
- P1-01 규칙 때문에 정말 더 새로운 로그인이 경쟁 창에 걸리면 첫 시도가 4003으로 끝나고, 사용자 재시도가 필요하다.
- 실제 Supabase·네트워크·실기기·운영 Railway 미검증. FT-BUG-032 미해결.
- 나가기 처리 방식(2절)이 지시 문구(취소)와 다르다. 사용자 확인이 필요하다.

## 9. Codex 2차 재현 안내

```
git diff 74540cf -- apps packages
npm run typecheck && npm test && npm run test --workspace=@boardgame/mobile
node --test apps/server/test/auth-takeover-race.test.ts apps/server/test/auth-client-retry.test.ts apps/server/test/auth-classification.test.ts
node --test docs/verification/7-3-1/codex-r1/rerun/codex-auto-race.test.ts docs/verification/7-3-1/codex-r1/rerun/codex-independent.test.ts docs/verification/7-3-1/codex-r1/rerun/codex-auto-race.adapted.test.ts docs/verification/7-3-1/codex-r1/rerun/codex-leave.adapted.test.ts
node docs/verification/7-3-1/scripts/app-auth-retry-leave.cjs
sha256sum -c docs/verification/7-3-1/results/after-r1/logs/manifest-before-run.sha256
```

검수 요청: 서버 순서 규칙의 오탐·누락(특히 같은 계정 동시 로그인), `reauthLive` 판정과 cancel·dispose 경계, 나가기 처리 방식(2절), P2 UUID 정규식, 4절 정정 문구.
