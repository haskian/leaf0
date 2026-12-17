// biome-ignore-all lint/style/useNamingConvention: keys are the SQL column names of the gallery
/** Tests of the Sparkline attributes and its ECharts option. */

import { describe, expect, test as it } from "bun:test";
import type { Row } from "../types.ts";
import { sparklineOption, sparklineSpec } from "./sparkline.ts";

// The gallery's daily revenue, as its query returns it.
const daily: readonly Row[] = [
  { day: "2026-03-01", revenue: 4120.5 },
  { day: "2026-03-02", revenue: 3890 },
  { day: "2026-03-03", revenue: null },
];
const base = { data: daily, dateCol: "day", valueCol: "revenue" };

/** The part of a series option that the tests read. */
interface SeriesView {
  /** The ECharts series type. */
  readonly type: string;
  /** The fill under the line; only an area has it. */
  readonly areaStyle?: unknown;
  /** The color that the `color` attribute sets. */
  readonly color?: string;
  /** The y value of each point. */
  readonly data: unknown[];
}

/**
 * Make the option of a Sparkline and return its first series; throws when there is
 * none.
 */
function firstSeries(attrs: Readonly<Record<string, unknown>>): SeriesView {
  const option = sparklineOption(sparklineSpec(attrs)) as unknown as {
    readonly series: readonly SeriesView[];
  };
  const [series] = option.series;
  if (series === undefined) {
    throw new Error("no series");
  }
  return series;
}

describe("sparklineSpec", () => {
  it("takes Evidence's defaults: a line, 50 by 15 pixels", () => {
    expect(sparklineSpec(base)).toMatchObject({
      height: 15,
      type: "line",
      width: 50,
    });
  });

  it("rejects an unknown type", () => {
    expect(() => sparklineSpec({ ...base, type: "pie" })).toThrow(
      'Sparkline: attribute "type" must be one of line, area, bar, got "pie"',
    );
  });
});

describe("sparklineOption", () => {
  it.each([
    { area: false, attrs: base, color: undefined, name: "line", type: "line" },
    {
      area: true,
      attrs: { ...base, type: "area" },
      color: undefined,
      name: "area fills",
      type: "line",
    },
    {
      area: false,
      attrs: { ...base, color: "teal", type: "bar" },
      color: "teal",
      name: "bar in a color",
      type: "bar",
    },
  ])("$name", ({ attrs, type, area, color }) => {
    const series = firstSeries(attrs);
    expect(series.type).toBe(type);
    expect(series.areaStyle !== undefined).toBe(area);
    expect(series.color).toBe(color);
    expect(series.data).toEqual([4120.5, 3890, null]);
  });
});
