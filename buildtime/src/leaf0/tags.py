"""
Uppercase tags: Svelte-syntax component tags, parsed with tree-sitter-svelte.

Evidence writes components as Svelte tags: `<Name a="s" b='s' c={expr} d=bare
flag />`. A tag name that starts with an uppercase letter marks a component or a
layout; lowercase names stay plain HTML. This module reads tag syntax only; the
component schema gives each tag its meaning.
"""

from enum import Enum
import string
import textwrap
lazy from collections.abc import Iterator, Mapping

import msgspec
import tree_sitter
import tree_sitter_svelte

from leaf0.report import Expression, Literal
lazy from leaf0.report import Attr

# Immutable after construction; the build parses on one thread.
_PARSER = tree_sitter.Parser(tree_sitter.Language(tree_sitter_svelte.language()))
_SKIPPED_NODES = frozenset({"start_tag", "end_tag", "self_closing_tag", "comment"})
_SNIPPET_LENGTH = 30
_UPPERCASE = frozenset(string.ascii_uppercase)


class TagError(ValueError):
    """Tag text that does not follow the Svelte tag syntax, at a 1-based line."""

    def __init__(self, line: int, message: str) -> None:
        """Build the error for the 1-based file line of the fault."""
        super().__init__(message)
        self.line = line  # 1-based file line of the fault


class TagKind(Enum):
    """How an element ends."""

    SELF_CLOSING = "self-closing"  # A tag that closes itself, as in `<Name />`.
    PAIRED = "paired"  # An opening tag and its closing tag, with the elements between them.
    UNCLOSED = "unclosed"  # An opening tag with no closing tag.


class Text(msgspec.Struct, frozen=True):
    """Text between the tags inside an element, such as the words of an <Alert>."""

    line: int  # The 1-based file line where the text starts.
    text: str  # Keeps its line breaks but not the indentation its lines share, so it reads as Markdown.


class Element(msgspec.Struct, frozen=True):
    """One uppercase tag, and for an opening tag the elements and text it holds."""

    line: int  # The 1-based file line of the opening tag.
    name: str  # The tag name, such as `Alert`.
    kind: TagKind  # How the element ends.
    attrs: Mapping[str, Attr] = msgspec.field(default_factory=dict)  # In source order; bare `flag` is "true".
    children: tuple[Element | Text, ...] = ()  # The elements and text inside, in source order.
    end_line: int | None = None  # The line of the closing tag of a paired element; None otherwise.


def starts_tag(text: str) -> bool:
    """Tell whether text, after leading whitespace, starts with `<` or `</` and an uppercase ASCII letter."""
    stripped = text.lstrip()
    name_start = 2 if stripped.startswith("</") else 1
    return stripped.startswith("<") and stripped[name_start : name_start + 1] in _UPPERCASE


def parse_elements(source: bytes, first_line: int = 1) -> tuple[Element, ...]:
    """
    Parse UTF-8 text that holds only uppercase tags, comments and whitespace.

    Blank lines between tags are fine, so a caller can keep each tag on its file line by blanking out
    other text. Raises TagError at the line of the first fault: invalid Svelte, a closing tag with no
    opening tag, content other than uppercase tags, or a malformed attribute.
    """
    root = _PARSER.parse(source).root_node
    error = _first_error(root)
    if error is not None:
        raise TagError(first_line + error.start_point.row, _error_message(error))
    return tuple(_element(node, first_line) for node in _content(root, first_line, allow_text=False))


def _first_error(node: tree_sitter.Node) -> tree_sitter.Node | None:
    """
    Find the first error or missing node in source order; None when the tree is sound.

    A missing end tag inside an element is no error here: the element is unclosed, which only the
    component schema can judge.
    """
    if node.is_error or (node.is_missing and node.parent and node.parent.type != "element"):
        return node
    for child in node.children:
        if child.has_error or child.is_missing:
            found = _first_error(child)
            if found is not None:
                return found
    return None


def _error_message(error: tree_sitter.Node) -> str:
    """Describe a syntax error node for the report author."""
    text = _text(error).strip()
    if text.startswith("</") and text.endswith(">"):
        name = text.removeprefix("</").removesuffix(">").strip()
        return f"</{name}> has no opening <{name}>"
    tag = _enclosing_tag_name(error)
    where = "" if tag is None else f"<{tag}> "
    snippet = text.split("\n", 1)[0][:_SNIPPET_LENGTH]
    # An empty error node marks text that stops before the tag ends.
    near = f"near {snippet!r}" if snippet else "before its end"
    return f"cannot parse {where}{near}"


def _enclosing_tag_name(node: tree_sitter.Node) -> str | None:
    """Return the name of the nearest tag that holds a node; None when no tag holds it."""
    current: tree_sitter.Node | None = node
    while current is not None:
        for child in current.children:
            if child.type == "tag_name":
                return _text(child)
        current = current.parent
    return None


def _content(node: tree_sitter.Node, first_line: int, *, allow_text: bool) -> Iterator[tree_sitter.Node]:
    """
    Yield the elements a document or an element holds, and an element's text.

    Text nodes come only when `allow_text` is true. Raises TagError at a Svelte block, a lowercase
    HTML tag, or text where `allow_text` is false.
    """
    for child in node.children:
        if child.type in _SKIPPED_NODES:
            continue
        line = first_line + child.start_point.row
        if child.type == "text" and allow_text:
            yield child
            continue
        if child.type != "element":
            snippet = _text(child).strip().split("\n", 1)[0][:_SNIPPET_LENGTH]
            message = f"unexpected {snippet!r}: a tag block holds only tags"
            raise TagError(line, message)
        name = _tag_name(child)
        if not starts_tag(f"<{name}"):
            message = f"<{name}> is HTML: a tag block holds only uppercase tags"
            raise TagError(line, message)
        yield child


def _element(node: tree_sitter.Node, first_line: int) -> Element:
    """Build an element and, for an opening tag, the elements and text it holds."""
    tag = node.children[0]
    line = first_line + node.start_point.row
    name = _tag_name(node)
    attrs = _attrs(tag, line)
    if tag.type == "self_closing_tag":
        return Element(line, name, TagKind.SELF_CLOSING, attrs)
    children = tuple(
        _text_run(child, first_line) if child.type == "text" else _element(child, first_line)
        for child in _content(node, first_line, allow_text=True)
    )
    end = node.children[-1]
    if end.type != "end_tag":
        return Element(line, name, TagKind.UNCLOSED, attrs, children)
    end_line = first_line + end.start_point.row
    return Element(line, name, TagKind.PAIRED, attrs, children, end_line)


def _text_run(node: tree_sitter.Node, first_line: int) -> Text:
    """Build a text run without the indentation its lines share."""
    # The node starts after its first line's indentation; spaces put back in its
    # place let dedent see the indentation all lines share.
    indent = " " * node.start_point.column
    return Text(
        first_line + node.start_point.row,
        textwrap.dedent(indent + _text(node)).strip("\n"),
    )


def _tag_name(element: tree_sitter.Node) -> str:
    """Return the tag name of an element node."""
    # The grammar starts every element with a start tag or a self-closing tag.
    tag = element.children[0]
    return next(_text(child) for child in tag.children if child.type == "tag_name")


def _attrs(tag: tree_sitter.Node, line: int) -> dict[str, Attr]:
    """
    Read the attributes of a tag, in source order.

    Raises TagError when an attribute has no name, repeats, or has a malformed value.
    """
    attrs: dict[str, Attr] = {}
    for attribute in tag.children:
        if attribute.type != "attribute":
            continue
        name_node = attribute.children[0]
        name = _text(name_node)
        if name_node.named_child_count:
            message = f"attribute {name} needs a name, as in name={{value}}"
            raise TagError(line, message)
        if name in attrs:
            raise TagError(line, f"duplicate attribute {name!r}")
        value = next(
            (child for child in attribute.named_children if child.type != "attribute_name"),
            None,
        )
        if (
            value is not None
            and value.type == "attribute_value"
            and tag.type == "start_tag"
            and _text(value).endswith("/")
        ):
            # Svelte would end the value at "/>"; the grammar takes the "/" into
            # the value and reads an opening tag.
            message = f"attribute {name!r}: write a space between its value and '/>'"
            raise TagError(line, message)
        attrs[name] = _value(name, value, line)
    return attrs


def _value(name: str, value: tree_sitter.Node | None, line: int) -> Attr:
    """
    Read an attribute value as a literal or an expression; no value is the literal "true".

    Raises TagError for an empty `{}` or quoted text with `{...}`.
    """
    if value is None:
        return Literal("true")
    match value.type:
        case "expression":
            source = "".join(_text(child) for child in value.named_children).strip()
            if not source:
                raise TagError(line, f"attribute {name!r} has an empty expression {{}}")
            return Expression(source)
        case "quoted_attribute_value":
            inner = value.named_children
            if any(part.named_child_count for part in inner):
                # Svelte would interpolate here; leaf0 keeps quoted values literal.
                message = f"attribute {name!r} mixes quoted text and {{...}}; write {name}={{`text ${{value}}`}}"
                raise TagError(line, message)
            return Literal("".join(_text(part) for part in inner))
        case _:
            return Literal(_text(value))


def _text(node: tree_sitter.Node) -> str:
    """Return the source text of a node."""
    return (node.text or b"").decode()
