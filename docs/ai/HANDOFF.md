# AI 작업 인계 (Claude Code ↔ Codex)

## 2026-12-11 · TEST·PRODUCTION 동시 배포 완료

공식 웹 두 주소 및 공유 Railway가 `f6f34f4`로 갱신됐다. 기존 Volume의 SQLite 두 파일에 대해 FT-OPS-014 동일 세트 백업과 사본 검증을 완료했다. TEST 실서버에서 로그인·착석·정산·재접속·방장 위임을 통과했다. 이번 배포에는 지인 사전 승인 기능이 없다. [배포 ID와 검증 기록](../web-deployment.md#2026-12-11--testproduction-동시-배포-성공)

다음 작업자(현재 **Codex**)가 이 문서와 `git status`만으로 바로 이어갈 수 있게 정리한 단일 인계 기록이다. 공통 규칙은 [AGENTS.md](../../AGENTS.md), 작업 항목 상태는 [체크리스트](../DEVELOPMENT_CHECKLIST.md)가 기준이다. 상세 정책·근거는 여기에 복제하지 않고 원본 문서로 연결한다. 2026-12-03 이전의 긴 인계 기록(1~5단계, 6-1~6-4 경과, 멀티플레이 안정화 표, 과거 브랜치·백업 정보)은 커밋 `bfbb8c6`의 이 파일에 그대로 있다(`git show bfbb8c6:docs/ai/HANDOFF.md`).

**최신 인계 (2026-12-15) · 10-3 정식 운영 배포.** 운영 서버(Railway `a0a3c887`)와 운영 웹(Pages `6b1d1229`, https://friends-table-staging.pages.dev)을 `566d605`로 배포, `MAX_CONNECTIONS_PER_IP=240` 적용(그 외 변수·Supabase 무변경). 배포 직전 운영 데이터는 백업 세트와 해시 동일. 검증 계정 2개로 구 웹+신 서버, 신 웹+신 서버 스모크 PASS(인증·방·초대 링크·재접속·착석 승인·게임·예약 호환·정산·친구·전적·접속 상태·직접 초대), 서버 오류 0·재시작 0, 기존 전적 488판·1121행 내용 보존. TEST 별칭은 구 웹 유지. 실기기·다인 실플레이·접근성은 미실행 → 10단계 남은 계획은 **출시 후 실사용 안정화**. 커밋·push 없음. 롤백 시 서버는 `42aa3a25`+변수 삭제, 웹은 `bfdb7be7`, DB 복원은 별도 승인. [10-3 보고서](../verification/10-3/README.md)

**이전 인계 (2026-12-15) · 10-2 마감·10-3 사전 준비.** P-3 로컬 롤백·혼용 검증 PASS(구↔신 서버가 같은 SQLite를 번갈아 읽어도 방·칩·좌석·방장·전적 보존, 중복 정산 0, 신→구 롤백 시 체크·무조건 콜 예약만 제거). R-6 운영 백업 세트 `20261215T083736Z` 완료(서버 무중단, 유휴 상태 파일 복사 + 전후 해시 동일·무결성 ok, Git 밖 로컬 보관). 007 migrations 등록·문서/12-11 기록 분리 커밋. 10-3은 변수(R-9)·서버(R-7)·TEST 웹(R-8) 실행 승인 대기. [10-2 7절](../verification/10-2/README.md#7-10-2-마감--10-3-사전-준비-2026-12-15-추가-승인-작업)

**이전 인계 (2026-12-15) · 10-2 서버·인증·DB 읽기 전용 검증(원격 변경·커밋·배포 없음).** D-2(TEST·운영 공유)·D-3(7-6 철회)·D-4·D-9 확정. 다음은 D-9 분리 커밋, P-3 로컬 rollback 재현, R-9 연결 한도 결정, 10-3 착수 승인. [10-2 보고서](../verification/10-2/README.md)

**이전 인계 (2026-12-15) · 10-1 최종 배포 준비 및 잔여 작업 분류(조사·계획 전용 · 커밋·배포 없음).** 9-2 철회, FT-OPS-012 CANCELLED(사용자 결정). 다음은 사용자 결정 D-1~D-10과 10-2 착수 승인. [10-1 보고서](../verification/10-1/README.md) · 9절 첫 기록.

**이전 인계 (2026-12-14) · 8-2 최종 마감(FT-ANIM-001·005~009·013·014 VERIFIED · 로컬 범위 · `feature/seat-management` 커밋·push).** 사용자 승인, Codex R3 최종 PASS. main 병합·배포 없음. 다음 9단계는 별도 승인 전 미착수. 실기기·실제 청취·Safari/PWA/native·장기 성능은 10단계. [Codex R3](../verification/8-2/codex-r3/README.md) · [8-2 R3](../verification/8-2/r3/README.md)

**이전 인계 (2026-12-14) · 8-2 R3 Codex 최종 검증 결함 C82-F01~03 수정(IMPLEMENTED · 미커밋 · 배포 없음 · 사용자 검수 대기).** 스케줄러 지급 시점 판정(`PAYOUT_LATE_MS`), 서버 `pots[].awards`(선택) → `tableMotion.awardFlights`, 리바이 `forgetAbove`. **서버·공유 코드 변경 포함**(정산 알고리즘 무변경). 8-2 Chrome E2E 62/62 재확인 필요(환경 부하). 상세 [8-2 R3](../verification/8-2/r3/README.md). 아래 R2 인계는 이전 기록이다.

**이전 인계 (2026-12-14) · 8-2 R2 독립 UX 검수 승인 5건 반영(IMPLEMENTED · 미커밋 · 배포 없음 · 사용자 검수 대기).** 팟 효과음 = 지급 시작(`useTableMotion` `onPayout` → `useGameAudio.payoutStarted` → `AudioScheduler.release`), 정산 시 알약 제거, 올인 강조 레이어, 스플래시 이어받기·위치. 상세 [8-2 R2](../verification/8-2/r2/README.md) · [결정](../verification/8-2/ux-review/DECISION.md). 아래 R1 인계는 이전 기록이다.

**이전 인계 (2026-12-14) · 8-2 R1 사용자 피드백 AN82-01~04 반영(IMPLEMENTED · 미커밋 · 배포 없음 · 사용자 검수 대기).** 지급은 `armPayout`(카드 표시 상태 기준), 런아웃 미콜 반환, 올인 1,000 ms·글씨, 칩 시간 단축. 상세 [8-2 R1](../verification/8-2/r1/README.md). 아래 8-2 인계는 이전 기록이다.

**최신 인계 (2026-12-13) · 8-2 칩 이동·게임 애니메이션 구현(IMPLEMENTED · 미커밋 · 배포 없음 · 사용자 검수 대기).** 신규 `services/tableMotion.ts`·`hooks/useTableMotion.ts`·`components/TableMotion.tsx`, `PlayerPanel` `flash`, `PokerTable` `motionGeometry`. 상세·확인 환경 [8-2](../verification/8-2/README.md). 아래 8-1 인계는 이전 기록이다.

**최신 인계 (2026-12-13) · 8-1 사운드 최종 마감(FT-ANIM-017·018·019 VERIFIED · 로컬 범위 · `feature/seat-management` 커밋·push).** 버튼 클릭음(후보 A), 효과음 점검(S81-01), UI 효과음 설정, 배경 음악 개발 취소, Codex C81-01~04·C81-04-R1 수정. 실기기 항목은 FT-TEST-013 이관. 8-2 미착수. 9절 첫 기록과 [마감 근거](../verification/8-1/README.md#10-최종-마감-2026-12-13) 참조.

**이전 인계 (2026-12-13) · 7-5 실전 플레이 피드백 마감(VERIFIED 로컬 범위 · feature/seat-management 커밋·push · main 병합·배포 없음).** Codex 7-5 독립 검증 + R1 PASS, C75-01 해결. 다음은 최종 실전 테스트(실제 Windows 숫자 입력·한글 IME·전각, 모바일 실제 터치, 접근성(스크린리더·접근성 조작), 앱 백그라운드 복귀, OS Reduce Motion, 설치형 PWA·캐시된 구 세션 혼용)이며, 8-1 사운드는 미착수. 9절 첫 기록 참조.

**이전 인계 (2026-12-11) · 7-3-7 + 7-4 로컬 완료(CONDITIONAL PASS).** FT-OPS-014·FT-TEST-015 VERIFIED. FT-BUG-036(P2)·FT-TEST-018 BACKLOG. 다음 작업은 운영·실기기 후속 항목 확인이며 7-5·7-6·8단계는 미착수다. [검증 마감](../verification/7-3-7-to-4/README.md#15-로컬-마감)

**이전 인계 (2026-12-11) · 7-3-3~7-3-6 마감(VERIFIED 로컬 범위 · feature/seat-management 커밋·push · main 병합·배포 없음)** 9절 첫 기록과 [마감 기록](../verification/7-3-3-to-6/README.md#26-마감-2026-12-11)을 먼저 본다.

**이전 인계 (2026-12-10) · 7-3 최종 보완(FT-FEAT-014 수동 방장 위임 · FT-UI-035 갱신 · FT-BUG-035 IMPLEMENTED · 미커밋 · Codex 통합 독립 검증 대기)** 9절 첫 기록과 [검증 자료 19절~](../verification/7-3-3-to-6/README.md#19-최종-보완-범위와-승인-2026-12-10-사용자)를 먼저 본다.

**이전 인계 (2026-12-10) · 7-3-3~7-3-6 통합 구현(FT-BUG-034·FT-BUG-032·FT-UI-035 IMPLEMENTED · 7-3-4 변경 없음 · 7-3-5 정책 A 유지 · 미커밋 · Codex 독립 검증 대기)** 9절 첫 기록과 [검증 자료](../verification/7-3-3-to-6/README.md)를 먼저 본다.

**이전 인계 (2026-12-10) · 7-2-6·7-2 전체 마감: 사용자 CONDITIONAL PASS 승인 · FT-TEST-019 VERIFIED · 제품 코드 무변경 · 커밋 `docs: complete cumulative performance verification`(feature/seat-management push, 배포 없음)** 잔존 조건과 7-3·7-4·7-5·8단계 인계는 [체크리스트](../DEVELOPMENT_CHECKLIST.md) FT-TEST-019 절·9절과 [검증 자료](../verification/7-2-6/README.md) 9·14절. 9절 첫 기록을 먼저 본다. **7-3은 사용자 별도 승인 전 미착수.**

**이전 인계 (2026-12-10) · 7-2-6 검증 완료(FT-TEST-019 IMPLEMENTED → 같은 날 사용자 승인으로 VERIFIED)** [검증 자료](../verification/7-2-6/README.md).

**이전 인계 (2026-12-10) · 7-2-5 마감: 사용자 A안 승인 · FT-TEST-016 VERIFIED · 제품 코드 무변경 · 커밋 `docs: complete settlement performance assessment`(feature/seat-management push, 배포 없음)** 상태 복제·정산 저장 구조 유지, 최적화 미적용. 재평가 조건 FT-TEST-018(7-4), 메시지 상한 관찰은 7-3 R71-06 검토 자료. 9절 첫 기록과 [검증 자료](../verification/7-2-5/README.md) 13절을 먼저 본다. **7-2-6은 사용자 승인 전 미착수.**

**이전 인계 (2026-12-09) · 7-2-4 마감: 사용자 A안 승인 · FT-TEST-017 VERIFIED · 제품 코드 무변경 · 커밋 `docs: complete checkpoint and broadcast performance assessment`(feature/seat-management push, 배포 없음)** checkpoint·브로드캐스트 구조 유지, 최적화 보류(R71-08 해결 아님). 재평가 조건 FT-TEST-018(7-4), 구버전 복기 payload FT-TEST-014(7-5). 9절 첫 기록과 [검증 자료](../verification/7-2-4/README.md). **7-2-5는 사용자 승인 전 미착수.**

**이전 인계 (2026-12-09) · 7-2-3 마감: FT-BUG-031 VERIFIED(사용자 최종 승인 · Codex 최종 CONDITIONAL PASS, R2-01·02 PASS · 잔존 조건 승인 · 커밋 `perf: reduce repetitive diagnostic logging` · feature/seat-management push(배포 없음) · FT-BUG-032 BACKLOG · 7-2-4 승인 대기)** 9절 첫 기록과 [검증 자료 15절](../verification/7-2-3/README.md#15-최종-마감-codex-최종-검증-conditional-pass--사용자-승인-verified-2026-12-09)·[testing.md 마감](../testing.md#7-2-3-최종-검증-요약마감-2026-12-09-ft-bug-031-verified)을 먼저 본다.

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

## 1. 기준점 (2026-12-10 갱신)

| 항목 | 값 |
| --- | --- |
| 프로젝트 | **Table Mate / 테이블 메이트** (PLAY · LEARN · IMPROVE). 저장소·패키지·저장 키·초대 URL·PWA 정체성 등 시스템 식별자는 옛 이름(`boardgame`, `friends-table`) 유지 |
| 저장소 | `https://github.com/jaewon31/boardgame` · 작업본 `C:\Users\jwseo\Desktop\boardgame` |
| 작업 브랜치 | `feature/seat-management` (신규 브랜치 생성·전환은 사용자 승인) |
| 마지막 GitHub 백업 | 2026-12-10 7-3-1 마감 커밋 `fix: preserve seats and recover safely after authentication failure`(부모 74540cf)를 feature/seat-management에 push(배포·main 병합 없음). 이전: 2026-12-09 7-2-4 마감 커밋 `docs: complete checkpoint and broadcast performance assessment`(부모 d167a7f, 문서·측정 스크립트·결과만)를 feature/seat-management에 push(배포 없음). 이전: 2026-12-09 7-2-3 마감 커밋 `perf: reduce repetitive diagnostic logging`(부모 1eff37c)과 후속 CI 기록 문서 커밋을 feature/seat-management에 push(배포 없음). 이전: 2026-12-09 7-2-2 마감 커밋 `perf: defer audio initialization and suspend idle scheduler`(부모 cc40c81)을 feature/seat-management에 push(배포 없음). 이전: 2026-12-08 7-2-1 마감 커밋 `perf: reduce unnecessary client rendering and clock updates`(부모 1ea3831)을 feature/seat-management에 push(배포 없음). 이전: 7-1 후속 마감 025a047과 후속 문서 커밋을 feature/seat-management에 push(Railway 트리거 0·PR 배포 꺼짐, Cloudflare Preview Idle 확인 후). 이전: 7-1-1 마감 6b1c80a(백업 전 원격 48a84f6); 실제 결과는 `git ls-remote origin refs/heads/feature/seat-management`로 확인 |
| 최신 로컬 커밋 | `fix: preserve seats and recover safely after authentication failure`(7-3-1 마감) → 74540cf → `docs: complete checkpoint and broadcast performance assessment`(7-2-4 마감, 문서만) → d167a7f `docs: record 7-2-3 CI verification` → d518e03 `perf: reduce repetitive diagnostic logging` |
| 남겨 둔 미추적 파일 | `.agents/`, `supabase/migrations/007_friend_stats_permission.sql` — 건드리지도 커밋하지도 않는다(007은 FT-OPS-002, 미적용) |
| 원격 `main` | `e230511` (운영 Railway 배포 소스). main 병합·push 금지(별도 승인) |
| 실제 서비스 배포 | 운영 Railway `@boardgame/server` = 2026-11-23 `main` `e230511`, Cloudflare Pages Production = `deploy/web-staging`(2026-12-02 읽기 전용 확인). **6-3 이후 UI(6-4·6-5-1)는 어느 환경에도 배포되지 않음** |
| 다음 단계 | 운영·실기기 후속 검증 및 별도 승인 시 FT-TEST-018. FT-BUG-036은 인증 종료 정책을 유지하며 P2 BACKLOG. [검증 한계](../verification/7-3-7-to-4/README.md#12-실제-운영-환경-미검증-로컬과-구분) |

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

- **2026-12-10 운영 목표(사용자 결정, 조기 배포):**
  - 승인된 지인만 이용하는 완전 폐쇄형 무료 서비스. 목표는 조기 배포다.
  - 동시 플레이 최대 10명. 안정성 검증은 관전자·여유분을 포함해 최대 20명 수준, 대표 다중 방 검증은 2개 방 수준, 연속 플레이 검증은 2~3시간.
  - 제외: 대규모 트래픽 대응, 서버 확장 최적화, 불필요한 추가 최적화와 반복 검증.
  - 우선: 출시 차단 결함과 실제 플레이에 영향을 주는 문제.
  - 최소화: 고급 UI·사운드·애니메이션 개선.
  - 유지: 기존 인프라, 제품의 핵심 안전성·칩 정산 검증.
  - 7-3-7과 7-4의 로컬 검증을 마감했다. 운영·실기기 검증은 후속 범위로 넘겼다.
  - 기존 완료 작업과 검증 자료는 삭제하지 않는다.

- **2026-12-15 운영 정책 변경(사용자 결정, 위 내용보다 우선):** 9-2 관리자 승인 기반 폐쇄형 서비스 구현 철회, FT-OPS-012 CANCELLED. 접속 링크를 직접 전달하는 지인 중심 무료 운영(링크 전달은 기술적 가입 제한이 아님). 기존 익명·이메일 인증, 서버 인증·세션·친구 관계·게임 권한 정책 유지. 관리자 가입 승인·관리자 UI 미구현. 홍보·광고·결제·후원·수익화·GTO 제외 유지. 기존 계정·친구·전적 보존. [결정](../decisions.md#2026-12-15--9-2-관리자-승인-기반-폐쇄형-서비스-철회와-운영-정책-사용자-결정)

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
- (2026-12-10 7-3 최종 보완으로 처리, IMPLEMENTED·VERIFIED 아님) 대기실 상태 문구 겹침(FT-BUG-035), "방장 · " 중복(FT-UI-035), 관전 중 방장 상단 표시. 실기기·스크린리더 미검증.
- (2026-12-10 7-3-2 FT-BUG-005 VERIFIED로 로컬 검증 범위 해결. 실제 Supabase·Railway·실기기는 후속 통합 테스트) FT-BUG-033(7-3-1, VERIFIED · CONDITIONAL PASS) 7-3-2 출시 전 필수 해결: 메시지를 보내지 않는 연결의 수동 게임 데이터 수신, 서버 주도 인증 유효기간 부재, 일시적 인증 장애 분류 확대에 따른 데이터 수신 유지 범위 증가, heartbeat 5초가 보안 유효기간을 보장하지 않는 문제. 추가 후속: 종료된 소켓의 진행 중 인증 RPC가 완료까지 남는 구조, 동시 연결 상한(240)과 대기 인증 RPC 개수 상한이 서로 다름, 인증 작업 취소·동시 인증 요청량 관리(7-3-2 인증 RPC 최적화·7-3-3 연결 제한 검토로 연결, 메모리 누수 확인 아님). 서버 카운터는 Supabase 로그인 최신성의 증거가 아님.
- FT-BUG-033(7-3-1) 실제 Supabase 토큰 갱신·만료·시계 오차, 실제 네트워크 장애, 실기기·설치형 PWA 미검증. heartbeat 미전송 소켓이 세션 종료 뒤에도 방 데이터를 받는 수동 수신 위험(heartbeat는 보안 유효기간 아님), 서버 주도 인증 유효기간 부재, 일시 장애 분류에 따른 연결 유지 범위 확대는 7-3-2 필수 검토·출시 전 해결 조건(R2에서도 유지, 인증 캐시·TTL 미구현).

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

### 2026-12-15 KST · Claude Code · 마감(10-2 P-3·운영 백업·커밋)
- 브랜치/HEAD: feature/seat-management · `16b47f4` 기준, 문서·SQL 커밋 A(10단계 문서)·B(12-11 배포 기록)·C(007 등록) 후 push.
- P-3: `git archive f6f34f4` 서버와 작업 트리 서버로 격리 SQLite 공유 5단계 + 실제 진입점 4조합 PASS. 관련 서버 테스트 42/42, 모바일 31/31 PASS. 스크립트·결과 `docs/verification/10-2/p3/`.
- R-6: 세트 `ft-ops-014-f6f34f4-20261215T083736Z`, 서버 무중단(SSH로 /tmp 복사, 원본 전후 해시 동일, 저널 헤더 0, WAL 없음, integrity ok). 로컬 `%USERPROFILE%\TableMateBackups\`. 컨테이너 임시 사본 삭제.
- 미실행: 변수 변경·서버 배포·Pages 게시·SQL·운영 DB 수정·main 병합.
- 검수 요청 사항: P-3 하네스가 `index.ts`와 같은 연결 방식인지, 백업 일관성 논리(단독 잠금 모드 + 유휴 + 해시 안정).
- 승인 대기: R-9(--skip-deploys)·R-7(railway up)·R-8(TEST 웹) 실행.

### 2026-12-15 KST · Claude Code · 조사(10-2 서버·인증·DB 종합 검증, 읽기 전용)
- 브랜치/HEAD/dirty: feature/seat-management · `16b47f4` · 기존 미커밋 보존.
- 한 일: 승인된 R-1~R-5 읽기 전용 조회(Railway status·deployments·변수 이름·logs·metrics·volume, Pages 설정·배포 목록, Supabase pg_catalog·집계·advisors·logs, health). 신규 `docs/verification/10-2/README.md`. `decisions.md` 10-2 확정 절, `AGENTS.md` 6절 D-2 안내 1줄, 체크리스트·PROJECT_STATUS 요약.
- 핵심 결과: 접속 주소 = Railway 내부 프록시(주소당 60 공유), Supabase 설치본 = 저장소 001~007(기록 0건), 007 재적용 불필요, 12-11 이후 서버 오류 0, Railway `main` 연결.
- 실행한 테스트: 없음(CI PASS 인용). 미실행: 백업·다운로드·SSH·SQL·변수 변경·배포·계정 생성·커밋.
- 검수 요청 사항: 2.1절 프록시 판정(로그 대조 방법), 2.2절 연결 수 추정, 2.7절 rollback 호환 판단(P-3 로컬 재현 전).
- 승인 대기: D-9 커밋, R-9, 10-3(R-6·R-7·R-8).

### 2026-12-15 KST · Claude Code · 조사·계획(10-1 최종 배포 준비 및 잔여 작업 분류)
- 브랜치/HEAD/dirty: feature/seat-management · `16b47f4` · 기존 미커밋(12-11 배포 기록, `.agents/`, 007 SQL, 8-2 webm) 보존.
- 한 일: 운영 정책 변경 반영(`AGENTS.md` 운영 방향, `decisions.md` 12-15 절, 체크리스트 FT-OPS-012 CANCELLED·10-1 절, PROJECT_STATUS, 이 문서 3절, web 문서 3개 맨 위 안내). 신규 `docs/verification/10-1/README.md`(A~E 분류, 환경 조사, 백업·롤백, 007 읽기 전용 점검, 10-2~10-6 계획, 승인·결정 목록).
- 실행한 테스트: 없음(문서 작업, HEAD CI PASS 기록 인용).
- 미실행: 원격 조회(Railway·Cloudflare·Supabase), 배포, SQL, 커밋·push, VERIFIED 전환, 10-2 이후 작업.
- 검수 요청 사항: 분류표 3절 근거, 2.1절 구버전 혼용 판단(`f6f34f4` `restorePreActions`), 연결 제한(`TRUSTED_PROXY_IPS` 미설정) 위험 판단.
- 승인 대기: 10-1 결과, D-2 테스트 환경 구분, D-3 7-6, 10-2 착수.

### 2026-12-15 KST · Claude Code · 수정(9-1 Linux CI 테스트 경로 대소문자)
- 원인: 최초 push `567cbfe`의 GitHub Actions Check project 실패: `apps/mobile/test/presence-client.test.cjs:135`가 `../src/services/roomClient.ts`를 읽었으나 실제 파일은 `RoomClient.ts`다. 대소문자를 구분하지 않는 Windows 로컬(모바일 354/354)에서는 통과했고 Linux CI에서 ENOENT로 모바일 테스트 1건이 실패했다. Verify server image는 성공.
- 한 일: 테스트 경로만 `RoomClient.ts`로 수정(제품 코드 무변경). 9-1 추가·변경 테스트 11개 파일과 E2E 스크립트의 경로 리터럴 56개를 대소문자 정확 일치로 검사해 불일치 0(수정 전 파일은 1건 검출). 관련 모바일 테스트 46/46, `git diff --check` 통과. 커밋 `fix(test): correct RoomClient filename casing for Linux CI`.
- 상태: FT-FEAT-016·017 VERIFIED(로컬 범위) 유지. main 병합·배포·운영 DB 변경 없음. 9-2 미착수. [7.1](../verification/9-1/r5/README.md#71-ci-실패-수정-2026-12-15)

### 2026-12-15 KST · Claude Code · 마감(9-1 최종 완료 및 원격 백업)
- 브랜치/HEAD: feature/seat-management · 기준 HEAD `a13a837` · 9-1 + R1~R5를 커밋 `feat: finalize friend presence and direct game invitations`으로 origin에 push(해시는 `git log`). 제외(작업 트리에 미커밋 보존): `.agents/`, `supabase/migrations/007_friend_stats_permission.sql`, 12-11 배포 기록(`web-*.md` 3개 및 체크리스트·PROJECT_STATUS·HANDOFF의 12-11 절), 8-2 UX webm.
- 한 일: 사용자 승인으로 Codex R5 최종 PASS 반영. FT-FEAT-016 VERIFIED 유지, FT-FEAT-017 VERIFIED 전환, 9-1 조건부 완료(로컬 범위). 제품 코드 추가 수정 없음, 전체 테스트 재실행 없음(최종 집계 인용).
- 최종 집계: 서버 826/826 · 모바일 354/354 · Chrome E2E 21/21 · presence 집중 80/80 · 인증·세션 인계 집중 81/81 · R5 서버 5/5·모바일 8/8 · Codex R5 독립 서버 15/15·모바일 11/11 · TypeScript·export·release·diff-check PASS · 4인 게임 E2E R3 PASS 참조.
- 승인 정책: 최종 친구 RPC 스냅숏 이후의 미관측 외부 DB 변경, 서버 단일 처리가 보장되는 중복 응답 경합은 사용자 승인 정책.
- 10단계 이관: 실제 Supabase RPC·iOS·Android 실기기·설치형 PWA·백그라운드·스크린리더는 10단계 필수 검증.
- 미실행: main 병합, Cloudflare Pages·Railway 배포, 운영 Supabase·DB 변경. 8191 로컬 테스트 서버 종료.
- 다음: 9-2는 별도 승인 전 미착수.

### 2026-12-14 KST · Claude Code · 수정(9-1 R5 — 초대 응답 대기 복구, Codex R4-01)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `a13a837` · 9-1 + R1~R5 미커밋. 기존 보고서·codex-*·E2E 결과·12-11 배포 기록·`.agents/`·007 SQL·8-2 webm 보존.
- 한 일: `presenceClient.ts`(응답 대기 Map·`answering` 상태·오류 후 목록 요청 1회·목록 기준 해제), `GameInviteDialog.tsx`(대기 판정을 연결 상태로, 디자인 무변경), `presence.ts`(`sync`에도 `inviteList`). 신규 `presence-r5.test.ts`(5), `presence-client-r5.test.cjs`(6), `presence-client-r5-repro.test.cjs`(2). FT-FEAT-016 VERIFIED(로컬 범위, 사용자 승인), FT-FEAT-017 IMPLEMENTED 유지. [R5](../verification/9-1/r5/README.md)
- 실행한 테스트와 결과: R5 서버 5/5·모바일 8/8(R4에서 재현 FAIL), presence 집중 80/80, 인증 집중 81/81, 서버 826/826, 모바일 354/354, Chrome E2E 21/21(`r5/e2e`), typecheck·export·release·diff-check PASS. 8191 서버 R5 코드로 재시작.
- 미검증: 실제 Supabase 일시 장애, 실기기·PWA·백그라운드·스크린리더 → 10단계. 다른 요청의 오류와 응답 자신의 복구 목록이 엇갈리는 이론적 경계(서버 1회 처리로 상태 불변)는 보고서 2절.
- 승인 대기: Codex 재검수, FT-FEAT-017 상태 판단, 커밋·push·배포, 9-2 착수.

### 2026-12-14 KST · Claude Code · 수정(9-1 R4 — 소셜 상태 복구 결함 2건, Codex R3-01·02)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `a13a837` · 9-1 + R1~R4 미커밋. 기존 보고서·codex-*·E2E 결과(`r2/e2e`·`r3/e2e` 포함)·12-11 배포 기록·`.agents/`·007 SQL·8-2 webm 보존.
- 한 일: `presence.ts` `resume`(조회 실패 시 `new` 소켓에 빈 전체 상태, 이후 `inviteList`), 공유 `inviteList` 메시지, `presenceClient.ts` `inviteList` 처리(카드 교체). lobby 변경 없음. 신규 `presence-r4.test.ts`(10), `presence-client-r4.test.cjs`(3). [R4](../verification/9-1/r4/README.md)
- 실행한 테스트와 결과: R4 서버 10/10·클라이언트 3/3(R3 구현에서 8·2 FAIL 재현), presence 집중 75/75, 인증 집중 81/81, 서버 821/821, 모바일 346/346, Chrome E2E 21/21(`r4/e2e`), typecheck·export·release·diff-check PASS. 8191 서버 R4 코드로 재시작.
- 미검증: 실제 Supabase RPC, 실기기·PWA·백그라운드·스크린리더 → 10단계. 4인 게임 E2E는 게임 경로 무변경으로 재실행하지 않음(R3 PASS 참조).
- 검수 요청 사항: `resume`의 빈 상태 조건(`!ok && state === 'new'`)과 전송 결과에 따른 상태 전이, `inviteList` 전송 시점(`ready` 이후·`sweep` 후), 클라이언트의 등록 전·이전 소켓 목록 무시.
- 승인 대기: Codex 재검수, 커밋·push·배포, 9-2 착수.

### 2026-12-14 KST · Claude Code · 수정(9-1 R3 — 잔여 결함 3건, Codex R2-01~03)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `a13a837` · 9-1 + R1 + R2 + R3 미커밋. 보존: 9-1·R1·R2 보고서, `codex-final/`·`codex-r1/`·`codex-r2/`, 기존 E2E 결과·캡처(`r2/e2e` 포함), 12-11 배포 기록 hunk, `.agents/`, 007 SQL, 8-2 UX webm 7개.
- 한 일:
  - `presence.ts`: 생성 중 초대 쌍 추적·무효화(`pendingOf`), 소켓별 전달 상태(`new`/`ready`/`resync`), `resume`, `abandonJoin(account, id)`.
  - `lobby.ts`: `send()`가 전달 여부를 반환, 인증 복구 시 presence `resume`, 소유권 인정 요청만 초대 취소.
  - 신규 `presence-r3.test.ts`(10). 클라이언트 변경 없음.
  - [R3](../verification/9-1/r3/README.md)
- 실행한 테스트와 결과:
  - R3 10/10(R2 구현에서 9 FAIL 재현).
  - presence 집중 65/65 · 인증 집중 81/81 · 서버 811/811 · 모바일 343/343.
  - Chrome E2E 21/21(`r3/e2e`) · 게임 E2E PASS.
  - typecheck · export · release · diff-check PASS.
  - 8191 서버를 R3 코드로 재시작했다.
- 미검증: 실제 Supabase RPC, 실기기·PWA·백그라운드·스크린리더 → 10단계. R2-03의 제3자 인증 실패 경로는 와이어로 결정적 재현이 불가해 presence 수준 호출로 검증했다.
- 검수 요청 사항: `pendingOf` 해제 경로(`finally`), 전달 실패 시 상태 전이, `resume` 호출 조건(`!wasValid && auth.missed && presenceOwner`), 초대 변경 경로의 소유권 검사 순서.
- 승인 대기: Codex 재검수, 커밋·push·배포, 9-2 착수.

### 2026-12-14 KST · Claude Code · 수정(9-1 R2 — 초대 권한 확정 및 인증 경합, Codex R1-01~04)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `a13a837` · 9-1 + R1 + R2 미커밋. 보존: 9-1·R1 보고서, `codex-final/`, `codex-r1/`, 기존 `e2e-result.json`·`captures/`, 12-11 배포 기록 hunk, `.agents/`, 007 SQL, 8-2 UX webm 7개.
- 한 일:
  - `presence.ts`: 단일 조회 + 1회 게시, 새 연결은 새 조회 후에만 상태, 3초 지연 조회, 초대 조회는 요청 연결 토큰, 수락 시 코드 없음, `abandonJoin`.
  - `lobby.ts`: `joinInvite` 파싱, 조회 후 `validUntil`·로그인·인계 재검사, 방 인스턴스 확인.
  - 공유 타입: `joinInvite`.
  - 모바일 `App.tsx`·`RoomClient.ts`: 초대 ID 입장, 거절 알림.
  - 신규 `presence-r2.test.ts`(14), 기존 presence 테스트 R2 프로토콜 반영.
  - [R2](../verification/9-1/r2/README.md)
- 실행한 테스트와 결과:
  - R2 14/14(R1 구현·R1 형식에서 7 FAIL 재현).
  - 서버 801/801 · 모바일 343/343 · Chrome E2E 21/21(`r2/e2e`) · 게임 E2E PASS.
  - typecheck · export · release · diff-check PASS.
  - 8191 서버를 R2 코드로 재시작했다.
- 미검증: 실제 Supabase RPC, 실기기·PWA·백그라운드·스크린리더 → 10단계. 외부 DB 스냅숏 경계는 승인된 한계로 기록했다.
- 검수 요청 사항: 조회 후 동기 구간에 `await`가 없는지, `inviteJoins` 감시의 인계 판정, `publish` 1회 게시와 지연 조회 타이머 정리, 방 코드가 `joined` 이전 어떤 프레임에도 없는지.
- 승인 대기: Codex 재검수, 커밋·push·배포, 9-2 착수.

### 2026-12-14 KST · Claude Code · 수정(9-1 R1 — 친구 권한·초대 경합·서버 자원, Codex C91-01~04)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `a13a837` · 9-1 + R1 미커밋. 보존: Codex FAIL 보고서 `verification/9-1/codex-final/`, 12-11 배포 기록 hunk, `.agents/`, 007 SQL, 8-2 UX webm 7개.
- 한 일:
  - 서버 `presence.ts` 재작성(계정+로그인 범위, 모든 상태 전송을 새 친구 읽기로 허가, 회수 순번 가드·`removed`·실패 시 닫힘, 수락 시 친구 재확인, `prepareJoin`/`commitJoin`/`joinSettled`, 제한 동기 재확인).
  - `lobby.ts`: 방 인스턴스 id, `join.inviteId` 입장 블록, 거절 문구.
  - 공유 타입: 선택 필드 2개.
  - 모바일: `removed` 처리, 초대 입장 `inviteId`·다른 방에서 이동 안 함, 목록 새로고침 시 재확인.
  - 테스트: `presence-r1.test.ts`(18), `support/measure-presence-r1.ts`, 기존 presence 테스트 R1 흐름 반영(삭제·무력화 없음).
  - E2E: 진행 중 게임 초대·관전·착석 요청 추가.
  - [R1](../verification/9-1/r1/README.md)
- 실행한 테스트와 결과:
  - R1 회귀 18/18(수정 전 코드로 14 FAIL 재현).
  - 서버 787/787 · 모바일 343/343 · Chrome E2E 21/21 · `test-game-e2e.cjs` PASS.
  - typecheck · export:web · check-web-release · `git diff --check` PASS.
  - 로컬 사용자 테스트 서버 8191을 R1 코드로 재시작했다.
- 미실행·실패·미검증:
  - 실제 Supabase RPC, 실기기·PWA·백그라운드·스크린리더 → 10단계.
  - 잔여 경합: 삭제 직전 시작·직후 응답한 읽기의 1회 전송(≤4초), DB만 삭제되고 양쪽 변경이 없을 때 표시 잔존(목록 새로고침 10초 내 회수). 신규 SQL 불필요.
- 검수 요청 사항: 회수 순번 가드의 늦은 응답 처리, `commitJoin` 동기 구간과 기존 입장 경로 사이에 await가 없는지, 계정+로그인 범위가 다른 세션 결과를 공유하지 않는지.
- 승인 대기: 사용자·Codex 재검수, 커밋·push·배포, 9-2 착수.

### 2026-12-14 KST · Claude Code · 구현(9-1 친구 접속 상태·직접 게임 초대)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `a13a837` · 9-1 미커밋. 보존(무관): 12-11 배포 기록 hunk, `.agents/`, 007 SQL, 8-2 UX webm 7개.
- 한 일: 서버 `presence.ts`(접속 상태·초대, 메모리 전용, 초대별 타이머 없음)·`friendDirectory.ts`(본인 토큰 `list_friends`)·`lobby.ts`(옵션 `friends`/`inviteTtlMs`, 메시지 3종 파싱, 접속 상태 연결의 인증 재검증·만료·세션 불일치 일반화, 상태 변경 훅)·`index.ts` 연결. 공유 타입(`packages/shared`). 모바일 `presenceClient.ts`·`usePresence.tsx`·`FriendPresence.tsx`·`GameInviteDialog.tsx`, App·SideMenu·LobbyScreen·FriendsScreen 연결. 테스트 3파일 신규, 기존 하네스 2개 import 스텁 추가. E2E·로컬 사용자 테스트 `scripts/test-friends-9-1-e2e.cjs`. [9-1](../verification/9-1/README.md)
- 실행한 테스트와 결과: 서버 766/766 · 모바일 342/342 · Chrome 다계정 E2E 19/19 · `test-game-e2e.cjs` PASS · TypeScript(mobile·server) · export:web · check-web-release · `git diff --check` 통과.
- 미실행·실패·미검증: 실기기·네이티브 백그라운드·실제 모바일 네트워크, 운영 Supabase `list_friends` 실호출, 화면 낭독기, 진행 중 핸드에 초대로 입장하는 브라우저 시나리오.
- 검수 요청 사항: 접속 상태 연결의 인증 일반화(`authOwner`)가 회원 연결 동작을 바꾸지 않는지, 상태가 비친구에게 새지 않는지, 수락 재확인 순서, 구버전 서버에서 기능이 꺼지는지.
- 승인 대기: 사용자 검수, 대기실 "친구 초대" 아이콘 유지 여부, 커밋·push·배포, 9-2 착수.

### 2026-12-14 KST · Claude Code · 마감(8-2 최종 완료 처리·커밋·push)
- 브랜치/HEAD/dirty: feature/seat-management · 기준 `9d7867d` → 8-2 마감 커밋(해시는 커밋 로그 참조). 제외해 보존: 12-11 배포 기록(`web-deployment.md`, `web-device-checklist.md`, `web-existing-server-runbook.md` 및 체크리스트·PROJECT_STATUS·HANDOFF의 12-11 hunk), `.agents/`, 007 SQL, UX 검수 원본 영상 webm 7개(약 35 MB, 로컬 보존).
- 한 일: 사용자 승인으로 FT-ANIM-001·005~009·013·014 VERIFIED(조건부 · 로컬 범위). 체크리스트·PROJECT_STATUS·HANDOFF·testing·decisions·architecture·8-2/R3 보고서 상태 갱신. 제품 코드 추가 수정 없음.
- 실행한 테스트와 결과: 전체 테스트 재실행 없음(사용자 지시). 최종 집계 서버 746/746 · 모바일 336/336 · 8-2 Chrome 62/62 · 8-1 48/48 · 8-1 R1 7/7 · 7-5 32/32 · TypeScript·export·release PASS · Codex R3 PASS. `git diff --check`는 커밋 전 실행.
- 미검증: 실기기·실제 청취·Safari/PWA/native·장기 성능(FT-ANIM-016) → 10단계. 이전 Chrome 프레임 지연의 외부 원인 미확정. 구 웹 번들 ↔ 신 서버 교차 버전 브라우저 실행 없음(소스·JSON 구조로 확인).
- 검수 요청 사항: 없음(마감).
- 승인 대기: 9단계 착수, main 병합, 배포.

### 2026-12-14 KST · Claude Code · 수정(8-2 R3, Codex 최종 검증 C82-F01~03)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `9d7867d` · 8-2 + R1 + R2 + R3 미커밋. Codex FAIL 보고서·증거, 12-11 배포 기록 hunk, `.agents/`, 007 SQL 보존.
- 한 일: F01 `audioScheduler.ts` 해제된 팟 큐는 시작 시각 틱에서 시작 또는 제거(준비 우선 탐색 예외는 이 큐만), seek가 `PAYOUT_LATE_MS`(220) 넘으면 미재생, 레인 점유 시 제거. F02 `hand.ts` `finish`가 `pots[i].awards` 기록(`viewFor` 복사), `shared` 선택 필드, `tableMotion.awardFlights`(검증된 awards → 단독 팟 총액 → 구 서버는 `payouts` 합산, 없으면 칩 없음). F03 `forgetAbove`(현재 paidIn 초과 키·대기 강조 정리, 복원 포함).
- 실행한 테스트와 결과: R3 집중 17/17(이전 14 실패) · probe-r3 이전 3 실패 → 0 · 모바일 336/336 · 서버 746/746(신규 pot-awards 3, 기존 3개 pots 비교에 awards 추가) · typecheck · 8-1 48/48 · 8-1 R1 7/7 · 7-5 32/32 · 게임 E2E · export·릴리스·diff 통과 · 8-2 E2E R3 단언 통과, 전체 59/62·59/62·57/62(시간 단언, R3 이전 코드 대조 56/62 동일 유형).
- 미검증: 8-2 E2E 62/62(부하 낮은 환경 재실행), 실기기 음원 준비 지연 빈도와 팟 생략 청취 체감, 운영 체크포인트.
- 검수 요청 사항: `PAYOUT_LATE_MS` 220 ms의 적정성, 구 서버 분할 팟 대체 정책(수령자당 합산액), 서버 `awards` 추가가 정산과 독립인지.
- 승인 대기: 사용자 검수, 커밋.

### 2026-12-14 KST · Claude Code · 수정(8-2 R2, 독립 UX 검수 승인 5건)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `9d7867d` · 8-2 + R1 + R2 미커밋. 12-11 배포 기록 hunk, `.agents/`, 007 SQL 보존. 두 독립 검수 보고서·evidence 보존.
- 한 일: UX-M1 `potCollect` 큐 `waitFor: 'payout'`, 지급 시작 시각(`payoutAt`)을 `onPayout`으로 알리고 스케줄러 `release`가 그 시각에 시작(팟→승리→셔플 순서 유지, cancel이 보관 시각 제거). 예외: 해제된 팟 큐는 액션음을 기다리지도 끊지도 않음(다른 결과 큐는 8-1 규칙). UX-M2 `betEntry` complete → 알약 없음, 마지막 수집 `early`. UX82-01 `PanelFlashView`를 `panel-status` 앞으로. UX-R2 `mergeMotion` 스플래시 `from`(`allInOpacity`). UX-R3 `showsAllInEquity`일 때만 스플래시를 지분 문구 위로.
- 실행한 테스트와 결과: R2 집중 12/12(`R2_SRC=<이전 src>` 0/12) · 모바일 319/319 · typecheck · 8-2 E2E 60/60 · 8-1 48/48 · 8-1 R1 7/7 · 7-5 32/32 · 게임 E2E · export·릴리스·diff 통과 · 서버 743/743 재사용.
- 미검증: 실제 청취(폴드음+팟음 동시 재생 체감 포함), 실기기·Safari·PWA·네이티브, 실제 OS 백그라운드 → 10단계.
- 검수 요청 사항: 결과 레인 예외 범위(해제된 팟 큐만), 해제가 큐보다 먼저 오는 경로(보관 8핸드), 스플래시 상향으로 상대 베팅 알약과 일시 겹침 증가(R2 보고서 4절).
- 승인 대기: 사용자 검수, 커밋.

### 2026-12-14 KST · Claude Code · 수정(8-2 R1, 사용자 피드백 AN82-01~04)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `9d7867d` · 8-2 + R1 미커밋. 12-11 배포 기록 hunk, `.agents/`, 007 SQL 보존.
- 한 일: AN82-01 결과 스냅샷에서 지급을 분리해 카드 표시 상태(`CardPresentation`)로 시작 시각 계산(`armPayout`, `SHOWDOWN_HOLD_MS` 400, 타이머 없음). AN82-02 원인 = 런아웃 미콜 금액 수집 → `potDisplay.refunds`(runout) 반환. AN82-03 올인 1,000 ms·직립 TM Inter Bold·라벤더·반투명 캡슐. AN82-04 `MOTION_MS` 120/150/220. 테스트 E2E·런처 페이지에 번들 폰트 주입(픽스처는 폰트를 불러오지 않았음).
- 실행한 테스트와 결과: R1 집중 17/17(8-2 빌드 10 실패) · 모바일 307/307 · typecheck · 8-2+R1 E2E 38/38 · 7-5 32/32 · 8-1 R1 7/7 · export·릴리스·diff 통과 · 서버 743/743 재사용.
- 미검증: 사람 확인, 실기기, 쇼다운 대기 400 ms 체감(지시서에 수치 없음 → 사용자 확인), 첫 핸드 블라인드 마지막 프레임 지연(헤드리스).
- 검수 요청 사항: 런아웃 반환 1회 보장(`returned`), 지급 대기 중 핸드 전환·재접속 폐기, `cards` 미전달 호스트의 즉시 지급 동작.
- 승인 대기: 사용자 검수, 커밋.

### 2026-12-13 KST · Claude Code · 구현(8-2 칩 이동·게임 애니메이션)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `9d7867d` · 8-2 제품·시험·스크립트·문서 미커밋. 12-11 배포 기록 hunk, `.agents/`, `007_friend_stats_permission.sql`은 기존 미커밋으로 보존(손대지 않음).
- 한 일: 서버 스냅샷 diff 추적기(`tableMotion.ts`, App 단계 `useTableMotion`) → 표시 전용 레이어(`TableMotion.tsx`, pointerEvents none, 타이머 없음, Reduce Motion이면 끔). 베팅 180·수집 220·지급/반환 320·올인 C안 550·리바이 250 ms. FT-ANIM-001·005~009·013·014 IMPLEMENTED.
- 실행한 테스트와 결과: 신규 단위 16/16 · 렌더 7/7 · 돌연변이 2건 검출 · 모바일 290/290 · typecheck · 신규 E2E `test-motion-8-2-e2e` 28/28 · 기존 E2E(game·sound-8-1 48·r1 7·play-7-5 32·table-ux 47) 통과 · export·릴리스 검사·diff 검사 통과 · 서버 743/743 재사용(서버 무변경).
- 미검증: 사람이 보는 확인, 실기기(iOS·Android·PWA·네이티브), FT-ANIM-016 성능.
- 검수 요청 사항: 반환 출발점(알약/팟) 규칙, 연결 끊긴 뒤 첫 스냅샷 무연출, 핸드 종료 시 상대 알약만 남는 기존 특이점(8-2 README 3절, 사용자 결정 필요).
- 승인 대기: 사용자 검수, 커밋.

### 2026-12-13 KST · Claude Code · 마감(8-1 사운드)
- 브랜치/HEAD/dirty: feature/seat-management · 기준 `e1dcac2` → 8-1 마감 커밋(push). 커밋 제외로 남은 미커밋: 12-11 배포 기록 hunk(체크리스트·PROJECT_STATUS·HANDOFF·web-* 문서), `.agents/`, 007 SQL
- 한 일: 사용자 승인으로 FT-ANIM-017·018·019 VERIFIED, 마감 근거·실기기 이관 기록(8-1 README 10절, FT-TEST-013). 제품 코드 추가 수정 없음
- 실행한 테스트와 결과: 모바일 전체 267/267(마감 직전). 서버 743/743·E2E·웹 빌드는 R1/R2 결과 재사용
- 미실행·미검증: 실기기 항목 전부(FT-TEST-013 이관)
- 승인 대기: 없음(main 병합·배포는 별도 승인 대상)

### 2026-12-13 KST · Claude Code · 수정(8-1 R2, Codex C81-04-R1)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `e1dcac2` · 8-1 + R1 + R2 미커밋. R2 변경은 `uiSound.ts`·`ui-sound.test.cjs`·`docs/verification/8-1/r2/`와 상태 문서 줄뿐
- 한 일: 네이티브 `playAfterSeek`에서 80 ms 초과 시 새 seek를 시작하던 분기 삭제 → 플레이어당 미완료 seek 1개, 누름은 합류(최신 시각·의도만 갱신), 완료 시 80 ms·epoch·플레이어·ON 조건 충족 때만 `play@0`. stop/off는 seek 추적 유지, release는 추적 제거
- 실행한 테스트와 결과: ui-sound 19/19 · ui-sound+audio-hook+audio-init 66/66 · typecheck · diff --check. 신규 시험 3개(연속 누름 seek 1개, Codex 위치 되돌림 경로, 음소거·백그라운드 복귀 중첩)가 R1 코드에서 실패함을 확인. 전체 모바일(264/264)·서버·E2E·웹 빌드는 관련 코드 무변경으로 재사용
- 미실행·미검증: iOS/Android 실제 seek 시간·위치, 오래 걸리는 seek 동안 클릭 누락 빈도, 실제 OS 백그라운드, 청취
- 승인 대기: 사용자 검수 → 승인 → 커밋. push·main 병합·배포·운영 DB 변경 금지

### 2026-12-13 KST · Claude Code · 수정(8-1 R1, Codex C81-01~04)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `e1dcac2` · 8-1 + R1 미커밋. R1 신규 `scripts/test-sound-8-1-r1-e2e.cjs`·`docs/verification/8-1/r1/`. Codex 보고서·8-1 검증 원본·`.agents/`·007 SQL·배포 기록 보존
- 한 일: `useGameAudio` `syncClick()`(최신 gate로 UI 게이트, AppState active·setMuted·setUiEnabled에서 호출) · `RiverSqueeze` 수동 공개 `clickSound={false}` · raw Pressable 14개 `android_disableSound` · `uiSound` `waitSeek`(네이티브: seek 완료 후 최신 유효 클릭만, 80 ms, 합류·epoch·seek id, 웹 동기 유지). 훅 하니스 3곳 `Platform: {OS:'web'}` 스텁
- 실행한 테스트와 결과: 집중 76/76 · 리버 관련 13/13 · 모바일 264/264 · R1 E2E 7/7(수정 전 6/7) · 8-1 E2E 48/48 · typecheck · export·release · diff --check. 신규 단위 시험은 수정 전 로직에서 실패 확인(웹 동기 시험 제외)
- 미실행·미검증: Android 실기기 시스템 터치음, iOS/Android 실제 seek 시간·80 ms 적합성, 실제 OS 백그라운드, 청취. 전체 E2E·벤치·soak 제외
- 검수 요청 사항: 80 ms 유효 시간, 바깥 닫기·입력칸 4곳도 시스템 클릭 제거(앱 음소거 우회 방지), 배치 음소거→해제 경로도 함께 수정
- 승인 대기: 사용자 검수 → 승인 → 커밋. push·main 병합·배포·운영 DB 변경 금지

### 2026-12-13 KST · Claude Code · 구현(8-1 사운드 최종 개선)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `e1dcac2` · 8-1 제품·시험·스크립트·문서 미커밋. 신규 `uiSound.ts`·`ui-click.wav`·`generate-ui-click.cjs`·`ui-sound.test.cjs`·`test-sound-8-1-e2e.cjs`·`docs/verification/8-1/`. `.agents/`·007 SQL·기존 미커밋 배포 기록은 보존(추가만)
- 한 일: `GemSurface`·`MetalIconButton`·`MetalLabelButton`에 `clickSound`(기본 ON), `TableButton` 전달, 개별 Pressable 17곳 `withUiClick`, 실제 액션 실행·웹 올인 확인은 `clickSound={false}`. `useGameAudio`에 `uiEnabled` 저장·클릭 서비스 설정·백그라운드 정지·계정/unmount 해제. `SoundSettings` 3항목(배경 음악·준비 중 제거, 아이콘 조건). `soundEvents.ts` S81-01. 시험 하니스에 `../services/uiSound` 허용 추가, 오디오 하니스 3곳에서 클릭 플레이어를 게임 목록과 분리
- 실행한 테스트와 결과: typecheck 0 · 서버 743/743 · 모바일 257/257 · `test-sound-8-1-e2e` 48/48 · 기존 E2E 9종 회귀 전부 통과 · export·release·diff --check 통과
- 미실행·실패·미검증: 실제 청취(음색·볼륨·섞임), iOS Safari(볼륨 API 무시)·Android·설치형 PWA·네이티브, 실제 탭 숨김·OS 백그라운드(E2E 미실행), 스크린리더. 벤치마크·soak 범위 밖
- 검수 요청 사항: 적용 제외 목록([검증 3.3절](../verification/8-1/README.md#33-재생하지-않는-것과-이유)), 10 ms 중복 무시 창, 클릭 플레이어를 설정 로드 후 패시브 effect에서 1개 준비(7-2-2 해석), 웹 `currentStatus.isLoaded` 상시 true 관찰(게임 스케줄러는 미변경), `sound-settings` 기대값 변경 이유(검증 7.1절)
- 후속(같은 날): 사용자 청취로 클릭음 후보 A(45 ms 기계식 마우스 딸깍) 선택·적용, 생성기 갱신(후보와 바이트 동일). 집중 시험 69/69 · 8-1 E2E 48/48 · diff --check 통과, 전체 회귀는 반복하지 않음([검증 7.3절](../verification/8-1/README.md#73-후보-a-적용-후-집중-시험-2026-12-13))
- 승인 대기: 사용자 검수(청취 포함) → 승인 → 커밋. push·main 병합·배포·운영 DB 변경 금지

### 2026-12-13 KST · Claude Code · 마감(7-5 + R1)
- 브랜치/HEAD/dirty: feature/seat-management · 7-5 구현·검증·문서만 커밋해 origin에 push(해시는 git log). 커밋 제외: `.agents/`, 007 SQL, 미커밋 배포 기록(web-deployment·web-device-checklist·web-existing-server-runbook 및 CHECKLIST·PROJECT_STATUS·HANDOFF의 12-11 배포 섹션)은 작업본에 그대로 둠
- 한 일: 사용자 최종 승인 반영, 7개 항목 VERIFIED(PLAY-01·03·05·07 조건부), C75-01 해결·R1 PASS 기록, 실기기 항목 최종 실전 테스트로 이관. 제품 코드·테스트 수정 없음
- 실행한 테스트와 결과: 재사용(서버 742/742 · 모바일 241/241 · E2E 32/32 · 웹 빌드), `git diff --check` 재실행. GitHub Actions 결과는 최종 보고 참조
- 미검증: 실제 Windows 숫자 입력·한글 IME·전각, 모바일 실제 터치, 접근성(스크린리더·접근성 조작), 앱 백그라운드 복귀, OS Reduce Motion, 설치형 PWA·캐시된 구 세션 혼용
- 다음: 최종 실전 테스트. main 병합·배포는 별도 승인. 8-1 사운드 미착수

### 2026-12-13 KST · Claude Code · 구현(7-5 R1 추가 보완)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `f6f34f4` · R1 위에 추가(미커밋). `.agents/`·007 SQL·Codex `codex-review/` 미접촉
- 한 일: `preActions.ts` `ReservationDecision.silent`, `lobby.ts` 거절 분기(플레이어 예약 전부 제거 → broadcast(저장) → 체크 거절이 아니면 오류). 테스트 `c75-01` 4건 추가, `pre-action` 늦은 체크 기대값(오류 없음), `compat-matrix` 신×신 체크 무음
- 실행한 테스트와 결과: c75-01 12/12(3회) · pre-action+river 24/24 · 모바일 집중 16/16 · compat 7/7 · 서버 742/742 · 모바일 241/241 · typecheck · play-7-5 E2E 32/32 · export·release·Pages · diff --check
- 미실행·미검증: 다른 E2E(betting·information) 재실행 안 함, 실기기·실제 네트워크 지연
- 검수 요청 사항: 요청 순서 보장 근거(R1 README 9.2), 레거시 `call` 거절은 오류 유지 판단
- 승인 대기: Codex 독립 재검증 → 사용자 승인 → 커밋. push·배포 금지

### 2026-12-13 KST · Claude Code · 구현(7-5 R1 C75-01)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `f6f34f4` · PLAY-01~07 미커밋 위에 R1 추가(미커밋). 신규 `apps/server/test/c75-01-reservation.test.ts`, `docs/verification/7-5/r1/`(README·`compat-matrix.mjs`). Codex `codex-review/` 무수정. `.agents/`·007 SQL 미접촉
- 한 일: `preActions.ts`(요청 `fold|check|call|callAny`, 저장 `fold|check|callAny`, 레거시 `call` 체크 전용·거절, 저장 `call` 레거시 이관), `lobby.ts`(파서 `callAny`, 거절 경로, 스냅샷 `callAny`→`call`, `callAnyReservation`), shared 타입, ActionBar·RaiseControls·GameScreen·RoomClient·useRoom(`callAny` 전송, 플래그 없으면 비활성). `river-autoreveal`에 다음 핸드 정시 1회 테스트, PLAY-04 README 조합 수 정정
- 실행한 테스트와 결과: c75-01 8/8 · pre-action 21/21 · river 3/3 · compat-matrix 7/7 · Codex independent 4/5(결함 재현 시험 1건 실패 = 정상) · 서버 738/738 · 모바일 241/241 · typecheck · E2E 3종 · export·release·Pages · diff --check
- 미실행·실패·미검증: 실제 PWA·캐시 세션 혼용 배포, 실기기, E2E 나머지 6종 반복(범위 제외)
- 검수 요청 사항: 레거시 `call` 거절 시 기존 폴드 예약이 남는 동작(R1 README 8절), `restorePreActions`의 `call`→check 이관, `compat-matrix.mjs` 구 서버 구성(git archive + ws·shared junction)
- 승인 대기: Codex 독립 재검증 → 사용자 승인 → 커밋. push·배포 금지

### 2026-12-13 KST · Claude Code · 구현(7-5 실전 플레이 피드백 PLAY-01~07)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `f6f34f4` · 제품·테스트·스크립트·문서 미커밋. 신규 `apps/server/test/river-autoreveal.test.ts`, `apps/mobile/test/play-7-5.test.cjs`, `scripts/test-play-7-5-e2e.cjs`, `docs/verification/7-5/`. `.agents/`·007 SQL 미접촉. 기존 미커밋 문서(2026-12-11 배포 기록)는 보존하고 추가만 함
- 한 일: 서버 `preActions.ts`(check 예약·street·prune·레거시 복원)·`lobby.ts`(check 파서·늦은 요청 거절·스냅샷 checkOnly·`checkReservation`·리버 중복 공개 무시)·`hand.ts`(`owedBy` 관찰 전용)·shared 타입. 앱 ActionBar·RaiseControls·GameScreen·RoomClient·useRoom(체크 예약), RiverSqueeze(100% 자동 공개·웹 선택 방지·문구), cardPresentation·PokerCards(플랍 시차), RoomSettingsEditor(SB/BB·토스트), HomeScreen·invite(정규화·문구), BuyInSheet·GameInformation·LobbyScreen·ProfitBoard(문구)
- 실행한 테스트와 결과: 서버 729/729 · 모바일 240/240 · typecheck · 신규 E2E 32/32 · 기존 E2E 9종 통과 · 승률 독립 검증 28/28 · export·release·Pages 검사 · diff --check
- 미실행·실패·미검증: 실기기·PWA·실제 한글 IME·스크린리더·테스트/운영 배포, `measure-client-render` 미실행. PLAY-01 원 증상 미재현
- 검수 요청 사항: `preActions.ts` 호환 정책(레거시 `call` → check), 늦은 check 요청 시 broadcast 후 거절 경로, `revealRiver` 보드 5장 무시가 다른 경로를 가리지 않는지, `PlayingCard` delay 계산(복원·백그라운드 복귀), 설정 토스트 타이머 정리, 기존 테스트 기대값 변경 이유([검증 2.1절](../verification/7-5/README.md))
- 승인 대기: Codex 독립 검수 → 사용자 승인(PLAY-02 호환 정책 포함) → 커밋. push·배포 금지

### 2026-12-11 KST · Codex · 7-3-7 + 7-4 로컬 마감

- 기준은 feature/seat-management의 `ffd6769`. 제품 파일 239개 SHA-256 일치, 기존 검증 자료와 시운전 로그 삭제 이력 보존.
- FT-OPS-014·FT-TEST-015 로컬 VERIFIED, FT-BUG-036·FT-TEST-018 BACKLOG. 본 작업에서 인증 재현과 대조군 2/2를 확인했다.
- 백업 커밋의 Check project·Verify server image가 모두 성공하면 최종 마감한다. 운영·실기기 후속 범위와 근거는 [검증 마감](../verification/7-3-7-to-4/README.md#15-로컬-마감) 참조.

### 2026-12-11 KST · Claude Code · 검증(7-3-7 + 7-4 통합 안정성, 검증 전용)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `ffd6769`(원격 일치, CI 두 개 success 읽기 확인) · 미추적 `docs/verification/7-3-7-to-4/` + 문서 갱신(체크리스트·PROJECT_STATUS·HANDOFF·testing) · `.agents/`·007 SQL 미접촉
- 한 일: 기존 7-2-4 측정 서버 구성·crash-server·seat/auth harness를 재사용한 `soak.cjs`(six·soak·restart·backup), `analyze.cjs`, 자정 `midnight.test.ts`+`fake-clock.mjs`, 인증 재현 테스트 작성(모두 검증 폴더 안). 제품·기존 테스트 무변경(해시 239개 동일)
- 실행한 테스트와 결과: six 12분 9핸드 · soak 150.2분 199핸드(20연결·2방, chip_audit 199/199, 전적 199·합계 0, 멈춤·중복 0) · restart 6장면 정상 · deep process-restart 8/8 · backup 정상(다른 시점 짝은 전적 누락 재현) · midnight 3/3 · 인증 재현 3/3 · typecheck · 서버 719/719 · 모바일 235/235
- 미실행·실패·미검증: 운영·실기기·실제 Supabase·Railway 볼륨(README 12절). 4분 smoke 시운전 결과 파일을 실수로 삭제(README 3절에 관찰 내용 기록)
- 검수 요청 사항: FT-BUG-036 원인 분석(`lobby.ts` recheck/onAuthExpiry)과 재현 테스트, soak 하네스의 칩 독립 검사식(이탈 전 구간만 적용)
- 승인 대기: 사용자 판정(CONDITIONAL PASS 수용·FT-BUG-036 처리), 커밋은 별도 승인. push·배포 금지

### 2026-12-11 KST · Claude Code · CI 실패 수정(테스트 전용)
- 브랜치/HEAD/dirty: feature/seat-management · 기준 `3b53b23`(Check project 실패, Verify server image 성공) → 이번 커밋 · `.agents/`·007 SQL 미추적 보존
- 한 일: 원인 측정(20회 비교: 현재 7/20, d20c4a2 0/20, d20c4a2+한도 해제 10/20, ping 전부 제외 11/20). `auth-harness` snapshot 이력, `auth-client-recovery` 4004 테스트를 이력·종료 코드 [4004]·재연결 1회로 검증. 제품 코드 무변경
- 실행한 테스트와 결과: 해당 테스트 20/20(현재), 20/20(구 lobby 한도 30), 인증 회귀 + host-transfer 146/146, 서버 tsc, `git diff --check`
- 미실행·실패·미검증: 전체 로컬 반복·추가 Codex 검증 생략(지시). 운영·실기기 항목은 26.3절 그대로
- 승인 대기: 이 커밋의 CI 두 개 성공 시 7-3-3~7-3-6 최종 완료. main 병합·배포는 별도 승인. 7-3-7·7-4 미착수

### 2026-12-11 KST · Claude Code · 마감(7-3-3~7-3-6)
- 브랜치/HEAD/dirty: feature/seat-management · 기준 `d20c4a2` → 이번 커밋 · `.agents/`·007 SQL 미추적 보존(스테이징 안 함)
- 한 일: Codex R1 CONDITIONAL PASS 수용, 40개 manifest 현재 파일 일치 확인, `host-transfer.test.ts`에 위임 중 checkpoint 저장 실패 회귀 추가(제품 코드 무변경), 상태 VERIFIED 갱신, 커밋·push, CI 확인
- 실행한 테스트와 결과: `host-transfer` 6/6 · 서버 집중 151/151 · 서버 tsc 통과 · 전체 suite는 2026-12-10 결과 재사용(제품 코드 무변경)
- 미실행·실패·미검증: 운영·실기기 항목(26절) 유지
- 검수 요청 사항: 없음(사용자 승인 마감)
- 승인 대기: main 병합·배포는 별도 승인

### 2026-12-10 KST · Claude Code · 구현(7-3 최종 보완: 수동 방장 위임 + UI 3건)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `d20c4a2` · 1차 변경에 더해 수정 `packages/shared/src/index.ts`, `apps/server/src/lobby.ts`, 앱 `RoomClient`·`useRoom`·`App`·`GameScreen`·`LobbyScreen`·`SideMenu`·`TableSeat`·`TableSeatMap`·`playerPanel.ts`·`functionIcons.ts`, 테스트 `function-icons`·`seat-ux`·`table-seating`·`game-ui`·`host-crown` · 신규 `apps/server/test/host-transfer.test.ts`·`apps/mobile/src/components/HostMark.tsx` · `.agents/`·007 SQL 미추적 보존
- 한 일: 수동 방장 위임 미구현 확인 → FT-FEAT-014 등록·구현(`transferHost`, `hostTransfer` 플래그, `syncGame` 미호출, persist 실패 시 되돌림), FT-UI-035 "방장 · " 제거·관전 방장 `HostMark`, FT-BUG-035 고정 문구 → 패널 상태 줄 `note`, 문서
- 실행한 테스트와 결과: 서버 집중 107/107 · 모바일 집중 57/57 · 서버 전체 718/718 · 모바일 전체 235/235 · typecheck · export:web·check-web-release·checkPages · `git diff --check` · Playwright `capture-final-ui.cjs` 35/35·페이지 오류 0
- 미실행·실패·미검증: 실기기 네이티브 확인 창·스크린리더, 실제 다기기 위임 경합, 실제 Railway 재시작, 1차 미검증 항목 그대로
- 검수 요청 사항: 위임 처리기의 대상 조건(접속·착석·일어나기 대기 제외)과 `syncGame` 미호출이 턴 타이머·핸드를 건드리지 않는지, `persist` 실패 되돌림, 구형 호환(`hostTransfer` 없음 → 버튼 숨김, `seat` 없음 → 상단 표시 없음), 기존 단언 이동(seat-ux·table-seating)이 약화가 아닌지, 320px 헤더 표시 위치
- 승인 대기: Codex 통합 독립 검증 → 사용자 승인 → 커밋. push·배포 금지 유지

### 2026-12-10 KST · Claude Code · 구현(7-3-3~7-3-6 통합 + 방장 왕관)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `d20c4a2` · 수정 서버 `config.ts`·`lobby.ts`, 공통 `connectionDiagnostics.ts`·`index.ts`, 앱 `PlayerPanel`·`PokerTable`·`TableSeat`·`TableSeatMap`·`playerPanel.ts`·`useGameAudio`·`diagnosticsLog`, 테스트 5개 수정 · 신규 `apps/server/test/request-limits.test.ts`·`log-redaction.test.ts`, `apps/mobile/test/host-crown.test.cjs`, `docs/verification/7-3-3-to-6/` · `.agents/`·007 SQL 미추적 보존
- 한 일: A1 IP당 연결 기본 60, A2 요청 60/10초 + 정상 ping 10초당 6개까지만 제외(이후·형식 오류 ping 집계), A3 `redactSecrets`·`stackFrames`로 `room_error` 2곳·오디오 `describeError` 정제, 방장 왕관(`host` prop·기존 Icon 체계·접근성 "방장"), 문서(체크리스트 FT-BUG-034·FT-UI-035·FT-BUG-035 등록, FT-BUG-032 IMPLEMENTED)
- 실행한 테스트와 결과: 서버 `npm test` 713/713 · 모바일 `npm test` 231/231 · `npm run typecheck` 통과 · `export:web`·`check-web-release`·`checkPages` 통과 · `git diff --check` 통과 · 재현 After: RL-1·CONN-1·LOG-1 해소, RL-2는 대기 큐 30 상한으로 1008(요청량 경로 아님), HOST-1 동일 · Playwright 왕관 9장면 겹침 0·페이지 오류 0
- 미실행·실패·미검증: 실제 Railway 프록시 IP 집계·`MAX_CONNECTIONS_PER_IP`·`RECONNECT_MS` 값(배포 전 읽기 전용 확인), 실기기·실제 네트워크, 실제 Supabase/Railway 예외 형태, 스크린리더 실제 낭독, 방장 실제 끊김·복귀 화면. 성능·soak 미실행(지시)
- 검수 요청 사항: `lobby.ts` heartbeat 제외 조건(형식 검증 후 ping만·창당 6개) 우회 가능성, `redactSecrets` 규칙 누락·과잉 마스킹, 왕관 위치(패널 안 우상단·이름 여백)와 10인·320 겹침, 기존 테스트 반복 횟수 조정이 약화가 아닌지, 대기실 "방장 · " 중복(보고만)
- 승인 대기: Codex 독립 검증 → 사용자 승인 → 커밋. 중복 문구 정리·관전 중 방장 표시·FT-BUG-035는 별도 결정. push·배포 금지 유지

### 2026-12-10 KST · Claude Code · 마감(7-3-2 FT-BUG-005 VERIFIED, Codex CONDITIONAL PASS)
- 브랜치/HEAD/dirty: feature/seat-management · 커밋 `perf: optimize authentication RPCs and enforce session validity`(기준 `540a8a6`) · push · 배포 없음 · `.agents/`·007 SQL 미스테이징 보존
- 한 일: Codex CONDITIONAL PASS 수용 기록, FT-BUG-005 VERIFIED, M3 방어 장면 3개를 `apps/server/test/auth-takeover-race.test.ts`로 편입(제품 코드 무변경), 출시 차단 조건 마감, 운영 목표 갱신(3절·PROJECT_STATUS)
- 실행한 테스트와 결과: `auth-takeover-race` 13/13, 서버 tsc 통과, 격리 사본 M3 변이 시 신규 3건 실패(검출), manifest 39개 `sha256sum -c` 일치, `git diff --check`. 서버 전체(701)는 다시 실행하지 않음(마감 지시)
- 미실행·실패·미검증: 실제 Supabase·Railway·실기기·설치형 PWA, 운영 성능. M6 결함 주입은 900초 timeout(전체 완료 아님). 재사용 로그는 manifest 밖. FT-BUG-032·요청량 제한 미해결
- 검수 요청 사항: 없음(제품 코드 무변경이라 추가 Codex 검증 생략)
- 승인 대기: 다음 단계 지시. main 병합·배포 금지 유지

### 2026-12-10 KST · Claude Code · 구현(7-3-2 FT-BUG-005 인증 RPC 최적화·인증 유효기간 관리, D0~D15)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `540a8a6` · 수정 `accountSession.ts`·`lobby.ts`·테스트 13·harness 2 · 신규 `apps/server/test/auth-validity.test.ts`·`docs/verification/7-3-2/`(IMPLEMENTATION·APPROVED-POLICY·results/impl·scripts) · `.agents/`·007 SQL 보존(해시 동일) · 미커밋
- 한 일: 승인 정책 D0~D15 구현(연결별 인증 상태·서버 재인증·송신 시점 검사·1013/4004·연결 내 병합·취소·정리), 기존 테스트 장애 주입 경로 조정(성질 유지), 전후 교차 측정 2회씩·probe, 결함 주입 6종, 7-3-1 검증 스크립트 조정본(원본 무수정)
- 실행한 테스트와 결과: typecheck · 서버 698/698 · 모바일 225/225 · auth-validity 23/23(3회) · 집중 29파일 365/365 · deep 8/8 · 7-3-1 정책 원본 8/27(주입 방식 사유)·조정본 27/27 · Codex R1 묶음 18/26·조정본 13/14(기존 1건) · R2 2/2 · R3 3/3 · 실제 Chrome 2/2·2/2 · 결함 주입 6/6 검출 · export:web·check-web-release·checkPages·export:mobile·`git diff --check` 통과
- 미실행·실패·미검증: 실제 Supabase(exp·자동 갱신·시계 오차)·실제 네트워크·실기기·설치형 PWA·운영. FT-BUG-032 미해결. 결함 주입 M6 실행은 걸린 테스트로 900초 제한에서 종료(종료 전 6건 검출 기록)
- 검수 요청 사항: [IMPLEMENTATION.md](../verification/7-3-2/IMPLEMENTATION.md) 13절 편차(D6 연결별 범위로 정정, heartbeat 감지 시간 증가, 테스트 조정 타당성, M3 방어 장면이 `npm test` 밖), 4절 만료 결정 순서·대기 종료 후 재예약, 8절 인계 안전성
- 승인 대기: Codex 독립 검증 → 사용자 최종 승인 → 커밋. push·배포 별도 승인. 7-3-3 착수

### 2026-12-10 KST · Claude Code · 마감(7-3-1 FT-BUG-033 VERIFIED, Codex 3차 CONDITIONAL PASS)
- 브랜치/HEAD/dirty: feature/seat-management · 부모 `74540cf` · 커밋 `fix: preserve seats and recover safely after authentication failure` · 미추적 유지 `.agents/`·007 SQL
- 한 일: Codex 3차 자료 확인(REPORT·원시 로그), 3차 검증 이후 제품·테스트 코드 무변경 확인(Codex after.sha256 1,406파일·manifest 29/29·`git diff` 동일), `codex-r3/` 보존(REPORT 동일 사본, evidence 로컬 경로 가림, 독립 검사 조정본 재실행 3/3), 상태 문서 VERIFIED 갱신, commit·push
- 실행한 테스트와 결과: 직접 — Codex 독립 경계 조정본 3/3, `git diff --check`. 재사용(코드 무변경) — 서버 675/675·모바일 225/225·27/27·277/277·8/8·export/release(Claude R2), Codex 104/104·2/2·3/3·Chrome 2/2(Codex R3)
- 미실행·미검증: 전체 로컬 테스트·결함 주입 재실행 안 함(코드 동일). 실제 Supabase·운영·실제 네트워크·실기기·설치형 PWA
- 잔존: 7-3-2 출시 전 필수 4건, 추가 후속 3건(7-3-2·7-3-3), FT-BUG-032(7-3-6)
- 승인 대기: 7-3-2 착수(사용자 별도 승인)

### 2026-12-10 KST · Claude Code · 구현(7-3-1 FT-BUG-033 Codex 2차 FAIL 보완 R2)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `74540cf` · 1차·R1 미커밋 구현 위에 `lobby.ts`·`RoomClient.ts` 보완, `app-auth-retry-leave.cjs` 출력 폴더 인자 추가 · 신규 테스트 2파일(`auth-handover-lifetime` 11, `auth-client-episode` 29) · `docs/verification/7-3-1/codex-r2/`·`R2-FIX.md`·`results/after-r2/`·`scripts/r2-mutations.cjs` · `.agents/`·007 SQL 보존 · 미커밋
- 한 일: P1-01 계정별 인계 기록 `loginChanges`를 멤버 수명과 분리(생성: 대기 확인이 있을 때의 takeover·새 멤버, 판정: 응답 도착 시, 정리: 확인 종료마다 가장 오래된 대기 확인 이전 기록 삭제·서버 종료 시 전부, `stats()` 개수만 노출), R1 `loginSince` 제거. P1-02 `reauth` `refreshing`→`rejoining`, 회차 종료는 `endOutage` 한곳, `canReauthenticate`는 `idle`만. 상태 수명 표 작성. Codex 2차 자료 보존
- 실행한 테스트와 결과: typecheck · 서버 675/675 · 모바일 225/225 · Codex 2차 원본 2/2 · 27/27 · Codex 1차 재실행 24/26(R1과 같은 원본 2건) · 집중 회귀 21파일 277/277 · deep 8/8 · 실제 Chrome 재시도·나가기 2/2 · 결함 주입 2/2 검출(격리 사본) · export·release·diff --check 통과 · 테스트 대상 29파일 sha256 실행 전후 일치
- 미실행·실패·미검증: 실제 Supabase·네트워크·실기기·운영. 수동 수신·서버 주도 인증 유효기간·연결 유지 범위 확대 위험 미해결(7-3-2 출시 전 필수). FT-BUG-032 미해결. 1,184 진단 분류 전수 검사·이전 전체 결함 주입은 관련 코드 무변경으로 반복 안 함
- 검수 요청 사항: [R2-FIX.md 9절](../verification/7-3-1/R2-FIX.md#9-codex-3차-재현-안내) — 인계 기록 정리 시점(대기 확인과의 관계), `rejoining` 유지·종료 경계, 회차 종료가 `endOutage`에 묶인 것의 누락 경로
- 승인 대기: Codex 3차 독립 검증 → 사용자 최종 승인 → 커밋

### 2026-12-10 KST · Claude Code · 구현(7-3-1 FT-BUG-033 Codex 1차 FAIL 보완 R1)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `74540cf` · 1차 미커밋 구현 위에 `lobby.ts`·`accountSession.ts`·`RoomClient.ts` 보완 · 신규 테스트 2파일 · `docs/verification/7-3-1/codex-r1/`·`R1-FIX.md`·`results/after-r1/` · `.agents/`·007 SQL 보존 · 미커밋
- 한 일: P1-01 서버 인계 순서 검사(`loginOrder`: 인증 확인 시작 번호 vs 멤버 로그인 인계 번호, 오래된 응답은 4003·상태 불변), P1-02 살아 있는 복구 작업 재사용(`reauthLive`), P2-01 UUID 8-4-4-4-12·HTTP 200만 성공, 수동 수신 위험 설명 정정, Codex 1차 자료 보존
- 실행한 테스트와 결과: typecheck · 서버 635/635 · 모바일 225/225 · 27/27 · Codex 재실행 24/26(원본 2건 대기·단언 조건 사유, 조정본 2/2) · 실제 Chrome 재시도·나가기 2/2 + 기본 2/2 · 집중 회귀 228/228 · deep 8/8 · export·release 통과 · diff --check · 테스트 대상 25파일 sha256 실행 전후 일치
- 미실행·실패·미검증: 실제 Supabase·네트워크·실기기·운영. 수동 수신 위험 미해결(7-3-2). FT-BUG-032 미해결
- 검수 요청 사항: [R1-FIX.md 9절](../verification/7-3-1/R1-FIX.md#9-codex-2차-재현-안내) — 인계 순서 규칙 오탐·누락, `reauthLive` 경계, 나가기 처리(지시의 취소 대신 재사용), UUID 정규식, Codex 원본 2건 판단
- 승인 대기: 나가기 처리 방식 확인, Codex 2차 독립 검증 → 사용자 최종 승인 → 커밋

### 2026-12-10 KST · Claude Code · 구현(7-3-1 FT-BUG-033 인증 장애 처리 및 좌석 보호, P0)
- 브랜치/HEAD/dirty: feature/seat-management · HEAD `74540cf` · 수정 7파일(서버 accountSession·lobby·index, shared connectionDiagnostics, 모바일 RoomClient·useRoom, 테스트 diagnostic-outage-lifecycle) · 신규 테스트 5파일 · `docs/verification/7-3-1/` · 미추적 `.agents/`·007 SQL 보존 · 미커밋
- 한 일: 인증 결과 4분류(`accountSessionVerifier`), 무효·세션 종료 → `refuseAuthentication`(소켓 분리 → AUTH_REQUIRED → 4004, `remove()` 없음, 기존 3분 보호·2초 유예), 판단 불가 → AUTH_UNAVAILABLE 연결 유지, 거절 소켓 요청·데이터 차단, 늦은 RPC 무시, 클라이언트 4004 1회 refresh·같은 계정 확인·currentRoom, 진단 bitset 4004(1184 bit). 체크리스트 FT-BUG-033 P0 IMPLEMENTED 등록, decisions·testing·PROJECT_STATUS 갱신
- 실행한 테스트와 결과: typecheck 통과 · 서버 612/612 · 모바일 225/225 · 원 24장면 재검증+구형 3장면 27/27 · App 번들 headless Chrome 2/2 · 집중 회귀 164/164 · deep process-restart 8/8 · export:web·check-web-release·checkPages·export:mobile 통과 · `git diff --check` 통과 · 원본 재현 스크립트는 수정 후 12 실패(결함 고정 장면, 예상값)
- 미실행·실패·미검증: 실제 Supabase·실제 네트워크 장애·실기기·설치형 PWA·운영 Railway. FT-BUG-032 미해결. 수동 snapshot 창(7-3-2)
- 검수 요청 사항: [구현 자료 13절](../verification/7-3-1/IMPLEMENTATION.md#13-codex-재현-안내) — 거절 직후 broadcast 차단 순서, 늦은 RPC와 takeover 경합(A–G), 구형 클라이언트 재접속 상한(L2), friendStats 403 → 503 변경, 비멤버 4003 → 4004
- 승인 대기: Codex 독립 검증 → 사용자 최종 승인 → 커밋. push·배포 별도 승인. 7-3-2 착수

### 2026-12-10 KST · Claude Code · 마감(7-2-6 FT-TEST-019 사용자 CONDITIONAL PASS 승인 · 7-2 전체 완료)
- 브랜치/HEAD/dirty: feature/seat-management · 커밋 `docs: complete cumulative performance verification`(부모 c17f5e9) · 미추적 `.agents/`·007 SQL(보존, staging 제외) · `.qa-web/v726/` 측정 사본(git 제외, junction 포함 — 지울 때는 junction부터 unlink)
- 한 일: FT-TEST-019 VERIFIED(FT-TEST-016·017 마감 선례: 조사·검증 자료 + 사용자 판정, Codex 독립 재검증 없음), 7-2 전체 완료 기록, 승인된 잔존 조건·후속 인계(7-3·7-4·7-5·8단계) 기록, 서버 CPU 차이를 FT-TEST-018에 연결, decisions·README 14절 기록
- 실행한 테스트와 결과: 제품 파일 334개 sha256 무변경, `git diff --check`, 신규 스크립트 4개 `node --check` 통과. 전체 성능 측정·로컬 회귀 재실행 안 함(지시)
- 미실행·실패·미검증: 실기기·PWA·운영 Railway·실제 인증·DNS/TLS·soak, 서버 CPU 차이(7-4), CPU×4 응답 p95, 계측 오버헤드 분리
- 검수 요청 사항: 없음
- 승인 대기: 7-3 착수


## 2026-12-11 · 고정 테스트 주소 배포 보류

`feature/seat-management`의 로컬·GitHub HEAD는 `f6f34f4`로 일치한다. 관리자 승인 계정으로 제한하는 운영 요건(FT-OPS-012)을 충족한다는 근거가 없어 Railway·Pages 배포를 보류했다. 고정 주소 정책과 실제 운영 관찰은 [배포 기록](../web-deployment.md#2026-12-11--고정-주소-및-테스트-배포-보류)에 남겼다.


**재개 승인 후 판정:** 이번 TEST의 지인 사전 승인 예외를 반영했다. 기존 Production 웹의 게임 시작이 후보 서버에서 거절되는 것을 로컬 재현했고 운영 Supabase DNS도 확인에 실패해 배포를 보류했다. [배포 기록](../web-deployment.md#재개-승인-후-판정--blocked)
