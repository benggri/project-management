# Project management

## Purpose

- 요구사항부터 배포까지 프로젝트를 관리할 수 있는 웹페이지를 제작하려고 합니다.
- 사용자가 Github SSO login을 합니다.
- 프로젝트 repository를 생성 혹은 선택합니다.
- docs 폴더에 작성된 현재 상태를 수집합니다.
docs/
├─ requirements/                      # 요구사항 원본
│   ├─ functional/                    # 기능 요구사항
│   │   └─ FR-001-social-login.md
│   └─ non-functional/                # 비기능 요구사항
│       └─ NFR-001-response-time.md
│
├─ development/
│   └─ epic/
│       └─ EPIC-001-auth/
│           ├─ epic.md
│           └─ story/
│               └─ STORY-001-kakao-login/
│                   ├─ story.md
│                   ├─ task/          # FE, BFF, BE, DB, Infra
│                   │   ├─ TASK-001-fe-login-button.md
│                   │   └─ TASK-002-be-oauth-api.md
│                   ├─ bug/
│                   │   └─ BUG-001-redirect-error.md
│                   └─ ops-task/      # 개발 외 필요한 작업
│                       └─ OPS-001-kakao-app-register.md
│
└─ release/                           # 배포 단계
    └─ RELEASE-2026-12-01.md
- 요구사항 -> 기능 요구사항 / 비기능 요구사항 분리 -> 기능 요구사항 개발 목록 -> 기능 요구사항 개발 목록 배포상황 까지 한눈에 보이는 대시보드 필요
문서간 연결 (Google OKF 참조)
```
---
id: TASK-002
type: task
title: OAuth 로그인 API 구현
layer: backend        # frontend | bff | backend | db | infra
status: in-progress   # todo | in-progress | review | done
story: STORY-001
epic: EPIC-001
requirements: [FR-001, NFR-001]
assignee: hong
---

## 설명
...
```

## Tech Stack

- Next.js 최신 버전 (App Router)
- UI 라이브러리 shadcn
- 라이브러리 종속성을 최소화하기 위해 Facade Layer 적용 (예시 : `components/shared/ui` 폴더에서 shadcn component re-export 후 `app`, `components` 폴더에서 import , `app`, `components` 폴더에서 shadcn component 직접 import 절대 금지)

## Scope

- Github SSO login 기능

## Out of Scope

- DB, Backend application

## 미래 범위

- 제품화 
- DB, Backend application