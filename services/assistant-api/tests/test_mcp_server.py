"""S11-S15: the MCP server over JSON-RPC (6.5, layer 2): the thirteen tools of 4.4.

Every request is a `POST /mcp` through Starlette's `TestClient` (never `GET /mcp`, which is a
stream); stateless mode needs no `initialize` first (4.3, probe C). Ids come from `created`.
"""

from __future__ import annotations

import json
import os
from itertools import count

import pytest

REQUIRE_BOARD = os.environ.get("WRITING_GRAPH_REQUIRE_BOARD") == "1"
if REQUIRE_BOARD:
    import mcp  # noqa: F401  under verify:plugin a missing SDK is a failure, not a skip
else:
    pytest.importorskip("mcp")

from demo_helpers import A1_NEW  # noqa: E402
from graph_helpers import FIXTURES  # noqa: E402
from starlette.testclient import TestClient  # noqa: E402
from test_graph_demo import GREETING, MAIN, P_A, P_A_E2, P_ASK, P_B, P_C, SIGN_OFF  # noqa: E402
from test_graph_sources import E1_SOURCES  # noqa: E402

from assistant_api.graph.models import MAX_SOURCE_CHARS, MAX_SOURCES  # noqa: E402
from assistant_api.graph.service import CreatePayload  # noqa: E402
from assistant_api.graph.sources import draft_with_sources  # noqa: E402
from assistant_api.storage import SessionStore, default_data_dir  # noqa: E402
from writing_graph_mcp import __version__, cli  # noqa: E402
from writing_graph_mcp.instructions import INSTRUCTIONS  # noqa: E402
from writing_graph_mcp.server import BOARD_MIME, BOARD_URI, MAX_BODY_BYTES, build_app  # noqa: E402
from writing_graph_mcp.settings import Settings  # noqa: E402

H = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
LOCAL = "http://127.0.0.1:8811"
FIVE = {"create_writing_graph", "open_writing_graph", "board_load", "board_edit", "update_draft"}
ALL = FIVE | {
    "add_to_writing_graph",
    "change_writing_graph",
    "get_writing_graph",
    "submit_draft",
    "trace_sentence",
    "get_writing_graph_history",
    "restore_writing_graph",
    "name_writing_graph_version",
}
ADD_OPS = {"add_source", "add_point", "add_evidence", "add_requirement", "add_gap", "connect"}
EDIT_OPS = {"edit", "set_style", "move", "fill_gap", "remove", "disconnect", "set_document"}
INVOKING, INVOKED = "openai/toolInvocation/invoking", "openai/toolInvocation/invoked"

E1_DRAFT = "\n\n".join([GREETING, MAIN, P_A, P_B, P_C, P_ASK, SIGN_OFF])
E2_DRAFT = "\n\n".join([GREETING, MAIN, P_A_E2, P_B, P_C, P_ASK, SIGN_OFF])
E1_TEXT = (
    "Graph saved, version 1. Three points: two backed, one with nothing behind it "
    '("Customers will not notice the delay."). Two details are missing: cost of delay, '
    "deadline. The draft is up to date."
)
E2_EDITED_TEXT = E1_TEXT.replace("version 1", "version 2").replace(
    "The draft is up to date.", "The draft is out of date in one paragraph."
)


def email_args() -> dict:
    """The 6.2 email fixture, as ChatGPT would send it to `create_writing_graph`."""
    return json.loads((FIXTURES / "email_atlas.json").read_text(encoding="utf-8"))


def text(result: dict) -> str:
    return result["content"][0]["text"]


class Wire:
    """One JSON-RPC request per call, as a stateless client sends them."""

    def __init__(self, client: TestClient) -> None:
        self.client = client
        self.ids = count(1)

    def rpc(self, method: str, params: dict | None = None) -> dict:
        body = {"jsonrpc": "2.0", "id": next(self.ids), "method": method}
        if params is not None:
            body["params"] = params
        response = self.client.post("/mcp", headers=H, json=body)
        assert response.status_code == 200, response.text
        return response.json()["result"]

    def call(self, name: str, **arguments) -> dict:
        return self.rpc("tools/call", {"name": name, "arguments": arguments})

    def ok(self, name: str, **arguments) -> dict:
        result = self.call(name, **arguments)
        assert result["isError"] is False, text(result)
        return result

    def create(self, **arguments) -> dict:
        return self.ok("create_writing_graph", **(arguments or email_args()))["structuredContent"]


@pytest.fixture
def settings(tmp_path):
    return Settings(data_dir=tmp_path / "data", static_dir=tmp_path / "static")


@pytest.fixture
def wire(settings):
    with TestClient(build_app(settings), base_url=LOCAL) as client:
        yield Wire(client)


# tools/list


def ops_of(schema: dict) -> set[str]:
    """The `op` values a tool's input schema allows, read from its change definitions."""
    return {
        d["properties"]["op"]["const"]
        for d in schema.get("$defs", {}).values()
        if "const" in d.get("properties", {}).get("op", {})
    }


def test_tools_list_names_hints_metadata_and_schemas(wire):
    tools = {t["name"]: t for t in wire.rpc("tools/list")["tools"]}
    assert set(tools) == ALL and len(tools) == 13

    def hints(read_only: bool, destructive=None, idempotent=None) -> dict:
        out = {"readOnlyHint": read_only, "openWorldHint": False}
        if destructive is not None:
            out |= {"destructiveHint": destructive, "idempotentHint": idempotent}
        return out

    assert {name: tools[name]["annotations"] for name in ALL} == {
        "create_writing_graph": hints(False, False, False),
        "add_to_writing_graph": hints(False, False, False),
        "change_writing_graph": hints(False, True, False),
        "get_writing_graph": hints(True),
        "open_writing_graph": hints(True),
        "submit_draft": hints(False, False, False),
        "trace_sentence": hints(True),
        "update_draft": hints(False, False, True),
        "get_writing_graph_history": hints(True),
        "restore_writing_graph": hints(False, True, False),
        "name_writing_graph_version": hints(False, False, True),
        "board_load": hints(True),
        "board_edit": hints(False, True, False),
    }

    meta = {name: tools[name].get("_meta", {}) for name in ALL}
    for name in ("board_load", "board_edit"):
        assert meta[name]["ui"] == {"visibility": ["app"]}
        assert meta[name]["openai/widgetAccessible"] is True
    for name in (
        "update_draft",
        "get_writing_graph_history",
        "restore_writing_graph",
        "name_writing_graph_version",
    ):
        assert meta[name]["ui"] == {"visibility": ["model", "app"]}
        assert meta[name]["openai/widgetAccessible"] is True
    for name in (
        "create_writing_graph",
        "add_to_writing_graph",
        "change_writing_graph",
        "get_writing_graph",
        "submit_draft",
        "trace_sentence",
    ):
        assert "ui" not in meta[name] and "openai/widgetAccessible" not in meta[name]
    assert meta["open_writing_graph"]["ui"] == {"resourceUri": BOARD_URI}
    assert meta["open_writing_graph"]["openai/outputTemplate"] == BOARD_URI
    assert {name: (m.get(INVOKING), m.get(INVOKED)) for name, m in meta.items()} == {
        "create_writing_graph": ("Building the graph", "Graph ready"),
        "add_to_writing_graph": ("Adding to the graph", "Added"),
        "change_writing_graph": ("Changing the graph", "Changed"),
        "get_writing_graph": (None, None),
        "open_writing_graph": ("Opening the board", "Board open"),
        "submit_draft": ("Checking the draft", "Draft checked"),
        "trace_sentence": (None, None),
        "update_draft": ("Writing", "Draft updated"),
        "get_writing_graph_history": ("Reading the history", "History read"),
        "restore_writing_graph": ("Restoring", "Restored"),
        "name_writing_graph_version": ("Naming the version", "Named"),
        "board_load": (None, None),
        "board_edit": (None, None),
    }

    # Every tool returns a model, so every tool has an output schema (4.4).
    assert {name: tools[name]["outputSchema"]["title"] for name in ALL} == {
        "create_writing_graph": "GraphResult",
        "add_to_writing_graph": "GraphResult",
        "change_writing_graph": "GraphResult",
        "get_writing_graph": "GraphRead",
        "open_writing_graph": "GraphSummary",
        "submit_draft": "DraftResult",
        "trace_sentence": "SentenceTrace",
        "update_draft": "DraftResult",
        "get_writing_graph_history": "HistoryRead",
        "restore_writing_graph": "DraftResult",
        "name_writing_graph_version": "HistoryRead",
        "board_load": "BoardView",
        "board_edit": "BoardView",
    }

    # create takes the payload's own fields at the top level and states its quoting rule.
    create = tools["create_writing_graph"]
    assert set(create["inputSchema"]["properties"]) == set(CreatePayload.model_fields)
    assert sorted(create["inputSchema"].get("required", [])) == sorted(
        name for name, field in CreatePayload.model_fields.items() if field.is_required()
    )
    assert "Leave `quote` out if no source says it; never invent one." in create["description"]

    # The model's tools cannot even say "confirm"; the board's can (4.4, D-6). The tool that
    # only adds cannot say "edit" or "remove" either.
    assert ops_of(tools["add_to_writing_graph"]["inputSchema"]) == ADD_OPS
    assert ops_of(tools["change_writing_graph"]["inputSchema"]) == EDIT_OPS
    assert ops_of(tools["board_edit"]["inputSchema"]) == ADD_OPS | EDIT_OPS | {"confirm"}
    assert '"confirm"' not in json.dumps(create["inputSchema"])
    for name in ("add_to_writing_graph", "change_writing_graph"):
        assert tools[name]["inputSchema"]["required"] == [
            "session_id",
            "expected_version",
            "changes",
        ]
    assert tools["submit_draft"]["inputSchema"]["required"] == [
        "session_id",
        "expected_version",
        "paragraphs",
    ]


def test_unknown_arguments_are_refused_at_every_level(wire):
    """4.4: strict about unknown fields. A misspelt optional field must not be dropped quietly."""
    tools = wire.rpc("tools/list")["tools"]
    assert {t["name"]: t["inputSchema"].get("additionalProperties") for t in tools} == {
        name: False for name in ALL
    }

    typo = wire.call("create_writing_graph", **{**email_args(), "gretting": "Hi Dana,"})
    assert typo["isError"] is True and "gretting" in text(typo)
    nested = email_args()
    nested["points"][0]["evidnce"] = []
    assert wire.call("create_writing_graph", **nested)["isError"] is True

    sid = wire.create()["summary"]["session_id"]
    extra = wire.call("board_load", session_id=sid, version=1)
    assert extra["isError"] is True and "version" in text(extra)
    # Nothing was created by the refused calls.
    assert wire.ok("board_load", session_id=sid)["structuredContent"]["version"] == 1


# Results


def test_create_returns_the_summary_and_the_44_sentence(wire):
    result = wire.ok("create_writing_graph", **email_args())
    assert text(result) == E1_TEXT
    created = result["structuredContent"]
    summary = created["summary"]
    assert summary["version"] == 1 and summary["session_id"].startswith("wg_")
    assert summary["findings"]["by_code"] == {"no_support": 1, "open_gap": 2}
    assert summary["mode"] is None
    assert set(created["created"]) == {"notes", "A", "A1", "A2", "B", "B1", "G1", "C"}
    assert created["issues"] == [] and created["out_of_date"] == []


def test_the_e2_loop_over_the_wire(wire):
    created = wire.create()
    sid, ids = created["summary"]["session_id"], created["created"]

    board = wire.ok("board_load", session_id=sid)["structuredContent"]
    assert board["version"] == 1 and board["draft"]["text"] == E1_DRAFT
    assert board["writers"] == ["plain"]

    edited = wire.ok(
        "board_edit",
        session_id=sid,
        expected_version=1,
        changes=[{"op": "edit", "id": ids["A1"], "text": A1_NEW}],
    )
    assert edited["structuredContent"]["version"] == 2
    assert text(edited) == E2_EDITED_TEXT

    updated = wire.ok("update_draft", session_id=sid, expected_version=2)
    result = updated["structuredContent"]
    assert result["update"]["changed"] == [f"p_{ids['A']}"]
    assert len(result["update"]["kept"]) == 4
    assert result["text"] == E2_DRAFT
    assert text(updated) == "Draft updated. 1 paragraph rewritten, 4 unchanged."

    again = wire.ok("board_load", session_id=sid)["structuredContent"]
    assert again["draft"]["text"] == E2_DRAFT and again["draft_status"]["overall"] == "in_sync"


def test_open_copies_the_mode_into_the_summary(wire):
    sid = wire.create()["summary"]["session_id"]
    opened = wire.ok("open_writing_graph", session_id=sid)
    assert opened["structuredContent"]["mode"] is None
    assert opened["structuredContent"]["session_id"] == sid
    assert text(opened) == E1_TEXT.replace("Graph saved", "Board open")
    mapped = wire.ok("open_writing_graph", session_id=sid, mode="map")
    assert mapped["structuredContent"]["mode"] == "map"
    assert wire.call("open_writing_graph", session_id=sid, mode="table")["isError"] is True


def test_board_edit_confirms_what_the_model_could_not_quote(wire):
    args = email_args()
    point_c = next(p for p in args["points"] if p["ref"] == "C")
    point_c["evidence"] = [{"ref": "C1", "text": "Support has no trained cover that week."}]
    created = wire.create(**args)
    sid, c1 = created["summary"]["session_id"], created["created"]["C1"]

    def basis(view: dict) -> str:
        return next(n["basis"] for n in view["graph"]["nodes"] if n["id"] == c1)

    assert basis(wire.ok("board_load", session_id=sid)["structuredContent"]) == "unconfirmed"
    confirmed = wire.ok(
        "board_edit", session_id=sid, expected_version=1, changes=[{"op": "confirm", "id": c1}]
    )["structuredContent"]
    assert confirmed["version"] == 2 and basis(confirmed) == "stated"


# The other eight tools (S15)


def brief_of(wire: Wire, sid: str) -> dict:
    result = wire.ok("get_writing_graph", session_id=sid, include=["brief"])
    return result["structuredContent"]["brief"]


def rewrite_a(ids: dict, *, extra: str = "") -> dict:
    """Paragraph 2 (A, with A1 and A2) in new words, as the host would send it."""
    a, a1, a2 = ids["A"], ids["A1"], ids["A2"]
    return {
        "id": f"p_{a}",
        "sentences": [
            {"node_id": a, "text": "The billing data is not ready for the 14 January cutover."},
            {
                "node_id": a1,
                "text": f"In the 4 December test, 11 of 38 merchant accounts failed reconciliation{extra}.",
                "links": [{"evidence_id": a1, "phrase": "11 of 38 merchant accounts"}],
            },
            {
                "node_id": a2,
                "text": "The vendor says its ledger fix ships on 9 January.",
                "links": [{"evidence_id": a2, "phrase": "ledger fix ships on 9 January"}],
            },
        ],
    }


def edited_email(wire: Wire) -> tuple[str, dict]:
    """The E2 state before `update_draft`: version 2, paragraph 2 out of date."""
    created = wire.create()
    sid, ids = created["summary"]["session_id"], created["created"]
    wire.ok(
        "board_edit",
        session_id=sid,
        expected_version=1,
        changes=[{"op": "edit", "id": ids["A1"], "text": A1_NEW}],
    )
    return sid, ids


def stored_text(settings: Settings, sid: str) -> str:
    return SessionStore(settings.store_path()).get(sid).source_markdown


def test_add_refuses_an_edit_and_change_refuses_a_confirm(wire):
    created = wire.create()
    sid, ids = created["summary"]["session_id"], created["created"]
    edit = {"op": "edit", "id": ids["A1"], "text": A1_NEW}
    refused = wire.call("add_to_writing_graph", session_id=sid, expected_version=1, changes=[edit])
    assert refused["isError"] is True
    confirm = {"op": "confirm", "id": ids["A1"]}
    refused = wire.call(
        "change_writing_graph", session_id=sid, expected_version=1, changes=[confirm]
    )
    assert refused["isError"] is True
    # Neither refusal changed the graph; the same edit goes through the tool that allows it.
    assert wire.ok("board_load", session_id=sid)["structuredContent"]["version"] == 1
    done = wire.ok("change_writing_graph", session_id=sid, expected_version=1, changes=[edit])
    assert done["structuredContent"]["summary"]["version"] == 2
    assert done["structuredContent"]["out_of_date"] == ["Paragraph 2 of 5"]
    assert text(done) == E2_EDITED_TEXT.replace("Graph saved", "Graph changed")


def test_add_to_the_graph_adds_a_point_with_its_evidence_in_one_set(wire):
    sid = wire.create()["summary"]["session_id"]
    main = next(
        n["id"]
        for n in wire.ok("board_load", session_id=sid)["structuredContent"]["graph"]["nodes"]
        if n["kind"] == "main_point"
    )
    result = wire.ok(
        "add_to_writing_graph",
        session_id=sid,
        expected_version=1,
        changes=[
            {
                "op": "add_point",
                "ref": "D",
                "text": "Finance can sign off in time.",
                "parent": main,
            },
            {"op": "add_evidence", "text": "Finance signs off on 21 December.", "supports": ["D"]},
        ],
    )
    created = result["structuredContent"]
    assert created["summary"]["version"] == 2 and created["issues"] == []
    assert len(created["summary"]["points"]) == 4
    assert text(result).startswith("Added to the graph, version 2.")


def test_an_invented_quote_is_kept_unconfirmed_with_its_reason(wire):
    created = wire.create()
    sid, ids = created["summary"]["session_id"], created["created"]
    result = wire.ok(
        "add_to_writing_graph",
        session_id=sid,
        expected_version=1,
        changes=[
            {
                "op": "add_evidence",
                "ref": "C2",
                "text": "Customers were told in November.",
                "supports": [ids["C"]],
                "quote": {"source": ids["notes"], "exact": "customers were told in November"},
            }
        ],
    )["structuredContent"]
    assert result["summary"]["version"] == 2
    assert [i["code"] for i in result["issues"]] == ["quote_not_found"]
    view = wire.ok("board_load", session_id=sid)["structuredContent"]
    node = next(n for n in view["graph"]["nodes"] if n["id"] == result["created"]["C2"])
    assert node["basis"] == "unconfirmed"


def test_get_writing_graph_reads_the_parts_asked_for(wire):
    sid = wire.create()["summary"]["session_id"]
    default = wire.ok("get_writing_graph", session_id=sid)["structuredContent"]
    assert default["outline"] is not None and default["findings"] is not None
    assert default["graph"] is None and default["draft"] is None and default["brief"] is None
    assert default["draft_with_sources"] is None
    refused = wire.call("get_writing_graph", session_id=sid, include=["everything"])
    assert refused["isError"] is True


def test_the_brief_lists_what_needs_writing_and_no_source_text(wire):
    created = wire.create()
    sid, ids = created["summary"]["session_id"], created["created"]
    result = wire.ok("get_writing_graph", session_id=sid, include=["brief", "graph"])
    read = result["structuredContent"]
    # Right after create every body paragraph is still in plain wording, so all five need writing.
    assert len(read["brief"]["paragraphs"]) == 5
    assert f"p_{ids['A']}" in [p["id"] for p in read["brief"]["paragraphs"]]
    notes = next(src for src in read["graph"]["sources"] if src["id"] == ids["notes"])
    assert notes["label"] == "Cutover notes" and notes["text"] == ""
    assert "Atlas cutover notes, 7 December" not in json.dumps(read)
    assert "Atlas cutover notes, 7 December" not in text(result)


def test_submit_draft_accepts_a_clean_rewrite_as_the_hosts(wire, settings):
    sid, ids = edited_email(wire)
    before = brief_of(wire, sid)
    assert f"p_{ids['A']}" in [p["id"] for p in before["paragraphs"]]

    sent = wire.ok("submit_draft", session_id=sid, expected_version=2, paragraphs=[rewrite_a(ids)])
    result = sent["structuredContent"]
    assert result["update"]["changed"] == [f"p_{ids['A']}"]
    assert result["update"]["rejected"] == []
    assert result["text"].count("The billing data is not ready for the 14 January cutover.") == 1
    assert (
        "In the 4 December test, 11 of 38 merchant accounts failed reconciliation."
        in result["text"]
    )
    assert stored_text(settings, sid) == result["text"]

    draft = wire.ok("get_writing_graph", session_id=sid, include=["draft"])["structuredContent"][
        "draft"
    ]
    writers = {p["id"]: p["writer"] for p in draft["paragraphs"]}
    assert writers[f"p_{ids['A']}"] == "host"
    # What the host wrote is no longer waiting: the brief now lists four paragraphs.
    after = brief_of(wire, sid)
    assert f"p_{ids['A']}" not in [p["id"] for p in after["paragraphs"]]
    assert len(after["paragraphs"]) == len(before["paragraphs"]) - 1
    # The host's paragraph is a saved version of its own, made by the model's call.
    newest = wire.ok("get_writing_graph_history", session_id=sid)["structuredContent"]["entries"][0]
    assert (newest["seq"], newest["cause"], newest["channel"]) == (3, "draft", "model")


def test_submit_draft_rejects_a_number_the_graph_does_not_back(wire, settings):
    sid, ids = edited_email(wire)
    before_text = stored_text(settings, sid)
    before = wire.ok("get_writing_graph", session_id=sid, include=["draft"])["structuredContent"][
        "draft"
    ]

    sent = wire.ok(
        "submit_draft",
        session_id=sid,
        expected_version=2,
        paragraphs=[rewrite_a(ids, extra=" and 12 more were flagged")],
    )
    update = sent["structuredContent"]["update"]
    assert update["changed"] == []
    (rejected,) = update["rejected"]
    assert rejected["id"] == f"p_{ids['A']}"
    assert [e["code"] for e in rejected["errors"]] == ["number_not_backed"]
    assert "12" in rejected["errors"][0]["message"]
    # The stored text, the revision and the history are what they were.
    assert stored_text(settings, sid) == before_text
    after = wire.ok("get_writing_graph", session_id=sid, include=["draft"])["structuredContent"][
        "draft"
    ]
    assert after["revision_id"] == before["revision_id"]
    entries = wire.ok("get_writing_graph_history", session_id=sid)["structuredContent"]["entries"]
    assert [e["seq"] for e in entries] == [2, 1]


def test_submit_draft_takes_the_good_paragraph_and_refuses_the_rest(wire, settings):
    sid, ids = edited_email(wire)
    stale = wire.ok("get_writing_graph", session_id=sid, include=["draft"])["structuredContent"][
        "draft"
    ]
    greeting = next(p for p in stale["paragraphs"] if p["id"] == "p_greeting")
    sent = wire.ok(
        "submit_draft",
        session_id=sid,
        expected_version=2,
        paragraphs=[
            rewrite_a(ids),
            {"id": "p_greeting", "sentences": []},
        ],
    )["structuredContent"]["update"]
    assert sent["changed"] == [f"p_{ids['A']}"]
    (rejected,) = sent["rejected"]
    assert rejected["id"] == "p_greeting"
    assert [e["code"] for e in rejected["errors"]] == ["unknown_paragraph"]
    assert greeting["writer"] != "host"
    assert stored_text(settings, sid).startswith(GREETING)

    # Paragraph 2 is now up to date and in the host's words: it is not asked for again.
    again = wire.ok(
        "submit_draft", session_id=sid, expected_version=2, paragraphs=[rewrite_a(ids)]
    )["structuredContent"]["update"]
    assert again["changed"] == []
    assert [e["code"] for r in again["rejected"] for e in r["errors"]] == ["unknown_paragraph"]


def test_submit_draft_refuses_a_stale_version_and_an_unknown_session(wire, settings):
    sid, ids = edited_email(wire)
    stale = wire.call(
        "submit_draft", session_id=sid, expected_version=1, paragraphs=[rewrite_a(ids)]
    )
    assert stale["isError"] is True and "version_conflict: expected 1, current 2" in text(stale)
    unknown = wire.call(
        "submit_draft", session_id="wg_" + "a" * 22, expected_version=1, paragraphs=[]
    )
    assert "unknown_session: " in text(unknown)
    assert stored_text(settings, sid) == E1_DRAFT


def test_trace_sentence_by_text_returns_the_quote_and_its_source(wire):
    sid, ids = edited_email(wire)
    wire.ok("update_draft", session_id=sid, expected_version=2)
    result = wire.ok("trace_sentence", session_id=sid, text="11 of 38")
    trace = result["structuredContent"]
    assert trace["paragraph"] == "Paragraph 2 of 5"
    assert trace["node"]["id"] == ids["A"]
    (evidence,) = trace["evidence"]
    assert evidence["id"] == ids["A1"] and evidence["basis"] == "quoted"
    assert evidence["quote"]["exact"] == "11 of 38 merchant accounts still fail reconciliation"
    assert evidence["quote"]["source_label"] == "Cutover notes"
    assert "Cutover notes" in text(result) and "11 of 38 merchant accounts still fail" in text(
        result
    )

    by_id = wire.ok("trace_sentence", session_id=sid, sentence_id=trace["sentence_id"])
    assert by_id["structuredContent"] == trace
    nothing = wire.call("trace_sentence", session_id=sid)
    assert nothing["isError"] is True and "sentence_not_found: " in text(nothing)
    missing = wire.call("trace_sentence", session_id=sid, text="no such words")
    assert "sentence_not_found: " in text(missing)


def test_history_over_the_wire_compare_restore_and_name(wire, settings):
    sid, ids = edited_email(wire)
    wire.ok("update_draft", session_id=sid, expected_version=2)

    history = wire.ok("get_writing_graph_history", session_id=sid, compare_from=1)
    read = history["structuredContent"]
    assert read["current_seq"] == 3
    assert [(e["seq"], e["cause"]) for e in read["entries"]] == [
        (3, "draft"),
        (2, "change"),
        (1, "create"),
    ]
    changed = [p for p in read["compare"]["paragraphs"] if p["change"] != "unchanged"]
    assert [(p["paragraph_id"], p["change"]) for p in changed] == [(f"p_{ids['A']}", "rewritten")]
    assert "Paragraph 2 of 5" in text(history)

    restored = wire.ok("restore_writing_graph", session_id=sid, expected_version=2, seq=1)
    result = restored["structuredContent"]
    assert result["text"] == E1_DRAFT and stored_text(settings, sid) == E1_DRAFT
    assert result["summary"]["version"] == 3
    assert result["update"]["changed"] == [f"p_{ids['A']}"]

    named = wire.ok(
        "name_writing_graph_version", session_id=sid, seq=1, label="Before the new test run"
    )
    entries = {e["seq"]: e for e in named["structuredContent"]["entries"]}
    assert entries[1]["label"] == "Before the new test run"
    assert entries[4]["cause"] == "restore" and entries[4]["restored_from"] == 1
    assert "Before the new test run" in text(named)


def test_history_tools_refuse_what_cannot_be_done(wire):
    sid, _ = edited_email(wire)
    unknown = wire.call("get_writing_graph_history", session_id=sid, compare_from=9)
    assert unknown["isError"] is True and "unknown_checkpoint: " in text(unknown)
    stale = wire.call("restore_writing_graph", session_id=sid, expected_version=1, seq=1)
    assert "version_conflict: expected 1, current 2" in text(stale)
    current = wire.call("restore_writing_graph", session_id=sid, expected_version=2, seq=2)
    assert "already_current: " in text(current)
    gone = wire.call("name_writing_graph_version", session_id=sid, seq=7, label="x")
    assert "unknown_checkpoint: " in text(gone)


def test_get_with_sources_returns_the_numbered_draft(wire, settings):
    sid = wire.create()["summary"]["session_id"]
    result = wire.ok("get_writing_graph", session_id=sid, include=["draft_with_sources"])
    numbered = result["structuredContent"]["draft_with_sources"]
    session = SessionStore(settings.store_path()).get(sid)
    assert numbered == draft_with_sources(session.graph_draft, session.graph)
    assert numbered.endswith("\n".join(E1_SOURCES))
    assert "Cutover notes" in numbered and "[1]" in numbered


# Errors


def test_errors_carry_their_code_and_change_nothing(wire):
    unknown = wire.call("board_load", session_id="wg_" + "a" * 22)
    assert unknown["isError"] is True
    assert "unknown_session: " in text(unknown)

    created = wire.create()
    sid, a1 = created["summary"]["session_id"], created["created"]["A1"]
    stale = wire.call(
        "board_edit",
        session_id=sid,
        expected_version=5,
        changes=[{"op": "edit", "id": a1, "text": A1_NEW}],
    )
    assert stale["isError"] is True
    assert "version_conflict: expected 5, current 1" in text(stale)
    stale_draft = wire.call("update_draft", session_id=sid, expected_version=0)
    assert "version_conflict: expected 0, current 1" in text(stale_draft)
    assert wire.ok("board_load", session_id=sid)["structuredContent"]["version"] == 1


def test_each_call_logs_one_json_line_without_text(wire, capsys):
    capsys.readouterr()
    created = wire.create()
    sid, a1 = created["summary"]["session_id"], created["created"]["A1"]
    wire.call(
        "board_edit",
        session_id=sid,
        expected_version=7,
        changes=[{"op": "edit", "id": a1, "text": A1_NEW}],
    )
    err = capsys.readouterr().err
    lines = [json.loads(line) for line in err.splitlines() if line.startswith("{")]
    assert [(line["tool"], line["result"]) for line in lines] == [
        ("create_writing_graph", "ok"),
        ("board_edit", "version_conflict"),
    ]
    keys = {"time", "tool", "session", "version_before", "version_after", "changes", "result"}
    assert set(lines[0]) == keys | {"ms"}
    assert lines[0]["session"] == sid[:6] and lines[0]["version_after"] == 1
    assert {k: lines[1][k] for k in ("version_before", "version_after", "changes")} == {
        "version_before": 7,
        "version_after": None,
        "changes": 1,
    }
    for words in ("merchant", "Dana", "Customers", "reconciliation"):
        assert words not in err


# The protocol and the plain routes


def test_initialize_returns_the_instructions(wire):
    result = wire.rpc(
        "initialize",
        {
            "protocolVersion": "2025-06-18",
            "capabilities": {},
            "clientInfo": {"name": "test", "version": "0"},
        },
    )
    assert result["instructions"] == INSTRUCTIONS
    assert result["serverInfo"]["name"] == "writing-assistant"
    assert len(INSTRUCTIONS.splitlines()) <= 15
    assert "never invent one" in INSTRUCTIONS


def test_a_foreign_host_is_refused_and_the_public_host_allowed(tmp_path):
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
    local = Settings(data_dir=tmp_path / "a")
    with TestClient(build_app(local), base_url="http://attacker.example") as client:
        assert client.post("/mcp", headers=H, json=body).status_code == 421
    public = Settings(data_dir=tmp_path / "b", public_host="abc.trycloudflare.com")
    with TestClient(build_app(public), base_url="https://abc.trycloudflare.com") as client:
        assert client.post("/mcp", headers=H, json=body).status_code == 200


def test_a_request_body_over_the_limit_is_refused_before_it_is_read(settings):
    with TestClient(build_app(settings), base_url=LOCAL) as client:
        big = (
            b'{"jsonrpc": "2.0", "id": 1, "method": "tools/list", "pad": "' + b"x" * MAX_BODY_BYTES
        )
        declared = client.post("/mcp", headers=H, content=big + b'"}')
        assert declared.status_code == 413
        assert declared.json() == {"error": "request_too_large", "limit_bytes": MAX_BODY_BYTES}

        # No Content-Length: the body is counted as it arrives.
        chunks = (b"x" * 65536 for _ in range(MAX_BODY_BYTES // 65536 + 1))
        assert client.post("/mcp", headers=H, content=chunks).status_code == 413

        # Eight full sources in a non-Latin script, every letter escaped as \uXXXX: 0.8 MB of valid
        # input, and the graph is made.
        args = email_args()
        filler = "слово " * (MAX_SOURCE_CHARS // 6)
        first = args["sources"][0]
        first["text"] = (first["text"] + "\n" + filler)[:MAX_SOURCE_CHARS]
        args["sources"] += [
            {
                "ref": f"extra{i}",
                "label": f"Extra {i}",
                "kind": "notes",
                "text": filler[:MAX_SOURCE_CHARS],
            }
            for i in range(1, MAX_SOURCES)
        ]
        call = {"name": "create_writing_graph", "arguments": args}
        body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": call})
        assert 800_000 < len(body) < MAX_BODY_BYTES
        response = client.post("/mcp", headers=H, content=body.encode())
        assert response.status_code == 200, response.text
        result = response.json()["result"]
        assert result["isError"] is False, text(result)
        created = result["structuredContent"]["created"]
        assert {f"extra{i}" for i in range(1, MAX_SOURCES)} < set(created)


def test_health(wire):
    response = wire.client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"ok": True, "version": __version__}


def test_dev_routes_answer_only_in_dev(tmp_path):
    with TestClient(build_app(Settings(data_dir=tmp_path / "a")), base_url=LOCAL) as client:
        assert client.post("/dev/seed", json={"fixture": "email_atlas"}).status_code == 404
        assert client.get("/dev/widget?session=x").status_code == 404

    static = tmp_path / "static"
    static.mkdir()
    page = "<!doctype html><title>board</title>"
    (static / "board.html").write_text(page, encoding="utf-8")
    dev = Settings(data_dir=tmp_path / "b", dev=True, static_dir=static)
    with TestClient(build_app(dev), base_url=LOCAL) as client:
        seeded = client.post("/dev/seed", json={"fixture": "email_atlas"})
        assert seeded.status_code == 200
        sid = seeded.json()["session_id"]
        board = Wire(client).ok("board_load", session_id=sid)["structuredContent"]
        assert board["summary"]["title"] == "Move the Atlas cutover to 28 January"
        assert client.post("/dev/seed", json={"fixture": "../data/sessions"}).status_code == 404
        widget = client.get(f"/dev/widget?session={sid}")
        assert widget.status_code == 200 and widget.text == page
        assert widget.headers["content-type"].startswith("text/html")


def test_the_challenge_route_answers_only_with_a_token(tmp_path):
    path = "/.well-known/openai-apps-challenge"
    with TestClient(build_app(Settings(data_dir=tmp_path / "a")), base_url=LOCAL) as client:
        assert client.get(path).status_code == 404
    token = Settings(data_dir=tmp_path / "b", challenge="tok-123")
    with TestClient(build_app(token), base_url=LOCAL) as client:
        response = client.get(path)
        assert response.status_code == 200 and response.text == "tok-123"
        assert response.headers["content-type"].startswith("text/plain")


def test_settings_read_the_environment_once(tmp_path):
    s = Settings.from_env(
        {
            "WRITING_GRAPH_DATA_DIR": str(tmp_path),
            "WRITING_GRAPH_PUBLIC_HOST": "https://abc.trycloudflare.com/",
            "WRITING_GRAPH_DEV": "1",
            "WRITING_GRAPH_CHALLENGE": "tok",
        }
    )
    assert (s.data_dir, s.public_host, s.dev, s.challenge) == (
        tmp_path,
        "abc.trycloudflare.com",
        True,
        "tok",
    )
    assert s.public_hosts() == ["abc.trycloudflare.com", "abc.trycloudflare.com:*"]
    assert s.public_origins() == ["https://abc.trycloudflare.com"]
    assert s.widget_domain() == "https://abc.trycloudflare.com"

    default = Settings.from_env({})
    assert default.data_dir == default_data_dir() / "plugin"
    assert (default.writer, default.dev, default.public_host, default.challenge) == (
        "plain",
        False,
        None,
        None,
    )
    assert default.widget_domain() is None and default.public_hosts() == []
    assert Settings.from_env({"OPENAI_API_KEY": "k"}).writer == "openai"
    assert Settings.from_env({"OPENAI_API_KEY": "k", "WRITING_GRAPH_WRITER": "plain"}).writer == (
        "plain"
    )
    with pytest.raises(ValueError):
        Settings.from_env({"WRITING_GRAPH_WRITER": "gpt"})


def test_the_cli_refuses_to_start_without_a_board_unless_dev(tmp_path):
    with pytest.raises(SystemExit) as stopped:
        cli.main(["--port", "8811"], settings=Settings(data_dir=tmp_path, static_dir=tmp_path))
    assert "board.html" in str(stopped.value)


# The board resource (4.5)


def test_board_resource_is_listed_with_its_meta(wire):
    listed = wire.rpc("resources/list")["resources"]
    entry = next(r for r in listed if r["uri"] == BOARD_URI)
    assert entry["mimeType"] == BOARD_MIME == "text/html;profile=mcp-app"
    assert entry["name"] == "Writing Assistant board"
    meta = entry["_meta"]
    assert meta["ui"] == {
        "prefersBorder": True,
        "csp": {"connectDomains": [], "resourceDomains": []},
        "permissions": {"clipboardWrite": {}},
    }
    assert meta["openai/widgetDescription"].startswith("An editable board")


def test_board_resource_reads_the_built_board(tmp_path):
    settings = Settings(data_dir=tmp_path)
    board = settings.board_path()
    if not board.exists():
        if REQUIRE_BOARD:
            pytest.fail(f"{board} is missing: build the widget first")
        pytest.skip("static/board.html is not built yet (S12 builds it)")
    with TestClient(build_app(settings), base_url=LOCAL) as client:
        contents = Wire(client).rpc("resources/read", {"uri": BOARD_URI})["contents"]
    assert len(contents) == 1
    assert contents[0]["mimeType"] == BOARD_MIME
    assert contents[0]["text"] == board.read_text(encoding="utf-8") != ""
