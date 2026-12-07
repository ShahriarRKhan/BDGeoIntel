# Authentication security audit

## Executive summary

The application uses Supabase Auth for hosted credentials and FastAPI for
application roles. Two code-level issues were fixed: a tracked Supabase signing
secret was removed and email-only identity linking was removed. Password
recovery was added. This audit does not certify the deployment as production
ready.

## Findings and remediation

| ID | Severity | Finding | Status |
|---|---|---|---|
| AUTH-001 | High | A non-placeholder Supabase JWT signing secret was tracked in an environment example. | Removed from tracked templates, runtime settings, and Compose. API now validates with Supabase Auth. Rotate the project signing key if the exposed value was ever active. |
| AUTH-002 | Medium | Supabase identity provisioning could match a different local account by email and inherit its roles. | Fixed: identities match by UUID; a conflicting email produces HTTP 409. Regression test added. |
| AUTH-003 | Medium | Password recovery was absent. | Implemented through Supabase reset email and authenticated password update. Automated client tests added; actual recovery email/link flow remains to be manually tested. |

## Workflow assessment

- Registration and sign-in: Supabase JS client; user-reported real-email
  verification succeeded. Automated code paths are tested.
- Email confirmation: the live project Auth settings returned email enabled,
  confirmation required, and sign-ups enabled during the setup check.
- Password recovery: code now requests a reset link for the current app origin,
  accepts the Supabase recovery session, checks matching new-password fields,
  and updates the password through Supabase.
- Logout: Supabase signs out the current browser session; the app token copy is
  removed from sessionStorage.
- OAuth: not implemented.

## Authorization, storage, and RLS

Backend role checks are authoritative; React navigation is not the security
boundary. Authenticated profiles and role assignments are stored in the
application database. This integration does not use Supabase application
tables, so RLS policies for app records are not applicable to this code path.
The deployed project's internal RLS and database configuration were not
inspected.

## Configuration and production assessment

The public anon/publishable key is used by the browser and API. No service-role
key is required. The API now requires both `SUPABASE_URL` and
`SUPABASE_ANON_KEY` and validates tokens remotely. The example signing secret
was removed; if it was active, rotate it and revoke sessions.

Live verification covered Auth endpoint reachability and email confirmation
settings only. Redirect allowlists, SMTP limits, password policy, MFA, Auth
rate limits, JWT lifetime, refresh-token reuse behavior, production CORS/TLS,
and security headers are NOT VERIFIED. Production readiness: NOT READY until
these settings and the remaining checklist are verified.

