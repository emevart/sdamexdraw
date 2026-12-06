import clsx from "clsx";
import { Fragment, useRef, useState } from "react";
import { Popover } from "radix-ui";

import {
  CLASSES,
  KEYS,
  capitalizeString,
  isTransparent,
} from "@excalidraw/common";

import {
  shouldAllowVerticalAlign,
  suppportsHorizontalAlign,
  hasBoundTextElement,
  isElbowArrow,
  isImageElement,
  isLinearElement,
  isTextElement,
  isArrowElement,
  hasStrokeColor,
  toolIsArrow,
} from "@excalidraw/element";

import type {
  ExcalidrawElement,
  ExcalidrawElementType,
  NonDeletedElementsMap,
  NonDeletedSceneElementsMap,
} from "@excalidraw/element/types";

import { actionToggleZenMode } from "../actions";

import { alignActionsPredicate } from "../actions/actionAlign";
import { trackEvent } from "../analytics";

import { t } from "../i18n";
import {
  canChangeRoundness,
  canHaveArrowheads,
  getTargetElements,
  hasBackground,
  hasSloppiness,
  hasStrokeStyle,
  hasStrokeWidth,
} from "../scene";

import { getFormValue } from "../actions/actionProperties";

import { useTextEditorFocus } from "../hooks/useTextEditorFocus";

import { actionToggleViewMode } from "../actions/actionToggleViewMode";

import { SHAPES, getToolShortcutKeys } from "./shapes";

import "./Actions.scss";

import { useEditorInterface, useExcalidrawContainer } from "./App";
import Stack from "./Stack";
import { ToolButton } from "./ToolButton";
import {
  ToolbarGroup,
  getToolbarItemView,
  useToolbarGroups,
} from "./ToolbarGroup";
import { Tooltip } from "./Tooltip";
import DropdownMenu from "./dropdownMenu/DropdownMenu";
import { PropertiesPopover } from "./PropertiesPopover";
import {
  EmbedIcon,
  extraToolsIcon,
  frameToolIcon,
  laserPointerToolIcon,
  LassoIcon,
  sharpArrowIcon,
  roundArrowIcon,
  elbowArrowIcon,
  TextSizeIcon,
  adjustmentsIcon,
  DotsHorizontalIcon,
  ImageIcon,
  pencilIcon,
  LockedIcon,
  UnlockedIcon,
  settingsIcon,
} from "./icons";
import {
  fitToolbarTools,
  getToolbarPopoverSide,
  hasToolbarSlotContent,
} from "./toolbarFit";
import {
  TOOLBAR_SHAPE_PRESETS,
  getToolbarLayout,
  getToolbarPlaceForTool,
} from "./toolbarGroups";

import { Island } from "./Island";

import type {
  AppClassProperties,
  AppProps,
  UIAppState,
  AppState,
  ToolbarConfig,
} from "../types";
import type { ActionManager } from "../actions/manager";
import type { ToolbarGroupId, ToolbarPlaceId } from "./toolbarGroups";

// Common CSS class combinations
const PROPERTIES_CLASSES = clsx([
  CLASSES.SHAPE_ACTIONS_THEME_SCOPE,
  "properties-content",
]);

export const canChangeStrokeColor = (
  appState: UIAppState,
  targetElements: ExcalidrawElement[],
) => {
  let commonSelectedType: ExcalidrawElementType | null =
    targetElements[0]?.type || null;

  for (const element of targetElements) {
    if (element.type !== commonSelectedType) {
      commonSelectedType = null;
      break;
    }
  }

  return (
    (hasStrokeColor(appState.activeTool.type) &&
      commonSelectedType !== "image" &&
      commonSelectedType !== "frame" &&
      commonSelectedType !== "magicframe") ||
    targetElements.some((element) => hasStrokeColor(element.type))
  );
};

export const canChangeBackgroundColor = (
  appState: UIAppState,
  targetElements: ExcalidrawElement[],
) => {
  return (
    hasBackground(appState.activeTool.type) ||
    targetElements.some((element) => hasBackground(element.type))
  );
};

export const SelectedShapeActions = ({
  appState,
  elementsMap,
  renderAction,
  app,
}: {
  appState: UIAppState;
  elementsMap: NonDeletedElementsMap | NonDeletedSceneElementsMap;
  renderAction: ActionManager["renderAction"];
  app: AppClassProperties;
}) => {
  const targetElements = getTargetElements(elementsMap, appState);

  let isSingleElementBoundContainer = false;
  if (
    targetElements.length === 2 &&
    (hasBoundTextElement(targetElements[0]) ||
      hasBoundTextElement(targetElements[1]))
  ) {
    isSingleElementBoundContainer = true;
  }
  const isEditingTextOrNewElement = Boolean(
    appState.editingTextElement || appState.newElement,
  );
  const editorInterface = useEditorInterface();
  const isRTL = document.documentElement.getAttribute("dir") === "rtl";

  const showFillIcons =
    (hasBackground(appState.activeTool.type) &&
      !isTransparent(appState.currentItemBackgroundColor)) ||
    targetElements.some(
      (element) =>
        hasBackground(element.type) && !isTransparent(element.backgroundColor),
    );

  const showLinkIcon =
    targetElements.length === 1 || isSingleElementBoundContainer;

  const showLineEditorAction =
    appState.selectedLinearElement &&
    !appState.selectedLinearElement.isEditing &&
    targetElements.length === 1 &&
    isLinearElement(targetElements[0]) &&
    !isElbowArrow(targetElements[0]);

  const showCropEditorAction =
    !appState.croppingElementId &&
    targetElements.length === 1 &&
    isImageElement(targetElements[0]);

  const showAlignActions =
    !isSingleElementBoundContainer && alignActionsPredicate(appState, app);

  return (
    <div className="selected-shape-actions">
      <div>
        {canChangeStrokeColor(appState, targetElements) &&
          renderAction("changeStrokeColor")}
      </div>
      {canChangeBackgroundColor(appState, targetElements) && (
        <div>{renderAction("changeBackgroundColor")}</div>
      )}
      {showFillIcons && renderAction("changeFillStyle")}

      {(hasStrokeWidth(appState.activeTool.type) ||
        targetElements.some((element) => hasStrokeWidth(element.type))) &&
        renderAction("changeStrokeWidth")}

      {(appState.activeTool.type === "freedraw" ||
        targetElements.some((element) => element.type === "freedraw")) &&
        renderAction("changeStrokeShape")}

      {(hasStrokeStyle(appState.activeTool.type) ||
        targetElements.some((element) => hasStrokeStyle(element.type))) && (
        <>{renderAction("changeStrokeStyle")}</>
      )}

      {(canChangeRoundness(appState.activeTool.type) ||
        targetElements.some((element) => canChangeRoundness(element.type))) && (
        <>{renderAction("changeRoundness")}</>
      )}

      {(toolIsArrow(appState.activeTool.type) ||
        targetElements.some((element) => toolIsArrow(element.type))) && (
        <>{renderAction("changeArrowType")}</>
      )}

      {(appState.activeTool.type === "text" ||
        targetElements.some(isTextElement)) && (
        <>
          <fieldset>{renderAction("changeFontFamily")}</fieldset>
          {renderAction("changeFontSize")}
          {(appState.activeTool.type === "text" ||
            suppportsHorizontalAlign(targetElements, elementsMap)) &&
            renderAction("changeTextAlign")}
        </>
      )}

      {shouldAllowVerticalAlign(targetElements, elementsMap) &&
        renderAction("changeVerticalAlign")}
      {(canHaveArrowheads(appState.activeTool.type) ||
        targetElements.some((element) => canHaveArrowheads(element.type))) && (
        <>{renderAction("changeArrowhead")}</>
      )}

      {renderAction("changeOpacity")}

      <fieldset>
        <legend>{t("labels.layers")}</legend>
        <div className="buttonList">
          {renderAction("sendToBack")}
          {renderAction("sendBackward")}
          {renderAction("bringForward")}
          {renderAction("bringToFront")}
        </div>
      </fieldset>

      {showAlignActions && !isSingleElementBoundContainer && (
        <fieldset>
          <legend>{t("labels.align")}</legend>
          <div className="buttonList">
            {
              // swap this order for RTL so the button positions always match their action
              // (i.e. the leftmost button aligns left)
            }
            {isRTL ? (
              <>
                {renderAction("alignRight")}
                {renderAction("alignHorizontallyCentered")}
                {renderAction("alignLeft")}
              </>
            ) : (
              <>
                {renderAction("alignLeft")}
                {renderAction("alignHorizontallyCentered")}
                {renderAction("alignRight")}
              </>
            )}
            {targetElements.length > 2 &&
              renderAction("distributeHorizontally")}
            {/* breaks the row ˇˇ */}
            <div style={{ flexBasis: "100%", height: 0 }} />
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: ".5rem",
                marginTop: "-0.5rem",
              }}
            >
              {renderAction("alignTop")}
              {renderAction("alignVerticallyCentered")}
              {renderAction("alignBottom")}
              {targetElements.length > 2 &&
                renderAction("distributeVertically")}
            </div>
          </div>
        </fieldset>
      )}
      {!isEditingTextOrNewElement && targetElements.length > 0 && (
        <fieldset>
          <legend>{t("labels.actions")}</legend>
          <div className="buttonList">
            {editorInterface.formFactor !== "phone" &&
              renderAction("duplicateSelection")}
            {editorInterface.formFactor !== "phone" &&
              renderAction("deleteSelectedElements")}
            {renderAction("group")}
            {renderAction("ungroup")}
            {showLinkIcon && renderAction("hyperlink")}
            {showCropEditorAction && renderAction("cropEditor")}
            {showLineEditorAction && renderAction("toggleLinearEditor")}
          </div>
        </fieldset>
      )}
    </div>
  );
};

export const CombinedShapeProperties = ({
  appState,
  renderAction,
  setAppState,
  targetElements,
  container,
}: {
  targetElements: ExcalidrawElement[];
  appState: UIAppState;
  renderAction: ActionManager["renderAction"];
  setAppState: React.Component<any, AppState>["setState"];
  container: HTMLDivElement | null;
}) => {
  const showFillIcons =
    (hasBackground(appState.activeTool.type) &&
      !isTransparent(appState.currentItemBackgroundColor)) ||
    targetElements.some(
      (element) =>
        hasBackground(element.type) && !isTransparent(element.backgroundColor),
    );

  const shouldShowCombinedProperties =
    targetElements.length > 0 ||
    (appState.activeTool.type !== "selection" &&
      appState.activeTool.type !== "eraser" &&
      appState.activeTool.type !== "hand" &&
      appState.activeTool.type !== "laser" &&
      appState.activeTool.type !== "lasso");
  const isOpen = appState.openPopup === "compactStrokeStyles";

  if (!shouldShowCombinedProperties) {
    return null;
  }

  return (
    <div className="compact-action-item">
      <Popover.Root
        open={isOpen}
        onOpenChange={(open) => {
          if (open) {
            setAppState({ openPopup: "compactStrokeStyles" });
          } else {
            setAppState({ openPopup: null });
          }
        }}
      >
        <Tooltip label={t("labels.strokeOptions")}>
          <Popover.Trigger asChild>
            <button
              type="button"
              className={clsx("compact-action-button properties-trigger", {
                active: isOpen,
              })}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();

                setAppState({
                  openPopup: isOpen ? null : "compactStrokeStyles",
                });
              }}
            >
              {adjustmentsIcon}
            </button>
          </Popover.Trigger>
        </Tooltip>
        {isOpen && (
          <PropertiesPopover
            className={PROPERTIES_CLASSES}
            container={container}
            style={{ maxWidth: "13rem" }}
            onClose={() => {}}
          >
            <div className="selected-shape-actions">
              {showFillIcons && renderAction("changeFillStyle")}
              {(hasStrokeWidth(appState.activeTool.type) ||
                targetElements.some((element) =>
                  hasStrokeWidth(element.type),
                )) &&
                renderAction("changeStrokeWidth")}
              {(hasStrokeStyle(appState.activeTool.type) ||
                targetElements.some((element) =>
                  hasStrokeStyle(element.type),
                )) &&
                renderAction("changeStrokeStyle")}
              {/* sdamex: the pen has a stroke style but no sloppiness, it
                  would only change the next shapes */}
              {(hasSloppiness(appState.activeTool.type) ||
                targetElements.some((element) =>
                  hasSloppiness(element.type),
                )) &&
                renderAction("changeSloppiness")}
              {(canChangeRoundness(appState.activeTool.type) ||
                targetElements.some((element) =>
                  canChangeRoundness(element.type),
                )) &&
                renderAction("changeRoundness")}
              {renderAction("changeOpacity")}
            </div>
          </PropertiesPopover>
        )}
      </Popover.Root>
    </div>
  );
};

export const CombinedArrowProperties = ({
  appState,
  renderAction,
  setAppState,
  targetElements,
  container,
  app,
}: {
  targetElements: ExcalidrawElement[];
  appState: UIAppState;
  renderAction: ActionManager["renderAction"];
  setAppState: React.Component<any, AppState>["setState"];
  container: HTMLDivElement | null;
  app: AppClassProperties;
}) => {
  const showShowArrowProperties =
    toolIsArrow(appState.activeTool.type) ||
    targetElements.some((element) => toolIsArrow(element.type));
  const isOpen = appState.openPopup === "compactArrowProperties";

  if (!showShowArrowProperties) {
    return null;
  }

  return (
    <div className="compact-action-item">
      <Popover.Root
        open={isOpen}
        onOpenChange={(open) => {
          if (open) {
            setAppState({ openPopup: "compactArrowProperties" });
          } else {
            setAppState({ openPopup: null });
          }
        }}
      >
        <Tooltip label={t("labels.arrowtypes")}>
          <Popover.Trigger asChild>
            <button
              type="button"
              className={clsx("compact-action-button properties-trigger", {
                active: isOpen,
              })}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();

                setAppState({
                  openPopup: isOpen ? null : "compactArrowProperties",
                });
              }}
            >
              {(() => {
                // Show an icon based on the current arrow type
                const arrowType = getFormValue(
                  targetElements,
                  app,
                  (element) => {
                    if (isArrowElement(element)) {
                      return element.elbowed
                        ? "elbow"
                        : element.roundness
                        ? "round"
                        : "sharp";
                    }
                    return null;
                  },
                  (element) => isArrowElement(element),
                  (hasSelection) =>
                    hasSelection ? null : appState.currentItemArrowType,
                );

                if (arrowType === "elbow") {
                  return elbowArrowIcon;
                }
                if (arrowType === "round") {
                  return roundArrowIcon;
                }
                return sharpArrowIcon;
              })()}
            </button>
          </Popover.Trigger>
        </Tooltip>
        {isOpen && (
          <PropertiesPopover
            container={container}
            className="properties-content"
            style={{ maxWidth: "13rem" }}
            onClose={() => {}}
          >
            {renderAction("changeArrowProperties")}
          </PropertiesPopover>
        )}
      </Popover.Root>
    </div>
  );
};

export const CombinedTextProperties = ({
  appState,
  renderAction,
  setAppState,
  targetElements,
  container,
  elementsMap,
}: {
  appState: UIAppState;
  renderAction: ActionManager["renderAction"];
  setAppState: React.Component<any, AppState>["setState"];
  targetElements: ExcalidrawElement[];
  container: HTMLDivElement | null;
  elementsMap: NonDeletedElementsMap | NonDeletedSceneElementsMap;
}) => {
  const { saveCaretPosition, restoreCaretPosition } = useTextEditorFocus();
  const isOpen = appState.openPopup === "compactTextProperties";

  return (
    <div className="compact-action-item">
      <Popover.Root
        open={isOpen}
        onOpenChange={(open) => {
          if (open) {
            if (appState.editingTextElement) {
              saveCaretPosition();
            }
            setAppState({ openPopup: "compactTextProperties" });
          } else {
            setAppState({ openPopup: null });
            if (appState.editingTextElement) {
              restoreCaretPosition();
            }
          }
        }}
      >
        <Tooltip label={t("labels.textAlign")}>
          <Popover.Trigger asChild>
            <button
              type="button"
              className={clsx("compact-action-button properties-trigger", {
                active: isOpen,
              })}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();

                if (isOpen) {
                  setAppState({ openPopup: null });
                } else {
                  if (appState.editingTextElement) {
                    saveCaretPosition();
                  }
                  setAppState({ openPopup: "compactTextProperties" });
                }
              }}
            >
              {TextSizeIcon}
            </button>
          </Popover.Trigger>
        </Tooltip>
        {appState.openPopup === "compactTextProperties" && (
          <PropertiesPopover
            className={PROPERTIES_CLASSES}
            container={container}
            style={{ maxWidth: "13rem" }}
            // Improve focus handling for text editing scenarios
            preventAutoFocusOnTouch={!!appState.editingTextElement}
            onClose={() => {
              // Refocus text editor when popover closes with caret restoration
              if (appState.editingTextElement) {
                restoreCaretPosition();
              }
            }}
          >
            <div className="selected-shape-actions">
              {(appState.activeTool.type === "text" ||
                targetElements.some(isTextElement)) &&
                renderAction("changeFontSize")}
              {(appState.activeTool.type === "text" ||
                suppportsHorizontalAlign(targetElements, elementsMap)) &&
                renderAction("changeTextAlign")}
              {shouldAllowVerticalAlign(targetElements, elementsMap) &&
                renderAction("changeVerticalAlign")}
            </div>
          </PropertiesPopover>
        )}
      </Popover.Root>
    </div>
  );
};

export const CombinedExtraActions = ({
  appState,
  renderAction,
  targetElements,
  setAppState,
  container,
  app,
  showDuplicate,
  showDelete,
}: {
  appState: UIAppState;
  targetElements: ExcalidrawElement[];
  renderAction: ActionManager["renderAction"];
  setAppState: React.Component<any, AppState>["setState"];
  container: HTMLDivElement | null;
  app: AppClassProperties;
  showDuplicate?: boolean;
  showDelete?: boolean;
}) => {
  const isEditingTextOrNewElement = Boolean(
    appState.editingTextElement || appState.newElement,
  );
  const showCropEditorAction =
    !appState.croppingElementId &&
    targetElements.length === 1 &&
    isImageElement(targetElements[0]);
  const showLinkIcon = targetElements.length === 1;
  const showAlignActions = alignActionsPredicate(appState, app);
  let isSingleElementBoundContainer = false;
  if (
    targetElements.length === 2 &&
    (hasBoundTextElement(targetElements[0]) ||
      hasBoundTextElement(targetElements[1]))
  ) {
    isSingleElementBoundContainer = true;
  }

  const isRTL = document.documentElement.getAttribute("dir") === "rtl";
  const isOpen = appState.openPopup === "compactOtherProperties";

  if (isEditingTextOrNewElement || targetElements.length === 0) {
    return null;
  }

  return (
    <div className="compact-action-item">
      <Popover.Root
        open={isOpen}
        onOpenChange={(open) => {
          if (open) {
            setAppState({ openPopup: "compactOtherProperties" });
          } else {
            setAppState({ openPopup: null });
          }
        }}
      >
        <Tooltip label={t("labels.actions")}>
          <Popover.Trigger asChild>
            <button
              type="button"
              className={clsx("compact-action-button properties-trigger", {
                active: isOpen,
              })}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setAppState({
                  openPopup: isOpen ? null : "compactOtherProperties",
                });
              }}
            >
              {DotsHorizontalIcon}
            </button>
          </Popover.Trigger>
        </Tooltip>
        {isOpen && (
          <PropertiesPopover
            className={PROPERTIES_CLASSES}
            container={container}
            style={{
              maxWidth: "12rem",
              justifyContent: "center",
              alignItems: "center",
            }}
            onClose={() => {}}
          >
            <div className="selected-shape-actions">
              <fieldset>
                <legend>{t("labels.layers")}</legend>
                <div className="buttonList">
                  {renderAction("sendToBack")}
                  {renderAction("sendBackward")}
                  {renderAction("bringForward")}
                  {renderAction("bringToFront")}
                </div>
              </fieldset>

              {showAlignActions && !isSingleElementBoundContainer && (
                <fieldset>
                  <legend>{t("labels.align")}</legend>
                  <div className="buttonList">
                    {isRTL ? (
                      <>
                        {renderAction("alignRight")}
                        {renderAction("alignHorizontallyCentered")}
                        {renderAction("alignLeft")}
                      </>
                    ) : (
                      <>
                        {renderAction("alignLeft")}
                        {renderAction("alignHorizontallyCentered")}
                        {renderAction("alignRight")}
                      </>
                    )}
                    {targetElements.length > 2 &&
                      renderAction("distributeHorizontally")}
                    {/* breaks the row ˇˇ */}
                    <div style={{ flexBasis: "100%", height: 0 }} />
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: ".5rem",
                        marginTop: "-0.5rem",
                      }}
                    >
                      {renderAction("alignTop")}
                      {renderAction("alignVerticallyCentered")}
                      {renderAction("alignBottom")}
                      {targetElements.length > 2 &&
                        renderAction("distributeVertically")}
                    </div>
                  </div>
                </fieldset>
              )}
              <fieldset>
                <legend>{t("labels.actions")}</legend>
                <div className="buttonList">
                  {renderAction("group")}
                  {renderAction("ungroup")}
                  {showLinkIcon && renderAction("hyperlink")}
                  {showCropEditorAction && renderAction("cropEditor")}
                  {showDuplicate && renderAction("duplicateSelection")}
                  {showDelete && renderAction("deleteSelectedElements")}
                </div>
              </fieldset>
            </div>
          </PropertiesPopover>
        )}
      </Popover.Root>
    </div>
  );
};

export const LinearEditorAction = ({
  appState,
  renderAction,
  targetElements,
}: {
  appState: UIAppState;
  targetElements: ExcalidrawElement[];
  renderAction: ActionManager["renderAction"];
}) => {
  const showLineEditorAction =
    appState.selectedLinearElement &&
    !appState.selectedLinearElement.isEditing &&
    targetElements.length === 1 &&
    isLinearElement(targetElements[0]) &&
    !isElbowArrow(targetElements[0]);

  if (!showLineEditorAction) {
    return null;
  }

  return (
    <div className="compact-action-item">
      {renderAction("toggleLinearEditor")}
    </div>
  );
};

export const CompactShapeActions = ({
  appState,
  elementsMap,
  renderAction,
  app,
  setAppState,
}: {
  appState: UIAppState;
  elementsMap: NonDeletedElementsMap | NonDeletedSceneElementsMap;
  renderAction: ActionManager["renderAction"];
  app: AppClassProperties;
  setAppState: React.Component<any, AppState>["setState"];
}) => {
  const targetElements = getTargetElements(elementsMap, appState);
  const { container } = useExcalidrawContainer();

  const isEditingTextOrNewElement = Boolean(
    appState.editingTextElement || appState.newElement,
  );

  const showLineEditorAction =
    appState.selectedLinearElement &&
    !appState.selectedLinearElement.isEditing &&
    targetElements.length === 1 &&
    isLinearElement(targetElements[0]) &&
    !isElbowArrow(targetElements[0]);

  return (
    <div className="compact-shape-actions">
      {/* Stroke Color */}
      {canChangeStrokeColor(appState, targetElements) && (
        <div className={clsx("compact-action-item")}>
          {renderAction("changeStrokeColor")}
        </div>
      )}

      {/* Background Color */}
      {canChangeBackgroundColor(appState, targetElements) && (
        <div className="compact-action-item">
          {renderAction("changeBackgroundColor")}
        </div>
      )}

      <CombinedShapeProperties
        appState={appState}
        renderAction={renderAction}
        setAppState={setAppState}
        targetElements={targetElements}
        container={container}
      />

      <CombinedArrowProperties
        appState={appState}
        renderAction={renderAction}
        setAppState={setAppState}
        targetElements={targetElements}
        container={container}
        app={app}
      />
      {/* Linear Editor */}
      {showLineEditorAction && (
        <div className="compact-action-item">
          {renderAction("toggleLinearEditor")}
        </div>
      )}

      {/* Text Properties */}
      {(appState.activeTool.type === "text" ||
        targetElements.some(isTextElement)) && (
        <>
          <div className="compact-action-item">
            {renderAction("changeFontFamily")}
          </div>
          <CombinedTextProperties
            appState={appState}
            renderAction={renderAction}
            setAppState={setAppState}
            targetElements={targetElements}
            container={container}
            elementsMap={elementsMap}
          />
        </>
      )}

      {/* Dedicated Copy Button */}
      {!isEditingTextOrNewElement && targetElements.length > 0 && (
        <div className="compact-action-item">
          {renderAction("duplicateSelection")}
        </div>
      )}

      {/* Dedicated Delete Button */}
      {!isEditingTextOrNewElement && targetElements.length > 0 && (
        <div className="compact-action-item">
          {renderAction("deleteSelectedElements")}
        </div>
      )}

      <CombinedExtraActions
        appState={appState}
        renderAction={renderAction}
        targetElements={targetElements}
        setAppState={setAppState}
        container={container}
        app={app}
      />
    </div>
  );
};

export const MobileShapeActions = ({
  appState,
  elementsMap,
  renderAction,
  app,
  setAppState,
}: {
  appState: UIAppState;
  elementsMap: NonDeletedElementsMap | NonDeletedSceneElementsMap;
  renderAction: ActionManager["renderAction"];
  app: AppClassProperties;
  setAppState: React.Component<any, AppState>["setState"];
}) => {
  const targetElements = getTargetElements(elementsMap, appState);
  const { container } = useExcalidrawContainer();
  const mobileActionsRef = useRef<HTMLDivElement>(null);

  const ACTIONS_WIDTH =
    mobileActionsRef.current?.getBoundingClientRect()?.width ?? 0;

  // 7 actions + 2 for undo/redo
  const MIN_ACTIONS = 9;

  const GAP = 6;
  const WIDTH = 32;

  const MIN_WIDTH = MIN_ACTIONS * WIDTH + (MIN_ACTIONS - 1) * GAP;

  const ADDITIONAL_WIDTH = WIDTH + GAP;

  const showDeleteOutside = ACTIONS_WIDTH >= MIN_WIDTH + ADDITIONAL_WIDTH;
  const showDuplicateOutside =
    ACTIONS_WIDTH >= MIN_WIDTH + 2 * ADDITIONAL_WIDTH;

  return (
    <Island
      className="compact-shape-actions mobile-shape-actions"
      style={{
        flexDirection: "row",
        boxShadow: "none",
        padding: 0,
        zIndex: 2,
        backgroundColor: "transparent",
        height: WIDTH * 1.35,
        marginBottom: 4,
        alignItems: "center",
        gap: GAP,
        pointerEvents: "none",
      }}
      ref={mobileActionsRef}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          gap: GAP,
          flex: 1,
        }}
      >
        {canChangeStrokeColor(appState, targetElements) && (
          <div className={clsx("compact-action-item")}>
            {renderAction("changeStrokeColor")}
          </div>
        )}
        {canChangeBackgroundColor(appState, targetElements) && (
          <div className="compact-action-item">
            {renderAction("changeBackgroundColor")}
          </div>
        )}
        <CombinedShapeProperties
          appState={appState}
          renderAction={renderAction}
          setAppState={setAppState}
          targetElements={targetElements}
          container={container}
        />
        {/* Combined Arrow Properties */}
        <CombinedArrowProperties
          appState={appState}
          renderAction={renderAction}
          setAppState={setAppState}
          targetElements={targetElements}
          container={container}
          app={app}
        />
        {/* Linear Editor */}
        <LinearEditorAction
          appState={appState}
          renderAction={renderAction}
          targetElements={targetElements}
        />
        {/* Text Properties */}
        {(appState.activeTool.type === "text" ||
          targetElements.some(isTextElement)) && (
          <>
            <div className="compact-action-item">
              {renderAction("changeFontFamily")}
            </div>
            <CombinedTextProperties
              appState={appState}
              renderAction={renderAction}
              setAppState={setAppState}
              targetElements={targetElements}
              container={container}
              elementsMap={elementsMap}
            />
          </>
        )}

        {/* Combined Other Actions */}
        <CombinedExtraActions
          appState={appState}
          renderAction={renderAction}
          targetElements={targetElements}
          setAppState={setAppState}
          container={container}
          app={app}
          showDuplicate={!showDuplicateOutside}
          showDelete={!showDeleteOutside}
        />
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          gap: GAP,
        }}
      >
        <div className="compact-action-item">{renderAction("undo")}</div>
        <div className="compact-action-item">{renderAction("redo")}</div>
        {showDuplicateOutside && (
          <div className="compact-action-item">
            {renderAction("duplicateSelection")}
          </div>
        )}
        {showDeleteOutside && (
          <div className="compact-action-item">
            {renderAction("deleteSelectedElements")}
          </div>
        )}
      </div>
    </Island>
  );
};

export const ShapesSwitcher = ({
  activeTool,
  setAppState,
  app,
  isHighlighterMode,
  UIOptions,
  toolbarConfig,
  onGroupOpenChange,
  onLockToggle,
  availableMainSize,
  toolbarItemSize,
  toolbarGap,
}: {
  activeTool: UIAppState["activeTool"];
  setAppState: React.Component<any, AppState>["setState"];
  app: AppClassProperties;
  isHighlighterMode: boolean;
  UIOptions: AppProps["UIOptions"];
  toolbarConfig?: ToolbarConfig;
  /** An open group hides the second level and the hint (toolbar v2). */
  onGroupOpenChange?: (isOpen: boolean) => void;
  onLockToggle?: () => void;
  availableMainSize?: number;
  toolbarItemSize?: number;
  toolbarGap?: number;
}) => {
  const [isExtraToolsMenuOpen, setIsExtraToolsMenuOpen] = useState(false);
  const toolbarEdge = toolbarConfig?.edge ?? "top";
  const popoverSide = getToolbarPopoverSide(toolbarEdge);

  // upstream #11551 (partial cherry-pick): a pen detected on a tool button's
  // pointer-down, to be applied (enabling pen mode) only after the tap's
  // `change` has committed -- see the tool button handlers below.
  const pendingPenDetectionRef = useRef(false);

  const groups = useToolbarGroups({
    app,
    setAppState,
    isHighlighterMode,
    onOpenChange: onGroupOpenChange,
  });

  // host slots, rendered once: shown in the toolbar or in "More"
  const hostInsertNode = app.props.renderToolbarInsert?.(false, app.state);
  const hostFormulaNode = app.props.renderToolbarExtra?.(false, app.state);
  const hasHostInsert = app.props.renderToolbarInsert
    ? hasToolbarSlotContent(hostInsertNode)
    : UIOptions.tools?.image !== false;

  const layout = getToolbarLayout({
    tools: toolbarConfig?.tools,
    isPhone: false,
    hasFormula: hasToolbarSlotContent(hostFormulaNode),
    hasInsert: hasHostInsert,
  });

  const frameToolSelected = activeTool.type === "frame";
  const laserToolSelected = activeTool.type === "laser";
  const lassoToolSelected =
    activeTool.type === "lasso" &&
    app.state.preferredSelectionTool.type !== "lasso";
  const embeddableToolSelected = activeTool.type === "embeddable";

  const renderToolButton = (value: "eraser" | "text" | "image") => {
    const view = getToolbarItemView(value);
    const shape = SHAPES.find((entry) => entry.value === value);
    const shortcutKeys = shape
      ? getToolShortcutKeys(shape.key, shape.numericKey)
      : [];
    const letter =
      shape?.key &&
      capitalizeString(
        typeof shape.key === "string" ? shape.key : shape.key[0],
      );
    return (
      <ToolButton
        className={clsx("Shape", { fillable: !!shape?.fillable })}
        key={value}
        type="radio"
        icon={view.icon}
        checked={activeTool.type === value}
        name="editor-current-shape"
        title={view.tooltip}
        keyBindingLabel={shape?.numericKey || letter}
        aria-label={view.title}
        aria-keyshortcuts={shortcutKeys.join(" ") || undefined}
        data-testid={`toolbar-${value}`}
        onPointerDown={({ pointerType }) => {
          // Detect the pen here (pointerType is reliable on pointer-down)
          // but DON'T enable pen mode yet: calling setState mid-gesture
          // re-renders the controlled radio and, on iOS/iPadOS, aborts
          // the ensuing click so the tool isn't selected on the first pen
          // tap. Defer it until the tap's `change` has committed (below).
          if (!app.state.penDetected && pointerType === "pen") {
            pendingPenDetectionRef.current = true;
          }
        }}
        onChange={() => {
          if (app.state.activeTool.type !== value) {
            trackEvent("toolbar", value, "ui");
          }
          app.setActiveTool({ type: value });
          if (pendingPenDetectionRef.current) {
            pendingPenDetectionRef.current = false;
            requestAnimationFrame(() => app.detectPen());
          }
        }}
      />
    );
  };

  const groupLabels: Record<ToolbarGroupId, string> = {
    selection: capitalizeString(t("toolBar.groupSelection")),
    freedraw: capitalizeString(t("toolBar.groupFreedraw")),
    shapes: capitalizeString(t("toolBar.groupShapes")),
  };

  const renderGroup = (group: ToolbarGroupId) => {
    const items = layout.groups[group];
    const moreItems =
      group === "shapes" && layout.hasShapePresets ? TOOLBAR_SHAPE_PRESETS : [];
    return (
      <ToolbarGroup
        key={group}
        app={app}
        group={group}
        label={groupLabels[group]}
        items={items}
        moreItems={moreItems}
        activeItem={groups.activeGroup === group ? groups.activeItem : null}
        currentItem={groups.getCurrentItem(group, items, moreItems)}
        edge={toolbarEdge}
        isOpen={groups.openGroup === group}
        onOpenChange={(isOpen) => groups.setOpenGroup(isOpen ? group : null)}
        onSelect={groups.selectItem}
        data-testid={`toolbar-${group}`}
      />
    );
  };

  const renderPlace = (place: ToolbarPlaceId): React.ReactNode => {
    switch (place) {
      case "selection":
      case "freedraw":
      case "shapes":
        return layout.groups[place].length > 0 ? renderGroup(place) : null;
      case "eraser":
      case "text":
        return renderToolButton(place);
      case "formula":
        return <Fragment key="host-extra">{hostFormulaNode}</Fragment>;
      case "insert":
        return app.props.renderToolbarInsert ? (
          <Fragment key="host-insert">{hostInsertNode}</Fragment>
        ) : (
          renderToolButton("image")
        );
      default:
        return null;
    }
  };

  const rowPlaces = layout.places.filter((place) => place !== "extra");
  const showExtra = layout.places.includes("extra");

  let visiblePlaces: ToolbarPlaceId[] = rowPlaces;
  let overflowPlaces: ToolbarPlaceId[] = [];
  let effectiveShowExtra = showExtra;

  if (availableMainSize && availableMainSize > 0) {
    const itemSize =
      toolbarItemSize && toolbarItemSize > 0 ? toolbarItemSize : 36;
    const gap = toolbarGap && toolbarGap >= 0 ? toolbarGap : 2;
    const fitResult = fitToolbarTools({
      tools: layout.places,
      availableSize: availableMainSize,
      itemSize,
      gap,
      // Reserve space for the divider + extra trigger button.
      extraSize: itemSize + 9 + gap,
      activeToolId: getToolbarPlaceForTool(activeTool.type),
    });
    visiblePlaces = fitResult.visibleTools as ToolbarPlaceId[];
    overflowPlaces = fitResult.overflowTools as ToolbarPlaceId[];
    effectiveShowExtra = fitResult.showExtra;
  }

  const renderOverflowMenuItem = (place: ToolbarPlaceId): React.ReactNode => {
    switch (place) {
      case "selection":
      case "freedraw":
      case "shapes": {
        const items = layout.groups[place];
        if (items.length === 0) {
          return null;
        }
        const moreItems =
          place === "shapes" && layout.hasShapePresets
            ? TOOLBAR_SHAPE_PRESETS
            : [];
        const item = groups.getCurrentItem(place, items, moreItems);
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
            onSelect={() => app.setActiveTool({ type: place })}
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
            onSelect={() => app.setActiveTool({ type: "image" })}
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

  const extraToolsNode = effectiveShowExtra ? (
    <div
      key="extra-tools"
      className="App-toolbar__place"
      data-toolbar-place="extra"
    >
      <div className="App-toolbar__divider" />
      <DropdownMenu open={isExtraToolsMenuOpen}>
        <DropdownMenu.Trigger
          className={clsx("App-toolbar__extra-tools-trigger", {
            "App-toolbar__extra-tools-trigger--selected":
              frameToolSelected ||
              embeddableToolSelected ||
              lassoToolSelected ||
              // in collab we're already highlighting the laser button
              // outside toolbar, so let's not highlight extra-tools button
              // on top of it
              (laserToolSelected && !app.props.isCollaborating),
            "App-toolbar__extra-tools-trigger--has-overflow":
              overflowPlaces.length > 0,
          })}
          onToggle={() => {
            setIsExtraToolsMenuOpen(!isExtraToolsMenuOpen);
            groups.setOpenGroup(null);
            setAppState({ openMenu: null, openPopup: null });
          }}
          data-testid="toolbar-extra"
        >
          <Tooltip label={t("toolBar.extraTools")}>
            {frameToolSelected
              ? frameToolIcon
              : embeddableToolSelected
              ? EmbedIcon
              : laserToolSelected && !app.props.isCollaborating
              ? laserPointerToolIcon
              : lassoToolSelected
              ? LassoIcon
              : extraToolsIcon}
          </Tooltip>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content
          onClickOutside={() => setIsExtraToolsMenuOpen(false)}
          onSelect={() => setIsExtraToolsMenuOpen(false)}
          className="App-toolbar__extra-tools-dropdown"
          side={popoverSide}
        >
          {overflowPlaces.map((place) => renderOverflowMenuItem(place))}
          {overflowPlaces.length > 0 && <DropdownMenu.Separator />}
          <DropdownMenu.Item
            onSelect={() => app.setActiveTool({ type: "laser" })}
            icon={laserPointerToolIcon}
            data-testid="toolbar-laser"
            selected={laserToolSelected}
            shortcut={KEYS.K.toLocaleUpperCase()}
          >
            {t("toolBar.laser")}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            onSelect={() => app.setActiveTool({ type: "frame" })}
            icon={frameToolIcon}
            shortcut={KEYS.F.toLocaleUpperCase()}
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
              onSelect={() =>
                onLockToggle ? onLockToggle() : app.toggleLock()
              }
              icon={activeTool.locked ? LockedIcon : UnlockedIcon}
              shortcut={KEYS.Q.toLocaleUpperCase()}
              data-testid="toolbar-lock"
              selected={activeTool.locked}
              aria-checked={activeTool.locked}
            >
              {t("toolBar.toolLock")}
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
    </div>
  ) : null;

  return (
    <>
      {visiblePlaces.map((place) => {
        const node = renderPlace(place);
        return node ? (
          <div
            key={place}
            className="App-toolbar__place"
            data-toolbar-place={place}
          >
            {node}
          </div>
        ) : null;
      })}
      {extraToolsNode}
    </>
  );
};

export const ZoomActions = ({
  renderAction,
}: {
  renderAction: ActionManager["renderAction"];
}) => (
  <Stack.Col gap={1} className={CLASSES.ZOOM_ACTIONS}>
    <Stack.Row align="center">
      {renderAction("zoomOut")}
      {renderAction("resetZoom")}
      {renderAction("zoomIn")}
    </Stack.Row>
  </Stack.Col>
);

export const UndoRedoActions = ({
  renderAction,
  className,
}: {
  renderAction: ActionManager["renderAction"];
  className?: string;
}) => (
  <div className={`undo-redo-buttons ${className}`}>
    <div className="undo-button-container">
      <Tooltip label={t("buttons.undo")}>{renderAction("undo")}</Tooltip>
    </div>
    <div className="redo-button-container">
      <Tooltip label={t("buttons.redo")}> {renderAction("redo")}</Tooltip>
    </div>
  </div>
);

export const ExitZenModeButton = ({
  actionManager,
  showExitZenModeBtn,
}: {
  actionManager: ActionManager;
  showExitZenModeBtn: boolean;
}) => (
  <button
    type="button"
    className={clsx("disable-zen-mode", {
      "disable-zen-mode--visible": showExitZenModeBtn,
    })}
    onClick={() => actionManager.executeAction(actionToggleZenMode)}
  >
    {t("buttons.exitZenMode")}
  </button>
);

export const ExitViewModeButton = ({
  actionManager,
}: {
  actionManager: ActionManager;
}) => (
  <button
    type="button"
    className="disable-view-mode"
    onClick={() => actionManager.executeAction(actionToggleViewMode)}
  >
    {pencilIcon}
  </button>
);
