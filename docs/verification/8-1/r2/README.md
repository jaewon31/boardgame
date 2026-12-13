# 8-1 R2 — C81-04-R1 네이티브 seek 경합 최종 수정

- 기준: 브랜치 `feature/seat-management`, HEAD `e1dcac2` + 8-1·R1 미커밋 · 작업 2026-12-13 Claude Code · **미커밋 · 배포 없음 · 사용자 검수 대기**
- 근거: [Codex R1 독립 검증](../codex-review-r1/REPORT.md) C81-04-R1(P2). C81-01~03, FT-ANIM-018·019 PASS 판정은 수용했다.
- 상태: FT-ANIM-017·018·019 `IMPLEMENTED` 유지.
- 변경 범위: `apps/mobile/src/services/uiSound.ts`(네이티브 `playAfterSeek`)와 `apps/mobile/test/ui-sound.test.cjs`만.
- 유지: 클릭 A 에셋·gain 0.25, 80 ms 기준, 웹 재생 경로, 게임 사운드를 바꾸지 않았다. [R1](../r1/README.md)·Codex 보고서 원본은 수정하지 않았다.
- 실기기(iOS·Android)는 **미검증**이다. 아래 결과는 위치를 기록하는 스텁 플레이어로 확인한 것이다.

## 1. 원인과 수정

- **원인(R1):** seek가 80 ms 넘게 끝나지 않으면 다음 누름이 **같은 플레이어**에 새 seek를 시작했다. `seekId` 비교는 이전 Promise의 후속 `play`만 막는다. iOS에서 늦게 진입한 이전 네이티브 seek가 최신 클릭의 재생 위치를 바꾸는 것까지는 막지 못한다. Codex는 18 ms까지 진행한 최신 클릭이 0 ms로 되돌아가는 경로를 재현했다.
- **수정:** 플레이어당 미완료 seek를 최대 1개로 제한한다.
  - seek가 끝나기 전 누름은 경과 시간과 관계없이 그 seek에 합류하고, 최신 누름 시각과 유효 의도만 갱신한다. 새 seek는 시작하지 않는다.
  - 완료 시점에 다음을 모두 만족하면 0초부터 1회 재생한다.
    - 최신 누름으로부터 80 ms 이내
    - 그 누름 이후 `stop`·`release`가 없음
    - UI 효과음 ON, 같은 플레이어
  - 80 ms를 넘기면 재생하지 않는다. 80 ms는 **누름의 만료 조건**이며, seek를 버리고 새로 시작하는 조건이 아니다(R1의 "버림" 분기 삭제).
  - 음소거·백그라운드(`configure` off·`stop`)는 누름 의도만 취소한다(epoch). 미완료 seek 추적은 유지하므로 복귀 후 누름도 그 seek에 합류한다. 복귀 뒤 새 누름이 없으면 그 seek가 끝나도 재생하지 않는다.
  - `release`(계정 변경·unmount)는 플레이어를 버리면서 seek 추적을 지운다. 해제된 플레이어의 완료는 seek id가 달라 아무것도 하지 않는다. 새 플레이어는 자기 seek를 따로 가진다.
  - seek 실패는 재생 없이 추적을 풀어, 다음 정상 누름이 새 seek로 동작한다.
  - 별도 타이머·자동 재시도·대기열·추가 플레이어 없음. seek가 끝나지 않으면 그동안 클릭이 빠지는 쪽을 택했다(늦은 클릭·위치 경합 방지 우선).
- 웹(`waitSeek` 끔)은 바뀌지 않았다. 사용자 제스처 안에서 `pause → seekTo(0) → play`를 동기로 실행한다.

## 2. 수정 전후 재현 (ui-sound 시험, R1 코드와 R2 코드에 같은 시험 실행)

| 시험 | R1 코드 | R2 코드 |
| --- | --- | --- |
| 첫 seek 중 240 ms 연속 누름(80 ms 초과 포함): **seekTo 호출 1개**, 완료 전 재생 0, 최신 누름 30 ms 후 완료 → `play@0` 1회, 완료 뒤 다음 누름만 새 seek | FAIL(80 ms 넘은 누름이 두 번째 seek 시작) | PASS |
| Codex 경로: 누름 1 → seek A, 90 ms 뒤 누름 2, 최신 seek 완료 → 재생, 위치 18 ms, 이전 seek 완료 → **위치 18 ms 유지**·seek 1개·위치 기록 `[seek 0, playing 0.018]` | FAIL(위치 0으로 되돌아감, seek 2개) | PASS |
| 음소거·백그라운드(`configure` off·`stop`) 후 복귀, 80 ms 넘은 새 누름: **seek 중첩 없음**(1개)·1회 재생 / 복귀 후 새 누름 없음: 무음, 완료 뒤 누름은 새 seek | FAIL(복귀 후 누름이 두 번째 seek 시작) | PASS |
| 최신 누름 기준 81 ms 뒤 완료: 재생 없음·seek 추가 없음, 다음 누름 정상 | PASS(회귀 방지) | PASS |

R1 시험 "늦거나 버려진 seek · 역순 완료"는 R1의 버림 정책(seek 3개)을 단언했다. 플레이 횟수만 보던 약한 단언이었으므로, 위 R2 시험 4개(seek 호출 수·재생 위치·위치 기록 단언)로 바꿨다. R1의 나머지 네이티브 시험(완료 후 재생·0초 시작, 음소거·백그라운드·release·계정 변경·seek 실패·예외)과 웹 동기 재생 시험은 그대로 통과한다.

## 3. 실행 결과

| 명령 | 결과 |
| --- | --- |
| `node --test test/ui-sound.test.cjs` (apps/mobile) | 19/19 (R1 16 − 대체 1 + 신규 4) |
| `node --test test/ui-sound.test.cjs test/audio-hook.test.cjs test/audio-init.test.cjs` | 66/66 |
| `npm run typecheck` · `git diff --check` | 통과 |

재사용(관련 코드 무변경, 이번에 다시 실행하지 않음):
- 모바일 전체 264/264(R1, 이번 시험 수 변화를 반영하면 267개가 되지만 전체는 다시 실행하지 않음)
- 서버 743/743
- R1 E2E 7/7, 8-1 E2E 48/48(웹 경로 무변경)
- 웹 export·릴리스 검사

## 4. 미검증

- iOS(AVPlayer)·Android(ExoPlayer) 실기기에서 seek 완료 시간, 빠른 연속 탭의 실제 위치, seek가 오래 걸릴 때 클릭이 빠지는 빈도.
- 실제 OS 백그라운드 전환 중 seek 완료.
- 사람이 듣는 확인.
