from pathlib import Path

import msgspec
import pytest

from leaf0.checks import Problem, check_report, themes_in
from leaf0.datasets import build_database
from leaf0.document import parse_report
from leaf0.report import (
    Component,
    Expression,
    LayoutClose,
    LayoutOpen,
    Literal,
    SqlCell,
)
lazy from leaf0.report import Attr, Block, Report

SALES = parse_report(Path(__file__).parents[3] / "examples" / "sales" / "report.md")
DATABASE = build_database(SALES.datasets)
REVENUE_SQL = "SELECT month, SUM(amount) AS total FROM sales GROUP BY month\n"
THEMES = frozenset({"corporate", "dark"})


def _with(*blocks: Block) -> Report:
    return msgspec.structs.replace(SALES, blocks=SALES.blocks + blocks)


CHART = {
    "data": Expression("revenue"),
    "x": Literal("month"),
    "y": Literal("total"),
}


TABLE = {"data": Expression("revenue")}


def _chart(**attrs: Attr) -> Component:
    return Component(30, "BarChart", {**CHART, **attrs})


@pytest.mark.parametrize(
    ("report", "expected"),
    [
        pytest.param(SALES, (), id="sound_report"),
        pytest.param(
            _with(SqlCell(30, "bad", "SELECT price FROM sales\n")),
            (Problem(30, "SQL cell 'bad': no such column: price"),),
            id="sql_unknown_column",
        ),
        pytest.param(
            _with(SqlCell(30, "two", "SELECT 1; SELECT 2\n")),
            (Problem(30, "SQL cell 'two': You can only execute one statement at a time."),),
            id="sql_two_statements",
        ),
        pytest.param(
            _with(SqlCell(30, "byYear", "SELECT * FROM sales WHERE month > :year\n")),
            (Problem(30, "SQL cell 'byYear' uses :year, but no input has it"),),
            id="sql_parameter_without_input",
        ),
        pytest.param(
            _with(
                Component(
                    30,
                    "Dropdown",
                    {"name": Expression("regions"), "data": Expression("regions")},
                ),
                SqlCell(32, "byYear", "SELECT * FROM sales WHERE month > :year\n"),
            ),
            (
                Problem(30, "<Dropdown> name={regions} must be a literal input name"),
                Problem(32, "SQL cell 'byYear' uses :year, but no input has it"),
            ),
            id="input_name_expression_declares_no_input",
        ),
        pytest.param(
            _with(
                _chart(brush=Literal("period")),
                SqlCell(
                    32,
                    "selected",
                    "SELECT * FROM sales WHERE month BETWEEN :period_start AND :period_end\n",
                ),
            ),
            (),
            id="brush_declares_range_parameters",
        ),
        pytest.param(
            _with(
                _chart(brush=Literal("period")),
                SqlCell(32, "selected", "SELECT * FROM sales WHERE month > :period\n"),
            ),
            (Problem(32, "SQL cell 'selected' uses :period, but no input has it"),),
            id="brush_has_no_plain_parameter",
        ),
        pytest.param(
            _with(_chart(brush=Literal("time-frame"))),
            (
                Problem(
                    30,
                    "<BarChart> brush='time-frame' must be a name of letters, digits and _",
                ),
            ),
            id="brush_name_not_an_identifier",
        ),
        pytest.param(
            _with(
                LayoutOpen(30, "Grid", {}),
                LayoutOpen(32, "FilterBar", {}),
                LayoutClose(34, "FilterBar"),
                LayoutClose(36, "Grid"),
            ),
            (Problem(32, "<FilterBar> must be at the top level, not inside <Grid>"),),
            id="top_level_layout_nested",
        ),
        pytest.param(
            _with(LayoutOpen(30, "FilterBar", {}), LayoutClose(32, "FilterBar")),
            (),
            id="top_level_layout_at_top",
        ),
        pytest.param(
            _with(Component(30, "USMap", {"data": Expression("revenue")})),
            (Problem(30, "unknown component <USMap>"),),
            id="unknown_component",
        ),
        pytest.param(
            _with(_chart(yFormat=Literal("eur0k"), palette=Literal("blue"))),
            (
                Problem(30, "<BarChart> has no attribute 'yFormat'; did you mean 'yFmt'?"),
                Problem(30, "<BarChart> has no attribute 'palette'"),
            ),
            id="unknown_attributes_with_and_without_suggestion",
        ),
        pytest.param(
            _with(Component(30, "LineChart", {"data": Expression("revenue")})),
            (
                Problem(30, "<LineChart> needs attribute 'x'"),
                Problem(30, "<LineChart> needs attribute 'y'"),
            ),
            id="missing_required_attributes",
        ),
        pytest.param(
            _with(_chart(data=Literal("revenue"))),
            (
                Problem(
                    30,
                    "<BarChart> data='revenue' must be a query expression, as in data={revenue}",
                ),
            ),
            id="query_literal",
        ),
        pytest.param(
            _with(Component(30, "ECharts", {"config": Literal("pie")})),
            (
                Problem(
                    30,
                    "<ECharts> config='pie' must be an expression, as in config={{...}}",
                ),
            ),
            id="object_literal",
        ),
        pytest.param(
            _with(_chart(swapXY=Literal("yes"))),
            (Problem(30, "<BarChart> swapXY='yes' must be true or false"),),
            id="boolean_literal_not_true_or_false",
        ),
        pytest.param(
            _with(Component(30, "DataTable", {**TABLE, "rows": Literal("ten")})),
            (Problem(30, "<DataTable> rows='ten' must be a number"),),
            id="number_literal_not_numeric",
        ),
        pytest.param(
            _with(_chart(type=Literal("stack"))),
            (
                Problem(
                    30,
                    "<BarChart> type='stack' must be one of: stacked, grouped, stacked100",
                ),
            ),
            id="enum_literal_not_a_value",
        ),
        pytest.param(
            _with(
                SqlCell(30, "monthly", REVENUE_SQL),
                _chart(
                    data=Expression("monthly.slice(0, 3)"),
                    swapXY=Literal("true"),
                    type=Literal("grouped"),
                    title=Expression("inputs.region.label"),
                ),
                Component(
                    32,
                    "DataTable",
                    {**TABLE, "rows": Literal("2.5e1"), "search": Literal("false")},
                ),
                Component(33, "DataTable", {**TABLE, "rows": Literal("-.5")}),
            ),
            (),
            id="valid_literals_and_expressions_pass",
        ),
        pytest.param(
            _with(_chart(data=Expression(" revenu "))),
            (Problem(30, "<BarChart> data={revenu} is not a cell"),),
            id="expression_name_not_a_cell",
        ),
        pytest.param(
            _with(_chart(title=Expression("inputs"))),
            (),
            id="expression_inputs_is_in_scope",
        ),
        pytest.param(
            _with(
                Component(
                    30,
                    "DataTable",
                    {"data": Expression("revenue")},
                    (
                        Component(31, "Column", {"id": Literal("month")}),
                        Component(32, "Column", {"title": Expression("label")}),
                        Component(
                            33,
                            "Column",
                            {"id": Literal("total"), "align": Literal("mid")},
                        ),
                    ),
                ),
            ),
            (
                Problem(32, "<Column> title={label} is not a cell"),
                Problem(32, "<Column> needs attribute 'id'"),
                Problem(33, "<Column> align='mid' must be one of: left, center, right"),
            ),
            id="child_attributes",
        ),
        pytest.param(msgspec.structs.replace(SALES, theme="corporate"), (), id="known_theme"),
        pytest.param(
            msgspec.structs.replace(SALES, theme="retro"),
            (
                Problem(
                    1,
                    "theme 'retro' is not in the stylesheet; its themes: corporate, dark",
                ),
            ),
            id="unknown_theme",
        ),
        pytest.param(
            _with(
                LayoutOpen(30, "Grid", {"cols": Literal("2")}),
                LayoutClose(32, "Grid"),
            ),
            (),
            id="layout_literal_passes",
        ),
        pytest.param(
            _with(
                LayoutOpen(30, "Grid", {"cols": Expression("columns")}),
                LayoutClose(32, "Grid"),
            ),
            (
                Problem(
                    30,
                    "<Grid> cols={columns} must be a literal: a layout mounts before any cell runs",
                ),
            ),
            id="layout_expression",
        ),
        pytest.param(
            _with(
                LayoutOpen(30, "Grid", {"cols": Literal("7"), "colz": Literal("2")}),
                LayoutClose(32, "Grid"),
            ),
            (
                Problem(30, "<Grid> cols='7' must be one of: 1, 2, 3, 4, 5, 6"),
                Problem(30, "<Grid> has no attribute 'colz'; did you mean 'cols'?"),
            ),
            id="layout_attributes",
        ),
    ],
)
def test_check_report(report: Report, expected: tuple[Problem, ...]) -> None:
    assert check_report(report, DATABASE, THEMES) == expected


def test_check_report_without_stylesheet_themes() -> None:
    report = msgspec.structs.replace(SALES, theme="corporate")

    assert check_report(report, DATABASE, frozenset()) == (
        Problem(1, "theme 'corporate' is not in the stylesheet; its themes: none"),
    )


@pytest.mark.parametrize(
    ("css", "expected"),
    [
        pytest.param(
            ":root:has(input.theme-controller[value=corporate]:checked),"
            "[data-theme=corporate]{color-scheme:light}"
            "[data-theme=dark]{color-scheme:dark}",
            frozenset({"corporate", "dark"}),
            id="unquoted_selectors",
        ),
        pytest.param(
            "[data-theme=\"corporate\"] { color: red }\n[data-theme='dark'] {}",
            frozenset({"corporate", "dark"}),
            id="quoted_selectors",
        ),
        pytest.param(
            '.leaf0-component[data-component="Metric"] {}\n[data-theme] {}',
            frozenset(),
            id="no_theme_selectors",
        ),
    ],
)
def test_themes_in(css: str, expected: frozenset[str]) -> None:
    assert themes_in(css) == expected
