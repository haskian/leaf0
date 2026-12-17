"""
Report domain: the parsed form of a Markdown report.

These types become the JSON payload that the browser runtime reads. The runtime
types mirror that payload, and a golden example payload pins its exact shape.
"""

lazy from collections.abc import Mapping
lazy from pathlib import Path

import msgspec

# The runtime gives JavaScript cells and expressions the current input values under
# this name, so no cell can use it.
INPUTS_NAME = "inputs"


class Literal(msgspec.Struct, frozen=True, tag_field="kind", tag="literal"):
    """An attribute written as `name="value"` or `name=value`."""

    value: str  # the text between the quotes, or the bare word


class Expression(msgspec.Struct, frozen=True, tag_field="kind", tag="expression"):
    """An attribute written as `name={source}`, evaluated as JavaScript at run time."""

    source: str  # the JavaScript between the braces


type Attr = Literal | Expression


class Markup(msgspec.Struct, frozen=True, tag_field="kind", tag="markup"):
    """Rendered HTML of plain Markdown between cells and components."""

    line: int  # 1-based source line where the Markdown starts
    html: str  # the rendered HTML


class SqlCell(msgspec.Struct, frozen=True, tag_field="kind", tag="sql"):
    """A named SQL query, from a ```` ```sql name ```` fence."""

    line: int  # 1-based source line of the opening fence
    name: str  # the name that other cells and components use for the result
    sql: str  # the query text, as written


class JsCell(msgspec.Struct, frozen=True, tag_field="kind", tag="js"):
    """A named JavaScript expression, from a ```` ```js name ```` fence."""

    line: int  # 1-based source line of the opening fence
    name: str  # the name that other cells and components use for the value
    source: str  # the expression text, as written


class Component(msgspec.Struct, frozen=True, tag_field="kind", tag="component"):
    """
    A component tag such as `<LineChart data={revenue} x="month" />`.

    `children` holds option tags the component reads, such as `<Column>` inside
    `<DataTable>` or `<DropdownOption>` inside `<Dropdown>`. The component schema
    names which children each component accepts. An `inline` component sits in
    the text of the markup block before it, in the next free inline slot.
    """

    line: int  # 1-based source line of the tag
    name: str  # the tag name, such as `LineChart`
    attrs: Mapping[str, Attr]  # attribute values by attribute name
    children: tuple[Component, ...] = ()  # option tags, in source order
    inline: bool = False  # True when the tag sits inside a line of text


class LayoutOpen(msgspec.Struct, frozen=True, tag_field="kind", tag="layout-open"):
    """
    An opening layout tag such as `<Grid cols="4">`.

    The blocks up to the matching closing tag render inside the layout.
    """

    line: int  # 1-based source line of the tag
    name: str  # the tag name, such as `Grid`
    attrs: Mapping[str, Attr]  # attribute values by attribute name


class LayoutClose(msgspec.Struct, frozen=True, tag_field="kind", tag="layout-close"):
    """A closing layout tag such as `</Grid>`."""

    line: int  # 1-based source line of the tag
    name: str  # the tag name, such as `Grid`


type Block = Markup | SqlCell | JsCell | Component | LayoutOpen | LayoutClose


class Report(msgspec.Struct, frozen=True):
    """
    A whole report: title, data files by table name, and blocks in source order.

    Every `line` is 1-based in the source Markdown file, front matter included.
    """

    title: str  # the page and window title
    datasets: Mapping[str, Path]  # data file by table name
    blocks: tuple[Block, ...]  # the report body, in source order
    theme: str | None = None  # a daisyUI theme name; None follows the reader's light or dark preference
    toc: bool = False  # show a floating table of contents built from the headings
