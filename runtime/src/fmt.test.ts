/** Tests of the value formats. */

import { describe, expect, test as it } from "bun:test";
import { fmt, formatter } from "./fmt.ts";

const unknownUsd3 = /Unknown format "usd3"/u;
const unknownWord = /Unknown format "revenue"/u;
const unknownEmpty = /Unknown format ""/u;
const unknownFormat = /Unknown format/u;
const invalidFormat = /Invalid format/u;

/** A value, its format and the text it must show. */
interface Case {
  /** The name of the case. */
  readonly name: string;
  /** The value to format. */
  readonly value: unknown;
  /** The format name or code; none gives the auto format. */
  readonly code?: string;
  /** The text that the format must give. */
  readonly expected: string;
}

// Inputs and outputs from the format tables in Evidence's formatting docs, plus
// the edges each branch exposes.
const cases: readonly Case[] = [
  { code: "usd", expected: "-", name: "null shows a dash", value: null },
  { expected: "-", name: "undefined shows a dash", value: undefined },
  { expected: "0", name: "auto keeps zero", value: 0 },
  { expected: "12.3", name: "auto shows three digits", value: 12.3456 },
  {
    expected: "1,235k",
    name: "auto adds a unit to large values",
    value: 1_234_567.891,
  },
  { expected: "-12.3", name: "auto sizes negatives by magnitude", value: -12.3456 },
  { expected: "North", name: "auto leaves text", value: "North" },
  { expected: "true", name: "auto leaves booleans", value: true },
  {
    expected: "2022-01-09",
    name: "auto shows a date as ISO",
    value: new Date("2022-01-09T00:00:00Z"),
  },
  {
    code: "usd",
    expected: "$412",
    name: "usd auto drops cents of hundreds",
    value: 412.17,
  },
  {
    code: "usd",
    expected: "$12.50",
    name: "usd auto shows cents in pairs",
    value: 12.5,
  },
  { code: "usd", expected: "$0", name: "usd auto keeps zero", value: 0 },
  { code: "usd", expected: "$64.3k", name: "usd auto in thousands", value: 64_301.12 },
  { code: "usd", expected: "-$1,235k", name: "usd auto negative", value: -1_234_567 },
  {
    code: "usd",
    expected: "$9.78B",
    name: "usd auto in billions",
    value: 9_784_564_301.12,
  },
  { code: "usd", expected: "North", name: "usd leaves text", value: "North" },
  { code: "USD", expected: "$412", name: "names ignore case", value: 412.17 },
  { code: "eur", expected: "€7.04k", name: "eur auto", value: 7043.123 },
  { code: "jpy", expected: "¥1,235", name: "jpy auto", value: 1234.5 },
  { code: "usd0", expected: "$7,043", name: "currency 0 decimals", value: 7043.123 },
  { code: "usd1", expected: "$7,043.1", name: "currency 1 decimal", value: 7043.123 },
  { code: "aud2", expected: "A$1,234.50", name: "currency 2 decimals", value: 1234.5 },
  { code: "cad0k", expected: "C$64k", name: "currency 0k", value: 64_301.12 },
  { code: "usd1k", expected: "$64.3k", name: "currency 1k", value: 64_301.12 },
  { code: "eur2m", expected: "€4.56M", name: "currency 2m", value: 4_564_301.12 },
  { code: "gbp0b", expected: "£10B", name: "currency 0b", value: 9_784_564_301.12 },
  { code: "sek", expected: "kr412", name: "sek symbol", value: 412.17 },
  { code: "rub1", expected: "rub412.2", name: "rub symbol", value: 412.17 },
  { code: "num0", expected: "11", name: "num0", value: 11.231_68 },
  { code: "num4", expected: "11.2317", name: "num4", value: 11.231_68 },
  { code: "num0k", expected: "64k", name: "num0k", value: 64_201 },
  { code: "num1m", expected: "42.5M", name: "num1m", value: 42_539_483 },
  { code: "num2b", expected: "1.38B", name: "num2b", value: 1_384_937_584 },
  {
    code: "num1",
    expected: "1,234.5",
    name: "numeric text is a number",
    value: "1234.5",
  },
  { code: "num0", expected: "NaN", name: "NaN stays NaN", value: Number.NaN },
  { code: "id", expected: "921594675", name: "id", value: 921_594_675 },
  { code: "fract", expected: " 1/4", name: "fract", value: 0.25 },
  { code: "mult", expected: "5.3x", name: "mult", value: 5.32 },
  { code: "mult0", expected: "5x", name: "mult0", value: 5.32 },
  { code: "mult2", expected: "5.32x", name: "mult2", value: 5.32 },
  { code: "sci", expected: "1.65E+4", name: "sci", value: 16_546.1561 },
  {
    code: "pct",
    expected: "73.1%",
    name: "pct auto keeps data precision",
    value: 0.731,
  },
  { code: "pct", expected: "50%", name: "pct auto whole percent", value: 0.5 },
  { code: "pct0", expected: "73%", name: "pct0", value: 0.731 },
  { code: "pct1", expected: "73.1%", name: "pct1", value: 0.731 },
  { code: "pct3", expected: "73.100%", name: "pct3", value: 0.731 },
  { code: "ddd", expected: "Sun", name: "ddd", value: "2022-01-09 12:45" },
  { code: "dddd", expected: "Sunday", name: "dddd", value: "2022-01-09 12:45" },
  { code: "mmm", expected: "Jan", name: "mmm", value: "2022-01-09" },
  { code: "mmmm", expected: "January", name: "mmmm", value: "2022-01-09" },
  { code: "yyyy", expected: "2022", name: "yyyy", value: "2022-01-09" },
  { code: "shortdate", expected: "Jan 9/22", name: "shortdate", value: "2022-01-09" },
  {
    code: "longdate",
    expected: "January 9, 2022",
    name: "longdate",
    value: "2022-01-09",
  },
  {
    code: "fulldate",
    expected: "Sunday January 9, 2022",
    name: "fulldate",
    value: "2022-01-09",
  },
  { code: "mdy", expected: "1/9/22", name: "mdy", value: "2022-01-09" },
  { code: "dmy", expected: "9/1/22", name: "dmy", value: "2022-01-09" },
  { code: "hms", expected: "11:45:03 AM", name: "hms", value: "2022-01-09T11:45:03" },
  {
    code: "longdate",
    expected: "January 9, 2022",
    name: "a Date reads its UTC wall clock",
    value: new Date("2022-01-09T00:00:00Z"),
  },
  {
    code: "longdate",
    expected: "January 9, 2022",
    name: "a date string drops its zone and fraction",
    value: "2022-01-09 00:00:00.000Z",
  },
  {
    code: "longdate",
    expected: "not a date",
    name: "bad date stays",
    value: "not a date",
  },
  { code: "$#,##0.0", expected: "$1,234.6", name: "Excel code", value: 1234.56 },
  {
    code: '#,##0.00 "mpg"',
    expected: "23.46 mpg",
    name: "Excel code with a quoted suffix",
    value: 23.456,
  },
  { code: "0.0;(0.0)", expected: "(5.0)", name: "Excel negative section", value: -5 },
  {
    code: "yyyy-mm",
    expected: "2022-01",
    name: "Excel date code",
    value: "2022-01-09",
  },
  { code: "General", expected: "1234.5678", name: "General", value: 1234.5678 },
];

describe("fmt", () => {
  it.each(cases)("$name", ({ value, code, expected }) => {
    expect(fmt(value, code)).toBe(expected);
  });

  it.each([
    { code: "usd3", message: unknownUsd3, name: "typo of a name" },
    { code: "revenue", message: unknownWord, name: "a bare word" },
    { code: "", message: unknownEmpty, name: "empty" },
    { code: '#,##0"x', message: invalidFormat, name: "unterminated quote" },
  ])("throws on $name", ({ code, message }) => {
    expect(() => fmt(1, code)).toThrow(message);
  });
});

describe("formatter", () => {
  const revenue = [250_000, 310_000, 420_000];

  it.each([
    {
      code: "usd",
      column: revenue,
      expected: ["$0k", "$100k", "$500k", "-"],
      name: "a column sizes the unit for every value",
    },
    {
      code: undefined,
      column: revenue,
      expected: ["0k", "100k", "500k", "-"],
      name: "no code sizes from the column too",
    },
    {
      code: "usd",
      column: [],
      expected: ["$0", "$100,000", "$500,000", "-"],
      name: "no column shows the full value",
    },
    {
      code: undefined,
      column: [],
      expected: ["0", "100,000", "500,000", "-"],
      name: "no code and no column shows plain numbers",
    },
    {
      code: "pct",
      column: [],
      expected: ["0%", "10,000,000%", "50,000,000%", "-"],
      name: "pct without a column shows whole percents",
    },
    {
      code: "usd",
      column: ["North", null],
      expected: ["$0", "$100,000", "$500,000", "-"],
      name: "a column without numbers has no summary",
    },
  ])("$name", ({ code, column, expected }) => {
    const format = formatter(code, column);
    expect([0, 100_000, 500_000, null].map(format)).toEqual([...expected]);
  });

  it("throws on an unknown code before any value", () => {
    expect(() => formatter("dollars")).toThrow(unknownFormat);
  });
});
