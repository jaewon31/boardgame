# 7-3-7 + 7-4 통합 안정성 검증

2026-12-11 · Claude Code · 기준 `ffd6769`(feature/seat-management, 원격과 일치) · **검증 전용**(제품 코드·기존 테스트 무변경, 커밋·push·배포 없음).

판정과 요약은 [14절](#14-판정과-최종-보고). 실행 결과 원본은 `results/`, 장시간 원시 로그는 `logs/`.

## 1. 기준과 사전 점검

| 항목 | 확인 |
|---|---|
| HEAD | `ffd6769ee10f1a0d259974b325a8c03e62ff4c9b` = `origin/feature/seat-management` |
| CI | `ffd6769` Check project **success** · Verify server image **success**(`gh run list` 읽기 전용, [ci-runs-ffd6769.json](results/ci-runs-ffd6769.json)). 이전 `3b53b23` Check project failure는 기록 그대로(7-3-3~7-3-6 README 27절) |
| 시작 시 Git | 미추적 `.agents/`, `supabase/migrations/007_friend_stats_permission.sql`만(보존, 미접촉) |
| 이전 단계 | 7-3-1~7-3-6 VERIFIED(로컬 범위). 서버 719/719·모바일 235/235는 지시서·CI 기준(이번에 제품 무변경이라 재실행 결과는 [13절](#13-제품-코드-변경-여부와-해시)) |
| 읽은 문서 | AGENTS.md·CLAUDE.md, DEVELOPMENT_CHECKLIST(FT-BUG-027·FT-OPS-014·FT-TEST-015·FT-TEST-018), PROJECT_STATUS, HANDOFF, decisions(정산 확정·일일 결과·7-3 방장 정책), testing.md, 7-2-4·7-3-2·7-3-3~6 검증 자료 |
| 환경 | Windows 11 Pro 10.0.26300 · Node 24.19.0 · npm 12.2.1 · Intel Core Ultra 9 275HX(24코어)·34 GB |
| 격리 | 모든 서버는 `127.0.0.1`의 로컬 자식 프로세스, SQLite는 OS 임시 폴더(`tm-737-*`, `tablemate-midnight-*`, 끝나면 삭제), 인증은 가짜 토큰 표(Supabase·Railway·Cloudflare 무접속). 배포 환경 변수가 있으면 실행 거부 |

## 2. 검사 도구와 재사용

새 기능·의존성 없이 기존 도구를 조합했다. 제품 코드와 `apps/server/test/**`는 읽기만 한다.

| 도구 | 재사용 | 역할 |
|---|---|---|
| [scripts/soak.cjs](scripts/soak.cjs) | 7-2-4 `measure-persist-broadcast.cjs`의 자식 서버 구성(`serverConfig`·`SqliteStateStore`·`FriendStatsStore`·`attachLobby`)과 봇 프로토콜, `crash-server.ts`의 실제 프로세스 종료 방식 | 계획 `six`(시나리오 A) · `soak`(B·C + 장애 구간, 장시간) · `restart`(실제 프로세스 종료·재시작 6장면) · `backup`(FT-OPS-014) |
| [scripts/analyze.cjs](scripts/analyze.cjs) | — | 구간별 지표·인증 장애 전후 연결 종료 분류·자원 추이 |
| [scripts/midnight.test.ts](scripts/midnight.test.ts) + [fake-clock.mjs](scripts/fake-clock.mjs) | 기존 시계 제어(`t.mock.method(Date,'now')`, friend-stats.test.ts)와 `test/support/crash-server.ts`·`seat-harness.ts`(process-restart 방식) | FT-TEST-015 자정 경계 |
| [scripts/auth-recovered-outage.repro.test.ts](scripts/auth-recovered-outage.repro.test.ts) | `test/support/auth-harness.ts`(7-3-2 B3·B4와 같은 시간 설정) | 신규 결함 최소 재현 |
| `apps/server/test/deep/process-restart.test.ts` | 그대로 실행 | FT-BUG-027 정산 경계 7곳 실제 프로세스 종료 |

서버 구성(soak.cjs 자식): `serverConfig`의 **운영 기본값**(RECONNECT_MS 300000 → 좌석 보호 3분, MAX_CONNECTIONS 240, MAX_CONNECTIONS_PER_IP 60, 요청 60/10초, 오프라인 유예 2초, 다음 판 5초, 턴 30초, 인증 유효 15초·재확인 약 10초), seat events 켬(`chip_audit` 포함), 전적 `recordHand` 연결. 운영과 다른 점: 인증은 가짜 토큰 표(장애 주입 시 예외 = 인증 서비스 불가), 측정용 `--expose-gc`, 자식 프로세스 안의 타이머 개수 계수기(측정 전용 래퍼).

봇(앱 `RoomClient`와 같은 연결 동작): 5초 heartbeat ping·15초 pong 제한, 끊기면 1초 뒤 `currentRoom` 재접속, 생각 시간 1~4초(4%는 6~11초), 행동은 체크/콜/폴드/베팅/레이즈/올인 혼합, 강제 리버 쥐기, 정산 후 카드 공개·숨기기(12%), 복기 조회, 채팅·이모티콘·던지기(40~120초 간격), 파산 시 리바이 요청, 방장 봇은 착석·리바이 승인. 모두 `127.0.0.1`(같은 IP)에서 접속한다.

명령(저장소 루트):

```text
node docs/verification/7-3-7-to-4/scripts/soak.cjs six --minutes 12 --label run1
node docs/verification/7-3-7-to-4/scripts/soak.cjs soak --minutes 150 --label run1
node docs/verification/7-3-7-to-4/scripts/soak.cjs restart --label run1
node docs/verification/7-3-7-to-4/scripts/soak.cjs backup --label run1
node docs/verification/7-3-7-to-4/scripts/analyze.cjs <plan>-<label>
node --test docs/verification/7-3-7-to-4/scripts/midnight.test.ts
node --test docs/verification/7-3-7-to-4/scripts/auth-recovered-outage.repro.test.ts
node --test apps/server/test/deep/process-restart.test.ts
```

결과·로그에는 토큰·카드·방 코드·계정 ID가 없다(봇 이름 a0..b5, 서버 seat events는 해시 ref만).

## 3. 실행 목록과 결과 파일

| 실행 | 실제 시간 | 구성 | 결과 |
|---|---|---|---|
| smoke(하네스 시운전, 4분) | 2026-12-11 01:01 UTC | 6인 + 관전 1 | **결과 파일 삭제됨**(하네스 수정 중 정리하면서 지웠다. 실패 기록 삭제 금지 원칙 위반이므로 여기에 남긴다). 그 실행에서 처음 관찰한 내용: 인증 장애 5초 종료 후 약 2초(125.7초·127.8초)에 a2·a0가 1013 `Authentication unavailable`으로 종료, 인계 종료 코드가 4001 `Session replaced`(하네스가 4003을 예상한 하네스 오류). 같은 현상은 아래 모든 실행에서 다시 재현·보존했다 |
| soak 리허설 | 24.2분 | 아래 soak와 같은 장면, 짧은 구간 | [soak-rehearsal.json](results/soak-rehearsal.json) · [분석](results/soak-rehearsal-analysis.json) · [로그](logs/soak-rehearsal/). 하네스 경로 확인용. 이 실행 뒤 하네스 3곳 수정(리바이 요청을 핸드 밖에서만, 타이머 계수기, 칩 대조식) — 리허설의 `roomChipDiffs: 1`은 수정 전 대조식(대기 중 리바이 포함)의 하네스 오판이다 |
| **A** six | 12.0분 | 6인 + 관전 1(7연결) | [six-run1.json](results/six-run1.json) · [분석](results/six-run1-analysis.json) · [로그](logs/six-run1/) |
| **B·C** soak | **150.2분** | 10인 방 A + (38분부터) 6인 방 B + 관전 4 = **최대 20연결·2방** | [soak-run1.json](results/soak-run1.json) · [분석](results/soak-run1-analysis.json) · [원시 로그](logs/soak-run1/) |
| restart | 약 3분 | 4인 + 관전 1, 실제 프로세스 종료·재시작 6회 | [restart-run1.json](results/restart-run1.json) · [로그](logs/restart-run1/) |
| backup | 약 10분 | 3인, FT-OPS-014 | [backup-run1.json](results/backup-run1.json) · [로그](logs/backup-run1/) |
| midnight | 61초 | 2인, FT-TEST-015 | [midnight.txt](results/midnight.txt) 3/3 |
| deep process-restart | 7초 | 기존 심층 검사 | [deep-process-restart.txt](results/deep-process-restart.txt) 8/8 |
| 인증 재현 | 7.7초 ×3 | 최소 재현 | [auth-recovered-outage.repro.txt](results/auth-recovered-outage.repro.txt) 3/3 재현 |
| 회귀 | — | typecheck · 서버 · 모바일 | [typecheck](results/regression-typecheck.txt) exit 0 · [서버](results/regression-server.txt) **719/719** · [모바일](results/regression-mobile.txt) **235/235** |

겹침: six는 soak 시작 1분과, restart·backup은 리허설과 시간이 겹쳤다(다른 프로세스, 24코어). soak 본 실행의 나머지 149분은 단독이다.

## 4. 정상 게임플레이 (A·B·C)

| 지표 | A six(6인) | B·C soak(10인 + 6인 + 관전 4) |
|---|---|---|
| 완료 핸드 | 9 | **199**(A 101 · B 98) |
| 사이드팟 / 쇼다운 / 올인 / 리버 도달 | 2 / 4 / 4 / 9 | 104 / 127 / 131 / 191 |
| 행동 전송 → 상태 진행 | 209 → 207 | 4,472 → 4,443 |
| 행동 오류 | 2(전부 하네스 입력 오류) | 29(전부 하네스 입력 오류) · 인증 장애 구간 `AUTH_UNAVAILABLE` 288(정책 D5, 5절) |
| 정상 요청 성공률 | 100%(유효 요청 207/207) | **100%**(유효 요청 4,443/4,443, 무응답 0) |
| 행동 종류 | 체크 61·콜 88·베팅 10·레이즈 20·폴드 25·올인 5 | 체크 888·콜 1,885·베팅 198·레이즈 602·폴드 768·올인 131 |
| 서버 `chip_audit` | 9/9 ok | **199/199 ok**(불일치 0) |
| 전적 DB | 9핸드 = 완료 9, 합계 0, integrity ok | **199핸드 = 완료 199**, 1,469행·16계정, 핸드별 합계 ≠ 0 인 핸드 0, 전체 합계 0, integrity ok |
| 중복 플레이어·좌석·닉네임 | 0 | 0 |
| 진행 멈춤(턴 30초 + 15초 무진행, 다음 판 지연 15초) | 0 | 0 |
| 서버 stderr·room_error·fatal·프로세스 종료 | 0 | 0 |

하네스 입력 오류: 봇이 남은 칩으로 최소 레이즈를 못 채울 때 `minRaiseTo`(> `maxRaiseTo`)를 보내 서버가 "보유 칩 이내의 정수 금액을 입력해 주세요."로 거절했다(`hand.ts:217`, 정상 검증). 그 차례는 턴 타이머가 처리했다(오프라인 자동 행동이 아니라 턴 만료). 제품 결함 아님.

기능 대표 장면(각 1회 이상, 근거 = 결과 JSON `features`·서버 seat events):

| 기능 | 검증 위치 |
|---|---|
| 방 생성·입장 | six 1방, soak 2방, restart·backup |
| 착석 요청·방장 승인 | six 6, soak 17(재착석 포함) |
| 리바이 요청·승인·다음 핸드 적용 | soak 요청 199·승인 173, 서버 `rebuy` applied, `pendingChips` 적용 후 `paidIn` 증가 확인 |
| 게임 시작·자동 다음 판 | 방장 첫 판, 이후 5초 자동 시작(199핸드) |
| 프리플랍·플랍·턴·리버, 체크·콜·베팅·레이즈·폴드 | 위 행동 표, 리버 도달 191 |
| 올인·사이드팟·강제 리버 쥐기 | 올인 131, 사이드팟 104, 리버 쥐기 67 |
| 쇼다운·칩 정산 | 쇼다운 127, 정산 199 = chip_audit ok 199 |
| 카드 공개·숨기기 | soak 공개 103·숨기기 51(`setShownCards`) |
| 채팅·이모티콘·던지기·채팅 이전 페이지 | 채팅 1,003(수신 10,322), 이모티콘 265, 던지기 268, 페이지 251 |
| 복기·오늘 전적 | 복기 상세 137회, 매 정산 `todayResults` 합계 0(위반 0) |
| 자리 일어나기·재착석 | six·soak 각 1(일어나기 → 관전 → 요청 → 승인) |
| 방장 위임·위임 후 승인 | 수동 위임 six·soak 각 1, 이후 새 방장이 승인 처리 |
| 방 나가기·방 종료 | 전원 퇴장으로 방 B·A 종료, 퇴장 중 방장 연쇄 이전(입장 순서) |

## 5. 네트워크·복구

soak 장애 구간(75~88분, 이후 자동 승계까지 약 6분) + six 기능 구간. 결과는 [분석 JSON](results/soak-run1-analysis.json) `perOutage`·`closeSummary`.

| 장면 | 결과 |
|---|---|
| 일반 끊김 5초 → 복귀 | 복귀, 좌석·칩 유지 |
| 본인 차례에 끊김 | 2초 유예 후 자동 폴드 **2,053 ms**(six 2,049 ms), 복귀 후 정상 진행 |
| 올인 직후 끊김 20초 | 핸드 정산, 복귀 후 칩 반영(chip_audit ok) |
| 짧은 장애: B 3명 동시 4초 | 3/3 복귀. 그중 차례였던 1명은 2초 유예 후 자동 체크(정책대로) |
| 동시 재접속: A 7명 + 관전 2 = 9명 동시 2초 | 9/9 복귀 |
| 긴 장애 200초(3분 보호 초과) | 핸드 뒤 좌석 해제·칩 유지 → 복귀 후 관전 → 재착석 요청·승인 |
| 같은 계정 두 번째 연결(같은 IP) | 2건, 이전 소켓 4001 `Session replaced`, 새 연결 정상 |
| 같은 IP 다중 연결 | 모든 봇이 127.0.0.1, 최대 20 + 재접속 중첩(한도 60), 1013 `Too many connections` 0 |
| 토큰 갱신(20명 순차) | 오류·끊김 0 |
| 인증 장애 6초 | 장애 중 종료 1, **복구 후 종료 13명(복구 0.4~4.0초 뒤)** → 신규 결함 [11절](#11-발견-결함) |
| 인증 장애 45초(유효기간 15초 초과) | 19명이 유효기간 만료 시 1013 → 앱 방식 1초 재접속이 장애 동안 1013 반복(691회, 정책 D5 그대로), 장애 종료 후 전원 복귀. 그 사이 차례 11건은 오프라인 유예 후 자동 체크/폴드(정책, 서버 `auto_action`) |
| 방장 수동 위임 → 이전 방장 8초 끊김·복귀 | 새 방장 유지 |
| 방장 장시간 끊김(B, 5분 초과) | `RECONNECT_MS` 만료에 **자동 승계**(첫 접속 멤버), 이전 방장 복귀 시 `noRoom(membership-ended)` → 재입장 → 칩 장부 복원 → 재착석 |
| heartbeat | pong 28,857회 p95 1 ms·최대 23 ms, pong 제한 초과 0 |
| 재접속 시간(로컬) | 52회 성공, p50 8 ms·p95 50 ms |
| 중복 실행 | 같은 handId·revision의 중복 행동 반영 0(무응답 0, 서버 정산 1회 = 전적 1회) |

예상 밖 연결 종료: soak 705건 = 정책 D5(장애 중) **692** + 복구 후 **13**(신규 결함). 그 외 원인(1008 rate limit·1013 busy·1011·pong 제한) **0**. 정상 구간 4개(총 135분)의 예상 밖 종료 0.

## 6. 서버 재시작·저장 무결성

실제 자식 프로세스를 `SIGKILL`(Windows TerminateProcess = 비정상 종료) 또는 `index.ts`와 같은 정상 종료 순서로 끝내고 같은 SQLite로 다시 시작했다. 봇은 앱처럼 `currentRoom`으로 복귀.

| 장면 | 결과 |
|---|---|
| R1 대기실(설정 변경 후) kill | 방·방장·좌석·칩·설정 revision 동일 |
| R2 플랍 진행 중 kill | 같은 hand id·revision·팟 80·합계 4,000 복원 → 끝까지 진행·정산 |
| R3 정산 직후(다음 판 전) kill | 칩·복기 1건·오늘 전적 동일, 중복 정산 없음 |
| R4 수동 위임 직후 kill | 새 방장 유지 |
| R5 대기 착석 요청 + 리바이 요청 kill | 두 요청 모두 유지(복원 후 방장이 승인 가능) |
| R6 진행 중 정상 종료 | 같은 핸드 복원(이후 차이는 복원된 방장이 대기 요청 2건을 승인한 결과) |
| 전적 DB(restart 끝) | 4핸드 = 완료 4, 합계 0, integrity ok |
| FT-BUG-027 정산 경계 7곳 + 시작 중 반복 종료 | deep process-restart **8/8**(결과 1회 기록, 재시작 반복에도 미중복) |

quarantine·`STATS_CONFLICT` 경로는 이번 실행에서 발생 조건(같은 handId 다른 결과)이 없어 동작하지 않았다(room_error 0). 정책 코드는 무변경.

**FT-OPS-014 두 SQLite 백업·복원** ([backup-run1.json](results/backup-run1.json))

| 단계 | 결과 |
|---|---|
| 실행 중 | 체크포인트 DB는 배타 잠금(`database is locked`) → 복사 불가. 전적 DB는 `VACUUM INTO` 가능 |
| 정상 종료(최종 저장) 후 두 파일 함께 복사 | 해시 일치, integrity ok(체크포인트 7핸드 = 전적 7핸드) |
| 새 경로에서 복원 시작 | 방 복원, 칩·오늘 전적 종료 전과 동일, 2핸드 추가 진행, 전적 9 = 정산 9 |
| 서로 다른 시점 짝(종료 시 체크포인트 + 이전 온라인 전적 백업) | 서버는 정상 시작하지만 사이의 3핸드가 친구 전적에서 **조용히 빠짐**(재처리·경고 없음) |

결론: 기존 절차([seat-management 12.5](../../seat-management.md), 방 0개 또는 정상 종료 후 **두 파일을 같은 시점에 함께** 복사, 새 경로에 복원)로 충분하다. 신규 시스템 불필요. 두 파일을 따로 백업하면 안 된다는 점을 운영 절차 문구로 명시하는 것만 남는다(문서 보완, 운영 실행은 별도 승인). 반대 방향(전적이 체크포인트보다 최신)은 실행하지 않았다: 잔액은 되돌아가고 전적에는 그 핸드가 남는 불일치가 예상된다(미검증).

## 7. 장시간 연속 플레이 (150.2분)

| 구간 | 시간 | 구성 | 완료 핸드 | 예상 밖 종료 |
|---|---|---|---|---|
| normal_A_only | 0~40분 | 10인 1방(10연결) | 26 | 0 |
| normal_two_rooms | 40~75분 | + 6인 방 B + 관전 4(20연결) | 61 | 0 |
| faults | 75~88분 | 5절 장면 | 25 | 705(5절) |
| normal_after_faults | 88~135분 | 20연결(자동 승계 대기 포함) | 78 | 0 |
| close_room_B → normal_A_final | 135~149분 | 방 B 종료, 10연결 | 7 | 0 |
| close_all | 149~150분 | 전원 퇴장, 방 0 | 1 | 0 |

10인 방 핸드 간격은 약 1.5분(생각 시간 1~4초, 다음 판 5초) — 실제 사람 속도와 비슷하게 두었다.

## 8. 칩 무결성과 자정

칩: 서버 `chip_audit`(멤버 잔액 + 대기 지급 + 보관 잔액 기준) **199/199 ok**, 하네스 독립 검사 — 핸드별 시작 스택 = 종료 스택(위반 0), 방 멤버 잔액 합 = `paidIn` 합(이탈 전 구간, 위반 0), 정산마다 오늘 전적 합계 0(위반 0), 음수 잔액 0, 전적 DB 핸드별 합계 0·전체 0, 정산 수 = 전적 수(중복·누락 0). 리바이 적용 시 `paidIn`이 함께 오르고 대기 칩은 아직 포함되지 않는 것을 확인했다.

자정(FT-TEST-015, [midnight.test.ts](scripts/midnight.test.ts) 3/3, KST 2026-12-11 → 12):

| 장면 | 결과 |
|---|---|
| M1 23:59:50 시작 · 00:00:10 정산 | 오늘 전적 = 새 날짜(정산·반영 시점 귀속), 전날 핸드는 새 날 목록에 없음, 각 핸드 1회 기록, 복기 2건 유지, 재접속 후 같은 값 |
| M2 23:59:30 정산 확정 → 반영 전 실제 프로세스 종료 → 00:00:10 재시작 | 재시작 때 1회 반영(전적 1), **오늘 전적은 재시작 날짜(12-12)에 귀속**, 추가 재시작에도 미중복 |
| M3 23:59:30 정산·반영 → 00:00:10 재시작 | 중복 없음, 어제 결과는 오늘로 보이지 않음, 자정 뒤 다음 핸드는 새 날짜 1핸드, 전적 2·합계 0 |

M2 관찰(결함 아님, 정책 무변경): 현재 정책은 "일일 결과는 확정 후 체크포인트의 같은 핸드에서 계산해 기록"(decisions 2026-12-07)이며 날짜는 계산 시점의 `today()`다. 그래서 자정 직전 확정·자정 뒤 재처리된 핸드는 다음 날로 들어간다. 누락·중복은 없다. 운영에서 이 조합(자정 ±수 초 안의 정산 + 그 사이 서버 비정상 종료)은 드물다. 귀속 기준을 바꿀지는 사용자 판단(P3 관찰).

## 9. 자원 추이 (soak 서버 프로세스)

GC 직후 표본([분석 JSON](results/soak-run1-analysis.json) `gcSamples`):

| 시점 | heap MB | RSS MB | 살아 있는 타이머 | 연결 / 방 | checkpoint KB | 전적 KB |
|---|---|---|---|---|---|---|
| 빈 서버 | 12.7 | 91.3 | 0 | 0 / 0 | 8 | 24 |
| 10인 방 시작 1분 | 14.2 | 91.8 | 21 | 10 / 1 | 48 | 24 |
| 75분(장애 전) | 10.9 | 95.0 | 42 | 20 / 2 | 504 | 204 |
| 135분(방 B 종료 전) | 11.6 | 100.2 | 42 | 20 / 2 | 528 | 408 |
| 방 B 종료 후 | 11.1 | 99.5 | 21 | 10 / 1 | 528 | 408 |
| 전원 퇴장 후 | 10.3 | 100.7 | **0** | 0 / 0 | 528 | 432 |
| 그 뒤 60초 유휴 | 10.3 | 100.7 | 0 | 0 / 0 | 528 | 432 |

- 메모리: GC 후 heap은 증가 추세 없음(시작보다 종료가 낮다). 정상 구간 heap 기울기 −5.4~+2.0 MB/시간(GC 톱니 안). RSS는 91 → 99~108 MB에서 평탄(장애 구간 최대 108.4). 누수 징후 없음.
- 타이머: 방 하나(10연결)당 21개, 두 방 42개로 일정, 방 종료 시 0으로 돌아옴. interval 2개 고정. 장애·재접속 뒤에도 남는 타이머 없음.
- 인증 상태: 마지막 표본 `authPending 0`·`loginChanges 0`, 재확인 14,820회 중 성공 14,759.
- CPU(서버 프로세스): 평균 0.55%, 최대 3.78%(45초 인증 장애 중 재접속 반복).
- event loop p99 16.2~16.6 ms는 Windows 타이머 해상도(약 15.6 ms)가 바닥값이다. 최대 48 ms(장애 구간). 정상 구간 악화 추세 없음.
- SQLite: checkpoint는 복기 보관 상한 도달 뒤 504~528 KB에서 멈춤(방 종료 후에도 파일 크기는 SQLite 특성상 유지). 전적은 핸드당 약 2 KB로 선형 증가(199핸드 432 KB, 하루 수백 핸드 기준 수 MB/월 수준).
- 채팅 누적: 방마다 수천 건 수신했지만 heap에 남지 않음(방 종료 후 10.3 MB). 채팅은 저장하지 않는다(설계).

FT-TEST-018 재평가 조건(로컬 관찰): 동시 진행 방 2(< 10), 유휴 방 누적 없음, checkpoint 크기 상한 도달 후 평탄, event loop·응답 악화 없음 → 로컬 범위에서 조건 미충족. **테스트 Railway 볼륨 저장 시간은 측정하지 않았다**(원격 작업, 별도 승인 필요).

## 10. 하네스·측정의 한계

- 봇은 서버 프로토콜 클라이언트이며 실제 앱 화면이 아니다(앱 연결 규칙만 재현). UI 전체 회귀는 범위 밖.
- 로컬 loopback이라 네트워크 지연·손실·TLS·프록시가 없다. 재접속 시간은 로컬 값이다.
- 인증은 가짜 토큰 표다. 실제 Supabase RPC 지연·만료·시계 오차는 없다.
- 하나의 PC에서 봇과 서버가 같이 돈다. CPU 수치는 이상 징후 확인용이며 운영 수치가 아니다.
- 서버 프로세스 안의 타이머 계수기 래퍼는 측정용이다(제품 동작 무변경, 성능 영향은 측정하지 않음).

## 11. 발견 결함

| 분류 | 제안 ID | 내용 | 근거 |
|---|---|---|---|
| **P2** | **FT-BUG-036**(신규) | **인증 장애가 유효기간 만료 전에 끝나도 연결이 1013으로 종료된다.** 서버 재확인(약 10초)과 500 ms 재시도가 장애 구간에 걸리면 `auth.unavailable`이 남고, 만료 시점 `onAuthExpiry()`가 다시 확인하지 않고 `expireUnavailable()`로 1013 종료한다. 승인 정책 D5는 "장애가 지속돼 만료되면 종료"이고 7-3-2 B3는 "재시도 성공" 한 경우만 검사한다. 운영 시간값에서 재시도는 약 10.5초에 끝나므로, 재확인 시점을 덮는 장애는 15초 전에 끝나도 종료된다 | soak 6초 장애: **20명 중 13명이 복구 0.4~4.0초 뒤 종료**(리허설 11명, six 1명). 최소 재현 [auth-recovered-outage.repro.test.ts](scripts/auth-recovered-outage.repro.test.ts) 3/3: 복구 2,010~2,020 ms, 종료 3,002~3,007 ms |

FT-BUG-036 영향: 좌석·칩·멤버십은 유지되고(일반 끊김 경로) 앱은 1초 뒤 재접속한다. 이번 실행에서는 재접속이 2초 유예보다 빨라 자동 폴드·체크가 생기지 않았다. 다만 실제 네트워크에서 재접속이 2초를 넘으면 본인 차례에 자동 체크/폴드될 수 있고, Supabase의 짧은 지연·장애마다 다수 사용자가 동시에 끊겼다 재접속한다(사용자 체감: 짧은 "재연결 중"). 칩 손실·잘못된 정산·복구 불가 없음 → P0/P1 아님. 수정 후보(구현하지 않음): 만료 시 `auth.unavailable`이면 종료 전에 한 번 더 확인하거나, 장애 플래그를 다음 성공 RPC 전까지 시간 제한으로만 유지. 인증 경로 정책 변경이므로 사용자 결정 후 별도 작업.

관찰(결함 아님):
- P3 관찰: 자정 직전 확정·자정 뒤 재시작 반영 핸드의 일일 전적이 재시작 날짜로 귀속(8절 M2, 현재 정책대로).
- FT-OPS-014: 두 파일을 다른 시점으로 백업·복원하면 친구 전적이 조용히 빠진다(기존 등록 위험의 재현, 6절). 절차 문구 보완만 필요.
- 인증 장애 45초 동안 앱 방식 재접속이 초당 1회씩 1013으로 반복된다(정책 D5·고정 1초 재시도 그대로, 20명 기준 서버 CPU 최대 3.8%). 운영 규모에서 부담 없음.

신규 P0/P1: **없음**.

## 12. 실제 운영 환경 미검증 (로컬과 구분)

로컬 가상 환경에서만 검증했다. 다음은 운영·실기기 대상으로 그대로 남는다: Railway `TRUSTED_PROXY_IPS`·`MAX_CONNECTIONS_PER_IP`·`RECONNECT_MS` 실제 설정값, 실제 Supabase 토큰 갱신·시계 오차·RPC 장애(FT-BUG-036의 실제 빈도 포함), 실제 네트워크 장애·지연, 동일 Wi-Fi 다중 기기, 모바일 네트워크 전환, iOS 백그라운드 복귀, 운영 서버 재시작(Railway SIGTERM 경로), 실기기 방장 위임, 실제 외부 서비스 오류 메시지, 테스트 Railway 볼륨 SQLite 저장 시간(FT-TEST-018), 운영 백업·복원 실행(FT-OPS-014). 운영 환경에는 접근하지 않았다(CI 결과 `gh run list` 읽기만).

## 13. 제품 코드 변경 여부와 해시

- 제품 코드·기존 테스트·`apps/server/test/support` **무변경**. `git diff` 비어 있음.
- 해시: 시작 [product-hashes-start.txt](results/product-hashes-start.txt) = 종료 [product-hashes-end.txt](results/product-hashes-end.txt)(추적 파일 239개: `apps/server/src`·`apps/server/test`·`packages/shared`·`apps/mobile/src`·package.json·lockfile, **동일**).
- 회귀(제품 무변경 확인용, Windows Node 24.19.0): typecheck exit 0 · 서버 719/719 · 모바일 235/235.
- 임시 SQLite 폴더 정리 확인(`tm-737-*`·`tablemate-midnight-*` 없음), 남은 테스트 프로세스 없음.
- 새 파일은 이 폴더(`docs/verification/7-3-7-to-4/`)와 문서 갱신뿐. `.agents/`·`supabase/migrations/007_friend_stats_permission.sql` 미접촉.

## 14. 판정과 최종 보고

**판정: CONDITIONAL PASS**(로컬 가상 환경 범위).

1. 판정: CONDITIONAL PASS — 칩·정산·복구·장시간 안정성 문제 없음. 조건: FT-BUG-036(P2) 처리 결정, 12절 운영·실기기 항목.
2. 장시간: **150.2분**, 완료 **199핸드**(10인 방 101 · 6인 방 98). 함께 six 9핸드, 리허설 31핸드, restart 4·backup 9핸드.
3. 최대 동시 접속 **20연결**(착석 16 + 관전 4), **2개 방**.
4. 정상 게임플레이: 4절 전 기능 1회 이상, 유효 요청 성공률 100%, 멈춤 0, 중복 0.
5. 네트워크·재시작: 끊김·차례 끊김(2.05초 자동 폴드)·올인 끊김·동시 재접속(9/9)·장시간 끊김(좌석 해제·재착석)·인계·토큰 갱신·수동 위임 유지·자동 승계 정상. 실제 프로세스 재시작 6장면 + deep 8/8 정상. 인증 장애 복구 후 불필요한 1013 종료(FT-BUG-036, P2).
6. 칩 무결성 위반 **0**(chip_audit 199/199, 하네스 독립 검사 0, 전적 199 = 정산 199, 합계 0).
7. 메모리·CPU·DB: 누수 징후 없음(GC 후 heap 12.7 → 10.3 MB, 타이머 방 종료 후 0), CPU 평균 0.55%, checkpoint 528 KB에서 평탄, 전적 핸드당 약 2 KB.
8. 자정 3/3(M2 귀속 관찰), 백업·복원: 기존 절차로 충분(두 파일 동시 백업 필수 재확인).
9. 신규 P0/P1: **없음**. 신규 P2 1건(FT-BUG-036 제안).
10. 미검증: 12절. Git: 미추적 `docs/verification/7-3-7-to-4/` + 문서 갱신(아래), 커밋·push·배포 없음.

다음: 사용자 판정(FT-BUG-036 수정 여부·시점, CONDITIONAL PASS 수용 여부). 7-5·7-6·8단계는 착수하지 않았다.

## 15. 로컬 마감

2026-12-11 Codex · CONDITIONAL PASS 수용. 14절은 최초 검증 보고와 당시 판정 이력을 보존한다.

- 기존 결과에서 150.18분, 199핸드, 최대 20연결·2방, 유효 요청 4,443건과 무응답 0을 확인했다. 원시 seat-events의 정산 감사 199건 모두 성공했다. 실제 재시작 6장면, Deep 8/8, 자정 3/3, 서버 719/719, 모바일 235/235 및 TypeScript 성공은 기존 결과를 수용했다. 시작·종료 manifest의 제품 파일 239개는 현재 작업본 해시와 일치했다. 장시간 검사는 반복하지 않았다.
- 신규 P0/P1 없음. FT-BUG-036 재현 2/2는 복구 약 2,016 ms, 1013 종료 3,001 ms와 조기 복구 대조군의 연결 유지를 확인했다. 기존 4초 RPC 예산 아래에서 만료 시 다시 확인하면 장애 지속 시 1013 종료가 지연될 수 있다. 기존 여유 시간 내 재시도만으로는 그 이후에 복구되는 경우가 남아 P2 BACKLOG로 유지했다. 제품 코드는 변경하지 않았다.
- FT-OPS-014·FT-TEST-015는 로컬 VERIFIED. 백업·복원 절차는 [운영 runbook](../../web-existing-server-runbook.md#데이터-보존중단-위험--배포-전-필수-확인)을 따른다. 일일 결과의 KST 귀속 정책은 기존대로 유지한다.
- FT-TEST-018은 BACKLOG다. 실제 Supabase 인증 갱신·장애, Railway 프록시와 재시작·백업 복원, 실제 네트워크 장애·전환, 동일 Wi-Fi 다기기, iOS 백그라운드 복귀, 실기기 방장 위임·접근성, 설치형 PWA 검증은 후속 범위다. 7-5·7-6·8은 미착수다.
- 3절의 시운전 로그 삭제 이력과 12절 검증 한계를 유지한다. 백업 커밋의 Check project와 Verify server image가 성공하면 최종 마감한다.
