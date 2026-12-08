import { describe, expect, it } from "vitest";
import { bridgeKind } from "./index";
import { parseDevParams } from "./dev";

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
    });
  });

  it("reads the theme and the display mode", () => {
    expect(parseDevParams("?session=abc&theme=dark&display=fullscreen")).toEqual({
      session: "abc",
      theme: "dark",
      display: "fullscreen",
    });
  });

  it("ignores values it does not know", () => {
    expect(parseDevParams("?session=abc&theme=neon&display=wide")).toEqual({
      session: "abc",
      theme: "light",
      display: "inline",
    });
  });
});
