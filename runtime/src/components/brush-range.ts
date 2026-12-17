/**
 * The range a brushed chart selects, as x values of its data, and where its band sits.
 *
 * The code is pure, so tests need no browser. The chart brush draws the band.
 */

import { isRange, rangeInput, sameInput, toInputValue, unsetRange } from "../inputs.ts";
import type { InputState, RangeInput } from "../types.ts";
import type { BrushColors } from "./chart-theme.ts";
import { parseWallTime } from "./wall-time.ts";

/** The indices of the first and the last selected category. */
type IndexRange = readonly [first: number, last: number];

/** Get the whole x extent: the first and last x of the data, in data order. */
function extentRange(categories: readonly unknown[]): RangeInput {
  if (categories.length === 0) {
    return unsetRange;
  }
  return rangeInput(toInputValue(categories[0]), toInputValue(categories.at(-1)));
}

/** Round an index and keep it inside `count` categories. */
function clampIndex(index: number, count: number): number {
  return Math.min(Math.max(Math.round(index), 0), Math.max(count - 1, 0));
}

/** Order two category indices, rounded and clamped to `count` categories. */
function orderedIndices(count: number, from: number, to: number): IndexRange {
  const [first, last] = [clampIndex(from, count), clampIndex(to, count)];
  return [Math.min(first, last), Math.max(first, last)];
}

/** Get the x values between two category indices, in either order. */
function indexRange(
  categories: readonly unknown[],
  from: number,
  to: number,
): RangeInput {
  const [first, last] = orderedIndices(categories.length, from, to);
  return rangeInput(toInputValue(categories[first]), toInputValue(categories[last]));
}

/**
 * Find the first and the last category whose date is inside `start`..`end`.
 *
 * This is for a range set from elsewhere, such as a DateRange over other dates. The
 * data may be in any order. Undefined when an end is no date or no date is inside.
 */
function dateIndices(
  values: readonly unknown[],
  start: unknown,
  end: unknown,
): IndexRange | undefined {
  const from = parseWallTime(start);
  const to = parseWallTime(end);
  if (from === undefined || to === undefined) {
    return;
  }
  const inside = values.map((value) => {
    const time = parseWallTime(value);
    return time !== undefined && time >= from && time <= to;
  });
  const first = inside.indexOf(true);
  if (first === -1) {
    return;
  }
  return [first, inside.lastIndexOf(true)];
}

/**
 * Find where the range sits in the data.
 *
 * That is the x values that are its ends, else, for dates, the x values inside it.
 * Undefined when the range is unset or not in the data.
 */
function selectedIndices(
  categories: readonly unknown[],
  state: InputState | undefined,
): IndexRange | undefined {
  if (state === undefined || !isRange(state)) {
    return;
  }
  const values = categories.map(toInputValue);
  const first = values.findIndex((value) => Object.is(value, state.start));
  const last = values.findLastIndex((value) => Object.is(value, state.end));
  if (first === -1 || last < first) {
    return dateIndices(values, state.start, state.end);
  }
  return [first, last];
}

/**
 * Tell if a set range leaves out some of the data.
 *
 * The chart then shows the band and the chip. A range wider than the data, such as a
 * DateRange's All Time over finer dates than the chart's, is not narrowed.
 */
function isNarrowed(
  categories: readonly unknown[],
  state: InputState | undefined,
): boolean {
  if (state === undefined || !isRange(state) || sameInput(unsetRange, state)) {
    return false;
  }
  const indices = selectedIndices(categories, state);
  return indices === undefined || indices[0] > 0 || indices[1] < categories.length - 1;
}

/** Gets the pixel x of each category on the axis, in a laid-out chart. */
type PixelOf = (index: number) => number;

/**
 * Get the band and the plot it sits in, as pixel x.
 *
 * The band goes from the edge of the first selected category to the edge of the last.
 * On a bar chart each category is a band of its own; on a line or area chart the plot
 * ends at the first and last point.
 */
function bandPixels(
  indices: IndexRange,
  count: number,
  pixelOf: PixelOf,
  categoryBands: boolean,
): BandPixels {
  const start = pixelOf(0);
  const end = pixelOf(count - 1);
  const half = count > 1 ? (end - start) / (count - 1) / 2 : 0;
  const plot: Span = categoryBands ? [start - half, end + half] : [start, end];
  const band: Span = [
    Math.max(plot[0], pixelOf(indices[0]) - half),
    Math.min(plot[1], pixelOf(indices[1]) + half),
  ];
  return { band, plot };
}

/** A span between two pixel positions along one axis. */
type Span = readonly [from: number, to: number];

/** The x spans of the plot and of the band, in pixels. */
interface BandPixels {
  /** The x span of the whole plot. */
  readonly plot: Span;
  /** The x span of the selected band. */
  readonly band: Span;
}

/** A rectangle to draw over the plot, in pixels. */
interface BandRect {
  /** The left edge. */
  readonly x: number;
  /** The top edge. */
  readonly y: number;
  /** The width. */
  readonly width: number;
  /** The height. */
  readonly height: number;
  /** The fill color. */
  readonly fill: string;
  /** The edge color; no edge when absent. */
  readonly stroke?: string;
}

/** How far apart, in pixels, the search for a point inside the plot looks. */
const probeStep = 8;

/**
 * Find the top and bottom pixel y of the plot; `contains` tells if a pixel y is inside.
 *
 * ECharts gives no plot rect, but tells if any point is inside. The plot is one span
 * along y: probes from the middle find a point inside, and two binary searches find the
 * edges. Undefined when no probe lands inside.
 */
function plotSpan(contains: (y: number) => boolean, height: number): Span | undefined {
  const middle = Math.round(height / 2);
  const probes = Array.from({ length: Math.ceil(height / probeStep) }, (_, step) =>
    Math.round(middle + (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * probeStep),
  );
  const inside = probes.find((y) => y >= 0 && y <= height && contains(y));
  if (inside === undefined) {
    return;
  }
  /** Find the last y in `from`..`to` that is inside the plot, searching from `from`. */
  function edge(from: number, to: number): number {
    let [inner, outer] = [from, to];
    while (Math.abs(outer - inner) > 1) {
      const probe = Math.round((inner + outer) / 2);
      if (contains(probe)) {
        inner = probe;
      } else {
        outer = probe;
      }
    }
    return contains(outer) ? outer : inner;
  }
  return [edge(inside, 0), edge(inside, height)];
}

/** Make the rectangles: the band, edged in the accent, and a dim on each side of it. */
function bandRects(pixels: BandPixels, span: Span, colors: BrushColors): BandRect[] {
  const { band, plot } = pixels;
  const [top, bottom] = span;
  const height = bottom - top;
  const dims: Span[] = [
    [plot[0], band[0]],
    [band[1], plot[1]],
  ];
  return [
    ...dims
      .filter(([from, to]) => to > from)
      .map(([from, to]) => ({
        fill: colors.dim,
        height,
        width: to - from,
        x: from,
        y: top,
      })),
    {
      fill: colors.band,
      height,
      stroke: colors.edge,
      width: band[1] - band[0],
      x: band[0],
      y: top,
    },
  ];
}

export type { BandPixels, BandRect, IndexRange, PixelOf, Span };
export {
  bandPixels,
  bandRects,
  extentRange,
  indexRange,
  isNarrowed,
  orderedIndices,
  plotSpan,
  selectedIndices,
};
