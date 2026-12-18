# Project Management — GitHub App 전환과 대리 작성 요구사항 (Plan 4)

> 상태: v1 (2026-12-18) · 상위 문서: [INIT.md](../../2026-12-17/01/INIT.md) FR-A1, FR-A4, FR-R1, §5.4 "커밋 주체", NFR-3, NFR-5, NFR-6 · [WRITE.md](../../2026-12-17/04/WRITE.md) §2.1, §4, §5.2, §5.8 · [WORK.md](../02/WORK.md) §2.1 · 가이드: [02-github-app.md](../../../guideline/github-app/02-github-app.md), [03-environment.md](../../../guideline/github-app/03-environment.md) · 인계: [hand-off-plan4.md](./hand-off-plan4.md)
> 표기: **[결정]** 상위 문서에서 이미 정한 사항 · **[사용자-수정 2026-12-18]** 이번 대화에서 사용자가 정하거나 확인한 사항 · **[제안]** 작성자가 정한 사항(이의 있으면 수정) · **[구현자]** 구현자가 정할 사항

## 1. 목적과 배경

- INIT FR-A1은 "초기 OAuth App → 제품화 시 GitHub App"으로 정했다. Plan 3까지는 OAuth App만 쓴다. 그래서 client·business-unit이 REQ를 등록하려면 저장소 write 권한을 받아야 했다(INIT §5.4 초기 단계 결정).
- Plan 4는 GitHub App으로 로그인하는 모드를 추가하고, 그 모드에서 **write 권한 없는 client·business-unit의 REQ 등록·수정을 App 설치 토큰으로 대신 처리**한다. 이렇게 하면 요청자에게 저장소 write 권한을 주지 않아도 된다(최소 권한, NFR-3).
- 앱은 여전히 DB 없이 매번 GitHub에서 읽는다. 결과는 대상 저장소의 `docs/` 문서와 PR·Issue로만 남는다.

### 1.1 성공 기준

- App 모드에서 GitHub로 로그인하면 사용자 액세스 토큰(UAT, 8시간)과 refresh token(6개월)이 세션에 저장된다.
- UAT 만료 시각이 지나도 사용자는 재로그인 없이 화면을 계속 쓴다(만료 전에 자동 갱신된다). refresh token이 만료되었거나 취소되었으면 지금처럼 `/login?error=expired`로 안내한다.
- 한 페이지에서 동시에 여러 요청이 들어와도 refresh는 한 번만 일어나고, 그 뒤의 요청은 새 토큰을 쓴다.
- 저장소 목록은 App이 설치되어 있고 사용자도 접근할 수 있는 저장소만 보여준다. 설치가 하나도 없으면 App 설치 링크와 함께 안내한다.
- write 권한 없는 client(read 권한, `docs/members.md`에 `client`)가 새 REQ를 등록하면, App 봇이 만든 브랜치·커밋·Issue·PR이 생긴다. 문서 `x-pm-author`와 커밋 메시지 `Co-authored-by`에는 그 client가 기록된다.
- 그 PR을 owner가 검토 화면에서 수락하고 병합할 수 있다. 검토 목록과 상세에는 봇이 아니라 실제 작성자 login이 보인다.
- 대리 작성용 토큰 발급이 실패하면 아무것도 만들지 않고 오류 문구를 보여준다.
- OAuth 모드(`GITHUB_APP_ID` 없음)의 동작과 기존 E2E 97개는 그대로다.

### 1.2 안티 목표

- App 비밀키, 설치 토큰, refresh token이 로그·오류 메시지·클라이언트 번들·응답 본문·저장소에 남는 것
- 설치 토큰이 세션 쿠키에 저장되는 것
- 대리 경로로 client·business-unit이 REQ 등록·수정 외의 일(FR/NFR 분리, 승인, 보드 저장, 역할 파일 수정 등)을 하게 되는 것
- 화면에서만 막고 서버에서는 대리 경로가 열리는 것(직접 POST 포함)
- 동시 요청으로 refresh가 여러 번 일어나 1회용 refresh token이 소진되고 사용자가 로그아웃되는 것
- 일시적 네트워크 오류로 refresh가 실패했다고 세션을 지우는 것
- OAuth 모드의 기존 동작이 바뀌는 것
- 저장소·조직·App 이름을 코드에 하드코딩하는 것(NFR-5)

## 2. 범위와 분할 **[사용자-수정 2026-12-18]**

요구사항 문서는 하나로 쓰고 실행 계획을 둘로 나눈다.

| 계획 | 범위 |
|---|---|
| **4a** | 인증 모드 선택(§3), App 로그인과 토큰 갱신(§4), installations 기반 저장소 목록·설치 안내·저장소 생성(§5), 설정·가이드 문서(§8), mock 확장(§9.2의 4a 부분) |
| **4b** | 대리 작성(§6): 권한 판단 갱신, 설치 토큰 클라이언트, REQ 등록·수정 대리 경로, 요청자 기록, 작성자 표시, 오류 처리, 해당 화면 문구(§7) |

- 4b는 4a의 App 로그인과 mock이 있어야 E2E로 검증할 수 있다. 4a는 단독으로 동작한다(App 모드에서 대리 작성 없이 로그인·목록·기존 기능이 모두 동작).

### 2.1 제외

- 문서 삭제·이동(`superseded_by` 작성) UI — 별도 계획 **[사용자-수정 2026-12-18]**
- REQ 등록·수정 외의 대리 작성(보드 상태 변경 `work.status`, 댓글, FR/NFR 의견 등) **[사용자-수정 2026-12-18]**
- stakeholder의 REQ 등록 **[사용자-수정 2026-12-18]**
- 멀티테넌트 공개 App, GitHub 외 호스팅 서비스 구현(NFR-5·6. 인터페이스만 중립으로 둔다)
- 설치에 저장소를 자동으로 추가하는 기능(§5.3. 안내만 한다) **[사용자-수정 2026-12-18]**
- webhook(가이드 02 §1: 쓰지 않는다)

## 3. 인증 모드 **[사용자-수정 2026-12-18]**

### 3.1 모드 선택

- 환경변수 `GITHUB_APP_ID`가 있으면 **App 모드**, 없으면 **OAuth 모드**다.
- OAuth 모드는 Plan 3까지와 완전히 같다. 대리 작성은 꺼져 있고, `request.create`는 지금처럼 write 권한이 필요하다.
- App 모드에서 필요한 환경변수(§8.1) 중 하나라도 없거나 형식이 틀리면 서버 시작 시(첫 `env()` 호출 시) 명확한 오류로 멈춘다. 오류 메시지에 비밀값을 넣지 않는다.

### 3.2 세션 **[제안]**

- `SessionData`에 `authMode: "oauth" | "app"`을 추가한다. 세션의 `authMode`가 현재 서버 모드와 다르면(배포 중 모드 변경) 로그인되지 않은 것으로 보고 `/login`으로 보낸다. `authMode`가 없는 기존 세션은 `"oauth"`로 본다(OAuth 모드 배포의 기존 로그인 유지).
- App 모드에서 `tokens`는 `{ accessToken, refreshToken, expiresAt }`(만료 시각은 epoch ms)를 모두 채운다. refresh token 만료 시각(`refreshExpiresAt`)도 저장한다 **[제안]**(이미 지났으면 refresh를 시도하지 않고 바로 재로그인 안내).
- 세션 쿠키 수명: 지금은 `ttl`을 정하지 않아 iron-session 기본값(14일)이다. App 모드에서는 쿠키 수명(`ttl`·`maxAge`)을 refresh token 만료까지로 맞춘다(로그인과 갱신 때마다 다시 계산). 만료 없는 토큰을 받은 경우와 OAuth 모드는 기본값 그대로 둔다 **[제안 — builder check 후 작성자 결정]**. 그래야 §1.1 "재로그인 없이 계속 쓴다"가 14일에 막히지 않는다.
- PKCE `code_verifier`는 로그인 시작 시 세션에 넣고 콜백에서 꺼내 지운다(가이드 03 보안 체크리스트: App은 PKCE도 쓴다). OAuth 모드는 지금처럼 PKCE 없이 둔다 **[제안]**(기존 동작 불변).
- 쿠키 크기: `ghu_`·`ghr_` 토큰과 숫자 몇 개가 늘어난다. iron-session 봉인 후 4KB 이하임을 단위 테스트로 확인한다(가장 긴 실제 토큰 길이로 가정).
- 설치 토큰은 세션에 넣지 않는다.

## 4. App 로그인과 토큰 갱신 (4a)

### 4.1 로그인

- 로그인 경로(`/api/auth/login`, `/api/auth/callback/github`)는 그대로 쓴다. App 모드에서는 App의 Client ID·secret으로 같은 `/login/oauth/authorize`·`/login/oauth/access_token`을 쓰되:
  - `scope`를 보내지 않는다(App은 scope로 권한을 정하지 않는다). PKCE `code_challenge`(S256)를 보낸다.
  - 토큰 교환 응답의 `access_token`, `expires_in`, `refresh_token`, `refresh_token_expires_in`을 읽는다. App 모드인데 `refresh_token`·`expires_in`이 없으면(App 설정에서 토큰 만료를 끈 경우) 만료 없는 토큰으로 받아들이고 갱신을 하지 않는다 **[제안]**.
  - HTTP 상태와 응답 본문의 `error` 필드를 모두 확인한다.
- 콜백에서 `getViewer()`를 호출해 login을 세션에 넣는 것은 지금과 같다.

### 4.2 미리 갱신 (proxy) **[사용자-수정 2026-12-18]**

- Next 16 `src/proxy.ts`(Node 런타임)를 추가한다. App 모드에서만 동작하고 OAuth 모드에서는 아무것도 하지 않는다.
- 대상: 페이지와 Server Action 요청. 정적 자산(`_next/static`, `_next/image`, `favicon.ico` 등), `/api/auth/*`, `/login`은 제외한다(matcher).
- 세션을 열어 `expiresAt - now < 10분`이면 refresh한다.
  - 성공: 새 토큰으로 세션을 다시 봉인해 **응답 쿠키**로 내리고, **같은 요청의 뒤쪽(Server Component·Server Action)도 새 토큰을 보도록 요청 쿠키 헤더도 바꿔서** 넘긴다(`NextResponse.next({ request: { headers } })`).
  - refresh token이 거부됨(`bad_refresh_token` 등 인증 오류) 또는 `refreshExpiresAt` 경과: 세션을 지우고 `/login?error=expired`로 보낸다. Server Action 요청이면 리다이렉트 대신 세션만 지우고 통과시킨다 **[구현자]**(뒤쪽의 401 처리 경로가 재로그인으로 안내한다).
  - 일시적 오류(네트워크, 5xx, 타임아웃): 세션을 바꾸지 않고 통과시킨다. 기존 토큰이 아직 유효하면 그대로 동작한다.

### 4.3 동시 갱신 모으기 **[제안]**

- refresh token은 1회용이다. 같은 refresh token으로 들어온 갱신은 프로세스 메모리의 `Map<refreshToken, Promise<TokenSet>>`로 하나로 모은다(single-flight).
- 완료된 결과는 **60초** 동안 같은 키로 남겨, 옛 쿠키를 들고 조금 늦게 도착한 요청도 같은 새 토큰을 받게 한다. 그 뒤 지운다. 실패 결과는 남기지 않는다(다음 요청이 다시 판단).
- 한계: 여러 프로세스(수평 확장)에서는 모아지지 않는다. self-hosted 단일 프로세스 배포를 전제로 하고 README에 적는다. 저장 대상이 토큰뿐이고 60초 안에 지워지므로 "앱 캐시 없음" 원칙의 예외로 본다(근거: refresh token 1회용).
- 이 Map의 키·값은 로그에 남기지 않는다.

### 4.4 401 보조 처리

- `withVcs`가 `VcsAuthError`(401)를 받으면 지금처럼 `/api/auth/session-expired`로 보낸다. 다만 `?next=<현재 경로>`를 붙인다. 현재 경로는 proxy가 요청 헤더(`x-pm-path` **[제안]**)로 넘긴다.
- `session-expired` route:
  - App 모드이고 refresh token이 있으면 refresh를 한 번 시도한다(§4.3 single-flight 사용). 성공하면 세션을 저장하고 `next`로 돌려보낸다.
  - `next`는 `/`로 시작하고 `//`·`/\`로 시작하지 않는 같은 출처 경로만 받는다. 아니면 `/repos`.
  - refresh가 인증 오류로 실패하거나 refresh token이 없으면, 지금처럼 `getViewer()`로 실제 만료를 확인한 뒤 세션을 지우고 `/login?error=expired`.
  - 일시적 오류면 세션을 지우지 않고 `/login?error=auth`(지금과 같은 처리).
- 이 GET은 외부에서 유발될 수 있다. refresh는 "세션의 토큰이 실제로 401을 받는 경우"에만 의미가 있으므로, refresh 전에 `getViewer()`로 401을 확인한다 **[제안]**(불필요한 토큰 회전 방지).

### 4.5 로그아웃

- 지금과 같다(세션 삭제). GitHub 쪽 토큰 취소는 하지 않는다 **[제안]**(8시간 뒤 만료. 범위 밖).

## 5. 저장소 목록과 설치 안내 (4a)

### 5.1 목록 **[결정]** (INIT FR-R1, NFR-6)

- App 모드의 `listRepositories()`는 `GET /user/installations`(모든 페이지) → 설치마다 `GET /user/installations/{id}/repositories`(모든 페이지, `per_page=100`)를 읽어 합친다. full name 기준으로 중복을 없애고, 기존 목록과 같은 순서 규칙으로 정렬한다.
- 각 저장소의 `permission`은 응답 저장소 객체의 `permissions`(사용자 권한)에서 기존 중립 등급(`read | write | admin`)으로 바꾼다(기존 `/user/repos` 변환과 같은 함수). `permissions`가 없으면 `read`로 본다 **[제안]**.
- OAuth 모드는 지금처럼 `/user/repos`를 쓴다.
- 중립 인터페이스: 목록 화면이 설치 안내를 그리려면 설치 정보가 필요하다. `VcsClient`에 `listInstallations(): Promise<ServiceInstallation[] | null>`을 추가한다 **[제안]**. OAuth 구현은 `null`(설치 개념 없음)을 돌려준다. `ServiceInstallation { id, account: string, accountKind: "user" | "org", allRepositories: boolean, settingsUrl: string }`(`settingsUrl`은 응답의 `html_url`).

### 5.2 설치 안내 **[제안]**

- 설치 링크: `{GITHUB_OAUTH_URL}/apps/{GITHUB_APP_SLUG}/installations/new`. GHES(`GITHUB_OAUTH_URL`의 호스트가 `github.com`이 아님)이면 `{GITHUB_OAUTH_URL}/github-apps/{slug}/installations/new`.
- 설치 0개: 저장소 목록 자리에 빈 상태 카드 `GitHub App이 설치된 저장소가 없습니다` + 설명 `관리할 저장소에 App을 설치하면 여기에 나타납니다.` + 링크 버튼 `App 설치하기`(새 탭).
- 설치가 있으면 목록 위 설명 줄 옆에 보조 링크 `App 설치 관리`(새 탭, 설치 링크와 같은 주소. GitHub가 기존 설치 선택 화면을 보여준다).
- 저장소 상세(`/repos/[owner]/[repo]`)가 404일 때 App 모드면 기존 문구에 한 줄 추가: `GitHub App이 이 저장소에 설치되지 않았을 수 있습니다.` + `App 설치하기` 링크.

### 5.3 저장소 생성 (2b 기능) **[사용자-수정 2026-12-18]**

- 조사 결과(2026-12-18, GitHub 문서): App이 설치된 계정에서 UAT로 저장소를 만들면 App이 그 저장소에 자동으로 접근한다. App 권한에는 `Administration: write`(또는 `Repository creation: write`)가 필요하다.
- App 모드의 소유자 후보(`listCreatableOwners`)는 기존 후보 중 **App 설치가 있는 계정만** 남긴다. 후보에서 빠진 계정이 있으면 폼 아래에 `다른 계정·조직에 만들려면 먼저 그곳에 App을 설치하세요.` + `App 설치하기` 링크를 보여준다.
- 생성 직후 `getRepository()`로 새 저장소에 접근할 수 있는지 확인한다. 접근할 수 없으면(404) 저장소는 만들어졌으므로 실패로 보지 않고, 결과 화면에 `저장소를 만들었지만 GitHub App이 이 저장소에 접근할 수 없습니다. App 설치 설정에서 이 저장소를 추가하세요.` + 그 계정 설치의 `settingsUrl` 링크(`설치 설정 열기`)와 GitHub 저장소 링크를 보여준다. 골격 초기화는 하지 않는다.
- 자동 추가(`PUT /user/installations/{id}/repositories/{repo_id}`)는 하지 않는다(사용자 결정: 안내만).

## 6. 대리 작성 (4b) **[사용자-수정 2026-12-18]**

### 6.1 대상

- **App 모드**에서, 다음을 **모두** 만족하면 대리 경로를 탄다.
  1. 행위가 `request.create`(REQ 추가) 또는 `request.edit`(REQ 수정: 검토 중인 PR 브랜치에 커밋, 병합된 REQ의 수정 PR 만들기)이다.
  2. 사용자 역할에 `client` 또는 `business-unit`이 있다(stakeholder 제외, 다른 역할만으로는 대리 경로 없음).
  3. 사용자의 GitHub 권한이 `read`이다(`write` 이상이면 본인 토큰. `none`이면 거부).
  4. `members.md`가 있다(기존 규칙).
- `request.proxy`(owner·manager의 "대리 작성" 체크: 요청자 자유 텍스트)는 대상이 아니다. 이름이 겹치지만 별개다(owner·manager는 write가 있으므로 본인 토큰).
- **대리 경로의 `request.edit`는 본인이 작성한 REQ(`x-pm-author` = 로그인 사용자, 대소문자 무시)만** 허용한다 **[제안 — builder check 후 작성자 결정]**. 역할 표상 client·business-unit은 남의 REQ도 수정할 수 있지만, 그것은 write 권한이 있을 때(본인 토큰)만이다. read 권한 사용자가 봇을 통해 남의 REQ 브랜치에 커밋하거나 남의 병합된 REQ 수정 PR을 여는 것은 최소 권한(§1)에 어긋난다. 거부 사유: `본인이 작성한 요청만 수정할 수 있습니다`.
  - 검토 중 REQ: 지금처럼 PR 브랜치 문서의 `x-pm-author`로 판단한다.
  - 병합된 REQ: 기본 브랜치 문서의 `x-pm-author`로 판단한다(지금은 검토 중일 때만 작성자를 넘기므로, 대리 경로에서는 병합된 문서의 작성자도 넘긴다).
- 대리 작성에는 별도 스위치가 없다. App 모드면 켜진다(비밀키는 App 모드 필수값이다) **[제안]**.
- 다른 모든 행위는 지금처럼 write가 필요하다. 읽기 전용 사용자의 문서 상세 `저장소 쓰기 권한이 없습니다`도 그대로다.

### 6.2 권한 판단 **[제안]**

- `PermissionContext`에 `serviceWriter: boolean`(= App 모드)을 추가한다. OAuth 모드는 `false`.
- `can()`의 허용 결과를 `{ allowed: true; via: "user" | "service" }`로 넓힌다. §6.1 조건이면 `via: "service"`, 아니면 `"user"`. 거부 사유 문구는 지금과 같다.
- 화면(사이드바 `새 REQ`, 새 REQ 페이지, 검토 화면 [수정])과 서버(Server Action → `lib/write`)가 같은 `can()`을 쓴다. 서버는 `via`를 다시 계산하고 클라이언트 값을 믿지 않는다.
- `lib/pm`은 여전히 `lib/write`를 import하지 않는다.

### 6.3 서비스(설치) 토큰 클라이언트 **[결정]** (INIT NFR-6 "대리 작성용 서비스 토큰")

- 중립 진입점: `@/lib/vcs`에 `createServiceVcsClient(repo: RepoRef): Promise<VcsClient>` **[제안]**. 반환되는 것은 같은 `VcsClient` 인터페이스다. 화면·흐름 코드는 어떤 토큰인지 모른다.
- GitHub 구현(`src/lib/vcs/github/app.ts` 등 **[구현자]**):
  1. App JWT: `node:crypto`로 RS256 서명. `iat = now - 60`, `exp = now + 540`, `iss = GITHUB_APP_ID`. 새 의존성 없음.
  2. `GET /repos/{owner}/{repo}/installation`(JWT)으로 설치 ID를 찾는다.
  3. `POST /app/installations/{id}/access_tokens`(JWT)로 토큰을 받는다. 본문에서 범위를 **그 저장소 하나**(`repositories: [name]`)와 **필요한 권한**(`contents: write`, `pull_requests: write`, `issues: write`, `metadata: read`)으로 좁힌다.
  4. 받은 토큰으로 기존 `createGithubClient(token)`을 만든다.
- 캐시하지 않는다. 대리 작성 한 번(한 Server Action)마다 새로 받는다 **[제안]**(드문 작업, "앱 캐시 없음" 원칙). 토큰은 그 요청의 지역 변수로만 존재한다.
- 비밀키: `GITHUB_APP_PRIVATE_KEY`를 `crypto.createPrivateKey`로 읽는다(PKCS#1·PKCS#8 모두). 값에 리터럴 `\n`이 있으면 줄바꿈으로 바꾼다. `-----BEGIN`으로 시작하지 않으면 base64로 보고 디코드한다(가이드 03).
- 실패는 새 오류 `VcsServiceUnavailableError` **[제안]**로 바꾼다(설치 없음 404, JWT 거부 401, 발급 실패 403·422·5xx, 키 파싱 실패). 메시지에 키·토큰·JWT를 넣지 않는다.

### 6.4 흐름 **[제안]**

- 상태 읽기(`loadRepoState`: 문서, 역할, 권한, viewer)는 항상 **사용자 토큰**으로 한다. 쓰기만 서비스 클라이언트로 한다.
- `createRequest`·`editDocument`(REQ)는 판단 결과가 `via: "service"`일 때 쓰기용 클라이언트를 서비스 클라이언트로 바꿔 같은 단계를 그대로 실행한다. 서비스 토큰은 **권한 판단이 통과한 뒤에만** 발급한다(거부된 요청이 토큰을 만들지 않게).
- 서비스 토큰 발급 실패는 아무것도 만들기 전에 일어나므로 만들어진 것이 없다. 이후 단계 실패는 기존 중간 실패 처리(WRITE §4.5: 지우지 않고 링크로 보여주기, 브랜치 정리 규칙)를 그대로 따른다.

### 6.5 요청자 기록 **[사용자-확인 2026-12-18]**

- `x-pm-author`: **실제 로그인한 사용자** login(봇 아님). 본인 수정(`isAuthor`), 검토 화면 작성자, 내 할 일 "내 REQ 진행"이 그대로 동작한다.
- `x-pm-requested-by`: 지금처럼 owner·manager 대리 작성(`request.proxy`)에서만 쓴다. 서비스 대리 작성에서는 쓰지 않는다.
- 커밋 메시지: 대리 경로의 **모든 커밋**(등록, Issue 링크 추가, 수정) 메시지 끝에 빈 줄 하나 + `Co-authored-by: {login} <{commitEmail}>`.
  - `VcsUser`에 `commitEmail: string`을 추가한다 **[제안]**. GitHub 구현은 `GET /user`의 `id`로 `{id}+{login}@users.noreply.github.com`을 만든다. GHES면 noreply 도메인이 다르다: `{id}+{login}@users.noreply.{GHES 호스트}` **[제안]**(GHES에서 noreply를 쓰지 않는 설정이면 프로필 연결만 안 될 뿐 기록은 남는다).
- Issue 본문과 PR 본문에 한 줄 `작성자: @{login} (GitHub App 대리 작성)`을 추가한다. Issue·PR 작성자가 봇으로 보이므로 GitHub 화면에서도 실제 작성자가 보이게 한다.
- 대리 수정 PR(병합된 REQ의 수정)도 PR 본문에 같은 줄을 넣는다.

### 6.6 작성자 표시 **[제안]**

- 이미 `x-pm-author`를 PR 작성자보다 먼저 쓰는 곳(`reviews/[id]/page.tsx`, `lib/pm/review.ts` 검토 목록 행, `my-work.ts`)은 등록 PR에서 그대로 맞게 나온다.
- 대리 **수정** PR은 `x-pm-author`가 원래 REQ 작성자라 수정한 사람이 드러나지 않는다. 그래서 PR 작성자가 App 봇이면 PR 본문의 `작성자: @{login} (GitHub App 대리 작성)` 줄에서 login을 읽어(순수 함수, `lib/pm`) 검토 상세에 `{login}이(가) GitHub App으로 대신 만든 변경 요청입니다` 한 줄을 보여준다. 봇 판단은 PR 작성자 login이 `GITHUB_APP_SLUG`와 같거나 `{slug}[bot]`과 같을 때다(GraphQL은 `[bot]`을 붙이지 않는다). 사람이 만든 PR 본문에 같은 줄이 있어도 무시한다.
  - 중립 표현: `ChangeRequest`에 `byService: boolean`을 추가한다 **[제안]**(GitHub 구현이 slug로 판단).
- 검토 목록의 작성자 칸: `x-pm-author`가 없고 `byService`이면 본문 줄의 login, 그것도 없으면 PR 작성자.
- 역할 PR 안내(`members-panel.tsx`, `members/edit`)는 대리 경로가 없으므로 바꾸지 않는다.
- `decide.ts`의 `isSelf`(PR 작성자 = 나)는 바꾸지 않는다. 봇 PR은 누구의 자기 PR도 아니므로 owner가 수락·반려할 수 있다.

### 6.7 오류 **[제안]**

| 상황 | 문구 | 만들어진 것 |
|---|---|---|
| 서비스 토큰 발급 실패(`VcsServiceUnavailableError`) | `대리 작성용 토큰을 받지 못했습니다. 관리자에게 GitHub App 설치를 확인해 달라고 요청하세요` | 없음 |
| 사용자 토큰 쓰기가 403이고 사용자 권한은 write 이상(App 권한 부족) — App 모드만 | `GitHub App 권한이 부족합니다. 관리자에게 App 권한 설정을 확인해 달라고 요청하세요` | 기존 중간 실패 처리 |
| 서비스 토큰 쓰기가 403 | 위와 같은 App 권한 부족 문구 | 기존 중간 실패 처리 |

- 기존 `toWriteError`의 403 처리 결과(`forbidden`)를 App 모드에서 위 문구로 바꾸는 방식 **[구현자]**. OAuth 모드 문구는 그대로다.

## 7. 화면과 문구 **[제안]**

- **로그인**: 버튼·문구는 그대로(`GitHub로 로그인`). 오류 문구도 그대로.
- **저장소 목록**(§5.2): `GitHub App이 설치된 저장소가 없습니다`, `관리할 저장소에 App을 설치하면 여기에 나타납니다.`, `App 설치하기`, `App 설치 관리`.
- **저장소 404**(§5.2): `GitHub App이 이 저장소에 설치되지 않았을 수 있습니다.`
- **저장소 생성**(§5.3): `다른 계정·조직에 만들려면 먼저 그곳에 App을 설치하세요.`, `저장소를 만들었지만 GitHub App이 이 저장소에 접근할 수 없습니다. App 설치 설정에서 이 저장소를 추가하세요.`, `설치 설정 열기`.
- **새 REQ**(대리 경로일 때만): 폼 위 안내 `저장소 쓰기 권한이 없어 GitHub App이 대신 PR을 만듭니다. 작성자로 회원님이 기록됩니다.`
- **검토 화면 [수정]**(대리 경로일 때만): 편집기 위 같은 안내 한 줄.
- **검토 상세**(§6.6): `{login}이(가) GitHub App으로 대신 만든 변경 요청입니다`.
- 오류 문구는 §6.7.
- 외부 링크는 새 탭(`target="_blank" rel="noreferrer"`)과 ↗ 표시(기존 링크 스타일).

## 8. 설정·배포 **[결정]** (NFR-5)

### 8.1 환경변수

| 변수 | OAuth 모드 | App 모드 | 설명 |
|---|:-:|:-:|---|
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | ✅ | ✅ | OAuth App 또는 GitHub App의 Client ID·secret |
| `GITHUB_APP_ID` | | ✅ | 있으면 App 모드. 숫자. JWT `iss` |
| `GITHUB_APP_PRIVATE_KEY` | | ✅ | PEM 내용(`\n` 이스케이프 또는 base64) |
| `GITHUB_APP_SLUG` | | ✅ | 설치 링크·봇 작성자 판단용. 영문 소문자·숫자·`-` |
| `AUTH_SECRET`, `APP_BASE_URL`, `VCS_PROVIDER`, `GITHUB_API_URL`, `GITHUB_OAUTH_URL` | | | 지금과 같다 |

- `.env.example`, `README.md`(환경변수 표, App 모드 설명, 단일 프로세스 전제), 가이드 `02-github-app.md`·`03-environment.md`를 갱신한다. 가이드 02 §6-4의 "`x-pm-requested-by`에 기록"은 §6.5에 맞게 "`x-pm-author`와 `Co-authored-by`"로 고친다. 03에 `GITHUB_APP_SLUG`를 추가한다. 가이드 02 §2 권한 표는 실제 구현에서 쓰는 API와 맞는지 확인하고 고친다(`/user/installations` 계열은 추가 권한 불필요).
- 비밀키는 모듈 최상위에서 읽지 않고 필요할 때 `env()`로 읽는다(클라이언트 번들 유입 방지). 비밀키·토큰을 다루는 모듈은 `import "server-only"`를 쓴다 **[제안]**.

## 9. 테스트

### 9.1 단위(vitest)

- env: 모드 판정, App 변수 누락·형식 오류, 비밀키 `\n`·base64 처리.
- JWT: 테스트 안에서 `generateKeyPairSync`로 만든 키로 서명하고 공개키로 검증(헤더, `iat`/`exp`/`iss`).
- 토큰 교환·refresh 응답 파싱(만료 필드 있음/없음, HTTP 200 + `error`, `bad_refresh_token` → 인증 오류, 5xx → 일시 오류).
- single-flight: 같은 refresh token 동시 호출 → 실제 refresh 1회, 60초 안 재호출 → 같은 결과, 실패는 남지 않음.
- proxy 판단 함수(갱신 필요 여부, matcher 제외 경로), `next` 경로 검증.
- 세션 봉인 크기 4KB 이하.
- installations 목록 합치기(여러 설치, 중복, 페이지네이션, `permissions` 없음).
- `can()`: §6.1 조합 전부(모드 × 역할 × 권한 × 행위 × 작성자 여부) — `via` 포함. 대리 경로에서 남의 REQ 수정 거부(`본인이 작성한 요청만 수정할 수 있습니다`).
- 서비스 클라이언트: 설치 없음·발급 실패 → `VcsServiceUnavailableError`, 요청 본문의 범위 좁히기, 오류 메시지에 비밀 없음.
- `createRequest`·`editDocument` 대리 경로(가짜 `VcsClient` 두 개: 읽기용·쓰기용): 쓰기는 서비스 클라이언트로만, `x-pm-author` = 사용자, 모든 커밋 메시지의 `Co-authored-by`, Issue·PR 본문의 작성자 줄, 거부 시 서비스 클라이언트를 만들지 않음, 발급 실패 시 아무것도 만들지 않음.
- PR 본문 작성자 줄 파싱(봇일 때만 신뢰).

### 9.2 E2E mock 확장

- **App 모드 앱 인스턴스**: 같은 빌드를 App 모드 환경변수로 한 번 더 띄운다(예: :3101) **[구현자]**. 비밀키는 Playwright 설정 로드 시 `generateKeyPairSync`로 만들고 공개키를 mock에 넘긴다(저장소에 키 파일을 두지 않는다). 기존 spec은 OAuth 인스턴스(:3100), 새 spec은 App 인스턴스에서 돈다. `npm run test:e2e` 한 번으로 둘 다 돈다.
- mock(4a):
  - App Client ID로 온 토큰 교환에 `ghu_`/`ghr_` 토큰과 `expires_in`·`refresh_token_expires_in`을 준다. PKCE 검증.
  - `grant_type=refresh_token`: 새 쌍을 주고 이전 refresh token과 이전 UAT를 무효화(1회용). refresh 횟수를 셀 수 있게 한다(`/__mock/state` 등).
  - `GET /user/installations`, `GET /user/installations/{id}/repositories`(사용자 권한 `permissions` 포함, 페이지네이션).
  - App 토큰 사용 시 설치되지 않은 저장소는 404.
  - mockControl(이름 **[구현자]**): UAT 수명 짧게(예: `token-lifetime`), UAT 즉시 무효화(`revoke-user-token`), refresh 실패(`refresh-fail`), 설치 구성(`installations`: 없음 / 선택 저장소 목록 / 전체).
- mock(4b):
  - `GET /repos/{o}/{r}/installation`, `POST /app/installations/{id}/access_tokens`(JWT를 공개키로 검증, `repositories`·`permissions` 범위 기록), 설치 토큰(`ghs_`)으로 한 쓰기는 작성자를 봇(`{slug}[bot]`, GraphQL에서는 `{slug}`)으로 기록.
  - mockControl `installation-token-fail`.
  - 새 사용자: read 권한 client(예: `grace`) **[구현자]**. 기존 E2E 수치가 바뀌지 않게 App 전용 저장소 fixture에 두거나, 기존 저장소에 넣어도 수치가 안 바뀌는지 확인한다.

### 9.3 E2E 시나리오 (스크린샷 `docs/e2e-test/72`부터)

- 4a: App 로그인 → 설치된 저장소만 목록 / 설치 0개 → 설치 안내 / 토큰 수명이 짧을 때 화면 이동을 계속해도 재로그인 없음 + refresh 1회 / UAT 무효화 후 이동 → 401 보조 경로로 갱신되어 원래 화면 유지 / refresh 실패 → `/login?error=expired` 안내 / 설치되지 않은 저장소 URL → 404 + 설치 안내 / 저장소 생성: 설치 없는 계정 후보 제외 + 안내, 선택 설치 계정에서 생성 후 접근 불가 안내.
- 4b: read 권한 client가 새 REQ 등록 → 안내 문구 → 검토 화면 이동, 검토 목록·상세 작성자가 client, mock 기록상 PR·커밋 작성자가 봇이고 커밋 메시지에 `Co-authored-by`, front-matter `x-pm-author` / 같은 client가 검토 중 자기 REQ 수정 / owner가 그 PR 수락 → 병합 / 병합된 REQ를 client가 수정 → 봇 수정 PR + 검토 상세 대리 안내 줄 / 설치 토큰 발급 실패 → 오류 문구, 아무것도 안 만들어짐 / read 권한 client가 남의 REQ 검토 화면에서 [수정] 비활성 + `본인이 작성한 요청만 수정할 수 있습니다` / read 권한 developer(client 아님)는 여전히 `저장소 쓰기 권한이 없습니다` / OAuth 모드의 read client는 기존처럼 거부(기존 E2E로 확인).
- 기존 E2E는 문구가 바뀐 단언만 갱신하고 지우지 않는다.

## 10. 제약 (hand-off §3 요약)

- 호스팅 서비스 API는 서버에서만. 화면·도메인 코드는 `@/lib/vcs`만 import(ESLint). GitHub App 구현은 `src/lib/vcs/github/`. `lib/pm`은 `lib/write`를 import하지 않는다.
- 앱 DB 없음. 예외는 §4.3 refresh single-flight(60초)뿐이다. 설치 토큰은 캐시하지 않는다.
- 토큰은 서버 쿠키 세션에만(설치 토큰은 세션에도 없음). 권한 판단은 서버에서 같은 `can()`으로 다시 한다.
- OKF: `type` 필수, 앱 필드 `x-pm-`, 모르는 키·본문 보존.
- Next 16: `cacheComponents: true`, 동적 데이터는 `<Suspense>` 안, iron-session은 `connection()` 뒤. proxy는 Node 런타임. Server Action `(_prev, form)`.
- UI: shadcn base-nova, 한국어, `aria-busy`, 낙관적 UI 없음, 키보드·스크린리더.
- Git: 작성자 benggri, 우리 커밋에 `Co-authored-by` 없음, 경로 명시 stage, `.env.local` 읽기 금지, push는 사용자 확인. 기존 파일 재포맷 금지.
- 새 의존성 없음(JWT는 `node:crypto`).

## 11. 검토한 접근 방식

### 11.1 OAuth App과 GitHub App의 공존 **[사용자-수정 2026-12-18]**

| 안 | 내용 | 장단점 | 결정 |
|---|---|---|---|
| A. App으로 완전 전환 | OAuth 코드 삭제 | 경로 하나로 단순 / 로컬 개발에도 App·비밀키 필요, 기존 E2E 97개를 App 흐름으로 옮겨야 함 | |
| **B. 환경변수로 모드 선택** | `GITHUB_APP_ID` 유무 | 위험 적고 로컬 개발 쉬움, 기존 E2E 유지 / 목록·권한 판단에 분기 | **선택** |

### 11.2 토큰 갱신 위치 **[사용자-수정 2026-12-18]**

| 안 | 내용 | 장단점 | 결정 |
|---|---|---|---|
| **A. proxy에서 미리 갱신 + 401 보조** | 만료 10분 전 proxy가 갱신, 401이면 session-expired route가 갱신 후 복귀 | 화면 끊김 없음, Server Action 입력 유실 거의 없음 / proxy·single-flight 추가 | **선택** |
| B. 401에서만 갱신 | refresh route 왕복 | 코드 최소 / 8시간마다 깜빡임, 제출 순간 만료 시 입력 유실 | |
| C. 매 요청 토큰 확인 | — | 비용만 늘고 A보다 나은 점 없음 | 제외 |

### 11.3 대리 작성 범위 **[사용자-수정 2026-12-18]**

| 안 | 내용 | 결정 |
|---|---|---|
| **좁게** | REQ 추가·수정만. INIT §5.4 문구와 같음. 권한 경계가 분명 | **선택** |
| 넓게 | `work.status`까지. 보드 저장이 봇 커밋이 되어 변경자가 커밋 메시지에만 남음 | |

### 11.4 설치 토큰 캐시 **[제안]**

- 캐시 없이 매번 발급(선택): 드문 작업이고 원칙에 맞다. 발급 API 호출 2회가 추가될 뿐이다.
- 프로세스 메모리 캐시(1시간): 호출은 줄지만 토큰이 메모리에 오래 남고 원칙의 예외가 늘어난다.

### 11.5 저장소 생성 후 설치 범위 **[사용자-수정 2026-12-18]**

- 안내만(선택), 자동 추가, App 모드에서 생성 숨기기 중 안내만. 대화 중 "자동 추가 API는 UAT로 호출할 수 없다"고 설명했으나 조사 결과 UAT로도 가능하다(저장소 admin 필요). 또 App이 설치된 계정에서 UAT로 만든 저장소는 App이 자동으로 접근한다. 그래서 안내는 생성 직후 접근이 안 될 때만 보이며, 결정(안내만)은 그대로 둔다.

## 12. 구현자에게 남긴 사항 **[구현자]**

- proxy에서 iron-session을 여는 방법(`getIronSession(req.cookies…)` 또는 `sealData`/`unsealData` 직접 사용)과 요청 쿠키 헤더 교체 방식.
- Server Action 요청 판별 방법과 refresh 실패 시 처리(§4.2).
- App 모드 앱 인스턴스를 Playwright에서 띄우는 방식(두 번째 `webServer`, 빌드 한 번), spec을 인스턴스에 배정하는 방식(project별 `testMatch`·`baseURL`).
- mockControl 이름, read 권한 client 사용자 이름과 fixture 위치.
- `toWriteError`에서 App 권한 부족 문구로 바꾸는 위치.
- 4a·4b 계획 안의 태스크 분할.
