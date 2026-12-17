/**
 * The colors and fonts of the charts, read from the page theme.
 *
 * Charts draw on canvas, so they read the daisyUI theme colors from CSS custom
 * properties. daisyUI 5 writes them as oklch(), which ECharts cannot blend or
 * fade, so each color goes through a canvas pixel to become rgb().
 */

/** The colors of the band of a brushed chart. */
interface BrushColors {
  /** The fill of the selected band. */
  readonly band: string;
  /** The lines at the two ends of the band. */
  readonly edge: string;
  /** The layer on the plot outside the band, so that the selection stands out. */
  readonly dim: string;
}

/** The colors and font that all charts use, as CSS color text. */
interface ChartTheme {
  /** The series colors, in order. */
  readonly palette: readonly string[];
  /** The main text color. */
  readonly text: string;
  /** The color of labels and secondary text. */
  readonly muted: string;
  /** The color of the thin grid lines. */
  readonly grid: string;
  /** The color of the category axis line, a step stronger than the grid. */
  readonly baseline: string;
  /** The CSS font family of the page. */
  readonly font: string;
  /** The background color of the page. */
  readonly surface: string;
  /** The colors of the brush band. */
  readonly brush: BrushColors;
}

/** A color as its red, green and blue values, from 0 to 255. */
type Rgb = readonly [red: number, green: number, blue: number];

/** The CSS properties of the chart palette that the leaf0 themes define. */
const chartPaletteVariables = [
  "--leaf0-chart-1",
  "--leaf0-chart-2",
  "--leaf0-chart-3",
  "--leaf0-chart-4",
  "--leaf0-chart-5",
  "--leaf0-chart-6",
  "--leaf0-chart-7",
  "--leaf0-chart-8",
] as const;

/** The CSS properties of the brand colors that other daisyUI themes chart in. */
const themePaletteVariables = [
  "--color-primary",
  "--color-secondary",
  "--color-accent",
  "--color-info",
  "--color-success",
  "--color-warning",
  "--color-error",
  "--color-neutral",
] as const;

/** The opacity of the text color for muted text. */
const mutedAlpha = 0.6;
/** The opacity of the text color for grid lines. */
const gridAlpha = 0.08;
/** The opacity of the text color for the axis line. */
const baselineAlpha = 0.2;
/**
 * The smallest distance between two palette colors.
 *
 * Closer theme colors (redmean distance, 0 to about 765) look like one series,
 * because info often repeats primary. The palette drops the later color.
 */
const minColorDistance = 90;
/** The opacity of the accent color in the brush band. */
const brushBandAlpha = 0.12;
/** The opacity of the accent color at the band ends. */
const brushEdgeAlpha = 0.55;
/** The opacity of the surface color that fades the plot outside the band. */
const brushDimAlpha = 0.6;

/** Write a color as CSS rgb() text, or rgba() when it is not opaque. */
function rgbString([red, green, blue]: Rgb, alpha = 1): string {
  if (alpha === 1) {
    return `rgb(${red}, ${green}, ${blue})`;
  }
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

/** The CSS rgb() or rgba() text that the theme writes. */
const rgbPattern = /^rgba?\((\d+), (\d+), (\d+)(?:, [\d.]+)?\)$/u;

/**
 * Give a theme color another opacity.
 *
 * A color that is not rgb() or rgba() text stays as it is.
 */
function withAlpha(color: string, alpha: number): string {
  const match = rgbPattern.exec(color);
  if (match === null) {
    return color;
  }
  const [, red, green, blue] = match.map(Number);
  return rgbString([red ?? 0, green ?? 0, blue ?? 0], alpha);
}

/**
 * Get the "redmean" weighted distance between two colors.
 *
 * It is cheap, and near enough to the difference that people see to find theme
 * colors that are almost the same.
 */
function colorDistance(left: Rgb, right: Rgb): number {
  const meanRed = (left[0] + right[0]) / 2;
  const red = left[0] - right[0];
  const green = left[1] - right[1];
  const blue = left[2] - right[2];
  return Math.sqrt(
    (2 + meanRed / 256) * red ** 2 +
      4 * green ** 2 +
      (2 + (255 - meanRed) / 256) * blue ** 2,
  );
}

/** Keep each color unless it is too near to a color that is kept before it. */
function distinctColors(colors: readonly Rgb[]): Rgb[] {
  const kept: Rgb[] = [];
  for (const color of colors) {
    if (kept.every((other) => colorDistance(color, other) >= minColorDistance)) {
      kept.push(color);
    }
  }
  return kept;
}

/** The one-pixel canvas that changes CSS colors to RGB, made at first use. */
let pixelContext: CanvasRenderingContext2D | null = null;
/**
 * The RGB value of each CSS color that the charts read.
 *
 * Each chart reads the theme at each render, so each color is painted once. The
 * themes set a limit on the size.
 */
const parsedColors = new Map<string, Rgb>();

/** Change a CSS color to RGB, and keep the result for the next call. */
function toRgb(color: string): Rgb {
  const known = parsedColors.get(color);
  if (known !== undefined) {
    return known;
  }
  const rgb = paintedRgb(color);
  parsedColors.set(color, rgb);
  return rgb;
}

/**
 * Change a CSS color to RGB with the browser: paint one pixel and read it back.
 *
 * Throws when the browser has no 2D canvas. A color that the browser cannot
 * read becomes black.
 */
function paintedRgb(color: string): Rgb {
  pixelContext ??= document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true });
  if (pixelContext === null) {
    throw new Error("Charts need a 2D canvas");
  }
  pixelContext.clearRect(0, 0, 1, 1);
  // An unparsable value leaves the previous fill style, so reset it first.
  pixelContext.fillStyle = "#000";
  pixelContext.fillStyle = color;
  pixelContext.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0] = pixelContext.getImageData(0, 0, 1, 1).data;
  return [red, green, blue];
}

/**
 * Read the chart colors and font from the theme of the page around an element.
 *
 * Throws when the browser has no 2D canvas.
 */
function readTheme(element: HTMLElement): ChartTheme {
  const style = getComputedStyle(element);
  function value(name: string): string {
    return style.getPropertyValue(name).trim();
  }
  function read(name: string): Rgb {
    return toRgb(value(name));
  }
  const own = chartPaletteVariables.map(value).filter((color) => color !== "");
  const palette =
    own.length > 0 ? own.map(toRgb) : distinctColors(themePaletteVariables.map(read));
  const text = read("--color-base-content");
  const accent = read("--color-accent");
  const surface = read("--color-base-100");
  return {
    baseline: rgbString(text, baselineAlpha),
    brush: {
      band: rgbString(accent, brushBandAlpha),
      dim: rgbString(surface, brushDimAlpha),
      edge: rgbString(accent, brushEdgeAlpha),
    },
    font: style.fontFamily,
    grid: rgbString(text, gridAlpha),
    muted: rgbString(text, mutedAlpha),
    palette: palette.map((color) => rgbString(color)),
    surface: rgbString(surface),
    text: rgbString(text),
  };
}

/** An ECharts theme: the defaults of each chart option key. */
type EChartsTheme = Readonly<Record<string, unknown>>;

/** The font size of chart text, in pixels. */
const fontSize = 12;
/** The font size of axis labels, in pixels. */
const axisFontSize = 11;
/** The size of a legend icon, in pixels. */
const legendIconSize = 8;
/** The gap between legend items, in pixels. */
const legendGap = 16;
/** The padding of a tooltip, in pixels: vertical, then horizontal. */
const tooltipPadding = [10, 12];
/** The band behind a bar under the pointer: grey shows on light and dark themes. */
const bandShadow = "rgba(128, 128, 128, 0.1)";
/** The gap, in the surface color, between stacked segments that touch, in pixels. */
const markGap = 1;
/** The gap between pie slices, in pixels. */
const sliceGap = 2;
/** The corner radius of a pie slice, in pixels. */
const sliceRadius = 6;
/** The distance of a pie label from the canvas edge, in pixels. */
const pieLabelDistance = 8;
/** The opacity of the other series when the pointer is on one series. */
const blurOpacity = 0.35;
/** The opacity of the other areas when the pointer is on one series. */
const blurAreaOpacity = 0.12;

/**
 * Make the ECharts theme of a chart theme: the defaults of each chart.
 *
 * ECharts applies them below the option, so an option, or an ECharts config of
 * the user, wins where it sets the same key.
 */
function echartsTheme(theme: ChartTheme): EChartsTheme {
  const axisLabel = { color: theme.muted, fontSize: axisFontSize, margin: 10 };
  const axis = {
    axisLabel,
    axisLine: { show: false },
    axisTick: { show: false },
    nameTextStyle: { color: theme.muted, fontSize: axisFontSize },
    splitLine: { lineStyle: { color: theme.grid, width: 1 } },
  };
  return {
    axisPointer: {
      lineStyle: { color: theme.baseline, width: 1 },
      shadowStyle: { color: bandShadow },
    },
    backgroundColor: "transparent",
    // Hovering a series fades the others, but leaves them readable.
    bar: {
      blur: { itemStyle: { opacity: blurOpacity } },
      itemStyle: { borderColor: theme.surface, borderWidth: markGap },
    },
    categoryAxis: {
      ...axis,
      axisLine: { lineStyle: { color: theme.baseline }, show: true },
      splitLine: { show: false },
    },
    color: [...theme.palette],
    legend: {
      icon: "circle",
      itemGap: legendGap,
      itemHeight: legendIconSize,
      itemWidth: legendIconSize,
      pageIconColor: theme.muted,
      pageTextStyle: { color: theme.muted },
      textStyle: { color: theme.muted, fontSize },
    },
    line: {
      blur: {
        areaStyle: { opacity: blurAreaOpacity },
        lineStyle: { opacity: blurOpacity },
      },
      lineStyle: { cap: "round", join: "round" },
      symbolSize: 7,
    },
    logAxis: axis,
    pie: {
      itemStyle: {
        borderColor: theme.surface,
        borderRadius: sliceRadius,
        borderWidth: sliceGap,
      },
      // ECharts outlines outer labels in white, which glows on a dark theme.
      // Labels sit by the edge of the canvas, so long names keep their room.
      label: {
        alignTo: "edge",
        color: theme.muted,
        edgeDistance: pieLabelDistance,
        fontSize,
        overflow: "none",
        textBorderWidth: 0,
      },
      labelLine: { length: 8, length2: 0, lineStyle: { color: theme.baseline } },
    },
    textStyle: { color: theme.text, fontFamily: theme.font, fontSize },
    timeAxis: axis,
    title: {
      left: 0,
      // Flush with the card padding, as the card titles are.
      padding: 0,
      subtextStyle: { color: theme.muted, fontSize },
      textStyle: { color: theme.text, fontSize: 15, fontWeight: 600 },
      top: 0,
    },
    tooltip: {
      backgroundColor: theme.surface,
      borderColor: theme.grid,
      borderWidth: 1,
      extraCssText: `border-radius: 10px; box-shadow: 0 8px 24px -8px ${theme.grid}, 0 2px 6px ${theme.grid};`,
      padding: tooltipPadding,
      textStyle: { color: theme.text, fontFamily: theme.font, fontSize },
    },
    valueAxis: axis,
  };
}

export type { BrushColors, ChartTheme, EChartsTheme, Rgb };
export { colorDistance, distinctColors, echartsTheme, readTheme, rgbString, withAlpha };
