/** Tests for the text of Value and the model of Delta. */

// biome-ignore-all lint/style/useNamingConvention: keys are the SQL column names of the gallery
import { describe, expect, test as it } from "bun:test";
import type { Row } from "../types.ts";
import { type DeltaModel, deltaModel } from "./delta.ts";
import { valueText } from "./value.ts";

// The gallery's yearly figures, newest first, as its query returns them.
const years: readonly Row[] = [
  { growth: 0.183, orders: 14_400, revenue: 512_840.5, year: 2026 },
  { growth: -0.042, orders: 12_210, revenue: 433_512, year: 2025 },
  { growth: 0, orders: 12_600, revenue: null, year: 2024 },
];

describe("valueText", () => {
  it.each([
    {
      attrs: { column: "revenue", data: years, fmt: "eur" },
      expected: "€513k",
      name: "row 0 by default",
    },
    {
      attrs: { column: "orders", data: years, fmt: "num0", row: "1" },
      expected: "12,210",
      name: "a literal row",
    },
    {
      attrs: { data: years },
      expected: "0.183",
      name: "the first column without column",
    },
    {
      attrs: { column: "revenue", data: years, row: 2 },
      expected: "-",
      name: "a null cell",
    },
    { attrs: { column: "revenue", data: [] }, expected: "No records", name: "no rows" },
  ])("$name", ({ attrs, expected }) => {
    expect(valueText(attrs)).toBe(expected);
  });

  it.each([
    {
      attrs: { column: "profit", data: years },
      message:
        "Value: column profit not found; available: growth, orders, revenue, year",
      name: "a missing column",
    },
    {
      attrs: { column: "orders", data: years, row: "3" },
      message: "Value: row 3 does not exist; the data has 3 rows, from row 0",
      name: "a row past the data",
    },
    {
      attrs: { column: "orders", data: years, row: "1.5" },
      message: "Value: row 1.5 does not exist",
      name: "a row that is no whole number",
    },
    {
      attrs: { column: "orders", data: "years" },
      message: 'Value: attribute "data" must be rows, got string',
      name: "data that is not rows",
    },
  ])("rejects $name", ({ attrs, message }) => {
    expect(() => valueText(attrs)).toThrow(message);
  });
});

describe("deltaModel", () => {
  const base = { column: "growth", data: years, fmt: "pct1" };
  it.each<{
    name: string;
    attrs: Readonly<Record<string, unknown>>;
    expected: DeltaModel;
  }>([
    {
      attrs: base,
      expected: { chip: false, kind: "delta", text: "18.3% ▲", tone: "good" },
      name: "a rise is good, the arrow after the value",
    },
    {
      attrs: { ...base, row: "1" },
      expected: { chip: false, kind: "delta", text: "-4.2% ▼", tone: "bad" },
      name: "a fall is bad",
    },
    {
      attrs: { ...base, downIsGood: "true", row: "1" },
      expected: { chip: false, kind: "delta", text: "-4.2% ▼", tone: "good" },
      name: "downIsGood turns a fall good",
    },
    {
      attrs: { ...base, row: "2" },
      expected: { chip: false, kind: "delta", text: "0.0%", tone: "neutral" },
      name: "no change: no arrow, neutral",
    },
    {
      attrs: { ...base, chip: "true", showSymbol: "false" },
      expected: { chip: true, kind: "delta", text: "18.3%", tone: "good" },
      name: "a chip without the symbol",
    },
    {
      attrs: { fmt: "pct0", value: "-0.12" },
      expected: { chip: false, kind: "delta", text: "-12% ▼", tone: "bad" },
      name: "a literal value without data",
    },
    {
      attrs: { ...base, data: [] },
      expected: { kind: "empty" },
      name: "no rows",
    },
  ])("$name", ({ attrs, expected }) => {
    expect(deltaModel(attrs)).toEqual(expected);
  });

  it("needs data or a value", () => {
    expect(() => deltaModel({ fmt: "pct1" })).toThrow("Delta: give data, or a value");
  });
});
