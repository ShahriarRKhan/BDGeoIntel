# Gap Analysis and Implementation Plan

| Gap | Existing behavior | Root cause | Solution | Priority | Validation |
|---|---|---|---|---|---|
| Excessive desktop crowding | One header contained every control | Flat control hierarchy | Separate navigation, search/filter utilities, GIS controls, account menu | P0 | Desktop overflow review |
| Mobile controls hidden | Search existed, navigation actions were not complete | Desktop-only layout assumptions | Add full-width search and mobile navigation sheet | P0 | 320/390/768 viewport checks |
| Search lacked suggestions | Text input only filters map | No Navbar result UI | Reuse App district data and controlled selection callback | P0 | Bangla/English unit tests |
| No active navigation state | Views were independent buttons | No `currentView` passed | Pass current view and apply `aria-current` | P1 | Navigation interaction tests |
| Account absent | Authentication only existed elsewhere | Navbar API omitted user/logout | Pass session user and existing secure logout callback | P0 | Viewer/admin/manual auth tests |
| Layer menu mobile | Desktop popover only | No compact alternative | Add native mobile layer selector | P1 | 320px menu test |
| Notifications | No source | Backend absent | No fake UI; document dependency | P3 | Confirm no event/API exists |
| Theme | Mixed dark-only UI | No app-wide theme state | No isolated toggle; staged dependency | P3 | Architecture review |
| Language | Zilla Map has local language | No shared i18n framework | Do not add competing selector | P2 | Existing Zilla Map behavior |

## Implementation sequence

1. Controlled search/filter/layer preservation.
2. Responsive two-row desktop/mobile header.
3. Search suggestions and clear action.
4. Active destinations and account/logout menu.
5. Mobile navigation and body scroll behavior.
6. Unit test for search matching.
7. Lint, tests, build, and diff review.
