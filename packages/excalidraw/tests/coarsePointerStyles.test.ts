import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { fileURLToPath, pathToFileURL } from "url";

// sass 1.51 declares its types outside package "exports", so tsc cannot see them.
// @ts-ignore
import { compileString } from "sass";

const compileComponentScss = (file: string): string => {
  const path = resolve(__dirname, "../components", file);
  const sourceUrl = pathToFileURL(path);
  return compileString(readFileSync(path, "utf8"), {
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
};

const coarseRules = (file: string) => {
  const style = document.createElement("style");
  style.textContent = compileComponentScss(file);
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
  ["ToolbarGroup.scss", ".excalidraw .toolbar-group-flyout .ToolIcon"],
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

it("keeps compact toolbar handle, collapse, and collapsed trigger touch targets >= 44px", () => {
  const mobile = coarseRules("MobileToolbar.scss");
  expect(
    declaration(
      mobile,
      ".excalidraw .mobile-toolbar .mobile-toolbar__slot--start",
      "min-height",
    ),
  ).toBe("44px");
  expect(
    declaration(
      mobile,
      ".excalidraw .mobile-toolbar .mobile-toolbar__slot--end",
      "min-width",
    ),
  ).toBe("44px");
  expect(
    declaration(
      mobile,
      ".excalidraw .mobile-toolbar .mobile-toolbar__slot--end",
      "min-height",
    ),
  ).toBe("44px");
  expect(
    declaration(
      mobile,
      ".excalidraw .mobile-toolbar--vertical .mobile-toolbar__slot--start",
      "min-width",
    ),
  ).toBe("44px");
  expect(
    declaration(
      mobile,
      ".excalidraw .toolbar-collapsed-trigger > *",
      "min-width",
    ),
  ).toBe("44px");
  expect(
    declaration(
      mobile,
      ".excalidraw .toolbar-collapsed-trigger > *",
      "min-height",
    ),
  ).toBe("44px");

  const desktop = coarseRules("Toolbar.scss");
  expect(
    declaration(desktop, ".excalidraw .App-toolbar__slot--start", "min-height"),
  ).toBe("44px");
  expect(
    declaration(desktop, ".excalidraw .App-toolbar__slot--end", "min-width"),
  ).toBe("44px");
  expect(
    declaration(desktop, ".excalidraw .App-toolbar__slot--end", "min-height"),
  ).toBe("44px");
});

/** Declarations of the top-level rules whose selector list contains `selector`. */
const topLevelDeclarations = (file: string, selector: string) => {
  const css = compileComponentScss(file).replace(
    /@media[^{]*\{(?:[^{}]*\{[^}]*\})*\s*\}/g,
    "",
  );
  const declarations: Record<string, string> = {};
  for (const match of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const selectors = match[1].split(",").map((part) => part.trim());
    if (!selectors.includes(selector)) {
      continue;
    }
    for (const line of match[2].split(";")) {
      const index = line.indexOf(":");
      if (index > 0) {
        declarations[line.slice(0, index).trim()] = line
          .slice(index + 1)
          .trim();
      }
    }
  }
  return declarations;
};

it("sizes phone shape cells to their labels so no label leaves its cell", () => {
  const cell = topLevelDeclarations(
    "MobileSettingsRow.scss",
    ".excalidraw .mobile-settings-row__shape",
  );
  // the cell is as wide as its longest word (or the 44px button), never a
  // fixed width a long Russian name can spill out of
  expect(cell.width).toBe("min-content");
  expect(cell.flex).toBe("0 0 auto");
  const label = topLevelDeclarations(
    "MobileSettingsRow.scss",
    ".excalidraw .mobile-settings-row__shape-label",
  );
  // words are never broken mid-word, they wrap at spaces
  expect(label["overflow-wrap"]).toBe("normal");
  expect(label["word-break"]).toBe("normal");
});

it("lets taps through the empty side band around a docked desktop/tablet toolbar", () => {
  const band = topLevelDeclarations(
    "Toolbar.scss",
    ".excalidraw .shapes-section.shapes-section--vertical",
  );
  expect(band["pointer-events"]).toBe("none");
  const island = topLevelDeclarations(
    "Toolbar.scss",
    ".excalidraw .shapes-section.shapes-section--vertical > div",
  );
  expect(island["pointer-events"]).toBe("var(--ui-pointerEvents)");
});

// review S3 (0.30.23): with a mouse the host's drag handle keeps its own size
// (36 px in SdamEx, as in 0.30.22); the 24 px grip is for touch only
it("sizes the desktop/tablet drag handle slot only on a coarse pointer", () => {
  for (const selector of [
    ".excalidraw .App-toolbar__slot--start",
    ".excalidraw .App-toolbar__slot--start > *",
    ".excalidraw .App-toolbar--vertical .App-toolbar__slot--start",
    ".excalidraw .App-toolbar--vertical .App-toolbar__slot--start > *",
  ]) {
    const sizes = topLevelDeclarations("Toolbar.scss", selector);
    for (const property of ["width", "min-width", "height", "min-height"]) {
      expect({ selector, property, value: sizes[property] }).toEqual({
        selector,
        property,
        value: undefined,
      });
    }
  }

  const coarse = coarseRules("Toolbar.scss");
  expect(
    declaration(coarse, ".excalidraw .App-toolbar__slot--start > *", "width"),
  ).toBe("24px");
  expect(
    declaration(
      coarse,
      ".excalidraw .App-toolbar--vertical .App-toolbar__slot--start > *",
      "height",
    ),
  ).toBe("24px");
});

// review M1: in a horizontal phone row, the extra button is a direct flex item
// (two display: contents wrappers) and must flex like the other cells instead
// of stretching to width: 100%
it("keeps the phone horizontal extra trigger sized as a 40-44px flex cell", () => {
  const mobile = coarseRules("MobileToolbar.scss");
  const selector =
    ".excalidraw .mobile-toolbar:not(.mobile-toolbar--vertical) .mobile-toolbar__place .App-toolbar__extra-tools-trigger--mobile";
  expect(declaration(mobile, selector, "flex")).toBe("0 1 44px");
  expect(declaration(mobile, selector, "min-width")).toBe("40px");
  expect(declaration(mobile, selector, "width")).toBeUndefined();
});
