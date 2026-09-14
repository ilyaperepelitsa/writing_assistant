from __future__ import annotations

import json
import os
import sys
import tempfile
from collections.abc import Callable
from contextlib import contextmanager
from pathlib import Path
from threading import RLock
from typing import TypeVar

from assistant_api.models import WritingSession, now_iso

if sys.platform.startswith("win"):
    import msvcrt
else:
    import fcntl

T = TypeVar("T")


def default_data_dir() -> Path:
    configured = os.getenv("WRITING_ASSISTANT_DATA_DIR")
    if configured:
        return Path(configured).expanduser()
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "Writing Assistant"
    if sys.platform.startswith("win"):
        root = os.getenv("APPDATA")
        return Path(root).expanduser() / "Writing Assistant" if root else Path.home() / "Writing Assistant"
    root = os.getenv("XDG_DATA_HOME")
    base = Path(root).expanduser() if root else Path.home() / ".local" / "share"
    return base / "writing-assistant"


class SessionStore:
    def __init__(self, path: Path | None = None):
        self.path = path or default_data_dir() / "sessions.json"
        self.lock_path = self.path.with_name(f"{self.path.name}.lock")
        self._lock = RLock()
        self.path.parent.mkdir(parents=True, exist_ok=True)

    @contextmanager
    def _file_lock(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.lock_path.open("a+b") as handle:
            if sys.platform.startswith("win"):
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_LOCK, 1)
            else:
                fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
            try:
                yield
            finally:
                if sys.platform.startswith("win"):
                    handle.seek(0)
                    msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
                else:
                    fcntl.flock(handle.fileno(), fcntl.LOCK_UN)

    def _read_unlocked(self) -> dict[str, dict]:
        if not self.path.exists():
            return {}
        return json.loads(self.path.read_text(encoding="utf-8"))

    def _write_unlocked(self, payload: dict[str, dict]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(
                "w",
                delete=False,
                dir=self.path.parent,
                encoding="utf-8",
                prefix=f"{self.path.name}.",
                suffix=".tmp",
            ) as tmp:
                tmp_path = Path(tmp.name)
                tmp.write(json.dumps(payload, indent=2, sort_keys=True))
                tmp.write("\n")
                tmp.flush()
                os.fsync(tmp.fileno())
            os.replace(tmp_path, self.path)
            if hasattr(os, "O_DIRECTORY"):
                directory_fd = os.open(self.path.parent, os.O_RDONLY | os.O_DIRECTORY)
                try:
                    os.fsync(directory_fd)
                finally:
                    os.close(directory_fd)
        finally:
            if tmp_path is not None and tmp_path.exists():
                tmp_path.unlink()

    def transaction(self, mutator: Callable[[dict[str, dict]], T], *, write: bool = True) -> T:
        with self._lock:
            with self._file_lock():
                payload = self._read_unlocked()
                result = mutator(payload)
                if write:
                    self._write_unlocked(payload)
                return result

    def update_session(
        self,
        session_id: str,
        mutator: Callable[[WritingSession | None], WritingSession],
    ) -> WritingSession:
        def apply(payload: dict[str, dict]) -> WritingSession:
            current = WritingSession.model_validate(payload[session_id]) if session_id in payload else None
            session = mutator(current)
            session.updated_at = now_iso()
            payload[session.id] = session.model_dump(mode="json")
            return session

        return self.transaction(apply)

    def list(self) -> list[WritingSession]:
        def read(payload: dict[str, dict]) -> list[WritingSession]:
            return [WritingSession.model_validate(value) for value in payload.values()]

        return self.transaction(read, write=False)

    def get(self, session_id: str) -> WritingSession:
        def read(payload: dict[str, dict]) -> WritingSession:
            if session_id not in payload:
                raise KeyError(session_id)
            return WritingSession.model_validate(payload[session_id])

        return self.transaction(read, write=False)

    def save(self, session: WritingSession) -> WritingSession:
        def write(payload: dict[str, dict]) -> WritingSession:
            session.updated_at = now_iso()
            payload[session.id] = session.model_dump(mode="json")
            return session

        return self.transaction(write)
