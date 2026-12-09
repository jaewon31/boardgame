# AI 작업 인계 (Claude Code ↔ Codex)

다음 작업자(현재 **Codex**)가 이 문서와 `git status`만으로 바로 이어갈 수 있게 정리한 단일 인계 기록이다. 공통 규칙은 [AGENTS.md](../../AGENTS.md), 작업 항목 상태는 [체크리스트](../DEVELOPMENT_CHECKLIST.md)가 기준이다. 상세 정책·근거는 여기에 복제하지 않고 원본 문서로 연결한다. 2026-12-03 이전의 긴 인계 기록(1~5단계, 6-1~6-4 경과, 멀티플레이 안정화 표, 과거 브랜치·백업 정보)은 커밋 `bfbb8c6`의 이 파일에 그대로 있다(`git show bfbb8c6:docs/ai/HANDOFF.md`).

**최신 인계 (2026-12-09) · 7-2-3 마감: FT-BUG-031 VERIFIED(사용자 최종 승인 · Codex 최종 CONDITIONAL PASS, R2-01·02 PASS · 잔존 조건 승인 · 커밋 `perf: reduce repetitive diagnostic logging` · feature/seat-management push(배포 없음) · FT-BUG-032 BACKLOG · 7-2-4 승인 대기)** 9절 첫 기록과 [검증 자료 15절](../verification/7-2-3/README.md#15-최종-마감-codex-최종-검증-conditional-pass--사용자-승인-verified-2026-12-09)·[testing.md 마감](../testing.md#7-2-3-최종-검증-요약마감-2026-12-09-ft-bug-031-verified)을 먼저 본다.

**이전 인계 (2026-12-09) · 7-2-3 R723-R2-01·02 C02 재보완(FT-BUG-031 IMPLEMENTED 유지 · 미커밋 · Codex 재검증 → 사용자 승인 대기 · FT-BUG-032 BACKLOG 유지)** 9절 둘째 기록과 [testing.md R2](../testing.md#7-2-3-c02-재보완-r723-r2-0102-2026-12-09-codex-2차-검증-fail-후-claude-code)·[검증 자료 14절](../verification/7-2-3/README.md#14-r723-r2-0102-c02-재보완-codex-2차-검증-fail-후-2026-12-09)을 먼저 본다.

**이전 인계 (2026-12-09) · 7-2-3 R723-C01~C04 보완(FT-BUG-031 IMPLEMENTED 유지 · 미커밋 · Codex 재검증 → 사용자 승인 대기 · FT-BUG-032 등록)** 9절 셋째 기록과 [testing.md R723-C](../testing.md#7-2-3-보완-r723-c01c04-2026-12-09-codex-독립-검증-fail-후-claude-code)·[testing.md 7-2-3](../testing.md#2026-12-09-7-2-3-ft-bug-031-진단-로그-최적화-claude-code)·[검증 자료](../verification/7-2-3/README.md)를 먼저 본다.

**이전 인계 (2026-12-09) · 7-2-2 마감: FT-BUG-030 VERIFIED(사용자 최종 승인 · Codex 최종 CONDITIONAL PASS, R722-R2-01 PASS · 잔존 위험 승인 · Windows·로컬 Chrome·실제 React 로딩 모형·집중 회귀 검증 범위 · 커밋 `perf: defer audio initialization and suspend idle scheduler` · feature/seat-management push(배포 없음) · 실기기 미검증)** 제품 코드 추가 수정 없음. 실기기 후속은 [실기기 체크리스트 10절](../seat-playtest-checklist.md#10-효과음오디오-7-2-2-후속-실)(7-5, 미실행). Codex 3라운드 자료를 [보존본](../verification/7-2-2/README.md#codex-독립-검증-자료-codex)에 추가. **다음: 7-2-3 진단 로그 최적화 — 착수 대기(사용자 지시 전 미착수).** 9절 첫 기록과 [최종 요약](../testing.md#7-2-2-최종-검증-요약마감-2026-12-09-ft-bug-030-verified)을 먼저 본다.

**이전 인계 (2026-12-08) · 7-2-2 R722-R2-01 보완(Codex 2차 FAIL 후속, FT-BUG-030 IMPLEMENTED 유지 · 미커밋 · Codex 재검증 → 사용자 승인 대기)** 9절 첫 기록과 [testing.md R2](../testing.md#2026-12-08-7-2-2-r722-r2-01-보완-codex-2차-재검증-후속-claude-code)를 먼저 본다.

**이전 인계 (2026-12-08) · 7-2-2 R722-01~03 보완(Codex FAIL 후속, FT-BUG-030 IMPLEMENTED 유지 · 미커밋 · Codex 재검증 → 사용자 승인 대기)** 9절 첫 기록과 [testing.md R722](../testing.md#2026-12-08-7-2-2-r722-0103-보완-codex-독립-검증-fail-후속-claude-code)를 먼저 본다.

**이전 인계 (2026-12-08) · 7-2-2 FT-BUG-030 오디오 초기화·자원·유휴 tick 최적화 구현(IMPLEMENTED · 미커밋 · Codex 독립 검증 → 사용자 승인 대기)** 9절 첫 기록과 [testing.md 7-2-2](../testing.md#2026-12-08-7-2-2-ft-bug-030-오디오-초기화자원유휴-tick-최적화-claude-code)·[검증 자료 보존본](../verification/7-2-2/README.md)을 먼저 본다. 7-2-3 진단 로그는 미착수. 커밋·push·배포는 별도 승인.

**이전 인계 (2026-12-08) · 7-2-1 마감: FT-BUG-029 VERIFIED(사용자 최종 승인 · Codex 독립 검증 PASS · 로컬 검증 범위 · 커밋 `perf: reduce unnecessary client rendering and clock updates` · feature/seat-management push(배포 없음) · 실기기 미측정)** R656-03·R71-04 렌더링 부분 완료. 다음은 7-2-2 오디오 초기화 최적화(사용자 지시 후 착수), 7-2-3 진단 로그 미착수. 커밋·push·배포는 별도 승인. 9절 첫 기록과 [최종 요약](../testing.md#7-2-1-최종-검증-요약마감-2026-12-08-ft-bug-029-verified)·[검증 자료 보존본](../verification/7-2-1/README.md)을 먼저 본다.

**이전 인계 (2026-12-08) · 7-2-1 FT-BUG-029 App 루트 렌더링 최적화 구현(IMPLEMENTED 단계)** 아래 9절 해당 기록과 [testing.md 7-2-1](../testing.md#2026-12-08-7-2-1-ft-bug-029-app-루트-렌더링-최적화-claude-code)을 먼저 본다.

**이전 인계 (2026-12-08) · 7-1 후속 CI·테스트 환경 정비 마감(사용자 승인 · Codex F71 최종 재검증 PASS · FT-BUG-017·028 VERIFIED · FT-TEST-013 체크리스트 작성 VERIFIED/실기기 미실행 · FT-OPS-013 VERIFIED(Actions 025a047 두 워크플로 success) · 커밋 `test: stabilize regression checks and enable feature branch CI`(025a047, feature/seat-management push, 배포 없음) · 자료 [보존본](../verification/7-1-followup/README.md))** 제품 코드 변경 없음. FT-BUG-017 runout 검사를 구조적 카드 위치 검사로 교체, FT-BUG-028 하트비트 검사를 이벤트 기반으로 재작성(정상 pong 무재연결 검사 추가), FT-OPS-013 CI push 대상에 `feature/**` 추가 — 셋 다 IMPLEMENTED. FT-TEST-013 [실사용·실기기 체크리스트](../seat-playtest-checklist.md)를 7-3 중간·7-5 실기기·7-7 종합으로 재구성(전 항목 미실행). 검증 도구 편입: `apps/server/test/deep/engine-oracle.ts`·`deep/process-restart.test.ts`(수동 심층), `settlement-commit` R4 6개·`storage-format` 3개(기본 회귀), `test/support/slow-timers.mjs`, `crash-server.ts` `CRASH_NTH`·`CRASH_ARMED`. 서버 514/514·모바일 190/190·오라클 2,000핸드 PASS·재시작 8/8. 테스트 단계·명령은 [testing.md 테스트 단계](../testing.md#테스트-단계-2026-12-08-7-1-후속-정리), 결과는 같은 문서 끝 절. Codex 집중 검증 대상: 위 테스트 변경 파일과 두 워크플로. **이후 Codex 검증 발견 F71-01~03 보완 완료**(하트비트 close 대기 4초 제한, PWA 체크리스트 정원, 재시작 검사 타이머·정리 순서) — [testing.md](../testing.md#2026-12-08-codex-독립-검증-발견-사항-보완-f71-0103-claude-code), 해당 부분 집중 재검증 대기.

**이전 인계 (2026-12-08) · 7-1-1 FT-BUG-027 VERIFIED** 2026-12-08 사용자 최종 승인(Codex 4차 집중 독립 검증 PASS). 칩 한도·방 단위 장애 격리·정산 확정과 전적 멱등 재처리를 로컬 커밋 `fix: ensure chip settlement integrity and room fault isolation`으로 기록하고 `feature/seat-management`에 백업(배포 없음). 다음은 7-1 후속 정리([체크리스트 9절](../DEVELOPMENT_CHECKLIST.md#9-남은-작업-순서-2026-12-03-사용자-결정-codex-인계-기준)). 검증 근거는 [최종 요약](../testing.md#7-1-1-최종-검증-요약마감-2026-12-08-ft-bug-027-verified)·[검증 자료 보존본](../verification/7-1-1/README.md).

**이전 인계 (2026-12-07) · FT-UI-034 VERIFIED** 2026-12-07 사용자 최종 승인: A2 디자인과 실제 화면 적용을 확정하고 6단계 전체 디자인 작업을 완료 처리했다. FT-UI-034 VERIFIED(승인·로컬 검증 범위). 설치형 PWA 아이콘 갱신 및 네이티브 실기기 검증은 FT-TEST-013에 미실행 상태로 유지한다. 타입·모바일186·디자인48·무광85·웹39파일·30개 화면 통과. 최종 승인 커밋명 `feat: finalize Table Mate A2 branding and phase 6 design`(부모 db96f54), 정확한 로컬·원격 해시는 git log/ls-remote로 확인. 사용자 승인 범위는 이 브랜치 백업까지이며 배포·main 병합·서버·DB 변경은 금지. [상세](../brand-a2-implementation.md).

**이전 인계 (2026-12-06)** · 6-5-6 FT-UI-028 사용자 최종 승인·Windows 로컬 검증 완료, 로컬 커밋 후 `feature/seat-management` push(배포 없음). 맨 아래 6-5-6 기록과 [testing.md 6-5-6](../testing.md#6-5-6-ft-ui-028-최종-디자인-통일ui-안정화)을 먼저 본다. 이전 기록(6-5-2~6-5-5)은 아래에 보존한다.

## 0. Codex가 처음 읽을 순서

1. [AGENTS.md](../../AGENTS.md) — 공통 규칙·승인 경계(커밋·push·배포·DB는 사용자 승인), 중복 기능·UI 점검 원칙.
2. 이 문서 1~8절.
3. [체크리스트](../DEVELOPMENT_CHECKLIST.md) 1절(운영 규칙)·**9절(남은 작업 순서)**·요약표.
4. [현재 상태](../PROJECT_STATUS.md) 맨 위 진행 줄과 기준점·배포 절.
5. [결정 기록](../decisions.md) — 최신 [2026-12-03](../decisions.md#2026-12-03--6-5-1-최종-승인-운영-방향-개발-순서-구현-담당-전환-사용자-지시), 게임 정책(아래 4절 링크).
6. [디자인 시스템](../table-mate-design-system.md) 맨 위와 6-5-1 절, [아키텍처](../architecture.md) 마지막 절(화면 표시 계층).
7. [테스트](../testing.md) 6-5-1 절, 배포 작업 전에는 [반복 배포 절차](../deployment-workflow.md).

## 1. 기준점 (2026-12-09 갱신)

| 항목 | 값 |
| --- | --- |
| 프로젝트 | **Table Mate / 테이블 메이트** (PLAY · LEARN · IMPROVE). 저장소·패키지·저장 키·초대 URL·PWA 정체성 등 시스템 식별자는 옛 이름(`boardgame`, `friends-table`) 유지 |
| 저장소 | `https://github.com/jaewon31/boardgame` · 작업본 `C:\Users\jwseo\Desktop\boardgame` |
| 작업 브랜치 | `feature/seat-management` (신규 브랜치 생성·전환은 사용자 승인) |
| 마지막 GitHub 백업 | 2026-12-09 7-2-3 마감 커밋 `perf: reduce repetitive diagnostic logging`(부모 1eff37c)과 후속 CI 기록 문서 커밋을 feature/seat-management에 push(배포 없음). 이전: 2026-12-09 7-2-2 마감 커밋 `perf: defer audio initialization and suspend idle scheduler`(부모 cc40c81)을 feature/seat-management에 push(배포 없음). 이전: 2026-12-08 7-2-1 마감 커밋 `perf: reduce unnecessary client rendering and clock updates`(부모 1ea3831)을 feature/seat-management에 push(배포 없음). 이전: 7-1 후속 마감 025a047과 후속 문서 커밋을 feature/seat-management에 push(Railway 트리거 0·PR 배포 꺼짐, Cloudflare Preview Idle 확인 후). 이전: 7-1-1 마감 6b1c80a(백업 전 원격 48a84f6); 실제 결과는 `git ls-remote origin refs/heads/feature/seat-management`로 확인 |
| 최신 로컬 커밋 | `docs: record 7-2-3 CI verification`(문서만) → d518e03 `perf: reduce repetitive diagnostic logging`(7-2-3 마감, Actions 두 workflow PASS, 부모 1eff37c `docs: record 7-2-2 CI verification`) → 이전: `docs: record 7-2-2 CI verification`(문서만, 부모 79249e0 `perf: defer audio initialization and suspend idle scheduler`, Actions 두 workflow PASS) → 79249e0의 부모 cc40c81 `perf: reduce unnecessary client rendering and clock updates`, 그 부모 1ea3831 `docs: record feature branch CI verification`, 그 부모 025a047 `test: stabilize regression checks and enable feature branch CI`, 그 부모 6b1c80a). 해시는 git log -1 |
| 남겨 둔 미추적 파일 | `.agents/`, `supabase/migrations/007_friend_stats_permission.sql` — 건드리지도 커밋하지도 않는다(007은 FT-OPS-002, 미적용) |
| 원격 `main` | `e230511` (운영 Railway 배포 소스). main 병합·push 금지(별도 승인) |
| 실제 서비스 배포 | 운영 Railway `@boardgame/server` = 2026-11-23 `main` `e230511`, Cloudflare Pages Production = `deploy/web-staging`(2026-12-02 읽기 전용 확인). **6-3 이후 UI(6-4·6-5-1)는 어느 환경에도 배포되지 않음** |
| 다음 단계 | **7-2-4는 사용자 승인 대기(미착수). 7-3 미착수.** FT-BUG-032 BACKLOG(7-3), 7-2-3 실기기·실제 네트워크 후속 [실기기 체크리스트 11절](../seat-playtest-checklist.md#11-연결-장애-진단-로그-7-2-3-후속-실)(미실행). 완료된 단계: 7-2-3 FT-BUG-031 VERIFIED(2026-12-09 사용자 최종 승인, 커밋 `perf: reduce repetitive diagnostic logging`·push, 배포 없음), 7-2-2 FT-BUG-030 VERIFIED(2026-12-09 사용자 최종 승인, 커밋·push 완료, Actions `79249e0` 두 workflow PASS, 배포 없음, 실기기 후속은 seat-playtest-checklist 10절), 7-2-1 FT-BUG-029 VERIFIED(2026-12-08), 7-1 후속 정리 마감(2026-12-08 승인). 남은 후속: FT-TEST-014, FT-OPS-014 두 SQLite 백업·복원, FT-TEST-015 자정 경계, FT-TEST-016 성능 측정, 검증 스크립트 편입) → 7단계 이후 순서(7-2 렌더·오디오, 7-3 인증, FT-TEST-013 실기기) |

## 2. 기술 스택·구조·실행

- 스택: Node 24(`>=24 <25`), npm workspaces, TypeScript ~6.0.3, Expo 58 / React Native 0.88.1 / React Native Web 0.21 / React 19.3, 서버는 Node HTTP + `ws` WebSocket + SQLite(상태 checkpoint·전적), Supabase(인증·프로필·친구 RLS/RPC). 버전 근거는 [testing.md](../testing.md) 맨 위 표.
- 구조: `apps/mobile`(Expo 앱: `src/screens`·`src/components`·`src/design`(토큰·공통 버튼)·`src/services`·`src/hooks`, `test/*.test.cjs` 단위, `test/browser/*` 브라우저 fixture), `apps/server`(`src/lobby.ts` 방·좌석·동기화, `src/holdem/hand.ts` 규칙·정산, `test/*.test.ts`), `packages/shared`(프로토콜·공통 타입·정원 상수), `supabase/`(SQL 이력), `scripts/`(빌드·브라우저 E2E·검사), `deploy/`(배포 예시), `docs/`.
- 설치: 저장소 루트에서 `npm.cmd ci` 한 번(Windows PowerShell은 `npm.cmd` 권장).
- 로컬 실행: 서버 `npm.cmd run server`(기본 포트 3000, 로비 `ws://127.0.0.1:3000/lobby`), 웹 `npm.cmd run web --workspace=@boardgame/mobile`(Expo web), Android 에뮬레이터는 [README](../../README.md) 절차. 앱 서버 주소는 `apps/mobile/.env.local`의 `EXPO_PUBLIC_GAME_SERVER_URL`/`EXPO_PUBLIC_WEB_GAME_SERVER_URL`.
- 웹/PWA 빌드: `npm.cmd run export:web --workspace=@boardgame/mobile` → `apps/mobile/dist`, 검사 `node scripts/check-web-release.cjs apps/mobile/dist`. Pages 빌드는 `npm.cmd run build:pages`(값은 배포 환경 파일에서 읽음, 배포 아님).
- 주요 테스트: `npm.cmd run typecheck`(전체), `npm.cmd test`(서버, 서버를 바꿨을 때), `npm.cmd run test --workspace=@boardgame/mobile`(모바일 단위). 브라우저 검사는 `node scripts/<이름>.cjs` — 버튼·레이아웃 `test-unified-buttons.cjs before|after|compare`, `test-design-system`·`test-menu-approval`·`test-ingame-icons`·`test-icon-preview`·`test-raise-panel-preview`·`test-raise-ingame`·`test-ingame-ux`, 게임 E2E `test-seat-e2e`·`test-social-e2e`·`test-game-e2e`·`test-table-ux-e2e`·`test-capacity-e2e`·`test-betting-e2e`, 화면 `test-p2-browser`·`test-input-browser`. 목록·기대값은 [testing.md](../testing.md).
  - 브라우저 검사는 **git에 없는 로컬 도구** `.qa-web/node_modules`(playwright·esbuild·sharp)와 설치된 Chrome을 쓴다(없으면 `PLAYWRIGHT_PATH`·`ESBUILD_PATH`·`CHROME_PATH`). 모두 127.0.0.1 로컬 서버·메모리 로비·실행별 테스트 토큰으로 격리되고 외부 요청을 막는다.
- 환경 설정 위치(값은 기록하지 않음, 모두 git 제외): 앱 `apps/mobile/.env.local`·`.env.preview.local`·`.env.pages-production.local`(`EXPO_PUBLIC_SUPABASE_URL`·`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`·`EXPO_PUBLIC_GAME_SERVER_URL`·`EXPO_PUBLIC_WEB_GAME_SERVER_URL`·`EXPO_PUBLIC_WEB_APP_URL`), 서버 이름 목록은 `apps/server/.env.example`(`PORT`·`HOST`·`WEB_ALLOWED_ORIGINS`·`STATE_DB_PATH`·`STATS_DB_PATH`·`SUPABASE_URL`·`SUPABASE_PUBLISHABLE_KEY` 등), 웹 릴리스 예시 `deploy/web-release.env.example`, 루트 `.env.example`.
- 배포 정책: push는 어떤 브랜치든 배포를 일으키지 않는다(Pages·Railway 자동 배포 끔, 2026-11-26 결정 — 이번 세션에서 설정 재확인은 안 함). 배포는 승인 후 수동으로만(`wrangler pages deploy … --branch <고정 브랜치>`, `railway up`에 서비스 ID 명시). 테스트 환경은 고정·재사용: 웹 `https://fix-multiplayer-stability.friends-table-staging.pages.dev` + Railway `friends-table-mp-test`/`boardgame-server-test` + 기존 테스트 Supabase + 기존 Volume `/data`. 운영 Supabase·Railway·Pages Production 변경, DB 초기화, main 병합은 각각 별도 승인. 상세 [AGENTS.md](../../AGENTS.md) 배포 절, [체크리스트](../DEVELOPMENT_CHECKLIST.md) 1.7·1.8절, [반복 배포 절차](../deployment-workflow.md).

## 3. 서비스 운영 방향 (2026-12-03 사용자 결정)

- 관리자가 승인한 인증된 지인만 이용하는 **폐쇄형 무료 홀덤**(가상 칩). 공개 홍보·광고·결제·후원·수익화 없음. GTO 학습 서비스·공개 서비스 확장은 현재 범위 밖(FT-FEAT-012 CANCELLED). 모바일 웹/PWA 우선, Android/iOS 호환 유지.
- **구현과의 차이(잔여 작업 FT-OPS-012, 확인 필요):** 계정은 익명 자동 생성 + 닉네임, 방 입장은 초대 코드(친구 관계 강제 없음)이며 관리자 승인 절차가 없다. 이번에는 인증·운영 정책을 바꾸지 않았다. [web-ad-monetization.md](../web-ad-monetization.md)는 과거 분석 기록(현재 계획 아님).

## 4. 확정 게임 정책 (원본 문서가 기준)

| 정책 | 원본 | 구현 확인(2026-12-03) |
| --- | --- | --- |
| 착석 2~10명(기본 6)·입장 20명·물리 좌석 10 | [decisions 2026-11-27 계획](../decisions.md#2026-11-27-확정-개발-계획과-정책-사용자-지시) | `packages/shared/src/capacity.ts` `TABLE_SEAT_COUNT 10`·`MAX_ROOM_MEMBERS 20`·`DEFAULT_MAX_PLAYERS 6` |
| 좌석 직접 선택·방장 승인(방장은 바로 앉기)·게임 중 승인은 다음 판부터 | 같은 절, [seat-management](../seat-management.md) | `test-seat-e2e` 통과 |
| 칩 추가(리바이) 요청·방장 지급 승인·한도, 순수익(칩 증감 순위표) | [decisions](../decisions.md) 리바이·순수익 항목 | `test-menu-approval`·단위 `rebuy-panel` 통과 |
| 연결 끊김: 같은 계정 3분 안 복귀 시 좌석·칩 복구, 끊긴 차례는 2초 유예 뒤 체크 또는 폴드 | [decisions](../decisions.md) 맨 앞 재접속 절 | `lobby.ts` `seatHoldMs 180000`·`offlineGraceMs 2000`, 서버 단위 |
| 폴드 예약·무조건 콜 예약(최초 1회 5초 경고) | [decisions 3단계](../decisions.md#2026-11-27-ft-feat-009-최종-확정-및-독립-검수-codex) | `test-unified-buttons`·`test-betting-e2e` |
| 레이즈 패널·게이지·직접 입력·확정 방식(바 확정 A안) | [decisions 6-4-3](../decisions.md#2026-12-01--6-4-3-레이즈-패널--6-4-4-액션-버튼-최종-승인과-게임-적용-사용자-지시) | `test-raise-ingame` 93/93 |
| 카드 공개 예약·취소·공개·숨기기·재공개, 쇼다운·올인 카드 숨김 불가, 패배자 공개 | [decisions FT-UI-026](../decisions.md#2026-12-01--폴드카드-공개-최종-정책과-게임-적용-사용자-승인--ft-ui-026), [6-4-4 마무리](../decisions.md#2026-12-02--6-4-4-마무리-카드-공개-인터페이스-통일-메뉴승인-ui-사용자-승인) | `test-card-reveal-preview`·`test-social-e2e` |
| 복기(핸드 히스토리)·공개 이력(`shown`) 보존 | [decisions 5단계](../decisions.md#2026-11-28--5단계-ft-feat-011-부가-기능) 이후 절 | `test-social-e2e`·서버 단위 |
| 래빗 헌팅·채팅·이모티콘·다음 판 대기 | 같은 5단계 절 | `test-social-e2e` 65 |

이번 인계에서 정책 원문과 상충하는 구현은 찾지 못했다(상수 대조 + 기존 E2E 통과 범위). 서버 규칙·칩 정산 변경은 이유와 영향을 먼저 보고한다.

## 5. 확정 디자인 원칙

- 전체: 딥그린·블랙·샴페인 골드, 절제된 고급 인터페이스, 인게임 테이블·배경 유지, 모든 화면 같은 디자인 언어, 모바일 세로 우선. 요약 [decisions 2026-12-03](../decisions.md#2026-12-03--6-5-1-최종-승인-운영-방향-개발-순서-구현-담당-전환-사용자-지시).
- 공통 버튼(최종 승인 레퍼런스 `docs/design/references/unified-button-system.png`): 각진 사각 5px, 1px 샴페인 골드 테두리, 절제된 세로 그라데이션, 일반 기능 딥그린, 위험·거절·삭제·퇴장 루비, 폴드 루비·체크/콜 딥그린·베팅/레이즈 샴페인 골드·올인 자수정, 누르면 어두워지기만(위치·크기 변화 0), 터치 영역 44px 이상. 새 버튼은 `GemSurface`/`TableButton`/`MetalIconButton`/`MetalLabelButton`/`ActionButton`과 `actionFinish.ts` 토큰을 재사용한다(새 버튼 컴포넌트 금지). 상세 [디자인 시스템 6-5-1](../table-mate-design-system.md#6-5-1-공통-버튼-디자인-개편-ft-ui-031).
- 인게임 고정: 메뉴·모달·키보드·액션·상태 변화가 테이블·좌석·플레이어 패널·보드·팟·내 카드·베팅 기준 좌표를 바꾸지 않는다(의도된 개별 카드 애니메이션만 허용). [테이블 절대 고정 정책](../decisions.md#테이블-절대-고정-정책-2026-12-01-사용자-지시-모든-인게임-ui-필수-원칙). 검사 `test-unified-buttons.cjs compare`·`test-ingame-ux`.
- 안내 문구 최소화(실제 오류·중요 경고·무조건 콜 위험 안내·접근성 정보는 유지), Reduce Motion·저사양 대응 유지. [불필요한 안내 문구 제거 원칙](../decisions.md#불필요한-안내-문구-제거-원칙-2026-12-01-사용자-지시-table-mate-전체-uiux-공통).
- 중복 기능·UI 점검: 모든 기능·UI 변경 때 기존 기능·버튼·문구·상태 표시·진입 경로와 겹치는지 확인하고, 겹치면 기존 요소·신규 요소·중복 이유·권장 조치·영향 범위를 보고한다. 승인 없이 제거하지 않는다. [AGENTS.md](../../AGENTS.md) "공통 UI/UX 원칙"에 명시돼 있음을 확인했다.

## 6. 다음 작업 순서

[체크리스트 9절](../DEVELOPMENT_CHECKLIST.md#9-남은-작업-순서-2026-12-03-사용자-결정-codex-인계-기준)이 기준이다. 요약: 6-5-2 FT-UI-020(메인·로비·방 생성·입장·설정, 승인 시안 기준) → 6-5-3 FT-UI-032(인게임 메뉴·공통 모달·채팅·복기·결과·팟 상세) → 6-5-4 FT-UI-033(친구·전적·프로필) → 6-5-5 FT-UI-029(사운드 설정 간소화) → 6-5-6 FT-UI-028(전체 통일·최종 회귀) → 6-6 FT-UI-034(로고·앱/PWA 아이콘) → 7단계 FT-TEST-013(안정화·실기기) → 8단계 FT-ANIM-017·018·019(애니메이션·전체 사운드, 카드 공개 효과음 이벤트 단위 재생 유지). 별도: FT-UI-024(마지막 액션 표시, READY), FT-BUG-024(가로 화면, DEFERRED), FT-OPS-012(운영 방향 차이, 확인 필요). 각 단계는 사용자 지시 후 시작한다.

## 7. 알려진 문제·미검증 (해결로 기록하지 않음)

- `test-p2-browser` 844×390 실패 — FT-BUG-024(가로 휴대폰에서 내 카드가 첫 화면 아래, 스크롤로 접근 가능). 1366·1920·375·390·430은 통과.
- 실기기 전반 미검증: iOS Safari·설치형 PWA, Android 실기기, 저사양 기기 성능, 실제 터치 영역·스크린리더 낭독, OS Reduce Motion, 카드 공개 효과음 실제 청취, 기존 설치 PWA 업데이트(FT-TEST-013).
- 네이티브 `Alert`는 OS 모양(웹 확인 창만 공통 버튼 면).
- `supabase/migrations/007_friend_stats_permission.sql`: 미추적·미적용(FT-OPS-002 BLOCKED). 수정·삭제·커밋·적용 금지.
- 6-5 조사에서 보고만 한 화면 결함 후보(6-5-2·6-5-3 대상): 참여 안내–채팅 버튼 겹침, 오늘 결과 창 안 히스토리 탭 겹침, 경기 종료 시 "다음 판 대기" 문구 동시 표시, 양쪽 올인 뒤 예약 버튼 표시, 없는 방 코드 입력 시 메인 전체 오류 상태, 정원 밖 좌석 표시. 목록 `.qa-web/ui-audit-65/ANALYSIS.md`(로컬).
- 운영 방향과 인증 구현 차이(FT-OPS-012).

## 8. 디자인 자료·산출물 위치

| 위치 | 내용 | 관리 |
| --- | --- | --- |
| `docs/design/references/` | 공식 레퍼런스: `unified-button-system.png`(6-5-1 버튼, 최종 승인), `table-mate-concept-board.png`, `table-mate-table.png`, `icon-design-prototype.png`, `player-panel-prototype.png`, `raise-panel-prototype.png` | **git** |
| `.qa-web/ui-audit-65/` | 6-5 사전 조사(6-5-1 이전 화면): `mobile/`(103장)·`desktop/`(32장)·`overview/01~06`(분류별 모음)·`ANALYSIS.md`(화면 목록·이동 구조·중복·불일치)·`table-mate-ui-audit-65.zip`·`tools/` | 로컬만(git 제외) |
| `.qa-web/ui-651-after/` | 6-5-1 적용 후 같은 화면: `mobile/`·`desktop/`(같은 번호), `overview/01~06`, **변경 전후 비교** `overview/compare-01-ingame.png`·`compare-02-menus-modals.png`·`compare-03-home-lobby-friends.png` | 로컬만 |
| `.qa-web/unified-buttons/before`·`after` | 320·360·390·1440 상태별: `*-01-action-normal`·`-03-action-pressed-fold`·`-04-preaction-fold-reserved`·`-05-preaction-call-reserved`·`-06-raise-sheet`·`-07-allin-confirm`·`-08-menu`·`-09-menu-approval`·`-10-disabled-after-fold`, `measure.json` | 로컬만 |
| `.qa-web/<검사 이름>/` | 각 브라우저 검사의 스크린샷·보고 | 로컬만 |

주요 개별 화면(로컬): 메인 `ui-651-after/mobile/006-home-create.png`, 대기실 `029-lobby-host-new-room.png`, 게임 `050-game-6p-my-turn.png`, 레이즈 `052-raise-panel.png`, 메뉴·승인 `062-game-menu-host-approvals.png`, 확인 창 `074-leave-confirm-game.png`. 스크린샷·ZIP·임시 결과물은 git에 넣지 않는다(`.qa-web/`는 `.gitignore` 대상).

## 9. 인계 기록 양식

작업 종료 시 1절과 해당 절을 갱신하고 아래 항목을 한 블록으로 남긴다. 기록은 최근 3개만 유지하고 나머지는 git 이력으로 대신한다.

```
### YYYY-MM-DD HH:MM KST · 작성자(Claude Code|Codex) · 역할(구현|검수)
- 브랜치/HEAD/dirty:
- 한 일 (변경 파일):
- 실행한 테스트와 결과 (명령 · 통과/실패 수):
- 미실행·실패·미검증:
- 검수 요청 사항 (상대 AI가 확인할 지점):
- 승인 대기:
```

### 2026-12-09 KST · Claude Code · 마감(7-2-3 FT-BUG-031 최종 승인)
- 브랜치/HEAD: `feature/seat-management` / 부모 `1eff37c` → 커밋 `d518e03` `perf: reduce repetitive diagnostic logging`(7-2-3 구현·테스트·측정 도구·문서·검증 자료 `docs/verification/7-2-3/` 포함, 해시는 git log) → 후속 CI 기록 문서 커밋. `.agents/`·007 보존(커밋 제외)
- 한 일: Codex 최종 집중 재검증(`Documents/ChatGPT/앱/verification-723-r3/REPORT.txt`, CONDITIONAL PASS, R2-01·02 PASS) 확인. 사용자 최종 정책·잔존 조건 승인에 따라 FT-BUG-031 VERIFIED, R71-12 완료. README 2절 요약 표의 폐지된 `untracked` 설명 정정, `causes`·`suppressed`·디버그 집계 의미를 코드 기준으로 15절에 기록, 최종 정책 [decisions.md](../decisions.md) 기록. Codex r1~r3 보고서·독립 테스트·스크립트·로그·App 결과를 `docs/verification/7-2-3/codex/`에 보존(사용자 이름 마스킹, 격리 사본·HEAD tar·manifest·node_modules 제외). 7-3·7-5 후속 [실기기 체크리스트 11절](../seat-playtest-checklist.md#11-연결-장애-진단-로그-7-2-3-후속-실) 등록, heartbeat 절차에 기본 모드 stale 줄 안내 추가
- 실행한 테스트: 마감 단계 로컬 재실행 없음(지시대로 재사용). Codex 최종 검증 시점 파일 해시 1,120개 대조 변경 0(제품·테스트 코드 미변경 확인), 커밋 전 `git diff --check`
- CI 결과(후속 문서 커밋 `docs: record 7-2-3 CI verification`): GitHub Actions(`d518e03`): Check project PASS(run 48296773992 — TypeScript·서버 561/561·모바일 225/225·Expo export(dist·dist-web)·Pages 릴리스 검증) · Verify server image PASS(run 48296774276). 실제 배포 미발생(Railway 운영·테스트 저장소 트리거 0·마지막 배포 변화 없음(운영 2026-11-23 `e230511`), Cloudflare Pages는 `d518e03` Preview 기록 Idle·빌드 미실행, Production `deploy/web-staging` `e230511` 유지)
- 미실행·미검증: iOS·Android·Safari·설치형 PWA 장애 진단, 실제 DNS/TLS 연쇄, 운영 Railway 수집량·비용, 배터리·발열(7-3·7-5). CPU 개선 미확인
- 승인 범위: 커밋·feature/seat-management push, CI 기록 문서 커밋·push. main 병합·Railway·Cloudflare 배포 없음. 7-2-4는 별도 승인 전 미착수

### 2026-12-09 KST · Claude Code · 재보완(7-2-3 R723-R2-01·02, Codex 2차 검증 FAIL 후)
- 브랜치/HEAD/dirty: `feature/seat-management` / `1eff37c` / 미커밋(7-2-3 구현 + R723-C 보완 + R2 재보완). `.agents/`·007 보존(미수정)
- 한 일: `apps/mobile/src/services/RoomClient.ts` — R2-01 원인 판별을 16칸 문자열 표에서 유한 원인 분류 고정 비트셋(263원인 × 수준 4 = 1,052비트, `Uint32Array(33)`, 목록 밖 값은 "그 밖" 칸)으로 교체, 요약 `untracked` 폐지. R2-02 오래된 소켓(`stale`) 줄은 현재 장애 집계·첫 원인 판별에 쓰지 않음(시도 규칙으로만 출력, 디버그 전부). C01 종료 처리·재시도·heartbeat·인증 무변경. 테스트 `diagnostic-outage-lifecycle.test.ts` R2 6건 추가·16칸 검사 교체·C03 계정 변경 주석 정정. `scripts/measure-client-render.cjs` `untracked` 참조 제거. 결함 주입 `mutations-723r2.cjs` 신규, `mutations-723c.cjs` C5 제거
- 실행한 테스트와 결과: typecheck 통과 · lifecycle 33/33 · 집중 서버 101/101·모바일 15/15 · 서버 561/561 · 모바일 225/225 · Codex R2 probe 9/9(+1 `untracked` 건너뜀, 내부 구조 사전 조건만 조정·diff 보존) · Codex 1차 독립 14/15(C03 인위적 입력 FAIL 유지) · R2 카드 5/5·훅 1/1 · 결함 R2 4/4·R723-C 5/5·기존 12/12 · 실제 App 장애 수명 기본·디버그 2회 · 6인 진행 0줄 · `git diff --check` 통과. 원시 로그 `docs/verification/7-2-3/logs/r723r2/`
- 미실행·실패·미검증: Expo export·E2E 4종·전체 ABBA 재사용. 실기기 DNS·TLS 연쇄 장애 미재현(모의 이벤트). FT-BUG-032 미착수(7-3)
- 검수 요청 사항: ① 원인 분류 목록이 실제 생산자 값을 모두 담는지(빠지면 "그 밖" 칸) ② stale 줄을 기본 모드에서 시도 규칙으로만 출력·미집계하는 정책 ③ `untracked` 폐지·`causes` 의미 ④ Codex probe 조정 diff가 제품 단정을 바꾸지 않았는지
- 승인 대기: Codex 재검증, 사용자 승인(VERIFIED), 커밋·push(별도)

### 2026-12-09 KST · Claude Code · 보완(7-2-3 R723-C01~C04, Codex 독립 검증 FAIL 후)
- 브랜치/HEAD/dirty: `feature/seat-management` / `1eff37c` / 미커밋(7-2-3 구현 + 보완). `.agents/`·007 보존(미수정)
- 한 일: `apps/mobile/src/services/RoomClient.ts` — C01 최종 종료 경로 전부에서 장애 종료(`disconnect` 최종 사유·비복구 오류·소켓 생성 예외), outcome 구분, 멱등·선 초기화. C02 장애 안 첫 원인 즉시 기록(정규화 키, 장애당 16칸, 요약에 `causes`·`untracked`). C03 검토만(제품 무변경). C04 → 체크리스트 FT-BUG-032. 테스트: 신규 `apps/server/test/diagnostic-outage-lifecycle.test.ts`(27). 도구: `scripts/measure-client-render.cjs --outage-lifecycle`(실제 App 장애 수명), `docs/verification/7-2-3/scripts/mutate-723.cjs`(기대 실패 판정 강화·M5 패턴 갱신)·`mutations-723c.cjs`. 문서: 체크리스트·testing·PROJECT_STATUS·decisions·검증 자료 13절
- 실행한 테스트와 결과: `npm run typecheck` 통과 · 신규 27/27 · 집중 121/121 · 서버 `npm test` 555/555 · 모바일 225/225 · Expo web export + check-web-release 통과 · `git diff --check` 통과 · 결함 R723-C 6/6 + 기존 12/12 · Codex `codex-independent.test.ts` 임시 실행 14/15(C03 경계 1건 의도: 불변성 위반 입력) · 실제 App 장애 수명(기본·디버그) PASS · 로그량 1회 표본 유지. 원시 로그 `docs/verification/7-2-3/logs/r723c/`
- 미실행·실패·미검증: E2E 4종·전체 ABBA는 재사용(보완은 장애 중 클라이언트 로그만 변경). 실기기·운영 Railway 미검증. FT-BUG-032 미착수(7-3)
- 검수 요청 사항: ① 최종 종료 경로 누락 여부(특히 `resynchronize`·`leave`·`enter` 재진입) ② 원인 키 정규화가 원문을 담지 않는지 ③ 원인표 16칸·퇴출 없음 정책의 출력 상한 ④ C03 불변성 근거와 테스트 ⑤ `suppressed` 의미(로그 줄 수) 문서 일치
- 승인 대기: Codex 재검증, 사용자 승인(VERIFIED), 커밋·push(별도)

### 2026-12-09 KST · Claude Code · 구현(7-2-3 FT-BUG-031 진단 로그 최적화)
- 브랜치/HEAD/dirty: `feature/seat-management` / `1eff37c` / 미커밋 변경(아래). `.agents/`·007 보존(미수정)
- 한 일: 공통 `LogLevel`·`DIAGNOSTIC_SLOW_MS`(`packages/shared/src/connectionDiagnostics.ts`·`index.ts`), 서버 `config.ts`(`DEBUG_LOG`)·`lobby.ts`(ws_* 7종 debug 가드, 지연 ≥1초·이상 종료 warn)·`index.ts`(`server_started` 스위치 상태)·`.env.example`, 클라이언트 신규 `services/diagnosticsLog.ts`·`RoomClient.ts`(debug 가드·warn·장애 재시도 집계 `client_retry_summary`·timing 호출 가드)·`useGameAudio.ts`(오디오 trace debug)·`cardPresentation.ts`(`client_board_restore` 반복 억제). 테스트: 신규 `apps/server/test/diagnostic-log-level.test.ts`(14), `connection-diagnostics`·`diagnostic-observability` 2건 `debugLog: true`(단정 유지·수준 단정 강화). 측정 도구: 신규 `scripts/measure-server-logs.cjs`, `scripts/measure-client-render.cjs --logs`. 문서: 체크리스트·testing·PROJECT_STATUS·decisions·deployment-workflow·multiplayer-heartbeat-followup·이 문서, 검증 자료 `docs/verification/7-2-3/`
- 실행한 테스트와 결과: `npm run typecheck` 통과 · `npm test` 528/528 · 모바일 225/225 · Expo web export + check-web-release 통과 · E2E seat·game·betting 34·social 65 통과 · `git diff --check` 통과 · 고의 결함 12/12(`docs/verification/7-2-3/scripts/mutate-723.cjs`, .qa-web 사본) · 로그 측정 서버 7장면·클라이언트 8장면 ABBA
- 미실행·실패·미검증: 실기기·네이티브·운영 Railway 로그 수집량. 엔진 2,000핸드·정산 재시작 심층·디자인 전수(정산 경로 무변경으로 생략). CPU 개선 없음(로그 양만 감소)
- 검수 요청 사항: ① 기본 출력에서 빠진 ws_*·client_* debug 이벤트가 7-3 분석에 충분히 복원되는지(스위치) ② 장애 재시도 집계(1~3·10번째마다 + 요약)가 진단 정보를 과도하게 숨기지 않는지 ③ level info→warn 변경의 Railway 영향 ④ 비활성 경로 객체·직렬화 0 ⑤ 측정 도구 왜곡(Playwright CDP console)
- 승인 대기: Codex 독립 검증, 사용자 승인(VERIFIED), 커밋·push(별도)

### 2026-12-09 KST · Claude Code · 마감(7-2-2 FT-BUG-030 최종 승인)
- 브랜치/HEAD: `feature/seat-management` / 부모 `cc40c81` → 커밋 `perf: defer audio initialization and suspend idle scheduler`(해시는 git log -1. 7-2-2 구현·테스트·측정 도구·문서·검증 자료 보존본 `docs/verification/7-2-2/` 포함). `.agents/`·007 보존(커밋 제외)
- 한 일: Codex 최종 집중 재검증(`Documents/ChatGPT/앱/audio-722-final/REPORT.txt`, R722-R2-01 PASS·전체 CONDITIONAL PASS) 확인, 사용자 정책·잔존 위험 승인에 따라 FT-BUG-030 VERIFIED. 확정 정책은 [decisions.md](../decisions.md#2026-12-08--7-2-2-오디오-플레이어-생성해제-시점과-유휴-tick-ft-bug-030-2026-12-09-사용자-승인). 실기기 후속 11항목 [체크리스트 10절](../seat-playtest-checklist.md#10-효과음오디오-7-2-2-후속-실) 등록(미실행). Codex review·recheck·final 보고서·스크립트·로그를 `docs/verification/7-2-2/codex/`에 보존(사용자 이름 마스킹, 사본 트리·zip·manifest 제외)
- 실행한 테스트: 마감 단계 로컬 재실행 없음(지시대로 기존 결과 재사용). 최신 코드 결과는 Claude 모바일 225/225·TypeScript·diff --check, Codex 최종 집중 67/67·결함 3/3. 커밋 전 `git diff --check`만 실행. GitHub Actions(Check project·Verify server image)는 push 후 확인
- CI 결과(후속 문서 커밋 `docs: record 7-2-2 CI verification`): GitHub Actions(`79249e0`): Check project PASS(run 48195322229 — TypeScript·서버 514/514·모바일 225/225·Expo export(dist·dist-web)·Pages 릴리스 검증) · Verify server image PASS(run 48195323115). 실제 배포 미발생(Railway 운영·테스트 저장소 트리거 0·마지막 배포 변화 없음, Cloudflare Pages는 Preview 기록 Idle·빌드 미실행, Production `deploy/web-staging` `e230511` 유지)
- 미실행·미검증: iOS·Android·PWA·네이티브 실기기(7-5), 실제 스피커 청취
- 승인 범위: 커밋·feature/seat-management push. main 병합·Railway·Cloudflare 배포 없음

### 2026-12-08 KST · Claude Code · 구현(7-2-2 R722-R2-01 보완, Codex 2차 재검증 후속)
- 브랜치/HEAD/dirty: `feature/seat-management` / `cc40c81` / 미커밋(앞 기록들 위에): `hooks/useGameAudio.ts`(`entering` 인자·요청 번호·요청 종료 시 `stopPreparing`)·`App.tsx`(`entering` 전달)·`test/audio-init.test.cjs`(27)·`docs/verification/7-2-2/`(R2 자료) 및 문서. `.agents/`·007 보존
- 한 일: 입장 요청 실패·취소 시 남은 분할 준비 중단(생성된 것은 계정 단위 유지, 방 입장 시 방 effect가 인수, 상태 기반이라 이전 요청 늦은 응답이 새 요청을 멈추지 않음). R722 때 실수로 빠뜨린 정상 hook 검사 2개 복원, 신호 없던 failure/cancel 테스트를 실제 신호·시간 경과 검사로 교체
- 실행한 테스트: typecheck · 모바일 225/225 · 결함 23/23 · 실제 App(잘못된 코드 6→6, 취소 0→0, 이후 게임 입장 누적 16·재생, 연속 요청 2조건, pageerror 0·unmount 정리) · diff --check. ABBA·로딩 지연·생성 실패 전체·서버·E2E·export는 직접 영향 없어 재사용
- 미실행·실패·미검증: 800ms 콜드 첫 효과음 생략(범위 제외), 실기기
- 검수 요청 사항: `entering`(connecting/reconnecting) 신호가 모든 실패·취소 경로를 덮는지, 복원한 정상 검사 2개가 원문 assertion과 같은지, 최대 30s back-off 정책 승인 여부
- 승인 대기: Codex 재검증 → 사용자 승인(VERIFIED) → 커밋(별도 승인). push·배포 없음

### 2026-12-08 KST · Claude Code · 구현(7-2-2 R722-01~03 보완, Codex 독립 검증 FAIL 후속)
- 브랜치/HEAD/dirty: `feature/seat-management` / `cc40c81` / 미커밋(7-2-2 1차 변경 위에 추가): `src/services/audioPlayers.ts`(실패 back-off·단계 생성·첫 핸드 순서)·`audioScheduler.ts`(player 획득 격리)·`hooks/useGameAudio.ts`(`prepareRoom`·2개 즉시+단계 생성·중단)·`App.tsx`(입장·초대 요청 시 `audio.prepareRoom()`)·`test/audio-init.test.cjs`(21)·`audio-hook`·`render-clock` 하네스(assertion 무변경)·`scripts/measure-client-render.cjs`(`--audio-fail`·`--audio-delay-ms`)·`docs/verification/7-2-2/`(R722 자료) 및 문서. `.agents/`·007 보존
- 한 일: R722-01 생성 실패를 오디오 내부에서 격리(throw 없음·실패 미저장·효과음별 200ms→×4→30s back-off·경고 1회), R722-02 입장 요청 시 단계 준비·첫 핸드 순서, R722-03 layout effect 동기 생성 16→2
- 실행한 테스트: typecheck · 모바일 219/219 · 고의 결함 19/19 · 실제 React 3버전 21조건 · 실제 App 실패 5모드×3버전·800ms 지연·ABBA(HEAD/보완/1차)·수명 주기 · export+release check · game E2E · diff --check. 서버 514·ingame-ux 등은 서버·UI 무변경으로 재사용
- 미실행·실패·미검증: 콜드 경로(요청 없는 복원·진행 중 입장 직후 100ms 액션, 요청 선행 <300ms + 로딩 800ms)는 500ms 한도로 첫 효과음 생략 가능(HEAD는 재생) — 정책 유지 시 물리적 한계. 실기기·네이티브 로딩·iOS Safari·PWA 미검증
- 검수 요청 사항: back-off 수치와 "사용 시점 재시도" 방식, 요청 실패 후 계정 단위 유지, 첫 핸드 순서 근거, `audio-hook`·`render-clock` 하네스 수정이 assertion을 바꾸지 않았는지, 콜드 경로 잔여 위험 수용 여부
- 승인 대기: Codex 재검증 → 사용자 승인(VERIFIED) → 커밋(별도 승인). push·배포 없음

### 2026-12-08 KST · Claude Code · 구현(7-2-2 FT-BUG-030 오디오 초기화·자원·유휴 tick)
- 브랜치/HEAD/dirty: `feature/seat-management` / `cc40c81` / 미커밋: 수정 `apps/mobile/App.tsx`·`src/hooks/useGameAudio.ts`·`src/services/audioScheduler.ts`·`test/audio-hook.test.cjs`·`test/render-clock.test.cjs`(하네스 대역 교체·16ms tick 기대값 5곳)·`test/browser/game-e2e-fixture.jsx`·`test/browser/perf-app-fixture.jsx`(unmount 함수)·`scripts/measure-client-render.cjs`(`--audio` 모드), 신규 `src/services/audioPlayers.ts`·`test/audio-init.test.cjs`·`docs/verification/7-2-2/`, 문서(체크리스트·testing·PROJECT_STATUS·decisions·card-audio-sync·이 문서). `.agents/`·007 보존
- 한 일: 효과음 플레이어 16개를 App 시작 대신 방 첫 입장(소리 켜짐) 때 생성, 퇴장 후 재사용, 계정 변경·unmount에서 해제(퇴장마다 해제하는 1차안은 재입장마다 1.2MB 재다운로드로 측정돼 폐기). `AudioScheduler`에 선택적 `TickTimer`: 대기·재생 cue가 있을 때만 16ms tick
- 실행한 테스트: typecheck · 모바일 214/214 · 서버 514/514 · Expo web export+release check · E2E game·social 65·seat·betting 34·ingame-ux 128 · 고의 결함 8/8 · 변경 전후 측정(13장면×2회+CPU×4 2장면, 수명 주기) · diff --check
- 미실행·실패·미검증: 실기기(iOS Safari 제스처 제한·Android·설치형 PWA)·네이티브 앱 로딩 시간·청취, 실제 탭 숨김, 오디오 메모리. 엔진 2,000핸드·재시작·디자인 전수(관련 코드 무변경). 첫 배분음 최악 조건 +22ms(누락 없음)
- 검수 요청 사항: 계정 변경 감지(`account.user?.id`)가 로그아웃·세션 교체 경로를 모두 덮는지, 준비 layout effect와 첫 스냅샷 순서(실제 React에서 layout→passive), 네이티브에서 `isLoaded` 대기 중 첫 cue가 500ms 한도에 걸릴 가능성, scheduler `idle()`이 `finish` 안에서 타이머를 멈춘 뒤 같은 tick에서 다시 켜지는 경로, 재사용 방식(첫 입장 후 홈에서도 16개 유지) 수용 여부, `render-clock` 기대값 변경의 타당성
- 승인 대기: Codex 독립 검증 → 사용자 승인(VERIFIED) → 커밋(별도 승인). push·배포 없음

### 2026-12-08 KST · Claude Code · 마감(7-2-1 FT-BUG-029 최종 승인)
- 브랜치/HEAD: `feature/seat-management` / 부모 `1ea3831` → 커밋 `perf: reduce unnecessary client rendering and clock updates`(해시는 git log -1, 구현·문서·검증 자료 보존본 `docs/verification/7-2-1/` 포함). `.agents/`·007 보존
- 한 일: Codex 독립 검증 PASS와 사용자 최종 승인에 따라 FT-BUG-029 VERIFIED, R656-03·R71-04 렌더링 부분 완료 기록. Claude·Codex 측정·검증 결과를 주체별로 구분해 [testing.md 최종 요약](../testing.md#7-2-1-최종-검증-요약마감-2026-12-08-ft-bug-029-verified)에 기록(측정 조건·한계 포함). 제품 코드 추가 수정 없음
- 실행한 테스트: 이번 마감에서 새로 실행한 제품 테스트 없음(Claude: TypeScript·서버 514·모바일 198·E2E 6종, Codex: 관련 72/72·독립 8/8·TypeScript·Expo web export 결과 유지)
- 미실행·미검증: 실기기·네이티브·실제 탭 숨김, 실제 모바일 전력·발열·배터리, 엔진 2,000핸드·재시작 심층
- 커밋·push 사용자 승인(2026-12-08), 배포·main 병합 없음. 다음 7-2-2 오디오 초기화 최적화는 사용자 지시 후 착수

### 2026-12-08 KST · Claude Code · 구현(7-2-1 FT-BUG-029 App 루트 렌더링 최적화)
- 브랜치/HEAD/dirty: `feature/seat-management` / `1ea3831` / 미커밋: 수정 `apps/mobile/src/hooks/useGameAudio.ts`·`src/services/cardPresentation.ts`·`src/screens/GameScreen.tsx`·`test/game-ui.test.cjs`(새 모듈 연결), 신규 `src/hooks/useDisplayClock.ts`·`test/render-clock.test.cjs`·`test/browser/perf-app-fixture.jsx`·`scripts/measure-client-render.cjs`, 문서(체크리스트·testing·PROJECT_STATUS·이 문서). `.agents/`·007 보존
- 한 일: App 루트 250ms 시계 상태 제거(시간 기반 효과음은 손이 보이고 전경일 때만 250ms 직접 검사), 같은 카드 표시 상태 복원 시 갱신 없음, 게임 화면 시간 표시는 `useDisplayClock`으로 표시 값이 바뀔 때만 렌더·백그라운드 정지·복귀 즉시 갱신. 16ms 재생 tick 유지(병목 근거 없음)
- 실행한 테스트: typecheck · 모바일 198/198 · 서버 514/514 · 신규 회귀 고의 결함 5종 검출 · E2E game·seat·betting·capacity·social·ingame-ux · 변경 전후 측정(15장면×2회 + CPU×4 4장면, 6인 진행 교차 3회, 수명 주기) · diff --check ([testing.md 7-2-1](../testing.md#2026-12-08-7-2-1-ft-bug-029-app-루트-렌더링-최적화-claude-code))
- 미실행·실패·미검증: 실기기·네이티브 앱·Expo export 빌드 측정, 실제 탭 숨김 타이머 제한, React 개발 모드·profiling commit 시간, 엔진 2,000핸드·재시작 심층(엔진·정산 무변경). 반복 탐색 후 힙 약 3MB 증가는 전후 동일(원인 미분석)
- 검수 요청 사항: 표시 초 갱신 시점(값 변경 후 250ms 이내)과 턴 게이지, 차례 5초 경고·다음 판 셔플 재생 시점, 미리 듣기·연결 끊김·백그라운드 복귀 경로의 오래된 클로저 여부, 진행 게임 CPU×4 commit 증가(881→973) 해석, `restore` 조기 반환 조건이 진행 중 모션을 지우는 경우를 막지 않는지
- 승인 대기: Codex 독립 검증 → 사용자 승인(VERIFIED) → 커밋(별도 승인). push·배포 없음

### 2026-12-08 KST · Claude Code · 마감(7-1-1 FT-BUG-027 최종 승인)
- 브랜치/HEAD: `feature/seat-management` / 부모 48a84f6 → 마감 커밋(해시는 git log -1). `.agents/`·`supabase/migrations/007_friend_stats_permission.sql`은 미추적으로 보존(스테이징 제외)
- 한 일: 사용자 최종 승인에 따라 FT-BUG-027 VERIFIED, 확정 정책 기록(decisions), R711 이력·실행 주체별 결과(testing 최종 요약), 검증 자료 보존본 `docs/verification/7-1-1/`(Codex r1~r4 보고서·재현 스크립트, Claude 대조 로그·화면, 사용자 이름 마스킹, 중복·대용량·임시 SQLite 제외), 7-1 후속 항목 등록(FT-BUG-028·FT-OPS-013·FT-OPS-014·FT-TEST-015·FT-TEST-016). 제품 코드 추가 수정 없음
- 실행한 테스트: 이번 마감에서 새로 실행한 제품 테스트 없음(직전 3차 보완 결과 유지: typecheck·서버 503·모바일 190). `git diff --check` 통과
- 미실행·미검증: 엔진 2,000핸드·브라우저 E2E는 최신 코드로 재실행하지 않음(2차 재수정 코드 결과). 운영·실기기
- 배포 차단 확인(읽기 전용): Railway 운영 `Friends Table`/`@boardgame/server` 저장소 트리거 0·PR 배포 꺼짐, 테스트 `friends-table-mp-test` 트리거 0·PR 배포 꺼짐. Cloudflare Pages(`wrangler` 재로그인 후): `friends-table-staging`은 Git 연결 상태지만 Production 배포는 `deploy/web-staging`에서만(최근 `e230511`, 약 2주 전), 이 브랜치 push는 Preview 기록만 남고 상태 Idle·URL 404(빌드 미실행, 최근 12건 동일). GitHub: 직전 push들에 체크·상태 없음, 마지막 GitHub 배포 기록 2026-11-23 Railway main

### 2026-12-08 KST · Claude Code · 구현(7-1-1 3차 보완: Codex R711-R3-01)
- 브랜치/HEAD/dirty: `feature/seat-management` / 48a84f6 / 미커밋(앞 기록 + `lobby.ts` `recordResult`·`dailyWith`·`confirmSettlement`·`roomFailed`·재접속 경로, `settlement-commit.test.ts` R3 회귀 8개). `.agents/`·007 보존
- 한 일: 일일 결과 복사본 계산 → 전적 기록 → `daily`+`scoredHandId` 동시 확정, `roomFailed`에서 `broadcast`(정산 재시도) 제거, 재접속 시 미반영 결과를 `roomOperation` 안에서 먼저 반영. 새 장애 주입 지점 `daily_row`·`daily_computed`·`before_commit`(테스트 전용 훅). [결정](../decisions.md#2026-12-07--7-1-1-칩-범위와-방-단위-장애-격리-ft-bug-027-사용자-a안-승인)
- 실행한 테스트: typecheck · 서버 503/503 · 모바일 190/190 · Codex `independent-r3.test.mjs` 12/12 · 변경 전 코드 대조 · diff --check ([testing.md](../testing.md#7-1-1-3차-보완-codex-3차-독립-검증-r711-r3-01-2026-12-08))
- 미실행·실패·미검증: 운영·실기기, 엔진 2,000핸드·E2E는 이번 변경(로비 정산 기록 경로) 범위 밖이라 재실행하지 않음. 간헐 테스트 2건 7-1 후속 유지
- 검수 요청 사항: 오류 처리에서 정산 재진입이 없는지, 일일 결과 확정이 한 지점인지, 재접속 경로의 보호 범위, 미반영 결과 방의 화면 상태 미전송 선택
- 승인 대기: Codex 재검증 → 사용자 최종 승인 → 커밋. FT-BUG-027 IMPLEMENTED 유지

### 2026-12-07 KST · Claude Code · 구현(7-1-1 2차 재수정: Codex R711-R2-01~04)
- 브랜치/HEAD/dirty: `feature/seat-management` / 48a84f6 / 미커밋(앞 기록 + `lobby.ts`·`hand.ts`·`FriendStatsStore.ts`, 신규 `settlement-commit`·`quarantine-leave` 테스트·`test/support/crash-server.ts`, `friend-stats`·`settlement-faults`·`stats-precision` 테스트 보강). `.agents/`·007 보존
- 한 일: 정산 확정 = 정산 체크포인트 저장(`confirmSettlement`), 전적·일일 결과는 그 뒤 기록·재시작 재반영, 같은 handId 다른 결과 `STATS_CONFLICT`로 방 정지, 정지 방은 마지막 저장 상태 보존·`remove` 차단·다른 방 입장 거부, `atomic` try/finally·`HandIntegrityError`, rowid 내림 나눗셈 그룹. FT-TEST-014 등록. [결정](../decisions.md#2026-12-07--7-1-1-칩-범위와-방-단위-장애-격리-ft-bug-027-사용자-a안-승인)
- 실행한 테스트: typecheck · 서버 495/495 · 모바일 190/190 · 변경 전 코드 대조 · Codex R2 스크립트 · 엔진 2,000핸드 · E2E 5종 · diff --check ([testing.md](../testing.md#7-1-1-2차-재수정-codex-2차-독립-검증-r711-r2-0104-2026-12-07))
- 미실행·실패·미검증: Codex 정상 assertion 2건은 새 확정 정책과 다른 기대값(testing.md에 이유), 운영·실기기, 두 DB 파일의 서로 다른 시점 백업 복원. 기존 간헐 테스트 2건 7-1 후속 유지
- 검수 요청 사항: 확정 시점 정의와 정지 방의 "마지막 저장 상태" 보존이 전적과 모순 없는지, 정지 방 계정의 다른 방 입장 거부 정책, 재시작 재반영(`restart_reconcile`)·빈 방 정리, `STATS_CONFLICT` 시 방 정지(서버 유지) 선택, 기존 테스트 기대값 2건 조정
- 승인 대기: Codex 재검증 → 사용자 최종 승인 → 커밋. FT-BUG-027 IMPLEMENTED 유지

### 2026-12-07 KST · Claude Code · 구현(7-1-1 재수정: Codex 독립 검증 R711-01~03)
- 브랜치/HEAD/dirty: `feature/seat-management` / 48a84f6 / 미커밋(7-1-1 전체 + 재수정: `hand.ts`·`lobby.ts`·`chips.ts`·`FriendStatsStore.ts`·shared `chipTotals.ts`·`index.ts`·`settings.ts` 주석·모바일 `chipText.ts`·`RoomRecords.tsx`·`FriendStatsScreen.tsx`, 신규 테스트 `settlement-faults`·`stats-precision`·`chip-text`). 재부팅 전 구현, 재부팅 후 전체 재검증·문서 반영. `.agents/`·007 보존
- 한 일: R711-01 엔진 연산 원자화(`atomic`, 실패·칩 총량 변화 시 복원)·`finish()` 계산·검증 후 반영, 방 연산 A/B/C 분류(`roomOperation`, B는 `quarantine`으로 직전 상태만 저장). R711-02 `chipGrantRefusal`이 `pendingRebuy` 포함. R711-03 일일·평생 합계 BigInt, 범위 밖 `netChipsText`, 모바일 정확 표시·정렬. [결정](../decisions.md#2026-12-07--7-1-1-칩-범위와-방-단위-장애-격리-ft-bug-027-사용자-a안-승인)
- 실행한 테스트: typecheck · 서버 467/467 · 모바일 190/190 · Codex 재현 3종·독립 엔진 2,000핸드 · E2E 6종 · 큰 전적 320/360 probe · diff --check ([testing.md](../testing.md#7-1-1-재수정-codex-독립-검증-r711-0103-2026-12-07))
- 미실행·실패·미검증: p2-browser 844×390 기존 FT-BUG-024로 중단, 오늘의 결과 모달 범위 밖 값 브라우저 표시, 실기기·배포. 기존 간헐 테스트 2건(`runout.test.ts` UUID '13d', `mobile-client.test.ts` 하트비트 타이밍)은 7-1 후속 유지
- 검수 요청 사항: `atomic`의 `structuredClone` 복원 범위(인스턴스 필드 외 상태 없음 가정)와 비용, `gameState` 비교로 A/B를 가르는 기준, quarantine 방의 재시작 복원, `GROUP BY a.rowid/1000` 부분 합의 64비트 안전성, 범위 밖 `netChipsText`의 구 클라이언트 영향
- 승인 대기: Codex 재검증 → 사용자 최종 승인 → 커밋. FT-BUG-027은 IMPLEMENTED 유지

### 2026-12-07 KST · Claude Code · 구현(7-1-1 추가 정책: 시작 칩 최대 1,000,000)
- 브랜치/HEAD/dirty: `feature/seat-management` / 48a84f6 / 미커밋(아래 7-1-1 변경 + `RoomSettingsEditor.tsx`·`rebuy-panel.test.cjs`·`invite.test.ts`·`scripts/test-input-browser.cjs`)
- 한 일: 공통 `MIN_STARTING_CHIPS`(100)·`MAX_STARTING_CHIPS`(1,000,000), `validRoomSettings`·`SETTINGS_HELP`·클라이언트 `settingsFieldError`(컴포넌트 밖으로 추출, 규칙 동일)·입력 길이(상수 자릿수, 시작 칩 7) 통일. 기본값·리바이 미설정 정책·다른 한도 불변
- 실행한 테스트: typecheck 통과 · 서버 443/443 · 모바일 187/187 · E2E input·seat·game·capacity 27·betting 34·menu-approval 53/53 · diff --check 통과
- 미실행·실패·미검증: 실기기·배포. `mobile-client.test.ts` 하트비트 타이밍 테스트 1회 간헐 실패(무관, 재실행 통과)
- 검수 요청 사항: `invite.test.ts` 기대값 변경(100,001 허용·1,000,001 거부)이 정책 변경에 따른 것인지, 시작 칩 안내 문구 길이의 좁은 화면 줄바꿈
- 승인 대기: 커밋(사용자 최종 승인·Codex 독립 검증 후)

### 2026-12-07 KST · Claude Code · 구현(7-1-1 P0 긴급 안정화, FT-BUG-027)
- 브랜치/HEAD/dirty: `feature/seat-management` / 48a84f6 / 미커밋(수정 hand.ts·lobby.ts·rebuy.ts·shared settings.ts·index.ts·문서, 신규 `apps/server/src/chips.ts`·`apps/server/test/chip-limits.test.ts`). `.agents/`·007 미추적 보존
- 한 일: 핸드 생성 한도 1,000,000 → 공통 `MAX_TABLE_CHIPS`(10^11, 방 전체 칩). 새 칩 유입(입장·리바이 요청·승인·방장 지급)만 상태 변경 전 거부(`chipGrantRefusal`), 누적 `MAX_PAID_IN_CHIPS`(10^15). 다음 판 시작 원자화(핸드 생성 후 상태 변경). 방 타이머·연결 종료 동기화·재시작 재실행 예외를 `roomFailed`로 방 단위 격리(타이머 정리·`fault`·`room_error` 로그·사유별 안내·같은 상태 재시도 중단). 저장 실패 onFatal 유지. 복원 시 비정수 스택은 기존 치명 정책
- 실행한 테스트: typecheck 통과 · 서버 440/440 · 모바일 186/186 · E2E seat·game·capacity 27·betting 34·menu-approval 53/53(저장소 밖 사본) · diff --check 통과 · R71-01 재현 전후 · 6인 80판 대형 스택 반복(감사 실패 0)
- 미실행·실패·미검증: 실기기·스테이징·배포, 사용자 실플레이. 기존 `runout.test.ts` UUID 문자열 간헐 실패(약 0.46%, 무관) 1회 관찰
- 검수 요청 사항: `lobby.ts` startNextHand 원자성·`roomFailed` 타이머 정리 범위·`faultSignature` 재시도 조건, 입장 한도 검사의 "복귀 멤버" 판정, rebuy.ts 승인 시 재검사, 한도 근거(settings.ts 주석)
- 승인 대기: 커밋(사용자 최종 승인·Codex 독립 검증 후), push·배포 없음

### 2026-12-03 KST · Claude Code · 마무리(6-5-1 승인 반영·미사용 버튼 코드 정리·Codex 인계 준비)
- 브랜치/HEAD/dirty: feature/seat-management / 로컬 커밋 `refactor: unify button design and prepare Codex handoff`(부모 `bfbb8c6`, push 안 함) / 남은 미추적 `.agents/`·007 SQL(미변경)
- 한 일: 미사용 코드 정리 — `SideMenu`·`RoomRecords`·`TableChat`·`HandReview`·`SoundSettings` 비금속 분기와 `metal` 속성(호출부·프리뷰 fixture 포함), `Gradient` 버튼 광택 분기, `tokens` `buttonBorders`·`buttonGlow`·`buttonInk`·`inkFor`, 보석 v1·v2와 관련 토큰·룩 필드, 레이즈 프리뷰 v1→v2 비교, 6-5-1로 쓰이지 않게 된 스타일·import. 테스트 이관: 메뉴 단위 테스트를 금속 버튼 기준으로, 레이즈 프리뷰의 대비·색·테두리·광택 없음 검사를 현재 면 기준으로. 문서: 이 문서 재구성, 체크리스트(FT-UI-031 VERIFIED, FT-UI-028 BACKLOG, FT-FEAT-012 CANCELLED, FT-OPS-003 VERIFIED, FT-UI-032·033·034·FT-OPS-012 등록, 로드맵·9절), PROJECT_STATUS, decisions, 디자인 시스템, testing, architecture, web-ad-monetization(현재 계획 아님 표시)
- 테스트: testing.md "6-5-1 정리 검증" 절
- 미실행·미검증: 서버 전체 테스트(서버 무변경이라 생략, 직전 428/428), 실기기 전반
- 검수 요청: 이관한 테스트가 삭제 전 검사의 유효 범위를 덮는지(table-seating 메뉴, raise-panel-preview), 체크리스트 로드맵 변경(이전 7·9·10단계)이 사용자 결정과 일치하는지
- 승인 대기: push·배포, 6-5-2 시안

### 2026-12-03 KST · Claude Code · 구현(6-5-1 공통 버튼 디자인 개편, FT-UI-031)
- 브랜치/HEAD/dirty: feature/seat-management / bfbb8c6 / 앱·테스트·문서 41개 수정 + `scripts/test-unified-buttons.cjs` 신규(미추적). `.agents/`·007 SQL·사용자 레퍼런스 PNG 미변경. 작업 중 PC 재부팅 → 변경 파일 온전함 확인 후 이어서 진행
- 한 일: `design/GemSurface.tsx` `FaceSvg`/`ButtonFace`(한 가지 면), `actionFinish.ts` `GEM_LOOKS`·`BUTTON_FACE`, `functionIcons.ts` `ICON_LOOKS`(딥그린·루비 위험·사각), `tokens.radius.button` 5, `MetalIcon`·`components.Button`·`ActionButton`(danger·selected) 이 면 사용. 화면: 메인·계정·친구·비교·대기실(헤더·메뉴 금속)·방 설정·바이인·사운드·팟 상세·리버 째기·웹 확인 창. "새 경기 준비" 확인 최종 버튼 destructive(루비)
- 테스트: testing.md "6-5-1" 절. p2-browser 844×390만 알려진 FT-BUG-024
- 미실행·미검증: 실기기 전반, 네이티브 Alert 모양, 스크린리더
- 검수 요청: `FaceSvg` 비활성·선택 표현의 대비, 일반 기능 버튼 primary/secondary가 같은 딥그린인 점(지시대로, 강조 차이 없음), 이제 쓰이지 않는 `metal=false` 분기·`Gradient finish="button"`·v1/v2 보석(보고만, 삭제 안 함), 바꾼 테스트 기대값이 승인 디자인과 일치하는지
- 승인 대기: 커밋·push·배포, 미사용 코드 정리 여부

### 2026-12-02 KST · Claude Code · 6-5 사전 조사(UI 전체 캡처·분석)
- 브랜치/HEAD/dirty: feature/seat-management / bfbb8c6 / `.agents/`·007 SQL 미추적(미변경), 이 문서·체크리스트만 수정
- 한 일: 실제 `App.tsx`를 로컬 서버(127.0.0.1)와 메모리 가짜 인증으로 실행해 전 화면 촬영(`.qa-web/ui-audit-65/`: mobile 103·desktop 32·overview 6·ZIP·ANALYSIS.md·tools). 앱 코드 무변경
- 테스트: 촬영 스크립트 1회 완주, 보조 단계 실패 2건(화면은 촬영됨). 외부 요청 0(루프백만)
- 미구현 확인: 이메일 로그인·회원가입, 본인 통산 전적, 경기 기록 목록·상세, 별도 설정 화면
- 검수 요청: ANALYSIS.md 5·6절(불일치·중복) 판단, 참여 배너–채팅 버튼 겹침(049·090·100), 오늘 결과 창 안 히스토리 탭 겹침(069)
- 승인 대기: 6-5 착수 범위와 중복 UI 정리 여부


### 2026-12-03 KST · Codex · 6-5-2 구현 및 로컬 검증

- feature/seat-management, HEAD 327a8e4. 구현 파일은 미커밋이며 사용자 최종 검토 대기.
- UI/UX Pro Max의 터치 영역, 대비, 오류 위치와 반응형 지침을 확인했다. 승인된 차콜 토큰과 6-5-1 버튼, 기존 좌석·서버 정책을 기준으로 적용했다.
- TypeScript, 모바일 단위 176/176, 디자인 검사 48/48, 게임 E2E 7핸드, 웹 내보내기·릴리스 검사 통과. 격리 Playwright에서 6개 폭의 좌석 및 방 생성·입장 복구·설정·착석 및 리바이 승인·복귀·퇴장을 확인했다.
- 실제 모바일 키보드, iOS Safe Area, 설치 PWA는 실기기 확인 대기. 중복 초대 및 퇴장 경로 통합은 별도 승인 대상이다.

### 2026-12-03 KST · Codex · 6-5-2 D안 최종 디자인 승인 반영

- 비게임 화면에 고정 차콜·무광 샴페인 스타일 적용. 방 생성 설정은 D안, 대기방의 기존 방 설정과 인게임은 6-5-1 유지. 대체 팔레트와 미리보기 스크립트는 제품 소스에 없음.
- Playwright 390×844 30개 상태 촬영, 6개 폭 좌석과 시작 버튼 검사 통과, 키보드 포커스 링 및 게임·대기방 스타일 경계 확인. 전적 오류 캡처의 403은 테스트 fixture. 실기기와 보조 기술 실사용 미검증.
- 작업 트리에만 반영. 다음 승인 전 커밋·push·배포 금지.

### 2026-12-03 KST · Codex · 6-5-2 일반 게임 인터페이스 D안 확대

- 차콜·무광 스타일을 대기방 및 인게임 일반 메뉴, 복기, 채팅, 승인, 초대, 순위, 설정과 일반 모달에 확대했다. 선택형 테마는 도입하지 않았다. 인게임 액션·예약·레이즈 및 올인 확인은 기존 6-5-1을 유지한다.
- 변경 직전 작업본과 Playwright 비교 결과, 4개 폭의 12개 좌표 묶음과 32개 액션 상태의 기록이 동일했다. 액션 토큰·ActionBar·RaiseSheet 파일 해시도 동일하다. 6개 폭 대기방 좌석·시작 버튼과 설정·입장 복구·착석·리바이 승인·퇴장 확인.
- TypeScript, 모바일 단위 176/176, 디자인 시스템 48/48, 웹/PWA 내보내기·검사 통과. 실기기 및 네이티브 OS 팝업 외형 미검증. 초대, 퇴장, 승인 표시의 중복 경로는 유지.
- HEAD 327a8e4. 검토 대기 중이며 신규 커밋, push 및 배포 없음.

### 2026-12-03 KST · Codex · 6-5-2 중복 정리 및 최종 검토

- 기록의 초대 공유, 메뉴의 코드 복사, 방장 본문 중복 안내, 홈의 정원 ±를 제거했다. 상단 초대 공유·복사, 메뉴 공유·승인, 참가자 본인 대기 안내, 설정의 정원 변경, 복귀·퇴장 경로를 확인했다.
- 320×568의 혼합 착석 겹침을 대기방 지도의 최소 세로 간격으로 수정했다. 5·9·10명 착석 × 방장·관전자 × 6개 폭(36조합)에서 터치 영역과 시각 요소의 좌석 간 겹침이 없었다.
- 액션 시각 기록 32개 동일. 일반 PC 헤더의 기록 버튼만 명칭 변경으로 4px 차이. 모바일 단위 176/176, 테이블 UX E2E 43/43, 디자인 48/48 확인.
- 기록 창의 복기와 게임 우측 복기는 후속 검토 후보. 실기기·네이티브 공유·보조 기술 실사용은 미검증. 사용자 최종 검토 대기, HEAD 327a8e4.

### 2026-12-03 KST · Codex · 6-5-2 승인 Matte 구현

- D안 일반 UI 및 승인된 중복 정리와 함께 액션 버튼·예약·레이즈 입력·프리셋·게이지·웹 올인 확인에 승인된 Matte 면을 적용했다. 버튼 크기, 좌표, 전송 동작 및 서버 정책은 유지했다.
- 현재 HEAD 327a8e4, 변경은 미커밋. 테스트 근거는 testing.md 6-5-2 절. 기록 창과 우측 복기의 중복은 후속 검토한다. 실기기 및 설치 PWA는 7단계 FT-TEST-013.


### 2026-12-04 · 6-5-2 완료

FT-UI-020 사용자 최종 승인. 자동 검증 근거는 testing.md의 6-5-2 절. 실기기·설치 PWA는 FT-TEST-013에서 확인한다. 6-5-3은 FT-UI-032 인게임 일반 인터페이스이며 친구·전적·프로필은 6-5-4 FT-UI-033이다.

### 6-5-4 친구·전적 사전 조사 자료 (2026-12-04)

FT-UI-033에서 기존 무광 디자인 기준으로 촬영한 친구·전적 자료를 재사용한다. 로컬 임시 폴더 경로다.

- 화면별 모바일·PC 갤러리: C:/Users/jwseo/AppData/Local/Temp/table-mate-friends-audit-20261204/index.html
- 모바일 통합 이미지: C:/Users/jwseo/AppData/Local/Temp/table-mate-friends-audit-20261204/mobile-overview.png

### 2026-12-04 · 6-5-3 FT-UI-032 승인 및 완료

- 기준 `feature/seat-management`, 부모 커밋 `e044193`. 6-5-3 사용자 최종 승인 및 로컬 검증 완료. 다음 디자인 작업은 6-5-4 FT-UI-033.
- 플레이에 필요한 영역을 유지하면서 참여 안내·채팅·복기 버튼을 분리했다. 오늘의 게임 결과에서 중첩 복기를 제거하고 기존 복기 패널에 연결했다. 현재 결과·복기·방 누적 순수익은 각각의 집계 기준을 유지한다.
- 복기·결과·채팅과 바이인·리바이·퇴장·효과음·팟 상세 화면을 정리했다. 재현과 검증 근거는 [테스트 기록](../testing.md#6-5-3-ft-ui-032-인게임-일반-인터페이스)에 있다.
- 우측 복기가 열리면 기존 열기 화살표를 숨기고, 상단 닫기로 복귀한다. 입력 회귀는 현재 메인 구조와 실제 Enter 제출을 확인한다. 효과음 설정의 세부 조작 UX는 8단계 FT-ANIM-019이며 실기기·설치 PWA는 FT-TEST-013이다.
- 백업 전 읽기 전용 확인에서 Railway 운영·테스트의 배포 트리거는 0개, PR 배포는 꺼져 있었고, 연결된 Cloudflare Pages의 Production 자동 배포와 Preview 빌드도 꺼져 있었다.
- 변경 전후 모바일·PC PNG와 통합 이미지의 로컬 임시 갤러리: `C:/Users/jwseo/AppData/Local/Temp/table-mate-653-implementation/index.html`

### 2026-12-04 · 클래식 네이비 카드 뒷면 적용

FT-UI-021 후속 작업. `7196012` 기준으로 구현했으며 2026-12-06 사용자 최종 승인 및 로컬 검증을 완료했다. 공통 `ClassicCardDrawing`에서 투명 PNG를 사용하므로 미공개 카드와 리버 째기에도 동일한 에셋이 적용된다. [검증 기록](../testing.md#2026-12-04--ft-ui-021-클래식-네이비-카드-뒷면)을 참고한다.

320px 베팅 칩 검사 실패 5건은 기존 문제다. 리버 째기 녹색 UI는 6-5-6, 실기기 렌더링·메모리·PWA 오프라인은 7단계 FT-TEST-013에서 점검한다.

### 2026-12-06 · 6-5-4 FT-UI-033 승인 및 완료

- `feature/seat-management`, 기준 부모 `33721c2`. 사용자 최종 승인 및 로컬 검증 완료.
- 친구·요청 목록은 기존 RPC 응답에서 16개씩 렌더링한다. 기존 인게임 animalFor를 계정 고유 ID에 적용해 친구·전적 화면에서 같은 아바타를 사용한다. 삭제 확인·코드 공유·닉네임 저장과 전적 권한 및 집계는 기존 경로를 따른다.
- 전적은 후보 목록 하나, 대상 슬롯 둘, 공통 결과 화면으로 정리했다. 결과에서 한 대상만 교체할 수 있다. 팟 획득률은 사람별 실제 비율이다.
- 변경 전후 모바일·PC 갤러리: `C:/Users/jwseo/AppData/Local/Temp/table-mate-654/index.html`. 2026-12-04 자료를 재사용했다.
- [검증 기록](../testing.md#6-5-4-ft-ui-033-친구전적프로필). 운영 Supabase 연동, 네이티브 공유 시트 및 설치형 PWA는 7단계 FT-TEST-013에서 확인한다.

- 최종 검토 반영: 전적 오류의 재시도 중복을 제거하고 로딩 중 재요청을 잠갔다. 친구 코드 웹 공유 모달의 기기 공유만 샴페인 골드로 강조했다. 최종 캡처: C:/Users/jwseo/AppData/Local/Temp/table-mate-654-final/index.html

### 2026-12-06 · 6-5-5 FT-UI-029 승인 및 완료

- `feature/seat-management`, 기준 부모 `7a32d13`. 사용자 최종 승인 및 로컬 검증 완료.
- 사운드 설정의 볼륨 프리셋과 미리 듣기 UI는 제거했고 내부 오디오 기능은 유지했다. 전체·게임 상태는 기존 `table-audio`에 저장한다. 이전의 양수 볼륨·음소거·개별 gain을 보존하며, 볼륨 0에서는 사용자가 전체 ON을 명시할 때 기본 레벨을 복구한다.
- 배경 음악 OFF와 UI 효과음 ON은 비활성 기본값이며 FT-ANIM-019에서 연결한다. 기존 인게임 카드 공개 효과음은 변경하지 않았다.
- 변경 전후 모바일·PC 갤러리: `C:/Users/jwseo/AppData/Local/Temp/table-mate-655/index.html`. [검증 기록](../testing.md#6-5-5-ft-ui-029-사운드-설정).

실기기 청취 및 설치형 PWA에서 사운드 설정 복원은 7단계 FT-TEST-013에 포함한다.

### 2026-12-06 KST · Claude Code · 구현(6-5-6 FT-UI-028 최종 디자인 통일·UI 안정화)
- 브랜치/HEAD/dirty: feature/seat-management / `a3a29aa` / 앱·테스트·검사 스크립트·문서 수정(미커밋), 신규 `apps/mobile/test/design-656.test.cjs`·`scripts/test-matte-sweep.cjs`. `.agents/`·007 SQL 미변경
- 한 일: 독립 검토 R656-01·02·04·05·06·07·08·11·12·13·14 반영. 선택/포커스 분리, 기본 면 승인 Matte(`TONE_FALLBACK`·`ROLE_MATTE`, 프리뷰만 `legacyFace`·`legacyMetal`), `outsideGame` 토큰 확장, 일반 화면 `font()`, 리버 째기 D안, 녹색 잔존 정리, 래빗 SVG·44px, 모달 Reduce Motion, 문구 정리, 미사용 코드 정리(`TableSeat` grid, `RaiseGauge` 기본 스킨, `pressedShift`, `buttonLabel`, 미사용 스타일). 상세 [디자인 시스템 6-5-6](../table-mate-design-system.md#6-5-6-최종-통일-ft-ui-028)
- 테스트: [testing.md 6-5-6](../testing.md#6-5-6-ft-ui-028-최종-디자인-통일ui-안정화) — 격리 환경(Node 22·Linux Chrome) 기준
- 미실행·미검증: Windows Node 24 재실행, 웹/PWA 내보내기, `test-p2-browser`, 서버 pglite 6건, 실기기. 기존 실패: capacity E2E(제거된 홈 정원 버튼), player-panel-game 9/13, player-panel-preview 85/88
- 레이즈 패널(v2): 2026-12-06 사용자 결정: 레이즈 패널은 기존 하단 고정 배치를 유지하고, 패널이 열린 동안의 일시적인 게임 화면 가림(작은 화면의 내 카드·패널 포함)을 허용한다. 6-5-6에서 시험한 상단 이동 로직과 이에 딸린 가림 실패 조건은 승인되지 않아 제거했고, 레이즈 배치 코드와 검사(`RaiseControls.tsx`·`test-raise-ingame.cjs`·`test-ingame-ux.cjs`)는 `a3a29aa`와 같다.
- 검수 요청: 선택 링 색 `#D2BA82`→`#DCC38F` 통합, 일반 화면 글꼴 변경의 실기기 인상, 검사 기대값 교체(design-system·menu-approval)가 승인 디자인과 일치하는지
- 승인 대기: 커밋·push·배포

### 2026-12-06 KST · Claude Code · 검증(6-5-6 v2 Windows 재검증)
- 브랜치/HEAD/dirty: feature/seat-management / `a3a29aa` / v2 패치 적용본 + 끝 공백 1건 정리, `test-capacity-e2e.cjs` 진입 경로 수정, FT-UI-001 대체 완료 처리(체크리스트). `.agents/`·007 SQL 미변경
- 결정: 레이즈 패널 하단 고정·일시적 가림 허용 확정(디자인 재변경 없음). v2 변경 방향 사용자 승인
- 테스트: [testing.md 6-5-6 v2 Windows](../testing.md#6-5-6-v2-windows-node-24-재검증-2026-12-06-사용자-승인-방향) — 12단계 중 11단계 통과, `test-p2-browser`는 6-5-4 이후 갱신되지 않은 친구 비교 단계에서 실패(기존 노후)
- 미검증: 실기기·설치형 PWA·스크린리더(FT-TEST-013), FT-UI-008, p2-browser 나머지 폭
- 승인 대기: 커밋·push·배포, `test-p2-browser` 친구 비교 단계 갱신 여부

### 2026-12-06 KST · Claude Code · 마감(6-5-6 최종 완료·커밋·push)
- 브랜치/HEAD: feature/seat-management / 6-5-6 로컬 커밋(부모 `a3a29aa`). 미추적 `.agents/`·007 SQL은 커밋 제외
- 한 일: `test-p2-browser` 친구 비교 단계를 대상 슬롯 흐름으로 갱신, Windows 재실행(5개 폭 통과, 844×390 FT-BUG-024만), 진단으로 FT-BUG-020 겹침 0 확인. FT-UI-028·FT-BUG-020·FT-UI-025 VERIFIED, FT-BUG-025·026 등록
- 테스트: [testing.md 6-5-6 최종 마감](../testing.md#6-5-6-최종-마감-test-p2-browser-갱신과-결함-분류-2026-12-06)
- 미검증: 실기기·설치형 PWA·스크린리더(FT-TEST-013), FT-BUG-024·FT-UI-008
- 배포: 없음(Railway·Cloudflare·Supabase 변경 없음)
