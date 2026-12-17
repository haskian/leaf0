/**
 * LinkButton and BigLink: a link styled as a button, or as a card that spans
 * the column. Their text is the Markdown between the tags.
 */

import type { Layout } from "../types.ts";
import { requiredText } from "./attrs.ts";

/**
 * Make the link element of a component.
 *
 * Throws when the `url` attribute is missing.
 */
function link(
  component: string,
  attrs: Readonly<Record<string, string>>,
  className: string,
): HTMLAnchorElement {
  const element = document.createElement("a");
  element.href = requiredText(component, attrs, "url");
  element.className = `leaf0-layout not-prose ${className}`;
  element.setAttribute("data-layout", component);
  return element;
}

/** The LinkButton layout: its blocks mount inside the button. */
const linkButton: Layout = {
  mount(attrs, parent) {
    const element = link(
      "LinkButton",
      attrs,
      "leaf0-link-button btn btn-soft btn-primary",
    );
    parent.append(element);
    return element;
  },
};

/** The BigLink layout: its blocks mount beside an arrow in the card. */
const bigLink: Layout = {
  mount(attrs, parent) {
    const element = link("BigLink", attrs, "leaf0-big-link leaf0-card");
    const body = document.createElement("div");
    body.className = "leaf0-big-link-text";
    const arrow = document.createElement("span");
    arrow.className = "leaf0-big-link-arrow";
    arrow.ariaHidden = "true";
    arrow.textContent = "→";
    element.append(body, arrow);
    parent.append(element);
    return body;
  },
};

export { bigLink, linkButton };
