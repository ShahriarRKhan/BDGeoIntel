# Evaluation Methodology (8 phases)
1. **Input acquisition**: requirement, artifact, prior outputs, evidence. Missing items become limitations.
2. **Context**: artifact type, scope, assumptions, standards, profile. Write assumptions down.
3. **Decomposition**: atomic, testable criteria with `REQ-###`, mandatory/optional. Ambiguous requirement: record the interpretation used as an assumption.
4. **Assessment**: evidence first, judgment second, one dimension per pass (avoids halo effects). Output per dimension: score, confidence, justification, evidence, finding IDs.
5. **Cross-dimensional validation**: one defect reported consistently across dimensions (e.g., fabricated endpoint = Hallucination primary, Correctness secondary, linked via `related_findings`, severity not double counted); scores obey severity caps; every mandatory REQ has a status; all nine present.
6. **Scoring and risk**: compute with the formulas; list Critical/High; apply decision gates.
7. **Remediation**: `FIX-###`, ordered by severity then effort, citing finding and requirement IDs; Immediate (before approval), Short-term (next release), Long-term.
8. **Report**: template, all nine visible, decision, rationale, limitations.

## Multi-stage / agent workflows
Evaluate each stage artifact standalone, then the chain: does stage N carry stage N-1's constraints (Consistency, Traceability)? Do errors compound? Record per-stage results plus a workflow result; the workflow decision is no better than its worst blocking stage.

## Determinism
Same inputs and profile should give the same scores: use calibration anchors, quote evidence, let scripts do arithmetic.
