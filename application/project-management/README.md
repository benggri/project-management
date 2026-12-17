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
| `GITHUB_CLIENT_ID` | OAuth App Client ID |
| `GITHUB_CLIENT_SECRET` | OAuth App Client secret |
| `AUTH_SECRET` | 세션 쿠키 암호화 키 (32자 이상). `openssl rand -base64 32`로 생성 |
| `APP_BASE_URL` | 앱 주소. 예: `http://localhost:3000` |
| `VCS_PROVIDER` | 선택. VCS 제공자, 기본값 `github` |

OAuth App의 Authorization callback URL은 `${APP_BASE_URL}/api/auth/callback/github`로 설정합니다.

## 스크립트

- `npm run dev` — 개발 서버
- `npm run build` — 프로덕션 빌드
- `npm test` — 테스트 (vitest)
- `npm run lint` — ESLint (import 규칙 포함)

## 폴더 구조

- `src/app` — 라우트와 페이지
- `src/components` — UI. shadcn 컴포넌트는 `components/shared/ui` 파사드를 통해서만 import
- `src/lib/vcs` — VCS 중립 계층 (`types.ts`, `index.ts`). 제공자 구현은 `github/`에 있으며 `lib/vcs` 밖에서는 import 금지
- `src/lib/pm` — 도메인 로직 (문서 파싱, 그래프, 멤버, 대시보드 로더). 특정 VCS에 의존하지 않음
