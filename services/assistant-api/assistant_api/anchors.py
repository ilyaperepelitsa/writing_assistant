from __future__ import annotations

from dataclasses import dataclass

from assistant_api.models import TextSelector


@dataclass(frozen=True)
class AnchorMatch:
    start: int
    end: int
    confidence: float


def locate_selector(text: str, selector: TextSelector) -> AnchorMatch | None:
    if selector.char_end >= selector.char_start and text[selector.char_start:selector.char_end] == selector.exact:
        return AnchorMatch(selector.char_start, selector.char_end, 1.0)

    if selector.exact:
        first = text.find(selector.exact)
        if first >= 0 and text.find(selector.exact, first + 1) < 0:
            return AnchorMatch(first, first + len(selector.exact), 0.8)

    if selector.prefix or selector.suffix:
        prefix_at = text.find(selector.prefix) if selector.prefix else 0
        if prefix_at >= 0:
            search_from = prefix_at + len(selector.prefix)
            exact_at = text.find(selector.exact, search_from)
            if exact_at >= 0:
                after = exact_at + len(selector.exact)
                if not selector.suffix or text.startswith(selector.suffix, after):
                    return AnchorMatch(exact_at, after, 0.7)

    return None


def apply_replacement(text: str, selector: TextSelector, replacement: str) -> str:
    match = locate_selector(text, selector)
    if match is None:
        raise ValueError("selector no longer matches the current document revision")
    return text[: match.start] + replacement + text[match.end :]


def selector_for(text: str, revision_id: str, start: int, end: int, kind: str) -> TextSelector:
    prefix_start = max(0, start - 32)
    suffix_end = min(len(text), end + 32)
    return TextSelector(
        revision_id=revision_id,
        kind=kind,  # type: ignore[arg-type]
        char_start=start,
        char_end=end,
        exact=text[start:end],
        prefix=text[prefix_start:start],
        suffix=text[end:suffix_end],
    )
