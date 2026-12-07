import type { ToolbarEdge, ToolbarToolId } from "../types";
import type { ToolbarRect } from "./toolbarFit";

/**
 * sdamex: toolbar v2 (stage 1) -- eight places in the row, three of them are
 * groups. Pure logic, measured from the outside: the components feed it the
 * host's `toolbarConfig.tools` and DOM rectangles.
 *
 * Places: Selection (arrow, hand), Pen (pen, marker), Eraser, Shapes
 * (rectangle, ellipse, diamond, line, arrow), Text, Formula (host), Insert
 * (host; in "More" on a phone), More (laser, frame, lasso, tool lock,
 * panel settings).
 */
export type ToolbarPlaceId = Extract<
  ToolbarToolId,
  | "selection"
  | "freedraw"
  | "eraser"
  | "shapes"
  | "text"
  | "formula"
  | "insert"
  | "extra"
>;

export type ToolbarGroupId = "selection" | "freedraw" | "shapes";

/** Place order without a host config. */
export const TOOLBAR_PLACES: readonly ToolbarPlaceId[] = [
  "selection",
  "freedraw",
  "eraser",
  "shapes",
  "text",
  "formula",
  "insert",
  "extra",
];

/** Flat shapes behind "Other shapes", titled "Flat" there. */
export const TOOLBAR_FLAT_SHAPE_PRESETS: readonly string[] = [
  "triangle",
  "rightTriangle",
  "pentagon",
  "hexagon",
  "octagon",
  "trapezoid",
  "rightTrapezoid",
  "semicircle",
];

/** 3D solids behind "Other shapes", titled "3D" there. */
export const TOOLBAR_SOLID_SHAPE_PRESETS: readonly string[] = [
  "prism",
  "pyramid",
  "tetrahedron",
  "cylinder",
  "sphere",
  "cone",
  "triangularPrism",
  "bipyramid",
  "truncatedPyramid",
  "truncatedCone",
  "obliqueRectPrism",
  "obliqueTriPrism",
];

/** Shapes offered inside the shapes group behind "Other shapes". */
export const TOOLBAR_SHAPE_PRESETS: readonly string[] = [
  ...TOOLBAR_FLAT_SHAPE_PRESETS,
  ...TOOLBAR_SOLID_SHAPE_PRESETS,
];

/**
 * Smallest cell (px) of a phone row on a touch screen: cells grow to 44 px
 * when there is room (`flex: 0 1 44px`), 40 px lets the six phone places
 * stand in one row at 360 px with the 24 px grip and the 44 px collapse
 * button of the host.
 */
export const PHONE_TOOLBAR_MIN_ITEM_SIZE = 40;

/** localStorage key of the last tool of each group, per device class. */
export const TOOLBAR_GROUP_MEMORY_KEY = "excalidraw-toolbar-groups";

/** Delay (ms) of a long press on a group that opens it. */
export const TOOLBAR_GROUP_HOLD_MS = 450;

const PLACE_OF_CONFIG_ID: Partial<Record<ToolbarToolId, ToolbarPlaceId>> = {
  selection: "selection",
  hand: "selection",
  freedraw: "freedraw",
  eraser: "eraser",
  shapes: "shapes",
  linear: "shapes",
  text: "text",
  formula: "formula",
  insert: "insert",
  extra: "extra",
};

const ALL_CONFIG_IDS: readonly ToolbarToolId[] = [
  "lock",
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

export type ToolbarLayout = {
  /** Places of the row in display order ("extra" = the More menu). */
  places: ToolbarPlaceId[];
  /** Main items of each group, in display order (empty: not configured). */
  groups: Record<ToolbarGroupId, string[]>;
  /** The shapes group offers the other shape presets ("Other shapes"). */
  hasShapePresets: boolean;
  /** The tool lock is an item of More (it left the row in v2). */
  lockInExtra: boolean;
  /** Insert is an item of More (a phone). */
  insertInExtra: boolean;
};

/**
 * Folds the host's tool list (0.30.22 contract, unchanged) into the v2
 * places: "hand" and "selection" make the Selection group, "shapes" and
 * "linear" the Shapes group, "lock" moves into More. A place takes the
 * position of the first of its tools in the host's list. Host slots that
 * render nothing take no place (`hasFormula`, `hasInsert`).
 */
export const getToolbarLayout = ({
  tools,
  isPhone,
  hasFormula,
  hasInsert,
}: {
  tools?: readonly ToolbarToolId[] | null;
  isPhone: boolean;
  hasFormula: boolean;
  hasInsert: boolean;
}): ToolbarLayout => {
  const configured: readonly ToolbarToolId[] =
    tools && tools.length > 0 ? tools : ALL_CONFIG_IDS;
  const has = (id: ToolbarToolId) => configured.includes(id);

  const insertInExtra = isPhone && hasInsert && has("insert");
  // tool lock lives in "More" unconditionally (as laser, frame and lasso do),
  // regardless of whether the host's tools list includes "lock"
  const lockInExtra = true;

  const places: ToolbarPlaceId[] = [];
  for (const id of configured) {
    const place = PLACE_OF_CONFIG_ID[id];
    if (!place || places.includes(place)) {
      continue;
    }
    if (place === "formula" && !hasFormula) {
      continue;
    }
    if (place === "insert" && (!hasInsert || isPhone)) {
      continue;
    }
    places.push(place);
  }
  if (!places.includes("extra") && (insertInExtra || has("lock"))) {
    places.push("extra");
  }

  const selection: string[] = [];
  if (has("selection")) {
    selection.push("selection");
  }
  if (has("hand")) {
    selection.push("hand");
  }
  const shapes: string[] = [];
  if (has("shapes")) {
    shapes.push("rectangle", "ellipse", "diamond");
  }
  if (has("linear")) {
    shapes.push("line", "arrow");
  }

  return {
    places,
    groups: {
      selection,
      freedraw: has("freedraw") ? ["freedraw", "highlighter"] : [],
      shapes,
    },
    hasShapePresets: has("shapes"),
    lockInExtra,
    insertInExtra,
  };
};

const SHAPE_ITEMS: ReadonlySet<string> = new Set([
  "rectangle",
  "ellipse",
  "diamond",
  "line",
  "arrow",
  ...TOOLBAR_SHAPE_PRESETS,
]);

const EXTRA_TOOLS: ReadonlySet<string> = new Set([
  "lasso",
  "laser",
  "frame",
  "embeddable",
  "magicframe",
]);

/** The place of the row that holds a tool (its group or its button). */
export const getToolbarPlaceForTool = (
  toolType: string,
): ToolbarPlaceId | null => {
  if (toolType === "selection" || toolType === "hand") {
    return "selection";
  }
  if (toolType === "freedraw") {
    return "freedraw";
  }
  if (toolType === "eraser") {
    return "eraser";
  }
  if (SHAPE_ITEMS.has(toolType)) {
    return "shapes";
  }
  if (toolType === "text") {
    return "text";
  }
  if (toolType === "image") {
    return "insert";
  }
  if (EXTRA_TOOLS.has(toolType)) {
    return "extra";
  }
  return null;
};

/** The group and its item for a tool ("highlighter" = pen in marker mode). */
export const getToolbarGroupForTool = (
  toolType: string,
  isHighlighterMode: boolean,
): { group: ToolbarGroupId; item: string } | null => {
  if (toolType === "selection" || toolType === "hand") {
    return { group: "selection", item: toolType };
  }
  if (toolType === "freedraw") {
    return {
      group: "freedraw",
      item: isHighlighterMode ? "highlighter" : "freedraw",
    };
  }
  if (SHAPE_ITEMS.has(toolType)) {
    return { group: "shapes", item: toolType };
  }
  return null;
};

export type ToolbarGroupMemory = Partial<Record<ToolbarGroupId, string>>;

const GROUP_IDS: readonly ToolbarGroupId[] = [
  "selection",
  "freedraw",
  "shapes",
];

export const rememberToolbarGroupItem = (
  memory: ToolbarGroupMemory,
  group: ToolbarGroupId,
  item: string,
): ToolbarGroupMemory =>
  memory[group] === item ? memory : { ...memory, [group]: item };

/**
 * The tool a tap on a group takes: the remembered one if the group still
 * offers it (main items or `extraItems`, e.g. other shapes), else the first.
 */
export const resolveToolbarGroupItem = (
  group: ToolbarGroupId,
  memory: ToolbarGroupMemory,
  items: readonly string[],
  extraItems: readonly string[] = [],
): string => {
  const remembered = memory[group];
  if (
    remembered &&
    (items.includes(remembered) || extraItems.includes(remembered))
  ) {
    return remembered;
  }
  return items[0] ?? "";
};

const getStorage = (): Storage | null => {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
};

const readAll = (storage: Storage | null): Record<string, unknown> => {
  if (!storage) {
    return {};
  }
  try {
    const raw = storage.getItem(TOOLBAR_GROUP_MEMORY_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
};

/**
 * Last tool of each group on this device for a device class (phone, tablet,
 * desktop), as the host keeps its panel settings per device class.
 */
export const readToolbarGroupMemory = (
  deviceClass: string,
  storage: Storage | null = getStorage(),
): ToolbarGroupMemory => {
  const entry = readAll(storage)[deviceClass];
  const memory: ToolbarGroupMemory = {};
  if (!entry || typeof entry !== "object") {
    return memory;
  }
  for (const group of GROUP_IDS) {
    const value = (entry as Record<string, unknown>)[group];
    if (typeof value === "string" && value) {
      memory[group] = value;
    }
  }
  return memory;
};

export const writeToolbarGroupMemory = (
  deviceClass: string,
  memory: ToolbarGroupMemory,
  storage: Storage | null = getStorage(),
) => {
  if (!storage) {
    return;
  }
  try {
    const all = readAll(storage);
    all[deviceClass] = memory;
    storage.setItem(TOOLBAR_GROUP_MEMORY_KEY, JSON.stringify(all));
  } catch {
    // private mode or a full storage: the memory lives until the reload
  }
};

export type ToolbarGroupTap = "activate" | "open" | "close";

/**
 * A tap on a group button: the group's tool when another tool is active,
 * the group opens when its tool is already active, an open group closes.
 */
export const getToolbarGroupTap = ({
  isActive,
  isOpen,
}: {
  isActive: boolean;
  isOpen: boolean;
}): ToolbarGroupTap => (isOpen ? "close" : isActive ? "open" : "activate");

export type ToolbarGroupOrientation = "column" | "row";

/** A side panel opens a group as a column, a top or bottom panel as a row. */
export const getToolbarGroupOrientation = (
  edge: ToolbarEdge,
): ToolbarGroupOrientation =>
  edge === "left" || edge === "right" ? "column" : "row";

export type ToolbarFlyoutSide = "top" | "bottom" | "left" | "right";

export type ToolbarFlyoutPlacement = {
  /** Viewport x and y of the flyout's top-left corner. */
  left: number;
  top: number;
  /** Room (px) the flyout may take before it would leave the bounds. */
  maxWidth: number;
  maxHeight: number;
  /** Side of the panel the flyout stands on (the canvas side). */
  side: ToolbarFlyoutSide;
  orientation: ToolbarGroupOrientation;
};

/** Space (px) between the panel and an open group or the second level. */
export const TOOLBAR_FLYOUT_GAP = 8;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));

/**
 * Where an open group or the second level (properties) stands: at the panel,
 * on the canvas side, opposite the tool it belongs to.
 *
 * - Panel at the left edge: right of the panel, top at the tool; near the
 *   bottom of the bounds it moves up, inside.
 * - Right edge: left of the panel, the same along the column.
 * - Top edge: under the panel, starting at the tool; near the side of the
 *   bounds it moves inside.
 * - Bottom edge: above the panel, the same along the row.
 *
 * `dock` is the panel's island, `anchor` the tool's button, `size` the
 * flyout's own size, `bounds` the area it must stay in (viewport px).
 */
export const getToolbarFlyoutPlacement = ({
  edge,
  dock,
  anchor,
  size,
  bounds,
  gap = TOOLBAR_FLYOUT_GAP,
}: {
  edge: ToolbarEdge;
  dock: ToolbarRect;
  anchor: ToolbarRect;
  size: { width: number; height: number };
  bounds: ToolbarRect;
  gap?: number;
}): ToolbarFlyoutPlacement => {
  const orientation = getToolbarGroupOrientation(edge);
  const width = Math.max(0, size.width);
  const height = Math.max(0, size.height);

  if (orientation === "column") {
    const maxHeight = Math.max(0, bounds.bottom - bounds.top);
    const top = clamp(anchor.top, bounds.top, bounds.bottom - height);
    if (edge === "right") {
      const left = Math.max(bounds.left, dock.left - gap - width);
      return {
        left: Math.round(left),
        top: Math.round(Math.max(bounds.top, top)),
        maxWidth: Math.max(0, Math.floor(dock.left - gap - bounds.left)),
        maxHeight: Math.floor(maxHeight),
        side: "left",
        orientation,
      };
    }
    const left = dock.right + gap;
    return {
      left: Math.round(left),
      top: Math.round(Math.max(bounds.top, top)),
      maxWidth: Math.max(0, Math.floor(bounds.right - left)),
      maxHeight: Math.floor(maxHeight),
      side: "right",
      orientation,
    };
  }

  const maxWidth = Math.max(0, bounds.right - bounds.left);
  // a row that fits the panel stays within the panel's edges; a wider one may
  // use the screen beyond them
  const fitsDock = width <= dock.right - dock.left;
  const rowLeft = fitsDock ? Math.max(bounds.left, dock.left) : bounds.left;
  const rowRight = fitsDock ? Math.min(bounds.right, dock.right) : bounds.right;
  const left = Math.max(
    bounds.left,
    clamp(anchor.left, rowLeft, rowRight - width),
  );
  if (edge === "top") {
    const top = dock.bottom + gap;
    return {
      left: Math.round(left),
      top: Math.round(top),
      maxWidth: Math.floor(maxWidth),
      maxHeight: Math.max(0, Math.floor(bounds.bottom - top)),
      side: "bottom",
      orientation,
    };
  }
  const maxHeight = Math.max(0, dock.top - gap - bounds.top);
  const top = Math.max(bounds.top, dock.top - gap - height);
  return {
    left: Math.round(left),
    top: Math.round(top),
    maxWidth: Math.floor(maxWidth),
    maxHeight: Math.floor(maxHeight),
    side: "top",
    orientation,
  };
};

/** Space (px) an open group or the second level keeps from the screen edge. */
export const TOOLBAR_FLYOUT_SCREEN_INSET = 8;

/**
 * Area an open group or the second level stays in: the editor container
 * inset by 8 px (the window if the container has no size yet, as in jsdom).
 */
export const getToolbarFlyoutBounds = (
  containerRect: ToolbarRect | null | undefined,
  inset = TOOLBAR_FLYOUT_SCREEN_INSET,
): ToolbarRect => {
  const hasArea =
    !!containerRect &&
    containerRect.right - containerRect.left > 0 &&
    containerRect.bottom - containerRect.top > 0;
  const rect: ToolbarRect = hasArea
    ? containerRect!
    : {
        left: 0,
        top: 0,
        right: typeof window !== "undefined" ? window.innerWidth : 0,
        bottom: typeof window !== "undefined" ? window.innerHeight : 0,
      };
  return {
    left: rect.left + inset,
    top: rect.top + inset,
    right: rect.right - inset,
    bottom: rect.bottom - inset,
  };
};

/**
 * Arrow keys inside an open group: next and previous item along either
 * axis (a column and a row answer the same keys), Home and End; wraps.
 */
export const getNextToolbarGroupIndex = (
  index: number,
  key: string,
  count: number,
): number | null => {
  if (count <= 0) {
    return null;
  }
  switch (key) {
    case "ArrowDown":
    case "ArrowRight":
      return (index + 1) % count;
    case "ArrowUp":
    case "ArrowLeft":
      return (index - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
};
