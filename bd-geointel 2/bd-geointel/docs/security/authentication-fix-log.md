# Authentication fix log

## AUTH-001 — Remove tracked Supabase signing secret

- Removed the signing-secret setting from tracked environment examples,
  Compose, and runtime configuration.
- Supabase tokens are validated through the configured Auth `/auth/v1/user`
  endpoint using the public anon key; unconfirmed email identities are rejected.
- If the removed value was ever active in the project, rotate signing keys and
  revoke sessions in the Supabase dashboard.

## AUTH-002 — Bind identity to provider UUID

- Removed fallback lookup that attached a Supabase identity to a local profile
  by email.
- Existing email conflict now returns HTTP 409 and requires an explicit,
  administrator-mediated account-linking process.
- Added a regression test for role inheritance through a matching email.

## AUTH-003 — Password recovery

- Added Supabase reset-email and password-update calls.
- Added a forgot-password screen, recovery callback handling, password
  confirmation validation, and local-session sign-out after update.
- Registration and recovery redirect to the current app origin.
- Added unit coverage for redirects, API errors, password updates, and
  browser-local sign-out behavior.

