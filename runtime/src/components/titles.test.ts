/** Tests for the titles made from column names. */

import { describe, expect, test as it } from "bun:test";
import { columnTitle } from "./titles.ts";

describe("columnTitle", () => {
  it.each([
    { column: "order_value", expected: "Order Value", name: "underscores to spaces" },
    { column: "REVENUE", expected: "Revenue", name: "upper case to title case" },
    { column: "customer_id", expected: "Customer ID", name: "acronyms stay upper" },
    {
      column: "share_of_the_market",
      expected: "Share of the Market",
      name: "joining words stay lower",
    },
    { column: '"month"', expected: "Month", name: "double quotes dropped" },
    { column: "", expected: "", name: "empty" },
  ])("$name", ({ column, expected }) => {
    expect(columnTitle(column)).toBe(expected);
  });
});
