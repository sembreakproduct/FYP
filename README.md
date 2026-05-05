# Immigrai — AI-Assisted Immigration Advisory Platform

A full-stack platform for DIY immigration applicants, built as a Final Year
Project. Combines AI-powered visa recommendations, timeline planning,
job-hunting assistance, house search, consultant videos, and **AI-assisted
PDF form filling** into one cohesive SaaS.

## Features

| Feature | Route | What it does |
|---|---|---|
| **Onboarding** | `/` | Register + structured applicant profile (demographics, IELTS, passport, etc.) |
| **Visa Suggestion** | `/visa-suggestion` | AI-generated visa pathway recommendations |
| **Timeline Planner** | `/timeline-planner` | Stage-based immigration timeline |
| **Job Hunting** | `/job-hunting` | Resume → PPTX job-hunting deck |
| **House Searching** | `/house-searching` | Budget-based rental suggestions with YouTube walkthroughs |
| **Consultant Video** | inside `/visa-suggestion` | Personalized consultant explainer video |
| **PDF Copilot** | `/pdf-copilot` | Upload any fillable immigration PDF → AI reads your profile → one-click field suggestions → filled PDF export |

## Architecture

```
Next.js 16 (port 3000)  ──HTTPS + cookie──▶  FastAPI (port 8000)
                                                │
                                                ├──▶ MongoDB Atlas (immigrai)
                                                │      ├─ users (onboarding, applicant profile)
                                                │      ├─ visa_selections
                                                │      └─ copilot_forms
                                                │
                                                ├──▶ n8n webhooks (5 workflows)
                                                │      └──▶ OpenClaw / Gemini / JsonCut / Dropbox
                                                │
                                                └──▶ DeepSeek V4 (PDF Copilot LLM)
```

## Tech Stack

**Frontend**
- Next.js 16 (App Router) + React 19 + Tailwind CSS 4 + TypeScript
- pdfjs-dist 3.11 for PDF rendering

**Backend**
- FastAPI + Motor (async MongoDB driver) + Pydantic
- pypdf + pdfplumber for PDF field extraction and filling
- DeepSeek V4 (OpenAI-compatible API) for copilot suggestions
- bcrypt for password hashing, session cookies for auth

**Workflows**
- n8n for long-running AI/media tasks — workflow JSONs in `features of fyp/`

## Quick start

### Prerequisites
- Python 3.13+
- Node.js 22+
- MongoDB Atlas (or local MongoDB)
- n8n (optional — only needed for visa/timeline/job/house/video features)
- A DeepSeek API key (optional — PDF Copilot falls back to a rule-based
  Mock provider if no key or `LLM_PROVIDER=mock`)

### Backend
```bash
cd backend
cp .env.example .env          # fill in MONGODB_URL, DEEPSEEK_API_KEY, etc.
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --reload --port 8000
```
API docs: <http://localhost:8000/docs>

### Frontend
```bash
cd frontend
npm install
npm run dev
```
Open <http://localhost:3000>.

### n8n workflows (optional)
Import each file from `features of fyp/*.json` into your local n8n instance
and publish their webhook URLs, then paste them into `backend/.env`.

## Project layout

```
.
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI entrypoint, CORS, startup/shutdown
│   │   ├── database.py              # Motor client + certifi TLS CA
│   │   ├── models/
│   │   │   └── user.py              # UserOnboarding (incl. passport fields)
│   │   ├── routers/
│   │   │   ├── auth.py              # register / login / me / logout
│   │   │   ├── onboarding.py        # GET / PUT onboarding profile
│   │   │   ├── visa_suggestion.py
│   │   │   ├── timeline_planner.py
│   │   │   ├── job_hunting.py
│   │   │   ├── house_recommendation.py
│   │   │   ├── consultant_video.py
│   │   │   └── pdf_copilot.py       # forms CRUD + suggest + chat
│   │   └── services/
│   │       ├── pdf_service.py       # AcroForm parse + label inference + fill
│   │       └── llm_service.py       # LLMProvider abstraction, DeepSeek + Mock
│   ├── .env.example
│   └── requirements.txt
│
├── frontend/
│   ├── app/
│   │   ├── page.tsx                 # auth + onboarding
│   │   ├── visa-suggestion/
│   │   ├── timeline-planner/
│   │   ├── job-hunting/
│   │   ├── house-searching/
│   │   ├── pdf-copilot/
│   │   │   ├── page.tsx             # forms list + upload
│   │   │   ├── [formId]/page.tsx    # 3-pane Studio
│   │   │   └── components/          # PdfPreview / FieldEditor / CopilotPanel
│   │   └── lib/                     # api.ts, types.ts
│   ├── types/pdfjs-dist.d.ts
│   ├── next.config.ts
│   └── package.json
│
├── features of fyp/                 # n8n workflow JSONs (importable)
├── PROJECT_REPORT.md                # Full architecture report
└── README.md
```

## PDF Copilot — how it works

1. User uploads a fillable PDF (e.g. DS-156, USCIS forms).
2. `pdf_service.parse_fields()` extracts AcroForm widgets, and runs a
   **numbered-anchor label inference** to produce human-readable labels
   ("1. Passport Number", "3. Issuing Country", "11. Place of Birth · City").
3. The Studio UI shows a 3-panel layout: PDF preview (pdf.js) | field form
   | copilot chat.
4. Clicking the 💡 icon on any field sends `{field, profile, page_text}` to
   DeepSeek V4, which returns a suggested value + confidence + rationale.
   The profile comes from `users.onboarding`, so users fill their data
   once during onboarding and reuse it on every PDF.
5. Clicking **Export PDF** writes the collected values back into the PDF
   via `pypdf` with `NeedAppearances=True`.

## Data model

`users` collection (the source of truth for one user):
```jsonc
{
  "_id": "user@email.com",          // email as primary key
  "email": "user@email.com",
  "full_name": "Peter Lam",
  "password_hash": "...",
  "onboarding": {
    "name": "Jimmy Wu",
    "age": 32,
    "nationality": "Hong Kong (BNO holder)",
    "occupation": "IT Project Manager",
    "education": "Bachelor's",
    "date_of_birth": "1992-03-15",
    "city_of_birth": "Hong Kong",
    "country_of_birth": "China",
    "sex": "Male",
    "passport_number": "K12345678",
    "passport_type": "Hong Kong — BNO (British National Overseas)",
    "passport_issue_date": "2023-06-01",
    "passport_expiry_date": "2033-05-31",
    "language_test": { "test_type": "ielts", "ielts": { ... } },
    // ...and generated artifacts/reports
  }
}
```

`copilot_forms` collection:
```jsonc
{
  "_id": ObjectId,
  "user_email": "user@email.com",
  "name": "DS-156",
  "original_filename": "DS-156.pdf",
  "stored_filename": "<uuid>.pdf",   // in backend/uploads/pdf_copilot/
  "fields_schema": [ /* AcroForm field metadata + inferred labels */ ],
  "pages_text": [ /* per-page text for copilot context */ ],
  "values": { /* user-entered values */ }
}
```

## License

Final Year Project — all rights reserved unless otherwise specified.
