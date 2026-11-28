# Evidence and Traceability
## Evidence rules
- Reference format: `artifact:<file:line|section|step>`, `req:REQ-001`, `log:<name>`, `source:<doc title + section or URL>`.
- Levels: direct (quoted/observed), derived (recomputed), external (authoritative source), none (state "evidence unavailable").
- Never fabricate citations, test results, or execution status. "Not run" is valid.
- Absence of evidence is "unverified", not "false".
- Every material finding has evidence or an explicit statement that it is unavailable.

## IDs
REQ-### requirements, EVAL-### evaluations, FIND-### findings, FIX-### remediation. Unique per evaluation, zero-padded, never reused.

## Requirement Traceability Matrix
Requirement ID | Requirement | Output Reference | Evidence | Dimension | Status | Finding ID.
Status: Met, Partial, Not met, Not evaluated. Build forward (REQ to output) and backward (output element to REQ; unmapped = drift or orphan). For tests also map REQ to test case; for changes note impacted REQs.
