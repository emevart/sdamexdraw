import React from "react";

import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";

import { KEYS } from "@excalidraw/common";

const SLOT_CONTROL = 'button, [role="button"], a[href]';

/**
 * sdamex: a host control (a toolbar slot with its own button, e.g. SdamEx
 * "Insert" or "Formula" moved into "Extra tools") shown as a menu item. It is
 * a Radix item, so the arrow keys reach it (Radix keeps Tab inside the menu),
 * and Enter or Space press the host's control. The menu stays open, as on a
 * click: the control may open its own dialog.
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
    onKeyDown={(event) => {
      if (event.key !== KEYS.ENTER && event.key !== KEYS.SPACE) {
        return;
      }
      const item = event.currentTarget;
      const own = (event.target as HTMLElement).closest<HTMLElement>(
        SLOT_CONTROL,
      );
      const control =
        own && item.contains(own)
          ? own
          : item.querySelector<HTMLElement>(SLOT_CONTROL);
      if (control) {
        // skips the Radix handler, which would click the item itself
        event.preventDefault();
        control.click();
      }
    }}
  >
    <div
      {...rest}
      className={`dropdown-menu-item dropdown-menu-item--overflow-slot ${className}`.trim()}
    >
      {children}
    </div>
  </DropdownMenuPrimitive.Item>
);
DropdownMenuItemSlot.displayName = "DropdownMenuItemSlot";

export default DropdownMenuItemSlot;
