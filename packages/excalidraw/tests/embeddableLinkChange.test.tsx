import React from "react";
import { vi } from "vitest";

import { exportToSvg } from "@excalidraw/utils";
import { CaptureUpdateAction, newElementWith } from "@excalidraw/element";

import type {
  ExcalidrawEmbeddableElement,
  ExcalidrawElement,
  NonDeleted,
} from "@excalidraw/element/types";

import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import {
  act,
  mockBoundingClientRect,
  render,
  restoreOriginalGetBoundingClientRect,
} from "./test-utils";

const { h } = window;

const ALLOWED = "https://allowed.example/card/1";
const ALLOWED_TOO = "https://allowed.example/card/2";
const OTHER = "https://other.example/page";

const policy = (link: string) => link.startsWith("https://allowed.example/");

const embed = (link: string | null) =>
  ({
    ...API.createElement({
      type: "embeddable",
      id: "embed",
      x: 100,
      y: 100,
      width: 300,
      height: 200,
    }),
    link,
  } as unknown as ExcalidrawEmbeddableElement);

/** a board with the card, which itself isn't a step of undo */
const board = (link: string) =>
  API.updateScene({
    elements: [embed(link)],
    captureUpdate: CaptureUpdateAction.NEVER,
  });

const card = () => h.elements[0] as NonDeleted<ExcalidrawEmbeddableElement>;

/** as an update that came from a collaborator: a new object, a new version */
const remoteLink = (link: string | null) =>
  API.updateScene({
    elements: [newElementWith(card(), { link })],
    captureUpdate: CaptureUpdateAction.NEVER,
  });

const localLink = (link: string | null) =>
  API.updateScene({
    elements: [newElementWith(card(), { link })],
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });

const frames = () =>
  Array.from(document.querySelectorAll("iframe"), (frame) =>
    frame.getAttribute("src"),
  );

describe("a link of an embeddable that changes", () => {
  /** every `src` a frame has ever been given, for a render that's soon undone */
  const seen: (string | null)[] = [];

  beforeEach(() => {
    mockBoundingClientRect({ width: 1920, height: 1080 });
    seen.length = 0;
    const setAttribute = Element.prototype.setAttribute;
    vi.spyOn(Element.prototype, "setAttribute").mockImplementation(function (
      this: Element,
      name: string,
      value: string,
    ) {
      if (this.tagName === "IFRAME" && name === "src") {
        seen.push(value);
      }
      return setAttribute.call(this, name, value);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    restoreOriginalGetBoundingClientRect();
  });

  describe("the editor's own frame", () => {
    beforeEach(async () => {
      await render(
        <Excalidraw
          handleKeyboardGlobally={true}
          validateEmbeddable={policy}
        />,
      );
    });

    it("is gone when a collaborator sets a link that isn't allowed", () => {
      board(ALLOWED);
      expect(frames()).toEqual([ALLOWED]);

      remoteLink(OTHER);
      expect(card().link).toBe(OTHER);
      expect(frames()).toEqual([]);
      expect(seen).not.toContain(OTHER);
    });

    it("appears when the link becomes an allowed one", () => {
      board(OTHER);
      expect(frames()).toEqual([]);

      remoteLink(ALLOWED);
      expect(frames()).toEqual([ALLOWED]);
      expect(seen).not.toContain(OTHER);
    });

    it("follows undo and redo", () => {
      board(ALLOWED);
      localLink(OTHER);
      expect(frames()).toEqual([]);

      Keyboard.undo();
      expect(card().link).toBe(ALLOWED);
      expect(frames()).toEqual([ALLOWED]);

      Keyboard.redo();
      expect(card().link).toBe(OTHER);
      expect(frames()).toEqual([]);
      expect(seen).not.toContain(OTHER);
    });

    it("isn't brought back by undo of a change to an allowed link", () => {
      board(OTHER);
      localLink(ALLOWED);
      expect(frames()).toEqual([ALLOWED]);

      Keyboard.undo();
      expect(card().link).toBe(OTHER);
      expect(frames()).toEqual([]);
      expect(seen).not.toContain(OTHER);
    });

    it("is a new one for another allowed link", () => {
      board(ALLOWED);
      const frame = document.querySelector("iframe");

      remoteLink(ALLOWED_TOO);
      expect(frames()).toEqual([ALLOWED_TOO]);
      expect(document.querySelector("iframe")).not.toBe(frame);
    });

    it("doesn't follow what's left in the link popup", () => {
      board(ALLOWED);
      API.setSelectedElements([card()]);
      API.setAppState({ showHyperlinkPopup: "editor" });
      const input = document.querySelector<HTMLInputElement>(
        ".excalidraw-hyperlinkContainer-input",
      )!;
      expect(input.value).toBe(ALLOWED);

      // the popup still holds the previous link
      remoteLink(OTHER);
      expect(card().link).toBe(OTHER);
      expect(frames()).toEqual([]);

      API.updateScene({ elements: [newElementWith(card(), { x: 150 })] });
      expect(card().link).toBe(OTHER);
      expect(frames()).toEqual([]);

      API.setAppState({ showHyperlinkPopup: false });
      expect(frames()).toEqual(card().link === ALLOWED ? [ALLOWED] : []);
      expect(seen).not.toContain(OTHER);
    });

    it("stays the same one when the card is moved", () => {
      board(ALLOWED);
      const frame = document.querySelector("iframe");

      API.updateScene({ elements: [newElementWith(card(), { x: 150 })] });
      expect(document.querySelector("iframe")).toBe(frame);
    });
  });

  it("the host isn't asked to render a link that isn't allowed", async () => {
    const renderEmbeddable = vi.fn((element: ExcalidrawElement) =>
      element.link === ALLOWED ? <div data-testid="card" /> : null,
    );
    await render(
      <Excalidraw
        validateEmbeddable={policy}
        renderEmbeddable={renderEmbeddable}
      />,
    );
    board(ALLOWED);
    expect(document.querySelector("[data-testid=card]")).not.toBe(null);

    remoteLink(OTHER);
    expect(document.querySelector("[data-testid=card]")).toBe(null);
    expect(frames()).toEqual([]);
    expect(
      renderEmbeddable.mock.calls.filter(([{ link }]) => link === OTHER),
    ).toEqual([]);
  });

  it("the host's empty answer is a placeholder, not the editor's frame", async () => {
    await render(
      <Excalidraw validateEmbeddable={policy} renderEmbeddable={() => null} />,
    );
    board(ALLOWED);
    expect(document.querySelector("iframe")).toBe(null);
    expect(
      document.querySelector(".excalidraw__embeddable-placeholder"),
    ).not.toBe(null);
  });

  it("the editor's own frame gets only what it needs", async () => {
    await render(<Excalidraw validateEmbeddable={true} />);

    board("https://www.youtube.com/watch?v=aqz-KE-bpKQ");
    let frame = document.querySelector("iframe")!;
    expect(frame.getAttribute("sandbox")!.split(" ").sort()).toEqual([
      "allow-popups",
      "allow-popups-to-escape-sandbox",
      "allow-presentation",
      "allow-same-origin",
      "allow-scripts",
    ]);
    expect(frame.getAttribute("referrerpolicy")).toBe(
      "strict-origin-when-cross-origin",
    );

    remoteLink(OTHER);
    frame = document.querySelector("iframe")!;
    expect(frame.getAttribute("sandbox")!.split(" ").sort()).toEqual([
      "allow-forms",
      "allow-scripts",
    ]);
  });

  it("the policy isn't asked again until the link changes", async () => {
    const asked = vi.fn(policy);
    await render(<Excalidraw validateEmbeddable={asked} />);
    board(ALLOWED);
    expect(asked).toHaveBeenCalledTimes(1);

    API.setAppState({ scrollX: 40, scrollY: 40 });
    API.updateScene({ elements: [newElementWith(card(), { x: 150 })] });
    expect(asked).toHaveBeenCalledTimes(1);

    remoteLink(OTHER);
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it("a stricter policy of the host applies to the cards on the board", async () => {
    const { rerender } = await render(
      <Excalidraw validateEmbeddable={policy} />,
    );
    board(ALLOWED);
    expect(frames()).toEqual([ALLOWED]);

    act(() => rerender(<Excalidraw validateEmbeddable={() => false} />));
    expect(frames()).toEqual([]);
  });

  it("a stricter policy applies to a card deleted before it and brought back by undo", async () => {
    const { rerender } = await render(
      <Excalidraw handleKeyboardGlobally={true} validateEmbeddable={policy} />,
    );
    board(ALLOWED);
    API.updateScene({
      elements: [
        newElementWith(card() as ExcalidrawEmbeddableElement, {
          isDeleted: true,
        }),
      ],
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    expect(frames()).toEqual([]);

    act(() =>
      rerender(
        <Excalidraw
          handleKeyboardGlobally={true}
          validateEmbeddable={() => false}
        />,
      ),
    );
    seen.length = 0;
    Keyboard.undo();
    expect(card()).toMatchObject({ isDeleted: false, link: ALLOWED });
    expect(frames()).toEqual([]);
    expect(seen).toEqual([]);
  });

  it("another policy with the same answer keeps the frame", async () => {
    const { rerender } = await render(
      <Excalidraw validateEmbeddable={policy} />,
    );
    board(ALLOWED);
    const frame = document.querySelector("iframe");
    expect(frame).not.toBe(null);
    seen.length = 0;

    const asked = vi.fn(policy);
    act(() => rerender(<Excalidraw validateEmbeddable={asked} />));
    expect(asked).toHaveBeenCalledTimes(1);
    expect(document.querySelector("iframe")).toBe(frame);
    expect(seen).toEqual([]);
  });
});

describe("live frames in an SVG export", () => {
  const exported = async (link: string) =>
    exportToSvg({
      elements: [embed(link)] as any,
      appState: {},
      files: null,
      skipInliningFonts: true,
      renderEmbeddables: true,
    });

  it("are sandboxed", async () => {
    const svg = await exported("https://www.youtube.com/watch?v=aqz-KE-bpKQ");
    const frame = svg.querySelector("iframe")!;
    expect(frame.getAttribute("sandbox")).toContain("allow-scripts");
  });

  it("are a link instead when the link isn't allowed", async () => {
    const svg = await exported(OTHER);
    expect(svg.querySelector("iframe")).toBe(null);
    expect(svg.querySelector(`a[href="${OTHER}"]`)).not.toBe(null);
  });
});
