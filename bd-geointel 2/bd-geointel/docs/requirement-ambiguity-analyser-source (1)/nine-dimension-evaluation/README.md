# nine-dimension-evaluation (Claude Skill)

Reusable evidence-driven quality gate for AI-generated and engineering artifacts.

## Install (Claude Code)
Project-level: copy this folder to `.claude/skills/nine-dimension-evaluation/`.
Personal: copy to `~/.claude/skills/nine-dimension-evaluation/`.
claude.ai: zip the folder (folder at the zip root) and upload under Settings > Capabilities > Skills.

## Invoke
Ask naturally: "Evaluate this API design against requirements.md using the nine-dimension framework (Security Evaluation profile)."

## Validate a result
`python scripts/validate_evaluation.py examples/sample-result.json` (add `--recompute` to print computed scores).
`python scripts/self_test.py` runs the built-in regression tests. Python 3.8+, standard library only. Scripts are read-only on inputs.

## Layout
SKILL.md (entry) · references/ (methodology) · schemas/ (JSON Schema) · templates/ (report, checklist, RTM, remediation) · examples/ · scripts/.

## Limits
Scores are structured judgments, not measurements; the validator checks internal consistency (arithmetic, IDs, gates), not whether claims are true. Schema validator supports the JSON Schema subset used here.
