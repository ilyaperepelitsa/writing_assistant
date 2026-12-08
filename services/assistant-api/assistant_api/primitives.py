from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field

Emphasis = Literal["low", "medium", "high", "critical"]


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid4().hex[:12]}"


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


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
