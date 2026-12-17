/** Grid: a layout that puts its blocks in columns. */

import type { Layout } from "../types.ts";
import { textAttr, withDefaults } from "./attrs.ts";

/** The tag name, for error messages and defaults. */
const component = "Grid";

/**
 * The Tailwind column class for each allowed `cols` value.
 *
 * The names are literal, so Tailwind finds them when it scans this file. A Map
 * keeps "constructor" and the like from matching the object prototype.
 */
const columnClasses: ReadonlyMap<string, string> = new Map([
  ["1", "md:grid-cols-1"],
  ["2", "md:grid-cols-2"],
  ["3", "md:grid-cols-3"],
  ["4", "md:grid-cols-4"],
  ["5", "md:grid-cols-5"],
  ["6", "md:grid-cols-6"],
]);

/**
 * Give the class names of a grid.
 *
 * The grid has one column on small screens and `cols` columns from the md
 * breakpoint up. A `cols` value other than 1 to 6 throws.
 */
function gridClasses(attrs: Readonly<Record<string, string>>): string {
  const cols = textAttr(withDefaults(component, attrs), "cols")?.trim() ?? "";
  const columns = columnClasses.get(cols);
  if (columns === undefined) {
    throw new RangeError(
      `${component}: attribute "cols" must be one of 1, 2, 3, 4, 5, 6, got "${cols}"`,
    );
  }
  return `leaf0-layout grid grid-cols-1 gap-5 ${columns}`;
}

/** The Grid layout: its blocks mount as the grid cells. */
const grid: Layout = {
  mount(attrs, parent) {
    const element = document.createElement("div");
    element.className = gridClasses(attrs);
    element.setAttribute("data-layout", component);
    parent.append(element);
    return element;
  },
};

export { grid, gridClasses };
