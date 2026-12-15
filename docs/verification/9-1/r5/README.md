# 9-1 R5 — 초대 응답 대기 상태 복구 (R4-01)

- 일자 / 작업: 2026-12-14 · Claude Code
- 기준: 브랜치 `feature/seat-management`, HEAD `a13a837`, 9-1~R4 미커밋 작업본
- 상태: **미커밋 · 배포 없음**
- 대상: Codex R4 독립 검증의 R4-01 한 건([codex-r4](../codex-r4/README.md))

| 항목 | 상태 | 근거 |
|---|---|---|
| FT-FEAT-016 | **VERIFIED(로컬 범위)** | 사용자 승인 |
| FT-FEAT-017 | IMPLEMENTED 유지 | R5 집중 검증 결과 보고 후 판단 |

- 기존 보고서·증거·E2E 결과는 덮어쓰지 않았다.
- R5 결과물은 이 폴더(`e2e/`, `evidence/`)에만 있다.

## 1. 원인

인증 오류로 초대 응답이 처리되지 않았는데도, 그 초대 카드가 계속 "응답 대기" 상태로 남는 문제다. 원인은 세 가지다.

1. **클라이언트(`presenceClient.ts`)**
   - 응답을 보내기 전에 대기 표시를 한다.
   - 오류 프레임을 받아도 이 표시를 풀지 않았다.
   - R4의 `inviteList`는 목록에서 빠진 카드의 대기만 해제했다.
2. **초대 대화상자(`GameInviteDialog.tsx`)**
   - 대기 상태를 컴포넌트 안에 따로 들고 있었다.
   - 이 상태는 카드가 사라질 때만 풀렸다.
3. **실제 흐름에서는 목록 자체가 오지 않았다**
   - lobby는 갱신된 토큰 확인이 잠시 실패해도 기존 유효기간이 남아 있으면, 요청을 처리하지 않은 채 연결을 유지하고 `AUTH_UNAVAILABLE`을 보낸다.
   - 이 경우 인증 공백이 없으므로 R4의 복구 목록(`resume`)도 전송되지 않았다.
   - 따라서 클라이언트만 고쳐서는 목록을 받을 수 없었다.

## 2. 수정

### 클라이언트 (`presenceClient.ts`)

- 응답 대기는 초대별로 관리하고, `PresenceState.answering`(대기 중인 초대 id 목록)으로 앱에 공개한다.
- 연결된 상태에서 오류 프레임이 오면:
  - 그때까지 보낸 응답에 "처리되지 않았을 수 있음" 표시를 한다.
  - 서버에 목록을 **한 번** 요청한다. 요청은 기존 `presence` 동기화 요청을 그대로 쓴다.
  - 요청이 이미 나가 있는 동안 오는 다음 오류(그 요청 자체의 오류일 수 있다)에는 새 요청을 보내지 않는다. 그다음 오류에서 다시 한 번 요청할 수 있다.
  - 타이머, 반복 재시도, 응답 자동 재전송은 없다.
- `inviteList`가 오면:
  - 목록에 있고 "처리되지 않았을 수 있음" 표시가 있는 응답 → 대기 해제. 다시 수락·거절할 수 있다.
  - 목록에 없는 초대 → 카드와 대기를 함께 제거한다.
  - 오류 이후 표시가 없는 응답(정상 진행 중) → 대기를 유지한다. 중복 응답을 막는다.
  - 이미 만료된 초대는 제외한다(R4와 같음).
- 이전 소켓이나 계정의 프레임은 기존 소켓 검사로 무시한다.
- 재연결하면 대기 표시를 모두 지운다.

### 대화상자 (`GameInviteDialog.tsx`)

- 버튼 비활성 조건을 연결의 대기 상태로 바꿨다: `presence.answering.includes(invite.id)`.
- 대화상자 안의 별도 상태는 없앴다.
- 디자인, 문구, 버튼 배치는 그대로다.

### 서버 (`presence.ts`) — 최소 변경

- 서버는 원래 보내던 `inviteList`를 `presence` 동기화 요청에도 보낸다. 프로토콜이나 권한 판정은 바꾸지 않았다.
- 목록은 요청을 처리하는 시점에, 기다리는 작업 없이 동기로 만든다.
- 같은 연결의 요청은 순서대로 처리된다. 그래서 이 목록은 그보다 먼저 보낸 응답이 모두 처리된 뒤의 상태다.
- 서버는 응답을 동기로 처리하고 목록에는 미응답 초대만 넣는다. 따라서 이 목록에 남아 있는 초대는 "응답이 처리되지 않았다"는 뜻이다.
- 기존 규칙은 그대로다: 목록은 상태가 준비된(`ready`) 연결에만 보내고, 보내기 전에 만료 초대를 정리한다.
- 권한, 인증, 방 코드 비공개 정책은 바뀌지 않았다.

**남은 이론적 경계**

다음 경우에는 진행 중이던 응답의 대기가 해제될 수 있다.

1. 다른 요청의 오류 프레임이 응답 전송과 엇갈려 도착하고,
2. 그 응답 자신의 인증 복구 목록(`resume`)이 응답 처리 직전에 만들어진 경우.

이때 사용자가 그 사이(같은 연결에서 다음 프레임이 오기 전) 다시 누르면 두 번째 응답이 나간다. 서버는 두 번째 응답을 기존 1회 처리 규칙에 따라 `unavailable`로 답하고, 초대 상태는 바뀌지 않는다.

## 3. 수정 전후

R4 구현을 임시로 되돌려 실행한 뒤 R5로 원복했다(`cmp` 일치).

- 수정 전: [evidence/r5-tests-on-r4.txt](evidence/r5-tests-on-r4.txt)
- 수정 후: [evidence/r5-tests-on-r5.txt](evidence/r5-tests-on-r5.txt)

| 테스트 | R4 | R5 |
|---|---|---|
| **동작 재현**(Codex 조건 그대로): 유효 카드 → 수락/거절 → `AUTH_UNAVAILABLE` → 같은 카드가 든 목록 → 두 번째 응답 | **FAIL**(두 번째 응답 `false`) ×2 | PASS ×2 |
| 모바일: 수락·거절 오류 후 목록 요청 1회 → 응답 가능 복구, 자동 재전송 없음 | FAIL | PASS |
| 모바일: 진행 중 응답은 목록이 와도 대기 유지, 오류 후 보낸 응답은 유지 | FAIL | PASS |
| 모바일: 취소·만료 카드 미복원 | FAIL | PASS |
| 모바일: 오류당 목록 요청 1회(반복 없음), 이전 소켓 프레임 무시 | FAIL | PASS |
| 모바일: 대화상자가 연결의 대기 상태를 사용, 디자인 유지 | FAIL | PASS |
| 서버+실제 클라이언트: 수락 거부(`AUTH_UNAVAILABLE`, 연결 유지) → 다시 수락 → `join` 1회 | FAIL | PASS |
| 서버+실제 클라이언트: 거절 거부 → 다시 거절 → 발신자에게 `declined` | FAIL | PASS |
| 서버+실제 클라이언트: 인증 확인 중인 응답은 두 번째 탭 무시, 응답 1회 | FAIL | PASS |
| 서버+실제 클라이언트: 거부 후 목록 도착 전 취소 → 카드 제거, 복원 없음 | FAIL(R4 클라이언트는 목록을 요청하지 않음) | PASS |
| 서버+실제 클라이언트: 목록 요청도 실패 → 대기 유지·반복 없음 → 앱의 다음 동기화로 복구 | FAIL | PASS |

R4 FAIL의 원인 구분:

- **결함 자체를 보여 주는 것:** 동작 재현 2건. 두 번째 응답이 거부된다.
- **새 필드 때문인 것:** 나머지 다수는 R4에 없는 `state.answering` 필드를 단언하는 부분에서 실패했다.
- **R4가 목록을 요청하지 않아서인 것:** 서버 테스트 중 일부는 R4 클라이언트가 목록 요청을 보내지 않아 대기 조건에서 시간이 초과됐다.

서버+실제 클라이언트 테스트(`apps/server/test/presence-r5.test.ts`)의 구성:

- 실제 lobby와 인증 검증을 쓴다.
- 실제 모바일 `PresenceClient`(`ws` 소켓)를 쓴다.
- 갱신 토큰 확인 실패는 Supabase HTTP 가짜(503)로 만든다.

## 4. 검증 결과

| 항목 | 결과 |
|---|---|
| R5 서버(실제 클라이언트) | **5/5** (2회 연속) |
| R5 모바일(재현 2 + 집중 6) | **8/8** |
| 기존 R4 서버 | 10/10 |
| 기존 R4 모바일 | 3/3 |
| 모바일 presence 집중(R5·R4·기존) | 16/16 + 재현 2 |
| 서버 presence 집중(R5~R1·presence·제한) | 80/80 |
| 인증 만료·세션 인계 집중 | 81/81 |
| 서버 전체 | 826/826 |
| 모바일 전체 | 354/354 |
| 9-1 Chrome E2E(대화상자 변경 확인) | 21/21 · [e2e/e2e-result.json](e2e/e2e-result.json) |
| TypeScript · web export · release · `git diff --check` | PASS |
| 로컬 사용자 테스트 서버 | R5 코드로 재시작 · `http://127.0.0.1:8191/?user=A`~`E` |

- 서버 전체, 모바일 전체, Chrome E2E는 공유 코드(`presence.ts`, 대화상자)가 바뀌어 다시 확인했다.
- 4인 게임 E2E는 게임 경로를 바꾸지 않아 다시 실행하지 않았다. R3 PASS를 참조한다.

## 5. 변경 파일 (R5)

- `apps/mobile/src/services/presenceClient.ts`: 응답 대기 관리, 오류 후 목록 요청 1회, 목록 기준 해제, `answering` 상태 필드.
- `apps/mobile/src/components/GameInviteDialog.tsx`: 대기 판정을 연결 상태로 변경. 디자인 변경 없음.
- `apps/server/src/presence.ts`: 동기화 요청에도 기존 `inviteList` 전송(공통 함수 `inviteList`).
- 신규 테스트:
  - `apps/server/test/presence-r5.test.ts`
  - `apps/mobile/test/presence-client-r5.test.cjs`
  - `apps/mobile/test/presence-client-r5-repro.test.cjs`
- 다음은 변경하지 않았다: 공유 타입, lobby, 인증, 게임 규칙·정산, UI 디자인.

## 6. 미검증 (10단계 필수)

- 실제 Supabase 일시 장애
- 실기기, 설치형 PWA, 백그라운드 전환, 스크린리더

## 7. 최종 마감 (2026-12-15)

사용자가 [Codex R5 최종 독립 검증](../codex-r5/README.md) PASS를 승인했다.

- FT-FEAT-016 VERIFIED(로컬 범위) 유지, FT-FEAT-017 VERIFIED(로컬 범위) 전환. 9-1 전체 완료(조건부, 로컬 검증 범위).
- 최종 집계: 서버 826/826 · 모바일 354/354 · Chrome E2E 21/21 · presence 집중 80/80 · 인증·세션 인계 집중 81/81 · R5 서버 5/5·모바일 8/8 · Codex R5 독립 서버 15/15·모바일 11/11 · TypeScript·export·release·diff-check PASS · 4인 게임 E2E R3 PASS 참조.
- 사용자 승인 정책으로 기록: 최종 친구 관계 RPC 스냅숏 이후 발생한 미관측 외부 DB 변경, 서버 단일 처리가 보장되는 중복 응답 경합(2절).
- 10단계 필수: 실제 Supabase RPC, iOS·Android 실기기, 설치형 PWA, 백그라운드, 스크린리더.
- 마감 작업에서 제품 코드 수정과 전체 테스트 재실행은 하지 않았다. 9-1 변경만 `feature/seat-management`에 커밋·push했다. main 병합, Pages·Railway 배포, 운영 Supabase·DB 변경은 없다. 9-2 미착수.

### 7.1 CI 실패 수정 (2026-12-15)

- 원인: 최초 push `567cbfe`의 GitHub Actions Check project 실패: `apps/mobile/test/presence-client.test.cjs:135`가 `../src/services/roomClient.ts`를 읽었으나 실제 파일은 `RoomClient.ts`다. 대소문자를 구분하지 않는 Windows 로컬(모바일 354/354)에서는 통과했고 Linux CI에서 ENOENT로 모바일 테스트 1건이 실패했다. Verify server image는 성공.
- 수정: 테스트 경로만 `RoomClient.ts`로 수정(제품 코드 무변경). 9-1 추가·변경 테스트 11개 파일과 E2E 스크립트의 경로 리터럴 56개를 대소문자 정확 일치로 검사해 불일치 0(수정 전 파일은 1건 검출). 관련 모바일 테스트 46/46, `git diff --check` 통과. 커밋 `fix(test): correct RoomClient filename casing for Linux CI`. FT-FEAT-016·017 VERIFIED(로컬 범위) 유지.
