/** The components and layouts of a report, by tag name. */

// biome-ignore-all lint/style/useNamingConvention: keys are PascalCase tag names
import type { Component, Layout } from "../types.ts";
import { alert } from "./alert.ts";
import { areaChart } from "./area-chart.ts";
import { barChart } from "./bar-chart.ts";
import { bigValue } from "./big-value.ts";
import { boxPlot } from "./box-plot.ts";
import { calendarHeatmap } from "./calendar-heatmap.ts";
import { dataTable } from "./data-table.ts";
import { dateRange } from "./date-range.ts";
import { delta } from "./delta.ts";
import { accordion, accordionItem, detailsLayout } from "./disclosure.ts";
import { dropdown } from "./dropdown.ts";
import { echarts } from "./echarts.ts";
import { filterBar } from "./filter-bar.ts";
import { funnelChart } from "./funnel-chart.ts";
import { grid } from "./grid.ts";
import { heatmap } from "./heatmap.ts";
import { histogram } from "./histogram.ts";
import { lineChart } from "./line-chart.ts";
import { bigLink, linkButton } from "./links.ts";
import { sankeyDiagram } from "./sankey-diagram.ts";
import { sparkline } from "./sparkline.ts";
import { tab, tabs } from "./tabs.ts";
import { value } from "./value.ts";
import { bubbleChart, scatterPlot } from "./xy-chart.ts";

/**
 * The components, by tag name.
 *
 * Option tags such as <Column> and <DropdownOption> are not here: they reach
 * their parent as children.
 */
export const components: Readonly<Record<string, Component>> = {
  AreaChart: areaChart,
  BarChart: barChart,
  BigValue: bigValue,
  BoxPlot: boxPlot,
  BubbleChart: bubbleChart,
  CalendarHeatmap: calendarHeatmap,
  DataTable: dataTable,
  DateRange: dateRange,
  Delta: delta,
  Dropdown: dropdown,
  ECharts: echarts,
  FunnelChart: funnelChart,
  Heatmap: heatmap,
  Histogram: histogram,
  LineChart: lineChart,
  SankeyDiagram: sankeyDiagram,
  ScatterPlot: scatterPlot,
  Sparkline: sparkline,
  Value: value,
};

/** The layouts, by tag name. */
export const layouts: Readonly<Record<string, Layout>> = {
  Accordion: accordion,
  AccordionItem: accordionItem,
  Alert: alert,
  BigLink: bigLink,
  Details: detailsLayout,
  FilterBar: filterBar,
  Grid: grid,
  LinkButton: linkButton,
  Tab: tab,
  Tabs: tabs,
};
