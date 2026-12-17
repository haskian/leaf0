/** Tests for the timeline that a DateRange reads from its attributes. */

import { describe, expect, test as it } from "bun:test";
import type { Row } from "../types.ts";
import { dateRangeTimeline } from "./date-range.ts";

// Rows of the monitoring example's `timeline` query.
const timeline: readonly Row[] = [
  { ts: "2026-12-07T00:00:00" },
  { ts: "2026-12-10T12:00:00" },
  { ts: "2026-12-13T23:55:00" },
];
const today = Date.UTC(2026, 11, 16);

describe("dateRangeTimeline", () => {
  it.each<{
    name: string;
    attrs: Readonly<Record<string, unknown>>;
    expected: [first: string, last: string] | undefined;
  }>([
    {
      attrs: { data: timeline, dates: "ts" },
      expected: ["2026-12-07T00:00:00.000Z", "2026-12-13T23:55:00.000Z"],
      name: "data: its first and last date",
    },
    {
      attrs: { data: timeline, dates: "ts", start: "2026-12-08" },
      expected: ["2026-12-10T12:00:00.000Z", "2026-12-13T23:55:00.000Z"],
      name: "data and start: the dates from start on",
    },
    {
      attrs: { data: [], dates: "ts" },
      expected: undefined,
      name: "data without rows",
    },
    {
      attrs: { end: "2019-12-31", start: "2019-01-01" },
      expected: ["2019-01-01T00:00:00.000Z", "2019-12-31T00:00:00.000Z"],
      name: "no data: start and end",
    },
    {
      attrs: {},
      expected: ["1970-01-01T00:00:00.000Z", "2026-12-16T00:00:00.000Z"],
      name: "no data, no bounds: 1970 to today",
    },
  ])("$name", ({ attrs, expected }) => {
    const result = dateRangeTimeline(attrs, today);
    const ends = result && [
      new Date(result.first).toISOString(),
      new Date(result.last).toISOString(),
    ];
    expect(ends).toEqual(expected);
  });

  it.each<{ name: string; attrs: Readonly<Record<string, unknown>>; message: string }>([
    {
      attrs: { dates: "ts" },
      message: "DateRange: data is required to read the ts column",
      name: "dates without data",
    },
    {
      attrs: { data: timeline },
      message: 'DateRange: attribute "dates" is required',
      name: "data without dates",
    },
    {
      attrs: { data: timeline, dates: "day" },
      message: "DateRange: column day not found; available: ts",
      name: "a dates column not in the data",
    },
  ])("$name fails", ({ attrs, message }) => {
    expect(() => dateRangeTimeline(attrs, today)).toThrow(message);
  });
});
