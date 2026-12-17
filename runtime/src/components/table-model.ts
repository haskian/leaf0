/**
 * The pure part of DataTable: the columns from <Column> children or the data,
 * and the search, sort and pages of the rows.
 */

import type { Child, Row } from "../types.ts";
import { enumAttr, requiredText, textAttr, withDefaults } from "./attrs.ts";
import { columnTitle } from "./titles.ts";

const component = "DataTable";
/** The text alignments that a column accepts. */
const aligns = ["left", "center", "right"] as const;

/** The text alignment of a column. */
type Align = (typeof aligns)[number];
/** The direction of a sort: ascending or descending. */
type SortDirection = "asc" | "desc";

/** A column that the table shows. */
interface TableColumn {
  /** The data column that holds the cell values. */
  readonly id: string;
  /** The header text. */
  readonly title: string;
  /** The text alignment of the header and the cells. */
  readonly align: Align;
  /** The format of the cell values. */
  readonly fmt: string | undefined;
}

/** The column that sorts the rows, and the direction. */
interface SortOrder {
  /** The data column that sorts the rows. */
  readonly column: string;
  /** The direction of the sort. */
  readonly direction: SortDirection;
}

/** The rows of one page, and where the page sits. */
interface Page {
  /** The rows on the page. */
  readonly rows: Row[];
  /** The index of the page, clamped into the pages there are. */
  readonly page: number;
  /** The index of the first row on the page. */
  readonly first: number;
}

/** The sign that each direction gives to a comparison. */
const directionSign: Readonly<Record<SortDirection, number>> = { asc: 1, desc: -1 };

/** Tell if a value is null or undefined. */
function isEmpty(value: unknown): boolean {
  return value === null || value === undefined;
}

/**
 * Tell if a column is numeric: it has a value, and each value that is not empty is a
 * number.
 */
function isNumericColumn(rows: readonly Row[], id: string): boolean {
  const values = rows.map((row) => row[id]).filter((value) => !isEmpty(value));
  return values.length > 0 && values.every((value) => typeof value === "number");
}

/** Pick the alignment of a column without one: numbers align right, as in Evidence. */
function defaultAlign(rows: readonly Row[], id: string): Align {
  if (isNumericColumn(rows, id)) {
    return "right";
  }
  return "left";
}

/**
 * Make a column from the attributes of a <Column>.
 *
 * Throws when `id` is missing or `align` has a wrong value.
 */
function columnFromAttrs(
  rows: readonly Row[],
  given: Readonly<Record<string, unknown>>,
): TableColumn {
  const attrs = withDefaults("Column", given);
  const id = requiredText("Column", attrs, "id");
  return {
    align: enumAttr("Column", attrs, "align", aligns) ?? defaultAlign(rows, id),
    fmt: textAttr(attrs, "fmt"),
    id,
    title: textAttr(attrs, "title") ?? columnTitle(id),
  };
}

/**
 * Find the columns to show.
 *
 * <Column> children pick and order the columns; without them each data column
 * shows. Throws when a <Column> names a column that is not in the rows.
 */
function tableColumns(rows: readonly Row[], children: readonly Child[]): TableColumn[] {
  const available = Object.keys(rows[0] ?? {});
  const columns = children.filter((child) => child.name === "Column");
  if (columns.length === 0) {
    return available.map((id) => columnFromAttrs(rows, { id }));
  }
  const picked = columns.map((child) => columnFromAttrs(rows, child.attrs));
  const unknown = picked.filter(({ id }) => rows.length > 0 && !available.includes(id));
  if (unknown.length > 0) {
    throw new Error(
      `${component}: unknown column ${unknown.map(({ id }) => id).join(", ")}; available: ${available.join(", ")}`,
    );
  }
  return picked;
}

/**
 * Keep the rows where a shown column holds the search text, with no match on letter
 * case.
 */
function searchRows(
  rows: readonly Row[],
  columns: readonly TableColumn[],
  search: string,
): Row[] {
  const needle = search.trim().toLowerCase();
  if (needle === "") {
    return [...rows];
  }
  return rows.filter((row) =>
    columns.some(({ id }) =>
      String(row[id] ?? "")
        .toLowerCase()
        .includes(needle),
    ),
  );
}

/** Compare two cell values; empty values sort last, so they never lead. */
function compareValues(left: unknown, right: unknown): number {
  const leftEmpty = isEmpty(left);
  const rightEmpty = isEmpty(right);
  if (leftEmpty || rightEmpty) {
    return Number(leftEmpty) - Number(rightEmpty);
  }
  if (typeof left === "number" && typeof right === "number") {
    return left - right;
  }
  return String(left).localeCompare(String(right), undefined, { numeric: true });
}

/**
 * Sort the rows by a column; the sort is stable, and empty values stay last in both
 * directions.
 */
function sortRows(rows: readonly Row[], order: SortOrder | undefined): Row[] {
  if (order === undefined) {
    return [...rows];
  }
  const { column, direction } = order;
  return rows.toSorted((left, right) => {
    const comparison = compareValues(left[column], right[column]);
    if (isEmpty(left[column]) || isEmpty(right[column])) {
      return comparison;
    }
    return directionSign[direction] * comparison;
  });
}

/**
 * Find the sort after a header click: a new column sorts ascending, the same column
 * flips.
 */
function nextSort(current: SortOrder | undefined, column: string): SortOrder {
  if (current?.column === column && current.direction === "asc") {
    return { column, direction: "desc" };
  }
  return { column, direction: "asc" };
}

/** Count the pages that the rows fill; there is always at least one page. */
function pageCount(rowCount: number, pageSize: number): number {
  return Math.max(1, Math.ceil(rowCount / pageSize));
}

/**
 * Get the rows of a page; a page past the end, as after a search, gives the last page.
 */
function pageRows(rows: readonly Row[], page: number, pageSize: number): Page {
  const last = pageCount(rows.length, pageSize) - 1;
  const clamped = Math.min(Math.max(page, 0), last);
  const first = clamped * pageSize;
  return { first, page: clamped, rows: rows.slice(first, first + pageSize) };
}

export type { Align, Page, SortOrder, TableColumn };
export {
  compareValues,
  isNumericColumn,
  nextSort,
  pageCount,
  pageRows,
  searchRows,
  sortRows,
  tableColumns,
};
