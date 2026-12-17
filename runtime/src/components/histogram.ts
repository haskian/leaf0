/**
 * Histogram: how the numbers of one column spread, as counts in bins of equal
 * width. Evidence takes no bin count; the bins follow Sturges' rule on round steps.
 */

import type { EChartsOption } from "echarts";
import { formatter } from "../fmt.ts";
import type { Row } from "../types.ts";
import { type Attrs, rowsAttr, withDefaults } from "./attrs.ts";
import { toNumber } from "./chart-data.ts";
import {
  columnAttr,
  type Figure,
  figureChart,
  figureFrame,
  fmtAttr,
} from "./chart-figure.ts";
import { plotGrid, plotHeight, valueFormats } from "./chart-option.ts";
import { itemTooltip } from "./chart-tooltip.ts";
import { columnTitle } from "./titles.ts";

/** The tag name, for error messages and defaults. */
const component = "Histogram";

/** One bin: a range of values and how many values fall in it. */
interface Bin {
  /** The lowest value of the bin, included. */
  readonly start: number;
  /**
   * The top of the bin, excluded, except in the last bin, which holds the largest
   * value.
   */
  readonly end: number;
  /** How many values fall in the bin. */
  readonly count: number;
}

/** The round step sizes: 1, 2 or 5 times a power of ten. */
const roundSteps = [1, 2, 5, 10] as const;
/** The base of the powers of ten. */
const decimalBase = 10;
/** The small gap between bars, so they almost touch, as the bins do. */
const binGap = "4%";
/** The radius of the top corners of a bar, in pixels. */
const binRadius = 3;

/** Round a step size up to the next round step. */
function roundStep(rough: number): number {
  const power = decimalBase ** Math.floor(Math.log10(rough));
  const step = roundSteps.find((multiple) => multiple * power >= rough) ?? decimalBase;
  return step * power;
}

/**
 * Count the values in bins of equal width.
 *
 * Sturges' rule picks the bin count. The width rounds up to a round step, and
 * the first bin starts on a multiple of it. When all values are equal, there is one
 * bin.
 */
function histogramBins(values: readonly number[]): Bin[] {
  if (values.length === 0) {
    return [];
  }
  const low = Math.min(...values);
  const high = Math.max(...values);
  if (low === high) {
    return [{ count: values.length, end: high, start: low }];
  }
  const count = Math.ceil(Math.log2(values.length)) + 1;
  const step = roundStep((high - low) / count);
  const first = Math.floor(low / step) * step;
  const binCount = Math.max(1, Math.ceil((high - first) / step));
  const counts = Array.from({ length: binCount }, () => 0);
  for (const value of values) {
    const index = Math.min(Math.floor((value - first) / step), binCount - 1);
    counts[index] = (counts[index] ?? 0) + 1;
  }
  // Multiplying, not adding, keeps float steps such as 0.1 from drifting.
  return counts.map((binTotal, index) => ({
    count: binTotal,
    end: first + (index + 1) * step,
    start: first + index * step,
  }));
}

/** Build the ECharts option that draws the bins as bars. */
function histogramOption(
  bins: readonly Bin[],
  x: string,
  xFmt: string | undefined,
): EChartsOption {
  const edges = bins.flatMap(({ start, end }) => [start, end]);
  const { axis, value } = valueFormats(xFmt, edges);
  const counts = formatter("#,##0");
  return {
    grid: plotGrid(false),
    series: [
      {
        barCategoryGap: binGap,
        data: bins.map(({ count }) => count),
        itemStyle: { borderRadius: [binRadius, binRadius, 0, 0] },
        name: "Count",
        type: "bar",
      },
    ],
    tooltip: {
      axisPointer: { type: "shadow" },
      confine: true,
      formatter: (params: unknown) => {
        const [item] = params as readonly { readonly dataIndex: number }[];
        const bin = bins[item?.dataIndex ?? 0];
        if (bin === undefined) {
          return "";
        }
        const range = `${value(bin.start)} – ${value(bin.end)}`;
        return itemTooltip(columnTitle(x), [[range, counts(bin.count)]]);
      },
      trigger: "axis",
    },
    xAxis: {
      axisLabel: { formatter: (_: string, index: number) => axis(bins[index]?.start) },
      data: bins.map(({ start }) => String(start)),
      type: "category",
    },
    yAxis: { minInterval: 1, type: "value" },
  };
}

/**
 * Build the Histogram figure from its attributes; no numbers give no plot.
 *
 * Throws when `data` is not rows or the `x` column is missing.
 */
function histogramFigure(given: Attrs): Figure {
  const attrs = withDefaults(component, given);
  const rows: readonly Row[] = rowsAttr(component, attrs, "data");
  const x = columnAttr(component, attrs, rows, "x");
  const xFmt = fmtAttr(attrs, "xFmt");
  const frame = figureFrame(attrs);
  const values = rows
    .map((row) => toNumber(row[x]))
    .filter((value): value is number => value !== null);
  if (values.length === 0) {
    return { ...frame, plot: undefined };
  }
  const option = histogramOption(histogramBins(values), x, xFmt);
  return { ...frame, plot: () => ({ height: plotHeight(false), option }) };
}

/** The Histogram component. */
const histogram = figureChart(histogramFigure);

export type { Bin };
export { histogram, histogramBins, histogramFigure };
