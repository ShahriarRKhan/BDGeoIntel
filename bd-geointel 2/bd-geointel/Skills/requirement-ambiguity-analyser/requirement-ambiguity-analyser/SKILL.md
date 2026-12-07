---
name: requirement-ambiguity-analyser
description: Analyse software requirements (SRS, BRD, user stories, acceptance criteria, Jira or Confluence exports, spec excerpts) for ambiguity, vagueness, missing conditions, conflicts and untestable wording, and produce a prioritised ambiguity log with clarifying questions and testable rewrites. Use this skill whenever the user asks to review, audit, sanity-check or "shift-left" requirements, find unclear or missing requirements, check whether requirements or stories are testable or ready for development, or prepare questions for a refinement or requirements meeting, even if they never use the word ambiguity. Also use it before generating test cases from requirements that have not been reviewed yet.
---

# Requirement Ambiguity Analyser

Find the places where a requirement can be read two ways, before anyone designs, builds or tests against the wrong reading. A gap caught now costs one clarifying question. The same gap caught in testing or production costs rework, defects and an argument about who was right.

## The test for "ambiguous"

Flag a requirement when two reasonable people (a developer, a tester, a stakeholder) could read, build or test it differently **and the difference would matter**. Judge by that test, not by style rules. Over-flagging buries the few findings that matter and teaches readers to skim the log, so say plainly when a requirement is clear.

## Workflow

### 1. Intake

Identify what you were given: a formal SRS or BRD, user stories with acceptance criteria, a Jira/Confluence export, meeting notes, or one or two pasted sentences. Note the document name and whether requirement IDs exist.

- One or two pasted requirements and the user wants a quick opinion: use **Quick mode** (below). No scripts, no files.
- Anything larger: continue with the steps below.

Do not interrogate the user before starting. If something is unclear (for example, whether each bullet is one requirement), pick the sensible reading and state it in your final reply.

### 2. Get plain text

| Input | How |
|---|---|
| Pasted text, .txt, .md, .csv | Use as is (save pasted text to a working file) |
| .docx | `pandoc file.docx -t markdown -o req.md` (keeps headings and tables) |
| .pdf | `pdftotext -layout file.pdf req.txt`. If the output is empty the PDF is scanned; use the pdf-reading skill for OCR |
| .xlsx | Export the requirements sheet to CSV with pandas |

Uploads are read-only. Write working files to a scratch directory.

### 3. Pre-scan

Run from this skill's directory:

```
python scripts/scan_requirements.py <requirements-file> --out scan.json
```

The scanner splits the text into requirement units, assigns IDs where missing, flags lexical ambiguity candidates (codes below), and extracts numbers with units so you can compare them across requirements. It is a candidate finder: high recall, middling precision, no understanding of context. Treat its output as a reading aid, not as findings.

Read the stats it prints. If the unit count looks wrong (for example one unit for a 20-page document), the input format confused it. Fix the input rather than trusting the result. Also skim `skipped_narrative` in the JSON: these are sentences with no requirement keyword (shall, must, should...) that the scanner did not treat as requirements. Usually they are background prose, but a requirement written as "Performance is important" or "2.5 seconds is the target" can hide there. Promote any that are really requirements.

### 4. Analyse (the real work)

Read `references/ambiguity-taxonomy.md` first. It defines the 17 categories, the cues for each, and the question patterns that get useful answers. Then:

1. **Per unit.** Confirm or dismiss each scanner signal. Dismiss it when a glossary defines the term, the context bounds it ("all fields on this form"), or the word is harmless in that sentence. A signal you dismiss is not a finding.
2. **What the scanner cannot see.** Missing conditions, error paths and boundaries (INC); undefined domain terms (TRM); unstated assumptions (ASM). These are usually the costliest ambiguities and are found only by reading for meaning.
3. **Cross-document pass.** After the per-unit pass, look for conflicts (CON). Compare the `quantities` the scanner extracted and statements about the same subject: one field with two different limits, "must" against "must not", two roles with contradictory permissions. Also look for terminology drift, where one concept has two names.
4. **Stories.** Assess the acceptance criteria as well as the story sentence. A story whose criteria do not let a tester decide pass or fail is not ready.

### 5. Write findings

Write `findings.json` (schema below). One finding per distinct issue per requirement: a sentence with two problems gets two findings.

For each finding:

- **excerpt**: the shortest verbatim fragment that carries the problem.
- **why**: state the competing readings concretely ("could mean the first 2 s of any request, or the average over a day"). Naming both readings is what makes a finding convincing and answerable.
- **test_impact**: what a tester cannot decide because of it.
- **question**: one specific question the right person can answer in one line. Offer a proposed default when a sensible one exists, so the person can reply "yes".
- **suggested_rewrite**: a testable version. Where the value must come from a stakeholder, leave a placeholder such as `[N] seconds at p95 under [X] concurrent users`. Do not invent thresholds, legal rules or business policy. An invented number looks authoritative, gets approved on a skim, and becomes a false requirement.

### 6. Build the report

```
python scripts/build_report.py findings.json --scan scan.json --out-dir /mnt/user-data/outputs
```

This creates `ambiguity-report.xlsx` (a Summary sheet and an Ambiguity Log with Owner, Status and Resolution columns for the review meeting) and `ambiguity-report.md`. If the script prints validation errors, fix `findings.json` and rerun.

### 7. Reply

Keep the chat reply short; the full log lives in the files.

1. One line on scope and any assumption you made (what you treated as a requirement, what you skipped, anything you did not review).
2. Counts by severity.
3. The top 3 to 5 Critical or High issues, each with the question to ask.
4. Which requirements looked clear, if that is useful.
5. Present the xlsx (and md) with `present_files` when that tool is available; otherwise give the paths.

## Severity

Severity is the cost of guessing wrong, not how awkward the wording is.

| Level | Meaning |
|---|---|
| **Critical** | Readings lead to materially different behaviour **and** a wrong guess has serious consequences (money, safety, legal or compliance, security, data loss), or the gap blocks design or test entirely (TBD on a core feature, a direct conflict). |
| **High** | Divergent readings are likely to cause defects or rework; core functionality or a key quality attribute cannot be tested as written. |
| **Medium** | Real ambiguity with a likely default and limited blast radius. |
| **Low** | Wording that is unlikely to cause divergent implementations but is worth fixing for traceability. |

In regulated or high-stakes domains (payments, health, safety, personal data) raise severity one level and say why.

## Category codes

`VAG` vague term · `NFR` unquantified quality attribute · `MOD` weak or optional modal · `OPN` open-ended list or escape clause · `TBD` placeholder · `QTY` unquantified quantity · `REL` comparison without baseline · `TMP` unbounded time · `SCP` scope, absolutes, and/or · `REF` unclear reference · `ACT` missing actor (passive) · `CPD` compound requirement · `INC` incomplete (missing condition, error path, boundary) · `TRM` undefined term · `CON` conflict · `ASM` implicit assumption · `TST` untestable, no acceptance criteria.

The scanner can suggest VAG, NFR, MOD, OPN, TBD, QTY, REL, TMP, SCP, REF, ACT, CPD, TST and a limited form of INC. CON, TRM and ASM come only from your reading.

## findings.json schema

```json
{
  "document": "Customer Portal SRS v0.3",
  "requirements_analysed": 42,
  "notes": "Section 5 (appendices) was not reviewed.",
  "findings": [
    {
      "id": "AMB-001",
      "req_id": "REQ-004",
      "category": "NFR",
      "severity": "High",
      "excerpt": "respond quickly to user searches",
      "why": "'Quickly' could mean under 1 s for the typical query or under 5 s at peak load; the two lead to different designs and different pass/fail results.",
      "test_impact": "A performance test has no pass threshold, and a tester cannot say whether a 3 s response is a defect.",
      "question": "What is the response-time target for search, at which percentile, and under what load? (Proposed default: p95 under 2 s at [N] concurrent users.)",
      "suggested_rewrite": "The system shall return search results within [2] seconds at the 95th percentile with [N] concurrent users.",
      "interpretations": ["Under 1 s typical", "Under 5 s at peak"]
    }
  ]
}
```

Required: `req_id`, `category`, `severity`, `excerpt`, `why`, `question`. Optional: `id` (auto-numbered if absent), `test_impact`, `suggested_rewrite`, `interpretations`, `section`. `assets/findings.example.json` is a complete working example. `requirements_analysed` is optional when you pass `--scan`.

## Quick mode

For one or two requirements, or a short question like "is this clear?", reply inline with: a one-line verdict, each issue with the two competing readings, one to three questions, and a testable rewrite using placeholders for unknown values. Do not run scripts or create files.

## Edge cases

- **Large documents (over about 100 units).** Work section by section with continuous finding IDs. Never silently sample: if you did not review a section, say so in `notes` and in your reply.
- **Not in English.** Analyse in the document's language. The scanner's word lists are English-only, so rely on your own reading and tell the user.
- **No requirements in the text** (a design essay, meeting minutes with no decisions). Say so and stop; do not manufacture findings.
- **A glossary or NFR section exists.** Use it to dismiss findings, and cite it in `why` when you do flag something it fails to cover.
- **User asks you to rewrite everything.** Rewrite only flagged requirements, and label the rewrites as proposals pending stakeholder confirmation.
- **Duplicate or missing IDs.** Report them as a finding (Low or Medium), and use the IDs the scanner assigned.

## Handoff to test design

`findings.json` is meant to be reused. If the user later generates test cases from the same document, keep the finding IDs stable. Each finding's `interpretations` are the behaviours to cover until the question is answered, and requirements with an open Critical finding should be marked blocked rather than tested against a guess.
