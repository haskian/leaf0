/**
 * BigValue: one figure in a card, with an optional comparison below it, as in
 * Evidence.
 */

import { fmt } from "../fmt.ts";
import type { Component, Row } from "../types.ts";
import {
  type Attrs,
  booleanAttr,
  checkColumns,
  requiredText,
  rowsAttr,
  textAttr,
  withDefaults,
} from "./attrs.ts";
import { columnTitle } from "./titles.ts";

/** The tag name, for error messages and defaults. */
const component = "BigValue";
/** The text that shows when the data has no rows, as in Evidence. */
const emptyMessage = "No records";
/** The text that shows for a missing value: an en dash, as in Evidence. */
const missing = "–";

/** Whether a change is good, bad or neutral. */
type Tone = "good" | "bad" | "neutral";

/** The comparison below the figure, such as the change from last year. */
interface Comparison {
  /** The raw comparison value, before formatting. */
  readonly value: unknown;
  /** The format code of the value, or undefined for the automatic format. */
  readonly fmt: string | undefined;
  /** The text after the value. */
  readonly title: string;
  /** ▲ for a rise, ▼ for a fall, nothing for no change or no number. */
  readonly arrow: string;
  /** The colour of the value. */
  readonly tone: Tone;
}

/** What the card holds: raw values and their formats; rendering formats them. */
type Content =
  | { readonly kind: "empty" }
  | {
      readonly kind: "value";
      /** The raw figure, before formatting. */
      readonly value: unknown;
      /** The format code of the figure, or undefined for the automatic format. */
      readonly fmt: string | undefined;
      /** The comparison, or undefined when the `comparison` attribute is absent. */
      readonly comparison: Comparison | undefined;
    };

/** What a BigValue shows, before rendering. */
interface BigValueModel {
  /** The title above the figure. */
  readonly title: string;
  /** The figure and its comparison, or the empty state. */
  readonly content: Content;
}

/** The class names of the tinted pill for each tone. */
const toneClasses: Readonly<Record<Tone, string>> = {
  bad: "bg-error/10 text-error",
  good: "bg-success/12 text-success",
  neutral: "bg-base-content/6 text-base-content/70",
};

/** Give the tone of a change that is good or bad. */
function toneOf(good: boolean): Tone {
  if (good) {
    return "good";
  }
  return "bad";
}

/**
 * Give the arrow and the tone of a change.
 *
 * A rise is green and a fall red, as in Evidence; `downIsGood` swaps them.
 */
function deltaOf(
  value: unknown,
  downIsGood: boolean,
): Pick<Comparison, "arrow" | "tone"> {
  if (typeof value !== "number" || value === 0 || Number.isNaN(value)) {
    return { arrow: "", tone: "neutral" };
  }
  if (value > 0) {
    return { arrow: "▲", tone: toneOf(!downIsGood) };
  }
  return { arrow: "▼", tone: toneOf(downIsGood) };
}

/** Read a required column attribute and check that the rows have it. */
function columnOf(rows: readonly Row[], attrs: Attrs, name: string): string {
  const column = requiredText(component, attrs, name);
  checkColumns(component, rows, [column]);
  return column;
}

/** Read the comparison from a row, or undefined when there is no comparison. */
function comparisonOf(row: Row, attrs: Attrs): Comparison | undefined {
  if (textAttr(attrs, "comparison") === undefined) {
    return;
  }
  const column = columnOf([row], attrs, "comparison");
  const value = row[column];
  return {
    ...deltaOf(value, booleanAttr(component, attrs, "downIsGood")),
    fmt: textAttr(attrs, "comparisonFmt"),
    title: textAttr(attrs, "comparisonTitle") ?? columnTitle(column),
    value,
  };
}

/**
 * Compute what a BigValue shows from its attributes.
 *
 * Throws when `data` is not rows or a column is missing.
 */
function bigValueModel(given: Attrs): BigValueModel {
  const attrs = withDefaults(component, given);
  const rows = rowsAttr(component, attrs, "data");
  const column = columnOf(rows, attrs, "value");
  const title = textAttr(attrs, "title") ?? columnTitle(column);
  const [row] = rows;
  if (row === undefined) {
    return { content: { kind: "empty" }, title };
  }
  return {
    content: {
      comparison: comparisonOf(row, attrs),
      fmt: textAttr(attrs, "fmt"),
      kind: "value",
      value: row[column],
    },
    title,
  };
}

/** Format a value, or give an en dash for a missing value, as in Evidence. */
function formatted(value: unknown, format: string | undefined): string {
  return fmt(value, format) || missing;
}

/** Make a div with a class and a text. */
function textElement(className: string, text: string): HTMLElement {
  const element = document.createElement("div");
  element.className = className;
  element.textContent = text;
  return element;
}

/** Make the line that shows the comparison. */
function comparisonElement(comparison: Comparison): HTMLElement {
  const delta = document.createElement("span");
  delta.className = `leaf0-delta ${toneClasses[comparison.tone]}`;
  delta.textContent =
    `${comparison.arrow} ${formatted(comparison.value, comparison.fmt)}`.trim();
  const element = textElement(
    "mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-base-content/60",
    "",
  );
  element.append(delta, comparison.title);
  return element;
}

/** Make the elements of the figure and its comparison, or of the empty state. */
function contentElements(content: Content): HTMLElement[] {
  if (content.kind === "empty") {
    return [textElement("mt-3 text-sm text-base-content/60", emptyMessage)];
  }
  const value = textElement("leaf0-figure mt-3", formatted(content.value, content.fmt));
  if (content.comparison === undefined) {
    return [value];
  }
  return [value, comparisonElement(content.comparison)];
}

/** The BigValue component: a card with the figure. */
const bigValue: Component = {
  render(element, { attrs }) {
    const model = bigValueModel(attrs);
    const stat = document.createElement("div");
    stat.className = "leaf0-card flex h-full w-full flex-col p-5 sm:p-6";
    stat.append(
      textElement("text-[0.8125rem] font-medium text-base-content/65", model.title),
      ...contentElements(model.content),
    );
    element.replaceChildren(stat);
  },
};

export type { BigValueModel, Comparison, Content, Tone };
export { bigValue, bigValueModel, deltaOf, emptyMessage, toneClasses };
