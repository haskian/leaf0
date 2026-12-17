"""
Bundle: one self-contained HTML page from a report and its database.

The page needs no network: the runtime, the libraries, the stylesheet, the sql.js
WASM and the database are all inlined. Each part but the JSON payload and a small
loader script travels as base64 of gzip; the loader and the runtime unzip them
with `DecompressionStream`.
"""

import base64
from functools import cache
import gzip
import html
from html.parser import HTMLParser
from importlib import resources
from itertools import accumulate
from typing import override
lazy from collections.abc import Mapping

import msgspec

from leaf0.report import Block
lazy from leaf0.report import Report


class TemplateError(ValueError):
    """A page template that lacks an element the page fills."""


class _Slots(HTMLParser):
    """
    Where content goes in the page template, as offsets into its text.

    Each element with an `id`, and the `<title>`, gets its content right after
    its start tag; the template leaves them empty. The `<html>` start tag can
    take more attributes before its closing `>`.
    """

    def __init__(self, template: str) -> None:
        """Find the content offsets of a page template."""
        super().__init__(convert_charrefs=False)
        # `getpos` gives a 1-based line and a column; these turn it into an offset.
        self._line_starts = list(accumulate((len(line) + 1 for line in template.split("\n")), initial=0))
        self.content: dict[str, int] = {}  # content offset by element `id`, or `title`
        self.html_attrs: int | None = None  # offset for extra `<html>` attributes; None when there is no `<html>`
        self.feed(template)
        self.close()

    @override
    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        """Record where the content of a named element, and the extra `<html>` attributes, go."""
        line, column = self.getpos()
        end = self._line_starts[line - 1] + column + len(self.get_starttag_text() or "")
        if tag == "html":
            self.html_attrs = end - 1
        name = dict(attrs).get("id") or (tag if tag == "title" else None)
        if name is not None:
            self.content[name] = end


class Payload(msgspec.Struct, frozen=True):
    """The JSON payload the browser runtime reads; the runtime types mirror it."""

    title: str  # the page and window title
    toc: bool  # show the floating table of contents
    blocks: tuple[Block, ...]  # each block encodes with its `kind` tag


def payload(report: Report) -> Payload:
    """Select the parts of a report that the runtime reads."""
    return Payload(report.title, report.toc, report.blocks)


def render_page(report: Report, database: bytes) -> str:
    """
    Fill the page template with the report, its serialized database and the runtime.

    Raises TemplateError when the packaged template lacks an element the page fills.
    """
    # Style and scripts travel as base64 of gzip, like the WASM and the database:
    # smaller, and base64 has no "<", so nothing inlined can end its element early.
    # The loader unpacks them; it is the one script inlined as text.
    contents = {
        "title": html.escape(report.title),
        "leaf0-payload": _json_script(payload(report)),
        "leaf0-wasm": _packed("vendor/sql-wasm.wasm"),
        "leaf0-database": _gzip_base64(database),
        "leaf0-style": _packed("style.css"),
        "leaf0-echarts": _packed("vendor/echarts.min.js"),
        "leaf0-sqljs": _packed("vendor/sql-wasm.js"),
        "leaf0-runtime": _packed("runtime.js"),
        "leaf0-loader": asset_text("loader.js"),
    }
    template = asset_text("template.html")
    slots = _Slots(template)
    missing = sorted(contents.keys() - slots.content.keys())
    if missing or slots.html_attrs is None:
        message = f"template.html lacks <html> or an element: {', '.join(missing)}"
        raise TemplateError(message)
    inserts = {slots.content[name]: text for name, text in contents.items()}
    # No attribute at all without a theme: daisyUI applies its dark theme only to
    # a root with no data-theme.
    if report.theme is not None:
        inserts[slots.html_attrs] = f' data-theme="{html.escape(report.theme)}"'
    return _insert(template, inserts)


def _insert(text: str, inserts: Mapping[int, str]) -> str:
    """Insert each text at its offset into the original text."""
    # One pass over the original text, so inserted content is never searched again.
    pieces: list[str] = []
    start = 0
    for offset in sorted(inserts):
        pieces += [text[start:offset], inserts[offset]]
        start = offset
    pieces.append(text[start:])
    return "".join(pieces)


def _json_script(value: object) -> str:
    """Encode a value as JSON that is safe inside a `<script>` element."""
    # "\u003c" keeps a "</script>" or "<!--" inside a JSON string from ending the tag.
    return msgspec.json.encode(value).decode().replace("<", "\\u003c")


# Assets do not change while the process runs; compress each one once.
@cache
def _packed(name: str) -> str:
    """Return a package asset as base64 of gzip."""
    return _gzip_base64(_asset_bytes(name))


def _gzip_base64(data: bytes) -> str:
    """Compress bytes with gzip and encode them as base64 text."""
    # mtime=0 keeps the output identical for identical input.
    return base64.b64encode(gzip.compress(data, mtime=0)).decode("ascii")


@cache
def _asset_bytes(name: str) -> bytes:
    """Read a file that ships in the package `assets` folder."""
    return resources.files("leaf0").joinpath("assets", name).read_bytes()


def asset_text(name: str) -> str:
    """Read a UTF-8 text file, such as `style.css`, that ships in the package `assets` folder."""
    return _asset_bytes(name).decode("utf-8")
