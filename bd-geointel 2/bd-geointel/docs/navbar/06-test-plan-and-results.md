# Navbar Test Plan and Results

## Automated

- District suggestion helper: English names/aliases and Bangla names.
- Empty and unmatched search states.
- Existing Vitest suite.

## Manual/targeted validation

Test 320, 390, 768, 1024, 1280, and 1440 px widths for horizontal overflow, header wrapping, dropdown positioning, and menu stacking.

Test:

- Overview, District Explorer, District Map, Zilla, Google, and Admin destinations.
- Admin visibility for admin/viewer.
- District search aliases and Bangla characters.
- Division and layer controls.
- `/`, Ctrl/Cmd+K, Arrow keys, Enter, Escape, and Tab.
- Account logout/session clearing.
- Browser back/forward for Zilla Map.

## Current results

- Unit search tests pass.
- Full Vitest suite passes: 22 test files and 134 tests.
- ESLint passes with no errors or warnings.
- Production build succeeds; Vite reports an existing-style chunk-size warning.
- Visual viewport automation was not available in this validation run.
