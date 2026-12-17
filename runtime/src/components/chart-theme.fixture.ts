/** The chart colors of the leaf0 light theme, for tests. */

import type { ChartTheme } from "./chart-theme.ts";

/** The chart theme that the light page theme gives. */
export const lightTheme: ChartTheme = {
  baseline: "rgba(20, 20, 19, 0.2)",
  brush: {
    band: "rgba(42, 157, 143, 0.12)",
    dim: "rgba(255, 254, 251, 0.6)",
    edge: "rgba(42, 157, 143, 0.55)",
  },
  font: "Inter Variable, sans-serif",
  grid: "rgba(20, 20, 19, 0.08)",
  muted: "rgba(20, 20, 19, 0.6)",
  palette: ["rgb(217, 119, 87)", "rgb(63, 111, 176)", "rgb(42, 157, 143)"],
  surface: "rgb(255, 254, 251)",
  text: "rgb(20, 20, 19)",
};
