import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { fileURLToPath, pathToFileURL } from "url";

// sass 1.51 declares its types outside package "exports", so tsc cannot see them.
// @ts-ignore
import { compileString } from "sass";

const coarseRules = (file: string) => {
  const style = document.createElement("style");
  const path = resolve(__dirname, "../components", file);
  const sourceUrl = pathToFileURL(path);
  style.textContent = compileString(readFileSync(path, "utf8"), {
    // Load relative Sass modules through Node's file URLs in jsdom on Windows.
    importers: [
      {
        canonicalize(specifier: string): URL | null {
          if (!specifier.startsWith(".")) {
            return null;
          }
          const moduleUrl = new URL(`${specifier}.scss`, sourceUrl.href);
          return existsSync(fileURLToPath(moduleUrl.href)) ? moduleUrl : null;
        },
        load(moduleUrl: URL) {
          return {
            contents: readFileSync(fileURLToPath(moduleUrl.href), "utf8"),
            syntax: "scss",
          };
        },
      },
    ],
  }).css;
  document.head.append(style);
  try {
    return Array.from(style.sheet!.cssRules).flatMap((rule) =>
      rule instanceof CSSMediaRule && rule.conditionText === "(pointer: coarse)"
        ? Array.from(rule.cssRules).filter(
            (child): child is CSSStyleRule => child instanceof CSSStyleRule,
          )
        : [],
    );
  } finally {
    style.remove();
  }
};

const declaration = (
  rules: CSSStyleRule[],
  selector: string,
  property: string,
) =>
  rules
    .filter((rule) =>
      rule.selectorText.split(",").some((part) => part.trim() === selector),
    )
    .map((rule) => rule.style.getPropertyValue(property))
    .filter(Boolean)
    .pop();

it.each([
  ["LayerUI.scss", ".excalidraw .App-toolbar-container .ToolIcon"],
  ["LayerUI.scss", ".excalidraw .main-menu-trigger"],
  [
    "LayerUI.scss",
    ".excalidraw .App-toolbar-container .App-toolbar__extra-tools-trigger",
  ],
  ["MobileToolbar.scss", ".excalidraw .mobile-toolbar .ToolIcon"],
  ["MobileToolbar.scss", ".excalidraw .mobile-toolbar-undo .ToolIcon"],
  [
    "MobileToolbar.scss",
    ".excalidraw .mobile-toolbar .App-toolbar__extra-tools-trigger--mobile",
  ],
  ["Actions.scss", ".excalidraw .compact-shape-actions .compact-action-button"],
  ["Actions.scss", ".excalidraw .compact-shape-actions .ToolIcon"],
  ["Actions.scss", ".excalidraw .zoom-button"],
  ["Actions.scss", ".excalidraw .undo-redo-buttons button"],
  [
    "dropdownMenu/DropdownMenu.scss",
    ".excalidraw .dropdown-menu-container .dropdown-menu-item",
  ],
  [
    "dropdownMenu/DropdownMenu.scss",
    ".excalidraw .dropdown-menu-container .dropdown-menu-item-bare",
  ],
  [
    "dropdownMenu/DropdownMenu.scss",
    ".excalidraw .dropdown-menu-container .dropdown-menu-item-bare .RadioGroup__choice",
  ],
  ["ContextMenu.scss", ".excalidraw .context-menu-item"],
  ["ToolPopover.scss", ".excalidraw .tool-popover-content .ToolIcon"],
  ["ColorPicker/ColorPicker.scss", ".excalidraw .color-picker__button"],
  ["ColorPicker/ColorPicker.scss", ".excalidraw .color-picker-swatch"],
  [
    "MobileSettingsRow.scss",
    ".excalidraw .mobile-settings-row__content .compact-action-item .compact-action-button",
  ],
  ["MobileSettingsRow.scss", ".excalidraw .mobile-settings-row__variant"],
])("sets both touch dimensions in %s for %s", (file, selector) => {
  const rules = coarseRules(file);
  expect(declaration(rules, selector, "min-width")).toBe("44px");
  expect(declaration(rules, selector, "min-height")).toBe("44px");
});

it("gives the native stroke-width thumb 44px in both engines", () => {
  const rules = coarseRules("StrokeWidthRange.scss");
  for (const thumb of ["::-webkit-slider-thumb", "::-moz-range-thumb"]) {
    const selector = `.excalidraw .stroke-width-range__input${thumb}`;
    expect(declaration(rules, selector, "width")).toBe(
      "var(--slider-thumb-size)",
    );
    expect(declaration(rules, selector, "height")).toBe(
      "var(--slider-thumb-size)",
    );
  }
  expect(
    declaration(
      rules,
      ".excalidraw .stroke-width-range__slider",
      "--slider-thumb-size",
    ),
  ).toBe("44px");
  expect(
    declaration(rules, ".excalidraw .stroke-width-range__input", "height"),
  ).toBe("44px");
});

it("reserves space for coarse toolbar and swatch targets", () => {
  expect(
    declaration(
      coarseRules("LayerUI.scss"),
      ".excalidraw .App-toolbar > .Stack_horizontal",
      "flex-wrap",
    ),
  ).toBe("wrap");
  const colors = coarseRules("ColorPicker/ColorPicker.scss");
  expect(
    declaration(
      colors,
      ".excalidraw .color-picker-content--default",
      "grid-template-columns",
    ),
  ).toBe("repeat(5, 44px)");
  expect(
    declaration(colors, ".excalidraw .color-picker__top-picks", "flex-wrap"),
  ).toBe("wrap");
});
