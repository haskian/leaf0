/** Tests of the database decode, open and query. */

import { beforeAll, describe, expect, test as it } from "bun:test";
import { file, gzipSync } from "bun";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import {
  type Database,
  decodeGzipBase64,
  loadSqlJs,
  openDatabase,
  query,
  readTable,
  type Table,
  tableNames,
} from "./database.ts";
import type { Inputs, Row } from "./types.ts";

const unknownColumn = /regoin/u;
const malformedJson = /malformed JSON/u;
const noSuchTable = /no such table: orders/u;

/** Encode bytes as base64 text of gzip, as the build does. */
function gzipBase64(bytes: Uint8Array): string {
  return Buffer.from(gzipSync(new Uint8Array(bytes))).toString("base64");
}

let sqlJs: SqlJsStatic;
let database: Database;

beforeAll(async () => {
  const wasm = await file(
    `${import.meta.dir}/../node_modules/sql.js/dist/sql-wasm.wasm`,
  ).bytes();
  sqlJs = await loadSqlJs(initSqlJs, gzipBase64(wasm));
  const source = new sqlJs.Database();
  source.run(`
    CREATE TABLE sales (month TEXT, region TEXT, amount REAL);
    INSERT INTO sales VALUES
      ('2026-01', 'North', 1265.5),
      ('2026-01', 'South', 1081.5),
      ('2026-02', 'North', 1331.0);
    CREATE TABLE targets (region TEXT, target REAL);
    CREATE TABLE "q1 ""final""" (id INTEGER PRIMARY KEY AUTOINCREMENT, note TEXT);
    INSERT INTO "q1 ""final""" (note) VALUES ('signed off'), (NULL);
  `);
  database = await openDatabase(sqlJs, gzipBase64(source.export()));
  source.close();
});

describe("decodeGzipBase64", () => {
  it("round-trips bytes and ignores surrounding whitespace", async () => {
    const bytes = new TextEncoder().encode("leaf0 ✓");

    expect(await decodeGzipBase64(`\n  ${gzipBase64(bytes)}\n`)).toEqual(bytes);
  });

  it("rejects bytes that are not gzip", async () => {
    await expect(decodeGzipBase64(btoa("plain text"))).rejects.toThrow();
  });
});

/** A query and the rows that it must return. */
interface QueryCase {
  /** The name of the case. */
  readonly name: string;
  /** The SQL statement. */
  readonly sql: string;
  /** The inputs that bind as parameters. */
  readonly inputs?: Inputs;
  /** The rows that the query must return. */
  readonly rows: readonly Row[];
}

const totals =
  "SELECT month, SUM(amount) AS total FROM sales WHERE region = :region GROUP BY month ORDER BY month";

const queryCases: readonly QueryCase[] = [
  {
    name: "binds a named parameter from inputs",
    sql: totals,
    inputs: { region: "North" },
    rows: [
      { month: "2026-01", total: 1265.5 },
      { month: "2026-02", total: 1331 },
    ],
  },
  {
    name: "skips inputs the statement does not use",
    sql: totals,
    inputs: { region: "South", year: 2026 },
    rows: [{ month: "2026-01", total: 1081.5 }],
  },
  {
    name: "leaves a parameter without an input NULL",
    sql: totals,
    rows: [],
  },
  {
    name: "runs SQL without parameters",
    sql: "SELECT COUNT(*) AS n FROM sales",
    inputs: { region: "North" },
    rows: [{ n: 3 }],
  },
  {
    name: "binds NULL inputs",
    sql: "SELECT :value IS NULL AS missing",
    inputs: { value: null },
    rows: [{ missing: 1 }],
  },
];

describe("query", () => {
  it.each(queryCases)("$name", ({ sql, inputs, rows }) => {
    expect(query(database, sql, inputs)).toEqual([...rows]);
  });

  it("throws on prepare and step errors, then still answers", () => {
    expect(() => query(database, "SELECT regoin FROM sales")).toThrow(unknownColumn);
    expect(() => query(database, "SELECT json('{')")).toThrow(malformedJson);
    expect(query(database, "SELECT 1 AS one")).toEqual([{ one: 1 }]);
  });
});

describe("tableNames", () => {
  it("lists the data tables in build order, without SQLite's own tables", () => {
    expect(tableNames(database)).toEqual(["sales", "targets", 'q1 "final"']);
  });
});

/** A table name and the table that it must read. */
interface ReadCase {
  /** The name of the case. */
  readonly name: string;
  /** The table to read. */
  readonly table: string;
  /** The columns and rows that the read must return. */
  readonly expected: Table;
}

const readCases: readonly ReadCase[] = [
  {
    name: "reads columns in table order and rows in insert order",
    table: "sales",
    expected: {
      columns: ["month", "region", "amount"],
      rows: [
        ["2026-01", "North", 1265.5],
        ["2026-01", "South", 1081.5],
        ["2026-02", "North", 1331],
      ],
    },
  },
  {
    name: "keeps the columns of an empty table",
    table: "targets",
    expected: { columns: ["region", "target"], rows: [] },
  },
  {
    name: "quotes a name with quotes and spaces, and keeps NULL",
    table: 'q1 "final"',
    expected: {
      columns: ["id", "note"],
      rows: [
        [1, "signed off"],
        [2, null],
      ],
    },
  },
];

describe("readTable", () => {
  it.each(readCases)("$name", ({ table, expected }) => {
    expect(readTable(database, table)).toEqual(expected);
  });

  it("throws on a missing table, then still answers", () => {
    expect(() => readTable(database, "orders")).toThrow(noSuchTable);
    expect(readTable(database, "targets").columns).toEqual(["region", "target"]);
  });
});
