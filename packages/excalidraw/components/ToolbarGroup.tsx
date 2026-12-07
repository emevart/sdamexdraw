import clsx from "clsx";
import React, { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { capitalizeString } from "@excalidraw/common";

import { trackEvent } from "../analytics";
import { t } from "../i18n";

import { useExcalidrawContainer } from "./App";
import { HighlighterIcon, gridIcon } from "./icons";
import { SHAPES, getToolShortcutKeys } from "./shapes";
import { getToolbarPopoverSide } from "./toolbarFit";
import {
  TOOLBAR_FLAT_SHAPE_PRESETS,
  TOOLBAR_GROUP_HOLD_MS,
  getNextToolbarGroupIndex,
  getToolbarFlyoutBounds,
  getToolbarFlyoutPlacement,
  getToolbarGroupForTool,
  getToolbarGroupOrientation,
  getToolbarGroupTap,
  readToolbarGroupMemory,
  rememberToolbarGroupItem,
  resolveToolbarGroupItem,
  writeToolbarGroupMemory,
} from "./toolbarGroups";
import { Tooltip } from "./Tooltip";

import "./ToolbarGroup.scss";

import type { AppClassProperties, AppState, ToolbarEdge } from "../types";
import type {
  ToolbarFlyoutPlacement,
  ToolbarGroupId,
  ToolbarGroupMemory,
} from "./toolbarGroups";

export type ToolbarItemView = {
  type: string;
  icon: React.JSX.Element | undefined;
  title: string;
  /** Tooltip text with the shortcut, as the other toolbar buttons have. */
  tooltip: string;
};

/** Icon, name and shortcut of a tool in the toolbar ("highlighter" too). */
export const getToolbarItemView = (type: string): ToolbarItemView => {
  if (type === "highlighter") {
    const title = capitalizeString(t("toolBar.highlighter"));
    return { type, icon: HighlighterIcon, title, tooltip: title };
  }
  const shape = SHAPES.find((entry) => entry.value === type);
  const title = capitalizeString(t(`toolBar.${type}` as any));
  const keys = shape ? getToolShortcutKeys(shape.key, shape.numericKey) : [];
  const shortcut = keys.join(` ${t("helpDialog.or")} `);
  return {
    type,
    icon: shape?.icon,
    title,
    tooltip: shortcut ? `${title} — ${shortcut}` : title,
  };
};

const MORE_SHAPES_TEST_ID = "toolbar-more-shapes";

/**
 * The group and item of the active tool. Lasso lives in "More" (even when it
 * is the preferred selection tool on a phone), so it belongs to no group.
 */
const getActiveGroupItem = (
  app: AppClassProperties,
  isHighlighterMode: boolean,
) => getToolbarGroupForTool(app.state.activeTool.type, isHighlighterMode);

/**
 * State shared by the groups of one toolbar: the last tool of each group
 * (kept per device class in localStorage), the open group (one at a time)
 * and the selection of a group item.
 */
export const useToolbarGroups = ({
  app,
  setAppState,
  isHighlighterMode,
  onOpenChange,
}: {
  app: AppClassProperties;
  setAppState: React.Component<any, AppState>["setState"];
  isHighlighterMode: boolean;
  onOpenChange?: (isOpen: boolean) => void;
}) => {
  const deviceClass = app.editorInterface.formFactor;
  const [memory, setMemory] = React.useState<ToolbarGroupMemory>(() =>
    readToolbarGroupMemory(deviceClass),
  );
  const [openGroup, setOpenGroupState] = React.useState<ToolbarGroupId | null>(
    null,
  );
  const active = getActiveGroupItem(app, isHighlighterMode);
  const activeGroup = active?.group ?? null;
  const activeItem = active?.item ?? null;

  const deviceClassRef = useRef(deviceClass);
  useEffect(() => {
    if (deviceClassRef.current !== deviceClass) {
      deviceClassRef.current = deviceClass;
      setMemory(readToolbarGroupMemory(deviceClass));
    }
  }, [deviceClass]);

  // the active tool of a group is its last tool, whoever chose it (the
  // toolbar, a hotkey, the host)
  useEffect(() => {
    if (!activeGroup || !activeItem) {
      return;
    }
    setMemory((prev) => {
      const next = rememberToolbarGroupItem(prev, activeGroup, activeItem);
      if (next !== prev) {
        writeToolbarGroupMemory(deviceClass, next);
      }
      return next;
    });
  }, [activeGroup, activeItem, deviceClass]);

  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const openGroupRef = useRef<ToolbarGroupId | null>(null);
  const setOpenGroup = useCallback((group: ToolbarGroupId | null) => {
    if (openGroupRef.current === group) {
      return;
    }
    openGroupRef.current = group;
    setOpenGroupState(group);
    onOpenChangeRef.current?.(group !== null);
  }, []);
  useEffect(
    () => () => {
      onOpenChangeRef.current?.(false);
    },
    [],
  );

  // a tool of another place (a hotkey, More) closes the open group
  useEffect(() => {
    if (openGroup && activeGroup !== openGroup) {
      setOpenGroup(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroup]);

  const selectItem = useCallback(
    (item: string) => {
      if (item === "freedraw" || item === "highlighter") {
        app.setHighlighterMode(item === "highlighter");
        app.setActiveTool({ type: "freedraw" });
        return;
      }
      if (item === "selection") {
        app.setActiveTool({ type: "selection" });
        if (app.state.preferredSelectionTool.type !== "selection") {
          setAppState({
            preferredSelectionTool: { type: "selection", initialized: true },
          });
        }
        return;
      }
      app.setActiveTool({ type: item as any });
    },
    [app, setAppState],
  );

  const getCurrentItem = (
    group: ToolbarGroupId,
    items: readonly string[],
    extraItems: readonly string[] = [],
  ) => resolveToolbarGroupItem(group, memory, items, extraItems);

  return {
    openGroup,
    setOpenGroup,
    activeGroup,
    activeItem,
    selectItem,
    getCurrentItem,
  };
};

type ToolbarGroupProps = {
  app: AppClassProperties;
  group: ToolbarGroupId;
  /** Name of the group ("Pen"): the button's accessible name. */
  label: string;
  /** Main items, in display order. */
  items: readonly string[];
  /** Items behind "Other shapes" (the shapes group). */
  moreItems?: readonly string[];
  /** The group's item that is the active tool now, `null` if none. */
  activeItem: string | null;
  /** The item a tap takes (the last used one): the button shows it. */
  currentItem: string;
  edge: ToolbarEdge;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onSelect: (item: string) => void;
  "data-testid": string;
};

/**
 * sdamex: a group of the toolbar v2. A tap takes the last tool of the group;
 * a second tap on the active group or a long press opens it toward the
 * canvas (a column beside a side panel, a row above or under a top or bottom
 * panel); a tap on the selected item, Escape or a click outside closes it.
 * Keyboard: Enter or Space opens, arrows walk the items, Escape closes and
 * gives the focus back to the button.
 */
export const ToolbarGroup = ({
  app,
  group,
  label,
  items,
  moreItems = [],
  activeItem,
  currentItem,
  edge,
  isOpen,
  onOpenChange,
  onSelect,
  "data-testid": testId,
}: ToolbarGroupProps) => {
  const { container } = useExcalidrawContainer();
  const labelRef = useRef<HTMLLabelElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const flyoutRef = useRef<HTMLDivElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdFiredRef = useRef(false);
  const keyboardClickRef = useRef(false);
  const focusOnOpenRef = useRef(false);
  const pendingPenRef = useRef(false);
  const [placement, setPlacement] =
    React.useState<ToolbarFlyoutPlacement | null>(null);
  const [prevIsOpen, setPrevIsOpen] = React.useState(isOpen);
  const [isMoreOpen, setIsMoreOpen] = React.useState(
    () => !!activeItem && moreItems.includes(activeItem),
  );
  // "Other shapes" keeps the old two parts, each under its title
  const moreFlatItems = moreItems.filter((item) =>
    TOOLBAR_FLAT_SHAPE_PRESETS.includes(item),
  );
  const moreSolidItems = moreItems.filter(
    (item) => !TOOLBAR_FLAT_SHAPE_PRESETS.includes(item),
  );
  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setIsMoreOpen(!!activeItem && moreItems.includes(activeItem));
    }
  }

  const isActive = activeItem !== null;
  const current = getToolbarItemView(currentItem);
  const orientation = getToolbarGroupOrientation(edge);
  const side = getToolbarPopoverSide(edge);

  const clearHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };
  const cancelHold = () => {
    clearHold();
    holdFiredRef.current = false;
  };
  useEffect(() => clearHold, []);

  const select = useCallback(
    (item: string) => {
      if (app.state.activeTool.type !== item) {
        trackEvent("toolbar", item, "ui");
      }
      onSelect(item);
    },
    [app, onSelect],
  );

  const close = useCallback(
    (returnFocus: boolean) => {
      onOpenChange(false);
      if (returnFocus) {
        inputRef.current?.focus();
      }
    },
    [onOpenChange],
  );

  const measure = useCallback(() => {
    const flyoutEl = flyoutRef.current;
    const labelEl = labelRef.current;
    if (!flyoutEl || !labelEl) {
      return;
    }
    const dockEl = labelEl.closest<HTMLElement>(".App-toolbar") ?? labelEl;
    const containerRect = container?.getBoundingClientRect() ?? null;
    const flyoutRect = flyoutEl.getBoundingClientRect();
    const next = getToolbarFlyoutPlacement({
      edge,
      dock: dockEl.getBoundingClientRect(),
      anchor: labelEl.getBoundingClientRect(),
      size: { width: flyoutRect.width, height: flyoutRect.height },
      bounds: getToolbarFlyoutBounds(containerRect),
    });
    // the flyout lives in the editor container: its own coordinates
    const local = {
      ...next,
      left: next.left - (containerRect?.left ?? 0),
      top: next.top - (containerRect?.top ?? 0),
    };
    setPlacement((prev) =>
      prev &&
      prev.left === local.left &&
      prev.top === local.top &&
      prev.maxWidth === local.maxWidth &&
      prev.maxHeight === local.maxHeight &&
      prev.side === local.side
        ? prev
        : local,
    );
  }, [container, edge]);

  useLayoutEffect(() => {
    if (!isOpen) {
      setPlacement(null);
      return;
    }
    measure();
    if (focusOnOpenRef.current) {
      focusOnOpenRef.current = false;
      const flyoutEl = flyoutRef.current;
      const target =
        flyoutEl?.querySelector<HTMLElement>(
          '[data-group-item][aria-checked="true"]',
        ) ?? flyoutEl?.querySelector<HTMLElement>("[data-group-item]");
      target?.focus();
    }
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && flyoutRef.current) {
      observer = new ResizeObserver(() => measure());
      observer.observe(flyoutRef.current);
      const dockEl = labelRef.current?.closest<HTMLElement>(".App-toolbar");
      if (dockEl && dockEl !== flyoutRef.current) {
        observer.observe(dockEl);
      }
    }
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [isOpen, isMoreOpen, measure]);

  // Escape and a click outside close the group
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        (flyoutRef.current?.contains(target) ||
          labelRef.current?.contains(target))
      ) {
        return;
      }
      close(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // the editor's own Escape (deselect, back to selection) waits
        event.stopPropagation();
        close(true);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [close, isOpen]);

  const onTriggerClick = () => {
    clearHold();
    if (holdFiredRef.current) {
      // the click that ends a long press: the group is open already
      holdFiredRef.current = false;
      return;
    }
    if (keyboardClickRef.current) {
      // Space on a radio clicks it on keyup: handled on keydown
      keyboardClickRef.current = false;
      return;
    }
    const tap = getToolbarGroupTap({ isActive, isOpen });
    if (tap === "activate") {
      select(currentItem);
    } else {
      onOpenChange(tap === "open");
    }
    if (pendingPenRef.current) {
      pendingPenRef.current = false;
      requestAnimationFrame(() => app.detectPen());
    }
  };

  const focusItem = (index: number) => {
    const elements = Array.from(
      flyoutRef.current?.querySelectorAll<HTMLElement>("[data-group-item]") ??
        [],
    );
    elements[index]?.focus();
  };

  const onTriggerKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      keyboardClickRef.current = event.key === " ";
      if (isOpen) {
        onOpenChange(false);
        return;
      }
      if (!isActive) {
        select(currentItem);
      }
      focusOnOpenRef.current = true;
      onOpenChange(true);
      return;
    }
    if (isOpen && getNextToolbarGroupIndex(0, event.key, 1) !== null) {
      event.preventDefault();
      event.stopPropagation();
      focusItem(0);
    }
  };

  const onFlyoutKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const elements = Array.from(
      flyoutRef.current?.querySelectorAll<HTMLElement>("[data-group-item]") ??
        [],
    );
    const index = elements.indexOf(document.activeElement as HTMLElement);
    const next = getNextToolbarGroupIndex(
      Math.max(0, index),
      event.key,
      elements.length,
    );
    if (next === null) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    elements[next]?.focus();
  };

  const onItemClick = (
    item: string,
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    if (item === activeItem) {
      close(document.activeElement === event.currentTarget);
      return;
    }
    const button = event.currentTarget;
    const hadFocus = document.activeElement === button;
    select(item);
    // selecting a tool focuses the canvas: keep the keyboard in the group
    if (hadFocus) {
      button.focus();
    }
  };

  const getItemTestId = (item: string) =>
    `toolbar-${item}` === testId ? `${testId}-option` : `toolbar-${item}`;

  const renderItem = (item: string, withCaption: boolean) => {
    const view = getToolbarItemView(item);
    const selected = item === activeItem;
    return (
      <Tooltip key={item} label={view.tooltip}>
        <button
          type="button"
          role="menuitemradio"
          aria-checked={selected}
          aria-label={view.title}
          data-group-item={item}
          data-testid={getItemTestId(item)}
          className={clsx(
            "ToolIcon ToolIcon_type_button ToolIcon_size_medium ToolIcon_type_button--show toolbar-group-flyout__item",
            {
              "ToolIcon--selected": selected,
              "toolbar-group-flyout__item--captioned": withCaption,
            },
          )}
          onClick={(event) => onItemClick(item, event)}
        >
          <div className="ToolIcon__icon" aria-hidden="true">
            {view.icon}
          </div>
          {withCaption && (
            <span className="toolbar-group-flyout__caption" aria-hidden="true">
              {view.title}
            </span>
          )}
        </button>
      </Tooltip>
    );
  };

  const moreLabel = capitalizeString(t("toolBar.moreShapes"));

  const flyout =
    isOpen && container
      ? createPortal(
          <div
            ref={flyoutRef}
            role="menu"
            aria-label={label}
            aria-orientation={
              orientation === "column" ? "vertical" : "horizontal"
            }
            data-testid={`toolbar-group-${group}`}
            data-orientation={orientation}
            data-side={side}
            data-toolbar-edge={edge}
            className={clsx("toolbar-group-flyout", {
              "toolbar-group-flyout--more": isMoreOpen,
            })}
            style={
              placement
                ? {
                    left: placement.left,
                    top: placement.top,
                    maxWidth: placement.maxWidth,
                    maxHeight: placement.maxHeight,
                  }
                : { visibility: "hidden" }
            }
            onKeyDown={onFlyoutKeyDown}
          >
            <div className="toolbar-group-flyout__strip">
              {items.map((item) => renderItem(item, false))}
              {moreItems.length > 0 && (
                <Tooltip label={moreLabel}>
                  <button
                    type="button"
                    role="menuitem"
                    aria-label={moreLabel}
                    aria-expanded={isMoreOpen}
                    data-group-item="more"
                    data-testid={MORE_SHAPES_TEST_ID}
                    className={clsx(
                      "ToolIcon ToolIcon_type_button ToolIcon_size_medium ToolIcon_type_button--show toolbar-group-flyout__item",
                      { "ToolIcon--selected": isMoreOpen },
                    )}
                    onClick={() => setIsMoreOpen((open) => !open)}
                  >
                    <div className="ToolIcon__icon" aria-hidden="true">
                      {gridIcon}
                    </div>
                  </button>
                </Tooltip>
              )}
            </div>
            {isMoreOpen && moreItems.length > 0 && (
              <div className="toolbar-group-flyout__more">
                {[
                  { title: t("toolBar.flatShapes"), part: moreFlatItems },
                  { title: t("toolBar.solidShapes"), part: moreSolidItems },
                ].map(({ title, part }) =>
                  part.length > 0 ? (
                    <React.Fragment key={title}>
                      <div
                        className="toolbar-group-flyout__more-title"
                        aria-hidden="true"
                      >
                        {title}
                      </div>
                      {part.map((item) => renderItem(item, true))}
                    </React.Fragment>
                  ) : null,
                )}
              </div>
            )}
          </div>,
          container,
        )
      : null;

  const trigger = (
    <label
      ref={labelRef}
      className={clsx("ToolIcon Shape ToolIcon--group", {
        active: isActive,
        "ToolIcon--group-open": isOpen,
      })}
      onPointerDown={(event) => {
        if (event.pointerType === "mouse" && event.button !== 0) {
          return;
        }
        if (event.pointerType === "pen" && !app.state.penDetected) {
          pendingPenRef.current = true;
        }
        holdFiredRef.current = false;
        clearHold();
        holdTimerRef.current = window.setTimeout(() => {
          holdTimerRef.current = null;
          holdFiredRef.current = true;
          if (!isActive) {
            select(currentItem);
          }
          onOpenChange(true);
        }, TOOLBAR_GROUP_HOLD_MS);
      }}
      onPointerUp={clearHold}
      onPointerLeave={(event) => {
        // a touch browser sends pointerleave after pointerup and before the
        // click that ends a long press: keep holdFired for that click
        if (event.pointerType === "mouse") {
          cancelHold();
        } else {
          clearHold();
        }
      }}
      onPointerCancel={cancelHold}
    >
      {/* radio trigger also opens the group menu on second tap / Enter / Space */}
      {/* eslint-disable-next-line jsx-a11y/role-supports-aria-props */}
      <input
        ref={inputRef}
        className="ToolIcon_type_radio ToolIcon_size_medium"
        type="radio"
        name="editor-current-shape"
        checked={isActive}
        onChange={() => {}}
        onClick={onTriggerClick}
        onKeyDown={onTriggerKeyDown}
        onKeyUp={() => {
          // a keyup click comes before timers: forget the guard after it
          window.setTimeout(() => {
            keyboardClickRef.current = false;
          });
        }}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        data-expanded={isOpen}
        data-testid={testId}
      />
      <div className="ToolIcon__icon">{current.icon}</div>
    </label>
  );

  return (
    <>
      <Tooltip label={`${label}: ${current.tooltip}`}>{trigger}</Tooltip>
      {flyout}
    </>
  );
};
