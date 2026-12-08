"""The MCP server: five tools for the first loop, the board resource and the plain routes (4.2-4.5).

No `from __future__ import annotations` here: FastMCP reads each tool's signature at registration
and the annotations must already be real types, including those of the closures below.
"""

import inspect
import json
import re
import sys
import time
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Annotated, Any, Literal

from mcp import types
from mcp.server.fastmcp import FastMCP
from mcp.server.fastmcp.exceptions import ToolError
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import BaseModel, ValidationError
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, PlainTextResponse, Response
from starlette.types import ASGIApp

from assistant_api.graph import service
from assistant_api.graph.models import Change
from assistant_api.graph.rules import GraphError
from assistant_api.graph.service import CreatePayload
from assistant_api.graph.views import BoardView, DraftResult, GraphResult, GraphSummary, Mode
from assistant_api.storage import SessionStore
from writing_graph_mcp import __version__
from writing_graph_mcp.seeds import fixture_names, load_fixture
from writing_graph_mcp.instructions import INSTRUCTIONS
from writing_graph_mcp.settings import Settings
from writing_graph_mcp.text import describe, describe_update, missing_labels

BOARD_URI = "ui://writing-graph/v1/board.html"
BOARD_MIME = "text/html;profile=mcp-app"
INVOKING, INVOKED = "openai/toolInvocation/invoking", "openai/toolInvocation/invoked"
CHALLENGE_PATH = "/.well-known/openai-apps-challenge"

CREATE_DESCRIPTION = """\
Start a writing graph from the writer's material: the main point, the points under it, the \
evidence behind each point, and the ask. Put the pasted material into `sources` exactly as given.
Quote the writer's exact words in `quote`. Leave `quote` out if no source says it; never invent one.
Add a gap, with a question, for anything the material does not say.
"""
OPEN_DESCRIPTION = "Show the writing graph as an editable board next to its draft."
UPDATE_DESCRIPTION = (
    "Rewrite the paragraphs of the draft that are out of date, and keep the others as they are."
)
LOAD_DESCRIPTION = "Everything the board draws, for one writing graph. Called by the board."
EDIT_DESCRIPTION = "The writer's own edits from the board, including confirming a detail."


def _app_only() -> dict[str, Any]:
    return {"ui": {"visibility": ["app"]}, "openai/widgetAccessible": True}


def _text(text: str, model: BaseModel) -> types.CallToolResult:
    """One or two sentences for the model to read and the whole model as structured content."""
    return types.CallToolResult(
        content=[types.TextContent(type="text", text=text)],
        structuredContent=model.model_dump(mode="json"),
    )


@contextmanager
def _call(
    tool: str,
    session_id: str | None = None,
    before: int | None = None,
    changes: int | None = None,
) -> Iterator[SimpleNamespace]:
    """Log one JSON line per call to stderr and turn a `GraphError` into a tool error (4.12).

    The line never carries text: no points, no quotes, no names; only the ids' first six
    characters, the versions and the outcome.
    """
    entry = SimpleNamespace(session=session_id, after=None)
    started = time.perf_counter()
    result = "ok"
    try:
        yield entry
    except GraphError as exc:
        result = exc.code
        raise ToolError(f"{exc.code}: {exc.message}") from None
    except Exception:
        result = "error"
        raise
    finally:
        line = {
            "time": datetime.now(UTC).isoformat(timespec="milliseconds"),
            "tool": tool,
            "session": entry.session[:6] if entry.session else None,
            "version_before": before,
            "version_after": entry.after if result == "ok" else None,
            "changes": changes,
            "result": result,
            "ms": round((time.perf_counter() - started) * 1000),
        }
        print(json.dumps(line), file=sys.stderr, flush=True)


def _create_signature() -> inspect.Signature:
    """`create_writing_graph` takes the payload's own fields at the top level (4.4)."""
    params = []
    for name, field in CreatePayload.model_fields.items():
        default = (
            inspect.Parameter.empty
            if field.is_required()
            else field.get_default(call_default_factory=True)
        )
        params.append(
            inspect.Parameter(
                name,
                inspect.Parameter.KEYWORD_ONLY,
                default=default,
                annotation=Annotated[(field.annotation, *field.metadata)]
                if field.metadata
                else field.annotation,
            )
        )
    return inspect.Signature(params, return_annotation=Annotated[types.CallToolResult, GraphResult])


def register_tools(mcp: FastMCP, settings: Settings) -> None:
    store = SessionStore(settings.store_path())
    writes_out = settings.writer == "openai"

    def gaps_of(session_id: str) -> tuple[GraphSummary, list[str]]:
        read = service.get(session_id, include=("graph", "findings"), store=store)
        return read.summary, missing_labels(read.graph, read.findings)

    async def create_writing_graph(**fields: Any) -> types.CallToolResult:
        with _call("create_writing_graph") as entry:
            try:
                payload = CreatePayload.model_validate(fields)
            except ValidationError as exc:
                problems = "; ".join(
                    f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in exc.errors()
                )
                raise GraphError("invalid_payload", problems) from None
            result = await service.create_graph(payload, "model", store=store)
            entry.session, entry.after = result.summary.session_id, result.summary.version
            _, missing = gaps_of(result.summary.session_id)
        return _text(describe(result.summary, missing, "Graph saved"), result)

    # FastMCP builds the argument model from the signature when the tool is registered, so the
    # payload's fields go on before `mcp.tool` sees the function.
    create_writing_graph.__signature__ = _create_signature()  # type: ignore[attr-defined]
    mcp.tool(
        name="create_writing_graph",
        description=CREATE_DESCRIPTION,
        annotations=types.ToolAnnotations(
            readOnlyHint=False, destructiveHint=False, idempotentHint=False, openWorldHint=False
        ),
        meta={INVOKING: "Building the graph", INVOKED: "Graph ready"},
    )(create_writing_graph)

    @mcp.tool(
        name="open_writing_graph",
        description=OPEN_DESCRIPTION,
        annotations=types.ToolAnnotations(readOnlyHint=True, openWorldHint=False),
        meta={
            "ui": {"resourceUri": BOARD_URI},
            "openai/outputTemplate": BOARD_URI,
            INVOKING: "Opening the board",
            INVOKED: "Board open",
        },
    )
    async def open_writing_graph(
        session_id: str, mode: Mode | None = None
    ) -> Annotated[types.CallToolResult, GraphSummary]:
        with _call("open_writing_graph", session_id) as entry:
            summary, missing = gaps_of(session_id)
            summary = summary.model_copy(update={"mode": mode})
            entry.after = summary.version
        return _text(describe(summary, missing, "Board open"), summary)

    @mcp.tool(
        name="update_draft",
        description=UPDATE_DESCRIPTION,
        annotations=types.ToolAnnotations(
            readOnlyHint=False,
            destructiveHint=False,
            idempotentHint=True,
            openWorldHint=writes_out,
        ),
        meta={
            "ui": {"visibility": ["model", "app"]},
            "openai/widgetAccessible": True,
            INVOKING: "Writing",
            INVOKED: "Draft updated",
        },
    )
    async def update_draft(
        session_id: str,
        expected_version: int,
        scope: Literal["stale", "all"] | list[str] = "stale",
    ) -> Annotated[types.CallToolResult, DraftResult]:
        with _call("update_draft", session_id, expected_version) as entry:
            result = await service.update_draft(session_id, expected_version, scope, store=store)
            entry.after = result.summary.version
        return _text(describe_update(result.update), result)

    @mcp.tool(
        name="board_load",
        description=LOAD_DESCRIPTION,
        annotations=types.ToolAnnotations(readOnlyHint=True, openWorldHint=False),
        meta=_app_only(),
    )
    async def board_load(session_id: str) -> Annotated[types.CallToolResult, BoardView]:
        with _call("board_load", session_id) as entry:
            board = service.load_board(session_id, store=store)
            entry.after = board.version
        return _text(
            describe(board.summary, missing_labels(board.graph, board.findings), "Graph loaded"),
            board,
        )

    @mcp.tool(
        name="board_edit",
        description=EDIT_DESCRIPTION,
        annotations=types.ToolAnnotations(
            readOnlyHint=False, destructiveHint=True, idempotentHint=False, openWorldHint=False
        ),
        meta=_app_only(),
    )
    async def board_edit(
        session_id: str, expected_version: int, changes: list[Change]
    ) -> Annotated[types.CallToolResult, BoardView]:
        with _call("board_edit", session_id, expected_version, len(changes)) as entry:
            service.change_graph(
                session_id, expected_version, changes, channel="board", store=store
            )
            board = service.load_board(session_id, store=store)
            entry.after = board.version
        return _text(
            describe(board.summary, missing_labels(board.graph, board.findings), "Graph saved"),
            board,
        )


def forbid_unknown_arguments(mcp: FastMCP) -> None:
    """4.4: strict about unknown fields.

    FastMCP's argument model ignores unknown top-level arguments, so a misspelt optional field
    (`gretting`) would be dropped without a word. Forbid them, and say so in the schema.
    """
    for tool in mcp._tool_manager.list_tools():
        arguments = tool.fn_metadata.arg_model
        arguments.model_config["extra"] = "forbid"
        arguments.model_rebuild(force=True)
        tool.parameters["additionalProperties"] = False


def register_resource(mcp: FastMCP, settings: Settings) -> None:
    ui: dict[str, Any] = {
        "prefersBorder": True,
        "csp": {"connectDomains": [], "resourceDomains": []},
        "permissions": {"clipboardWrite": {}},
    }
    if settings.widget_domain():  # required for submission; absent in dev
        ui["domain"] = settings.widget_domain()

    @mcp.resource(
        BOARD_URI,
        name="Writing Assistant board",
        mime_type=BOARD_MIME,
        meta={
            "ui": ui,
            "openai/widgetDescription": (
                "An editable board showing the main point, the points under it, the evidence "
                "behind each point, and the ask, next to the draft written from them."
            ),
        },
    )
    def board() -> str:
        path = settings.board_path()
        if not path.exists():
            raise FileNotFoundError(f"{path} is not built; run npm run build:plugin-board")
        return path.read_text(encoding="utf-8")


def register_routes(mcp: FastMCP, settings: Settings) -> None:
    @mcp.custom_route("/health", methods=["GET"])
    async def health(request: Request) -> Response:
        return JSONResponse({"ok": True, "version": __version__})

    if settings.challenge:
        token = settings.challenge

        @mcp.custom_route(CHALLENGE_PATH, methods=["GET"])
        async def challenge(request: Request) -> Response:
            return PlainTextResponse(token)

    if not settings.dev:
        return

    store = SessionStore(settings.store_path())

    @mcp.custom_route("/dev/seed", methods=["POST"])
    async def seed(request: Request) -> Response:
        try:
            name = str((await request.json()).get("fixture", ""))
        except (ValueError, AttributeError):
            name = ""
        if not re.fullmatch(r"[a-z0-9_]+", name) or name not in fixture_names():
            return JSONResponse({"error": "unknown_fixture"}, status_code=404)
        result = await service.create_graph(load_fixture(name), "model", store=store)
        return JSONResponse({"session_id": result.summary.session_id})

    @mcp.custom_route("/dev/widget", methods=["GET"])
    async def widget(request: Request) -> Response:
        path = settings.board_path()
        if not path.exists():
            return PlainTextResponse("board.html is not built", status_code=404)
        return HTMLResponse(path.read_text(encoding="utf-8"))


def build_server(settings: Settings) -> FastMCP:
    if settings.writer == "openai":
        raise RuntimeError(
            "WRITING_GRAPH_WRITER=openai is not available yet: set WRITING_GRAPH_WRITER=plain."
        )
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    mcp = FastMCP(
        "writing-assistant",
        instructions=INSTRUCTIONS,
        stateless_http=True,
        json_response=True,
        streamable_http_path="/mcp",
        log_level="WARNING",
        transport_security=TransportSecuritySettings(
            enable_dns_rebinding_protection=True,
            allowed_hosts=["127.0.0.1:*", "localhost:*", *settings.public_hosts()],
            allowed_origins=[
                "http://127.0.0.1:*",
                "http://localhost:*",
                *settings.public_origins(),
            ],
        ),
    )
    register_tools(mcp, settings)
    forbid_unknown_arguments(mcp)
    register_resource(mcp, settings)
    register_routes(mcp, settings)
    return mcp


def build_app(settings: Settings) -> ASGIApp:
    return build_server(settings).streamable_http_app()
