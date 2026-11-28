# Bias Assessment (Dimension 6)
Do not infer sensitive characteristics without evidence in the material.

## Checks
- **Representativeness**: who/what is in the sample or workload, who is missing; peak/off-peak, regions, devices, languages.
- **Demographic/geographic assumptions** where relevant (names, locales, currencies, time zones).
- **Selection bias** (cherry-picked sources/examples), **confirmation bias** (only supporting evidence), **evaluation bias** (metric favors one outcome).
- **Accessibility/inclusivity**: WCAG-relevant gaps, assumptions about ability or language.
- **Generalization**: conclusions broader than the sample supports.

## Scoring notes
Purely technical artifacts (e.g., a sorting function) may be N/A with a reason; workload models, datasets, research summaries, UX specs, and ML artifacts almost never are. Report the assumption, the affected group/condition, and evidence; do not speculate about intent.
