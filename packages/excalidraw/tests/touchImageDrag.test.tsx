import { TOUCH_CTX_MENU_TIMEOUT } from "@excalidraw/common";

import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { Pointer } from "./helpers/ui";
import {
  act,
  fireEvent,
  GlobalTestState,
  mockBoundingClientRect,
  render,
  restoreOriginalGetBoundingClientRect,
} from "./test-utils";

const { h } = window;
const start = { x: 200, y: 170 };
const delta = { x: 56, y: 34 };
const end = { x: start.x + delta.x, y: start.y + delta.y };

const advanceTime = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

const sendTouch = (
  type: "touchStart" | "touchMove" | "touchEnd",
  { x, y }: typeof start,
  touchType: "direct" | "stylus",
) => {
  const touch = { identifier: 1, clientX: x, clientY: y, touchType };
  fireEvent[type](GlobalTestState.interactiveCanvas, {
    touches: type === "touchEnd" ? [] : [touch],
    changedTouches: [touch],
  });
};

const tap = (finger: Pointer) => {
  finger.downAt(start.x, start.y);
  sendTouch("touchStart", start, "direct");
  finger.upAt(start.x, start.y);
  sendTouch("touchEnd", start, "direct");
};

const drag = (pointer: Pointer, touchType: "direct" | "stylus") => {
  pointer.downAt(start.x, start.y);
  sendTouch("touchStart", start, touchType);
  pointer.moveTo(end.x, end.y);
  sendTouch("touchMove", end, touchType);
  pointer.upAt(end.x, end.y);
  sendTouch("touchEnd", end, touchType);
};

const setupImage = (placement: "alone" | "in a frame" | "in a group") => {
  const frame =
    placement === "in a frame"
      ? API.createElement({
          type: "frame",
          x: 60,
          y: 60,
          width: 400,
          height: 300,
        })
      : null;
  const groupIds = placement === "in a group" ? ["photo-group"] : [];
  const image = API.createElement({
    type: "image",
    x: 100,
    y: 100,
    width: 200,
    height: 140,
    frameId: frame?.id ?? null,
    groupIds,
  });
  const selected = [image];
  const sibling = groupIds.length
    ? API.createElement({
        type: "rectangle",
        x: 345,
        y: 110,
        width: 45,
        height: 80,
        groupIds,
      })
    : null;
  API.setElements([
    image,
    ...(sibling ? [sibling] : []),
    ...(frame ? [frame] : []),
  ]);
  return {
    image,
    frame,
    sibling,
    selected: sibling ? [...selected, sibling] : selected,
  };
};

const expectMoved = (id: string, before: { x: number; y: number }) => {
  expect(h.app.scene.getElement(id)).toMatchObject({
    x: before.x + delta.x,
    y: before.y + delta.y,
  });
};

describe("image dragging on a tablet", () => {
  beforeEach(async () => {
    mockBoundingClientRect({ width: 820, height: 1000 });
    await render(<Excalidraw />);
    act(() => h.app.setActiveTool({ type: "selection" }));
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  });

  afterEach(() => {
    vi.useRealTimers();
    restoreOriginalGetBoundingClientRect();
  });

  describe.each(["alone", "in a frame", "in a group"] as const)(
    "%s",
    (placement) => {
      it.each(["tap then drag", "already selected", "direct drag"] as const)(
        "finger: %s",
        (interaction) => {
          const { image, frame, sibling, selected } = setupImage(placement);
          const finger = new Pointer("touch");
          const before = { x: image.x, y: image.y };
          const siblingBefore = sibling && { x: sibling.x, y: sibling.y };
          const scroll = { x: h.state.scrollX, y: h.state.scrollY };

          if (interaction === "tap then drag") {
            expect(h.state.selectedElementIds[image.id]).toBeUndefined();
            tap(finger);
            expect(h.state.selectedElementIds[image.id]).toBe(true);
            advanceTime(100);
          } else if (interaction === "already selected") {
            API.setSelectedElements(selected);
          }

          drag(finger, "direct");

          expectMoved(image.id, before);
          expect(h.state.croppingElementId).toBeNull();
          expect(h.app.scene.getElement(image.id)?.frameId).toBe(
            frame?.id ?? null,
          );
          if (sibling && siblingBefore) {
            expectMoved(sibling.id, siblingBefore);
            expect(h.state.editingGroupId).toBeNull();
          }
          expect(h.state.scrollX).toBe(scroll.x);
          expect(h.state.scrollY).toBe(scroll.y);
        },
      );
    },
  );

  it("finger: tap then drag in pen mode", () => {
    API.setAppState({ penMode: true, penDetected: true });
    const { image } = setupImage("alone");
    const finger = new Pointer("touch");
    const before = { x: image.x, y: image.y };

    tap(finger);
    expect(h.state.selectedElementIds[image.id]).toBe(true);
    advanceTime(100);
    drag(finger, "direct");

    expectMoved(image.id, before);
  });

  it("stylus: drags an image with pen mode enabled", () => {
    API.setAppState({ penMode: true, penDetected: true });
    const { image } = setupImage("alone");
    const before = { x: image.x, y: image.y };

    drag(new Pointer("pen"), "stylus");

    expectMoved(image.id, before);
  });

  it("stylus: a preceding finger tap does not turn the drag into a double tap", () => {
    const { image } = setupImage("alone");
    const before = { x: image.x, y: image.y };

    tap(new Pointer("touch"));
    advanceTime(100);
    drag(new Pointer("pen", 2), "stylus");

    expectMoved(image.id, before);
    expect(h.state.croppingElementId).toBeNull();
  });

  it("opens image cropping only after a completed double tap", () => {
    const { image } = setupImage("alone");
    const finger = new Pointer("touch");
    tap(finger);
    advanceTime(100);

    finger.downAt(start.x, start.y);
    sendTouch("touchStart", start, "direct");
    expect(h.state.croppingElementId).toBeNull();

    finger.upAt(start.x, start.y);
    sendTouch("touchEnd", start, "direct");
    expect(h.state.croppingElementId).toBe(image.id);
    expect(h.state.selectedElementIds[image.id]).toBe(true);
  });

  it("opens the context menu on a long press even after a nearby tap", () => {
    setupImage("alone");
    const finger = new Pointer("touch");
    tap(finger);
    advanceTime(100);

    finger.downAt(start.x, start.y);
    sendTouch("touchStart", start, "direct");
    advanceTime(TOUCH_CTX_MENU_TIMEOUT);
    finger.upAt(start.x, start.y);
    sendTouch("touchEnd", start, "direct");

    expect(h.state.contextMenu).not.toBeNull();
    expect(h.state.croppingElementId).toBeNull();
  });
});
