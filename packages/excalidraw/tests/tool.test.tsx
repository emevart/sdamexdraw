import React from "react";

import { resolvablePromise } from "@excalidraw/common";

import { Excalidraw } from "../index";

import { getToolbarTools } from "../components/shapes";

import { Pointer } from "./helpers/ui";
import { act, fireEvent, render } from "./test-utils";

import type { AppClassProperties, ExcalidrawImperativeAPI } from "../types";

describe("setActiveTool()", () => {
  const h = window.h;

  let excalidrawAPI: ExcalidrawImperativeAPI;
  let unmountApp: () => void;

  const mouse = new Pointer("mouse");

  beforeEach(async () => {
    const excalidrawAPIPromise = resolvablePromise<ExcalidrawImperativeAPI>();
    const renderResult = await render(
      <Excalidraw
        onExcalidrawAPI={(api) => excalidrawAPIPromise.resolve(api as any)}
      />,
    );
    unmountApp = renderResult.unmount;
    excalidrawAPI = await excalidrawAPIPromise;
  });

  it("should expose setActiveTool on package API", () => {
    expect(excalidrawAPI.setActiveTool).toBeDefined();
    expect(excalidrawAPI.setActiveTool).toBe(h.app.setActiveTool);
  });

  it("should set the active tool type", async () => {
    expect(h.state.activeTool.type).toBe("selection");
    act(() => {
      excalidrawAPI.setActiveTool({ type: "rectangle" });
    });
    expect(h.state.activeTool.type).toBe("rectangle");

    mouse.down(10, 10);
    mouse.up(20, 20);

    expect(h.state.activeTool.type).toBe("selection");
  });

  it("should support tool locking", async () => {
    expect(h.state.activeTool.type).toBe("selection");
    act(() => {
      excalidrawAPI.setActiveTool({ type: "rectangle", locked: true });
    });
    expect(h.state.activeTool.type).toBe("rectangle");

    mouse.down(10, 10);
    mouse.up(20, 20);

    expect(h.state.activeTool.type).toBe("rectangle");
  });

  it("should set custom tool", async () => {
    expect(h.state.activeTool.type).toBe("selection");
    act(() => {
      excalidrawAPI.setActiveTool({ type: "custom", customType: "comment" });
    });
    expect(h.state.activeTool.type).toBe("custom");
    expect(h.state.activeTool.customType).toBe("comment");
  });

  it("shows visible names in the shapes group", () => {
    const trigger = document.querySelector<HTMLElement>(
      '.App-toolbar [data-testid="toolbar-shapes"]',
    );
    expect(trigger).not.toBeNull();
    // First click activates the shapes group, second click opens its flyout.
    fireEvent.click(trigger!);
    fireEvent.click(trigger!);

    const flyout = document.querySelector<HTMLElement>(
      '.toolbar-group-flyout[data-testid="toolbar-group-shapes"]',
    );
    expect(flyout).not.toBeNull();
    expect(
      flyout!
        .querySelector('[data-testid="toolbar-rectangle"]')
        ?.getAttribute("aria-label"),
    ).toBe("Rectangle");

    const moreShapesButton = flyout!.querySelector<HTMLElement>(
      '[data-testid="toolbar-more-shapes"]',
    );
    expect(moreShapesButton).not.toBeNull();
    fireEvent.click(moreShapesButton!);

    const captions = Array.from(
      flyout!.querySelectorAll<HTMLElement>(".toolbar-group-flyout__caption"),
    ).map((el) => el.textContent);
    expect(captions).toContain("Triangle");
    expect(captions).toContain("Cone");
  });

  it("honors the host's hintsEnabled state", () => {
    expect(document.querySelector(".HintViewer")).not.toBeNull();
    act(() => excalidrawAPI.updateScene({ appState: { hintsEnabled: false } }));
    expect(document.querySelector(".HintViewer")).toBeNull();
    act(() => excalidrawAPI.updateScene({ appState: { hintsEnabled: true } }));
    expect(document.querySelector(".HintViewer")).not.toBeNull();
  });

  it("hides canvas hints while the selection group is open", () => {
    const getSelectionFlyout = () =>
      document.querySelector<HTMLElement>(
        '.toolbar-group-flyout[data-testid="toolbar-group-selection"]',
      );
    const getSelectionTrigger = () =>
      document.querySelector<HTMLElement>(
        '.App-toolbar [data-testid="toolbar-selection"]',
      );

    const selectionTrigger = getSelectionTrigger();
    expect(selectionTrigger).not.toBeNull();
    expect(document.querySelector(".HintViewer")).not.toBeNull();

    // Selection is already active, so a single click opens the group flyout.
    fireEvent.click(selectionTrigger!);

    expect(getSelectionFlyout()).not.toBeNull();
    expect(document.querySelector(".HintViewer")).toBeNull();

    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });

    expect(getSelectionFlyout()).toBeNull();
    expect(document.querySelector(".HintViewer")).not.toBeNull();

    fireEvent.click(selectionTrigger!);

    expect(getSelectionFlyout()).not.toBeNull();
    expect(document.querySelector(".HintViewer")).toBeNull();

    fireEvent.click(selectionTrigger!);

    expect(getSelectionFlyout()).toBeNull();
    expect(document.querySelector(".HintViewer")).not.toBeNull();

    // Lasso lives in "More" in toolbar v2; switch to lasso there and return
    // to selection via the selection group.
    fireEvent.click(selectionTrigger!);
    expect(getSelectionFlyout()).not.toBeNull();

    const extraTrigger = document.querySelector<HTMLElement>(
      '.App-toolbar [data-testid="toolbar-extra"]',
    );
    expect(extraTrigger).not.toBeNull();
    fireEvent.click(extraTrigger!);

    const lassoOption = document.querySelector<HTMLElement>(
      '[data-testid="toolbar-lasso"]',
    );
    expect(lassoOption).not.toBeNull();
    fireEvent.click(lassoOption!);

    expect(h.state.activeTool.type).toBe("lasso");
    expect(getSelectionFlyout()).toBeNull();

    const restoredSelectionTrigger = getSelectionTrigger();
    expect(restoredSelectionTrigger).not.toBeNull();
    fireEvent.click(restoredSelectionTrigger!);

    expect(h.state.activeTool.type).toBe("selection");
    expect(getSelectionFlyout()).toBeNull();
    expect(document.querySelector(".HintViewer")).not.toBeNull();

    // Selecting the active item inside the open group closes it and restores hints.
    fireEvent.click(restoredSelectionTrigger!);
    expect(getSelectionFlyout()).not.toBeNull();
    expect(document.querySelector(".HintViewer")).toBeNull();

    const selectionOption = getSelectionFlyout()!.querySelector<HTMLElement>(
      '[data-testid="toolbar-selection-option"]',
    );
    expect(selectionOption).not.toBeNull();

    fireEvent.click(selectionOption!);
    expect(h.state.activeTool.type).toBe("selection");
    expect(getSelectionFlyout()).toBeNull();
    expect(document.querySelector(".HintViewer")).not.toBeNull();

    // Clicking on the canvas closes the open group and restores hints.
    fireEvent.click(getSelectionTrigger()!);
    expect(getSelectionFlyout()).not.toBeNull();
    expect(document.querySelector(".HintViewer")).toBeNull();

    mouse.down(10, 10);
    mouse.up(10, 10);

    expect(getSelectionFlyout()).toBeNull();
    expect(document.querySelector(".HintViewer")).not.toBeNull();

    // Unmounting while the group is open must not trigger a React state update warning.
    fireEvent.click(getSelectionTrigger()!);
    expect(getSelectionFlyout()).not.toBeNull();

    const consoleErrorSpy = vi.spyOn(console, "error");
    unmountApp();
    const hasStateUpdateWarning = consoleErrorSpy.mock.calls.some(([message]) =>
      /cannot update|state update/i.test(String(message)),
    );
    consoleErrorSpy.mockRestore();

    expect(hasStateUpdateWarning).toBe(false);
  });

  it("keeps the group open when focus moves outside after opening (browser click sequence)", () => {
    const selectionTrigger = document.querySelector<HTMLElement>(
      '.App-toolbar [data-testid="toolbar-selection"]',
    );

    expect(selectionTrigger).not.toBeNull();

    fireEvent.click(selectionTrigger!);

    expect(
      document.querySelector(
        '.toolbar-group-flyout[data-testid="toolbar-group-selection"]',
      ),
    ).not.toBeNull();

    // A real browser click on the trigger focuses the radio input inside the
    // trigger label, then App.setActiveTool() calls focusContainer() which
    // moves focus to the .excalidraw container. Reproduce that focus sequence:
    // the open group must stay open.
    act(() => {
      selectionTrigger!.focus();
      fireEvent.focusIn(selectionTrigger!);
    });

    expect(
      document.querySelector(
        '.toolbar-group-flyout[data-testid="toolbar-group-selection"]',
      ),
    ).not.toBeNull();

    const excalidrawContainer =
      document.querySelector<HTMLElement>(".excalidraw");

    expect(excalidrawContainer).not.toBeNull();

    act(() => {
      excalidrawContainer!.focus();
      fireEvent.focusIn(excalidrawContainer!);
    });

    expect(
      document.querySelector(
        '.toolbar-group-flyout[data-testid="toolbar-group-selection"]',
      ),
    ).not.toBeNull();
  });

  it("keeps toolbar test ids unique while the selection group is open (sdamex #3081)", () => {
    const countSelectionIds = () =>
      document.querySelectorAll('[data-testid="toolbar-selection"]').length;
    const before = countSelectionIds();
    const selectionTrigger = document.querySelector<HTMLElement>(
      '.App-toolbar [data-testid="toolbar-selection"]',
    );

    expect(selectionTrigger).not.toBeNull();
    fireEvent.click(selectionTrigger!);

    const flyout = document.querySelector(
      '.toolbar-group-flyout[data-testid="toolbar-group-selection"]',
    );
    expect(flyout).not.toBeNull();
    expect(countSelectionIds()).toBe(before);
    expect(
      flyout!.querySelector('[data-testid="toolbar-selection-option"]'),
    ).not.toBeNull();
    expect(
      flyout!.querySelector('[data-testid="toolbar-hand"]'),
    ).not.toBeNull();
  });
});
describe("getToolbarTools()", () => {
  const getToolValues = (preferredSelectionTool: "selection" | "lasso") =>
    getToolbarTools({
      state: {
        preferredSelectionTool: {
          type: preferredSelectionTool,
        },
      },
    } as AppClassProperties).map((tool) => tool.value);

  it("does not include lasso when selection is preferred", () => {
    const toolValues = getToolValues("selection");

    expect(toolValues.filter((value) => value === "selection")).toHaveLength(1);
    expect(toolValues.filter((value) => value === "lasso")).toHaveLength(0);
  });

  it("replaces selection with lasso when lasso is preferred", () => {
    const toolValues = getToolValues("lasso");

    expect(toolValues.filter((value) => value === "lasso")).toHaveLength(1);
    expect(toolValues.filter((value) => value === "selection")).toHaveLength(0);
  });
});
