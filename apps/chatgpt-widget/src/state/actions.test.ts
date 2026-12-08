import type { BoardView, DraftResult, GraphSummary } from "@writing-assistant/contracts";
import { describe, expect, it, vi } from "vitest";
import type { Bridge } from "../bridge/types";
import { BridgeError } from "../lib/codes";
import { createActions } from "./actions";
import type { Action } from "./reducer";

const SUMMARY = { session_id: "s1", version: 4 } as GraphSummary;

function setup(callTool: Bridge["callTool"], extra: Partial<Bridge> = {}) {
  const dispatched: Action[] = [];
  const bridge: Bridge = {
    kind: "dev",
    ready: async () => ({ theme: "light", displayMode: "inline", availableModes: ["inline"], locale: "en" }),
    onToolResult: () => {},
    onHostChange: () => {},
    callTool,
    setDisplayMode: async (mode) => mode,
    copy: async () => true,
    ...extra,
  };
  const actions = createActions(bridge, (a) => dispatched.push(a), () => SUMMARY);
  return { actions, dispatched };
}

describe("card actions", () => {
  it("Open editor asks the host for full screen and records the mode it granted", async () => {
    const setDisplayMode = vi.fn(async () => "fullscreen" as const);
    const { actions, dispatched } = setup(vi.fn(), { setDisplayMode });
    await actions.openEditor();
    expect(setDisplayMode).toHaveBeenCalledWith("fullscreen");
    expect(dispatched).toEqual([{ type: "host", change: { displayMode: "fullscreen" } }]);
  });

  it("Update draft sends the version it last saw and shows the summary that comes back", async () => {
    const result = { summary: { ...SUMMARY, version: 5 }, text: "x" } as DraftResult;
    const callTool = vi.fn(async () => result) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.updateDraft();
    expect(callTool).toHaveBeenCalledWith("update_draft", { session_id: "s1", expected_version: 4 });
    expect(dispatched).toEqual([
      { type: "summary", summary: result.summary },
      { type: "notice", text: "Draft updated." },
    ]);
  });

  it("Copy draft copies the text of the draft the board holds", async () => {
    const view = { draft: { text: "Hi Dana,\n\nThe date moves." } } as BoardView;
    const callTool = vi.fn(async () => view) as unknown as Bridge["callTool"];
    const copy = vi.fn(async () => true);
    const { actions, dispatched } = setup(callTool, { copy });
    await actions.copyDraft();
    expect(callTool).toHaveBeenCalledWith("board_load", { session_id: "s1" });
    expect(copy).toHaveBeenCalledWith("Hi Dana,\n\nThe date moves.");
    expect(dispatched).toEqual([{ type: "notice", text: "Draft copied." }]);
  });

  it("says so when the host would not let it copy", async () => {
    const view = { draft: { text: "x" } } as BoardView;
    const callTool = vi.fn(async () => view) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool, { copy: async () => false });
    await actions.copyDraft();
    expect(dispatched).toEqual([
      { type: "failed", error: { code: "copy_failed", message: "Copy was refused." } },
    ]);
  });

  it("a failed call is recorded with the server's code", async () => {
    const error = new BridgeError("unknown_session", "Error executing tool update_draft: unknown_session: gone");
    const callTool = vi.fn(async () => {
      throw error;
    }) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.updateDraft();
    expect(dispatched).toEqual([{ type: "failed", error: { code: "unknown_session", message: error.message } }]);
  });

  it("after a version conflict it fetches the latest summary", async () => {
    const latest = { ...SUMMARY, version: 6 };
    const callTool = vi.fn(async (name: string) => {
      if (name === "update_draft") throw new BridgeError("version_conflict", "version_conflict: expected 4, current 6");
      return latest;
    }) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.updateDraft();
    expect(callTool).toHaveBeenLastCalledWith("open_writing_graph", { session_id: "s1" });
    expect(dispatched).toEqual([
      { type: "summary", summary: latest },
      { type: "failed", error: { code: "version_conflict", message: "version_conflict: expected 4, current 6" } },
    ]);
  });
});
