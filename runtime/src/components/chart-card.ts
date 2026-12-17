/**
 * Draw a chart in a card with an optional title and subtitle, and keep its
 * ECharts instance across renders.
 */

import type { EChartsOption } from "echarts";
import { card } from "./card.ts";
import { echartsTheme, readTheme } from "./chart-theme.ts";

/** The text and the action around the content of a card. */
interface CardFrame {
  /** The card title; no title hides the heading. */
  readonly title?: string | undefined;
  /** The line below the title; no subtitle hides it. */
  readonly subtitle?: string | undefined;
  /** An element in the header across from the title, such as a chip. */
  readonly action?: HTMLElement | undefined;
}

/** The card frame of a chart, with the height of the chart. */
interface ChartFrame extends CardFrame {
  /** A CSS height, such as "291px". */
  readonly height: string;
}

/**
 * The theme of each drawn chart container, so a redraw changes the theme only when it
 * changed.
 */
const drawnThemes = new WeakMap<HTMLElement, string>();

/** Make the subtitle paragraph; it is hidden without a subtitle. */
function subtitleElement(subtitle: string | undefined): HTMLElement {
  const element = document.createElement("p");
  // daisyUI grows every <p> in a card body; in a card a Grid row stretches, the
  // subtitle would take the extra height and push the chart down.
  element.className = "leaf0-subtitle -mt-3 grow-0";
  element.textContent = subtitle ?? "";
  element.hidden = subtitle === undefined;
  return element;
}

/**
 * Put `content` in a new card inside `element`.
 *
 * The card is new on every render, but the content moves into it, so a chart
 * keeps its ECharts instance and its size observer.
 */
function frameCard(element: HTMLElement, frame: CardFrame, content: HTMLElement): void {
  const framed = card(frame.title, content, frame.action);
  content.before(subtitleElement(frame.subtitle));
  element.replaceChildren(framed);
}

/**
 * The option of a chart that waits to draw in a hidden container, such as a closed tab.
 */
const waitingOptions = new WeakMap<HTMLElement, EChartsOption>();
/** The size observer of each chart container. */
const sizeObservers = new WeakMap<HTMLElement, ResizeObserver>();

/** Tell if a container has a width and a height, so ECharts can draw in it. */
function hasArea(container: HTMLElement): boolean {
  return container.clientWidth > 0 && container.clientHeight > 0;
}

/**
 * Resize a chart to its container, or draw a chart that waits once it shows.
 *
 * A hidden container has no size, and ECharts cannot lay out an empty area, so
 * a hidden chart keeps its last size. A call with no change of size does nothing.
 */
function followSize(container: HTMLElement): void {
  const chart = echarts.getInstanceByDom(container);
  const waiting = waitingOptions.get(container);
  if (!hasArea(container)) {
    return;
  }
  if (chart === undefined && waiting !== undefined) {
    drawChart(container, waiting);
  } else if (
    chart !== undefined &&
    (chart.getWidth() !== container.clientWidth ||
      chart.getHeight() !== container.clientHeight)
  ) {
    chart.resize();
  }
}

/** Get the chart container in `element`, or make one, and put it in a new card. */
function chartContainer(element: HTMLElement, frame: ChartFrame): HTMLElement {
  const container =
    element.querySelector<HTMLElement>(".leaf0-chart") ?? document.createElement("div");
  container.className = "leaf0-chart";
  container.style.height = frame.height;
  frameCard(element, frame, container);
  return container;
}

/**
 * Draw the option in a container, and keep its ECharts instance.
 *
 * In a hidden container the first draw waits until it shows. The first call
 * attaches a size observer to the container.
 */
function drawChart(container: HTMLElement, option: EChartsOption): void {
  if (!sizeObservers.has(container)) {
    const observer = new ResizeObserver(() => followSize(container));
    observer.observe(container);
    sizeObservers.set(container, observer);
  }
  if (echarts.getInstanceByDom(container) === undefined && !hasArea(container)) {
    waitingOptions.set(container, option);
    return;
  }
  waitingOptions.delete(container);
  const theme = readTheme(container);
  const themeKey = JSON.stringify(theme);
  // `echarts` is read only here, never at import, so tests can import the
  // option modules without the vendor script.
  const chart = echarts.getInstanceByDom(container);
  if (chart === undefined) {
    echarts.init(container, echartsTheme(theme)).setOption(option);
  } else {
    // A reader may switch between light and dark while the report is open.
    if (drawnThemes.get(container) !== themeKey) {
      chart.setTheme(echartsTheme(theme));
    }
    // Without merge, so series or axes that the new option drops disappear.
    chart.setOption(option, true);
  }
  drawnThemes.set(container, themeKey);
}

/**
 * Draw a chart in a card inside `element`, and return the chart container.
 *
 * Build the option first, so bad attributes fail before the card changes.
 */
function renderChart(
  element: HTMLElement,
  frame: ChartFrame,
  option: EChartsOption,
): HTMLElement {
  const container = chartContainer(element, frame);
  drawChart(container, option);
  return container;
}

/**
 * Free the chart in a container that leaves the page.
 *
 * This frees its ECharts instance, its size observer and any option that waits.
 */
function releaseChart(container: HTMLElement | null): void {
  if (container === null) {
    return;
  }
  echarts.getInstanceByDom(container)?.dispose();
  sizeObservers.get(container)?.disconnect();
  sizeObservers.delete(container);
  waitingOptions.delete(container);
}

/** The text of a chart without rows, as in Evidence. */
const emptyMessage = "No Records";

/** Show a card with the message in place of the chart, and free any old chart. */
function renderEmpty(element: HTMLElement, frame: CardFrame, message: string): void {
  releaseChart(element.querySelector<HTMLElement>(".leaf0-chart"));
  const text = document.createElement("p");
  text.className = "leaf0-empty py-8 text-center text-sm text-base-content/60";
  text.textContent = message;
  frameCard(element, frame, text);
}

export { drawChart, emptyMessage, releaseChart, renderChart, renderEmpty };
