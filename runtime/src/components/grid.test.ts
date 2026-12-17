/** Tests for the column classes of Grid. */

import { describe, expect, test as it } from "bun:test";
import { gridClasses } from "./grid.ts";

const layout = "leaf0-layout grid grid-cols-1 gap-5";

describe("gridClasses", () => {
  it.each([
    { attrs: {}, expected: `${layout} md:grid-cols-2`, name: "two columns by default" },
    { attrs: { cols: "1" }, expected: `${layout} md:grid-cols-1`, name: "one column" },
    {
      attrs: { cols: "4" },
      expected: `${layout} md:grid-cols-4`,
      name: "four columns",
    },
    {
      attrs: { cols: " 6 " },
      expected: `${layout} md:grid-cols-6`,
      name: "six, padded",
    },
  ])("$name", ({ attrs, expected }) => {
    expect(gridClasses(attrs)).toBe(expected);
  });

  it.each(["0", "7", "2.5", "two", "", "constructor"])('rejects cols="%s"', (cols) => {
    expect(() => gridClasses({ cols })).toThrow(
      `Grid: attribute "cols" must be one of 1, 2, 3, 4, 5, 6, got "${cols}"`,
    );
  });
});
