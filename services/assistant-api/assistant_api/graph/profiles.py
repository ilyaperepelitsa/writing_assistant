"""Per document type defaults and expectations (2.7)."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from assistant_api.graph.models import DocType, IntRange, NodeKind, StyleBrief

ID_PREFIX: dict[NodeKind, str] = {
    "main_point": "mp",
    "point": "pt",
    "evidence": "ev",
    "requirement": "rq",
    "ask": "ask",
    "gap": "gap",
}


@dataclass(frozen=True)
class Profile:
    doc_type: DocType
    ask_label: str
    requirements_label: str
    expects_deadline: bool
    _style: Callable[[], StyleBrief]
    deadline_label: str = "deadline"
    deadline_question: str = "By when do you need an answer?"

    def default_style(self) -> StyleBrief:
        return self._style()


def _email_style() -> StyleBrief:
    return StyleBrief(
        target_words=IntRange(min=60, max=160),
        paragraphs_max=6,
        sentences_per_paragraph=IntRange(min=1, max=4),
        words_per_sentence=IntRange(min=6, max=24),
        support_per_point=IntRange(min=1, max=3),
        greeting="Hello,",
        sign_off="Thanks,",
    )


def _cover_letter_style() -> StyleBrief:
    return StyleBrief(
        target_words=IntRange(min=220, max=340),
        paragraphs_max=6,
        sentences_per_paragraph=IntRange(min=2, max=5),
        words_per_sentence=IntRange(min=8, max=26),
        support_per_point=IntRange(min=1, max=3),
        greeting="Dear Hiring Manager,",
        sign_off="Sincerely,",
    )


PROFILES: dict[str, Profile] = {
    "email": Profile("email", "Ask", "Reader needs", True, _email_style),
    "cover_letter": Profile(
        "cover_letter", "Close", "Role requirements", False, _cover_letter_style
    ),
}


def get_profile(doc_type: str) -> Profile:
    return PROFILES[doc_type]


def default_style(doc_type: str) -> StyleBrief:
    return get_profile(doc_type).default_style()
