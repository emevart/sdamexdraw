import { KEYS } from "@excalidraw/common";

import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { Keyboard } from "../tests/helpers/ui";
import { getTextEditor } from "../tests/queries/dom";
import { act, render, unmountComponent } from "../tests/test-utils";

unmountComponent();

const nextFrame = () =>
  act(() => new Promise<void>((resolve) => requestAnimationFrame(resolve)));

/** Window listeners added since the call and not removed yet. */
const trackWindowListeners = () => {
  const capture = (options: unknown) =>
    typeof options === "boolean"
      ? options
      : !!(options as AddEventListenerOptions | undefined)?.capture;
  const active: { type: string; listener: unknown; capture: boolean }[] = [];
  const add = window.addEventListener;
  const remove = window.removeEventListener;

  const adding = vi
    .spyOn(window, "addEventListener")
    .mockImplementation((type: any, listener: any, options?: any) => {
      active.push({ type, listener, capture: capture(options) });
      return add.call(window, type, listener, options);
    });
  const removing = vi
    .spyOn(window, "removeEventListener")
    .mockImplementation((type: any, listener: any, options?: any) => {
      const index = active.findIndex(
        (entry) =>
          entry.type === type &&
          entry.listener === listener &&
          entry.capture === capture(options),
      );
      if (index !== -1) {
        active.splice(index, 1);
      }
      return remove.call(window, type, listener, options);
    });

  return {
    types: () => active.map(({ type }) => type).sort(),
    restore: () => {
      adding.mockRestore();
      removing.mockRestore();
    },
  };
};

describe("window listeners of the text editor", () => {
  let listeners: ReturnType<typeof trackWindowListeners>;

  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally={true} />);
    const text = API.createElement({ type: "text", text: "hello" });
    API.setElements([text]);
    API.setSelectedElements([text]);
    listeners = trackWindowListeners();
  });

  afterEach(() => {
    listeners.restore();
    unmountComponent();
  });

  // upstream #12244
  it("are gone once the editing is over", async () => {
    Keyboard.keyPress(KEYS.ENTER);
    const editor = await getTextEditor();
    await nextFrame();
    expect(listeners.types()).toContain("pointerdown");

    Keyboard.exitTextEditor(editor);
    expect(listeners.types()).not.toContain("pointerdown");
    expect(listeners.types()).not.toContain("beforeunload");
  });

  it("aren't added after an editing that ended within a frame", async () => {
    Keyboard.keyPress(KEYS.ENTER);
    Keyboard.exitTextEditor(await getTextEditor({ waitForEditor: false }));
    await nextFrame();
    expect(listeners.types()).not.toContain("pointerdown");
  });

  // upstream #12688
  it("are gone with the board that is closed while editing", async () => {
    Keyboard.keyPress(KEYS.ENTER);
    await getTextEditor();
    await nextFrame();
    expect(listeners.types()).toEqual(
      expect.arrayContaining(["beforeunload", "pointerdown"]),
    );

    unmountComponent();
    expect(listeners.types()).not.toContain("pointerdown");
    expect(listeners.types()).not.toContain("beforeunload");
  });
});
