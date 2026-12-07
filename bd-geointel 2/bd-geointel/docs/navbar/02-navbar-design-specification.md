# Navbar Design Specification

## Layout

- Header height: approximately 64 px.
- Desktop container: full-width, centered, with a maximum content width of 1800 px.
- Palette: dark slate, emerald/teal accent, indigo secondary.
- Primary navigation is separated from GIS controls.
- Touch targets use at least 40 px; menu actions use 44 px on mobile.

## Desktop

- 1440 px / 1280 px: brand, primary navigation, search, division, layer, compare, account, and mobile trigger only when needed.
- 768 px: brand, search, account, and menu trigger; navigation and filters move into the mobile sheet.
- 390 px / 320 px: compact brand, account, menu trigger, full-width search on the second row, and no horizontal overflow.

## Interaction

- Global search provides a keyboard combobox with English/Bangla district suggestions.
- `/` or `Ctrl/Cmd+K` focuses search outside editable fields.
- Escape closes open menus and suggestions.
- Search selection integrates with the existing selected-district workflow.
- Outside pointer events close popovers.
- Mobile menu manages body scrolling and is full width below the header.

## States

- Active navigation uses emerald border/background and `aria-current="page"`.
- Hover, focus, disabled, and menu-open states are visually distinct.
- Empty search shows an inline status.
- Missing/expired authentication removes account controls and routes to login.
- Notifications, theme, and language controls are excluded until real application dependencies exist.
