/** Open the report database in the browser and run SQL on it. */

import type { ParamsObject, SqlJsStatic, SqlValue } from "sql.js";
import type { Inputs, Row } from "./types.ts";

/**
 * Make the sql.js parameters of the inputs.
 *
 * sql.js skips names that the statement does not use. Parameters without an
 * input stay NULL.
 */
function bindings(inputs: Inputs): ParamsObject {
  return Object.fromEntries(
    Object.entries(inputs).map(([name, value]) => [`:${name}`, value]),
  );
}

/** The function that loads sql.js. */
export type InitSqlJs = typeof import("sql.js").default;
/** An open sql.js database. */
export type Database = InstanceType<SqlJsStatic["Database"]>;

/** Decode base64 text of gzip bytes, as the build embeds the WASM and the database. */
export async function decodeGzipBase64(text: string): Promise<Uint8Array<ArrayBuffer>> {
  const binary = atob(text.trim());
  const compressed = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const stream = new Blob([compressed])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Load sql.js from its embedded WASM.
 *
 * The embedded WASM replaces the WASM fetch, which fails from file://.
 */
export async function loadSqlJs(
  init: InitSqlJs,
  wasmBase64: string,
): Promise<SqlJsStatic> {
  const wasm = await decodeGzipBase64(wasmBase64);
  return init({ wasmBinary: wasm.buffer });
}

/** Open the embedded database. */
export async function openDatabase(
  sqlJs: SqlJsStatic,
  databaseBase64: string,
): Promise<Database> {
  return new sqlJs.Database(await decodeGzipBase64(databaseBase64));
}

/**
 * Run a SQL statement with the inputs as parameters and return all rows.
 *
 * Throws when the statement fails. The statement is freed in all cases.
 */
export function query(database: Database, sql: string, inputs: Inputs = {}): Row[] {
  const statement = database.prepare(sql);
  try {
    statement.bind(bindings(inputs));
    const rows: Row[] = [];
    while (statement.step()) {
      rows.push(statement.getAsObject());
    }
    return rows;
  } finally {
    statement.free();
  }
}

/** A whole table: its column names and its rows of values, in column order. */
export interface Table {
  /** The column names, in the order the table defines them. */
  readonly columns: readonly string[];
  /** The rows, each a value per column. */
  readonly rows: readonly (readonly SqlValue[])[];
}

/** List the data tables of the database, in the order the build made them. */
export function tableNames(database: Database): string[] {
  return query(
    database,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY rowid",
  ).map(({ name }) => String(name));
}

/**
 * Read every row of a table.
 *
 * Throws when the table does not exist. The statement is freed in all cases.
 */
export function readTable(database: Database, name: string): Table {
  const statement = database.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}"`);
  try {
    const rows: SqlValue[][] = [];
    while (statement.step()) {
      rows.push(statement.get());
    }
    return { columns: statement.getColumnNames(), rows };
  } finally {
    statement.free();
  }
}
