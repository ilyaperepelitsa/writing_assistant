import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// A host theme change is `data-theme` on the root (main.tsx); this is what that attribute swaps. The dark
// block has to speak for every colour the light one does, or a dark host would draw some of the board in
// light colours (the reverse fault, a name only in the dark block, would leave light with nothing).
const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");

function names(block: string): string[] {
  return [...block.matchAll(/(--wg-[a-z0-9-]+)\s*:/g)].map((m) => m[1]).sort();
}

describe("the colour tokens", () => {
  const light = /^:root\s*{([^}]*)}/m.exec(css)?.[1] ?? "";
  const dark = /:root\[data-theme="dark"\]\s*{([^}]*)}/.exec(css)?.[1] ?? "";

  it("have a light set and a dark set", () => {
    expect(names(light).length).toBeGreaterThan(15);
    expect(names(dark).length).toBeGreaterThan(15);
  });

  it("name the same colours in both, so a theme change swaps all of them", () => {
    expect(names(dark)).toEqual(names(light));
  });

  it("tell the browser which scheme each set is", () => {
    expect(light).toContain("color-scheme: light");
    expect(dark).toContain("color-scheme: dark");
  });
});
