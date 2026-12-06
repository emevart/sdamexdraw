import React from "react";

import {
  TOOLBAR_TOOL_PRIORITY,
  buildToolbarInsetStyle,
  fitToolbarTools,
  getActiveToolbarToolId,
  getStylesPanelPlacement,
  getToolbarPopoverSide,
  hasToolbarSlotContent,
  isVerticalToolbarEdge,
} from "../components/toolbarFit";

import type { ToolbarToolId } from "../types";

const PHONE_TOOLS: readonly ToolbarToolId[] = [
  "hand",
  "selection",
  "freedraw",
  "eraser",
  "shapes",
  "linear",
  "text",
  "insert",
  "extra",
];

const TABLET_TOOLS: readonly ToolbarToolId[] = [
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

describe("toolbarFit", () => {
  describe("fitToolbarTools — phone horizontal widths (360, 390, 430 px)", () => {
    // Row clientWidth = viewport - 28px margins - 14px Island padding/border.
    // Subtract compact handle (24px) + collapse button (44px) = 68px chrome.
    it.each([
      // 360px viewport -> ~318px row -> 250px for tools + extra -> 4 tools + extra (220px <= 250px)
      {
        viewport: 360,
        available: 250,
        expectedVisible: ["hand", "selection", "freedraw", "eraser"],
        expectedOverflow: ["shapes", "linear", "text", "insert"],
      },
      // 390px viewport -> ~348px row -> 280px for tools + extra -> 5 tools + extra (264px <= 280px)
      {
        viewport: 390,
        available: 280,
        expectedVisible: ["hand", "selection", "freedraw", "eraser", "shapes"],
        expectedOverflow: ["linear", "text", "insert"],
      },
      // 430px viewport -> ~388px row -> 320px for tools + extra -> 6 tools + extra (308px <= 320px)
      {
        viewport: 430,
        available: 320,
        expectedVisible: [
          "hand",
          "selection",
          "freedraw",
          "eraser",
          "shapes",
          "text",
        ],
        expectedOverflow: ["linear", "insert"],
      },
    ])(
      "fits within available width without scroll at $viewport px viewport",
      ({ available, expectedVisible, expectedOverflow }) => {
        const result = fitToolbarTools({
          tools: PHONE_TOOLS,
          availableSize: available,
          itemSize: 44,
          gap: 0,
          activeToolId: "freedraw",
        });

        expect(result.visibleTools).toEqual(expectedVisible);
        expect(result.overflowTools).toEqual(expectedOverflow);
        expect(result.showExtra).toBe(true);

        const renderedCount = result.visibleTools.length + 1; // + extra
        expect(renderedCount * 44).toBeLessThanOrEqual(available);
      },
    );

    it("keeps all tools visible when width is large enough", () => {
      const result = fitToolbarTools({
        tools: PHONE_TOOLS,
        availableSize: 420,
        itemSize: 44,
        gap: 0,
      });

      expect(result.visibleTools).toEqual([
        "hand",
        "selection",
        "freedraw",
        "eraser",
        "shapes",
        "linear",
        "text",
        "insert",
      ]);
      expect(result.overflowTools).toEqual([]);
      expect(result.showExtra).toBe(true);
    });

    it("pins the active tool in the visible row even when it has low priority", () => {
      const result = fitToolbarTools({
        tools: PHONE_TOOLS,
        availableSize: 280, // fits 5 tools + extra
        itemSize: 44,
        gap: 0,
        activeToolId: "linear",
      });

      expect(result.visibleTools).toContain("linear");
      expect(result.overflowTools).not.toContain("linear");
      // Preserves configured display order (linear stays after eraser).
      expect(result.visibleTools).toEqual([
        "hand",
        "selection",
        "freedraw",
        "eraser",
        "linear",
      ]);
      // shapes was displaced instead of higher-priority hand/selection/freedraw/eraser.
      expect(result.overflowTools).toEqual(["shapes", "text", "insert"]);
    });

    it("adds the extra trigger automatically when overflow happens without extra in config", () => {
      const toolsWithoutExtra = PHONE_TOOLS.filter((id) => id !== "extra");
      const result = fitToolbarTools({
        tools: toolsWithoutExtra,
        availableSize: 250,
        itemSize: 44,
        gap: 0,
      });

      expect(result.overflowTools.length).toBeGreaterThan(0);
      expect(result.showExtra).toBe(true);
    });

    it("respects gaps when computing fit", () => {
      // 4 tools + extra = 5 items -> 5*44 + 4*4 = 236px; 5 tools + extra = 6*44 + 5*4 = 284px.
      const result = fitToolbarTools({
        tools: PHONE_TOOLS,
        availableSize: 260,
        itemSize: 44,
        gap: 4,
      });

      expect(result.visibleTools).toHaveLength(4);
      const totalWidth =
        (result.visibleTools.length + 1) * 44 + result.visibleTools.length * 4;
      expect(totalWidth).toBeLessThanOrEqual(260);
    });
  });

  describe("fitToolbarTools — tablet vertical height (1024x768)", () => {
    it("overflows lowest-priority tools so the vertical column stays above the zoom controls", () => {
      // 768px viewport - 16*2 padding - 60 top inset - 72 bottom inset = 604px band;
      // minus handle (24) + collapse (48) + dividers/padding (~42) = 490px for tools + extra.
      // Tablet buttons are 48px + 2px gap = 50px stride; extra + divider = 59px.
      const available = 490;
      const result = fitToolbarTools({
        tools: TABLET_TOOLS,
        availableSize: available,
        itemSize: 48,
        gap: 2,
        extraSize: 59,
        activeToolId: "freedraw",
      });

      expect(result.overflowTools).toEqual(["formula"]);
      expect(result.visibleTools).toEqual([
        "hand",
        "selection",
        "freedraw",
        "eraser",
        "shapes",
        "linear",
        "text",
        "insert",
      ]);
      const height =
        result.visibleTools.length * 48 + 59 + result.visibleTools.length * 2;
      expect(height).toBeLessThanOrEqual(available);
    });

    it("overflows further when height is tighter (e.g. with browser chrome / header)", () => {
      // ~390px available -> fits 6 primary tools + extra (6*48 + 59 + 6*2 = 359 <= 390).
      const result = fitToolbarTools({
        tools: TABLET_TOOLS,
        availableSize: 390,
        itemSize: 48,
        gap: 2,
        extraSize: 59,
        activeToolId: "freedraw",
      });

      expect(result.visibleTools).toHaveLength(6);
      expect(result.overflowTools).toEqual(["linear", "formula", "insert"]);
    });

    it("keeps formula visible on tablet when formula is active", () => {
      const result = fitToolbarTools({
        tools: TABLET_TOOLS,
        availableSize: 390,
        itemSize: 48,
        gap: 2,
        extraSize: 59,
        activeToolId: "formula",
      });

      expect(result.visibleTools).toContain("formula");
      expect(result.overflowTools).not.toContain("formula");
      expect(result.visibleTools).toHaveLength(6);
    });
  });

  describe("edge cases & helpers", () => {
    it("skips overflow when availableSize is 0 or non-finite", () => {
      expect(
        fitToolbarTools({
          tools: PHONE_TOOLS,
          availableSize: 0,
          itemSize: 44,
        }),
      ).toEqual({
        visibleTools: PHONE_TOOLS.filter((id) => id !== "extra"),
        overflowTools: [],
        showExtra: true,
      });

      expect(
        fitToolbarTools({
          tools: PHONE_TOOLS,
          availableSize: Number.NaN,
          itemSize: 44,
        }).overflowTools,
      ).toEqual([]);
    });

    it("moves all primary tools to overflow when space fits only the extra button", () => {
      const result = fitToolbarTools({
        tools: PHONE_TOOLS,
        availableSize: 50,
        itemSize: 44,
        gap: 0,
        activeToolId: "freedraw",
      });

      expect(result.visibleTools).toEqual([]);
      expect(result.overflowTools).toEqual(
        PHONE_TOOLS.filter((id) => id !== "extra"),
      );
      expect(result.showExtra).toBe(true);
    });

    it("defines a complete priority order covering all primary tool IDs", () => {
      expect(TOOLBAR_TOOL_PRIORITY).toEqual([
        "freedraw",
        "eraser",
        "selection",
        "hand",
        "shapes",
        "text",
        "insert",
        "linear",
        "formula",
        "lock",
      ]);
    });

    it("maps Excalidraw active tool types to ToolbarToolId slots", () => {
      expect(getActiveToolbarToolId("hand")).toBe("hand");
      expect(getActiveToolbarToolId("selection")).toBe("selection");
      expect(getActiveToolbarToolId("lasso")).toBe("selection");
      expect(getActiveToolbarToolId("freedraw")).toBe("freedraw");
      expect(getActiveToolbarToolId("eraser")).toBe("eraser");
      expect(getActiveToolbarToolId("rectangle")).toBe("shapes");
      expect(getActiveToolbarToolId("cylinder")).toBe("shapes");
      expect(getActiveToolbarToolId("line")).toBe("linear");
      expect(getActiveToolbarToolId("arrow")).toBe("linear");
      expect(getActiveToolbarToolId("text")).toBe("text");
      expect(getActiveToolbarToolId("image")).toBe("insert");
      expect(getActiveToolbarToolId("frame")).toBe("extra");
      expect(getActiveToolbarToolId("laser")).toBe("extra");
      expect(getActiveToolbarToolId("unknown")).toBeNull();
    });

    it("resolves vertical edges and popover sides for all 4 edges", () => {
      expect(isVerticalToolbarEdge("left")).toBe(true);
      expect(isVerticalToolbarEdge("right")).toBe(true);
      expect(isVerticalToolbarEdge("top")).toBe(false);
      expect(isVerticalToolbarEdge("bottom")).toBe(false);

      expect(getToolbarPopoverSide("left")).toBe("right");
      expect(getToolbarPopoverSide("right")).toBe("left");
      expect(getToolbarPopoverSide("top")).toBe("bottom");
      expect(getToolbarPopoverSide("bottom")).toBe("top");
    });

    it("builds CSS custom properties for toolbarConfig.insets", () => {
      expect(
        buildToolbarInsetStyle({ top: 64, bottom: 88, left: 12, right: -4 }),
      ).toEqual({
        "--toolbar-top-inset": "64px",
        "--toolbar-bottom-inset": "88px",
        "--toolbar-left-inset": "12px",
        "--toolbar-right-inset": "0px",
      });
      expect(buildToolbarInsetStyle(undefined)).toEqual({});
    });
  });

  describe("getStylesPanelPlacement", () => {
    // Tablet 1024x768 with the toolbar docked left, measured 2026-12-06: the
    // toolbar island spans x 16..78, y 143..745; the styles panel column
    // («Обводка», «Фон», settings) starts at x 16 (buttons at x 25, y 213).
    const tabletDock = { left: 16, right: 78, top: 143, bottom: 745 };
    const tabletPanel = { left: 16, right: 69, top: 205, bottom: 377 };

    it("moves the panel right of a toolbar docked at the left edge", () => {
      expect(
        getStylesPanelPlacement({
          edge: "left",
          dock: tabletDock,
          panel: tabletPanel,
          gap: 8,
        }),
      ).toEqual({ offsetLeft: 70, offsetTop: 0, maxBottom: null });
    });

    it("moves an empty panel column too, because the panel grows down", () => {
      // before any panel content is rendered the column has no height; the
      // panel may grow down to panelMaxBottom, so it is offset up front
      expect(
        getStylesPanelPlacement({
          edge: "left",
          dock: tabletDock,
          panel: { left: 16, right: 64, top: 205, bottom: 205 },
          panelMaxBottom: 205 + 768 - 166,
          gap: 8,
        }).offsetLeft,
      ).toBe(70);
    });

    it("moves the panel clear of a collapsed trigger it would cover", () => {
      expect(
        getStylesPanelPlacement({
          edge: "left",
          dock: { left: 16, right: 60, top: 64, bottom: 108 },
          panel: { left: 16, right: 64, top: 76, bottom: 300 },
          gap: 8,
        }).offsetLeft,
      ).toBe(52);
    });

    it("leaves the panel in place when the dock is above or beside it", () => {
      // collapsed trigger above the panel
      expect(
        getStylesPanelPlacement({
          edge: "left",
          dock: { left: 16, right: 60, top: 64, bottom: 108 },
          panel: { left: 16, right: 64, top: 205, bottom: 400 },
          gap: 8,
        }),
      ).toEqual({ offsetLeft: 0, offsetTop: 0, maxBottom: null });
      // toolbar docked right: the panel is already on the opposite side
      expect(
        getStylesPanelPlacement({
          edge: "right",
          dock: { left: 946, right: 1008, top: 143, bottom: 745 },
          panel: tabletPanel,
          gap: 8,
        }),
      ).toEqual({ offsetLeft: 0, offsetTop: 0, maxBottom: null });
    });

    it("moves the panel below a top toolbar and ends it above a bottom toolbar when they cross", () => {
      expect(
        getStylesPanelPlacement({
          edge: "top",
          dock: { left: 0, right: 600, top: 16, bottom: 76 },
          panel: { left: 16, right: 69, top: 60, bottom: 300 },
          gap: 8,
        }).offsetTop,
      ).toBe(24);
      expect(
        getStylesPanelPlacement({
          edge: "bottom",
          dock: { left: 0, right: 600, top: 680, bottom: 740 },
          panel: { left: 16, right: 69, top: 205, bottom: 205 },
          panelMaxBottom: 800,
          gap: 8,
        }).maxBottom,
      ).toBe(672);
    });

    it("does nothing while the dock or the panel is not laid out", () => {
      const zero = { left: 0, right: 0, top: 0, bottom: 0 };
      expect(
        getStylesPanelPlacement({ edge: "left", dock: zero, panel: zero }),
      ).toEqual({ offsetLeft: 0, offsetTop: 0, maxBottom: null });
      expect(
        getStylesPanelPlacement({
          edge: "left",
          dock: null,
          panel: tabletPanel,
        }),
      ).toEqual({ offsetLeft: 0, offsetTop: 0, maxBottom: null });
    });
  });
});

// review B1/S5 (0.30.23): a host slot takes room only when it draws something
describe("hasToolbarSlotContent", () => {
  it("counts what React draws, not the render function", () => {
    expect(hasToolbarSlotContent(null)).toBe(false);
    expect(hasToolbarSlotContent(undefined)).toBe(false);
    expect(hasToolbarSlotContent(false)).toBe(false);
    expect(hasToolbarSlotContent(true)).toBe(false);
    expect(hasToolbarSlotContent("")).toBe(false);
    expect(hasToolbarSlotContent(React.createElement("button"))).toBe(true);
    expect(hasToolbarSlotContent("Formula")).toBe(true);
  });
});
