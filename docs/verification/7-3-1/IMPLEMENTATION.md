# 7-3-1 FT-BUG-033 구현 — 인증 장애 처리 및 좌석 보호 (P0)

2026-12-10 Claude Code. 기준 HEAD `74540cf`(feature/seat-management). 상태: **IMPLEMENTED · 미커밋 · 배포 없음 · Codex 독립 검증 및 사용자 최종 승인 대기.** 조사 자료([README.md](README.md)·[auth-paths.md](auth-paths.md)·[classification.md](classification.md)·[policy-options.md](policy-options.md))와 원본 재현 결과(`results/repro-results.json`·`results/run-log.txt`, 사본 `results/before-fix/`)는 수정하지 않았다.

> **R2(2026-12-10): Codex 2차 독립 검증 FAIL(P1 2건) 보완 완료 — [R2-FIX.md](R2-FIX.md). Codex 3차 독립 검증 대기.** R1의 `member.loginSince`는 계정별 인계 기록(`loginChanges`)으로 바뀌었고, 클라이언트 복구 회차에 `rejoining` 단계가 생겼다.

> **R1(2026-12-10): Codex 1차 독립 검증 FAIL(P1 2건·P2 1건) 보완 완료 — [R1-FIX.md](R1-FIX.md). Codex 2차 독립 검증 대기.** 아래는 1차 구현 기록이며 R1 변경(서버 인계 순서 검사, 갱신 중 재시도·나가기 재사용, UUID·HTTP 200 검사)은 R1-FIX.md에 있다.

검증 범위는 **로컬 자동 테스트와 로컬 headless Chrome**이다. 실제 Supabase·실제 네트워크 장애·실기기·운영 Railway는 검증하지 않았다(10절).

## 1. 승인된 정책 (2026-12-10 사용자)

| 결정 | 내용 | 구현 |
| --- | --- | --- |
| D1 | 인증 무효 시 `remove()`를 호출하지 않고 기존 연결 끊김·좌석 보호 경로를 쓴다 | `refuseAuthentication` → `markOffline` + `syncGame`(close 핸들러와 같은 경로) |
| D7 | close code **4004** = "인증 재확인 필요"(`Authentication required`) | 서버 4004, 클라이언트 1회 재인증 |
| D11 | 실제 세션 종료(다른 기기 로그인·로그아웃)는 즉시 접근 차단, 좌석은 오프라인 보호 절차 | 같은 경로(세션 종료도 4004 + 3분 보호) |
| D8·D9 | 보호 시간 연장 없음, 전역 일시정지 없음 | 변경 없음(180초·2초 유지) |

유지한 정책: 3분 좌석 보호, 2초 차례 유예 후 check-else-fold, 같은 계정 다른 기기 복귀(takeover), 이전 세션 무효화(4003 `Account replaced`), 보호 만료 후 안전한 해제, 칩 ledger 보존, 방장 승계(즉시 이전 없음), FT-BUG-027 quarantine.

## 2. 인증 결과 분류 (`apps/server/src/accountSession.ts`)

`accountSessionVerifier(url, key)`가 `current_account_session` RPC 결과를 네 가지로 나눈다. 모든 판정은 **서버 RPC 응답**으로만 한다(캐시·만료 전 허용 없음).

| 분류 | 조건 | 반환 | lobby 처리 |
| --- | --- | --- | --- |
| AUTHENTICATED | 200 + UUID 계정 + JWT `session_id` UUID | `{accountId, sessionId}` | 정상 |
| AUTH_INVALID | **401**(만료·위조 구별 불가), 빈 토큰(`missing`), 8192자 초과 | `{rejected:'invalid'\|'missing'}` | 4004 |
| AUTH_SESSION_ENDED | 200 `null` | `{rejected:'session_ended'}` | 4004 |
| AUTH_UNAVAILABLE | timeout(4초 abort)·네트워크·5xx·429·408·**403·그 밖의 4xx**·비JSON·형식 불일치·claim 파싱 실패 | `throw AuthUnavailableError(reason)` | `AUTH_UNAVAILABLE`, 연결·좌석 유지 |

- **`200 null` 의미(SQL 확인):** migrations 001~006을 PGlite에 적용해 확인. `sub` 없음, `session_id` claim 없음, 더 새 로그인으로 교체, 세션 삭제일 때만 `null`. DB 장애는 `null`이 아니라 오류(5xx)다(`auth-classification.test.ts`).
- 403·400·404·408 등은 "토큰이 무효"라는 확정 응답이 아니므로 폐기로 보지 않는다(정책 §2).
- 세션 불일치(다른 계정 토큰이 같은 소켓에서 옴)는 lobby가 `session_mismatch`로 거절(4004).
- friendStatsApi는 기존 `null` 계약을 유지하는 `accountAuthorizer`를 쓴다: 401·null → 401 `AUTH_REQUIRED`, 나머지 → 503 `STATS_UNAVAILABLE`. **변경점:** 403·400·408은 이전에 401이었고 이제 503이다(12절).

## 3. 서버 흐름 (`apps/server/src/lobby.ts`)

1. 요청마다 인증(기존과 같음). `authRefused`인 소켓은 대기 중·진행 중 요청을 포함해 **아무 요청도 처리하지 않는다**(인증 RPC도 호출하지 않음).
2. AUTH_UNAVAILABLE: `ws_auth_unavailable {command, reason}` 경고, `AUTH_UNAVAILABLE` 오류. 멤버는 연결·좌석·칩 유지(recoverable), 비멤버는 1013 종료(기존과 같음).
3. AUTH_INVALID·SESSION_ENDED·불일치 → `refuseAuthentication(cause)`:
   - `authRefused = true`, `membership = undefined`.
   - 멤버면 **먼저** `markOffline(room, member, true)`(소켓 분리·`offlineAt`·3분 `holdSeat`) 후 `syncGame` — 이 시점부터 broadcast는 이 소켓에 가지 않는다.
   - quarantine 방은 `member.socket = undefined`만(정산·스케줄 없음, R711-R2-02와 같음).
   - 오류 1개 전송 후 `closeSocket(socket, 4004, 'Authentication required')`.
     - 멤버: `AUTH_REQUIRED` `recoverable:true`, "로그인을 다시 확인하고 있어요."
     - 비멤버: `AUTH_REQUIRED` `recoverable:false`, 기존 문구 "다른 기기에서 로그인했거나 로그인이 만료됐어요. 다시 로그인해 주세요."
4. 인증 응답이 늦게 오면: `authRefused`·소켓 종료·**멤버의 현재 소켓이 이 소켓이 아님**(새 기기가 인수) 중 하나면 아무것도 하지 않는다(`stale_socket`).
5. 이후 좌석 처리는 일반 연결 끊김과 완전히 같다: 2초 유예 → 체크 가능하면 체크, 아니면 폴드 → 3분 보호 → 만료 시 안전한 해제와 ledger 보존.

서버는 더 이상 `4003 'Account session expired'`를 보내지 않는다. 4003 `Account replaced`(새 기기 인수)와 4001(같은 세션 다른 소켓)은 그대로다.

## 4. 클라이언트 흐름 (`RoomClient.ts`, `useRoom.ts`)

- `useRoom`이 `refreshAccessToken`을 설정한다: Supabase `auth.refreshSession()`(supabase-js 내부 single-flight)을 호출하고, 오류·세션 없음·**다른 계정**·토큰 없음·hook 비활성(로그아웃·계정 변경·unmount)이면 실패. 별도 토큰 저장 없음.
- 4004 close 또는 `AUTH_REQUIRED` 오류 수신 → `reauthenticate()`:
  - 복구 에피소드당 1회(`reauth: idle → refreshing → used`). `refreshing` 중 중복 호출 무시(single-flight).
  - 소켓을 먼저 끊고(`disconnect('reauth')`), "연결이 끊어졌어요. 다시 연결하고 있어요." 표시, 실패한 요청은 **재전송하지 않는다**.
  - refresh 성공 → `currentRoom`으로 재접속. 성공 판정은 서버의 `joined`(서버 인증 통과)뿐이며, 그때 에피소드가 끝난다.
  - refresh 실패·null·계정 변경·heartbeat 제한 시간(15초) 내 무응답 → `authEnded()`: "로그인이 만료됐어요. 다시 로그인해 주세요." 오류 상태, 자동 재시도 중단.
  - refresh 성공 후에도 서버가 다시 4004 → 같은 에피소드라 다시 refresh하지 않고 `authEnded()`(무한 루프 없음).
  - 취소(`cancel`)·`dispose`·4003 교체 중이면 결과를 버린다(`generation`·`episode` 검사). 사용자가 직접 다시 시도(`refresh`)하면 새 에피소드.
- 4004는 "다른 기기 로그인"으로 표시하지 않는다. 4003은 기존 그대로 "다른 기기에서 로그인하여 접속이 종료됐어요."
- 일시 장애(AUTH_UNAVAILABLE, 1013, 1006 등)는 refresh하지 않는다(기존 재접속 경로).
- 새 모달·버튼 없음.

## 5. 경쟁 조건 A–G (결정적 처리)

| | 상황 | 결과 | 근거 테스트 |
| --- | --- | --- | --- |
| A | 이전 기기가 먼저 거절됨 → 새 기기 접속 | 이전 기기 4004·멤버 보호, 새 기기가 같은 좌석·칩 인수 | `auth-recovery` race A, S18 |
| B | 새 기기 인수 후 이전 소켓의 RPC 완료 | 이전 소켓은 4003 종료, 늦은 응답 무시(stale) | race B/C (late null·ok·401) |
| C | 이전 RPC 진행 중 새 기기 접속 | 같은 소유권 검사로 무시 | race B/C |
| D | 새 연결 이후 이전 소켓의 close 이벤트 | `membership` 없음 → 무동작 | race D (`pause`/`resume`) |
| E | 새 연결 이후 이전 소켓의 대기 메시지 | `authRefused`·소켓 소유권 검사로 무시 | race E, queued 요청 미인증 |
| F | 인수 이후 이전 기기의 refresh 완료 | `replaced`·generation 검사로 버림 | `auth-client-recovery` race F |
| G | refresh 중 로그아웃·계정 변경 | `useRoom` 비활성·계정 비교로 실패 → 중단, `dispose`면 버림 | cancel/dispose 테스트, `useRoom` 검사 |

## 6. 데이터 차단 (§8)

거절된 소켓은 `markOffline`으로 멤버 소켓에서 분리된 뒤에만 오류를 받는다. 이후 snapshot·홀카드·복기·채팅·반응을 받지 않는다(`auth-recovery` "no frames after the refusal", `auth-quarantine` "nothing but the refusal"). 서버는 close handshake 전에 분리한다.

**발견(7-3-2 인계, 미해결 · R1에서 정정):** 서버는 **메시지를 받을 때만** 인증한다. 아무 요청도 보내지 않는 소켓은 세션이 끝나도 방 데이터를 계속 받는다. ~~일반 클라이언트는 5초마다 heartbeat를 보내므로 최대 지연은 heartbeat 1주기~~ → **정정(R1):** heartbeat 주기는 클라이언트가 정하므로 보안 유효기간이 아니다(Codex: heartbeat 미전송 연결이 세션 종료 5.2초 뒤에도 수신). 판단 불가 응답 중 연결 유지 범위는 400·403·408 등으로 넓어졌다. 7-3-2 필수 검토·출시 전 해결 조건. [R1-FIX.md 4절](R1-FIX.md#4-수동-수신-위험--정정-해결-아님).

## 7. 좌석·칩·핸드 (§9)

- 자기 차례 call이 인증 거절 → 적용 안 됨, 즉시 폴드 없음, 2초 유예 뒤 check-else-fold(call 필요 → fold, check 가능 → check).
- 올인 플레이어는 보호 중에도 정산 받음(칩 합계 3000 유지).
- 보호 안 복귀 → 같은 좌석·칩, 보호 만료 → 해제·ledger 1회 복구, 이중 지급 없음.
- 방장은 방장 유지(즉시 승계 없음), 관전자도 멤버 유지.
- quarantine 방: 4004만, 통계·칩·저장 상태 불변, 멤버는 재시작용 저장 상태에 남음(정지된 방은 재시작 전 아무도 받지 않음 — R711-01 그대로).

## 8. 진단 (§10)

- 서버: `ws_auth_rejected {command, reason}`(reason ∈ invalid·missing·session_ended·session_mismatch), `ws_auth_unavailable {command, reason, …}`(reason ∈ timeout·network·http_5xx·http_429·http_408·http_4xx·malformed·unknown).
- 클라이언트: `client_reauth_started`, `client_session_rejected {reason:'AUTH_REQUIRED'}`, 장애 요약 outcome `auth_required`/`recovered`.
- 7-2-3 원인 bitset: `CAUSE_CLOSE_CODES`에 4004, close reason 목록에 `Authentication required` 추가 → 296 원인 × 4 = **1184 bit(37 word)**, 이전 263 원인·1052 bit. `diagnostic-outage-lifecycle` R2-01 열거 테스트 갱신.
- 토큰·JWT·Authorization·이메일·RPC 본문·raw exception을 기록하지 않는다. 테스트가 서버·클라이언트 로그에 토큰 조각이 없음을 확인한다. FT-BUG-032(기존 `room_error` 등)는 해결하지 않았다.

## 9. 테스트와 결과

| 명령 (저장소 루트) | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| `npm test` (서버) | **612/612** (이전 561 + 신규 51) |
| `npm run test --workspace=@boardgame/mobile` | 225/225 |
| `node --test apps/server/test/auth-recovery.test.ts` | 33/33 (서버 분류·좌석 보호·경쟁 A–E·데이터 차단·로그 위생) |
| `node --test apps/server/test/auth-classification.test.ts` | 7/7 (분류표·실제 4초 abort·friendStatsApi·PGlite `null` 의미) |
| `node --test apps/server/test/auth-client-recovery.test.ts` | 10/10 (1회 refresh·실패·서버 재거절·취소·dispose·재전송 없음·4003·race F) |
| `node --test apps/server/test/auth-quarantine.test.ts` | 1/1 (FT-BUG-027 quarantine) |
| `node --test docs/verification/7-3-1/scripts/auth-failure-after.test.ts` | **27/27** (원 24장면 재검증 + 구형 클라이언트 L1–L3) |
| `node docs/verification/7-3-1/scripts/app-auth-recovery.cjs` | 2/2 (실제 App 번들, 로컬 headless Chrome) |
| FT-BUG-027·좌석·rebuy·heartbeat·friend stats 집중 회귀 14파일 | 164/164 |
| `node --test apps/server/test/deep/process-restart.test.ts` | 8/8 |
| `npm run export:web --workspace=@boardgame/mobile` · `check-web-release` · `checkPages` · `npm run export:mobile` | 모두 통과(로컬 빌드만) |
| `git diff --check` | 통과 |

안정성: 신규 서버 테스트 5회 + 3회, docs 스크립트 9회, L 장면 10회 반복 모두 통과. 첫 실행 중 L1이 1회 실패(테스트 쪽 토큰 전환 시점 경합) → 토큰 전환을 "거절된 RPC 이후"로 결정적으로 바꿨다(제품 코드 무관).

원본 스크립트를 수정 코드에 실행하면 12 통과·12 실패(S09–S15·S17·S18·S19·S21·S23 = 기존 결함을 고정 관측하던 장면) — `results/after-fix/original-script-on-fix.txt`. 정책 기준 재검증은 `results/after-fix/repro-results.json`·`run-log.txt`. 전체 로그 `results/after-fix/logs/`(로컬 경로는 `<repo>`로 치환).

### 원 24장면 재검증 요약

| 장면 | 이전 | 수정 후 |
| --- | --- | --- |
| S01–S08, S16, S20, S22 | 유지 | 유지(변경 없음) |
| S09 401 · S13 null · S19 토큰 없음 | 즉시 제거·폴드·4003 | **4004 + 3분 보호, 폴드 없음** |
| S10 403 · S11 408 · S12 400 · S14 형식 불일치 | 즉시 제거 | **AUTH_UNAVAILABLE, 연결 유지** |
| S15 자기 차례 401 | 즉시 폴드 | 미적용 → 2초 유예 → fold(call 필요) |
| S17 401 후 갱신 토큰 | 좌석 없음 | 같은 좌석·칩 복귀 |
| S18 이전 기기 먼저 | 새 기기 좌석 없음 | 새 기기가 좌석·칩 인수 |
| S21 방장 401 | 방장 이전 | 방장 유지·보호 |
| S23 클라이언트 401 | 오류 화면 | 1회 refresh 후 같은 좌석 |

### 구형 클라이언트(`74540cf` RoomClient, 4004 모름)

`scripts/legacy/RoomClient.74540cf.ts`(원본 그대로, import 경로만 변경).
- L1 멤버 4004, 저장된 토큰이 이미 갱신됨 → 알 수 없는 close로 일반 재접속 → 같은 좌석 복귀. "다른 기기" 문구 없음.
- L2 로그인 실제 종료 → 재접속 1회 → 서버가 비멤버 `AUTH_REQUIRED recoverable:false` → 구형 오류 화면에서 정지. 이후 RPC 호출 0(무한 재접속 없음), 좌석은 서버에서 보호 중.
- L3 4003 다른 기기 → 기존 문구 그대로.
- 잘못된 계정 복귀 없음: 서버가 계정 ID로만 멤버를 찾는다.

## 10. 미검증

실제 Supabase(GoTrue 토큰 갱신 실패·만료 시점·시계 오차), 실제 네트워크 장애(DNS·TLS·Railway 프록시), 실기기(iOS Safari·Android·설치형 PWA 백그라운드 복귀), 운영 Railway, 여러 기기 실제 동시 로그인. **실제 서비스 환경을 검증했다고 보지 않는다.**

## 11. 변경 파일

제품: `apps/server/src/accountSession.ts`, `apps/server/src/lobby.ts`, `apps/server/src/index.ts`, `packages/shared/src/connectionDiagnostics.ts`, `apps/mobile/src/services/RoomClient.ts`, `apps/mobile/src/hooks/useRoom.ts`.
테스트: `apps/server/test/auth-recovery.test.ts`·`auth-classification.test.ts`·`auth-client-recovery.test.ts`·`auth-quarantine.test.ts`·`support/auth-harness.ts`(신규), `diagnostic-outage-lifecycle.test.ts`(열거 갱신).
문서·도구: 이 폴더의 `IMPLEMENTATION.md`, `scripts/auth-failure-after.test.ts`, `scripts/app-auth-recovery.cjs`, `scripts/legacy/`, `results/before-fix/`, `results/after-fix/`.
테스트용 인증 우회 경로는 제품 코드에 없다(가짜는 테스트의 `fetch`·`authorize` 주입과 App 번들의 `authClient` 치환뿐).

## 12. 정책·동작 변경점 (사용자 확인용)

1. 인증 무효(401·null·토큰 없음·세션 불일치): 즉시 제거·폴드 → 4004 + 오프라인 보호.
2. 403·400·404·408·형식 불일치: 즉시 제거 → AUTH_UNAVAILABLE(연결 유지).
3. friendStatsApi: 403·400·408 응답이 401 `AUTH_REQUIRED` → 503 `STATS_UNAVAILABLE`.
4. 비멤버 인증 거절 close: 4003 `Account session expired` → 4004 `Authentication required`. 서버는 `Account session expired`를 더 보내지 않는다(목록에는 구 기록 해석용으로 남김).
5. 진단 bitset 1052 → 1184 bit(37 word).
6. 새 문구: 서버 "로그인을 다시 확인하고 있어요."(멤버 거절 오류, 화면에는 곧 재연결 문구로 바뀜), 클라이언트 "로그인이 만료됐어요. 다시 로그인해 주세요."(재인증 실패).
7. 세션 종료(다른 기기 로그인 후 이전 기기)도 4004 + 3분 보호이며, 새 기기가 오면 4003 인수 경로로 좌석을 가져간다(D11).

## 13. Codex 재현 안내

```
git diff 74540cf -- apps packages
npm run typecheck && npm test && npm run test --workspace=@boardgame/mobile
node --test docs/verification/7-3-1/scripts/auth-failure-after.test.ts
node --test docs/verification/7-3-1/scripts/auth-failure-repro.test.ts   # 원본: 수정 후 12 실패가 예상값
node docs/verification/7-3-1/scripts/app-auth-recovery.cjs              # .qa-web/node_modules의 esbuild·playwright, Chrome 필요
```

주요 위치: `accountSession.ts:30`(분류)·`:50`(401)·`:55`(null), `lobby.ts:1167`(`authRefused`)·`:1200`(`refuseAuthentication`)·`:1221`(거절 후 요청 차단)·`:1256`(분류 수신)·`:1266`(거절 호출), `RoomClient.ts:89`(close code)·`:695`(AUTH_REQUIRED)·`:716`(4004)·`:737`(`reauthenticate`)·`:763`(`authEnded`), `useRoom.ts:34`(`refreshAccessToken`).

검수 요청 지점: 거절 직후 broadcast 차단 순서, 늦은 RPC 응답과 takeover 경합, 구형 클라이언트 L2의 재접속 상한, friendStats 403 정책 변경 수용 여부, 수동 snapshot 창(6절, 7-3-2).
