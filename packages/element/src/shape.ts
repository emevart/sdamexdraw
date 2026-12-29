import { simplify } from "points-on-curve";
import { LaserPointer } from "@excalidraw/laser-pointer";

import {
  type GeometricShape,
  getClosedCurveShape,
  getCurveShape,
  getEllipseShape,
  getFreedrawShape,
  getPolygonShape,
} from "@excalidraw/utils/shape";

import {
  pointFrom,
  pointDistance,
  type LocalPoint,
  pointRotateRads,
} from "@excalidraw/math";
import {
  ROUGHNESS,
  THEME,
  isTransparent,
  assertNever,
  COLOR_PALETTE,
  LINE_POLYGON_POINT_MERGE_DISTANCE,
  applyDarkModeFilter,
} from "@excalidraw/common";

import { RoughGenerator } from "roughjs/bin/generator";

import type { GlobalPoint } from "@excalidraw/math";

import type { Mutable } from "@excalidraw/common/utility-types";

import type {
  AppState,
  EmbedsValidationStatus,
} from "@excalidraw/excalidraw/types";
import type {
  ElementShape,
  ElementShapes,
  SVGPathString,
} from "@excalidraw/excalidraw/scene/types";

import { elementWithCanvasCache } from "./renderElement";
import {
  clearFreedrawInkCache,
  deleteFreedrawInk,
  getFreedrawInkOutlinePoints,
  getFreedrawInkSvgPath,
} from "./freedrawInk";

import {
  canBecomePolygon,
  isElbowArrow,
  isEmbeddableElement,
  isIframeElement,
  isIframeLikeElement,
  isLinearElement,
} from "./typeChecks";
import { isEmbedLinkAllowed } from "./embeddable";
import { getCornerRadius, isPathALoop } from "./utils";
import { headingForPointIsHorizontal } from "./heading";

import { canChangeRoundness } from "./comparisons";
import {
  elementCenterPoint,
  getArrowheadPoints,
  getDiamondPoints,
  getElementAbsoluteCoords,
} from "./bounds";
import { shouldTestInside } from "./collision";

import type {
  ExcalidrawElement,
  ExcalidrawSelectionElement,
  ExcalidrawLinearElement,
  ExcalidrawFreeDrawElement,
  ElementsMap,
  ExcalidrawLineElement,
  ExcalidrawEllipseElement,
  Arrowhead,
} from "./types";

import type { Drawable, Options } from "roughjs/bin/core";
import type { Point as RoughPoint } from "roughjs/bin/geometry";
/**
 * Post-process a rough.js Drawable to remove intermediate `move` ops.
 *
 * rough.js linearPath() inserts a `move` op at the start of every segment
 * via _doubleLine(). These moveTo calls break canvas dash pattern
 * continuity. This strips all `move` ops except the very first one,
 * keeping the path continuous so setLineDash works uniformly.
 */
function _makePathContinuous(drawable: Drawable): Drawable {
  for (const set of drawable.sets) {
    if (set.type === "path") {
      let firstMoveFound = false;
      set.ops = set.ops.filter((op) => {
        if (op.op === "move") {
          if (!firstMoveFound) {
            firstMoveFound = true;
            return true; // keep first move
          }
          return false; // remove subsequent moves
        }
        return true; // keep all non-move ops
      });
    }
  }
  return drawable;
}

export class ShapeCache {
  private static rg = new RoughGenerator();
  private static cache = new WeakMap<
    ExcalidrawElement,
    { shape: ElementShape; theme: AppState["theme"] }
  >();

  /**
   * Retrieves shape from cache if available. Use this only if shape
   * is optional and you have a fallback in case it's not cached.
   */
  public static get = <T extends ExcalidrawElement>(
    element: T,
    theme: AppState["theme"] | null,
  ) => {
    const cached = ShapeCache.cache.get(element);
    if (cached && (theme === null || cached.theme === theme)) {
      return cached.shape as T["type"] extends keyof ElementShapes
        ? ElementShapes[T["type"]] | undefined
        : ElementShape | undefined;
    }
    return undefined;
  };

  public static delete = (element: ExcalidrawElement) => {
    ShapeCache.cache.delete(element);
    elementWithCanvasCache.delete(element);
    // sdamex #5706: the pen ink v2 caches live beside the shape
    deleteFreedrawInk(element);
    freedrawBackgroundCache.delete(element as ExcalidrawFreeDrawElement);
  };

  public static destroy = () => {
    ShapeCache.cache = new WeakMap();
    clearFreedrawInkCache();
    freedrawBackgroundCache = new WeakMap();
  };

  /**
   * Generates & caches shape for element if not already cached, otherwise
   * returns cached shape.
   */
  public static generateElementShape = <
    T extends Exclude<ExcalidrawElement, ExcalidrawSelectionElement>,
  >(
    element: T,
    renderConfig: {
      isExporting: boolean;
      canvasBackgroundColor: AppState["viewBackgroundColor"];
      embedsValidationStatus: EmbedsValidationStatus;
      theme: AppState["theme"];
    } | null,
  ) => {
    // when exporting, always regenerated to guarantee the latest shape
    const cachedShape = renderConfig?.isExporting
      ? undefined
      : ShapeCache.get(element, renderConfig ? renderConfig.theme : null);

    // `null` indicates no rc shape applicable for this element type,
    // but it's considered a valid cache value (= do not regenerate)
    if (cachedShape !== undefined) {
      return cachedShape;
    }

    elementWithCanvasCache.delete(element);

    const shape = _generateElementShape(
      element,
      ShapeCache.rg,
      renderConfig || {
        isExporting: false,
        canvasBackgroundColor: COLOR_PALETTE.white,
        embedsValidationStatus: null,
        theme: THEME.LIGHT,
      },
    ) as T["type"] extends keyof ElementShapes
      ? ElementShapes[T["type"]]
      : Drawable | null;

    if (!renderConfig?.isExporting) {
      ShapeCache.cache.set(element, {
        shape,
        theme: renderConfig?.theme || THEME.LIGHT,
      });
    }

    return shape;
  };
}

const getDashArrayDashed = (strokeWidth: number) => [8, 8 + strokeWidth];

const getDashArrayDotted = (strokeWidth: number) => [1.5, 6 + strokeWidth];

function adjustRoughness(element: ExcalidrawElement): number {
  const roughness = element.roughness;

  const maxSize = Math.max(element.width, element.height);
  const minSize = Math.min(element.width, element.height);

  // don't reduce roughness if
  if (
    // both sides relatively big
    (minSize >= 20 && maxSize >= 50) ||
    // is round & both sides above 15px
    (minSize >= 15 &&
      !!element.roundness &&
      canChangeRoundness(element.type)) ||
    // relatively long linear element
    (isLinearElement(element) && maxSize >= 50)
  ) {
    return roughness;
  }

  return Math.min(roughness / (maxSize < 10 ? 3 : 2), 2.5);
}

export const generateRoughOptions = (
  element: ExcalidrawElement,
  continuousPath = false,
  isDarkMode: boolean = false,
): Options => {
  const options: Options = {
    seed: element.seed,
    strokeLineDash:
      element.strokeStyle === "dashed"
        ? getDashArrayDashed(element.strokeWidth)
        : element.strokeStyle === "dotted"
        ? getDashArrayDotted(element.strokeWidth)
        : undefined,
    // for non-solid strokes, disable multiStroke because it tends to make
    // dashes/dots overlay each other
    disableMultiStroke: element.strokeStyle !== "solid",
    // for non-solid strokes, increase the width a bit to make it visually
    // similar to solid strokes, because we're also disabling multiStroke
    strokeWidth:
      element.strokeStyle !== "solid"
        ? element.strokeWidth + 0.5
        : element.strokeWidth,
    // when increasing strokeWidth, we must explicitly set fillWeight and
    // hachureGap because if not specified, roughjs uses strokeWidth to
    // calculate them (and we don't want the fills to be modified)
    fillWeight: element.strokeWidth / 2,
    hachureGap: element.strokeWidth * 4,
    roughness: adjustRoughness(element),
    stroke: applyDarkModeFilter(element.strokeColor, isDarkMode),
    preserveVertices:
      continuousPath || element.roughness < ROUGHNESS.cartoonist,
  };

  switch (element.type) {
    case "rectangle":
    case "iframe":
    case "embeddable":
    case "diamond":
    case "ellipse": {
      options.fillStyle = element.fillStyle;
      options.fill = isTransparent(element.backgroundColor)
        ? undefined
        : applyDarkModeFilter(element.backgroundColor, isDarkMode);
      if (element.type === "ellipse") {
        options.curveFitting = 1;
      }
      return options;
    }
    case "line":
    case "freedraw": {
      if (isPathALoop(element.points)) {
        options.fillStyle = element.fillStyle;
        options.fill =
          element.backgroundColor === "transparent"
            ? undefined
            : applyDarkModeFilter(element.backgroundColor, isDarkMode);
      }
      return options;
    }
    case "arrow":
      return options;
    default: {
      throw new Error(`Unimplemented type ${element.type}`);
    }
  }
};

const modifyIframeLikeForRoughOptions = (
  element: ExcalidrawElement,
  isExporting: boolean,
  embedsValidationStatus: EmbedsValidationStatus | null,
) => {
  if (
    isIframeLikeElement(element) &&
    (isExporting ||
      (isEmbeddableElement(element) &&
        !isEmbedLinkAllowed(element, embedsValidationStatus))) &&
    isTransparent(element.backgroundColor) &&
    isTransparent(element.strokeColor)
  ) {
    return {
      ...element,
      roughness: 0,
      backgroundColor: "#d3d3d3",
      fillStyle: "solid",
    } as const;
  } else if (isIframeElement(element)) {
    return {
      ...element,
      strokeColor: isTransparent(element.strokeColor)
        ? "#000000"
        : element.strokeColor,
      backgroundColor: isTransparent(element.backgroundColor)
        ? "#f4f4f6"
        : element.backgroundColor,
    };
  }
  return element;
};

const generateArrowheadCardinalityOne = (
  generator: RoughGenerator,
  arrowheadPoints: number[] | null,
  lineOptions: Options,
) => {
  if (arrowheadPoints === null) {
    return [];
  }

  const [, , x3, y3, x4, y4] = arrowheadPoints;

  return [generator.line(x3, y3, x4, y4, lineOptions)];
};

const generateArrowheadLinesToTip = (
  generator: RoughGenerator,
  arrowheadPoints: number[] | null,
  lineOptions: Options,
) => {
  if (arrowheadPoints === null) {
    return [];
  }

  const [x2, y2, x3, y3, x4, y4] = arrowheadPoints;

  return [
    generator.line(x3, y3, x2, y2, lineOptions),
    generator.line(x4, y4, x2, y2, lineOptions),
  ];
};

const getArrowheadLineOptions = (
  element: ExcalidrawLinearElement,
  options: Options,
) => {
  const lineOptions = { ...options };

  if (element.strokeStyle === "dotted") {
    // for dotted arrows caps, reduce gap to make it more legible
    const dash = getDashArrayDotted(element.strokeWidth - 1);
    lineOptions.strokeLineDash = [dash[0], dash[1] - 1];
  } else {
    // for solid/dashed, keep solid arrow cap
    delete lineOptions.strokeLineDash;
  }
  lineOptions.roughness = Math.min(1, lineOptions.roughness || 0);

  return lineOptions;
};

const generateArrowheadOutlineCircle = (
  generator: RoughGenerator,
  options: Options,
  strokeColor: string,
  arrowheadPoints: number[] | null,
  fill: string,
  diameterScale = 1,
) => {
  if (arrowheadPoints === null) {
    return [];
  }

  const [x, y, diameter] = arrowheadPoints;
  const circleOptions = {
    ...options,
    fill,
    fillStyle: "solid" as const,
    stroke: strokeColor,
    roughness: Math.min(0.5, options.roughness || 0),
  };

  delete circleOptions.strokeLineDash;

  return [generator.circle(x, y, diameter * diameterScale, circleOptions)];
};

const getArrowheadShapes = (
  element: ExcalidrawLinearElement,
  shape: Drawable[],
  position: "start" | "end",
  arrowhead: Arrowhead,
  generator: RoughGenerator,
  options: Options,
  canvasBackgroundColor: string,
  isDarkMode: boolean,
) => {
  if (arrowhead === null) {
    return [];
  }

  const strokeColor = applyDarkModeFilter(element.strokeColor, isDarkMode);
  const backgroundFillColor = applyDarkModeFilter(
    canvasBackgroundColor,
    isDarkMode,
  );
  const cardinalityOneOrManyOffset = -0.25;
  const cardinalityZeroCircleScale = 0.8;

  switch (arrowhead) {
    case "circle":
    case "circle_outline": {
      return generateArrowheadOutlineCircle(
        generator,
        options,
        strokeColor,
        getArrowheadPoints(element, shape, position, arrowhead),
        arrowhead === "circle_outline" ? backgroundFillColor : strokeColor,
      );
    }
    case "triangle":
    case "triangle_outline": {
      const arrowheadPoints = getArrowheadPoints(
        element,
        shape,
        position,
        arrowhead,
      );

      if (arrowheadPoints === null) {
        return [];
      }

      const [x, y, x2, y2, x3, y3] = arrowheadPoints;
      const triangleOptions = {
        ...options,
        fill:
          arrowhead === "triangle_outline" ? backgroundFillColor : strokeColor,
        fillStyle: "solid" as const,
        roughness: Math.min(1, options.roughness || 0),
      };

      // always use solid stroke for arrowhead
      delete triangleOptions.strokeLineDash;

      return [
        generator.polygon(
          [
            [x, y],
            [x2, y2],
            [x3, y3],
            [x, y],
          ],
          triangleOptions,
        ),
      ];
    }
    case "diamond":
    case "diamond_outline": {
      const arrowheadPoints = getArrowheadPoints(
        element,
        shape,
        position,
        arrowhead,
      );

      if (arrowheadPoints === null) {
        return [];
      }

      const [x, y, x2, y2, x3, y3, x4, y4] = arrowheadPoints;
      const diamondOptions = {
        ...options,
        fill:
          arrowhead === "diamond_outline" ? backgroundFillColor : strokeColor,
        fillStyle: "solid" as const,
        roughness: Math.min(1, options.roughness || 0),
      };

      // always use solid stroke for arrowhead
      delete diamondOptions.strokeLineDash;

      return [
        generator.polygon(
          [
            [x, y],
            [x2, y2],
            [x3, y3],
            [x4, y4],
            [x, y],
          ],
          diamondOptions,
        ),
      ];
    }
    case "cardinality_one":
      return generateArrowheadCardinalityOne(
        generator,
        getArrowheadPoints(element, shape, position, arrowhead),
        getArrowheadLineOptions(element, options),
      );
    case "cardinality_many":
      return generateArrowheadLinesToTip(
        generator,
        getArrowheadPoints(element, shape, position, arrowhead),
        getArrowheadLineOptions(element, options),
      );
    case "cardinality_one_or_many": {
      const lineOptions = getArrowheadLineOptions(element, options);

      return [
        ...generateArrowheadLinesToTip(
          generator,
          getArrowheadPoints(element, shape, position, "cardinality_many"),
          lineOptions,
        ),
        ...generateArrowheadCardinalityOne(
          generator,
          getArrowheadPoints(
            element,
            shape,
            position,
            "cardinality_one",
            cardinalityOneOrManyOffset,
          ),
          lineOptions,
        ),
      ];
    }
    case "cardinality_exactly_one": {
      const lineOptions = getArrowheadLineOptions(element, options);

      return [
        ...generateArrowheadCardinalityOne(
          generator,
          getArrowheadPoints(element, shape, position, "cardinality_one", -0.5),
          lineOptions,
        ),
        ...generateArrowheadCardinalityOne(
          generator,
          getArrowheadPoints(element, shape, position, "cardinality_one"),
          lineOptions,
        ),
      ];
    }
    case "cardinality_zero_or_one": {
      const lineOptions = getArrowheadLineOptions(element, options);

      return [
        ...generateArrowheadOutlineCircle(
          generator,
          options,
          strokeColor,
          getArrowheadPoints(element, shape, position, "circle_outline", 1.5),
          backgroundFillColor,
          cardinalityZeroCircleScale,
        ),
        ...generateArrowheadCardinalityOne(
          generator,
          getArrowheadPoints(element, shape, position, "cardinality_one", -0.5),
          lineOptions,
        ),
      ];
    }
    case "cardinality_zero_or_many": {
      const lineOptions = getArrowheadLineOptions(element, options);

      return [
        ...generateArrowheadLinesToTip(
          generator,
          getArrowheadPoints(element, shape, position, "cardinality_many"),
          lineOptions,
        ),
        ...generateArrowheadOutlineCircle(
          generator,
          options,
          strokeColor,
          getArrowheadPoints(element, shape, position, "circle_outline", 1.5),
          backgroundFillColor,
          cardinalityZeroCircleScale,
        ),
      ];
    }
    case "bar":
    case "arrow":
    default: {
      return generateArrowheadLinesToTip(
        generator,
        getArrowheadPoints(element, shape, position, arrowhead),
        getArrowheadLineOptions(element, options),
      );
    }
  }
};

export const generateLinearCollisionShape = (
  element: ExcalidrawLinearElement | ExcalidrawFreeDrawElement,
  elementsMap: ElementsMap,
): {
  op: string;
  data: number[];
}[] => {
  const generator = new RoughGenerator();
  const options: Options = {
    seed: element.seed,
    disableMultiStroke: true,
    disableMultiStrokeFill: true,
    roughness: 0,
    preserveVertices: true,
  };
  const center = elementCenterPoint(element, elementsMap);

  switch (element.type) {
    case "line":
    case "arrow": {
      // points array can be empty in the beginning, so it is important to add
      // initial position to it
      const points = element.points.length
        ? element.points
        : [pointFrom<LocalPoint>(0, 0)];

      if (isElbowArrow(element)) {
        return generator.path(generateElbowArrowShape(points, 16), options)
          .sets[0].ops;
      } else if (!element.roundness) {
        return points.map((point, idx) => {
          const p = pointRotateRads(
            pointFrom<GlobalPoint>(element.x + point[0], element.y + point[1]),
            center,
            element.angle,
          );

          return {
            op: idx === 0 ? "move" : "lineTo",
            data: pointFrom<LocalPoint>(p[0] - element.x, p[1] - element.y),
          };
        });
      }

      return generator
        .curve(points as unknown as RoughPoint[], options)
        .sets[0].ops.slice(0, element.points.length)
        .map((op, i) => {
          if (i === 0) {
            const p = pointRotateRads<GlobalPoint>(
              pointFrom<GlobalPoint>(
                element.x + op.data[0],
                element.y + op.data[1],
              ),
              center,
              element.angle,
            );

            return {
              op: "move",
              data: pointFrom<LocalPoint>(p[0] - element.x, p[1] - element.y),
            };
          }

          return {
            op: "bcurveTo",
            data: [
              pointRotateRads(
                pointFrom<GlobalPoint>(
                  element.x + op.data[0],
                  element.y + op.data[1],
                ),
                center,
                element.angle,
              ),
              pointRotateRads(
                pointFrom<GlobalPoint>(
                  element.x + op.data[2],
                  element.y + op.data[3],
                ),
                center,
                element.angle,
              ),
              pointRotateRads(
                pointFrom<GlobalPoint>(
                  element.x + op.data[4],
                  element.y + op.data[5],
                ),
                center,
                element.angle,
              ),
            ]
              .map((p) =>
                pointFrom<LocalPoint>(p[0] - element.x, p[1] - element.y),
              )
              .flat(),
          };
        });
    }
    case "freedraw": {
      if (element.points.length < 2) {
        return [];
      }

      const simplifiedPoints = simplify(
        element.points as Mutable<LocalPoint[]>,
        0.75,
      );

      return generator
        .curve(simplifiedPoints as [number, number][], options)
        .sets[0].ops.slice(0, element.points.length)
        .map((op, i) => {
          if (i === 0) {
            const p = pointRotateRads<GlobalPoint>(
              pointFrom<GlobalPoint>(
                element.x + op.data[0],
                element.y + op.data[1],
              ),
              center,
              element.angle,
            );

            return {
              op: "move",
              data: pointFrom<LocalPoint>(p[0] - element.x, p[1] - element.y),
            };
          }

          return {
            op: "bcurveTo",
            data: [
              pointRotateRads(
                pointFrom<GlobalPoint>(
                  element.x + op.data[0],
                  element.y + op.data[1],
                ),
                center,
                element.angle,
              ),
              pointRotateRads(
                pointFrom<GlobalPoint>(
                  element.x + op.data[2],
                  element.y + op.data[3],
                ),
                center,
                element.angle,
              ),
              pointRotateRads(
                pointFrom<GlobalPoint>(
                  element.x + op.data[4],
                  element.y + op.data[5],
                ),
                center,
                element.angle,
              ),
            ]
              .map((p) =>
                pointFrom<LocalPoint>(p[0] - element.x, p[1] - element.y),
              )
              .flat(),
          };
        });
    }
  }
};

/**
 * Generates the roughjs shape for given element.
 *
 * Low-level. Use `ShapeCache.generateElementShape` instead.
 *
 * @private
 */
const _generateElementShape = (
  element: Exclude<ExcalidrawElement, ExcalidrawSelectionElement>,
  generator: RoughGenerator,
  {
    isExporting,
    canvasBackgroundColor,
    embedsValidationStatus,
    theme,
  }: {
    isExporting: boolean;
    canvasBackgroundColor: string;
    embedsValidationStatus: EmbedsValidationStatus | null;
    theme?: AppState["theme"];
  },
): ElementShape => {
  const isDarkMode = theme === THEME.DARK;
  switch (element.type) {
    case "rectangle":
    case "iframe":
    case "embeddable": {
      let shape: ElementShapes[typeof element.type];
      // this is for rendering the stroke/bg of the embeddable, especially
      // when the src url is not set

      if (element.roundness) {
        const w = element.width;
        const h = element.height;
        const r = getCornerRadius(Math.min(w, h), element);
        shape = generator.path(
          `M ${r} 0 L ${w - r} 0 Q ${w} 0, ${w} ${r} L ${w} ${
            h - r
          } Q ${w} ${h}, ${w - r} ${h} L ${r} ${h} Q 0 ${h}, 0 ${
            h - r
          } L 0 ${r} Q 0 0, ${r} 0`,
          generateRoughOptions(
            modifyIframeLikeForRoughOptions(
              element,
              isExporting,
              embedsValidationStatus,
            ),
            true,
            isDarkMode,
          ),
        );
      } else {
        shape = generator.rectangle(
          0,
          0,
          element.width,
          element.height,
          generateRoughOptions(
            modifyIframeLikeForRoughOptions(
              element,
              isExporting,
              embedsValidationStatus,
            ),
            false,
            isDarkMode,
          ),
        );
      }
      return shape;
    }
    case "diamond": {
      let shape: ElementShapes[typeof element.type];

      const [topX, topY, rightX, rightY, bottomX, bottomY, leftX, leftY] =
        getDiamondPoints(element);
      if (element.roundness) {
        const verticalRadius = getCornerRadius(Math.abs(topX - leftX), element);

        const horizontalRadius = getCornerRadius(
          Math.abs(rightY - topY),
          element,
        );

        shape = generator.path(
          `M ${topX + verticalRadius} ${topY + horizontalRadius} L ${
            rightX - verticalRadius
          } ${rightY - horizontalRadius}
            C ${rightX} ${rightY}, ${rightX} ${rightY}, ${
            rightX - verticalRadius
          } ${rightY + horizontalRadius}
            L ${bottomX + verticalRadius} ${bottomY - horizontalRadius}
            C ${bottomX} ${bottomY}, ${bottomX} ${bottomY}, ${
            bottomX - verticalRadius
          } ${bottomY - horizontalRadius}
            L ${leftX + verticalRadius} ${leftY + horizontalRadius}
            C ${leftX} ${leftY}, ${leftX} ${leftY}, ${leftX + verticalRadius} ${
            leftY - horizontalRadius
          }
            L ${topX - verticalRadius} ${topY + horizontalRadius}
            C ${topX} ${topY}, ${topX} ${topY}, ${topX + verticalRadius} ${
            topY + horizontalRadius
          }`,
          generateRoughOptions(element, true, isDarkMode),
        );
      } else {
        shape = generator.polygon(
          [
            [topX, topY],
            [rightX, rightY],
            [bottomX, bottomY],
            [leftX, leftY],
          ],
          generateRoughOptions(element, false, isDarkMode),
        );
      }
      return shape;
    }
    case "ellipse": {
      const ellipseEl = element as ExcalidrawEllipseElement;
      let shape: ElementShapes[typeof element.type];

      if (
        ellipseEl.startAngle !== undefined &&
        ellipseEl.endAngle !== undefined
      ) {
        // Compute SVG path for the arc within element bbox.
        // The element bbox is the visible area; we reconstruct the full
        // ellipse center and radii from the arc angles.
        //
        // For a semicircle (π→2π): element height = ry, center at bottom.
        // For a front arc (0→π): element height = ry, center at top.
        // General: compute start/end points, derive SVG arc path.
        const sa = ellipseEl.startAngle;
        const ea = ellipseEl.endAngle;
        const sx = Math.cos(sa);
        const sy = Math.sin(sa);
        const ex = Math.cos(ea);
        const ey = Math.sin(ea);

        // The arc bbox was computed from endpoints + axis crossings.
        // We need to find rx, ry, and center relative to element.
        // Strategy: the arc spans from startAngle to endAngle on an ellipse.
        // Sample all points to find the full ellipse extents, then compute.
        const n = 64;
        let minPx = Infinity;
        let maxPx = -Infinity;
        let minPy = Infinity;
        let maxPy = -Infinity;
        for (let i = 0; i <= n; i++) {
          const t = sa + (ea - sa) * (i / n);
          const px = Math.cos(t);
          const py = Math.sin(t);
          minPx = Math.min(minPx, px);
          maxPx = Math.max(maxPx, px);
          minPy = Math.min(minPy, py);
          maxPy = Math.max(maxPy, py);
        }
        // Element width maps to (maxPx - minPx) * rx
        // Element height maps to (maxPy - minPy) * ry
        const rx = element.width / (maxPx - minPx);
        const ry = element.height / (maxPy - minPy);
        // Center in element coords
        const arcCx = -minPx * rx;
        const arcCy = -minPy * ry;

        // Start and end in element coords
        const startX = arcCx + rx * sx;
        const startY = arcCy + ry * sy;
        const endX = arcCx + rx * ex;
        const endY = arcCy + ry * ey;

        // SVG arc: large-arc-flag=0 for <180°, 1 for >=180°
        const angleDiff =
          (((ea - sa) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        const largeArc = angleDiff > Math.PI ? 1 : 0;
        // sweep-flag=1 for clockwise (positive angle direction in screen coords)
        const sweep = 1;

        // Close with chord (Z) for standalone arcs (2D semicircle).
        // 3D wireframe arcs are in groups — no chord needed.
        const isGrouped = element.groupIds && element.groupIds.length > 0;
        const close = !isGrouped ? " Z" : "";
        const pathStr = `M ${startX} ${startY} A ${rx} ${ry} 0 ${largeArc} ${sweep} ${endX} ${endY}${close}`;
        shape = generator.path(
          pathStr,
          generateRoughOptions(element, false, isDarkMode),
        );
      } else {
        shape = generator.ellipse(
          element.width / 2,
          element.height / 2,
          element.width,
          element.height,
          generateRoughOptions(element, false, isDarkMode),
        );
      }
      return shape;
    }
    case "line":
    case "arrow": {
      let shape: ElementShapes[typeof element.type];
      const options = generateRoughOptions(element, false, isDarkMode);

      // points array can be empty in the beginning, so it is important to add
      // initial position to it
      const points = element.points.length
        ? element.points
        : [pointFrom<LocalPoint>(0, 0)];

      if (isElbowArrow(element)) {
        // NOTE (mtolmacs): Temporary fix for extremely big arrow shapes
        if (
          !points.every(
            (point) => Math.abs(point[0]) <= 1e6 && Math.abs(point[1]) <= 1e6,
          )
        ) {
          console.error(
            `Elbow arrow with extreme point positions detected. Arrow not rendered.`,
            element.id,
            JSON.stringify(points),
          );
          shape = [];
        } else {
          shape = [
            generator.path(
              generateElbowArrowShape(points, 16),
              generateRoughOptions(element, true, isDarkMode),
            ),
          ];
        }
      } else if (!element.roundness) {
        // curve is always the first element
        // this simplifies finding the curve for an element
        if (options.fill) {
          shape = [
            generator.polygon(points as unknown as RoughPoint[], options),
          ];
        } else if (element.strokeStyle !== "solid" && element.roughness === 0) {
          // rough.js linearPath() inserts moveTo per segment, breaking
          // canvas dash pattern. Post-process to make path continuous.
          shape = [
            _makePathContinuous(
              generator.linearPath(points as unknown as RoughPoint[], options),
            ),
          ];
        } else {
          shape = [
            generator.linearPath(points as unknown as RoughPoint[], options),
          ];
        }
      } else {
        shape = [generator.curve(points as unknown as RoughPoint[], options)];
      }

      // add lines only in arrow
      if (element.type === "arrow") {
        const { startArrowhead = null, endArrowhead = "arrow" } = element;

        if (startArrowhead !== null) {
          const shapes = getArrowheadShapes(
            element,
            shape,
            "start",
            startArrowhead,
            generator,
            options,
            canvasBackgroundColor,
            isDarkMode,
          );
          shape.push(...shapes);
        }

        if (endArrowhead !== null) {
          if (endArrowhead === undefined) {
            // Hey, we have an old arrow here!
          }

          const shapes = getArrowheadShapes(
            element,
            shape,
            "end",
            endArrowhead,
            generator,
            options,
            canvasBackgroundColor,
            isDarkMode,
          );
          shape.push(...shapes);
        }
      }
      return shape;
    }
    case "freedraw": {
      // oredered in terms of z-index [background, stroke]
      const shapes: ElementShapes[typeof element.type] = [];

      // (1) background fill (rc shape), optional
      const background = generateFreedrawBackground(
        element,
        generator,
        isDarkMode,
      );
      if (background) {
        shapes.push(background);
      }

      // (2) stroke: filled ink outline, or the centerline to stroke with a
      // dash pattern (sdamex dashed pen)
      shapes.push(
        isDashedFreedraw(element)
          ? getFreeDrawCenterlineSvgPath(element)
          : getFreeDrawSvgPath(element),
      );

      return shapes;
    }
    case "frame":
    case "magicframe":
    case "text":
    case "image": {
      const shape: ElementShapes[typeof element.type] = null;
      // we return (and cache) `null` to make sure we don't regenerate
      // `element.canvas` on rerenders
      return shape;
    }
    default: {
      assertNever(
        element,
        `generateElementShape(): Unimplemented type ${(element as any)?.type}`,
      );
      return null;
    }
  }
};

const generateElbowArrowShape = (
  points: readonly LocalPoint[],
  radius: number,
) => {
  const subpoints = [] as [number, number][];
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1];
    const next = points[i + 1];
    const point = points[i];
    const prevIsHorizontal = headingForPointIsHorizontal(point, prev);
    const nextIsHorizontal = headingForPointIsHorizontal(next, point);
    const corner = Math.min(
      radius,
      pointDistance(points[i], next) / 2,
      pointDistance(points[i], prev) / 2,
    );

    if (prevIsHorizontal) {
      if (prev[0] < point[0]) {
        // LEFT
        subpoints.push([points[i][0] - corner, points[i][1]]);
      } else {
        // RIGHT
        subpoints.push([points[i][0] + corner, points[i][1]]);
      }
    } else if (prev[1] < point[1]) {
      // UP
      subpoints.push([points[i][0], points[i][1] - corner]);
    } else {
      subpoints.push([points[i][0], points[i][1] + corner]);
    }

    subpoints.push(points[i] as [number, number]);

    if (nextIsHorizontal) {
      if (next[0] < point[0]) {
        // LEFT
        subpoints.push([points[i][0] - corner, points[i][1]]);
      } else {
        // RIGHT
        subpoints.push([points[i][0] + corner, points[i][1]]);
      }
    } else if (next[1] < point[1]) {
      // UP
      subpoints.push([points[i][0], points[i][1] - corner]);
    } else {
      // DOWN
      subpoints.push([points[i][0], points[i][1] + corner]);
    }
  }

  const d = [`M ${points[0][0]} ${points[0][1]}`];
  for (let i = 0; i < subpoints.length; i += 3) {
    d.push(`L ${subpoints[i][0]} ${subpoints[i][1]}`);
    d.push(
      `Q ${subpoints[i + 1][0]} ${subpoints[i + 1][1]}, ${
        subpoints[i + 2][0]
      } ${subpoints[i + 2][1]}`,
    );
  }
  d.push(`L ${points[points.length - 1][0]} ${points[points.length - 1][1]}`);

  return d.join(" ");
};

/**
 * get the pure geometric shape of an excalidraw elementw
 * which is then used for hit detection
 */
export const getElementShape = <Point extends GlobalPoint | LocalPoint>(
  element: ExcalidrawElement,
  elementsMap: ElementsMap,
): GeometricShape<Point> => {
  switch (element.type) {
    case "rectangle":
    case "diamond":
    case "frame":
    case "magicframe":
    case "embeddable":
    case "image":
    case "iframe":
    case "text":
    case "selection":
      return getPolygonShape(element);
    case "arrow":
    case "line": {
      const roughShape = ShapeCache.generateElementShape(element, null)[0];
      const [, , , , cx, cy] = getElementAbsoluteCoords(element, elementsMap);

      return shouldTestInside(element)
        ? getClosedCurveShape<Point>(
            element,
            roughShape,
            pointFrom<Point>(element.x, element.y),
            element.angle,
            pointFrom(cx, cy),
          )
        : getCurveShape<Point>(
            roughShape,
            pointFrom<Point>(element.x, element.y),
            element.angle,
            pointFrom(cx, cy),
          );
    }

    case "ellipse":
      return getEllipseShape(element);

    case "freedraw": {
      const [, , , , cx, cy] = getElementAbsoluteCoords(element, elementsMap);
      return getFreedrawShape(
        element,
        pointFrom(cx, cy),
        shouldTestInside(element),
      );
    }
  }
};

export const toggleLinePolygonState = (
  element: ExcalidrawLineElement,
  nextPolygonState: boolean,
): {
  polygon: ExcalidrawLineElement["polygon"];
  points: ExcalidrawLineElement["points"];
} | null => {
  const updatedPoints = [...element.points];

  if (nextPolygonState) {
    if (!canBecomePolygon(element.points)) {
      return null;
    }

    const firstPoint = updatedPoints[0];
    const lastPoint = updatedPoints[updatedPoints.length - 1];

    const distance = Math.hypot(
      firstPoint[0] - lastPoint[0],
      firstPoint[1] - lastPoint[1],
    );

    if (
      distance > LINE_POLYGON_POINT_MERGE_DISTANCE ||
      updatedPoints.length < 4
    ) {
      updatedPoints.push(pointFrom(firstPoint[0], firstPoint[1]));
    } else {
      updatedPoints[updatedPoints.length - 1] = pointFrom(
        firstPoint[0],
        firstPoint[1],
      );
    }
  }

  // TODO: satisfies ElementUpdate<ExcalidrawLineElement>
  const ret = {
    polygon: nextPolygonState,
    points: updatedPoints,
  };

  return ret;
};

// -----------------------------------------------------------------------------
//                         freedraw shape helper
// -----------------------------------------------------------------------------

// NOTE not cached (-> for SVG export)
const getFreeDrawSvgPath = (element: ExcalidrawFreeDrawElement) => {
  if (freedrawPenInk === "v2") {
    // sdamex #5706: built from the cached v2 ink, without a regex
    return getFreedrawInkSvgPath(element) as SVGPathString;
  }
  return getSvgPathFromStroke(
    getFreedrawOutlinePointsLegacy(element),
  ) as SVGPathString;
};

/** Rough fill of a closed pen stroke (a loop), or null. */
const generateFreedrawBackground = (
  element: ExcalidrawFreeDrawElement,
  generator: RoughGenerator,
  isDarkMode: boolean,
): Drawable | null => {
  if (!isPathALoop(element.points)) {
    return null;
  }
  // generate rough polygon to fill freedraw shape
  const simplifiedPoints = simplify(
    element.points as Mutable<LocalPoint[]>,
    0.75,
  );
  return generator.curve(simplifiedPoints as [number, number][], {
    ...generateRoughOptions(element, false, isDarkMode),
    stroke: "none",
  });
};

let freedrawBackgroundCache = new WeakMap<
  ExcalidrawFreeDrawElement,
  {
    points: ExcalidrawFreeDrawElement["points"];
    theme: AppState["theme"];
    shape: Drawable | null;
  }
>();

/**
 * sdamex #5706: the rough fill of a pen stroke for the canvas in pen ink v2,
 * which draws the ink from a Path2D and so does not need the SVG string of
 * `ShapeCache.generateElementShape`. Cached like ShapeCache: by element,
 * dropped with it.
 */
export const getFreedrawBackgroundShape = (
  element: ExcalidrawFreeDrawElement,
  theme: AppState["theme"],
): Drawable | null => {
  const cached = freedrawBackgroundCache.get(element);
  if (cached && cached.points === element.points && cached.theme === theme) {
    return cached.shape;
  }
  const shape = generateFreedrawBackground(
    element,
    new RoughGenerator(),
    theme === THEME.DARK,
  );
  freedrawBackgroundCache.set(element, {
    points: element.points,
    theme,
    shape,
  });
  return shape;
};

/**
 * Max radius of the rendered freedraw ink around the raw centerline points
 * (LaserPointer cap/body radius at full pressure). Bounds and hit areas must
 * be padded by this value to cover the actual ink — the raw points describe
 * only the centerline.
 */
export const getFreedrawStrokeRadius = (
  element: ExcalidrawFreeDrawElement,
): number => {
  return (element.strokeWidth * 4.25) / 2;
};

// -----------------------------------------------------------------------------
// sdamex: dashed and dotted pen
// -----------------------------------------------------------------------------
//
// The solid ink is a filled outline whose width follows the pen pressure; a
// dash pattern cannot follow a filled outline. A dashed or dotted stroke is
// drawn instead as its centerline, stroked with an even width: the width of
// the solid mouse ink, so switching the style keeps the weight of a mouse
// stroke and roughly of an average pen stroke (#5706).

/**
 * Width factor of the ink of a stroke without pressure (the mouse), and of
 * pressure 0.5 before #5706.
 */
const MEDIUM_PRESSURE_WIDTH = 1 - 0.6 * (1 - Math.sin(Math.PI / 4));

export const isDashedFreedraw = (element: ExcalidrawElement) =>
  element.type === "freedraw" &&
  (element.strokeStyle === "dashed" || element.strokeStyle === "dotted");

/** Even line width of a dashed or dotted pen stroke. */
export const getFreedrawDashWidth = (element: ExcalidrawFreeDrawElement) =>
  getFreedrawStrokeRadius(element) * 2 * MEDIUM_PRESSURE_WIDTH;

/**
 * Dash pattern of a dashed or dotted pen stroke, scaled by its width. Round
 * caps add half a width at each end of a dash, so a dotted stroke is made of
 * near-zero dashes: each becomes a round dot of the stroke width.
 */
export const getFreedrawDashArray = (
  element: ExcalidrawFreeDrawElement,
): number[] => {
  const width = getFreedrawDashWidth(element);
  return element.strokeStyle === "dotted"
    ? [width * 0.01, width * 2.5]
    : [width * 3, width * 3];
};

/**
 * A stroke whose points all stay this close to its first point (scene units)
 * is a tap: a click moves the pointerup point by 0.0001 (App), which rounds to
 * a zero-length path that round caps do not paint.
 */
const FREEDRAW_TAP_EXTENT = 0.5;

/** Two decimals without exponent notation (TO_FIXED_PRECISION cuts "e-16"). */
const round2 = (value: number) => Math.round(value * 100) / 100 + 0;

// NOTE not cached (-> for SVG export)
export const getFreeDrawCenterlineSvgPath = (
  element: ExcalidrawFreeDrawElement,
): SVGPathString => {
  if (!element.points.length) {
    return "" as SVGPathString;
  }
  const [x0, y0] = element.points[0];
  const isTap = element.points.every(
    ([x, y]) =>
      Math.abs(x - x0) < FREEDRAW_TAP_EXTENT &&
      Math.abs(y - y0) < FREEDRAW_TAP_EXTENT,
  );
  if (isTap) {
    // a tiny segment, so the round cap draws a dot
    return `M ${round2(x0)} ${round2(y0)} L ${round2(x0) + 0.01} ${round2(
      y0,
    )}` as SVGPathString;
  }
  // a closed stroke (a circle, the letter "o") keeps both ends equal: that is
  // a loop, not a tap
  const points =
    element.points.length > 2
      ? (simplify(element.points as Mutable<LocalPoint[]>, 0.5) as LocalPoint[])
      : element.points;
  const last = points[points.length - 1];
  // quadratic segments through the midpoints: smooth, and still passes
  // through both ends of the stroke
  const d = [`M ${round2(x0)} ${round2(y0)}`];
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d.push(
      `Q ${round2(x)} ${round2(y)} ${round2((x + nx) / 2)} ${round2(
        (y + ny) / 2,
      )}`,
    );
  }
  d.push(`L ${round2(last[0])} ${round2(last[1])}`);
  return d.join(" ") as SVGPathString;
};

// -----------------------------------------------------------------------------
// sdamex #5706: two pen ink algorithms
// -----------------------------------------------------------------------------
//
// "legacy" is the ink of 0.30.9, unchanged. "v2" (freedrawInk.ts) is the
// centerline of 0.30.10 without replayed blocks, with its own outline, and
// with the finished part of a stroke being drawn reused between frames. The
// recorded points, pressures and `simulatePressure` are the same in both.
//
// The choice is a module setting, not a prop of App: ShapeCache and the
// export (`exportToSvg`, `exportToCanvas`) run without an App instance. App
// sets it from its `penInk` prop on mount and when the prop changes (the host
// flag arrives asynchronously) and then drops the cached shapes and canvases.

export type FreedrawPenInk = "legacy" | "v2";

let freedrawPenInk: FreedrawPenInk = "legacy";

export const getFreedrawPenInk = (): FreedrawPenInk => freedrawPenInk;

/**
 * Sets the pen ink algorithm for every editor and export on the page.
 * Returns whether it changed; the caller then drops the cached shapes
 * (`ShapeCache.destroy()`) and element canvases. Element canvases also record
 * the ink they were drawn with and are regenerated on a change.
 */
export const setFreedrawPenInk = (ink: FreedrawPenInk | undefined): boolean => {
  const next: FreedrawPenInk = ink === "v2" ? "v2" : "legacy";
  if (next === freedrawPenInk) {
    return false;
  }
  freedrawPenInk = next;
  ShapeCache.destroy();
  return true;
};

/** Ink outline of a stroke as [x, y] pairs, in element coordinates. */
export const getFreedrawOutlinePoints = (
  element: ExcalidrawFreeDrawElement,
): [number, number][] =>
  freedrawPenInk === "v2"
    ? getFreedrawInkOutlinePoints(element)
    : getFreedrawOutlinePointsLegacy(element);

// 0.30.9, unchanged
const getFreedrawOutlinePointsLegacy = (element: ExcalidrawFreeDrawElement) => {
  if (!element.points.length) {
    return [] as [number, number][];
  }

  // perfect-freehand used size as diameter; LaserPointer uses it as radius
  const size = getFreedrawStrokeRadius(element);
  // sdamex: shared with the tail pressure mirror below
  const STREAMLINE = 0.45;

  const lp = new LaserPointer({
    size,
    streamline: STREAMLINE,
    simplify: 0,
    sizeMapping: (details) => {
      const { pressure } = details;
      // Pressure-based width (same easing as original perfect-freehand config)
      const p = element.simulatePressure ? 0.5 : pressure;
      const eased = Math.sin((p * Math.PI) / 2); // easeOutSine
      // Apply thinning: map pressure to width range [1-thinning, 1]
      const thinning = 0.6;
      const width = 1 - thinning * (1 - eased);
      // Ensure minimum size so LaserPointer generates a proper start cap
      // (LaserPointer uses a single point when size < 1, causing a spike)
      return Math.max(width, 1.1 / size);
    },
  });

  // Soft-start: blend first few pressure values toward 0.5 (medium width)
  // to avoid "dry pen" artifacts from irregular initial stylus pressure
  // on iPad (Apple Pencil reports very low pressure on first contact).
  const SOFT_START_POINTS = 5;

  // sdamex: the last distinct point goes in unsmoothed so the ink ends at the
  // pointerup position. With streamline 0.45 and sparse samples (fast strokes)
  // the smoothed tail stopped up to ~30% short of the real end while bounds
  // and handles use the raw points (#3043). Only the tail position is raw: its
  // pressure is smoothed like every other point (a pen reports pointerup with
  // pressure 0), and the point count must stay the same (see
  // packages/excalidraw/AGENTS.md gotchas).
  let tailIndex = element.points.length - 1;
  while (
    tailIndex > 0 &&
    element.points[tailIndex][0] === element.points[tailIndex - 1][0] &&
    element.points[tailIndex][1] === element.points[tailIndex - 1][1]
  ) {
    tailIndex--;
  }

  // mirror of the pressure LaserPointer smooths with STREAMLINE; the library
  // skips a point that repeats the previous one, and so does the mirror
  let smoothedPressure = 0.5;
  for (let i = 0; i < element.points.length; i++) {
    const [x, y] = element.points[i];
    let pressure = element.simulatePressure ? 0.5 : element.pressures[i] ?? 0.5;
    if (!element.simulatePressure && i < SOFT_START_POINTS) {
      const blend = i / SOFT_START_POINTS; // 0→1 over first 5 points
      pressure = 0.5 * (1 - blend) + pressure * blend;
    }
    if (i === 0) {
      smoothedPressure = pressure;
    } else if (
      x !== element.points[i - 1][0] ||
      y !== element.points[i - 1][1]
    ) {
      smoothedPressure += (pressure - smoothedPressure) * (1 - STREAMLINE);
    }
    if (i === tailIndex) {
      lp.options.streamline = 0;
      pressure = smoothedPressure;
    }
    lp.addPoint([x, y, pressure] as [number, number, number]);
  }
  lp.close();

  // LaserPointer returns [x, y, r][] — map to [x, y][] for SVG path
  return lp.getStrokeOutline().map(([x, y]) => [x, y] as [number, number]);
};

const med = (A: number[], B: number[]) => {
  return [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
};

// Trim SVG path data so number are each two decimal points. This
// improves SVG exports, and prevents rendering errors on points
// with long decimals.
const TO_FIXED_PRECISION = /(\s?[A-Z]?,?-?[0-9]*\.[0-9]{0,2})(([0-9]|e|-)*)/g;

const getSvgPathFromStroke = (points: number[][]): string => {
  if (!points.length) {
    return "";
  }

  const max = points.length - 1;

  return points
    .reduce(
      (acc, point, i, arr) => {
        if (i === max) {
          acc.push(point, med(point, arr[0]), "L", arr[0], "Z");
        } else {
          acc.push(point, med(point, arr[i + 1]));
        }
        return acc;
      },
      ["M", points[0], "Q"],
    )
    .join(" ")
    .replace(TO_FIXED_PRECISION, "$1");
};

// -----------------------------------------------------------------------------
