# Authentication production-readiness checklist

- [x] Supabase public client key only; no service-role key used in the browser.
- [x] FastAPI verifies Supabase identities with the Auth user endpoint.
- [x] Unconfirmed Supabase email identities are rejected before provisioning.
- [x] Application roles are assigned and enforced server-side.
- [x] Supabase identity binding uses the stable provider UUID.
- [x] Environment examples no longer include a Supabase signing secret.
- [x] Password recovery uses Supabase Auth and current-origin redirects.
- [ ] Rotate the exposed project signing secret if it was ever active and revoke
      affected sessions.
- [ ] Verify production HTTPS, exact redirect allowlist, CORS origins, CSP, and
      security headers.
- [ ] Verify Supabase password policy, rate limits, CAPTCHA, SMTP delivery,
      refresh-token policy, and privileged-account MFA.
- [ ] Review production database backups, access controls, and audit logging.
- [ ] Manually test password recovery email delivery and expired/reused links
      against a staging Supabase project.
- [ ] Perform independent cross-user authorization testing on protected API
      resources.

**Decision: NOT READY FOR PRODUCTION** until the unchecked project/deployment
controls are verified and the possible signing-key exposure is resolved.

