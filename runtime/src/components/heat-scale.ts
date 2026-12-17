/**
 * The color scale of a heat map: from a faint tint of the first chart color at
 * the low end to the full color at the high end.
 */

import type { VisualMapComponentOption } from "echarts";
import { type ChartTheme, withAlpha } from "./chart-theme.ts";

/** The value range that the colors span. */
interface HeatScale {
  /** The value that gets the faintest color. */
  readonly min: number;
  /** The value that gets the full color. */
  readonly max: number;
}

const lowAlpha = 0.08;
/** The share of the scale past which a cell is dark enough for light text. */
const lightTextFrom = 0.55;
const fallbackColor = "rgb(128, 128, 128)";

/**
 * Make the scale from the given bounds, or from the values.
 *
 * A given bound wins over the values. With no values, the scale is 0 to 1.
 */
function heatScale(
  values: readonly number[],
  min: number | undefined,
  max: number | undefined,
): HeatScale {
  return {
    max: max ?? (values.length === 0 ? 1 : Math.max(...values)),
    min: min ?? (values.length === 0 ? 0 : Math.min(...values)),
  };
}

/**
 * Find where a value sits on the scale, from 0 to 1.
 *
 * A scale with no span puts each value at 1.
 */
function scaleShare(scale: HeatScale, value: number): number {
  const span = scale.max - scale.min;
  if (span === 0) {
    return 1;
  }
  return Math.min(1, Math.max(0, (value - scale.min) / span));
}

/** Make the hidden ECharts color map that paints the cells. */
function heatVisualMap(theme: ChartTheme, scale: HeatScale): VisualMapComponentOption {
  const color = theme.palette[0] ?? fallbackColor;
  return {
    inRange: { color: [withAlpha(color, lowAlpha), color] },
    max: scale.max,
    min: scale.min,
    show: false,
    type: "continuous",
  };
}

/**
 * Pick the text color of a cell: light on the dark end of the scale, the theme text
 * color elsewhere.
 */
function cellTextColor(theme: ChartTheme, scale: HeatScale, value: number): string {
  return scaleShare(scale, value) >= lightTextFrom ? theme.surface : theme.text;
}

export type { HeatScale };
export { cellTextColor, heatScale, heatVisualMap, scaleShare };
