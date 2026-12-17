import base64
import gzip
from html.parser import HTMLParser
from pathlib import Path
from typing import override

import msgspec
import pytest

from leaf0 import bundle
from leaf0.bundle import TemplateError, payload, render_page
from leaf0.datasets import build_database
from leaf0.document import parse_report
from leaf0.report import Component, Expression, Literal, Markup

EXAMPLE = Path(__file__).parents[3] / "examples" / "sales"
SALES = parse_report(EXAMPLE / "report.md")
DATABASE = build_database(SALES.datasets)
GOLDEN = msgspec.json.decode((EXAMPLE / "payload.json").read_text(encoding="utf-8"))
# Elements that hold an asset as base64 of gzip, and the asset each holds.
PACKED_ASSETS = {
    "leaf0-style": "style.css",
    "leaf0-echarts": "vendor/echarts.min.js",
    "leaf0-sqljs": "vendor/sql-wasm.js",
    "leaf0-runtime": "runtime.js",
}


class _Page(HTMLParser):
    """The parts of a built page the tests read, as a browser would split them."""

    def __init__(self, page: str) -> None:
        super().__init__(convert_charrefs=True)
        self.root_attrs: dict[str, str | None] = {}  # the attributes of `<html>`
        self.text: dict[str, str] = {}  # the text of each element, by `id` or tag name
        self._open: str | None = None  # the element whose text comes next; None between elements
        self.feed(page)
        self.close()

    @override
    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "html":
            self.root_attrs = dict(attrs)
        self._open = dict(attrs).get("id") or tag
        self.text[self._open] = ""

    @override
    def handle_endtag(self, tag: str) -> None:
        self._open = None

    @override
    def handle_data(self, data: str) -> None:
        if self._open is not None:
            self.text[self._open] += data


def _unpacked(page: _Page, element: str) -> bytes:
    return gzip.decompress(base64.b64decode(page.text[element]))


def test_payload_matches_golden_file() -> None:
    assert msgspec.json.decode(msgspec.json.encode(payload(SALES))) == GOLDEN


@pytest.mark.parametrize(
    ("title", "theme", "markup"),
    [
        pytest.param(SALES.title, None, None, id="plain_no_theme"),
        pytest.param(
            "Q1 <draft> & notes",
            "leaf0-kelp",
            "<p>ends with </script><!-- here </SCRIPT> </style></p>\n",
            id="html_in_title_and_end_tags_in_markup",
        ),
    ],
)
def test_render_page(title: str, theme: str | None, markup: str | None) -> None:
    blocks = SALES.blocks if markup is None else (*SALES.blocks, Markup(30, markup))
    report = msgspec.structs.replace(SALES, title=title, theme=theme, blocks=blocks)

    page = _Page(render_page(report, DATABASE))

    assert page.text["title"] == title
    assert page.root_attrs == {"lang": "en"} | ({} if theme is None else {"data-theme": theme})
    assert msgspec.json.decode(page.text["leaf0-payload"]) == msgspec.json.decode(msgspec.json.encode(payload(report)))
    assert _unpacked(page, "leaf0-database") == DATABASE
    for element, asset in PACKED_ASSETS.items():
        assert _unpacked(page, element) == bundle.asset_text(asset).encode()
    assert page.text["leaf0-loader"] == bundle.asset_text("loader.js")


def test_loader_holds_no_angle_bracket() -> None:
    # The loader is inlined as text, unescaped: a "<" could start "</script" or
    # "<!--" and end its element early. Every other part is base64.
    assert "<" not in bundle.asset_text("loader.js")


def _patch_assets(monkeypatch: pytest.MonkeyPatch, assets: dict[str, str]) -> None:
    real = bundle.asset_text
    monkeypatch.setattr(bundle, "asset_text", lambda name: assets.get(name) or real(name))


def test_render_page_needs_every_template_element(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    template = bundle.asset_text("template.html").replace(' id="leaf0-sqljs"', "")
    _patch_assets(monkeypatch, {"template.html": template})

    with pytest.raises(TemplateError, match="leaf0-sqljs"):
        render_page(SALES, DATABASE)


@pytest.mark.parametrize(
    "inline",
    [
        pytest.param(False, id="block_component"),
        pytest.param(True, id="inline_component"),
    ],
)
def test_payload_marks_inline_components(*, inline: bool) -> None:
    value = Component(12, "Value", {"data": Expression("kpis"), "fmt": Literal("eur")}, inline=inline)
    report = msgspec.structs.replace(SALES, blocks=(value,))

    assert msgspec.json.decode(msgspec.json.encode(payload(report)))["blocks"] == [
        {
            "kind": "component",
            "line": 12,
            "name": "Value",
            "attrs": {
                "data": {"kind": "expression", "source": "kpis"},
                "fmt": {"kind": "literal", "value": "eur"},
            },
            "children": [],
            "inline": inline,
        }
    ]
