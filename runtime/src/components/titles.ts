/**
 * Column titles as Evidence makes them: underscores become spaces, words get
 * title case, a few acronyms stay upper case and joining words lower case.
 */

/** Words that show in upper case. */
const acronyms: ReadonlySet<string> = new Set(["id", "gdp"]);
/** Words that stay in lower case. */
const joiningWords: ReadonlySet<string> = new Set(["of", "the", "and", "in", "on"]);
/** One word: a run of text without spaces. */
const word = /\S+/gu;

/** Give the title form of one word. */
function titleWord(text: string): string {
  if (acronyms.has(text)) {
    return text.toUpperCase();
  }
  if (joiningWords.has(text)) {
    return text;
  }
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

/** Give the title that a column name shows as. */
export function columnTitle(column: string): string {
  return column.replaceAll('"', "").replaceAll("_", " ").replace(word, titleWord);
}
