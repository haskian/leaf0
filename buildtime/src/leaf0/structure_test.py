import pytest

from leaf0.report import (
    Component,
    Expression,
    LayoutClose,
    LayoutOpen,
    Literal,
    Markup,
    SqlCell,
)
from leaf0.schema import load_schema
from leaf0.structure import StructureError, fold
from leaf0.tags import Element, TagKind, Text
lazy from leaf0.report import Block

SCHEMA = load_schema()


def _render(text: str) -> str:
    # Stands in for the Markdown renderer: one paragraph per text.
    return f"<p>{text}</p>\n"


SELF_CLOSING = TagKind.SELF_CLOSING
PAIRED = TagKind.PAIRED
UNCLOSED = TagKind.UNCLOSED

INTRO = Markup(1, "<h1>Sales performance</h1>\n")
REVENUE = SqlCell(3, "revenue", "SELECT month, SUM(amount) AS total FROM sales\n")
CHART_ATTRS = {
    "data": Expression("revenue"),
    "x": Literal("month"),
    "y": Literal("total"),
    "yFmt": Literal("eur0k"),
}
TABLE_ATTRS = {"data": Expression("revenue")}
DROPDOWN_ATTRS = {"name": Literal("region"), "data": Expression("regions")}
MONTH = Element(11, "Column", SELF_CLOSING, {"id": Literal("month")})
TOTAL = Element(12, "Column", SELF_CLOSING, {"id": Literal("total"), "fmt": Literal("eur")})
TARGET = Element(
    11,
    "ReferenceLine",
    SELF_CLOSING,
    {"y": Literal("250000"), "label": Literal("Target")},
)


@pytest.mark.parametrize(
    ("elements", "blocks", "expected"),
    [
        pytest.param(
            (Element(7, "LineChart", SELF_CLOSING, CHART_ATTRS),),
            (INTRO, REVENUE),
            (INTRO, REVENUE, Component(7, "LineChart", CHART_ATTRS)),
            id="self_closing_component_after_blocks",
        ),
        pytest.param(
            (
                Element(
                    2,
                    "Grid",
                    PAIRED,
                    {"cols": Literal("2")},
                    (Element(7, "LineChart", SELF_CLOSING, CHART_ATTRS),),
                    end_line=9,
                ),
            ),
            (INTRO, REVENUE),
            (
                INTRO,
                LayoutOpen(2, "Grid", {"cols": Literal("2")}),
                REVENUE,
                Component(7, "LineChart", CHART_ATTRS),
                LayoutClose(9, "Grid"),
            ),
            id="layout_holds_blocks_and_components",
        ),
        pytest.param(
            (Element(10, "DataTable", PAIRED, TABLE_ATTRS, (MONTH, TOTAL), 13),),
            (INTRO, REVENUE),
            (
                INTRO,
                REVENUE,
                Component(
                    10,
                    "DataTable",
                    TABLE_ATTRS,
                    (
                        Component(11, "Column", MONTH.attrs),
                        Component(12, "Column", TOTAL.attrs),
                    ),
                ),
            ),
            id="parent_folds_children",
        ),
        pytest.param(
            (Element(5, "Dropdown", PAIRED, DROPDOWN_ATTRS, end_line=6),),
            (),
            (Component(5, "Dropdown", DROPDOWN_ATTRS),),
            id="parent_without_children",
        ),
        pytest.param(
            (Element(10, "LineChart", PAIRED, CHART_ATTRS, (TARGET,), 12),),
            (INTRO, REVENUE),
            (
                INTRO,
                REVENUE,
                Component(
                    10,
                    "LineChart",
                    CHART_ATTRS,
                    (Component(11, "ReferenceLine", TARGET.attrs),),
                ),
            ),
            id="chart_folds_annotations",
        ),
        pytest.param(
            (
                Element(
                    5,
                    "Tabs",
                    PAIRED,
                    children=(
                        Element(
                            6,
                            "Tab",
                            PAIRED,
                            {"label": Literal("Trend")},
                            (Element(7, "LineChart", SELF_CLOSING, CHART_ATTRS),),
                            end_line=9,
                        ),
                        Element(
                            10,
                            "Tab",
                            PAIRED,
                            {"label": Literal("Notes")},
                            (Text(11, "Revenue *rose*."),),
                            end_line=12,
                        ),
                    ),
                    end_line=13,
                ),
            ),
            (INTRO, REVENUE, Markup(8, "<p>Prose in the tab</p>\n")),
            (
                INTRO,
                REVENUE,
                LayoutOpen(5, "Tabs", {}),
                LayoutOpen(6, "Tab", {"label": Literal("Trend")}),
                Component(7, "LineChart", CHART_ATTRS),
                Markup(8, "<p>Prose in the tab</p>\n"),
                LayoutClose(9, "Tab"),
                LayoutOpen(10, "Tab", {"label": Literal("Notes")}),
                Markup(11, "<p>Revenue *rose*.</p>\n"),
                LayoutClose(12, "Tab"),
                LayoutClose(13, "Tabs"),
            ),
            id="tabs_hold_tabs_and_tabs_hold_blocks_and_text",
        ),
    ],
)
def test_fold(
    elements: tuple[Element, ...],
    blocks: tuple[Block, ...],
    expected: tuple[Block, ...],
) -> None:
    assert fold(elements, blocks, SCHEMA, _render) == expected


@pytest.mark.parametrize(
    ("elements", "line", "message"),
    [
        pytest.param(
            (Element(5, "Gird", PAIRED, end_line=7),),
            5,
            "unknown component <Gird>; did you mean <Grid>?",
            id="unknown_name_with_suggestion",
        ),
        pytest.param(
            (Element(5, "USMap", SELF_CLOSING),),
            5,
            "unknown component <USMap>",
            id="unknown_name_without_suggestion",
        ),
        pytest.param(
            (MONTH,),
            11,
            "<Column> must be inside <DataTable>",
            id="child_at_top_level",
        ),
        pytest.param(
            (Element(2, "Grid", PAIRED, children=(MONTH,), end_line=20),),
            11,
            "<Column> must be inside <DataTable>",
            id="child_inside_layout",
        ),
        pytest.param(
            (TARGET,),
            11,
            "<ReferenceLine> must be inside <LineChart>, <AreaChart>, <BarChart>, <ScatterPlot> or <BubbleChart>",
            id="child_of_several_parents_at_top_level",
        ),
        pytest.param(
            (Element(5, "Tab", PAIRED, {"label": Literal("A")}, end_line=7),),
            5,
            "<Tab> must be inside <Tabs>",
            id="child_layout_at_top_level",
        ),
        pytest.param(
            (
                Element(
                    5,
                    "Grid",
                    PAIRED,
                    children=(Element(6, "Tab", PAIRED, {"label": Literal("A")}, end_line=7),),
                    end_line=8,
                ),
            ),
            6,
            "<Tab> must be inside <Tabs>",
            id="child_layout_in_another_layout",
        ),
        pytest.param(
            (
                Element(
                    5,
                    "Tabs",
                    PAIRED,
                    children=(Element(6, "Grid", PAIRED, end_line=7),),
                    end_line=8,
                ),
            ),
            6,
            "<Grid> cannot be inside <Tabs>; it holds only <Tab>",
            id="parent_layout_holds_only_its_children",
        ),
        pytest.param(
            (Element(5, "Tabs", PAIRED, children=(Text(6, "Hi"),), end_line=8),),
            6,
            "text cannot be inside <Tabs>; it holds only <Tab>",
            id="text_in_parent_layout",
        ),
        pytest.param(
            (Element(1, "Tabs", PAIRED, end_line=8),),
            3,
            "text cannot be inside <Tabs>; it holds only <Tab>",
            id="block_in_parent_layout_outside_its_children",
        ),
        pytest.param(
            (Element(10, "DataTable", PAIRED, TABLE_ATTRS, (Text(11, "x"),), 12),),
            11,
            "text cannot be inside <DataTable>; it holds only <Column>",
            id="text_in_parent_component",
        ),
        pytest.param(
            (Element(10, "Histogram", PAIRED, TABLE_ATTRS, (TARGET,), 12),),
            10,
            "<Histogram> takes no child tags; end it with '/>'",
            id="annotation_in_chart_without_annotations",
        ),
        pytest.param(
            (Element(5, "Grid", SELF_CLOSING, {"cols": Literal("2")}),),
            5,
            "<Grid> is a layout: put blocks between <Grid> and </Grid>",
            id="self_closing_layout",
        ),
        pytest.param(
            (Element(5, "Grid", UNCLOSED, {"cols": Literal("2")}),),
            5,
            "<Grid> has no closing </Grid>",
            id="unclosed_layout",
        ),
        pytest.param(
            (Element(7, "BigValue", UNCLOSED, {"value": Literal("total")}),),
            7,
            "<BigValue> takes no child tags; end it with '/>'",
            id="opening_tag_of_component_without_children",
        ),
        pytest.param(
            (Element(10, "DataTable", UNCLOSED, TABLE_ATTRS, (MONTH, TOTAL)),),
            10,
            "<DataTable> has no closing </DataTable>",
            id="unclosed_parent",
        ),
        pytest.param(
            (Element(2, "DataTable", PAIRED, TABLE_ATTRS, (MONTH,), 13),),
            3,
            "<DataTable> on line 2 holds only <Column> tags; close it with </DataTable> first",
            id="block_inside_parent",
        ),
        pytest.param(
            (Element(5, "Dropdown", PAIRED, DROPDOWN_ATTRS, (MONTH,), 13),),
            11,
            "<Column> cannot be inside <Dropdown>; it holds only <DropdownOption>",
            id="wrong_child",
        ),
        pytest.param(
            (
                Element(
                    10,
                    "DataTable",
                    PAIRED,
                    TABLE_ATTRS,
                    (Element(11, "Colum", SELF_CLOSING),),
                    13,
                ),
            ),
            11,
            "unknown component <Colum>; did you mean <Column>?",
            id="unknown_child",
        ),
        pytest.param(
            (
                Element(
                    10,
                    "DataTable",
                    PAIRED,
                    TABLE_ATTRS,
                    (Element(11, "Column", PAIRED, {"id": Literal("a")}, (), 11),),
                    13,
                ),
            ),
            11,
            "<Column> takes no child tags; end it with '/>'",
            id="child_with_closing_tag",
        ),
    ],
)
def test_fold_rejects(elements: tuple[Element, ...], line: int, message: str) -> None:
    with pytest.raises(StructureError) as caught:
        fold(elements, (INTRO, REVENUE), SCHEMA, _render)

    assert caught.value.line == line
    assert str(caught.value) == message
