import shutil
import tempfile
from pathlib import Path
from typing import BinaryIO
from uuid import UUID

from app.services.parsers.common import ExtractedSegment, ParserError
from app.services.parsers.pdf_parser import MAX_PDF_PAGES


def parse_pdf_with_docling(
    *,
    filename: str,
    file_obj: BinaryIO,
    document_id: UUID,
    ocr_enabled: bool,
    ocr_languages: str,
) -> list[ExtractedSegment]:
    try:
        from docling.datamodel.base_models import ConversionStatus, InputFormat
        from docling.datamodel.pipeline_options import (
            PdfPipelineOptions,
            TesseractCliOcrOptions,
        )
        from docling.document_converter import (
            DocumentConverter,
            PdfFormatOption,
        )
        from docling.exceptions import BaseError
    except ImportError as error:
        raise ParserError(
            "Docling processing is enabled but Docling is not installed. "
            "Install the backend requirements and retry."
        ) from error

    result = None
    try:
        pipeline_options = PdfPipelineOptions(
            do_ocr=ocr_enabled,
            document_timeout=120,
        )
        if ocr_enabled:
            pipeline_options.ocr_options = TesseractCliOcrOptions(
                lang=[language for language in ocr_languages.split("+") if language]
            )

        converter = DocumentConverter(
            allowed_formats=[InputFormat.PDF],
            format_options={
                InputFormat.PDF: PdfFormatOption(pipeline_options=pipeline_options)
            },
        )
        file_obj.seek(0)
        with tempfile.TemporaryDirectory(prefix="geointel-docling-") as directory:
            try:
                source_path = Path(directory) / "upload.pdf"
                with source_path.open("wb") as source_file:
                    shutil.copyfileobj(file_obj, source_file)

                result = converter.convert(
                    source_path,
                    max_num_pages=MAX_PDF_PAGES,
                )
                if result.status != ConversionStatus.SUCCESS:
                    raise ParserError(
                        f"Docling could not completely process {filename} "
                        f"(status: {result.status})."
                    )

                extracted = []
                for page_number in sorted(result.document.pages):
                    text = result.document.export_to_markdown(
                        page_no=page_number,
                    ).strip()
                    if text:
                        extracted.append(
                            ExtractedSegment(
                                content_type="text",
                                content_text=text,
                                sequence_number=len(extracted) + 1,
                                document_id=str(document_id),
                                page_number=page_number,
                                metadata_json={"parser": "docling"},
                            )
                        )

                if not extracted:
                    raise ParserError("PDF contains no extractable text.")
                return extracted
            finally:
                if result is not None:
                    result.input.release()
    except ParserError:
        raise
    except (BaseError, OSError, ValueError) as error:
        raise ParserError(f"Docling could not process {filename}: {error}") from error
    finally:
        file_obj.seek(0)
