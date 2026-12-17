/**
 * The ECharts options of LineChart, AreaChart and BarChart, with the layout and
 * defaults of Evidence charts.
 *
 * Colors and fonts come from the chart theme, so the option holds only what is
 * different for each chart. The functions are pure, so tests need no browser.
 */

import type {
  BarSeriesOption,
  EChartsOption,
  GridComponentOption,
  LegendComponentOption,
  LineSeriesOption,
} from "echarts";
import { type Formatter, formatter } from "../fmt.ts";
import { type ChartData, categoryKey } from "./chart-data.ts";
import type { ChartSpec } from "./chart-spec.ts";
import { axisTooltip } from "./chart-tooltip.ts";

/** The formats of the values of a chart. */
interface ValueFormats {
  /** Short labels on the axis, with a size that fits all the plotted values. */
  readonly axis: Formatter;
  /** Full values in tooltips. */
  readonly value: Formatter;
}

/** The formats of the values and the x values of a chart. */
interface Formats extends ValueFormats {
  /** The labels of the x values. */
  readonly category: Formatter;
}

/** The plot area height, in pixels: more than in Evidence, for a dashboard. */
const chartAreaHeight = 240;
/** The width of a line, in pixels. */
const lineWidth = 2;
/** The fill opacity of an area: areas are tints, so the lines show each band edge. */
const areaOpacity = 0.32;
/** The width of the line on top of an area, in pixels. */
const areaLineWidth = 1.5;
/** A small curve, monotone along x, so that a line never goes past a data point. */
const lineSmoothing = 0.25;
/** The largest width of a bar, in pixels. */
const barMaxWidth = 28;
/** The space above the plot area for the legend, in pixels. */
const legendSpace = 32;
/** The space above and below the plot area, in pixels. */
const plotPadding = 12;
/** The space at the right of the plot area, in pixels. */
const edgeGap = 16;
/** A horizontal bar chart grows past this many bars, so the bars stay readable. */
const barsPerArea = 8;
/** The corner radius of a bar, in pixels. */
const barRadius = 6;
/** The gap between horizontal bars, as a share of the band of each bar. */
const horizontalBarGap = "36%";
/** The number of grid lines along the value axis. */
const valueSplits = 4;
/** The number of value grid lines of a horizontal bar chart, which is narrower. */
const horizontalValueSplits = 3;
/** The stack name that all series of a stacked chart share. */
const stackName = "stack";

/** Tell if the series of the chart stack. */
function isStacked(spec: ChartSpec): boolean {
  return spec.stacking !== "none";
}

/** Tell if the chart shows a legend: only when it has more than one series. */
function hasLegend(data: ChartData): boolean {
  return data.series.length > 1;
}

/** Get all the values that the chart plots, without gaps. */
function plottedValues(data: ChartData): number[] {
  return data.series.flatMap(({ values }) =>
    values.filter((value): value is number => value !== null),
  );
}

/**
 * Make the axis and tooltip formats of a set of values.
 *
 * Without a format code, the tooltips use the automatic axis format, which fits
 * all the values. With a code, each tooltip value has its own format.
 */
function valueFormats(
  code: string | undefined,
  values: readonly unknown[],
): ValueFormats {
  const axis = formatter(code, values);
  return { axis, value: code === undefined ? axis : formatter(code) };
}

/**
 * Make the formats of the values and the x values of a chart.
 *
 * A 100% stack plots shares, so its values show as percents unless yFmt is set.
 */
function chartFormats(spec: ChartSpec, data: ChartData): Formats {
  const yCode = spec.yFmt ?? (spec.stacking === "stacked100" ? "pct" : undefined);
  const { axis, value } = valueFormats(yCode, plottedValues(data));
  // Dates from a JS cell would read as ISO timestamps; Evidence shows the day.
  const hasDates = data.categories.some((x) => x instanceof Date);
  const xCode = spec.xFmt ?? (hasDates ? "yyyy-mm-dd" : undefined);
  const category: Formatter =
    xCode === undefined ? (key) => String(key) : formatter(xCode, data.categories);
  return { axis, category, value };
}

/**
 * Get the canvas height of a chart, in pixels, as Evidence sizes charts.
 *
 * The height is the plot area, larger for many horizontal bars, plus the legend.
 */
function chartHeight(spec: ChartSpec, data: ChartData): number {
  const bars = spec.swapXY ? Math.max(1, data.categories.length / barsPerArea) : 1;
  return plotHeight(hasLegend(data), chartAreaHeight * bars);
}

/** Get the canvas height around a plot area, with space for a legend above it. */
function plotHeight(legend: boolean, area = chartAreaHeight): number {
  const top = Number(legend) * legendSpace + plotPadding;
  return Math.round(area + top + plotPadding);
}

/** Make the plot area of a chart with axes: labels in the canvas, a legend above. */
function plotGrid(legend: boolean): GridComponentOption {
  return {
    bottom: plotPadding,
    left: 0,
    // Axis labels stay inside the canvas, as with Evidence's containLabel.
    outerBoundsContain: "axisLabel",
    outerBoundsMode: "same",
    right: edgeGap,
    top: Number(legend) * legendSpace + plotPadding,
  };
}

/** Make the legend of a chart: a row of series names above the plot. */
function plotLegend(legend: boolean): LegendComponentOption {
  return { left: 0, show: legend, top: 0, type: "scroll" };
}

/**
 * Get the corner radii of a bar.
 *
 * Only the end away from the axis is round, and no end in a stack is round.
 */
function barCorners(spec: ChartSpec): number[] {
  if (isStacked(spec)) {
    return [0, 0, 0, 0];
  }
  if (spec.swapXY) {
    return [0, barRadius, barRadius, 0];
  }
  return [barRadius, barRadius, 0, 0];
}

/**
 * Make the data of one series.
 *
 * A bar below zero grows the other way, so its round end is at the bottom, or
 * at the left of a horizontal bar: the corners turn half a circle.
 */
function seriesData(spec: ChartSpec, values: readonly unknown[]): unknown[] {
  if (spec.kind !== "bar" || isStacked(spec)) {
    return [...values];
  }
  const [topLeft, topRight, bottomRight, bottomLeft] = barCorners(spec);
  const below = [bottomRight, bottomLeft, topLeft, topRight];
  return values.map((value) =>
    typeof value === "number" && value < 0
      ? { itemStyle: { borderRadius: below }, value }
      : value,
  );
}

/** Make the settings that all series of a chart share. */
function seriesTemplate(spec: ChartSpec): LineSeriesOption | BarSeriesOption {
  const common = { emphasis: { focus: "series" as const } };
  if (spec.kind === "bar") {
    return {
      ...common,
      barMaxWidth,
      itemStyle: { borderRadius: barCorners(spec) },
      ...(spec.swapXY ? { barCategoryGap: horizontalBarGap } : {}),
      type: "bar",
      ...(isStacked(spec) ? { stack: stackName } : {}),
    };
  }
  // Points show on hover only.
  const line: LineSeriesOption = {
    ...common,
    showSymbol: false,
    smooth: lineSmoothing,
    smoothMonotone: "x",
    type: "line",
  };
  if (spec.kind === "line") {
    return { ...line, lineStyle: { width: lineWidth } };
  }
  return {
    ...line,
    areaStyle: { opacity: areaOpacity },
    lineStyle: { width: areaLineWidth },
    stack: stackName,
  };
}

/** Make the category axis and the value axis of a chart. */
function axes(
  spec: ChartSpec,
  data: ChartData,
  formats: Formats,
): Pick<EChartsOption, "xAxis" | "yAxis"> {
  // Unannotated, so each object fits both the x and the y axis type.
  const categoryAxis = {
    axisLabel: { formatter: formats.category, hideOverlap: true, interval: 0 },
    axisTick: { show: false },
    // A line or area starts at the first category, not half a step in.
    boundaryGap: spec.kind === "bar",
    data: data.categories.map(categoryKey),
    type: "category" as const,
  };
  const valueAxis = {
    axisLabel: { formatter: (value: number) => formats.axis(value), hideOverlap: true },
    ...(spec.stacking === "stacked100" ? { max: 1 } : {}),
    // About four grid lines keep the plot calm; ECharts rounds to nice steps.
    splitNumber: valueSplits,
    type: "value" as const,
  };
  if (spec.swapXY) {
    // Rows read top down, as in the data. Few value labels, below the bars:
    // the bars' length and the tooltip carry the values.
    return {
      xAxis: { ...valueAxis, splitNumber: horizontalValueSplits },
      yAxis: { ...categoryAxis, inverse: true },
    };
  }
  return { xAxis: categoryAxis, yAxis: valueAxis };
}

/** Make the ECharts option of an axis chart. */
function chartOption(spec: ChartSpec, data: ChartData): EChartsOption {
  const formats = chartFormats(spec, data);
  const legend = hasLegend(data);
  const template = seriesTemplate(spec);
  return {
    ...axes(spec, data, formats),
    grid: plotGrid(legend),
    legend: plotLegend(legend),
    series: data.series.map(
      (series) =>
        ({ ...template, data: seriesData(spec, series.values), name: series.name }) as
          | LineSeriesOption
          | BarSeriesOption,
    ),
    tooltip: {
      axisPointer: { type: spec.kind === "bar" ? "shadow" : "line" },
      confine: true,
      formatter: axisTooltip(formats.value, isStacked(spec)),
      trigger: "axis",
    },
  };
}

export {
  chartAreaHeight,
  chartHeight,
  chartOption,
  plotGrid,
  plotHeight,
  plotLegend,
  valueFormats,
};
