import React, { useEffect, useRef } from "react";

import "./Tooltip.scss";

export const getTooltipDiv = () => {
  const existingDiv = document.querySelector<HTMLDivElement>(
    ".excalidraw-tooltip",
  );
  if (existingDiv) {
    return existingDiv;
  }
  const div = document.createElement("div");
  document.body.appendChild(div);
  div.classList.add("excalidraw-tooltip");
  return div;
};

export type TooltipPosition = "bottom" | "top" | "right" | "left";

export const updateTooltipPosition = (
  tooltip: HTMLDivElement,
  item: {
    left: number;
    top: number;
    width: number;
    height: number;
  },
  position: TooltipPosition = "bottom",
) => {
  const tooltipRect = tooltip.getBoundingClientRect();

  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;

  const margin = 6;

  let left = item.left + item.width / 2 - tooltipRect.width / 2;
  if (left < 0) {
    left = margin;
  } else if (left + tooltipRect.width >= viewportWidth) {
    left = viewportWidth - tooltipRect.width - margin;
  }

  let top: number;

  if (position === "right") {
    left = item.left + item.width + margin;
    if (left + tooltipRect.width > viewportWidth - margin) {
      left = Math.max(margin, item.left - tooltipRect.width - margin);
    }
    top = Math.max(
      margin,
      Math.min(
        item.top + item.height / 2 - tooltipRect.height / 2,
        viewportHeight - tooltipRect.height - margin,
      ),
    );
  } else if (position === "left") {
    left = item.left - tooltipRect.width - margin;
    if (left < margin) {
      left = Math.min(
        viewportWidth - tooltipRect.width - margin,
        item.left + item.width + margin,
      );
    }
    top = Math.max(
      margin,
      Math.min(
        item.top + item.height / 2 - tooltipRect.height / 2,
        viewportHeight - tooltipRect.height - margin,
      ),
    );
  } else if (position === "bottom") {
    top = item.top + item.height + margin;
    if (top + tooltipRect.height >= viewportHeight) {
      top = item.top - tooltipRect.height - margin;
    }
  } else {
    top = item.top - tooltipRect.height - margin;
    if (top < 0) {
      top = item.top + item.height + margin;
    }
  }

  Object.assign(tooltip.style, {
    top: `${top}px`,
    left: `${left}px`,
  });
};

/**
 * Split a tool label like "Перо — P" or "Выделение — V или 1" into its human
 * label and shortcut badge for cleaner platform-styled tooltip rendering.
 */
export const splitTooltipShortcut = (
  label: string,
): { text: string; shortcut: string | null } => {
  const sepIndex = label.lastIndexOf(" — ");
  if (sepIndex <= 0) {
    return { text: label, shortcut: null };
  }
  const text = label.slice(0, sepIndex).trim();
  const shortcut = label.slice(sepIndex + 3).trim();
  if (!text || !shortcut || shortcut.length > 16) {
    return { text: label, shortcut: null };
  }
  return { text, shortcut };
};

const renderTooltipContent = (tooltip: HTMLDivElement, label: string) => {
  const { text, shortcut } = splitTooltipShortcut(label);
  tooltip.textContent = "";
  const labelSpan = document.createElement("span");
  labelSpan.className = "excalidraw-tooltip__label";
  labelSpan.textContent = text;
  tooltip.appendChild(labelSpan);

  if (shortcut) {
    const kbd = document.createElement("kbd");
    kbd.className = "excalidraw-tooltip__kbd";
    kbd.textContent = shortcut;
    tooltip.appendChild(kbd);
  }
};

const resolveTooltipPosition = (item: HTMLDivElement): TooltipPosition => {
  if (item.closest(".compact-shape-actions:not(.mobile-shape-actions)")) {
    return "right";
  }
  const edgeHost = item.closest<HTMLElement>("[data-toolbar-edge]");
  const edge = edgeHost?.dataset.toolbarEdge;
  if (edge === "left") {
    return "right";
  }
  if (edge === "right") {
    return "left";
  }
  if (edge === "bottom") {
    return "top";
  }
  return "bottom";
};

const updateTooltip = (
  item: HTMLDivElement,
  tooltip: HTMLDivElement,
  label: string,
  long: boolean,
) => {
  tooltip.classList.add("excalidraw-tooltip--visible");
  tooltip.style.minWidth = "0";
  tooltip.style.maxWidth = long
    ? "min(50ch, calc(100vw - 20px))"
    : "min(28ch, calc(100vw - 20px))";

  renderTooltipContent(tooltip, label);

  const itemRect = item.getBoundingClientRect();
  updateTooltipPosition(tooltip, itemRect, resolveTooltipPosition(item));
};

type TooltipProps = {
  children: React.ReactNode;
  label: string;
  long?: boolean;
  style?: React.CSSProperties;
  disabled?: boolean;
};

const TOOLTIP_DELAY = 400;

export const Tooltip = ({
  children,
  label,
  long = false,
  style,
  disabled,
}: TooltipProps) => {
  const timerRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      clearTimeout(timerRef.current);
      getTooltipDiv().classList.remove("excalidraw-tooltip--visible");
    };
  }, []);

  if (disabled) {
    return null;
  }
  return (
    <div
      className="excalidraw-tooltip-wrapper"
      onPointerEnter={(event) => {
        const target = event.currentTarget as HTMLDivElement;
        clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          updateTooltip(target, getTooltipDiv(), label, long);
        }, TOOLTIP_DELAY);
      }}
      onPointerLeave={() => {
        clearTimeout(timerRef.current);
        getTooltipDiv().classList.remove("excalidraw-tooltip--visible");
      }}
      style={style}
    >
      {children}
    </div>
  );
};
