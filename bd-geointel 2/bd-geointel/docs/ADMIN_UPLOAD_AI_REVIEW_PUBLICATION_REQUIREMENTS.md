# Admin Source-to-District Publication Requirements

**Status:** Requirements baseline for product and implementation planning  
**Prepared:** 2026-11-28  
**Scope:** Admin document/source intake, evidence extraction, AI-assisted district content, review, reporting, and publication in the district view.

## 1. Purpose and outcome

Provide a controlled, traceable workflow that turns administrator-supplied reports and public source URLs into reviewed, cited district information. AI may help extract and draft; it must not be treated as a source of truth or publish content. Only a permitted human reviewer can approve content for the public district view.

The workflow must support:

- District overview narratives.
- Verified numeric statistics, each with its period, unit, source, and evidence.
- Dated history and events, with the precision of the date made explicit.
- A district Sources tab listing the sources behind published information.
- Operational and audit reports for intake, extraction, AI drafts, review, and publication.
- English and Bangla content, without implying a translation is verified unless it has been reviewed.

## 2. Current baseline and planning boundary

The repository already contains an initial FastAPI/React foundation: role-based accounts, PDF/DOCX/XLSX/CSV uploads, asynchronous text extraction with positions, source records, manual statistic claims and reviewer publication, and a district-map data adapter. The current implementation also has a source-to-draft path for URL and extracted-file evidence, AI-provider configuration, pending overview/statistics/event drafts, reviewer approval/rejection, a public approved-content endpoint, and district panel rendering.

This is a product requirements plan, not a claim that deployment is ready. AI generation requires server-side provider configuration. Production readiness, operational policies, data retention, and stakeholder decisions in Section 10 still need confirmation. The existing map is not a substitute for verified district data: missing facts stay unavailable.

## 3. Actors and permissions

| Actor | Responsibilities | Allowed actions |
|---|---|---|
| Super Admin | Configure the service and manage the source/review workflow. | Manage users/roles; submit sources and content; review, approve, reject, and administer publication. |
| Data Manager (submitting Admin) | Supply material, identify district and source metadata, prepare submissions, and correct returned work. | Upload files or submit source URLs; inspect extraction; create numeric claims and AI-assisted narrative/event drafts; see own and shared workflow status. Cannot approve own submissions. |
| Reviewer | Independently assess source quality, extracted evidence, claims, citations, dates, language, and suitability for public display. | View the review queue; request correction/comment; approve or reject; cannot create or alter source content as the submitter. |
| Public visitor | Read published district information and its provenance. | Read published facts, narratives, events, and sources. No access to files, pending/rejected drafts, audit details, or private uploader data. |
| AI provider | Offer bounded extraction assistance or draft text from supplied evidence. | Receive only the server-selected evidence required for one request; return an unpublished draft with evidence references. Has no application account or approval authority. |

Authorization is enforced by the backend on every operation. Hiding a button in the UI is not authorization. The workflow must record the acting account and timestamp. A submitter and final reviewer must be different people; Super Admin is not exempt from this separation for their own submission.

## 4. End-to-end workflow

```mermaid
flowchart TD
  A[Data Manager chooses district and adds file or URL] --> B[Validate, store privately, register source metadata]
  B --> C[Extract text, tables, page/sheet/row positions]
  C --> D{Extraction usable?}
  D -- No --> E[Show actionable error; retry or replace source]
  D -- Yes --> F[Inspect evidence and choose content type and language]
  F --> G[AI proposes cited narrative/event draft]
  F --> H[Data Manager enters or corrects numeric claims with source and period]
  G --> I[Submit draft to review queue]
  H --> I
  I --> J[Reviewer checks claims, evidence, dates, language, and source]
  J -- Changes needed --> K[Return with comments; keep unpublished]
  K --> F
  J -- Reject --> L[Reject with reason; keep unpublished]
  J -- Approve --> M[Publish a versioned district record]
  M --> N[District Overview, Statistics, History & Events, and Sources refresh]
  M --> O[Audit and publication report]
```

### Workflow states

Use explicit, distinct state machines rather than overloading the upload batch status:

- **Upload/source:** `received → validating → queued → extracting → ready_for_authoring`, with `failed` and retry state for processing failures.
- **Content submission:** `draft → submitted → in_review → changes_requested | approved | rejected`.
- **Publication:** `unpublished → published → superseded | withdrawn`.
- Every transition records actor, timestamp, reason/comment, and affected version. Pending, changes-requested, rejected, failed, withdrawn, and superseded content is never returned as current public content.

## 5. User stories and acceptance criteria

### Epic A — Submit and manage sources

**US-A1 — Upload source documents**  
As a Data Manager, I want to upload a report and associate it with a district so the source can be processed and used as evidence.

- Accept +PDF(E:\Varsity\9th\Capstone\geointv3\bd-geointel 2\bd-geointel\docs\ঢাকা.pdf,E:\Varsity\9th\Capstone\geointv3\bd-geointel 2\bd-geointel\docs\Dhaka.pdf), DOCX, XLSX, and CSV only when type, signature, size, and file validation pass.
- Show per-file status and clear extraction failures; do not imply an upload has been analyzed merely because it was stored.
- Keep original files private and expose them only to authorized roles.
- Record original filename, checksum, uploader, upload time, source title/publisher, selected district, and source URL if supplied.
- Duplicate files are identified and handled explicitly rather than silently creating ambiguous citations.

**US-A2 — Add a public source URL**  
As a Data Manager, I want to submit a public page or report link(eg https://en.wikipedia.org/wiki/Dhaka) so its evidence can be attached to a district submission.

- Accept only supported, reachable HTTP(S) sources and display the final URL after redirects.
- Apply bounded response size, timeout, redirect, and content-type checks; reject private-network destinations.
- Show the discovered title and allow the manager to correct source title, publisher, tier, and license/usage notes.
- Failed or unsupported sources remain visible with a useful reason and are not represented as successfully indexed.

**US-A3 — Classify and prioritize sources**  
As a Data Manager or Reviewer, I want source provenance and quality recorded so reviewers can assess trustworthiness.

- Record publisher, title, URL or uploaded-file reference, access date, publication date/year when available, license/usage notes, and source tier.
- Offer `primary`, `secondary`, and `unspecified` classifications. BBS and official government publications are preferred for statistics; Wikipedia is secondary/discovery material and is not sufficient as the only support for consequential statistics.
- Never infer that a source is verified merely because it was ingested or is from a named organization.

**US-A4 — Cancel an upload or extraction**  
As a Data Manager, I want to stop an upload or extraction that I no longer need so it does not continue processing unnoticed.

- The upload screen can abort an in-flight browser transfer and explains that a request already accepted by the server may still appear in history.
- An authorized manager can cancel queued or processing extraction; the worker must discard results if cancellation occurs during parsing.
- Cancellation is reflected in batch/file/job status and recorded in the audit log; it does not silently delete the uploaded original.

**US-A5 — Delete an uploaded file and its unused derivatives**  
As a Data Manager, I want to permanently remove an uploaded file and derived records that are no longer in use.

- Only Super Admin and Data Manager roles can delete; the UI presents an explicit confirmation and reports API failures.
- Deletion removes the stored object, extraction output/jobs, and unreferenced source evidence and candidate claims, and writes an audit event.
- Evidence cited by district content or referenced by published claim history remains protected until its provenance is removed through the relevant review workflow.

### Epic B — Extract and prepare evidence

**US-B1 — Inspect extraction results**  
As a Data Manager, I want extracted text and table context with document positions so I can check what the system actually read.

- Preserve page number for PDF, paragraph/heading context for DOCX, and sheet/row/cell context for XLSX/CSV where available.
- Show extraction status, warnings, and retry options; OCR use is disclosed when applicable.
- Empty, malformed, encrypted, unsupported, or unreadable files cannot proceed to AI drafting until corrected or replaced.
- Excerpts shown to users are traceable to their source and stored extraction record.

**US-B2 — Select evidence for a district submission**  
As a Data Manager, I want to choose the district, content type, language, and supporting source material so the draft has a clear scope.

- Use the canonical BBS district code, showing the district name to prevent accidental mismatches.
- Let a submission use one or more sources, but every published factual statement must have one or more linked evidence excerpts.
- Record selected evidence IDs with the draft; reviewers can open the original source or uploaded document where authorized.
- Warn when evidence does not mention the selected district or has ambiguous geography; never silently map a vague place name to a district.

### Epic C — AI-assisted content and numeric claims

**US-C1 — Draft district overview**  
As a Data Manager, I want AI to propose an overview from selected evidence so I can review and refine a cited narrative.

- AI receives only selected evidence and the requested district/content/language; source content is treated as untrusted input.
- AI output is a draft, clearly labelled as AI-assisted and not verified or published.
- Return citations to supplied evidence IDs; reject drafts with absent, invalid, or invented citations.
- Do not add unsupported facts, dates, statistics, causal claims, or statements about the district.

**US-C2 — Draft a statistics narrative**  
As a Data Manager, I want a concise narrative about source-supported statistics while preserving numeric values as individually reviewable facts.

- A narrative may summarize supplied claims, but numeric records are entered/reviewed as typed claims with value, unit, reference year/period, district code, source, and evidence.
- A statistic without a source, period/year, or usable evidence is incomplete and cannot be published as a verified statistic.
- Preserve the reported value and unit; do not calculate a new value unless the formula and inputs are shown and approved.
- AI-generated interpretation cannot be presented as a verified measurement or official conclusion.

**US-C3 — Draft dated history and events**  
As a Data Manager, I want AI to identify event candidates from evidence so reviewers can publish a sourced district timeline.

- Every event has a title, summary, source citation, and date precision of `year`, `month`, or `day`.
- The date must be present in evidence. If no defensible date is available, the system must ask the Data Manager to correct/complete the draft or not submit the item as a dated event.
- Preserve date precision; do not convert a year-only date into a day-level claim.
- Event categories may be used for filtering, but must not change the evidence or imply verification.

**US-C4 — Work in English and Bangla**  
As a Data Manager, I want to choose the draft language so content is readable to intended users.

- Persist language per content version and use the matching district view language where available.
- A translated/generated version is a separate reviewable version; it does not inherit approval automatically from another language.
- Show a clear fallback when the selected language has no published version; do not label machine translation as human-verified.

**US-C5 — Handle an unavailable AI provider**  
As a Data Manager, I want a clear error if AI drafting is unavailable so I can continue with manual submission or retry.

- AI credentials and endpoint configuration remain server-side.
- Missing, invalid, timed-out, rate-limited, or malformed provider responses fail clearly and do not create an apparently successful draft.
- Preserve the source and extraction work so a user can retry or use a manual workflow.
- Do not silently substitute canned output or fabricated facts.

### Epic D — Review and approve

**US-D1 — Review a complete submission**  
As a Reviewer, I want one review view containing the proposed content, evidence, source metadata, district, and any numeric claims so I can make an informed decision.

- Queue filters include district, content type, submitter, submission date, source tier, and status.
- Reviewer can inspect each cited quotation and its page/sheet/row reference alongside the original source.
- Reviewer can identify unsupported claims, conflicting sources, ambiguous geography, missing dates/units/periods, duplicate content, and language issues.
- Reviewer sees whether the submitter is also the reviewer; self-approval is blocked by the backend.

**US-D2 — Request changes**  
As a Reviewer, I want to return a draft with specific comments so the Data Manager can correct it without losing its history.

- Require a comment for changes requested.
- Preserve the previous draft and review action; corrections create a new revision linked to the prior version.
- The revised submission returns to the review queue and is not public until approved.

**US-D3 — Approve or reject**  
As a Reviewer, I want to approve a supported submission or reject an unsuitable one so only reviewed information becomes public.

- Approval/rejection requires an authorized role and is recorded with actor and timestamp; rejection requires a reason.
- Only `approved` content becomes `published`; the public API must exclude every other state.
- Approval validates mandatory content fields, evidence/source references, statistics period/unit, and event date precision before publication.
- A reviewer cannot modify the submitter's draft invisibly during approval; edits are versioned and attributable.

### Epic E — Publish to the district view

**US-E1 — Read published information by district**  
As a public visitor, I want the district view to show reviewed content and its sources so I can understand the district and check the evidence.

- Resolve records only by canonical BBS district code, not fuzzy district-name matching at publication time.
- Overview shows approved overview text; Statistics shows only verified numeric observations and approved statistics narratives; History & Events shows approved dated events; Sources lists all sources cited by currently published district information.
- Show source title, publisher, URL or authorized document reference, access/publication date when available, source tier, citation excerpt, and period/year/unit for numerical facts.
- Unavailable data is displayed as unavailable; no value, history, event, or ranking is invented to fill a gap.
- Pending and rejected content, private file locations, AI prompts, and reviewer-only notes are never exposed publicly.

**US-E2 — Refresh after publication**  
As a public visitor, I want a newly approved district update to appear without stale bundled data masking it.

- The map uses the backend's approved/published records as the source for managed content and observations.
- Refresh after publication and on a reasonable cache expiry; show a clear stale/offline warning if live data cannot be reached.
- Keep the bundled fallback limited to its explicitly identified prototype data and do not present it as a live published record.
- Verify the selected-district style, no-data appearance, and map context remain usable when no statistics exist.

**US-E3 — Correct, supersede, or withdraw published information**  
As a Super Admin or authorized Reviewer, I want to correct or withdraw an already published record so public information can be kept accurate.

- Published content is immutable as a historical version; a correction creates a linked replacement version and fresh review.
- Withdrawal immediately removes the record from current public results and records a reason, actor, and time.
- Retain the prior version and its evidence for audit, subject to the approved retention policy.

### Epic F — Reports and operational oversight

**US-F1 — Monitor intake and extraction**  
As a Data Manager or Super Admin, I want an intake report so I can see what has been uploaded, processed, failed, or is waiting for action.

- Filter by time range, district, submitter, file type, and state.
- Include batch/file identifiers, source name, upload/extraction timestamps, status, retry count, and actionable error; never include private storage keys.
- Permit authorized download of the original file and extracted content only.

**US-F2 — Report AI and source use**  
As a Reviewer or Super Admin, I want a provenance report so I can trace how a published item was produced.

- Show AI provider/model identifier (not secrets), generation time, submitted district/content/language, cited source/evidence, and subsequent review outcome.
- Distinguish AI-generated text, human-edited text, manual claims, OCR-derived text, and published content.
- Report source tier and missing metadata; do not equate source priority with source verification.

**US-F3 — Produce a review and publication report**  
As a Super Admin, I want a review/publication report so I can audit decisions and monitor the content lifecycle.

- Report submission/revision ID, district code, content type/language, submitter, reviewer, decision, comments/reason, decision time, publication/withdrawal time, and version links.
- Support searchable on-screen results and CSV export for authorized staff; private text and PII are excluded unless the user is authorized to see them.
- Public source listing remains separate from the internal audit report.

**US-F4 — Find district coverage gaps**  
As a Super Admin or Data Manager, I want a coverage report so I can identify districts and content types with no current published material.

- Coverage is calculated from current published records, not pending drafts or raw uploads.
- Show availability by district × section × language and the most recent publication date.
- Avoid completeness percentages that imply every district requires the same source coverage unless a target denominator has been approved.

## 6. Core business rules

1. Evidence is the basis for facts. An AI response is never itself a citation.
2. No statistic is “verified” without value, unit, source, evidence, district, and reference period/year. Missing fields are blocking errors.
3. AI output is always a draft; no automatic publication, reviewer bypass, or default acceptance.
4. The submitter cannot approve their own work. Reviewer authority is enforced server-side.
5. Approval is per content version and language. New edits invalidate prior approval.
6. Public endpoints return only current, approved/published versions and their necessary citations.
7. Prefer BBS/government primary sources for statistics. Secondary sources may provide context but do not silently override primary sources.
8. Conflicting evidence is shown to the reviewer; the system does not average or choose a preferred value automatically.
9. Preserve reported units, numeric precision, citation position, and date precision.
10. Use canonical BBS codes for district identity; names and aliases are for user experience/search only.
11. Keep no-data states explicit. Never generate district facts from general model knowledge to fill missing source material.
12. Retain decision and version history for audit without exposing internal review information to the public.

## 7. Data and interface requirements

### Required information objects

- **Source:** title, publisher, URL or private file reference, media type, source tier, publication/access dates, license/usage notes, checksum for uploaded files, and ingestion status.
- **Evidence excerpt:** source ID, exact text/table excerpt, page/sheet/row/cell position where available, extraction method (including OCR), and sequence.
- **Submission/version:** canonical district code, content type, language, title/body or typed claim, submitter, status, created/updated times, and parent version when revised.
- **Citation link:** submission/version to one or more evidence excerpts; public output includes the minimum source/evidence details needed to verify the statement.
- **Numeric observation:** attribute key/name, typed value, unit, period/year, district, source, evidence, reviewer, and publication timestamp.
- **Review action:** reviewer, decision, required comment/reason, timestamp, and version reviewed.
- **Audit event:** actor, operation, target/version, timestamp, and relevant before/after state without storing credentials or provider secrets.

### Required admin screens

1. **Upload and source intake:** upload or URL eg https://en.wikipedia.org/wiki/Dhaka, district/source metadata, validation feedback, and private upload history.
2. **Extraction inspection:** file status, text/tables with positions, warnings, retry, and document preview/download according to role.
3. **Content authoring:** district, section, language, source/evidence selection, AI draft request, manual edit, and draft history.
4. **Review queue:** filters, side-by-side content/evidence, approval/rejection/change-request actions, and reviewer attribution.
5. **Reports:** intake/extraction, review/publication audit, source provenance, and district-section-language coverage.

### District view behavior

- **Overview:** approved narrative and citations plus key verified facts, if available.
- **Statistics:** verified observations with unit/year/source; approved narrative is clearly distinguished from measurements.
- **History & Events:** approved events only, with date precision and source.
- **Sources:** deduplicated sources referenced by currently published content, with clear source tier and link/attribution.

## 8. Non-functional and safety requirements

- **Security:** backend role checks; private-by-default source files; TLS in deployment; secret management on server; rate limits and upload limits; SSRF-resistant URL fetching with redirect revalidation; malware/content validation appropriate to deployment; safe HTML handling; no execution of document content.
- **Privacy:** collect only necessary user metadata; define access and retention for original documents, extracted text, AI requests, drafts, and audit records. Do not send private uploads to an external AI provider until the organization has approved that provider and its data terms.
- **Reliability:** asynchronous processing for long-running extraction; bounded retries; idempotent job handling; visible failures; durable status and audit records.
- **Performance:** paginated/searchable admin queues and reports; bounded source fetches and AI context; public district data served with cache policy and invalidation on publication.
- **Accessibility/localization:** keyboard-operable controls, screen-reader status/errors, mobile layout, and complete English/Bangla labels for submission and district-view workflows.
- **Observability:** structured logs and metrics for ingestion, extraction, AI latency/failure, review queue age, publication, and public API errors; never log tokens, document contents unnecessarily, or AI secrets.
- **Data governance:** source licensing/redistribution terms are recorded and reviewed; only permitted public details are exposed. A source URL being public does not automatically grant permission to republish its full text.

## 9. Delivery plan and exit criteria

### Phase 0 — Decisions and governance

- Confirm roles, reviewer independence, data retention, external AI/provider policy, source-use/licensing policy, and public citation level.
- Define accepted statistics and event schemas, year/period rules, and language review policy.
- Exit: signed-off workflow, role matrix, source policy, and prioritized first-release content set.

### Phase 1 — Source intake and extraction hardening

- Complete file/URL metadata capture, canonical district association, extraction inspection, failure/retry UX, and evidence links.
- Confirm secure private storage, URL fetch limits/redirect checks, duplicate handling, and source license notes.
- Exit: representative PDF, DOCX, XLSX, CSV, HTML, and linked-report fixtures pass; every extracted excerpt has source and location provenance.

### Phase 2 — Drafting and numeric claim authoring

- Define prompt/output contract for overview, statistics narrative, and dated events; constrain model output to supplied evidence.
- Add manual fallback, validation for citations, statistic period/unit, event date precision, English/Bangla selection, and visible AI/provider state.
- Exit: malformed/uncited/unsupported AI responses are rejected; provider outage leaves source work intact; no draft can publish itself.

### Phase 3 — Independent review and reporting

- Implement review queue, change request, rejection reasons, versioned edits, conflict handling, audit events, and admin reports/CSV export.
- Enforce submitter/reviewer separation on every API path.
- Exit: role-negative tests prove Data Manager cannot approve, submitter cannot self-approve, and unauthorized users cannot access private source material or audit details.

### Phase 4 — Public publication and district integration

- Serve only current approved versions; integrate overview, statistic, timeline, source citation, language fallback, and withdrawal/supersede behavior in the map.
- Refresh after publish and test cache behavior, no-data style, tile errors, and public privacy boundaries.
- Exit: end-to-end source-to-review-to-public tests pass for each content type and both languages; pending/rejected/superseded content is absent from public responses.

### Phase 5 — Pilot and operations

- Pilot a small set of districts and official sources; have domain reviewers verify citations, statistic accuracy, events, Bangla rendering, and operational reports.
- Monitor failures, review backlog, source coverage, provider spend/latency, and public data freshness.
- Exit: pilot owner signs off on source quality and operating procedure before expanding district coverage.

## 10. Assumptions and decisions to confirm

For this requirements baseline, the following recommendations are used so planning can proceed:

| Decision | Recommended baseline | Confirmation needed |
|---|---|---|
| Who can submit? | Data Manager and Super Admin. | Confirm whether district-level editors need narrower scope. |
| Who can publish? | Reviewer or Super Admin who is not the submitter. | Name the accountable reviewer and escalation owner. |
| AI provider | Configurable OpenAI-compatible provider, credentials only on backend; no provider assumed active. | Approve provider, data-processing terms, region, and whether private uploaded files may be sent. |
| Source priority | BBS/government primary sources preferred; Wikipedia secondary/discovery only. | Confirm whether any source categories are prohibited. |
| Public citations | Show source title, publisher, link when available, excerpt, and report page/sheet location. | Confirm copyright/quotation policy and whether uploaded-file citations can be public. |
| Reports | Admin-only on-screen reports plus CSV export; public district view has citations but no internal audit. | Confirm whether PDF report generation or scheduled reports are required. |
| Languages | English and Bangla; each version reviewed independently. | Confirm whether bilingual publication is mandatory for each content item. |
| Retention | Keep source, extraction, decisions, and versions until an approved retention policy says otherwise; do not delete published history silently. | Set exact retention/deletion periods and user-request handling. |
| Publication corrections | Withdraw immediately when necessary; replacement content requires a new review. | Confirm who can withdraw and whether a correction notice should appear publicly. |
| First release | District overview, core statistics, dated events, source citations; no automatic scraping or fact invention. | Select pilot districts and required indicator list. |

## 11. Traceability

| Requirement area | User stories | Primary records/API or UI |
|---|---|---|
| Source intake and access | US-A1–A3 | Upload/source records, private storage, Admin source intake |
| Evidence extraction | US-B1–B2 | Extraction jobs/content, evidence references, inspection view |
| AI drafting and metrics | US-C1–C5 | Draft-generation service, typed claims/observations, authoring UI |
| Review and approval | US-D1–D3 | Versioned submissions, review actions, audit log |
| Public district publication | US-E1–E3 | Published district content/observations, map-data endpoint, district panels |
| Operational reporting | US-F1–F4 | Admin reports, audit queries, CSV export |

## 12. Definition of done for the planned workflow

- An authorized Data Manager can associate a supported upload or public URL with a canonical district and inspect source-backed extracted evidence.
- AI can only generate an unpublished draft from selected evidence; all factual output has citations to supplied evidence, and AI outages/errors are explicit.
- Numeric observations require source, evidence, unit, and time period; events retain evidence-supported date precision.
- A separate authorized reviewer can request changes, reject with reason, or approve; every action and content revision is traceable.
- Public district tabs display only current approved material with usable citations; private and review-only information remains inaccessible.
- Admins can report on uploads, extraction, sources, AI drafts, review outcomes, publication history, and district coverage.
- Automated tests cover role boundaries, validation failures, citation integrity, no-data behavior, publication filtering, withdrawal/versioning, and the complete source-to-district-view path.
- Governance decisions on provider use, source rights, retention, and reviewer accountability are resolved before production rollout.
