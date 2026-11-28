# Scoring Rubric
| Score | Class | Meaning |
|---|---|---|
| 5 | Excellent | Fully satisfies expectations, strong evidence |
| 4 | Good | Minor weaknesses, no meaningful impact |
| 3 | Acceptable | Partial; remediation recommended |
| 2 | Poor | Significant deficiencies |
| 1 | Critical | Fundamental failure / unacceptable risk |
| N/A | Not Applicable | Genuinely does not apply; justification required |
| NE | Not Evaluated | Insufficient information or not performed; justification required |

N/A = does not apply. NE = applies but could not be assessed. Never use NE to hide a weak area or N/A to skip hard work.

## Rules
- Every score has a justification and an evidence list. A 5 requires non-empty evidence.
- Confidence (high/medium/low) is separate from the score.
- **Severity caps (open findings)**: Critical => dimension score 1; High => at most 2; Medium => at most 3.
- Default weights 1.0. Profiles may set weights (>= 0) with justification; to drop a dimension use N/A, never weight 0 on a numeric score.

## Formulas
Weighted = Σ(score × weight) / Σ(weights of numerically scored dimensions)
Normalized = Weighted / 5 × 100
Coverage = numerically scored dimensions / (9 − N/A dimensions) × 100

Examples (equal weights): scores 2,3,4,4,1,N/A,3,3,2 -> 22/8 = 2.75 -> 55.0; coverage 8/8 = 100%.
Bias = NE instead of N/A: same 2.75 / 55.0, coverage 8/9 = 88.89%.
Security weight 2 (scores above): (22+3)/9 = 2.78 -> 55.56.

## Decision gates (override the score band)
1. Open Critical finding => Requires Revision or Rejected.
2. Any dimension scored 1 => not Approved / Approved with Conditions.
3. Open High finding => not Approved.
4. Coverage < 60% => Inconclusive.
5. Otherwise by normalized score, no High+: >= 85 Approved; 70-84 Approved with Conditions; 50-69 Requires Revision; < 50 Rejected.
