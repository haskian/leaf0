/** Tests that the golden payload agrees with the runtime types. */

import { expect, test as it } from "bun:test";
import payload from "../../examples/sales/payload.json" with { type: "json" };

const blockKinds = new Set(["markup", "sql", "js", "component"]);

it("golden payload blocks have known kinds in source order", () => {
  expect(payload.blocks.every((block) => blockKinds.has(block.kind))).toBe(true);
  const lines = payload.blocks.map((block) => block.line);
  expect(lines).toEqual(lines.toSorted((a, b) => a - b));
});
