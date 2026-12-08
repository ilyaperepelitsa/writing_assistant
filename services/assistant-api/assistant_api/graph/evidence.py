"""Sources, quotes and basis (2.6): proving that quoted words are in a stored source."""

from __future__ import annotations

import hashlib
import json
import re
from typing import Any, Literal

from assistant_api.graph.models import Basis, Producer, QuoteRef, SourceKind, SourceText

Channel = Literal["model", "board"]
CONTEXT_CHARS = 32
_LOCATOR = re.compile(r"chars:(\d+)-(\d+)")
_NUMBER = re.compile(r"(?<![\w.,])\d+(?:[.,]\d+)*(?!\w|[.,]\d)")


class QuoteError(Exception):
    """quote_not_found, quote_ambiguous or quote_invalid."""

    def __init__(self, code: str, message: str = "") -> None:
        super().__init__(f"{code}: {message}" if message else code)
        self.code = code
        self.message = message


def canonical_sha256(value: Any) -> str:
    payload = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def text_sha256(text: str) -> str:
    """Hash of a source text: sha256 of its UTF-8 bytes (the hashes printed in 6.1)."""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def span_sha256(source_id: str, start: int, end: int, exact: str) -> str:
    return canonical_sha256({"source_id": source_id, "start": start, "end": end, "exact": exact})


def make_source(label: str, kind: SourceKind, text: str, *, added_by: Producer) -> SourceText:
    return SourceText(
        label=label, kind=kind, text=text, text_sha256=text_sha256(text), added_by=added_by
    )


def _matches(text: str, exact: str, flexible_whitespace: bool) -> list[tuple[int, int]]:
    if flexible_whitespace:
        words = exact.split()
        if not words:
            return []
        pattern = re.compile(r"\s+".join(re.escape(w) for w in words))
        return [(m.start(), m.end()) for m in pattern.finditer(text)]
    if not exact:
        return []
    out: list[tuple[int, int]] = []
    start = text.find(exact)
    while start != -1:
        out.append((start, start + len(exact)))
        start = text.find(exact, start + 1)
    return out


def locate_quote(
    text: str,
    exact: str,
    prefix: str = "",
    suffix: str = "",
    *,
    flexible_whitespace: bool = False,
) -> tuple[int, int]:
    """Return (start, end) of the one place `exact` occurs. Never returns the first of several."""
    found = _matches(text, exact, flexible_whitespace)
    if not found:
        raise QuoteError("quote_not_found", f"{exact[:60]!r} is not in the source.")
    if len(found) > 1:
        found = [
            (s, e) for s, e in found if text[:s].endswith(prefix) and text[e:].startswith(suffix)
        ]
    if len(found) != 1:
        raise QuoteError(
            "quote_ambiguous",
            f"{exact[:60]!r} occurs more than once; add the words just before or after it.",
        )
    return found[0]


def make_quote_ref(
    source: SourceText,
    exact: str,
    prefix: str = "",
    suffix: str = "",
    *,
    flexible_whitespace: bool = False,
) -> QuoteRef:
    start, end = locate_quote(
        source.text, exact, prefix, suffix, flexible_whitespace=flexible_whitespace
    )
    stored = source.text[start:end]
    return QuoteRef(
        source_id=source.id,
        exact=stored,
        char_start=start,
        char_end=end,
        prefix=source.text[max(0, start - CONTEXT_CHARS) : start],
        suffix=source.text[end : end + CONTEXT_CHARS],
        span_sha256=span_sha256(source.id, start, end, stored),
    )


def verify_quote_ref(source: SourceText, ref: QuoteRef) -> str | None:
    """None when the stored reference still holds, else "quote_invalid"."""
    if (
        ref.source_id != source.id
        or text_sha256(source.text) != source.text_sha256
        or not 0 <= ref.char_start < ref.char_end <= len(source.text)
        or source.text[ref.char_start : ref.char_end] != ref.exact
        or span_sha256(source.id, ref.char_start, ref.char_end, ref.exact) != ref.span_sha256
    ):
        return "quote_invalid"
    return None


def locator(ref: QuoteRef) -> str:
    return f"chars:{ref.char_start}-{ref.char_end}"


def resolve_locator(value: str, source: SourceText) -> str:
    match = _LOCATOR.fullmatch(value)
    if match is None:
        raise QuoteError("quote_invalid", f"{value!r} is not a chars:start-end locator.")
    start, end = int(match.group(1)), int(match.group(2))
    if not start < end <= len(source.text):
        raise QuoteError("quote_invalid", f"{value!r} is outside {source.label!r}.")
    return source.text[start:end]


def number_tokens(text: str) -> set[str]:
    """Whole number tokens: "14 January" gives {"14"}, never "4"."""
    return set(_NUMBER.findall(text))


def missing_numbers(text: str, source_text: str) -> list[str]:
    """Numbers in `text` that are not number tokens of the source, in order of appearance."""
    known = number_tokens(source_text)
    out: list[str] = []
    for token in _NUMBER.findall(text):
        if token not in known and token not in out:
            out.append(token)
    return out


def initial_basis(channel: Channel, quote: QuoteRef | None) -> Basis:
    if quote is not None:
        return "quoted"
    return "stated" if channel == "board" else "unconfirmed"


def basis_after_text_edit(basis: Basis | None, channel: Channel) -> Basis | None:
    """Quoted keeps its quote; stated edited by the model needs confirming again."""
    if basis == "stated" and channel == "model":
        return "unconfirmed"
    return basis
