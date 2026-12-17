/**
 * Build the dev harness into the out folder, which is not in version control.
 *
 * The format is IIFE, not ESM: a browser blocks a module script from a file URL.
 */

import { build } from "bun";

const result = await build({
  entrypoints: [`${import.meta.dir}/dev.ts`],
  format: "iife",
  outdir: `${import.meta.dir}/out`,
  target: "browser",
});
if (!result.success) {
  throw new AggregateError(result.logs, "dev harness build failed");
}
