/**
 * The contract between the Python build and the browser runtime.
 *
 * The Python build holds the matching domain types. The payload of the sales
 * example pins the shape.
 */

import type { SqlValue } from "sql.js";

/**
 * An attribute of a tag: a literal text, or a JS expression that the runtime evaluates.
 */
export type Attr =
  | {
      /** The attribute is literal text. */
      readonly kind: "literal";
      /** The text of the attribute. */
      readonly value: string;
    }
  | {
      /** The attribute is a JS expression. */
      readonly kind: "expression";
      /** The JS source of the expression. */
      readonly source: string;
    };

/** A component tag, such as <BarChart>. */
export interface ComponentBlock {
  /** The block is a component. */
  readonly kind: "component";
  /** The source line of the tag. */
  readonly line: number;
  /** The tag name of the component. */
  readonly name: string;
  /** The attributes of the tag, by name. */
  readonly attrs: Readonly<Record<string, Attr>>;
  /** The option tags inside the component, such as <Column> inside <DataTable>. */
  readonly children: readonly ComponentBlock[];
  /**
   * Tell if the component is inside a line of text, such as <Value>.
   *
   * An inline component renders in the next empty slot of the markup before it.
   */
  readonly inline?: boolean;
}

/**
 * A part of the report, in document order.
 *
 * Blocks between a layout open and its layout close render inside the layout.
 */
export type Block =
  | {
      /** The block is HTML markup. */
      readonly kind: "markup";
      /** The source line of the block. */
      readonly line: number;
      /** The HTML from the build. The author trusts it. */
      readonly html: string;
    }
  | {
      /** The block is a SQL cell. */
      readonly kind: "sql";
      /** The source line of the block. */
      readonly line: number;
      /** The name of the cell result. */
      readonly name: string;
      /** The SQL statement. */
      readonly sql: string;
    }
  | {
      /** The block is a JS cell. */
      readonly kind: "js";
      /** The source line of the block. */
      readonly line: number;
      /** The name of the cell result. */
      readonly name: string;
      /** The JS expression. */
      readonly source: string;
    }
  | ComponentBlock
  | {
      /** The block opens a layout. */
      readonly kind: "layout-open";
      /** The source line of the block. */
      readonly line: number;
      /** The tag name of the layout. */
      readonly name: string;
      /** The attributes of the tag, by name. */
      readonly attrs: Readonly<Record<string, Attr>>;
    }
  | {
      /** The block closes a layout. */
      readonly kind: "layout-close";
      /** The source line of the block. */
      readonly line: number;
      /** The tag name of the layout. */
      readonly name: string;
    };

/**
 * The JSON payload of the page.
 *
 * The database and the sql.js WASM travel apart, as base64 gzip in their own
 * script tags, so the payload stays small and easy to read.
 */
export interface Payload {
  /** The page and window title. */
  readonly title: string;
  /** Show a floating table of contents of the h2 and h3 headings. */
  readonly toc: boolean;
  /** The report blocks in document order. */
  readonly blocks: readonly Block[];
}

/** A result row: the column values by column name. */
export type Row = Readonly<Record<string, SqlValue>>;
/** The value of an input that SQL binds. */
export type InputValue = string | number | null;
/** The SQL parameters by name, without the colon: `:region` binds `region`. */
export type Inputs = Readonly<Record<string, InputValue>>;
/** The cell results by cell name: a SQL cell holds rows, a JS cell holds any value. */
export type Scope = Readonly<Record<string, unknown>>;

/**
 * The state of an input, as JS cells and expression attributes see it.
 *
 * The shape is as in Evidence: `inputs.region.value` and `inputs.region.label`.
 * SQL binds `:region` to the value.
 */
export interface ValueInput {
  /** The value that SQL binds. */
  readonly value: InputValue;
  /** The text that the user sees for the value. */
  readonly label: string;
}

/**
 * The state of a range input, such as the x range brushed on a chart.
 *
 * The names are as in the Evidence DateRange: `inputs.period.start` and
 * `inputs.period.end`. SQL binds `:period_start` and `:period_end`, not `:period`.
 */
export interface RangeInput extends ValueInput {
  /** Always null: a range has no single value. */
  readonly value: null;
  /** The first end of the range. */
  readonly start: InputValue;
  /** The last end of the range. */
  readonly end: InputValue;
}

/** The state of a value input or a range input. */
export type InputState = ValueInput | RangeInput;
/** The input states by input name. */
export type InputStates = Readonly<Record<string, InputState>>;

/** An option tag inside a component, such as <Column> inside <DataTable>. */
export interface Child {
  /** The tag name of the option. */
  readonly name: string;
  /** The attributes, evaluated as the attributes of the parent. */
  readonly attrs: Readonly<Record<string, unknown>>;
}

/** What a component gets on each init and render. */
export interface Context {
  /**
   * The attributes: literals as text, expressions evaluated on the scope.
   *
   * During init, cells have run once with each input unset (NULL), so a Dropdown
   * can read its options from `data={query}`.
   */
  readonly attrs: Readonly<Record<string, unknown>>;
  /** The option tags inside the component. */
  readonly children: readonly Child[];
  /** The current inputs, read when used: a deferred call sees later changes. */
  readonly inputs: InputStates;
  /** Run SQL with the parameters of the current inputs, or with `params` when given. */
  readonly query: (sql: string, params?: Inputs) => Row[];
  /**
   * Set an input, and run each cell and component again if the state changes.
   *
   * A render must defer the call, because the page is still painting.
   */
  readonly setInput: (name: string, state: InputState) => void;
}

/** A component tag that shows content, such as <BarChart>. */
export interface Component {
  /** Run once before the first paint. Inputs set their default value here. */
  readonly init?: (context: Context) => void;
  /**
   * Show the component in `element` after each cell run. It replaces the old content.
   */
  readonly render: (element: HTMLElement, context: Context) => void;
}

/** A layout tag that holds other blocks, such as <Grid> or <Tabs>. */
export interface Layout {
  /**
   * Build the layout in `parent` and return the container for its blocks.
   *
   * The container can be a part of the layout, such as the panel of a <Tab>.
   * It runs once, before any cell, so the attributes are literals only.
   */
  readonly mount: (
    attrs: Readonly<Record<string, string>>,
    parent: HTMLElement,
  ) => HTMLElement;
}
