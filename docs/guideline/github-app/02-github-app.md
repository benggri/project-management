# 02. GitHub App 등록 (제품화용)

제품화 단계의 인증 방식이다. 하나의 App으로 두 가지 토큰을 쓴다.

- **사용자 토큰 (UAT, user access token)**: 로그인한 사용자 본인으로 API를 호출한다. App 권한과 사용자 권한이 **둘 다** 있는 범위에서만 동작한다.
- **설치 토큰 (IAT, installation access token)**: App 자신으로 API를 호출한다. 쓰기 권한 없는 client·business-unit의 REQ PR 생성에만 쓴다(INIT.md 2.1 [제안]: 앱은 GitHub 권한을 넘어서지 않으며, 이 경우만 예외).

> 처음에는 배포처마다 App을 하나씩 등록하는 **self-hosted** 형태로 시작한다(INIT.md NFR-5).

## 1. 등록

1. GitHub 우측 상단 프로필 사진 → **Settings**
   - 조직 소유로 만들 때: **Your organizations** → 해당 조직의 **Settings**
2. **Developer settings** → **GitHub Apps** → **New GitHub App**
3. 기본 정보

   | 항목 | 값 (예시) | 비고 |
   |---|---|---|
   | GitHub App name | `benggri-project-management` | 34자 이하, GitHub 전체에서 유일해야 함 |
   | Description | 요구사항~배포 프로젝트 관리 | 설치 화면에 표시됨 |
   | Homepage URL | `https://pm.example.com` | |
   | Callback URL | `http://localhost:3000/api/auth/callback/github`, `https://pm.example.com/api/auth/callback/github` | 최대 10개. 로컬·운영을 함께 등록 가능 |
   | Expire user authorization tokens | **선택 (유지)** | 8시간 만료 + refresh token. 2027-01-05 이후 신규 앱은 끌 수 없음 |
   | Request user authorization (OAuth) during installation | 선택 | 설치하면서 로그인 동의까지 받음 |
   | Enable Device Flow | 선택 안 함 | |
   | Setup URL | 비움 | 위 옵션을 선택하면 입력할 수 없음 |
   | Webhook → Active | **선택 해제** | 데이터는 매번 API로 읽으므로 webhook이 필요 없음(INIT.md 5.3) |

4. 권한 (아래 2장)
5. **Where can this GitHub App be installed?**
   - 자기 계정·조직에서만 쓸 때: **Only on this account**
   - 다른 조직에도 설치하게 할 때: **Any account**
6. **Create GitHub App**

## 2. 권한 (Permissions)

최소 권한 원칙(NFR-3)에 따라 아래만 켠다. 나머지는 **No access**로 둔다.

### Repository permissions

| 권한 | 수준 | 쓰는 기능 | 대표 API |
|---|---|---|---|
| Metadata | Read-only (필수) | 저장소 정보, 내 권한 확인, collaborators 조회, 태그 확인 | `GET /repos/{o}/{r}`, `GET /repos/{o}/{r}/collaborators`, `GET /repos/{o}/{r}/git/ref/tags/{tag}` |
| Contents | Read and write | `docs/` 읽기(Git Trees·Contents), 커밋(Git Trees·Commits), 브랜치 생성·갱신·삭제 | `GET /repos/{o}/{r}/git/trees/{sha}`, `POST /repos/{o}/{r}/git/trees`, `POST /repos/{o}/{r}/git/commits`, `POST /repos/{o}/{r}/git/refs` |
| Pull requests | Read and write | REQ·FR·NFR PR 생성, 리뷰 의견, 병합, `pm:` 라벨 | `POST /repos/{o}/{r}/pulls`, `POST /repos/{o}/{r}/pulls/{n}/reviews`, `PUT /repos/{o}/{r}/pulls/{n}/merge` |
| Issues | Read and write | 요청·의견 Issue 생성, 댓글, `pm:request` 라벨 | `POST /repos/{o}/{r}/issues`, `POST /repos/{o}/{r}/issues/{n}/comments`, `POST /repos/{o}/{r}/labels` |
| Administration | Read and write | 새 저장소 생성(FR-R2) | `POST /user/repos`, `POST /orgs/{org}/repos` |

> 대리 작성용 설치 토큰은 Contents·Pull requests·Issues Read and write와 Metadata Read-only만 요청한다. Administration은 저장소 생성용 사용자 토큰 경로에서만 필요하며, 저장소 생성 기능(FR-R2)을 쓰지 않으면 **No access**로 둔다.
> 필요한 권한이 맞는지는 API 응답 헤더 `X-Accepted-GitHub-Permissions`로 확인할 수 있다.

### Organization / Account permissions

| 권한 | 수준 | 쓰는 기능 | 대표 API |
|---|---|---|---|
| Members | Read-only | 저장소 생성 소유자 후보(조직 목록) | `GET /user/memberships/orgs` |

- 그 외 Organization / Account 권한은 모두 **No access**

## 3. 키 발급

App 생성 후 설정 화면(**Developer settings → GitHub Apps → 앱 → Edit**)에서 아래 값을 확보한다.

| 값 | 위치 | 용도 |
|---|---|---|
| App ID | General 상단 | 설치 토큰 발급용 JWT 서명 |
| Client ID | General 상단 | 사용자 로그인 (App ID와 다른 값) |
| Client secret | **Generate a new client secret** | 사용자 로그인 토큰 교환 |
| Private key (`.pem`) | 하단 **Generate a private key** | 설치 토큰 발급용 JWT 서명. 다운로드는 한 번뿐이니 안전하게 보관 |

모두 [환경변수](./03-environment.md)로 주입하고, 저장소에 커밋하지 않는다.

## 4. 설치

1. 앱 설정 화면 → **Install App** → 설치할 계정·조직 선택
2. 저장소 범위 선택
   - **All repositories**: 앱에서 새로 만든 저장소에도 바로 접근할 수 있다. 저장소 생성 기능(FR-R2)을 쓰려면 이 옵션을 권장한다.
   - **Only select repositories**: 관리할 저장소만 고른다. 새로 만든 저장소에 앱이 접근할 수 없으면 앱이 설치 설정에 추가하라고 안내한다.
3. 조직에 설치할 때 설치자가 조직 Owner가 아니면, Owner의 승인이 필요하다.

> 앱으로 만든 저장소: 설치 계정이 **All repositories**면 자동으로 접근할 수 있다. **Only select repositories**면 접근할 수 없을 수 있으며, 앱이 접근할 수 없다고 확인하면 "설치 설정 열기" 링크로 안내하고 사용자가 설치 설정에서 새 저장소를 추가해야 한다.
> 저장소 목록 화면(FR-R1)은 `GET /user/installations`와 `GET /user/installations/{installation_id}/repositories`로 "App이 설치되어 있고 사용자도 접근할 수 있는 저장소"만 보여준다.

## 5. 로그인 흐름 (사용자 토큰)

1. 사용자를 `https://github.com/login/oauth/authorize?client_id=<CLIENT_ID>&redirect_uri=<CALLBACK>&state=<random>` 로 보낸다.
   - `state`(CSRF 방지)와 PKCE(`code_challenge`, `code_challenge_method=S256`)를 함께 쓴다.
   - GitHub App은 scope로 권한을 정하지 않는다. 권한은 2장의 App 권한으로 정해진다.
2. Callback으로 받은 `code`를 `POST https://github.com/login/oauth/access_token`으로 교환해 사용자 토큰과 refresh token을 받는다.
3. 확인: 로그인 URL에 `scope`가 없고 `code_challenge`(S256)가 있으며, 코드 교환 시 `code_verifier`를 보낸다. 응답에 `refresh_token`이 포함되어야 한다(App 설정의 "Expire user authorization tokens"가 켜져 있어야 함).
4. 사용자 토큰은 8시간 뒤 만료된다. 만료되면 refresh token으로 다시 발급한다.
5. 토큰은 서버에서만 다루고 암호화된 httpOnly 쿠키 세션에 저장한다(NFR-3).

## 6. 설치 토큰 흐름 (대리 커밋)

1. Private key로 App JWT를 서명한다(유효기간 최대 10분, `iss`=App ID 또는 Client ID).
2. `GET /repos/{owner}/{repo}/installation`으로 설치 ID를 찾는다.
3. `POST /app/installations/{installation_id}/access_tokens`로 설치 토큰을 받는다(1시간 유효). 해당 저장소와 필요한 권한만 지정해서 발급한다.
4. REQ PR을 만들고, 실제 사용자는 front-matter `x-pm-author`, 커밋 메시지 끝의 `Co-authored-by` 트레일러, Issue·PR 본문의 `작성자: @login (GitHub App 대리 작성)` 줄에 기록한다. `x-pm-requested-by`는 manager의 일반 대리 등록(`request.proxy`)에서만 쓴다.

## 7. 확인

```bash
# 사용자 토큰: 설치된 저장소 중 접근 가능한 것
curl -H "Authorization: Bearer <USER_TOKEN>" https://api.github.com/user/installations

# 사용자 토큰: 대상 저장소 권한
curl -H "Authorization: Bearer <USER_TOKEN>" https://api.github.com/repos/OWNER/REPO | jq .permissions
```

- 커밋·PR 작성자가 사용자 토큰으로는 **사용자 본인**, 설치 토큰으로는 **`<app-name>[bot]`**으로 표시되는지 확인한다.

## 8. OAuth App에서 전환할 때

1. 이 문서대로 GitHub App을 등록·설치한다.
2. 환경변수를 GitHub App 값으로 바꾸고, 인증 구현의 Provider 설정에서 scope 요청을 제거한다.
3. 기존 사용자는 한 번 다시 로그인한다(GitHub App 권한 동의).
4. client·business-unit에게 임시로 준 write 권한을 회수하고, REQ 등록이 설치 토큰 경로로 동작하는지 확인한다.
5. 기존 OAuth App은 사용자가 모두 전환한 뒤 삭제한다.
