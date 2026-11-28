import csv
import io
from typing import BinaryIO
from uuid import UUID

from app.services.parsers.common import ExtractedSegment, ParserError


def _column_name(index: int) -> str:
    name = ""
    while index:
        index, remainder = divmod(index - 1, 26)
        name = chr(65 + remainder) + name
    return name


def parse_csv(file_obj: BinaryIO, *, document_id: UUID) -> list[ExtractedSegment]:
    file_obj.seek(0)
    content = file_obj.read()
    file_obj.seek(0)
    decoded = None
    for encoding in ("utf-8-sig", "utf-16"):
        try:
            decoded = content.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    if decoded is None:
        raise ParserError("CSV must use UTF-8 or UTF-16 text encoding.")

    extracted: list[ExtractedSegment] = []
    document_id_text = str(document_id)
    try:
        rows = csv.reader(io.StringIO(decoded, newline=""), strict=True)
        for row_index, values in enumerate(rows, start=1):
            if not any(value.strip() for value in values):
                continue
            cells = [
                {
                    "coordinate": f"{_column_name(column_index)}{row_index}",
                    "column_index": column_index,
                    "value": value,
                }
                for column_index, value in enumerate(values, start=1)
            ]
            row_text = " | ".join(values)
            extracted.append(
                ExtractedSegment(
                    content_type="row",
                    content_text=row_text,
                    sequence_number=len(extracted) + 1,
                    document_id=document_id_text,
                    metadata_json={
                        "row_index": row_index,
                        "cells": cells,
                    },
                )
            )
            for cell in cells:
                if cell["value"].strip():
                    extracted.append(
                        ExtractedSegment(
                            content_type="text",
                            content_text=cell["value"],
                            sequence_number=len(extracted) + 1,
                            document_id=document_id_text,
                            cell_coordinate=cell["coordinate"],
                            metadata_json={
                                "row_index": row_index,
                                "column_index": cell["column_index"],
                            },
                        )
                    )
    except csv.Error as error:
        raise ParserError("CSV content is malformed.") from error
    if not extracted:
        raise ParserError("CSV contains no non-empty rows.")
    return extracted
