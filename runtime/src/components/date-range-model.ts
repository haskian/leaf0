/**
 * The pure part of DateRange: preset windows, the dates they select, and the text.
 *
 * The DateRange component draws the picker from it. All dates are wall-clock times.
 */

import { rangeInput, sameInput, toInputValue } from "../inputs.ts";
import type { InputValue, RangeInput } from "../types.ts";
import {
  day,
  hour,
  minute,
  parseWallTime,
  second,
  type WallFields,
  type WallTime,
  wallFields,
} from "./wall-time.ts";

const component = "DateRange";

// ---- Presets ----------------------------------------------------------------

/** The span a preset selects, both ends included. */
interface Window {
  /** The first instant inside the span. */
  readonly from: WallTime;
  /** The last instant inside the span. */
  readonly to: WallTime;
}

/** A named range in the picker menu, such as "Last 7 Days". */
interface Preset {
  /** The name the menu shows and the range label. */
  readonly label: string;
  /** The window, relative to the end of the dates. */
  readonly window: (end: WallTime) => Window;
}

/** Get the year and the month of a wall time. */
function utcParts(time: WallTime): [year: number, month: number] {
  const date = new Date(time);
  return [date.getUTCFullYear(), date.getUTCMonth()];
}

/** Get the first instant of the day of a wall time. */
function startOfDay(time: WallTime): WallTime {
  return Math.floor(time / day) * day;
}

/** Get the first instant of the month `back` months before the month of `time`. */
function monthStart(time: WallTime, back: number): WallTime {
  const [year, month] = utcParts(time);
  return Date.UTC(year, month - back, 1);
}

/** Get the last instant of the month `back` months before the month of `time`. */
function monthEnd(time: WallTime, back: number): WallTime {
  return monthStart(time, back - 1) - 1;
}

/** Get the first instant of the year `back` years before the year of `time`. */
function yearStart(time: WallTime, back: number): WallTime {
  const [year] = utcParts(time);
  return Date.UTC(year - back, 0, 1);
}

/** Get the last instant of the year `back` years before the year of `time`. */
function yearEnd(time: WallTime, back: number): WallTime {
  return yearStart(time, back - 1) - 1;
}

/**
 * Make a window of rolling hours.
 *
 * The start is left out, so "Last 1 Hour" of 5-minute samples holds 12, not 13.
 */
function lastHours(count: number): Preset["window"] {
  return (end) => ({ from: end - count * hour + 1, to: end });
}

/** Make a window of calendar days, as in Evidence: the day of the end and before. */
function lastDays(count: number): Preset["window"] {
  return (end) => ({ from: startOfDay(end) - (count - 1) * day, to: end });
}

/** Make a window of whole months before the month of the end, as in Evidence. */
function lastMonths(count: number): Preset["window"] {
  return (end) => ({ from: monthStart(end, count), to: monthEnd(end, 1) });
}

const allTimeLabel = "All Time";
const allTime: Window = {
  from: Number.NEGATIVE_INFINITY,
  to: Number.POSITIVE_INFINITY,
};

/** Evidence's presets in Evidence's order, with leaf0's hour presets first. */
const presets: readonly Preset[] = [
  { label: "Last 1 Hour", window: lastHours(1) },
  { label: "Last 6 Hours", window: lastHours(6) },
  { label: "Last 24 Hours", window: lastHours(24) },
  { label: "Last 3 Days", window: lastDays(3) },
  { label: "Last 7 Days", window: lastDays(7) },
  { label: "Last 30 Days", window: lastDays(30) },
  { label: "Last 90 Days", window: lastDays(90) },
  { label: "Last 365 Days", window: lastDays(365) },
  { label: "Last 3 Months", window: lastMonths(3) },
  { label: "Last 6 Months", window: lastMonths(6) },
  { label: "Last 12 Months", window: lastMonths(12) },
  { label: "Last Month", window: lastMonths(1) },
  {
    label: "Last Year",
    window: (end) => ({ from: yearStart(end, 1), to: yearEnd(end, 1) }),
  },
  {
    label: "Month to Date",
    window: (end) => ({ from: monthStart(end, 0), to: monthEnd(end, 0) }),
  },
  { label: "Month to Today", window: (end) => ({ from: monthStart(end, 0), to: end }) },
  {
    label: "Year to Date",
    window: (end) => ({ from: yearStart(end, 0), to: yearEnd(end, 0) }),
  },
  { label: "Year to Today", window: (end) => ({ from: yearStart(end, 0), to: end }) },
  { label: allTimeLabel, window: () => allTime },
];

/** The presets that only leaf0 has; Evidence's menu, the default, leaves them out. */
const leaf0Presets: ReadonlySet<string> = new Set([
  "Last 1 Hour",
  "Last 6 Hours",
  "Last 24 Hours",
  "Last 3 Days",
]);
/** Evidence's menu when `presetRanges` is absent: its day-based presets. */
const defaultMenu: readonly Preset[] = presets.filter(
  (preset) => !leaf0Presets.has(preset.label),
);

/**
 * Make the key that a preset name matches by.
 *
 * As in Evidence: no case, no spaces, so "last7Days" is "Last 7 Days".
 */
function presetKey(name: string): string {
  return name.toLowerCase().replaceAll(/\s+/gu, "");
}

const presetsByKey: ReadonlyMap<string, Preset> = new Map(
  presets.map((preset) => [presetKey(preset.label), preset]),
);

/** Find the preset with a name; undefined when no preset has it. */
function findPreset(name: unknown): Preset | undefined {
  return typeof name === "string" ? presetsByKey.get(presetKey(name)) : undefined;
}

/**
 * Find the preset that the attribute `attr` names.
 *
 * Throws a RangeError that lists the valid names when no preset has the name.
 */
function presetNamed(attr: string, name: unknown): Preset {
  const preset = findPreset(name);
  if (preset === undefined) {
    const valid = presets.map((each) => `'${each.label}'`).join(", ");
    throw new RangeError(
      `${component}: ${attr} "${String(name)}" is no preset range; use one of ${valid}`,
    );
  }
  return preset;
}

/** Get the menu: `presetRanges` (one name or a list) in order, else Evidence's. */
function presetMenu(presetRanges: unknown): readonly Preset[] {
  if (presetRanges === undefined || presetRanges === null) {
    return defaultMenu;
  }
  const names = Array.isArray(presetRanges) ? presetRanges : [presetRanges];
  return [...new Set(names.map((name) => presetNamed("presetRanges", name)))];
}

/** Get the preset that `defaultValue` names; without one, All Time. */
function defaultPreset(defaultValue: unknown): Preset {
  if (defaultValue === undefined || defaultValue === null || defaultValue === "") {
    return presetNamed("defaultValue", allTimeLabel);
  }
  return presetNamed("defaultValue", defaultValue);
}

// ---- Timeline ---------------------------------------------------------------

/** One date of the data. */
interface DateValue {
  /** The value as the data holds it, which the range binds as is. */
  readonly value: InputValue;
  /** The value as a wall time. */
  readonly time: WallTime;
}

/** The dates a DateRange selects from. */
interface Timeline {
  /** The dates in ascending order; empty when the range comes from `start`, `end`. */
  readonly values: readonly DateValue[];
  /** The earliest date. */
  readonly first: WallTime;
  /** The latest date. */
  readonly last: WallTime;
  /** True when the dates have a time of day: the picker then offers times. */
  readonly clock: boolean;
  /** The text between date and time when a window end is written out: "T" or " ". */
  readonly separator: string;
}

/** Get the first and the last item; undefined when there is none. */
function ends<Item>(
  items: readonly Item[],
): readonly [first: Item, last: Item] | undefined {
  const [first] = items;
  const last = items.at(-1);
  if (first === undefined || last === undefined) {
    return;
  }
  return [first, last];
}

/** Get the dates inside a window. */
function datesWithin(values: readonly DateValue[], window: Window): DateValue[] {
  return values.filter(({ time }) => time >= window.from && time <= window.to);
}

/**
 * Make the timeline of a `dates` column: date text, or Date objects from a JS cell.
 *
 * Date objects bind as ISO text. Nulls are skipped; undefined when none is left.
 * Throws a TypeError when a value is not a date.
 */
function dataTimeline(
  values: readonly unknown[],
  column: string,
): Timeline | undefined {
  const parsed = values
    .map(toInputValue)
    .filter((value) => value !== null)
    .map((value) => {
      const fields = wallFields(value);
      if (fields === undefined) {
        throw new TypeError(
          `${component}: "${String(value)}" in column ${column} is not a date (YYYY-MM-DD or YYYY-MM-DD hh:mm:ss)`,
        );
      }
      return { fields, value: String(value) };
    })
    .sort((left, right) => left.fields.time - right.fields.time);
  const bounds = ends(parsed);
  if (bounds === undefined) {
    return;
  }
  const [first, last] = bounds;
  const clock = parsed.some(({ fields }) => fields.clock);
  return {
    clock,
    first: first.fields.time,
    last: last.fields.time,
    separator: last.value.charAt("YYYY-MM-DD".length) === " " ? " " : "T",
    values: parsed.map(({ fields, value }) => ({ time: fields.time, value })),
  };
}

/**
 * Read a `start` or `end` attribute; undefined when it is absent.
 *
 * Throws a TypeError when the value is not a date.
 */
function boundOf(attr: string, value: unknown): WallFields | undefined {
  if (value === undefined || value === null || value === "") {
    return;
  }
  const fields = wallFields(String(value));
  if (fields === undefined) {
    throw new TypeError(
      `${component}: ${attr} "${String(value)}" is not a date; write YYYY-MM-DD`,
    );
  }
  return fields;
}

/** Throw a RangeError when the start is after the end. */
function checkOrder(from: WallTime, to: WallTime): void {
  if (from > to) {
    throw new RangeError(`${component}: start is after end`);
  }
}

/** The first day of the timeline when there is no data and no `start`. */
const epoch: WallTime = 0;

/**
 * Make the timeline without data, as in Evidence.
 *
 * It goes from `start`, else 1970-01-01, to `end`, else today. `today` is the reader's
 * local date as a wall time. Both ends are whole days.
 */
function boundsTimeline(start: unknown, end: unknown, today: WallTime): Timeline {
  const first = startOfDay(boundOf("start", start)?.time ?? epoch);
  const last = startOfDay(boundOf("end", end)?.time ?? today);
  checkOrder(first, last);
  return { clock: false, first, last, separator: "T", values: [] };
}

/**
 * Narrow the dates of a timeline to `start` and `end`.
 *
 * They override the data's bounds, as in Evidence. An end without a time keeps its
 * whole day. Undefined when no date is left.
 */
function withinBounds(
  timeline: Timeline,
  start: unknown,
  end: unknown,
): Timeline | undefined {
  const startFields = boundOf("start", start);
  const endFields = boundOf("end", end);
  const from = startFields?.time ?? Number.NEGATIVE_INFINITY;
  const to =
    endFields === undefined ? Number.POSITIVE_INFINITY : inclusiveEnd(endFields);
  checkOrder(from, to);
  const values = datesWithin(timeline.values, { from, to });
  const bounds = ends(values);
  if (bounds === undefined) {
    return;
  }
  return { ...timeline, first: bounds[0].time, last: bounds[1].time, values };
}

// ---- Ranges -----------------------------------------------------------------

/** Write a number with leading zeros to `width` digits. */
function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

const yearWidth = 4;

/** Write the date part of a wall time, such as "2026-12-09". */
function isoDate(date: Date): string {
  return `${pad(date.getUTCFullYear(), yearWidth)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Write the hours and minutes of a wall time, such as "07:45". */
function isoMinutes(date: Date): string {
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

/** Write a wall time as the timeline writes its dates. */
function wallText(time: WallTime, timeline: Timeline): string {
  const date = new Date(time);
  if (!timeline.clock) {
    return isoDate(date);
  }
  return `${isoDate(date)}${timeline.separator}${isoMinutes(date)}:${pad(date.getUTCSeconds())}`;
}

/**
 * Get the range of a window: the first and the last date inside it.
 *
 * So `BETWEEN :x_start AND :x_end` is exact. With no date inside, the window's own
 * ends, cut to the timeline; a window wholly outside it keeps its ends and selects
 * nothing.
 */
function windowRange(timeline: Timeline, window: Window): RangeInput {
  const inside = ends(datesWithin(timeline.values, window));
  if (inside !== undefined) {
    return rangeInput(inside[0].value, inside[1].value);
  }
  // Dates are whole days: a window that starts within a day starts the next.
  const dayFrom = timeline.clock ? window.from : startOfDay(window.from + day - 1);
  const from = Math.max(dayFrom, timeline.first);
  const to = Math.min(window.to, timeline.last);
  if (from <= to) {
    return rangeInput(wallText(from, timeline), wallText(to, timeline));
  }
  return rangeInput(wallText(window.from, timeline), wallText(window.to, timeline));
}

/** Get a preset's range, labelled with the preset's name. */
function presetRange(timeline: Timeline, preset: Preset): RangeInput {
  return {
    ...windowRange(timeline, preset.window(timeline.last)),
    label: preset.label,
  };
}

/**
 * Get the last instant of a picker value.
 *
 * A date ends with its day, a time with its minute or second.
 */
function inclusiveEnd(fields: WallFields): WallTime {
  if (!fields.clock) {
    return fields.time + day - 1;
  }
  return fields.time + (fields.seconds ? second : minute) - 1;
}

/**
 * Get the range between two picker values, in either order.
 *
 * The values are `date` or `datetime-local` text. Undefined while either value is
 * empty or is not a date.
 */
function customRange(
  timeline: Timeline,
  fromText: string,
  toText: string,
): RangeInput | undefined {
  const from = wallFields(fromText);
  const to = wallFields(toText);
  if (from === undefined || to === undefined) {
    return;
  }
  const [low, high] = from.time <= to.time ? [from, to] : [to, from];
  return windowRange(timeline, { from: low.time, to: inclusiveEnd(high) });
}

/**
 * Get the text a picker input shows for a range end.
 *
 * "2026-12-09T07:45" for `datetime-local`, "2026-12-09" for `date`. Empty when the end
 * is not a date.
 */
function pickerText(value: InputValue, clock: boolean): string {
  const time = parseWallTime(value);
  return time === undefined ? "" : timePickerText(time, clock);
}

/** Get the text a picker input shows for a wall time; with a time of day if `clock`. */
function timePickerText(time: WallTime, clock: boolean): string {
  const date = new Date(time);
  return clock ? `${isoDate(date)}T${isoMinutes(date)}` : isoDate(date);
}

/**
 * Find the preset a range shows as.
 *
 * That is the preset its label names, else the first of the menu that selects the same
 * range, All Time first. Undefined for a custom range, such as one brushed on a chart.
 */
function activePreset(
  timeline: Timeline,
  menu: readonly Preset[],
  range: RangeInput,
): Preset | undefined {
  const named = findPreset(range.label);
  const labelled = named === undefined ? [] : [named];
  const allTimeFirst = menu.filter((preset) => preset.label === allTimeLabel);
  return [...labelled, ...allTimeFirst, ...menu].find((preset) =>
    sameInput(presetRange(timeline, preset), range),
  );
}

// ---- Text -------------------------------------------------------------------

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const months = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/**
 * Write a range end for the reader.
 *
 * "Wed 9 Dec 07:45" with a time of day, "9 Dec 2026" without. The names are English
 * on purpose: Intl would format in the reader's time zone.
 */
function endText(value: InputValue, clock: boolean): string {
  const time = parseWallTime(value);
  if (time === undefined) {
    return String(value ?? "");
  }
  const date = new Date(time);
  const dayMonth = `${date.getUTCDate()} ${months[date.getUTCMonth()] ?? ""}`;
  if (!clock) {
    return `${dayMonth} ${date.getUTCFullYear()}`;
  }
  const weekday = weekdays[date.getUTCDay()] ?? "";
  return `${weekday} ${dayMonth} ${isoMinutes(date)}`;
}

/**
 * Write a range for the reader, such as "Wed 9 Dec 07:45 – Fri 11 Dec 05:35".
 *
 * It shows one end when both ends are the same.
 */
function rangeText(range: RangeInput, clock: boolean): string {
  const start = endText(range.start, clock);
  const end = endText(range.end, clock);
  return start === end ? start : `${start} – ${end}`;
}

export type { Preset, Timeline };
export {
  activePreset,
  boundsTimeline,
  customRange,
  dataTimeline,
  defaultMenu,
  defaultPreset,
  findPreset,
  pickerText,
  presetMenu,
  presetRange,
  rangeText,
  timePickerText,
  withinBounds,
};
