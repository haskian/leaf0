/** The card that frames charts and tables, with an optional title. */

/** Make the title heading of a card; it is hidden without a title. */
function cardTitle(title: string | undefined): HTMLElement {
  const heading = document.createElement("h3");
  heading.className = "leaf0-card-title";
  heading.textContent = title ?? "";
  heading.hidden = title === undefined;
  return heading;
}

/**
 * Make a card around `content`.
 *
 * `action`, such as a chart's "Clear selection" chip, sits in the header across
 * from the title.
 */
function card(
  title: string | undefined,
  content: HTMLElement,
  action?: HTMLElement,
): HTMLElement {
  const body = document.createElement("div");
  body.className = "card-body gap-4 p-5 sm:p-6";
  if (action === undefined) {
    body.append(cardTitle(title), content);
  } else {
    const header = document.createElement("div");
    header.className = "flex items-center justify-between gap-3";
    header.append(cardTitle(title), action);
    body.append(header, content);
  }
  const element = document.createElement("div");
  element.className = "card leaf0-card h-full";
  element.append(body);
  return element;
}

/** Replace the title of a card, made by this module, inside `element`. */
function setCardTitle(element: HTMLElement, title: string | undefined): void {
  const heading = element.querySelector<HTMLElement>(".leaf0-card-title");
  if (heading !== null) {
    heading.replaceWith(cardTitle(title));
  }
}

export { card, setCardTitle };
