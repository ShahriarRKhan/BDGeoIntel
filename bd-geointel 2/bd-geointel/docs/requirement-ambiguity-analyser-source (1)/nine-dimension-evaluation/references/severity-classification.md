# Finding Severity
Severity describes the finding, not the dimension score. Judge by impact, likelihood, exposure, and context.

| Severity | Definition | Examples | Handling |
|---|---|---|---|
| Critical | Immediate unacceptable risk or fundamental failure | live credential, RCE, fabricated API relied on | blocks approval |
| High | Major issue fixed before approval | missing mandatory requirement, injection behind auth | blocks Approved |
| Medium | Material weakness, planned remediation | partial edge-case coverage | owner and date |
| Low | Minor issue or improvement | naming, small docs gap | optional |
| Informational | Observation, no defect shown | alternative design note | none |

## Method
Impact (exposure, wrong decisions, rework) x Likelihood (reachable?) x Exposure (internal/partner/public) x Context (regulated, safety, prototype). Raise one level for public exposure or regulated context; lower one for a prototype with documented containment. Record the reasoning.

Status: `open`, `resolved`, `accepted_risk` (needs a named approver; Critical may not be accepted).
