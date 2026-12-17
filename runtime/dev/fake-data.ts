/**
 * Fake database for the dev harness, so that it needs no SQLite and no Python build.
 *
 * It answers the SQL cells of the dashboard example with plain code that reads the
 * CSV and JSON Lines files of the example.
 */
// biome-ignore-all lint/style/useNamingConvention: keys are the SQL cell and column names of the dashboard
import ordersCsv from "../../examples/dashboard/orders.csv" with { type: "text" };
import targetsJsonl from "../../examples/dashboard/targets.jsonl" with { type: "text" };
import type { Inputs, Row } from "../src/types.ts";

/** One line of the orders file of the example. */
interface Order {
  /** The calendar year of the order. */
  readonly year: number;
  /** The month of the order, such as "2026-07". */
  readonly month: string;
  /** The sales region. */
  readonly region: string;
  /** The sales channel. */
  readonly channel: string;
  /** The product category. */
  readonly category: string;
  /** The customer identifier. */
  readonly customer: string;
  /** The number of units sold. */
  readonly units: number;
  /** The revenue of the order. */
  readonly revenue: number;
  /** The cost of the order. */
  readonly cost: number;
}

/** The text fields of one line of the orders file, in column order. */
type OrderFields = [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];

/** The revenue target of one region for one month. */
interface Target {
  /** The month, such as "2026-07". */
  readonly month: string;
  /** The sales region. */
  readonly region: string;
  /** The revenue target. */
  readonly target: number;
}

/** Column values by column name: a group key or the measures of a group. */
type Key = Readonly<Record<string, string | number>>;

const topCustomers = 10;
const monthsPerQuarter = 3;
// "2026-07" holds the month number from index 5.
const monthStart = 5;
const orderColumns = 11;

/**
 * Read the orders from the text of the orders file, without its header line.
 *
 * Throws when a line does not have the expected number of fields.
 */
function parseOrders(text: string): Order[] {
  const [, ...lines] = text.trim().split("\n");
  return lines.map((line) => {
    const fields = line.split(",");
    if (fields.length !== orderColumns) {
      throw new Error(
        `Orders line has ${fields.length} fields, not ${orderColumns}: ${line}`,
      );
    }
    const [, , year, month, region, channel, category, customer, units, revenue, cost] =
      fields as OrderFields;
    return {
      category,
      channel,
      cost: Number(cost),
      customer,
      month,
      region,
      revenue: Number(revenue),
      units: Number(units),
      year: Number(year),
    };
  });
}

const orders = parseOrders(ordersCsv);
const targets = targetsJsonl
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line) as Target);

/** Add up a value of each order. */
function sum(rows: readonly Order[], value: (order: Order) => number): number {
  return rows.reduce((total, order) => total + value(order), 0);
}

/** Return the share of the revenue that is left after the cost. */
function margin(rows: readonly Order[]): number {
  const revenue = sum(rows, (order) => order.revenue);
  return (revenue - sum(rows, (order) => order.cost)) / revenue;
}

/**
 * Group the orders as SQL GROUP BY does: one row per distinct key, in first-seen order.
 */
function groupBy(
  rows: readonly Order[],
  key: (order: Order) => Key,
  measures: (group: readonly Order[]) => Key,
): Row[] {
  const groups = new Map<string, { key: Key; rows: Order[] }>();
  for (const order of rows) {
    const groupKey = key(order);
    const id = JSON.stringify(groupKey);
    const group = groups.get(id) ?? { key: groupKey, rows: [] };
    group.rows.push(order);
    groups.set(id, group);
  }
  return [...groups.values()].map((group) => ({
    ...group.key,
    ...measures(group.rows),
  }));
}

/** Return a comparison that sorts rows by the text of each column in turn. */
function byText(...columns: string[]): (left: Row, right: Row) => number {
  return (left, right) => {
    for (const column of columns) {
      const order = String(left[column]).localeCompare(String(right[column]));
      if (order !== 0) {
        return order;
      }
    }
    return 0;
  };
}

/** Compare two rows so that the higher revenue comes first. */
function byRevenueDescending(left: Row, right: Row): number {
  return Number(right["revenue"]) - Number(left["revenue"]);
}

/**
 * Return a filter that keeps the rows of the selected region, as SQL LIKE does.
 *
 * "%" keeps every region, and NULL keeps none.
 */
function inRegion({ region }: Inputs): (row: { region: string }) => boolean {
  return (row) => region === "%" || row.region === region;
}

/** Return the orders of the selected year and region. */
function ofYear(inputs: Inputs): Order[] {
  return orders
    .filter((order) => order.year === inputs["year"])
    .filter(inRegion(inputs));
}

/** The key figures of the orders of one year. */
interface YearFigures {
  /** The total revenue. */
  readonly revenue: number;
  /** The share of the revenue that is left after the cost. */
  readonly margin: number;
  /** The number of distinct customers. */
  readonly customers: number;
  /** The mean revenue of one order. */
  readonly orderValue: number;
}

/** Calculate the key figures of the orders of one year. */
function yearFigures(rows: readonly Order[]): YearFigures {
  const revenue = sum(rows, (order) => order.revenue);
  return {
    customers: new Set(rows.map((order) => order.customer)).size,
    margin: margin(rows),
    orderValue: revenue / rows.length,
    revenue,
  };
}

/**
 * Return each distinct value of a column once, in sorted order, as SQL DISTINCT does.
 */
function distinctValues(column: "year" | "region"): Row[] {
  const values = new Set(orders.map((order) => order[column]));
  return [...values]
    .toSorted((left, right) => String(left).localeCompare(String(right)))
    .map((value) => ({ [column]: value }));
}

/** Return the total revenue of a group as its measure. */
function revenueOf(group: readonly Order[]): Key {
  return { revenue: sum(group, (order) => order.revenue) };
}

const cells: Readonly<Record<string, (inputs: Inputs) => Row[]>> = {
  by_category: (inputs) =>
    groupBy(
      ofYear(inputs),
      ({ category }) => ({ category }),
      (group) => ({ ...revenueOf(group), margin: margin(group) }),
    ).toSorted(byRevenueDescending),
  by_channel: (inputs) =>
    groupBy(
      ofYear(inputs),
      ({ channel }) => ({ name: channel }),
      (group) => ({ value: sum(group, (order) => order.revenue) }),
    ).toSorted((left, right) => Number(right["value"]) - Number(left["value"])),
  kpis: (inputs) => {
    const current = ofYear(inputs);
    if (current.length === 0) {
      return [];
    }
    const previous = orders
      .filter((order) => order.year === Number(inputs["year"]) - 1)
      .filter(inRegion(inputs));
    const [now, last] = [yearFigures(current), yearFigures(previous)];
    return [
      {
        customer_growth: now.customers / last.customers - 1,
        customers: now.customers,
        margin: now.margin,
        margin_change: now.margin - last.margin,
        order_value: now.orderValue,
        order_value_growth: now.orderValue / last.orderValue - 1,
        revenue: now.revenue,
        revenue_growth: now.revenue / last.revenue - 1,
      },
    ];
  },
  monthly_by_channel: (inputs) =>
    groupBy(
      ofYear(inputs),
      ({ month, channel }) => ({ channel, month }),
      revenueOf,
    ).toSorted(byText("month", "channel")),
  quarterly_by_region: (inputs) =>
    groupBy(
      orders.filter((order) => order.year === inputs["year"]),
      ({ year, month, region }) => ({
        quarter: `${year}-Q${Math.ceil(Number(month.slice(monthStart)) / monthsPerQuarter)}`,
        region,
      }),
      revenueOf,
    ).toSorted(byText("quarter", "region")),
  revenue_vs_target: (inputs) => {
    const monthTargets = new Map<string, number>();
    for (const target of targets.filter(inRegion(inputs))) {
      monthTargets.set(
        target.month,
        (monthTargets.get(target.month) ?? 0) + target.target,
      );
    }
    return groupBy(ofYear(inputs), ({ month }) => ({ month }), revenueOf)
      .map((row) => ({
        ...row,
        target: monthTargets.get(String(row["month"])) ?? null,
      }))
      .toSorted(byText("month"));
  },
  top_customers: (inputs) =>
    groupBy(
      ofYear(inputs),
      ({ customer }) => ({ customer }),
      (group) => ({
        orders: group.length,
        units: sum(group, (order) => order.units),
        ...revenueOf(group),
        margin: margin(group),
      }),
    )
      .toSorted(byRevenueDescending)
      .slice(0, topCustomers),
  years: () => distinctValues("year").toReversed(),
  regions: () => distinctValues("region"),
};

/**
 * Answer a SQL cell of the dashboard example with the given inputs.
 *
 * The harness sends the cell name as the SQL text. Throws for an unknown cell name.
 */
function fakeQuery(sql: string, inputs: Inputs): Row[] {
  const cell = cells[sql];
  if (cell === undefined) {
    throw new Error(`Fake database has no cell "${sql}"`);
  }
  return cell(inputs);
}

export { fakeQuery };
