# Plan 1 — 기반 + GitHub 로그인 + 읽기 전용 대시보드 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** GitHub(OAuth App)으로 로그인한 사용자가 저장소를 골라, 그 저장소 `docs/`의 OKF 문서를 매번 GitHub API로 읽어 만든 요구사항 추적 대시보드를 볼 수 있게 한다.

**Architecture:** Next.js App Router 단일 앱. 화면은 `components/shared/ui` Facade만, 서버 코드는 서비스 중립 `lib/vcs` 인터페이스만 쓴다. GitHub 구현은 `lib/vcs/github`에만 있다. 문서 해석(OKF 파싱·링크·추적표)은 I/O 없는 순수 함수 `lib/pm`에 둔다.

**Tech Stack:** Next.js 16 (App Router, TypeScript), React 19, Tailwind 4, shadcn 4, iron-session 9 (암호화 쿠키 세션), yaml 2 (front-matter), Vitest 5 + msw 3 (GitHub API 모킹). GitHub API는 `fetch`로 직접 호출한다(Octokit 미사용 — 의존성 최소화와 ETag 제어).

**Spec:** `docs/requirements/2026-12-17/01/INIT.md`, `docs/guideline/github-app/`

### 전체 로드맵 (이 계획은 Plan 1)

INIT.md는 여러 하위 시스템을 담고 있어 계획을 나눈다. 각 계획은 단독으로 동작·테스트 가능하다.

| Plan | 범위 |
|---|---|
| **1 (이 문서)** | 스캐폴드, Facade, `lib/vcs`, OAuth 로그인, 저장소 선택·권한 확인, collaborators 대조, 문서 수집(Trees+GraphQL), OKF 파싱, 추적표 대시보드(읽기 전용) |
| 2 | 쓰기: REQ 등록(PR+Issue), FR/NFR 분리 PR, 승인·반려(`x-pm-review`, `verified`), 직접 커밋, 브랜치 보호 시 PR 우회, 충돌 처리, 열린 `pm:` PR 읽기, 저장소 생성·골격 초기화 |
| 3 | 개발·테스트·배포: Epic/Story/Task/OPS 생성·할당, 상태 전이 권한, TEST/BUG, RELEASE 작성, 역할별 첫 화면 |
| 4 | GitHub App 전환: UAT+refresh, 설치 토큰 대리 커밋, installations 기반 저장소 목록 |

## Global Constraints

- Next.js 최신 버전 (App Router). 저장소 호스팅 서비스 API 호출은 서버(Route Handler / Server Action / Server Component)에서만 한다.
- shadcn 컴포넌트는 `components/shared/ui`에서 re-export한다. `app`, `components`에서 shadcn 컴포넌트(`@/components/ui/*`)를 직접 import하는 것은 절대 금지(ESLint `no-restricted-imports`로 강제).
- `lib/vcs/github/**`는 `lib/vcs/**` 밖에서 import 금지(ESLint로 강제). 화면·도메인 코드는 `@/lib/vcs`만 쓴다 (NFR-6).
- 데이터는 매번 GitHub API로 읽는다. 앱 DB·캐시 서버 없음. 브랜치 HEAD SHA는 조건부 요청(ETag)으로 확인한다.
- 토큰은 서버에서만 다루고 암호화된 httpOnly 쿠키 세션에 저장한다. 쿠키: `httpOnly`, `Secure`(production), `SameSite=Lax`.
- OAuth scope: `repo read:org read:user`. 로그인 요청에 `state`를 쓰고 Callback에서 검증한다.
- 환경변수: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `AUTH_SECRET`(32자 이상), `APP_BASE_URL`, `VCS_PROVIDER`(기본 `github`).
- OKF: `type`만 필수. 앱 정의 필드는 `x-pm-` 접두어. 계층은 폴더로만 계산. 링크: `https:` 절대 URL, `/` 시작은 `docs/` 기준, 그 외는 파일 디렉터리 기준. `type` 없는 `.md`는 건너뛴다. 형식 오류·끊어진 링크는 경고만 내고 실패하지 않는다.
- 역할 코드: `stakeholder`(역할 미지정), `client`, `business-unit`, `owner`, `manager`, `developer`, `qa`.
- collaborators에 없음 → 접근 불가. collaborators에 있으나 역할 파일에 없음 → "역할 지정 필요". collaborators 목록은 write 이상 권한 사용자에게만 보여준다. 읽기 사용자는 `GET /repos/{o}/{r}`의 `permissions`로 자기 권한만 확인한다.
- 커밋 메시지에 `Co-authored-by` 트레일러를 넣지 않는다(이 저장소 규칙).

## Review Focus

1. **front-matter YAML이 깨졌거나 `type`이 없는 문서** — 대시보드는 열리고, 해당 파일은 경고 목록에 "front-matter 파싱 실패"로 표시된다. → Task 6 `parseDocument` 테스트 `malformed yaml yields warning`.
2. **`docs/`가 없거나 비어 있는 저장소** — 오류 대신 빈 상태 화면("docs/ 골격이 없습니다")을 보여준다. → Task 5 `readDocs returns empty snapshot when docs missing`, Task 9 빈 상태 렌더.
3. **토큰 만료·권한 철회(401)** — 세션을 지우고 `/login`으로 보낸다(500 아님). → Task 3 `VcsAuthError on 401`, Task 9 `withVcs` 테스트.
4. **문서가 100개 넘음 / Tree 응답 `truncated: true`** — GraphQL을 100개 단위로 나눠 읽고, truncated면 경고를 띄운다. → Task 5 `chunks graphql by 100`, `propagates truncated`.
5. **접근 권한 없는 저장소 URL 직접 입력(404)** — "접근 권한 없음" 화면, 다른 저장소 정보 노출 없음. → Task 4 `getRepository returns null on 404`, Task 9 렌더.

---

## File Structure

```
app/
  layout.tsx, page.tsx                     # / → 세션 있으면 /repos, 없으면 /login
  login/page.tsx
  api/auth/login/route.ts                  # GET: state 생성 → authorize redirect
  api/auth/callback/github/route.ts        # GET: state 검증 → 토큰 교환 → 세션 저장
  api/auth/logout/route.ts                 # POST: 세션 삭제
  repos/page.tsx                           # 저장소 목록
  repos/[owner]/[repo]/page.tsx            # 대시보드
components/
  ui/*                                     # shadcn 생성물 (직접 import 금지)
  shared/ui/index.ts                       # Facade re-export
  dashboard/summary-bar.tsx, trace-table.tsx, warnings-panel.tsx, members-panel.tsx
lib/
  env.ts                                   # 환경변수 검증
  session.ts                               # iron-session 래퍼
  vcs/types.ts                             # 중립 타입·인터페이스·에러
  vcs/index.ts                             # createVcsClient, getOAuthProvider
  vcs/github/http.ts                       # fetch + ETag
  vcs/github/oauth.ts                      # OAuthProvider 구현
  vcs/github/client.ts                     # VcsClient 구현
  vcs/github/permission.ts                 # GitHub 권한 → 중립 등급
  pm/okf.ts                                # parseDocument, resolveLink, docIdFromPath
  pm/members.ts                            # parseMembers, reconcileMembers
  pm/graph.ts                              # buildGraph, buildTraceRows, summarize
  pm/load-dashboard.ts                     # vcs + pm 조합 (서버 전용)
tests/                                     # 위 구조를 그대로 미러링 (*.test.ts)
  msw/server.ts                            # msw setupServer + 공통 핸들러 헬퍼
```

---

### Task 1: 스캐폴드, Facade, import 규칙

**Files:**
- Create: Next.js 프로젝트 일체(저장소 루트), `components/shared/ui/index.ts`, `vitest.config.ts`, `tests/msw/server.ts`, `tests/lint/import-rules.test.ts`, `.env.example`
- Modify: `eslint.config.mjs`, `package.json`(scripts), `.gitignore`

**Interfaces:**
- Produces: `@/components/shared/ui`에서 `Button, Card, CardHeader, CardTitle, CardContent, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, Badge, Alert, AlertTitle, AlertDescription, Avatar, AvatarImage, AvatarFallback` export. npm scripts `dev`, `build`, `lint`, `test`(= `vitest run`).

- [ ] **Step 1: 스캐폴드** — 루트에 `docs/`, `.git`이 있으므로 임시 폴더에 만들고 옮긴다.

```bash
cd /tmp && npx create-next-app@latest pm-scaffold --ts --eslint --tailwind --app --no-src-dir --import-alias "@/*" --use-npm --yes
rsync -a --exclude .git /tmp/pm-scaffold/ /home/chkim/workspaces/benggri/project-management/ && rm -rf /tmp/pm-scaffold
cd /home/chkim/workspaces/benggri/project-management
npx shadcn@latest init -d
npx shadcn@latest add button card table badge alert avatar
npm i iron-session yaml && npm i -D vitest msw
```

- [ ] **Step 2: Facade 작성** — `components/shared/ui/index.ts`에서 위 Produces 목록을 `@/components/ui/*`로부터 re-export.

- [ ] **Step 3: 실패하는 테스트 작성** — `tests/lint/import-rules.test.ts` (ESLint Node API `new ESLint()` + `lintText`)

```ts
it("blocks direct shadcn import outside facade", async () => {
  const [r] = await eslint.lintText(`import { Button } from "@/components/ui/button";\nexport const X = Button;\n`, { filePath: "app/x.tsx" });
  expect(r.messages.some(m => m.ruleId === "no-restricted-imports")).toBe(true);
});
it("allows shadcn import inside facade", async () => {
  const [r] = await eslint.lintText(`export { Button } from "@/components/ui/button";\n`, { filePath: "components/shared/ui/index.ts" });
  expect(r.messages.filter(m => m.ruleId === "no-restricted-imports")).toHaveLength(0);
});
it("blocks lib/vcs/github import outside lib/vcs", async () => {
  const [r] = await eslint.lintText(`import { x } from "@/lib/vcs/github/client";\nexport const y = x;\n`, { filePath: "lib/pm/graph.ts" });
  expect(r.messages.some(m => m.ruleId === "no-restricted-imports")).toBe(true);
});
```

- [ ] **Step 4: 실행해 실패 확인** — `npx vitest run tests/lint` → 첫·셋째 테스트 FAIL.

- [ ] **Step 5: `eslint.config.mjs`에 규칙 추가** — 전체에 `no-restricted-imports` patterns `["@/components/ui/*", "**/components/ui/*"]`(message: "Facade(@/components/shared/ui)를 사용하세요") 및 `["@/lib/vcs/github/*", "**/vcs/github/*"]`(message: "@/lib/vcs를 사용하세요"). override: `components/shared/ui/**`, `components/ui/**`는 첫 패턴 해제, `lib/vcs/**`는 둘째 패턴 해제.

- [ ] **Step 6: vitest 설정** — `vitest.config.ts`: `environment: "node"`, `@` alias → 루트, `setupFiles: ["tests/msw/server.ts"]`. `tests/msw/server.ts`: `setupServer()` export, `beforeAll(listen({ onUnhandledRequest: "error" }))`, `afterEach(resetHandlers)`, `afterAll(close)`. `package.json` `"test": "vitest run"`.

- [ ] **Step 7: 통과 확인** — `npm test && npm run lint && npm run build` → 모두 성공.

- [ ] **Step 8: `.env.example`** — Global Constraints의 환경변수 5개를 빈 값으로. `.gitignore`에 `.env*` 포함, `!.env.example`.

- [ ] **Step 9: Commit** — `git add -A && git commit -m "chore: scaffold Next.js app with shadcn facade and import rules"`

---

### Task 2: 중립 VCS 타입과 권한 매핑

**Files:**
- Create: `lib/vcs/types.ts`, `lib/vcs/github/permission.ts`, `tests/lib/vcs/github/permission.test.ts`

**Interfaces:**
- Produces (`lib/vcs/types.ts`):

```ts
export type Permission = "none" | "read" | "write" | "admin";
export interface RepoRef { owner: string; name: string }
export interface VcsUser { login: string; name: string | null; avatarUrl: string }
export interface RepoSummary extends RepoRef { fullName: string; private: boolean; defaultBranch: string; permission: Permission }
export interface Member { login: string; avatarUrl: string; permission: Permission }
export interface RawDoc { path: string; content: string }          // path: 저장소 루트 기준 ("docs/...")
export interface DocsSnapshot { commitSha: string | null; docs: RawDoc[]; truncated: boolean }
export interface TokenSet { accessToken: string; refreshToken?: string; expiresAt?: number }
export interface VcsClient {
  getViewer(): Promise<VcsUser>;
  listRepositories(): Promise<RepoSummary[]>;
  getRepository(repo: RepoRef): Promise<RepoSummary | null>;      // 404 → null
  listMembers(repo: RepoRef): Promise<Member[]>;                   // 403 → VcsForbiddenError
  readDocs(repo: RepoRef, branch: string): Promise<DocsSnapshot>;
  tagExists(repo: RepoRef, tag: string): Promise<boolean>;
}
export interface OAuthProvider {
  id: "github";
  authorizeUrl(params: { state: string; redirectUri: string }): string;
  exchangeCode(params: { code: string; redirectUri: string }): Promise<TokenSet>;
}
export class VcsAuthError extends Error {}       // 401
export class VcsForbiddenError extends Error {}  // 403
export const atLeast: (p: Permission, min: Permission) => boolean;
```

- `lib/vcs/github/permission.ts`: `toPermission(p: { admin?: boolean; maintain?: boolean; push?: boolean; triage?: boolean; pull?: boolean } | undefined): Permission` — admin→`admin`, maintain·push→`write`, triage·pull→`read`, 없음→`none`.

- [ ] **Step 1: 실패하는 테스트** — `permission.test.ts`

```ts
expect(toPermission({ admin: true, push: true, pull: true })).toBe("admin");
expect(toPermission({ maintain: true, push: true, pull: true })).toBe("write");
expect(toPermission({ push: true, pull: true })).toBe("write");
expect(toPermission({ triage: true, pull: true })).toBe("read");
expect(toPermission(undefined)).toBe("none");
expect(atLeast("write", "read")).toBe(true);
expect(atLeast("read", "write")).toBe(false);
```

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/lib/vcs` → FAIL (모듈 없음)
- [ ] **Step 3: 구현** — `types.ts`(위 그대로, `atLeast`는 순서 `none<read<write<admin` 비교), `permission.ts`
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(vcs): add provider-neutral types and GitHub permission mapping"`

---

### Task 3: GitHub HTTP(ETag)와 OAuth

**Files:**
- Create: `lib/vcs/github/http.ts`, `lib/vcs/github/oauth.ts`, `tests/lib/vcs/github/http.test.ts`, `tests/lib/vcs/github/oauth.test.ts`

**Interfaces:**
- Consumes: Task 2 `VcsAuthError`, `VcsForbiddenError`, `OAuthProvider`, `TokenSet`
- Produces:
  - `githubFetch<T>(token: string, path: string, init?: { method?: string; body?: unknown }): Promise<{ status: number; data: T | null; link: string | null }>` — base `https://api.github.com`, 헤더 `Authorization: Bearer`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`. GET이면 프로세스 메모리 Map(키 = sha256(token)+path, 최대 500개, 오래된 것부터 제거)에 `{etag, data}`를 두고 `If-None-Match`를 보낸다. 304면 저장된 data를 status 200으로 돌려준다. 401 → `VcsAuthError`, 403 → `VcsForbiddenError`, 404 → `{status:404, data:null}`, 그 외 4xx/5xx → `Error`.
  - `githubGraphql<T>(token: string, query: string): Promise<T>` — `POST /graphql`, `errors` 있으면 `Error`.
  - `githubOAuth: OAuthProvider` — authorize `https://github.com/login/oauth/authorize?client_id&redirect_uri&state&scope=repo read:org read:user`; exchange `POST https://github.com/login/oauth/access_token`(`Accept: application/json`), 응답 `error` 있으면 `VcsAuthError`.

- [ ] **Step 1: 실패하는 테스트** — msw 핸들러로

```ts
it("sends If-None-Match and returns cached data on 304", ...)   // 첫 응답 ETag "abc", 둘째 요청 헤더 If-None-Match === "abc" 확인, 304 → data 동일
it("throws VcsAuthError on 401", ...)
it("throws VcsForbiddenError on 403", ...)
it("returns null data on 404", ...)
it("authorizeUrl includes state, redirect_uri and scope", () => {
  const u = new URL(githubOAuth.authorizeUrl({ state: "s1", redirectUri: "http://localhost:3000/api/auth/callback/github" }));
  expect(u.searchParams.get("state")).toBe("s1");
  expect(u.searchParams.get("scope")).toBe("repo read:org read:user");
});
it("exchangeCode throws VcsAuthError on error response", ...)    // { error: "bad_verification_code" }
```

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/lib/vcs/github` → FAIL
- [ ] **Step 3: 구현** — `http.ts`, `oauth.ts`(client id/secret은 Task 7의 `env()`가 아직 없으므로 `process.env`를 직접 읽지 말고 `createGithubOAuth(cfg: { clientId: string; clientSecret: string }): OAuthProvider`로 만들고 테스트에서 주입)
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(vcs/github): add fetch with ETag and OAuth provider"`

---

### Task 4: GitHub 저장소·멤버 조회

**Files:**
- Create: `lib/vcs/github/client.ts`, `tests/lib/vcs/github/client.repo.test.ts`

**Interfaces:**
- Consumes: Task 2 types, Task 3 `githubFetch`, `toPermission`
- Produces: `createGithubClient(token: string): VcsClient` 중 `getViewer`, `listRepositories`, `getRepository`, `listMembers`, `tagExists` (readDocs는 Task 5)
  - `listRepositories`: `GET /user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member`, `Link` 헤더 기준 최대 5페이지.
  - `getRepository`: `GET /repos/{o}/{r}` → `permission = toPermission(data.permissions)`.
  - `listMembers`: `GET /repos/{o}/{r}/collaborators?per_page=100`(페이지네이션) → `permission = toPermission(c.permissions)`.
  - `tagExists`: `GET /repos/{o}/{r}/git/ref/tags/{tag}` → 200 true, 404 false.

- [ ] **Step 1: 실패하는 테스트**

```ts
it("getRepository maps permissions", ...)            // permissions {push:true,pull:true} → "write", defaultBranch "main"
it("getRepository returns null on 404", ...)
it("listMembers follows Link pagination", ...)       // 2페이지 합쳐 3명
it("listMembers throws VcsForbiddenError on 403", ...)
it("tagExists true on 200 / false on 404", ...)
```

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/lib/vcs/github/client.repo.test.ts` → FAIL
- [ ] **Step 3: 구현** — 페이지네이션은 `githubFetch`의 `link`(`rel="next"`)를 따른다
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(vcs/github): repository, member and tag queries"`

---

### Task 5: 문서 일괄 읽기 (Trees + GraphQL)

**Files:**
- Modify: `lib/vcs/github/client.ts`
- Create: `tests/lib/vcs/github/client.docs.test.ts`

**Interfaces:**
- Consumes: Task 3 `githubFetch`, `githubGraphql`
- Produces: `VcsClient.readDocs(repo, branch): Promise<DocsSnapshot>`

알고리즘:
1. `GET /repos/{o}/{r}/git/ref/heads/{branch}` → `object.sha` (ETag 덕분에 미변경 시 304). 404 → `{ commitSha: null, docs: [], truncated: false }`.
2. 프로세스 메모리 Map(commitSha → DocsSnapshot, 최대 50개)에 있으면 그대로 반환(커밋은 불변이므로 안전).
3. `GET /repos/{o}/{r}/git/trees/{sha}?recursive=1` → `type==="blob"`이고 `path`가 `docs/`로 시작하며 `.md`로 끝나는 항목. `truncated` 그대로 전달.
4. 100개씩 GraphQL:
```graphql
query { repository(owner:"o", name:"r") {
  f0: object(expression:"<sha>:docs/a.md") { ... on Blob { text } }
  f1: ...
} }
```
   (owner/name/path는 `JSON.stringify`로 escape)
5. `text`가 null(바이너리·과대)인 파일은 제외.

- [ ] **Step 1: 실패하는 테스트**

```ts
it("reads only docs/**/*.md blobs", ...)              // tree: docs/a.md, docs/x.png, src/b.md → GraphQL 요청에 docs/a.md만
it("chunks graphql by 100", ...)                       // 150개 → GraphQL 호출 2회, 결과 150개
it("propagates truncated", ...)                        // tree.truncated true → snapshot.truncated true
it("returns empty snapshot when docs missing", ...)    // tree에 docs/ 없음 → docs [], commitSha 존재
it("returns empty snapshot when branch missing", ...)  // ref 404 → commitSha null
it("reuses snapshot for same commit", ...)             // 두 번 호출 시 trees·graphql 각 1회
```

- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `npx vitest run tests/lib/vcs` PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(vcs/github): batch read docs via git trees and graphql"`

---

### Task 6: OKF 문서 파싱과 링크 해석

**Files:**
- Create: `lib/pm/okf.ts`, `tests/lib/pm/okf.test.ts`

**Interfaces:**
- Consumes: Task 2 `RawDoc`
- Produces:

```ts
export type DocType = "requirement" | "functional-requirement" | "non-functional-requirement" | "epic" | "story"
  | "task" | "bug" | "ops-task" | "test" | "release" | "members" | "index";
export interface ParsedDoc {
  path: string;                 // "docs/..."
  id: string | null;            // "TASK-002"
  type: string;                 // 알 수 없는 type도 보존
  title: string | null;
  status: string | null;        // x-pm-status
  fields: Record<string, unknown>;  // front-matter 전체 (모르는 키 보존)
  body: string;
  warnings: string[];
}
export function parseDocument(raw: RawDoc): ParsedDoc | null;   // type 없음 → null (건너뜀)
export function docIdFromPath(path: string): string | null;
export function resolveLink(fromPath: string, link: string): string | null;  // https → null(외부), 결과는 "docs/..." 정규화
export const STATUSES: Record<string, readonly string[]>;
```

- `docIdFromPath`: 파일명이 `^(REQ|FR|NFR|EPIC|STORY|TASK|BUG|OPS|TEST|RELEASE)-\d+`이면 그 접두어. `epic.md`/`story.md`면 부모 폴더명에서 같은 규칙.
- `STATUSES`: INIT.md 4.3 표 그대로 — requirement `draft,accepted,rejected` / functional·non-functional `draft,in-review,approved,changes-requested` / task `todo,in-progress,review,testing,done` / ops-task `todo,in-progress,done` / bug `open,in-progress,testing,closed` / test `draft,ready,passed,failed` / release `planned,released`. epic·story는 없음(계산).

- [ ] **Step 1: 실패하는 테스트**

```ts
it("parses front-matter and keeps unknown keys", ...)      // fields["x-other"] 보존, status "in-progress", id "TASK-002"
it("returns null for untyped markdown", ...)               // README.md (front-matter 없음)
it("malformed yaml yields warning", ...)                   // "---\ntype: [\n---" → ParsedDoc { type: "unknown" }, warnings[0]에 "front-matter 파싱 실패" 포함
it("unknown status yields warning", ...)                   // task status "doing" → warning
it("docIdFromPath handles epic.md", () => expect(docIdFromPath("docs/development/epic/EPIC-001-auth/epic.md")).toBe("EPIC-001"));
it("resolveLink bundle-root, relative, external", () => {
  expect(resolveLink("docs/test/TEST-001.md", "/requirements/functional/FR-001.md")).toBe("docs/requirements/functional/FR-001.md");
  expect(resolveLink("docs/requirements/functional/FR-001.md", "../REQ-001.md")).toBe("docs/requirements/REQ-001.md");
  expect(resolveLink("docs/a.md", "https://github.com/o/r/issues/1")).toBeNull();
  expect(resolveLink("docs/a.md", "../../etc/passwd")).toBeNull();   // docs/ 밖 → null
});
```

- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현** — front-matter는 첫 줄 `---`부터 다음 `---`까지, `yaml.parse`. 파싱 실패 시 `type: "unknown"` + 경고(Review Focus 1).
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(pm): OKF document parsing and link resolution"`

---

### Task 7: 환경변수·세션·로그인 라우트

**Files:**
- Create: `lib/env.ts`, `lib/session.ts`, `lib/vcs/index.ts`, `app/api/auth/login/route.ts`, `app/api/auth/callback/github/route.ts`, `app/api/auth/logout/route.ts`, `app/login/page.tsx`, `app/page.tsx`(덮어쓰기), `tests/app/auth.test.ts`

**Interfaces:**
- Consumes: Task 3 `createGithubOAuth`, Task 4·5 `createGithubClient`
- Produces:
  - `env(): { githubClientId: string; githubClientSecret: string; authSecret: string; appBaseUrl: string; vcsProvider: "github" }` — 누락·`AUTH_SECRET` 32자 미만이면 변수명을 담은 `Error`.
  - `interface SessionData { provider?: "github"; tokens?: TokenSet; login?: string; oauthState?: string }`
  - `getSession(): Promise<IronSession<SessionData>>` — cookieName `pm_session`, 옵션은 Global Constraints.
  - `getOAuthProvider(): OAuthProvider`, `createVcsClient(tokens: TokenSet): VcsClient` (`lib/vcs/index.ts`, `env().vcsProvider`로 분기)
  - 라우트: login(GET) → `oauthState = randomUUID()` 저장 후 302 authorize. callback(GET) → `state` 불일치·누락 시 302 `/login?error=state`, 성공 시 tokens·login 저장 후 302 `/repos`. logout(POST) → `session.destroy()` 후 302 `/login`.
  - redirectUri = `${appBaseUrl}/api/auth/callback/github`

- [ ] **Step 1: 실패하는 테스트** — 라우트 핸들러를 직접 호출(`next/headers` cookies는 `vi.mock`), GitHub은 msw

```ts
it("login stores state and redirects to github authorize", ...)
it("callback rejects mismatched state", ...)        // Location "/login?error=state", 토큰 교환 호출 없음
it("callback stores tokens and redirects to /repos", ...)
it("env throws naming missing variable", ...)       // GITHUB_CLIENT_ID 없음 → /GITHUB_CLIENT_ID/
```

- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현** — `/login` 페이지: Facade `Card` + "GitHub로 로그인" `Button`(href `/api/auth/login`), `?error=state`면 `Alert`. `/` : 세션 있으면 `/repos`, 없으면 `/login`으로 redirect.
- [ ] **Step 4: 통과 확인** — `npm test` PASS, `npm run lint` PASS
- [ ] **Step 5: 수동 확인** — `.env.local` 설정(가이드 `docs/guideline/github-app/01-oauth-app.md`) 후 `npm run dev`, 로그인 → `/repos`로 이동, 쿠키 `pm_session`이 HttpOnly인지 DevTools로 확인
- [ ] **Step 6: Commit** — `git commit -m "feat(auth): GitHub OAuth login with encrypted cookie session"`

---

### Task 8: 역할 파일과 멤버 대조

**Files:**
- Create: `lib/pm/members.ts`, `tests/lib/pm/members.test.ts`

**Interfaces:**
- Consumes: Task 6 `ParsedDoc`, Task 2 `Member`, `Permission`
- Produces:

```ts
export type Role = "stakeholder" | "client" | "business-unit" | "owner" | "manager" | "developer" | "qa";
export interface MemberEntry { login: string; roles: Role[]; layers: string[] }
export type MemberState = "active" | "no-access" | "role-required";
export interface ReconciledMember { login: string; roles: Role[]; layers: string[]; permission: Permission; state: MemberState; avatarUrl: string | null }
export function parseMembers(doc: ParsedDoc | undefined): { entries: MemberEntry[]; warnings: string[] };
export function reconcileMembers(entries: MemberEntry[], collaborators: Member[]): ReconciledMember[];
export function rolesOf(login: string, entries: MemberEntry[]): Role[];   // 없으면 ["stakeholder"]
```

- `members.md` 형식(INIT.md 10장 구현자 결정): `type: members`, `x-pm-members: [{ login, roles: [...], layers?: [...] }]`. 알 수 없는 role은 버리고 경고.
- 대조: entries에만 → `no-access`; collaborators에만 → roles `["stakeholder"]`, `role-required`; 둘 다 → `active`.

- [ ] **Step 1: 실패하는 테스트**

```ts
it("parses entries and drops unknown roles with warning", ...)
it("marks entry missing from collaborators as no-access", ...)
it("marks collaborator without entry as role-required stakeholder", ...)
it("rolesOf defaults to stakeholder", ...)
```

- [ ] **Step 2: 실패 확인** → **Step 3: 구현** → **Step 4: 통과 확인** (`npx vitest run tests/lib/pm/members.test.ts`)
- [ ] **Step 5: Commit** — `git commit -m "feat(pm): parse members file and reconcile with collaborators"`

---

### Task 9: 문서 그래프·추적표·대시보드

**Files:**
- Create: `lib/pm/graph.ts`, `lib/pm/load-dashboard.ts`, `lib/with-vcs.ts`, `tests/lib/with-vcs.test.ts`, `app/repos/page.tsx`, `app/repos/[owner]/[repo]/page.tsx`, `components/dashboard/summary-bar.tsx`, `components/dashboard/trace-table.tsx`, `components/dashboard/warnings-panel.tsx`, `components/dashboard/members-panel.tsx`, `tests/lib/pm/graph.test.ts`, `tests/lib/pm/load-dashboard.test.ts`

**Interfaces:**
- Consumes: Task 5 `readDocs`, Task 4 `getRepository`/`listMembers`/`tagExists`, Task 6, Task 7 `getSession`/`createVcsClient`, Task 8
- Produces:

```ts
// lib/pm/graph.ts
export interface DocGraph { docs: ParsedDoc[]; byPath: Map<string, ParsedDoc>; byId: Map<string, ParsedDoc>; parentOf(path: string): ParsedDoc | null; warnings: { path: string; message: string }[] }
export function buildGraph(docs: ParsedDoc[]): DocGraph;
export interface TraceRow {
  requirement: ParsedDoc;                 // FR 또는 NFR
  req: ParsedDoc | null;                  // x-pm-requirement가 가리키는 REQ
  approved: boolean;                      // x-pm-status === "approved"
  tasks: { total: number; done: number };
  tests: { total: number; passed: number; failed: number };
  releases: { id: string; tag: string | null; tagExists: boolean | null }[];
}
export function buildTraceRows(g: DocGraph, tagExists: Record<string, boolean>): TraceRow[];
export interface Summary { req: number; fr: number; nfr: number; approved: number; tasks: number; testsPassed: number; testsTotal: number; released: number }
export function summarize(g: DocGraph): Summary;

// lib/pm/load-dashboard.ts
export type DashboardResult =
  | { kind: "no-access" }
  | { kind: "empty"; repo: RepoSummary }
  | { kind: "ok"; repo: RepoSummary; summary: Summary; rows: TraceRow[]; warnings: { path: string; message: string }[]; members: ReconciledMember[] | null; truncated: boolean };
export async function loadDashboard(vcs: VcsClient, repo: RepoRef): Promise<DashboardResult>;
```

연결 규칙(링크 필드, 모두 `resolveLink`로 해석):
- FR/NFR → REQ: `x-pm-requirement`
- Task → FR/NFR: `x-pm-requirements`(배열); Task의 Epic/Story는 `parentOf`(폴더)
- TEST → FR/NFR: `x-pm-requirements`(배열); passed/failed는 `x-pm-status`
- RELEASE → FR/NFR: `x-pm-requirements`(배열), 태그 `x-pm-tag`
- 해석 결과가 그래프에 없으면 `warnings`에 `"끊어진 링크: <link>"`(Review Focus)
- `loadDashboard`: 브랜치는 `repo.defaultBranch`. `getRepository` null → `no-access`; `readDocs` 문서 0개 → `empty`; `atLeast(permission,"write")`일 때만 `listMembers`+`reconcileMembers`, 아니면 `members: null`; release 태그마다 `tagExists`(같은 태그 중복 호출 없음).

- [ ] **Step 1: 실패하는 테스트** — `graph.test.ts` (fixture: REQ-001, FR-001(approved, →REQ-001), NFR-001, EPIC-001/STORY-001 아래 TASK-001(done, →FR-001), TASK-002(in-progress, →FR-001,NFR-001), TEST-001(passed, →FR-001), TEST-002(failed, →FR-001), RELEASE-2026-12-01(planned, →FR-001, tag v1.2.0))

```ts
it("parentOf resolves story and epic from folders", ...)       // TASK-001 → STORY-001, STORY-001 → EPIC-001
it("builds trace row for FR-001", () => {
  const row = buildTraceRows(g, { "v1.2.0": true }).find(r => r.requirement.id === "FR-001")!;
  expect(row.req?.id).toBe("REQ-001");
  expect(row.tasks).toEqual({ total: 2, done: 1 });
  expect(row.tests).toEqual({ total: 2, passed: 1, failed: 1 });
  expect(row.releases).toEqual([{ id: "RELEASE-2026-12-01", tag: "v1.2.0", tagExists: true }]);
});
it("reports broken link as warning", ...)                       // TASK가 없는 FR-999 링크 → warnings 1건, 예외 없음
it("summarize counts", ...)                                     // { req:1, fr:1, nfr:1, approved:1, tasks:2, testsPassed:1, testsTotal:2, released:0 }
```

`load-dashboard.test.ts` (가짜 `VcsClient` 객체):

```ts
it("no-access when repository is null", ...)
it("empty when docs missing", ...)
it("members null for read permission", ...)          // listMembers 호출 안 됨
it("members reconciled for write permission", ...)
it("calls tagExists once per distinct tag", ...)
```

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/lib/pm` → FAIL
- [ ] **Step 3: 구현** `graph.ts`, `load-dashboard.ts`
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 화면 구현** (Facade만 사용)
  - 공통 헬퍼 `withVcs<T>(fn: (vcs: VcsClient) => Promise<T>): Promise<T>` (`lib/with-vcs.ts`): 세션 없음 → `redirect("/login")`; `VcsAuthError` → `session.destroy()` 후 `redirect("/login")`(Review Focus 3).
  - `/repos`: `listRepositories()`를 `Table`로(이름, 비공개 `Badge`, 권한). 행 클릭 → `/repos/{owner}/{repo}`.
  - `/repos/[owner]/[repo]`: `loadDashboard` 결과별 — `no-access`: `Alert` "이 저장소에 접근할 권한이 없습니다"; `empty`: `Alert` "docs/ 골격이 없습니다" + 가이드 문구; `ok`: `SummaryBar`(INIT.md 5.7 한 줄 요약 `REQ n → FR n / NFR n → 승인 n → Task n → 테스트 p/t 통과 → 배포 n`), `TraceTable`(열: 요구사항, 승인, 상위 REQ, Task done/total, TEST passed/total(실패 있으면 ❌), 배포·태그 ✔/✖), `WarningsPanel`(경고 + truncated 경고), `MembersPanel`(members가 null이 아니면; state별 `Badge`: active/접근 불가/역할 지정 필요).
  - 헤더: 로그인 사용자 login, 로그아웃 버튼(form POST `/api/auth/logout`).
- [ ] **Step 6: `withVcs` 테스트** — `tests/lib/with-vcs.test.ts`: `VcsAuthError`를 던지면 `session.destroy` 호출 + `redirect("/login")` 호출(`next/navigation` mock).
- [ ] **Step 7: 전체 확인** — `npm test && npm run lint && npm run build` 모두 성공
- [ ] **Step 8: 수동 확인** — 테스트용 저장소에 위 fixture와 같은 `docs/`를 올리고 `npm run dev` → 대시보드 FR-001 행이 `Task 1/2 · TEST 1/2 ❌ · RELEASE v1.2.0 ✔`로 보이는지, 깨진 front-matter 파일을 추가하면 경고만 늘고 화면이 유지되는지, 다른 계정의 비공개 저장소 URL은 "접근 권한 없음"인지 확인
- [ ] **Step 9: Commit** — `git commit -m "feat(dashboard): traceability dashboard from docs graph"`
