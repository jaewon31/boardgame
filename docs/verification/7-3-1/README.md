# 7-3-1 인증 장애 처리·좌석 보호 사전 조사 (R71-02, 조사·재현 전용)

> **2026-12-10 최종:** Codex 3차 독립 검증 **CONDITIONAL PASS** — [codex-r3/REPORT.md](codex-r3/REPORT.md). 사용자 최종 승인으로 FT-BUG-033 **VERIFIED**, 7-3-1 완료. 커밋 `fix: preserve seats and recover safely after authentication failure`(feature/seat-management, 배포 없음). 보존: `codex-r3/REPORT.md`(원본 동일 사본), `codex-r3/evidence/`(독립 경계 검사·2차 원본 재검사·집중 로그·Chrome 결과·전후 해시·무결성 결과, 로컬 경로 가림), `codex-r3/rerun/`(독립 검사 조정본, 3/3). 1차·2차 FAIL 자료(`codex-r1/`·`codex-r2/`·R1/R2-FIX)와 최초 재현 자료는 그대로 둔다. 잔존 조건: 7-3-2 출시 전 필수 해결 — 메시지를 보내지 않는 연결의 수동 게임 데이터 수신, 서버 주도 인증 유효기간 부재, 일시적 인증 장애 분류 확대에 따른 데이터 수신 유지 범위 증가, heartbeat 5초가 보안 유효기간을 보장하지 않는 문제. 추가 후속 — 종료된 소켓의 진행 중 인증 RPC가 완료까지 남는 구조, 동시 연결 상한(240)과 대기 인증 RPC 개수 상한이 서로 다름, 인증 작업 취소·동시 인증 요청량 관리(7-3-2 인증 RPC 최적화·7-3-3 연결 제한 검토로 연결, 메모리 누수 확인 아님). 서버 카운터는 Supabase 로그인 최신성의 증거가 아니다. FT-BUG-032 미해결.
>
> **2026-12-10 R2:** Codex 2차 FAIL 보완 — [R2-FIX.md](R2-FIX.md)(인계 기록·복구 회차 수명) → 3차 CONDITIONAL PASS.
>
> **2026-12-10 R1:** Codex 1차 FAIL 보완 — [R1-FIX.md](R1-FIX.md)(2차에서 FAIL, R2로 보완).
>
> **2026-12-10 구현:** 사용자 정책 승인(D1·D7·D11·D8/D9) 후 FT-BUG-033(P0)을 구현했다 — [IMPLEMENTATION.md](IMPLEMENTATION.md). 상태 IMPLEMENTED · 미커밋 · Codex 독립 검증 및 사용자 최종 승인 대기. 아래 조사 내용과 원본 재현 결과는 조사 시점(구현 전) 기록으로 그대로 둔다.

2026-12-10 Claude Code. 기준 HEAD `74540cf`(feature/seat-management). **제품 코드 무변경**: 새 파일은 이 폴더뿐이다(`git status`에서 `docs/verification/7-3-1/`만 추가, `.agents/`·007 SQL은 기존 그대로). 체크리스트·결정·인계 문서는 사용자 정책 결정 전이라 수정하지 않았다. 상태: **조사 완료 · 사용자 정책 결정 대기**.

| 파일 | 내용 |
| --- | --- |
| [auth-paths.md](auth-paths.md) | 현재 인증 호출 경로(서버 HTTP·WebSocket, Supabase RPC, 클라이언트 토큰·오류·close 처리) |
| [classification.md](classification.md) | 인증 실패 17개 조건 분류표 · 기존 좌석 정책과 구현 비교 |
| [policy-options.md](policy-options.md) | 정책 선택지·권장안 · 최소 구현 범위 · 예상 변경 파일·위험도 · 회귀 테스트 · 후속 단계 경계 |
| [scripts/auth-failure-repro.test.ts](scripts/auth-failure-repro.test.ts) | 독립 재현 스크립트(실제 lobby·실제 `accountAuthorizer`·실제 WebSocket·실제 `RoomClient`, Supabase `fetch` 경계만 장애 주입) |
| [results/repro-results.json](results/repro-results.json) | 장면별 관측값(토큰·계정 ID·payload 없음) |
| [results/run-log.txt](results/run-log.txt) | 실행 출력 |

실행: 저장소 루트에서 `node --test docs/verification/7-3-1/scripts/auth-failure-repro.test.ts` (약 10초, 24/24 통과). 서버 `npm test` glob(`apps/server/test/*.test.ts`)에 포함되지 않으므로 기존 전체 테스트 수(서버 561·모바일 225)는 바뀌지 않는다. 스크립트는 **현재 동작을 고정 관측(characterization)** 하고, 정책 충돌 여부는 결과 JSON의 `policyConflict`로 기록한다(실패 테스트를 통과시키는 수정 없음).

## 1. 결론 요약

- **R71-02 재현: 예(로컬, 장애 주입).** 단, 원래 가설("일시 장애 → 좌석 해제")과 정확히 같지는 않다.
  - 서버는 `accountAuthorizer`가 **throw** 하는 경우(timeout·네트워크/DNS/TLS·5xx·404·429·본문 JSON 파싱 실패)를 `AUTH_UNAVAILABLE`로 처리하고 **좌석·칩·핸드·연결을 유지**한다(S01~S08, S16, S22). 이 부분은 이미 안전하다.
  - 결함은 **`null`로 합쳐지는 쪽**이다. 401·403·400·408 등 5xx/404/429 이외의 모든 비정상 status, 200이지만 형식이 다른 응답, 200 `null`, 토큰 누락, 세션 ID 불일치가 모두 같은 `null` → `AUTH_REQUIRED` → **`remove()` 즉시 실행** → 진행 중 핸드에서 **차례와 무관하게 즉시 폴드**, 좌석 해제, 칩은 방 잔액(ledger)으로 이동, 4003 종료, 클라이언트는 자동 복구 없이 오류 화면(S09~S15, S17~S19, S21, S23).
  - 이 경로는 **3분 좌석 보호와 2초 차례 유예를 모두 우회**한다. Access Token 만료(401)도 같은 경로다.
- **실제 발생 가능 경로(코드 확인, 실제 Supabase 미재현):** supabase-js 2.118 `getSession()`은 토큰 갱신이 실패해도 저장된 토큰이 아직 실제 만료 전이면(만료 90초 이내) 그 토큰을 돌려준다. 인증(GoTrue) 장애·네트워크 장애로 갱신이 실패한 채 토큰이 만료되면 서버 RPC는 401을 받고 **좌석이 즉시 해제**된다. 기기 시계 오차도 같은 결과를 낸다. 즉 "일시적 인증 장애가 실제 인증 무효로 처리되는" 경로는 **5xx가 아닌 401 만료 경로**로 존재한다.
- **같은 계정 다른 기기(J):** 새 기기 로그인 직후, 새 기기가 게임 서버에 붙기 전에 이전 기기가 heartbeat 1개만 보내도(5초 주기) 이전 세션 RPC가 `null` → 멤버 제거·폴드 → 새 기기는 좌석 없이 잔액만 복구(S18). 새 기기가 먼저 붙으면 정책대로 좌석·칩 유지(S18b). **경쟁 조건에 따라 정책 결과가 달라진다.**
- 칩 무결성: 모든 장면에서 칩은 사라지지 않았다(이미 낸 블라인드·베팅은 폴드로 팟에 남고 나머지는 ledger → 같은 방 재입장 시 1회 복구, S17·S18 stack 990 확인). 인증 실패 요청이 게임 상태를 바꾼 경우는 없다(S08·S15·S16: 미인증 액션 미적용, 같은 revision 재전송은 1회만 적용).

## 2. 재현 결과 (요약, 세부는 [classification.md](classification.md) 3절)

3인 테이블(방장 A 0번·B 1번·C 2번), 핸드 진행 중(프리플랍). `before`/`after`는 다른 플레이어 화면 기준.

| 장면 | 주입 | 결과 | 좌석 | 폴드 | 칩 | close/error | 정책 충돌 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S01 A | timeout 1회(ping) | 요청 거절, 연결 유지 | 유지 | 아니오 | 불변 | 없음 / AUTH_UNAVAILABLE(recoverable) | 없음 |
| S02 B | 503 1회 | 〃 | 유지 | 아니오 | 불변 | 〃 | 없음 |
| S03 | fetch TypeError(DNS·TLS·거절·중단 대표) | 〃 | 유지 | 아니오 | 불변 | 〃 | 없음 |
| S04·S05·S07 | 429·502·404 | 〃 | 유지 | 아니오 | 불변 | 〃 | 없음 |
| S06 | 200 + 비JSON 본문 | 〃 | 유지 | 아니오 | 불변 | 〃 | 없음 |
| S08 C | 자기 차례 act 503×3 → 복구 | 3회 거절 후 사용자 재시도 1회 적용, 같은 revision 재전송 무시 | 유지 | 아니오 | 콜 1회만 | 〃 | 없음 |
| S16 E2 | 자기 차례 act 503 | 거절, 차례 유지(타이머 계속) | 유지 | 아니오 | 불변 | 〃 | 없음 |
| S22 B(클라이언트) | 503 지속 > pong 제한 | RoomClient 재접속 → 서버 3분 보호 → 복구 시 좌석 회수 | 유지 | (차례면 2초 유예 뒤 자동 처리) | 불변 | 클라이언트 자체 종료 | 없음 |
| **S09 D/G** | **401(만료) heartbeat, 남의 차례** | **멤버 제거** | **해제** | **즉시("퇴장으로 폴드")** | 블라인드 몰수, 잔액 ledger | **4003 / AUTH_REQUIRED(비복구)** | **있음** |
| **S10·S11·S12** | 403·**408**·400 | 〃 | 해제 | 즉시 | 〃 | 〃 | **있음**(408은 의미상 일시 장애) |
| S13 H | 200 `null`(세션 취소·교체·로그아웃) | 〃 | 해제 | 즉시 | 〃 | 〃 | 정책 결정 필요 |
| **S14** | 200 + 형식 다른 JSON | 〃 | 해제 | 즉시 | 〃 | 〃 | **있음** |
| **S15 E** | 자기 차례 act 401 | 액션 미적용, 그러나 즉시 폴드·제거 | 해제 | 즉시(2초 유예 없음) | 〃 | 〃 | **있음** |
| **S17 G** | 401 후 같은 세션 새 토큰으로 복귀 | `noRoom`(membership-ended), 초대 코드 재입장 시 같은 player id·잔액 990, **좌석 없음** | 해제 | — | 잔액 복구 | — | **있음**(3분 내 좌석 복구 정책) |
| **S18 J** | 다른 기기 로그인 후 이전 기기 ping 먼저 | 이전 기기 4003, 새 기기 `noRoom` → 재입장 시 좌석 없음 | 해제 | 즉시 | 잔액 복구 | 4003 | **있음** |
| S18b J 대조 | 새 기기 먼저 | 인계, 좌석·칩 유지 | 유지 | 아니오 | 불변 | 이전 4003 | 없음 |
| S19 | 토큰 누락(멤버 요청) | 거절 + 제거 | 해제 | 즉시 | ledger | 4003 | 없음(fail-closed, 정상 클라이언트는 보내지 않음) |
| S20 | 입장 중 503 | 입장 거절 | — | — | — | 1013 / AUTH_UNAVAILABLE | 없음 |
| S21 | 방장 401 | 방장 즉시 제거, 방장 권한 다른 사람에게 이동 | 해제 | 즉시 | ledger | 4003 | 있음(7-3-5 연계) |
| S23 G(클라이언트) | 401 heartbeat | 클라이언트 `error`, 방 상태 비움, **재시도·토큰 갱신 시도 0회** | 해제 | — | — | AUTH_REQUIRED | **있음** |

재현 한계: 실제 Supabase·실제 네트워크·실제 기기는 쓰지 않았다(운영·테스트 원격 접근 없음). timeout은 `AbortSignal.timeout(4000)`과 같은 `TimeoutError`를 즉시 던지게 했다(실제로는 해당 소켓의 요청 큐가 최대 4초 막힘). 401 본문 코드(PGRST301/303 등)와 GoTrue 장애 시 PostgREST가 실제로 401을 내는지는 미검증이다.

## 3. 최종 보고 항목 대응

1~7: [auth-paths.md](auth-paths.md), [classification.md](classification.md). 8~14: [policy-options.md](policy-options.md). 15(미검증·Git): 이 문서 4절.

## 4. 미검증 사항 · Git 상태

- 실제 Supabase에서 만료 토큰·GoTrue 부분 장애·게이트웨이 403/408 응답 형태(본문 코드 포함) 미확인. 실제 기기 시계 오차·백그라운드 탭 갱신 중지 미측정.
- 실제 네트워크 장애·서버 재시작 통합(7-3-7), 인증 호출량(7-3-2), rate limit·IP(7-3-3)는 범위 밖.
- 기존 전체 서버·모바일 테스트와 장시간 부하는 제품 코드가 바뀌지 않아 다시 실행하지 않았다. 신규 재현 스크립트 24/24 통과(2회 실행 결과 동일, [run-log](results/run-log.txt)).
- Git: HEAD `74540cf` 그대로, 추적 파일 diff 없음(`git diff --stat` 빈 출력, `git diff --check` 통과). 미추적: `.agents/`·`supabase/migrations/007_friend_stats_permission.sql`(기존, 보존)·`docs/verification/7-3-1/`(이번 추가). 커밋·push·배포 없음.
