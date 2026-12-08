import { describe, expect, it } from "vitest";
import { bridgeKind } from "./index";
import { createDevBridge, parseDevParams, readViewState, type ViewStorage } from "./dev";

describe("which bridge", () => {
  it("is the dev bridge only when the page URL carries a session", () => {
    expect(bridgeKind("?session=abc123")).toBe("dev");
    expect(bridgeKind("?theme=dark&session=abc123")).toBe("dev");
    expect(bridgeKind("")).toBe("mcpApps");
    expect(bridgeKind("?theme=dark")).toBe("mcpApps");
    expect(bridgeKind("?session=")).toBe("mcpApps");
  });
});

describe("dev page parameters", () => {
  it("defaults to light and inline", () => {
    expect(parseDevParams("?session=abc")).toEqual({
      session: "abc",
      theme: "light",
      display: "inline",
      mode: null,
    });
  });

  it("reads the theme and the display mode", () => {
    expect(parseDevParams("?session=abc&theme=dark&display=fullscreen")).toEqual({
      session: "abc",
      theme: "dark",
      display: "fullscreen",
      mode: null,
    });
  });

  it("ignores values it does not know", () => {
    expect(parseDevParams("?session=abc&theme=neon&display=wide&mode=cloud")).toEqual({
      session: "abc",
      theme: "light",
      display: "inline",
      mode: null,
    });
  });

  it("reads the mode that stands in for the argument of open_writing_graph", () => {
    expect(parseDevParams("?session=abc&mode=map").mode).toBe("map");
    expect(parseDevParams("?session=abc&mode=document").mode).toBe("document");
    expect(parseDevParams("?session=abc&mode=board").mode).toBe("board");
  });
});

function memory(): ViewStorage & { text: Map<string, string> } {
  const text = new Map<string, string>();
  return { text, getItem: (k) => text.get(k) ?? null, setItem: (k, v) => void text.set(k, v) };
}

describe("the view state the dev page keeps", () => {
  it("is null before anything was saved", () => {
    expect(createDevBridge("?session=abc", memory()).loadViewState()).toBeNull();
  });

  it("comes back as it was saved, for the same session only", () => {
    const store = memory();
    const saved = { mode: "map" as const, mapPositions: { pt_1: { x: 10, y: 20 } } };
    createDevBridge("?session=abc", store).saveViewState(saved);
    expect(createDevBridge("?session=abc", store).loadViewState()).toEqual(saved);
    expect(createDevBridge("?session=other", store).loadViewState()).toBeNull();
  });

  it("forgets quietly when there is no storage or it throws", () => {
    const none = createDevBridge("?session=abc", null);
    none.saveViewState({ mode: "board", mapPositions: {} });
    expect(none.loadViewState()).toBeNull();
    const broken: ViewStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    const bridge = createDevBridge("?session=abc", broken);
    expect(() => bridge.saveViewState({ mode: "board", mapPositions: {} })).not.toThrow();
    expect(bridge.loadViewState()).toBeNull();
  });

  it("trusts a saved state only when it has the shape of one", () => {
    expect(readViewState("not json")).toBeNull();
    expect(readViewState('{"mode":"cloud","mapPositions":{}}')).toBeNull();
    expect(readViewState('{"mode":"map"}')).toBeNull();
    expect(readViewState('{"mode":"map","mapPositions":{"a":{"x":1,"y":2},"b":{"x":"1"},"c":null}}')).toEqual({
      mode: "map",
      mapPositions: { a: { x: 1, y: 2 } },
    });
  });
});
