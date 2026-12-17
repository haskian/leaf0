/**
 * FunnelChart: one stage per row, widest first, each labeled with its name and
 * value.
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
import { plotHeight } from "./chart-option.ts";
import type { ChartTheme } from "./chart-theme.ts";
import { itemTooltip } from "./chart-tooltip.ts";

/** The tag name, for error messages and defaults. */
const component = "FunnelChart";

/** One stage of the funnel. */
interface Stage {
  /** The stage name in the label and the tooltip. */
  readonly name: string;
  /** The stage value, which sets its width. */
  readonly value: number;
}

/** The gap between stages in pixels. */
const stageGap = 2;
/** The room on the right for the stage labels. */
const labelSpace = "36%";
/** The width of the narrowest stage. */
const smallestStage = "12%";
/** The format of the share of the first stage in the tooltip. */
const percentFormat = "0.0%";

/** Read one stage from each row; a row without a number has no stage. */
function funnelStages(
  rows: readonly Row[],
  nameCol: string,
  valueCol: string,
): Stage[] {
  return rows.flatMap((row) => {
    const value = toNumber(row[valueCol]);
    return value === null ? [] : [{ name: String(row[nameCol] ?? "null"), value }];
  });
}

/** The part of the ECharts label and tooltip parameter that this chart reads. */
interface TooltipParam {
  /** The stage name. */
  readonly name?: string;
  /** The stage value. */
  readonly value?: unknown;
}

/** Build the ECharts option that draws the stages. */
function funnelOption(
  stages: readonly Stage[],
  valueFmt: string | undefined,
  theme: ChartTheme,
): EChartsOption {
  const value = formatter(valueFmt);
  const label = formatter(
    valueFmt,
    stages.map((stage) => stage.value),
  );
  const top = Math.max(...stages.map((stage) => stage.value));
  const share = formatter(percentFormat);
  return {
    series: [
      {
        bottom: 0,
        data: stages.map((stage) => ({ name: stage.name, value: stage.value })),
        gap: stageGap,
        itemStyle: { borderWidth: 0 },
        // Beside the stage, so the narrow end keeps its label.
        label: {
          color: theme.text,
          formatter: (params: TooltipParam) =>
            `${params.name ?? ""}  ${label(params.value)}`,
          position: "right",
        },
        labelLine: { lineStyle: { color: theme.baseline } },
        left: 0,
        minSize: smallestStage,
        right: labelSpace,
        top: 0,
        type: "funnel",
      },
    ],
    tooltip: {
      confine: true,
      formatter: (params: unknown) => {
        const item = params as TooltipParam;
        const shown = toNumber(item.value) ?? 0;
        return itemTooltip(item.name ?? "", [
          ["Value", value(item.value)],
          ["Of first stage", share(top === 0 ? 0 : shown / top)],
        ]);
      },
      trigger: "item",
    },
  };
}

/**
 * Build the FunnelChart figure from its attributes; no stages give no plot.
 *
 * Throws when `data` is not rows or a required column is missing.
 */
function funnelFigure(given: Attrs): Figure {
  const attrs = withDefaults(component, given);
  const rows = rowsAttr(component, attrs, "data");
  const nameCol = columnAttr(component, attrs, rows, "nameCol");
  const valueCol = columnAttr(component, attrs, rows, "valueCol");
  const valueFmt = fmtAttr(attrs, "valueFmt");
  const frame = figureFrame(attrs);
  const stages = funnelStages(rows, nameCol, valueCol);
  if (stages.length === 0) {
    return { ...frame, plot: undefined };
  }
  return {
    ...frame,
    plot: (theme) => ({
      height: plotHeight(false),
      option: funnelOption(stages, valueFmt, theme),
    }),
  };
}

/** The FunnelChart component. */
const funnelChart = figureChart(funnelFigure);

export { funnelChart, funnelFigure, funnelStages };
