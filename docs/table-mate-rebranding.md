# 6-1단계 Table Mate 리브랜딩

2026-11-29 KST · Codex · FT-BRAND-001 · IMPLEMENTED(로컬 검증 완료).
작업본: C:/Users/jwseo/Desktop/boardgame · feature/seat-management · 시작 HEAD 7dbe96f.
커밋 제목: chore: rebrand user-facing service as Table Mate. 부모 7dbe96f, 실제 커밋 SHA는 git log -1로 확인한다. push·merge·reset·rebase·배포·인프라/DB 변경 없음.

## 사전 점검

- 지정 브랜치 일치, origin 추적 ref 대비 시작 +11. 1~4단계 구현/자동 검증 기록과 5단계 9da134b 사용자 최종 검증·7dbe96f 완료 문서 확인. 기존 실기기·장시간 검증 이월은 유지.
- 시작 시 미커밋 추적 파일 없음. 유일한 미추적 supabase/migrations/007_friend_stats_permission.sql은 변경/스테이징하지 않음. SHA-256: 89CCBA7A1054846E1689020E39045B91736B9996C9CE96BAC1B5695A06F63C49.
- 전체 저장소에서 Friends Table/FriendsTable/friends-table/friends_table/friendsTable/프렌즈 테이블/프렌즈테이블을 대소문자 무시 검색. 대문자 화면 헤더도 포함. 아래처럼 표시명·내부 식별자·과거 기록으로 분류했으며 일괄 치환하지 않음.

## 변경 파일과 내용

| 파일(저장소 기준) | 내용 |
| --- | --- |
| apps/mobile/src/brand.ts | 영문명 Table Mate, 한글명 테이블 메이트, 슬로건 PLAY · LEARN · IMPROVE 공통 상수 |
| apps/mobile/src/screens/{HomeScreen,AccountScreen,LobbyScreen}.tsx | 홈·로그인/프로필·대기실 헤더 및 기존 홈 hero 슬로건, 기존 레이아웃 유지 |
| apps/mobile/src/screens/FriendsScreen.tsx | 친구 코드 공유 문구 |
| apps/mobile/src/services/shareInvite.ts, shareInvite.web.ts | 네이티브/웹 방 초대 공유 문구, URL 생성 그대로 |
| apps/mobile/src/components/RoomRecords.tsx | 방 결과 공유 문구 |
| apps/mobile/app.config.ts, app.json | Expo 표시명; 동적 설정도 실제 공통 이름 적용 |
| apps/mobile/public/index.html, 404.html | title·application-name·Apple 표시명·noscript·404 홈 링크. description에 한글명/슬로건 |
| apps/mobile/public/manifest.webmanifest | name/short_name만 변경 |
| apps/mobile/test/FriendsScreen.test.cjs | 하네스가 실제 brand.ts를 컴파일해 읽도록 1줄 추가 |
| scripts/open-android.ps1 | 앱 미설치 개발자 안내문 표시명만 변경 |
| AGENTS.md, docs/decisions.md | 신규 공식명과 호환성 보존 정책 |
| README.md | 현재 소개에 신규 이름·슬로건·향후 확장 방향. 미래 기능을 구현 완료로 표현하지 않음 |
| docs/DEVELOPMENT_CHECKLIST.md, PROJECT_STATUS.md, ai/HANDOFF.md, testing.md | 6-1단계 상태·검증·인계 |
| docs/web-device-checklist.md | 설치 이름의 기대값 변경, 기존 미검증 상태 유지 |
| docs/table-mate-rebranding.md | 본 변경·분류·후속·검증 보고서 |

설정/알림의 나머지 텍스트 및 서버 사용자 메시지에는 교체할 기존 브랜드명이 없었다. 슬로건을 위한 UI 영역을 새로 추가하지 않았다. 정적 HTML/JSON은 상수를 실행할 수 없으므로 직접 명시하고 실제 export 결과와 Expo 해석 결과를 대조했다.

## 의도적으로 보존한 식별자와 기록

- GitHub jaewon31/boardgame, npm boardgame/@boardgame/*, Android/iOS com.jaewon31.boardgame, Expo slug error418 및 fallback friends-table, EAS projectId/owner.
- friendstable:// 및 exp(s):// 초대 해석·생성, /join/{code}, 기존 8자리 방 코드·12자리 친구 코드.
- PWA id/scope/start_url 모두 /, 아이콘 경로·색상·display 및 기존 URL.
- friends-table-account-id, friends-table.auth.v1., friends-table.settings.v1., friends-table.session.v1, friends-table.diagnostics.game-timing, __friendsTableGameTiming. 인증 세션/설정/방 복귀 저장소를 마이그레이션하거나 초기화하지 않음.
- __friendsTableE2E, 테스트 도메인 play.friendstable.com/game.friendstable.com, FRIENDS_PROJECT_ROOT 등 테스트 환경 이름. Android 플러그인의 기존 주석 marker도 멱등 처리 식별자이므로 유지.
- Cloudflare friends-table-staging와 운영/Preview URL, Railway Friends Table/friends-table-mp-test 및 서버 URL, Supabase 프로젝트·스키마, 환경변수 이름·API/WS 프로토콜·SQLite·게임 로직.
- 과거 보고서 제목/본문·브랜치 이름·배포 리소스 이름·기존 검증 화면 캡처의 Friends Table 표기는 당시 사실로 보존. 현재 정책의 과거 결정 문단도 재작성하지 않음.

## 외부 콘솔 후속 목록 (현재 값 미조회·미변경)

| 위치 | 별도 검토할 사용자 표시 항목 | 유지할 항목 |
| --- | --- | --- |
| Supabase Auth 및 메일 공급자 | 인증 메일 제목/본문의 브랜드명, 발신자 표시명(설정된 경우) | 프로젝트 ID·DB·인증 정책·리디렉션 URL·메일 주소/도메인 |
| OAuth 공급자(사용 중인 경우) | 동의 화면 앱 표시명·서비스 소개 | client ID·콜백 URL |
| Expo/EAS 관리 화면 | 콘솔 표시명이 앱 설정과 별도로 존재하는 경우 확인 | owner·slug·projectId |
| Google Play / App Store(등록된 경우) | 스토어 이름·소개 텍스트 | applicationId/bundleIdentifier·기존 앱 등록 |

프로젝트/인프라 이름 변경은 요청 범위 밖이며 콘솔 작업 목록의 변경 대상으로 삼지 않는다. 실제 콘솔 설정이 존재하거나 구명칭을 사용한다고 단정하지 않는다.

## 이미지 조사 및 후속 UI/에셋

배포용 PNG 9개를 직접 확인했다. 구 서비스명 글자는 없고 기본 Expo 그래픽이다. 이번에는 모든 이미지 바이트를 유지한다.

| 경로 | 사용처/후속 |
| --- | --- |
| apps/mobile/assets/icon.png | Expo 앱 아이콘, scripts/generate-web-icons.cjs의 웹 아이콘 원본 |
| apps/mobile/assets/android-icon-{foreground,background,monochrome}.png | app.json Android adaptiveIcon |
| apps/mobile/assets/favicon.png | app.json 웹 favicon, export 시 favicon.ico |
| apps/mobile/public/icons/icon-{192,512}.png | PWA manifest 설치 아이콘 |
| apps/mobile/public/icons/apple-touch-icon.png | index.html iOS 홈 화면 아이콘 |
| apps/mobile/assets/splash-icon.png | 추적 소스에서 참조 없음; 후속 스플래시 채택 여부 검토 |

42개 문서 이미지의 시각 검토에서 구 브랜드 글자가 확인된 경로:
- docs/web-phase2-home.jpg — web-phase2-validation.md 홈 검증 근거.
- docs/web-phase4-edge-home-1366.png, web-phase4-home-375.png, web-phase4-home-landscape.png, web-phase4-lobby-375.png, web-phase4-nickname-375.png, web-phase4-profile-short.png — 과거 홈/대기실/계정 화면 검증 캡처. 앱 런타임 참조 없음.
- docs/web-phase6-local-preview.png — web-phase6-deployment-readiness.md의 당시 로컬 Preview 근거.
- docs/assets/p2/before-375-settings.png, after-375-settings.png — p2-ui-friend-comparison-report.md의 설정 변경 전후 근거.

위 캡처는 역사적 증거로 보존한다. 새 소개 자료가 필요하면 최종 UI 단계에서 새 캡처를 만든다. Table Mate 로고·앱/PWA 아이콘·테이블·기타 그래픽·디자인 시스템(FT-UI-002·009)과 기존 작은 화면 문제(FT-UI-008)는 후속 작업이며 이번에 구현하지 않았다.

## 검증 결과

환경: 실제 저장소, Windows Node v24.19.0, Chrome 157.0.8103.80. 외부 인증/게임 서버 대신 기존 로컬 격리 E2E 사용.

| 명령/검사 | 결과 |
| --- | --- |
| npm.cmd run typecheck | shared/server/mobile 오류 0 |
| npm.cmd test | 서버 416/416 PASS |
| npm.cmd run test --workspace=@boardgame/mobile | 131/131 PASS |
| EXPO_NO_DOTENV=1; npm.cmd run export:web --workspace=@boardgame/mobile | PASS, apps/mobile/dist 생성; 실제 환경파일 주입 없음 |
| node scripts/check-web-release.cjs apps/mobile/dist | PASS |
| require('./scripts/build-pages.cjs').checkPages('apps/mobile/dist') | PASS, 정적 파일 22개; 배포 없음 |
| node scripts/test-input-browser.cjs | PASS, 홈/계정/친구·입력/IME·가로/세로 키보드 모사 |
| node scripts/test-seat-e2e.cjs | 29/29 PASS, 입장/좌석·재접속·다른 기기 복원 |
| node scripts/test-table-ux-e2e.cjs | 43/43 PASS |
| node scripts/test-game-e2e.cjs | PASS, 4인 연속 7핸드, 결과 순서 16/16 |
| node scripts/test-social-e2e.cjs | 42/42 PASS |
| node scripts/test-review-focus-browser.cjs | 12/12 PASS |
| node scripts/test-betting-e2e.cjs | 30/30 PASS |
| node scripts/test-capacity-e2e.cjs | 26/26 PASS |
| node scripts/test-information-e2e.cjs | 25/25 PASS |
| 일회성 tm-browser.cjs | 실제 Expo 해석 name/slug/scheme/native ID 확인, 빌드 manifest 이름/정체성 확인, Chrome title/meta/404, 실제 홈/계정 fixture 390px Table Mate 렌더 및 캡처, 높이 1100px 홈의 공식 슬로건 PASS |
| git diff --check 및 보호 파일 diff 검사 | PASS; 서버·shared·lockfile·저장소 어댑터·invite.ts·이미지·SQL 변경 없음 |

모바일 최초 실행은 126 통과/5 실패: FriendsScreen 하네스가 새 ../brand import를 허용하지 않았다. 실제 상수 모듈 로딩 1줄을 추가해 기존 assertion 변경 없이 131개 모두 통과. 일회성 슬로건 브라우저 점검은 처음에 fixture 루트 높이가 콘텐츠 높이로 축소돼 숨김 조건(780px)에 걸려 timeout. 실제 public/index.html과 같은 루트 높이 CSS를 fixture에 적용한 뒤 통과했다(제품 레이아웃 변경 없음). 최종 로컬 검증에서 새 제품 결함 발견 없음. 기존 README의 6인/옛 카드 공개 설명 등은 과거 구현 기준인 부분이 남아 있으나 브랜드 변경 범위 밖이므로 기능 문구 전면 정리는 하지 않았다(최신 기능은 PROJECT_STATUS/체크리스트 참고).

로그: C:/Users/jwseo/Documents/ChatGPT/앱/tm-{types,server,mobile,web,browser-final}.log 및 tm-test-*.log. E2E 상세/캡처는 저장소 .qa-web/{input-browser,seat-e2e,table-ux-e2e,game-e2e,social-e2e,review-focus,betting-e2e,capacity-e2e,information-e2e}/. 생성물·로그는 커밋 제외.

### 검증 범위와 미실행 이유

- 로그인/기존 계정 복원: 기존 단위 테스트에서 실제 Supabase SDK + 격리 응답으로 익명 로그인·저장 세션 복원·refresh·logout·identity guard 검증 통과. 실제 원격 계정/인증 메일 검증은 계정·세션/운영환경 변경 없이 로컬 검증하는 이번 범위에 따라 미실행.
- 방 생성·입장·게임·재접속·저장 데이터: 로컬 실제 WebSocket/서버·브라우저 E2E 및 기존 저장소/SQLite 복원 단위 테스트 통과. 기존 실제 사용자 SQLite/세션 데이터를 열거나 수정하지 않았으므로 실데이터 대상 복원은 미검증.
- 초대: 기존 parser/생성/공유 회귀와 URL 관련 단위 테스트 통과. HTTPS에서 OS 공유 시트→앱/설치 PWA 전환은 기기와 실제 배포가 필요해 미검증.
- PWA: 빌드 manifest/브라우저 title/metadata 검증 완료. 기존 설치의 표시명 갱신/홈 화면 이름은 브라우저별 설치 업데이트 확인이 필요하고 배포하지 않았으므로 미검증. native APK/IPA 빌드·Android/iOS 설치 표시명·실기기 미검증.
- Playwright의 계정 화면은 fixture이며 원격 로그인 성공의 근거로 사용하지 않는다. 슬로건/상수 추가가 GTO/오마하 기능 구현을 의미하지 않는다.
