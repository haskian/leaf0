/**
 * Show the report blocks in the page, and show them again on each input change.
 *
 * The database is behind a query function, so the dev pages can run the same
 * code on fake data.
 */

import { errorMessage, type Query } from "./cells.ts";
import { components, layouts } from "./components/index.ts";
import { type Content, type LayoutOpen, layoutAttrs, mountBlocks } from "./mount.ts";
import { type ReportRun, startSession } from "./session.ts";
import type { Block, Component, Layout } from "./types.ts";

/** A block and the page element that shows it. */
interface Slot {
  /** The block that the element shows. */
  readonly block: Block;
  /** The element that shows the block or its error. */
  readonly element: HTMLElement;
}

/** Make the card that shows an error, with its source line when known. */
function errorCard(message: string, line?: number): HTMLElement {
  const text = document.createElement("span");
  text.className = "font-mono text-sm whitespace-pre-wrap";
  text.textContent = message;
  if (line !== undefined) {
    text.textContent = `Line ${line}: ${message}`;
  }
  const card = document.createElement("div");
  card.className = "leaf0-error not-prose alert";
  card.role = "alert";
  card.append(text);
  return card;
}

/** The class of the empty slots that the build puts in text for inline components. */
const inlineClass = "leaf0-inline";

/**
 * The components by tag name.
 *
 * A Map keeps names such as "constructor" from matching Object.prototype.
 */
const registry: ReadonlyMap<string, Component> = new Map(Object.entries(components));
/** The layouts by tag name. */
const layoutRegistry: ReadonlyMap<string, Layout> = new Map(Object.entries(layouts));

/**
 * Build a layout and return the container for its blocks.
 *
 * A layout that fails shows its error card, and its blocks go in the parent.
 */
function openLayout(block: LayoutOpen, parent: HTMLElement): HTMLElement {
  try {
    const layout = layoutRegistry.get(block.name);
    if (layout === undefined) {
      throw new Error(`Unknown layout <${block.name}>`);
    }
    return layout.mount(layoutAttrs(block.attrs), parent);
  } catch (error) {
    parent.append(errorCard(errorMessage(error), block.line));
    return parent;
  }
}

/**
 * Find the empty slot in the text for an inline component.
 *
 * The markup block before the component holds the slot. When no slot is free,
 * a new one goes at the end of the parent.
 */
function inlineSlot(parent: HTMLElement): HTMLElement {
  const slot = parent.querySelector<HTMLElement>(
    `span.${inlineClass}:not([data-component])`,
  );
  if (slot !== null) {
    return slot;
  }
  const element = document.createElement("span");
  parent.append(element);
  return element;
}

/**
 * Put a content block into its parent, and return its slot if it has one.
 *
 * Markup is trusted HTML from the author, so it goes in as is. SQL and JS
 * cells get an empty slot that shows only their error card.
 */
function placeBlock(block: Content, parent: HTMLElement): Slot | undefined {
  if (block.kind === "markup") {
    parent.insertAdjacentHTML("beforeend", block.html);
    return;
  }
  if (block.kind === "component" && block.inline === true) {
    const element = inlineSlot(parent);
    element.className = `${inlineClass} leaf0-component not-prose`;
    element.setAttribute("data-component", block.name);
    return { block, element };
  }
  const element = document.createElement("div");
  element.className = "leaf0-cell contents";
  if (block.kind === "component") {
    element.className = "leaf0-component not-prose";
    element.setAttribute("data-component", block.name);
  }
  parent.append(element);
  return { block, element };
}

/** Put all blocks into the page and return the slots that render. */
function mountSlots(blocks: readonly Block[], root: HTMLElement): Slot[] {
  const slots: Slot[] = [];
  mountBlocks(blocks, root, {
    open: openLayout,
    place(block, parent) {
      const slot = placeBlock(block, parent);
      if (slot !== undefined) {
        slots.push(slot);
      }
    },
  });
  return slots;
}

/**
 * Show the error or the component of a slot for one run.
 *
 * Throws when the component is unknown or fails to render.
 */
function renderSlot({ block, element }: Slot, run: ReportRun): void {
  const error = run.cells.errors.get(block) ?? run.initErrors.get(block);
  if (error !== undefined) {
    element.replaceChildren(errorCard(error, block.line));
  } else if (block.kind === "component") {
    const component = registry.get(block.name);
    if (component === undefined) {
      throw new Error(`Unknown component <${block.name}>`);
    }
    component.render(element, run.context(block));
  } else {
    element.replaceChildren();
  }
}

/** Show the report in the root element and keep it current with the inputs. */
function startReport(root: HTMLElement, blocks: readonly Block[], query: Query): void {
  const slots = mountSlots(blocks, root);
  startSession(blocks, query, registry, (run) => {
    for (const slot of slots) {
      try {
        renderSlot(slot, run);
      } catch (error) {
        slot.element.replaceChildren(errorCard(errorMessage(error), slot.block.line));
      }
    }
  });
}

export { errorCard, startReport };
