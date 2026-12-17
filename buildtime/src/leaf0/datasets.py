"""
Datasets: load data files into one SQLite database at build time.

DuckDB reads each file and infers its column types. Stdlib `sqlite3` stores the rows,
so the browser (sql.js) and the build-time `EXPLAIN` check see the same database.
"""

from contextlib import closing
from datetime import date, time
from decimal import Decimal
import sqlite3
from typing import Final, Literal
lazy from collections.abc import Iterable, Mapping, Sequence
lazy from pathlib import Path

import duckdb
import msgspec

type SqliteType = Literal["INTEGER", "REAL", "TEXT"]
type SqliteValue = int | float | str | None

_QUERIES: Final = {
    ".csv": "SELECT * FROM read_csv(?)",
    ".parquet": "SELECT * FROM read_parquet(?)",
    ".jsonl": "SELECT * FROM read_json(?, format = 'newline_delimited')",
    ".ndjson": "SELECT * FROM read_json(?, format = 'newline_delimited')",
}

# UBIGINT, HUGEINT, UHUGEINT and BIGNUM are left out: their values can exceed the
# 64-bit range of a SQLite INTEGER, so they fall back to TEXT.
_INTEGER_TYPES: Final = frozenset(
    {
        "boolean",
        "tinyint",
        "smallint",
        "integer",
        "bigint",
        "utinyint",
        "usmallint",
        "uinteger",
    }
)
_REAL_TYPES: Final = frozenset({"float", "double", "decimal"})


class DatasetError(ValueError):
    """A data file that cannot be loaded into the report database."""

    def __init__(self, name: str, path: Path, reason: str) -> None:
        """Build the message from the dataset name, its file and the reason."""
        super().__init__(f"Dataset {name!r} ({path}): {reason}")
        self.name = name  # the table name from the front matter
        self.path = path  # the data file
        self.reason = reason  # what went wrong, without the name and the file


def build_database(datasets: Mapping[str, Path]) -> bytes:
    """
    Load each data file into a table named by its key, and return the serialized SQLite database.

    Accepted files are `.csv`, `.parquet`, `.jsonl` and `.ndjson`. Raises DatasetError
    when a name is empty, or a file is missing, has an unknown extension, or cannot be
    read or stored.
    """
    with closing(sqlite3.connect(":memory:")) as database, duckdb.connect() as reader:
        # Without this, TIMESTAMPTZ values follow the build machine's time zone.
        reader.execute("SET TimeZone = 'UTC'")
        for name, path in datasets.items():
            query = _QUERIES.get(path.suffix.lower())
            if not name:
                raise DatasetError(name, path, "the table name is empty")
            if query is None:
                known = ", ".join(_QUERIES)
                reason = f"unknown extension {path.suffix!r}, use one of {known}"
                raise DatasetError(name, path, reason)
            if not path.is_file():
                raise DatasetError(name, path, "the file does not exist")
            columns, rows = _read(reader, name, path, query)
            _write(database, name, path, columns, rows)
        return database.serialize()


def _read(
    reader: duckdb.DuckDBPyConnection, name: str, path: Path, query: str
) -> tuple[list[tuple[str, SqliteType]], list[tuple[SqliteValue, ...]]]:
    """
    Read one data file as SQLite column types and rows.

    Raises DatasetError when DuckDB cannot read the file.
    """
    try:
        result = reader.execute(query, [str(path)])
        columns = [(column[0], _sqlite_type(column[1].id)) for column in result.description or ()]
        rows = [
            tuple(_to_sqlite(value, sqlite_type) for value, (_, sqlite_type) in zip(row, columns, strict=True))
            for row in result.fetchall()
        ]
    except duckdb.Error as error:
        raise DatasetError(name, path, f"cannot read the file: {error}") from error
    return columns, rows


def _write(
    database: sqlite3.Connection,
    name: str,
    path: Path,
    columns: Sequence[tuple[str, SqliteType]],
    rows: Iterable[tuple[SqliteValue, ...]],
) -> None:
    """
    Create one table and insert its rows, in one transaction.

    Raises DatasetError when SQLite cannot store the table.
    """
    definitions = ", ".join(f"{_quote(column)} {sqlite_type}" for column, sqlite_type in columns)
    placeholders = ", ".join("?" * len(columns))
    try:
        with database:
            database.execute(f"CREATE TABLE {_quote(name)} ({definitions})")
            # Safe: identifiers go through _quote and values through placeholders.
            database.executemany(
                f"INSERT INTO {_quote(name)} VALUES ({placeholders})",  # ruff: ignore[suspicious-sql-string-construction]
                rows,
            )
    except sqlite3.Error as error:
        raise DatasetError(name, path, f"cannot store the table: {error}") from error


def _sqlite_type(duckdb_type: str) -> SqliteType:
    """Map a DuckDB type identifier to the SQLite column type for its values."""
    if duckdb_type in _INTEGER_TYPES:
        return "INTEGER"
    if duckdb_type in _REAL_TYPES:
        return "REAL"
    return "TEXT"


def _to_sqlite(value: object, sqlite_type: SqliteType) -> SqliteValue:
    """Convert one DuckDB value to a value that SQLite stores in a column of the given type."""
    if value is None:
        return None
    if sqlite_type == "INTEGER" and isinstance(value, int):
        return int(value)
    if sqlite_type == "REAL" and isinstance(value, float | Decimal):
        return float(value)
    if isinstance(value, date | time):
        return value.isoformat()
    # JSON, not the Python repr, so SQLite json_* functions and the browser can read
    # nested values. `enc_hook=str` covers any type msgspec does not encode.
    if isinstance(value, dict | list):
        return msgspec.json.encode(value, enc_hook=str).decode()
    return str(value)


def _quote(identifier: str) -> str:
    """Quote a table or column name for use in SQL."""
    escaped = identifier.replace('"', '""')
    return f'"{escaped}"'
