# Admin Upload to Extracted Content — High-Priority Functional Test Cases

**Scope:** Admin document upload, extraction-job processing, and access to extracted content. Source indexing, AI drafting, review, and publication are out of scope.

**Execution note:** These are designed test cases and have not been executed. Record observed results in **Actual Result** and update **Status** during test execution.

## Field schema

| Field | Data Type | Purpose |
|---|---|---|
| `test_case_id` | String | Unique identifier using the `TC-UPLOAD-NNN` naming convention. |
| `title` | String | Short summary of the behavior being verified. |
| `description / objective` | String | Goal and scope of the test. |
| `module / feature` | String | Application component under test. |
| `priority` | Enum | Execution urgency; all cases in this file are `High`. |
| `preconditions` | String | Required system state, permissions, and setup. |
| `test_data` | String | Input files, account roles, or values used by the test. |
| `steps` | Array of Objects | Ordered actions and the expected result for each action. |
| `expected_result` | String | Overall pass condition. |
| `acceptance_criteria` | Array of Strings | Observable, case-specific conditions that must all pass for the test case to pass. |
| `actual_result` | String | Observed behavior recorded during execution. |
| `status` | Enum | Execution outcome: `Pass`, `Fail`, `Blocked`, `Skipped`, or `Not Run`. |

## Shared setup

- Run the web app and API against a disposable test database and non-production storage.
- Prepare valid PDF, DOCX, XLSX, and CSV fixtures, including known text and page/sheet/row/cell positions. Include Bangla text in a UTF-8 CSV fixture.
- Prepare malformed, empty, unsupported, duplicate, mismatched MIME/extension, and size-boundary fixtures.
- Create separate Super Admin, Data Manager, Reviewer, Viewer, and second-owner accounts as needed.
- Use the backend's configured per-file size limit and batch limit (10 files). Do not use production files or accounts.
- For deterministic extraction-state and failure tests, use the test worker/task harness or controlled storage/queue/parser failures.

---

## TC-UPLOAD-001 — Super Admin can upload a valid file

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-001 |
| `title` | Super Admin valid upload |
| `description / objective` | Confirm a Super Admin can submit a supported file and the server accepts the upload. |
| `module / feature` | Admin document workspace — upload authorization |
| `priority` | High |
| `preconditions` | App and API are available; authenticated Super Admin account exists. |
| `test_data` | `report.csv`, valid non-empty CSV within configured limits. |
| `expected_result` | Upload succeeds and returns the created batch/file details without exposing a private storage path. |
| `acceptance_criteria` | (1) Server accepts the supported file and returns a successful response with batch and file identifiers. (2) The created upload is associated with the authenticated Super Admin. (3) The workspace displays the resulting batch without revealing a filesystem path, storage key, or other internal storage locator. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Sign in as Super Admin and open the Admin Document Workspace. | Workspace is available to the authorized user. |
| 2 | Select `report.csv` and submit the upload. | UI shows the upload is in progress and submits the file once. |
| 3 | Inspect the response and batch history. | A successful batch and its file appear with a server-generated identifier. |

## TC-UPLOAD-002 — Data Manager can upload a valid file

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-002 |
| `title` | Data Manager valid upload |
| `description / objective` | Confirm Data Manager upload permission and correct creation of an owned upload. |
| `module / feature` | Admin document workspace — upload authorization |
| `priority` | High |
| `preconditions` | Authenticated Data Manager account exists; API and storage are available. |
| `test_data` | `manager-report.csv`, valid non-empty CSV. |
| `expected_result` | Upload is accepted and associated with the submitting Data Manager. |
| `acceptance_criteria` | (1) Server accepts the supported file and returns its batch/file identifiers. (2) Persisted ownership matches the authenticated Data Manager. (3) After refreshing batch history, the owner can still see the uploaded file and its server-reported status. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Sign in as Data Manager and upload `manager-report.csv`. | Upload request is accepted. |
| 2 | Inspect the returned file and batch information. | File name, owner, and batch identifiers match the submitted file and account. |
| 3 | Refresh batch history. | The created batch remains listed for the authorized owner. |

## TC-UPLOAD-003 — Reviewer and Viewer cannot upload

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-003 |
| `title` | Deny upload to Reviewer and Viewer |
| `description / objective` | Verify upload authorization is enforced by the server, not only by hidden UI controls. |
| `module / feature` | Admin document workspace — role authorization |
| `priority` | High |
| `preconditions` | Separate Reviewer and Viewer accounts exist; valid CSV fixture is available. |
| `test_data` | `restricted.csv`; roles: Reviewer and Viewer. |
| `expected_result` | Both roles are denied; no batch, file, storage object, or extraction job is created. |
| `acceptance_criteria` | (1) The UI does not offer upload permission to Reviewer or Viewer, or clearly prevents submission. (2) Direct API upload requests for both roles return an authorization denial (403). (3) Neither attempt creates a batch, file row, storage object, or extraction job. (4) The denial response does not disclose another user's upload details. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Attempt upload as Reviewer through the UI and/or API. | Upload control is unavailable or request is denied with an authorization response. |
| 2 | Repeat as Viewer, including a direct API request. | Request is denied regardless of UI state. |
| 3 | Inspect batch, file, object, and job records. | No upload artifacts exist for either denied request. |

## TC-UPLOAD-004 — Accept and extract a valid PDF

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-004 |
| `title` | PDF upload and extraction |
| `description / objective` | Verify a supported text PDF can be uploaded, processed, and read as extracted content. |
| `module / feature` | Upload and PDF extraction |
| `priority` | High |
| `preconditions` | Data Manager is authenticated; extraction worker and PDF parser are available. |
| `test_data` | `pages.pdf`, valid PDF with known text on at least two pages. |
| `expected_result` | Upload and extraction complete; extracted text is associated with the correct page numbers. |
| `acceptance_criteria` | (1) The PDF is accepted and has one initial extraction job. (2) The job reaches `completed` without a parser error. (3) Each known page marker is present in retrieved content. (4) Every marker has the page number matching its source page, and no marker is assigned to another page. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Upload `pages.pdf`. | A file record and extraction job are created. |
| 2 | Wait for the extraction job to complete. | Job reaches a completed state. |
| 3 | Request extracted content for the file. | Known page text is returned with page metadata. |

## TC-UPLOAD-005 — Accept and extract a valid DOCX

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-005 |
| `title` | DOCX upload and extraction |
| `description / objective` | Verify a valid Word document proceeds through upload and extraction. |
| `module / feature` | Upload and DOCX extraction |
| `priority` | High |
| `preconditions` | Data Manager is authenticated; DOCX parser is available. |
| `test_data` | `report.docx`, valid document containing known paragraphs and a table. |
| `expected_result` | DOCX upload is accepted and extraction completes with useful text available for retrieval. |
| `acceptance_criteria` | (1) The DOCX is accepted and its extraction job reaches `completed`. (2) All fixture paragraph and table markers are returned exactly once, allowing documented text normalization. (3) Paragraph/table order matches the source document. (4) Available structural position metadata identifies the correct paragraph or table location. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Upload `report.docx`. | File and extraction job are created. |
| 2 | Allow the worker to process the job. | Job completes without parser error. |
| 3 | Retrieve extracted content. | Expected paragraph and table text is present. |

## TC-UPLOAD-006 — Accept and extract a valid XLSX

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-006 |
| `title` | XLSX upload and extraction |
| `description / objective` | Verify a valid workbook can be uploaded and its worksheet content extracted. |
| `module / feature` | Upload and XLSX extraction |
| `priority` | High |
| `preconditions` | Data Manager is authenticated; XLSX parser is available. |
| `test_data` | `district-data.xlsx`, valid workbook containing named sheets and populated cells. |
| `expected_result` | Workbook upload is accepted and extracted values are available with worksheet context. |
| `acceptance_criteria` | (1) The XLSX is accepted and its extraction job reaches `completed`. (2) Every known fixture value from each expected worksheet is returned. (3) Each value is associated with the correct sheet name and supported row/cell coordinate. (4) No value is silently attributed to a different sheet. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Upload `district-data.xlsx`. | File and extraction job are created. |
| 2 | Wait for extraction to finish. | Job reaches completed state. |
| 3 | Retrieve extracted content. | Values from the workbook are returned and associated with their sheet. |

## TC-UPLOAD-007 — Accept and extract a valid CSV

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-007 |
| `title` | CSV upload and extraction |
| `description / objective` | Verify a valid CSV can be uploaded and its rows become extracted content. |
| `module / feature` | Upload and CSV extraction |
| `priority` | High |
| `preconditions` | Data Manager is authenticated; CSV parser is available. |
| `test_data` | `district-data.csv`, valid UTF-8 CSV with a header and multiple rows. |
| `expected_result` | CSV upload and extraction complete; cell values and row context are retrievable. |
| `acceptance_criteria` | (1) The CSV is accepted and its extraction job reaches `completed`. (2) Header and fixture row values appear in source order. (3) Each value retains the correct row and supported cell/column coordinate. (4) No row is duplicated or silently omitted. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Upload `district-data.csv`. | File and extraction job are created. |
| 2 | Wait for extraction to finish. | Job reaches completed state. |
| 3 | Retrieve extracted content. | Expected CSV values are returned in row order with row/cell context where supported. |

## TC-UPLOAD-008 — Create exactly one extraction job for a single file

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-008 |
| `title` | Single-file job creation |
| `description / objective` | Verify a one-file batch creates one file record and one initial extraction job, without duplicates. |
| `module / feature` | Upload batch and job creation |
| `priority` | High |
| `preconditions` | Data Manager is authenticated; database and queue are available. |
| `test_data` | One valid supported file. |
| `expected_result` | One batch, one file, and exactly one initial extraction job are associated with the upload. |
| `acceptance_criteria` | (1) The upload creates exactly one batch record and one file record. (2) Exactly one initial extraction job is linked to that file. (3) Returned identifiers resolve to those persisted records. (4) Refreshing or reopening the batch does not create additional records or jobs. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Upload one supported file. | Server responds with the created batch and file. |
| 2 | Inspect related database records or API details. | Exactly one file and one initial extraction job exist. |
| 3 | Refresh the batch details. | Refresh does not create another batch, file, or job. |

## TC-UPLOAD-009 — Accept the maximum batch size

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-009 |
| `title` | Maximum batch accepted |
| `description / objective` | Verify the configured maximum of 10 files is accepted and each file is independently tracked. |
| `module / feature` | Upload batch limits |
| `priority` | High |
| `preconditions` | Data Manager is authenticated; ten valid files are available. |
| `test_data` | Ten valid, uniquely named supported files, each within the per-file size limit. |
| `expected_result` | All ten files are accepted with an extraction job for each and no file is omitted. |
| `acceptance_criteria` | (1) The server accepts a batch containing exactly 10 valid files. (2) The batch lists 10 distinct file records matching the submitted names. (3) Each file has exactly one initial extraction job. (4) The batch response and refreshed history show all 10 files without silent omission or duplication. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Select exactly ten valid files. | UI reflects ten selected files. |
| 2 | Submit the batch. | Server accepts the batch. |
| 3 | Inspect the batch contents and jobs. | Ten files and ten corresponding initial jobs are present. |

## TC-UPLOAD-010 — Reject an empty batch

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-010 |
| `title` | Empty batch rejected |
| `description / objective` | Verify the server rejects an upload request containing no files. |
| `module / feature` | Upload batch validation |
| `priority` | High |
| `preconditions` | Data Manager is authenticated. |
| `test_data` | Empty file selection and direct request with no file parts. |
| `expected_result` | Request is rejected with a clear validation response and no batch or job is created. |
| `acceptance_criteria` | (1) The UI prevents empty submission or displays a clear validation message. (2) A direct request with no file parts is rejected with a client validation response (4xx). (3) No batch, file record, object, or extraction job is created. (4) The UI does not display a success notice or empty successful batch. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Attempt to submit the UI with no selected files. | UI prevents submission or displays a clear validation message. |
| 2 | Submit an empty request directly to the upload endpoint. | API rejects the request. |
| 3 | Inspect persisted upload records. | No batch, file, object, or extraction job is created. |

## TC-UPLOAD-011 — Reject a batch above the maximum size

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-011 |
| `title` | Over-limit batch rejected |
| `description / objective` | Verify the UI and API enforce the maximum of 10 files without partial batch creation. |
| `module / feature` | Upload batch limits |
| `priority` | High |
| `preconditions` | Data Manager is authenticated; eleven valid files are available. |
| `test_data` | Eleven uniquely named, valid supported files. |
| `expected_result` | The upload is rejected as a whole; no ambiguous partial batch or jobs remain. |
| `acceptance_criteria` | (1) The UI prevents or clearly rejects selection/submission above 10 files. (2) The direct 11-file API request is rejected with a client validation response (4xx). (3) No partial batch, file record, object, or extraction job is persisted. (4) The error communicates the maximum batch size. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Select eleven files in the workspace. | UI blocks the excess file(s) or explains the limit. |
| 2 | Submit an eleven-file request directly to the API. | API rejects the request. |
| 3 | Inspect persisted records. | No partial batch, file, object, or job is created. |

## TC-UPLOAD-012 — Reject unsupported file types

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-012 |
| `title` | Unsupported type rejected |
| `description / objective` | Verify only PDF, DOCX, XLSX, and CSV uploads are accepted. |
| `module / feature` | Upload file-type validation |
| `priority` | High |
| `preconditions` | Data Manager is authenticated. |
| `test_data` | Validly formed unsupported file such as `payload.exe` or `image.png`. |
| `expected_result` | Unsupported file is rejected by UI and server; no file or extraction job is persisted. |
| `acceptance_criteria` | (1) The UI restricts selection to supported formats or reports the unsupported file before upload. (2) A direct API request with the unsupported format is rejected with a client validation response (4xx). (3) No file, batch item, stored object, or extraction job is created for the rejected file. (4) The response identifies the unsupported type without returning internal implementation details. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Attempt to select the unsupported file in the UI. | File picker restriction or client validation prevents upload with a clear message. |
| 2 | Submit the same file directly to the API. | Server rejects the unsupported type. |
| 3 | Inspect upload records. | No file, stored object, or job exists for the rejected input. |

## TC-UPLOAD-013 — Reject extension and MIME mismatch

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-013 |
| `title` | Extension/MIME mismatch rejected |
| `description / objective` | Verify server-side validation does not trust a supported filename extension when the MIME or file content is inconsistent. |
| `module / feature` | Upload file validation |
| `priority` | High |
| `preconditions` | Data Manager is authenticated; direct API upload is available. |
| `test_data` | Non-PDF bytes named `report.pdf`, with an incompatible MIME type. |
| `expected_result` | Mismatched file is rejected; it is not queued for extraction or recorded as a valid PDF. |
| `acceptance_criteria` | (1) The server validates the file content and MIME/extension combination rather than trusting the filename alone. (2) The mismatched upload receives a validation error (4xx). (3) No extraction job is queued and no successful PDF file record is exposed. (4) The error is visible to the user and does not claim successful upload. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Submit the mismatched file through the UI. | Client validation gives useful feedback if it detects the mismatch. |
| 2 | Submit it directly to the API. | Server independently rejects the mismatch. |
| 3 | Inspect batch and job records. | No valid upload or extraction job is created. |

## TC-UPLOAD-014 — Reject a zero-byte file

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-014 |
| `title` | Empty file rejected |
| `description / objective` | Verify a supported filename with no file content is rejected before extraction. |
| `module / feature` | Upload file validation |
| `priority` | High |
| `preconditions` | Data Manager is authenticated. |
| `test_data` | Zero-byte `empty.csv`. |
| `expected_result` | Upload is rejected with a validation error and creates no file, object, or extraction job. |
| `acceptance_criteria` | (1) A zero-byte file receives a clear validation error. (2) No successful file record, stored object, or extraction job is created. (3) The batch does not report the empty file as accepted or queued. (4) The rejected attempt does not leave a partial upload artifact. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Submit `empty.csv`. | UI or API identifies the file as empty. |
| 2 | Inspect the response. | A validation error is returned; no success response is shown. |
| 3 | Inspect persisted state. | No upload artifacts are created. |

## TC-UPLOAD-015 — Enforce the configured per-file size boundary

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-015 |
| `title` | Per-file size limit enforced |
| `description / objective` | Verify files at and above the configured size boundary are handled consistently by the UI and API. |
| `module / feature` | Upload size validation |
| `priority` | High |
| `preconditions` | Data Manager is authenticated; configured maximum file size is known. |
| `test_data` | Valid supported files exactly at the configured maximum and one byte above it. |
| `expected_result` | The at-limit file is accepted if the documented limit is inclusive; the over-limit file is rejected by the server without a partial upload. |
| `acceptance_criteria` | (1) The exact configured-limit file is accepted when the documented boundary is inclusive. (2) The file one byte above the configured limit is rejected by the API, even if client-side validation is bypassed. (3) The over-limit response identifies the size constraint. (4) No truncated file, partial object, file record, or extraction job remains for the rejected file. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Submit the file exactly at the configured limit. | Upload is accepted according to the documented inclusive boundary. |
| 2 | Submit the file one byte above the configured limit. | UI and API reject it with a size-related message. |
| 3 | Inspect persisted state for the rejected file. | No partial object, file record, or extraction job remains. |

## TC-UPLOAD-016 — Reject duplicate content within one batch

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-016 |
| `title` | Intra-batch duplicate rejected |
| `description / objective` | Verify identical content is not processed multiple times within a single upload batch. |
| `module / feature` | Upload duplicate detection |
| `priority` | High |
| `preconditions` | Data Manager is authenticated; duplicate-content policy is configured. |
| `test_data` | Two files with identical bytes but different file names in one batch. |
| `expected_result` | Duplicate policy is enforced consistently; no duplicate extraction is silently scheduled and the result is clearly reported. |
| `acceptance_criteria` | (1) The server compares file content, not only file names. (2) The second identical-content item is rejected according to the configured duplicate policy and the response identifies the duplicate. (3) At most one stored file and one extraction job exist for the identical bytes in the batch. (4) The first accepted file remains intact and its state is not corrupted by the rejected duplicate. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Add both files with identical content to the same batch. | UI either flags the duplicate or submits for server validation. |
| 2 | Submit the batch. | Server applies the configured duplicate-content policy. |
| 3 | Inspect files and jobs. | Duplicate content is not extracted twice; response clearly describes accepted or rejected entries. |

## TC-UPLOAD-017 — Reject content duplicated from an earlier batch

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-017 |
| `title` | Cross-batch duplicate rejected |
| `description / objective` | Verify duplicate detection also applies when identical bytes were uploaded in a previous batch. |
| `module / feature` | Upload duplicate detection |
| `priority` | High |
| `preconditions` | Data Manager is authenticated; first upload has completed or is recorded; duplicate policy is configured. |
| `test_data` | A file uploaded once, then the same bytes under a different name in a new batch. |
| `expected_result` | Second upload follows the configured duplicate policy and does not cause unintended duplicate extraction. |
| `acceptance_criteria` | (1) The server detects identical content from the earlier batch even when the new filename differs. (2) The second upload is rejected according to the configured policy with a clear duplicate response. (3) The original file and job remain unchanged. (4) No second stored copy or extraction job is created for the duplicate bytes. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Upload a valid file and record its result. | First upload is recorded successfully. |
| 2 | Upload identical bytes with a different name in a new batch. | Server detects the duplicate according to policy. |
| 3 | Inspect the second batch and job history. | No unintended duplicate processing is performed; outcome is visible to the user. |

## TC-UPLOAD-018 — Reject malformed or unsafe document content

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-018 |
| `title` | Malformed document rejected |
| `description / objective` | Verify malformed or unsafe document payloads fail validation/extraction explicitly rather than being reported as successfully extracted. |
| `module / feature` | Upload validation and parser failure |
| `priority` | High |
| `preconditions` | Data Manager is authenticated; parser test harness is available. |
| `test_data` | Malformed PDF and unsafe/malformed DOCX fixture with supported extensions. |
| `expected_result` | Invalid content is rejected or the extraction job fails with an actionable error; no false completed state or useful-looking partial output is returned. |
| `acceptance_criteria` | (1) Malformed or unsafe content is rejected during validation or receives a terminal failed extraction status. (2) The failure includes a user-visible, actionable error category without leaking internal paths or secrets. (3) No invalid file is reported as successfully extracted. (4) Partial parser output is not exposed as completed content. (5) Batch/job state accurately reflects the failed item. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Upload the malformed fixtures. | Input validation or job creation outcome is explicit. |
| 2 | Process any created extraction jobs. | Invalid documents reach a failed state with a clear error. |
| 3 | Request extracted content. | No success-shaped partial content is presented as a completed extraction. |

## TC-UPLOAD-019 — Roll back upload when storage fails

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-019 |
| `title` | Storage failure rollback |
| `description / objective` | Verify a storage write failure does not leave a successful batch or orphaned records. |
| `module / feature` | Upload storage error handling |
| `priority` | High |
| `preconditions` | Data Manager is authenticated; test storage can be configured to fail writes. |
| `test_data` | Valid CSV; injected storage write failure. |
| `expected_result` | API reports failure; batch/file/job rows and partial objects are rolled back or cleaned up. |
| `acceptance_criteria` | (1) The upload response/UI reports a storage failure and does not show success. (2) No usable batch/file/job records remain for the failed upload. (3) Any partially written object is removed. (4) Retrying after storage recovery can create one clean upload without colliding with an orphaned record. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Configure storage to fail while writing the valid CSV. | Failure is deterministic and isolated to the test. |
| 2 | Submit the upload. | UI/API shows an explicit failure, not success. |
| 3 | Inspect database and storage. | No orphaned batch, file, job, or partial object remains. |

## TC-UPLOAD-020 — Report queue dispatch failure truthfully

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-020 |
| `title` | Queue dispatch failure handling |
| `description / objective` | Verify the upload workflow surfaces task-queue failure and does not claim that extraction is underway or complete when dispatch failed. |
| `module / feature` | Upload and extraction queue |
| `priority` | High |
| `preconditions` | Data Manager is authenticated; queue dispatch can be forced to fail. |
| `test_data` | Valid CSV; injected queue dispatch failure. |
| `expected_result` | Failure is visible and auditable; job state is accurate and retryable if supported; no false extraction success is reported. |
| `acceptance_criteria` | (1) The queue dispatch error is visible to the user and is not represented as a successful completed extraction. (2) Persisted job state identifies dispatch failure and follows the configured retry/recovery behavior. (3) The failure is recorded in the applicable audit/logging mechanism. (4) A supported retry can recover without creating another file or duplicate extraction result. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Configure queue dispatch to fail after upload persistence. | Queue failure is deterministic. |
| 2 | Upload the valid CSV. | Response/UI reports the dispatch issue clearly. |
| 3 | Inspect batch, file, job, and audit state. | Job is marked accurately and recoverable according to workflow; no success-shaped extraction result exists. |

## TC-UPLOAD-021 — Owner can retrieve original and extracted content

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-021 |
| `title` | Owner content access |
| `description / objective` | Verify the account that uploaded a file can access its original file and extracted content after successful processing. |
| `module / feature` | Upload ownership and content retrieval |
| `priority` | High |
| `preconditions` | Data Manager owns a successfully extracted file; separate test database and storage are used. |
| `test_data` | Owned `owner-report.csv` with known bytes and known extracted text. |
| `expected_result` | Owner receives the correct original bytes and extracted text/metadata using authorized endpoints; private storage keys are not exposed. |
| `acceptance_criteria` | (1) The owner can retrieve the original file and its response bytes exactly match the uploaded fixture. (2) The owner can retrieve extracted content containing the known text and expected location metadata. (3) Private content responses use the configured private/no-store response policy. (4) No filesystem path, object-store key, or internal storage locator is returned. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Upload and process `owner-report.csv` as Data Manager. | Extraction completes and content is available. |
| 2 | Request the original file as the owner. | Exact original bytes are returned with safe download headers. |
| 3 | Request extracted content as the owner. | Expected text and location metadata are returned; response contains no internal storage key. |

## TC-UPLOAD-022 — Deny another user access to uploaded content

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-022 |
| `title` | Cross-user content access denied |
| `description / objective` | Verify a different user cannot retrieve an owner's original file or extracted content by guessing or reusing identifiers. |
| `module / feature` | Upload ownership and access control |
| `priority` | High |
| `preconditions` | User A owns a processed file; User B has a separate account and does not have an authorized role/ownership grant. |
| `test_data` | User A's batch, file, and extraction identifiers; User B's valid token. |
| `expected_result` | Requests are denied or return not found without revealing original bytes, extracted text, or private metadata. |
| `acceptance_criteria` | (1) User B's original-file request returns an authorization denial or non-disclosing not-found response. (2) User B's extracted-content request returns an authorization denial or non-disclosing not-found response. (3) User B cannot access User A's batch/file details through direct identifier requests. (4) Responses contain no original bytes, extracted text, private storage key, or sensitive owner metadata. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Upload and process a known file as User A. | User A receives valid file and job identifiers. |
| 2 | Request User A's original file as User B. | Access is denied or scoped so no file content is returned. |
| 3 | Request User A's extracted content and batch details as User B. | Access is denied or scoped; no extracted text or private metadata leaks. |

## TC-UPLOAD-023 — Persist extraction status and content across refresh

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-023 |
| `title` | Extraction status and content persistence |
| `description / objective` | Verify queued/processing/completed status is based on server state and completed extracted content remains available after workspace refresh. |
| `module / feature` | Admin document workspace — status and extracted content |
| `priority` | High |
| `preconditions` | Data Manager owns a valid file; worker can be paused and then completed. |
| `test_data` | Valid CSV with a unique known text value. |
| `expected_result` | UI reflects actual server state; after completion and refresh, the same file shows completed status and the same extracted content. |
| `acceptance_criteria` | (1) While the worker is paused, the UI shows the server-reported queued/processing state and does not present content as completed. (2) After processing, the API reports `completed` and the UI updates from that response. (3) After browser refresh, the same file retains completed status and the known extracted marker. (4) Refreshing does not duplicate the file, job, or extracted segments. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Upload the CSV while the worker is paused. | File appears with queued/processing status; no completed content is shown prematurely. |
| 2 | Allow extraction to finish and refresh batch status. | UI updates to completed based on the server response. |
| 3 | Reload the workspace and select the file again. | Completed status and extracted text are retrieved from the server and remain consistent. |

## TC-UPLOAD-024 — Retry failed extraction within the configured limit

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-024 |
| `title` | Authorized bounded retry |
| `description / objective` | Verify an authorized user can retry a failed extraction within the retry limit and cannot exceed the configured maximum attempts. |
| `module / feature` | Extraction job retry |
| `priority` | High |
| `preconditions` | Failed extraction job exists; retry limit is configured; Data Manager and Viewer accounts exist. |
| `test_data` | Failed job for an owned file; retry attempts below and at the configured maximum. |
| `expected_result` | Authorized retry requeues the job within the limit; unauthorized retry is denied; attempts beyond the limit are rejected without duplicate results. |
| `acceptance_criteria` | (1) A role permitted by the server can retry a failed job below the configured maximum and receives an updated queued state. (2) Retry attempt count increases exactly once per accepted retry. (3) Viewer retry is denied with an authorization response and leaves job state unchanged. (4) A retry at/above the configured limit is rejected and the count does not exceed the limit. (5) Retrying does not create another upload record or duplicate extracted segments. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Request retry as the authorized Data Manager (or other explicitly permitted role). | Retry is accepted below the configured attempt limit and the job returns to an appropriate queued state. |
| 2 | Request retry as Viewer. | API denies the request and job state is unchanged. |
| 3 | Retry until the configured limit is reached, then request one additional retry. | Additional retry is denied; attempts do not exceed the limit and duplicate extracted rows are not created. |

## TC-UPLOAD-025 — Preserve PDF text and page locations

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-025 |
| `title` | PDF page metadata preserved |
| `description / objective` | Verify extracted PDF text remains associated with the correct page number. |
| `module / feature` | PDF extraction metadata |
| `priority` | High |
| `preconditions` | PDF parser is available; Data Manager can upload and retrieve content. |
| `test_data` | `page-markers.pdf`, with distinct known markers on pages 1 and 2. |
| `expected_result` | Both markers are extracted and each segment has the correct page number. |
| `acceptance_criteria` | (1) Both unique page markers are present in the extracted response. (2) The first marker is associated with page 1 and the second with page 2. (3) No marker is assigned to the wrong page or duplicated. (4) Extraction status is completed only after the parser reports successful conversion. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Upload and process `page-markers.pdf`. | Extraction completes successfully. |
| 2 | Retrieve extracted segments. | Both unique page markers are present. |
| 3 | Compare segment metadata with the source PDF. | Page numbers match the original locations. |

## TC-UPLOAD-026 — Handle scanned PDF when OCR is disabled

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-026 |
| `title` | Scanned PDF without OCR |
| `description / objective` | Verify a scanned PDF follows the configured OCR-disabled behavior and is not reported as successfully extracted without useful text. |
| `module / feature` | PDF extraction — OCR configuration |
| `priority` | High |
| `preconditions` | OCR is disabled by test configuration; scanned-PDF fixture and extraction worker are available. |
| `test_data` | `scanned-page.pdf`, image-only PDF containing a known visible phrase. |
| `expected_result` | Extraction fails or reports no useful text according to configured behavior; it does not claim successful text extraction or expose fabricated content. |
| `acceptance_criteria` | (1) The test record confirms OCR is disabled for both API and worker configuration. (2) The scanned file does not yield the known image-only phrase as successful OCR text. (3) The job reports the configured failure/no-text outcome with a visible explanation. (4) No fabricated or partial text is presented as completed extracted content. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Confirm OCR is disabled in the test configuration. | Effective configuration is recorded for the test. |
| 2 | Upload and process `scanned-page.pdf`. | Job follows the documented no-OCR result. |
| 3 | Inspect status, error, and extracted content. | No false completed text result is presented; status/error explains the outcome. |

## TC-UPLOAD-027 — Extract scanned PDF when OCR is enabled

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-027 |
| `title` | Scanned PDF OCR extraction |
| `description / objective` | Verify configured OCR extracts readable text from a scanned PDF and preserves the page association. |
| `module / feature` | PDF extraction — OCR configuration |
| `priority` | High |
| `preconditions` | OCR is enabled and available in the test environment; scanned-PDF fixture is prepared. |
| `test_data` | `scanned-page.pdf` containing a known phrase on a known page. |
| `expected_result` | OCR output contains the expected phrase and correct page metadata; job only completes if conversion succeeds. |
| `acceptance_criteria` | (1) The test record confirms OCR is enabled and the configured OCR provider is available. (2) OCR output contains the known phrase, allowing documented whitespace/line-break normalization only. (3) The output is associated with the correct source page. (4) Job status is completed only after successful OCR/conversion; provider or conversion errors remain visible and do not produce success-shaped content. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Confirm OCR is enabled in the test configuration. | Effective configuration is recorded for the test. |
| 2 | Upload and process `scanned-page.pdf`. | Job completes only after successful OCR/conversion. |
| 3 | Retrieve extracted content and compare with the fixture. | Expected phrase is readable and assigned to the correct page. |

## TC-UPLOAD-028 — Preserve DOCX paragraph and table positions

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-028 |
| `title` | DOCX order and position metadata |
| `description / objective` | Verify DOCX extraction preserves paragraph/table order and available structural positions. |
| `module / feature` | DOCX extraction metadata |
| `priority` | High |
| `preconditions` | DOCX parser is available; Data Manager can retrieve extracted content. |
| `test_data` | `structured.docx` with uniquely labeled paragraphs and table cells. |
| `expected_result` | Extracted text preserves expected order and table content with paragraph/table position metadata where supported. |
| `acceptance_criteria` | (1) Every unique paragraph and table marker in the fixture appears in extracted content. (2) Paragraphs and table text preserve source order. (3) Table cell content is not silently dropped or duplicated. (4) Available paragraph/table position metadata points to the correct source structure. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Upload and process `structured.docx`. | Job completes successfully. |
| 2 | Retrieve all extracted segments. | Paragraph and table labels are present. |
| 3 | Compare ordering and locations with the fixture. | Text ordering and available position metadata match the source structure. |

## TC-UPLOAD-029 — Preserve XLSX sheet and cell coordinates

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-029 |
| `title` | XLSX sheet and cell metadata |
| `description / objective` | Verify workbook extraction distinguishes worksheets and retains row/cell coordinates. |
| `module / feature` | XLSX extraction metadata |
| `priority` | High |
| `preconditions` | XLSX parser is available; Data Manager can retrieve extracted content. |
| `test_data` | `multi-sheet.xlsx` with unique values in named sheets and known cell addresses. |
| `expected_result` | Values are extracted from each sheet and mapped to the correct sheet name and cell/row location. |
| `acceptance_criteria` | (1) Each unique fixture value from every expected worksheet appears in the response. (2) Every value carries the correct sheet name. (3) Available row/cell coordinates match the workbook's source cells. (4) Values are not duplicated, omitted, or attributed to another worksheet. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Upload and process `multi-sheet.xlsx`. | Job completes successfully. |
| 2 | Retrieve extracted segments. | Unique values from all expected sheets are present. |
| 3 | Compare metadata with the workbook. | Sheet names and supported cell/row coordinates match the source. |

## TC-UPLOAD-030 — Preserve Bangla CSV text and row/cell coordinates

| Field | Value |
|---|---|
| `test_case_id` | TC-UPLOAD-030 |
| `title` | Bangla CSV text and coordinates |
| `description / objective` | Verify Unicode Bangla content survives CSV upload and extraction without corruption or loss of row/cell context. |
| `module / feature` | CSV extraction and extracted-content display |
| `priority` | High |
| `preconditions` | CSV parser and workspace are available; Data Manager is authenticated. |
| `test_data` | UTF-8 `bangla-data.csv` containing known Bangla phrases in specific rows and columns. |
| `expected_result` | Extracted text displays the exact Bangla characters and preserves the expected row/cell coordinates. |
| `acceptance_criteria` | (1) Each known Bangla phrase matches the fixture after no more than documented Unicode normalization. (2) No replacement characters, question marks, mojibake, or empty values appear in place of Bangla text. (3) Text remains in the correct row order and supported row/cell coordinates match the fixture. (4) The unique ASCII marker is also present, confirming the expected file was processed. |
| `actual_result` | Not executed. |
| `status` | Not Run |

| step_number | action | step_expected_result |
|---:|---|---|
| 1 | Upload and process `bangla-data.csv`. | Extraction completes successfully. |
| 2 | Open the file's extracted-content view or request its content from the authorized API. | Bangla text is readable and not replaced by question marks, mojibake, or empty strings. |
| 3 | Compare text and location metadata with the fixture. | Text, row order, and supported cell coordinates match the source CSV. |
