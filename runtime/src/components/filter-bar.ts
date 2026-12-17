/** FilterBar: a layout that keeps its filters in reach while the report scrolls. */

import type { Layout } from "../types.ts";

/**
 * The FilterBar layout: a bar that sticks to the top of the page.
 *
 * `data-stuck` turns on its divider and shadow once it has left its place in the flow.
 */
const filterBar: Layout = {
  /** Add the bar to `parent` and watch when it sticks. */
  mount(_, parent) {
    const element = document.createElement("div");
    element.className = "leaf0-layout leaf0-filter-bar";
    element.setAttribute("data-layout", "FilterBar");
    // Sticky at top -1px: the bar is fully visible only while it sits in place,
    // so an intersection ratio below 1 means it is stuck.
    const observer = new IntersectionObserver(
      ([entry]) => {
        element.toggleAttribute("data-stuck", (entry?.intersectionRatio ?? 1) < 1);
      },
      { threshold: [1] },
    );
    observer.observe(element);
    parent.append(element);
    return element;
  },
};

export { filterBar };
