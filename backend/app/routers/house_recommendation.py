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


class HouseRecommendationPayload(BaseModel):
    targeted_city: str
    budget: str
    number_of_people: int
    has_children: bool


def _extract_workflow_error_message(response: httpx.Response) -> str:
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


async def _get_logged_in_email(request: Request) -> str:
    session_id = request.cookies.get("session_id")
    if not session_id:
        raise HTTPException(status_code=401, detail="Not authenticated")

    users_collection = database.client.immigrai.users
    user = await users_collection.find_one({"_id": session_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    return user["email"]


def _parse_house_payload(payload: Any) -> dict[str, Any]:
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
            raise HTTPException(status_code=502, detail="House recommendation JSON must be an object")
        if isinstance(output, dict):
            return output

    if isinstance(data, dict):
        return data

    raise HTTPException(
        status_code=502,
        detail="Workflow returned an unsupported payload format",
    )


@router.post("/generate")
async def generate_house_recommendation(request: Request, payload: HouseRecommendationPayload):
    user_email = await _get_logged_in_email(request)

    targeted_city = payload.targeted_city.strip()
    budget = payload.budget.strip()
    number_of_people = payload.number_of_people
    has_children = payload.has_children
    if not targeted_city:
        raise HTTPException(status_code=400, detail="targeted_city is required")
    if not budget:
        raise HTTPException(status_code=400, detail="budget is required")
    if number_of_people <= 0:
        raise HTTPException(status_code=400, detail="number_of_people must be greater than 0")

    webhook_url = os.getenv("N8N_HOUSE_RECOMMENDATION_WEBHOOK", "").strip()
    if not webhook_url:
        raise HTTPException(
            status_code=500,
            detail="N8N_HOUSE_RECOMMENDATION_WEBHOOK is not configured",
        )

    workflow_payload = {
        "sessionId": user_email,
        "chatInput": (
            f"Targeted city: {targeted_city}. "
            f"Monthly budget: {budget}. "
            f"Number of people: {number_of_people}. "
            f"Children in household: {'yes' if has_children else 'no'}. "
            "Find rental accommodation suggestions with appropriate size and family suitability. "
            "If children are present, prioritize locations near schools and family-friendly facilities."
        ),
    }

    try:
        async with httpx.AsyncClient(timeout=600.0) as client:
            response = await client.post(webhook_url, json=workflow_payload)
            response.raise_for_status()
            workflow_response = response.json()
    except httpx.HTTPStatusError as exc:
        upstream_detail = _extract_workflow_error_message(exc.response)
        if exc.response.status_code == 404:
            detail = "House recommendation webhook is not registered (404). Activate the n8n workflow or use the correct webhook URL."
            if upstream_detail:
                detail = f"{detail} Upstream: {upstream_detail}"
            raise HTTPException(status_code=502, detail=detail) from exc

        detail = f"House recommendation workflow request failed with status {exc.response.status_code}"
        if upstream_detail:
            detail = f"{detail}: {upstream_detail}"
        raise HTTPException(status_code=502, detail=detail) from exc
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="House recommendation workflow request timed out") from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"House recommendation workflow call failed: {exc}") from exc

    parsed_report = _parse_house_payload(workflow_response)

    users_collection = database.client.immigrai.users
    await users_collection.update_one(
        {"_id": user_email},
        {
            "$set": {
                "house_recommendation.report": parsed_report,
                "house_recommendation.last_generated_at": datetime.now(timezone.utc),
                "house_recommendation.request": {
                    "targeted_city": targeted_city,
                    "budget": budget,
                    "number_of_people": number_of_people,
                    "has_children": has_children,
                },
            }
        },
    )

    return parsed_report


@router.get("/latest")
async def get_latest_house_recommendation(request: Request):
    user_email = await _get_logged_in_email(request)

    users_collection = database.client.immigrai.users
    user = await users_collection.find_one(
        {"_id": user_email},
        {"house_recommendation": 1, "_id": 0},
    )

    house_recommendation = (user or {}).get("house_recommendation")
    if not house_recommendation or not house_recommendation.get("report"):
        raise HTTPException(status_code=404, detail="No house recommendation report found")

    return house_recommendation["report"]
