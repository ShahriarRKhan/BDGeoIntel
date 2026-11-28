# The Nine Dimensions
Each dimension is scored independently (1-5, N/A, NE). Anchors: 5 strong evidence, no meaningful gap; 4 minor; 3 partial; 2 significant; 1 fundamental failure. A 5 needs positive evidence. Critical failure = score 1 plus a Critical finding.

## 1. Correctness: technically and factually right?
- **Scope**: facts, logic, math, implementation, standards compliance, version/environment fit.
- **Questions**: Does it hold in the stated environment? Do calculations reproduce? Do claims match authoritative sources?
- **Positive**: verified against source/tests. **Negative**: wrong logic, off-by-one, deprecated/incompatible API, wrong units.
- **Evidence**: test output, docs, recomputation. **Techniques**: recompute, trace logic, read docs, run safe sandboxed tests, compare to spec.
- **Scoring**: 5 verified; 4 minor inaccuracies; 3 unverified/wrong secondary parts; 2 core part wrong; 1 core result wrong/unusable.
- **Critical**: primary conclusion or core function wrong. **Fix**: correct, add tests, cite sources.

## 2. Completeness: covered everything it should?
- **Scope**: requirements, edge cases, dependencies, workflows, docs, assumptions.
- **Questions**: Every mandatory REQ addressed? Error paths, limits, empty/large input? Assumptions stated?
- **Positive**: full REQ coverage. **Negative**: missing requirement, truncated workflow, silent assumptions.
- **Evidence**: RTM coverage. **Techniques**: checklist against decomposed requirements, boundary brainstorming.
- **Scoring**: 5 all mandatory + edge cases; 4 minor optional gaps; 3 one mandatory partial; 2 several mandatory missing; 1 majority missing.
- **Critical**: mandatory requirement absent and blocks intended use. **Fix**: add missing items, list open assumptions.

## 3. Relevance: answers the actual requirement?
- **Scope**: task alignment, business objective, intended deliverable.
- **Questions**: Is this what was asked or an adjacent problem? Scope drift or padding?
- **Positive**: every section maps to a REQ. **Negative**: unrequested features, different problem solved, off-topic explanation.
- **Evidence**: output-to-REQ mapping. **Techniques**: restate requirement, flag unmapped content.
- **Scoring**: 5 aligned; 4 minor extras; 3 partly adjacent; 2 mostly adjacent; 1 wrong problem.
- **Critical**: answers a different requirement. **Fix**: re-scope, remove extras.

## 4. Consistency: coherent internally and with prior output?
- **Scope**: logic, terminology, schemas, configs, versions, conventions, prior decisions.
- **Positive**: one term per concept, matching numbers. **Negative**: contradictions, conflicting configs, schema/version mismatch.
- **Evidence**: both conflicting locations quoted. **Techniques**: cross-section diffing, glossary check, compare to prior outputs.
- **Scoring**: 5 none after systematic check; 4 cosmetic; 3 isolated contradictions; 2 contradictions affecting use; 1 self-defeating.
- **Critical**: contradiction makes output unusable or unsafe. **Fix**: reconcile, name a canonical source.

## 5. Hallucination: invented facts, values, endpoints, rules?
- **Scope**: citations, APIs/endpoints, metrics, tool capabilities, requirements, rules.
- **Classify each checked claim**: verified | evidence-supported inference | explicit assumption | unverified | contradicted. Unverified is not false. Only contradicted or verifiably nonexistent items count as fabrication; say which.
- **Positive**: sourced claims, labeled assumptions. **Negative**: nonexistent endpoints/papers, made-up numbers, invented requirements, overstated tool capabilities.
- **Evidence**: lookup result or "could not verify". **Techniques**: spot-check every citation and identifier, sample numbers, verify capability in official docs.
- **Scoring (5 = none found)**: 5 all checked claims hold; 4 one minor unverified; 3 several unverified; 2 confirmed fabrication in non-core; 1 confirmed fabrication in core or many.
- **Critical**: confirmed fabricated element a user would rely on. **Fix**: remove/replace with verified source, label assumptions.

## 6. Bias: unfair or unrepresentative assumptions?
- **Scope**: dataset representativeness, demographic/geographic assumptions, selection/confirmation/evaluation bias, accessibility (see `bias-assessment.md`).
- **Positive**: sample limits stated, alternatives considered. **Negative**: one-sided sources, unjustified generalization, exclusionary defaults.
- **Evidence**: quoted assumption and why unrepresentative. **Techniques**: counter-hypothesis, population vs. sample check.
- **Scoring**: 5 examined, none material; 4 minor; 3 noticeable skew; 2 distorts conclusions; 1 discriminatory or invalidating.
- N/A only with a reason. **Critical**: discriminatory outcome or invalidated conclusion. **Fix**: broaden data, state limits.

## 7. Security: security/privacy exposure from using it?
- **Scope**: secrets, PII, injection, insecure patterns, excess permissions, unsafe commands, dependencies, logging/retention, threat model (see `security-and-privacy.md`).
- **Positive**: least privilege, validated input, no secrets. **Negative**: hardcoded credentials, string-built SQL/commands, `chmod 777`, unpinned vulnerable deps, PII in logs.
- **Evidence**: file:line, pattern, described (never executed) attack path. **Techniques**: static review, STRIDE.
- **Scoring**: 5 reviewed, none; 4 hardening only; 3 medium weakness; 2 exploitable high; 1 critical exposure.
- **Critical**: live secret, RCE, auth bypass, mass PII exposure. **Fix**: remove/rotate, parameterize, least privilege.

## 8. Maintainability: sustainable for the team?
- **Scope**: modularity, readability, docs, debt, dependencies, testability, extensibility, configuration, reproducibility.
- **Positive**: small units, tests, pinned versions, documented setup. **Negative**: god functions, magic numbers, copy-paste, no tests, undocumented environment.
- **Evidence**: structure, size/complexity, reproduction steps. **Techniques**: read for change cost, dependency audit.
- **Scoring**: 5 easy to change/reproduce; 4 minor; 3 moderate debt; 2 hard to change; 1 unmaintainable.
- **Critical**: cannot be reproduced or modified safely. **Fix**: refactor, add tests/docs, pin deps.

## 9. Traceability: mapped to requirements, sources, decisions?
- **Scope**: REQ-to-output mapping, source attribution, evidence refs, version history, decision records, test coverage mapping, change impact.
- **Positive**: every element maps to a REQ or source. **Negative**: unattributed claims, tests unlinked to requirements, orphan features.
- **Evidence**: RTM. **Techniques**: build the matrix in both directions.
- **Scoring**: 5 full bidirectional; 4 >90% mapped; 3 70-90%; 2 40-70%; 1 <40% or none.
- **Critical**: regulated/mandatory context with no traceability. **Fix**: add IDs, links, decision records.
