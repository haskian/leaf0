import pytest

from leaf0.report import Expression, Literal
from leaf0.tags import Element, TagError, TagKind, Text, parse_elements, starts_tag

SELF_CLOSING = TagKind.SELF_CLOSING
FIRST_LINE = 10


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        pytest.param(
            "<DataTable />",
            (Element(10, "DataTable", SELF_CLOSING),),
            id="no_attributes",
        ),
        pytest.param(
            '<Dropdown name="region" />',
            (Element(10, "Dropdown", SELF_CLOSING, {"name": Literal("region")}),),
            id="double_quoted",
        ),
        pytest.param(
            "<BigValue fmt='eur' />",
            (Element(10, "BigValue", SELF_CLOSING, {"fmt": Literal("eur")}),),
            id="single_quoted",
        ),
        pytest.param(
            '<BigValue title="it\'s fine" description="" />',
            (
                Element(
                    10,
                    "BigValue",
                    SELF_CLOSING,
                    {"title": Literal("it's fine"), "description": Literal("")},
                ),
            ),
            id="quoted_keeps_other_quotes_and_empty_value",
        ),
        pytest.param(
            "<DataTable data={ rows.filter(r => r.a > 1) } />",
            (
                Element(
                    10,
                    "DataTable",
                    SELF_CLOSING,
                    {"data": Expression("rows.filter(r => r.a > 1)")},
                ),
            ),
            id="expression_is_stripped_and_keeps_arrow",
        ),
        pytest.param(
            r"""<BigValue title={"}" + '{' + `}` + "\"}"} />""",
            (
                Element(
                    10,
                    "BigValue",
                    SELF_CLOSING,
                    {"title": Expression(r'''"}" + '{' + `}` + "\"}"''')},
                ),
            ),
            id="braces_and_escapes_inside_strings",
        ),
        pytest.param(
            "<LineChart data={revenue} x=a/b y={['a', 'b']} sort labels=false />",
            (
                Element(
                    10,
                    "LineChart",
                    SELF_CLOSING,
                    {
                        "data": Expression("revenue"),
                        "x": Literal("a/b"),
                        "y": Expression("['a', 'b']"),
                        "sort": Literal("true"),
                        "labels": Literal("false"),
                    },
                ),
            ),
            id="bare_values_flag_and_array_expression",
        ),
        pytest.param(
            "<ECharts config={{\n  title: { text: 'Share' },\n  series: [{ data: rows }]\n}} />",
            (
                Element(
                    10,
                    "ECharts",
                    SELF_CLOSING,
                    {"config": Expression("{\n  title: { text: 'Share' },\n  series: [{ data: rows }]\n}")},
                ),
            ),
            id="multi_line_object_expression",
        ),
        pytest.param(
            "<DataTable data={rows}>\n  <Column id=a />\n\n  <Column id=b />\n</DataTable>",
            (
                Element(
                    10,
                    "DataTable",
                    TagKind.PAIRED,
                    {"data": Expression("rows")},
                    (
                        Element(11, "Column", SELF_CLOSING, {"id": Literal("a")}),
                        Element(13, "Column", SELF_CLOSING, {"id": Literal("b")}),
                    ),
                    end_line=14,
                ),
            ),
            id="paired_with_indented_children",
        ),
        pytest.param(
            "<Grid cols=2>\n\n<BigValue\n  value=x\n/>\n",
            (
                Element(
                    10,
                    "Grid",
                    TagKind.UNCLOSED,
                    {"cols": Literal("2")},
                    (Element(12, "BigValue", SELF_CLOSING, {"value": Literal("x")}),),
                ),
            ),
            id="unclosed_holds_what_follows",
        ),
        pytest.param(
            "<!-- note -->\n<Grid></Grid>\n",
            (Element(11, "Grid", TagKind.PAIRED, end_line=11),),
            id="comment_skipped_and_pair_on_one_line",
        ),
        pytest.param("\n   \n", (), id="blank_text"),
        pytest.param(
            "<Alert status=warning>\n    Stock is **low**:\n      - reorder\n</Alert>",
            (
                Element(
                    10,
                    "Alert",
                    TagKind.PAIRED,
                    {"status": Literal("warning")},
                    (Text(11, "Stock is **low**:\n  - reorder"),),
                    end_line=13,
                ),
            ),
            id="text_inside_element_loses_shared_indentation",
        ),
        pytest.param(
            "<Tabs>\n<Tab label=One>Hello</Tab>\n</Tabs>",
            (
                Element(
                    10,
                    "Tabs",
                    TagKind.PAIRED,
                    children=(
                        Element(
                            11,
                            "Tab",
                            TagKind.PAIRED,
                            {"label": Literal("One")},
                            (Text(11, "Hello"),),
                            end_line=11,
                        ),
                    ),
                    end_line=12,
                ),
            ),
            id="text_inside_nested_element",
        ),
    ],
)
def test_parse_elements(text: str, expected: tuple[Element, ...]) -> None:
    elements = parse_elements(text.encode(), FIRST_LINE)

    assert elements == expected
    assert [list(element.attrs) for element in elements] == [list(element.attrs) for element in expected]


@pytest.mark.parametrize(
    ("text", "line", "message"),
    [
        pytest.param(
            "<DataTable data={rows}",
            10,
            "cannot parse <DataTable> before its end",
            id="no_tag_end",
        ),
        pytest.param(
            '<DataTable data="rows />',
            10,
            "cannot parse <DataTable> near '<DataTable data=\"rows />'",
            id="open_quote",
        ),
        pytest.param(
            "\n<DataTable data={ } />",
            11,
            "cannot parse <DataTable> near '={ }'",
            id="empty_expression",
        ),
        pytest.param(
            "<BigValue fmt=eur/>",
            10,
            "attribute 'fmt': write a space between its value and '/>'",
            id="bare_value_against_tag_end",
        ),
        pytest.param(
            '<DataTable a="1" a="2" />',
            10,
            "duplicate attribute 'a'",
            id="duplicate_attribute",
        ),
        pytest.param(
            "<Grid>\n\n</Grid>\n\n</Grid>",
            14,
            "</Grid> has no opening <Grid>",
            id="stray_closing_tag",
        ),
        pytest.param(
            "<DataTable /> more",
            10,
            "unexpected 'more': a tag block holds only tags",
            id="text_after_tag",
        ),
        pytest.param(
            "<Grid>\n{#if x}y{/if}\n</Grid>",
            11,
            "unexpected '{#if x}y{/if}': a tag block holds only tags",
            id="svelte_block_inside_element",
        ),
        pytest.param(
            "<Grid>\n<div>x</div>\n</Grid>",
            11,
            "<div> is HTML: a tag block holds only uppercase tags",
            id="lowercase_html_element",
        ),
        pytest.param(
            "<BigValue {...rest} />",
            10,
            "attribute {...rest} needs a name, as in name={value}",
            id="attribute_without_name",
        ),
        pytest.param(
            '<BigValue title="Total {year}" />',
            10,
            "attribute 'title' mixes quoted text and {...}; write title={`text ${value}`}",
            id="quoted_text_with_expression",
        ),
    ],
)
def test_parse_elements_rejects(text: str, line: int, message: str) -> None:
    with pytest.raises(TagError) as caught:
        parse_elements(text.encode(), FIRST_LINE)

    assert caught.value.line == line
    assert str(caught.value) == message


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        pytest.param("  <DataTable />", True, id="component"),
        pytest.param("</Grid>", True, id="closing"),
        pytest.param("<div>", False, id="html_tag"),
        pytest.param("</div>", False, id="html_closing_tag"),
        pytest.param("<Écran />", False, id="non_ascii_uppercase"),
        pytest.param("<!-- note -->", False, id="comment"),
        pytest.param("Grid", False, id="no_bracket"),
        pytest.param("<", False, id="bracket_only"),
        pytest.param("", False, id="empty"),
    ],
)
def test_starts_tag(text: str, *, expected: bool) -> None:
    assert starts_tag(text) is expected
