import React from "react";

import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";

import { KEYS } from "@excalidraw/common";

const SLOT_CONTROL = 'button, [role="button"], a[href]';

const isActivationKey = (key: string) =>
  key === KEYS.ENTER || key === KEYS.SPACE;

/**
 * Presses the slot's control from the keyboard. A popup button (a Radix
 * dropdown trigger) opens on a key press or pointerdown, not on click(), so it
 * gets the key; a click goes to it only if no handler took the key.
 */
const pressSlotControl = (item: HTMLElement, key: string) => {
  const control = item.querySelector<HTMLElement>(SLOT_CONTROL);
  if (!control) {
    return false;
  }
  const popup = control.getAttribute("aria-haspopup");
  if (popup && popup !== "false") {
    control.focus();
    const keyTaken = !control.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
    if (keyTaken) {
      return true;
    }
  }
  control.click();
  return true;
};

/**
 * sdamex: a host control (a toolbar slot with its own button, e.g. SdamEx
 * "Insert" or "Formula" moved into "Extra tools") shown as a menu item. It is
 * a Radix item, so the arrow keys reach it (Radix keeps Tab inside the menu),
 * and Enter or Space on it press the host's control. The menu stays open, as
 * on a click: the control may open its own dialog.
 *
 * Events of the host's own elements (its button, and its dropdown or sheet in
 * a portal, which bubble here through the React tree) are the host's: the
 * item neither moves focus on them nor turns their keys into its own.
 */
const DropdownMenuItemSlot = ({
  children,
  className = "",
  ...rest
}: {
  children: React.ReactNode;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "onSelect">) => (
  <DropdownMenuPrimitive.Item
    asChild
    // a click on the host's control bubbles up to the item: the control has
    // handled it, the item does nothing more
    onSelect={(event) => event.preventDefault()}
    // Radix focuses the item on a mouse move and its menu when the mouse
    // leaves; both take focus out of the host's non-modal dropdown, which
    // then closes. The prevented default skips these Radix handlers.
    onPointerMove={(event) => event.preventDefault()}
    onPointerLeave={(event) => event.preventDefault()}
    onKeyDown={(event) => {
      if (
        event.target !== event.currentTarget ||
        event.defaultPrevented ||
        !isActivationKey(event.key)
      ) {
        return;
      }
      if (pressSlotControl(event.currentTarget, event.key)) {
        // skips the Radix handler, which would click the item itself
        event.preventDefault();
      }
    }}
  >
    <div
      {...rest}
      className={`dropdown-menu-item dropdown-menu-item--overflow-slot ${className}`.trim()}
    >
      <div
        className="dropdown-menu-item__slot-content"
        // Enter or Space on the host's button or in its sheet: the host's
        // own handlers have run; above here the Radix item would cancel the
        // key and click the item, and the canvas would take it as a shortcut
        onKeyDown={(event) => {
          if (isActivationKey(event.key)) {
            event.stopPropagation();
          }
        }}
      >
        {children}
      </div>
    </div>
  </DropdownMenuPrimitive.Item>
);
DropdownMenuItemSlot.displayName = "DropdownMenuItemSlot";

export default DropdownMenuItemSlot;
