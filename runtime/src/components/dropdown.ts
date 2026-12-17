/**
 * Dropdown: a select control that sets an input to the chosen option.
 *
 * Its options come from DropdownOption children and from the rows of `data`.
 */

import { toInputValue } from "../inputs.ts";
import type { Child, Component, Context, InputValue, Row } from "../types.ts";
import { type Attrs, checkColumns, requiredText, rowsAttr, textAttr } from "./attrs.ts";
import { fieldCaption, mountField } from "./field.ts";

const component = "Dropdown";
/** The column of the option values when `value` is absent, as in Evidence. */
const defaultValueColumn = "value";

/** One option of the select control. */
interface DropdownOption {
  /** The value the input binds. */
  readonly value: InputValue;
  /** The text the option shows. */
  readonly label: string;
}

/** Write a value as option text; null gives empty text. */
function labelOf(value: InputValue): string {
  return String(value ?? "");
}

/** Get the options of the DropdownOption children. */
function childOptions(children: readonly Child[]): DropdownOption[] {
  return children
    .filter((child) => child.name === "DropdownOption")
    .map(({ attrs }) => {
      const value = toInputValue(attrs["value"]);
      return { label: textAttr(attrs, "valueLabel") ?? labelOf(value), value };
    });
}

/**
 * Get one option per distinct value, in the order of the query rows.
 *
 * So the ORDER BY of the query decides. Evidence sorts ascending instead.
 */
function dataOptions(rows: readonly Row[], attrs: Attrs): DropdownOption[] {
  const valueColumn = textAttr(attrs, "value") ?? defaultValueColumn;
  const labelColumn = textAttr(attrs, "label") ?? valueColumn;
  checkColumns(component, rows, [...new Set([valueColumn, labelColumn])]);
  const seen = new Set<InputValue>();
  return rows.flatMap((row) => {
    const value = toInputValue(row[valueColumn]);
    if (seen.has(value)) {
      return [];
    }
    seen.add(value);
    return [{ label: labelOf(toInputValue(row[labelColumn])), value }];
  });
}

/** Get all options: DropdownOption children first, then the options from `data`. */
function dropdownOptions(attrs: Attrs, children: readonly Child[]): DropdownOption[] {
  const fixed = childOptions(children);
  if (attrs["data"] === undefined) {
    return fixed;
  }
  return [...fixed, ...dataOptions(rowsAttr(component, attrs, "data"), attrs)];
}

/**
 * Get the option the input starts with: the first option without a default.
 *
 * A literal default is text. It matches an option by text, so a numeric column keeps
 * its number type and the option keeps its label.
 */
function defaultOption(
  options: readonly DropdownOption[],
  defaultValue: unknown,
): DropdownOption {
  if (defaultValue === undefined || defaultValue === null) {
    return options[0] ?? { label: "", value: null };
  }
  const text = String(defaultValue);
  const match = options.find((option) => labelOf(option.value) === text);
  return match ?? { label: text, value: toInputValue(defaultValue) };
}

/** Make the element of one option. */
function optionElement({ label }: DropdownOption, selected: boolean): HTMLElement {
  const option = document.createElement("option");
  option.textContent = label;
  option.selected = selected;
  return option;
}

/** Make the select control; a change sets the input to the chosen option. */
function selectElement(
  context: Context,
  options: readonly DropdownOption[],
): HTMLSelectElement {
  const name = requiredText(component, context.attrs, "name");
  const current = context.inputs[name]?.value;
  const select = document.createElement("select");
  select.className = "select leaf0-field w-full";
  select.name = name;
  select.ariaLabel = textAttr(context.attrs, "title") ?? name;
  select.append(
    ...options.map((option) => optionElement(option, Object.is(option.value, current))),
  );
  select.addEventListener("change", () => {
    const option = options[select.selectedIndex];
    if (option !== undefined) {
      context.setInput(name, option);
    }
  });
  return select;
}

/** The Dropdown component. */
const dropdown: Component = {
  /** Set the input to the default option. */
  init({ attrs, children, setInput }) {
    const name = requiredText(component, attrs, "name");
    setInput(
      name,
      defaultOption(dropdownOptions(attrs, children), attrs["defaultValue"]),
    );
  },
  /** Draw the caption and the select control into `element`. */
  render(element, context) {
    const options = dropdownOptions(context.attrs, context.children);
    const caption = fieldCaption(textAttr(context.attrs, "title"));
    mountField(element, caption, selectElement(context, options));
  },
};

export type { DropdownOption };
export { defaultOption, dropdown, dropdownOptions };
