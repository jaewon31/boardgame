# Table Mate 공통 디자인 시스템 · 6-2

2026-11-29 KST · Codex · `feature/seat-management` · 시작 `f037ec0`.
작업 ID **FT-UI-010**. 공통 기반 구현·로컬 검증 완료. 전체 화면 리뉴얼과 실제 그래픽 교체는 후속 단계.

## 6-3-1 버튼 마감 (FT-UI-011a)

`Gradient`에 `finish="button"`(반사광, 내부 하이라이트 테두리, 하단 음영, 반사선, 눌림 상태)을 추가하고, 이 마감을 쓰는 공통 Pressable `ActionSurface`를 만들었다. `Button`도 같은 마감을 쓰며, 누르면 투명도 대신 1px 내려가고 어두워진다. 버튼 그라데이션은 5단계이고, 글자 색·그림자는 `buttonInk`/`inkFor`로 정한다. 상세는 [6-3 문서의 6-3-1 절](table-mate-ingame-ui.md)에 있다.

## 6-3 인게임 적용 (FT-UI-011)

인게임 화면에 테이블 스킨(`src/design/tableSkins.ts`, 이미지 좌표 기반)과 무대 배치 함수(`src/services/tableStage.ts`)를 추가했다. 액션 버튼은 디자인 시스템 `Gradient`와 `buttonBorders`를 쓰고, 인게임 강조색은 골드(`#E3C98A`/`#C9A75A`)로 통일했다. 브랜드 타이틀 서체 `TM Display`는 Libre Baskerville(OFL, 원본 그대로)로 바꿨다. `TableSeat`에는 `variant="table"`을 추가했고 로비 좌석표는 그대로다. 상세 내용과 컨셉 보드와의 차이는 [6-3 문서](table-mate-ingame-ui.md)에 있다.

## 6-2-1 시각 보정 (FT-UI-010a)

2026-11-29 KST · Claude Code(클라우드 세션 + 사용자 PC VM) · 시작 `5032537`. 사용자 피드백: 골드가 노랗고 누리끼리함, 글씨체가 투박한 기본 웹 UI 느낌, 고급 포커룸 분위기 부족. 토큰·공통 컴포넌트·갤러리만 수정했고 화면 레이아웃·게임 로직·서버·인증·DB는 변경하지 않았다.

**골드.** `#E9B766`(채도 약 74%) 계열을 채도 약 50%의 샴페인/브론즈 계열로 교체했다.

| 토큰 | 값 | 용도 |
| --- | --- | --- |
| `gold.base` = `colors.gold` | `#C9A75A` | 활성 패널 테두리·턴 발광·타이머 링·선택 배지 (턴 강조 색 통일) |
| `gold.light` = `colors.goldLight`/`highlight`/`amount` | `#E3C98A` | 금액 텍스트, 선택/포커스 테두리, 금속 버튼 상단 1px 립 |
| `gold.deep` = `colors.goldDeep` | `#8E6A2D` | 금속 그라데이션 하단 |
| `gold.border` = `colors.borderGold` | `#B9924A` | 골드/RAISE 버튼 테두리 |
| `colors.raise` | `#A07A36` | RAISE 대표색(기존 `#AB7326`) |

- 그라데이션: gold `#E6CF98 → #CDAD66 → #B08B45 → #8E6A2D`, raise(브론즈) `#D9BD7E → #B9944D → #9A7636 → #765725`. `Gradient`는 스톱 개수에 맞춰 균등 배치하며, 금속 톤에만 상단 46% 흰색 7% 시트와 골드 라이트 1px 립을 더한다. FOLD/CALL/ALL-IN/neutral/panel 색은 유지.
- 턴 발광: `shadowOpacity .72/radius 9` → `.38/7`, 색은 `gold.base`.
- 대비(WCAG, ink `#17130B` 기준): 골드 버튼 글자 위치(중앙) `#BE9B54` 약 7.1:1, RAISE 중앙 `#A8853F` 약 5.4:1. 하단 끝(골드 `#8E6A2D` 3.8:1, RAISE `#765725` 2.8:1)에는 글자가 놓이지 않는다. 금액 `#E3C98A`/surface `#101414` 약 11.5:1, 턴 테두리 `#C9A75A` 8.1:1.

**타이포그래피.** 외부 CDN 없이 `apps/mobile/assets/fonts/`의 로컬 파일만 사용한다(모두 SIL OFL 1.1, 출처/변경 내역은 같은 폴더 `OFL.txt`).

| 패밀리 | 파일 | 용도 | 크기 |
| --- | --- | --- | --- |
| TM Inter | `TMInter-{Regular,Medium,SemiBold,Bold}.otf` (Inter 4.0 라틴 서브셋, tnum/case/ss01 유지) | 영문 UI·액션 버튼·숫자 | 각 약 58KB |
| TM Sans KR | `TMSansKR-{Regular,Medium,Bold}.woff` (Noto Sans CJK KR, KS X 1001 한글 2,350자 서브셋) | **웹 전용** 한글 | 각 약 310KB |
| TM Display | `Italiana-Regular.ttf` (원본 그대로) | 브랜드 타이틀 | 27KB |

| 역할 | 토큰 | 굵기/크기 |
| --- | --- | --- |
| 브랜드 타이틀 | `typography.display` | TM Display 32/40, 자간 1.2 |
| 제목 | `title` | SemiBold 20/28 |
| 본문 | `body` | Regular 15/22 |
| 일반 버튼(한국어) | `button` | SemiBold 15/20 |
| 액션 버튼(FOLD/CALL/ALL-IN 등 영문 대문자) | `action` | SemiBold 15/20, 자간 0.8, 좌우 패딩 8 |
| 닉네임 | `nickname` | Medium 15/20 |
| 칩·베팅 금액 | `amount` | SemiBold 16/22, `tabular-nums` |
| 보조 정보 | `caption` | Regular 12/18 |
| 배지 | `label` | SemiBold 11/16, 자간 0.6 |

- 웹 스택: `"TM Inter", Pretendard, "Pretendard Variable", "TM Sans KR", -apple-system, … "Malgun Gothic", system-ui, sans-serif`. 라틴은 Inter(Pretendard의 라틴 원형), 한글은 **설치된 Pretendard가 있으면 우선**, 없으면 번들 TM Sans KR. TM Sans KR은 한글 `unicode-range`라 한글이 그려질 때만 쓰인 굵기만 받는다. `font-display: swap`으로 첫 화면을 막지 않는다. 실제 export에서 홈 화면은 Inter 400/600 + 한글 400 세 파일만 요청했다.
- 네이티브: `TMInter-*`, `TMDisplay-Regular`를 `expo-font`로 로컬 로드(최대 2.5초 대기 후 OS 폰트로 진행). 한글은 번들하지 않고 OS 폰트(iOS Apple SD Gothic Neo, Android Noto Sans CJK)로 글리프 폴백. 커스텀 패밀리에는 fontWeight를 걸지 않는다(가짜 굵게 방지).
- 구현: `src/design/tokens.ts`(`font()`/`displayFont()`/`fontStacks`), `src/design/fonts.ts`(native), `src/design/fonts.web.ts`(@font-face 주입), `App.tsx` 루트에서 `useDesignFonts()` 한 줄. `expo-font ~58.0.11`은 이미 `expo`가 설치하던 동일 버전이며 Expo 권장대로 직접 의존성으로 명시했다(lockfile은 워크스페이스 선언 1줄만 추가, 새 패키지 다운로드 없음).

**Pretendard·Marcellus를 번들하지 못한 이유.** 작업 환경(사용자 PC VM·클라우드 모두)의 외부 네트워크가 차단돼 npm/GitHub에서 받을 수 없었다. 대신 같은 성격의 OFL 폰트로 구성했다: Pretendard = Inter(라틴) + Source Han Sans/Noto Sans CJK(한글) 기반이므로 TM Inter + TM Sans KR이 원형 조합이고, Marcellus 자리에는 같은 계열의 고전 세리프 디스플레이체 Italiana를 썼다. 정식 Pretendard/Marcellus로 바꾸려면 OFL 원본을 `assets/fonts/`에 추가하고 `fonts.web.ts`/`fonts.ts`의 파일 경로·패밀리 이름만 교체하면 된다(토큰·컴포넌트 수정 불필요). Pretendard는 웹에서 `woff2` 서브셋(굵기당 약 250KB 이하) 사용을 권장한다.

**컨셉 보드 대비.** 이번 세션은 공식 컨셉 보드 원본(Downloads)에 접근하지 못했다(폴더 접근 거절, 이번 대화에 첨부 파일 없음). 따라서 픽셀 비교가 아니라 사용자 피드백과 6-2 캡처 대비로 보정했고, 위 값은 초기 후보값을 실제 렌더링으로 확인한 결과다. 보드와 나란히 놓고 미세 조정(특히 골드 하단 톤, 디스플레이 서체 굵기)이 필요하다.

**갤러리 확인.** `node scripts/serve-design-system.cjs` → `http://127.0.0.1:4173/` (Windows에서는 기존 `.qa-web/node_modules/esbuild` 사용, `PORT`로 변경, Ctrl+C 종료). 테스트 전용 화면이며 앱 메뉴/배포 경로에 연결하지 않는다.

**시각 검증.** 변경 전 `.qa-web/design-system-6-2-1/before/`, 변경 후 `.../after/gallery-{320,390,768,1440}.png`·`dialog-320.png`·`selected-focus.png`·`zoom-200.png`, 비교 `compare-{390,1440}.png`, 실제 export 홈 `after/export-home-390.png`. 320px에서 자간을 넣은 CHECK가 두 줄로 꺾이는 문제를 발견해 자간 1.1→0.8, 액션 버튼 좌우 패딩 12→8로 고치고 한 줄 유지 검사를 추가했다. `2x/3x/4x`는 액션 자간에서 제외했다.

## 공식 레퍼런스와 범위

사용자가 제공한 다음 이미지의 색상·명암·테두리·골드 하이라이트를 기준으로 삼았다. 이미지 안의 기능 배치는 정책 지시가 아니다.

| 파일 | SHA-256 |
| --- | --- |
| Table Mate Poker UI Concept Board.png | E1A14EFFA7B3EDA2887091E59C4279E7F92A7106E8203F0E0BC64C94CF6E5B0F |
| Luxury Table Mate Poker Room.png | 2D5FA9F71F1F24F07BE40975BC8DEB2E352A066462BCF6C48AA418C0C638CA51 |

원본은 사용자 Downloads에 있고 이번 대화에 첨부됐다. 컨셉 보드 자체를 버튼 스프라이트로 잘라 쓰거나 테이블 배경으로 등록하지 않았다. 테이블 원근·외곽·세로 비율 및 카드/플레이어 패널의 평면 정렬을 바꾸지 않는다. 펠트·가죽·브랜드 로고의 실제 질감은 후속 제공 에셋으로 적용한다. 갤러리 제목은 서체 표본이며 새 로고가 아니다.

런타임 연결은 기존 `ActionButton`에 한정한다. title/onPress/disabled/busy/secondary/compact API 및 호출부를 유지하고 공통 Button으로 위임한다. 홈·계정·친구·게임의 해당 버튼 외 기존 화면 레이아웃과 `ActionBar`, `RaisePanel`, `RaiseGauge`, `PokerTable`은 변경하지 않았다. 새 갤러리는 테스트 전용이며 앱 메뉴/프로덕션 진입점에 연결하지 않았다.

게임 로직·서버·shared·인증·DB·의존성·lockfile 변경 없음. 물리 10석/입장 20인, 메인 3버튼, FOLD/무조건 CALL 예약, 2x/3x/4x, 세로 게이지/직접 입력, 좌측 관리/우측 복기, 내 족보·쇼다운 승률·채팅·이모티콘·리바이 정책을 유지한다. 갤러리의 버튼은 컴포넌트 표본이며 새 게임 기능이 아니다.

## 구조와 토큰

| 파일 | 책임 |
| --- | --- |
| `apps/mobile/src/design/tokens.ts` | 색상·그라데이션·액션별 테두리·타이포·여백·반경·그림자·반응형 기준 |
| `apps/mobile/src/design/components.tsx` | Gradient, Button, Icon/IconButton, Panel, Badge, PlayerPanel, TurnTimer, Dialog |
| `apps/mobile/src/design/assets.ts` | 8개 분류 및 ImageSourcePropType/aspectRatio/resizeMode 등록 계약 |
| `apps/mobile/src/design/index.ts` | 공개 진입점 |
| `apps/mobile/src/components/ActionButton.tsx` | 기존 호출부와의 호환 어댑터 |
| `apps/mobile/assets/{brand,backgrounds,tables,cards,chips,avatars,icons,effects}/` | 후속 그래픽 위치. 현재 .gitkeep만 존재 |
| `apps/mobile/test/browser/design-system-fixture.jsx` | 실제 RN Web/SVG 기반 상태·폭별 표본 |
| `scripts/test-design-system.cjs` | 외부 요청 차단·loopback 브라우저 검증 및 캡처 (6-2-1: 폰트 로드·굵기·골드 스톱·한 줄 검사 추가, `DESIGN_QA_OUT`) |
| `scripts/serve-design-system.cjs` | 갤러리 로컬 확인 서버 (6-2-1) |
| `apps/mobile/src/design/fonts.ts`, `fonts.web.ts` | 로컬 폰트 로딩 (6-2-1) |
| `apps/mobile/assets/fonts/` | OFL 폰트 8개 + `OFL.txt` (6-2-1) |
| `apps/mobile/test/FriendsScreen.test.cjs` | 실제 공통 버튼 import 지원, 접근성 이름 탐색. 기존 assertion 보존 |

대표 팔레트: 배경 `#070D0C`, surface `#101414`, table `#093223`, gold `#C9A75A`(6-2-1, 기존 `#E9B766`), text `#F4F0E6`, secondary `#9CA7A3`, fold `#982523`, call `#0A5936`, raise `#A07A36`(6-2-1, 기존 `#AB7326`), allIn `#511F6E`.

액션 그라데이션의 시작/끝은 FOLD `#D74542→#881D1D`, CALL `#168956→#034729`, RAISE `#D9BD7E→#765725`(6-2-1, 4스톱 브론즈), ALL-IN `#8D43B1→#491B64`. 중간 스톱·상단 1px 하이라이트·하단 얇은 음영과 액션별 얇은 테두리로 표면 명암을 만든다. 기존 react-native-svg를 사용하며 각 인스턴스의 gradient ID를 분리했다. 장식 레이어는 터치/접근성 대상에서 제외한다.

| 규격 | 값/용도 |
| --- | --- |
| 타이포(크기/행간) | 6-2-1 표 참조: display 32/40, title 20/28, body 15/22, button·action 15/20, nickname 15/20, caption 12/18, label 11/16, amount 16/22 |
| 서체 | 6-2-1: 로컬 OFL 번들(TM Inter·TM Sans KR(웹)·Italiana), amount tabular-nums. CDN·로고 서체 복제 없음 |
| 간격 | 4, 8, 12, 16, 24, 32 |
| 반경 | badge 6, button 12, panel 16, modal 20, round 999 |
| 테두리 | 기본 1px, 선택/키보드 포커스 2px |
| 높이 | 버튼 최소 52, compact/아이콘 터치 최소 44. 긴 문구는 높이 확장 |
| 상태 | disabled opacity .45, pressed .84, 선택 체크+테두리, busy spinner+disabled+레이블 유지 |
| 그림자 | 패널은 낮은 검정 그림자, `Panel active`에만 골드 턴 발광(6-2-1: 불투명도 .38, 반경 7) |
| 반응형 | compact <360, tablet ≥768, desktop ≥1200, content max 1120, modal max 480 |

`responsiveLayout(width)`는 compact/wide/padding/contentMax를 제공한다. 일반 화면은 좁을 때 단일 열, 넓을 때 복수 열을 사용한다. 컨테이너가 화면보다 좁거나 브라우저 확대가 있는 경우 flexWrap/minWidth로 실제 가용 폭에 대응한다. 게임 테이블 좌석 좌표를 이 함수로 변경하지 않는다. 최종 게임 화면의 좁은 화면 정책은 FT-UI-008에서 검증한다.

## 사용 방법

```tsx
import { Button, IconButton, Panel, Badge, Dialog, colors, space } from '../design';

<Button title="폴드" tone="fold" onPress={existingFoldHandler} />
<Button title="콜" detail="8,000" tone="call" disabled={!connected} onPress={existingCallHandler} />
<Button title="레이즈" tone="raise" onPress={existingOpenRaiseHandler} />
<Button title="예약" tone="neutral" selected={reserved} onPress={existingReservationHandler} />
<IconButton icon="review" label="핸드 복기" onPress={existingReviewHandler} />
<Panel active={isCurrentActor}><Badge label="ALL-IN" tone="allIn" /></Panel>
<Dialog visible={open} title="설정" onClose={close}>{settingsContent}</Dialog>
```

- 새 표시는 디자인 모듈을 사용하되 게임 액션 결정·예약·금액 변환은 기존 서비스/컨트롤러에서 전달한다. `tone="allIn"` 자체가 별도 메인 액션을 추가할 권한은 아니다.
- `Button`은 Pressable의 이벤트·testID·접근성 라벨/힌트를 전달한다. 선택은 `selected`, 로딩은 `busy`를 사용한다. 웹은 aria-pressed/busy/disabled, native는 accessibilityState를 함께 제공한다.
- `IconButton`은 보이는 설명 대신 필수 `label`을 접근성 이름으로 갖는다. 현재 close/menu/settings/review/plus/minus/chevronLeft 제공. 장식 아이콘은 스크린리더에서 숨긴다.
- `PlayerPanel`은 nickname/chips/status 등 표시 문자열만 받는다. `TurnTimer`는 remaining/total/active만 받아 숫자와 링을 그린다. 자체 setInterval이나 게임 상태를 만들지 않는다. 기존 서버 기준 계산 결과를 전달해야 한다.
- `Dialog`는 RN Modal의 포커스 트랩·Esc/뒤로가기 닫기, iOS 키보드 회피, 스크롤 본문을 재사용한다. 배경 탭으로 금전/게임 관련 작업이 취소되지 않도록 backdrop dismiss는 기본 제공하지 않는다. 소비자는 서버 확정 전 성공으로 표시하지 않는다.
- 기존 `RaiseGauge`는 이미 세로 드래그/접근성 조작을 구현한 코드 컴포넌트다. 후속 베팅 UI 리뉴얼에서 이를 재사용하고 표현만 토큰으로 이관한다. 이번에는 제스처·프리셋·직접 입력을 복제하거나 변경하지 않았다.
- Omaha/GTO에서 같은 primitive를 가져올 수 있다. 디자인 모듈에는 HoldemView, RoomClient, 서버 메시지 의존성이 없다.

## 후속 에셋 적용

1. 승인된 원본을 분류 폴더에 추가하고 크기/비율/출처를 기록한다. 기존 앱/PWA 아이콘·카드·오디오 경로는 승인된 교체 단계까지 유지한다.
2. `assets.ts`의 해당 슬롯에 정적 require를 등록한다. Metro가 분석할 수 없는 동적 문자열 require는 사용하지 않는다.
3. 예: `tables: { portrait: { source: require('../../assets/tables/portrait.png'), aspectRatio: 실제가로 / 실제세로, resizeMode: 'contain' } }`. 파일이 제공되기 전 이 예제를 코드에 그대로 추가하지 않는다.
4. 확정 세로 테이블은 contain + 원본 aspectRatio로 사용한다. crop/회전/왜곡/원근 변환으로 새 시점을 만들지 않는다. 배경만 별도 cover 슬롯을 허용한다.
5. 코드 기반 버튼·플레이어 정보·타이머·베팅 게이지·상태 배지는 이미지로 교체하지 않는다. 기존 테이블/카드/플레이어의 실제 화면 연결은 후속 단계에서 10석/20인 및 입력 회귀와 함께 수행한다.

## 검증 결과

Windows Node 24.19.0 · Chrome 157.0.8103.80 · 실제 저장소의 로컬 작업본. 운영/테스트 원격 환경 접근·push·배포 없음.

| 검사 | 결과 |
| --- | --- |
| `npm.cmd run typecheck` | 3 workspace 오류 0 |
| `npm.cmd test` | 최종 416/416. 최초 415/416 실패는 아래 기록 |
| `npm.cmd run test --workspace=@boardgame/mobile` | 131/131 |
| `EXPO_NO_DOTENV=1` + `npm.cmd run export:web --workspace=@boardgame/mobile` | 성공. 환경파일 주입 없음 |
| `node scripts/check-web-release.cjs apps/mobile/dist` | PASS |
| `node -e "require('./scripts/build-pages.cjs').checkPages('apps/mobile/dist')"` | PASS |
| `node scripts/test-design-system.cjs` | 28/28, browser pageerror 0 |
| `node scripts/test-input-browser.cjs` | PASS: 홈/계정/친구·IME·입력 포커스·키보드 모사 |
| `node scripts/test-table-ux-e2e.cjs` | 43/43 |
| `node scripts/test-seat-e2e.cjs` | 29/29 |
| `node scripts/test-betting-e2e.cjs` | 30/30 |

시각 확인: `.qa-web/design-system/gallery-{320,390,768,1440}.png`, `selected-focus.png`, `dialog-320.png`, `zoom-200.png`. 320/390 세로·768 태블릿·1440 PC의 골드/액션 명암, 얇은 테두리, 상태 배지, 평면 플레이어 패널과 활성 발광을 캡처로 직접 검토했다. 320×568 모달 및 200% 확대도 확인했다. 컨셉 원본의 실제 그래픽·테이블 텍스처 교체/픽셀 일치 검증을 완료한 것은 아니다.

브라우저 검사는 44px 터치 타깃·3개 메인 액션·선택 토글·Enter·포커스·disabled/busy 호출 차단·고유 SVG ID·그라데이션 색·Esc/확인 닫기·가로 넘침·확대 시 액션 행 경계를 검사한다. 200% 확대에서 최초 갤러리 행이 잘려 flexWrap을 보완했으며 최종 캡처/경계 검사 통과. 모달 초기 검사는 fade-in 완료 전 Escape를 보내 실패했으므로 실제 role=dialog 활성화 후 조작하도록 수정했다. 최초 새 하네스 import/React stub 및 모듈 alias 실패를 보완했으며 기존 테스트 assertion을 삭제하지 않았다. 실제 웹 접근성 속성 누락은 컴포넌트에서 보완했다.

서버 최초 실패: `runout.test.ts:39`의 `JSON.stringify(leader).includes('13d') === false`. 같은 실행에서 실제 private card 필드 검사는 통과했고 코드 변경 없이 전체 재실행 416/416. 전체 JSON에는 랜덤 UUID id도 포함돼 우연히 `13d`가 포함될 수 있는 검사다(`hand.ts:33,436`). 당시 응답 JSON은 출력되지 않아 그 실행의 원인을 확정하지는 않는다. 기존 테스트 불안정성 후보를 FT-BUG-017로 기록하고 서버/테스트 코드는 이 단계에서 수정하지 않았다.

로그: 작업공간 `C:/Users/jwseo/Documents/ChatGPT/앱/ds-{types,server,server-retry,mobile-final,web-final,input,table-ux,seat,betting}.log`. 생성물·로그는 커밋 제외. 기존 미추적 SQL SHA-256 `89CCBA7A1054846E1689020E39045B91736B9996C9CE96BAC1B5695A06F63C49` 불변.

미검증: Android/iOS 실기기·스크린리더·실제 OS 키보드, 설치 PWA, 배포/실사용 계정, 최종 테이블 에셋 합성, 20인 장시간 플레이. FT-TEST-013 및 후속 UI 단계에서 확인한다.
