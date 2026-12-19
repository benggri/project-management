# Project Management

요구사항 하나가 들어와서 배포될 때까지 지금 어디쯤 왔는지 보여 주는 웹 대시보드입니다.

데이터는 따로 DB에 넣지 않고 GitHub 저장소의 `docs/` 폴더에 Markdown 파일로 저장합니다. 그래서 앱을 지워도 기록은 저장소에 그대로 남고, 앱 없이 git이나 에디터로 문서를 고쳐도 됩니다.

![대시보드](docs/e2e-test/03-dashboard-acme-app.png)

## 왜 만들었나

택배는 송장 번호만 있으면 지금 어디 있는지 조회할 수 있습니다. 그런데 소프트웨어 요청은 그게 잘 안 됩니다. 고객은 "그거 언제 돼요?"라고 물어야 하고, 물어볼 때마다 누군가 Jira, Slack, 스프레드시트를 뒤져서 답을 찾아야 합니다.

이 앱에서는 요청을 등록하면 `REQ-001` 같은 번호가 붙고, 이후에 생기는 요구사항, 개발 작업, 테스트, 배포가 전부 그 번호에 연결됩니다. 요청한 사람은 대시보드만 열면 진행 상황을 직접 볼 수 있습니다.

요즘은 사람뿐 아니라 AI 에이전트도 코드와 문서를 고칩니다. 앱만 아는 DB에 상태를 넣어 두면 에이전트는 그걸 볼 수 없습니다. 그래서 모든 상태를 저장소 문서에 두고, 사람이든 앱이든 에이전트든 같은 파일을 읽고 쓰게 했습니다.

```mermaid
flowchart LR
    P["고객, 관리자, 개발자, QA"] -- 웹 화면 --> APP["Project Management 앱"]
    APP -- 읽기/쓰기 --> REPO[("GitHub 저장소<br/>docs/")]
    DEV["개발자"] -- git, 에디터 --> REPO
    AI["AI 에이전트"] -- 파일 수정 --> REPO
```

## 일하는 순서

```mermaid
flowchart LR
    A["요청<br/>REQ"] --> B["요구사항 분리<br/>FR / NFR"]
    B --> C["승인"]
    C --> D["작업 분해<br/>에픽, 스토리, 작업"]
    D --> E["개발"]
    E --> F["테스트"]
    F -- 실패 --> G["버그 등록"]
    G --> E
    F -- 통과 --> H["배포<br/>릴리스"]
```

1. 고객이나 현업 담당자가 요청(REQ)을 씁니다. 앱이 GitHub에 PR과 Issue를 같이 만들어 줍니다. GitHub 계정이 없는 사람의 요청은 관리자가 대신 등록할 수 있습니다.
2. 중간 관리자가 요청을 기능 요구사항(FR)과 비기능 요구사항(NFR)으로 나누고, 관리자가 승인합니다.
3. 승인된 요구사항은 에픽, 스토리, 작업으로 쪼개서 담당 개발자를 정합니다.
4. 개발자는 작업 보드에서 카드를 옮기면서 상태를 바꿉니다.
5. QA가 테스트 결과를 기록합니다. 실패하면 버그로 등록하고 다시 개발로 돌아갑니다.
6. 다 통과하면 릴리스로 묶고 Git 태그를 적습니다. 앱이 그 태그가 실제로 있는지 확인합니다.

## 역할

누가 어떤 역할인지는 저장소의 `docs/members.md`에 적습니다. 한 사람이 여러 역할을 가져도 됩니다.

| 역할 | 하는 일 |
|---|---|
| 고객, 현업 | 요청 등록, 진행 확인, 의견 남기기 |
| 관리자 (PO, PM) | 요청 수락, 요구사항 승인/반려 |
| 중간 관리자 (PM, PL, TA) | 요구사항 분리, 작업 분해, 담당자 지정 |
| 개발자 | 맡은 작업 개발, 상태 변경 (testing까지) |
| QA | 테스트 결과 기록, 버그 등록, 작업 완료 처리 |

권한이 없는 기능은 버튼이 비활성화되고 왜 안 되는지 옆에 같이 나옵니다.

## 고객 입장에서 진행 상황 보기

로그인해서 요청을 올린 저장소를 열면 대시보드에 "내 REQ 진행" 카드가 있습니다. 내가 쓴 요청마다 지금 상태, 연결된 작업과 테스트 개수, 배포 여부가 한 줄씩 나옵니다.

아직 수락 전인 요청에는 "검토 중", "수정 요청", "승인됨 · 병합 대기" 같은 표시가 붙습니다. 요청 문서를 클릭하면 그 요청에서 나온 요구사항과 작업을 차례로 따라갈 수 있습니다.

앱에는 알림 기능이 없습니다. 변경될 때 알림을 받고 싶으면 문서 화면의 Issue 링크를 눌러 GitHub에서 Subscribe 해 두면 됩니다.

사용법이 헷갈리면 화면 곳곳에 있는 `?` 버튼을 누르거나, 위쪽 메뉴의 "도움말"을 보면 됩니다. 도움말은 로그인 안 해도 볼 수 있습니다.

![도움말](docs/e2e-test/93-help-ko.png)

## 언어

화면은 한국어와 영어 두 가지입니다. 위쪽에서 바꿀 수 있고, 한 번 고르면 브라우저에 저장됩니다. 사람이 직접 쓴 요청이나 의견은 번역하지 않고 쓴 언어 그대로 보여 줍니다.

## 관리 대상 저장소의 문서 구조

문서는 [OKF(Open Knowledge Format) v0.3](https://github.com/open-knowledge-format/open-knowledge-format) 형식을 따릅니다.

```
docs/
├─ index.md            저장소 설명
├─ members.md          역할
├─ requirements/       REQ, FR, NFR
├─ development/epic/   에픽 > 스토리 > 작업, 버그, 운영 작업
├─ test/               테스트와 실행 기록
└─ release/            릴리스
```

몇 가지 규칙이 있습니다.

- 상하위 관계는 폴더 구조로만 표현합니다.
- 앱이 쓰는 필드는 `x-pm-`으로 시작합니다.
- 앱이 문서를 수정할 때 모르는 필드는 지우지 않고 그대로 둡니다.
- 형식이 깨진 문서나 끊어진 링크가 있어도 앱은 멈추지 않고 경고만 띄웁니다.

## 개발 환경

앱 코드는 `application/project-management`에 있습니다. Node.js 24와 GitHub OAuth App(또는 GitHub App)이 있어야 합니다.

```bash
cd application/project-management
npm install
cp .env.example .env.local   # 값 채우기
npm run dev                  # http://localhost:3001
```

환경 변수랑 GitHub App 모드 설명은 [앱 README](application/project-management/README.md)에, GitHub App 만드는 방법은 [docs/guideline/github-app](docs/guideline/github-app/)에 있습니다.

사용한 기술은 Next.js 16 (App Router), React 19, TypeScript, shadcn/ui 정도입니다. 별도 백엔드 서버, DB, 캐시는 없습니다. GitHub API는 서버 쪽에서만 호출하고, 나중에 GitLab 같은 다른 서비스도 붙일 수 있도록 `src/lib/vcs` 안에 감싸 두었습니다.

### 테스트

```bash
npm test            # Vitest
npm run test:cov    # 커버리지 (95% 안 되면 실패)
npm run test:e2e    # Playwright, GitHub 목 서버로 실행
npm run lint
npm run sonar       # 로컬 SonarQube (localhost:9000, SONAR_TOKEN 필요)
```

E2E를 돌리면 화면 캡처가 `docs/e2e-test/`에 저장됩니다. 기능이 실제로 어떻게 생겼는지 궁금하면 이 폴더를 보는 게 가장 빠릅니다.

## 폴더

- `application/project-management/` 앱 소스와 테스트
- `docs/requirements/` 날짜별 요구사항과 단계별 인계 문서
- `docs/superpowers/plans/` 단계별 구현 계획
- `docs/guideline/` GitHub App 설정 방법
- `docs/e2e-test/` E2E 화면 캡처

기능을 왜 이렇게 만들었는지 궁금하면 `docs/requirements/`부터 읽어 보세요. 결정한 내용과 이유가 거기 적혀 있습니다.
