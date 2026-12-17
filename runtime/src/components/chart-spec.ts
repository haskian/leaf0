/** The attributes of LineChart, AreaChart and BarChart, read once into one shape. */

import { checkFormat } from "../fmt.ts";
import type { Row } from "../types.ts";
import {
  type Attrs,
  booleanAttr,
  checkColumns,
  enumAttr,
  rowsAttr,
  textAttr,
  withDefaults,
} from "./attrs.ts";
import schema from "./schema.json" with { type: "json" };

/** The kind of axis chart. */
type ChartKind = "line" | "area" | "bar";
/**
 * How the series of one x value combine.
 *
 * They are side by side, on top of each other, or on top of each other as
 * shares of 100%.
 */
type Stacking = "none" | "stacked" | "stacked100";

/** The checked attributes of an axis chart. */
interface ChartSpec {
  /** The kind of chart. */
  readonly kind: ChartKind;
  /** The component name for error messages, such as "LineChart". */
  readonly component: string;
  /** The rows of the `data` attribute. */
  readonly rows: readonly Row[];
  /** The x column; without it, the first column is x. */
  readonly x: string | undefined;
  /** The y columns; without them, each number column is a y. */
  readonly y: readonly string[] | undefined;
  /** The column whose values split the rows into series. */
  readonly series: string | undefined;
  /** The format of the x values. */
  readonly xFmt: string | undefined;
  /** The format of the y values. */
  readonly yFmt: string | undefined;
  /** The title above the chart. */
  readonly title: string | undefined;
  /** The text below the title. */
  readonly subtitle: string | undefined;
  /** How the series of one x value combine. */
  readonly stacking: Stacking;
  /** Draw the bars horizontally, with x on the vertical axis. */
  readonly swapXY: boolean;
  /** The range input that brushing the chart sets. */
  readonly brush: string | undefined;
}

/** The component name of each kind of chart. */
const componentNames: Readonly<Record<ChartKind, string>> = {
  area: "AreaChart",
  bar: "BarChart",
  line: "LineChart",
};

/** The values of the `type` attribute for each chart kind that can stack. */
const stackTypes: Readonly<Record<Exclude<ChartKind, "line">, readonly string[]>> = {
  area: schema.components.AreaChart.attrs.type.values,
  bar: schema.components.BarChart.attrs.type.values,
};

/**
 * Read an attribute that names one column or many, such as `y="revenue"` or
 * `y={['revenue', 'target']}`.
 *
 * Throws a TypeError when the value is not a column name or a list of them.
 */
function columnsAttr(
  component: string,
  attrs: Attrs,
  name: string,
): readonly string[] | undefined {
  const value = attrs[name];
  if (value === undefined || value === null) {
    return;
  }
  if (typeof value === "string" && value !== "") {
    return [value];
  }
  if (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((item) => typeof item === "string")
  ) {
    return value;
  }
  throw new TypeError(
    `${component}: attribute "${name}" must be a column name or an array of column names, got ${JSON.stringify(value)}`,
  );
}

/**
 * Find how the series of a chart combine.
 *
 * Areas always stack, as in Evidence. Bars stack unless grouped. Lines never stack.
 */
function stackingOf(kind: ChartKind, component: string, attrs: Attrs): Stacking {
  if (kind === "line") {
    return "none";
  }
  const type = enumAttr(component, attrs, "type", stackTypes[kind]);
  if (type === "grouped") {
    return "none";
  }
  if (type === "stacked100") {
    return "stacked100";
  }
  return "stacked";
}

/**
 * Read and check the attributes of an axis chart.
 *
 * Throws when an attribute is not valid, when a column is not in the data, or
 * when the chart has both a brush and `swapXY`.
 */
function chartSpec(kind: ChartKind, attributes: Attrs): ChartSpec {
  const component = componentNames[kind];
  const attrs = withDefaults(component, attributes);
  const rows = rowsAttr(component, attrs, "data");
  const x = textAttr(attrs, "x");
  const y = columnsAttr(component, attrs, "y");
  const series = textAttr(attrs, "series");
  const xFmt = textAttr(attrs, "xFmt");
  const yFmt = textAttr(attrs, "yFmt");
  checkFormat(xFmt);
  checkFormat(yFmt);
  checkColumns(
    component,
    rows,
    [x, ...(y ?? []), series].filter((column) => column !== undefined),
  );
  const swapXy = kind === "bar" && booleanAttr(component, attrs, "swapXY");
  const brush = textAttr(attrs, "brush");
  if (swapXy && brush !== undefined) {
    throw new Error(
      `${component}: brush selects along a horizontal x axis; drop swapXY`,
    );
  }
  return {
    brush,
    component,
    kind,
    rows,
    series,
    stacking: stackingOf(kind, component, attrs),
    subtitle: textAttr(attrs, "subtitle"),
    swapXY: swapXy,
    title: textAttr(attrs, "title"),
    x,
    xFmt,
    y,
    yFmt,
  };
}

export type { ChartKind, ChartSpec, Stacking };
export { chartSpec };
