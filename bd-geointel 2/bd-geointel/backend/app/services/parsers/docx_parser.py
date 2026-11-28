from typing import BinaryIO
from uuid import UUID
from zipfile import BadZipFile

from docx import Document
from docx.opc.exceptions import PackageNotFoundError
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph
from lxml.etree import XMLSyntaxError

from app.services.parsers.common import ExtractedSegment, ParserError


def parse_docx(file_obj: BinaryIO, *, document_id: UUID) -> list[ExtractedSegment]:
    file_obj.seek(0)
    try:
        document = Document(file_obj)
    except (
        AttributeError,
        BadZipFile,
        KeyError,
        OSError,
        PackageNotFoundError,
        XMLSyntaxError,
        ValueError,
    ) as error:
        raise ParserError("DOCX document is malformed or unreadable.") from error

    extracted: list[ExtractedSegment] = []
    document_id_text = str(document_id)
    table_index = 0
    for block_index, block in enumerate(document.element.body.iterchildren(), start=1):
        if isinstance(block, CT_P):
            paragraph = Paragraph(block, document)
            text = paragraph.text.strip()
            if not text:
                continue
            style_name = paragraph.style.name if paragraph.style else ""
            content_type = "heading" if style_name.lower().startswith("heading") else "paragraph"
            extracted.append(
                ExtractedSegment(
                    content_type=content_type,
                    content_text=text,
                    sequence_number=len(extracted) + 1,
                    document_id=document_id_text,
                    metadata_json={
                        "block_index": block_index,
                        "style": style_name,
                    },
                )
            )
        elif isinstance(block, CT_Tbl):
            table_index += 1
            table = Table(block, document)
            for row_index, row in enumerate(table.rows, start=1):
                cells = [
                    {
                        "column_index": column_index,
                        "text": cell.text.strip(),
                    }
                    for column_index, cell in enumerate(row.cells, start=1)
                ]
                if not any(cell["text"] for cell in cells):
                    continue
                extracted.append(
                    ExtractedSegment(
                        content_type="row",
                        content_text=" | ".join(cell["text"] for cell in cells),
                        sequence_number=len(extracted) + 1,
                        document_id=document_id_text,
                        metadata_json={
                            "block_index": block_index,
                            "table_index": table_index,
                            "row_index": row_index,
                            "cells": cells,
                        },
                    )
                )
    if not extracted:
        raise ParserError("DOCX contains no extractable text.")
    return extracted
