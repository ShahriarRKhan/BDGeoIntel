from typing import BinaryIO
from uuid import UUID
from zipfile import BadZipFile

from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException
from xml.etree.ElementTree import ParseError

from app.services.parsers.common import ExtractedSegment, ParserError


def parse_xlsx(file_obj: BinaryIO, *, document_id: UUID) -> list[ExtractedSegment]:
    file_obj.seek(0)
    try:
        workbook = load_workbook(file_obj, read_only=True, data_only=True)
    except (BadZipFile, InvalidFileException, OSError, ParseError, ValueError) as error:
        raise ParserError("XLSX workbook is malformed or unreadable.") from error

    extracted: list[ExtractedSegment] = []
    document_id_text = str(document_id)
    has_cells = False
    try:
        for sheet_index, worksheet in enumerate(workbook.worksheets, start=1):
            extracted.append(
                ExtractedSegment(
                    content_type="heading",
                    content_text=worksheet.title,
                    sequence_number=len(extracted) + 1,
                    document_id=document_id_text,
                    sheet_name=worksheet.title,
                    metadata_json={"sheet_index": sheet_index},
                )
            )
            for row_index, row in enumerate(worksheet.iter_rows(), start=1):
                cells = [
                    {
                        "coordinate": cell.coordinate,
                        "column_index": cell.column,
                        "value": str(cell.value),
                    }
                    for cell in row
                    if cell.value is not None
                ]
                if not cells:
                    continue
                has_cells = True
                extracted.append(
                    ExtractedSegment(
                        content_type="row",
                        content_text=" | ".join(cell["value"] for cell in cells),
                        sequence_number=len(extracted) + 1,
                        document_id=document_id_text,
                        sheet_name=worksheet.title,
                        metadata_json={
                            "sheet_index": sheet_index,
                            "row_index": row_index,
                            "cells": cells,
                        },
                    )
                )
                for cell in cells:
                    extracted.append(
                        ExtractedSegment(
                            content_type="text",
                            content_text=cell["value"],
                            sequence_number=len(extracted) + 1,
                            document_id=document_id_text,
                            sheet_name=worksheet.title,
                            cell_coordinate=cell["coordinate"],
                            metadata_json={
                                "sheet_index": sheet_index,
                                "row_index": row_index,
                                "column_index": cell["column_index"],
                            },
                        )
                    )
    except (BadZipFile, OSError, ParseError, ValueError) as error:
        raise ParserError("XLSX workbook is malformed or unreadable.") from error
    finally:
        workbook.close()
    if not has_cells:
        raise ParserError("XLSX workbook contains no sheets or extractable cells.")
    return extracted
