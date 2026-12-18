# leaf0

**Write Markdown. Ship an interactive dashboard. All in one HTML file.**

Your CFO doesn't have access to Grafana. Your client can't query your database.
Screenshots only get you so far.

leaf0 brings the dashboard to them.

Turn your CSV, Parquet or JSONL data into a fully interactive dashboard with an
amazing look and feel. Perfect for ad hoc analyses, executive briefings and
recurring reports.

Publish as a Claude artifact. Email it, attach it to a ticket or drop it on any
static host. Open it anywhere, offline, even years from now.

- **Declarative.** Write Markdown with Evidence.dev-style SQL cells, JavaScript
  and ready-to-use components.
- **Self-contained.** Data, SQL engine and charts live in one file. No server,
  no backend, no CDN.
- **Interactive.** Dropdowns and date ranges rerun SQL live, instantly updating
  charts, metrics and tables.
- **Cross-filtered.** Brush a range on one chart and watch every connected
  visualization respond.
- **Feature-rich.** Searchable tables, tooltips, tabs, accordions and one-click
  CSV exports.

*The simplicity of Markdown. The power of a BI platform. The portability of a
single file.*

<p align="center">
<img src=".github/readme/hero.png" alt="A leaf0 report: Markdown with SQL cells and components on the left, the interactive HTML page that leaf0 builds from it on the right">
</p>

`leaf0 report.md` turns the Markdown on the left into the page on the right,
with all of `orders.csv` inside. Drag across the area chart and the tiles and
the category bars follow.

<details>
<summary>The <code>report.md</code> source</summary>

````markdown
---
title: Sales
theme: leaf0-crocus
data:
  orders: ./orders.csv
---

# Sales

```sql days
SELECT DISTINCT order_date AS day FROM orders ORDER BY day
```

```sql regions
SELECT DISTINCT region FROM orders ORDER BY region
```

<FilterBar>
<DateRange name=period data={days} dates=day
  defaultValue="All Time" />
<Dropdown name=region data={regions} value=region>
  <DropdownOption value="%" valueLabel="All regions" />
</Dropdown>
</FilterBar>

```sql kpis
SELECT SUM(revenue) AS revenue, SUM(revenue - cost) / SUM(revenue) AS margin
FROM orders
WHERE region LIKE :region AND order_date BETWEEN :period_start AND :period_end
```

<Grid cols=2>
<BigValue data={kpis} value=revenue title="Revenue" fmt=eur0 />
<BigValue data={kpis} value=margin title="Gross margin"
  fmt=pct1 />
</Grid>

```sql monthly
SELECT month, channel, SUM(revenue) AS revenue
FROM orders
WHERE region LIKE :region AND order_date BETWEEN :period_start AND :period_end
GROUP BY month, channel
```

<AreaChart data={monthly} x=month y=revenue series=channel
  brush=period title="Drag to filter" />

```sql categories
SELECT category, SUM(revenue) AS revenue
FROM orders
WHERE region LIKE :region AND order_date BETWEEN :period_start AND :period_end
GROUP BY category ORDER BY revenue DESC
```

<BarChart data={categories} x=category y=revenue swapXY=true />
````

</details>

Let your agent do the writing. Claude or Codex pulls the data over MCP, the
leaf0 skill writes the report, and `leaf0` builds the page.

<p align="center">
<img src=".github/readme/flow.png" alt="Flow: Claude or Codex reads a database and a CSM system over MCP, saves the data as CSV or Parquet and writes report.md with the leaf0 skill. The leaf0 command builds both into report.html, which you can publish as a Claude artifact">
</p>

### Why not ask Claude for an artifact?

Hand Claude a CSV and it writes a one-off app: hundreds of lines of chart code,
with the data pasted in or pre-aggregated by the model. It looks great, until you
need to change it.

| | Claude artifact from a CSV | leaf0 |
|---|---|---|
| Source | Generated JavaScript | Short Markdown with SQL |
| Numbers | Often computed by the model | Computed by SQL over the raw rows |
| New data | Ask again and hope it matches | Rebuild: same report, fresh numbers |
| Review | Diff a regenerated app | Diff the Markdown in Git |
| Interactivity | Whatever got coded this time | Filters and cross-chart brushing built in |

The two work together. The bundled [agent skill](#agent-skills) lets Claude write
the leaf0 Markdown, and the built page can be published as a Claude artifact.

## Install

leaf0 needs [uv](https://docs.astral.sh/uv/getting-started/installation/).

```sh
uv tool install leaf0      # puts leaf0 on your PATH
uv tool upgrade leaf0      # gets the latest release
```

To run it once without an install, use `uvx leaf0` in place of `leaf0`.

## Usage

```sh
leaf0 report.md                # writes report.html next to report.md
leaf0 report.md -o out.html    # or choose the output file
```

## Agent skills

`skills/` holds agent skills that teach Claude Code, Codex and other agents to
write leaf0 reports. To install all of them for your user:

```sh
npx skills add haskian/leaf0 --skill '*' -g -a claude-code -a codex
```

Omit `-g` to install them into the current project only. Omit `-a` to choose
the agents interactively. Restart the agent to load the skills.

Development: `mise run format`, `mise run check`. In the repository,
`uv run leaf0 examples/sales/report.md` runs the local code.
