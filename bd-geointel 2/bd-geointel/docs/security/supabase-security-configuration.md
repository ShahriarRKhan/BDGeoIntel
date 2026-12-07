# Supabase security configuration

## Verified during local setup

On 2026-11-30, the configured project's public Auth settings endpoint returned
HTTP 200 and reported email sign-up enabled, email confirmation required, and
new sign-ups enabled. The user later reported receiving and confirming the
registration email.

## Required settings

1. In **Authentication → Providers → Email**, keep email/password enabled and
   email confirmation required.
2. In **Authentication → URL Configuration**, set the local Site URL and allow
   only the required local origins (`http://localhost:3000/**` and
   `http://127.0.0.1:3000/**`). For production, allow only the app's exact HTTPS
   origin and callback routes.
3. In **Project Settings → API**, use only the public anon/publishable key in
   `VITE_SUPABASE_ANON_KEY`. Never use the service-role/secret key in a browser.
4. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, and
   `SUPABASE_ANON_KEY` in ignored local environment files. No Supabase JWT
   signing secret is needed by this API.
5. Inspect SMTP delivery limits and configure a trusted custom SMTP provider
   before production mail volume. Confirm rate limits, CAPTCHA, password
   strength, session expiration, refresh-token reuse handling, and MFA settings
   in the dashboard; these were not verified.
6. If the former tracked signing-secret value was active, rotate project
   signing keys and revoke existing sessions.

