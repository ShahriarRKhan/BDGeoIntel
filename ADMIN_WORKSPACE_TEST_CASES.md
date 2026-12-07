# BD GeoIntel Admin Workspace — Business-Critical Test Cases

**Target:** Local app at `http://localhost:3000`  
**Purpose:** Functional and access-control coverage for admin workspace processes visible in the current UI.  
**Status:** Designed test cases; not executed.  
**Priority:** P0 = release/security/data-integrity blocker; P1 = high business impact.  
**Roles:** SA = Super Admin; DM = Data Manager; RV = Reviewer; VW = Viewer; guest = unauthenticated demo user.

## Preconditions and test data

- App and API are running locally; use the documented local admin account or enabled local test session for SA. Use dedicated test accounts for DM, RV, and VW.
- Seed disposable districts, content drafts, claims, upload batches and users. Do not use production data.
- For upload cases, prepare valid small PDF/DOCX/XLSX/CSV files; empty, unsupported, oversized, malformed, duplicate-content and cross-account samples; and files with Bangla text.
- Use distinct users/accounts for authorization and ownership checks. Capture API response, UI state, and database/audit state where specified.

## Authentication, navigation, and role enforcement

| ID | Pri | Role | Test case / setup | Steps | Expected result |
|---|---|---|---|---|---|
| ADM-001 | P0 | guest | Protected admin route without a session | Open `/admin` or manipulate client navigation to request admin view without login. | Admin UI and protected data are not exposed; unauthenticated API calls return 401; user is sent to sign-in/demo entry. |
| ADM-002 | P0 | VW | Viewer must not access admin workspace | Sign in as VW; try admin navigation and directly load admin URL. | Admin entry is absent or denied; direct route does not render protected workspace; backend admin endpoints return 403. |
| ADM-003 | P0 | SA/DM/RV | Authorized admin-role navigation | Sign in separately as SA, DM, and RV; open Admin workspace. | Each authorized role reaches workspace; account identity and role context remain correct. |
| ADM-004 | P0 | all | Expired/invalid bearer token | Start an authenticated session, invalidate/expire token, then refresh a protected admin panel. | Protected request is rejected; stale credentials are cleared or reauthentication is requested; no stale protected data is treated as current. |
| ADM-005 | P1 | SA | Back to explorer navigation | From admin workspace select **Back to explorer**, then return via navigation. | Correct view opens; no unintended mutation or duplicate submission occurs; session remains valid. |
| ADM-006 | P0 | SA | Local test-mode boundary | Enable the development test-mode flow locally; attempt to enable/use it under production configuration. | Local test session is clearly identified and has intended SA permissions; production configuration rejects the test-mode endpoint/session. |
| ADM-007 | P1 | SA | Session survives browser refresh | Sign in, refresh the page, and inspect the restored session/workspace. | Valid stored session is restored with server-issued roles; invalid token is removed; no role is inferred from client-only state. |

## User and role management

| ID | Pri | Role | Test case / setup | Steps | Expected result |
|---|---|---|---|---|---|
| ADM-008 | P0 | SA | Load user directory | Open **User and role management** and wait for list request. | Authorized user list loads with stable user identity, email, display name, and assigned roles; loading/empty/error states are accurate. |
| ADM-009 | P0 | DM/RV/VW | Non-Super Admin user-list restriction | Call user-list endpoint directly and inspect admin UI as non-SA. | User-management UI is hidden; backend denies listing users with 403. |
| ADM-010 | P0 | SA | Assign valid role set | Add an allowed role to a disposable user and select **Save**. | Backend persists exact role set; refreshed UI shows saved roles and success notice; audit trail records actor, target, change, and time if supported. |
| ADM-011 | P0 | SA | Remove one role while retaining another | Uncheck one of a user's multiple roles and save. | Only selected role is removed; remaining roles are preserved and effective permissions update on next request/session refresh. |
| ADM-012 | P0 | SA | Reject empty role set | Clear all roles for a user and select **Save**. | UI blocks save with validation; backend independently rejects an empty role set; existing assignments remain unchanged. |
| ADM-013 | P0 | DM/RV/VW | Direct role assignment attempt | Submit role assignment request directly with non-SA token. | API returns 403; no role is modified; attempt does not reveal protected user details. |
| ADM-014 | P0 | SA | Prevent self-lockout from last SA role | Remove Super Admin role from the only SA account (or last remaining SA). | Operation is blocked or a safe alternate SA is required; system never leaves deployment without a Super Admin. |
| ADM-015 | P1 | SA | Concurrent role change | Two SA sessions edit same user's roles; save one, then save stale draft from the other. | Conflict is detected or latest state is safely reconciled; stale save cannot silently overwrite an unintended assignment. |
| ADM-016 | P1 | SA | Refresh after role update | Change a user's role, refresh the user list, then authenticate as that user. | Persisted role is returned by backend and effective permissions match it; UI does not rely on stale cached role. |

## Document upload, extraction, and retrieval

| ID | Pri | Role | Test case / setup | Steps | Expected result |
|---|---|---|---|---|---|
| ADM-017 | P0 | SA/DM | Upload one valid supported document | Select a valid PDF and submit. | Batch and extraction job are created once; filename, size, status, and batch count are correct; success notice identifies created batch. |
| ADM-018 | P0 | SA/DM | Upload maximum batch size | Select 10 valid supported files and upload. | Batch accepts all 10 files; every file has an independently trackable job/status and no file is omitted. |
| ADM-019 | P1 | SA/DM | Reject more than 10 files | Select 11 files in one batch. | Client blocks submission with clear limit; backend rejects direct over-limit request; no partial/ambiguous batch is created. |
| ADM-020 | P0 | SA/DM | Reject unsupported file type | Attempt executable or unsupported extension through picker/drop and direct API. | UI/API reject file; no object or extraction job is persisted; actionable validation message is shown. |
| ADM-021 | P0 | SA/DM | Reject empty document | Add a zero-byte PDF and submit. | UI/API reject it with clear error; batch contains no empty-file record. |
| ADM-022 | P0 | SA/DM | Enforce per-file size limit | Upload a file just under 25 MiB, then one over configured 25 MiB. | Under-limit file is accepted; oversized file is rejected by UI and server; no partial upload or job is left behind. |
| ADM-023 | P0 | SA/DM | Deduplicate identical file content | Upload file, then upload same bytes under a different filename. | Backend duplicate-content policy is enforced; second attempt is rejected or safely deduplicated with clear response; no duplicate extraction is run. |
| ADM-024 | P1 | SA/DM | Prevent duplicate selection in one batch | Add same name/size file twice in picker/drop flows. | UI de-duplicates the same file entry and upload count reflects actual submitted files. |
| ADM-025 | P0 | SA/DM | Validate content matches extension | Rename malformed/non-PDF bytes to `.pdf` and upload. | Server content validation rejects file; no successful extraction/source is presented. |
| ADM-026 | P0 | SA/DM | Extraction reaches completed and exposes segments | Upload a valid text PDF/DOCX/XLSX/CSV; wait for job completion or refresh. | Status polling reaches completed; extracted segments display with relevant page/sheet/row/cell metadata; refresh preserves status/content. |
| ADM-027 | P0 | SA/DM | Preserve Bangla text and extraction locations | Upload a supported document with Bangla text and known page/sheet/row placement. | Extracted Bangla is readable and associated with correct location metadata; text is not corrupted or silently dropped. |
| ADM-028 | P1 | SA/DM | Extraction failure and retry | Cause/prepare a failed extraction job, then select **Retry failed**. | Failed jobs requeue within retry limit; status updates; retry does not duplicate file records or exceed allowed attempts. |
| ADM-029 | P0 | SA/DM | Enforce retry role policy | Attempt retry as Viewer and as authorized Reviewer/DM. | Viewer is denied; permitted reviewer/manager can retry; direct endpoint enforces policy regardless of UI. |
| ADM-030 | P0 | SA/DM | Download own uploaded document | Download a file in an authorized account's batch. | Exact original bytes are returned with safe download headers and filename; no internal storage key or cacheable private response is exposed. |
| ADM-031 | P0 | SA/DM | Prevent cross-account file access | As user B, request user A's batch, extracted content, and download IDs directly. | Backend denies or scopes results to authorized ownership/role; no document bytes, content, or metadata leak. |
| ADM-032 | P1 | SA/DM | Batch history refresh and selection | Create multiple batches, refresh, select an older batch and one of its files. | Latest history is ordered and selectable; details/content correspond to selected batch/file, not stale selection. |
| ADM-033 | P1 | SA/DM | Handle API outage during upload/history refresh | Stop API or simulate 5xx/network loss during list/upload/refresh. | Busy state clears; error is visible; no false success is shown; retrying does not create an accidental duplicate batch. |

## Sources, evidence, district content, and review

| ID | Pri | Role | Test case / setup | Steps | Expected result |
|---|---|---|---|---|---|
| ADM-034 | P0 | SA/DM | Ingest valid source URL | Submit an allowed valid public URL with title/organization/source tier. | URL is safely ingested/indexed; returned source metadata/evidence appears and can be selected; success notice reflects backend result. |
| ADM-035 | P0 | SA/DM | Reject unsafe or invalid URL | Submit malformed URL, unsupported scheme, localhost/private-network URL, or disallowed redirect target. | Server rejects unsafe target/redirect; no internal service is fetched; clear error is shown and no source is created. |
| ADM-036 | P1 | SA/DM | Index completed uploaded document as source | Select a completed extracted file and create source record. | Source references the correct file and evidence; incomplete/failed file cannot be indexed as if extraction succeeded. |
| ADM-037 | P0 | SA/DM | Create cited district content draft | Choose district, content type, language, source evidence, and valid content; submit. | Draft is created with correct district/type/language and source citations; status is pending review; published user view is unchanged. |
| ADM-038 | P0 | SA/DM | Reject content with missing required evidence/fields | Submit blank content, missing source, invalid district/type/language, or malformed citation IDs. | Client/server validation prevents invalid draft; no publishable content is created; errors identify required correction. |
| ADM-039 | P0 | SA/DM/RV | Role-based draft creation and review UI | Inspect UI and attempt draft creation/review as DM and RV respectively. | DM can submit/revise but cannot perform reviewer-only decisions; RV can review but cannot submit restricted manager-only content; API enforces both. |
| ADM-040 | P0 | SA/RV | Approve valid cited content | Review pending content, provide required notes if applicable, and approve. | Only eligible pending content is published; citations and reviewer identity are retained; audit record is created; public/map data reflects the approved version. |
| ADM-041 | P0 | SA/RV | Reject content with review rationale | Reject pending draft/claim with required review note. | Status becomes rejected; rationale, actor, and timestamp persist; rejected content is not exposed as published data. |
| ADM-042 | P0 | SA/RV | Request changes and revise workflow | Request changes on pending content; manager revises and resubmits. | Draft transitions to changes-requested and back through defined review state; revision history and prior notes remain traceable. |
| ADM-043 | P0 | SA/RV | Prevent publish without citations | Attempt approval of a draft with no supporting citations/evidence. | Backend rejects publication; public observation/content stays unchanged; reviewer receives actionable validation error. |
| ADM-044 | P0 | SA/RV | Withdraw published statistic/content | Withdraw an active published item with a non-empty reason. | Item is no longer returned as current public data; withdrawal reason, actor, and timestamp are retained; audit/review history is recorded. |
| ADM-045 | P0 | SA/RV | Reject withdrawal without reason or of non-published item | Submit blank reason or target pending/already withdrawn item. | UI/server reject invalid withdrawal; existing published state is preserved; no misleading success notice appears. |
| ADM-046 | P1 | SA/DM/RV | Filter review queue by status | Change pending/verified/rejected/published filter and refresh. | Only matching drafts/claims load; counts and visible rows match server response; changing filter does not misapply an action to another row. |
| ADM-047 | P1 | SA/DM | Source and draft API failure handling | Simulate denied/5xx response during ingest, draft submission, or refresh. | Error is visible, fields/data are recoverable, no success state or duplicate record is presented, and retry works safely. |

## Boundary data, workflow reports, and auditability

| ID | Pri | Role | Test case / setup | Steps | Expected result |
|---|---|---|---|---|---|
| ADM-048 | P0 | SA/DM | Save district editor changes and confirm scope | Edit a district metric to a valid value; save; inspect profile/map; refresh browser. | Valid change is reflected consistently in current browser session as the UI promises; no false claim of durable/backend persistence is made; invalid values are rejected. |
| ADM-049 | P0 | SA/RV | Generate and export workflow reports | Open reports with date/status filters; download CSV; compare rows and totals with on-screen report and seeded records. | Report is role-authorized, filter boundaries are inclusive/correct, totals match records, CSV is valid and safely escaped, and exported data matches current filtered view. |
| ADM-050 | P0 | SA | Audit trail completeness and authorization | Perform role change, source ingest, draft create/review/publish/withdraw and inspect audit endpoint/view; repeat audit request as non-SA. | Each consequential change has correct actor, action, target, timestamp, and relevant before/after or reason details; audit is immutable to normal users; non-SA access is denied. |

## Coverage note

These cases reflect controls and workflows presented in the current admin workspace, including file ingestion/extraction, source-backed district content review, user role assignment, reports, and browser-session district editing. The UI currently labels user management as not connected in its dashboard metric, and district editor changes as browser-session-only; these cases verify graceful behavior and accurately scoped persistence rather than assuming capabilities absent from the interface.
