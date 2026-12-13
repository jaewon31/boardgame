# Table Mate 8-1 최종 독립 검증

2026-12-13 KST · `feature/seat-management` · 기준/HEAD `e1dcac2` · 미커밋 구현

**8-1 최종 마감 보류.** P0/P1은 확인되지 않았다. 클릭음과 설정의 필수 동작에 직접 관련된 P2를 확인했다. 사용자 승인 후보 A의 음색·음량은 재평가하지 않았으며, 파일과 gain을 확인했다.

| 항목 | 판정 | 근거 |
| --- | --- | --- |
| FT-ANIM-017 버튼 클릭음 | **FAIL** | 공통 버튼 단일 재생, 취소·비활성 무음, 예약 클릭, Chrome 연속 재시작 통과. 수동 리버 공개에서 클릭+게임음이 재현됐다. Android 시스템 클릭 중복 경로와 비동기 seek 재시작 결함도 확인했다. |
| FT-ANIM-018 기존 게임 효과음 | **PASS** | 16종 게임음과 gain 유지. 최대 5개 게임 레인, 플랍 효과음 1회, 카드 표시 이벤트 재시작, 팟→승리→셔플 순서, S81-01 복원 경고 검증 통과. |
| FT-ANIM-019 사운드 설정 | **FAIL** | 독립 토글, 저장·이관, 아이콘 및 배경 음악 UI 제거 통과. 빠른 백그라운드 복귀 뒤 UI가 ON 상태로 표시되면서 클릭이 꺼지는 경합이 재현됐다. Android 시스템 클릭도 앱 음소거의 영향을 받지 않는 경로가 있다. |

## 결함

### C81-01 · P2 · 빠르게 복귀하면 UI 효과음이 꺼진 채 남음

- **조건과 근거** UI 효과음 ON 상태에서 React가 중간 상태를 커밋하기 전에 `background → active` 알림을 처리한다. 기존 오디오 훅의 배치 시험 하니스로 실제 `useGameAudio`를 실행했다. 전환 전 `uiClick.active=true`, 백그라운드 즉시 `false`, 최종 활성 렌더와 flush 후에도 **false**가 남았다. 기존 배치 회귀는 게임 플레이어만 확인하므로 통과한다. 이 실행은 AppState/React 경계 제어 재현이며 OS에서 발생하는 빈도는 측정하지 않았다.
- **원인** 백그라운드 콜백은 서비스를 즉시 꺼 버린다. 활성 콜백은 게임 스케줄러를 복구하고, UI는 `[clicking, level]` layout effect에 맡긴다. 두 이벤트가 배치되면 커밋 전후 의존성이 같아 그 effect가 다시 실행되지 않는다.
- **정책과 최소 수정** UI ON이고 활성 상태이면 다음 버튼 입력에서 클릭이 재생돼야 한다. 활성 AppState 콜백에서도 최신 설정과 앱 상태로 UI 게이트를 동기화하고 배치 회귀에 UI 단언을 추가한다. **최종 로컬 마감 차단.** [useGameAudio.ts](../../../../apps/mobile/src/hooks/useGameAudio.ts#L144)

### C81-02 · P2 · 수동 리버 공개가 UI 클릭과 게임음을 함께 요청

- **조건과 근거** 고정 덱 HU 올인으로 스퀴즈에 진입하고 `모두에게 리버 공개`를 한 번 눌렀다. 실제 Chrome의 `HTMLMediaElement.play()`에서 **UI 클릭 1회와 게임 재생 2회**를 기록했다. 이벤트 관측에서 해당 핸드의 리버 효과음은 한 번이었다. WS 공개 요청은 한 번이며 상대 보드 동기화와 칩 보존은 정상이다.
- **정책과 최소 수정** 실제 공개 실행은 기존 게임음을 유지하며 UI 클릭을 배제하는 정책에 해당한다. 수동 공개의 `TableButton`에 기존 `clickSound={false}`를 적용하고 공개 호출과 오디오를 함께 단언한다. **최종 로컬 마감 차단.** [RiverSqueeze.tsx](../../../../apps/mobile/src/components/RiverSqueeze.tsx#L97) · [8-1 정책](../../../decisions.md)

### C81-03 · P2 · 일부 Android 버튼이 시스템 클릭과 UI 클릭을 함께 실행

- **조건과 근거** 시스템 터치음이 켜진 Android 네이티브에서 홈 게임 선택, 팟·승률 상세, 친구 탭 등 신규 `withUiClick` 버튼을 터치한다. 해당 raw `Pressable`은 `android_disableSound`가 없다. 설치된 React Native의 `Pressability.js:749–759`는 이 경우 `SoundManager.playTouchSound()` 뒤에 앱 `onPress`를 호출한다. 앱의 전체/UI OFF는 앱 클릭만 차단하므로 동일 경로에 시스템 클릭이 남는다. Android 실기기에서 실제 음량이나 이중음은 청취하지 않았다. 코드에 두 독립 호출 경로가 존재하며 OS 대화상자 예외와는 별개다.
- **정책과 최소 수정** 앱이 관리하는 클릭은 조작당 한 번이며 앱 음소거가 이를 제어해야 한다. 신규 UI 래퍼를 쓰는 raw 버튼에 공통 버튼과 같은 `android_disableSound`를 적용하고 Android prop 검사를 추가한다. **Android 대상 마감 차단.** [HomeScreen.tsx](../../../../apps/mobile/src/screens/HomeScreen.tsx#L88) · [GameInformation.tsx](../../../../apps/mobile/src/components/GameInformation.tsx#L41) · [GemSurface.tsx](../../../../apps/mobile/src/design/GemSurface.tsx#L88)

### C81-04 · P2 · 비동기 seek에서 두 번째 클릭이 0초부터 시작한다는 보장이 없음

- **조건과 근거** `seekTo(0)`이 비동기로 실제 위치를 반영하는 플레이어에서 30ms 후 다시 클릭했다. 제품 `UiClick`과 유효한 비동기 포트를 실행한 결과 **play 시작 위치 [0, 0.030]초**였다. 그 뒤 stop/release하고 seek를 완료해도 새 play 호출이 생기지는 않았다. Chrome의 Expo web 구현은 await 전에 `currentTime`을 대입하므로 실제 Chrome에서는 여섯 번 모두 0초였다. 설치된 Expo iOS 구현 `AudioModule.swift:300`, `AudioPlayer.swift:198`은 비동기 AVPlayer seek를 사용하므로 Chrome의 동기 전제를 공유하지 않는다. 기기에서 들리는 영향은 미검증이다.
- **정책과 최소 수정** 빠른 연속 조작은 단일 음성을 0초부터 재시작해야 하며 지연 클릭은 없어야 한다. 웹 사용자 제스처 내 동기 실행은 유지하고, 네이티브 재시작은 seek 순서를 보장하는 경로와 최신 조작·정지·해제 판별을 사용한다. 늦거나 무효화된 완료는 재생하지 않는다. **네이티브 재시작 보장 미충족.** [uiSound.ts](../../../../apps/mobile/src/services/uiSound.ts#L63)

## 검증 근거

- **에셋.** 저장소 밖 임시 위치로 출력만 돌려 생성기를 두 번 실행했다. 두 파일 모두 기존 WAV와 바이트 일치. **4,014 bytes, 약 45.01ms, 44.1kHz mono PCM16, gain 0.25**. SHA-256 `43555a4c7b61dee5bc55fc12e9b94ebfd0d6805d18619e0c56bf7812311f354f`. 기존 게임 WAV와 카탈로그, 스케줄러는 기준 커밋과 동일하다. [생성기](../../../../scripts/generate-ui-click.cjs)
- **버튼과 웹 로딩.** 공통 래퍼는 하나의 `Pressable`에서 클릭을 발생시킨다. 액션 바의 폴드·체크·콜, 확정 레이즈·올인, 일반 카드 공개·숨기기는 게임음 전용이다. 예약·취소는 클릭하며 PLAY-02 자동 취소 상태 반영은 클릭을 호출하지 않는다. Chrome E2E의 짧은 연속 누름 6회는 각각 0초부터 재생 요청했고 UI 플레이어는 1개였다. 별도 Chrome 사용자 제스처 필수 정책에서 실제 CDP `touchCancel`은 재생 0·방 생성 0, 뒤이은 유효 터치는 재생 Promise 성공 1·방 생성 1이었다. 로드 전 클릭은 버리고 실패가 버튼 핸들러로 전파되지 않는 단위 검사를 확인했다.
- **설정과 자원.** 전체 OFF 즉시 정지, 개별 상태를 보존한 재활성화, 게임과 UI 독립 토글, 저장·새로고침, 기존 `table-audio` 이관, 음소거 아이콘, 배경 음악·준비 중 제거 확인. 방 밖 게임 플레이어 16개 생성 금지, UI 1개, 앱 유휴 tick 0, 게임 풀 단계적 준비·재사용, 정상 백그라운드 정지와 복귀 후 과거 클릭 무재생, 계정 변경·unmount 해제를 확인했다. 배치 전환 및 비동기 재시작의 별도 결과는 위 결함에 기록했다.
- **게임음과 S81-01.** 5개 레인 각각 최대 1개로 UI 독립 1개를 합하면 최대 6개다. 플랍 0/100/200ms 모션과 효과음 1회, 카드 공개·숨기기·재공개 이벤트별 즉시 재시작, 결과 레인의 팟→승리→셔플 방침을 회귀로 확인했다. 복원 시 남은 시간이 5초 초과면 이후 임계점에서 경고 1회, 이미 5초 이하라면 과거 경고나 만료 후 catch-up 없음. 복원 스냅샷은 무음이다. [SoundEvents](../../../../apps/mobile/src/services/soundEvents.ts#L13) · [회귀](../../../../apps/server/test/soundEvents.test.ts)
- **기존 테스트 변경.** 7-2-2 생성 수에서 새 UI 플레이어를 분리하여 기존 게임 플레이어 0/16·지연 준비·타이머 단언을 유지했다. 디자인/화면 스텁은 새 props와 import를 연결한다. 사운드 설정은 승인된 3행과 UI 활성화에 맞춰 단언했고 fold-reveal 및 복원 경고는 검사를 추가했다. 기존 핵심 단언 약화는 확인되지 않았다. 기존 배치 검사의 UI 공백은 C81-01, 필수 수동 리버 버튼의 오디오 공백은 C81-02에서 확인했다.

| 실행 | 결과 |
| --- | --- |
| 모바일 `ui-sound`, `audio-init`, `audio-hook`, `sound-settings`, `render-clock`, `fold-reveal` | **69/69** |
| 서버 `soundEvents`, `audioScheduler`, `cardPresentation` | **39/39** |
| `test-sound-8-1-e2e.cjs` | **48/48**. 기존 증거를 보존하려 출력은 임시 경로로 지정했다. esbuild의 Windows junction 접근 문제를 피하도록 동일 체크아웃 shared 소스 alias를 메모리에서 지정했다. 기존 E2E는 기본적으로 재생 호출을 측정하며 실제 청취는 별도다. |
| 독립 추가 실행 | 배치 복귀 실패 재현, 지연 seek 오프셋 재현, Chrome 수동 리버 중복 재생 요청 재현, 사용자 제스처 필수 Chrome 취소·유효 터치 통과 |
| TypeScript · `git diff --check HEAD` | 통과. 일부 기존 작업본 줄바꿈 경고만 표시 |

서버 743/743, 모바일 257/257 및 웹 빌드·릴리스 근거는 [구현 보고](../README.md)를 활용했다. 전체 스위트·웹 빌드·벤치마크·soak는 반복하지 않았다. 승인된 예외인 배경 음악 개발 취소, Enter 제출, OS 대화상자 클릭, 카드 뒤집기 페이드아웃, 취향에 따른 에셋·볼륨 변경은 결함 판정에서 제외했다.

실기기 후속은 iOS Safari·설치형 PWA의 사용자 제스처 및 OS 볼륨, iOS/Android 네이티브의 첫 터치 로드와 빠른 재시작, Android 시스템 터치음 상태별 청취, OS 백그라운드 복귀와 접근성 활성화, 게임음과 UI의 혼합 청취다. 위에서 재현한 코드 동작과 별도로 실제 기기에서의 발생 빈도와 청취 영향을 확인할 범위다.

검증 시작과 종료에 `apps`, `packages`, `scripts` 및 `assets` 범위의 Git 추적·미추적 파일 **433개**를 같은 지속 작업 공간의 `tm81-BEGIN.sha256`, `tm81-END.sha256`으로 저장했다. 두 목록의 SHA-256은 모두 `36DAE92E2DFAAEE0C73C9BD69FA45C8E57723848E8FEF360148C5CA9C87B6436`로 일치했다. 제품·기존 테스트·스크립트·에셋과 Claude 자료를 유지했다. 커밋·push·배포·운영 DB 변경 및 8-2 착수는 없었다.

