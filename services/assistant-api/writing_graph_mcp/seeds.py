"""The named fixtures `/dev/seed` can build a session from (6.2); synthetic material only."""

import json
from pathlib import Path

from assistant_api.graph.service import CreatePayload

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def fixture_names() -> list[str]:
    return sorted(p.stem for p in FIXTURES.glob("*.json"))


def load_fixture(name: str) -> CreatePayload:
    return CreatePayload.model_validate(
        json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))
    )
