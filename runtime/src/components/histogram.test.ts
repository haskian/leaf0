/** Tests for the Histogram bins and figure. */

import { describe, expect, test as it } from "bun:test";
import { type Bin, histogramBins, histogramFigure } from "./histogram.ts";

// Delivery times in hours, as the gallery's deliveries query returns them.
const hours = [18.5, 22, 23.75, 26, 27.5, 31, 34.25, 36, 41.5, 47, 52, 71.5];

describe("histogramBins", () => {
  it.each<{ name: string; values: readonly number[]; expected: readonly Bin[] }>([
    { expected: [], name: "no values, no bins", values: [] },
    {
      expected: [{ count: 3, end: 24, start: 24 }],
      name: "equal values share one bin",
      values: [24, 24, 24],
    },
    {
      // 12 values: Sturges gives 5 bins over 53 hours, so a step of 20.
      expected: [
        { count: 1, end: 20, start: 0 },
        { count: 7, end: 40, start: 20 },
        { count: 3, end: 60, start: 40 },
        { count: 1, end: 80, start: 60 },
      ],
      name: "many values fall in round bins from a multiple of the step",
      values: hours,
    },
    {
      // The largest value sits on a bin edge and stays in the last bin.
      expected: [
        { count: 1, end: 0.5, start: 0 },
        { count: 1, end: 1, start: 0.5 },
        { count: 1, end: 1.5, start: 1 },
      ],
      name: "the largest value on an edge opens no extra bin",
      values: [0, 0.5, 1.5],
    },
  ])("$name", ({ values, expected }) => {
    expect(histogramBins(values)).toEqual([...expected]);
  });
});

describe("histogramFigure", () => {
  it.each([
    { data: [], name: "no rows: no plot" },
    { data: [{ hours: null }], name: "no numbers: no plot" },
  ])("$name", ({ data }) => {
    expect(histogramFigure({ data, x: "hours" }).plot).toBeUndefined();
  });

  it("throws on a missing column", () => {
    expect(() => histogramFigure({ data: [{ hours: 2 }], x: "minutes" })).toThrow(
      "Histogram: column minutes not found; available: hours",
    );
  });
});
