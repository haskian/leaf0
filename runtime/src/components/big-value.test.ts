/** Tests for the BigValue model: its figure, title and comparison. */

// biome-ignore-all lint/style/useNamingConvention: keys are the SQL column names of the dashboard
import { describe, expect, test as it } from "bun:test";
import type { Row } from "../types.ts";
import { type BigValueModel, bigValueModel, type Comparison } from "./big-value.ts";

// A row of the dashboard's kpis query.
const kpis: readonly Row[] = [
  {
    customer_growth: -0.0125,
    customers: 158,
    margin: 0.3412,
    margin_change: 0,
    order_value: 412.5,
    order_value_growth: null,
    revenue: 1_284_500.25,
    revenue_growth: 0.083,
  },
];

const base = {
  comparison: "revenue_growth",
  comparisonFmt: "pct1",
  comparisonTitle: "vs last year",
  data: kpis,
  fmt: "eur",
  title: "Revenue",
  value: "revenue",
};

/** Give the expected model of the revenue figure with a comparison. */
function revenueWith(comparison: Comparison | undefined): BigValueModel {
  return {
    content: { comparison, fmt: "eur", kind: "value", value: 1_284_500.25 },
    title: "Revenue",
  };
}

/** One case of the model test. */
interface ModelCase {
  /** The case name, after the branch it covers. */
  readonly name: string;
  /** The attributes of the BigValue. */
  readonly attrs: Readonly<Record<string, unknown>>;
  /** The model the attributes give. */
  readonly expected: BigValueModel;
}

const modelCases: readonly ModelCase[] = [
  {
    attrs: base,
    expected: revenueWith({
      arrow: "▲",
      fmt: "pct1",
      title: "vs last year",
      tone: "good",
      value: 0.083,
    }),
    name: "a rise is good",
  },
  {
    attrs: { ...base, downIsGood: "true" },
    expected: revenueWith({
      arrow: "▲",
      fmt: "pct1",
      title: "vs last year",
      tone: "bad",
      value: 0.083,
    }),
    name: "downIsGood turns a rise bad",
  },
  {
    attrs: {
      ...base,
      comparison: "customer_growth",
      comparisonTitle: undefined,
      fmt: "num0",
      title: undefined,
      value: "customers",
    },
    expected: {
      content: {
        comparison: {
          arrow: "▼",
          fmt: "pct1",
          title: "Customer Growth",
          tone: "bad",
          value: -0.0125,
        },
        fmt: "num0",
        kind: "value",
        value: 158,
      },
      title: "Customers",
    },
    name: "a fall is bad; titles default to the column titles",
  },
  {
    attrs: { ...base, comparison: "customer_growth", downIsGood: true },
    expected: revenueWith({
      arrow: "▼",
      fmt: "pct1",
      title: "vs last year",
      tone: "good",
      value: -0.0125,
    }),
    name: "downIsGood turns a fall good",
  },
  {
    attrs: { ...base, comparison: "margin_change" },
    expected: revenueWith({
      arrow: "",
      fmt: "pct1",
      title: "vs last year",
      tone: "neutral",
      value: 0,
    }),
    name: "no change is neutral",
  },
  {
    attrs: { ...base, comparison: "order_value_growth" },
    expected: revenueWith({
      arrow: "",
      fmt: "pct1",
      title: "vs last year",
      tone: "neutral",
      value: null,
    }),
    name: "a missing comparison is neutral",
  },
  {
    attrs: { data: kpis, value: "order_value" },
    expected: {
      content: { comparison: undefined, fmt: undefined, kind: "value", value: 412.5 },
      title: "Order Value",
    },
    name: "no comparison",
  },
  {
    attrs: { ...base, data: [] },
    expected: { content: { kind: "empty" }, title: "Revenue" },
    name: "no rows",
  },
];

describe("bigValueModel", () => {
  it.each(modelCases)("$name", ({ attrs, expected }) => {
    expect(bigValueModel(attrs)).toEqual(expected);
  });

  it.each([
    {
      attrs: { ...base, value: "profit" },
      error: "BigValue: column profit not found",
      name: "unknown value column",
    },
    {
      attrs: { ...base, comparison: "growth" },
      error: "BigValue: column growth not found",
      name: "unknown comparison column",
    },
    {
      attrs: { data: kpis },
      error: 'BigValue: attribute "value" is required',
      name: "no value",
    },
    {
      attrs: { ...base, data: "kpis" },
      error: 'BigValue: attribute "data" must be rows',
      name: "data that is not rows",
    },
    {
      attrs: { ...base, downIsGood: "yes" },
      error: 'BigValue: attribute "downIsGood" must be true or false',
      name: "a bad boolean",
    },
  ])("rejects $name", ({ attrs, error }) => {
    expect(() => bigValueModel(attrs)).toThrow(error);
  });
});
