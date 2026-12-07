# Copilot task: finish the Admin upload-to-Copilot publishing workflow

Use this instruction when repairing or extending the BD GeoIntel Admin workspace. Work in `bd-geointel 2/bd-geointel`; preserve existing uncommitted user changes and do not replace real API behavior with local arrays, mock responses, or success-only UI.

## Required user workflow

1. A Super Admin or Data Manager uploads PDF, DOCX, XLSX, or CSV files in `src/components/AdminDocumentWorkspace.jsx`.
2. The API validates the file, stores it privately, creates an extraction job, and persists extracted text with page/sheet/cell metadata. The admin can inspect status, retry failed jobs when authorized, and download the original upload.
3. After extraction completes, the admin selects that file in `src/components/DistrictContentWorkspace.jsx` and indexes it as a source. The source keeps its provenance and evidence. It must pass source verification before it can ground a draft.
4. The admin selects a district, content type, language, and verified source evidence, then creates a grounded draft. AI generation must fail visibly if its provider is unavailable; never claim a draft was generated when it was not.
5. A different authorized Reviewer or Super Admin reviews the draft. Approval requires citations and publishes it; rejection or a changes request keeps it private. Preserve the review actor, notes, timestamps, citations, and version history.
6. Public district views and Copilot retrieval use only current published records. `POST /api/v1/intelligence/chat` must answer from the published evidence returned by the RAG service and include citations. Pending, rejected, withdrawn, and superseded records must not appear as current Copilot evidence.

Numeric statistics follow the parallel observation workflow in `src/components/AdminModal.jsx`: submit a value with year, source, and evidence; a separate reviewer approves it; only then is it available to the map and Copilot.

## Implementation constraints

- Trace each visible control through the React component, API helper, FastAPI route, service, database model, and public retrieval path before changing it.
- Enforce authorization and state transitions on the server. Hiding a button is not authorization.
- Keep upload ownership/private storage, file validation, extraction retry limits, source verification, citation requirements, reviewer separation, audit history, and publication withdrawal intact.
- Show loading, empty, success, and failure states based on actual server responses. Do not use hard-coded “connected” statuses, demo records, or browser-only edits as published data.
- Keep the current role boundaries: Super Admin manages users and may review; Data Manager uploads/submits; Reviewer reviews; Viewer cannot modify the workflow.
- If extraction produces no useful evidence, prevent the user from treating an empty source as publishable. If a dependency/provider is unavailable, show an actionable error and preserve the user's input.
- Update this document if route names or the user workflow change.

## Verification and acceptance

- Run frontend tests and production build in `bd-geointel 2/bd-geointel`.
- Run backend tests in `bd-geointel 2/bd-geointel/backend`.
- Exercise the complete flow with a disposable account and document: upload → extraction → source indexing/verification → draft generation → separate reviewer approval → public map/Copilot retrieval.
- Verify the Copilot answer cites the published source and that pending, rejected, withdrawn, and superseded content is excluded.
- Verify malformed/oversized files, failed extraction/retry, provider failure, missing evidence, role denial, and API outage produce truthful errors without partial publication.
- Report commands and outcomes. Do not claim live provider, object storage, or deployment behavior was verified unless it was actually exercised.
