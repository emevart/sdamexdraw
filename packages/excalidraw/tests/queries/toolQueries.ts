import { queries, buildQueries, fireEvent } from "@testing-library/react";

import { TOOL_TYPE } from "@excalidraw/common";

import type { ToolType } from "@excalidraw/excalidraw/types";

import {
  TOOLBAR_SHAPE_PRESETS,
  getToolbarGroupForTool,
} from "../../components/toolbarGroups";

const EXTRA_MENU_TOOLS = new Set<string>([
  "lock",
  "laser",
  "frame",
  "lasso",
  "embeddable",
  "magicframe",
]);

const queryToolElements = (
  container: HTMLElement,
  testId: string,
): HTMLElement[] => {
  const inContainer = queries.queryAllByTestId(container, testId);
  if (inContainer.length > 0) {
    return inContainer;
  }
  // Radix DropdownMenu portals into document.body
  if (container !== document.body) {
    return queries.queryAllByTestId(document.body, testId);
  }
  return [];
};

export const openToolbarGroupForTool = (
  container: HTMLElement,
  tool: string,
): HTMLElement | null => {
  const groupInfo = getToolbarGroupForTool(tool, false);
  if (!groupInfo) {
    return null;
  }
  const trigger = container.querySelector<HTMLElement>(
    `[data-testid="toolbar-${groupInfo.group}"]`,
  );
  if (!trigger) {
    return null;
  }
  if (trigger.getAttribute("data-expanded") !== "true") {
    fireEvent.click(trigger);
    if (trigger.getAttribute("data-expanded") !== "true") {
      fireEvent.click(trigger);
    }
  }
  if (TOOLBAR_SHAPE_PRESETS.includes(tool)) {
    const moreBtn = container.querySelector<HTMLElement>(
      '[data-testid="toolbar-more-shapes"]',
    );
    if (moreBtn && moreBtn.getAttribute("aria-expanded") !== "true") {
      fireEvent.click(moreBtn);
    }
  }
  return trigger;
};

export const openExtraToolsMenu = (
  container: HTMLElement,
): HTMLElement | null => {
  const extraTrigger = container.querySelector<HTMLElement>(
    '[data-testid="toolbar-extra"]',
  );
  if (!extraTrigger) {
    return null;
  }
  if (extraTrigger.getAttribute("aria-expanded") !== "true") {
    fireEvent.click(extraTrigger);
  }
  return extraTrigger;
};

const _queryAllByToolName = (
  container: HTMLElement,
  tool: ToolType | "lock",
) => {
  const toolTitle = tool === "lock" ? "lock" : TOOL_TYPE[tool];
  return queryToolElements(container, `toolbar-${toolTitle}`);
};

const _getAllByToolName = (container: HTMLElement, tool: ToolType | "lock") => {
  const toolTitle = tool === "lock" ? "lock" : TOOL_TYPE[tool];
  const testId = `toolbar-${toolTitle}`;

  const direct = queryToolElements(container, testId);
  if (direct.length > 0) {
    return direct;
  }

  if (EXTRA_MENU_TOOLS.has(toolTitle)) {
    openExtraToolsMenu(container);
    const inExtra = queryToolElements(container, testId);
    if (inExtra.length > 0) {
      return inExtra;
    }
  } else if (getToolbarGroupForTool(toolTitle, false)) {
    openToolbarGroupForTool(container, toolTitle);
    const inGroup = queryToolElements(container, testId);
    if (inGroup.length > 0) {
      return inGroup;
    }
  }

  return queries.getAllByTestId(container, testId);
};

const getMultipleError = (_container: any, tool: any) =>
  `Found multiple elements with tool name: ${tool}`;
const getMissingError = (_container: any, tool: any) =>
  `Unable to find an element with tool name: ${tool}`;

export const queryAllByToolName = _queryAllByToolName;

export const [queryByToolName] = buildQueries<(ToolType | "lock")[]>(
  _queryAllByToolName,
  getMultipleError,
  getMissingError,
);

export const [
  ,
  getAllByToolName,
  getByToolName,
  findAllByToolName,
  findByToolName,
] = buildQueries<(ToolType | "lock")[]>(
  _getAllByToolName,
  getMultipleError,
  getMissingError,
);
