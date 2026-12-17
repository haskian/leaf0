/** Tests of the DataTable columns, search, sort and pages. */

import { describe, expect, test as it } from "bun:test";
import type { Child, Row } from "../types.ts";
import {
  compareValues,
  nextSort,
  pageCount,
  pageRows,
  type SortOrder,
  searchRows,
  sortRows,
  type TableColumn,
  tableColumns,
} from "./table-model.ts";

// Rows of the dashboard's top_customers query, with an empty margin.
const customers: readonly Row[] = [
  { customer: "C-104", margin: 0.31, orders: 12, revenue: 5400.5 },
  { customer: "C-017", margin: null, orders: 7, revenue: 3100 },
  { customer: "C-233", margin: -0.04, orders: 7, revenue: 900.25 },
  { customer: "C-120", margin: 0.22, orders: 3, revenue: 1200 },
];

/** Make a <Column> child with the given attributes. */
function column(child: Readonly<Record<string, unknown>>): Child {
  return { attrs: child, name: "Column" };
}

/** A case of the column test. */
interface ColumnsCase {
  /** The name of the branch that the case covers. */
  readonly name: string;
  /** The rows of the data. */
  readonly rows: readonly Row[];
  /** The <Column> children of the table. */
  readonly children: readonly Child[];
  /** The columns that the table must show. */
  readonly expected: readonly TableColumn[];
}

const columnCases: readonly ColumnsCase[] = [
  {
    children: [],
    expected: [
      { align: "left", fmt: undefined, id: "customer", title: "Customer" },
      { align: "right", fmt: undefined, id: "margin", title: "Margin" },
      { align: "right", fmt: undefined, id: "orders", title: "Orders" },
      { align: "right", fmt: undefined, id: "revenue", title: "Revenue" },
    ],
    name: "every column with titles; numbers right",
    rows: customers,
  },
  {
    children: [
      column({ fmt: "eur", id: "revenue", title: "Sales" }),
      column({ align: "center", id: "customer" }),
      column({ align: "left", id: "margin" }),
      { attrs: { value: "ignored" }, name: "DropdownOption" },
    ],
    expected: [
      { align: "right", fmt: "eur", id: "revenue", title: "Sales" },
      { align: "center", fmt: undefined, id: "customer", title: "Customer" },
      { align: "left", fmt: undefined, id: "margin", title: "Margin" },
    ],
    name: "Column children pick, order and align the columns",
    rows: customers,
  },
  {
    children: [column({ id: "anything" })],
    expected: [{ align: "left", fmt: undefined, id: "anything", title: "Anything" }],
    name: "no rows: nothing to check the ids against",
    rows: [],
  },
  { children: [], expected: [], name: "no rows, no children", rows: [] },
];

const sortCases: readonly {
  readonly name: string;
  readonly order: SortOrder | undefined;
  readonly expected: readonly string[];
}[] = [
  {
    expected: ["C-104", "C-017", "C-233", "C-120"],
    name: "no order keeps rows",
    order: undefined,
  },
  {
    expected: ["C-233", "C-120", "C-104", "C-017"],
    name: "ascending, empty last",
    order: { column: "margin", direction: "asc" },
  },
  {
    expected: ["C-104", "C-120", "C-233", "C-017"],
    name: "descending, empty still last",
    order: { column: "margin", direction: "desc" },
  },
  {
    expected: ["C-017", "C-104", "C-120", "C-233"],
    name: "text ascending",
    order: { column: "customer", direction: "asc" },
  },
];

describe("tableColumns", () => {
  it.each(columnCases)("$name", ({ rows, children, expected }) => {
    expect(tableColumns(rows, children)).toEqual([...expected]);
  });

  it.each([
    {
      children: [column({ id: "profit" })],
      error:
        "DataTable: unknown column profit; available: customer, margin, orders, revenue",
      name: "unknown id",
    },
    {
      children: [column({ title: "No id" })],
      error: 'Column: attribute "id" is required',
      name: "missing id",
    },
    {
      children: [column({ align: "middle", id: "revenue" })],
      error: 'Column: attribute "align" must be one of left, center, right',
      name: "unknown align",
    },
  ])("rejects $name", ({ children, error }) => {
    expect(() => tableColumns(customers, children)).toThrow(error);
  });
});

describe("searchRows", () => {
  const columns = tableColumns(customers, [
    column({ id: "customer" }),
    column({ id: "orders" }),
  ]);
  it.each([
    { expected: customers, name: "blank search keeps every row", search: "  " },
    {
      expected: customers.slice(2, 3),
      name: "case-insensitive text match",
      search: "c-23",
    },
    { expected: customers.slice(1, 3), name: "numbers match as text", search: "7" },
    { expected: [], name: "hidden columns do not match", search: "5400" },
  ])("$name", ({ search, expected }) => {
    expect(searchRows(customers, columns, search)).toEqual([...expected]);
  });
});

describe("sorting", () => {
  it.each(sortCases)("sortRows: $name", ({ order, expected }) => {
    expect(sortRows(customers, order).map((row) => row["customer"])).toEqual([
      ...expected,
    ]);
  });

  it.each([
    { expected: -1, left: 2, name: "numbers", right: 3 },
    {
      expected: -1,
      left: "item 2",
      name: "text compares numerically",
      right: "item 10",
    },
    { expected: -1, left: 5, name: "empty sorts last", right: null },
    { expected: 1, left: undefined, name: "empty after a value", right: "a" },
    { expected: 0, left: null, name: "two empties tie", right: undefined },
  ])("compareValues: $name", ({ left, right, expected }) => {
    expect(Math.sign(compareValues(left, right))).toBe(expected);
  });

  it.each([
    {
      current: undefined,
      expected: { column: "revenue", direction: "asc" },
      id: "revenue",
      name: "first click",
    },
    {
      current: { column: "revenue", direction: "asc" },
      expected: { column: "revenue", direction: "desc" },
      id: "revenue",
      name: "same column flips",
    },
    {
      current: { column: "revenue", direction: "desc" },
      expected: { column: "revenue", direction: "asc" },
      id: "revenue",
      name: "flips back",
    },
    {
      current: { column: "revenue", direction: "desc" },
      expected: { column: "orders", direction: "asc" },
      id: "orders",
      name: "other column starts ascending",
    },
  ] as const)("nextSort: $name", ({ current, id, expected }) => {
    expect(nextSort(current, id)).toEqual(expected);
  });
});

describe("pages", () => {
  it.each([
    {
      expected: { first: 0, page: 0, rows: customers.slice(0, 3) },
      name: "first page",
      page: 0,
    },
    {
      expected: { first: 3, page: 1, rows: customers.slice(3) },
      name: "last, partial page",
      page: 1,
    },
    {
      expected: { first: 3, page: 1, rows: customers.slice(3) },
      name: "past the end clamps",
      page: 5,
    },
    {
      expected: { first: 0, page: 0, rows: customers.slice(0, 3) },
      name: "negative clamps",
      page: -1,
    },
  ])("pageRows: $name", ({ page, expected }) => {
    expect(pageRows(customers, page, 3)).toEqual(expected);
  });

  it.each([
    { expected: 1, name: "no rows still one page", rows: 0 },
    { expected: 1, name: "exactly one page", rows: 10 },
    { expected: 2, name: "one more row, two pages", rows: 11 },
  ])("pageCount: $name", ({ rows, expected }) => {
    expect(pageCount(rows, 10)).toBe(expected);
  });
});
