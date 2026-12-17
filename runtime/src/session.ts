/**
 * Run a report in order, without the DOM.
 *
 * Cells run once with each input unset, and components init on that scope: a
 * Dropdown reads its options and sets its default. Then cells run again and the
 * page paints. Each later input change runs and paints again.
 */

import {
  type CellRun,
  errorMessage,
  evaluateAttrs,
  evaluateChildren,
  type Query,
  runCells,
} from "./cells.ts";
import schema from "./components/schema.json" with { type: "json" };
import { inputParams, sameInput, unsetRange, unsetValue } from "./inputs.ts";
import type {
  Block,
  Component,
  ComponentBlock,
  Context,
  InputState,
  InputStates,
  Scope,
} from "./types.ts";

/** The result of one run that the page paints. */
interface ReportRun {
  /** The cell results and the cell errors. */
  readonly cells: CellRun;
  /** The init error of each component. It stays on every run. */
  readonly initErrors: ReadonlyMap<Block, string>;
  /**
   * Make the context of a component for this run.
   *
   * Throws when an attribute expression fails.
   */
  readonly context: (block: ComponentBlock) => Context;
}

/**
 * The unset state of an input, by the schema type of the attribute that declares it.
 *
 * <Dropdown name=region> declares a value; <DateRange name=window> and
 * <AreaChart brush=period> declare a range.
 */
const unsetByType: ReadonlyMap<string, InputState> = new Map([
  ["input", unsetValue],
  ["rangeInput", unsetRange],
]);

/**
 * The attribute types of each component, from the component schema, the single source.
 */
const attrTypes: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map(
  Object.entries(
    schema.components as Readonly<
      Record<
        string,
        { readonly attrs: Readonly<Record<string, { readonly type: string }>> }
      >
    >,
  ).map(([name, spec]) => [
    name,
    new Map(Object.entries(spec.attrs).map(([attr, { type }]) => [attr, type])),
  ]),
);

/** Make the unset state of each input that a component declares with a literal name. */
function declaredInputs(blocks: readonly Block[]): InputStates {
  return Object.fromEntries(
    blocks.flatMap((block) => {
      if (block.kind !== "component") {
        return [];
      }
      const types = attrTypes.get(block.name);
      return Object.entries(block.attrs).flatMap(([attr, name]) => {
        const unset = unsetByType.get(types?.get(attr) ?? "");
        if (unset === undefined || name.kind !== "literal") {
          return [];
        }
        return [[name.value, unset]];
      });
    }),
  );
}

/**
 * Run the cells, init the components, and paint; then do it again on each input change.
 *
 * A component init that throws keeps its error; the other components still run.
 */
function startSession(
  blocks: readonly Block[],
  query: Query,
  registry: ReadonlyMap<string, Component>,
  paint: (run: ReportRun) => void,
): void {
  let inputs = declaredInputs(blocks);
  let ready = false;
  const initErrors = new Map<Block, string>();

  /** Make the context of a component block on a scope. */
  function context(block: ComponentBlock, scope: Scope): Context {
    const params = inputParams(inputs);
    return {
      attrs: evaluateAttrs(block.attrs, scope),
      children: evaluateChildren(block.children, scope),
      // Live, so a deferred call sees the inputs as they are by then.
      get inputs() {
        return inputs;
      },
      query: (sql, given = params) => query(sql, given),
      setInput,
    };
  }

  /** Run the cells with the current inputs and paint the result. */
  function run(): void {
    const cells = runCells(blocks, inputs, query);
    paint({ cells, context: (block) => context(block, cells.scope), initErrors });
  }

  /** Set an input, and run again when its state or label changes. */
  function setInput(name: string, state: InputState): void {
    // A new label alone reruns too: a DateRange preset of the same range renames it.
    if (sameInput(inputs[name], state) && inputs[name]?.label === state.label) {
      return;
    }
    inputs = { ...inputs, [name]: state };
    // During init the defaults only collect; the run after init uses them all.
    // biome-ignore lint/suspicious/noUnnecessaryConditions: set to true after init; Biome misses the closure.
    if (ready) {
      run();
    }
  }

  const unsetRun = runCells(blocks, inputs, query);
  for (const block of blocks) {
    if (block.kind === "component") {
      try {
        registry.get(block.name)?.init?.(context(block, unsetRun.scope));
      } catch (error) {
        initErrors.set(block, errorMessage(error));
      }
    }
  }
  ready = true;
  run();
}

export type { ReportRun };
export { declaredInputs, startSession };
