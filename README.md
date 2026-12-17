# leaf0

Builds a portable, interactive report as one HTML file from Markdown with
Evidence.dev-style SQL cells, JavaScript cells and components, plus CSV, Parquet or
JSONL data. The page runs offline: SQLite (sql.js) answers the queries and Apache
ECharts draws the charts.

```sh
uvx leaf0 report.md                # writes report.html next to report.md
uvx leaf0 report.md -o out.html    # or choose the output file
```

To have `leaf0` on your PATH everywhere: `uv tool install leaf0`.

Development: `mise run format`, `mise run check`. In the repository,
`uv run leaf0 examples/sales/report.md` runs the local code.
