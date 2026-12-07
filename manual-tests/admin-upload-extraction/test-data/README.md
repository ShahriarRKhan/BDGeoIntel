# Manual Test Fixture Catalog

Prepare synthetic, non-sensitive fixtures for the canonical [30 upload/extraction cases](../../../ADMIN_UPLOAD_EXTRACTED_CONTENT_FUNCTIONAL_TEST_CASES.md). Store local fixture files in this directory if they are approved for the repository; otherwise keep them in a protected local test-data directory and record only the fixture name here.

Do not use production files, real personal information, secrets, or documents that are not approved for test use. Use harmless, clearly fictional district labels and values.

## Fixture inventory

| Suggested fixture | Format / purpose | Required content |
|---|---|---|
| `valid-small.csv` | Small valid CSV; upload permission and basic extraction. | Header plus at least two rows, with a unique marker such as `UPLOAD_FIXTURE_ALPHA`. |
| `valid-text.pdf` | Text-based PDF; standard PDF upload and extraction. | At least two pages with a different unique marker on each page. |
| `scanned-page.pdf` | Image-only PDF; OCR configuration cases. | One readable synthetic phrase on a known page, rendered as an image. |
| `structured.docx` | DOCX structure and extraction. | Ordered paragraphs and a table with unique labels in known positions. |
| `multi-sheet.xlsx` | Workbook metadata. | At least two named sheets with unique values in known cells. |
| `bangla-utf8.csv` | Bangla/Unicode extraction. | UTF-8 encoded Bangla phrases in known rows/columns, plus a unique ASCII marker. |
| `malformed.pdf` | Parser failure behavior. | Truncated or invalid PDF payload; do not use malicious samples. |
| `malformed.docx` | Parser failure behavior. | Invalid or incomplete DOCX package created in the isolated test environment. |
| `unsupported.png` | Unsupported extension/type. | Small harmless image or placeholder payload. |
| `mismatch.pdf` | Extension/MIME mismatch. | Harmless text bytes named `.pdf` and uploaded with a non-PDF content type. |
| `empty.csv` | Zero-byte file validation. | Exactly zero bytes. |
| `duplicate-a.csv`, `duplicate-b.csv` | Duplicate content checks. | Byte-for-byte identical content with different names. |
| `size-at-limit.csv`, `size-over-limit.csv` | File-size boundary. | Valid supported content exactly at the configured maximum and one byte over it. |
| `batch-01.csv` … `batch-11.csv` | Batch size boundary. | Eleven distinct, valid, small supported files. |

## Fixture preparation and verification

1. Confirm the current environment's per-file limit before creating boundary files. The documented default is 25 MiB, but local configuration may differ.
2. Keep valid fixtures small to avoid unnecessary storage and processing. Generate boundary-sized files only in the disposable local environment.
3. Use the same bytes for both duplicate files; different filenames alone must not alter their content hash.
4. Verify the Bangla CSV is saved as UTF-8. A text editor should display the Bangla characters correctly before upload.
5. For PDF page-location checks, ensure the unique markers are actually on the page numbers recorded in the test case.
6. For XLSX and DOCX checks, record the expected sheet/cell or paragraph/table positions in the run record before uploading.
7. If OCR is not configured or available, mark OCR-dependent cases `Blocked` and record the reason; do not silently substitute another provider.
8. Keep fixture checksums or a short expected-content manifest in a local run record when repeatability matters. Never include access credentials.

## Suggested local fixture layout

```text
test-data/
  README.md
  fixtures/
    valid-small.csv
    valid-text.pdf
    scanned-page.pdf
    structured.docx
    multi-sheet.xlsx
    bangla-utf8.csv
    malformed.pdf
    malformed.docx
    unsupported.png
    mismatch.pdf
    empty.csv
    duplicate-a.csv
    duplicate-b.csv
    size-at-limit.csv
    size-over-limit.csv
```

The fixture files themselves are intentionally not fabricated in this kit. Use approved synthetic fixtures and do not commit generated large or binary data unless the repository owner approves it.
