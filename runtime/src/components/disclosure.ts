/**
 * Accordion, AccordionItem and Details: native <details> elements, so they open
 * and close without script. Accordion items take daisyUI's collapse look; in a
 * `single` accordion they share a name, so opening one closes the others.
 */

import type { Layout } from "../types.ts";
import { booleanAttr, requiredText, textAttr, withDefaults } from "./attrs.ts";

/** The number of the next single Accordion on the page, for unique group names. */
let nextGroup = 0;

/** Add a <details> with its summary to `parent`, and return it with its body. */
function disclosure(
  parent: HTMLElement,
  title: string,
  classes: {
    /** The class names of the <details> element. */
    readonly details: string;
    /** The class names of the summary line. */
    readonly summary: string;
    /** The class names of the body that the blocks mount into. */
    readonly body: string;
  },
): {
  /** The new <details> element. */
  readonly details: HTMLDetailsElement;
  /** The body that the blocks mount into. */
  readonly body: HTMLElement;
} {
  const details = document.createElement("details");
  details.className = classes.details;
  const summary = document.createElement("summary");
  summary.className = classes.summary;
  summary.textContent = title;
  const body = document.createElement("div");
  body.className = classes.body;
  details.append(summary, body);
  parent.append(details);
  return { body, details };
}

/** The Accordion layout: its AccordionItem blocks mount inside it. */
const accordion: Layout = {
  mount(attrs, parent) {
    const single = booleanAttr("Accordion", withDefaults("Accordion", attrs), "single");
    const element = document.createElement("div");
    element.className = "leaf0-layout leaf0-accordion";
    element.setAttribute("data-layout", "Accordion");
    if (single) {
      element.dataset["group"] = `leaf0-accordion-${nextGroup}`;
      nextGroup += 1;
    }
    parent.append(element);
    return element;
  },
};

/**
 * The AccordionItem layout: its blocks mount in its body.
 *
 * Throws when the `title` attribute is missing.
 */
const accordionItem: Layout = {
  mount(attrs, parent) {
    const { body, details } = disclosure(
      parent,
      requiredText("AccordionItem", attrs, "title"),
      {
        body: "collapse-content leaf0-blocks",
        details: "collapse collapse-arrow leaf0-accordion-item",
        summary: "collapse-title leaf0-disclosure-title",
      },
    );
    details.setAttribute("data-layout", "AccordionItem");
    const group = parent.dataset["group"];
    if (group !== undefined) {
      details.name = group;
    }
    return body;
  },
};

/** The Details layout: its blocks mount in its body. */
const detailsLayout: Layout = {
  mount(attrs, parent) {
    const given = withDefaults("Details", attrs);
    const { body, details } = disclosure(parent, textAttr(given, "title") ?? "", {
      body: "leaf0-blocks leaf0-details-body",
      details: "leaf0-layout leaf0-details",
      summary: "leaf0-details-title",
    });
    details.setAttribute("data-layout", "Details");
    details.open = booleanAttr("Details", given, "open");
    return body;
  },
};

export { accordion, accordionItem, detailsLayout };
