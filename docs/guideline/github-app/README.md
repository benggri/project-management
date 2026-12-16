# GitHub 연동 앱 등록 가이드

Project Management 웹앱이 GitHub에 로그인하고 저장소의 `docs/`를 읽고 쓰려면 GitHub에 앱을 등록해야 한다.

> 근거 요구사항: [`docs/requirements/2026-12-17/01/INIT.md`](../../requirements/2026-12-17/01/INIT.md) — FR-A1, 5.4 커밋 주체, NFR-3, NFR-5

## 어떤 앱을 만들어야 하나

| 단계 | 앱 종류 | 목적 | 가이드 |
|---|---|---|---|
| 초기 개발 | **OAuth App** | 빠른 개발·피드백 | [01-oauth-app.md](./01-oauth-app.md) |
| 제품화 | **GitHub App** | 저장소 단위 최소 권한, 조직 설치, 설치 토큰으로 대리 커밋 | [02-github-app.md](./02-github-app.md) |

공통 사항(환경변수, 로컬/운영 URL, 보안)은 [03-environment.md](./03-environment.md)에 정리했다.

> **GitHub 외 서비스 대비 (INIT.md NFR-6):** 이 가이드는 GitHub 전용이다. 제품화 때 GitLab 등을 지원하게 되면 같은 구성으로 `docs/guideline/<service>-app/`을 추가한다. 앱 코드는 `lib/vcs` 중립 인터페이스만 사용하므로, 서비스 등록 절차와 환경변수만 서비스별로 달라진다.

## 두 앱의 차이

| 항목 | OAuth App | GitHub App |
|---|---|---|
| 권한 지정 | scope(`repo`, `read:org`) — 사용자가 접근할 수 있는 **모든** 저장소에 적용 | 기능별 세부 권한 + 설치한 저장소에만 적용 |
| 토큰 | 사용자 토큰만 | 사용자 토큰(UAT) + 설치 토큰(IAT) |
| 쓰기 권한 없는 사용자의 REQ 등록 | 불가 → 초기에는 client·business-unit에게 write 권한 부여 | 설치 토큰으로 PR 생성 |
| Callback URL | 1개 | 최대 10개 |
| 토큰 만료 | 기본 만료 없음 (2027-01-05 이후 신규 등록 앱은 만료 토큰만 지원) | 기본 8시간 만료 + refresh token |

## 참고 문서

- Registering a GitHub App: https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app
- Creating an OAuth app: https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app
- Generating a user access token for a GitHub App: https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app
- Permissions required for GitHub Apps: https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps
