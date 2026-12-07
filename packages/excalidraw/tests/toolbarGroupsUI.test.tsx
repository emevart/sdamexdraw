import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { fileURLToPath, pathToFileURL } from "url";

import React from "react";
import { act, fireEvent } from "@testing-library/react";
// sass 1.51 declares its types outside package "exports", so tsc cannot see them.
// @ts-ignore
import { compileString } from "sass";

import { Excalidraw } from "../index";

import { render, unmountComponent } from "./test-utils";

import type { ToolbarConfig, ToolbarToolId } from "../types";

const compileComponentScss = (file: string): string => {
  const path = resolve(__dirname, "../components", file);
  const sourceUrl = pathToFileURL(path);
  return compileString(readFileSync(path, "utf8"), {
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

const normalizeSelector = (selector: string) =>
  selector.replace(/"/g, "").trim();

const topLevelDeclarations = (file: string, selector: string) => {
  const target = normalizeSelector(selector);
  const css = compileComponentScss(file).replace(
    /@media[^{]*\{(?:[^{}]*\{[^}]*\})*\s*\}/g,
    "",
  );
  const declarations: Record<string, string> = {};
  for (const match of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const selectors = match[1].split(",").map(normalizeSelector);
    if (!selectors.includes(target)) {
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

const { h } = window;

// the key of components/toolbarGroups.ts, spelled out: the stored format is
// a contract with the devices that already keep it
const TOOLBAR_GROUP_MEMORY_KEY = "excalidraw-toolbar-groups";

const TABLET_TOOLS: ToolbarToolId[] = [
  "hand",
  "selection",
  "freedraw",
  "eraser",
  "shapes",
  "linear",
  "text",
  "formula",
  "insert",
  "extra",
];

const byTestId = (testId: string) =>
  document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

const flyout = (group: string) => byTestId(`toolbar-group-${group}`);

const click = (testId: string) => {
  const element = byTestId(testId);
  expect(element).not.toBeNull();
  act(() => {
    fireEvent.click(element!);
  });
};

type Rect = { left: number; top: number; width: number; height: number };

const stubRect = (element: Element, rect: Rect) => {
  (element as HTMLElement).getBoundingClientRect = () =>
    ({
      left: rect.left,
      top: rect.top,
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      toJSON: () => ({}),
    } as DOMRect);
};

/** ResizeObserver stub: tracks observed elements and disconnection. */
const mockResizeObserver = () => {
  const entries: {
    cb: ResizeObserverCallback;
    targets: Set<Element>;
    disconnected: boolean;
  }[] = [];
  const OriginalResizeObserver = globalThis.ResizeObserver;
  class MockResizeObserver {
    private entry: typeof entries[number];
    constructor(cb: ResizeObserverCallback) {
      this.entry = { cb, targets: new Set(), disconnected: false };
      entries.push(this.entry);
    }
    observe(target: Element) {
      this.entry.targets.add(target);
    }
    unobserve(target: Element) {
      this.entry.targets.delete(target);
    }
    disconnect() {
      this.entry.disconnected = true;
      this.entry.targets.clear();
    }
  }
  globalThis.ResizeObserver =
    MockResizeObserver as unknown as typeof ResizeObserver;
  return {
    fire: async (target?: Element) => {
      await act(async () => {
        for (const entry of entries) {
          if (entry.disconnected) {
            continue;
          }
          if (target && !entry.targets.has(target)) {
            continue;
          }
          entry.cb([], {} as ResizeObserver);
        }
      });
    },
    isObserving: (target: Element) =>
      entries.some((entry) => !entry.disconnected && entry.targets.has(target)),
    restore: () => {
      globalThis.ResizeObserver = OriginalResizeObserver;
    },
  };
};

const renderTablet = (config: Partial<ToolbarConfig> = {}) =>
  render(
    <Excalidraw
      renderToolbarInsert={() => (
        <button type="button" data-testid="host-insert">
          +
        </button>
      )}
      renderToolbarExtra={() => (
        <button type="button" data-testid="host-formula">
          f
        </button>
      )}
      toolbarConfig={{ edge: "left", tools: TABLET_TOOLS, ...config }}
    />,
  );

const renderPhone = async (
  config: Partial<ToolbarConfig> = {},
  initialData?: React.ComponentProps<typeof Excalidraw>["initialData"],
) => {
  const result = await render(
    <Excalidraw
      initialData={initialData}
      UIOptions={{ getFormFactor: () => "phone" }}
      renderToolbarInsert={() => (
        <button type="button" data-testid="host-insert">
          +
        </button>
      )}
      toolbarConfig={{
        edge: "bottom",
        tools: [
          "hand",
          "selection",
          "freedraw",
          "eraser",
          "shapes",
          "linear",
          "text",
          "insert",
          "extra",
        ],
        ...config,
      }}
    />,
  );
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });
  return result;
};

beforeEach(() => {
  unmountComponent();
  localStorage.clear();
});

describe("toolbar v2: eight places (tablet)", () => {
  it("shows the eight places in the row; lock, hand and line are not there", async () => {
    await renderTablet({ tools: ["lock", ...TABLET_TOOLS] });
    const row = document.querySelector(".App-toolbar")!;
    const places = Array.from(
      row.querySelectorAll<HTMLElement>("[data-toolbar-place]"),
    ).map((element) => element.getAttribute("data-toolbar-place"));
    expect(places).toEqual([
      "selection",
      "freedraw",
      "eraser",
      "shapes",
      "text",
      "formula",
      "insert",
      "extra",
    ]);
    expect(row.querySelector('[data-testid="toolbar-lock"]')).toBeNull();
    expect(row.querySelector('[data-testid="toolbar-hand"]')).toBeNull();
    expect(row.querySelector('[data-testid="toolbar-linear"]')).toBeNull();
    expect(row.querySelector('[data-testid="host-insert"]')).not.toBeNull();
    expect(row.querySelector('[data-testid="host-formula"]')).not.toBeNull();
  });

  it("puts laser, frame, lasso, tool lock and panel settings into More", async () => {
    const onOpenPanelSettings = vi.fn();
    await renderTablet({
      tools: ["lock", ...TABLET_TOOLS],
      onOpenPanelSettings,
    });
    click("toolbar-extra");
    for (const testId of [
      "toolbar-laser",
      "toolbar-frame",
      "toolbar-lasso",
      "toolbar-lock",
      "toolbar-panel-settings",
    ]) {
      expect(byTestId(testId)).not.toBeNull();
    }
    click("toolbar-lock");
    expect(h.state.activeTool.locked).toBe(true);

    click("toolbar-extra");
    click("toolbar-panel-settings");
    expect(onOpenPanelSettings).toHaveBeenCalledTimes(1);
  });

  it("has no panel settings item when the host gives no handler", async () => {
    await renderTablet();
    click("toolbar-extra");
    expect(byTestId("toolbar-laser")).not.toBeNull();
    expect(byTestId("toolbar-panel-settings")).toBeNull();
    // tool lock is always in "More", even without "lock" in host tools
    expect(byTestId("toolbar-lock")).not.toBeNull();
  });

  it("renders valid ARIA on group triggers, more shapes button and lock item without Q shortcut", async () => {
    await renderTablet();
    const shapesTrigger = byTestId("toolbar-shapes")!;
    expect(shapesTrigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(shapesTrigger.getAttribute("aria-expanded")).toBe("false");

    click("toolbar-shapes");
    click("toolbar-shapes");
    expect(shapesTrigger.getAttribute("aria-expanded")).toBe("true");

    const moreShapes = byTestId("toolbar-more-shapes")!;
    expect(moreShapes.getAttribute("role")).toBe("menuitem");
    expect(moreShapes.getAttribute("aria-expanded")).toBe("false");
    click("toolbar-more-shapes");
    expect(moreShapes.getAttribute("aria-expanded")).toBe("true");

    click("toolbar-extra");
    const lockItem = byTestId("toolbar-lock")!;
    expect(lockItem.getAttribute("aria-checked")).toBeNull();
    expect(lockItem.querySelector(".dropdown-menu-item__shortcut")).toBeNull();
    expect(lockItem.classList.contains("dropdown-menu-item--selected")).toBe(
      false,
    );

    click("toolbar-lock");
    click("toolbar-extra");
    expect(
      byTestId("toolbar-lock")!.classList.contains(
        "dropdown-menu-item--selected",
      ),
    ).toBe(true);
  });
});

describe("toolbar v2: groups (tablet, left edge)", () => {
  it("tap takes the group's tool, a second tap opens a column to the canvas", async () => {
    await renderTablet();
    expect(h.state.activeTool.type).toBe("selection");

    click("toolbar-freedraw");
    expect(h.state.activeTool.type).toBe("freedraw");
    expect(flyout("freedraw")).toBeNull();

    click("toolbar-freedraw");
    const column = flyout("freedraw");
    expect(column).not.toBeNull();
    expect(column!.getAttribute("data-orientation")).toBe("column");
    expect(column!.getAttribute("data-side")).toBe("right");
    expect(column!.getAttribute("aria-orientation")).toBe("vertical");
    expect(byTestId("toolbar-freedraw")!.getAttribute("data-expanded")).toBe(
      "true",
    );

    // another item: selected, the group stays open
    click("toolbar-highlighter");
    expect(h.app.getIsHighlighterMode()).toBe(true);
    expect(h.state.activeTool.type).toBe("freedraw");
    expect(flyout("freedraw")).not.toBeNull();

    // the selected item again: closes
    click("toolbar-highlighter");
    expect(flyout("freedraw")).toBeNull();
  });

  it("remembers the last tool of a group on this device", async () => {
    await renderTablet();
    click("toolbar-freedraw");
    click("toolbar-freedraw");
    click("toolbar-highlighter");
    click("toolbar-eraser");
    expect(h.state.activeTool.type).toBe("eraser");

    click("toolbar-freedraw");
    expect(h.state.activeTool.type).toBe("freedraw");
    expect(h.app.getIsHighlighterMode()).toBe(true);

    const formFactor = h.app.editorInterface.formFactor;
    const stored = JSON.parse(localStorage.getItem(TOOLBAR_GROUP_MEMORY_KEY)!);
    expect(stored[formFactor]).toMatchObject({ freedraw: "highlighter" });
  });

  it("restores the remembered tool after a reload", async () => {
    const formFactor = "desktop";
    localStorage.setItem(
      TOOLBAR_GROUP_MEMORY_KEY,
      JSON.stringify({ [formFactor]: { shapes: "ellipse" } }),
    );
    await renderTablet();
    expect(h.app.editorInterface.formFactor).toBe(formFactor);
    click("toolbar-shapes");
    expect(h.state.activeTool.type).toBe("ellipse");
  });

  it("follows tools chosen by hotkey or by the host", async () => {
    await renderTablet();
    act(() => {
      h.app.setActiveTool({ type: "arrow" });
    });
    act(() => {
      h.app.setActiveTool({ type: "selection" });
    });
    click("toolbar-shapes");
    expect(h.state.activeTool.type).toBe("arrow");
  });

  it("closes on Escape and on a click outside", async () => {
    await renderTablet();
    click("toolbar-shapes");
    click("toolbar-shapes");
    expect(flyout("shapes")).not.toBeNull();
    act(() => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    expect(flyout("shapes")).toBeNull();

    click("toolbar-shapes");
    expect(flyout("shapes")).not.toBeNull();
    act(() => {
      fireEvent.pointerDown(document.querySelector("canvas.interactive")!);
    });
    expect(flyout("shapes")).toBeNull();
  });

  it("offers the other shapes inside the shapes group", async () => {
    await renderTablet();
    click("toolbar-shapes");
    click("toolbar-shapes");
    expect(byTestId("toolbar-rectangle")).not.toBeNull();
    expect(byTestId("toolbar-line")).not.toBeNull();
    expect(byTestId("toolbar-cone")).toBeNull();
    click("toolbar-more-shapes");
    click("toolbar-cone");
    expect(h.state.activeTool.type).toBe("cone");
  });

  it("titles the flat and the 3D part of the other shapes", async () => {
    await renderTablet();
    click("toolbar-shapes");
    click("toolbar-shapes");
    click("toolbar-more-shapes");
    const more = document.querySelector(".toolbar-group-flyout__more")!;
    // titles and shapes in reading order: the title stands before its part
    const sequence = Array.from(
      more.querySelectorAll(
        ".toolbar-group-flyout__more-title, [data-group-item]",
      ),
    ).map((node) =>
      node.classList.contains("toolbar-group-flyout__more-title")
        ? `# ${node.textContent}`
        : node.getAttribute("data-group-item"),
    );
    const flat = sequence.indexOf("# Flat");
    const solid = sequence.indexOf("# 3D");
    expect({ flat, solid }).toEqual({ flat: 0, solid: expect.any(Number) });
    expect(sequence.slice(flat + 1, solid)).toEqual([
      "triangle",
      "rightTriangle",
      "pentagon",
      "hexagon",
      "octagon",
      "trapezoid",
      "rightTrapezoid",
      "semicircle",
    ]);
    expect(sequence[solid + 1]).toBe("prism");
    expect(sequence).toContain("obliqueTriPrism");
  });

  it("opens with Enter, walks with arrows and gives focus back on Escape", async () => {
    await renderTablet();
    click("toolbar-freedraw");
    const trigger = byTestId("toolbar-freedraw")!;
    trigger.focus();

    act(() => {
      fireEvent.keyDown(trigger, { key: "Enter" });
    });
    expect(flyout("freedraw")).not.toBeNull();
    expect(document.activeElement).toBe(byTestId("toolbar-freedraw-option"));

    act(() => {
      fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    });
    expect(document.activeElement).toBe(byTestId("toolbar-highlighter"));

    act(() => {
      fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    });
    expect(flyout("freedraw")).toBeNull();
    expect(document.activeElement).toBe(trigger);

    // Space opens as well
    act(() => {
      fireEvent.keyDown(trigger, { key: " " });
    });
    expect(flyout("freedraw")).not.toBeNull();
  });

  it("opens a group on a long press", async () => {
    await renderTablet();
    const trigger = byTestId("toolbar-shapes")!;
    act(() => {
      fireEvent.pointerDown(trigger, { pointerType: "touch" });
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    expect(flyout("shapes")).not.toBeNull();
    expect(h.state.activeTool.type).toBe("rectangle");
    // the click that ends the long press does not close it again; a touch
    // browser sends pointerleave right after pointerup, before the click
    act(() => {
      fireEvent.pointerUp(trigger, { pointerType: "touch" });
      fireEvent.pointerLeave(trigger, { pointerType: "touch" });
      fireEvent.click(trigger);
    });
    expect(flyout("shapes")).not.toBeNull();
  });

  it("opens a row under a panel docked at the top", async () => {
    await renderTablet({ edge: "top" });
    click("toolbar-selection");
    const row = flyout("selection");
    expect(row).not.toBeNull();
    expect(row!.getAttribute("data-orientation")).toBe("row");
    expect(row!.getAttribute("data-side")).toBe("bottom");
    click("toolbar-hand");
    expect(h.state.activeTool.type).toBe("hand");
  });

  it("syncs Other shapes section with the active tool on every open", async () => {
    localStorage.setItem(
      TOOLBAR_GROUP_MEMORY_KEY,
      JSON.stringify({ desktop: { shapes: "cone" } }),
    );
    await renderTablet();
    // activate remembered preset ("cone"), then open via Enter
    click("toolbar-shapes");
    expect(h.state.activeTool.type).toBe("cone");

    const trigger = byTestId("toolbar-shapes")!;
    trigger.focus();
    act(() => {
      fireEvent.keyDown(trigger, { key: "Enter" });
    });
    expect(byTestId("toolbar-more-shapes")!.getAttribute("aria-expanded")).toBe(
      "true",
    );
    expect(byTestId("toolbar-cone")).not.toBeNull();
    expect(document.activeElement).toBe(byTestId("toolbar-cone"));

    // switch back to a main shape, close and reopen: Other shapes collapses
    act(() => {
      h.app.setActiveTool({ type: "rectangle" });
    });
    act(() => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    expect(flyout("shapes")).toBeNull();

    click("toolbar-shapes");
    expect(flyout("shapes")).not.toBeNull();
    expect(byTestId("toolbar-more-shapes")!.getAttribute("aria-expanded")).toBe(
      "false",
    );
    expect(byTestId("toolbar-cone")).toBeNull();
  });

  it("ignores right-click hold and clears holdFired on pointer leave", async () => {
    await renderTablet();
    const trigger = byTestId("toolbar-shapes")!;

    act(() => {
      fireEvent.pointerDown(trigger, { pointerType: "mouse", button: 2 });
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    expect(flyout("shapes")).toBeNull();

    // primary long press followed by pointerLeave (no click) resets holdFired
    act(() => {
      fireEvent.pointerDown(trigger, { pointerType: "mouse", button: 0 });
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    expect(flyout("shapes")).not.toBeNull();
    act(() => {
      fireEvent.pointerLeave(trigger, { pointerType: "mouse" });
    });
    act(() => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    expect(flyout("shapes")).toBeNull();

    // next regular tap opens the active group on the first click (not swallowed)
    click("toolbar-shapes");
    expect(flyout("shapes")).not.toBeNull();
  });

  it("does not click or open groups when using queryByToolName / queryAllByToolName", async () => {
    const { queryByToolName, queryAllByToolName } = await renderTablet();
    expect(queryByToolName("rectangle")).toBeNull();
    expect(queryAllByToolName("rectangle")).toEqual([]);
    expect(flyout("shapes")).toBeNull();
  });
});

describe("toolbar v2: second level at the panel (tablet)", () => {
  const dockedPanel = async (edge: ToolbarConfig["edge"]) => {
    const mock = mockResizeObserver();
    try {
      await renderTablet({ edge });
      act(() => {
        h.app.setActiveTool({ type: "freedraw" });
      });
      const toolbar = document.querySelector(".shapes-section .App-toolbar")!;
      const trigger = byTestId("toolbar-freedraw")!.closest("label")!;
      const panel = document.querySelector<HTMLElement>(
        ".selected-shape-actions-container",
      )!;
      if (edge === "left") {
        stubRect(toolbar, { left: 16, top: 96, width: 62, height: 470 });
        stubRect(trigger, { left: 25, top: 160, width: 44, height: 44 });
      } else {
        stubRect(toolbar, { left: 300, top: 700, width: 420, height: 54 });
        stubRect(trigger, { left: 360, top: 705, width: 44, height: 44 });
      }
      stubRect(panel, { left: 0, top: 0, width: 53, height: 172 });
      await mock.fire();
      return panel;
    } finally {
      mock.restore();
    }
  };

  it("left panel: properties stand right of it, opposite the tool", async () => {
    const panel = await dockedPanel("left");
    expect(panel.classList).toContain(
      "selected-shape-actions-container--docked",
    );
    expect(panel.getAttribute("data-side")).toBe("right");
    expect(panel.style.left).toBe(`${16 + 62 + 8}px`);
    expect(panel.style.top).toBe("160px");
  });

  it("bottom panel: properties stand above it", async () => {
    const panel = await dockedPanel("bottom");
    expect(panel.getAttribute("data-side")).toBe("top");
    expect(panel.style.left).toBe("360px");
    expect(panel.style.top).toBe(`${700 - 8 - 172}px`);
  });

  it("hides the properties while a group is open", async () => {
    await renderTablet();
    click("toolbar-freedraw");
    expect(
      document.querySelector('[data-viewport-ui-name="stylesPanel"]'),
    ).not.toBeNull();
    click("toolbar-freedraw");
    expect(
      document.querySelector('[data-viewport-ui-name="stylesPanel"]'),
    ).toBeNull();
    act(() => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    expect(
      document.querySelector('[data-viewport-ui-name="stylesPanel"]'),
    ).not.toBeNull();
  });
});

describe("toolbar v2: phone", () => {
  it("bottom panel: a group opens as a row above it; Insert is in More", async () => {
    await renderPhone();
    const row = document.querySelector(".mobile-toolbar__tools-row")!;
    expect(row.querySelector('[data-testid="host-insert"]')).toBeNull();
    expect(row.querySelector('[data-testid="toolbar-shapes"]')).not.toBeNull();

    click("toolbar-shapes");
    expect(h.state.activeTool.type).toBe("rectangle");
    click("toolbar-shapes");
    const group = flyout("shapes");
    expect(group).not.toBeNull();
    expect(group!.getAttribute("data-orientation")).toBe("row");
    expect(group!.getAttribute("data-side")).toBe("top");
    // the second level (settings row) gives way to the open group
    expect(
      document
        .querySelector(".mobile-settings-row")
        ?.classList.contains("mobile-settings-row--collapsed"),
    ).toBe(true);

    act(() => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    click("toolbar-extra");
    expect(
      document.querySelector(
        '.App-toolbar__extra-tools-dropdown [data-testid="host-insert"]',
      ),
    ).not.toBeNull();
  });

  it("side panel: a group opens as a column beside it", async () => {
    await renderPhone({ edge: "left" });
    click("toolbar-selection");
    const group = flyout("selection");
    expect(group).not.toBeNull();
    expect(group!.getAttribute("data-orientation")).toBe("column");
    expect(group!.getAttribute("data-side")).toBe("right");
  });

  it("repositions the open flyout when .App-toolbar resizes after settings row collapses", async () => {
    const mock = mockResizeObserver();
    try {
      await renderPhone();
      const dock = document.querySelector<HTMLElement>(".App-toolbar")!;
      const triggerLabel = byTestId("toolbar-shapes")!.closest("label")!;
      // initial measurement while MobileSettingsRow is still expanded
      stubRect(dock, { left: 8, top: 600, width: 344, height: 160 });
      stubRect(triggerLabel, { left: 160, top: 710, width: 44, height: 44 });

      click("toolbar-shapes");
      click("toolbar-shapes");
      const group = flyout("shapes")!;
      expect(group).not.toBeNull();
      stubRect(group, { left: 0, top: 0, width: 200, height: 56 });
      expect(mock.isObserving(dock)).toBe(true);

      await mock.fire(dock);
      expect(group.style.top).toBe(`${600 - 8 - 56}px`);

      // MobileSettingsRow finishes collapsing: .App-toolbar shrinks down
      stubRect(dock, { left: 8, top: 700, width: 344, height: 60 });
      await mock.fire(dock);
      expect(group.style.top).toBe(`${700 - 8 - 56}px`);

      act(() => {
        fireEvent.keyDown(document, { key: "Escape" });
      });
      expect(mock.isObserving(dock)).toBe(false);
    } finally {
      mock.restore();
    }
  });

  it("keeps lasso in More even when preferredSelectionTool is lasso", async () => {
    await renderPhone(
      {},
      {
        appState: {
          preferredSelectionTool: { type: "lasso", initialized: true },
        },
      },
    );
    expect(h.state.activeTool.type).toBe("lasso");
    expect(h.state.preferredSelectionTool.type).toBe("lasso");

    const selectionInput = byTestId("toolbar-selection") as HTMLInputElement;
    expect(selectionInput.checked).toBe(false);
    expect(selectionInput.closest("label")!.classList.contains("active")).toBe(
      false,
    );

    const storedRaw = localStorage.getItem(TOOLBAR_GROUP_MEMORY_KEY);
    if (storedRaw) {
      const stored = JSON.parse(storedRaw);
      expect(stored.phone?.selection).not.toBe("lasso");
    }

    const extraTrigger = byTestId("toolbar-extra")!;
    expect(
      extraTrigger.classList.contains(
        "App-toolbar__extra-tools-trigger--selected",
      ),
    ).toBe(true);

    click("toolbar-extra");
    const lassoItem = byTestId("toolbar-lasso")!;
    expect(lassoItem.classList.contains("dropdown-menu-item--selected")).toBe(
      true,
    );
  });

  it("keeps all groups and settings row collapsed on startup at top and bottom edges", async () => {
    for (const edge of ["top", "bottom"] as const) {
      unmountComponent();
      await renderPhone({ edge });
      expect(h.state.activeTool.type).toBe("selection");
      expect(flyout("selection")).toBeNull();
      expect(flyout("freedraw")).toBeNull();
      expect(flyout("shapes")).toBeNull();

      const settingsRow = document.querySelector(".mobile-settings-row");
      expect(settingsRow).not.toBeNull();
      expect(
        settingsRow!.classList.contains("mobile-settings-row--collapsed"),
      ).toBe(true);
      expect(byTestId("variant-selection")).toBeNull();
      expect(byTestId("variant-lasso")).toBeNull();
      expect(
        settingsRow!.querySelector(".mobile-settings-row__separator"),
      ).toBeNull();
    }
  });

  it("opens groups and settings row toward the canvas on phone-top and phone-right", async () => {
    await renderPhone({ edge: "top" });
    click("toolbar-selection");
    const topFlyout = flyout("selection");
    expect(topFlyout).not.toBeNull();
    expect(topFlyout!.getAttribute("data-orientation")).toBe("row");
    expect(topFlyout!.getAttribute("data-side")).toBe("bottom");

    // phone-top: settings row sits below the tools row (toward the canvas)
    const topToolbar = topLevelDeclarations(
      "MobileToolbar.scss",
      '.excalidraw .mobile-toolbar[data-toolbar-edge="top"]',
    );
    expect(topToolbar["flex-direction"]).toBe("column-reverse");
    const topSettings = topLevelDeclarations(
      "MobileSettingsRow.scss",
      '.excalidraw .mobile-settings-row[data-toolbar-edge="top"]',
    );
    expect(topSettings["border-top"]).toContain("1px solid");
    expect(topSettings["border-bottom"]).toBe("0");

    unmountComponent();
    await renderPhone({ edge: "right" });
    click("toolbar-selection");
    const rightFlyout = flyout("selection");
    expect(rightFlyout).not.toBeNull();
    expect(rightFlyout!.getAttribute("data-orientation")).toBe("column");
    expect(rightFlyout!.getAttribute("data-side")).toBe("left");
  });

  it("has no empty auto-margin gap next to the grip and no dangling separator in phone row", async () => {
    const startSlot = topLevelDeclarations(
      "MobileToolbar.scss",
      ".excalidraw .mobile-toolbar__slot--start",
    );
    const endSlot = topLevelDeclarations(
      "MobileToolbar.scss",
      ".excalidraw .mobile-toolbar__slot--end",
    );
    const toolsRow = topLevelDeclarations(
      "MobileToolbar.scss",
      ".excalidraw .mobile-toolbar__tools-row",
    );
    expect(startSlot["margin-inline-end"]).toBeUndefined();
    expect(endSlot["margin-inline-start"]).toBeUndefined();
    expect(toolsRow["justify-content"]).toBe("space-between");

    // when a tool with settings + variants is active, the separator has
    // property controls before it (never first child)
    await renderPhone({ edge: "bottom" });
    click("toolbar-freedraw");
    const content = document.querySelector(".mobile-settings-row__content")!;
    const separator = content.querySelector(".mobile-settings-row__separator");
    expect(separator).not.toBeNull();
    expect(content.firstElementChild).not.toBe(separator);
  });
});

describe("toolbar v2: HintViewer placement by toolbar edge", () => {
  it("places HintViewer above a bottom toolbar, below a top toolbar, and hides it on side edges", async () => {
    await renderTablet({ edge: "bottom" });
    const bottomHint = document.querySelector(".HintViewer");
    expect(bottomHint).not.toBeNull();
    expect(bottomHint!.getAttribute("data-toolbar-edge")).toBe("bottom");

    const bottomHintStyles = topLevelDeclarations(
      "HintViewer.scss",
      '.excalidraw .HintViewer[data-toolbar-edge="bottom"]',
    );
    expect(bottomHintStyles.top).toBe("auto");
    expect(bottomHintStyles.bottom).toBe("100%");
    expect(bottomHintStyles["margin-top"]).toBe("0");
    expect(bottomHintStyles["margin-bottom"]).toBe("0.5rem");

    unmountComponent();
    await renderTablet({ edge: "top" });
    const topHint = document.querySelector(".HintViewer");
    expect(topHint).not.toBeNull();
    expect(topHint!.getAttribute("data-toolbar-edge")).toBe("top");

    for (const side of ["left", "right"] as const) {
      unmountComponent();
      await renderTablet({ edge: side });
      expect(document.querySelector(".HintViewer")).toBeNull();
    }
  });

  it("opens a group toward the canvas on desktop right edge as well", async () => {
    await renderTablet({ edge: "right" });
    click("toolbar-selection");
    const column = flyout("selection");
    expect(column).not.toBeNull();
    expect(column!.getAttribute("data-orientation")).toBe("column");
    expect(column!.getAttribute("data-side")).toBe("left");
  });
});
