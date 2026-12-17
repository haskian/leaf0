/** Tests for the chart tooltips. */

import { describe, expect, test as it } from "bun:test";
import { formatter } from "../fmt.ts";
import { axisTooltip, escapeHtml } from "./chart-tooltip.ts";

const marker = '<span class="marker"></span>';
// Parameters as ECharts passes them for an axis tooltip over two series.
const params = [
  { axisValueLabel: "2026-01", marker, seriesName: "Online", value: 41_250.5 },
  { axisValueLabel: "2026-01", marker, seriesName: "<Retail>", value: 30_120 },
];

/** Get the series names in the rows of a tooltip. */
function names(html: string): string[] {
  return [...html.matchAll(/<\/span>([^<]+)<\/span>/gu)].map((match) => match[1] ?? "");
}

describe("axisTooltip", () => {
  it.each([
    {
      expected: ["Online", "&lt;Retail&gt;"],
      name: "lists series in order, escaping names",
      params,
      stacked: false,
    },
    {
      expected: ["&lt;Retail&gt;", "Online"],
      name: "a stack lists its top series first",
      params,
      stacked: true,
    },
    {
      expected: ["Online"],
      name: "a single parameter object",
      params: params[0],
      stacked: false,
    },
  ])("$name", ({ params: input, stacked, expected }) => {
    const html = axisTooltip(formatter("eur"), stacked)(input);
    expect(html).toContain(">2026-01</div>");
    expect(html).toContain(">€41,251<");
    expect(names(html)).toEqual([...expected]);
  });
});

describe("escapeHtml", () => {
  it("escapes every HTML special character", () => {
    expect(escapeHtml(`<a href="x">Tom & Jerry's</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;",
    );
  });
});
