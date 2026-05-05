# Immigrai Local Development

This project has two services:

1. Frontend (Next.js)
2. Backend (FastAPI)

## Start Backend

Open a terminal and run:

```bash
cd /Users/jacklam/Downloads/new-FYP/backend
source ../.venv/bin/activate
/Users/jacklam/Downloads/new-FYP/.venv/bin/python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Backend URLs:

- API root: http://127.0.0.1:8000/
- API docs: http://127.0.0.1:8000/docs

## Start Frontend

Open a second terminal and run:

```bash
cd /Users/jacklam/Downloads/new-FYP/frontend
npm run dev
```

Frontend URL:

- App: http://127.0.0.1:3000/

## Stop Backend and Frontend

To stop either service, go to that terminal and press:

```bash
Ctrl + C
```

## If Port Is Already In Use

If backend port 8000 is busy:

```bash
pkill -f "uvicorn app.main:app"
```

If frontend port 3000 is busy:

```bash
lsof -nP -iTCP:3000 -sTCP:LISTEN
kill <PID>
```

Then start the service again.
