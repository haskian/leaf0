/**
 * Print the rendered HTML and the console errors of a built report, for a manual check.
 *
 * It opens the report in headless Chromium through the DevTools protocol and waits
 * until the report renders. Run it with a Chromium binary and a report path.
 */
// biome-ignore-all lint: dev-only script to check a built report in a real browser by hand.

import process from "node:process";

const [, , browserPath, pagePath] = Bun.argv;
if (browserPath === undefined || pagePath === undefined) {
  throw new Error("Usage: bun runtime/dev/verify.ts <chromium binary> <page.html>");
}
const port = 9333;
const browser = Bun.spawn(
  [
    browserPath,
    "--headless",
    `--remote-debugging-port=${port}`,
    "--user-data-dir=/tmp/leaf0-spike-profile",
    `file://${pagePath}`,
  ],
  { stderr: "ignore", stdout: "ignore" },
);

/** A debug target that the browser lists. */
interface Target {
  /** The kind of target, such as "page". */
  readonly type: string;
  /** The address of the debug socket of the target. */
  readonly webSocketDebuggerUrl: string;
}

/**
 * Wait for the browser to list its page, and return it.
 *
 * Throws after about 5 seconds without a page, with the last fetch error as cause.
 */
async function pageTarget(): Promise<Target> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = (await response.json()) as Target[];
      const page = targets.find((target) => target.type === "page");
      if (page !== undefined) {
        return page;
      }
    } catch (error) {
      // The browser is still starting; the last error goes into the final one.
      lastError = error;
    }
    await Bun.sleep(100);
  }
  throw new Error("No page target", { cause: lastError });
}

const socket = new WebSocket((await pageTarget()).webSocketDebuggerUrl);
await new Promise((resolve) => socket.addEventListener("open", resolve));
const pending = new Map<number, (result: unknown) => void>();
const consoleLines: string[] = [];
let nextId = 1;
socket.addEventListener("message", (event) => {
  const message = JSON.parse(String(event.data));
  if (message.method === "Runtime.exceptionThrown") {
    consoleLines.push(JSON.stringify(message.params.exceptionDetails));
  }
  if (message.method === "Runtime.consoleAPICalled") {
    consoleLines.push(JSON.stringify(message.params.args));
  }
  pending.get(message.id)?.(message.result);
});

/** Send a DevTools command and return its result. */
function send(method: string, params: object = {}): Promise<unknown> {
  const id = nextId;
  nextId += 1;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve) => pending.set(id, resolve));
}

await send("Runtime.enable");
await send("Page.reload");
let html = "";
for (let attempt = 0; attempt < 100 && html === ""; attempt += 1) {
  await Bun.sleep(100);
  const result = (await send("Runtime.evaluate", {
    expression: "document.querySelector('#leaf0').innerHTML",
  })) as { result: { value: string } };
  html = result.result.value;
}
process.stdout.write(`MAIN:\n${html}\nCONSOLE:\n${consoleLines.join("\n")}\n`);
socket.close();
browser.kill();
