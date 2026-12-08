import { App } from "@modelcontextprotocol/ext-apps";
import type { GraphSummary } from "@writing-assistant/contracts";
import { asBridgeError, BridgeError, unwrapToolResult } from "../lib/codes";
import type { DisplayMode, HostInfo, ViewState } from "../state/reducer";
import { copyText } from "./clipboard";
import type { Bridge, HostReply } from "./types";

type Context = ReturnType<App["getHostContext"]>;

/** The part of the ext-apps `App` the board uses; the unit tests stand in for it, the reference host and ChatGPT are the real one. */
export type HostApp = Pick<
  App,
  | "connect"
  | "getHostContext"
  | "getHostCapabilities"
  | "addEventListener"
  | "requestDisplayMode"
  | "callServerTool"
  | "updateModelContext"
  | "sendMessage"
  | "onteardown"
>;

const MODES: readonly DisplayMode[] = ["inline", "fullscreen", "pip"];

function mode(value: unknown): DisplayMode {
  return MODES.find((m) => m === value) ?? "inline";
}

/** What the host's context says about how the board should look, as the facts the board keeps. */
export function hostChange(ctx: NonNullable<Context>): Partial<HostInfo> {
  const out: Partial<HostInfo> = {};
  if (ctx.theme) out.theme = ctx.theme === "dark" ? "dark" : "light";
  if (ctx.displayMode) out.displayMode = mode(ctx.displayMode);
  if (ctx.availableDisplayModes) out.availableModes = ctx.availableDisplayModes.map(mode);
  if (ctx.locale) out.locale = ctx.locale;
  return out;
}

// The MCP Apps host (ChatGPT, or the reference host in S18): the widget runs in an iframe and
// speaks JSON-RPC to the host over postMessage. The App class does the handshake and the framing.
export function createMcpAppsBridge(
  app: HostApp = new App({ name: "writing-assistant-board", version: "0.1.0" }, {}, { autoResize: true }),
): Bridge {
  // The frame's own memory of the view state. ChatGPT's widget state, when there is one, sits on top (openaiExtras).
  let kept: ViewState | null = null;

  // A host says in its capabilities what it takes. The two calls below do nothing, and say so, when it does not,
  // and when it takes the call and then fails it: the version check is the guarantee, these are courtesies (4.6).
  async function toHost(
    capable: boolean,
    send: () => Promise<unknown>,
  ): Promise<HostReply> {
    if (!capable) return "unsupported";
    try {
      const result = (await send()) as { isError?: boolean } | undefined;
      return result?.isError ? "unsupported" : "sent";
    } catch {
      return "unsupported";
    }
  }

  return {
    kind: "mcpApps",
    async ready() {
      await app.connect();
      const base: HostInfo = { theme: "light", displayMode: "inline", availableModes: ["inline"], locale: "en" };
      const ctx = app.getHostContext();
      return { ...base, ...(ctx ? hostChange(ctx) : {}) };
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
      app.addEventListener("hostcontextchanged", (ctx) => callback(hostChange(ctx as NonNullable<Context>)));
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
    tellModel: (text) =>
      toHost(!!app.getHostCapabilities()?.updateModelContext, () =>
        app.updateModelContext({ content: [{ type: "text", text }] }),
      ),
    say: (prompt) =>
      toHost(!!app.getHostCapabilities()?.message, () =>
        app.sendMessage({ role: "user", content: [{ type: "text", text: prompt }] }),
      ),
    onTeardown(callback) {
      app.onteardown = async () => {
        try {
          await callback();
        } catch {
          // The host is waiting on this answer; a failed save must not hold the frame open.
        }
        return {};
      };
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
