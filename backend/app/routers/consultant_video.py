from datetime import datetime, timezone
import os
import re
import uuid
from pathlib import Path

import httpx
from fastapi import APIRouter, HTTPException, Request, Response

from app import database

router = APIRouter()
STORAGE_DIR = Path(__file__).resolve().parents[2] / "storage" / "consultant_video"
STORAGE_DIR.mkdir(parents=True, exist_ok=True)


def _extract_workflow_error_message(response: httpx.Response) -> str:
    content_type = response.headers.get("content-type", "")
    if "application/json" in content_type:
        try:
            data = response.json()
            if isinstance(data, dict):
                message = str(data.get("message") or data.get("detail") or "").strip()
                hint = str(data.get("hint") or "").strip()
                if message and hint:
                    return f"{message}. {hint}"
                if message:
                    return message
        except Exception:
            pass

    body = response.text.strip()
    if body:
        return body[:300]
    return ""


async def _get_user_and_email(request: Request) -> tuple[dict, str]:
    session_id = request.cookies.get("session_id")
    if not session_id:
        raise HTTPException(status_code=401, detail="Not authenticated")

    users_collection = database.client.immigrai.users
    user = await users_collection.find_one({"_id": session_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    return user, user["email"]


def _resolve_user_video(user: dict, video_id: str) -> dict:
    latest = ((user.get("consultant_video") or {}).get("latest_generation") or {})
    if latest.get("video_id") != video_id:
        raise HTTPException(status_code=404, detail="Consultant video generation not found")
    return latest


def _sanitize_filename(name: str) -> str:
    sanitized = re.sub(r"[^a-zA-Z0-9._-]+", "_", name).strip("._")
    return sanitized or "consultant_video"


@router.post("/generate")
async def generate_consultant_video(request: Request):
    user, user_email = await _get_user_and_email(request)

    webhook_url = os.getenv("N8N_CONSULTANT_VIDEO_WEBHOOK", "").strip()
    if not webhook_url:
        raise HTTPException(
            status_code=500,
            detail="N8N_CONSULTANT_VIDEO_WEBHOOK is not configured",
        )

    payload = {
        "sessionId": user_email,
    }

    try:
        async with httpx.AsyncClient(timeout=1260.0) as client:
            response = await client.post(webhook_url, json=payload)
            response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        upstream_detail = _extract_workflow_error_message(exc.response)
        if exc.response.status_code == 404:
            detail = "Consultant video webhook is not registered (404). Activate the n8n workflow or use the correct webhook URL."
            if upstream_detail:
                detail = f"{detail} Upstream: {upstream_detail}"
            raise HTTPException(status_code=502, detail=detail) from exc

        detail = f"Consultant video workflow request failed with status {exc.response.status_code}"
        if upstream_detail:
            detail = f"{detail}: {upstream_detail}"
        raise HTTPException(status_code=502, detail=detail) from exc
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=504,
            detail="Consultant video workflow timed out after 20 minutes",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Consultant video workflow call failed: {exc}",
        ) from exc

    content_type = response.headers.get("content-type", "")
    if "video" not in content_type and "octet-stream" not in content_type:
        raise HTTPException(status_code=502, detail="Workflow did not return a video file")

    video_id = uuid.uuid4().hex
    video_path = STORAGE_DIR / f"{video_id}.mp4"
    video_path.write_bytes(response.content)

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    safe_email = _sanitize_filename(user_email.split("@")[0])
    generated_filename = f"consultant_video_{safe_email}_{timestamp}.mp4"

    users_collection = database.client.immigrai.users
    await users_collection.update_one(
        {"_id": user_email},
        {
            "$set": {
                "consultant_video.last_generated_at": datetime.now(timezone.utc),
                "consultant_video.last_filename": generated_filename,
                "consultant_video.latest_generation": {
                    "video_id": video_id,
                    "created_at": datetime.now(timezone.utc),
                    "video_filename": generated_filename,
                },
            }
        },
    )

    return {
        "message": "Consultant video generated",
        "video_id": video_id,
        "file_name": generated_filename,
        "stream_url": f"/api/consultant-video/stream/{video_id}",
        "download_url": f"/api/consultant-video/download/{video_id}",
    }


@router.get("/latest")
async def get_latest_consultant_video(request: Request):
    user, _ = await _get_user_and_email(request)
    latest = ((user.get("consultant_video") or {}).get("latest_generation") or {})

    video_id = latest.get("video_id")
    if not video_id:
        raise HTTPException(status_code=404, detail="No consultant video found")

    file_name = latest.get("video_filename") or f"consultant_video_{video_id}.mp4"
    return {
        "video_id": video_id,
        "file_name": file_name,
        "stream_url": f"/api/consultant-video/stream/{video_id}",
        "download_url": f"/api/consultant-video/download/{video_id}",
    }


@router.get("/stream/{video_id}")
async def stream_consultant_video(request: Request, video_id: str):
    user, _ = await _get_user_and_email(request)
    _resolve_user_video(user, video_id)

    video_path = STORAGE_DIR / f"{video_id}.mp4"
    if not video_path.exists():
        raise HTTPException(status_code=404, detail="Generated consultant video not found")

    return Response(
        content=video_path.read_bytes(),
        media_type="video/mp4",
        headers={"Cache-Control": "no-store"},
    )


@router.get("/download/{video_id}")
async def download_consultant_video(request: Request, video_id: str):
    user, _ = await _get_user_and_email(request)
    latest = _resolve_user_video(user, video_id)

    video_path = STORAGE_DIR / f"{video_id}.mp4"
    if not video_path.exists():
        raise HTTPException(status_code=404, detail="Generated consultant video not found")

    file_name = latest.get("video_filename") or f"consultant_video_{video_id}.mp4"
    return Response(
        content=video_path.read_bytes(),
        media_type="video/mp4",
        headers={
            "Content-Disposition": f'attachment; filename="{file_name}"',
            "Cache-Control": "no-store",
        },
    )
