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
