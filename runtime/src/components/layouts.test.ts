/** Tests for the tab keys and the Alert classes. */

import { describe, expect, test as it } from "bun:test";
import { alertClasses } from "./alert.ts";
import { movedTab, type TabKey } from "./tabs.ts";

describe("movedTab", () => {
  it.each<{ name: string; index: number; key: TabKey; expected: number }>([
    { expected: 2, index: 1, key: "ArrowRight", name: "right moves on" },
    {
      expected: 0,
      index: 3,
      key: "ArrowRight",
      name: "right from the last wraps to the first",
    },
    { expected: 0, index: 1, key: "ArrowLeft", name: "left moves back" },
    {
      expected: 3,
      index: 0,
      key: "ArrowLeft",
      name: "left from the first wraps to the last",
    },
    { expected: 0, index: 2, key: "Home", name: "Home goes to the first" },
    { expected: 3, index: 1, key: "End", name: "End goes to the last" },
  ])("$name", ({ index, key, expected }) => {
    expect(movedTab(index, key, 4)).toBe(expected);
  });
});

describe("alertClasses", () => {
  const base = "leaf0-layout leaf0-alert alert";
  it.each([
    { attrs: {}, expected: `${base} leaf0-alert-plain`, name: "no status: neutral" },
    {
      attrs: { status: "info" },
      expected: `${base} alert-soft alert-info`,
      name: "info",
    },
    {
      attrs: { status: "positive" },
      expected: `${base} alert-soft alert-success`,
      name: "positive is daisyUI's success",
    },
    {
      attrs: { status: "warning" },
      expected: `${base} alert-soft alert-warning`,
      name: "warning",
    },
    {
      attrs: { status: "negative" },
      expected: `${base} alert-soft alert-error`,
      name: "negative is daisyUI's error",
    },
  ])("$name", ({ attrs, expected }) => {
    expect(alertClasses(attrs)).toBe(expected);
  });

  it("rejects daisyUI's names, as Evidence does not know them", () => {
    expect(() => alertClasses({ status: "error" })).toThrow(
      'Alert: attribute "status" must be one of info, positive, warning, negative, got "error"',
    );
  });
});
