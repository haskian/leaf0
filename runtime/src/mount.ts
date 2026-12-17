/**
 * Put the report blocks into their containers, with layouts around them.
 *
 * Generic over the container, so tests need no DOM.
 */

import type { Attr, Block } from "./types.ts";

/** A block that opens a layout. */
type LayoutOpen = Extract<Block, { kind: "layout-open" }>;
/** A block that shows content: not a layout open or close. */
type Content = Exclude<Block, { kind: "layout-open" | "layout-close" }>;

/** The steps that build a layout and place a content block. */
interface MountSteps<Container> {
  /**
   * Build a layout and return the container for its blocks.
   *
   * A layout that fails returns `parent`, so its blocks still show.
   */
  readonly open: (block: LayoutOpen, parent: Container) => Container;
  /** Put a content block into its container. */
  readonly place: (block: Content, parent: Container) => void;
}

/**
 * Put the blocks in document order into a stack of containers.
 *
 * A layout open pushes the container of its layout; the matching close pops it.
 */
function mountBlocks<Container>(
  blocks: readonly Block[],
  root: Container,
  steps: MountSteps<Container>,
): void {
  // The root is never popped, so a stray close cannot empty the stack.
  const stack: Container[] = [];
  for (const block of blocks) {
    const parent = stack.at(-1) ?? root;
    if (block.kind === "layout-open") {
      stack.push(steps.open(block, parent));
    } else if (block.kind === "layout-close") {
      stack.pop();
    } else {
      steps.place(block, parent);
    }
  }
}

/**
 * Keep the literal attributes of a layout.
 *
 * Layouts mount before any cell runs, so they take literal attributes only.
 */
function layoutAttrs(attrs: Readonly<Record<string, Attr>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(attrs).flatMap(([name, attr]) => {
      if (attr.kind === "literal") {
        return [[name, attr.value]];
      }
      return [];
    }),
  );
}

export type { Content, LayoutOpen, MountSteps };
export { layoutAttrs, mountBlocks };
