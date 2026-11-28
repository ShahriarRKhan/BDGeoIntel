from io import BytesIO
from typing import BinaryIO
from uuid import UUID

from pypdf import PdfReader
from pypdf.errors import PdfReadError

from app.services.parsers.common import ExtractedSegment, ParserError

MAX_PDF_PAGES = 1000
MAX_OCR_PAGES = 100


def _ocr_page(pdf_bytes: bytes, page_number: int, languages: str) -> str:
    from pdf2image import convert_from_bytes
    from pdf2image.exceptions import (
        PDFInfoNotInstalledError,
        PDFPageCountError,
        PDFSyntaxError,
    )
    from pytesseract import TesseractError
    from pytesseract.pytesseract import TesseractNotFoundError

    try:
        images = convert_from_bytes(
            pdf_bytes,
            first_page=page_number,
            last_page=page_number,
            dpi=200,
            fmt="png",
            thread_count=1,
        )
        if not images:
            return ""
        import pytesseract

        return pytesseract.image_to_string(images[0], lang=languages).strip()
    except (
        PDFInfoNotInstalledError,
        PDFPageCountError,
        PDFSyntaxError,
        TesseractError,
        TesseractNotFoundError,
        OSError,
    ) as error:
        raise ParserError(
            "PDF OCR failed; verify Poppler, Tesseract, and the configured language data."
        ) from error


def parse_pdf(
    file_obj: BinaryIO,
    *,
    document_id: UUID,
    ocr_enabled: bool = False,
    ocr_languages: str = "ben+eng",
) -> list[ExtractedSegment]:
    file_obj.seek(0)
    pdf_bytes = file_obj.read()
    file_obj.seek(0)
    try:
        reader = PdfReader(BytesIO(pdf_bytes), strict=False)
        if reader.is_encrypted:
            raise ParserError("Encrypted PDFs are not supported.")
        if len(reader.pages) > MAX_PDF_PAGES:
            raise ParserError(f"PDF exceeds the {MAX_PDF_PAGES}-page processing limit.")
    except (PdfReadError, OSError, ValueError) as error:
        if isinstance(error, ParserError):
            raise
        raise ParserError("PDF is malformed or unreadable.") from error
    if not reader.pages:
        raise ParserError("PDF contains no pages.")

    extracted: list[ExtractedSegment] = []
    ocr_pages = 0
    for page_number, page in enumerate(reader.pages, start=1):
        try:
            text = (page.extract_text() or "").strip()
        except (PdfReadError, ValueError) as error:
            raise ParserError(f"PDF page {page_number} could not be read.") from error
        used_ocr = False
        if not text and ocr_enabled:
            ocr_pages += 1
            if ocr_pages > MAX_OCR_PAGES:
                raise ParserError(f"PDF exceeds the {MAX_OCR_PAGES}-page OCR limit.")
            text = _ocr_page(pdf_bytes, page_number, ocr_languages)
            used_ocr = True
        if text:
            extracted.append(
                ExtractedSegment(
                    content_type="text",
                    content_text=text,
                    sequence_number=len(extracted) + 1,
                    document_id=str(document_id),
                    page_number=page_number,
                    metadata_json={"ocr": used_ocr},
                )
            )
    if not extracted:
        if not ocr_enabled:
            raise ParserError("PDF contains no extractable text; scanned-page OCR is disabled.")
        raise ParserError("PDF contains no extractable text.")
    return extracted
