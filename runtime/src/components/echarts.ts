/**
 * The ECharts component: it draws an ECharts config from the report as is.
 *
 * The theme colors and fonts are ECharts theme defaults, so each key that the
 * config sets wins.
 */

import type { EChartsOption } from "echarts";
import type { Component } from "../types.ts";
import type { Attrs } from "./attrs.ts";
import { renderChart } from "./chart-card.ts";

/** The default height of a custom ECharts chart, as in Evidence. */
const height = "291px";

/**
 * Read the `config` attribute as an ECharts option object.
 *
 * Throws a TypeError when `config` is not an object. ECharts reports what it
 * cannot draw.
 */
function echartsConfig(attrs: Attrs): EChartsOption {
  const config = attrs["config"];
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    throw new TypeError(
      `ECharts: attribute "config" must be an ECharts option object, such as config={{ series: [{ type: 'pie', data: rows }] }}`,
    );
  }
  return config as EChartsOption;
}

/** Draws the `config` attribute as an ECharts chart. */
const echarts: Component = {
  render(element, { attrs }) {
    renderChart(element, { height }, echartsConfig(attrs));
  },
};

export { echarts, echartsConfig };
