from __future__ import annotations

import re

from assistant_api.anchors import selector_for
from assistant_api.models import (
    Annotation,
    ClarifyingDetail,
    ContentPlan,
    ParagraphPlan,
    RewriteRequest,
    RewriteSuggestion,
    WritingContext,
    WritingSession,
    new_id,
)


def ensure_plan(context: WritingContext, plan: ContentPlan) -> ContentPlan:
    if plan.paragraphs:
        return plan
    paragraphs: list[ParagraphPlan] = []
    for index in range(context.target_paragraph_count):
        point = context.important_points[index] if index < len(context.important_points) else ""
        detail = ClarifyingDetail(
            detail_type="argument",
            text=point or f"Develop supporting detail {index + 1}.",
            importance="high" if point else "medium",
        )
        paragraphs.append(
            ParagraphPlan(
                index=index,
                theme=point or f"Paragraph {index + 1} theme",
                details=[detail],
                important_points=[point] if point else [],
                desired_role="intro" if index == 0 else "conclusion" if index == context.target_paragraph_count - 1 else "body",
            )
        )
    return ContentPlan(paragraphs=paragraphs)


def draft_from_plan(context: WritingContext, plan: ContentPlan) -> str:
    blocks: list[str] = []
    for paragraph in ensure_plan(context, plan).paragraphs:
        detail_text = " ".join(detail.text.rstrip(".") + "." for detail in paragraph.details)
        point_text = " ".join(
            f"**{point.rstrip('.')}**." if context.highlight_important else f"{point.rstrip('.')}."
            for point in paragraph.important_points
            if point.strip()
        )
        lead = paragraph.theme.rstrip(".")
        if context.highlight_important and paragraph.emphasis in {"high", "critical"}:
            lead = f"**{lead}**"
        if context.allow_bullets and paragraph.desired_role == "evidence":
            blocks.append(f"- {lead}. {point_text} {detail_text}".strip())
        else:
            blocks.append(f"{lead}. {point_text} {detail_text}".strip())
    return "\n\n".join(blocks).strip()


def analyze_session(session: WritingSession) -> WritingSession:
    text = session.source_markdown or draft_from_plan(session.context, session.content_plan)
    plan = ensure_plan(session.context, session.content_plan)
    annotations: list[Annotation] = []

    offset = 0
    paragraphs = [p for p in re.split(r"\n\s*\n", text) if p.strip()]
    for index, paragraph_text in enumerate(paragraphs):
        start = text.find(paragraph_text, offset)
        end = start + len(paragraph_text)
        offset = end
        paragraph_id = (
            plan.paragraphs[index].paragraph_id if index < len(plan.paragraphs) else f"p{index + 1}"
        )
        selector = selector_for(text, session.revision_id, start, end, "paragraph")
        selector.paragraph_id = paragraph_id
        annotations.append(
            Annotation(
                selector=selector,
                label="structure",
                message=f"Paragraph {index + 1} carries the theme for this section.",
                importance="medium",
                provenance={"provider": "mock", "prompt_version": "mock_v1"},
            )
        )

        sentence_match = re.search(r"[^.!?\n]+[.!?]?", paragraph_text)
        if sentence_match:
            s_start = start + sentence_match.start()
            s_end = start + sentence_match.end()
            s_selector = selector_for(text, session.revision_id, s_start, s_end, "sentence")
            s_selector.paragraph_id = paragraph_id
            s_selector.sentence_id = f"{paragraph_id}_s1"
            annotations.append(
                Annotation(
                    selector=s_selector,
                    label="argument",
                    message="This sentence states the working claim for the paragraph.",
                    importance="high" if index == 0 else "medium",
                    rewrite_policy="preserve_meaning",
                    provenance={"provider": "mock", "prompt_version": "mock_v1"},
                )
            )

    lower_text = text.lower()
    planned_points = [
        point
        for paragraph in session.content_plan.paragraphs
        for point in paragraph.important_points
    ]
    for point in dict.fromkeys([*session.context.important_points, *planned_points]):
        if point and point.lower() not in lower_text:
            missing_selector = selector_for(text, session.revision_id, 0, min(len(text), 1), "document")
            annotations.append(
                Annotation(
                    selector=missing_selector,
                    label="missing_detail",
                    message=f"Important point is not yet explicit: {point}",
                    importance="high",
                    rewrite_policy="expand",
                    provenance={"provider": "mock", "prompt_version": "mock_v1"},
                )
            )

    session.source_markdown = text
    session.content_plan = plan
    session.annotations = annotations
    return session


def suggest_rewrite(request: RewriteRequest) -> RewriteSuggestion:
    exact = request.selector.exact.strip()
    instruction = request.instruction.strip().lower()
    if "short" in instruction:
        replacement = exact.split(".")[0][:160].rstrip() + "."
        rationale = "Compressed the target while preserving the main claim."
    elif "soft" in instruction:
        replacement = f"It may be worth saying that {exact[:1].lower() + exact[1:]}"
        rationale = "Softened the wording without changing the intended function."
    elif "expand" in instruction or "detail" in instruction:
        replacement = f"{exact} This matters because it gives the reader a concrete reason to trust the point."
        rationale = "Expanded the target with a clarifying detail."
    else:
        replacement = f"{exact} In practical terms, this keeps the message focused and easier to revise."
        rationale = "Clarified the target with a concrete follow-up sentence."

    return RewriteSuggestion(
        id=new_id("rw"),
        replacement_markdown=replacement,
        rationale=rationale,
        confidence=0.74,
        warnings=[],
        selector=request.selector,
    )
