import { MAX_CUSTOM_COLORS_USED_IN_CANVAS } from "@excalidraw/common";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import type { ColorPickerColor, ColorPaletteCustom } from "@excalidraw/common";

import { atom } from "../../editor-jotai";

export const getColorNameAndShadeFromColor = ({
  palette,
  color,
}: {
  palette: ColorPaletteCustom;
  color: string | null;
}): {
  colorName: ColorPickerColor;
  shade: number | null;
} | null => {
  if (!color) {
    return null;
  }
  for (const [colorName, colorVal] of Object.entries(palette)) {
    if (Array.isArray(colorVal)) {
      const shade = colorVal.indexOf(color);
      if (shade > -1) {
        return { colorName: colorName as ColorPickerColor, shade };
      }
    } else if (colorVal === color) {
      return { colorName: colorName as ColorPickerColor, shade: null };
    }
  }
  return null;
};

export const colorPickerHotkeyBindings = [
  ["q", "w", "e", "r", "t"],
  ["a", "s", "d", "f", "g"],
  ["z", "x", "c", "v", "b"],
].flat();

export const isCustomColor = ({
  color,
  palette,
}: {
  color: string;
  palette: ColorPaletteCustom;
}) => {
  const paletteValues = Object.values(palette).flat();
  return !paletteValues.includes(color);
};

/**
 * Пользовательские цвета в порядке давности использования на холсте
 * (founder 10.12.2026: «часто используемые» = последние, не частотные):
 * ключ сортировки — индекс последнего элемента с этим цветом (позже =
 * недавнее), при равенстве — частотность. Раньше сортировалось по частоте.
 */
export const getRecentCustomColors = (
  elements: readonly ExcalidrawElement[],
  type: "elementBackground" | "elementStroke",
  palette: ColorPaletteCustom,
) => {
  const elementColorTypeMap = {
    elementBackground: "backgroundColor",
    elementStroke: "strokeColor",
  } as const;
  const key = elementColorTypeMap[type];

  const stats = new Map<string, { count: number; lastIndex: number }>();
  elements.forEach((element, index) => {
    if (element.isDeleted) {
      return;
    }
    const color = element[key];
    if (!isCustomColor({ color, palette })) {
      return;
    }
    const entry = stats.get(color);
    if (entry) {
      entry.count += 1;
      entry.lastIndex = index;
    } else {
      stats.set(color, { count: 1, lastIndex: index });
    }
  });

  return [...stats.entries()]
    .sort((a, b) => b[1].lastIndex - a[1].lastIndex || b[1].count - a[1].count)
    .map(([color]) => color)
    .slice(0, MAX_CUSTOM_COLORS_USED_IN_CANVAS);
};

export type ActiveColorPickerSectionAtomType =
  | "custom"
  | "baseColors"
  | "shades"
  | "hex"
  | null;
export const activeColorPickerSectionAtom =
  atom<ActiveColorPickerSectionAtomType>(null);

export type ColorPickerType =
  | "canvasBackground"
  | "elementBackground"
  | "elementStroke";
