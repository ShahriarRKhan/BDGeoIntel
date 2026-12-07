# Phase 3 UX/UI Design Specification

## Workspace layout

### Desktop

- top toolbar: back, workspace title, district search, category filter, layout/reset, and help
- left panel: district list and category filter
- central SVG canvas
- right inspector: selected node or edge, attributes, evidence, and source links
- bottom accessible table for nodes and edges

### Mobile

- graph canvas remains primary
- bottom sheet holds district search and filters
- inspector is an expandable bottom panel
- structured list remains available without opening the graph

## Visual semantics

| Entity | Shape | Color |
|---|---:|---|
| District | circle | emerald |
| Observation | rounded square | sky |
| Content/event | diamond | violet |
| Source | document | amber |

Status uses text and border styling in addition to color:

- `Verified` with check mark
- `Review` with clock icon
- `Source` with document icon
- `Conflict` with warning icon

## Key interactions

- click or Enter selects a node
- edge selection opens relationship details
- search centers and selects the first matching node
- reset fit returns to the district root
- clear filters restores the district root neighborhood
- Escape closes/deselects the inspector

## Required states

- loading
- no backend data with bundled fallback
- no observations/content for the selected district
- no search results
- no filter matches
- selected node
- selected edge
- source unavailable
- stale fallback

## Accessibility

- visible focus ring on all interactive controls
- minimum 44 px touch targets
- text labels and shape differences
- keyboard-operable district search and graph table
- node descriptions through the accessible table
- reduced-motion behavior
