/**
 * Sparkline: a small chart without axes or a card, sized to sit in a line of
 * text. Hovering shows the date and value of a point.
 */

import type { EChartsOption } from "echarts";
import { formatter } from "../fmt.ts";
import type { Component, Row } from "../types.ts";
import {
  type Attrs,
  enumAttr,
  numberAttr,
  rowsAttr,
  textAttr,
  withDefaults,
} from "./attrs.ts";
import { drawChart, releaseChart } from "./chart-card.ts";
import { categoryKey, toNumber } from "./chart-data.ts";
import { columnAttr, fmtAttr } from "./chart-figure.ts";
import { itemTooltip } from "./chart-tooltip.ts";
import schema from "./schema.json" with { type: "json" };

const component = "Sparkline";

/** The shape that a Sparkline draws. */
type SparklineType = "line" | "area" | "bar";

/** The Sparkline attributes, checked and with their defaults. */
interface SparklineSpec {
  /** The rows to draw, one point each. */
  readonly rows: readonly Row[];
  /** The column that holds the x value of each point. */
  readonly dateCol: string;
  /** The column that holds the y value of each point. */
  readonly valueCol: string;
  /** The shape to draw. */
  readonly type: SparklineType;
  /** The format of the value in the tooltip. */
  readonly valueFmt: string | undefined;
  /** The format of the date in the tooltip. */
  readonly dateFmt: string | undefined;
  /** The color of the line or bars; the theme color when not set. */
  readonly color: string | undefined;
  /** The width of the chart in pixels. */
  readonly width: number;
  /** The height of the chart in pixels. */
  readonly height: number;
}

const types = schema.components.Sparkline.attrs.type.values as readonly SparklineType[];
const emptyText = "–";
const lineWidth = 1.5;
const areaOpacity = 0.2;
const barGap = "20%";
/** The room in pixels that keeps the round caps of the line inside the canvas. */
const edge = 2;

/**
 * Read the Sparkline attributes.
 *
 * Throws when an attribute has a wrong value or names a column that is not in the data.
 */
function sparklineSpec(given: Attrs): SparklineSpec {
  const attrs = withDefaults(component, given);
  const rows = rowsAttr(component, attrs, "data");
  return {
    color: textAttr(attrs, "color"),
    dateCol: columnAttr(component, attrs, rows, "dateCol"),
    dateFmt: fmtAttr(attrs, "dateFmt"),
    height: numberAttr(component, attrs, "height") ?? 0,
    rows,
    type: enumAttr(component, attrs, "type", types) ?? "line",
    valueCol: columnAttr(component, attrs, rows, "valueCol"),
    valueFmt: fmtAttr(attrs, "valueFmt"),
    width: numberAttr(component, attrs, "width") ?? 0,
  };
}

/** The part of the ECharts tooltip data that the tooltip reads. */
interface TooltipParam {
  /** The index of the point under the pointer. */
  readonly dataIndex?: number;
  /** The y value of the point under the pointer. */
  readonly value?: unknown;
}

/** Make the ECharts option of a Sparkline. */
function sparklineOption(spec: SparklineSpec): EChartsOption {
  const dates = spec.rows.map((row) => row[spec.dateCol]);
  const date = formatter(
    spec.dateFmt ??
      (dates.some((day) => day instanceof Date) ? "yyyy-mm-dd" : undefined),
    dates,
  );
  const value = formatter(spec.valueFmt);
  const color = spec.color === undefined ? {} : { color: spec.color };
  const shape =
    spec.type === "bar"
      ? { barCategoryGap: barGap, type: "bar" as const }
      : {
          lineStyle: { width: lineWidth },
          showSymbol: false,
          type: "line" as const,
          ...(spec.type === "area" ? { areaStyle: { opacity: areaOpacity } } : {}),
        };
  return {
    animation: false,
    grid: { bottom: edge, left: edge, right: edge, top: edge },
    series: [
      {
        ...shape,
        ...color,
        data: spec.rows.map((row) => toNumber(row[spec.valueCol])),
      },
    ],
    tooltip: {
      confine: true,
      formatter: (params: unknown) => {
        const [item] = params as readonly TooltipParam[];
        const index = item?.dataIndex ?? 0;
        return itemTooltip("", [[date(dates[index]), value(item?.value)]]);
      },
      trigger: "axis",
    },
    xAxis: {
      boundaryGap: spec.type === "bar",
      data: dates.map(categoryKey),
      show: false,
      type: "category",
    },
    yAxis: { scale: spec.type !== "bar", show: false, type: "value" },
  };
}

/**
 * The Sparkline component.
 *
 * With no rows, it shows a dash in place of the chart.
 */
const sparkline: Component = {
  /** Draw the chart in the element, or a dash when there are no rows. */
  render(element, { attrs }) {
    const spec = sparklineSpec(attrs);
    if (spec.rows.length === 0) {
      releaseChart(element.querySelector<HTMLElement>(".leaf0-sparkline"));
      const text = document.createElement("span");
      text.className = "text-base-content/60";
      text.textContent = emptyText;
      element.replaceChildren(text);
      return;
    }
    const option = sparklineOption(spec);
    const container =
      element.querySelector<HTMLElement>(".leaf0-sparkline") ??
      document.createElement("span");
    container.className = "leaf0-sparkline";
    container.style.width = `${spec.width}px`;
    container.style.height = `${spec.height}px`;
    if (!container.isConnected) {
      element.replaceChildren(container);
    }
    // drawChart follows a new size, as it does for every chart.
    drawChart(container, option);
  },
};

export { sparkline, sparklineOption, sparklineSpec };
