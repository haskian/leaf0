/** Value: one cell of a query, formatted, in a line of text or on its own. */

import { fmt } from "../fmt.ts";
import type { Component, Row } from "../types.ts";
import {
  type Attrs,
  checkColumns,
  numberAttr,
  rowsAttr,
  textAttr,
  withDefaults,
} from "./attrs.ts";
import { emptyMessage } from "./big-value.ts";

/** The cell to show, or no cell when the data has no rows. */
type Cell =
  | { readonly kind: "empty" }
  | {
      readonly kind: "cell";
      /** The raw value of the cell, before formatting. */
      readonly value: unknown;
    };

/**
 * Read the cell at `row` of `column`, or of the first column.
 *
 * Evidence's Value and Delta read the cell in this way. Throws on a missing
 * column or a row past the data.
 */
function cellOf(component: string, attrs: Attrs): Cell {
  const rows: readonly Row[] = rowsAttr(component, attrs, "data");
  const [first] = rows;
  if (first === undefined) {
    return { kind: "empty" };
  }
  const column = textAttr(attrs, "column") ?? Object.keys(first)[0] ?? "";
  checkColumns(component, rows, [column]);
  const index = numberAttr(component, attrs, "row") ?? 0;
  const row = rows[index];
  if (row === undefined || !Number.isInteger(index)) {
    throw new RangeError(
      `${component}: row ${index} does not exist; the data has ${rows.length} rows, from row 0`,
    );
  }
  return { kind: "cell", value: row[column] };
}

/** Give the text a Value shows: the formatted cell, or Evidence's empty message. */
function valueText(given: Attrs): string {
  const attrs = withDefaults("Value", given);
  const cell = cellOf("Value", attrs);
  if (cell.kind === "empty") {
    return emptyMessage;
  }
  return fmt(cell.value, textAttr(attrs, "fmt"));
}

/** The Value component: a span with the formatted cell. */
const value: Component = {
  render(element, { attrs }) {
    const text = valueText(attrs);
    const span = document.createElement("span");
    span.className = "leaf0-value";
    span.textContent = text;
    element.replaceChildren(span);
  },
};

export type { Cell };
export { cellOf, value, valueText };
