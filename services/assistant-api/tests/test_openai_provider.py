import asyncio
import json

import pytest

from assistant_api import providers as provider_module
from assistant_api.models import Annotation, RewriteRequest, TextSelector, WritingSession
from assistant_api.providers import OpenAIAssistantProvider

UNSUPPORTED_STRICT_KEYS = {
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


class FakeResponse:
    def __init__(self, payload: dict, error: Exception | None = None):
        self.payload = payload
        self.error = error

    def raise_for_status(self) -> None:
        if self.error:
            raise self.error

    def json(self) -> dict:
        return self.payload


class FakeAsyncClient:
    payload: dict = {}
    error: Exception | None = None
    calls: list[dict] = []

    def __init__(self, timeout: float):
        self.timeout = timeout

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return None

    async def post(self, url: str, headers: dict, json: dict) -> FakeResponse:
        self.calls.append({"url": url, "headers": headers, "json": json, "timeout": self.timeout})
        return FakeResponse(self.payload, self.error)


def install_fake_httpx(monkeypatch, payload: dict, error: Exception | None = None) -> None:
    FakeAsyncClient.payload = payload
    FakeAsyncClient.error = error
    FakeAsyncClient.calls = []
    monkeypatch.setattr(provider_module.httpx, "AsyncClient", FakeAsyncClient)


def assert_strict_schema_subset(schema: dict) -> None:
    def visit(node: object) -> None:
        if isinstance(node, list):
            for item in node:
                visit(item)
            return
        if not isinstance(node, dict):
            return

        assert not (UNSUPPORTED_STRICT_KEYS & set(node))
        if node.get("type") == "object" or "properties" in node:
            properties = node.get("properties", {})
            assert node.get("additionalProperties") is False
            assert set(node.get("required", [])) == set(properties)
        assert not isinstance(node.get("additionalProperties"), dict)

        for value in node.values():
            visit(value)

    visit(schema)


def test_openai_analyze_parses_structured_annotations(monkeypatch):
    session = WritingSession(source_markdown="Alpha beta.")
    selector = TextSelector(
        revision_id=session.revision_id,
        kind="sentence",
        char_start=0,
        char_end=11,
        exact="Alpha beta.",
    )
    annotation = Annotation(
        selector=selector,
        label="clarity",
        message="Clarify the sentence.",
        importance="high",
    )
    install_fake_httpx(
        monkeypatch,
        {"output": [{"content": [{"parsed": {"annotations": [annotation.model_dump(mode="json")]}}]}]},
    )

    provider = OpenAIAssistantProvider(api_key="sk-test")
    analyzed = asyncio.run(provider.analyze(session, model="gpt-test"))

    assert analyzed.annotations[0].message == "Clarify the sentence."
    assert analyzed.annotations[0].provenance["provider"] == "openai"
    assert analyzed.annotations[0].provenance["model"] == "gpt-test"
    assert FakeAsyncClient.calls[0]["url"].endswith("/responses")
    assert FakeAsyncClient.calls[0]["headers"]["Authorization"] == "Bearer sk-test"
    sent_schema = FakeAsyncClient.calls[0]["json"]["text"]["format"]["schema"]
    assert "$defs" in sent_schema
    assert_strict_schema_subset(sent_schema)


def test_openai_rewrite_parses_output_text_and_preserves_request_selector(monkeypatch):
    selector = TextSelector(
        revision_id="rev_1",
        kind="span",
        char_start=0,
        char_end=5,
        exact="Alpha",
    )
    request = RewriteRequest(
        session_id="session_1",
        expected_revision_id="rev_1",
        selector=selector,
        instruction="make this clearer",
        provider="openai",
    )
    install_fake_httpx(
        monkeypatch,
        {
            "output_text": json.dumps(
                {
                    "replacement_markdown": "Clearer alpha",
                    "rationale": "Localized rewrite.",
                    "confidence": 0.8,
                    "warnings": [],
                }
            )
        },
    )

    suggestion = asyncio.run(OpenAIAssistantProvider(api_key="sk-test").rewrite(request))

    assert suggestion.replacement_markdown == "Clearer alpha"
    assert suggestion.selector == selector
    sent_payload = FakeAsyncClient.calls[0]["json"]
    assert sent_payload["text"]["format"]["name"] == "rewrite_suggestion"
    assert_strict_schema_subset(sent_payload["text"]["format"]["schema"])


def test_openai_provider_propagates_http_errors(monkeypatch):
    install_fake_httpx(monkeypatch, {}, RuntimeError("upstream failed"))

    provider = OpenAIAssistantProvider(api_key="sk-test")

    with pytest.raises(RuntimeError, match="upstream failed"):
        asyncio.run(provider._responses({"model": "gpt-test", "input": []}))
