# Requirements Traceability

| ID | Requirement | Priority | Status | Acceptance evidence |
|---|---|---|---|---|
| FR-01 | Clickable responsive branding | P0 | Implemented | Brand button returns to Overview |
| FR-02 | Unique primary destinations and active state | P0 | Implemented | Navbar maps existing App views and marks current view |
| FR-03 | English/Bangla search suggestions, keyboard, clear, empty state | P0 | Implemented | Controlled suggestions use current district data; tests cover English aliases and Bangla |
| FR-04 | Eight divisions plus All Divisions | P0 | Preserved | Desktop/mobile native selectors share App state |
| FR-05 | Existing map layers, outside/Escape behavior | P0 | Preserved/Improved | Layer state remains App-owned; desktop menu/mobile select |
| FR-06 | Breadcrumbs | P2 | Not needed | Standalone map views avoid fake nested hierarchy |
| FR-07 | Notification center | P3 | Documented dependency | No notification API/event source exists |
| FR-08 | Theme management | P3 | Documented dependency | App-wide Leaflet/panel migration is not present |
| FR-09 | Language selection | P2 | Partial existing | Zilla Map has local language support; no shared i18n framework |
| FR-10 | Account menu and logout | P0 | Implemented | Session user and secure logout callback |
| FR-11 | Search/escape keyboard behavior | P1 | Implemented | `/`, Ctrl/Cmd+K, Arrow, Enter, Escape |
| FR-12 | Mobile navigation | P0 | Implemented | Collapsible sheet includes navigation, search, division, layer, compare, admin |

## Non-functional requirements

- WCAG 2.2 AA target: semantic buttons/nav, native selects, visible focus classes, combobox/listbox roles, 44 px mobile actions.
- Security: Admin controls are rendered only from the existing `sessionUser.role === 'admin'`; server permissions remain authoritative.
- Performance: 150 ms existing App search debounce; Navbar uses memoized client-side suggestions and no new dependency.
- Reliability: Navbar handles missing districts and missing callbacks; logout and auth state come from existing app flows.
