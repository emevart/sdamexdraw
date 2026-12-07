import { fitToolbarTools } from "../components/toolbarFit";
import {
  PHONE_TOOLBAR_MIN_ITEM_SIZE,
  TOOLBAR_GROUP_MEMORY_KEY,
  TOOLBAR_SHAPE_PRESETS,
  getNextToolbarGroupIndex,
  getToolbarFlyoutPlacement,
  getToolbarGroupForTool,
  getToolbarGroupOrientation,
  getToolbarGroupTap,
  getToolbarLayout,
  getToolbarPlaceForTool,
  readToolbarGroupMemory,
  rememberToolbarGroupItem,
  resolveToolbarGroupItem,
  writeToolbarGroupMemory,
} from "../components/toolbarGroups";

import type { ToolbarToolId } from "../types";

// SdamEx defaults (board-panel-settings.ts, 0.30.22 contract)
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
const PHONE_TOOLS: ToolbarToolId[] = [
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

const memoryStorage = (): Storage => {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => (data.has(key) ? data.get(key)! : null),
    key: (index) => Array.from(data.keys())[index] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
    setItem: (key, value) => {
      data.set(key, String(value));
    },
  };
};

describe("getToolbarLayout: eight places", () => {
  it("folds the host's tablet tools into eight places", () => {
    const layout = getToolbarLayout({
      tools: TABLET_TOOLS,
      isPhone: false,
      hasFormula: true,
      hasInsert: true,
    });
    expect(layout.places).toEqual([
      "selection",
      "freedraw",
      "eraser",
      "shapes",
      "text",
      "formula",
      "insert",
      "extra",
    ]);
    expect(layout.groups.selection).toEqual(["selection", "hand"]);
    expect(layout.groups.freedraw).toEqual(["freedraw", "highlighter"]);
    expect(layout.groups.shapes).toEqual([
      "rectangle",
      "ellipse",
      "diamond",
      "line",
      "arrow",
    ]);
    expect(layout.hasShapePresets).toBe(true);
    // tool lock is always in "More", even when "lock" is omitted from tools
    expect(layout.lockInExtra).toBe(true);
    expect(layout.insertInExtra).toBe(false);
  });

  it("moves the lock out of the row into More", () => {
    const layout = getToolbarLayout({
      tools: ["lock", "selection", "freedraw", "extra"],
      isPhone: false,
      hasFormula: false,
      hasInsert: false,
    });
    expect(layout.places).toEqual(["selection", "freedraw", "extra"]);
    expect(layout.lockInExtra).toBe(true);
  });

  it("uses the eight places and keeps the lock in More without a config", () => {
    const layout = getToolbarLayout({
      tools: null,
      isPhone: false,
      hasFormula: true,
      hasInsert: true,
    });
    expect(layout.places).toEqual([
      "selection",
      "freedraw",
      "eraser",
      "shapes",
      "text",
      "formula",
      "insert",
      "extra",
    ]);
    expect(layout.lockInExtra).toBe(true);
  });

  it("moves Insert into More on a phone", () => {
    const layout = getToolbarLayout({
      tools: PHONE_TOOLS,
      isPhone: true,
      hasFormula: false,
      hasInsert: true,
    });
    expect(layout.places).toEqual([
      "selection",
      "freedraw",
      "eraser",
      "shapes",
      "text",
      "extra",
    ]);
    expect(layout.insertInExtra).toBe(true);
  });

  it("keeps More on a phone for Insert even if the host left it out", () => {
    const layout = getToolbarLayout({
      tools: ["selection", "freedraw", "insert"],
      isPhone: true,
      hasFormula: false,
      hasInsert: true,
    });
    expect(layout.places).toEqual(["selection", "freedraw", "extra"]);
    expect(layout.insertInExtra).toBe(true);
  });

  it("leaves out host slots that render nothing", () => {
    const layout = getToolbarLayout({
      tools: TABLET_TOOLS,
      isPhone: false,
      hasFormula: false,
      hasInsert: false,
    });
    expect(layout.places).not.toContain("formula");
    expect(layout.places).not.toContain("insert");
    expect(layout.insertInExtra).toBe(false);
  });

  it("keeps the host's order of places and group members it configured", () => {
    const layout = getToolbarLayout({
      tools: ["text", "linear", "hand", "eraser"],
      isPhone: false,
      hasFormula: false,
      hasInsert: false,
    });
    expect(layout.places).toEqual(["text", "shapes", "selection", "eraser"]);
    expect(layout.groups.selection).toEqual(["hand"]);
    expect(layout.groups.shapes).toEqual(["line", "arrow"]);
    expect(layout.hasShapePresets).toBe(false);
  });
});

describe("places and groups of a tool", () => {
  it("maps every tool to its place", () => {
    expect(getToolbarPlaceForTool("selection")).toBe("selection");
    expect(getToolbarPlaceForTool("hand")).toBe("selection");
    expect(getToolbarPlaceForTool("freedraw")).toBe("freedraw");
    expect(getToolbarPlaceForTool("eraser")).toBe("eraser");
    expect(getToolbarPlaceForTool("rectangle")).toBe("shapes");
    expect(getToolbarPlaceForTool("arrow")).toBe("shapes");
    expect(getToolbarPlaceForTool("cone")).toBe("shapes");
    expect(getToolbarPlaceForTool("text")).toBe("text");
    expect(getToolbarPlaceForTool("image")).toBe("insert");
    expect(getToolbarPlaceForTool("lasso")).toBe("extra");
    expect(getToolbarPlaceForTool("laser")).toBe("extra");
    expect(getToolbarPlaceForTool("frame")).toBe("extra");
  });

  it("names the group item of a tool, the marker included", () => {
    expect(getToolbarGroupForTool("hand", false)).toEqual({
      group: "selection",
      item: "hand",
    });
    expect(getToolbarGroupForTool("freedraw", true)).toEqual({
      group: "freedraw",
      item: "highlighter",
    });
    expect(getToolbarGroupForTool("freedraw", false)).toEqual({
      group: "freedraw",
      item: "freedraw",
    });
    expect(getToolbarGroupForTool("cone", false)).toEqual({
      group: "shapes",
      item: "cone",
    });
    expect(getToolbarGroupForTool("eraser", false)).toBeNull();
    expect(getToolbarGroupForTool("lasso", false)).toBeNull();
  });

  it("lists the other shape presets for the shapes group", () => {
    expect(TOOLBAR_SHAPE_PRESETS).toContain("triangle");
    expect(TOOLBAR_SHAPE_PRESETS).toContain("cone");
    expect(TOOLBAR_SHAPE_PRESETS).not.toContain("rectangle");
    expect(TOOLBAR_SHAPE_PRESETS).not.toContain("line");
  });
});

describe("last tool of a group", () => {
  it("remembers the last item and resolves it on a tap", () => {
    let memory = rememberToolbarGroupItem({}, "freedraw", "highlighter");
    expect(
      resolveToolbarGroupItem("freedraw", memory, ["freedraw", "highlighter"]),
    ).toBe("highlighter");
    // the same item again does not make a new object (no extra render)
    expect(rememberToolbarGroupItem(memory, "freedraw", "highlighter")).toBe(
      memory,
    );
    memory = rememberToolbarGroupItem(memory, "shapes", "cone");
    expect(
      resolveToolbarGroupItem(
        "shapes",
        memory,
        ["rectangle", "ellipse"],
        TOOLBAR_SHAPE_PRESETS,
      ),
    ).toBe("cone");
  });

  it("falls back to the first item when the remembered one is not offered", () => {
    const memory = { selection: "hand" };
    expect(resolveToolbarGroupItem("selection", memory, ["selection"])).toBe(
      "selection",
    );
    expect(resolveToolbarGroupItem("shapes", {}, ["line", "arrow"])).toBe(
      "line",
    );
  });

  it("keeps the memory per device class, as the panel settings", () => {
    const storage = memoryStorage();
    writeToolbarGroupMemory("tablet", { freedraw: "highlighter" }, storage);
    writeToolbarGroupMemory("phone", { shapes: "ellipse" }, storage);
    expect(readToolbarGroupMemory("tablet", storage)).toEqual({
      freedraw: "highlighter",
    });
    expect(readToolbarGroupMemory("phone", storage)).toEqual({
      shapes: "ellipse",
    });
    expect(readToolbarGroupMemory("desktop", storage)).toEqual({});
    expect(JSON.parse(storage.getItem(TOOLBAR_GROUP_MEMORY_KEY)!)).toEqual({
      tablet: { freedraw: "highlighter" },
      phone: { shapes: "ellipse" },
    });
  });

  it("drops broken or foreign values from the stored memory", () => {
    const storage = memoryStorage();
    storage.setItem(TOOLBAR_GROUP_MEMORY_KEY, "{not json");
    expect(readToolbarGroupMemory("tablet", storage)).toEqual({});
    storage.setItem(
      TOOLBAR_GROUP_MEMORY_KEY,
      JSON.stringify({ tablet: { freedraw: 7, shapes: "ellipse", foo: "x" } }),
    );
    expect(readToolbarGroupMemory("tablet", storage)).toEqual({
      shapes: "ellipse",
    });
    expect(readToolbarGroupMemory("tablet", null)).toEqual({});
  });
});

describe("tap on a group", () => {
  it("activates, then opens, then closes", () => {
    expect(getToolbarGroupTap({ isActive: false, isOpen: false })).toBe(
      "activate",
    );
    expect(getToolbarGroupTap({ isActive: true, isOpen: false })).toBe("open");
    expect(getToolbarGroupTap({ isActive: true, isOpen: true })).toBe("close");
    expect(getToolbarGroupTap({ isActive: false, isOpen: true })).toBe("close");
  });
});

describe("direction of a group and of the second level", () => {
  it("opens a column beside a side panel and a row at the top or bottom", () => {
    expect(getToolbarGroupOrientation("left")).toBe("column");
    expect(getToolbarGroupOrientation("right")).toBe("column");
    expect(getToolbarGroupOrientation("top")).toBe("row");
    expect(getToolbarGroupOrientation("bottom")).toBe("row");
  });

  const bounds = { left: 8, top: 8, right: 1016, bottom: 760 };
  // a 62 px column at the left edge, the group button at y 200
  const leftDock = { left: 16, top: 96, right: 78, bottom: 566 };
  const anchor = { left: 25, top: 200, right: 69, bottom: 244 };

  it("left panel: the column stands right of the panel, top at the button", () => {
    const placement = getToolbarFlyoutPlacement({
      edge: "left",
      dock: leftDock,
      anchor,
      size: { width: 56, height: 104 },
      bounds,
    });
    expect(placement.side).toBe("right");
    expect(placement.orientation).toBe("column");
    expect(placement.left).toBe(78 + 8);
    expect(placement.top).toBe(200);
  });

  it("left panel: near the bottom edge the column moves up, inside", () => {
    const placement = getToolbarFlyoutPlacement({
      edge: "left",
      dock: leftDock,
      anchor: { left: 25, top: 700, right: 69, bottom: 744 },
      size: { width: 56, height: 248 },
      bounds,
    });
    expect(placement.top).toBe(760 - 248);
    expect(placement.top + 248).toBeLessThanOrEqual(bounds.bottom);
  });

  it("right panel: the column stands left of the panel", () => {
    const placement = getToolbarFlyoutPlacement({
      edge: "right",
      dock: { left: 946, top: 96, right: 1008, bottom: 566 },
      anchor: { left: 955, top: 150, right: 999, bottom: 194 },
      size: { width: 56, height: 104 },
      bounds,
    });
    expect(placement.side).toBe("left");
    expect(placement.left).toBe(946 - 8 - 56);
    expect(placement.top).toBe(150);
  });

  it("bottom panel: the row stands above the panel, inside the screen", () => {
    const placement = getToolbarFlyoutPlacement({
      edge: "bottom",
      dock: { left: 8, top: 700, right: 352, bottom: 754 },
      anchor: { left: 300, top: 705, right: 344, bottom: 749 },
      size: { width: 240, height: 56 },
      bounds: { left: 8, top: 8, right: 352, bottom: 836 },
    });
    expect(placement.side).toBe("top");
    expect(placement.orientation).toBe("row");
    expect(placement.top).toBe(700 - 8 - 56);
    // starts at the button, moved left so that it ends inside the screen
    expect(placement.left).toBe(352 - 240);
    expect(placement.maxHeight).toBe(700 - 8 - 8);
  });

  it("bottom panel on a 360 px phone: a row narrower than the panel ends at the panel's edge", () => {
    // the panel is inset from the screen edge more than the screen margin
    const placement = getToolbarFlyoutPlacement({
      edge: "bottom",
      dock: { left: 14, top: 709, right: 346, bottom: 764 },
      anchor: { left: 70, top: 715, right: 114, bottom: 759 },
      size: { width: 282, height: 52 },
      bounds: { left: 8, top: 8, right: 352, bottom: 772 },
    });
    expect(placement.left).toBe(346 - 282);
    expect(placement.left + 282).toBeLessThanOrEqual(346);
  });

  it("a row wider than the panel may use the screen beyond it", () => {
    const placement = getToolbarFlyoutPlacement({
      edge: "bottom",
      dock: { left: 100, top: 700, right: 300, bottom: 754 },
      anchor: { left: 250, top: 705, right: 294, bottom: 749 },
      size: { width: 240, height: 56 },
      bounds: { left: 8, top: 8, right: 352, bottom: 836 },
    });
    expect(placement.left).toBe(352 - 240);
  });

  it("top panel: the row stands under the panel", () => {
    const placement = getToolbarFlyoutPlacement({
      edge: "top",
      dock: { left: 300, top: 16, right: 760, bottom: 70 },
      anchor: { left: 400, top: 21, right: 444, bottom: 65 },
      size: { width: 200, height: 56 },
      bounds,
    });
    expect(placement.side).toBe("bottom");
    expect(placement.top).toBe(70 + 8);
    expect(placement.left).toBe(400);
    expect(placement.maxHeight).toBe(760 - 78);
  });

  it("limits a column taller than the band to the band", () => {
    const placement = getToolbarFlyoutPlacement({
      edge: "left",
      dock: leftDock,
      anchor,
      size: { width: 56, height: 2000 },
      bounds,
    });
    expect(placement.top).toBe(8);
    expect(placement.maxHeight).toBe(752);
  });
});

describe("arrow keys inside an open group", () => {
  it("moves along the items and wraps around", () => {
    expect(getNextToolbarGroupIndex(0, "ArrowDown", 3)).toBe(1);
    expect(getNextToolbarGroupIndex(0, "ArrowRight", 3)).toBe(1);
    expect(getNextToolbarGroupIndex(2, "ArrowDown", 3)).toBe(0);
    expect(getNextToolbarGroupIndex(0, "ArrowUp", 3)).toBe(2);
    expect(getNextToolbarGroupIndex(1, "ArrowLeft", 3)).toBe(0);
    expect(getNextToolbarGroupIndex(1, "Home", 3)).toBe(0);
    expect(getNextToolbarGroupIndex(1, "End", 3)).toBe(2);
    expect(getNextToolbarGroupIndex(1, "Tab", 3)).toBeNull();
    expect(getNextToolbarGroupIndex(0, "ArrowDown", 0)).toBeNull();
  });
});

describe("one phone row without overflow", () => {
  // measured in 0.30.23 (Playwright, 360/390/430 x 844): the row is 322, 352
  // and 392 px wide; minus 2 x 2 px padding, the 24 px grip and the 44 px
  // collapse button the places get 250, 280 and 320 px
  it.each([
    [360, 250],
    [390, 280],
    [430, 320],
  ])("keeps the six phone places in the row at %i px", (_width, available) => {
    const layout = getToolbarLayout({
      tools: PHONE_TOOLS,
      isPhone: true,
      hasFormula: false,
      hasInsert: true,
    });
    const fit = fitToolbarTools({
      tools: layout.places,
      availableSize: available,
      itemSize: PHONE_TOOLBAR_MIN_ITEM_SIZE,
      gap: 0,
      activeToolId: "selection",
    });
    expect(fit.overflowTools).toEqual([]);
    expect(fit.visibleTools).toHaveLength(5);
    expect(fit.showExtra).toBe(true);
  });
});
