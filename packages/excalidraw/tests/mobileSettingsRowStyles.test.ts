import { readFileSync } from "fs";
import { resolve } from "path";

// sass 1.51 declares its types outside package "exports", so tsc cannot see them.
// @ts-ignore
import { compileString } from "sass";

const compiled = (): string =>
  compileString(
    readFileSync(
      resolve(__dirname, "../components/MobileSettingsRow.scss"),
      "utf8",
    ),
  ).css as string;

// rules of the compiled css as [selector, body]
const rules = (css: string): [string, string][] =>
  Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g)).map(
    (m) => [m[1].trim(), m[2]] as [string, string],
  );

describe("MobileSettingsRow styles", () => {
  it("lets a collapsed shapes row give its height back (a group opened over the phone row)", () => {
    const shapesCaps = rules(compiled()).filter(
      ([selector, body]) =>
        selector.includes(".mobile-settings-row--shapes") &&
        /(^|;|\s)max-height\s*:/.test(body),
    );
    expect(shapesCaps.length).toBeGreaterThan(0);
    for (const [selector] of shapesCaps) {
      // a taller cap for the shapes row must not outrank the collapsed state
      expect(selector).toContain(":not(.mobile-settings-row--collapsed)");
    }
  });
});
