/**
 * The ReferenceLine, ReferenceArea and ReferencePoint marks inside a chart.
 *
 * They become ECharts markLine, markArea and markPoint on the first series of
 * the chart. Each takes literal values, or with `data`, one row for each mark
 * and column names in the attributes.
 */

import type {
  EChartsOption,
  MarkAreaComponentOption,
  MarkLineComponentOption,
  MarkPointComponentOption,
  SeriesOption,
} from "echarts";
import type { Formatter } from "../fmt.ts";
import type { Child, Row } from "../types.ts";
import {
  type Attrs,
  checkColumns,
  enumAttr,
  rowsAttr,
  textAttr,
  withDefaults,
} from "./attrs.ts";
import { categoryKey, toNumber } from "./chart-data.ts";
import type { ChartTheme } from "./chart-theme.ts";
import schema from "./schema.json" with { type: "json" };

/** The line styles of a ReferenceLine. */
type LineType = "solid" | "dashed" | "dotted";

/** The axes of the chart that the marks go on. */
interface AnnotationAxes {
  /** How the x axis of the chart places values: by category name or by number. */
  readonly x: "category" | "value";
  /** A horizontal bar chart draws x along the side and y along the bottom. */
  readonly swapXY: boolean;
  /** The format of x values in default labels. */
  readonly xFormat: Formatter;
  /** The format of y values in default labels. */
  readonly yFormat: Formatter;
}

/** The ECharts marks to put on a series; a key is absent when it has no mark. */
interface Marks {
  /** The reference lines. */
  readonly markLine?: MarkLineComponentOption;
  /** The reference areas. */
  readonly markArea?: MarkAreaComponentOption;
  /** The reference points. */
  readonly markPoint?: MarkPointComponentOption;
}

/** The values of one mark: literals, or the cells of one row. */
type Values = Readonly<Record<string, unknown>>;

/** One ECharts markLine item. */
type MarkLineItem = NonNullable<MarkLineComponentOption["data"]>[number];
/** One ECharts markArea item: its two corners. */
type MarkAreaItem = NonNullable<MarkAreaComponentOption["data"]>[number];
/** One ECharts markPoint item. */
type MarkPointItem = NonNullable<MarkPointComponentOption["data"]>[number];

/** The values of the `lineType` attribute. */
const lineTypes = schema.components.ReferenceLine.attrs.lineType
  .values as readonly LineType[];
/** The width of a reference line, in pixels. */
const lineWidth = 1.3;
/** The fill opacity of a reference area. */
const areaOpacity = 0.1;
/** The size of a reference point, in pixels. */
const pointSize = 9;
/** The font size of a mark label, in pixels. */
const labelSize = 11;
/** The attributes that give a value of each mark; with `data`, they name columns. */
const valueAttrs: Readonly<Record<string, readonly string[]>> = {
  ReferenceArea: ["xMin", "xMax", "yMin", "yMax", "label"],
  ReferenceLine: ["x", "y", "label"],
  ReferencePoint: ["x", "y", "label"],
};

/**
 * Read an x value of a mark, or undefined when it has none.
 *
 * Literal attributes are text, so a value axis reads them as numbers. A category
 * axis matches them to the category names that the chart draws.
 */
function xValue(axes: AnnotationAxes, value: unknown): number | string | undefined {
  if (value === undefined || value === null || value === "") {
    return;
  }
  if (axes.x === "value") {
    return toNumber(value) ?? undefined;
  }
  return categoryKey(value);
}

/** Read a y value of a mark as a number, or undefined when it has none. */
function yValue(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") {
    return;
  }
  return toNumber(value) ?? undefined;
}

/**
 * Make the ECharts keys of a point.
 *
 * The x and y values change places on a horizontal bar chart.
 */
function coords(
  axes: AnnotationAxes,
  x: number | string | undefined,
  y: number | undefined,
): { xAxis?: number | string; yAxis?: number | string } {
  const [across, up] = axes.swapXY ? [y, x] : [x, y];
  return {
    ...(across === undefined ? {} : { xAxis: across }),
    ...(up === undefined ? {} : { yAxis: up }),
  };
}

/**
 * Get the values of each mark of one annotation.
 *
 * With `data`, there is one mark for each row, and each attribute names a column.
 * Without `data`, there is one mark from the attribute values. Throws when a
 * column is not in the data.
 */
function markValues(component: string, attrs: Attrs): Values[] {
  const names = valueAttrs[component] ?? [];
  if (attrs["data"] === undefined) {
    return [Object.fromEntries(names.map((name) => [name, attrs[name]]))];
  }
  const rows: readonly Row[] = rowsAttr(component, attrs, "data");
  const columns = names.flatMap((name) => {
    const column = textAttr(attrs, name);
    return column === undefined ? [] : [[name, column] as const];
  });
  checkColumns(
    component,
    rows,
    columns.map(([, column]) => column),
  );
  return rows.map((row) =>
    Object.fromEntries(columns.map(([name, column]) => [name, row[column]])),
  );
}

/** Get the label of a mark, or the fallback text when it has no label. */
function labelText(values: Values, fallback: string): string {
  const label = values["label"];
  return label === undefined || label === null ? fallback : String(label);
}

/**
 * Make the markLine item of a ReferenceLine.
 *
 * Throws when the line has no x and no y.
 */
function referenceLine(
  attrs: Attrs,
  values: Values,
  axes: AnnotationAxes,
  theme: ChartTheme,
): MarkLineItem {
  const x = xValue(axes, values["x"]);
  const y = yValue(values["y"]);
  if (x === undefined && y === undefined) {
    throw new Error(
      "ReferenceLine: give x for a vertical line or y for a horizontal one",
    );
  }
  const color = textAttr(attrs, "color") ?? theme.muted;
  const type = enumAttr("ReferenceLine", attrs, "lineType", lineTypes) ?? "dashed";
  // A line at y runs across the plot; a line at x runs up it.
  const line =
    y === undefined ? coords(axes, x, undefined) : coords(axes, undefined, y);
  const fallback = y === undefined ? axes.xFormat(values["x"]) : axes.yFormat(y);
  return {
    ...line,
    label: {
      color,
      fontSize: labelSize,
      formatter: labelText(values, fallback),
      position: "insideEndTop",
    },
    lineStyle: { color, type, width: lineWidth },
  };
}

/**
 * Make the markArea item of a ReferenceArea.
 *
 * Throws when the area has no xMin, xMax, yMin or yMax.
 */
function referenceArea(
  attrs: Attrs,
  values: Values,
  axes: AnnotationAxes,
  theme: ChartTheme,
): MarkAreaItem {
  const xMin = xValue(axes, values["xMin"]);
  const xMax = xValue(axes, values["xMax"]);
  const yMin = yValue(values["yMin"]);
  const yMax = yValue(values["yMax"]);
  if ([xMin, xMax, yMin, yMax].every((value) => value === undefined)) {
    throw new Error("ReferenceArea: give at least one of xMin, xMax, yMin and yMax");
  }
  const color = textAttr(attrs, "color") ?? theme.muted;
  // A side left out runs to the edge of the plot.
  return [
    {
      ...coords(axes, xMin, yMin),
      itemStyle: { color, opacity: areaOpacity },
      label: {
        color,
        fontSize: labelSize,
        formatter: labelText(values, ""),
        position: "insideTopLeft",
      },
    },
    coords(axes, xMax, yMax),
  ];
}

/**
 * Make the markPoint item of a ReferencePoint.
 *
 * Throws when the point does not have both x and y.
 */
function referencePoint(
  attrs: Attrs,
  values: Values,
  axes: AnnotationAxes,
  theme: ChartTheme,
): MarkPointItem {
  const x = xValue(axes, values["x"]);
  const y = yValue(values["y"]);
  if (x === undefined || y === undefined) {
    throw new Error("ReferencePoint: give both x and y");
  }
  const color = textAttr(attrs, "color") ?? theme.text;
  const { xAxis: across, yAxis: up } = coords(axes, x, y);
  return {
    coord: [across ?? 0, up ?? 0],
    name: labelText(values, ""),
    itemStyle: { borderColor: theme.surface, borderWidth: 2, color },
    label: {
      color,
      fontSize: labelSize,
      formatter: labelText(values, axes.yFormat(y)),
      position: "top",
    },
    symbol: "circle",
    symbolSize: pointSize,
  };
}

/**
 * Make the marks of the annotation children of a chart; other children have no effect.
 *
 * Throws when an annotation has attributes that are not valid.
 */
function annotationMarks(
  children: readonly Child[],
  axes: AnnotationAxes,
  theme: ChartTheme,
): Marks {
  const lines: MarkLineItem[] = [];
  const areas: MarkAreaItem[] = [];
  const points: MarkPointItem[] = [];
  for (const child of children) {
    const attrs = withDefaults(child.name, child.attrs);
    for (const values of markValues(child.name, attrs)) {
      if (child.name === "ReferenceLine") {
        lines.push(referenceLine(attrs, values, axes, theme));
      } else if (child.name === "ReferenceArea") {
        areas.push(referenceArea(attrs, values, axes, theme));
      } else if (child.name === "ReferencePoint") {
        points.push(referencePoint(attrs, values, axes, theme));
      }
    }
  }
  return {
    ...(lines.length === 0
      ? {}
      : { markLine: { data: lines, silent: true, symbol: ["none", "none"] } }),
    ...(areas.length === 0 ? {} : { markArea: { data: areas, silent: true } }),
    ...(points.length === 0 ? {} : { markPoint: { data: points } }),
  };
}

/** Put the marks on the first series of an option; without marks, it is the same. */
function withMarks(option: EChartsOption, marks: Marks): EChartsOption {
  const series = Array.isArray(option.series) ? option.series : [];
  const [first, ...rest] = series as SeriesOption[];
  if (first === undefined || Object.keys(marks).length === 0) {
    return option;
  }
  return { ...option, series: [{ ...first, ...marks } as SeriesOption, ...rest] };
}

export type { AnnotationAxes, Marks };
export { annotationMarks, withMarks };
