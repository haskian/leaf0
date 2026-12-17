/** Tests for the reading of axis chart attributes. */

import { describe, expect, test as it } from "bun:test";
import type { Row } from "../types.ts";
import type { Attrs } from "./attrs.ts";
import { type ChartKind, type ChartSpec, chartSpec } from "./chart-spec.ts";

// Rows as the monthly_by_channel cell of examples/dashboard returns them.
const rows: readonly Row[] = [
  { channel: "Online", month: "2026-01", revenue: 41_250.5 },
  { channel: "Retail", month: "2026-01", revenue: 30_120 },
];

const base: Attrs = {
  data: rows,
  series: "channel",
  subtitle: "Online and retail",
  title: "Revenue",
  x: "month",
  xFmt: "mmm",
  y: "revenue",
  yFmt: "eur",
};

const expectedBase: ChartSpec = {
  brush: undefined,
  component: "LineChart",
  kind: "line",
  rows,
  series: "channel",
  stacking: "none",
  subtitle: "Online and retail",
  swapXY: false,
  title: "Revenue",
  x: "month",
  xFmt: "mmm",
  y: ["revenue"],
  yFmt: "eur",
};

/** One case: the attributes of a chart and the settings that they give. */
interface Case {
  readonly name: string;
  readonly kind: ChartKind;
  readonly attrs: Attrs;
  readonly expected: Partial<ChartSpec>;
}

const cases: readonly Case[] = [
  { attrs: base, expected: {}, kind: "line", name: "line reads every attribute" },
  {
    attrs: { ...base, y: ["revenue", "channel"] },
    expected: { y: ["revenue", "channel"] },
    kind: "line",
    name: "y as an array of columns",
  },
  {
    attrs: { data: rows },
    expected: {
      series: undefined,
      subtitle: undefined,
      title: undefined,
      x: undefined,
      xFmt: undefined,
      y: undefined,
      yFmt: undefined,
    },
    kind: "line",
    name: "optional attributes left out",
  },
  {
    attrs: base,
    expected: { component: "AreaChart", kind: "area", stacking: "stacked" },
    kind: "area",
    name: "area stacks by default",
  },
  {
    attrs: { ...base, type: "stacked100" },
    expected: { component: "AreaChart", kind: "area", stacking: "stacked100" },
    kind: "area",
    name: "area stacked100",
  },
  {
    attrs: { ...base, type: "grouped" },
    expected: { component: "BarChart", kind: "bar", stacking: "none" },
    kind: "bar",
    name: "bar grouped",
  },
  {
    attrs: { ...base, swapXY: "true" },
    expected: { component: "BarChart", kind: "bar", stacking: "stacked", swapXY: true },
    kind: "bar",
    name: "bar swapXY as a literal",
  },
  {
    attrs: { ...base, swapXY: false, type: "stacked100" },
    expected: { component: "BarChart", kind: "bar", stacking: "stacked100" },
    kind: "bar",
    name: "bar swapXY as an expression",
  },
  {
    attrs: { ...base, brush: "period" },
    expected: {
      brush: "period",
      component: "AreaChart",
      kind: "area",
      stacking: "stacked",
    },
    kind: "area",
    name: "brush names a range input",
  },
];

describe("chartSpec", () => {
  it.each(cases)("$name", ({ kind, attrs, expected }) => {
    expect(chartSpec(kind, attrs)).toEqual({ ...expectedBase, ...expected });
  });

  it.each([
    {
      attrs: { ...base, data: "orders" },
      error: "must be rows",
      name: "data not rows",
    },
    { attrs: { ...base, y: 3 }, error: "column name or an array", name: "y a number" },
    { attrs: { ...base, y: [] }, error: "column name or an array", name: "y empty" },
    { attrs: { ...base, x: "day" }, error: "column day not found", name: "missing x" },
    {
      attrs: { ...base, type: "grouped" },
      error: "must be one of stacked, stacked100",
      kind: "area" as const,
      name: "area grouped",
    },
    {
      attrs: { ...base, data: [], yFmt: "usd3" },
      error: "Unknown format",
      name: "bad yFmt without rows",
    },
    { attrs: { ...base, swapXY: "yes" }, error: "true or false", name: "swapXY yes" },
    {
      attrs: { ...base, brush: "period", swapXY: "true" },
      error: "drop swapXY",
      name: "brush on a horizontal bar chart",
    },
  ])("throws on $name", ({ attrs, error, kind }) => {
    expect(() => chartSpec(kind ?? "bar", attrs)).toThrow(error);
  });
});
