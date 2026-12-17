/**
 * Delta: a change, formatted, with ▲ or ▼, green when good and red when bad,
 * as BigValue colours its comparison. It reads a cell, as Value does, or
 * takes `value` itself.
 */

import { fmt } from "../fmt.ts";
import type { Component } from "../types.ts";
import { type Attrs, booleanAttr, textAttr, withDefaults } from "./attrs.ts";
import { deltaOf, emptyMessage, type Tone, toneClasses } from "./big-value.ts";
import { type Cell, cellOf } from "./value.ts";

/** The tag name, for error messages and defaults. */
const component = "Delta";

/** What a Delta shows: nothing when the data has no rows, or the change. */
type DeltaModel =
  | { readonly kind: "empty" }
  | {
      readonly kind: "delta";
      /** The formatted value, with the arrow after it, as in Evidence. */
      readonly text: string;
      /** Whether the change is good, bad or neutral. */
      readonly tone: Tone;
      /** Show the change as a tinted pill, not as coloured text. */
      readonly chip: boolean;
    };

/** The text colour of each tone outside a chip; a chip takes BigValue's tinted pill. */
const textClasses: Readonly<Record<Tone, string>> = {
  bad: "text-error",
  good: "text-success",
  neutral: "text-base-content/60",
};

/** Get the cell to show from `data`, or from `value`; throws when both are absent. */
function deltaCell(attrs: Attrs): Cell {
  if (attrs["data"] !== undefined) {
    return cellOf(component, attrs);
  }
  if (attrs["value"] === undefined) {
    throw new Error(`${component}: give data, or a value`);
  }
  return { kind: "cell", value: attrs["value"] };
}

/**
 * Read numeric text as a number, as a literal value arrives as text; keep other values.
 */
function asNumber(value: unknown): unknown {
  if (
    typeof value === "string" &&
    value.trim() !== "" &&
    !Number.isNaN(Number(value))
  ) {
    return Number(value);
  }
  return value;
}

/** Compute what a Delta shows from its attributes. */
function deltaModel(given: Attrs): DeltaModel {
  const attrs = withDefaults(component, given);
  const cell = deltaCell(attrs);
  if (cell.kind === "empty") {
    return cell;
  }
  const number = asNumber(cell.value);
  const { arrow, tone } = deltaOf(number, booleanAttr(component, attrs, "downIsGood"));
  const formatted = fmt(number, textAttr(attrs, "fmt"));
  const symbol = booleanAttr(component, attrs, "showSymbol") ? arrow : "";
  return {
    chip: booleanAttr(component, attrs, "chip"),
    kind: "delta",
    text: `${formatted} ${symbol}`.trim(),
    tone,
  };
}

/** The Delta component: a span with the change. */
const delta: Component = {
  render(element, { attrs }) {
    const model = deltaModel(attrs);
    const span = document.createElement("span");
    if (model.kind === "empty") {
      span.className = "leaf0-value text-base-content/60";
      span.textContent = emptyMessage;
    } else {
      span.className = model.chip
        ? `leaf0-delta ${toneClasses[model.tone]}`
        : `leaf0-value ${textClasses[model.tone]}`;
      span.textContent = model.text;
    }
    element.replaceChildren(span);
  },
};

export type { DeltaModel };
export { delta, deltaModel };
