# Project Management — UI 개선 요구사항

> 상태: 초안 v1 (2026-12-17) · 상위 문서: [01/INIT.md](../01/INIT.md) §5.7 대시보드, NFR-4
> 표기: **[결정]** 요청자가 정한 사항 · **[제안]** 작성자가 정한 사항(이의 있으면 수정) · **[구현자]** 구현자가 정할 사항

## 1. 목적과 배경

- Plan 1로 읽기 전용 대시보드가 동작하지만, 화면은 "텍스트 한 줄 요약 + 표 + 목록" 수준이다(`docs/e2e-test/*.png`).
- 이해관계자가 **열자마자 "어디가 막혀 있는지"** 를 알 수 있게, 프로젝트 관리 대시보드의 베스트 프랙티스(§7 참고 자료)에 맞춰 UI를 개선한다.
- **[결정]** 요청자: "Project management dashboard 베스트 프랙티스를 확인하고 UI를 개선한다."

### 1.1 성공 기준

- 대시보드 첫 화면(1280×720)에서 스크롤 없이 **파이프라인 단계별 수치**와 **주의가 필요한 항목 수**(승인 대기·실패 테스트·경고)가 보인다.
- 요구사항이 수십 건이어도 **검색·필터·정렬**로 원하는 행을 바로 찾을 수 있다.
- 모든 상태가 **아이콘 + 텍스트 + 색**으로 표시되어, 색을 구분하지 못해도 의미가 전달된다(WCAG 1.4.1).
- 라이트/다크 모드 모두에서 텍스트 대비 4.5:1 이상(WCAG 1.4.3).

### 1.2 안티 목표

- 단계가 다른 수치를 합쳐 하나의 "전체 진행률 %"로 보여주는 것(오해 유발)
- 조회 실패·확인 불가를 "0" 또는 "없음"으로 보여주는 것
- 태그 존재를 "배포 성공"으로 표현하는 것(태그는 "태그 확인"일 뿐이다)
- 빨강/초록 색만으로 상태를 구분하는 것, 모든 값에 배지를 붙이는 것
- 경고를 사라지는 토스트로 보여주는 것

## 2. 범위

### 2.1 포함 (이번 단계)

| ID | 화면 | 내용 |
|---|---|---|
| UI-1 | 공통 | 앱 셸: 상단 헤더(제품명, 브레드크럼 `저장소 / owner/name`, 테마 전환, 사용자·로그아웃), `<header>`·`<main>`·`<nav>` 랜드마크, 본문으로 건너뛰기 링크 |
| UI-2 | 공통 | 라이트/다크/시스템 테마 전환. shadcn 시맨틱 토큰만 사용 |
| UI-3 | 공통 | 상태 표시 컴포넌트 `StatusBadge`: 아이콘 + 한국어 텍스트 + 색(§3.2). 화면의 이모지(✅⏳❌✔✖) 제거 |
| UI-4 | 대시보드 | 저장소 정보 줄: 공개 여부, 기본 브랜치, 기준 커밋(짧은 SHA), 조회 시각 |
| UI-5 | 대시보드 | 파이프라인 카드: REQ → FR/NFR → 승인 → Task → 테스트 → 배포 단계를 카드로 나열(단계 간 화살표). 각 카드에 수치와 보조 설명(예: 테스트 `1/2 통과`). 합산 % 없음 |
| UI-6 | 대시보드 | 주의 카드: **승인 대기**(FR+NFR−승인), **실패 테스트**(행별 failed 합), **경고**(경고 수 + 잘림 1). 0이 아니면 강조, 0이면 차분한 표시. 클릭 시 승인 대기/실패 테스트는 추적표 필터를 적용하고 경고는 경고 섹션으로 이동 |
| UI-7 | 대시보드 | 섹션 내비게이션(추적표 · 경고 · 멤버) — 같은 페이지 앵커, 스크롤 시 상단 고정 |
| UI-8 | 추적표 | 검색(ID·제목, 대소문자 무시), 필터(유형 FR/NFR, 승인 상태, 실패 테스트만), 적용된 필터 표시와 초기화, 결과 건수(`2건 중 1건`) |
| UI-9 | 추적표 | 정렬(요구사항 ID, Task 진행률, 테스트 진행률). 헤더 버튼 + `aria-sort`. 기본은 ID 오름차순 |
| UI-10 | 추적표 | 진행 셀: `1/2` 숫자 + 작은 막대(`role="meter"`, `aria-valuenow/max`). 분모 0이면 `해당 없음`. 테스트 실패가 있으면 `실패 n` 배지 |
| UI-11 | 추적표 | 배포 셀: RELEASE ID + 태그 + 태그 상태 배지(`태그 확인` / `태그 없음` / `확인 불가`) |
| UI-12 | 추적표 | "검색 결과 없음"(필터 초기화 버튼 포함)과 "FR/NFR 문서 없음"을 구분. 좁은 화면에서는 표만 가로 스크롤 |
| UI-13 | 경고 | 건수 요약 + 펼치기/접기(10건 이하 기본 펼침, 초과 시 기본 접힘). 파일 경로(고정폭) + 메시지. 잘림(truncated)은 목록 맨 위에 별도 강조 |
| UI-14 | 멤버 | 아바타, 역할 배지(여러 개), 레이어, 권한, 상태 배지. 상태별 건수 요약(`4명 · 활성 2 · 역할 지정 필요 1 · 접근 불가 1`) |
| UI-15 | 저장소 목록 | 검색, 공개/비공개·권한 배지, 저장소 이름 링크, 빈 상태/검색 결과 없음 |
| UI-16 | 로그인 | 제품명·한 줄 설명, 로그인 버튼, 오류 메시지 |
| UI-17 | 공통 | 로딩 스켈레톤(대시보드: 카드+표 모양, 저장소 목록: 행 모양, `aria-busy`). 오류·권한 없음·거부·빈 저장소 화면은 각각 다른 아이콘·안내·다음 행동(저장소 목록으로 돌아가기, 다시 시도) |
| UI-18 | 공통 | 키보드로 모든 조작 가능, 포커스 표시, 320px 폭에서 내용 손실 없음(WCAG 1.4.10) |

### 2.2 제외 (다음 단계)

- 역할별 첫 화면(내 할당·승인 대기·테스트 대기) — 할당 정보 집계가 필요하다. Plan 3. **[제안]** 이번 필터가 그 화면의 기반이 된다.
- 문서 상세 화면, 행 펼치기(연결 문서 목록) — Plan 3.
- EPIC ▸ STORY 열 — Plan 1 최종 리뷰에서 Plan 3로 미룸.
- 저장소 전환 드롭다운 — 페이지마다 저장소 목록 API를 추가로 호출하게 된다(NFR-2). 브레드크럼으로 저장소 목록에 돌아간다.
- 차트 라이브러리, 시간 추이(번다운 등) — 이력 데이터가 없다(DB 없음).
- 쓰기 기능(작성·승인·할당) UI.

## 3. 화면 구성

### 3.1 대시보드 (`/repos/[owner]/[repo]`)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ▣ 프로젝트 관리   저장소 / acme/app                  [◐ 테마]  @alice [로그아웃] │
├──────────────────────────────────────────────────────────────────────────────┤
│ acme/app                                                                     │
│ 비공개 · main · 커밋 a1b2c3d · 09:24 조회                                     │
│                                                                              │
│ [REQ 1] → [FR 1 · NFR 1] → [승인 1/2] → [Task 2] → [테스트 1/2 통과] → [배포 0] │
│ [⚠ 승인 대기 1]      [✕ 실패 테스트 1]      [! 경고 1]                         │
│ ──────────────────────────────────────────────────────────────────────────── │
│ 추적표 · 경고 · 멤버                                            (상단 고정)    │
│                                                                              │
│ [ID·제목 검색    ] [유형 ▾] [승인 ▾] [☐ 실패 테스트만]    2건 중 2건 [초기화] │
│ 요구사항 ↕          승인      상위 REQ  Task ↕      테스트 ↕          배포       │
│ FR-001 로그인 기능  ●승인     REQ-001  ▓▓░░ 1/2   ▓▓░░ 1/2 ✕실패 1  RELEASE-2026-12-01 v1.2.0 ●태그 확인 │
│ NFR-001 응답 속도   ○검토 중  -        ░░░░ 0/1   해당 없음          -          │
│                                                                              │
│ 경고 1건 ▾                                                                    │
│   docs/broken-note.md   front-matter 파싱 실패: …                             │
│                                                                              │
│ 멤버  4명 · 활성 2 · 역할 지정 필요 1 · 접근 불가 1                              │
│ (A) alice   [manager]        admin   ●활성                                    │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 3.2 상태 표기 **[제안]**

| 대상 | 값 | 텍스트 | 아이콘(lucide) | 톤 |
|---|---|---|---|---|
| 승인 | approved | 승인 | CircleCheck | success |
| 승인 | 그 외 | 검토 중 | Clock | warning |
| 테스트 | failed > 0 | 실패 n | CircleX | danger |
| 태그 | true | 태그 확인 | Tag | success |
| 태그 | false | 태그 없음 | CircleX | danger |
| 태그 | null | 확인 불가 | CircleHelp | neutral |
| 멤버 | active | 활성 | CircleCheck | success |
| 멤버 | role-required | 역할 지정 필요 | UserCog | warning |
| 멤버 | no-access | 접근 불가 | Ban | danger |

- 톤 색은 `globals.css`에 `--success`, `--warning`(및 `-foreground`) 시맨틱 토큰으로 추가하고, `danger`는 `--danger`/`--danger-foreground` 토큰(기존 `--destructive`는 배경 위 텍스트 대비가 부족해 별도 토큰으로 분리), `neutral`은 `--muted`를 쓴다. 라이트/다크 모두 정의한다.

## 4. 제약

- INIT §7: shadcn 컴포넌트는 `components/shared/ui` Facade로만 import(ESLint 강제). 새로 추가하는 shadcn 컴포넌트도 Facade에 등록한다.
- INIT NFR-2: 화면당 API 호출 수를 늘리지 않는다. 검색·필터·정렬은 **이미 받은 데이터로 브라우저에서** 처리한다.
- INIT NFR-6: 화면·도메인 코드에 GitHub 전용 개념을 넣지 않는다.
- 토큰이나 문서 본문 전체를 클라이언트 컴포넌트로 넘기지 않는다. **[제안]** 서버에서 화면용 뷰 모델(ID, 제목, 경로, 수치, 상태)만 만들어 클라이언트 표에 넘긴다.
- `cacheComponents: true` 규칙(동적 API는 `<Suspense>` 안, 쿠키는 Route Handler에서만 변경)을 지킨다.
- **[결정]** 기존 E2E 시나리오는 계속 통과해야 하고, 새 UI 기준으로 스크린샷을 다시 찍어 `docs/e2e-test/`에 저장한다. **[제안]** 검색·필터·다크 모드 시나리오를 추가한다.

## 5. 검토한 접근 방식

| 결정 사항 | 검토한 안 | 선택 | 이유 |
|---|---|---|---|
| 화면 구조 | A. 사이드바 + 여러 페이지 / B. 한 페이지 + 상단 고정 섹션 내비 / C. 탭 | **B** | 지금은 화면이 대시보드 하나라 사이드바는 빈 메뉴가 된다. 탭은 경고·멤버를 숨겨 놓치게 만든다. 페이지가 늘어나는 Plan 3에서 사이드바로 확장한다 |
| 검색·필터 처리 | A. 클라이언트 상태 / B. URL 쿼리 + 서버 재조회 | **A** | B는 필터를 바꿀 때마다 저장소 API를 다시 호출한다(NFR-2) |
| 진행 표시 | A. 숫자만 / B. 숫자 + 막대 / C. 원형 차트 | **B** | 숫자가 정확한 값이고 막대는 훑어보기용이다. 차트는 행마다 넣기에 과하다 |
| 테마 | A. 라이트만 / B. 라이트·다크·시스템 | **B** | shadcn 토큰이 이미 있어 비용이 작고, 조사한 자료의 권장 사항이다 |

## 6. 구현자에게 남긴 사항 **[구현자]**

- 테마 전환 구현(shadcn 문서의 `next-themes` 방식 권장), 고정 내비의 스크롤 오프셋.
- 필터 컨트롤의 구체 컴포넌트, URL 쿼리 동기화 여부.
- 스켈레톤 모양.
- 저장소 정보 줄에 필요한 값(커밋 SHA, 조회 시각)을 `DashboardResult`에 추가하는 방식.

## 7. 참고 자료 (베스트 프랙티스 조사)

1. 상태는 색만으로 구분하지 않는다 — [WCAG 1.4.1 Use of Color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)
2. 텍스트 대비 4.5:1 — [WCAG 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
3. 데이터 최신성·진행 상태 표시 — [NN/g Progress Indicators](https://www.nngroup.com/articles/progress-indicators/)
4. 소수의 행동 가능한 KPI 카드 — [shadcn dashboard-01](https://ui.shadcn.com/blocks#dashboard-01)
5. 파이프라인은 단계 지도로 보여주고 하나의 퍼널 %로 합치지 않는다 — [Carbon Progress indicator](https://www.carbondesignsystem.com/building-blocks/core/components/progress-indicator/guidelines)
6. 데이터 표: 주 영역 폭, 밀도, 펼치기 — [Carbon Data table](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines)
7. 검색·필터·활성 필터 표시 — [GitHub Projects filtering](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/filtering-projects)
8. 정렬 가능한 표와 `aria-sort` — [WAI-ARIA Sortable Table](https://www.w3.org/WAI/ARIA/apg/patterns/table/examples/sortable-table/)
9. 비율 표시와 meter — [WAI-ARIA Meter](https://www.w3.org/WAI/ARIA/apg/patterns/meter/)
10. 경고는 지속 표시·심각도·다음 행동 — [Carbon Notification](https://www.carbondesignsystem.com/building-blocks/core/components/notification/guidelines)
11. 빈 상태 구분 — [Carbon Empty states](https://www.carbondesignsystem.com/building-blocks/core/patterns/empty-states)
12. 스켈레톤 로딩 — [Carbon Loading](https://www.carbondesignsystem.com/building-blocks/core/patterns/loading)
13. 랜드마크 — [WAI-ARIA Landmarks](https://www.w3.org/WAI/ARIA/apg/patterns/landmarks/)
14. 반응형 재배치 — [WCAG 1.4.10 Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)
15. 다크 모드 — [shadcn Dark mode (Next.js)](https://ui.shadcn.com/docs/dark-mode/next)
