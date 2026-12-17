/** Tests for the ECharts component. */

import { describe, expect, test as it } from "bun:test";
import { type EChartsOption, init } from "echarts";
import { type ChartTheme, echartsTheme } from "./chart-theme.ts";
import { echartsConfig } from "./echarts.ts";

// Colors as readTheme returns them for the daisyUI corporate theme.
const theme: ChartTheme = {
  baseline: "rgba(24, 24, 27, 0.2)",
  brush: {
    band: "rgba(0, 145, 136, 0.12)",
    dim: "rgba(255, 255, 255, 0.6)",
    edge: "rgba(0, 145, 136, 0.55)",
  },
  font: "Inter, sans-serif",
  grid: "rgba(24, 24, 27, 0.08)",
  muted: "rgba(24, 24, 27, 0.6)",
  palette: ["rgb(0, 129, 207)", "rgb(97, 110, 133)"],
  surface: "rgb(255, 255, 255)",
  text: "rgb(24, 24, 27)",
};

// The dashboard's donut: rows of by_channel as name and value.
const donut = {
  series: [
    {
      data: [
        { name: "Online", value: 520_000 },
        { name: "Retail", value: 310_000 },
      ],
      type: "pie",
    },
  ],
};

/** The part of the merged ECharts option that the tests read. */
interface MergedView {
  readonly color: readonly string[];
  readonly textStyle: { readonly fontFamily: string };
  readonly series: { readonly itemStyle: { readonly borderColor: string } }[];
}

/**
 * Draw a config on a server-side chart, as the browser does, and read back the
 * option that ECharts uses after it merges the theme.
 */
function merged(config: EChartsOption): MergedView {
  const chart = init(null, echartsTheme(theme), {
    height: 291,
    renderer: "svg",
    ssr: true,
    width: 400,
  });
  try {
    chart.setOption(config);
    return chart.getOption() as unknown as MergedView;
  } finally {
    chart.dispose();
  }
}

describe("ECharts", () => {
  it.each([
    {
      config: donut,
      expected: { border: theme.surface, color: theme.palette, font: theme.font },
      name: "theme fills what the config leaves out",
    },
    {
      config: {
        ...donut,
        color: ["#ff0000"],
        series: [{ ...donut.series[0], itemStyle: { borderColor: "#00ff00" } }],
        textStyle: { fontFamily: "serif" },
      },
      expected: { border: "#00ff00", color: ["#ff0000"], font: "serif" },
      name: "the config wins where it sets a key",
    },
  ])("$name", ({ config, expected }) => {
    const option = merged(echartsConfig({ config }));
    expect({
      border: option.series[0]?.itemStyle.borderColor,
      color: option.color,
      font: option.textStyle.fontFamily,
    }).toEqual(expected);
  });

  it.each([
    { config: undefined, name: "missing" },
    { config: null, name: "null" },
    { config: [donut], name: "an array" },
    { config: "donut", name: "text" },
  ])("throws when config is $name", ({ config }) => {
    expect(() => echartsConfig({ config })).toThrow('attribute "config" must be');
  });
});
