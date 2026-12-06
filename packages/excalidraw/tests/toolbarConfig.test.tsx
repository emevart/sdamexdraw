import React from "react";
import { act, fireEvent } from "@testing-library/react";

import { Excalidraw } from "../index";
import {
  splitTooltipShortcut,
  updateTooltipPosition,
} from "../components/Tooltip";

import { render } from "./test-utils";

describe("toolbarConfig", () => {
  it("renders default toolbar when toolbarConfig is omitted", async () => {
    const { container } = await render(<Excalidraw />);
    const section = container.querySelector(".shapes-section");
    expect(section).not.toBeNull();
    expect(section?.getAttribute("data-toolbar-edge")).toBe("top");
    expect(
      container.querySelector('[data-testid="toolbar-selection"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="toolbar-freedraw"]'),
    ).not.toBeNull();
    // toolbar v2: the tool lock is an item of "More", not a button of the row
    expect(
      container.querySelector('.App-toolbar [data-testid="toolbar-lock"]'),
    ).toBeNull();
    act(() => {
      fireEvent.click(
        container.querySelector<HTMLElement>('[data-testid="toolbar-extra"]')!,
      );
    });
    expect(
      document.querySelector(
        '.App-toolbar__extra-tools-dropdown [data-testid="toolbar-lock"]',
      ),
    ).not.toBeNull();
  });

  it("filters and orders tools according to toolbarConfig.tools", async () => {
    const { container } = await render(
      <Excalidraw
        toolbarConfig={{
          edge: "left",
          tools: ["freedraw", "eraser", "selection"],
        }}
      />,
    );

    const section = container.querySelector(".shapes-section");
    expect(section?.getAttribute("data-toolbar-edge")).toBe("left");
    expect(section?.getAttribute("data-fork-toolbar-v2")).toBe("true");
    expect(container.querySelector(".App-toolbar--vertical")).not.toBeNull();

    // Lock is excluded because it's not in tools.
    expect(container.querySelector('[data-testid="toolbar-lock"]')).toBeNull();
    // Rectangle is excluded because it's not in tools.
    expect(
      container.querySelector('[data-testid="toolbar-rectangle"]'),
    ).toBeNull();

    // Remaining tools appear in the exact requested order.
    const toolInputs = Array.from(
      container.querySelectorAll<HTMLElement>(
        '.App-toolbar-container [data-testid^="toolbar-"]',
      ),
    ).map((el) => el.getAttribute("data-testid"));
    expect(toolInputs).toEqual([
      "toolbar-freedraw",
      "toolbar-eraser",
      "toolbar-selection",
    ]);
  });

  it("renders renderStart and renderEnd slots inside the toolbar", async () => {
    const { getByTestId } = await render(
      <Excalidraw
        toolbarConfig={{
          edge: "right",
          renderStart: () => <div data-testid="dock-handle">drag</div>,
          renderEnd: () => <div data-testid="dock-collapse">collapse</div>,
        }}
      />,
    );

    expect(getByTestId("dock-handle")).toBeTruthy();
    expect(getByTestId("dock-collapse")).toBeTruthy();
  });

  it("hides the main toolbar when toolbarConfig.collapsed is true", async () => {
    const { container } = await render(
      <Excalidraw
        toolbarConfig={{
          edge: "left",
          collapsed: true,
        }}
      />,
    );

    expect(container.querySelector(".shapes-section")).toBeNull();
  });

  it("renders renderCollapsed at every edge when toolbarConfig.collapsed is true", async () => {
    for (const edge of ["top", "bottom", "left", "right"] as const) {
      const { container, getByTestId, unmount } = await render(
        <Excalidraw
          toolbarConfig={{
            edge,
            collapsed: true,
            renderCollapsed: () => (
              <button type="button" data-testid={`expand-${edge}`}>
                Expand
              </button>
            ),
          }}
        />,
      );

      expect(container.querySelector(".shapes-section")).toBeNull();
      const trigger = container.querySelector(".toolbar-collapsed-trigger");
      expect(trigger).not.toBeNull();
      expect(trigger?.getAttribute("data-toolbar-edge")).toBe(edge);
      expect(getByTestId(`expand-${edge}`)).toBeTruthy();
      unmount();
    }
  });

  it("applies inset-bounded positioning on desktop/tablet side edges", async () => {
    const { container } = await render(
      <Excalidraw
        toolbarConfig={{
          edge: "left",
          insets: { top: 72, bottom: 96 },
          renderStart: () => <button data-testid="dock-handle">drag</button>,
          renderEnd: () => (
            <button data-testid="dock-collapse">collapse</button>
          ),
        }}
      />,
    );

    const section = container.querySelector<HTMLElement>(".shapes-section");
    expect(section).not.toBeNull();
    expect(section?.classList.contains("shapes-section--vertical")).toBe(true);
    expect(section?.style.getPropertyValue("--toolbar-top-inset")).toBe("72px");
    expect(section?.style.getPropertyValue("--toolbar-bottom-inset")).toBe(
      "96px",
    );
    expect(section?.style.transform).toBe("none");
    expect(container.querySelector(".App-toolbar__slot--start")).not.toBeNull();
    expect(container.querySelector(".App-toolbar__slot--end")).not.toBeNull();
  });

  it("overflows excess vertical desktop/tablet tools into extra menu when height is tight", async () => {
    const callbacks: ResizeObserverCallback[] = [];
    const OriginalResizeObserver = globalThis.ResizeObserver;
    class MockResizeObserver {
      private cb: ResizeObserverCallback;
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb;
        callbacks.push(cb);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver =
      MockResizeObserver as unknown as typeof ResizeObserver;

    try {
      const { container } = await render(
        <Excalidraw
          toolbarConfig={{
            edge: "left",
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
            renderStart: () => <button data-testid="dock-handle">drag</button>,
            renderEnd: () => (
              <button data-testid="dock-collapse">collapse</button>
            ),
          }}
        />,
      );

      const section = container.querySelector<HTMLElement>(".shapes-section")!;
      Object.defineProperty(section, "clientHeight", {
        configurable: true,
        value: 300,
      });

      await act(async () => {
        for (const cb of callbacks) {
          cb([], {} as ResizeObserver);
        }
      });

      // With ~300px vertical band, lower-priority places move into extra:
      // six places (36 px) and "extra" (36 + 9 px) need 261 px, the column
      // has 300 - 24 (grip) - 47 (collapse) - 4 (gaps) = 225 px
      expect(
        container.querySelector('[data-testid="toolbar-image"]'),
      ).toBeNull();
      expect(
        container.querySelector('[data-testid="toolbar-freedraw"]'),
      ).not.toBeNull();

      // Open "extra tools" menu and verify overflowed Insert is reachable.
      const extraBtn = container.querySelector<HTMLElement>(
        '[data-testid="toolbar-extra"]',
      )!;
      expect(extraBtn).not.toBeNull();
      await act(async () => {
        fireEvent.click(extraBtn);
      });
      expect(
        document.querySelector('[data-testid="toolbar-overflow-insert"]'),
      ).not.toBeNull();
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver;
    }
  });

  // review B1 (0.30.23): SdamEx passes renderEnd on desktop and returns null
  // while the toolbar is not collapsible -- the function alone must not take
  // the room of a slot (36 + 9 + gap px) from the column
  it("reserves room in the side column only for slots the host renders", async () => {
    const tools = [
      "hand",
      "selection",
      "freedraw",
      "eraser",
      "shapes",
      "linear",
      "text",
      "insert",
      "extra",
    ] as const;
    // toolbar v2 folds them into six places: 6 x 36 + divider and "extra"
    // (36 + 9) = 261 px (no gap in jsdom): they fit into 300 px, but not
    // into 300 px minus a 49 px slot (36 + 9 + 2 + 2)
    const renderColumn = async (renderEnd: () => React.ReactNode) => {
      const mock = mockResizeObserver();
      try {
        const result = await render(
          <Excalidraw
            toolbarConfig={{ edge: "left", tools: [...tools], renderEnd }}
          />,
        );
        const section =
          result.container.querySelector<HTMLElement>(".shapes-section")!;
        Object.defineProperty(section, "clientHeight", {
          configurable: true,
          value: 300,
        });
        await mock.fire();
        return result;
      } finally {
        mock.restore();
      }
    };

    const empty = await renderColumn(() => null);
    expect(empty.container.querySelector(".App-toolbar__slot--end")).toBeNull();
    expect(
      empty.container.querySelector(
        ".App-toolbar__extra-tools-trigger--has-overflow",
      ),
    ).toBeNull();
    expect(
      empty.container.querySelector('[data-testid="toolbar-shapes"]'),
    ).not.toBeNull();
    expect(
      empty.container.querySelector('[data-testid="toolbar-text"]'),
    ).not.toBeNull();
    empty.unmount();

    // the same column with a rendered slot is tight: the slot is counted
    const filled = await renderColumn(() => (
      <button data-testid="dock-collapse">collapse</button>
    ));
    expect(
      filled.container.querySelector(".App-toolbar__slot--end"),
    ).not.toBeNull();
    expect(
      filled.container.querySelector(
        ".App-toolbar__extra-tools-trigger--has-overflow",
      ),
    ).not.toBeNull();
    filled.unmount();
  });

  // review S1 (0.30.23): "Extra tools" opens from the keyboard, and a host
  // slot moved into it is a menu item that Enter presses
  it("opens extra tools from the keyboard and presses a host slot with Enter", async () => {
    const onInsert = vi.fn();
    const mock = mockResizeObserver();
    let container!: HTMLElement;
    try {
      ({ container } = await render(
        <Excalidraw
          renderToolbarInsert={() => (
            <button
              type="button"
              aria-label="Insert"
              data-testid="host-insert"
              onClick={onInsert}
            >
              +
            </button>
          )}
          toolbarConfig={{
            edge: "left",
            tools: ["selection", "freedraw", "insert", "extra"],
          }}
        />,
      ));
      const section = container.querySelector<HTMLElement>(".shapes-section")!;
      Object.defineProperty(section, "clientHeight", {
        configurable: true,
        value: 100,
      });
      await mock.fire();
    } finally {
      mock.restore();
    }

    // the column holds the active tool only: "Insert" is in the menu
    expect(container.querySelector('[data-testid="host-insert"]')).toBeNull();
    const trigger = container.querySelector<HTMLElement>(
      '[data-testid="toolbar-extra"]',
    )!;
    act(() => {
      fireEvent.keyDown(trigger, { key: "Enter" });
    });
    const slot = document.querySelector<HTMLElement>(
      '[data-testid="toolbar-overflow-insert"]',
    );
    expect(slot).not.toBeNull();
    expect(slot!.getAttribute("role")).toBe("menuitem");
    expect(slot!.querySelector('[data-testid="host-insert"]')).not.toBeNull();

    act(() => {
      fireEvent.keyDown(slot!, { key: "Enter" });
    });
    expect(onInsert).toHaveBeenCalledTimes(1);
  });

  // review S8 (0.30.23): the "Shapes" item in "Extra tools" is named after
  // the shape it selects (the last one used), as its icon shows
  it("names the overflowed shapes item after the last used shape", async () => {
    const mock = mockResizeObserver();
    let container!: HTMLElement;
    try {
      ({ container } = await render(
        <Excalidraw
          toolbarConfig={{
            edge: "left",
            tools: ["selection", "freedraw", "shapes", "extra"],
          }}
        />,
      ));
      const section = container.querySelector<HTMLElement>(".shapes-section")!;
      Object.defineProperty(section, "clientHeight", {
        configurable: true,
        value: 100,
      });
      act(() => {
        window.h.app.setActiveTool({ type: "ellipse" });
      });
      act(() => {
        window.h.app.setActiveTool({ type: "selection" });
      });
      await mock.fire();
    } finally {
      mock.restore();
    }

    act(() => {
      fireEvent.click(
        container.querySelector<HTMLElement>('[data-testid="toolbar-extra"]')!,
      );
    });
    const item = document.querySelector<HTMLElement>(
      '[data-testid="toolbar-overflow-shapes"]',
    );
    expect(item).not.toBeNull();
    expect(item!.textContent).toContain("Ellipse");
    expect(item!.textContent).not.toContain("Rectangle");
  });
});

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

// phone layout, set deterministically (as in mobileExtrasMenu.test.tsx):
// window "resize" runs App.onResize, which refreshes the editor interface and
// re-renders with the phone form factor from UIOptions.getFormFactor
const renderPhone = async (ui: React.ReactElement) => {
  const result = await render(ui);
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });
  return result;
};

describe("MobileToolbar toolbarConfig layout and overflow", () => {
  it("adds .mobile-toolbar--vertical and vertical flyout settings on left/right edges", async () => {
    const { container } = await renderPhone(
      <Excalidraw
        UIOptions={{ getFormFactor: () => "phone" }}
        toolbarConfig={{
          edge: "left",
          insets: { bottom: 84 },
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
          renderStart: () => <button data-testid="phone-handle">grip</button>,
          renderEnd: () => <button data-testid="phone-collapse">hide</button>,
        }}
      />,
    );

    const mobileToolbar = container.querySelector(".mobile-toolbar");
    expect(mobileToolbar).not.toBeNull();
    expect(mobileToolbar?.classList.contains("mobile-toolbar--vertical")).toBe(
      true,
    );
    expect(mobileToolbar?.getAttribute("data-toolbar-edge")).toBe("left");

    const settingsRow = container.querySelector(".mobile-settings-row");
    expect(
      settingsRow?.classList.contains("mobile-settings-row--vertical"),
    ).toBe(true);
    expect(settingsRow?.getAttribute("data-toolbar-edge")).toBe("left");

    const bottomBar = container.querySelector<HTMLElement>(".App-bottom-bar");
    expect(bottomBar?.classList.contains("App-bottom-bar--vertical")).toBe(
      true,
    );
    expect(bottomBar?.style.getPropertyValue("--toolbar-bottom-inset")).toBe(
      "84px",
    );
    expect(bottomBar?.style.transform).toBe("none");
  });

  it("overflows lower-priority phone tools into extra menu and keeps active tool visible", async () => {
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

    try {
      const { container } = await renderPhone(
        <Excalidraw
          UIOptions={{ getFormFactor: () => "phone" }}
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
            renderStart: () => <button data-testid="phone-handle">grip</button>,
            renderEnd: () => <button data-testid="phone-collapse">hide</button>,
          }}
        />,
      );

      const bottomBar =
        container.querySelector<HTMLElement>(".App-bottom-bar")!;
      expect(bottomBar).not.toBeNull();
      Object.defineProperty(bottomBar, "clientWidth", {
        configurable: true,
        value: 260,
      });

      await act(async () => {
        for (const cb of callbacks) {
          cb([], {} as ResizeObserver);
        }
      });

      const toolsRow = container.querySelector<HTMLElement>(
        ".mobile-toolbar__tools-row",
      )!;
      expect(
        Number(toolsRow.getAttribute("data-overflow-count")),
      ).toBeGreaterThan(0);
      expect(
        container.querySelector('[data-testid="phone-handle"]'),
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="phone-collapse"]'),
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="toolbar-extra"]'),
      ).not.toBeNull();
      // five places (36 px) and "extra" need 216 px, the row has 260 - 24
      // (grip) - 36 (collapse) = 200 px: Text, the lowest priority, goes
      expect(
        container.querySelector('[data-testid="toolbar-text"]'),
      ).toBeNull();

      // Open extra tools dropdown and select overflowed Text: it must become active & visible.
      await act(async () => {
        fireEvent.click(
          container.querySelector<HTMLElement>(
            '[data-testid="toolbar-extra"]',
          )!,
        );
      });
      const overflowText = document.querySelector<HTMLElement>(
        '[data-testid="toolbar-overflow-text"]',
      );
      expect(overflowText).not.toBeNull();
      await act(async () => {
        fireEvent.click(overflowText!);
      });
      expect(
        container.querySelector('[data-testid="toolbar-text"]'),
      ).not.toBeNull();
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver;
    }
  });

  // review S5 (0.30.23): SdamEx returns null for "Formula" on a phone; the
  // empty slot takes no room in the row and leaves no empty row in the menu
  it("leaves a host slot that renders nothing out of the phone row and menu", async () => {
    const mock = mockResizeObserver();
    let container!: HTMLElement;
    try {
      ({ container } = await renderPhone(
        <Excalidraw
          UIOptions={{ getFormFactor: () => "phone" }}
          renderToolbarExtra={(isMobile) =>
            isMobile ? null : <button type="button">Formula</button>
          }
          toolbarConfig={{
            edge: "bottom",
            tools: ["selection", "freedraw", "eraser", "formula", "extra"],
          }}
        />,
      ));
      const bottomBar =
        container.querySelector<HTMLElement>(".App-bottom-bar")!;
      // three 36 px tools and "extra" fit, a fourth (empty) slot would not
      Object.defineProperty(bottomBar, "clientWidth", {
        configurable: true,
        value: 150,
      });
      await mock.fire();
    } finally {
      mock.restore();
    }

    const toolsRow = container.querySelector<HTMLElement>(
      ".mobile-toolbar__tools-row",
    )!;
    expect(toolsRow.getAttribute("data-overflow-count")).toBe("0");
    act(() => {
      fireEvent.click(
        container.querySelector<HTMLElement>('[data-testid="toolbar-extra"]')!,
      );
    });
    expect(
      document.querySelector(".App-toolbar__extra-tools-dropdown"),
    ).not.toBeNull();
    expect(
      document.querySelector('[data-testid="toolbar-overflow-formula"]'),
    ).toBeNull();
  });

  it("renders collapsed expand trigger on phone for every edge", async () => {
    for (const edge of ["top", "bottom", "left", "right"] as const) {
      const { container, getByTestId, unmount } = await renderPhone(
        <Excalidraw
          UIOptions={{ getFormFactor: () => "phone" }}
          toolbarConfig={{
            edge,
            collapsed: true,
            renderCollapsed: () => (
              <button type="button" data-testid={`phone-expand-${edge}`}>
                Expand
              </button>
            ),
          }}
        />,
      );

      expect(container.querySelector(".App-bottom-bar")).toBeNull();
      const trigger = container.querySelector(
        ".toolbar-collapsed-trigger--mobile",
      );
      expect(trigger).not.toBeNull();
      expect(trigger?.getAttribute("data-toolbar-edge")).toBe(edge);
      expect(getByTestId(`phone-expand-${edge}`)).toBeTruthy();
      unmount();
    }
  });
});

type MockRect = { left: number; top: number; width: number; height: number };

/** getBoundingClientRect stub that follows the element's own margins. */
const stubRect = (element: HTMLElement, rect: MockRect) => {
  element.getBoundingClientRect = () => {
    const left = rect.left + (parseFloat(element.style.marginLeft) || 0);
    const top = rect.top + (parseFloat(element.style.marginTop) || 0);
    return {
      left,
      top,
      x: left,
      y: top,
      width: rect.width,
      height: rect.height,
      right: left + rect.width,
      bottom: top + rect.height,
      toJSON: () => ({}),
    } as DOMRect;
  };
};

describe("styles panel and the docked toolbar (tablet)", () => {
  it("docks the styles panel right of a toolbar at the left edge", async () => {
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

    try {
      const { container } = await render(
        <Excalidraw
          toolbarConfig={{
            edge: "left",
            renderStart: () => <button data-testid="dock-handle">drag</button>,
            renderEnd: () => (
              <button data-testid="dock-collapse">collapse</button>
            ),
          }}
        />,
      );
      act(() => {
        window.h.app.setActiveTool({ type: "freedraw" });
      });

      const toolbar = container.querySelector<HTMLElement>(
        ".shapes-section .App-toolbar",
      )!;
      const panel = container.querySelector<HTMLElement>(
        ".selected-shape-actions-container",
      )!;
      expect(toolbar).not.toBeNull();
      expect(panel).not.toBeNull();
      // measured 2026-12-06 on a 1024x768 tablet: toolbar x 16..78,
      // y 143..745; the pen's styles panel starts at x 16, y 205
      stubRect(toolbar, { left: 16, top: 143, width: 62, height: 602 });
      stubRect(panel, { left: 16, top: 205, width: 53, height: 172 });

      await act(async () => {
        for (const cb of callbacks) {
          cb([], {} as ResizeObserver);
        }
      });

      // toolbar v2: right of the toolbar (78 + 8); no anchor stub: the
      // pen's button has no size in jsdom, its top (0) is clamped to the
      // top inset (64 px)
      expect(panel.style.left).toBe("86px");
      expect(panel.style.top).toBe("64px");
      expect(panel.style.marginLeft).toBe("0px");

      // a later measurement keeps the panel where it is (no drift)
      await act(async () => {
        for (const cb of callbacks) {
          cb([], {} as ResizeObserver);
        }
      });
      expect(panel.style.left).toBe("86px");
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver;
    }
  });

  it("docks the styles panel left of a toolbar at the right edge", async () => {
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

    try {
      const { container } = await render(
        <Excalidraw toolbarConfig={{ edge: "right" }} />,
      );
      act(() => {
        window.h.app.setActiveTool({ type: "freedraw" });
      });
      const toolbar = container.querySelector<HTMLElement>(
        ".shapes-section .App-toolbar",
      )!;
      const panel = container.querySelector<HTMLElement>(
        ".selected-shape-actions-container",
      )!;
      stubRect(toolbar, { left: 946, top: 143, width: 62, height: 602 });
      stubRect(panel, { left: 16, top: 205, width: 53, height: 172 });
      await act(async () => {
        for (const cb of callbacks) {
          cb([], {} as ResizeObserver);
        }
      });
      // toolbar v2: left of the toolbar (946 - 8 - 53)
      expect(panel.style.left).toBe("885px");
      expect(panel.getAttribute("data-side")).toBe("left");
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver;
    }
  });

  // review S8 (0.30.23): above a bottom toolbar on a very low window the
  // panel keeps one touch button (it scrolls) instead of a 0 px height
  it("keeps one button of the styles panel above a bottom toolbar", async () => {
    const mock = mockResizeObserver();
    try {
      const { container } = await render(
        <Excalidraw toolbarConfig={{ edge: "bottom" }} />,
      );
      act(() => {
        window.h.app.setActiveTool({ type: "freedraw" });
        // a 768 px window: the panel's own limit (height - 166) is not hit
        window.h.setState({ height: 768 });
      });
      const toolbar = container.querySelector<HTMLElement>(
        ".shapes-section .App-toolbar",
      )!;
      const panel = container.querySelector<HTMLElement>(
        ".selected-shape-actions-container",
      )!;
      // the toolbar starts right under the top inset (64 px): no room is left
      stubRect(toolbar, { left: 10, top: 100, width: 600, height: 50 });
      stubRect(panel, { left: 16, top: 205, width: 53, height: 172 });
      await mock.fire();

      const island = container.querySelector<HTMLElement>(
        '[data-viewport-ui-name="stylesPanel"]',
      );
      expect(island).not.toBeNull();
      expect(island!.style.maxHeight).toBe("44px");
    } finally {
      mock.restore();
    }
  });
});

describe("phone shape variants", () => {
  it("keeps each shape label inside its cell and makes the label selectable", async () => {
    await renderPhone(
      <Excalidraw UIOptions={{ getFormFactor: () => "phone" }} />,
    );
    act(() => {
      window.h.app.setActiveTool({ type: "rectangle" });
    });

    const active = document.querySelector<HTMLElement>(
      ".mobile-settings-row__shape--active",
    );
    expect(active).not.toBeNull();
    expect(
      active!.querySelector('[data-testid="variant-rectangle"]'),
    ).not.toBeNull();
    expect(
      active!.querySelector(".mobile-settings-row__shape-label")?.textContent,
    ).toBe("Rectangle");

    const ellipseLabel = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".mobile-settings-row__shape-label",
      ),
    ).find((label) => label.textContent === "Ellipse");
    expect(ellipseLabel).toBeDefined();
    // the visible name is not a second accessible name: the button has it
    expect(ellipseLabel!.getAttribute("aria-hidden")).toBe("true");
    act(() => {
      fireEvent.click(ellipseLabel!);
    });
    expect(window.h.state.activeTool.type).toBe("ellipse");
    expect(
      document
        .querySelector(".mobile-settings-row__shape--active")
        ?.querySelector('[data-testid="variant-ellipse"]'),
    ).not.toBeNull();
  });
});

describe("Tooltip shortcut badge and placement", () => {
  it("splits label and shortcut separated by em-dash", () => {
    expect(splitTooltipShortcut("Перо — P")).toEqual({
      text: "Перо",
      shortcut: "P",
    });
    expect(splitTooltipShortcut("Выделение — V или 1")).toEqual({
      text: "Выделение",
      shortcut: "V или 1",
    });
    expect(splitTooltipShortcut("Без клавиши")).toEqual({
      text: "Без клавиши",
      shortcut: null,
    });
  });

  it("positions tooltip to the left of an element docked on the right edge", () => {
    const tooltip = document.createElement("div");
    tooltip.getBoundingClientRect = () =>
      ({
        width: 100,
        height: 28,
        left: 0,
        top: 0,
        right: 100,
        bottom: 28,
        x: 0,
        y: 0,
        toJSON: () => {},
      } as DOMRect);

    updateTooltipPosition(
      tooltip,
      { left: 700, top: 200, width: 36, height: 36 },
      "left",
    );

    expect(tooltip.style.left).toBe("594px");
    expect(tooltip.style.top).toBe("204px");
  });
});
