import clsx from "clsx";
import React from "react";

import {
  CLASSES,
  TOOL_TYPE,
  arrayToMap,
  isShallowEqual,
} from "@excalidraw/common";

import { mutateElement } from "@excalidraw/element";

import { showSelectedShapeActions } from "@excalidraw/element";

import { ShapeCache } from "@excalidraw/element";

import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

import { actionToggleStats } from "../actions";
import { trackEvent } from "../analytics";
import { TunnelsContext, useInitializeTunnels } from "../context/tunnels";
import { UIAppStateContext } from "../context/ui-appState";
import { useAtom, useAtomValue } from "../editor-jotai";

import { t } from "../i18n";
import { getScrollToContentState } from "../scene";

import {
  SelectedShapeActions,
  ShapesSwitcher,
  CompactShapeActions,
} from "./Actions";
import { LoadingMessage } from "./LoadingMessage";
import { LockButton } from "./LockButton";
import { MobileMenu } from "./MobileMenu";
import { PasteChartDialog } from "./PasteChartDialog";
import { Section } from "./Section";
import Stack from "./Stack";
import { UserList } from "./UserList";
import { PenModeButton } from "./PenModeButton";
import Footer from "./footer/Footer";
import { isSidebarDockedAtom } from "./Sidebar/Sidebar";
import MainMenu from "./main-menu/MainMenu";
import { ActiveConfirmDialog } from "./ActiveConfirmDialog";
import { useEditorInterface, useStylesPanelMode } from "./App";
import { OverwriteConfirmDialog } from "./OverwriteConfirm/OverwriteConfirm";
import { DefaultSidebar } from "./DefaultSidebar";
import { TTDDialog } from "./TTDDialog/TTDDialog";
import { Stats } from "./Stats";
import ElementLinkDialog from "./ElementLinkDialog";
import { ErrorDialog } from "./ErrorDialog";
import { EyeDropper, activeEyeDropperAtom } from "./EyeDropper";
import { FixedSideContainer } from "./FixedSideContainer";
import { HelpDialog } from "./HelpDialog";
import { HintViewer } from "./HintViewer";
import { ImageExportDialog } from "./ImageExportDialog";
import { Island } from "./Island";
import { JSONExportDialog } from "./JSONExportDialog";
import { LaserPointerButton } from "./LaserPointerButton";
import { Toast } from "./Toast";
import {
  buildToolbarInsetStyle,
  getStylesPanelPlacement,
  hasToolbarSlotContent,
  isVerticalToolbarEdge,
  STYLES_PANEL_MIN_HEIGHT,
} from "./toolbarFit";

import "./LayerUI.scss";
import "./Toolbar.scss";

import type { ActionManager } from "../actions/manager";

import type { Language } from "../i18n";
import type {
  AppProps,
  AppState,
  ExcalidrawProps,
  BinaryFiles,
  UIAppState,
  AppClassProperties,
  ToolbarConfig,
} from "../types";

interface LayerUIProps {
  actionManager: ActionManager;
  appState: UIAppState;
  files: BinaryFiles;
  canvas: HTMLCanvasElement;
  setAppState: React.Component<any, AppState>["setState"];
  elements: readonly NonDeletedExcalidrawElement[];
  onLockToggle: () => void;
  onHandToolToggle: () => void;
  onPenModeToggle: AppClassProperties["togglePenMode"];
  showExitZenModeBtn: boolean;
  langCode: Language["code"];
  renderTopLeftUI?: ExcalidrawProps["renderTopLeftUI"];
  renderTopRightUI?: ExcalidrawProps["renderTopRightUI"];
  renderCustomStats?: ExcalidrawProps["renderCustomStats"];
  UIOptions: AppProps["UIOptions"];
  onExportImage: AppClassProperties["onExportImage"];
  renderWelcomeScreen: boolean;
  children?: React.ReactNode;
  app: AppClassProperties;
  /** sdamex: режим маркера (переменная модуля App) — чтобы areEqual его видел */
  isHighlighterMode: boolean;
  isCollaborating: boolean;
  toolbarConfig?: ToolbarConfig;
  generateLinkForSelection?: AppProps["generateLinkForSelection"];
}

const DefaultMainMenu: React.FC<{
  UIOptions: AppProps["UIOptions"];
}> = ({ UIOptions }) => {
  return (
    <MainMenu __fallback>
      <MainMenu.DefaultItems.ClearCanvas />
      <MainMenu.DefaultItems.ToggleTheme allowSystemTheme={false} />
      <MainMenu.DefaultItems.ChangeCanvasBackground />
      <MainMenu.Separator />
      <MainMenu.DefaultItems.Preferences />
    </MainMenu>
  );
};

const DefaultOverwriteConfirmDialog = () => {
  return (
    <OverwriteConfirmDialog __fallback>
      <OverwriteConfirmDialog.Actions.SaveToDisk />
      <OverwriteConfirmDialog.Actions.ExportToImage />
    </OverwriteConfirmDialog>
  );
};

const LayerUI = ({
  actionManager,
  appState,
  files,
  setAppState,
  elements,
  canvas,
  onLockToggle,
  onHandToolToggle,
  onPenModeToggle,
  showExitZenModeBtn,
  renderTopLeftUI,
  renderTopRightUI,
  renderCustomStats,
  UIOptions,
  onExportImage,
  renderWelcomeScreen,
  children,
  app,
  isHighlighterMode,
  isCollaborating,
  toolbarConfig,
  generateLinkForSelection,
}: LayerUIProps) => {
  const editorInterface = useEditorInterface();
  const stylesPanelMode = useStylesPanelMode();
  const isCompactStylesPanel = stylesPanelMode === "compact";
  const [isSelectionPopoverOpen, setIsSelectionPopoverOpen] =
    React.useState(false);
  const tunnels = useInitializeTunnels();

  const shapesSectionRef = React.useRef<HTMLElement | null>(null);
  const toolbarStartSlotRef = React.useRef<HTMLDivElement | null>(null);
  const toolbarEndSlotRef = React.useRef<HTMLDivElement | null>(null);
  const [verticalFitMetrics, setVerticalFitMetrics] = React.useState<{
    availableSize: number;
    itemSize: number;
    gap: number;
  }>({
    availableSize: 0,
    itemSize: 36,
    gap: 2,
  });

  const toolbarEdge = toolbarConfig?.edge ?? "top";
  const isVerticalToolbar = isVerticalToolbarEdge(toolbarEdge);
  const toolbarInsetStyle = buildToolbarInsetStyle(toolbarConfig?.insets);
  const configuredDesktopTools =
    toolbarConfig?.tools && toolbarConfig.tools.length > 0
      ? toolbarConfig.tools
      : null;
  const showDesktopLockButton =
    !configuredDesktopTools || configuredDesktopTools.includes("lock");
  // the desktop/tablet toolbar is mounted (see renderFixedSideContainer)
  const isDesktopToolbarShown =
    editorInterface.formFactor !== "phone" &&
    !appState.viewModeEnabled &&
    !toolbarConfig?.collapsed &&
    appState.openDialog?.name !== "elementLinkSelector";
  // a slot takes room only when the host draws something there: SdamEx passes
  // renderEnd on desktop and returns null while the toolbar is not
  // collapsible (review B1, 0.30.23)
  const desktopStartSlot = isDesktopToolbarShown
    ? toolbarConfig?.renderStart?.(false, appState)
    : null;
  const desktopEndSlot = isDesktopToolbarShown
    ? toolbarConfig?.renderEnd?.(false, appState)
    : null;
  const hasDesktopStartSlot = hasToolbarSlotContent(desktopStartSlot);
  const hasDesktopEndSlot = hasToolbarSlotContent(desktopEndSlot);

  const measureVerticalToolbar = React.useCallback(() => {
    const sectionEl = shapesSectionRef.current;
    if (!isVerticalToolbar || !sectionEl) {
      setVerticalFitMetrics((prev) =>
        prev.availableSize === 0
          ? prev
          : { availableSize: 0, itemSize: prev.itemSize, gap: prev.gap },
      );
      return;
    }

    const sectionHeight = sectionEl.clientHeight;
    const coarse =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;

    if (sectionHeight <= 0) {
      setVerticalFitMetrics((prev) =>
        prev.availableSize === 0
          ? prev
          : { availableSize: 0, itemSize: coarse ? 44 : 36, gap: 2 },
      );
      return;
    }

    const parsePx = (value: string | null | undefined): number => {
      if (!value) {
        return 0;
      }
      const parsed = Number.parseFloat(value);
      return Number.isFinite(parsed) ? parsed : 0;
    };

    const islandEl = sectionEl.querySelector<HTMLElement>(".App-toolbar");
    const stackEl = islandEl?.querySelector<HTMLElement>(".Stack_vertical");
    const islandStyle = islandEl ? window.getComputedStyle(islandEl) : null;
    const stackStyle = stackEl ? window.getComputedStyle(stackEl) : null;

    const chrome = islandStyle
      ? parsePx(islandStyle.paddingTop) +
        parsePx(islandStyle.paddingBottom) +
        parsePx(islandStyle.borderTopWidth) +
        parsePx(islandStyle.borderBottomWidth)
      : 14;

    const gap = stackStyle ? parsePx(stackStyle.rowGap || stackStyle.gap) : 2;

    const sampleBtn = sectionEl.querySelector<HTMLElement>(
      ".App-toolbar-container .ToolIcon",
    );
    const measuredBtn = sampleBtn
      ? Math.round(sampleBtn.getBoundingClientRect().height)
      : 0;
    const itemSize = Math.max(coarse ? 44 : 36, measuredBtn);

    const measuredStart = toolbarStartSlotRef.current
      ? Math.round(toolbarStartSlotRef.current.getBoundingClientRect().height)
      : 0;
    const startSize = hasDesktopStartSlot
      ? measuredStart > 0
        ? measuredStart
        : 24
      : 0;

    const measuredEnd = toolbarEndSlotRef.current
      ? Math.round(toolbarEndSlotRef.current.getBoundingClientRect().height)
      : 0;
    const endSize = hasDesktopEndSlot
      ? (measuredEnd > 0 ? measuredEnd : itemSize) + 9 + gap
      : 0;

    const penSize = appState.penDetected ? itemSize + gap : 0;
    const lockSize = showDesktopLockButton ? itemSize + 9 + gap * 2 : 0;
    const slotGaps =
      (hasDesktopStartSlot ? gap : 0) + (hasDesktopEndSlot ? gap : 0);

    const availableSize = Math.max(
      0,
      Math.floor(
        sectionHeight -
          chrome -
          startSize -
          endSize -
          penSize -
          lockSize -
          slotGaps,
      ),
    );

    setVerticalFitMetrics((prev) =>
      prev.availableSize === availableSize &&
      prev.itemSize === itemSize &&
      prev.gap === gap
        ? prev
        : { availableSize, itemSize, gap },
    );
  }, [
    appState.penDetected,
    hasDesktopEndSlot,
    hasDesktopStartSlot,
    isVerticalToolbar,
    showDesktopLockButton,
  ]);

  React.useLayoutEffect(() => {
    if (!isDesktopToolbarShown || !isVerticalToolbar) {
      return;
    }
    measureVerticalToolbar();
    const sectionEl = shapesSectionRef.current;
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && sectionEl) {
      observer = new ResizeObserver(() => {
        measureVerticalToolbar();
      });
      observer.observe(sectionEl);
      if (toolbarStartSlotRef.current) {
        observer.observe(toolbarStartSlotRef.current);
      }
      if (toolbarEndSlotRef.current) {
        observer.observe(toolbarEndSlotRef.current);
      }
    }
    window.addEventListener("resize", measureVerticalToolbar);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measureVerticalToolbar);
    };
  }, [
    isDesktopToolbarShown,
    isVerticalToolbar,
    measureVerticalToolbar,
    toolbarEdge,
  ]);

  // sdamex: the styles panel of the active tool or selection (top-left
  // column) must not sit under the docked toolbar or the fork's collapsed
  // trigger: measured, then shifted by a margin (getStylesPanelPlacement)
  const stylesPanelRef = React.useRef<HTMLDivElement | null>(null);
  const collapsedTriggerRef = React.useRef<HTMLDivElement | null>(null);
  const [stylesPanelPlacement, setStylesPanelPlacement] = React.useState<{
    offsetLeft: number;
    offsetTop: number;
    maxHeight: number | null;
  }>({ offsetLeft: 0, offsetTop: 0, maxHeight: null });
  const stylesPanelMaxHeight = appState.height - 166;
  const hasCollapsedTrigger =
    !appState.viewModeEnabled &&
    !!toolbarConfig?.collapsed &&
    !!toolbarConfig.renderCollapsed;

  const measureStylesPanelPlacement = React.useCallback(() => {
    const panelEl = stylesPanelRef.current;
    const dockEl = toolbarConfig?.collapsed
      ? collapsedTriggerRef.current
      : shapesSectionRef.current?.querySelector<HTMLElement>(".App-toolbar") ??
        null;

    let next: {
      offsetLeft: number;
      offsetTop: number;
      maxHeight: number | null;
    } = { offsetLeft: 0, offsetTop: 0, maxHeight: null };
    if (panelEl && dockEl) {
      // the margins in the DOM are ours: take them out to get the panel's
      // natural place, so a re-measure does not drift
      const appliedLeft = parseFloat(panelEl.style.marginLeft) || 0;
      const appliedTop = parseFloat(panelEl.style.marginTop) || 0;
      const panelRect = panelEl.getBoundingClientRect();
      const dockRect = dockEl.getBoundingClientRect();
      const panel = {
        left: panelRect.left - appliedLeft,
        right: panelRect.right - appliedLeft,
        top: panelRect.top - appliedTop,
        bottom: panelRect.bottom - appliedTop,
      };
      const placement = getStylesPanelPlacement({
        edge: toolbarEdge,
        dock: {
          left: dockRect.left,
          right: dockRect.right,
          top: dockRect.top,
          bottom: dockRect.bottom,
        },
        panel,
        panelMaxBottom: panel.top + Math.max(0, stylesPanelMaxHeight),
      });
      next = {
        offsetLeft: placement.offsetLeft,
        offsetTop: placement.offsetTop,
        maxHeight:
          placement.maxBottom === null
            ? null
            : Math.max(
                STYLES_PANEL_MIN_HEIGHT,
                placement.maxBottom - panel.top,
              ),
      };
    }

    setStylesPanelPlacement((prev) =>
      prev.offsetLeft === next.offsetLeft &&
      prev.offsetTop === next.offsetTop &&
      prev.maxHeight === next.maxHeight
        ? prev
        : next,
    );
  }, [stylesPanelMaxHeight, toolbarConfig?.collapsed, toolbarEdge]);

  React.useLayoutEffect(() => {
    if (editorInterface.formFactor === "phone" || appState.viewModeEnabled) {
      setStylesPanelPlacement((prev) =>
        prev.offsetLeft === 0 && prev.offsetTop === 0 && prev.maxHeight === null
          ? prev
          : { offsetLeft: 0, offsetTop: 0, maxHeight: null },
      );
      return;
    }
    measureStylesPanelPlacement();
    const observed = [
      stylesPanelRef.current,
      shapesSectionRef.current,
      shapesSectionRef.current?.querySelector<HTMLElement>(".App-toolbar"),
      collapsedTriggerRef.current,
    ].filter((el): el is HTMLElement => !!el);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && observed.length > 0) {
      observer = new ResizeObserver(() => {
        measureStylesPanelPlacement();
      });
      for (const el of observed) {
        observer.observe(el);
      }
    }
    window.addEventListener("resize", measureStylesPanelPlacement);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measureStylesPanelPlacement);
    };
  }, [
    appState.viewModeEnabled,
    editorInterface.formFactor,
    hasCollapsedTrigger,
    isDesktopToolbarShown,
    measureStylesPanelPlacement,
    toolbarEdge,
  ]);

  const stylesPanelStyle: React.CSSProperties | undefined =
    stylesPanelPlacement.offsetLeft > 0 || stylesPanelPlacement.offsetTop > 0
      ? {
          marginLeft: stylesPanelPlacement.offsetLeft || undefined,
          marginTop: stylesPanelPlacement.offsetTop || undefined,
        }
      : undefined;
  const stylesPanelIslandMaxHeight =
    stylesPanelPlacement.maxHeight === null
      ? stylesPanelMaxHeight
      : Math.min(stylesPanelMaxHeight, stylesPanelPlacement.maxHeight);

  const spacing = isCompactStylesPanel
    ? {
        menuTopGap: 4,
        toolbarColGap: 4,
        toolbarRowGap: 1,
        toolbarInnerRowGap: 0.5,
        islandPadding: 1,
        collabMarginLeft: 8,
      }
    : {
        menuTopGap: 6,
        toolbarColGap: 4,
        toolbarRowGap: 1,
        toolbarInnerRowGap: 1,
        islandPadding: 1,
        collabMarginLeft: 8,
      };

  const TunnelsJotaiProvider = tunnels.tunnelsJotai.Provider;

  const [eyeDropperState, setEyeDropperState] = useAtom(activeEyeDropperAtom);

  const renderJSONExportDialog = () => {
    if (!UIOptions.canvasActions.export) {
      return null;
    }

    return (
      <JSONExportDialog
        elements={elements}
        appState={appState}
        files={files}
        actionManager={actionManager}
        exportOpts={UIOptions.canvasActions.export}
        canvas={canvas}
        setAppState={setAppState}
      />
    );
  };

  const renderImageExportDialog = () => {
    if (
      !UIOptions.canvasActions.saveAsImage ||
      appState.openDialog?.name !== "imageExport"
    ) {
      return null;
    }

    return (
      <ImageExportDialog
        elements={elements}
        appState={appState}
        files={files}
        actionManager={actionManager}
        onExportImage={onExportImage}
        onCloseRequest={() => setAppState({ openDialog: null })}
        name={app.getName()}
      />
    );
  };

  const renderCanvasActions = () => (
    <div style={{ position: "relative" }}>
      {/* wrapping to Fragment stops React from occasionally complaining
                about identical Keys */}
      <tunnels.MainMenuTunnel.Out />
      {renderWelcomeScreen && <tunnels.WelcomeScreenMenuHintTunnel.Out />}
    </div>
  );

  const renderSelectedShapeActions = () => {
    const isCompactMode = isCompactStylesPanel;

    return (
      <Section
        heading="selectedShapeActions"
        className={clsx("selected-shape-actions zen-mode-transition", {
          "transition-left": appState.zenModeEnabled,
        })}
      >
        {isCompactMode ? (
          <Island
            className={clsx("compact-shape-actions-island")}
            padding={0}
            data-viewport-ui="side"
            data-viewport-ui-name="stylesPanel"
            style={{
              // we want to make sure this doesn't overflow so subtracting the
              // approximate height of hamburgerMenu + footer
              maxHeight: `${stylesPanelIslandMaxHeight}px`,
            }}
          >
            <CompactShapeActions
              appState={appState}
              elementsMap={app.scene.getNonDeletedElementsMap()}
              renderAction={actionManager.renderAction}
              app={app}
              setAppState={setAppState}
            />
          </Island>
        ) : (
          <Island
            className={CLASSES.SHAPE_ACTIONS_MENU}
            padding={1}
            style={{
              // we want to make sure this doesn't overflow so subtracting the
              // approximate height of hamburgerMenu + footer
              maxHeight: `${stylesPanelIslandMaxHeight}px`,
            }}
            data-viewport-ui="side"
            data-viewport-ui-name="stylesPanel"
          >
            <SelectedShapeActions
              appState={appState}
              elementsMap={app.scene.getNonDeletedElementsMap()}
              renderAction={actionManager.renderAction}
              app={app}
            />
          </Island>
        )}
      </Section>
    );
  };

  const renderFixedSideContainer = () => {
    const shouldRenderSelectedShapeActions = showSelectedShapeActions(
      appState,
      elements,
    );

    const shouldShowStats =
      appState.stats.open &&
      !appState.zenModeEnabled &&
      !appState.viewModeEnabled &&
      appState.openDialog?.name !== "elementLinkSelector";

    return (
      <FixedSideContainer side="top">
        <div className="App-menu App-menu_top">
          <Stack.Col
            gap={spacing.menuTopGap}
            className={clsx("App-menu_top__left")}
          >
            {renderCanvasActions()}
            <div
              ref={stylesPanelRef}
              className={clsx("selected-shape-actions-container", {
                "selected-shape-actions-container--compact":
                  isCompactStylesPanel,
              })}
              style={stylesPanelStyle}
            >
              {shouldRenderSelectedShapeActions && renderSelectedShapeActions()}
            </div>
          </Stack.Col>
          {!appState.viewModeEnabled &&
            !toolbarConfig?.collapsed &&
            appState.openDialog?.name !== "elementLinkSelector" &&
            (() => {
              const showLockButton = showDesktopLockButton;
              const ToolbarInnerStack = isVerticalToolbar
                ? Stack.Col
                : Stack.Row;
              const shapesSectionStyle: React.CSSProperties | undefined =
                isVerticalToolbar
                  ? {
                      ...toolbarInsetStyle,
                      ...(toolbarConfig
                        ? {
                            top: "var(--toolbar-top-inset, 3.75rem)",
                            bottom: "var(--toolbar-bottom-inset, 4.5rem)",
                            transform: "none",
                          }
                        : {}),
                    }
                  : Object.keys(toolbarInsetStyle).length > 0
                  ? toolbarInsetStyle
                  : undefined;

              return (
                <Section
                  heading="shapes"
                  sectionRef={shapesSectionRef}
                  className={clsx("shapes-section", {
                    "shapes-section--vertical": isVerticalToolbar,
                  })}
                  style={shapesSectionStyle}
                  data-toolbar-edge={toolbarEdge}
                  data-fork-toolbar-v2={toolbarConfig ? "true" : undefined}
                >
                  {(heading: React.ReactNode) => (
                    <div style={{ position: "relative" }}>
                      {renderWelcomeScreen && (
                        <tunnels.WelcomeScreenToolbarHintTunnel.Out />
                      )}
                      <Stack.Col gap={spacing.toolbarColGap} align="start">
                        <Stack.Row
                          gap={spacing.toolbarRowGap}
                          className={clsx("App-toolbar-container", {
                            "zen-mode": appState.zenModeEnabled,
                            "App-toolbar-container--vertical":
                              isVerticalToolbar,
                          })}
                        >
                          <Island
                            padding={spacing.islandPadding}
                            className={clsx("App-toolbar", {
                              "zen-mode": appState.zenModeEnabled,
                              "App-toolbar--compact": isCompactStylesPanel,
                              "App-toolbar--vertical": isVerticalToolbar,
                            })}
                            data-viewport-ui={
                              toolbarEdge === "top" || toolbarEdge === "bottom"
                                ? toolbarEdge
                                : undefined
                            }
                            data-toolbar-edge={toolbarEdge}
                            data-fork-toolbar-v2={
                              toolbarConfig ? "true" : undefined
                            }
                          >
                            {!isSelectionPopoverOpen && !isVerticalToolbar && (
                              <HintViewer
                                appState={appState}
                                isMobile={
                                  editorInterface.formFactor === "phone"
                                }
                                editorInterface={editorInterface}
                                app={app}
                              />
                            )}
                            {heading}
                            <ToolbarInnerStack gap={spacing.toolbarInnerRowGap}>
                              {hasDesktopStartSlot && (
                                <div
                                  ref={toolbarStartSlotRef}
                                  className="App-toolbar__slot App-toolbar__slot--start"
                                >
                                  {desktopStartSlot}
                                </div>
                              )}
                              <PenModeButton
                                zenModeEnabled={appState.zenModeEnabled}
                                checked={appState.penMode}
                                onChange={() => onPenModeToggle(null)}
                                title={t("toolBar.penMode")}
                                penDetected={appState.penDetected}
                              />
                              {showLockButton && (
                                <LockButton
                                  checked={appState.activeTool.locked}
                                  onChange={onLockToggle}
                                  title={t("toolBar.lock")}
                                />
                              )}

                              {showLockButton && (
                                <div className="App-toolbar__divider" />
                              )}

                              <ShapesSwitcher
                                setAppState={setAppState}
                                activeTool={appState.activeTool}
                                UIOptions={UIOptions}
                                app={app}
                                isHighlighterMode={isHighlighterMode}
                                toolbarConfig={toolbarConfig}
                                onSelectionPopoverOpenChange={
                                  setIsSelectionPopoverOpen
                                }
                                availableMainSize={
                                  isVerticalToolbar
                                    ? verticalFitMetrics.availableSize
                                    : undefined
                                }
                                toolbarItemSize={
                                  isVerticalToolbar
                                    ? verticalFitMetrics.itemSize
                                    : undefined
                                }
                                toolbarGap={
                                  isVerticalToolbar
                                    ? verticalFitMetrics.gap
                                    : undefined
                                }
                              />
                              {hasDesktopEndSlot && (
                                <>
                                  <div className="App-toolbar__divider" />
                                  <div
                                    ref={toolbarEndSlotRef}
                                    className="App-toolbar__slot App-toolbar__slot--end"
                                  >
                                    {desktopEndSlot}
                                  </div>
                                </>
                              )}
                            </ToolbarInnerStack>
                          </Island>
                          {isCollaborating && (
                            <Island
                              style={{
                                marginLeft: spacing.collabMarginLeft,
                                alignSelf: "center",
                                height: "fit-content",
                              }}
                            >
                              <LaserPointerButton
                                title={t("toolBar.laser")}
                                checked={
                                  appState.activeTool.type === TOOL_TYPE.laser
                                }
                                onChange={() =>
                                  app.setActiveTool({ type: TOOL_TYPE.laser })
                                }
                                isMobile
                              />
                            </Island>
                          )}
                        </Stack.Row>
                      </Stack.Col>
                    </div>
                  )}
                </Section>
              );
            })()}
          <div
            className={clsx(
              "layer-ui__wrapper__top-right zen-mode-transition",
              {
                "transition-right": appState.zenModeEnabled,
                "layer-ui__wrapper__top-right--compact": isCompactStylesPanel,
              },
            )}
          >
            {appState.collaborators.size > 0 && (
              <UserList
                collaborators={appState.collaborators}
                userToFollow={appState.userToFollow?.socketId || null}
              />
            )}
            {renderTopRightUI?.(
              editorInterface.formFactor === "phone",
              appState,
            )}
            {shouldShowStats && (
              <Stats
                app={app}
                onClose={() => {
                  actionManager.executeAction(actionToggleStats);
                }}
                renderCustomStats={renderCustomStats}
              />
            )}
          </div>
        </div>
      </FixedSideContainer>
    );
  };

  const renderSidebars = () => {
    return (
      <DefaultSidebar
        __fallback
        onDock={(docked) => {
          trackEvent(
            "sidebar",
            `toggleDock (${docked ? "dock" : "undock"})`,
            `(${
              editorInterface.formFactor === "phone" ? "mobile" : "desktop"
            })`,
          );
        }}
      />
    );
  };

  const isSidebarDocked = useAtomValue(isSidebarDockedAtom);

  const layerUIJSX = (
    <>
      {/* ------------------------- tunneled UI ---------------------------- */}
      {/* make sure we render host app components first so that we can detect
          them first on initial render to optimize layout shift */}
      {children}
      {/* render component fallbacks. Can be rendered anywhere as they'll be
          tunneled away. We only render tunneled components that actually
        have defaults when host do not render anything. */}
      <DefaultMainMenu UIOptions={UIOptions} />
      <DefaultOverwriteConfirmDialog />
      {appState.openDialog?.name === "ttd" && <TTDDialog __fallback />}
      {/* ------------------------------------------------------------------ */}

      {appState.isLoading && <LoadingMessage delay={250} />}
      {appState.errorMessage && (
        <ErrorDialog onClose={() => setAppState({ errorMessage: null })}>
          {appState.errorMessage}
        </ErrorDialog>
      )}
      {eyeDropperState && editorInterface.formFactor !== "phone" && (
        <EyeDropper
          colorPickerType={eyeDropperState.colorPickerType}
          onCancel={() => {
            setEyeDropperState(null);
          }}
          onChange={(colorPickerType, color, selectedElements, { altKey }) => {
            if (
              colorPickerType !== "elementBackground" &&
              colorPickerType !== "elementStroke"
            ) {
              return;
            }

            if (selectedElements.length) {
              for (const element of selectedElements) {
                mutateElement(element, arrayToMap(elements), {
                  [altKey && eyeDropperState.swapPreviewOnAlt
                    ? colorPickerType === "elementBackground"
                      ? "strokeColor"
                      : "backgroundColor"
                    : colorPickerType === "elementBackground"
                    ? "backgroundColor"
                    : "strokeColor"]: color,
                });
                ShapeCache.delete(element);
              }
              app.scene.triggerUpdate();
            } else if (colorPickerType === "elementBackground") {
              setAppState({
                currentItemBackgroundColor: color,
              });
            } else {
              setAppState({ currentItemStrokeColor: color });
            }
          }}
          onSelect={(color, event) => {
            setEyeDropperState((state) => {
              return state?.keepOpenOnAlt && event.altKey ? state : null;
            });
            eyeDropperState?.onSelect?.(color, event);
          }}
        />
      )}
      {appState.openDialog?.name === "help" && (
        <HelpDialog
          onClose={() => {
            setAppState({ openDialog: null });
          }}
        />
      )}
      <ActiveConfirmDialog />
      {appState.openDialog?.name === "elementLinkSelector" && (
        <ElementLinkDialog
          sourceElementId={appState.openDialog.sourceElementId}
          onClose={() => {
            setAppState({
              openDialog: null,
            });
          }}
          scene={app.scene}
          appState={appState}
          generateLinkForSelection={generateLinkForSelection}
        />
      )}
      <tunnels.OverwriteConfirmDialogTunnel.Out />
      {renderImageExportDialog()}
      {renderJSONExportDialog()}
      {appState.openDialog?.name === "charts" && (
        <PasteChartDialog
          data={appState.openDialog.data}
          rawText={appState.openDialog.rawText}
          onClose={() =>
            setAppState({
              openDialog: null,
            })
          }
        />
      )}
      {editorInterface.formFactor === "phone" && (
        <MobileMenu
          app={app}
          isHighlighterMode={isHighlighterMode}
          appState={appState}
          elements={elements}
          actionManager={actionManager}
          renderJSONExportDialog={renderJSONExportDialog}
          renderImageExportDialog={renderImageExportDialog}
          setAppState={setAppState}
          onHandToolToggle={onHandToolToggle}
          onPenModeToggle={onPenModeToggle}
          renderTopLeftUI={renderTopLeftUI}
          renderTopRightUI={renderTopRightUI}
          renderSidebars={renderSidebars}
          renderWelcomeScreen={renderWelcomeScreen}
          UIOptions={UIOptions}
          toolbarConfig={toolbarConfig}
        />
      )}
      {editorInterface.formFactor !== "phone" && (
        <>
          <div
            className="layer-ui__wrapper"
            style={
              appState.openSidebar &&
              isSidebarDocked &&
              editorInterface.canFitSidebar
                ? { width: `calc(100% - var(--right-sidebar-width))` }
                : {}
            }
          >
            {renderWelcomeScreen && <tunnels.WelcomeScreenCenterTunnel.Out />}
            {renderFixedSideContainer()}
            {hasCollapsedTrigger && (
              <div
                ref={collapsedTriggerRef}
                className="toolbar-collapsed-trigger"
                style={toolbarInsetStyle}
                data-toolbar-edge={toolbarEdge}
                data-fork-toolbar-v2="true"
              >
                {toolbarConfig?.renderCollapsed?.(false, appState)}
              </div>
            )}
            <Footer
              appState={appState}
              actionManager={actionManager}
              showExitZenModeBtn={showExitZenModeBtn}
              renderWelcomeScreen={renderWelcomeScreen}
            />
            {(appState.toast || appState.scrolledOutside) && (
              <div className="floating-status-stack">
                {appState.toast && (
                  <Toast
                    message={appState.toast.message}
                    onClose={() => setAppState({ toast: null })}
                    duration={appState.toast.duration}
                    closable={appState.toast.closable}
                  />
                )}
                {!appState.toast && appState.scrolledOutside && (
                  <button
                    type="button"
                    className="scroll-back-to-content"
                    onClick={() => {
                      setAppState((appState) => ({
                        ...getScrollToContentState(elements, appState),
                      }));
                    }}
                  >
                    {t("buttons.scrollBackToContent")}
                  </button>
                )}
              </div>
            )}
          </div>
          {renderSidebars()}
        </>
      )}
    </>
  );

  return (
    <UIAppStateContext.Provider value={appState}>
      <TunnelsJotaiProvider>
        <TunnelsContext.Provider value={tunnels}>
          {layerUIJSX}
        </TunnelsContext.Provider>
      </TunnelsJotaiProvider>
    </UIAppStateContext.Provider>
  );
};

const stripIrrelevantAppStateProps = (appState: AppState): UIAppState => {
  const {
    cursorButton,
    scrollX,
    scrollY,
    zoom,
    shouldCacheIgnoreZoom,
    snapLines,
    originSnapOffset,
    suggestedBinding,
    frameToHighlight,
    elementsToHighlight,
    ...ret
  } = appState;
  return ret;
};

const areEqual = (prevProps: LayerUIProps, nextProps: LayerUIProps) => {
  // short-circuit early
  if (prevProps.children !== nextProps.children) {
    return false;
  }

  const { canvas: _pC, appState: prevAppState, ...prev } = prevProps;
  const { canvas: _nC, appState: nextAppState, ...next } = nextProps;

  return (
    isShallowEqual(
      // asserting AppState because we're being passed the whole AppState
      // but resolve to only the UI-relevant props
      stripIrrelevantAppStateProps(prevAppState as AppState),
      stripIrrelevantAppStateProps(nextAppState as AppState),
      {
        selectedElementIds: isShallowEqual,
        selectedGroupIds: isShallowEqual,
      },
    ) && isShallowEqual(prev, next)
  );
};

export default React.memo(LayerUI, areEqual);
