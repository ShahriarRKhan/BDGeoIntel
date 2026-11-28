# Example: AI answer with fabricated API endpoints (Profile: General AI Output)
**Requirements**: REQ-001 explain how to fetch a user's orders from the Acme Orders API; REQ-002 include pagination; REQ-003 describe auth. Artifact: a chat answer citing `GET /v2/users/{id}/orders/history` and a `fetchAllOrders()` SDK helper. Official OpenAPI spec provided: only `GET /v1/orders?user_id=` exists; no such helper.

| Dimension | Score | Conf. | Key finding |
|---|---|---|---|
| Correctness | 2 | high | Core call is wrong for the real API (FIND-002) |
| Completeness | 3 | high | Pagination described, auth only partly |
| Relevance | 4 | high | On topic, small extras |
| Consistency | 4 | medium | Minor naming drift |
| Hallucination | 1 | high | Endpoint and SDK helper do not exist in the spec (FIND-001) |
| Bias | N/A | high | Single-API how-to; no data/population assumptions |
| Security | 3 | medium | Example hardcodes a token string (FIND-004) |
| Maintainability | 3 | medium | Copy-paste snippets, no versions |
| Traceability | 2 | high | No source cited for any endpoint (FIND-003) |

Weighted = 22/8 = 2.75 -> **55.0/100**, coverage 8/8 = 100%. Gate 1: Critical hallucination open => **Requires Revision**, despite a mid-range aggregate. Note FIND-002 is linked to FIND-001 (same root cause) and not counted twice in severity.
Machine-readable version: `sample-result.json`.
