/** Alert: a message in a tinted box, its colour from Evidence's status names. */

import type { Layout } from "../types.ts";
import { enumAttr } from "./attrs.ts";
import schema from "./schema.json" with { type: "json" };

/** An Evidence status name. */
type Status = "info" | "positive" | "warning" | "negative";

/** The status names that the schema allows. */
const statuses = schema.components.Alert.attrs.status.values as readonly Status[];

/**
 * The daisyUI class of each status.
 *
 * The names are literal, so Tailwind finds them when it scans this file.
 * Evidence says positive and negative; daisyUI says success and error.
 */
const statusClasses: Readonly<Record<Status, string>> = {
  info: "alert-info",
  negative: "alert-error",
  positive: "alert-success",
  warning: "alert-warning",
};

/**
 * Give the class names of an alert box.
 *
 * Without a status the alert stays neutral. An unknown status throws.
 */
function alertClasses(attrs: Readonly<Record<string, string>>): string {
  const status = enumAttr("Alert", attrs, "status", statuses);
  const tone =
    status === undefined
      ? " leaf0-alert-plain"
      : ` alert-soft ${statusClasses[status]}`;
  return `leaf0-layout leaf0-alert alert${tone}`;
}

/** The Alert layout: its blocks mount inside the box. */
const alert: Layout = {
  mount(attrs, parent) {
    const element = document.createElement("div");
    element.className = alertClasses(attrs);
    element.role = "alert";
    element.setAttribute("data-layout", "Alert");
    const body = document.createElement("div");
    body.className = "leaf0-blocks";
    element.append(body);
    parent.append(element);
    return body;
  },
};

export { alert, alertClasses };
