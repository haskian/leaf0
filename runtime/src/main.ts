/** Start the report: read the payload, open the database, and show the blocks. */

import { errorMessage } from "./cells.ts";
import { loadSqlJs, openDatabase, query } from "./database.ts";
import { mountDownloads } from "./downloads.ts";
import { errorCard, startReport } from "./report.ts";
import { mountToc } from "./toc.ts";
import type { Payload } from "./types.ts";

/**
 * Find a page element by its id.
 *
 * Throws when the element is missing.
 */
function elementById(id: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(`#${id}`);
  if (element === null) {
    throw new Error(`Missing element #${id}`);
  }
  return element;
}

/**
 * Load sql.js and the font, open the database, and start the report in the root.
 *
 * It then fills the table of contents and the data downloads of the page menu.
 */
async function boot(root: HTMLElement): Promise<void> {
  const payload = JSON.parse(elementById("leaf0-payload").textContent) as Payload;
  // Charts draw their text on canvas once, so the report font loads first.
  const [sqlJs] = await Promise.all([
    loadSqlJs(initSqlJs, elementById("leaf0-wasm").textContent),
    document.fonts.load(`1em ${getComputedStyle(root).fontFamily}`),
  ]);
  const database = await openDatabase(sqlJs, elementById("leaf0-database").textContent);
  startReport(root, payload.blocks, (sql, params) => query(database, sql, params));
  if (payload.toc) {
    mountToc(root);
  }
  mountDownloads(elementById("leaf0-downloads"), database);
}

const mount = elementById("leaf0");
boot(mount).catch((error: unknown) => {
  mount.replaceChildren(errorCard(errorMessage(error)));
});
