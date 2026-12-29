import { arrayToMap } from "@excalidraw/common";
import {
  ElementsDelta,
  newElementWith,
  syncMovedIndices,
  validateFractionalIndices,
} from "@excalidraw/element";

import type {
  ExcalidrawElement,
  OrderedExcalidrawElement,
  SceneElementsMap,
} from "@excalidraw/element/types";

import { getDefaultAppState } from "../appState";
import { reconcileElements } from "../data/reconcile";
import { restoreElements } from "../data/restore";

import { API } from "./helpers/api";

import type { RemoteExcalidrawElement } from "../data/reconcile";
import type { AppState } from "../types";

/**
 * sdamex: a board is edited by editors of different versions at once. What
 * this one doesn't show or fixes on its side has to stay in the data, in the
 * shape an older editor reads.
 */
describe("the data a board shares with an older editor", () => {
  const customData = {
    generationData: { status: "done", html: "<p>content</p>" },
  };

  const board = () =>
    restoreElements(
      [
        API.createElement({ type: "rectangle", id: "rectangle" }),
        { ...API.createElement({ type: "iframe", id: "iframe" }), customData },
        API.createElement({ type: "text", id: "text", text: "before" }),
        {
          ...API.createElement({ type: "embeddable", id: "embeddable" }),
          link: "https://allowed.example/card/1",
          customData: { height: 200 },
        },
      ] as ExcalidrawElement[],
      null,
      { repairBindings: true },
    ) as OrderedExcalidrawElement[];

  const byId = (elements: readonly ExcalidrawElement[], id: string) =>
    elements.find((element) => element.id === id)!;

  const ids = (elements: readonly ExcalidrawElement[]) =>
    elements.map(({ id }) => id);

  it("keeps the elements it doesn't show, and adds nothing to the others", () => {
    const elements = board();
    expect(byId(elements, "iframe").type).toBe("iframe");
    expect(byId(elements, "iframe").customData).toEqual(customData);
    expect(byId(elements, "embeddable").customData).toEqual({ height: 200 });

    // read again, as it was sent
    const sent = JSON.parse(JSON.stringify(elements));
    expect(JSON.parse(JSON.stringify(restoreElements(sent, null)))).toEqual(
      sent,
    );
  });

  it("keeps order, text and the hidden element through undo and an update from the other side", () => {
    const elements = board();

    // here: the first element goes to the top, then the move is undone
    const moved = elements.map((element) => ({ ...element }));
    moved.push(moved.shift()!);
    const reordered = syncMovedIndices(
      moved,
      arrayToMap([byId(moved, "rectangle")]),
    );
    const delta = ElementsDelta.calculate(
      arrayToMap(elements) as SceneElementsMap,
      arrayToMap(reordered) as SceneElementsMap,
    );
    const [undone] = delta
      .inverse()
      .applyTo(arrayToMap(reordered) as SceneElementsMap, undefined, {
        excludedProperties: new Set(["version", "versionNonce"]),
      });
    const local = Array.from(undone.values()) as OrderedExcalidrawElement[];
    expect(ids(local)).toEqual(ids(elements));
    // a newer version, or the other side would keep the order before undo
    expect(byId(local, "rectangle").version).toBeGreaterThan(
      byId(reordered, "rectangle").version,
    );

    // there: the text was changed meanwhile
    const remote = [
      newElementWith(byId(elements, "text") as any, {
        text: "after",
        originalText: "after",
      }),
    ] as unknown as RemoteExcalidrawElement[];
    const merged = reconcileElements(
      local,
      remote,
      getDefaultAppState() as AppState,
    );

    expect(ids(merged)).toEqual(ids(elements));
    expect(byId(merged, "text")).toMatchObject({
      text: "after",
      originalText: "after",
    });
    expect(byId(merged, "iframe")).toMatchObject({
      type: "iframe",
      customData,
    });
    expect(byId(merged, "iframe").isDeleted).toBe(false);
    expect(() =>
      validateFractionalIndices(merged, {
        shouldThrow: true,
        includeBoundTextValidation: true,
        ignoreLogs: true,
      }),
    ).not.toThrow();
  });
});
