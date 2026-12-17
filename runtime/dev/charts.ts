/**
 * Chart gallery: show one card per attribute branch of the chart components.
 *
 * It renders LineChart, AreaChart, BarChart and ECharts on the fake dashboard data,
 * without the report, so it works while the report changes. A "theme" query
 * parameter, such as "?theme=dark", sets the daisyUI theme as the build does.
 */

import { errorMessage } from "../src/cells.ts";
import { areaChart } from "../src/components/area-chart.ts";
import { barChart } from "../src/components/bar-chart.ts";
import { echarts } from "../src/components/echarts.ts";
import { lineChart } from "../src/components/line-chart.ts";
import { sameInput } from "../src/inputs.ts";
import type { Component, InputStates, Row } from "../src/types.ts";
import { fakeQuery } from "./fake-data.ts";

/** One chart card of the gallery. */
interface Example {
  /** The chart component that renders the card. */
  readonly component: Component;
  /** The evaluated attributes the component gets. */
  readonly attrs: Readonly<Record<string, unknown>>;
}

const fakeInputs = { region: "%", year: 2026 };

/** Return the rows of a fake SQL cell for the year 2026 and all regions. */
function cell(name: string): Row[] {
  return fakeQuery(name, fakeInputs);
}

const monthly = cell("monthly_by_channel");
const target = cell("revenue_vs_target");
const categories = cell("by_category");
const regions = cell("quarterly_by_region");
// Rows of name and value, as the dashboard's donut takes them.
const channels = cell("by_channel");

const examples: readonly Example[] = [
  {
    attrs: {
      data: target,
      title: "LineChart: two y columns",
      x: "month",
      y: ["revenue", "target"],
      yFmt: "eur",
    },
    component: lineChart,
  },
  {
    attrs: {
      data: monthly,
      series: "channel",
      subtitle: "series, xFmt mmm, yFmt eur0k",
      title: "LineChart: series",
      x: "month",
      xFmt: "mmm",
      y: "revenue",
      yFmt: "eur0k",
    },
    component: lineChart,
  },
  {
    attrs: {
      data: target,
      subtitle: "x is the first column, y every number column",
      title: "LineChart: no x and y",
    },
    component: lineChart,
  },
  {
    attrs: {
      data: monthly,
      series: "channel",
      title: "AreaChart: stacked",
      x: "month",
      y: "revenue",
      yFmt: "eur",
    },
    component: areaChart,
  },
  {
    attrs: {
      data: monthly,
      series: "channel",
      title: "AreaChart: stacked100",
      type: "stacked100",
      x: "month",
      y: "revenue",
    },
    component: areaChart,
  },
  {
    attrs: {
      brush: "period",
      data: monthly,
      series: "channel",
      subtitle: "brush=period: drag to select, double-click to clear",
      title: "AreaChart: brush",
      x: "month",
      y: "revenue",
      yFmt: "eur",
    },
    component: areaChart,
  },
  {
    attrs: {
      brush: "period",
      data: regions,
      series: "region",
      title: "BarChart: brush",
      x: "quarter",
      y: "revenue",
      yFmt: "eur",
    },
    component: barChart,
  },
  {
    attrs: {
      data: categories,
      swapXY: "true",
      title: "BarChart: swapXY",
      x: "category",
      y: "revenue",
      yFmt: "eur",
    },
    component: barChart,
  },
  {
    attrs: {
      data: regions,
      series: "region",
      title: "BarChart: stacked",
      x: "quarter",
      y: "revenue",
      yFmt: "eur",
    },
    component: barChart,
  },
  {
    attrs: {
      data: regions,
      series: "region",
      title: "BarChart: grouped",
      type: "grouped",
      x: "quarter",
      y: "revenue",
      yFmt: "eur0k",
    },
    component: barChart,
  },
  {
    attrs: {
      data: regions,
      series: "region",
      title: "BarChart: stacked100",
      type: "stacked100",
      x: "quarter",
      y: "revenue",
    },
    component: barChart,
  },
  {
    attrs: {
      config: {
        legend: { bottom: 0 },
        series: [{ data: channels, radius: ["38%", "60%"], type: "pie" }],
        tooltip: { trigger: "item" },
      },
    },
    component: echarts,
  },
  {
    attrs: { data: [], title: "LineChart: empty data", x: "month", y: "revenue" },
    component: lineChart,
  },
  {
    attrs: {
      data: target,
      title: "Bad format",
      x: "month",
      y: "revenue",
      yFmt: "usd3",
    },
    component: lineChart,
  },
];

const theme = new URLSearchParams(location.search).get("theme");
if (theme !== null) {
  document.documentElement.dataset["theme"] = theme;
}

/**
 * Render a chart card, or an error card when the chart fails.
 *
 * Each chart keeps its own inputs, so a brushed chart draws again with its range.
 */
function show(
  element: HTMLElement,
  { component, attrs }: Example,
  inputs: InputStates,
): void {
  try {
    component.render(element, {
      attrs,
      children: [],
      inputs,
      query: () => [],
      setInput(name, state) {
        if (!sameInput(inputs[name], state)) {
          show(element, { attrs, component }, { ...inputs, [name]: state });
        }
      },
    });
  } catch (error) {
    element.className = "alert alert-error alert-soft font-mono text-sm";
    element.textContent = errorMessage(error);
  }
}

const root = document.querySelector<HTMLElement>("#charts");
if (root === null) {
  throw new Error("Missing element #charts");
}
for (const example of examples) {
  const element = document.createElement("div");
  root.append(element);
  show(element, example, {});
}
