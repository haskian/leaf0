/** Tests for the presets, timelines, ranges and text of DateRange. */

import { describe, expect, test as it } from "bun:test";
import { rangeInput } from "../inputs.ts";
import type { RangeInput } from "../types.ts";
import {
  activePreset,
  boundsTimeline,
  customRange,
  dataTimeline,
  defaultMenu,
  defaultPreset,
  findPreset,
  type Preset,
  pickerText,
  presetMenu,
  presetRange,
  rangeText,
  type Timeline,
  withinBounds,
} from "./date-range-model.ts";

const minute = 60_000;
const day = 86_400_000;

/**
 * Make the monitoring example's `timeline` query: a week of 5-minute timestamps.
 *
 * They are as the build stores them, from 2026-12-07T00:00:00 to 2026-12-13T23:55:00.
 */
function fiveMinuteWeek(): string[] {
  const start = Date.UTC(2026, 11, 7);
  return Array.from({ length: 7 * 288 }, (_, step) =>
    new Date(start + step * 5 * minute)
      .toISOString()
      .slice(0, "YYYY-MM-DDThh:mm:ss".length),
  );
}

/** Make one date a day, from 2025-10-15 to 2026-03-10. */
function dailyDates(): string[] {
  const start = Date.UTC(2025, 9, 15);
  const end = Date.UTC(2026, 2, 10);
  return Array.from({ length: (end - start) / day + 1 }, (_, step) =>
    new Date(start + step * day).toISOString().slice(0, "YYYY-MM-DD".length),
  );
}

/** Make the timeline of date values; throws when it has no dates. */
function timelineOf(values: readonly unknown[]): Timeline {
  const timeline = dataTimeline(values, "ts");
  if (timeline === undefined) {
    throw new Error("no timeline");
  }
  return timeline;
}

/** Find a preset by name; throws when no preset has it. */
function preset(name: string): Preset {
  const found = findPreset(name);
  if (found === undefined) {
    throw new Error(`no preset ${name}`);
  }
  return found;
}

const week = timelineOf(fiveMinuteWeek());
const daily = timelineOf(dailyDates());

describe("presetMenu", () => {
  const evidenceMenu = [
    "Last 7 Days",
    "Last 30 Days",
    "Last 90 Days",
    "Last 365 Days",
    "Last 3 Months",
    "Last 6 Months",
    "Last 12 Months",
    "Last Month",
    "Last Year",
    "Month to Date",
    "Month to Today",
    "Year to Date",
    "Year to Today",
    "All Time",
  ];
  it.each<{ name: string; presetRanges: unknown; expected: readonly string[] }>([
    {
      expected: evidenceMenu,
      name: "absent: Evidence's default list",
      presetRanges: undefined,
    },
    { expected: ["Last 7 Days"], name: "one name", presetRanges: "Last 7 Days" },
    {
      expected: ["Last 24 Hours", "Last 3 Days", "All Time"],
      name: "a list keeps its order",
      presetRanges: ["Last 24 Hours", "Last 3 Days", "All Time"],
    },
    {
      expected: ["Last 7 Days", "Year to Date", "Last 1 Hour"],
      name: "case, spaces and camelCase match",
      presetRanges: ["last7Days", "  YEAR TO date ", "Last1Hour"],
    },
    {
      expected: ["All Time"],
      name: "a repeated name shows once",
      presetRanges: ["All Time", "allTime"],
    },
  ])("$name", ({ presetRanges, expected }) => {
    expect(presetMenu(presetRanges).map(({ label }) => label)).toEqual([...expected]);
  });

  it("an unknown name lists the valid ones", () => {
    expect(() => presetMenu(["Last 7 Days", "Last Fortnight"])).toThrow(
      `presetRanges "Last Fortnight" is no preset range; use one of 'Last 1 Hour', 'Last 6 Hours'`,
    );
  });

  it("the default list has no hour presets", () => {
    expect(defaultMenu.map(({ label }) => label)).toEqual(evidenceMenu);
  });
});

describe("defaultPreset", () => {
  it.each<{ name: string; defaultValue: unknown; expected: string }>([
    { defaultValue: undefined, expected: "All Time", name: "absent: All Time" },
    { defaultValue: "", expected: "All Time", name: "empty: All Time" },
    { defaultValue: "last24Hours", expected: "Last 24 Hours", name: "camelCase name" },
  ])("$name", ({ defaultValue, expected }) => {
    expect(defaultPreset(defaultValue).label).toBe(expected);
  });

  it("an unknown name fails", () => {
    expect(() => defaultPreset("Yesterday")).toThrow(
      'defaultValue "Yesterday" is no preset range',
    );
  });
});

describe("dataTimeline", () => {
  it.each<{
    name: string;
    values: readonly unknown[];
    expected: Omit<Timeline, "values"> | undefined;
  }>([
    { expected: undefined, name: "no rows", values: [] },
    { expected: undefined, name: "only nulls", values: [null, null] },
    {
      expected: {
        clock: false,
        first: Date.UTC(2026, 2, 2),
        last: Date.UTC(2026, 2, 2),
        separator: "T",
      },
      name: "one date",
      values: ["2026-03-02"],
    },
    {
      expected: {
        clock: true,
        first: Date.UTC(2026, 11, 7, 0, 5),
        last: Date.UTC(2026, 11, 9, 7, 45),
        separator: " ",
      },
      name: "timestamps out of order, with a space and nulls",
      values: ["2026-12-09 07:45", null, "2026-12-07 00:05", "2026-12-08 12:00"],
    },
    {
      expected: {
        clock: true,
        first: Date.UTC(2026, 11, 7, 23, 30),
        last: Date.UTC(2026, 11, 7, 23, 30),
        separator: "T",
      },
      name: "a zone suffix never shifts the wall clock",
      values: ["2026-12-07T23:30:00.000Z"],
    },
  ])("$name", ({ values, expected }) => {
    const timeline = dataTimeline(values, "ts");
    const summary = timeline && {
      clock: timeline.clock,
      first: timeline.first,
      last: timeline.last,
      separator: timeline.separator,
    };
    expect(summary).toEqual(expected);
  });

  it.each(["soon", "2026-02-30", "2026-03-02 and more"])("%p is no date", (text) => {
    expect(() => dataTimeline(["2026-03-02", text], "day")).toThrow(
      `"${text}" in column day is not a date`,
    );
  });

  it("Date objects from a JS cell bind as ISO text", () => {
    const timeline = dataTimeline([new Date(Date.UTC(2026, 2, 2, 9, 30))], "day");
    expect(timeline?.values).toEqual([
      { time: Date.UTC(2026, 2, 2, 9, 30), value: "2026-03-02T09:30:00.000Z" },
    ]);
  });
});

describe("withinBounds", () => {
  it.each<{
    name: string;
    start: unknown;
    end: unknown;
    expected: [string, string] | undefined;
  }>([
    {
      end: undefined,
      expected: ["2025-10-15", "2026-03-10"],
      name: "no bounds",
      start: undefined,
    },
    {
      end: "2026-01-31",
      expected: ["2025-12-01", "2026-01-31"],
      name: "start and end narrow the dates",
      start: "2025-12-01",
    },
    {
      end: "2024-12-31",
      expected: undefined,
      name: "no date left",
      start: "2024-01-01",
    },
  ])("$name", ({ start, end, expected }) => {
    const timeline = withinBounds(daily, start, end);
    const ends = timeline && [timeline.values[0]?.value, timeline.values.at(-1)?.value];
    expect(ends).toEqual(expected);
  });

  it("bounds with a time keep it", () => {
    const timeline = withinBounds(week, "2026-12-13T12:00", "2026-12-13T12:30");
    const ends = timeline && [timeline.values[0]?.value, timeline.values.at(-1)?.value];
    expect(ends).toEqual(["2026-12-13T12:00:00", "2026-12-13T12:30:00"]);
  });

  it("start after end fails", () => {
    expect(() => withinBounds(daily, "2026-01-31", "2025-12-01")).toThrow(
      "DateRange: start is after end",
    );
  });
});

describe("presetRange", () => {
  it.each<{
    name: string;
    timeline: Timeline;
    preset: string;
    expected: [string, string];
  }>([
    {
      expected: ["2026-12-13T23:00:00", "2026-12-13T23:55:00"],
      name: "hours: rolling, the start left out",
      preset: "Last 1 Hour",
      timeline: week,
    },
    {
      expected: ["2026-12-13T00:00:00", "2026-12-13T23:55:00"],
      name: "24 hours of 5-minute samples",
      preset: "Last 24 Hours",
      timeline: week,
    },
    {
      expected: ["2026-12-11T00:00:00", "2026-12-13T23:55:00"],
      name: "days: calendar days up to the end",
      preset: "Last 3 Days",
      timeline: week,
    },
    {
      expected: ["2026-12-07T00:00:00", "2026-12-13T23:55:00"],
      name: "all time: the first and the last date",
      preset: "All Time",
      timeline: week,
    },
    {
      expected: ["2026-02-09", "2026-03-10"],
      name: "Last 30 Days of dates",
      preset: "Last 30 Days",
      timeline: daily,
    },
    {
      expected: ["2026-03-10", "2026-03-10"],
      name: "hours of dates: the end's day alone",
      preset: "Last 24 Hours",
      timeline: daily,
    },
    {
      expected: ["2025-12-01", "2026-02-28"],
      name: "months: whole months before the end's month",
      preset: "Last 3 Months",
      timeline: daily,
    },
    {
      expected: ["2025-10-15", "2026-02-28"],
      name: "months reaching before the data: the first date inside",
      preset: "Last 12 Months",
      timeline: daily,
    },
    {
      expected: ["2026-02-01", "2026-02-28"],
      name: "Last Month",
      preset: "Last Month",
      timeline: daily,
    },
    {
      expected: ["2025-10-15", "2025-12-31"],
      name: "Last Year",
      preset: "Last Year",
      timeline: daily,
    },
    {
      expected: ["2026-03-01", "2026-03-10"],
      name: "Month to Date",
      preset: "Month to Date",
      timeline: daily,
    },
    {
      expected: ["2026-03-01", "2026-03-10"],
      name: "Month to Today",
      preset: "Month to Today",
      timeline: daily,
    },
    {
      expected: ["2026-01-01", "2026-03-10"],
      name: "Year to Date",
      preset: "Year to Date",
      timeline: daily,
    },
    {
      expected: ["2026-01-01", "2026-03-10"],
      name: "Year to Today",
      preset: "Year to Today",
      timeline: daily,
    },
    {
      expected: ["2026-03-02", "2026-03-02"],
      name: "one date: both ends on it",
      preset: "Last 7 Days",
      timeline: timelineOf(["2026-03-02"]),
    },
    {
      expected: ["2026-02-01", "2026-02-28"],
      name: "no date inside: the window's own ends, which select nothing",
      preset: "Last Month",
      timeline: timelineOf(["2026-03-01", "2026-03-10"]),
    },
    {
      expected: ["2026-11-01 00:00:00", "2026-11-30 23:59:59"],
      name: "no timestamp inside: the ends written as the data writes them",
      preset: "Last Month",
      timeline: timelineOf(["2026-12-07 00:00", "2026-12-13 23:55"]),
    },
    {
      expected: ["2019-12-25", "2019-12-31"],
      name: "without data: relative to end",
      preset: "Last 7 Days",
      timeline: boundsTimeline("2019-01-01", "2019-12-31", 0),
    },
    {
      expected: ["2019-12-31", "2019-12-31"],
      name: "without data, an hour preset: the end's day",
      preset: "Last 1 Hour",
      timeline: boundsTimeline("2019-01-01", "2019-12-31", 0),
    },
    {
      expected: ["2019-01-01", "2019-12-31"],
      name: "without data, a window past the bounds: cut to them",
      preset: "Year to Date",
      timeline: boundsTimeline("2019-01-01", "2019-12-31", 0),
    },
    {
      expected: ["2018-01-01", "2018-12-31"],
      name: "without data, a window wholly outside: its own ends",
      preset: "Last Year",
      timeline: boundsTimeline("2019-01-01", "2019-12-31", 0),
    },
    {
      expected: ["1970-01-01", "2026-12-16"],
      name: "without data or bounds: 1970 to today, as Evidence",
      preset: "All Time",
      timeline: boundsTimeline(undefined, undefined, Date.UTC(2026, 11, 16)),
    },
  ])("$name", ({ timeline, preset: name, expected }) => {
    expect(presetRange(timeline, preset(name))).toEqual({
      ...rangeInput(...expected),
      label: preset(name).label,
    });
  });

  it("start after end fails, so no range binds NaN text", () => {
    expect(() => boundsTimeline("2030-01-01", undefined, 0)).toThrow(
      "DateRange: start is after end",
    );
  });

  it("a bound that is no date fails", () => {
    expect(() => boundsTimeline("01/02/2019", undefined, 0)).toThrow(
      'start "01/02/2019" is not a date; write YYYY-MM-DD',
    );
  });
});

describe("activePreset", () => {
  const menu = presetMenu(["Last 24 Hours", "Last 7 Days", "All Time"]);
  const lastDay = presetRange(week, preset("Last 24 Hours"));
  const whole = presetRange(week, preset("All Time"));
  it.each<{ name: string; range: RangeInput; expected: string | undefined }>([
    { expected: "Last 24 Hours", name: "the preset the label names", range: lastDay },
    {
      expected: "Last 7 Days",
      name: "the label names one of two presets that share the range",
      range: { ...whole, label: "Last 7 Days" },
    },
    {
      expected: "All Time",
      name: "a brushed whole extent: All Time first",
      range: rangeInput("2026-12-07T00:00:00", "2026-12-13T23:55:00"),
    },
    {
      expected: "Last 24 Hours",
      name: "a brushed range that equals a preset",
      range: rangeInput("2026-12-13T00:00:00", "2026-12-13T23:55:00"),
    },
    {
      expected: undefined,
      name: "a custom range",
      range: rangeInput("2026-12-09T07:45:00", "2026-12-11T05:35:00"),
    },
  ])("$name", ({ range, expected }) => {
    expect(activePreset(week, menu, range)?.label).toBe(expected);
  });
});

describe("customRange", () => {
  it.each<{
    name: string;
    timeline: Timeline;
    from: string;
    to: string;
    expected: RangeInput | undefined;
  }>([
    {
      expected: rangeInput("2026-12-09T07:45:00", "2026-12-11T05:35:00"),
      from: "2026-12-09T07:45",
      name: "datetime-local values: the samples inside, the end minute included",
      timeline: week,
      to: "2026-12-11T05:35",
    },
    {
      expected: rangeInput("2026-12-09T07:45:00", "2026-12-11T05:35:00"),
      from: "2026-12-11T05:35",
      name: "either order",
      timeline: week,
      to: "2026-12-09T07:45",
    },
    {
      expected: rangeInput("2026-01-05", "2026-01-09"),
      from: "2026-01-05",
      name: "date values: whole days",
      timeline: daily,
      to: "2026-01-09",
    },
    {
      expected: rangeInput("2026-12-09T07:41:00", "2026-12-09T07:44:59"),
      from: "2026-12-09T07:41",
      name: "no sample inside: the picked ends, the end minute included",
      timeline: week,
      to: "2026-12-09T07:44",
    },
    {
      expected: undefined,
      from: "",
      name: "an empty input",
      timeline: week,
      to: "2026-12-09T07:44",
    },
  ])("$name", ({ timeline, from, to, expected }) => {
    expect(customRange(timeline, from, to)).toEqual(expected);
  });
});

describe("rangeText", () => {
  it.each<{ name: string; range: RangeInput; clock: boolean; expected: string }>([
    {
      clock: true,
      expected: "Wed 9 Dec 07:45 – Fri 11 Dec 05:35",
      name: "timestamps: weekday, day, month and time",
      range: rangeInput("2026-12-09T07:45:00", "2026-12-11T05:35:00"),
    },
    {
      clock: false,
      expected: "2 Mar 2026 – 31 May 2026",
      name: "dates: day, month and year",
      range: rangeInput("2026-03-02", "2026-05-31"),
    },
    {
      clock: false,
      expected: "2 Mar 2026",
      name: "the same day at both ends",
      range: rangeInput("2026-03-02", "2026-03-02"),
    },
    {
      clock: true,
      expected: "soon – Wed 9 Dec 07:45",
      name: "an end that is no date stays as it is",
      range: rangeInput("soon", "2026-12-09 07:45"),
    },
  ])("$name", ({ range, clock, expected }) => {
    expect(rangeText(range, clock)).toBe(expected);
  });
});

describe("pickerText", () => {
  it.each<{ name: string; value: string | null; clock: boolean; expected: string }>([
    {
      clock: true,
      expected: "2026-12-09T07:45",
      name: "datetime-local",
      value: "2026-12-09 07:45:30",
    },
    { clock: false, expected: "2026-12-09", name: "date", value: "2026-12-09" },
    { clock: false, expected: "", name: "unset", value: null },
  ])("$name", ({ value, clock, expected }) => {
    expect(pickerText(value, clock)).toBe(expected);
  });
});
