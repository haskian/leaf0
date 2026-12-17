/**
 * Read and check component attributes, and fill in their defaults from the
 * component schema. Each reader throws a message that names the component.
 */

import type { Row } from "../types.ts";
import schema from "./schema.json" with { type: "json" };

/** Component attributes by name, after evaluation. */
type Attrs = Readonly<Record<string, unknown>>;

/** The schema entry of one attribute. */
interface AttrSpec {
  /** The value an absent attribute takes. */
  readonly default?: unknown;
}

/** The schema entry of one component. */
interface ComponentSpec {
  /** The attributes of the component, by name. */
  readonly attrs: Readonly<Record<string, AttrSpec>>;
}

/**
 * The schema entry of each component, by tag name.
 *
 * A Map keeps names such as "constructor" from matching the object prototype.
 */
const specs: ReadonlyMap<string, ComponentSpec> = new Map(
  Object.entries(schema.components as Readonly<Record<string, ComponentSpec>>),
);

/**
 * Fill in the schema defaults of a component.
 *
 * An attribute that is absent, or an expression that gives undefined, takes its
 * default. Throws when the component is not in the schema.
 */
function withDefaults(component: string, attrs: Attrs): Attrs {
  const spec = specs.get(component);
  if (spec === undefined) {
    throw new Error(`${component}: not in the component schema`);
  }
  const defaults = Object.entries(spec.attrs).map(([name, attr]) => [
    name,
    attr.default,
  ]);
  return Object.fromEntries(
    [...defaults, ...Object.entries(attrs)].filter(([, value]) => value !== undefined),
  );
}

/**
 * Check that the rows have each column.
 *
 * Only the first row is checked; with no rows, nothing is checked. Throws and
 * lists the available columns when one is missing.
 */
function checkColumns(
  component: string,
  rows: readonly Row[],
  columns: readonly string[],
): void {
  const [first] = rows;
  if (first === undefined) {
    return;
  }
  const missing = columns.filter((column) => !Object.hasOwn(first, column));
  if (missing.length > 0) {
    throw new Error(
      `${component}: column ${missing.join(", ")} not found; available: ${Object.keys(first).join(", ")}`,
    );
  }
}

/** Read an attribute as text, or undefined when it is absent or null. */
function textAttr(attrs: Attrs, name: string): string | undefined {
  const value = attrs[name];
  if (value === undefined || value === null) {
    return;
  }
  return String(value);
}

/** Read an attribute as text; throws when it is absent or empty. */
function requiredText(component: string, attrs: Attrs, name: string): string {
  const value = textAttr(attrs, name);
  if (value === undefined || value === "") {
    throw new Error(`${component}: attribute "${name}" is required`);
  }
  return value;
}

/** Read an attribute as query rows; throws when it is not an array. */
function rowsAttr(component: string, attrs: Attrs, name: string): readonly Row[] {
  const value = attrs[name];
  if (!Array.isArray(value)) {
    throw new TypeError(
      `${component}: attribute "${name}" must be rows, got ${typeof value}`,
    );
  }
  return value as readonly Row[];
}

/** Split a comma list into its trimmed, non-empty items: "a, b,c" gives a, b and c. */
function listAttr(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
}

/**
 * Read a flag attribute: true only for true or "true".
 *
 * A bare flag such as `stacked` arrives as the literal "true". An expression
 * attribute may give a boolean.
 */
function flagAttr(attrs: Attrs, name: string): boolean {
  const value = attrs[name];
  return value === true || value === "true";
}

/**
 * Read an attribute as true or false; absent reads as false.
 *
 * Any other value throws, so a typo such as sortable=flase fails instead of
 * reading as false.
 */
function booleanAttr(component: string, attrs: Attrs, name: string): boolean {
  const value = attrs[name];
  if (value === true || value === "true") {
    return true;
  }
  if (value === false || value === "false" || value === undefined) {
    return false;
  }
  throw new TypeError(
    `${component}: attribute "${name}" must be true or false, got "${String(value)}"`,
  );
}

/**
 * Read an attribute as a number, or undefined when it is absent or empty.
 *
 * Throws when the value is not a number.
 */
function numberAttr(component: string, attrs: Attrs, name: string): number | undefined {
  const value = attrs[name];
  if (value === undefined || value === null || value === "") {
    return;
  }
  const number = Number(value);
  if (Number.isNaN(number)) {
    throw new TypeError(
      `${component}: attribute "${name}" must be a number, got "${String(value)}"`,
    );
  }
  return number;
}

/**
 * Read an attribute as one of the allowed values, or undefined when absent.
 *
 * Throws and lists the allowed values when the value is not one of them.
 */
function enumAttr<Value extends string>(
  component: string,
  attrs: Attrs,
  name: string,
  values: readonly Value[],
): Value | undefined {
  const value = textAttr(attrs, name);
  if (value === undefined) {
    return;
  }
  const match = values.find((allowed) => allowed === value.trim());
  if (match === undefined) {
    throw new RangeError(
      `${component}: attribute "${name}" must be one of ${values.join(", ")}, got "${value}"`,
    );
  }
  return match;
}

export type { Attrs };
export {
  booleanAttr,
  checkColumns,
  enumAttr,
  flagAttr,
  listAttr,
  numberAttr,
  requiredText,
  rowsAttr,
  textAttr,
  withDefaults,
};
