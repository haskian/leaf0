/**
 * BoxPlot: one box per row, from statistics the query has already computed, as
 * in Evidence. Without `min` and `max` the whiskers end at the box.
 */

import type { BoxplotSeriesOption, EChartsOption } from "echarts";
import type { Row } from "../types.ts";
import { type Attrs, rowsAttr, withDefaults } from "./attrs.ts";
import { toNumber } from "./chart-data.ts";
import {
  columnAttr,
  type Figure,
  figureChart,
  figureFrame,
  fmtAttr,
  optionalColumn,
} from "./chart-figure.ts";
import { plotGrid, plotHeight, valueFormats } from "./chart-option.ts";
import { type ChartTheme, withAlpha } from "./chart-theme.ts";
import { itemTooltip } from "./chart-tooltip.ts";

/** The tag name, for error messages and defaults. */
const component = "BoxPlot";

/** The columns that hold the statistics of each box. */
interface BoxColumns {
  /** The column of the box names on the x axis. */
  readonly name: string;
  /** The column of the low whisker, or undefined to end it at the box. */
  readonly min: string | undefined;
  /** The column of the box bottom. */
  readonly intervalBottom: string;
  /** The column of the line inside the box. */
  readonly midpoint: string;
  /** The column of the box top. */
  readonly intervalTop: string;
  /** The column of the high whisker, or undefined to end it at the box. */
  readonly max: string | undefined;
}

/** One box, ready for ECharts. */
interface Box {
  /** The name of the box on the x axis. */
  readonly name: string;
  /** Low whisker, box bottom, midpoint, box top, high whisker. */
  readonly values: readonly [number, number, number, number, number];
}

/** The opacity of the box fill. */
const boxFill = 0.16;
/** The smallest and largest box width in pixels, for ECharts. */
const boxWidth = ["24", "48"];
/** The tooltip labels of the values, highest first. */
const boxLabels = [
  "Max",
  "Interval top",
  "Midpoint",
  "Interval bottom",
  "Min",
] as const;

/**
 * Read one box from each row.
 *
 * A row without a midpoint or an interval has no box.
 */
function boxes(rows: readonly Row[], columns: BoxColumns): Box[] {
  return rows.flatMap((row) => {
    const bottom = toNumber(row[columns.intervalBottom]);
    const mid = toNumber(row[columns.midpoint]);
    const top = toNumber(row[columns.intervalTop]);
    if (bottom === null || mid === null || top === null) {
      return [];
    }
    const low =
      columns.min === undefined ? bottom : (toNumber(row[columns.min]) ?? bottom);
    const high = columns.max === undefined ? top : (toNumber(row[columns.max]) ?? top);
    return [
      {
        name: String(row[columns.name] ?? "null"),
        values: [low, bottom, mid, top, high],
      },
    ];
  });
}

/** The part of the ECharts tooltip parameter that the tooltip reads. */
interface TooltipParam {
  /** The name of the box. */
  readonly name?: string;
  /** The box index, then the five values of the box. */
  readonly value?: readonly number[];
}

/** Build the ECharts option that draws the boxes. */
function boxOption(
  items: readonly Box[],
  yFmt: string | undefined,
  theme: ChartTheme,
): EChartsOption {
  const { axis, value } = valueFormats(
    yFmt,
    items.flatMap((box) => box.values),
  );
  const color = theme.palette[0] ?? theme.text;
  const series: BoxplotSeriesOption = {
    boxWidth,
    data: items.map((box) => [...box.values]),
    itemStyle: {
      borderColor: color,
      borderWidth: 1.5,
      color: withAlpha(color, boxFill),
    },
    type: "boxplot",
  };
  return {
    grid: plotGrid(false),
    series: [series],
    tooltip: {
      confine: true,
      formatter: (params: unknown) => {
        const item = params as TooltipParam;
        // Highest first, as the box reads.
        const values = (item.value ?? []).slice(1).toReversed();
        return itemTooltip(
          item.name ?? "",
          boxLabels.map((label, index) => [label, value(values[index])]),
        );
      },
      trigger: "item",
    },
    xAxis: { data: items.map((box) => box.name), type: "category" },
    yAxis: {
      axisLabel: { formatter: (number: number) => axis(number) },
      scale: true,
      type: "value",
    },
  };
}

/**
 * Build the BoxPlot figure from its attributes; no boxes give no plot.
 *
 * Throws when `data` is not rows or a required column is missing.
 */
function boxPlotFigure(given: Attrs): Figure {
  const attrs = withDefaults(component, given);
  const rows = rowsAttr(component, attrs, "data");
  const columns: BoxColumns = {
    intervalBottom: columnAttr(component, attrs, rows, "intervalBottom"),
    intervalTop: columnAttr(component, attrs, rows, "intervalTop"),
    max: optionalColumn(component, attrs, rows, "max"),
    midpoint: columnAttr(component, attrs, rows, "midpoint"),
    min: optionalColumn(component, attrs, rows, "min"),
    name: columnAttr(component, attrs, rows, "name"),
  };
  const yFmt = fmtAttr(attrs, "yFmt");
  const frame = figureFrame(attrs);
  const items = boxes(rows, columns);
  if (items.length === 0) {
    return { ...frame, plot: undefined };
  }
  return {
    ...frame,
    plot: (theme) => ({
      height: plotHeight(false),
      option: boxOption(items, yFmt, theme),
    }),
  };
}

/** The BoxPlot component. */
const boxPlot = figureChart(boxPlotFigure);

export { boxes, boxPlot, boxPlotFigure };
