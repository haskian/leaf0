/** Input states and the SQL parameters they bind. Pure, so tests need no browser. */

import type {
  InputState,
  InputStates,
  Inputs,
  InputValue,
  RangeInput,
  ValueInput,
} from "./types.ts";

/** The state of a value input before the user picks a value. */
const unsetValue: ValueInput = { label: "", value: null };
/** The state of a range input before the user picks a range. */
const unsetRange: RangeInput = { end: null, label: "", start: null, value: null };

/** Tell if an input state is a range. */
function isRange(state: InputState): state is RangeInput {
  return "start" in state;
}

/**
 * Convert a value to one that SQL can bind.
 *
 * A date binds as ISO text, as chart categories show it.
 */
function toInputValue(value: unknown): InputValue {
  if (value === null || typeof value === "string" || typeof value === "number") {
    return value;
  }
  if (value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  return String(value);
}

/**
 * Make the label of a range, such as "2026-03-02 – 2026-05-31".
 *
 * When both ends are the same, the label shows one end alone.
 */
function rangeLabel(start: InputValue, end: InputValue): string {
  if (start === null && end === null) {
    return "";
  }
  if (Object.is(start, end)) {
    return String(start);
  }
  return `${String(start ?? "")} – ${String(end ?? "")}`;
}

/** Make a range input state with its label. */
function rangeInput(start: InputValue, end: InputValue): RangeInput {
  return { end, label: rangeLabel(start, end), start, value: null };
}

/** Tell if a new input state is the same as the old one. */
function sameInput(left: InputState | undefined, right: InputState): boolean {
  if (left === undefined || isRange(left) !== isRange(right)) {
    return false;
  }
  if (isRange(left) && isRange(right)) {
    return Object.is(left.start, right.start) && Object.is(left.end, right.end);
  }
  return Object.is(left.value, right.value) && left.label === right.label;
}

/**
 * Make the SQL parameters of the input states.
 *
 * A value input binds `:name`; a range binds `:name_start` and `:name_end`.
 * Labels never bind.
 */
function inputParams(states: InputStates): Inputs {
  return Object.fromEntries(
    Object.entries(states).flatMap(([name, state]): [string, InputValue][] => {
      if (isRange(state)) {
        return [
          [`${name}_start`, state.start],
          [`${name}_end`, state.end],
        ];
      }
      return [[name, state.value]];
    }),
  );
}

export {
  inputParams,
  isRange,
  rangeInput,
  rangeLabel,
  sameInput,
  toInputValue,
  unsetRange,
  unsetValue,
};
