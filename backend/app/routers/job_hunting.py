from datetime import datetime, timezone
import os
import re
import shutil
import subprocess
import uuid
from pathlib import Path

import httpx
from fastapi import APIRouter, File, HTTPException, Request, Response, UploadFile

from app import database

router = APIRouter()
STORAGE_DIR = Path(__file__).resolve().parents[2] / "storage" / "job_hunting"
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


async def _get_logged_in_email(request: Request) -> str:
    session_id = request.cookies.get("session_id")
    if not session_id:
        raise HTTPException(status_code=401, detail="Not authenticated")

    users_collection = database.client.immigrai.users
    user = await users_collection.find_one({"_id": session_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    return user["email"]


def _sanitize_filename(name: str) -> str:
    sanitized = re.sub(r"[^a-zA-Z0-9._-]+", "_", name).strip("._")
    return sanitized or "job_hunting_presentation"


def _find_office_converter() -> str | None:
    return shutil.which("soffice") or shutil.which("libreoffice")


def _convert_pptx_to_pdf(pptx_path: Path, output_dir: Path) -> tuple[bool, str]:
    converter = _find_office_converter()
    if not converter:
        return False, "LibreOffice is not installed. PPTX preview PDF was not generated."

    try:
        result = subprocess.run(
            [
                converter,
                "--headless",
                "--convert-to",
                "pdf",
                "--outdir",
                str(output_dir),
                str(pptx_path),
            ],
            capture_output=True,
            text=True,
            timeout=180,
            check=False,
        )
    except Exception as exc:
        return False, f"Failed to run converter: {exc}"

    if result.returncode != 0:
        stderr = (result.stderr or result.stdout or "").strip()
        return False, f"Converter failed: {stderr[:200]}"

    expected_pdf = output_dir / f"{pptx_path.stem}.pdf"
    if not expected_pdf.exists():
        return False, "Conversion finished but preview PDF was not created."

    return True, "Preview PDF generated successfully."


async def _get_user_and_email(request: Request) -> tuple[dict, str]:
    session_id = request.cookies.get("session_id")
    if not session_id:
        raise HTTPException(status_code=401, detail="Not authenticated")

    users_collection = database.client.immigrai.users
    user = await users_collection.find_one({"_id": session_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    return user, user["email"]


def _resolve_user_job(user: dict, job_id: str) -> dict:
    latest = ((user.get("job_hunting") or {}).get("latest_generation") or {})
    if latest.get("job_id") != job_id:
        raise HTTPException(status_code=404, detail="Job hunting generation not found")
    return latest


@router.post("/generate")
async def generate_job_hunting_presentation(
    request: Request,
    resume: UploadFile = File(...),
):
    user, user_email = await _get_user_and_email(request)

    if not resume.filename:
        raise HTTPException(status_code=400, detail="Resume filename is required")

    is_pdf = resume.filename.lower().endswith(".pdf") or (resume.content_type or "") == "application/pdf"
    if not is_pdf:
        raise HTTPException(status_code=400, detail="Please upload a PDF resume")

    webhook_url = os.getenv("N8N_JOB_HUNTING_PRESENTATION_WEBHOOK", "").strip()
    if not webhook_url:
        raise HTTPException(
            status_code=500,
            detail="N8N_JOB_HUNTING_PRESENTATION_WEBHOOK is not configured",
        )

    file_bytes = await resume.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded PDF is empty")

    try:
        async with httpx.AsyncClient(timeout=960.0) as client:
            response = await client.post(
                webhook_url,
                files={
                    "file": (
                        resume.filename,
                        file_bytes,
                        "application/pdf",
                    )
                },
            )
            response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        upstream_detail = _extract_workflow_error_message(exc.response)
        if exc.response.status_code == 404:
            detail = "Job Hunting Presentation webhook is not registered (404). Activate the n8n workflow or use the correct webhook URL."
            if upstream_detail:
                detail = f"{detail} Upstream: {upstream_detail}"
            raise HTTPException(status_code=502, detail=detail) from exc

        detail = f"Job Hunting workflow request failed with status {exc.response.status_code}"
        if upstream_detail:
            detail = f"{detail}: {upstream_detail}"
        raise HTTPException(status_code=502, detail=detail) from exc
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=504,
            detail="Job Hunting workflow timed out after 15 minutes",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Job Hunting workflow call failed: {exc}",
        ) from exc

    content_type = response.headers.get(
        "content-type",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    )

    if "presentation" not in content_type and "octet-stream" not in content_type:
        raise HTTPException(
            status_code=502,
            detail="Workflow did not return a PowerPoint file",
        )

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    safe_email = _sanitize_filename(user_email.split("@")[0])
    generated_filename = f"job_hunting_{safe_email}_{timestamp}.pptx"
    job_id = uuid.uuid4().hex

    pptx_path = STORAGE_DIR / f"{job_id}.pptx"
    pptx_path.write_bytes(response.content)

    pdf_path = STORAGE_DIR / f"{job_id}.pdf"
    conversion_ok, conversion_message = _convert_pptx_to_pdf(pptx_path, STORAGE_DIR)
    if not conversion_ok and pdf_path.exists():
        pdf_path.unlink(missing_ok=True)

    users_collection = database.client.immigrai.users
    await users_collection.update_one(
        {"_id": user_email},
        {
            "$set": {
                "job_hunting.last_generated_at": datetime.now(timezone.utc),
                "job_hunting.last_filename": generated_filename,
                "job_hunting.latest_generation": {
                    "job_id": job_id,
                    "created_at": datetime.now(timezone.utc),
                    "resume_filename": resume.filename,
                    "pptx_filename": generated_filename,
                    "has_preview_pdf": conversion_ok,
                    "conversion_message": conversion_message,
                },
            }
        },
    )

    return {
        "message": "Job hunting presentation generated",
        "job_id": job_id,
        "file_name": generated_filename,
        "download_url": f"/api/job-hunting/download/{job_id}",
        "preview_pdf_url": f"/api/job-hunting/preview/{job_id}" if conversion_ok else None,
        "conversion_message": conversion_message,
    }


@router.get("/download/{job_id}")
async def download_job_hunting_presentation(request: Request, job_id: str):
    user, _ = await _get_user_and_email(request)
    latest = _resolve_user_job(user, job_id)

    pptx_path = STORAGE_DIR / f"{job_id}.pptx"
    if not pptx_path.exists():
        raise HTTPException(status_code=404, detail="Generated presentation file not found")

    file_name = latest.get("pptx_filename") or f"job_hunting_{job_id}.pptx"
    return Response(
        content=pptx_path.read_bytes(),
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        headers={
            "Content-Disposition": f'attachment; filename="{file_name}"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/preview/{job_id}")
async def preview_job_hunting_pdf(request: Request, job_id: str):
    user, _ = await _get_user_and_email(request)
    _resolve_user_job(user, job_id)

    pdf_path = STORAGE_DIR / f"{job_id}.pdf"
    if not pdf_path.exists():
        raise HTTPException(status_code=404, detail="Preview PDF is not available")

    return Response(
        content=pdf_path.read_bytes(),
        media_type="application/pdf",
        headers={"Cache-Control": "no-store"},
    )
