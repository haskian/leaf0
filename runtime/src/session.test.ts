/** Tests of the run order of a report session. */

import { describe, expect, test as it } from "bun:test";
import { rangeInput } from "./inputs.ts";
import { declaredInputs, type ReportRun, startSession } from "./session.ts";
import type {
  Attr,
  Block,
  Component,
  ComponentBlock,
  Context,
  InputState,
  Inputs,
  Row,
} from "./types.ts";

/** Make a literal attribute. */
function literal(value: string): Attr {
  return { kind: "literal", value };
}

/** Make an expression attribute. */
function expression(source: string): Attr {
  return { kind: "expression", source };
}

const regionsCell: Block = {
  kind: "sql",
  line: 1,
  name: "regions",
  sql: "SELECT DISTINCT region FROM regions",
};

const revenueCell: Block = {
  kind: "sql",
  line: 2,
  name: "revenue",
  sql: "SELECT region FROM sales WHERE region = :region",
};

const captionCell: Block = {
  kind: "js",
  line: 3,
  name: "caption",
  source: "inputs.region.label + ': ' + revenue.length + ' rows'",
};

const pickerBlock: ComponentBlock = {
  attrs: { data: expression("regions"), name: literal("region") },
  children: [
    {
      attrs: { value: literal("%"), valueLabel: expression("'All ' + regions.length") },
      children: [],
      kind: "component",
      line: 5,
      name: "DropdownOption",
    },
  ],
  kind: "component",
  line: 4,
  name: "Dropdown",
};

const labelBlock: ComponentBlock = {
  attrs: { text: expression("caption") },
  children: [],
  kind: "component",
  line: 6,
  name: "Label",
};

const blocks: readonly Block[] = [
  regionsCell,
  pickerBlock,
  revenueCell,
  captionCell,
  labelBlock,
];

/** What a started session records. */
interface Session {
  /** The queries, inits and paints, in time order. */
  readonly events: string[];
  /** The Label context of each paint. */
  readonly contexts: Context[];
}

const regionRows: readonly Row[] = [{ region: "North" }, { region: "South" }];

/**
 * Make a query that records each call and returns rows for the region.
 *
 * The last word of the SQL names the table, enough to tell the cells apart.
 */
function fakeQuery(events: string[]): (sql: string, inputs: Inputs) => Row[] {
  return (sql, inputs) => {
    const region = inputs["region"] ?? null;
    events.push(`query ${sql.split(" ").at(-1)} region=${String(region)}`);
    if (sql.includes("DISTINCT")) {
      return [...regionRows];
    }
    if (region === null) {
      return [];
    }
    return [{ region }];
  };
}

/**
 * Make a fake picker that sets its first data row as the default, as Dropdown does.
 *
 * With `initFails`, its init throws.
 */
function picker(events: string[], initFails: boolean): Component {
  return {
    init(context) {
      if (initFails) {
        throw new Error("no options");
      }
      const rows = context.attrs["data"] as Row[];
      const [child] = context.children;
      events.push(`init options=${rows.map((row) => row["region"]).join(",")}`);
      events.push(`init child=${child?.name} ${String(child?.attrs["valueLabel"])}`);
      const first = String(rows[0]?.["region"]);
      context.setInput("region", { label: `${first} region`, value: first });
    },
    render: () => undefined,
  };
}

/** Start a session on the test blocks and record what it does. */
function start(initFails = false): Session {
  const events: string[] = [];
  const contexts: Context[] = [];
  const registry = new Map<string, Component>([
    ["Label", { render: () => undefined }],
    ["Dropdown", picker(events, initFails)],
  ]);
  /** Record the Label context and the picker init error of a paint. */
  function paint(run: ReportRun): void {
    const context = run.context(labelBlock);
    contexts.push(context);
    const error = run.initErrors.get(pickerBlock) ?? "none";
    events.push(`paint ${String(context.attrs["text"])} initError=${error}`);
  }
  startSession(blocks, fakeQuery(events), registry, paint);
  return { contexts, events };
}

/** An input change and the events that it must cause. */
interface SetInputCase {
  /** The name of the case. */
  readonly name: string;
  /** The new state of the region input. */
  readonly state: InputState;
  /** The events after the change. */
  readonly expected: readonly string[];
}

const setInputCases: readonly SetInputCase[] = [
  {
    expected: [],
    name: "same value and label: no rerun",
    state: { label: "North region", value: "North" },
  },
  {
    expected: [
      "query regions region=North",
      "query :region region=North",
      "paint North side: 1 rows initError=none",
    ],
    name: "same value, new label: rerun",
    state: { label: "North side", value: "North" },
  },
  {
    expected: [
      "query regions region=South",
      "query :region region=South",
      "paint South: 1 rows initError=none",
    ],
    name: "new value: rerun",
    state: { label: "South", value: "South" },
  },
  {
    expected: [
      "query regions region=null",
      "query :region region=null",
      "paint : 0 rows initError=none",
    ],
    name: "unset: rerun with NULL",
    state: { label: "", value: null },
  },
];

describe("startSession", () => {
  it("runs cells unset, then init, then once with the defaults", () => {
    expect(start().events).toEqual([
      "query regions region=null",
      "query :region region=null",
      "init options=North,South",
      "init child=DropdownOption All 2",
      "query regions region=North",
      "query :region region=North",
      "paint North region: 1 rows initError=none",
    ]);
  });

  it.each(setInputCases)("setInput after init: $name", ({ state, expected }) => {
    const { contexts, events } = start();
    events.length = 0;

    contexts[0]?.setInput("region", state);

    expect(events).toEqual([...expected]);
  });

  it("keeps a failed init on every run, with inputs left unset", () => {
    const { contexts, events } = start(true);
    contexts[0]?.setInput("region", { label: "South", value: "South" });

    expect(events.filter((event) => event.startsWith("paint"))).toEqual([
      "paint : 0 rows initError=no options",
      "paint South: 1 rows initError=no options",
    ]);
  });

  it("gives components the input values and a query bound to them", () => {
    const { contexts, events } = start();
    const [context] = contexts;
    events.length = 0;

    expect(context?.inputs).toEqual({
      region: { label: "North region", value: "North" },
    });
    expect(context?.query("SELECT region FROM sales")).toEqual([{ region: "North" }]);
    expect(context?.query("SELECT region FROM sales", { region: "West" })).toEqual([
      { region: "West" },
    ]);
    expect(events).toEqual(["query sales region=North", "query sales region=West"]);
  });
});

const brushBlock: ComponentBlock = {
  attrs: { brush: literal("period"), data: expression("orders") },
  children: [],
  kind: "component",
  line: 7,
  name: "AreaChart",
};

const declaredCases: readonly {
  readonly name: string;
  readonly blocks: readonly Block[];
  readonly expected: Readonly<Record<string, InputState>>;
}[] = [
  { blocks: [], expected: {}, name: "no blocks" },
  {
    blocks,
    expected: { region: { label: "", value: null } },
    name: "a literal name declares an unset value",
  },
  {
    blocks: [brushBlock],
    expected: { period: { end: null, label: "", start: null, value: null } },
    name: "a literal brush declares an unset range",
  },
  {
    blocks: [{ ...brushBlock, attrs: { name: literal("window") }, name: "DateRange" }],
    expected: { window: { end: null, label: "", start: null, value: null } },
    name: "a DateRange name declares an unset range",
  },
  {
    blocks: [{ ...pickerBlock, name: "Unknown" }],
    expected: {},
    name: "a component outside the schema declares nothing",
  },
  {
    blocks: [{ ...pickerBlock, attrs: { name: expression("'region'") } }, regionsCell],
    expected: {},
    name: "an expression name and a cell are no inputs",
  },
];

describe("declaredInputs", () => {
  it.each(declaredCases)("$name", ({ blocks: given, expected }) => {
    expect(declaredInputs(given)).toEqual(expected);
  });
});

describe("startSession with a range input", () => {
  it("binds :name_start and :name_end, and reruns only on a new range", () => {
    const seen: Inputs[] = [];
    const contexts: Context[] = [];
    const sql = "SELECT * FROM orders WHERE day BETWEEN :period_start AND :period_end";
    const cell: Block = { kind: "sql", line: 1, name: "orders", sql };
    startSession(
      [cell, brushBlock],
      (_sql, params) => {
        seen.push(params);
        return [];
      },
      new Map<string, Component>([
        [
          "AreaChart",
          {
            init: (context) =>
              context.setInput("period", rangeInput("2026-01-01", "2026-01-31")),
            render: () => undefined,
          },
        ],
      ]),
      (run) => contexts.push(run.context(brushBlock)),
    );
    contexts[0]?.setInput("period", rangeInput("2026-01-01", "2026-01-31"));
    contexts[0]?.setInput("period", rangeInput("2026-01-05", "2026-01-09"));

    expect(seen).toEqual([
      { period_end: null, period_start: null },
      { period_end: "2026-01-31", period_start: "2026-01-01" },
      { period_end: "2026-01-09", period_start: "2026-01-05" },
    ]);
    expect(contexts.length).toBe(2);
  });
});
