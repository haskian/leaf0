/** Write a table as CSV text that spreadsheets open as it is. */

import type { SqlValue } from "sql.js";
import type { Table } from "./database.ts";

/** A field that a spreadsheet would read wrong unless it is in quotes. */
const needsQuotes = /[",\r\n]|^\s|\s$/u;
/** The line end that RFC 4180 names. */
const lineEnd = "\r\n";

/**
 * Write one value as a CSV field.
 *
 * NULL is an empty field. Bytes are base64 text, as CSV has no binary form.
 */
export function csvField(value: SqlValue): string {
  if (value === null) {
    return "";
  }
  const text =
    value instanceof Uint8Array
      ? btoa(Array.from(value, (byte) => String.fromCharCode(byte)).join(""))
      : String(value);
  return needsQuotes.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Write a table as CSV text: a header line of column names, then a line per row. */
export function toCsv(table: Table): string {
  const lines = [table.columns, ...table.rows].map((values) =>
    values.map(csvField).join(","),
  );
  return lines.map((line) => `${line}${lineEnd}`).join("");
}
