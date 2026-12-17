"""
Component schema: the tags a report can use, and their attributes.

The runtime components own the schema JSON: it is the single source of truth.
The JavaScript build copies it into the package assets, and this module reads it from there.
"""

import difflib
from enum import Enum, StrEnum
from functools import cache
lazy from collections.abc import Iterable, Mapping

import msgspec

from leaf0.bundle import asset_text

type JsonScalar = str | int | float | bool | None


class SchemaError(ValueError):
    """A component schema that does not have the expected shape."""


class AttrType(StrEnum):
    """What an attribute value means; the schema `types` key describes each one."""

    QUERY = "query"  # An expression that gives rows: a SQL or JavaScript cell.
    COLUMN = "column"  # A literal column name.
    COLUMNS = "columns"  # A literal column name, or an expression that gives a list of them.
    FMT = "fmt"  # A built-in format name, such as `eur` or `pct1`, or an Excel-style format code.
    BOOLEAN = "boolean"  # True or false, literal or expression.
    STRING = "string"  # Text, literal or expression.
    NUMBER = "number"  # A number, literal or expression.
    ENUM = "enum"  # One of the literals that the attribute lists, as a literal.
    VALUE = "value"  # Any value, literal or expression.
    OBJECT = "object"  # An expression only.
    INPUT = "input"  # The literal name of an input; SQL reads its value as `:name`.
    RANGE_INPUT = "rangeInput"  # The literal name of a range input; SQL reads `:name_start` and `:name_end`.


class ComponentKind(Enum):
    """How a tag of the component sits in a report."""

    COMPONENT = "component"  # A self-closing tag, or a pair of tags around its child tags.
    LAYOUT = "layout"  # A pair of tags around other blocks.
    CHILD = "child"  # A self-closing tag inside one of its parent components.


class AttrSpec(msgspec.Struct, frozen=True):
    """One attribute of a component."""

    type: AttrType  # What the value means.
    required: bool = False  # True when each tag of the component must set it.
    values: tuple[str, ...] = ()  # The accepted literals of an `enum` attribute; empty for other types.
    default: JsonScalar = None  # The value the component uses when a tag does not set it.


class ComponentSpec(msgspec.Struct, frozen=True):
    """
    One component: its kind, its attributes, and its parent or child tags.

    A child component, such as `<Column>`, sits inside one of its `parents`. A
    layout with `children`, such as `<Tabs>`, holds only those layouts, and a
    layout with `parents`, such as `<Tab>`, sits only inside one of them.
    """

    name: str  # The tag name, such as `BarChart`.
    kind: ComponentKind  # How its tag sits in a report.
    attrs: Mapping[str, AttrSpec]  # Each attribute by name.
    children: tuple[str, ...] = ()  # The tag names it holds; empty when it holds none.
    parents: tuple[str, ...] = ()  # The tag names it must sit inside; empty when it can sit anywhere.
    top_level: bool = False  # A layout that cannot sit inside another layout, so that it can stick to the page top.
    inline: bool = False  # A component, such as `<Value>`, that may also sit inside a line of text.


class Schema(msgspec.Struct, frozen=True):
    """Every component by tag name."""

    components: Mapping[str, ComponentSpec]  # Each component by tag name.


@cache
def load_schema() -> Schema:
    """
    Read the schema that ships in the package assets.

    It reads and parses the file once per process, and then returns the same schema.
    """
    return parse_schema(asset_text("schema.json"))


def parse_schema(text: str) -> Schema:
    """
    Parse the schema JSON.

    Raises SchemaError when the JSON is invalid, a value has the wrong type,
    a parent and its children do not name each other, or a layout and a component are parent and child.
    """
    try:
        root = msgspec.json.decode(text)
    except msgspec.DecodeError as error:
        message = f"invalid JSON: {error}"
        raise SchemaError(message) from error
    entries = _object(_object(root, "schema").get("components"), "components")
    components = {name: _component(name, _object(entry, name)) for name, entry in entries.items()}
    _check_family(components)
    return Schema(components)


def closest(name: str, candidates: Iterable[str]) -> str | None:
    """Find the candidate most like a misspelled name, such as `yFmt` for `yFormat`; None when none is close."""
    matches = difflib.get_close_matches(name, candidates, n=1)
    return matches[0] if matches else None


def unknown_component(name: str, schema: Schema) -> str:
    """Describe a tag name the schema does not know, with the closest known name when one is close."""
    match = closest(name, schema.components)
    hint = "" if match is None else f"; did you mean <{match}>?"
    return f"unknown component <{name}>{hint}"


def _component(name: str, entry: Mapping[str, object]) -> ComponentSpec:
    """Parse the schema entry of one component."""
    layout = _flag(entry, "layout", name)
    top_level = _flag(entry, "topLevel", name)
    inline = _flag(entry, "inline", name)
    parents = _strings(entry.get("parents", []), f"{name}.parents")
    children = _strings(entry.get("children", []), f"{name}.children")
    if parents and children:
        message = f"{name} can be a parent or a child, not both"
        raise SchemaError(message)
    attrs = {
        attr: _attr(f"{name}.{attr}", _object(value, f"{name}.{attr}"))
        for attr, value in _object(entry.get("attrs", {}), f"{name}.attrs").items()
    }
    if layout:
        kind = ComponentKind.LAYOUT
    elif parents:
        kind = ComponentKind.CHILD
    else:
        kind = ComponentKind.COMPONENT
    return ComponentSpec(name, kind, attrs, children, parents, top_level, inline)


def _attr(where: str, entry: Mapping[str, object]) -> AttrSpec:
    """Parse the schema entry of one attribute; `where` names it in error messages."""
    try:
        attr_type = AttrType(entry.get("type"))
    except ValueError as error:
        message = f"{where}.type must be one of: {', '.join(AttrType)}"
        raise SchemaError(message) from error
    required = _flag(entry, "required", where)
    values = _strings(entry.get("values", []), f"{where}.values")
    if (attr_type is AttrType.ENUM) != bool(values):
        message = f"{where}: an enum attribute, and only an enum, lists values"
        raise SchemaError(message)
    default = entry.get("default")
    if default is not None and not isinstance(default, str | int | float | bool):
        message = f"{where}.default must be a string, a number or a boolean"
        raise SchemaError(message)
    return AttrSpec(attr_type, required, values, default)


def _check_family(components: Mapping[str, ComponentSpec]) -> None:
    """Check that parents and children name each other, and that only layouts hold layouts."""
    for spec in components.values():
        _check_parents(spec, components)
        _check_children(spec, components)


def _check_parents(spec: ComponentSpec, components: Mapping[str, ComponentSpec]) -> None:
    """Check that each parent of a component lists it as a child."""
    for parent_name in spec.parents:
        parent = components.get(parent_name)
        if parent is None or spec.name not in parent.children:
            message = f"{spec.name}.parents: {parent_name!r} does not list it"
            raise SchemaError(message)


def _check_children(spec: ComponentSpec, components: Mapping[str, ComponentSpec]) -> None:
    """Check that each child of a component names it as a parent, and is a layout exactly when it is."""
    for child_name in spec.children:
        child = components.get(child_name)
        if child is None or spec.name not in child.parents:
            message = f"{spec.name}.children: {child_name!r} is not its child"
            raise SchemaError(message)
        if (child.kind is ComponentKind.LAYOUT) != (spec.kind is ComponentKind.LAYOUT):
            message = f"{spec.name}.children: {child_name!r} must be a layout exactly when its parent is"
            raise SchemaError(message)


def _object(value: object, where: str) -> Mapping[str, object]:
    """Accept a JSON object; `where` names it in the error message."""
    if not isinstance(value, dict):
        message = f"{where} must be a JSON object"
        raise SchemaError(message)
    # JSON object keys are always strings.
    entries: dict[str, object] = {str(key): item for key, item in value.items()}
    return entries


def _flag(entry: Mapping[str, object], key: str, where: str) -> bool:
    """Read an optional boolean key; an absent key means false."""
    value = entry.get(key, False)
    if not isinstance(value, bool):
        message = f"{where}.{key} must be true or false"
        raise SchemaError(message)
    return value


def _strings(value: object, where: str) -> tuple[str, ...]:
    """Accept a JSON list of strings; `where` names it in the error message."""
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        message = f"{where} must be a list of strings"
        raise SchemaError(message)
    return tuple(str(item) for item in value)
