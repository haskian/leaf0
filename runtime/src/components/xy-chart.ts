/**
 * ScatterPlot and BubbleChart: one point per row, x against y, a color per
 * `series` value. BubbleChart sizes each point by its `size` column.
 */

import type { EChartsOption, ScatterSeriesOption } from "echarts";
import { fmt, formatter } from "../fmt.ts";
import type { Child, Row } from "../types.ts";
import { type Attrs, rowsAttr, withDefaults } from "./attrs.ts";
import {
  type AnnotationAxes,
  annotationMarks,
  withMarks,
} from "./chart-annotations.ts";
import { categoryKey, toNumber } from "./chart-data.ts";
import {
  columnAttr,
  type Figure,
  figureChart,
  figureFrame,
  fmtAttr,
  optionalColumn,
} from "./chart-figure.ts";
import { plotGrid, plotHeight, plotLegend, valueFormats } from "./chart-option.ts";
import { itemTooltip, type TooltipLine } from "./chart-tooltip.ts";
import { columnTitle } from "./titles.ts";

/** The kind of point chart: ScatterPlot or BubbleChart. */
type XyKind = "scatter" | "bubble";

/** The attributes of a point chart, checked and with their defaults. */
interface XySpec {
  /** The component name that error messages show. */
  readonly component: string;
  /** The rows to draw, one point each. */
  readonly rows: readonly Row[];
  /** The column of the x value. */
  readonly x: string;
  /** The column of the y value. */
  readonly y: string;
  /** The column that splits the points into colored series. */
  readonly series: string | undefined;
  /** The column of the bubble size; BubbleChart only. */
  readonly size: string | undefined;
  /** The format of the x value. */
  readonly xFmt: string | undefined;
  /** The format of the y value. */
  readonly yFmt: string | undefined;
  /** The format of the bubble size. */
  readonly sizeFmt: string | undefined;
}

/** One point of the chart. */
interface Point {
  /** A number on a value axis, a category key on a category axis. */
  readonly x: number | string;
  /** The y value. */
  readonly y: number;
  /** The size value of a bubble; null for a plain point. */
  readonly size: number | null;
}

/** The points of one series. */
interface PointSeries {
  /** The series name that the legend and the tooltip show. */
  readonly name: string;
  /** The points of the series, in row order. */
  readonly points: readonly Point[];
}

/** The component name of each kind of point chart. */
const componentNames: Readonly<Record<XyKind, string>> = {
  bubble: "BubbleChart",
  scatter: "ScatterPlot",
};

/** The point size of Evidence; bubbles grow by area up to the largest size. */
const pointSize = 10;
const smallestBubble = 4;
const largestBubble = 40;
const pointOpacity = 0.75;
const bubbleOpacity = 0.55;

/**
 * Read the attributes of a point chart.
 *
 * Throws when an attribute has a wrong value or names a column that is not in the data.
 */
function xySpec(kind: XyKind, given: Attrs): XySpec {
  const component = componentNames[kind];
  const attrs = withDefaults(component, given);
  const rows = rowsAttr(component, attrs, "data");
  return {
    component,
    rows,
    series: optionalColumn(component, attrs, rows, "series"),
    size: kind === "bubble" ? columnAttr(component, attrs, rows, "size") : undefined,
    sizeFmt: kind === "bubble" ? fmtAttr(attrs, "sizeFmt") : undefined,
    x: columnAttr(component, attrs, rows, "x"),
    xFmt: fmtAttr(attrs, "xFmt"),
    y: columnAttr(component, attrs, rows, "y"),
    yFmt: fmtAttr(attrs, "yFmt"),
  };
}

/**
 * Tell if the x values are numbers, which sit on a value axis; text or dates sit on a
 * category axis.
 */
function hasNumericX(spec: XySpec): boolean {
  return spec.rows.every(
    (row) => row[spec.x] === null || typeof row[spec.x] === "number",
  );
}

/**
 * Make the point of a row; a row without a number for y, or for x on a value axis, has
 * none.
 */
function pointOf(spec: XySpec, row: Row, numericX: boolean): Point | undefined {
  const y = toNumber(row[spec.y]);
  const x = numericX ? toNumber(row[spec.x]) : categoryKey(row[spec.x]);
  if (y === null || x === null) {
    return;
  }
  const size = spec.size === undefined ? null : toNumber(row[spec.size]);
  return { size, x, y };
}

/** Group the points into series, in the order the series first appear. */
function pointSeries(spec: XySpec, numericX: boolean): PointSeries[] {
  const groups = new Map<string, Point[]>();
  for (const row of spec.rows) {
    const name =
      spec.series === undefined
        ? columnTitle(spec.y)
        : String(row[spec.series] ?? "null");
    const point = pointOf(spec, row, numericX);
    const points = groups.get(name) ?? [];
    if (point !== undefined) {
      points.push(point);
    }
    groups.set(name, points);
  }
  return [...groups].map(([name, points]) => ({ name, points }));
}

/** Find the diameter of a bubble, so that its area grows with the size value. */
function bubbleSize(size: number | null, largest: number): number {
  if (size === null || largest === 0) {
    return smallestBubble;
  }
  return Math.max(smallestBubble, Math.sqrt(Math.abs(size) / largest) * largestBubble);
}

/** Make the tooltip lines of a point: x, y, and the size of a bubble. */
function tooltipLines(spec: XySpec, value: readonly unknown[]): TooltipLine[] {
  const [x, y, size] = value;
  const lines: TooltipLine[] = [
    [columnTitle(spec.x), fmt(x, spec.xFmt)],
    [columnTitle(spec.y), fmt(y, spec.yFmt)],
  ];
  if (spec.size !== undefined) {
    lines.push([columnTitle(spec.size), fmt(size, spec.sizeFmt)]);
  }
  return lines;
}

/** The part of the ECharts tooltip data that the tooltip reads. */
interface TooltipParam {
  /** The series of the point under the pointer. */
  readonly seriesName?: string;
  /** The value of the point under the pointer: x, y and the bubble size. */
  readonly value?: unknown;
}

/** Make the ECharts option of a point chart. */
function xyOption(
  spec: XySpec,
  series: readonly PointSeries[],
  numericX: boolean,
): EChartsOption {
  const points = series.flatMap((item) => item.points);
  const largest = Math.max(0, ...points.map(({ size }) => Math.abs(size ?? 0)));
  const xFormats = valueFormats(
    spec.xFmt,
    points.map(({ x }) => x),
  );
  const yFormats = valueFormats(
    spec.yFmt,
    points.map(({ y }) => y),
  );
  const legend = series.length > 1;
  const bubble = spec.size !== undefined;
  const xAxis = numericX
    ? {
        axisLabel: { formatter: (value: number) => xFormats.axis(value) },
        scale: true,
        type: "value" as const,
      }
    : {
        axisLabel: { formatter: (value: string) => xFormats.axis(value) },
        data: [...new Set(points.map(({ x }) => String(x)))],
        type: "category" as const,
      };
  return {
    grid: plotGrid(legend),
    legend: plotLegend(legend),
    series: series.map(
      ({ name, points: items }): ScatterSeriesOption => ({
        data: items.map((point) => ({
          symbolSize: bubble ? bubbleSize(point.size, largest) : pointSize,
          value: bubble ? [point.x, point.y, point.size] : [point.x, point.y],
        })),
        emphasis: { focus: "series" },
        itemStyle: { opacity: bubble ? bubbleOpacity : pointOpacity },
        name,
        type: "scatter",
      }),
    ),
    tooltip: {
      confine: true,
      formatter: (params: unknown) => {
        const { seriesName = "", value = [] } = params as TooltipParam;
        const header = legend ? seriesName : "";
        return itemTooltip(header, tooltipLines(spec, value as readonly unknown[]));
      },
      trigger: "item",
    },
    xAxis,
    // Both axes fit the data, as points need no zero baseline.
    yAxis: {
      axisLabel: { formatter: (value: number) => yFormats.axis(value) },
      scale: true,
      type: "value",
    },
  };
}

/**
 * Make the figure of a point chart, with its annotations.
 *
 * Throws when an attribute is wrong. With no rows, the figure has no plot.
 */
function xyFigure(kind: XyKind, attrs: Attrs, children: readonly Child[] = []): Figure {
  const spec = xySpec(kind, attrs);
  const frame = figureFrame(attrs);
  if (spec.rows.length === 0) {
    return { ...frame, plot: undefined };
  }
  const numericX = hasNumericX(spec);
  const series = pointSeries(spec, numericX);
  const option = xyOption(spec, series, numericX);
  const axes: AnnotationAxes = {
    swapXY: false,
    x: numericX ? "value" : "category",
    xFormat: formatter(spec.xFmt),
    yFormat: formatter(spec.yFmt),
  };
  return {
    ...frame,
    plot: (theme) => ({
      height: plotHeight(series.length > 1),
      option: withMarks(option, annotationMarks(children, axes, theme)),
    }),
  };
}

/** The ScatterPlot component. */
const scatterPlot = figureChart((attrs, children) =>
  xyFigure("scatter", attrs, children),
);
/** The BubbleChart component. */
const bubbleChart = figureChart((attrs, children) =>
  xyFigure("bubble", attrs, children),
);

export { bubbleChart, bubbleSize, scatterPlot, xyFigure };
