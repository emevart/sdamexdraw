import React from "react";

import {
  getCommonBounds,
  isLineElement,
  LinearElementEditor,
} from "@excalidraw/element";

import { Excalidraw } from "../index";
import { getWireframeVertices } from "../shapePresets";

import { API } from "./helpers/api";
import { Pointer } from "./helpers/ui";
import { act, GlobalTestState, render } from "./test-utils";

import type { ExcalidrawProps } from "../types";

const { h } = window;

const drawPreset = (type: "prism" | "triangle") => {
  act(() => h.app.setActiveTool({ type }));
  const mouse = new Pointer("mouse");
  mouse.downAt(100, 100);
  mouse.moveTo(220, 220);
  mouse.upAt(220, 220);
};

it("resizes the solid when a touch hits both a vertex and a resize handle", async () => {
  const onPointerDown = vi.fn<NonNullable<ExcalidrawProps["onPointerDown"]>>();
  await render(<Excalidraw onPointerDown={onPointerDown} />);

  drawPreset("prism");
  const elements = h.app.scene.getNonDeletedElements();
  API.setSelectedElements([]);
  const context = GlobalTestState.interactivePaintCanvas.getContext(
    "2d",
  ) as CanvasRenderingContext2D & {
    __clearEvents(): void;
    __getEvents(): Array<{
      type: string;
      props: { x: number; y: number; radius: number };
    }>;
  };
  context.__clearEvents();
  API.setSelectedElements([...elements]);
  const [groupId] = Object.keys(h.state.selectedGroupIds);
  const elementsMap = h.app.scene.getNonDeletedElementsMap();
  const vertices = getWireframeVertices(groupId, elements, elementsMap);
  const [x, y] = vertices.get("BTR")!.globalPoint;
  const paintedVertex = ([vx, vy]: readonly number[]) =>
    context
      .__getEvents()
      .some(
        (event) =>
          event.type === "arc" &&
          event.props.radius === LinearElementEditor.POINT_HANDLE_SIZE / 2 &&
          event.props.x === vx &&
          event.props.y === vy,
      );
  expect(paintedVertex([x, y])).toBe(false);
  expect(paintedVertex(vertices.get("FTR")!.globalPoint)).toBe(true);

  const touch = new Pointer("touch");

  touch.downAt(x, y);
  const resizeHandle = onPointerDown.mock.lastCall?.[1].resize.handleType;
  touch.moveTo(x + 40, y - 30);
  const isResizing = h.state.isResizing;
  touch.upAt(x + 40, y - 30);

  expect(resizeHandle).toBe("ne");
  expect(isResizing).toBe(true);
  expect(
    getCommonBounds(h.app.scene.getNonDeletedElements())[2],
  ).toBeGreaterThan(x);
});

it.each([
  ["mouse", false],
  ["touch", false],
  ["touch", true],
] as const)(
  "transforms a closed polygon from a former vertex with %s (legacy dimensions: %s)",
  async (pointerType, legacyDimensions) => {
    const onPointerDown =
      vi.fn<NonNullable<ExcalidrawProps["onPointerDown"]>>();
    await render(<Excalidraw onPointerDown={onPointerDown} />);

    drawPreset("triangle");
    const [polygon] = h.app.scene.getNonDeletedElements();
    expect(isLineElement(polygon) && polygon.polygon).toBe(true);
    if (!isLineElement(polygon)) {
      throw new Error("Expected a closed line preset");
    }
    expect([polygon.width, polygon.height]).toEqual([120, 120]);
    if (legacyDimensions) {
      API.updateElement(polygon, { width: 0, height: 0 });
    }
    API.setSelectedElements([polygon]);
    API.setAppState({
      selectedLinearElement: new LinearElementEditor(
        polygon,
        h.app.scene.getNonDeletedElementsMap(),
      ),
    });
    const [[x, y]] = LinearElementEditor.getPointsGlobalCoordinates(
      polygon,
      h.app.scene.getNonDeletedElementsMap(),
    );
    const originalBounds = getCommonBounds([polygon]);
    const originalPoints = polygon.points;
    const pointer = new Pointer(pointerType);

    pointer.moveTo(x, y);
    pointer.downAt(x, y);
    const handle = onPointerDown.mock.lastCall?.[1].resize.handleType;
    const clickedPoint =
      h.state.selectedLinearElement?.initialState.lastClickedPoint;
    pointer.moveTo(x + 30, y + 20);
    const isResizing = h.state.isResizing;
    pointer.upAt(x + 30, y + 20);

    expect(clickedPoint).toBe(-1);
    const [updated] = h.app.scene.getNonDeletedElements();
    const bounds = getCommonBounds([updated]);
    if (pointerType === "touch") {
      expect(handle).toBe("n");
      expect(isResizing).toBe(true);
      expect(bounds[1]).toBeCloseTo(originalBounds[1] + 20);
      expect(bounds[3]).toBeCloseTo(originalBounds[3]);
    } else {
      expect(handle).toBe(false);
      expect(bounds).toEqual(
        originalBounds.map(
          (coordinate, index) => coordinate + (index % 2 === 0 ? 30 : 20),
        ),
      );
      expect(isLineElement(updated) && updated.points).toEqual(originalPoints);
    }
  },
);
