# Phase 5 Gap and Risk Analysis

| Capability | Existing capability | Gap | Severity | MVP disposition |
|---|---|---|---|---|
| Canonical districts | 64 districts, aliases, BBS codes | Graph identifier contract absent | Medium | Implement `district:<bbs_code>` |
| Published observations | Backend workflow and public endpoint | No general graph relationship model | Medium | Create derived observation edges only |
| Published content/events | Backend workflow and public endpoint | Event and content nodes need normalization | Medium | Add one content/entity type |
| Sources and evidence | Source and citation metadata | Citation assembly differs by static/backend data | Medium | Normalize in the graph transform |
| Graph rendering | No graph component | No graph dependency or canvas | High | Implement lightweight SVG MVP |
| Search/filter | District and map search exists | No graph entity search | Medium | Add graph search and category filters |
| Inspector | District detail panel exists | Edge inspector absent | Medium | Add relationship/detail inspector |
| Temporal data | Event and observation periods exist | Graph timeline absent | Medium | Show dates in inspector; defer timeline |
| Pathfinding/analytics | None | Requires reliable graph edges | Low for MVP | Won't have |
| Import/export | No graph import/export | Unimplemented backend approval workflow | Low for MVP | Won't have |
| Annotations | No graph annotation backend | Permissions and persistence absent | Low for MVP | Won't have |

## High-risk defects

1. **Misleading route name:** `ZillaKnowledgeMap` currently aliases a Leaflet map.
   - Root cause: local symbol mismatch.
   - Mitigation: independent knowledge graph workspace and separate route.

2. **Unsupported relationship inference:** the public API does not expose arbitrary graph relationships.
   - Root cause: existing system stores observations and content, not a relationship registry.
   - Mitigation: derive only explicit district and source joins.

3. **Static and backend source shape differences**
   - Root cause: static records use `name/base_url/tier`; backend records use `title/url/source_tier`.
   - Mitigation: graph transform accepts both source shapes and keeps stable source IDs.

## Deferred dependencies

- Relationship registry and server-side relationship validation
- General entity persistence
- Temporal graph snapshots
- Pathfinding and analytics
- Import/export authorization
- Annotation and audit APIs
