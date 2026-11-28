import csv
import io
import zipfile
from pathlib import Path, PurePosixPath
from typing import BinaryIO

from fastapi import HTTPException, status

SUPPORTED_TYPES: dict[str, tuple[str, ...]] = {
    ".pdf": ("application/pdf",),
    ".docx": (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/zip",
    ),
    ".xlsx": (
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/zip",
    ),
    ".csv": ("text/csv", "application/csv", "text/plain"),
}
ARCHIVE_REQUIRED_CONTENTS = {
    ".docx": {"[Content_Types].xml", "word/document.xml"},
    ".xlsx": {"[Content_Types].xml", "xl/workbook.xml"},
}
MAX_ARCHIVE_FILES = 10_000
MAX_ARCHIVE_UNCOMPRESSED_BYTES = 100 * 1024 * 1024
MAX_ARCHIVE_MEMBER_BYTES = 50 * 1024 * 1024
MAX_ARCHIVE_COMPRESSION_RATIO = 200


def safe_display_name(filename: str | None) -> str:
    raw_name = (filename or "").replace("\\", "/").split("/")[-1]
    name = "".join(
        character for character in raw_name
        if character.isprintable() and character not in {'"', "\\", "/"}
    ).strip()
    if not name or name in {".", ".."} or len(name) > 512:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Each upload must have a valid filename of at most 512 characters.",
        )
    return name


def _validate_csv(file_obj: BinaryIO) -> None:
    file_obj.seek(0)
    content = file_obj.read()
    file_obj.seek(0)
    if b"\x00" in content:
        raise ValueError("CSV contains binary data.")
    text = None
    for encoding in ("utf-8-sig", "utf-16"):
        try:
            text = content.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        raise ValueError("CSV must use UTF-8 or UTF-16 text encoding.")
    try:
        rows = csv.reader(io.StringIO(text, newline=""))
        first_row = next((row for row in rows if any(cell.strip() for cell in row)), None)
    except csv.Error as error:
        raise ValueError("CSV content is malformed.") from error
    if first_row is None:
        raise ValueError("CSV contains no non-empty rows.")


def _validate_office_archive(file_obj: BinaryIO, extension: str) -> None:
    file_obj.seek(0)
    try:
        with zipfile.ZipFile(file_obj) as archive:
            members = archive.infolist()
            names = {member.filename for member in members}
            if len(members) > MAX_ARCHIVE_FILES:
                raise ValueError("Office document contains too many archive entries.")
            if not ARCHIVE_REQUIRED_CONTENTS[extension].issubset(names):
                raise ValueError("Office document is missing required content.")
            total_uncompressed = 0
            actual_uncompressed = 0
            for member in members:
                normalized = PurePosixPath(member.filename)
                if (
                    normalized.is_absolute()
                    or ".." in normalized.parts
                    or "\\" in member.filename
                ):
                    raise ValueError("Office document contains an unsafe archive path.")
                if member.flag_bits & 0x1:
                    raise ValueError("Encrypted Office documents are not accepted.")
                if member.file_size > MAX_ARCHIVE_MEMBER_BYTES:
                    raise ValueError("Office document contains an oversized archive entry.")
                total_uncompressed += member.file_size
                if total_uncompressed > MAX_ARCHIVE_UNCOMPRESSED_BYTES:
                    raise ValueError("Office document expands beyond the validation limit.")
                if member.file_size and not member.compress_size:
                    raise ValueError("Office document has an invalid compressed entry.")
                if member.compress_size and (
                    member.file_size / member.compress_size > MAX_ARCHIVE_COMPRESSION_RATIO
                ):
                    raise ValueError("Office document contains a suspicious compression ratio.")
                if member.filename.lower().endswith("vbaproject.bin"):
                    raise ValueError("Macro-enabled Office documents are not accepted.")
                with archive.open(member) as entry:
                    member_bytes = 0
                    while chunk := entry.read(64 * 1024):
                        member_bytes += len(chunk)
                        actual_uncompressed += len(chunk)
                        if (
                            member_bytes > MAX_ARCHIVE_MEMBER_BYTES
                            or actual_uncompressed > MAX_ARCHIVE_UNCOMPRESSED_BYTES
                        ):
                            raise ValueError(
                                "Office document expands beyond the validation limit."
                            )
                        if member.compress_size and (
                            member_bytes / member.compress_size > MAX_ARCHIVE_COMPRESSION_RATIO
                        ):
                            raise ValueError(
                                "Office document contains a suspicious compression ratio."
                            )
    except (zipfile.BadZipFile, OSError, RuntimeError) as error:
        raise ValueError("Office document is not a valid, readable archive.") from error
    finally:
        file_obj.seek(0)


def validate_upload_file(
    *,
    filename: str,
    content_type: str | None,
    file_obj: BinaryIO,
    size_bytes: int,
    max_file_size_bytes: int,
) -> tuple[str, str]:
    display_name = safe_display_name(filename)
    extension = Path(display_name).suffix.lower()
    expected_types = SUPPORTED_TYPES.get(extension)
    if expected_types is None:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only PDF, DOCX, XLSX, and CSV files are accepted.",
        )
    normalized_type = (content_type or "").split(";", 1)[0].strip().lower()
    if normalized_type not in expected_types:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="The uploaded file type does not match its filename extension.",
        )
    if size_bytes <= 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Empty files are not accepted.",
        )
    if size_bytes > max_file_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Each file must be at most {max_file_size_bytes} bytes.",
        )

    file_obj.seek(0)
    signature = file_obj.read(8)
    file_obj.seek(0)
    try:
        if extension == ".pdf":
            file_obj.seek(0)
            header = file_obj.read(1024)
            file_obj.seek(max(0, size_bytes - 2048))
            trailer = file_obj.read(2048)
            if not header.startswith(b"%PDF-") or b"%%EOF" not in trailer:
                raise ValueError("PDF signature or end marker is invalid.")
        elif extension in {".docx", ".xlsx"}:
            if not signature.startswith(b"PK"):
                raise ValueError("Office document ZIP signature is invalid.")
            _validate_office_archive(file_obj, extension)
        else:
            _validate_csv(file_obj)
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(error),
        ) from error
    finally:
        file_obj.seek(0)

    return display_name, normalized_type
