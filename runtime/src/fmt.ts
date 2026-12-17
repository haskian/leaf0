/**
 * Format values as Evidence does, with built-in names and Excel-style codes.
 *
 * Names are such as eur, usd0k, pct1, num0 and longdate; codes are such as
 * '$#,##0.0'. SheetJS SSF renders them. Ported from the Evidence component
 * utilities at commit bdf2ce1.
 */

// biome-ignore lint/correctness/noUnresolvedImports: ssf names its entry without the .js extension, which Biome does not resolve; Bun and tsc do.
import { format as ssfFormat, is_date as ssfIsDate } from "ssf";

/** Format one value as text. */
type Formatter = (value: unknown) => string;
/** The type of value that a format code is for. */
type ValueType = "number" | "date";
/** The unit of a large number: none, thousands, millions, billions or trillions. */
type Unit = "" | "k" | "M" | "B" | "T";

/**
 * What auto formats read from a column: the size of a usual value and the precision.
 */
interface NumberSummary {
  /** The median of the numbers in the column. */
  readonly median: number;
  /** The most decimal places of a number in the column. */
  readonly maxDecimals: number;
}

/** A parsed format: a fixed code, or an auto format that reads the column. */
type Format =
  | {
      /** The format is a fixed Excel-style code. */
      readonly kind: "code";
      /** The Excel-style code. */
      readonly code: string;
      /** The type of value that the code is for. */
      readonly valueType: ValueType;
    }
  | {
      /** The format is an auto currency format. */
      readonly kind: "currency";
      /** The currency symbol, quoted for SSF when it is not $ or €. */
      readonly symbol: string;
    }
  | {
      /** The format is an auto percent format. */
      readonly kind: "percent";
    }
  | {
      /** The format is the auto number format. */
      readonly kind: "auto";
    };

/** The text of a null value. */
const nullText = "-";
/** The code of a date in a number format. */
const defaultDateCode = "yyyy-mm-dd";
/** The significant digits that auto formats show of the median. */
const medianPrecision = 3;
/** The most decimals of an auto number format. */
const defaultMaxDecimals = 7;
/** The most decimals of an auto currency format. */
const currencyMaxDecimals = 2;
/** The factor from a fraction to a percent. */
const percentScale = 100;
/** The decimals that a fraction loses as a percent. */
const percentDecimalShift = 2;

/** The size of each unit, largest first. */
const unitSizes: readonly (readonly [Exclude<Unit, "">, number])[] = [
  ["T", 1e12],
  ["B", 1e9],
  ["M", 1e6],
  ["k", 1e3],
];
/** A column uses a unit when its median is five of that unit or more. */
const unitThreshold = 5;

/**
 * The symbol of each currency name.
 *
 * Symbols other than $ and € are quoted, because SSF reads letters as codes.
 */
const currencySymbols: Readonly<Record<string, string>> = {
  aud: '"A$"',
  brl: '"R$"',
  cad: '"C$"',
  cny: '"¥"',
  eur: "€",
  gbp: '"£"',
  inr: '"₹"',
  jpy: '"¥"',
  krw: '"₩"',
  ngn: '"₦"',
  rub: '"rub"',
  sek: '"kr"',
  usd: "$",
};

/** The code suffix of each unit letter in a built-in name. */
const scaledSuffixes: Readonly<Record<string, string>> = {
  "": "",
  b: ',,,"B"',
  k: ',"k"',
  m: ',,"M"',
};

/** The number code of each decimal count in a built-in name. */
const decimalCodes: Readonly<Record<string, string>> = {
  "0": "#,##0",
  "1": "#,##0.0",
  "2": "#,##0.00",
};

/** The built-in number names that have a fixed code. */
const numberCodes: Readonly<Record<string, string>> = {
  fract: "# ?/?",
  id: "0",
  mult: '#,##0.0"x"',
  mult0: '#,##0"x"',
  mult1: '#,##0.0"x"',
  mult2: '#,##0.00"x"',
  num3: "#,##0.000",
  num4: "#,##0.0000",
  pct0: "#,##0%",
  pct1: "#,##0.0%",
  pct2: "#,##0.00%",
  pct3: "#,##0.000%",
  sci: "0.00E+0",
};

/** The built-in date names and their codes. */
const dateCodes: Readonly<Record<string, string>> = {
  ddd: "ddd",
  dddd: "dddd",
  dmy: "d/m/y",
  fulldate: "dddd mmmm d, yyyy",
  hms: "H:MM:SS AM/PM",
  longdate: "mmmm d, yyyy",
  mdy: "m/d/y",
  mmm: "mmm",
  mmmm: "mmmm",
  shortdate: "mmm d/yy",
  yyyy: "yyyy",
};

/** Make the built-in formats by name. */
function builtInFormats(): Map<string, Format> {
  const formats = new Map<string, Format>([["pct", { kind: "percent" }]]);
  /** Add a built-in name with a fixed code. */
  function add(name: string, code: string, valueType: ValueType): void {
    formats.set(name, { code, kind: "code", valueType });
  }
  for (const [decimals, code] of Object.entries(decimalCodes)) {
    for (const [unit, suffix] of Object.entries(scaledSuffixes)) {
      add(`num${decimals}${unit}`, `${code}${suffix}`, "number");
    }
  }
  for (const [name, symbol] of Object.entries(currencySymbols)) {
    formats.set(name, { kind: "currency", symbol });
    for (const [decimals, code] of Object.entries(decimalCodes)) {
      for (const [unit, suffix] of Object.entries(scaledSuffixes)) {
        add(`${name}${decimals}${unit}`, `${symbol}${code}${suffix}`, "number");
      }
    }
  }
  for (const [name, code] of Object.entries(numberCodes)) {
    add(name, code, "number");
  }
  for (const [name, code] of Object.entries(dateCodes)) {
    add(name, code, "date");
  }
  return formats;
}

/** The built-in formats by lowercase name. */
const builtIns: ReadonlyMap<string, Format> = builtInFormats();

/**
 * A bare word, which is a typo when it is no built-in name.
 *
 * SSF would print "usd3" as "u053". Words of date letters only ("yy", "hh") are codes.
 */
const bareWord = /^[a-z][a-z0-9]*$/iu;
/** A word of date letters only, which is a valid code. */
const dateWord = /^[ymdhs]+$/iu;
/** The fraction of a second in a date text. */
const fractionOfSecond = /\.\S+/u;

/** Make the error of an unknown format, with examples of valid ones. */
function unknownFormat(code: string): Error {
  return new RangeError(
    `Unknown format "${code}": use a built-in name such as usd, eur0k, pct1, num0 or longdate, or an Excel code such as '#,##0.00'`,
  );
}

/**
 * Parse a format name or code; no code gives the auto format.
 *
 * Throws a RangeError on an unknown name or an invalid code.
 */
function parseFormat(code: string | undefined): Format {
  if (code === undefined) {
    return { kind: "auto" };
  }
  const builtIn = builtIns.get(code.toLowerCase());
  if (builtIn !== undefined) {
    return builtIn;
  }
  if (
    (code.trim() === "" || (bareWord.test(code) && !dateWord.test(code))) &&
    code.toLowerCase() !== "general"
  ) {
    throw unknownFormat(code);
  }
  try {
    ssfFormat(code, 1);
  } catch (error) {
    throw new RangeError(`Invalid format "${code}": ${String(error)}`, {
      cause: error,
    });
  }
  const valueType = ssfIsDate(code) ? "date" : "number";
  return { code, kind: "code", valueType };
}

/** Read a number or a numeric text as a number, else null. */
function toNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(value);
    if (Number.isFinite(number)) {
      return number;
    }
  }
  return null;
}

/** Count the decimal places of a number. */
function decimalPlaces(value: number): number {
  return String(value).split(".")[1]?.length ?? 0;
}

/** Get the median of sorted numbers. */
function median(sorted: readonly number[]): number {
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  if (sorted.length % 2 === 1) {
    return upper;
  }
  return ((sorted[middle - 1] ?? 0) + upper) / 2;
}

/**
 * Summarize the numbers of a column.
 *
 * Undefined when the column holds no number, as Evidence does for a text column.
 */
function summarize(values: readonly unknown[]): NumberSummary | undefined {
  const numbers = values
    .map(toNumber)
    .filter((value): value is number => value !== null && Number.isFinite(value));
  if (numbers.length === 0) {
    return;
  }
  return {
    maxDecimals: Math.max(...numbers.map(decimalPlaces)),
    median: median(numbers.toSorted((left, right) => left - right)),
  };
}

/** Find the unit of a value: the largest unit that it holds five of. */
function unitOf(value: number): Unit {
  const size = Math.abs(value);
  const match = unitSizes.find(([, scale]) => size >= unitThreshold * scale);
  return match?.[0] ?? "";
}

/** Express a value in a unit. */
function inUnit(value: number, unit: Unit): number {
  const match = unitSizes.find(([name]) => name === unit);
  return value / (match?.[1] ?? 1);
}

/**
 * Get the power of ten of the first digit of a value.
 *
 * Evidence takes log10 of the signed median, which is NaN below zero. The
 * absolute value gives negative columns the same precision as positive ones.
 */
function leadingExponent(value: number): number {
  if (value === 0) {
    return 0;
  }
  return Math.floor(Math.log10(Math.abs(value)));
}

/**
 * Make a number code with enough decimals to show three significant digits of the
 * value.
 */
function autoCode(reference: number, maxDecimals: number): string {
  const exponent = leadingExponent(reference);
  const decimals = Math.min(
    Math.max(Math.abs(exponent - medianPrecision + 1), 0),
    maxDecimals,
  );
  if (exponent - medianPrecision >= 0 || decimals === 0) {
    return "#,##0";
  }
  return `#,##0.${"0".repeat(decimals)}`;
}

/** The code and unit that an auto format picks for a column. */
interface AutoNumber {
  /** The number code for values in the unit. */
  readonly code: string;
  /** The unit that the values show in. */
  readonly unit: Unit;
}

/** Pick the code and unit of an auto format from the column summary. */
function autoNumber(
  summary: NumberSummary | undefined,
  maxDecimals = defaultMaxDecimals,
): AutoNumber {
  if (summary === undefined) {
    return { code: "#,##0", unit: "" };
  }
  const unit = unitOf(summary.median);
  if (summary.maxDecimals === 0 && unit === "") {
    return { code: "#,##0", unit };
  }
  return { code: autoCode(inUnit(summary.median, unit), maxDecimals), unit };
}

/** Render a value with an Excel-style code. */
function ssf(code: string, value: unknown): string {
  return ssfFormat(code, value);
}

/** The format of a number without a column: up to two decimals. */
const plainNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** Format a number with the auto number format. */
function formatAuto(value: number, summary: NumberSummary | undefined): string {
  if (summary === undefined) {
    return plainNumber.format(value);
  }
  const { code, unit } = autoNumber(summary);
  return ssf(code, inUnit(value, unit)) + unit;
}

/** Format a number with an auto currency format. */
function formatCurrency(
  value: number,
  symbol: string,
  summary: NumberSummary | undefined,
): string {
  const { code, unit } = autoNumber(summary, currencyMaxDecimals);
  if (unit !== "") {
    return ssf(`${symbol}${code}`, inUnit(value, unit)) + unit;
  }
  // One decimal of money reads as a typo: 12.5 shows as 12.50.
  const cents = code.endsWith(".0") ? "0" : "";
  return ssf(`${symbol}${code}${cents}`, value);
}

/** Format a fraction with the auto percent format. */
function formatPercent(value: number, summary: NumberSummary | undefined): string {
  if (summary === undefined) {
    return ssf("#,##0%", value);
  }
  const { code } = autoNumber({
    maxDecimals: Math.max(summary.maxDecimals - percentDecimalShift, 0),
    median: summary.median * percentScale,
  });
  return `${ssf(code, value * percentScale)}%`;
}

/**
 * Read a date as the wall-clock time in the data, as Evidence does.
 *
 * "2022-01-09 12:45:00.123Z" becomes local 2022-01-09T12:45:00, whatever the
 * time zone of the reader.
 */
function toDate(value: string | Date): Date {
  if (value instanceof Date) {
    return new Date(value.toISOString().slice(0, -1));
  }
  let text = value.split(" ").slice(0, 2).join(" ");
  if (!text.includes(":")) {
    text = `${text}T00:00:00`;
  }
  return new Date(
    text.replace(fractionOfSecond, "").replace("Z", "").replace(" ", "T"),
  );
}

/** Format a date with a date code; text that is no date shows as is. */
function formatDate(value: unknown, code: string): string {
  if (typeof value !== "string" && !(value instanceof Date)) {
    return ssf(code, value);
  }
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return ssf(code, date);
}

/** Format a non-null value with a parsed format and the column summary. */
function formatWith(
  format: Format,
  value: unknown,
  summary: NumberSummary | undefined,
): string {
  if (format.kind === "code" && format.valueType === "date") {
    return formatDate(value, format.code);
  }
  if (value instanceof Date) {
    return formatDate(value, defaultDateCode);
  }
  const number = toNumber(value);
  if (number === null) {
    if (format.kind === "code") {
      return ssf(format.code, value);
    }
    return String(value);
  }
  if (!Number.isFinite(number)) {
    return String(number);
  }
  switch (format.kind) {
    case "code":
      return ssf(format.code, number);
    case "currency":
      return formatCurrency(number, format.symbol, summary);
    case "percent":
      return formatPercent(number, summary);
    default:
      return formatAuto(number, summary);
  }
}

/**
 * Make a formatter for the values of a column.
 *
 * Auto formats size their decimals and unit (k, M, B) from the column, as an
 * Evidence table or axis does. Without a column, they show the value in full.
 * Throws on an unknown code, before any value is formatted.
 */
function formatter(code?: string, column: readonly unknown[] = []): Formatter {
  const format = parseFormat(code);
  const summary = summarize(column);
  return (value) => {
    if (value === null || value === undefined) {
      return nullText;
    }
    return formatWith(format, value, summary);
  };
}

/**
 * Format one value, with auto formats sized from the value, as a BigValue shows it.
 *
 * For example, 1234567 with "usd" is "$1.23M", and 0.731 with "pct" is "73.1%".
 */
function fmt(value: unknown, code?: string): string {
  return formatter(code, [value])(value);
}

export type { Formatter };

/**
 * Check that a format name or code is valid.
 *
 * Throws on an unknown code, so a bad format fails also when no value is there.
 */
function checkFormat(code?: string): void {
  parseFormat(code);
}

export { checkFormat, fmt, formatter };
