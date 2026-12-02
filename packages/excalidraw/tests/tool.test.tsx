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

  it("shows visible names and group headings in the shape picker", () => {
    const trigger = document.querySelector<HTMLElement>(
      '.App-toolbar [data-testid="toolbar-shapes"]',
    );
    expect(trigger).not.toBeNull();
    fireEvent.pointerDown(trigger!);
    const popover = document.querySelector(".tool-popover-content");
    expect(popover?.textContent).toContain("Flat");
    expect(popover?.textContent).toContain("3D");
    expect(popover?.textContent).toContain("Rectangle");
  });

  it("honors the host's hintsEnabled state", () => {
    expect(document.querySelector(".HintViewer")).not.toBeNull();
    act(() => excalidrawAPI.updateScene({ appState: { hintsEnabled: false } }));
    expect(document.querySelector(".HintViewer")).toBeNull();
    act(() => excalidrawAPI.updateScene({ appState: { hintsEnabled: true } }));
    expect(document.querySelector(".HintViewer")).not.toBeNull();
  });

  it("hides canvas hints while the selection picker is open", () => {
    const selectionTrigger = document.querySelector<HTMLElement>(
      '.App-toolbar [data-testid="toolbar-selection"]',
    );

    expect(selectionTrigger).not.toBeNull();
    expect(document.querySelector(".HintViewer")).not.toBeNull();

    fireEvent.pointerDown(selectionTrigger!);

    expect(document.querySelector(".tool-popover-content")).not.toBeNull();
    expect(document.querySelector(".HintViewer")).toBeNull();

    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });

    expect(document.querySelector(".tool-popover-content")).toBeNull();
    expect(document.querySelector(".HintViewer")).not.toBeNull();

    fireEvent.pointerDown(selectionTrigger!);

    expect(document.querySelector(".tool-popover-content")).not.toBeNull();
    expect(document.querySelector(".HintViewer")).toBeNull();

    fireEvent.pointerDown(selectionTrigger!);

    expect(document.querySelector(".tool-popover-content")).toBeNull();
    expect(document.querySelector(".HintViewer")).not.toBeNull();

    fireEvent.pointerDown(selectionTrigger!);

    const selectionPopover = document.querySelector(".tool-popover-content");
    const lassoOption = selectionPopover?.querySelector<HTMLElement>(
      '[data-testid="toolbar-lasso"]',
    );

    expect(lassoOption).not.toBeNull();

    fireEvent.click(lassoOption!);
    expect(h.state.activeTool.type).toBe("lasso");
    expect(document.querySelector(".tool-popover-content")).toBeNull();

    const lassoTrigger = document.querySelector<HTMLElement>(
      '.App-toolbar [data-testid="toolbar-selection"]',
    );

    expect(lassoTrigger).not.toBeNull();

    fireEvent.pointerDown(lassoTrigger!);

    const selectionOption = document.querySelector<HTMLElement>(
      '.tool-popover-content [data-testid="toolbar-selection-option"]',
    );

    expect(selectionOption).not.toBeNull();

    fireEvent.click(selectionOption!);
    expect(h.state.activeTool.type).toBe("selection");
    expect(document.querySelector(".tool-popover-content")).toBeNull();
    expect(document.querySelector(".HintViewer")).not.toBeNull();

    const restoredSelectionTrigger = document.querySelector<HTMLElement>(
      '.App-toolbar [data-testid="toolbar-selection"]',
    );

    fireEvent.pointerDown(restoredSelectionTrigger!);

    mouse.down(10, 10);
    mouse.up(10, 10);

    expect(document.querySelector(".tool-popover-content")).toBeNull();
    expect(document.querySelector(".HintViewer")).not.toBeNull();

    const finalSelectionTrigger = document.querySelector<HTMLElement>(
      '.App-toolbar [data-testid="toolbar-selection"]',
    );

    fireEvent.pointerDown(finalSelectionTrigger!);
    expect(document.querySelector(".tool-popover-content")).not.toBeNull();

    const consoleErrorSpy = vi.spyOn(console, "error");
    unmountApp();
    const hasStateUpdateWarning = consoleErrorSpy.mock.calls.some(([message]) =>
      /cannot update|state update/i.test(String(message)),
    );
    consoleErrorSpy.mockRestore();

    expect(hasStateUpdateWarning).toBe(false);
  });

  it("keeps the picker open when focus moves outside after opening (browser click sequence)", () => {
    const selectionTrigger = document.querySelector<HTMLElement>(
      '.App-toolbar [data-testid="toolbar-selection"]',
    );

    expect(selectionTrigger).not.toBeNull();

    fireEvent.pointerDown(selectionTrigger!);

    expect(document.querySelector(".tool-popover-content")).not.toBeNull();

    // A real browser click on the trigger focuses the radio input inside the
    // trigger label, then App.setActiveTool() calls focusContainer() which
    // moves focus to the .excalidraw container. Both land outside the popover
    // content, so Radix's DismissableLayer would treat them as "focus outside"
    // and dismiss the popup right after it opened. Reproduce that focus
    // sequence: the picker must stay open.
    act(() => {
      selectionTrigger!.focus();
      fireEvent.focusIn(selectionTrigger!);
    });

    expect(document.querySelector(".tool-popover-content")).not.toBeNull();

    const excalidrawContainer =
      document.querySelector<HTMLElement>(".excalidraw");

    expect(excalidrawContainer).not.toBeNull();

    act(() => {
      excalidrawContainer!.focus();
      fireEvent.focusIn(excalidrawContainer!);
    });

    expect(document.querySelector(".tool-popover-content")).not.toBeNull();
  });

  it("keeps toolbar test ids unique while the selection picker is open (sdamex #3081)", () => {
    const countSelectionIds = () =>
      document.querySelectorAll('[data-testid="toolbar-selection"]').length;
    const before = countSelectionIds();
    const selectionTrigger = document.querySelector<HTMLElement>(
      '.App-toolbar [data-testid="toolbar-selection"]',
    );

    fireEvent.pointerDown(selectionTrigger!);

    const popover = document.querySelector(".tool-popover-content");
    expect(popover).not.toBeNull();
    expect(countSelectionIds()).toBe(before);
    expect(
      popover!.querySelector('[data-testid="toolbar-selection-option"]'),
    ).not.toBeNull();
    expect(
      popover!.querySelector('[data-testid="toolbar-lasso"]'),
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
