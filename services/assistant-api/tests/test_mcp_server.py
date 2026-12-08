"""S11: the MCP server over JSON-RPC (6.5, layer 2), limited to the five tools of the loop.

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

from assistant_api.graph.service import CreatePayload  # noqa: E402
from assistant_api.storage import default_data_dir  # noqa: E402
from writing_graph_mcp import __version__, cli  # noqa: E402
from writing_graph_mcp.instructions import INSTRUCTIONS  # noqa: E402
from writing_graph_mcp.server import BOARD_MIME, BOARD_URI, build_app  # noqa: E402
from writing_graph_mcp.settings import Settings  # noqa: E402

H = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
LOCAL = "http://127.0.0.1:8811"
FIVE = {"create_writing_graph", "open_writing_graph", "board_load", "board_edit", "update_draft"}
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


def test_tools_list_names_hints_metadata_and_schemas(wire):
    tools = {t["name"]: t for t in wire.rpc("tools/list")["tools"]}
    assert set(tools) == FIVE

    assert {name: tools[name]["annotations"] for name in FIVE} == {
        "create_writing_graph": {
            "readOnlyHint": False,
            "destructiveHint": False,
            "idempotentHint": False,
            "openWorldHint": False,
        },
        "open_writing_graph": {"readOnlyHint": True, "openWorldHint": False},
        "update_draft": {
            "readOnlyHint": False,
            "destructiveHint": False,
            "idempotentHint": True,
            "openWorldHint": False,
        },
        "board_load": {"readOnlyHint": True, "openWorldHint": False},
        "board_edit": {
            "readOnlyHint": False,
            "destructiveHint": True,
            "idempotentHint": False,
            "openWorldHint": False,
        },
    }

    meta = {name: tools[name].get("_meta", {}) for name in FIVE}
    for name in ("board_load", "board_edit"):
        assert meta[name]["ui"] == {"visibility": ["app"]}
        assert meta[name]["openai/widgetAccessible"] is True
    assert meta["update_draft"]["ui"] == {"visibility": ["model", "app"]}
    assert meta["update_draft"]["openai/widgetAccessible"] is True
    assert meta["open_writing_graph"]["ui"] == {"resourceUri": BOARD_URI}
    assert meta["open_writing_graph"]["openai/outputTemplate"] == BOARD_URI
    assert {name: (m.get(INVOKING), m.get(INVOKED)) for name, m in meta.items()} == {
        "create_writing_graph": ("Building the graph", "Graph ready"),
        "open_writing_graph": ("Opening the board", "Board open"),
        "update_draft": ("Writing", "Draft updated"),
        "board_load": (None, None),
        "board_edit": (None, None),
    }

    # Every tool returns a model, so every tool has an output schema (4.4).
    assert {name: tools[name]["outputSchema"]["title"] for name in FIVE} == {
        "create_writing_graph": "GraphResult",
        "open_writing_graph": "GraphSummary",
        "update_draft": "DraftResult",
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
    # Only the board's tool can express "confirm".
    assert '"confirm"' in json.dumps(tools["board_edit"]["inputSchema"])
    assert '"confirm"' not in json.dumps(create["inputSchema"])


def test_unknown_arguments_are_refused_at_every_level(wire):
    """4.4: strict about unknown fields. A misspelt optional field must not be dropped quietly."""
    tools = wire.rpc("tools/list")["tools"]
    assert {t["name"]: t["inputSchema"].get("additionalProperties") for t in tools} == {
        name: False for name in FIVE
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
