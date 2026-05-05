from datetime import datetime, timezone
from typing import Any
import json
import os
import re

import httpx
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from app import database

router = APIRouter()


class VisaSelectionPayload(BaseModel):
    analysis_id: str | None = None
    visa_type: str | None = None
    country: str | None = None
    eligibility_score: int | None = None
    priority: str | None = None
    notes: str | None = ""


def _extract_balanced_json_fragment(text: str) -> str:
    start_candidates = [idx for idx in (text.find("{"), text.find("[")) if idx != -1]
    if not start_candidates:
        return text

    fragment = text[min(start_candidates):]
    stack: list[str] = []
    in_string = False
    escape = False

    for index, char in enumerate(fragment):
        if in_string:
            if escape:
                escape = False
            elif char == "\\":
                escape = True
            elif char == '"':
                in_string = False
            continue

        if char == '"':
            in_string = True
        elif char == "{":
            stack.append("}")
        elif char == "[":
            stack.append("]")
        elif char in ("}", "]"):
            if not stack:
                continue
            expected = stack.pop()
            if char != expected:
                return fragment
            if not stack:
                return fragment[: index + 1]

    if not stack:
        return fragment

    # If the model output was truncated, close missing brackets/braces.
    return fragment + "".join(reversed(stack))


def _parse_json_with_recovery(output: str) -> Any:
    cleaned = output.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        if cleaned.startswith("json"):
            cleaned = cleaned[4:].strip()

    fragment = _extract_balanced_json_fragment(cleaned)
    candidates = [
        cleaned,
        re.sub(r",\s*([}\]])", r"\1", cleaned),
        fragment,
        re.sub(r",\s*([}\]])", r"\1", fragment),
    ]

    last_error: json.JSONDecodeError | None = None
    for candidate in candidates:
        if not candidate:
            continue
        try:
            return json.loads(candidate)
        except json.JSONDecodeError as exc:
            last_error = exc

    if last_error is None:
        raise HTTPException(status_code=502, detail="Workflow returned empty JSON output")

    error_pos = last_error.pos
    preview_start = max(0, error_pos - 40)
    preview_end = min(len(last_error.doc), error_pos + 40)
    preview = last_error.doc[preview_start:preview_end].replace("\n", " ")
    raise HTTPException(
        status_code=502,
        detail=(
            f"Workflow returned invalid JSON output: {last_error}. "
            f"Near: {preview}"
        ),
    ) from last_error


def _extract_workflow_error_message(response: httpx.Response) -> str:
    try:
        data = response.json()
        if isinstance(data, dict):
            message = str(data.get("message") or "").strip()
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


def _parse_report_payload(payload: Any) -> dict[str, Any]:
    data: Any = payload

    if isinstance(data, list) and data:
        data = data[0]

    if isinstance(data, dict) and "output" in data:
        output = data["output"]
        if isinstance(output, str):
            parsed_output = _parse_json_with_recovery(output)
            if isinstance(parsed_output, dict):
                return parsed_output
            if isinstance(parsed_output, list) and parsed_output and isinstance(parsed_output[0], dict):
                return parsed_output[0]
            raise HTTPException(
                status_code=502,
                detail="Workflow JSON output must be an object",
            )
        if isinstance(output, dict):
            return output

    if isinstance(data, dict):
        return data

    raise HTTPException(
        status_code=502,
        detail="Workflow returned an unsupported payload format",
    )


@router.post("/generate")
async def generate_visa_suggestion(request: Request):
    user_email = await _get_logged_in_email(request)

    webhook_url = os.getenv("N8N_VISA_SUGGESTION_WEBHOOK", "").strip()
    if not webhook_url:
        raise HTTPException(
            status_code=500,
            detail="N8N_VISA_SUGGESTION_WEBHOOK is not configured",
        )

    payload = {
        "sessionId": user_email,
    }

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(webhook_url, json=payload)
            response.raise_for_status()
            workflow_response = response.json()
    except httpx.HTTPStatusError as exc:
        upstream_detail = _extract_workflow_error_message(exc.response)
        if exc.response.status_code == 404:
            detail = "Workflow webhook is not registered (404). Activate the n8n workflow or use the correct webhook URL."
            if upstream_detail:
                detail = f"{detail} Upstream: {upstream_detail}"
            raise HTTPException(status_code=502, detail=detail) from exc

        detail = f"Workflow request failed with status {exc.response.status_code}"
        if upstream_detail:
            detail = f"{detail}: {upstream_detail}"
        raise HTTPException(
            status_code=502,
            detail=detail,
        ) from exc
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=504,
            detail="Workflow request timed out",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Workflow call failed: {exc}",
        ) from exc

    parsed_report = _parse_report_payload(workflow_response)

    users_collection = database.client.immigrai.users
    await users_collection.update_one(
        {"_id": user_email},
        {
            "$set": {
                "visa_suggestion.report": parsed_report,
                "visa_suggestion.last_generated_at": datetime.now(timezone.utc),
            }
        },
    )

    return parsed_report


@router.get("/latest")
async def get_latest_visa_suggestion(request: Request):
    user_email = await _get_logged_in_email(request)

    users_collection = database.client.immigrai.users
    user = await users_collection.find_one(
        {"_id": user_email},
        {"visa_suggestion": 1, "_id": 0},
    )

    visa_suggestion = (user or {}).get("visa_suggestion")
    if not visa_suggestion or not visa_suggestion.get("report"):
        raise HTTPException(status_code=404, detail="No visa suggestion report found")

    return visa_suggestion["report"]


@router.post("/select")
async def select_visa_suggestion(request: Request, payload: VisaSelectionPayload):
    user_email = await _get_logged_in_email(request)

    users_collection = database.client.immigrai.users
    user = await users_collection.find_one({"_id": user_email})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    analysis_id = payload.analysis_id
    report = ((user.get("visa_suggestion") or {}).get("report") or {})
    if not analysis_id and isinstance(report, dict):
        analysis_id = report.get("analysis_id")

    visa_type = (payload.visa_type or "").strip()
    if not visa_type:
        raise HTTPException(status_code=400, detail="visa_type is required")

    document = {
        "user_email": user_email,
        "analysis_id": analysis_id,
        "country": payload.country,
        "eligibility_score": payload.eligibility_score,
        "is_active": True,
        "notes": payload.notes or "",
        "priority": payload.priority,
        "selected_at": datetime.now(timezone.utc),
        "user_profile": {
            "full_name": user.get("full_name"),
            "onboarding": user.get("onboarding"),
        },
        "visa_type": visa_type,
    }

    selections_collection = database.client.immigrai.visa_selections
    await selections_collection.replace_one(
        {"user_email": user_email},
        document,
        upsert=True,
    )

    return {
        "message": "Visa selection saved",
        "user_email": user_email,
        "visa_type": visa_type,
    }
