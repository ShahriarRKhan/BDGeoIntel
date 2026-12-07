# Existing System Audit

## Navigation and state

- `App.jsx` owns `activeView`, district data, search query, division, selected district, map layer, authentication session, and compare/admin state.
- Navbar receives application callbacks and controlled search/filter/layer values. It does not own application navigation state.
- `activeView` is an in-memory view selector with limited URL synchronization for Zilla/Boundary/Google views.
- The presentation portal has its own navigation items and is outside the Navbar.

## Existing views

The implemented destinations are Overview, District Explorer, District Boundary Map, Zilla Intelligence Map, Google Maps, and role-gated Admin Workspace.

## Search and filtering

- District filtering is owned by `App.jsx`.
- Search is debounced for 150 ms and matches English/Bangla names, aliases, divisions, rivers, agriculture, attractions, and famous-for values.
- Zilla Map already has a separate combobox implementation for Zilla data. It remains map-specific and is not replaced.

## Authentication

- Supabase or the backend API supplies the access token and account.
- Administrative roles are `Super Admin`, `Data Manager`, and `Reviewer`.
- The frontend hides the Admin control for viewers, and `App.jsx` also redirects unauthorized direct admin state.
- Logout uses `logoutLocationUser()`, clears session state, location tracking, and the active account.

## Unsupported areas

- No notification API or event source is identified.
- No application-wide theme/i18n framework is identified.
- Zilla Map has existing language support, but a global language switch would require a shared state and broader translation work.
- No account profile/settings route is identified.

## Key gaps addressed

- Existing Navbar controls were crowded and overflow-prone.
- Mobile controls were incomplete.
- Search had no keyboard suggestions or clear action.
- Navigation had no explicit active state.
- Account/logout identity was absent from the Navbar.
