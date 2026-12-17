// biome-ignore-all lint/style/useNamingConvention: keys are the SQL column names of the gallery

/** Tests for the reference marks inside a chart. */

import { describe, expect, test as it } from "bun:test";
import type { EChartsOption } from "echarts";
import { formatter } from "../fmt.ts";
import type { Child, Row } from "../types.ts";
import {
  type AnnotationAxes,
  annotationMarks,
  type Marks,
  withMarks,
} from "./chart-annotations.ts";
import { lightTheme } from "./chart-theme.fixture.ts";

// A monthly revenue chart: months on a category axis, euros up the side.
const months: AnnotationAxes = {
  swapXY: false,
  x: "category",
  xFormat: String,
  yFormat: formatter("eur0k"),
};
const horizontalBars: AnnotationAxes = { ...months, swapXY: true };
// A scatter plot of price against rating: numbers on both axes.
const prices: AnnotationAxes = {
  swapXY: false,
  x: "value",
  xFormat: formatter("eur"),
  yFormat: formatter("0.0"),
};
// The gallery's promotions, one row per sale.
const promotions: readonly Row[] = [
  { ended: "2026-04", name: "Spring sale", started: "2026-04" },
  { ended: "2026-12", name: "Holidays", started: "2026-11" },
];

const dashed = { color: lightTheme.muted, type: "dashed", width: 1.3 };

/** Make a ReferenceLine child with the given attributes. */
function line(attrs: Readonly<Record<string, unknown>>): Child {
  return { attrs, name: "ReferenceLine" };
}

describe("annotationMarks", () => {
  it.each<{
    name: string;
    children: readonly Child[];
    axes: AnnotationAxes;
    expected: unknown;
  }>([
    { axes: months, children: [], expected: {}, name: "no annotations: no marks" },
    {
      axes: months,
      children: [line({ label: "Target", y: "250000" })],
      expected: {
        markLine: {
          data: [
            {
              label: expect.objectContaining({ formatter: "Target" }),
              lineStyle: dashed,
              yAxis: 250_000,
            },
          ],
          silent: true,
          symbol: ["none", "none"],
        },
      },
      name: "a line at y runs across, dashed and muted by default",
    },
    {
      axes: months,
      children: [line({ color: "teal", lineType: "solid", x: "2026-04" })],
      expected: {
        markLine: expect.objectContaining({
          data: [
            {
              label: expect.objectContaining({ color: "teal", formatter: "2026-04" }),
              lineStyle: { color: "teal", type: "solid", width: 1.3 },
              xAxis: "2026-04",
            },
          ],
        }),
      },
      name: "a line at x runs up the plot, labeled with its value, in its color",
    },
    {
      axes: horizontalBars,
      children: [line({ y: "100000" })],
      expected: {
        markLine: expect.objectContaining({
          data: [
            {
              label: expect.objectContaining({ formatter: "€100k" }),
              lineStyle: dashed,
              xAxis: 100_000,
            },
          ],
        }),
      },
      name: "on horizontal bars a line at y stands upright",
    },
    {
      axes: months,
      children: [
        {
          attrs: { data: promotions, label: "name", xMax: "ended", xMin: "started" },
          name: "ReferenceArea",
        },
      ],
      expected: {
        markArea: {
          data: [
            [
              expect.objectContaining({
                label: expect.objectContaining({ formatter: "Spring sale" }),
                xAxis: "2026-04",
              }),
              { xAxis: "2026-04" },
            ],
            [expect.objectContaining({ xAxis: "2026-11" }), { xAxis: "2026-12" }],
          ],
          silent: true,
        },
      },
      name: "with data, an area per row, attributes naming columns",
    },
    {
      axes: months,
      children: [{ attrs: { yMin: "200000" }, name: "ReferenceArea" }],
      expected: {
        markArea: expect.objectContaining({
          data: [
            [
              expect.objectContaining({
                itemStyle: { color: lightTheme.muted, opacity: 0.1 },
                yAxis: 200_000,
              }),
              {},
            ],
          ],
        }),
      },
      name: "an area with one side runs to the edges",
    },
    {
      axes: prices,
      children: [{ attrs: { x: "34", y: "4.9" }, name: "ReferencePoint" }],
      expected: {
        markPoint: {
          data: [
            expect.objectContaining({
              coord: [34, 4.9],
              label: expect.objectContaining({ formatter: "4.9" }),
              symbol: "circle",
            }),
          ],
        },
      },
      name: "a point on value axes, labeled with its y value",
    },
  ])("$name", ({ children, axes, expected }) => {
    expect(annotationMarks(children, axes, lightTheme)).toEqual(expected as object);
  });

  it.each([
    {
      child: line({ label: "Nothing" }),
      message: "ReferenceLine: give x for a vertical line or y for a horizontal one",
      name: "a line without x and y",
    },
    {
      child: { attrs: { label: "Sale" }, name: "ReferenceArea" },
      message: "ReferenceArea: give at least one of xMin, xMax, yMin and yMax",
      name: "an area without sides",
    },
    {
      child: { attrs: { x: "34" }, name: "ReferencePoint" },
      message: "ReferencePoint: give both x and y",
      name: "a point without y",
    },
    {
      child: line({ data: promotions, x: "month" }),
      message: "ReferenceLine: column month not found; available: ended, name, started",
      name: "data without the named column",
    },
    {
      child: line({ lineType: "wavy", y: "1" }),
      message:
        'ReferenceLine: attribute "lineType" must be one of solid, dashed, dotted',
      name: "an unknown line type",
    },
  ])("rejects $name", ({ child, message }) => {
    expect(() => annotationMarks([child], months, lightTheme)).toThrow(message);
  });
});

describe("withMarks", () => {
  const option: EChartsOption = {
    series: [
      { data: [1, 2], name: "Revenue", type: "line" },
      { data: [3, 4], name: "Target", type: "line" },
    ],
  };
  const marks = { markLine: { data: [{ yAxis: 3 }] } };

  it("puts the marks on the first series only", () => {
    expect(withMarks(option, marks).series).toEqual([
      {
        data: [1, 2],
        markLine: { data: [{ yAxis: 3 }] },
        name: "Revenue",
        type: "line",
      },
      { data: [3, 4], name: "Target", type: "line" },
    ]);
  });

  it.each<{ name: string; marks: Marks; option: EChartsOption }>([
    { marks: {}, name: "no marks", option },
    { marks, name: "no series", option: { series: [] } },
  ])("$name: the option stays as it was", ({ option: given, marks: added }) => {
    expect(withMarks(given, added)).toBe(given);
  });
});
