# Table Mate 현재 개발·배포 상태

갱신: 2026-12-01 KST (6-4-2 FT-UI-012 기능성 금속 아이콘, 로컬 검증 범위 완료).

> **현재 (2026-12-01): 6-4-2 FT-UI-012 완료(로컬 커밋 `feat: unify in-game controls with metallic SVG icons`, push 안 함). 다음은 6-4-3 레이즈 패널(착수 지시 대기).**
> - 게임 헤더·리본·채팅·복기·좌측 메뉴의 문자·이모지 기호(☰ 💬 ↗ ⇄ ‹ › ✕ ↻ ➤)를 금속 SVG 아이콘 23종 세트로 바꿨다. 골드 심볼, 딥그린 몸체, 이중 골드 테두리를 쓰고 애니메이션은 없어 턴 네온이 가장 강한 신호로 남는다. 400px 미만 헤더는 아이콘만 보인다. 홈·대기실은 6-5에서 적용한다.
> - 검증: 타입 0, 모바일 159/159, 아이콘 프리뷰 46/46, 인게임 아이콘 115/115, 실서버 캡처 43장 문제 0, 주요 E2E 8종 통과.
> - 남은 일: 결과·레이즈 패널 닫기(6-4-3), 승인 버튼·메뉴 버튼 크기(6-4-4), 턴 표시 중복(6-4-5), FT-BUG-020, FT-UI-025 잔여, 실기기·PWA·스크린리더(FT-TEST-013). 상세는 [디자인 시스템 6-4-2](table-mate-design-system.md#6-4-2-기능성-아이콘-ft-ui-012).

> **이전 (2026-11-30): 6단계 인게임 UI 진행 중. 6-3-2까지와 6-4-1 완료.** 브랜치 `feature/seat-management`, 로컬 커밋만(마지막 원격 백업 `72eab3d`, 이후 커밋은 push 안 함).
> - 6-4-1 FT-UI-022: 동물 SVG 아바타 12종, 검은 라운드 패널(아이보리 닉네임·골드 보유 칩), 한 줄 상태 알약과 고정 높이를 적용했다. 현재 턴은 강화 + 애니메이션 네온이며, 동작 줄이기·저사양·화면이 보이지 않을 때는 정적이다. 베팅은 테이블 펠트 안에 자기 좌석에서 중앙 쪽으로 두고, 공간이 부족하면 칩을 줄이거나 금액만 보여 준다.
> - 검증(Windows Node 24.19.0): 타입 0, 서버 416/416, 모바일 153/153, 웹 빌드, 주요 E2E 통과, 최대 인원 E2E 6/6 연속 통과(FT-BUG-022 해결). 극단 상황 126장 중 펠트 밖 베팅 0, 남은 겹침 2장(320px·9~10인, FT-UI-025 잔여).
> - 기존 결함·남은 일: FT-BUG-019, FT-BUG-020, FT-BUG-021, FT-UI-025 잔여, FT-UI-024(마지막 액션, 서버 필드 정책 확정·미구현), 실기기·PWA(FT-TEST-013).

> **이전 (2026-11-30): 6단계 인게임 UI 진행 중. 6-1·6-2·6-2-1·6-3·6-3-1·6-3-2 완료, 다음은 6-4(착수 지시 대기).** 브랜치 `feature/seat-management`, 로컬 커밋만(push·배포 없음).
> - 6-3-2 FT-UI-021: 확정 클래식 카드(아이보리 앞면·네이비 뒷면)를 모든 카드 표시 영역에 적용했다. 베팅 금액은 미니 칩 더미 + 기존 금액 문구로 표시한다(9종 액면). `stageLayout` 베팅 충돌 기준을 조정했다. 게임 로직·프로토콜·판정·정산은 무변경.
> - 검증: Windows Node 24.19.0 기준 타입 0, 서버 416/416, 모바일 138/138, 웹 빌드·주요 E2E 통과. 극단 상황 126장 중 겹침 1장(기존, FT-UI-016으로 이관). Codex 독립 검증에서 신규 치명적 문제 없음.
> - 기존 결함: FT-BUG-019(디자인 시스템 검사 320px 버튼 라벨), FT-BUG-020(P2 검사의 쇼다운 카드 겹침 판정). 둘 다 변경 전 코드에서도 재현된다.
> - 계획: 6-4 인게임 디자인 시스템 완성(FT-UI-012~019·FT-BUG-018) → 6-5 홈·로비(FT-UI-020) → 7단계 UI(FT-UI-001~008) → 8단계 애니메이션(칩 이동 FT-ANIM-005 포함) → 9단계 통합 실기기 검증(FT-TEST-013).
> - 미검증: iOS/Android 실기기, 설치형 PWA, 저사양 기기, 실제 다인원 실플레이(9단계 이월).
> - 상세: [체크리스트](DEVELOPMENT_CHECKLIST.md), [디자인 시스템 6-3-2](table-mate-design-system.md), [인계](ai/HANDOFF.md).

> **현재:** 디자인 토큰·공통 버튼/패널/모달/배지/아이콘/타이머·에셋 등록 구조 완료. 기존 ActionButton만 연결, 전체 화면과 그래픽 교체는 후속. 타입0·서버416·모바일131·웹/PWA·디자인28·영향 E2E PASS. 실기기 미검증, 로컬 커밋만. [상세](table-mate-design-system.md). 아래는 과거 기록.

> **현재: Table Mate / 테이블 메이트 · PLAY · LEARN · IMPROVE.** 표시명 리브랜딩만 완료, 기존 식별자·데이터·그래픽 유지. 타입·서버416·모바일131·웹/PWA·주요 E2E PASS. 실제 인증·기존 설치 PWA·실기기 미검증. 로컬 커밋만, push·배포 없음. [변경/검증/후속 목록](table-mate-rebranding.md). 아래는 과거 단계 기록.

> **최신: 2026-11-29 5단계(FT-FEAT-011) 공식 완료.** 사용자 직접 검증(Windows Node 24.19.0, HEAD `9da134b`): 타입 0(shared·server·mobile), 서버 416/416, 모바일 131/131, Review Focus Browser 12/12, Social E2E 42/42, 브라우저 오류 0. 9단계(FT-TEST-013) 이월: FT-UI-008, Android/iOS 실기기, 장시간 멀티플레이·부하, 최종 버전 혼합 호환성, 복기 요청의 예외적 응답 순서 불일치 가능성. **6단계(FT-UI-002·009) 착수 가능**, 실제 착수는 별도 지시 후. push·배포·DB 변경 없음, 미추적 SQL 불변. [판정](DEVELOPMENT_CHECKLIST.md#ft-feat-011-5단계-최종-완료-2026-11-29-0303-사용자-windows-검증)·[검증](testing.md#2026-11-29-ft-feat-011-5단계-최종-완료-사용자-windows-검증).

> **최신 자체 보고(2026-11-29 02:33~ Claude Code): `badd649` 검증에서 찾은 FT-BUG-016 P3(이전 요청 거절이 유효 캐시 핸드를 실패로 표시) 수정.** Node 22 VM: tsc 0·서버 416·모바일 131. 브라우저 검증 미실행(VM 불가) → 사용자 Windows 검증 대기, 5단계 완료 판정 보류. 추가 로컬 커밋 1개, push·배포·DB 변경 없음, SQL 불변. 6단계 미착수. [결정](decisions.md#2026-11-29--ft-bug-016-p3-이전-요청-거절의-오귀속)·[검증](testing.md#2026-11-29-ft-bug-016-p3-이전-요청-거절-자체-검증-claude-code).

> **최신 자체 보고(2026-11-29 02:14~ Claude Code): FT-BUG-016 마지막 잔여(캐시가 있는 핸드의 갱신 응답 유실 후 ↻ 없음) 수정.** Node 22 VM: tsc 0·서버 412·모바일 131. Codex 재검증(`scripts/test-review-focus-browser.cjs` 포함) 대기. 추가 로컬 커밋 1개, push·배포·DB 변경 없음, SQL 불변. 6단계 미착수. [결정](decisions.md#2026-11-29--ft-bug-016-마지막-잔여-캐시가-있는-핸드의-갱신-실패)·[검증](testing.md#2026-11-29-ft-bug-016-마지막-잔여-자체-검증-claude-code).

> 2026-11-29 Codex 집중 검증 (`15b3e83` 대 `5adf453`): FT-BUG-015 해결 확인. FT-BUG-016 최초 응답 유실·재접속은 해결됐지만, 캐시가 있는 핸드의 갱신 응답 유실 시 타임아웃 후 ↻가 나타나지 않는 P2 잔여 결함으로 5단계 완료 보류. Windows Node 24.19.0 타입0·서버405/405·모바일130/130·social42·information25·기존 독립5/5·기존 브라우저 재접속42 PASS. 제품 수정 없음, 6단계 미착수. [집중 보고서](ft-feat-011-final-review.txt).

> **이전 자체 보고(2026-11-29 Claude Code): FT-FEAT-011 잔여 P2(FT-BUG-015 legacy 공개·옛 체크포인트 출처, FT-BUG-016 복기 응답 유실 로딩) 수정.** Node 22 VM: tsc 0·서버 405·모바일 130. Codex 재검증 대기. 추가 로컬 커밋 1개, push·배포·DB 변경 없음, SQL 불변. [결정](decisions.md#2026-11-29--ft-feat-011-잔여-p2-보완-ft-bug-015-잔여ft-bug-016)·[검증](testing.md#2026-11-29-ft-feat-011-잔여-p2-보완-자체-검증-claude-code).

> 직전 2026-11-29 Codex 최종 독립 재검증: HEAD `5adf453`, Windows Node 24.19.0. 타입 0·서버 392/392·모바일 129/129·필수 E2E 전부 통과(social 도구 shim 수정 후 42). A/B/C 해결 확인, D 구 공개/옛 체크포인트 출처 잔여(FT-BUG-015), E 응답 유실 후 복기 로딩 고착 신규(FT-BUG-016)로 **최종 완료 보류**. 10석20인·리뷰10개 액션 3,192,375→174,351B(94.5% 감소). 제품 수정·커밋·push·배포·실사용 접근 없음. 6단계 미착수. [최종 보고서](ft-feat-011-final-review.txt).

> **이전 자체 보고(2026-11-28 Claude Code): 독립 검증 결함 FT-BUG-012~015 수정 + 복기 전송 최적화(색인 + 요청 시 상세, 10석·20명 일반 액션 3.24MB → 0.17MB) + 테스트 도구 보완.** Node 22 VM: tsc 0·서버 392·모바일 129. Codex 재검증(Windows Node 24·E2E) 대기. 추가 로컬 커밋 1개, push·배포·DB 변경 없음, SQL 불변. [결정](decisions.md#2026-11-28--ft-feat-011-독립-검증-후-보완)·[검증](testing.md#2026-11-28-ft-feat-011-독립-검증-후-보완-자체-검증-claude-code).

> **직전 독립 검증(2026-11-28 Codex): Windows Node24·기존 E2E 통과, P2 FT-BUG-012~015 발견으로 5단계 완료 보류. 제품 수정 없음. [보고서](ft-feat-011-independent-review.txt).**

> **이전 구현 보고: FT-FEAT-011 5단계 구현·자체 검증 완료(Claude Code), Codex 독립 리뷰·Windows Node 24·브라우저 E2E 대기.** 테이블 채팅(게임 세션 동안 메모리), 일반·상대 지정형 이모티콘, 래빗 헌팅(8초 1회 연장, 요청자만), 홀 카드 한 장씩 공개, 복기 개선(북마크 없음), 공통 UI/UX 원칙 문서화. Node 22 VM: tsc 0·서버 377·모바일 126. 단일 로컬 커밋, push·배포·DB 변경 없음, SQL 불변. 상세 [인계](ai/HANDOFF.md)·[검증](testing.md#2026-11-28-ft-feat-011-5단계-자체-검증-claude-code)·[정책](decisions.md#2026-11-28--5단계-ft-feat-011-부가-기능).

> **직전: FT-FEAT-010 최종 보완 완료.** Claude 검토 P1 팟 표시 수정, 공개 시드·양보 최적화·표시 정책 반영. 타입 0/서버357/모바일120/정보25/기존 E2E 전부 및 4,000핸드·20,000평가 비교 PASS. 사용자 승인 단일 커밋(부모3a1fc63), SQL 불변·push/배포 없음. 낮은 CPU의 2초 초과·실기기 등 한계와 이관은 [최신 인계](ai/HANDOFF.md)·[검증](testing.md). 5단계 미착수.

> **직전: FT-FEAT-010 4단계 구현·격리 로컬 검증 완료, 독립 검토 대기·미커밋.** feature/seat-management @ 3a1fc63, 현재 족보·공개 올인 확률·서버 팟 상세·승자 5장·서버 기준 턴 강조. Windows Node 24: 서버 351/351, 모바일 114/114, 신규 정보 E2E 20/20 및 기존 E2E 전부 통과. 상세 [인계](ai/HANDOFF.md)·[검증/성능](testing.md). 실기기·배포 미검증, 5단계 미착수. 기존 SQL 불변, push·배포·DB 변경·실사용 접근 없음.

> **직전: FT-FEAT-007~009 구현 및 격리 자동 검증 완료, 로컬 커밋·미배포.** 3단계 Claude 구현을 Codex가 독립 검토하여 P1 자동 액션 뒤 예약 누락(FT-BUG-009), Windows 좌석 소수 픽셀 겹침(FT-BUG-010)을 수정했다. 예약 지연·중복 요청 차단과 BB/칩 로컬 저장을 보완했다. Windows Node 24: 서버 343/343, 모바일 101/101, 베팅 E2E 30/30, 인원 26/26, 좌석 29/29, 테이블 UX 43/43, 4인 7핸드 통과. 상세와 호환성 제한은 [최신 인계](ai/HANDOFF.md)·[검증 기록](testing.md). 실기기 FT-TEST-013 미완료, 4단계는 별도 지시 대기. push·배포·실사용 데이터 변경 없음.

> **2026-11-27 FT-FEAT-007: 구현·격리 로컬 검증 완료, 미커밋·미배포.** 착석 정원 2~10(기본 6), 물리적 좌석 10, 입장 20 분리 및 기존 6인 저장본 호환. 타입 검사 통과 · 서버 305/305(신규 capacity 28개 포함) · 모바일 74/74(신규 2개 포함) · 최대 인원 E2E 20/20 · 기존 좌석 E2E 29/29 · 기존 4인 E2E 7핸드(결과 순서 16/16) 통과. 실기기는 FT-TEST-013. 전체 11단계 로드맵/확정 정책은 [체크리스트 7B](DEVELOPMENT_CHECKLIST.md#7b-2026-11-27-확정-전체-개발-로드맵)·[결정 기록](decisions.md), 상세 호환성/미검증은 [인계](ai/HANDOFF.md). 출시 날짜 미고정, 2단계는 별도 지시 전 착수 금지.

> 2026-11-23: 작업 항목별 상태·담당·검증 결과는 [공통 개발 체크리스트](DEVELOPMENT_CHECKLIST.md)가 기준이다. 11-18 이후 테스트 환경 구축·Preview E2E 결과는 아직 이 요약표에 반영되지 않았다(체크리스트 `FT-OPS-007`, 상세는 [AI 인계](ai/HANDOFF.md)).

> **2026-11-25 좌석 관리 브랜치(`feature/seat-management`, 미커밋·미배포)**: 6좌석 선택·방장 승인, 연결 끊김 시 좌석 3분·방 참여 5분 보존(다른 기기 복구 포함), 연결 끊김 2초 유예 후 자동 체크/폴드, 좌석 해제 후 칩 보존·일어서기, 리바이 C안(1회 최대 기본값 = 시작 칩, 방 설정에서 변경, 횟수 제한 없음, 방장 본인은 승인 없이 지급, 핸드 참여 중 지급은 핸드 종료 후), 다음 핸드부터 참여, 좌석 진단 로그·칩 총합 감사 — **구현 완료·자동 검증 통과, 실기기·테스트 배포 미검증**. 상태 기준은 [체크리스트](DEVELOPMENT_CHECKLIST.md) 7A절, 설계는 [좌석 관리](seat-management.md), 실사용 테스트는 [좌석 실사용 체크리스트](seat-playtest-checklist.md).

## 기준점

- 공식 개발 작업본은 Desktop의 `boardgame` 저장소다. Codex에서 공식 저장소 루트를 열고 실제 브랜치와 상태를 확인한다.
- 구현 기준은 `codex/consolidate-friends-table`의 `353723e`. 이 커밋에 Web/PWA 및 P0–P2가 포함되어 있다.
- 단계: 웹/PWA 우선 비공개 베타 개발. Android/iOS 유지, 최대 6인 무료 가상 칩. 방에는 인증과 초대 코드가 필요하다.

## 상태 구분

| 범위 | 구현 | 자동 검증 근거 | 실기기 | 스테이징 / 운영 |
| --- | --- | --- | --- | --- |
| 방 생성·참가·복귀·홀덤·친구·본인-친구 전적 | 코드 존재 | 기존 기능/단계 보고서 | 현 작업 트리 기준 미확인 | 기능별 배포 SHA 미확인 |
| P0 템포·오디오·히스토리 | 통합 커밋에 포함 | P0 보고: TS, 서버 175/175, 모바일 47/47, 오디오/카드 재검증 21/21 | 미완료 | 배포 확인 없음 |
| P1 입력·키보드 레이아웃 | 통합 커밋에 포함 | P1 보고: TS, 서버 175/175, 모바일 50/50, 웹 export, Playwright Chrome 통과 | 미완료 | 배포 확인 없음 |
| P2 RPC 최종 보안 검증 | 로컬 PASS, 운영 RPC 설치·ACL 사용자 확인 | [11/18 재검증](p2-rpc-verification-2026-11-18.md): TS, 서버 178/178, 모바일 50/50, 웹 빌드, P1/P2 Chrome PASS | 운영 JWT E2E 미검증 | RPC 설치 사용자 보고 / 서버·웹 새 배포 미실행 |
| P2 설정·카드·친구끼리 전적 | 통합 커밋에 포함, RPC 설치 사용자 보고 | [P2 보고서](p2-ui-friend-comparison-report.md): TS, 서버 176, 모바일 50, 웹/native export, Chrome 6 viewport | 미검증 | 미배포 |

현재 P0/P1 보고서 모두 웹 export 성공을 명시한다. 이전 문서 정비의 P0 미명시 설명을 바로잡았다. P2에서도 별도 웹 export를 통과했다. Chrome fixture의 IME/Enter/Backspace, 100ms WebSocket 갱신 중 포커스, 가로·세로 키보드 시뮬레이션은 운영 로그인 E2E나 OS IME/실기기 검증이 아니다.

### 통합 검증의 범위

통합 작업 당시 격리 복제본에서 TypeScript, 서버 178/178, 모바일 50/50, Web·Android·iOS 번들, P1/P2 Chrome이 통과했다. 기존 설치 의존성을 사용했다. 문서 정비 중 이 제품 검증을 재실행하지 않았다. Desktop에서 새 설치 및 직접 실행, 실기기 및 운영 인증 검증은 남아 있다. 현재 npm 권고는 [npm 보안 감사](security/npm-audit.md)에 있다.

## 2026-11-18 멀티플레이 안정성 재검증

HEAD 1b09bd1 (codex/consolidate-friends-table), 시작 clean. [상세 조사 및 회차별 기록](multiplayer-stability-investigation.md).

- 기존 4001 교체 테스트: 수정 전 격리 16/20, 전체 4/5회 통과. CLOSING을 heartbeat가 먼저 처리하면서 close 4001이 stale로 무시되고 좌석을 되찾는 클라이언트 경쟁 상태를 확인·수정했다. timeout 증가나 서버 권한 완화 없음.
- 최종 수정 후 격리 20/20, 전체 183/183 × 5회 PASS. 첫 수정 단계까지 합하면 수정 후 격리 40/40, 전체 10/10회 PASS. 신규 결정적 회귀 5개 포함.
- TypeScript, 모바일 50/50, Web/PWA 정적 검사, Android/iOS 번들, P1/P2 Chrome PASS. 실제 로그인/실기기/원격 배포는 미실행.
- build:pages는 실제 설정 미주입 시 4개 guard 오류 재현. 가짜 공개 fixture로만 22파일 빌드 PASS. 실제 배포용 환경 일치 확인과 재빌드 필요. npm audit는 전체 43(high 37/moderate 6), 서버 0; 업데이트 없음.
- 후속 사용자 승인 검토: 추가 제품 결함 없음. 정상 종료·OPEN foreground 회귀 5개 보강 후 관련 43/43, 전체 서버 188/188, 모바일 50/50, TypeScript 및 diff 검사 PASS. 이 안정성 수정과 문서를 단일 로컬 커밋에 포함한다. push/merge/배포/DB/운영 설정 변경 없음. 현재 배포 상태는 아래 기존 보고와 구분한다.

## 구현과 잔여 위험

- P0: 홀카드 360→240ms, 보드 540→360ms (모션 1.5배속). 공개/사운드 시작 동기화, 홀카드 피치 보정, 셔플 fade. 서버 nextHandAt 기준 10→5초 및 재접속 기한 유지. 오른쪽 히스토리 패널에 핸드·액션·공개 카드·사이드 팟·복수 승자·칩 변동 표시.
- 한계: 최근 10핸드·핸드당 최대 150이벤트. 전체 핸드 영구 보관은 미구현이며 SQLite 누적 전적과는 별개다. 서버 재시작 시 nextHandAt 자체는 checkpoint에 저장되지 않는다.
- P1: 웹 입력 원문/제출 검증/Enter, 프로필 재조회 중 입력 유지, revision 갱신 중 레이즈 편집 유지, RN Web IME 처리 유지. table/input viewport 분리, 모달 이동·스크롤, 키보드 닫힘 복원.
- 잔여 위험: 실제 Safari 주소창/키보드/회전/포커스 스크롤, 네이티브 입력 회귀, 오디오 클릭음·피치·시청각 동기화 미검증. 코드 수정과 사용자 기기에서의 해결 확인은 별개다.

## 우선순위

1. P0/P1 iPhone Safari·홈 화면 PWA, Android Chrome, Android/iOS 네이티브 입력·오디오 실기기 검증. PC 실제 한글 IME도 확인. [실기기 목록](web-device-checklist.md), [P1 세부 목록](p1-input-layout-report.md) 사용.
2. [npm 권고](security/npm-audit.md)를 분류하고 호환 수정안을 검증한다.
3. P2 설정 버튼·카드 무늬 로컬 개선 완료. 6인/가로/세로 브라우저 검증 완료, 실기기 확인 필요.
4. P2 친구끼리 전적 UI·API·세 관계 권한 SQL 초안 구현 및 로컬 테스트 완료. 2026-11-18 운영 RPC 설치와 ACL 확인을 사용자가 보고함. 실제 JWT E2E 및 설치된 정의 대조, 별도 서버/웹 배포 검토가 남음. [상세](p2-ui-friend-comparison-report.md).
5. 전체 핸드 보관: 보존 기간·용량·권한·페이지 조회 설계 후 별도 구현. 전체 영구 기록 확장은 P2 범위 밖.

## 배포 준비 — 기존 Railway·Supabase 재사용

2026-11-22 갱신: 테스트는 재사용 Preview/Staging 환경(별도 Railway 프로젝트·Supabase·SQLite 볼륨 + Pages Preview 별칭)으로 하고 Production은 기존 환경을 재사용한다. 절차는 [반복 배포 절차](deployment-workflow.md), **구축 진행 상태는 [AI 인계](ai/HANDOFF.md)**(2026-11-22 기준 구축 미완료). Production 절차: [기존 서버 재사용 배포 계획](web-existing-server-runbook.md). 이전 기록: 별도 Staging 서버·Supabase·배포 브랜치 계획은 2026-11-18 사용자 결정으로 철회됐다([철회 안내](web-staging-runbook.md), 당시 [분리 계획](staging-environment-plan.md)). 재사용 계획에 대한 로컬 검증은 미실행이며, 원격 push·배포·환경/DB 변경은 없다.

이전 기록(29085e1 기준, 철회된 Staging 실행 계획 — 내용은 50ea5cd의 web-staging-runbook.md): Cloudflare Pages + Railway 단일 Node/SQLite + Supabase 설정과 승인 후 명령 정리. 4001 안정성 수정은 29085e1에 커밋됨. 이번에는 게임 코드 변경 없이 deploy/web-staging CI 범위 및 fixture build:pages, Docker QA/번들 제외를 보완했다. 사용자 승인으로 Staging 준비 변경을 단일 로컬 커밋에 포함한다. 007의 조건부 재실행 안전성과 별도 Supabase 초기 설정 체크리스트도 실행 계획에 반영했다.
타입 검사·서버 188/188·모바일 50/50·fixture Pages 22파일·YAML 검사 PASS. Docker/클라우드 CLI 부재로 컨테이너 및 실제 배포 미실행. 대상 환경/Volume/Supabase/실제 JWT와 배포 SHA는 관리자 확인 필요. 원격 push·배포·환경/DB 변경 없음.

## 배포 (로컬 구현과 독립)

| 환경 | 근거 | 판단 |
| --- | --- | --- |
| [웹 스테이징](https://friends-table-staging.pages.dev) | 사용자 제공 URL | 존재 보고. 현재 응답·SHA·포함 기능은 이번에 미확인 |
| [게임 서버](https://boardgameserver-production.up.railway.app) | 사용자 URL, 6단계 이력의 사용자 확인 SHA 9e741b2 | 현재 런타임 SHA 미확인. P0/P1 배포 완료로 표시 불가 |
| 운영 웹 | 확인 자료 없음 | 운영 릴리스 여부 미확인 |
| Supabase | 11/18 사용자 확인: can_compare_friend_stats 설치, anon/service_role EXECUTE false·authenticated true | RPC 정의/의존 함수·실제 JWT 요청은 독립 검증하지 않음 |

6단계의 배포 승인 대기/deploy/web-staging 브랜치는 당시 기록이다. 현재 스테이징 URL 보고를 부정하지 않으며 URL만으로 최신 코드 배포를 증명하지도 않는다. Railway main 자동 배포 enabled는 당시 사용자 확인값으로 현재 설정은 재확인 필요. main push/병합을 피하고 승인 전 배포/DB 변경을 하지 않는다. [배포 절차](web-deployment.md), [6단계 이력](web-phase6-deployment-readiness.md) 참조.
