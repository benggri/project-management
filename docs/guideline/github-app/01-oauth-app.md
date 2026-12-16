# 01. OAuth App 등록 (초기 개발용)

초기 개발 단계에서는 OAuth App으로 GitHub 로그인과 API 호출을 구현한다. 제품화 단계에서는 [GitHub App](./02-github-app.md)으로 전환한다.

## 1. 등록

1. GitHub 우측 상단 프로필 사진 → **Settings**
   - 조직 소유로 만들 때: **Your organizations** → 해당 조직의 **Settings**
2. 왼쪽 메뉴 맨 아래 **Developer settings** → **OAuth Apps** → **New OAuth App**
3. 입력값

   | 항목 | 값 (예시) |
   |---|---|
   | Application name | `Project Management (dev)` |
   | Homepage URL | `http://localhost:3000` |
   | Application description | 요구사항~배포 프로젝트 관리 |
   | Authorization callback URL | `http://localhost:3000/api/auth/callback/github` |
   | Enable Device Flow | 선택 안 함 |

   > Callback 경로는 인증 구현에 맞춘다. 위 값은 Auth.js(NextAuth) 기본 경로 예시다.
   > OAuth App은 Callback URL을 **1개**만 등록할 수 있으므로, 로컬·스테이징·운영마다 앱을 따로 만든다.

4. **Register application**

## 2. 키 발급

1. 생성된 앱 화면에서 **Client ID**를 복사한다.
2. **Generate a new client secret** → 표시된 값을 즉시 복사한다(다시 볼 수 없음).
3. 두 값을 [환경변수](./03-environment.md)에 넣는다.

## 3. 요청할 scope

로그인 URL(`https://github.com/login/oauth/authorize`)의 `scope`에 아래 값을 넣는다.

| scope | 필요한 이유 |
|---|---|
| `repo` | 비공개 저장소의 `docs/` 읽기·쓰기, PR·Issue 생성, PR 병합, 저장소 생성 |
| `read:org` | 조직 저장소에서 collaborators 목록 조회 (`GET /repos/{owner}/{repo}/collaborators`는 `repo` + `read:org` 필요) |
| `read:user` | 로그인 사용자 프로필 |

> `repo` scope는 사용자가 접근할 수 있는 **모든** 저장소에 적용된다. 이 부담 때문에 제품화 단계에서 GitHub App으로 전환한다.

## 4. 초기 단계 운영 규칙

- OAuth App에는 설치 토큰이 없다. 그래서 **client·business-unit에게 대상 저장소의 write 권한을 주고**, 본인 토큰으로 REQ PR을 만든다(INIT.md 5.4 [결정]).
- collaborators 목록 조회에는 write 이상 권한이 필요하다. 읽기 권한 사용자는 `GET /repos/{owner}/{repo}` 응답의 `permissions`로 자기 접근 권한만 확인한다.
- 조직이 **OAuth app access restrictions**를 켜 두었다면, 조직 Owner가 이 앱을 승인해야 조직 저장소에 접근할 수 있다(조직 Settings → Third-party access → OAuth application policy).

## 5. 확인

1. 앱을 실행하고 GitHub 로그인 → 권한 동의 화면에 `repo`, `read:org`가 표시되는지 확인한다.
2. 로그인 후 아래 호출이 성공하는지 확인한다.

   ```bash
   curl -H "Authorization: Bearer <USER_TOKEN>" https://api.github.com/user
   curl -H "Authorization: Bearer <USER_TOKEN>" https://api.github.com/repos/OWNER/REPO
   ```
