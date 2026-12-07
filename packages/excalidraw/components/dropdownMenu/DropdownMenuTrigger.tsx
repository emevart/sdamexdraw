import clsx from "clsx";

import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";

import { KEYS } from "@excalidraw/common";

import { useEditorInterface } from "../App";

const MenuTrigger = ({
  className = "",
  children,
  onToggle,
  onKeyDown,
  title,
  ...rest
}: {
  className?: string;
  children: React.ReactNode;
  onToggle: () => void;
  title?: string;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onSelect">) => {
  const editorInterface = useEditorInterface();
  const classNames = clsx(
    `dropdown-menu-button ${className}`,
    "zen-mode-transition",
    {
      "dropdown-menu-button--mobile": editorInterface.formFactor === "phone",
    },
  ).trim();
  return (
    <DropdownMenuPrimitive.Trigger
      className={classNames}
      onClick={onToggle}
      type="button"
      data-testid="dropdown-menu-button"
      title={title}
      {...rest}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.defaultPrevented || rest.disabled) {
          return;
        }
        // sdamex: the Radix root is controlled without onOpenChange, so its
        // own Enter/Space/ArrowDown toggle does nothing and it cancels the
        // click: open the menu from the keyboard here (Radix then skips its
        // handler and moves focus into the open menu)
        if (event.key === KEYS.ENTER || event.key === KEYS.SPACE) {
          event.preventDefault();
          onToggle();
        } else if (event.key === KEYS.ARROW_DOWN) {
          event.preventDefault();
          if (event.currentTarget.getAttribute("aria-expanded") !== "true") {
            onToggle();
          }
        }
      }}
    >
      {children}
    </DropdownMenuPrimitive.Trigger>
  );
};

export default MenuTrigger;
MenuTrigger.displayName = "DropdownMenuTrigger";
