/** Tests of the input states and the SQL parameters they bind. */

import { describe, expect, test as it } from "bun:test";
import {
  inputParams,
  rangeInput,
  rangeLabel,
  sameInput,
  toInputValue,
  unsetRange,
  unsetValue,
} from "./inputs.ts";
import type { InputState, InputStates, Inputs, InputValue } from "./types.ts";

const region: InputState = { label: "North", value: "North" };
const period = rangeInput("2026-03-02", "2026-05-31");

describe("inputParams", () => {
  it.each<{ name: string; states: InputStates; expected: Inputs }>([
    { expected: {}, name: "no inputs", states: {} },
    {
      expected: { region: "North", year: 2026 },
      name: "a value input binds :name, never its label",
      states: { region, year: { label: "Year 2026", value: 2026 } },
    },
    {
      expected: { period_end: "2026-05-31", period_start: "2026-03-02" },
      name: "a range binds :name_start and :name_end, and no :name",
      states: { period },
    },
    {
      expected: { period_end: null, period_start: null, region: null },
      name: "unset inputs bind NULL",
      states: { period: unsetRange, region: unsetValue },
    },
  ])("$name", ({ states, expected }) => {
    expect(inputParams(states)).toEqual(expected);
  });
});

describe("rangeLabel", () => {
  it.each<{ name: string; start: InputValue; end: InputValue; expected: string }>([
    { end: null, expected: "", name: "unset", start: null },
    { end: "2026-03-02", expected: "2026-03-02", name: "one x", start: "2026-03-02" },
    {
      end: "2026-05-31",
      expected: "2026-03-02 – 2026-05-31",
      name: "two x",
      start: "2026-03-02",
    },
    { end: null, expected: "1 – ", name: "one end unset", start: 1 },
  ])("$name", ({ start, end, expected }) => {
    expect(rangeLabel(start, end)).toBe(expected);
    expect(rangeInput(start, end)).toEqual({
      end,
      label: expected,
      start,
      value: null,
    });
  });
});

describe("sameInput", () => {
  it.each<{
    name: string;
    left: InputState | undefined;
    right: InputState;
    same: boolean;
  }>([
    { left: undefined, name: "not declared", right: region, same: false },
    { left: region, name: "a value and a range", right: period, same: false },
    { left: region, name: "same value and label", right: { ...region }, same: true },
    {
      left: region,
      name: "same value, new label",
      right: { label: "North side", value: "North" },
      same: false,
    },
    {
      left: period,
      name: "same range",
      right: rangeInput("2026-03-02", "2026-05-31"),
      same: true,
    },
    {
      left: period,
      name: "new end",
      right: rangeInput("2026-03-02", "2026-04-30"),
      same: false,
    },
  ])("$name", ({ left, right, same }) => {
    expect(sameInput(left, right)).toBe(same);
  });
});

describe("toInputValue", () => {
  it.each([
    { expected: "North", name: "text stays text", value: "North" },
    { expected: 7, name: "number stays number", value: 7 },
    { expected: null, name: "null stays null", value: null },
    { expected: null, name: "undefined becomes null", value: undefined },
    {
      expected: "2026-03-02T00:00:00.000Z",
      name: "a date becomes ISO text",
      value: new Date(Date.UTC(2026, 2, 2)),
    },
    { expected: "true", name: "anything else becomes text", value: true },
  ])("$name", ({ value, expected }) => {
    expect(toInputValue(value)).toBe(expected);
  });
});
