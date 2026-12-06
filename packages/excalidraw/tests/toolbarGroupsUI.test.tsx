import React from "react";
import { act, fireEvent } from "@testing-library/react";

import { Excalidraw } from "../index";

import { render, unmountComponent } from "./test-utils";

import type { ToolbarConfig, ToolbarToolId } from "../types";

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

/** ResizeObserver stub: `fire()` runs every observer callback once. */
const mockResizeObserver = () => {
  const callbacks: ResizeObserverCallback[] = [];
  const OriginalResizeObserver = globalThis.ResizeObserver;
  class MockResizeObserver {
    constructor(cb: ResizeObserverCallback) {
      callbacks.push(cb);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver =
    MockResizeObserver as unknown as typeof ResizeObserver;
  return {
    fire: async () => {
      await act(async () => {
        for (const cb of callbacks) {
          cb([], {} as ResizeObserver);
        }
      });
    },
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

const renderPhone = async (config: Partial<ToolbarConfig> = {}) => {
  const result = await render(
    <Excalidraw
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
    // "lock" is not among the host's tools: no tool lock either
    expect(byTestId("toolbar-lock")).toBeNull();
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
    // the click that ends the long press does not close it again
    act(() => {
      fireEvent.pointerUp(trigger, { pointerType: "touch" });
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
});
