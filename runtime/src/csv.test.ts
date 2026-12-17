/** Tests of the CSV writer. */

import { describe, expect, test as it } from "bun:test";
import type { SqlValue } from "sql.js";
import { csvField, toCsv } from "./csv.ts";
import type { Table } from "./database.ts";

/** A value and the CSV field that it must become. */
interface FieldCase {
  /** The name of the case. */
  readonly name: string;
  /** The value from the database. */
  readonly value: SqlValue;
  /** The CSV field. */
  readonly field: string;
}

const fieldCases: readonly FieldCase[] = [
  { name: "plain text stays bare", value: "North", field: "North" },
  { name: "a number keeps its digits", value: 1265.5, field: "1265.5" },
  { name: "zero is not empty", value: 0, field: "0" },
  { name: "a negative number stays bare", value: -3.2, field: "-3.2" },
  { name: "NULL is an empty field", value: null, field: "" },
  { name: "empty text is an empty field", value: "", field: "" },
  {
    name: "a comma needs quotes",
    value: "Ember & Oak, Ltd",
    field: '"Ember & Oak, Ltd"',
  },
  {
    name: "a quote doubles inside quotes",
    value: 'the "big" one',
    field: '"the ""big"" one"',
  },
  {
    name: "a line break needs quotes",
    value: "line one\nline two",
    field: '"line one\nline two"',
  },
  { name: "a carriage return needs quotes", value: "a\rb", field: '"a\rb"' },
  { name: "a leading space needs quotes", value: " padded", field: '" padded"' },
  { name: "a trailing space needs quotes", value: "padded ", field: '"padded "' },
  { name: "unicode stays as it is", value: "Zürich €", field: "Zürich €" },
  { name: "bytes become base64", value: new Uint8Array([0, 255, 16]), field: "AP8Q" },
];

describe("csvField", () => {
  it.each(fieldCases)("$name", ({ value, field }) => {
    expect(csvField(value)).toBe(field);
  });
});

/** A table and the CSV text that it must become. */
interface TableCase {
  /** The name of the case. */
  readonly name: string;
  /** The table to write. */
  readonly table: Table;
  /** The CSV text. */
  readonly csv: string;
}

const tableCases: readonly TableCase[] = [
  {
    name: "writes a header and a CRLF line per row",
    table: {
      columns: ["month", "region", "amount"],
      rows: [
        ["2026-01", "North", 1265.5],
        ["2026-01", "South, coast", null],
      ],
    },
    csv: 'month,region,amount\r\n2026-01,North,1265.5\r\n2026-01,"South, coast",\r\n',
  },
  {
    name: "writes only the header for an empty table",
    table: { columns: ["region", "target"], rows: [] },
    csv: "region,target\r\n",
  },
  {
    name: "quotes a column name that needs it",
    table: { columns: ["id", "note, final"], rows: [[1, "ok"]] },
    csv: 'id,"note, final"\r\n1,ok\r\n',
  },
];

describe("toCsv", () => {
  it.each(tableCases)("$name", ({ table, csv }) => {
    expect(toCsv(table)).toBe(csv);
  });
});
