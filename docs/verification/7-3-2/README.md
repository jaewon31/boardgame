# 7-3-2 인증 RPC 최적화·인증 유효기간 관리

> **완료(2026-12-10): Codex 독립 검증 CONDITIONAL PASS 사용자 수용 → FT-BUG-005 VERIFIED.** 마감 기록은 [IMPLEMENTATION.md 16절](IMPLEMENTATION.md)에 있다.
>
> 구현 단계(2026-12-10): 사용자 승인 D0~D15를 구현했다(FT-BUG-005 IMPLEMENTED, 미커밋, 배포 없음). 자료는 [IMPLEMENTATION.md](IMPLEMENTATION.md)(결과·변경·정책 대응·상태·송신 경로·병합/취소·인계 안전성·테스트·성능 전후·결함 주입·회귀·편차·미검증·무결성)와 [APPROVED-POLICY.md](APPROVED-POLICY.md)(구현 전 상태 전이표·수치)에 있다. 결과물은 `results/impl/`(측정 원시 자료·로그·해시)과 `scripts/`(`fault-injection.mjs`·`app-auth-recheck.cjs`·7-3-1 조정본 2개)다. 6인 활성 장면 인증 RPC는 129 → 39.5회/분(−69.4%)이고, 수동 소켓 P1은 snapshot 8 → 0이다.
>
> 아래 1~6절은 사전 조사 단계의 기록이며 수정하지 않았다(당시 정책은 미확정이었고, 이후 승인됐다).

## 사전 조사 (조사·계측·정책 설계 전용)

- 기준: `feature/seat-management`, HEAD `540a8a614ad5f3b9175aeaa3a11adfa2a7b7c0f4`. 7-3-1 완료(FT-BUG-033 VERIFIED). 대상 FT-BUG-005(인증 RPC 최적화) + 7-3-1 잔존 출시 차단 조건(서버 주도 인증 유효기간).
- **제품·테스트 코드 변경 없음**, 신규 migration·의존성 없음, 실제 Supabase·운영 Railway 접근 없음, 커밋·push·배포 없음. 정책은 **미확정**(사용자 승인 대기). 7-3-3 미착수.
- 유지: FT-BUG-027·029·030·031·033 VERIFIED, FT-BUG-032 P2 BACKLOG.

## 1. 결론 요약

1. **인증 캐시·서버 주도 재인증은 현재 없다.** 모든 WebSocket 메시지(5초 heartbeat 포함)가 `current_account_session` RPC를 1회 호출하고, 결과는 그 요청에만 쓰고 버린다. 소켓별 직렬 처리라 앞 요청의 RPC가 뒤 요청을 지연시킨다. [auth-paths.md](auth-paths.md)
2. **호출의 다수는 heartbeat다**(로컬 실측: 대기·정적 100%, 6인 활성 55%, 10인+관전 79%). 연결당 분당 12회가 활동과 무관하게 발생한다. 게임 요청 처리시간의 93~98%가 인증 대기다(가상 인증 지연 기준). [baseline-measurements.md](baseline-measurements.md)
3. **출시 차단 조건을 로컬에서 재현했다.** 메시지를 보내지 않는 착석 소켓은 세션이 끝난 뒤에도 30초 동안 본인 홀카드가 담긴 snapshot 8개를 계속 받았다(probe P1). heartbeat를 보내는 앱 연결은 1.3초 만에 4004로 끊겼다(P2).
4. **인증 장애 처리의 현재 경계는 앱 heartbeat timeout(15초)이 만든다.** 15초 미만 장애는 연결 유지·요청 실패, 이후는 앱이 스스로 끊고 기존 오프라인 보호 경로로 간다. 수동 연결에는 적용되지 않는다.
5. **닫힌 소켓의 인증 RPC는 취소되지 않는다.** 열린 연결 0개인데 대기 RPC 60개를 관측했고, 4초 timeout 뒤 모두 정리됐다(누수 아님, 연결 상한 240과 무관한 일시 보유). 동시 재접속 후 heartbeat 위상이 맞춰져 같은 초에 RPC가 몰리는 현상도 관측했다.
6. **B(캐시만)로는 출시 조건을 못 푼다.** 추천 검토안은 **D = 서버 주도 재인증 + 송신 지점 만료 검사**(만료 시각이 차단 근거, 타이머는 재확인 시작만). 유효기간 추천 15초(대안 10초), 만료 후 장애는 기존 보호 경로(C→B) — 모두 **승인 대기**. [policy-options.md](policy-options.md)
7. 이론 계산(실측 아님): 6인 활성 130회/분 → T=15에서 약 36회/분(−72%). T=5는 대기 상태에서 오히려 현행보다 많다. 새 방식의 RPC는 활동량이 아니라 연결 수에 비례한다.

## 2. 문서

| 문서 | 내용 |
|---|---|
| [auth-paths.md](auth-paths.md) | 요청별 RPC 호출 여부·시점·중복·결과 범위·실패 동작·제한, 게임 데이터 송신 경로 전수, 개선 대상과 변경 금지 경로 |
| [baseline-measurements.md](baseline-measurements.md) | 10개 장면 실측(호출량·원인·동시성·지연·장애·재접속), probe P1~P4, 이론 계산표(실측과 분리) |
| [cache-design-options.md](cache-design-options.md) | 후보 A~E 비교, 유효기간 5~60초 비교, 캐시 신뢰 범위, 서버 주도 재인증 구조, 송신 차단 지점, RPC 병합, 대기 RPC·메모리 수명 |
| [auth-state-lifecycle.md](auth-state-lifecycle.md) | 서버(S0~S8)·클라이언트 상태 전이표, 7-3-1 P1-01·P1-02 재발 방지 분석 |
| [policy-options.md](policy-options.md) | 장애 정책 A/B/C 비교, D0~D11 후보·추천·영향, 기존 기능 재사용·중복 점검, 7-3-3 경계 |
| [verification-plan.md](verification-plan.md) | 구현 후 로컬·실제 환경 검증 계획 |
| [scripts/](scripts/) | `auth-server-child.mjs`(서버+가상 인증), `measure-auth-rpc.mjs`(장면 계측), `probe-auth-lifetime.mjs`(P1~P4), `calc-projections.mjs`(이론 계산) |
| [results/baseline/](results/baseline/) | 원시 결과 JSON, 실행 로그, Git 상태·HEAD, 작업 전후 SHA-256 |
| [IMPLEMENTATION.md](IMPLEMENTATION.md) · [APPROVED-POLICY.md](APPROVED-POLICY.md) · [results/impl/](results/impl/) | (구현 단계) 구현 보고·승인 정책 상태표·전후 측정·로그·결함 주입·해시 |

## 3. 사용자 승인 필요 항목 (요약, 상세는 policy-options)

| ID | 결정 | 추천(미확정) |
|---|---|---|
| D0 | 구조 | D(서버 주도 재인증 + 송신 지점 만료 검사) |
| D1 | 유효기간 T | 15초(대안 10초) |
| D2 | 재인증 시작 | T의 약 2/3 + 연결별 지터 |
| D3 | 만료 후 게임 요청 | 진행 중 재확인 결과 대기 또는 그 요청에서 RPC(현행 의미 유지) |
| D4 | 만료 후 데이터 송신 | 송신 지점에서 차단 |
| D5 | 장애 시 연결 | 유효기간 안 유지, 만료 후 연결 종료 + 기존 3분 보호(C→B) |
| D6 | RPC 병합 | 같은 토큰·WebSocket 안·인증 RPC만, 판정은 공유 RPC 시작 순번 |
| D7 | 종료 시 취소 | 대기자 0이면 abort |
| D8 | 정리 | 소켓 4개 종료 경로에서 같은 정리, 서버 종료 시 abort, 개수만 `stats()` |
| D9 | 재확인 RPC | 현행 `current_account_session` 유지, `read_account_session`은 실제 검증 후 별도 결정 |
| D10 | 반영 시간 목표 | 같은 서버 인계 즉시(현행), 그 외 송신 ≤ T, `exp` 초과 금지 |
| D11 | 친구 통계 캐시 | 적용 안 함 |

추가 확인 필요: `exp` 여유값(서버·Supabase 시계 차이), 장애 종료 코드(1013 재사용 여부), 정책 A 채택 시 클라이언트 표시(신규 UI 원칙과 충돌 여부).

## 4. 7-3-1 잔존 조건 대응

| 잔존 조건 | 이번 조사 |
|---|---|
| 메시지 없는 연결의 수동 수신 | 재현(P1), 해결안 D·D4 |
| 서버 주도 인증 유효기간 부재 | 설계안 D0~D2·상태 전이 |
| 장애 분류 확대로 수신 유지 범위 증가 | 현재 경계가 앱 timeout에 의존함을 실측(outage6), D5 |
| heartbeat 5초가 보안 유효기간이 아님 | 확인(서버는 heartbeat를 유효기간으로 쓰지 않음), D 구조에서 유효기간을 서버가 보유 |
| 닫힌 소켓 RPC 잔존·대기 수 상한 | 실측(P3), D7·D8, 상한은 7-3-3 |
| FT-BUG-032 | 미해결 유지(범위 밖) |

## 5. Git 상태·무결성

- 작업 전: [git-status-before.txt](results/baseline/git-status-before.txt) — 미추적 `.agents/`, `supabase/migrations/007_friend_stats_permission.sql`만.
- 제품 파일 SHA-256(추적 파일 `apps`·`packages`·`supabase`·`scripts`·루트 설정 + 미추적 007): [전](results/baseline/product-hashes-before.sha256) / [후](results/baseline/product-hashes-after.sha256), `.agents/` [전](results/baseline/agents-hashes-before.sha256) / [후](results/baseline/agents-hashes-after.sha256). 결과는 [integrity.txt](results/baseline/integrity.txt).
- 변경은 이 폴더(`docs/verification/7-3-2/`) 신규 파일뿐. 체크리스트·PROJECT_STATUS·HANDOFF·decisions는 정책 승인 전이라 **갱신하지 않았다**(승인 후 함께 기록 권장).

## 6. 미검증

실제 Supabase RPC 지연·JWT `exp`·토큰 갱신 주기·로그아웃 반영 시점, 실제 네트워크 장애, 운영 Railway, 실기기·설치형 PWA·백그라운드 타이머, 장시간 부하, 사람 플레이 속도의 게임 요청 비율, `read_account_session` 판정 일치.
