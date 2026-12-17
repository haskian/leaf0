/**
 * The caption and label around a filter control, such as a Dropdown or a DateRange.
 *
 * The style sheet sizes the caption, smaller inside a FilterBar.
 */

/** Make the caption of a control; `description` shows as help text on hover. */
function fieldCaption(title: string | undefined, description?: string): HTMLElement {
  const caption = document.createElement("span");
  caption.className = "leaf0-caption";
  caption.textContent = title ?? "";
  caption.hidden = title === undefined;
  if (description !== undefined) {
    caption.title = description;
    caption.insertAdjacentHTML("beforeend", ' <span aria-hidden="true">ⓘ</span>');
  }
  return caption;
}

/**
 * Put the caption above the control in `element`, then any `extra` nodes.
 *
 * A change reruns the report and replaces the control, so the new control takes
 * keyboard focus when the old one had it.
 */
function mountField(
  element: HTMLElement,
  caption: HTMLElement,
  control: HTMLElement,
  ...extra: readonly Node[]
): void {
  const label = document.createElement("label");
  label.className = "flex flex-col gap-1.5";
  label.append(caption, control);
  const hadFocus = element.contains(document.activeElement);
  element.replaceChildren(label, ...extra);
  if (hadFocus) {
    control.focus();
  }
}

export { fieldCaption, mountField };
