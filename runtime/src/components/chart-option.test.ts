/** Tests for the ECharts options of the axis charts. */

import { describe, expect, test as it } from "bun:test";
import type { Row } from "../types.ts";
import type { Attrs } from "./attrs.ts";
import { chartData } from "./chart-data.ts";
import { chartHeight, chartOption } from "./chart-option.ts";
import { type ChartKind, chartSpec } from "./chart-spec.ts";

// Rows as the quarterly_by_region cell of examples/dashboard returns them.
const byRegion: readonly Row[] = [
  { quarter: "2026-Q1", region: "North", revenue: 300_000 },
  { quarter: "2026-Q1", region: "South", revenue: 100_000 },
  { quarter: "2026-Q2", region: "North", revenue: 250_000 },
];
const regions: Attrs = { data: byRegion, series: "region", x: "quarter", y: "revenue" };
const oneSeries: Attrs = { data: byRegion.slice(0, 1), x: "quarter", y: "revenue" };

/** The part of an ECharts axis option that the tests read. */
interface AxisView {
  readonly type: string;
  readonly data?: string[];
  readonly inverse?: boolean;
  readonly position?: string;
  readonly max?: number;
  readonly boundaryGap?: boolean;
  readonly axisLabel: { readonly formatter: (value: unknown) => string };
}

/** The part of an ECharts series option that the tests read. */
interface SeriesView {
  readonly type: string;
  readonly name: string;
  readonly data: unknown[];
  readonly stack?: string;
  readonly areaStyle?: unknown;
  readonly lineStyle?: unknown;
  readonly itemStyle?: unknown;
}

/** The part of an ECharts option that the tests read. */
interface OptionView {
  readonly legend: { readonly show: boolean };
  readonly series: readonly SeriesView[];
  readonly xAxis: AxisView;
  readonly yAxis: AxisView;
  readonly grid: { readonly top: number };
  readonly tooltip: { readonly formatter: (params: unknown) => string };
}

/** Make the option and the canvas height of a chart from its attributes. */
function build(kind: ChartKind, attrs: Attrs): { option: OptionView; height: number } {
  const spec = chartSpec(kind, attrs);
  const data = chartData(spec);
  return {
    height: chartHeight(spec, data),
    option: chartOption(spec, data) as unknown as OptionView,
  };
}

/** What a case checks: the shape of the first series and of the two axes. */
interface Shape {
  readonly type: string;
  readonly stack: string | undefined;
  readonly style: unknown;
  readonly categoryAxis: "xAxis" | "yAxis";
  readonly boundaryGap: boolean;
  readonly max: number | undefined;
  readonly legend: boolean;
  readonly height: number;
}

/** Get the shape of the first series and the axes of a chart. */
function shape(kind: ChartKind, attrs: Attrs): Shape {
  const { option, height } = build(kind, attrs);
  const [first] = option.series;
  const categoryAxis = option.xAxis.type === "category" ? "xAxis" : "yAxis";
  const valueAxis = categoryAxis === "xAxis" ? option.yAxis : option.xAxis;
  return {
    boundaryGap: option[categoryAxis].boundaryGap ?? false,
    categoryAxis,
    height,
    legend: option.legend.show,
    max: valueAxis.max,
    stack: first?.stack,
    style: first?.areaStyle ?? first?.itemStyle ?? first?.lineStyle,
    type: first?.type ?? "",
  };
}

const plain = { boundaryGap: false, categoryAxis: "xAxis", max: undefined } as const;

const cases: readonly (Shape & {
  readonly name: string;
  kind: ChartKind;
  attrs: Attrs;
})[] = [
  {
    ...plain,
    attrs: oneSeries,
    height: 264,
    kind: "line",
    legend: false,
    name: "line, one series: no legend",
    stack: undefined,
    style: { width: 2 },
    type: "line",
  },
  {
    ...plain,
    attrs: regions,
    height: 296,
    kind: "line",
    legend: true,
    name: "line, several series: legend above",
    stack: undefined,
    style: { width: 2 },
    type: "line",
  },
  {
    ...plain,
    attrs: regions,
    height: 296,
    kind: "area",
    legend: true,
    name: "area stacks with a fill",
    stack: "stack",
    style: { opacity: 0.32 },
    type: "line",
  },
  {
    ...plain,
    attrs: { ...regions, type: "stacked100" },
    height: 296,
    kind: "area",
    legend: true,
    max: 1,
    name: "area stacked100 tops out at 100%",
    stack: "stack",
    style: { opacity: 0.32 },
    type: "line",
  },
  {
    ...plain,
    attrs: regions,
    boundaryGap: true,
    height: 296,
    kind: "bar",
    legend: true,
    name: "bar stacked: square corners",
    stack: "stack",
    style: { borderRadius: [0, 0, 0, 0] },
    type: "bar",
  },
  {
    ...plain,
    attrs: { ...regions, type: "grouped" },
    boundaryGap: true,
    height: 296,
    kind: "bar",
    legend: true,
    name: "bar grouped: rounded tops",
    stack: undefined,
    style: { borderRadius: [6, 6, 0, 0] },
    type: "bar",
  },
  {
    ...plain,
    attrs: { ...oneSeries, swapXY: "true", type: "grouped" },
    boundaryGap: true,
    categoryAxis: "yAxis",
    height: 264,
    kind: "bar",
    legend: false,
    name: "bar swapXY: categories down the side, rounded right ends",
    stack: undefined,
    style: { borderRadius: [0, 6, 6, 0] },
    type: "bar",
  },
  {
    ...plain,
    attrs: {
      data: Array.from({ length: 16 }, (_, index) => ({
        category: `C${index}`,
        revenue: index,
      })),
      swapXY: true,
      x: "category",
      y: "revenue",
    },
    boundaryGap: true,
    categoryAxis: "yAxis",
    height: 504,
    kind: "bar",
    legend: false,
    name: "bar swapXY grows past eight bars",
    stack: "stack",
    style: { borderRadius: [0, 0, 0, 0] },
    type: "bar",
  },
];

describe("chartOption", () => {
  it.each(cases)("$name", ({ name: _, kind, attrs, ...expected }) => {
    expect(shape(kind, attrs)).toEqual(expected);
  });

  // Changes per suite, as the compare example charts them: some below zero.
  const changes = [
    { change: -0.041, suite: "compute" },
    { change: 0.011, suite: "io" },
    { change: null, suite: "network" },
  ];
  it.each([
    {
      expected: [
        { itemStyle: { borderRadius: [0, 0, 6, 6] }, value: -0.041 },
        0.011,
        null,
      ],
      name: "bars below zero round their bottom",
      swapXY: false,
      type: "grouped",
    },
    {
      expected: [
        { itemStyle: { borderRadius: [6, 0, 0, 6] }, value: -0.041 },
        0.011,
        null,
      ],
      name: "horizontal bars below zero round their left end",
      swapXY: true,
      type: "grouped",
    },
    {
      // A stack counts a missing value as zero.
      expected: [-0.041, 0.011, 0],
      name: "stacked bars keep plain values: no end is rounded",
      swapXY: false,
      type: "stacked",
    },
  ])("$name", ({ swapXY, type, expected }) => {
    const { option } = build("bar", {
      data: changes,
      swapXY,
      type,
      x: "suite",
      y: "change",
    });
    expect(option.series[0]?.data).toEqual([...expected]);
  });

  it.each([
    {
      attrs: { ...regions, yFmt: "usd" },
      axis: ["$0k", "$250k"],
      category: ["2026-Q1", "2026-Q2"],
      name: "yFmt: compact axis, full tooltip",
      tooltip: "$300,000",
      top: 250_000,
    },
    {
      attrs: regions,
      axis: ["0k", "250k"],
      category: ["2026-Q1", "2026-Q2"],
      name: "no yFmt: auto units from the data",
      tooltip: "300k",
      top: 250_000,
    },
    {
      attrs: { ...regions, type: "stacked100" },
      axis: ["0%", "50%"],
      category: ["2026-Q1", "2026-Q2"],
      name: "stacked100 reads as percent",
      tooltip: "75%",
      top: 0.5,
    },
    {
      attrs: {
        data: [{ day: "2026-01-09", revenue: 300_000 }],
        x: "day",
        xFmt: "mmm d",
        y: "revenue",
      },
      axis: ["0k", "250k"],
      category: ["Jan 9"],
      name: "xFmt formats the categories",
      tooltip: "300k",
      top: 250_000,
    },
    {
      attrs: {
        data: [{ day: new Date("2026-01-09T00:00:00Z"), revenue: 300_000 }],
        x: "day",
        y: "revenue",
      },
      axis: ["0k", "250k"],
      category: ["2026-01-09"],
      name: "dates without xFmt show the day",
      tooltip: "300k",
      top: 250_000,
    },
  ])("$name", ({ attrs, axis, category, tooltip, top }) => {
    const { option } = build("bar", attrs);
    const values = [0, top];
    expect(values.map(option.yAxis.axisLabel.formatter)).toEqual([...axis]);
    expect(option.xAxis.data?.map(option.xAxis.axisLabel.formatter)).toEqual([
      ...category,
    ]);
    const html = option.tooltip.formatter([
      { axisValueLabel: "Q1", seriesName: "North", value: option.series[0]?.data[0] },
    ]);
    expect(html).toContain(`>${tooltip}<`);
  });

  it("throws on an unknown yFmt", () => {
    expect(() => build("line", { ...oneSeries, yFmt: "usd3" })).toThrow(
      "Unknown format",
    );
  });
});
