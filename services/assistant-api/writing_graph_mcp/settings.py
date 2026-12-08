"""Server settings, read from the environment once at start-up (4.2)."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from assistant_api.storage import default_data_dir

Writer = Literal["plain", "openai"]
STATIC_DIR = Path(__file__).resolve().parent / "static"


def _host(value: str | None) -> str | None:
    """`https://abc.example/` and `abc.example` both mean the host `abc.example`."""
    if not value or not value.strip():
        return None
    host = value.strip()
    for scheme in ("https://", "http://"):
        host = host.removeprefix(scheme)
    return host.split("/", 1)[0] or None


@dataclass(frozen=True)
class Settings:
    data_dir: Path = field(default_factory=lambda: default_data_dir() / "plugin")
    public_host: str | None = None  # the tunnel's host name, without scheme
    writer: Writer = "plain"
    dev: bool = False
    challenge: str | None = None  # the OpenAI domain-verification token
    static_dir: Path = STATIC_DIR  # where the built board.html lives; tests point it elsewhere

    def __post_init__(self) -> None:
        object.__setattr__(self, "public_host", _host(self.public_host))

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> Settings:
        env = os.environ if env is None else env
        writer = env.get("WRITING_GRAPH_WRITER", "auto").strip() or "auto"
        if writer == "auto":
            writer = "openai" if env.get("OPENAI_API_KEY") else "plain"
        if writer not in ("plain", "openai"):
            raise ValueError(f"WRITING_GRAPH_WRITER is auto, plain or openai, not {writer!r}.")
        data_dir = env.get("WRITING_GRAPH_DATA_DIR")
        return cls(
            data_dir=Path(data_dir).expanduser() if data_dir else default_data_dir() / "plugin",
            public_host=env.get("WRITING_GRAPH_PUBLIC_HOST"),
            writer=writer,  # type: ignore[arg-type]
            dev=env.get("WRITING_GRAPH_DEV") == "1",
            challenge=env.get("WRITING_GRAPH_CHALLENGE") or None,
        )

    def store_path(self) -> Path:
        return self.data_dir / "sessions.json"

    def board_path(self) -> Path:
        return self.static_dir / "board.html"

    def public_hosts(self) -> list[str]:
        return [self.public_host, f"{self.public_host}:*"] if self.public_host else []

    def public_origins(self) -> list[str]:
        return [f"https://{self.public_host}"] if self.public_host else []

    def widget_domain(self) -> str | None:
        """The board's origin as the host must know it; required for submission, None in dev."""
        return f"https://{self.public_host}" if self.public_host else None
