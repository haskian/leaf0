/**
 * SankeyDiagram: flows from source nodes to target nodes, each link as wide as
 * its value.
 */

import type { EChartsOption } from "echarts";
import { formatter } from "../fmt.ts";
import type { Row } from "../types.ts";
import { type Attrs, rowsAttr, withDefaults } from "./attrs.ts";
import { toNumber } from "./chart-data.ts";
import {
  columnAttr,
  type Figure,
  figureChart,
  figureFrame,
  fmtAttr,
} from "./chart-figure.ts";
import { chartAreaHeight, plotHeight } from "./chart-option.ts";
import type { ChartTheme } from "./chart-theme.ts";
import { itemTooltip } from "./chart-tooltip.ts";

/** The component name that error messages show. */
const component = "SankeyDiagram";

/** A flow from one node to another. */
interface Link {
  /** The name of the node that the flow comes from. */
  readonly source: string;
  /** The name of the node that the flow goes to. */
  readonly target: string;
  /** The size of the flow; it sets the width of the link. */
  readonly value: number;
}

/** The nodes and links that the rows make. */
interface Flows {
  /** The node names, in the order they first appear. */
  readonly nodes: readonly string[];
  /** The links, one per pair of source and target. */
  readonly links: readonly Link[];
}

const nodeWidth = 12;
const nodeGap = 12;
const linkOpacity = 0.3;
const linkHoverOpacity = 0.55;
/** The room on the right for the labels of the last nodes. */
const labelSpace = "16%";
/** The height of one node in the tallest column; it sets the plot height. */
const nodeHeight = 32;

/** Add up the rows of each source and target; a row without a number has no link. */
function sankeyFlows(
  rows: readonly Row[],
  sourceCol: string,
  targetCol: string,
  valueCol: string,
): Flows {
  const nodes = new Set<string>();
  const sums = new Map<string, Link>();
  for (const row of rows) {
    const value = toNumber(row[valueCol]);
    const source = String(row[sourceCol] ?? "null");
    const target = String(row[targetCol] ?? "null");
    if (value !== null) {
      nodes.add(source).add(target);
      const key = JSON.stringify([source, target]);
      sums.set(key, { source, target, value: (sums.get(key)?.value ?? 0) + value });
    }
  }
  return { links: [...sums.values()], nodes: [...nodes] };
}

/** The part of the ECharts tooltip data that the tooltip reads. */
interface TooltipParam {
  /** "edge" for a link under the pointer; a node otherwise. */
  readonly dataType?: string;
  /** The name of the node under the pointer. */
  readonly name?: string;
  /** The value of the link or node under the pointer. */
  readonly value?: unknown;
  /** The source and target names of the link under the pointer. */
  readonly data?: { readonly source?: string; readonly target?: string };
}

/** Make the ECharts option of a SankeyDiagram. */
function sankeyOption(
  flows: Flows,
  valueFmt: string | undefined,
  theme: ChartTheme,
): EChartsOption {
  const value = formatter(valueFmt);
  return {
    series: [
      {
        bottom: 0,
        data: flows.nodes.map((name) => ({ name })),
        emphasis: { focus: "adjacency", lineStyle: { opacity: linkHoverOpacity } },
        itemStyle: { borderWidth: 0 },
        label: { color: theme.text },
        layoutIterations: 32,
        left: 0,
        lineStyle: { color: "gradient", curveness: 0.5, opacity: linkOpacity },
        links: flows.links.map((link) => ({ ...link })),
        nodeGap,
        nodeWidth,
        right: labelSpace,
        top: 0,
        type: "sankey",
      },
    ],
    tooltip: {
      confine: true,
      formatter: (params: unknown) => {
        const item = params as TooltipParam;
        const header =
          item.dataType === "edge"
            ? `${item.data?.source ?? ""} → ${item.data?.target ?? ""}`
            : (item.name ?? "");
        return itemTooltip(header, [["Value", value(item.value)]]);
      },
      trigger: "item",
    },
  };
}

/** Find the plot height: tall enough for the column with the most nodes. */
function sankeyHeight(flows: Flows): number {
  const sources = new Set(flows.links.map((link) => link.source)).size;
  const targets = new Set(flows.links.map((link) => link.target)).size;
  return plotHeight(
    false,
    Math.max(chartAreaHeight, Math.max(sources, targets) * nodeHeight),
  );
}

/**
 * Make the figure of a SankeyDiagram.
 *
 * Throws when an attribute is wrong. With no links, the figure has no plot.
 */
function sankeyFigure(given: Attrs): Figure {
  const attrs = withDefaults(component, given);
  const rows = rowsAttr(component, attrs, "data");
  const sourceCol = columnAttr(component, attrs, rows, "sourceCol");
  const targetCol = columnAttr(component, attrs, rows, "targetCol");
  const valueCol = columnAttr(component, attrs, rows, "valueCol");
  const valueFmt = fmtAttr(attrs, "valueFmt");
  const frame = figureFrame(attrs);
  const flows = sankeyFlows(rows, sourceCol, targetCol, valueCol);
  if (flows.links.length === 0) {
    return { ...frame, plot: undefined };
  }
  return {
    ...frame,
    plot: (theme) => ({
      height: sankeyHeight(flows),
      option: sankeyOption(flows, valueFmt, theme),
    }),
  };
}

/** The SankeyDiagram component. */
const sankeyDiagram = figureChart(sankeyFigure);

export { sankeyDiagram, sankeyFigure, sankeyFlows };
