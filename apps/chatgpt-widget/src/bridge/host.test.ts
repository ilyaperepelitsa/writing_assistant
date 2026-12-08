import { describe, expect, it, vi } from "vitest";
import { chooseBridge } from "./index";
import { createMcpAppsBridge, hostChange, type HostApp } from "./mcpApps";
import { withOpenAiExtras, type OpenAiHost } from "./openaiExtras";

// S18: what the board needs from a real host. The MCP Apps `App` and `window.openai` are replaced by
// small stand-ins, so this runs in plain node; the reference host and ChatGPT are the checks that they
// behave as the stand-ins do (4.9 rungs 4 and 5).

type Handler = (params: unknown) => void;

function fakeApp(over: Record<string, unknown> = {}) {
  const handlers: Record<string, Handler> = {};
  const raw = {
    connect: vi.fn(async () => {}),
    getHostContext: vi.fn(() => ({
      theme: "dark",
      displayMode: "inline",
      availableDisplayModes: ["inline", "fullscreen"],
      locale: "fr",
    })),
    getHostCapabilities: vi.fn(() => ({ updateModelContext: { text: {} }, message: { text: {} } })),
    addEventListener: vi.fn((event: string, handler: Handler) => {
      handlers[event] = handler;
    }),
    requestDisplayMode: vi.fn(async ({ mode }: { mode: string }) => ({ mode })),
    callServerTool: vi.fn(),
    updateModelContext: vi.fn(async () => ({})),
    sendMessage: vi.fn(async () => ({})),
    onteardown: undefined as unknown,
    ...over,
  };
  return { app: raw as unknown as HostApp, raw, handlers };
}

describe("which bridge", () => {
  it("is dev with a session parameter and mcpApps without, whatever window.openai is", async () => {
    const openai: OpenAiHost = { widgetState: null, setWidgetState: vi.fn() };
    expect((await chooseBridge("?session=abc", openai)).kind).toBe("dev");
    expect((await chooseBridge("", openai)).kind).toBe("mcpApps");
    expect((await chooseBridge("?theme=dark", undefined)).kind).toBe("mcpApps");
  });

  it("keeps the dev page's own view state: window.openai is not consulted there", async () => {
    const setWidgetState = vi.fn();
    const dev = await chooseBridge("?session=abc", { widgetState: null, setWidgetState });
    dev.saveViewState({ mode: "map", mapPositions: {} });
    expect(setWidgetState).not.toHaveBeenCalled();
  });
});

describe("the host's context", () => {
  it("turns what the host says into the facts the board keeps", () => {
    expect(hostChange({ theme: "dark" })).toEqual({ theme: "dark" });
    expect(hostChange({ theme: "light", displayMode: "fullscreen" })).toEqual({
      theme: "light",
      displayMode: "fullscreen",
    });
    expect(hostChange({ availableDisplayModes: ["inline", "pip", "mystery" as never], locale: "de" })).toEqual({
      availableModes: ["inline", "pip", "inline"],
      locale: "de",
    });
    expect(hostChange({})).toEqual({});
  });

  it("starts from the context the host gave at the handshake", async () => {
    const { app, raw } = fakeApp();
    const host = await createMcpAppsBridge(app).ready();
    expect(raw.connect).toHaveBeenCalledOnce();
    expect(host).toEqual({
      theme: "dark",
      displayMode: "inline",
      availableModes: ["inline", "fullscreen"],
      locale: "fr",
    });
  });

  it("passes a theme change on, and a missing context leaves the board's defaults", async () => {
    const { app, handlers } = fakeApp({ getHostContext: vi.fn(() => undefined) });
    const bridge = createMcpAppsBridge(app);
    const seen: unknown[] = [];
    bridge.onHostChange((change) => seen.push(change));
    expect(await bridge.ready()).toEqual({
      theme: "light",
      displayMode: "inline",
      availableModes: ["inline"],
      locale: "en",
    });
    handlers.hostcontextchanged({ theme: "dark" });
    expect(seen).toEqual([{ theme: "dark" }]);
  });
});

describe("what a host may or may not do", () => {
  it("tells the model in a model-context update", async () => {
    const { app, raw } = fakeApp();
    expect(await createMcpAppsBridge(app).tellModel("The writer edited the graph.")).toBe("sent");
    expect(raw.updateModelContext).toHaveBeenCalledWith({
      content: [{ type: "text", text: "The writer edited the graph." }],
    });
  });

  it("resolves 'unsupported' and does not throw when the host cannot take a model-context update", async () => {
    const none = fakeApp({ getHostCapabilities: vi.fn(() => ({})) });
    expect(await createMcpAppsBridge(none.app).tellModel("x")).toBe("unsupported");
    expect(none.raw.updateModelContext).not.toHaveBeenCalled();

    const unknown = fakeApp({ getHostCapabilities: vi.fn(() => undefined) });
    expect(await createMcpAppsBridge(unknown.app).tellModel("x")).toBe("unsupported");

    const refusing = fakeApp({
      updateModelContext: vi.fn(async () => {
        throw new Error("Method not found");
      }),
    });
    expect(await createMcpAppsBridge(refusing.app).tellModel("x")).toBe("unsupported");
  });

  it("says something to the conversation as the user", async () => {
    const { app, raw } = fakeApp();
    expect(await createMcpAppsBridge(app).say("Find support for the point.")).toBe("sent");
    expect(raw.sendMessage).toHaveBeenCalledWith({
      role: "user",
      content: [{ type: "text", text: "Find support for the point." }],
    });
  });

  it("resolves 'unsupported' and does not throw when the host will not post the message", async () => {
    const none = fakeApp({ getHostCapabilities: vi.fn(() => ({ updateModelContext: {} })) });
    expect(await createMcpAppsBridge(none.app).say("x")).toBe("unsupported");
    expect(none.raw.sendMessage).not.toHaveBeenCalled();

    const declined = fakeApp({ sendMessage: vi.fn(async () => ({ isError: true })) });
    expect(await createMcpAppsBridge(declined.app).say("x")).toBe("unsupported");

    const failing = fakeApp({
      sendMessage: vi.fn(async () => {
        throw new Error("closed");
      }),
    });
    expect(await createMcpAppsBridge(failing.app).say("x")).toBe("unsupported");
  });

  it("runs the board's last words when the host tears the frame down", async () => {
    const { app, raw } = fakeApp();
    const bridge = createMcpAppsBridge(app);
    const kept = vi.fn();
    bridge.onTeardown(kept);
    const handler = raw.onteardown as (params: object, extra: object) => Promise<object>;
    expect(typeof handler).toBe("function");
    expect(await handler({}, {})).toEqual({});
    expect(kept).toHaveBeenCalledOnce();
  });

  it("still answers the teardown when the board's last words fail", async () => {
    const { app, raw } = fakeApp();
    const bridge = createMcpAppsBridge(app);
    bridge.onTeardown(() => {
      throw new Error("storage is gone");
    });
    const handler = raw.onteardown as (params: object, extra: object) => Promise<object>;
    expect(await handler({}, {})).toEqual({});
  });
});

describe("the widget state ChatGPT keeps (openaiExtras)", () => {
  const view = { mode: "map" as const, mapPositions: { A1: { x: 10, y: 20 } } };

  function host(widgetState: unknown) {
    const openai = { widgetState, setWidgetState: vi.fn() } as OpenAiHost & { setWidgetState: ReturnType<typeof vi.fn> };
    return openai;
  }

  it("is layered on only when window.openai can keep a state", async () => {
    const withState = await chooseBridge("", host(null));
    withState.saveViewState(view);
    expect(withState.kind).toBe("mcpApps");
    const bare = await chooseBridge("", { widgetState: null });
    bare.saveViewState(view);
    expect(bare.loadViewState()).toEqual(view); // the frame's own memory, not ChatGPT's
  });

  it("gives back the view state it was given, from the widget state", () => {
    const openai = host({ writingAssistantView: view });
    const bridge = withOpenAiExtras(createMcpAppsBridge(fakeApp().app), openai);
    expect(bridge.loadViewState()).toEqual(view);
  });

  it("ignores a widget state that is not ours, or damaged", () => {
    for (const state of [null, "text", 7, {}, { writingAssistantView: "map" }, { writingAssistantView: { mode: "cloud" } }]) {
      const bridge = withOpenAiExtras(createMcpAppsBridge(fakeApp().app), host(state));
      expect(bridge.loadViewState()).toBeNull();
    }
  });

  it("saves the view state beside whatever else the widget state holds", () => {
    const openai = host({ modelContent: "kept", writingAssistantView: null });
    withOpenAiExtras(createMcpAppsBridge(fakeApp().app), openai).saveViewState(view);
    expect(openai.setWidgetState).toHaveBeenCalledOnce();
    expect(openai.setWidgetState).toHaveBeenCalledWith({ modelContent: "kept", writingAssistantView: view });
  });

  it("saves into an empty or foreign widget state without dropping the view", () => {
    for (const state of [null, undefined, "text"]) {
      const openai = host(state);
      withOpenAiExtras(createMcpAppsBridge(fakeApp().app), openai).saveViewState(view);
      expect(openai.setWidgetState).toHaveBeenCalledWith({ writingAssistantView: view });
    }
  });

  it("forgets quietly when the host refuses the state", () => {
    const openai = host(null);
    openai.setWidgetState.mockImplementation(() => {
      throw new Error("quota");
    });
    const bridge = withOpenAiExtras(createMcpAppsBridge(fakeApp().app), openai);
    expect(() => bridge.saveViewState(view)).not.toThrow();
    expect(bridge.loadViewState()).toEqual(view); // what it was just told stays in the frame
  });

  it("changes nothing else about the bridge", async () => {
    const { app, raw } = fakeApp();
    const inner = createMcpAppsBridge(app);
    const bridge = withOpenAiExtras(inner, host(null));
    expect(bridge.kind).toBe("mcpApps");
    expect(await bridge.tellModel("x")).toBe("sent");
    expect(raw.updateModelContext).toHaveBeenCalledOnce();
  });
});
