import React, {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import clsx from "clsx";

import { capitalizeString } from "@excalidraw/common";

import { trackEvent } from "../analytics";

import { t } from "../i18n";

import { useTunnels } from "../context/tunnels";

import { ToolButton } from "./ToolButton";
import DropdownMenu from "./dropdownMenu/DropdownMenu";

import {
  extraToolsIcon,
  ImageIcon,
  frameToolIcon,
  EmbedIcon,
  laserPointerToolIcon,
  LassoIcon,
  LockedIcon,
  UnlockedIcon,
  MagicIcon,
  settingsIcon,
} from "./icons";

import { MobileSettingsRow } from "./MobileSettingsRow";
import {
  fitToolbarTools,
  getToolbarPopoverSide,
  hasToolbarSlotContent,
  isVerticalToolbarEdge,
} from "./toolbarFit";
import {
  PHONE_TOOLBAR_MIN_ITEM_SIZE,
  TOOLBAR_SHAPE_PRESETS,
  getToolbarLayout,
  getToolbarPlaceForTool,
} from "./toolbarGroups";
import {
  ToolbarGroup,
  getToolbarItemView,
  useToolbarGroups,
} from "./ToolbarGroup";

import "./ToolIcon.scss";
import "./MobileToolbar.scss";

import type { ActionManager } from "../actions/manager";
import type {
  AppClassProperties,
  AppState,
  ToolbarConfig,
  ToolType,
} from "../types";
import type { ToolbarGroupId, ToolbarPlaceId } from "./toolbarGroups";

type MobileToolbarProps = {
  app: AppClassProperties;
  isHighlighterMode: boolean;
  onHandToolToggle: () => void;
  setAppState: React.Component<any, AppState>["setState"];
  renderAction: ActionManager["renderAction"];
  toolbarConfig?: ToolbarConfig;
};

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
  setAppState,
  renderAction,
  toolbarConfig,
}: MobileToolbarProps) => {
  const activeTool = app.state.activeTool;
  const [isExtrasOpen, setIsExtrasOpen] = useState(false);

  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const startSlotRef = useRef<HTMLDivElement | null>(null);
  const endSlotRef = useRef<HTMLDivElement | null>(null);

  const edge = toolbarConfig?.edge ?? "bottom";
  const isVertical = isVerticalToolbarEdge(edge);

  const { TTDDialogTriggerTunnel } = useTunnels();

  const groups = useToolbarGroups({ app, setAppState, isHighlighterMode });

  const handleToolChange = (toolType: string) => {
    if (app.state.activeTool.type !== toolType) {
      trackEvent("toolbar", toolType, "ui");
    }
    app.setActiveTool({ type: toolType as ToolType });
  };

  // host slots, rendered once: a slot exists only when the host draws
  // something (SdamEx returns null for "Formula" on a phone)
  const hostInsertNode = app.props.renderToolbarInsert?.(true, app.state);
  const hostFormulaNode = app.props.renderToolbarExtra?.(true, app.state);
  const hasHostFormula = hasToolbarSlotContent(hostFormulaNode);
  const hasInsert = app.props.renderToolbarInsert
    ? hasToolbarSlotContent(hostInsertNode)
    : true;

  const layout = useMemo(
    () =>
      getToolbarLayout({
        tools: toolbarConfig?.tools,
        isPhone: true,
        hasFormula: hasHostFormula,
        hasInsert,
      }),
    [toolbarConfig?.tools, hasHostFormula, hasInsert],
  );

  // More: its own tools, highlighted on the trigger
  const frameToolSelected = activeTool.type === "frame";
  const embeddableToolSelected = activeTool.type === "embeddable";
  const laserToolSelected = activeTool.type === "laser";
  const lassoToolSelected =
    activeTool.type === "lasso" &&
    app.state.preferredSelectionTool.type !== "lasso";
  const extraToolSelected =
    frameToolSelected ||
    embeddableToolSelected ||
    laserToolSelected ||
    lassoToolSelected ||
    activeTool.type === "magicframe";
  const extraIcon = frameToolSelected
    ? frameToolIcon
    : embeddableToolSelected
    ? EmbedIcon
    : laserToolSelected
    ? laserPointerToolIcon
    : lassoToolSelected
    ? LassoIcon
    : activeTool.type === "magicframe"
    ? MagicIcon
    : extraToolsIcon;

  const groupLabels: Record<ToolbarGroupId, string> = {
    selection: capitalizeString(t("toolBar.groupSelection")),
    freedraw: capitalizeString(t("toolBar.groupFreedraw")),
    shapes: capitalizeString(t("toolBar.groupShapes")),
  };
  const getMoreItems = (group: ToolbarGroupId) =>
    group === "shapes" && layout.hasShapePresets ? TOOLBAR_SHAPE_PRESETS : [];

  const renderToolButton = (value: "eraser" | "text" | "image") => {
    const view = getToolbarItemView(value);
    return (
      <ToolButton
        key={value}
        className={clsx({ active: activeTool.type === value })}
        type="radio"
        icon={view.icon}
        checked={activeTool.type === value}
        name="editor-current-shape"
        title={view.tooltip}
        aria-label={view.title}
        data-testid={`toolbar-${value}`}
        onChange={() => handleToolChange(value)}
      />
    );
  };

  const renderPlace = (place: ToolbarPlaceId): React.ReactNode => {
    switch (place) {
      case "selection":
      case "freedraw":
      case "shapes": {
        const items = layout.groups[place];
        if (items.length === 0) {
          return null;
        }
        const moreItems = getMoreItems(place);
        return (
          <ToolbarGroup
            app={app}
            group={place}
            label={groupLabels[place]}
            items={items}
            moreItems={moreItems}
            activeItem={groups.activeGroup === place ? groups.activeItem : null}
            currentItem={groups.getCurrentItem(place, items, moreItems)}
            edge={edge}
            isOpen={groups.openGroup === place}
            onOpenChange={(isOpen) =>
              groups.setOpenGroup(isOpen ? place : null)
            }
            onSelect={groups.selectItem}
            data-testid={`toolbar-${place}`}
          />
        );
      }
      case "eraser":
      case "text":
        return renderToolButton(place);
      case "formula":
        return hostFormulaNode;
      case "insert":
        return app.props.renderToolbarInsert
          ? hostInsertNode
          : renderToolButton("image");
      default:
        return null;
    }
  };

  const rowPlaces = layout.places;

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
    // a row may shrink its cells to 40 px on a touch screen (they grow back
    // to 44 when there is room): six places fit at 360 px (toolbar v2)
    const fitItemSize =
      coarse && !isVertical ? PHONE_TOOLBAR_MIN_ITEM_SIZE : defaultItemSize;

    if (containerSize <= 0) {
      setFitMetrics((prev) =>
        prev.availableSize === 0 &&
        prev.itemSize === fitItemSize &&
        prev.gap === 0
          ? prev
          : { availableSize: 0, itemSize: fitItemSize, gap: 0 },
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
      prev.itemSize === fitItemSize &&
      prev.gap === gap
        ? prev
        : { availableSize, itemSize: fitItemSize, gap },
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
  }, [measureFit, edge, rowPlaces.length]);

  const activePlace = getToolbarPlaceForTool(activeTool.type);
  const { visibleTools, overflowTools, showExtra } = useMemo(
    () =>
      fitToolbarTools({
        tools: rowPlaces,
        availableSize: fitMetrics.availableSize,
        itemSize: fitMetrics.itemSize,
        gap: fitMetrics.gap,
        extraSize: fitMetrics.itemSize,
        activeToolId: activePlace,
      }),
    [rowPlaces, fitMetrics, activePlace],
  );
  const visiblePlaces = visibleTools as ToolbarPlaceId[];
  const overflowPlaces = overflowTools as ToolbarPlaceId[];

  const renderOverflowItem = (place: ToolbarPlaceId): React.ReactNode => {
    switch (place) {
      case "selection":
      case "freedraw":
      case "shapes": {
        const items = layout.groups[place];
        if (items.length === 0) {
          return null;
        }
        const item = groups.getCurrentItem(place, items, getMoreItems(place));
        const view = getToolbarItemView(item);
        return (
          <DropdownMenu.Item
            key={`overflow-${place}`}
            onSelect={() => groups.selectItem(item)}
            icon={view.icon}
            data-testid={`toolbar-overflow-${place}`}
            selected={groups.activeGroup === place}
          >
            {view.title}
          </DropdownMenu.Item>
        );
      }
      case "eraser":
      case "text": {
        const view = getToolbarItemView(place);
        return (
          <DropdownMenu.Item
            key={`overflow-${place}`}
            onSelect={() => handleToolChange(place)}
            icon={view.icon}
            data-testid={`toolbar-overflow-${place}`}
            selected={activeTool.type === place}
          >
            {view.title}
          </DropdownMenu.Item>
        );
      }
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

  // Insert lives in More on a phone (toolbar v2), at its top
  const menuPlaces: ToolbarPlaceId[] = layout.insertInExtra
    ? ["insert", ...overflowPlaces]
    : overflowPlaces;

  const extraDropdown = showExtra ? (
    <DropdownMenu key="extra" open={isExtrasOpen}>
      <DropdownMenu.Trigger
        className={clsx(
          "App-toolbar__extra-tools-trigger App-toolbar__extra-tools-trigger--mobile",
          {
            "App-toolbar__extra-tools-trigger--selected":
              extraToolSelected || isExtrasOpen,
            "App-toolbar__extra-tools-trigger--has-overflow":
              overflowPlaces.length > 0,
          },
        )}
        onToggle={() => {
          setIsExtrasOpen(!isExtrasOpen);
          groups.setOpenGroup(null);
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
        {menuPlaces.map((place) => renderOverflowItem(place))}
        {menuPlaces.length > 0 && <DropdownMenu.Separator />}
        <DropdownMenu.Item
          onSelect={() => app.setActiveTool({ type: "laser" })}
          icon={laserPointerToolIcon}
          data-testid="toolbar-laser"
          selected={laserToolSelected}
        >
          {t("toolBar.laser")}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          onSelect={() => app.setActiveTool({ type: "frame" })}
          icon={frameToolIcon}
          data-testid="toolbar-frame"
          selected={frameToolSelected}
        >
          {t("toolBar.frame")}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          onSelect={() => app.setActiveTool({ type: "lasso" })}
          icon={LassoIcon}
          data-testid="toolbar-lasso"
          selected={lassoToolSelected}
        >
          {t("toolBar.lasso")}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          onSelect={() => app.setActiveTool({ type: "embeddable" })}
          icon={EmbedIcon}
          data-testid="toolbar-embeddable"
          selected={embeddableToolSelected}
        >
          {t("toolBar.embeddable")}
        </DropdownMenu.Item>
        {layout.lockInExtra && (
          <DropdownMenu.Item
            onSelect={() => app.toggleLock()}
            icon={activeTool.locked ? LockedIcon : UnlockedIcon}
            data-testid="toolbar-lock"
            selected={activeTool.locked}
          >
            {t("toolBar.toolLock")}
          </DropdownMenu.Item>
        )}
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
        {toolbarConfig?.onOpenPanelSettings && (
          <>
            <DropdownMenu.Separator />
            <DropdownMenu.Item
              onSelect={() => toolbarConfig.onOpenPanelSettings?.()}
              icon={settingsIcon}
              data-testid="toolbar-panel-settings"
            >
              {t("toolBar.panelSettings")}
            </DropdownMenu.Item>
          </>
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
        isHidden={groups.openGroup !== null}
      />
      <div
        ref={rowRef}
        className="mobile-toolbar__tools-row"
        data-overflow-count={overflowPlaces.length}
      >
        {hasStartSlot && (
          <div
            ref={startSlotRef}
            className="mobile-toolbar__slot mobile-toolbar__slot--start"
          >
            {startSlot}
          </div>
        )}
        {visiblePlaces.map((place) => {
          const node = renderPlace(place);
          return node ? (
            <div
              key={place}
              className="mobile-toolbar__place"
              data-toolbar-place={place}
            >
              {node}
            </div>
          ) : null;
        })}
        {extraDropdown && (
          <div className="mobile-toolbar__place" data-toolbar-place="extra">
            {extraDropdown}
          </div>
        )}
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
