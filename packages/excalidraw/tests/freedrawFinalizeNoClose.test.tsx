import React from "react";

import type {
  ExcalidrawFreeDrawElement,
  ExcalidrawLineElement,
} from "@excalidraw/element/types";

import { Excalidraw } from "../index";

import { Keyboard, Pointer } from "./helpers/ui";
import { act, render, unmountComponent } from "./test-utils";

const { h } = window;

const mouse = new Pointer("mouse", 41);

// billion-dollars#6066: finalize used to snap the last point of a freedraw
// stroke onto the first one when they were within 8 screen px, gluing the
// start and end of small handwriting ("o", "a", "6", "9", "0").
describe("freedraw finalize does not auto-close strokes (#6066)", () => {
  beforeEach(async () => {
    unmountComponent();
    await render(<Excalidraw handleKeyboardGlobally={true} />);
    Pointer.resetAll();
  });

  it.each([0.5, 1, 2])(
    "keeps the gap of a small 'o' whose end is ~5 screen px from its start at zoom %s",
    (zoom) => {
      act(() => {
        h.setState({ zoom: { value: zoom as any } });
        h.app.setActiveTool({ type: "freedraw" });
      });

      // screen-space "o": radius 20px, a full turn that stops 5px short
      const cx = 300;
      const cy = 300;
      const r = 20;
      const start = [cx + r, cy] as const;
      mouse.downAt(start[0], start[1]);
      const steps = 24;
      for (let i = 1; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        mouse.moveTo(
          cx + r * Math.cos(a),
          cy + r * Math.sin(a) + 5 * (i / steps),
        );
      }
      // last drawn position is (cx + r, cy + 5): 5px below the start
      mouse.upAt(cx + r, cy + 5);

      const elements = h.elements.filter(
        (el): el is ExcalidrawFreeDrawElement =>
          el.type === "freedraw" && !el.isDeleted,
      );
      expect(elements.length).toBe(1);
      const { points } = elements[0];
      const first = points[0];
      const last = points[points.length - 1];

      // the gap as drawn: 5 screen px = 5 / zoom scene units
      const gap = Math.hypot(last[0] - first[0], last[1] - first[1]);
      expect(gap).toBeGreaterThan(0.5);
      expect(gap).toBeCloseTo(5 / zoom, 0);
    },
  );

  it("control: a multi-point line closing within the threshold is still a closed polygon", () => {
    act(() => {
      h.app.setActiveTool({ type: "line" });
    });
    mouse.clickAt(100, 100);
    mouse.moveTo(200, 100);
    mouse.clickAt(200, 100);
    mouse.moveTo(200, 200);
    mouse.clickAt(200, 200);
    mouse.moveTo(103, 104);
    mouse.clickAt(103, 104);
    Keyboard.keyPress("Enter");

    const lines = h.elements.filter(
      (el): el is ExcalidrawLineElement => el.type === "line" && !el.isDeleted,
    );
    expect(lines.length).toBe(1);
    const { points } = lines[0];
    expect(lines[0].polygon).toBe(true);
    expect(points[points.length - 1][0]).toBe(points[0][0]);
    expect(points[points.length - 1][1]).toBe(points[0][1]);
  });
});
