/**
 * CalendarHeatmap: a day per cell, a row of weeks per year, each day colored by
 * its value.
 */

import type {
  CalendarComponentOption,
  EChartsOption,
  HeatmapSeriesOption,
} from "echarts";
import { fmt, formatter } from "../fmt.ts";
import type { Row } from "../types.ts";
import { type Attrs, numberAttr, rowsAttr, withDefaults } from "./attrs.ts";
import { toNumber } from "./chart-data.ts";
import {
  columnAttr,
  type Figure,
  figureChart,
  figureFrame,
  fmtAttr,
} from "./chart-figure.ts";
import type { ChartTheme } from "./chart-theme.ts";
import { itemTooltip } from "./chart-tooltip.ts";
import { type HeatScale, heatScale, heatVisualMap } from "./heat-scale.ts";
import { columnTitle } from "./titles.ts";

/** The component name that error messages show. */
const component = "CalendarHeatmap";

/** The total value of one day. */
interface Day {
  /** The day as yyyy-mm-dd. */
  readonly date: string;
  /** The sum of the values of the rows on that day. */
  readonly value: number;
}

/** The height of the band of one year: a month row and seven day rows. */
const yearHeight = 150;
const calendarTop = 28;
const yearLabelSpace = 36;
const dayLabelSpace = 32;
const edgeGap = 4;
const cellGap = 2;
const dayFormat = "yyyy-mm-dd";
const yearLength = 4;
/** The first day of the week: Monday, as in ISO weeks. */
const firstDay = 1;

/**
 * Add up the rows of each day, in date order; a row without a date or a number has no
 * cell.
 */
function calendarDays(rows: readonly Row[], date: string, value: string): Day[] {
  const sums = new Map<string, number>();
  for (const row of rows) {
    const number = toNumber(row[value]);
    const day = row[date] === null ? "" : fmt(row[date], dayFormat);
    if (number !== null && day !== "") {
      sums.set(day, (sums.get(day) ?? 0) + number);
    }
  }
  return [...sums]
    .map(([day, total]) => ({ date: day, value: total }))
    .toSorted((left, right) => left.date.localeCompare(right.date));
}

/** Get the distinct years of the days, in date order. */
function yearsOf(days: readonly Day[]): string[] {
  return [...new Set(days.map((day) => day.date.slice(0, yearLength)))];
}

/** Make the ECharts calendar of one year; `index` puts it below the years before it. */
function calendar(
  year: string,
  index: number,
  theme: ChartTheme,
  labels: boolean,
): CalendarComponentOption {
  return {
    cellSize: ["auto", "auto"],
    dayLabel: { color: theme.muted, firstDay, nameMap: "en" },
    height: yearHeight - calendarTop,
    itemStyle: { borderColor: theme.surface, borderWidth: cellGap, color: theme.grid },
    left: labels ? yearLabelSpace + dayLabelSpace : dayLabelSpace,
    monthLabel: { color: theme.muted, nameMap: "en" },
    range: year,
    right: edgeGap,
    splitLine: { show: false },
    top: index * yearHeight + calendarTop,
    yearLabel: { color: theme.muted, show: labels },
  };
}

/** The part of the ECharts tooltip data that the tooltip reads. */
interface TooltipParam {
  /** The day under the pointer as [date, value]. */
  readonly value?: readonly [string, number];
}

/** The value settings of a CalendarHeatmap. */
interface CalendarSpec {
  /** The column of the value, which titles the tooltip line. */
  readonly valueColumn: string;
  /** The format of the value. */
  readonly valueFmt: string | undefined;
  /** The value range of the colors. */
  readonly scale: HeatScale;
}

/**
 * Make the ECharts option of a CalendarHeatmap: one calendar and one series per year.
 */
function calendarOption(
  days: readonly Day[],
  years: readonly string[],
  { scale, valueColumn, valueFmt }: CalendarSpec,
  theme: ChartTheme,
): EChartsOption {
  const labels = years.length > 1;
  const value = formatter(valueFmt);
  return {
    calendar: years.map((year, index) => calendar(year, index, theme, labels)),
    series: years.map(
      (year, index): HeatmapSeriesOption => ({
        calendarIndex: index,
        coordinateSystem: "calendar",
        data: days
          .filter((day) => day.date.startsWith(year))
          .map((day) => [day.date, day.value]),
        type: "heatmap",
      }),
    ),
    tooltip: {
      confine: true,
      formatter: (params: unknown) => {
        const [date = "", cell] = (params as TooltipParam).value ?? [];
        return itemTooltip(date, [[columnTitle(valueColumn), value(cell)]]);
      },
      trigger: "item",
    },
    visualMap: heatVisualMap(theme, scale),
  };
}

/**
 * Make the figure of a CalendarHeatmap.
 *
 * Throws when an attribute is wrong. With no days, the figure has no plot.
 */
function calendarHeatmapFigure(given: Attrs): Figure {
  const attrs = withDefaults(component, given);
  const rows = rowsAttr(component, attrs, "data");
  const date = columnAttr(component, attrs, rows, "date");
  const value = columnAttr(component, attrs, rows, "value");
  const valueFmt = fmtAttr(attrs, "valueFmt");
  const frame = figureFrame(attrs);
  const days = calendarDays(rows, date, value);
  if (days.length === 0) {
    return { ...frame, plot: undefined };
  }
  const scale = heatScale(
    days.map((day) => day.value),
    numberAttr(component, attrs, "min"),
    numberAttr(component, attrs, "max"),
  );
  const years = yearsOf(days);
  return {
    ...frame,
    plot: (theme) => ({
      height: years.length * yearHeight,
      option: calendarOption(
        days,
        years,
        { scale, valueColumn: value, valueFmt },
        theme,
      ),
    }),
  };
}

/** The CalendarHeatmap component. */
const calendarHeatmap = figureChart(calendarHeatmapFigure);

export { calendarDays, calendarHeatmap, calendarHeatmapFigure };
