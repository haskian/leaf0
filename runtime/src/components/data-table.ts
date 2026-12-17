/**
 * DataTable: a table of rows in a card, with an optional search box, sortable
 * columns and pages.
 */

import { fmt } from "../fmt.ts";
import type { Child, Component, Row } from "../types.ts";
import {
  type Attrs,
  booleanAttr,
  numberAttr,
  rowsAttr,
  textAttr,
  withDefaults,
} from "./attrs.ts";
import { card } from "./card.ts";
import {
  type Align,
  nextSort,
  type Page,
  pageCount,
  pageRows,
  type SortOrder,
  searchRows,
  sortRows,
  type TableColumn,
  tableColumns,
} from "./table-model.ts";

/** The component name that error messages show. */
const component = "DataTable";
const emptyMessage = "No records";
const noMatches = "No matches";

/** The DataTable attributes, checked and with their defaults. */
interface TableView {
  /** All the rows of the data. */
  readonly rows: readonly Row[];
  /** The columns to show, in order. */
  readonly columns: readonly TableColumn[];
  /** The number of rows on a page; at least 1. */
  readonly pageSize: number;
  /** Show a search box above the table. */
  readonly search: boolean;
}

/**
 * The search, sort and page that the reader set.
 *
 * It stays after the re-render that follows each cell run. Clicks and typing change it.
 */
interface ViewState {
  /** The sort that the reader set; none at the start. */
  sort: SortOrder | undefined;
  /** The text in the search box. */
  search: string;
  /** The index of the page that shows. */
  page: number;
}

/** The view state of each table element. */
const viewStates = new WeakMap<HTMLElement, ViewState>();

/** The CSS class of each text alignment. */
const alignClasses: Readonly<Record<Align, string>> = {
  center: "text-center",
  left: "text-left",
  right: "text-right",
};

/** The ARIA sort value of each sort direction. */
const ariaSorts: Readonly<Record<SortOrder["direction"], "ascending" | "descending">> =
  {
    asc: "ascending",
    desc: "descending",
  };

/**
 * Read the DataTable attributes.
 *
 * Throws when an attribute has a wrong value or a <Column> is wrong.
 */
function tableView(given: Attrs, children: readonly Child[]): TableView {
  const attrs = withDefaults(component, given);
  const rows = rowsAttr(component, attrs, "data");
  return {
    columns: tableColumns(rows, children),
    pageSize: Math.max(1, Math.floor(numberAttr(component, attrs, "rows") ?? 1)),
    rows,
    search: booleanAttr(component, attrs, "search"),
  };
}

/**
 * Mark an element with a key, so that it gets keyboard focus back after a repaint.
 *
 * Changes the element and returns it.
 */
function withFocusKey<Element extends HTMLElement>(
  element: Element,
  key: string,
): Element {
  element.dataset["focusKey"] = key;
  return element;
}

/** Get the focus key of the element inside `element` that has keyboard focus. */
function activeFocusKey(element: HTMLElement): string | undefined {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement && element.contains(active))) {
    return;
  }
  return active.dataset["focusKey"];
}

/** Give keyboard focus to the element inside `element` that has the key. */
function restoreFocus(element: HTMLElement, key: string | undefined): void {
  if (key !== undefined) {
    element
      .querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(key)}"]`)
      ?.focus();
  }
}

/** Make a header cell with a button that sorts by its column. */
function headerCell(
  column: TableColumn,
  sort: SortOrder | undefined,
  onSort: (column: string) => void,
): HTMLTableCellElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "cursor-pointer whitespace-nowrap";
  button.textContent = column.title;
  button.addEventListener("click", () => onSort(column.id));
  const cell = document.createElement("th");
  cell.scope = "col";
  cell.className = alignClasses[column.align];
  cell.ariaSort = "none";
  if (sort?.column === column.id) {
    cell.ariaSort = ariaSorts[sort.direction];
  }
  cell.append(withFocusKey(button, `sort:${column.id}`));
  return cell;
}

/**
 * Make the table row of a data row; the cell text goes in as text only, never as HTML.
 */
function bodyRow(columns: readonly TableColumn[], row: Row): HTMLTableRowElement {
  const element = document.createElement("tr");
  for (const column of columns) {
    const cell = document.createElement("td");
    cell.className = alignClasses[column.align];
    cell.textContent = fmt(row[column.id], column.fmt);
    element.append(cell);
  }
  return element;
}

/** Make a row that shows a message across all columns. */
function messageRow(columnCount: number, message: string): HTMLTableRowElement {
  const cell = document.createElement("td");
  cell.colSpan = Math.max(columnCount, 1);
  cell.className = "text-center text-base-content/60";
  cell.textContent = message;
  const element = document.createElement("tr");
  element.append(cell);
  return element;
}

/** Make a button that moves to another page. */
function pagerButton(text: string, label: string, onClick: () => void): HTMLElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-ghost btn-sm btn-square text-base";
  button.ariaLabel = label;
  button.textContent = text;
  button.addEventListener("click", onClick);
  return withFocusKey(button, `page:${label}`);
}

/** Make the page controls; they are hidden when there is only one page. */
function pager(
  page: number,
  pages: number,
  onPage: (page: number) => void,
): HTMLElement {
  const previous = pagerButton("‹", "Previous page", () => onPage(page - 1));
  previous.toggleAttribute("disabled", page === 0);
  const next = pagerButton("›", "Next page", () => onPage(page + 1));
  next.toggleAttribute("disabled", page >= pages - 1);
  const status = document.createElement("span");
  status.className = "px-2 text-xs text-base-content/60 tabular-nums";
  status.textContent = `Page ${page + 1} of ${pages}`;
  const element = document.createElement("div");
  element.className = "flex items-center gap-1 self-end";
  element.hidden = pages <= 1;
  element.append(previous, status, next);
  return element;
}

/**
 * Make the table body: the rows of the page, or a message when there are no rows or no
 * matches.
 */
function tableBody(view: TableView, page: Page, matches: number): HTMLElement {
  const body = document.createElement("tbody");
  body.append(...page.rows.map((row) => bodyRow(view.columns, row)));
  if (view.rows.length === 0) {
    body.append(messageRow(view.columns.length, emptyMessage));
  } else if (matches === 0) {
    body.append(messageRow(view.columns.length, noMatches));
  }
  return body;
}

/**
 * Draw the table and the page controls into `target`.
 *
 * Search, sort and page changes repaint only these, so the search box keeps
 * focus and caret while the reader types. Sets the page in `state` to the page that
 * shows.
 */
function paintTable(target: HTMLElement, view: TableView, state: ViewState): void {
  const focused = activeFocusKey(target);
  const shown = sortRows(searchRows(view.rows, view.columns, state.search), state.sort);
  const page = pageRows(shown, state.page, view.pageSize);
  state.page = page.page;
  const header = document.createElement("tr");
  header.append(
    ...view.columns.map((column) =>
      headerCell(column, state.sort, (id) => {
        state.sort = nextSort(state.sort, id);
        paintTable(target, view, state);
      }),
    ),
  );
  const head = document.createElement("thead");
  head.append(header);
  const table = document.createElement("table");
  table.className = "table";
  table.append(head, tableBody(view, page, shown.length));
  const scroll = document.createElement("div");
  scroll.className = "leaf0-table -mx-2 overflow-x-auto";
  scroll.append(table);
  const pages = pageCount(shown.length, view.pageSize);
  target.replaceChildren(
    scroll,
    pager(page.page, pages, (next) => {
      state.page = next;
      paintTable(target, view, state);
    }),
  );
  restoreFocus(target, focused);
}

/**
 * Make the search box.
 *
 * Typing sets the search in `state`, goes back to the first page, then calls
 * `onSearch`.
 */
function searchBox(state: ViewState, onSearch: () => void): HTMLElement {
  const input = document.createElement("input");
  input.type = "search";
  input.className = "input leaf0-field input-sm w-full max-w-xs";
  input.placeholder = "Search";
  input.ariaLabel = "Search the table";
  input.value = state.search;
  input.addEventListener("input", () => {
    state.search = input.value;
    state.page = 0;
    onSearch();
  });
  return withFocusKey(input, "search");
}

/** The DataTable component. */
const dataTable: Component = {
  /** Draw the table in a card, with the search, sort and page that the reader set. */
  render(element, context) {
    const view = tableView(context.attrs, context.children);
    const state = viewStates.get(element) ?? { page: 0, search: "", sort: undefined };
    viewStates.set(element, state);
    const focused = activeFocusKey(element);
    const target = document.createElement("div");
    target.className = "flex flex-col gap-2";
    const content = document.createElement("div");
    content.className = "flex flex-col gap-2";
    if (view.search) {
      content.append(searchBox(state, () => paintTable(target, view, state)));
    }
    content.append(target);
    paintTable(target, view, state);
    element.replaceChildren(card(textAttr(context.attrs, "title"), content));
    restoreFocus(element, focused);
  },
};

export { dataTable };
