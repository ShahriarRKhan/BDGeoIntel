"""Add manual district observation claims and seed predefined attributes."""

from datetime import datetime, timezone
from typing import Sequence, Union
from uuid import uuid4

from alembic import op
import sqlalchemy as sa

revision: str = "0005_district_observation_workflow"
down_revision: Union[str, None] = "0004_extracted_content"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column(
        "alembic_version",
        "version_num",
        existing_type=sa.String(length=32),
        type_=sa.String(length=64),
        existing_nullable=False,
    )

    with op.batch_alter_table("candidate_claims") as batch_op:
        batch_op.alter_column("file_id", existing_type=sa.Uuid(), nullable=True)

    categories = sa.table(
        "attribute_categories",
        sa.column("id", sa.Uuid()),
        sa.column("name", sa.String()),
        sa.column("description", sa.Text()),
    )
    units = sa.table(
        "units",
        sa.column("id", sa.Uuid()),
        sa.column("code", sa.String()),
        sa.column("name", sa.String()),
        sa.column("symbol", sa.String()),
        sa.column("description", sa.Text()),
    )
    attributes = sa.table(
        "attribute_definitions",
        sa.column("id", sa.Uuid()),
        sa.column("key", sa.String()),
        sa.column("name", sa.String()),
        sa.column("value_type", sa.String()),
        sa.column("category_id", sa.Uuid()),
        sa.column("default_unit_id", sa.Uuid()),
        sa.column("description", sa.Text()),
        sa.column("created_at", sa.DateTime(timezone=True)),
    )

    category_id = uuid4()
    op.bulk_insert(categories, [{
        "id": category_id,
        "name": "Demographics",
        "description": "Population and administrative demographic indicators.",
    }])

    unit_rows = [
        ("person", "People", "people"),
        ("percent", "Percent", "%"),
        ("km2", "Square kilometre", "km²"),
        ("person_per_km2", "People per square kilometre", "people/km²"),
        ("count", "Count", ""),
    ]
    unit_ids = {}
    unit_insert_rows = []
    for code, name, symbol in unit_rows:
        unit_id = uuid4()
        unit_ids[code] = unit_id
        unit_insert_rows.append({
            "id": unit_id,
            "code": code,
            "name": name,
            "symbol": symbol,
            "description": None,
        })
    op.bulk_insert(units, unit_insert_rows)

    op.bulk_insert(attributes, [
        {
            "id": uuid4(),
            "key": "population",
            "name": "Population",
            "value_type": "integer",
            "category_id": category_id,
            "default_unit_id": unit_ids["person"],
            "description": "Resident population for the observation period.",
            "created_at": datetime.now(timezone.utc),
        },
        {
            "id": uuid4(),
            "key": "literacy_rate",
            "name": "Literacy rate",
            "value_type": "number",
            "category_id": category_id,
            "default_unit_id": unit_ids["percent"],
            "description": "Literacy rate for the observation period.",
            "created_at": datetime.now(timezone.utc),
        },
        {
            "id": uuid4(),
            "key": "area_km2",
            "name": "Area",
            "value_type": "number",
            "category_id": category_id,
            "default_unit_id": unit_ids["km2"],
            "description": "Administrative area in square kilometres.",
            "created_at": datetime.now(timezone.utc),
        },
        {
            "id": uuid4(),
            "key": "population_density",
            "name": "Population density",
            "value_type": "number",
            "category_id": category_id,
            "default_unit_id": unit_ids["person_per_km2"],
            "description": "Population density for the observation period.",
            "created_at": datetime.now(timezone.utc),
        },
        {
            "id": uuid4(),
            "key": "upazilas_count",
            "name": "Upazila count",
            "value_type": "integer",
            "category_id": category_id,
            "default_unit_id": unit_ids["count"],
            "description": "Number of upazilas in the district.",
            "created_at": datetime.now(timezone.utc),
        },
    ])


def downgrade() -> None:
    op.execute("DELETE FROM attribute_definitions WHERE key IN ('population', 'literacy_rate', 'area_km2', 'population_density', 'upazilas_count')")
    op.execute("DELETE FROM units WHERE code IN ('person', 'percent', 'km2', 'person_per_km2', 'count')")
    op.execute("DELETE FROM attribute_categories WHERE name = 'Demographics'")
    with op.batch_alter_table("candidate_claims") as batch_op:
        batch_op.alter_column("file_id", existing_type=sa.Uuid(), nullable=False)
