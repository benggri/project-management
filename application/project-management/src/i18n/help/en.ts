import type { HelpBody } from "./ko";

export const helpEn: HelpBody = {
  title: "Help",
  intro:
    "This app reads the docs/ folder of your repository and shows progress from requirement to release on one screen. Every status lives in the repository documents; the app is the window for reading and writing them.",
  sections: {
    "track-request": {
      title: "See how far your request has come",
      body: [
        "After you submit a request (REQ), follow its progress like this. Sign in and open the repository where you submitted it.",
        "",
        "1. Open the **Dashboard**. If you are a client or business unit, you will see a **My REQ progress** card. Each REQ you wrote gets one line with its current status, the number of requirements, tasks and tests so far, and whether it has been released.",
        "2. A request that has not been accepted yet appears on the same card as an item with a review badge. It starts as **In review**, changes to **Changes requested** when something needs fixing, and to **Approved · awaiting merge** once approved and waiting to be merged. Select the item to open the review screen.",
        "3. Open the REQ document. **Linked documents** lets you follow the FR/NFR and tasks that came out of this REQ. **Issues and PRs** holds the links to this request's GitHub issue and pull request.",
        "4. In **Traceability** on the dashboard, you can read one row from REQ to FR/NFR, task progress, passing tests and release.",
        "5. To comment, open the document from the **In review** list and write in **Comments**. Once the REQ is accepted and merged it leaves that list, so continue the discussion on the GitHub issue under **Issues and PRs**.",
        "",
        "What each progress status means is explained in [Status values](#glossary-statuses).",
        "",
        "**Getting notified of changes** — the app has no notifications of its own. When you submit a REQ, the app creates one GitHub issue and one pull request, so open the link under **Issues and PRs** and Subscribe on GitHub, or Watch the repository. Comments and status changes then reach you through GitHub notifications or email.",
      ].join("\n"),
    },
    overview: {
      title: "At a glance",
      body: [
        "A requirement moves through **request → FR/NFR split → approval → breakdown → development → testing → release**. The progress cards at the top of the dashboard show how many items sit at each stage.",
        "",
        "- **Request**: a client, business user or teammate submits a REQ. A REQ pull request and a GitHub issue are created together, and the owner accepts it by merging the pull request.",
        "- **Split and approval**: a manager splits the REQ into functional (FR) and non-functional (NFR) requirements, and the owner approves them.",
        "- **Breakdown and development**: approved FRs become epics, stories and tasks, each with an assignee.",
        "- **Testing and release**: QA records test results and files a bug when one fails. Once everything passes, the work goes into a release.",
        "",
        "The repository documents are always the source of truth. If someone edits a document outside the app, the screens show it as it is.",
      ].join("\n"),
    },
    roles: {
      title: "Guide by role",
      body: [
        "What you can do depends on your role in the repository's role file (members.md) and your GitHub permission. One person can hold several roles. When something is not allowed, the button is disabled and the reason is shown next to it.",
        "",
        "Read the section for your role below.",
      ].join("\n"),
    },
    "roles-owner": {
      title: "Owner",
      body: [
        "The decision maker for requirements (for example PO or PM).",
        "",
        "- Writes and edits REQs, and can write one on behalf of a requester without a GitHub account.",
        "- **Accepts** REQs, **approves** or **rejects** FR/NFRs, and comments, all from the review list.",
        "- Writes releases and edits the role file.",
        "- The **Awaiting approval** list on the dashboard is the first thing to handle.",
      ].join("\n"),
    },
    "roles-manager": {
      title: "Manager",
      body: [
        "Turns requirements into work that can be done (for example PM, PL or TA).",
        "",
        "- **Splits** accepted REQs into FR/NFRs and **breaks down** approved FRs into epics, stories and tasks.",
        "- Assigns tasks to people and layers, and can move a status up to testing.",
        "- Writes tests, records results and files bugs.",
        "- Writes releases and edits the role file. Can also write a REQ on someone's behalf.",
      ].join("\n"),
    },
    "roles-developer": {
      title: "Developer",
      body: [
        "Builds the assigned work (for example Frontend, BFF or Backend).",
        "",
        "- Finds assigned work in **My assignments** on the dashboard and moves its status on the work board. You can only change tasks assigned to you, and only up to testing.",
        "- Done is set by QA after checking the test results.",
        "- Owners, managers, developers, QA, clients and business units can submit a REQ request and leave comments. A stakeholder without a role cannot.",
      ].join("\n"),
    },
    "roles-qa": {
      title: "QA",
      body: [
        "Checks quality through tests.",
        "",
        "- Starts from **Awaiting test** on the dashboard. Writes tests and records each run as pass or fail.",
        "- Files a bug when a test fails, then moves the task to done and the bug to closed once the fix is confirmed.",
      ].join("\n"),
    },
    "roles-client": {
      title: "Client and business unit",
      body: [
        "Brings in needs and follows progress (client, business-unit).",
        "",
        "- Submits a REQ with **New request**, and can edit the REQs you wrote yourself.",
        "- Follows progress on the **My REQ progress** card on the dashboard. The steps are at the top of this page, in [See how far your request has come](#track-request).",
        "- Can comment on the review screen. You do not need to know Git or code.",
        "- A stakeholder without a registered role needs an owner to assign one first.",
      ].join("\n"),
    },
    screens: {
      title: "Guide by screen",
      body: "Each screen is described by what it shows and what you can do there. Everyday button and field usage is not covered. The ? button on a screen brings you straight to the matching part of this guide.",
    },
    "screen-login": {
      title: "Sign in",
      body: "Sign in with your GitHub account. The app asks for repository read and write access so requests and reviews can be kept as pull requests. This help page is available before you sign in. If your session expires, sign in again.",
    },
    "screen-repos": {
      title: "Repositories",
      body: "Lists the repositories your account can reach and where the app is installed. Narrow the list with search, then select a repository to open its dashboard. If a repository is missing, check that the GitHub App is installed on it.",
    },
    "screen-repo-new": {
      title: "New repository",
      body: "Creates a repository to manage with docs/ documents and sets up the starting structure (index.md, members.md, requirements/ and so on). You are registered as the owner.",
    },
    "screen-dashboard": {
      title: "Dashboard",
      body: [
        "The first screen of a repository, showing overall progress.",
        "",
        "- **Progress stages**: counts from requirement to release.",
        "- **My work**: a list that fits your role (My assignments, Awaiting test, Awaiting approval, My REQ progress).",
        "- **Traceability**: follow REQ through FR/NFR, tasks, tests and release.",
        "- **Work**: find epics, stories and tasks by type, status and assignee.",
        "- **Charts**, **Warnings** and **Members**.",
        "",
        "The data is as of the time it was loaded. Reload the page for the latest.",
      ].join("\n"),
    },
    "screen-board": {
      title: "Work board",
      body: "Shows tasks, bugs and tests in status columns. Filter down to your own items and a type. Move a card or use its menu to change status or assignee, then save to apply. Moves you are not allowed to make are blocked with a reason.",
    },
    "screen-reviews": {
      title: "In review",
      body: "Lists document changes (pull requests) that are not merged yet: new requests, splits and edits waiting for a decision. The columns are Document, Type, Status (In review, Changes requested, Approved · awaiting merge and so on), Labels, Author and Last updated. Only the Document column sorts, and there is no search or filter. Select a document to open the review screen.",
    },
    "screen-review-detail": {
      title: "Review screen",
      body: [
        "Shows a change together with its discussion.",
        "",
        "- Read the document being changed at the top.",
        "- Leave questions or change requests in **Comments**. A rejection needs its reason written as a comment.",
        "- Owners accept, approve or reject. If a document changes after approval, it is marked as needing approval again.",
      ].join("\n"),
    },
    "screen-doc": {
      title: "Document details",
      body: [
        "Shows one document's content, status and connections.",
        "",
        "- **Linked documents**: what this document points to, what points to it, and its children.",
        "- **Issues and PRs** and the issue comments.",
        "- Depending on your permission you will see buttons to edit, change status, assign, record a test result, and replace or retire.",
        "- A banner at the top tells you when a change is in review or the document is replaced or retired.",
      ].join("\n"),
    },
    "screen-request-new": {
      title: "New request",
      body: "Submits a REQ. Write a title and body, submit, and a REQ pull request and a GitHub issue are created before you land on the review screen. Owners and managers can write on behalf of a requester who has no GitHub account and enter their name.",
    },
    "screen-split": {
      title: "Split into FR/NFR",
      body: "Divides an accepted REQ into functional (FR) and non-functional (NFR) requirement documents. Give each item a type, title and body, create the pull request, and an owner approves it. Managers do this.",
    },
    "screen-breakdown": {
      title: "Break down",
      body: "Splits an approved FR into epics, stories and tasks (or ops tasks). Pick existing epics and stories or create new ones, and give each task a layer and an assignee. Managers do this.",
    },
    "screen-test-new": {
      title: "New test",
      body: "Creates a test document that verifies a task or requirement. Afterwards, record pass or fail for each run under Record result on the document page. QA and managers do this.",
    },
    "screen-bug-new": {
      title: "New bug",
      body: "Files a problem found in testing as a bug. Select the related story; notes from a failed test may be filled in for you. QA and managers do this.",
    },
    "screen-release-new": {
      title: "New release",
      body: "Bundles the work to ship into a release document. Enter a date and a Git tag, and owner/name if the tag lives in another repository. Once the tag is found, the release can be set to Released. Owners and managers do this.",
    },
    "screen-members": {
      title: "Edit roles",
      body: "Sets each member's role and a developer's layers. Saving opens a pull request that changes the role file (members.md). Someone who is not a repository collaborator shows as no access, and someone without a role shows as role required.",
    },
    "screen-lifecycle": {
      title: "Replace or retire",
      body: "Replaces a document you no longer use with another one, retires it, or restores a retired one. The change goes up as a pull request and takes effect once an owner approves it. Until then, a pending banner shows on the document.",
    },
    glossary: {
      title: "Glossary",
      body: "Words you will meet often on screen.",
    },
    "glossary-types": {
      title: "Document types",
      body: [
        "- **REQ**: the original requirement from a client.",
        "- **FR**: a functional requirement. **NFR**: a non-functional requirement such as performance or security.",
        "- **Epic**: a large group. **Story**: a piece of value from the user's side. **Task**: the unit developers build. **Ops task**: operational work such as deployment or configuration.",
        "- **Test**: a verification document with run results. **Bug**: a defect found. **Release**: a bundle shipped together.",
      ].join("\n"),
    },
    "glossary-statuses": {
      title: "Status values",
      body: [
        "- **Draft**: being written, not yet sent for review.",
        "- **Accepted**: the owner has taken the request (REQ) on.",
        "- **Approved**: the owner has confirmed an FR/NFR. Work is then broken down from it.",
        "- **In review**, **Changes requested**, **Rejected**: under review, needs fixes, or not accepted.",
        "- **To do**, **In progress**, **Review**: a task that has not started, is being built, or is being code-reviewed.",
        "- **Testing**: development is finished and QA is checking.",
        "- **Done**: QA has finished checking.",
        "- **Planned**, **Released**: a release that is scheduled, or actually shipped.",
      ].join("\n"),
    },
    "glossary-badges": {
      title: "Badges",
      body: [
        "- **Change in review**: a pull request that changes this document is open.",
        "- **Approved before the last change**: the document changed after approval, so it needs another look.",
        "- **Approved · awaiting merge**: approved, only the merge is left.",
        "- **Tag found / No tag / Cannot verify**: whether the release's Git tag exists.",
        "- **Replaced** and **Retired**: no longer the current document.",
      ].join("\n"),
    },
    "glossary-roles": {
      title: "Role names",
      body: [
        "- **Owner**: approves and decides.",
        "- **Manager**: splits, breaks down and assigns.",
        "- **Developer**: builds.",
        "- **QA**: tests.",
        "- **Client** and **business unit**: submit requests and follow progress.",
        "- **Stakeholder**: waiting for a role to be registered.",
      ].join("\n"),
    },
    "glossary-proxy": {
      title: "Written on behalf",
      body: "A request an owner or manager wrote for a requester who has no GitHub account. The requester's real name is recorded in the document, and a pull request created by the app through the GitHub App ends with an author line.",
    },
  },
  flow: [
    "A client, business user or teammate writes the request",
    "A manager splits it and an owner approves",
    "A manager breaks it down and assigns, developers build",
    "QA tests and files a bug when a test fails",
    "An owner or manager bundles it into a release",
  ],
};
