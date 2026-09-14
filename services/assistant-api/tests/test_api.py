from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from assistant_api import main as api_main
from assistant_api.models import WritingSession
from assistant_api.storage import SessionStore


def save_session_in_process(args: tuple[str, int]) -> str:
    path, index = args
    session = WritingSession(id=f"process_session_{index}", source_markdown=f"Draft {index}")
    return SessionStore(Path(path)).save(session).id


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("WRITING_ASSISTANT_DATA_DIR", str(tmp_path / "data"))
    api_main._store = None
    with TestClient(api_main.app) as test_client:
        yield test_client
    api_main._store = None


def test_mock_session_analyze_rewrite_apply_round_trip(client):
    created = client.post(
        "/sessions",
        json={
            "title": "CEO response",
            "source_markdown": "We need control. Iterating on whole drafts is too broad.",
            "context": {
                "intent": "Explain why a structured writing assistant matters.",
                "target_paragraph_count": 2,
                "important_points": ["localized rewrites"],
                "constraints": ["preserve untouched text"],
            },
            "content_plan": {"paragraphs": []},
        },
    )
    assert created.status_code == 200
    session = created.json()
    assert session["annotations"]

    target = session["annotations"][1]["selector"]
    rewritten = client.post(
        f"/sessions/{session['id']}/rewrite",
        json={
            "session_id": session["id"],
            "expected_revision_id": session["revision_id"],
            "selector": target,
            "instruction": "make this clearer",
        },
    )
    assert rewritten.status_code == 200
    suggestion = rewritten.json()["suggestion"]
    assert suggestion["replacement_markdown"]

    applied = client.post(
        f"/sessions/{session['id']}/apply-rewrite",
        json={
            "expected_revision_id": session["revision_id"],
            "suggestion_id": suggestion["id"],
        },
    )
    assert applied.status_code == 200
    updated = applied.json()
    assert updated["revision_id"] != session["revision_id"]
    assert "In practical terms" in updated["source_markdown"]


def test_stale_rewrite_is_rejected(client):
    session = client.post("/sessions", json={"source_markdown": "One sentence."}).json()
    selector = session["annotations"][1]["selector"]

    response = client.post(
        f"/sessions/{session['id']}/rewrite",
        json={
            "session_id": session["id"],
            "expected_revision_id": "rev_stale",
            "selector": selector,
            "instruction": "shorten",
        },
    )

    assert response.status_code == 409


def test_accepted_rewrite_cannot_be_applied_twice(client):
    session = client.post("/sessions", json={"source_markdown": "One sentence."}).json()
    selector = session["annotations"][1]["selector"]
    suggestion = client.post(
        f"/sessions/{session['id']}/rewrite",
        json={
            "session_id": session["id"],
            "expected_revision_id": session["revision_id"],
            "selector": selector,
            "instruction": "make this clearer",
        },
    ).json()["suggestion"]
    updated = client.post(
        f"/sessions/{session['id']}/apply-rewrite",
        json={
            "expected_revision_id": session["revision_id"],
            "suggestion_id": suggestion["id"],
        },
    ).json()

    response = client.post(
        f"/sessions/{session['id']}/apply-rewrite",
        json={
            "expected_revision_id": updated["revision_id"],
            "suggestion_id": suggestion["id"],
        },
    )

    assert response.status_code == 409


def test_pending_rewrite_from_old_revision_is_rejected_after_another_apply(client):
    session = client.post("/sessions", json={"source_markdown": "One sentence."}).json()
    selector = session["annotations"][1]["selector"]
    first = client.post(
        f"/sessions/{session['id']}/rewrite",
        json={
            "session_id": session["id"],
            "expected_revision_id": session["revision_id"],
            "selector": selector,
            "instruction": "make this clearer",
        },
    ).json()["suggestion"]
    second = client.post(
        f"/sessions/{session['id']}/rewrite",
        json={
            "session_id": session["id"],
            "expected_revision_id": session["revision_id"],
            "selector": selector,
            "instruction": "expand with detail",
        },
    ).json()["suggestion"]
    updated = client.post(
        f"/sessions/{session['id']}/apply-rewrite",
        json={
            "expected_revision_id": session["revision_id"],
            "suggestion_id": first["id"],
        },
    ).json()

    response = client.post(
        f"/sessions/{session['id']}/apply-rewrite",
        json={
            "expected_revision_id": updated["revision_id"],
            "suggestion_id": second["id"],
        },
    )

    assert response.status_code == 409


def test_manual_draft_update_invalidates_pending_rewrite(client):
    session = client.post("/sessions", json={"source_markdown": "One sentence."}).json()
    selector = session["annotations"][1]["selector"]
    suggestion = client.post(
        f"/sessions/{session['id']}/rewrite",
        json={
            "session_id": session["id"],
            "expected_revision_id": session["revision_id"],
            "selector": selector,
            "instruction": "make this clearer",
        },
    ).json()["suggestion"]
    saved = client.put(
        f"/sessions/{session['id']}",
        json={**session, "source_markdown": "One sentence. Manual edit."},
    ).json()

    response = client.post(
        f"/sessions/{session['id']}/apply-rewrite",
        json={
            "expected_revision_id": saved["revision_id"],
            "suggestion_id": suggestion["id"],
        },
    )

    assert saved["revision_id"] != session["revision_id"]
    assert response.status_code == 404


def test_session_update_preserves_pending_rewrites_when_draft_is_unchanged(client):
    session = client.post("/sessions", json={"source_markdown": "One sentence."}).json()
    selector = session["annotations"][1]["selector"]
    suggestion = client.post(
        f"/sessions/{session['id']}/rewrite",
        json={
            "session_id": session["id"],
            "expected_revision_id": session["revision_id"],
            "selector": selector,
            "instruction": "make this clearer",
        },
    ).json()["suggestion"]
    saved = client.put(
        f"/sessions/{session['id']}",
        json={**session, "context": {**session["context"], "intent": "Updated intent"}},
    ).json()

    updated = client.post(
        f"/sessions/{session['id']}/apply-rewrite",
        json={
            "expected_revision_id": saved["revision_id"],
            "suggestion_id": suggestion["id"],
        },
    )

    assert saved["rewrite_suggestions"][0]["id"] == suggestion["id"]
    assert updated.status_code == 200


def test_session_store_uses_configured_data_dir(tmp_path, monkeypatch):
    data_dir = tmp_path / "stable-data"
    monkeypatch.setenv("WRITING_ASSISTANT_DATA_DIR", str(data_dir))

    store = SessionStore()

    assert store.path == data_dir / "sessions.json"


def test_session_store_preserves_concurrent_saves(tmp_path):
    store = SessionStore(tmp_path / "sessions.json")
    sessions = [
        WritingSession(id=f"session_{index}", source_markdown=f"Draft {index}")
        for index in range(20)
    ]

    with ThreadPoolExecutor(max_workers=8) as executor:
        list(executor.map(store.save, sessions))

    assert {session.id for session in store.list()} == {session.id for session in sessions}


def test_session_store_preserves_concurrent_process_saves(tmp_path):
    store_path = tmp_path / "sessions.json"
    expected = {f"process_session_{index}" for index in range(24)}

    with ProcessPoolExecutor(max_workers=6) as executor:
        saved = set(executor.map(save_session_in_process, [(str(store_path), index) for index in range(24)]))

    assert saved == expected
    assert {session.id for session in SessionStore(store_path).list()} == expected
