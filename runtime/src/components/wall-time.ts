/**
 * Dates and timestamps as wall-clock times: the fields of the data, on a UTC calendar.
 *
 * The arithmetic never meets a time zone or a daylight saving shift, and a value never
 * moves to another hour. DateRange and the chart brush both read dates this way.
 */

/** Milliseconds on the UTC calendar, from the fields of a date or timestamp. */
type WallTime = number;

const second = 1000;
const minute = 60 * second;
const hour = 60 * minute;
const day = 24 * hour;

/**
 * Matches date text up to the milliseconds, such as "2026-12-07T00:05:00.123456+01:00".
 *
 * A zone suffix is accepted but ignored, so the value is never shifted.
 */
const wallTimePattern =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?)?(?:Z|[+-]\d{2}(?::?\d{2})?)?$/u;

/** The parsed fields of a date value. */
interface WallFields {
  /** The value as a wall time. */
  readonly time: WallTime;
  /** True when the value has a time of day. */
  readonly clock: boolean;
  /** True when the value has seconds. */
  readonly seconds: boolean;
}

/**
 * Parse date text into its fields.
 *
 * Undefined when the value is no date text or names no real day, such as "2026-02-30".
 */
function wallFields(value: unknown): WallFields | undefined {
  if (typeof value !== "string") {
    return;
  }
  const match = wallTimePattern.exec(value.trim());
  if (match === null) {
    return;
  }
  const [, year, month, date, hours, minutes, seconds, fraction] = match;
  const monthIndex = Number(month) - 1;
  const dayOfMonth = Number(date);
  const hourOfDay = Number(hours ?? 0);
  const minuteOfHour = Number(minutes ?? 0);
  const time = Date.UTC(
    Number(year),
    monthIndex,
    dayOfMonth,
    hourOfDay,
    minuteOfHour,
    Number(seconds ?? 0),
    Number((fraction ?? "0").slice(0, 3).padEnd(3, "0")),
  );
  const parsed = new Date(time);
  const real =
    parsed.getUTCMonth() === monthIndex &&
    parsed.getUTCDate() === dayOfMonth &&
    parsed.getUTCHours() === hourOfDay &&
    parsed.getUTCMinutes() === minuteOfHour;
  if (!real) {
    return;
  }
  return { clock: hours !== undefined, seconds: seconds !== undefined, time };
}

/** Parse date text into a wall time; undefined when it is not a date. */
function parseWallTime(value: unknown): WallTime | undefined {
  return wallFields(value)?.time;
}

export type { WallFields, WallTime };
export { day, hour, minute, parseWallTime, second, wallFields };
