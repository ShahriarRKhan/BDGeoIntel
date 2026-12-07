# Admin Upload and Extraction — Manual Test Kit

This folder contains the operating instructions and execution records for manually running the 30 upload-to-extracted-content cases.

## Test assets

- [Canonical 30 test cases](../../ADMIN_UPLOAD_EXTRACTED_CONTENT_FUNCTIONAL_TEST_CASES.md) — source of truth for objectives, steps, and expected results.
- [Execution tracker](./EXECUTION-TRACKER.md) — one status row for each test case.
- [Run record template](./RUN-RECORD-TEMPLATE.md) — copy once per test run and fill in the observed results.
- [Fixture catalog](./test-data/README.md) — fixture names, contents, and preparation guidance.
- [Evidence guidance](./evidence/README.md) — safe evidence capture, naming, and retention.

Do not edit the canonical case document to record individual run results. Record outcomes in a copied run record and update the tracker.

## Scope and safety

1. Run tests only against a local, disposable development environment. Never test against production or shared data.
2. Verify the API, database, queue/worker, file storage, and browser app all point to the same disposable environment before uploading.
3. Use synthetic documents and dedicated test accounts. Do not upload personal, confidential, or production documents.
4. The development admin test-session option performs real backend operations. Enable it only in an isolated development configuration and never expose the API beyond the local machine. Prefer separate role-specific accounts for role tests.
5. Do not record passwords, access tokens, session cookies, API keys, or private storage keys in screenshots, logs, or run records.
6. File deletion, retry, and duplicate-detection cases can change test data. Follow the run-order guidance and reset only through an approved disposable-environment procedure.
7. Leave `.env` files and credentials untouched unless the environment owner has authorized the change. Never overwrite an existing environment file with an example file.

## Required roles and accounts

Prepare separate accounts for:

| Account | Use |
|---|---|
| Super Admin | Verify privileged upload access. |
| Data Manager A | Main uploader and owner for upload/extraction cases. |
| Data Manager B | Second owner for cross-user access checks. |
| Reviewer | Verify upload denial and any explicitly permitted retry behavior. |
| Viewer | Verify upload/retry denial and cross-user access denial. |

Use the account's server-assigned roles. Do not rely on a role displayed only in the browser. Confirm each account can sign in before starting the cases.

## Environment setup (Windows PowerShell)

The application is under `bd-geointel 2\bd-geointel`. Open two PowerShell terminals.

### Terminal 1 — backend, database, and worker

```powershell
Set-Location 'E:\Varsity\9th\Capstone\geointv3\bd-geointel 2\bd-geointel'
```

Check whether `.env` already exists before creating or changing one. If the local environment is not configured, follow the app's [README setup instructions](<../../bd-geointel 2/bd-geointel/README.md>) with the environment owner; do not copy credentials into this test kit.

Start the local services:

```powershell
docker compose up -d --build
```

Check API health:

```powershell
Invoke-RestMethod -Uri 'http://127.0.0.1:8000/api/v1/health'
```

The health request must succeed before continuing. Confirm the database migrations have completed and the worker is running using Docker Desktop or `docker compose ps`.

### Terminal 2 — web application

```powershell
Set-Location 'E:\Varsity\9th\Capstone\geointv3\bd-geointel 2\bd-geointel'
npm run dev
```

Open `http://localhost:3000`. If the UI or API is using a different origin, record that origin in the run record and confirm it is still local and disposable.

## Manual execution procedure

1. Create a run ID, such as `RUN-20261203-01`, and copy [RUN-RECORD-TEMPLATE.md](./RUN-RECORD-TEMPLATE.md) to `runs/<RUN-ID>.md`.
2. Record the operator, date/time, browser, app/API build or commit, environment, and test account identifiers. Do not record credentials or tokens.
3. Prepare the required fixtures from the [fixture catalog](./test-data/README.md). Confirm the configured per-file size limit and retry limit from the local test configuration; do not assume test and production settings are identical.
4. Execute the canonical cases in ID order unless a case's preconditions require otherwise. For each case, follow every step and compare observations with the stated expected result.
5. Record an actual result based on observed behavior. Mark `Pass` only when every applicable acceptance criterion and the overall expected result in the canonical case pass; otherwise mark `Fail`. Use `Blocked` when prerequisites prevent execution and explain the blocker. Use `Skipped` only with a reason.
6. Capture evidence only when useful. Add evidence references and any defect/issue ID to the run record. Do not put secret or sensitive data in evidence.
7. Update [EXECUTION-TRACKER.md](./EXECUTION-TRACKER.md) with the run ID, status, and a link to the run record. Do not replace previous run results; create a new run record for a new run.
8. After testing, confirm no unexpected jobs remain queued or processing. Remove test uploads using the application's supported delete workflow where appropriate, and retain only approved evidence. Do not manually delete database or storage files.

## Recommended run order

- Start with authorization and valid upload cases (`TC-UPLOAD-001` through `TC-UPLOAD-009`).
- Run validation and duplicate cases (`TC-UPLOAD-010` through `TC-UPLOAD-018`) using a clean test dataset; run cross-batch duplicate detection immediately after its first-upload setup.
- Run controlled infrastructure failure cases (`TC-UPLOAD-019` and `TC-UPLOAD-020`) only in an isolated environment where storage/queue failures can be safely injected.
- Run owner and cross-user access cases (`TC-UPLOAD-021` and `TC-UPLOAD-022`) with Data Manager A and B.
- Run lifecycle, retry, and format-specific extraction cases (`TC-UPLOAD-023` through `TC-UPLOAD-030`).

## Status values

Use only the status values defined in the canonical test case schema:

- `Not Run` — no execution attempted.
- `Pass` — all steps and expected results passed.
- `Fail` — observed behavior differs from an expected result.
- `Blocked` — execution cannot proceed because a prerequisite is unavailable.
- `Skipped` — intentionally not run; include the reason.

## Reporting failures

For each failure, record:

- Test case ID and run ID.
- Exact steps completed and the observed result.
- Expected versus actual behavior.
- Timestamp, browser, environment, and non-sensitive account role.
- Evidence filename(s), if captured.
- Defect/issue reference, if created.

Report reproducible failures through the project's normal issue/defect process. Do not include bearer tokens, raw private documents, personal data, or secret environment values in an issue.
