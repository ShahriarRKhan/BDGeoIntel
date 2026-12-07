# Navbar Architecture

## Responsibilities

- `Navbar`: coordination of controlled application utilities and responsive presentation.
- `BrandSection`: existing in-component brand button.
- `PrimaryNavigation`: existing in-component navigation row/sheet.
- `GlobalDistrictSearch`: existing in-component controlled combobox.
- `DivisionSelector`: existing native select.
- `MapLayerSelector`: existing native/mobile select and desktop popover.
- `UserAccountMenu`: existing in-component account popover.
- `MobileNavigation`: existing in-component responsive sheet.

A new component file is not justified for these tightly related controls.

## Controlled props

- `searchQuery` / `setSearchQuery`: owned by `App.jsx`.
- `selectedDivision` / `setSelectedDivision`: owned by `App.jsx`.
- `activeLayer` / `setActiveLayer`: owned by `App.jsx`.
- `currentView`: passed for active-state rendering.
- `districts` and `onSelectDistrict`: reused with `App.jsx` filtering/profile state.
- `user` / `onLogout`: passed from the existing authenticated session.
- Navigation callbacks: supplied by `App.jsx` to avoid duplicate routing.

## Event cleanup

Navbar registers document pointer/key listeners once and removes them on unmount. Mobile menu body overflow is restored when closed or unmounted.
