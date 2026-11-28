from dataclasses import dataclass, field
from typing import Any


class ParserError(ValueError):
    """Raised when an uploaded document cannot be safely extracted."""


@dataclass(frozen=True)
class ExtractedSegment:
    content_type: str
    content_text: str
    sequence_number: int
    document_id: str
    page_number: int | None = None
    sheet_name: str | None = None
    cell_coordinate: str | None = None
    metadata_json: dict[str, Any] = field(default_factory=dict)
