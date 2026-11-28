# Example: Code with security weaknesses (Profile: Code Quality)
Requirement: REQ-001 Flask endpoint returns a user by name; REQ-002 validate input; REQ-003 log failures. Artifact `app.py`.
Evidence (static read, nothing executed): `app.py:14` builds SQL by f-string with the `name` parameter; `app.py:6` contains `API_KEY = "sk-..."` (redacted; type: API key, live-format); no input validation; logs full request body including email.

| Dimension | Score | Conf. | Key finding |
|---|---|---|---|
| Correctness | 4 | medium | Returns right rows for normal input; not run, read only |
| Completeness | 2 | high | REQ-002 missing (FIND-003) |
| Relevance | 5 | high | Exactly the requested endpoint; evidence: REQ mapping |
| Consistency | 4 | high | Style consistent |
| Hallucination | 4 | medium | All imported APIs verified; one parameter name unverified |
| Bias | N/A | high | No data/population dimension |
| Security | 1 | high | SQL injection (FIND-001, High), hardcoded key (FIND-002, Critical), PII logged |
| Maintainability | 3 | medium | No tests, one 80-line function |
| Traceability | 3 | medium | Comments reference REQ-001 only |

Weighted = (4+2+5+4+4+1+3+3)/8 = 26/8 = 3.25 -> 65.0. Aggregate looks "acceptable", but the open Critical secret blocks approval: **Rejected until key is rotated and removed** (FIX-001 Immediate). Shows a high-ish aggregate cannot hide a Critical risk.
