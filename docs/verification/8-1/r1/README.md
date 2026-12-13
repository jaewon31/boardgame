# 8-1 R1 — Codex 독립 검증 결함 C81-01~04 수정

- 기준: 브랜치 `feature/seat-management`, HEAD `e1dcac2` + 8-1 미커밋 구현 · 작업 2026-12-13 Claude Code · **미커밋 · 배포 없음 · 사용자 검수 대기**
- 근거: [Codex 독립 검증](../codex-review/REPORT.md)의 C81-01~04(P2). FT-ANIM-018 기존 게임 효과음 PASS 판정은 수용했다.
- 상태: FT-ANIM-017·018·019 `IMPLEMENTED` 유지(`VERIFIED` 아님).
- 변경 금지 항목 유지: 클릭음 A 에셋(45 ms·4,014 바이트, sha256 `43555a4c7b61dee5…`)과 gain 0.25, 16종 게임 효과음·gain·레인 정책, S81-01 수정. 배경 음악 재도입·UI 재디자인·8-2는 하지 않았다. [구현 검증 자료](../README.md)와 Codex 보고서 원본은 수정하지 않았다.
- 환경: Windows 11, Node 24.19.0, Playwright Chrome(headless, 127.0.0.1). 실기기(Android·iOS)와 사람이 듣는 확인은 **수행하지 않았다**. 아래 C81-03·C81-04의 네이티브 결과는 코드·prop·스텁 플레이어 검증이다.

## 1. 결함별 수정 전후

### C81-01 빠른 백그라운드 복귀 후 UI 클릭이 꺼진 채 남음

- **원인:** 백그라운드 콜백은 클릭 서비스를 즉시 끈다. UI 클릭을 다시 켜는 곳은 `[clicking, level]` layout effect뿐이었다. `background → active`가 한 렌더 배치에 들어가면 커밋 전후 의존성이 같아 effect가 다시 실행되지 않는다. 같은 구조라 **음소거 → 해제**, **UI OFF → ON**을 한 배치에서 할 때도 같은 일이 생겼다(리뷰에서 함께 확인).
- **수정(`useGameAudio.ts`):** 최신 설정·앱 상태 ref(`gate`)에 `uiEnabled`·`active`를 더했다. 클릭 게이트 계산을 `syncClick()` 하나로 모았고, 다음 네 곳에서 부른다.
  - layout effect(기존 경로)
  - AppState `active` 콜백
  - `setMuted`
  - `setUiEnabled`

  백그라운드 콜백은 여전히 즉시 끈다(`gate.active=false` 후 정지). 전체 OFF 또는 UI OFF이면 복귀 후에도 꺼진 상태다. 대기열이 없으므로 과거 클릭을 복원하거나 지연 재생하지 않는다. 게임 스케줄러 코드는 바꾸지 않았다.
- **수정 전:** 기존 배치 회귀에 UI 단언을 추가하니 실패했다(`uiClick.active`가 false로 남음). 신규 OFF/배치 시험도 실패했다.
- **수정 후:** 두 시험 모두 통과한다. 복귀 직후 클릭 0회, 다음 누름에서 1회, UI 플레이어 1개.

### C81-02 수동 리버 공개에서 UI 클릭과 게임음이 함께 재생됨

- **수정(`RiverSqueeze.tsx`):** "모두에게 리버 공개" `TableButton`에 기존 `clickSound={false}`를 적용했다. 공개 처리(`reveal`), 드래그 완전 공개, 시간 초과 자동 공개는 그대로다.
- **수정 전(같은 신규 E2E, 수정만 되돌려 실행):** 누른 뒤 재생 요청 `["ui-click","deal-user"]`, UI 클릭 1회 → FAIL. 나머지 6항목은 통과했다.
- **수정 후:** 재생 요청 `["deal-user"]`. Chrome E2E 7/7:
  - UI 클릭 0회
  - riverReveal(deal-user) 1회
  - `revealRiver` 요청 1회
  - 상대 화면 보드 5장
  - 정산 완료·칩 보존(2000 → 2000)
  - 이후 팟 획득음 정상 요청
  - 페이지 오류 0

### C81-03 Android 시스템 클릭음 중복

설치된 React Native `Pressability.js:749–759`는 `android_disableSound`가 없으면 Android에서 `SoundManager.playTouchSound()` 다음에 `onPress`를 부른다. 앱 전체 OFF·UI OFF는 이 시스템 소리를 막지 못한다.

- **조사:** `src` 전체에서 raw `Pressable`/`Touchable*` 여는 태그 26개를 모두 확인했다. Touchable 계열은 없다. 나머지 탭 요소는 공통 `Button`(GemSurface)이라 이미 설정돼 있다. **누락 14개:**

  | 구분 | 위치 |
  | --- | --- |
  | `withUiClick` 사용(앱 클릭 + 시스템 클릭 중복) 10 | `GameInformation.tsx` 팟 상세·올인 승률 상세 · `PokerTable.tsx` 래빗 헌팅 · `Reactions.tsx` 이모티콘 선택 · `TableChat.tsx` 이전 메시지 · `FriendComparisonScreen.tsx` 비교 슬롯·대상 선택 · `FriendsScreen.tsx` 탭·더보기 · `HomeScreen.tsx` 게임 선택 |
  | 앱 클릭 없음(시스템 클릭이 앱 음소거 우회) 4 | `RaiseSheet.tsx` 금액 입력칸 · `Reactions.tsx` 바깥 닫기 · `SideMenu.tsx` 메뉴 바깥 닫기 · `TableChat.tsx` 채팅 바깥 닫기 |

  게임음 전용 실제 액션 경로(액션 바 폴드·체크·콜·레이즈 확정, 올인 확인, 카드 공개·숨기기 `show-card`, `FoldRevealCard`, 리버 공개 버튼)는 이미 `android_disableSound`가 있었다(공통 버튼 또는 개별 지정). 누락은 없었다.
- **수정:** 14개 태그에 `android_disableSound`만 추가했다. 핸들러·레이아웃·접근성·키보드 동작은 바꾸지 않았다. 네이티브 OS 대화상자(`Alert`)는 기존 예외 그대로다.
- **수정 전:** 스캔 결과 26개 중 14개 누락. **수정 후:** 누락 0, 신규 prop 검사 통과.
- **미검증:** Android 실기기에서 시스템 터치음 설정별로 실제로 들리는지는 확인하지 않았다(코드·prop 검증만).

### C81-04 비동기 seek 재시작 순서

- **수정(`uiSound.ts`):** `configure`에 `waitSeek`를 추가했다. `useGameAudio`가 `Platform.OS !== 'web'`으로 넘긴다.
  - **웹(waitSeek 끔):** 기존 그대로 같은 호출 안에서 `pause → seekTo(0) → play`(사용자 제스처 유지, await 없음).
  - **네이티브(waitSeek 켬):**
    - 즉시 `pause`로 이전 소리를 멈추고, `seekTo(0)` 완료 후에만 `play`한다.
    - seek 진행 중 누름은 그 seek에 합류한다. 두 번째 seek가 없으므로 재생 시작 뒤 위치를 바꾸지 않고, 대기열도 없어 재생은 최대 1회다.
    - 완료 시점에 유효해야만 재생한다.
      - 가장 최근 누름 이후 `stop`·`release`가 없을 것(epoch 비교)
      - 여전히 ON이고 같은(해제되지 않은) 플레이어일 것
      - 최근 누름으로부터 `UI_SEEK_STALE_MS` 이내일 것
    - `UI_SEEK_STALE_MS`를 넘겨도 끝나지 않은 seek는 버린다. 다음 누름이 새 seek를 시작하고, 옛 seek의 늦은 완료는 무시한다(seek id 비교).
    - seek 실패·동기 예외·재생 예외는 재생하지 않고 내부에서 처리한다. 버튼 동작은 막지 않는다.
- **유효 시간 `UI_SEEK_STALE_MS = 80 ms`:** 기존 정책("늦게 들리는 클릭 금지, 준비 안 됐으면 건너뜀")을 따른다. 클릭 길이가 45 ms라 80 ms보다 늦은 소리는 누른 동작과 분리돼 들린다고 판단했다. 로컬 파일 seek는 보통 이보다 짧을 것으로 보지만 **실기기 측정값이 아니다.** 상시 타이머 없이 완료 시점의 시각 비교만 한다.
- 음소거·백그라운드(`configure` off·`stop`), 계정 변경·unmount(`release`) 이후 완료된 요청은 재생하지 않는다. 해제된 플레이어는 다시 호출하지 않는다(스텁이 해제 후 호출 시 예외를 내도록 만들어 확인). UI 플레이어는 최대 1개, 서비스 소스에 타이머 없음.
- **수정 전(재생 대기 분기만 꺼서 실행):** 네이티브 시험 3개 실패. seek 완료 전에 재생되고(`play@0.03` 등), 늦은·중단된 seek와 정지 후 재생이 일어났다.
- **수정 후:** 통과. 웹 동기 재생 시험은 수정 전후 모두 통과한다(회귀 방지용).

## 2. 신규·확장 시험

| 결함 | 시험 | 수정 전 | 수정 후 |
| --- | --- | --- | --- |
| C81-01 | `audio-hook` 기존 배치 회귀에 UI 활성·복귀 후 무음·다음 클릭 1회·플레이어 1개 단언 추가 | FAIL | PASS |
| C81-01 | `audio-hook` 신규: 전체 OFF·UI OFF로 배치 복귀 시 무음, 배치 음소거→해제·UI OFF→ON 복원 | FAIL | PASS |
| C81-02 | `scripts/test-sound-8-1-r1-e2e.cjs`(신규, Chrome 2브라우저, 고정 덱 HU 올인 → 스퀴즈 → 수동 공개) | 6/7 (UI 클릭 1) | 7/7 |
| C81-02 | `ui-sound` 신규: 리버 공개 버튼 `clickSound={false}`·핸들러 그대로 | — | PASS |
| C81-03 | `ui-sound` 신규: raw Pressable 26개 전부 `android_disableSound` | 누락 14(스캔) | PASS |
| C81-04 | `ui-sound` 신규 3: seek 완료 전 연속 클릭·0초 시작·최신 1회 / 늦은·중단된 seek·역순 완료 / seek 중 음소거·백그라운드·release·계정 변경·seek 실패·예외 | FAIL 3 | PASS |
| C81-04 | `ui-sound` 신규: 웹 동기 재생(await 없음)·동기 seek·타이머 없음 | PASS | PASS |

하니스 변경: `audio-hook`·`audio-init`·`render-clock`의 `react-native` 스텁에 `Platform: { OS: 'web' }` 추가(훅이 `Platform`을 읽음 → 기존 기대값은 웹 경로 그대로), `audio-hook` 하니스가 UI 플레이어 목록을 반환. 기존 단언은 삭제·완화하지 않았다.

## 3. 실행 결과

| 명령 | 결과 |
| --- | --- |
| `node --test test/ui-sound.test.cjs test/audio-init.test.cjs test/audio-hook.test.cjs test/render-clock.test.cjs test/sound-settings.test.cjs test/fold-reveal.test.cjs` (apps/mobile) | 76/76 (기존 69 + 신규 7) |
| `node --test test/game-ui.test.cjs test/play-7-5.test.cjs` (리버 공개 관련) | 13/13 |
| `node --test test/*.test.cjs` (apps/mobile 전체) | 264/264 (기존 257 + 신규 7) |
| `node scripts/test-sound-8-1-r1-e2e.cjs` | 7/7 |
| `node scripts/test-sound-8-1-e2e.cjs` | 48/48 |
| `npm run typecheck` | 0 오류 |
| `export:web` · `check-web-release apps/mobile/dist` · `git diff --check` | 통과 (배포 없음) |
| 서버 | R1에서 서버 제품 코드·서버 시험 변경 없음 → 8-1 구현 때 743/743 재사용 |

전체 E2E 반복·성능 벤치마크·soak는 제외했다(지시 범위). 로컬 청취 서버(127.0.0.1:8181)는 R1 코드로 다시 띄웠다.

## 4. 변경 파일 (R1)

- 앱:
  - `src/hooks/useGameAudio.ts`(C81-01, C81-04 연결)
  - `src/services/uiSound.ts`(C81-04)
  - `src/components/RiverSqueeze.tsx`(C81-02)
  - `src/components/GameInformation.tsx`·`PokerTable.tsx`·`RaiseSheet.tsx`·`Reactions.tsx`·`SideMenu.tsx`·`TableChat.tsx`, `src/screens/FriendComparisonScreen.tsx`·`FriendsScreen.tsx`·`HomeScreen.tsx`(C81-03, prop 추가만)
- 시험: `test/ui-sound.test.cjs`, `test/audio-hook.test.cjs`, `test/audio-init.test.cjs`·`test/render-clock.test.cjs`(스텁만), 신규 `scripts/test-sound-8-1-r1-e2e.cjs`
- 문서: 이 문서, 체크리스트·PROJECT_STATUS·HANDOFF·testing·decisions 해당 줄

## 5. 미검증

- Android 실기기: 시스템 터치음 ON 상태에서 버튼당 소리 1개인지, 전체·UI OFF에서 시스템 클릭이 없는지.
- iOS·Android 네이티브: 실제 AVPlayer/ExoPlayer의 seek 완료 시간과 80 ms 기준이 맞는지, 빠른 연속 탭에서 실제로 0초부터 들리는지, 늦은 seek로 클릭이 빠지는 빈도.
- 실제 OS 백그라운드↔복귀(이번 검증은 React 배치 경계를 하니스로 재현한 것).
- 사람이 듣는 확인(이번 수정은 재생 요청과 순서만 확인했다).
