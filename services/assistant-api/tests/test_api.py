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


def test_session_put_preserves_graph_and_draft_map(client):
    import asyncio

    from test_graph_service import email_payload

    from assistant_api.graph import service

    store = api_main.get_store()
    created = asyncio.run(service.create_graph(email_payload(), channel="model", store=store))
    session_id = created.summary.session_id
    stored = store.get(session_id)

    # An open tab sends the session back with no graph, then with a different one.
    body = client.get(f"/sessions/{session_id}").json()
    body["graph"] = None
    body["graph_draft"] = None
    assert client.put(f"/sessions/{session_id}", json=body).status_code == 200
    assert store.get(session_id).graph == stored.graph
    assert store.get(session_id).graph_draft == stored.graph_draft

    other = stored.graph.model_copy(update={"title": "Another graph", "version": 9})
    body["graph"] = other.model_dump(mode="json")
    assert client.put(f"/sessions/{session_id}", json=body).status_code == 200
    after = store.get(session_id)
    assert after.graph == stored.graph and after.graph_draft == stored.graph_draft

    # Changing the text on a graph session reconciles the draft map.
    body = client.get(f"/sessions/{session_id}").json()
    body["source_markdown"] = body["source_markdown"].replace(
        "Customers will not notice the delay.", "Customers will hardly notice the delay."
    )
    updated = client.put(f"/sessions/{session_id}", json=body).json()
    after = store.get(session_id)
    assert after.graph == stored.graph
    assert after.revision_id == updated["revision_id"] != stored.revision_id
    assert after.graph_draft.text == after.source_markdown
    assert after.graph_draft.revision_id == after.revision_id
    lost = [s for p in after.graph_draft.paragraphs for s in p.sentences if s.link_lost]
    assert [s.node_id for s in lost] == [created.created["C"]]


def test_session_put_keeps_history_seq_and_records_web_edits(client):
    import asyncio

    from test_graph_service import email_payload

    from assistant_api.graph import history, service

    store = api_main.get_store()
    created = asyncio.run(service.create_graph(email_payload(), channel="model", store=store))
    session_id = created.summary.session_id
    assert store.get(session_id).history_seq == 1

    # The body's history_seq is ignored; a PUT with the same text adds no checkpoint.
    body = client.get(f"/sessions/{session_id}").json()
    body["history_seq"] = 7
    assert client.put(f"/sessions/{session_id}", json=body).status_code == 200
    assert store.get(session_id).history_seq == 1

    # Changing the text of a graph session appends one checkpoint: cause draft, channel web.
    body["source_markdown"] = body["source_markdown"].replace(
        "Customers will not notice the delay.", "Customers will hardly notice the delay."
    )
    assert client.put(f"/sessions/{session_id}", json=body).status_code == 200
    after = store.get(session_id)
    assert after.history_seq == 2
    newest = service.history(session_id, store=store).entries[0]
    assert (newest.seq, newest.cause, newest.channel) == (2, "draft", "web")
    stored = history.load(store.path.parent, after).checkpoints[2]
    assert stored.draft is not None and stored.draft.text == after.source_markdown
    assert stored.revision_id == after.revision_id

    # A web app session without a graph keeps no history.
    plain = client.post("/sessions", json={"source_markdown": "Plain."}).json()
    plain["source_markdown"] = "Plain, edited."
    assert client.put(f"/sessions/{plain['id']}", json=plain).status_code == 200
    assert store.get(plain["id"]).history_seq == 0
    assert not (store.path.parent / "history" / f"{plain['id']}.jsonl").exists()
