# Table Mate 공통 디자인 시스템 · 6-2

2026-11-29 KST · Codex · `feature/seat-management` · 시작 `f037ec0`.
작업 ID **FT-UI-010**. 공통 기반 구현·로컬 검증 완료. 전체 화면 리뉴얼과 실제 그래픽 교체는 후속 단계.

## 6-4-2 기능성 아이콘 (FT-UI-012)

2026-11-30 KST · Claude Code · 시작 `8991de5` · 미커밋. **독립 프리뷰 전용이며 게임 화면에는 적용하지 않았다.** 기준은 공식 레퍼런스 `docs/design/references/icon-design-prototype.png`이다.

- **구조:** 심볼과 프레임을 나눴다.
  - `src/design/functionIcons.ts`(React 없음): 24×24 심볼 23종(`GLYPHS`, even-odd 채움 + 둥근 선), 상태 룩(`ICON_LOOKS`), 글자색(`ICON_INK`), 알림 배지(`ICON_BADGE`), 크기(`iconMetrics`).
  - `src/design/MetalIcon.tsx`: `MetalGlyph`(심볼), `MetalFrame`(프레임), `MetalIconButton`(사각 타일·원형, 선택 캡션), `MetalLabelButton`(아이콘 + 글자 알약, 헤더용 `compact`).
  - `design/index.ts`에는 아직 내보내지 않았다(게임 적용 때 연결).
- **심볼:** 설정·친구·채팅·복기·초대·리바이·칩 순위·방 나가기·사운드 켜짐/꺼짐·이모티콘·착석·관전·자리 일어나기·방장 승인·메뉴·닫기·패널 열기/닫기·칩/BB 전환·다시 불러오기·보내기·코드 복사. 레퍼런스의 모양을 따라 새로 그린 독자 도형이다.
- **금속 표현(필터 없음):** 심볼은 샴페인 4단 그라데이션(`#FBEFC9 → #8E6A2D`) + 0.9px 아래 검은 그림자 사본 + 얇은 어두운 외곽선. 프레임은 아래 그림자 → 대각선 골드 테두리(빛이 왼쪽 위에 맺힘) → 어두운 틈 → 얇은 안쪽 골드 선 → 딥그린-블랙 방사형 몸체 → 윗부분 반사광 → 아래 반사선. 노란 골드를 피하려고 밝은 스톱의 채도를 55% 미만으로 둔다(단위 테스트).
- **상태:** 기본(딥그린 + 은은한 광택), 활성(밝은 테두리 + 골드 몸체 + 정적 후광 2겹), 비활성(실버 테두리·차콜 몸체·회색 심볼), 알림(빨간 점 또는 건수, 9+), 위험(코랄 심볼, 글자는 아이보리 유지), 누름(몸체 어둡게 + 1px 내려감 + 반사광 약화). **애니메이션은 없다.** 활성 후광도 정적이라 현재 턴 네온(호흡·회전)이 가장 강한 신호로 남는다.
- **글자:** 기존 서체(TM Inter + 한글 산세리프), 캡션 Medium 12/16, 버튼 SemiBold 14/18(헤더 compact 13/16), 아이보리 단색 `#F2EBD9`. 그라데이션·그림자 없음. 몸체 대비 4.5:1 이상. 심볼과 글자 간격 8px(compact 5px), 캡션은 타일 아래 6px.
- **터치:** react-native-web은 `hitSlop`을 무시하므로 누르는 상자 자체를 44px 이상으로 만들고 작은 타일(34~40px)은 가운데에 그린다.
- **교체 대응(프리뷰의 기존/신규 비교 19행, 위치·메뉴 구조 유지):** 헤더 ☰ → 메뉴 타일(승인 건수 배지), "초대·기록" → 순위 아이콘 + 같은 글자, "나가기 ↗" → 나가기(위험) + "나가기", 리본 "소리/소리 꺼짐" → 원형 사운드 아이콘, "칩 ⇄" → 전환 아이콘 + "칩/BB", 💬 → 원형 채팅(미확인 점), 복기 ‹ › → 원형 화살표, "닫기 ✕"·✕ → 원형 닫기, ↻ → 다시 불러오기, ➤ → 보내기, "⚙ 방 설정 변경" → 설정 + 같은 글자, 홈 "친구" → 친구 + 같은 글자, 좌측 메뉴 버튼 5개(칩 추가·자리에서 일어나기·초대 링크 공유·초대 코드 복사·방 나가기) → 아이콘 + 같은 글자, 메뉴 소제목 4개 앞에 작은 심볼.
- **검증 (Windows Node 24, Chrome):** `node scripts/test-icon-preview.cjs` 46/46. 심볼 23종·비교 19행, 상태별 색·후광·배지·비활성, 애니메이션 0, 필터 0, 그라데이션 id 중복 0, 글자 아이보리·그림자 없음·500/600 굵기, 터치 44px 이상, 접근성 이름, 눌림(1px·음영), 심볼이 프레임 위에 그려지는지, 320/360/390/430/768/1440 가로 넘침·글자 잘림·아이콘-글자 간격·헤더/리본/구석 버튼 겹침 0. 신규 단위 `function-icons.test.cjs` 4건, 모바일 157/157, 타입 0.
- **보기·캡처:** `node scripts/test-icon-preview.cjs --serve` → http://127.0.0.1:4177/ . 캡처는 `.qa-web/icon-preview/`의 `{set,compare,states,sizes,labels,panels,game-new,game-legacy}-{320,360,390,430,768,1440}.png`, `full-{390,1440}.png`.
- **레퍼런스와 다른 점:** 시안의 전체 레이아웃(아이콘 트레이, 슬라이드 패널 격자)은 따르지 않고 현재 버튼 위치에 디자인만 바꿨다. 활성 몸체는 시안보다 어둡게 해서 턴 네온보다 약하다. 금속 질감은 필터 없는 그라데이션이라 시안의 렌더링 질감보다 단순하다. 글자는 금속 효과 없이 아이보리 단색이다.
- **관찰(이번 범위 밖):** 320px 헤더에서 신규 알약이 넓어 방 정보 줄이 "10/2…"로 잘린다(제목은 86px 유지). 프리뷰 테이블의 턴 좌석 보유 칩이 "21,4…"로 보이는데, 이는 플레이어 패널(제외 대상) 쪽이다.
- **결정이 필요한 것:**
  1. 리본 "소리" 글자 버튼을 아이콘만으로 바꿀지(접근성 이름은 유지). 프리뷰는 아이콘만으로 했다.
  2. "닫기 ✕" 글자를 원형 닫기 아이콘만으로 바꿀지.
  3. 320px 헤더: 신규 알약을 그대로 둘지, 360px 미만에서 "초대·기록"을 아이콘만으로 줄일지.
  4. 이모티콘·착석·관전·방장 승인: 독립 버튼이 없어 세트에만 넣었다(이모티콘은 좌석 탭, 착석은 빈 좌석 = 플레이어 패널, 관전은 상태 문구). 관전 상태 문구 앞 장식이나 승인 버튼 아이콘을 쓸지.
  5. 적용 범위: 인게임(헤더·리본·채팅·복기·좌측 메뉴)만 먼저 할지, 대기실·홈(6-5 FT-UI-020과 겹침)까지 같이 할지.
- **미검증:** iOS/Android 실기기의 방사형 그라데이션·작은 크기 선명도, 저사양 기기에서 아이콘 다수 렌더링.

### 6-4-2 인게임 적용 (2026-12-01, 프리뷰 승인)

- **결정:**
  - 금속 광택·골드 심볼·딥그린 배경·테두리·글자 스타일은 프리뷰 그대로 쓴다.
  - 소리는 아이콘만, 닫기는 원형 X만 쓴다.
  - 좁은 화면(400px 미만)에서는 헤더의 초대·기록과 나가기를 아이콘만 보인다. 접근성 이름은 "초대·기록", "나가기"다.
  - 슬라이드 메뉴는 프리뷰 그대로다. 버튼의 아이콘과 글자는 가운데 정렬이다.
  - 관전·착석·이모티콘·방장 승인 심볼은 기존 기능 위치에서만 쓴다. 메뉴 소제목의 승인 요청·내 자리 심볼 외에는 쓰지 않았고, 새 버튼은 없다.
- **후속 단계로 넘긴 것:**
  - 6-4-4(FT-UI-023): 승인·거절 버튼 통일, 메뉴 버튼 너비·높이 축소와 여백 조정(터치 44px 유지).
  - 6-4-5(FT-UI-014): 리본 턴 문구와 패널 타이머의 중복 표시.
  - 6-5: 홈·대기실.
- **구현:** `SideMenuButton`·`SideMenuDrawer`·`TableChat`·`HandReviewButton`·`RoomRecords`·`SoundSettings`에 선택 속성 `metal`을 추가했다. 게임 화면만 켜므로 대기실은 이전 모습이다.
  - 이름, testID(`side-menu-toggle`·`side-menu-badge`·`chat-toggle`·`chat-unread`·`chat-send`·`history-toggle`·`review-older/newer/retry`), 핸들러, 비활성 조건, 알림 건수는 바꾸지 않았다.
  - `MetalIconButton`에 `badgeTestID`를 더했다.
  - `GameScreen`은 `NARROW_HEADER = 400`을 쓴다. 나가기(`game-leave`)와 칩/BB(`unit-toggle`)는 금속 버튼이다.
  - 이름 변경 2건: 나가기 버튼 "나가기 ↗" → "나가기", 오늘 결과 창 닫기 "닫기 ✕" → "닫기"(화살표·✕ 기호 제거).
- **좁은 화면 기준을 400으로 정한 이유:** 글자 알약을 둔 채 측정하면 360px에서 "ABCD2345 · 100/200 · 착석 6/6"이 잘렸다. 390px은 여유가 적다. 430px 이상에서는 글자가 잘리지 않았다.
- **현재 턴 신호:** 아이콘에는 후광과 애니메이션이 없다(활성 상태도 게임에서는 쓰지 않음). 패널 네온만 발광한다(`test-ingame-icons.cjs`가 폭·인원마다 검사).
  - FT-BUG-022 단계형 CSS 발광과 FT-UI-025 베팅 배치는 바꾸지 않았다. 카드·칩 검사와 capacity E2E 결과도 변경 전과 같다.
- **검증:** 체크리스트 FT-UI-012 기록 참조.
  - 신규 `node scripts/test-ingame-icons.cjs <label>`: 실제 GameScreen, 6·10인 × 320~1440, `?chat=1`로 검사한다. 항목은 헤더·리본·구석 버튼 겹침, 방 정보 잘림, 좁은 화면 아이콘만 표시, 44px, 이름, 기존 문자 기호 0, 후광·애니메이션, 미확인 배지, 좌측 메뉴(중앙 정렬·글자 잘림), 복기·채팅이다.
- **캡처:**
  - 변경 전: `.qa-web/ingame-before-icons/`(실서버 43장), `.qa-web/ingame-card-chip/before-icons/`
  - 변경 후: `.qa-web/ingame-after-icons/`, `.qa-web/ingame-card-chip/after-icons/`, `.qa-web/ingame-icons/after/`(`table-*`, `menu-*`, `history-*`, `chat-*`)
- **관찰:**
  - 320px에서 테이블이 스크롤되는 배치에서는 리본에 원형 버튼 4개가 모여 턴 문구가 더 일찍 말줄임된다. 6-4-5에서 다룬다.
  - 프리뷰 모형의 보유 칩 잘림은 실제 게임에서 재현되지 않았다.
- **미검증:** iOS/Android 실기기, 설치형 PWA, 스크린리더 → 9단계 FT-TEST-013.
- **최종 승인 (2026-12-01):** 금속 아이콘 디자인 최종 채택, 400px 미만 헤더 아이콘만 표시, 접근성 이름 변경 2건 승인. FT-UI-012 VERIFIED(로컬 검증 범위). 결과·레이즈 패널 닫기 버튼은 6-4-3에서 검토.

## 6-4-1 플레이어 패널 (FT-UI-022)

2026-11-30 KST · Claude Code · 시작 `72eab3d` · 미커밋. **독립 프리뷰 전용이며 게임 화면에는 적용하지 않았다.** 기준은 공식 프로토타입 `docs/design/references/player-panel-prototype.png`이다.

- **구조:** 원형 아바타가 검은 라운드 패널의 왼쪽 끝에 겹친다. 패널 안에는 아이보리 닉네임 위에 골드 보유 칩을 둔다. 카드 뒷면은 패널 윗테두리에 닿게 얹고, D/SB/BB 원판은 아바타 왼쪽 아래에 둔다. 상태 알약은 하나만 두며 패널 아래 테두리에 걸친다.
- **고정 크기:** 좌석마다 크기가 같다(`panelMetrics`). 카드 뒷면 자리(위), 패널 줄, 상태 알약 아래 절반까지 미리 잡아 두므로, 배지나 상태가 바뀌어도 높이가 변하지 않는다. 좌석 기준점에는 카드 줄이 아니라 패널 줄이 오도록 `pod.offset`으로 맞춘다. 크기는 테이블 이미지 폭에 비례하며(아바타 26~38px, 좌석 폭 88~118px) 글자 크기는 키우지 않았다.
- **정보 우선순위(FT-UI-016):** 보유 칩 12px 굵게 > 닉네임 11px > 상태 9px 알약.
  - 보유 칩은 말줄임 없이 12 → 11 → 10px로 줄여 맞춘다. 그래도 들어가지 않을 때만 줄임 표기(1M, 123.5M)를 쓰며, 이는 결정이 필요하다.
  - 닉네임은 말줄임하고, 전체 이름은 접근성 레이블에 넣는다.
- **상태 한 줄:** 가장 중요한 상태 하나만 보인다. 순서는 WINNER > 턴 타이머 > ALL-IN > FOLD > 기여 금액 > CHECK/CALL/BET/RAISE > 퇴장·일어남이다. 연결 끊김, 재접속 대기, 퇴장은 아바타 왼쪽 위 표식(SVG 아이콘)으로 옮겼다. 그래서 예전처럼 두 번째 상태 줄("팟 기여 …")이 생겨 좌석이 커지는 일이 없다.
- **현재 턴:**
  - 아바타 테두리와 패널 테두리에 같은 네온 골드(`#F2CF6B`)를 쓴다. 바깥쪽에는 넓은 반투명 테두리 한 겹을 더하고, 웹·iOS에서는 그림자 8px을 약하게 준다.
  - 남은 시간은 아바타를 둘러싼 원형 게이지와 알약 속 초 숫자로 표시한다.
  - 색 기준은 기존 서버 시계 정책(`turnVisual`: 50%, 20%)을 그대로 따르며, 20% 이하는 빨간색이다. 색만으로 구분하지 않도록 숫자와 게이지 길이를 함께 쓴다.
  - 새 애니메이션과 효과음은 8단계로 남긴다.
- **내 플레이어:** 아바타가 더 크고(36~46px) 보유 칩은 15px이다. 다른 사람 차례에는 발광 없이 진한 골드 테두리만 두고, 내 차례에만 네온과 타이머가 붙는다.
- **폴드·퇴장:** 아바타 위에 어두운 막을 씌우고, 닉네임 `#B9B2A2`·보유 칩 `#A8956A`로 낮춘다. 대비는 약 6:1 이상을 유지하며, 기존처럼 좌석 전체를 45% 투명도로 만들지 않는다. FOLD 알약을 보여 주고, 카드 표시 여부는 기존 정책을 따른다.
- **빈 좌석:** 착석 가능하면 금색 점선 원과 +, 승인 대기는 모래시계와 "승인 대기" 알약, 그 외에는 흐린 원이다.
- **아바타:** 고양이·강아지·여우·곰·판다·토끼·호랑이·부엉이·너구리·병아리·코알라·펭귄 12종이다.
  - 같은 딥그린 배경, 같은 눈 모양과 반사점, 같은 볼 색, 단색 면을 쓰고, 귀·주둥이 같은 부분은 각지게 그려 지나치게 둥글지 않게 했다.
  - 플레이어 id로 동물을 고정 배정한다(`animalFor`, 표시 전용).
  - `AvatarFrame`(테두리·발광·타이머·표식)과 그림을 분리해서, 나중에 프로필 사진도 같은 프레임에 넣을 수 있다. 사진 업로드·저장소·DB는 만들지 않았다.
- **배치:** `stageLayout(…, podOf)`에 새 좌석 크기를 넘긴다. 테이블 크기 계산은 현재 좌석 크기를 그대로 써서 게임과 같은 크기의 테이블에서 비교한다.
  - 오른쪽 좌석은 카드 뒷면을 패널 바깥쪽 끝에 두어 보드와 겹치지 않게 했다.
  - 빈 베팅 위치가 없을 때 "가장 덜 가리는 위치"를 고르는 규칙은 프리뷰 경로에만 넣었다(게임 경로 무변경, FT-BUG-021 참조).
- **검증 (Windows Node 24.19.0, Chrome):**
  - `node scripts/test-player-panel-preview.cjs`: 79/79 통과.
    - 320/360/390/430/768/1440 모두 가로 넘침 0, 보유 칩·상태 글자 잘림 0, 패널 안 겹침 0(알약×글자, 카드×이름, 카드×표식).
    - 6인·10인 표(상대 차례, 내 차례)에서 좌석·카드·베팅·보드·팟·내 영역 사이 겹침 0. 좌석 높이는 모두 같고, 타이머는 정확히 한 곳에만 표시된다.
    - **알려진 1건:** 320px·10인에서 좌측 두 번째 베팅 알약이 아래 좌석의 카드 뒷면에 약 6px 닿는다. 오른쪽은 팟, 위는 폴드 좌석, 왼쪽은 화면 끝이라 빈 자리가 없다. 실행 결과에 KNOWN으로 표시된다.
    - 비교용 기존 패널은 같은 표에서 320·390·1440px에 겹침이 있다.
  - 타입 검사 0, 모바일 단위 144/144(신규 `player-panel.test.cjs` 6건). 게임 배치 회귀 확인: `test-ingame-card-chip.cjs` 결과는 이전과 같다(126장, 기존 1건).
  - 직접 보기: `node scripts/test-player-panel-preview.cjs --serve`를 실행하고 http://127.0.0.1:4176/ 을 연다. 캡처는 `.qa-web/player-panel-preview/`에 있다.
- **프로토타입과 다른 점:**
  - 동물은 사진 같은 일러스트가 아니라 코드 SVG 평면 그림이다. 별도 일러스트 에셋을 주면 같은 프레임에 바로 넣을 수 있다.
  - 타원형 가로 테이블과 좌석 위치는 따르지 않았다.
  - 턴 알약에는 "턴 진행 중" 문구 없이 시계 아이콘과 초만 넣었다(안내 문구 최소화 원칙).
  - 프로토타입에서 '나'에게 붙어 있던 왕관은 넣지 않았다.
  - 상태 알약은 FOLD 외 상태에도 같은 모양을 쓴다.
- **결정이 필요한 것:**
  - 아주 큰 보유 칩의 줄임 표기(1M 등)를 쓸지 여부.
  - 마지막 액션(CHECK/CALL/BET/RAISE) 표시 여부. 현재 서버 상태에는 좌석별 마지막 액션이 없어, 게임에 적용하려면 기존 액션 기록에서 표시용으로 얻는 방법을 정해야 한다.
  - 320px·10인 베팅 1건을 허용할지 여부.
  - 동물 일러스트를 별도 에셋으로 교체할지 여부.

### 6-4-1 2차: 현재 턴 발광 강화 (2026-11-30, 사용자 지시)

현재 턴 발광이 약하다는 의견에 따라 비교 시안 세 가지를 만들었다(`PlayerPanel`의 `glow` 속성). 게임에는 적용하지 않았다.

- **기존 시안(`basic`):** 1차 그대로다. 1.5px 네온 테두리에 반투명 테두리 한 겹을 더한 정도다.
- **강화 시안(`strong`):**
  - 테두리 두 겹 구조: 2px 선명한 코어 테두리(아바타 링 2.2px) 바깥에 소프트 글로우 3겹을 둔다. 바깥쪽으로 2 / 4.5 / 8px 떨어져 있고, 투명도는 0.6 / 0.3 / 0.13으로 점점 옅어진다.
  - 웹·iOS는 같은 색의 그림자(4/12/24px)를 더한다. Android는 그림자 없이 그린 테두리만으로 같은 모양을 낸다.
  - 아바타 링과 패널 테두리는 같은 층 구성과 색을 쓰고(`haloLayers`), 타이머 게이지와 시간 알약도 같은 코어 색을 쓴다.
- **강화 + 애니메이션(`animated`):**
  - 강화 시안에 느린 호흡을 더했다. 글로우 투명도가 0.55 ↔ 1로 오가고, 한 주기는 충분할 때 2.6초, 50% 이하 2.0초, 20% 이하 1.4초다.
  - 아바타 테두리에는 짧은 빛이 3.2초에 한 바퀴 돈다.
  - 깜빡임이 아니라 부드러운 sin 곡선이다. 투명도와 회전만 바꾸므로 배치는 움직이지 않는다.
  - OS 동작 줄이기 설정에서는 강화 시안처럼 멈춘 상태로 보인다.
- **남은 시간별 변화(`turnGlow`, 기존 서버 시계 50%·20% 기준):**

  | 남은 시간 | 코어 색 | 글로우 세기 |
  | --- | --- | --- |
  | 50% 초과 | 골드 `#FFE08A` | ×1.0 |
  | 50% 이하 | 앰버 `#FFC24F` | ×1.15 |
  | 20% 이하 | 코랄 레드 `#FF7A5C` | ×1.3 |

  색만으로 구분하지 않도록 게이지 길이와 초 숫자도 함께 바뀐다.
- **가독성:** 글로우는 패널 바깥에만 두고 안쪽 배경과 글자색은 그대로다. 시간 알약 숫자의 대비는 단계별로 15.2 / 12.2 / 7.7:1이다(WCAG 4.5:1 이상). 일반·폴드·승리 패널은 1차와 같이 절제된 테두리를 유지한다.
- **검증:** `test-player-panel-preview.cjs` 86/86 통과. 추가된 검사는 다음과 같다.
  - 글로우는 턴 패널에만 있다(행마다 4개, 기존 시안 행은 0개, 일반 플레이어 0개).
  - 테두리 색이 3단계로 바뀐다.
  - 시간 숫자 대비가 4.5:1 이상이다.
  - 애니메이션 시안의 글로우 투명도가 0.57~1.00 사이로 변하고, 강화 시안은 1로 고정된다.
  - 빛 회전은 애니메이션 시안에만 있다.
  - 동작 줄이기에서는 호흡과 회전이 멈춘다.

  기존 테이블 겹침 검사도 모두 통과했고, 알려진 1건(320px·10인)은 그대로다. 모바일 단위 145/145(`turnGlow` 테스트 추가), 타입 0이다.
- **캡처:** `pp-glow-compare-{390,1440}.png`(세 시안 × 세 시간 단계 + 일반·내 차례), `pp-glow-animated-frame2-1440.png`(애니메이션 다른 시점), 테이블 `table-*-new-*.png`(기본값 강화 시안). 프리뷰의 "강화 시안 / 강화 + 애니메이션 / 기존 시안" 버튼으로 테이블에서도 바꿔 볼 수 있다.
- **미검증·주의:** 실기기의 발광 표현(특히 Android는 그림자가 없어 웹보다 약하게 보일 수 있음), 저사양 기기에서의 애니메이션 부하. 글로우가 8px 바깥까지 퍼지므로 좁은 화면에서는 이웃 좌석 가장자리에 옅게 겹칠 수 있다(반투명, 글자 영역은 침범하지 않음). 새 턴 애니메이션의 최종 적용은 8단계 정책을 따른다.

### 6-4-1 결정 반영 (2026-11-30)

- `PlayerPanel`의 `glow` 기본값을 `animated`로 바꿨다. `resolveGlow`는 동작 줄이기나 저사양(`lowPowerHint`: 웹에서 코어 2개 이하, 메모리 2GB 이하, 데이터 절약 모드)일 때 `strong`(정적)으로 바꾼다. 네이티브에는 아직 저사양 판단 신호가 없어 동작 줄이기 설정만 따른다. 미리보기·테스트용으로 `lowPower` 속성으로 강제할 수 있다.
- `compactChips`는 백만 단위 이상을 소수 한 자리로 줄인다(1M, 1.2M, 12.5M, 123.5M). 쓰이는 경우는 `stackFont`가 10px로도 숫자를 넣지 못할 때뿐이다.
- 프리뷰의 턴 강조 비교는 채택안 → 저사양·동작 줄이기 대체 → 강화 시안 → 기존 시안 순서다. 테이블 기본값은 채택안이다.
- 320px·10인 베팅 겹침은 임시 허용한 예외다. 검사 실행 결과에 "KNOWN (temporarily accepted …)"로 계속 표시된다.
- 마지막 액션 표시는 FT-UI-024(데이터 출처 확정 후)로 분리했다. 상태 줄 우선순위에는 자리를 그대로 남겨 두었다.
- 검증: 프리뷰 88/88(대체 행은 글로우가 있고 회전 빛이 없으며 투명도 고정, 테이블은 애니메이션 기본), 모바일 단위 146/146, 타입 0.

### 6-4-1 게임 적용 (2026-11-30, 최종 승인)

- **적용 범위:** `PokerTable`의 받은 패 좌석(물리 좌석 표와 구버전 서버 표 모두), 내 패널, 대기 중인 내 자리.
  - 패가 없는 좌석은 `TableSeat` 버튼을 그대로 쓰고 새 모양만 넣었다(`panel` 속성). 접근성 라벨 "N번 자리 …", 바이인 누르기, 깜빡임, `table-seat`/`table-empty-seat`가 유지된다.
  - 버튼 안에 들어간 패널은 `decorative`로 접근성 트리에서 빠지고 버튼 라벨이 대신한다.
- **서버 상태 → 패널(`panelStateFor`):** 승리, 폴드, 올인은 핸드 값을 쓴다. 턴은 `actorId`이면서 런아웃·정산 중이 아닐 때다. 연결·자리 보존·일어남은 방 멤버 값을 쓰고, 퇴장은 방에 없는 핸드 플레이어다. 초 숫자와 비율은 기존 서버 시계 값과 `turnDurationMs`를 쓴다.
- **베팅 자리:** 이번 스트리트 베팅이 있으면 칩 알약을 보여 준다. 없고 `showContribution`이 참이면 "팟 기여 N" 알약을 보여 준다.
- **배치:** `stageLayout(…, panelMetrics, heroMetrics)`로 패널과 내 패널의 실제 크기를 회피 계산에 넣는다. 테이블 크기 계산은 이전과 같다. 반응 이모티콘의 시작·끝점은 아바타(좌석 기준점)다.
- **웹 애니메이션:** 호흡 3단계(2.6/2.0/1.4초)와 회전을 `StyleSheet.create`의 `animationKeyframes`로 컴파일한다. react-native-web은 인라인 스타일의 keyframes를 무시한다. 프레임마다 JS 작업이 없고, 네이티브는 패널과 아바타가 native driver 루프 하나를 함께 쓴다.
- **검증 결과:**
  - 320×568 6인 사이드팟 겹침이 해결됐다.
  - 실서버 캡처(2·6·10인, 진행·쇼다운·올인·재접속·관전자) 43장에서 레이아웃 문제 0이다.
  - 턴 이동 20회 동안 발광·회전·타이머는 항상 액터에게만 있었고, 이전 액터에게 남지 않았다. 애니메이션 프레임 수는 20회 이동 뒤에도 일정했고(누수 없음), 턴이 없으면 0이다.
  - 동작 줄이기와 저사양에서는 회전 없이 고정 글로우만 보인다. 정산 후에는 발광이 없다.
- **남은 것:**
  - 극단 상황 베팅 겹침: 320px·10인(임시 허용), 320px·9인, 360px·7인. 모두 금액이 큰 베팅이 동시에 놓인 경우다(FT-UI-008·6-4-6 재검토).
  - 최대 인원 E2E의 간헐 실패(FT-BUG-022).
  - 기본 동물 배정은 플레이어 id 해시라, 같은 테이블에 같은 동물이 겹칠 수 있다. 2026-11-30 사용자 결정으로 허용한다(계정별 일관성 우선).
- **베팅 배치 (FT-UI-025 앞당김):**
  - 모든 베팅 알약(칩 + 금액)은 테이블 펠트(`TableSkin.felt`) 안에 둔다. 자기 좌석에서 보드 중심 쪽으로, 실제 크기로 충돌을 검사해서 놓는다(`services/betPlacement.ts`).
  - 공간이 부족하면 칩 더미를 줄이고, 마지막에는 금액만 남긴다. 금액 글자는 줄이지 않는다.
  - 상세는 체크리스트 FT-UI-025를 본다. 남은 예외는 320px·9~10인 아래 모서리 좌석이다.
  - 2026-11-30 사용자 승인으로 이 알고리즘을 채택했다. 남은 예외는 6-4-6 또는 7단계 좌석 레이아웃 최적화에서 다룬다.
  - 캡처: 변경 전 `.qa-web/ingame-card-chip/before-placement/`, 변경 후 `.qa-web/ingame-card-chip/after-placement/`, 실서버 `.qa-web/ingame-after-placement/`.
- **FT-BUG-022 성능 보완:** 웹의 호흡·회전을 단계형 CSS 타이밍(`GLOW_STEPS`: 호흡 반주기 10단계, 회전 48단계)으로 바꿨다. 값이 바뀔 때만 프레임을 합성한다. 화면이 보이지 않으면 장식용 움직임을 멈춘다(`usePageVisible`). 정지 화면의 모습(색·크기·글로우 3겹·그림자·세기)은 같고, 움직임만 약 8회/초(호흡), 15회/초(회전)로 갱신된다. 21개 화면 부하에서 Chrome CPU는 1.57에서 0.26 코어로 줄었다.
- **캡처:**
  - 변경 전: `.qa-web/ingame-before-022/`(실서버), `.qa-web/ingame-card-chip/before-022/`(극단 상황)
  - 변경 후: `.qa-web/ingame-after-022/`, `.qa-web/ingame-card-chip/after-022/`, `.qa-web/player-panel-game/`(턴 이동·대체·쇼다운)

## 6-3-2 카드·칩 코드 컴포넌트 프리뷰 (FT-UI-021)

2026-11-30 KST · Claude Code · 시작 `4091fff` · 미커밋. **프리뷰 전용이며 게임 화면에는 적용하지 않았다.** 디자인 승인 후 별도 작업으로 적용한다.

- **레퍼런스:** 지시 메시지에 첨부된 이미지가 없어 공식 컨셉 보드 우하단의 카드·칩 영역과 지시 문구를 기준으로 했다. 별도 레퍼런스를 받으면 색과 비율을 다시 대조한다.
- **카드 `ClassicCardArtwork`** (`components/ClassicCard.tsx`): props(`card`, `back`, `width`)와 100×140 비율이 기존 `CardArtwork`와 같다.
  - 앞면: 아이보리 `#F4EEDD`, 테두리 `#CDBE9C`. 모든 크기에서 같은 배치를 쓴다(왼쪽 위 큰 인덱스 + 작은 수트, 오른쪽 아래 큰 수트). 그림 카드도 인물 없이 문자로 표시해 작은 크기 가독성과 일관성을 우선했다.
  - 인덱스 서체: 번들된 TM Display(Libre Baskerville, OFL)에 같은 색 얇은 외곽선을 더해 웹·네이티브의 인쇄 굵기를 맞췄다.
  - 뒷면: 네이비 `#1C3A72` 바탕에 마름모 격자 패턴, 아이보리 테두리, 이중 마름모 + Table Mate 스페이드 메달리온. 원근 변형 없이 정면으로 그린다.
- **기존 기능 유지:** `PlayingCard`·`CardFace`에 선택 prop `Artwork`를 추가했다(기본값은 기존 아트). 뒤집기(360ms), 승리 카드 테두리, 폴드 흐림이 신규 아트에서도 그대로 동작하는 것을 프리뷰에서 확인했다.
- **칩 `PokerChip` / `ChipStack`** (`components/PokerChip.tsx`): 단색 몸통, 어두운 측면 띠, 흰 인서트 6개, 안쪽 링, 중앙 액면으로 구성했고 그라데이션·광택은 없다.
  - 레퍼런스 색: 100 빨강, 500 초록, 1K 검정, 5K 파랑, 10K 보라, 50K 금색(금색 칩은 대비를 위해 어두운 글자).
  - **보완 액면 1·5·25(아이보리·갈색·청록)는 레퍼런스에 없다.** 기본 블라인드(10/20) 금액을 표시하려고 추가했으며 확인이 필요하다.
  - 적층은 측면 인서트를 상단 인서트 각도에 맞춰 세로 줄무늬로 정렬했다.
  - 액면 표시 하한: 단독 칩은 22px 미만에서 숫자를 숨긴다. 적층 윗면은 원근으로 납작해져 36px 이상에서만 숫자를 표시한다.
- **성능:** 더미 하나를 Svg 하나로 그리고, 최대 3열 × 8개로 제한한다(`services/chipStack.ts`의 `stackColumns`). 분해는 표시용 그리디 방식이고 금액 자체는 바꾸지 않는다. 10개 더미의 SVG 노드는 678개였다.
- **칩 이동 애니메이션:** 현재 코드에는 칩 이동 애니메이션이 없다(점 + 금액 알약만 있음, FT-ANIM-005 BACKLOG). 그래서 이번에 유지할 대상이 없었고, `ChipStack`은 정적 View라 이후 transform 애니메이션으로 감쌀 수 있다. 베팅 금액 알약은 프리뷰에서 기존(점)과 신규(미니 칩)를 비교한다.
- **프리뷰:** `apps/mobile/test/browser/card-chip-preview-fixture.jsx`. 직접 보려면 `node scripts/test-card-chip-preview.cjs --serve`를 실행하고 http://127.0.0.1:4174/ 를 연다.
- **검증 (Windows Node 24.19.0, Chrome headless):**
  - `node scripts/test-card-chip-preview.cjs`: 19/19 통과. 360/390/430/1440 가로 넘침 0, 52장 1:1.4 비율, 9개 액면, 로컬 서체 로드, 페이지 오류 0. 캡처는 `.qa-web/card-chip-preview/`.
  - 타입 검사(3개 workspace) 0. 모바일 단위 135/135(신규 `card-chip.test.cjs` 4건 포함).
  - information E2E 25, social E2E 42, review-focus 브라우저 검사(종료 코드 0, 페이지 오류 0) 통과.
  - `test-design-system.cjs`는 "320: action labels stay on one line"에서 실패했다. 이 테스트의 입력(`design/`, fixture, 스크립트)은 이번 작업에서 바뀌지 않아 기존 결함으로 보고 FT-BUG-019로 등록했다.
- **미검증:** iOS/Android 실기기(SVG Text 서체 `TMDisplay-Regular` 적용, Pattern 렌더 성능), 설치형 PWA, 저사양 기기에서 다수 칩 렌더링 프레임.

### 6-3-2 2차 보완 (2026-11-30, 사용자 검토 반영)

- **승인·유지:** 카드의 아이보리·클래식 서체·수트·푸른 뒷면, 인물 없는 J/Q/K, 칩 디자인·적층·렌더링 상한은 그대로 유지한다. **1·5·25 액면은 승인됐다.**
- **카드 미세 조정 (`ClassicCard.tsx`):** 면 배치를 `ClassicFaceSpec`(100×140 좌표)으로 분리했다. `ClassicCardArtwork`는 1차 그대로이고, 조정안 두 개를 추가했다. 크기·비율·배치 방식은 모두 같다.
  - `faceTuned`: 인덱스를 모서리에서 떼어 냈다(x 19→22, 기준선 42→45, 작은 수트 66→69, 크기 21→20). 큰 수트는 52 크기로 줄이고 (64, 101)로 옮겨, 오른쪽 여백 약 10, 아래 여백 약 13, 작은 수트와의 간격 6을 확보했다.
  - `faceTunedBold`: 위와 같고 숫자 외곽선만 1.3→2.2로 키웠다. 글자 모양과 간격은 그대로다.
- **테이블 정적 프리뷰:** 실제 테이블 이미지(`tableSkinFor`)와 좌석·보드·내 카드 배치 계산(`stageLayout`)을 그대로 쓴다. 좌석 박스는 `PokerTable`의 크기와 색을 복제했다. 6인·10인, 커뮤니티 5장, 내 카드, 상대 뒷면, 좌석별 베팅 칩(미니 `ChipStack`)을 표시하고, 기존 카드·점 / 1차 / 조정 / 조정+굵게로 전환할 수 있다. 헤더 48px와 액션 영역 128px(자리 표시)를 뺀 높이에서 그린다.
  - 실제 크기(보드 / 내 카드 / 상대 뒷면): 360px 33 / 39 / 13, 390px 36 / 41 / 14, 430px 40 / 47 / 16. 6인과 10인의 카드 크기는 같다.
  - 게임에 적용할 때 주의: 신규 베팅 알약(높이 22, 칩 포함)은 기존 점 알약(높이 18)보다 크다. `stageLayout`의 칩 회피 상자(58×18)도 함께 조정해야 한다. 프리뷰에서는 겹침이 없었다.
- **검증:** `node scripts/test-card-chip-preview.cjs` 61/61 통과.
  - 360/390/430/1440에서 6인·10인 좌석 수, 보드 5장·내 카드 2장·베팅 수, 화면 밖 이탈 0, 보드 위 베팅 겹침 0, 좌석 겹침 0을 확인했다.
  - 1차·조정·굵게 행이 나란히 표시되고 굵기 순서가 맞는지 확인했다.
  - 모바일 단위 136/136(조정 사양 테스트 1건 추가), 타입 검사 0.
  - 캡처: `table-{6,10}-{360,390,430,1440}.png`, 390 전환 캡처 `table-{6,10}-390-{legacy,round1,bold}.png`, `tune-compare-{390,1440}.png`.

### 6-3-2 3차 확정 (2026-11-30, 사용자 결정)

- **앞면:** '조정 + 숫자 굵게'를 채택했다. `faceAdopted = faceTunedBold`이고 `ClassicCardArtwork`가 이 앞면을 쓴다. 검토용 이름 `ClassicCardArtworkTunedBold`는 같은 컴포넌트의 별칭으로 남겼다. 아이보리 배경, 클래식 서체, 수트 배치는 그대로다. 1차 앞면은 비교용 `ClassicCardArtworkRound1`로만 남기고, 채택되지 않은 '조정(기본 굵기)' 컴포넌트는 제거했다.
- **뒷면 단순화:** 마름모 격자 패턴, 안쪽 가는 선, 이중 마름모와 중앙 스페이드를 모두 없앴다. 남은 것은 얇은 아이보리 카드 테두리(`#F4EEDD`, 외곽선 `#CDBE9C`) 안의 네이비 `#1C3A72` 바탕뿐이며, 새 장식이나 그라데이션은 넣지 않았다. 뒷면 SVG 요소는 Rect 2개다(이전에는 패턴 정의와 경로 포함 10개 이상). 패턴 id가 필요 없어져 `useId`와 `cardInk.backLine`·`backRule`도 지웠다.
- **칩:** 디자인과 9종 액면 모두 변경 없음.
- **프리뷰 갱신:** 비교 섹션은 '1차 → 채택' 두 줄로 바꿨다. 테이블 프리뷰의 기본값은 채택 카드이고, 기존 카드·점과 1차 카드로 전환할 수 있다. 게임 화면에는 적용하지 않았다.
- **검증:** 프리뷰 62/62 통과. 뒷면에 패턴·그라데이션이 0개이고 요소가 3개 이하인지 확인하는 검사를 추가했다. 기존 360/390/430/1440 테이블·넘침·비율 검사도 모두 통과했다. 모바일 단위 136/136, 타입 0. 390 전환 캡처는 `table-{6,10}-390-{legacy,round1}.png`이며, 지난 차수의 `-bold` 캡처는 삭제했다.

### 6-3-2 4차 게임 적용 (2026-11-30, 최종 승인)

- **카드:** `PokerCards`의 기본 아트를 `ClassicCardArtwork`로 바꿨다. `PlayingCard`·`CardFace`를 쓰는 모든 곳(커뮤니티, 내 카드, 상대 뒷면, 쇼다운 공개, 승리 5장, 래빗 헌팅, 복기)과 리버 스퀴즈(`ClassicCardDrawing`)가 같은 카드를 쓴다. 크기·비율·뒤집기 애니메이션·승리 강조·폴드 흐림은 기존 코드 그대로다. `CardArtwork.tsx`는 프리뷰 비교에서만 참조하므로 남겨 두었다(FT-UI-019 참조 확인 원칙).
- **베팅 칩:** 좌석과 내 베팅을 `BetPill`로 표시한다. 미니 `ChipStack`(14px 칩, 최대 2열 × 4개, 액면 숫자 없음)과 기존 금액 문구(10px, 칩/BB 전환 그대로)로 구성되고 높이는 20px이다. 테이블 글자를 키우지 않는다는 정책에 따라 프리뷰의 22px·11px 대신 기존 글자 크기를 유지했다.
- **충돌 방지 (`stageLayout`):** 충돌 상자를 58×18에서 `BET_PILL` 84×20(칩 2열 + 7자리 금액 기준)으로 키웠다. 회피 대상에 커뮤니티 카드·팟 외에 내 영역(카드 + 베팅 + 패널), 다른 좌석, 먼저 놓인 알약, 화면 밖을 추가했다. 위치 후보 순서는 안쪽 → 위/아래 → 바깥쪽이다. 옆 좌석의 위·아래 알약은 바깥 가장자리에 맞춘다(`betAlign`, `StageSlot`에 추가한 선택 필드).
- **검증:** `node scripts/test-ingame-card-chip.cjs <label> [--expect-new]`는 실제 GameScreen과 합성 상태로 2~10인 × 320/360/390/430/768/1440을 측정한다.
  - 대상 상황: 최대 베팅 1,000,000, 긴 닉네임, 전원 동시 베팅, 올인·사이드팟, 런아웃, 쇼다운, 래빗, 복기, BB 전환.
  - 겹침: 변경 전 126장 중 25장 → 변경 후 1장. 남은 1장은 320px 6인 사이드팟에서 "팟 기여" 2줄 상태 좌석과 알약이 닿는 경우로, 변경 전에도 있었다.
  - 변경 후 모든 카드가 클래식 디자인이고 모든 베팅 알약에 칩 그림이 있다. 기능 확인 5/5.
  - 캡처: `.qa-web/ingame-card-chip/{before,after}/`, 실서버 캡처 `.qa-web/ingame-after/`(43장, 레이아웃 문제 0).
- **칩 이동 애니메이션:** 8단계 FT-ANIM-005에서 진행한다. `BetPill`은 transform으로 감쌀 수 있는 정적 View다.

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
