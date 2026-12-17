from contextlib import closing
import sqlite3
lazy from pathlib import Path

import duckdb
import msgspec
import pytest

from leaf0.datasets import DatasetError, build_database


class _TextFile(msgspec.Struct, frozen=True):
    """A text data file, such as CSV or JSON lines."""

    filename: str  # the file name, with its extension
    text: str  # the file content

    def write(self, directory: Path) -> Path:
        path = directory / self.filename
        path.write_text(self.text, encoding="utf-8")
        return path


class _ParquetFile(msgspec.Struct, frozen=True):
    """A Parquet file that DuckDB writes from `select`, so no binary is committed."""

    filename: str  # the file name, with its extension
    select: str  # the DuckDB query that gives the rows

    def write(self, directory: Path) -> Path:
        path = directory / self.filename
        with duckdb.connect() as connection:
            connection.sql(self.select).write_parquet(str(path))
        return path


type _DataFile = _TextFile | _ParquetFile
type _Cell = tuple[object, str]


class _Table(msgspec.Struct, frozen=True):
    """A stored table: declared column types, and each value with its `typeof()`."""

    columns: tuple[tuple[str, str], ...]  # each column name and its declared type
    rows: tuple[tuple[_Cell, ...], ...]  # each value and its `typeof()`, row by row


SALES_CSV = _TextFile(
    "sales.csv",
    "month,region,units,amount\n2026-01,North,12,1265.50\n2026-01,South,9,1081.50\n",
)
SALES_TABLE = _Table(
    columns=(
        ("month", "TEXT"),
        ("region", "TEXT"),
        ("units", "INTEGER"),
        ("amount", "REAL"),
    ),
    rows=(
        (("2026-01", "text"), ("North", "text"), (12, "integer"), (1265.5, "real")),
        (("2026-01", "text"), ("South", "text"), (9, "integer"), (1081.5, "real")),
    ),
)
TARGETS_JSONL = _TextFile(
    "targets.jsonl",
    '{"region": "North", "target": 1200, "owner": {"name": "Ana", "deputy": null}}\n'
    '{"region": "South", "target": null, "owner": null}\n',
)
TARGETS_TABLE = _Table(
    columns=(("region", "TEXT"), ("target", "INTEGER"), ("owner", "TEXT")),
    rows=(
        (
            ("North", "text"),
            (1200, "integer"),
            ('{"name":"Ana","deputy":null}', "text"),
        ),
        (("South", "text"), (None, "null"), (None, "null")),
    ),
)


def _quote(identifier: str) -> str:
    escaped = identifier.replace('"', '""')
    return f'"{escaped}"'


def _read_table(database: sqlite3.Connection, name: str) -> _Table:
    info = database.execute(f"PRAGMA table_info({_quote(name)})").fetchall()
    columns = tuple((row[1], row[2]) for row in info)
    selected = ", ".join(f"{_quote(column)}, typeof({_quote(column)})" for column, _ in columns)
    query = f"SELECT {selected} FROM {_quote(name)}"  # ruff: ignore[suspicious-sql-string-construction] - test-owned names
    rows = database.execute(query).fetchall()
    return _Table(
        columns=columns,
        rows=tuple(tuple(zip(row[::2], row[1::2], strict=True)) for row in rows),
    )


@pytest.mark.parametrize(
    ("files", "expected"),
    [
        pytest.param({"sales": SALES_CSV}, {"sales": SALES_TABLE}, id="csv_numbers"),
        pytest.param(
            {
                "bookings": _TextFile(
                    "bookings.csv",
                    "day,region,booked_at,amount\n2026-01-31,North,2026-01-31 08:15:00,1265.50\n",
                )
            },
            {
                "bookings": _Table(
                    columns=(
                        ("day", "TEXT"),
                        ("region", "TEXT"),
                        ("booked_at", "TEXT"),
                        ("amount", "REAL"),
                    ),
                    rows=(
                        (
                            ("2026-01-31", "text"),
                            ("North", "text"),
                            ("2026-01-31T08:15:00", "text"),
                            (1265.5, "real"),
                        ),
                    ),
                )
            },
            id="csv_dates",
        ),
        pytest.param(
            {"targets": TARGETS_JSONL},
            {"targets": TARGETS_TABLE},
            id="jsonl_nested_null",
        ),
        pytest.param(
            {"targets": _TextFile("targets.ndjson", '{"region": "West", "target": 1500}\n')},
            {
                "targets": _Table(
                    columns=(("region", "TEXT"), ("target", "INTEGER")),
                    rows=((("West", "text"), (1500, "integer")),),
                )
            },
            id="ndjson_extension",
        ),
        pytest.param(
            {
                "orders": _ParquetFile(
                    "orders.parquet",
                    "SELECT * FROM (VALUES"
                    " (1265.50::DECIMAL(10, 2), TIMESTAMP '2026-01-31 08:15:00',"
                    "  TIMESTAMPTZ '2026-01-31 08:15:00+00', TIME '08:15:00', true),"
                    " (NULL, NULL, NULL, NULL, false)"
                    ") AS orders(amount, booked_at, paid_at, slot, paid)",
                )
            },
            {
                "orders": _Table(
                    columns=(
                        ("amount", "REAL"),
                        ("booked_at", "TEXT"),
                        ("paid_at", "TEXT"),
                        ("slot", "TEXT"),
                        ("paid", "INTEGER"),
                    ),
                    rows=(
                        (
                            (1265.5, "real"),
                            ("2026-01-31T08:15:00", "text"),
                            ("2026-01-31T08:15:00+00:00", "text"),
                            ("08:15:00", "text"),
                            (1, "integer"),
                        ),
                        (
                            (None, "null"),
                            (None, "null"),
                            (None, "null"),
                            (None, "null"),
                            (0, "integer"),
                        ),
                    ),
                )
            },
            id="parquet_decimal_timestamp_boolean",
        ),
        pytest.param(
            {"sales": _TextFile("sales.csv", "month,region,amount\n")},
            {
                "sales": _Table(
                    columns=(("month", "TEXT"), ("region", "TEXT"), ("amount", "TEXT")),
                    rows=(),
                )
            },
            id="csv_header_only",
        ),
        pytest.param(
            {"sales": SALES_CSV, "targets": TARGETS_JSONL},
            {"sales": SALES_TABLE, "targets": TARGETS_TABLE},
            id="multiple_datasets",
        ),
        pytest.param(
            {'regional "sales"': _TextFile("regional.csv", '"region ""code""",amount\nNorth,1265.50\n')},
            {
                'regional "sales"': _Table(
                    columns=(('region "code"', "TEXT"), ("amount", "REAL")),
                    rows=((("North", "text"), (1265.5, "real")),),
                )
            },
            id="quoted_identifiers",
        ),
    ],
)
def test_build_database_stores_each_file_as_a_table(
    tmp_path: Path, files: dict[str, _DataFile], expected: dict[str, _Table]
) -> None:
    datasets = {name: file.write(tmp_path) for name, file in files.items()}

    serialized = build_database(datasets)

    with closing(sqlite3.connect(":memory:")) as database:
        database.deserialize(serialized)
        stored = database.execute("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").fetchall()
        assert [name for (name,) in stored] == sorted(expected)
        assert {name: _read_table(database, name) for name in expected} == expected


@pytest.mark.parametrize(
    ("files", "missing", "failing", "reason"),
    [
        pytest.param({}, {"sales": "sales.csv"}, "sales", "does not exist", id="missing_file"),
        pytest.param(
            {"sales": _TextFile("sales.xlsx", "month,region,amount\n")},
            {},
            "sales",
            "unknown extension '.xlsx'",
            id="unknown_extension",
        ),
        pytest.param(
            {"orders": _TextFile("orders.parquet", "month,region,amount\n")},
            {},
            "orders",
            "cannot read the file",
            id="malformed_parquet",
        ),
        pytest.param(
            {"targets": _TextFile("targets.jsonl", '{"region": "North"}\n{"region"\n')},
            {},
            "targets",
            "cannot read the file",
            id="malformed_jsonl",
        ),
        pytest.param({"": SALES_CSV}, {}, "", "table name is empty", id="empty_name"),
        pytest.param(
            {"sales": SALES_CSV, "SALES": _TextFile("other.csv", "month\n2026-01\n")},
            {},
            "SALES",
            "cannot store the table",
            id="duplicate_table_ignoring_case",
        ),
    ],
)
def test_build_database_rejects_bad_dataset(
    tmp_path: Path,
    files: dict[str, _DataFile],
    missing: dict[str, str],
    failing: str,
    reason: str,
) -> None:
    datasets = {name: file.write(tmp_path) for name, file in files.items()}
    datasets |= {name: tmp_path / filename for name, filename in missing.items()}

    with pytest.raises(DatasetError) as caught:
        build_database(datasets)

    error = caught.value
    assert error.name == failing
    assert error.path == datasets[failing]
    assert reason in error.reason
    assert f"Dataset {failing!r} ({datasets[failing]})" in str(error)
