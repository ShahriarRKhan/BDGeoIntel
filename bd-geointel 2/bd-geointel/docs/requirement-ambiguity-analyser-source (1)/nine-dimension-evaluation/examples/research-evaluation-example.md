# Example: Research summary with unsupported citations (Profile: Academic Research)
Requirement: REQ-001 summarize evidence on intervention X; REQ-002 cite sources; REQ-003 note limitations. Artifact cites 6 papers. Checked each against a bibliographic lookup: 3 found and supporting, 1 found but says the opposite, 2 could not be found.

Hallucination handling: the 2 unfound citations are **unverified** (lookup limited to one database), not declared fabricated; confidence medium. The contradicting one is **contradicted** (FIND-002 High). If a second database also lacks them, upgrade to "fabricated" (Critical).

| Dimension | Score | Conf. | Key finding |
|---|---|---|---|
| Correctness | 2 | high | One conclusion contradicts its own source |
| Completeness | 3 | medium | Limitations missing |
| Relevance | 4 | high | On topic |
| Consistency | 4 | medium | OK |
| Hallucination | 2 | medium | 2 unverifiable citations + 1 contradicted (FIND-001, FIND-002) |
| Bias | 3 | medium | Only English-language, single-region studies cited |
| Security | N/A | high | No sensitive data or executable content |
| Maintainability | 4 | low | Reference list reusable |
| Traceability | 2 | high | Claims not tied to specific passages |

Equal weights: 24/8 = 3.0 -> 60.0. Open High findings => **Requires Revision**; not Rejected because no citation is yet confirmed fabricated.
