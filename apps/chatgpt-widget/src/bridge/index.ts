import { createDevBridge } from "./dev";
import { readOpenAi, withOpenAiExtras, type OpenAiHost } from "./openaiExtras";
import type { Bridge } from "./types";

export type { Bridge } from "./types";

/** The dev page is any URL carrying `?session=`; inside a host there is no such parameter. */
export function bridgeKind(search: string): "dev" | "mcpApps" {
  return new URLSearchParams(search).get("session") ? "dev" : "mcpApps";
}

/** The MCP Apps bridge in a host, with ChatGPT's widget state layered on when `window.openai` can keep one (5.12). */
export async function chooseBridge(
  search: string = window.location.search,
  openai: OpenAiHost | undefined = readOpenAi(),
): Promise<Bridge> {
  if (bridgeKind(search) === "dev") return createDevBridge(search);
  // Loaded only inside a host: the dev page and the unit tests never pull in the MCP client.
  const { createMcpAppsBridge } = await import("./mcpApps");
  return withOpenAiExtras(createMcpAppsBridge(), openai);
}
