/**
 * The data of an axis chart, in the shape that the chart draws.
 *
 * The rows become categories along x, in data order, and one value for each
 * category in each series. Stacks and shares are as in Evidence.
 */

import type { Row } from "../types.ts";
import type { ChartSpec } from "./chart-spec.ts";
import { columnTitle } from "./titles.ts";

/** One line, area or set of bars of a chart. */
interface Series {
  /** The name in the legend and the tooltip. */
  readonly name: string;
  /** One value for each category; null is a gap. */
  readonly values: readonly (number | null)[];
}

/** The categories and series that an axis chart draws. */
interface ChartData {
  /** The x column. */
  readonly x: string;
  /** The y columns. */
  readonly y: readonly string[];
  /** The different x values, in the order they first occur in the data. */
  readonly categories: readonly unknown[];
  /** The series, in legend order. */
  readonly series: readonly Series[];
}

/** What selects the values of one series from the rows. */
interface SeriesKey {
  /** The name of the series. */
  readonly name: string;
  /** The column that holds the values. */
  readonly y: string;
  /** The value of the series column for this series, if the chart has one. */
  readonly group: string | undefined;
}

/** Read a value as a finite number, or null when it is not one. */
function toNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== "string" || value.trim() === "") {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** Make the text of an x value on the category axis; equal x values give equal text. */
function categoryKey(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return String(value ?? "null");
}

/** Make the series group of a row from the value in a column. */
function groupOf(row: Row, column: string): string {
  return String(row[column] ?? "null");
}

/** Get the column names of the rows, from the first row. */
function columnsOf(rows: readonly Row[]): string[] {
  return Object.keys(rows[0] ?? {});
}

/**
 * Find the y columns of a chart.
 *
 * Without y, each number column other than x and series is a y, as in Evidence.
 * Throws when the data has no such column.
 */
function yColumns(spec: ChartSpec, x: string): readonly string[] {
  if (spec.y !== undefined) {
    return spec.y;
  }
  const columns = columnsOf(spec.rows).filter(
    (column) =>
      column !== x &&
      column !== spec.series &&
      typeof spec.rows.find((row) => row[column] !== null)?.[column] === "number",
  );
  if (columns.length === 0) {
    throw new Error(`${spec.component}: the data has no number column to plot as y`);
  }
  return columns;
}

/** Get the different x values, in the order they first occur in the rows. */
function categoriesOf(rows: readonly Row[], x: string): unknown[] {
  const categories = new Map<string, unknown>();
  for (const row of rows) {
    const key = categoryKey(row[x]);
    if (!categories.has(key)) {
      categories.set(key, row[x]);
    }
  }
  return [...categories.values()];
}

/** Make one series for each y column, each series value, or each pair of both. */
function seriesKeys(spec: ChartSpec, y: readonly string[]): SeriesKey[] {
  const seriesColumn = spec.series;
  if (seriesColumn === undefined) {
    return y.map((column) => ({
      group: undefined,
      name: columnTitle(column),
      y: column,
    }));
  }
  const groups = [...new Set(spec.rows.map((row) => groupOf(row, seriesColumn)))];
  return groups.flatMap((group) =>
    y.map((column) => ({
      group,
      name: y.length === 1 ? group : `${group} - ${columnTitle(column)}`,
      y: column,
    })),
  );
}

/**
 * Get the values of one series.
 *
 * Rows for the same point add up. A point without a row is a gap.
 */
function seriesValues(
  spec: ChartSpec,
  categories: readonly unknown[],
  key: SeriesKey,
  x: string,
): (number | null)[] {
  const sums = new Map<string, number>();
  for (const row of spec.rows) {
    const inGroup =
      key.group === undefined || groupOf(row, spec.series ?? "") === key.group;
    const value = toNumber(row[key.y]);
    if (inGroup && value !== null) {
      const category = categoryKey(row[x]);
      sums.set(category, (sums.get(category) ?? 0) + value);
    }
  }
  return categories.map((category) => sums.get(categoryKey(category)) ?? null);
}

/** Change each gap to 0, because a stack has no gaps, as in Evidence. */
function fillGaps(series: readonly Series[]): Series[] {
  return series.map(({ name, values }) => ({
    name,
    values: values.map((value) => value ?? 0),
  }));
}

/** Change each value to its share of the category total; a zero total gives 0. */
function toShares(series: readonly Series[], length: number): Series[] {
  const totals = Array.from({ length }, (_, index) =>
    series.reduce((total, { values }) => total + (values[index] ?? 0), 0),
  );
  return series.map(({ name, values }) => ({
    name,
    values: values.map((value, index) => {
      const total = totals[index] ?? 0;
      return total === 0 ? 0 : (value ?? 0) / total;
    }),
  }));
}

/**
 * Shape the rows of a chart into categories and series.
 *
 * Give it at least one row, with columns that are checked. Throws when there is
 * no y column.
 */
function chartData(spec: ChartSpec): ChartData {
  const x = spec.x ?? columnsOf(spec.rows)[0] ?? "";
  const y = yColumns(spec, x);
  const categories = categoriesOf(spec.rows, x);
  const series = seriesKeys(spec, y).map((key) => ({
    name: key.name,
    values: seriesValues(spec, categories, key, x),
  }));
  if (spec.stacking === "none") {
    return { categories, series, x, y };
  }
  const filled = fillGaps(series);
  if (spec.stacking === "stacked100") {
    return { categories, series: toShares(filled, categories.length), x, y };
  }
  return { categories, series: filled, x, y };
}

export type { ChartData, Series };
export { categoryKey, chartData, toNumber };
