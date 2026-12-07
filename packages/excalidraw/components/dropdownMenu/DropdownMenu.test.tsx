import React, { useState } from "react";
import { createPortal } from "react-dom";
import { act, render as renderStandalone } from "@testing-library/react";
import { DropdownMenu as Primitive } from "radix-ui";

import { KEYS } from "@excalidraw/common";

import { Excalidraw } from "../../index";
import { Keyboard } from "../../tests/helpers/ui";
import {
  render,
  waitFor,
  getByTestId,
  fireEvent,
} from "../../tests/test-utils";

import DropdownMenu from "./DropdownMenu";

describe("Test <DropdownMenu/>", () => {
  it("should", async () => {
    const { container } = await render(<Excalidraw />);

    expect(window.h.state.openMenu).toBe(null);

    fireEvent.click(getByTestId(container, "main-menu-trigger"));
    expect(window.h.state.openMenu).toBe("canvas");

    await waitFor(() => {
      Keyboard.keyDown(KEYS.ESCAPE);
      expect(window.h.state.openMenu).toBe(null);
    });
  });
});

/** A controlled menu, as the fork's toolbars use it (no Radix onOpenChange). */
const Menu = ({ initiallyOpen = false }: { initiallyOpen?: boolean }) => {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <DropdownMenu open={open}>
      <DropdownMenu.Trigger
        onToggle={() => setOpen(!open)}
        data-testid="menu-trigger"
      >
        Menu
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        onClickOutside={() => setOpen(false)}
        onSelect={() => setOpen(false)}
      >
        <DropdownMenu.Item onSelect={() => {}}>First</DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

describe("controlled <DropdownMenu/> (sdamex review 0.30.23)", () => {
  // S1: Radix cancels the click on Enter/Space and its own toggle is a no-op
  // without onOpenChange -- the menu must still open from the keyboard
  it("opens from the keyboard: Enter, Space and ArrowDown", () => {
    const { getByTestId, queryByTestId } = renderStandalone(<Menu />);
    const trigger = getByTestId("menu-trigger");

    fireEvent.keyDown(trigger, { key: KEYS.ENTER });
    expect(queryByTestId("dropdown-menu")).not.toBeNull();
    fireEvent.keyDown(document, { key: KEYS.ESCAPE });
    expect(queryByTestId("dropdown-menu")).toBeNull();

    fireEvent.keyDown(trigger, { key: KEYS.SPACE });
    expect(queryByTestId("dropdown-menu")).not.toBeNull();
    fireEvent.keyDown(document, { key: KEYS.ESCAPE });
    expect(queryByTestId("dropdown-menu")).toBeNull();

    // ArrowDown opens, a second ArrowDown does not close it
    fireEvent.keyDown(trigger, { key: KEYS.ARROW_DOWN });
    expect(queryByTestId("dropdown-menu")).not.toBeNull();
    fireEvent.keyDown(trigger, { key: KEYS.ARROW_DOWN });
    expect(queryByTestId("dropdown-menu")).not.toBeNull();
  });

  // S4: the "keep open" exception is for a foreign dialog or popover (a host
  // sheet opened from "Extra tools"), not for the dialog the menu lives in
  it("closes on a click beside it when the menu itself is inside a dialog", () => {
    const { getByTestId, queryByTestId } = renderStandalone(
      <div role="dialog">
        <button type="button" data-testid="dialog-body">
          body
        </button>
        <Menu initiallyOpen />
      </div>,
    );
    expect(queryByTestId("dropdown-menu")).not.toBeNull();

    fireEvent.pointerDown(getByTestId("dialog-body"));
    expect(queryByTestId("dropdown-menu")).toBeNull();
  });

  it("stays open while the user works in a foreign dialog", () => {
    const { getByTestId, queryByTestId } = renderStandalone(
      <>
        <Menu initiallyOpen />
        <div role="dialog">
          <button type="button" data-testid="host-sheet">
            sheet
          </button>
        </div>
        <button type="button" data-testid="canvas">
          canvas
        </button>
      </>,
    );

    fireEvent.pointerDown(getByTestId("host-sheet"));
    expect(queryByTestId("dropdown-menu")).not.toBeNull();

    fireEvent.pointerDown(getByTestId("canvas"));
    expect(queryByTestId("dropdown-menu")).toBeNull();
  });
});

/** A host's non-modal Radix dropdown (SdamEx desktop "Insert"). */
const HostDropdown = ({
  onOpenChange,
}: {
  onOpenChange: (open: boolean) => void;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <Primitive.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        setOpen(next);
      }}
      modal={false}
    >
      <Primitive.Trigger asChild>
        <button type="button" data-testid="host-trigger">
          Insert
        </button>
      </Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content data-testid="host-menu">
          <Primitive.Item data-testid="host-item" onSelect={() => {}}>
            Image
          </Primitive.Item>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
};

/** A host button and its portaled sheet (SdamEx phone "Insert"). */
const HostSheet = ({
  onOpen,
  onPick,
}: {
  onOpen: () => void;
  onPick: () => void;
}) => (
  <>
    <button type="button" data-testid="host-sheet-trigger" onClick={onOpen}>
      Insert
    </button>
    {createPortal(
      <div role="dialog" data-testid="host-sheet">
        <button type="button" data-testid="host-sheet-item" onClick={onPick}>
          Image
        </button>
      </div>,
      document.body,
    )}
  </>
);

/** The fork's open "Extra tools" menu with a host control moved into it. */
const MenuWithSlot = ({ children }: { children: React.ReactNode }) => (
  <DropdownMenu open>
    <DropdownMenu.Trigger onToggle={() => {}}>More</DropdownMenu.Trigger>
    <DropdownMenu.Content onClickOutside={() => {}}>
      <DropdownMenu.Item onSelect={() => {}}>First</DropdownMenu.Item>
      <DropdownMenu.ItemSlot data-testid="slot">
        {children}
      </DropdownMenu.ItemSlot>
    </DropdownMenu.Content>
  </DropdownMenu>
);

/** A mouse pointer event (Radix acts on mouse pointers only). */
const mousePointer = (type: string, el: Element, init: MouseEventInit = {}) => {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    ...init,
  });
  Object.defineProperty(event, "pointerType", { value: "mouse" });
  act(() => {
    el.dispatchEvent(event);
  });
};

describe("<DropdownMenu.ItemSlot/> (sdamex review 0.30.23, delta)", () => {
  // N1: a Radix item focuses itself on a mouse move and focuses its menu when
  // the mouse leaves it; either moves focus out of the host's non-modal
  // dropdown, which then closes
  it("keeps a host's dropdown open while the mouse moves in it and leaves it", async () => {
    const onOpenChange = vi.fn();
    const { getByTestId, queryByTestId } = renderStandalone(
      <MenuWithSlot>
        <HostDropdown onOpenChange={onOpenChange} />
      </MenuWithSlot>,
    );
    await act(async () => {});
    mousePointer("pointerdown", getByTestId("host-trigger"));
    await act(async () => {});
    expect(queryByTestId("host-menu")).not.toBeNull();

    mousePointer("pointermove", getByTestId("host-trigger"));
    mousePointer("pointermove", getByTestId("host-item"));
    await act(async () => {});
    expect(queryByTestId("host-menu")).not.toBeNull();

    mousePointer("pointerout", getByTestId("host-item"), {
      relatedTarget: document.body,
    });
    await act(async () => {});
    expect(queryByTestId("host-menu")).not.toBeNull();
    expect(onOpenChange.mock.calls).toEqual([[true]]);
  });

  // N2: a Radix trigger opens on a key press or pointerdown, not on click()
  it("opens a host's Radix dropdown with Enter and Space on the slot", async () => {
    for (const key of [KEYS.ENTER, KEYS.SPACE]) {
      const onOpenChange = vi.fn();
      const { getByTestId, queryByTestId, unmount } = renderStandalone(
        <MenuWithSlot>
          <HostDropdown onOpenChange={onOpenChange} />
        </MenuWithSlot>,
      );
      await act(async () => {});
      const slot = getByTestId("slot");
      act(() => {
        slot.focus();
      });
      fireEvent.keyDown(slot, { key });
      await act(async () => {});
      // the key travels with the value: a failure names the key
      expect({ key, calls: onOpenChange.mock.calls }).toEqual({
        key,
        calls: [[true]],
      });
      expect({ key, menu: !!queryByTestId("host-menu") }).toEqual({
        key,
        menu: true,
      });
      expect({
        key,
        focusInMenu: getByTestId("host-menu").contains(document.activeElement),
      }).toEqual({ key, focusInMenu: true });
      unmount();
    }
  });

  it("presses an ordinary host button once and stays open", () => {
    const onClick = vi.fn();
    const { getByTestId, queryByTestId } = renderStandalone(
      <MenuWithSlot>
        <button type="button" onClick={onClick}>
          Formula
        </button>
      </MenuWithSlot>,
    );
    fireEvent.keyDown(getByTestId("slot"), { key: KEYS.ENTER });
    fireEvent.keyDown(getByTestId("slot"), { key: KEYS.SPACE });
    expect(onClick).toHaveBeenCalledTimes(2);
    expect(queryByTestId("dropdown-menu")).not.toBeNull();
  });

  // a host popup button that opens on click (not a Radix trigger) ignores the
  // forwarded key: it gets the click
  it("clicks a host popup button that does not handle the key", () => {
    const onClick = vi.fn();
    const { getByTestId } = renderStandalone(
      <MenuWithSlot>
        <button type="button" aria-haspopup="dialog" onClick={onClick}>
          Insert
        </button>
      </MenuWithSlot>,
    );
    fireEvent.keyDown(getByTestId("slot"), { key: KEYS.ENTER });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  // N3: keys in the host's own sheet or on its focused button are the host's;
  // the slot must neither cancel them nor press its control instead
  it("leaves Enter and Space in a host sheet and on a host button to the host", () => {
    const onOpen = vi.fn();
    const onPick = vi.fn();
    const { getByTestId } = renderStandalone(
      <MenuWithSlot>
        <HostSheet onOpen={onOpen} onPick={onPick} />
      </MenuWithSlot>,
    );
    const notCancelled = ["host-sheet-item", "host-sheet-trigger"].flatMap(
      (testId) =>
        [KEYS.ENTER, KEYS.SPACE].map((key) =>
          fireEvent.keyDown(getByTestId(testId), { key }),
        ),
    );
    expect(notCancelled).toEqual([true, true, true, true]);
    expect(onOpen).not.toHaveBeenCalled();
    expect(onPick).not.toHaveBeenCalled();
  });
});
