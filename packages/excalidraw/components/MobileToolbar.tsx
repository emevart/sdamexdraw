import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import clsx from "clsx";

import { capitalizeString } from "@excalidraw/common";

import { trackEvent } from "../analytics";

import { t } from "../i18n";

import { isHandToolActive } from "../appState";

import { useTunnels } from "../context/tunnels";

import { HandButton } from "./HandButton";
import { ToolButton } from "./ToolButton";
import DropdownMenu from "./dropdownMenu/DropdownMenu";

import {
  SelectionIcon,
  FreedrawIcon,
  EraserIcon,
  RectangleIcon,
  ArrowIcon,
  extraToolsIcon,
  DiamondIcon,
  EllipseIcon,
  TriangleIcon,
  LineIcon,
  TextIcon,
  ImageIcon,
  frameToolIcon,
  EmbedIcon,
  laserPointerToolIcon,
  HighlighterIcon,
  MagicIcon,
  handIcon,
} from "./icons";

import { getShapeVariantIcon, MobileSettingsRow } from "./MobileSettingsRow";
import {
  fitToolbarTools,
  getActiveToolbarToolId,
  getToolbarPopoverSide,
  hasToolbarSlotContent,
  isVerticalToolbarEdge,
} from "./toolbarFit";

import "./ToolIcon.scss";
import "./MobileToolbar.scss";

import type { ActionManager } from "../actions/manager";
import type {
  AppClassProperties,
  AppState,
  ToolbarConfig,
  ToolbarToolId,
  ToolType,
} from "../types";

type MobileToolbarProps = {
  app: AppClassProperties;
  isHighlighterMode: boolean;
  onHandToolToggle: () => void;
  setAppState: React.Component<any, AppState>["setState"];
  renderAction: ActionManager["renderAction"];
  toolbarConfig?: ToolbarConfig;
};

const DEFAULT_MOBILE_TOOL_ORDER: readonly ToolbarToolId[] = [
  "hand",
  "selection",
  "freedraw",
  "eraser",
  "shapes",
  "linear",
  "text",
  "insert",
  "formula",
  "extra",
];

const SHAPE_TYPES = new Set([
  "rectangle",
  "diamond",
  "ellipse",
  "triangle",
  "pentagon",
  "hexagon",
  "octagon",
  "semicircle",
  "trapezoid",
  "rightTrapezoid",
  "rightTriangle",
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

const parsePx = (value: string | null | undefined): number => {
  if (!value) {
    return 0;
  }
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const isCoarsePointer = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(pointer: coarse)").matches;

const COMPACT_GRIP_FALLBACK_PX = 24;

export const MobileToolbar = ({
  app,
  isHighlighterMode,
  onHandToolToggle,
  setAppState,
  renderAction,
  toolbarConfig,
}: MobileToolbarProps) => {
  const activeTool = app.state.activeTool;
  const [lastActiveShape, setLastActiveShape] = useState<string>("rectangle");
  const [lastActiveLinear, setLastActiveLinear] = useState<string>("line");
  const [isExtrasOpen, setIsExtrasOpen] = useState(false);

  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const startSlotRef = useRef<HTMLDivElement | null>(null);
  const endSlotRef = useRef<HTMLDivElement | null>(null);

  const edge = toolbarConfig?.edge ?? "bottom";
  const isVertical = isVerticalToolbarEdge(edge);

  const { TTDDialogTriggerTunnel } = useTunnels();

  // Keep last-active in sync
  useEffect(() => {
    const type = activeTool.type;
    if (SHAPE_TYPES.has(type)) {
      setLastActiveShape(type);
    }
    if (type === "line" || type === "arrow") {
      setLastActiveLinear(type);
    }
  }, [activeTool.type]);

  const handleToolChange = (toolType: string) => {
    if (app.state.activeTool.type !== toolType) {
      trackEvent("toolbar", toolType, "ui");
    }

    if (toolType === "highlighter") {
      app.setHighlighterMode(true);
      app.setActiveTool({ type: "freedraw" });
    } else if (toolType === "freedraw") {
      app.setHighlighterMode(false);
      app.setActiveTool({ type: "freedraw" });
    } else {
      app.setActiveTool({ type: toolType as ToolType });
    }
  };

  const isSelectionActive =
    activeTool.type === "selection" || activeTool.type === "lasso";
  const isShapeActive = SHAPE_TYPES.has(activeTool.type);
  const isLinearActive =
    activeTool.type === "line" || activeTool.type === "arrow";
  const isFreedrawActive = activeTool.type === "freedraw";

  // Shape button shows the last-used shape icon
  const shapeIcon =
    lastActiveShape === "diamond"
      ? DiamondIcon
      : lastActiveShape === "ellipse"
      ? EllipseIcon
      : lastActiveShape === "triangle"
      ? TriangleIcon
      : RectangleIcon;

  const linearIcon = lastActiveLinear === "arrow" ? ArrowIcon : LineIcon;

  // host slots, rendered once: a slot exists only when the host draws
  // something (SdamEx returns null for "Formula" on a phone)
  const hostInsertNode = app.props.renderToolbarInsert?.(true, app.state);
  const hostFormulaNode = app.props.renderToolbarExtra?.(true, app.state);
  const hasHostInsert = hasToolbarSlotContent(hostInsertNode);
  const hasHostFormula = hasToolbarSlotContent(hostFormulaNode);

  const freedrawIcon = isHighlighterMode ? HighlighterIcon : FreedrawIcon;

  // Extra tools dropdown
  const frameToolSelected = activeTool.type === "frame";
  const embeddableToolSelected = activeTool.type === "embeddable";
  const laserToolSelected = activeTool.type === "laser";
  const extraToolSelected =
    frameToolSelected ||
    embeddableToolSelected ||
    laserToolSelected ||
    activeTool.type === "magicframe";
  const extraIcon = extraToolSelected
    ? activeTool.type === "frame"
      ? frameToolIcon
      : activeTool.type === "embeddable"
      ? EmbedIcon
      : activeTool.type === "laser"
      ? laserPointerToolIcon
      : activeTool.type === "magicframe"
      ? MagicIcon
      : extraToolsIcon
    : extraToolsIcon;

  const slots: Partial<Record<ToolbarToolId, React.ReactNode>> = {
    hand: (
      <HandButton
        key="hand"
        checked={isHandToolActive(app.state)}
        onChange={onHandToolToggle}
        title={t("toolBar.hand")}
        isMobile
      />
    ),
    selection: (
      <ToolButton
        key="selection"
        className={clsx({
          active: isSelectionActive,
        })}
        type="radio"
        icon={SelectionIcon}
        checked={isSelectionActive}
        name="editor-current-shape"
        title={capitalizeString(t("toolBar.selection"))}
        aria-label={capitalizeString(t("toolBar.selection"))}
        data-testid="toolbar-selection"
        onChange={() => handleToolChange("selection")}
      />
    ),
    freedraw: (
      <ToolButton
        key="freedraw"
        className={clsx({ active: isFreedrawActive })}
        type="radio"
        icon={freedrawIcon}
        checked={isFreedrawActive}
        name="editor-current-shape"
        title={capitalizeString(t("toolBar.freedraw"))}
        aria-label={capitalizeString(t("toolBar.freedraw"))}
        data-testid="toolbar-freedraw"
        onChange={() =>
          handleToolChange(isHighlighterMode ? "highlighter" : "freedraw")
        }
      />
    ),
    eraser: (
      <ToolButton
        key="eraser"
        className={clsx({ active: activeTool.type === "eraser" })}
        type="radio"
        icon={EraserIcon}
        checked={activeTool.type === "eraser"}
        name="editor-current-shape"
        title={capitalizeString(t("toolBar.eraser"))}
        aria-label={capitalizeString(t("toolBar.eraser"))}
        data-testid="toolbar-eraser"
        onChange={() => handleToolChange("eraser")}
      />
    ),
    shapes: (
      <ToolButton
        key="shapes"
        className={clsx({ active: isShapeActive })}
        type="radio"
        icon={shapeIcon}
        checked={isShapeActive}
        name="editor-current-shape"
        title={capitalizeString(t("toolBar.rectangle"))}
        aria-label={capitalizeString(t("toolBar.rectangle"))}
        data-testid="toolbar-rectangle"
        onChange={() => handleToolChange(lastActiveShape)}
      />
    ),
    linear: (
      <ToolButton
        key="linear"
        className={clsx({ active: isLinearActive })}
        type="radio"
        icon={linearIcon}
        checked={isLinearActive}
        name="editor-current-shape"
        title={capitalizeString(t("toolBar.line"))}
        aria-label={capitalizeString(t("toolBar.line"))}
        data-testid="toolbar-line"
        onChange={() => handleToolChange(lastActiveLinear)}
      />
    ),
    text: (
      <ToolButton
        key="text"
        className={clsx({ active: activeTool.type === "text" })}
        type="radio"
        icon={TextIcon}
        checked={activeTool.type === "text"}
        name="editor-current-shape"
        title={capitalizeString(t("toolBar.text"))}
        aria-label={capitalizeString(t("toolBar.text"))}
        data-testid="toolbar-text"
        onChange={() => handleToolChange("text")}
      />
    ),
    insert: app.props.renderToolbarInsert ? (
      <React.Fragment key="insert">{hostInsertNode}</React.Fragment>
    ) : (
      <ToolButton
        key="insert"
        className={clsx({ active: activeTool.type === "image" })}
        type="radio"
        icon={ImageIcon}
        checked={activeTool.type === "image"}
        name="editor-current-shape"
        title={capitalizeString(t("toolBar.image"))}
        aria-label={capitalizeString(t("toolBar.image"))}
        data-testid="toolbar-image"
        onChange={() => handleToolChange("image")}
      />
    ),
    formula: hasHostFormula ? (
      <React.Fragment key="formula">{hostFormulaNode}</React.Fragment>
    ) : null,
  };

  const hasCustomInsert = Boolean(app.props.renderToolbarInsert);
  const toolOrder = useMemo(() => {
    const configured =
      toolbarConfig?.tools && toolbarConfig.tools.length > 0
        ? toolbarConfig.tools
        : DEFAULT_MOBILE_TOOL_ORDER;
    return configured.filter((id) => {
      if (id === "extra") {
        return true;
      }
      if (id === "formula") {
        return hasHostFormula;
      }
      if (id === "insert" && hasCustomInsert) {
        return hasHostInsert;
      }
      return id !== "lock";
    });
  }, [toolbarConfig?.tools, hasCustomInsert, hasHostFormula, hasHostInsert]);

  const startSlot = toolbarConfig?.renderStart?.(true, app.state);
  const endSlot = toolbarConfig?.renderEnd?.(true, app.state);
  const hasStartSlot = hasToolbarSlotContent(startSlot);
  const hasEndSlot = hasToolbarSlotContent(endSlot);

  const [fitMetrics, setFitMetrics] = useState<{
    availableSize: number;
    itemSize: number;
    gap: number;
  }>({
    availableSize: 0,
    itemSize: 44,
    gap: 0,
  });

  const measureFit = useCallback(() => {
    const rowEl = rowRef.current;
    const toolbarEl = toolbarRef.current;
    if (!rowEl || !toolbarEl) {
      return;
    }

    const barEl = toolbarEl.closest<HTMLElement>(".App-bottom-bar") ?? rowEl;
    const containerSize = isVertical ? barEl.clientHeight : barEl.clientWidth;
    const coarse = isCoarsePointer();
    const defaultItemSize = coarse ? 44 : 36;

    if (containerSize <= 0) {
      setFitMetrics((prev) =>
        prev.availableSize === 0 &&
        prev.itemSize === defaultItemSize &&
        prev.gap === 0
          ? prev
          : { availableSize: 0, itemSize: defaultItemSize, gap: 0 },
      );
      return;
    }

    const islandEl = toolbarEl.closest<HTMLElement>(".Island");
    const islandStyle = islandEl ? window.getComputedStyle(islandEl) : null;
    const rowStyle = window.getComputedStyle(rowEl);

    const chrome = isVertical
      ? (islandStyle
          ? parsePx(islandStyle.paddingTop) +
            parsePx(islandStyle.paddingBottom) +
            parsePx(islandStyle.borderTopWidth) +
            parsePx(islandStyle.borderBottomWidth)
          : 0) +
        parsePx(rowStyle.paddingTop) +
        parsePx(rowStyle.paddingBottom)
      : (islandStyle
          ? parsePx(islandStyle.paddingLeft) +
            parsePx(islandStyle.paddingRight) +
            parsePx(islandStyle.borderLeftWidth) +
            parsePx(islandStyle.borderRightWidth)
          : 0) +
        parsePx(rowStyle.paddingLeft) +
        parsePx(rowStyle.paddingRight);

    const gap = isVertical
      ? parsePx(rowStyle.rowGap || rowStyle.gap)
      : parsePx(rowStyle.columnGap || rowStyle.gap);

    const startRect = startSlotRef.current?.getBoundingClientRect();
    const measuredStart = startRect
      ? isVertical
        ? startRect.height
        : startRect.width
      : 0;
    const startSize = hasStartSlot
      ? measuredStart > 0
        ? measuredStart
        : COMPACT_GRIP_FALLBACK_PX
      : 0;

    const endRect = endSlotRef.current?.getBoundingClientRect();
    const measuredEnd = endRect
      ? isVertical
        ? endRect.height
        : endRect.width
      : 0;
    const endSize = hasEndSlot
      ? measuredEnd > 0
        ? measuredEnd
        : defaultItemSize
      : 0;

    const slotGaps = (hasStartSlot ? gap : 0) + (hasEndSlot ? gap : 0);
    const availableSize = Math.max(
      0,
      Math.floor(containerSize - chrome - startSize - endSize - slotGaps),
    );

    setFitMetrics((prev) =>
      prev.availableSize === availableSize &&
      prev.itemSize === defaultItemSize &&
      prev.gap === gap
        ? prev
        : { availableSize, itemSize: defaultItemSize, gap },
    );
  }, [hasEndSlot, hasStartSlot, isVertical]);

  useLayoutEffect(() => {
    measureFit();
    const toolbarEl = toolbarRef.current;
    const rowEl = rowRef.current;
    const targetEl =
      toolbarEl?.closest<HTMLElement>(".App-bottom-bar") ?? rowEl;

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && targetEl) {
      observer = new ResizeObserver(() => {
        measureFit();
      });
      observer.observe(targetEl);
      if (startSlotRef.current) {
        observer.observe(startSlotRef.current);
      }
      if (endSlotRef.current) {
        observer.observe(endSlotRef.current);
      }
    }

    window.addEventListener("resize", measureFit);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measureFit);
    };
  }, [measureFit, edge, toolOrder.length]);

  const activeToolId = getActiveToolbarToolId(activeTool.type);
  const { visibleTools, overflowTools, showExtra } = useMemo(
    () =>
      fitToolbarTools({
        tools: toolOrder,
        availableSize: fitMetrics.availableSize,
        itemSize: fitMetrics.itemSize,
        gap: fitMetrics.gap,
        extraSize: fitMetrics.itemSize,
        activeToolId,
      }),
    [toolOrder, fitMetrics, activeToolId],
  );

  const renderOverflowItem = (id: ToolbarToolId): React.ReactNode => {
    switch (id) {
      case "hand":
        return (
          <DropdownMenu.Item
            key="overflow-hand"
            onSelect={onHandToolToggle}
            icon={handIcon}
            data-testid="toolbar-overflow-hand"
            selected={isHandToolActive(app.state)}
          >
            {capitalizeString(t("toolBar.hand"))}
          </DropdownMenu.Item>
        );
      case "selection":
        return (
          <DropdownMenu.Item
            key="overflow-selection"
            onSelect={() => handleToolChange("selection")}
            icon={SelectionIcon}
            data-testid="toolbar-overflow-selection"
            selected={isSelectionActive}
          >
            {capitalizeString(t("toolBar.selection"))}
          </DropdownMenu.Item>
        );
      case "freedraw":
        return (
          <DropdownMenu.Item
            key="overflow-freedraw"
            onSelect={() =>
              handleToolChange(isHighlighterMode ? "highlighter" : "freedraw")
            }
            icon={freedrawIcon}
            data-testid="toolbar-overflow-freedraw"
            selected={isFreedrawActive}
          >
            {capitalizeString(
              t(isHighlighterMode ? "toolBar.highlighter" : "toolBar.freedraw"),
            )}
          </DropdownMenu.Item>
        );
      case "eraser":
        return (
          <DropdownMenu.Item
            key="overflow-eraser"
            onSelect={() => handleToolChange("eraser")}
            icon={EraserIcon}
            data-testid="toolbar-overflow-eraser"
            selected={activeTool.type === "eraser"}
          >
            {capitalizeString(t("toolBar.eraser"))}
          </DropdownMenu.Item>
        );
      case "shapes":
        return (
          <DropdownMenu.Item
            key="overflow-shapes"
            onSelect={() => handleToolChange(lastActiveShape)}
            icon={getShapeVariantIcon(lastActiveShape) ?? shapeIcon}
            data-testid="toolbar-overflow-shapes"
            selected={isShapeActive}
          >
            {capitalizeString(t(`toolBar.${lastActiveShape}` as any))}
          </DropdownMenu.Item>
        );
      case "linear":
        return (
          <DropdownMenu.Item
            key="overflow-linear"
            onSelect={() => handleToolChange(lastActiveLinear)}
            icon={linearIcon}
            data-testid="toolbar-overflow-linear"
            selected={isLinearActive}
          >
            {capitalizeString(
              t(
                lastActiveLinear === "arrow" ? "toolBar.arrow" : "toolBar.line",
              ),
            )}
          </DropdownMenu.Item>
        );
      case "text":
        return (
          <DropdownMenu.Item
            key="overflow-text"
            onSelect={() => handleToolChange("text")}
            icon={TextIcon}
            data-testid="toolbar-overflow-text"
            selected={activeTool.type === "text"}
          >
            {capitalizeString(t("toolBar.text"))}
          </DropdownMenu.Item>
        );
      case "insert":
        if (app.props.renderToolbarInsert) {
          return (
            <DropdownMenu.ItemSlot
              key="overflow-insert"
              data-testid="toolbar-overflow-insert"
            >
              {hostInsertNode}
            </DropdownMenu.ItemSlot>
          );
        }
        return (
          <DropdownMenu.Item
            key="overflow-insert"
            onSelect={() => handleToolChange("image")}
            icon={ImageIcon}
            data-testid="toolbar-overflow-insert"
            selected={activeTool.type === "image"}
          >
            {capitalizeString(t("toolBar.image"))}
          </DropdownMenu.Item>
        );
      case "formula":
        return (
          <DropdownMenu.ItemSlot
            key="overflow-formula"
            data-testid="toolbar-overflow-formula"
          >
            {hostFormulaNode}
          </DropdownMenu.ItemSlot>
        );
      default:
        return null;
    }
  };

  const extraDropdown = showExtra ? (
    <DropdownMenu key="extra" open={isExtrasOpen}>
      <DropdownMenu.Trigger
        className={clsx(
          "App-toolbar__extra-tools-trigger App-toolbar__extra-tools-trigger--mobile",
          {
            "App-toolbar__extra-tools-trigger--selected":
              extraToolSelected || isExtrasOpen,
            "App-toolbar__extra-tools-trigger--has-overflow":
              overflowTools.length > 0,
          },
        )}
        onToggle={() => {
          setIsExtrasOpen(!isExtrasOpen);
          setAppState({ openMenu: null, openPopup: null });
        }}
        title={t("toolBar.extraTools")}
        data-testid="toolbar-extra"
      >
        {extraIcon}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        onClickOutside={() => setIsExtrasOpen(false)}
        onSelect={() => setIsExtrasOpen(false)}
        className="App-toolbar__extra-tools-dropdown"
        side={getToolbarPopoverSide(edge)}
        align="end"
        sideOffset={8}
      >
        {overflowTools.map((id) => renderOverflowItem(id))}
        {overflowTools.length > 0 && <DropdownMenu.Separator />}
        <DropdownMenu.Item
          onSelect={() => app.setActiveTool({ type: "frame" })}
          icon={frameToolIcon}
          data-testid="toolbar-frame"
          selected={frameToolSelected}
        >
          {t("toolBar.frame")}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          onSelect={() => app.setActiveTool({ type: "embeddable" })}
          icon={EmbedIcon}
          data-testid="toolbar-embeddable"
          selected={embeddableToolSelected}
        >
          {t("toolBar.embeddable")}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          onSelect={() => app.setActiveTool({ type: "laser" })}
          icon={laserPointerToolIcon}
          data-testid="toolbar-laser"
          selected={laserToolSelected}
        >
          {t("toolBar.laser")}
        </DropdownMenu.Item>
        {app.props.aiEnabled !== false && <TTDDialogTriggerTunnel.Out />}
        {app.props.aiEnabled !== false && app.plugins.diagramToCode && (
          <DropdownMenu.Item
            onSelect={() => app.onMagicframeToolSelect()}
            icon={MagicIcon}
            data-testid="toolbar-magicframe"
            badge={<DropdownMenu.Item.Badge>AI</DropdownMenu.Item.Badge>}
          >
            {t("toolBar.magicframe")}
          </DropdownMenu.Item>
        )}
      </DropdownMenu.Content>
    </DropdownMenu>
  ) : null;

  return (
    <div
      ref={toolbarRef}
      className={clsx("mobile-toolbar", {
        "mobile-toolbar--vertical": isVertical,
      })}
      data-toolbar-edge={edge}
    >
      <MobileSettingsRow
        appState={app.state}
        elementsMap={app.scene.getNonDeletedElementsMap()}
        renderAction={renderAction}
        app={app}
        isHighlighterMode={isHighlighterMode}
        setAppState={setAppState}
        isVertical={isVertical}
        toolbarEdge={edge}
      />
      <div
        ref={rowRef}
        className="mobile-toolbar__tools-row"
        data-overflow-count={overflowTools.length}
      >
        {hasStartSlot && (
          <div
            ref={startSlotRef}
            className="mobile-toolbar__slot mobile-toolbar__slot--start"
          >
            {startSlot}
          </div>
        )}
        {visibleTools.map((id) => slots[id] ?? null)}
        {extraDropdown}
        {hasEndSlot && (
          <div
            ref={endSlotRef}
            className="mobile-toolbar__slot mobile-toolbar__slot--end"
          >
            {endSlot}
          </div>
        )}
      </div>
    </div>
  );
};
