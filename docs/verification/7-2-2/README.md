# 7-2-2 FT-BUG-030 검증 자료 보존본

7-2-2 오디오 초기화·자원 관리·유휴 scheduler 최적화(FT-BUG-030, Claude Code 구현, **2026-12-09 사용자 최종 승인 · VERIFIED · Codex 최종 CONDITIONAL PASS · 잔존 위험 승인**)의 Claude Code 측정·회귀 근거와 Codex 독립 검증 3라운드 자료를 보존한다. 최종 판정·잔존 위험은 [testing.md 7-2-2 최종 요약](../../testing.md#7-2-2-최종-검증-요약마감-2026-12-09-ft-bug-030-verified), 라운드별 해석은 [testing.md 7-2-2](../../testing.md#2026-12-08-7-2-2-ft-bug-030-오디오-초기화자원유휴-tick-최적화-claude-code)와 [체크리스트](../../DEVELOPMENT_CHECKLIST.md)가 기준이며, 이 폴더는 원본 자료다.

- 출처: 로컬 측정 폴더 `.qa-web/perf-7-2-2/`(git 제외)와 `.qa-web/perf-7-2-2-*.log`. 원본은 그대로 있다.
- 처리: 로그 파일은 `.gitignore`의 `*.log` 규칙 때문에 `.txt`로 저장. Windows 사용자 이름을 `<user>`로 마스킹, 줄 끝 공백 제거. 서버 테스트 원본 로그(1MB, 테스트 진단 출력 포함)는 결과 줄(✔/✖/ℹ)만 남긴 `server-tests-summary.txt`로 줄였다. 비밀키·운영 데이터 없음(측정 토큰은 실행마다 새로 만드는 로컬 서버 전용 값이며 결과 파일에 없음).
- 환경: Windows 11, Node 24.19.0, headless Chrome(Playwright, `--autoplay-policy=no-user-gesture-required`), 390×844, production React esbuild 번들(실제 `App.tsx`), 127.0.0.1 로컬 서버·WebSocket 봇. 실기기·네이티브 앱 아님.

## 7-2-6에서 재사용할 측정 도구 (저장소에 커밋)

| 파일 | 용도 |
| --- | --- |
| [`scripts/measure-client-render.cjs`](../../../scripts/measure-client-render.cjs) `--audio` | 7-2-1 측정 도구에 오디오 모드 추가. WAV를 실제 파일(`/audio/*.wav`, ETag·304 재검증)로 제공하고 화면별로 HTMLAudioElement 생성·잔존 수, 첫 `loadeddata`까지 시간, `play()` 호출과 그 뒤 `playing` 이벤트, 마지막 WebSocket 메시지→`play()` 시간, 서버가 받은 오디오 요청·바이트, 16ms 타이머 호출 수를 기록. 추가 장면 `*-muted`(저장된 전체 음소거)·`midjoin6`(진행 중 핸드 입장). `--audio --lifecycle`: 친구 화면 10회·방 생성/퇴장 5회·게임 입장/퇴장 5회·게임 중 음소거 ON/OFF 10회·백그라운드 5회·root unmount 후 타이머·잔존 오디오 요소·누적 요청. `--audio-compare <전> <후>`. `--audio` 없이 실행하면 7-2-1과 동일 |
| [`apps/mobile/test/browser/perf-app-fixture.jsx`](../../../apps/mobile/test/browser/perf-app-fixture.jsx) | 측정용 진입점. root unmount 함수(`window.__perfUnmount`)만 추가 |
| [`apps/mobile/test/audio-init.test.cjs`](../../../apps/mobile/test/audio-init.test.cjs) | 제품 회귀 테스트 16개(모바일 `npm test`에 포함) |
| [`scripts/mutate-722.cjs`](scripts/mutate-722.cjs) | 고의 결함 8종 주입 → 오디오 테스트 3파일 실행 → 원복. `node docs/verification/7-2-2/scripts/mutate-722.cjs <repo> <out.json>`(실행 중 소스 파일을 잠시 바꾸므로 다른 작업과 동시에 실행하지 않는다) |

## 파일

| 파일 | 내용 |
| --- | --- |
| [`compare.md`](compare.md) | **최종 비교표**(변경 전 HEAD `cc40c81` vs 최종 구현, 장면별 2회 평균 + CPU×4 1회) |
| `results/before-*.json`·`after-*.json`, `logs/perf-before.txt`·`perf-after.txt` | 13장면 × 2회 × 20초 + CPU×4 2장면 원본 |
| `results/before-life-*.json`·`after-life-*.json`, `logs/perf-*-life.txt` | 수명 주기 원본(최종 after-life에는 단계별 누적 오디오 요청 `audioServedSoFar` 포함. before-life는 해당 필드 추가 전 실행이며, 변경 전은 App 시작 때 16개를 한 번 만들고 다시 만들지 않으므로 누적 요청은 16회 그대로다 — `audioCreated` 16 유지로 확인) |
| [`compare-release-on-leave-superseded.md`](compare-release-on-leave-superseded.md), `results/after-life-served-*.json`, `logs/perf-release-on-leave-life-served-superseded.txt` | **폐기한 1차안**(방 퇴장 시 해제) 측정: 방 재입장마다 16개 파일 1,221KB를 다시 내려받음(10회 재입장 누적 176요청·13.4MB, 304 재검증 0). 이 결과로 재사용 방식으로 바꿨다 |
| `results/mutation-results.json`, `logs/mutation-log.txt` | 고의 결함 8종 모두 검출(실패=검출이 정상) |
| `logs/typecheck.txt`·`mobile-tests.txt`(214/214)·`server-tests-summary.txt`(514/514)·`web-export.txt`·`e2e-*.txt`(game·social 65·seat·betting 34·ingame-ux 128) | 최종 코드 회귀 결과 |

## R722 보완 자료

Codex 독립 검증(FAIL, R722-01~03) 후속. 해석은 [testing.md R722](../../testing.md#2026-12-08-7-2-2-r722-0103-보완-codex-독립-검증-fail-후속-claude-code).

| 파일 | 내용 |
| --- | --- |
| [`scripts/react-races-r722.cjs`](scripts/react-races-r722.cjs), `results/react-races-r722.json`, `logs/react-races-r722.txt` | Codex `react-races.cjs`를 확장한 실제 React 검사: 로딩 지연 300/480/510/800ms, 요청 선행 150/300/400ms, 대기실 준비, 음소거→해제, 진행 중 입장·재접속, 생성 실패 6조건. HEAD/1차/보완 3사본 |
| `results/r722/{head,prev,now}/`, `logs/perf-r722.txt`, `results/r722-summary.json` | 실제 App: `--audio-fail` 5모드 × 3버전, `--audio-delay-ms 800`, ABBA(HEAD→보완→1차→1차→보완→HEAD), 보완 수명 주기. 1차·HEAD의 실패 실행 중 화면 timeout은 JSON 없이 로그에만 있다 |
| [`scripts/run-r722.sh`](scripts/run-r722.sh), [`scripts/summarize-r722.cjs`](scripts/summarize-r722.cjs) | 위 순차 실행·요약 스크립트(HEAD·1차 사본은 임시 폴더의 `git archive` 사본 + node_modules 연결, 경로의 사용자 이름은 `<user>`) |
| `results/mutation-results-r722.json`, `logs/mutation-log-r722.txt` | 고의 결함 19종 모두 검출 |
| `logs/typecheck-r722.txt`·`mobile-tests-r722.txt`(219/219)·`web-export-r722.txt`·`e2e-game-r722.txt` | 보완 코드 회귀 결과 |

## R722-R2-01 자료

Codex 2차 재검증(R722-R2-01 FAIL) 후속. 해석은 [testing.md R2](../../testing.md#2026-12-08-7-2-2-r722-r2-01-보완-codex-2차-재검증-후속-claude-code).

| 파일 | 내용 |
| --- | --- |
| [`scripts/app-entry-r2.cjs`](scripts/app-entry-r2.cjs), `results/app-entry-r2.json`, `logs/app-entry-r2.txt` | 실제 App: 잘못된 코드·연결 취소 시점과 3초 뒤 생성 수, 이후 실제 게임 입장, 연속 요청 2조건, unmount 정리 |
| `results/mutation-results-r2.json`, `logs/mutation-log-r2.txt` | 고의 결함 23종(기존 19 + R2 4) 모두 검출 |
| `logs/typecheck-r2.txt`·`mobile-tests-r2.txt`(225/225) | 회귀 결과 |

## Codex 독립 검증 자료 (`codex/`)

출처: Codex 검증 작업 폴더 `Documents/ChatGPT/앱/audio-722-review`·`audio-722-recheck`·`audio-722-final`(저장소 밖, 원본 그대로). 보고서·실행 스크립트·로그만 복사했고 Windows 사용자 이름을 `<user>`로 바꾸고 줄 끝 공백을 정리했다. 제외: 격리 사본 트리(`head/`·`latest/`·`fixed/`·`candidate/`)·`head.zip`·`source-manifest.json`(파일 해시 목록)·`node_modules`·임시 DB. 비밀키·운영 데이터 없음. 라운드마다 대상 코드가 다르므로 수치를 라운드 간에 합산하지 않는다.

| 폴더 | 대상 코드 | 판정 | 주요 내용 |
| --- | --- | --- | --- |
| [`codex/review/`](codex/review/REPORT.txt) | 1차 구현 | FAIL(R722-01~03 발견) | 실제 App ABBA(HEAD A1→1차 B1→B2→HEAD A2, 5장면×15초, `logs/perf-*.txt`·`abba-summary.*`), 생성 실패 재현, 실제 React 로딩 모형(`react-races.cjs`), 독립 결함 주입, 누락 정상 테스트 지적 |
| [`codex/recheck/`](codex/recheck/REPORT.txt) | R722 보완 | FAIL(R722-R2-01 발견). R722-01·03 PASS | 실제 App 실패 5모드·계정·복원·재사용(`app-*.cjs`), 첫 대기실 응답 HEAD 27.75 → 보완 27.40ms, React 31조건(`react-focus.cjs`), 결함 5종 |
| [`codex/final/`](codex/final/REPORT.txt) | R2 보완(최신, 커밋 대상) | **R722-R2-01 PASS · 전체 CONDITIONAL PASS** | 집중 단위 67/67(`logs/audio-tests.txt` 48 + `scheduler.txt` 19), 독립 결함 3/3(`mutations.*`), 복원 테스트 assertion 19/19(`restored-assertions.json`), 실제 App A/B/C/D(`app-entry-independent.*`), 실제 React batching 5조건(`react-batching.*`), unmount 후 0, typecheck·diff-check |

## 한계 (요약)

- 웹(Chrome headless)만 측정. `playing`은 미디어 요소 이벤트이며 스피커 출력 시점이 아니다. 오디오 디코딩 버퍼·네이티브 플레이어 메모리는 JS heap에 나타나지 않아 측정하지 못했다(heap 차이 ≤0.15MB는 의미 없음).
- CPU는 Chrome 메인 스레드 busy proxy, 장면별 2회(CPU×4는 1회) 표본이다. 유휴 화면 CPU 감소(약 0.2%→0.03~0.04%)는 16ms 타이머 0회와 일치하지만 절대값이 작다.
- iOS Safari·Android·설치형 PWA·네이티브(expo-audio 네이티브 플레이어의 로딩 시간과 `isLoaded` 대기)는 미검증.
