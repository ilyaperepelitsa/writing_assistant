import type { BoardMode, GraphSummary } from "@writing-assistant/contracts";
import { asBridgeError, BridgeError, unwrapToolResult } from "../lib/codes";
import type { DisplayMode, HostInfo, Theme, ViewState } from "../state/reducer";
import { copyText } from "./clipboard";
import type { Bridge } from "./types";

export type DevParams = {
  session: string;
  theme: Theme;
  display: DisplayMode;
  /** Stands in for the `mode` argument of `open_writing_graph`: null opens in the saved mode. */
  mode: BoardMode | null;
};

const MODES: BoardMode[] = ["board", "map", "document"];

/** `?session=<id>&theme=dark&display=fullscreen&mode=map`; anything it does not know falls back. */
export function parseDevParams(search: string): DevParams {
  const params = new URLSearchParams(search);
  const theme = params.get("theme");
  const display = params.get("display");
  const mode = params.get("mode");
  return {
    session: params.get("session") ?? "",
    theme: theme === "dark" ? "dark" : "light",
    display: display === "fullscreen" || display === "pip" ? display : "inline",
    mode: MODES.find((m) => m === mode) ?? null,
  };
}

/** The bit of Storage the dev page uses to keep the view state across a reload. */
export type ViewStorage = Pick<Storage, "getItem" | "setItem">;

function sessionStore(): ViewStorage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** A saved view state is trusted only when it has the shape of one. */
export function readViewState(text: string | null): ViewState | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<ViewState> | null;
    if (!value || !MODES.includes(value.mode as BoardMode)) return null;
    const positions = value.mapPositions;
    if (!positions || typeof positions !== "object") return null;
    const kept = Object.entries(positions).filter(
      ([, at]) => Number.isFinite((at as { x?: number })?.x) && Number.isFinite((at as { y?: number })?.y),
    );
    return { mode: value.mode as BoardMode, mapPositions: Object.fromEntries(kept) };
  } catch {
    return null;
  }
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
export function createDevBridge(search: string, storage: ViewStorage | null = sessionStore()): Bridge {
  const params = parseDevParams(search);
  const key = `wg-view:${params.session}`;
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
      const args = params.mode ? { session_id: params.session, mode: params.mode } : { session_id: params.session };
      callTool<GraphSummary>("open_writing_graph", args).then(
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
    loadViewState() {
      try {
        return readViewState(storage?.getItem(key) ?? null);
      } catch {
        return null;
      }
    },
    saveViewState(state) {
      try {
        storage?.setItem(key, JSON.stringify(state));
      } catch {
        // A private window or blocked storage: the board still works, it just forgets.
      }
    },
  };
}
