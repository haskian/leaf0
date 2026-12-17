/**
 * Brushing a chart: drag across the plot to select an x range.
 *
 * A double-click selects the whole extent again. Only a mouse or a pen brushes, so a
 * finger still scrolls the page.
 */

import type { RangeInput } from "../types.ts";
import {
  bandPixels,
  bandRects,
  extentRange,
  type IndexRange,
  indexRange,
  orderedIndices,
  plotSpan,
} from "./brush-range.ts";
import type { BrushColors } from "./chart-theme.ts";

/** The brush state of one chart render. */
interface Brush {
  /** The x values of the chart, in axis order. */
  readonly categories: readonly unknown[];
  /** True on a bar chart, where each category has a band of its own. */
  readonly categoryBands: boolean;
  /** The colors of the band, its edge and the dim. */
  readonly colors: BrushColors;
  /** The band to show, or undefined for none. */
  readonly selected: IndexRange | undefined;
  /** Sets the selected range, after a drag or a double-click. */
  readonly select: (range: RangeInput) => void;
}

/** A drag in progress. */
interface Drag {
  /** The pointer that drags. */
  readonly pointer: number;
  /** The pixel x where the drag started. */
  readonly x: number;
  /** The category index where the drag started. */
  readonly index: number;
}

/** A shorter drag, in pixels, is a click, which leaves the selection as it is. */
const minDrag = 4;

/**
 * The latest brush of each chart container.
 *
 * Listeners attach once per container and read it here, as the container outlives each
 * render.
 */
const brushes = new WeakMap<HTMLElement, Brush>();

/** Get the position of a mouse event, in pixels from the top left of `container`. */
function pointIn(container: HTMLElement, event: MouseEvent): [number, number] {
  const rect = container.getBoundingClientRect();
  return [event.clientX - rect.left, event.clientY - rect.top];
}

/**
 * The band group of each chart instance, added straight to the ZRender canvas.
 *
 * It is outside the ECharts option, so a redraw while dragging only repaints and skips
 * the option pipeline (about 30 ms per call on a week of 5-minute points). ECharts
 * leaves foreign elements alone when it sets a new option.
 */
const bandGroups = new WeakMap<object, InstanceType<typeof echarts.graphic.Group>>();

/** The z level of the band: over the series, so the dim covers them. */
const bandZ = 100;

/** Get the band group of a chart; add one on first use. */
function bandGroup(
  chart: ReturnType<typeof echarts.init>,
): InstanceType<typeof echarts.graphic.Group> {
  const existing = bandGroups.get(chart);
  if (existing !== undefined) {
    return existing;
  }
  const group = new echarts.graphic.Group();
  chart.getZr().add(group);
  bandGroups.set(chart, group);
  return group;
}

/**
 * Draw the band of `indices` over the chart in `container`; undefined clears it.
 *
 * The band needs pixels, so it is drawn after the chart has laid out, and again after
 * each resize.
 */
function drawBand(container: HTMLElement, indices: IndexRange | undefined): void {
  const brush = brushes.get(container);
  const chart = echarts.getInstanceByDom(container);
  if (brush === undefined || chart === undefined) {
    return;
  }
  const group = bandGroup(chart);
  group.removeAll();
  // removeAll, unlike add, does not ask ZRender to repaint.
  chart.getZr().refresh();
  if (indices === undefined) {
    return;
  }
  const pixels = bandPixels(
    indices,
    brush.categories.length,
    (index) => chart.convertToPixel({ xAxisIndex: 0 }, index),
    brush.categoryBands,
  );
  const middle = (pixels.plot[0] + pixels.plot[1]) / 2;
  const span = plotSpan(
    (y) => chart.containPixel({ gridIndex: 0 }, [middle, y]),
    chart.getHeight(),
  );
  if (span === undefined) {
    return;
  }
  for (const { fill, stroke, ...shape } of bandRects(pixels, span, brush.colors)) {
    const rect = new echarts.graphic.Rect({
      shape,
      silent: true,
      style: { fill, lineWidth: 1, stroke: stroke ?? "none" },
      z: bandZ,
    });
    // A Rect is an Element; ZRender's types disagree only under
    // exactOptionalPropertyTypes.
    group.add(rect as unknown as Parameters<typeof group.add>[0]);
  }
}

/** Attach the pointer and resize listeners of the brush to `container`. */
function listen(container: HTMLElement): void {
  let drag: Drag | undefined;
  let frame = 0;

  /** Get the category index at a pixel x. */
  function indexAt(x: number): number {
    return (
      echarts.getInstanceByDom(container)?.convertFromPixel({ xAxisIndex: 0 }, x) ?? 0
    );
  }

  /** Tell if a mouse event is inside the plot. */
  function inPlot(event: MouseEvent): boolean {
    const chart = echarts.getInstanceByDom(container);
    return chart?.containPixel({ gridIndex: 0 }, pointIn(container, event)) ?? false;
  }

  /** Go back to the band of the current selection, as after a click or a cancel. */
  function restore(): void {
    cancelAnimationFrame(frame);
    drag = undefined;
    drawBand(container, brushes.get(container)?.selected);
  }

  container.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch" || event.button !== 0 || !inPlot(event)) {
      return;
    }
    const [x] = pointIn(container, event);
    drag = { index: indexAt(x), pointer: event.pointerId, x };
    container.setPointerCapture(event.pointerId);
    // No text selection while dragging.
    event.preventDefault();
  });
  container.addEventListener("pointermove", (event) => {
    const [x] = pointIn(container, event);
    const start = drag;
    if (start?.pointer !== event.pointerId || Math.abs(x - start.x) < minDrag) {
      return;
    }
    // One redraw per frame, however fast the pointer moves.
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const count = brushes.get(container)?.categories.length ?? 0;
      drawBand(container, orderedIndices(count, start.index, indexAt(x)));
    });
  });
  container.addEventListener("pointerup", (event) => {
    const start = drag;
    if (start?.pointer !== event.pointerId) {
      return;
    }
    const [x] = pointIn(container, event);
    restore();
    const brush = brushes.get(container);
    if (brush !== undefined && Math.abs(x - start.x) >= minDrag) {
      brush.select(indexRange(brush.categories, start.index, indexAt(x)));
    }
  });
  container.addEventListener("pointercancel", restore);
  container.addEventListener("dblclick", (event) => {
    const brush = brushes.get(container);
    if (brush !== undefined && inPlot(event)) {
      brush.select(extentRange(brush.categories));
    }
  });
  // Runs after the resize observer of the chart card, which was created first.
  new ResizeObserver(() =>
    drawBand(container, brushes.get(container)?.selected),
  ).observe(container);
}

/**
 * Connect the brush to the chart in `container`; call after each render.
 *
 * The first call attaches the listeners. Each call draws the band.
 */
function bindBrush(container: HTMLElement, brush: Brush): void {
  const bound = brushes.has(container);
  brushes.set(container, brush);
  if (!bound) {
    container.classList.add("leaf0-brush");
    listen(container);
  }
  // Also when nothing is selected: the band lives outside the option, so a new
  // option does not clear it.
  drawBand(container, brush.selected);
}

/** Make the chip in the card header that clears the selection. */
function clearChip(label: string, clear: () => void): HTMLElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-ghost btn-xs leaf0-chip";
  button.textContent = "Clear selection";
  // The "×" after the text is CSS; the name stays plain.
  button.ariaLabel = "Clear selection";
  // The selected range shows on hover.
  button.title = label;
  button.addEventListener("click", clear);
  return button;
}

export type { Brush };
export { bindBrush, clearChip };
