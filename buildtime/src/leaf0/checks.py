"""
Build-time checks: catch report mistakes before a reader opens the page.

SQL runs through `EXPLAIN` against the same SQLite database the page embeds, so a
typo in a table or column name fails the build instead of the reader's browser.
"""

from contextlib import closing
import re
import sqlite3
lazy from collections.abc import Iterator, Sequence, Set as AbstractSet

import msgspec

from leaf0.report import (
    INPUTS_NAME,
    Component,
    Expression,
    JsCell,
    LayoutClose,
    LayoutOpen,
    Literal,
    SqlCell,
)
from leaf0.schema import AttrType, closest, load_schema, unknown_component
lazy from leaf0.report import Attr, Block, Report
lazy from leaf0.schema import AttrSpec, ComponentSpec, Schema

_IDENTIFIER = re.compile(r"[A-Za-z_$][\w$]*")
_NUMBER = re.compile(r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")
_BOOLEANS = frozenset({"true", "false"})
# SQL reads a range input `period` as `:period_start` and `:period_end`, as
# Evidence's DateRange exposes `inputs.period.start` and `inputs.period.end`.
_RANGE_SUFFIXES = ("_start", "_end")
_INPUT_TYPES = frozenset({AttrType.INPUT, AttrType.RANGE_INPUT})
# daisyUI compiles each theme to a `[data-theme=name]` selector, quoted or not.
_THEME_SELECTOR = re.compile(r"""\[data-theme=(["']?)([^"'\]\s]+)\1\]""")
# Report keeps no line for the front matter `theme` key, so a theme problem points
# at the opening `---` of the front matter.
_FRONT_MATTER_LINE = 1


class Problem(msgspec.Struct, frozen=True):
    """One mistake in a report, at a 1-based line of its Markdown file."""

    line: int  # 1-based line in the Markdown file; the front matter maps to its opening `---`.
    message: str  # Says what is wrong, for the report author.


class _NullParameters(dict[str, None]):  # ruff: ignore[subclass-builtin]
    """
    Binds every named SQL parameter to NULL and records its name.

    It subclasses dict because sqlite3 reads named parameters only from a dict subclass.
    """

    def __missing__(self, name: str) -> None:
        """Record a parameter name that SQL asks for, with NULL as its value."""
        self[name] = None


def themes_in(css: str) -> frozenset[str]:
    """Find the theme names a stylesheet defines in its `[data-theme=name]` selectors."""
    return frozenset(match[2] for match in _THEME_SELECTOR.finditer(css))


def check_report(report: Report, database: bytes, themes: AbstractSet[str]) -> tuple[Problem, ...]:
    """
    Check the theme, SQL cells, components and layouts of a report.

    The check compares each component, child and layout with the component schema:
    known attributes, required attributes, and literal values that fit the attribute type.
    It runs SQL only through `EXPLAIN` on a copy of `database` in memory, so it changes no data.
    """
    schema = load_schema()
    # Bare-name expressions can name a cell or the input values.
    scope = {block.name for block in report.blocks if isinstance(block, SqlCell | JsCell)} | {INPUTS_NAME}
    inputs = _inputs(report.blocks, schema)
    problems = _check_theme(report.theme, themes)
    problems.extend(_check_nesting(report.blocks, schema))
    with closing(sqlite3.connect(":memory:")) as connection:
        connection.deserialize(database)
        for block in report.blocks:
            if isinstance(block, SqlCell):
                problems.extend(_check_sql(connection, block, inputs))
            elif isinstance(block, Component | LayoutOpen):
                problems.extend(_check_tag(block, schema, scope))
    return tuple(problems)


def _inputs(blocks: Sequence[Block], schema: Schema) -> set[str]:
    """Collect the SQL parameter names that the input components of a report give."""
    parameters: set[str] = set()
    for block in blocks:
        if isinstance(block, Component) and block.name in schema.components:
            parameters.update(_input_parameters(block, schema.components[block.name]))
    return parameters


def _input_parameters(component: Component, spec: ComponentSpec) -> Iterator[str]:
    """Yield the SQL parameter names that one input component gives."""
    for name, attr in component.attrs.items():
        attr_spec = spec.attrs.get(name)
        if attr_spec is None or not isinstance(attr, Literal):
            continue
        if attr_spec.type is AttrType.INPUT:
            yield attr.value
        elif attr_spec.type is AttrType.RANGE_INPUT:
            yield from (attr.value + suffix for suffix in _RANGE_SUFFIXES)


def _check_nesting(blocks: Sequence[Block], schema: Schema) -> Iterator[Problem]:
    """Find each top-level layout that sits inside another layout."""
    open_layouts: list[str] = []
    for block in blocks:
        if isinstance(block, LayoutOpen):
            spec = schema.components.get(block.name)
            if spec is not None and spec.top_level and open_layouts:
                yield Problem(
                    block.line,
                    f"<{block.name}> must be at the top level, not inside <{open_layouts[-1]}>",
                )
            open_layouts.append(block.name)
        elif isinstance(block, LayoutClose) and open_layouts:
            open_layouts.pop()


def _check_theme(theme: str | None, themes: AbstractSet[str]) -> list[Problem]:
    """Check that the stylesheet defines the theme a report asks for."""
    if theme is None or theme in themes:
        return []
    available = ", ".join(sorted(themes)) or "none"
    message = f"theme {theme!r} is not in the stylesheet; its themes: {available}"
    return [Problem(_FRONT_MATTER_LINE, message)]


def _check_sql(connection: sqlite3.Connection, cell: SqlCell, inputs: AbstractSet[str]) -> list[Problem]:
    """Check that a SQL cell compiles and that an input gives each of its parameters."""
    parameters = _NullParameters()
    try:
        connection.execute(f"EXPLAIN {cell.sql}", parameters)
    except sqlite3.Error as error:
        return [Problem(cell.line, f"SQL cell {cell.name!r}: {error}")]
    return [
        Problem(cell.line, f"SQL cell {cell.name!r} uses :{name}, but no input has it")
        for name in parameters
        if name not in inputs
    ]


def _check_tag(block: Component | LayoutOpen, schema: Schema, scope: AbstractSet[str]) -> Iterator[Problem]:
    """Check a component and its children, or a layout, against the schema."""
    spec = schema.components.get(block.name)
    if spec is None:
        yield Problem(block.line, unknown_component(block.name, schema))
        return
    for name, attr in block.attrs.items():
        message = _attr_problem(block, name, attr, spec, scope)
        if message is not None:
            yield Problem(block.line, f"<{block.name}> {message}")
    for name, attr_spec in spec.attrs.items():
        if attr_spec.required and name not in block.attrs:
            yield Problem(block.line, f"<{block.name}> needs attribute {name!r}")
    if isinstance(block, Component):
        for child in block.children:
            yield from _check_tag(child, schema, scope)


def _attr_problem(
    block: Component | LayoutOpen,
    name: str,
    attr: Attr,
    spec: ComponentSpec,
    scope: AbstractSet[str],
) -> str | None:
    """Describe what is wrong with one attribute of a tag; None when it is correct."""
    attr_spec = spec.attrs.get(name)
    if attr_spec is None:
        match = closest(name, spec.attrs)
        hint = "" if match is None else f"; did you mean {match!r}?"
        return f"has no attribute {name!r}{hint}"
    match attr:
        case Literal(value=value):
            return _literal_problem(name, value, attr_spec)
        case Expression() if attr_spec.type in _INPUT_TYPES:
            return f"{name}={{{attr.source}}} must be a literal input name"
        case Expression() if isinstance(block, LayoutOpen):
            return f"{name}={{{attr.source}}} must be a literal: a layout mounts before any cell runs"
        case Expression(source=source):
            # A bare name must name a cell; other expressions are JavaScript that
            # only the browser can judge.
            name_only = source.strip()
            if _IDENTIFIER.fullmatch(name_only) and name_only not in scope:
                return f"{name}={{{name_only}}} is not a cell"
            return None


def _literal_problem(name: str, value: str, attr_spec: AttrSpec) -> str | None:
    """Describe why a literal value does not fit its attribute type; None when it fits."""
    shown = f"{name}={value!r}"
    problems: dict[AttrType, str | None] = {
        AttrType.QUERY: f"{shown} must be a query expression, as in {name}={{{value}}}",
        AttrType.OBJECT: f"{shown} must be an expression, as in {name}={{{{...}}}}",
        AttrType.BOOLEAN: None if value in _BOOLEANS else f"{shown} must be true or false",
        AttrType.NUMBER: None if _NUMBER.fullmatch(value) else f"{shown} must be a number",
        AttrType.ENUM: None if value in attr_spec.values else f"{shown} must be one of: {', '.join(attr_spec.values)}",
    }
    name_problem = f"{shown} must be a name of letters, digits and _"
    for input_type in _INPUT_TYPES:
        problems[input_type] = None if value.isidentifier() else name_problem
    return problems.get(attr_spec.type)
