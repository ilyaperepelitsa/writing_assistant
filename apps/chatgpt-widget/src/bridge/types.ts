import type { GraphSummary } from "@writing-assistant/contracts";
import type { BridgeError } from "../lib/codes";
import type { DisplayMode, HostInfo, ViewState } from "../state/reducer";

/** What a host did with something the board asked of it: it took it, or it cannot or would not. Never a throw. */
export type HostReply = "sent" | "unsupported";

// What the board needs from its host. Everything the host does for the widget goes through one
// of these, so the dev page can stand in for ChatGPT by implementing the same few methods.
export interface Bridge {
  readonly kind: "dev" | "mcpApps";
  /** Connect to the host and say how it looks. Register the handlers below first. */
  ready(): Promise<HostInfo>;
  /** The tool result that opened the board: a GraphSummary. */
  onToolResult(callback: (summary: GraphSummary) => void, onError?: (e: BridgeError) => void): void;
  onHostChange(callback: (change: Partial<HostInfo>) => void): void;
  callTool<T>(name: string, args: Record<string, unknown>): Promise<T>;
  /** Ask the host for a display mode; resolves the mode it granted. */
  setDisplayMode(mode: DisplayMode): Promise<DisplayMode>;
  /** Put text on the clipboard; false when the host or browser refused. */
  copy(text: string): Promise<boolean>;
  /** What the host kept of the board's mode and dragged nodes; null when it kept nothing (8.3). */
  loadViewState(): ViewState | null;
  /** Hand the host the mode and dragged nodes to keep. It may forget them: the board still works. */
  saveViewState(state: ViewState): void;
  /** Tell the model something through the host's model-context update (4.6). "unsupported" when it has none. */
  tellModel(text: string): Promise<HostReply>;
  /** Post a follow-up message in the conversation as the writer. "unsupported" when the host will not. */
  say(prompt: string): Promise<HostReply>;
  /** Run `callback` when the host is about to remove the frame, so the board can hand over what it keeps. */
  onTeardown(callback: () => void | Promise<void>): void;
}
