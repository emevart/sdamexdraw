import React from "react";

import { t } from "../i18n";

import { useExcalidrawContainer } from "./App";

import type { ToolbarEdge } from "../types";

export const Section: React.FC<{
  heading: "canvasActions" | "selectedShapeActions" | "shapes";
  children?: React.ReactNode | ((heading: React.ReactNode) => React.ReactNode);
  className?: string;
  style?: React.CSSProperties;
  sectionRef?: React.Ref<HTMLElement>;
  "data-toolbar-edge"?: ToolbarEdge;
  "data-fork-toolbar-v2"?: "true";
}> = ({ heading, children, sectionRef, ...props }) => {
  const { id } = useExcalidrawContainer();
  const header = (
    <h2 className="visually-hidden" id={`${id}-${heading}-title`}>
      {t(`headings.${heading}`)}
    </h2>
  );
  return (
    <section
      ref={sectionRef}
      {...props}
      aria-labelledby={`${id}-${heading}-title`}
    >
      {typeof children === "function" ? (
        children(header)
      ) : (
        <>
          {header}
          {children}
        </>
      )}
    </section>
  );
};
