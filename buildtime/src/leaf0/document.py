"""Markdown report: YAML front matter and a Markdown body into a `Report`."""

from bisect import bisect_left
import re
lazy from collections.abc import Sequence
lazy from pathlib import Path

import msgspec
import pyromark
import yaml
lazy from pyromark.event import Event
lazy from yaml.error import Mark

from leaf0.report import INPUTS_NAME, JsCell, Markup, Report, SqlCell
from leaf0.schema import load_schema
from leaf0.structure import StructureError, fold, inline_component
from leaf0.tags import TagError, parse_elements, starts_tag
lazy from leaf0.report import Block
lazy from leaf0.schema import Schema
lazy from leaf0.tags import Element

_FRONT_MATTER_FENCE = "---"
_YAML_STRING_TAG = "tag:yaml.org,2002:str"
_YAML_BOOL_TAG = "tag:yaml.org,2002:bool"
# YAML 1.1 booleans, as SafeLoader resolves them.
_YAML_TRUE = frozenset({"true", "True", "TRUE", "yes", "Yes", "YES", "on", "On", "ON"})
# Front matter YAML starts on file line 2, after the opening "---".
_YAML_FIRST_LINE = 2
_NEWLINE = re.compile(rb"\n")
# Where a component inside text renders; the runtime fills the slots in order.
_INLINE_SLOT = b'<span class="leaf0-inline"></span>'
_TAG_NAME = re.compile(r"</?([A-Za-z][\w]*)")
# A byte table that keeps newlines and turns every other byte into a space.
_BLANK = bytes(byte if byte == ord("\n") else ord(" ") for byte in range(256))
# Immutable, so one shared instance is safe.
_MARKDOWN = pyromark.Markdown(
    options=pyromark.Options.ENABLE_TABLES
    | pyromark.Options.ENABLE_STRIKETHROUGH
    | pyromark.Options.ENABLE_TASKLISTS
    | pyromark.Options.ENABLE_FOOTNOTES
)


class DocumentError(ValueError):
    """A Markdown report that leaf0 cannot read, with the file and line at fault."""

    def __init__(self, path: Path, line: int, message: str) -> None:
        """Build the error for a 1-based file line, front matter included."""
        super().__init__(f"{path}:{line}: {message}")
        self.path = path  # the Markdown file
        self.line = line  # 1-based file line, front matter included


def parse_report(path: Path) -> Report:
    """
    Read and parse a Markdown report file.

    Raises DocumentError with the file line when the front matter or the body is malformed.
    """
    return parse_text(path.read_text(encoding="utf-8"), path)


def parse_text(text: str, path: Path) -> Report:
    """
    Parse Markdown report text without touching the file system.

    The path stem is the default title, data paths are relative to the path directory, and errors
    name the path. Raises DocumentError with the file line when the front matter or the body is malformed.
    """
    header, body, body_offset = _split_front_matter(text, path)
    front_matter = _read_front_matter(header, path)
    return Report(
        title=front_matter.title,
        datasets=front_matter.datasets,
        blocks=_parse_body(_Source.of(body, body_offset, path)),
        theme=front_matter.theme,
        toc=front_matter.toc,
    )


def _split_front_matter(text: str, path: Path) -> tuple[str | None, str, int]:
    """
    Split the leading `---` front matter block from the body.

    Gives the front matter YAML (None when absent), the body, and the count of file lines before the
    body. Raises DocumentError when the front matter has no closing `---` line.
    """
    lines = text.split("\n")
    if lines[0].rstrip() != _FRONT_MATTER_FENCE:
        return None, text, 0
    for index, line in enumerate(lines[1:], start=1):
        if line.rstrip() == _FRONT_MATTER_FENCE:
            header = "\n".join(lines[1:index])
            return header, "\n".join(lines[index + 1 :]), index + 1
    raise DocumentError(path, 1, "front matter has no closing '---'")


class _FrontMatter(msgspec.Struct, frozen=True):
    """The report settings that the front matter gives."""

    title: str  # The report title; the file stem when absent.
    theme: str | None  # The theme name; None when absent.
    datasets: dict[str, Path]  # Data file paths by table name, under the Markdown file's directory.
    toc: bool = False  # True to show a table of contents.


def _read_front_matter(header: str | None, path: Path) -> _FrontMatter:
    """
    Read the title, theme, table of contents flag and data files.

    Raises DocumentError when the YAML is invalid or has the wrong shape or types.
    """
    title = path.stem
    theme: str | None = None
    toc = False
    datasets: dict[str, Path] = {}
    if header is None:
        return _FrontMatter(title, theme, datasets)
    # compose keeps node line numbers for error messages and, with SafeLoader, is
    # as safe as safe_load: it builds no Python objects.
    try:
        root = yaml.compose(header, Loader=yaml.SafeLoader)
    except yaml.MarkedYAMLError as error:
        line = _mark_line(error.problem_mark or error.context_mark)
        raise DocumentError(path, line, f"invalid YAML: {error.problem}") from error
    if root is None:
        return _FrontMatter(title, theme, datasets)
    if not isinstance(root, yaml.MappingNode):
        raise DocumentError(path, _node_line(root), "front matter must be a mapping")
    for key_node, value_node in root.value:
        match _yaml_string(key_node, path, "front matter key"):
            case "title":
                title = _yaml_string(value_node, path, "title")
            case "theme":
                theme = _yaml_string(value_node, path, "theme")
            case "toc":
                toc = _yaml_bool(value_node, path, "toc")
            case "data":
                datasets = _read_datasets(value_node, path)
            case key:
                message = f"unknown front matter key {key!r}; use 'title', 'theme', 'toc' or 'data'"
                raise DocumentError(path, _node_line(key_node), message)
    return _FrontMatter(title, theme, datasets, toc)


def _read_datasets(node: yaml.Node, path: Path) -> dict[str, Path]:
    """
    Read the data file paths by table name.

    Raises DocumentError when the node is not a mapping of strings, or a table name repeats.
    """
    if not isinstance(node, yaml.MappingNode):
        message = "data must map table names to file paths"
        raise DocumentError(path, _node_line(node), message)
    datasets: dict[str, Path] = {}
    for key_node, value_node in node.value:
        table = _yaml_string(key_node, path, "table name")
        if table in datasets:
            message = f"duplicate table name {table!r}"
            raise DocumentError(path, _node_line(key_node), message)
        datasets[table] = path.parent / _yaml_string(value_node, path, "data path")
    return datasets


def _yaml_string(node: yaml.Node, path: Path, what: str) -> str:
    """Return a YAML string scalar, or raise DocumentError that names `what`."""
    value = node.value
    if node.tag == _YAML_STRING_TAG and isinstance(value, str):
        return value
    raise DocumentError(path, _node_line(node), f"{what} must be a string")


def _yaml_bool(node: yaml.Node, path: Path, what: str) -> bool:
    """Return a YAML boolean scalar, or raise DocumentError that names `what`."""
    if node.tag == _YAML_BOOL_TAG and isinstance(node.value, str):
        return node.value in _YAML_TRUE
    raise DocumentError(path, _node_line(node), f"{what} must be true or false")


def _node_line(node: yaml.Node) -> int:
    """Return the 1-based file line where a YAML node starts."""
    return _mark_line(node.start_mark)


def _mark_line(mark: Mark | None) -> int:
    """Return the 1-based file line of a YAML mark; the first YAML line when there is no mark."""
    return _YAML_FIRST_LINE + (0 if mark is None else mark.line)


class _Source(msgspec.Struct, frozen=True):
    """The Markdown body, with its UTF-8 bytes: the parser gives ranges as byte offsets."""

    markdown: str  # The body text.
    encoded: bytes  # The body text as UTF-8.
    newlines: tuple[int, ...]  # The byte offset of each newline, in order.
    body_offset: int  # The count of file lines before the body.
    path: Path  # The Markdown file, for error messages.

    @classmethod
    def of(cls, markdown: str, body_offset: int, path: Path) -> _Source:
        """Build the source from the body text."""
        encoded = markdown.encode()
        newlines = tuple(match.start() for match in _NEWLINE.finditer(encoded))
        return cls(markdown, encoded, newlines, body_offset, path)

    def text(self, start: int, end: int) -> str:
        """Return the body text between two byte offsets."""
        return self.encoded[start:end].decode()

    def line(self, start: int) -> int:
        """Return the 1-based file line of a byte offset in the body."""
        return bisect_left(self.newlines, start) + self.body_offset + 1


class _TopBlock(msgspec.Struct, frozen=True):
    """A top-level Markdown block: its byte range, events and inline tags."""

    start: int  # The byte offset of the block start in the body.
    end: int  # The byte offset after the block end.
    events: tuple[Event, ...]  # The parser events, in order.
    inline_tags: tuple[tuple[int, int], ...]  # Byte ranges of uppercase tags in its text, as `<Value ... />`.


def _parse_body(source: _Source) -> tuple[Block, ...]:
    """
    Parse the Markdown body into report blocks.

    Raises DocumentError when a cell, a tag or the component structure is malformed.
    """
    blocks: list[Block] = []
    tag_blocks: list[_TopBlock] = []
    markup_start = 0
    run: list[_TopBlock] = []
    schema = load_schema()
    for top_block in _top_level_blocks(source.markdown):
        holds_tags = _holds_tags(top_block, source, schema)
        cell = None if holds_tags else _cell_block(top_block, source)
        if not holds_tags and cell is None:
            run.append(top_block)
            continue
        if run:
            blocks.extend(_markup(source, markup_start, top_block.start, run, schema))
            run = []
        if cell is None:
            tag_blocks.append(top_block)
        else:
            blocks.append(cell)
        markup_start = top_block.end
    if run:
        blocks.extend(_markup(source, markup_start, len(source.encoded), run, schema))
    _check_cell_names(blocks, source.path)
    try:
        return fold(_elements(source, tag_blocks), blocks, schema, _MARKDOWN.html)
    except StructureError as error:
        raise DocumentError(source.path, error.line, str(error)) from error


def _top_level_blocks(markdown: str) -> list[_TopBlock]:
    """
    Group parser events into top-level blocks, in source order.

    Only top-level blocks can be cells or components, so a fence nested in a list stays Markdown.
    """
    blocks: list[_TopBlock] = []
    events: list[Event] = []
    inline_tags: list[tuple[int, int]] = []
    start = 0
    depth = 0
    for event, span in _MARKDOWN.events_with_range(markdown):
        if depth == 0:
            start = span["start"]
            events = []
            inline_tags = []
        events.append(event)
        match event:
            case {"Start": _}:
                depth += 1
            case {"End": _}:
                depth -= 1
            case {"InlineHtml": str() as html} if starts_tag(html):
                inline_tags.append((span["start"], span["end"]))
        if depth == 0:
            blocks.append(_TopBlock(start, span["end"], tuple(events), tuple(inline_tags)))
    return blocks


def _holds_tags(top_block: _TopBlock, source: _Source, schema: Schema) -> bool:
    """Tell whether a top-level block holds component or layout tags, not text."""
    match top_block.events[0]:
        # A sentence may start with an inline component, as in `<Value ... />
        # was the revenue`: the paragraph is text.
        case {"Start": "Paragraph"} if _starts_with_inline_text(top_block, source, schema):
            return False
        # A tag whose attribute value is not valid HTML, such as `value={a + b}`,
        # does not start an HTML block, so it arrives as a paragraph.
        case {"Start": "HtmlBlock" | "Paragraph"}:
            return starts_tag(source.text(top_block.start, top_block.end))
        case _:
            return False


def _starts_with_inline_text(top_block: _TopBlock, source: _Source, schema: Schema) -> bool:
    """Tell whether a paragraph opens with an inline component and also holds text."""
    if not top_block.inline_tags or top_block.inline_tags[0][0] != top_block.start:
        return False
    match = _TAG_NAME.match(source.text(*top_block.inline_tags[0]))
    spec = None if match is None else schema.components.get(match[1])
    return spec is not None and spec.inline and bool(_text(top_block.events).strip())


def _cell_block(top_block: _TopBlock, source: _Source) -> Block | None:
    """
    Read a top-level block as a cell; None when the block is no `sql` or `js` fence.

    Raises DocumentError when a cell fence is malformed.
    """
    match top_block.events[0]:
        case {"Start": {"CodeBlock": {"Fenced": str() as info}}}:
            line = source.line(top_block.start)
            return _cell(info, _text(top_block.events), line, source.path)
        case _:
            return None


def _elements(source: _Source, tag_blocks: Sequence[_TopBlock]) -> tuple[Element, ...]:
    """
    Parse every tag block of the body as one Svelte text.

    One parse lets a layout open in one Markdown block and close in a later one. All other text turns
    blank, so each tag keeps its byte offset and line. Raises DocumentError when the tags are malformed.
    """
    text = bytearray(source.encoded.translate(_BLANK))
    for block in tag_blocks:
        text[block.start : block.end] = source.encoded[block.start : block.end]
    try:
        return parse_elements(bytes(text), source.body_offset + 1)
    except TagError as error:
        raise DocumentError(source.path, error.line, str(error)) from error


def _text(events: Sequence[Event]) -> str:
    """Return the text of a block: the code of a fence, the words of a paragraph."""
    parts: list[str] = []
    for event in events:
        match event:
            case {"Text": str() as text}:
                parts.append(text)
    return "".join(parts)


def _cell(info: str, code: str, line: int, path: Path) -> Block | None:
    """
    Make a cell from a fence; None when the fence is no `sql` or `js` fence.

    Raises DocumentError when a `sql` or `js` fence does not give exactly one cell name.
    """
    match info.split():
        case ["sql", name]:
            return SqlCell(line=line, name=name, sql=code)
        case ["js", name]:
            return JsCell(line=line, name=name, source=code)
        case [("sql" | "js") as language, *_]:
            message = f"a {language} fence needs one cell name, as in ```{language} x"
            raise DocumentError(path, line, message)
        case _:
            return None


def _markup(source: _Source, start: int, end: int, run: Sequence[_TopBlock], schema: Schema) -> list[Block]:
    """
    Render the Markdown between two cells or components as one block, then its inline components.

    A component tag in the text, such as `<Value ... />`, becomes an empty slot in the HTML. A reference
    link or footnote cannot use a definition from another run. Raises DocumentError when an inline tag
    is malformed, unknown, not self-closing, or cannot sit in text.
    """
    # Each run renders alone. To share definitions across runs, collect them first and resolve them
    # in the renderer's broken-link hook.
    text = bytearray()
    components: list[Block] = []
    position = start
    for tag_start, tag_end in (span for block in run for span in block.inline_tags):
        text += source.encoded[position:tag_start] + _INLINE_SLOT
        components.append(_inline(source, tag_start, tag_end, schema))
        position = tag_end
    text += source.encoded[position:end]
    html = _MARKDOWN.html(text.decode())
    return [Markup(line=source.line(run[0].start), html=html), *components]


def _inline(source: _Source, start: int, end: int, schema: Schema) -> Block:
    """
    Parse one inline tag into an inline component.

    Raises DocumentError when the tag is malformed or its component cannot sit in text.
    """
    line = source.line(start)
    try:
        elements = parse_elements(source.encoded[start:end], line)
        return inline_component(elements[0], schema)
    except (TagError, StructureError) as error:
        raise DocumentError(source.path, error.line, str(error)) from error


def _check_cell_names(blocks: Sequence[Block], path: Path) -> None:
    """
    Check that each cell name is unique and not reserved.

    Raises DocumentError at the first cell with a reserved or repeated name.
    """
    first_lines: dict[str, int] = {}
    for block in blocks:
        if not isinstance(block, SqlCell | JsCell):
            continue
        if block.name == INPUTS_NAME:
            message = f"cell name {INPUTS_NAME!r} is reserved for the input values"
            raise DocumentError(path, block.line, message)
        if block.name in first_lines:
            message = f"cell name {block.name!r} is already used on line {first_lines[block.name]}"
            raise DocumentError(path, block.line, message)
        first_lines[block.name] = block.line
