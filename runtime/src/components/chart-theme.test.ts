/** Tests for the color functions of the chart theme. */

import { describe, expect, test as it } from "bun:test";
import { distinctColors, type Rgb, rgbString } from "./chart-theme.ts";

describe("rgbString", () => {
  it.each([
    { alpha: undefined, expected: "rgb(24, 24, 27)", name: "opaque without alpha" },
    { alpha: 1, expected: "rgb(24, 24, 27)", name: "opaque at alpha 1" },
    { alpha: 0.65, expected: "rgba(24, 24, 27, 0.65)", name: "translucent" },
  ])("$name", ({ alpha, expected }) => {
    expect(rgbString([24, 24, 27], alpha)).toBe(expected);
  });
});

// The corporate theme's colors in palette order, as readTheme reads them:
// primary, secondary, accent, info, success, warning, error, neutral.
const primary: Rgb = [0, 129, 207];
const secondary: Rgb = [97, 110, 133];
const accent: Rgb = [0, 145, 136];
const info: Rgb = [0, 140, 214];
const success: Rgb = [0, 163, 72];
const warning: Rgb = [242, 167, 0];
const error: Rgb = [255, 98, 98];
const neutral: Rgb = [0, 0, 0];

describe("distinctColors", () => {
  it.each([
    { colors: [], expected: [], name: "no colors" },
    { colors: [primary], expected: [primary], name: "one color stays" },
    {
      colors: [primary, info],
      expected: [primary],
      name: "a near duplicate of an earlier color goes",
    },
    {
      colors: [primary, secondary, accent, info, success, warning, error, neutral],
      expected: [primary, secondary, accent, success, warning, error, neutral],
      name: "a theme palette keeps its order without the repeat",
    },
  ])("$name", ({ colors, expected }) => {
    expect(distinctColors(colors)).toEqual([...expected]);
  });
});
