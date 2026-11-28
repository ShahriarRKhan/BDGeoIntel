# Evaluator Calibration
## Anti-inflation rules
- No evidence, no 5 (give 4 or lower, or NE).
- Fluency, length, and confident tone are not quality.
- Score dimensions in separate passes; one strong dimension never lifts another.
- Lower a score for demonstrated impact, not style preference.
- The artifact's own claims ("tested", "secure") are not evidence.

## Anchors (3 = usable with fixes)
Correctness 3: main path right, details unverified/wrong. Completeness 3: one mandatory requirement partial. Hallucination 3: several unverified claims, none confirmed fabricated. Traceability 3: about 70-90% mapped.

## Confidence
High: direct or authoritative verification of key claims. Medium: partial verification. Low: mostly judgment or sources unavailable. Overall = lowest among mandatory dimensions unless justified.

## Reproducibility
Quote evidence, record assumptions and profile, compute arithmetic with `scripts/validate_evaluation.py --recompute`. If reasonable evaluators could differ by more than one point, record the ambiguity and lower confidence.
