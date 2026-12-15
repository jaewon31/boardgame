# 아키텍처와 보안 경계

확인: 2026-11-17(구조), 2026-12-03(화면 표시 계층 추가, feature/seat-management). 배포 상태는 [현재 상태](PROJECT_STATUS.md).

```mermaid
flowchart LR
  W[Expo Web / PWA] -->|인증·프로필·친구| S[Supabase Auth / RLS / RPC]
  N[Expo Android / iOS] -->|인증·프로필·친구| S
  W -->|WSS 게임 / HTTPS 전적| G[Node HTTP + WebSocket]
  N -->|게임 / 전적| G
  G -->|토큰·세션·친구 확인| S
  G --> Q[(SQLite 상태 checkpoint)]
  G --> T[(SQLite 전적)]
  C[Cloudflare Pages 정적 웹] --> W
  R[Railway 실행 환경] --- G
```

호스팅은 저장소 배포 설계이며 실제 배포 버전 일치를 뜻하지 않는다.

## 책임 및 데이터 흐름

1. [앱 진입](../apps/mobile/App.tsx)이 계정/홈/방을 구성한다. screens와 components는 표시·입력 담당. 플랫폼별 .web.ts/.web.tsx와 기본 파일로 웹/네이티브 경로를 분리한다.
2. [useAccount](../apps/mobile/src/hooks/useAccount.ts), [anonymousSession](../apps/mobile/src/services/anonymousSession.ts)이 세션 재사용 또는 익명 가입, 닉네임 온보딩을 수행한다. 기존 계정 표식/복구 실패를 새 UUID 생성으로 숨기지 않는다. 웹 저장과 네이티브 SecureStore 경로는 분리된다.
3. [RoomClient](../apps/mobile/src/services/RoomClient.ts), [useRoom](../apps/mobile/src/hooks/useRoom.ts)이 생성/참가/행동을 전송한다. [index](../apps/server/src/index.ts), [http](../apps/server/src/http.ts), [lobby](../apps/server/src/lobby.ts)가 HTTP/WS·방·권한·타이머를 처리한다. [accountSession](../apps/server/src/accountSession.ts)은 토큰/현재 세션을 확인한다. 사용자 제공 ID를 권한 근거로 신뢰하지 않는다.
4. 서버가 방별 착석 정원 2~10명(기본 6)·입장 20명·물리적 좌석 10개를 구분하고 차례·금액·방장 설정 권한을 검증한다. [hand](../apps/server/src/holdem/hand.ts)가 덱·패·팟·정산을 관리한다. [공통 프로토콜](../packages/shared/src/index.ts), [홀덤 타입](../packages/shared/src/holdem.ts)의 구·신 호환성을 유지한다.
5. 재접속/활성화 시 인증된 currentRoom으로 최신 참여 상태를 복원한다. 웹 [sessionStore](../apps/mobile/src/services/sessionStore.web.ts)는 방 토큰을 영구 저장하지 않는다. 명시적 퇴장과 단절을 구분하며 기본 좌석 보존은 [config](../apps/server/src/config.ts)의 300000ms다.
6. [stateStore](../apps/server/src/stateStore.ts)는 방/핸드/최근 리뷰 checkpoint를 저장한다. 개발은 STATE_DB_PATH 없이 메모리 실행 가능하지만 운영은 경로 필수다. 비공개 패도 저장되므로 외부 공개 금지. nextHandAt 자체는 checkpoint 미포함이다.
7. 종료 핸드는 [FriendStatsStore](../apps/server/src/FriendStatsStore.ts)에 중복 핸드 ID 없이 집계된다. [friendStatsApi](../apps/server/src/friendStatsApi.ts)는 유효 세션과 수락된 친구를 검사하고 본인-친구 숫자 통계를 응답한다. P2 두 친구 비교는 동일 사용자 토큰으로 can_compare_friend_stats RPC의 세 수락 관계를 확인한 뒤 기존 SQLite compare를 호출한다. 신규 RPC 자체도 JWT authenticated 역할과 006의 read_account_session으로 최신 세션을 검사한다. postgres owner와 제한된 ACL을 사용하는 SECURITY DEFINER이며 서버는 publishable key만 허용한다. 신규 RPC는 [SQL 초안](../supabase/drafts/007_friend_stats_permission.sql)이며 운영 미적용이다. 클라이언트 통계 업로드 경로는 없다.

## 2026-11-27 인원·저장 호환성

공통 capacity.ts의 10개 위치·기본 정원 6·입장 20을 분리한다. create.maxPlayers와 방별 maxPlayers는 착석 한도, snapshot.seatCount는 물리 좌석, maxMembers는 입장 한도다. 승인 대기 요청은 정원 슬롯을 예약한다. checkpoint 버전 1·SQLite 스키마는 유지하고 maxPlayers 누락은 6으로 복구한다. seatLayout 6과 10은 모두 고정 좌석으로 취급해 기존 ID·관전자·요청·딜러를 보존한다. 새 저장본의 구 서버 역방향 복구는 지원하지 않으며 [인계](ai/HANDOFF.md)의 한계를 확인한다.

## 기록·오디오·보안

[Supabase migrations](../supabase/migrations/)는 프로필·친구·최신 세션의 RLS/RPC를 정의한다. 방 상태를 Supabase로 동기화하지 않는다. 파일 존재는 운영 적용 증거가 아니다.

[reviewFor](../apps/server/src/holdem/review.ts)는 공개 기록에 조회자 본인의 패만 보충한다. [HandReview](../apps/mobile/src/components/HandReview.tsx)는 최근 10핸드/핸드당 150이벤트를 소비한다. 누적 전적이 전체 액션 영구 보관을 뜻하지 않는다. 다른 사람의 미공개 패 필터는 서버 책임이다.

[cardPresentation](../apps/mobile/src/services/cardPresentation.ts), [audioScheduler](../apps/mobile/src/services/audioScheduler.ts), [useGameAudio](../apps/mobile/src/hooks/useGameAudio.ts)는 서버 이벤트/기한과 시각·사운드를 연결한다. 재접속은 오래된 사운드 재생이 아니다.

[origins](../apps/server/src/origins.ts)의 Origin 허용 정책과 JWT/세션/친구 검증을 함께 유지한다. Origin 없는 native도 인증이 필요하다. 토큰을 URL에 넣거나 비밀키를 공개 번들에 넣지 않는다. 단일 서버·SQLite 볼륨이므로 단순 replica 확대는 지원 설계가 아니다. 백업/운영/승인은 [웹 배포 절차](web-deployment.md) 참조.

## 2026-11-28 게임 정보·쇼다운 표시 분리

- shared handEvaluation.ts: 기존 서버 평가 알고리즘을 그대로 공유하고 점수·이름·선택한 5장 반환. server cards.ts는 덱 생성/보안 셔플만 소유하고 evaluate를 재수출한다.
- server holdem/pots.ts: 정산의 기여 단계·승리 자격·미콜/자격 없는 단계 반환. hand.finish와 hand.viewFor가 같은 분해를 사용한다. view에 optional potDetails/allInShowdown/turnDurationMs를 추가하고 lobby snapshot에 serverNow를 추가한다. checkpoint version 1 및 DB 스키마는 그대로다.
- mobile services/gameInformation.ts: 현재 족보·공개 승자 5장·서버 시계 투영/턴 표시. showdownEquity.ts: 공개 whitelist, 전수/몬테카를로, 팟별 승리·공동 1위·지분, 협력적 비동기 실행·세대별 취소. 서버와 정산은 확률 모듈을 참조하지 않는다.
- components/GameInformation.tsx: CurrentHandLabel, TurnTimer, PotDetails, AllInEquity, WinningFive. PokerTable이 조합하고 GameScreen은 서버 기준 남은 시간을 제공한다. 최종 그래픽/오디오/칩 이동과 분리한다. [정책·호환성](decisions.md#2026-11-28--4단계-ft-feat-010-게임-정보쇼다운).

## 2026-11-28 독립 검토 후 표시 모델/확률 실행 보완

정산 pots.ts/finish는 그대로 두고 server holdem/potDisplay.ts를 추가한다. 진행 베팅과 확정 팟, 올인 한도 및 동일 승리 자격의 표시 통합, 반환 제외 header total, 원시 settlementIndexes와 winnerIds를 제공한다. optional potDisplay만 추가하고 원시 필드·checkpoint/DB는 그대로다. 2026-12-14 8-2 R3: `hand.finish`가 확정 지급액을 `pots[i].awards`(선택, `winnerIds`와 같은 순서)로 기록하고 view·checkpoint에 복사한다. 정산 로직은 그대로이고 필드가 없는 이전 checkpoint도 복원된다. 클라이언트 `tableMotion.awardFlights`가 지급 칩 금액에만 사용한다. 클라이언트 팟 상세·승자 번호·승률이 같은 표시 팟을 소비한다. equitySeed.ts는 공개 정규화·결정적 PRNG/균일 위치 선택, equityScheduling.ts는 웹 MessageChannel/호환 timer·자원 정리만 담당한다. 기존 evaluator와 서버 공개/진행/정산에는 확률 계산이 연결되지 않는다.

## 2026-11-28 5단계 소셜·복기 (FT-FEAT-011)

- server lobby.ts `handleSocial`: 채팅(방 메모리 `chat`/`chatSession`, 체크포인트 제외)·리액션(저장 없음)·래빗 헌팅·카드 공개 요청을 인증된 멤버십으로만 처리한다. 채팅·리액션은 전체 스냅샷·저장 없이 `relay`로 작은 메시지만 보내고, 거절은 `requestRejected`로 조용히 알린다. 래빗 연장은 기존 next-hand 타이머를 취소 후 한 번 다시 예약한다.
- server holdem/hand.ts: 덱을 소비하지 않는 `rabbitCards()`, 정산 후 `showCard()`/`shownCards`, 복기용 구조화 액션·블라인드·시작 스택 기록. 진행·정산 로직은 그대로다.
  - 2026-12-01 FT-UI-026: 자발 공개를 테이블 상태 `visible`(숨기기·재공개 가능)과 복기 이력 `shown`으로 나눴다. `setShownCards(id, indexes, shown)`가 한 요청을 한 revision으로 처리하고, 게임 공개(쇼다운 승자·올인·`revealCards`)는 숨길 수 없다. `viewFor`는 테이블용, `reviewFor`는 이력 기준. lobby는 `setShownCards` 메시지를 `handleSocial`에서 같은 핸드·정산 검사로 받고 `cardVisibility: true`로 지원을 알린다. [완성 결정](decisions.md#2026-12-01--카드-공개숨기기재공개-서버-변경과-뒤집기-효과음-사용자-승인--ft-ui-026-완성).
- mobile RoomClient: 채팅 페이지 병합(seq), 리액션 중복 제거·만료, 래빗 카드(요청자 전용) 상태, 클라이언트 측 빈도 제한. services/social.ts·handReview.ts는 순수 표시 모델, components/TableChat·Reactions·HandReview는 표시, hooks/useRevealMotions는 정산 후 새로 보인 카드의 뒤집기만 만든다. PokerTable은 hook 없이 이 상태를 받아 그린다. [정책·호환성](decisions.md#2026-11-28--5단계-ft-feat-011-부가-기능).

## 2026-11-28 FT-FEAT-011 보완: 다음 핸드 확정 시각·복기 색인

- lobby.ts: 정산된 핸드마다 `nextHandDue`(메모리)를 두고, `scheduleNextHand`는 그 시각 이전이면 그대로 쓴다(타이머 취소·재예약과 분리). 래빗 요청 창은 종료 + 8초 고정.
- 복기 전송: 연결별 `reviewIndex` 플래그(입장 요청)에 따라 스냅샷에 `handReviewIndex`만 넣고, 상세는 `handReview` 요청으로 `reviewFor(saved, member.id)`를 보낸다. 클라이언트 RoomClient가 핸드 ID·revision 캐시와 채팅 seq 캐시(보이는 연속 구간)를 관리한다.

## 2026-12-03 화면 표시 계층(디자인 시스템)

표시 전용이며 게임 규칙·좌석·타이밍을 결정하지 않는다. 상세 [디자인 시스템](table-mate-design-system.md).

- 토큰: [tokens](../apps/mobile/src/design/tokens.ts)(색·서체·간격·`radius.button` 5), [actionFinish](../apps/mobile/src/design/actionFinish.ts)(버튼 톤 `GEM_LOOKS`·`BUTTON_FACE`, 레이즈 시트·게이지), [functionIcons](../apps/mobile/src/design/functionIcons.ts)(아이콘 23종·아이콘 버튼 룩).
- 버튼(6-5-1, 한 가지 면): [GemSurface](../apps/mobile/src/design/GemSurface.tsx)의 `FaceSvg`/`ButtonFace`를 모든 버튼이 그린다 — `GemSurface`·[TableButton](../apps/mobile/src/design/TableButton.tsx)·액션 바, [MetalIcon](../apps/mobile/src/design/MetalIcon.tsx)의 `MetalIconButton`·`MetalLabelButton`(`MetalFrame`), [components](../apps/mobile/src/design/components.tsx)의 `Button`·`ActionSurface`와 [ActionButton](../apps/mobile/src/components/ActionButton.tsx). 웹 확인 창([platformUI.web](../apps/mobile/src/services/platformUI.web.tsx))도 `TableButton`. 네이티브 `Alert`는 OS가 그린다.
- 테이블 기준 좌표: [tableSkins](../apps/mobile/src/design/tableSkins.ts)·[tableStage](../apps/mobile/src/services/tableStage.ts)·[betPlacement](../apps/mobile/src/services/betPlacement.ts)·[playerPanel](../apps/mobile/src/services/playerPanel.ts). 메뉴·모달·키보드·액션·상태 변화가 이 좌표를 바꾸지 않는다([테이블 절대 고정 정책](decisions.md#테이블-절대-고정-정책-2026-12-01-사용자-지시-모든-인게임-ui-필수-원칙)). 회귀 검사는 `scripts/test-unified-buttons.cjs`(HEAD 대비 좌표 비교)·`test-ingame-ux.cjs`.

## 2026-12-14 9-1 친구 접속 상태·직접 게임 초대 (Claude Code, 미커밋)

- 연결: 앱은 로그인 계정당 같은 `/lobby`에 **접속 상태 연결**을 하나 더 연다([presenceClient](../apps/mobile/src/services/presenceClient.ts), [usePresence](../apps/mobile/src/hooks/usePresence.tsx)). 방 연결(`RoomClient`)은 그대로다. 접속 상태 연결은 `presence`·`gameInvite`·`inviteResponse`·`ping`만 받고 방 요청은 거부하며, 방 연결은 접속 상태 요청을 거부한다.
- 서버: [presence.ts](../apps/server/src/presence.ts)가 계정별 연결·감시 친구 목록·마지막 상태·열린 초대를 메모리에 둔다. [lobby.ts](../apps/server/src/lobby.ts)는 인증(재검증·만료·세션 불일치)을 회원 연결과 같은 방식으로 적용하고(`authOwner`), 방 브로드캐스트·회원 제거·연결 끊김 표시·정지 방 종료에서 `touch`를 호출한다. 친구 관계는 [friendDirectory.ts](../apps/server/src/friendDirectory.ts)가 사용자 본인 토큰으로 Supabase `list_friends`를 읽어 accepted만 쓴다(신규 RPC 없음). `friends` 옵션이 없으면 기능이 꺼지고 구버전 서버처럼 `INVALID_REQUEST`로 응답한다.
- 데이터: 상태·초대는 DB·SQLite에 저장하지 않고 재시작 시 복원하지 않는다. 초대 수락은 방 코드만 돌려주고 입장은 기존 `join` 요청이 처리한다. 상세 [9-1 검증](verification/9-1/README.md).
- 최종(2026-12-15): 9-1 조건부 완료(로컬 범위), FT-FEAT-016·017 VERIFIED. 구조 변경 없음. 실제 Supabase·실기기 검증은 10단계.
- R5(2026-12-14): presence `sync`(방 밖 `presence` 요청)도 시작 시 `inviteList`를 보낸다. 클라이언트는 응답 대기를 `answering`으로 공개하고, 오류 뒤 목록에 남은 초대의 대기를 해제한다. 대화상자는 이 상태로 버튼을 비활성화한다. [9-1 R5](verification/9-1/r5/README.md)
- R4(2026-12-14): presence `resume`은 조회 실패 시 `new` 소켓에 빈 전체 상태를 보내고, 소켓이 `ready`이면 받은 초대 전체 목록 `inviteList`를 보낸다. 클라이언트는 등록된 소켓의 `inviteList`로 카드를 교체한다. [9-1 R4](verification/9-1/r4/README.md)
- R3(2026-12-14): 상태 프레임은 lobby `send()`의 전달 결과로만 소켓 상태(`new`/`ready`/`resync`)를 바꾸고, 인증 복구(`applyVerified`, 차단 기록 있음) 시 presence `resume`이 새 조회 후 전체 상태를 보낸다. 생성 중인 초대는 `pendingOf`에 쌍으로 등록되어 `revokeMissing`이 무효화한다. `abandonJoin`은 수신자 계정 확인. [9-1 R3](verification/9-1/r3/README.md)
- R2(2026-12-14): 초대 입장은 `joinInvite{inviteId}`(방 코드 없음) → lobby가 내부 `join`으로 변환 → `prepareJoin`(입장 연결 토큰의 단독 친구 조회) → 동기 재검사(소켓·인증 `validUntil`·로그인 일치·인계 `inviteJoins`/`supersededLogin`·멤버십) → `commitJoin` → 초대의 방 인스턴스 확인 → 기존 입장 경로 → `joined`(코드 최초 공개) → `joinSettled`. 수락(`inviteResponse`)은 조회·코드 없이 동기 처리. 상태는 범위별 `refresh`(진행 조회 병합) 1회 완료마다 `publish` 1회(새 연결 전체·기존 연결 변경분), 3초 내 동기화는 범위당 일회성 지연 조회. [9-1 R2](verification/9-1/r2/README.md)
- R1(2026-12-14): presence 상태는 **계정+로그인 범위** 단위다(탭들이 친구 읽기 1회·표시 상태 공유). 상태 전송은 매번 새 친구 읽기로 허가되고, 읽기 순번·회수 기록으로 늦은 응답이 삭제된 짝을 되살리지 못한다(`friendPresence.removed`로 표시 회수). 초대 입장은 `join.inviteId` → `prepareJoin`(새 읽기) → 동기 `commitJoin`(방 인스턴스 id·만료·미입장·정원) → 기존 입장 경로 → `joinSettled`(실제 입장 시에만 `accepted`). 방 인스턴스 id는 lobby의 `WeakMap<Room,string>`. [9-1 R1](verification/9-1/r1/README.md)
