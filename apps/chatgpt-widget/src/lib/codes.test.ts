import { describe, expect, it } from "vitest";
import { BridgeError, errorCode, errorText, unwrapToolResult } from "./codes";

describe("error codes", () => {
  it("reads the code out of the text FastMCP puts in an error result", () => {
    expect(
      errorCode("Error executing tool board_edit: version_conflict: expected 1, current 2"),
    ).toBe("version_conflict");
    expect(errorCode("Error executing tool board_load: unknown_session: no such session")).toBe(
      "unknown_session",
    );
  });

  it("reads a bare code and falls back to unknown", () => {
    expect(errorCode("too_many_threads: five is the limit")).toBe("too_many_threads");
    expect(errorCode("something odd happened")).toBe("unknown");
    expect(errorCode("")).toBe("unknown");
  });

  it("says each code in the interface's voice (5.10)", () => {
    expect(errorText("version_conflict")).toBe("The graph changed. Here is the latest.");
    expect(errorText("unknown_session")).toBe(
      "This graph is no longer available. Ask ChatGPT to start a new one.",
    );
    expect(errorText("too_many_threads")).toBe("Five points is the limit. Merge two to add another.");
    expect(errorText("text_too_long")).toBe("That is over 600 characters. Split it into two points.");
    expect(errorText("quote_not_found")).toBe(
      "Those words are not in the source. Select them in Sources instead.",
    );
  });

  it("treats a code it has no words for as a failure to save", () => {
    expect(errorText("unknown")).toBe("That did not save. Check your connection and try again.");
    expect(errorText("network")).toBe("That did not save. Check your connection and try again.");
    expect(errorText("something_new")).toBe("That did not save. Check your connection and try again.");
  });
});

describe("unwrapping a tool result", () => {
  it("hands back structuredContent", () => {
    expect(unwrapToolResult({ structuredContent: { version: 3 }, content: [] })).toEqual({
      version: 3,
    });
  });

  it("rejects an error result with the code and the server's own text", () => {
    const text = "Error executing tool board_edit: version_conflict: expected 1, current 2";
    let caught: unknown;
    try {
      unwrapToolResult({ isError: true, content: [{ type: "text", text }] });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(BridgeError);
    expect((caught as BridgeError).code).toBe("version_conflict");
    expect((caught as BridgeError).message).toBe(text);
  });

  it("rejects a result with no structuredContent", () => {
    expect(() => unwrapToolResult({ content: [{ type: "text", text: "hello" }] })).toThrow(
      BridgeError,
    );
  });
});

describe("the words for the history tools' errors", () => {
  it("has a sentence for each, not the save failure", () => {
    expect(errorText("already_current")).toBe("That is already the current version.");
    expect(errorText("unknown_checkpoint")).toBe("That version is not in the history any more.");
    expect(errorText("label_too_long")).toBe("A name can be up to 40 characters.");
  });
});
