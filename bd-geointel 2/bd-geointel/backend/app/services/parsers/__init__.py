from pathlib import Path
from typing import BinaryIO
from uuid import UUID

from app.services.parsers.common import ExtractedSegment, ParserError
from app.services.parsers.csv_parser import parse_csv
from app.services.parsers.docling_parser import parse_pdf_with_docling
from app.services.parsers.docx_parser import parse_docx
from app.services.parsers.pdf_parser import parse_pdf
from app.services.parsers.xlsx_parser import parse_xlsx


def parse_document(
    *,
    filename: str,
    file_obj: BinaryIO,
    document_id: UUID,
    ocr_enabled: bool = False,
    ocr_languages: str = "ben+eng",
    docling_enabled: bool = False,
) -> list[ExtractedSegment]:
    extension = Path(filename).suffix.lower()
    if extension == ".pdf":
        if docling_enabled:
            return parse_pdf_with_docling(
                filename=filename,
                file_obj=file_obj,
                document_id=document_id,
                ocr_enabled=ocr_enabled,
                ocr_languages=ocr_languages,
            )
        return parse_pdf(
            file_obj,
            document_id=document_id,
            ocr_enabled=ocr_enabled,
            ocr_languages=ocr_languages,
        )
    if extension == ".csv":
        return parse_csv(file_obj, document_id=document_id)
    if extension == ".docx":
        return parse_docx(file_obj, document_id=document_id)
    if extension == ".xlsx":
        return parse_xlsx(file_obj, document_id=document_id)
    raise ParserError("This document format is not supported.")


__all__ = ["ExtractedSegment", "ParserError", "parse_document"]
