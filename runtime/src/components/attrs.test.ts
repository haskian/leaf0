/** Tests for the attribute readers and their error messages. */

import { describe, expect, test as it } from "bun:test";
import {
  booleanAttr,
  checkColumns,
  enumAttr,
  numberAttr,
  withDefaults,
} from "./attrs.ts";

describe("withDefaults", () => {
  it.each([
    {
      attrs: {},
      component: "DataTable",
      expected: { rows: 10, search: false },
      name: "schema defaults fill absent attributes",
    },
    {
      attrs: { rows: "5", title: "Top customers" },
      component: "DataTable",
      expected: { rows: "5", search: false, title: "Top customers" },
      name: "given attributes win",
    },
    {
      attrs: { cols: undefined },
      component: "Grid",
      expected: { cols: "2" },
      name: "an undefined expression takes the default",
    },
  ])("$name", ({ component, attrs, expected }) => {
    expect(withDefaults(component, attrs)).toEqual(expected);
  });

  it("rejects a component the schema lacks", () => {
    expect(() => withDefaults("Metric", {})).toThrow(
      "Metric: not in the component schema",
    );
  });
});

describe("booleanAttr", () => {
  it.each([
    { expected: true, name: "literal true", value: "true" },
    { expected: true, name: "expression true", value: true },
    { expected: false, name: "literal false", value: "false" },
    { expected: false, name: "expression false", value: false },
    { expected: false, name: "absent", value: undefined },
  ])("$name", ({ value, expected }) => {
    expect(booleanAttr("DataTable", { search: value }, "search")).toBe(expected);
  });

  it("rejects anything else", () => {
    expect(() => booleanAttr("DataTable", { search: "yes" }, "search")).toThrow(
      'DataTable: attribute "search" must be true or false, got "yes"',
    );
  });
});

describe("numberAttr", () => {
  it.each([
    { expected: 25, name: "literal", value: "25" },
    { expected: 5, name: "expression", value: 5 },
    { expected: undefined, name: "absent", value: undefined },
    { expected: undefined, name: "empty", value: "" },
  ])("$name", ({ value, expected }) => {
    expect(numberAttr("DataTable", { rows: value }, "rows")).toBe(expected);
  });

  it("rejects text", () => {
    expect(() => numberAttr("DataTable", { rows: "ten" }, "rows")).toThrow(
      'DataTable: attribute "rows" must be a number, got "ten"',
    );
  });
});

describe("enumAttr", () => {
  const aligns = ["left", "center", "right"] as const;
  it.each([
    { expected: "center", name: "a value", value: "center" },
    { expected: "right", name: "padded", value: " right " },
    { expected: undefined, name: "absent", value: undefined },
  ])("$name", ({ value, expected }) => {
    expect(enumAttr("Column", { align: value }, "align", aligns)).toBe(expected);
  });

  it("rejects an unknown value", () => {
    expect(() => enumAttr("Column", { align: "middle" }, "align", aligns)).toThrow(
      'Column: attribute "align" must be one of left, center, right, got "middle"',
    );
  });
});

describe("checkColumns", () => {
  it.each([
    { columns: ["region"], name: "present column", rows: [{ region: "North" }] },
    { columns: ["anything"], name: "no rows, nothing to check", rows: [] },
  ])("accepts $name", ({ rows, columns }) => {
    expect(checkColumns("Dropdown", rows, columns)).toBeUndefined();
  });

  it("names every missing column and the available ones", () => {
    expect(() =>
      checkColumns("Dropdown", [{ region: "North" }], ["year", "region", "label"]),
    ).toThrow("Dropdown: column year, label not found; available: region");
  });
});
