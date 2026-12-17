/**
 * Unpack the style, the libraries and the runtime that the page holds as base64 gzip.
 *
 * This is the only plain script in the page. Base64 is smaller and has no "<",
 * so no inlined text can end its element early. The libraries set the echarts
 * and sql.js globals before the runtime runs.
 */

import { decodeGzipBase64 } from "./database.ts";

/** The id of the element that holds the style. */
const styleId = "leaf0-style";
/** The ids of the elements that hold the libraries, in load order. */
const libraryIds = ["leaf0-echarts", "leaf0-sqljs"];
/** The id of the element that holds the runtime module. */
const runtimeId = "leaf0-runtime";

/**
 * Decode the text of a page element that holds base64 gzip.
 *
 * Throws when the element is missing.
 */
async function unpack(id: string): Promise<string> {
  const element = document.querySelector(`#${id}`);
  if (element === null) {
    throw new Error(`Missing element #${id}`);
  }
  return new TextDecoder().decode(await decodeGzipBase64(element.textContent));
}

/** Make a script element with the source as text. */
function script(source: string, type?: string): HTMLScriptElement {
  const element = document.createElement("script");
  if (type !== undefined) {
    element.type = type;
  }
  element.textContent = source;
  return element;
}

/** Add the style, then the libraries, then the runtime module to the page. */
async function load(): Promise<void> {
  const [style, runtime, ...libraries] = await Promise.all(
    [styleId, runtimeId, ...libraryIds].map(unpack),
  );
  const sheet = document.createElement("style");
  sheet.textContent = style ?? "";
  document.head.append(sheet);
  // An inserted classic script runs at once, so each library is ready for the
  // next and for the runtime module, which runs after them.
  document.body.append(
    ...libraries.map((source) => script(source)),
    script(runtime ?? "", "module"),
  );
}

load().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  document.body.textContent = `This report could not start: ${message}`;
});
