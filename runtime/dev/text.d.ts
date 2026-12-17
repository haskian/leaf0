/** Types for the data files that Bun imports as text. */

/** A CSV file, imported as its text. */
declare module "*.csv" {
  const text: string;
  // biome-ignore lint/style/noDefaultExport: Bun text imports export a default
  export default text;
}

/** A JSON Lines file, imported as its text. */
declare module "*.jsonl" {
  const text: string;
  // biome-ignore lint/style/noDefaultExport: Bun text imports export a default
  export default text;
}
