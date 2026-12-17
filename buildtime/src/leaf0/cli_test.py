from pathlib import Path
import shutil

import pytest
from typer.testing import CliRunner

from leaf0.cli import app

EXAMPLES = Path(__file__).parents[3] / "examples"
EXAMPLE = EXAMPLES / "sales"


@pytest.mark.parametrize(
    ("edit", "output_name", "exit_code", "message"),
    [
        pytest.param(None, None, 0, "Wrote", id="default_output"),
        pytest.param(None, "out.html", 0, "Wrote", id="explicit_output"),
        pytest.param(
            ("SUM(amount)", "SUM(price)"),
            None,
            1,
            "report.md:15: SQL cell 'revenue': no such column: price",
            id="check_problem",
        ),
        pytest.param(
            ("title: Sales Overview", "title: Sales Overview\ntheme: nope"),
            None,
            1,
            "report.md:1: theme 'nope' is not in the stylesheet",
            id="unknown_theme",
        ),
        pytest.param(
            ("yFmt=eur ", "yFormat=eur "),
            None,
            1,
            "report.md:23: <LineChart> has no attribute 'yFormat'; did you mean 'yFmt'?",
            id="attribute_problem",
        ),
        pytest.param(
            ("<BigValue", "<BigVal"),
            None,
            1,
            "report.md:29: unknown component <BigVal>; did you mean <BigValue>?",
            id="structure_error",
        ),
        pytest.param(
            ("./sales.csv", "./missing.csv"),
            None,
            1,
            "the file does not exist",
            id="dataset_error",
        ),
        pytest.param(
            ("```sql revenue", "```sql"),
            None,
            1,
            "report.md:15:",
            id="document_error",
        ),
    ],
)
def test_build(
    tmp_path: Path,
    edit: tuple[str, str] | None,
    output_name: str | None,
    exit_code: int,
    message: str,
) -> None:
    shutil.copytree(EXAMPLE, tmp_path, dirs_exist_ok=True, ignore=shutil.ignore_patterns("*.html"))
    report = tmp_path / "report.md"
    if edit is not None:
        report.write_text(report.read_text().replace(*edit), encoding="utf-8")
    output = tmp_path / (output_name or "report.html")
    arguments = [str(report)]
    if output_name is not None:
        arguments += ["-o", str(output)]

    result = CliRunner().invoke(app, arguments)

    assert result.exit_code == exit_code
    assert message in result.output
    assert output.exists() == (exit_code == 0)


def test_build_dashboard(tmp_path: Path) -> None:
    output = tmp_path / "dashboard.html"

    result = CliRunner().invoke(app, [str(EXAMPLES / "dashboard" / "report.md"), "-o", str(output)])

    assert result.exit_code == 0, result.output
    assert 'data-theme="leaf0-crocus"' in output.read_text(encoding="utf-8")
