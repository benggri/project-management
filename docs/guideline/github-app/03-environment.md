# 03. 환경변수와 보안

## 환경변수

이름은 제안값이다. 인증 라이브러리 규칙에 맞춰 바꿔도 되며, 바꾸면 이 문서도 함께 고친다.

| 변수 | OAuth App | GitHub App | 설명 |
|---|:-:|:-:|---|
| `GITHUB_CLIENT_ID` | ✅ | ✅ | Client ID |
| `GITHUB_CLIENT_SECRET` | ✅ | ✅ | Client secret |
| `GITHUB_APP_ID` | | ✅ | App ID (설치 토큰 JWT 서명) |
| `GITHUB_APP_PRIVATE_KEY` | | ✅ | Private key `.pem` 내용. 줄바꿈은 `\n`으로 넣거나 base64로 인코딩 |
| `GITHUB_APP_SLUG` | | ✅ | App 슬러그(소문자·숫자·`-`). 설치 링크 `https://github.com/apps/<slug>/installations/new`에 쓴다. `GITHUB_APP_ID`가 있으면 필수 |
| `AUTH_SECRET` | ✅ | ✅ | 세션 쿠키 암호화 키. `openssl rand -base64 32`로 생성 |
| `APP_BASE_URL` | ✅ | ✅ | 예: `http://localhost:3000`, `https://pm.example.com` |
| `VCS_PROVIDER` | ✅ | ✅ | 선택. VCS 제공자. 기본값 `github` |

로컬에서는 `.env.local`에 넣는다. `.env*`는 `.gitignore`에 포함해 커밋하지 않는다.

```dotenv
# .env.local (예시)
GITHUB_CLIENT_ID=Iv23li...
GITHUB_CLIENT_SECRET=...
GITHUB_APP_ID=123456
GITHUB_APP_SLUG=my-pm-app
GITHUB_APP_PRIVATE_KEY="-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----\n"
AUTH_SECRET=...
APP_BASE_URL=http://localhost:3000
VCS_PROVIDER=github # 선택, 기본값 github
```

## 환경별 앱 구성

| 환경 | OAuth App | GitHub App |
|---|---|---|
| 로컬 | 로컬 전용 앱 1개 (Callback 1개 제한) | 하나의 App에 로컬·운영 Callback을 함께 등록하거나, dev App을 따로 둔다 |
| 운영 | 운영 전용 앱 1개 | 운영 App (self-hosted면 배포처마다 1개) |

## 환경별 OAuth App 정보

| Env | Client ID | Client Secret 보관 위치 |
| --- | --- | --- |
| Local | Ov23lirrlMDbdCLxA3qQ | `application/project-management/.env.local`의 `GITHUB_CLIENT_SECRET` (커밋 금지) |

## 보안 체크리스트

- [ ] Client secret, private key, `AUTH_SECRET`을 저장소에 커밋하지 않는다.
- [ ] GitHub 토큰은 서버에서만 다룬다. 브라우저 JS·응답 본문에 노출하지 않는다.
- [ ] 세션은 암호화된 `httpOnly`, `Secure`, `SameSite=Lax` 쿠키에 저장한다.
- [ ] 로그인 요청에 `state`를 쓰고 Callback에서 검증한다. GitHub App은 PKCE도 함께 쓴다.
- [ ] App 권한은 [02-github-app.md](./02-github-app.md) 2장의 목록을 넘지 않는다.
- [ ] Client secret과 private key는 주기적으로 교체한다. 새 키를 만든 뒤 배포하고, 이전 키를 삭제한다.
- [ ] 유출이 의심되면 즉시 secret·private key를 재발급하고 이전 값을 삭제한다.
