"""`writing-graph-mcp`: serve the MCP server and the board over HTTP (4.2)."""

import argparse
from collections.abc import Sequence

import uvicorn

from writing_graph_mcp.server import build_app
from writing_graph_mcp.settings import Settings


def main(argv: Sequence[str] | None = None, *, settings: Settings | None = None) -> None:
    parser = argparse.ArgumentParser(prog="writing-graph-mcp", description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8811)
    args = parser.parse_args(argv)

    settings = settings or Settings.from_env()
    if not settings.dev and not settings.board_path().exists():
        raise SystemExit(
            f"{settings.board_path()} is missing: build the board first (npm run build:plugin-board), "
            "or set WRITING_GRAPH_DEV=1 to serve without it."
        )
    uvicorn.run(build_app(settings), host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
