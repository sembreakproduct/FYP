# Immigrai Project Architecture Report

## 1. Project Overview

Immigrai is a full-stack immigration advisory platform that combines:

- User onboarding and profile management
- AI-powered visa recommendation generation
- Timeline planning generation
- Job hunting presentation generation from resume upload
- House recommendation generation based on family/rental constraints
- Consultant video generation based on visa analysis

The platform integrates Next.js frontend pages with a FastAPI backend, MongoDB persistence, and multiple n8n workflows.

---

## 2. Technology Stack

### Frontend

- Framework: Next.js 16 (App Router)
- UI: React 19 + Tailwind CSS 4
- Language: TypeScript
- Dev mode: webpack (`next dev --webpack --port 3000`)

Main frontend source root:

- `frontend/app`

### Backend

- Framework: FastAPI
- Runtime: Python 3.13 (project venv)
- HTTP client: httpx
- Database driver: motor (MongoDB async driver)
- Validation: pydantic
- Env loading: python-dotenv

Main backend source root:

- `backend/app`

### Database

- MongoDB Atlas
- Primary database: `immigrai`

### Workflow Orchestration

- n8n for long-running AI/media workflows
- Webhook-based integration from backend

### External/Supporting Services Used by Workflows

- Perplexity
- Gemini/OpenAI/other model endpoints (inside n8n workflow logic)
- Dropbox/JsonCut/Openverse (workflow-specific)

---

## 3. Architecture Diagrams

### 3.0 Illustrated Architecture (ASCII Block Style)

```text
                         IMMIGRAI PLATFORM - N8N-ORCHESTRATED ARCHITECTURE

┌───────────────────────────────────┐           HTTPS + Cookie Session           ┌───────────────────────────────┐
│           CLIENT LAYER            │  ────────────────────────────────────────▶ │         API LAYER             │
│                                   │                                            │                               │
│  Browser + Next.js App Router     │                                            │  FastAPI + Auth/Validation    │
│  Feature pages: Visa/Timeline/    │                                            │  Feature routers trigger      │
│  Job Hunting/House Searching      │                                            │  workflow webhooks            │
└───────────────────────────────────┘                                            └───────────────┬───────────────┘
                                                                                                 │
                                                                                                 ▼
                                         ┌───────────────────────────────────────────────────────────────────────┐
                                         │                     INTEGRATION + ORCHESTRATION                       │
                                         │                                                                       │
                                         │  ┌─────────────────────────────┐      ┌─────────────────────────────┐ │
                                         │  │ MongoDB Atlas               │      │ n8n (Central Orchestrator)  │ │
                                         │  │ users / visa_selections     │      │ webhook triggers + routing  │ │
                                         │  └─────────────────────────────┘      └──────────────┬──────────────┘ │
                                         │                                                      │                │
                                         │                          ┌───────────────────────────▼──────────────┐ │
                                         │                          │ Tencent Cloud: OpenClaw Service          │ │
                                         │                          │ Used by:                                 │ │
                                         │                          │ - Job Hunting Presentation workflow      │ │
                                         │                          │ - House Recommendation workflow          │ │
                                         │                          └────────────────────────────┬─────────────┘ │
                                         │                                                       │               │
                                         │                          ┌────────────────────────────▼─────────────┐ │
                                         │                          │ Other n8n-integrated services            │ │
                                         │                          │ Gemini / Perplexity / JsonCut / Dropbox  │ │
                                         │                          └──────────────────────────────────────────┘ │
                                         └───────────────────────────────────────────────────────────────────────┘
```

### 3.0.1 Workflow-to-Feature Mapping (ASCII)

```text
┌───────────────────────────┬──────────────────────────────────────────────┬───────────────────────────────────────────────┐
│ User Feature              │ Backend Endpoint                             │ n8n Workflow                                  │
├───────────────────────────┼──────────────────────────────────────────────┼───────────────────────────────────────────────┤
│ Visa Suggestion           │ POST /api/visa-suggestion/generate          │ Visa suggestion.json                          │
│ Timeline Planner          │ POST /api/timeline-planner/generate         │ Timeline Planner.json                         │
│ Job Hunting Presentation  │ POST /api/job-hunting/generate              │ Job Hunting Presentation.json                 │
│ House Recommendation      │ POST /api/house-recommendation/generate     │ House recommendation.json                     │
│ Consultant Video          │ POST /api/consultant-video/generate         │ Video_Gen_1.0.json                            │
└───────────────────────────┴──────────────────────────────────────────────┴───────────────────────────────────────────────┘
```

### 3.1 System Context

```mermaid
flowchart LR
  U[User Browser] --> F[Next.js Frontend]
  F -->|cookies + API calls| B[FastAPI Backend]
  B --> M[(MongoDB Atlas)]
  B --> N[n8n Orchestration Hub]
  N --> WJ[Job Hunting Workflow]
  N --> WH[House Recommendation Workflow]
  N --> WV[Visa Suggestion Workflow]
  N --> WT[Timeline Planner Workflow]
  N --> VC[Consultant Video Workflow]

  subgraph TC[Tencent Cloud]
    OC[OpenClaw]
  end

  WJ --> OC
  WH --> OC
  N --> E[Other AI/Media Services]
  N --> B
  B --> F
  F --> U
```

### 3.2 Backend Component Architecture

```mermaid
flowchart TB
  subgraph FE[Frontend - Next.js]
    P1[/Profile Onboarding/]
    P2[/Visa Suggestion/]
    P3[/Timeline Planner/]
    P4[/Job Hunting/]
    P5[/House Searching/]
  end

  subgraph API[Backend - FastAPI]
    A1[auth router]
    A2[onboarding router]
    A3[visa_suggestion router]
    A4[timeline_planner router]
    A5[job_hunting router]
    A6[house_recommendation router]
    A7[consultant_video router]
  end

  subgraph DB[MongoDB - immigrai]
    D1[(users)]
    D2[(visa_selections)]
  end

  subgraph N8N[n8n Workflows]
    W1[Visa suggestion]
    W2[Timeline Planner]
    W3[Job Hunting Presentation\n(OpenClaw-assisted)]
    W4[House recommendation\n(OpenClaw-assisted)]
    W5[Video_Gen_1.0]
  end

  subgraph TC[Tencent Cloud]
    OC[OpenClaw Service]
  end

  P1 --> A1
  P1 --> A2
  P2 --> A3
  P3 --> A4
  P4 --> A5
  P5 --> A6
  P2 --> A7

  A1 --> D1
  A2 --> D1
  A3 --> D1
  A3 --> D2
  A4 --> D1
  A5 --> D1
  A6 --> D1
  A7 --> D1

  A3 --> W1
  A4 --> W2
  A5 --> W3
  A6 --> W4
  A7 --> W5

  W3 --> OC
  W4 --> OC
```

### 3.3 End-to-End Sequence (Representative Flow)

```mermaid
sequenceDiagram
  participant User
  participant FE as Next.js Page
  participant BE as FastAPI API
  participant DB as MongoDB
  participant WF as n8n Webhook

  User->>FE: Click Generate (feature page)
  FE->>BE: POST /api/<feature>/generate (cookie session)
  BE->>DB: Validate user session + fetch profile context
  DB-->>BE: user/profile document
  BE->>WF: Trigger webhook with sessionId/input payload
  WF-->>BE: JSON/Binary result
  BE->>DB: Save latest report/asset metadata
  BE-->>FE: Structured report or media URLs
  FE-->>User: Render cards/timeline/player + download action
```

### 3.4 Illustrated Component Blocks (Rectangle Style)

```mermaid
flowchart TB
  USER[User Browser]

  subgraph FRONTEND[Frontend Layer]
    FE_APP[Next.js App Router]
    FE_PAGES[Feature Pages\nProfile / Visa / Timeline / Job / House]
    FE_CLIENT[API Client\nfetch + cookies]
  end

  subgraph BACKEND[Backend Layer]
    BE_API[FastAPI Service]
    BE_ROUTERS[Routers\nauth, onboarding, visa, timeline,\njob_hunting, house, consultant_video]
    BE_STORAGE[File Storage\njob_hunting + consultant_video]
  end

  subgraph DATA[Data Layer]
    DB_USERS[MongoDB users collection]
    DB_SELECTIONS[MongoDB visa_selections collection]
  end

  subgraph WORKFLOW[n8n Workflow Layer]
    WF_VISA[Visa Suggestion Workflow]
    WF_TIMELINE[Timeline Planner Workflow]
    WF_JOB[Job Hunting Presentation Workflow\nOpenClaw-enabled]
    WF_HOUSE[House Recommendation Workflow\nOpenClaw-enabled]
    WF_VIDEO[Consultant Video Workflow]
  end

  subgraph TENCENT[Tencent Cloud]
    EXT_OPENCLAW[OpenClaw Service]
  end

  subgraph EXT[External Services]
    EXT_AI[AI Models / LLM Services]
    EXT_MEDIA[Media + File Services\nJsonCut, Dropbox, Openverse]
  end

  USER --> FE_APP
  FE_APP --> FE_PAGES
  FE_PAGES --> FE_CLIENT
  FE_CLIENT --> BE_API
  BE_API --> BE_ROUTERS
  BE_ROUTERS --> DB_USERS
  BE_ROUTERS --> DB_SELECTIONS
  BE_ROUTERS --> BE_STORAGE

  BE_ROUTERS --> WF_VISA
  BE_ROUTERS --> WF_TIMELINE
  BE_ROUTERS --> WF_JOB
  BE_ROUTERS --> WF_HOUSE
  BE_ROUTERS --> WF_VIDEO

  WF_VISA --> EXT_AI
  WF_TIMELINE --> EXT_AI
  WF_HOUSE --> EXT_AI
  WF_JOB --> EXT_AI
  WF_VIDEO --> EXT_AI

  WF_JOB --> EXT_OPENCLAW
  WF_HOUSE --> EXT_OPENCLAW

  WF_JOB --> EXT_MEDIA
  WF_VIDEO --> EXT_MEDIA

  classDef user fill:#f1f5f9,stroke:#64748b,color:#0f172a;
  classDef fe fill:#e6f7ff,stroke:#1f6f78,color:#0b3f45;
  classDef be fill:#fff2e8,stroke:#eb7d3b,color:#7a3610;
  classDef db fill:#ecfdf3,stroke:#2f855a,color:#14532d;
  classDef wf fill:#f5f3ff,stroke:#6d28d9,color:#3b1d75;
  classDef ext fill:#fefce8,stroke:#b45309,color:#713f12;
  classDef openclaw fill:#ffe4e6,stroke:#be123c,color:#881337;

  class USER user;
  class FE_APP,FE_PAGES,FE_CLIENT fe;
  class BE_API,BE_ROUTERS,BE_STORAGE be;
  class DB_USERS,DB_SELECTIONS db;
  class WF_VISA,WF_TIMELINE,WF_JOB,WF_HOUSE,WF_VIDEO wf;
  class EXT_AI,EXT_MEDIA ext;
  class EXT_OPENCLAW openclaw;
```

Legend:

- Blue rectangles: Frontend components
- Orange rectangles: Backend components
- Green rectangles: MongoDB data stores
- Purple rectangles: n8n workflows
- Yellow rectangles: External integrated services
- Rose rectangles: OpenClaw service hosted on Tencent Cloud

### Runtime Pattern

1. User interacts with frontend pages.
2. Frontend calls backend API endpoints with session cookie.
3. Backend validates authentication and user state from MongoDB.
4. Backend triggers n8n webhook for heavy AI/media tasks.
5. Backend parses workflow response, stores report/asset metadata, returns data/links to frontend.
6. Frontend renders structured reports/media players and offers downloads.

---

## 4. Backend API Modules

Backend router folder:

- `backend/app/routers`

Registered API prefixes:

- `/api/auth`
- `/api/onboarding`
- `/api/visa-suggestion`
- `/api/timeline-planner`
- `/api/job-hunting`
- `/api/house-recommendation`
- `/api/consultant-video`

### Auth

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/logout`

Session is maintained via `session_id` cookie.

### Onboarding

- `PUT /api/onboarding/`
- `GET /api/onboarding/`

Stores user profile fields used by downstream workflows.

### Visa Suggestion

- `POST /api/visa-suggestion/generate`
- `GET /api/visa-suggestion/latest`
- `POST /api/visa-suggestion/select`

Includes tolerant JSON parsing and selection upsert into `visa_selections`.

### Timeline Planner

- `POST /api/timeline-planner/generate`
- `GET /api/timeline-planner/latest`

Generates and stores milestone-based immigration timeline reports.

### Job Hunting Presentation

- `POST /api/job-hunting/generate` (PDF resume upload)
- `GET /api/job-hunting/download/{job_id}`
- `GET /api/job-hunting/preview/{job_id}`

Converts generated PPTX to preview PDF (if LibreOffice is available).

### House Recommendation

- `POST /api/house-recommendation/generate`
- `GET /api/house-recommendation/latest`

Inputs include city, budget, number of people, and children flag for better fit.

### Consultant Video Generator

- `POST /api/consultant-video/generate`
- `GET /api/consultant-video/latest`
- `GET /api/consultant-video/stream/{video_id}`
- `GET /api/consultant-video/download/{video_id}`

Long-running video generation via n8n with stream and download URLs.

---

## 5. Frontend Application Pages

Frontend page root:

- `frontend/app`

Implemented feature pages:

- `/` (auth + profile onboarding)
- `/visa-suggestion`
- `/timeline-planner`
- `/job-hunting`
- `/house-searching`

Main feature behavior:

- Each feature page checks authenticated session via `me()`.
- Generate actions call backend endpoints.
- Latest endpoints restore previously generated outputs.
- Binary/media endpoints are consumed and shown as player/iframe/download links.

---

## 6. n8n Workflow Inventory

Workflow JSON folder:

- `features of fyp`

### 6.1 Visa suggestion workflow

- File: `features of fyp/Visa suggestion.json`
- Backend env var: `N8N_VISA_SUGGESTION_WEBHOOK`
- Backend endpoint: `POST /api/visa-suggestion/generate`
- Request payload sent by backend:
  - `sessionId` (user email)
- Response consumed:
  - JSON recommendation report (supports wrapped string output parsing)

### 6.2 Timeline Planner workflow

- File: `features of fyp/Timeline Planner.json`
- Backend env var: `N8N_TIMELINE_PLANNER_WEBHOOK`
- Backend endpoint: `POST /api/timeline-planner/generate`
- Request payload sent by backend:
  - `sessionId` (user email)
- Response consumed:
  - Detailed stage-based timeline JSON report

### 6.3 Job Hunting Presentation workflow

- File: `features of fyp/Job Hunting Presentation.json`
- Backend env var: `N8N_JOB_HUNTING_PRESENTATION_WEBHOOK`
- Backend endpoint: `POST /api/job-hunting/generate`
- Request payload sent by backend:
  - multipart file upload (`resume` PDF)
- Response consumed:
  - Binary PPTX
  - Backend stores PPTX and optionally converts to PDF preview

### 6.4 House recommendation workflow

- File: `features of fyp/House recommendation.json`
- Backend env var: `N8N_HOUSE_RECOMMENDATION_WEBHOOK`
- Backend endpoint: `POST /api/house-recommendation/generate`
- Request payload sent by backend:
  - `sessionId` (user email)
  - `chatInput` containing:
    - targeted city
    - monthly budget
    - number of people
    - children yes/no
- Response consumed:
  - JSON house suggestions including YouTube URLs

### 6.5 Consultant video workflow

- File: `features of fyp/Video_Gen_1.0.json`
- Backend env var: `N8N_CONSULTANT_VIDEO_WEBHOOK`
- Backend endpoint: `POST /api/consultant-video/generate`
- Request payload sent by backend:
  - `sessionId` (user email)
- Response consumed:
  - Binary MP4 video
  - Backend stores video and exposes stream/download endpoints

---

## 7. Data Model Summary (MongoDB)

Primary collections and usage:

- `users`
  - Authentication identity (`_id` and `email`)
  - `onboarding`
  - generated artifacts/reports metadata:
    - `visa_suggestion`
    - `timeline_planner`
    - `job_hunting`
    - `house_recommendation`
    - `consultant_video`

- `visa_selections`
  - One active selected visa per user (`replace_one`/upsert by `user_email`)

The system mostly stores latest report snapshots in user document subtrees for fast retrieval in UI.

---

## 8. Binary Storage Strategy

Backend stores generated binary assets under:

- `backend/storage/job_hunting`
  - `{job_id}.pptx`
  - `{job_id}.pdf` (if conversion succeeds)

- `backend/storage/consultant_video`
  - `{video_id}.mp4`

This allows secure authenticated retrieval via backend routes instead of exposing raw third-party links.

---

## 9. Security and Session Model

- Session cookie: `session_id`
- Cookie settings from env:
  - `COOKIE_SECURE`
  - `COOKIE_SAMESITE`
  - `COOKIE_MAX_AGE`
- API auth behavior:
  - Most feature endpoints require authenticated cookie
  - unauthenticated requests return `401 Not authenticated`

CORS is configured via `FRONTEND_ORIGINS`.

---

## 10. Timeout and Long-Running Tasks

Backend timeout profile for workflow calls:

- Visa suggestion: ~120s
- Timeline planner: ~120s
- House recommendation: ~600s
- Job hunting presentation: ~960s
- Consultant video: ~1260s (about 21 minutes, user-facing message references 20 minutes)

This allows n8n workflows to complete heavier media generation tasks while frontend shows progress/wait messaging.

---

## 11. Environment Variables

Current integration variables in backend env:

- `MONGODB_URL`
- `FRONTEND_ORIGINS`
- `N8N_VISA_SUGGESTION_WEBHOOK`
- `N8N_TIMELINE_PLANNER_WEBHOOK`
- `N8N_JOB_HUNTING_PRESENTATION_WEBHOOK`
- `N8N_HOUSE_RECOMMENDATION_WEBHOOK`
- `N8N_CONSULTANT_VIDEO_WEBHOOK`
- `COOKIE_SECURE`
- `COOKIE_SAMESITE`
- `COOKIE_MAX_AGE`

---

## 12. End-to-End Feature Matrix

| Feature | Frontend Route | Backend Generate Endpoint | n8n Webhook Env |
|---|---|---|---|
| Visa Suggestion | `/visa-suggestion` | `POST /api/visa-suggestion/generate` | `N8N_VISA_SUGGESTION_WEBHOOK` |
| Timeline Planner | `/timeline-planner` | `POST /api/timeline-planner/generate` | `N8N_TIMELINE_PLANNER_WEBHOOK` |
| Job Hunting Presentation | `/job-hunting` | `POST /api/job-hunting/generate` | `N8N_JOB_HUNTING_PRESENTATION_WEBHOOK` |
| House Recommendation | `/house-searching` | `POST /api/house-recommendation/generate` | `N8N_HOUSE_RECOMMENDATION_WEBHOOK` |
| Consultant Video | in `/visa-suggestion` | `POST /api/consultant-video/generate` | `N8N_CONSULTANT_VIDEO_WEBHOOK` |

---

## 13. Notes and Recommendations

- Keep all n8n workflows active in production URL mode; inactive workflow URLs return 404.
- For job-hunting PDF preview conversion, install LibreOffice on host machine.
- Consider adding background jobs + polling/websocket updates for very long tasks (video) to avoid long-held HTTP requests.
- Consider adding retention/cleanup policy for files under `backend/storage/*`.

---

## 14. Key Source Files

- Backend app bootstrap: `backend/app/main.py`
- Backend routers: `backend/app/routers/*.py`
- Frontend API client: `frontend/app/lib/api.ts`
- Frontend types: `frontend/app/lib/types.ts`
- Frontend pages: `frontend/app/*/page.tsx`
- Workflow definitions: `features of fyp/*.json`
