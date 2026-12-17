import msgspec
import pytest

from leaf0.bundle import asset_text
from leaf0.schema import (
    AttrSpec,
    AttrType,
    ComponentKind,
    SchemaError,
    closest,
    load_schema,
    parse_schema,
)

SCHEMA_TEXT = asset_text("schema.json")


def _edited(component: str, keys: tuple[str, ...], value: object) -> str:
    """Return the shipped schema with one value set; a new component when unknown."""
    root = msgspec.json.decode(SCHEMA_TEXT)
    target = root["components"].setdefault(component, {"attrs": {}})
    for key in keys[:-1]:
        target = target[key]
    target[keys[-1]] = value
    return msgspec.json.encode(root).decode()


def _layout_parent_of_component() -> str:
    """Return the shipped schema with a component `Panel` as a child of Grid."""
    root = msgspec.json.decode(SCHEMA_TEXT)
    root["components"]["Grid"]["children"] = ["Panel"]
    root["components"]["Panel"] = {"parents": ["Grid"], "attrs": {}}
    return msgspec.json.encode(root).decode()


def test_load_schema_reads_the_shipped_schema() -> None:
    schema = load_schema()

    assert {name: spec.kind for name, spec in schema.components.items()} == {
        "LineChart": ComponentKind.COMPONENT,
        "AreaChart": ComponentKind.COMPONENT,
        "BarChart": ComponentKind.COMPONENT,
        "ECharts": ComponentKind.COMPONENT,
        "ScatterPlot": ComponentKind.COMPONENT,
        "BubbleChart": ComponentKind.COMPONENT,
        "ReferenceLine": ComponentKind.CHILD,
        "ReferenceArea": ComponentKind.CHILD,
        "ReferencePoint": ComponentKind.CHILD,
        "Histogram": ComponentKind.COMPONENT,
        "FunnelChart": ComponentKind.COMPONENT,
        "Heatmap": ComponentKind.COMPONENT,
        "CalendarHeatmap": ComponentKind.COMPONENT,
        "BoxPlot": ComponentKind.COMPONENT,
        "SankeyDiagram": ComponentKind.COMPONENT,
        "Sparkline": ComponentKind.COMPONENT,
        "BigValue": ComponentKind.COMPONENT,
        "Value": ComponentKind.COMPONENT,
        "Delta": ComponentKind.COMPONENT,
        "DataTable": ComponentKind.COMPONENT,
        "Column": ComponentKind.CHILD,
        "Dropdown": ComponentKind.COMPONENT,
        "DropdownOption": ComponentKind.CHILD,
        "DateRange": ComponentKind.COMPONENT,
        "Grid": ComponentKind.LAYOUT,
        "Tabs": ComponentKind.LAYOUT,
        "Tab": ComponentKind.LAYOUT,
        "Accordion": ComponentKind.LAYOUT,
        "AccordionItem": ComponentKind.LAYOUT,
        "Details": ComponentKind.LAYOUT,
        "Alert": ComponentKind.LAYOUT,
        "LinkButton": ComponentKind.LAYOUT,
        "BigLink": ComponentKind.LAYOUT,
        "FilterBar": ComponentKind.LAYOUT,
    }
    assert schema.components["FilterBar"].top_level
    assert [name for name, spec in schema.components.items() if spec.inline] == [
        "Sparkline",
        "Value",
        "Delta",
    ]
    assert not schema.components["Grid"].top_level
    assert schema.components["DataTable"].children == ("Column",)
    assert schema.components["Column"].parents == ("DataTable",)
    assert schema.components["Tabs"].children == ("Tab",)
    assert schema.components["Tab"].parents == ("Tabs",)
    assert schema.components["ReferenceLine"].kind is ComponentKind.CHILD
    assert schema.components["ReferenceLine"].parents == (
        "LineChart",
        "AreaChart",
        "BarChart",
        "ScatterPlot",
        "BubbleChart",
    )
    assert schema.components["ScatterPlot"].children == (
        "ReferenceLine",
        "ReferenceArea",
        "ReferencePoint",
    )
    assert schema.components["BarChart"].attrs["type"] == AttrSpec(
        AttrType.ENUM, values=("stacked", "grouped", "stacked100"), default="stacked"
    )
    assert schema.components["LineChart"].attrs["data"] == AttrSpec(AttrType.QUERY, required=True)
    assert schema.components["DataTable"].attrs["rows"] == AttrSpec(AttrType.NUMBER, default=10)
    assert load_schema() is schema


@pytest.mark.parametrize(
    ("text", "message"),
    [
        pytest.param("{", "invalid JSON", id="invalid_json"),
        pytest.param("[]", "schema must be a JSON object", id="root_not_object"),
        pytest.param('{"components": []}', "components must be a JSON object", id="no_components"),
        pytest.param(
            _edited("Value", ("inline",), "yes"),
            "Value.inline must be true or false",
            id="inline_not_boolean",
        ),
        pytest.param(
            _edited("Grid", ("layout",), "yes"),
            "Grid.layout must be true or false",
            id="layout_not_boolean",
        ),
        pytest.param(
            _edited("Column", ("parents",), "DataTable"),
            "Column.parents must be a list of strings",
            id="parents_not_list",
        ),
        pytest.param(
            _edited("DataTable", ("children",), "Column"),
            "DataTable.children must be a list of strings",
            id="children_not_list",
        ),
        pytest.param(
            _edited("Column", ("children",), ["DropdownOption"]),
            "Column can be a parent or a child, not both",
            id="parent_and_child",
        ),
        pytest.param(
            _edited("Grid", ("children",), ["Column"]),
            "Grid.children: 'Column' is not its child",
            id="layout_lists_a_child_of_another_parent",
        ),
        pytest.param(
            _edited("BigValue", ("attrs",), []),
            "BigValue.attrs must be a JSON object",
            id="attrs_not_object",
        ),
        pytest.param(
            _edited("BigValue", ("attrs", "fmt", "type"), "format"),
            "BigValue.fmt.type must be one of: query, column",
            id="unknown_attr_type",
        ),
        pytest.param(
            _edited("BigValue", ("attrs", "data", "required"), "yes"),
            "BigValue.data.required must be true or false",
            id="required_not_boolean",
        ),
        pytest.param(
            _edited("BarChart", ("attrs", "type", "values"), []),
            "BarChart.type: an enum attribute, and only an enum, lists values",
            id="enum_without_values",
        ),
        pytest.param(
            _edited("BigValue", ("attrs", "title", "values"), ["a"]),
            "BigValue.title: an enum attribute, and only an enum, lists values",
            id="values_on_other_type",
        ),
        pytest.param(
            _edited("BigValue", ("attrs", "title", "default"), ["a"]),
            "BigValue.title.default must be a string, a number or a boolean",
            id="default_not_scalar",
        ),
        pytest.param(
            _edited("Row", ("parents",), ["DataTable"]),
            "Row.parents: 'DataTable' does not list it",
            id="parent_does_not_list_child",
        ),
        pytest.param(
            _layout_parent_of_component(),
            "Grid.children: 'Panel' must be a layout exactly when its parent is",
            id="layout_parent_of_component",
        ),
        pytest.param(
            _edited("DataTable", ("children",), ["Column", "BigValue"]),
            "DataTable.children: 'BigValue' is not its child",
            id="child_does_not_name_parent",
        ),
    ],
)
def test_parse_schema_rejects(text: str, message: str) -> None:
    with pytest.raises(SchemaError, match=message):
        parse_schema(text)


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        pytest.param("yFormat", "yFmt", id="close_match"),
        pytest.param("palette", None, id="no_close_match"),
    ],
)
def test_closest(name: str, expected: str | None) -> None:
    assert closest(name, ["xFmt", "yFmt", "title"]) == expected
