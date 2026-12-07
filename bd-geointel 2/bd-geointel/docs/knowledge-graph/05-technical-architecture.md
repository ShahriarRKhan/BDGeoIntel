# Phase 4 Technical Architecture

## Recommended MVP architecture

The knowledge graph will be an independent React feature:

```text
src/features/knowledge-graph/
  KnowledgeGraphWorkspace.jsx
  graphTransform.js
  graphTransform.test.js
  knowledge-graph.css
```

The workspace owns:

- selected district
- selected node or edge
- active entity filters
- search state
- URL state
- loading/error state

The graph normalizer owns:

- district canonicalization
- observation/content/source node creation
- allowed edge creation
- public status filtering
- graph validation
- search and category selectors

## Rendering strategy

The MVP uses React with an accessible SVG canvas and a deterministic radial layout. It avoids adding a graph dependency until the repository has a graph-specific backend contract and a measured need for force simulation.

This is suitable for the district-centered MVP, remains lightweight, and works with the existing 64-district catalog.

## Data flow

```text
loadZillaData()
  -> zillas / aliases / fallback values / events
  -> /intelligence/map-data
  -> graphTransform
  -> validated nodes and edges
  -> workspace filters/search
  -> SVG canvas and accessible table
```

The existing `loadZillaData()` is not modified. Its public backend merge already provides published observations and content.

## Route integration

Add a separate `knowledge-graph` active view in `src/App.jsx`.

Keep:

- `district-map` as the Leaflet district map
- `zilla-map` as the existing DistrictMap feature
- `ZillaKnowledgeMap` as the existing local symbol name

Do not repurpose the existing geographic component.

## Future API boundary

Do not claim a graph endpoint until implemented. Future graph data should be exposed through a service interface:

```text
GET /intelligence/graph
GET /intelligence/graph/entities/{entityId}
GET /intelligence/graph/relationships
```

The MVP must not depend on these proposed paths.

## Security boundaries

- public graph data comes only from the existing public map endpoint or bundled static data
- private annotations and administrative data are never included
- source URLs are rendered as links with `noreferrer`
- React escapes untrusted text
- graph limits protect against oversized client rendering
