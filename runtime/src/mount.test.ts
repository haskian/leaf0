/** Tests of how the blocks go into their layout containers. */

import { describe, expect, test as it } from "bun:test";
import { layoutAttrs, mountBlocks } from "./mount.ts";
import type { Attr, Block } from "./types.ts";

/**
 * List where each content block goes, with the named layouts failing.
 *
 * Containers are paths, so a test can read where each block went.
 */
function placements(blocks: readonly Block[], failing: ReadonlySet<string>): string[] {
  const placed: string[] = [];
  mountBlocks(blocks, "root", {
    open(block, parent) {
      if (failing.has(block.name)) {
        return parent;
      }
      return `${parent}/${block.name}@${block.line}`;
    },
    place(block, parent) {
      placed.push(`${block.line} in ${parent}`);
    },
  });
  return placed;
}

const cols: Readonly<Record<string, Attr>> = { cols: { kind: "literal", value: "2" } };

/** Make a block that opens a layout. */
function open(line: number, name = "Grid"): Block {
  return { attrs: cols, kind: "layout-open", line, name };
}

/** Make a block that closes a layout. */
function close(line: number, name = "Grid"): Block {
  return { kind: "layout-close", line, name };
}

/** Make a markup block. */
function markup(line: number): Block {
  return { html: "<p>Text</p>", kind: "markup", line };
}

/** Make a BigValue component block. */
function bigValue(line: number): Block {
  return {
    attrs: {
      data: { kind: "expression", source: "kpis" },
      value: { kind: "literal", value: "revenue" },
    },
    children: [],
    kind: "component",
    line,
    name: "BigValue",
  };
}

const sql: Block = { kind: "sql", line: 3, name: "kpis", sql: "SELECT 1" };

describe("mountBlocks", () => {
  it.each([
    { blocks: [], expected: [], failing: [], name: "no blocks place nothing" },
    {
      blocks: [markup(1), sql, bigValue(5)],
      expected: ["1 in root", "3 in root", "5 in root"],
      failing: [],
      name: "without layouts every block goes to the root",
    },
    {
      blocks: [markup(1), open(2), bigValue(4), bigValue(6), close(8), bigValue(10)],
      expected: ["1 in root", "4 in root/Grid@2", "6 in root/Grid@2", "10 in root"],
      failing: [],
      name: "blocks between open and close go into the layout",
    },
    {
      blocks: [
        open(1),
        bigValue(2),
        open(3),
        bigValue(4),
        close(5),
        bigValue(6),
        close(7),
      ],
      expected: ["2 in root/Grid@1", "4 in root/Grid@1/Grid@3", "6 in root/Grid@1"],
      failing: [],
      name: "nested layouts stack",
    },
    {
      blocks: [open(1, "Columns"), bigValue(2), close(3, "Columns"), bigValue(4)],
      expected: ["2 in root", "4 in root"],
      failing: ["Columns"],
      name: "a failed layout leaves its blocks in the parent",
    },
    {
      blocks: [close(1), bigValue(2)],
      expected: ["2 in root"],
      failing: [],
      name: "a stray close keeps the root",
    },
    {
      blocks: [open(1), bigValue(2)],
      expected: ["2 in root/Grid@1"],
      failing: [],
      name: "an unclosed layout holds the rest",
    },
  ])("$name", ({ blocks, failing, expected }) => {
    expect(placements(blocks, new Set(failing))).toEqual([...expected]);
  });
});

describe("layoutAttrs", () => {
  it("keeps literals and drops expressions", () => {
    expect(
      layoutAttrs({
        cols: { kind: "literal", value: "3" },
        gap: { kind: "expression", source: "inputs.gap" },
      }),
    ).toEqual({ cols: "3" });
  });
});
