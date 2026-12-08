import { App } from "@modelcontextprotocol/ext-apps";
import type { GraphSummary } from "@writing-assistant/contracts";
import { asBridgeError, BridgeError, unwrapToolResult } from "../lib/codes";
import type { DisplayMode, HostInfo, ViewState } from "../state/reducer";
import { copyText } from "./clipboard";
import type { Bridge } from "./types";

type Context = ReturnType<App["getHostContext"]>;

const MODES: readonly DisplayMode[] = ["inline", "fullscreen", "pip"];

function mode(value: unknown): DisplayMode {
  return MODES.find((m) => m === value) ?? "inline";
}

function change(ctx: NonNullable<Context>): Partial<HostInfo> {
  const out: Partial<HostInfo> = {};
  if (ctx.theme) out.theme = ctx.theme === "dark" ? "dark" : "light";
  if (ctx.displayMode) out.displayMode = mode(ctx.displayMode);
  if (ctx.availableDisplayModes) out.availableModes = ctx.availableDisplayModes.map(mode);
  if (ctx.locale) out.locale = ctx.locale;
  return out;
}

// The MCP Apps host (ChatGPT, or the reference host in S18): the widget runs in an iframe and
// speaks JSON-RPC to the host over postMessage. The App class does the handshake and the framing.
export function createMcpAppsBridge(): Bridge {
  const app = new App({ name: "writing-assistant-board", version: "0.1.0" }, {}, { autoResize: true });
  // The host's own widget state is S18's (openaiExtras); until then the view state lives as long as the frame.
  let kept: ViewState | null = null;

  return {
    kind: "mcpApps",
    async ready() {
      await app.connect();
      const base: HostInfo = { theme: "light", displayMode: "inline", availableModes: ["inline"], locale: "en" };
      const ctx = app.getHostContext();
      return { ...base, ...(ctx ? change(ctx) : {}) };
    },
    onToolResult(callback, onError) {
      app.addEventListener("toolresult", (result) => {
        try {
          callback(unwrapToolResult<GraphSummary>(result));
        } catch (error) {
          onError?.(asBridgeError(error));
        }
      });
    },
    onHostChange(callback) {
      app.addEventListener("hostcontextchanged", (ctx) => callback(change(ctx as NonNullable<Context>)));
    },
    async setDisplayMode(requested) {
      const granted = await app.requestDisplayMode({ mode: requested });
      return mode(granted.mode);
    },
    copy: copyText,
    loadViewState: () => kept,
    saveViewState(state) {
      kept = state;
    },
    async callTool<T>(name: string, args: Record<string, unknown>) {
      try {
        return unwrapToolResult<T>(await app.callServerTool({ name, arguments: args }));
      } catch (error) {
        throw error instanceof BridgeError ? error : asBridgeError(error);
      }
    },
  };
}
