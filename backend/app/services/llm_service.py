"""LLM provider abstraction for the PDF Copilot feature.

- MockProvider: rule-based field-level suggestions using the applicant profile.
- DeepSeekProvider: real LLM via DeepSeek V4 (OpenAI-compatible API).
  * model: deepseek-v4-pro (smart) or deepseek-v4-flash (fast/cheap)
  * base_url: https://api.deepseek.com
  * Uses JSON mode for structured suggestions.
  * Gracefully falls back to MockProvider on any API failure.
"""
from __future__ import annotations

import json
import logging
import os
import re
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Env-based config (aligned with the rest of the main platform)
# ---------------------------------------------------------------------------

def _cfg(key: str, default: str = "") -> str:
    return os.getenv(key, default)


@dataclass
class FieldSuggestion:
    value: Any
    confidence: float
    rationale: str
    source_fields: list[str]


class LLMProvider(ABC):
    name: str = "base"

    @abstractmethod
    def suggest_field(
        self,
        field: dict[str, Any],
        profile: dict[str, Any],
        context: dict[str, Any] | None = None,
    ) -> FieldSuggestion | None: ...

    @abstractmethod
    def chat(
        self,
        messages: list[dict[str, str]],
        profile: dict[str, Any],
        form_context: dict[str, Any] | None = None,
    ) -> dict[str, Any]: ...


# =============================================================================
# Mock rule-based matcher (kept as default + fallback)
# =============================================================================

# Rules match against the field's name/label/tooltip text and extract values
# from the user's profile dict. The profile now comes from `users.onboarding`
# (merged with top-level user fields like full_name/email), so keys here
# mirror the onboarding model + a few compound ones.
#
# Each rule: (regex, [profile_keys_to_try], friendly_label)
FIELD_RULES: list[tuple[re.Pattern, list[str], str]] = [
    # Name — onboarding has a single `name` field; fall back to top-level `full_name`.
    (re.compile(r"given|first.?name|forename"), ["name", "full_name"], "Given/First name"),
    (re.compile(r"family|last.?name|surname"), ["name", "full_name"], "Family/Last name"),
    (re.compile(r"middle.?name"), ["name", "full_name"], "Middle name"),
    (re.compile(r"full.?name|applicant.?name"), ["name", "full_name"], "Full name"),
    # Contact
    (re.compile(r"email|e-?mail"), ["email"], "Email"),
    # Identity
    (re.compile(r"nationality|citizen"), ["nationality"], "Nationality"),
    (re.compile(r"sex|gender"), ["sex"], "Sex"),
    # Birth
    (re.compile(r"(date|dob).*(of.?birth|birth)|d\.?o\.?b\.?|date.?of.?birth"), ["date_of_birth"], "Date of birth"),
    (re.compile(r"city.?of.?birth|birth.?city"), ["city_of_birth"], "City of birth"),
    (re.compile(r"country.?of.?birth|birth.?country|place.?of.?birth|birth.?place"), ["country_of_birth"], "Country of birth"),
    # Passport
    (re.compile(r"passport.*(number|no|#)|passport$"), ["passport_number"], "Passport number"),
    (re.compile(r"passport.*(issue|issued|issuance)|issue.?date|issuance.?date"), ["passport_issue_date"], "Passport issue date"),
    (re.compile(r"passport.*(expir|valid)|expir(y|ation).?date"), ["passport_expiry_date"], "Passport expiry date"),
    (re.compile(r"passport.?(type|issuer)|issuing.?country|issuing.?authority"), ["passport_type"], "Passport issuer"),
    # Work / education
    (re.compile(r"occupation|job.?title|profession|employ(ment|ed)"), ["occupation"], "Occupation"),
    (re.compile(r"marital|marriage|family.?status"), ["family_status"], "Marital / family status"),
    (re.compile(r"age"), ["age"], "Age"),
    (re.compile(r"education|degree|school"), ["education"], "Education"),
    (re.compile(r"work.?exp|years.?(of.)?exp"), ["work_experience"], "Work experience (years)"),
]


class MockProvider(LLMProvider):
    name = "mock"

    def suggest_field(self, field, profile, context=None):
        name = (field.get("name") or "").lower()
        label = (field.get("label") or "").lower()
        tooltip = (field.get("tooltip") or "").lower()
        search = f"{name} {label} {tooltip}"

        for pattern, keys, label_txt in FIELD_RULES:
            if pattern.search(search):
                parts = [profile.get(k) for k in keys if profile.get(k)]
                if not parts:
                    return FieldSuggestion(
                        value=None,
                        confidence=0.0,
                        rationale=(
                            f"This looks like a **{label_txt}** field, but we "
                            f"don't have it in your onboarding profile yet. "
                            f"Fill in \"{', '.join(keys)}\" on the onboarding "
                            f"page to get a suggestion here."
                        ),
                        source_fields=keys,
                    )
                value = " ".join(str(p) for p in parts)

                if field.get("type") in ("select", "radio") and field.get("options"):
                    match = _best_option_match(value, field["options"])
                    if match:
                        return FieldSuggestion(
                            value=match,
                            confidence=0.85,
                            rationale=(
                                f"Matched **{label_txt}** from your profile "
                                f"(\"{value}\") to option \"{match}\"."
                            ),
                            source_fields=keys,
                        )
                return FieldSuggestion(
                    value=value,
                    confidence=0.9 if len(keys) == 1 else 0.75,
                    rationale=f"Pulled **{label_txt}** directly from your profile.",
                    source_fields=keys,
                )

        return FieldSuggestion(
            value=None,
            confidence=0.0,
            rationale=(
                "I don't recognize this field from common immigration fields. "
                "Check the form's tooltip or instructions. If it's recurring, "
                "consider adding the info to your profile."
            ),
            source_fields=[],
        )

    def chat(self, messages, profile, form_context=None):
        user_msg = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
        low = user_msg.lower()

        reply_parts: list[str] = []
        suggestions: list[dict[str, Any]] = []

        if not user_msg.strip():
            reply_parts.append("Hi! I'm your immigration copilot. Ask me anything about the current form.")
        elif any(w in low for w in ("hi", "hello", "hey", "你好")):
            name = profile.get("given_name") or "there"
            reply_parts.append(f"Hey {name} 👋 — I can help you fill this form. Click any field and I'll suggest a value, or ask me a question.")
        elif "autofill" in low or "fill all" in low or "auto fill" in low or "自动填" in low:
            if form_context and form_context.get("fields"):
                count = 0
                for f in form_context["fields"]:
                    s = self.suggest_field(f, profile)
                    if s and s.value is not None and s.confidence >= 0.7:
                        suggestions.append({
                            "field": f["name"],
                            "value": s.value,
                            "confidence": s.confidence,
                            "rationale": s.rationale,
                        })
                        count += 1
                reply_parts.append(f"I found **{count}** field(s) I can autofill from your profile. Review them in the form.")
            else:
                reply_parts.append("Open a form first, then ask me to autofill.")
        elif "missing" in low or "required" in low or "what do i need" in low:
            if form_context and form_context.get("fields"):
                values = form_context.get("values") or {}
                missing = [f["name"] for f in form_context["fields"] if f.get("required") and not values.get(f["name"])]
                if missing:
                    reply_parts.append("These required fields are still empty:\n- " + "\n- ".join(missing[:20]))
                else:
                    reply_parts.append("All required fields are filled. ✅")
            else:
                reply_parts.append("Open a form and I'll check for missing required fields.")
        else:
            reply_parts.append(
                "I can help you with this form. Try:\n"
                "• Click 💡 next to any field for a suggestion\n"
                "• Ask me to \"autofill from my profile\"\n"
                "• Ask \"what required fields are missing?\""
            )

        return {"reply": "\n\n".join(reply_parts), "suggestions": suggestions}


def _best_option_match(value: str, options: list[str]) -> str | None:
    v = value.strip().lower()
    for opt in options:
        if opt.lower() == v:
            return opt
    for opt in options:
        if v in opt.lower() or opt.lower() in v:
            return opt
    return None


# =============================================================================
# DeepSeek V4 Provider (OpenAI-compatible)
# =============================================================================

_SYSTEM_PROMPT = """You are an expert immigration form copilot. You help users fill out \
official immigration forms (e.g. USCIS, IRCC, UKVI, DHA) accurately.

You are given:
- The applicant's structured PROFILE (facts you can trust).
- The current FORM context (fields the user is filling).
- The field in question and/or a chat message.

Rules:
- Only claim a value if it's supported by the profile. Never invent personal data.
- For checkboxes/radio/select, pick from the provided options when possible.
- Confidence: 0.9+ if direct profile field; 0.7-0.85 if derived/combined; \
<0.6 if uncertain; 0.0 if you can't suggest anything.
- Be concise. One short paragraph of rationale is enough.
- Respond in the same language the user chats in (default: English).

CRITICAL OUTPUT RULES:
- Return ONLY a raw JSON object. No prose before or after.
- No markdown code fences (```json or ```).
- No comments, no trailing commas.
- Use null for unknown values, not the string "null".
- The entire response must be parseable by `json.loads` as-is.
"""

_FIELD_JSON_SCHEMA = {
    "type": "object",
    "properties": {
        "value": {"description": "Suggested value to fill (string, bool, or null if unknown)."},
        "confidence": {"type": "number", "description": "0.0 to 1.0 confidence score."},
        "rationale": {"type": "string", "description": "1-2 short sentences explaining the suggestion."},
        "source_fields": {
            "type": "array", "items": {"type": "string"},
            "description": "Profile keys used, e.g. [\"given_name\"].",
        },
    },
    "required": ["value", "confidence", "rationale", "source_fields"],
}

_CHAT_JSON_SCHEMA = {
    "type": "object",
    "properties": {
        "reply": {"type": "string", "description": "Natural-language reply shown to the user."},
        "suggestions": {
            "type": "array",
            "description": "Optional batch field suggestions to apply to the form.",
            "items": {
                "type": "object",
                "properties": {
                    "field": {"type": "string"},
                    "value": {},
                    "confidence": {"type": "number"},
                    "rationale": {"type": "string"},
                },
                "required": ["field", "value", "confidence"],
            },
        },
    },
    "required": ["reply", "suggestions"],
}


class DeepSeekProvider(LLMProvider):
    """DeepSeek V4 provider via OpenAI-compatible ChatCompletions API."""

    name = "deepseek"

    def __init__(self):
        from openai import OpenAI

        api_key = _cfg("DEEPSEEK_API_KEY")
        if not api_key:
            raise RuntimeError("DEEPSEEK_API_KEY is not configured")
        self.client = OpenAI(
            api_key=api_key,
            base_url=_cfg("DEEPSEEK_BASE_URL", "https://api.deepseek.com"),
            timeout=45.0,
        )
        self.model = _cfg("DEEPSEEK_MODEL", "deepseek-v4-flash")
        self.enable_thinking = _cfg("DEEPSEEK_ENABLE_THINKING", "false").lower() == "true"
        self._fallback = MockProvider()

    def _extra_body(self) -> dict[str, Any]:
        return {"enable_thinking": bool(self.enable_thinking)}

    def _completion(
        self,
        messages: list[dict[str, str]],
        *,
        json_mode: bool = True,
        temperature: float = 0.2,
    ) -> str:
        kwargs: dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
        }
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}
        extra = self._extra_body()
        if extra:
            kwargs["extra_body"] = extra
        resp = self.client.chat.completions.create(**kwargs)
        return resp.choices[0].message.content or ""

    @staticmethod
    def _parse_json(raw: str) -> dict[str, Any]:
        if not raw:
            raise ValueError("empty response")
        s = raw.strip()
        if s.startswith("```"):
            first_nl = s.find("\n")
            if first_nl != -1:
                s = s[first_nl + 1:]
            if s.rstrip().endswith("```"):
                s = s.rstrip()[:-3].rstrip()
        try:
            return json.loads(s)
        except json.JSONDecodeError:
            pass
        start = s.find("{")
        end = s.rfind("}")
        if start != -1 and end != -1 and end > start:
            candidate = s[start:end + 1]
            return json.loads(candidate)
        raise ValueError(f"Could not extract JSON from response: {raw[:200]!r}")

    def suggest_field(self, field, profile, context=None):
        try:
            user_payload = {
                "field": {
                    "name": field.get("name"),
                    "label": field.get("label"),
                    "type": field.get("type"),
                    "tooltip": field.get("tooltip"),
                    "options": field.get("options"),
                    "required": field.get("required"),
                    "page": field.get("page"),
                },
                "profile": {k: v for k, v in profile.items() if v not in (None, "")},
                "already_filled_values": (context or {}).get("values", {}),
            }
            page_text = None
            if context and context.get("pages_text") and field.get("page"):
                pages = context["pages_text"]
                idx = int(field["page"]) - 1
                if 0 <= idx < len(pages):
                    page_text = pages[idx][:1500]
            if page_text:
                user_payload["page_text_excerpt"] = page_text

            prompt = (
                _SYSTEM_PROMPT
                + "\n\nReturn ONLY a JSON object matching this schema:\n"
                + json.dumps(_FIELD_JSON_SCHEMA, indent=2)
            )
            raw = self._completion(
                [
                    {"role": "system", "content": prompt},
                    {
                        "role": "user",
                        "content": (
                            "Suggest a value for this form field. The `label` "
                            "(visual text next to the field on the PDF) is the "
                            "authoritative description — the `name` is often a "
                            "cryptic internal identifier.\n\n"
                            + json.dumps(user_payload, ensure_ascii=False)
                        ),
                    },
                ],
                json_mode=True,
                temperature=0.1,
            )
            data = self._parse_json(raw)
            return FieldSuggestion(
                value=data.get("value"),
                confidence=float(data.get("confidence", 0.0)),
                rationale=str(data.get("rationale", "")),
                source_fields=list(data.get("source_fields") or []),
            )
        except Exception as e:
            logger.warning("DeepSeek suggest_field failed, falling back to mock: %s", e)
            return self._fallback.suggest_field(field, profile, context)

    def chat(self, messages, profile, form_context=None):
        try:
            compact_fields = None
            if form_context and form_context.get("fields"):
                compact_fields = [
                    {
                        "name": f["name"],
                        "label": f.get("label"),
                        "type": f.get("type"),
                        "required": f.get("required", False),
                        "options": f.get("options"),
                        "page": f.get("page"),
                    }
                    for f in form_context["fields"]
                ]

            pages_excerpt: list[dict[str, Any]] = []
            if form_context and form_context.get("pages_text"):
                total = 0
                BUDGET = 12000
                for i, p in enumerate(form_context["pages_text"]):
                    if not p:
                        continue
                    remaining = BUDGET - total
                    if remaining <= 200:
                        pages_excerpt.append({
                            "page": i + 1,
                            "text": "[…additional pages omitted for brevity…]",
                        })
                        break
                    snippet = p[:remaining]
                    pages_excerpt.append({"page": i + 1, "text": snippet})
                    total += len(snippet)

            context_payload = {
                "profile": {k: v for k, v in profile.items() if v not in (None, "")},
                "form": (
                    {
                        "name": form_context.get("name"),
                        "fields": compact_fields,
                        "values": form_context.get("values", {}),
                        "pdf_text_by_page": pages_excerpt,
                    }
                    if form_context
                    else None
                ),
            }

            prompt = (
                _SYSTEM_PROMPT
                + "\n\nYou are chatting with the user about filling the form. "
                + "When they ask a question, USE `form.pdf_text_by_page` to "
                + "ground your answer in the actual form content — don't make "
                + "up form-specific rules. When referring to a field, use its "
                + "`label` (human-readable) rather than `name` (internal id).\n\n"
                + "If the user asks to autofill, populate `suggestions` with field/value "
                + "pairs you can confidently derive from the profile. Use the field's "
                + "`label` (not `name`) to decide what each field is asking for.\n"
                + "Otherwise leave `suggestions` empty.\n"
                + "Return ONLY a JSON object matching this schema:\n"
                + json.dumps(_CHAT_JSON_SCHEMA, indent=2)
            )

            chat_messages = [
                {"role": "system", "content": prompt},
                {
                    "role": "system",
                    "content": "CONTEXT:\n" + json.dumps(context_payload, ensure_ascii=False),
                },
            ]
            chat_messages.extend(messages[-20:])

            raw = self._completion(chat_messages, json_mode=True, temperature=0.3)
            data = self._parse_json(raw)
            return {
                "reply": str(data.get("reply", "")),
                "suggestions": list(data.get("suggestions") or []),
            }
        except Exception as e:
            logger.warning("DeepSeek chat failed, falling back to mock: %s", e)
            return self._fallback.chat(messages, profile, form_context)


# =============================================================================
# Factory
# =============================================================================

_cached_provider: LLMProvider | None = None


def get_provider() -> LLMProvider:
    """Return the configured LLM provider (cached)."""
    global _cached_provider
    if _cached_provider is not None:
        return _cached_provider

    name = (_cfg("LLM_PROVIDER", "mock")).lower()
    if name == "deepseek":
        try:
            _cached_provider = DeepSeekProvider()
            logger.info("LLM provider: DeepSeek (%s)", _cfg("DEEPSEEK_MODEL"))
        except Exception as e:
            logger.error("Failed to init DeepSeekProvider, falling back to Mock: %s", e)
            _cached_provider = MockProvider()
    else:
        _cached_provider = MockProvider()
        logger.info("LLM provider: Mock")
    return _cached_provider


def provider_info() -> dict[str, Any]:
    """Expose provider metadata for the UI status badge."""
    p = get_provider()
    info: dict[str, Any] = {"name": p.name}
    if isinstance(p, DeepSeekProvider):
        info["model"] = _cfg("DEEPSEEK_MODEL", "deepseek-v4-flash")
        info["thinking"] = _cfg("DEEPSEEK_ENABLE_THINKING", "false").lower() == "true"
    return info
