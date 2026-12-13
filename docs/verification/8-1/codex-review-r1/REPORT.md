# Table Mate 8-1 R1 최종 집중 독립 검증

2026-12-13 KST · `feature/seat-management` · HEAD `e1dcac2` · 8-1 및 R1 미커밋 작업본

**8-1 로컬 개발 마감 보류.** C81-01~03은 해결됐다. C81-04 웹은 통과했으나, iOS에서 만료된 네이티브 seek가 최신 재생 위치를 바꾸는 경로가 남아 있다. P0/P1은 확인되지 않았다.

| 항목 | 판정 | 결과 |
| --- | --- | --- |
| C81-01 | PASS | background→active, mute→unmute, UI OFF→ON 동일 배치에서 최신 게이트 복원. 축적된 클릭 재생 0, 복귀 후 첫 유효 클릭 1. 전체 또는 UI 음소거는 복귀 시 유지. 게임 스케줄러 배치 회귀 통과. |
| C81-02 | PASS | 실제 Chrome에서 수동 리버 공개 UI 클릭 0, 리버음 1, WS 요청 1, 상대 보드 5장, 정산 완료 및 칩 2,000 유지, 후속 팟 효과음 요청 확인. |
| C81-03 | PASS | 앱 raw Pressable 26개 전부 `android_disableSound`, Touchable 계열 사용 없음. 공통 버튼과 실제 액션 버튼까지 검사했다. 코드 누락 0. Android 실기기 청취는 별도. |
| C81-04 | **FAIL** | 웹 제스처와 일반 네이티브 seek 완료·취소 게이트는 통과. iOS의 독립 비동기 seek 진입과 실제 재생 위치 변경까지 포함한 경합은 남아 있다. |
| FT-ANIM-017 | **FAIL** | C81-04 네이티브 위치 경합이 남아 있다. |
| FT-ANIM-018 | PASS 유지 | 기존 게임 효과음 판정을 재사용했다. R1은 해당 게임 오디오 스케줄러·카탈로그를 바꾸지 않았다. |
| FT-ANIM-019 | PASS | C81-01 게이트 및 C81-03 앱 음소거 우회 경로 해소. |

## C81-01~03 검증

- **게이트.** 수정된 `useGameAudio`는 AppState 콜백과 음소거·UI 설정 setter에서 동기적으로 최신 ref를 적용한다. 한 배치에서 상태가 원래 값으로 돌아가 layout effect가 재실행되지 않아도 UI가 복구됐다. 음소거 중 복귀와 UI OFF 중 복귀는 계속 무음이다. 아무 버튼도 누르지 않은 복귀 과정에서 재생이 없었고, 이후 첫 클릭은 한 번 재생됐다. 기존 게임 미리 듣기와 백그라운드·복귀 시험도 통과했다. [useGameAudio.ts](../../../../apps/mobile/src/hooks/useGameAudio.ts#L103) · [audio-hook.test.cjs](../../../../apps/mobile/test/audio-hook.test.cjs)
- **수동 리버.** 두 로컬 Chrome 세션과 실제 WS 서버에서 고정 덱으로 올인 스퀴즈를 만들고 수동 공개를 한 번 조작했다. UI 채널 0회, 리버 효과음 요청 1회, 공개 요청 1회, 상대 공개 보드와 정산·팟 음원을 모두 확인했다. 이 E2E는 브라우저 재생 요청을 세며 스피커 출력은 측정하지 않는다. [리버 버튼](../../../../apps/mobile/src/components/RiverSqueeze.tsx#L97) · [Chrome E2E](../../../../scripts/test-sound-8-1-r1-e2e.cjs)
- **Android 시스템 클릭.** raw `Pressable` 26개를 검사하고 `android_disableSound`를 명시적으로 덮어쓰는 앱 호출이 없음을 확인했다. 공통 GemSurface·Metal 버튼과 실제 액션·공개 경로가 포함된다. 설치된 RN Pressability의 Android 시스템 클릭 분기는 이 prop으로 차단된다. R1의 해당 위치 변경은 prop 추가이며 레이아웃·동작·접근성 속성을 바꾸지 않는다. 네이티브 `Alert`는 계속 React Native에서 가져오므로 OS 대화상자 예외가 유지된다. [공통 버튼](../../../../apps/mobile/src/design/GemSurface.tsx#L88) · [raw 버튼 검사](../../../../apps/mobile/test/ui-sound.test.cjs#L383)

## C81-04-R1 · P2 · 만료된 iOS seek가 최신 클릭 재생 위치를 되돌릴 수 있음

**위치.** `playAfterSeek`는 기존 seek가 80ms를 넘기면 **동일 플레이어**에 새 seek를 시작한다. `seekId` 비교는 Promise의 후속 JS 동작만 차단한다. 설치된 Expo Audio 58.0.11의 iOS `AudioModule.swift:300`은 async 클로저로 이를 등록한다. `AudioPlayer.swift:198–215`에서 각 네이티브 호출은 `AVPlayer.seek`를 실행하고 완료 결과 `finished`를 버린 채 Promise를 완료한다. Expo Modules Core의 `ConcurrentFunctionFactories.swift:24`, `ConcurrentFunctionDefinition.swift`와 Expo JSI의 `JavaScriptRuntimeScheduler.swift`는 호출별 비동기 작업을 사용한다. 이 경로에는 동일 플레이어의 `ref.seek` 진입을 순서화하거나 이전 요청을 호출 전에 무효화하는 장치가 없다. [앱 재생 코드](../../../../apps/mobile/src/services/uiSound.ts#L99) · [Swift async 실행 규칙](https://github.com/swiftlang/swift-evolution/blob/main/proposals/0338-clarify-execution-non-actor-async.md)

**독립 위치 재현.** 제품 `UiClick`과 제어된 위치 포트에 첫 요청, 90ms 뒤 두 번째 요청, 최신 seek 완료 후 재생, 이전 완료 순서를 넣었다. 최신 재생 위치를 18ms로 진행한 뒤 이전 작업을 끝냈다.

| 포트 조건 | 네이티브 호출 진입 | 이전 완료 이후 위치 | JS play 호출 |
| --- | --- | --- | --- |
| AVPlayer 취소 계약 모델 | A → B | 18ms 유지 | 1 |
| 순서 제약 없는 대조 포트 | A → B | 0ms | 1 |
| 이전 작업의 네이티브 진입 지연 모델 | B → A | 0ms | 1 |

AVPlayer에서 A가 **이미 진행 중**일 때 B가 진입하면 A를 취소한다. 따라서 이런 조건에서 이전 Promise의 늦은 전달만으로 위치가 되돌아간다는 주장은 성립하지 않는다. 반면 A가 네이티브 seek 호출에 진입하기 전에 지연되고 B가 먼저 완료되면, 이후 진입한 A는 AVPlayer 관점에서 새 명령이 되어 이미 재생 중인 위치를 바꿀 수 있다. 또 A가 B의 진행 중에 진입하면 B가 중단될 수 있지만 Expo는 `finished=false`를 JS로 전달하지 않는다. 이 가능성은 현재 설치 구현의 동시 진입과 완료 상태 소실에서 도출했으며, 실제 iOS 기기에서 지연·역전 빈도나 들리는 증상은 관측하지 않았다. [AVPlayer seek 계약](https://developer.apple.com/documentation/avfoundation/avplayer/seek%28to%3Atolerancebefore%3Atoleranceafter%3Acompletionhandler%3A%29?changes=_5)

Android 설치 경로는 다르다. Expo `AudioModule.kt:739`의 seek는 MAIN 큐에서 `Playable.kt:45`를 거쳐 Media3 1.9.1에 명령을 전달한다. Media3가 재생 스레드 메시지로 seek와 play를 처리하며, JS 완료만 늦게 돌아와 재생 위치를 다시 쓰는 콜백은 발견하지 못했다. 이 검토는 코드 경로 확인이며 Android 실기기 파형 검증은 별도다. [Media3 seek 전달](https://raw.githubusercontent.com/androidx/media/1.9.1/libraries/exoplayer/src/main/java/androidx/media3/exoplayer/ExoPlayerImpl.java) · [Media3 재생 메시지 처리](https://raw.githubusercontent.com/androidx/media/1.9.1/libraries/exoplayer/src/main/java/androidx/media3/exoplayer/ExoPlayerImplInternal.java)

**정책과 최소 수정.** 최신 유효 클릭 하나가 0초에서 시작한 뒤 이전 요청이 이를 중단·되감기하지 않아야 한다. 현재 80ms를 유지하면서 네이티브의 동일 플레이어에 미완료 위치 변경을 둘 이상 보내지 않거나 동등한 원자적 취소를 보장하는 경로가 필요하다. 제때 실행할 수 없는 클릭은 폐기한다. 역순 회귀에서 `play` 횟수와 최신 재생 중 위치를 함께 단언한다. 기존 테스트의 스텁도 늦은 완료가 위치를 0으로 바꾸지만 해당 시점에는 호출 횟수만 단언한다. **iOS 포함 8-1 로컬 마감 차단.** [기존 역순 회귀](../../../../apps/mobile/test/ui-sound.test.cjs#L438)

그 외 네이티브 초기 재시작 순서, 80ms 이내 합류·완료와 초과 폐기, 음소거·background·계정 변경·release 후 후속 JS 재생 차단, seek 실패 격리, UI 플레이어 최대 1개와 유휴 타이머 0은 집중 시험에서 통과했다. 웹은 사용자 제스처 필수 Chrome에서 두 버튼 조작 모두 제스처 안에서 0초로 시작하고 재생 Promise가 성공했다. 클릭음 A는 4,014바이트, SHA-256 `43555a4c7b61dee5bc55fc12e9b94ebfd0d6805d18619e0c56bf7812311f354f`, 설정 gain 0.25, 유효 시간 80ms로 유지됐다.

## 실행·보존·후속

| 실행 | 결과 |
| --- | --- |
| 신규 R1 회귀 포함 `ui-sound`, `audio-hook`, `audio-init`, `render-clock`, `sound-settings`, `fold-reveal` | **76/76** |
| `test-sound-8-1-r1-e2e.cjs` | **7/7**. 임시 출력 경로 및 동일 체크아웃의 shared 경로를 메모리에서 지정하여 기존 자료를 보존하고 Windows junction 제약을 우회했다. |
| 독립 재현 | 사용자 제스처 필수 Chrome 2회 성공. 네이티브 위치 포트 3조건 비교로 이전 요청의 위치 변경 경계를 확인했다. |
| TypeScript · `git diff --check HEAD` | 통과. 작업본 줄바꿈 경고만 표시. |

전체 모바일 264/264, 서버 743/743, 기존 E2E 48/48, 웹 빌드는 [Claude R1 실행 근거](../r1/README.md)를 활용했다. 전체 스위트·기존 전체 E2E·빌드·성능 측정·soak를 반복하지 않았다.

실기기 후속은 iOS/Android의 빠른 연속 탭·seek 80ms 체감, iOS의 네이티브 seek 진입·완료 순서와 재생 위치 관측, Android 시스템 터치음 ON 및 앱 음소거 조합, 실제 OS 백그라운드·복귀, iOS Safari 및 설치형 PWA의 첫 터치와 사용자 제스처 제한이다. 80ms와 승인된 음색·gain은 유지한다.

지속 작업 공간의 `tm81-r1-BEGIN.sha256`과 `tm81-r1-END.sha256`에 제품·기존 테스트·스크립트·에셋 **434개**의 시작·종료 SHA-256을 기록했다. 두 목록 SHA-256은 모두 `EA7534D96CAA944C56FB9A28C99838EC9B49FD180826BA659FAB41A4857FAAE7`이다. 기존 코드·검증 자료 편집, 커밋·push·배포·운영 DB 변경 및 8-2 착수는 없었다.

