# 7-1-1 FT-BUG-027 검증 자료 보존본

7-1-1 긴급 안정화(FT-BUG-027) 과정에서 Codex 독립 검증 4회와 Claude Code 재현에 쓴 보고서·재현 스크립트·소형 결과를 영구 보존한다. 최종 결과와 정책은 [testing.md](../../testing.md)·[decisions.md](../../decisions.md)·[체크리스트](../../DEVELOPMENT_CHECKLIST.md)가 기준이며, 이 폴더는 근거 자료다.

- 출처: Codex 검증 사본 `Documents/ChatGPT/앱/verify-711`(r1)·`-r2`·`-r3`·`-r4`, Claude Code 세션 임시 폴더. 원본 폴더는 저장소 밖에 그대로 있다.
- 개인정보 처리: 로컬 경로의 Windows 사용자 이름을 `<user>`로 바꿨다. 그 밖에는 스크립트 6개의 파일 끝 빈 줄만 정리했고 내용은 원문 그대로다. 비밀키·토큰·운영 데이터는 없다(`Bearer local`, `test.invalid`는 테스트용 가짜 값).
- 제외: `node_modules`, 의존성 사본, `package.json`·`package-lock.json` 사본, 파일 해시 목록(`manifest.json`·`source-files.txt`·`preservation*.json`), 대용량·중간 로그, 임시 SQLite(`process-data`, `recovery-exception-data`, `final-save-data`), Claude의 코드 편집용 일회성 스크립트(변경은 커밋 diff에 있음).
- 같은 내용의 파일은 처음 나온 회차에만 둔다(아래 "중복").

## 실행 방법과 주의

스크립트는 검증 사본의 루트에서 실행하도록 작성됐다(`./apps/server/src/...` 상대 import). 저장소를 직접 바꾸지 않으려면 저장소 밖 임시 폴더에 스크립트를 복사하고 `apps`·`packages`·`node_modules`를 junction으로 연결한 뒤 `node --test <파일>`로 실행한다(Node 24). 실행이 끝나면 junction만 지운다(`rmdir`, 대상 삭제 금지). 이 폴더의 스크립트는 제품 테스트 러너(`apps/server/test/*.test.ts`)와 CI에 포함되지 않는다.

**결함 재현용 assertion과 정상 기대값 assertion을 구분한다.** `DEFECT`/`LIMITATION` 이름의 검사는 수정 전 결함 상태를 단정하므로 최신 코드에서는 실패하는 것이 정상이다(R2 일부). `NORMAL` 검사와 나머지는 정상 기대값이다.

## 회차별 내용

| 회차 | 판정 | 결함 | 주요 스크립트 |
| --- | --- | --- | --- |
| [r1](codex/r1/REPORT.txt) 2026-12-07 | FAIL | R711-01 부분 정산 예외를 복구 가능한 방 오류로 저장 · R711-02 보류 리바이를 누적 paidIn 한도에서 제외 · R711-03 누적 전적 합계의 안전 정수 범위 미보장 | `repro.mjs`, `independent-boundaries.test.mjs`(칩 한도 경계), `independent-faults.test.mjs`(장애 주입), `engine.mjs`(독립 지급 오라클 2,000핸드) + 보조 `audit-loader.mjs`·`adjust-harness.cjs`·`build-*.cjs`·`force-id.mjs`·`delay-test-wait.mjs` |
| [r2](codex/r2/REPORT.txt) 2026-12-07 | FAIL | R711-R2-01 전적 저장 후 실패 시 재시작 결과와 전적 DB 불일치 · R2-02 정지 방 leave 우회 · R2-03 atomic 준비 단계 WeakSet 누수 · R2-04 음수 rowid 부분 합 | `independent-r2.test.mjs`, `isolation-r2.test.mjs`, `extra-r2.test.mjs`, `bench-r2.mjs`(상태 복제·저장 비용), `ui-r2.cjs`+`ui-fixture.jsx`(큰 전적 표시) |
| [r3](codex/r3/REPORT.txt) 2026-12-08 | FAIL | R711-R3-01 복구 중 이중 예외가 부분 일일 결과를 반영 완료로 저장 | `independent-r3.test.mjs`, `crash-independent.mjs`+`process-independent.test.mjs`(실제 자식 프로세스 종료·재시작), `quarantine-independent.test.mjs`, `schema-check.mjs`, `audit-process-results.mjs` |
| [r4](codex/r4/REPORT.txt) 2026-12-08 | **PASS**(집중 범위) | 없음 | `focused-r4.test.mjs`(기존 일일 결과·안전 정수 경계·최종 저장 실패) |

`engine.json`·`bench-r2.json`·`schema-check.json`·`changes-since-*.txt`는 각 회차의 소형 결과다.

중복(보존하지 않은 동일 파일): r2·r3의 `audit-loader.mjs`·`engine.mjs` = r1, r2의 `independent-boundaries`·`independent-faults`·`repro.mjs` = r1, r3 `reused-r2.test.mjs` = r2 `independent-r2.test.mjs`, r4의 `independent-r3`·`process-independent`·`crash-independent`·`audit-process-results` = r3.

## Claude Code 자료 (`claude/`)

| 파일 | 내용 |
| --- | --- |
| `stats-wide-probe.cjs`, `stats-wide/*.png` | R711-03: 안전 정수 범위를 넘는 친구 전적을 320·360px 화면에서 표시하는 로컬 검사(가짜 전적 응답)와 화면 |
| `oldcode-key.log`, `oldcode-commit.clean.log` | R2: 변경 전 코드에서 같은 신규 테스트를 실행한 결함 재현(전적 −10 ≠ 잔액 +20, 정산 전 복귀, leave의 전적 기록, 음수 rowid overflow) |
| `r2-codex.log` | R2: Codex r2 스크립트를 수정 후 코드에서 실행(정상 19 통과, 결함 단정 5건 실패 = 해소) |
| `oldr3.log`, `r3-new.log`, `r3-codex.log` | R3: 변경 전/후 코드의 R3 회귀 8개, Codex `independent-r3` 12/12 |

## 제품 회귀 테스트와의 관계

| 보존 자료 | 제품 테스트에 이미 들어간 내용 | 상태 |
| --- | --- | --- |
| r1 `independent-boundaries`·`independent-faults`, r2 `independent-r2`·`isolation-r2`·`extra-r2`, r3 `independent-r3`·`quarantine-independent` | `chip-limits`, `settlement-faults`, `settlement-commit`, `quarantine-leave`, `friend-stats`, `stats-precision` | 중복(독립 교차 검증 근거로만 보존) |
| r3 `process-independent`+`crash-independent` | `settlement-commit`의 실제 프로세스 1건(`support/crash-server.ts`) | 일부 중복. 7개 종료 지점·연속 종료·34회 재시작은 Codex 자료에만 있음 |
| r4 `focused-r4` | `settlement-commit` R3 8개 | 일부 중복. 기존 일일 결과가 있는 저장본, 안전 정수 경계의 일일 합계, 최종 체크포인트 저장 실패(onFatal) 후 재시작은 Codex 자료에만 있음 |

## 정식 편입 결과 (2026-12-08, 7-1 후속 정리)

| 보존 자료 | 편입 위치 | 실행 | 비고 |
| --- | --- | --- | --- |
| r1 `engine.mjs` | [`apps/server/test/deep/engine-oracle.ts`](../../../apps/server/test/deep/engine-oracle.ts) | 수동 심층 | `--seed`·`--hands`·`--out` 옵션, 절대 경로 제거, 실패 시 seed·핸드 번호·재현 명령·그 판의 시작 스택·덱·딜러·행동 기록 출력. 난수 흐름·검사는 원본과 같아 seed 710048·2,000핸드 결과(행동 20,163·복원 5,120)가 그대로 재현된다. 족보 평가기 공유 한계 유지 |
| r3 `process-independent`·`crash-independent`·`audit-process-results` | [`apps/server/test/deep/process-restart.test.ts`](../../../apps/server/test/deep/process-restart.test.ts) + 제품 `test/support/crash-server.ts`(`CRASH_NTH`·`CRASH_ARMED` 추가) | 수동 심층 | 7개 종료 지점·재시작 2회 반복·시작 중 연속 종료·지급/반환 감사. 별도 크래시 서버 대신 제품 테스트의 크래시 서버를 확장해 중복 제거. 임시 폴더는 OS 임시 경로(`KEEP_DATA=1`이면 보존) |
| r4 `focused-r4`의 제품 미포함 사례 | 제품 `test/settlement-commit.test.ts` "R4 …" 6개 | 기본 회귀 | 기존 일일 결과 불변·안전 정수 경계 합산(3지점), 최종 체크포인트 저장 실패 onFatal 후 재시작, 재접속 경로의 전적 충돌·무결성 오류 격리 |
| r3 `schema-check.mjs` | 제품 `test/storage-format.test.ts` | 기본 회귀 | 두 사본 비교 대신 고정 기준(전적·체크포인트 SQLite 스키마, 체크포인트·핸드 버전 1) |

중복으로 편입하지 않음: r4 "persistent reconnect failure"(제품 R3 반복 실패 회귀와 같은 검증), r1 `independent-boundaries`·`independent-faults`, r2 `independent-r2`·`isolation-r2`·`extra-r2`, r3 `independent-r3`·`quarantine-independent`(제품 `chip-limits`·`settlement-faults`·`settlement-commit`·`quarantine-leave`·`friend-stats`·`stats-precision`이 같은 동작을 검사). 후속 단계로 유지: `bench-r2.mjs` 성능(7-2), 장시간 부하(7-4), `ui-r2.cjs`·`claude/stats-wide-probe.cjs` 큰 전적 화면(7-5, FT-TEST-014).

## 7-1 후속 정리에서 정식 검사기로 편입할 후보 (2026-12-08 이전 기록)

1. r1 `engine.mjs` — 독립 지급 오라클 2,000핸드(seed 고정). 엔진 정산 회귀의 장시간 검사로 편입 후보.
2. r3 `process-independent.test.mjs` — 실제 프로세스 종료 7지점 + 연속 종료. 현재 제품 테스트의 1건을 확장.
3. r4 `focused-r4.test.mjs` — 기존 일일 결과 보존·안전 정수 경계·최종 저장 실패 사례.
4. r3 `schema-check.mjs` — 체크포인트·전적 DB 형식 불변 확인. 7-5 호환성 검사(FT-TEST-014 포함) 후보.
5. r2 `bench-r2.mjs` — 상태 복제·추가 저장 비용 측정. 7-2 성능 측정 입력 자료.
6. r2 `ui-r2.cjs`, `claude/stats-wide-probe.cjs` — 큰 전적 표시 화면 검사. FT-TEST-014와 함께 검토.
