# Plan 4 인계 문서 — GitHub App 전환과 대리 작성

> 새 세션에서 Plan 4를 바로 시작할 수 있도록 현재 상태, 범위, 규칙, 열린 질문을 정리한다.
> 작성: 2026-12-18. 기준 커밋: `9c1b723` (main, origin에 push됨). Plan 3(3a·3b) 완료 직후.

## 0. 새 세션에서 이렇게 시작한다

새 세션의 첫 메시지 예시:

```
/superpowers:brainstorming @benggri/project-management/docs/requirements/2026-12-18/03/hand-off-plan4.md
이 인계 문서대로 Plan 4를 시작해주세요.
```

진행 순서는 Plan 2·3과 같다.

1. **brainstorming**
   - 이 문서와 §1의 문서를 읽는다.
   - §5의 열린 질문을 사용자와 정리한다. **첫 질문은 OAuth App과 GitHub App의 공존 방식(§5-1)**이다.
   - Plan 4는 기존 요구사항 문서(WRITE, WORK) 범위 밖이다. 그래서 **새 요구사항 문서**를 만든다. 예: `docs/requirements/2026-12-18/03/APP.md`. 근거는 INIT FR-A1, FR-A4, FR-R1, §5.4 "커밋 주체", NFR-5, NFR-6이다.
   - builder-check subagent의 검토와 사용자 승인을 받은 뒤 커밋한다.
2. **writing-plans**
   - 분할하면 `docs/superpowers/plans/2026-12-18-app-4a.md`처럼 단위마다 작성한다.
   - 형식은 `docs/superpowers/plans/2026-12-18-work-3b.md`를 따른다(Global Constraints, Review Focus, Interfaces 블록).
3. **실행**: 사용자는 2a~3b에서 모두 **Subagent-driven** 방식을 선택했다. 같은 방식으로 진행하되, 다시 확인한다. §6의 운영 메모를 참고한다.
4. **마무리**
   - Playwright E2E와 스크린샷을 갱신한다.
   - 최종 리뷰에서 나온 **사소한 이슈까지 모두 수정**한다. 이번 계획의 일을 다음 단계로 넘기지 않는다(사용자가 여러 번 강조).
   - 사용자에게 **한국어로** 짧게 보고한다. "제가 정한 사항(Ruling)" 목록을 비용과 함께 보여준다. push 전에 묻는다.

## 1. 먼저 읽을 문서

| 문서 | 이유 |
|---|---|
| `docs/requirements/2026-12-17/01/INIT.md` | **Plan 4 요구사항의 원천.** §5.1 FR-A1(GitHub App, 초기 OAuth App), FR-A4(세션 만료), §5.2 FR-R1(App이 설치된 저장소 목록), §5.4 커밋 주체(설치 토큰 PR + 요청자 front-matter·`Co-authored-by`), NFR-5(self-hosted, App ID·비밀키는 환경변수), NFR-6 표(UAT, 설치 토큰, installations) |
| `docs/requirements/2026-12-17/04/WRITE.md` | §2.1에서 Plan 4로 넘긴 항목, §4 쓰기 기반(오류 처리, 충돌, 보호 브랜치, 중간 실패), §11 2a·2b 구현 결과 |
| `docs/requirements/2026-12-18/02/WORK.md` | Plan 3 요구사항. §2.1 제외 항목, §3 권한(행위별 역할·GitHub 권한) |
| `docs/requirements/2026-12-17/02/UI.md` | UI 규칙(토큰, 접근성, 한국어 문구) |
| `docs/superpowers/plans/2026-12-18-work-3b.md` | 가장 최근 계획 형식 |
| `docs/requirements/2026-12-18/02/hand-off-plan3.md` | Plan 3 인계. §2에 2b까지 만든 것의 목록이 있다 |
| GitHub 공식 문서 | GitHub App 사용자 액세스 토큰(만료·refresh), 설치 액세스 토큰(JWT 서명), `GET /user/installations`, `GET /user/installations/{id}/repositories`. 구현 전에 최신 내용을 확인한다(research agent 활용) |

## 2. 현재 상태 (Plan 1 ~ **Plan 3b 완료**)

- **앱 위치**: `application/project-management`. `npm run dev`로 :3001에서 띄운다.
  - worktree를 쓰지 않고 main에서 직접 작업한다(사용자 지시).
  - Next 16 API는 `node_modules/next/dist/docs/`에서 확인한다.
- **테스트**: 모두 통과한다.
  - vitest 635개, lint, `tsc --noEmit`, build
  - Playwright E2E 97개(`dashboard` 26, `write` 17, `write-2b` 16, `work-3a` 23, `work-3b` 15)
  - 스크린샷은 `docs/e2e-test/01~71`. Plan 4는 **72번부터** 쓴다.
  - 컴포넌트 테스트 한 파일만 jsdom을 쓴다(devDependency `jsdom`, 파일 단위 지정).
- **인증의 현재 모습**(Plan 4가 바꿀 곳)
  - OAuth App 하나만 쓴다. `src/lib/env.ts`: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `AUTH_SECRET`(32자 이상), `APP_BASE_URL`, `VCS_PROVIDER`(github만), 선택 `GITHUB_API_URL`, `GITHUB_OAUTH_URL`. `.env.example`에 같은 목록이 있다.
  - 로그인 경로: `src/app/api/auth/login/route.ts`, `src/app/api/auth/callback/github/route.ts`, `src/lib/vcs/github/oauth.ts`(`createGithubOAuth`, `exchangeCode`).
  - 세션: `src/lib/session.ts`, iron-session 쿠키 `pm_session`. `SessionData { provider, tokens: TokenSet, login, oauthState }`.
  - `TokenSet { accessToken, refreshToken?, expiresAt? }`: **refresh 필드는 이미 있지만 쓰는 곳이 없다.** 401은 `VcsAuthError`이고, 화면은 재로그인으로 안내한다(mockControl `expire`).
  - 저장소 목록: `client.ts` `listRepositories()`가 `/user/repos?affiliation=owner,collaborator,organization_member`를 쓴다. installations 기반이 아니다.
  - 저장소 생성: `repos.ts`가 `/user/repos` 또는 `/orgs/{org}/repos`를 쓴다(2b).
  - `src/lib/with-vcs.ts`: 세션 토큰으로 `VcsClient`를 만드는 진입점.
- **쓰기 권한과 역할**(`src/lib/pm/permissions.ts`)
  - `can(action, ctx)`가 역할과 GitHub 권한(중립 등급 `read | write | admin`)을 함께 본다. 서버 Server Action에서 같은 함수로 다시 확인한다.
  - `request.create`는 client·business-unit을 포함하지만 **GitHub write 권한이 필요**하다(INIT §5.4 초기 OAuth 단계 결정). Plan 4가 풀어야 할 제약이다.
  - 읽기 전용 사용자는 상세 화면에서 `저장소 쓰기 권한이 없습니다` 한 줄을 본다(`editRefusal`).
- **쓰기 흐름**(`src/lib/write/`): 요청 PR(`requests.ts`), 분리(`split.ts`), 승인·반려(`decide.ts`), 역할 파일 PR(`members.ts`), 골격(`skeleton.ts`), 저장소 생성(`repos.ts`), 직접 커밋(`direct.ts` `commitOrPropose`, 보호 시 `pm:direct` PR), 보드(`board.ts`), 분해(`breakdown.ts`), 상세 편집(`doc-edit.ts`), TEST(`tests.ts`), BUG(`bugs.ts`), RELEASE(`releases.ts`), Issue 댓글(`conversation.ts`, `comment.ts`). 공통: `result.ts`(메시지 상수), `assignment.ts`, `context.ts`, `revalidate.ts`.
- **Plan 3에서 만든 것**(요약)
  - 3a: 문서 상세(읽기), 분해(Epic·Story·Task·OPS 생성 + 할당, 한 커밋), 작업 보드(dnd-kit 칸반, 키보드 대안, `aria-live`, [저장] 시 한 커밋), 상태 전이 표(`lib/pm/transitions.ts`), 저장 충돌 처리, `commitOrPropose` 첫 사용.
  - 3b: 문서 상세 편집(제목·본문·상태·담당자·레이어, 충돌 메시지 하나로 통일), Issue 댓글, TEST 작성·실행 결과 기록(본문 `## 실행 이력` 표 `일시 | 실행자 | 결과 | 메모`), BUG 등록, RELEASE 작성과 태그 확인 후 `released` 전환, 대시보드 맨 위 "내 할 일".
- **E2E mock**(`e2e/mock-github/`)
  - 저장소: `acme/app`, `acme/empty`, `acme/large`, `acme/secret`(404), `acme/forbidden`(403), 상태 저장소 `acme/write`, `acme/blank`, `acme/work`.
  - 사용자(`MockViewer`): alice(owner), bob(manager), carol(client), dave(developer), erin(읽기 전용. acme/work에서는 qa 역할), frank(qa).
  - `mockControl`: `expire`, `reset`, `commits-fail`, `viewer`, `conflict-next-commit`, `protect-merge`, `protect-branch`, `set-field`, `seed-change-request`, `seed-tag`.
  - **아직 없는 것**: OAuth authorize/token 외의 GitHub App 흐름(UAT 만료·refresh, `/user/installations`, 설치 토큰 발급 `POST /app/installations/{id}/access_tokens`, JWT 검증). Plan 4에서 추가한다.

## 3. 반드시 지킬 규칙 (Plan 2·3과 같다)

- **대화**: 사용자에게는 **항상 한국어로** 답한다(Plan 3에서 영어 답변을 지적받았다). 짧게 답한다.
- **Git**
  - 작성자는 `benggri <benggri@gmail.com>`(설정되어 있음).
  - **`Co-authored-by` 트레일러를 넣지 않는다**(우리 커밋에 한해서. 앱이 대리 커밋에 넣는 트레일러는 Plan 4의 기능이다).
  - 경로를 명시해서 stage한다.
  - push는 사용자에게 묻고 한다.
- **비밀 정보**
  - `application/project-management/.env.local`은 **읽지도, 커밋하지도 않는다.**
  - GitHub App 비밀키(PEM)는 환경변수로만 받는다. 저장소·로그·오류 메시지·클라이언트 번들에 남기지 않는다. 테스트용 키는 테스트 안에서 생성한다.
  - 설치 토큰은 서버 메모리에서만 쓰고 세션 쿠키에 넣지 않는다.
- **아키텍처**
  - 호스팅 서비스 API는 서버에서만 호출한다.
  - 화면·도메인 코드는 `@/lib/vcs`만 import한다(ESLint가 강제). App·설치 토큰도 중립 개념("대리 작성용 서비스 토큰", INIT NFR-6 표)으로 인터페이스에 추가하고, GitHub 구현은 `src/lib/vcs/github/`에 둔다.
  - `lib/pm`은 `lib/write`를 import하지 않는다(순수 도메인).
  - 특정 저장소·조직 이름을 하드코딩하지 않는다(NFR-5).
- **데이터**
  - 앱 DB·캐시 없이 매번 GitHub에서 읽는다. 설치 토큰 캐시가 필요하면 프로세스 메모리 수준으로 제한하고 근거를 요구사항 문서에 남긴다.
  - 토큰은 서버 쿠키 세션에만 둔다.
  - 권한 판단은 서버에서 같은 `can()`으로 다시 한다. 클라이언트 값은 서버에서 다시 검증한다.
- **OKF**: `type` 필수, 앱 필드는 `x-pm-` 접두어, 계층은 폴더로만, **모르는 키와 본문 보존**.
- **Next 16**
  - `cacheComponents: true`라서 동적 데이터는 `<Suspense>` 안에 둔다. iron-session은 `connection()` 뒤에 연다.
  - React 19 폼 액션은 비제어 필드를 초기화한다. 실패해도 입력이 남아야 하는 폼은 제어 상태로 만든다.
  - Server Action 시그니처는 `(_prev, form)`, owner/repo는 hidden input. 쓰기 후 `revalidatePath("/repos/[owner]/[repo]", "layout")`.
- **UI**: shadcn base-nova, 한국어 문구, 상태 토큰 색, 진행 중 `aria-busy` + 비활성화, 낙관적 UI 없음, 키보드·스크린리더 지원.
- **중간 실패**: 이미 만든 것은 지우지 않고 무엇까지 됐는지 링크와 함께 보여준다(WRITE §4.5).
- **E2E**
  - `npm run test:e2e`가 mock(:4010)과 앱(:3100)을 빌드한 뒤 실행한다(workers=1).
  - 스크린샷은 `shot()`으로 `docs/e2e-test/`에 찍는다. 내용이 실제로 바뀐 것만 커밋하고, 렌더링 잡음은 `git restore docs/e2e-test`로 되돌린다.
- **서식**: prettier 설정이 없다. 기존 스타일(폭 ~120)을 따르고, **기존 파일을 다시 포맷하지 않는다.**

## 4. Plan 4 범위 (INIT·WRITE §2.1·WORK §2.1)

| 기능 | 근거 | 요약 |
|---|---|---|
| GitHub App 로그인(UAT) | INIT FR-A1 | GitHub App의 사용자 액세스 토큰으로 로그인한다. 만료되는 토큰(8시간)과 refresh token(6개월)을 다룬다 |
| 토큰 갱신과 세션 만료 | INIT FR-A4 | 만료 전이나 401에서 refresh로 갱신하고 세션을 다시 쓴다. refresh도 실패하면 지금처럼 재로그인으로 안내한다 |
| installations 기반 저장소 목록 | INIT FR-R1, NFR-6 | `GET /user/installations` + 설치별 저장소로 "App이 설치된 저장소"만 보여준다. 설치가 없으면 설치 안내(App 설치 링크)를 보여준다 |
| 설치 토큰 대리 작성 | INIT §5.4 커밋 주체, WRITE §2.1 | 쓰기 권한 없는 client·business-unit의 REQ 등록(추가·수정)은 App 설치 토큰으로 `pm:` PR을 만든다. 실제 요청자를 front-matter와 커밋 메시지 `Co-authored-by`에 기록한다 |
| 권한 판단 갱신 | INIT §2.1, §5.4 | `request.create`/`request.edit`에서 client·business-unit의 GitHub write 요구를 App 모드에서 풀고, 대리 작성 경로를 탄다. 다른 행위는 지금처럼 write가 필요하다 |
| 설정·배포 | INIT NFR-5 | App ID, 비밀키, client ID/secret, App slug(설치 링크용)를 환경변수로 받는다. self-hosted에서 배포처마다 App 하나. `.env.example`, README 갱신 |
| mock 확장 | — | §2의 "아직 없는 것"을 mock에 추가한다. UAT 만료 → refresh 성공/실패, 설치 0개, 설치 토큰 발급 실패를 흉내 내는 `mockControl` |

**구현 포인트**(Plan 3까지의 코드를 읽고 정리한 것):

- **VcsClient 경계**: 사용자 토큰 클라이언트와 서비스(설치) 토큰 클라이언트를 같은 `VcsClient` 인터페이스로 만들되, 생성 함수만 다르게 한다(`with-vcs.ts`에 대리 작성용 진입점 추가). 화면 코드는 어떤 토큰인지 몰라야 한다.
- **JWT 서명**: App JWT는 RS256이다. 새 의존성 없이 `node:crypto`로 만들 수 있는지 먼저 확인한다(의존성 추가는 사용자에게 묻는다).
- **요청자 기록**: front-matter에는 이미 `x-pm-author`와 `x-pm-requested-by`가 있다. 검토 상세(`reviews/[id]/page.tsx`)는 `x-pm-author`를 PR 작성자(`cr.author`)보다 먼저 쓴다. 대리 작성은 이 필드를 그대로 쓰는 것이 기본안이다(§5-4).
- **PR 작성자 표시**: 대리 PR은 작성자가 App 봇이 된다. 검토 목록(`review-list.tsx`의 `r.author`), 역할 PR 안내(`members-panel.tsx`, `members/edit`), 내 할 일 "내 REQ 진행"처럼 PR 작성자 login을 보여주거나 판단에 쓰는 곳을 찾아 front-matter 요청자를 우선하도록 바꾼다.
- **세션 크기**: iron-session 쿠키에 refresh token과 만료 시각이 추가된다. 쿠키 4KB 제한을 확인한다.
- **동시 갱신**: 한 페이지에서 여러 요청이 동시에 401을 받으면 refresh가 여러 번 일어날 수 있다(refresh token은 1회용). 갱신을 한 번으로 모으는 방법을 정한다.
- **E2E 시나리오**: App 로그인, 만료 후 자동 갱신(화면 유지), refresh 실패 시 재로그인 안내, 설치 없는 사용자의 설치 안내, 설치된 저장소만 목록에 표시, write 권한 없는 client의 REQ 등록 → 봇 PR + 요청자 front-matter + `Co-authored-by`, 그 PR을 manager가 승인·병합, 설치 토큰 발급 실패 시 오류 표시.

## 5. 열린 질문 (사용자와 정할 것, 중요한 순서)

1. **OAuth App과 GitHub App의 공존**: GitHub App으로 완전히 바꿀지, 환경변수로 둘 중 하나를 고르게 할지 정한다(로컬 개발·기존 배포 호환). 공존한다면 OAuth 모드에서는 대리 작성을 끄고 지금 동작을 유지한다.
2. **Plan 4 분할**: 제안은 다음과 같다.
   - **4a**: App 로그인(UAT) + refresh + installations 저장소 목록 + 설정·mock
   - **4b**: 설치 토큰 대리 작성(REQ 등록·수정) + 권한 갱신 + 요청자 표시
   - 다른 안: 한 계획으로 진행(4b가 4a 없이는 검증할 수 없으므로).
3. **대리 작성 범위**: REQ 추가만인가, REQ 수정·댓글·FR/NFR 의견까지인가? stakeholder 역할도 포함하는가? write 권한이 있는 client도 대리 경로를 타는가(아니면 본인 토큰)?
4. **요청자 기록 형식**: 기존 `x-pm-author`/`x-pm-requested-by` 중 무엇에 실제 요청자를 쓰는지, `Co-authored-by`에 쓸 이메일(GitHub noreply `ID+login@users.noreply.github.com`을 쓰려면 사용자 ID가 필요하다)을 정한다.
5. **설치 범위와 저장소 생성**: App이 설치되지 않은 조직에 저장소를 만들 때(2b 기능) 어떻게 하는가? 생성 후 설치 안내? App이 "All repositories"가 아닌 선택 설치일 때 새 저장소가 목록에 보이지 않는 문제를 어떻게 안내할지 정한다.
6. **권한 판단의 근거**: App 모드에서도 `GET /repos/{owner}/{repo}`의 `permissions`(사용자 권한)로 판단하는가? App 자체 권한(contents, pull requests, issues write)이 부족할 때의 오류 문구도 정한다.
7. **GitHub Enterprise Server**: `GITHUB_API_URL`로 GHES를 지원하는 현재 설정을 App 흐름에서도 유지하는가?
8. **문서 삭제·이동**(`superseded_by` 작성) UI: WRITE §2.1에서 "미정"으로 남긴 항목이다. Plan 4에 넣을지, 별도 계획으로 둘지 정한다.

## 6. Subagent-driven 운영 메모 (Plan 2·3에서 배운 것)

- **작업 공간**: `.superpowers/sdd/<plan>/`(git-ignored). 원장 `progress.md`에 Ruling과 태스크별 완료 줄을 남긴다. 계획이 끝나면 지운다(3a·3b 작업 공간은 지웠다).
- **모델**
  - implementer: `general-purpose`, sonnet급. 수정 라운드는 같은 에이전트에 `write_agent`로 보낸다.
  - task reviewer: sonnet급, sync.
  - 최종 전체 리뷰: opus급. 3b에서 Important 2건과 Minor 8건, 재리뷰에서 추가 6건을 찾았다.
  - 사용자가 "사소한 이슈까지 모두 해결"을 요구하므로 최종 리뷰 뒤 수정 라운드를 필요한 만큼 반복한다(3b는 4회).
- **dispatch에 넣을 것**
  - 이전 태스크 인터페이스를 짧게 적는다.
  - "E2E 스크린샷은 자기 번호만 커밋, 나머지는 `git restore docs/e2e-test`"
  - "기존 파일을 다시 포맷하지 않는다"
  - "작은 이슈도 수정 라운드에서 고친다"
  - "subagent를 띄우지 않는다"
- **controller 주의**: 수정 지시를 쓰기 전에 스펙을 다시 확인한다(2b에서 스펙과 반대로 지시한 적이 있다). 실행 중에 생긴 결정은 원장에 `Ruling:`으로 남기고 최종 보고에 비용과 함께 보여준다.
- **알려진 함정**
  - 이전 실행의 서버가 :4010/:3100을 잡고 있으면 E2E가 실패한다. PID로 종료한다(`pkill` 금지).
  - Next는 이전 경로 DOM을 숨긴 채 남긴다. E2E는 role 기반 locator를 쓴다.
  - `conflict-next-commit`은 다음 contents 읽기에서 소비된다. 화면을 띄운 뒤, 저장 직전에 켠다.
  - 보드 E2E(dnd-kit 키보드)는 `aria-live` 알림을 기다린 뒤 다음 키를 보낸다(3b에서 #22 경합 원인을 고쳤다).
  - DataGrid는 행을 가상화한다. 화면 밖 행으로 Tab 이동이 안 될 수 있다(2b에서 수용).
  - erin은 acme/work에서 qa 역할이 있다. 그 저장소에서 "새 멤버 추가" 후보로 erin을 쓸 수 없다.
- **Plan 3에서 수용하고 남긴 항목**(필요하면 Plan 4 최종 리뷰에서 함께 본다)
  - 다른 `pm:` PR(fork 포함)이 문서를 바꾸고 있으면 그 문서를 잠근다(드물게 불필요한 잠금).
  - 커밋 충돌 시 계획한 번호를 모두 사용한 것으로 보고 다음 번호를 쓴다(번호에 빈칸이 생길 수 있다).
  - 본문에 `### 실행 이력`(레벨 3)만 있으면 실행 이력으로 보지 않고 `## 실행 이력`을 새로 추가한다.
  - 한글만 있는 제목은 slug 없이 `BUG-002.md`처럼 ID만 쓴다.
  - 분해 화면의 담당자 오류는 WORK §5.2에 따라 `잘못된 요청입니다`를 유지한다(다른 화면은 `담당자를 후보에서 고르세요`).
  - mock 서버 `server.ts`에 `main`이 하드코딩되어 있다(테스트 전용, 동작 영향 없음).

## 7. 이후 계획 (참고)

| Plan | 범위 |
|---|---|
| 미정 | 문서 삭제·이동(`superseded_by` 작성) UI(WRITE §2.1). §5-8에서 Plan 4에 넣지 않으면 여기 남는다 |
| 미정 | 멀티테넌트 공개 App 전환(NFR-5), GitHub 외 호스팅 서비스 구현체(NFR-6) |
