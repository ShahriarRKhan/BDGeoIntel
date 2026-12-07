import csv
import ast
import re
from pathlib import Path


SCHEMA_FIELDS = [
    "ID",
    "Priority",
    "Role",
    "Category",
    "Setup",
    "Steps",
    "Expected",
    "Automation",
]
WORKFLOW_FIELDS = [
    "Test Case ID",
    "Module / Feature",
    "Requirement ID",
    "Test Title / Summary",
    "Priority",
    "Preconditions",
    "Test Steps",
    "Test Data",
    "Expected Result",
    "Actual Result",
    "Status",
    "Bug / Defect ID",
    "Environment",
    "Executed By",
    "Execution Date",
]


def test_admin_automation_matrix_uses_the_8_column_schema():
    matrix_path = Path(__file__).parent / "data" / "admin-test-automation.csv"

    with matrix_path.open("r", encoding="utf-8", newline="") as matrix_file:
        reader = csv.DictReader(matrix_file)
        rows = list(reader)

    assert reader.fieldnames == SCHEMA_FIELDS
    assert len(rows) == 50

    ids = [row["ID"] for row in rows]
    assert ids == [f"ADM-{index:03d}" for index in range(1, 51)]
    assert len(set(ids)) == 50

    for row in rows:
        assert all(row[field] for field in SCHEMA_FIELDS)
        assert row["Priority"] in {"P0", "P1"}
        assert row["Automation"] in {"MANUAL:UI", "MANUAL:UI/API", "PARTIAL:MANUAL/API", "PARTIAL:MANUAL/UI"} or (
            row["Automation"].startswith("PYTEST:")
        )

        if row["Automation"].startswith("PYTEST:"):
            references = row["Automation"].removeprefix("PYTEST:").split(";")
            for reference in references:
                match = re.fullmatch(
                    r"(.+\.py)::test_[A-Za-z0-9_]+",
                    reference,
                )
                assert match, f"{row['ID']} has invalid pytest reference: {reference}"

                test_file = Path(__file__).parent / match.group(1)
                if not test_file.exists():
                    test_file = Path(__file__).parent / match.group(1).split("/")[-1]
                assert test_file.exists(), f"{row['ID']} references missing file: {reference}"

                syntax_tree = ast.parse(test_file.read_text(encoding="utf-8"))
                test_names = {
                    node.name
                    for node in ast.walk(syntax_tree)
                    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
                }
                test_name = reference.rsplit("::", 1)[1]
                assert test_name in test_names, (
                    f"{row['ID']} references missing test: {reference}"
                )


def test_admin_workplace_matrix_uses_requested_schema_and_valid_test_references():
    matrix_path = Path(__file__).parents[2] / "docs" / "ADMIN_WORKPLACE_TEST_CASES.csv"

    with matrix_path.open("r", encoding="utf-8", newline="") as matrix_file:
        reader = csv.DictReader(matrix_file)
        rows = list(reader)

    assert reader.fieldnames == WORKFLOW_FIELDS
    assert len(rows) == 20
    assert [row["Test Case ID"] for row in rows] == [
        f"ADMW-{index:03d}" for index in range(1, 21)
    ]
    assert len({row["Test Case ID"] for row in rows}) == len(rows)

    for row in rows:
        assert all(
            row[field]
            for field in WORKFLOW_FIELDS
            if field != "Execution Date"
        )
        assert row["Priority"] in {"Critical", "High", "Medium", "Low"}
        assert row["Status"] in {"Not Run", "Pass", "Fail", "Blocked", "Skipped"}

        if row["Status"] == "Pass":
            assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", row["Execution Date"])
            references = re.findall(
                r"([A-Za-z0-9_./-]+\.py)::(test_[A-Za-z0-9_]+)",
                row["Actual Result"],
            )
            assert references, f"{row['Test Case ID']} has no automated test reference"
            for filename, test_name in references:
                test_file = Path(__file__).parent / filename
                if not test_file.exists():
                    test_file = Path(__file__).parent / Path(filename).name
                assert test_file.exists(), (
                    f"{row['Test Case ID']} references missing file: {filename}"
                )
                syntax_tree = ast.parse(test_file.read_text(encoding="utf-8"))
                test_names = {
                    node.name
                    for node in ast.walk(syntax_tree)
                    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
                }
                assert test_name in test_names, (
                    f"{row['Test Case ID']} references missing test: {test_name}"
                )
        else:
            assert row["Actual Result"].startswith("Not run")
            assert row["Execution Date"] == ""
