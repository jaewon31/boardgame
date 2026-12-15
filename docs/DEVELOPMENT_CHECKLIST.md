# Table Mate 공통 개발 체크리스트 (Claude Code · Codex)

## 2026-12-11 · 운영 TEST 및 PRODUCTION 배포

FT-OPS-014 운영 백업 세트 및 로컬 무결성 검증 완료. 운영 복원은 미실행. TEST에서 실서버 로그인·좌석 승인·게임 정산·재접속·방장 위임을 확인했다. FT-OPS-012 및 7-6, FT-BUG-036 P2 BACKLOG 유지. 물리 기기와 지인 플레이는 [실기기 체크리스트](web-device-checklist.md)에서 진행한다. [배포 기록](web-deployment.md#2026-12-11--testproduction-동시-배포-성공)

작성: 2026-11-23 17:45 KST · Claude Code · 기준 브랜치 `fix/multiplayer-stability` / HEAD `8b34827` (작성 시 dirty: `docs/ai/HANDOFF.md` 수정, `supabase/migrations/007_friend_stats_permission.sql` 미추적 — 이 문서 작업과 무관, 보존)

이 문서는 Claude Code와 Codex가 함께 쓰는 **작업 항목 상태의 단일 기준**이다. 작업 ID·상태·담당·완료 조건·검증 결과는 여기서만 확정한다. 다른 문서와의 역할 구분:

| 문서 | 담는 것 | 이 문서와의 관계 |
| --- | --- | --- |
| [AGENTS.md](../AGENTS.md) | 두 AI 공통 규칙·승인 경계 | 규칙의 원본. 여기서는 체크리스트 운영 규칙만 둔다 |
| [AI 인계](ai/HANDOFF.md) | 세션 단위 기준점, 진행 중 세부 기록, 원격 리소스 ID, 인계 기록 | 상세 근거·측정값은 인계 문서에 두고 여기서는 링크한다 |
| [현재 상태](PROJECT_STATUS.md) | 기능·배포 요약 현황 | 요약. 작업 항목 상태가 다르면 이 문서가 우선하고 차이를 기록한다 |
| [검증 절차](testing.md) · [실기기 체크리스트](web-device-checklist.md) | 명령·수동 시나리오·결과 양식 | 검증 방법의 원본. 여기서는 어떤 항목을 검증하는지만 연결한다 |
| [결정 기록](decisions.md) | 정책·설계 결정 | 항목이 결정을 기다리면 결정 후 그곳에 기록하고 여기서 링크한다 |

---

## 1. 운영 규칙

### 1.1 상태

| 상태 | 의미 | 체크박스 |
| --- | --- | --- |
| `BACKLOG` | 향후 개발 예정. 요구사항·선행 조건 미확정 | `[ ]` |
| `READY` | 요구사항과 선행 조건 확인 완료, 착수 가능 | `[ ]` |
| `IN_PROGRESS` | 담당자가 진행 중 (담당·시작 시각 필수) | `[ ]` |
| `IMPLEMENTED` | 구현 완료, 정의된 검증 미완료 | `[ ]` |
| `VERIFIED` | 완료 조건의 검증을 모두 통과(근거 필수) | `[x]` |
| `BLOCKED` | 선행 작업·결정·문제로 진행 불가 (사유 필수) | `[ ]` |
| `REOPENED` | 완료 후 문제 발견 (발견 근거·새 버그 ID 필수) | `[ ]` |
| `CANCELLED` | 취소 (사유·결정자 필수) | `[ ]` |

- `[x]`는 `VERIFIED`에서만 쓴다. 자동화 테스트·단일 PC 브라우저·봇 테스트만 통과한 항목은 실기기 검증이 완료 조건에 있으면 `VERIFIED`로 올리지 않는다.
- 요구사항이 불명확한 항목은 `BACKLOG`로 두고 **확인 필요** 표시와 질문을 적는다. 확인 전에는 구현하지 않는다.
- 상태를 내릴 때(`VERIFIED`→`REOPENED` 등)는 기존 검증 기록을 지우지 않고 아래에 새 기록을 덧붙인다.

### 1.2 ID

- 형식 `FT-<분류>-<3자리>`. 분류: `BUG`(결함), `TEST`(검증 작업), `OPS`(환경·배포·저장소 관리), `UI`, `ANIM`, `SOCIAL`, `FEAT`(그 외 기능).
- 새 ID는 해당 분류의 **최대 번호 + 1**. 기존 ID는 변경·재사용하지 않는다. 취소된 ID도 남긴다.
- 서로 다른 브랜치에서 같은 번호가 발급되면 병합 시 나중에 병합되는 쪽이 번호를 다시 발급하고, 원래 번호를 "이전 ID"로 남긴다.

### 1.3 항목 필드

모든 항목은 4~7절의 상세 블록에 다음을 가진다: ID · 작업명 · 우선순위 · 상태 · 담당 · 관련 파일/모듈 · 선행 · 구현 범위 · 완료 조건 · 검증 방법 · 검증 결과 · 관련 커밋/보고서. 아직 정할 수 없는 필드는 `미정`으로 쓰고 비우지 않는다.

- 우선순위: `P0` 게임 무결성·데이터·보안 / `P1` 실사용 차단·주요 체감 문제 / `P2` 개선 / `P3` 검토·향후
- 담당: `Claude Code`, `Codex`, `사용자`(실기기·청취·결정), `미지정`

### 1.4 작업 절차 (두 AI 공통)

**시작 전**
1. `git status --short --branch`, `git branch --show-current`, `git log -5 --oneline`으로 상태 확인. 미커밋·미추적 변경은 보존한다.
2. 이 문서와 [AI 인계](ai/HANDOFF.md)를 읽고 `git status`와 대조한다.
3. 대상 항목의 선행 조건과 상태 확인. `IN_PROGRESS`이고 담당이 다른 AI면 착수하지 않고 사용자에게 확인한다.
4. 관련 코드·문서 확인 후 작업 범위와 완료 조건을 확정한다(사용자 요청 범위 밖은 하지 않는다).

**진행 중**
5. 착수 시 상태를 `IN_PROGRESS`, 담당과 시작 시각(KST)·브랜치를 기록한다.
6. 승인된 범위만 수정한다. 서버 게임 규칙·칩 정산·권한 검증 변경이 필요하면 이유와 영향을 먼저 보고하고 승인을 받는다.
7. 새 버그는 새 ID로 등록한다. 범위가 바뀌면 기존 블록을 덮어쓰지 말고 "변경 이력" 줄을 추가한다.
7-1. (2026-12-02 사용자 지시) 모든 기능·UI 수정 때 중복을 점검한다: 기능, 기존 버튼과 새 조작 방식, 진입 경로, 문구·상태·배지·아이콘, 불필요해진 UI·코드, 공통 컴포넌트와 개별 구현. 찾으면 결과 보고에 기존 요소·신규 요소·중복 이유·제거/통합/유지 권장안·영향 범위를 적는다. 승인 없이 기존 기능·UI를 제거하지 않고, 남기는 중복도 이유를 적는다. [결정 기록](decisions.md#공통-개발-원칙-중복-기능ui-점검-2026-12-02-사용자-지시-모든-기능ui-수정에-필수)

**종료 시**
8. 변경 파일, 실행한 테스트(명령·환경·통과/실패 수), 미실행·미검증 범위, 커밋 해시를 해당 항목 "검증 결과"에 기록한다. 실패·미실행은 숨기지 않는다.
9. 상태를 갱신한다(대부분 `IMPLEMENTED`. `VERIFIED`는 완료 조건 전부의 근거가 있을 때만).
10. 남은 위험·후속 작업을 새 항목 또는 해당 항목에 기록하고, 8절 작업 이력과 [AI 인계](ai/HANDOFF.md) 5절 양식에 인계를 남긴다.

### 1.5 충돌 방지

- 담당 기록은 파일 잠금이 아니다. 작업 시작·커밋 전에 `git status`와 `git diff`로 실제 충돌을 확인한다.
- 같은 항목을 두 AI가 동시에 구현하지 않는다. 같은 작업본을 동시에 쓰지 않으며, 병렬 작업은 사용자 승인 후 `git worktree`로 분리한다([AGENTS.md](../AGENTS.md)).
- 다른 브랜치에서 이 문서가 바뀌었으면 병합 시 항목별로 대조한다. "최신 파일로 통째 덮어쓰기"를 하지 않는다. 같은 항목의 상태가 다르면 근거가 있는 쪽을 따르고, 판단할 수 없으면 두 기록을 모두 남기고 사용자에게 보고한다.
- 작성자를 알 수 없는 미커밋 변경은 사용자 작업으로 간주해 보존한다. force push, `reset`, `clean`, 임의 `checkout`을 하지 않는다. 충돌이 나면 임의로 해결하지 말고 파일과 영향을 보고한다.

### 1.6 새 요구사항 등록

새 체크리스트 파일을 만들지 않고 이 문서에 추가한다. ① 기존 항목과 중복 확인(있으면 그 항목에 변경 이력 추가) → ② ID 발급 → ③ 분류·우선순위·선행 → ④ 구현 범위·완료 조건 → ⑤ 담당(미정이면 `미지정`) → ⑥ 관련 문서 링크 → ⑦ 요약표에 행 추가 → ⑧ 8절 작업 이력에 한 줄.

---

### 1.7 실사용 테스트 환경 고정 (2026-11-25 23:21 사용자 결정, 근거 [decisions.md](decisions.md))

- 고정 환경(이 조합만 실사용 테스트에 사용):
  - 웹: `https://fix-multiplayer-stability.friends-table-staging.pages.dev`(Cloudflare Pages `friends-table-staging`, Preview 브랜치 `fix-multiplayer-stability`)
  - 서버: Railway 프로젝트 `friends-table-mp-test`, 서비스 `boardgame-server-test`(테스트 프로젝트 내부 환경 `production`)
  - 인증·친구: 기존 테스트 Supabase(`lahnhofedtomephzmoty`) 유지
  - 저장소: 기존 Railway Volume `boardgame-server-test-volume`(`/data`)과 `STATE_DB_PATH=/data/boardgame.sqlite`·`STATS_DB_PATH=/data/stats.sqlite` 유지
- 데이터 보존: 친구들과 계속 쓰는 실사용 환경이므로 이후 배포에서도 기존 계정(테스트 Supabase)·친구 목록·경기 전적(`stats.sqlite`)·방 상태를 보존한다. 배포 전 방 0개 확인과 SQLite 백업(해시 2회 일치·`integrity_check`)을 매번 한다([좌석 관리](seat-management.md) 12.5).
- 재사용: 신규 기능·새 브랜치도 실사용 테스트 배포는 이 환경에 한다(Preview 브랜치명·URL 그대로, 다른 Pages 브랜치·Railway 서비스·Supabase 프로젝트를 새로 만들지 않음).
- 금지(사용자 명시 승인 없이): DB 초기화·SQLite 파일 덮어쓰기·삭제, Volume 삭제·교체, Supabase 프로젝트 변경, 테스트 URL(Preview 브랜치명) 변경, 경로 변수 변경. 복구가 필요해도 임의로 하지 않고 보고한다(복구 방식은 새 경로 + 경로 변수 전환, 12.5).
- 호환성: 저장 형식(체크포인트 JSON·`stats.sqlite` 스키마)이나 Supabase 스키마를 바꾸는 변경은 기존 데이터를 그대로 읽는지 테스트 DB 사본으로 먼저 검증하고, 테스트 Supabase 마이그레이션 적용은 별도 승인.
- 자동화 테스트 격리: 자동 테스트·E2E는 실제 테스트 사용자 데이터에 접근하지 않는다. 현재 서버 테스트는 임시/메모리 DB와 가짜 Supabase 주소, 브라우저 E2E(`scripts/test-seat-e2e.cjs`·`test-game-e2e.cjs`)는 `127.0.0.1` 서버·메모리 로비·테스트 토큰을 쓰고, 게임 E2E는 번들에 `supabase.co`·`railway.app`·`pages.dev`가 있으면 실패한다. 새 자동화도 이 격리를 따른다(테스트 서버·테스트 Supabase를 대상으로 하는 자동 스크립트 금지).
- 배포 후 확인(스모크)은 기존 테스트 계정으로 최소 동작만 하고, 만든 방은 나가서 닫는다. 핸드를 진행하면 전적이 기록되므로 필요한 경우에만 한다.

### 1.8 Git push와 배포 분리 (2026-11-26 00:13 사용자 결정, 근거 [decisions.md](decisions.md))

- 원칙: Git commit·push는 어떤 브랜치든 배포와 독립이다. push는 배포를 일으키지 않으며, 실제 서비스 배포는 명시적 승인 후 정해진 명령으로만 한다.
- Cloudflare Pages `friends-table-staging`: Git 연결은 유지(끊으면 다시 연결 불가, Direct Upload 전환도 불가)하고 Branch control에서 **Production 자동 배포 끔**, **Preview 브랜치 None**(사용자 설정, 2026-11-26 00:13 이전). 배포는 `wrangler pages deploy <dist> --project-name friends-table-staging --branch <고정 브랜치>`만 사용: 실사용 테스트 `fix-multiplayer-stability`, 운영 `deploy/web-staging`(운영은 별도 승인). `--branch` 생략 금지.
- Railway 운영 `@boardgame/server`: 저장소(`main`) 연결은 유지, **자동 배포 끔**(2026-11-26 00:13 확인 "Auto deploy is disabled"). `main` 병합·push만으로는 운영이 바뀌지 않으므로 운영 반영은 별도 승인 후 수동 배포(방법은 실행 전 확인·기록).
- Railway 실사용 테스트 `boardgame-server-test`: 소스 연결 없음, 기존처럼 깨끗한 worktree에서 ID를 명시한 `railway up`(승인 후)만.
- PR 환경은 두 Railway 프로젝트 모두 꺼짐 유지. GitHub Actions(`check.yml`·`server-image.yml`)는 검사만 하며 배포하지 않는다.
- 배포 전후 기록: 배포 전 현재 배포 ID를 확인하고, 배포 후 새 ID·커밋을 HANDOFF와 체크리스트에 남긴다. 자동 배포 설정을 다시 켜는 것은 별도 승인.
- 이유: 개발 브랜치를 자유롭게 push(백업·리뷰)하면서도 운영과 친구들이 쓰는 실사용 테스트 환경이 의도치 않게 바뀌지 않게 한다. 특히 Git 브랜치 `fix/multiplayer-stability`의 자동 Preview 빌드는 실사용 테스트 URL과 같은 별칭(`fix-multiplayer-stability`)을 써서 덮어쓸 수 있었다(2026-11-23 `563519fd` 사례).
- 확인 한계: Cloudflare 대시보드는 에이전트 브라우저 로그인 실패로 직접 읽지 못했다. 설정은 사용자 보고 기준이며, 2026-11-26 `feature/seat-management` push 뒤 Pages 배포 목록에 새 배포가 없는지로 간접 확인한다.
- 검증 상태(2026-11-26 11:40): Cloudflare 자동 배포 끄기는 **간접 검증 상태**(`FT-OPS-011` 검증 결과 참조). Railway 운영은 설정 화면으로 직접 확인
- 기준 배포 ID(정책 적용 시점):

  | 대상 | 배포 ID | 코드 | 방식 |
  | --- | --- | --- | --- |
  | Railway 운영 `Friends Table`/`@boardgame/server` | `31138bb5-8c6f-4026-a324-5b876b510be1` | `e230511` | GitHub 자동 배포(2026-11-23, 자동 배포 끄기 전) |
  | Railway 실사용 테스트 `friends-table-mp-test`/`boardgame-server-test` | `e6a6ab8b-b39f-462e-aea1-cee2f46befbc` | `3a28b09` | CLI `railway up`(2026-11-25 17:55) |
  | Pages 운영 `friends-table-staging.pages.dev`(브랜치 `deploy/web-staging`) | `8c79e8b3-8dd9-4e96-ac1d-3d282d3ab5fb` | `e230511` | 2026-11-23 |
  | Pages 실사용 Preview `fix-multiplayer-stability` | `e35d3e5e-34f0-4013-ab45-a76977942beb` | `3a28b09` | `wrangler pages deploy --branch fix-multiplayer-stability`(2026-11-25 17:59) |

## 2. 현재 프로젝트 상태 (2026-11-23 17:45 KST)

### 2.1 확인된 구현 상태

- 구조: `apps/mobile`(Expo 58 / RN Web, 화면·입력·오디오), `apps/server`(Node HTTP/WebSocket, 게임 규칙·권한·SQLite), `packages/shared`(프로토콜 타입), `supabase`(인증·프로필·친구 RLS/RPC). 상세는 [아키텍처](architecture.md).
- 존재하는 기능(코드 확인): 익명 로그인·닉네임, 방 생성·초대 코드·초대 링크, 최대 6인 홀덤(올인·사이드팟·스플릿·런아웃·리버 스퀴즈), 쇼다운 참여자의 본인 패 공개(`revealCards`), 칩 리셋(`resetChips`), 핸드 리뷰(최근 10핸드), 친구·친구 전적 비교, 효과음(음소거·전체 음량 4단계·효과음별 음량), 턴 타이머 바, 닉네임 이니셜 아바타, 베팅 프리셋 패널.
- 없는 기능(코드 검색 결과 관련 메시지·화면 없음): 채팅, 이모티콘·리액션, 쇼다운 없는 핸드의 SHOW/MUCK, 래빗 헌팅, 칩 이동 애니메이션, 애니메이션 강도 설정, 핸드 리플레이·공유.

### 2.2 최근 검증 결과와 범위

| 일시 (KST) | 대상 | 범위 | 결과 | 근거 |
| --- | --- | --- | --- | --- |
| 11-22 | `290cb8a` | 로컬 4인 headless Chrome E2E(로컬 서버·인증 대체) 7핸드 | 통과. 카드 공개 p50 10–12ms, 늦은 액션음 0/351. 청취 불가 | [인계](ai/HANDOFF.md) 5절 11-22 20:30 기록, [testing](testing.md) |
| 11-23 14:20 | 테스트 Railway 서버(`290cb8a`) | health·Origin 허용/거부·인증 거부·Supabase 연결 | 통과 | [인계](ai/HANDOFF.md) 2절 "서버 단독 검증" |
| 11-23 15:18 | Preview 웹(HEAD `8b34827`, 앱 코드는 `290cb8a`와 동일) + 테스트 서버 | 2인(A 실제 UI, B 프로토콜 봇) 4핸드, 초대 링크 재입장, 새로고침·재접속 | 통과. B UI 미검증 | [인계](ai/HANDOFF.md) 2절 "2인 E2E" |
| 11-23 15:50 | 위와 동일 | 4인(A 실제 UI, 봇 3) 6핸드: 액션·올인·사이드팟·순환·칩 보존·끊김·새로고침·초대 링크 | 12항목 통과. 봇 UI·청취·실기기 미검증 | [인계](ai/HANDOFF.md) 2절 "4인 E2E" |

모든 E2E는 **한 PC의 내장 브라우저**에서 실행했다(실제 사람 4명이 서로 다른 기기·네트워크로 한 테스트가 아님).

### 2.3 실기기 검증 여부

**미완료.** 현재 수정본(카드 공개·효과음 분리 `21c7297`, 초대 링크 `86656e4`, 재접속 `29085e1` 포함)은 사용자의 실제 플레이 검증이 끝나지 않았다. iPhone Safari·PWA, Android Chrome, 서로 다른 기기·네트워크, 실제 청취, 5~6인은 모두 미검증이다. [실기기 체크리스트](web-device-checklist.md)의 항목도 전부 미검증 상태다.

### 2.4 미해결 버그·결정 대기

- `FT-BUG-004` 끊긴 플레이어 차례 처리 — 2026-11-24 사용자 결정(연결 종료 확정 시 즉시 체크/폴드)으로 구현(IMPLEMENTED), 실플레이 대기
- `FT-BUG-005` WebSocket 메시지마다 Supabase 인증 RPC 호출(측정 `authMs` p50 53.7 · p95 163.4 · max 330.2 ms) — 2026-12-10 7-3-2 VERIFIED
- `FT-BUG-007` 앱 화면 클릭 중 OS 클립보드 쓰기 경고 1회 관찰(원인 미확인)
- `FT-BUG-001~003, 006` 구현 완료, 실기기 검증 대기

### 2.5 다음 개발 착수 조건 (Phase 게이트)

- **Phase 2 이후(UI·애니메이션·소셜)는 Phase 1의 실플레이 검증(`FT-TEST-001`)이 끝나고 사용자가 착수를 승인하기 전까지 시작하지 않는다.** 분석·설계 문서 작성도 사용자 요청이 있을 때만 한다.
- 실플레이에서 발견된 문제는 새 `FT-BUG` 항목으로 등록하고, 관련 기존 항목은 `REOPENED`로 바꾼다. P0·P1 버그가 열려 있으면 Phase 2 착수 전에 처리 여부를 사용자와 정한다.

### 2.6 기존 문서 간 차이 (근거 없이 한쪽을 정답으로 정하지 않음)

| 위치 | 기록 | 실제 확인 | 처리 |
| --- | --- | --- | --- |
| [인계](ai/HANDOFF.md) 1절 "미커밋 변경: 없음 예정" (11-22 22:57 갱신) | 미커밋 없음 | 11-23 17:45 `git status`: HANDOFF 자체 수정 + `007` 마이그레이션 미추적 | 인계 2절 본문(11-23 기록)이 더 최신. 1절 갱신은 해당 작업자 몫, 이 작업에서는 미수정 |
| [인계](ai/HANDOFF.md) 3절 표 #2·#3 "수정(미커밋)" | 미커밋 | 커밋 `21c7297` 존재, 같은 문서 2절은 "완료(`21c7297`)" | 3절 표가 오래된 서술로 보임. 미수정 |
| [현재 상태](PROJECT_STATUS.md) 갱신일 11-18 | 테스트 환경 "구축 미완료" | 인계 문서 11-23 기록: 구축·배포·E2E 진행 | 이 체크리스트에서 링크로 연결, 요약표 갱신은 별도 작업(`FT-OPS-007`) |
| `supabase/drafts/007_*` vs `supabase/migrations/007_*` | 문서 다수가 draft 경로 참조 | 두 파일 존재, 본문 동일(인계 기록), migrations 쪽은 미커밋 | `FT-OPS-002` |

---

## 3. 요약표

| ✓ | ID | 작업명 | 우선 | 상태 | 담당 | 선행 |
| --- | --- | --- | --- | --- | --- | --- |
| [ ] | FT-TEST-001 | 4~6인 실제 멀티플레이 검증(실기기·서로 다른 네트워크) | P0 | IN_PROGRESS | 사용자 | — |
| [ ] | FT-TEST-002 | 입장·퇴장·재접속 | P0 | READY | 사용자 | — |
| [ ] | FT-TEST-003 | 새로고침 후 게임 상태 복원 | P0 | READY | 사용자 | — |
| [ ] | FT-BUG-001 | 플랍·턴·리버 공개 지연 | P1 | IMPLEMENTED | — | — |
| [ ] | FT-TEST-004 | 턴 진행·타이머 동기화(타임아웃 포함) | P0 | READY | 사용자 | — |
| [ ] | FT-TEST-005 | 액션 버튼과 서버 처리 일치 | P0 | READY | 사용자 | — |
| [ ] | FT-TEST-006 | 칩 총합 보존 | P0 | READY | 사용자 | — |
| [ ] | FT-TEST-007 | 올인·사이드팟 정산 | P0 | READY | 사용자 | — |
| [ ] | FT-TEST-008 | 쇼다운·승자 판정 | P0 | READY | 사용자 | — |
| [ ] | FT-BUG-002 | 게임 효과음–카드 표시 동기화 | P1 | IMPLEMENTED | — | — |
| [ ] | FT-TEST-009 | 효과음 실제 청취 평가 | P1 | READY | 사용자 | FT-BUG-002 |
| [ ] | FT-TEST-010 | 모바일 브라우저·PWA 검증 | P1 | READY | 사용자 | — |
| [ ] | FT-BUG-003 | 초대 링크 `/join/*` 404 | P1 | IMPLEMENTED | — | — |
| [ ] | FT-BUG-004 | 연결 끊긴 플레이어 차례 처리 | P1 | IMPLEMENTED | Claude Code | 정책 결정 완료(2026-11-24) |
| [x] | FT-BUG-005 | WS 메시지별 Supabase 인증 지연 | P1 | VERIFIED | Claude Code | 7-3-2 D0~D15 승인 · Codex CONDITIONAL PASS 사용자 수용(2026-12-10) |
| [ ] | FT-BUG-006 | 재접속 교체 경쟁(4001) | P0 | IMPLEMENTED | — | — |
| [ ] | FT-BUG-007 | 앱 화면 클릭 중 OS 클립보드 쓰기 경고 | P2 | BACKLOG | 미지정 | 재현 |
| [ ] | FT-TEST-011 | 친구 전적 비교 실제 JWT E2E | P2 | BACKLOG | 미지정 | FT-OPS-002 |
| [ ] | FT-TEST-012 | 좌석·재접속·리바이(FT-FEAT-001~006, FT-BUG-004) 실기기·Preview 검증 | P1 | BLOCKED | 사용자 | FT-TEST-013으로 이관(2026-11-26 사용자 결정: 최대 인원 확장·UI 개선 후 통합 테스트) |
| [ ] | FT-TEST-013 | 통합 실기기 플레이테스트(좌석·재접속·리바이 + 최대 인원 확장 + UI 개선) | P1 | BACKLOG(실기기 실행 미착수) · 체크리스트 작성 VERIFIED(2026-12-08 사용자 승인, Codex F71-02 재검증 PASS): [실사용·실기기 체크리스트](seat-playtest-checklist.md) 7-3 중간·7-5 실기기·7-7 종합 단계 구분, 전 항목 미실행. 2026-12-09 7-2-2 오디오 후속 10절 추가(미실행) | 사용자 | FT-FEAT-007, FT-UI-001~006 |
| [ ] | FT-OPS-001 | 테스트 환경 중지·재시작 데이터 보존 검증 | P2 | BACKLOG | 미지정 | — |
| [ ] | FT-OPS-002 | 007 마이그레이션 정식 등록·draft 경로 정리 | P2 | BLOCKED | 미지정 | 사용자 승인 |
| [x] | FT-OPS-003 | GitHub 원격 백업 push | P2 | VERIFIED(사용자 승인 push 2026-11-30·12-02, `origin/feature/seat-management` = `bfbb8c6` 확인. 이후 커밋은 새 승인 필요) | 사용자 | 사용자 결정 |
| [ ] | FT-OPS-004 | Windows·Node 24에서 로컬 4인 E2E 실행기 실행 | P2 | READY | 미지정 | — |
| [ ] | FT-OPS-005 | Codex의 AGENTS.md 실제 로딩 확인 | P2 | BLOCKED | Codex | 2026-11-25 이후 사용량 |
| [ ] | FT-OPS-006 | npm 감사 권고 분류·호환 수정안 | P3 | BACKLOG | 미지정 | — |
| [ ] | FT-OPS-007 | PROJECT_STATUS 현황표 갱신 | P3 | READY | 미지정 | — |
| [x] | FT-OPS-009 | 테스트 SQLite 백업·복구 리허설(배포 전) | P1 | DONE | Claude Code | — |
| [x] | FT-OPS-010 | 실사용 테스트 환경 고정·데이터 보존 정책 기록 | P1 | DONE | Claude Code | — |
| [x] | FT-OPS-011 | Git push와 배포 분리(자동 배포 끄기·정책 기록) | P1 | DONE | 사용자(설정)·Claude Code(기록·확인) | — |
| [x] | FT-UI-001 | 액션 버튼–게임 로직 연결 분석·UI 변경 범위 결정 | P1 | SUPERSEDED · 대체 완료(2026-12-06 사용자 결정: 별도 분석 문서 대신 후속 구현으로 대체. 버튼→`onAct`→서버 `legal` 검증 경로는 FT-FEAT-009·6-4-3 FT-UI-017·FT-UI-031·FT-UI-020에서 구현·검증) | Claude Code | Phase 1 게이트 |
| [ ] | FT-UI-002 | 디자인 방향·색상·토큰 정의(독자 디자인) | P1 | IMPLEMENTED(6-2 FT-UI-010 → 6-5-2 D안 `outsideGame`·`ACTION_MATTE` → 2026-12-06 6-5-6 토큰 정리: 보조 글자·선택색·primary·보조 테두리 단일화, 일반 화면 글꼴 `font()`. 사용자 최종 승인 대기) | Codex·Claude Code | 사용자 공식 레퍼런스 |
| [ ] | FT-UI-003 | 세로형 테이블·고정 10개 좌석 배치 | P1 | IMPLEMENTED(2026-12-06 대조: 6-3·6-4-1 FT-UI-022 VERIFIED, `TABLE_SEAT_COUNT 10`, 카드·칩 126장 겹침 0·seat/table-ux E2E 통과. 가로 휴대폰은 FT-BUG-024 DEFERRED, 실기기 FT-TEST-013) | Claude Code | FT-UI-002 |
| [x] | FT-UI-004 | 플레이어 아바타·칩 정보 | P2 | VERIFIED(로컬 범위: 6-4-1 FT-UI-022에 흡수되어 사용자 승인·VERIFIED. 프로필 사진 업로드는 범위 밖, 실기기 FT-TEST-013) | Claude Code | FT-UI-003 |
| [ ] | FT-UI-005 | 카드·팟 가독성 | P1 | IMPLEMENTED(자동 검증 범위: FT-UI-021·FT-UI-016·카드 뒷면 승인, 2026-12-06 카드·칩 126장 0문제. 375×667 실기기 판독은 FT-TEST-013 미검증) | Claude Code | FT-UI-003 |
| [ ] | FT-UI-006 | 액션 바(Fold/Check/Call/Bet/Raise/All-in) | P1 | IMPLEMENTED(2026-12-06: 서버 `legal`과 버튼 대응·상시 3버튼·올인 확인 유지, 예약 표시와 포커스 분리 R656-02. matte-sweep 85/85·betting E2E 34·unified-buttons compare 차이 0. 실기기 미검증) | Claude Code | FT-UI-001 |
| [ ] | FT-UI-007 | 베팅 슬라이더·금액 프리셋 | P1 | IMPLEMENTED(자동 검증 범위: 세로 게이지·2x/3x/4x·팟 비율·직접 입력·바 확정, 레이즈 시트는 기존 하단 고정 유지·일시적 가림 허용(2026-12-06 사용자 결정), raise-ingame 93/93. 실기기 키보드·IME는 FT-TEST-013) | Claude Code | FT-UI-006 |
| [ ] | FT-UI-008 | 다양한 모바일 화면 크기 대응·검증 | P1 | BACKLOG(2026-12-06 대조: 자동 viewport 검사는 통과, 실기기·가로 화면(FT-BUG-024)·Safari 주소창 미검증으로 미완료 유지) | 미지정 | FT-UI-003~007 |
| [x] | FT-ANIM-001 | 서버 상태–시각 연출 분리 구조 설계 | P1 | VERIFIED(조건부: 2026-12-14 사용자 승인 · Codex 8-2 최종 독립 검증 FAIL → R3 수정 → Codex R3 최종 PASS · 로컬 범위 · 배포 없음 · 실기기·실제 청취·Safari/PWA/native·장기 성능은 10단계 이관) [8-2](verification/8-2/README.md) · [R3](verification/8-2/r3/README.md) · [Codex R3](verification/8-2/codex-r3/README.md) | Claude Code | Phase 1 게이트 |
| [ ] | FT-ANIM-002 | 카드 배분 애니메이션 | P2 | BACKLOG | 미지정 | FT-ANIM-001 |
| [ ] | FT-ANIM-003 | 플랍·턴·리버 공개 연출 | P2 | BACKLOG | 미지정 | FT-ANIM-001 |
| [ ] | FT-ANIM-004 | Fold 시 카드 이동 | P2 | BACKLOG | 미지정 | FT-ANIM-001 |
| [x] | FT-ANIM-005 | Call/Bet/Raise 칩 이동 | P2 | VERIFIED(조건부: 2026-12-14 사용자 승인 · Codex 8-2 최종 독립 검증 FAIL → R3 수정 → Codex R3 최종 PASS · 로컬 범위 · 배포 없음 · 실기기·실제 청취·Safari/PWA/native·장기 성능은 10단계 이관) [8-2](verification/8-2/README.md) · [R3](verification/8-2/r3/README.md) · [Codex R3](verification/8-2/codex-r3/README.md) | Claude Code | FT-ANIM-001 |
| [x] | FT-ANIM-006 | All-in 칩 연출 | P3 | VERIFIED(조건부: 2026-12-14 사용자 승인 · Codex 8-2 최종 독립 검증 FAIL → R3 수정 → Codex R3 최종 PASS · 로컬 범위 · 배포 없음 · 실기기·실제 청취·Safari/PWA/native·장기 성능은 10단계 이관) [8-2](verification/8-2/README.md) · [R3](verification/8-2/r3/README.md) · [Codex R3](verification/8-2/codex-r3/README.md) | Claude Code | FT-ANIM-005 |
| [x] | FT-ANIM-007 | 중앙 팟 형성 | P2 | VERIFIED(조건부: 2026-12-14 사용자 승인 · Codex 8-2 최종 독립 검증 FAIL → R3 수정 → Codex R3 최종 PASS · 로컬 범위 · 배포 없음 · 실기기·실제 청취·Safari/PWA/native·장기 성능은 10단계 이관) [8-2](verification/8-2/README.md) · [R3](verification/8-2/r3/README.md) · [Codex R3](verification/8-2/codex-r3/README.md) | Claude Code | FT-ANIM-005 |
| [x] | FT-ANIM-008 | 팟 승리 후 칩 이동 | P2 | VERIFIED(조건부: 2026-12-14 사용자 승인 · Codex 8-2 최종 독립 검증 FAIL → R3 수정 → Codex R3 최종 PASS · 로컬 범위 · 배포 없음 · 실기기·실제 청취·Safari/PWA/native·장기 성능은 10단계 이관) [8-2](verification/8-2/README.md) · [R3](verification/8-2/r3/README.md) · [Codex R3](verification/8-2/codex-r3/README.md) | Claude Code | FT-ANIM-007 |
| [x] | FT-ANIM-009 | 사이드팟별 수령자 연출 | P1 | VERIFIED(조건부: 2026-12-14 사용자 승인 · Codex 8-2 최종 독립 검증 FAIL → R3 수정 → Codex R3 최종 PASS · 로컬 범위 · 배포 없음 · 실기기·실제 청취·Safari/PWA/native·장기 성능은 10단계 이관) [8-2](verification/8-2/README.md) · [R3](verification/8-2/r3/README.md) · [Codex R3](verification/8-2/codex-r3/README.md) | Claude Code | FT-ANIM-008 |
| [ ] | FT-ANIM-010 | 쇼다운·승리 연출 | P2 | BACKLOG | 미지정 | FT-ANIM-001 |
| [ ] | FT-ANIM-011 | 현재 턴 플레이어 강조 | P2 | BACKLOG | 미지정 | FT-ANIM-001 |
| [ ] | FT-ANIM-012 | 턴 타이머 애니메이션 | P2 | BACKLOG | 미지정 | FT-ANIM-011 |
| [x] | FT-ANIM-013 | 리바이 칩 충전 연출 | P3 | VERIFIED(조건부: 2026-12-14 사용자 승인 · Codex 8-2 최종 독립 검증 FAIL → R3 수정 → Codex R3 최종 PASS · 로컬 범위 · 배포 없음 · 실기기·실제 청취·Safari/PWA/native·장기 성능은 10단계 이관) [8-2](verification/8-2/README.md) · [R3](verification/8-2/r3/README.md) · [Codex R3](verification/8-2/codex-r3/README.md) | Claude Code | FT-ANIM-001 |
| [x] | FT-ANIM-014 | 효과음–애니메이션 동기화 | P1 | VERIFIED(조건부: 2026-12-14 사용자 승인 · Codex 8-2 최종 독립 검증 FAIL → R3 수정 → Codex R3 최종 PASS · 로컬 범위 · 배포 없음 · 실기기·실제 청취·Safari/PWA/native·장기 성능은 10단계 이관) [8-2](verification/8-2/README.md) · [R3](verification/8-2/r3/README.md) · [Codex R3](verification/8-2/codex-r3/README.md) | Claude Code | FT-ANIM-002~013 |
| [ ] | FT-ANIM-015 | 애니메이션 강도·음량 설정 | P2 | BACKLOG | 미지정 | FT-ANIM-001 |
| [ ] | FT-ANIM-016 | 모바일 웹/PWA 성능 검증 | P1 | BACKLOG | 미지정 | FT-ANIM-002~015 |
| [x] | FT-ANIM-017 | 공통 버튼 터치음(카드 공개 예약·취소 포함) | P3 | VERIFIED(조건부: 2026-12-13 사용자 승인 · Codex 8-1 독립 검증 + R1·R2 최종 PASS · 로컬 범위 · 배포 없음 · 실기기 청취·Android 시스템 터치음·iOS/Android seek·OS 백그라운드는 최종 실전 테스트 FT-TEST-013으로 이관) [8-1 검증](verification/8-1/README.md) · [R1](verification/8-1/r1/README.md) · [R2](verification/8-1/r2/README.md) | Claude Code | FT-ANIM-014 |
| [x] | FT-ANIM-019 | 8단계 사운드 분류 연결(UI 효과음, 승인된 전체·분류별 ON/OFF 적용, 내부 gain 유지). **배경 음악은 2026-12-13 사용자 승인(A안)으로 개발 취소·설정 항목 제거** | P2 | VERIFIED(조건부: 2026-12-13 사용자 승인 · Codex 8-1 독립 검증 + R1·R2 최종 PASS · 로컬 범위 · 배포 없음 · 실기기 청취·Android 시스템 터치음·iOS/Android seek·OS 백그라운드는 최종 실전 테스트 FT-TEST-013으로 이관) [8-1 검증](verification/8-1/README.md) · [R1](verification/8-1/r1/README.md) · [R2](verification/8-1/r2/README.md) | Claude Code | FT-ANIM-018 |
| [x] | FT-ANIM-020 | 7-5 PLAY-07 플랍 3장 0/100/200 ms 순차 공개(소리 1회, 기존 모션 재사용, 클라이언트 표시만, Reduce Motion 즉시) | P2 | VERIFIED(조건부: 2026-12-13 사용자 최종 승인 · Codex 7-5 독립 검증 + R1 PASS · 7-5 마감 커밋 · 배포 없음 · PLAY-07 CONDITIONAL PASS — Chrome 0/100/200 ms 실측. 앱 백그라운드 복귀·OS Reduce Motion은 최종 실전 테스트로 이관) | Claude Code | FT-BUG-001 · FT-BUG-002 |
| [x] | FT-ANIM-018 | 8단계 전체 사운드 점검·개선(효과음 목록·길이, 연속·동시 재생, 중첩·중단·재시작·순차 정책, 볼륨·우선순위, 최대 동시 재생, 애니메이션 동기화, 플랫폼 차이, 백그라운드·재접속, 중복 이벤트) | P2 | VERIFIED(조건부: 2026-12-13 사용자 승인 · Codex 8-1 독립 검증 + R1·R2 최종 PASS · 로컬 범위 · 배포 없음 · 실기기 청취·Android 시스템 터치음·iOS/Android seek·OS 백그라운드는 최종 실전 테스트 FT-TEST-013으로 이관) [8-1 검증](verification/8-1/README.md) · [R1](verification/8-1/r1/README.md) · [R2](verification/8-1/r2/README.md) | Claude Code | FT-ANIM-014·FT-ANIM-017 |
| [x] | FT-SOCIAL-001 | 방 내부 실시간 채팅 | P2 | VERIFIED(FT-FEAT-011) | Claude Code | 5단계 지시 |
| [ ] | FT-SOCIAL-002 | 플레이어 옆 채팅 말풍선 | P2 | BACKLOG | 미지정 | FT-SOCIAL-001 |
| [x] | FT-SOCIAL-003 | 채팅 기록 보관 정책 | P2 | VERIFIED(FT-FEAT-011, 게임 세션 동안 메모리) | Claude Code | 사용자 결정 2026-11-28 |
| [x] | FT-SOCIAL-004 | 채팅 길이·전송 빈도 제한 | P1 | VERIFIED(FT-FEAT-011, 200자·초당 2회) | Claude Code | FT-SOCIAL-001 |
| [ ] | FT-SOCIAL-005 | 채팅 숨김·음소거 | P2 | BACKLOG | 미지정 | FT-SOCIAL-001 |
| [x] | FT-SOCIAL-006 | 기본 이모티콘·리액션(아바타 주변 표시) | P2 | VERIFIED(FT-FEAT-011, 일반·상대 지정형) | Claude Code | 5단계 지시 |
| [x] | FT-SOCIAL-007 | 리액션 전송 빈도 제한 | P1 | VERIFIED(FT-FEAT-011, 공통 3초) | Claude Code | FT-SOCIAL-006 |
| [ ] | FT-SOCIAL-008 | 개인별 리액션 숨김 | P2 | BACKLOG | 미지정 | FT-SOCIAL-006 |
| [x] | FT-SOCIAL-009 | 핸드 종료 직후 SHOW/MUCK | P2 | VERIFIED(FT-FEAT-011, 카드별 공개) | Claude Code | 사용자 결정 2026-11-28 |
| [x] | FT-SOCIAL-010 | 래빗 헌팅 | P3 | VERIFIED(FT-FEAT-011) | Claude Code | 사용자 결정 2026-11-28 |
| [ ] | FT-SOCIAL-011 | 핸드 리플레이(향후 검토) | P3 | BACKLOG | 미지정 | 확인 필요 |
| [ ] | FT-SOCIAL-012 | 승리 핸드 공유(향후 검토) | P3 | BACKLOG | 미지정 | 확인 필요 |
| [ ] | FT-SOCIAL-013 | 친구 간 비금전적 칩 던지기 연출(향후 검토) | P3 | BACKLOG | 미지정 | 확인 필요 |
| [ ] | FT-BUG-011 | 기여 단계가 가상 사이드팟·잘못된 자격으로 표시됨 | P1 | IMPLEMENTED | Codex | Claude 독립 검토/사용자 보완 승인 |
| [ ] | FT-RULE-001 | 동일 승리 자격의 원시 단계별 홀수 칩 분배 검토 | P2 | BACKLOG | 미지정 | 사용자 별도 규칙 검토 지시 |
| [ ] | FT-BUG-008 | game-timing 비교 테스트 간헐 실패(두 판이 다른 무작위 덱) | P2 | IMPLEMENTED | Claude Code | — |
| [ ] | FT-FEAT-001 | 6개 고정 좌석 표시·빈자리 직접 선택(방장 포함) | P1 | IMPLEMENTED | Claude Code | — |
| [ ] | FT-FEAT-002 | 신규 착석·재착석 방장 승인/거절(방장 본인은 즉시 착석) | P1 | IMPLEMENTED | Claude Code | FT-FEAT-001 |
| [ ] | FT-FEAT-003 | 연결 끊김 시 3분간 좌석·칩 보존 | P1 | IMPLEMENTED | Claude Code | FT-FEAT-002 (끊긴 차례 처리는 FT-BUG-004 그대로) |
| [ ] | FT-FEAT-004 | 좌석 해제 후 칩 잔액 보존·자발적 일어서기 | P1 | IMPLEMENTED | Claude Code | FT-FEAT-002 |
| [ ] | FT-FEAT-005 | 리바이 C안(희망 수량 요청 → 방장 승인, 기존 칩 + 승인 칩) | P1 | IMPLEMENTED | Claude Code | FT-FEAT-004 |
| [ ] | FT-FEAT-006 | 게임 중 착석 시 다음 핸드부터 참여(자리 해제·재착석 포함) | P1 | IMPLEMENTED | Claude Code | FT-FEAT-004 |
| [ ] | FT-FEAT-007 | 최대 인원 확장(착석 2~10·입장 20·고정 10석) | P1 | IMPLEMENTED | Codex | 사용자 확정(2026-11-27) |
| [ ] | FT-FEAT-008 | 좌측 슬라이드·테이블 착석·승인·초대·대기·칩 증감 순위표 | P2 | IMPLEMENTED | Claude Code | FT-FEAT-007·사용자 지시(2026-11-27) |
| [ ] | FT-FEAT-009 | 서버 관리 폴드·무조건 콜 사전 예약 + 상황별 액션 버튼·레이즈 UI(프리셋·세로 게이지·직접 입력·BB) | P2 | IMPLEMENTED | Codex (최종 보완) | FT-FEAT-008·사용자 지시(2026-11-27 13:04) |
| [ ] | FT-FEAT-010 | 현재 족보·공개 정보 승률·상세 게임 정보 | P2 | IMPLEMENTED | Codex | FT-FEAT-009·별도 지시 |
| [x] | FT-FEAT-011 | 5단계: 채팅·이모티콘·래빗 헌팅·카드 공개·복기 개선(북마크 제외) | P2 | VERIFIED(2026-11-29 5단계 완료, `9da134b` 사용자 Windows 최종 검증. 실기기 등은 9단계 FT-TEST-013 이월) | Claude Code | FT-FEAT-010·사용자 5단계 지시 |
| [ ] | FT-FEAT-012 | 프리플랍 GTO·복기 분석·수익화 | P3 | CANCELLED(2026-12-03 사용자 결정: 폐쇄형 무료 서비스, GTO 학습·수익화는 현재 개발 범위 제외. 재개는 새 지시) | 사용자 | — |
| [ ] | FT-FEAT-013 | 정식 출시 준비 | P2 | BACKLOG | 미지정 | FT-FEAT-012·별도 지시 |
| [x] | FT-FEAT-014 | 수동 방장 위임: 현재 방장이 좌측 메뉴에서 접속 중인 다른 착석 플레이어를 골라 최종 확인 후 즉시 위임(수락 절차 없음, 대기실·게임 중, 요청·핸드·칩 무영향, 재시작 후 유지, 자동 승계 유지) | P2 | VERIFIED(2026-12-11 · Codex 통합 독립 검증 CONDITIONAL PASS 사용자 수용(2026-12-11) · 저장 실패 회귀 통과 · 로컬 범위, 실기기·운영 미검증) | Claude Code | FT-UI-035 · FT-BUG-034 |
| [x] | FT-FEAT-015 | 7-5 PLAY-05 리버 스퀴즈 100% 개방 시 기존 공개 요청 즉시 호출(1회, 서버 권위), 서버는 이미 공개된 리버 요청을 오류 없이 무시(중복 공개·정산·다음 핸드 없음) | P1 | VERIFIED(조건부: 2026-12-13 사용자 최종 승인 · Codex 7-5 독립 검증 + R1 PASS · 7-5 마감 커밋 · 배포 없음 · PLAY-05 CONDITIONAL PASS + R1 추가 검증 PASS(다음 핸드 예정 시각 1회). 실제 접근성 조작·물리 버튼과 드래그 동시 조작은 최종 실전 테스트로 이관) | Claude Code | FT-BUG-039 |
| [x] | FT-FEAT-016 | 9-1-1 친구 접속 상태(온라인·게임 중·오프라인, 서버 판정, 상호 친구만, 변경 시에만 전송) | P2 | VERIFIED(로컬 범위: 2026-12-14 사용자 승인 · Codex R4 독립 검증 근거 · 2026-12-15 Codex R5 최종 PASS로 유지 · 9-1 커밋·원격 백업 · 배포 없음 · 실제 Supabase·실기기·PWA·백그라운드·스크린리더는 10단계 필수 검증) · 이력: IMPLEMENTED(2026-12-14 · 미커밋 · 배포 없음 · 서버 766/766 · 모바일 342/342 · Chrome E2E 19/19 · 실기기·운영 Supabase 미검증) [9-1](verification/9-1/README.md) · R1(2026-12-14 · Codex C91-01·04 수정 · 미커밋 · 서버 787/787 · 모바일 343/343 · Chrome E2E 21/21) [9-1 R1](verification/9-1/r1/README.md) · R2(2026-12-14 · Codex R1-01~04 · 미커밋 · 서버 801/801 · 모바일 343/343 · Chrome E2E 21/21) [9-1 R2](verification/9-1/r2/README.md) · R3(2026-12-14 · Codex R2-01~03 · 미커밋 · 서버 811/811 · 모바일 343/343 · Chrome E2E 21/21) [9-1 R3](verification/9-1/r3/README.md) · R4(2026-12-14 · Codex R3-01·02 · 미커밋 · 서버 821/821 · 모바일 346/346 · Chrome E2E 21/21) [9-1 R4](verification/9-1/r4/README.md) | Claude Code | 사용자 9-1 지시 |
| [x] | FT-FEAT-017 | 9-1-2 온라인 친구 직접 게임 초대(메뉴 초대 섹션, TTL 60초, 1회 처리, 수락 시 기존 초대 링크 입장 경로) | P2 | VERIFIED(로컬 범위: 2026-12-15 사용자 승인 · Codex R5 최종 독립 검증 PASS · 9-1 커밋·원격 백업 · 배포 없음 · 실제 Supabase RPC·iOS·Android 실기기·설치형 PWA·백그라운드·스크린리더는 10단계 필수) · 이력: IMPLEMENTED(2026-12-14 · 미커밋 · 배포 없음 · 동일 검증 · 대기실 "친구 초대" 아이콘 유지 여부 사용자 판단 대기) [9-1](verification/9-1/README.md) · R1(C91-02·03: 초대 id를 실제 입장과 결합·입장 직전 동기 재확인·성공 후에만 "수락" 통지, 동시 제한 재확인) [9-1 R1](verification/9-1/r1/README.md) · R2(초대 ID만으로 입장·입장 확정 전 방 코드 비공개, 친구 조회 후 인증·세션 재검사) [9-1 R2](verification/9-1/r2/README.md) · R3(생성 중 쌍 철회 무효화, 초대 취소는 수신자만) [9-1 R3](verification/9-1/r3/README.md) · R5(2026-12-14 · Codex R4-01 응답 대기 복구 · 미커밋 · IMPLEMENTED 유지) [9-1 R5](verification/9-1/r5/README.md) | Claude Code | FT-FEAT-016 |
| [ ] | FT-UI-009 | 독자 UI 에셋 제작 | P2 | BACKLOG(선행 FT-FEAT-011 완료 · 6단계 착수 가능, 사용자 착수 지시 대기) | 미지정 | FT-FEAT-011, FT-UI-002·별도 지시 |
| [x] | FT-UI-010 | 6-2 공통 디자인 시스템(+6-2-1 FT-UI-010a 시각 보정) | P1 | VERIFIED(공통 기반 로컬 검증 범위) | Codex·Claude Code | FT-BRAND-001 |
| [ ] | FT-UI-011 | 6-3 인게임 UI 리뉴얼(+6-3-1 FT-UI-011a 테이블 배경·버튼 마감) | P1 | IMPLEMENTED(Windows Node 24·실기기 미검증, [보고서](table-mate-ingame-ui.md)) | Claude Code | FT-UI-010 |
| [x] | FT-UI-012 | 6-4 SVG 아이콘 통일(문자·이모지 아이콘 교체) | P2 | VERIFIED(2026-12-01 로컬 검증 범위 완료, 인게임. 홈·대기실은 6-5, 실기기·PWA·스크린리더는 9단계 FT-TEST-013 이월) | Claude Code | FT-UI-011·6-4 착수 지시 |
| [ ] | FT-UI-013 | 6-4 테이블 위 작은 터치 영역 확대(시각 크기 유지) | P2 | IMPLEMENTED(2026-12-02 6-4-6: 좌석 터치 상자 2px 안쪽, 겹침 0. 측정은 보이는·터치 가능 영역 분리. 실기기 미검증, 커밋됨(2026-12-06 확인: HEAD `a3a29aa`에 포함)) | Claude Code | FT-UI-011·6-4 착수 지시 |
| [ ] | FT-UI-014 | 6-4 중복 안내 문구 제거 | P3 | IMPLEMENTED(2026-12-02 6-4-5·6-4-6 승인분: '★ … 승리', 리본 턴 문구, 메뉴 참여 상태, 칩 소진 이중 안내, 승리 카드 5장 버튼 정리. 커밋됨(2026-12-06 확인: HEAD `a3a29aa`에 포함)) | Claude Code | FT-UI-011·6-4 착수 지시 |
| [ ] | FT-UI-015 | 6-4 OS 동작 줄이기 설정 지원(기존 반복 애니메이션) | P2 | IMPLEMENTED(2026-12-02 빈자리 깜빡임·인게임 모달 대응, 브라우저 reduce 검사. 실기기 미검증, 커밋됨(2026-12-06 확인: HEAD `a3a29aa`에 포함)) | Claude Code | FT-UI-011·6-4 착수 지시 |
| [ ] | FT-UI-016 | 6-4 테이블 글자 가독성(10인 착석·모바일 겹침 기준) | P1 | IMPLEMENTED(2026-12-02 6-4-6: 360px+ 닉네임 12·D/SB/BB 8.5, 380px+ 베팅 11, 족보 12, 320px 유지. 커밋됨(2026-12-06 확인: HEAD `a3a29aa`에 포함)) | Claude Code | FT-UI-011·6-4 착수 지시 |
| [ ] | FT-UI-017 | 6-4 레이즈 패널 테이블 가림 최소화(게이지·프리셋·직접 입력 유지) | P2 | IMPLEMENTED(2026-12-01 A안·분리 게이지 게임 적용, 로컬 자동 검증 완료. 실기기 키보드 미검증, 사용자 확인·커밋 승인 대기) | Claude Code | FT-UI-011·6-4 착수 지시 |
| [ ] | FT-UI-018 | 6-4 무조건 콜 예약 안내 표시 시간 검토 | P2 | IMPLEMENTED(2026-12-02 사용자 결정: 기기별 최초 1회 5초. 커밋됨(2026-12-06 확인: HEAD `a3a29aa`에 포함)) | Claude Code | 사용자 시간 결정 |
| [ ] | FT-UI-019 | 6-4 미사용 UI 코드 정리(참조 확인 후) | P3 | IMPLEMENTED(2026-12-02 최종: WinnerGlow·handPlayerStatus·결과 창·미사용 스타일·RaisePanel·CardArtwork 삭제, 카드 공개 프리뷰 뒤집기 통합. 남은 프리뷰 전용 분기는 보고만) | Claude Code | FT-UI-012~018 |
| [x] | FT-UI-020 | 6-5-2 홈·로비 및 승인 Matte 디자인 | P2 | VERIFIED (2026-12-04 사용자 최종 승인, 로컬) | Codex | 실기기·PWA는 FT-TEST-013 |
| [ ] | FT-BUG-018 | 홈 화면 인원 문구 "2~6명" → "2~10명" | P2 | IMPLEMENTED(2026-12-02 "2~10명". 커밋됨(2026-12-06 확인: HEAD `a3a29aa`에 포함)) | Claude Code | — (6-4와 함께 처리 가능) |
| [x] | FT-UI-021 | 카드·칩 디자인 확정 및 실제 게임 적용(FT-UI-009 일부) | P2 | VERIFIED(2026-11-30 로컬 검증 범위 완료, Codex 독립 검증. 실기기·PWA는 9단계 FT-TEST-013 이월) | Claude Code | FT-UI-010·011 |
| [ ] | FT-BUG-019 | 디자인 시스템 브라우저 검사 "320: action labels stay on one line" 실패(Windows) | P2 | IMPLEMENTED(2026-12-02 원인: 74px 버튼 안 CHECK 56.6px > 56px. 라벨 좌우 여백 4px, 검사 48/48. 커밋됨(2026-12-06 확인: HEAD `a3a29aa`에 포함)) | Claude Code | 원인 조사 |
| [x] | FT-BUG-020 | P2 브라우저 검사 "overlapping cards"가 쇼다운 좌석 미니 카드 겹침(설계상 -20%)을 실패로 판정 | P3 | VERIFIED(2026-12-06 Windows 진단 `p2-diag`: 1366·1920·375·390·430·844×390 × 2~6인 쇼다운 카드 겹침 0. p2-browser의 844×390 실패는 FT-BUG-024만 해당. 실기기는 FT-TEST-013) | Claude Code | 검사 기준 확인 |
| [x] | FT-UI-022 | 6-4-1 플레이어 패널 디자인·가독성(동물 아바타, 상태 표시, 고정 높이) + 베팅 배치 재설계 | P1 | VERIFIED(2026-11-30 로컬 검증 범위 완료, 사용자 승인. 실기기·설치형 PWA는 9단계 FT-TEST-013 이월) | Claude Code | FT-UI-021·사용자 6-4-1 지시 |
| [ ] | FT-UI-023 | 6-4-4 액션 버튼 디자인 최종 보정(시각 마감만, 구조는 FT-UI-006) | P2 | IMPLEMENTED(2026-12-01 광택 v2 게임 적용, 로컬 자동 검증 완료. 메뉴 버튼 크기·방장 승인 버튼은 후속) | Claude Code | 6-4-1~6-4-3 |
| [ ] | FT-UI-024 | 좌석별 마지막 액션 표시(CHECK/CALL/BET/RAISE, 서버 추가 필드 방식 확정) | P2 | READY(정책 확정 2026-11-30, 서버·프로토콜 변경은 별도 착수) | 미지정 | FT-UI-022 |
| [ ] | FT-BUG-021 | 320px·8인에서 한 좌석 베팅 알약이 팟 표시를 덮음(빈 위치가 없을 때 안쪽으로 되돌아감) | P3 | IMPLEMENTED(2026-12-02 팟·베팅 겹침 단위 검사 추가, 2~10인 × 6화면 0. 커밋됨(2026-12-06 확인: HEAD `a3a29aa`에 포함)) | Claude Code | FT-UI-022 적용 시 함께 |
| [x] | FT-BUG-022 | 최대 인원 E2E가 턴 발광 애니메이션 중 간헐 실패(한 Chrome에 21개 페이지) | P2 | VERIFIED(2026-11-30 로컬 검증 완료: 웹 발광 단계형 CSS + 숨김 시 정지, capacity 6/6 연속 통과. 실기기는 FT-TEST-013) | Claude Code | FT-UI-022 |
| [ ] | FT-BUG-023 | 폴드하면 내 패널이 18px 위로 이동("이번 판 폴드" 문구 + 족보 줄 소멸로 아래 기준 내 영역 변화, 테이블 고정 원칙 위반) | P2 | IMPLEMENTED(2026-12-01 문구 제거 + 족보·안내 줄 고정 칸. 2·6·10인 × 5화면 폴드 전후 Δ0, 사용자 확인 대기) | Claude Code | FT-UI-017 |
| [ ] | FT-BUG-024 | 가로 휴대폰(844×390)에서 세로 테이블이 스크롤되어 내 홀카드가 첫 화면 아래(y 408)에 놓임 — p2-browser "카드가 화면 안" 실패 | P3 | DEFERRED(2026-12-02 사용자 결정: 출시 이후 가로 최적화. 지금은 세로 테이블+스크롤 유지, 방향 고정 없음. 스크롤로 내 카드·액션 바 접근 확인. p2-browser 844×390 실패는 알려진 제약) | Claude Code | FT-UI-008 |
| [ ] | FT-UI-026 | 폴드·카드 공개 연출(폴드 회색·축소, 핸드 중 공개 예약, 종료 후 뒤집기 공개, 쇼다운 없는 승리자 공개) | P2 | IMPLEMENTED(2026-12-01 완성: 폴드 회색·88%, 예약·취소(기기 저장·새로고침 복구), 종료 시 예약 카드 한 이벤트로 공개, 무쇼다운 승자 공개, **공개 후 숨기기·재공개(서버 `setShownCards`, 사용자 승인)**, 골드 강화, cardShow 뒤집기음(시간 묶음 제거·재시작). 로컬 자동 검증 완료, 실기기·효과음 청취 미검증, 커밋됨(2026-12-06 확인: HEAD `a3a29aa`에 포함)) | Claude Code | FT-UI-023·FT-BUG-023 |
| [ ] | FT-UI-027 | 6-4-4 마무리: 카드 공개 터치로 통일('내 패 모두에게 공개' 버튼 제거, 쇼다운 패배자 공개·숨기기), 인게임 좌측 메뉴 버튼 크기·간격, 방장 승인·거절 버튼 | P2 | IMPLEMENTED(2026-12-02 로컬 자동 검증 완료, 실기기 미검증. 사용자 승인 후 로컬 커밋 `38bfe45`) | Claude Code | FT-UI-026·FT-UI-023 |
| [x] | FT-UI-028 | 전체 UI 디자인 통일(메인·로비·방 생성·입장·대기실·친구·전적·설정·인게임 메뉴, 공통 버튼·입력창·모달·패널·토글·슬라이더·아이콘·폰트·터치 피드백 컴포넌트화) | P2 | VERIFIED(2026-12-06 6-5-6 v2 사용자 승인, Windows Node 24 로컬 검증: R656-01·02·04~08·11~14 반영, 레이즈 패널은 하단 고정·일시적 가림 허용 확정. 실기기·설치형 PWA는 FT-TEST-013) | Claude Code | FT-UI-020·032·033·029 |
| [x] | FT-UI-029 | 사운드 설정 화면 간소화(전체·게임·배경 음악·UI 효과음 ON/OFF, 개별 gain 내부 유지) | P3 | VERIFIED(2026-12-06 사용자 최종 승인, 로컬) | Codex | FT-UI-031 |
| [ ] | FT-UI-030 | 6-4-5 승리 상태 시각화(승자 패널 샴페인 후광, 승리 족보 5장 강조, 정적) | P2 | IMPLEMENTED(2026-12-02 6-4-5, 6-4-6 막대 카드 폭 100%·카드 아래·빛번짐. 실기기 미검증, 6-4-6 커밋됨) | Claude Code | FT-UI-022 |
| [x] | FT-UI-031 | 6-5-1 공통 버튼 디자인 개편(레퍼런스 unified-button-system.png: 각진 사각·얇은 골드 테두리·절제된 그라데이션, 액션·일반·위험·아이콘 버튼 전 화면 통일) | P2 | VERIFIED(2026-12-03 사용자 최종 승인, 로컬 검증 범위. 미사용 코드 정리 포함. 실기기는 FT-TEST-013 이월) | Claude Code | FT-UI-028·FT-UI-020 |
| [x] | FT-UI-032 | 6-5-3 인게임 메뉴·공통 모달·채팅·복기·결과·팟 상세 디자인 개선 | P2 | VERIFIED(2026-12-04 사용자 승인, 로컬) | Codex | FT-UI-031 |
| [x] | FT-UI-033 | 6-5-4 친구·전적·프로필 디자인 개선 | P2 | VERIFIED(2026-12-06 사용자 최종 승인, 로컬) | Codex | FT-UI-031 |
| [x] | FT-UI-034 | 6-6 브랜드 로고·앱 아이콘·PWA 아이콘 및 디자인 최종 검증 | P2 | VERIFIED(2026-12-07 최종 승인·로컬 검증) | Codex | FT-UI-028 |
| [x] | FT-UI-035 | 방장 표시: 착석 방장은 플레이어 패널 우측 상단 작은 왕관(좌석 10px·내 패널 12px), 관전 중 방장은 상단 방 정보 줄 왕관 + 닉네임, 대기실 "방장 · " 문구 제거(사용자 승인), 접근성 "방장" | P2 | VERIFIED(2026-12-11 · Codex 통합 독립 검증 CONDITIONAL PASS 사용자 수용(2026-12-11) · 저장 실패 회귀 통과 · 로컬 범위, 실기기·운영 미검증) | Claude Code | FT-BUG-034 · FT-FEAT-014 |
| [x] | FT-UI-036 | 7-5 PLAY-06 사용자 문구 단순화(SB/BB·방 만들기·방 입장·방 복귀·공개 등) + 방 설정 상시 조건 문구 제거·잘못된 적용 시 3초 오류 토스트(저장 안 함·입력 유지·재적용 시 최신 오류로 재시작) | P2 | VERIFIED(2026-12-13 사용자 최종 승인 · Codex 7-5 독립 검증 + R1 PASS · 7-5 마감 커밋 · 배포 없음 · PLAY-06 PASS. 스크린리더 실제 낭독은 최종 실전 테스트로 이관) | Claude Code | FT-FEAT-005 |
| [ ] | FT-OPS-012 | 운영 방향(관리자가 승인한 인증된 지인만 이용)과 현재 구현(익명 계정 자동 생성 + 초대 코드, 관리자 승인 없음)의 차이 정리 | P2 | **CANCELLED(2026-12-15 사용자 결정: 9-2 관리자 승인 기반 폐쇄형 서비스 철회. 관리자 가입 승인·관리자 전용 UI 미구현, 기존 익명·이메일 인증과 서버 권한 정책 유지, 링크 직접 전달 지인 운영. [결정](decisions.md#2026-12-15--9-2-관리자-승인-기반-폐쇄형-서비스-철회와-운영-정책-사용자-결정))** · 이전 기록: BACKLOG(**확인 필요**: 승인 주체·방식·기존 익명 계정 처리. 이번에는 인증·운영 정책 미변경) | 사용자 | 사용자 결정 |
| [x] | FT-UI-025 | 좁은 화면 극단 상황 베팅 알약 겹침(320·10인, 320·9인, 360·7인) 공통 대응 | P2 | VERIFIED(2026-12-06 Windows: 실제 게임 배치 `test-ingame-card-chip` 126장 0문제(320px 9·10인 포함, `short` 단계 검사 오탐 수정). `test-player-panel-preview`의 320·10인 KNOWN 2건은 6-4-1 프리뷰 전용 자체 배치(`betPlace`)에서만 남는 표시이며 실제 게임 배치와 무관. 실기기는 FT-TEST-013) | Claude Code | FT-UI-022 |
| [ ] | FT-BUG-025 | 친구 전적 비교 목록에서 같은 닉네임 친구 두 명의 접근성 이름이 동일('동일 이름')해 스크린리더로 구분 불가(6-5-4부터, 화면은 아바타로 구분) | P2 | BACKLOG(2026-12-06 6-5-6 검사 갱신 중 발견·보고. 제품 미변경. 7단계 FT-TEST-013 스크린리더 검증과 함께 처리) | 미지정 | FT-UI-033 |
| [ ] | FT-BUG-026 | 친구 전적 비교의 대상 슬롯 버튼이 웹에서 선택 상태를 보조 기술에 노출하지 않음(`accessibilityState.selected` → `aria-selected` 없음) | P3 | BACKLOG(2026-12-06 보고. 제품 미변경. 7단계 FT-TEST-013) | 미지정 | FT-UI-033 |
| [x] | FT-BUG-027 | 보유 칩 1,000,000 초과 시 핸드 생성 거절 → 자동 다음 판 타이머 예외로 서버 프로세스 전체 종료, 수동 시작은 엉뚱한 참가자 수 오류(7-1 독립 검토 R71-01). 7-1-1 P0 긴급 안정화: 칩 한도 A안(핸드 생성 한도 확대) + 방 단위 타이머 예외 격리 | P0 | VERIFIED(2026-12-08 사용자 최종 승인 · Codex 4차 집중 독립 검증 PASS · 로컬 자동 검증 범위. 실기기·운영 미검증, 7-1 후속 정리는 9절. 2026-12-07 구현. 한도 `MAX_TABLE_CHIPS`=100,000,000,000·`MAX_PAID_IN_CHIPS`=10^15, 방 단위 `room_error` 격리. 추가 승인(2026-12-07): 시작 칩 최대 `MAX_STARTING_CHIPS` 100,000 → 1,000,000(서버·클라이언트·공통 검증 통일, 입력 7자리, 기본값 1,000·리바이 미설정 시 시작 칩 정책 유지). Codex 독립 검증 FAIL(R711-01 부분 정산·R711-02 보류 지급 누적 한도·R711-03 누적 전적 정밀도) → 재수정 완료(정산 원자성·방 장애 A/B/C 등급·`paidIn+pendingRebuy` 검사·BigInt 집계와 `netChipsText`), Codex 재현 3건 해소. 2차 Codex 검증 FAIL(R711-R2-01 정산 영속화 원자성·R2-02 정지 방 leave 우회·R2-03 atomic 준비 단계 누수·R2-04 음수 rowid 부분 합) → 재수정 완료(정산 체크포인트 저장을 확정 시점으로 하고 전적·일일 결과는 그 뒤 멱등 기록·재시작 재반영, 같은 handId 다른 결과는 충돌로 방 정지, 정지 방 퇴장·연결 종료·만료·다른 방 입장 차단, atomic 전 구간 try/finally·복원 실패 시 HandIntegrityError로 방 정지, rowid 내림 나눗셈 그룹). 3차 Codex 검증 R711-R3-01(복구 중 이중 예외 시 부분 일일 결과 + 반영 표시 저장) → 보완 완료(일일 결과 복사본 계산 후 반영 표시와 함께 확정, 오류 처리에서 정산 재진입 제거). 타입 검사·서버 503·모바일 190 통과(Claude 실행), 4차 Codex 집중 검증 PASS(Codex 실행). 근거 [검증 자료 보존본](verification/7-1-1/README.md)·[testing.md](testing.md#2026-12-07-ft-bug-027-7-1-1-칩-한도방-단위-장애-격리-claude-code)) | Claude Code | 사용자 A안 승인(2026-12-07) |
| [ ] | FT-TEST-014 | 구버전 클라이언트의 큰 전적 표시: 안전 정수 범위를 넘는 합계(`netChipsText`만 전송)를 구버전 화면이 ±NaN·중립색·잘못된 순위로 표시(크래시·기록 소실 없음, Codex 2차 검증 관찰). 범위 안 값은 기존과 동일 | P3 | BACKLOG(2026-12-07 등록. 7-5 호환성 검사에서 클라이언트 업데이트 정책과 함께 판단. 제품 미변경. 2026-12-09 7-2-4 연결: 구버전 클라이언트(`reviewIndex` 미지원)는 매 스냅샷에 복기 10건을 받아 room 메시지 약 90 KB(현재 앱 약 6 KB)·브로드캐스트 비용 약 14배 — 같은 업데이트 정책에서 함께 판단, [7-2-4 5절](verification/7-2-4/README.md#5-브로드캐스트-비용-분리-summary-df)) | 미지정 | FT-BUG-027 |
| [x] | FT-BUG-028 | `mobile-client.test.ts` 하트비트 재연결 검사 간헐 실패: heartbeat 20ms·timeout 100ms·retry 150ms에서 220ms 뒤 요청 수가 정확히 2라고 단정해 타이밍에 따라 실패(Codex 7-1-1 r1 보고 분석, 제품 결함 아님) | P2 | VERIFIED(2026-12-08 사용자 승인, Codex 독립 검증·F71-01 재검증 PASS. 고정 대기 제거, 서버 요청 기록·상태 이력 이벤트로 판정, 정상 pong 무재연결 검사, 소켓 종료 대기 4초 제한) | Claude Code | — |
| [x] | FT-OPS-013 | CI(`check.yml`·`server-image.yml`) push 대상에 `feature/**`가 없어 현재 작업 브랜치 push에서 CI가 돌지 않음 | P2 | VERIFIED(2026-12-08 사용자 승인 조건 충족: GitHub Actions `feature/seat-management` 025a047 push: Check project 47963449971 · Verify server image 47963449957 모두 success(서버 514/514·모바일 190/190·심층 검사 미포함·export·Pages fixture·이미지 빌드·컨테이너 검사), 배포·레지스트리 push 없음) | Claude Code | — |
| [x] | FT-OPS-014 | 체크포인트와 전적 SQLite의 일관된 백업·복원 | P2 | VERIFIED(2026-12-11, 로컬). 정상 종료 후 두 DB를 동일 세트로 백업·복원. 해시·SQLite 무결성·방·칩·전적 일치 및 다음 핸드 진행 확인. 혼합 복원 시 전적 누락 재현. 운영 실행 미검증. [운영 절차](web-existing-server-runbook.md#데이터-보존중단-위험--배포-전-필수-확인) · [검증 자료](verification/7-3-7-to-4/README.md#6-서버-재시작저장-무결성) | Codex | FT-BUG-027 |
| [x] | FT-TEST-015 | KST 자정 경계 정산·일일 결과 귀속 | P2 | VERIFIED(2026-12-11, 로컬 3/3). 자정 후 정산은 새 날짜, 재시작 후 처음 기록한 전적은 재시작 날짜, 이미 기록된 전적은 원래 날짜 유지. 정책 유지. [검증 자료](verification/7-3-7-to-4/README.md#8-칩-무결성과-자정) | Codex | FT-BUG-027 |
| [x] | FT-TEST-016 | 7-1-1 이후 상태 복제(`atomic` 스냅샷)와 정산당 추가 체크포인트 저장의 성능 측정(Codex r2 `bench-r2.mjs` 참고) | P2 | VERIFIED(2026-12-10 사용자 A안 승인 · 7-2-5 완료 · 조사 완료 · 제품 코드 무변경 · 최적화 미적용). 정산 작업 1방 9~14 ms(p95 14~17), 일반 액션의 약 2배. 저장 2회 + 전적 tx가 68~88%, FT-BUG-027 추가 3.2~4.8 ms, BigInt ≤ 0.2%, gameState 작업당 0.5~1.4 ms. 5방 정산 집중 응답 p95 64 ms(대기 p95 46 ms). 재평가 조건 → FT-TEST-018(7-4). 근거 [검증 자료](verification/7-2-5/README.md). 이전: 2026-12-08 BACKLOG, 2026-12-10 IMPLEMENTED | Claude Code | FT-BUG-027 |
| [x] | FT-BUG-029 | 시간 갱신이 App 루트·게임 화면 전체를 불필요하게 다시 그림(7-2-1, R656-03 전체 리렌더링·R71-04): `useGameAudio`의 250ms 시계 상태가 홈·친구·대기실 등 모든 화면에서 App 루트를 초당 4회(연결 없는 상태 복원 포함 약 8회), `GameScreen` 자체 250ms 시계가 게임 화면 전체를 다시 그림 | P2 | VERIFIED(2026-12-08 사용자 최종 승인 · Codex 독립 검증 PASS · Windows·headless Chrome 로컬 검증 범위. 실기기·네이티브·실제 탭 숨김 미검증, 실제 모바일 전력·발열·배터리 개선은 미확정. R656-03·R71-04 렌더링 부분 완료. 근거 [testing.md 7-2-1 최종 요약](testing.md#7-2-1-최종-검증-요약마감-2026-12-08-ft-bug-029-verified)) | Claude Code | 사용자 최종 승인(2026-12-08) |
| [x] | FT-BUG-030 | 오디오 초기화·자원·유휴 tick 비용(7-2-2, R71-11): 로그인·홈·친구 등 모든 화면에서 App 시작 즉시 효과음 플레이어 16개 생성·WAV 1.2MB 로딩(음소거여도), 16ms 재생 tick이 할 일이 없어도 분당 3,750회(백그라운드 포함) | P2 | VERIFIED(2026-12-09 사용자 최종 승인 · Codex 최종 CONDITIONAL PASS(R722-R2-01 PASS) · 잔존 위험 사용자 승인 · Windows·로컬 Chrome·실제 React 로딩 모형·집중 회귀 검증 범위, 실기기·네이티브 미검증 → [실기기 체크리스트 10절](seat-playtest-checklist.md#10-효과음오디오-7-2-2-후속-실). 근거 [testing.md 최종 요약](testing.md#7-2-2-최종-검증-요약마감-2026-12-09-ft-bug-030-verified)) | Claude Code | FT-BUG-029 |
| [x] | FT-BUG-031 | 진단 로그 발생량·생성 비용(7-2-3, R71-12): 서버 `ws_*` 요청 단위·heartbeat 진단이 항상 출력(액션당 5.6~7.3줄, 멀티룸 분당 4,486줄), 클라이언트 heartbeat·전송·오디오 trace가 항상 출력(진행 게임 분당 약 470~645 console 호출), 연결 장애 중 재시도마다 6줄, timing 옵트인 시 끊긴 동안 `client_board_restore` 초당 4회 | P2 | VERIFIED(2026-12-09 사용자 최종 승인 · Codex 최종 CONDITIONAL PASS(R2-01·02 PASS) · 잔존 조건 승인: C03 정상 protocol 수용·C04 FT-BUG-032 BACKLOG·실기기/운영 미검증 · 커밋 `perf: reduce repetitive diagnostic logging`. 이력: Codex 1차 FAIL(R723-C) → 보완 → 2차 FAIL(R723-R2) → 재보완. 로컬 측정: 서버 줄 97~99% 감소·클라이언트 게임 중 console 0, CPU 개선 미확인. 근거 [testing.md 7-2-3](testing.md#2026-12-09-7-2-3-ft-bug-031-진단-로그-최적화-claude-code)·[검증 자료 15절](verification/7-2-3/README.md#15-최종-마감-codex-최종-검증-conditional-pass--사용자-승인-verified-2026-12-09)) | Claude Code | FT-BUG-030 |
| [x] | FT-BUG-032 | 로그에 기록되는 외부 예외 문자열의 민감정보 노출 가능성(R723-C04): `room_error.errorMessage`·`errorAt`과 오디오 `create_failed`의 오류 설명이 예외 message·stack을 그대로 출력 — 예외가 인증값·이메일을 담으면 로그에 남음(Codex가 가짜 JWT·이메일로 HEAD에서도 재현, 7-2-3 회귀 아님, 실제 운영 유출 증거 없음) | P2 | VERIFIED(2026-12-11 · Codex 통합 독립 검증 CONDITIONAL PASS 사용자 수용(2026-12-11) · 저장 실패 회귀 통과 · 로컬 범위, 실기기·운영 미검증) | Claude Code | FT-BUG-027 · FT-BUG-030 |
| [x] | FT-BUG-033 | 7-3-1 인증 장애 처리 및 좌석 보호(R71-02): 401·RPC null·토큰 없음·세션 불일치, 403·400·408·형식 불일치까지 모두 `null` → `remove()`로 합쳐져 3분 좌석 보호·2초 유예를 우회해 즉시 폴드·좌석 해제(로컬 장애 주입으로 재현, [조사](verification/7-3-1/README.md)). 수정: 인증 결과 4분류, 무효·세션 종료는 4004 + 기존 오프라인 보호 경로, 판단 불가는 AUTH_UNAVAILABLE(연결 유지), 클라이언트 4004 시 1회 로그인 갱신 후 currentRoom | **P0** | VERIFIED(2026-12-10 사용자 최종 승인 · Codex 1차 FAIL(P1 2·P2 1) → 보완([R1](verification/7-3-1/R1-FIX.md)) → Codex 2차 FAIL(P1 2) → 보완([R2](verification/7-3-1/R2-FIX.md)) → **Codex 3차 CONDITIONAL PASS**([codex-r3](verification/7-3-1/codex-r3/REPORT.md)) · 잔존 조건: 7-3-2 출시 전 필수 해결 4건 · FT-BUG-032 BACKLOG · 커밋 `fix: preserve seats and recover safely after authentication failure` · 배포 없음. 로컬 자동 검증만: 서버 675/675·모바일 225/225·원 24장면 재검증 27/27·실제 Chrome 2/2. 실제 Supabase·네트워크·실기기 미검증. 근거 [구현 자료](verification/7-3-1/IMPLEMENTATION.md)) | Claude Code | FT-BUG-027 · FT-BUG-031 · FT-FEAT-003 |
| [x] | FT-BUG-034 | 7-3-3 연결·요청량 제한(R71-05·06): IP당 연결 24(같은 Wi-Fi·끊긴 소켓 잔존 시 재접속 1013 거절) · 소켓당 요청 30/10초(정상 카드 탭 4/초·방장 연속 승인·heartbeat 포함으로 1008 종료) | P1 | VERIFIED(2026-12-11 · Codex 통합 독립 검증 CONDITIONAL PASS 사용자 수용(2026-12-11) · 저장 실패 회귀 통과 · 로컬 범위, 실기기·운영 미검증) | Claude Code | FT-BUG-005 · FT-BUG-031 |
| [x] | FT-BUG-035 | 대기실 좌석 상세 문구("착석"·"연결 끊김 · 자리 보존 중" 등)가 고정 `top: 44`에 그려져 플레이어 패널 보유 칩 줄·상태 알약과 겹침(기존 결함) → 별도 문구 제거, 패널 상태 줄로 통합 | P3 | VERIFIED(2026-12-11 · Codex 통합 독립 검증 CONDITIONAL PASS 사용자 수용(2026-12-11) · 저장 실패 회귀 통과 · 로컬 범위, 실기기·운영 미검증) | Claude Code | FT-UI-035 |
| [ ] | FT-BUG-036 | 짧은 인증 장애가 해소된 뒤에도 재확인에 실패했던 정상 연결이 만료 시 1013으로 종료됨 | P2 | BACKLOG(2026-12-11). 복구 후 종료 13/20 및 Codex 재현·대조군 확인. 4초 RPC와 15초 만료 경계를 함께 보장하는 보완은 인증 RPC 마감 처리 변경이 필요해 보류. [검증 및 결정](verification/7-3-7-to-4/README.md#15-로컬-마감) | 미지정 | FT-BUG-005 · FT-BUG-033 |
| [x] | FT-BUG-037 | 7-5 PLAY-01 PC 웹 초대 코드 숫자 입력 실패 보고: headless Chrome(US 배열)에서는 숫자열·숫자패드·붙여넣기·Enter 모두 정상으로 증상 미재현. 한글(두벌식)·전각 입력, 링크·공백 붙여넣기가 기존에 거절됨을 확인 → 제출 시 정규화(코드 규칙·서버 검증 불변) | P1 | VERIFIED(조건부: 2026-12-13 사용자 최종 승인 · Codex 7-5 독립 검증 + R1 PASS · 7-5 마감 커밋 · 배포 없음 · PLAY-01 CONDITIONAL PASS — Chrome 숫자열·숫자패드·붙여넣기·정규화 통과, 원래 증상 미재현. 실제 Windows 한글 IME·전각 입력 모드는 최종 실전 테스트로 이관) | Claude Code | — |
| [x] | FT-BUG-038 | 7-5 PLAY-02 체크 예약이 무조건 콜로 동작: 낼 칩 0에서 누른 예약이 `call`로 저장되어 상대 베팅·레이즈를 자동 콜(짧은 스택은 올인) → 체크 예약 분리(체크만, 베팅·레이즈·스트리트 변경 시 서버 즉시 취소, 자동 콜·폴드 없음), 무조건 콜 예약은 낼 칩 > 0일 때만 | P0 | VERIFIED(2026-12-13 사용자 최종 승인 · Codex 7-5 독립 검증 + R1 PASS · 7-5 마감 커밋 · 배포 없음 · PLAY-02 + C75-01 해결: 명시적 `callAny`, 레거시 `call` 체크 전용·거절, 거절 시 기존 예약 제거, 체크 거절 무음 — Codex R1 PASS. 설치형 PWA·캐시된 구 세션 혼용과 실기기는 최종 실전 테스트로 이관) | Claude Code | FT-FEAT-009 |
| [x] | FT-BUG-039 | 7-5 PLAY-03 PC 웹 리버 스퀴즈 마우스 드래그 중 파란 텍스트 선택 → 스퀴즈 시트에만 웹 `userSelect: none` | P2 | VERIFIED(조건부: 2026-12-13 사용자 최종 승인 · Codex 7-5 독립 검증 + R1 PASS · 7-5 마감 커밋 · 배포 없음 · PLAY-03 CONDITIONAL PASS — Chrome 마우스 드래그 선택 없음·채팅·초대 붙여넣기 정상. 모바일 실제 터치 드래그·채팅/초대 코드 직접 선택 복사는 최종 실전 테스트로 이관) | Claude Code | — |
| [x] | FT-TEST-017 | 7-2-4 checkpoint·브로드캐스트 병목 조사(측정 전용, R71-08): 저장·전송 호출 경로, FT-BUG-027 제약, 실제 SQLite·WebSocket 멀티룸 측정, 최적화 후보 비교 | P2 | VERIFIED(2026-12-09 조사·측정 완료 + **사용자 A안 승인**: 현재 규모에서 최적화 보류, 제품 무변경. 완료 조건 = 조사·측정 자료와 사용자 결정. Codex 독립 검증·운영 볼륨 측정은 없음. R71-08 구조적 위험은 해결이 아니라 **보류**, 재평가 조건은 FT-TEST-018. 근거 [검증 자료](verification/7-2-4/README.md)) | Claude Code | FT-BUG-027 |
| [ ] | FT-TEST-018 | 7-4 checkpoint 저장 성능·장시간 부하 재평가(FT-TEST-017 후속): 테스트 Railway 볼륨의 SQLite 저장 시간과 soak 부하를 측정해 7-2-4 A안 유지 여부를 재평가. 재평가 조건: 테스트 Railway 볼륨 SQLite 저장 p95 ≥ 10 ms · 동시 진행 방 ≥ 10 · 유휴 방 누적에 따른 checkpoint 크기·지연 증가 · event loop 지연·액션 응답 시간의 지속적 악화 | P2 | BACKLOG(2026-12-11 7-3-7+7-4 로컬 soak 150분 완료: 20연결·2방·199핸드, GC 후 heap 12.7→10.3 MB·타이머 방 종료 후 0·CPU 평균 0.55%·checkpoint 528 KB에서 평탄 → 로컬 범위 재평가 조건 미충족. **테스트 Railway 볼륨 저장 시간은 미측정**(원격, 별도 승인) [검증 자료 9절](verification/7-3-7-to-4/README.md#9-자원-추이-soak-서버-프로세스). 2026-12-09 등록. 7-4에서 검토. **조건 충족은 추가 조사 시작 조건이며 제품 구조 변경 승인이 아니다.** 원격 측정은 7-4 단계에서 별도 사용자 승인. 도구 `docs/verification/7-2-4/scripts/` 재사용. 2026-12-10 7-2-6 연결: 로컬 서버 CPU 계측 켬 +8~17%·계측 끔 겹침으로 미확정 → 장시간 부하에서 재확인, 코드 변경 범위만으로 CPU 회귀 가능성을 배제하지 않음. 7-2-4·7-2-5 재평가 조건 유지) | 미지정 | FT-TEST-017·019 |
| [x] | FT-TEST-019 | 7-2-6 누적 성능 개선 효과 및 최종 회귀 검증(측정·검증 전용, 7-2-1~7-2-5 종합) | P2 | VERIFIED(2026-12-10 사용자 **CONDITIONAL PASS 승인** · 7-2-6 완료 · **7-2 전체 완료** · 조사·검증 완료 · 제품 코드 무변경. 완료 조건 = 동일 조건 직접 비교 자료와 사용자 판정. Codex 독립 재검증 없음. 잔존 조건: 서버 CPU 차이 미확정(FT-TEST-018·7-4), CPU×4 응답 p95 보류, 실기기·PWA·운영 Railway·실제 인증·DNS/TLS·soak 미검증(FT-TEST-013·7-5), 계측 오버헤드 미분리. 근거 [검증 자료](verification/7-2-6/README.md). 이전: 2026-12-10 IMPLEMENTED) | Claude Code | FT-BUG-029·030·031, FT-TEST-016·017 |
| [x] | FT-TEST-020 | 7-5 PLAY-04 올인 승률 독립 검증(독립 7장 판정·전수 열거 기준, HU·멀티웨이·프리플랍/플랍/턴·분할·드로잉 데드·확정 승리·사이드팟·폴드 카드) | P2 | VERIFIED(2026-12-13 사용자 최종 승인 · Codex 7-5 독립 검증 + R1 PASS · 7-5 마감 커밋 · 배포 없음 · PLAY-04 PASS — 독립 기준 28/28, 제품 코드 변경 없음) | Claude Code | FT-FEAT-010 |

---

## 4. Phase 1 — 게임 안정화 및 수정본 검증

검증 대상: 테스트 서버 `290cb8a`(Railway `friends-table-mp-test`), Preview 웹 `https://fix-multiplayer-stability.friends-table-staging.pages.dev`(HEAD `8b34827` 빌드). 리소스·환경 상세는 [AI 인계](ai/HANDOFF.md) 2절, 배포 절차는 [반복 배포 절차](deployment-workflow.md). 수동 시나리오는 [실기기 체크리스트](web-device-checklist.md)를 사용하고 결과는 그 문서의 양식으로 남긴 뒤 여기 링크한다.

### FT-TEST-001 · 4~6인 실제 멀티플레이 검증
- 우선순위: P0 · 상태: IN_PROGRESS(사용자 실플레이 검증, 2026-11-23 기준 진행 중으로 간주) · 담당: 사용자
- 관련: 전체 게임 흐름. `apps/server/src/lobby.ts`, `apps/server/src/holdem/hand.ts`, `apps/mobile/src/screens/GameScreen.tsx`
- 선행: 없음(테스트 환경 구축 완료 — 인계 2절)
- 범위: 사람 4~6명이 서로 다른 기기·네트워크에서 한 방에서 여러 핸드 진행. FT-TEST-002~010의 시나리오를 함께 수행
- 완료 조건: 4인 이상(가능하면 6인) 실제 플레이에서 FT-TEST-002~008이 모두 통과, 발견 문제는 ID로 등록
- 검증 방법: [실기기 체크리스트](web-device-checklist.md) "멀티플레이" 외 해당 행, 서버 Deploy Logs `@level:error`/`warn` 확인
- 검증 결과: 부분 — 단일 PC 2인·4인(봇 포함) E2E 통과(11-23). 실제 사람·다기기·5~6인 미검증
- 관련: [인계](ai/HANDOFF.md) 2절 "2인 E2E"·"4인 E2E"

### FT-TEST-002 · 플레이어 입장·퇴장·재접속
- P0 · READY · 사용자 · 관련 `lobby.ts`, `apps/mobile/src/services/RoomClient.ts`, `roomLifecycle*.ts` · 선행 없음
- 범위: 방 생성·코드 입장·초대 링크 입장, 자발적 퇴장, 네트워크 끊김 후 재접속, 같은 계정 새 탭 교체, 재접속 기한(5분) 경계
- 완료 조건: 실기기에서 좌석 중복 없음, 끊김 표시와 복귀가 모든 화면에 반영, 기한 후 만료 안내
- 검증 방법: [실기기 체크리스트](web-device-checklist.md) 방 생성/입장·네트워크 전환·잠금 복귀·5분 경계·중복 연결
- 검증 결과: 부분 — 4인 E2E에서 봇 강제 종료 후 0.7초 재입장, 다른 화면 `(off)` 표시 확인(단일 PC). 퇴장·5분 경계·실기기 미검증

### FT-TEST-003 · 새로고침 후 게임 상태 복원
- P0 · READY · 사용자 · 관련 `RoomClient.ts`, `sessionStore*.ts`, `apps/server/src/stateStore.ts` · 선행 없음
- 완료 조건: 실기기 브라우저·PWA에서 진행 중 핸드의 본인 카드·보드·팟·스택·차례·타이머가 같은 hand ID로 복귀
- 검증 방법: 실기기 체크리스트 "게임 중 reload"·"앱 종료 후 재접속"
- 검증 결과: 부분 — Preview 2인·4인 E2E에서 A(내장 브라우저) 새로고침 2회 복귀 통과. 실기기 미검증

### FT-BUG-001 · 플랍·턴·리버 공개 지연
- P1 · IMPLEMENTED · 담당(구현 기록) Claude Code 세션 · 관련 `apps/mobile/src/services/cardPresentation.ts`, `audioScheduler.ts`, `soundEvents.ts` · 선행 없음
- 원인: 카드 공개가 효과음 큐 완료를 기다림(인계 3절 #2)
- 범위: 상태 수신 즉시 카드 공개(플랍 3장 한 단위). 서버·프로토콜 변경 없음
- 완료 조건: 실기기에서 상대 액션 직후 보드 공개가 체감 지연 없이 표시
- 검증 방법: 실플레이 관찰 + (선택) 타이밍 로그 opt-in `friends-table.diagnostics.game-timing=1`로 `client_card_reveal` 확인
- 검증 결과: 자동 — 서버 시뮬레이션 p50 1.15s→≤0.3ms, 로컬 4인 headless p50 10–12ms, Preview A 화면 수신→표시 1.9–4.7ms. 실기기 미검증
- 커밋/보고서: `21c7297`, [card-audio-sync](card-audio-sync.md)

### FT-TEST-004 · 턴 진행 및 타이머 동기화
- P0 · READY · 사용자 · 관련 `hand.ts`(timeout), `lobby.ts`(`syncGame`), `PokerTable.tsx`(타이머 바)
- 완료 조건: 모든 기기에서 차례 표시·남은 시간이 일치, 30초 만료 시 자동 체크/폴드가 서버·화면 모두 동일
- 검증 결과: 부분 — 딜러·블라인드·첫 행동자 순환은 4인 E2E 통과. **타임아웃 자동 폴드 미검증**, 기기 간 타이머 표시 비교 미검증

### FT-TEST-005 · 액션 버튼과 서버 처리 일치
- P0 · READY · 사용자 · 관련 `ActionButton.tsx`, `GameScreen.tsx`, `apps/mobile/src/services/betting.ts`, `hand.ts`(`legalFor`)
- 완료 조건: Fold/Check/Call/Bet/Raise/All-in 및 프리셋 금액이 실기기에서 서버 처리 결과와 일치, 차례가 아닐 때 비활성, 중복 전송 없음
- 검증 결과: 부분 — A UI에서 콜·체크·레이즈(프리셋)·폴드 일치(내장 브라우저). 올인 버튼 UI·실기기 미검증

### FT-TEST-006 · 칩 총합 보존
- P0 · READY · 사용자 · 관련 `hand.ts`, `review.ts`
- 완료 조건: 모든 핸드 종료 시 Σ스택 = 시작 총합(리셋 제외), 핸드 리뷰의 칩 변동 합 0
- 검증 결과: 부분 — 4인 E2E 6핸드 모든 상태 수신 시점 Σ = 4000 통과. 실플레이 미검증

### FT-TEST-007 · 올인 및 사이드팟 정산
- P0 · READY · 사용자 · 관련 `hand.ts`, `apps/server/test/holdem.test.ts`·`runout.test.ts`
- 완료 조건: 3인 이상 서로 다른 스택 올인에서 메인/사이드팟 금액·수령자가 기대값과 일치, 화면 표시 일치
- 검증 결과: 부분 — 4인 E2E 1건(메인 2040·사이드 740) 기대값 일치. 다중 사이드팟·스플릿 사이드팟·실기기 미검증

### FT-TEST-008 · 쇼다운과 승자 판정
- P0 · READY · 사용자 · 관련 `apps/server/src/holdem/cards.ts`, `hand.ts`
- 완료 조건: 실플레이 쇼다운의 족보 판정·스플릿·패 공개 표시가 정확
- 검증 결과: 부분 — E2E에서 투페어·트리플·스트레이트·스플릿 정상. 실플레이 미검증

### FT-BUG-002 · 게임 효과음–카드 표시 동기화
- P1 · IMPLEMENTED · 관련 `audioScheduler.ts`, `soundEvents.ts`, `apps/mobile/src/hooks/useGameAudio.ts`
- 범위: lane별 비차단, 최신 우선, 500ms 초과 생략, 결과음 순서 유지
- 완료 조건: 상태보다 늦게 시작한 액션음 0, 결과음 순서 유지, **사용자 청취로 수용 가능(FT-TEST-009)**
- 검증 결과: 자동 — 시뮬레이션 0/324, 로컬 headless 0/351, 결과음 32/32. 청취 미검증. 알려진 동작: 빠른 연속 액션에서 앞 액션음 잘림·공개음과 겹침(현재 정책 유지 결정)
- 커밋/보고서: `21c7297`, [card-audio-sync](card-audio-sync.md)

### FT-TEST-009 · 효과음 실제 청취 평가
- P1 · READY · 사용자 · 선행 FT-BUG-002
- 완료 조건: 실기기(iPhone·Android 각 1 이상)에서 잘림·겹침·지연이 거슬리지 않음을 사용자가 판정. 수정 필요 시 새 BUG ID
- 검증 결과: 미실행

### FT-TEST-010 · 모바일 브라우저 및 PWA 검증
- P1 · READY · 사용자 · 관련 `apps/mobile/public/manifest.webmanifest`, `webViewport.ts`, `useWebLayout*.ts`
- 완료 조건: [실기기 체크리스트](web-device-checklist.md) 설치/실행 환경 5종과 반복 시나리오 통과
- 검증 결과: 미실행(체크리스트 전 항목 미검증)

### FT-BUG-003 · 초대 링크 `/join/*` 404
- P1 · IMPLEMENTED · 관련 `apps/mobile/public/_redirects`, `scripts/build-pages.cjs`, `apps/mobile/test/pages.test.cjs`
- 범위: rewrite 대상 `/index.html`→`/`, 빌드 검사·회귀 테스트
- 완료 조건: 실기기에서 미인증·인증 사용자 모두 `/join/<코드>`로 해당 방 입장
- 검증 결과: Preview에서 내장 브라우저로 `/join/QPHJAJST`·`/join/XFAE7X9N` 입장 통과(11-23). 미인증 신규 기기·실기기 미검증
- 커밋: `86656e4`

### FT-BUG-004 · 연결 끊긴 플레이어 차례 처리
- P1 · ~~BLOCKED~~ → IMPLEMENTED (2026-11-24 22:54 KST 사용자 결정) · 담당 Claude Code · 관련 `lobby.ts`(`autoActOffline`·`confirmedOffline`·`markOffline`), `hand.ts` 변경 없음
- 현상: 끊긴 플레이어에게도 전체 턴 시간(기본 30초) 적용, 재접속 기한 동안 매 스트리트 대기(인계 3절 #4). 4인 E2E에서 8초 동안 차례 유지 확인
- 변경 이력 2026-11-24 23:25 KST: "즉시" → **2초 유예 후** 체크/폴드로 변경(아래 결정 문장은 당시 기록). 유예 중 같은 계정(다른 기기 포함) 재접속 시 예약 취소, 실행된 행동은 되돌리지 않음, 재시작 시 유예 타이머 미승계(30초 복구 구간이 대신함). 서버 `offlineGraceMs` 기본 2000. 검증: `grace-limit.test.ts` 8건, 브라우저 E2E에서 탭 이탈 후 2058 ms에 자동 처리
- 결정: 서버가 연결 종료를 확정한 플레이어(소켓 close·heartbeat 종료)의 차례는 즉시 체크 가능하면 체크, 아니면 폴드. 단순 응답 지연(소켓 유지)은 처리하지 않음. 재시작 직후 복구 30초 동안은 처리하지 않고 이후 미복귀자부터 적용. [결정 기록](decisions.md)
- 완료 조건: 결정 기록 → 서버 테스트로 고정 → 실플레이 확인
- 검증 결과: 서버 테스트 `reconnect-turn.test.ts`(즉시 폴드·체크·차례 아닐 때 미처리·연결 유지 시 미처리·재접속 후 정상 조작·사이드팟 정산·재시작 복구 구간) 통과, 브라우저 E2E에서 차례 중 탭 이탈 시 83 ms 만에 자동 처리. 실플레이 미검증. 상세는 FT-FEAT-005 블록 검증 결과

### FT-BUG-005 · WebSocket 메시지별 Supabase 인증 지연
- **P1 · VERIFIED(2026-12-10 사용자 최종 승인 · 커밋 `perf: optimize authentication RPCs and enforce session validity` · 배포 없음).** Codex 독립 검증 CONDITIONAL PASS 사용자 수용 → VERIFIED(2026-12-10). 신규 P0/P1 없음. Codex 직접: 인증 집중 23/23·복구 회차 1/1. 재사용: 서버 698/698·모바일 225/225·집중 365/365·deep 8/8·FT-BUG-033 정책 조정본 27/27(7-3-1 원본 8/27과 별도, 실패 이력 보존)·Chrome. manifest 20개 파일 해시 일치(재사용 로그는 manifest 밖이라는 한계 있음). M3 방어 장면을 `auth-takeover-race.test.ts`로 편입(13/13, M3 변이 3건 검출). M6 결함 주입은 900초 timeout으로 전체 완료가 아니다. 이력: BACKLOG → IMPLEMENTED(Claude Code, 기준 `540a8a6`) → VERIFIED. [마감 16절](verification/7-3-2/IMPLEMENTATION.md) 관련 `apps/server/src/accountSession.ts`, `lobby.ts`(`handle`)
- 승인 정책(2026-12-10 사용자, D0~D15): 서버 주도 재인증 + 송신 시점 만료 검사, 유효기간 15초(RPC 시작 기준, `exp − 5초` 상한), 재확인 약 10초 + 지터, 만료 후 요청은 재확인 성공 후에만, 만료 후 송신 즉시 차단, 유효기간 넘는 장애는 1013 종료(기존 3분 보호·2초 유예), 같은 연결·같은 토큰 RPC 병합, 대기자 없는 RPC 취소, 모든 종료 경로 정리, `current_account_session` 유지, 친구 통계 캐시 없음, 신규 UI 없음, 입장·인계는 캐시만으로 승인하지 않음.
- 구현: 연결별 인증 상태(유효기간·재확인/만료 타이머·대기)와 공유 확인(AbortController 취소), `send()` 허용 목록 방식 송신 검사, 4004/1013 종료 경로 통합(`detachForAuth`), `stats().auth` 집계 카운터만(토큰·계정·로그 없음). 클라이언트·UI 무변경.
- 검증(로컬): typecheck, 서버 698/698(신규 `auth-validity` 23), 모바일 225/225, 집중 회귀 29파일 365/365, deep 8/8, FT-BUG-033 정책 조정본 27/27(원본 8/27은 주입 방식 사유), Codex 1차 조정본 13/14(기존 1건)·2차 2/2·3차 3/3, 실제 앱 headless Chrome 2/2 + 2/2, 결함 주입 6/6 검출, web/native export·release·`git diff --check`. 성능(로컬·가상 인증, 교차 2회): 6인 활성 인증 RPC 129 → 39.5회/분(−69.4%), 게임 요청 p50 61.6 → 1.6 ms, 수동 소켓 P1 snapshot 8 → 0, 닫힌 소켓 대기 RPC 60 → 0.
- 편차·확인 필요: heartbeat 연결의 외부 세션 종료 감지 1.3초 → 약 6~10초(D10 범위), 기존 테스트·7-3-1 검증 스크립트의 장애 주입 경로 조정(7-3-1 원본은 무수정), 소유권 검사 누락 방어 장면이 `npm test` 밖. [IMPLEMENTATION.md 13절](verification/7-3-2/IMPLEMENTATION.md)
- 미검증(후속 통합 테스트): 실제 Supabase 토큰 exp·갱신·시계 오차, 실제 네트워크 장애, 실기기·설치형 PWA, 운영 Railway. 실제 운영 성능은 검증하지 않았다(성능 수치는 로컬 가상 인증 기준).
- 현상: ping 포함 모든 메시지가 `current_account_session` RPC를 캐시 없이 호출, 소켓별 직렬 처리. Preview 측정 `game_request_done` total p50 61.6·p95 167 ms, 대부분 `authMs`
- 제약: 단일 세션 강제·권한 검증 유지(완화 금지). 설계안(짧은 TTL 캐시, 입장 시 검증 + 주기 재검증 등)은 [결정 기록](decisions.md) 대상
- 완료 조건: 설계 승인 → 서버 테스트(세션 교체·만료 포함) → 지연 재측정
- 검증 결과: 7-3-2 구현 로컬 검증 완료(위). 실환경 지연 재측정 미실행. [7-3-2 구현](verification/7-3-2/IMPLEMENTATION.md)

### FT-BUG-006 · 재접속 교체 경쟁 상태(close 4001)
- P0 · IMPLEMENTED · 관련 `RoomClient.ts`
- 완료 조건: 실기기 중복 탭·백그라운드 복귀에서 무한 재접속·좌석 탈취 없음
- 검증 결과: 서버 188/188, 격리 40/40(11-18). 실기기 미검증
- 커밋/보고서: `29085e1`, [조사](multiplayer-stability-investigation.md)

### FT-BUG-007 · 앱 화면 클릭 중 OS 클립보드 쓰기 경고
- P2 · BACKLOG(재현 필요) · 관련 미정(초대 공유 `shareInvite*.ts` 가능성 — 미확인 추정)
- 현상: 11-23 4인 E2E 중 A(Preview 앱) 화면 클릭 시 데스크톱 앱이 클립보드 쓰기 경고 1회 표시. 사용자 의도 없는 복사인지, 공유 버튼 클릭인지 미확인
- 완료 조건: 재현 조건 확정 → 의도된 동작이면 CANCELLED, 아니면 수정
- 검증 결과: 미착수 · 근거 [인계](ai/HANDOFF.md) 2절 4인 E2E 비고

### FT-TEST-011 · 친구 전적 비교 실제 JWT E2E
- P2 · BACKLOG · 관련 `apps/server/src/friendStatsApi.ts`, `can_compare_friend_stats` · 선행 FT-OPS-002
- 완료 조건: 테스트 환경에서 세 관계(본인·친구·비친구) 실제 JWT로 허용/거부 확인
- 검증 결과: 미실행 · [P2 재검증](p2-rpc-verification-2026-11-18.md)

### FT-OPS-001 · 테스트 환경 중지·재시작 데이터 보존 검증
- P2 · BACKLOG · 관련 [반복 배포 절차](deployment-workflow.md) 6절
- 완료 조건: 중지→재시작 후 SQLite·방 checkpoint 보존 확인(원격 작업, 실행 직전 승인)
- 검증 결과: 미실행

### FT-OPS-002 · 007 마이그레이션 정식 등록과 draft 경로 정리
- P2 · BLOCKED(사용자 승인 필요) · 관련 `supabase/migrations/007_friend_stats_permission.sql`(미커밋), `supabase/drafts/007_*`, 서버 테스트 `friend-comparison`·`friend-stats-security`
- 범위: migrations 파일 커밋 여부 결정, draft와 동기 유지 또는 테스트 경로 전환, 문서 경로 갱신
- 검증 결과: 테스트 Supabase 적용·운영 정의 동일 확인(인계 2절). 저장소 반영 미결정

### FT-OPS-003 · GitHub 원격 백업 push
- P2 · VERIFIED(2026-12-03 확인) · 담당 사용자 · 사용자 승인으로 `feature/seat-management`를 2026-11-30(`72eab3d`)·2026-12-02(`bfbb8c6`) push. 자동 배포 없음 확인(인계 문서). 아래는 당시 메모
- 메모: 로컬 커밋 다수가 원격에 없음. `main` push는 Railway 운영 자동 배포를 유발할 수 있음. force push 금지. 계획은 [인계](ai/HANDOFF.md) 1절

### FT-OPS-004 · Windows·Node 24에서 로컬 4인 E2E 실행기 실행
- P2 · READY · 관련 `scripts/test-game-e2e.cjs`, [testing](testing.md)
- 완료 조건: 사용자 PC에서 `node scripts/test-game-e2e.cjs` 통과 기록
- 검증 결과: 클라우드 Node 22에서만 통과

### FT-OPS-005 · Codex의 AGENTS.md 실제 로딩 확인
- P2 · BLOCKED(Codex 사용량 한도, 2026-11-25 이후) · 담당 Codex
- 완료 조건: Codex 새 세션에서 AGENTS.md의 규칙(시작 순서·이 체크리스트 확인)을 인지하는지 확인하고 결과 기록
- 검증 결과: 미실행

### FT-OPS-006 · npm 감사 권고 분류·호환 수정안
- P3 · BACKLOG · [npm 감사](security/npm-audit.md) · 기능 변경과 분리, `npm audit fix --force` 금지

### FT-OPS-007 · PROJECT_STATUS 현황표 갱신
- P3 · READY · 관련 [현재 상태](PROJECT_STATUS.md)
- 범위: 11-18 이후 테스트 환경·E2E 결과 반영(요약만, 상세는 인계·이 문서 링크)

---

## 5. Phase 2 — WPL 벤치마킹 UI 리뉴얼

**착수 조건: 2.5 Phase 게이트.** 목표는 세로형 모바일 홀덤 UI의 전문성. 윈조이 WPL은 레이아웃·정보 배치의 참고 대상일 뿐이며 이미지·로고·색 조합·아이콘을 복제하지 않는다(기존 원칙: [UI 검토](mobile-poker-ui-review.md) "참고 앱 자산 복사 안 함").

공통 제약: 게임 규칙·서버 권한·프로토콜 변경 없음이 기본. 변경 필요 시 사전 보고. Android/iOS 네이티브 회귀 확인. 기존 테스트 삭제·무력화 금지. 기존 자료: [UI 검토](mobile-poker-ui-review.md), [P1 입력·레이아웃](p1-input-layout-report.md), [P2 UI](p2-ui-friend-comparison-report.md).

### FT-UI-001 · 액션 버튼–게임 로직 연결 분석 및 UI 변경 범위 결정
- P1 · BACKLOG · 관련 `GameScreen.tsx`, `ActionButton.tsx`, `PokerTable.tsx`, `betting.ts`, `hooks/useRoom.ts`, `RoomClient.ts`, `packages/shared/src/holdem.ts`(`legal`)
- 범위: 버튼→명령→서버 검증→상태 반영 경로, 프리셋 패널·IME 처리(P1) 의존성 정리 후 UI만 바꿀 수 있는 경계와 위험 목록 작성. 코드 변경 없음
- 완료 조건: 분석 문서와 변경 범위를 사용자가 승인
- 검증 방법: 문서 검토

### FT-UI-002 · 디자인 방향·색상·토큰 정의
- 최신 변경(2026-11-29 사용자 6-2 지시): 공식 컨셉 보드/확정 세로 테이블 기반 공통 시스템은 FT-UI-010에서 구현·로컬 검증. 아래 이전 착수 금지/초안 대기 기록은 당시 이력. 전체 화면 적용/그래픽 교체는 후속.
- 변경 이력(2026-11-27): 저채도 다크 그린·어두운 배경. 테이블에만 상단 좁음/하단 넓음의 완만한 원근. 프로필·닉네임·카드는 좌석별 동일 크기의 평면. 자기 자리 하단 중앙·본인 패 확대 허용. 독립 컴포넌트와 로직/표현 분리. WPL 로고/에셋 복제 금지. 사용자 초안은 리뉴얼 단계 별도 제공, 최종 확정안이나 실제 게임 데이터가 아님. 이번 단계 디자인 구현 금지.
- P1 · BACKLOG · 선행 FT-UI-001
- 범위: 저채도·눈 피로가 적은 팔레트, 고급스러운 테이블 질감, 타이포·간격 토큰. WPL과 구별되는 독자 디자인
- 완료 조건: 시안(Design 산출물 또는 문서)을 사용자 승인

### FT-UI-003 · 세로형 테이블·고정 10개 좌석 배치
- P1 · BACKLOG · 관련 `PokerTable.tsx`, `webViewport.ts` · 선행 FT-UI-002
- 완료 조건: 2~10인 모든 인원수에서 좌석 겹침·잘림 없음(FT-UI-008 화면 크기 목록)

### FT-UI-004 · 플레이어 아바타 및 칩 정보
- P2 · BACKLOG · 선행 FT-UI-003
- 현재: 닉네임 첫 글자 원형 아바타 + 스택 텍스트
- **확인 필요**: 아바타 이미지 출처(기본 아이콘 세트 선택 / 사용자 업로드 / 이니셜 유지). 업로드면 Supabase 저장소·RLS 변경 → 별도 승인
- 완료 조건: 결정된 방식으로 표시, 스택·베팅·BB 표기 가독성 확인
- 변경 이력 2026-11-30: 6-4-1(FT-UI-022)로 앞당겨 진행한다. 사용자 결정에 따라 기본은 동물 캐릭터 아바타이고, 아바타 그림과 프레임을 분리해 나중에 프로필 사진을 넣을 수 있게 한다. 사진 업로드·저장소·DB는 이번 범위가 아니다(별도 승인 필요)

### FT-UI-005 · 카드와 팟의 가독성
- 2026-11-28: 팟 상세·BB·승자 5장 등 4단계 기능은 FT-FEAT-010에 구현/검증 기록. 최종 그래픽·전체 실기기 가독성은 본 항목 BACKLOG 유지.
- P1 · BACKLOG · 관련 `PokerCards.tsx`, `CardArtwork.tsx` · 선행 FT-UI-003
- 완료 조건: 최소 화면(375×667)에서 보드·홀카드 무늬·숫자, 메인/사이드팟 금액 판독 가능

### FT-UI-006 · 액션 바(Fold/Check/Call/Bet/Raise/All-in)
- P1 · BACKLOG · 선행 FT-UI-001
- 완료 조건: 서버 `legal`과 버튼 활성 상태 1:1 일치, 한 손 조작 영역, 오조작 방지(올인 확인 등 기존 동작 유지 여부 결정)
- 변경 이력(2026-11-30 사용자 지시, UI/UX Pro Max 분석 검토): FOLD/CALL/RAISE 메인 3버튼은 **상시 표시·고정 위치 유지**. 내 차례가 아닐 때의 비활성 RAISE를 다른 정보로 바꾸거나 숨기지 않는다(분석 제안 7번 불채택). 근거 [decisions.md](decisions.md#2026-11-30--uiux-pro-max-분석-반영-정책)

### FT-UI-007 · 베팅 슬라이더와 금액 프리셋
- 변경 이력(2026-11-27): 가로 게이지 제거·오른쪽 세로 드래그·금액 터치 키보드 직접 입력·BB/칩 일관성. 프리플랍 또는 상대 베팅 있음은 2x/3x/4x, 포스트플랍 상대 베팅 없음은 1/3팟·1/2팟·팟. 기존 올인 유지.
- P1 · BACKLOG · 관련 `betting.ts` · 선행 FT-UI-006
- 완료 조건: 최소/최대 레이즈·BB 단위 반올림이 서버 검증과 일치, IME·키보드 입력(P1 결과) 회귀 없음
- 변경 이력(2026-11-30): 레이즈 패널의 **테이블 가림 최소화**만 6-4 `FT-UI-017`로 앞당겨 분리. 세로 게이지·프리셋·직접 입력 기능과 이 항목의 나머지 범위(7단계)는 그대로 유지

### FT-UI-008 · 다양한 모바일 화면 크기 대응·검증
- 2026-11-28 사용자 이관: FT-FEAT-010의 좌석 높이 증가·작은 화면 세로 스크롤은 여기서 검토. 이번 최종 보완에서는 배치/높이를 변경하지 않음.
- P1 · BACKLOG · 선행 FT-UI-003~007
- 완료 조건: 기존 viewport 목록(`docs/web-phase4-viewports.json`) + 실기기(iPhone·Android) 세로/가로, Safari 주소창 변화에서 잘림 없음
- 검증 방법: 자동 viewport 캡처 + 실기기 체크리스트
- 변경 이력 2026-11-30 (사용자 결정, 6-4-1): 320px·10인에서 신규 플레이어 패널 기준으로 왼쪽 두 번째 베팅 알약이 아래 좌석의 카드 뒷면에 약 6px 닿는 겹침을 알려진 예외로 임시 허용했다. 6-4-6 또는 이 항목에서 다시 본다. 재현: `node scripts/test-player-panel-preview.cjs`의 KNOWN 출력
- 변경 이력 2026-11-30 (FT-UI-022 게임 적용): 실제 게임의 극단 상황 검사에서 같은 성격의 베팅 알약 겹침이 320px·9인과 360px·7인에서도 나왔다. 모든 좌석이 동시에 5~7자리 금액을 걸고, 같은 줄의 두 안쪽 알약 폭 합이 좌석 사이보다 약 3px 넓은 경우다. 레이아웃을 무리하게 바꾸지 않고 기록만 했다. 이 항목 또는 6-4-6에서 실제 금액 폭을 배치에 반영할지 결정한다. 재현: `node scripts/test-ingame-card-chip.cjs`의 `bets-7p-360`·`bets-9p-320`·`bets-10p-320`
- 변경 이력(2026-11-27 12:30, 사용자 지시): FT-FEAT-008에서 나온 UI 문제를 이 항목·통합 검증(FT-TEST-013)으로 이관 — ① 우측 복기 버튼과 빈자리 겹침(현재 오른쪽 빈자리 버튼 32px 안쪽 임시 배치) ② 좌우 패널 동시 조작·배치(복기 패널이 열려 있으면 ☰ 버튼이 가려짐) ③ 작은 화면 세로 스크롤 ④ 모바일 빈자리 깜빡임 애니메이션 ⑤ 메뉴 스크롤·키보드 ⑥ HTTPS 환경 초대 공유 실기기 검증
- 변경 이력(2026-11-27, 사용자 지시): FT-FEAT-007의 10인 최소 배치는 작은 화면(예: 375×667)에서 대기실·테이블 영역을 세로 스크롤로 보여 준다. 스크롤 없이 10석과 액션·본인 카드를 한 화면에 담는 것은 이 항목(최종 UI 리뉴얼 단계, 로드맵 7단계)의 해결 대상으로 둔다.

---

## 6. Phase 3 — 게임 애니메이션 및 효과음

**착수 조건: 2.5 Phase 게이트.** 원칙: 서버 게임 상태가 기준이고 연출은 클라이언트 표현이다. 애니메이션 지연·실패·생략이 상태 반영·액션 버튼·타이머를 막지 않는다(FT-BUG-001의 교훈). 새로고침·재접속 시 연출은 생략하고 최종 상태를 바로 표시한다.

기존 구현(확인됨): 홀카드·보드 카드 모션(P0, 240/360ms), 리버 스퀴즈(`RiverSqueeze.tsx`), 승자 강조(`WinnerGlow.tsx`), 턴 타이머 바, 효과음 음량 설정. 각 항목은 이 기존 구현을 대체할지 확장할지 FT-ANIM-001에서 정한다.

| ID | 작업 | 범위·완료 조건 요약 | 관련 |
| --- | --- | --- | --- |
| FT-ANIM-001 | 상태–연출 분리 구조 설계 | 상태 diff→연출 이벤트 큐, 취소·건너뛰기 규칙, 재접속 시 생략. 설계 승인 | `cardPresentation.ts`, `audioScheduler.ts`, `GameScreen.tsx` |
| FT-ANIM-002 | 카드 배분 | 딜러 기준 순서대로 배분, 비공개 카드는 뒷면만 | `PokerCards.tsx` |
| FT-ANIM-003 | 플랍·턴·리버 공개 | 상태 수신 즉시 시작(FT-BUG-001 지연 재발 금지) | `cardPresentation.ts` |
| FT-ANIM-004 | Fold 카드 이동 | 폴드 시 카드가 테이블 중앙/머크로 이동 | `PokerTable.tsx` |
| FT-ANIM-005 | Call/Bet/Raise 칩 이동 | 좌석→베팅 영역, 금액은 서버 값 | `PokerTable.tsx` |
| FT-ANIM-006 | All-in 칩 연출 | 과하지 않은 강조, 강도 설정 반영 | — |
| FT-ANIM-007 | 중앙 팟 형성 | 스트리트 종료 시 베팅→팟 수집 | — |
| FT-ANIM-008 | 팟 승리 칩 이동 | 팟→승자 좌석 | `WinnerGlow.tsx` |
| FT-ANIM-009 | 사이드팟별 수령자 | 팟마다 정확한 수령자·금액(서버 정산 결과만 사용, 클라이언트 재계산 금지) | `review.ts` 결과 |
| FT-ANIM-010 | 쇼다운·승리 연출 | 공개 순서·족보 표시 | — |
| FT-ANIM-011 | 현재 턴 강조 | 좌석 강조, 색 외 형태 구분. 변경 이력(2026-11-30 사용자 지시): **내 차례 강조는 PWA 환경을 고려해 시각 효과와 효과음 우선**(기존 `myTurn` 효과음 `soundCatalog.ts` 활용·보정). 진동은 PWA·iOS 웹에서 보장되지 않으므로 필수 수단으로 쓰지 않는다. 6-4에서 별도 항목을 만들지 않고 이 항목(8단계)에서 처리 | `PokerTable.tsx`, `ActionBar.tsx`, `soundCatalog.ts` |
| FT-ANIM-012 | 턴 타이머 애니메이션 | 서버 `deadline` 기준, 기기 시계 차이 보정 | `PokerTable.tsx` |
| FT-ANIM-013 | 리바이 칩 충전 | `resetChips` 결과 연출. **확인 필요**: "리바이"가 기존 칩 리셋과 같은 기능인지, 별도 리바이 규칙(금액·횟수)을 원하는지 | `lobby.ts` `resetChips` |
| FT-ANIM-014 | 효과음–애니메이션 동기화 | 시작 시점 정렬, 상태보다 늦게 시작하는 소리 0 유지 | `audioScheduler.ts` |
| FT-ANIM-015 | 강도·음량 설정 | 애니메이션 끔/약/보통 + 기존 음량 설정 통합, OS 동작 줄이기 존중 | `SoundSettings.tsx`, `settingsStorage*.ts` |
| FT-ANIM-017 | 공통 버튼 터치음 | 2026-12-01 등록(FT-UI-026 확인 결과): 현재 공통 버튼 터치음이 없다(모든 버튼 `android_disableSound`, 카탈로그에 터치음 없음). 카드 공개 예약·취소를 포함한 버튼 터치에 공통 터치음을 적용하는 일을 8단계 사운드 개선에서 처리. **2026-12-13 8-1 구현:** `UiClick`(플레이어 1개, 누를 때마다 처음부터, 대기열 없음, 로드 전 생략, 실패 격리), `GemSurface`·`MetalIconButton`·`MetalLabelButton`의 `clickSound`(기본 ON), 개별 Pressable 17곳 `withUiClick`. 제외: 실제 폴드·체크·콜·레이즈 확정·웹 올인 확인, 카드 공개·숨기기, 리버 쪼기, 바깥 배경, 입력 Enter. 에셋은 사용자 청취로 고른 후보 A(기계식 마우스 딸깍, 45 ms·4,014 바이트·peak −1.7 dBFS·RMS −23.1 dBFS). 최초 75 ms 안은 "가벼운 전자음"으로 교체. [8-1 검증](verification/8-1/README.md) 2~3절 | `uiSound.ts`, `GemSurface.tsx`, `MetalIcon.tsx`, `ActionBar.tsx`, `ui-click.wav` |
| FT-ANIM-018 | 8단계 전체 사운드 점검·개선 | 2026-12-01 등록(사용자 지시, FT-UI-026 완성 때). 이번에는 카드 뒤집기(`cardShow`) 외 사운드를 바꾸지 않았다. 8단계 착수 때 점검·결정할 것: (1) 전체 효과음 목록과 재생 길이 조사 (2) 같은 효과음의 연속 재생 처리 (3) 서로 다른 효과음의 동시 재생 처리 (4) 효과음별 중첩·중단·재시작·순차 재생 정책 (5) 효과음별 볼륨·우선순위 (6) 최대 동시 재생 개수 (7) 카드 배분·칩 애니메이션과의 동기화 (8) 웹/PWA·Android/iOS 오디오 재생 방식 차이 (9) 백그라운드 전환·재접속 처리 (10) 중복 서버 이벤트로 인한 중복 재생 방지 (11) 공통 버튼 터치음 FT-ANIM-017 (12) 공개 예약·예약 취소와 공통 버튼 터치음 연동. 효과음별 구체 정책·구현은 착수 시 별도 결정. 참고: 현재 레인 구조(`action`·`board`·`flip` 최신 우선, `result` 순서, `notice` 독립)와 `cardShow` 재시작 방식은 [결정 기록](decisions.md#2026-12-01--카드-공개숨기기재공개-서버-변경과-뒤집기-효과음-사용자-승인--ft-ui-026-완성). **2026-12-13 8-1 결과:** (1)~(6)·(9)·(10) 조사 기록, 레인·에셋·gain 무변경, 게임 최대 동시 5개(+UI 1개), 결함 S81-01 수정. (7) 칩 애니메이션 동기화는 8-2, (8) 실기기 미검증, 카드 뒤집기 페이드아웃 미구현(선택 사항, 유휴 타이머 정책과 충돌). [8-1 검증](verification/8-1/README.md) 1절 | `soundCatalog.ts`, `audioScheduler.ts`, `soundEvents.ts`, `useGameAudio.ts` |
| FT-ANIM-019 | 사운드 분류·볼륨 체계 | 2026-12-02 등록(사용자 지시). 사용자에게 보이는 설정을 게임 사운드·배경 음악·UI 효과음 세 분류와 전체·분류별 ON/OFF 중심으로 구성한다(2026-12-06 승인, 사용자 볼륨 입력 없음). 개별 효과음의 내부 설정·재생 제어 구조는 유지한다. 설정 UI 및 전체·게임 재생 연결은 FT-UI-029에서 완료했다. 배경 음악·UI 효과음의 실제 재생 연결과 내부 재생 정책은 8단계 범위다. **2026-12-13 8-1(사용자 A안 승인): 배경 음악 개발 취소 — 설정 행·"준비 중" 문구 제거.** 남은 항목 전체 사운드·게임 사운드·UI 효과음(기본 모두 ON, 기존 저장값 유지, 신규 `uiEnabled` 없으면 ON). 아이콘은 전체 OFF 또는 게임·UI 모두 OFF일 때만 꺼짐. [8-1 검증](verification/8-1/README.md) 4절 | `soundCatalog.ts`, `SoundSettings.tsx`, `useGameAudio.ts` |
| FT-ANIM-016 | 모바일 웹/PWA 성능 | 중저가 Android·iPhone에서 프레임 저하·발열·배터리, 6인 최대 연출 | 실기기 |

모든 FT-ANIM 항목 공통 — 우선순위·선행은 3절 요약표, 상태 BACKLOG, 담당 미지정. 검증 방법: 자동 테스트(이벤트 순서·취소), 로컬 4인 E2E 실행기 타이밍, 실기기 관찰. 완료 조건에 "연출 실패 시에도 게임 진행·상태 표시 정상"을 반드시 포함한다.

---

## 7. Phase 4 — 소셜 기능

**착수 조건: 2.5 Phase 게이트.** 공통 원칙: 모든 소셜 메시지는 서버가 방 멤버십·인증을 검증하고 중계한다. 서버 게임 규칙·칩 정산에 영향을 주지 않는다. 비공개 홀카드를 노출하지 않는다. WebSocket 구·신 클라이언트 호환(새 메시지 타입을 모르는 클라이언트가 오류 없이 무시)을 확인한다.

### 채팅
- **FT-SOCIAL-001 방 내부 실시간 채팅** — 범위: 새 프로토콜 메시지(`packages/shared`), 서버 멤버십 검증·중계(`lobby.ts`), 클라이언트 입력·목록(`GameScreen.tsx`). 완료 조건: 같은 방 멤버만 수신, 비멤버·만료 세션 거부, 재접속 시 정책(FT-SOCIAL-003)대로 표시
- **FT-SOCIAL-002 플레이어 옆 말풍선** — 좌석 근처 일정 시간 표시, 연속 메시지 처리, 액션 버튼·카드 가리지 않음
- **FT-SOCIAL-003 채팅 기록 보관 정책** — **확인 필요**: 저장 안 함(메모리만) / 방 수명 동안 / 핸드 리뷰처럼 최근 N개 checkpoint 저장 중 선택. 저장 시 개인정보·삭제 정책 기록([결정 기록](decisions.md))
- **FT-SOCIAL-004 길이·빈도 제한** — 서버에서 강제(클라이언트 제한은 보조). 완료 조건: 초과 시 거부 응답, 연결 유지
- **FT-SOCIAL-005 숨김·음소거** — 개인 설정(전체 채팅 숨김, 특정 플레이어 음소거). 서버 전송은 그대로, 표시만 제어

### 이모티콘·리액션
- **FT-SOCIAL-006 기본 이모티콘·리액션** — 고정 세트(서버가 허용 ID 목록 검증), 아바타 주변 표시. 저작권 있는 캐릭터·상표 이미지 사용 금지
- **FT-SOCIAL-007 전송 빈도 제한** — 서버 강제
- **FT-SOCIAL-008 개인별 리액션 숨김** — 플레이어별·전체 끄기

### FT-SOCIAL-009 · 핸드 종료 직후 SHOW / MUCK
- P2 · BACKLOG(확인 필요) · 관련 `hand.ts`(`canReveal`/`revealCards`), `lobby.ts`(결과 창·다음 판 예약 `nextHandAt`)
- 현재 구현: 쇼다운에 참여한 본인 패만 공개 가능(`revealCards`). 쇼다운 없이 끝난 핸드·폴드한 플레이어의 공개는 없음
- 범위: 핸드 종료 후 제한 시간 동안 SHOW/MUCK 선택, 서버가 공개 권한 검증, 시간 초과 시 자동 비공개, 다음 핸드 시작과 충돌 없음(기존 "공개가 결과 창을 늘리지 않음" 규칙 유지)
- **확인 필요**: ① 폴드한 플레이어도 공개 가능한가 ② 한 장만 공개 허용 여부 ③ 제한 시간(현재 다음 판까지 5초)
- 완료 조건: 권한 없는 공개 요청 거부 테스트, 다음 핸드 시작 후 공개 요청 거부, 모든 화면 동기화

### FT-SOCIAL-010 · 래빗 헌팅
- P3 · BACKLOG(확인 필요) · 관련 `hand.ts`(덱 보관), `review.ts`
- 범위: 쇼다운 없이 끝난 핸드에서 플레이어 요청으로 남은 커뮤니티 카드를 실제 덱 순서대로 공개, 결과는 전체 동기화, 승패·칩 정산 영향 없음, 다음 핸드 지연 없음
- 보안 주의: 남은 덱 정보를 핸드 종료 전 어떤 클라이언트에도 보내지 않는다. 핸드 종료 후에만 서버가 계산해 전송
- **확인 필요**: ① 요청 가능자(핸드 참여자만? 폴드한 사람 포함?) ② 핸드당 1회·요청 횟수 제한 ③ 공개 결과가 핸드 리뷰에 남는지
- 완료 조건: 공개 카드가 실제 덱 순서와 일치(서버 테스트), 칩 변동 0, 다음 핸드 시작 시각 불변

### 향후 검토 (요구사항 미확정 — 구현 금지)
- **FT-SOCIAL-011 핸드 리플레이** — 현재 최근 10핸드·핸드당 150이벤트 리뷰만 있음. 전체 보관은 보존 기간·용량·권한 설계 필요([현재 상태](PROJECT_STATUS.md) 우선순위 5)
- **FT-SOCIAL-012 승리 핸드 공유** — 공유 범위(방 안/외부 링크), 상대 패 노출 규칙 확인 필요
- **FT-SOCIAL-013 친구 간 비금전적 칩 던지기 연출** — 실제 칩 이동 없는 순수 연출인지 확인 필요. 가상 칩 이동이면 정산 로직 변경으로 P0 검토 대상

---

## 7A. 좌석 관리 (사용자 지정 작업, 2026-11-24)

**구현 상태 구분 (2026-11-24 23:55 KST 기준, 브랜치 `feature/seat-management`, 전부 미커밋)**

| 구분 | 내용 |
| --- | --- |
| 구현 완료 · 자동 검증 통과 (실기기 미검증) | 6좌석 선택·방장 승인(001·002), 3분 좌석 보존·다른 기기 복구·이전 세션 무효화·`RECONNECT_MS` 하한(003), 좌석 해제 후 칩 잔액 보존·자발적 일어서기(004), 리바이 C안·방 설정 `maxRebuy`·방장 본인 즉시 리바이·요청 ID 중복 방지(005), 다음 핸드 참여(006), 연결 끊김 2초 유예 후 체크/폴드(BUG-004) |
| 정책 확정 · 미구현 | 없음 |
| 확정(2026-11-25) | `maxRebuy` 미설정 시 한도 = 시작 칩, 리바이 횟수 제한 없음, 방장 본인 즉시 지급, 핸드 중 리바이는 핸드 후 지급 |
| 배포 준비(2026-11-25) | 좌석 진단 로그 6종·칩 총합 감사(`FT-OPS-008`) 구현, SQLite 이전↔새 호환성 실험, 실사용 체크리스트 [seat-playtest-checklist.md](seat-playtest-checklist.md) |
| 미검증·남은 작업 | Windows Node 24: 1차 실행에서 타입·서버·모바일·좌석 E2E 통과, 4인 E2E는 PC 절전으로 중단(최종 코드 재실행 미실시), 실기기·모바일 브라우저·네이티브(`FT-TEST-012`), 커밋·Preview/테스트 서버 배포(별도 승인), 실제 3분 대기, 빈 좌석을 건너뛰는 딜러 순환 전용 테스트, 방 설정 5단계 편집기의 브라우저 조작 |

설계·상태 모델·프로토콜·다음 단계 주의사항은 [좌석 관리 설계](seat-management.md). Phase 게이트(2.5절) 관련: `FT-TEST-001`은 아직 `IN_PROGRESS`이나, 사용자가 2026-11-24 이 작업(1~2단계)의 착수를 직접 지시했다.

### FT-FEAT-001 · 6개 고정 좌석 표시·빈자리 직접 선택 / FT-FEAT-002 · 방장 승인·거절
- 우선순위: P1 · 상태: IMPLEMENTED · 담당: Claude Code · 브랜치 `feature/seat-management`(기준 `fix/multiplayer-stability` `e230511`) · 시작 2026-11-24 11:00 KST
- 관련 파일: `packages/shared/src/index.ts`, `apps/server/src/lobby.ts`, `apps/mobile/src/{services/RoomClient.ts,hooks/useRoom.ts,components/SeatPanel.tsx,screens/LobbyScreen.tsx,screens/GameScreen.tsx}`, `apps/mobile/App.tsx`, 테스트 `apps/server/test/seats.test.ts`(신규)·`apps/mobile/test/seat-panel.test.cjs`(신규)·기존 서버 테스트 4개 셋업
- 구현 범위: 방 참여와 착석 분리(`seat: 0..5 | null`), 생성자 0번 좌석, 착석 요청·취소·방장 승인/거절, 좌석 예약(요청 중 좌석), 1회용 결정, 거절 안내 새로고침 복구, 착석자만 딜(좌석 순), 체크포인트 저장·구형 체크포인트 변환. 재착석은 `kind:'resit'` 데이터만(자리 해제 기능 없음). 리바이는 필드만 예약하고 `rebuyAmount>0`은 거부
- 범위 밖(변경 안 함): 인증·방 참여·초대 코드·인원 제한, 핸드 규칙·칩 정산(`hand.ts`), 끊김 보존 시간, `PokerTable` 좌석 배치(`FT-UI-003`), Supabase·DB 스키마, 배포
- 완료 조건: ① 6좌석 표시·선택 ② 승인 시 서버 배정 ③ 거절 시 요청 해제 ④ 대기 중 중복 요청 방지 ⑤ 점유·예약 좌석 승인/요청 방지 ⑥ 방장 오프라인 시 대기 유지 ⑦ 게임 중 승인 → 다음 핸드 참여 ⑧ 새로고침 후 대기 상태 복구 ⑨ 동일 계정 중복 착석 방지 ⑩ 기존 게임 진행·정산·방 복귀 회귀 없음 ⑪ 실기기 다중 사용자 확인
- 검증 방법: 서버 `node --test test/*.test.ts`, 모바일 `node --test test/*.test.cjs`, 워크스페이스별 `tsc --noEmit`, 실기기/Preview 다중 브라우저(미실행)
- 검증 결과(2026-11-24 KST, 사용자 PC의 Cowork Linux VM, **Node 22.23.5**, 저장소 사본 `~/ft/repo` — VM이 Windows `node_modules/@boardgame` 정션을 읽지 못해 사본에서 링크만 다시 만듦. 프로젝트 기준 Node 24 미실행):
  - 기준선(변경 전 HEAD 같은 방식): 서버 209/209, 모바일 52/52, tsc 3개 통과
  - 변경 후 서버: 220개(기존 209 + 신규 11). 전체 스위트 12회 중 10회 220/220, **2회는 기존 테스트 `enabling timing does not change the messages players receive`(game-timing) 1건 실패**. 단독 실행 12/12, 단일 파일 6병렬 부하 24/24는 통과해 재현 안 됨. 변경 전 사본의 전체 스위트 8회 중 1회는 다른 리버 스퀴즈 타이밍 테스트(`turn loser, not eventual loser…`)가 실패 → 20ms 타이머 기반 테스트의 부하 민감성으로 추정하나 **좌석 변경과의 무관성은 증명하지 못함**
  - 신규 `seats.test.ts` 11/11(반복 5회 이상 통과): ①~⑨ + 체크포인트 왕복·구형 변환·리바이 거부·퇴장 시 요청 정리
  - 모바일 56/56(기존 52 + `seat-panel` 4), tsc shared·server·mobile 오류 0
  - 기존 테스트 변경: 4개 파일 셋업에 `autoSeat: true`만 추가(assertion 불변), `lobby.test.ts` 공개 필드 목록에 `seat` 추가 1줄
  - 미검증: Windows Node 24 재실행, 실제 화면(웹/네이티브) 조작·레이아웃(소형 화면에서 대기실 높이 증가), Preview·테스트 서버 배포, 다중 기기, 구버전 네이티브 앱과의 호환(착석 불가 예상)
- 관련 커밋/보고서: 미커밋. [좌석 관리 설계](seat-management.md)
- 변경 이력 2026-11-24 14:20 KST (사용자 정책 보완 지시): ① 방장 자동 착석 제거 — 방장도 미착석 입장 후 직접 선택, 본인 선택은 승인 없이 즉시 착석 ② 좌석 로직을 `apps/server/src/seating.ts`로 분리(칩 쓰기 없음), 좌석 요청에서 `rebuyAmount` 제거(포함 시 `INVALID_REQUEST`) — 리바이는 별도 요청·승인으로 설계(설계 문서 3절), 지급 미구현 ③ 게임 화면에서 착석한 방장에게는 승인/거절 줄만 표시 ④ 기존 4인 E2E 실행기·fixture를 좌석 UI로 착석하도록 갱신 ⑤ 좌석 브라우저 E2E `scripts/test-seat-e2e.cjs` 추가
- 검증 결과 2 (2026-11-24 14:20 KST):
  - **Linux Node 24.22.3**(클라우드 작업 공간, 사용자 저장소와 소스 189파일 해시 동일 확인): 서버 221/221 × 8회(기존 209 + 좌석 12), 모바일 57/57. 최초 모바일 3건 실패는 전달한 의존성 묶음에 `tslib` 누락 → 추가 후 통과(코드 무관)
  - TypeScript: shared·server·mobile 오류 0(사용자 PC VM, Node 22 + 저장소 node_modules)
  - **Windows Node 24: 미실행** — 이 세션은 Windows 터미널에 입력할 수 없음(클릭 전용 등급). `.qa-web/seat-check/run-windows-checks.cmd`(git 무시 폴더) 준비, 사용자 실행 후 `windows-results.txt` 확인 필요
  - 브라우저(Chrome 153 headless ×4, 로컬 서버, 운영 접속 0): `test-seat-e2e.cjs` 12/12 — 방장 미착석 시작·즉시 착석, 요청·거절(새로고침 없이 안내), 같은 좌석 동시 요청 1건만 대기·다른 화면 즉시 잠김, 손님·방장 새로고침 후 대기 복원, 게임 중 승인 → 현재 핸드 불변·다음 핸드 딜, 콘솔·페이지 오류 0. 스크린샷 11장 `.qa-web/seat-e2e/`(클라우드 실행본)
  - 기존 4인 E2E `test-game-e2e.cjs`(실제 UI 착석 후) 7핸드·칩 초기화 통과 2회, 카드 공개 max 83ms, 늦은 액션음 0
  - 미검증: Windows Node 24, 실기기·모바일 브라우저·네이티브, Preview/테스트 서버 배포, 구버전 네이티브 앱과의 호환(새 방에서 착석 불가 예상)

### FT-BUG-008 · game-timing 비교 테스트 간헐 실패
- P2 · IMPLEMENTED · 담당 Claude Code · 관련 `apps/server/test/game-timing.test.ts`, `apps/server/src/lobby.ts`(`LobbyOptions.deck` 테스트 전용)
- 원인·재현·수정: [좌석 관리 설계](seat-management.md) 6절. 두 판이 다른 무작위 덱이라 턴 동점(1.56%) 시 스퀴즈 생략 → 독립 두 판 불일치 3.07%. 같은 덱 공유로 수정, assertion·타임아웃 불변
- 검증: 동점/스퀴즈 덱 강제 시 기존 assertion 3/3 실패(원인 재현), 수정 후 단독 60/60·Node 24 전체 8회 통과
- 별건 미해결: `runout.test.ts` "turn loser…" 1회 실패 관측(변경 전 사본), 재현 안 됨, 원인 미확정

### FT-FEAT-003 · 연결 끊김 3분 좌석 보존 / FT-FEAT-004 · 좌석 해제 후 칩 잔액 보존·자발적 일어서기
- 우선순위: P1 · 상태: IMPLEMENTED · 담당: Claude Code · 브랜치 `feature/seat-management`(미커밋) · 시작 2026-11-24 16:45 KST · 사용자 직접 지시(3~4단계)
- 관련 파일: `packages/shared/src/index.ts`, `apps/server/src/{lobby.ts,seating.ts}`, `apps/mobile/src/{components/SeatPanel.tsx,services/RoomClient.ts,hooks/useRoom.ts,screens/LobbyScreen.tsx}`, `apps/mobile/App.tsx`, 테스트 `apps/server/test/seat-hold.test.ts`(신규)·`seats.test.ts`·`lobby.test.ts`·`apps/mobile/test/seat-panel.test.cjs`·`apps/mobile/test/browser/game-e2e-fixture.jsx`·`scripts/test-seat-e2e.cjs`
- 구현 범위: 설계 [좌석 관리](seat-management.md) 9절. 서버 기준 3분 좌석 보존(`seatHoldMs`, 멤버십 유예 이하), 유예 내 같은 계정 재접속 시 승인 없이 좌석·칩 복구, 유예 만료·자발적 일어서기는 진행 중 핸드 종료 후 좌석 해제, 방 참여와 착석 분리(해제 후 관전자, 재착석은 방장 승인·다음 핸드부터), 계정별 방 잔액 장부(1회 복구, 설정 변경·칩 초기화 시 무효), 체크포인트 저장·복원
- 범위 밖(변경 안 함): `hand.ts` 규칙·정산, 끊긴 플레이어 차례(`FT-BUG-004`), 단일 로그인 세션 정책, 리바이(`FT-FEAT-005`), 운영 `RECONNECT_MS`, 배포·DB
- 기존 테스트 변경(의도된 정책 변경, 2건): `lobby.test.ts` 공개 필드 목록에 `seatHeldUntil`·`stack`·`standingUp` 추가 / `seats.test.ts` "새 로그인은 다른 playerId" → 장부 복구로 **같은 playerId·잔액 1000**을 확인하도록 변경(요청·좌석 정리 assertion은 그대로)
- 검증 결과(2026-11-24 17:20 KST):
  - 사용자 PC VM 사본(Node 22.23.5, 저장소 node_modules 링크): 변경 전 기준선 서버 221/221·모바일 57/57 → 변경 후 서버 **233/233**(신규 `seat-hold` 12), 모바일 **61/61**(신규 4), `tsc --noEmit` shared·server·mobile 오류 0
  - 클라우드 작업 공간 Linux **Node 24.22.3**(같은 소스 묶음 + 이전 세션 의존성 묶음): 서버 233/233, 모바일 61/61
  - 신규 서버 테스트가 고정한 항목: 3분 이내 재접속(기본 180초·서버 시계, 승인 없음, 보존 좌석 요청 불가) / 3분 초과 후 해제(관전자·잔액 유지·`resit` 승인 필요·승인은 칩 미지급) / 핸드 중 만료(핸드 끝까지 좌석 유지, 종료 후 해제, 칩 총합 보존) / 만료 후 재접속해도 해제 진행 / 자발적 일어서기(핸드 후 해제, 다음 핸드 미딜, 중복 요청 거부, 클라이언트 `stack` 무시, 방장 즉시 재착석) / 잔액 장부(나가기 후 같은 계정 1회 복구, 다른 계정 미적용, 칩 초기화 시 무효) / 다른 계정 차단(`currentRoom` noRoom, 다른 계정 토큰 `resume` 거부) / 재시작(보존 좌석 비갱신 복구, 기한 경과 시 해제, 장부 유지, 핸드 중 일어서기 예약 유지) / `seating.ts` 순수 함수 칩 불변
  - 브라우저(Chrome headless ×4, 로컬 127.0.0.1, 운영 접속 0): `test-seat-e2e.cjs` **19/19**(기존 12 + 끊김 중 좌석 보존·유예 내 재접속 복구·실제 "자리에서 일어나기" 버튼·핸드 후 해제·다음 핸드 미딜·재착석 승인·승인 시 칩 불변 7), 스크린샷 13장(클라우드 실행본, `12-stand-up-pending`·`13-spectator-balance` 신규). 기존 4인 E2E `test-game-e2e.cjs` 7핸드·칩 초기화 **통과**(회귀)
  - 미검증: Windows Node 24 실행, 실기기·모바일 브라우저·네이티브, Preview/테스트 서버 배포, 실제 3분 대기(테스트는 짧은 `seatHoldMs`와 기본값 기한 계산으로 확인), 운영 `RECONNECT_MS` 값(180초 미만이면 유예가 짧아짐)
- 확인 필요: 같은 계정의 **다른 로그인 세션** 재접속 시 좌석 복구 여부(현재는 단일 세션 규칙으로 좌석 해제·칩만 복구), 끊긴 플레이어 차례 정책(`FT-BUG-004`)
- 관련 커밋/보고서: 미커밋. [좌석 관리 설계](seat-management.md) 9절

- 변경 이력 2026-11-24 22:54 KST (사용자 지시 "재접속 정책 보완"): 같은 계정의 **다른 기기·다른 로그인 세션**도 3분 내 같은 방으로 돌아오면(`currentRoom`, 같은 방 초대 코드 `join`, 토큰 `resume`) 멤버십을 새 세션으로 넘겨 좌석·칩·요청을 그대로 복구, 이전 세션은 4003으로 종료하고 그 소켓의 늦은 메시지는 무시. 다른 방 입장 시 이전 멤버십 정리는 기존대로. `RECONNECT_MS`가 180000 미만이면 180000으로 올림(`config.ts`, 범위 검사는 유지). 멤버십 유예가 핸드 도중 끝나면 폴드하지 않고 핸드 종료 후 정리. 위 "확인 필요" 2건은 이 지시로 해결

### FT-FEAT-005 · 리바이 C안 / FT-FEAT-006 · 다음 핸드 참여 (+ FT-BUG-004, FT-FEAT-003 보완)
- 우선순위: P1 · 상태: IMPLEMENTED · 담당: Claude Code · 브랜치 `feature/seat-management`(미커밋) · 시작 2026-11-24 22:55 KST · 사용자 직접 지시
- 관련 파일: `packages/shared/src/index.ts`, `apps/server/src/{rebuy.ts(신규),lobby.ts,config.ts}`, `apps/mobile/src/components/{RebuyPanel.tsx(신규),SeatPanel.tsx}`, `apps/mobile/src/{services/RoomClient.ts,hooks/useRoom.ts,screens/LobbyScreen.tsx}`, `apps/mobile/App.tsx`, 테스트 `apps/server/test/{reconnect-turn.test.ts,rebuy.test.ts,support/seat-harness.ts}`(신규)·`lobby.test.ts`·`seats.test.ts`·`multiplayer.test.ts`·`apps/mobile/test/{rebuy-panel.test.cjs(신규),seat-panel.test.cjs,browser/game-e2e-fixture.jsx}`·`scripts/test-seat-e2e.cjs`
- 구현 범위: [좌석 관리 설계](seat-management.md) 10절. 리바이 요청(양의 정수, 상한 1,000,000,000)·취소·방장 승인/거절, 요청자당 1건·결정 1회, 핸드 참여 중 승인분은 그 핸드 정산 후 반영(`pendingRebuy`), 지급 내역(`rebuyLog`), 좌석과 독립(착석 중·미착석 모두 가능, 칩 추가 없는 재착석 허용), 체크포인트 저장. 다음 핸드 참여는 착석·리바이·일어서기·끊김이 같은 핸드에 겹쳐도 핸드 경계에서 정리
- 범위 밖(변경 안 함): `hand.ts`(규칙·정산·환불), 인증 RPC, 방 생성·초대 코드 규칙, 운영 설정·배포
- 기존 테스트 변경(정책 변경 반영, 5건): `lobby.test.ts` 공개 필드에 `pendingChips` / 같은 파일 "in-game disconnect…"는 차례인 끊긴 플레이어가 즉시 폴드되도록 기대값 변경(이름 변경) / `seats.test.ts` 다른 로그인의 같은 방 입장은 멤버십 인계(요청 유지·이전 세션 4003) / `multiplayer.test.ts` "authenticated reload…"는 상대 차례에 새로고침하도록 앞에 콜 1회 추가(복구 검증 내용 불변) / 같은 파일 "new login replaces…"는 새 로그인이 방을 돌려받는 것으로 기대값 변경(이전 세션 중지 검증 유지)
- 검증 결과(2026-11-24 23:5x KST):
  - 사용자 PC VM 사본 Node 22.23.5: 서버 **255/255**(기존 233 + 재접속·턴 11 + 리바이 11), 모바일 **68/68**(+7), `tsc --noEmit` shared·server·mobile 오류 0
  - 클라우드 Linux **Node 24.22.3**: 서버 255/255 ×3회 연속, 모바일 68/68
  - 브라우저(Chrome headless, 로컬 127.0.0.1, 운영 접속 0): `test-seat-e2e.cjs` **28/28**(기존 19 + 리바이 입력·방장 화면 표시·게임 중 승인 보류·칩 총합=시작+지급·거절 시 불변·다른 기기 복구·이전 세션 4003·차례 중 이탈 즉시 처리 83 ms·재접속 후 좌석 유지), 스크린샷 18장. 기존 4인 E2E `test-game-e2e.cjs` 통과(결과 순서 16/16)
  - 미검증: Windows Node 24, 실기기·모바일 브라우저·네이티브(키보드가 실제로 입력창을 가리는지 포함), Preview/테스트 서버 배포, 실제 3분 대기, 재시작 후 30초 복구 구간이 끝난 뒤의 자동 처리(코드 경로만, 30초 대기 테스트 없음), 빈 좌석을 건너뛰는 딜러 순환 전용 테스트
- 확인 필요(구현은 기본값으로 진행): ~~리바이 상한~~(23:25 방 설정으로 해결), ~~리바이 횟수·빈도 제한(없음)~~(2026-11-25 "제한 없음"으로 확정, 기본 한도 = 시작 칩도 확정), ~~방장 본인 리바이 승인 방식~~(23:25 즉시 지급으로 해결), ~~새로고침 시 즉시 체크/폴드~~(23:25 2초 유예로 완화)
- 변경 이력 2026-11-24 23:25 KST (사용자 확정 정책 3건): ① 연결 끊김 2초 유예(FT-BUG-004 블록) ② 방 설정 `maxRebuy`: 방장이 리바이 1회 최대 수량 지정(설정 편집기 5단계), 서버가 초과 요청 거부, 설정 변경 시 대기 요청 재검증(초과분 사유와 함께 취소), 재시작 후 유지, 미설정 방은 시작 칩이 한도, 한도만 바꾸면 칩 초기화 없음(그 외 변경은 기존대로 초기화, 장부는 `chipRevision`으로 판단) ③ 방장 본인 리바이: 승인 없이 즉시 지급(핸드 참여 중이면 핸드 후), 같은 한도, 다른 플레이어 목록에 미표시 ④ 요청 ID(`clientRequestId`, UUID)로 재전송 중복 지급·중복 요청 방지
- 검증 결과 3 (2026-11-24 23:55 KST): 서버 **271/271**(+16 `grace-limit.test.ts`) — VM Node 22 1회, 클라우드 Node 24 3회 연속. 모바일 **72/72**(+4). tsc 3개 오류 0. 좌석 브라우저 E2E **29/29**(+방장 칩 추가, 2초 유예 반영). 기존 4인 E2E 통과(16/16). 기존 테스트 변경 2건: `lobby.test.ts` "in-game disconnect…" 기대 시점을 2초 후로, `rebuy.test.ts` 재시작 테스트에서 방장 요청을 B의 대기 요청 + 방장 즉시 지급(보류)으로 교체(이번 브랜치에서 추가한 테스트)
- 관련 파일(23:25 추가분): `packages/shared/src/{settings.ts,index.ts}`, `apps/server/src/{lobby.ts,rebuy.ts}`, `apps/mobile/src/components/{RebuyPanel.tsx,RoomSettingsEditor.tsx}`, `apps/mobile/src/services/RoomClient.ts`, 테스트 `apps/server/test/grace-limit.test.ts`(신규)·`lobby.test.ts`·`rebuy.test.ts`·`support/seat-harness.ts`·`apps/mobile/test/rebuy-panel.test.cjs`·`scripts/test-seat-e2e.cjs`
- 관련 커밋/보고서: 미커밋. [좌석 관리 설계](seat-management.md) 10절, [결정 기록](decisions.md) 리바이 정책은 사용자 확정 C안(희망 수량 직접 입력 → 방장 승인, 기존 칩 + 승인 칩 합산, 중복 승인·지급 방지, 추가 칩 없이 재착석 허용)

### FT-OPS-008 · 좌석 진단 로그·칩 총합 감사 (배포 전 관측성)
- 우선순위: P1 · 상태: IMPLEMENTED · 담당: Claude Code · 브랜치 `feature/seat-management`(미커밋) · 2026-11-25 사용자 승인
- 관련 파일: `apps/server/src/{seatEvents.ts(신규),lobby.ts,config.ts,index.ts}`, 테스트 `apps/server/test/seat-events.test.ts`(신규)
- 구현 범위: [좌석 관리](seat-management.md) 12.1·12.2절. 이벤트 6종(`seat_hold`·`seat_released`·`auto_action`·`membership_takeover`·`rebuy`·`chip_audit`), 해시 식별자만, `SEAT_EVENT_LOG`(기본 켜짐, `0`으로 끔), 방당 분당 120건 상한, 핸드 정산마다 칩 총합 감사(초과·부족 감지, 관측 전용)
- 완료 조건: 이벤트·필드·민감 정보 배제·상한·감사(정상·초과·부족·기준 설정)를 자동 테스트로 고정, 테스트 서버 로그에서 실제 출력 확인
- 검증 결과(2026-11-25): `seat-events.test.ts` 6/6(연속 2회), 서버 전체 277/277(VM Node 22, 클라우드 Node 24), 좌석 E2E 29/29·4인 E2E 통과(클라우드, 로그 켠 최종 코드). 테스트 서버 로그 확인은 미실시(배포 전)

### FT-OPS-009 · 테스트 SQLite 백업·복구 리허설 (배포 전)
- 우선순위: P1 · 상태: DONE · 담당: Claude Code · 2026-11-25 사용자 요청(스테이징 배포 승인 전 선행)
- 범위: journal_mode·WAL/SHM 확인, 실행 중 백업 방법(백업 API·`VACUUM INTO`) 검증, 테스트 Railway DB 백업 → 격리 복원 → `integrity_check` → `3a28b09` 서버로 시작·종료·데이터 보존, 경로 변수 적용, Railway 복구 절차·중단 범위
- 결과: 전부 통과. 상세 [좌석 관리](seat-management.md) 12.5, [테스트](testing.md). Railway DB·변수·배포 변경 없음
- 남은 일: Railway Files Upload 바이트 보존·경로 전환 재시작·중단 시간 측정은 실제 복구 또는 배포 때 확인

### FT-OPS-010 · 실사용 테스트 환경 고정·데이터 보존 정책
- 우선순위: P1 · 상태: DONE(문서) · 담당: Claude Code · 2026-11-25 23:21 사용자 결정
- 범위: 실사용 테스트 웹·Railway·Supabase·Volume 고정, 배포 시 계정·친구·전적 보존, 금지 작업, 자동화 테스트 격리. 정책 본문은 1.7절
- 결과: decisions.md·본 체크리스트·HANDOFF에 기록. 배포 환경 변경·재배포 없음
- 후속: 이후 모든 실사용 테스트 배포 절차는 1.7절을 선행 조건으로 확인

### FT-OPS-011 · Git push와 배포 분리
- 우선순위: P1 · 상태: DONE · 담당: 사용자(Cloudflare·Railway 설정 변경) / Claude Code(점검·기록·push 후 확인) · 2026-11-26 00:13 사용자 결정
- 범위: Cloudflare Pages Production·Preview 자동 배포 끄기, Railway 운영 자동 배포 끄기, 테스트 Railway CLI 수동 유지, 정책·기준 배포 ID 기록(1.8절)
- 확인: Railway 운영 설정 "Auto deploy is disabled"(00:13). Cloudflare 설정은 사용자 보고 기준(대시보드 직접 확인 불가), `feature/seat-management` push 후 Pages·Railway 배포 목록 무변화로 확인 — 결과는 HANDOFF·작업 이력
- 검증 결과(2026-11-26 11:15, 완료): 커밋 `48fa536` push 성공(`origin/feature/seat-management` 신규, `3a28b09`·`26f90fa`·`48fa536`). Railway 운영 `31138bb5`·테스트 `e6a6ab8b` 그대로, 새 배포 없음. Pages 운영 `8c79e8b3`·실사용 Preview `e35d3e5e` 그대로(운영 번들 `index-4aff6450…`, 실사용 `index-444bd7d0…` 응답 동일). Pages 목록에 `feature/seat-management`용 기록 `ce80ecf0`(상태 Idle)이 생겼으나 URL은 "Deployment Not Found"(404), 별칭 없음, GitHub 커밋에 Cloudflare 체크 실행 0건(자동 배포 전 `e230511`은 Cloudflare Pages·Railway 체크 있음) → 브랜치 제어로 빌드가 건너뛰어진 기록으로 판단. 미커밋 변경 보존
- 후속: 운영 반영 절차(Railway 수동 배포 방법) 문서화는 첫 운영 배포 승인 때. Cloudflare 대시보드 설정 화면은 에이전트가 직접 보지 못함(필요 시 사용자 확인)
- 검증 상태(2026-11-26 11:40 명시): Railway 운영 자동 배포 끔 = **직접 확인**(설정 화면). Cloudflare Pages Production·Preview 자동 배포 끔 = **간접 검증**(대시보드 설정 화면 미확인; push 후 배포 목록·체크 실행·URL 응답으로 판단). 대시보드 직접 확인 전까지 간접 검증 상태로 둔다
- 배포 worktree 정리(2026-11-26 11:33): `boardgame-seat-3a28b09` — HEAD `3a28b09`·변경 0 확인 후 `git worktree remove`(force 없음) 성공, 남은 폴더(생성물만)는 사용자가 직접 삭제 가능

### FT-TEST-012 · 좌석·재접속·리바이 실기기·Preview 검증
- 우선순위: P1 · 상태: READY(2026-11-25 18:00 테스트 배포 완료: Railway `e6a6ab8b`, Preview `e35d3e5e`, 커밋 `3a28b09`) · 담당: 사용자(실기기) / Claude Code·Codex(배포 준비) · 이전 선행: 테스트 배포 별도 승인(AGENTS.md 6절)
- 절차·항목: [좌석 실사용 테스트 체크리스트](seat-playtest-checklist.md)(2인·4인·6인, 2026-11-25). 아래 범위 요약은 작성 당시 기록
- 범위: 테스트 Railway·Cloudflare Preview에서 실제 기기 2대 이상으로 ① 좌석 선택·승인 ② 연결 끊김 2초 유예와 자동 체크/폴드(새로고침·앱 백그라운드·네트워크 끊김) ③ 3분 이내 같은 기기·다른 기기 복구 ④ 3분 경과 후 핸드 종료 뒤 해제 ⑤ 일어서기·재착석 ⑥ 리바이 요청·승인·거절, 방장 즉시 리바이, 방 설정 리바이 최대 수량 ⑦ 모바일 키보드가 칩 추가 입력창·방 설정 입력을 가리지 않는지
- 완료 조건: 위 항목 실기기 확인 기록, 오류 로그 0, 칩 총합 이상 없음
- 검증 결과: 1인 기본 동작만 Preview에서 확인(방 생성·착석·한도 초과 차단·방장 리바이·일어나기, 서버 로그 error 0 — [테스트](testing.md)). 2인 이상·실기기 항목 미착수
- 이관(2026-11-26 11:40, 사용자 결정): 실기기 플레이테스트는 최대 인원 확장(`FT-FEAT-007`)과 UI 개선(`FT-UI-001~006`) 이후 통합 테스트 `FT-TEST-013`에서 함께 한다. 상태 `BLOCKED`(사유: 이관). 위 범위·체크리스트([좌석 실사용 테스트](seat-playtest-checklist.md))는 FT-TEST-013의 일부로 유지. 그동안 실사용 테스트 환경은 [1.7절](#17-실사용-테스트-환경-고정-2026-11-25-2321-사용자-결정-근거-decisionsmd) 정책대로 친구들과 자유 사용 가능


### FT-TEST-013 · 통합 실기기 플레이테스트 (최대 인원 확장·UI 개선 후)
- 2026-12-06 FT-UI-034 이관: 설치형 PWA 아이콘 갱신·Apple Touch Icon·실제 브라우저 파비콘 캐시, Android/iOS 릴리스 빌드·설치·업데이트·런처 마스크·단색 아이콘·OS 스플래시·안전 영역 확인 **미실행**. A2 정적 안전 원/Android 5밀도 출력/Expo 설정 introspection은 통과했으나 실기기 검증을 대체하지 않는다. [구현·검증 보고서](brand-a2-implementation.md).
- 2026-11-29 사용자 이관(FT-FEAT-011 5단계 완료 시): FT-UI-008, Android/iOS 실기기, 장시간 멀티플레이·부하, 최종 버전 혼합 호환성, 복기 요청의 예외적 응답 순서 불일치 가능성. 응답 순서 항목은 서버가 한 소켓의 복기 요청에 순서대로 답한다는 전제(`RoomClient` `reviewSent`)를 장시간·혼합 버전·네트워크 조건에서 확인(어긋나도 8초 타임아웃 후 ↻로 복구되는지 포함)
- 2026-11-28 사용자 이관: 런아웃·리버 째기·다음 핸드 카운트다운 서버 시각 연동 및 저성능 기기의 승률 응답성을 통합 검증. 현재 액션 턴 타이머 외 시각 연동은 이번 보완에서 변경하지 않음.
- 변경 이력(2026-11-27): 최대 10인·입장 20인 경계, 기존 저장 호환, 승인·리바이·재접속·턴 순환·블라인드·딜러·올인·다중 사이드팟·칩 보존을 실제 기기에서 검증.
- 우선순위: P1 · 상태: BACKLOG · 담당: 사용자(실기기) / Claude Code·Codex(배포 준비) · 선행: `FT-FEAT-007`, `FT-UI-001~006`, 실사용 테스트 배포 별도 승인
- 범위: `FT-TEST-012`의 좌석·재접속·리바이 항목([좌석 실사용 테스트](seat-playtest-checklist.md)) + 확장된 최대 인원 + 개선된 UI를 실기기 여러 대로 한 번에 검증. 환경은 1.7절 고정 실사용 테스트 환경
- 완료 조건: 체크리스트 항목 실기기 기록, 서버 error 0, 칩 감사 이상 없음, 계정·친구·전적 보존 확인
- 검증 결과: 실기기 실행 미착수. 2026-12-08 체크리스트 작성·정원 정책 정합성 VERIFIED(사용자 승인, Codex F71-02 PASS) — 작성 완료이며 실행 결과가 아니다
- 추가 이관 2026-11-30 (6-3-2·6-4-1, 사용자 지시): 실기기·설치형 PWA에서 확인할 것.
  - 클래식 카드와 칩 렌더링, 플레이어 패널(동물 SVG 아바타 성능)
  - 턴 네온: 웹 단계형 CSS, 네이티브 native driver 호흡·회전, Android는 그림자 없음
  - 백그라운드 전환 시 장식 정지·복귀
  - 동작 줄이기·저사양 대체 화면
  - 펠트 안 베팅 배치와 크기 단계(칩 축소·금액만)
  - 저사양 Android에서의 애니메이션 부하
- 추가 이관 2026-12-01 (6-4-2 FT-UI-012, 사용자 지시): 금속 아이콘(방사형 그라데이션·작은 크기 선명도, iOS/Android), 설치형 PWA, 스크린리더로 아이콘 버튼 이름 읽기(메뉴 승인 건수·채팅 새 메시지 수 포함), 좁은 화면 헤더 아이콘만 표시.

### FT-FEAT-007 · 최대 인원 확장
- 우선순위: P1 · 상태: IMPLEMENTED · 담당: Codex · 시작: 2026-11-27 KST · 브랜치: feature/seat-management / 기준 d8deebb
- 선행: 사용자 요구사항 확정 및 이번 단계 착수 승인. 관련 파일: server lobby/seating/holdem, shared capacity/index, HomeScreen/LobbyScreen/SeatPanel/PokerTable 및 테스트.
- 범위: 방 생성 착석 정원 2~10(기본 6), 물리적 좌석 10개, 관전자 포함 입장 20명. 기존 6인 방 정원·좌석 ID·칩·딜러·참여자·승인·재접속 보존.
- 완료 조건/검증 방법: 정원 경계, 10인 착석/11번째 차단, 20인 입장/21번째 차단, 6인 방의 10번 좌석, 구 저장본 복구, 승인·리바이·재접속, 턴·블라인드·딜러, 올인·다중 사이드팟·칩 보존, 서버/클라이언트 회귀 및 격리 로컬 E2E. 실기기는 FT-TEST-013으로 이관 유지.
- 검증 결과(2026-11-27 Windows Node 24.19.0·Chrome 157): 타입 검사 통과 · 서버 305/305(신규 capacity 28개 포함) · 모바일 74/74(신규 2개 포함) · 최대 인원 E2E 20/20 · 기존 좌석 E2E 29/29 · 기존 4인 E2E 7핸드(결과 순서 16/16) 통과. 명령·격리·파일·호환성·한계는 [인계](ai/HANDOFF.md#2026-11-27-kst--codex--구현ft-feat-007)와 [검증 절차](testing.md#2026-11-27-ft-feat-007-최대-인원-확장).
- 미검증: 실기기·다중 네트워크·실제 서비스 저장본(미접근), 원격 배포 및 새 저장본의 구 서버 역방향 복구. 실기기는 FT-TEST-013. 커밋/배포 없음. 기존 SQL SHA-256 불변.
- 구현 선택: 승인 대기 요청도 착석 정원에 포함(취소/거절 시 반환), 연결 끊김 보존 좌석·참여자는 기존 정책대로 정원을 점유. 6/10 고정 좌석 저장본의 좌석 ID를 재배치하지 않으며 정원 필드 누락은 6으로 복구. 입장 20명은 별도. 좁은 화면은 테이블/대기실 스크롤로 10인 최소 배치 제공.
- 관련 커밋: `a91e6c5` feat: expand poker tables to ten seats (2026-11-27, Claude Code 독립 검수 후 로컬 커밋, push 없음)
- 변경 이력: 2026-11-27 사용자 확정으로 목표 인원 확인 필요 해소. 아래 7B 및 [정책](decisions.md#2026-11-27-확정-개발-계획과-정책-사용자-지시) 참조. 2단계 이후 구현은 별도 지시 전 금지.
- 검수(2026-11-27, Claude Code · 독립 검수): diff 검토(6/10 좌석 복구 분기, 착석 정원 = 착석자 + 승인 대기 요청, 입장 20명 분리, 같은 계정 재접속이 입장 정원 검사보다 앞에 있음, 승인 시 정원 재검사) 이상 없음. 재실행: 사용자 PC VM Node 22.23.5 — tsc shared·server·mobile 0, 서버 305/305, 모바일 74/74 / 클라우드 Linux Node 24.22.3 — 서버 305/305, 모바일 74/74, 인원 E2E 20/20, 좌석 E2E 29/29, 4인 E2E 7핸드(결과 순서 16/16). Chrome headless, 127.0.0.1, 외부 접속 없음
- 배포·롤백 정책(2026-11-27 사용자 지시): 새 10석 저장 형식은 이전 서버로의 역방향 복구를 지원하지 않음 → 롤백은 방 0개일 때 또는 배포 직전 SQLite 백업 복원. 실사용·운영 배포 전 SQLite 백업과 격리 복구 검증 필수([반복 배포 절차](deployment-workflow.md) 7.1). 작은 화면 세로 스크롤은 FT-UI-008(최종 UI 리뉴얼)로 이관

## 7B. 2026-11-27 확정 전체 개발 로드맵

정책·세부 요구사항의 원본은 [decisions.md](decisions.md#2026-11-27-확정-개발-계획과-정책-사용자-지시). 1단계만 이번 세션 구현 대상으로 승인됨. 출시일은 고정하지 않고 게임 안정성·완성도를 우선한다. 기존 Phase 1~4를 없애지 않고 확장한 최신 순서이며 후속 단계는 별도 지시 후 시작한다.

| 단계 | 범위 | 추적 항목 |
| --- | --- | --- |
| 1 | 최대 10인 착석·20인 입장, 기존 저장 데이터 호환 | FT-FEAT-007 |
| 2 | 테이블 직접 착석, 좌측 슬라이드, 칩 증감 순위표, 승인 알림, 초대·대기 상태 | FT-FEAT-001~006 유지·FT-FEAT-008 |
| 3 | 폴드·무조건 콜 사전 예약, 상황별 액션 버튼, 오른쪽 레이즈 세로 게이지, BB/칩 연동 | FT-FEAT-009·FT-UI-006~007 |
| 4 | 현재 내 핸드 족보, 공개 카드 기반 쇼다운 승률, 턴 타이머, 마지막 액션, 사이드팟 상세, 승리 카드 강조 | FT-FEAT-010·FT-UI-004~005 |
| 5 | 핸드 종료 후 내 카드 공개, 래빗 헌팅, 이모티콘, 테이블 채팅, 복기 개선, 핸드 북마크 | FT-SOCIAL-001~010·FT-FEAT-011 |
| 6 | 독자 UI 에셋 제작 및 디자인 시스템 정립 | FT-UI-002·009 |
| 6-1 | Table Mate 표시명 리브랜딩(식별자·데이터·그래픽 유지) | FT-BRAND-001 |
| 6-2 | 공통 디자인 시스템(6-2-1 골드·서체 보정 포함) | FT-UI-010 |
| 6-3 | 인게임 테이블 UI 리뉴얼(6-3-1 테이블 배경·버튼 마감 포함) | FT-UI-011 |
| 6-4 | 인게임 디자인 시스템 완성: 아이콘 통일·터치 영역·중복 안내 제거·동작 줄이기·테이블 글자 가독성·레이즈 패널 가림 최소화·무조건 콜 안내 시간 검토·미사용 코드 정리·홈 인원 문구 | FT-UI-012~019·FT-BUG-018 |
| 6-4-1 | 플레이어 패널 디자인·가독성 | FT-UI-022(+FT-UI-016 패널 부분, FT-UI-004 흡수) |
| 6-4-2 | SVG 아이콘 통일 | FT-UI-012 |
| 6-4-3 | 레이즈 패널 개선 | FT-UI-017 |
| 6-4-4 | 액션 버튼 디자인 최종 보정 | FT-UI-023 |
| 6-4-5 | 터치 영역 확대·중복 안내 제거·접근성 | FT-UI-013·014·015·016·018·028(인게임)·030 |
| 6-4-6 | 기존 UI 결함·미사용 코드 정리 | FT-UI-019·FT-UI-025·FT-BUG-018·019·020·021 |
| 6-5 | 전체 화면 디자인 통일(6-4 완료 후, 2026-12-03 순서 확정) | 아래 6-5-1~6-5-6 |
| 6-5-1 | 공통 버튼 디자인 개편 — **완료**(2026-12-03 승인) | FT-UI-031 |
| 6-5-2 | 메인·로비·방 생성·입장·설정 디자인(사용자 승인 시안 기준) | FT-UI-020 |
| 6-5-3 | 인게임 메뉴·공통 모달·채팅·복기·결과·팟 상세 | FT-UI-032 |
| 6-5-4 | 친구·전적·프로필 | FT-UI-033 |
| 6-5-5 | 사운드 설정 간소화(게임 사운드·배경 음악·UI 효과음, 전체 ON/OFF, 설정 창 동작 줄이기) | FT-UI-029 |
| 6-5-6 | 전체 UI 통일 및 최종 회귀 검증 | FT-UI-028 |
| 6-6 | 브랜드 로고·앱 아이콘·PWA 아이콘·디자인 최종 검증 | FT-UI-034 |
| 7 | 안정화 및 실기기 검증(2026-12-03 사용자 순서, 이전 9단계) | FT-TEST-013 |
| 8 | 애니메이션 및 전체 사운드 개선 | FT-ANIM-001~019 |
| (취소) | 프리플랍 GTO·복기 분석·수익화 — 현재 개발 범위 제외(2026-12-03) | FT-FEAT-012 CANCELLED |
| (정리 필요) | 이전 7단계 "WPL 벤치마킹 세로형 UI 리뉴얼"(FT-UI-001~008)은 6-3~6-5에서 대부분 다뤘으나 항목별 대조 전이라 BACKLOG 유지. 6-5-6에서 대조해 닫거나 남김(**확인 필요**) | FT-UI-001~008 |
| 11 | 정식 출시 준비 | FT-FEAT-013 |

### FT-FEAT-008 · 좌측 슬라이드·테이블 착석·승인·초대·대기·칩 증감 순위표
- 우선순위: P2 · 상태: IMPLEMENTED · 담당: Claude Code · 시작 2026-11-27 KST · 브랜치 feature/seat-management / 기준 `a91e6c5`(1단계 커밋)
- 선행: FT-FEAT-007(커밋 `a91e6c5`), 사용자 2단계 착수 지시(2026-11-27)
- 관련 파일: 서버 `apps/server/src/{lobby,rebuy}.ts`, 공통 `packages/shared/src/index.ts`, 웹 `apps/mobile/src/components/{TableSeat,TableSeatMap,BuyInSheet,SideMenu,ApprovalPanel,ProfitBoard,ParticipationBanner}.tsx`(신규)·`PokerTable.tsx`, `apps/mobile/src/services/{participation,profit,tableLayout}.ts`(신규), `apps/mobile/src/screens/{GameScreen,LobbyScreen}.tsx`, `apps/mobile/App.tsx`, 테스트 `apps/server/test/profit.test.ts`(신규)·`lobby.test.ts`, `apps/mobile/test/seat-ux.test.cjs`(신규)·`game-ui.test.cjs`·`card-animation.test.cjs`·`browser/game-e2e-fixture.jsx`, `scripts/test-table-ux-e2e.cjs`(신규)·`test-seat-e2e.cjs`·`test-capacity-e2e.cjs`·`test-game-e2e.cjs`
- 구현 범위: ① 게임 전에도 테이블 표시, 좌석 번호 목록 → 테이블 직접 터치, 물리 좌석 10개 항상 표시(정원과 구분), 게임 중 착석 가능한 빈자리 깜빡임, 좌석 터치 → 바이인 시트(보유 칩 + 선택 추가 칩) → 착석 요청(+리바이 요청), 승인 후 다음 핸드부터, 방장 즉시 ② 왼쪽 슬라이드 메뉴(방 나가기·칩 추가(리바이)·일어서기·초대 링크 공유/코드 복사·칩 증감 순위표·방장 승인 요청), 분산된 일어서기·칩 추가 버튼 제거, 우측 복기 패널 유지 ③ 순위표: 서버 `paidIn`(첫 바이인+반영된 리바이)과 핸드 종료 기준 `net`, 양수/음수/0/집계 불가 구분, 내림차순, 일어서기·재착석·퇴장 후 재입장 유지, 칩 초기화 시 0부터 ④ 방장 메뉴 배지(강제 팝업 없음)·승인 패널, 기존 승인 권한·중복 방지 유지 ⑤ 참여 상태(착석 가능·승인 대기·거절·다음 핸드 대기·관전·일어서기 예약·재접속·좌석 보존/복구) 표시 ⑥ 좌석·메뉴·승인·순위표를 독립 컴포넌트로, 상태 계산은 순수 함수(`services/`)로 분리
- 범위 밖(변경 안 함): 게임 규칙·칩 정산(`hand.ts`), 좌석·리바이 승인 규칙, 3단계 예약 액션·레이즈, 최종 디자인·에셋·애니메이션, Supabase·DB 스키마·배포
- 완료 조건: 위 ①~⑥ 자동 검증 + 실기기 확인(FT-TEST-013)
- 검증 결과(2026-11-27, 상세 [테스트](testing.md#2026-11-27-ft-feat-008-좌석방-관리-ux-2단계)): tsc 3개 0 · 서버 312/312 · 모바일 81/81 (VM Node 22·클라우드 Node 24) · 신규 테이블 UX E2E 38/38 · 좌석 E2E 29/29 · 인원 E2E 26/26 · 4인 E2E 7핸드 16/16(클라우드 Node 24, Chrome headless, loopback). 사용자 PC 작업본 파일 해시가 E2E 실행본과 일치함을 확인
- 기존 테스트 변경(정책·UI 변경 반영): `lobby.test.ts` 공개 필드 목록에 `net`·`paidIn` 추가 1줄 / `game-ui.test.cjs`·`card-animation.test.cjs` 가짜 import 목록에 새 컴포넌트·서비스 추가(assertion 불변) / E2E 3종은 착석·승인·일어서기·칩 추가 조작 경로만 새 UI로(assertion 불변)
- 미검증: 실기기·모바일 브라우저·네이티브(깜빡임 Animated, 메뉴 스크롤·키보드), Windows Node 24 재실행, 실제 서비스 저장본, 배포
- ~~확인 필요: 구 저장본 순수익 "집계 불가" 처리, `SeatPanel`·`RebuyButton` 정리 여부~~ → 2026-11-27 12:30 사용자 결정(승인·정리 지시)
- 변경 이력 2026-11-27 12:30 KST(사용자 보완 지시): ① 착석+바이인 한 번에 요청·방장 한 화면 승인(서버는 착석·리바이 분리 유지, 연결된 리바이는 착석 성공 시에만 지급, 거절·취소·퇴장·승인 실패·고아 시 미지급) ② 칩 초기화 전 순위표 초기화 안내(새 경기 준비·칩 초기화 설정) ③ `SeatPanel`·`RebuyButton` 검증을 `table-seating.test.cjs`로 이전 후 제거 ④ 핸드 중 퇴장·연결 끊김·일어서기·올인 후 끊김 참가자를 핸드 좌석(`handSeats`)에 상태·팟 기여와 함께 핸드 종료까지 표시(규칙 변경 없음) ⑤ UI 문제 6건 FT-UI-008·통합 검증으로 이관. 결정 [decisions.md](decisions.md) "2단계 보완 결정"
- 검증 결과 2(2026-11-27 보완 후, 상세 [테스트](testing.md)): tsc 3개 0 · 서버 323/323(신규 `buyin` 8·`hand-seats` 3) · 모바일 86/86(`seat-panel` 13 → `table-seating` 18) — VM Node 22·클라우드 Node 24 / 인원 E2E 26/26 · 좌석 E2E 29/29 · 테이블 UX E2E 43/43 · 4인 E2E 7핸드 16/16(클라우드 Node 24). 사용자 작업본 파일 해시 = 검증본(인원 E2E 스크립트 끝 줄바꿈만 다름). Windows Node 24는 실행 불가(스크립트 준비, 미실행)
- 추가 변경 파일: 서버 `apps/server/test/{buyin,hand-seats}.test.ts`(신규), 웹 `apps/mobile/src/services/handStatus.ts`(신규)·`services/RoomClient.ts`·`hooks/useRoom.ts`·`components/{RebuyPanel,RoomSettingsEditor}.tsx`, 테스트 `apps/mobile/test/table-seating.test.cjs`(신규)·`rebuy-panel.test.cjs`, 삭제 `apps/mobile/src/components/SeatPanel.tsx`·`apps/mobile/test/seat-panel.test.cjs`
- 관련 커밋: `feat: improve table seating and room management UX`(2026-11-27, 로컬 커밋·push 없음) · 결정 [decisions.md](decisions.md)

### FT-FEAT-009 · 서버 관리 폴드·무조건 콜 사전 예약 (+ 3단계 베팅 UI: FT-UI-006·007 범위 포함)
- 우선순위: P2 · 상태: IMPLEMENTED · 담당: Codex(2026-11-27 최종 보완·검수 인계, 기존 구현 Claude Code) · 시작 2026-11-27 · 브랜치 feature/seat-management / 기준 `08e8ef0`
- 관련 파일: 서버 `apps/server/src/preActions.ts`(신규)·`lobby.ts`, 공통 `packages/shared/src/index.ts`(`preAction` 메시지·`LobbyRoom.preAction`·`PRE_ACTION_INVALID`), 웹 `apps/mobile/src/components/{ActionBar,RaisePanel,RaiseGauge}.tsx`(신규)·`screens/GameScreen.tsx`·`services/{betting,RoomClient}.ts`·`hooks/useRoom.ts`·`App.tsx`, 테스트 `apps/server/test/{pre-action,betting-presets}.test.ts`(신규)·`betting.test.ts`, `apps/mobile/test/betting-ui.test.cjs`(신규)·`game-ui.test.cjs`·`browser/game-e2e-fixture.jsx`, `scripts/test-betting-e2e.cjs`(신규)
- 구현 범위: ① 하단 FOLD·CHECK/CALL·BET/RAISE 상시 표시(핸드 참가자), 내 차례가 아니면 FOLD/CALL 예약·취소(같은 버튼 재탭)·상호 배타·강조, RAISE 예약 불가, 내 차례는 기존 즉시 액션 ② 무조건 콜(실행 시점의 콜 금액, 부족 시 올인 콜, 낼 칩 없으면 체크), 약 2초 비차단 안내 ③ 서버 관리(핸드 ID 연결, 기존 `act` 검증 경로로 1회 실행 후 제거, 폴드·올인·핸드 종료·새 핸드에서 제거, 체크포인트 저장·복구, 끊김 자동 체크/폴드보다 우선, 지연 없음) ④ 서버 합법 액션 기준 CHECK/CALL·BET/RAISE 표시, 불가 액션 비활성 ⑤ 프리셋 2x/3x/4x(프리플랍·상대 베팅 있음)·1/3팟/1/2팟/팟(포스트플랍 무베팅), 합법 범위로 보정(표시=제출) ⑥ 세로 드래그 게이지(하단 최소·상단 최대, 터치·마우스, 스크롤 차단, 드래그는 제출 안 함) ⑦ 직접 입력(Enter 제출, 서버 갱신에 입력 유지, 검증 안내) ⑧ 기존 BB/칩 토글을 레이즈 UI 전체에 반영(내부·통신은 정수 칩)
- 범위 밖(변경 안 함): 게임 규칙(`hand.ts`)·정산·사이드팟·좌석/리바이/순위표/복기 패널, 4단계, 최종 디자인
- 완료 조건: 위 자동 검증 + 실기기(FT-TEST-013)
- 최종 검증(2026-11-27, [테스트](testing.md)): Windows Node 24.19.0: 타입 검사 오류 0, 서버 343/343, 모바일 101/101, 베팅 E2E 30/30, 최대 인원 26/26, 좌석 29/29, 테이블 UX 43/43, 4인 게임 7핸드(결과 순서 16/16).
- 기존 테스트 변경(정책 변경 반영, 조건 유지): `game-ui.test.cjs` 하네스가 새 컴포넌트를 실제 렌더링(함수 컴포넌트 전개), 프리셋 이름 `3 BB` → `3x`(같은 60칩) 1줄 / `betting.test.ts`는 이전 프리셋 공식(팟 레이즈·2.5BB)을 새 정책으로 바꾸며 같은 성질(총액·기존 기여 포함·최대 보정·프리플랍 블라인드와 이전 레이즈 반영·BB 표기·합법 액션 없음) 유지
- 확정 정책: FOLD는 체크 가능해도 폴드. CALL은 추가 레이즈와 무관하게 콜, 부족하면 올인 콜, 낼 금액이 없으면 체크. 유효한 현재 차례 요청은 즉시 실행. 서버가 수락한 예약은 연결 종료·재접속에도 유지하며 핸드 종료 시 초기화한다. 프리셋은 현재 스트리트만 사용, BB/칩 로컬 저장. 지연 요청 street 검사·requestId 중복 방지 추가. 호환성은 decisions.md 최종 기록 참조.
- 관련 커밋: 사용자 승인된 3단계 단일 커밋 feat: add pre-action reservations and improve betting controls (git log로 확인) · 결정 [decisions.md](decisions.md)

### FT-FEAT-010 · 현재 족보·공개 정보 승률·상세 게임 정보
- P2 · IMPLEMENTED(로컬 필수 검증 완료/실기기 이관) · Codex · 2026-11-28 Claude 독립 검토 후 최종 보완. Claude P0 없음/P1 FT-BUG-011 확인→수정. 승인된 보완 범위 미해결 P0/P1 없음
- 구현: 표시 전용 potDisplay/승자 번호 통합, 진행 베팅·확정 반환·POT 일치, 공개 정규화 시드, MessageChannel/호환 대체 양보, 폴드 족보 숨김·완료 승률 종료. 기존 평가기/finish/정산 함수의 보완 전 본문 해시 보존
- 최종 검증: Windows Node 24.19.0, 타입 0, 서버 357/357, 모바일 120/120, 정보 25/25, 베팅 30/30, 인원 26/26, 좌석 29/29, UX 43/43, 4인 7핸드·결과 16/16. 4,000핸드 정산/20,000건 족보 원본 비교 일치. 2/6/10인 Chrome CPU 1/4/6배 성능 검증 완료
- 성능: 일반 환경 2초 내, CPU 제한 일부 프리플랍 초과(게임 진행 지연 없음/이전 결과 미표시). 고속 평가기는 미추가. [전체 성능 표·미검증](testing.md#2026-11-28-ft-feat-010-독립-검토-후-최종-보완-검증)
- 호환성: optional potDisplay 추가, 기존 hand.pot/pots/정산·DB/checkpoint v1 유지. 구 서버는 새 상세 표시 미지원. [결정](decisions.md#2026-11-28--claude-독립-검토-후-ft-feat-010-최종-보완)
- 커밋: 사용자 조건부 승인에 따라 기존 구현+보완 전체를 feat: improve game information and showdown equity 한 커밋에 저장(부모 3a1fc63, 정확한 해시는 git log -1). 미추적 SQL 제외·불변. push/배포/DB/실사용 접근 없음, 5단계 미착수

### FT-FEAT-011 · 5단계 부가 기능 (테이블 채팅·이모티콘·래빗 헌팅·홀 카드 선택 공개·핸드 복기 개선)
- 우선순위: P2 · 상태: **VERIFIED (2026-11-29 5단계 완료)** — 최종 검증은 아래 "5단계 최종 완료" 절. (이전 표기: IMPLEMENTED, Claude 자체 검증 완료 · Codex 독립 리뷰/Windows Node 24/브라우저 E2E 대기 · 실기기 미검증) · 담당: Claude Code(구현·자체 검증), Codex(독립 리뷰·최종 검증) · 시작 2026-11-28 20:29 KST · 브랜치 feature/seat-management / 기준 `8cb9dfa`
- 이름 변경: 기존 "복기 개선·핸드 북마크" → 사용자 5단계 지시(2026-11-28)로 북마크는 구현하지 않고 채팅·이모티콘·래빗 헌팅·카드 공개를 포함. 함께 구현된 FT-SOCIAL-001·003·004·006·007·009·010은 이 항목으로 추적(002 말풍선·005 숨김·008 개인별 숨김은 범위 밖, BACKLOG 유지)
- 관련 파일: 공통 `packages/shared/src/{index,holdem}.ts`, 서버 `apps/server/src/lobby.ts`·`holdem/hand.ts`, 웹 `apps/mobile/src/components/{TableChat,Reactions}.tsx`(신규)·`HandReview.tsx`(재작성)·`PokerTable.tsx`·`TableSeat.tsx`, `services/{social,handReview}.ts`(신규)·`RoomClient.ts`, `hooks/useRevealMotions.ts`(신규)·`useRoom.ts`, `screens/{GameScreen,LobbyScreen}.tsx`, `App.tsx`, 테스트 `apps/server/test/{social,social-client}.test.ts`(신규), `apps/mobile/test/social-ui.test.cjs`(신규)·`{game-ui,card-animation,table-seating}.test.cjs`(가짜 import 목록만)·`browser/game-e2e-fixture.jsx`(App과 같은 연결), `scripts/test-social-e2e.cjs`(신규, 미실행)
- 정책·결정: [decisions.md 5단계](decisions.md#2026-11-28--5단계-ft-feat-011-부가-기능) · 공통 UI/UX 원칙: [decisions.md](decisions.md#공통-uiux-설계-원칙-2026-11-28-사용자-지시-68단계-포함-이후-단계에도-적용)
- 완료 조건: 지시문 9절 필수 검증 전부 + Codex 독립 리뷰 + Windows Node 24·브라우저 E2E + 실기기(FT-TEST-013)
- 완료 조건 변경(2026-11-29 03:03 사용자 결정): 실기기 검증을 포함한 아래 이월 항목은 9단계 통합 검증(FT-TEST-013)에서 수행하고, 5단계는 Windows 최종 검증으로 완료 처리
- 자체 검증(2026-11-28, 사용자 PC Linux VM 테스트 사본, Node 22.23.5, 상세 [testing](testing.md#2026-11-28-ft-feat-011-5단계-자체-검증-claude-code)): tsc 3개 0 · 서버 377/377(기존 357 + 신규 20) · 모바일 126/126(기존 120 + 신규 6). 테스트 사본과 실제 저장본 파일 해시 일치
- 기존 테스트 변경: `game-ui`·`card-animation`·`table-seating`의 가짜 import 목록에 새 모듈 추가만(assertion 불변). E2E fixture는 App.tsx와 같은 social 연결만 추가
- 미검증(Codex 위임): Windows Node 24 전체, Playwright·Chrome E2E(신규 `test-social-e2e.cjs` 포함 기존 E2E 전부), 4인 이상 연속 7핸드·10인+관전자 20인 브라우저, 모바일 뷰포트/키보드. 실기기·실제 키보드·이모지 렌더링은 FT-TEST-013
- 후속 검토(미구현): 핸드 리뷰 구조화 데이터로 스냅샷이 커짐(측정: 리뷰 1개 평균 약 5.0KB → 9.0KB, 10개 기준 브로드캐스트당 수신자별 약 +39KB). 리뷰 요청 시 전송 등 별도 결정 필요
- 관련 커밋: `feat: add table chat, reactions, rabbit hunting and hand review`(로컬, push 없음, 해시는 git log)

### FT-FEAT-012 · 프리플랍 GTO·복기 분석·수익화
- 우선순위: P3 · 상태: BACKLOG · 담당: 미지정 · 선행: FT-TEST-013 및 별도 착수 지시
- 관련 파일/모듈: 분석·수익화 모듈(미정)
- 구현 범위: 로드맵 등록만. 분석 데이터·서비스 방식·과금 정책 확인 후 별도 구현
- 완료 조건·검증 방법: 요구사항 승인·분석 검증·수익화 정책 확인(세부 미정)
- 검증 결과: 미착수 · 관련 커밋: 없음 · 보고서/정책: [결정 기록](decisions.md)

### FT-FEAT-013 · 정식 출시 준비
- 우선순위: P2 · 상태: BACKLOG · 담당: 미지정 · 선행: FT-FEAT-012 및 별도 착수 지시
- 관련 파일/모듈: 릴리스·운영 문서
- 구현 범위: 고정 출시일 없이 안정성·완성도 기준으로 출시 준비, 배포는 별도 승인
- 완료 조건·검증 방법: 잔여 결함·실기기·호환성·백업/복구·릴리스 점검과 사용자 출시 승인
- 검증 결과: 미착수 · 관련 커밋: 없음 · 보고서/정책: [결정 기록](decisions.md)

### FT-UI-009 · 독자 UI 에셋 제작
- 우선순위: P2 · 상태: BACKLOG · 담당: 미지정 · 선행: FT-FEAT-011, FT-UI-002 및 별도 착수 지시
- 관련 파일/모듈: assets/디자인 시스템
- 구현 범위: WPL 그래픽을 복제하지 않는 테이블·카드·칩·프로필·아이콘 에셋 제작, 사용자 초안은 리뉴얼 단계 별도 수령
- 완료 조건·검증 방법: 독자성·가독성·에셋 규격·컴포넌트별 적용·사용자 시안 검토
- 검증 결과: 미착수 · 관련 커밋: 없음 · 보고서/정책: [결정 기록](decisions.md)

---

### FT-BUG-009 · 연속 자동 액션 후 예약 우선순위 누락
- P1 · VERIFIED (격리 자동 회귀 검증) · 담당 Codex · 시작 2026-11-27 · 선행 FT-FEAT-009
- 관련: lobby.ts syncGame/autoActOffline. 자동 액션으로 차례가 넘어온 예약자가 연결 중이면 미실행, 끊겨 있으면 예약 CALL 대신 폴드되는 결함을 로컬 재현.
- 범위/완료 조건: 모든 차례 전환에서 예약 우선 검사, 기존 2초 유예·엔진 검증·칩 보존 유지, 연속 예약·타임아웃·끊김 경합 회귀.
- 검증: pre-action 14/14 포함 서버 343/343. 매 액션 뒤 예약 우선 검사, 오래된 타이머 무시, 기존 hand.act 경로 유지. 위 FT-FEAT-009와 동일 커밋. 실기기 미검증.

### FT-BUG-010 · Windows 좌석 행의 소수 픽셀 겹침
- P2 · VERIFIED (격리 브라우저 검증) · 담당 Codex · 2026-11-27
- 최대 인원 E2E 375px 검사 실패로 발견. 블라인드 좌석 높이 128.59375px > 행 간격 128px. PokerTable.tsx의 FULL_ROW만 134px로 보완.
- 기존 겹침 조건 유지, 최대 인원 E2E 26/26. 테스트 실패 시 좌표·스크린샷 저장 추가. 실기기 미검증. 3단계 단일 커밋에 포함.

## 8. 작업 이력 (최신이 위, 덮어쓰지 않고 추가)

| 일시 (KST) | 작업자 | 내용 | 커밋 |
| --- | --- | --- | --- |
| 2026-12-15 | Claude Code | 9-1 CI 실패 수정: Linux CI에서 테스트 경로 대소문자(`roomClient.ts`→`RoomClient.ts`) 불일치로 모바일 1건 실패, 테스트만 수정(제품 코드 무변경). 9-1 테스트 경로 대소문자 검사 불일치 0, 관련 모바일 46/46. FT-FEAT-016·017 VERIFIED 유지. [7.1](verification/9-1/r5/README.md#71-ci-실패-수정-2026-12-15) | fix(test) 커밋 · origin push |
| 2026-12-15 | Claude Code | 9-1 최종 완료(조건부, 로컬 검증 범위 · 사용자 승인): Codex R5 최종 독립 검증 PASS. FT-FEAT-016 VERIFIED 유지 · FT-FEAT-017 VERIFIED 전환. 서버 826/826 · 모바일 354/354 · Chrome E2E 21/21 · presence 집중 80/80 · 인증·세션 인계 집중 81/81 · R5 서버 5/5·모바일 8/8 · Codex R5 독립 서버 15/15·모바일 11/11 · TypeScript·export·release·diff-check PASS · 4인 게임 E2E R3 PASS 참조. 최종 친구 RPC 스냅숏 이후의 미관측 외부 DB 변경, 서버 단일 처리가 보장되는 중복 응답 경합은 사용자 승인 정책으로 기록. 실제 Supabase RPC·iOS·Android 실기기·설치형 PWA·백그라운드·스크린리더는 10단계 필수. [9-1 최종 마감](verification/9-1/r5/README.md#7-최종-마감-2026-12-15) | 9-1 커밋 · origin push · 배포 없음 |
| 2026-12-14 | Claude Code | 9-1 R5(Codex R4-01, 사용자 승인): 인증 오류로 처리되지 않은 초대 응답의 대기 상태를 서버 `inviteList` 기준으로 해제(오류 후 목록 요청 1회, 진행 중 응답 유지), 대화상자 대기 판정을 연결 상태로 통일, 서버 동기화 요청에도 `inviteList`. FT-FEAT-016 VERIFIED(로컬 범위, 사용자 승인) · FT-FEAT-017 IMPLEMENTED 유지. R5 서버 5/5·모바일 8/8(R4에서 재현 2 FAIL) · 서버 826/826 · 모바일 354/354 · Chrome E2E 21/21 · typecheck · export·release · diff-check 통과. [9-1 R5](verification/9-1/r5/README.md) | 미커밋 |
| 2026-12-14 | Claude Code | 9-1 R4(Codex R3-01·02): 인증 복구 후 조회 실패 시 미초기화 소켓에 빈 전체 상태(전송 성공 시에만 초기화), 인증 복구 시 받은 초대 전체 목록 `inviteList`로 클라이언트 카드 동기화. FT-FEAT-016·017 IMPLEMENTED 유지. R4 서버 10·클라이언트 3(R3에서 10 FAIL) · 서버 821/821 · 모바일 346/346 · Chrome E2E 21/21 · 인증 집중 81/81 · typecheck · export·release · diff-check 통과. [9-1 R4](verification/9-1/r4/README.md) | 미커밋 |
| 2026-12-14 | Claude Code | 9-1 R3(Codex R2-01~03): 초대 생성 조회 대기 중 쌍을 추적해 다른 조회의 삭제 관측 시 무효화, 인증 게이트에 막힌 상태 프레임은 소켓별 미전달로 기록하고 인증 복구 후 새 조회로 전체 상태 복구, 초대 취소는 실제 수신자만. FT-FEAT-016·017 IMPLEMENTED 유지. R3 신규 10(R2에서 9 FAIL → 10 PASS) · 서버 811/811 · 모바일 343/343 · Chrome E2E 21/21 · 게임 E2E · 인증 집중 81/81 · typecheck · export·release · diff-check 통과. [9-1 R3](verification/9-1/r3/README.md) | 미커밋 |
| 2026-12-14 | Claude Code | 9-1 R2(Codex R1-01~04, 사용자 승인 A안): 수락은 방 코드 없이 `joinInvite{inviteId}`로 입장·코드는 `joined`에서 처음 공개, 초대 생성·입장은 요청별 새 친구 조회, 조회 후 `validUntil`·세션·인계 재검사, 새 탭·3초 내 동기화는 새 조회 후에만 상태 제공, 조회 1회당 게시 1회. FT-FEAT-016·017 IMPLEMENTED 유지. R2 경합 14개(R1에서 7 FAIL → 14 PASS) · 서버 801/801 · 모바일 343/343 · Chrome E2E 21/21 · 게임 E2E · typecheck · export·release · diff-check 통과. 신규 SQL 없음. 외부 DB 스냅숏 경계는 승인 정책으로 기록. [9-1 R2](verification/9-1/r2/README.md) | 미커밋 |
| 2026-12-14 | Claude Code | 9-1 R1(Codex C91-01~04, 사용자 승인): 친구 삭제 후 상태 회수(모든 전송을 새 `list_friends` 읽기로 허가·늦은 응답 차단·실패 시 닫힘), 초대 id 결합 입장·입장 후에만 수락 통지, 동시 제한 재확인, 계정+로그인 단위 읽기 공유. FT-FEAT-016·017 IMPLEMENTED 유지. 신규 R1 회귀 18개(수정 전 14 FAIL → 18 PASS) · 서버 787/787 · 모바일 343/343 · Chrome E2E 21/21 · 게임 E2E · typecheck · export·release · diff-check 통과. 신규 SQL 없음. [9-1 R1](verification/9-1/r1/README.md) | 미커밋 |
| 2026-12-14 | Claude Code | 9-1 친구 접속 상태·직접 게임 초대 구현(사용자 지시): FT-FEAT-016·017 IMPLEMENTED. 같은 `/lobby` 엔드포인트의 경량 접속 상태 연결, 서버 판정·상호 친구만(`list_friends` 본인 토큰, 신규 SQL 없음), 초대 TTL 60초·지연 만료(타이머 없음)·1회 처리·수락 시 재확인, 수락은 기존 초대 링크 입장. 서버 766/766 · 모바일 342/342 · Chrome 다계정 E2E 19/19 · 기존 게임 E2E · typecheck · export·release · diff-check 통과. [검증](verification/9-1/README.md) | 미커밋 |
| 2026-12-14 | Claude Code | 8-2 최종 마감: 사용자 승인, Codex R3 최종 독립 검증 PASS. FT-ANIM-001·005~009·013·014 VERIFIED(조건부 · 로컬 범위). 최종 집계 서버 746/746 · 모바일 336/336 · 8-2 Chrome 62/62(2026-12-14 14:27 KST 낮은 부하 재실행, [R3 8절](verification/8-2/r3/README.md#8-낮은-동시-부하-조건에서-8-2-chrome-e2e-재검증)) · 8-1 Chrome 48/48 · 8-1 R1 7/7 · 7-5 Chrome 32/32 · TypeScript·export·release check PASS. 서버·공유 변경은 선택 필드 `pots[].awards`(정산 무변경, 구 서버·구 클라이언트 호환). 이전 Chrome 프레임 지연(59/62·57/62)의 정확한 외부 원인은 미확정. 실기기·실제 청취·Safari/PWA/native·장기 성능(FT-ANIM-016)은 10단계 이관. 배포 없음 | 8-2 마감 커밋 |
| 2026-12-14 | Claude Code | 8-2 R3(Codex 최종 독립 검증 FAIL 결함 C82-F01~03, 사용자 승인): F01 지급 시점에 팟 음원을 시작할 수 없으면 그 팟 큐 생략(늦은 재생·승리음 역전 없음, 비동기 시작 상한 `PAYOUT_LATE_MS` 220 ms, 지급 전용 팟 큐만), F02 서버 정산이 팟별 개인 지급액 `pots[].awards`(선택 필드, 정산 알고리즘 무변경)를 기록하고 클라이언트 칩 그림에 사용 — 구 서버 분할 팟은 `payouts` 합산액(추정 없음), F03 칩 초기화로 잔액에서 빠진 리바이 중복 키·대기 강조 정리. R3 집중 17/17(이전 코드 14 실패) · 서버 신규 3 · probe-r3 이전 3 실패 → 0 · 모바일 336/336 · 서버 746/746 · typecheck(전 워크스페이스) · 8-1 48/48·R1 7/7 · 7-5 32/32 · 게임 E2E · export·릴리스·diff 통과. 8-2 Chrome E2E는 R3 단언 통과, 전체 59/62(환경 부하로 시간 단언 실패, R3 이전 코드 대조 실행도 같은 실패 → 부하 낮은 환경 재실행 필요). FT-ANIM 8-2 항목 IMPLEMENTED 유지 [8-2 R3](verification/8-2/r3/README.md) | 미커밋 |
| 2026-12-14 | Claude Code | 8-2 R2(두 독립 UX 검수 결과 중 사용자 승인 5건 반영, 표시·소리 시점만): UX-M1 팟 효과음을 실제 지급 시작 이벤트에 연결(`waitFor: 'payout'` + `AudioScheduler.release`, 고정 지연 없음, 해제된 팟 큐만 액션음 대기·중단 예외 — 보고), UX-M2 정산 시 모든 좌석 스트리트 베팅 알약 제거, UX82-01 올인 강조를 상태 배지 아래로, UX-R2 연속 올인 스플래시 불투명도 이어받기, UX-R3 지분 문구가 있을 때만 스플래시를 문구 위로. 서버·정산·타이머·에셋·gain 무변경. R2 집중 12/12(이전 코드 0/12) · 모바일 319/319 · typecheck · 8-2 E2E 60/60(이전 빌드 R2 단언 11 실패) · 8-1 48/48·R1 7/7 · 7-5 32/32 · 게임 E2E · export·릴리스·diff 통과 · 서버 743/743 재사용. 지급–소리 Δ −4.2~−0.6 ms(이전 ±400). 404는 E2E 임시 서버의 favicon(제품 무수정). FT-ANIM 8-2 항목 IMPLEMENTED 유지, 청취·실기기는 10단계 이관. [8-2 R2](verification/8-2/r2/README.md) · [결정](verification/8-2/ux-review/DECISION.md) | 미커밋 |
| 2026-12-14 | Claude Code | 8-2 애니메이션 전체 UX 독립 검수(읽기 전용, 제품 코드 무변경): 2·3·6·10인 × PC 1280·390·320 실제 버튼 플레이, 스크린캐스트 연속 프레임·rAF·재생 호출 분석. 필수 2(런아웃 쇼다운 팟 소리가 칩보다 약 390 ms 선행 · 종료 시 상대 베팅 알약 잔존), 개선 권장 4, 취향 3, 워드마크 유지. 지정 경로의 README는 작성자 미확인 기존 검수 문서라 보존하고 하위 폴더에 기록. 제안 모두 승인 대기. [UX 검수](verification/8-2/ux-review/claude/README.md) | 미커밋 |
| 2026-12-14 | Claude Code | 8-2 R1 사용자 플레이 검수 완료 후 ALL IN 글씨만 최종 보완: 전용 SVG 워드마크(굵은 직립 블록 대문자·깎은 모서리, 라벤더·보라 후광 유지, 기존 react-native-svg). 시간·캡슐·위치·좌석 강조·칩·정산·사운드 무변경. 렌더 7/7 · 8-2 16/16 · R1 17/17 · typecheck · 8-2+R1 E2E 38/38. 사람·실기기 미검증. [8-2 R1 §10](verification/8-2/r1/README.md) | 미커밋 |
| 2026-12-14 | Claude Code | 8-2 R1(사용자 실전 피드백 AN82-01~04, 정책·시간 사용자 승인): AN82-01 쇼다운 카드가 화면에 다 보이고 WINNER 후 400 ms에 지급(결과 스냅샷만으로 시작 금지, 폴드 승리는 대기 없음, 핸드당 1회), AN82-02 런아웃 때 서버 확정 미콜 금액은 팟 대신 본인에게 반환(일반 베팅·일부 콜은 8-2도 수집 없음 확인), AN82-03 올인 1,000 ms(150/650/200)·TM Inter Bold 직립·라벤더, AN82-04 베팅 120·수집 150·지급/반환 220 ms. FT-ANIM 8-2 항목 IMPLEMENTED 유지. 모바일 307/307 · R1 집중 17/17(8-2 빌드 10건 실패) · 8-2+R1 E2E 38/38 · 7-5 32/32 · 8-1 R1 7/7 · export·릴리스·diff 통과 · 서버 743/743 재사용. 실기기·사람 확인 미검증. [8-2 R1](verification/8-2/r1/README.md) | 미커밋 |
| 2026-12-13 | Claude Code | 8-2 칩 이동·게임 애니메이션 구현(사용자 지시, 올인 C안): FT-ANIM-001·005·006·007·008·009·013·014 IMPLEMENTED. 서버 스냅샷 diff 추적기(`tableMotion.ts`) + 표시 전용 레이어(`TableMotion.tsx`, pointerEvents none) + 패널 보라·리바이 표시. 베팅 180·수집 220·지급/반환 320·올인 550·리바이 250 ms(실측 일치). 서버·규칙·정산·사운드 스케줄러 무변경, 새 의존성 없음. 모바일 290/290 · typecheck · 신규 E2E 28/28 · 기존 E2E 5종 통과 · export·릴리스 검사·diff 검사 통과 · 서버 743/743 재사용. 실기기·사람 확인·FT-ANIM-016 성능 미검증. [8-2](verification/8-2/README.md) | 미커밋 |
| 2026-12-13 | Claude Code | 8-1 최종 마감: 사용자 승인, Codex R2 최종 독립 검증 PASS. FT-ANIM-017·018·019 VERIFIED(로컬 범위). 최종 모바일 전체 267/267, 서버 743/743(R1 이후 서버 무변경). 실기기 청취·Android 시스템 터치음·iOS/Android seek·OS 백그라운드는 FT-TEST-013 최종 실전 테스트로 이관. [8-1 마감](verification/8-1/README.md#10-최종-마감-2026-12-13) | 8-1 마감 커밋 |
| 2026-12-13 | Claude Code | 8-1 R2(Codex R1 검증 C81-04-R1 P2): 네이티브 플레이어당 미완료 seek 최대 1개 — 진행 중 seek에는 경과 시간과 무관하게 합류, 80 ms는 누름 만료 조건만, 음소거·백그라운드 후에도 seek 추적 유지. 이전 seek가 최신 클릭 위치를 되돌리는 경로 차단. ui-sound 19/19, ui-sound+audio-hook+audio-init 66/66, typecheck·diff --check 통과. 신규 시험 3개 R1 코드에서 실패 확인. 웹·에셋·gain·게임음 무변경, IMPLEMENTED 유지, 실기기 미검증 [8-1 R2](verification/8-1/r2/README.md) | 미커밋 |
| 2026-12-13 | Claude Code | 8-1 R1(Codex 독립 검증 C81-01~04 P2 수정, FT-ANIM-018 게임음 PASS 수용): C81-01 배치 복귀·음소거 해제 후 UI 클릭 꺼짐 → 최신 설정으로 게이트 동기화, C81-02 수동 리버 공개 `clickSound={false}`, C81-03 raw Pressable 14개 `android_disableSound` 추가(26/26), C81-04 네이티브 seek 완료 후 최신 클릭만 재생(80 ms 유효, 웹은 동기 유지). 클릭 A 에셋·gain 0.25·게임음 무변경. 모바일 264/264, 신규 R1 E2E 7/7, 8-1 E2E 48/48, typecheck·export·release·diff --check 통과, 서버 무변경(743/743 재사용). IMPLEMENTED 유지, 실기기 미검증 [8-1 R1](verification/8-1/r1/README.md) | 미커밋 |
| 2026-12-13 | Claude Code | 8-1 사운드 최종 개선(사용자 A안): FT-ANIM-017 버튼 클릭음(자체 생성 `ui-click.wav`, 공통 버튼 + 개별 Pressable, 실제 액션·카드 공개 제외), FT-ANIM-018 효과음 점검(S81-01 복원 후 5초 경고 누락 수정, 레인 정책 무변경), FT-ANIM-019 UI 효과음 설정 연결·**배경 음악 개발 취소·항목 제거**. 세 항목 IMPLEMENTED. typecheck 0, 서버 743/743, 모바일 257/257, 신규 사운드 E2E 48/48, 기존 E2E 9종 회귀·웹 export·릴리스 검사 통과. 실제 청취·실기기 미검증 | 미커밋 |
| 2026-12-13 | Claude Code | 7-5 최종 마감: 사용자 최종 승인, Codex 7-5 독립 검증 + R1 PASS(C75-01 해결). FT-BUG-037·038·039, FT-TEST-020, FT-FEAT-015, FT-UI-036, FT-ANIM-020 VERIFIED(037·039·FEAT-015·ANIM-020은 조건부). 실기기 항목은 최종 실전 테스트로 이관. 제품 코드·테스트 추가 수정 없음, 기존 결과 재사용(서버 742/742 · 모바일 241/241). 배포 없음 | 7-5 마감 커밋 |
| 2026-12-13 | Claude Code | 7-5 R1 추가 보완: 베팅 상태로 거절된 유효 예약 요청은 기존 fold/check/callAny 예약도 제거, 낼 칩이 생겨 거절된 check는 오류 없이 표시만 해제(PLAY-02 확정). 무효·지난·중복 요청은 예약 불변. c75-01 12/12 · compat 7/7 · 서버 742/742 · 모바일 241/241 · play-7-5 E2E 32/32 · 웹 빌드 통과. FT-BUG-038 IMPLEMENTED 유지. [R1 9절](verification/7-5/r1/README.md#9-추가-보완-2026-12-13-사용자-승인-후-요청) | 미커밋 |
| 2026-12-13 | Claude Code | 7-5 R1 C75-01(P1) 수정: 명시적 무조건 콜 `callAny`·`callAnyReservation`, 레거시 `call`은 체크 전용(낼 칩 있으면 거절), 저장 `call`은 체크 변환 또는 제거. 신규 `c75-01-reservation` 8/8 · 4조합 `compat-matrix` 7/7 · PLAY-05 다음 핸드 정시 1회 확인 · 서버 738/738 · 모바일 241/241 · E2E 3종 통과. FT-BUG-038 IMPLEMENTED 유지. [R1](verification/7-5/r1/README.md) | 미커밋 |
| 2026-12-13 | Claude Code | 7-5 실전 플레이 피드백 PLAY-01~07 구현·검증: FT-BUG-037·038·039, FT-TEST-020, FT-FEAT-015, FT-UI-036, FT-ANIM-020 등록·IMPLEMENTED. 서버 729/729 · 모바일 240/240 · typecheck · 신규 실제 Chrome E2E 32/32 · 기존 E2E 9종 통과 · export·release·Pages 검사 · 독립 승률 28/28. [검증](verification/7-5/README.md) | 미커밋 |
| 2026-12-11 | Claude Code | 7-3-7 + 7-4 통합 안정성 검증(검증 전용, 제품 무변경, 기준 `ffd6769` CI 두 개 success 확인): 6인 12분·10인+6인+관전 4(20연결·2방) 150분 soak 199핸드·재시작 6장면·deep 8/8·백업 복원·자정 3/3·회귀 서버 719/719·모바일 235/235. 칩 무결성 위반 0, 신규 P0/P1 없음. FT-BUG-036(P2) 등록, FT-OPS-014·FT-TEST-015 IMPLEMENTED, FT-TEST-018 로컬 결과 기록. 판정 CONDITIONAL PASS 제안(사용자 판정 대기). [검증 자료](verification/7-3-7-to-4/README.md) | 미커밋 |
| 2026-12-11 | Claude Code | 7-3 CI 실패 수정(테스트 전용): `3b53b23` Check project에서 `auth-client-recovery` 4004 테스트 경합(5ms polling이 짧은 끊김을 놓치고, 기존 30 한도의 1008이 대신 통과시키던 구조) → snapshot 이력 검증, 종료 코드 [4004]·재연결 1회 단언. 20/20(현재·구 한도), 인증 146/146, tsc. 제품 코드 무변경, VERIFIED 유지. [검증 자료 27절](verification/7-3-3-to-6/README.md#27-ci-실패-수정-2026-12-11-테스트-전용) | 이번 커밋 |
| 2026-12-11 | Claude Code | 7-3-3~7-3-6 마감: Codex R1 CONDITIONAL PASS 수용, 40개 manifest 일치 확인, FT-FEAT-014 위임 중 checkpoint 저장 실패 회귀 추가(제품 코드 무변경 통과). FT-BUG-034·032·FEAT-014·UI-035·BUG-035 VERIFIED(로컬 범위). 7-3-3 완료, 7-3-4 조사 완료·변경 불필요, 7-3-5 완료(자동 승계 유지 + 수동 위임), 7-3-6 완료 | 이번 커밋 |
| 2026-12-10 | Claude Code | 7-3 최종 보완: 수동 방장 위임 미구현 확인 → FT-FEAT-014 등록·IMPLEMENTED(서버 `transferHost`·메뉴 대상 선택·확인, 핸드·요청 무영향, 재시작 유지), FT-UI-035 "방장 · " 제거(사용자 승인)·관전 중 방장 상단 표시, FT-BUG-035 IMPLEMENTED(별도 상태 문구 → 패널 상태 줄). 서버 718/718·모바일 235/235·typecheck·web export·release·checkPages·diff --check, Playwright 35/35. VERIFIED 없음 | 미커밋 |
| 2026-12-10 | Claude Code | 7-3-3~7-3-6 통합 구현(승인 범위): FT-BUG-034 등록·IMPLEMENTED(IP당 60·요청 60/10초·정상 heartbeat 6개/창 제외·폭주 보호), FT-BUG-032 IMPLEMENTED(`redactSecrets`·`stackFrames`, room_error 2곳·오디오 1곳), 7-3-4 조사·변경 없음, 7-3-5 정책 A 유지, FT-UI-035 방장 왕관 등록·IMPLEMENTED(중복 "방장 · " 문구 보고), FT-BUG-035 관찰 등록. 서버 713/713·모바일 231/231·typecheck·web export·release·checkPages·diff --check 통과. VERIFIED 없음 | 미커밋 |
| 2026-12-10 | Claude Code | 7-3-1 FT-BUG-033 최종 마감: Codex 3차 독립 검증 CONDITIONAL PASS(P1-01·P1-02·P2-01 해결, 2차 원본 2/2·독립 경계 3/3·Codex 집중 104/104·실제 Chrome 2/2·29파일 및 원본 1,406파일 SHA-256 일치·신규 P0/P1 없음) 사용자 수용 → FT-BUG-033 VERIFIED · 7-3-1 완료 · 7-3-2 착수 대기. 검증 자료 `verification/7-3-1/codex-r3/` 보존. 3차 검증 이후 제품·테스트 코드 무변경 확인(전체 로컬 테스트 재실행 없음) | `fix: preserve seats and recover safely after authentication failure` |
| 2026-12-10 | Claude Code | 7-3-1 FT-BUG-033 Codex 2차 FAIL 보완(R2): P1-01 계정별 인계 기록을 멤버 수명과 분리(대기 중 확인이 있는 동안만 유지, 확인 종료 시 정리), P1-02 인증 복구 회차를 서버 joined·명시적 종료까지 유지(회차당 갱신 1회). 서버 675/675·모바일 225/225·실제 Chrome 2/2·결함 주입 2/2 검출. IMPLEMENTED 유지 · 2차 FAIL 보완 완료 및 Codex 3차 독립 검증 대기 | 미커밋 |
| 2026-12-10 | Claude Code | 7-3-1 FT-BUG-033 Codex 1차 FAIL 보완(R1): P1-01 서버 인계 순서 검사, P1-02 갱신 중 재시도·나가기 복구 재사용, P2-01 UUID·HTTP 200 검사, 수동 수신 위험 정정. 서버 635·모바일 225·실제 Chrome 4/4. IMPLEMENTED 유지 · 1차 FAIL 보완 완료 및 Codex 2차 독립 검증 대기 | 미커밋 |
| 2026-12-10 | Claude Code | 7-3-1 FT-BUG-033(P0) 등록·구현(IMPLEMENTED): 인증 결과 4분류, 무효·세션 종료 4004 + 3분 보호(remove 없음), 판단 불가 연결 유지, 클라이언트 1회 재인증, 경쟁 A–G·데이터 차단·구형 클라이언트 검증. 서버 612·모바일 225·재검증 27/27·App 2/2. 7-3-1 구현 완료 및 Codex 독립 검증 대기 | 미커밋 |
| 2026-12-10 | Claude Code | 7-2-6·7-2 전체 마감: 사용자 CONDITIONAL PASS 승인으로 FT-TEST-019 VERIFIED(조사·검증 완료·제품 무변경), 잔존 조건·후속 인계(7-3·7-4·7-5·8단계) 기록, 서버 CPU 차이를 FT-TEST-018에 연결, decisions 기록. 커밋 `docs: complete cumulative performance verification` | 본 커밋 |
| 2026-12-10 | Claude Code | 7-2-6 FT-TEST-019 등록·누적 성능 및 최종 회귀 검증(측정 전용, 제품 무변경): Before `1ea3831`/After `c17f5e9` 격리 사본(shared 해석 확인), 클라이언트·서버·로그 ABBA, 상호 회귀·수명 주기·장애 복구, 판정 제안 CONDITIONAL PASS | 본 커밋 |
| 2026-12-10 | Claude Code | 7-2-5 마감: 사용자 A안 승인으로 FT-TEST-016 VERIFIED(조사 완료·제품 무변경·최적화 미적용), 재평가 조건 확정(FT-TEST-018 연결), 메시지 상한 관찰을 7-3 R71-06 검토 자료로 기록, decisions 기록. 커밋 `docs: complete settlement performance assessment` | 본 커밋 |
| 2026-12-10 | Claude Code | 7-2-5 FT-TEST-016 상태 복제·정산 저장 비용 조사(측정 전용, 제품 무변경): 정산 호출 경로·두 DB 순서·멱등 경계 정리, 측정 도구(작업 1건 배타 구간 분해), 5장면 × 2표본·정산 320건, BigInt 마이크로벤치마크, 후보 7개 비교, 권고 A안 | 본 커밋 |
| 2026-12-09 | Claude Code | 7-2-4 마감: 사용자 A안 승인으로 FT-TEST-017 VERIFIED(제품 무변경, R71-08 보류), FT-TEST-018(7-4 재평가 조건) 등록, FT-TEST-014에 구버전 복기 payload 연결, 결정 기록. 7-2-5 승인 대기 | `docs: complete checkpoint and broadcast performance assessment` |
| 2026-12-09 | Claude Code | 7-2-4 FT-TEST-017 checkpoint·브로드캐스트 병목 조사(측정 전용, 제품 무변경): 호출 경로·이벤트별 호출표(census), FT-BUG-027 제약 분석, 실제 SQLite·WebSocket 17장면 측정(주요 12장면×2표본, 대조군 5, analysis 6), 후보 10개 비교, 권고 A안(조건부). FT-TEST-016 관측 자료 기록. 최적화 결정 대기 | 위 마감 커밋에 포함 |
| 2026-12-09 | Claude Code | 7-2-3 CI 기록: GitHub Actions(`d518e03`): Check project PASS(run 48296773992 — TypeScript·서버 561/561·모바일 225/225·Expo export(dist·dist-web)·Pages 릴리스 검증) · Verify server image PASS(run 48296774276). 실제 배포 미발생(Railway 운영·테스트 저장소 트리거 0·마지막 배포 변화 없음(운영 2026-11-23 `e230511`), Cloudflare Pages는 `d518e03` Preview 기록 Idle·빌드 미실행, Production `deploy/web-staging` `e230511` 유지) | docs: record 7-2-3 CI verification |
| 2026-12-09 | Claude Code | 7-2-3 마감: FT-BUG-031 VERIFIED(사용자 최종 승인 · Codex 최종 CONDITIONAL PASS, R2-01·02 PASS · 잔존 조건 승인). R71-12 진단 로그 최적화 완료. 최종 정책 기록(decisions), README `untracked` 설명 정정, Codex 3라운드 자료 `docs/verification/7-2-3/codex/` 보존, 실기기·7-3 후속 [실기기 체크리스트 11절](seat-playtest-checklist.md#11-연결-장애-진단-로그-7-2-3-후속-실) 등록. 마감 단계 로컬 재실행 없음(Codex 최종 이후 파일 해시 1,120개 변경 0 확인) | `d518e03` |
| 2026-12-09 | Claude Code | 7-2-3 R723-R2 C02 재보완(FT-BUG-031 IMPLEMENTED 유지, Codex 2차 FAIL 후): R2-01 16칸 원인표 → 유한 원인 분류 고정 비트셋(1,052비트·포화 없음, `untracked` 폐지), R2-02 오래된 소켓 줄은 현재 장애 집계 불변. C03 계정 변경 근거 문서 정정(null 마스킹), C04 FT-BUG-032 BACKLOG 유지. lifecycle 33/33·서버 561/561·모바일 225/225·결함 R2 4/4+5/5+12/12·Codex probe 9/9(+1 건너뜀)·실제 App 장애 수명·6인 진행 0줄 | 미커밋 |
| 2026-12-09 | Claude Code | 7-2-3 R723-C 보완(FT-BUG-031 IMPLEMENTED 유지): C01 장애 최종 종료 경로 전부에서 요약 1회·즉시 초기화·outcome 구분, C02 새 원인·심각도 즉시 기록(장애당 고정 16칸), C03 revision 불변성 확인·테스트(제품 무변경), C04 → FT-BUG-032 등록. 신규 테스트 27·서버 555/555·모바일 225/225·결함 6/6+12/12·실제 App 장애 수명 | 미커밋 |
| 2026-12-09 | Claude Code | 7-2-3 FT-BUG-031 구현(IMPLEMENTED): 진단 로그 수준 정책(debug 기본 꺼짐, 서버 `DEBUG_LOG`·앱 `EXPO_PUBLIC_DEBUG_LOG`/localStorage), 서버 `ws_*` 요청·heartbeat 7종과 클라이언트 heartbeat·전송·오디오 trace debug화, 1초 이상 지연·이상 종료 warn, 장애 재시도 집계(`client_retry_summary`), `client_board_restore` 반복 억제. 서버 528/528·모바일 225/225·E2E 4종·export·결함 12/12. 서버 줄 97~99% 감소, CPU 차이 없음 | 미커밋 |
| 2026-12-09 | Claude Code | 7-2-2 CI 기록: GitHub Actions(`79249e0`): Check project PASS(run 48195322229 — TypeScript·서버 514/514·모바일 225/225·Expo export(dist·dist-web)·Pages 릴리스 검증) · Verify server image PASS(run 48195323115). 실제 배포 미발생(Railway 운영·테스트 저장소 트리거 0·마지막 배포 변화 없음, Cloudflare Pages는 Preview 기록 Idle·빌드 미실행, Production `deploy/web-staging` `e230511` 유지). 문서만 변경 | 커밋 `docs: record 7-2-2 CI verification` |
| 2026-12-09 | Claude Code | 7-2-2 마감: 사용자 최종 승인으로 FT-BUG-030 VERIFIED(Codex 최종 CONDITIONAL PASS·R722-R2-01 PASS, 잔존 위험 승인). R722-01·03 PASS, R722-02 사전 준비 개선·잔존 위험 승인, 정상 테스트 2개 복원, FT-BUG-029 회귀 없음. 실기기 후속 [체크리스트 10절](seat-playtest-checklist.md#10-효과음오디오-7-2-2-후속-실) 등록(미실행). Codex 3라운드 자료 [보존본](verification/7-2-2/README.md#codex-독립-검증-자료-codex) 추가. 제품 코드 추가 수정 없음. 7-2-3 착수 대기 | 커밋 `perf: defer audio initialization and suspend idle scheduler`(feature/seat-management push, 배포 없음) |
| 2026-12-08 | Claude Code | 7-2-2 R722-R2-01 보완(IMPLEMENTED 유지): 입장 실패·취소 시 분할 준비 중단(`useGameAudio.ts` `entering`·요청 번호, `App.tsx` 인자), 정상 hook 검사 2개 복원·실패/취소 검사 교체(`audio-init` 27), 실제 App 검사 `app-entry-r2.cjs`. TypeScript·모바일 225·결함 23/23 | 미커밋 |
| 2026-12-08 | Claude Code | 7-2-2 R722-01~03 보완(IMPLEMENTED 유지): 생성 실패 격리·back-off(`audioPlayers.ts`·`audioScheduler.ts`), 입장 요청 시 단계 준비·첫 핸드 우선 순서(`useGameAudio.ts`·`App.tsx`), 측정 도구 `--audio-fail`·`--audio-delay-ms`, `audio-init` 21(신규 7). TypeScript·모바일 219·export·game E2E·결함 19/19 | 미커밋 |
| 2026-12-08 | Claude Code | 7-2-2 FT-BUG-030 IMPLEMENTED: 오디오 플레이어 지연 생성(방 첫 입장 시 준비·재입장 재사용·계정 변경/unmount 해제, `audioPlayers.ts` 신규)·16ms tick 유휴 정지(`audioScheduler.ts` 선택적 TickTimer)·`useGameAudio`·`App.tsx` 인자 추가, 측정 도구 `--audio` 모드, 신규 회귀 `audio-init.test.cjs` 16. TypeScript·모바일 214·서버 514·export·E2E 5종·결함 8/8 | 미커밋 |
| 2026-12-08 | Claude Code | 7-2-1 마감: 사용자 최종 승인으로 FT-BUG-029 VERIFIED(Codex 독립 검증 PASS: 관련 72/72·독립 8/8·TypeScript·Expo web export·ABBA 5장면 재측정). R656-03·R71-04 렌더링 부분 완료. Claude·Codex 측정 구분 기록(testing.md 7-2-1 최종 요약). 제품 코드 추가 수정 없음. 다음 7-2-2 오디오 초기화는 지시 대기 | 커밋 `perf: reduce unnecessary client rendering and clock updates`(feature/seat-management push, 배포 없음) |
| 2026-12-08 | Claude Code | 7-2-1 FT-BUG-029 IMPLEMENTED: App 루트·게임 화면 시간 갱신 리렌더링 축소(`useGameAudio`·`cardPresentation`·`GameScreen`, 신규 `useDisplayClock`·`render-clock.test.cjs`·측정 스크립트). 로컬 측정: 홈 등 정적 화면 루트 렌더 분당 486→0·CPU 약 -92%, 정적 게임 GameScreen 분당 300→60, 진행 게임 루트 렌더 약 -45~55%. typecheck·모바일 198·서버 514·E2E(testing.md). Codex 검증·사용자 승인 전, 실기기 미측정 | 2026-12-08 마감 커밋에 포함 |
| 2026-12-08 | Claude Code | FT-OPS-013 VERIFIED: GitHub Actions `feature/seat-management` 025a047 push: Check project 47963449971 · Verify server image 47963449957 모두 success. Cloudflare Preview 기록은 Idle(404, 실제 배포 아님), Railway 운영·테스트 마지막 배포 11-23·11-25 그대로 | 후속 문서 커밋 |
| 2026-12-08 | Claude Code | 7-1 후속 마감: 사용자 승인(Codex F71 최종 재검증 PASS). FT-BUG-017·FT-BUG-028 VERIFIED, FT-TEST-013 체크리스트 작성 VERIFIED(실기기 미실행), FT-OPS-013 LOCAL PASS(Actions 확인 대기). 심층 검사기 편입 완료, 검증 자료 `docs/verification/7-1-followup/`, README 정원 소개 갱신 | 커밋 `test: stabilize regression checks and enable feature branch CI` |
| 2026-12-08 | Claude Code | Codex 7-1 후속 검증 보완 F71-01~03: 하트비트 close 대기 4초 제한, PWA 체크리스트 정원 정책 일치(미실행 유지), 재시작 검사 제한 타이머 해제·실패 경로 정리 순서(서버 종료 후 폴더 삭제). 제품 코드 변경 없음, VERIFIED 변경 없음 | 미커밋 |
| 2026-12-08 | Claude Code | 7-1 후속 CI·테스트 환경 정비: FT-BUG-017(구조적 카드 위치 검사)·FT-BUG-028(이벤트 기반 하트비트 검사, 정상 pong 검사 추가)·FT-OPS-013(CI `feature/**`) IMPLEMENTED, FT-TEST-013 체크리스트 단계 구분(미실행). 검증 도구 편입: 엔진 오라클·실제 프로세스 재시작(`test/deep/`, 수동), focused-r4 고유 사례 6개(`settlement-commit`), 저장 형식 고정(`storage-format` 3개). 제품 코드 변경 없음 | 미커밋 |
| 2026-12-08 | Claude Code | 7-1-1 마감: 사용자 최종 승인으로 FT-BUG-027 VERIFIED. Codex 4차 집중 검증 PASS 기록, 검증 자료 보존본 `docs/verification/7-1-1/`(보고서 4·재현 스크립트·소형 결과, 사용자 이름 마스킹), 7-1 후속 항목 등록(FT-BUG-028·FT-OPS-013·FT-OPS-014·FT-TEST-015·FT-TEST-016) | 커밋 `fix: ensure chip settlement integrity and room fault isolation` |
| 2026-12-08 | Claude Code | 7-1-1 3차 보완(Codex R711-R3-01): `recordResult`가 일일 결과를 복사본(`dailyWith`)에서 계산하고 전적 기록 후 `room.daily`·`scoredHandId`를 함께 확정, `roomFailed`는 저장·통지만(정산 재진입 제거), 재접속 시 미반영 결과를 `roomOperation('settlement')`로 먼저 반영. 확정 시점·스키마·체크포인트 형식 불변. `settlement-commit`에 R3 회귀 8개 추가(28) | 2026-12-08 마감 커밋에 포함 |
| 2026-12-07 | Claude Code | 7-1-1 2차 재수정(Codex R711-R2-01~04): 정산 확정 = 정산 핸드 체크포인트 저장, 전적 DB·일일 결과는 확정 후 같은 핸드에서 계산해 기록(체크포인트의 `scoredHandId`로 미반영 판단, 재시작 시 멱등 재반영), `FriendStatsStore.record` 같은 결과 재처리 허용·다른 결과 `STATS_CONFLICT`(방 정지), 정지 방은 마지막 저장 상태 보존·퇴장/연결 종료/만료/다른 방 입장에서 변경 없음, `atomic` 준비·복원 실패 처리, 부분 합 그룹 내림 나눗셈. DB 스키마·체크포인트 버전 불변. 신규 `settlement-commit`(실제 SQLite 파일·자식 프로세스 종료 포함 20)·`quarantine-leave` 4, 기존 테스트 기대값 2건 조정(이유는 testing.md). FT-TEST-014 등록 | 2026-12-08 마감 커밋에 포함 |
| 2026-12-07 | Claude Code | 7-1-1 재수정(Codex 독립 검증 R711-01~03): 엔진 상태 변경 연산 원자화·`finish()` 계산 후 반영, 방 연산 장애 A(복구 가능)/B(방 정지·직전 상태 보존)/C(onFatal) 분류, 누적 지급 한도에 보류 지급 포함, 일일·평생 전적 BigInt 집계(SQLite 1,000행 부분 합)·범위 밖 `netChipsText` 전송·모바일 정확 표시. 칩 정책·한도·DB 스키마 불변. 신규 `settlement-faults`·`stats-precision`·`chip-text` 테스트, 서버 467·모바일 190·E2E 통과, Codex 재현 3건 해소([testing.md](testing.md#7-1-1-재수정-codex-독립-검증-r711-0103-2026-12-07)) | 2026-12-08 마감 커밋에 포함 |
| 2026-12-07 | Claude Code | 7-1-1 추가 정책(사용자 승인): 시작 칩 최대 1,000,000. 공통 `MIN_STARTING_CHIPS`·`MAX_STARTING_CHIPS`로 서버(`validRoomSettings`)·클라이언트(`settingsFieldError`, 입력 7자리, 안내 문구)·`SETTINGS_HELP` 통일. 기본값·리바이 미설정 정책·`MAX_TABLE_CHIPS`·`MAX_PAID_IN_CHIPS`·`MAX_REBUY_CHIPS` 불변. 경계 999,999/1,000,000/1,000,001 서버·클라이언트·브라우저 검사, 10인 각 1,000,000 일반·전원 올인 판 검사 추가. `invite.test.ts`의 100,001 거부 기대값을 새 정책(허용)으로 바꾸고 1,000,001 거부 추가 | 2026-12-08 마감 커밋에 포함 |
| 2026-12-07 | Claude Code | 7-1-1 P0 긴급 안정화 FT-BUG-027(R71-01): 핸드 생성 한도 1,000,000 → 테이블 칩 한도 `MAX_TABLE_CHIPS`(100,000,000,000, 공통 상수)로 확대, 새 칩 유입(입장 시작 칩·리바이 요청·승인·방장 지급)만 한도 전 거부(`apps/server/src/chips.ts`), 누적 지급 한도 `MAX_PAID_IN_CHIPS`. 다음 판 시작을 상태 변경 전 핸드 생성으로 원자화, 모든 방 타이머(다음 판·턴·끊김 유예·좌석 유지·멤버십 만료·재시작 복구)와 연결 종료 동기화를 방 단위로 격리(`room_error` 로그·사유별 안내·같은 상태 재시도 중단·상태 변화 시 복구). 저장 실패 onFatal 유지. 신규 `chip-limits.test.ts` 12개. 서버 440·모바일 186·E2E 5종 통과 | 2026-12-08 마감 커밋에 포함 |
| 2026-12-06 | Claude Code | 6-5-6 최종 마감: `test-p2-browser` 친구 비교 단계를 6-5-4 대상 슬롯 흐름으로 갱신(데이터·동일 닉네임 구분 검증 유지), Windows 6개 폭 재실행 — 5개 폭 통과, 844×390만 FT-BUG-024(내 홀 카드 y 409). 진단으로 FT-BUG-020 겹침 0 확인. FT-UI-028·FT-BUG-020·FT-UI-025 VERIFIED, FT-BUG-025·026(접근성) 7단계 등록 | 6-5-6 로컬 커밋 |
| 2026-12-06 | Claude Code | 6-5-6 v2 Windows Node 24 재검증: typecheck·모바일 183·서버 428·웹 빌드·정적 검사·카드칩 126장 0·레이즈 93·무광 85·정원 E2E 27(옛 진입 경로 수정)·패널 게임·프리뷰 88 통과, p2-browser는 6-5-4 이후 노후한 친구 비교 단계로 실패(기존). FT-UI-001 대체 완료 처리. 레이즈 패널 하단 고정 확정 | 미커밋(사용자 승인 대기) |
| 2026-12-06 | Claude Code | 6-5-6 FT-UI-028 구현(독립 검토 R656 반영, 2026-12-06 수정판 v2: 레이즈 패널 상단 이동 제거·기존 하단 배치 유지(사용자 결정)): 선택 링과 포커스 분리, 리버 째기 D안, 기본 버튼 면을 승인 Matte로(속성 누락 시 6-5-1 면 차단), 선택색·보조 글자·primary 토큰 통합, 일반 화면 `font()`, 녹색 잔존 정리, 래빗 SVG·44px, 모달 동작 줄이기, 문구 정리, 미사용 코드 정리, `short` 베팅 검사 오탐 수정, 무광 전수 검사 `test-matte-sweep` 신규. FT-UI-001~008 대조. 결과는 testing.md 6-5-6 절 | 미커밋(사용자 승인 대기) |
| 2026-12-02 | Claude Code | 6-4 마무리: FT-BUG-024 출시 후 이관(가로 스크롤 접근 검사 추가), RaisePanel·CardArtwork 삭제와 검증 이관, 카드 공개 프리뷰를 게임 뒤집기 구현으로 통합, 레이즈 게이지 장애물 계산을 그려진 팟 기준으로. 6-4 완료(로컬 검증). 남은 일 분류는 9절 | 로컬 커밋(이 기록과 함께) |
| 2026-12-03 | Claude Code | 6-5-1 최종 승인·미사용 버튼 코드 정리·Codex 인계: FT-UI-031 VERIFIED(로컬), FT-UI-028 BACKLOG(6-5-6), FT-FEAT-012 CANCELLED, FT-OPS-003 VERIFIED(백업 push 확인), FT-UI-032·033·034·FT-OPS-012 등록, 로드맵·9절을 새 순서로 | 로컬 커밋 `refactor: unify button design and prepare Codex handoff` |
| 2026-12-02 | Claude Code | 6-5-1 공통 버튼 디자인 개편(FT-UI-031 등록·구현): 모든 버튼 계열을 한 면(`FaceSvg`/`ButtonFace`, 반경 5·1px 골드 테두리)으로 통일, 일반 기능 딥그린·위험 루비, 로비 헤더·메뉴를 금속 아이콘 버튼으로. 신규 `scripts/test-unified-buttons.cjs`(HEAD 대비 좌표 0 차이). 결과는 testing.md 6-5-1 절. PC 재부팅 후 상태 확인·남은 검사 재실행 | 미커밋 |
| 2026-12-02 | Claude Code | 6-4-6 인게임 최종 안정화: 승리 막대 카드 폭 100%(FT-UI-030), 리본 턴 문구·메뉴 참여 상태·칩 소진 이중 안내·승리 카드 5장 버튼 정리(팟 상세로 통합), 무조건 콜 최초 1회 5초(FT-UI-018), 베팅 배치 내 영역 분할·짧은 금액(FT-UI-025·FT-BUG-021), 좌석 터치 2px 안쪽, 공개 미니 카드 간격(FT-BUG-020), CHECK 줄바꿈(FT-BUG-019), 홈 2~10명(FT-BUG-018), 가독성 단계(FT-UI-016), 미사용 코드 정리(FT-UI-019), 표시용 족보 계산 보호. FT-BUG-024 등록. 결과는 testing.md 6-4-6 절 | 미커밋 |
| 2026-12-02 | Claude Code | 6-4-5(FT-UI-013·014·015·016·018·028·030): 칩 승인 영역 통합(칩 추가 패널 승인 줄 제거), 초대 제목 아이콘 제거, 공통 버튼 누를 때 이동 0(`pressedShift` 0, 금속 버튼 포함), 인게임 글자 버튼 `TableButton`(주요·일반·위험 보석), '★ … 승리' 제거(스크린리더 줄 유지), 승자 패널 샴페인 후광·승리 족보 5장 강조(서버 변경 없음), 동작 줄이기(빈자리 깜빡임·인게임 모달), 팟 상세·승리 카드 5장 보기 터치 44px, 좌석 상태 글자 10px, 무조건 콜 안내 개선안 보고. 결과는 testing.md 2026-12-02 6-4-5 절 | `71c8ed8` |
| 2026-12-02 | Claude Code | FT-UI-027(6-4-4 마무리): '내 패 모두에게 공개' 버튼·'모두에게 공개된 패' 문구·클라이언트 진입 경로 제거, 서버 `revealCards`를 두 장 자발 공개로 처리(숨김 가능, 구 체크포인트는 고정 유지), 쇼다운 패배자 공개·숨기기, 인게임 좌측 메뉴(보이는 높이 44→36, 아이콘 22→18, 같은 묶음 간격 8→10, 누를 때 이동 0), 승인·거절 `ApprovalButtons`(샴페인·어두운 루비, 처리 중 잠금). 중복 점검 원칙 등록(AGENTS·decisions·체크리스트 1.4), FT-UI-028·029·FT-ANIM-019 등록. 결과는 testing.md 2026-12-02 절 | `38bfe45` (6-4-3·6-4-4 묶음, 사용자 승인) |
| 2026-12-01 | Claude Code | FT-UI-026 완성(사용자 승인 서버 변경): 서버 `visible`(테이블)·`shown`(복기 이력) 분리, 새 메시지 `setShownCards`(1~2장 = 한 이벤트, 중복 무변경, 초당 12회, `cardVisibility` 표시), 쇼다운·올인 카드 숨김 불가. 클라이언트: 예약 카드 정산 시 한 이벤트, 이후 터치로 숨기기·재공개, 상대 화면 앞면↔뒷면 뒤집기. `cardShow` 400ms 묶음 제거, 전용 `flip` 레인(재생 중이면 멈추고 처음부터). 승리 카드 강조 회귀 없음 확인. FT-ANIM-018(8단계 전체 사운드 점검) 등록. 타입 0, 서버 426/426(신규 9), 모바일 168/168, social E2E 65/65, game·betting 31·capacity 26·table-ux 43·raise-ingame 93·review-focus·seat·카드 공개 프리뷰 36 통과, ingame-card-chip 기존 잔여 2장 동일 | 미커밋 |
| 2026-12-01 | Claude Code | FT-UI-026 게임 적용: 폴드 회색·88%(상대에게 회색 뒷면), 공개 예약·취소(기기 저장, 새로고침 복구, 종료 시 기존 showCard로 1회), 무쇼다운 승자 공개, 골드 테두리 3/2px+후광+반짝임, cardShow 효과음(두 장 동시 1회). 공개 후 숨기기는 서버 미지원 → 변경안 보고만. FT-ANIM-017(공통 터치음) 등록. 타입 0, 모바일 167/167, 서버 soundEvents 등 26/26, 카드 공개 프리뷰 36/36, social E2E 58, game·betting 31·capacity 26·table-ux 43·raise-ingame 93·review-focus 통과 | 미커밋 |
| 2026-12-01 | Claude Code | 6-4-3·6-4-4 게임 적용(A안·분리 게이지·광택 v2, Enter=키보드 닫기), 테이블 고정 정책(하단 고정 68px·부가 문구 레이어), FT-BUG-023 수정, FT-UI-026 카드 공개 프리뷰·서버 조사. 타입 0, 모바일 165/165, 레이즈 프리뷰 130/130, 인게임 레이즈 93/93, 카드 공개 27/27, betting 31/31, game·input 통과, capacity 26/26, table-ux 43/43 | 미커밋 |
| 2026-12-01 | Claude Code | 6-4-3·6-4-4 보완 프리뷰: 테이블 고정·오버레이 원칙, 게이지 분리(gaugeDock), 키보드 [완료](베팅 없음), 버튼 광택 v2(대비 ≥4.5). 프리뷰 130/130(테이블 10개 화면 단계별 변화 0, 폴드 제외=FT-BUG-023), 모바일 165/165, 타입 0 | 미커밋 |
| 2026-12-01 | Claude Code | 6-4-3 FT-UI-017 레이즈 시트 + 6-4-4 FT-UI-023 보석 액션 버튼 독립 프리뷰(게임 미적용). 프리뷰 154/154, 모바일 163/163, 타입 0, betting E2E 30/30 | 미커밋 |
| 2026-12-01 | Claude Code | 6-4-2 FT-UI-012 사용자 승인 → VERIFIED(로컬 검증 범위). 결과·레이즈 패널 닫기는 FT-UI-017, 실기기·PWA·스크린리더는 FT-TEST-013 | `feat: unify in-game controls with metallic SVG icons` |
| 2026-12-01 | Claude Code | 6-4-2 FT-UI-012 기능성 아이콘 인게임 적용(헤더·리본·채팅·복기·좌측 메뉴, 대기실 무변경), 결정 기록(6-4-4 승인 버튼·메뉴 버튼 크기, 6-4-5 턴 표시 중복). 타입 0, 모바일 159, 아이콘 프리뷰 46, 인게임 아이콘 115, E2E 통과(p2-browser 기존 FT-BUG-020) | 미커밋 |
| 2026-11-30 | Claude Code | 6-4-2 FT-UI-012 기능성 아이콘 독립 프리뷰(금속 아이콘 23종, 프리뷰 46/46) | 미커밋 |
| 2026-11-30 | Claude Code | 6-4-1 FT-UI-022 묶음 마감(플레이어 패널·FT-BUG-022·베팅 배치): FT-UI-022·FT-BUG-022 VERIFIED(로컬 범위), FT-UI-025 잔여 유지, 실기기·PWA는 FT-TEST-013 이월 | `feat: redesign player panels and optimize table bet placement` |
| 2026-11-30 | Claude Code | FT-UI-022 베팅 배치 재설계(펠트 내부·자기 좌석에서 보드 방향·실제 크기 충돌 검사·크기 단계 축소), FT-UI-025 앞당겨 처리: 극단 상황 문제 54→2장, 펠트 밖 베팅 0 | 미커밋 |
| 2026-11-30 | Claude Code | FT-BUG-022 성능 보완(웹 발광 단계형 CSS, 숨김 시 정지): Chrome CPU 1.57→0.26 코어, capacity E2E 6/6 연속 통과. FT-UI-025(6-4-6 베팅 겹침) 등록 | 미커밋 |
| 2026-11-30 | Claude Code | FT-UI-022 플레이어 패널 실제 게임 적용(서버 상태 연결, 웹 CSS 발광, stageLayout 패널 크기 반영), FT-UI-024 정책 확정 기록, FT-BUG-022 발견. 320px 6인 사이드팟 해결 | 미커밋 |
| 2026-11-30 | Claude Code | 백업 push(`72eab3d`, 자동 배포 없음 확인). 6-4 세부 단계 6-4-1~6-4-6 등록(FT-UI-022·023 신규, FT-BUG-021 발견). 6-4-1 플레이어 패널 독립 프리뷰 구현·검증, 게임 미적용 | 미커밋 |
| 2026-11-30 | Claude Code | Codex 독립 검증 결과를 기록하고 FT-UI-021을 VERIFIED(로컬 검증 범위)로 변경, 실기기·PWA는 FT-TEST-013으로 이월. 320px 사이드팟 겹침을 FT-UI-016에 등록. 계획 문서와 카드·칩 구현을 나눠 로컬 커밋 | `docs: record UI UX improvement roadmap`, `feat: integrate classic cards and poker chip artwork` |
| 2026-11-30 | Claude Code | FT-UI-021 카드·칩 최종 승인분 실제 게임 적용(카드 전 영역 통일, 베팅 미니 칩, stageLayout 충돌 기준 조정). 로컬 자동 검증 완료, FT-BUG-019·020은 HEAD 재현으로 기존 결함 분리 | 미커밋 |
| 2026-11-30 | Claude Code | UI/UX Pro Max 분석의 사용자 검토 결과 반영(문서만): 6-4(FT-UI-012~019·FT-BUG-018)·6-5(FT-UI-020) 등록, FT-UI-006·007·FT-ANIM-011 변경 이력, 누락된 FT-UI-010·011 요약표 행 보완, 로드맵 6-2~6-5 행, decisions 정책 절. 제품 코드·테스트 무변경, 테스트 미실행(문서만) | 없음(커밋 미승인) |
| 2026-11-28 | Claude Code | FT-FEAT-011 5단계 구현·자체 검증(Node 22 VM: tsc 0, 서버 377, 모바일 126). Windows Node 24·E2E는 Codex 위임(미검증) | `feat: add table chat, reactions, rabbit hunting and hand review` |
| 2026-11-27 | Codex | FT-FEAT-009 최종 보완: P1 FT-BUG-009 수정·경합/지연/중복 회귀, BB/칩 로컬 저장, Windows 좌석 간격 FT-BUG-010 수정. 서버 343·모바일 101·베팅 30·인원 26·좌석 29·UX 43·4인 7핸드. 사용자 승인 단일 커밋, push/배포 없음 | feat: add pre-action reservations and improve betting controls |
| 2026-11-27 | Claude Code | FT-FEAT-009 3단계 구현(IMPLEMENTED): 서버 관리 FOLD/무조건 CALL 예약, 상황별 액션 바, 2x/3x/4x·팟 프리셋, 세로 게이지, 직접 입력, BB/칩 연동. 서버 336·모바일 95·베팅 E2E 25·인원 26·좌석 29·테이블 UX 43·4인 7핸드 통과. 커밋 승인 대기 | 없음 |
| 2026-11-27 | Claude Code | FT-FEAT-008 보완: 착석+바이인 한 요청·한 화면 승인(착석 성공 시에만 지급), 칩 초기화 순위표 안내, SeatPanel·RebuyButton 테스트 이전 후 제거, 핸드 중 퇴장 참가자 표시(`handSeats`), UI 문제 FT-UI-008 이관. 서버 323·모바일 86·인원 26·좌석 29·테이블 UX 43·4인 7핸드 통과 | `feat: improve table seating and room management UX` |
| 2026-11-27 | Claude Code | FT-FEAT-008 2단계 구현(IMPLEMENTED): 테이블 직접 착석·바이인 시트·빈자리 깜빡임, 왼쪽 메뉴(나가기·칩 추가·일어서기·초대·순위표·승인), 서버 `paidIn`/`net`, 참여 상태. 서버 312·모바일 81·테이블 UX E2E 38·좌석 E2E 29·인원 E2E 26·4인 7핸드 통과. 커밋·push 없음 | 없음 |
| 2026-11-27 | Claude Code | FT-FEAT-007 독립 검수(diff·재실행 Node 22/24)·배포/롤백 제약과 FT-UI-008 이관 기록 후 1단계만 커밋 | `a91e6c5` |
| 2026-11-27 | Codex | 전체 11단계 로드맵·확정 기능/디자인 정책 반영, FT-FEAT-007 구현·격리 검증 완료(IMPLEMENTED). 서버 305·모바일 74·인원 E2E 20·좌석 E2E 29·4인 7핸드 통과. 실기기는 FT-TEST-013, 2단계 대기 | 없음 |
| 2026-11-26 11:40 | Claude Code(클라우드 세션 + 사용자 PC Windows·VM) | 배포 환경 정리 마무리: Windows 최종 자동화 테스트, 미커밋 문서 목적별 커밋·push, Cloudflare 간접 검증 명시, FT-TEST-012→FT-TEST-013 이관(FT-FEAT-007 등록), 배포 worktree 정리 | 마무리 문서 커밋 |
| 2026-11-26 11:15 | Claude Code | FT-OPS-011 검증 완료: `48fa536` push, Railway·Pages 운영/실사용 배포 ID 무변화, `feature/seat-management` 자동 빌드 건너뜀(`ce80ecf0` Idle·404·체크 없음) | `48fa536`(push), 기록 미커밋 |
| 2026-11-26 00:20 | Claude Code | FT-OPS-011 Git push와 배포 분리 정책·기준 배포 ID 기록(1.8절, decisions.md, HANDOFF). 설정 변경은 사용자, 재배포 없음 | 정책 문서 커밋 |
| 2026-11-25 23:25 | Claude Code | FT-OPS-010 실사용 테스트 환경 고정 정책 기록(1.7절, decisions.md, HANDOFF). 환경 변경·재배포 없음 | 문서 미커밋 |
| 2026-11-25 18:00 | Claude Code(클라우드 세션 + 사용자 PC Windows·VM) | `3a28b09` 테스트 환경 배포(사용자 승인): Railway `e6a6ab8b`, Cloudflare Preview `e35d3e5e`. 서버·Origin·인증·웹 결과물·Preview 기본 동작 확인, FT-TEST-012 READY | `3a28b09`(배포), 문서 미커밋 |
| 2026-11-25 17:15 | Claude Code(클라우드 세션 + 사용자 PC VM) | FT-OPS-009 SQLite 백업·복구 리허설 통과(테스트 DB 사본, `3a28b09` 서버). 복구 = 새 경로 + 경로 변수 전환으로 확정. Railway·Cloudflare 변경 없음 | 미커밋 문서 |
| 2026-11-25 14:30 | Claude Code(클라우드 세션 + 사용자 PC VM) | 배포 전 점검: FT-OPS-008(진단 로그·칩 감사) 구현, Windows Node 24 1차 결과 수집(4인 E2E 절전 중단), 이전↔새 SQLite 호환성 실험(테스트 DB 사본), 문서 갱신(room-lifecycle·web-device-checklist·PROJECT_STATUS·decisions·seat-management·testing·HANDOFF 추가), 실사용 체크리스트 추가. 서버 277·모바일 72·E2E 통과 | 미커밋 |
| 2026-11-25 00:30 | Claude Code(클라우드 세션 + 사용자 PC VM) | 추가 정책 3건 구현: 끊김 2초 유예, 방 설정 리바이 최대 수량, 방장 본인 즉시 리바이(+요청 ID 중복 방지). 서버 271·모바일 72·tsc 0, Node 24 서버 271×3, 좌석 E2E 29/29·4인 E2E 통과. FT-TEST-012 등록. 문서 5종 갱신(HANDOFF는 추가만) | 미커밋 |
| 2026-11-24 23:55 | Claude Code(클라우드 세션 + 사용자 PC VM) | FT-FEAT-005·006, FT-BUG-004 구현, FT-FEAT-003 보완(다른 기기 인계·이전 세션 무효화·RECONNECT_MS 하한·핸드 중 멤버십 만료 지연). 서버 255·모바일 68·tsc 0(Node 22), Node 24 서버 255×3·모바일 68, 좌석 E2E 28/28·4인 E2E 통과. 기존 assertion 5건 정책 변경 반영. HANDOFF는 미수정(다른 작업 미커밋 변경) | 미커밋 |
| 2026-11-24 17:30 | Claude Code(클라우드 세션 + 사용자 PC VM) | FT-FEAT-003·004 구현(IMPLEMENTED): 3분 좌석 보존·핸드 후 해제·자발적 일어서기·계정별 잔액 장부·체크포인트. 서버 233(신규 12)·모바일 61(신규 4)·tsc 0(Node 22 VM), Node 24 서버·모바일 동일 통과, 좌석 E2E 19/19·4인 E2E 통과. 기존 assertion 2건 정책 변경 반영. HANDOFF는 다른 작업의 미커밋 변경이 있어 수정하지 않음 | 미커밋 |
| 2026-11-24 14:20 | Claude Code(클라우드 세션) | FT-FEAT-001·002 정책 보완(방장 직접 선택, `seating.ts` 분리, 좌석/리바이 분리), FT-BUG-008 등록·수정, 좌석 브라우저 E2E 추가, 기존 E2E 갱신. Linux Node 24 서버 221×8·모바일 57, 브라우저 12/12. Windows Node 24 미실행(사용자 실행 대기) | 미커밋 |
| 2026-11-24 11:00 | Claude Code(클라우드 세션, 사용자 PC VM) | `feature/seat-management` 생성(`fix/multiplayer-stability` `e230511`에서 분기, 미커밋 HANDOFF·007 보존). FT-FEAT-001~006 등록, 001·002 구현(IMPLEMENTED). 서버 220(신규 11, 기존 1건 간헐 실패 기록)·모바일 56·tsc 통과(Node 22 사본). HANDOFF는 다른 작업의 미커밋 변경이 있어 수정하지 않음 | 미커밋 |
| 2026-11-23 17:45 | Claude Code(클라우드 세션) | 문서 신설. 기존 인계·현황·테스트 문서를 조사해 Phase 1~4 항목 등록(FT-TEST 001–011, FT-BUG 001–007, FT-OPS 001–007, FT-UI 001–008, FT-ANIM 001–016, FT-SOCIAL 001–013). 기존 HANDOFF 3절 #1–#7을 각각 FT-BUG-003·001·002·004·005·006, FT-UI-001로 대응(HANDOFF는 미커밋 변경이 있어 수정하지 않음, 원문 보존). AGENTS.md·CLAUDE.md·DEVELOPMENT_WORKFLOW·docs/README·PROJECT_STATUS에 참조 추가. 코드 변경 없음, 테스트 미실행(문서만) | 이 문서를 추가한 커밋(`git log -- docs/DEVELOPMENT_CHECKLIST.md`) |

### 2026-11-27 Codex 4단계 착수

- FT-FEAT-010: 착수 당시 IN_PROGRESS → 2026-11-28 IMPLEMENTED · 담당 Codex · 사용자 직접 착수 지시 · feature/seat-management @ 3a1fc63.
- 공개 정보 기반 족보·승률, 서버 팟 상세, 최종 5장 및 서버 기준 턴 표시. 독립 검토 전 커밋 금지, 5단계 미착수.

### 2026-11-28 FT-FEAT-010 독립 검토 후 보완 착수

- 착수 당시 IN_PROGRESS → 필수 검증 완료 IMPLEMENTED · Codex · 사용자 조건부 커밋 승인. Claude 검토 P0 없음/P1 팟 표시 1건을 현재 코드에서 재확인. 정산·finish 고정, 표시 팟 분리, 계산 양보/공개 시드/폴드·완료 정책 수정 및 필수 검증 후 단일 커밋.

### FT-BUG-011 · 표시상 가상 사이드팟/승리 자격 오류
- P1 · IMPLEMENTED · Codex · Claude 발견/사용자 승인 후 재현·수정. 일반 60/10(폴드)/60 기여를 30+100이 아닌 메인팟 130으로 표시. 진행 중 베팅·행동 가능자의 자격·런아웃 반환·POT·최종 5장 번호를 분리/통일. 서버 팟 회귀 6개·정보 E2E 25개·전체 비교 통과. 정산 변화 없음.

### FT-RULE-001 · 기존 단계별 홀수 칩 지급 검토
- P2 · BACKLOG · 담당 미지정 · 이번 단계 수정 금지(사용자 지시). 승인된 FT-FEAT-010 보완 범위 밖의 기존 규칙 검토.
- 재현: 5명 기여 [6,6,1,2,3], 뒤 3명 폴드, 앞 2명 보드 로열 플러시 공동 승리. 원시 정산 단계는 [5,4,3,6], 딜러 다음의 동일 승자가 각 홀수 단계의 추가 칩을 받아 10/8 지급. 표시 메인팟은 18이지만 재분배하지 않음. 단일 통합 지급이라면 9/9가 되는 차이가 있으므로 별도 규칙 결정/호환성 검토 필요.
- 증거: apps/server/test/pot-display.test.ts 마지막 회귀, 원본 3a1fc63과 4,000핸드 비교. 현재 10/8·전체 칩 보존을 그대로 확인하며 finish/정산 변경 없음.

### FT-FEAT-011 독립 검수 후 보완 대기 (2026-11-28 Codex)
- 9c32875 대 8cb9dfa. Windows 타입검사/서버377/모바일126 및 기존 E2E 통과. 제품 수정 없음. 완료 승인 보류. [전체 보고서](ft-feat-011-independent-review.txt), [인계](ai/HANDOFF.md)의 최신 독립 검증 절을 우선한다.
- P0/P1 발견 없음. 다음 P2는 BACKLOG(수정 미착수), 담당 미지정, 선행 FT-FEAT-011. 테스트/전송량/설계/미검증은 보고서 참조.

### FT-BUG-012 · 재접속 채팅 중간 페이지 누락
- P2 · BACKLOG · 실제 WS 재현: seq1 보유 후40개 누락 시1,12..41/hasMore=false. RoomClient.ts:117-128. 연속구간/cursor 처리 수정 필요.
- 2026-11-28 Claude Code 수정 → IMPLEMENTED(Codex 재검증 대기): 클라이언트 캐시는 seq별로 모두 보관하고 화면에는 최신 메시지에서 끊김 없이 이어진 구간만 표시, 그 구간 첫 seq를 before로 페이지 조회(누락 구간을 페이지 단위로 채움), seq 1이 구간에 들어올 때만 hasMore=false. 방 코드·채팅 세션 변경 시 캐시 폐기. 회귀: 0/1/30/31/120개 누락·이미 seq1을 받은 캐시의 이후 누락·조회 중 실시간 메시지·다른 방 격리(구 코드에서 31/120/캐시 경우 실패 확인)

### FT-BUG-013 · 래빗 연장 후 재착석 시 대기시간 축소
- P2 · BACKLOG · 사용자 최우선 재검증. lobby.ts:496-531/865-874. 종료+8초 연장 후1인으로 줄었다가 재착석하면 now+5초로 재예약. 기본값 약2995ms 축소 재현. 핸드 마감과 타이머 핸들 분리 필요.
- 2026-11-28 Claude Code 수정 → IMPLEMENTED(Codex 재검증 대기): 정산 시 서버가 확정 시각 `nextHandDue`(종료+5초, 최초 래빗 시 종료+8초로 1회)를 따로 보관. 인원 부족 취소는 타이머만 해제하고, 확정 시각 이전 재예약은 그 시각을 그대로 사용. 확정 시각이 지난 뒤에는 기존 정책 그대로(끊김만 있던 경우 즉시 시작, 좌석 부족으로 취소됐던 경우 지금+5초). 래빗 요청 가능 시간은 종료+8초로 다음 핸드 시작 조건과 분리. 회귀: Codex 재현(실제 5/8초 standUp→재착석), 재접속·방장 변경·반복 요청, 미예약 상태 최초 요청, 확정 시각 이후 복귀, 래빗 없는 경우(구 코드에서 3건 실패 확인)

### FT-BUG-014 · 가로 키보드에서 채팅 헤더 잘림
- P2 · BACKLOG · TableChat.tsx:64 minHeight280. 844x390/visualViewport215에서 panel y=-77,h280. 닫기 상단 잘림. FT-UI-008 기존 이월과 구분되는 신규 채팅 문제.
- 2026-11-28 Claude Code 수정 → IMPLEMENTED(브라우저·실기기 미검증): 웹에서 고정 minHeight 제거, `min-height:min(280px,100%)`·`max-height:100%`로 보이는 영역에 맞춤, 메시지 목록만 줄어들고 스크롤(헤더·입력 유지). 네이티브는 기존 280 유지. 단위 테스트는 스타일·CSS 규칙만 확인. social E2E에 844x390·visualViewport 215 검사 추가(Codex 실행 필요)

### FT-BUG-015 · 두 장 자발 공개의 복기 출처 소실
- P2 · BACKLOG · hand.ts:368/434-437, review.ts:6. revealed/cards만 남고 voluntary indexes/event가 SavedReview에 없음. 실제 쇼다운과 별도 공개 출처 저장 필요.
- 2026-11-28 Claude Code 수정 → IMPLEMENTED(Codex 재검증 대기): `HandPlayer.voluntaryShown`(두 장 공개 후에도 유지)과 리뷰 `revealSourcesKnown:true` 저장. 출처가 없는 옛 리뷰는 'unknown'(추정 안 함). 복기에 자발 공개 표시(SHOW). 다음 핸드 이후 저장 리뷰에서 [0,1] 유지 회귀 추가

### FT-FEAT-011 독립 검증 후 보완 (2026-11-28 Claude Code)
- 범위: 위 FT-BUG-012~015 수정, 보고서 E(복기 전송 최적화) 구현, F(테스트 도구) 보완. 정책·구조 [decisions](decisions.md#2026-11-28--ft-feat-011-독립-검증-후-보완), 검증 [testing](testing.md#2026-11-28-ft-feat-011-독립-검증-후-보완-자체-검증-claude-code)
- E 복기 전송: 새 클라이언트는 입장 요청에 `reviewIndex:true`를 보내고, 서버는 그 연결에 상세 대신 색인(`handReviewIndex`)만 보낸다. 상세는 패널에서 해당 핸드를 볼 때 `handReview` 요청(현재 멤버십 검증, 요청자 기준 reviewFor). 클라이언트는 핸드 ID·revision으로 캐시. 구 클라이언트는 기존 `handReviews` 그대로. 측정(10석·20명·리뷰 10개, 일반 액션 1회 방 전체): 3,242,508 → 174,802 B
- F: input E2E에 기존 5번째 설정(리바이 한도) 입력 추가(기존 assertion 유지 + maxRebuy 확인 추가, 8cb9dfa부터 있던 테스트 도구 결함). social E2E 실제 5/8초·원문 WS 프레임·viewport meta(옵션)·키보드 shim·콘솔 오류 검사로 보강
- 미검증: Windows Node 24, 브라우저 E2E 전체(보강된 social·input 포함), 실기기

### FT-FEAT-011 최종 재검증 (2026-11-29 Codex)
- 2026-11-29 Codex 최종 독립 재검증: HEAD `5adf453`, Windows Node 24.19.0. 타입 0·서버 392/392·모바일 129/129·필수 E2E 전부 통과(social 도구 shim 수정 후 42). A/B/C 해결 확인, D 구 공개/옛 체크포인트 출처 잔여(FT-BUG-015), E 응답 유실 후 복기 로딩 고착 신규(FT-BUG-016)로 **최종 완료 보류**. 10석20인·리뷰10개 액션 3,192,375→174,351B(94.5% 감소). 제품 수정·커밋·push·배포·실사용 접근 없음. 6단계 미착수. [전체 근거](ft-feat-011-final-review.txt).
- FT-BUG-012/013: 로컬 독립 WS·회귀 PASS, IMPLEMENTED 유지(실플레이 승인 별개). FT-BUG-014: 수정 전후 가로 키보드 캡처/브라우저 PASS, Android/iOS 실기기 미검증.
- FT-BUG-015: 부분 IMPLEMENTED/잔여 OPEN(P2). → 2026-11-29 Claude Code 잔여 수정(아래 "잔여 P2 보완" 참조, Codex 재검증 대기). 신 showCard 출처는 유지되지만 legacy revealCards는 voluntaryShown 미기록, 옛 checkpoint의 reviewFor는 출처 known=true를 무조건 생성. 실제 추가 테스트 2건 실패. 권고: legacy 경로 출처 기록 + checkpoint 출처 버전/unknown 보존. 제품 수정 미착수.
- F 도구: social 초기 viewport shim을 실측 getter 기본값으로 보완(2줄), 42/42 통과. input 통과. 기존 조건 삭제 없음.
- 변경: social 테스트 shim, 본 문서·PROJECT_STATUS·HANDOFF·testing·최종 txt 보고서. 미커밋/미배포. FT-UI-008 기존 이월과 신규 결함 분리.

### FT-BUG-016 · 복기 상세 응답 유실 후 재접속 로딩 고착
- P2 · BACKLOG · 담당 미지정 · 선행 FT-FEAT-011 · 2026-11-29 Codex 독립 재현. 제품 수정 미착수.
- HandReview.tsx:24 / RoomClient.ts:122-130,464. 패널 최초 조회 응답 전에 소켓이 끊기면 joined에서 pending만 지우고 같은 handId/revision effect는 재실행되지 않음. 실제 브라우저 connected/details=[]/loading=true 및 표시 대기 실패.
- 권고: 열린 상세의 미완료 요청을 연결 복구 때 재시도, 성공 캐시 재조회 생략 유지. 최초/갱신 요청 유실과 오프라인 중 열기 회귀 추가. [증거](ft-feat-011-final-review.txt) 및 작업공간 ft011-final-review-reconnect.cjs/.log/.png.
- 2026-11-29 Claude Code 수정 → IMPLEMENTED(Codex 재검증 대기): RoomClient가 패널이 보여 주는 핸드(`reviewWanted`)와 연결·방·게임 세션 단위의 미완료 요청을 따로 관리. 연결 종료 시 미완료 요청을 정리하고, 재접속(`joined`) 또는 게임 세션 변경 뒤 방 상태가 맞춰지면 열린 패널의 핸드만 한 번 다시 요청(유효 캐시는 요청 없음). 요청마다 명령 타임아웃(기본 8초) 후 실패 상태(`reviewFailed`) → 패널 ↻로 다시 조회. 패널을 닫으면 `releaseReview`로 재시도 안 함. 현재 미완료 요청에 대한 응답만 받고 더 오래된 revision은 새 캐시를 덮지 않음. 방 이동 시 원하던 핸드·요청 폐기(계정은 기존 계정별 RoomClient). 회귀 `apps/server/test/review-recovery.test.ts` 7개(구 RoomClient에서 7개 모두 실패 확인)·모바일 패널 1개
- 2026-11-29 02:14~ Claude Code 잔여 수정 → IMPLEMENTED(Codex 재검증 대기): 캐시가 있어도 `reviewFailed`면 ↻ 표시(기존 복기 유지). 실패 상태는 색인 revision 이상의 상세(또는 not-modified 확인)를 받을 때만 해제, 재시도·다시 열기·재접속 시작 시 해제하지 않음. 오래된 revision 응답이 진행 중인 새 요청을 끝내지 않음. 회귀 서버 +7(구 RoomClient에서 4개 실패)·모바일 패널 +1(구 HandReview에서 실패). 자체 검증 tsc 0, 서버 412/412, 모바일 131/131. 미검증 Windows Node 24·`test-review-focus-browser.cjs`. [결정](decisions.md#2026-11-29--ft-bug-016-마지막-잔여-캐시가-있는-핸드의-갱신-실패)·[검증](testing.md#2026-11-29-ft-bug-016-마지막-잔여-자체-검증-claude-code)
- 2026-11-29 02:33~ Claude Code P3 수정 → IMPLEMENTED(사용자 Windows 검증 대기): 이전 요청의 `not_found` 거절이 보여 주는 다른 핸드(유효 캐시)를 실패로 표시하고 진행 중 요청을 모두 버리던 문제. 연결별 복기 요청 순서 기록으로 거절을 해당 요청에 연결, 그 요청만 종료하고 실패는 보여 주는 핸드·캐시 비최신일 때만. 프로토콜 무변경. 회귀 서버 +4(구 RoomClient에서 3개 실패). 자체 검증 tsc 0, 서버 416/416, 모바일 131/131. [결정](decisions.md#2026-11-29--ft-bug-016-p3-이전-요청-거절의-오귀속)·[검증](testing.md#2026-11-29-ft-bug-016-p3-이전-요청-거절-자체-검증-claude-code)

### FT-FEAT-011 잔여 P2 보완 (2026-11-29 Claude Code)
- FT-BUG-015 잔여: legacy `revealCards`가 두 장을 자발 공개로 기록(`shown`=[0,1], 한 장 공개 후 혼합 요청 포함). 핸드 체크포인트에 `sourcesKnown` 저장, 이 표시가 없는 옛 **정산된** 핸드는 복원 후에도 출처 unknown(리뷰에 `revealSourcesKnown` 없음), 복원 뒤 새로 생긴 공개는 정확히 기록. 옛 **미정산** 핸드는 자발 공개가 아직 있을 수 없으므로 known. 올인 노출·쇼다운 승자는 자발 공개가 아님. 정산·승패·족보·전적 불변. 회귀 `apps/server/test/reveal-source.test.ts` 6개(구 엔진에서 5개 실패, 올인 1개는 양쪽 통과)
- FT-BUG-016: 위 항목
- 자체 검증(Node 22 VM): tsc 0×3, 서버 405/405(2회, 묶음 실행), 모바일 130/130. Windows Node 24·브라우저는 Codex 위임


### FT-FEAT-011 집중 검증 및 종료 판정 (2026-11-29 Codex, 15b3e83)
- 2026-11-29 Codex 집중 검증 (`15b3e83` 대 `5adf453`): FT-BUG-015 해결 확인. FT-BUG-016 최초 응답 유실·재접속은 해결됐지만, 캐시가 있는 핸드의 갱신 응답 유실 시 타임아웃 후 ↻가 나타나지 않는 P2 잔여 결함으로 5단계 완료 보류. Windows Node 24.19.0 타입0·서버405/405·모바일130/130·social42·information25·기존 독립5/5·기존 브라우저 재접속42 PASS. 제품 수정 없음, 6단계 미착수. [상세](ft-feat-011-final-review.txt).
- FT-BUG-015: VERIFIED(요청된 로컬 독립 검증 범위). legacy/혼합/자동노출/옛 완료unknown/옛 미완료/복원 후 새 공개/재시작 통과. 실기기 검증과 구분.
- FT-BUG-016: PARTIAL / P2 잔여 OPEN. 최초 응답 유실 무한로딩은 해결. 캐시 갱신 응답 유실 후8초에 failed는 설정되나 HandReview.tsx:42의 !review 조건으로 ↻ 없음. 오래된 복기에 새 공개카드/SHOW 미반영. 기능 결함이며 UI 이월과 구분. 제품 수정 미착수.
- 동일 방 계정 전환에서 이전 개인 카드 캐시·미완료 요청·늦은 콜백·타이머 격리 PASS. 독립 브라우저12개 중11통과/갱신 timeout1실패, 기존 재현/단위/E2E는 PASS.
- FT-UI-008은 UI 개선 단계로 이월. 실제 Android/iOS·OS 키보드·저속 단말 성능·실사용 인증 전환·20인 장시간 스트레스는9단계 통합 검증에서 수행한다. 이번 잔여 P2를9단계로 넘기지 않는다.
- 문서/도구만 사용자 승인 로컬 커밋. 제품/기존 SQL 무변경, push/배포 없음. 완료 보류이므로6단계 착수 가능 표시 없음/미착수.

### FT-FEAT-011 5단계 최종 완료 (2026-11-29 03:03 사용자 Windows 검증)
- 사용자 직접 검증(Windows Node 24.19.0, HEAD `9da134b`): 타입 0(shared·server·mobile), 서버 416/416, 모바일 131/131, Review Focus Browser 12/12, Social E2E 42/42, 브라우저 오류 0. [testing](testing.md#2026-11-29-ft-feat-011-5단계-최종-완료-사용자-windows-검증)
- 판정: **FT-FEAT-011 VERIFIED, 5단계 완료.** FT-BUG-012~016 모두 해결·검증(FT-BUG-016은 `badd649` 캐시 갱신 실패 재시도, `9da134b` 거절 오귀속 P3 포함). 카드 보안·캐시 격리 회귀 없음, 출시 전 해결이 필요한 신규 기능 결함 없음.
- 9단계(FT-TEST-013) 이월: FT-UI-008, Android/iOS 실기기, 장시간 멀티플레이·부하, 최종 버전 혼합 호환성, 복기 요청의 예외적 응답 순서 불일치 가능성.
- 상태: **6단계(FT-UI-002·009 독자 UI 에셋·디자인 시스템) 착수 가능.** 실제 착수는 사용자 별도 지시 후. 이번 기록은 문서만 변경, 제품 코드·테스트·SQL 무변경, push·배포·DB 변경 없음.


### FT-BRAND-001 · 6-1단계 Table Mate 리브랜딩

- 상태: IMPLEMENTED(로컬 자동 검증 완료, 운영 인증·설치 PWA·실기기 미검증) · 담당: Codex · 시작/완료: 2026-11-29 KST · feature/seat-management @ 7dbe96f 위 리브랜딩 커밋.
- 선행: 1~5단계 구현 및 FT-FEAT-011 최종 완료 확인, 사용자 직접 착수·완료 후 로컬 커밋 지시.
- 범위: 사용자 노출 이름·공유 문구·웹/PWA/Expo 표시명·현재 소개·정책. 내부 식별자·데이터·게임 로직·그래픽은 보존.
- 완료 조건: 노출 문자열 분류/수정, 기존 테스트·빌드·주요 E2E, 미검증과 콘솔/에셋 후속 목록, 인계 기록.

- 결과: 타입 오류 0·서버 416/416·모바일 131/131·웹/PWA 빌드 및 Pages 정적 검사 PASS. input/seat29/UX43/game4인7핸드/social42/review12/betting30/capacity26/information25 PASS. 실제 인증/설치/실기기 근거가 없어 VERIFIED로 승격하지 않음.
- 변경 파일·실패 및 해결·미검증·콘솔·에셋 후속 목록: [6-1단계 보고서](table-mate-rebranding.md). 커밋: `chore: rebrand user-facing service as Table Mate`(부모 `7dbe96f`, 정확한 SHA는 `git log -1`). 기존 SQL 제외, push·배포 없음.


### FT-UI-010 · 6-2단계 Table Mate 공통 디자인 시스템
- P1 · VERIFIED(공통 기반 로컬 검증 범위) · 담당 Codex · 시작 2026-11-29 KST · feature/seat-management @ f037ec0.
- 선행 FT-BRAND-001 및 사용자 제공 컨셉 보드/확정 세로 테이블. FT-UI-002의 토큰 범위를 구현하며 전체 화면/에셋 제작(009)/배치는 후속.
- 범위: apps/mobile 디자인 토큰·공통 컴포넌트·기존 ActionButton 호환 연결·에셋 등록 구조·문서·시각 검증.
- 완료 조건: 타입·서버/모바일 테스트·웹/PWA·영향 E2E·모바일/PC 컴포넌트 시각 검증, 인계 및 승인된 로컬 커밋. 실기기는 FT-TEST-013.
- 검증 결과: 타입0·서버416/416(첫 실행415/416, FT-BUG-017)·모바일131/131·웹/PWA·디자인28/28·input·seat29·UX43·betting30 PASS. 320/390/768/1440·모달·200% 확대 캡처 직접 검토. 파일/명령/실패/미검증: [보고서](table-mate-design-system.md). 서버·프로토콜·인증·DB/SQL 불변. 사용자 승인 로컬 커밋 `feat: add Table Mate shared design system`(부모 f037ec0, SHA는 git log -1), push/배포 없음. 실기기 FT-TEST-013 이월.


### FT-UI-011 · 6-3단계 인게임 UI 리뉴얼 (+6-3-1 FT-UI-011a)
- P1 · IMPLEMENTED · 담당 Claude Code · 2026-11-29~30 KST · feature/seat-management 로컬 커밋 `a173d54`(6-3), `4091fff`(6-3-1).
- 2026-11-30 등록 보완: 이 ID는 [AI 인계](ai/HANDOFF.md)·[인게임 UI 보고서](table-mate-ingame-ui.md)에서 쓰였으나 이 체크리스트에 행이 없어 요약표·상세 블록을 추가했다(내용 변경 없음). 범위·검증·미검증(Windows Node 24, 실기기, 스크린리더, 설치형 PWA)은 보고서가 원본.

### 6-4·6-5단계 UI 개선 예정 (2026-11-30 등록, 근거 UI/UX Pro Max 분석 + 사용자 검토)
공통: 정책 [decisions.md](decisions.md#2026-11-30--uiux-pro-max-분석-반영-정책). 이번 등록은 문서만 변경했고, 제품 코드는 수정하지 않았다. 착수는 사용자 6-4 지시 후 한다. 모든 항목에서 서버 게임 규칙·칩 정산·`legal` 판정·프로토콜은 바꾸지 않는다(표현만). 공통 검증은 타입 검사·모바일 단위·영향 E2E(design·UX43·betting30·social42·capacity26)·`scripts/capture-ingame.cjs`의 2~10인 × 320/375/390/768/1440 캡처 검토로 한다. 실기기 검증은 FT-TEST-013에서 한다.

#### 6-4 세부 단계 (2026-11-30 사용자 지시, 기존 항목과 중복 없이 연결)
| 세부 | 내용 | 항목 | 상태 |
| --- | --- | --- | --- |
| 6-4-1 | 플레이어 패널 디자인 및 가독성 개선 | FT-UI-022 (신규), FT-UI-016 중 패널 부분, FT-UI-004(7단계) 흡수 | 착수 · 프리뷰 |
| 6-4-2 | SVG 아이콘 통일 | FT-UI-012 | 완료(로컬 검증, 로컬 커밋) |
| 6-4-3 | 레이즈 패널 개선 | FT-UI-017 | 게임 적용·로컬 검증 완료(사용자 확인·커밋 승인 대기) |
| 6-4-4 | 액션 버튼 디자인 최종 보정 | FT-UI-023 (신규, 시각 마감만. 액션 바 구조는 7단계 FT-UI-006) | 광택 게임 적용·로컬 검증 완료. 메뉴 버튼 크기·방장 승인 버튼 후속 |
| 6-4-5 | 터치 영역 확대, 중복 안내 제거, 접근성, 승리 상태 | FT-UI-013 · FT-UI-014 · FT-UI-015 · FT-UI-016 · FT-UI-018 · FT-UI-028(인게임) · FT-UI-030 | 완료(로컬 커밋 `71c8ed8`, 남은 결정은 6-4-6에서 처리) |
| 6-4-6 | 기존 UI 결함 및 미사용 코드 정리 | FT-UI-019 · FT-UI-025 · FT-BUG-018 · FT-BUG-019 · FT-BUG-020 · FT-BUG-021 | 완료(2026-12-02 로컬 검증, 실기기는 아래 안정화 단계) |

#### FT-UI-022 · 6-4-1 플레이어 패널 디자인·가독성
- P1 · IMPLEMENTED(독립 프리뷰만) · 담당 Claude Code · 2026-11-30 착수 · feature/seat-management(미커밋, 백업 push 후 HEAD `72eab3d`) · 선행 FT-UI-021
- 기준: 공식 프로토타입 `docs/design/references/player-panel-prototype.png`(사용자 제공). 테이블 비율과 좌석 위치는 복제하지 않고 현재 세로 테이블·`stageLayout`을 유지
- 범위: 신규 `services/playerPanel.ts`(크기·상태 우선순위·기본 동물 배정), `components/AnimalAvatar.tsx`(코드 SVG 동물 12종), `components/PlayerPanel.tsx`(`AvatarFrame`·`PlayerPanel`·`EmptySeatPanel`). `tableStage.ts`에는 프리뷰용 선택 인자 `podOf`·`pod.offset`만 추가했다(생략 시 게임 배치 동일, 단위 테스트로 확인). 프리뷰 `test/browser/player-panel-preview-fixture.jsx`, `scripts/test-player-panel-preview.cjs`, 단위 `test/player-panel.test.cjs`. **게임 화면·서버·프로토콜·DB·인증·정산 무변경**
- 완료 조건(이번): 기존/신규 비교 프리뷰, 320/360/390/430/768/1440에서 넘침·텍스트 잘림·겹침 검사, 타입·관련 단위 테스트. 게임 적용은 디자인 승인 후 별도
- 검증·판단·프로토타입과의 차이: [디자인 시스템 6-4-1 절](table-mate-design-system.md#6-4-1-플레이어-패널-ft-ui-022)
- 변경 이력 2026-11-30 (2차, 사용자 지시): 현재 턴 발광 강화 시안을 비교용으로 추가했다. 기존 시안, 강화 시안(선명한 코어 테두리 + 바깥쪽 소프트 글로우 3겹, 아바타·패널 통일), 강화 + 애니메이션(느린 호흡 1.4~2.6초 + 테두리 빛 회전, 동작 줄이기 시 정지) 세 가지다. 남은 시간 50%·20% 이하에서 색과 세기가 바뀐다. 독립 프리뷰만 바꿨고 게임은 무변경이다. 검증: 프리뷰 86/86, 모바일 단위 145/145, 타입 0. 남은 결정: 세 시안 중 선택
- 결정 2026-11-30 (사용자): ① 턴 강조는 "강화 + 애니메이션"을 채택하고 기본값으로 한다. 동작 줄이기·저사양에서는 정적 "강화 시안"을 쓴다(`resolveGlow`. 저사양 판단은 웹에서 코어 2개 이하·메모리 2GB 이하·데이터 절약 모드, 네이티브는 아직 판단 신호 없음). ② 보유 칩은 숫자가 들어가면 그대로 쓰고, 공간이 부족할 때만 1M·12.5M·123.5M 형식으로 줄인다. ③ 마지막 액션 표시는 유지 방향이다. 현재 서버 상태에는 좌석별 값이 없어 FT-UI-024로 분리했다. ④ 320px·10인 베팅 1건 겹침은 임시 허용한다. 알려진 예외로 프리뷰 검사에 계속 표시하고, 6-4-6 또는 7단계 FT-UI-008에서 다시 본다. ⑤ 동물 아바타는 이번 단계에서 코드 SVG를 유지한다(프레임·발광·타이머 구조 유지, 이후 일러스트 에셋 교체 가능). 반영 후 검증: 프리뷰 88/88, 모바일 단위 146/146, 타입 0
- 변경 이력 2026-11-30 (최종 승인 → 실제 게임 적용):
  - 좌석 표시: `PokerTable`의 받은 패 좌석, 내 패널, 대기 중인 내 자리를 `PlayerPanel`로 바꿨다. 패가 없는 좌석(빈자리, 승인 대기, 다음 판 참여자)은 `TableSeat` 버튼(라벨·testID·바이인 누르기·깜빡임 유지)에 새 모양(`panel` 속성)만 넣었다.
  - 서버 상태 연결: 상태는 `panelStateFor`로 서버 상태에서만 만든다. 턴 타이머는 기존 서버 시계 규칙을 그대로 쓰고(액터, 런아웃·정산 제외), 시간 알약은 기존 `turn-timer` 연결점("N초 남음")을 유지한다. 카드 배분·공개 애니메이션은 `renderCard`로 기존 `PlayingCard`를 그대로 쓴다.
  - 상태 표시 조정: 퇴장 시 "퇴장 · FOLD" / "퇴장 · ALL-IN"을 표시한다. 더 중요한 상태가 없으면 연결 상태를 글자("자리 보존" / "연결 끊김")로도 보여 준다. 퇴장·연결 끊김 플레이어의 팟 기여는 그 좌석의 베팅 자리에 "팟 기여 N" 알약으로 옮겼다.
  - 배치: `stageLayout`에 패널 크기(`panelMetrics`)와 내 패널 크기(`heroMetrics`)를 넘긴다. 테이블 크기 계산은 이전과 같다.
  - 웹 애니메이션: 턴 발광의 호흡과 회전은 웹에서 CSS keyframes(브라우저 합성 단계, 프레임마다 JS 작업 없음)로 돌린다. 네이티브는 native driver를 쓰고, 패널과 아바타가 호흡 루프 하나를 함께 쓴다.
  - 검증(Windows Node 24.19.0): 타입 0(3 workspace), 서버 416/416, 모바일 148/148, 웹 export·릴리스·Pages 통과, 패널 프리뷰 88/88, 패널 게임 동작 9/9, 실서버 인게임 캡처 43장 레이아웃 문제 0, E2E input·game·seat·betting·table-ux·information 25·social 42·review-focus·카드칩 프리뷰 통과.
  - 변경 전과 같은 실패: `test-design-system`(FT-BUG-019), `test-p2-browser`(FT-BUG-020).
  - 아바타: 같은 테이블에 같은 동물이 나오는 것은 허용한다(2026-11-30 사용자 결정, 계정별 일관성 우선).
  - 새 결과: 극단 상황 검사 126장 중 문제 4장(변경 전 1장). 320×568 6인 사이드팟은 해결됐다. 남은 4장은 모두 베팅 알약이며, 320px·10인(임시 허용), 320px·9인, 360px·7인(9만 단위 금액 두 개가 같은 줄 안쪽에서 만남)이다. 패널 폭이 넓어져 빈 위치가 없는 경우다. `test-capacity-e2e`는 간헐 실패한다(FT-BUG-022).

#### FT-UI-023 · 6-4-4 액션 버튼 디자인 최종 보정
- P2 · BACKLOG · 담당 미지정 · 선행 6-4-1~6-4-3 · 관련 `design/components.tsx`(`ActionSurface`), `ActionBar.tsx`
- 범위: 6-3-1 버튼 마감의 최종 시각 보정만. 메인 3버튼 상시 표시·고정 위치·예약·2x/3x/4x 정책 유지. 액션 바 구조·연결은 7단계 FT-UI-006, 320px 라벨 결함은 FT-BUG-019
- 2026-12-01 사용자 결정(6-4-2 승인 시)으로 범위 추가:
  - 좌측 메뉴의 방장 승인·거절 버튼 디자인 통일(6-4-2에서는 기존 공통 버튼 유지).
  - 좌측 메뉴 금속 버튼(아이콘 + 글자)의 너비·높이가 글자에 비해 큼: 축소와 여백 조정 검토. 아이콘·글자 중앙 정렬은 유지하고, 실제 터치 영역은 44px 이상을 지킨다.
- 2026-12-01 Claude Code · 6-4-3 프리뷰에 버튼 시안 포함(게임 미적용, 미커밋): `GemSurface`(`ActionSurface`와 같은 속성)로 FOLD 루비 레드, CALL 딥그린(6-4-2 토큰 그대로), RAISE 샴페인 골드를 만들었다. 방사형 몸체와 골드 금속 테두리를 쓰고, 누르면 명암만 바뀐다(이동·축소 없음). 크기 52px·3버튼·예약·비활성 상태는 그대로다. 위 두 범위 추가 항목(승인·거절 버튼, 메뉴 버튼 크기)은 이번 프리뷰에 포함하지 않았다.

#### FT-UI-024 · 좌석별 마지막 액션 표시 (CHECK/CALL/BET/RAISE)
- P2 · BACKLOG(확인 필요: 데이터 출처) · 담당 미지정 · 선행 FT-UI-022 · 2026-11-30 사용자 결정 ③에서 분리
- 조사 결과(2026-11-30, 코드 확인): 진행 중인 핸드의 `HoldemView`에는 좌석별 마지막 액션 값이 없다.
  - `lastEvent`는 가장 최근 한 건의 문장(닉네임 포함)뿐이다.
  - `audioAction`은 설계상 플레이어 정보가 없다.
  - 구조화된 기록(`HandReviewAction`: playerId·kind·amount)은 서버 `reviewEvents`에 있지만, `reviewFor`는 끝난 핸드에만 열린다("완료된 핸드만 복기할 수 있어요").
- 선택지:
  - (A) 서버가 `HoldemView.players[].lastAction`을 추가 필드로 보낸다. 프로토콜 추가와 서버 변경이므로 사용자 승인이 필요하고, 구버전 클라이언트와 호환된다.
  - (B) 클라이언트가 직전 화면의 `actorId`와 새 `audioAction`·`roundBet` 변화로 추정한다. 서버는 바꾸지 않지만 재접속이나 업데이트 누락 때 비거나 틀릴 수 있다.
  - (C) 표시하지 않는다.
- 완료 조건: 출처 결정 → 구현 → 스트리트가 바뀌면 지우기, 재접속, 시간 초과 처리 검증. 상태 줄 우선순위(`panelStatus`의 action 단계)는 이미 준비돼 있다
- 정책 확정 2026-11-30 (사용자):
  - 출처: 서버가 좌석별 마지막 액션을 보내는 방식(A)을 채택한다. 클라이언트 추정(B)은 쓰지 않는다.
  - 지우는 시점: CHECK/CALL/BET/RAISE는 스트리트가 바뀌면 지운다. FOLD/ALL-IN은 핸드가 끝날 때까지 유지하고, 새 핸드가 시작되면 모두 지운다.
  - 재접속한 사람과 관전자도 같은 값을 받는다.
  - 표시 우선순위: 현재 턴 타이머가 마지막 액션보다 먼저 보인다(`panelStatus`: 타이머 > … > action).
  - 이번 FT-UI-022에서는 서버·프로토콜을 바꾸지 않았다. 구현은 별도 착수 때 한다. 그때 추가 필드의 구·신 클라이언트 호환과 서버 테스트를 확인한다.

#### FT-UI-012 · SVG 아이콘 통일
- P2 · BACKLOG · 담당 미지정 · 선행 FT-UI-011 · 관련 `design/components.tsx`(`Icon`), `GameScreen`·`LobbyScreen`·`HomeScreen`·`SideMenu`·`HandReview`·`RoomRecords`·`RoomSettingsEditor`·`TableChat`·`PokerTable`
- 범위: 문자·이모지 아이콘 ⚙ ☰ ✕ ↗ ⇄ ★ 🐇와 텍스트 ✓를 공통 SVG `Icon`으로 교체한다. 부족한 아이콘(나가기, 단위 전환, 래빗, 별, 체크)은 독자 도형으로 추가한다. 기존 접근성 이름과 `testID`는 유지한다.
- 완료 조건: 대상 화면에 문자·이모지 아이콘 0개. 웹·네이티브에서 같은 모양. 아이콘만 있는 버튼은 모두 접근성 라벨을 가진다. 기존 테스트 회귀 없음.
- 2026-11-30 Claude Code · 6-4-2 독립 프리뷰(게임 미적용, 미커밋): 공식 레퍼런스 `docs/design/references/icon-design-prototype.png` 기준 금속 아이콘 23종(`design/functionIcons.ts` 심볼·상태 룩, `design/MetalIcon.tsx` 프레임·버튼). 프리뷰 `node scripts/test-icon-preview.cjs` 46/46, 신규 단위 `function-icons.test.cjs` 4건 포함 모바일 157/157, 타입 0. 상세·결정 필요 항목은 [디자인 시스템 6-4-2 절](table-mate-design-system.md#6-4-2-기능성-아이콘-ft-ui-012). 실기기 미검증.
- 2026-12-01 Claude Code · 프리뷰 승인 후 인게임 적용(미커밋):
  - 사용자 결정: 소리는 아이콘만, 닫기는 원형 X만, 좁은 화면의 헤더 기능 버튼은 아이콘만(방 정보 잘림 방지), 접근성 이름·44px 터치 유지, 관전·착석·이모티콘·방장 승인 아이콘은 기존 기능 위치에서만, 새 장식·버튼 없음, 슬라이드 메뉴는 프리뷰 그대로(아이콘·글자 중앙 정렬).
  - 이관: 승인·거절 버튼 통일과 메뉴 버튼 크기·여백 축소 검토는 6-4-4(FT-UI-023). 리본 턴 문구와 패널 타이머 중복은 6-4-5(FT-UI-014). 홈·대기실은 6-5(FT-UI-020).
  - 적용: 게임 헤더(메뉴·초대·기록·나가기), 리본(소리·칩/BB), 채팅(버튼·닫기·보내기·제목), 복기(열기/접기·이전/다음·닫기·다시 불러오기), 좌측 메뉴(닫기·소제목 심볼·버튼 5개), 오늘 결과 창 닫기. 공유 컴포넌트는 `metal` 속성으로만 바뀌어 대기실은 그대로다. 결과·레이즈 패널의 "닫기 ✕"는 제외 대상(레이즈 패널)이라 유지했다.
  - 좁은 화면 기준: 400px 미만. 글자 알약을 둔 채 측정하면 360px에서 방 정보 줄이 잘려, "360 미만" 대신 400 미만(320/360/390)으로 정했다. 430px 이상은 글자를 보인다.
  - 검증: 타입 0, 모바일 단위 159/159(메뉴·채팅·복기 금속 모드 동등성 2건 추가), 아이콘 프리뷰 46/46, 신규 `test-ingame-icons.cjs` 115/115, 인게임 카드·칩 126장 중 2장(변경 전과 같은 320px 9~10인 베팅, FT-UI-025), 실서버 캡처 43장 문제 0, E2E table-ux 43·social 42·seat·game·review-focus·input·betting 30·capacity 26 통과, p2-browser는 기존 FT-BUG-020.
  - 보유 칩 잘림: 프리뷰 모형의 "21,4…"는 실제 GameScreen(6·10인 × 6개 폭, 실서버 43장)에서 재현되지 않아 결함으로 등록하지 않았다.
- 2026-12-01 사용자 승인 → VERIFIED(로컬 검증 범위): 금속 아이콘 최종 채택, 400px 미만 헤더 아이콘만 표시, 접근성 이름 변경 2건("나가기 ↗"→"나가기", 오늘 결과 창 "닫기 ✕"→"닫기") 승인. 결과·레이즈 패널 닫기는 6-4-3(FT-UI-017)에서 검토. 6-4-4·6-4-5·6-5 후속 정책 유지. 기존 미해결 FT-BUG-020(p2-browser 쇼다운 미니 카드 겹침)과 FT-UI-025(320px 9~10인 베팅) 그대로. 실기기·설치형 PWA·스크린리더는 FT-TEST-013으로 이월. 추가 전체 회귀는 돌리지 않았다(위 기록이 최종 코드 기준). 로컬 커밋 `feat: unify in-game controls with metallic SVG icons`, push·배포 없음.

#### FT-UI-013 · 테이블 위 작은 터치 영역 확대
- P2 · BACKLOG · 담당 미지정 · 선행 FT-UI-011 · 관련 `GameInformation.tsx`(팟 상세 28px, "승리 카드 5장 보기" 24px), `PokerTable.tsx`(래빗 헌팅 36px)
- 범위: 보이는 크기는 유지하고 `hitSlop`이나 투명 여백으로 터치 영역만 44×44px 이상으로 넓힌다.
- 완료 조건: 대상 요소의 터치 영역 44px 이상. 늘어난 영역이 인접 좌석·카드·베팅 칩의 터치를 가로채지 않음(2~10인 캡처와 터치 좌표로 확인).

- 2026-12-02 Claude Code · 6-4-5(미커밋): 팟 상세 28px → 터치 44px, "승리 카드 5장 보기" 24px → 44px(음수 여백, 그려지는 알약 그대로). 래빗 헌팅은 이미 44px 상자. `node scripts/test-ingame-ux.cjs`가 320/360/375/390/1440에서 내 차례·쇼다운·메뉴의 모든 버튼을 측정: 44px 미만 0. 겹침: 320×568에서 내 패널(이모티콘 터치)과 액션 바가 18px 겹치고 좌석 터치 상자끼리 1px 닿는다(변경 전 같음, 작은 화면 배치 문제라 레이아웃을 바꾸지 않고 보고). 네이티브는 부모 영역 밖 터치가 안 되므로 늘어난 부분은 웹에서만 확실하다. 실기기 미검증.

#### FT-UI-014 · 중복 안내 문구 제거
- P3 · BACKLOG · 담당 미지정 · 선행 FT-UI-011 · 관련 `LobbyScreen.tsx`의 "승인 요청이 있어요. 왼쪽 위 ☰ 메뉴에서 확인해 주세요."
- 범위: 메뉴 버튼 배지(`SideMenu.tsx` `side-menu-badge`, 접근성 라벨에 건수 포함)와 뜻이 겹치는 안내 문구를 제거한다. 공통 UI/UX 원칙에 따라 진행에 영향을 주는 안내(무조건 콜 위험, 경기 종료, 칩 소진)는 유지한다.
- 확인 필요(구현하지 않음): 분석에서 제안한 "홀덤 시작 버튼 비활성 사유 표시"는 이번 지시에 없었다. 사용자 결정 전에는 추가하지 않는다.
- 완료 조건: 배지 표시 조건과 이전 문구 표시 조건이 같음을 확인. 방장 승인 흐름 E2E 회귀 없음.

- 2026-12-01 사용자 결정(6-4-2 승인 시)으로 범위 추가: 상단 리본의 현재 턴 안내 문구("○○님 차례 · N초")와 플레이어 패널 타이머의 중복 표시 정리. 6-4-2에서는 리본 문구를 그대로 두었다(320px 스크롤 배치에서 리본 버튼이 늘어 문구가 더 일찍 말줄임됨).

- 2026-12-02 Claude Code · 6-4-5(승인분, 미커밋): 보드 위 '★ … 승리' 문구 제거(WINNER 배지와 중복, 스크린리더 숨은 줄은 유지). 칩 추가 패널 안 승인 줄 제거(메뉴 위 승인 영역으로 통합). 메뉴 '초대' 제목 아이콘 제거. 남은 후보(승인 전 유지): 리본 턴 문구 "○○님 차례 · N초"/"● 내 차례"와 패널 타이머, 메뉴 상단 참여 상태 줄과 테이블 하단 참여 안내, 내 패널 아래 "지급 N · 족보"와 WINNER 배지(금액·족보는 게임 정보라 유지 권장), 로비 "승인 요청이 있어요…" 문구와 메뉴 배지.

#### FT-UI-015 · OS 동작 줄이기 설정 지원
- P2 · BACKLOG · 담당 미지정 · 선행 FT-UI-011 · 관련 `TableSeat.tsx`(빈자리 깜빡임 `Animated.loop`), 기존 `useReducedMotion`(`PokerCards.tsx`, 사용처 `Reactions`·`WinnerGlow`)
- 범위: 동작 줄이기 설정을 확인하지 않는 기존 반복·이동 애니메이션을 전수 조사하고, 설정이 켜져 있으면 정적 강조로 대체한다(빈자리는 테두리 강조만).
- FT-ANIM-015(8단계, 앱 내 강도 설정)와의 경계: 이 항목은 기존 애니메이션의 OS 설정 존중만 다룬다. FT-ANIM-015는 같은 훅을 재사용해 앱 설정과 통합한다.
- 완료 조건: 반복 애니메이션 전부가 설정을 따름. 설정이 켜져 있어도 상태(착석 가능 여부)는 시각적으로 구분됨.

- 2026-12-02 Claude Code · 6-4-5(미커밋): 전수 조사 결과 설정을 안 따르던 것은 빈자리 깜빡임(`TableSeat`)과 인게임 모달 fade(착석 시트·채팅·결과·리버 째기)였다. 둘 다 동작 줄이기에서 정적·즉시로 바꿨다. 턴 발광(정적 강한 모양), 카드 폴드·공개·숨기기·상승·후광(`FoldRevealCard` 즉시 상태), 카드 등장(`PlayingCard`), 이모티콘은 이미 따랐다. 승리 표시는 원래 정적. 좌측 메뉴는 애니메이션이 없다. 사운드 설정 창 fade는 FT-UI-029 범위라 남겼다. 훅은 `hooks/useReducedMotion.ts`. 브라우저 reduce 검사: 테이블 실행 중 애니메이션 0, 승리 표시 동일. 게임 시간·턴 제한·다음 판 대기에는 쓰이지 않는다.

#### FT-UI-016 · 테이블 글자 가독성 (10인 착석·모바일)
- P1 · BACKLOG · 담당 미지정 · 선행 FT-UI-011 · 관련 `PokerTable.tsx`, `TableSeat.tsx`, `GameInformation.tsx`, `services/tableStage.ts` · 연계 FT-UI-004·FT-UI-008(7단계)
- 사용자 지시: **일괄 확대하지 않는다.** 현재 8~11px 텍스트(D/SB/BB 8px, 좌석 상태·WINNER·행동 중 9px, 베팅 금액 10px, 닉네임·스택 11px)를 정보 중요도별로 나누어 조정한다. 10인 착석과 320~390px 폭에서 요소끼리 겹치지 않는 것이 상한이다.
- 범위: ① 중요도 분류(스택·베팅 금액 > 닉네임 > 상태·배지) ② 현재 크기와 겹침 여유 측정 ③ 겹침 없는 범위에서만 키움. 공간이 부족하면 상태 문구를 색·아이콘 같은 시각 상태로 바꾸는 방안을 검토한다. ④ 토큰(`typography`)에 테이블용 크기 단계를 정의한다.
- 완료 조건: 2~10인 × 320/375/390/768/1440 캡처에서 좌석·카드·베팅 칩·팟 사이의 겹침이나 잘림 0. 조정 전후 크기 표와 캡처를 보고서에 기록. 작은 화면의 세로 스크롤 해결 여부는 FT-UI-008 범위로 남긴다.
- 변경 이력 2026-11-30 (6-4-1 FT-UI-022): 플레이어 패널 부분은 FT-UI-022에서 다룬다. 상태 줄을 1개로 고정하고(우선순위 선택, "팟 기여"도 같은 줄), 연결 상태는 아바타 표식으로 옮겨 패널 높이가 상태에 따라 변하지 않는다. 프리뷰에서 320×568 6인 사이드팟을 포함한 6인·10인 표의 겹침은 0이다(320px·10인 베팅 1건은 FT-UI-022 보고 참조). 게임 적용 전까지 아래 등록 항목은 열어 둔다
- 변경 이력 2026-11-30 (FT-UI-022 게임 적용): 320×568 6인 사이드팟 겹침은 실제 게임에서 해결됐다(`test-ingame-card-chip.cjs`의 `sidepot-6p-320` 겹침 0). 이 항목의 나머지 범위(D/SB/BB·베팅·정보 글자 크기 단계)는 그대로 남는다
- 등록 2026-11-30 (FT-UI-021 결과, 사용자 지시): 320×568 6인 사이드팟에서 "팟 기여" 줄까지 2줄 상태를 보이는 좌석과 바로 위·아래 베팅 알약이 닿는다. FT-UI-021 적용 전에도 같은 위치에서 겹쳤다. 원인: `stageLayout`의 좌석 높이(`podMetrics`)가 상태 1줄만 가정한다. 재현: `node scripts/test-ingame-card-chip.cjs`의 `sidepot-6p-320`. 이 항목의 겹침 0 완료 조건에 포함한다.

- 2026-12-02 Claude Code · 6-4-5 측정(미커밋, 브라우저 실측 최소값, 대비는 뒤 배경 기준): 닉네임 11px 16.3:1 · 보유 칩 10px(320)/11~12px 11.7:1 · 베팅 금액 10px 17.5:1 · 팟 14px 12.3:1 · 좌석 상태 9 → **10px** 7.3:1 · 핸드 족보 11px 12.3:1 · 액션 버튼 보조 글자 11px 8.3:1(주 글자 15px) · 상단 상태 12px · 메뉴 14px · 승인 버튼 15px. 대비는 모두 7:1 이상이라 색은 바꾸지 않았다. 좌석 상태 알약만 같은 13px 알약 안에서 1px 키웠다(좌표 변화 0). 나머지(베팅 10px, 320px 보유 칩 10px, D/SB/BB)는 10인·320px 겹침 여유 때문에 이번에 키우지 않았다(크기 단계 결정 필요). 폰트 교체 없음.

#### FT-UI-017 · 레이즈 패널 테이블 가림 최소화
- P2 · BACKLOG · 담당 미지정 · 선행 FT-UI-011 · 관련 `GameScreen.tsx`(가운데 모달, 배경 어둡게), `RaisePanel.tsx`, `RaiseGauge.tsx` · 원 항목 FT-UI-007
- 사용자 지시: 오른쪽 세로 게이지·프리셋(2x/3x/4x, 1/3·1/2·팟)·직접 입력·올인 확인·BB/칩 연동을 **모두 유지**하고 테이블을 덜 가리는 방향으로만 개선한다.
- 범위(후보, 착수 시 결정): 액션 바 위에 붙는 하단 시트로 바꾸고, 배경 어둡게 하기를 약하게 하거나 없애서 보드·팟·상대 스택이 보이게 한다. 키보드가 올라왔을 때 입력란이 가려지지 않아야 한다.
- 2026-12-01 사용자 결정(6-4-2 승인 시): 결과·레이즈 패널의 "닫기 ✕" 글자 버튼을 원형 X 아이콘으로 바꿀지 이 단계에서 검토한다(E2E가 "닫기 ✕" 이름으로 누르므로 함께 갱신).
- 완료 조건: 레이즈 패널이 열린 상태에서 보드 카드와 팟이 보인다(캡처로 확인). betting E2E 30건, IME·키보드 입력, 게이지 드래그 회귀 없음. 서버 최소·최대 레이즈 검증과 일치.
- 2026-12-01 Claude Code · 6-4-3 독립 프리뷰(게임 미적용, 미커밋). 레퍼런스 `docs/design/references/raise-panel-prototype.png`. 액션 바 위에 붙는 하단 시트(`RaiseSheet`)로 설계했고, 금액 로직은 `RaisePanel`과 같은 함수를 쓴다(`useRaiseDraft`). 금속 게이지는 `RaiseGaugeMetal`(그림만 교체)이다. `RaiseGauge`에는 선택 속성 `look`만 추가했고 게임 경로의 DOM과 동작은 그대로다. 검증: `node scripts/test-raise-panel-preview.cjs` 154/154, 모바일 163/163, 타입 0, betting E2E 30/30. 상세와 결정 필요 항목은 [디자인 시스템 6-4-3 절](table-mate-design-system.md#6-4-3-레이즈-패널-ft-ui-017--6-4-4-액션-버튼-ft-ui-023-독립-프리뷰). 실기기·실제 키보드는 미검증.

- 2026-12-01 보완(사용자 결정: 방향 승인, A안, 올인 보라, 원형 X, 테이블 고정 원칙): 상세·측정·미해결·결정 5건은 [디자인 시스템 6-4-3·6-4-4 보완](table-mate-design-system.md#6-4-36-4-4-보완-2026-12-01-독립-프리뷰만--게임-미적용--미커밋). 이전 dock(테이블 재배치)안 폐기. 게임 미적용·미커밋. 미검증: 실기기 키보드·IME, 실제 GameScreen 결합.

- 2026-12-01 게임 적용(사용자 최종 승인): [디자인 시스템 게임 적용 절](table-mate-design-system.md#6-4-36-4-4-게임-적용--ft-bug-023-2026-12-01-미커밋). 완료 조건 대조: 패널이 열린 상태에서 보드·팟 가림 0(전 화면), betting E2E 31/31(갱신: Enter 미전송, 확정은 바 세 번째 버튼, 한계는 게이지 알약), input E2E(키보드 모의·테이블 상자 불변) 통과, 게이지 드래그 회귀 없음, 서버 검증 무변경. 미검증: 실기기 키보드·IME.

#### FT-UI-018 · 무조건 콜 예약 안내 표시 시간 검토
- P2 · BACKLOG · 담당 미지정 · 관련 `ActionBar.tsx`(`CALL_NOTICE`, 현재 2000ms) · 원 기능 FT-FEAT-009
- 배경: 안내 문구는 약 50자인데 2초 만에 사라진다. 안내 자체는 공통 원칙에 따라 유지한다.
- 확인 필요(구현하지 않음): 연장할 시간(예: 3.5~5초)과, 예약이 유지되는 동안 안내를 다시 볼 수 있는 표시를 둘지는 사용자가 정한다.
- 완료 조건: 결정한 시간 반영. 안내가 테이블과 버튼 터치를 막지 않음(`pointerEvents="none"` 유지). betting E2E의 예약 안내 검사 갱신.

- 2026-12-02 Claude Code · 현행 조사(구현 없음): 차례 전 콜 버튼을 누를 때마다 액션 바 위에 안내(`CALL_NOTICE`, 약 50자, "상대가 더 올려도 자동으로 콜" 포함)가 2초 떠 있다(터치를 막지 않음). 활성 상태는 콜 버튼의 샴페인 링 + "무조건 콜 예약됨 ✓"로 계속 보이고, 다시 누르면 내 차례 전까지 취소된다. 개선안: ① 최초 1회만 안내를 더 오래(예: 4~5초, 또는 다른 곳을 누를 때까지) 보여 주고 이후에는 표시하지 않는다. ② 저장 범위: 기기별(브라우저 저장소, 서버·DB 변경 없음, 권장) 또는 계정별(Supabase 프로필, DB 변경 필요). ③ 활성 표시·취소 방식은 그대로. 저장 범위와 시간은 사용자 승인 후 정한다.

- 2026-12-02 사용자 결정·구현(6-4-6, 미커밋): 기기별 최초 1회, 5초, "상대가 레이즈해도 자동으로 콜합니다." 저장 키 `table-call-notice`(설정 저장소, 값 `1`). 예약 표시·취소·자동 콜 동작 무변경. betting E2E: 최초 표시, 3초 유지, 5초 후 사라짐, 두 번째 예약 무표시, 저장값 확인.

#### FT-UI-028 · 전체 UI 디자인 통일 (인게임 진행분)
- 2026-12-02 Claude Code · 6-4-5(미커밋): 누를 때 반응을 전 공통 버튼에서 "어두워지기만"으로 통일(`MetalIconButton`·`MetalLabelButton`의 1px 이동, `Button`·`ActionSurface`의 `pressedShift` 제거. `GemSurface`는 원래 이동 없음). 6-4-4의 `MetalLabelButton still` 속성은 기본 동작이 되어 없앴다. 신규 `design/TableButton.tsx`(역할 primary/secondary/danger → 보석 톤 approve/neutral/decline, 44px, 처리 중·비활성·선택 상태)를 인게임 글자 버튼에 적용했다. `ApprovalButtons`도 이것으로 그린다. 남은 개별 구현: 로비·친구·전적·홈·방 설정의 `ActionButton`(6-5), `RoomRecords`(로비와 공용, 6-5), 사운드 설정 창(FT-UI-029).

#### FT-UI-031 · 6-5-1 공통 버튼 디자인 개편
- P2 · VERIFIED(2026-12-03 사용자 최종 승인, 로컬 검증 범위) · Claude Code · 선행 6-5 사전 조사(`.qa-web/ui-audit-65`) · 레퍼런스 `docs/design/references/unified-button-system.png`(사용자 지시: 최종 승인, 시안 승인 생략)
- 범위: 모든 버튼 계열(`GemSurface`·`TableButton`·액션 바, `MetalFrame` 아이콘·글자 버튼, `design/components` `Button`·`ActionSurface`·`ActionButton`, 웹 확인 창)이 하나의 면 `FaceSvg`/`ButtonFace`를 그린다. 반경 5, 1px 샴페인 테두리, 절제된 수직 그라데이션. 폴드 루비·콜 딥그린·레이즈 골드·올인 자수정, 일반 기능 딥그린, 위험·거절 루비(올인 확인·새 경기 준비 확인의 최종 버튼 포함). 레이아웃·모달 구조·사운드 설정 기능은 바꾸지 않음. 서버 무변경.
- 상세·적용 화면·이제 쓰이지 않는 코드: [디자인 시스템 6-5-1](table-mate-design-system.md#6-5-1-공통-버튼-디자인-개편-ft-ui-031). 검증: [testing.md 6-5-1](testing.md#6-5-1-공통-버튼-디자인-개편-ft-ui-031-2026-12-02).
- 미검증: 실기기(iOS Safari·Android·설치형 PWA)의 렌더링·누름 반응, 네이티브 `Alert`(OS가 그림), 스크린리더.
- 2026-12-03 사용자 최종 승인 → VERIFIED(로컬 검증 범위). 같은 날 미사용 코드 정리: `SideMenu`·`RoomRecords`·`TableChat`·`HandReview`·`SoundSettings`의 비금속 분기와 `metal` 속성, `Gradient` 버튼 광택 분기, `tokens` `buttonBorders`·`buttonGlow`·`buttonInk`·`inkFor`, 보석 v1·v2(`GemFaceV2`·`GemGlints`·`GEM_FINISH`·`GEM_BODY_STOPS(_V2)`·`GEM_PRESSED`·`GEM_RESERVED`·`gemRim`, `GemLook`·`IconLook`의 rim·inner·gap·sheen·reflect)와 레이즈 프리뷰의 v1→v2 비교, 6-5-1로 쓰이지 않게 된 스타일·import. 테스트 이관은 testing.md 6-5-1 정리 절.

#### FT-UI-030 · 승리 상태 시각화 (6-4-5)
- P2 · IMPLEMENTED(2026-12-02, 미커밋) · Claude Code · 관련 `services/gameInformation.ts`(`winningHighlight`·`boardMark`·`holeMark`), `components/WinMark.tsx`, `PokerTable.tsx`, `PlayerPanel.tsx`(`winner-halo`)
- 범위: 승자 패널 정적 샴페인 후광·따뜻한 바탕(턴 네온과 구분, 크기·위치 변화 없음), 승리 족보 5장 강조(쓰인 카드 = 샴페인 막대, 나머지 = 어두운 막). 서버 족보 이름과 같은 경우만, 쇼다운 없이 이긴 경우·보드 미완성·확정 못 한 승자 있음 = 강조 없음. 여러 승자가 다른 보드 카드를 쓰면 보드는 그대로, 승자별 홀카드만. 서버·프로토콜 변경 없음. 화려한 연출·효과음은 8단계.
- 검증: 단위 `win-highlight.test.cjs` 7건, 브라우저 `test-ingame-ux.cjs` 단일·분할(보드 플레이)·사이드 팟 × 5화면, 다음 판 초기화, 동작 줄이기 동일. 실기기 미검증.

- 2026-12-02 6-4-6(미커밋): 막대를 카드 폭 100%·카드 아래 1px·보드 4(3)/홀카드 3px·가운데 밝은 줄과 번짐으로 바꿨다. 좌석 미니 카드는 어두운 외곽선으로 패널 테두리와 구분. "승리 카드 5장 보기" 버튼은 없애고 팟 상세에 승자별 5장을 넣었다. 보드 막대의 번짐 아래 끝이 팟 알약 테두리에 약 1px 닿는다(글자 가림 없음).

#### FT-UI-019 · 미사용 UI 코드 정리
- P3 · BACKLOG · 담당 미지정 · 선행 FT-UI-012~018(정리로 인한 충돌 방지)
- 대상 후보(분석 시점, 정적 확인): `GameScreen.tsx`의 결과 패널 분기(`panel === 'result'`·페이지 넘김. `setPanel('result')` 호출처를 찾지 못함), 쓰이지 않는 것으로 보이는 스타일(`action`·`foldAction`·`callAction`·`raiseAction`·`preset`·`input`·`allInAction` 등), `HomeScreen`·`LobbyScreen`의 쓰이지 않는 스타일 키.
- 범위: 삭제 전에 실제 참조 관계를 확인한다(전체 저장소 검색, 테스트 `testID`·문자열 검사, 구 서버 호환 분기 여부). 참조가 확인되지 않은 것만 제거한다. 남긴 것은 이유를 기록한다.
- 완료 조건: 참조 확인 결과표(대상, 근거, 삭제·보존). 타입 검사·모바일 단위·영향 E2E 회귀 없음. 기존 테스트를 삭제하거나 무력화하지 않는다.

#### FT-UI-020 · 6-5단계 홈·로비 디자인 시스템 적용

- 2026-12-03 Codex · 중복 정리 후 최종 검토 대기. 혼합·9·10인 대기방 좌석 36조합 겹침 0, 테이블 UX E2E 43/43, 액션 시각 기록 32개 동일.

- 2026-12-03 Codex · IMPLEMENTED, 사용자 최종 검토 대기. 대기방 인게임 에셋과 좌석 UI 재사용, 비게임 차콜 토큰, 생성·입장 동작과 단일 방 설정, 코드 재시도 복구. Playwright 320·360·390·430·768·1440 좌석 10개와 44px 이상 및 겹침 0 확인. 모바일 단위 176/176, 디자인 48/48, 게임 E2E 7핸드, 웹 내보내기 및 릴리스 검사 통과.
- P2 · BACKLOG · 담당 미지정 · 선행 **6-4 완료(인게임 디자인 시스템 완성)**·사용자 별도 지시 · 관련 `HomeScreen.tsx`(직접 지정 색상 25개), `LobbyScreen.tsx`(22개), `TableSeatMap`, `BuyInSheet`, `SideMenu`, `RoomSettingsEditor`
- 범위: 예전 녹색 계열(`#101C18`, `#24392C` 등)과 시스템 폰트 굵기 800 브랜드 표기를 `colors`·`typography`·`displayFont`·`Panel`·`Button`·`Icon`으로 바꿔 인게임 화면과 시각 언어를 통일한다. 로비 헤더 혼잡(메뉴·브랜드·기록·채팅·연결 상태 한 줄)도 정리한다. 기능·흐름·문구 의미는 바꾸지 않는다.
- 완료 조건: 대상 화면의 직접 지정 색상이 토큰으로 대체(예외는 기록). 320~1440 캡처. 입장·초대·착석·설정 E2E 회귀 없음.
- 2026-12-02 Claude Code · 사전 조사(상태 변경 없음, BACKLOG 유지): 실제 App 전 화면 캡처(모바일 390×844 103장, PC 1440×900 32장)와 구조·불일치·중복·숨은 기능·사운드 구성 분석을 `.qa-web/ui-audit-65/`(git 제외)에 남김. 앱 코드 무변경, 커밋 없음. 중복 UI는 보고만 했다. 미구현: 이메일 로그인·회원가입, 본인 통산 전적, 경기 기록 목록·상세, 별도 설정 화면.

### FT-BUG-018 · 홈 화면 인원 문구가 현재 정원과 다름
- P2 · READY · 담당 미지정 · 관련 `apps/mobile/src/screens/HomeScreen.tsx:109` "친구 2~6명이 모이면 홀덤을 시작할 수 있어요."
- 원인: FT-FEAT-007(착석 2~10)에서 문구를 갱신하지 않았다.
- 범위: 문구를 "친구 2~10명이 모이면 …"으로 수정한다. 같은 내용의 다른 사용자 노출 문구(웹 정적 HTML·메타·공유 문구)도 검색해 함께 확인한다. 6-4와 함께 처리하거나 단독으로 처리할 수 있다.
- 완료 조건: 노출 문구에 2~6명 표기 0(과거 검증 문서의 당시 표기는 보존). 관련 단위 테스트 갱신.

### FT-UI-021 · 카드·칩 코드 기반 컴포넌트와 비교 프리뷰
- P2 · IMPLEMENTED(프리뷰 한정) · 담당 Claude Code · 2026-11-30 KST · feature/seat-management(미커밋) · FT-UI-009(독자 에셋) 중 카드·칩 부분
- 레퍼런스: 사용자 지시 메시지에 첨부 파일이 없어 공식 컨셉 보드 `docs/design/references/table-mate-concept-board.png` 우하단 카드·칩 영역 + 지시 문구(아이보리 앞면, 클래식 서체, 푸른 뒷면, 칩 색·외곽·중앙)를 기준으로 함. 별도 레퍼런스 제공 시 대조 필요
- 범위: 신규 `ClassicCard.tsx`(CardArtwork와 같은 props), `PokerChip.tsx`(`PokerChip`·`ChipStack`), `services/chipStack.ts`(표시용 액면 분해), `PokerCards.tsx`에 선택 prop `Artwork` 추가(기본값 기존 CardArtwork, 게임 동작 무변경). 프리뷰 fixture·검증 스크립트·단위 테스트. **게임 화면·서버·프로토콜·판정·칩 계산 무변경, 테이블·좌석·액션 버튼 범위 외**
- 완료 조건(이번): 360/390/430/1440 렌더·가로 넘침 0·52장·9액면·적층·성능 상한, 타입·모바일 단위·관련 E2E 회귀. 게임 적용은 디자인 승인 후 별도 항목
- 검증 결과·판단·레퍼런스 차이: [디자인 시스템 문서 6-3-2 절](table-mate-design-system.md#6-3-2-카드칩-코드-컴포넌트-프리뷰-ft-ui-021)
- 변경 이력 2026-11-30 (2차, 사용자 검토 반영): 방향 승인. 카드 미세 조정 시안(인덱스 여백, 큰 수트 위치, 숫자 굵기 비교) 추가. 칩은 현행 유지, **1·5·25 액면 승인**. 프리뷰에 실제 테이블 이미지·`stageLayout`을 쓴 6인·10인 정적 테이블 추가. 여전히 게임 미적용. 검증: 프리뷰 61/61, 모바일 단위 136/136, 타입 0. 남은 결정: 조정안 중 굵기 선택, 게임 적용 시점
- 변경 이력 2026-11-30 (3차, 사용자 결정): 앞면은 '조정 + 숫자 굵게'(`faceTunedBold`)를 채택해 `ClassicCardArtwork` 기본값으로 지정했다. 뒷면은 격자 패턴과 중앙 스페이드를 없애고, 아이보리 테두리 안에 네이비 바탕만 남겼다. 칩과 9종 액면은 그대로 둔다. 기존 프리뷰와 6·10인 테이블 프리뷰를 갱신했으며 게임에는 적용하지 않았다. 검증: 프리뷰 62/62, 모바일 단위 136/136, 타입 0. 남은 결정: 게임 적용 시점, 커밋
- 변경 이력 2026-11-30 (4차, 사용자 최종 승인 → 게임 적용): `PokerCards` 기본 아트를 `ClassicCardArtwork`로, `RiverSqueeze`를 `ClassicCardDrawing`으로 바꿔 카드 표시 영역 전체(커뮤니티·내 카드·상대 뒷면·쇼다운·승리 5장·래빗 헌팅·리버 스퀴즈·복기)를 통일했다. 좌석·내 베팅을 미니 `ChipStack` 알약(높이 20, 14px 칩, 최대 2열×4개, 금액 문구·칩/BB 전환 유지)으로 바꿨다. `stageLayout`의 칩 충돌 기준을 58×18에서 84×20으로 조정하고, 회피 대상에 내 영역·다른 좌석·먼저 놓인 알약·화면 밖을 추가했으며, 옆 좌석의 위·아래 알약은 바깥 가장자리에 맞춘다(`betAlign`, 추가 필드). 게임 로직·프로토콜·판정·정산·카드 크기·배경·좌석 위치·패널·액션 버튼은 무변경. 칩 이동 애니메이션은 8단계(FT-ANIM-005). 북마크는 5단계 결정으로 미구현이라 대상 없음
  - 검증(Windows Node 24.19.0): 타입 0, 서버 단위 416/416, 모바일 단위 138/138(신규 `table-stage-bets.test.cjs`, 기존 VM 스텁 4개 파일에 신규 import 스텁만 추가), 웹 export·릴리스·Pages 검사 통과. E2E input·game·seat 통과, betting 30, capacity 26, table-ux 43, information 25, social 42, review-focus 통과, 카드칩 프리뷰 62/62, 실서버 인게임 캡처 43장 레이아웃 문제 0
  - 신규 `scripts/test-ingame-card-chip.cjs`(실제 GameScreen + 합성 상태, 2~10인 × 320/360/390/430/768/1440, 최대 베팅 1,000,000·긴 닉네임·전원 동시 베팅·올인·사이드팟·런아웃·쇼다운·래빗·복기·BB 전환): 변경 전 126장 중 25장 겹침 → 변경 후 1장. 남은 1장(320px 6인 사이드팟, 팟 기여 2줄 상태 좌석과 베팅 알약 접촉)은 변경 전에도 있던 것
  - 실패 2건은 HEAD 소스로 되돌려 재현해 기존 결함으로 분리: FT-BUG-019(디자인 시스템 320px 라벨), FT-BUG-020(P2 카드 겹침 기준)
- 변경 이력 2026-11-30 (Codex 독립 검증 → 로컬 검증 범위 완료): 신규 치명적 문제 없음. 카드 적용 누락과 칩 금액 오류 없음. 서버·프로토콜·게임 로직 변경 없음. 타입 0, 모바일 단위 138/138. 극단 상황 검사 126장 중 겹침 1장(기존 320×568 6인 사이드팟, 이 때문에 종료 코드 1), 기능 확인 5/5. Codex는 사용량 제한으로 나머지 E2E와 전체 스크린샷 검토를 생략했다(해당 범위는 Claude Code 실행 결과만 있음). 사용자 지시로 상태를 VERIFIED(로컬 검증 범위)로 바꾸고, 실기기·설치형 PWA 검증은 9단계 FT-TEST-013으로 넘긴다. 남은 겹침은 FT-UI-016(6-4)에 등록했고, FT-BUG-019·020은 기존 결함으로 유지한다.

### FT-BUG-019 · 디자인 시스템 검사의 320px 액션 라벨 한 줄 조건 실패
- P2 · BACKLOG · 담당 미지정 · 2026-11-30 Claude Code 발견(FT-UI-021 회귀 실행 중) · 관련 `scripts/test-design-system.cjs`, `design/components.tsx`
- 증상: Windows Node 24.19.0 + Chrome에서 `node scripts/test-design-system.cjs` 실행 시 "320: action labels stay on one line"에서 2회 연속 실패했다. 이 테스트의 입력(`apps/mobile/src/design/*`, `design-system-fixture.jsx`, 스크립트)은 FT-UI-021에서 변경하지 않았으므로 이전 커밋(6-3-1 `4091fff` 버튼 마감 또는 Windows 서체 렌더링)에서 비롯됐을 수 있다. 6-3-1은 Linux VM에서만 통과 기록이 있다.
- 완료 조건: 320px에서 라벨 높이를 측정해 원인(서체·자간·패딩)을 확인하고 수정하거나 기준을 재검토한다. 기존 검사를 약화하지 않는다.
- 변경 이력 2026-11-30: FT-UI-021 게임 적용 후 다시 실패. 카드·칩 소스 4개를 HEAD 버전으로 되돌린 상태에서도 같은 조건으로 실패해 이번 변경의 회귀가 아님을 확인했다. 지시대로 버튼은 수정하지 않았다.

### FT-BUG-020 · P2 브라우저 검사의 쇼다운 카드 겹침 판정
- P3 · BACKLOG · 담당 미지정 · 2026-11-30 Claude Code 발견(FT-UI-021 회귀 실행 중) · 관련 `scripts/test-p2-browser.cjs`, `components/PokerTable.tsx`
- 증상: Windows Node 24.19.0에서 `node scripts/test-p2-browser.cjs`가 1366px·2인 쇼다운에서 "overlapping cards"로 실패한다. 겹친 쌍은 한 좌석의 공개 미니 카드 2장(폭 18px, 3.6px 겹침)으로, `PokerTable`의 의도된 -20% 겹침 배치다. HEAD 소스에서도 같은 실패가 재현돼 FT-UI-021 회귀가 아니다
- 완료 조건: 같은 좌석 카드 쌍의 의도된 겹침을 검사 기준에서 어떻게 다룰지 결정한다(검사 약화 여부는 사용자 확인 필요)

### FT-BUG-021 · 320px·8인 베팅 알약이 팟 표시를 덮음
- P3 · BACKLOG · 담당 미지정 · 2026-11-30 Claude Code 발견(6-4-1 배치 검토) · 관련 `services/tableStage.ts`
- 증상: 현재 게임의 `stageLayout`에서 320px·상대 8명일 때 좌측 두 번째 좌석은 베팅 알약을 둘 빈 위치가 없다. 이 경우 안쪽(오른쪽)으로 되돌아가 팟 표시 영역을 덮는다. 기존 `table-stage-bets.test.cjs`는 팟을 검사하지 않아 통과했다
- 참고: 6-4-1 프리뷰 경로(`podOf` 지정)에는 "가장 덜 가리는 위치" 선택을 넣었지만, 게임 배치를 바꾸지 않기 위해 게임 경로에는 적용하지 않았다
- 완료 조건: FT-UI-022 게임 적용 때 같은 선택 규칙을 게임에도 적용할지 결정하고, 단위 테스트에 팟 영역 검사를 추가한다

### FT-BUG-022 · 최대 인원 E2E의 턴 발광 애니메이션 중 간헐 실패
- P2 · BACKLOG(결정 필요) · 담당 미지정 · 2026-11-30 Claude Code 발견(FT-UI-022 회귀 실행 중) · 관련 `scripts/test-capacity-e2e.cjs`, `components/PlayerPanel.tsx`
- 증상: `node scripts/test-capacity-e2e.cjs`가 폴드 반복 단계에서 `getByRole('button', { name: /^폴드/ })`가 비활성 "폴드 예약"으로 30초 동안 남아 시간 초과로 실패한다. 그 페이지의 상태에는 이미 자기 차례(`legal`)가 들어와 있는데 화면 갱신이 따라가지 못한다.
- 원인 확인(Windows, Chrome headless):

  | 조건 | 결과 |
  | --- | --- |
  | HEAD 소스 | 3/3 통과 |
  | FT-UI-022 정적 강화 발광 | 3/3 통과 |
  | 호흡만 켬 | 2/3 통과 |
  | 채택안(호흡 + 회전) | 약 50% 통과 |

  한 Chrome 안에서 21개 페이지가 동시에 계속 돌아가는 발광 애니메이션을 소프트웨어로 합성하면서 렌더링이 밀리는 것으로 본다. 한 페이지의 메인 스레드 시간은 5초당 약 60~75ms(HEAD 약 37ms)로 낮다. 실기기는 기기마다 GPU가 따로 있으므로 이 환경과 다르다.
- 기존 테스트는 고치지 않았다. 선택지:
  - (1) 이 테스트의 브라우저 환경을 "동작 줄이기"로 설정해 정적 대체 화면으로 검사한다(검사 항목은 그대로).
  - (2) 여러 페이지를 동시에 띄우는 테스트 환경을 저사양 신호로 보도록 조건을 추가한다.
  - (3) 현재 상태를 유지한다.
- 완료 조건: 사용자 결정 후 3회 연속 통과
- 완료 2026-11-30 (사용자 승인): 로컬 검증 완료로 처리한다(capacity E2E 6/6 연속 통과, 테스트 무수정). 실기기 체감은 FT-TEST-013에서 확인한다.
- 변경 이력 2026-11-30 (사용자 지시: 테스트 조건 변경·동작 줄이기 강제·저사양 판정 우회 없이 성능을 보완):
  - 측정(`node scripts/test-player-panel-load.cjs`, 신규): 10인 게임 화면 21개를 한 headless Chrome에 띄우고, headless Chrome 프로세스의 CPU와 모든 페이지의 메인 스레드 시간을 8초 동안 잰다.

    | 조건 | Chrome CPU (코어·초/초) | 메인 스레드 합계 (ms/s) |
    | --- | --- | --- |
    | 부드러운 CSS 애니메이션 | 1.57 | 253 |
    | 정적 강화 | 0.04 | 168 |
    | 단계형(최종) | 0.26 | 215 |

    턴 표시 지연은 모든 경우 6~11ms였다. 비용은 대부분 매 화면 갱신마다 새 프레임을 합성하는 데서 나왔다(소프트웨어 합성).
  - 조치(`PlayerPanel.tsx`, 웹):
    - 호흡과 회전을 단계형 타이밍으로 바꿨다(`GLOW_STEPS`: 호흡 반주기 10단계 약 8회/초, 회전 1바퀴 48단계 약 15회/초). 값이 바뀔 때만 다시 그린다.
    - 색·크기·글로우 3겹·그림자·세기는 그대로다. 그림자는 정적인 패널 상자에만 있고, 애니메이션은 opacity·transform만 바꾼다.
    - 화면이 보이지 않으면(`document.visibilityState`, 네이티브는 `AppState`) 장식용 움직임만 멈추고, 다시 보이면 현재 상태로 다시 시작한다.
    - 동작 줄이기·저사양 대체는 그대로다.
  - 검증:
    - `test-capacity-e2e.cjs`를 테스트 수정 없이 같은 조건으로 6회 연속 실행해 6/6 통과(26/26)했다.
    - `test-player-panel-game.cjs` 13/13: 단계형 CSS, 숨김 시 회전·호흡 정지, 숨긴 동안에도 턴·타이머가 서버 상태를 따름, 복귀 후 현재 액터에게만 발광.
    - 패널 프리뷰 88/88, 모바일 단위 148/148, 타입 0.
  - 미검증: 실기기(특히 저사양 Android)의 단계형 움직임 체감, 설치형 PWA 백그라운드 전환

### FT-UI-025 · 6-4-6 좁은 화면 극단 상황 베팅 알약 겹침
- P2 · BACKLOG · 담당 미지정 · 2026-11-30 사용자 지시로 등록 · 관련 `services/tableStage.ts`, `PokerTable.tsx`(BetPill), `PokerChip.tsx`
- 현상: FT-UI-022 패널 적용 후 극단 상황 검사(`node scripts/test-ingame-card-chip.cjs`)에서 320px·10인(임시 허용), 320px·9인, 360px·7인일 때 베팅 알약이 이웃 좌석의 카드 뒷면이나 다른 알약에 닿는다. 모든 좌석이 동시에 5~7자리 금액을 건 경우다.
- 원칙: 검사 허용 범위를 늘려서 처리하지 않는다. 이번에는 레이아웃을 추가로 바꾸지 않았다.
- 검토할 공통 대응: 좁은 공간에서 칩 그림 크기·열 수·적층 수를 줄이기(예: 1열·3개), 실제 금액 폭을 배치 계산에 반영하기(현재는 84px 추정)
- 완료 조건: 2~10인 × 320/360/390/430/768/1440 극단 상황 검사의 베팅 겹침 0, 금액 문구는 잘리지 않음
- 변경 이력 2026-11-30 (사용자 지시: 테이블 밖 베팅 문제와 함께 앞당겨 해결):
  - 원인: 기존 배치(`stageLayout`의 좌석별 4방향 후보)는 화면 경계와 카드·팟·좌석만 피했고 펠트 경계를 몰랐다. 그래서 옆·아래 좌석의 베팅이 위/아래/바깥쪽 후보로 가면 레일이나 테이블 밖에 놓였다. 충돌 계산도 추정 폭(84px)을 썼다. 변경 전 극단 상황 검사에서 126장 중 54장에 문제가 있었고, 대부분 펠트 밖 베팅이었다.
  - 펠트 데이터: 테이블 이미지의 초록 펠트 픽셀을 행별로 측정해 레일 안쪽 10px 볼록 다각형을 만들었다(`TableSkin.felt`, 정규화 좌표, 35점).
  - 배치(신규 `services/betPlacement.ts`):
    - 자기 좌석 주변 격자(반경 약 1.6 좌석 폭)를 탐색한다. 좌석에 가깝고 보드 중심 쪽일수록 좋으며, 좌석 뒤쪽은 쓰지 않는다.
    - 위치 조건: 칩·금액 알약의 네 모서리가 모두 펠트 안에 있어야 한다. 커뮤니티 카드, 실제 폭으로 잰 팟 알약, 좌석 패널 줄과 카드 뒷면, 내 영역(카드·패널), 다른 베팅과 겹치지 않아야 한다. 자기 좌석 패널까지가 다른 좌석이나 내 베팅 자리보다 가까워야 한다(혼동 방지).
    - 크기: 알약 폭은 금액 문구 폭과 칩 열 수로 실제와 같이 계산한다. 공간이 부족하면 큰 더미(14px·2열×4) → 작은 더미(12px·1열×3) → 칩 1개(11px) → 금액만(칩 그림 없음) 순서로 줄인다. 금액 글자 크기 10px는 줄이지 않는다.
    - 배치 순서: 좌석 순서, 자리가 가장 적은 좌석 먼저, 실패 좌석 먼저 중 가장 좋은 결과를 쓴다. 빈 자리가 없는 베팅은 모든 배치 뒤에 펠트 안에서 가장 덜 가리는 위치(최선 노력)에 둔다.
    - 결과는 입력별로 캐시해 1초 타이머 재렌더 때 다시 계산하지 않는다.
  - 화면: `PokerTable`의 베팅(좌석, 내 베팅, 팟 기여)은 이제 테이블 좌표에 그린다(`TableBets`). 테이블 배경·패널·액션 버튼·금액 계산은 무변경이다.
  - 검증(Windows Node 24.19.0):
    - 극단 상황 126장 중 문제 2장(변경 전 54장)이고, 펠트 밖 베팅은 0이다. 펠트 검사를 두 인게임 스크립트에 추가했다(`scripts/felt-check.cjs`).
    - 실서버 캡처 43장 문제 0(펠트 검사 포함).
    - 단위 `bet-placement.test.cjs` 5건: 2~10인 × 6개 폭 × 3가지 금액에서 모두 펠트 안이다. 일상 금액은 320px·9~10인 외 모든 좌석이 정상 배치된다.
    - 모바일 단위 153/153, 타입 0. E2E game·seat·betting·capacity 26·table-ux·information 25·social 42 통과.
  - 남은 예외: 320px·9~10인에서 아래 모서리 두 좌석은 패널과 내 카드, 위 좌석 사이 공간이 알약보다 작아 빈 자리가 없다. 이 경우에도 펠트 안에 두지만, 모두 큰 금액을 걸면 이웃 베팅과 겹친다(`bets-9p-320`, `bets-10p-320`).
  - 칩 이동 애니메이션: 기존 코드에 없다(8단계 FT-ANIM-005). 이제 각 베팅의 시작점(좌석)과 도착점(테이블 좌표의 알약 위치)이 정해져 있어 이후 애니메이션의 기준으로 쓸 수 있다.
- 결정 2026-11-30 (사용자):
  - 현재 배치 알고리즘을 채택한다. 모든 베팅은 펠트 안에 두고, 공간이 부족하면 칩을 줄이거나 금액만 보여 준다.
  - 이 항목은 완료 처리하지 않는다. 남은 문제(320px·9~10인 아래 모서리 좌석의 베팅 겹침)는 알려진 미해결 사항으로 6-4-6 또는 7단계 좌석 레이아웃 최적화(FT-UI-008)에서 해결한다.
  - 완료 조건: `bets-9p-320`·`bets-10p-320` 극단 상황에서도 베팅 겹침 0, 펠트 밖 0.

- 2026-12-02 해결(6-4-6, 미커밋): 남은 예외(320px 9·10인 아래 모서리)의 원인은 내 영역 전체(패널 폭 직사각형)를 장애물로 둔 것이었다. 홀카드 두 장(+상승 6px·막대 6px), 족보 줄, 패널 줄로 나눠 홀카드 옆 펠트를 쓰고, 축소 단계 끝에 짧은 금액(1M 등, 칩 모드)을 더했다. 극단 상황 126장 문제 0, 단위 검사에서 2~10인 × 6화면 팟·베팅 겹침 0, 320px 9·10인 모든 좌석 배치.

### FT-BUG-017 · 리버 비공개 검사 전체 JSON 부분문자열의 간헐 실패
- P2 · **VERIFIED(2026-12-08 사용자 승인, Codex 독립 검증 PASS: 13d 고정 id 100/100·유출 주입 5종 검출)** · 2026-11-29 Codex 발견. apps/server/test/runout.test.ts:39.
- 2026-12-08 원인 확정·수정: 핸드 id(UUID)에 `13d`가 들어가면 전체 JSON 부분문자열 검사가 오탐(id를 `0000013d-…`로 고정하면 기존 검사 9개 중 1개 실패로 재현). 전체 응답을 구조적으로 순회해 값이 정확히 `13d`인 카드 위치만 찾는 `cardPaths`로 교체(리더·관전자는 0곳, 패자는 `$.runout.card` 1곳). 새 회귀: `13d` 포함 id는 통과, 보드·runout·다른 플레이어 홀카드·임의 중첩 필드에 넣은 실제 유출은 모두 검출. 30회 반복(일반·13d id 고정) 통과, 고의 결함(전원 공개·추가 필드 유출)에서 실패 확인. 상세 [testing.md 7-1 후속](testing.md). 첫 전체 서버 실행 415/416, 무수정 재실행416/416.
- 실제 card 필드 검사 통과 후 JSON 전체에 13d 포함 여부 검사에서 실패. 랜덤 UUID id까지 검색하는 검사 오탐 가능성(해당 실행 원인 확정 아님). 제품/테스트 수정 안 함.
- 완료 조건: 실패 응답의 필드별 원인 재현·검증 후 비공개 카드 유출을 정확히 검출하는 검사로 보완. 별도 서버 테스트 작업으로 수행. 근거: [6-2 보고서](table-mate-design-system.md).

### FT-BUG-029 · 시간 갱신으로 인한 App 루트·게임 화면 리렌더링 (7-2-1)
- P2 · **VERIFIED(2026-12-08 사용자 최종 승인 · Codex 독립 검증 PASS · 로컬 검증 범위 · 실기기 미측정)** · 2026-12-08 Claude Code 구현 · 기준 `1ea3831`. R656-03(전체 리렌더링)·R71-04의 렌더링 관련 개선은 이 항목으로 완료 처리(오디오 초기화는 7-2-2, 진단 로그는 7-2-3 범위로 미착수). 원 발견: R656-03(전체 리렌더링, decisions.md 6-5-6 후속 이월 목록에서 7단계로 이월), R71-04(7-2-1 지시서 기준, 저장소 문서에 원문 없음).
- 원인(HEAD 코드·측정 확인): ① `useGameAudio`의 `now` 상태를 250ms마다 갱신 → 훅을 부르는 App `Screens`가 손이 없는 화면(로그인·홈·친구·전적·프로필·방 설정·대기실)까지 초당 4회 렌더. ② 같은 tick마다 연결이 없으면 `CardPresentation.restore`가 같은 내용의 새 상태를 내보내 추가 렌더(홈 30초 243회). ③ `GameScreen` 자체 250ms 시계(웹은 벽시계 초 경계, 네이티브는 매 tick)가 테이블·좌석 전체를 렌더(정적 게임 GameScreen 초당 5회).
- 수정: `useGameAudio` 시간 상태 제거 — 시간 기반 효과음(차례 5초 경고·다음 판 셔플) 검사는 250ms마다 최신 클로저를 직접 호출하고, 손이 보이고 앱이 전경일 때만 돈다(복귀·새 스냅샷은 즉시 검사). `CardPresentation.restore`는 이미 보이는 상태와 같으면 아무것도 내보내지 않음. 신규 `hooks/useDisplayClock.ts`: 표시 값(남은 차례 초·다음 판 초·리버 째기 초·반응 쿨다운)을 렌더 시점 현재 시각으로 계산하고, 250ms 검사에서 표시 값이 바뀔 때만 다시 그림, 백그라운드에서는 그리지 않고 복귀 즉시 갱신. `GameScreen`이 이 훅 사용. 16ms 재생 tick·서버·UI·문구·애니메이션 속도·사운드 정책·memo 추가 없음.
- 정확도: 표시 초는 값이 바뀐 뒤 250ms 안에 반영(웹은 기존 최대 약 1초 늦음 → 250ms, 네이티브는 기존과 같음). 턴 게이지·색은 정수 초 기준이라 같은 프레임을 그림.
- 검증·측정: [testing.md 7-2-1](testing.md#2026-12-08-7-2-1-ft-bug-029-app-루트-렌더링-최적화-claude-code). 측정 스크립트 `scripts/measure-client-render.cjs`(7-2-6 재사용), 회귀 `apps/mobile/test/render-clock.test.cjs`.
- 미검증: 실기기(iOS Safari·Android·설치형 PWA)·네이티브 앱·저사양 기기, Expo export 빌드 자체, 실제 탭 숨김 타이머 제한, React 개발 모드 측정.
- 검증 자료 보존본: [verification/7-2-1](verification/7-2-1/README.md).
- 완료(2026-12-08): Codex 독립 검증 PASS(관련 테스트 72/72·독립 검사 8/8·TypeScript·Expo web export·ABBA 5장면 재측정) + 사용자 최종 승인 → VERIFIED. 실제 모바일 개선은 FT-TEST-013 실기기 측정 전까지 확정하지 않음. 최종 수치·한계는 [testing.md 최종 요약](testing.md#7-2-1-최종-검증-요약마감-2026-12-08-ft-bug-029-verified).

### FT-BUG-030 · 오디오 초기화·자원 관리·유휴 scheduler 실행 비용 (7-2-2)
- P2 · **VERIFIED(2026-12-09 사용자 최종 승인 · Codex 최종 CONDITIONAL PASS · 잔존 위험 승인 · Windows·로컬 Chrome·실제 React 로딩 모형·집중 회귀 검증 범위 · 실기기 미검증)** · 2026-12-08 Claude Code 구현 · 기준 `cc40c81`. 원 발견: R71-11(7-1 사전 조사, 저장소 문서에 원문 없음 — 지시서 기술과 HEAD 코드로 조사), 7-2-1 후속(오디오 초기화는 7-2-2로 분리).
- 원인(HEAD 코드·측정 확인): ① `useGameAudio`가 App 루트에서 `useAudioPlayer` 16개를 무조건 생성 → 로그인·홈·친구·전적·음소거 상태에서도 웹 오디오 요소 16개·16요청 1,221KB(고유 파일 11개), 게임 밖에서 쓰는 소리 없음. ② 16ms `setInterval(scheduler.tick)`이 App 마운트부터 항상 동작(분당 약 3,750회, 모의 백그라운드 10초 628회).
- 수정: 신규 `services/audioPlayers.ts`(`AudioPlayerPool`: 효과음별 1개 동기 생성·중복 불가·생성 실패 재시도·일괄 해제). `useGameAudio`는 `createAudioPlayer`로 방에 처음 들어갈 때(소리 켜짐) 16개 준비 → 퇴장 후에도 재사용 → 계정 변경·unmount에서 해제, 음소거로 입장하면 소리를 켤 때 준비. `AudioScheduler`는 선택적 `TickTimer`로 대기·재생 cue가 있을 때만 16ms tick(없으면 즉시 정지, `dispose`). `App.tsx`가 `!!room.room`·`account.user?.id` 전달. 사운드 정책·자산·볼륨·레인·카드 공개·silent restore·애니메이션·UI·서버 무변경, 신규 의존성 없음.
- 해제 방식 결정: 방 퇴장마다 해제(1차안)는 재입장마다 1,221KB를 다시 받음(10회 누적 13.4MB, 304 재검증 0)으로 측정돼 폐기, 재사용 방식 채택(10회 누적 1.2MB). 대가: 첫 방 입장 이후 홈에서도 16개 유지(변경 전과 같은 수).
- 결과(웹 headless 측정): 게임 밖 화면 오디오 요소 16→0·요청 1,221KB→0·16ms 호출 분당 3,749→0·CPU proxy 0.20%→0.03%, 대기실·정적 게임 16ms 호출 3,749→0, 진행 게임은 소리가 계속 나므로 약 3%만 감소. 연속 효과음 지연 변화 없음. **입장 직후 수십 ms 안에 핸드가 시작되는 최악 조건에서 첫 배분음이 로딩 중 요청돼 수신→재생 이벤트 중앙값 71.7→93.4ms(+22ms, 누락 없음).** 상세 [testing.md 7-2-2](testing.md#2026-12-08-7-2-2-ft-bug-030-오디오-초기화자원유휴-tick-최적화-claude-code).
- 검증: TypeScript · 모바일 214/214(신규 `audio-init.test.cjs` 16) · 서버 514/514 · Expo web export · E2E 5종 · 고의 결함 8/8 검출. 기존 `render-clock.test.cjs` 타이머 기대값 5곳은 항상 켜져 있던 16ms tick 제거에 맞춰 더 엄격하게 변경(testing.md에 목록).
- 측정 도구(7-2-6 재사용): `scripts/measure-client-render.cjs --audio`(·`--lifecycle`·`--audio-compare`). 검증 자료 보존본 [verification/7-2-2](verification/7-2-2/README.md).
- 미검증: iOS Safari(제스처 제한)·Android·설치형 PWA·네이티브 앱 청취와 플레이어 로딩 시간, 실제 탭 숨김, 오디오 메모리(디코딩 버퍼·네이티브). 추가 개선 후보: 준비 시점 앞당기기(입장 요청 시), 첫 핸드 소리 우선 생성, 같은 파일 요청 공유(deal-user 5회·bet-user 2회, `preloadAsync`), 장시간 방 밖 유휴 시 해제, 같은 레인 플레이어 공유(8단계 FT-ANIM-018 검토 대상).
- **R722-01~03 보완(2026-12-08 Claude Code, Codex 독립 검증 FAIL 후속, IMPLEMENTED 유지):** ① R722-01 생성 실패 격리: `AudioPlayerPool.get`은 예외를 던지지 않고 실패를 저장하지 않으며 효과음별 back-off(200ms→×4→최대 30s) 전에는 재시도하지 않음, 경고는 실패 묶음당 1회. `AudioScheduler`는 player 획득 실패를 "준비 안 됨"으로 처리(기존 500ms stale). 실제 App 17회 연속·일시·파일 영구·전체 영구·해제 후 복구 5조건 모두 게임 표시·액션 진행·pageerror 0(1차는 5조건 모두 화면 timeout, HEAD도 시작 시 생성 실패면 중단). ② R722-02 방 만들기·입장·초대 요청 시 `prepareRoom`으로 단계 생성 시작, 생성 순서 첫 핸드 우선(deal·myTurn→액션→공개→결과), 요청 없는 경로는 2개만 즉시·나머지 task당 1개. 로딩 800ms 모형: 요청 선행 ≥300ms면 재생, 미만·요청 없는 콜드 경로(복원·진행 중 입장 직후 100ms 액션)는 500ms 한도상 재생 불가로 남음(HEAD 대비 잔여 위험). ③ R722-03 첫 대기실 응답 HEAD 24.4/23.0 · 1차 109.7/126.7 · 보완 26.0/26.0ms. 홈 0개·재입장 누적 16요청·계정 해제 유지. 모바일 219/219·고의 결함 19/19·export·game E2E PASS. 근거 [testing.md R722](testing.md#2026-12-08-7-2-2-r722-0103-보완-codex-독립-검증-fail-후속-claude-code).
- **R722-R2-01 보완(2026-12-08 Claude Code, Codex 2차 재검증 후속, IMPLEMENTED 유지):** 입장 실패·취소 후에도 분할 준비가 16개까지 계속되던 결함 수정. App이 입장 요청 진행 상태(`entering`)를 넘기고 hook이 요청 번호로 준비 작업 수명을 묶어, 방 없이 요청이 끝나면 `pool.stopPreparing()`(생성된 것은 계정 단위 유지), 방이 나타나면 방 effect가 인수. 실제 App: 잘못된 코드 6→6·연결 취소 0→0(보완 전 6→16·0→16), 이후 실제 게임 입장 누적 16·재생·pageerror 0. R722 때 실수로 빠진 정상 hook 검사 2개 복원, 신호 없는 failure/cancel 테스트를 실제 신호 검사로 교체. 모바일 225/225·결함 23/23. 근거 [testing.md R2](testing.md#2026-12-08-7-2-2-r722-r2-01-보완-codex-2차-재검증-후속-claude-code).
- **최종 마감(2026-12-09, 사용자 승인):** Codex 최종 집중 재검증 R722-R2-01 PASS·7-2-2 전체 CONDITIONAL PASS를 수용하고 잔존 위험을 승인해 VERIFIED. 판정: R722-01 PASS · R722-02 사전 준비 개선 및 잔존 위험 승인(모든 플랫폼에서 완전 해결 아님) · R722-03 PASS(Codex 첫 대기실 응답 HEAD 27.8 → 27.4ms) · R722-R2-01 PASS · 기존 정상 테스트 2개 복원(assertion 19/19 동일) · FT-BUG-029 회귀 없음. 최신 코드 결과: Claude 모바일 225/225·TypeScript·diff --check, Codex 최종 집중 67/67·독립 결함 3/3 검출·실제 App 실패·취소·재입장·경쟁 조건 PASS·unmount 후 플레이어·timer 0(서버 514/514는 1차 구현 때 Claude 실행, 이후 서버 무변경). 승인한 잔존 위험: 콜드 로딩 첫 효과음 생략 가능, back-off 최대 30초 중 생략 가능, iOS Safari 자동재생·iOS/Android·PWA·네이티브 실기기 미검증 → [실기기 체크리스트 10절](seat-playtest-checklist.md#10-효과음오디오-7-2-2-후속-실)(7-5, 미실행). 누락이 잦거나 복구 지연이 실제 플레이에 영향을 주면 추가 개선 대상으로 등록. 근거 [testing.md 최종 요약](testing.md#7-2-2-최종-검증-요약마감-2026-12-09-ft-bug-030-verified).
- **CI(2026-12-09):** GitHub Actions(`79249e0`): Check project PASS(run 48195322229 — TypeScript·서버 514/514·모바일 225/225·Expo export(dist·dist-web)·Pages 릴리스 검증) · Verify server image PASS(run 48195323115). 실제 배포 미발생(Railway 운영·테스트 저장소 트리거 0·마지막 배포 변화 없음, Cloudflare Pages는 Preview 기록 Idle·빌드 미실행, Production `deploy/web-staging` `e230511` 유지). FT-BUG-030 VERIFIED 유지, 7-2-3 착수 대기.
- 완료 조건: Codex 독립 검증 → 사용자 승인 → VERIFIED. 커밋·push는 별도 승인.

### FT-BUG-031 · 진단 로그 발생량·생성·직렬화 비용 (7-2-3)
- P2 · **IMPLEMENTED(2026-12-09 Claude Code · Codex 독립 검증 FAIL → R723-C 보완 · Codex 재검증·사용자 승인 대기 · Windows·로컬 Chrome·로컬 서버 측정 범위 · 실기기·운영 로그 수집량 미측정)** · 기준 `1eff37c`. 원 발견: R71-12(7-1 사전 조사, 저장소 문서에 원문 없음 — 지시서 기술과 HEAD 코드로 조사), 7-2-1 `client_board_restore` 반복 관찰.
- 원인: 서버 `lobby.ts` 연결 진단이 요청마다 3줄·app ping마다 5줄·transport ping/pong마다 2줄을 항상 stdout에 출력. 클라이언트 `RoomClient` heartbeat 5초마다 5줄·요청마다 2줄, `useGameAudio` 효과음마다 2줄을 항상 console에 출력. 장애 중 1초 재시도마다 6줄 반복. timing 옵트인 시 250ms 복원마다 `client_board_restore`.
- 수정: 수준 정책 debug/info/warn/error(공통 `LogLevel`). debug는 기본 꺼짐 — 서버 `DEBUG_LOG=1`, 앱 `EXPO_PUBLIC_DEBUG_LOG=1` 또는 웹 localStorage `friends-table.diagnostics.debug`=1(기존 game-timing 스위치와 같은 방식, UI·원격 제어 없음). 호출부 가드로 꺼진 줄의 객체·직렬화 0. 1초 이상 지연(큐·인증·왕복·타이머·전송 대기)은 기본에서도 warn. 이상 종료·인증 거부·rate limit은 warn. 장애 재시도는 1~3번째·10번째마다만 출력하고 종료 시 `client_retry_summary` 1회. `client_board_restore` 동일 보고 1회. 정산·`room_error`·저장 실패·seat 이벤트·서버 timing·오디오 생성 실패/복구(FT-BUG-030) 로그는 변경 없음. 게임 로직·snapshot·카드 복원·재시도 동작 변경 없음.
- 결과(ABBA): 서버 줄/분 6인 진행 895→11·10인 1,201→8·멀티룸 4,486→37·재접속 927→53, 클라이언트 console/분 6인 진행 644→0·대기실 60→0·장애 360→42. 처리량 동일. CPU·event loop·script 시간 의미 있는 차이 없음(한 줄 약 2.5µs).
- 검증: TypeScript · 서버 528/528(신규 `diagnostic-log-level.test.ts` 14) · 모바일 225/225 · Expo web export · E2E 4종 · `git diff --check` · 고의 결함 12/12 검출. 기존 테스트 2건은 debug 체인 단정 유지(`debugLog: true`), 수준 단정 강화.
- 측정 도구(7-2-6 재사용): `scripts/measure-server-logs.cjs`(신규), `scripts/measure-client-render.cjs --logs`. 검증 자료 [verification/7-2-3](verification/7-2-3/README.md).
- 정책 영향: 7-3 heartbeat 상관 분석 절차([multiplayer-heartbeat-followup.md](multiplayer-heartbeat-followup.md))는 debug 스위치 필요. 운영 Railway 변수 설정은 별도 승인. 일부 이벤트 level info→warn.
- 미검증: 실기기(Android logcat·iOS Safari·설치형 PWA)·네이티브, 운영 Railway 로그 수집량·비용.
- **Codex 독립 검증(2026-12-09): FAIL** — 신규 23건 중 10건 실패(C01 7·C02 2·C03 1). 기존 집중 198/198·독립 결함 6/6 PASS.
- **R723-C 보완(2026-12-09 Claude Code):** C01 모든 최종 종료 경로(취소·방 없음·인증 거절·세션 대체·최종 거절·소켓 생성 예외·재시도 창 만료·dispose)에서 장애를 정확히 1회 종료·즉시 초기화, outcome 구분, 기간은 실제 종료 시각까지(취소 후 유휴 제외), 오래된 소켓은 기존 generation 검사로 차단. C02 장애 안 첫 원인(event·reason·failureCategory·close code·level 정규화 키)은 기본 모드에서도 즉시 기록, 같은 원인 반복만 억제, 장애당 고정 16칸·종료 시 초기화, `suppressed`=생략된 로그 줄 수. C03 검토: 핸드 ID UUID·보드 덧붙이기만·보드 변경 전이마다 revision 증가로 키 충돌 없음(제품 무변경, 불변성·경계 테스트 추가). C04 → FT-BUG-032 등록. 검증: TypeScript · 신규 `diagnostic-outage-lifecycle.test.ts` 27/27 · 집중 121/121 · 서버 555/555 · 모바일 225/225 · Expo export · `git diff --check` · 결함 R723-C 6/6 + 기존 12/12 · 실제 App 장애 수명(기본·디버그) · Codex 독립 테스트 14/15(C03 경계 1건 의도). 근거 [testing.md R723-C](testing.md#7-2-3-보완-r723-c01c04-2026-12-09-codex-독립-검증-fail-후-claude-code)·[검증 자료 13절](verification/7-2-3/README.md#13-r723-c01c04-보완-codex-독립-검증-fail-후-2026-12-09).
- **Codex 2차 검증(2026-12-09): FAIL** — C01 PASS. C02: R2-01 16칸 원인표가 재시도 수명 이벤트와 장애 원인을 함께 담아 실제 정규화 원인열(native 실패 분류 6종·서버 닫힘 사유·AUTH_UNAVAILABLE)로 채워진 뒤 14번째 시도의 첫 TLS WARN 누락, R2-02 오래된 소켓의 onerror·onclose가 현재 원인표를 채워 현재 소켓의 첫 오류 출력 억제. C03 정상 protocol 수용(인위적 입력 1건 FAIL 유지), C04 BACKLOG 확인.
- **R723-R2 재보완(2026-12-09 Claude Code):** 원인 판별을 유한 분류의 고정 비트셋으로 교체(재시도 수명 5·소켓 오류 8·timeout 15·연결 손실 15·닫힘 220 = 263원인 × 수준 4, `Uint32Array(33)`, 목록 밖 값은 "그 밖" 칸 하나) — 저장 공간 포화가 없어 새 WARN·ERROR가 생략되지 않음. 요약 `causes` = 서로 다른 원인 수, `untracked` 폐지. 오래된 소켓(`stale`) 줄은 현재 장애 상태를 바꾸지 않고 시도 규칙으로만 출력(디버그 전부). C03 계정 변경 설명 정정. 근거 [검증 자료 14절](verification/7-2-3/README.md#14-r723-r2-0102-c02-재보완-codex-2차-검증-fail-후-2026-12-09).
- **Codex 최종 검증(2026-12-09): CONDITIONAL PASS** — R2-01 PASS(1,052 비트 인덱스 전수·전체 word 경계), R2-02 PASS(stale 전후 장애 상태 동일), C01 PASS 유지, 독립 결함 4/4, 이전 실패 3건 해소. 조건: C03 수용·C04 BACKLOG·README `untracked` 설명 정리(완료). 자료 [codex/r3](verification/7-2-3/codex/r3/REPORT.txt).
- **VERIFIED(2026-12-09 사용자 최종 승인):** 최종 정책·잔존 조건 승인([결정](decisions.md)·[검증 자료 15절](verification/7-2-3/README.md#15-최종-마감-codex-최종-검증-conditional-pass--사용자-승인-verified-2026-12-09)). 잔존: C03 인위적 입력 FAIL 보존(정상 protocol 기준 수용, 악성·손상 snapshot 미검증), C04 FT-BUG-032 BACKLOG, 실기기(iOS·Android·Safari·PWA)·실제 DNS/TLS 연쇄·운영 Railway 수집량·비용·배터리·발열 미검증, CPU 개선 미확인. 후속 [실기기 체크리스트 11절](seat-playtest-checklist.md#11-연결-장애-진단-로그-7-2-3-후속-실)(7-3·7-5), FT-BUG-032(7-3).

### FT-BUG-032 · 로그의 외부 예외 문자열 민감정보 노출 가능성 (R723-C04)
- **P2 · IMPLEMENTED(2026-12-10 7-3-6 Claude Code · 미커밋 · Codex 독립 검증 대기 · 배포 없음).** 아래 BACKLOG 줄은 이력으로 보존.
- P2 · **BACKLOG(2026-12-09 등록 · 7-3 인증·네트워크 안정화에서 검토 · 제품 미변경)** · 발견: Codex 7-2-3 독립 검증 R723-C04. 7-2-3 변경으로 생긴 회귀가 아니며(HEAD `1eff37c`에서도 같은 probe 2/2 재현), 실제 운영 인증값이 이 경로로 유출됐다는 증거는 없다.
- 현상: 서버 `room_error`의 `errorMessage`(최대 200자)·`errorAt`(stack 3줄)과 클라이언트 `useGameAudio` `create_failed`의 오류 설명(이름·메시지 160자)이 예외 문자열을 그대로 기록한다. 예외가 JWT·이메일 등을 담으면 로그에 남는다(Codex가 가짜 JWT·이메일로 재현).
- 검토 범위(7-3): 외부 오류 message·stack 정제, 인증값·이메일 등 민감정보 제거, 허용된 오류 code/name 중심 기록, FT-BUG-027 진단 필드(오류 위치·원인·`roomRef`·`handRef`) 보존, `DEBUG_LOG`·클라이언트 디버그 켜짐에서도 같은 보호.
- 제약: 정산·quarantine·오디오 오류 처리 구조를 광범위하게 바꾸지 않는다. 7-2-3 신규 로그(장애 요약·원인 판별)에는 이 경로가 없다(가짜 marker 테스트).
- 구현(2026-12-10, 승인 범위 그대로): 공통 `connectionDiagnostics.ts`에 `redactSecrets()`·`stackFrames()` 추가 → 서버 `room_error` 2곳(`errorMessage` 정제 200자, `errorAt`은 `at` 줄 3개만 정제), 앱 `useGameAudio` `describeError` 정제. 대상: JWT, access/refresh/id token, Bearer, Authorization 헤더 값, Supabase `sb_secret_`/`sb_publishable_` 키, secret/password/api key 값, 이메일. 위치·종류(`where`·`reason`·`roomRef`·`handRef`·`errorName`) 유지, FT-BUG-031 수준 정책 무변경.
- 검증(로컬, 가짜 값만): `log-redaction.test.ts` 4/4(예외·무결성 두 경로), `audio-init.test.cjs` 마스킹 1개 추가, 재현 LOG-1 노출 4/4 → 0/4. 서버 713/713·모바일 231/231. 실제 Supabase/Railway 예외 형태 미검증(규칙 밖 형식은 걸러지지 않을 수 있음). [검증 자료](verification/7-3-3-to-6/README.md#12-구현-요약)
- 완료 조건: 정제 규칙·테스트(가짜 marker) → Codex 검증 → 사용자 승인.

### FT-BUG-033 · 인증 장애 처리 및 좌석 보호 (7-3-1, R71-02)
- **P0 · VERIFIED(2026-12-10 사용자 최종 승인 · Codex 3차 독립 검증 CONDITIONAL PASS · 기준 `74540cf` · 커밋 `fix: preserve seats and recover safely after authentication failure` · 배포 없음).** 7-3-1 완료. 이력: 구현 → Codex 1차 FAIL → R1 → Codex 2차 FAIL → R2 → Codex 3차 CONDITIONAL PASS(1·2차 FAIL 자료 보존).
- 이전 상태(이력 보존): IMPLEMENTED(2026-12-10 Claude Code · 미커밋 · Codex 독립 검증 및 사용자 최종 승인 대기).
- 승인 정책(2026-12-10 사용자): D1 인증 무효 시 `remove()` 대신 기존 연결 끊김·좌석 보호 경로, D7 close 4004 = 인증 재확인 필요, D11 실제 세션 종료도 즉시 접근 차단 + 오프라인 보호, D8·D9 보호 시간 연장·전역 일시정지 없음.
- 변경: `accountSession.ts` 4분류(401·null·없음 = 무효/종료, 403·그 밖의 4xx·5xx·429·408·timeout·네트워크·형식 불일치 = 판단 불가), `lobby.ts` `refuseAuthentication`(소켓 분리 후 오류·4004, 이후 요청·데이터 차단, 늦은 RPC 무시), `RoomClient.ts`·`useRoom.ts` 4004 1회 refresh(Supabase single-flight·같은 계정 확인·재전송 없음), 진단 bitset 4004 추가(1184 bit).
- 동작 변경: friendStatsApi 403·400·408 → 503(이전 401), 비멤버 인증 거절 close 4003 → 4004, `Account session expired` 미발생.
- 검증(로컬): typecheck, 서버 612/612, 모바일 225/225, 신규 51개, 원 24장면 정책 기준 재검증 + 구형 클라이언트 3장면 27/27, 실제 App 번들 headless Chrome 2/2, FT-BUG-027·좌석·heartbeat 집중 회귀 164/164, deep process-restart 8/8, web/native export·release 검사, `git diff --check`.
- 미검증: 실제 Supabase 토큰 갱신·만료·시계 오차, 실제 네트워크 장애, 실기기·설치형 PWA, 운영 Railway.
- 후속(7-3-2): 요청이 없는 소켓은 재인증 없이 snapshot을 계속 받는 기존 창(최대 heartbeat 1주기). FT-BUG-032는 미해결.
- **R1(2026-12-10) Codex 1차 FAIL 보완:** P1-01 이전 기기의 늦은 자동 복구 응답이 최신 기기를 4003으로 종료 → 서버 순서 검사(인증 확인 시작 번호 < 다른 로그인의 인계 번호면 적용 안 함, 4003, 상태 불변). P1-02 갱신 중 재시도·나가기 시 reconnecting 고착 → 살아 있는 복구 작업 재사용(나가기는 기존 "연결 후 다시" 규칙, 지시의 "취소"와 다름 — 확인 필요). P2-01 UUID 표준 형식·HTTP 200만 성공. 수동 수신 위험 설명 정정(heartbeat는 보안 유효기간 아님, 7-3-2 필수·출시 전 해결 조건). 서버 635/635·모바일 225/225·27/27·Codex 재실행 24/26(원본 2건은 대기·단언 조건 사유, 조정본 통과)·실제 Chrome 재시도·나가기 2/2·집중 회귀 228/228. [R1-FIX.md](verification/7-3-1/R1-FIX.md)
- **R2(2026-12-10) Codex 2차 FAIL 보완:** P1-01 최신 기기 B가 인계 후 퇴장·끊김·보호 만료하면 R1의 멤버 기반 인계 번호가 사라져 이전 기기 A의 늦은 성공이 `joined` → 계정별 인계 기록(`loginChanges`)을 멤버 수명과 분리, 그보다 먼저 시작한 확인이 대기 중인 동안만 유지(확인 종료·RPC 4초 timeout 시 정리, TTL 없음). P1-02 갱신 완료 후 서버 확인 전 재시도가 회차를 초기화해 refreshSession 2회 → 복구 회차를 `refreshing`→`rejoining`으로 나누고 outage 종료(`endOutage`)에서만 끝냄. 나가기 정책·P2 무변경. 서버 675/675·모바일 225/225·Codex 2차 원본 2/2·결함 주입 2/2 검출·실제 Chrome 2/2. [R2-FIX.md](verification/7-3-1/R2-FIX.md)
- **최종(2026-12-10) Codex 3차 CONDITIONAL PASS → VERIFIED:** P1-01·P1-02·P2-01 해결, 2차 원본 실패 2/2, 독립 경계 3/3, Codex 집중 104/104, 실제 Chrome 2/2, Claude 실행 대상 29파일·원본 1,406파일 SHA-256 일치, 신규 P0/P1 없음. 1차·2차 FAIL과 최종 CONDITIONAL PASS 이력 유지. [codex-r3](verification/7-3-1/codex-r3/REPORT.md)
  - 7-3-2 출시 전 필수 해결(해결 완료 아님): 메시지를 보내지 않는 연결의 수동 게임 데이터 수신, 서버 주도 인증 유효기간 부재, 일시적 인증 장애 분류 확대에 따른 데이터 수신 유지 범위 증가, heartbeat 5초가 보안 유효기간을 보장하지 않는 문제.
  - 2026-12-10 마감: 7-3-2(FT-BUG-005 VERIFIED)로 다음 4개를 **로컬 검증 범위에서 해결**했다. 메시지를 보내지 않는 연결의 무기한 게임 데이터 수신, 서버 주도 인증 유효기간 부재, 유효기간 만료 뒤 신규 데이터 송신, 닫힌 연결에 남는 불필요한 인증 작업. 실제 Supabase 토큰 갱신·시계 오차, 운영 Railway, 실기기·설치형 PWA는 후속 통합 테스트 항목이다. FT-BUG-032와 요청량 제한 문제는 미해결이다. [7-3-2 구현](verification/7-3-2/IMPLEMENTATION.md)
  - 추가 후속 검토: 종료된 소켓의 진행 중 인증 RPC가 완료까지 남는 구조, 동시 연결 상한(240)과 대기 인증 RPC 개수 상한이 서로 다름, 인증 작업 취소·동시 인증 요청량 관리(7-3-2 인증 RPC 최적화·7-3-3 연결 제한 검토로 연결, 메모리 누수 확인 아님).
  - 서버 카운터는 서버가 관측한 요청·인계 순서일 뿐 실제 Supabase 로그인 최신성의 증거가 아니다. FT-BUG-032는 7-3-6까지 미해결. 실제 Supabase·운영 Railway·실제 네트워크·실기기·설치형 PWA 미검증.
- 완료 조건: Codex 2차 독립 검증 → 사용자 최종 승인 → 커밋.

### FT-BUG-034 · 연결·요청량 제한 (7-3-3, R71-05·06)
- **P1 · IMPLEMENTED(2026-12-10 Claude Code · 기준 `d20c4a2` · 미커밋 · Codex 독립 검증 대기 · 배포 없음).**
- 조사 재현(Before): 카드 공개 4/초 31번째 1008, 방장 승인 몰림, ping 포함 집계, IP 24개에서 재접속 1013 거절. [조사](verification/7-3-3-to-6/README.md)
- 승인 정책(2026-12-10 사용자): IP당 기본 60(전체 240·환경변수·1013 유지, trusted proxy·Railway 무변경), 요청 60/10초, 정상 heartbeat만 제외하되 무제한 금지, 형식 오류·거절 메시지 보호·1008·개별 제한(채팅·카드 공개·이모티콘) 유지, 클라이언트 디바운스 없음.
- 구현: `config.ts` 기본값 60, `lobby.ts` `MESSAGE_LIMIT = 60`·`HEARTBEAT_FREE = 6`(10초 창당 형식이 올바른 ping 6개까지만 제외, 이후 ping·형식 오류 ping은 집계 → ping 폭주도 1008). 대기 큐 30 상한 유지.
- 검증(로컬): `request-limits.test.ts` 8/8(IP 60/61, 재접속 대체, 요청 60/61, ping 제외·폭주·형식 오류, 카드 탭 10/초 55회, 방장 연속 승인), 기존 `lobby.test.ts`·`diagnostic-log-level.test.ts` 반복 횟수만 새 상한에 맞춤(단언 유지), 재현 RL-1·CONN-1 해소(RL-2는 한 번에 32개 전송 → 유지된 대기 큐 상한으로 1008). 서버 713/713.
- 미검증: 실제 Railway 프록시 IP 집계·`MAX_CONNECTIONS_PER_IP`·`RECONNECT_MS` 실제 값(배포 전 읽기 전용 확인), 실제 같은 Wi-Fi 다중 기기·망 전환.
- 7-3-4(재접속·heartbeat): 조사 결과 제품 변경 없음(1초 재시도·heartbeat 주기·3분 좌석 보호·2초 유예 유지). 7-3-5(방장): 정책 A 현재 유지(보관 만료·판 종료 후 승계, 자발적 퇴장 즉시 승계, 대기 요청 보존, 복귀 정책 유지). 둘 다 별도 ID 없이 이 항목과 [검증 자료](verification/7-3-3-to-6/README.md)에 기록.
- 완료 조건: Codex 독립 검증 → 사용자 승인 → 커밋.

### FT-FEAT-014 · 수동 방장 위임 (7-3 최종 보완)
- **P2 · IMPLEMENTED(2026-12-10 Claude Code · 기준 `d20c4a2` · 미커밋 · Codex 통합 독립 검증 대기 · 배포 없음).** 1차 구현 보고·코드·체크리스트 어디에도 없어 신규 등록 후 구현.
- 확정 정책(2026-12-10 사용자): 현재 방장만, 접속 중인 다른 착석 플레이어에게만, 수락 절차 없이 서버 승인 즉시, 대기실·게임 중 모두, 좌측 메뉴 방장 전용 버튼 → 대상 선택 → 최종 확인, 대기 착석·리바이 요청 유지, 기존 방장 권한 즉시 제거, 자동 승계 유지, 재시작·재접속 후 유지, 왕관 자동 이동. 핸드·턴 타이머·베팅·좌석·칩·정산·카드·기록 무영향.
- 구현: 공통 `transferHost` 메시지·`LobbyRoom.hostTransfer`, 서버 `lobby.ts` 처리기(방장·대상 검사 → `hostId` 변경 → `persist()` 실패 시 되돌림 → `broadcast`, `syncGame` 미호출, 진단 `host_transferred` ref만), 앱 `RoomClient`·`useRoom`·`App`·화면 props·`SideMenu` 방장 구역(`hostCandidates`, 기존 `Alert` 확인), `functionIcons` `crown`.
- 검증(로컬): `host-transfer.test.ts` 5/5(대기실, 핸드 중·올인 상태 동일성, 거절 7종·형식 오류, 중복 요청, 재접속·서버 재시작·자동 승계), `table-seating` 메뉴 2개, Playwright 위임 흐름 4개·자동 승계 1개. 서버 718/718·모바일 235/235. [검증 자료 20절](verification/7-3-3-to-6/README.md#20-수동-방장-위임-ft-feat-014-신규-등록)
- 미검증: 실기기 네이티브 확인 창, 실제 여러 기기 동시 조작, 실제 Railway 재시작.
- 완료 조건: Codex 통합 독립 검증 → 사용자 승인 → 커밋.

### FT-UI-035 · 방장 왕관 표시 (7-3)
- **P2 · IMPLEMENTED(2026-12-10 Claude Code · 미커밋 · Codex 독립 검증 대기 · 배포 없음).**
- 구현: `PlayerPanel` `host` prop, 기존 패널 아이콘 체계에 crown path(신규 의존성 없음), 좌석 10px·내 패널 12px, `gold.light` 샴페인 골드, 패널 상자 안 우상단, 이름 오른쪽 여백만 추가(패널 크기 불변), 터치 없음·애니메이션 없음. `PokerTable` 4곳·`TableSeatMap` 1곳에서 `room.hostId` 비교, 접근성 이름에 "방장".
- 검증(로컬): `host-crown.test.cjs` 3/3(화면 폭 5종·좌우 카드·내 패널 겹침 없음), `table-seating`·`game-ui` 왕관 이동·자기 자신·관전 방장, Playwright 9장면 겹침 0·오류 0(대표 6장). 모바일 231/231.
- 중복 보고(제거 안 함): 대기실 좌석 아래 "방장 · " 문구와 왕관이 함께 보임 → 권장: "방장 · "만 제거(승인 필요). 관전 중 방장은 패널이 없어 왕관 없음 → 표시 후보 보고(미구현).
- 미검증: 실기기·네이티브·스크린리더 실제 낭독, 방장 실제 끊김·복귀 화면.
- **최종 보완(2026-12-10, 사용자 승인):** 대기실 `seatInfo().detail`의 "방장 · " 제거(왕관으로 통일, 좌석 접근성 이름 ", 방장" 유지). 관전 중 방장: `HostMark`(기존 `MetalGlyph` crown 12px + 닉네임 말줄임, `seat === null`일 때만, 대기실 방 정보 줄·게임 헤더 제목 줄, 정적, 접근성 "방장 {닉네임}"). 착석 시 상단 표시 제거, 위임·자동 승계 즉시 반영. Playwright 35/35(320·390·6인·10인·긴 닉네임). [검증 자료 21~22절](verification/7-3-3-to-6/README.md#21-ui-보완-3건)
- 완료 조건: Codex 독립 검증 → 사용자 승인(중복 문구 정리 여부 포함) → 커밋.

### FT-BUG-035 · 대기실 좌석 상세 문구 겹침
- P3 · BACKLOG(2026-12-10 등록 · 미구현). `TableSeatMap`이 상세 문구를 고정 `top: 44`에 그려 44px보다 높은 패널의 보유 칩 줄·상태 알약과 겹친다. 7-3 왕관 화면 검증(fixture, 390·320)에서 관찰, 왕관 없는 좌석도 같아 이번 변경과 무관. 실제 앱 대기실에서 재확인 후 우선순위 결정. [검증 자료 16절](verification/7-3-3-to-6/README.md#16-중복관찰-보고-삭제수정하지-않음)
- **P3 · IMPLEMENTED(2026-12-10 Claude Code · 미커밋 · Codex 통합 독립 검증 대기).** 위 BACKLOG 줄은 이력으로 보존. 별도 고정 문구와 패널 상태 줄이 같은 의미를 두 번 표시하던 것을 통합: 고정 문구 제거, 패널 상태 줄에 `note`("착석", 더 중요한 상태가 없을 때만), 좌석 접근성 이름에 전체 문구. 패널 크기 불변, 의미·다른 안내 문구 무변경. 320·10인 대기실 패널 위 글자 0(Playwright). [검증 자료 21절](verification/7-3-3-to-6/README.md#21-ui-보완-3건)

### FT-TEST-019 · 누적 성능 개선 효과 및 최종 회귀 검증 (7-2-6)

- P2 · **VERIFIED(2026-12-10 사용자 CONDITIONAL PASS 승인 · 7-2-6 완료 · 7-2 전체 완료 · 제품 무변경)**. 이전: IMPLEMENTED(검증 완료, 2026-12-10 Claude Code) · 기준 `c17f5e9` · **제품 코드 무변경**(추적 334파일 sha256 전후 동일). 마감 선례: FT-TEST-016·017(조사·검증 자료 + 사용자 결정). 추가 최적화·Codex 독립 재검증은 진행하지 않음(사용자 결정).
- **최종 결정(2026-12-10 사용자): CONDITIONAL PASS 수용.** 7-2-1~7-2-3 누적 개선 유지, 신규 기능 회귀 미검출, 처리량 유지, 정산·저장 정책 유지, 정상 게임 로그 감소 유지, 7-2-4·7-2-5 A안 유지.
- 승인된 잔존 조건: 서버 CPU 개선·회귀 확정 불가(FT-TEST-018·7-4 장시간 부하에서 재확인, 코드 변경 범위만으로 배제하지 않음) · CPU×4 응답 p95 표본 부족 판단 보류 · 실제 iOS·Android·Safari·PWA 미검증 · 실제 Railway 볼륨·인증 RPC 지연 미검증 · 실제 DNS/TLS 장애 연쇄 미검증 · 장시간 부하 미검증 · 계측 오버헤드 정량 분리 미완료 · 7-2-2 오디오 콜드 로딩·최대 30초 backoff 조건 유지 · FT-BUG-032 예외 문자열 위험 미해결 · C03 정상 protocol 불변성 전제 유지. CPU proxy는 실제 모바일 전력·배터리·발열 감소율로 해석하지 않는다. 단계별 개선율은 합산하지 않는다.
- 방법: 두 커밋을 `git archive` 격리 사본으로 만들고 사본마다 자기 `packages/shared`를 가리키는 junction을 둔 뒤, 실제 로드 파일을 확인(제품 파일 사본 밖 로드 0, 의존성 집합 동일). 기존 측정 도구(수정 없음)로 클라이언트 6장면 + CPU×4, 서버 1방·5방(실제 SQLite, 계측 켬·끔), 서버 로그 2장면을 ABBA(버전별 2표본) 측정. 상호 회귀 5장면, 수명 주기(두 버전), 장애·복구 수명 주기. 21단계 모두 exit 0.
- 결과: Before `1ea3831` → After `c17f5e9` 동일 조건 ABBA 직접 비교(소스·`@boardgame/shared` 격리 확인): 유휴 화면 App 루트 렌더 245~485/분 → 0, 홈 CPU proxy 1.23 → 0.03%·대기실 1.77 → 0.04%, 게임 밖 오디오 16개·1,221KB → 0, 유휴 16ms tick 3,750/분 → 0, 진행 GameScreen 약 −50%(액션당 3.18 → 1.62), 6인 진행 CPU 10.5 → 7.5%(×4 44 → 32%), 정상 console 554~628/분 → 0, 서버 로그 −99%. 처리량·응답·event loop·checkpoint 저장(액션당 1.073)·효과음 수 동일, pageerror·치명 오류·stderr 0. 서버 CPU는 계측 켬 +8~17%·계측 끔 겹침으로 차이 단정 안 함.
- 상호 회귀: 진행 중 입장·재접속 복원, 효과음 누락 0, 같은 계정 재입장 오디오 재사용(생성 16 유지), 홈 복귀 시 16ms·250ms interval 정지, 음소거, 백그라운드, 장애 취소·복구·요약 1회, unmount 후 타이머·오디오 0 — **신규 회귀 없음**.
- FT-BUG-027: `1ea3831..c17f5e9` 서버 변경은 `lobby.ts`·`config.ts`·`index.ts`의 진단 로그 수준뿐(엔진·`hand.ts`·저장소·전적 무변경). 엔진·fault-injection 재실행 안 함(재사용).
- 재사용: CI `c17f5e9` 서버 561/561·모바일 225/225·Expo export·Pages release·서버 이미지, 7-2-3 E2E(`d518e03` = After 제품), 각 단계 Codex 검증, 7-2-4·7-2-5 측정.
- 미검증: 실기기(iOS·Android·Safari·PWA)·운영 환경(Railway 볼륨·실제 인증·네트워크)·배터리·soak·서버 CPU 작은 차이(7-4). 잔존 위험 연결은 검증 자료 9절(7-3·7-4·7-5·8단계).

### FT-TEST-016 · 상태 복제·정산 저장 비용 조사 (7-2-5)

- P2 · **VERIFIED(2026-12-10 사용자 A안 승인 · 7-2-5 완료 · 제품 무변경)**. 이전: IMPLEMENTED(조사·측정 완료, 2026-12-10 Claude Code) · 기준 `6f0adbc` · **제품 코드 무변경**(추적 334파일 sha256 전후 동일).
- 범위: 7-2-4 자료 재사용 + 정산 특유 비용만 추가 측정(실제 SQLite·WebSocket, 가짜 인증). 장면 5개 × 2표본(1방 6인·10인, 10인 다중 올인·사이드 팟·분할·환불, 같은 조건 큰 칩 약 9e10, 5방 정산 lock-step), 정산 320건, 작업 1건 배타 구간 분해. 최초 all-in 4회는 방장 승인이 운영 메시지 상한에 걸려 무효 → 승인 간격을 둔 도구로 재측정(원시 파일에 보존).
- 결과: 정산 작업 1방 9~14 ms(p95 14~17), 일반 액션의 약 2배. 저장 2회 + 전적 tx가 68~88%, FT-BUG-027 추가 구간 32~38%(대부분 2차 저장), 정산 계산 0.26~0.63 ms, atomic 0.04~0.17 ms, BigInt(오늘 결과) ≤ 0.025 ms(≤ 0.2%), gameState 작업당 0.5~1.4 ms(복기 수 비례). 5방 정산 동시 발생 시 응답 p95 64 ms(대기 p95 46 ms). 칩 무결성 검사는 모두 Number(테이블 한도 1e11), BigInt는 오늘 결과 누적에만 쓰인다.
- 권고: **A안(최적화 없이 마감)**. 안전한 후보(참가자별 viewFor 1회화, BigInt 개선)는 절감 0.1 ms 수준, 큰 구간(2차 저장·전적 commit·gameState)은 FT-BUG-027 원자성·분류 근거라 변경 금지 영역. 재평가 조건 제안: 1방 정산 p95 ≥ 30 ms, 동시 정산 대기 p95 ≥ 100 ms, gameState 평균 ≥ 3 ms, 정산 계산 ≥ 1 ms(조사 시작 조건이며 구조 변경 승인 아님).
- **최종 결정(2026-12-10 사용자): A안 승인.** 상태 복제·정산 저장 구조 유지(gameState 비교, atomic 스냅샷·롤백, 칩 안전 정수 범위, BigInt 누적, 1차 checkpoint → 전적 tx → 최종 checkpoint, 멱등·`STATS_CONFLICT`, quarantine·마지막 정상 checkpoint 복구, 영속화 후 전송). gameState 캐싱·atomic 축소·BigInt 변경·정산 계산 리팩터링·viewFor 최적화·전적 tx 구조 변경·checkpoint 생략·병합·순서 변경은 적용하지 않는다.
- 재평가 조건(추가 조사 시작 기준, 자동 구조 변경 승인 아님): 단일 방 정산 처리 p95 ≥ 30 ms · 동시 정산 대기 p95 ≥ 100 ms · gameState 평균 ≥ 3 ms · 정산 계산 평균 ≥ 1 ms(대표 조건에서 반복 확인되는 악화 기준). FT-TEST-018(7-4)과 함께 확인, 원격 측정은 별도 승인.
- 보존 결과: 유효 측정 10회·무효 4회(원시 파일 보존, 합산 제외), 정산 320건, 정산당 checkpoint 2회·전적 tx 1회, 일반 액션당 checkpoint 1회, 일반 액션 4.7~6.4 ms·정산 9.3~13.9 ms(1방 평균), 정산 저장 비중 68~88%, FT-BUG-027 추가 비용 3.2~4.8 ms, BigInt ≤ 0.2%, 5방 정산 집중 표본당 50건, 정산 응답 평균 39.5 ms·p95 64 ms, 다른 방 대기 평균 27 ms·p95 46 ms, 저장·처리·칩 감사 오류 0, 제품 파일 334개 sha256 무변경. 대기 산출 방식·한계는 [검증 자료](verification/7-2-5/README.md) 7절.
- 7-3 후속(R71-06 메시지 rate limit 검토 자료, 새 결함 항목 아님): 측정 도구에서 방장 봇의 착석·리바이 승인 요청이 몰려 기존 메시지 상한(소켓당 10초 30개)에 도달 → 승인 누락·방 진행 정지(다중 올인 장면 최초 4회 무효), 승인 간격 500 ms 적용 후 정상 측정. 실제 사용자 환경 발생은 확인되지 않았다. 제품 rate limit·네트워크 정책 변경 없음. 저장소에 R71-06 전용 항목이 없어 중복 등록하지 않았다.
- 미검증: 실제 Railway 볼륨 commit 시간(FT-TEST-018), 실제 인증 RPC·네트워크, 폴드 종료 정산, 실패·복구 경로 비용, 5방 초과 정산 집중, 장시간 부하(FT-TEST-018), 계측 오버헤드 정량 분리. FT-BUG-027 기능 검증(7-1-1)과 이번 성능 측정은 별개다. 도구 `docs/verification/7-2-5/scripts/`(7-2-6 재사용).

### FT-TEST-017 · checkpoint·브로드캐스트 병목 조사 (7-2-4, R71-08)

- P2 · **VERIFIED(2026-12-09 사용자 A안 승인 · 7-2-4 완료 · 제품 무변경)**. 이전: IMPLEMENTED(조사·측정 완료, 2026-12-09 Claude Code) · 기준 `d167a7f` · **제품 코드 무변경**(추적 334파일 sha256 전후 동일). R71-08 원문은 저장소에 없어 지시서와 HEAD 코드로 조사.
- 결과: 저장 1회 = 로비 전체 동기 SQLite 저장(`synchronous=FULL`), 액션 1 = 저장 1 + 브로드캐스트 1, 정산 = 저장 2 + 전적 tx 1. 1방 6인 요청 처리 4.6 ms 중 저장 3.3 ms, 저장 크기 97 KB(복기 10건 누적). 저장 비용은 전체 방 수에 비례(10방 976 KB·약 10 ms), 유휴 9방이 진행 방 지연을 3배로 키움, 10방 동시 요청 대기 p95 76 ms. 브로드캐스트 0.4~1.3 ms(병목 아님). 구 클라이언트(`reviewIndex` 없음) 스냅샷 90 KB·브로드캐스트 14배 → 7-5 입력.
- **최종 결정(2026-12-09 사용자): A안 승인.** 로비 전체 checkpoint·SQLite 동기 저장(`synchronous=FULL`)·영속화 후 전송·정산 저장 순서·전적 트랜잭션·마지막 정상 checkpoint 복구·quarantine을 유지하고, 비동기 저장·debounce·batching·방별 저장·checkpoint 캐싱·브로드캐스트 공통부 캐싱·delta snapshot은 적용하지 않는다. R71-08의 구조적 특성(방 수 제곱 비용·동시 요청 직렬 대기·유휴 방 비용)은 해결되지 않았고 현재 규모에서 개선을 보류했다. 재평가 조건·7-4 측정은 FT-TEST-018, 구버전 클라이언트 복기 payload는 FT-TEST-014(7-5), 상태 복제·정산 저장 조사는 FT-TEST-016(7-2-5) 유지. [decisions](decisions.md#2026-12-09--7-2-4-checkpoint브로드캐스트-구조-유지-ft-test-017-사용자-a안-승인).
- 당시 권고: **A안(최적화 없이 마감, 조건부)**. 현 규모에서 병목 유의미하지 않음. 구조 개선(방별 저장·복기 분리·내구성 설정·비동기 저장)은 FT-BUG-027 정책 변경이라 C안(별도 설계·승인). 테스트 Railway 볼륨 저장 시간 측정(원격 작업, 별도 승인) 또는 동시 방 약 10개 규모가 C안 재검토 조건.
- 미검증: 운영·테스트 볼륨 fsync, 실제 인증 RPC, 실제 네트워크, soak(7-4), 20방 이상.
- 측정 도구(7-2-6 재사용): `docs/verification/7-2-4/scripts/measure-persist-broadcast.cjs`(census·scenes), `summarize-724.cjs`. 자료 [verification/7-2-4](verification/7-2-4/README.md).

### 7-5 · 실전 플레이 피드백 PLAY-01~07 (FT-BUG-037·038·039 · FT-TEST-020 · FT-FEAT-015 · FT-UI-036 · FT-ANIM-020)
- **IMPLEMENTED(2026-12-13 Claude Code · 기준 `f6f34f4` · 미커밋 · 배포 없음).** 항목별 원인·수정·테스트·영향·잔존 위험은 [7-5 검증 자료](verification/7-5/README.md).
- 정책 변경(기존 테스트 기대값 수정 이유): 낼 칩이 없을 때의 예약은 체크만 한다. 무조건 콜 예약 관련 기존 단언은 낼 칩이 있는 플레이어로 옮겨 유지했다(약화 없음).
- 사용자 확인 필요: PLAY-02 레거시 저장 `call`(배포 전 checkpoint)을 체크로 해석하는 호환 정책. PLAY-01 원래 증상 재확인(실기기·실제 한글 IME).
- 미검증: 실기기·설치형 PWA·스크린리더·실제 IME·운영·테스트 서버 배포.
- **R1(2026-12-13, Codex 검증 C75-01 P1 출시 보류 대응):** 구 클라이언트의 `call`이 상대 올인 뒤 도착하면 무조건 콜로 처리되던 결함을 수정했다. 명시적 `callAny`를 추가하고, 레거시 `call`은 체크 전용으로 바꿨다(낼 칩 있으면 거절). 저장된 `call`은 모두 레거시로 보고 체크로 바꾸거나 제거한다. 상태는 IMPLEMENTED 유지, Codex 독립 재검증 대기. [R1 기록](verification/7-5/r1/README.md)
- 완료 조건: Codex 독립 검수 → 사용자 승인 → 커밋(별도 승인).
- **최종 마감(2026-12-13):** 사용자가 Codex R1 독립 검증 PASS와 7-5 로컬 개발 마감을 승인했다. C75-01 해결. 7개 항목 VERIFIED(조건부 4건: PLAY-01·03·05·07). [Codex 7-5](verification/7-5/codex-review/REPORT.md) · [Codex R1](verification/7-5/codex-review-r1/REPORT.md) · [R1 구현](verification/7-5/r1/README.md)
- **최종 실전 테스트로 이관:** 실제 Windows 숫자 입력·한글 IME·전각, 모바일 실제 터치(스퀴즈 드래그·텍스트 선택), 접근성(스크린리더 낭독·접근성 조작), 앱 백그라운드 복귀, OS Reduce Motion, 설치형 PWA·캐시된 구 세션 혼용 배포.

## 9. 남은 작업 순서 (2026-12-03 사용자 결정, Codex 인계 기준)

2026-12-07 사용자 최종 승인: A2 디자인과 실제 화면 적용을 확정하고 6단계 전체 디자인 작업을 완료 처리했다. FT-UI-034 VERIFIED(승인·로컬 검증 범위). 설치형 PWA 아이콘 갱신 및 네이티브 실기기 검증은 FT-TEST-013에 미실행 상태로 유지한다. 다음은 7단계 안정화·실기기이며 사용자 지시 후 시작한다. 기존 보류 결함·접근성·운영 정책 항목의 상태는 유지한다. 아래 6단계 목록은 완료된 작업 이력이다.

- **6-5-2 FT-UI-020:** 승인된 D안·액션 Matte 적용, 중복 정리 완료. 6-5 사전 조사(`.qa-web/ui-audit-65/ANALYSIS.md`, 로컬)의 중복·불일치 목록 참고(로비 중복 승인 안내·초대 진입 3곳·나가기 여러 곳 등은 보고만 된 상태).
- **6-5-3 FT-UI-032:** 인게임 메뉴·공통 모달·채팅·복기·결과·팟 상세(모달 패널 모양 통일, 오늘 결과 창 안 히스토리 탭 겹침, 참여 배너–채팅 버튼 겹침).
- **6-5-4 FT-UI-033:** 친구·전적·프로필.
- **6-5-5 FT-UI-029:** 사운드 설정 간소화(게임 사운드·배경 음악·UI 효과음, 전체 ON/OFF, 설정 창 동작 줄이기).
- **6-5-6 FT-UI-028:** 전체 통일·최종 회귀(FT-UI-001~008 대조 포함). 2026-12-06 사용자 최종 승인·Windows 로컬 검증 완료(VERIFIED, testing.md 6-5-6 절). 레이즈 패널 하단 고정 확정.
- **6-6 FT-UI-034:** 브랜드 로고·앱 아이콘·PWA 아이콘·최종 디자인 검증 완료(VERIFIED). [승인·검증·관리 근거](brand-a2-implementation.md).
- **7-1-1 FT-BUG-027 완료(2026-12-08 사용자 최종 승인, VERIFIED):** 칩 한도·방 단위 장애 격리·정산 확정과 전적 멱등 재처리. Codex 4회 독립 검증(r1~r3 FAIL → 보완, r4 PASS) 자료는 [보존본](verification/7-1-1/README.md).
- **7-1 후속 정리(2026-12-08 사용자 승인·마감, FT-BUG-017·028 VERIFIED, FT-TEST-013 체크리스트 작성 VERIFIED·실기기 미실행, FT-OPS-013 VERIFIED(Actions 통과), [보존본](verification/7-1-followup/README.md)):** FT-BUG-017 UUID 문자열 검사 오탐 · FT-BUG-028 하트비트 타이밍 간헐 실패 · FT-OPS-013 CI `feature/**` 누락 · FT-TEST-013 실기기 체크리스트 갱신(7-1-1 정지 방·칩 한도 시나리오 추가) · FT-TEST-014 구버전 큰 전적 표시(7-5 호환성) · FT-OPS-014 두 SQLite 파일 일관 백업·복원 · FT-TEST-015 자정 경계 · FT-TEST-016 상태 복제·추가 저장 성능 측정 · 검증 스크립트 정식 검사기 편입 후보([보존본](verification/7-1-1/README.md#7-1-후속-정리에서-정식-검사기로-편입할-후보)).
- **7-2-1 FT-BUG-029 완료(2026-12-08 사용자 최종 승인, VERIFIED · Codex 독립 검증 PASS):** App 루트(Screens) 시간 갱신 리렌더링 축소, R656-03·R71-04 렌더링 부분 완료. 실기기 미측정.
- **7-2-2 FT-BUG-030 완료(2026-12-09 사용자 최종 승인, VERIFIED · Codex 최종 CONDITIONAL PASS · 잔존 위험 승인):** 오디오 지연 준비·계정 단위 재사용·유휴 scheduler 정지. 실기기 후속은 [실기기 체크리스트 10절](seat-playtest-checklist.md#10-효과음오디오-7-2-2-후속-실)(7-5, 미실행). 다음 7-2-3은 아래 항목.
- **7-2-3 FT-BUG-031 완료(2026-12-09 사용자 최종 승인, VERIFIED · Codex 최종 CONDITIONAL PASS · 잔존 조건 승인):** 진단 로그 수준 정책(debug 기본 꺼짐)·반복 로그 억제·비활성 로그 생성 비용 제거, R71-12 완료. 실기기·실제 네트워크 후속은 [실기기 체크리스트 11절](seat-playtest-checklist.md#11-연결-장애-진단-로그-7-2-3-후속-실)(7-3·7-5, 미실행), FT-BUG-032 BACKLOG(7-3). **다음 7-2-4는 사용자 승인 대기(미착수).**
- **7-2-4 FT-TEST-017 완료(2026-12-09 사용자 A안 승인, VERIFIED · 제품 무변경):** checkpoint·브로드캐스트 구조 유지, 최적화 보류(R71-08 해결 아님). 재평가 조건 FT-TEST-018(7-4, 원격 측정 별도 승인), 구버전 복기 payload FT-TEST-014(7-5). 7-2-4-2 미진행. [검증 자료](verification/7-2-4/README.md).
- **7-2-5 FT-TEST-016 완료(2026-12-10 사용자 A안 승인, VERIFIED · 제품 무변경):** 상태 복제·정산 저장 구조 유지, 최적화 미적용. 재평가 조건 FT-TEST-018(7-4), 메시지 상한 관찰은 7-3 R71-06 검토 자료. [검증 자료](verification/7-2-5/README.md).
- **7-2-6 FT-TEST-019 완료(2026-12-10 사용자 CONDITIONAL PASS 승인, VERIFIED · 제품 무변경):** 누적 성능 개선 효과 유지·신규 회귀 없음. 잔존 조건은 FT-TEST-019 절. [검증 자료](verification/7-2-6/README.md).
- **7-2 전체 완료(2026-12-10 사용자 승인).** 7-2-1~7-2-6 마감. 후속 인계(중복 없이 기존 항목에 연결): 7-3 인증·네트워크 안정화(R71-06 rate limit 검토 자료, FT-BUG-032, heartbeat·연결 장애 진단, DEBUG 활성화 방법) · 7-4 FT-TEST-018(테스트 Railway 저장 성능, 장시간 부하·복구, 서버 CPU 차이 재확인, 유휴 방 누적, checkpoint·정산 재평가 기준) · 7-5 FT-TEST-013·010·FT-ANIM-016·FT-TEST-014(실제 모바일·설치형 PWA, 오디오 후속, `reviewIndex` 호환성, 실제 background throttling, 실기기 장애 진단) · 8단계 FT-ANIM-018·019(사운드·애니메이션 품질, 중복 오디오 다운로드·에셋 최적화 후보). **7-3은 사용자 별도 승인 전 미착수.**
- **7-3-1 FT-BUG-033 완료(2026-12-10 사용자 최종 승인, VERIFIED · Codex 최종 CONDITIONAL PASS · 잔존 조건 승인):** 인증 장애 처리 및 좌석 보호. Codex 1차 FAIL([R1](verification/7-3-1/R1-FIX.md)) · 2차 FAIL([R2](verification/7-3-1/R2-FIX.md)) · 3차 CONDITIONAL PASS([codex-r3](verification/7-3-1/codex-r3/REPORT.md)). 잔존 조건은 FT-BUG-033 절. 7-3-2 착수 대기(사용자 별도 승인). [구현 자료](verification/7-3-1/IMPLEMENTATION.md).
- **7-3-3~7-3-6 구현(2026-12-10, IMPLEMENTED · Codex 독립 검증 대기 · 미커밋):** FT-BUG-034(연결·요청량 제한), FT-BUG-032(로그 정제), FT-UI-035(방장 왕관), 7-3-4 변경 없음, 7-3-5 정책 A 유지. 관찰 등록 FT-BUG-035. [검증 자료](verification/7-3-3-to-6/README.md)
- **7-3-7 + 7-4 로컬 마감(2026-12-11, CONDITIONAL PASS).** FT-OPS-014·FT-TEST-015 VERIFIED, 신규 P0/P1 없음, FT-BUG-036·FT-TEST-018 BACKLOG. 운영·실기기 검증은 후속 단계. [마감 근거](verification/7-3-7-to-4/README.md#15-로컬-마감).
- **7-3-3~7-3-6 마감(2026-12-11, VERIFIED · 로컬 범위):** 7-3-3 완료 · 7-3-4 조사 완료·변경 불필요 · 7-3-5 완료(자동 승계 유지 + 수동 위임 FT-FEAT-014) · 7-3-6 완료. 근거 [Codex R1](verification/7-3-3-to-6/codex-r1/REPORT.md) · [검증 자료 26절~](verification/7-3-3-to-6/README.md#26-마감-2026-12-11). 운영·실기기 항목은 후속 통합 안정성·실기기 검증으로 유지.
- **7-3 최종 보완(2026-12-10, IMPLEMENTED · Codex 통합 독립 검증 대기 · 미커밋):** FT-FEAT-014 수동 방장 위임, FT-UI-035 갱신(중복 문구 제거·관전 방장 상단 표시), FT-BUG-035 수정. [검증 자료 19절~](verification/7-3-3-to-6/README.md#19-최종-보완-범위와-승인-2026-12-10-사용자)
- **7단계 FT-TEST-013:** 안정화·실기기(8-1 사운드 이관: 클릭·게임음 실제 청취와 음량, Android 시스템 터치음 ON에서 버튼당 소리 1개, iOS/Android 첫 터치 로드·seek 시간·80 ms 기준, OS 백그라운드 복귀, iOS Safari 볼륨 무시, 스크린리더 활성화 클릭 1회 · FT-BUG-025 동일 닉네임 접근성 이름·FT-BUG-026 비교 슬롯 선택 상태 포함, iOS Safari·설치형 PWA·Android·저사양·터치 영역·스크린리더·OS 동작 줄이기·카드 공개 효과음 청취·기존 PWA 업데이트·카드 뒷면 렌더링·메모리·오프라인).
- **9-1 최종 완료(2026-12-15, 조건부 · 로컬 검증 범위 · 배포 없음):** Codex R5 최종 PASS 승인. FT-FEAT-016·017 VERIFIED(로컬 범위). 최종 친구 RPC 스냅숏 이후의 미관측 외부 DB 변경, 서버 단일 처리가 보장되는 중복 응답 경합은 사용자 승인 정책. 실제 Supabase RPC·iOS·Android 실기기·설치형 PWA·백그라운드·스크린리더는 10단계 필수. 9-2 미착수. [최종 마감](verification/9-1/r5/README.md#7-최종-마감-2026-12-15)
- **9-1 R5(2026-12-14, 미커밋 · 배포 없음):** Codex R4-01 수정(인증 오류 후 초대 응답 대기 복구). FT-FEAT-016 VERIFIED(로컬 범위, 사용자 승인), FT-FEAT-017 IMPLEMENTED 유지. [9-1 R5](verification/9-1/r5/README.md)
- **9-1 R4(2026-12-14, 미커밋 · 배포 없음):** Codex R3-01·02 수정(최초 소셜 상태 복구 실패, 취소된 초대 카드 잔존). 공유 메시지 `inviteList` 추가, UI 변경 없음. [9-1 R4](verification/9-1/r4/README.md)
- **9-1 R3(2026-12-14, 미커밋 · 배포 없음):** Codex R2-01~03 수정(생성 중 초대의 관계 철회, 게이트 차단 상태 프레임 복구, 초대 취소 권한). 승인 정책·UI 변경 없음. 실제 Supabase·실기기는 10단계. [9-1 R3](verification/9-1/r3/README.md)
- **9-1 R2(2026-12-14, 미커밋 · 배포 없음):** Codex R1-01~04 수정. 친구 권한 = 요청별 최종 조회 스냅숏(사용자 승인 정책). 스냅숏 이후 외부 DB 삭제는 원자적으로 막지 못함(DB 변경 없이는 불가). 실제 Supabase·실기기는 10단계. [9-1 R2](verification/9-1/r2/README.md)
- **9-1 R1(2026-12-14, 미커밋 · 배포 없음):** Codex C91-01~04 수정. 잔여 경합(삭제 직전 시작·직후 응답한 읽기 1회, 4초 이내)과 실제 Supabase·실기기 검증은 10단계. [9-1 R1](verification/9-1/r1/README.md)
- **9-1 친구 접속 상태·직접 게임 초대(2026-12-14, IMPLEMENTED · 미커밋 · 배포 없음):** FT-FEAT-016·017. 운영 DB·Supabase 변경 없음, 신규 SQL 없음. 실기기·운영 Supabase 경로 미검증. 9-2 미착수. [9-1](verification/9-1/README.md)
- **8-2 칩 이동·게임 애니메이션(2026-12-14 최종 마감, VERIFIED · 로컬 범위 · 사용자 승인):** FT-ANIM-001·005~009·013·014. R1 사용자 피드백 AN82-01~04, R2 독립 UX 검수 승인 5건, R3 Codex C82-F01~03 수정 후 Codex R3 최종 PASS. [8-2](verification/8-2/README.md) · [R3](verification/8-2/r3/README.md) · [Codex R3](verification/8-2/codex-r3/README.md) · [결정](verification/8-2/ux-review/DECISION.md). 실기기·실제 청취·Safari/PWA/native·장기 성능은 10단계 이관. FT-ANIM-002·003·004·010·011·012·015·016은 상태 유지.
- **8-1 사운드(2026-12-13 최종 마감, VERIFIED · 로컬 범위 · 사용자 승인):** FT-ANIM-017·018·019, 배경 음악 개발 취소. R1에서 Codex C81-01~04(P2) 수정 [8-1 R1](verification/8-1/r1/README.md), R2에서 C81-04-R1 네이티브 seek 경합 수정 [8-1 R2](verification/8-1/r2/README.md). 8-2 칩 이동·정산·올인 애니메이션은 미착수. [8-1 검증](verification/8-1/README.md)
- **8단계(원 계획):** FT-ANIM-017 공통 버튼 터치음, FT-ANIM-018 전체 효과음 재생 정책(연속·동시·중첩·중단·재시작·우선순위, 카드 뒤집기 효과음 페이드아웃 검토, 웹/PWA·모바일 오디오 호환), FT-ANIM-019 배경 음악·UI 효과음의 ON/OFF 재생 연결 및 내부 gain·미리 듣기 검증. 현재 카드 공개 효과음의 이벤트 단위 재생은 유지.
- **별도:** FT-UI-024 플레이어별 마지막 액션 표시(READY, 서버·프로토콜 변경은 별도 착수), FT-BUG-024 모바일 가로 최적화(DEFERRED, 출시 이후), FT-OPS-012 운영 방향과 인증 구현 차이(확인 필요), FT-OPS-002 007 SQL(BLOCKED, 미적용). (2026-12-15: FT-OPS-012 CANCELLED, 9-2 철회. 10단계 착수 — 아래 10-1 절)
- **변경 보고(2026-12-03):** 이전 로드맵의 7단계(WPL UI 리뉴얼)·9단계(실기기)·10단계(GTO·수익화)를 새 순서로 바꿨다. 실기기는 7단계, 애니메이션·사운드는 8단계, GTO·수익화(FT-FEAT-012)는 취소.

### 6-5-2 승인 디자인 반영

FT-UI-020 VERIFIED (2026-12-04 사용자 최종 승인, 로컬 검증 범위) · 일반 D안 및 액션 Matte, 승인된 중복 경로 정리. 기록 창과 우측 복기의 중복은 후속 검토. 7단계 FT-TEST-013에서 iOS Safari, Android, 설치형 PWA 업데이트, 실제 키보드·터치·스크린리더를 확인한다.


### 2026-12-04 · 6-5-2 완료

FT-UI-020 사용자 최종 승인. 자동 검증 근거는 testing.md의 6-5-2 절. 실기기·설치 PWA는 FT-TEST-013에서 확인한다. 6-5-3은 FT-UI-032 인게임 일반 인터페이스이며 친구·전적·프로필은 6-5-4 FT-UI-033이다.

### 2026-12-06 · 6-5-3-1 클래식 네이비 카드 뒷면

- [x] FT-UI-021 후속 · 사용자 최종 승인 및 로컬 검증 완료.
- 320px 베팅 칩 SVG 검사 실패 5건은 변경 전과 동일한 기존 문제로 보존한다.
- 리버 째기의 녹색 UI는 6-5-6 디자인 통일 점검 대상으로 넘긴다. 실기기 렌더링·메모리·설치형 PWA 오프라인은 7단계 FT-TEST-013에 포함한다.

### 2026-12-06 · 6-5-4 승인 및 완료

FT-UI-033 로컬 검증 완료. 7단계 FT-TEST-013에서 운영 Supabase 연동, 네이티브 공유 시트 및 설치형 PWA를 확인한다. 운영 환경에서 시험용 데이터 생성이나 정책 변경은 별도 승인 없이 진행하지 않는다.

### 2026-12-06 · 6-5-5 FT-UI-029

전체 및 게임 사운드를 기존 재생 제어에 연결했다. 배경 음악과 UI 효과음은 비활성 기본값과 예정 안내를 표시한다(2026-12-13 8-1: UI 효과음 연결, 배경 음악 개발 취소·항목 제거). 8단계 FT-ANIM-019에서 두 재생 분류를 연결하고 드러나는 조작 UX를 검토한다. 카드 공개 효과음의 이벤트 정책과 내부 gain·미리 듣기 기능을 유지한다.

7단계 FT-TEST-013에서 실제 기기의 효과음 청취 및 설치형 PWA 종료·재시작 후 사운드 설정 복원을 검증한다.

### 2026-12-07 · 6-6 및 6단계 전체 디자인 완료

2026-12-07 사용자 최종 승인: A2 디자인과 실제 화면 적용을 확정하고 6단계 전체 디자인 작업을 완료 처리했다. FT-UI-034 VERIFIED(승인·로컬 검증 범위). 설치형 PWA 아이콘 갱신 및 네이티브 실기기 검증은 FT-TEST-013에 미실행 상태로 유지한다. 브랜드 33개 해시·웹 미러8개 및 참조 점검 통과, 미사용 Expo 기본 에셋6개 제거. 타입·모바일186·디자인48·무광85·웹39파일·30개 화면 검증 근거는 [보고서](brand-a2-implementation.md). 로컬 커밋 및 자동 배포 차단 확인 후 feature 브랜치 백업 승인. main 병합·배포·서버·DB 변경 금지.


## 2026-12-11 · 고정 TEST 배포 점검

FT-OPS-012 접근 제한 확인을 선행 조건으로 두고 테스트 배포를 보류했다. FT-OPS-014는 로컬 VERIFIED이며 운영 백업·복원은 미실행이다. FT-BUG-036은 P2 BACKLOG를 유지한다. [배포 기록](web-deployment.md#2026-12-11--고정-주소-및-테스트-배포-보류)


## 2026-12-15 · 10-1 최종 배포 준비 및 잔여 작업 분류 (Claude Code, 조사·계획 전용)

기준 `feature/seat-management` `16b47f4`(CI 2종 PASS). 신규 기능 개발 종료. 사용자 결정으로 9-2 철회, **FT-OPS-012 CANCELLED**. 모든 미완료 항목을 A(배포 전 필수 검증)·B(결함 수정)·C(상태 갱신 필요)·D(출시 후 보류)·E(철회)로 분류하고 10-2~10-6 계획, 백업·롤백, 007 읽기 전용 점검 절차, 원격 접근 승인 목록, 사용자 결정 항목(테스트 환경 구분 D-2 포함)을 정리했다. 상태 변경은 FT-OPS-012만 했고 VERIFIED 전환은 없다. 7-6은 범위 정의가 없어 확인 대기. 제품 코드·DB·배포·커밋 없음. [10-1 보고서](verification/10-1/README.md)

## 2026-12-15 · 10-2 서버·인증·DB 종합 검증 및 백업 준비 (Claude Code, 읽기 전용 조회)

사용자 확정: D-2 TEST·운영 공유 유지, D-3 7-6 철회, D-4 007 비교 후 결정, D-9 분리 커밋, 신규 기능 BACKLOG 출시 후 보류. TEST·운영 공유 서버(Railway `42aa3a25…`, f6f34f4) 정상, 12-11 이후 오류 로그 0·인증 재확인 실패 0. **서버가 보는 접속 주소는 Railway 내부 프록시 주소**(실플레이 로그로 확인)라 주소당 60 한도를 여러 사용자가 공유 → `MAX_CONNECTIONS_PER_IP=240` 설정 권고(R-9). 운영 Supabase 함수·RLS·권한은 저장소 001~007과 일치(마이그레이션 기록은 0건), 007은 이미 같은 본문·권한으로 설치돼 재적용 불필요·파일 등록 권고. Pages·`feature` push 자동 배포 없음, Railway는 `main` push 시 자동 배포 가능성. 10-3 착수 조건 P-1~P-8·중단 조건 정리. 원격 변경·백업·SQL·커밋 없음. 상태 변경 없음(FT-OPS-008은 신규 서버 배포 후 관찰이 완료 조건이라 유지). [10-2 보고서](verification/10-2/README.md)

## 2026-12-15 · 10-2 마감 및 10-3 사전 준비 (Claude Code)

P-3 로컬 롤백·혼용 검증 PASS(구↔신 서버가 같은 SQLite를 번갈아 읽어도 방·칩·좌석·방장·전적 보존, 중복 정산 0, 신→구 롤백 시 체크·무조건 콜 예약만 제거). R-6 운영 백업 세트 `20261215T083736Z` 완료(서버 무중단, 유휴 상태 파일 복사 + 전후 해시 동일·무결성 ok, Git 밖 로컬 보관). 007 migrations 등록·문서/12-11 기록 분리 커밋. 10-3은 변수(R-9)·서버(R-7)·TEST 웹(R-8) 실행 승인 대기. 상태를 VERIFIED로 바꾼 항목 없음(FT-OPS-014는 기존 VERIFIED, 이번 세트는 운영 수행 기록). [10-2 7절](verification/10-2/README.md#7-10-2-마감--10-3-사전-준비-2026-12-15-추가-승인-작업)

## 2026-12-15 · 10-3 정식 운영 배포 (Claude Code)

운영 서버(Railway `a0a3c887`)와 운영 웹(Pages `6b1d1229`, https://friends-table-staging.pages.dev)을 `566d605`로 배포, `MAX_CONNECTIONS_PER_IP=240` 적용(그 외 변수·Supabase 무변경). 배포 직전 운영 데이터는 백업 세트와 해시 동일. 검증 계정 2개로 구 웹+신 서버, 신 웹+신 서버 스모크 PASS(인증·방·초대 링크·재접속·착석 승인·게임·예약 호환·정산·친구·전적·접속 상태·직접 초대), 서버 오류 0·재시작 0, 기존 전적 488판·1121행 내용 보존. TEST 별칭은 구 웹 유지. 실기기·다인 실플레이·접근성은 미실행 → 10단계 남은 계획은 **출시 후 실사용 안정화**. 커밋·push 없음. 미검증(PASS 아님): iOS·Android 실기기, 설치형 PWA, 백그라운드, 실제 청취, 스크린리더, 3~6인 실플레이(FT-TEST-001~010·013 등 10-1 3.1절 항목은 상태 변경 없음). 검증 계정 `QA검증A`·`QA검증B`와 그 전적 5판·친구 관계 1건은 운영 DB에 남김. [10-3 보고서](verification/10-3/README.md)
