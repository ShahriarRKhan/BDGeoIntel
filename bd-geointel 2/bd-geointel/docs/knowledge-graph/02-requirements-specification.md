# Phase 1 Requirements Specification

## Personas

- **District explorer:** searches and compares district facts and events.
- **Reviewer:** verifies whether graph relationships have adequate evidence.
- **Data manager:** maintains source-backed district observations and content.
- **Administrator:** uses role controls and audits approved data.

## MVP functional requirements

| ID | Requirement | Acceptance criterion |
|---|---|---|
| KG-FR-01 | District-centered graph | Selecting a district creates a root district node and supported immediate nodes |
| KG-FR-02 | Canonical identifiers | District nodes use BBS code; observation/content/source nodes use stable backend UUIDs |
| KG-FR-03 | Provenance | Selecting an edge or evidence node displays source title, organization, URL, quotation, and status |
| KG-FR-04 | Entity and edge inspection | Node and edge selections show type, label, attributes, dates, verification, and connected entities |
| KG-FR-05 | Category filtering | Entity category filters update the canvas and accessible graph table predictably |
| KG-FR-06 | Graph search | English, Bangla, alias, BBS code, event title, and source title searches normalize consistently |
| KG-FR-07 | Responsive workspace | Desktop uses toolbar, canvas, and inspector; mobile uses a priority canvas and collapsible details |
| KG-FR-08 | Empty and failure states | Offline/API fallback and no matching data have explicit explanations and actions |
| KG-FR-09 | URL state | Selected district, entity, and filters restore on reload and browser navigation |
| KG-FR-10 | Accessible alternative | A structured node and edge list exposes graph information without pointer-only canvas use |

## MVP edge ontology

Only these derived facts are permitted:

- `district --HAS_OBSERVATION--> observation`
- `district --HAS_EVENT_OR_CONTENT--> content`
- `observation/content --SUPPORTED_BY--> source`
- `district --ALIAS_OF--> district` is not an edge; aliases resolve to the canonical BBS node

These edges are produced only from published public map data. No unmodeled person, organization, infrastructure, or external relationship is inferred.

## Verification behavior

- Public observations and content are marked verified by the existing public map endpoint.
- Source verification status is shown separately from publication status.
- Superseded and withdrawn backend records must not be returned by the public endpoint.
- A source being listed does not upgrade an observation to verified status.
- AI-generated content remains distinguishable as content and must not create graph facts unless human reviewed and published.

## MoSCoW

**Must Have**

- independent workspace
- canonical district nodes
- supported observation, content, and source nodes
- evidence/edge inspection
- search and category filtering
- loading, empty, error, and no-result states
- responsive layout
- accessible graph alternative
- core tests

**Should Have**

- temporal period display
- graph and geographic cross-navigation
- shareable selected-district URL state

**Could Have**

- pathfinding
- graph analytics
- layouts
- SVG export

**Won't Have in the MVP**

- collaboration annotations
- graph import
- external knowledge synchronization
- graph database
- fabricated relationship inference

## Non-functional requirements

- Initial graph is neighborhood-centered, not global.
- Maximum 64 district nodes in one context unless the backend exposes a paginated graph.
- Maximum 500 visible nodes initially; exceedance is reported with a narrower filter.
- Search updates are debounced.
- Layout and filtering remain memoized.
- Motion respects `prefers-reduced-motion`.
- Graph controls have visible keyboard focus and text labels.
- External links use HTTPS or the existing http source only as a clearly labeled source URL.
