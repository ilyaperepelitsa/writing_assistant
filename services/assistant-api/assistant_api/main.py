from __future__ import annotations

import asyncio
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from assistant_api.anchors import apply_replacement
from assistant_api.graph import history
from assistant_api.graph.draft import reconcile
from assistant_api.mock_engine import analyze_session as mock_analyze_session
from assistant_api.models import (
    AnalyzeRequest,
    ApplyRewriteRequest,
    CreateSessionRequest,
    RejectRewriteRequest,
    RewriteRequest,
    WritingSession,
    new_id,
)
from assistant_api.providers import get_provider, list_provider_models
from assistant_api.storage import SessionStore

app = FastAPI(title="Writing Assistant API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:4310", "http://localhost:4310", "http://127.0.0.1:3810"],
    allow_origin_regex=r"^http://(127\.0\.0\.1|localhost):\d+$",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

_store: SessionStore | None = None
_session_locks: dict[str, asyncio.Lock] = {}
_session_locks_guard = asyncio.Lock()


def get_store() -> SessionStore:
    global _store
    if _store is None:
        _store = SessionStore()
    return _store


@asynccontextmanager
async def locked_session(session_id: str):
    async with _session_locks_guard:
        lock = _session_locks.setdefault(session_id, asyncio.Lock())
    async with lock:
        yield


@app.get("/health")
def health() -> dict[str, str]:
    payload = {"status": "ok"}
    startup_token = os.getenv("WRITING_ASSISTANT_STARTUP_TOKEN")
    if startup_token:
        payload["startup_token"] = startup_token
    return payload


@app.post("/sessions", response_model=WritingSession)
async def create_session(request: CreateSessionRequest) -> WritingSession:
    session = WritingSession(
        title=request.title,
        source_markdown=request.source_markdown,
        context=request.context,
        content_plan=request.content_plan,
    )
    session = await get_provider("mock").analyze(session, None)
    return get_store().save(session)


@app.get("/sessions", response_model=list[WritingSession])
def list_sessions() -> list[WritingSession]:
    return get_store().list()


@app.get("/sessions/{session_id}", response_model=WritingSession)
def get_session(session_id: str) -> WritingSession:
    try:
        return get_store().get(session_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="session not found") from exc


@app.put("/sessions/{session_id}", response_model=WritingSession)
async def update_session(session_id: str, session: WritingSession) -> WritingSession:
    async with locked_session(session_id):
        if session_id != session.id:
            raise HTTPException(status_code=400, detail="session id mismatch")

        def commit(existing: WritingSession | None) -> WritingSession:
            if existing is not None and existing.source_markdown != session.source_markdown:
                session.revision_id = new_id("rev")
                session.annotations = []
                session.rewrite_suggestions = []
            elif existing is not None:
                session.rewrite_suggestions = existing.rewrite_suggestions
            # The graph and its draft map are server-owned: kept from the store, never the body.
            session.graph = existing.graph if existing is not None else None
            session.graph_draft = existing.graph_draft if existing is not None else None
            session.history_seq = existing.history_seq if existing is not None else 0
            if session.graph_draft is not None:
                session.graph_draft = reconcile(
                    session.graph_draft, session.source_markdown, session.revision_id
                )
            if (
                existing is not None
                and existing.graph is not None
                and existing.source_markdown != session.source_markdown
            ):
                history.record(store.path.parent, session, cause="draft", channel="web")
            return session

        store = get_store()
        return store.update_session(session_id, commit)


@app.post("/sessions/{session_id}/analyze", response_model=WritingSession)
async def analyze(session_id: str, request: AnalyzeRequest | None = None) -> WritingSession:
    async with locked_session(session_id):
        session = get_session(session_id)
        request = request or AnalyzeRequest()
        try:
            session = await get_provider(request.provider).analyze(session, request.model)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        def commit(current: WritingSession | None) -> WritingSession:
            if current is None:
                raise HTTPException(status_code=404, detail="session not found")
            if current.revision_id != session.revision_id:
                raise HTTPException(status_code=409, detail="document revision changed")
            session.rewrite_suggestions = current.rewrite_suggestions
            return session

        return get_store().update_session(session_id, commit)


@app.post("/sessions/{session_id}/rewrite")
async def rewrite(session_id: str, request: RewriteRequest) -> dict:
    async with locked_session(session_id):
        session = get_session(session_id)
        if request.session_id != session_id:
            raise HTTPException(status_code=400, detail="request session mismatch")
        if request.expected_revision_id != session.revision_id:
            raise HTTPException(status_code=409, detail="document revision changed")
        if request.selector.revision_id != session.revision_id:
            raise HTTPException(status_code=409, detail="selector revision changed")
        try:
            suggestion = await get_provider(request.provider).rewrite(request, request.model)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        def commit(current: WritingSession | None) -> WritingSession:
            if current is None:
                raise HTTPException(status_code=404, detail="session not found")
            if request.expected_revision_id != current.revision_id:
                raise HTTPException(status_code=409, detail="document revision changed")
            if request.selector.revision_id != current.revision_id:
                raise HTTPException(status_code=409, detail="selector revision changed")
            current.rewrite_suggestions.append(suggestion)
            return current

        saved = get_store().update_session(session_id, commit)
        return {"suggestion": suggestion, "session": saved}


@app.post("/sessions/{session_id}/apply-rewrite", response_model=WritingSession)
async def apply_rewrite(session_id: str, request: ApplyRewriteRequest) -> WritingSession:
    async with locked_session(session_id):
        def commit(session: WritingSession | None) -> WritingSession:
            if session is None:
                raise HTTPException(status_code=404, detail="session not found")
            if request.expected_revision_id != session.revision_id:
                raise HTTPException(status_code=409, detail="document revision changed")
            suggestion = next((s for s in session.rewrite_suggestions if s.id == request.suggestion_id), None)
            if suggestion is None or suggestion.selector is None:
                raise HTTPException(status_code=404, detail="rewrite suggestion not found")
            if suggestion.status != "pending":
                raise HTTPException(status_code=409, detail="rewrite suggestion is no longer pending")
            if suggestion.selector.revision_id != session.revision_id:
                raise HTTPException(status_code=409, detail="rewrite suggestion targets an old revision")
            try:
                session.source_markdown = apply_replacement(
                    session.source_markdown, suggestion.selector, suggestion.replacement_markdown
                )
            except ValueError as exc:
                raise HTTPException(status_code=409, detail=str(exc)) from exc
            suggestion.status = "accepted"
            for other in session.rewrite_suggestions:
                if other.id != suggestion.id and other.status == "pending":
                    other.status = "rejected"
                    other.warnings.append("Superseded by a rewrite applied to an earlier revision.")
            session.revision_id = new_id("rev")
            return mock_analyze_session(session)

        return get_store().update_session(session_id, commit)


@app.post("/sessions/{session_id}/reject-rewrite", response_model=WritingSession)
async def reject_rewrite(session_id: str, request: RejectRewriteRequest) -> WritingSession:
    async with locked_session(session_id):
        def commit(session: WritingSession | None) -> WritingSession:
            if session is None:
                raise HTTPException(status_code=404, detail="session not found")
            suggestion = next((s for s in session.rewrite_suggestions if s.id == request.suggestion_id), None)
            if suggestion is None:
                raise HTTPException(status_code=404, detail="rewrite suggestion not found")
            suggestion.status = "rejected"
            return session

        return get_store().update_session(session_id, commit)


@app.get("/providers/models")
def provider_models() -> dict:
    return {"providers": list_provider_models()}
