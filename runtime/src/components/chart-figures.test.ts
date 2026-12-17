// biome-ignore-all lint/style/useNamingConvention: keys are the SQL column names of the gallery

/**
 * Tests that draw each figure chart on a server-side ECharts chart.
 *
 * They draw as the browser does, so an option that ECharts rejects fails here.
 */

import { describe, expect, test as it } from "bun:test";
import { type EChartsOption, init } from "echarts";
import type { Row } from "../types.ts";
import type { Attrs } from "./attrs.ts";
import { boxPlotFigure } from "./box-plot.ts";
import { calendarHeatmapFigure } from "./calendar-heatmap.ts";
import type { Figure } from "./chart-figure.ts";
import { lightTheme } from "./chart-theme.fixture.ts";
import { echartsTheme } from "./chart-theme.ts";
import { funnelFigure } from "./funnel-chart.ts";
import { heatmapFigure } from "./heatmap.ts";
import { histogramFigure } from "./histogram.ts";
import { sankeyFigure } from "./sankey-diagram.ts";
import { xyFigure } from "./xy-chart.ts";

// Rows as the gallery's queries return them.
const products: readonly Row[] = [
  { category: "Espresso", price: 14.5, rating: 4.6, units: 820 },
  { category: "Espresso", price: 18, rating: 4.8, units: 410 },
  { category: "Filter", price: 11, rating: 4.1, units: 1260 },
  { category: "Filter", price: null, rating: 3.9, units: 90 },
];
const funnel: readonly Row[] = [
  { stage: "Visits", visitors: 48_210 },
  { stage: "Carts", visitors: 6120 },
  { stage: "Orders", visitors: 2140 },
];
const hours: readonly Row[] = [
  { hour: "08", orders: 12, weekday: "Mon" },
  { hour: "09", orders: 30, weekday: "Mon" },
  { hour: "08", orders: 7, weekday: "Tue" },
];
const days: readonly Row[] = [
  { day: "2025-12-30", orders: 41 },
  { day: "2026-01-02", orders: 38 },
];
const deliveries: readonly Row[] = [
  { median: 26.5, p05: 14, p25: 21, p75: 33, p95: 48, region: "North" },
  { median: 24, p05: 12, p25: 19, p75: 30, p95: 41, region: "South" },
];
const traffic: readonly Row[] = [
  { sessions: 1200, source: "Search", target: "Web shop" },
  { sessions: 540, source: "Web shop", target: "Order" },
];

/** The part of the merged ECharts option that the tests read. */
interface OptionView {
  readonly series: readonly { readonly type: string; readonly data?: unknown[] }[];
  readonly xAxis?: readonly { readonly type: string }[];
  readonly legend?: readonly { readonly show: boolean }[];
}

/**
 * Draw the plot of a figure on a server-side chart and read back the merged option.
 *
 * Throws when the figure has no plot.
 */
function drawn(figure: Figure): { option: OptionView; height: number } {
  const plot = figure.plot?.(lightTheme);
  if (plot === undefined) {
    throw new Error("the figure has no plot");
  }
  const chart = init(null, echartsTheme(lightTheme), {
    height: plot.height,
    renderer: "svg",
    ssr: true,
    width: 640,
  });
  try {
    chart.setOption(plot.option as EChartsOption);
    chart.renderToSVGString();
    return { height: plot.height, option: chart.getOption() as unknown as OptionView };
  } finally {
    chart.dispose();
  }
}

/** One case: a figure chart, its attributes and the series it must draw. */
interface FigureCase {
  readonly name: string;
  readonly build: (attrs: Attrs) => Figure;
  readonly attrs: Attrs;
  readonly series: readonly string[];
  readonly height: number;
}

const figureCases: readonly FigureCase[] = [
  {
    attrs: { data: products, title: "Price and rating", x: "price", y: "rating" },
    build: (attrs) => xyFigure("scatter", attrs),
    height: 264,
    name: "ScatterPlot, one series",
    series: ["scatter"],
  },
  {
    attrs: {
      data: products,
      series: "category",
      size: "units",
      x: "price",
      y: "rating",
    },
    build: (attrs) => xyFigure("bubble", attrs),
    height: 296,
    name: "BubbleChart, a series per category, legend above",
    series: ["scatter", "scatter"],
  },
  {
    attrs: { data: products, x: "price", xFmt: "usd" },
    build: histogramFigure,
    height: 264,
    name: "Histogram",
    series: ["bar"],
  },
  {
    attrs: { data: funnel, nameCol: "stage", valueCol: "visitors" },
    build: funnelFigure,
    height: 264,
    name: "FunnelChart",
    series: ["funnel"],
  },
  {
    attrs: { data: hours, value: "orders", x: "hour", y: "weekday" },
    build: heatmapFigure,
    height: 96,
    name: "Heatmap, a 36 px row per y value",
    series: ["heatmap"],
  },
  {
    attrs: { data: days, date: "day", value: "orders" },
    build: calendarHeatmapFigure,
    height: 300,
    name: "CalendarHeatmap, a band per year",
    series: ["heatmap", "heatmap"],
  },
  {
    attrs: {
      data: deliveries,
      intervalBottom: "p25",
      intervalTop: "p75",
      max: "p95",
      midpoint: "median",
      min: "p05",
      name: "region",
    },
    build: boxPlotFigure,
    height: 264,
    name: "BoxPlot",
    series: ["boxplot"],
  },
  {
    attrs: {
      data: traffic,
      sourceCol: "source",
      targetCol: "target",
      valueCol: "sessions",
    },
    build: sankeyFigure,
    height: 264,
    name: "SankeyDiagram",
    series: ["sankey"],
  },
];

describe("chart figures", () => {
  it.each(figureCases)("$name", ({ build, attrs, series, height }) => {
    const figure = drawn(build(attrs));
    expect(figure.option.series.map((item) => item.type)).toEqual([...series]);
    expect(figure.height).toBe(height);
  });

  it.each(figureCases)("$name: no rows, no plot", ({ build, attrs }) => {
    expect(build({ ...attrs, data: [] }).plot).toBeUndefined();
  });
});

describe("xyFigure", () => {
  it.each([
    {
      attrs: { data: products, x: "price", y: "rating" },
      axis: "value",
      name: "numbers on x: a value axis; a row without x has no point",
      points: 3,
    },
    {
      attrs: { data: products, x: "category", y: "rating" },
      axis: "category",
      name: "text on x: a category axis",
      points: 4,
    },
  ])("$name", ({ attrs, axis, points }) => {
    const { option } = drawn(xyFigure("scatter", attrs));
    expect(option.xAxis?.[0]?.type).toBe(axis);
    expect(option.series[0]?.data).toHaveLength(points);
  });

  it("draws annotations on the first series", () => {
    const children = [
      { attrs: { label: "Average", x: "17.4" }, name: "ReferenceLine" },
      { attrs: { label: "Top rated", yMin: "4.6" }, name: "ReferenceArea" },
      { attrs: { label: "Geisha", x: "34", y: "4.9" }, name: "ReferencePoint" },
    ];
    const { option } = drawn(
      xyFigure("scatter", { data: products, x: "price", y: "rating" }, children),
    );
    const [first] = option.series as readonly Readonly<Record<string, unknown>>[];
    expect(Object.keys(first ?? {})).toEqual(
      expect.arrayContaining(["markLine", "markArea", "markPoint"]),
    );
  });

  it("BubbleChart needs size", () => {
    expect(() =>
      xyFigure("bubble", { data: products, x: "price", y: "rating" }),
    ).toThrow('BubbleChart: attribute "size" is required');
  });
});
