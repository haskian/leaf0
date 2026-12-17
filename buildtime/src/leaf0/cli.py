"""Command line entry point."""

from typing import Annotated
lazy from pathlib import Path

import typer

from leaf0.bundle import asset_text, render_page
from leaf0.checks import check_report, themes_in
from leaf0.datasets import DatasetError, build_database
from leaf0.document import DocumentError, parse_report

# One command, so Typer runs it as `leaf0 REPORT` with no subcommand.
app = typer.Typer(no_args_is_help=True)


@app.command(help="Build one self-contained HTML page from a Markdown report and its data.")
def build(
    report: Annotated[Path, typer.Argument(exists=True, dir_okay=False, help="Markdown report.")],
    output: Annotated[
        Path | None,
        typer.Option("--output", "-o", help="HTML file; defaults to REPORT.html."),
    ] = None,
) -> None:
    """
    Parse, load, check and bundle a report into one HTML file.

    The command line help text comes from the decorator, not from this docstring.
    When the report or its data has problems, the command writes them to stderr
    and exits with status 1.
    """
    try:
        parsed = parse_report(report)
        database = build_database(parsed.datasets)
    except (DocumentError, DatasetError) as error:
        typer.echo(str(error), err=True)
        raise typer.Exit(1) from error
    problems = check_report(parsed, database, themes_in(asset_text("style.css")))
    for problem in problems:
        typer.echo(f"{report}:{problem.line}: {problem.message}", err=True)
    if problems:
        raise typer.Exit(1)
    target = output or report.with_suffix(".html")
    target.write_text(render_page(parsed, database), encoding="utf-8")
    typer.echo(f"Wrote {target}")
