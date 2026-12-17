/**
 * A floating table of contents, made from the h2 and h3 headings of the report.
 *
 * A thin rail of bars at the right edge opens into a list of titles on hover or focus.
 */

/** A heading of the report, as the table of contents reads it. */
export interface Heading {
  /** The heading level: 2 or 3. */
  readonly level: number;
  /** The heading text. */
  readonly text: string;
  /** An id that the author gave the heading. It stays as is. */
  readonly id?: string;
}

/** An entry of the table of contents. */
export interface TocEntry {
  /** The unique id of the heading on the page. */
  readonly id: string;
  /** The heading level: 2 or 3. */
  readonly level: number;
  /** The title that the entry shows. */
  readonly text: string;
}

const nonWordRun = /[^\p{L}\p{N}]+/gu;
const edgeDashes = /^-+|-+$/gu;
const fallbackSlug = "section";

/**
 * Make an id from a heading text, or "section" when the text has no letters or digits.
 */
export function slug(text: string): string {
  const base = text.toLowerCase().replace(nonWordRun, "-").replace(edgeDashes, "");
  return base === "" ? fallbackSlug : base;
}

/**
 * Make the entries of the headings, each with an id unique on the page.
 *
 * A repeated title gets "-2", "-3", and so on at the end of its id.
 */
export function tocEntries(
  headings: readonly Heading[],
  taken: ReadonlySet<string> = new Set(),
): TocEntry[] {
  const used = new Set(taken);
  return headings.map(({ level, text, id }) => {
    let candidate = id ?? slug(text);
    for (let suffix = 2; id === undefined && used.has(candidate); suffix += 1) {
      candidate = `${slug(text)}-${suffix}`;
    }
    used.add(candidate);
    return { id: candidate, level, text };
  });
}

/** Make the list item that links to an entry. */
function link(entry: TocEntry): HTMLLIElement {
  const bar = document.createElement("span");
  bar.className = "leaf0-toc-bar";
  const text = document.createElement("span");
  text.className = "leaf0-toc-text";
  text.textContent = entry.text;
  const anchor = document.createElement("a");
  anchor.href = `#${encodeURIComponent(entry.id)}`;
  anchor.append(bar, text);
  const item = document.createElement("li");
  item.dataset["level"] = String(entry.level);
  item.append(anchor);
  return item;
}

/**
 * Mark the entry of the current section while the page scrolls.
 *
 * The current section is the last heading above the upper third of the window.
 */
function followScroll(nav: HTMLElement, targets: readonly HTMLElement[]): void {
  const anchors = [...nav.querySelectorAll("a")];
  /** Mark the entry of the current section. */
  function update(): void {
    const line = window.innerHeight / 3;
    let current = 0;
    for (const [index, target] of targets.entries()) {
      if (target.getBoundingClientRect().top <= line) {
        current = index;
      }
    }
    for (const [index, anchor] of anchors.entries()) {
      if (index === current) {
        anchor.setAttribute("aria-current", "location");
      } else {
        anchor.removeAttribute("aria-current");
      }
    }
  }
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update, { passive: true });
  update();
}

/** Add the table of contents to the page, if the report has headings. */
export function mountToc(root: HTMLElement): void {
  // Only the report's own headings: component cards render their titles as
  // headings too, and those are not sections.
  const targets = [...root.querySelectorAll<HTMLElement>("h2, h3")].filter(
    (heading) =>
      heading.closest(".leaf0-component") === null && heading.textContent.trim() !== "",
  );
  if (targets.length === 0) {
    return;
  }
  const taken = new Set([...document.querySelectorAll("[id]")].map(({ id }) => id));
  const entries = tocEntries(
    targets.map((heading) => ({
      level: heading.tagName === "H2" ? 2 : 3,
      text: heading.textContent.trim(),
      ...(heading.id === "" ? {} : { id: heading.id }),
    })),
    taken,
  );
  for (const [index, entry] of entries.entries()) {
    const target = targets[index];
    if (target !== undefined) {
      target.id = entry.id;
    }
  }
  const list = document.createElement("ol");
  list.append(...entries.map(link));
  const nav = document.createElement("nav");
  nav.className = "leaf0-toc";
  nav.ariaLabel = "Contents";
  nav.append(list);
  document.body.append(nav);
  followScroll(nav, targets);
}
