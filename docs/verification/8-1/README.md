# 8-1 사운드 최종 개선 검증 자료 (FT-ANIM-017·018·019)

- 기준 커밋 `e1dcac2` (브랜치 `feature/seat-management`) · 작업 2026-12-13 Claude Code · **미커밋 · 배포 없음 · 사용자 검수(청취 포함) 대기**
- 승인 범위: 사용자 최종 승인 A안 — 버튼 클릭음 신규, 기존 게임 효과음 점검·결함 수정, UI 효과음 설정 활성화, **배경 음악 개발 취소·설정 항목 제거**. 칩 이동·정산·올인 애니메이션은 8-2(미착수).
- 상태: FT-ANIM-017·018·019 `IMPLEMENTED`. `VERIFIED` 아님. 클릭음은 **사용자 청취로 후보 A 선택**(2절), 나머지 항목은 사람이 듣는 확인 전이다.
- 환경: Windows 11, Node 24.19.0, Playwright Chrome(headless, 127.0.0.1 로컬 서버). 아래 결과는 **재생 호출 검증**이다. 사람이 듣는 확인과 실기기(iOS Safari·Android·설치형 PWA·네이티브)는 수행하지 않았다.

## 1. 기존 게임 효과음 (16 이벤트 · 11 WAV)

모두 44.1 kHz mono PCM16. 길이·peak·RMS는 파일 실측, 재생 음량은 `playerGain(0.75, gain) = min(0.8, 0.75 × gain × 1.5)`(기본 전체 레벨 0.75). 에셋·gain은 바꾸지 않았다.

| 이벤트 | 에셋 | 길이 | peak / RMS (dBFS) | gain → 재생 음량 | 레인 | 우선순위 | 최대 대기 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| deal | deal-user.wav | 360 ms(재생 1.5배속 ≈ 240 ms) | −3.0 / −22.0 | 0.8 → 0.80 | board | 60 | 500 ms |
| flopReveal·turnReveal·riverReveal | deal-user.wav | 360 ms | −3.0 / −22.0 | 0.8 → 0.80 | board | 60 | 500 ms |
| cardShow | deal-user.wav | 360 ms | −3.0 / −22.0 | 0.8 → 0.80 | flip | 55 | 500 ms |
| check | check-user.wav | 720 ms | −3.0 / −20.1 | 0.65 → 0.73 | action | 40 | 500 ms |
| call·bet | bet-user.wav | 408 ms | −3.0 / −18.0 | 0.8·0.85 → 0.80 | action | 45 | 500 ms |
| raise | raise-user.wav | 768 ms | −3.0 / −19.0 | 0.9 → 0.80 | action | 50 | 500 ms |
| allIn | allin-user.wav | 967 ms | −3.0 / −19.0 | 0.9 → 0.80 | action | 65 | 500 ms |
| fold | cards-fold.wav | 693 ms | −10.0 / −37.4 | 0.4 → 0.45 | action | 40 | 500 ms |
| potCollect | pot-collect.wav | 834 ms | −9.0 / −32.6 | 0.8 → 0.80 | result | 80 | 5 s |
| victory | win.wav | 950 ms | −12.9 / −25.1 | 0.2 → 0.23 | result | 70 | 5 s |
| shuffle | shuffle-user.wav | 5,688 ms | −3.0 / −24.0 | 0.8 → 0.80 | result | 30 | 5 s(재생 최대 7.5 s, 다음 핸드 창 끝에서 페이드 종료) |
| myTurn | turn.wav | 480 ms | −13.1 / −26.6 | 0.3 → 0.34 | notice | 80 | 1.5 s |
| warning | warning.wav | 450 ms | −14.7 / −30.3 | 0.4 → 0.45 | notice | 90 | 1.5 s |

미사용 파일(card-deal·card-reveal·card·chips·chips-bet·chips-raise·collect·deal)은 기존대로 보존했다.

### 1.1 재생 정책(확인 결과, 변경 없음)

- 레인 5개, 레인마다 동시 1개: action(최신 우선) · board(최신 카드 진행 우선) · flip(공개 이벤트마다 즉시 재시작) · result(팟 → 승리 → 셔플 순서, 진행 중 액션음은 최대 400 ms 뒤 중단) · notice(독립). **게임 최대 동시 재생 5개.** UI 클릭은 별도 1개라 앱 전체 최대 6개.
- 레인별 플레이어가 소리마다 따로 있어(16개) 같은 파일을 쓰는 deal·보드·cardShow도 서로 끊지 않는다.
- 같은 이벤트 중복·과거 스냅샷: `SoundEvents`가 리비전 비교로 무시하고, 스케줄러가 cue id(512개)를 한 번만 받는다. 재접속·복원 첫 스냅샷은 무음.
- 다음 핸드 시작(`hand.id` 변경) 때 스케줄러가 대기·재생 중인 cue를 모두 취소한다. 셔플은 서버의 다음 핸드 시각에 맞춘 창 안에서만 울린다.
- 카드 공개: 공개·숨기기·재공개 이벤트마다 즉시 재생, 400 ms 합치기 없음, 같은 flip 재생 중이면 멈추고 처음부터, 두 장 동시 예약 공개는 1회, 순차 공개·숨기기는 각각. 플랍 0/100/200 ms 순차 표시·소리 1회(7-5 PLAY-07) 유지. 10~20 ms 페이드아웃은 **구현하지 않았다**(선택 사항. 웹 `HTMLMediaElement` 볼륨 램프를 위해 별도 타이머가 필요해 7-2-2 유휴 타이머 정책과 충돌).

### 1.2 발견한 실제 결함과 수정 (FT-ANIM-018)

| 번호 | 결함 | 재현 근거 | 수정 |
| --- | --- | --- | --- |
| S81-01 | 내 차례에 복원(새로고침·재접속·앱 복귀)되면 남은 시간이 5초보다 많아도 그 턴의 5초 경고음이 끝까지 울리지 않음 | `SoundEvents`에 20초 남은 내 차례로 복원 → 4초 남은 시점 `update` 결과 `[]`(계속 관찰한 경우 `['warning']`). 복원 분기가 남은 시간과 관계없이 `warned`를 현재 턴으로 표시함 | `soundEvents.ts` 한 줄: 복원 시점이 이미 5초 안일 때만 표시(늦은 경고 재생 금지는 유지). 서버 단위 시험 추가 |

그 밖의 동작(빠른 연속 액션, 스트리트 종료 액션 + 카드 공개 동시, 올인·런아웃, 팟·승리·셔플 순서, 다음 핸드 잔류, 중복 스냅샷·재접속)은 기존 단위·E2E 결과로 결함을 찾지 못했다. 음색·음량 취향 변경은 하지 않았다.

**별도 관찰(변경 안 함):** Expo Audio 웹은 `currentStatus.isLoaded`가 항상 `true`다. 게임 스케줄러도 이 값을 쓰므로 웹에서 아직 로드되지 않은 플레이어를 준비된 것으로 본다(Android 종료 상태 대응용 코드). 게임 플레이어는 방 입장 요청 때 미리 만들고 500 ms 최대 대기·시크 후 만료 검사가 있어 실제 지연 재생 결함은 확인하지 못했다. 필요하면 별도 항목으로 검토한다. UI 클릭은 아래처럼 이 값을 쓰지 않는다.

## 2. 버튼 클릭음 에셋 (FT-ANIM-017)

- 파일: `apps/mobile/assets/audio/ui-click.wav` · 생성기 `scripts/generate-ui-click.cjs`(프로젝트 자체 합성, 외부 샘플 없음, 결정적 출력 — 두 번 생성해 해시 동일, sha256 `43555a4c7b61dee5…`).
- **최종: 사용자 청취로 후보 A 선택(2026-12-13).** 기계식 마우스의 단단한 딸깍 소리.
  - 구성: 0.45 ms 노이즈 버스트 + 임펄스 접점음(1.8~12 kHz 광대역)이 짧은 비조화 플라스틱 공명 3개(2.65·4.3·6.8 kHz, 감쇠 1.0~2.2 ms)와 작은 1.15 kHz 본체(3 ms)를 울린다. 지속되는 사인 톤이 없어 비프음·벨·금속성 잔향이 없다.
  - 수치: **45 ms · 4,014 바이트 · 44.1 kHz mono PCM16 · peak 0.822(−1.7 dBFS) · RMS 0.0699(−23.1 dBFS)**. 첫·마지막 샘플 0(0.3 ms 상승, 10 ms 코사인 페이드아웃), 90 Hz 고역 통과·DC 제거, 클리핑 없음.
  - 피크 대비 −40 dB까지 14 ms, 스펙트럼 중심 3.2 kHz(이전 클릭 65 ms·1.3 kHz).
  - 내부 gain **0.25 유지**(기본 레벨 재생 음량 0.281). 앱 출력 기준 peak −12.7 / RMS −34.1 dBFS. K 가중 10 ms 최대 음량 추정 −24.7 dB: 체크·베팅·레이즈·배분(−8~−11)·팟(−20.6)보다 낮고, 폴드(−27.0)·내 차례(−26.4)·경고(−25.8)보다 조금 높다. 추정치이며 사용자 청취로 선택했다.
- 선택 경위:
  1. 최초 안(75 ms, 1,050 Hz 감쇠 본체 + 대역 노이즈, peak −9.1 dBFS, 6,660 바이트)은 사용자 청취에서 "지나치게 가벼운 전자음"으로 판정됐다.
  2. 저장소 밖 임시 경로에 같은 음량(K 가중 10 ms 최대값 일치, 최초 안보다 약 +4 dB)으로 맞춘 후보 3개를 만들었다. A 단단한 딸깍(45 ms), B 묵직하고 밀도 높은 클릭(55 ms), C 이중 타격(58 ms, 7 ms 뒤 절반 세기 2차 접점). 각 후보는 앱 음량 단독·90 ms 간격 8회 연속 재생 파일로 제공했다.
  3. 사용자가 A를 선택했다. 생성기는 후보 생성 때의 합성 경로와 최종 배율(`LEVEL`)을 그대로 옮겨 후보 A 파일과 바이트 단위로 같은 결과를 만든다.

## 3. 클릭음 적용 범위

### 3.1 구조

- `src/services/uiSound.ts`의 `UiClick` 하나(전역 1개): 플레이어 1개, 재생 중이면 `pause → seekTo(0) → play`로 처음부터(중첩·대기열 없음). 로드 전이면 건너뛰고 나중에 재생하지 않는다. 오류는 모두 내부에서 삼킨다(`withUiClick`은 버튼 핸들러를 항상 그대로 실행).
- 공통 컴포넌트: `GemSurface`·`MetalIconButton`·`MetalLabelButton`의 `Pressable`에서 `onPress`만 감싼다(`clickSound`, 기본 `true`). `TableButton`·디자인 `Button`·`ActionSurface`·`ActionButton`·`ApprovalButtons`는 모두 `GemSurface`를 거치므로 중첩돼도 `Pressable`은 하나 → 1회.
- 개별 `Pressable` 17곳은 `withUiClick(handler)`로 감쌌다(아래 표).
- 같은 제스처가 두 번 보고될 때 대비: 10 ms 안 두 번째 요청 무시(실제 두 번 누름은 이보다 길다. 브라우저 자동화의 최소 간격도 14~20 ms로 측정).
- 비활성 버튼·취소된 터치·스크롤은 `Pressable`이 `onPress`를 부르지 않으므로 소리 없음(press-in/out만으로는 재생하지 않음). 키보드 Enter·접근성 활성화는 `onPress`로 들어와 1회. 사운드 설정 스위치의 Space는 컴포넌트가 직접 처리하므로 그곳에서 1회 재생(키 반복은 무시).

### 3.2 재생 대상

| 화면 | 대상 |
| --- | --- |
| 로그인·홈·로비·친구·프로필·전적 | 공통 버튼 전부, 홈 게임 선택, 친구 탭·더보기, 전적 비교 대상 선택 |
| 인게임 | 좌측 메뉴 열기·닫기, 메뉴 항목, 승인·거절, 확인 창 버튼(웹), 사운드 설정·스위치, 칩/BB 전환, 채팅 열기·전송·이전 메시지, 이모티콘 선택, 좌석 터치(이모티콘 대상), 내 이모티콘, 래빗 헌팅, 팟·승률 상세, 오류 상세 |
| 베팅 | 폴드 예약·취소, 체크 예약·취소, 무조건 콜 예약·취소, 레이즈 금액 선택 열기, 레이즈 프리셋, 입력 완료, 올인 확인 창 열기, 시트 닫기 |
| 카드 | 공개 예약·예약 취소 |
| 좌석 | 빈자리·좌석 터치, 바이인 시트 버튼 |

### 3.3 재생하지 않는 것과 이유

| 대상 | 이유 |
| --- | --- |
| 내 차례 폴드·체크·콜 실행, 레이즈 확정(바·패널), 웹 올인 확인 창의 "올인" | 실제 액션: 서버 이벤트의 기존 게임 효과음만 (`clickSound={false}`) |
| 카드 공개·숨기기·재공개 터치(`show-card`·`shown-card`), `FoldRevealCard` 터치 | 기존 `cardShow`만 |
| 리버 쪼기 드래그·자동 공개 | 드래그(버튼 아님) |
| 메뉴·채팅·이모티콘 바깥 배경 터치(닫기) | 버튼이 아닌 바깥 영역 |
| 레이즈 입력칸 터치 | 입력 포커스만 |
| 초대 코드 입력의 Enter, 채팅 입력의 Enter | 키보드 제출(버튼 활성화 아님). 채팅은 전송 버튼을 누르면 1회 |
| 네이티브 OS `Alert` 버튼 | OS 대화상자(앱 컴포넌트 아님) |
| 서버 자동 액션·PLAY-02 자동 취소·상태 변화·렌더링 | 사용자 버튼 조작이 아님 |

## 4. 사운드 설정 (FT-ANIM-019)

- 화면: 기존 `SoundSettings` 그대로, 항목 3개 — **전체 사운드 · 게임 사운드 · UI 효과음.** 배경 음악 행과 "준비 중" 문구·접근성 힌트, 쓰지 않게 된 `upcoming` 속성을 제거했다. 새 슬라이더·메뉴·진입 경로 없음.
- 저장: 기존 `table-audio` 값에 `uiEnabled`만 추가. 값이 없으면(기존 사용자) ON, 다른 값(level·muted·gameEnabled·gains)은 그대로 읽고 다시 쓴다. 잘못된 값은 무시(ON).
- 동작: 전체 OFF → 게임·UI 즉시 정지(스위치 잠금) · 전체 ON → 개별 상태 복원 · 게임 OFF → 게임만 · UI OFF → 클릭만(재생 중 클릭 즉시 정지) · 앱 재시작 후 유지.
- 아이콘: 전체 OFF이거나 게임·UI가 모두 OFF일 때만 "소리 꺼짐". 게임만 꺼도 UI가 켜져 있으면 "소리".
- 내부 gain·미리 듣기(`preview`) 구조는 그대로다.

## 5. 자원·생명주기 (7-2-2 정책 유지)

- 방 밖: 게임 플레이어 16개를 만들지 않는다(기존 시험 그대로 통과). UI 클릭 플레이어 1개만 설정 로드 후 패시브 effect에서 만든다(레이아웃 단계·타이머 없음). 음소거·UI OFF·레벨 0이면 만들지 않는다. 첫 버튼 누름도 소리가 난다(E2E: 앱 시작 직후 90 ms 누름 1회 재생).
- 클릭은 유휴 타이머를 켜지 않는다(재생 tick 없음).
- 계정 변경: 해제 후 새 계정용으로 다시 준비. unmount: 해제.
- 백그라운드: 즉시 정지, 이후 누름 무음. 복귀 시 과거 클릭을 재생하지 않는다(대기열 자체가 없음).
- 게임 연결 상태와 무관(홈·로그인·로비에서도 재생). 게임 사운드 스케줄러·플레이어를 건드리지 않는다.

## 6. 변경 파일

- 신규: `apps/mobile/src/services/uiSound.ts`, `apps/mobile/assets/audio/ui-click.wav`, `scripts/generate-ui-click.cjs`, `apps/mobile/test/ui-sound.test.cjs`, `scripts/test-sound-8-1-e2e.cjs`, 이 문서.
- 앱: `design/GemSurface.tsx`·`MetalIcon.tsx`·`TableButton.tsx`, `hooks/useGameAudio.ts`, `components/SoundSettings.tsx`·`ActionBar.tsx`·`RaiseSheet.tsx`·`PokerTable.tsx`·`GameInformation.tsx`·`Reactions.tsx`·`TableChat.tsx`·`TableSeat.tsx`, `screens/GameScreen.tsx`·`HomeScreen.tsx`·`FriendsScreen.tsx`·`FriendComparisonScreen.tsx`, `services/platformUI.web.tsx`, `services/soundEvents.ts`(S81-01).
- 시험: `sound-settings.test.cjs`(정책 변경 반영, 아래 7.1), `audio-init.test.cjs`(8-1 시험 5개 추가, 하니스에서 클릭 플레이어를 게임 플레이어 목록과 분리), `audio-hook.test.cjs`·`render-clock.test.cjs`(같은 분리), `fold-reveal.test.cjs`(카드 터치 시험 1개 추가), 컴포넌트 시험 하니스 13개(`../services/uiSound` 허용 목록 추가만), `test/browser/game-e2e-fixture.jsx`(읽기 전용 클릭 계수 노출), `apps/server/test/soundEvents.test.ts`(S81-01 시험 추가).
- 게임 규칙·칩 정산·서버 정책·카드 애니메이션·좌석 위치·디자인은 바꾸지 않았다.

## 7. 시험 결과

| 명령 | 결과 |
| --- | --- |
| `npm.cmd run typecheck` | 0 오류 |
| `npm.cmd test` (서버) | 743/743 (기준 742 + S81-01 1) |
| `node --test test/*.test.cjs` (apps/mobile) | 257/257 (기준 241 + 신규 16: ui-sound 10, audio-init 5, fold-reveal 1) |
| `node scripts/test-sound-8-1-e2e.cjs` (신규, 3브라우저·A는 390×844 세로) | 48/48 |
| 기존 E2E 9종·웹 export·릴리스 검사·`git diff --check` | 모두 통과(아래 7.2) |

신규 집중 시험이 다루는 항목(요청 8절 1~13): 1회 1클릭(공통 6종 + 액션 바 + 시트 + 웹 확인 창 + 카드) · 연속 누름 재시작(`pause→seek0→play`, E2E `currentTime 0` 6/6) · 비활성·취소 터치 무음 · 중첩 1회 · 실제 액션 무클릭(+게임음 요청 확인) · 예약·취소 클릭 · PLAY-02 자동 취소·렌더 무음 · 카드 공개 cardShow만·플랍 1회(E2E 3브라우저) · 전체·게임·UI 조합 · 저장·재시작 복원·구 저장값 · 백그라운드·복귀·재접속·계정 변경·unmount · 생성/재생 실패에도 핸들러 실행 · 방 밖 게임 플레이어 0·유휴 타이머 0.

### 7.1 정책 변경으로 바꾼 기존 기대값 (약화 아님)

- `sound-settings.test.cjs`: "네 스위치(배경 음악 OFF·잠금, UI 효과음 ON·잠금)" → "세 스위치, UI 효과음 실제 전환·전체 OFF 때 잠금". 게임만 끄면 아이콘이 "소리 꺼짐"이던 기대값 → UI가 켜져 있으면 "소리"(게임·UI 모두 꺼져야 "소리 꺼짐"). 사용자 A안 승인에 따른 변경이며 나머지 기대값(접근성 역할·상태, Space, 전체 복원, Reduce Motion, 닫기)은 그대로다.
- `audio-init`·`audio-hook`·`render-clock` 하니스: 클릭 플레이어를 게임 플레이어 목록에서 분리했다. 기존 7-2-2 단언(게임 플레이어 수·순서·해제)은 그대로이고, "앱 시작 시 플레이어 0" 시험에는 "클릭 플레이어는 최대 1개" 단언을 더했다.

### 7.2 회귀

아래 회귀는 최초 클릭 에셋(peak −9.1 dBFS)으로 실행했다. 후보 A 적용 후에는 사용자 지시에 따라 전체 회귀를 반복하지 않고 7.3절 집중 시험만 실행했다.

| 명령 | 결과 |
| --- | --- |
| `test-play-7-5-e2e` · `test-betting-e2e` · `test-social-e2e` · `test-game-e2e` | 32/32 · 37 PASSED · 65 checks ok · PASSED |
| `test-table-ux-e2e` · `test-raise-ingame` · `test-menu-approval` · `test-information-e2e` · `test-seat-e2e` | 47 PASSED · 93/93 · 53/53 · 26 PASSED · PASSED |
| `test-sound-8-1-e2e`(에셋 교체 후 재실행) | 48/48 |
| `export:web` · `check-web-release apps/mobile/dist` · `git diff --check` | 통과 (배포 없음) |

모든 E2E는 실패 0이다. play-7-5 E2E의 "no page errors" 검사는 통과했고, 그 상세에 기록된 콘솔 리소스 404는 8-1 이전 실행에도 있던 항목으로 검사 대상(page error)이 아니다. 원인 리소스는 확인하지 않았다.

### 7.3 후보 A 적용 후 집중 시험 (2026-12-13)

| 명령 | 결과 |
| --- | --- |
| `node scripts/generate-ui-click.cjs` 2회 | 두 번 모두 후보 A와 sha256 동일 |
| `node --test test/ui-sound.test.cjs test/audio-init.test.cjs test/audio-hook.test.cjs test/render-clock.test.cjs test/sound-settings.test.cjs test/fold-reveal.test.cjs` (apps/mobile) | 69/69 |
| `node scripts/test-sound-8-1-e2e.cjs` | 48/48 |
| `git diff --check` | 통과 |
| 로컬 청취 서버(127.0.0.1:8181) 재시작 | 번들의 WAV 12개 중 클릭이 새 파일과 바이트 동일, 이전 6,660 바이트 클릭 없음. 페이지·번들 응답 `Cache-Control: no-store`(저장소 밖 실행기에서만 지정). 실제 Chrome 누름 1회 재생 소스가 새 파일과 동일 |

## 8. 미검증·한계

- **실제 청취**: 클릭음은 후보 A를 사용자가 직접 듣고 골랐다. 게임 효과음과 섞인 인게임 전체 청취 결과는 기록되지 않았다.
- **실기기**: iOS Safari(사용자 제스처 제한·볼륨 API 미지원 — iOS 웹은 `volume` 설정이 무시되어 클릭이 기기 볼륨 그대로 날 수 있음), Android 웹·네이티브, 설치형 PWA, 네이티브 앱의 첫 누름 로드 시간, Android 진동/시스템 터치음(`android_disableSound` 유지).
- 실제 탭 숨김·OS 백그라운드 전환(E2E 미실행, 단위 시험으로만 확인), 스크린리더 활성화 시 클릭 1회.
- 성능 벤치마크·장시간 soak는 범위 밖이라 실행하지 않았다.

## 9. 중복 기능·UI·문구 점검

| 기존 요소 | 신규·변경 | 판단 |
| --- | --- | --- |
| "배경 음악" 스위치 + "준비 중" 문구·접근성 힌트, `SoundSwitch`의 `upcoming` 속성 | 제거(사용자 승인) | 개발 취소로 쓰이지 않는 UI·코드 |
| UI 효과음 스위치(잠금·준비 중) | 실제 전환 스위치 | 같은 자리·같은 컴포넌트 재사용, 새 진입 경로 없음 |
| 게임 사운드 스케줄러·플레이어 풀 | UI 클릭 전용 서비스(플레이어 1개) | 중복 아님: 레인·대기·순서가 필요 없는 즉시 1음이라 스케줄러에 넣으면 레인 정책·유휴 tick에 영향. 설정 저장은 기존 `table-audio`를 공유 |
| 공통 버튼 5종 + 디자인 Button | `clickSound` 속성 1개 | 공통 컴포넌트에서 한 번만 처리, 개별 화면에 별도 재생 코드 없음(개별 Pressable 17곳만 래퍼) |
| 기존 음소거 아이콘 | 판단 조건만 변경 | 새 아이콘·배지 없음 |

권장안: 현재 구조 유지. 영향 범위는 6절 파일뿐이다.

## 10. 최종 마감 (2026-12-13)

- **판정:** 사용자 승인으로 8-1 로컬 개발을 마감했다. FT-ANIM-017·018·019 **VERIFIED(조건부, 로컬 범위)**. 근거는 다음과 같다.
  - Codex 독립 검증: [1차](codex-review/REPORT.md) C81-01~04 P2 → [R1 수정](r1/README.md) → [R1 검증](codex-review-r1/REPORT.md) C81-04-R1 P2 → [R2 수정](r2/README.md) → [R2 최종 검증](codex-review-r2/REPORT.md) PASS. Codex 보고서 원본은 수정하지 않았다.
  - 클릭음: 사용자 청취로 후보 A 선택(45 ms·4,014 바이트·gain 0.25).
- **최종 실행:** 마감 직전 `node --test test/*.test.cjs`(apps/mobile) **267/267**.
  - 서버: 743/743(R1·R2에서 서버 코드·시험 무변경).
  - E2E: R1 수동 리버 7/7, 8-1 사운드 48/48. 웹 export·릴리스 검사는 R1 결과다. R2는 웹 경로를 바꾸지 않았다.
- **최종 실전 테스트(FT-TEST-013)로 이관:**
  - 클릭음·게임 효과음의 실제 청취와 상대 음량, 빠른 연속 클릭 체감
  - Android: 시스템 터치음 ON에서 버튼당 소리 1개, 전체·UI OFF에서 시스템 클릭 없음
  - iOS·Android 네이티브: 첫 터치 로드 시간, 실제 seek 완료 시간과 80 ms 기준, 오래 걸리는 seek 중 클릭 누락 빈도
  - iOS Safari·설치형 PWA: 사용자 제스처 제한, 웹 볼륨 무시(기기 볼륨 그대로)
  - 실제 OS 백그라운드↔복귀, 스크린리더 활성화 시 클릭 1회, 설치형 PWA 재시작 후 설정 복원
- **범위 밖·후속:** 8-2 칩 이동·정산·올인 애니메이션(미착수), 배경 음악(개발 취소).
