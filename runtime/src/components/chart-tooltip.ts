/** The tooltips of the charts: a header, then a row for each value. */

import type { Formatter } from "../fmt.ts";

/** The part of an ECharts tooltip parameter that the tooltip reads. */
interface TooltipItem {
  /** The x value as the axis shows it. */
  readonly axisValueLabel?: string;
  /** The color dot of the series, as HTML that ECharts makes. */
  readonly marker?: unknown;
  /** The name of the series. */
  readonly seriesName?: string;
  /** The value of the point, not formatted. */
  readonly value?: unknown;
}

/** The HTML entity for each character that HTML text must escape. */
const htmlEscapes: Readonly<Record<string, string>> = {
  '"': "&quot;",
  "&": "&amp;",
  "'": "&#39;",
  "<": "&lt;",
  ">": "&gt;",
};

/**
 * Escape text for use in HTML.
 *
 * The tooltip renders its text as HTML, and names and values come from the data.
 */
function escapeHtml(text: string): string {
  return text.replaceAll(/["&'<>]/gu, (character) => htmlEscapes[character] ?? "");
}

/** Make the HTML of one tooltip row from a label and a value that are already HTML. */
function rowHtml(label: string, value: string): string {
  return `<div style="display:flex;gap:20px;justify-content:space-between;line-height:20px"><span>${label}</span><span style="font-weight:600;font-variant-numeric:tabular-nums">${value}</span></div>`;
}

/** Make the HTML of the tooltip header from plain text. */
function headerHtml(header: string): string {
  return `<div style="opacity:0.65;margin-bottom:6px">${escapeHtml(header)}</div>`;
}

/** Make the tooltip row of one series: its marker, its name and its formatted value. */
function tooltipRow(item: TooltipItem, format: Formatter): string {
  // ECharts builds the marker HTML itself.
  const marker = typeof item.marker === "string" ? item.marker : "";
  return rowHtml(
    `${marker}${escapeHtml(item.seriesName ?? "")}`,
    escapeHtml(format(item.value)),
  );
}

/** One label and its formatted value, as an item tooltip lists them. */
type TooltipLine = readonly [label: string, value: string];

/**
 * Make the tooltip of one mark, such as a point, a cell or a box.
 *
 * The header comes first, then a row for each value. The text comes from the
 * data, so this function escapes it.
 */
function itemTooltip(header: string, lines: readonly TooltipLine[]): string {
  const rows = lines
    .map(([label, value]) => rowHtml(escapeHtml(label), escapeHtml(value)))
    .join("");
  return header === "" ? rows : `${headerHtml(header)}${rows}`;
}

/**
 * Make the tooltip formatter of an axis chart: the x value, then a row for each series.
 *
 * A stack reads from the top down, so a stacked tooltip lists the top series first.
 */
function axisTooltip(format: Formatter, stacked: boolean): (params: unknown) => string {
  return (params) => {
    const items = (Array.isArray(params) ? params : [params]) as TooltipItem[];
    const rows = (stacked ? items.toReversed() : items).map((item) =>
      tooltipRow(item, format),
    );
    return `${headerHtml(items[0]?.axisValueLabel ?? "")}${rows.join("")}`;
  };
}

export type { TooltipLine };
export { axisTooltip, escapeHtml, itemTooltip };
