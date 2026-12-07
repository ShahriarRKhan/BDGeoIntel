import pytest

from app.core.config import Settings
from app.services import ilovepdf
from app.services.ilovepdf import ILovePDFError
from upload_test_support import make_blank_pdf, make_pdf


class FakeResponse:
    def __init__(self, *, status_code=200, payload=None, content=b""):
        self.status_code = status_code
        self._payload = payload
        self.content = content
        self.is_success = 200 <= status_code < 300

    def json(self):
        return self._payload


class FakeClient:
    def __init__(self, *, remaining_credits=2500, output=b""):
        self.remaining_credits = remaining_credits
        self.output = output
        self.requests = []

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def request(self, method, url, **kwargs):
        self.requests.append((method, url, kwargs))
        if "/v1/start/" in url:
            return FakeResponse(payload={
                "server": "api1.ilovepdf.com",
                "task": "test-task",
                "remaining_credits": self.remaining_credits,
            })
        if url.endswith("/v1/upload"):
            return FakeResponse(payload={"server_filename": "remote.pdf"})
        if url.endswith("/v1/download/test-task"):
            return FakeResponse(content=self.output)
        return FakeResponse(payload={"status": "TaskSuccess"})


def _run_provider(monkeypatch, *, operation, output, remaining_credits=2500):
    fake_client = FakeClient(
        remaining_credits=remaining_credits,
        output=output,
    )
    monkeypatch.setattr(
        ilovepdf.httpx,
        "Client",
        lambda **_kwargs: fake_client,
    )
    settings = Settings(ilovepdf_secret_key="test-secret")
    result = ilovepdf.process_pdf(
        settings,
        operation=operation,
        filename="district report.pdf",
        file_bytes=make_pdf(),
    )
    return result, fake_client.requests


def test_standard_ocr_posts_only_one_pdf_per_task(monkeypatch):
    result, requests = _run_provider(
        monkeypatch,
        operation="ocr",
        output=make_blank_pdf(),
    )

    process_request = next(
        kwargs["json"]
        for method, url, kwargs in requests
        if method == "POST" and url.endswith("/v1/process")
    )
    assert process_request["tool"] == "pdfocr"
    assert len(process_request["files"]) == 1
    assert process_request["ocr_mode"] == "standard"
    assert process_request["ocr_languages"] == ["ben"]
    assert result.page_count == 1
    assert result.estimated_credits == 5
    assert result.output_filename == "district report_ocr.pdf"
    assert result.output_media_type == "application/pdf"
    assert any(method == "DELETE" for method, _url, _kwargs in requests)


def test_summary_uses_markdown_output_and_paid_credit_estimate(monkeypatch):
    result, requests = _run_provider(
        monkeypatch,
        operation="summarize",
        output=b"# Summary\n\nDistrict profile.",
    )

    process_request = next(
        kwargs["json"]
        for method, url, kwargs in requests
        if method == "POST" and url.endswith("/v1/process")
    )
    assert process_request["tool"] == "summarize"
    assert len(process_request["files"]) == 1
    assert process_request["output_format"] == "md"
    assert result.estimated_credits == 30
    assert result.result_text == "# Summary\n\nDistrict profile."
    assert result.output_filename == "district report_summary.md"


def test_insufficient_provider_credits_stops_before_upload(monkeypatch):
    fake_client = FakeClient(remaining_credits=4)
    monkeypatch.setattr(ilovepdf.httpx, "Client", lambda **_kwargs: fake_client)
    settings = Settings(ilovepdf_secret_key="test-secret")

    with pytest.raises(ILovePDFError, match="credits are exhausted"):
        ilovepdf.process_pdf(
            settings,
            operation="ocr",
            filename="district.pdf",
            file_bytes=make_pdf(),
        )

    assert not any(url.endswith("/v1/upload") for _method, url, _kwargs in fake_client.requests)
    assert any(method == "DELETE" for method, _url, _kwargs in fake_client.requests)


def test_rate_limit_has_actionable_error(monkeypatch):
    class RateLimitedClient(FakeClient):
        def request(self, method, url, **kwargs):
            if "/v1/start/" in url:
                return FakeResponse(status_code=429, payload={"message": "slow down"})
            return super().request(method, url, **kwargs)

    client = RateLimitedClient()
    monkeypatch.setattr(ilovepdf.httpx, "Client", lambda **_kwargs: client)

    with pytest.raises(ILovePDFError, match="rate limit"):
        ilovepdf.process_pdf(
            Settings(ilovepdf_secret_key="test-secret"),
            operation="ocr",
            filename="district.pdf",
            file_bytes=make_pdf(),
        )
