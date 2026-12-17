/** Tests for the brushed range of a chart and the pixels of its band. */

import { describe, expect, test as it } from "bun:test";
import { rangeInput, unsetRange } from "../inputs.ts";
import type { InputState, RangeInput } from "../types.ts";
import {
  type BandPixels,
  type BandRect,
  bandPixels,
  bandRects,
  extentRange,
  type IndexRange,
  indexRange,
  isNarrowed,
  plotSpan,
  type Span,
  selectedIndices,
} from "./brush-range.ts";
import type { BrushColors } from "./chart-theme.ts";

// x values of a daily revenue chart, as the SQL rows bring them.
const days = ["2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05", "2026-03-06"];
const colors: BrushColors = {
  band: "rgba(42, 157, 143, 0.12)",
  dim: "rgba(255, 254, 251, 0.6)",
  edge: "rgba(42, 157, 143, 0.55)",
};

describe("extentRange", () => {
  it.each<{ name: string; categories: readonly unknown[]; expected: RangeInput }>([
    { categories: [], expected: unsetRange, name: "no rows: unset" },
    {
      categories: ["2026-03-02"],
      expected: {
        end: "2026-03-02",
        label: "2026-03-02",
        start: "2026-03-02",
        value: null,
      },
      name: "one row: both ends on it",
    },
    {
      categories: days,
      expected: {
        end: "2026-03-06",
        label: "2026-03-02 – 2026-03-06",
        start: "2026-03-02",
        value: null,
      },
      name: "many rows: first and last x",
    },
    {
      categories: [2026, 2025, 2024],
      expected: rangeInput(2026, 2024),
      name: "data order, not sorted order",
    },
  ])("$name", ({ categories, expected }) => {
    expect(extentRange(categories)).toEqual(expected);
  });
});

describe("indexRange", () => {
  it.each<{ name: string; from: number; to: number; expected: RangeInput }>([
    {
      expected: rangeInput("2026-03-03", "2026-03-05"),
      from: 1,
      name: "left to right",
      to: 3,
    },
    {
      expected: rangeInput("2026-03-03", "2026-03-05"),
      from: 3,
      name: "right to left",
      to: 1,
    },
    { expected: rangeInput("2026-03-04", "2026-03-04"), from: 2, name: "one x", to: 2 },
    {
      expected: rangeInput("2026-03-02", "2026-03-06"),
      from: -3,
      name: "past both ends: clamped",
      to: 9,
    },
    {
      expected: rangeInput("2026-03-03", "2026-03-05"),
      from: 0.6,
      name: "rounded",
      to: 3.4,
    },
  ])("$name", ({ from, to, expected }) => {
    expect(indexRange(days, from, to)).toEqual(expected);
  });
});

describe("selectedIndices", () => {
  it.each<{
    name: string;
    state: InputState | undefined;
    expected: IndexRange | undefined;
  }>([
    { expected: undefined, name: "not declared", state: undefined },
    { expected: undefined, name: "a value input", state: { label: "x", value: "x" } },
    { expected: undefined, name: "unset", state: unsetRange },
    {
      expected: [1, 3],
      name: "inside the data",
      state: rangeInput("2026-03-03", "2026-03-05"),
    },
    {
      expected: [1, 4],
      name: "an end not in the data: the dates inside",
      state: rangeInput("2026-03-03", "2026-04-30"),
    },
    {
      expected: [2, 3],
      name: "timestamps between the days: the days inside",
      state: rangeInput("2026-03-03T12:00:00", "2026-03-05T06:00:00"),
    },
    {
      expected: undefined,
      name: "no date inside",
      state: rangeInput("2026-04-01", "2026-04-30"),
    },
    {
      expected: undefined,
      name: "ends that are no dates",
      state: rangeInput("North", "West"),
    },
    {
      expected: undefined,
      name: "start after end",
      state: rangeInput("2026-03-05", "2026-03-03"),
    },
  ])("$name", ({ state, expected }) => {
    expect(selectedIndices(days, state)).toEqual(expected);
  });

  it("descending data: the days inside, not the whole chart", () => {
    const state = rangeInput("2026-03-03T12:00:00", "2026-03-05T06:00:00");
    expect(selectedIndices(days.toReversed(), state)).toEqual([1, 2]);
  });
});

describe("isNarrowed", () => {
  it.each<{ name: string; state: InputState | undefined; narrowed: boolean }>([
    { name: "not declared", narrowed: false, state: undefined },
    { name: "a value input", narrowed: false, state: { label: "x", value: "x" } },
    { name: "unset", narrowed: false, state: unsetRange },
    { name: "cleared to the whole extent", narrowed: false, state: extentRange(days) },
    {
      name: "a brushed range",
      narrowed: true,
      state: rangeInput("2026-03-03", "2026-03-05"),
    },
    {
      name: "wider than the data, such as All Time over finer dates",
      narrowed: false,
      state: rangeInput("2026-03-02T00:00:00", "2026-03-06T23:55:00"),
    },
    {
      name: "a range the data no longer holds",
      narrowed: true,
      state: rangeInput("2026-01-01", "2026-01-31"),
    },
  ])("$name", ({ state, narrowed }) => {
    expect(isNarrowed(days, state)).toBe(narrowed);
  });
});

/** Get the pixel x of five categories 100 pixels apart, from x = 40. */
function pixelOf(index: number): number {
  return 40 + index * 100;
}

describe("bandPixels", () => {
  it.each<{
    name: string;
    indices: IndexRange;
    count: number;
    categoryBands: boolean;
    expected: ReturnType<typeof bandPixels>;
  }>([
    {
      categoryBands: false,
      count: 5,
      expected: { band: [90, 390], plot: [40, 440] },
      indices: [1, 3],
      name: "line: half a step past each selected point",
    },
    {
      categoryBands: false,
      count: 5,
      expected: { band: [40, 440], plot: [40, 440] },
      indices: [0, 4],
      name: "line: the plot ends at the first and last point",
    },
    {
      categoryBands: true,
      count: 5,
      expected: { band: [-10, 90], plot: [-10, 490] },
      indices: [0, 0],
      name: "bar: whole bands, the plot half a step past the ends",
    },
    {
      categoryBands: true,
      count: 1,
      expected: { band: [40, 40], plot: [40, 40] },
      indices: [0, 0],
      name: "one category: no width",
    },
  ])("$name", ({ indices, count, categoryBands, expected }) => {
    expect(bandPixels(indices, count, pixelOf, categoryBands)).toEqual(expected);
  });
});

describe("plotSpan", () => {
  it.each<{
    name: string;
    inside: (y: number) => boolean;
    height: number;
    expected: Span | undefined;
  }>([
    {
      expected: [12, 252],
      height: 300,
      inside: (y) => y >= 12 && y <= 252,
      name: "a plot across the middle",
    },
    {
      expected: [10, 40],
      height: 300,
      inside: (y) => y >= 10 && y <= 40,
      name: "a short plot away from the middle: probes find it",
    },
    {
      expected: [0, 300],
      height: 300,
      inside: (y) => y >= 0 && y <= 300,
      name: "a plot over the whole height",
    },
    { expected: undefined, height: 300, inside: () => false, name: "no plot" },
  ])("$name", ({ inside, height, expected }) => {
    expect(plotSpan(inside, height)).toEqual(expected);
  });
});

describe("bandRects", () => {
  const span: Span = [12, 252];
  const band = { fill: colors.band, height: 240, stroke: colors.edge, y: 12 };
  const dim = { fill: colors.dim, height: 240, y: 12 };

  it.each<{ name: string; pixels: BandPixels; expected: BandRect[] }>([
    {
      expected: [
        { ...dim, width: 50, x: 40 },
        { ...dim, width: 50, x: 390 },
        { ...band, width: 300, x: 90 },
      ],
      name: "dims both sides of a band inside the plot",
      pixels: { band: [90, 390], plot: [40, 440] },
    },
    {
      expected: [{ ...band, width: 400, x: 40 }],
      name: "no dim beside a band over the whole plot",
      pixels: { band: [40, 440], plot: [40, 440] },
    },
  ])("$name", ({ pixels, expected }) => {
    expect(bandRects(pixels, span, colors)).toEqual(expected);
  });
});
