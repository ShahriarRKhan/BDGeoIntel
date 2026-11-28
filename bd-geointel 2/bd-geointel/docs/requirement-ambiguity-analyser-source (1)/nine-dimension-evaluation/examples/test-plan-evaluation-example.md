# Example: Test plan missing edge cases (Profile: Software Testing Artifact)
Requirements: REQ-001 login with valid credentials; REQ-002 lock account after 5 failures; REQ-003 password reset link expires in 15 min; REQ-004 login p95 < 800 ms. Plan has 12 cases: 9 happy path, 3 invalid password; none for lockout, expiry, boundary (5th vs 6th attempt), concurrency, or performance.

| Dimension | Score | Conf. | Key finding |
|---|---|---|---|
| Correctness | 4 | high | Steps and expected results are right where present |
| Completeness | 2 | high | REQ-002, 003, 004 have no tests (FIND-001 High) |
| Relevance | 4 | high | Two UI-colour cases are out of scope |
| Consistency | 4 | high | Terms consistent |
| Hallucination | 5 | medium | All referenced screens/endpoints match the spec (checked against supplied spec) |
| Bias | 4 | medium | Test data uses only ASCII names; add Unicode (FIND-004 Low) |
| Security | 3 | medium | No negative auth cases |
| Maintainability | 3 | medium | Duplicated steps, no shared data setup |
| Traceability | 2 | high | Only REQ-001 linked to cases (25% coverage) |

Profile weights Completeness 1.5, Traceability 1.5, others 1 (Σw = 10): Σ score×w = 4+3+4+4+5+4+3+3+3 = 33 -> weighted 3.30 -> **66.0/100**, coverage 100%. Decision: **Requires Revision** (open High). Remediation: add boundary cases (4th/5th/6th attempt), expiry at 14:59/15:01, p95 load case.
