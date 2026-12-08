import { errorCopy } from "../copy";

export class BridgeError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "BridgeError";
    this.code = code;
  }
}

const TOOL_PREFIX = /^\s*Error executing tool \S+?:\s*/;
const LEADING_CODE = /^\s*([a-z][a-z0-9_]*)\s*(?::|$)/;

/** FastMCP wraps a tool's error as "Error executing tool X: <code>: <detail>"; return the code. */
export function errorCode(message: string): string {
  const match = LEADING_CODE.exec(message.replace(TOOL_PREFIX, ""));
  return match ? match[1]! : "unknown";
}

export function errorText(code: string): string {
  return errorCopy(code);
}

type ToolResult = {
  isError?: boolean;
  structuredContent?: unknown;
  content?: ReadonlyArray<{ type: string; text?: string }>;
};

/** The structured content of a tool result, or a BridgeError carrying the server's own code. */
export function unwrapToolResult<T>(result: ToolResult): T {
  const text = result.content?.find((part) => part.type === "text")?.text ?? "";
  if (result.isError) throw new BridgeError(errorCode(text), text);
  if (result.structuredContent === undefined || result.structuredContent === null) {
    throw new BridgeError("unknown", text || "The tool returned no structured content.");
  }
  return result.structuredContent as T;
}

/** Anything thrown while talking to the host or the server, as a BridgeError. */
export function asBridgeError(error: unknown): BridgeError {
  if (error instanceof BridgeError) return error;
  const message = error instanceof Error ? error.message : String(error);
  return new BridgeError(error instanceof TypeError ? "network" : errorCode(message), message);
}
