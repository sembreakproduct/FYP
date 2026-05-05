from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import os
from pathlib import Path
from dotenv import load_dotenv

from .database import connect_to_mongo, close_mongo_connection
from .routers import (
    auth,
    consultant_video,
    house_recommendation,
    job_hunting,
    onboarding,
    pdf_copilot,
    timeline_planner,
    visa_suggestion,
)

# Always load environment variables from backend/.env, even when uvicorn is
# started from a different working directory.
BASE_DIR = Path(__file__).resolve().parents[1]
load_dotenv(dotenv_path=BASE_DIR / ".env")

app = FastAPI(title="Immigrai API")

frontend_origins_raw = os.getenv(
    "FRONTEND_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000",
)
FRONTEND_ORIGINS = [origin.strip() for origin in frontend_origins_raw.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
async def startup_db_client():
    connect_to_mongo()

@app.on_event("shutdown")
async def shutdown_db_client():
    close_mongo_connection()

app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(onboarding.router, prefix="/api/onboarding", tags=["onboarding"])
app.include_router(
    visa_suggestion.router,
    prefix="/api/visa-suggestion",
    tags=["visa-suggestion"],
)
app.include_router(
    timeline_planner.router,
    prefix="/api/timeline-planner",
    tags=["timeline-planner"],
)
app.include_router(
    job_hunting.router,
    prefix="/api/job-hunting",
    tags=["job-hunting"],
)
app.include_router(
    house_recommendation.router,
    prefix="/api/house-recommendation",
    tags=["house-recommendation"],
)
app.include_router(
    consultant_video.router,
    prefix="/api/consultant-video",
    tags=["consultant-video"],
)
app.include_router(
    pdf_copilot.router,
    prefix="/api/pdf-copilot",
    tags=["pdf-copilot"],
)

@app.get("/")
def read_root():
    return {"message": "Welcome to Immigrai API"}
