/**
 * The shared component of LineChart, AreaChart and BarChart.
 *
 * It reads the attributes, shapes the data and draws it, or a message when there
 * are no rows. With `brush=name`, the chart also sets the range input `name`.
 */

import type { EChartsOption } from "echarts";
import { formatter } from "../fmt.ts";
import { sameInput, unsetRange } from "../inputs.ts";
import type { Child, Component, Context, InputState, RangeInput } from "../types.ts";
import { extentRange, isNarrowed, selectedIndices } from "./brush-range.ts";
import { annotationMarks, withMarks } from "./chart-annotations.ts";
import { bindBrush, clearChip } from "./chart-brush.ts";
import { emptyMessage, renderChart, renderEmpty } from "./chart-card.ts";
import { type ChartData, chartData } from "./chart-data.ts";
import { chartHeight, chartOption } from "./chart-option.ts";
import { type ChartKind, type ChartSpec, chartSpec } from "./chart-spec.ts";
import { readTheme } from "./chart-theme.ts";

/** A chart with a brush, and the data it draws. */
interface BrushedChart {
  /** The range input that the chart sets. */
  readonly name: string;
  /** The chart settings from the attributes. */
  readonly spec: ChartSpec;
  /** The data of the chart, in the shape that the chart draws. */
  readonly data: ChartData;
}

/** Make the chart option with its reference lines, areas and points. */
function annotatedOption(
  spec: ChartSpec,
  data: ChartData,
  children: readonly Child[],
  element: HTMLElement,
): EChartsOption {
  const option = chartOption(spec, data);
  if (children.length === 0) {
    return option;
  }
  const axes = {
    swapXY: spec.swapXY,
    x: "category" as const,
    xFormat: spec.xFmt === undefined ? String : formatter(spec.xFmt),
    yFormat: formatter(spec.yFmt),
  };
  return withMarks(option, annotationMarks(children, axes, readTheme(element)));
}

/** Tell if a range input has no value or the unset range. */
function isUnset(state: InputState | undefined): boolean {
  return state === undefined || sameInput(unsetRange, state);
}

/**
 * Draw a chart with a brush that sets its range input.
 *
 * When the input is unset, this sets it to the whole x extent after the paint.
 */
function renderBrushed(
  element: HTMLElement,
  { name, spec, data }: BrushedChart,
  context: Context,
): void {
  const { categories } = data;
  const state = context.inputs[name];
  function select(range: RangeInput): void {
    context.setInput(name, range);
  }
  const narrowed = isNarrowed(categories, state);
  const action = narrowed
    ? clearChip(state?.label ?? "", () => select(extentRange(categories)))
    : undefined;
  const container = renderChart(
    element,
    {
      action,
      height: `${chartHeight(spec, data)}px`,
      subtitle: spec.subtitle,
      title: spec.title,
    },
    annotatedOption(spec, data, context.children, element),
  );
  // The chart keeps all its data; the band shows the range.
  bindBrush(container, {
    categories,
    categoryBands: spec.kind === "bar",
    colors: readTheme(element).brush,
    select,
    selected: narrowed ? selectedIndices(categories, state) : undefined,
  });
  // `init` sets the whole extent, but saw the data with every input unset. When
  // the data only came with the defaults, the extent is set now, after the
  // paint, unless a DateRange that shares the input has set it by then.
  if (isUnset(state)) {
    queueMicrotask(() => {
      if (isUnset(context.inputs[name])) {
        select(extentRange(categories));
      }
    });
  }
}

/** Make the component of an axis chart of one kind. */
function axisChart(kind: ChartKind): Component {
  return {
    // A brushed chart starts with its whole x extent selected, unless another
    // component, such as a DateRange that shares the input, has set it first.
    init({ attrs, inputs, setInput }) {
      if (attrs["brush"] === undefined) {
        return;
      }
      const spec = chartSpec(kind, attrs);
      if (spec.brush === undefined || spec.rows.length === 0) {
        return;
      }
      if (isUnset(inputs[spec.brush])) {
        setInput(spec.brush, extentRange(chartData(spec).categories));
      }
    },
    render(element, context) {
      const spec = chartSpec(kind, context.attrs);
      const frame = { subtitle: spec.subtitle, title: spec.title };
      if (spec.rows.length === 0) {
        renderEmpty(element, frame, emptyMessage);
        return;
      }
      const data = chartData(spec);
      if (spec.brush !== undefined) {
        renderBrushed(element, { data, name: spec.brush, spec }, context);
        return;
      }
      renderChart(
        element,
        { ...frame, height: `${chartHeight(spec, data)}px` },
        annotatedOption(spec, data, context.children, element),
      );
    },
  };
}

export { axisChart };
