# 7-2-6 누적 성능 개선 효과 및 최종 회귀 검증 (측정·검증 전용)

2026-12-10 Claude Code. 기준 HEAD `c17f5e9`(feature/seat-management). **제품 코드 무변경**(추적 제품 파일 334개 sha256 전후 동일). 새 최적화 없음. 상태: **완료 · 2026-12-10 사용자 CONDITIONAL PASS 승인 · FT-TEST-019 VERIFIED · 7-2 전체 완료**(12·14절).

| 파일 | 내용 |
| --- | --- |
| [results/SUMMARY.md](results/SUMMARY.md) | 표 C(클라이언트)·S(서버, 실제 SQLite)·S-off(계측 끔 대조)·L(서버 로그)·R(상호 회귀·수명 주기·장애)·실행 목록. 원시 JSON에서 자동 생성 |
| `results/raw/*.json` · `results/runs.json` | Before/After 원시 집계 21개(실행 순서·exit·파일 목록은 `runs.json`). 집계값만(토큰·카드·payload·경로 없음) |
| `results/logs/*.txt` | 단계별 콘솔 출력 |
| [results/source-check.json](results/source-check.json) | 비교 버전의 제품 소스·`@boardgame/shared`·의존성 해석 확인 결과 |
| `scripts/prepare-versions.cjs` | 두 커밋의 격리 사본(`.qa-web/v726/<이름>`, git 제외) 생성 + blob 대조 |
| `scripts/verify-resolution.cjs` | 사본별 실제 로드 파일 확인(클라이언트 esbuild metafile, 서버 resolve hook) |
| `scripts/run-726.cjs` | 기존 측정 도구(수정 없음)를 ABBA 순서로 실행 |
| `scripts/summarize-726.cjs` | 표 생성 |

## 1. 비교 대상과 제품 소스 확인

- **Before `1ea3831`**(7-2 착수 전, FT-BUG-027 `6b1c80a` 포함) · **After `c17f5e9`**(7-2-5 마감). 중간 버전 `cc40c81`(렌더링)·`79249e0`(오디오)·`d518e03`(로그)은 기존 자료를 재사용(2절). `d518e03`과 `c17f5e9`의 `apps`·`packages`·`scripts`는 동일(`git diff` 없음)하므로 7-2-3 이후 제품 회귀 자료는 After에 그대로 해당한다.
- 두 버전 모두 `git archive <커밋> apps packages`로 `.qa-web/v726/before|after`에 풀었다. 제품 파일 362개(before)·370개(after)를 `git ls-tree` blob과 대조: 일치(예외 1개 `apps/mobile/assets/brand/OFL.txt` 폰트 라이선스 텍스트 — 바이트는 동일, `hash-object` 줄 끝 필터 차이).
- **workspace symlink 대응:** 저장소의 `node_modules/@boardgame/shared`는 작업본 `packages/shared`를 가리킨다. 사본마다 `node_modules/@boardgame/shared` → **그 사본의** `packages/shared` junction을 두고, 나머지 `node_modules` 항목과 `apps/{mobile,server}/node_modules`는 같은 설치본으로 연결했다(설치 의존성 공유, `package.json`·lockfile은 두 커밋 사이 변경 없음).
- **실제 로드 확인**([source-check.json](results/source-check.json)): 클라이언트 번들 입력 514(before)·517(after), 서버 import 38·38. 제품 파일(`apps/**`·`packages/**`)이 사본 밖에서 로드된 경우 **0건**, `@boardgame/shared` 6개 파일 모두 각 사본에서 로드, 의존성 패키지 집합은 두 버전 동일(클라이언트 21·서버 1, 차이 0). After 쪽 입력 +3은 `useDisplayClock`·`audioPlayers`·`diagnosticsLog`(7-2-1·7-2-2·7-2-3 신규 파일).
- 측정 도구 파일은 두 버전에 같은 것(`c17f5e9`)을 쓴다: `scripts/measure-client-render.cjs`(`--src <사본>`), `scripts/measure-server-logs.cjs`(`--versions`), 7-2-4 도구(사본 안에 복사해 그 사본의 서버를 import). Before에는 없던 측정 진입점 `apps/mobile/test/browser/perf-app-fixture.jsx`(App 렌더 + root unmount 함수만, 7-2-1 측정에서 Before 사본에 쓴 것과 같은 방식)를 추가했다. 제품 소스는 건드리지 않았다.
- 한계: `measure-server-logs.cjs` 자식은 60초 `server_stats` 줄용 `logRecord`만 저장소의 shared에서 가져온다(표본 40초라 출력 0건, L표 남은 이벤트에 없음).

## 2. 기존 단계 성과 (각 단계의 실제 측정·Codex 검증 기준, 조건이 달라 합산하지 않음)

| 단계 | 대상 변경 | 대표 성과(해당 단계 조건) | 근거 |
| --- | --- | --- | --- |
| 7-2-1 FT-BUG-029 | App 루트 시간 갱신 렌더링, 카드 상태·표시 시계 | 유휴 화면 App 루트 렌더 486/분 → 0, 6인 정적 GameScreen 300 → 60(남은 초 표시), 6인 진행 CPU 12.8 → 9.3%, 홈 CPU 2.95 → 0.21%. Codex 독립 검증 PASS | [7-2-1](../7-2-1/README.md) · [REPORT](../7-2-1/claude/REPORT.md) |
| 7-2-2 FT-BUG-030 | 오디오 지연 초기화·계정 단위 재사용·유휴 scheduler 정지 | 게임 밖 화면 오디오 플레이어 16 → 0, 다운로드 1,221KB → 0, 16ms scheduler tick 약 3,749/분 → 0, 재입장 시 재사용(추가 요청 0), 첫 대기실 응답 27.75 → 27.40ms(Codex), 생성 실패 격리·입장 취소 처리. Codex 최종 CONDITIONAL PASS, 잔존 위험 승인 | [7-2-2](../7-2-2/README.md) · [compare](../7-2-2/compare.md) |
| 7-2-3 FT-BUG-031 | 진단 로그 수준·반복 억제 | 서버 정상 로그 약 99% 감소(멀티룸 4,486 → 37줄/분), 정상 진행 클라이언트 console 0, 비활성 debug 계산 0, 장애 종료 요약·새 원인 보존. **CPU 개선 확인 안 됨**. Codex 최종 CONDITIONAL PASS | [7-2-3](../7-2-3/README.md) |
| 7-2-4 FT-TEST-017 | 측정 전용 | 로비 전체 동기 checkpoint 병목 확인(1방 4.6ms 중 저장 3.3ms, 방 수 비례), 예상 운영 규모에서 구조 유지(A안), 재평가 조건 FT-TEST-018 | [7-2-4](../7-2-4/README.md) |
| 7-2-5 FT-TEST-016 | 측정 전용 | 정산 320건, 저장 2회 + 전적 tx가 정산의 68~88%, FT-BUG-027 추가 3.2~4.8ms, BigInt ≤ 0.2%, A안 | [7-2-5](../7-2-5/README.md) |

## 3. 측정 환경·조건 (이번 직접 비교)

- Windows 11, Intel Core Ultra 9 275HX(24스레드), Node v24.19.0, Chrome 158.0.8127.108 headless(Playwright), 뷰포트 390×844. 두 버전 같은 기기·같은 도구·같은 시간대, 측정 중 다른 부하 작업 없음.
- **ABBA**: Before A1 → After B1 → After B2 → Before A2. 각 슬롯에서 클라이언트 6장면 → CPU×4 장면 → 서버 2장면을 순서대로 실행.
- 클라이언트: 실제 `App.tsx` production React esbuild 번들(Expo export 산출물 아님), 127.0.0.1 로컬 서버(메모리 로비·`autoSeat`)·WebSocket 봇(차례 300ms 뒤 체크/콜), `authClient`만 로컬 대역(Supabase 통신 없음). `--audio`(WAV를 실제 파일·ETag로 제공, `--autoplay-policy=no-user-gesture-required`) + `--logs`(console 호출 수집). **장면마다 새 브라우저 컨텍스트·새 로컬 서버**(캐시·오디오 객체 공유 없음 = cold), 3초 안정 후 25초 표본. DEBUG·game-timing 기본(꺼짐), 저장된 사운드 설정 없음(기본 켜짐).
- CPU×4: 6인 진행 게임에 `Emulation.setCPUThrottlingRate 4`(같은 실행의 제한 없음 표본도 C-2b로 기록).
- 서버: 7-2-4 도구 — 실제 `SqliteStateStore`(`synchronous=FULL`)·`FriendStatsStore` 임시 파일, `index.ts`와 같은 sink(seat 이벤트 켜짐, timing·DEBUG 꺼짐), 자식 프로세스 stdout pipe, 가짜 토큰, 운영 연결·메시지 상한 유지. 장면당 워밍업 10핸드 후 40초. 계측 mode=timing(본 측정) + mode=off(대조, S-off).
- 서버 로그: 7-2-3 도구 — 같은 sink·stdout pipe, 메모리 로비, 한 실행 안 ABBA, 40초.
- CPU는 Chrome 메인 스레드 busy(TaskDuration) 비율이며 **모바일 CPU 전력·배터리 감소율이 아니다**. heap은 GC 후 JS heap(클라이언트)·V8 heap(서버)이고 RSS(서버 프로세스 전체)와 구분한다.

## 4. 대표 클라이언트 장면 (Before → After, 2표본 평균, [SUMMARY C](results/SUMMARY.md))

| 장면 | App 루트 렌더/분 | GameScreen/분 | CPU proxy % | Script ms/분 | heap MB | 16ms tick/분 | 오디오 생성·KB | console/분 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 최초 로그인(닉네임) | 485 → 0 | – | 0.73 → 0.03 | 343 → 0 | 8.16 → 7.22 | 3,752 → 0 | 16·1,221 → 0·0 | 0 → 0 |
| 홈 | 484 → 0 | – | 1.23 → 0.03 | 644 → 0 | 8.79 → 7.86 | 3,749 → 0 | 16·1,221 → 0·0 | 0 → 0 |
| 대기실(방장) | 245 → 0 | – | 1.77 → 0.04 | 926 → 2 | 10.29 → 9.18 | 3,751 → 0 | 16·1,221 → 16·1,221 | 60 → 0 |
| 6인 정적 게임 | 245 → 0 | 300 → 60 | 3.42 → 1.10 | 1,784 → 464 | 12.73 → 12.30 | 3,750 → 0 | 16 → 16 | 60 → 0 |
| 6인 진행 게임 | 497 → 254 | 580 → 295 | 10.52 → 7.52 | 4,338 → 2,659 | 13.38 → 13.14 | 3,729 → 3,597 | 16 → 16 | 628 → 0 |
| 10인 진행 게임 | 468 → 230 | 542 → 254 | 10.82 → 7.61 | 4,600 → 2,726 | 14.16 → 14.09(겹침) | 3,716 → 3,553 | 16 → 16 | 554 → 0 |
| 6인 진행 CPU×4 | 462 → 238 | 540 → 274 | 44.2 → 31.7 | 19,847 → 12,216 | 13.47 → 13.29(겹침) | 1,931 → 1,974 | 16 → 16 | – |

- 기존 0(GameScreen 비게임 장면 등) 지표는 비율을 계산하지 않았다. 유휴 화면(로그인·홈·대기실)은 App 루트 렌더·16ms tick이 0이 되어 CPU proxy가 0.03~0.04%로 내려갔다(절대값이 작다).
- **액션당 렌더**(수락 액션 기준): GameScreen 6인 3.18 → 1.62, 10인 2.95 → 1.38. React commit/액션 6인 14.6 → 13.2, 10인 10.1 → 8.3(계측하지 않은 애니메이션·Pressable 갱신 포함).
- **처리량 동일**: 수락 액션/분 6인 182.7 → 182.0, 10인 183.8 → 184.3(겹침), 완료 핸드 3·2 동일. pageerror 0(전 장면).
- **응답**(플레이어 A pointerup → 화면 변화): 6인 중앙값 14.5 → 14.4ms(겹침), 10인 16.8 → 17.8ms(+1ms, 표본 범위는 안 겹치나 p95 49.1 → 47.8 겹침). 대기실 진입 25.6 → 25.6ms(첫 대기실 응답 유지). CPU×4: 중앙값 81.1 → 73.0ms, p95 164 → 186ms — **A의 액션이 표본당 12회뿐이라 p95는 사실상 최대값**이며 판정에 쓰지 않는다.
- **오디오**: 게임 밖 화면(로그인·홈) 생성 16 → 0·다운로드 1,221KB → 0. 대기실·게임은 두 버전 모두 16개·1,221KB(After는 방 입장 시 준비). 효과음 play() 수와 `playing` 도달 수는 모든 장면에서 같다(6인 112 → 111, 10인 104 → 104, 종류별 합계 bet 40·check 117/116·deal 28·pot 6·turn 26 등 동일 범위) → **효과음 누락 없음**. After에서 첫 `deal` 효과음이 `loadeddata` 전 `play()`된 표본이 2회(B1 6인 정적·진행) 있었으나 모두 `playing`에 도달했다 — 7-2-2에서 확인·승인된 콜드 로딩 특성(사전 준비 중 첫 효과음)과 같다.
- **타이머**: 표본 끝 interval — 홈 16/250/10000 → 10000, 대기실 16/250/5000/10000 → 5000/10000, 6인 정적 16/250/250/5000/10000 → 250/250/5000/10000(유휴 scheduler 정지). 진행 게임은 두 버전 같음(효과음 중 16ms scheduler 동작). 대기 timeout 0. rAF/분 6인 진행 12,425 → 13,563은 같은 버전 표본 간 편차(B1 14,605·B2 12,522)와 같은 크기로 판단하지 않는다.

## 5. 대표 서버 장면 (Before → After, 2표본 평균, [SUMMARY S·S-off·L](results/SUMMARY.md))

| 지표 | 1방 × 6인 진행 | 5방 × 6인 진행 |
| --- | --- | --- |
| 수락 액션(40초) · 완료 핸드 · 서버 거절 | 109 → 109 · 4 → 4 · 0 | 543 → 545 · 20 → 20 · 0 |
| 응답 p50 / p95 / p99 ms | 6.3/8.6/12.9 → 6.5/8.7/12.4 | 8.5/17.3/22.9 → 7.5/14.8/19.7 |
| event loop 지연 p95 / p99 / max ms | 16.1/16.3/23.6 → 16.1/16.3/22.7 | 17.1/23.3/32.9 → 17.7/21.8/26.6 |
| ELU % | 1.95 → 1.95 | 9.30 → 9.55(겹침) |
| CPU % (계측 켬 / **계측 끔**) | 1.15 → 1.35 / **1.08 → 1.23(겹침)** | 7.05 → 7.62 / **7.38 → 7.38(겹침)** |
| RSS 최대 MB / heap 최대 MB | 105 → 104 / 24.1 → 24.4 | 174 → 171 / 63.3 → 59.7 |
| checkpoint 저장/분 · 저장/액션 | 175.4 → 175.5 · 1.073 → 1.073 | 873.6 → 877.4 · 1.074 → 1.073 |
| 저장 p50 / p95 ms (SQLite p50) | 3.79/4.97 (3.21) → 3.93/5.09 (3.32) | 4.47/7.23 (2.86) → 4.69/7.40 (2.93)(겹침) |
| payload KB p50 · 저장 실패 · 전적 tx | 97.0 → 97.1 · 0 · 4 → 4 | 485.4 → 485.7 · 0 · 20 → 20 |
| 서버 로그 줄/분 · KB/분 (7-2-3 도구) | 892.5 → 12.0 · 287.4 → 2.6 | 4,470 → 42 · 1,441.9 → 9.2 |
| 로그 줄/액션 · 줄/핸드 | 5.69 → 0.077 · 119.0 → 1.6 | 5.69 → 0.053 · 119.2 → 1.1 |
| 치명 오류 · 처리 실패 · stderr | 0 · 0 · 0 | 0 · 0 · 0 |

- **CPU 해석:** 계측 켬(mode=timing)에서 After CPU가 1방 +17%·5방 +8%(2표본 범위 안 겹침)로 나왔다. 같은 장면을 계측 끔(mode=off)으로 ABBA 재측정한 결과 1방 1.08 [1.02, 1.14] → 1.23 [1.44, 1.02], 5방 7.38 → 7.38로 **겹쳐 일관된 차이가 없었다**. 같은 버전 안 편차(After 1.02~1.44%)가 차이만큼 크고, Windows `process.cpuUsage` 단위(약 15.6ms)·40초 표본에서 1방 CPU 총량은 약 0.4~0.6초다. 서버 코드 변경은 진단 로그 가드뿐(7절)이므로 **CPU 증가·감소 모두 단정하지 않는다**(7-2-3에서도 CPU 개선은 확인되지 않음). 처리량·응답·ELU·loop 지연은 같은 수준이다.
- 5방 RSS·heap 최대가 계측 끔에서 After가 낮았다(RSS 164 → 149MB, heap 57.6 → 47.1MB). 로그 문자열 감소와 방향은 맞지만 40초 짧은 측정이라 개선·누수 판단에 쓰지 않는다.
- checkpoint 저장·정산·전적 비용은 제품 코드가 같아 두 버전이 같은 수준이다(저장 횟수·크기 동일). 상세 비용은 7-2-4·7-2-5 자료를 재사용한다.

## 6. 상호 회귀 검사 (After, [SUMMARY R](results/SUMMARY.md))

| 확인 항목 | 방법 | 결과 |
| --- | --- | --- |
| 게임 화면 렌더링·액션·턴 | 6인·10인 진행, 관전 6인, 진행 중 입장(midjoin6) | 정상. 수락 액션·핸드 진행, A 액션 응답, pageerror 0 |
| 카드 공개·보드 복원 | midjoin6(진행 중 입장해 보드 복원), reconnect6(10초마다 소켓 종료 후 재개), 기존 E2E 재사용 | 진행 중 입장 92 play/92 playing, 재접속 후 `client_joined`·`client_retry_summary`(recovered) 1회, 액션 계속. 카드 공개 E2E는 `d518e03`(= After 제품 코드) [7-2-3 로그](../7-2-3/logs/) 재사용 |
| 정상 효과음 | 진행 장면 play() = playing | 누락 0(4절) |
| 방 입장·나가기, 같은 계정 재입장, 오디오 재사용 | `--audio --lifecycle`: 방 생성·나가기 5회, 6인 게임 입장·나가기 5회 | 오디오 생성 16 유지(재입장 추가 생성 0, 누적 요청 16 — 홈 시작 시 0). 단계 오류·pageerror 0 |
| 홈 복귀 시 유휴 scheduler 정지 | 수명 주기 timer | 게임 중 16/250/250/5000/10000 → 홈 복귀 10000(16ms·250ms 없음). Before는 홈에서도 16/250/10000 |
| 음소거 | `game6-active-muted`, 수명 주기 음소거 토글 10회 | 음소거 저장 상태에서 생성 0·요청 0·play 0, 진행 정상 |
| 백그라운드 | 6인 내 차례 10초 숨김 | 렌더 Screens·GameScreen 2·2(Before 82·92), script 15ms(Before 541), 복귀 후 첫 프레임 108초(기대 109, 7-2-1과 같은 표시) |
| 로그 비활성 정상 진행 | 모든 진행 장면 console | 0줄(재접속·장애 장면만 연결 수명 줄) |
| 연결 장애·복구·장애 종료 요약 | `--logs --outage-lifecycle`(기본·디버그) | 생성 중 장애 취소(cancelled 1회), 새 장애 후 방 생성(no_room 1회 → 생성 성공), 대기실 장기 장애·원인 변화 후 복구(recovered 1회, 새 원인 2건 출력), 연결 후 20초 0줄. 디버그에서 생략 0. pageerror 0 |
| 계정 변경·unmount 자원 정리 | root unmount, 기존 테스트 재사용 | unmount 후 interval·timeout·rAF 0, 오디오 잔존 0(두 버전). 계정 변경 해제는 `audio-init.test.cjs`(CI 모바일 225/225) 재사용 |

- **신규 상호 회귀 발견 없음.** 렌더링 최적화(7-2-1)·오디오 지연 초기화(7-2-2)·로그 억제(7-2-3)가 함께 적용된 상태에서 진행·효과음·장애 요약·자원 정리가 모두 기대대로 동작했다.
- 반복하지 않음(제품 무변경·독립 검증 완료): 오디오 생성 실패 전체 조합, stale 경쟁, 1,052비트 원인 분류 전수 검사, 결함 주입.

## 7. FT-BUG-027 및 서버 안전성

- `git diff 1ea3831 c17f5e9 -- apps/server/src`: `lobby.ts`(진단 로그 수준·`if (debugLog)` 가드·느린 요청 warn), `config.ts`(`DEBUG_LOG` 플래그), `index.ts`(시작 로그 필드)뿐. `holdem/`(엔진·`hand.ts` atomic·finish), `stateStore.ts`, `FriendStatsStore.ts`, `seat*`, 정산·저장·인증·네트워크 처리 코드 변경 없음. `packages/shared`는 `LogLevel` 타입·`DIAGNOSTIC_SLOW_MS` 상수 추가뿐.
- 따라서 칩 무결성, atomic 스냅샷·rollback, gameState 비교, 정산 checkpoint 순서, 전적 멱등성, quarantine, 마지막 정상 상태 복구, 영속화 후 전송은 Before와 같은 코드다. 이번 측정에서도 저장 횟수(액션당 1.073, 핸드당 전적 tx 1회)·저장 실패 0·치명 오류 0·서버 거절 0·stderr(오류 수준 출력, 칩 감사 오류 포함) 0줄.
- 재사용: 7-1-1 FT-BUG-027 검증(엔진 2,000핸드·정산 재시작 fault-injection), 7-2-4 census, 7-2-5 정산 경로, CI `c17f5e9`(서버 561/561). 엔진 심층·fault-injection은 다시 돌리지 않았다. **이번 성능 검증은 모든 장애 복구 경로의 신규 기능 검증이 아니다.**

## 8. 개선 효과·회귀 판단 (동일 조건 직접 비교만)

| 항목 | Before → After | 판단 |
| --- | --- | --- |
| 홈 CPU proxy | 1.23 → 0.03% | 개선 유지 |
| 대기실 CPU proxy | 1.77 → 0.04% | 개선 유지 |
| 유휴 화면 렌더(App 루트) | 245~485/분 → 0 | 개선 유지 |
| 6인/10인 진행 렌더 | GameScreen −49%/−53%, 액션당 3.18→1.62 / 2.95→1.38 | 개선 유지 |
| 6인 진행 CPU×4 | CPU 44.2 → 31.7%, script −38% | 개선 유지 |
| 최초 오디오 다운로드(게임 밖) | 1,221KB → 0 | 개선 유지 |
| 유휴 scheduler | 16ms tick 3,750/분 → 0(유휴 화면) | 개선 유지 |
| 정상 클라이언트 로그 | 진행 554~628/분 → 0 | 개선 유지 |
| 정상 서버 로그 | 줄 −99%, KB −99%, 액션당 5.7 → 0.05~0.08 | 개선 유지 |
| 메모리 | 클라이언트 heap 유휴 −11%, 진행 −2%~겹침, 서버 RSS·heap 겹침/소폭 감소 | 악화 없음(누수 판단 안 함) |
| 액션 처리량 | 클라이언트·서버 동일 | 유지 |
| 액션 응답 | 6인 겹침, 10인 중앙값 +1ms(p95 겹침), 서버 p50~p99 동일 범위 | 의미 있는 악화 없음 |
| event loop 지연 | p95·p99 동일 범위 | 유지 |
| 서버 CPU | 계측 켬 +8~17%, 계측 끔 겹침 | 차이 단정 안 함 |

지속적인 처리량 저하·액션 누락·효과음 누락·pageerror·자원 누적은 발견되지 않았다.

## 9. 잔존 위험과 후속 단계 연결 (해결 처리하지 않음)

| 단계 | 항목 | 연결 |
| --- | --- | --- |
| 7-3 | 인증·네트워크 안정화, 연결 장애·heartbeat 진단(7-2-3 이후 `DEBUG_LOG`/앱 디버그 스위치 필요) | [multiplayer-heartbeat-followup](../../multiplayer-heartbeat-followup.md) |
| 7-3 | R71-06 메시지 rate limit 검토 자료(7-2-5 측정 도구의 승인 요청 집중 → 상한 도달, 실사용 발생 미확인) | [7-2-5 README 13절](../7-2-5/README.md) · R71 원문은 저장소에 없어 새 결함 번호 미생성 |
| 7-3 | FT-BUG-032 기존 예외 문자열 민감정보 위험(P2 BACKLOG) | 체크리스트 FT-BUG-032 |
| 7-4 | FT-TEST-018 테스트 Railway 볼륨 저장 성능, 장시간 부하·복구, checkpoint·정산 재평가 조건, 유휴 방 누적, 서버 CPU 차이 재확인(soak) | 체크리스트 FT-TEST-018 · 7-2-4·7-2-5 재평가 조건 |
| 7-5 | iOS Safari·Android Chrome·설치형 PWA, 오디오 콜드 로딩·자동재생, 실제 background throttling, 실제 네트워크·모바일 수신, 실기기 진단 로그 | FT-TEST-013 · FT-TEST-010 · FT-ANIM-016 |
| 7-5 | 구형 클라이언트 `reviewIndex` 호환성(약 90KB 스냅샷 증가) | FT-TEST-014 |
| 8단계 | 전체 사운드·애니메이션 품질, 중복 오디오 다운로드·에셋 최적화 후보 | FT-ANIM-018 · FT-ANIM-019 |
| 승인된 잔존(유지) | 7-2-2: 콜드 로딩 첫 효과음 생략 가능·back-off 중 생략 가능·실기기 미검증. 7-2-3: C03 수용, C04 → FT-BUG-032. 7-2-4·7-2-5: R71-08 구조적 위험 보류(해결 아님) | [decisions](../../decisions.md) |

## 10. 직접 검사와 재사용 검사

- **직접(이번):** 소스 격리·해석 확인, 클라이언트 6장면 + CPU×4 ABBA(버전별 2표본), 서버 2장면 ABBA(실제 SQLite, 계측 켬·끔 각 2표본), 서버 로그 2장면 ABBA, 상호 회귀 5장면, 수명 주기(두 버전), 장애·복구 수명 주기(After). 실행 21단계 모두 exit 0([실행 목록](results/SUMMARY.md)).
- **재사용:** CI `c17f5e9`(Actions run 48419326152 Check project: typecheck·서버 561/561·모바일 225/225·Expo export·Pages release 검증, 48419326131 Verify server image) — 둘 다 success. 7-2-3 E2E(seat·game·betting 34·social 65, `d518e03` = After 제품), 7-2-2·7-2-3 Codex 독립 검증, 7-1-1 FT-BUG-027 검증, 7-2-4·7-2-5 측정.
- **반복하지 않음:** 전체 회귀·엔진 2,000핸드·fault-injection·7-2-4 12장면·7-2-5 정산 320건·오디오 실패 전체 조합·1,052비트 전수 검사.

## 11. 미검증

- 실기기(iOS·Android·Safari·설치형 PWA)와 운영 환경(Railway 볼륨 fsync, 실제 인증 RPC, 실제 네트워크) — **모두 측정하지 않았다.** 수치는 이 Windows PC·headless Chrome·로컬 서버 기준이다.
- 배터리·발열·실제 CPU 전력(CPU proxy는 메인 스레드 busy 비율), 스피커 출력(`playing`은 미디어 이벤트).
- 장시간(soak)·메모리 추세(25~40초 표본), 5방 초과 서버 부하, 서버 CPU의 작은 차이(7-4).
- 개발 모드 React, Expo export 산출물 자체의 런타임(측정은 같은 소스의 esbuild 번들).
- 계측 오버헤드의 정량 분리(서버는 계측 끔 대조만).

## 12. 최종 판정: **CONDITIONAL PASS** (2026-12-10 사용자 승인, 14절)

7-2-1~7-2-3의 개선 효과가 After에서 동일 조건 직접 비교로 유지되고(유휴 렌더 0·유휴 오디오 0·유휴 scheduler 0·정상 로그 0/−99%·진행 렌더 약 −50%·CPU proxy 감소), 처리량·응답·event loop·저장 구조는 같은 수준이며 신규 기능 회귀·효과음 누락·pageerror·자원 누적이 없다. 다만 실기기·운영 환경 미검증, 기존 승인된 잔존 위험(9절), 서버 CPU의 작은 차이 재확인(7-4)이 남아 PASS가 아닌 CONDITIONAL PASS로 제안한다. 최종 판정은 사용자 승인으로 확정한다.

## 13. 재실행

```
node docs/verification/7-2-6/scripts/prepare-versions.cjs before=1ea3831 after=c17f5e9 --harness c17f5e9
node docs/verification/7-2-6/scripts/verify-resolution.cjs before after > .qa-web/v726/resolution.json
node docs/verification/7-2-6/scripts/run-726.cjs --phase all --seconds 25      # 약 40분
node docs/verification/7-2-6/scripts/run-726.cjs --phase serveroff             # 약 12분
node docs/verification/7-2-6/scripts/summarize-726.cjs .qa-web/v726/runs.json
```

`.qa-web/v726/`(사본·junction·임시 결과)는 git 제외다. 사본은 `prepare-versions.cjs`가 다시 만들 때 junction만 지우고 대상은 지우지 않는다. 배포 환경 변수가 있으면 측정 도구가 실행을 거부한다.

## 14. 최종 마감 (2026-12-10 사용자 CONDITIONAL PASS 승인 · FT-TEST-019 VERIFIED · 7-2 전체 완료)

- 결정: Before `1ea3831` → After `c17f5e9` 직접 비교 결과를 수용한다. 7-2-1~7-2-3 누적 개선 유지, 신규 기능 회귀 미검출, 게임 처리량 유지, 정산·저장 정책 유지, 정상 게임 로그 감소 유지, 7-2-4·7-2-5 A안 유지, 제품 파일 334개 sha256 무변경. 추가 제품 최적화·Codex 독립 재검증은 진행하지 않는다(사용자 결정). 마감 방식은 FT-TEST-016·017 선례(조사·검증 자료 + 사용자 판정)를 따른다.
- 최종 성능 결과(동일 조건 직접 측정, Before → After 2표본 평균, 로컬 Windows·headless Chrome·로컬 서버):

| 지표 | 결과 |
| --- | --- |
| CPU proxy 홈 / 대기실 | 1.23 → 0.03% / 1.77 → 0.04% |
| CPU proxy 6인 진행 / 10인 진행 / 6인 진행 CPU×4 | 10.5 → 7.5% / 10.8 → 7.6% / 44.2 → 31.7% |
| 홈 App 루트 렌더 | 484 → 0회/분 |
| GameScreen 렌더 6인 / 10인 진행 | 580 → 295 / 542 → 254회/분 |
| 액션당 GameScreen 렌더 6인 / 10인 | 3.18 → 1.62 / 2.95 → 1.38 |
| 게임 밖 초기 오디오 플레이어 / 다운로드 | 16 → 0 / 1,221 KB → 0 |
| 유휴 16ms scheduler | 3,749 → 0회/분(이번 측정 약 3,750) |
| 첫 대기실 응답 | 25.6 → 25.6 ms |
| 5방 서버 로그 | 4,470 → 42줄/분, 1,442 → 9.2 KB/분 |
| 5방 서버 응답 p99 | 22.9 → 19.7 ms |
| 정상 게임 클라이언트 console | 0 |
| pageerror | 모든 측정 장면 0 |
| 홈 유휴 JS heap | 약 11% 감소 |
| root unmount 후 타이머·오디오 | 0 |

- 구분: 위 표는 이번 동일 조건 직접 측정이다. 7-2-1~7-2-5 단계별 결과(2절)는 각 단계 조건의 재사용이며 개선율을 합산하지 않는다. CPU proxy는 메인 스레드 busy 비율이며 실제 모바일 전력·배터리·발열 감소율로 해석하지 않는다.
- 승인된 잔존 조건: 서버 CPU 개선·회귀 확정 불가(계측 켬 +8~17%, 끔 겹침 → FT-TEST-018·7-4 장시간 부하에서 재확인, 코드 변경 범위만으로 배제하지 않음) · CPU×4 응답 p95 표본 부족 판단 보류 · 실제 iOS·Android·Safari·PWA 미검증 · 실제 Railway 볼륨·인증 RPC 지연 미검증 · 실제 DNS/TLS 장애 연쇄 미검증 · 장시간 부하 미검증 · 계측 오버헤드 정량 분리 미완료 · 7-2-2 오디오 콜드 로딩·최대 30초 backoff 조건 유지 · FT-BUG-032 기존 예외 문자열 위험 미해결 · C03 정상 protocol 불변성 전제 유지. 7-2-4·7-2-5 재평가 조건 유지.
- 후속 인계: 9절 표 그대로(7-3 인증·네트워크·R71-06·FT-BUG-032·heartbeat·DEBUG 활성화, 7-4 FT-TEST-018, 7-5 FT-TEST-013·010·014·FT-ANIM-016, 8단계 FT-ANIM-018·019). 새 항목은 만들지 않았다.
- 보존: 측정 도구 4개(`scripts/`), 원시 집계 21개(`results/raw/`), `results/runs.json`, `results/SUMMARY.md`, 실행 로그(`results/logs/`), 소스 확인(`results/source-check.json`: Before·After 각자 shared 사용 근거). 이전 단계 자료는 복사하지 않고 연결한다. 격리 사본·node_modules·임시 DB·개인정보·인증값은 포함하지 않는다(`.qa-web/v726/`는 git 제외).
- 마감 확인: 제품 파일 334개 sha256 무변경, `git diff --check`, 신규 스크립트 4개 `node --check` 통과. 전체 성능 측정·로컬 회귀는 재실행하지 않았다. **7-3은 사용자 별도 승인 전 미착수.**
