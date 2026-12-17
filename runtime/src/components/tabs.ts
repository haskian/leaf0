/**
 * Tabs and Tab: a row of daisyUI tabs over panels, one panel shown at a time.
 * Each <Tab> adds its button to the row of the <Tabs> around it. The buttons
 * follow the ARIA tabs pattern: arrow keys, Home and End move between them.
 */

import type { Layout } from "../types.ts";
import { booleanAttr, requiredText, withDefaults } from "./attrs.ts";

/** A key that moves the selection between tabs. */
type TabKey = "ArrowLeft" | "ArrowRight" | "Home" | "End";

/** The keys that move the selection, to test a key event. */
const tabKeys: ReadonlySet<string> = new Set<TabKey>([
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
]);

/** The number of the next Tabs group on the page, for unique element ids. */
let nextGroup = 0;

/** Give the tab a key moves to, from tab `index` of `count`; the arrows wrap around. */
function movedTab(index: number, key: TabKey, count: number): number {
  switch (key) {
    case "ArrowLeft":
      return (index - 1 + count) % count;
    case "ArrowRight":
      return (index + 1) % count;
    case "Home":
      return 0;
    default:
      return count - 1;
  }
}

/** Get the button row of a Tabs group; throws when `group` is not a Tabs group. */
function tabList(group: HTMLElement): HTMLElement {
  const list = group.querySelector<HTMLElement>(":scope > [role=tablist]");
  if (list === null) {
    throw new Error("Tab: must be inside Tabs");
  }
  return list;
}

/** Get the tab buttons of a Tabs group, in order. */
function buttonsOf(group: HTMLElement): HTMLButtonElement[] {
  return [...tabList(group).querySelectorAll<HTMLButtonElement>(":scope > button")];
}

/** Select tab `index`: show its panel and hide the others. */
function selectTab(group: HTMLElement, index: number): void {
  for (const [position, button] of buttonsOf(group).entries()) {
    const selected = position === index;
    button.setAttribute("aria-selected", String(selected));
    button.classList.toggle("tab-active", selected);
    button.tabIndex = selected ? 0 : -1;
    const panel = document.getElementById(button.getAttribute("aria-controls") ?? "");
    if (panel !== null) {
      panel.hidden = !selected;
    }
  }
}

/** The Tabs layout: its Tab blocks mount inside it. */
const tabs: Layout = {
  mount(attrs, parent) {
    const fullWidth = booleanAttr("Tabs", withDefaults("Tabs", attrs), "fullWidth");
    const list = document.createElement("div");
    list.role = "tablist";
    list.className = `tabs tabs-border leaf0-tab-list${fullWidth ? " leaf0-tab-list-full" : ""}`;
    list.addEventListener("keydown", (event) => {
      if (!tabKeys.has(event.key)) {
        return;
      }
      const buttons = buttonsOf(element);
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const target = movedTab(
        Math.max(current, 0),
        event.key as TabKey,
        buttons.length,
      );
      event.preventDefault();
      selectTab(element, target);
      buttons[target]?.focus();
    });
    const element = document.createElement("div");
    element.className = "leaf0-layout leaf0-tabs";
    element.setAttribute("data-layout", "Tabs");
    element.dataset["group"] = `leaf0-tabs-${nextGroup}`;
    nextGroup += 1;
    element.append(list);
    parent.append(element);
    return element;
  },
};

/**
 * The Tab layout: its blocks mount in its panel.
 *
 * Throws when the `label` attribute is missing or the parent is not Tabs.
 */
const tab: Layout = {
  mount(attrs, parent) {
    const label = requiredText("Tab", attrs, "label");
    const list = tabList(parent);
    const index = list.childElementCount;
    const id = `${parent.dataset["group"] ?? "leaf0-tabs"}-${index}`;
    const button = document.createElement("button");
    button.type = "button";
    button.role = "tab";
    button.className = "tab";
    button.id = `${id}-tab`;
    button.textContent = label;
    button.setAttribute("aria-controls", id);
    button.addEventListener("click", () => selectTab(parent, index));
    const panel = document.createElement("div");
    panel.role = "tabpanel";
    panel.id = id;
    panel.className = "leaf0-blocks";
    panel.setAttribute("aria-labelledby", button.id);
    panel.setAttribute("data-layout", "Tab");
    list.append(button);
    parent.append(panel);
    // The first tab starts selected.
    selectTab(parent, 0);
    return panel;
  },
};

export type { TabKey };
export { movedTab, tab, tabs };
