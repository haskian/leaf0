/** Heatmap: a grid of x and y categories, each cell colored by its value. */

import type { EChartsOption } from "echarts";
import { formatter } from "../fmt.ts";
import type { Row } from "../types.ts";
import {
  type Attrs,
  booleanAttr,
  numberAttr,
  rowsAttr,
  withDefaults,
} from "./attrs.ts";
import { categoryKey, toNumber } from "./chart-data.ts";
import {
  columnAttr,
  type Figure,
  figureChart,
  figureFrame,
  fmtAttr,
} from "./chart-figure.ts";
import { plotGrid, plotHeight } from "./chart-option.ts";
import type { ChartTheme } from "./chart-theme.ts";
import { itemTooltip } from "./chart-tooltip.ts";
import {
  cellTextColor,
  type HeatScale,
  heatScale,
  heatVisualMap,
} from "./heat-scale.ts";
import { columnTitle } from "./titles.ts";

const component = "Heatmap";

/** The Heatmap attributes, checked and with their defaults. */
interface HeatmapSpec {
  /** The column of the x category. */
  readonly x: string;
  /** The column of the y category. */
  readonly y: string;
  /** The column of the cell value. */
  readonly value: string;
  /** The format of the cell value. */
  readonly valueFmt: string | undefined;
  /** Show the value as text on each cell. */
  readonly valueLabels: boolean;
  /** The low end of the color scale; the smallest value when not set. */
  readonly min: number | undefined;
  /** The high end of the color scale; the largest value when not set. */
  readonly max: number | undefined;
}

/** The grid of cells that the rows make. */
interface Cells {
  /** The distinct x values, in the order they first appear. */
  readonly xs: readonly string[];
  /** The distinct y values, in the order they first appear. */
  readonly ys: readonly string[];
  /** Each cell as [x index, y index, value]; the rows of one cell add up. */
  readonly cells: readonly (readonly [number, number, number])[];
}

/** The height of a row of cells; the rows set the plot height. */
const cellHeight = 36;
const cellGap = 2;
const cellRadius = 4;

/**
 * Find the index of a key, and add the key at the end when it is new.
 *
 * Changes the map when the key is new.
 */
function indexOf(keys: Map<string, number>, key: string): number {
  const index = keys.get(key) ?? keys.size;
  keys.set(key, index);
  return index;
}

/**
 * Make the grid of cells from the rows; a row without a number for the value adds no
 * value.
 */
function heatmapCells(rows: readonly Row[], spec: HeatmapSpec): Cells {
  const xs = new Map<string, number>();
  const ys = new Map<string, number>();
  const sums = new Map<string, readonly [number, number, number]>();
  for (const row of rows) {
    const x = indexOf(xs, categoryKey(row[spec.x]));
    const y = indexOf(ys, categoryKey(row[spec.y]));
    const value = toNumber(row[spec.value]);
    if (value !== null) {
      const key = `${x}:${y}`;
      sums.set(key, [x, y, (sums.get(key)?.[2] ?? 0) + value]);
    }
  }
  return { cells: [...sums.values()], xs: [...xs.keys()], ys: [...ys.keys()] };
}

/** The part of the ECharts tooltip data that the tooltip reads. */
interface TooltipParam {
  /** The cell under the pointer as [x index, y index, value]. */
  readonly value?: readonly [number, number, number];
}

/** Make the ECharts option of a Heatmap. */
function heatmapOption(
  { cells, xs, ys }: Cells,
  spec: HeatmapSpec,
  scale: HeatScale,
  theme: ChartTheme,
): EChartsOption {
  const value = formatter(
    spec.valueFmt,
    cells.map((cell) => cell[2]),
  );
  return {
    grid: plotGrid(false),
    series: [
      {
        data: cells.map((cell) => ({
          label: { color: cellTextColor(theme, scale, cell[2]) },
          value: [...cell],
        })),
        emphasis: { itemStyle: { borderColor: theme.text } },
        itemStyle: {
          borderColor: theme.surface,
          borderRadius: cellRadius,
          borderWidth: cellGap,
        },
        label: {
          formatter: (params: { readonly value?: unknown }) =>
            value((params.value as TooltipParam["value"])?.[2]),
          show: spec.valueLabels,
        },
        // Narrow cells, as on a phone, drop the labels that would overlap.
        labelLayout: { hideOverlap: true },
        type: "heatmap",
      },
    ],
    tooltip: {
      confine: true,
      formatter: (params: unknown) => {
        const [x = 0, y = 0, cell] = (params as TooltipParam).value ?? [];
        return itemTooltip(`${xs[x] ?? ""} · ${ys[y] ?? ""}`, [
          [columnTitle(spec.value), value(cell)],
        ]);
      },
      trigger: "item",
    },
    visualMap: heatVisualMap(theme, scale),
    xAxis: { data: [...xs], splitArea: { show: false }, type: "category" },
    // The first y value reads at the top, as in a table.
    yAxis: { data: [...ys], inverse: true, type: "category" },
  };
}

/**
 * Make the figure of a Heatmap.
 *
 * Throws when an attribute is wrong. With no rows, the figure has no plot.
 */
function heatmapFigure(given: Attrs): Figure {
  const attrs = withDefaults(component, given);
  const rows = rowsAttr(component, attrs, "data");
  const spec: HeatmapSpec = {
    max: numberAttr(component, attrs, "max"),
    min: numberAttr(component, attrs, "min"),
    value: columnAttr(component, attrs, rows, "value"),
    valueFmt: fmtAttr(attrs, "valueFmt"),
    valueLabels: booleanAttr(component, attrs, "valueLabels"),
    x: columnAttr(component, attrs, rows, "x"),
    y: columnAttr(component, attrs, rows, "y"),
  };
  const frame = figureFrame(attrs);
  if (rows.length === 0) {
    return { ...frame, plot: undefined };
  }
  const cells = heatmapCells(rows, spec);
  const scale = heatScale(
    cells.cells.map((cell) => cell[2]),
    spec.min,
    spec.max,
  );
  return {
    ...frame,
    plot: (theme) => ({
      height: plotHeight(false, cells.ys.length * cellHeight),
      option: heatmapOption(cells, spec, scale, theme),
    }),
  };
}

/** The Heatmap component. */
const heatmap = figureChart(heatmapFigure);

export { heatmap, heatmapCells, heatmapFigure };
