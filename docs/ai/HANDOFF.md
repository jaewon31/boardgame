# AI 작업 인계 (Claude Code ↔ Codex)

이 문서는 다음 작업자(Claude Code 또는 Codex)가 **이 문서와 `git status`만으로** 현재 상황을 이어받기 위한 단일 인계 기록이다. 공통 규칙은 [AGENTS.md](../../AGENTS.md), 장기 현황은 [PROJECT_STATUS](../PROJECT_STATUS.md)에 있다. 여기에는 "지금 진행 중인 것과 다음 할 일"만 두고, 상세 근거는 링크한다.

## 1. 기준점

**최신: 2026-12-02 Claude Code · 6-4 완료.** 6-4-6·마무리 정리를 로컬 커밋하고 `feature/seat-management`를 GitHub에 백업 push했다(자동 배포 없음 확인, 5절). 남은 일 분류는 체크리스트 9절.

**이전: 2026-12-02 Claude Code · 6-4-6.** HEAD `71c8ed8`(6-4-5 로컬 커밋). 승리 막대, 중복 UI 정리, 무조건 콜 최초 안내, 베팅 배치(320px 9·10인), 좌석 터치, 미니 카드 간격, 가독성, 미사용 코드 정리. 기록은 5절.

**이전: 2026-12-02 Claude Code · 6-4-5(로컬 커밋 `71c8ed8`).** HEAD `38bfe45`. 칩 승인 영역 통합, 초대 제목 아이콘 제거, 공통 버튼 누를 때 이동 0, `TableButton`, '★ … 승리' 제거, 승리 상태 시각화(FT-UI-030), 동작 줄이기, 터치 44px, 상태 알약 10px. 기록은 5절.

**이전: 2026-12-02 Claude Code · 6-4-4 마무리 FT-UI-027(로컬 커밋 `38bfe45`).** HEAD `f1c123a`. '내 패 모두에게 공개' 버튼·문구·클라이언트 진입 경로 제거(카드 터치로 통일), 서버 `revealCards`는 두 장 자발 공개로 처리(새 클라이언트가 숨길 수 있음), 쇼다운 패배자 공개·숨기기. 인게임 좌측 메뉴 버튼 보이는 높이 44→36·누를 때 이동 0, 승인·거절 `ApprovalButtons`(샴페인·어두운 루비, 처리 중 잠금). 중복 점검 원칙을 AGENTS·decisions·체크리스트에 등록, FT-UI-028·029·FT-ANIM-019 등록. 검증: 타입 0, 서버 428/428, 모바일 168/168, 메뉴·승인 53/53, E2E 회귀 통과. 커밋·push·배포 없음.

**이전: 2026-12-01 Claude Code · FT-UI-026 카드 공개·숨기기·재공개 완성(서버·프로토콜 변경 포함, 미커밋).** HEAD `f1c123a`. 사용자 승인으로 서버에 `setShownCards`(한 이벤트 1~2장, 중복 무변경, 초당 12회)와 `cardVisibility` 표시를 더하고 테이블 공개 상태(`visible`)와 복기 이력(`shown`)을 분리했다. 쇼다운·올인 카드는 숨길 수 없다. 클라이언트는 예약 카드를 정산 때 한 이벤트로 보내고, 이후 터치로 숨기기·재공개한다(상대 화면 앞면↔뒷면 뒤집기). `cardShow`는 400ms 묶음을 없애고 전용 `flip` 레인에서 재시작한다. FT-ANIM-018(8단계 전체 사운드 점검) 등록. 검증: 타입 0, 서버 426/426, 모바일 168/168, social E2E 65/65, 회귀 E2E 통과. 서버 변경이므로 배포 시 Railway 재배포 필요. 커밋·push·배포 없음.

**그 전: 2026-12-01 Claude Code · FT-UI-026 폴드·카드 공개 게임 적용(미커밋).** HEAD `f1c123a`. 프리뷰 승인 후 최종 정책 반영: 폴드 회색·88%(상대 회색 뒷면), 핸드 중 예약·취소(기기 저장·새로고침 복구), 종료 시 기존 `showCard` 1회, 무쇼다운 승자 공개, 골드 강화, `cardShow` 효과음. 서버 무변경. 공개 후 숨기기·재공개는 서버 미지원 → [변경안](../table-mate-design-system.md#폴드카드-공개-연출-ft-ui-026-게임-적용)만 보고(승인 대기). 공통 버튼 터치음 없음 → FT-ANIM-017 등록.

**그 전: 2026-12-01 Claude Code · 6-4-3·6-4-4 게임 적용 + FT-BUG-023 + FT-UI-026 카드 공개 프리뷰(미커밋).** HEAD `f1c123a`. 사용자 최종 승인에 따라 레이즈 A안·분리 게이지·광택 v2를 `GameScreen`에 적용했다. 테이블 절대 고정·안내 문구 제거 원칙을 decisions에 등록했다. 검증: 타입 0, 모바일 165/165, 인게임 레이즈 93/93, betting 31/31, game·input·capacity 26·table-ux 43 통과. 카드 공개는 프리뷰 27/27이고 서버 무변경(예약은 기기 저장 방식으로 가능). 커밋·push·배포 없음. 다음: 사용자 확인, 카드 공개 결정 2건(예약 서버 저장 여부·효과음), 커밋 승인.

**이전: 2026-12-01 Claude Code · 6-4-3·6-4-4 독립 프리뷰 보완(미커밋, 게임 미적용).** HEAD `f1c123a`. 사용자: 방향 승인, A안·보라 올인·원형 X 채택, **테이블 고정·부가 UI 오버레이 원칙**. 테이블 고정 인터랙티브 프리뷰(`/table`), 패널 밖 세로 게이지, 키보드 [완료](베팅 없음), 광택 v2를 반영했다. 프리뷰 130/130, 모바일 165/165, 타입 0. 신규 FT-BUG-023(폴드 시 내 패널 이동, 게임 코드). 결정 5건은 [보완 절](../table-mate-design-system.md#6-4-36-4-4-보완-2026-12-01-독립-프리뷰만--게임-미적용--미커밋). push·배포·커밋 없음.

**이전: 2026-12-01 Claude Code · 6-4-3 FT-UI-017 레이즈 시트 + 6-4-4 FT-UI-023 보석 액션 버튼 독립 프리뷰(미커밋, 게임 미적용).** HEAD `f1c123a`. 디자인 승인과 결정 7건([디자인 시스템 6-4-3 절](../table-mate-design-system.md#6-4-3-레이즈-패널-ft-ui-017--6-4-4-액션-버튼-ft-ui-023-독립-프리뷰))을 기다린다. push·배포 없음. `.agents/`·007 SQL·레퍼런스 PNG는 미추적 상태로 보존했다.

**이전: 2026-12-01 Claude Code · 6-4-2 FT-UI-012 마감(로컬 커밋 `feat: unify in-game controls with metallic SVG icons`, 부모 `8991de5`, 정확한 SHA는 `git log -1`).** 사용자 승인으로 VERIFIED(로컬 검증 범위). 프리뷰·게임 적용·테스트·레퍼런스 PNG를 한 커밋으로 묶었다. `.agents/`·007 SQL 제외, push·배포 없음. 다음은 6-4-3(레이즈 패널, 결과·레이즈 패널 닫기 버튼 검토 포함)이며 착수 지시를 기다린다.

**이전: 2026-12-01 Claude Code · 6-4-2 FT-UI-012 기능성 아이콘 인게임 적용(미커밋).**

**이전: 2026-11-30 Claude Code · 6-4-2 FT-UI-012 기능성 아이콘 독립 프리뷰(미커밋, 게임 미적용).** 공식 레퍼런스 `docs/design/references/icon-design-prototype.png`(미추적, 보존) 기준 금속 아이콘 23종과 프리뷰를 만들었다. 디자인 승인과 결정 5건을 기다린다. push·배포 없음.

**최신: 2026-11-30 Claude Code · 6-4-1 FT-UI-022 묶음 마감(로컬 커밋 `feat: redesign player panels and optimize table bet placement`, 부모 `72eab3d`, 정확한 SHA는 `git log -1`).** 플레이어 패널, FT-BUG-022 발광 성능, FT-UI-025 베팅 배치를 한 커밋으로 묶었다. FT-UI-022·FT-BUG-022는 VERIFIED(로컬 범위)이고, FT-UI-025는 잔여(320px·9~10인)를 남겨 진행 중이다. `.agents/`·007 SQL은 미포함, push·배포 없음. 다음은 6-4-2이며 착수 지시를 기다린다.

**최신: 2026-11-30 Claude Code · FT-UI-022 플레이어 패널 실제 게임 적용 + FT-BUG-022 성능 보완(미커밋, 커밋 승인 대기).** 프리뷰와 게임 적용을 FT-UI-022 한 작업 단위로 묶었다. 웹 발광을 단계형 CSS로 바꾸고 화면이 숨겨지면 멈추게 해서 capacity E2E가 6/6 연속 통과했다. FT-UI-024는 정책만 기록했고, 베팅 겹침은 FT-UI-025(6-4-6)로 등록했다. push·배포 없음.

**최신: 2026-11-30 Claude Code · 6-4-1 FT-UI-022 플레이어 패널 독립 프리뷰(미커밋).** 사용자 승인으로 `feature/seat-management`를 `72eab3d`까지 백업 push했다. 자동 배포는 없음을 확인했다(GitHub Actions 대상 브랜치 아님, Railway 운영은 `main`·자동 배포 꺼짐, Cloudflare Pages 자동 배포 꺼짐·Preview None). 6-4 세부 단계 6-4-1~6-4-6을 체크리스트에 등록했다. 패널은 게임 미적용이며 커밋은 디자인 승인 후 한다.

**최신: 2026-11-30 Claude Code · FT-UI-021 마감.** Codex 독립 검증(신규 치명적 문제 없음)을 기록하고 FT-UI-021을 VERIFIED(로컬 검증 범위)로 바꿨다. 사용자 지시로 로컬 커밋 2개를 만들었다: `docs: record UI UX improvement roadmap`(UI/UX 개선 계획 문서), `feat: integrate classic cards and poker chip artwork`(카드·칩 구현과 마감 문서). 정확한 SHA는 `git log -2`. `.agents/`와 007 SQL은 커밋에서 제외했다. push·배포 없음. 다음 단계는 6-4(FT-UI-012~019·FT-BUG-018)이며 사용자 착수 지시를 기다린다.

**최신: 2026-11-30 Claude Code · 6-3-2 FT-UI-021 카드·칩 실제 게임 적용(미커밋).** 확정 카드(`ClassicCardArtwork`)를 카드가 보이는 모든 영역에 적용하고, 베팅 표시를 미니 칩 알약으로 바꾸고, `stageLayout`의 충돌 기준을 조정했다. 로컬 자동 검증 완료(5절 기록). 미커밋 변경은 두 묶음이다. (1) 이전 UI/UX 계획 문서: `docs/decisions.md`의 "UI/UX Pro Max 분석 반영 정책" 절, 체크리스트 6-4·6-5 항목(FT-UI-012~020·FT-BUG-018)·로드맵·FT-UI-006/007/FT-ANIM-011 이력. (2) FT-UI-021 카드·칩: 5절 기록의 파일 목록. push·배포 없음.

**최신: 2026-11-30 Claude Code · UI/UX 개선 계획 문서화(문서만, 미커밋).** 6-4 인게임 디자인 시스템 완성(FT-UI-012~019·FT-BUG-018)과 6-5 홈·로비 적용(FT-UI-020)을 체크리스트에 등록하고, 정책을 [decisions.md](../decisions.md#2026-11-30--uiux-pro-max-분석-반영-정책)에 기록. 제품 코드 무변경, 6-4는 착수 지시 대기.

**최신: 2026-11-30 Claude Code · 6-3-1 FT-UI-011a 테이블 배경·버튼 시각 보정(로컬 커밋 `style: chairless table and premium action buttons`, 부모 `a173d54`).** 의자 없는 테이블로 교체(좌표 ±2px 일치, 그대로 사용). 공통 `Gradient` 버튼 마감과 `ActionSurface`를 추가해 액션 바·레이즈 패널·공통 Button에 적용. 클라우드·VM Node 22 전 회귀 PASS, 캡처 변경 전후 각 43장 문제 0. **Windows Node 24 미실행**(스크립트 준비). [6-3-1 절](../table-mate-ingame-ui.md#6-3-1-테이블-배경버튼-시각-보정-ft-ui-011a). push/배포 없음.

**최신: 2026-11-30 Claude Code · 6-3 FT-UI-011 인게임 UI 리뉴얼(로컬 커밋 `feat: renew Table Mate in-game table UI`, 부모 `d702f60`).** 제공된 세로 테이블 이미지를 실제 에셋으로 등록(contain, 비율 유지)하고 좌석·카드·팟·히어로를 이미지 좌표로 배치. 컨셉 보드 4번째 화면 기준. 타입0·서버416·모바일131·디자인47·capacity/seat29/UX43/betting30/information25/social42/game/input/review-focus PASS, 인게임 캡처 36장 겹침·잘림 0(클라우드·VM Node 22, **Windows Node 24 미실행**). [6-3 문서](../table-mate-ingame-ui.md). push/배포 없음.

**최신: 2026-11-29 Claude Code · 6-2-1 FT-UI-010a 디자인 시스템 시각 보정 완료(로컬 커밋 `style: refine Table Mate gold and typography`, 부모 `5032537`).** 골드를 샴페인/브론즈(`#C9A75A`/`#E3C98A`/`#8E6A2D`/`#B9924A`)로, 서체를 로컬 OFL 번들(TM Inter·웹 전용 TM Sans KR·Italiana)로 교체. 토큰·공통 컴포넌트·갤러리·폰트 로딩(App 루트 1줄)만 수정. 타입0·서버416·모바일131·디자인47·input/seat29/betting30/UX43·웹 export·릴리스/Pages 검사 PASS(클라우드 Node 22·사용자 PC VM Node 22, **Windows Node 24 미실행**). 컨셉 보드 원본 미열람(접근 거절)·Pretendard/Marcellus 미번들(오프라인). [6-2-1 절](../table-mate-design-system.md#6-2-1-시각-보정-ft-ui-010a). push/배포 없음.

**최신: 2026-11-29 Codex · 6-2 FT-UI-010 공통 디자인 시스템 구현·로컬 검증 완료. feature/seat-management, 시작 f037ec0. 사용자 승인 로컬 커밋 `feat: add Table Mate shared design system`(부모 f037ec0, 정확한 SHA는 git log -1). 타입0·서버416·모바일131·웹/PWA·디자인28·input/seat29/UX43/betting30 PASS. 최초 서버 간헐 실패 FT-BUG-017 기록. 전체 화면/테이블 그래픽은 후속, 실기기는 FT-TEST-013. SQL SHA-256 불변·커밋 제외. push/배포/원격 변경 없음. [구조·사용법·파일·검증·후속](../table-mate-design-system.md).**

**최신: 2026-11-29 Codex · 6-1단계 FT-BRAND-001 Table Mate 리브랜딩 구현·로컬 검증 완료.** 실제 저장소 Desktop/boardgame, 브랜치 feature/seat-management, 시작 HEAD `7dbe96f`. 사용자 지시로 로컬 커밋 `chore: rebrand user-facing service as Table Mate` 준비/저장(부모 `7dbe96f`, 정확한 SHA는 `git log -1`). 타입0·서버416·모바일131·웹/PWA·주요 E2E 모두 통과. [파일/검증/후속 상세](../table-mate-rebranding.md). 기존 미추적 `supabase/migrations/007_friend_stats_permission.sql` SHA-256 `89CCBA7A1054846E1689020E39045B91736B9996C9CE96BAC1B5695A06F63C49` 불변·커밋 제외. push·배포·원격 콘솔/DB 변경 없음. 아래 기준점은 과거 검증 이력이다.

2026-11-29 Codex 집중 검증 (`15b3e83` 대 `5adf453`): FT-BUG-015 해결 확인. FT-BUG-016 최초 응답 유실·재접속은 해결됐지만, 캐시가 있는 핸드의 갱신 응답 유실 시 타임아웃 후 ↻가 나타나지 않는 P2 잔여 결함으로 5단계 완료 보류. Windows Node 24.19.0 타입0·서버405/405·모바일130/130·social42·information25·기존 독립5/5·기존 브라우저 재접속42 PASS. 제품 수정 없음, 6단계 미착수. [집중 보고서](../ft-feat-011-final-review.txt). 아래는 과거 기록.

2026-11-29 Codex 최종 독립 재검증: HEAD `5adf453`, Windows Node 24.19.0. 타입 0·서버 392/392·모바일 129/129·필수 E2E 전부 통과(social 도구 shim 수정 후 42). A/B/C 해결 확인, D 구 공개/옛 체크포인트 출처 잔여(FT-BUG-015), E 응답 유실 후 복기 로딩 고착 신규(FT-BUG-016)로 **최종 완료 보류**. 10석20인·리뷰10개 액션 3,192,375→174,351B(94.5% 감소). 제품 수정·커밋·push·배포·실사용 접근 없음. 6단계 미착수. [최종 보고서](../ft-feat-011-final-review.txt). 아래 기록은 과거 이력이다.

갱신: 2026-11-28 KST · Claude Code · FT-FEAT-011(5단계) 구현·자체 검증 후 단일 로컬 커밋 `feat: add table chat, reactions, rabbit hunting and hand review`(부모 `8cb9dfa`, 정확한 해시는 `git log -1`). 원격 추적 ref 대비 +5, push 없음. 기존 미추적 SQL만 커밋 제외·SHA-256 `89CCBA7A…3C49` 불변. 배포/DB 변경/실사용 환경 접근 없음. **역할: Claude Code = 구현·자체 검증, Codex = 독립 리뷰·Windows Node 24·브라우저 E2E 최종 검증(사용자 지시 2026-11-28 21:01).** 6단계 미착수.

(직전) 갱신: 2026-11-28 KST · Codex · Claude 독립 검토 후 FT-FEAT-010 최종 보완·필수 로컬 검증 완료.

현재 기준: Desktop/boardgame, feature/seat-management. 사용자 조건부 커밋 승인을 충족해 기존 4단계 구현+보완을 feat: improve game information and showdown equity 단일 커밋으로 저장(부모 3a1fc63, 정확한 해시는 git log -1). 원격 추적 ref 대비 기존 +3에서 이번 커밋 후 +4, push 없음. 기존 미추적 SQL만 커밋 제외·SHA-256 89CCBA7A1054846E1689020E39045B91736B9996C9CE96BAC1B5695A06F63C49 불변. 배포/DB 변경/실사용 환경 접근 없음. 5단계 미착수. 아래 과거 기록은 당시 기준이다.

(과거 2단계 기준) FT-FEAT-007 커밋(`a91e6c5`) · FT-FEAT-008 보완 후 커밋(`feat: improve table seating and room management UX`)

과거 기준: Desktop/boardgame, feature/seat-management, HEAD = `feat: improve table seating and room management UX`(부모 `a91e6c5`, 둘 다 로컬 커밋·push 없음, 해시는 `git log -2`). 작업본에 남은 것은 기존 미추적 supabase/migrations/007_friend_stats_permission.sql(보존, SHA-256 89CCBA7A…3C49 불변)뿐이다. 아래 과거 표는 이력이며 최신 기준은 1절 맨 위와 2절 최신 기록이다.

(이전 기준: 2026-11-27 Codex · HEAD d8deebb · FT-FEAT-007 구현·로컬 검증 완료)

> **실사용 테스트 환경 고정(2026-11-25 23:21 KST 사용자 결정)**: 웹 `https://fix-multiplayer-stability.friends-table-staging.pages.dev` + Railway `friends-table-mp-test`/`boardgame-server-test` + 기존 테스트 Supabase + 기존 Volume `/data`·SQLite 경로. 이후 모든 실사용 테스트 배포는 이 환경을 재사용하고 계정·친구·전적을 보존한다. DB 초기화·Volume 삭제·Supabase 변경·URL 변경 금지, 자동화 테스트는 실데이터와 격리. 상세 [체크리스트](../DEVELOPMENT_CHECKLIST.md) 1.7절, [decisions.md](../decisions.md).

> **Git push와 배포 분리(2026-11-26 00:13 KST 사용자 결정)**: push는 어떤 브랜치든 배포를 일으키지 않는다. Cloudflare Pages Production·Preview 자동 배포 끔, Railway 운영 자동 배포 끔, 테스트 Railway는 CLI 수동. 배포는 승인 후 `wrangler pages deploy … --branch <고정 브랜치>`·`railway up`(ID 명시)만. 상세 [체크리스트](../DEVELOPMENT_CHECKLIST.md) 1.8절.

> **현재 작업 브랜치(2026-11-25 00:30 KST 추가, Claude Code)**: `feature/seat-management` — `fix/multiplayer-stability` `e230511`에서 분기, ~~커밋 없음(모든 변경 미커밋)~~ → 2026-11-25 `3a28b09` 커밋, 2026-11-26 문서 커밋과 함께 `origin/feature/seat-management`로 push. 아래 표는 2026-11-22 기준 기록으로 그대로 둔다. 좌석·재접속·리바이 작업의 현재 상태는 2절 맨 위 블록과 [좌석 관리](../seat-management.md), [체크리스트](../DEVELOPMENT_CHECKLIST.md) 7A절.

| 항목 | 값 |
| --- | --- |
| 작업본 | `C:\Users\jwseo\Desktop\boardgame` |
| 브랜치 / HEAD | `fix/multiplayer-stability` (로컬 전용, upstream 없음). 분기점 `a1505a2` = `codex/consolidate-friends-table` HEAD. 이 브랜치 커밋: `2e97126` 인계 문서, `9366e4a` CI 트리거, `27a9148` 지연 관측 로그, `df6fea3` 관측 정확도·roomRef HMAC 수정, 이어서 초대 링크 수정·본 문서 갱신. 최신 HEAD는 `git log -1`로 확인 |
| 이전 브랜치 | `codex/consolidate-friends-table` @ `a1505a2` — 그대로 보존, 이후 커밋 없음 |
| 미푸시 커밋 | `353723e`, `1b09bd1`, `29085e1`, `50ea5cd`, `e3d5992`, `903a7dd`, `a1505a2` + 이 브랜치의 커밋. 원격 어느 브랜치·태그에도 없음 |
| GitHub 원격 백업 | **보류**(사용자 결정 2026-11-22). 계획: 태그 `backup/consolidate-20261122`(→`a1505a2`), 브랜치 `codex/consolidate-friends-table`. force push 금지. push는 Pages·Railway 설정 확인 후 사용자 PC에서 실행 |
| 원격 (2026-11-22 `ls-remote`) | `main`=`a666688`(조상), `deploy/web-staging`=`codex/tempo-hand-history`=`595cd67`(분기, 앱 코드는 `353723e`와 동일). 로컬 `origin/*` 추적 ref는 오래됨(fetch 전) |
| 미커밋 변경 | 없음 예정 — 아래 문서 변경은 사용자 승인으로 로컬 커밋(`git log -1`로 확인, push 안 함). 대상: 본 문서(Preview 사전 점검 기록 + 정책 변경), `AGENTS.md`, 신규 `docs/deployment-workflow.md`, `docs/web-staging-runbook.md`·`docs/web-existing-server-runbook.md`·`docs/decisions.md`·`docs/PROJECT_STATUS.md`·`docs/README.md`·`docs/web-deployment.md`. 코드는 `290cb8a`(E2E)·`21c7297`(카드·효과음)까지 커밋. push 안 함 |
| 백업 | `C:\Users\jwseo\Desktop\boardgame-backups\20261122-020217\` — `repo-all.bundle`(전체 ref), `uncommitted.patch`, `worktree/`(미커밋·미추적 파일 원본 + CLAUDE.md), `status.txt`, `HEAD.txt`, `branches.txt`. 검증: bundle verify, 클론 후 HEAD 일치, 패치 역적용 check, 파일별 바이트 비교 모두 통과. 무시 파일(.env.local, SQLite 등)은 백업에 포함하지 않음 |

## 2. 현재 상태와 진행 중 작업

- **최신: 6-1단계 리브랜딩(FT-BRAND-001) IMPLEMENTED.** 공식명 Table Mate / 테이블 메이트, PLAY · LEARN · IMPROVE. 사용자 노출 문자열·Expo·PWA·웹 메타·공유·정책만 변경. 저장 키·PWA id/scope/start_url·초대 scheme·네이티브 ID·서버/DB/패키지/환경변수 불변.
- 다음: [보고서](../table-mate-rebranding.md)의 실제 인증/기존 설치 PWA/실기기 수동 검증, 외부 콘솔 표시명 검토. 기존 FT-UI-002·009 그래픽/UI 작업은 미착수이며 별도 지시 필요. 실서버 배포·push·인프라 변경은 승인 전 실행 금지. 아래는 1~5단계의 기존 기록.

- **최신: 2026-11-29 03:03 5단계(FT-FEAT-011) 공식 완료 — 6단계 착수 가능.**
  - 사용자 직접 검증(Windows Node 24.19.0, HEAD `9da134b`): 타입 0(shared·server·mobile), 서버 416/416, 모바일 131/131, Review Focus Browser 12/12, Social E2E 42/42, 브라우저 오류 0.
  - FT-BUG-012~016 해결·검증. 카드 보안·캐시 격리 회귀 없음, 출시 전 해결이 필요한 신규 기능 결함 없음.
  - 9단계(FT-TEST-013) 이월: FT-UI-008, Android/iOS 실기기, 장시간 멀티플레이·부하, 최종 버전 혼합 호환성, 복기 요청의 예외적 응답 순서 불일치 가능성.
  - 다음: 6단계(FT-UI-002·009 독자 UI 에셋·디자인 시스템)는 사용자 착수 지시 후 시작. 그 전에는 착수하지 않는다. 아래 블록은 과거 기록.

- **최신: 2026-11-29 02:33~ Claude Code — FT-BUG-016 P3 수정 (IMPLEMENTED, 사용자 Windows 검증 대기)**. `badd649` 위에 추가 로컬 커밋 1개(amend 없음, 해시 `git log -1`).
  - 경위: Codex 한도로 Claude Code가 `badd649` 최종 검증 수행. 단위 412/131 통과, 브라우저는 VM에서 실행 불가(`.qa-web/node_modules`가 Windows 정션, Playwright·Chromium 없음, 레지스트리 차단). 검증 중 P3 발견: 이전 요청의 `not_found` 거절이 보여 주는 다른 핸드(유효 캐시)를 실패로 표시해 동작 없는 ↻가 남고, 진행 중 요청도 버림.
  - 수정: `apps/mobile/src/services/RoomClient.ts`만. 연결별 복기 요청 순서 기록(`reviewSent`)으로 거절을 가장 오래된 미응답 요청에 연결, 그 요청이 현재 미완료 요청일 때만 종료, 실패는 보여 주는 핸드·캐시 비최신일 때만. 프로토콜 무변경. 회귀 `apps/server/test/review-recovery.test.ts` +4.
  - 자체 검증(Node 22 VM): tsc 0, 서버 416/416, 모바일 131/131, 구 코드에서 신규 회귀 3개 실패.
  - **사용자가 할 일(Windows)**: testing 최신 절 명령 5개. 예상 타입 0·서버 416·모바일 131·집중 브라우저 12/12·social 42/42. 통과 시 5단계 완료 판정, 그 전까지 보류. 6단계 미착수.

- **최신: 2026-11-29 02:14~ Claude Code — FT-BUG-016 마지막 잔여 수정 (IMPLEMENTED, Codex 재검증 대기)**. `53f7496` 위에 추가 로컬 커밋 1개(amend 없음, 해시 `git log -1`).
  - 원인: 패널이 캐시가 있으면 ↻를 그리지 않음(`HandReview.tsx` `!review` 조건) + `RoomClient`가 재시도 시작·재접속 재요청·오래된 revision 응답에서 실패 상태를 미리 지움, 오래된 응답이 새 revision 요청을 끝냄.
  - 수정: `apps/mobile/src/components/HandReview.tsx`(실패면 ↻ + 기존 복기), `apps/mobile/src/services/RoomClient.ts`(실패 해제는 색인 revision 이상 수신 또는 not-modified 확인 시만, 오래된 응답은 새 요청 유지). 회귀 `apps/server/test/review-recovery.test.ts` +7, `apps/mobile/test/social-ui.test.cjs` +1.
  - 자체 검증(Node 22 VM): tsc 0, 서버 412/412, 모바일 131/131, 구 코드에서 신규 회귀 실패 확인.
  - **Codex가 할 일**: Windows Node 24 typecheck·서버·모바일, `node scripts/test-review-focus-browser.cjs`(12/12 기대), `ft011-close-browser.cjs` 재실행. 검수 지점: `RoomClient` `handReview`/`handReviewNotModified` 처리의 `settles`·`latest` 조건, `requestReview`와 `reviewsFor(joined)`에서 실패 해제 제거.

- **최신: 2026-11-29 Codex 집중 검증 (`15b3e83` 대 `5adf453`): FT-BUG-015 해결 확인. FT-BUG-016 최초 응답 유실·재접속은 해결됐지만, 캐시가 있는 핸드의 갱신 응답 유실 시 타임아웃 후 ↻가 나타나지 않는 P2 잔여 결함으로 5단계 완료 보류. Windows Node 24.19.0 타입0·서버405/405·모바일130/130·social42·information25·기존 독립5/5·기존 브라우저 재접속42 PASS. 제품 수정 없음, 6단계 미착수.**
  - 다음 작업: 사용자 지시 후 cached revision < index revision인 갱신 요청의 8초 timeout에도 ↻를 표시하고 최신 공개/SHOW 갱신 회귀 추가. node scripts/test-review-focus-browser.cjs의 실패1건을 해결할 것.
  - 동일 방 계정 전환의 캐시/미완료 요청/이전 콜백/타이머 격리 PASS. 10석20인·리뷰10개 일반 액션174,355B로 전송 절감 유지.
  - 문서/검증 도구만 사용자 승인 로컬 커밋, 제품 수정 없음. 6단계 착수 가능 상태가 아님. FT-UI-008은 UI 단계, 실기기·OS 키보드·저속 단말·실사용 인증·20인 장시간은9단계 이월.

- **최신: 2026-11-29 01:46~ Claude Code — FT-FEAT-011 잔여 P2 보완 (IMPLEMENTED, Codex 재검증 대기)**. `5adf453` 위에 추가 로컬 커밋 1개(amend 없음, 해시 `git log -1`). Codex의 미커밋 문서(체크리스트·현황·본 문서·testing 수정, `docs/ft-feat-011-final-review.txt` 신규)와 `scripts/test-social-e2e.cjs` shim 수정은 내용 그대로 보존해 **이 커밋에 포함**했다.
  - FT-BUG-015 잔여: legacy `revealCards`도 자발 공개로 기록, 체크포인트 `sourcesKnown`, 옛 정산 핸드는 unknown 유지. FT-BUG-016: 패널이 보여 주는 핸드와 연결·방·세션 단위 미완료 요청 분리, 재접속·세션 변경 뒤 1회 재요청, 타임아웃 후 ↻ 재조회, 늦은 응답 무시. 정책 [decisions](../decisions.md#2026-11-29--ft-feat-011-잔여-p2-보완-ft-bug-015-잔여ft-bug-016), 검증 [testing](../testing.md#2026-11-29-ft-feat-011-잔여-p2-보완-자체-검증-claude-code).
  - 자체 검증(Node 22 VM): tsc 0, 서버 405/405(2회), 모바일 130/130. 신규 회귀는 구 코드에서 실패 확인(015: 5/6, 016: 7/7).
  - **Codex가 할 일**: testing 최신 절 명령(Windows Node 24, social E2E, Codex의 `ft011-final-extra.test.mjs`·`ft011-final-review-reconnect.cjs` 재실행), 혼합 버전. 검수 지점: `hand.ts` `revealCards`/`sourcesKnown` 복원 규칙, `RoomClient` `fetchReview`/`reviewsFor(joined)`/응답 수락 조건, `HandReview` `onRelease`·`review-retry`.

- **최신: 2026-11-29 Codex 최종 독립 재검증: HEAD `5adf453`, Windows Node 24.19.0. 타입 0·서버 392/392·모바일 129/129·필수 E2E 전부 통과(social 도구 shim 수정 후 42). A/B/C 해결 확인, D 구 공개/옛 체크포인트 출처 잔여(FT-BUG-015), E 응답 유실 후 복기 로딩 고착 신규(FT-BUG-016)로 **최종 완료 보류**. 10석20인·리뷰10개 액션 3,192,375→174,351B(94.5% 감소). 제품 수정·커밋·push·배포·실사용 접근 없음. 6단계 미착수.** [근거/재현/권고](../ft-feat-011-final-review.txt).
  - 다음 작업은 사용자 지시 후 FT-BUG-015 잔여 및 FT-BUG-016 보완. 이번 검수에서는 직접 수정하지 않고 대기한다.
  - 테스트 도구 `scripts/test-social-e2e.cjs`의 viewport 기본값만 2줄 수정(기존 assertion 보존). 문서/도구 미커밋, SQL 불변.
  - 구9c/신5ad 서버×클라이언트4조합+구8cb 서버2조합 기본 프로토콜 PASS. 실기기 Android/iOS, 실제 인증 전환·운영 미검증.

- **최신: 2026-11-28 23:28~ Claude Code — FT-FEAT-011 독립 검증 결함 보완 (IMPLEMENTED, Codex 재검증 대기)**. 기준 `9c32875` 위에 추가 로컬 커밋 1개(amend 없음, 해시 `git log -1`). Codex의 미커밋 문서(체크리스트·현황·본 문서 수정, `docs/ft-feat-011-independent-review.txt` 신규)는 내용 그대로 보존하고 **이 커밋에 포함**했다(그 위에 Claude 기록만 추가).
  - 수정: A 채팅 재접속 누락(FT-BUG-012), B 래빗 연장 후 인원 부족·재착석 축소(013), C 가로 키보드 채팅 잘림(014), D 두 장 자발 공개 출처(015), E 복기 전송 최적화(색인 + 요청 시 상세 + 클라이언트 캐시), F input/social E2E 도구. 원인·정책 [decisions](../decisions.md#2026-11-28--ft-feat-011-독립-검증-후-보완), 수치 [testing](../testing.md#2026-11-28-ft-feat-011-독립-검증-후-보완-자체-검증-claude-code).
  - 자체 검증(Node 22 VM): tsc 0, 서버 392/392(2회), 모바일 129/129. 구 코드에서 새 회귀 테스트 실패 확인. 전송량: 10석·20명·리뷰 10개의 일반 액션 1회 3,242,508 → 174,802 B.
  - **Codex가 할 일**: testing 최신 절의 명령 전부(Windows Node 24, 보강된 social/input 포함 E2E), Codex 독립 테스트 재실행(`C:\Users\jwseo\Documents\ChatGPT\앱\ft011-*` — Claude는 폴더 접근이 거부되어 읽지 못함), 혼합 버전 조합, 가로 키보드 채팅 PNG.
  - 검수 요청: `lobby.ts` `scheduleNextHand`/`nextHandDue`(확정 시각 이전·이후 분기), `rabbitDeadline`(종료+8초 고정), `handReview` 요청 권한·`reviewIndex` 플래그의 연결별 설정 지점(restoreMembership·입장 끝), `RoomClient` `mergeChat`(보이는 구간·hasMore)·`requestReview`/`reviewsFor`(캐시 격리·늦은 응답), `hand.ts` `voluntaryShown`, `TableChat` 웹 CSS(`dataSet` → `data-chat-panel`).
  - 사용자 요구 외 결정: 래빗 없는 핸드에도 같은 확정 시각 적용, 래빗 요청 창을 종료+8초로 고정, 리뷰 색인 페이지 조회 없음(최대 10개), 테스트용 `chatRatePerSecond` 서버 옵션(기본 2) 추가, 복기의 자발 공개 표시 "SHOW".

- **최신: 2026-11-28 Claude Code FT-FEAT-011 5단계 (IMPLEMENTED, Codex 검수 대기)**. 테이블 채팅·일반/상대 지정형 이모티콘·래빗 헌팅·홀 카드 한 장씩 공개·핸드 복기 개선(북마크 제외)·공통 UI/UX 원칙 문서화. 정책 [decisions 5단계](../decisions.md#2026-11-28--5단계-ft-feat-011-부가-기능), 원칙 [decisions UI/UX](../decisions.md#공통-uiux-설계-원칙-2026-11-28-사용자-지시-68단계-포함-이후-단계에도-적용), 체크리스트 FT-FEAT-011.
  - 자체 검증(사용자 PC Linux VM, Node 22.23.5, VM 내 테스트 사본 `~/ft/repo` — 실제 저장소와 파일 해시 일치 확인): tsc 0·서버 377/377·모바일 126/126. 상세 [testing](../testing.md#2026-11-28-ft-feat-011-5단계-자체-검증-claude-code).
  - **Codex가 할 일(미검증)**: ① diff 독립 리뷰(아래 검수 요청) ② Windows Node 24: `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run test --workspace=@boardgame/mobile` ③ 브라우저 E2E: 신규 `node scripts/test-social-e2e.cjs`(Claude 작성, **한 번도 실행 안 됨**) + 기존 information/betting/capacity/seat/table-ux/game/input 전부 ④ 4인 이상 연속 7핸드(`test-game-e2e`), 10인+관전 20인(`test-capacity-e2e`), 모바일 뷰포트·키보드(`test-input-browser` + 신규의 채팅 입력 시 테이블 고정 검사) ⑤ 실패 시 조건을 낮추지 말고 원인 기록 후 수정.
  - 검수 요청: `lobby.ts` `handleSocial`(멤버십 검사, 채팅 정규화/빈도, 리액션 좌석 계산·쿨타임, 래빗 연장 시 타이머 중복 없음·`rabbitDeadline`, 카드 공개 시 `syncGame`으로 리뷰 갱신·대기 미연장), `hand.ts` `rabbitCards`(번 규칙·덱 비소비)·`showCard`/`shownCards`(미공개 카드 비전송)·리뷰 `action` 값의 정확성, 체크포인트 `shown` 복구, `RoomClient`의 세션 교체·페이지 병합, PokerTable이 hook 없이 유지되는지(기존 렌더 테스트 하네스), 구 서버에서 소셜 UI 숨김.
  - 사용자 요구 외 추가 결정(확인 필요 시 변경): 대기실에도 채팅, 관전자는 이모티콘 발신 불가(좌석 없음), 게임 세션 종료 = 새 경기 준비·방 삭제·서버 재시작(대기실 설정 변경은 아님), 다음 핸드 미예약 시 래빗은 핸드 종료 + 8초까지, 서버 재시작 후 래빗 거절, 쇼다운 "내 패 모두에게 공개" 텍스트 버튼 → 카드 터치(구 서버는 기존 버튼), 두 장 공개 = 기존 공개와 동일 처리, 옛 리뷰 시작 스택 = 최종 스택 − 저장 순손익.
  - 자체 발견·수정: 클라이언트가 `joined` 직후 보내던 `chatHistory`가 계정 교체 경합에서 기존 multiplayer 테스트를 간헐 실패시킴 → 서버가 `joined` 직후 최신 페이지를 보내는 방식으로 수정(상세 testing 실패 이력). 비슷한 경합(접속 직후 자동 요청)이 남아 있는지 확인 요청.
  - 성능·위험: 리뷰 구조화로 스냅샷당 수신자별 약 +39KB(10개 리뷰 기준, 측정값). 채팅은 세션 동안 개수 제한 없이 메모리 사용(지시대로). 채팅 직후 본인 액션은 인증 1회만큼 늦을 수 있음(기존 소켓 직렬 처리).

- **최신 최종 보완**: Claude 검토 P1(원시 기여 단계를 팟으로 표시) 재현 후 FT-BUG-011 수정. 표시 전용 팟과 번호/반환/POT 통일, 공개 시드 정규화, 웹 MessageChannel·약 8ms 양보, 폴드/완료 표시 정책 반영. 정산·finish·평가기 본문은 보완 전 그대로. 타입 0, 서버 357, 모바일 120, 정보 25, 베팅 30, 인원 26, 좌석 29, UX 43, 4인 7핸드 및 4,000핸드/20,000평가 비교 통과. [최종 성능/한계](../testing.md#2026-11-28-ft-feat-010-독립-검토-후-최종-보완-검증). CPU 제한 일부 프리플랍은 2초 초과하나 게임 진행을 기다리지 않는다. 고속 평가기 미추가.

- **2026-11-28 Codex FT-FEAT-010**: 현재 족보·공개 올인 확률·서버 팟 상세·승자 5장·현재 actor/타이머 구현, IMPLEMENTED(독립 검토/실기기 대기). Windows Node 24.19.0: 타입 0, 서버 351, 모바일 114, 신규 정보 E2E 20, 베팅 30, 인원 26, 좌석 29, UX 43, 4인 7핸드 모두 통과. [testing](../testing.md#2026-11-28-ft-feat-010-4단계-최종-로컬-검증)·[정책/호환성](../decisions.md#2026-11-28--4단계-ft-feat-010-게임-정보쇼다운).

- **2026-11-27 Codex 최종 보완**: P1 FT-BUG-009(자동 액션 뒤 예약 검사 누락)을 수정. 매 차례 예약 우선 처리 및 타이머 핸드/revision 검증, street·requestId를 통한 지연/중복 차단. FOLD는 체크 가능해도 폴드. CALL은 추가 레이즈와 무관하게 콜, 부족하면 올인 콜, 낼 금액이 없으면 체크. 유효한 현재 차례 요청은 즉시 실행. 서버가 수락한 예약은 연결 종료·재접속에도 유지하며 핸드 종료 시 초기화한다.
- BB/칩은 기존 settingsStorage를 사용하여 table-betting-unit 키의 bb/chips 값으로 로컬 저장한다(웹 기존 namespace, 네이티브 SecureStore). 없거나 잘못된 값은 기존 기본값 칩. 앱 재실행·새로고침·방 이동·재입장 시 복구하며 늦은 읽기가 사용자의 최신 선택을 덮지 않는다. 쓰기는 순서대로 처리하고 저장 실패 시 세션 내 선택은 유지한다. 서버 DB/표시 설정 프로토콜 변경 및 레이즈 UI의 추가 토글 없음. 단위 전환은 선택된 실제 칩 금액을 바꾸지 않는다.
- Windows Node 24.19.0: 타입 검사 오류 0, 서버 343/343, 모바일 101/101, 베팅 E2E 30/30, 최대 인원 26/26, 좌석 29/29, 테이블 UX 43/43, 4인 게임 7핸드(결과 순서 16/16). Windows 좌석 겹침 FT-BUG-010은 행 간격 134px 최소 수정으로 해결. 기존 테스트 조건 유지. 미해결 P0/P1 없음. 변경 파일은 해당 단일 커밋의 git show --stat 참조(기존 3단계 컴포넌트/서버·공통 타입 + useBettingUnit/bettingUnit/browserStorage 및 회귀 테스트·문서).
- 호환성: 예약 요청에 street와 requestId(UUID)를 추가했다. 이전 핸드/스트리트의 지연 요청을 거절하고 처리 ID를 체크포인트에 보존하여 재전송·재시작 중복 실행을 막는다. 핸드당 1024개 요청 ID를 보존하며 초과 요청은 거절한다. 미완성 3단계 클라이언트의 필드 없는 요청은 INVALID_REQUEST이므로 클라이언트와 서버를 함께 갱신해야 한다. 기존 예약 기능 없는 클라이언트와 기존 저장본(예약/처리 ID 없음)은 유지된다. 구 서버로 롤백하면 예약·중복 방지 정보가 소실되며 기존 10석 저장본의 역방향 호환 제한도 유지된다.
- 미검증: 실제 Android/iOS 저장·OS 백그라운드·터치/키보드·실사용 저장본·오디오 청취. 자동 검증 완료를 실기기 완료로 해석하지 않는다. 상세 [testing.md](../testing.md) 최종 보완 절. FT-TEST-013 및 다음 단계는 별도 지시 대기.


- **2026-11-27 13:04~ Claude Code: FT-FEAT-009 3단계 베팅 시스템 구현(IMPLEMENTED, 미커밋)**. 지시문은 Codex 대상이었으나 사용자가 이 세션 진행을 선택했다. 내용은 서버 관리 FOLD/무조건 CALL 예약(`preActions.ts`, 핸드 ID 연결, 기존 `act` 경로로 1회 실행, 끊김 자동 액션보다 우선, 체크포인트 복구), 상시 액션 바(`ActionBar`), 레이즈 패널(`RaisePanel`: 2x/3x/4x·1/3·1/2·팟 프리셋, `RaiseGauge` 세로 드래그, 직접 입력, BB/칩 토글 연동)이다. 결과는 tsc 0 · 서버 336/336 · 모바일 95/95 · 베팅 E2E 25/25 · 인원 26 · 좌석 29 · 테이블 UX 43 · 4인 7핸드 16/16이다. 확인 필요 3건과 호환성은 [decisions.md](../decisions.md) "3단계 … 구현 결정"에 있다. 커밋은 사용자 승인 후, 4단계는 미착수.

- **2026-11-27 12:30~ Claude Code: FT-FEAT-008 보완·커밋(IMPLEMENTED, 실기기 미검증)**. 사용자 결정 반영: 착석+바이인 한 번에 요청·방장 한 화면 승인(서버 분리 유지, 착석 성공 시에만 칩 지급), 순수익 "집계 불가"·칩 초기화 정책 승인과 초기화 전 안내, `SeatPanel`·`RebuyButton` 테스트 이전 후 제거, 핸드 중 퇴장 참가자 표시(`handSeats`), UI 문제 6건 FT-UI-008 이관. 결과: tsc 0 · 서버 323/323 · 모바일 86/86 · 인원 E2E 26/26 · 좌석 E2E 29/29 · 테이블 UX E2E 43/43 · 4인 E2E 7핸드 16/16. Windows Node 24는 미실행(`.qa-web/claude-ft008/run-windows-checks-ft008.cmd` 준비). 3단계 미착수. 결정은 [decisions.md](../decisions.md) "2단계 보완 결정".
- **2026-11-27 Claude Code: FT-FEAT-008 2단계(좌석·방 관리 UX) 구현·자동 검증 완료(IMPLEMENTED, 미커밋)** — 위 보완으로 갱신됨. 테이블 직접 착석(게임 전 테이블·10석·빈자리 깜빡임·바이인 시트), 왼쪽 메뉴(나가기·칩 추가·일어서기·초대·순위표·방장 승인), 서버 `paidIn`/`net` 순위표, 참여 상태 안내. 결과: tsc 0 · 서버 312/312 · 모바일 81/81 · 테이블 UX E2E 38/38 · 좌석 E2E 29/29 · 인원 E2E 26/26 · 4인 E2E 7핸드 16/16. 결정·해석은 [결정 기록](../decisions.md) "2단계 구현 결정", 항목 [체크리스트 FT-FEAT-008](../DEVELOPMENT_CHECKLIST.md). 3단계는 별도 지시 전 착수 금지. 커밋·push·배포 없음.

- **2026-11-27 Claude Code: FT-FEAT-007 독립 검수·1단계 커밋**. Codex 변경을 diff로 검토하고 재실행(VM Node 22: tsc 0·서버 305/305·모바일 74/74, 클라우드 Node 24: 서버 305/305·모바일 74/74·인원 E2E 20/20·좌석 E2E 29/29·4인 E2E 7핸드 16/16). 배포·롤백 제약(새 10석 저장본은 이전 서버로 역방향 복구 불가, 배포 전 SQLite 백업·격리 복구 검증 필수)을 [반복 배포 절차](../deployment-workflow.md) 7.1에 기록, 작은 화면 세로 스크롤은 FT-UI-008로 이관. 1단계만 `feat: expand poker tables to ten seats`로 로컬 커밋(미추적 SQL 제외, push·배포 없음). 이어서 2단계(FT-FEAT-008) 착수.

- **2026-11-27 Codex: FT-FEAT-007 최대 인원 확장 구현·로컬 검증 완료(IMPLEMENTED)**. 최신 전체 로드맵은 [체크리스트 7B](../DEVELOPMENT_CHECKLIST.md#7b-2026-11-27-확정-전체-개발-로드맵), 확정 정책·디자인 방향은 [결정 기록](../decisions.md#2026-11-27-확정-개발-계획과-정책-사용자-지시).
  - 순서: ①10인/20인 및 저장 호환 → ②직접 착석·좌측 슬라이드·순위표·승인/초대/대기 → ③예약 액션·세로 레이즈·BB/칩 → ④족보·공개 승률·턴/액션/팟/승리 정보 → ⑤카드 공개·래빗·채팅/이모티콘·복기/북마크 → ⑥에셋·디자인 시스템 → ⑦모바일 세로형 UI 리뉴얼 → ⑧칩/올인/승리 애니메이션·사운드 → ⑨10인 통합 실기기 → ⑩GTO·분석·수익화 → ⑪정식 출시. 고정 출시일 없음.
  - 결과: 타입 검사 통과 · 서버 305/305(신규 capacity 28개 포함) · 모바일 74/74(신규 2개 포함) · 최대 인원 E2E 20/20 · 기존 좌석 E2E 29/29 · 기존 4인 E2E 7핸드(결과 순서 16/16) 통과. 실기기·실서비스 저장본·배포는 미검증. SQL 해시 불변. 이번 변경은 미커밋이며 다음 기록의 파일 목록 참조.
  - 이번 세션에는 1단계만 구현. 2단계 이후 별도 지시 전 착수 금지. 플레이어 메모 제외. 디자인 초안은 실제 리뉴얼 때 별도 수령.
  - 기존 승인·리바이·칩 보존·재접속 정책 유지, 운영/실사용 DB·변수·배포 설정 변경 금지. Git push와 배포는 별개이며 둘 다 미실행.

- **배포 환경 정리 마무리 (2026-11-26 11:40 KST, Claude Code — 재배포·DB·변수 변경 없음)**
  - Windows 최종 자동화 테스트(11:30, Node 24.19.0): 타입·서버 277/277·모바일 72/72·좌석 E2E 29/29·4인 E2E 7핸드 모두 통과([테스트](../testing.md))
  - Cloudflare 자동 배포 끄기 = **간접 검증 상태**(대시보드 미확인), Railway 운영 = 직접 확인. Pages `ce80ecf0`(Idle) 기록 삭제 안 함
  - 실기기 플레이테스트: `FT-TEST-012` → `FT-TEST-013`(최대 인원 확장 `FT-FEAT-007`·UI 개선 후 통합 테스트)으로 이관, `FT-FEAT-007` 등록(목표 인원 확인 필요)
  - 미커밋 문서는 목적별로 커밋·push(작업 이력 참조). `supabase/migrations/007_friend_stats_permission.sql`은 미추적 그대로(커밋하지 않음)
  - 배포 worktree `C:\Users\jwseo\Desktop\boardgame-seat-3a28b09`: 정리 전 확인 — HEAD 정확히 `3a28b09`(detached, reflog에 다른 커밋 없음), 추적·미추적 변경 0, 무시 대상 생성물만(`node_modules/`·`apps/server/node_modules/`·`apps/mobile/dist-web/`·`apps/mobile/.expo/`). `git worktree remove`(force 없음) exit 0 → git worktree 목록에서 제거됨. 단 폴더가 남아 있음(Windows가 생성물 일부를 지우지 못한 것으로 보임, 보존할 내용 없음) → 사용자가 폴더를 직접 지워도 됨. `railway link` 기록(사용자 Railway CLI 설정)은 그대로. 이전 worktree `boardgame-mp-test`(`290cb8a`)는 손대지 않음
- **push·배포 분리 검증 완료 (2026-11-26 11:15 KST, Claude Code, `FT-OPS-011` DONE — 배포·설정 변경 없음)**
  - 커밋: `26f90fa`(실사용 환경 고정 정책), `48fa536`(push·배포 분리 정책). `git push -u origin feature/seat-management` 성공, 원격 `48fa536`(신규 브랜치, force 없음)
  - 배포 ID 무변화: Railway 운영 `31138bb5`(`e230511`)·테스트 `e6a6ab8b`(`3a28b09`), Pages 운영 `8c79e8b3`·실사용 Preview `e35d3e5e`
  - Pages 목록에 `ce80ecf0`(`feature/seat-management`, `48fa536`, Idle) 기록이 생겼지만 "Deployment Not Found"(404)·별칭 없음·GitHub 체크 실행 0건 → 브랜치 제어로 빌드 건너뜀. 정리(삭제) 필요 없음, 삭제는 별도 승인
  - 미커밋 유지: `docs/{DEVELOPMENT_CHECKLIST,decisions,seat-management,testing}.md`, `docs/ai/HANDOFF.md`(11-22~25 기록), `supabase/migrations/007_friend_stats_permission.sql`(미추적)
  - 남은 일: FT-TEST-012 실기기 플레이테스트, Windows 최종 코드 테스트 재실행, 배포 worktree `boardgame-seat-3a28b09` 정리(승인), 미커밋 문서 커밋 여부 결정
- **Git push와 배포 분리 적용 (2026-11-26 00:20 KST, Claude Code, `FT-OPS-011` — 재배포·DB·변수 변경 없음)**
  - 사용자가 Cloudflare Pages(Production 자동 배포 끔·Preview None)와 Railway 운영(자동 배포 끔)을 변경. Railway 운영 화면 "Auto deploy is disabled" 확인, Cloudflare는 대시보드 로그인 실패로 직접 확인 못 함(사용자 보고)
  - 기준 배포 ID:
  | 대상 | 배포 ID | 코드 | 방식 |
  | --- | --- | --- | --- |
  | Railway 운영 `Friends Table`/`@boardgame/server` | `31138bb5-8c6f-4026-a324-5b876b510be1` | `e230511` | GitHub 자동 배포(2026-11-23, 자동 배포 끄기 전) |
  | Railway 실사용 테스트 `friends-table-mp-test`/`boardgame-server-test` | `e6a6ab8b-b39f-462e-aea1-cee2f46befbc` | `3a28b09` | CLI `railway up`(2026-11-25 17:55) |
  | Pages 운영 `friends-table-staging.pages.dev`(브랜치 `deploy/web-staging`) | `8c79e8b3-8dd9-4e96-ac1d-3d282d3ab5fb` | `e230511` | 2026-11-23 |
  | Pages 실사용 Preview `fix-multiplayer-stability` | `e35d3e5e-34f0-4013-ab45-a76977942beb` | `3a28b09` | `wrangler pages deploy --branch fix-multiplayer-stability`(2026-11-25 17:59) |
  - 이후: 정책 문서 커밋 → `feature/seat-management` 첫 push(`-u origin`) → 배포 목록 무변화 확인(결과는 이 블록 아래 작업 기록·작업 이력)
- **자동 배포 설정 점검 (2026-11-26 00:00 KST, Claude Code, 읽기 전용 — 설정 변경·재배포·push 없음; 00:13 사용자가 자동 배포를 꺼서 아래 위험은 해소, 이후 블록 참조)**
  - **위험**: Cloudflare Pages `friends-table-staging`은 Git 연동(Git Provider Yes). Git 브랜치 `fix/multiplayer-stability`의 자동 Preview 빌드(`563519fd`, 11-23)가 실사용 테스트 URL과 **같은 별칭** `fix-multiplayer-stability`를 씀(슬래시→하이픈). 자동 배포를 끄기 전에는 이 브랜치를 push하지 말 것
  - Pages 배포 기록(wrangler 목록): Production `deploy/web-staging` `8c79e8b3`(`e230511`, 11-23), Preview 자동 빌드 `main`·`fix/multiplayer-stability`(11-23) → 운영 외 브랜치 자동 빌드 켜진 것으로 보임. 브랜치 제어·Git 빌드 환경변수는 대시보드 로그인 실패로 미확인
  - Railway 운영 `@boardgame/server`: 저장소 `jaewon31/boardgame` `main` 연결, push 자동 배포 켜짐, Wait for CI 꺼짐, watch paths 있음, 실행 중 `e230511`(11-23 via GitHub). 테스트 `boardgame-server-test`: 소스 연결 없음. 두 프로젝트 PR 환경 꺼짐. GitHub Actions는 검사만
  - Cloudflare 문서: Git 연동 프로젝트는 Direct Upload로 전환 불가지만, Branch control에서 Production 자동 배포를 끄고 Preview를 None으로 하면 push가 빌드를 만들지 않고 Wrangler 수동 배포는 계속 가능
  - 사용자 목표 정책(승인 대기): Pages Production·Preview 자동 배포 끄기, Railway 운영 자동 배포 끄기, 테스트 Railway는 CLI 수동 유지, push와 배포 분리
- **실사용 테스트 환경 고정 정책 기록 (2026-11-25 23:25 KST, Claude Code, `FT-OPS-010`, 문서만 — 환경 변경·재배포 없음)**
  - 현재 배포 상태 그대로 유지: Railway `e6a6ab8b`(`3a28b09`), Preview `e35d3e5e`
  - 다음 실사용 배포 전 필수: 체크리스트 1.7절 확인 → 방 0개 → SQLite 백업 2회 해시·`integrity_check` → 같은 프로젝트·서비스·Preview 브랜치에만 배포(좌석 관리 12.3·12.6 절차)
  - 자동화 격리 현황: 서버 테스트(임시/메모리 DB·가짜 Supabase 주소), 브라우저 E2E(127.0.0.1·메모리 로비·테스트 토큰, 게임 E2E는 원격 URL 포함 시 실패) — 실데이터 접근 없음
  - 참고: 18:00 배포 후 확인은 기존 테스트 계정(테스트A)으로 방 생성·착석·리바이 500·나가기만 했고 핸드는 진행하지 않아 전적 변화 없음
- **테스트 환경 배포 완료 (2026-11-25 18:00 KST, Claude Code, 사용자 승인 17:52 — 운영·push·변수·Supabase 변경 없음)**: 상세 [좌석 관리](../seat-management.md) 12.6, [테스트](../testing.md)
  - 서버: Railway `friends-table-mp-test`/`production`/`boardgame-server-test` 배포 `e6a6ab8b-b39f-462e-aea1-cee2f46befbc`(`3a28b09`, CLI) Active, `durable:true`, `/health` 200, 중단 약 2초(17:56:01→03). 이전 배포 `6c7b4f77`(`290cb8a`)은 Removed — 이미지 보존 시한(약 11-26 14:17) 안에는 대시보드 Rollback 가능
  - 웹: Cloudflare Preview `e35d3e5e`, 별칭 `https://fix-multiplayer-stability.friends-table-staging.pages.dev`, 번들 `index-444bd7d0…`. 테스트 WSS·Supabase만, `/join/*` 200
  - 확인: Origin(Preview 허용·운영/임의 거부), 무토큰 `AUTH_REQUIRED`→4003 종료(기존과 동일, 이전 "연결 유지" 기록 정정), 1인 Preview 동작(방 생성·착석·한도 차단·방장 리바이·일어나기·나가기), 로그 `rebuy`·`seat_released` 해시만, error·warn 0
  - 워크트리 `C:\Users\jwseo\Desktop\boardgame-seat-3a28b09`(detached `3a28b09`, `node_modules`·`dist-web` 생성됨, railway link 됨) — 삭제는 별도 승인. 실행 스크립트·로그 `.qa-web/deploy-3a28b09/`
  - 관찰: 운영 Pages(`friends-table-staging.pages.dev`) 번들이 11-23 기록(`794ef1a5…`)이 아니라 `index-4aff6450…`(= 11-22 `290cb8a` 운영 값 빌드, 운영 WSS·운영 Supabase, 좌석 기능 없음)로 바뀌어 있음 → 이 세션 밖에서 운영 웹 배포가 있었던 것으로 보임(이번 작업과 무관, 확인 필요). 기존 워크트리 `boardgame-mp-test`는 prunable
  - 다음: `FT-TEST-012` 실기기 2인 이상 플레이테스트([체크리스트](../seat-playtest-checklist.md)), Windows 최종 코드 테스트 재실행
- **SQLite 백업·복구 리허설 (2026-11-25 17:15 KST, Claude Code, `FT-OPS-009` DONE — Railway DB·변수·배포 변경 없음)**: 상세 [좌석 관리](../seat-management.md) 12.5
  - 체크포인트 DB = DELETE + EXCLUSIVE 잠금 → 실행 중 백업 API·`VACUUM INTO` 불가, 방 0개일 때 파일 복사. 전적 DB = DELETE 일반 잠금 → 실행 중 백업 API·`VACUUM INTO` 가능. `/data`에 WAL/SHM 없음, 저널 헤더 0
  - 테스트 `/data` 내려받기(16:4x, 방 0개, 각 2회 해시 동일): `boardgame.sqlite` `4e10c0a3…0845`·`stats.sqlite` `bf4bc263…4ef8`. 사용자가 `.qa-web/db-rehearsal/`(git 무시)로 복사·해시 확인. 저널 1회·중복 내려받기는 사용자 Downloads에 남음
  - VM 격리 복원(`~/ft/rehearsal/restore-ePTp`) → 해시 일치·`integrity_check` ok → `3a28b09` 서버를 복원 경로로 시작(`durable:true`, 잠금·fd로 경로 변수 적용 확인) → SIGTERM → integrity ok, 전적 바이트 동일(58핸드·176결과·14계정), 체크포인트 방 0 유지
  - 실행 중 제자리 덮어쓰기 = DB 손상 재현 → 복구는 새 경로 업로드 + `STATE_DB_PATH`·`STATS_DB_PATH` 전환 재시작으로 확정(decisions.md)
  - 미검증: Railway Files Upload 바이트 보존, Railway에서 경로 전환 재시작, 재시작 중단 시간
  - 다음: 사용자 승인 시 배포 계획(위 16:35 블록·좌석 관리 12.3) 실행. 배포 직전 다시 방 0개·백업 해시 확인
- **테스트 환경 배포 준비 점검 (2026-11-25 16:35 KST, Claude Code, 읽기 전용 — 업로드·배포·push·변수·DB 변경 없음)**: 대상 커밋 `3a28b09`(`feature/seat-management`, 로컬 커밋, 미푸시)
  - Railway 테스트: 프로젝트 `friends-table-mp-test` `c40d19c2-837c-46d0-adab-c1c38932f26c`, 서비스 `boardgame-server-test` `31afe494-f210-420d-ab07-23d561d5e27e`, 환경 `production`(테스트 프로젝트 안의 기본 환경 이름, 운영 아님) `bef23aac-a586-499e-8dec-3236c31a2cae`. 소스 연결 없음(CLI 전용). 활성 배포 `6c7b4f77`(= `290cb8a`, 11-23 14:17 CLI). 변수 10개(이름만 확인, staged 없음), 새 커밋에 필요한 신규 변수 없음(`SEAT_EVENT_LOG` 기본 켜짐)
  - 볼륨 `boardgame-server-test-volume` `52bb0bfa-…` Mount `/data`(5 GB). `/data`: `boardgame.sqlite` 88.0 KB·`-journal` 16.5 KB(11-23 19:07), `stats.sqlite` 72.0 KB(11-23 18:59). 볼륨 백업 0개·Hobby 플랜 생성 불가 → Files 브라우저 다운로드로 백업
  - 활성 방: `server_stats` 16:31·16:32 KST `rooms 0 · connections 0`. `/health` 200 ok
  - Cloudflare Preview: 별칭 `fix-multiplayer-stability.friends-table-staging.pages.dev` 번들 `index-f3657254…`(= `290cb8a` 빌드), 테스트 WSS·테스트 Supabase, 좌석/리바이 코드 없음, `/join/*` 200. Cloudflare 대시보드는 내장 브라우저에 로그인 안 돼 있어 배포 목록 미확인
  - Preview env `apps/mobile/.env.preview.local`: 테스트 WSS·테스트 Supabase URL·키(값 미출력)·`CF_PAGES_URL`=Preview 별칭
  - `290cb8a..3a28b09`: 서버 17·웹 11·shared 2 파일 변경 → 서버·웹 모두 재배포 필요. Dockerfile·package·lock·`.dockerignore`·`build-pages.cjs`·`public/` 변경 없음. 기존 worktree `boardgame-mp-test`는 prunable(폴더 없음)
  - 주의: 이전 이미지 Railway Rollback은 Hobby 보존 72시간 → `6c7b4f77`은 약 11-26 14:17 KST까지만 가능(이후 `290cb8a` worktree 재빌드)
- **좌석 관리 브랜치 배포 전 점검 (2026-11-25 14:30 KST, Claude Code, 전부 미커밋·미배포)**
  - 추가 구현: 좌석 진단 로그 6종·칩 총합 감사(`FT-OPS-008`, `apps/server/src/seatEvents.ts`). 리바이 정책(기본 한도 = 시작 칩, 횟수 제한 없음 등) 사용자 확정
  - 검증: 서버 277/277(VM Node 22·클라우드 Node 24), 모바일 72/72, tsc 0(VM), 좌석 E2E 29/29·4인 E2E 통과(클라우드). Windows Node 24.19.0 1차: 타입·서버 271·모바일 72·좌석 E2E 통과, 4인 E2E는 PC 절전으로 중단(종료 1) → **최종 코드로 Windows 재실행 필요**(`.qa-web/seat-check/run-windows-checks-ft007.cmd`를 PC 깨운 상태에서 실행)
  - SQLite: 이전→새 정상, 새→이전(롤백) 동작하나 새 상태 손실 → 롤백은 방 0개일 때 또는 백업 복원([좌석 관리](../seat-management.md) 12.3·12.4)
  - **커밋 대상(사용자 승인 대기)**: `apps/mobile/{App.tsx, src/hooks/useRoom.ts, src/screens/GameScreen.tsx, src/screens/LobbyScreen.tsx, src/services/RoomClient.ts, src/components/{RoomSettingsEditor,SeatPanel,RebuyPanel}.tsx, test/{seat-panel,rebuy-panel}.test.cjs, test/browser/game-e2e-fixture.jsx}`, `apps/server/src/{config,index,lobby,seating,rebuy,seatEvents}.ts`, `apps/server/test/{deployment,game-timing,lobby,multiplayer,seats,seat-hold,reconnect-turn,rebuy,grace-limit,seat-events}.test.ts`, `apps/server/test/support/seat-harness.ts`, `packages/shared/src/{index,settings}.ts`, `scripts/{test-game-e2e,test-seat-e2e}.cjs`, `docs/{DEVELOPMENT_CHECKLIST,testing,decisions,PROJECT_STATUS,room-lifecycle,web-device-checklist,seat-management,seat-playtest-checklist}.md`
  - **커밋 제외**: `docs/ai/HANDOFF.md`(11-22~23 다른 작업의 미커밋 기록과 섞여 있음 — 별도 커밋 여부는 사용자 결정), `supabase/migrations/007_friend_stats_permission.sql`(친구 전적 RPC, 좌석과 무관), git 무시 파일(`.qa-web/**` 검증 묶음·결과, `.env*`, SQLite)
- **좌석 관리 브랜치 `feature/seat-management` (2026-11-25 00:30 KST, Claude Code, 전부 미커밋)**
  - 구현 완료·자동 검증 통과(실기기·Preview 미검증): 6좌석 선택·방장 승인(FT-FEAT-001·002), 3분 좌석 보존·같은 계정 다른 기기 복구·이전 세션 무효화·`RECONNECT_MS` < 180000 → 180000(003), 좌석 해제 후 칩 잔액 보존·일어서기(004), 리바이 C안·방 설정 리바이 최대 수량·방장 본인 즉시 리바이·요청 ID 중복 방지(005), 다음 핸드 참여(006), 연결 끊김 2초 유예 후 체크/폴드(FT-BUG-004)
  - 정책 확정·미구현: 없음. 확인 필요(기본값 구현): `maxRebuy` 미설정 방 한도 = 시작 칩, 리바이 횟수 제한 없음
  - 검증: 서버 271/271(Node 22 VM 1회, Node 24 클라우드 3회), 모바일 72/72, tsc 오류 0, 좌석 브라우저 E2E 29/29, 기존 4인 E2E 통과. 명령·범위는 [testing](../testing.md) "좌석·재접속·리바이 검증 결과"
  - 미검증·다음 작업: Windows Node 24(`.qa-web/seat-check/run-windows-checks.cmd`), 실기기·Preview(`FT-TEST-012`, 테스트 배포는 별도 승인), 실제 3분 대기, 딜러 순환 전용 테스트, 커밋(사용자 승인 필요)
  - 주의: ① 테스트 하네스 `apps/server/test/support/seat-harness.ts`는 `offlineGraceMs: 20`이 기본(실제 기본 2000은 `grace-limit.test.ts`가 따로 검증) ② 이 브랜치가 저장한 체크포인트를 이전 서버가 읽으면 미착석 멤버·보류 리바이·리바이 한도가 사라지거나 잘못 해석될 수 있음 → 롤백·배포는 방 0개 상태에서 ③ 구버전 네이티브 앱은 새 서버에서 좌석 UI가 없어 착석 불가(웹은 함께 배포) ④ 다른 작업의 미커밋 변경(이 문서의 11-22~23 기록, `GameScreen.tsx`, `deployment.test.ts`, `game-timing.test.ts`, `scripts/test-game-e2e.cjs`, `supabase/migrations/007…`)은 보존 중 — 덮어쓰지 말 것 ⑤ 검증용 묶음·임시 파일은 git 무시 폴더 `.qa-web/seat-check/`

- **운영 방침 변경(2026-11-22 사용자 결정, 문서 반영만)**: "멀티플레이 검증 후 테스트 서버·관련 리소스 삭제" 계획 **철회**. 테스트 환경은 반복 개발·배포 검증용 재사용 환경으로 유지(Production: 기존 Pages 운영 배포+Railway+Supabase+SQLite / Preview·Staging: 별도 Railway 프로젝트+별도 Supabase+별도 SQLite 볼륨+기존 Pages Preview 별칭, 테스트 서버는 `main` 자동 배포 미연결). 장기 원칙은 [AGENTS.md](../../AGENTS.md) 6절, 절차·체크리스트·중지/재시작·자동화 계획은 [반복 배포 절차](../deployment-workflow.md). 아래 사전 점검 기록 중 "이번 검증 한정 예외", "Delete after test", "정리: 삭제"는 이 결정으로 대체된다.
- **테스트 환경 구축 상태(2026-11-22 22:57 기준, 완료 아님)**:
  - 생성됨: Railway 프로젝트 `friends-table-mp-test`(서비스 `boardgame-server-test`, 소스 미연결, 빈 볼륨 `/data`, 도메인, 변수 8개), Supabase 프로젝트 `friends-table-mp-test`(001~007 적용·운영과 정책/함수 대조 완료)
  - **007 정식 등록·테스트 적용(2026-11-22 23:18 KST)**: `supabase/migrations/007_friend_stats_permission.sql` 신규(미커밋). 머리 주석 2줄만 바꾸고 SQL 본문은 `drafts/007_friend_stats_permission.sql` 3행 이후와 바이트 동일(diff 확인). draft는 서버 테스트(`friend-comparison`·`friend-stats-security`)가 경로로 읽으므로 유지 — 두 파일 동기 유지 필요, 문서 다수가 아직 draft 경로를 가리킴(정리는 별도). 운영(`znnmzowesjrrshimukwv`, 읽기 전용 카탈로그 조회만) `can_compare_friend_stats(uuid,uuid)` 1개 오버로드: owner postgres, STABLE, SECURITY DEFINER, `search_path=""`, 반환 boolean, ACL `postgres:EXECUTE`·`authenticated:EXECUTE`(grant 옵션 없음), 공백 제거 본문 md5 `9d089efe…` = 파일 본문 md5 → **정의·권한 동일**. 테스트 프로젝트(`lahnhofedtomephzmoty`)에 apply_migration 성공(오류·경고 없음, ACL 검사 DO 블록 통과), 이력 001~007, 적용 후 카탈로그가 운영과 동일(owner·volatility·definer·config·본문 md5·ACL), anon/service_role 실행 불가·authenticated 실행 가능. 보안 advisor: INFO 2(변화 없음), WARN 6→7(새 RPC의 의도된 `authenticated_security_definer_function_executable`)
  - **Anonymous Sign-Ins 상태(23:20 KST, 읽기 전용)**: 공개 `GET /auth/v1/settings`(publishable key, 내장 브라우저에서 호출; VM 프록시는 supabase.co 차단 403) → 테스트 `external.anonymous_users=false`(**비활성**), 대조용 운영 `true`. 대시보드는 내장 브라우저에서 미로그인. 사용자 조작 필요: Supabase 대시보드 → 프로젝트 `friends-table-mp-test` → Authentication → Sign In / Providers → "Allow anonymous sign-ins" 켜고 Save. (선택 고려: 운영과 같게 Confirm email 등 다른 설정은 변경 불필요)
  - **Railway 테스트 서버 현황(23:22 KST, 대시보드 읽기 전용)**: 서비스 offline·배포 0, Source 미연결(Connect Repo/Image만 표시), 도메인 `boardgame-server-test-production.up.railway.app` → 포트 3000, private `boardgame-server-test.railway.internal`, 리전 Singapore, 볼륨 `boardgame-server-test-volume` 연결(복제본 불가 표시), Builder 표시는 Railpack 기본이나 업로드 소스 루트에 `Dockerfile`(EXPOSE 3000, HEALTHCHECK `/health`, `USER node`, CMD `node apps/server/src/index.ts`)이 있어 Dockerfile 빌드 예상, Custom Start/Build/Healthcheck Path 미설정, Restart On Failure. 서비스 변수 8개 `NODE_ENV`·`HOST`·`PORT`·`STATE_DB_PATH`·`STATS_DB_PATH`·`RAILWAY_RUN_UID`·`WEB_ALLOWED_ORIGINS`·`GAME_TIMING_LOG`(값 미출력) — **`SUPABASE_URL`·`SUPABASE_PUBLISHABLE_KEY` 없음**. 남은 설정: Supabase 변수 2개 추가(테스트 프로젝트 URL `https://lahnhofedtomephzmoty.supabase.co`, publishable key `default`), 선택 Healthcheck Path `/health` 지정. 배포용 worktree(`290cb8a`)에는 007 파일이 없지만 서버는 마이그레이션을 실행하지 않으므로 무관
  - **Railway 변수·익명 로그인 진행(2026-11-22 23:25 ~ 11-23 13:20 KST)**:
    - 익명 로그인: 11-22 사용자 활성화 보고 직후 공개 `/auth/v1/settings`는 2회 `false`(20초 간격) → 11-23 재확인 **`true`(활성)**. 운영은 `true`(대조, 변경 없음)
    - `WEB_ALLOWED_ORIGINS`(테스트 서비스) = `https://fix-multiplayer-stability.friends-table-staging.pages.dev` 1개만(쉼표·다른 origin 없음) 확인
    - Supabase 변수 2개를 대시보드 New Variable로 입력 → **staged changes 2건**(대상 `friends-table-mp-test` / `production` / `boardgame-server-test`, 이름 `SUPABASE_URL`·`SUPABASE_PUBLISHABLE_KEY`, 값 미출력). 배너 메뉴는 Deploy·Discard Changes뿐이라 확정하지 않음. **현재도 미확정 staged 상태, 폐기 안 함**
    - 사용자 결정 A(CLI `--skip-deploys`) 사전 점검: 공식 CLI 문서 `railway variable set KEY=VALUE ... --skip-deploys`(설명 "Skip triggering deploys", `-s/--service`, `-e/--environment`; 구 `railway variables --set`은 deprecated) 지원 확인. 그러나 **CLI 변경이 기존 staged patch와 어떻게 상호작용하는지(덮어씀·병합·patch 잔존 여부) 공식 문서에 없음**. Railway Station 모더레이터 답변(비공식): `--skip-deploys`는 "변경을 적용하되 배포는 하지 않는다", `railway up`은 "로컬 소스만 업로드"(staged 미적용) — staged patch 영향은 미답. 따라서 CLI 실행 **보류**(지시: 불명확하면 실행하지 않음). 이 VM에는 railway CLI 없음(사용자 Windows 전용)
    - 공식 대안(미실행, 승인 필요): 문서 staged-changes "Hold **Alt** while clicking Deploy … commit the changes **without triggering a redeploy**" → 현재 staged 2건만 그대로 확정, 폐기·CLI 중복 없음
    - 위험: staged가 남은 채 첫 `railway up`을 하면 모더레이터 답 기준 변수 미반영으로 서버가 Supabase 값 없이 시작할 수 있음 → 첫 배포 전 반드시 확정
    - 테스트 서비스 배포 기록: 여전히 **없음**("There is no active deployment"), offline
    - 운영 Supabase(읽기 전용, 11-22 23:27): Supabase 관리 마이그레이션 이력 비어 있음(원래 SQL Editor 적용), public 함수 9·정책 5·4테이블 RLS on, `can_compare_friend_stats` 정의·ACL 직전과 동일. 쓰기 실행 없음. 운영 Railway는 이번에 열지 않음
  - **Supabase 변수 확정(2026-11-23 13:23 KST, 사용자 승인: Alt+Deploy)**: 대상 재확인(헤더 `friends-table-mp-test`/`production`, URL 프로젝트 `c40d19c2-…`·서비스 `31afe494-…`·환경 `bef23aac-…`). Details 창: "2 changes to apply", `boardgame-server-test`만, 변수 2개 신규 추가(`SUPABASE_PUBLISHABLE_KEY`·`SUPABASE_URL`, 기존 값 없음)뿐. Details 창은 닫고 배너 Deploy를 **Alt+클릭**(문서: 재배포 없이 커밋). 결과: 배너 사라짐, 새로고침 후에도 staged 없음, 서비스 변수 10개(기존 8개 그대로 + 2개), 서비스 offline·"There is no active deployment" — **배포 발생 없음**. 비고: Deployments 탭 클릭 중 페이지 스크립트가 OS 클립보드에 쓰기 발생(앱 경고, 의도한 복사 아님) → 사용자에게 붙여넣기 전 확인 안내
  - **첫 배포 준비 상태(13:25)**: 변수 10개·익명 로그인 활성·Supabase 001~007·Origin 1개 확인. worktree 아직 없음(`git worktree list`는 메인만), 커밋 `290cb8a…` 존재. 남은 위험: 첫 배포는 볼륨 빈 상태에서 시작(정상), Healthcheck Path 미설정(Dockerfile HEALTHCHECK만)
  - **첫 배포 승인(11-23 13:28) 후 사전 점검(13:35, 배포 미실행)**: 에이전트 실행 환경에서 배포 불가 — VM은 Railway API·npm·GitHub·테스트 도메인 모두 연결 거부(000), railway CLI 없음; 컴퓨터 사용 도구는 터미널에 입력 불가(click 등급) → `railway up`은 사용자 Windows에서 실행 필요. `290cb8a` 점검: `.railwayignore` 없음(clean worktree라 git 무시 파일 미포함), `.dockerignore`가 `.env*`·`*.sqlite*`·`dist-web`·`.qa-web`·`node_modules` 제외, Dockerfile `node:24-bookworm-slim`·`npm ci --omit=dev`(server·shared)·`USER node`·`/data`·EXPOSE 3000·HEALTHCHECK `/health`. 서버가 읽는 변수: `NODE_ENV`·`HOST`·`PORT`·`STATE_DB_PATH`·`STATS_DB_PATH`·`WEB_ALLOWED_ORIGINS`·`GAME_TIMING_LOG`·`SUPABASE_URL`·`SUPABASE_PUBLISHABLE_KEY`·(`TRUSTED_PROXY_IPS` 미설정=기본). Supabase 값 없으면 시작 시 예외 종료. 볼륨 `boardgame-server-test-volume` Mount Path `/data`(5 GB). 검증 기준: `/health` 200 `{"status":"ok","service":"boardgame-server"}`, 시작 로그 `server_started` `durable:true`, 비허용 Origin WS는 `verifyClient` 거부(HTTP 403 업그레이드 실패), 토큰 없는 `currentRoom`은 `{type:'error',code:'AUTH_REQUIRED'}`(연결 유지)
  - **첫 배포(사용자 Windows `railway up`, 2026-11-23 14:17 KST)**: 배포 `6c7b4f77`(via CLI) Active·Deployment successful, 서비스 Online, Singapore 1 replica. 대시보드 안내문 "This service was migrated from US West to Southeast Asia" 표시(기록만). 사용자 `/health` 정상 확인
  - **서버 단독 검증(14:20~14:30 KST, 재배포·설정 변경 없음)**:
    - 정상 Origin: Preview 별칭 origin의 정적 파일 `/manifest.webmanifest` 페이지에서 JS WebSocket(앱 번들은 운영 서버·운영 Supabase에 연결하므로 로드하지 않음) → open(≈0.2~0.5 s) + `{type:'connection'}` 수신 → 클라이언트 1000 종료. 로그 `ws_open`·`ws_admitted`
    - 비허용 Origin(`https://example.com`): 핸드셰이크 실패 error → close 1006(open 없음), 서버 로그에 `ws_open` 없음(`verifyClient` 거부). 같은 origin의 `/health` fetch도 실패(403 + CORS 헤더 없음)
    - 토큰 없음(`{type:'currentRoom'}`): `{type:'error',code:'AUTH_REQUIRED',recoverable:false}` 후 **서버가 4003 "Account session expired"로 연결 종료**(응답 + 종료 둘 다). 로그 `ws_auth_completed authMs:0`(Supabase 호출 없음)→`ws_auth_rejected`→`ws_close 4003`
    - 잘못된 토큰(서명 무효 JWT): 동일하게 `AUTH_REQUIRED` + 4003, 로그 `authMs:757`(Supabase 왕복)
    - 테스트 Supabase 연결: 테스트 프로젝트 edge 로그 `POST | 401 | https://lahnhofedtomephzmoty.supabase.co/rest/v1/rpc/current_account_session | node`(05:20:14Z) 1건 = 잘못된 토큰 시험과 일치. 운영 Supabase 같은 시간대(05:15~05:30Z) `current_account_session` 401 0건
    - 로그: 시작 `Mounting volume`, `server_started port 3000 durable:true`, 이후 `server_event_loop`(max 20~32 ms, mean 20 ms)·`server_stats`·ws 진단만. error·warn·예외·재시작 없음
    - `/data`(Console의 Files 브라우저, 셸 명령 미실행): `lost+found/`(볼륨 생성 11-22 22:38) + `boardgame.sqlite` 8.0 KB·`boardgame.sqlite-journal` 512 B·`stats.sqlite` 24.0 KB(모두 11-23 14:17) → DB가 볼륨에 생성됨
    - 운영 Railway(읽기 전용): `Friends Table` `@boardgame/server` Active = "feat: prepare Friends Table web release"(2일 전 via GitHub, 기존 `595cd676`), staged 배너 없음 → 변경 없음. Cloudflare는 조회·배포하지 않음
  - **Cloudflare Preview 연결 다음 작업(미실행·승인 필요)**: ① `apps/mobile/.env.preview.local`을 테스트 값으로 교체(`EXPO_PUBLIC_WEB_GAME_SERVER_URL=wss://boardgame-server-test-production.up.railway.app/lobby`, `EXPO_PUBLIC_SUPABASE_URL=https://lahnhofedtomephzmoty.supabase.co`, 테스트 publishable key, `CF_PAGES_URL` 유지) ② Windows Node 24 `node --env-file=apps/mobile/.env.preview.local scripts/build-pages.cjs` ③ `verify-dist` 기대값을 테스트 WSS·Supabase로 바꿔 검사(운영 URL 0건 확인) ④ `wrangler pages deploy … --project-name friends-table-staging --branch fix-multiplayer-stability`(production 배포 금지 확인) ⑤ 별칭 접속→익명 로그인이 테스트 Supabase에 생성되는지, WS가 테스트 서버로 붙는지 확인. 주의: 현재 Preview 배포는 운영 서버·운영 Supabase를 가리키므로 재배포 전에는 앱 페이지를 열지 않는다
  - **Preview 환경변수 교체(2026-11-23 15:05 KST, 사용자 승인: 환경변수 수정·빌드 검증까지, 배포 금지)**: `apps/mobile/.env.preview.local`(git 무시) 이전 값 출처 = 운영(`wss://boardgameserver-production…/lobby`, 운영 Supabase URL, 키는 `.env.local`과 SHA-256 동일). 원본은 VM `~/env.preview.local.bak-prod`(저장소 밖)에 보관. 변경: `EXPO_PUBLIC_WEB_GAME_SERVER_URL=wss://boardgame-server-test-production.up.railway.app/lobby`, `EXPO_PUBLIC_SUPABASE_URL=https://lahnhofedtomephzmoty.supabase.co`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`=테스트 프로젝트 `default` 키(값 미기록), `CF_PAGES_URL` 해시 동일 유지, 설명 주석만 갱신. 운영 식별자(`znnmzowesjrrshimukwv`·`boardgameserver-production`·운영 키 접두) 0건. `build-pages.cjs`는 `EXPO_NO_DOTENV=1`이라 `.env.local`(운영 Supabase·로컬 ws)은 번들에 섞이지 않음. 앱 코드(`apps`·`packages`·`scripts`·package 파일)는 HEAD `8b34827`과 서버 배포 `290cb8a`가 동일(diff 없음, 차이는 문서뿐). 검사기 VM `~/verify-dist-test.py`(값 미출력, 테스트 WSS/Supabase/키 포함·운영 식별자 전 파일 0건·`_redirects` `/join/* / 200`·catch-all 없음·`/index.html` 대상 없음·404/headers·비공개 파일·E2E 표식) — 기존 운영 빌드(11-22)에 돌려 운영 3식별자 검출 확인(검사기 정상). VM은 Node 22라 빌드는 사용자 Windows Node 24에서 실행 필요
  - **Preview 테스트 빌드 검사(2026-11-23 15:05 빌드, 사용자 Windows Node 24; 검사 15:10, 배포 안 함)**: `apps/mobile/dist-web` 22파일, 번들 `index-f3657254….js`. 테스트 WSS·테스트 Supabase URL·테스트 키 포함, 번들 내 WSS/Supabase/Railway 호스트는 각각 테스트 1개뿐, 운영 식별자(`znnmzowesjrrshimukwv`·`boardgameserver-production`·운영 키 접두) 전 파일 0건, 로컬 서버 URL·E2E 표식·비공개 파일 0, 초대 origin 미고정(기존과 동일), 새 오디오 스케줄러 포함. `_redirects`(CRLF)·`_headers`·`404.html`·`manifest.webmanifest`는 `apps/mobile/public` 원본과 바이트 동일, 규칙은 `/join/* / 200` 하나(catch-all·`/index.html` 대상 없음). 검사기의 `/join` 판정 False는 CRLF로 인한 Python 정규식 오탐 → 줄바꿈 정규화 후 True, 빌드 스크립트와 같은 JS 정규식도 true. 결과 전 항목 PASS. 배포 명령(승인 대기): `npx wrangler pages deploy apps/mobile/dist-web --project-name friends-table-staging --branch fix-multiplayer-stability`
  - **Preview 배포(사용자, 2026-11-23 15:1x KST)** 후 **2인 E2E(15:18~15:35 KST, 테스트 URL만, 재배포·코드 변경 없음)**:
    - 방법: Chrome 확장 미연결 → 내장 브라우저(단일 프로필)만 사용. A = 실제 앱 UI. B = 같은 Preview origin의 정적 파일 탭에서 **별도 익명 계정**(테스트 Supabase `signup` → `current_account_session` → `profiles` 닉네임 PATCH, 앱과 같은 순서; 첫 PATCH는 세션 등록 전이라 RLS로 0행 → 의도된 동작) + 서버 프로토콜 WebSocket 직접 구동. 즉 B의 UI는 검증하지 않음
    - 환경 분리: A 익명 로그인·닉네임 UI 정상, localStorage 키가 테스트 프로젝트(`sb-lahnhofedtomephzmoty…`), 요청이 테스트 Supabase `signup`·`current_account_session`·`profiles`로만 감. 테스트 계정 4개(15:14·15:15 KST 사용자 확인분 2 + A + B), 전부 익명·닉네임 완료·세션 행 있음. 운영 Supabase edge 로그 06:10Z 이후 요청 0건(가입·RPC 0). 게임 WS는 테스트 서버(서버 로그에 해당 시각 연결·게임 이벤트, B 로그 정상)
    - 방 `QPHJAJST`(A 생성, 1,000칩·10/20·30초): B 참가 → 양쪽 2/6·닉네임·접속 상태 동기화. A 탭이 실수로 다른 URL로 이동해 연결이 끊긴 동안 B 화면에 `테스트A(off)` 표시 → 새 탭에서 **초대 링크 `/join/QPHJAJST`** 로 열자 A가 방장으로 대기실 복귀, URL은 `/`로 정리, B 화면도 A 접속으로 갱신
    - 핸드 #1: A 레이즈 50(UI 2.5BB) → B 콜 → 플랍(4♦10♣5♣) B 체크·A 체크(UI) → 턴 10♠ B 60 베팅·A 콜(UI) → 리버 6♥ B 체크·A 체크 → 쇼다운 A 투 페어 220 획득(1,110/890). A 화면 보드·팟·차례가 B 수신 상태와 매 단계 일치
    - 자동 다음 핸드: "4초 후 다음 판" 후 #2 시작, 딜러 B로 이동, 블라인드 차감 정확(1,090/880). #2 B 폴드 → A 1,120(초과 10 환불·지급 20)
    - 새로고침: #3 프리플랍 A 차례에 A 탭 새로고침 → 같은 핸드·카드·칩·차례·타이머로 복귀. A 콜 후 B WS 종료→재연결+`currentRoom` → 0.4초 만에 `joined`, 같은 핸드 상태. #3 체크로 진행 → 쇼다운 B 승리, B 패 공개. #4 자동 시작 확인 후 양쪽 연결 종료(계정·방 데이터 삭제 안 함)
    - 오류: B 수신 error 0·비정상 종료 0(`connection` 2·`joined` 2·`room` 26), A 콘솔 오류 0·화면 오류 문구 0. 서버 Deploy Logs `@level:error`·`@level:warn` 0건, 최근 구간 이벤트는 game_*·ws_* 정상(종료 코드 1000·1001만). `/health` ok
    - 미검증: B측 UI(카드 연출·소리·버튼), 실제 두 기기/두 브라우저 간 네트워크 조건, 올인·사이드팟, 3인 이상, 장시간 연결
  - **4인 E2E(2026-11-23 15:50~16:05 KST, 테스트 URL만, 재배포·코드 변경 없음)**: A=내장 브라우저 실제 앱 UI(타이밍 로그 opt-in `friends-table.diagnostics.game-timing=1`), B4·C4·D4=같은 브라우저의 Preview origin 정적 탭에서 각자 새 익명 계정(테스트 Supabase 가입·세션·닉네임 성공)+독립 WebSocket 봇(행동 계획 스크립트, 올인 런아웃의 리버 squeeze는 `revealRiver` 자동). 방 `XFAE7X9N`(B4 생성, 1,000칩·10/20·30초)
    - 1 방·인원: PASS — B4 생성, A가 **초대 링크 `/join/XFAE7X9N`으로 바로 입장**(추가 확인 없이 대기실 2/6), C4·D4 참가 후 3봇 모두 `[B4,A,C4,D4]` 동일. (이전 방 `QPHJAJST`는 A 재접속 시 이미 멤버십 종료 상태였음)
    - 2 계정·세션 분리: PASS — 봇 uid 3개·playerId 3개 서로 다름, A playerId 별도(4개), 테스트 Supabase 계정 총 7(이번 3 신규), 세션 7행
    - 3 핸드 진행: PASS — 6핸드(#6은 시작 후 종료 처리). #1 프리플랍→플랍→턴→리버→쇼다운(A 트리플 +320), #2 스플릿(C4·B4 각 650), #3 올인 런아웃(dealing→squeezing(B4)→river→showdown), #4 A 스트레이트 +60, #5 C4 투페어 +60
    - 4 액션: PASS — A UI: 콜·체크·레이즈(80, 프리셋 패널)·폴드. 봇: 베팅(40/200)·콜·체크·레이즈(300)·폴드·올인
    - 5 올인·사이드팟: PASS — #3 기여 B4 1050·C4 1050·D4 680(A 폴드) → 메인 680×3=2040 D4(투페어), 사이드 370×2=740 C4(원페어), B4 0으로 탈락. 기대값과 일치
    - 6 순환·차례: PASS — 딜러 B4→A→C4→D4→A(탈락 B4 건너뜀)→C4, SB/BB와 첫 행동자 정확(4인 UTG, 3인 프리플랍 딜러 선행, 포스트플랍 SB 선행)
    - 7 칩 보존: PASS — 모든 상태 수신 시점 Σstack(+진행 중 pot)=4000, 6핸드 전부
    - 8 끊김·재접속: PASS — #4 C4 차례에 C4 WS 강제 종료(4000) → 다른 화면에 `테스트C4(off)`, 8초 동안 차례 유지(조기 폴드 없음) → `currentRoom` 재접속 0.7초 `joined`, 자기 카드 포함 같은 핸드, 이어서 체크
    - 9 새로고침 복구: PASS — #4 플랍 A 차례에 A 탭 새로고침 → 같은 핸드·보드·팟·스택·차례로 복귀, 탈락 B4 좌석 비표시
    - 10 반영 시간(측정값): A 클라이언트(같은 탭 monotonic) 수신→보드 표시 플랍 1.9 ms, 턴 2.5/4.7 ms, 리버 2.2/2.3 ms, 홀카드 3.9 ms. 같은 PC 시계로 A 수신 vs 봇 B4 수신 차이 −14~+3 ms(사실상 동시). 서버 `game_request_done`(n=105, 2인 테스트 포함) total p50 61.6·p95 167·max 330.8 ms, 대부분 `authMs`(p50 53.7·p95 163.4·max 330.2) = 메시지마다 Supabase `current_account_session` RPC. 사운드 이벤트는 A 로그상 action/board/notice/result 레인으로 기록(flop/turn/riverReveal, potCollect→victory→shuffle 순서) — **실제 청취 안 함 = 미검증**
    - 11 서버 로그: PASS — `@level:error`·`@level:warn` 0건, 봇 수신 error 0·비정상 종료 0, `/health` ok
    - 12 초대 링크 실제 화면 입장: PASS(A)
    - 미검증: B4·C4·D4의 UI·카드 연출·사운드(봇), 실제 소리 청취, 서로 다른 기기·네트워크(모두 같은 PC), 모바일 브라우저·백그라운드 전환, 30초 타임아웃 자동 폴드, 방장 이탈·방 설정 변경, 5~6인
    - 비고: A 화면 클릭 중 페이지가 OS 클립보드에 쓰는 경고 1회(복사 의도 없음)
  - **운영 배포 준비 점검(2026-11-23 23:00 KST, 읽기 전용, 배포·병합·push·변수·DB 변경 없음)**: 사용자 보고 — 실제 6인 테스트에서 공개 지연·효과음 불일치·초대 404 해결 확인
    - Git: 브랜치 `fix/multiplayer-stability`, HEAD `e230511`(docs, 원격 `origin/fix/multiplayer-stability`와 같음), 미커밋 `docs/ai/HANDOFF.md`(M)·`supabase/migrations/007_friend_stats_permission.sql`(??). `595cd676`·`origin/main`(`a666688`) 모두 HEAD의 조상. 코드(`apps`·`packages`·`scripts`·package·Docker 파일)는 `290cb8a`(테스트 서버 검증본)와 HEAD 동일
    - `595cd676..HEAD` 19커밋: 서버 src 5(`gameTiming.ts` 신규, `lobby.ts`·`index.ts`·`config.ts` 관측/타이머 래핑, `hand.ts`는 관측용 getter만), 웹 src 7(카드 즉시 공개·오디오 레인 분리·타이밍 opt-in·`RoomClient` 소켓 CLOSING 시 heartbeat 타임아웃까지 재연결 보류 = 다른 탭 좌석 재탈취 방지), 웹 public `_redirects` `/join/* / 200`, 빌드 `build-pages.cjs` 검사·`.dockerignore`, `eas.json`(네이티브 빌드 서버 URL, 웹 무관), CI 2, 테스트 11, 문서 33. 프로토콜(`packages/shared`)·`stateStore`·`FriendStatsStore`·`accountSession`·`origins`·`http`·의존성(package/lock) 변경 없음, `supabase/` 추적 파일 변경 없음
    - 운영 현황(읽기): Railway `Friends Table`/`@boardgame/server` Active "feat: prepare Friends Table web release"(`595cd676`, via GitHub), staged 없음, 자동 배포 `main`·Wait for CI 꺼짐(11-22 기록). 운영 웹 `friends-table-staging.pages.dev` 번들 `index-794ef1a5…js` = 운영 WSS·운영 Supabase, 테스트 식별자 0, 새 오디오 스케줄러 없음, `/join/TEST1234` **404(기존 버그 운영 재현)**. 운영 Supabase: 코드가 쓰는 RPC(`current_account_session`·`list_friends`·`can_compare_friend_stats` 등)·테이블 모두 존재
    - 테스트 값 차단: 추적 코드·설정에 테스트 Supabase/Railway 식별자·publishable key 리터럴 0. 웹 번들 값은 빌드 env 파일에서만 옴. **운영용 웹 env 파일이 로컬에 없음**(`.env.local`=로컬 ws, `.env.preview.local`=테스트 값) → 운영 빌드 전 별도 파일 필요(승인 대상)
    - 데이터 호환: 서버 저장 형식·스키마·프로토콜 변경 없음 → 운영 SQLite(checkpoint·stats)·Supabase 그대로 사용 가능, 마이그레이션 불필요(007은 운영에 이미 동일 함수)
    - 백업: Railway 볼륨 백업 0개·현재 플랜 생성 불가 → CLI 다운로드만 가능(방 0개일 때 checkpoint 파일 복사, stats는 `VACUUM INTO`는 운영 컨테이너 명령=승인). 이번에 미실행
    - 복구: 웹은 Pages 이전 운영 배포(`6cd92489`)로 롤백. 서버는 Railway Rollback(Hobby 이미지 보존 72시간 — 11-20 배포 이미지라 가용 여부 미확인) 또는 `595cd676` worktree `railway up` 재빌드
  - **운영 백업·운영 빌드 env 준비(2026-11-23 23:00~23:30 KST, 사용자 승인: 백업·env 생성, 배포·병합·push 금지)**:
    - 활성 게임 확인(안전한 방법): 운영 Deploy Logs 필터 `server_stats`(1분 간격, 읽기 전용) → 22:52~22:57 `rooms 0 · connections 0`
    - 운영 `/data`(Console의 Files 브라우저, 셸 명령 미실행): `boardgame.sqlite` 84.0 KB·`boardgame.sqlite-journal` 16.5 KB(둘 다 11-21 10:38), `stats.sqlite` 360.0 KB(11-20 20:00), `lost+found/`
    - 일관성 판단: checkpoint DB는 `journal_mode=DELETE`+`locking_mode=EXCLUSIVE`+`synchronous=FULL` → 서버가 배타 잠금을 계속 보유해 다른 SQLite 연결(백업 API·`VACUUM INTO`) 불가, 파일 복사만 가능. EXCLUSIVE 모드는 커밋 후 저널을 지우지 않고 헤더를 0으로 만듦 → 받은 저널 첫 8바이트 `0000000000000000`(hot journal 아님). 방 0개·DB mtime 2일 전·**두 번 받은 해시 동일** → 복사본 일관성 확인. stats DB는 저널 없음·두 번 해시 동일
    - 다운로드: Files 브라우저 우클릭 "Download"(Delete 미사용) → 사용자 PC 내장 브라우저 다운로드 위치(Downloads로 추정)에 `boardgame.sqlite`·`stats.sqlite` 각 1회 저장. 해시는 페이지 안 `URL.createObjectURL` 후킹으로 브라우저에서 계산(SHA-256), 검증용 재다운로드·저널은 저장 차단(`__noSave`). 받은 바이트는 메모리에서 삭제, 대화·로그에 내용 미출력
      - `boardgame.sqlite` 86,016 B, SHA-256 `f3a3889a1500071a3ec74b4c85aec3852241c013614779d1d379bb5a536397a4`, 헤더 `SQLite format 3`, page 4096×21 = 파일 크기, change counter 3273
      - `stats.sqlite` 368,640 B, SHA-256 `b85d92be03ec36ba2187c07de5da637159e89b74d18362da8660f55e1331e42d`, page 4096×90 = 파일 크기, change counter 455
      - 저널 16,928 B, 헤더 0(백업 대상 아님, 저장 안 함)
    - **미완료**: `PRAGMA integrity_check`(SQLite 엔진 필요) — Downloads 폴더 접근 요청이 자동 분류기에서 거부됐고, 바이트를 VM으로 옮기면 운영 사용자 데이터가 대화에 남으므로 하지 않음 → 사용자 PC에서 해시·무결성 확인 및 저장소 밖 폴더로 이동 필요. 첫 `boardgame.sqlite` 저장은 후킹 전이라 저장본 해시는 사용자 확인으로 대조
    - 운영 웹 env: `apps/mobile/.env.pages-production.local` 신규(git 무시, `.env.production.local`은 Expo 운영 빌드 자동 로드라 회피). 값 출처: 운영 WSS(`deploy/web-release.env.example`·운영 번들), 운영 Supabase URL, publishable key = Supabase 커넥터 `default` 키 = `.env.local` 키 = 운영 라이브 번들 키(3중 일치). 해시 `c56784be`/`06b44722`/`c1fc8629`(예전 운영 값과 동일), `CF_PAGES_URL=https://friends-table-staging.pages.dev`. 테스트 식별자 0. `checkEnvironment`(운영 `WEB_ALLOWED_ORIGINS` 포함) PASS. Preview 파일은 그대로(테스트 값)
    - 운영 빌드 검사기: VM `~/verify-dist-prod.py`(기대=운영 WSS/Supabase/키, 금지=테스트 식별자 전 파일, `_redirects` CRLF 정규화). 현재 `dist-web`(테스트 빌드)에 돌려 테스트 식별자 3종 검출 = 검사기 정상, 운영 배포 전 재빌드 필수
    - 배포 준비: `origin/main`(`a666688`)→HEAD `e230511` 20커밋, 반대 0 → fast-forward 병합. 운영 Railway Settings(읽기): 저장소 `jaewon31/boardgame`, 운영 연결 브랜치 `main`, 자동 배포 켜짐, Wait for CI 꺼짐, Builder Dockerfile, Healthcheck `/health`, watch `/apps/server/**`·`/packages/shared/**`·`/Dockerfile`·`/package.json`·`/package-lock.json` → main→HEAD에서 `apps/server/**` 변경(23파일) 있어 **병합 push 즉시 운영 서버 배포**. GitHub Actions `check.yml`·`server-image.yml`은 main push에 검사만(배포 없음). CI 결과는 이 환경에서 GitHub 접근 불가로 미확인
  - 남음: ① ~~Supabase Anonymous Sign-Ins 활성화~~ 완료(11-23 확인) ② ~~테스트 Railway Supabase 변수~~ 완료(11-23 13:23) ③ ~~첫 배포~~ 완료(14:17) ④ ~~health·Origin·WS 검증~~ 완료(14:30) ⑤ ~~Preview env·재빌드·검사~~ 완료 ⑥ ~~Cloudflare Preview 배포~~ 완료(사용자) ⑦ 2인·4인 E2E 완료(위) → 실기기 테스트 대기 / (원 계획) Preview env 파일을 **테스트 서버 WSS·테스트 Supabase 값**으로 다시 준비(현재 `.env.preview.local`은 운영 값) → 재빌드·결과물 검사 ⑥ Cloudflare Preview 배포 ⑦ 다중 브라우저 테스트 ⑧ 중지·재시작 검증([절차](../deployment-workflow.md) 6절, 검증 전 실행 금지)
  - 결정(2026-11-22 사용자): 테스트 환경은 삭제하지 않고 재사용. Preview 별칭은 `fix-multiplayer-stability` 유지(브랜치명·URL 변경 없음). Railway 테스트 프로젝트 설명의 "Delete after test" → "Reusable Preview/Staging environment" 변경 승인·**완료**(아래 시각 정리 참조, 운영 프로젝트 미변경)
  - 남은 결정: draft 007을 정식 migration으로 승격할지(파일 이동 별도 승인)
  - 마지막 테스트 배포 커밋: ~~서버 없음 / 웹 없음~~ → 2026-11-25 18:00 서버·웹 모두 `3a28b09`(아래 2절 맨 위 블록)

- **완료**: AI 교대 개발 문서(`e3d5992`), C1 운영 환경 접근 정책(`903a7dd`, `AGENTS.md` 제목 계층·끝 줄바꿈만 정리), C2 기존 Railway·Supabase 재사용 계획(`a1505a2`, CI·env 예시·runbook·문서 링크, runbook 검증 결과는 "로컬 검증 미실행"). 이전 미커밋 6개는 모두 C1·C2에 원문대로 포함됨.
- **이 브랜치의 정리 커밋**: 본 문서 갱신, CI push 트리거에 `claude/**`·`fix/**`·`feat/**`·`refactor/**` 추가(기존 `main`, `codex/**` 유지, 검사 로직 변경 없음). CI 추가 전에는 `fix/**` push에 CI가 돌지 않았다.
- **미확인(읽기 전용 확인 예정, 설정 변경 금지)**:
  - Cloudflare Pages: Git 연동/Direct Upload, Production·Preview 브랜치 설정. 간접 증거: 브랜치 별칭 `codex-tempo-hand-history.friends-table-staging.pages.dev`가 200(운영과 같은 번들), `deploy-web-staging`·`main` 별칭은 404 → 비-production 브랜치 push가 공개 미리보기를 만들 가능성 높음. 태그 push 동작 미확인.
  - Railway: 연동 저장소·배포 브랜치·자동 배포 여부. 운영 서버는 `Cache-Control: no-store`와 Origin 차단이 있는 `89229f5` 이후 코드로 동작(`main`에는 없음) → main 자동 배포만으로 설명 안 됨. 실행 SHA 미확인.
  - 운영 서버 Origin: 2026-11-22 `friends-table-staging.pages.dev`는 허용, 미리보기 별칭 origin은 health·WSS 모두 차단. 11/18 runbook의 "Origin 차단 미적용" 관찰과 다름 → 그 사이 재배포 추정.
- **승인 대기/후속**: GitHub 백업 push, `GITHUB_WORKFLOW.md`의 `codex/기능명` 예시 정리, 끊긴 플레이어 처리 정책(3절 #4), 원격 push 시 CI 결과 확인, Codex의 AGENTS.md 실제 로딩 검증(사용량 한도로 2026-11-25 이후 가능).
- **완료: 멀티플레이 지연 관측**(`27a9148`, 보완 `df6fea3`). 게임 동작 변경 없음, 기본 꺼짐. 서버 `GAME_TIMING_LOG=1`, 클라이언트 `EXPO_PUBLIC_GAME_TIMING_LOG=1` 또는 localStorage `friends-table.diagnostics.game-timing`=`1`. 로그는 `handRef`(핸드 id 앞 8자)+revision으로 서버·클라이언트를 대조하고 단조 시계를 쓴다. `roomRef`는 프로세스별 키의 HMAC-SHA256. `df6fea3`에서 중복 room 수신(첫 수신 유지·중복 횟수 집계, 재연결·새 핸드에 초기화), 보드 프레임·보드 효과음 revision, 타이머 schedule/cancel/fire, 조기 종료 trace 정리를 고쳤다. **실제 운영·다인원 환경에서 로그를 수집한 적은 없다.**
- **완료(배포 미확인): 초대 링크 404**(3절 #1). `apps/mobile/public/_redirects`를 `/join/* /index.html 200` → `/join/* / 200`으로 변경, `scripts/build-pages.cjs` `checkPages`가 `/` 대상만 허용하고 `/index.html` 200 rewrite를 거부, `apps/mobile/test/pages.test.cjs` 회귀 테스트 추가, `docs/web-phase6-deployment-readiness.md` 설명 갱신. `404.html`(없는 자산의 진짜 404)은 유지. 앱 코드(초대 파싱·로그인/닉네임 후 입장·권한 검사)는 변경 없음. **Cloudflare에서 동작은 검증하지 않았다**(wrangler 설치 불가, 배포 금지). 확인에는 승인된 Preview 또는 운영 배포가 필요하며 Cloudflare 설정 변경은 필요 없다.
- **완료(`21c7297`, 실기기·브라우저 미검증): 카드 공개와 효과음 큐 분리**(3절 #2·#3, 사용자 승인 범위 1번). 카드는 상태 수신 즉시 공개(플랍 3장 한 단위), 효과음은 lane별 비차단·최신 우선·500ms 초과 생략, 결과음은 순서 유지. 설계는 [card-audio-sync](../card-audio-sync.md) 2026-11-22 개정. 서버·프로토콜·음원 변경 없음. 4인 서버 시뮬레이션에서 카드 공개 지연 p50 1.15s/max 5.28s → p50·max ≤0.3ms, 상태와 어긋난 액션음 162/252 → 0/324. **실제 브라우저·실기기 검증은 못 함**(웹 클라이언트가 운영 Supabase 익명 로그인을 요구).
- **브라우저 E2E 환경 조사(2026-11-22)**: 승인된 테스트 환경 없음. 별도 Staging 계획은 철회됨([runbook](../web-staging-runbook.md)), `friends-table-staging.pages.dev`는 운영 Railway·운영 Supabase를 사용하고 테스트 계정·게임 데이터 생성 E2E는 승인 대기([기존 서버 runbook](../web-existing-server-runbook.md) 53·121행). 새 커밋은 어디에도 배포되지 않음. 기존 로컬 브라우저 fixture(`scripts/test-p2-browser.cjs`)는 인증 모듈을 번들 단계에서 교체하는 UI 검사이며, 4인 게임 E2E로 확장하려면 서버 테스트 authorize까지 필요해 사용자 지시(인증 우회 코드 임의 추가 금지)에 따라 만들지 않았다.
- **완료(커밋): 로컬 4인 브라우저 E2E**(사용자 승인 1번 방식). 실제 Chrome 4개(Chrome for Testing 153.0.8010.12, headless, 클라우드 작업 공간, Node 22.23)가 로컬 서버에 독립 사용자로 접속해 7핸드 진행. 상태 수신→카드 공개 p50 10–12ms·max 89ms, →첫 프레임 p50 27–39ms·max 113ms, 사운드 ON/OFF 동일 수준. 상태보다 늦게 시작한 액션음 0/351, 결과음 순서 32/32, 페이지 오류 0. 방법·재실행은 [testing](../testing.md) "로컬 4인 브라우저 게임 E2E". **청취는 못 함**(headless, 사람이 들어야 함). Windows·Node 24에서 이 실행기는 아직 안 돌림
- **Preview 배포 사전 점검(2026-11-22, 읽기 전용, 배포·설정 변경 없음)** — 사용자 선택: Git push 없이 wrangler 직접 업로드(B). 실제 배포·운영 설정 변경은 미승인.
  - 프로덕션 빌드: `scripts/build-pages.cjs`(Metro `expo export --platform web`)를 더미 공개 값으로 실행 성공(22파일, `checkPages` 통과, 클라우드 Node 22). 결과물에 E2E 식별자·테스트 토큰 0건, 실제 `authClient` 포함.
  - **Railway 대시보드 확인(2026-11-22 21:40, 읽기 전용)**: 서비스 `@boardgame/server`(replica 1, 볼륨 `@boardgame/server-volume`). 실행 중 배포 `d8c6a505`(2026-11-20 15:17 KST) = GitHub `jaewon31/boardgame` 커밋 **`595cd676`**("feat: prepare Friends Table web release"). **자동 배포 브랜치 `main`, 자동 배포 켜짐, Wait for CI 꺼짐**, watch 경로 `/apps/server/**`·`/packages/shared/**`·`/Dockerfile`·`/package.json`·`/package-lock.json`. 대기 중인 staged change 없음. 서비스 변수 11개(`WEB_ALLOWED_ORIGINS`·`STATE_DB_PATH`·`STATS_DB_PATH`·`SUPABASE_URL`·`SUPABASE_PUBLISHABLE_KEY`·`RAILWAY_RUN_UID`·`NODE_ENV`·`PORT`·`HOST` 등, 값 미출력). **`WEB_ALLOWED_ORIGINS`는 HTTPS origin 1개(`https://friends-table-staging.pages.dev`)만, Preview 별칭·와일드카드 없음.** **볼륨 백업 0개, 현재 플랜은 새 백업·스케줄 생성 불가(Pro 필요)** → 백업은 CLI 다운로드 방식만 가능(11-20 CLI 배포 "production-backup-maintenance"와 PC의 `RailwayBackups/FriendsTable/20261120-production`이 이전 수동 백업으로 추정, 미확인)
  - 서버 호환성: `595cd67`(merge-base `89229f5`) 대비 현재 HEAD의 `packages/shared` 변경 없음, 서버 변경은 기본 꺼진 지연 관측 로그만 → 이번 클라이언트와 프로토콜 호환. `fix/**` push는 Railway(main만 감시)를 배포하지 않음
  - **Cloudflare 미확인**: 내장 브라우저 로그인 검증이 통과되지 않음, Chrome 확장 미연결, 연결된 Cloudflare 커넥터(Workers Bindings, 지원 종료 예정)에 Pages 도구 없음 → Pages 운영 브랜치·Preview 브랜치 제어·Git 연동 여부 미확인. B 방식은 로컬에서 빌드한 결과물을 올리므로 Pages의 Preview 환경 변수는 사용되지 않음(로컬 env 파일 값이 번들에 들어감)
  - **Cloudflare(사용자 wrangler 4.166.0 읽기 확인, 22:00)**: 프로젝트 `friends-table-staging`, 운영 브랜치 `deploy/web-staging`, 운영 배포 `6cd92489`(소스 `595cd67`). Preview 대상 브랜치 `fix-multiplayer-stability`(운영 브랜치와 다름)
  - **Preview 빌드(사용자 Windows Node 24.19.0, HEAD `290cb8a`, 22:14)**: 입력 `apps/mobile/.env.preview.local`(git 무시, 공개 값 3개 + 검증용 `CF_PAGES_URL`; Supabase 값은 `.env.local`과 같고 운영 번들과 SHA-256 일치, 게임 서버 `wss://boardgameserver-production.up.railway.app/lobby`, 초대 origin 미고정·관측 로그 미설정은 운영 빌드와 동일). `node --env-file=apps/mobile/.env.preview.local scripts/build-pages.cjs` → 22파일, 번들 `index-4aff6450…js`. 검사(`~/verify-dist.py`, VM): E2E 식별자·테스트 토큰·로컬 테스트 서버 주소 0(`http://localhost:9999`는 Supabase 라이브러리 기본 상수), 게임 서버·Supabase 값 운영과 일치, `_redirects`의 `/join/* / 200`·catch-all 없음, `404.html`·`index.html`·`manifest`·보안 헤더 있음, 비공개 파일 없음, 새 사운드 스케줄러 포함·이전 결합 코드 없음
  - **Railway Preview 연결 준비(22:30, 읽기 전용)**: `WEB_ALLOWED_ORIGINS`는 쉼표 구분·앞뒤 공백 무시·정확한 origin 일치(`origins.ts`, 실행 중 `595cd67`과 동일). 운영에서는 https만, 경로·끝 slash·와일드카드가 있으면 **서버가 시작 시 예외로 종료** → 오타 하나가 장애. 제안 값: `https://friends-table-staging.pages.dev,https://fix-multiplayer-stability.friends-table-staging.pages.dev`(해시 URL은 배포마다 바뀌므로 넣지 않음). Origin 없는 요청(네이티브)은 계속 허용·JWT 필요. DB 경로 `STATE_DB_PATH=/data/boardgame.sqlite`, `STATS_DB_PATH=/data/stats.sqlite`, 볼륨 mount `/data`(최대 5GB). **원격 `main`=`a666688`(웹 Origin 지원 `89229f5` 이전)** ↔ 실행 중 `595cd67`: 변수 반영은 staged change Deploy(같은 소스 재빌드)로 하고 "Deploy Latest Commit"은 쓰지 않는다(구버전 배포 위험). `main` push도 자동 배포되므로 금지. 반영 후 새 배포 Details의 커밋이 `595cd676`인지 확인, 문제 시 이전 배포 `d8c6a505` Rollback(이미지+이전 변수 복원)
  - **Railway 배포 소스·백업 검토(22:40, 문서·코드, 실행 없음)**: staged change "Deploy"가 어떤 소스로 재빌드하는지 공식 문서에 없음(미검증). 대시보드 Redeploy는 원래 소스+원래 변수(새 Origin 미반영), Rollback은 이전 이미지+이전 변수(Hobby 이미지 보존 72시간), `railway restart`는 기존 이미지·변수 동작 미기재. 커밋을 명시적으로 고정하는 방법은 `595cd676`의 깨끗한 worktree에서 `railway up`(CLI 업로드, `.gitignore`·`.railwayignore` 반영)뿐이며 재빌드이고 `node:24-bookworm-slim` 태그가 고정되지 않아 Node 패치 버전이 바뀔 수 있음. CLI `railway volume list`·`volume files list`는 조회만, `files download`는 볼륨을 바꾸지 않음(이 계정에서 미실행). SQLite: 두 DB 모두 `journal_mode=DELETE`(WAL 없음, `-journal`은 쓰기 중에만), checkpoint DB는 `locking_mode=EXCLUSIVE`라 실행 중 다른 SQLite 연결(백업 API·`VACUUM INTO`) 불가 → 방 0개(쓰기 없음)일 때 파일 복사 + 복사 전후 `-journal` 없음 + 두 번 받아 해시 일치로 확인. stats DB는 일반 잠금이라 `railway ssh`로 컨테이너 `/tmp`에 `VACUUM INTO` 후 scp 가능(운영 컨테이너에서 명령 실행 → 승인 필요)
  - 별도 테스트 서버(B) 검토: 같은 프로젝트에 빈 환경 추가 + 새 빈 볼륨 + CLI 업로드(GitHub 소스 연결 안 함 — 복제 시 `main` 자동 배포·구버전 위험), 변수는 Supabase 공개 값·`WEB_ALLOWED_ORIGINS`=Preview만·DB 경로·`NODE_ENV=production`, Preview 웹은 테스트 서버 WSS로 다시 빌드·같은 별칭에 재업로드. Supabase는 운영 그대로라 익명 계정은 여전히 생성. AGENTS.md "별도 Staging 서버 임의 생성 금지"·11/18 철회 결정과 충돌 → 사용자 예외 승인 필요. 비용(Hobby 단가 RAM $10/GB·월, CPU $20/vCPU·월, 볼륨 $0.15/GB·월): 상시 운영 시 월 약 $1–3 추정, 테스트 시간만 띄우면 수십 센트 이하(현재 사용량 대비 $5 포함분 초과 여부 미확인)
  - **테스트 서버(B) 최소 설계(22:50, 설계만·리소스 미생성)**: 사용자 결정 — A 보류, B 진행 검토, AGENTS.md "별도 Staging 금지"는 이번 검증 한정 예외 **검토 중(미승인)**. 격리: 운영 프로젝트의 환경 추가 대신 **별도 Railway 프로젝트**(예: `friends-table-mp-test`) + 빈 서비스 1개(GitHub 저장소 연결 없음 → `main` 자동 배포 불가) + 새 빈 볼륨 `/data`. 배포: `290cb8a`의 깨끗한 git worktree에서 `railway up`(`.dockerignore`가 `.env*`·`*.sqlite*`·`dist-web`·`.qa-web` 제외). 변수: `NODE_ENV=production`, `HOST=0.0.0.0`, `STATE_DB_PATH=/data/boardgame.sqlite`, `STATS_DB_PATH=/data/stats.sqlite`, `RAILWAY_RUN_UID=0`(볼륨 root 소유, cloud-multiplayer-validation 근거), `WEB_ALLOWED_ORIGINS=https://fix-multiplayer-stability.friends-table-staging.pages.dev`, `SUPABASE_URL`·`SUPABASE_PUBLISHABLE_KEY`(공개 값), 선택 `GAME_TIMING_LOG=1`. `PORT`는 Railway 주입. 운영의 `RAILWAY_DEPLOYMENT_DRAINING_SECONDS`·`OVERLAP_SECONDS`는 불필요. Supabase 공유(설정 변경 0, 운영 프로젝트에 익명 계정·profiles·account_sessions 생성, 게임 기록은 테스트 SQLite에만) vs 별도 Supabase(운영 데이터 0, 새 프로젝트 + 001~006 적용 + 친구 전적 쓰면 drafts/007 + Anonymous Sign-Ins 활성화 + 새 URL·키로 서버·웹 재설정, Free는 활성 프로젝트 2개 한도·1주 비활성 시 일시정지)
  - **테스트 서버(B) 1단계 진행 중(사용자 승인 22:35: 당시 AGENTS.md 별도 Staging 금지 규칙의 이번 검증 한정 예외, 1단계만 — 2026-11-22 정책 변경으로 재사용 테스트 환경으로 전환)**. 생성한 리소스(원본 기록 시각 "23:00" — 아래 "시각 정리" 참조):
    - Railway 프로젝트 `friends-table-mp-test`(ID `c40d19c2-837c-46d0-adab-c1c38932f26c`, private, 설명은 생성 당시 "…Delete after test." → 2026-11-22 사용자 승인으로 "Temporary multiplayer stability test (Preview fix-multiplayer-stability). Reusable Preview/Staging environment."로 변경, 재로드 후 저장 확인), 환경 `production`(ID `bef23aac-…`), 서비스 `boardgame-server-test`(ID `31afe494-…`, **소스 미연결 — GitHub 자동 배포 없음**, 아직 배포 없음·offline), 볼륨 `/data`(새 빈 볼륨), 리전 Southeast Asia(Singapore, 운영과 동일), healthcheck `/health`, 도메인 `boardgame-server-test-production.up.railway.app`(포트 3000)
    - 변수 8개: `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=3000`, `STATE_DB_PATH=/data/boardgame.sqlite`, `STATS_DB_PATH=/data/stats.sqlite`, `RAILWAY_RUN_UID=0`, `WEB_ALLOWED_ORIGINS=https://fix-multiplayer-stability.friends-table-staging.pages.dev`, `GAME_TIMING_LOG=1`. **`SUPABASE_URL`·`SUPABASE_PUBLISHABLE_KEY` 미설정**(테스트 Supabase 생성 후) → 그 전에 배포하면 서버가 시작 시 종료
    - 운영 Railway 프로젝트·Supabase·Cloudflare는 변경 없음
    - **Supabase 테스트 프로젝트(원본 기록 시각 "23:05" — 아래 "시각 정리" 참조)**: `friends-table-mp-test`, ref `lahnhofedtomephzmoty`, 조직 `jaewon31`(Free, 추가 비용 $0), ap-southeast-1. 운영 `znnmzowesjrrshimukwv`는 변경 없음(카탈로그 읽기만). 적용 이력: `001_accounts`·`002_friends`·`003_single_session`·`004_anonymous_onboarding`·`005_repair_account_session`·`006_readonly_session_policies`(파일 원문 그대로, 005→006 순서; 005를 006 뒤에 다시 실행하면 006 정책이 되돌아가므로 금지). 첫 005 시도는 사용자가 경고 확인을 위해 중단, 이력에 남지 않았고 검토 후 승인되어 재적용. 검증: 4개 테이블 RLS on·0행, `auth.users` 0, `create_account_profile` 트리거 1, `nickname_setup_complete boolean default false`. 정책 5개(`profiles`: read own·edit own·only current session(RESTRICTIVE, `read_account_session`), `friendships`: participants read·only current session)가 **운영과 식 해시 동일**. 테이블 권한: anon 없음, authenticated는 `profiles`·`friendships` SELECT와 `profiles(display_name, nickname_setup_complete)` UPDATE만, `account_sessions`·`friend_request_limits`는 클라이언트 권한 없음. 함수 7개 모두 SECURITY DEFINER·`search_path=''`, anon 실행 권한 없음, 본문은 공백·줄바꿈 정규화 시 **운영과 동일**(운영은 CRLF로 저장). 차이: 새 프로젝트 기본 권한으로 함수에 `service_role` 실행 권한이 추가로 있음(클라이언트 무관), 운영에는 Supabase 관리 함수 `rls_auto_enable`이 더 있음. 보안 advisor: INFO 2(`account_sessions`·`friend_request_limits` 정책 없음 = 의도적 전면 차단), WARN 6(authenticated의 SECURITY DEFINER RPC 실행 = 앱 설계상 의도)
    - Draft 007(`can_compare_friend_stats`, 미적용): 서버 `friendStatsApi.ts`가 친구 전적 비교에서 호출. 운영에는 이미 존재하며 공백 무시 시 draft와 **논리 동일**(owner postgres, 권한 postgres·authenticated, STABLE, SECURITY DEFINER). 저장소에는 `supabase/drafts/`에만 있어 마이그레이션만으로 만든 환경에는 빠짐 → 정식 `migrations/007_…`로 승격 필요(파일 이동은 별도 승인). 테스트 프로젝트에 없으면 친구 전적 비교 API만 실패하고 게임·인증에는 영향 없음
    - **시각 정리(2026-11-22 확인)**: 위 "23:00"·"23:05"는 이전 세션이 남긴 원본 표기이며, 이 기록을 갱신한 사용자 메시지 시각(22:54 KST)보다 늦어 실제 시각으로 볼 수 없다. 이 절의 다른 시각 표기(22:35·22:50 등)도 이전 세션의 기록 그대로이며 독립 확인하지 않았다. 확인 가능한 값만 적는다:
      - Supabase 테스트 프로젝트 생성: `created_at` 2026-11-22 12:04:20 UTC = **21:04:20 KST**(Supabase API `get_project`)
      - Supabase 마이그레이션 적용: 버전 타임스탬프 기준 `001` 22:43:19 · `002` 22:44:01 · `003` 22:45:18 · `004` 22:45:29 · `005` 22:50:18 · `006` 22:50:26 KST(`list_migrations`, UTC 13:43–13:50)
      - Railway 테스트 프로젝트·서비스·볼륨 생성 시각: **미확인**(조회하지 않음, 시각을 추정해 넣지 않음)
      - Railway 설명 변경: 2026-11-22 이번 세션(사용자 승인 메시지 23:04 KST 이후), 정확한 저장 시각은 기록하지 않음
    - 아직 안 함: 익명 로그인 활성화(대시보드 Authentication 설정 필요), Railway에 Supabase 변수 설정, 서버 배포·검증
    - 남은 1단계: 익명 로그인 활성화 → Railway Supabase 변수 → 사용자 PC에서 `290cb8a` worktree `railway up`(프로젝트 ID 명시) → health·Origin·WS 검증
    - ~~정리: Railway 프로젝트 삭제(볼륨 포함), 테스트 Supabase 프로젝트 삭제, worktree 제거~~ → **철회**(2026-11-22 정책 변경). 리소스는 유지·재사용하고 배포용 worktree만 배포 후 정리한다. 리소스 삭제는 별도 승인 대상
  - 업로드 명령(승인 전 실행 금지): `npx wrangler@4.166.0 pages deploy apps/mobile/dist-web --project-name friends-table-staging --branch fix-multiplayer-stability --commit-hash 290cb8a764998ae494cd48312383076641b465e2 --commit-message "Preview: card reveal/audio decoupling (290cb8a)" --commit-dirty=true`
  - Preview 페이지를 여는 것만으로 앱이 익명 로그인을 시도하므로, 정적 확인 단계에서도 운영 Supabase에 익명 계정이 생긴다(origin별 저장소라 운영 사이트 세션과 별개)
  - Preview 분리(Cloudflare 문서): Preview 배포는 운영 `<project>.pages.dev`·커스텀 도메인에 영향 없음. `wrangler pages deploy`는 `--branch` 없으면 운영, 비운영 브랜치명이면 Preview(`<branch>.<project>.pages.dev`). Git 작업 폴더에서는 브랜치를 자동 감지하므로 반드시 `--branch=fix-multiplayer-stability`를 명시하고 운영 브랜치명은 쓰지 않는다. 예상 별칭 `https://fix-multiplayer-stability.friends-table-staging.pages.dev`(현재 없음), 배포마다 해시 URL 별도. Preview는 기본 공개.
  - Railway 재시작(Railway 문서): 변수 변경은 staged change이며 Deploy 시 영향 서비스가 재배포된다. 컨테이너는 시작 때만 변수를 읽으므로 Origin 추가는 재배포가 있어야 적용. CLI `railway variable set`은 즉시 재배포(`--skip-deploys`면 다음 배포까지 보류). 볼륨이 붙은 서비스는 두 배포를 동시에 못 띄워 짧은 다운타임이 생긴다. "Wait for CI" 설정 시 CI 통과까지 보류.
  - 재배포 시 기존 게임 영향(코드 기준): 모든 WS 끊김 → 클라이언트 자동 재연결. checkpoint(24시간 이내)로 방·좌석·진행 중 핸드 복원, 복원 후 약 30초 recovery, 진행 중 턴은 턴 시간 전체로 다시 시작(런아웃은 30초), 다음 판 예약(`nextHandAt`) 사라짐, 오프라인 좌석 만료는 연장 안 됨. 배포 중 SIGTERM 10초 종료 상한.
  - SQLite 2개(`/data/boardgame.sqlite` 방 checkpoint, 같은 폴더 `stats.sqlite` 전적. `STATS_DB_PATH` 설정 시 그 경로): checkpoint DB는 `locking_mode=EXCLUSIVE`라 서버 실행 중 다른 프로세스가 SQLite로 열 수 없고, 매 브로드캐스트마다 써서 실행 중 파일 복사는 불일치 위험. 방법 ① Railway 볼륨 백업(Backups 탭 수동/스케줄, 같은 프로젝트·환경으로만 복원, 복원 시 새 볼륨+재배포, 백업 다운로드 불가, 수동 백업은 볼륨 크기 50% 한도, 볼륨 삭제 시 백업도 삭제) ② 게임 없는 시간에 서비스를 멈추거나 쓰기가 없을 때 `railway volume files download`/ssh로 두 파일을 함께 오프사이트 복사. 사용자 PC에 `RailwayBackups/FriendsTable/20261120-production` 폴더 존재(내용·방식 미확인). **복원 연습 기록 없음 → 복구 가능 여부 미검증.**
  - 운영 데이터 생성 범위(테스터 1명당): Supabase `auth.users` 익명 1·`profiles` 1(트리거)·닉네임, `account_sessions` 1행(모든 WS 메시지의 `current_account_session` RPC가 upsert), 친구 기능 사용 시 `friendships`·`friend_request_limits`. 게임 기록은 Supabase가 아니라 Railway SQLite(`stats.sqlite`의 `recorded_hands`·`account_results`, checkpoint의 방·최근 리뷰 10·오늘 기록). 익명 계정 자동 정리 없음 → 테스트 계정은 남는다. 기존 사용자 데이터는 바뀌지 않음
- **다음 작업 후보**: 위 "테스트 환경 구축 상태"의 남은 ①~⑧(각 원격 단계는 실행 직전 승인) → Windows에서 `node scripts/test-game-e2e.cjs`(Node 24) → 사용자 청취 평가(빠른 액션 잘림·공개음 겹침, **현재 정책 유지 결정**, 청취 후 수정 여부 결정) → #4 끊긴 플레이어 정책 → #5 인증 캐시 → 초대 수정 Preview 확인.

## 3. 멀티플레이 안정화 — 확인된 결함과 원인 가설

"확인"은 재현 또는 코드로 직접 확인한 사실, "가설"은 미검증 추정이다. 코드 위치는 2026-11-22 HEAD `50ea5cd` 기준이며, 앱 코드는 `a1505a2`까지 바뀌지 않았다.

| # | 문제 | 확인된 사실 | 원인 가설 (미검증) | 다음 확인 |
| --- | --- | --- | --- | --- |
| 1 | 초대 링크 `/join/*` 404 | 스테이징 `GET /join/ABCD1234` → **404 재현**, `/` → 200, `/index.html` → 308 `/`, `_headers`는 적용됨 (2026-11-22). 같은 증상(404.html 존재 + `/index.html` 대상 200 rewrite → 404, 대상 `/`로 해결)이 외부 저장소에서 `wrangler pages dev`로 재현·수정된 사례 있음. **수정 커밋**: rewrite 대상 `/`로 변경 + 빌드 검사·테스트 | 원인 (a) pretty URL 정규화로 `/index.html` rewrite가 따라지지 않음 — 근거 강함, Cloudflare 실측 미검증. (b) 배포 SHA가 다름·(c) 출력 경로 다름은 `_headers` 적용 관찰로 가능성 낮음 | 승인 후 Preview 배포에서 `/join/<코드>` 200·새로고침·없는 `.js` 404 확인 |
| 2 | 플랍·턴·리버 공개 지연 | **원인 확인·수정(미커밋)**. 4인 서버 시뮬레이션(로컬, 인증 스텁): 서버 액션 수신→브로드캐스트 p50 7.5ms. 클라이언트 수신→카드 공개가 p50 1.15s·max 5.28s(빠른 체크), 사운드 끄면 0ms → 원인은 카드가 효과음 큐 뒤에서 기다리는 구조(#3). 수정 후 p50·max ≤0.3ms(사운드 ON/OFF 동일). 인증 지연은 액션마다 1:1로 더해짐(주입 120–280ms 시 p50 195ms) → #5 | 운영 Supabase RTT 크기, 웹 오디오 언락·seek·background 탭 타이머 지연은 미측정 | 실제 브라우저/실기기에서 `client_card_reveal`·`client_board_frame` 확인 |
| 3 | 효과음–카드 표시 동기화 | **원인 확인·수정(미커밋)**. 수정 전: 단일 table lane이 음원 완료까지 기다려 액션음이 상태보다 최대 4.9s 늦게 시작, 체크 28·팟 4·승리 1개 누락, 상태와 어긋난 액션음 162/252. 수정 후(lane 분리·최신 우선·500ms 생략): 0/324, 누락 0, 팟 획득 24/24·승리 6/6 순서대로 재생 ([설계](../card-audio-sync.md)) | 빠른 연속 액션에서 앞선 액션음이 잘림(의도). 마지막 액션음과 카드음이 겹침. 실제 청취·실기기 미검증 | 실기기 청취로 잘림·겹침이 거슬리는지 확인 |
| 4 | 연결 끊긴 플레이어 차례 | `lobby.ts` `syncGame`: 끊긴 플레이어에게도 일반 턴 타이머(방 설정 `turnSeconds`, `hand.ts` 기본 30초) 그대로 적용, 만료 시 체크/폴드(`hand.ts` `timeout`). 단축 처리 없음. 예외: 복구 기간 후 끊긴 플레이어의 리버 스퀴즈만 건너뜀. 좌석은 재접속 기한(`expiresAt`)까지 유지 | 재접속 기한 동안 매 스트리트·매 핸드 전체 턴 시간을 기다리게 됨. 다음 핸드 자동 제외(sit-out) 여부는 미확인 | 원하는 정책(즉시 체크/폴드, 짧은 유예, sit-out) 사용자 결정 → 서버 테스트로 고정 |
| 5 | WS 메시지별 Supabase 인증 지연 | `lobby.ts` `handle`: ping 포함 **모든 메시지**가 `accountSession.ts`의 `current_account_session` RPC를 캐시 없이 호출(타임아웃 4초). 소켓별 큐가 직렬이라 대기가 누적됨 | 액션·ping 지연의 주요 원인. Supabase 5xx/429 시 `AUTH_UNAVAILABLE` | 단일 세션(loginId) 강제와 권한 검증을 유지하는 설계 필요(예: 검증된 토큰의 짧은 TTL 캐시, 입장 시 검증 + 주기적 재검증). 결정 기록 대상 |
| 6 | 재접속 안정성 | 4001 교체 경쟁 상태는 `29085e1`에서 수정, 서버 188/188 통과([조사](../multiplayer-stability-investigation.md)). 클라이언트 heartbeat 5초/timeout 15초(`RoomClient.ts`). 서버 재시작 시 `nextHandAt`은 checkpoint에 저장 안 됨(PROJECT_STATUS) | 인증 직렬 대기(#5)로 pong이 늦어져 클라이언트가 불필요하게 재연결. 모바일 background/네트워크 전환. 실기기·운영 네트워크 미검증 | #5 수정 후 재측정, 실기기 background/복귀 시나리오 |
| 7 | 게임 테이블 UI/UX 개선 | 구체 결함 목록 없음. 기존 검토 자료: [UI 리뷰](../mobile-poker-ui-review.md), [P1](../p1-input-layout-report.md), [P2](../p2-ui-friend-comparison-report.md) | — | 사용자에게 우선 개선 항목을 받아 범위 확정 |

권장 순서: #2·#3 실기기 확인·커밋 → #4 정책 결정 → #5 인증 캐시 → #1 배포 확인 → #6 재측정 → #7.

4인 서버 시뮬레이션 재현 방법(저장소 밖 임시 사본에서 실행, 스크립트는 저장소에 없음): 실제 `attachLobby`·`HoldemHand`·`SqliteStateStore` + 인증 스텁(지연 주입), 독립 WebSocket 클라이언트 4개가 실제 `SoundEvents`·`CardPresentation`·`AudioScheduler`·`GameTimingLog`와 실제 wav 길이의 가짜 플레이어를 사용. 6핸드, 3핸드 플랍에서 액터 연결 끊김(12초 후 복귀), 4핸드 턴 타이머 만료, 5핸드 올인 런아웃+리버 스퀴즈. 시계는 기기별 단조 시계만 사용. 렌더링(`client_board_frame`)은 측정 불가.

## 4. 다음 작업자에게

0. (최신) FT-FEAT-011 5단계 완료(2026-11-29). 6단계는 착수 가능하나 사용자 지시 전 시작하지 않는다. 9단계 이월 항목은 2절 맨 위. 아래 1~4는 4단계 당시 기록.
1. feature/seat-management의 마지막 커밋 메시지/부모 3a1fc63 및 미추적 SQL만 남았는지 확인한다. 이번 4단계 커밋은 사용자 승인으로 저장했으며 push/배포하지 않았다.
2. 승인된 보완 범위 미해결 P0/P1 없음. 낮은 CPU 성능의 2초 초과 계산과 후속 평가기 검토는 testing/decisions 최신 절 참조. 별도 평가기를 자동 도입하지 않는다.
3. FT-TEST-013: 런아웃·리버 째기·다음 핸드 서버 시계 및 실기기/저성능 통합 검증. FT-UI-008: 좌석 높이·작은 화면 스크롤. FT-RULE-001: 기존 홀수 칩 10/8 재현/규칙 검토. 사용자 지시로 이번 단계에서는 수정하지 않았다.
4. 기존 SQL 수정·삭제·커밋 금지. push·배포·DB 변경·실사용 접근 금지. 5단계는 별도 지시 전 시작하지 않는다.

## 5. 인계 기록 양식

작업 종료 시 1·2절을 갱신하고 아래 항목을 한 블록으로 남긴다. 이전 기록은 최근 3개만 유지하고 나머지는 git 이력으로 대신한다.

```
### YYYY-MM-DD HH:MM KST · 작성자(Claude Code|Codex) · 역할(구현|검수)
- 브랜치/HEAD/dirty:
- 한 일 (변경 파일):
- 실행한 테스트와 결과 (명령 · 통과/실패 수):
- 미실행·실패·미검증:
- 검수 요청 사항 (상대 AI가 확인할 지점):
- 승인 대기:
```

### 2026-12-02 KST · Claude Code · 6-4 마무리(정리·검증·커밋·백업 push)
- 브랜치: feature/seat-management. 커밋과 push 결과는 최종 보고와 아래 줄. `.agents/`·007 SQL 미포함·미변경
- 한 일: FT-BUG-024 정책 반영(가로 스크롤 접근 검사), `RaisePanel.tsx`·`CardArtwork.tsx` 삭제와 검증 이관(`betting-ui`·`game-ui`), `FoldRevealCard` 자체 공개 뒤집기 제거(프리뷰가 `PlayingCard` 사용), `RaiseControls` 게이지 장애물을 그려진 팟 기준으로, 프리뷰 2종 정리, 문서
- 테스트: testing.md "6-4 마무리 검증" 절. p2-browser 844×390만 알려진 제약으로 실패
- 자동 배포 확인(읽기 전용, 2026-12-02): GitHub Actions 두 워크플로는 `feature/**` 미대상이고 배포 단계 없음. Railway 운영 `@boardgame/server` 최근 배포 11-23 `main` `e230511`(브랜치 push가 배포를 만들지 않음). Cloudflare Pages `friends-table-staging`: 이 브랜치 push는 "Idle" 기록만 남고 빌드·게시 없음(해당 URL·브랜치 별칭 404), Production 최근 배포 1주 전 `deploy/web-staging`
- 검수 요청: `betPlacement` 내 영역 분할, `FoldRevealCard` 숨기기 경로(공개 경로 삭제 후), 이관된 레이즈 테스트의 범위
- 남은 프리뷰 전용 분기(보고만): GemFace v1, RaiseGauge 기본 모양, RaiseSheet panel·initial, ClassicCard 별칭, 턴 발광 basic·strong

### 2026-12-02 KST · Claude Code · 구현(6-4-6 인게임 최종 안정화)
- 브랜치/HEAD/dirty: feature/seat-management / `71c8ed8`(6-4-5 사용자 승인 로컬 커밋). 6-4-6 미커밋. push·배포 없음. `.agents/`·007 SQL 미변경
- 한 일:
  - 화면: `WinMark`(막대), `GameScreen`(리본 턴 문구 숨김, 칩 소진 한 줄, 결과 창 제거), `SideMenu`(참여 상태 줄 제거), `GameInformation`(승리 카드 5장 → 팟 상세), `ActionBar`+신규 `hooks/useCallNotice.ts`(최초 1회 5초), `PokerTable`(짧은 금액·좌석 터치 2px·베팅 글자 크기), `PlayerPanel`(공개 미니 카드 간격, 넓은 패널 글자), `design/components`(액션 라벨 여백), `HomeScreen`(2~10명)
  - 로직: `betPlacement`(내 영역 분할, `short` 단계, 글자 크기 인자), `participation`(칩 소진 문구), `gameInformation`·`handReview`(표시용 평가 보호), `browserStorage`(`table-call-notice`)
  - 삭제: `WinnerGlow.tsx`, `handPlayerStatus`, 결과 창, 미사용 스타일·import
  - 테스트·스크립트: `bet-placement`(팟 겹침, 320 예외 제거), `betting-ui`·`betting-e2e`(최초 1회), `table-seating`(패널 상태), `test-information-e2e`(팟 상세), `test-ingame-ux`(터치 가능 영역, 레이즈 중 팟, 확대 사진), `test-ingame-card-chip`(`--src`), `test-raise-ingame`(그려진 팟 기준, 6-4-5), `p2-fixture`(중복 카드 수정)
- 테스트: testing.md "2026-12-02 6-4-6" 절. p2-browser만 844×390에서 실패(FT-BUG-024, 신규 등록)
- 미검증: 실기기 전반, 네이티브 저장소의 최초 안내
- 검수 요청: `betPlacement` 내 영역 분할이 내 카드 상승·막대를 덮지 않는지, 짧은 금액이 접근성 이름에 전체 금액을 두는지, 좌석 터치 2px 안쪽이 네이티브에서 같은지
- 승인 대기: 6-4-6 커밋, FT-BUG-024 방향, RaisePanel·CardArtwork·카드 공개 프리뷰 정리(테스트 삭제 동반)

### 2026-12-02 KST · Claude Code · 구현(6-4-5: 터치 영역·중복 정리·버튼 반응·승리 상태·동작 줄이기)
- 브랜치/HEAD/dirty: feature/seat-management / `38bfe45`(사용자 승인 로컬 커밋, 6-4-3·6-4-4 묶음). 6-4-5는 미커밋. push·배포 없음. `.agents/`·007 SQL 미변경
- 한 일:
  - 메뉴·승인: `RebuyPanel`(승인 줄 제거, 상태·취소만), `SideMenu`(초대 제목 아이콘 자리 비움), `ApprovalPanel`(훅을 방장 확인 앞으로)
  - 버튼: 신규 `design/TableButton.tsx`와 `actionFinish` `neutral` 톤. `ApprovalButtons`·`RebuyForm`·`BuyInSheet`·`ParticipationBanner`·`GameScreen` 버튼 교체. `MetalIcon`·`components.tsx`·`tokens`에서 누를 때 이동 제거(`still` 삭제)
  - 승리 표시: 신규 `WinMark.tsx`, `gameInformation`의 `winningHighlight`. `PokerTable`(승리 표시, '★' 줄은 스크린리더 전용, `pot-pill`), `PlayerPanel`(승자 후광, 상태 글자 10px)
  - 동작 줄이기·터치: 신규 `hooks/useReducedMotion.ts`, `TableSeat`·인게임 모달 4곳, `GameInformation`(팟·5장 보기 터치 44px)
- 테스트: testing.md "2026-12-02 6-4-5" 절. 모바일 175/175, 신규 `test-ingame-ux.cjs` 105/105, E2E 회귀 통과(기존 FT-UI-025·FT-BUG-020만 실패). `test-raise-ingame.cjs`의 팟 가림 측정을 그려진 알약 기준으로 수정
- 미검증: 실기기, 네이티브에서 늘어난 팟 터치 영역, 스크린리더 승자 알림
- 검수 요청:
  - 승리 5장 계산(`fewestHole`의 동점 처리)
  - 사이드 팟에서 승자들이 다른 보드 카드를 쓰면 보드를 표시하지 않는 정책
  - 누를 때 이동 제거가 공통 컴포넌트라서 로비까지 바뀐 점
- 승인 대기: 6-4-5 커밋, FT-UI-018 저장 범위·시간, 남은 중복 문구 처리, Railway 재배포(6-4-4 서버 변경분)

### 2026-12-02 KST · Claude Code · 구현(6-4-4 마무리 FT-UI-027: 카드 공개 통일, 좌측 메뉴, 승인 버튼)
- 브랜치/HEAD/dirty: feature/seat-management / `f1c123a`. 미커밋. push·배포 없음. `.agents/`·007 SQL 미변경
- 한 일:
  - 카드 공개: `PokerTable`(공개 버튼·'모두에게 공개된 패' 줄·`onReveal` 제거), `GameScreen`·`App.tsx`·`useRoom`·`RoomClient`(`revealCards` 진입 경로 제거), 서버 `hand.ts` `revealCards` = 두 장 자발 공개(`revealed`에 넣지 않음)
  - 메뉴: `MetalIcon.tsx`(`MetalLabelButton still`), `SideMenu.tsx`(인게임 36px 버튼, 간격, `menu-section`)
  - 승인: 신규 `ApprovalButtons.tsx`(`useDecisionLock`), `ApprovalPanel`·`RebuyPanel` 적용, `actionFinish.ts`(`approve`·`decline` 톤), `GemSurface.tsx`(`dim`)
  - 테스트: `card-visibility.test.ts`(+2, 1건 정책 갱신), `reveal-source.test.ts`(구 체크포인트 모양 보정), `fold-reveal.test.cjs`(패배자·버튼 없음), `design-stubs.cjs`(`approvalButtons` 대역) + `rebuy-panel`·`seat-ux`·`table-seating` 연결, 신규 `scripts/test-menu-approval.cjs`, 픽스처 `ingame-card-chip-fixture.jsx ?approvals=1`, `game-e2e-fixture.jsx`(`onReveal` 제거)
  - 문서: AGENTS(중복 점검 원칙 한 단락), decisions(6-4-4 마무리·중복 점검 원칙), 체크리스트(1.4 7-1, FT-UI-027·028·029, FT-ANIM-019), 디자인 시스템, testing, 현황
- 테스트: testing.md "2026-12-02 6-4-4 마무리" 절. 전부 통과(ingame-card-chip 기존 2장, p2-browser "overlapping cards"는 기존 FT-BUG-020)
- 미검증: 실기기 메뉴·승인 버튼 터치감·색, 실서버 지연 중 처리 중 잠금, 로비 화면의 새 승인 버튼 캡처
- 검수 요청: `revealCards` 의미 변경(구 클라이언트 공개를 새 클라이언트가 숨길 수 있음)과 구 체크포인트 처리, `useDecisionLock`의 8초 해제, `MetalLabelButton still`이 인게임 메뉴에만 적용(헤더 버튼은 여전히 1px 이동)
- 승인 대기: 커밋, 배포, 중복 점검 결과의 권장안(보고서)

### 2026-12-01 KST · Claude Code · 구현(FT-UI-026 카드 공개·숨기기·재공개 완성, 서버 변경 포함)
- 브랜치/HEAD/dirty: feature/seat-management / `f1c123a`. 미커밋. push·배포 없음. `.agents/`·007 SQL 미변경
- 한 일:
  - 서버: `holdem/hand.ts`(`visible`·`shown` 분리, `forced`, `canHideCard`, `setShownCards`, `viewFor(history)`, 체크포인트 `visible`·구 체크포인트 호환, 복기는 이력 기준), `lobby.ts`(`setShownCards` 파싱·처리, 초당 12회 `showRatePerSecond`, `cardVisibility: true`), `packages/shared/src/index.ts`(메시지·표시·거절 타입)
  - 클라이언트: `RoomClient`·`useRoom`·`App.tsx`·`GameScreen`(전송 연결), `social.ts`(`chosenOpen`·`forcedPublic`·`cardVisibilitySupported`), `useShowReservations`(정산 한 이벤트, `tap`·`canTap`, 대기 의도), `PokerTable`(공개 카드 터치 = 숨기기, 좌석 `flipBack`), `FoldRevealCard`(숨길 때 앞면→뒷면 회전), `showReserve`(`cardsToSend` 제거)
  - 효과음: `soundEvents`(400ms 묶음 제거, 공개 상태 변화 revision당 1회), `soundCatalog`(`cardShow` → `flip` 레인), `audioScheduler`(`flip` 레인 최신 우선)
  - 테스트: 신규 `apps/server/test/card-visibility.test.ts`(8), `audioScheduler.test.ts` +1, `soundEvents.test.ts` FT-UI-026 재작성, `fold-reveal.test.cjs` 갱신(3), `game-ui` 스텁, `game-e2e-fixture.jsx`에 `setShownCards` 연결(빠뜨리면 정산 전송이 사라짐), social E2E 숨기기·재공개·회전
  - 문서: decisions(완성 결정, 이전 결정 3항목 대체 표시), 디자인 시스템, 체크리스트(FT-UI-026 갱신, FT-ANIM-018 신규), testing, 현황
- 테스트: testing.md "FT-UI-026 카드 공개·숨기기·재공개 완성" 절. 전부 통과(ingame-card-chip은 기존 잔여 2장 동일)
- 미검증: 실기기 터치·Reduce Motion·SecureStore, 효과음 청취(재시작·겹침 없음은 단위 테스트만), 테스트 서버 배포
- 검수 요청: `setShownCards`의 권한(소켓 회원만)·중복·순서·rate, `isRevealed(history)` 복기 경로가 숨긴 카드를 유지하는지, 구 체크포인트 복원, `useShowReservations`의 대기 의도(`pending`)가 거절 시 남는 경우(다음 터치에서 정리됨), 쇼다운에서 진 사람이 `revealCards`로 공개한 카드는 클라이언트가 골드로 그리지만 서버가 숨김을 거절하는 점
- 승인 대기: 커밋, 테스트 서버·운영 배포(서버 변경 포함)

### 2026-12-01 KST · Claude Code · 구현(FT-UI-026 폴드·카드 공개 게임 적용)
- 브랜치/HEAD/dirty: feature/seat-management / `f1c123a`. 미커밋. push·배포 없음. 서버 코드·`.agents/`·007 SQL 미변경
- 한 일:
  - `FoldRevealCard.tsx`(게임용으로 전환: 자식 `PlayingCard`, 골드 3/2px·후광 두 줄·그림자, 공개 순간 반짝임), `PokerTable.tsx`(좌석 폴드 회색 뒷면, 내 카드 예약 토글·공개, 쇼다운 카드는 live), `PlayerPanel.tsx`(`dimCards`)
  - 신규 `services/showReserve.ts`·`hooks/useShowReservations.ts`(기기 저장 `table-show-reserve`, 플래그만, 정산 시 `showCard` 1회), `browserStorage.ts` 검증 추가, `GameScreen.tsx` 연결
  - 효과음: `soundCatalog` `cardShow`, `useGameAudio`(마지막 플레이어로 추가), `soundEvents`(공개 1회, 400ms 묶음)
  - 테스트: 신규 `fold-reveal.test.cjs`, `soundEvents.test.ts` +1, social E2E 예약·새로고침 단계, 프리뷰 취소·묶음·골드 검사. `sound-settings`·`audio-hook` 기대값 15→16
  - 문서: decisions(최종 정책·숨기기 서버 미지원), 디자인 시스템(게임 적용 절 + 숨기기 서버 변경안), 체크리스트(FT-UI-026 IMPLEMENTED, FT-ANIM-017 신규), testing, 현황
- 테스트: testing.md 해당 절. 전부 통과
- 미검증: 실기기 터치·SecureStore·Android 후광, 효과음 청취, 다른 기기 재접속(범위 밖)
- 검수 요청: `useShowReservations`의 정산 전송 effect(매 렌더 실행, `sent` 집합으로 1회 보장), `soundEvents` 400ms 묶음이 빠른 연속 수동 공개를 1회로 합칠 수 있는 점, 폴드 좌석에 뒷면을 새로 그리는 것의 10인 성능(capacity 26/26은 통과)
- 승인 대기: 숨기기·재공개 서버 변경, 커밋

### 2026-12-01 KST · Claude Code · 구현(6-4-3·6-4-4 게임 적용, FT-BUG-023, FT-UI-026 프리뷰)
- 브랜치/HEAD/dirty: feature/seat-management / `f1c123a`. 미커밋. push·배포 없음. `.agents/`·007 SQL 미변경
- 한 일:
  - 게임: `ActionBar.tsx`(GemSurface, 바 확정 모드), 신규 `RaiseControls.tsx`(바+패널+게이지 레이어, 게이지 길이 측정, 키보드 위 이동), `RaiseSheet.tsx`("보유 N"), `GameScreen.tsx`(모달 레이즈 제거, 하단 68px 고정, 부가 문구 레이어, 결과 창 원형 X), `PokerTable.tsx`(FT-BUG-023)
  - 프리뷰: 신규 `FoldRevealCard.tsx`, `card-reveal-preview-fixture.jsx`, `scripts/test-card-reveal-preview.cjs`
  - 검사: 신규 `scripts/test-raise-ingame.cjs`, `ingame-card-chip-fixture.jsx`에 `scenario=raise`·`setMine` 추가, `design-stubs.cjs`(actionFinish·GemSurface)
  - 테스트 갱신(승인된 동작 변경): `game-ui.test.cjs` 레이즈 4건, betting·game·input E2E, capture-ingame 닫기 선택자
  - 문서: decisions(최종 승인, 테이블 절대 고정, 안내 문구 제거, 카드 공개 요구·서버 조사), 디자인 시스템, 체크리스트(FT-UI-026 신규), testing, 현황
- 테스트: 위 testing 절 참조. 전부 통과. 서버 테스트는 서버 무변경이라 미실행
- 미검증: 실기기 키보드·IME, 네이티브 게이지 길이(160 고정), 가로 휴대폰 실기기, 카드 공개의 실제 게임 결합
- 검수 요청: `RaiseControls`의 visualViewport 기반 위치 계산과 가로(grid) 배치, 하단 고정으로 관전자·경기 종료 화면의 테이블 높이가 바뀐 점(기존보다 커지거나 작아질 수 있음), `PokerTable` 고정 줄 칸으로 내 영역이 최대 17px 위로 올라간 점, E2E 기대값 변경의 타당성
- 승인 대기: 사용자 화면 확인, 카드 공개 결정 2건, 커밋

### 2026-12-01 KST · Claude Code · 구현(6-4-3·6-4-4 독립 프리뷰 보완)
- 브랜치/HEAD/dirty: feature/seat-management / `f1c123a`. 미커밋. push·배포 없음. `.agents/`·007 SQL·레퍼런스 PNG 미변경
- 한 일:
  - 신규: `test/browser/raise-table-preview-fixture.jsx`(실제 `PokerTable` 고정 크기 + 오버레이, `window.__geom()`), `test/browser/raise-preview-parts.jsx`(GemBar 공용)
  - 변경(미추적 프리뷰 파일): `RaiseSheet.tsx`(`gaugeOutside`·`oneRow`·`onFocusChange`, 입력란 [완료], A 모드 Enter = 키보드 닫기), `RaiseGaugeMetal.tsx`(`RaiseGaugeDock`), `GemSurface.tsx`(광택 v2 기본, v1 비교용), `actionFinish.ts`(`GEM_BODY_STOPS_V2`·`GEM_FINISH`·`gaugeDock`), 컴포넌트 프리뷰(옛 dock/float 모의 제거, 광택 전후 절), 검사 스크립트 재작성, 단위 테스트 +2
  - 게임 화면·`PokerTable`·`RaisePanel`·`RaiseGauge`·서버·프로토콜·베팅 계산 무변경
- 테스트: 프리뷰 130/130, 모바일 단위 165/165, 모바일 타입 0. betting 등 E2E는 게임 코드 무변경이라 미실행
- 미검증: 실기기 키보드·IME·visualViewport(키보드는 가정 레이어), 실제 GameScreen 결합
- 검수 요청: `gaugeDock` 장애물 목록(좌석 카드 줄 포함 여부), A 모드 Enter 동작 변경, 광택 대비 측정 방식(텍스트 숨김 스크린샷 최저 대비)
- 승인 대기: 결정 5건(보완 절), FT-BUG-023 수정 시점, 이후 게임 적용·커밋

### 2026-12-01 KST · Claude Code · 구현(6-4-3 FT-UI-017 · 6-4-4 FT-UI-023 독립 프리뷰)
- 브랜치/HEAD/dirty: feature/seat-management / `f1c123a`. 미커밋. push·배포 없음. `.agents/`·007 SQL 미변경. 레퍼런스 `docs/design/references/raise-panel-prototype.png`는 미추적으로 보존
- 한 일:
  - 신규: `src/design/actionFinish.ts`, `src/design/GemSurface.tsx`, `src/components/RaiseSheet.tsx`, `src/components/RaiseGaugeMetal.tsx`, `test/browser/raise-panel-preview-fixture.jsx`, `scripts/test-raise-panel-preview.cjs`, `test/action-finish.test.cjs`
  - 변경: `RaiseGauge.tsx`에 선택 속성 `look`(그림 교체)만 추가. 미지정 시 기존 DOM과 같다
  - 게임 화면, 서버, 프로토콜, 베팅 계산은 무변경
- 테스트: 프리뷰 154/154, 모바일 단위 163/163, 모바일 타입 0, betting E2E 30/30. 서버·shared 타입 검사와 다른 E2E는 돌리지 않았다(해당 코드 무변경)
- 미검증: 실기기, 실제 화면 키보드·IME, 실제 GameScreen 결합
- 승인 대기: 디자인 승인, 결정 7건(디자인 시스템 6-4-3 절), 이후 게임 적용·커밋

### 2026-12-01 KST · Claude Code · 구현(6-4-2 FT-UI-012 인게임 적용)
- 브랜치/HEAD/dirty: feature/seat-management / `8991de5`. 미커밋(프리뷰 파일 포함). push·배포 없음. `.agents/`·007 SQL 미변경
- 한 일: `metal` 선택 속성(SideMenu·TableChat·HandReview·RoomRecords·SoundSettings), `GameScreen` 헤더·리본(`NARROW_HEADER = 400`), `MetalIcon`의 `badgeTestID`. 테스트: `design-stubs.cjs`에 실제 MetalIcon, `table-seating`·`social-ui` 금속 모드 동등성 테스트, `game-ui`·`sound-settings` import 맵, `ingame-card-chip-fixture.jsx`의 `?chat=1`, 신규 `scripts/test-ingame-icons.cjs`. 문서: 체크리스트(FT-UI-012·023·014), 디자인 시스템, testing, PROJECT_STATUS, 이 기록
- 테스트: 타입 0, 모바일 159/159, 아이콘 프리뷰 46/46, 인게임 아이콘 115/115, 카드·칩 126장 중 2장(기존), 실서버 캡처 43장 문제 0, E2E 8종 통과, p2-browser 기존 FT-BUG-020
- 미검증: iOS/Android 실기기, PWA 설치, 스크린리더
- 검수 요청: 대기실이 이전 모습인지(`metal` 미전달), 이름 변경 2건("나가기 ↗"→"나가기", 결과 창 "닫기 ✕"→"닫기"), 좁은 화면 기준 400px
- 승인 대기: 커밋(이번 프리뷰+적용 묶음), 이후 6-4-3

### 2026-11-30 KST · Claude Code · 구현(6-4-2 FT-UI-012 독립 프리뷰)
- 브랜치/HEAD/dirty: feature/seat-management / `8991de5`. 미커밋. push·배포 없음. `.agents/`·007 SQL은 건드리지 않음
- 한 일 (신규 파일만, 기존 게임 코드 무변경): `apps/mobile/src/design/functionIcons.ts`, `apps/mobile/src/design/MetalIcon.tsx`, `apps/mobile/test/browser/icon-preview-fixture.jsx`, `scripts/test-icon-preview.cjs`, `apps/mobile/test/function-icons.test.cjs`. 레퍼런스 PNG 보존. 문서: 체크리스트 FT-UI-012·6-4-2, 디자인 시스템 6-4-2 절, 이 기록
- 테스트: `npm.cmd run typecheck` 0, 모바일 `node --test test/*.test.cjs` 157/157, `node scripts/test-icon-preview.cjs` 46/46
- 미실행·미검증: 실기기(iOS/Android), 서버·E2E(게임 코드 무변경이라 생략), 레퍼런스와의 픽셀 비교(눈으로 비교만)
- 검수 요청: 심볼이 프레임 위에 그려지는지(웹에서 절대 위치 프레임이 심볼을 가렸던 문제를 View 감싸기로 고침), 320px 헤더 공간, 네이티브 RadialGradient 표현
- 승인 대기: 디자인 승인, 결정 5건(디자인 시스템 문서 6-4-2 절), 이후 게임 적용·커밋

### 2026-11-30 KST · Claude Code · 마감(6-4-1 FT-UI-022 묶음 커밋)
- 브랜치/HEAD: feature/seat-management, 부모 `72eab3d` 위 로컬 커밋 1개. push·배포 없음
- 사용자 결정: 묶음 승인, 베팅 배치 알고리즘 채택(모두 펠트 안, 칩 축소·금액만 허용). 320px·9~10인 겹침은 알려진 미해결로 FT-UI-025에 유지하고 6-4-6 또는 7단계에서 해결한다. FT-BUG-022는 로컬 검증 완료로 처리한다. 실기기·PWA는 FT-TEST-013으로 넘긴다.
- 문서: 체크리스트(상태·FT-TEST-013 이관 항목·작업 이력), `docs/decisions.md` 6-4-1 마감 절, 디자인 시스템, `PROJECT_STATUS.md`, 이 기록
- 테스트: 마감 단계에서는 전체 회귀를 다시 돌리지 않았다. 최종 코드 기준 실행 결과는 바로 아래 "베팅 배치 재설계" 기록과 같다.
- 남은 일:
  - 6-4-2~6-4-6
  - FT-UI-025 잔여, FT-UI-024 서버 필드 구현
  - FT-BUG-019·020·021
  - 9단계 실기기(FT-TEST-013)

### 2026-11-30 KST · Claude Code · 베팅 배치 재설계(FT-UI-022 커밋 전, FT-UI-025 앞당김)
- 브랜치/HEAD/dirty: feature/seat-management / `72eab3d`. 미커밋. push·배포 없음
- 문제와 원인: 실제 화면에서 일부 베팅 칩이 테이블 밖에 놓였다. 기존 배치가 펠트 경계를 모른 채 4방향 후보 중 화면 안이면 고르는 방식이었고, 폭도 84px 추정치였다. 변경 전 극단 상황 검사에서 126장 중 54장에 문제가 있었다.
- 한 일:
  - `design/tableSkins.ts`: `felt` 볼록 다각형(이미지 초록 픽셀 측정, 레일 안쪽 10px)을 추가했다.
  - 신규 `services/betPlacement.ts`: 격자 탐색으로 펠트 안, 자기 좌석에서 보드 방향, 실제 크기 충돌 검사, 패널 상자 기준 소유 판정, 4단계 크기 축소(금액 글자 유지), 순서 3가지 중 최선, 최선 노력 대체 위치, 결과 캐시를 넣었다.
  - `PokerTable.tsx`: `TableBets`가 모든 베팅을 테이블 좌표에 그린다(`data-bet-variant`, Felt 이미지 `table-art`).
  - `tableStage.ts`: pod 타입에 `overhang`·`card`(선택)를 추가했다.
  - 테스트:
    - 신규 `bet-placement.test.cjs`와 `scripts/felt-check.cjs`.
    - 두 인게임 검사에 펠트 검사를 추가했다.
    - `design-stubs.cjs`에 실제 `betPlacement`를 추가했다.
    - `table-seating.test.cjs`의 팟 기여 검사를 테이블 베팅 층 기준으로 바꿨다(같은 금액·같은 정보).
- 검증:
  - 극단 상황 126장 중 문제 2장(320px·9~10인 아래 모서리), 펠트 밖 0.
  - 실서버 43장 문제 0.
  - 모바일 153/153, 타입 0, E2E game·seat·betting·capacity·table-ux·information·social 통과, 패널 동작 13/13.
- 유지: FT-BUG-022 성능 최적화, 게임 로직·서버·금액 계산 무변경
- 남은 예외: 320px·9~10인 아래 모서리 좌석은 빈 자리가 없다(펠트 안 최선 노력 배치).
- 미검증: 실기기, 칩 이동 애니메이션(기존에 없음, 8단계)
- 승인 대기: FT-UI-022 묶음 커밋

### 2026-11-30 KST · Claude Code · 성능 보완(FT-BUG-022, FT-UI-022 커밋 전)
- 브랜치/HEAD/dirty: feature/seat-management / `72eab3d`. 미커밋. push·배포 없음
- 원인 분석:
  - 최대 인원 E2E는 21개 페이지가 한 Chrome에서 돈다. 부드러운 CSS 애니메이션은 페이지마다 매 화면 갱신마다 새 프레임을 합성하게 만든다.
  - 부하 측정(신규 `scripts/test-player-panel-load.cjs`)에서 Chrome CPU는 1.57코어(정적 0.04)였다. 턴 표시 지연 자체는 6~11ms로 작았다. 실패 시점에는 화면이 비활성 "폴드 예약"에 머물렀다.
- 조치(`PlayerPanel.tsx`):
  - 웹 호흡·회전을 단계형 타이밍으로 바꿨다(`GLOW_STEPS` 10/48). CPU가 0.26코어로 줄었다.
  - `usePageVisible`(웹 `document.visibilityState`, 네이티브 `AppState`)로 화면이 숨겨지면 장식용 움직임만 멈춘다.
  - 디자인 값(색·크기·글로우 3겹·그림자·세기)은 바꾸지 않았다. `design-stubs.cjs`에 `useSyncExternalStore`·`AppState` 스텁을 추가했다.
- 지키지 않은 우회: 테스트 조건 변경, 동작 줄이기 강제, 테스트 환경을 저사양으로 판정하는 처리는 하지 않았다.
- 검증(Windows Node 24.19.0):
  - `test-capacity-e2e.cjs` 6회 연속 6/6 통과(테스트 무수정). 이전에는 약 50% 통과였다.
  - `test-player-panel-game.cjs` 13/13: 숨김·복귀 시 움직임 정지·재개, 숨긴 동안에도 턴·타이머가 서버 상태를 따름, 복귀 후 현재 액터에게만 발광.
  - 패널 프리뷰 88/88, 모바일 단위 148/148, 타입 0. 전체 회귀는 지시대로 반복하지 않았다.
- 기타:
  - 극단 상황 베팅 겹침은 FT-UI-025(6-4-6)로 등록했고, 레이아웃은 추가로 바꾸지 않았다.
  - 같은 테이블의 같은 동물 아바타는 허용한다(사용자 결정).
- 미검증: 실기기에서 단계형 움직임의 체감, 설치형 PWA 백그라운드 전환, 저사양 Android
- 승인 대기: FT-UI-022(+FT-BUG-022) 커밋

### 2026-11-30 KST · Claude Code · 구현(FT-UI-022 실제 게임 적용)
- 브랜치/HEAD/dirty: feature/seat-management / `72eab3d`. 미커밋. `.agents/`·007 SQL 미접촉. push·배포 없음
- 한 일:
  - 앱:
    - `PokerTable.tsx`: 좌석·내 패널·대기 내 자리를 `PlayerPanel`로 바꿨다. "팟 기여"는 베팅 자리로 옮겼고, `stageLayout`에 `panelMetrics`·`heroMetrics`를 넘기며, 반응 기준점을 아바타로 했다.
    - `TableSeat.tsx`: 선택 속성 `panel`을 추가했다.
    - `tableStage.ts`: 선택 인자 `heroOf`를 추가했다.
    - `PlayerPanel.tsx`: `renderCard`, `decorative`, `turn-timer` 연결점, 웹 CSS keyframes, 공유 호흡 루프를 넣었다.
    - `playerPanel.ts`: `panelStateFor`, 퇴장 표기, 연결 상태 글자를 추가했다.
  - 테스트:
    - `design-stubs.cjs`에 실제 패널을 넣었다.
    - `table-seating.test.cjs`의 퇴장 좌석 검사를 새 표시로 바꿨다. 같은 정보(퇴장·폴드, 팟 기여, 연결 표식, 턴 타이머)를 확인한다.
    - `player-panel.test.cjs`에 테스트를 추가했다.
    - 신규 `scripts/test-player-panel-game.cjs`. 인게임 fixture에는 `setActor`를 넣었다.
    - 두 인게임 검사 스크립트가 패널을 부분 단위로 잰다.
  - 문서: 체크리스트(FT-UI-022·016·008·024, FT-BUG-022), `decisions.md`, 디자인 시스템 6-4-1 게임 적용 절, `testing.md`, 이 기록
- 실행한 테스트(Windows Node 24.19.0, 로그 `.qa-web/verify-ui022/`·`r2`·`r3`): 타입 0(3 workspace), 서버 416/416, 모바일 148/148, 웹 export·릴리스·Pages 통과, 패널 프리뷰 88/88, 패널 게임 동작 9/9, 실서버 인게임 캡처 43장 레이아웃 문제 0, E2E input·game·seat·betting·table-ux·information 25·social 42·review-focus·카드칩 프리뷰 통과
- 실패와 비교:
  - design-system(FT-BUG-019)과 p2(FT-BUG-020)는 변경 전과 같다.
  - capacity E2E는 간헐 실패한다(FT-BUG-022). HEAD 3/3, 정적 발광 3/3, 호흡만 2/3, 채택안 약 50% 통과다.
  - 극단 상황 베팅 4장: 320·10인(임시 허용), 320·9인, 360·7인.
- 비교를 위해 HEAD 소스로 잠시 바꿔 실행한 뒤 같은 파일로 되돌렸다(바이트 비교 확인). 정적 발광 실험과 회전 제거 실험도 같은 방식으로 되돌렸다.
- 미검증: iOS/Android 실기기(네온, native driver 호흡·회전, SVG 아바타 성능), 설치형 PWA, 저사양 실기기, 실제 다인원 실플레이
- 승인 대기: 결과 검토 후 커밋, FT-BUG-022 처리 방식, 극단 상황 베팅 겹침 처리, FT-UI-024 착수

### 2026-11-30 KST · Claude Code · 결정 반영(6-4-1 FT-UI-022, 게임 미적용)
- 브랜치/HEAD/dirty: feature/seat-management / `72eab3d`. 미커밋. push·배포 없음
- 사용자 결정 5건 반영:
  - 턴 강조는 강화 + 애니메이션이 기본이며, 동작 줄이기·저사양에서는 정적 강화(`resolveGlow`·`lowPowerHint`).
  - 줄임 표기는 공간이 부족할 때만 쓰고 1M·12.5M·123.5M 형식이다.
  - 마지막 액션은 FT-UI-024로 분리했다(조사 결과: 진행 중인 핸드에는 좌석별 값이 없고, 복기 기록은 끝난 핸드만 열림).
  - 320px·10인 베팅 예외를 임시 허용했다(FT-UI-008·6-4-6 재검토).
  - 아바타는 코드 SVG를 유지한다.
- 변경 파일: `services/playerPanel.ts`, `components/PlayerPanel.tsx`, 프리뷰 fixture·검사 스크립트·`test/player-panel.test.cjs`. 문서는 체크리스트(FT-UI-022 결정, FT-UI-024 신규, FT-UI-008 이력, 로드맵 6-4-6), `docs/decisions.md` 6-4-1 절, 디자인 시스템 6-4-1 결정 반영 절, 이 기록
- 실행한 테스트(Windows Node 24.19.0): 타입 0, 모바일 단위 146/146, `test-player-panel-preview.cjs` 88/88(KNOWN 1건은 임시 허용)
- 미검증: 실기기 발광·애니메이션 부하, 네이티브 저사양 판단(신호 없음)
- 승인 대기: 6-4-1 커밋, 게임 적용 시점, FT-UI-024 데이터 출처(A 서버 추가 필드 / B 클라이언트 추정 / C 표시 안 함)

### 2026-11-30 KST · Claude Code · 구현(6-4-1 FT-UI-022 2차: 현재 턴 발광 강화 시안, 게임 미적용)
- 브랜치/HEAD/dirty: feature/seat-management / `72eab3d`. 미커밋. push·배포 없음
- 한 일: `services/playerPanel.ts`에 `GlowStyle`·`turnGlow`·`haloLayers` 추가. `PlayerPanel.tsx`에 `glow` 속성(basic/strong/animated)을 추가해 코어 테두리, 소프트 글로우 3겹, 웹·iOS 그림자를 넣었다. 애니메이션은 투명도 호흡과 아바타 테두리 빛 회전이며 동작 줄이기 시 정지한다. 프리뷰에 "현재 턴 강조 비교" 섹션과 테이블 발광 전환을 추가했고, 검사 스크립트와 단위 테스트(`turnGlow`)도 추가했다. 디자인 시스템 6-4-1 2차 절, 체크리스트 FT-UI-022 이력을 남겼다
- 실행한 테스트(Windows Node 24.19.0): 타입 0, 모바일 단위 145/145, `test-player-panel-preview.cjs` 86/86(알려진 1건은 이전과 같음)
- 미검증: 실기기 발광 표현(Android는 그림자가 없음), 저사양 기기 애니메이션 부하
- 승인 대기: 기존 / 강화 / 강화+애니메이션 중 선택, 1차 보고의 결정 사항, 이후 커밋

### 2026-11-30 KST · Claude Code · 구현(6-4-1 FT-UI-022 플레이어 패널 프리뷰, 게임 미적용)
- 브랜치/HEAD/dirty: feature/seat-management / `72eab3d`(원격과 동일, 백업 push). 미커밋. `.agents/`·007 SQL 미접촉. 추가 push·배포 없음
- 백업 push 전 확인: `.github/workflows`의 두 워크플로는 `main`·`codex/**` 등만 대상이고 배포 단계가 없다. Railway 운영은 `main` 연결·자동 배포 꺼짐(2026-11-26 직접 확인), Cloudflare Pages는 Production 자동 배포 꺼짐·Preview None(사용자 변경, AI 대시보드 직접 확인은 못 함). fast-forward 확인 후 일반 push
- 한 일: 신규 `services/playerPanel.ts`·`components/AnimalAvatar.tsx`·`components/PlayerPanel.tsx`, `tableStage.ts`에 선택 인자 `podOf`·`pod.offset`과 프리뷰 경로 전용 대체 위치 규칙 추가(생략 시 게임 동일). 프리뷰 fixture·검사 스크립트·단위 테스트. 레퍼런스 `docs/design/references/player-panel-prototype.png` 보존(미추적). 문서: 체크리스트(6-4 세부 단계, FT-UI-022·023·FT-BUG-021, FT-UI-004·016 이력), 디자인 시스템 6-4-1 절, 이 기록
- 실행한 테스트(Windows Node 24.19.0): 타입 0(3 workspace), 모바일 단위 144/144, `test-player-panel-preview.cjs` 79/79(알려진 1건: 320px·10인 베팅이 카드 뒷면에 약 6px), `test-ingame-card-chip.cjs` 이전과 같음(게임 배치 무변경 확인). 전체 E2E는 지시대로 재실행하지 않음
- 미검증: 실기기·PWA, 네이티브의 네온(Android는 그림자 없이 두 겹 테두리만), SVG 아바타 렌더 성능, 실제 게임 연결(`handPlayerStatus` → `PanelState` 변환)
- 작업 중 사고: 셸 역따옴표 문제로 검사 스크립트에 깨진 코드가 한 번 들어갔고, 곧바로 찾아 지웠다(원격 영향 없음)
- 승인 대기: 패널 디자인 승인, 줄임 표기·마지막 액션 표시·320px·10인 허용 여부·동물 일러스트 에셋 결정, 이후 커밋

### 2026-11-30 KST · Claude Code · 마감(FT-UI-021 독립 검증 기록 + 분리 커밋)
- 브랜치/HEAD: feature/seat-management, 부모 `4091fff` 위에 로컬 커밋 2개(계획 문서 → 카드·칩). push·배포 없음
- Codex 독립 검증(사용자 전달): 신규 치명적 문제 없음, 카드 적용 누락·칩 금액 오류 없음, 서버·프로토콜·게임 로직 변경 없음, 타입 0, 모바일 138/138, 극단 상황 126장 중 기존 겹침 1장(320×568 6인 사이드팟, 종료 코드 1), 기능 5/5. 사용량 제한으로 나머지 E2E와 전체 스크린샷 검토는 생략
- 한 일: 체크리스트(FT-UI-021 VERIFIED·로컬 범위, FT-UI-016에 320px 사이드팟 겹침 등록, 작업 이력), `docs/testing.md`, 이 문서, `docs/PROJECT_STATUS.md` 갱신. 추가 기능·디자인 변경과 전체 회귀 재실행은 하지 않음(지시)
- 커밋 분리: 첫 커밋에는 계획 문서 변경만 넣었다(`docs/decisions.md`의 UI/UX Pro Max 정책 절, 체크리스트의 FT-UI-010·011 누락 행 보완, 6-4·6-5 항목, 로드맵, FT-UI-006/007/FT-ANIM-011 이력, 계획 작업 이력, 이 문서의 계획 기록). 나머지는 둘째 커밋에 넣었다
- 유지: FT-BUG-019·FT-BUG-020은 기존 결함(BACKLOG)
- 미검증: iOS/Android 실기기, 설치형 PWA, 저사양 기기, 실제 다인원 실플레이 → 9단계 FT-TEST-013
- 승인 대기: 6-4 착수, push(별도 승인)

### 2026-11-30 KST · Claude Code · 구현(FT-UI-021 4차: 카드·칩 실제 게임 적용)
- 브랜치/HEAD/dirty: feature/seat-management / `4091fff`. 미커밋. `.agents/`와 007 SQL은 미접촉. push·배포 없음
- 한 일 (FT-UI-021 묶음 전체):
  - 앱: 신규 `components/ClassicCard.tsx`·`PokerChip.tsx`·`services/chipStack.ts`. `PokerCards.tsx`(기본 아트를 클래식 카드로, 선택 prop `Artwork`), `RiverSqueeze.tsx`(클래식 카드 그림), `PokerTable.tsx`(BetPill: 미니 ChipStack + 기존 금액 문구, 베팅 testID `seat-bet`·`hero-bet`), `services/tableStage.ts`(`BET_PILL` 84×20, 내 영역·다른 좌석·먼저 놓인 알약·화면 밖 회피, `betAlign`)
  - 테스트: 신규 `test/card-chip.test.cjs`·`test/table-stage-bets.test.cjs`. 기존 VM 스텁 4개(`card-animation`·`game-ui`·`social-ui`·`table-seating`)에는 신규 import 스텁만 추가(검사 항목 무변경). `test/browser/card-chip-preview-fixture.jsx`·`ingame-card-chip-fixture.jsx`, `scripts/test-card-chip-preview.cjs`·`test-ingame-card-chip.cjs`
  - 문서: 체크리스트 FT-UI-021·FT-BUG-019·FT-BUG-020, `docs/decisions.md` 6-3-2 절, 디자인 시스템 문서 6-3-2 4차 절, `docs/testing.md`, 이 기록
- 실행한 테스트(Windows Node 24.19.0, 로그 `.qa-web/verify-ui021/`): 타입 0, 서버 416/416, 모바일 138/138, 웹 export·릴리스·Pages 통과. E2E input·game·seat 통과, betting 30, capacity 26, table-ux 43, information 25, social 42, review-focus 통과, 카드칩 프리뷰 62/62. 실서버 인게임 캡처 43장 문제 0. 인게임 엣지 126장 중 문제 1장(변경 전 25장, 남은 1장은 변경 전부터 있던 것)
- 실패(기존 결함, HEAD 소스로 재현): `test-design-system` 320px 라벨(FT-BUG-019), `test-p2-browser` 쇼다운 미니 카드 겹침 판정(FT-BUG-020)
- 미검증: iOS/Android 실기기(SVG 카드 서체·칩 렌더 성능), 설치형 PWA, 저사양 기기 프레임, 실제 다인원 실플레이. 실서버 캡처의 변경 전 이미지는 만들지 않았다(변경 전후 비교는 합성 상태 하네스로 함)
- 작업 중 사고: 문서 기록 명령에서 셸 역따옴표가 명령으로 해석돼 로컬 검사 3개(프리뷰·엣지·실서버 캡처)가 한 번 더 실행됐다. 원격 변경은 없었고, 깨진 문서 문구는 바로 고쳤다
- 검수 요청: `stageLayout` 베팅 위치 선택 순서와 `BET_PILL.w` 추정치(1,000,000 같은 긴 금액은 실측 검사로 확인), RiverSqueeze 카드 모양
- 승인 대기: 결과 검토 후 커밋(계획 문서 묶음과 FT-UI-021 묶음을 나눠 커밋하는 것을 권장)

### 2026-11-30 KST · Claude Code · 구현(FT-UI-021 3차: 채택 앞면 지정 + 뒷면 단순화, 게임 미적용)
- 브랜치/HEAD/dirty: feature/seat-management / `4091fff`. 미커밋. `.agents/`와 007 SQL은 미접촉. push·배포 없음
- 한 일: `ClassicCard.tsx`의 `ClassicCardArtwork`가 채택 앞면 `faceAdopted`(= `faceTunedBold`)를 쓰도록 바꿨다. 1차 앞면은 비교용 `ClassicCardArtworkRound1`로 남겼다. 뒷면은 아이보리 테두리와 네이비 바탕만 남기고 패턴·메달리온을 없앴다. 프리뷰 fixture와 검사 스크립트, `card-chip.test.cjs`를 이에 맞게 갱신했다. 칩은 무변경
- 실행한 테스트: 프리뷰 62/62, 모바일 단위 136/136, 타입 0. 게임 코드는 바꾸지 않아 게임 E2E는 다시 돌리지 않음
- 미검증: 실기기·PWA
- 승인 대기: 게임 적용(`stageLayout` 칩 회피 상자 조정 포함), 커밋

### 2026-11-30 KST · Claude Code · 구현(FT-UI-021 2차: 카드 미세 조정 + 6·10인 테이블 프리뷰, 게임 미적용)
- 브랜치/HEAD/dirty: feature/seat-management / `4091fff`. 미커밋. `.agents/`와 007 SQL은 미접촉. push·배포 없음
- 한 일: `ClassicCard.tsx`에 `ClassicFaceSpec`·`faceRound1`/`faceTuned`/`faceTunedBold`, `classicCardArtwork(spec)`, `ClassicCardArtworkTuned`/`TunedBold`를 추가했다(`ClassicCardArtwork`는 1차 그대로). 프리뷰 fixture에 조정 비교 섹션과 실제 테이블 이미지·`stageLayout` 기반 6인·10인 정적 테이블(카드 변형 전환 포함)을 추가했다. 검증 스크립트에 테이블 검사와 캡처를, `card-chip.test.cjs`에 조정 사양 테스트를 추가했다. 칩은 무변경이며 1·5·25 액면은 승인됐다
- 실행한 테스트: 프리뷰 61/61, 모바일 단위 136/136, 타입 0. 게임 코드(`PokerTable`·`PokerCards` 등)는 이번에 바꾸지 않아 게임 E2E는 다시 돌리지 않음
- 미검증: 실기기·PWA. 게임 적용 시 `stageLayout` 칩 회피 상자(58×18)와 신규 베팅 알약(높이 22)의 차이를 반영해야 함
- 승인 대기: 굵기 시안 선택(조정 / 조정+굵게), 게임 적용, 커밋

### 2026-11-30 KST · Claude Code · 구현(FT-UI-021 카드·칩 프리뷰, 게임 미적용)
- 브랜치/HEAD/dirty: feature/seat-management / `4091fff`. 미커밋. `.agents/`와 007 SQL은 보존하고 손대지 않음. push·배포 없음
- 한 일: 신규 `apps/mobile/src/components/ClassicCard.tsx`·`PokerChip.tsx`, `src/services/chipStack.ts`, `test/browser/card-chip-preview-fixture.jsx`, `test/card-chip.test.cjs`, `scripts/test-card-chip-preview.cjs`. `PokerCards.tsx`에 선택 prop `Artwork` 추가(기본값은 기존 아트라 게임 동작 무변경). 문서: 체크리스트 FT-UI-021·FT-BUG-019, 디자인 시스템 문서 6-3-2 절
- 실행한 테스트: Windows Node 24.19.0 — 타입 검사 0, 모바일 단위 135/135, 프리뷰 19/19(360/390/430/1440), information 25, social 42, review-focus 통과
- 실패: `test-design-system.cjs`의 "320: action labels stay on one line"이 2회 실패. 입력 파일을 바꾸지 않았으므로 기존 결함으로 보고 FT-BUG-019로 등록
- 미검증: iOS/Android 실기기(SVG 서체·Pattern), 설치형 PWA, 저사양 기기 성능. 첨부 레퍼런스가 없어 컨셉 보드로 대체했으므로 레퍼런스 대조가 필요
- 승인 대기: 디자인 승인(보완 액면 1·5·25 포함), 게임 적용, 커밋

### 2026-11-30 KST · Claude Code · 문서(UI/UX Pro Max 분석 반영 계획)
- 브랜치/HEAD/dirty: feature/seat-management / `4091fff`. 시작 시 미추적은 `.agents/`(작성자 미상, 보존·미접촉)와 `supabase/migrations/007_friend_stats_permission.sql`(보존). 이번 작업으로 문서 3개가 수정됐고 커밋하지 않음
- 한 일: `docs/DEVELOPMENT_CHECKLIST.md`에 6-4 항목(FT-UI-012~019, FT-BUG-018)과 6-5 항목(FT-UI-020)을 등록. 요약표·로드맵에 6-2~6-5 행 추가. FT-UI-006·007·FT-ANIM-011에 변경 이력 추가. 체크리스트에서 빠져 있던 FT-UI-010·011 행을 보완. `docs/decisions.md`에 "2026-11-30 — UI/UX Pro Max 분석 반영 정책" 절 추가. 이 인계 기록 추가
- 실행한 테스트: 없음(문서만). 분석의 근거는 정적 코드 확인이며 앱 실행·실기기 확인은 하지 않음
- 미실행·미검증: FT-UI-019 미사용 코드 후보는 정적 검색 결과뿐이라 실제 참조 확인이 필요. `PROJECT_STATUS.md`는 이미 6-2 기준으로 오래되어 있어 이번에 갱신하지 않음(FT-OPS-007 범위)
- 검수 요청: 새 항목이 7단계 FT-UI-004·007·008, 8단계 FT-ANIM-011·015와 겹치지 않는지, 단계 경계 기술 확인
- 승인 대기: 6-4 착수 지시, FT-UI-018 안내 표시 시간 결정, 문서 커밋

### 2026-11-30 10:25~ KST · Claude Code(클라우드 세션 + 사용자 PC VM) · 구현(6-3-1 FT-UI-011a)
- 브랜치/HEAD/dirty: feature/seat-management / 시작 `a173d54`(clean + 미추적 SQL) → 로컬 커밋 1개. SQL은 그대로 두고 커밋하지 않음. push·배포 없음
- 한 일: `assets/tables/holdem-portrait.jpg`와 `docs/design/references/table-mate-table.png`를 의자 없는 버전으로 교체. `design/tokens.ts`(5단계 버튼 그라데이션, `buttonGlow`, `buttonInk`/`inkFor`, `pressedShift`), `design/components.tsx`(`Gradient finish="button"`, 신규 `ActionSurface`, `Button` 눌림 효과), `ActionBar`·`RaisePanel`이 `ActionSurface` 사용, `RaiseGauge` 손잡이 골드. 테스트 `design-stubs.cjs`(실제 컴포넌트 컴파일)·`game-ui`·`betting-ui`, 스크립트 `test-design-system.cjs`·`capture-ingame.cjs`(상태 장면 추가)
- 실행한 테스트: 6-3-1 문서 절 참조. 실패 이력 없음(사전 조정 2건: 올인 배경 기대값, 디자인 기준색)
- 미실행·미검증: **Windows Node 24**(`.qa-web\claude-6-3-1\run-631-windows-checks.cmd` 준비), 실기기 터치 눌림감, 스크린리더
- 검수 요청: 골드 버튼에 진한 글자를 유지한 판단(흰 글자는 대비 약 3:1), 반사선 세기, `ActionSurface` 접근성 속성 전달
- 승인 대기: Windows 실행 결과, push·배포

### 2026-11-29 23:56~ KST · Claude Code(클라우드 세션 + 사용자 PC VM) · 구현(6-3 FT-UI-011 인게임 UI 리뉴얼)
- 브랜치/HEAD/dirty: feature/seat-management / 시작 `d702f60`(미추적 `docs/design/references/` 2장 + SQL) → 로컬 커밋 1개. 레퍼런스 2장은 문서 근거로 함께 커밋. 미추적 SQL은 그대로 두고 커밋하지 않음. push·배포 없음
- 한 일: 테이블 에셋 `assets/tables/holdem-portrait.jpg`, 신규 `src/design/tableSkins.ts`·`src/services/tableStage.ts`, `PokerTable` 재작성(좌석 할당·순서·게임 데이터 그대로), `TableSeat` table 변형, `GameScreen`·`ActionBar`·`GameInformation`·`HandReview`·`SoundSettings`·`gameInformation.ts`·`useWebLayout.web.ts` 표현 수정, 브랜드 서체 Italiana → Libre Baskerville(OFL 원본), 캡처 하네스 `scripts/capture-ingame.cjs`(`--serve`로 로컬 확인). 테스트 조정 5건과 하네스 `.jpg` 로더(상세는 6-3 문서)
- 실행한 테스트: VM Node 22.23.5 — tsc 3 workspace 0, 모바일 131/131, web export + check-web-release + checkPages PASS. 클라우드 Node 22.23.5 + Chrome headless — 서버 416/416, 모바일 131/131, 디자인 47/47, capacity 26, seat 29, table UX 43, betting 30, information 25, social 42, game(4인 7핸드), input, review-focus PASS, capture 36장 문제 0
- 실패 이력: betting E2E 1차 실패(예약 강조색 기대값 라임) → 골드로 갱신. 모바일 단위 8건(새 import 스텁, 카드 크기로 카드를 찾던 방식, 배경 없는 라벨 조건) → 조정. 캡처 1~5차에서 320×568 좌석 겹침·잘림·상태 줄 충돌 → 간격·패널 높이·스크롤 시 상단 여백으로 해결. FT-BUG-017 재현 없음
- 미실행·미검증: **Windows Node 24 전체 회귀**, `test-p2-browser.cjs`(git 이력 필요), iOS/Android 실기기(네이티브 이미지·폰트 로딩), 스크린리더, PWA 설치, 저사양 성능
- 검수 요청: `tableStage` 앵커·간격·스크롤 기준, 베팅칩 회피 규칙, 조정한 테스트 5건이 조건을 약화하지 않았는지, 웹 CSS의 가로 짧은 화면(landscape) 그리드 단순화
- 승인 대기: Windows Node 24 검증 결과, 후속 단계(조작 UI 영문 표기·상시 프리셋, 아바타·칩·카드 에셋), push·배포

### 2026-11-29 22:28~ KST · Claude Code(클라우드 세션 + 사용자 PC VM) · 구현(6-2-1 FT-UI-010a 시각 보정)
- 브랜치/HEAD/dirty: feature/seat-management / 시작 `5032537`(clean + 미추적 SQL) → 로컬 커밋 1개. 미추적 SQL SHA-256 `89CCBA7A…63C49` 불변·커밋 제외. push·배포·원격 변경 없음
- 한 일 (변경 파일): `apps/mobile/src/design/{tokens.ts,components.tsx,index.ts}`, 신규 `src/design/{fonts.ts,fonts.web.ts}`, `App.tsx`(useDesignFonts 1줄), `apps/mobile/package.json`·`package-lock.json`(expo-font ~58.0.11 명시, 이미 설치된 동일 버전), 신규 `apps/mobile/assets/fonts/`(8개+OFL.txt), `test/browser/design-system-fixture.jsx`(타이포 표본·골드 스와치), 신규 `test/browser/expo-asset-stub.js`, `scripts/test-design-system.cjs`(폰트·굵기·골드·한 줄 검사), 신규 `scripts/serve-design-system.cjs`, 문서 `table-mate-design-system.md`·본 문서
- 실행한 테스트와 결과: VM Node 22.23.5(작업본 사본) — tsc 3 workspace 0, 모바일 131/131, `expo export --platform web`(EXPO_NO_DOTENV=1) 성공, check-web-release PASS, checkPages PASS. 클라우드 Node 22.23.5 + Chrome headless — 서버 416/416, 모바일 131/131, 디자인 47/47(기존 28 + 신규), input PASS, seat 29/29, betting 30/30, table UX 43/43. 실제 export를 loopback으로 열어 폰트 3개만 로컬 요청·외부 요청 0·pageerror 0 확인
- 실패 이력: 클라우드 첫 서버 실행 408/415(7건) — `supabase/` SQL을 묶음에서 빠뜨림(11-27 기록과 같은 원인), 추가 후 416/416. FT-BUG-017(runout `13d`) 이번엔 재현 안 됨. 갤러리 320px에서 CHECK 두 줄 꺾임 발견 → 자간·패딩 보정 후 검사 추가
- 미실행·미검증: Windows Node 24 전체 재실행, 실기기 iOS/Android 폰트 로딩·스크린리더, 설치 PWA, 공식 컨셉 보드와의 직접 비교
- 검수 요청 사항: 골드 값이 컨셉 보드와 맞는지(나란히 비교), `actionLabel` 규칙(영문 대문자 12자 이하만 자간), 네이티브 2.5초 폰트 대기, 웹 한글 폰트 약 310KB×3(쓰인 굵기만 지연 로드)이 허용 범위인지
- 승인 대기: Pretendard/Marcellus 원본 제공 시 교체, push·배포

### 2026-11-29 03:03~ KST · Claude Code · 문서(5단계 완료 기록)
- 브랜치/HEAD/dirty: feature/seat-management / `9da134b` → 문서 로컬 커밋 1개 / 커밋 후 미추적 SQL만. push 없음
- 한 일 (변경 파일): 사용자 Windows 최종 검증 결과 반영, 5단계 완료·6단계 착수 가능·9단계 이월 기록 — decisions·testing·체크리스트·현황·본 문서. 제품 코드·테스트 무변경
- 실행한 테스트와 결과: 없음(사용자 Windows 결과 기록: 타입 0, 서버 416/416, 모바일 131/131, Review Focus 12/12, Social 42/42, 브라우저 오류 0)
- 미실행·미검증: 9단계 이월 항목(2절 맨 위)
- 승인 대기: 6단계 착수 지시. push·배포는 별도 지시

### 2026-11-29 02:26~ KST · Claude Code · 검수(badd649 최종 검증) → 구현(FT-BUG-016 P3)
- 브랜치/HEAD/dirty: feature/seat-management / `badd649` → 추가 로컬 커밋 1개 / 커밋 후 미추적 SQL만. push 없음
- 한 일 (변경 파일): 검수 — `53f7496..badd649` 검토, 경쟁 상황 재현(VM 사본 임시 테스트). 구현 — `apps/mobile/src/services/RoomClient.ts`, 테스트 `apps/server/test/review-recovery.test.ts`, 문서 decisions·testing·체크리스트·현황·본 문서
- 실행한 테스트와 결과: VM Node 22.23.5 — tsc 0×3, 서버 416/416(묶음 97·158·161), 모바일 131/131, 구 코드 대조(신규 3개 실패)
- 미실행·미검증: Windows Node 24, `scripts/test-review-focus-browser.cjs`, `scripts/test-social-e2e.cjs`(VM 실행 불가), 혼합 버전, 실기기
- 검수 요청 사항: 2절 맨 위 블록. 검수 지점 `RoomClient` `reviewAnswered`·`requestRejected` 처리
- 승인 대기: 사용자 Windows 검증 결과 → 5단계 완료 판정. push·배포·6단계는 별도 지시

### 2026-11-29 02:14~ KST · Claude Code · 구현(FT-BUG-016 마지막 잔여)
- 브랜치/HEAD/dirty: feature/seat-management / `53f7496` → 추가 로컬 커밋 1개 / 커밋 후 미추적 SQL만. push 없음
- 한 일 (변경 파일): `apps/mobile/src/components/HandReview.tsx`, `apps/mobile/src/services/RoomClient.ts`, 테스트 `apps/server/test/review-recovery.test.ts`·`apps/mobile/test/social-ui.test.cjs`, 문서 decisions·testing·체크리스트·현황·본 문서
- 실행한 테스트와 결과: VM Node 22.23.5 — tsc 0×3, 서버 412/412(묶음 97·158·157), 모바일 131/131, 구 코드 대조(서버 신규 4개·패널 1개 실패)
- 미실행·미검증: Windows Node 24, `scripts/test-review-focus-browser.cjs`, `ft011-close-browser.cjs`(접근 불가), 혼합 버전, 실기기
- 검수 요청 사항: 2절 맨 위 블록
- 승인 대기: 없음(지시 범위 내 커밋). push·배포·6단계는 별도 지시

### 2026-11-29 01:46~ KST · Claude Code · 구현(FT-FEAT-011 잔여 P2: FT-BUG-015·016)
- 브랜치/HEAD/dirty: feature/seat-management / `5adf453` + Codex 미커밋 문서·social shim → 추가 로컬 커밋 1개 / 커밋 후 미추적 SQL만. push 없음
- 한 일 (변경 파일): `apps/server/src/holdem/hand.ts`, `apps/mobile/src/services/RoomClient.ts`·`hooks/useRoom.ts`·`components/HandReview.tsx`·`screens/GameScreen.tsx`·`App.tsx`, fixture `game-e2e-fixture.jsx`, 테스트 신규 `apps/server/test/{reveal-source,review-recovery}.test.ts`·추가 `apps/mobile/test/social-ui.test.cjs`, 문서 decisions·testing·체크리스트·현황·본 문서(Codex 변경 포함)
- 실행한 테스트와 결과: VM Node 22.23.5 — tsc 0×3, 서버 405/405 ×2(묶음), 모바일 130/130, 구 코드 대조(신규 회귀 실패 재현)
- 미실행·미검증: Windows Node 24, 브라우저(Codex 복구 재현 스크립트 포함), 혼합 버전, 실기기
- 승인 대기: 없음(지시 범위 내 커밋). push·배포·6단계는 별도 지시

### 2026-11-28 23:28~ KST · Claude Code · 구현(FT-FEAT-011 독립 검증 결함 보완)
- 브랜치/HEAD/dirty: feature/seat-management / `9c32875` + Codex 미커밋 문서 4개 → 추가 로컬 커밋 1개(해시 `git log -1`) / 커밋 후 미추적 SQL만. push 없음
- 한 일 (변경 파일): 공통 `packages/shared/src/{index,holdem}.ts`; 서버 `apps/server/src/{lobby.ts,holdem/hand.ts}`; 웹 `apps/mobile/src/services/{RoomClient,handReview,useWebLayout.web}.ts`·`components/{HandReview,TableChat}.tsx`·`hooks/useRoom.ts`·`screens/GameScreen.tsx`·`App.tsx`; 테스트 신규 `apps/server/test/{rabbit-timer,review-transport}.test.ts`, 추가 `social-client.test.ts`·`apps/mobile/test/social-ui.test.cjs`, fixture `game-e2e-fixture.jsx`; 스크립트 `scripts/{test-social-e2e,test-seat-e2e,test-input-browser}.cjs`; 문서 decisions·testing·체크리스트·현황·본 문서(Codex 문서 변경 포함)
- 실행한 테스트와 결과: VM Node 22.23.5 — tsc 0×3, 서버 392/392 ×2(묶음 실행), 모바일 129/129, 구 코드 대조(실패 재현)
- 미실행·실패·미검증: Windows Node 24, 브라우저 E2E 전부, Codex 외부 독립 테스트(접근 거부), 실기기·혼합 버전
- 검수 요청 사항: 2절 맨 위 블록
- 승인 대기: 없음(지시 범위 내 커밋). push·배포·6단계는 별도 지시

### 2026-11-28 21:01~ KST · Claude Code · 구현(FT-FEAT-011 5단계)
- 브랜치/HEAD/dirty: feature/seat-management / `8cb9dfa` → 단일 로컬 커밋(해시 `git log -1`) / 커밋 후 미추적 SQL만 남음. push 없음
- 환경: 사용자 지시로 클라우드 사본 방식 중단·삭제(이번 세션이 만든 클라우드 저장소 사본·bundle, `.qa-web/claude-ft011/` 압축본만 삭제). 코드는 로컬 저장소에서 직접 수정, 테스트는 VM 내 사본(`~/ft/repo`, workspace 링크 복구)에서 Node 22로 실행, 사본=실제 해시 일치 확인
- 한 일 (변경 파일): 공통 `packages/shared/src/{index,holdem}.ts`; 서버 `apps/server/src/{lobby.ts,holdem/hand.ts}`; 웹 신규 `components/{TableChat,Reactions}.tsx`·`services/{social,handReview}.ts`·`hooks/useRevealMotions.ts`, 수정 `components/{HandReview,PokerTable,TableSeat}.tsx`·`services/RoomClient.ts`·`hooks/useRoom.ts`·`screens/{GameScreen,LobbyScreen}.tsx`·`App.tsx`; 테스트 신규 `apps/server/test/{social,social-client}.test.ts`·`apps/mobile/test/social-ui.test.cjs`·`scripts/test-social-e2e.cjs`, 하네스 import 목록만 `apps/mobile/test/{game-ui,card-animation,table-seating}.test.cjs`, fixture `apps/mobile/test/browser/game-e2e-fixture.jsx`; 문서 AGENTS.md(UI/UX 원칙 요약), docs/{decisions,testing,DEVELOPMENT_CHECKLIST,PROJECT_STATUS,architecture}.md, 본 문서
- 실행한 테스트와 결과: VM Node 22.23.5 — tsc shared/server/mobile 0/0/0, 서버 377/377, 모바일 126/126, 신규 시간 테스트 3회 반복 통과
- 미실행·실패·미검증: Windows Node 24 전체, 모든 브라우저 E2E(신규 포함, Chrome/Playwright 없음), 실기기·실제 키보드·이모지 렌더링, 실사용 저장본, 배포
- 검수 요청 사항: 2절 맨 위 블록
- 승인 대기: 없음(사용자가 범위 내 단일 커밋 승인). push·배포·6단계는 별도 지시

### 2026-11-28 KST · Codex · 구현(FT-FEAT-010 4단계)
- 브랜치/HEAD/dirty: feature/seat-management / 3a1fc63 / dirty(4단계), 로컬 +3 유지. 독립 검토 대기, 미커밋.
- 코드: 신규 packages/shared/src/handEvaluation.ts, apps/server/src/holdem/pots.ts, apps/mobile/src/services/{gameInformation,showdownEquity}.ts, apps/mobile/src/components/GameInformation.tsx. 수정 shared src/{holdem,index}.ts, server src/holdem/{cards,hand}.ts·src/lobby.ts, mobile components/PokerTable.tsx·screens/GameScreen.tsx.
- 테스트: 신규 server/test/game-information.test.ts, mobile/test/game-information.test.cjs·game-information-harness.cjs, scripts/test-information-e2e.cjs. 기존 mobile/test/{card-animation,game-ui,table-seating}.test.cjs의 import/탐색 하네스만 갱신(조건 유지).
- 문서: HANDOFF, DEVELOPMENT_CHECKLIST, decisions, testing, PROJECT_STATUS, architecture.
- 결과: 타입 0, 서버 351/351, 모바일 114/114, 신규 정보 20/20, 베팅 30/30, 인원 26/26, 좌석 29/29, UX 43/43, 4인 7핸드·결과 16/16. 전체 명령/초기 실패/로그 위치는 testing 최신 절.
- 정확도/성능: 조합 ≤1,500 전수, 초과 2,000회 근사(약 ±2.2%p 개별 95% 정규근사). 10인 단독 프리플랍 2,098ms/플랍 454ms/턴 16ms/리버 <1ms, 최대 동기 구간 5ms, heartbeat 170회. 실제 정산은 독립.
- 미검증/제한: 실기기·native 번들·실네트워크·저성능 10인·실사용 저장본/배포. optional 표시 필드 4개, checkpoint version 1/DB 그대로. 구 서버 팟 상세/승률 없음, 기존 타이머 fallback.
- 검수 요청/승인 대기: 4절 참조. 커밋 없음. 기존 SQL 전체 해시 불변( testing 참조). push·배포·DB 변경·실사용 접근 없음. 5단계 미착수.



### 2026-11-25 14:30 KST · Claude Code(클라우드 세션 + 사용자 PC VM) · 점검(테스트 배포 사전 점검) + 구현(FT-OPS-008)
- 브랜치/HEAD/dirty: `feature/seat-management` / `e230511` / dirty(좌석 작업 전체 + 다른 작업의 이 문서 기록·`007`)
- 한 일 (변경 파일): 신규 `apps/server/src/seatEvents.ts`·`apps/server/test/seat-events.test.ts`·`docs/seat-playtest-checklist.md`, 수정 `apps/server/src/{lobby,config,index}.ts`, 문서 `room-lifecycle`·`web-device-checklist`·`PROJECT_STATUS`·`decisions`·`seat-management`(12절)·`DEVELOPMENT_CHECKLIST`·`testing`·본 문서(추가만). Windows 확인용 `.qa-web/seat-check/run-windows-checks-ft007.cmd`(사용자 검토 후 실행 승인)
- 실행한 테스트와 결과: 서버 277/277(VM·클라우드), 모바일 72/72, tsc 0, 좌석 E2E 29/29, 4인 E2E 통과(클라우드). Windows 1차: 타입 0·서버 271·모바일 72·좌석 E2E 29/29, 4인 E2E 종료 1(절전 중단). SQLite 호환성 실험(테스트 DB 사본, 이전 서버 `290cb8a`·`595cd676`을 `git archive`로 꺼내 실행)
- 미실행·실패·미검증: Windows 최종 코드 재실행(PC 잠김), 테스트 서버 로그 실제 출력, 실기기·Preview(FT-TEST-012), 실제 3분·30초 대기
- 검수 요청 사항: 칩 감사의 기대 총액 갱신 지점(`expectChips`·`rebaseChips`·`auditChips`)이 모든 정상 칩 이동을 포함하는지, 로그에 민감 정보가 없는지(`seat-events.test.ts` 2번), 커밋 대상·제외 목록
- 승인 대기: 커밋(대상 목록은 2절), 테스트 Railway·Preview 배포, `HANDOFF.md`·`007` 처리

### 2026-11-25 00:30 KST · Claude Code(클라우드 세션 + 사용자 PC VM) · 구현(좌석 관리 1~6단계 + 추가 정책)
- 브랜치/HEAD/dirty: `feature/seat-management` / `e230511`(분기점, 이 브랜치 커밋 없음) / dirty(코드·테스트·문서, 다른 작업의 미커밋 변경 포함·보존)
- 한 일 (변경 파일): 서버 `apps/server/src/{lobby.ts,seating.ts,rebuy.ts,config.ts}`, 공통 `packages/shared/src/{index.ts,settings.ts}`, 웹 `apps/mobile/src/components/{SeatPanel.tsx,RebuyPanel.tsx,RoomSettingsEditor.tsx}`·`services/RoomClient.ts`·`hooks/useRoom.ts`·`screens/LobbyScreen.tsx`·`App.tsx`, 테스트 `apps/server/test/{seats,seat-hold,reconnect-turn,rebuy,grace-limit}.test.ts`·`support/seat-harness.ts`·기존 `lobby/multiplayer` 일부, `apps/mobile/test/{seat-panel,rebuy-panel}.test.cjs`·`browser/game-e2e-fixture.jsx`, `scripts/test-seat-e2e.cjs`, 문서 `docs/{seat-management,decisions,DEVELOPMENT_CHECKLIST,testing}.md`·본 문서(추가만)
- 실행한 테스트와 결과: 서버 271/271(VM Node 22), 271/271×3(클라우드 Node 24), 모바일 72/72, tsc 3개 오류 0, `test-seat-e2e.cjs` 29/29, `test-game-e2e.cjs` 통과
- 미실행·실패·미검증: Windows Node 24, 실기기·모바일·네이티브, Preview/테스트 서버 배포, 실제 3분·30초 대기, 딜러 순환 전용 테스트, 설정 편집기 브라우저 조작
- 검수 요청 사항: `lobby.ts`의 `takeOver`(다른 기기 인계)와 늦은 메시지 차단 경로, `settledHandId`(정산 후 잔액 덮어쓰기 방지), `autoActOffline`/`scheduleOfflineGrace`, `chipRevision`과 장부 호환, 기존 테스트 assertion 변경 9건(3회 작업 2+5+2, 일부는 같은 테스트의 재변경. 목록은 체크리스트 FT-FEAT-003·FT-FEAT-005 블록)이 정책 변경에 맞는지
- 승인 대기: 커밋, 테스트 Railway·Cloudflare Preview 배포(FT-TEST-012), 확인 필요 2건(`maxRebuy` 기본값, 리바이 횟수 제한)
- 비고: 5절 "최근 3개만 유지" 규칙에 따르면 가장 오래된 기록을 지워야 하나, 다른 작업의 미커밋 내용이므로 지우지 않음

### 2026-11-22 22:57 KST · Claude Code(클라우드 세션) · 문서(테스트 환경 재사용 정책)
- 브랜치/HEAD/dirty: `fix/multiplayer-stability` / `290cb8a` / dirty(Markdown만, 기존 본 문서 미커밋 변경 보존)
- 한 일 (변경 파일): `AGENTS.md`(5절 재사용 문구를 Production 한정으로 조정, 6절 테스트 환경·반복 배포 원칙 추가), 신규 `docs/deployment-workflow.md`(환경 구성·운영 보호·표준 흐름·생략 조건·중지/재시작·Production 체크리스트·`deploy:preview` 자동화 계획), 본 문서(정책 변경·구축 상태·삭제 계획 철회), `docs/web-staging-runbook.md`·`docs/web-existing-server-runbook.md`·`docs/decisions.md`·`docs/PROJECT_STATUS.md`·`docs/README.md`·`docs/web-deployment.md`(대체 안내·링크)
- 실행한 테스트와 결과: 코드 변경 없음, 테스트 미실행(문서만). 링크 대상 파일 존재 확인
- 미실행·실패·미검증: 테스트 환경 구축 ①~⑧, 중지·재시작 데이터 보존, 자동화 스크립트(범위 밖)
- 검수 요청 사항: 기존 규칙 중 철회/유지 경계(Staging 전용 Git 브랜치 금지는 유지)가 맞는지, Preview 고정 브랜치 규칙
- 승인 대기: 테스트 환경 남은 단계의 각 원격 작업
- 후속(2026-11-22 23:04 KST 사용자 결정 이후, 같은 세션): Markdown만 로컬 커밋 승인(push 금지), Railway 테스트 프로젝트 설명 변경 승인·완료, Preview 별칭 유지, 테스트 환경 재사용 확정, 원본 미래 시각 표기 정리(확인 가능한 시각만 별도 기재)

### 2026-11-22 21:10 KST · Claude Code(클라우드 세션) · 조사(Preview 배포 사전 점검)
- 브랜치/HEAD/dirty: `fix/multiplayer-stability` / `290cb8a` / dirty(본 문서만)
- 한 일: 2절 "Preview 배포 사전 점검" 기록. 빌드·결과물 검사, Cloudflare·Railway 공식 문서 확인, 저장소 코드로 재시작·백업·데이터 범위 정리. 대시보드는 로그인이 없어 읽지 못함
- 테스트: 코드 변경 없음. 실제 Pages 빌드(더미 공개 값) 성공
- 미실행·미검증: Cloudflare Pages 실제 설정(Railway는 21:40에 대시보드로 확인), 백업 복원 연습
- 승인 대기: Cloudflare 설정 확인(사용자 PC에서 wrangler 읽기 명령 또는 일반 브라우저), Preview 배포, Railway `WEB_ALLOWED_ORIGINS` 변경·재배포, 볼륨 백업 생성, 운영 테스트 데이터 생성, 본 문서 커밋

### 2026-11-22 20:30 KST · Claude Code(클라우드 세션) · 구현(로컬 4인 브라우저 E2E)
- 브랜치/HEAD/dirty: `fix/multiplayer-stability` / `520fab7` → 이 기록과 함께 E2E 5개 파일 커밋 / 커밋 후 clean
- 한 일: 테스트 전용 실행기·fixture·격리 테스트 추가. 인증은 실행기의 esbuild 번들 안에서만 `authClient`/`serverUrl` 모듈을 대체하고, 로컬 서버(`attachLobby`, 127.0.0.1, 메모리)는 실행마다 무작위 생성한 토큰 4개만 허용. 앱 소스·서버 소스·`accountAuthorizer`·Pages 빌드·게임 규칙·프로토콜 변경 없음
- 테스트 전용 조정(앱 결함 아님, 근거): ① esbuild의 `.wav` dataurl MIME `audio/wave`를 Chrome이 재생 못 함(`code 4`) → 실행기에서 `audio/wav`로 인라인(실제 빌드는 wav 파일 URL). ② esbuild는 Metro처럼 `global`을 넘기지 않아 react-native-web `Animated` 정지 시 `global is not defined` → `global: globalThis` 정의(실제 Metro 번들은 모듈 래퍼로 전달). ③ `expo-modules-core` 타입 전용 재수출 파일을 빈 모듈로 처리
- 테스트: 실행기 최종본 2회 통과(run4·run5, 각 7핸드·리셋 1회·재시작 포함). 첫 시도들에서 ①②로 실패 후 수정. 모바일 52/52(기존 50 + 격리 2, Node 22 사본), 서버 코드 변경 없음
- 측정(같은 페이지 단조 시계, run4/run5): 사운드 ON 상태→공개 p50 10/11.3ms·max 89/54.5ms, →DOM 반영 p50 23/24ms·max 110/77ms, →첫 프레임 p50 30/35ms·max 114/80ms. OFF →공개 p50 11.8/10.7ms·max 72/57ms, →첫 프레임 p50 39/27ms·max 108/89ms. 공개음은 카드보다 p50 13ms 늦게 시작(max 56ms). 액션음 상태→재생 p50 16–19ms·max 110ms. 서버 액션→브로드캐스트 p50 2.8ms. 카드 애니메이션 완료는 공개 시작 +360ms(명목)
- 잘림·겹침(측정만, 청취 아님): 실행기의 액션 간격 p50 125ms(사람보다 훨씬 빠름)에서 CHECK 269개가 다음 액션에 잘림(재생 p50 130ms / 원래 720ms), 올인 24개 중 20개가 이어진 콜에 잘림(p50 110ms / 967ms). 공개음 77개 중 64개가 아직 재생 중인 액션음과 겹침(겹친 시간 p50 138–160ms). 시뮬레이션에서 1초 간격이면 잘림 0
- 콘솔: 오류는 `/favicon.ico` 404(실행기 페이지에 아이콘 없음)만, 경고는 react-native-web `useNativeDriver` 미지원 안내(웹 공통)만
- 커밋 전 최종 확인: ① 운영 번들 — Pages 빌드는 `expo export --platform web`, 진입점 `apps/mobile/index.ts`. 같은 진입점의 모듈 그래프(esbuild metafile, 웹 해석·별칭 동일, fixture 없음) 495개 파일 중 `test/`·`scripts/` 파일 0개, E2E 식별자(`__friendsTableE2E`·토큰 테이블) 0건, 실제 `authClient.ts` 포함. Metro 그래프를 직접 뽑은 것은 아님(같은 import 기준 근사). `e2e-isolation.test.cjs`가 앱 소스·`App.tsx`·`index.ts`·`app.config.ts`·`build-pages.cjs`·서버 소스의 참조를 상시 검사. ② 외부 연결 — 실행기에 요청 호스트 기록 추가: 최종 실행(run6, 7핸드 통과)에서 4개 브라우저의 HTTP·WebSocket 목적지는 `127.0.0.1:<포트>` 하나뿐. 실행한 번들에 `supabase`·`createClient`·`railway`·`pages.dev`·`wss://`·`accountAuthorizer` 0건(`https://`는 라이브러리 오류 문서 링크만). 로컬 외 요청이나 원격 URL이 생기면 실행기가 실패 처리
- run6(최종 실행기): 사운드 ON 상태→공개 p50 10ms·max 64ms, OFF p50 15ms·max 69ms, 늦게 시작한 액션음 0/173, 모바일 52/52
- 미실행·미검증: 실제 청취, Windows·Node 24에서 실행기, 실기기(모바일 Safari/Android Chrome), 백그라운드 탭, 실제 네트워크 지연, Metro로 만든 실제 Pages 번들의 재검사(이 환경에서 Expo export 불가)
- 검수 요청: 실행기가 운영 코드 경로를 바꾸지 않는지, 격리 테스트 범위가 충분한지
- 승인 대기: 사용자 청취 평가 후 잘림·겹침 정책 변경 여부(현재 정책 유지), push·배포

### 2026-11-27 KST · Codex · 구현(FT-FEAT-007)

- 브랜치/HEAD/dirty: feature/seat-management / d8deebb 유지. 시작 시 추적 변경 0, 기존 미추적 SQL 1개. 종료 시 이번 작업 변경만 추가, 커밋·push 없음. 원격 갱신(fetch)은 실행하지 않았고 로컬 추적 브랜치 기준 동기화 상태 확인.
- 사전 분석: seating.SEAT_COUNT=6을 물리 좌석/입장 정원이 함께 사용, lobby snapshot의 maxPlayers도 상수, HoldemHand 생성/복구 최대 6, SeatPanel이 maxPlayers만큼 좌석 렌더링, PokerTable이 상대 5명 초과 시 하단에 겹침. 복구는 seatLayout !== SEAT_COUNT이면 legacy 재배치를 하므로 상수만 10으로 올리면 기존 6석의 null 참여 상태·ID·딜러·요청이 손상될 수 있음을 확인하고 고정 6/10 형식으로 구분함.
- 구현: shared capacity에서 TABLE_SEAT_COUNT=10 / DEFAULT_MAX_PLAYERS=6 / MAX_ROOM_MEMBERS=20 분리. create.maxPlayers는 선택 값(2~10 정수)이며 생략 시 6. 방 설정의 칩 초기화 경로와 분리하여 생성 시만 지정. 서버가 입장·요청·승인을 각각 검증. 승인 대기는 정원 슬롯을 예약, 취소/거절 시 반환, 방장도 우회 불가. 기존 재접속·칩 보존·리바이·게임 정산 정책 유지. 게임 엔진은 인원 상한만 확장(카드·베팅·팟 계산 규칙 변경 없음).
- UI: 생성 화면 정원 증감 선택(2~10), 착석/입장 수 분리 표시, 항상 10개 물리 좌석 선택. 7~10인 및 관전자의 모든 좌석에 서로 다른 위치 부여. 대기실·밀집 테이블 영역은 세로 스크롤하여 작은 화면에서 버튼·본인 카드에 접근. 이번 단계는 디자인 리뉴얼이 아님.
- 호환성: checkpoint 버전 1과 SQLite 스키마 유지, 방에 maxPlayers와 seatLayout:10 저장. 기존 seatLayout:6은 ID·null 관전자·요청·딜러 그대로, maxPlayers 누락은 6. 더 오래된 seatLayout 없음 형식은 기존 순서 변환 유지. 유효한 구 6인 fixture를 임시 SQLite 파일에 저장한 뒤 재기동하여 좌석/멤버 ID·토큰·계정/로그인·칩·진행 핸드·딜러·승인/리바이 큐·칩 원장을 비교. 재접속의 복구 기한은 기존 정책에 따라 복구. 새 10석 저장본의 9번 좌석·승인 요청도 재기동 보존. 중복 멤버 ID/계정·정원 초과 저장본은 임의 병합/칩 삭제 없이 시작 거부. 중복 좌석/요청 정리는 기존 복구 정책 유지.
- 호환 한계: 실사용 SQLite/운영 데이터는 접근하지 않았음(합성 구형 fixture·임시 DB 검증). **새 10석 체크포인트는 구 서버로의 역방향 복구를 지원하지 않음**: 구 서버는 seatLayout:10을 legacy로 오인하고 7인 이상 핸드를 거부하므로 운영 롤백 방법은 배포 승인 단계에서 별도 결정해야 함. 구 클라이언트의 6석 렌더러는 새 좌석을 모두 표시하지 못하므로 새 UI로 갱신 필요. 새 클라이언트는 seatCount/maxMembers 없는 구 서버 표시를 기존 maxPlayers로 폴백함.
- 실행한 테스트: 타입 검사 통과 · 서버 305/305(신규 capacity 28개 포함) · 모바일 74/74(신규 2개 포함) · 최대 인원 E2E 20/20 · 기존 좌석 E2E 29/29 · 기존 4인 E2E 7핸드(결과 순서 16/16) 통과. Windows 24.19.0, Chrome 157.0.8103.80 headless. 모든 서버는 127.0.0.1·가짜 인증·메모리/임시 SQLite, 외부 서비스 접근 없음. 인원 E2E는 별도 브라우저 컨텍스트 21개(한 PC)와 실제 HomeScreen/useRoom/LobbyScreen/GameScreen 및 웹 스타일 사용. 375×667·390×844·1366×768에서 좌석 겹침 없음·본인 카드 스크롤 접근 확인. 10인 게임 정산 1핸드 E2E, 10핸드 딜러/블라인드 순환과 10인 불균등 올인·다중 사이드팟은 서버 테스트.
- 실패·수정 이력: 개발 중 첫 타입 검사에서 PokerTable 반환문 누락 발견 후 수정. 이후 타입 검사 및 모든 최종 테스트 통과. 대기실 10석으로 늘어난 콘텐츠 잘림을 확인해 ScrollView 적용, E2E에 실제 웹 스타일·본인 카드 접근 검증 보강. 기존 MODULE_TYPELESS_PACKAGE_JSON 안내는 실패가 아님.
- 근거: .qa-web/ft007-{types,server,mobile,e2e,seat-e2e,game-e2e}.log, .qa-web/capacity-e2e/report.json 및 화면 4장, .qa-web/seat-e2e/report.json, .qa-web/game-e2e/report.json (모두 Git 무시).
- 미실행·미검증: 실제 iPhone/Android/PWA·네이티브 번들·서로 다른 기기/네트워크의 10명 동시 조작·실제 청취·실사용 DB 사본·원격 배포. 출시/통합 실기기는 FT-TEST-013에서 후속 검증. 스크롤 없이 10명을 한 화면에 담는 최종 디자인은 리뉴얼 단계.
- 검수 요청: 6/10 좌석 복구 분기·정원/관전자 분리·승인 대기 정원 점유·구 클라이언트 표시 한계·위 격리 검증의 실제 범위를 diff와 테스트로 확인.
- 승인 대기: 현재 요청 구현은 완료, 2단계 지시 대기. 커밋·push·배포·DB 마이그레이션은 수행하지 않음. 기존 SQL SHA-256 89CCBA7A1054846E1689020E39045B91736B9996C9CE96BAC1B5695A06F63C49 유지.

변경 파일(저장소 상대 경로):

- 공통: packages/shared/src/capacity.ts(신규), packages/shared/src/index.ts.
- 서버: apps/server/src/lobby.ts, apps/server/src/seating.ts, apps/server/src/holdem/hand.ts.
- 클라이언트: apps/mobile/src/screens/HomeScreen.tsx, apps/mobile/src/screens/LobbyScreen.tsx, apps/mobile/src/components/SeatPanel.tsx, apps/mobile/src/components/PokerTable.tsx.
- 검증: apps/server/test/capacity.test.ts(신규), apps/server/test/lobby.test.ts, apps/server/test/seats.test.ts, apps/mobile/test/seat-panel.test.cjs, apps/mobile/test/browser/game-e2e-fixture.jsx, scripts/test-capacity-e2e.cjs(신규), scripts/test-seat-e2e.cjs.
- 문서: AGENTS.md, docs/DEVELOPMENT_CHECKLIST.md, docs/decisions.md, docs/ai/HANDOFF.md, docs/PROJECT_STATUS.md, docs/architecture.md, docs/testing.md.

### 2026-11-27 KST · Claude Code(클라우드 세션 + 사용자 PC VM) · 검수(FT-FEAT-007) + 구현(FT-FEAT-008)

- 브랜치/HEAD/dirty: feature/seat-management / 시작 `d8deebb`(FT-FEAT-007 미커밋 20+3 파일, 미추적 SQL) → `a91e6c5` 커밋 후 FT-FEAT-008 미커밋 변경. push 없음
- 한 일: ① Codex FT-FEAT-007 diff 독립 검수(6/10 좌석 복구 분기, 정원 = 착석+승인 대기, 입장 20 분리, 재접속 경로가 입장 정원 검사 앞, 승인 시 정원 재검사) → 이상 없음. 배포·롤백 제약을 `docs/deployment-workflow.md` 7.1(신규)·decisions·체크리스트에 기록, 작은 화면 스크롤을 FT-UI-008로 이관, 1단계만 커밋 `a91e6c5`(미추적 SQL 제외) ② FT-FEAT-008 구현 — 서버: `Member.paidIn`, 장부·체크포인트 보존, 리바이 반영 시점에만 가산(`rebuy.ts` `credit`), 칩 초기화 시 리셋, 스냅샷 `paidIn`·`net`(핸드 진행 중엔 핸드 시작 칩 기준), 구 저장본은 `null`. 웹: 신규 컴포넌트 7개·서비스 3개, `PokerTable` 물리 좌석 경로(구 서버는 기존 경로), `GameScreen`·`LobbyScreen`·`App.tsx`·E2E fixture 연결. 변경 파일 목록은 체크리스트 FT-FEAT-008
- 실행한 테스트: VM Node 22.23.5 — tsc 3개 0, 서버 305→312/312, 모바일 74→81/81. 클라우드 Linux Node 24.22.3 + Chrome headless — 1단계 재실행(서버 305·모바일 74·인원 E2E 20·좌석 E2E 29·4인 7핸드) 후 2단계 최종(서버 312·모바일 81·테이블 UX E2E 38·좌석 E2E 29·인원 E2E 26·4인 7핸드 16/16). 사용자 작업본에 패치 적용 후 VM 재실행과 파일 SHA-256 대조(1개 스크립트 마지막 줄 줄바꿈만 다름, 내용 동일)
- 검증 방식 메모: VM은 Windows `node_modules` 정션을 읽지 못해 `~/ft/repo` 사본에서 워크스페이스 링크만 재생성. 브라우저 E2E는 Playwright·esbuild가 있는 클라우드 작업 공간에서 실행(`ESBUILD_PATH`·`PLAYWRIGHT_PATH`·`CHROME_PATH`). 묶음 파일은 `.qa-web/claude-ft008/`(Git 무시). 처음 Node 24 서버 실행에서 7건 실패는 `supabase/` SQL 파일을 묶음에서 빠뜨린 탓(복사 후 305/305)
- 미실행·미검증: Windows Node 24, 실기기·모바일 브라우저·네이티브(Animated 깜빡임, 메뉴 스크롤·키보드), 실제 서비스 저장본, 배포. 웹 초대 링크 공유는 loopback http에서 https 전용 안내가 나오는 것까지만 확인
- 검수 요청 사항: `netResult`의 핸드 중 기준(`startingStacks`), `paidIn` 가산 지점이 칩이 늘어나는 모든 경로인지(입장·장부 복구·리바이 3곳·초기화 2곳), 바이인 시트가 좌석/리바이 요청을 분리 전송하는 해석, `PhysicalTable` 좌석 배치(퇴장한 핸드 참가자는 좌석 정보가 없어 그리지 않음 — 승자 요약 문구에는 표시)
- 승인 대기: FT-FEAT-008 커밋, 구 저장본 순수익 "집계 불가" 처리 확인, 화면에서 빠진 `SeatPanel`·`RebuyButton` 정리 여부, 3단계 착수

### 2026-11-27 12:30~ KST · Claude Code(클라우드 세션 + 사용자 PC VM) · 구현(FT-FEAT-008 보완) + 커밋

- 브랜치/HEAD/dirty: feature/seat-management / 시작 `a91e6c5` + FT-FEAT-008 미커밋 → 2단계만 커밋 `feat: improve table seating and room management UX`. push 없음. 미추적 SQL 불변
- 한 일: ① 서버 `requestSeat.extraChips` → 사전 검사(`checkRebuy`) 후 착석 요청 + 연결된 리바이(`seatRequestId`). 착석 승인 처리 안에서만 연결된 리바이를 결정하고(`resolveRebuyRequest(..., viaSeat)`), 승인 실패·거절·취소·퇴장·복구 누락 시 `dropOrphanRebuys`로 미지급 취소. 방장은 착석과 칩이 즉시 반영. 스냅샷에서 연결된 리바이는 착석 요청의 `extraChips`로 보이고 별도 리바이 목록에서는 빠짐 ② `handSeats`(핸드 시작 좌석) 저장·스냅샷·복구 ③ 웹: 바이인 금액 시트(보유~보유+한도, 프리셋), 승인 패널 한 줄, 참여 상태 문구, 메뉴 칩 추가 숨김 조건, 칩 초기화 안내(새 경기 준비·설정 편집기 `existingRoom`), `handStatus.ts`·`PokerTable` 핸드 좌석 우선 표시 ④ `SeatPanel.tsx`·`seat-panel.test.cjs` 삭제, `RebuyButton` 제거, 검증 조건은 `table-seating.test.cjs`로 이전 ⑤ E2E 3종 조작 경로 갱신 및 테이블 UX E2E 확장
- 실행한 테스트: 클라우드 Node 24 — tsc 0, 서버 323/323, 모바일 86/86, 인원 26/26, 좌석 29/29, 테이블 UX 43/43, 4인 7핸드 16/16. VM Node 22(사용자 작업본 반영 후) — tsc 0, 서버 323/323, 모바일 86/86. 작업본과 검증본의 파일 해시 대조
- 미실행·미검증: Windows Node 24(스크립트만 준비), 실기기·모바일·네이티브, 배포, 실제 서비스 저장본. FT-UI-008로 넘긴 UI 6건
- 검수 요청 사항: 연결된 리바이가 지급될 수 있는 경로가 착석 승인 성공 하나뿐인지(`lobby.ts` 좌석 처리 블록, `broadcast`의 고아 정리), `extraChips`의 사전 검사와 방장 경로, `handSeats` 복구 대체 동작, 이전된 테스트 13+1건이 원래 조건을 유지하는지(`table-seating.test.cjs` 각 테스트 이름의 [원래 테스트])
- 승인 대기: push, 3단계 착수, Windows 테스트 실행 결과 확인

### 2026-11-27 13:04~ KST · Claude Code(클라우드 세션 + 사용자 PC VM) · 구현(FT-FEAT-009, 3단계)

- 브랜치/HEAD/dirty: feature/seat-management / `08e8ef0` / dirty(FT-FEAT-009 미커밋 + 미추적 SQL). push·커밋 없음
- 한 일: 서버 `preActions.ts`(신규)·`lobby.ts`(`preActions` 상태·`preAction` 메시지·`syncGame`에서 자동 액션 전 실행·스냅샷 본인 예약·체크포인트·재시작 시 실행), 공통 프로토콜(`preAction`·`LobbyRoom.preAction`·`PRE_ACTION_INVALID`), 웹 `ActionBar`·`RaisePanel`·`RaiseGauge`(신규)·`betting.ts`(프리셋·범위·변환·검증·게이지 계산)·`GameScreen`(액션 바와 패널 연결, 입력이 타이머 갱신으로 초기화되지 않게)·`RoomClient`·`useRoom`·`App`·E2E fixture
- 실행한 테스트: 클라우드 Node 24 — tsc 0, 서버 336/336, 모바일 95/95, 베팅 E2E 25/25, 인원 26/26, 좌석 29/29, 테이블 UX 43/43, 4인 7핸드 16/16. VM Node 22(작업본 반영 후) — tsc 0, 서버 336/336, 모바일 95/95. 작업본·검증본 해시 일치
- 미실행·미검증: Windows Node 24(`run-windows-checks-ft009.cmd` 준비), 실기기 터치 드래그·모바일 키보드·백그라운드 앱 전환(서버 유지 로직은 재접속 테스트로 확인), 배포
- 검수 요청 사항: `runPreActions`가 `syncGame` 안에서 자동 액션 전에 실행되는지와 실패 시 재시도하지 않는지, 예약이 다른 플레이어에게 새지 않는지, 프리셋 보정과 엔진 총액 일치(`betting-presets.test.ts`), `game-ui.test.cjs`·`betting.test.ts` 변경이 조건을 약화하지 않았는지
- 승인 대기: 커밋(메시지 미정), 확인 필요 3건(FOLD 예약 시 체크 가능하면 체크할지, 차례 도달과 동시에 온 예약 즉시 실행, 프리셋 기준 해석)

### 2026-11-28 KST · Codex · 독립 검토 후 보완/단일 커밋
- Claude 검토 P0 없음/P1 1건, Claude 코드·문서 수정 없음은 사용자 전달. 기존 구현 25개 파일을 보존하고 보완 7개 파일 추가(총 32개), SQL 제외.
- 추가 파일: server holdem/potDisplay.ts·test/pot-display.test.ts, mobile services/equitySeed.ts·equityScheduling.ts, test/fixtures/equity-before-ft010.ts, scripts/compare-holdem.cjs·benchmark-equity.cjs. 기존 4단계 파일의 표시/확률/테스트/문서 보완. 전체 목록은 해당 커밋 git show --stat.
- 검증: 서버357/모바일120/정보25 및 기존 E2E 전부 PASS, 4,000핸드/20,000평가 원본 비교 PASS. 실패 이력과 명령은 testing 최신 절. 보완 전 정산·finish·평가기 해시 불변.
- 이관/미검증: 4절 참조. 이번 단계 미해결 P0/P1 없음. 사용자 지시대로 단일 로컬 커밋, push·배포·DB·실사용 접근 없음.

## 2026-11-28 Codex FT-FEAT-011 독립 검증 결과

- 기준: feature/seat-management @ 9c32875, 비교 8cb9dfa. 제품 코드 미수정·커밋/push/배포/운영 접근 없음. **5단계 완료 보류, 보완 대기**. 상세 [독립 검증 보고서](../ft-feat-011-independent-review.txt).
- Windows Node 24.19.0: typecheck 3 workspace, 서버377/377, 모바일126/126. social30/30(외부 보강32), information25, betting30, capacity26, seat29, table UX43, 4인7핸드/결과16/16 통과. input 원본은 기존5번째 설정 입력 누락으로 실패; 외부 복사본 보완 후 기존조건 유지 통과.
- P2 재현: 재접속 채팅 중간 누락(FT-BUG-012), 래빗8초 연장 후 인원부족/재착석으로 약3초 축소(013), 가로 키보드에서 채팅 상단 잘림(014), 양쪽 자발공개 후 복기 출처 메타데이터 소실(015). 수정 안 함. P0/P1 확인 없음.
- 카드 원문 비인가 유출은 검사 시나리오에서 발견 없음. 기본5/8초·지연 인증 경계·재시작·방장퇴장·방삭제 추가 검사. 실제 기기/실사용 인증·DB·혼합버전 E2E 미검증.
- 20인/누적10복기 CALL 전체방3192374 bytes. 6인 평균 리뷰4.802→8.082KB, 마지막10개 수신자별+36.399KB. 상세요청/계정별캐시/revision/구버전협상 설계는 보고서7절. 최적화 구현 안 함.
- 추가 도구/로그 C:/Users/jwseo/Documents/ChatGPT/앱/ft011-*; 기존 .qa-web 산출물. 기존 미추적SQL SHA256 89CCBA7A1054846E1689020E39045B91736B9996C9CE96BAC1B5695A06F63C49 불변. 6단계 미착수. 다음 작업은 사용자 지시 후 문제 수정/재검증.
