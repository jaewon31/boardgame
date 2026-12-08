# 7-2-1 FT-BUG-029 검증 자료 보존본

7-2-1 App 렌더링 최적화(FT-BUG-029, 2026-12-08 사용자 최종 승인 · VERIFIED)의 Claude Code 측정과 Codex 독립 검증(PASS) 근거를 보존한다. 최종 결과·한계는 [testing.md 7-2-1 최종 요약](../../testing.md#7-2-1-최종-검증-요약마감-2026-12-08-ft-bug-029-verified)과 [체크리스트](../../DEVELOPMENT_CHECKLIST.md)가 기준이며, 이 폴더는 근거 자료다.

- 출처: Claude 로컬 측정 폴더 `.qa-web/perf-7-2/`(git 제외), Codex 검증 사본 `Documents/ChatGPT/앱/verify-721`(저장소 밖). 원본 폴더는 그대로 있다.
- 개인정보 처리: 로컬 경로의 Windows 사용자 이름을 `<user>`로 바꿨다. 그 밖에는 원문 그대로다. 비밀키·운영 인증값·운영 데이터는 없다(스크립트의 `perf-…` 토큰은 실행마다 무작위로 만드는 로컬 서버 전용 값).
- 로그 파일은 저장소 `.gitignore`의 `*.log` 규칙 때문에 확장자만 `.txt`로 바꿨다(내용 동일). 텍스트 파일의 줄 끝 공백과 파일 끝 빈 줄만 정리했다.
- 제외: `node_modules`, 의존성·저장소 사본(`current/`·`head/`·`head.zip`), 파일 해시 목록(`manifest.json`), `status-before.txt`, 빈 타입 검사 로그, Expo export 산출물(`.qa-web/export-721`), 임시 DB.
- 측정 구간·환산이 다르므로 Claude 수치(30초 × 2회, 분당 환산)와 Codex 수치(20초 ABBA, 버전별 2표본, 구간 원수치)를 합치지 않는다.

## 7-2-6에서 재사용할 측정 도구 (저장소에 커밋)

| 파일 | 용도 |
| --- | --- |
| [`scripts/measure-client-render.cjs`](../../../scripts/measure-client-render.cjs) | 실제 `App.tsx`를 production React로 묶어 headless Chrome·로컬 서버·WebSocket 봇으로 화면별 렌더·commit·CPU·heap·timer·지연 측정. `--lifecycle`(반복 탐색·모의 백그라운드), `--compare`, `--throttle`, `--dev`, `--profiling` |
| [`apps/mobile/test/browser/perf-app-fixture.jsx`](../../../apps/mobile/test/browser/perf-app-fixture.jsx) | 측정용 번들 진입점(앱에서 import하지 않음) |
| [`apps/mobile/test/render-clock.test.cjs`](../../../apps/mobile/test/render-clock.test.cjs) | 제품 회귀 테스트(모바일 `npm test`에 포함) |

## Claude Code 자료 (`claude/`)

| 파일 | 내용 |
| --- | --- |
| [`REPORT.md`](claude/REPORT.md) | 측정·회귀 보고서(testing.md 해당 절 사본) |
| `results/before-*.json`·`after-*.json`, `perf-before.txt`·`perf-after.txt` | 15장면 × 2회 + CPU×4 4장면 변경 전후 |
| `results/ab-before-*.json`·`ab-after-*.json`, `perf-ab.txt` | 6인 진행 교차 3회(×1·×4) |
| `results/life-before-*.json`·`life-after-*.json`, `perf-life.txt` | 수명 주기(반복 탐색·timer 누적·모의 백그라운드 10초·복귀) |

## Codex 독립 검증 자료 (`codex/`)

| 파일 | 내용 |
| --- | --- |
| [`REPORT.txt`](codex/REPORT.txt) | 독립 검증 보고서(최종 PASS, 로컬 집중 범위) |
| `performance-summary.json`·`performance-table.txt` | 대표 5장면 ABBA 요약 + 처리량 정규화(수락 액션·완료 핸드, 렌더/액션, busy ms/액션) |
| `results/A1·A2(HEAD)·B1·B2(최신)-*.json`, `logs/perf-*.txt` | ABBA 회차별 원본 |
| `results/life-head-*.json`·`life-current-*.json`, `logs/life-*.txt` | 수명 주기 결과 |
| `browser-focus.json`, `logs/browser-focus.txt` | 실제 App 브라우저 검사(남은 초·음소거·계정 종료·unmount 후 timer 정리) |
| `logs/focused.txt`, `logs/independent.txt` | 관련 테스트 41(+시간·사회 UI 31 = 72/72), 독립 검사 8/8 |
| `logs/mutation-*.txt` | 고의 결함 4종 검출(정상 제품 통과 수와 별도) |
| `logs/web-export.txt`, `logs/supplemental.txt` | Expo web export PASS, 보충 실행 |
| `logs/reused-e2e*.txt` | Codex가 재사용한 Claude E2E 6종 로그 사본 |
| `execution.json`·`audit.json` | 실행 상태 코드(결함 검사는 실패=검출이 정상), 원본·사본 무변경 확인 |
| `scripts/` | Codex 실행 스크립트: `measure-audit.cjs`(측정 스크립트 + 서버 수락 액션·정산 관찰 카운터), `perf-api.cjs`(브라우저 검사용 변형), `independent-721.test.cjs`(독립 8검사), `browser-focus.cjs`, `run.cjs`·`prepare-*.cjs`·`summarize.cjs`·`finalize-audit.cjs`·`mutation.cjs`·`restore-mutation.mjs` |

Codex 스크립트는 검증 사본 루트에서 실행하도록 작성됐다(상대 경로). 저장소 안에서 직접 실행하지 말고, 저장소 밖 사본에서 실행한다. 제품 테스트 러너와 CI에 포함되지 않는다.

## 한계 (요약)

CPU는 Chrome 메인 스레드 busy proxy, heap은 GC 후 JavaScript heap이다. 개선은 `Screens`와 하위 트리 렌더링이다. 실기기·네이티브 앱·실제 탭 숨김은 미검증이며(백그라운드는 `visibilitychange` 모의), 실제 모바일 전력·발열·배터리 개선은 확정하지 않는다. 일부 액션 지연이 소폭 증가했고 표본 수가 적다. Claude 측정의 CPU×4 commit·heap 증가는 Codex 재측정에서 재현되지 않았다.
