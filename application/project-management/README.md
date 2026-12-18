# Project Management

GitHub 저장소의 `docs/` 문서를 읽어 요구사항 추적 대시보드를 보여주는 Next.js 앱입니다 (읽기 전용).

## 사전 준비

- Node.js 24
- GitHub OAuth App ([생성 가이드](../../docs/guideline/github-app/01-oauth-app.md))

## 시작하기

```bash
npm install
cp .env.example .env.local   # 값을 채운다
npm run dev
```

## 환경변수 (`.env.local`)

| 변수 | 설명 |
|---|---|
| `GITHUB_CLIENT_ID` | OAuth App Client ID (App 모드: GitHub App의 Client ID) |
| `GITHUB_CLIENT_SECRET` | OAuth App Client secret |
| `AUTH_SECRET` | 세션 쿠키 암호화 키 (32자 이상). `openssl rand -base64 32`로 생성 |
| `APP_BASE_URL` | 앱 주소. 예: `http://localhost:3000` |
| `GITHUB_APP_ID` | 선택. 숫자 App ID. 설정하면 GitHub App 모드로 동작 |
| `GITHUB_APP_SLUG` | App 모드에서 필수. App 설치 링크(`/apps/<slug>/installations/new`, GHES는 `/github-apps/<slug>/installations/new`)에 쓰는 슬러그 |
| `GITHUB_APP_PRIVATE_KEY` | App 모드에서 필수. Private key `.pem` 내용 |
| `VCS_PROVIDER` | 선택. VCS 제공자, 기본값 `github` |
| `GITHUB_API_URL` | 선택. GitHub REST/GraphQL API 기준 URL (http(s)), 기본값 `https://api.github.com` |
| `GITHUB_OAUTH_URL` | 선택. GitHub OAuth 기준 URL (http(s)), 기본값 `https://github.com` |

GitHub Enterprise Server를 쓰려면 예를 들어 `GITHUB_API_URL=https://ghe.example.com/api/v3`, `GITHUB_OAUTH_URL=https://ghe.example.com`으로 설정합니다(GraphQL은 자동으로 `https://ghe.example.com/api/graphql`을 사용). E2E 테스트는 이 변수로 로컬 목 서버를 가리킵니다. 세션 쿠키의 `secure`는 `APP_BASE_URL`이 `https://`일 때만 켜집니다.

OAuth App의 Authorization callback URL은 `${APP_BASE_URL}/api/auth/callback/github`로 설정합니다.

## GitHub App 모드

`GITHUB_APP_ID`가 있으면 OAuth App 대신 GitHub App 사용자 토큰으로 로그인합니다(PKCE, scope 없음). 사용자 토큰은 8시간 뒤 만료되며 proxy가 만료 10분 전부터 refresh token으로 갱신하고, 만료된 요청(401)은 `/api/auth/session-expired`에서 한 번 더 갱신을 시도합니다. 저장소 목록은 App이 설치된 저장소만 보여주고, 저장소를 만들 수 있는 계정도 App이 설치된 계정으로 제한됩니다. 설정은 `docs/guideline/github-app/`을 참고하세요. refresh 모으기(single-flight)는 프로세스별·번들별로 동작합니다(proxy와 라우트 핸들러가 각자 가지므로 드물게 refresh가 두 번 일어날 수 있습니다).

App 모드에서는 저장소 쓰기 권한이 정확히 `read`이고 members.md 역할에 `client` 또는 `business-unit`이 있는 사용자가 REQ를 새로 만들거나 본인이 작성한 REQ(`x-pm-author`)를 고칠 때, 사용자 토큰 대신 App 설치 토큰(저장소 하나, Contents·Pull requests·Issues write, Metadata read)으로 PR을 만듭니다. 이때 작성자는 문서·커밋 `Co-authored-by`·Issue/PR 본문 줄에 기록되며, 다른 사람의 REQ·FR·NFR은 고칠 수 없습니다. OAuth 모드와 쓰기 권한이 있는 사용자는 지금처럼 본인 토큰을 씁니다.

## 스크립트

- `npm run dev` — 개발 서버
- `npm run build` — 프로덕션 빌드
- `npm test` — 테스트 (vitest)
- `npm run lint` — ESLint (import 규칙 포함)
- `npm run test:e2e` — Playwright E2E

## E2E 테스트 (Playwright)

```bash
npx playwright install chromium
npm run test:e2e
```

로컬 GitHub 목 서버(`e2e/mock-github`, 포트 4010)와 프로덕션 빌드 앱(OAuth 모드 포트 3100, GitHub App 모드 포트 3101; Playwright 프로젝트 `oauth`·`app`)을 띄워 실행하며 실제 `.env.local`은 사용하지 않습니다. 스크린샷은 저장소 루트 `docs/e2e-test/`에 저장됩니다. 한글이 깨지지 않으려면 한글 폰트(예: `fonts-noto-cjk`)가, ✅/⏳/❌ 이모지가 보이려면 `fonts-noto-color-emoji`가 시스템에 설치되어 있어야 합니다.

## 폴더 구조

- `src/app` — 라우트와 페이지
- `src/components` — UI. shadcn 컴포넌트는 `components/shared/ui` 파사드를 통해서만 import
- `src/lib/vcs` — VCS 중립 계층 (`types.ts`, `index.ts`). 제공자 구현은 `github/`에 있으며 `lib/vcs` 밖에서는 import 금지
- `src/lib/pm` — 도메인 로직 (문서 파싱, 그래프, 멤버, 대시보드 로더). 특정 VCS에 의존하지 않음
