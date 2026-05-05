"""PDF Copilot router: PDF form upload/fill/export + copilot chat.

Uses the main platform's session_id cookie auth and MongoDB.

MongoDB collections used:
- users                         (existing — onboarding is the copilot's profile source)
- copilot_forms                 (per-user uploaded PDF forms)
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from bson import ObjectId
from fastapi import (
    APIRouter,
    File,
    HTTPException,
    Request,
    Response,
    UploadFile,
)
from fastapi.responses import FileResponse, Response as FastAPIResponse
from pydantic import BaseModel

from app import database
from app.services.llm_service import get_provider, provider_info
from app.services.pdf_service import extract_pages_text, fill_pdf, parse_fields

router = APIRouter()

# ---------------------------------------------------------------------------
# Storage setup
# ---------------------------------------------------------------------------

BASE_DIR = Path(__file__).resolve().parents[2]
UPLOAD_DIR = BASE_DIR / "uploads" / "pdf_copilot"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------------------------
# Auth helper
# ---------------------------------------------------------------------------

async def _require_user(request: Request) -> dict:
    session_id = request.cookies.get("session_id")
    if not session_id:
        raise HTTPException(status_code=401, detail="Not authenticated")
    users = database.client.immigrai.users
    user = await users.find_one({"_id": session_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


def _forms_coll():
    return database.client.immigrai.copilot_forms


def _users_coll():
    return database.client.immigrai.users


# ---------------------------------------------------------------------------
# Serialization
# ---------------------------------------------------------------------------

def _serialize_form(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "name": doc.get("name", ""),
        "original_filename": doc.get("original_filename", ""),
        "fields_schema": doc.get("fields_schema") or [],
        "pages_text": doc.get("pages_text") or [],
        "values": doc.get("values") or {},
        "created_at": (doc.get("created_at") or datetime.now(timezone.utc)).isoformat(),
        "updated_at": (doc.get("updated_at") or datetime.now(timezone.utc)).isoformat(),
    }


def _oid_or_400(form_id: str) -> ObjectId:
    try:
        return ObjectId(form_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid form id")


async def _require_own_form(form_id: str, user_email: str) -> dict:
    oid = _oid_or_400(form_id)
    form = await _forms_coll().find_one({"_id": oid, "user_email": user_email})
    if not form:
        raise HTTPException(status_code=404, detail="Form not found")
    return form


def _profile_dict(user: dict) -> dict:
    """Flatten the user's onboarding data into a plain dict for the LLM.

    This is the single source of truth for the applicant's personal
    information used when suggesting PDF field values. It's collected in
    the main platform's onboarding flow, so users don't have to re-enter
    anything here.

    Structure sent to the LLM (example):
      {
        "full_name": "Peter Lam",
        "email": "peterlam@gmail.com",
        "name": "Jimmy Wu",              # onboarding
        "age": 32,
        "nationality": "Hong Kong (BNO holder)",
        "occupation": "IT Project Manager",
        "education": "Bachelor's degree",
        "work_experience": 8,
        "family_status": "Married with two kids",
        "language_test": {"test_type": "ielts", "ielts": {...}},
        ...
      }
    """
    flat: dict[str, Any] = {}

    # Top-level identity from the user document
    if user.get("full_name"):
        flat["full_name"] = user["full_name"]
    if user.get("email") or user.get("_id"):
        flat["email"] = user.get("email") or user["_id"]

    # Spread onboarding fields at the top level so the LLM can treat them
    # uniformly with any future profile sources.
    onboarding = user.get("onboarding") or {}
    for k, v in onboarding.items():
        # Drop audit-only keys before sending to LLM.
        if k in ("last_updated_at",):
            continue
        if v in (None, "", [], {}):
            continue
        flat[k] = v

    return flat


# ---------------------------------------------------------------------------
# Copilot provider info (for the UI badge)
# ---------------------------------------------------------------------------

@router.get("/provider")
async def copilot_provider(request: Request):
    # Require auth so only signed-in users can probe provider metadata.
    await _require_user(request)
    return provider_info()


# ---------------------------------------------------------------------------
# Forms CRUD
# ---------------------------------------------------------------------------

@router.post("/forms/upload")
async def upload_form(request: Request, file: UploadFile = File(...)):
    user = await _require_user(request)

    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are accepted")

    stored_name = f"{uuid.uuid4().hex}.pdf"
    dest = UPLOAD_DIR / stored_name
    with dest.open("wb") as f:
        while True:
            chunk = await file.read(1024 * 1024)
            if not chunk:
                break
            f.write(chunk)

    try:
        fields = parse_fields(dest)
    except Exception as e:
        dest.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=f"Failed to parse PDF: {e}")

    try:
        pages_text = extract_pages_text(dest)
    except Exception:
        pages_text = []

    values: dict[str, Any] = {
        f["name"]: f["default_value"]
        for f in fields
        if f.get("default_value") is not None
    }

    now = datetime.now(timezone.utc)
    doc = {
        "user_email": user["_id"],
        "name": file.filename.rsplit(".", 1)[0],
        "original_filename": file.filename,
        "stored_filename": stored_name,
        "fields_schema": fields,
        "pages_text": pages_text,
        "values": values,
        "created_at": now,
        "updated_at": now,
    }
    result = await _forms_coll().insert_one(doc)
    doc["_id"] = result.inserted_id
    return _serialize_form(doc)


@router.get("/forms")
async def list_forms(request: Request):
    user = await _require_user(request)
    cursor = _forms_coll().find({"user_email": user["_id"]}).sort("updated_at", -1)
    docs = await cursor.to_list(length=500)
    return [_serialize_form(d) for d in docs]


@router.get("/forms/{form_id}")
async def get_form(form_id: str, request: Request):
    user = await _require_user(request)
    form = await _require_own_form(form_id, user["_id"])
    return _serialize_form(form)


class FormValuesUpdate(BaseModel):
    values: dict[str, Any]


@router.put("/forms/{form_id}/values")
async def update_values(form_id: str, payload: FormValuesUpdate, request: Request):
    user = await _require_user(request)
    form = await _require_own_form(form_id, user["_id"])

    merged = {**(form.get("values") or {}), **payload.values}
    await _forms_coll().update_one(
        {"_id": form["_id"]},
        {"$set": {"values": merged, "updated_at": datetime.now(timezone.utc)}},
    )
    form["values"] = merged
    return _serialize_form(form)


@router.get("/forms/{form_id}/file")
async def download_original(form_id: str, request: Request):
    user = await _require_user(request)
    form = await _require_own_form(form_id, user["_id"])
    path = UPLOAD_DIR / form["stored_filename"]
    if not path.exists():
        raise HTTPException(status_code=404, detail="PDF file missing on server")
    return FileResponse(path, media_type="application/pdf", filename=form["original_filename"])


@router.get("/forms/{form_id}/export")
async def export_filled(form_id: str, request: Request):
    user = await _require_user(request)
    form = await _require_own_form(form_id, user["_id"])
    path = UPLOAD_DIR / form["stored_filename"]
    if not path.exists():
        raise HTTPException(status_code=404, detail="PDF file missing on server")

    pdf_bytes = fill_pdf(path, form.get("values") or {})
    filename = f"{form.get('name', 'form')}-filled.pdf"
    return FastAPIResponse(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/forms/{form_id}/reparse")
async def reparse_form(form_id: str, request: Request):
    user = await _require_user(request)
    form = await _require_own_form(form_id, user["_id"])
    path = UPLOAD_DIR / form["stored_filename"]
    if not path.exists():
        raise HTTPException(status_code=404, detail="Original PDF missing on server")
    try:
        fields = parse_fields(path)
        pages_text = extract_pages_text(path)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Reparse failed: {e}")

    await _forms_coll().update_one(
        {"_id": form["_id"]},
        {
            "$set": {
                "fields_schema": fields,
                "pages_text": pages_text,
                "updated_at": datetime.now(timezone.utc),
            }
        },
    )
    form["fields_schema"] = fields
    form["pages_text"] = pages_text
    return _serialize_form(form)


@router.delete("/forms/{form_id}")
async def delete_form(form_id: str, request: Request):
    user = await _require_user(request)
    form = await _require_own_form(form_id, user["_id"])
    path = UPLOAD_DIR / form["stored_filename"]
    await _forms_coll().delete_one({"_id": form["_id"]})
    path.unlink(missing_ok=True)
    return {"ok": True}


@router.get("/forms/{form_id}/validate")
async def validate_form(form_id: str, request: Request):
    user = await _require_user(request)
    form = await _require_own_form(form_id, user["_id"])

    values = form.get("values") or {}
    issues: list[dict[str, str]] = []

    for f in form.get("fields_schema") or []:
        name = f["name"]
        val = values.get(name)
        if f.get("required") and (val is None or str(val).strip() == ""):
            issues.append({"field": name, "severity": "error", "message": "Required field is empty."})

        nm = name.lower()
        if val and "email" in nm and "@" not in str(val):
            issues.append({"field": name, "severity": "warning", "message": "Doesn't look like a valid email."})
        if val and any(k in nm for k in ("date", "dob", "birth")) and not _looks_like_date(str(val)):
            issues.append({"field": name, "severity": "warning", "message": "Expected date format YYYY-MM-DD."})

    return {"issues": issues, "ok": not any(i["severity"] == "error" for i in issues)}


def _looks_like_date(s: str) -> bool:
    import re
    return bool(re.match(r"^\d{4}-\d{1,2}-\d{1,2}$", s)) or bool(re.match(r"^\d{1,2}/\d{1,2}/\d{2,4}$", s))


# ---------------------------------------------------------------------------
# Copilot: field suggestion + chat
# ---------------------------------------------------------------------------

class SuggestionRequest(BaseModel):
    form_id: str
    field_name: str


@router.post("/suggest")
async def suggest(req: SuggestionRequest, request: Request):
    user = await _require_user(request)
    form = await _require_own_form(req.form_id, user["_id"])

    field = next(
        (f for f in (form.get("fields_schema") or []) if f["name"] == req.field_name),
        None,
    )
    if not field:
        raise HTTPException(status_code=404, detail="Field not found in form")

    provider = get_provider()
    sug = provider.suggest_field(
        field,
        _profile_dict(user),
        context={
            "values": form.get("values") or {},
            "pages_text": form.get("pages_text") or [],
        },
    )
    return {
        "value": sug.value,
        "confidence": sug.confidence,
        "rationale": sug.rationale,
        "source_fields": sug.source_fields,
    }


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    form_id: Optional[str] = None
    messages: list[ChatMessage]


@router.post("/chat")
async def chat(req: ChatRequest, request: Request):
    user = await _require_user(request)

    form_context = None
    if req.form_id:
        form = await _forms_coll().find_one(
            {"_id": _oid_or_400(req.form_id), "user_email": user["_id"]}
        )
        if form:
            form_context = {
                "name": form.get("name"),
                "fields": form.get("fields_schema") or [],
                "values": form.get("values") or {},
                "pages_text": form.get("pages_text") or [],
            }

    provider = get_provider()
    result = provider.chat(
        [m.model_dump() for m in req.messages],
        _profile_dict(user),
        form_context,
    )
    return {
        "reply": result.get("reply", ""),
        "suggestions": result.get("suggestions") or [],
    }
