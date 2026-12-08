# 7-1 후속 정리 검증 자료 보존본 (2026-12-08)

7-1 후속 CI·테스트 환경 정비(FT-BUG-017 · FT-BUG-028 · FT-OPS-013 · FT-TEST-013 · 검증 도구 편입)와 Codex 발견 사항 F71-01~03 보완의 독립 검증 근거. 결과 요약과 명령은 [testing.md](../../testing.md#테스트-단계-2026-12-08-7-1-후속-정리), 상태는 [체크리스트](../../DEVELOPMENT_CHECKLIST.md).

- 개인정보 처리: 로컬 경로의 Windows 사용자 이름을 `<user>`로 바꾸고 줄 끝을 LF로 맞췄다. 그 밖에는 원문 그대로다. 비밀키·토큰·운영 데이터·임시 DB·대용량 로그는 넣지 않았다(실행 로그 원본은 각 검증 사본에만 있음).
- 여기 스크립트는 기록·재현용이다. 제품 회귀 검사(`npm test`)나 정식 심층 검사(`apps/server/test/deep/`)에 넣지 않는다. 격리 사본에서 실행하도록 만든 것이라 경로 일부는 그 사본 기준이다.

| 경로 | 내용 |
| --- | --- |
| `codex/followup/REPORT.txt` | Codex 7-1 후속 1차 독립 검증: FT-BUG-017 PASS, FT-BUG-028·검사기 편입 CONDITIONAL, FT-TEST-013 문서 FAIL, 발견 F71-01~03 |
| `codex/followup/heartbeat-mutation.mjs`, `leak-mutation.mjs`, `run-mutations.mjs`, `mutations.json` | 결함 주입 로더(제품 파일 무수정, `registerHooks`)와 실행기·결과: 비공개 카드 유출 5종, pong 수락·거부, 소켓 close 누락 |
| `codex/final/REPORT.txt` | F71-01~03 최종 집중 재검증 PASS |
| `codex/final/close-watch.test.mjs` | `closeWatch` 헬퍼 독립 검사(먼저 닫힘·대기 중 닫힘·4초 제한 실패의 타이머·리스너 정리) |
| `codex/final/omit-result.mjs`, `claude-omit-result.mjs`, `resource-audit.mjs` | 재시작 검사 실패 경로 주입과 자식 프로세스·타이머·임시 폴더 감사 |
| `codex/*/verification-summary.json`, `codex/final/expectations-unchanged.txt` | 실행 요약, 재시작 검사 기대값 불변 비교 |
| `claude/never-mut.mjs` | 결과 미반영 주입(재시작 검사 제한 시간 초과 경로 확인용) |
| `claude/active-handles.mjs` | 종료 시 남은 핸들 출력(`--import`로 사용, 남은 소켓·타이머 확인) |
