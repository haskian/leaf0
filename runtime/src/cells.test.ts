/** Tests of the cell runs and the attribute evaluation. */

import { describe, expect, test as it } from "bun:test";
import golden from "../../examples/sales/payload.json" with { type: "json" };
import {
  errorMessage,
  evaluate,
  evaluateAttrs,
  evaluateChildren,
  type Query,
  runCells,
} from "./cells.ts";
import type { Block, InputStates, Inputs, Payload, Row } from "./types.ts";

const payload = golden as Payload;
const northTotal = 2596.5;
const notDefined = /revenue is not defined/u;
const anyMessage = /./u;
const missingName = /totals/u;

// Rows the revenue cell of the golden payload returns for region North.
const northRows: readonly Row[] = [
  { month: "2026-01", total: 1265.5 },
  { month: "2026-02", total: 1331 },
];

const regionRows: readonly Row[] = [{ region: "North" }, { region: "South" }];

/**
 * Return the rows of the golden sales queries.
 *
 * Throws on SQL that does not read the sales table.
 */
function fakeQuery(sql: string, inputs: Inputs): Row[] {
  if (!sql.includes("FROM sales")) {
    throw new Error(`Unexpected SQL: ${sql}`);
  }
  if (sql.includes("DISTINCT region")) {
    return [...regionRows];
  }
  const { region } = inputs;
  if (region === "North") {
    return [...northRows];
  }
  return [];
}

/** Fail as a query with a wrong column name does. */
function failingQuery(): Row[] {
  throw new Error("no such column: regoin");
}

/** Make a JS cell block. */
function jsCell(name: string, source: string): Block {
  return { kind: "js", line: 1, name, source };
}

/**
 * Find a component block of the golden payload by its tag name.
 *
 * Throws when the payload has no such component.
 */
function componentNamed(name: string): Extract<Block, { kind: "component" }> {
  for (const block of payload.blocks) {
    if (block.kind === "component" && block.name === name) {
      return block;
    }
  }
  throw new Error(`No component ${name} in the golden payload`);
}

/** Get the name of a cell block, or the kind of another block. */
function cellName(block: Block): string {
  if (block.kind === "sql" || block.kind === "js") {
    return block.name;
  }
  return block.kind;
}

/** A cell run and the scope and errors it must give. */
interface RunCase {
  /** The name of the case. */
  readonly name: string;
  /** The blocks to run. */
  readonly blocks: readonly Block[];
  /** The input states of the run. */
  readonly inputs: InputStates;
  /** The query that the SQL cells use. */
  readonly query: Query;
  /** The scope that the run must give. */
  readonly scope: Readonly<Record<string, unknown>>;
  /** The error message of each failed cell name, in document order. */
  readonly errors: ReadonlyMap<string, string | RegExp>;
}

const runCases: readonly RunCase[] = [
  {
    name: "golden payload sums revenue for the chosen region",
    blocks: payload.blocks,
    inputs: { region: { label: "North", value: "North" } },
    query: fakeQuery,
    scope: { regions: regionRows, revenue: northRows, totals: [{ total: northTotal }] },
    errors: new Map(),
  },
  {
    name: "zero rows give a zero total",
    blocks: payload.blocks,
    inputs: { region: { label: "South", value: "South" } },
    query: fakeQuery,
    scope: { regions: regionRows, revenue: [], totals: [{ total: 0 }] },
    errors: new Map(),
  },
  {
    name: "failed sql cell fails the js cell that uses it",
    blocks: payload.blocks,
    inputs: { region: { label: "North", value: "North" } },
    query: failingQuery,
    scope: {},
    errors: new Map<string, string | RegExp>([
      ["regions", "no such column: regoin"],
      ["revenue", "no such column: regoin"],
      ["totals", notDefined],
    ]),
  },
  {
    name: "js errors stay in their cell",
    blocks: [
      jsCell("broken", "1 +"),
      jsCell("answer", "40 + 2"),
      jsCell("thrown", "(() => { throw 'plain'; })()"),
      jsCell("commented", "answer * 2 // trailing comment"),
    ],
    inputs: {},
    query: fakeQuery,
    scope: { answer: 42, commented: 84 },
    errors: new Map<string, string | RegExp>([
      ["broken", anyMessage],
      ["thrown", "plain"],
    ]),
  },
  {
    // The current and previous cells of examples/dashboard.
    name: "js cells read the input values and labels",
    blocks: [
      jsCell("kpis", "[{ year: 2025, revenue: 900 }, { year: 2026, revenue: 1000 }]"),
      jsCell("current", "kpis.find((row) => row.year === inputs.year.value) ?? {}"),
      jsCell(
        "previous",
        "kpis.find((row) => row.year === inputs.year.value - 1) ?? {}",
      ),
      jsCell("caption", "inputs.region.label + ' in ' + inputs.year.label"),
    ],
    inputs: {
      region: { label: "All regions", value: "%" },
      year: { label: "2026", value: 2026 },
    },
    query: failingQuery,
    scope: {
      caption: "All regions in 2026",
      current: { revenue: 1000, year: 2026 },
      kpis: [
        { revenue: 900, year: 2025 },
        { revenue: 1000, year: 2026 },
      ],
      previous: { revenue: 900, year: 2025 },
    },
    errors: new Map(),
  },
  {
    name: "no blocks give a scope with only the inputs",
    blocks: [],
    inputs: {},
    query: failingQuery,
    scope: {},
    errors: new Map(),
  },
];

describe("runCells", () => {
  it.each(runCases)("$name", ({ blocks, inputs, query, scope, errors }) => {
    const run = runCells(blocks, inputs, query);

    expect(run.scope).toEqual({ inputs, ...scope });
    expect([...run.errors.keys()].map(cellName)).toEqual([...errors.keys()]);
    for (const [block, message] of run.errors) {
      expect(message).toMatch(errors.get(cellName(block)) ?? "unexpected error");
    }
  });

  it("binds only the input values, never the labels", () => {
    const seen: Inputs[] = [];
    const inputs = { region: { label: "West side", value: "West" } };
    runCells(payload.blocks, inputs, (_sql, values) => {
      seen.push(values);
      return [];
    });

    expect(seen).toEqual([{ region: "West" }, { region: "West" }]);
  });
});

describe("attributes", () => {
  const lineChart = componentNamed("LineChart");
  const bigValue = componentNamed("BigValue");
  const dataTable = componentNamed("DataTable");
  const totals = [{ total: northTotal }];
  const scope = { revenue: northRows, totals };

  it("evaluateAttrs keeps literals and evaluates expressions", () => {
    expect(evaluateAttrs(lineChart.attrs, scope)).toEqual({
      data: northRows,
      x: "month",
      y: "total",
      yFmt: "eur",
    });
    expect(evaluateAttrs(bigValue.attrs, scope)).toEqual({
      data: totals,
      fmt: "eur",
      title: "Total revenue",
      value: "total",
    });
  });

  it("evaluateAttrs sees the inputs of the run scope", () => {
    const inputs = { region: { label: "North", value: "North" } };
    const { scope: runScope } = runCells([], inputs, failingQuery);
    expect(
      evaluateAttrs(
        { label: { kind: "expression", source: "inputs.region.label" } },
        runScope,
      ),
    ).toEqual({ label: "North" });
  });

  it("evaluateAttrs throws when an expression fails", () => {
    expect(() => evaluateAttrs(bigValue.attrs, {})).toThrow(missingName);
  });

  it.each([
    {
      children: dataTable.children,
      expected: [
        { attrs: { id: "month", title: "Month" }, name: "Column" },
        { attrs: { fmt: "eur", id: "total", title: "Revenue" }, name: "Column" },
      ],
      name: "literal children",
    },
    {
      children: [
        {
          attrs: {
            title: { kind: "expression", source: "'Total ' + totals.length" },
          },
          children: [],
          kind: "component",
          line: 2,
          name: "Column",
        },
      ] as const,
      expected: [{ attrs: { title: "Total 1" }, name: "Column" }],
      name: "expression children see the scope",
    },
    { children: [], expected: [], name: "no children" },
  ])("evaluateChildren: $name", ({ children, expected }) => {
    expect(evaluateChildren(children, scope)).toEqual([...expected]);
  });
});

describe("evaluate and errorMessage", () => {
  it.each([
    { name: "plain expression", source: "a + b" },
    { name: "trailing semicolon", source: "a + b;\n" },
    { name: "trailing line comment", source: "a + b // sum" },
  ])("evaluate sees scope names: $name", ({ source }) => {
    expect(evaluate(source, { a: 1, b: 2 })).toBe(3);
  });

  it.each([
    { name: "Error", error: new TypeError("bad type"), expected: "bad type" },
    { name: "string", error: "plain", expected: "plain" },
    { name: "number", error: 0, expected: "0" },
  ])("errorMessage of $name", ({ error, expected }) => {
    expect(errorMessage(error)).toBe(expected);
  });
});
