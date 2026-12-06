import React, { useState } from "react";
import { render as renderStandalone } from "@testing-library/react";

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
