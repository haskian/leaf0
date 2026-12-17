/** Run the SQL and JS cells, and evaluate the attributes of components. */

import { inputParams } from "./inputs.ts";
import type {
  Attr,
  Block,
  Child,
  ComponentBlock,
  InputStates,
  Inputs,
  Row,
  Scope,
} from "./types.ts";

/** The attributes of a block, by name. */
type Attrs = Readonly<Record<string, Attr>>;

/** Run a SQL statement with its parameters and return the rows. */
type Query = (sql: string, inputs: Inputs) => Row[];

/** The result of one run of all cells. */
interface CellRun {
  /** The cell results by cell name, and the inputs. */
  readonly scope: Scope;
  /**
   * The error message of each failed cell block.
   *
   * A failed cell adds no name to the scope, so a later cell that uses it fails
   * too, with a ReferenceError.
   */
  readonly errors: ReadonlyMap<Block, string>;
}

/** The semicolons at the end of a JS source. */
const trailingSemicolons = /;+$/u;

/** Get the message of an error, or the text of a thrown value. */
function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

/**
 * Evaluate a JS expression with the scope names as variables.
 *
 * Throws when the source does not parse or fails at run time. A trailing ";"
 * is removed: authors write it by habit, and in an expression it is an error.
 */
function evaluate(source: string, scope: Scope): unknown {
  const body = source.trimEnd().replace(trailingSemicolons, "");
  const expression = new Function(...Object.keys(scope), `return (${body}\n);`);
  return expression(...Object.values(scope));
}

/** Run the cells in order with the inputs, and collect results and errors. */
function runCells(
  blocks: readonly Block[],
  inputs: InputStates,
  query: Query,
): CellRun {
  // `inputs` comes first, so JS cells and expression attributes can read
  // `inputs.region.value` and `inputs.period.start`.
  const scope: Record<string, unknown> = { inputs };
  const params = inputParams(inputs);
  const errors = new Map<Block, string>();
  for (const block of blocks) {
    try {
      if (block.kind === "sql") {
        scope[block.name] = query(block.sql, params);
      } else if (block.kind === "js") {
        scope[block.name] = evaluate(block.source, scope);
      }
    } catch (error) {
      errors.set(block, errorMessage(error));
    }
  }
  return { scope, errors };
}

/**
 * Evaluate the attributes of a component against the scope.
 *
 * Throws when an expression attribute fails.
 */
function evaluateAttrs(attrs: Attrs, scope: Scope): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(attrs).map(([name, attr]) => {
      if (attr.kind === "literal") {
        return [name, attr.value];
      }
      return [name, evaluate(attr.source, scope)];
    }),
  );
}

/** Evaluate the option tags of a component, like its attributes. */
function evaluateChildren(children: readonly ComponentBlock[], scope: Scope): Child[] {
  return children.map((child) => ({
    attrs: evaluateAttrs(child.attrs, scope),
    name: child.name,
  }));
}

export type { CellRun, Query };
export { errorMessage, evaluate, evaluateAttrs, evaluateChildren, runCells };
