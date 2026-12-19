import { createHash } from "node:crypto";

const doc = (front: string[], body = "") => `---\n${front.join("\n")}\n---\n${body}\n`;

export const ACME_APP_DOCS: Record<string, string> = {
  "docs/index.md": "# acme/app 문서\n",
  "docs/members.md": doc(
    [
      "type: members",
      "x-pm-members:",
      "  - login: alice",
      "    roles: [manager]",
      "  - login: bob",
      "    roles: [developer]",
      "  - login: carol",
      "    roles: [qa]",
    ],
    "# 멤버",
  ),
  "docs/requirements/REQ-001-login.md": doc(["type: requirement", "x-pm-status: accepted"], "# 로그인 요구"),
  "docs/requirements/FR-001-login.md": doc(
    ["type: functional-requirement", "x-pm-status: approved", "x-pm-requirement: ./REQ-001-login.md"],
    "# 로그인 기능",
  ),
  "docs/requirements/NFR-001-perf.md": doc(
    ["type: non-functional-requirement", "x-pm-status: draft"],
    "# 응답 속도",
  ),
  "docs/epics/EPIC-001/epic.md": doc(["type: epic"], "# 인증 에픽"),
  "docs/epics/EPIC-001/STORY-001/story.md": doc(["type: story"], "# 로그인 스토리"),
  "docs/epics/EPIC-001/STORY-001/TASK-001-form.md": doc(
    [
      "type: task",
      "x-pm-status: done",
      "x-pm-layer: frontend",
      "x-pm-assignee: bob",
      "x-pm-requirements:",
      "  - /requirements/FR-001-login.md",
    ],
    "# 로그인 폼",
  ),
  "docs/epics/EPIC-001/STORY-001/TASK-002-api.md": doc(
    [
      "type: task",
      "x-pm-status: in-progress",
      "x-pm-layer: backend",
      "x-pm-assignee: alice",
      "x-pm-requirements:",
      "  - /requirements/FR-001-login.md",
      "  - /requirements/NFR-001-perf.md",
    ],
    "# 로그인 API",
  ),
  "docs/epics/EPIC-001/STORY-001/BUG-001-redirect.md": doc(
    ["type: bug", "x-pm-status: open", "x-pm-assignee: bob"],
    "# 리다이렉트 버그",
  ),
  "docs/tests/TEST-001-login-ok.md": doc(
    ["type: test", "x-pm-status: passed", "x-pm-requirements:", "  - /requirements/FR-001-login.md"],
    "# 로그인 성공",
  ),
  "docs/tests/TEST-002-login-fail.md": doc(
    ["type: test", "x-pm-status: failed", "x-pm-requirements:", "  - /requirements/FR-001-login.md"],
    "# 로그인 실패",
  ),
  "docs/releases/RELEASE-2026-12-01.md": doc(
    [
      "type: release",
      "x-pm-status: planned",
      "x-pm-tag: v1.2.0",
      "x-pm-requirements:",
      "  - /requirements/FR-001-login.md",
    ],
    "# 1.2.0 릴리스",
  ),
  "docs/releases/RELEASE-2026-12-15.md": doc(
    ["type: release", "x-pm-status: planned", "x-pm-requirements:", "  - /requirements/FR-001-login.md"],
    "# 1.3.0 릴리스",
  ),
  "docs/broken-note.md": "---\ntype: task\nx-pm-status: [unclosed\n---\n# 깨진 문서\n",
};

export const EXISTING_TAGS = new Set(["v1.2.0"]);

export const COLLABORATORS = [
  { login: "alice", permissions: { admin: true, push: true, pull: true } },
  { login: "bob", permissions: { admin: false, push: true, pull: true } },
  { login: "dave", permissions: { admin: false, push: false, pull: true } },
];

const pad = (n: number, w = 4) => String(n).padStart(w, "0");

// acme/large: FR 2000개, Task 5000개(Epic 10 × Story 5). 서버 시작 시 1회 생성한다.
export function buildLargeDocs(): Record<string, string> {
  const docs: Record<string, string> = { "docs/members.md": ACME_APP_DOCS["docs/members.md"] };
  const frStatus = ["draft", "in-review", "approved", "changes-requested"];
  for (let i = 1; i <= 2000; i++) {
    docs[`docs/requirements/FR-${pad(i)}.md`] = doc(
      ["type: functional-requirement", `x-pm-status: ${frStatus[i % 4]}`],
      `# 대량 기능 ${i}`,
    );
  }
  const taskStatus = ["todo", "in-progress", "review", "testing", "done"];
  const layers = ["frontend", "backend", "infra"];
  const people = ["alice", "bob"];
  for (let e = 1; e <= 10; e++) {
    const epicDir = `docs/epics/EPIC-${pad(e, 3)}`;
    docs[`${epicDir}/epic.md`] = doc(["type: epic"], `# 에픽 ${e}`);
    for (let s = 1; s <= 5; s++) {
      const storyDir = `${epicDir}/STORY-${pad(e * 10 + s, 3)}`;
      docs[`${storyDir}/story.md`] = doc(["type: story"], `# 스토리 ${e}-${s}`);
      for (let t = 1; t <= 100; t++) {
        const n = ((e - 1) * 5 + (s - 1)) * 100 + t;
        docs[`${storyDir}/TASK-${pad(n)}.md`] = doc(
          [
            "type: task",
            `x-pm-status: ${taskStatus[n % 5]}`,
            `x-pm-layer: ${layers[n % 3]}`,
            `x-pm-assignee: ${people[n % 2]}`,
            "x-pm-requirements:",
            `  - /requirements/FR-${pad(((n - 1) % 2000) + 1)}.md`,
          ],
          `# 대량 작업 ${n}`,
        );
      }
    }
  }
  return docs;
}

const bodyHash = (body: string) =>
  "sha256:" + createHash("sha256").update(body.replace(/\r\n/g, "\n").trim()).digest("hex");

export const WRITE_LOGINS = ["alice", "bob", "carol", "dave", "erin", "frank", "grace"] as const;
export type WriteLogin = (typeof WRITE_LOGINS)[number];

export const WRITE_COLLABORATORS: { login: string; permissions: Record<string, boolean> }[] = [
  { login: "alice", permissions: { admin: true, maintain: true, push: true, triage: true, pull: true } },
  { login: "bob", permissions: { admin: false, maintain: false, push: true, triage: true, pull: true } },
  { login: "carol", permissions: { admin: false, maintain: false, push: true, triage: true, pull: true } },
  { login: "dave", permissions: { admin: false, maintain: false, push: false, triage: false, pull: true } },
  { login: "erin", permissions: { admin: false, maintain: false, push: false, triage: false, pull: true } },
];

const FR_BODY = "# 카카오 로그인\n\n카카오 계정으로 로그인한다.";
const NFR_BODY = "# 응답 시간\n\n로그인 응답은 2초 이내여야 한다.";

export function buildWriteDocs(): Record<string, string> {
  return {
    "docs/index.md": doc(["type: index", "title: acme/write 문서"], "# acme/write 문서"),
    "docs/members.md": doc(
      [
        "type: members",
        "# 역할 목록",
        "x-pm-members:",
        "  - login: alice",
        "    roles: [owner]",
        "    x-note: 창업자",
        "  - login: bob",
        "    roles: [manager]",
        "  - login: carol",
        "    roles: [client]",
        "  - login: dave",
        "    roles: [developer]",
      ],
      "# 멤버",
    ),
    "docs/requirements/REQ-001-social-login.md": doc(
      ["type: requirement", "title: 소셜 로그인", "x-pm-status: accepted"],
      "# 소셜 로그인\n\n카카오로 로그인하고 싶습니다.",
    ),
    "docs/requirements/functional/FR-001-kakao-login.md": doc(
      [
        "type: functional-requirement",
        "title: 카카오 로그인",
        "x-pm-status: approved",
        "x-pm-requirement: /requirements/REQ-001-social-login.md",
        "x-pm-review:",
        "  result: approved",
        "  by: bob",
        "  at: 2026-12-17T10:00:00+09:00",
        `  body-hash: ${bodyHash(FR_BODY)}`,
      ],
      FR_BODY,
    ),
    "docs/requirements/non-functional/NFR-001-response-time.md": doc(
      [
        "type: non-functional-requirement",
        "title: 응답 시간",
        "x-pm-status: approved",
        "x-pm-requirement: /requirements/REQ-001-social-login.md",
        "x-pm-review:",
        "  result: approved",
        "  by: bob",
        "  at: 2026-12-17T10:00:00+09:00",
        `  body-hash: ${bodyHash("# 응답 시간\n\n로그인 응답은 1초 이내여야 한다.")}`,
      ],
      NFR_BODY,
    ),
  };
}

const perms = (admin: boolean, push: boolean) => ({ admin, maintain: admin, push, triage: push, pull: true });

export const WORK_COLLABORATORS: { login: string; permissions: Record<string, boolean> }[] = [
  { login: "alice", permissions: perms(true, true) },
  { login: "bob", permissions: perms(false, true) },
  { login: "carol", permissions: perms(false, true) },
  { login: "dave", permissions: perms(false, true) },
  { login: "frank", permissions: perms(false, true) },
  { login: "erin", permissions: perms(false, false) },
];

const FR1 = "/requirements/functional/FR-001-kakao-login.md";
const FR1_LINK = ["x-pm-requirements:", `  - ${FR1}`];
const TEST1 = "/test/TEST-001-kakao-login.md";
const STORY_DIR = "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao";

export function buildWorkDocs(): Record<string, string> {
  const task = (status: string | null, layer: string, assignee: string | null, extra: string[] = []) =>
    doc([
      "type: task",
      ...(status ? [`x-pm-status: ${status}`] : []),
      `x-pm-layer: ${layer}`,
      ...(assignee ? [`x-pm-assignee: ${assignee}`] : []),
      ...FR1_LINK,
      ...extra,
    ]);
  const frBody = "# 카카오 로그인\n\n카카오 계정으로 로그인한다.";
  const nfrBody = "# 응답 시간\n\n로그인 응답은 2초 이내여야 한다.";
  const review = (body: string) => [
    "x-pm-review:",
    "  result: approved",
    "  by: bob",
    "  at: 2026-12-17T10:00:00+09:00",
    `  body-hash: ${bodyHash(body)}`,
  ];
  return {
    "docs/index.md": doc(["type: index", "title: acme/work 문서"], "# acme/work 문서"),
    "docs/members.md": doc(
      [
        "type: members",
        "x-pm-members:",
        "  - login: alice",
        "    roles: [owner]",
        "  - login: bob",
        "    roles: [manager]",
        "  - login: carol",
        "    roles: [client]",
        "  - login: dave",
        "    roles: [developer]",
        "    layers: [frontend, backend]",
        "  - login: frank",
        "    roles: [qa]",
        "  - login: erin",
        "    roles: [qa]",
      ],
      "# 멤버",
    ),
    "docs/requirements/REQ-001-social-login.md": doc(
      ["type: requirement", "title: 소셜 로그인", "x-pm-status: accepted", "x-pm-author: carol"],
      "# 소셜 로그인\n\n카카오로 로그인하고 싶습니다.",
    ),
    "docs/requirements/functional/FR-001-kakao-login.md": doc(
      [
        "type: functional-requirement",
        "title: 카카오 로그인",
        "x-pm-status: approved",
        "x-pm-requirement: /requirements/REQ-001-social-login.md",
        ...review(frBody),
      ],
      frBody,
    ),
    "docs/requirements/functional/FR-002-naver-login.md": doc(
      [
        "type: functional-requirement",
        "title: 네이버 로그인",
        "x-pm-status: in-review",
        "x-pm-requirement: /requirements/REQ-001-social-login.md",
        "x-pm-issue: https://github.com/acme/work/issues/2",
      ],
      "# 네이버 로그인\n\n네이버 계정으로 로그인한다.",
    ),
    "docs/requirements/non-functional/NFR-001-response-time.md": doc(
      [
        "type: non-functional-requirement",
        "title: 응답 시간",
        "x-pm-status: approved",
        "x-pm-requirement: /requirements/REQ-001-social-login.md",
        "x-pm-issue: https://github.com/acme/work/issues/1",
        ...review(nfrBody),
      ],
      nfrBody,
    ),
    "docs/development/epic/EPIC-001-auth/epic.md": doc(["type: epic", "title: 인증", "x-pm-requirements:", `  - ${FR1}`], "# 인증"),
    [`${STORY_DIR}/story.md`]: doc(["type: story", "title: 카카오 로그인", "x-pm-requirements:", `  - ${FR1}`], "# 카카오 로그인"),
    [`${STORY_DIR}/task/TASK-001-login-button.md`]: task("todo", "frontend", "dave", [
      "x-pm-tests:",
      `  - ${TEST1}`,
      "x-note: 디자인 확정",
    ]),
    [`${STORY_DIR}/task/TASK-002-oauth-api.md`]: task("in-progress", "backend", "dave"),
    [`${STORY_DIR}/task/TASK-003-token-store.md`]: task("testing", "backend", "dave"),
    [`${STORY_DIR}/task/TASK-004-logout.md`]: task("review", "frontend", null),
    [`${STORY_DIR}/task/TASK-005-session.md`]: task("blocked", "backend", "dave"),
    [`${STORY_DIR}/ops-task/OPS-001-kakao-app.md`]: doc(
      ["type: ops-task", "x-pm-status: todo", "x-pm-assignee: bob", ...FR1_LINK],
      "# 카카오 앱 등록",
    ),
    [`${STORY_DIR}/bug/BUG-001-redirect.md`]: doc(
      ["type: bug", "x-pm-status: open", "x-pm-layer: backend", "x-pm-assignee: dave", "x-pm-tests:", `  - ${TEST1}`],
      "# 리다이렉트 오류",
    ),
    "docs/test/TEST-001-kakao-login.md": doc(
      ["type: test", "x-pm-status: ready", "x-pm-requirements:", `  - ${FR1}`],
      "# 카카오 로그인 테스트\n\n## 실행 이력\n\n| 일시 | 결과 | 실행자 |\n| --- | --- | --- |\n| 2026-12-16 | pass | frank |",
    ),
    "docs/release/RELEASE-2026-12-01.md": doc(
      [
        "type: release",
        "x-pm-status: planned",
        "x-pm-tag: v1.0.0",
        "x-pm-requirements:",
        `  - ${FR1}`,
        "x-pm-tasks:",
        `  - ${STORY_DIR.replace("docs", "")}/task/TASK-003-token-store.md`,
      ],
      "# 1.0.0 릴리스",
    ),
  };
}

// App 모드 전용 저장소(acme/app-proxy): alice만 쓰기 권한이 있고, 나머지는 read 권한이라 App이 대신 쓴다.
export const APP_PROXY_COLLABORATORS: { login: string; permissions: Record<string, boolean> }[] = [
  { login: "alice", permissions: { admin: true, maintain: true, push: true, triage: true, pull: true } },
  ...["carol", "erin", "grace"].map((login) => ({
    login,
    permissions: { admin: false, maintain: false, push: false, triage: false, pull: true },
  })),
];

export function buildAppProxyDocs(): Record<string, string> {
  return {
    "docs/index.md": doc(["type: index", "title: acme/app-proxy 문서"], "# acme/app-proxy 문서"),
    "docs/members.md": doc(
      [
        "type: members",
        "x-pm-members:",
        "  - login: alice",
        "    roles: [owner]",
        "  - login: carol",
        "    roles: [client]",
        "  - login: erin",
        "    roles: [developer]",
        "  - login: grace",
        "    roles: [client]",
      ],
      "# 멤버",
    ),
  };
}

export const LIFE_COLLABORATORS: { login: string; permissions: Record<string, boolean> }[] = [
  { login: "alice", permissions: perms(true, true) },
  { login: "bob", permissions: perms(false, true) },
  { login: "dave", permissions: perms(false, true) },
  { login: "frank", permissions: perms(false, true) },
  { login: "erin", permissions: perms(false, false) },
];

const LIFE_FR1 = "/requirements/functional/FR-001-login.md";
const LIFE_FR2 = "/requirements/functional/FR-002-logout.md";
const LIFE_STORY = "docs/development/epic/EPIC-001-auth/story/STORY-001-login";

// acme/life: 대체·폐기·되살리기 시나리오용 저장소. 폐기 문서(TASK-003·TASK-004)는 후보 제외 확인용이다.
export function buildLifeDocs(): Record<string, string> {
  const frBody = (n: number) => `# ${n === 1 ? "로그인" : "로그아웃"}\n\n${n === 1 ? "로그인한다." : "로그아웃한다."}`;
  const review = (body: string) => [
    "x-pm-review:",
    "  result: approved",
    "  by: bob",
    "  at: 2026-12-17T10:00:00+09:00",
    `  body-hash: ${bodyHash(body)}`,
  ];
  const fr = (n: number) =>
    doc(
      [
        "type: functional-requirement",
        `title: ${n === 1 ? "로그인" : "로그아웃"}`,
        "x-pm-status: approved",
        "x-pm-requirement: /requirements/REQ-001-login.md",
        ...review(frBody(n)),
      ],
      frBody(n),
    );
  const task = (title: string, front: string[]) => doc(["type: task", ...front], `# ${title}`);
  return {
    "docs/index.md": doc(["type: index", "title: acme/life 문서"], "# acme/life 문서"),
    "docs/members.md": doc(
      [
        "type: members",
        "x-pm-members:",
        "  - login: alice",
        "    roles: [owner]",
        "  - login: bob",
        "    roles: [manager]",
        "  - login: dave",
        "    roles: [developer]",
        "  - login: frank",
        "    roles: [qa]",
        "  - login: erin",
        "    roles: [client]",
      ],
      "# 멤버",
    ),
    "docs/requirements/REQ-001-login.md": doc(
      [
        "type: requirement",
        "title: 로그인 요구",
        "x-pm-status: accepted",
        "x-pm-author: erin",
        "x-pm-issue: https://github.com/acme/life/issues/1",
      ],
      "# 로그인 요구\n\n로그인하고 싶습니다.",
    ),
    "docs/requirements/functional/FR-001-login.md": fr(1),
    "docs/requirements/functional/FR-002-logout.md": fr(2),
    "docs/development/epic/EPIC-001-auth/epic.md": doc(["type: epic", "title: 인증"], "# 인증"),
    [`${LIFE_STORY}/story.md`]: doc(["type: story", "title: 로그인"], "# 로그인"),
    [`${LIFE_STORY}/task/TASK-001-form.md`]: task("로그인 폼", [
      "x-pm-status: in-progress",
      "x-pm-layer: frontend",
      "x-pm-assignee: dave",
      "x-pm-requirements:",
      `  - ${LIFE_FR1}`,
    ]),
    [`${LIFE_STORY}/task/TASK-002-logout.md`]: task("로그아웃 API", [
      "x-pm-status: todo",
      "x-pm-layer: backend",
      "x-pm-requirements:",
      `  - ${LIFE_FR2}`,
    ]),
    [`${LIFE_STORY}/task/TASK-003-old.md`]: task("옛 작업", [
      "x-pm-status: done",
      "status: deprecated",
      "superseded_by: /development/epic/EPIC-001-auth/story/STORY-001-login/task/TASK-002-logout.md",
    ]),
    [`${LIFE_STORY}/task/TASK-004-dropped.md`]: task("버린 작업", ["x-pm-status: todo", "status: deprecated"]),
    [`${LIFE_STORY}/bug/BUG-001-redirect.md`]: doc(
      ["type: bug", "x-pm-status: open", "x-pm-layer: backend"],
      "# 리다이렉트 오류",
    ),
    "docs/test/TEST-001-login.md": doc(
      ["type: test", "x-pm-status: ready", "x-pm-requirements:", `  - ${LIFE_FR1}`],
      "# 로그인 테스트",
    ),
    "docs/test/TEST-002-login-history.md": doc(
      ["type: test", "x-pm-status: ready", "x-pm-requirements:", `  - ${LIFE_FR1}`],
      "# 로그인 실행 기록\n\n## 실행 이력\n\n| 일시 | 실행자 | 결과 | 메모 |\n| --- | --- | --- | --- |\n| 2026-12-16 | frank | 통과 | 첫 실행 |",
    ),
  };
}
