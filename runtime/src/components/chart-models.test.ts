// biome-ignore-all lint/style/useNamingConvention: keys are the SQL column names of the gallery

/** Tests for the data models of the charts. */

import { describe, expect, test as it } from "bun:test";
import type { Row } from "../types.ts";
import { boxes } from "./box-plot.ts";
import { calendarDays } from "./calendar-heatmap.ts";
import { lightTheme } from "./chart-theme.fixture.ts";
import { withAlpha } from "./chart-theme.ts";
import { funnelStages } from "./funnel-chart.ts";
import { cellTextColor, heatScale, scaleShare } from "./heat-scale.ts";
import { heatmapCells } from "./heatmap.ts";
import { sankeyFlows } from "./sankey-diagram.ts";
import { bubbleSize } from "./xy-chart.ts";

describe("bubbleSize", () => {
  it.each([
    { expected: 4, largest: 120, name: "no size: the smallest bubble", size: null },
    { expected: 4, largest: 0, name: "all sizes zero: the smallest bubble", size: 0 },
    {
      expected: 40,
      largest: 120,
      name: "the largest size: the largest bubble",
      size: 120,
    },
    {
      expected: 20,
      largest: 120,
      name: "a quarter of the size: half the width",
      size: 30,
    },
    {
      expected: 40,
      largest: 120,
      name: "a negative size counts by magnitude",
      size: -120,
    },
    { expected: 4, largest: 120, name: "a tiny size stays visible", size: 0.01 },
  ])("$name", ({ size, largest, expected }) => {
    expect(bubbleSize(size, largest)).toBe(expected);
  });
});

describe("funnelStages", () => {
  it("keeps rows with a number, in data order", () => {
    const rows: readonly Row[] = [
      { stage: "Visits", visitors: 48_210 },
      { stage: "Product views", visitors: "21904" },
      { stage: "Carts", visitors: null },
      { stage: null, visitors: 2140 },
    ];
    expect(funnelStages(rows, "stage", "visitors")).toEqual([
      { name: "Visits", value: 48_210 },
      { name: "Product views", value: 21_904 },
      { name: "null", value: 2140 },
    ]);
  });
});

describe("heatmapCells", () => {
  it("indexes categories in data order and adds up rows of one cell", () => {
    const rows: readonly Row[] = [
      { hour: "08", orders: 12, weekday: "Mon" },
      { hour: "09", orders: 30, weekday: "Mon" },
      { hour: "08", orders: 7, weekday: "Tue" },
      { hour: "08", orders: 3, weekday: "Mon" },
      { hour: "10", orders: null, weekday: "Wed" },
    ];
    const spec = {
      max: undefined,
      min: undefined,
      value: "orders",
      valueFmt: undefined,
      valueLabels: true,
      x: "hour",
      y: "weekday",
    };
    expect(heatmapCells(rows, spec)).toEqual({
      cells: [
        [0, 0, 15],
        [1, 0, 30],
        [0, 1, 7],
      ],
      xs: ["08", "09", "10"],
      ys: ["Mon", "Tue", "Wed"],
    });
  });
});

describe("calendarDays", () => {
  it("sums each day, reads text and dates, drops rows without both, sorts by day", () => {
    const rows: readonly Row[] = [
      { day: "2026-03-02 00:00:00", orders: 41 },
      { day: "2026-03-01", orders: 38 },
      { day: "2026-03-02", orders: 4 },
      { day: null, orders: 9 },
      { day: "2026-03-03", orders: null },
    ];
    const withDate = [
      ...rows,
      { day: new Date("2026-02-28T00:00:00Z"), orders: 12 } as unknown as Row,
    ];
    expect(calendarDays(withDate, "day", "orders")).toEqual([
      { date: "2026-02-28", value: 12 },
      { date: "2026-03-01", value: 38 },
      { date: "2026-03-02", value: 45 },
    ]);
  });
});

describe("boxes", () => {
  const columns = {
    intervalBottom: "p25",
    intervalTop: "p75",
    max: "p95",
    midpoint: "median",
    min: "p05",
    name: "region",
  };
  it.each([
    {
      columns,
      expected: [{ name: "North", values: [14, 21, 26.5, 33, 48] }],
      name: "min and max end the whiskers",
      row: { median: 26.5, p05: 14, p25: 21, p75: 33, p95: 48, region: "North" },
    },
    {
      columns: { ...columns, max: undefined, min: undefined },
      expected: [{ name: "South", values: [19, 19, 24, 30, 30] }],
      name: "without min and max the whiskers end at the box",
      row: { median: 24, p25: 19, p75: 30, region: "South" },
    },
    {
      columns,
      expected: [{ name: "East", values: [18, 18, 23, 29, 29] }],
      name: "a null min or max falls back to the box",
      row: { median: 23, p05: null, p25: 18, p75: 29, p95: null, region: "East" },
    },
    {
      columns,
      expected: [],
      name: "a row without a midpoint has no box",
      row: { median: null, p05: 10, p25: 18, p75: 29, p95: 40, region: "West" },
    },
  ])("$name", ({ columns: given, row, expected }) => {
    expect(boxes([row], given)).toEqual([...expected]);
  });
});

describe("sankeyFlows", () => {
  it("adds up rows of one link and collects nodes in order", () => {
    const rows: readonly Row[] = [
      { sessions: 1200, source: "Search", target: "Web shop" },
      { sessions: 300, source: "Social", target: "Web shop" },
      { sessions: 200, source: "Search", target: "Web shop" },
      { sessions: 540, source: "Web shop", target: "Order" },
      { sessions: null, source: "Email", target: "Web shop" },
    ];
    expect(sankeyFlows(rows, "source", "target", "sessions")).toEqual({
      links: [
        { source: "Search", target: "Web shop", value: 1400 },
        { source: "Social", target: "Web shop", value: 300 },
        { source: "Web shop", target: "Order", value: 540 },
      ],
      nodes: ["Search", "Web shop", "Social", "Order"],
    });
  });
});

describe("heatScale", () => {
  it.each([
    {
      expected: { max: 1, min: 0 },
      max: undefined,
      min: undefined,
      name: "no values",
      values: [],
    },
    {
      expected: { max: 30, min: 3 },
      max: undefined,
      min: undefined,
      name: "values set the bounds",
      values: [12, 3, 30],
    },
    {
      expected: { max: 50, min: 0 },
      max: 50,
      min: 0,
      name: "given bounds win",
      values: [12, 3, 30],
    },
  ])("$name", ({ values, min, max, expected }) => {
    expect(heatScale(values, min, max)).toEqual(expected);
  });
});

describe("scaleShare and cellTextColor", () => {
  const scale = { max: 40, min: 0 };
  it.each([
    { color: lightTheme.text, name: "low end: text color", share: 0.25, value: 10 },
    { color: lightTheme.surface, name: "high end: light text", share: 1, value: 40 },
    {
      color: lightTheme.text,
      name: "below the scale clamps to 0",
      share: 0,
      value: -5,
    },
    {
      color: lightTheme.surface,
      name: "above the scale clamps to 1",
      share: 1,
      value: 90,
    },
  ])("$name", ({ value, share, color }) => {
    expect(scaleShare(scale, value)).toBe(share);
    expect(cellTextColor(lightTheme, scale, value)).toBe(color);
  });

  it("a scale of one value puts it at the top", () => {
    expect(scaleShare({ max: 7, min: 7 }, 7)).toBe(1);
  });
});

describe("withAlpha", () => {
  it.each([
    { color: "rgb(217, 119, 87)", expected: "rgba(217, 119, 87, 0.16)", name: "rgb" },
    {
      color: "rgba(217, 119, 87, 0.5)",
      expected: "rgba(217, 119, 87, 0.16)",
      name: "rgba",
    },
    { color: "#d97757", expected: "#d97757", name: "other colors stay" },
  ])("$name", ({ color, expected }) => {
    expect(withAlpha(color, 0.16)).toBe(expected);
  });
});
