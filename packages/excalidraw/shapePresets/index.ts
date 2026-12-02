import { pointFrom, pointDistance } from "@excalidraw/math";
import { getCommonBounds } from "@excalidraw/element/bounds";
import {
  isFrameLikeElement,
  isLineElement,
} from "@excalidraw/element/typeChecks";
import { LinearElementEditor } from "@excalidraw/element/linearElementEditor";
import {
  getOmitSidesForEditorInterface,
  getTransformHandlesFromCoords,
} from "@excalidraw/element/transformHandles";

import type { EditorInterface } from "@excalidraw/common";
import type { GlobalPoint, Radians } from "@excalidraw/math";
import type { TransformHandles } from "@excalidraw/element/transformHandles";
import type {
  ExcalidrawElement,
  ExcalidrawLinearElement,
  ElementsMap,
  PointerType,
} from "@excalidraw/element/types";

import type { AppState } from "../types";

export {
  isPolyPresetType,
  POLY_PRESET_TYPES,
} from "@excalidraw/element/polyPresets";

export const SOLID_PRESET_TYPES = new Set([
  "prism",
  "pyramid",
  "tetrahedron",
  "cylinder",
  "sphere",
  "cone",
  "triangularPrism",
  "bipyramid",
  "truncatedPyramid",
  "truncatedCone",
  "obliqueRectPrism",
  "obliqueTriPrism",
]);

export const isSolidPresetType = (type: string): boolean =>
  SOLID_PRESET_TYPES.has(type);

export const shouldShowLinearElementPoints = (
  element: ExcalidrawElement | undefined,
  isEditing = false,
) => !!element && (isEditing || !isLineElement(element) || !element.polygon);

// ─── Wireframe group utilities ─────────────────────────────────────

export interface WireframeVertex {
  vertexId: string;
  globalPoint: GlobalPoint;
  elementId: string;
  pointIndex: number;
}

/** Check if all elements sharing a groupId are wireframe lines (have sharedVertices) */
export const isWireframeGroup = (
  groupId: string,
  allElements: readonly ExcalidrawElement[],
): boolean => {
  const members = allElements.filter((el) => el.groupIds?.includes(groupId));
  if (members.length === 0) {
    return false;
  }
  // At least some line elements must have sharedVertices
  return members.some((el) => isLineElement(el) && (el as any).sharedVertices);
};

/** Collect unique vertices from all wireframe elements in a group */
export const getWireframeVertices = (
  groupId: string,
  allElements: readonly ExcalidrawElement[],
  elementsMap: ElementsMap,
): Map<string, WireframeVertex> => {
  const vertices = new Map<string, WireframeVertex>();
  for (const el of allElements) {
    if (
      !el.groupIds?.includes(groupId) ||
      !isLineElement(el) ||
      !(el as any).sharedVertices
    ) {
      continue;
    }
    const linEl = el as ExcalidrawLinearElement;
    const sv = (el as any).sharedVertices as Record<number, string>;
    const globalPts = LinearElementEditor.getPointsGlobalCoordinates(
      linEl,
      elementsMap,
    );
    for (const [idxStr, vertexId] of Object.entries(sv)) {
      const idx = LinearElementEditor.resolveVertexIndex(
        Number(idxStr),
        sv,
        globalPts.length,
      );
      if (idx < globalPts.length) {
        const existing = vertices.get(vertexId);
        // Prefer non-zero pointIndex to avoid point-0 normalization issues
        if (!existing || (existing.pointIndex === 0 && idx !== 0)) {
          vertices.set(vertexId, {
            vertexId,
            globalPoint: globalPts[idx],
            elementId: el.id,
            pointIndex: idx,
          });
        }
      }
    }
  }
  return vertices;
};

const intersectsTransformHandle = (
  handles: TransformHandles,
  x: number,
  y: number,
  radius: number,
) =>
  Object.values(handles).some((handle) => {
    if (!handle) {
      return false;
    }
    const [left, top, width, height] = handle;
    const dx = Math.max(left - x, x - left - width, 0);
    const dy = Math.max(top - y, y - top - height, 0);
    return dx ** 2 + dy ** 2 <= radius ** 2;
  });

export const getWireframeVertexRadii = (zoom: AppState["zoom"]) => {
  const radius = LinearElementEditor.POINT_HANDLE_SIZE / 2 / zoom.value;
  return { radius, hoverRadius: radius * 1.4 };
};

export const getVisibleWireframeVertices = (
  groupId: string,
  elements: readonly ExcalidrawElement[],
  elementsMap: ElementsMap,
  zoom: AppState["zoom"],
  transformHandles: TransformHandles,
) => {
  // Reserve room for the enlarged hover marker and the two handle outlines.
  const clearance =
    getWireframeVertexRadii(zoom).hoverRadius + 1.5 / zoom.value;
  return Array.from(
    getWireframeVertices(groupId, elements, elementsMap).values(),
  ).filter(
    ({ globalPoint: [x, y] }) =>
      !intersectsTransformHandle(transformHandles, x, y, clearance),
  );
};

export const getWireframeVertexAtPosition = (
  groupId: string,
  selectedElements: readonly ExcalidrawElement[],
  elementsMap: ElementsMap,
  sceneX: number,
  sceneY: number,
  zoom: AppState["zoom"],
  pointerType: PointerType,
  editorInterface: EditorInterface,
): WireframeVertex | null => {
  if (
    selectedElements.length < 2 ||
    selectedElements.some((element) => element.locked) ||
    !isWireframeGroup(groupId, selectedElements)
  ) {
    return null;
  }

  const [x1, y1, x2, y2] = getCommonBounds(selectedElements, elementsMap);
  const handlesFor = (type: PointerType) =>
    getTransformHandlesFromCoords(
      [x1, y1, x2, y2, (x1 + x2) / 2, (y1 + y2) / 2],
      0 as Radians,
      zoom,
      type,
      {
        ...getOmitSidesForEditorInterface(editorInterface),
        rotation: selectedElements.some(isFrameLikeElement),
      },
    );

  // Pen and touch can hit outside the drawn transform handle.
  if (intersectsTransformHandle(handlesFor(pointerType), sceneX, sceneY, 0)) {
    return null;
  }

  const vertices = getVisibleWireframeVertices(
    groupId,
    selectedElements,
    elementsMap,
    zoom,
    handlesFor("mouse"),
  );
  // Use vertex handle visual radius + small padding as threshold
  const handleRadius = LinearElementEditor.POINT_HANDLE_SIZE / 2;
  const threshold = (handleRadius + 2) / zoom.value;

  let closest: WireframeVertex | null = null;
  let closestDist = Infinity;

  for (const vertex of vertices) {
    const dist = pointDistance(
      pointFrom<GlobalPoint>(sceneX, sceneY),
      vertex.globalPoint,
    );
    if (dist < threshold && dist < closestDist) {
      closest = vertex;
      closestDist = dist;
    }
  }
  return closest;
};
