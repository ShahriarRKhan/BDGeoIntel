import json
import logging
import os
import unicodedata
from pathlib import Path
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.intelligence import District, Division, GeographicAlias, Source

logger = logging.getLogger(__name__)
SOURCE_TITLE = "DRIP MapViewer district boundaries"
SOURCE_URL = "http://drip.plancomm.gov.bd/js/maps/map_data/dist.js"
SOURCE_NOTES = (
    "Imported from the project boundary GeoJSON. The publisher does not state a license "
    "or CRS; geometry and coordinates remain unverified and are not authoritative."
)
DEFAULT_SEED_PATH = (
    Path(__file__).resolve().parents[2] / "src" / "data" / "bangladeshDistrictBoundaries.json"
)


def _normalize_name(value: str) -> str:
    return " ".join(unicodedata.normalize("NFC", value).split()).casefold()


def _load_features(path: Path) -> list[dict[str, Any]]:
    with path.open(encoding="utf-8") as seed_file:
        collection = json.load(seed_file)
    if collection.get("type") != "FeatureCollection":
        raise ValueError("Geographic seed must be a GeoJSON FeatureCollection.")
    features = collection.get("features")
    if not isinstance(features, list) or not features:
        raise ValueError("Geographic seed contains no features.")
    divisions: dict[str, str] = {}
    district_codes: set[str] = set()
    for feature in features:
        properties = feature.get("properties") or {}
        geometry = feature.get("geometry") or {}
        required = ("div_code", "div_name", "dist_code", "dist_name", "CNT_LAT", "CNT_LONG")
        if any(properties.get(key) in (None, "") for key in required):
            raise ValueError("Geographic seed feature is missing required properties.")
        if geometry.get("type") not in {"Polygon", "MultiPolygon"}:
            raise ValueError("Geographic seed contains an unsupported geometry type.")
        if not isinstance(geometry.get("coordinates"), list) or not geometry["coordinates"]:
            raise ValueError("Geographic seed feature contains empty geometry.")
        if not isinstance(properties["div_name"], str) or not isinstance(properties["dist_name"], str):
            raise ValueError("Geographic seed feature contains a non-text geography name.")
        division_code = str(properties["div_code"])
        division_name = properties["div_name"].strip()
        if division_code in divisions and divisions[division_code] != division_name:
            raise ValueError(f"Division code {division_code} maps to multiple names.")
        divisions[division_code] = division_name
        district_code = str(properties["dist_code"])
        if district_code in district_codes:
            raise ValueError(f"Geographic seed contains duplicate district code {district_code}.")
        district_codes.add(district_code)
        latitude = float(properties["CNT_LAT"])
        longitude = float(properties["CNT_LONG"])
        if not -90 <= latitude <= 90 or not -180 <= longitude <= 180:
            raise ValueError(f"District code {district_code} has invalid center coordinates.")
    if len(divisions) != 8 or len(district_codes) != 64:
        raise ValueError(
            "Expected geographic seed with 8 divisions and 64 districts; "
            f"got {len(divisions)} divisions and {len(district_codes)} districts."
        )
    return features


def _multi_polygon(geometry: dict[str, Any]) -> dict[str, Any]:
    if geometry["type"] == "Polygon":
        return {"type": "MultiPolygon", "coordinates": [geometry["coordinates"]]}
    return geometry


def _add_alias(
    db: Session,
    *,
    name: str,
    division_id: UUID | None = None,
    district_id: UUID | None = None,
    source_id: UUID,
) -> None:
    normalized_name = _normalize_name(name)
    query = select(GeographicAlias.id).where(
        GeographicAlias.normalized_name == normalized_name
    )
    if division_id is not None:
        query = query.where(GeographicAlias.division_id == division_id)
    else:
        query = query.where(GeographicAlias.district_id == district_id)
    if db.scalar(query) is None:
        db.add(
            GeographicAlias(
                name=name,
                normalized_name=normalized_name,
                language="en",
                division_id=division_id,
                district_id=district_id,
                source_id=source_id,
            )
        )


def seed_geography(db: Session, path: Path) -> dict[str, int]:
    features = _load_features(path)
    source = db.scalar(select(Source).where(Source.url == SOURCE_URL))
    if source is None:
        source = Source(
            title=SOURCE_TITLE,
            organization="Planning Commission Bangladesh",
            url=SOURCE_URL,
            license_name="unknown",
            verification_status="unverified",
            notes=SOURCE_NOTES,
        )
        db.add(source)
        db.flush()

    divisions_by_code: dict[str, Division] = {}
    for feature in features:
        properties = feature["properties"]
        division_code = str(properties["div_code"])
        if division_code in divisions_by_code:
            continue
        division = db.scalar(select(Division).where(Division.code == division_code))
        if division is None:
            division = Division(
                code=division_code,
                name=str(properties["div_name"]).strip(),
                source_id=source.id,
            )
            db.add(division)
            db.flush()
        elif division.name != str(properties["div_name"]).strip():
            raise ValueError(f"Existing division code {division_code} has a different name.")
        divisions_by_code[division_code] = division
        _add_alias(
            db,
            name=division.name,
            division_id=division.id,
            source_id=source.id,
        )

    for feature in features:
        properties = feature["properties"]
        district_code = str(properties["dist_code"])
        division = divisions_by_code[str(properties["div_code"])]
        district = db.scalar(select(District).where(District.code == district_code))
        if district is None:
            district = District(
                code=district_code,
                division_id=division.id,
                name=str(properties["dist_name"]).strip(),
                center_latitude=float(properties["CNT_LAT"]),
                center_longitude=float(properties["CNT_LONG"]),
                geometry_source_id=source.id,
                geometry_status="unverified",
            )
            db.add(district)
            db.flush()
            if db.bind is not None and db.bind.dialect.name == "postgresql":
                district.geometry = func.ST_SetSRID(
                    func.ST_GeomFromGeoJSON(json.dumps(_multi_polygon(feature["geometry"]))),
                    4326,
                )
        elif (
            district.name != str(properties["dist_name"]).strip()
            or district.division_id != division.id
        ):
            raise ValueError(f"Existing district code {district_code} conflicts with the seed.")
        _add_alias(
            db,
            name=district.name,
            district_id=district.id,
            source_id=source.id,
        )

    db.commit()
    return {"divisions": len(divisions_by_code), "districts": len(features)}


def main() -> None:
    seed_path = Path(os.environ.get("GEOINTEL_GEOGRAPHY_SEED_PATH", DEFAULT_SEED_PATH))
    if not seed_path.is_file():
        raise FileNotFoundError(f"Geographic seed file was not found: {seed_path}")
    with SessionLocal() as db:
        counts = seed_geography(db, seed_path)
    logger.info(
        "Loaded geographic reference records: %d divisions, %d districts",
        counts["divisions"],
        counts["districts"],
    )


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    main()
