from __future__ import annotations

import json
import os
from copy import deepcopy
from typing import Protocol

import httpx

from assistant_api.mock_engine import analyze_session as mock_analyze_session
from assistant_api.mock_engine import suggest_rewrite as mock_suggest_rewrite
from assistant_api.models import Annotation, RewriteRequest, RewriteSuggestion, WritingSession

UNSUPPORTED_STRICT_SCHEMA_KEYS = {
    "default",
    "examples",
    "format",
    "maxLength",
    "maximum",
    "minLength",
    "minimum",
    "multipleOf",
    "pattern",
    "title",
}


def strict_openai_schema(schema: dict) -> dict:
    normalized = deepcopy(schema)

    def visit(node: object) -> None:
        if isinstance(node, list):
            for item in node:
                visit(item)
            return
        if not isinstance(node, dict):
            return

        for key in UNSUPPORTED_STRICT_SCHEMA_KEYS:
            node.pop(key, None)

        if "additionalProperties" in node and "properties" not in node:
            node.pop("additionalProperties", None)
            node.setdefault("type", "object")
            node["properties"] = {}

        if node.get("type") == "object" or "properties" in node:
            properties = node.setdefault("properties", {})
            node["additionalProperties"] = False
            node["required"] = list(properties.keys())

        for value in list(node.values()):
            visit(value)

    visit(normalized)
    return normalized


def annotation_response_schema() -> dict:
    annotation_schema = Annotation.model_json_schema(ref_template="#/$defs/{model}")
    defs = annotation_schema.pop("$defs", {})
    schema = {
        "type": "object",
        "additionalProperties": False,
        "properties": {
            "annotations": {
                "type": "array",
                "items": annotation_schema,
            }
        },
        "required": ["annotations"],
    }
    if defs:
        schema["$defs"] = defs
    return strict_openai_schema(schema)


class AssistantProvider(Protocol):
    name: str

    async def analyze(self, session: WritingSession, model: str | None = None) -> WritingSession:
        ...

    async def rewrite(self, request: RewriteRequest, model: str | None = None) -> RewriteSuggestion:
        ...


class MockAssistantProvider:
    name = "mock"

    async def analyze(self, session: WritingSession, model: str | None = None) -> WritingSession:
        return mock_analyze_session(session)

    async def rewrite(self, request: RewriteRequest, model: str | None = None) -> RewriteSuggestion:
        return mock_suggest_rewrite(request)


class OpenAIAssistantProvider:
    name = "openai"

    def __init__(self, api_key: str | None = None):
        self.api_key = api_key or os.getenv("OPENAI_API_KEY")
        self.base_url = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1")

    @property
    def available(self) -> bool:
        return bool(self.api_key)

    async def analyze(self, session: WritingSession, model: str | None = None) -> WritingSession:
        if not self.api_key:
            raise ValueError("OPENAI_API_KEY is not configured")
        payload = {
            "model": model or os.getenv("OPENAI_WRITING_MODEL", "gpt-5.5"),
            "input": [
                {
                    "role": "system",
                    "content": (
                        "You annotate markdown drafts for a writing assistant. "
                        "Return only annotations that point to exact substrings in the draft. "
                        "Use paragraph/sentence/span selectors and preserve the document text."
                    ),
                },
                {
                    "role": "user",
                    "content": json.dumps(
                        {
                            "revision_id": session.revision_id,
                            "source_markdown": session.source_markdown,
                            "context": session.context.model_dump(mode="json"),
                            "content_plan": session.content_plan.model_dump(mode="json"),
                        },
                        ensure_ascii=False,
                    ),
                },
            ],
            "text": {
                "format": {
                    "type": "json_schema",
                    "name": "writing_annotations",
                    "strict": True,
                    "schema": annotation_response_schema(),
                }
            },
        }
        data = await self._responses(payload)
        parsed = self._extract_json(data)
        session.annotations = [Annotation.model_validate(item) for item in parsed.get("annotations", [])]
        for annotation in session.annotations:
            annotation.provenance.setdefault("provider", "openai")
            annotation.provenance.setdefault("model", payload["model"])
        return session

    async def rewrite(self, request: RewriteRequest, model: str | None = None) -> RewriteSuggestion:
        if not self.api_key:
            raise ValueError("OPENAI_API_KEY is not configured")
        payload = {
            "model": model or os.getenv("OPENAI_WRITING_MODEL", "gpt-5.5"),
            "input": [
                {
                    "role": "system",
                    "content": (
                        "You produce localized markdown rewrites. Rewrite only the selected text. "
                        "Preserve the selected span's communicative function unless instructed otherwise."
                    ),
                },
                {
                    "role": "user",
                    "content": json.dumps(request.model_dump(mode="json"), ensure_ascii=False),
                },
            ],
            "text": {
                "format": {
                    "type": "json_schema",
                    "name": "rewrite_suggestion",
                    "strict": True,
                    "schema": strict_openai_schema(
                        RewriteSuggestion.model_json_schema(ref_template="#/$defs/{model}")
                    ),
                }
            },
        }
        data = await self._responses(payload)
        parsed = self._extract_json(data)
        suggestion = RewriteSuggestion.model_validate(parsed)
        suggestion.selector = request.selector
        return suggestion

    async def _responses(self, payload: dict) -> dict:
        async with httpx.AsyncClient(timeout=90.0) as client:
            response = await client.post(
                f"{self.base_url}/responses",
                headers={
                    "Authorization": f"Bearer {self.api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            response.raise_for_status()
            return response.json()

    def _extract_json(self, data: dict) -> dict:
        if "output_parsed" in data and isinstance(data["output_parsed"], dict):
            return data["output_parsed"]
        for item in data.get("output", []):
            for content in item.get("content", []):
                if isinstance(content.get("parsed"), dict):
                    return content["parsed"]
                text = content.get("text")
                if isinstance(text, str):
                    try:
                        return json.loads(text)
                    except json.JSONDecodeError:
                        continue
        text = data.get("output_text")
        if isinstance(text, str):
            return json.loads(text)
        raise ValueError("OpenAI response did not contain parseable structured output")


def get_provider(name: str) -> AssistantProvider:
    if name == "mock":
        return MockAssistantProvider()
    if name == "openai":
        return OpenAIAssistantProvider()
    raise ValueError(f"unknown provider: {name}")


def list_provider_models() -> list[dict]:
    openai = OpenAIAssistantProvider()
    providers = [
        {
            "provider": "mock",
            "models": ["mock-deterministic-v1"],
            "available": True,
            "disclosure": "Local deterministic mock; no document text leaves this machine.",
        }
    ]
    providers.append(
        {
            "provider": "openai",
            "models": [os.getenv("OPENAI_WRITING_MODEL", "gpt-5.5")],
            "available": openai.available,
            "disclosure": "Sends selected draft text and writing context to the OpenAI Responses API.",
        }
    )
    return providers
