import React from "react";
import { vi } from "vitest";

import { arrayToMap } from "@excalidraw/common";
import * as ElementModule from "@excalidraw/element";

import type { NonDeletedSceneElementsMap } from "@excalidraw/element/types";

import { getDefaultAppState } from "../appState";
import { defaultLang, languages, setLanguage } from "../i18n";
import { Excalidraw } from "../index";
import { renderStaticScene } from "../renderer/staticScene";
import { exportToSvg } from "../scene/export";

import { API } from "./helpers/api";
import {
  mockBoundingClientRect,
  render,
  restoreOriginalGetBoundingClientRect,
  unmountComponent,
  waitFor,
} from "./test-utils";

import type { RenderableElementsMap } from "../scene/types";
import type { StaticCanvasAppState } from "../types";

const { h } = window;

const VIDEO_LINK = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

// sdamex, upstream #12191: HTML of an `iframe` element comes with the scene (a
// board file, the clipboard, a collaborator). It must never reach the DOM.

const FOREIGN_HTML =
  "<!DOCTYPE html><html><body><script>parent.postMessage(document.baseURI,'*')</script></body></html>";

const iframeElement = (generationData?: Record<string, unknown>) =>
  ({
    ...API.createElement({
      type: "iframe",
      id: "foreign",
      x: 10,
      y: 10,
      width: 300,
      height: 200,
    }),
    link: "https://example.com/foreign",
    customData: { generationData },
  } as any);

const embeddable = () =>
  ({
    ...API.createElement({
      type: "embeddable",
      id: "video",
      x: 10,
      y: 250,
      width: 300,
      height: 200,
    }),
    link: VIDEO_LINK,
  } as any);

const frames = () =>
  Array.from(document.querySelectorAll<HTMLIFrameElement>("iframe"));

describe("iframe elements are inert", () => {
  // frames are rendered for elements in the viewport only
  beforeEach(() => {
    mockBoundingClientRect({ width: 1920, height: 1080 });
  });

  afterEach(() => {
    unmountComponent();
    restoreOriginalGetBoundingClientRect();
  });

  it.each([
    ["generated HTML", { status: "done", html: FOREIGN_HTML }],
    [
      "an error message",
      { status: "error", code: "ERR", message: "<script>1</script>" },
    ],
    ["pending generation", { status: "pending" }],
    ["no generation data", undefined],
  ])("does not create a frame for %s", async (_, generationData) => {
    const foreign = iframeElement(generationData);
    await render(
      <Excalidraw
        initialData={{ elements: [foreign, embeddable()] }}
        validateEmbeddable={true}
      />,
    );

    // the video next to it still plays
    await waitFor(() => expect(frames().length).toBeGreaterThan(0));
    expect(frames().map((frame) => frame.src)).toEqual([
      expect.stringContaining("youtube.com/embed/dQw4w9WgXcQ"),
    ]);
    expect(document.querySelector("iframe[srcdoc]")).toBeNull();
    expect(document.body.innerHTML).not.toContain("postMessage(");
  });

  it("keeps the element and its data in the scene", async () => {
    const foreign = iframeElement({ status: "done", html: FOREIGN_HTML });
    await render(<Excalidraw initialData={{ elements: [foreign] }} />);

    await waitFor(() => expect(h.elements.length).toBe(1));
    expect(h.elements[0]).toMatchObject({
      id: "foreign",
      type: "iframe",
      isDeleted: false,
      customData: foreign.customData,
    });
  });

  it("does not hand the element over to the host's embeddable renderer", async () => {
    const renderEmbeddable = vi.fn(() => null);
    await render(
      <Excalidraw
        initialData={{ elements: [iframeElement(), embeddable()] }}
        validateEmbeddable={true}
        renderEmbeddable={renderEmbeddable}
      />,
    );
    await waitFor(() => expect(renderEmbeddable).toHaveBeenCalled());
    const ids = (renderEmbeddable.mock.calls as any[]).map(([el]) => el.id);
    expect(new Set(ids)).toEqual(new Set(["video"]));
  });

  it("exports a placeholder, not a frame, to SVG", async () => {
    const svg = await exportToSvg(
      [iframeElement({ status: "done", html: FOREIGN_HTML }), embeddable()],
      { exportBackground: false, viewBackgroundColor: "#ffffff" },
      null,
      { skipInliningFonts: true, renderEmbeddables: true },
    );
    const exported = Array.from(svg.querySelectorAll("iframe"));
    expect(exported.map((frame) => frame.src)).toEqual([
      expect.stringContaining("youtube.com/embed/dQw4w9WgXcQ"),
    ]);
    expect(svg.outerHTML).not.toContain("postMessage(");
  });
});

describe("placeholder of an iframe element", () => {
  const renderElement = vi.spyOn(ElementModule, "renderElement");

  afterAll(async () => {
    renderElement.mockRestore();
    await setLanguage(defaultLang);
  });

  const paintedTexts = (elements: any[]) => {
    renderElement.mockClear();
    const elementsMap = arrayToMap(
      elements,
    ) as unknown as RenderableElementsMap;
    renderStaticScene({
      canvas: document.createElement("canvas"),
      rc: null as any,
      elementsMap,
      allElementsMap: elementsMap as unknown as NonDeletedSceneElementsMap,
      visibleElements: elements,
      scale: 1,
      appState: getDefaultAppState() as unknown as StaticCanvasAppState,
      renderConfig: {
        imageCache: new Map(),
        renderGrid: false,
        canvasBackgroundColor: "#ffffff",
        isExporting: false,
        embedsValidationStatus: new Map([
          ["video", { link: VIDEO_LINK, allowed: true }],
        ]),
        elementsPendingErasure: new Set(),
        pendingFlowchartNodes: null,
        theme: "light",
      } as any,
    });
    return (renderElement.mock.calls as any[])
      .map(([element]) => element)
      .filter((element) => element.type === "text")
      .map((element) => element.text.replace(/\s+/g, " "));
  };

  it("is drawn on the board, unlike the one of a live embeddable", async () => {
    await setLanguage(languages.find(({ code }) => code === "ru-RU")!);
    renderElement.mockImplementation(() => {});
    expect(paintedTexts([iframeElement(), embeddable()])).toEqual([
      "Содержимое не показывается",
    ]);
  });
});
