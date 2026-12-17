/**
 * Dev harness: show the dashboard example and a gallery of variants in a browser.
 *
 * It runs the report on a fake database, so it needs no Python build. A "theme"
 * query parameter, such as "?theme=dark", sets the daisyUI theme as the build does.
 */

import { startReport } from "../src/report.ts";
import type { Attr, Block, ComponentBlock } from "../src/types.ts";
import { fakeQuery } from "./fake-data.ts";

/** Attribute values by name, as the Markdown source writes them. */
type Values = Readonly<Record<string, string>>;

let line = 0;

/** Return the next source line number, so each block has its own. */
function nextLine(): number {
  line += 1;
  return line;
}

/**
 * Turn attribute values into the attributes of a block.
 *
 * A value in braces is an expression, as in the Markdown source.
 */
function attrs(values: Values): Record<string, Attr> {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]): [string, Attr] => {
      if (value.startsWith("{") && value.endsWith("}")) {
        return [name, { kind: "expression", source: value.slice(1, -1) }];
      }
      return [name, { kind: "literal", value }];
    }),
  );
}

/** Make a markup block from HTML. */
function markup(html: string): Block {
  return { html, kind: "markup", line: nextLine() };
}

/** Make a SQL cell whose SQL text is its name, as the fake database expects. */
function sql(name: string): Block {
  return { kind: "sql", line: nextLine(), name, sql: name };
}

/** Make a JavaScript cell. */
function js(name: string, source: string): Block {
  return { kind: "js", line: nextLine(), name, source };
}

/** Make a component block with option tags as its children. */
function component(
  name: string,
  values: Values,
  ...children: ComponentBlock[]
): ComponentBlock {
  return { attrs: attrs(values), children, kind: "component", line: nextLine(), name };
}

/** Wrap blocks in the open and close blocks of a layout. */
function layout(name: string, values: Values, ...blocks: Block[]): Block[] {
  return [
    { attrs: attrs(values), kind: "layout-open", line: nextLine(), name },
    ...blocks,
    { kind: "layout-close", line: nextLine(), name },
  ];
}

/** Make a BigValue tile of the key figures that compares with last year. */
function bigValue(title: string, value: string, fmt: string): Block {
  return component("BigValue", {
    comparison: `${value}_growth`,
    comparisonFmt: "pct1",
    comparisonTitle: "vs last year",
    data: "{kpis}",
    fmt,
    title,
    value,
  });
}

// The blocks of examples/dashboard/report.md.
const dashboard: Block[] = [
  markup(
    "<h1>Sales dashboard</h1><p>Revenue, margin and customers by region, channel and category. Pick a year and a region; every tile and chart follows.</p>",
  ),
  sql("years"),
  sql("regions"),
  ...layout(
    "Grid",
    { cols: "2" },
    component("Dropdown", {
      data: "{years}",
      name: "year",
      title: "Year",
      value: "year",
    }),
    component(
      "Dropdown",
      { data: "{regions}", name: "region", title: "Region", value: "region" },
      component("DropdownOption", { value: "%", valueLabel: "All regions" }),
    ),
  ),
  sql("kpis"),
  markup("<h2>Key figures</h2>"),
  ...layout(
    "Grid",
    { cols: "4" },
    bigValue("Revenue", "revenue", "eur"),
    component("BigValue", {
      comparison: "margin_change",
      comparisonFmt: "pct1",
      comparisonTitle: "vs last year",
      data: "{kpis}",
      fmt: "pct1",
      title: "Gross margin",
      value: "margin",
    }),
    component("BigValue", {
      comparison: "customer_growth",
      comparisonFmt: "pct1",
      comparisonTitle: "vs last year",
      data: "{kpis}",
      fmt: "num0",
      title: "Customers",
      value: "customers",
    }),
    bigValue("Average order", "order_value", "eur"),
  ),
  markup("<h2>Trends</h2>"),
  sql("monthly_by_channel"),
  sql("revenue_vs_target"),
  ...layout(
    "Grid",
    { cols: "2" },
    component("AreaChart", {
      data: "{monthly_by_channel}",
      series: "channel",
      title: "Monthly revenue by channel",
      x: "month",
      y: "revenue",
      yFmt: "eur0k",
    }),
    component("LineChart", {
      data: "{revenue_vs_target}",
      title: "Revenue against target",
      x: "month",
      y: "{['revenue', 'target']}",
      yFmt: "eur0k",
    }),
  ),
  markup("<h2>Mix</h2>"),
  sql("by_category"),
  sql("by_channel"),
  sql("quarterly_by_region"),
  ...layout(
    "Grid",
    { cols: "3" },
    component("BarChart", {
      data: "{by_category}",
      // biome-ignore lint/style/useNamingConvention: Evidence attribute name
      swapXY: "true",
      title: "Revenue by category",
      x: "category",
      y: "revenue",
      yFmt: "eur0k",
    }),
    component("ECharts", {
      config:
        "{{ title: { text: 'Channel share' }, tooltip: { trigger: 'item' }, series: [{ type: 'pie', radius: ['45%', '70%'], data: by_channel }] }}",
    }),
    component("BarChart", {
      data: "{quarterly_by_region}",
      series: "region",
      title: "Quarterly revenue by region",
      x: "quarter",
      y: "revenue",
      yFmt: "eur0k",
    }),
  ),
  markup("<h2>Top customers</h2>"),
  sql("top_customers"),
  component(
    "DataTable",
    { data: "{top_customers}", title: "Top customers" },
    component("Column", { id: "customer", title: "Customer" }),
    component("Column", { id: "orders", title: "Orders" }),
    component("Column", { id: "units", title: "Units" }),
    component("Column", { fmt: "eur", id: "revenue", title: "Revenue" }),
    component("Column", { fmt: "pct1", id: "margin", title: "Margin" }),
  ),
];

// Variants the dashboard does not use, Markdown prose, and error cards.
const gallery: Block[] = [
  markup("<h2>Gallery</h2><p>Variants the dashboard does not show.</p>"),
  js("empty", "[]"),
  js("ranked", "kpis.map((row) => ({ ...row, cost_growth: 0.04, flat: 0 }))"),
  ...layout(
    "Grid",
    { cols: "3" },
    component("BigValue", { data: "{kpis}", fmt: "eur", value: "order_value" }),
    component("BigValue", {
      comparison: "cost_growth",
      comparisonFmt: "pct1",
      data: "{ranked}",
      downIsGood: "true",
      fmt: "eur",
      title: "Cost per order (down is good)",
      value: "order_value",
    }),
    component("BigValue", {
      comparison: "flat",
      data: "{ranked}",
      title: "No change, no data",
      value: "flat",
    }),
    component("BigValue", { data: "{empty}", title: "Empty data", value: "revenue" }),
    component(
      "Dropdown",
      { name: "size", title: "Fixed options only", defaultValue: "M" },
      component("DropdownOption", { value: "S", valueLabel: "Small" }),
      component("DropdownOption", { value: "M", valueLabel: "Medium" }),
      component("DropdownOption", { value: "L", valueLabel: "Large" }),
    ),
    component("Dropdown", {
      data: "{regions}",
      defaultValue: "West",
      label: "region",
      name: "region_default",
      title: "Default West",
      value: "region",
    }),
  ),
  component("DataTable", {
    data: "{monthly_by_channel}",
    rows: "5",
    search: "true",
    title: "All columns, searchable, five rows a page",
  }),
  component("DataTable", { data: "{empty}", title: "No rows" }),
  markup(
    `<h3>Markdown</h3>
<p>A paragraph with <a href="#leaf0">a link</a>, <strong>bold</strong> and <code>inline code</code>.</p>
<ul><li>First item</li><li>Second item</li></ul>
<blockquote><p>A quote.</p></blockquote>
<h3>Errors</h3>`,
  ),
  component(
    "DataTable",
    { data: "{top_customers}" },
    component("Column", { id: "amount" }),
  ),
  component("BigValue", { data: "{kpis}", value: "profit" }),
  ...layout(
    "Columns",
    { cols: "2" },
    component("BigValue", { data: "{kpis}", title: "In the parent", value: "revenue" }),
  ),
];

const theme = new URLSearchParams(location.search).get("theme");
if (theme !== null) {
  document.documentElement.dataset["theme"] = theme;
}
const root = document.querySelector<HTMLElement>("#leaf0");
if (root === null) {
  throw new Error("Missing element #leaf0");
}
startReport(root, [...dashboard, ...gallery], fakeQuery);
