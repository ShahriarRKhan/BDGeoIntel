from __future__ import annotations

import io
import logging
import re
from dataclasses import dataclass
from pathlib import Path

import httpx
from pypdf import PdfReader
from pypdf.errors import FileNotDecryptedError, PdfReadError

from app.core.config import Settings

logger = logging.getLogger(__name__)
API_BASE_URL = "https://api.ilovepdf.com"
MAX_PDF_PAGES = 1000
ILOVEPDF_SERVER_PATTERN = re.compile(r"^[a-z0-9-]+\.ilovepdf\.com$")
CREDITS_PER_PAGE = {"ocr": 5, "summarize": 30}


class ILovePDFError(Exception):
    def __init__(self, message: str, *, status_code: int | None = None):
        super().__init__(message)
        self.status_code = status_code


@dataclass(frozen=True)
class ILovePDFResult:
    page_count: int
    estimated_credits: int
    remaining_credits: int
    output_bytes: bytes
    output_filename: str
    output_media_type: str
    result_text: str | None
    result_json: dict
    cleanup_warning: str | None


def count_pdf_pages(
    file_bytes: bytes,
    *,
    enforce_ocr_page_limit: bool = True,
) -> int:
    try:
        reader = PdfReader(io.BytesIO(file_bytes), strict=False)
        if reader.is_encrypted:
            raise ILovePDFError("Password-protected PDFs are not supported.")
        page_count = len(reader.pages)
    except (FileNotDecryptedError, PdfReadError, OSError, ValueError) as error:
        raise ILovePDFError("The uploaded file is not a readable PDF.") from error
    if page_count == 0:
        raise ILovePDFError("The uploaded PDF has no pages.")
    if enforce_ocr_page_limit and page_count > MAX_PDF_PAGES:
        raise ILovePDFError(
            f"iLovePDF accepts at most {MAX_PDF_PAGES} pages per task."
        )
    return page_count


def _error_message(response: httpx.Response, operation: str) -> str:
    if response.status_code == 429:
        return "iLoveAPI rate limit reached. Wait before submitting another task."
    if response.status_code in {401, 403}:
        return (
            "iLoveAPI rejected the key or this account does not have access to "
            f"{operation}."
        )
    if response.status_code == 402:
        return "iLoveAPI credits are exhausted or insufficient for this PDF."
    try:
        payload = response.json()
    except ValueError:
        payload = {}
    detail = ""
    if isinstance(payload, dict):
        detail = str(payload.get("message") or payload.get("error") or "")
    if "credit" in detail.lower():
        return "iLoveAPI credits are exhausted or insufficient for this PDF."
    if response.status_code in {400, 413, 415}:
        return (
            "iLoveAPI rejected this PDF. Check that it is a valid, supported PDF "
            "and that its page limit is not exceeded."
        )
    return f"iLoveAPI {operation} failed (HTTP {response.status_code})."


def _request(
    client: httpx.Client,
    method: str,
    url: str,
    *,
    operation: str,
    **kwargs,
) -> httpx.Response:
    try:
        response = client.request(method, url, **kwargs)
    except httpx.TimeoutException as error:
        raise ILovePDFError(
            f"iLoveAPI {operation} timed out. Check task status before retrying."
        ) from error
    except httpx.HTTPError as error:
        raise ILovePDFError(
            f"Could not reach iLoveAPI for {operation}. Check the backend connection."
        ) from error
    if not response.is_success:
        raise ILovePDFError(
            _error_message(response, operation),
            status_code=response.status_code,
        )
    return response


def _json_response(response: httpx.Response, operation: str) -> dict:
    try:
        payload = response.json()
    except ValueError as error:
        raise ILovePDFError(
            f"iLoveAPI returned an invalid response during {operation}."
        ) from error
    if not isinstance(payload, dict):
        raise ILovePDFError(
            f"iLoveAPI returned an invalid response during {operation}."
        )
    return payload


def _provider_pages(result_bytes: bytes) -> list[dict[str, int | str]]:
    try:
        reader = PdfReader(io.BytesIO(result_bytes), strict=False)
        return [
            {"page_number": page_number, "text": page.extract_text() or ""}
            for page_number, page in enumerate(reader.pages, start=1)
        ]
    except (FileNotDecryptedError, PdfReadError, OSError, ValueError) as error:
        raise ILovePDFError("iLoveAPI returned an unreadable OCR PDF.") from error


def process_pdf(
    settings: Settings,
    *,
    operation: str,
    filename: str,
    file_bytes: bytes,
) -> ILovePDFResult:
    if operation not in CREDITS_PER_PAGE:
        raise ValueError(f"Unsupported iLovePDF operation: {operation}")
    if not settings.ilovepdf_secret_key:
        raise ILovePDFError("iLoveAPI is not configured.")
    page_count = count_pdf_pages(
        file_bytes,
        enforce_ocr_page_limit=operation == "ocr",
    )
    estimated_credits = page_count * CREDITS_PER_PAGE[operation]
    headers = {
        "X-Api-Key": settings.ilovepdf_secret_key.get_secret_value(),
    }
    task_id: str | None = None
    task_server: str | None = None
    cleanup_warning: str | None = None
    with httpx.Client(
        timeout=httpx.Timeout(300.0, connect=15.0),
        follow_redirects=False,
        trust_env=False,
    ) as client:
        try:
            start_response = _request(
                client,
                "GET",
                f"{API_BASE_URL}/v1/start/{'pdfocr' if operation == 'ocr' else 'summarize'}",
                operation="task setup",
                headers=headers,
            )
            started = _json_response(start_response, "task setup")
            task_id = started.get("task")
            task_server = started.get("server")
            remaining_credits = started.get("remaining_credits")
            if (
                not isinstance(task_id, str)
                or not task_id
                or not isinstance(task_server, str)
                or not ILOVEPDF_SERVER_PATTERN.fullmatch(task_server)
                or not isinstance(remaining_credits, int)
                or isinstance(remaining_credits, bool)
            ):
                raise ILovePDFError("iLoveAPI returned an invalid task response.")
            if remaining_credits < estimated_credits:
                raise ILovePDFError(
                    "iLoveAPI credits are exhausted or insufficient for this PDF."
                )

            upload_response = _request(
                client,
                "POST",
                f"https://{task_server}/v1/upload",
                operation="upload",
                headers=headers,
                data={"task": task_id},
                files={
                    "file": (
                        Path(filename).name,
                        file_bytes,
                        "application/pdf",
                    )
                },
            )
            upload_response = _json_response(upload_response, "upload")
            server_filename = upload_response.get("server_filename")
            if not isinstance(server_filename, str) or not server_filename:
                raise ILovePDFError("iLoveAPI returned an invalid upload response.")

            process_payload = {
                "task": task_id,
                "tool": "pdfocr" if operation == "ocr" else "summarize",
                "files": [
                    {
                        "server_filename": server_filename,
                        "filename": Path(filename).name,
                    }
                ],
            }
            if operation == "ocr":
                process_payload.update({
                    "ocr_mode": "standard",
                    "ocr_languages": ["ben"],
                })
            else:
                process_payload.update({
                    "language": "en",
                    "output_format": "md",
                    "summarize_length": "medium",
                    "summarize_tone": "professional",
                })
            process_response = _request(
                client,
                "POST",
                f"https://{task_server}/v1/process",
                operation="processing",
                headers=headers,
                json=process_payload,
            )
            process_result = _json_response(process_response, "processing")
            if process_result.get("status") not in {
                "TaskSuccess",
                "TaskSuccessWithWarnings",
            }:
                raise ILovePDFError(
                    "iLoveAPI did not successfully process this PDF."
                )
            output_response = _request(
                client,
                "GET",
                f"https://{task_server}/v1/download/{task_id}",
                operation="download",
                headers=headers,
            )
            output_bytes = output_response.content
            if not output_bytes:
                raise ILovePDFError("iLoveAPI returned an empty output file.")
            if len(output_bytes) > settings.max_upload_file_bytes * 2:
                raise ILovePDFError("iLoveAPI output exceeds the configured storage limit.")

            if operation == "ocr":
                output_filename = f"{Path(filename).stem}_ocr.pdf"
                output_media_type = "application/pdf"
                result_json = {"pages": _provider_pages(output_bytes)}
                result_text = None
            else:
                try:
                    result_text = output_bytes.decode("utf-8").strip()
                except UnicodeDecodeError as error:
                    raise ILovePDFError(
                        "iLoveAPI returned a summary that is not valid UTF-8 Markdown."
                    ) from error
                if not result_text:
                    raise ILovePDFError("iLoveAPI returned an empty summary.")
                output_filename = f"{Path(filename).stem}_summary.md"
                output_media_type = "text/markdown; charset=utf-8"
                result_json = {
                    "format": "markdown",
                    "source_page_count": page_count,
                }
        finally:
            if task_id and task_server and ILOVEPDF_SERVER_PATTERN.fullmatch(task_server):
                try:
                    _request(
                        client,
                        "DELETE",
                        f"{API_BASE_URL}/v1/task/{task_id}",
                        operation="remote cleanup",
                        headers=headers,
                    )
                except ILovePDFError as error:
                    cleanup_warning = (
                        "The iLoveAPI task could not be deleted immediately. "
                        "The provider says task files expire automatically."
                    )
                    logger.warning(
                        "iLoveAPI task cleanup failed (HTTP %s).",
                        error.status_code,
                    )

    return ILovePDFResult(
        page_count=page_count,
        estimated_credits=estimated_credits,
        remaining_credits=remaining_credits,
        output_bytes=output_bytes,
        output_filename=output_filename,
        output_media_type=output_media_type,
        result_text=result_text,
        result_json=result_json,
        cleanup_warning=cleanup_warning,
    )
