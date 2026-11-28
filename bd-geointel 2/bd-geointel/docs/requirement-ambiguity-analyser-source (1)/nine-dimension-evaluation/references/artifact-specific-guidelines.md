# Artifact Guidelines and Profiles
All profiles keep all nine dimensions visible. Default weights 1; changes need written justification.

| Profile | Suggested weights | Mandatory criteria / extra critical condition |
|---|---|---|
| General AI Output | equal | Crit: fabricated facts the user would act on |
| Software Engineering | equal | all mandatory REQ met; Crit: core requirement unmet |
| Code Quality | Maint 1.5, Sec 1.5 | Crit: secret, injection |
| Software Testing Artifact | Compl 1.5, Trace 1.5 | every mandatory REQ has a test; negative + boundary cases; Crit: untested mandatory REQ |
| Performance Testing | Correct 1.5, Bias 1.5 | workload grounded in data/SLOs; ramp, think time, data realistic; Crit: invented traffic figures presented as measured, or load aimed at production without approval |
| Security | Sec 2 | threat model, OWASP-class issues; Crit: any Critical security finding |
| Academic Research | Halluc 2, Bias 1.5, Trace 1.5 | every citation verifiable and supports its claim; Crit: fabricated citation |
| System Architecture | Consist 1.5, Maint 1.5 | quality attributes and decisions recorded; Crit: cannot meet a mandatory NFR |
| Agent Workflow | Consist 1.5, Trace 1.5, Sec 1.5 | stage handoffs consistent, tool claims verified; Crit: unauthorized/destructive action |

## Per-artifact evidence
- **AI response**: recompute figures; verify named APIs/papers/tools exist; map to requirements.
- **Requirements/specs**: atomic, testable, unambiguous, non-conflicting, sourced.
- **Architecture**: decisions with rationale and alternatives, NFRs, failure modes, security boundaries.
- **Code**: read for logic, edge cases, error handling, tests, dependencies, secrets; never run untrusted code.
- **Test plans**: requirement coverage, equivalence/boundary, negative cases, data, environment, entry/exit criteria, REQ-to-test links.
- **API tests**: endpoints, fields, status codes against the real spec (e.g., OpenAPI); auth, idempotency, error contracts.
- **Performance**: workload derived from production logs/analytics (name the source), transaction mix, think time, ramp-up, SLO pass/fail, data volume, monitoring, environment parity; tool-capability claims checked against tool docs.
- **Research**: citations exist and support the claim; conclusions within scope; sound method; balance.
- **Docs/reports**: accurate vs. the system; complete setup/run steps; reproducible; versioned.
- **Agent workflows**: per-stage evaluation plus handoff fidelity; tool permissions and side effects.
