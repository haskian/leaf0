"""Names that only a framework or the schema file uses, so vulture must read them as used."""

from leaf0 import bundle, cli, schema

bundle._Slots.handle_starttag  # HTMLParser calls it
cli.build  # Typer registers it as the command
# schema.json names these attribute types; AttrType(value) looks them up.
schema.AttrType.COLUMN
schema.AttrType.COLUMNS
schema.AttrType.FMT
schema.AttrType.STRING
schema.AttrType.VALUE
