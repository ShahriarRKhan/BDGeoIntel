# Phase 2 Ontology and Data Model

## Canonical identifier rules

| Entity | Identifier | Example |
|---|---|---|
| District | `district:<bbs_code>` | `district:3026` |
| Observation | `observation:<backend UUID>` | `observation:...` |
| Content | `content:<backend UUID>` | `content:...` |
| Source | `source:<backend UUID>` | `source:...` |

Display names are never primary identifiers.

## MVP entity schema

```js
{
  id: "district:3026",
  type: "district",
  label: "Dhaka",
  labelBn: "ঢাকা",
  attributes: {},
  verificationStatus: "verified",
  validFrom: null,
  validTo: null,
  sourceIds: []
}
```

Entity types are limited to:

- `district`
- `observation`
- `content`
- `source`

Additional types require registry support and verified backend persistence.

## Relationship schema

```js
{
  id: "edge:district:3026:observation:<uuid>",
  source: "district:3026",
  target: "observation:<uuid>",
  type: "HAS_OBSERVATION",
  directed: true,
  description: "Published district observation",
  verificationStatus: "verified",
  validFrom: "2021-01-01",
  validTo: null,
  sourceIds: ["source:<uuid>"]
}
```

Allowed source/target combinations:

- district → observation
- district → content
- observation → source
- content → source

## Provenance

Observation provenance fields come from:

- `source_id`
- `source_url`
- `period_start`
- `period_end`
- `published_at`
- `citations`
- `status`

Content provenance fields come from:

- citation source metadata
- quotations
- page/sheet/cell coordinates
- `reviewed_at`
- content status
- event date and date precision

## Temporal model

Two independent times are retained:

- **valid time:** `period_start`, `period_end`, or event date
- **transaction/publication time:** `published_at` or `reviewed_at`

An undated observation remains visible but is labeled `period not supplied`.
An approximate event date remains approximate according to `date_precision`.

## Validation

The graph normalizer rejects:

- missing stable node or edge IDs
- unknown district BBS codes
- missing source on content evidence
- unknown relationship type
- invalid source/target combination
- invalid temporal period where end precedes start
- unpublished status in public graph output

## Current data limitation

The public map contract has observations and content, but no general relationship table. Therefore the MVP derives only explicit district and source joins. It does not generate relationships between districts or infer entity similarity.
