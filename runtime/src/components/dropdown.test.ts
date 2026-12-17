/** Tests for the options, the default and the init of a Dropdown. */

import { describe, expect, test as it } from "bun:test";
import type { Child, Context, InputState, Row } from "../types.ts";
import {
  type DropdownOption,
  defaultOption,
  dropdown,
  dropdownOptions,
} from "./dropdown.ts";

// Rows of the dashboard's regions query, with a manager column for labels.
const regions: readonly Row[] = [
  { manager: "Ana", region: "North", revenue: 300 },
  { manager: "Ben", region: "South", revenue: 500 },
  { manager: "Ana", region: "North", revenue: 200 },
  { manager: "Cid", region: "West", revenue: 100 },
];

const allRegions: Child = {
  attrs: { value: "%", valueLabel: "All regions" },
  name: "DropdownOption",
};

const regionAttrs = { data: regions, name: "region", value: "region" };

/** A test case for the options of a Dropdown. */
interface OptionsCase {
  /** The case name. */
  readonly name: string;
  /** The Dropdown attributes. */
  readonly attrs: Readonly<Record<string, unknown>>;
  /** The DropdownOption children. */
  readonly children: readonly Child[];
  /** The options the Dropdown shows. */
  readonly expected: readonly DropdownOption[];
}

describe("dropdownOptions", () => {
  it.each<OptionsCase>([
    {
      attrs: regionAttrs,
      children: [],
      expected: [
        { label: "North", value: "North" },
        { label: "South", value: "South" },
        { label: "West", value: "West" },
      ],
      name: "distinct values in query order, labelled by value",
    },
    {
      attrs: { ...regionAttrs, label: "manager" },
      children: [allRegions],
      expected: [
        { label: "All regions", value: "%" },
        { label: "Ana", value: "North" },
        { label: "Ben", value: "South" },
        { label: "Cid", value: "West" },
      ],
      name: "options first, then data with a label column",
    },
    {
      attrs: { name: "year" },
      children: [
        { attrs: { value: 2026 }, name: "DropdownOption" },
        { attrs: { value: "2025", valueLabel: "Last year" }, name: "DropdownOption" },
      ],
      expected: [
        { label: "2026", value: 2026 },
        { label: "Last year", value: "2025" },
      ],
      name: "options alone, without data",
    },
    {
      attrs: { data: [{ value: 1 }, { value: null }], name: "n" },
      children: [],
      expected: [
        { label: "1", value: 1 },
        { label: "", value: null },
      ],
      name: "value column defaults to `value`; null gets an empty label",
    },
    {
      attrs: { ...regionAttrs, data: [] },
      children: [allRegions],
      expected: [{ label: "All regions", value: "%" }],
      name: "no rows leave the fixed options",
    },
  ])("$name", ({ attrs, children, expected }) => {
    expect(dropdownOptions(attrs, children)).toEqual([...expected]);
  });

  it.each([
    {
      attrs: { ...regionAttrs, value: "country" },
      error: "Dropdown: column country not found",
      name: "unknown value column",
    },
    {
      attrs: { ...regionAttrs, label: "owner" },
      error: "Dropdown: column owner not found",
      name: "unknown label column",
    },
    {
      attrs: { ...regionAttrs, data: "regions" },
      error: 'Dropdown: attribute "data" must be rows',
      name: "data that is not rows",
    },
  ])("rejects $name", ({ attrs, error }) => {
    expect(() => dropdownOptions(attrs, [])).toThrow(error);
  });
});

/** A test case for the default option of a Dropdown. */
interface DefaultCase {
  /** The case name. */
  readonly name: string;
  /** The options of the Dropdown. */
  readonly options: readonly DropdownOption[];
  /** The `defaultValue` attribute. */
  readonly defaultValue: unknown;
  /** The option the input starts with. */
  readonly expected: DropdownOption;
}

const years: readonly DropdownOption[] = [
  { label: "2026", value: 2026 },
  { label: "2025", value: 2025 },
];

describe("defaultOption", () => {
  it.each<DefaultCase>([
    {
      defaultValue: undefined,
      expected: { label: "2026", value: 2026 },
      name: "first option without a default",
      options: years,
    },
    {
      defaultValue: undefined,
      expected: { label: "", value: null },
      name: "no options give null",
      options: [],
    },
    {
      defaultValue: "2025",
      expected: { label: "2025", value: 2025 },
      name: "literal default matches a numeric option by text",
      options: years,
    },
    {
      defaultValue: "%",
      expected: { label: "All regions", value: "%" },
      name: "default keeps the label of its option",
      options: [{ label: "All regions", value: "%" }],
    },
    {
      defaultValue: "East",
      expected: { label: "East", value: "East" },
      name: "default without a match stays as given",
      options: years,
    },
  ])("$name", ({ options, defaultValue, expected }) => {
    expect(defaultOption(options, defaultValue)).toEqual(expected);
  });
});

/** One call to set an input: the input name and its state. */
type SetInputCall = [string, InputState];

describe("dropdown.init", () => {
  it.each<{
    name: string;
    attrs: Readonly<Record<string, unknown>>;
    children: readonly Child[];
    expected: SetInputCall[];
  }>([
    {
      attrs: { ...regionAttrs, defaultValue: undefined },
      children: [allRegions],
      expected: [["region", { label: "All regions", value: "%" }]],
      name: "sets the first option with its label",
    },
    {
      attrs: { ...regionAttrs, defaultValue: "West" },
      children: [allRegions],
      expected: [["region", { label: "West", value: "West" }]],
      name: "sets the default value",
    },
  ])("$name", ({ attrs, children, expected }) => {
    const calls: SetInputCall[] = [];
    const context: Context = {
      attrs,
      children,
      inputs: {},
      query: () => [],
      setInput: (name, state) => calls.push([name, state]),
    };
    dropdown.init?.(context);
    expect(calls).toEqual(expected);
  });
});
