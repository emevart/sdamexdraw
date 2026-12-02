import React from "react";

import { Excalidraw } from "../index";
import {
  splitTooltipShortcut,
  updateTooltipPosition,
} from "../components/Tooltip";

import { render } from "./test-utils";

describe("toolbarConfig", () => {
  it("renders default toolbar when toolbarConfig is omitted", async () => {
    const { container } = await render(<Excalidraw />);
    const section = container.querySelector(".shapes-section");
    expect(section).not.toBeNull();
    expect(section?.getAttribute("data-toolbar-edge")).toBe("top");
    expect(
      container.querySelector('[data-testid="toolbar-selection"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="toolbar-freedraw"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="toolbar-lock"]'),
    ).not.toBeNull();
  });

  it("filters and orders tools according to toolbarConfig.tools", async () => {
    const { container } = await render(
      <Excalidraw
        toolbarConfig={{
          edge: "left",
          tools: ["freedraw", "eraser", "selection"],
        }}
      />,
    );

    const section = container.querySelector(".shapes-section");
    expect(section?.getAttribute("data-toolbar-edge")).toBe("left");
    expect(section?.getAttribute("data-fork-toolbar-v2")).toBe("true");
    expect(container.querySelector(".App-toolbar--vertical")).not.toBeNull();

    // Lock is excluded because it's not in tools.
    expect(container.querySelector('[data-testid="toolbar-lock"]')).toBeNull();
    // Rectangle is excluded because it's not in tools.
    expect(
      container.querySelector('[data-testid="toolbar-rectangle"]'),
    ).toBeNull();

    // Remaining tools appear in the exact requested order.
    const toolInputs = Array.from(
      container.querySelectorAll<HTMLElement>(
        '.App-toolbar-container [data-testid^="toolbar-"]',
      ),
    ).map((el) => el.getAttribute("data-testid"));
    expect(toolInputs).toEqual([
      "toolbar-freedraw",
      "toolbar-eraser",
      "toolbar-selection",
    ]);
  });

  it("renders renderStart and renderEnd slots inside the toolbar", async () => {
    const { getByTestId } = await render(
      <Excalidraw
        toolbarConfig={{
          edge: "right",
          renderStart: () => <div data-testid="dock-handle">drag</div>,
          renderEnd: () => <div data-testid="dock-collapse">collapse</div>,
        }}
      />,
    );

    expect(getByTestId("dock-handle")).toBeTruthy();
    expect(getByTestId("dock-collapse")).toBeTruthy();
  });

  it("hides the main toolbar when toolbarConfig.collapsed is true", async () => {
    const { container } = await render(
      <Excalidraw
        toolbarConfig={{
          edge: "left",
          collapsed: true,
        }}
      />,
    );

    expect(container.querySelector(".shapes-section")).toBeNull();
  });
});

describe("Tooltip shortcut badge and placement", () => {
  it("splits label and shortcut separated by em-dash", () => {
    expect(splitTooltipShortcut("Перо — P")).toEqual({
      text: "Перо",
      shortcut: "P",
    });
    expect(splitTooltipShortcut("Выделение — V или 1")).toEqual({
      text: "Выделение",
      shortcut: "V или 1",
    });
    expect(splitTooltipShortcut("Без клавиши")).toEqual({
      text: "Без клавиши",
      shortcut: null,
    });
  });

  it("positions tooltip to the left of an element docked on the right edge", () => {
    const tooltip = document.createElement("div");
    tooltip.getBoundingClientRect = () =>
      ({
        width: 100,
        height: 28,
        left: 0,
        top: 0,
        right: 100,
        bottom: 28,
        x: 0,
        y: 0,
        toJSON: () => {},
      } as DOMRect);

    updateTooltipPosition(
      tooltip,
      { left: 700, top: 200, width: 36, height: 36 },
      "left",
    );

    expect(tooltip.style.left).toBe("594px");
    expect(tooltip.style.top).toBe("204px");
  });
});
