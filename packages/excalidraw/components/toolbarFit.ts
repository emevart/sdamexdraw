import type React from "react";

import type { ToolbarEdge, ToolbarInsets, ToolbarToolId } from "../types";

/**
 * Default priority order for toolbar tools: highest priority first (kept
 * visible longest), lowest priority last (moved into "extra tools" first
 * when horizontal or vertical space runs out).
 */
export const TOOLBAR_TOOL_PRIORITY: readonly ToolbarToolId[] = [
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
];

const SHAPE_TOOL_TYPES: ReadonlySet<string> = new Set([
  "rectangle",
  "diamond",
  "ellipse",
  "triangle",
  "rightTriangle",
  "pentagon",
  "hexagon",
  "octagon",
  "semicircle",
  "trapezoid",
  "rightTrapezoid",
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
]);

const EXTRA_TOOL_TYPES: ReadonlySet<string> = new Set([
  "frame",
  "embeddable",
  "laser",
  "magicframe",
]);

/** Maps an active Excalidraw tool type string to its ToolbarToolId slot. */
export const getActiveToolbarToolId = (
  activeToolType: string,
): ToolbarToolId | null => {
  if (activeToolType === "hand") {
    return "hand";
  }
  if (activeToolType === "selection" || activeToolType === "lasso") {
    return "selection";
  }
  if (activeToolType === "freedraw") {
    return "freedraw";
  }
  if (activeToolType === "eraser") {
    return "eraser";
  }
  if (SHAPE_TOOL_TYPES.has(activeToolType)) {
    return "shapes";
  }
  if (activeToolType === "line" || activeToolType === "arrow") {
    return "linear";
  }
  if (activeToolType === "text") {
    return "text";
  }
  if (activeToolType === "image") {
    return "insert";
  }
  if (EXTRA_TOOL_TYPES.has(activeToolType)) {
    return "extra";
  }
  return null;
};

export const isVerticalToolbarEdge = (edge?: ToolbarEdge): boolean =>
  edge === "left" || edge === "right";

/**
 * Whether a host render prop (`renderStart`, `renderEnd`,
 * `renderToolbarExtra`, `renderToolbarInsert`) returned something React
 * draws. A slot takes room in the toolbar only then: SdamEx passes
 * `renderEnd` on desktop and returns `null` while the toolbar is not
 * collapsible, and `renderToolbarExtra` returns `null` on a phone.
 */
export const hasToolbarSlotContent = (node: React.ReactNode): boolean =>
  node !== null &&
  node !== undefined &&
  typeof node !== "boolean" &&
  node !== "";

export const getToolbarPopoverSide = (
  edge: ToolbarEdge,
): "top" | "bottom" | "left" | "right" => {
  switch (edge) {
    case "left":
      return "right";
    case "right":
      return "left";
    case "top":
      return "bottom";
    case "bottom":
    default:
      return "top";
  }
};

export const buildToolbarInsetStyle = (
  insets?: ToolbarInsets,
): React.CSSProperties => {
  const style: Record<string, string> = {};
  if (!insets) {
    return style;
  }
  if (typeof insets.top === "number" && Number.isFinite(insets.top)) {
    style["--toolbar-top-inset"] = `${Math.max(0, insets.top)}px`;
  }
  if (typeof insets.bottom === "number" && Number.isFinite(insets.bottom)) {
    style["--toolbar-bottom-inset"] = `${Math.max(0, insets.bottom)}px`;
  }
  if (typeof insets.left === "number" && Number.isFinite(insets.left)) {
    style["--toolbar-left-inset"] = `${Math.max(0, insets.left)}px`;
  }
  if (typeof insets.right === "number" && Number.isFinite(insets.right)) {
    style["--toolbar-right-inset"] = `${Math.max(0, insets.right)}px`;
  }
  return style as React.CSSProperties;
};

export type FitToolbarToolsParams = {
  /** Configured tools in display order (may include "extra"). */
  tools: readonly ToolbarToolId[];
  /**
   * Available main-axis space (px) for the tool buttons + extra trigger
   * (already excluding start/end slots, padding, and fixed chrome).
   * Non-positive or non-finite values skip overflow fitting.
   */
  availableSize: number;
  /** Main-axis size (px) of a single tool button. */
  itemSize: number;
  /** Main-axis gap (px) between adjacent buttons. */
  gap?: number;
  /** Main-axis size (px) of the "extra tools" trigger (defaults to itemSize). */
  extraSize?: number;
  /** Active tool's slot ID; pinned visible whenever at least 1 slot fits. */
  activeToolId?: ToolbarToolId | null;
  /** Priority order from highest (kept longest) to lowest (overflowed first). */
  priority?: readonly ToolbarToolId[];
};

export type FitToolbarToolsResult = {
  /** Primary tools kept directly in the toolbar, in original display order. */
  visibleTools: ToolbarToolId[];
  /** Tools moved into the "extra tools" overflow menu, in original display order. */
  overflowTools: ToolbarToolId[];
  /** Whether the "extra tools" trigger should be shown. */
  showExtra: boolean;
};

const computeTotalSize = (
  primaryCount: number,
  includeExtra: boolean,
  itemSize: number,
  extraSize: number,
  gap: number,
): number => {
  const totalCount = primaryCount + (includeExtra ? 1 : 0);
  if (totalCount === 0) {
    return 0;
  }
  return (
    primaryCount * itemSize +
    (includeExtra ? extraSize : 0) +
    Math.max(0, totalCount - 1) * gap
  );
};

/**
 * Decides which toolbar tools remain visible in the main bar and which move
 * into the "extra tools" menu based on measured main-axis space.
 *
 * Invariants:
 * - Preserves the original configured display order for both visible and
 *   overflow lists.
 * - Drops lowest-priority tools first.
 * - Keeps the active tool visible whenever at least one primary slot fits.
 * - Shows the "extra" trigger whenever any tool overflows (or when "extra" was
 *   configured in `tools`).
 */
export const fitToolbarTools = ({
  tools,
  availableSize,
  itemSize,
  gap = 0,
  extraSize = itemSize,
  activeToolId = null,
  priority = TOOLBAR_TOOL_PRIORITY,
}: FitToolbarToolsParams): FitToolbarToolsResult => {
  const hasConfiguredExtra = tools.includes("extra");
  const primaryTools = tools.filter((id) => id !== "extra");

  if (
    !Number.isFinite(availableSize) ||
    availableSize <= 0 ||
    !Number.isFinite(itemSize) ||
    itemSize <= 0
  ) {
    return {
      visibleTools: [...primaryTools],
      overflowTools: [],
      showExtra: hasConfiguredExtra,
    };
  }

  const safeGap = Math.max(0, Number.isFinite(gap) ? gap : 0);
  const safeExtraSize =
    Number.isFinite(extraSize) && extraSize > 0 ? extraSize : itemSize;

  if (
    computeTotalSize(
      primaryTools.length,
      hasConfiguredExtra,
      itemSize,
      safeExtraSize,
      safeGap,
    ) <= availableSize
  ) {
    return {
      visibleTools: [...primaryTools],
      overflowTools: [],
      showExtra: hasConfiguredExtra,
    };
  }

  // Overflow is required: reserve space for the "extra" trigger so overflowed
  // tools remain reachable.
  const stride = itemSize + safeGap;
  const maxVisible =
    availableSize < safeExtraSize
      ? 0
      : Math.min(
          primaryTools.length,
          Math.max(0, Math.floor((availableSize - safeExtraSize) / stride)),
        );

  if (maxVisible === 0) {
    return {
      visibleTools: [],
      overflowTools: [...primaryTools],
      showExtra: true,
    };
  }

  const keepSet = new Set<ToolbarToolId>();
  if (
    activeToolId &&
    activeToolId !== "extra" &&
    primaryTools.includes(activeToolId)
  ) {
    keepSet.add(activeToolId);
  }

  const priorityRank = (id: ToolbarToolId): number => {
    const idx = priority.indexOf(id);
    return idx === -1 ? priority.length : idx;
  };

  const rankedCandidates = primaryTools
    .map((id, index) => ({ id, index, rank: priorityRank(id) }))
    .filter((entry) => !keepSet.has(entry.id))
    .sort((a, b) => a.rank - b.rank || a.index - b.index);

  for (const candidate of rankedCandidates) {
    if (keepSet.size >= maxVisible) {
      break;
    }
    keepSet.add(candidate.id);
  }

  const visibleTools = primaryTools.filter((id) => keepSet.has(id));
  const overflowTools = primaryTools.filter((id) => !keepSet.has(id));

  return {
    visibleTools,
    overflowTools,
    showExtra: true,
  };
};

/** Viewport rectangle (px), as from `getBoundingClientRect()`. */
export type ToolbarRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type StylesPanelPlacement = {
  /** Shift (px) to the right, clear of a toolbar docked at the left edge. */
  offsetLeft: number;
  /** Shift (px) down, clear of a toolbar docked at the top edge. */
  offsetTop: number;
  /** Viewport y the panel must end above (toolbar docked at the bottom). */
  maxBottom: number | null;
};

/** Space (px) between the docked toolbar and the styles panel. */
export const STYLES_PANEL_DOCK_GAP = 8;

/**
 * The styles panel limited above a bottom toolbar keeps at least one touch
 * button (it scrolls): on a very low window it must not shrink to nothing.
 */
export const STYLES_PANEL_MIN_HEIGHT = 44;

const hasArea = (rect: ToolbarRect) =>
  rect.right - rect.left > 0 && rect.bottom - rect.top > 0;

/**
 * Where the styles (properties) panel of the active tool or selection goes so
 * that it never sits under the docked toolbar or its collapsed trigger
 * (desktop and tablet; on a phone the properties live inside the toolbar).
 *
 * `panel` is the panel column at its natural, unshifted place. The panel is
 * anchored at its top-left corner and grows down to `panelMaxBottom`, so an
 * empty column is moved up front, before its content appears.
 *
 * Docked left the panel moves right of the dock, docked at the top it moves
 * below it, docked at the bottom it ends above it. Docked right the panel is
 * already on the opposite side and stays.
 */
export const getStylesPanelPlacement = ({
  edge,
  dock,
  panel,
  panelMaxBottom,
  gap = STYLES_PANEL_DOCK_GAP,
}: {
  edge: ToolbarEdge;
  dock: ToolbarRect | null | undefined;
  panel: ToolbarRect | null | undefined;
  panelMaxBottom?: number;
  gap?: number;
}): StylesPanelPlacement => {
  const none: StylesPanelPlacement = {
    offsetLeft: 0,
    offsetTop: 0,
    maxBottom: null,
  };
  if (!dock || !panel || !hasArea(dock) || panel.right - panel.left <= 0) {
    return none;
  }

  const panelBottom = Math.max(panel.bottom, panelMaxBottom ?? panel.bottom);
  const crossesX =
    dock.left < panel.right + gap && dock.right + gap > panel.left;
  const crossesY =
    dock.top < panelBottom + gap && dock.bottom + gap > panel.top;
  if (!crossesX || !crossesY) {
    return none;
  }

  switch (edge) {
    case "left":
      return {
        ...none,
        offsetLeft: Math.max(0, Math.ceil(dock.right + gap - panel.left)),
      };
    case "top":
      return {
        ...none,
        offsetTop: Math.max(0, Math.ceil(dock.bottom + gap - panel.top)),
      };
    case "bottom":
      return { ...none, maxBottom: Math.floor(dock.top - gap) };
    case "right":
    default:
      return none;
  }
};
