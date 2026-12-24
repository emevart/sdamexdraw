import React from "react";
import { vi } from "vitest";

import { POINTER_BUTTON } from "@excalidraw/common";

import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { Pointer } from "./helpers/ui";
import {
  act,
  fireEvent,
  GlobalTestState,
  render,
  unmountComponent,
} from "./test-utils";

import type { ToolType } from "../types";

const { h } = window;

const mouse = new Pointer("mouse", 51);
const pen = new Pointer("pen", 52);
const finger = new Pointer("touch", 53);
const finger2 = new Pointer("touch", 54);
const pointers = { mouse, pen, finger };

const selectTool = (type: ToolType) => {
  act(() => {
    h.app.setActiveTool({ type });
  });
};

const alive = (type: string) =>
  h.elements.filter((el) => el.type === type && !el.isDeleted);

/**
 * Focus was in an iframe or another program: the window is blurred, and the
 * press itself returns the focus, right after its pointerdown.
 */
const pressOnBlurredWindow = (pointer: Pointer, x: number, y: number) => {
  fireEvent.blur(window);
  pointer.downAt(x, y);
  fireEvent.focus(window);
};

const drawTo = (pointer: Pointer, from: number, to: number, steps = 12) => {
  for (let i = 1; i <= steps; i++) {
    const at = from + ((to - from) * i) / steps;
    pointer.moveTo(at, at);
  }
};

describe("window focus and the live pointer session (sdamex)", () => {
  beforeEach(async () => {
    unmountComponent();
    // jsdom answers by the last focused element, browsers by the window
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    await render(<Excalidraw handleKeyboardGlobally={true} />);
    Pointer.resetAll();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("focus caused by the press itself does not end the session", () => {
    it.each(["mouse", "pen", "finger"] as const)("%s stroke", (name) => {
      selectTool("freedraw");
      pressOnBlurredWindow(pointers[name], 100, 100);
      drawTo(pointers[name], 100, 300);
      pointers[name].upAt(300, 300);

      expect(h.state.newElement).toBe(null);
      expect(alive("freedraw").length).toBe(1);
      expect(alive("freedraw")[0].width).toBeCloseTo(200, 0);
      expect(alive("freedraw")[0].height).toBeCloseTo(200, 0);
    });

    it("line", () => {
      selectTool("line");
      pressOnBlurredWindow(mouse, 100, 100);
      drawTo(mouse, 100, 300);
      mouse.upAt(300, 300);

      expect(alive("line").length).toBe(1);
      expect(alive("line")[0].width).toBeCloseTo(200, 0);
    });

    it("selection box", () => {
      const rect = API.createElement({
        type: "rectangle",
        x: 150,
        y: 150,
        width: 50,
        height: 50,
      });
      API.setElements([rect]);
      selectTool("selection");
      pressOnBlurredWindow(mouse, 100, 100);
      drawTo(mouse, 100, 300);
      expect(h.state.selectionElement).not.toBe(null);
      mouse.upAt(300, 300);

      expect(h.state.selectionElement).toBe(null);
      expect(h.state.selectedElementIds).toEqual({ [rect.id]: true });
    });

    it("dragging an element", () => {
      const rect = API.createElement({
        type: "rectangle",
        x: 100,
        y: 100,
        width: 60,
        height: 60,
        backgroundColor: "#ffc9c9",
        fillStyle: "solid",
      });
      API.setElements([rect]);
      selectTool("selection");
      pressOnBlurredWindow(mouse, 130, 130);
      drawTo(mouse, 130, 230);
      mouse.upAt(230, 230);

      expect(h.elements[0].x).toBeCloseTo(200, 0);
      expect(h.elements[0].y).toBeCloseTo(200, 0);
    });

    it.each([
      ["without focus, for comparison", false],
      ["with focus", true],
    ])("eraser button of the pen: %s", (_name, withFocus) => {
      // jsdom does not sample the eraser trail, so watch the moves it gets
      const erase = vi.spyOn(h.app.eraserTrail, "addPointToPath");
      selectTool("freedraw");
      if (withFocus) {
        fireEvent.blur(window);
      }
      fireEvent.pointerDown(GlobalTestState.interactiveCanvas, {
        pointerType: "pen",
        pointerId: 52,
        button: POINTER_BUTTON.ERASER,
        clientX: 100,
        clientY: 100,
      });
      if (withFocus) {
        fireEvent.focus(window);
      }
      expect(h.state.activeTool.type).toBe("eraser");
      drawTo(pen, 100, 300);
      expect(erase).toHaveBeenCalledTimes(12);
      pen.upAt(300, 300);

      expect(h.state.activeTool.type).toBe("freedraw");
      expect(alive("freedraw").length).toBe(0);
    });
  });

  describe("the editor mounted while the window had no focus", () => {
    const expectWholeFirstStroke = () => {
      selectTool("freedraw");
      pen.downAt(100, 100);
      fireEvent.focus(window);
      drawTo(pen, 100, 300);
      pen.upAt(300, 300);
      expect(alive("freedraw").length).toBe(1);
      expect(alive("freedraw")[0].width).toBeCloseTo(200, 0);
    };

    it("focus was in another program", async () => {
      unmountComponent();
      vi.mocked(document.hasFocus).mockReturnValue(false);
      await render(<Excalidraw handleKeyboardGlobally={true} />);
      expectWholeFirstStroke();
    });

    it("focus was in an iframe, where document.hasFocus() is true", async () => {
      unmountComponent();
      const iframe = document.createElement("iframe");
      document.body.append(iframe);
      iframe.focus();
      expect(document.activeElement).toBe(iframe);
      await render(<Excalidraw handleKeyboardGlobally={true} />);
      expectWholeFirstStroke();
      iframe.remove();
    });
  });

  it.each([
    ["hand tool", mouse, () => selectTool("hand")],
    [
      "finger in pen mode",
      finger,
      () => {
        selectTool("freedraw");
        API.setAppState({ penMode: true, penDetected: true });
      },
    ],
  ])(
    "focus caused by the press does not end panning: %s",
    (_, pointer, arm) => {
      arm();
      const { scrollX, scrollY } = h.state;
      pressOnBlurredWindow(pointer, 100, 100);
      drawTo(pointer, 100, 300);
      pointer.upAt(300, 300);
      expect(h.state.scrollX - scrollX).toBeCloseTo(200, 0);
      expect(h.state.scrollY - scrollY).toBeCloseTo(200, 0);
    },
  );

  it("focus that comes before the press: the stroke is whole", () => {
    selectTool("freedraw");
    fireEvent.blur(window);
    fireEvent.focus(window);
    pen.downAt(100, 100);
    drawTo(pen, 100, 300);
    pen.upAt(300, 300);
    expect(alive("freedraw").length).toBe(1);
    expect(alive("freedraw")[0].width).toBeCloseTo(200, 0);
  });

  describe("a pointer lost while the window was away is still cleaned up", () => {
    it("focus without blur, as in upstream", () => {
      selectTool("freedraw");
      mouse.downAt(100, 100);
      drawTo(mouse, 100, 200);
      fireEvent.focus(window);
      expect(h.state.newElement).toBe(null);
    });

    it("focus without blur after a whole blur and focus round", () => {
      selectTool("freedraw");
      pressOnBlurredWindow(mouse, 100, 100);
      drawTo(mouse, 100, 200);
      expect(h.state.newElement).not.toBe(null);
      fireEvent.focus(window);
      expect(h.state.newElement).toBe(null);
    });

    it("touch taken away by the system, focus without blur", () => {
      selectTool("freedraw");
      finger.downAt(100, 100);
      drawTo(finger, 100, 200);
      fireEvent.pointerCancel(GlobalTestState.interactiveCanvas, {
        pointerType: "touch",
        pointerId: 53,
      });
      expect(h.state.newElement).not.toBe(null);
      fireEvent.focus(window);
      expect(h.state.newElement).toBe(null);
    });

    it("the press that returns the focus is outside of the canvas", () => {
      selectTool("freedraw");
      mouse.downAt(100, 100);
      drawTo(mouse, 100, 200);
      fireEvent.blur(window);
      fireEvent.pointerDown(document.body, { pointerId: 51 });
      fireEvent.focus(window);
      expect(h.state.newElement).toBe(null);
    });

    it("mouse button released outside of the window", () => {
      selectTool("freedraw");
      mouse.downAt(100, 100);
      drawTo(mouse, 100, 200);
      fireEvent.blur(window);
      // no pointerup: the button was released in another program
      fireEvent.focus(window);
      expect(h.state.newElement).toBe(null);
      const width = alive("freedraw")[0].width;

      drawTo(mouse, 200, 400);
      expect(alive("freedraw").length).toBe(1);
      expect(alive("freedraw")[0].width).toBe(width);

      // the window is focused again: the next stroke starts from scratch
      mouse.downAt(400, 400);
      drawTo(mouse, 400, 450);
      mouse.upAt(450, 450);
      expect(h.state.newElement).toBe(null);
      expect(alive("freedraw").length).toBe(2);
      expect(alive("freedraw")[0].width).toBe(width);
      expect(alive("freedraw")[1].x).toBeCloseTo(400, 0);
      expect(alive("freedraw")[1].width).toBeCloseTo(50, 0);
    });

    it("touch taken away by the system, then blur and focus", () => {
      selectTool("freedraw");
      finger.downAt(100, 100);
      drawTo(finger, 100, 200);
      fireEvent.pointerCancel(GlobalTestState.interactiveCanvas, {
        pointerType: "touch",
        pointerId: 53,
      });
      fireEvent.blur(window);
      fireEvent.focus(window);
      expect(h.state.newElement).toBe(null);
    });

    it("the press that returns the focus ends the lost stroke and draws its own", () => {
      selectTool("freedraw");
      mouse.downAt(100, 100);
      drawTo(mouse, 100, 200);
      pressOnBlurredWindow(mouse, 400, 400);
      drawTo(mouse, 400, 500);
      mouse.upAt(500, 500);

      expect(h.state.newElement).toBe(null);
      expect(alive("freedraw").length).toBe(2);
      expect(alive("freedraw")[1].width).toBeCloseTo(100, 0);
    });
  });

  it("pen hovering after focus draws nothing, the next stroke is whole", () => {
    selectTool("freedraw");
    fireEvent.blur(window);
    fireEvent.focus(window);
    drawTo(pen, 50, 100);
    expect(h.state.newElement).toBe(null);
    expect(alive("freedraw").length).toBe(0);

    pen.downAt(100, 100);
    drawTo(pen, 100, 300);
    pen.upAt(300, 300);
    expect(alive("freedraw").length).toBe(1);
    expect(alive("freedraw")[0].width).toBeCloseTo(200, 0);
  });

  it("second finger during the stroke works as without focus", () => {
    const strokeWidths = (withFocus: boolean) => {
      API.setElements([]);
      selectTool("freedraw");
      if (withFocus) {
        pressOnBlurredWindow(finger, 100, 100);
      } else {
        finger.downAt(100, 100);
      }
      drawTo(finger, 100, 220);
      finger2.downAt(400, 300);
      expect(h.state.newElement).toBe(null);
      finger2.upAt(400, 300);
      finger.upAt(220, 220);
      return alive("freedraw").map((el) => Math.round(el.width));
    };
    const reference = strokeWidths(false);
    expect(reference.length).toBe(1);
    expect(strokeWidths(true)).toEqual(reference);
  });
});
