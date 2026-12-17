from pathlib import Path

import msgspec
import pytest

from leaf0.bundle import payload
from leaf0.document import DocumentError, parse_report, parse_text
from leaf0.report import (
    Component,
    Expression,
    JsCell,
    LayoutClose,
    LayoutOpen,
    Literal,
    Markup,
    Report,
    SqlCell,
)
lazy from leaf0.report import Block

ROOT = Path(__file__).parents[3]
SALES_REPORT_PATH = ROOT / "examples" / "sales" / "report.md"
SALES_PAYLOAD = msgspec.json.decode((ROOT / "examples" / "sales" / "payload.json").read_text(encoding="utf-8"))
DASHBOARD_PATH = ROOT / "examples" / "dashboard" / "report.md"
DASHBOARD = parse_report(DASHBOARD_PATH)
DASHBOARD_LINES = DASHBOARD_PATH.read_text(encoding="utf-8").splitlines()
NOTES_PATH = Path("reports") / "notes.md"
# The empty slot the build leaves in text for an inline component.
SLOT = '<span class="leaf0-inline"></span>'


def _line(start: str, occurrence: int = 1) -> int:
    """Return the 1-based dashboard line that starts with `start`, indent ignored.

    The tests find lines in the file instead of pinning numbers, so editing the
    example's front matter or prose does not break them.
    """
    found = [number for number, text in enumerate(DASHBOARD_LINES, start=1) if text.lstrip().startswith(start)]
    return found[occurrence - 1]


def test_parse_report_matches_golden_payload() -> None:
    report = parse_report(SALES_REPORT_PATH)

    assert msgspec.json.decode(msgspec.json.encode(payload(report))) == SALES_PAYLOAD
    assert report.datasets == {"sales": SALES_REPORT_PATH.parent / "sales.csv"}
    assert report.theme is None


def test_parse_dashboard_front_matter() -> None:
    assert DASHBOARD.title == "Sales Dashboard"
    assert DASHBOARD.theme == "leaf0-crocus"
    assert DASHBOARD.toc
    assert set(DASHBOARD.datasets) == {"orders", "targets"}


def test_parse_dashboard_tags_nest_in_source_order() -> None:
    tags = [
        (type(block).__name__, block.line, block.name)
        for block in DASHBOARD.blocks
        if isinstance(block, Component | LayoutOpen | LayoutClose)
    ]

    assert tags == [
        ("LayoutOpen", _line("<FilterBar>"), "FilterBar"),
        ("Component", _line("<Dropdown name=year"), "Dropdown"),
        ("Component", _line("<Dropdown name=region"), "Dropdown"),
        ("LayoutClose", _line("</FilterBar>"), "FilterBar"),
        ("LayoutOpen", _line("<Grid", 1), "Grid"),
        ("Component", _line("<BigValue", 1), "BigValue"),
        ("Component", _line("<BigValue", 2), "BigValue"),
        ("Component", _line("<BigValue", 3), "BigValue"),
        ("Component", _line("<BigValue", 4), "BigValue"),
        ("LayoutClose", _line("</Grid>", 1), "Grid"),
        ("LayoutOpen", _line("<Grid", 2), "Grid"),
        ("Component", _line("<AreaChart"), "AreaChart"),
        ("Component", _line("<LineChart"), "LineChart"),
        ("LayoutClose", _line("</Grid>", 2), "Grid"),
        ("LayoutOpen", _line("<Grid", 3), "Grid"),
        ("Component", _line("<BarChart", 1), "BarChart"),
        ("Component", _line("<ECharts"), "ECharts"),
        ("Component", _line("<BarChart", 2), "BarChart"),
        ("LayoutClose", _line("</Grid>", 3), "Grid"),
        ("Component", _line("<DataTable"), "DataTable"),
    ]


@pytest.mark.parametrize(
    "expected",
    [
        pytest.param(LayoutOpen(_line("<Grid", 1), "Grid", {"cols": Literal("4")}), id="kpi_grid"),
        pytest.param(
            Component(
                _line("<Dropdown name=region"),
                "Dropdown",
                {
                    "name": Literal("region"),
                    "data": Expression("regions"),
                    "value": Literal("region"),
                    "title": Literal("Region"),
                },
                (
                    Component(
                        _line("<DropdownOption"),
                        "DropdownOption",
                        {"value": Literal("%"), "valueLabel": Literal("All regions")},
                    ),
                ),
            ),
            id="dropdown_with_option_child",
        ),
        pytest.param(
            Component(
                _line("<ECharts"),
                "ECharts",
                {
                    "config": Expression(
                        "{\n  title: { text: 'Channel share' },\n"
                        "  tooltip: { trigger: 'item' },\n"
                        "  series: [{ type: 'pie', radius: ['45%', '70%'], "
                        "data: by_channel }]\n}"
                    )
                },
            ),
            id="multi_line_echarts_config",
        ),
        pytest.param(
            Component(
                _line("<LineChart"),
                "LineChart",
                {
                    "data": Expression("revenue_vs_target"),
                    "x": Literal("month"),
                    "y": Expression("['revenue', 'target']"),
                    "title": Literal("Revenue against target"),
                    "yFmt": Literal("eur0k"),
                },
            ),
            id="bare_values_and_array_expression",
        ),
        pytest.param(
            Component(
                _line("<DataTable"),
                "DataTable",
                {
                    "data": Expression("top_customers"),
                },
                (
                    Component(
                        _line("<Column", 1),
                        "Column",
                        {"id": Literal("customer"), "title": Literal("Customer")},
                    ),
                    Component(
                        _line("<Column", 2),
                        "Column",
                        {"id": Literal("orders"), "title": Literal("Orders")},
                    ),
                    Component(
                        _line("<Column", 3),
                        "Column",
                        {"id": Literal("units"), "title": Literal("Units")},
                    ),
                    Component(
                        _line("<Column", 4),
                        "Column",
                        {
                            "id": Literal("revenue"),
                            "title": Literal("Revenue"),
                            "fmt": Literal("eur"),
                        },
                    ),
                    Component(
                        _line("<Column", 5),
                        "Column",
                        {
                            "id": Literal("margin"),
                            "title": Literal("Margin"),
                            "fmt": Literal("pct1"),
                        },
                    ),
                ),
            ),
            id="data_table_with_indented_columns",
        ),
    ],
)
def test_parse_dashboard_block(expected: Block) -> None:
    assert expected in DASHBOARD.blocks


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        pytest.param("", Report("notes", {}, ()), id="empty_file"),
        pytest.param(
            "# Notes\n\nSome *text*.\n",
            Report(
                "notes",
                {},
                (Markup(1, "<h1>Notes</h1>\n<p>Some <em>text</em>.</p>\n"),),
            ),
            id="no_front_matter_merges_markup_and_titles_from_stem",
        ),
        pytest.param(
            "---\n---\n# Notes\n",
            Report("notes", {}, (Markup(3, "<h1>Notes</h1>\n"),)),
            id="empty_front_matter",
        ),
        pytest.param(
            "---\ntitle: Q3\ndata:\n  sales: ./sales.csv\n"
            "  costs: /data/costs.parquet\n---\n```sql revenue\nSELECT 1\n```\n",
            Report(
                "Q3",
                {
                    "sales": Path("reports") / "sales.csv",
                    "costs": Path("/data/costs.parquet"),
                },
                (SqlCell(7, "revenue", "SELECT 1\n"),),
            ),
            id="front_matter_title_data_and_sql_line",
        ),
        pytest.param(
            "```js total\nrows.length\n```\n",
            Report("notes", {}, (JsCell(1, "total", "rows.length\n"),)),
            id="js_cell",
        ),
        pytest.param(
            "```python\nprint(1)\n```\n",
            Report(
                "notes",
                {},
                (
                    Markup(
                        1,
                        '<pre><code class="language-python">print(1)\n</code></pre>\n',
                    ),
                ),
            ),
            id="other_fence_stays_markup",
        ),
        pytest.param(
            "- item\n\n  ```sql x\n  s\n  ```\n",
            Report(
                "notes",
                {},
                (
                    Markup(
                        1,
                        '<ul>\n<li>\n<p>item</p>\n<pre><code class="language-sql">s\n</code></pre>\n</li>\n</ul>\n',
                    ),
                ),
            ),
            id="nested_sql_fence_stays_markup",
        ),
        pytest.param(
            "Intro\n\n<DataTable data={rows} search />\n\nOutro\n",
            Report(
                "notes",
                {},
                (
                    Markup(1, "<p>Intro</p>\n"),
                    Component(
                        3,
                        "DataTable",
                        {"data": Expression("rows"), "search": Literal("true")},
                    ),
                    Markup(5, "<p>Outro</p>\n"),
                ),
            ),
            id="component_html_block_between_markup",
        ),
        pytest.param(
            "# Prodaja čez leto €\n\n<BigValue data={total} value=x />\n\n```js total\n1\n```\n",
            Report(
                "notes",
                {},
                (
                    Markup(1, "<h1>Prodaja čez leto €</h1>\n"),
                    Component(
                        3,
                        "BigValue",
                        {"data": Expression("total"), "value": Literal("x")},
                    ),
                    JsCell(5, "total", "1\n"),
                ),
            ),
            id="non_ascii_text_keeps_lines",
        ),
        pytest.param(
            "See [docs][1] | a |\n\n---\n\n[1]: https://example.com\n\n<DataTable />\n",
            Report(
                "notes",
                {},
                (
                    Markup(
                        1,
                        '<p>See <a href="https://example.com">docs</a> | a |</p>\n<hr />\n',
                    ),
                    Component(7, "DataTable", {}),
                ),
            ),
            id="markup_run_keeps_reference_definitions_and_rules",
        ),
        pytest.param(
            "<BigValue\n  data={a + b}\n  title='EUR'\n/>\n",
            Report(
                "notes",
                {},
                (
                    Component(
                        1,
                        "BigValue",
                        {"data": Expression("a + b"), "title": Literal("EUR")},
                    ),
                ),
            ),
            id="multi_line_tag_in_paragraph",
        ),
        pytest.param(
            "<div>x</div>\n",
            Report("notes", {}, (Markup(1, "<div>x</div>\n"),)),
            id="html_block_stays_markup",
        ),
        pytest.param(
            "# Sales\n\nRevenue was <Value data={kpis} column=revenue fmt=eur /> "
            "in *2026*, <Delta data={kpis} column=growth fmt=pct1 /> on last year.\n",
            Report(
                "notes",
                {},
                (
                    Markup(
                        1,
                        f"<h1>Sales</h1>\n<p>Revenue was {SLOT} in <em>2026</em>, {SLOT} on last year.</p>\n",
                    ),
                    Component(
                        3,
                        "Value",
                        {
                            "data": Expression("kpis"),
                            "column": Literal("revenue"),
                            "fmt": Literal("eur"),
                        },
                        inline=True,
                    ),
                    Component(
                        3,
                        "Delta",
                        {
                            "data": Expression("kpis"),
                            "column": Literal("growth"),
                            "fmt": Literal("pct1"),
                        },
                        inline=True,
                    ),
                ),
            ),
            id="inline_components_fill_slots_in_text",
        ),
        pytest.param(
            "<Value data={kpis} column=revenue /> was the revenue.\n",
            Report(
                "notes",
                {},
                (
                    Markup(
                        1,
                        f"<p>{SLOT} was the revenue.</p>\n",
                    ),
                    Component(
                        1,
                        "Value",
                        {"data": Expression("kpis"), "column": Literal("revenue")},
                        inline=True,
                    ),
                ),
            ),
            id="text_that_starts_with_an_inline_component",
        ),
        pytest.param(
            "<Alert status=info>\nStock is **low**.\n</Alert>\n\n"
            "<LinkButton url='https://example.com'>Reorder</LinkButton>\n",
            Report(
                "notes",
                {},
                (
                    LayoutOpen(1, "Alert", {"status": Literal("info")}),
                    Markup(2, "<p>Stock is <strong>low</strong>.</p>\n"),
                    LayoutClose(3, "Alert"),
                    LayoutOpen(5, "LinkButton", {"url": Literal("https://example.com")}),
                    Markup(5, "<p>Reorder</p>\n"),
                    LayoutClose(5, "LinkButton"),
                ),
            ),
            id="text_inside_layout_tags_renders_as_markdown",
        ),
        pytest.param(
            "---\ntheme: corporate\n---\n",
            Report("notes", {}, (), theme="corporate"),
            id="front_matter_theme",
        ),
        pytest.param(
            "---\ntoc: true\n---\n",
            Report("notes", {}, (), toc=True),
            id="front_matter_toc_on",
        ),
        pytest.param(
            "---\ntoc: no\n---\n",
            Report("notes", {}, (), toc=False),
            id="front_matter_toc_off_yaml_word",
        ),
        pytest.param(
            '<Grid cols="2">\n\n<Grid>\n\nSome *text*.\n\n<DataTable />\n\n</Grid>\n\n</Grid>\n',
            Report(
                "notes",
                {},
                (
                    LayoutOpen(1, "Grid", {"cols": Literal("2")}),
                    LayoutOpen(3, "Grid", {}),
                    Markup(5, "<p>Some <em>text</em>.</p>\n"),
                    Component(7, "DataTable", {}),
                    LayoutClose(9, "Grid"),
                    LayoutClose(11, "Grid"),
                ),
            ),
            id="nested_layouts_across_blocks_with_markup_inside",
        ),
        pytest.param(
            "Intro\n\n<Grid cols=2>\n<BigValue data={a} />\n\n  <BigValue\n    data={b}\n  />\n</Grid>\n",
            Report(
                "notes",
                {},
                (
                    Markup(1, "<p>Intro</p>\n"),
                    LayoutOpen(3, "Grid", {"cols": Literal("2")}),
                    Component(4, "BigValue", {"data": Expression("a")}),
                    Component(6, "BigValue", {"data": Expression("b")}),
                    LayoutClose(9, "Grid"),
                ),
            ),
            id="several_tags_in_one_block_and_multi_line_tag",
        ),
        pytest.param(
            "<DataTable data={rows}>\n  <Column id=month />\n\n  <Column id=total fmt=eur />\n</DataTable>\n",
            Report(
                "notes",
                {},
                (
                    Component(
                        1,
                        "DataTable",
                        {"data": Expression("rows")},
                        (
                            Component(2, "Column", {"id": Literal("month")}),
                            Component(
                                4,
                                "Column",
                                {"id": Literal("total"), "fmt": Literal("eur")},
                            ),
                        ),
                    ),
                ),
            ),
            id="indented_children_across_blocks",
        ),
    ],
)
def test_parse_text(text: str, expected: Report) -> None:
    assert parse_text(text, NOTES_PATH) == expected


@pytest.mark.parametrize(
    ("text", "line", "message"),
    [
        pytest.param("---\ntitle: x\n", 1, "no closing '---'", id="front_matter_not_closed"),
        pytest.param(
            "Intro\n\nSee <BigValue data={kpis} value=revenue /> here\n",
            3,
            "<BigValue> cannot sit inside text; put it on its own line. Inside text: <Sparkline>, <Value>, <Delta>",
            id="block_component_inside_text",
        ),
        pytest.param(
            "Revenue <Value data={kpis}>x</Value> here\n",
            1,
            "<Value> inside text must end with '/>'",
            id="inline_component_with_closing_tag",
        ),
        pytest.param(
            "Revenue <Vlaue data={kpis} /> here\n",
            1,
            "unknown component <Vlaue>; did you mean <Value>?",
            id="unknown_inline_component",
        ),
        pytest.param("---\ntitle: x\n\tdata: y\n---\n", 3, "invalid YAML", id="invalid_yaml"),
        pytest.param("---\n- title\n---\n", 2, "must be a mapping", id="front_matter_not_mapping"),
        pytest.param("---\ntitle: 3\n---\n", 2, "title must be", id="title_not_string"),
        pytest.param(
            "---\ntitle: x\nauthor: me\n---\n",
            3,
            "unknown front matter key 'author'",
            id="unknown_key",
        ),
        pytest.param(
            "---\ndata:\nsales: ./sales.csv\n---\n",
            2,
            "data must map table names",
            id="data_not_mapping",
        ),
        pytest.param(
            "---\ndata:\n  sales: 3\n---\n",
            3,
            "data path must be",
            id="path_not_string",
        ),
        pytest.param(
            "---\ndata:\n  a: x.csv\n  a: y.csv\n---\n",
            4,
            "duplicate table name 'a'",
            id="duplicate_table_name",
        ),
        pytest.param(
            "```sql\nSELECT 1\n```\n",
            1,
            "sql fence needs one cell name",
            id="sql_no_name",
        ),
        pytest.param(
            "Intro\n\n```js a b\n1\n```\n",
            3,
            "js fence needs one cell name",
            id="js_two_names",
        ),
        pytest.param(
            "---\ntitle: T\n---\nIntro\n\n<DataTable data={rows />\n",
            6,
            "cannot parse <DataTable> near",
            id="malformed_tag_after_front_matter",
        ),
        pytest.param(
            "```sql a\nSELECT 1\n```\n\n```js a\n1\n```\n",
            5,
            "cell name 'a' is already used on line 1",
            id="duplicate_cell_name",
        ),
        pytest.param(
            "---\ntitle: x\ntheme: [a]\n---\n",
            3,
            "theme must be a string",
            id="theme_not_string",
        ),
        pytest.param(
            "---\ntitle: x\ntoc: maybe\n---\n",
            3,
            "toc must be true or false",
            id="toc_not_boolean",
        ),
        pytest.param(
            "Intro\n\n```js inputs\n1\n```\n",
            3,
            "cell name 'inputs' is reserved",
            id="reserved_cell_name",
        ),
        pytest.param("Intro\n\n</Grid>\n", 3, "</Grid> has no opening <Grid>", id="stray_close"),
        pytest.param(
            "<Grid>\n\n<DataTable />\n\nText\n",
            1,
            "<Grid> has no closing </Grid>",
            id="unclosed_layout",
        ),
        pytest.param(
            "Intro\n\n<Gird cols=2>\n\n</Gird>\n",
            3,
            "unknown component <Gird>; did you mean <Grid>?",
            id="unknown_tag_name",
        ),
        pytest.param(
            "Intro\n\n<Column id=month />\n",
            3,
            "<Column> must be inside <DataTable>",
            id="child_outside_parent",
        ),
        pytest.param(
            "<DataTable data={rows}>\n\nSome text.\n\n</DataTable>\n",
            3,
            "<DataTable> on line 1 holds only <Column> tags",
            id="markup_inside_parent",
        ),
        pytest.param(
            "<Grid>\n<DataTable data={rows />\n</Grid>\n",
            2,
            "cannot parse <DataTable> near",
            id="malformed_tag_in_block_keeps_its_line",
        ),
    ],
)
def test_parse_text_rejects(text: str, line: int, message: str) -> None:
    with pytest.raises(DocumentError, match=message) as caught:
        parse_text(text, NOTES_PATH)

    assert caught.value.line == line
    assert caught.value.path == NOTES_PATH
    assert str(caught.value).startswith(f"{NOTES_PATH}:{line}: ")
