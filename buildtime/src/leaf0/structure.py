"""
Structure pass: give parsed tags their meaning from the component schema.

The tag parser reads syntax only. This pass turns each element into blocks: a
component, a component with its child tags folded in, or the opening and closing
blocks of a layout around the blocks it holds, with the text inside the layout
tag as Markdown. It rejects unknown names and tags out of place.
"""

from bisect import bisect_right
import heapq
from itertools import islice
from typing import assert_never
lazy from collections.abc import Callable, Iterator, Sequence

import msgspec

from leaf0.report import Component, LayoutClose, LayoutOpen, Markup
from leaf0.schema import ComponentKind, unknown_component
from leaf0.tags import Element, TagKind, Text
lazy from leaf0.report import Block
lazy from leaf0.schema import ComponentSpec, Schema


class StructureError(ValueError):
    """A tag that is unknown or out of place, at a 1-based file line."""

    def __init__(self, line: int, message: str) -> None:
        """Build the error for the tag at the 1-based file `line`."""
        super().__init__(message)
        self.line = line  # 1-based file line of the tag


def fold(
    elements: Sequence[Element],
    blocks: Sequence[Block],
    schema: Schema,
    render: Callable[[str], str],
) -> tuple[Block, ...]:
    """
    Turn elements into blocks and merge them with the other blocks by line.

    Calls `render` to turn the text inside each layout tag from Markdown into HTML.
    Raises StructureError when a tag name is unknown; a child tag or a child
    layout is outside its parent or in the wrong parent; a parent holds anything
    but its child tags; a component that takes no children has an opening tag;
    a layout or a parent has no closing tag; or a layout tag is self-closing.
    """
    context = _Context(schema, [block.line for block in blocks], render)
    tag_blocks = [block for element in elements for block in _top_level(element, context)]
    # Ties cannot occur between the two inputs: a tag and a Markdown block never
    # start on the same line.
    return tuple(heapq.merge(tag_blocks, blocks, key=_line))


def inline_component(element: Element, schema: Schema) -> Component:
    """
    Turn a tag inside a line of text into an inline component.

    Raises StructureError when the name is unknown, the component cannot sit in text,
    or the tag is not self-closing.
    """
    spec = _spec(element, schema)
    if not spec.inline:
        inline = ", ".join(f"<{name}>" for name, other in schema.components.items() if other.inline)
        message = f"<{element.name}> cannot sit inside text; put it on its own line. Inside text: {inline}"
        raise StructureError(element.line, message)
    if element.kind is not TagKind.SELF_CLOSING:
        message = f"<{element.name}> inside text must end with '/>'"
        raise StructureError(element.line, message)
    return Component(element.line, element.name, element.attrs, inline=True)


def _line(block: Block) -> int:
    """Give the line of a block, as the key that merges blocks in source order."""
    return block.line


class _Context(msgspec.Struct, frozen=True):
    """What every step of the pass reads."""

    schema: Schema  # The component schema that gives each tag its meaning.
    block_lines: Sequence[int]  # The lines of the Markdown and cell blocks, in order.
    render: Callable[[str], str]  # Turns the Markdown text inside a layout tag into HTML.


def _top_level(element: Element, context: _Context, parent: ComponentSpec | None = None) -> Iterator[Block]:
    """
    Yield the blocks of a tag at the top level or inside the layout `parent`.

    Raises StructureError when the tag must sit in another parent, or `parent` holds only other tags.
    """
    spec = _spec(element, context.schema)
    if spec.parents and (parent is None or parent.name not in spec.parents):
        message = f"<{element.name}> must be inside {_names(spec.parents)}"
        raise StructureError(element.line, message)
    if parent is not None and parent.children and spec.name not in parent.children:
        raise StructureError(element.line, _holds_only(f"<{element.name}>", parent))
    match spec.kind:
        case ComponentKind.LAYOUT:
            yield from _layout(element, spec, context)
        case ComponentKind.COMPONENT | ComponentKind.CHILD:
            yield _component(element, spec, context)
        case _:
            assert_never(spec.kind)


def _spec(element: Element, schema: Schema) -> ComponentSpec:
    """Find the schema entry of a tag; raise StructureError when the name is unknown."""
    spec = schema.components.get(element.name)
    if spec is not None:
        return spec
    raise StructureError(element.line, unknown_component(element.name, schema))


def _layout(element: Element, spec: ComponentSpec, context: _Context) -> Iterator[Block]:
    """Yield the opening block of a layout, the blocks it holds, and its closing block."""
    name = element.name
    match element.kind, element.end_line:
        case TagKind.PAIRED, int() as end_line:
            if spec.children:
                # Every block inside a layout such as <Tabs> sits in a child layout.
                spans = [
                    (child.line, child.end_line or child.line)
                    for child in element.children
                    if isinstance(child, Element)
                ]
                stray = _stray_block(element, end_line, context.block_lines, spans)
                if stray is not None:
                    raise StructureError(stray, _holds_only("text", spec))
            yield LayoutOpen(element.line, name, element.attrs)
            for child in element.children:
                if isinstance(child, Text):
                    yield _text(child, spec, context)
                else:
                    yield from _top_level(child, context, spec)
            yield LayoutClose(end_line, name)
        case TagKind.SELF_CLOSING, _:
            message = f"<{name}> is a layout: put blocks between <{name}> and </{name}>"
            raise StructureError(element.line, message)
        case _:
            raise StructureError(element.line, _no_closing(name))


def _text(text: Text, layout: ComponentSpec, context: _Context) -> Markup:
    """
    Turn the text inside a layout tag, such as the words of an `<Alert>`, into Markdown.

    Raises StructureError for a layout with child layouts, such as `<Tabs>`: it holds no text of its own.
    """
    if layout.children:
        raise StructureError(text.line, _holds_only("text", layout))
    return Markup(text.line, context.render(text.text))


def _component(element: Element, spec: ComponentSpec, context: _Context) -> Component:
    """Turn a component tag into a component, with its child tags folded in."""
    name = element.name
    match element.kind, element.end_line:
        case TagKind.SELF_CLOSING, _:
            return Component(element.line, name, element.attrs)
        case _ if not spec.children:
            raise StructureError(element.line, _no_children(name))
        case TagKind.PAIRED, int() as end_line:
            stray = _stray_block(element, end_line, context.block_lines)
            if stray is not None:
                message = (
                    f"<{name}> on line {element.line} holds only {_accepted(spec)} tags; close it with </{name}> first"
                )
                raise StructureError(stray, message)
            children = tuple(_child(child, spec, context.schema) for child in element.children)
            return Component(element.line, name, element.attrs, children)
        case _:
            raise StructureError(element.line, _no_closing(name))


def _stray_block(
    element: Element,
    end_line: int,
    block_lines: Sequence[int],
    spans: Sequence[tuple[int, int]] = (),
) -> int | None:
    """
    Find the line of the first block between the two tags of `element`, outside every span.

    Each span is the first and last line of a child that may hold blocks. None when there is no such block.
    """
    for line in islice(block_lines, bisect_right(block_lines, element.line), None):
        if line >= end_line:
            return None
        if not any(start <= line <= stop for start, stop in spans):
            return line
    return None


def _child(element: Element | Text, parent: ComponentSpec, schema: Schema) -> Component:
    """Turn a child tag inside a parent component into a component."""
    if isinstance(element, Text):
        raise StructureError(element.line, _holds_only("text", parent))
    name = _spec(element, schema).name
    if name not in parent.children:
        raise StructureError(element.line, _holds_only(f"<{name}>", parent))
    if element.kind is not TagKind.SELF_CLOSING:
        raise StructureError(element.line, _no_children(name))
    return Component(element.line, name, element.attrs)


def _holds_only(what: str, parent: ComponentSpec) -> str:
    """Say that `what`, the word "text" or a tag such as "<Column>", cannot be inside `parent`."""
    return f"{what} cannot be inside <{parent.name}>; it holds only {_accepted(parent)}"


def _accepted(spec: ComponentSpec) -> str:
    """List the child tags a parent holds, for a message."""
    return ", ".join(f"<{child}>" for child in spec.children)


def _names(names: Sequence[str]) -> str:
    """List tag names for a message: `<A>`, `<A> or <B>`, `<A>, <B> or <C>`."""
    tags = [f"<{name}>" for name in names]
    if len(tags) == 1:
        return tags[0]
    return f"{', '.join(tags[:-1])} or {tags[-1]}"


def _no_children(name: str) -> str:
    """Say that a component takes no child tags."""
    return f"<{name}> takes no child tags; end it with '/>'"


def _no_closing(name: str) -> str:
    """Say that a tag has no closing tag."""
    return f"<{name}> has no closing </{name}>"
