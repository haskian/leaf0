/**
 * The data downloads in the page menu: one CSV file per data table.
 *
 * The page template holds the menu; this fills its download list.
 */

import { toCsv } from "./csv.ts";
import { type Database, readTable, tableNames } from "./database.ts";

/** The byte order mark, so that spreadsheets read the file as UTF-8. */
const byteOrderMark = "\uFEFF";

/** A download arrow, the icon of each download. */
const arrowIcon =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10"/></svg>';

/** Make the browser save `text` as a file named `fileName`. */
function saveText(fileName: string, text: string): void {
  const blob = new Blob([byteOrderMark, text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // The download starts after this task, so the URL must live until then.
  setTimeout(() => URL.revokeObjectURL(url));
}

/** Make the menu item that downloads one table. */
function downloadItem(database: Database, name: string): HTMLLIElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "leaf0-menu-item";
  button.innerHTML = arrowIcon;
  const label = document.createElement("span");
  label.textContent = `${name}.csv`;
  button.append(label);
  button.addEventListener("click", () => {
    saveText(`${name}.csv`, toCsv(readTable(database, name)));
  });
  const item = document.createElement("li");
  item.append(button);
  return item;
}

/**
 * Fill the download section of the page menu with the tables of the database.
 *
 * The section stays hidden when the report has no data tables.
 */
export function mountDownloads(section: HTMLElement, database: Database): void {
  const list = section.querySelector("ul");
  if (list === null) {
    throw new Error("Missing download list in #leaf0-downloads");
  }
  const names = tableNames(database);
  list.replaceChildren(...names.map((name) => downloadItem(database, name)));
  section.hidden = names.length === 0;
}
