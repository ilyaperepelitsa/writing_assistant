"""S18: the plugin package (4.8) and the three routes by which the model learns the rules (4.7).

`plugin/writing-assistant/` is what is submitted for review. It has to parse, keep to the limits the
submission page states, use the names of 8.2, and say the same thing about the tools as the server does:
the skill, `agents/openai.yaml` and the server's `instructions` name only tools, arguments and values the
server really has, and the skill names every tool the model can see and none it cannot.

No YAML or JSON-Schema library is a dependency here, so the one small YAML file is read by hand and the
manifest is checked against the schema's own rules (read from `agent-plugins.org/schemas/1.0.0`, S18).
"""

from __future__ import annotations

import json
import os
import re
import struct
from itertools import count
from pathlib import Path

import pytest

REQUIRE_BOARD = os.environ.get("WRITING_GRAPH_REQUIRE_BOARD") == "1"
if REQUIRE_BOARD:
    import mcp  # noqa: F401  under verify:plugin a missing SDK is a failure, not a skip
else:
    pytest.importorskip("mcp")

from starlette.testclient import TestClient  # noqa: E402

from writing_graph_mcp.instructions import INSTRUCTIONS  # noqa: E402
from writing_graph_mcp.server import build_app  # noqa: E402
from writing_graph_mcp.settings import Settings  # noqa: E402

ROOT = Path(__file__).resolve().parents[3]
PACKAGE = ROOT / "plugin" / "writing-assistant"
SKILL = PACKAGE / "skills" / "writing-assistant" / "SKILL.md"
OPENAI_YAML = PACKAGE / "skills" / "writing-assistant" / "agents" / "openai.yaml"

H = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
LOCAL = "http://127.0.0.1:8811"

PLUGIN_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json"
MCP_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json"

# What is not a tool or an argument but is still a word a rule uses: an error code and a field of a result.
RESULT_WORDS = {"version_conflict", "current_seq"}

# The `interface` keys of the submission page's "Listing metadata" table.
INTERFACE_KEYS = {
    "displayName",
    "shortDescription",
    "longDescription",
    "developerName",
    "category",
    "capabilities",
    "defaultPrompt",
    "brandColor",
    "brandColorDark",
    "logo",
    "logoDark",
    "composerIcon",
    "composerIconDark",
    "websiteURL",
    "supportURL",
    "privacyPolicyURL",
    "termsOfServiceURL",
}
URL_KEYS = ("websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL")
ICON_KEYS = ("logo", "logoDark", "composerIcon", "composerIconDark")


@pytest.fixture(scope="module")
def tools(tmp_path_factory):
    """`tools/list` of the real server, as a client sees it."""
    base = tmp_path_factory.mktemp("package")
    settings = Settings(data_dir=base / "data", static_dir=base / "static")
    with TestClient(build_app(settings), base_url=LOCAL) as client:
        body = {"jsonrpc": "2.0", "id": next(count(1)), "method": "tools/list"}
        response = client.post("/mcp", headers=H, json=body)
        assert response.status_code == 200, response.text
        return {t["name"]: t for t in response.json()["result"]["tools"]}


def model_visible(tool: dict) -> bool:
    """Visible to the model unless `_meta.ui.visibility` leaves "model" out (the MCP Apps default is both)."""
    visibility = tool.get("_meta", {}).get("ui", {}).get("visibility")
    return visibility is None or "model" in visibility


def vocabulary(tools: dict[str, dict]) -> set[str]:
    """Every word the server itself defines: tool names, argument names, and the values an argument may take."""
    words: set[str] = set(tools)

    def walk(node: object) -> None:
        if isinstance(node, dict):
            words.update(node.get("properties", {}))
            for key in ("enum",):
                words.update(v for v in node.get(key, []) if isinstance(v, str))
            if isinstance(node.get("const"), str):
                words.add(node["const"])
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    for tool in tools.values():
        walk(tool["inputSchema"])
    return words


def snake_words(text: str) -> set[str]:
    return set(re.findall(r"\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b", text))


def backticked(text: str) -> set[str]:
    return {t for t in re.findall(r"`([^`\n]+)`", text) if re.fullmatch(r"[a-z][a-z0-9_]*", t)}


def skill_parts() -> tuple[dict[str, str], str]:
    """The front matter (`name`, `description`, folded onto one line) and the body of SKILL.md."""
    raw = SKILL.read_text(encoding="utf-8")
    match = re.match(r"---\n(.*?)\n---\n(.*)\Z", raw, re.S)
    assert match, "SKILL.md must start with a front matter block"
    fields: dict[str, str] = {}
    key = None
    for line in match.group(1).splitlines():
        if re.match(r"[a-z]+:", line):
            key, _, rest = line.partition(":")
            fields[key] = rest.strip()
        elif key and line.startswith("  "):
            fields[key] += " " + line.strip()
    return fields, match.group(2)


def yaml_tool() -> dict[str, str]:
    """The one tool entry of `agents/openai.yaml`: `dependencies: tools: - type: ...`."""
    lines = [ln for ln in OPENAI_YAML.read_text(encoding="utf-8").splitlines() if ln.strip()]
    assert lines[0] == "dependencies:" and lines[1] == "  tools:", lines[:2]
    entry: dict[str, str] = {}
    for line in lines[2:]:
        match = re.fullmatch(r'\s+(?:- )?([a-z_]+): "(.*)"', line)
        assert match, f"agents/openai.yaml: cannot read {line!r}"
        entry[match.group(1)] = match.group(2)
    return entry


def luminance(hex_colour: str) -> float:
    def channel(value: int) -> float:
        c = value / 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = (int(hex_colour[i : i + 2], 16) for i in (1, 3, 5))
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)


def contrast(a: str, b: str) -> float:
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def interface() -> dict:
    return load(PACKAGE / "plugin.json")["extensions"]["com.openai"]["interface"]


# the layout and the names (8.2)


def test_the_package_has_the_files_of_4_8():
    for name in (
        "plugin.json",
        "mcp.json",
        "README.md",
        "skills/writing-assistant/SKILL.md",
        "skills/writing-assistant/agents/openai.yaml",
        "assets/logo.png",
        "assets/logo-dark.png",
        "assets/composer-icon.svg",
        "assets/composer-icon-dark.svg",
    ):
        assert (PACKAGE / name).is_file(), name


def test_both_names_are_used_and_the_old_one_appears_nowhere():
    manifest = load(PACKAGE / "plugin.json")
    assert manifest["name"] == "writing-assistant"
    assert interface()["displayName"] == "Writing Assistant"
    assert list(load(PACKAGE / "mcp.json")["mcpServers"]) == ["writing-assistant"]
    assert yaml_tool()["value"] == "writing-assistant"
    fields, body = skill_parts()
    assert fields["name"] == "writing-assistant"
    assert body.lstrip().startswith("# Writing Assistant")
    for path in PACKAGE.rglob("*"):
        if path.is_file() and path.suffix in {".json", ".md", ".yaml", ".svg"}:
            assert "Writing Graph" not in path.read_text(encoding="utf-8"), path.relative_to(ROOT)


# plugin.json


def test_plugin_json_follows_the_schema_and_the_submission_limits():
    manifest = load(PACKAGE / "plugin.json")
    assert manifest["$schema"] == PLUGIN_SCHEMA
    # additionalProperties is false at the top of the schema.
    assert set(manifest) <= {
        "$schema",
        "name",
        "version",
        "description",
        "author",
        "homepage",
        "repository",
        "license",
        "keywords",
        "extensions",
    }
    name = manifest["name"]
    assert len(name) <= 64 and re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", name)
    assert re.fullmatch(r"\d+\.\d+\.\d+", manifest["version"])
    assert 0 < len(manifest["description"]) <= 4000
    assert len(manifest["keywords"]) <= 25 and all(isinstance(k, str) for k in manifest["keywords"])
    if "author" in manifest:  # an object of name, email, url and nothing else
        assert set(manifest["author"]) <= {"name", "email", "url"}
        assert len(manifest["author"].get("name", "")) <= 120
    # The schema gives extensions no further shape. The submission page does: one namespace, and no `apps`
    # (a package with them cannot be submitted) or hooks; skills and the server come from the package root.
    assert set(manifest["extensions"]) == {"com.openai"}
    extension = manifest["extensions"]["com.openai"]
    assert set(extension) <= {"interface", "review", "publication"}
    assert not {"apps", "hooks", "skills", "mcpServers"} & set(extension)


def test_interface_limits_and_prompts():
    face = interface()
    assert set(face) <= INTERFACE_KEYS
    assert len(face["displayName"]) <= 30 and len(face["shortDescription"]) <= 30
    assert 0 < len(face["longDescription"]) <= 4000
    assert len(face.get("developerName", "")) <= 80
    prompts = face["defaultPrompt"]
    assert 1 <= len(prompts) <= 3 and len(set(prompts)) == len(prompts)
    assert all(0 < len(p) <= 128 and "@" not in p for p in prompts)
    for key in URL_KEYS:
        if key in face:
            assert face[key].startswith("https://") and len(face[key]) <= 1024, key


def test_brand_colours_meet_the_stated_contrast():
    face = interface()
    for key in ("brandColor", "brandColorDark"):
        colour = face[key]
        assert re.fullmatch(r"#[0-9A-Fa-f]{6}", colour), key
        for ground in ("#FFFFFF", "#212121"):  # 2:1 against white and against #212121
            assert contrast(colour, ground) >= 2, (key, ground, contrast(colour, ground))


def test_icons_exist_and_are_square_and_inside_the_limits():
    face = interface()
    for key in ICON_KEYS:
        relative = face[key]
        assert relative.startswith("./assets/"), key
        path = PACKAGE / relative[2:]
        data = path.read_bytes()
        assert 0 < len(data) <= 5 * 1024 * 1024, key
        if path.suffix == ".png":
            assert data[:8] == b"\x89PNG\r\n\x1a\n", key
            width, height = struct.unpack(">II", data[16:24])
            assert width == height and 48 <= width <= 4096, (key, width, height)
        else:
            view = re.search(r'viewBox="0 0 (\d+) (\d+)"', data.decode("utf-8"))
            assert view and view.group(1) == view.group(2) and int(view.group(1)) >= 48, key


def test_review_cases_are_five_and_three_and_name_real_tools(tools):
    review = load(PACKAGE / "plugin.json")["extensions"]["com.openai"]["review"]
    cases = review["test_cases"]
    assert set(cases) == {"positive", "negative"}
    assert len(cases["positive"]) == 5 and len(cases["negative"]) == 3
    seen = set()
    for case in cases["positive"]:
        assert set(case) == {"description", "prompt", "tools_triggered", "expected_behavior"}
        assert case["tools_triggered"] and all(
            t in tools and model_visible(tools[t]) for t in case["tools_triggered"]
        )
        seen.update(case["tools_triggered"])
    assert all(set(case) == {"description", "prompt"} for case in cases["negative"])
    assert all(
        case["description"] and case["prompt"] for case in cases["positive"] + cases["negative"]
    )
    assert {"create_writing_graph", "open_writing_graph", "trace_sentence", "submit_draft"} <= seen


# mcp.json


def test_mcp_json_has_one_public_server_with_no_key_and_no_headers():
    config = load(PACKAGE / "mcp.json")
    assert set(config) == {"$schema", "mcpServers"} and config["$schema"] == MCP_SCHEMA
    servers = config["mcpServers"]
    assert list(servers) == ["writing-assistant"]  # one MCP server per plugin
    server = servers["writing-assistant"]
    assert server["type"] == "streamable-http"
    assert server["url"] == "https://<public host>/mcp" or re.fullmatch(
        r"https://[^/\s]+/mcp", server["url"]
    )
    assert "headers" not in server  # a public remote server may not set them
    # The documentation puts the sign-in kind under `extensions` on the server entry; the published JSON
    # Schema allows only `type`, `url` and `headers` there (HANDOVER, plan error 34). Every other key is checked.
    assert set(server) == {"type", "url", "extensions"}
    assert server["extensions"] == {"com.openai": {"auth": {"type": "none"}}}


# agents/openai.yaml, the skill, and the server's own instructions


def test_openai_yaml_declares_the_server_dependency():
    entry = yaml_tool()
    assert set(entry) == {"type", "value", "description", "transport", "url"}
    assert entry["type"] == "mcp" and entry["transport"] == "streamable_http"
    assert entry["url"] == load(PACKAGE / "mcp.json")["mcpServers"]["writing-assistant"]["url"]
    assert entry["value"] in load(PACKAGE / "mcp.json")["mcpServers"]


def test_the_skill_front_matter_says_when_to_use_it():
    fields, _ = skill_parts()
    assert set(fields) == {"name", "description"}
    assert "email" in fields["description"] and "cover letter" in fields["description"]
    assert "Use when" in fields["description"]


def test_the_skill_names_exactly_the_tools_the_model_can_see(tools):
    _, body = skill_parts()
    named = backticked(body)
    visible = {n for n, t in tools.items() if model_visible(t)}
    hidden = set(tools) - visible
    assert hidden == {"board_load", "board_edit"}, "the board's own pair is the only app-only tools"
    assert visible <= named, f"not named in the skill: {sorted(visible - named)}"
    assert not hidden & named, f"app-only tools named in the skill: {sorted(hidden & named)}"


@pytest.mark.parametrize("where", ["skill", "yaml", "instructions"])
def test_every_snake_case_word_in_the_three_routes_is_the_servers_own(tools, where):
    """A tool, an argument, an op or a value the server defines; nothing the server would not understand."""
    known = vocabulary(tools) | RESULT_WORDS
    if where == "skill":
        words = {w for w in backticked(skill_parts()[1]) if "_" in w}
    elif where == "yaml":
        words = snake_words(yaml_tool()["description"])
    else:
        words = snake_words(INSTRUCTIONS)
    # The skill and the instructions must name things for the check to mean anything. The one sentence of
    # `agents/openai.yaml` is prose for a person and may name no tool; if it ever does, they must be real.
    assert words or where == "yaml", f"{where} names nothing; the check would be vacuous"
    assert words <= known, f"{where}: unknown {sorted(words - known)}"


def test_the_skill_and_instructions_agree_on_the_tools_they_both_name(tools):
    skill = {w for w in snake_words(skill_parts()[1]) if w in tools}
    short = {w for w in snake_words(INSTRUCTIONS) if w in tools}
    assert short, "instructions.py names no tool"
    assert short <= skill, (
        f"instructions.py names tools the skill does not: {sorted(short - skill)}"
    )
