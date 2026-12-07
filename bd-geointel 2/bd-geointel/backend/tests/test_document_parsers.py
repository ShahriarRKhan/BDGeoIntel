import io
import sys
from enum import Enum
from types import ModuleType, SimpleNamespace
from uuid import UUID
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from docx import Document
from openpyxl import Workbook
from pypdf import PdfWriter

from app.services.parsers import ParserError, parse_document
from app.services.parsers import pdf_parser


DOCUMENT_ID = UUID("b1ef8d5f-044f-4ceb-87a5-82703a4df722")


def _pdf_with_text(text: str) -> bytes:
    stream = f"BT /F1 14 Tf 50 200 Td ({text}) Tj ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        (
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>"
        ),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        f"<< /Length {len(stream)} >>\nstream\n".encode() + stream + b"\nendstream",
    ]
    output = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for index, body in enumerate(objects, start=1):
        offsets.append(len(output))
        output.extend(f"{index} 0 obj\n".encode() + body + b"\nendobj\n")
    xref_offset = len(output)
    output.extend(f"xref\n0 {len(offsets)}\n".encode())
    output.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode())
    output.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\n"
        f"startxref\n{xref_offset}\n%%EOF\n".encode()
    )
    return bytes(output)


def _docx_with_mixed_content() -> bytes:
    document = Document()
    document.add_heading("District report", level=1)
    document.add_paragraph("বাংলা তথ্য")
    table = document.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "জেলা"
    table.cell(0, 1).text = "ঢাকা"
    output = io.BytesIO()
    document.save(output)
    return output.getvalue()


def _xlsx_with_bangla() -> bytes:
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "জেলা"
    worksheet.append(["নাম", "মান"])
    worksheet.append(["ঢাকা", 42])
    workbook.create_sheet("Empty")
    output = io.BytesIO()
    workbook.save(output)
    return output.getvalue()


def test_csv_preserves_bangla_rows_and_cell_coordinates():
    extracted = parse_document(
        filename="জেলা.csv",
        file_obj=io.BytesIO("নাম,মান\nঢাকা,৪২\n".encode("utf-16")),
        document_id=DOCUMENT_ID,
    )

    row = next(
        item for item in extracted
        if item.content_type == "row" and item.metadata_json["row_index"] == 2
    )
    cell = next(item for item in extracted if item.cell_coordinate == "A2")
    assert row.content_text == "ঢাকা | ৪২"
    assert row.metadata_json["row_index"] == 2
    assert cell.content_text == "ঢাকা"
    assert cell.document_id == str(DOCUMENT_ID)


def test_docx_preserves_paragraph_table_order_and_positions():
    extracted = parse_document(
        filename="report.docx",
        file_obj=io.BytesIO(_docx_with_mixed_content()),
        document_id=DOCUMENT_ID,
    )

    assert extracted[0].content_type == "heading"
    assert extracted[1].content_text == "বাংলা তথ্য"
    table_row = next(item for item in extracted if item.content_type == "row")
    assert table_row.content_text == "জেলা | ঢাকা"
    assert table_row.metadata_json["table_index"] == 1
    assert table_row.metadata_json["row_index"] == 1
    assert table_row.metadata_json["cells"][1]["column_index"] == 2


def test_xlsx_preserves_workbook_sheet_rows_and_cell_coordinates():
    extracted = parse_document(
        filename="districts.xlsx",
        file_obj=io.BytesIO(_xlsx_with_bangla()),
        document_id=DOCUMENT_ID,
    )

    assert any(item.content_text == "Empty" for item in extracted)
    row = next(
        item for item in extracted
        if (
            item.content_type == "row"
            and item.sheet_name == "জেলা"
            and item.metadata_json["row_index"] == 2
        )
    )
    cell = next(item for item in extracted if item.cell_coordinate == "A2")
    assert row.metadata_json["row_index"] == 2
    assert row.metadata_json["cells"][0]["coordinate"] == "A2"
    assert cell.content_text == "ঢাকা"


def test_pdf_preserves_page_number_and_ocr_for_scanned_pages(monkeypatch):
    extracted_text = parse_document(
        filename="report.pdf",
        file_obj=io.BytesIO(_pdf_with_text("District report")),
        document_id=DOCUMENT_ID,
    )
    assert extracted_text[0].content_text == "District report"
    assert extracted_text[0].page_number == 1
    assert extracted_text[0].metadata_json["ocr"] is False

    writer = PdfWriter()
    writer.add_blank_page(width=300, height=300)
    scanned_pdf = io.BytesIO()
    writer.write(scanned_pdf)
    monkeypatch.setattr(pdf_parser, "_ocr_page", lambda *_args: "বাংলা প্রতিবেদন")
    extracted_ocr = parse_document(
        filename="scan.pdf",
        file_obj=io.BytesIO(scanned_pdf.getvalue()),
        document_id=DOCUMENT_ID,
        ocr_enabled=True,
    )
    assert extracted_ocr[0].content_text == "বাংলা প্রতিবেদন"
    assert extracted_ocr[0].metadata_json["ocr"] is True


def _install_docling_stubs(monkeypatch, *, conversion_status):
    captured = {}

    class FakeInput:
        def release(self):
            self.released = True

    class FakeDocument:
        pages = {1: object(), 2: object()}

        def export_to_markdown(self, *, page_no):
            return {1: "First page", 2: "বাংলা দ্বিতীয় পৃষ্ঠা"}[page_no]

    class FakePipelineOptions:
        def __init__(self, *, do_ocr, document_timeout):
            self.do_ocr = do_ocr
            self.document_timeout = document_timeout

    class FakeTesseractOptions:
        def __init__(self, *, lang):
            self.lang = lang

    class FakeConverter:
        def __init__(self, *, allowed_formats, format_options):
            captured["allowed_formats"] = allowed_formats
            captured["format_options"] = format_options

        def convert(self, source, *, max_num_pages):
            captured["source_bytes"] = source.read_bytes()
            captured["max_num_pages"] = max_num_pages
            captured["input"] = FakeInput()
            return SimpleNamespace(
                status=FakeStatus[conversion_status],
                document=FakeDocument(),
                input=captured["input"],
            )

    class FakeStatus(Enum):
        SUCCESS = "success"
        PARTIAL_SUCCESS = "partial_success"

    class FakeFormat(Enum):
        PDF = "pdf"

    def fake_module(name, **attributes):
        module = ModuleType(name)
        module.__dict__.update(attributes)
        if name in {"docling", "docling.datamodel"}:
            module.__path__ = []
        monkeypatch.setitem(sys.modules, name, module)

    fake_module("docling")
    fake_module("docling.datamodel")
    fake_module(
        "docling.datamodel.base_models",
        ConversionStatus=FakeStatus,
        InputFormat=FakeFormat,
    )
    fake_module(
        "docling.datamodel.pipeline_options",
        PdfPipelineOptions=FakePipelineOptions,
        TesseractCliOcrOptions=FakeTesseractOptions,
    )
    fake_module(
        "docling.document_converter",
        DocumentConverter=FakeConverter,
        PdfFormatOption=lambda *, pipeline_options: SimpleNamespace(
            pipeline_options=pipeline_options
        ),
    )
    fake_module("docling.exceptions", BaseError=RuntimeError)
    return captured, FakeFormat


def test_docling_pdf_extraction_preserves_pages_and_uses_configured_ocr(monkeypatch):
    captured, format_type = _install_docling_stubs(
        monkeypatch,
        conversion_status="SUCCESS",
    )
    content = _pdf_with_text("Docling input")
    source = io.BytesIO(content)

    extracted = parse_document(
        filename="report.pdf",
        file_obj=source,
        document_id=DOCUMENT_ID,
        ocr_enabled=True,
        ocr_languages="ben+eng",
        docling_enabled=True,
    )

    assert [segment.page_number for segment in extracted] == [1, 2]
    assert extracted[1].content_text == "বাংলা দ্বিতীয় পৃষ্ঠা"
    assert all(segment.metadata_json["parser"] == "docling" for segment in extracted)
    assert captured["source_bytes"] == content
    assert captured["max_num_pages"] == pdf_parser.MAX_PDF_PAGES
    assert captured["allowed_formats"] == [format_type.PDF]
    pdf_options = captured["format_options"][format_type.PDF].pipeline_options
    assert pdf_options.do_ocr is True
    assert pdf_options.document_timeout == 120
    assert pdf_options.ocr_options.lang == ["ben", "eng"]
    assert captured["input"].released is True
    assert source.tell() == 0


def test_docling_rejects_partial_pdf_conversion(monkeypatch):
    captured, _format_type = _install_docling_stubs(
        monkeypatch,
        conversion_status="PARTIAL_SUCCESS",
    )

    with pytest.raises(ParserError, match="could not completely process"):
        parse_document(
            filename="partial.pdf",
            file_obj=io.BytesIO(_pdf_with_text("Partial result")),
            document_id=DOCUMENT_ID,
            docling_enabled=True,
        )

    assert captured["input"].released is True


@pytest.mark.parametrize(
    ("filename", "content"),
    [
        ("empty.csv", b"\xef\xbb\xbf"),
        ("malformed.csv", b"\xff\xfe\x00"),
        ("empty.docx", b""),
        ("malformed.xlsx", b"not a workbook"),
        ("malformed.pdf", b"not a PDF"),
    ],
)
def test_empty_or_malformed_documents_return_clear_parser_errors(filename, content):
    with pytest.raises(ParserError):
        parse_document(
            filename=filename,
            file_obj=io.BytesIO(content),
            document_id=DOCUMENT_ID,
        )


def test_empty_docx_and_workbook_are_rejected():
    empty_docx = Document()
    docx_bytes = io.BytesIO()
    empty_docx.save(docx_bytes)
    with pytest.raises(ParserError, match="no extractable text"):
        parse_document(
            filename="empty.docx",
            file_obj=io.BytesIO(docx_bytes.getvalue()),
            document_id=DOCUMENT_ID,
        )

    workbook = Workbook()
    xlsx_bytes = io.BytesIO()
    workbook.save(xlsx_bytes)
    with pytest.raises(ParserError, match="no sheets or extractable cells"):
        parse_document(
            filename="empty.xlsx",
            file_obj=io.BytesIO(xlsx_bytes.getvalue()),
            document_id=DOCUMENT_ID,
        )


def test_csv_rejects_an_unclosed_quoted_field():
    with pytest.raises(ParserError, match="CSV content is malformed"):
        parse_document(
            filename="malformed.csv",
            file_obj=io.BytesIO(b'"unclosed value'),
            document_id=DOCUMENT_ID,
        )


def test_docx_archive_parser_does_not_extract_unsupported_formats():
    archive = io.BytesIO()
    with ZipFile(archive, "w", ZIP_DEFLATED) as zipped:
        zipped.writestr("[Content_Types].xml", "<Types/>")
        zipped.writestr("word/document.xml", "<document/>")
    with pytest.raises(ParserError):
        parse_document(
            filename="report.docx",
            file_obj=io.BytesIO(archive.getvalue()),
            document_id=DOCUMENT_ID,
        )
