import type { GraphSummary } from "@writing-assistant/contracts";
import { asBridgeError, BridgeError, unwrapToolResult } from "../lib/codes";
import type { DisplayMode, HostInfo, Theme } from "../state/reducer";
import { copyText } from "./clipboard";
import type { Bridge } from "./types";

export type DevParams = { session: string; theme: Theme; display: DisplayMode };

/** `?session=<id>&theme=dark&display=fullscreen`; anything it does not know falls back. */
export function parseDevParams(search: string): DevParams {
  const params = new URLSearchParams(search);
  const theme = params.get("theme");
  const display = params.get("display");
  return {
    session: params.get("session") ?? "",
    theme: theme === "dark" ? "dark" : "light",
    display: display === "fullscreen" || display === "pip" ? display : "inline",
  };
}

let nextId = 1;

async function rpc(name: string, args: Record<string, unknown>): Promise<unknown> {
  const response = await fetch("/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: nextId++,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  if (!response.ok) throw new BridgeError("network", `HTTP ${response.status}`);
  const body = (await response.json()) as { result?: unknown; error?: { message?: string } };
  if (body.error) throw new BridgeError("unknown", body.error.message ?? "RPC error");
  return body.result;
}

async function callTool<T>(name: string, args: Record<string, unknown>): Promise<T> {
  try {
    return unwrapToolResult<T>((await rpc(name, args)) as Parameters<typeof unwrapToolResult>[0]);
  } catch (error) {
    throw asBridgeError(error);
  }
}

// The dev page stands in for ChatGPT: it plays the host by calling open_writing_graph itself and
// handing the result to the board, as the host hands over the tool result that opened it.
export function createDevBridge(search: string): Bridge {
  const params = parseDevParams(search);
  const host: HostInfo = {
    theme: params.theme,
    displayMode: params.display,
    availableModes: ["inline", "fullscreen"],
    locale: "en",
  };
  const listeners: Array<(change: Partial<HostInfo>) => void> = [];
  return {
    kind: "dev",
    async ready() {
      return host;
    },
    onToolResult(callback, onError) {
      callTool<GraphSummary>("open_writing_graph", { session_id: params.session }).then(
        callback,
        (error: unknown) => onError?.(asBridgeError(error)),
      );
    },
    onHostChange(callback) {
      listeners.push(callback);
    },
    callTool,
    // The dev page has no host to ask, so it grants what the pretend host offers.
    async setDisplayMode(mode) {
      const granted = host.availableModes.includes(mode) ? mode : host.displayMode;
      host.displayMode = granted;
      listeners.forEach((listener) => listener({ displayMode: granted }));
      return granted;
    },
    copy: copyText,
  };
}
