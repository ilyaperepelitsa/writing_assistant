#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services" / "assistant-api"))

from assistant_api.graph.findings import Finding  # noqa: E402
from assistant_api.graph.history import CheckpointSummary, HistoryCompare, HistoryRead  # noqa: E402
from assistant_api.graph.models import (  # noqa: E402
    GraphDraft,
    GraphEdge,
    GraphNode,
    NodeStyle,
    QuoteRef,
    SourceText,
    StyleBrief,
    WritingGraph,
)
from assistant_api.graph.views import BoardView, GraphRead, GraphSummary, SourceUse  # noqa: E402
from assistant_api.models import (  # noqa: E402
    Annotation,
    ContentPlan,
    RewriteRequest,
    RewriteSuggestion,
    TextSelector,
    WritingContext,
    WritingSession,
)

SCHEMA_PATH = ROOT / "packages" / "contracts" / "schema" / "writing-assistant.schema.json"


def build_schema() -> dict:
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": "https://writing-assistant.local/contracts/writing-assistant.schema.json",
        "title": "Writing Assistant Contracts",
        "version": "0.1.0",
        "$defs": {
            "WritingSession": WritingSession.model_json_schema(ref_template="#/$defs/{model}"),
            "WritingContext": WritingContext.model_json_schema(ref_template="#/$defs/{model}"),
            "ContentPlan": ContentPlan.model_json_schema(ref_template="#/$defs/{model}"),
            "TextSelector": TextSelector.model_json_schema(ref_template="#/$defs/{model}"),
            "Annotation": Annotation.model_json_schema(ref_template="#/$defs/{model}"),
            "RewriteRequest": RewriteRequest.model_json_schema(ref_template="#/$defs/{model}"),
            "RewriteSuggestion": RewriteSuggestion.model_json_schema(ref_template="#/$defs/{model}"),
            # The writing graph (S9). Listed one by one: a model left out is absent from the contract.
            **{
                model.__name__: model.model_json_schema(ref_template="#/$defs/{model}")
                for model in (
                    WritingGraph,
                    GraphNode,
                    GraphEdge,
                    StyleBrief,
                    NodeStyle,
                    SourceText,
                    QuoteRef,
                    Finding,
                    GraphDraft,
                    BoardView,
                    GraphSummary,
                    HistoryRead,  # version history (S10A)
                    CheckpointSummary,
                    HistoryCompare,
                    GraphRead,  # get_writing_graph and copy with sources (S10B)
                    SourceUse,
                )
            },
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="fail if generated schema is stale")
    args = parser.parse_args()

    payload = json.dumps(build_schema(), indent=2, sort_keys=True) + "\n"
    if args.check:
      if not SCHEMA_PATH.exists():
          print(f"missing generated schema: {SCHEMA_PATH}", file=sys.stderr)
          return 1
      current = SCHEMA_PATH.read_text()
      if current != payload:
          print(f"generated schema is stale: {SCHEMA_PATH}", file=sys.stderr)
          return 1
      return 0

    SCHEMA_PATH.parent.mkdir(parents=True, exist_ok=True)
    SCHEMA_PATH.write_text(payload)
    print(f"wrote {SCHEMA_PATH.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
