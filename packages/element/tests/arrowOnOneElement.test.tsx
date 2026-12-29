import { pointFrom } from "@excalidraw/math";
import { Excalidraw } from "@excalidraw/excalidraw";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";
import { act, render } from "@excalidraw/excalidraw/tests/test-utils";

import type { LocalPoint } from "@excalidraw/math";

import { updateBoundElements } from "../src/binding";

import type { ExcalidrawArrowElement } from "../src/types";

const { h } = window;

// upstream #12425
describe("an arrow bound to one element with both ends", () => {
  it("moves with the element as a whole, without storing the option", async () => {
    await render(<Excalidraw />);
    const rectangle = API.createElement({
      type: "rectangle",
      id: "rectangle",
      width: 100,
      height: 100,
      boundElements: [{ type: "arrow", id: "arrow" }],
    });
    const arrow = API.createElement({
      type: "arrow",
      id: "arrow",
      x: 110,
      y: 20,
      points: [
        pointFrom<LocalPoint>(0, 0),
        pointFrom<LocalPoint>(80, 30),
        pointFrom<LocalPoint>(0, 60),
      ],
      startBinding: {
        elementId: rectangle.id,
        fixedPoint: [1, 0.2],
        mode: "orbit",
      },
      endBinding: {
        elementId: rectangle.id,
        fixedPoint: [1, 0.8],
        mode: "orbit",
      },
    });
    API.setElements([rectangle, arrow]);
    const { scene } = h.app;
    const current = () => scene.getElement("arrow") as ExcalidrawArrowElement;
    const moveBy = (x: number) =>
      act(() => {
        const element = scene.getNonDeletedElement("rectangle")!;
        scene.mutateElement(element, { x: element.x + x });
        updateBoundElements(element, scene);
      });

    // settles the ends where the bindings put them
    moveBy(0);
    const { x } = current();
    const [, [midX, midY]] = current().points;

    moveBy(50);
    expect(current().x).toBeCloseTo(x + 50);
    expect(current().points[1][0]).toBeCloseTo(midX);
    expect(current().points[1][1]).toBeCloseTo(midY);
    expect(current()).not.toHaveProperty("moveMidPointsWithElement");
  });
});
