import { ROUNDNESS } from "@excalidraw/common";

import {
  convertElementTypePopupAtom,
  convertElementTypes,
} from "../components/ConvertElementTypePopup";
import { editorJotaiStore } from "../editor-jotai";
import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { act, render } from "./test-utils";

const { h } = window;

describe("convert element type", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
  });

  // #9662
  it("recalculates roundness type when switching between generic shapes", () => {
    const rectangle = API.createElement({
      type: "rectangle",
      roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS }, // Dooesn't matter as long as it is set
    });

    API.setElements([rectangle]);
    API.setSelectedElements([rectangle]);

    act(() => {
      convertElementTypes(h.app, {
        conversionType: "generic",
        nextType: "diamond",
      });
    });

    expect(h.elements[0].type).toBe("diamond");
    expect(h.elements[0].roundness?.type).toBe(ROUNDNESS.PROPORTIONAL_RADIUS);

    act(() => {
      convertElementTypes(h.app, {
        conversionType: "generic",
        nextType: "rectangle",
      });
    });

    expect(h.elements[0].type).toBe("rectangle");
    expect(h.elements[0].roundness?.type).toBe(ROUNDNESS.ADAPTIVE_RADIUS);
  });

  it("raises the version on every switch, back to an earlier linear type included", () => {
    const arrow = API.createElement({ type: "arrow", width: 100, height: 50 });
    API.setElements([arrow]);
    API.setSelectedElements([arrow]);

    // the popup caches the elements by type, to switch back to them as they were
    act(() => {
      editorJotaiStore.set(convertElementTypePopupAtom, { type: "panel" });
    });

    let version = h.elements[0].version;

    // all the way around, and one further
    for (let i = 0; i < 5; i++) {
      act(() => {
        convertElementTypes(h.app, { conversionType: "linear" });
      });

      expect(h.elements[0].version).toBeGreaterThan(version);
      version = h.elements[0].version;
    }
  });
});
