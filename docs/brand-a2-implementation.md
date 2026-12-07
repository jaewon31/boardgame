# 6-6 FT-UI-034 — 승인된 A2 브랜드 제품 적용

2026-12-06 구현·검증 / 2026-12-07 최종 승인 · Codex · feature/seat-management · 부모 db96f54.

2026-12-07 사용자 최종 승인: A2 디자인과 실제 화면 적용을 확정하고 6단계 전체 디자인 작업을 완료 처리했다. FT-UI-034 VERIFIED(승인·로컬 검증 범위). 설치형 PWA 아이콘 갱신 및 네이티브 실기기 검증은 FT-TEST-013에 미실행 상태로 유지한다. 서버·DB·인증·라우팅 정책 변경 없음.

## 적용 결과

- 승인된 A2 SVG 14개, PNG 17개, ICO, OFL을 assets/brand에 그대로 등록했다. 33개 원본 총 **535,618 bytes**. approved-a2.json SHA-256과 일치한다. 카드·테이블·비율·색상·Bold 워드마크 변경 없음. 16px는 승인된 A2 광학 보정본이다.
- 공통 BrandLogo는 design/assets.ts의 고해상도 PNG를 contain으로 그린다. 홈은 승인된 header 조합 최대190×40, 320px에서는130×40. 계정 진입240×56, 프로필 닫기 버튼 옆은190×44. 이미지의 비율은 유지된다. 960px 원본으로 최대 표시폭240px의 4배 해상도를 제공한다.
- HomeScreen·AccountScreen의 기존 BRAND_NAME 텍스트를 교체하여 브랜드 이름 중복을 없앴다. 계정 준비 화면에도 동일 로고가 표시된다. 폰트 대기 화면의 null을 BrandLoading으로 바꾸고 웹 HTML 첫 화면에도 A2 스플래시를 넣었다.
- 앱1024, PWA192/512, Apple180, Maskable512, Android 전경/배경/단색, ICO16/32 및 PNG16/32 연결. 웹 배포용 8개 파일은 generate-web-icons.cjs가 승인 원본을 바이트 단위로 복사한다.
- manifest, index.html, useWebLayout.web.ts, native root/adaptive/splash, 404 화면의 배경을 D안 #151719로 통일했다. 웹 안전 영역 padding과 viewport 동작은 유지했다.
- 기존 PWA id/start_url/scope='/', 앱 scheme friendstable, Android package/iOS bundleIdentifier, slug·EAS 식별자, 인증·초대 라우팅 및 _redirects/_headers 유지.
- expo-splash-screen 58.0.15(~58.0.12), expo-system-ui 58 계열을 Expo bundledNativeModules 호환 범위로 추가했다. native root 배경을 실제 적용하고 폰트 준비까지 네이티브 스플래시를 유지한 뒤 해제한다. 패키지 설치는 ignore-scripts, audit/fix 없음.

## 네이티브 스플래시

플러그인 기본/iOS imageWidth240, Android172, contain. A2 파일 자체는 동일하다. 고정 dark 앱에서 불필요한 dark 이미지 분기를 없앴으며 Expo 메모리 introspection 최종 경고 없음. iOS launch storyboard=SplashScreen 확인.

Android12+의 288dp 캔버스/192dp 안전 원은 [Android 공식 규격](https://developer.android.com/develop/ui/views/launch/splash-screen#dimensions)을 따른다. 설치된 Expo 플러그인으로 별도 검토 폴더에 mdpi~xxxhdpi 5개 밀도 PNG를 생성하고 alpha 픽셀 검사: 모두 원 밖0. 180dp 시도에서 경계 밖1픽셀이 있어172dp로 여백을 확보했다. **원래 android/ios 생성 폴더는 수정하지 않았다.** 실제 네이티브 빌드 전 승인된 app config로 prebuild를 갱신해야 하며 실기기 검증과 별개다. [플러그인 문서](https://docs.expo.dev/versions/v58.0.0/sdk/splash-screen/).

## 스크린샷

![실제 제품 화면](design/brand-a2/overview.png)

App.tsx 실제 제품 렌더링이며 이전 시안의 DOM 이미지 교체를 사용하지 않았다. 로컬 가짜 인증과 메모리 서버만 사용하고 외부 통신은 차단했다. startup은 실제 Expo export HTML을 JS 실행 전에 캡처(3x)한 것이다. 네이티브 실기기 캡처는 아니다.

| 폭 | 홈 | 계정 진입 | 프로필 | 계정 준비 | 웹 초기 화면 |
| --- | --- | --- | --- | --- | --- |
| 320 | [이미지](design/brand-a2/home-320.png) | [이미지](design/brand-a2/account-320.png) | [이미지](design/brand-a2/profile-320.png) | [이미지](design/brand-a2/loading-320.png) | [이미지](design/brand-a2/startup-320.png) |
| 360 | [이미지](design/brand-a2/home-360.png) | [이미지](design/brand-a2/account-360.png) | [이미지](design/brand-a2/profile-360.png) | [이미지](design/brand-a2/loading-360.png) | [이미지](design/brand-a2/startup-360.png) |
| 390 | [이미지](design/brand-a2/home-390.png) | [이미지](design/brand-a2/account-390.png) | [이미지](design/brand-a2/profile-390.png) | [이미지](design/brand-a2/loading-390.png) | [이미지](design/brand-a2/startup-390.png) |
| 430 | [이미지](design/brand-a2/home-430.png) | [이미지](design/brand-a2/account-430.png) | [이미지](design/brand-a2/profile-430.png) | [이미지](design/brand-a2/loading-430.png) | [이미지](design/brand-a2/startup-430.png) |
| 768 | [이미지](design/brand-a2/home-768.png) | [이미지](design/brand-a2/account-768.png) | [이미지](design/brand-a2/profile-768.png) | [이미지](design/brand-a2/loading-768.png) | [이미지](design/brand-a2/startup-768.png) |
| 1440 | [이미지](design/brand-a2/home-1440.png) | [이미지](design/brand-a2/account-1440.png) | [이미지](design/brand-a2/profile-1440.png) | [이미지](design/brand-a2/loading-1440.png) | [이미지](design/brand-a2/startup-1440.png) |

24개 앱 화면: 로고1개, 원본 이미지 로드, 가로 넘침0, 헤더 버튼 겹침0, 브라우저 오류0. 추가 웹 초기 화면6개도 로고 로드·차콜·가로 넘침 검사 통과. 로그에 자연 크기·표시 경계·버튼 간격을 기록했다. 실기기 시력/스크린리더·런처 품질 보증으로 확대 해석하지 않는다.

## 검증 결과

| 검사 | 결과 |
| --- | --- |
| TypeScript: npm run typecheck | mobile/server/shared 통과 |
| 모바일: npm run test --workspace=@boardgame/mobile | 186/186 (기존183 + 브랜드 보존3) |
| node scripts/test-design-system.cjs | 48/48 |
| node scripts/test-matte-sweep.cjs | 85/85 |
| Expo export web + checkPages | 39 정적 파일 통과, 배포 없음 |
| A2 hash / public mirror / PWA id·scope·start_url | 33개 원본·8개 public 출력 일치 |
| Maskable / Android adaptive | 안전 원 밖0 |
| native config introspection | Android/iOS 모두 통과, 실제 네이티브 빌드 아님 |
| Android splash 플러그인 밀도 출력 | 5/5 안전 원 통과 |
| 기존 미추적 .agents/·SQL | 시작 SHA-256과 동일 |

웹 빌드는 실제 release build pipeline의 pagesEnvironment 검증과 Expo CLI, checkPages를 사용하되 출력만 저장소 외부 ft-ui-034-product/web-dist로 분리했다. 기존 dist 폴더를 덮어쓰지 않기 위해서다. EXPO_NO_DOTENV=1/EXPO_OFFLINE=1 및 가짜 example.com·Supabase fixture 설정으로 컴파일했으며 이 빌드 산출물은 배포용이 아니다. 운영 서버 접속 없음. node build.cjs (검토 폴더), 표준 제품 빌드 명령은 npm run build:pages다.

초기 실패/보완: 디자인 검사에 새 PNG 등록용 loader가 없어 .png dataurl 지원을 추가했다(검증 항목 삭제 없음). 무광 검사 첫 시도는 sandbox가 workspace 패키지 링크 접근을 막아 권한 범위를 맞춰 재실행했다. 정적 HTTP 검사의 Windows 경로 구분자 오류는 검사 코드에서 수정했다. 최초 native 설정 경고는 expo-system-ui 추가 및 고정 dark 중복 분기 제거로 해결했다. 실패 로그는 로컬 검토 폴더에 보존했다.

UI/UX Pro Max를 직접 확인하고 image dimensions accessibility 검색을 실행했다. 이미지 크기 예약, contain, 가변 폭, 접근성 이름을 반영했다. 승인 D안과 A2가 스킬 일반 권고보다 우선하며 UI용 글꼴/색을 바꾸지 않았다.

## 기존 참조와 중복

기존 Expo 기본 icon.png/favicon.png/splash-icon.png/android-icon-* 6개는 제품 참조를 A2로 이동한 뒤 삭제했다. 생성 스크립트도 A2 복사 방식으로 교체했으므로 재실행으로 옛 아이콘이 돌아오지 않는다. 제품 src/config/public에서 옛 파일 경로·#101C18·#E6F4FE 잔존0. 과거 테스트 fixture·역사 문서는 이번 적용 대상에서 제외했다.

assets/brand는 정본, public은 웹 배포용 미러로 의도된 복제다. 이전 제안 폴더는 저장소 밖에 보존했다. 홈 슈트/슬로건은 브랜드 이름과 기능이 다르고 기존 승인 UI이므로 유지했다. 인게임 로고 추가 없음. 기존 입력·버튼·메뉴 경로 삭제 없음.

## 라이선스

Libre Baskerville Bold700 윤곽선을 사용한 승인 A2. [OFL](../apps/mobile/assets/brand/OFL.txt), [제작자 원본](https://github.com/impallari/Libre-Baskerville/tree/master/fonts/ttf), 출처와 사용법은 [에셋 안내](../apps/mobile/assets/brand/README.md)에 기록했다. Bold는 벡터 윤곽선으로 포함되어 별도 런타임 글꼴 로드가 없다. 기존 Regular UI 서체/라이선스는 유지했다.

## FT-TEST-013 — 미실행

설치형 PWA 신규 설치 및 기존 아이콘 업데이트/캐시 갱신, Apple Touch Icon, 실제 Safari/Chrome 탭 파비콘, Android/iOS 네이티브 빌드·설치·업데이트·런처 마스크·themed icon·OS 스플래시·저사양 시작 전환·상태바/안전 영역은 실기기에서 미검증이다. 체크리스트 FT-TEST-013에 기록했다. Expo Go나 이번 PNG 출력 검사를 네이티브 릴리스 검증으로 간주하지 않는다.

## 파일별 용량

승인 원본 합계 535,618 bytes; README·manifest 및 웹 미러 제외.

| 에셋 | bytes |
| --- | ---: |
| [android-adaptive-background.png](../apps/mobile/assets/brand/android-adaptive-background.png) | 25,483 |
| [android-adaptive-background.svg](../apps/mobile/assets/brand/android-adaptive-background.svg) | 233 |
| [android-adaptive-foreground.png](../apps/mobile/assets/brand/android-adaptive-foreground.png) | 40,621 |
| [android-adaptive-foreground.svg](../apps/mobile/assets/brand/android-adaptive-foreground.svg) | 1,108 |
| [android-adaptive-monochrome.png](../apps/mobile/assets/brand/android-adaptive-monochrome.png) | 26,011 |
| [android-adaptive-monochrome.svg](../apps/mobile/assets/brand/android-adaptive-monochrome.svg) | 1,234 |
| [app-icon.svg](../apps/mobile/assets/brand/app-icon.svg) | 1,156 |
| [favicon-16.png](../apps/mobile/assets/brand/favicon-16.png) | 666 |
| [favicon-16.svg](../apps/mobile/assets/brand/favicon-16.svg) | 805 |
| [favicon-32.png](../apps/mobile/assets/brand/favicon-32.png) | 1,337 |
| [favicon.ico](../apps/mobile/assets/brand/favicon.ico) | 2,041 |
| [favicon.svg](../apps/mobile/assets/brand/favicon.svg) | 1,144 |
| [icon-1024.png](../apps/mobile/assets/brand/icon-1024.png) | 64,901 |
| [icon-180.png](../apps/mobile/assets/brand/icon-180.png) | 7,139 |
| [icon-192.png](../apps/mobile/assets/brand/icon-192.png) | 7,684 |
| [icon-512.png](../apps/mobile/assets/brand/icon-512.png) | 25,068 |
| [logo-header.png](../apps/mobile/assets/brand/logo-header.png) | 23,647 |
| [logo-header.svg](../apps/mobile/assets/brand/logo-header.svg) | 10,897 |
| [logo-horizontal.png](../apps/mobile/assets/brand/logo-horizontal.png) | 25,406 |
| [logo-horizontal.svg](../apps/mobile/assets/brand/logo-horizontal.svg) | 10,896 |
| [logo-stacked.png](../apps/mobile/assets/brand/logo-stacked.png) | 32,453 |
| [logo-stacked.svg](../apps/mobile/assets/brand/logo-stacked.svg) | 10,886 |
| [maskable-512.png](../apps/mobile/assets/brand/maskable-512.png) | 24,898 |
| [maskable-512.svg](../apps/mobile/assets/brand/maskable-512.svg) | 1,153 |
| [OFL.txt](../apps/mobile/assets/brand/OFL.txt) | 4,601 |
| [splash-1080x1920.png](../apps/mobile/assets/brand/splash-1080x1920.png) | 84,445 |
| [splash-1080x1920.svg](../apps/mobile/assets/brand/splash-1080x1920.svg) | 10,946 |
| [splash-brand.png](../apps/mobile/assets/brand/splash-brand.png) | 32,453 |
| [splash-brand.svg](../apps/mobile/assets/brand/splash-brand.svg) | 10,886 |
| [symbol.png](../apps/mobile/assets/brand/symbol.png) | 21,989 |
| [symbol.svg](../apps/mobile/assets/brand/symbol.svg) | 1,049 |
| [wordmark.png](../apps/mobile/assets/brand/wordmark.png) | 12,412 |
| [wordmark.svg](../apps/mobile/assets/brand/wordmark.svg) | 9,970 |

## Git

feature/seat-management, 기준 db96f54. 브랜드/화면/웹·앱 설정, 패키지·lockfile, 에셋 동기화/검사 및 관련 문서만 변경했다. 기존 미추적 .agents/·supabase/migrations/007_friend_stats_permission.sql 보존. 서버·DB·프로토콜 변경0. 사용자 승인으로 로컬 커밋·feature 브랜치 GitHub 백업을 진행한다. 배포·main 병합 없음. 최종 커밋은 `feat: finalize Table Mate A2 branding and phase 6 design`이며 정확한 해시는 Git 이력과 원격 HEAD로 확인한다.

## 최종 승인과 백업 사전 확인

2026-12-07 읽기 전용 실시간 조회: Cloudflare friends-table-staging은 Git 연결 자체(deployments_enabled)는 유지하지만 production_deployments_enabled=false, preview_deployment_setting=none으로 자동 배포가 차단되어 있다. Production branch는 deploy/web-staging이다. Railway Friends Table 및 friends-table-mp-test 모두 환경 deploymentTriggers 0개, prDeploys=false. 두 GitHub workflow는 검사·빌드만 수행하며 feature/seat-management는 push 필터에도 해당하지 않는다. 설정을 변경하지 않았다.

백업 전 원격 feature HEAD=db96f54f72e62cbfa9eed2c2401a294fdf4721f6, main=e230511daf362f4d9e7567c98b2591fc06127736. Cloudflare 마지막 배포 ID=f940c429-3911-410b-b3c5-e74b856260a5(2026-12-06T12:15:25.945972Z). 이번 작업은 저장소 백업이며 배포 명령을 실행하지 않는다. 기존 미추적 .agents/와 007 SQL은 커밋에서 제외한다.
