/** Tests for the shaping of chart rows into categories and series. */

import { describe, expect, test as it } from "bun:test";
import type { Row } from "../types.ts";
import type { Attrs } from "./attrs.ts";
import { type ChartData, categoryKey, chartData } from "./chart-data.ts";
import { type ChartKind, chartSpec } from "./chart-spec.ts";

// Rows as the cells of examples/dashboard return them: monthly_by_channel lacks
// Retail in February, revenue_vs_target has no target yet for February.
const byChannel: readonly Row[] = [
  { channel: "Online", month: "2026-02", revenue: 43_980.25 },
  { channel: "Online", month: "2026-01", revenue: 41_250.5 },
  { channel: "Retail", month: "2026-01", revenue: 30_120 },
];
const vsTarget: readonly Row[] = [
  { month: "2026-01", revenue: 71_370.5, target: 70_000 },
  { month: "2026-02", revenue: 43_980.25, target: null },
];

/** One case: the attributes of a chart and the data that they give. */
interface Case {
  readonly name: string;
  readonly kind: ChartKind;
  readonly attrs: Attrs;
  readonly expected: ChartData;
}

const cases: readonly Case[] = [
  {
    attrs: { data: byChannel, series: "channel", x: "month", y: "revenue" },
    expected: {
      categories: ["2026-02", "2026-01"],
      series: [
        { name: "Online", values: [43_980.25, 41_250.5] },
        { name: "Retail", values: [null, 30_120] },
      ],
      x: "month",
      y: ["revenue"],
    },
    kind: "line",
    name: "series column: x in data order, a missing point is a gap",
  },
  {
    attrs: { data: vsTarget, x: "month", y: ["revenue", "target"] },
    expected: {
      categories: ["2026-01", "2026-02"],
      series: [
        { name: "Revenue", values: [71_370.5, 43_980.25] },
        { name: "Target", values: [70_000, null] },
      ],
      x: "month",
      y: ["revenue", "target"],
    },
    kind: "line",
    name: "y columns: one titled series each",
  },
  {
    attrs: { data: vsTarget },
    expected: {
      categories: ["2026-01", "2026-02"],
      series: [
        { name: "Revenue", values: [71_370.5, 43_980.25] },
        { name: "Target", values: [70_000, null] },
      ],
      x: "month",
      y: ["revenue", "target"],
    },
    kind: "line",
    name: "no x and y: first column and every number column",
  },
  {
    attrs: {
      data: [
        { channel: "Online", month: "2026-01", revenue: 10, units: 2 },
        { channel: null, month: "2026-01", revenue: "5", units: 1 },
        { channel: "Online", month: "2026-01", revenue: "n/a", units: 3 },
      ],
      series: "channel",
      x: "month",
      y: ["revenue", "units"],
    },
    expected: {
      categories: ["2026-01"],
      series: [
        { name: "Online - Revenue", values: [10] },
        { name: "Online - Units", values: [5] },
        { name: "null - Revenue", values: [5] },
        { name: "null - Units", values: [1] },
      ],
      x: "month",
      y: ["revenue", "units"],
    },
    kind: "line",
    name: "series and y columns: rows add up, text numbers count, other text not",
  },
  {
    attrs: { data: byChannel, series: "channel", x: "month", y: "revenue" },
    expected: {
      categories: ["2026-02", "2026-01"],
      series: [
        { name: "Online", values: [43_980.25, 41_250.5] },
        { name: "Retail", values: [0, 30_120] },
      ],
      x: "month",
      y: ["revenue"],
    },
    kind: "area",
    name: "stacked: a missing point is 0",
  },
  {
    attrs: {
      data: [...byChannel, { channel: "Online", month: "2026-03", revenue: 0 }],
      series: "channel",
      type: "stacked100",
      x: "month",
      y: "revenue",
    },
    expected: {
      categories: ["2026-02", "2026-01", "2026-03"],
      series: [
        { name: "Online", values: [1, 41_250.5 / 71_370.5, 0] },
        { name: "Retail", values: [0, 30_120 / 71_370.5, 0] },
      ],
      x: "month",
      y: ["revenue"],
    },
    kind: "bar",
    name: "stacked100: shares, and zero shares for a zero total",
  },
];

describe("chartData", () => {
  it.each(cases)("$name", ({ kind, attrs, expected }) => {
    expect(chartData(chartSpec(kind, attrs))).toEqual(expected);
  });

  it("throws when no column holds numbers", () => {
    const spec = chartSpec("line", { data: [{ month: "2026-01", region: "North" }] });
    expect(() => chartData(spec)).toThrow("no number column");
  });
});

describe("categoryKey", () => {
  it.each([
    { expected: "2026-01", name: "text stays", value: "2026-01" },
    { expected: "2026", name: "a number as text", value: 2026 },
    { expected: "null", name: "null", value: null },
    {
      expected: "2026-01-09T00:00:00.000Z",
      name: "a Date as ISO",
      value: new Date("2026-01-09T00:00:00Z"),
    },
  ])("$name", ({ value, expected }) => {
    expect(categoryKey(value)).toBe(expected);
  });
});
