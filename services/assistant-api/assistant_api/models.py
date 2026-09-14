from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid4().hex[:12]}"


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


DetailType = Literal["fact", "example", "argument", "counterpoint", "tone", "constraint"]
DetailLevel = Literal["brief", "normal", "deep"]
Importance = Literal["low", "medium", "high", "must_include"]
Emphasis = Literal["low", "medium", "high", "critical"]


class ClarifyingDetail(BaseModel):
    id: str = Field(default_factory=lambda: new_id("detail"))
    detail_type: DetailType
    text: str
    detail_level: DetailLevel = "normal"
    importance: Importance = "medium"


class ParagraphPlan(BaseModel):
    paragraph_id: str = Field(default_factory=lambda: new_id("p"))
    index: int
    theme: str
    emphasis: Emphasis = "medium"
    details: list[ClarifyingDetail] = Field(default_factory=list)
    important_points: list[str] = Field(default_factory=list)
    sentence_count_min: int = Field(default=2, ge=1, le=12)
    sentence_count_max: int = Field(default=4, ge=1, le=16)
    words_per_sentence_min: int = Field(default=10, ge=3, le=40)
    words_per_sentence_max: int = Field(default=22, ge=4, le=60)
    desired_role: Literal["intro", "body", "transition", "evidence", "conclusion"] = "body"


class ContentPlan(BaseModel):
    paragraphs: list[ParagraphPlan] = Field(default_factory=list)


class WritingContext(BaseModel):
    intent: str = "Communicate the idea clearly."
    audience: str | None = None
    markdown_style: Literal["plain", "article", "outline", "proposal", "email", "custom"] = "plain"
    target_paragraph_count: int = Field(default=3, ge=1, le=20)
    important_points: list[str] = Field(default_factory=list)
    constraints: list[str] = Field(default_factory=list)
    highlight_important: bool = True
    allow_bullets: bool = False


class TextSelector(BaseModel):
    revision_id: str
    kind: Literal["document", "paragraph", "sentence", "span"]
    char_start: int = Field(ge=0)
    char_end: int = Field(ge=0)
    exact: str
    paragraph_id: str | None = None
    sentence_id: str | None = None
    prefix: str = ""
    suffix: str = ""


class Annotation(BaseModel):
    id: str = Field(default_factory=lambda: new_id("ann"))
    selector: TextSelector
    label: Literal["clarity", "emphasis", "missing_detail", "style", "structure", "argument"]
    message: str
    importance: Literal["low", "medium", "high"] = "medium"
    rewrite_policy: Literal["replace", "expand", "compress", "reframe", "preserve_meaning"] = (
        "preserve_meaning"
    )
    provenance: dict[str, str] = Field(default_factory=dict)


class WritingSession(BaseModel):
    id: str = Field(default_factory=lambda: new_id("session"))
    revision_id: str = Field(default_factory=lambda: new_id("rev"))
    title: str = "Untitled session"
    source_markdown: str = ""
    context: WritingContext = Field(default_factory=WritingContext)
    content_plan: ContentPlan = Field(default_factory=ContentPlan)
    annotations: list[Annotation] = Field(default_factory=list)
    rewrite_suggestions: list["RewriteSuggestion"] = Field(default_factory=list)
    created_at: str = Field(default_factory=now_iso)
    updated_at: str = Field(default_factory=now_iso)


class CreateSessionRequest(BaseModel):
    title: str = "Untitled session"
    source_markdown: str = ""
    context: WritingContext = Field(default_factory=WritingContext)
    content_plan: ContentPlan = Field(default_factory=ContentPlan)


class AnalyzeRequest(BaseModel):
    provider: Literal["mock", "openai"] = "mock"
    model: str | None = None


class RewriteRequest(BaseModel):
    session_id: str
    expected_revision_id: str
    selector: TextSelector
    instruction: str
    provider: Literal["mock", "openai"] = "mock"
    model: str | None = None
    intent_overrides: dict | None = None
    detail_overrides: list[ClarifyingDetail] = Field(default_factory=list)


class RewriteSuggestion(BaseModel):
    id: str = Field(default_factory=lambda: new_id("rw"))
    request_id: str = Field(default_factory=lambda: new_id("req"))
    replacement_markdown: str
    rationale: str
    confidence: float = Field(ge=0, le=1)
    warnings: list[str] = Field(default_factory=list)
    selector: TextSelector | None = None
    status: Literal["pending", "accepted", "rejected"] = "pending"


class ApplyRewriteRequest(BaseModel):
    expected_revision_id: str
    suggestion_id: str


class RejectRewriteRequest(BaseModel):
    suggestion_id: str
