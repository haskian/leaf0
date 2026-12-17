---
name: leaf0-report
description: Build a portable, interactive single-file HTML report with leaf0 from data files - gather the source data files (CSV, Parquet, JSONL), write the leaf0 Markdown (Evidence.dev syntax - SQL cells, JS cells, chart, table and input components), build it with the leaf0 CLI until it is clean, and optionally publish the page as a Claude artifact or to a static host. Use when the user asks for a leaf0 report, a dashboard or data report "in one HTML file", or wants to turn CSV, Parquet or JSONL data into an offline interactive report.
---

# leaf0 report

leaf0 turns one Markdown file plus data files into one HTML page that works
offline: SQLite (sql.js) and Apache ECharts run in the page, and the data is
inside it. You write the Markdown; the `leaf0` command checks and builds it.

## 0. Get leaf0

leaf0 is on PyPI. Use the installed command when there is one, else run it with
`uvx`, which fetches it (and the Python it needs) on first use:

```sh
if command -v leaf0 >/dev/null; then LEAF0=leaf0; else LEAF0="uvx leaf0"; fi
$LEAF0 --help
```

Run every build as `$LEAF0 ...` from the user's working directory. The component
schema ships inside the package; read it before you write a report, and never
guess an attribute:

```sh
uvx --from leaf0 python -c "from importlib.resources import files; print(files('leaf0').joinpath('assets/schema.json').read_text())"
```

It lists every component, its attributes, their types (`query`, `column`, `fmt`,
`input`, `rangeInput`, ...), which are required, and which tags nest in which.
The example in step 2 shows the syntax.

## 1. Gather the data

1. Ask what the report is for and who reads it, unless the request says so.
   One question at a time; default the rest.
2. Find the source files the user names, or look for data in the working
   directory. Confirm the list with the user.
3. leaf0 reads these file types, one table per file:

   | Extension | Content |
   |---|---|
   | `.csv` | Comma-separated text with a header row |
   | `.parquet` | Apache Parquet |
   | `.jsonl`, `.ndjson` | One JSON object per line |

   Any other format (Excel, a JSON array, SQLite, an export from another tool)
   must first become one of these. Ask the user to export it, or convert it with
   a tool they already have; keep their source files unchanged.
4. Learn each table's columns before you write SQL: read the CSV or JSONL
   header and first rows, and note the date columns and their form.

## 2. Write the Markdown

Put the report next to its `data/` folder, for example `report.md`.

````markdown
---
title: Sales Overview
toc: true            # floating table of contents from the ## and ### headings
theme: leaf0-lotus   # optional: a leaf0 theme (leaf0-lotus, leaf0-kelp, leaf0-moss, leaf0-nori,
                     # leaf0-crocus) or a daisyUI theme; a wrong name lists them
data:
  orders: data/orders.parquet   # table name: path relative to this file
  targets: data/targets.csv
---

# Sales overview

```sql regions
SELECT DISTINCT region FROM orders ORDER BY region
```

<FilterBar>

<Dropdown name=region data={regions} value=region title="Region">
  <DropdownOption value="%" valueLabel="All regions" />
</Dropdown>

</FilterBar>

```sql monthly
SELECT strftime('%Y-%m', ordered_at) AS month, SUM(total) AS revenue
FROM orders
WHERE region LIKE :region
GROUP BY month ORDER BY month
```

```sql totals
SELECT SUM(total) AS revenue FROM orders WHERE region LIKE :region
```

Revenue in the selected region: <Value data={totals} column=revenue fmt=eur />.

<LineChart data={monthly} x=month y=revenue title="Revenue per month" yFmt=eur0k />
````

Rules that the build enforces or that readers notice:

- **SQL is SQLite**, not DuckDB or Postgres. Dates and timestamps are ISO text:
  use `date()`, `strftime()`, and compare them as text.
- **Cells:** ```` ```sql name ```` runs a query; ```` ```js name ```` evaluates one
  JavaScript expression that may read earlier cells and `inputs`. Names are
  identifiers, unique in the report; components read them as `data={name}`.
- **Inputs:** an input named `x` binds `:x` in SQL; a range input (DateRange,
  or a chart's `brush=x`) binds `:x_start` and `:x_end`. In JavaScript they are
  `inputs.x.value`, `inputs.x.start` and `inputs.x.end`. For an "all" choice,
  give a DropdownOption `value="%"` and filter with `LIKE :x`.
- **Attributes:** `name="text"`, `name=text` or `name={expression}`. Query
  attributes take a cell, as in `data={monthly}`; column attributes take a
  column name. Formats (`fmt`, `xFmt`, `yFmt`) take Evidence names such as
  `eur`, `usd0k`, `pct1`, `num0`, or Excel codes such as `'#,##0.0 "ms"'`.
- **Layouts:** `<Grid cols=2>`, `<Tabs>`/`<Tab>`, `<Accordion>`, `<Details>` and
  `<Alert>` wrap other blocks; leave a blank line after the opening tag and
  before the closing tag, and do not indent the content four spaces.
  `<FilterBar>` sticks to the top of the page and must stay at the top level.
- **Inline:** only `<Value>`, `<Delta>` and `<Sparkline>` may sit inside a
  sentence.
- Lead with the answer: a few BigValues or a sentence with Values, then the
  charts that explain them, then the detail table.

## 3. Build until clean

```sh
$LEAF0 report.md -o report.html
```

The build checks every SQL cell against the real data and every tag against the
schema. On failure it prints `report.md:LINE: message` and exits 1; fix that line
and build again until it writes the page. Then open `report.html` in a browser
(`open report.html` on macOS) or, when a headless browser is at hand, load it
and check for error cards: a runtime problem, such as a JavaScript cell that
throws, shows as an inline card instead of failing the build.

Report the path, its size and what the page shows. The HTML holds the data: say
so before anyone shares it.

## 4. Publish (optional, only when asked)

Publishing puts the report and all its data on someone else's server. Name the
destination and get the user's yes before every publish.

- **Claude artifact:** when this session has an Artifact tool (Claude Code with a
  claude.ai login, artifacts turned on), publish `report.html` with it and give
  the user the link. Without the tool, say that artifacts are off in this
  session; do not paste the page into a reply, it is far too large to retype.
  Whether the artifact sandbox runs sql.js's WebAssembly is untested: open the
  link, and if the page stays blank or shows "This report could not start",
  tell the user and offer a static host instead.
- **ChatGPT or other OpenAI tools** have no place to host an HTML file as a live
  page: an attached file stays a download, and canvas cannot take a page this
  size. Use a static host and share its link.
- **Static hosts** serve the single file as it is. Pick what the user already
  has an account for, and copy the page to `index.html` in an empty folder:
  - Netlify: `netlify deploy --dir=site --prod`
  - Cloudflare Pages: `npx wrangler pages deploy site --project-name=<name>`
  - Vercel: `vercel deploy site --prod`
  - GitHub Pages: commit `index.html` to the repository's Pages branch or folder.
  A public link exposes the data to anyone who has it. For private data, use
  a host with access control, such as Cloudflare Access or signed S3 links.
