/**
 * The render that most charts share: read the attributes into a figure, then
 * draw its plot in a card, or "No Records" when the data has no rows.
 * LineChart, AreaChart and BarChart do not use it.
 */

import type { EChartsOption } from "echarts";
import { checkFormat } from "../fmt.ts";
import type { Child, Component, Row } from "../types.ts";
import { type Attrs, checkColumns, requiredText, textAttr } from "./attrs.ts";
import { emptyMessage, renderChart, renderEmpty } from "./chart-card.ts";
import { type ChartTheme, readTheme } from "./chart-theme.ts";

/** What a chart draws: the ECharts option and the canvas height. */
interface Plot {
  /** The ECharts option to draw. */
  readonly option: EChartsOption;
  /** The canvas height in pixels. */
  readonly height: number;
}

/** A chart read from its attributes, before it draws. */
interface Figure {
  /** The card title, or undefined for no title. */
  readonly title: string | undefined;
  /** The card subtitle, or undefined for no subtitle. */
  readonly subtitle: string | undefined;
  /**
   * Make the plot in a theme, or undefined when the data has no rows.
   *
   * The theme gives the colours that the ECharts theme cannot, such as a ramp.
   */
  readonly plot: ((theme: ChartTheme) => Plot) | undefined;
}

/** Read a figure from the attributes and option tags of a chart. */
type FigureBuilder = (attrs: Attrs, children: readonly Child[]) => Figure;

/** Read a required column attribute; throws when it is absent or not in the rows. */
function columnAttr(
  component: string,
  attrs: Attrs,
  rows: readonly Row[],
  name: string,
): string {
  const column = requiredText(component, attrs, name);
  checkColumns(component, rows, [column]);
  return column;
}

/** Read an optional column attribute; throws when it is given but not in the rows. */
function optionalColumn(
  component: string,
  attrs: Attrs,
  rows: readonly Row[],
  name: string,
): string | undefined {
  const column = textAttr(attrs, name);
  if (column !== undefined) {
    checkColumns(component, rows, [column]);
  }
  return column;
}

/**
 * Read a format attribute and check its code.
 *
 * The check is now, so a bad code throws even when the data has no rows.
 */
function fmtAttr(attrs: Attrs, name: string): string | undefined {
  const code = textAttr(attrs, name);
  checkFormat(code);
  return code;
}

/** Read the card title and subtitle of a figure. */
function figureFrame(attrs: Attrs): Pick<Figure, "subtitle" | "title"> {
  return { subtitle: textAttr(attrs, "subtitle"), title: textAttr(attrs, "title") };
}

/**
 * Make a chart component from a figure builder.
 *
 * The component reads the figure before it changes the card, so bad attributes
 * throw and leave the old card in place.
 */
function figureChart(build: FigureBuilder): Component {
  return {
    render(element, { attrs, children }) {
      const figure = build(attrs, children);
      const frame = { subtitle: figure.subtitle, title: figure.title };
      if (figure.plot === undefined) {
        renderEmpty(element, frame, emptyMessage);
        return;
      }
      const { height, option } = figure.plot(readTheme(element));
      renderChart(element, { ...frame, height: `${height}px` }, option);
    },
  };
}

export type { Figure };
export { columnAttr, figureChart, figureFrame, fmtAttr, optionalColumn };
