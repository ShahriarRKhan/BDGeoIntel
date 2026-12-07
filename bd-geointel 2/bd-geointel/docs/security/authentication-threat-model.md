# Authentication threat model

Scope: Supabase email/password authentication and the FastAPI authorization
bridge. This is a code-level threat model, not a penetration test.

| STRIDE | Scenario | Existing control / status |
|---|---|---|
| Spoofing | A forged or expired Supabase token is used against the API. | FastAPI asks the configured Supabase Auth `/auth/v1/user` endpoint to validate every Supabase token; invalid responses are rejected. Local JWTs use a separate configured signing key. |
| Tampering | A client changes a role or supplies another user's email to inherit an application account. | Roles come from the backend database. Supabase identities are bound by UUID; email-only account inheritance now returns conflict. |
| Repudiation | Authentication and administrative changes cannot be attributed. | Supabase may retain Auth logs; application-wide audit events are not verified or implemented. NOT VERIFIED for deployed retention. |
| Information disclosure | Browser storage or API responses expose passwords/tokens. | Passwords are never stored by the app for Supabase accounts. Supabase session tokens are browser-accessible and remain exposed to same-origin script execution; XSS prevention is essential. No production CSP review was performed. |
| Denial of service | Sign-in or reset email requests are automated. | Supabase rate limits apply, but project thresholds and CAPTCHA settings were not inspected. NOT VERIFIED. |
| Elevation of privilege | An unconfirmed email receives initial Super Admin or another user's roles. | API verification now requires a confirmed email, initial elevation is an explicit email allowlist, and role assignment is server-side. Admin MFA remains a recommended control. |

## Remaining risks

- Browser-stored refresh tokens can be stolen by successful same-origin script
  injection; deploy only with HTTPS and a reviewed CSP/XSS posture.
- Supabase project settings for redirect allowlists, rate limits, CAPTCHA,
  session duration, refresh-token reuse, MFA, and SMTP must be reviewed in the
  dashboard.
- The legacy local-password path has no email-based recovery flow or verified
  rate-limit configuration.
- No Supabase application tables are used by this integration; Supabase RLS
  policy testing is therefore outside the current app data path.

