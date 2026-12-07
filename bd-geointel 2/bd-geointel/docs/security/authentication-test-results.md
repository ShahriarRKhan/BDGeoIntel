# Authentication test results

Last recorded run: 2026-11-30.

| Test group | Result | Evidence |
|---|---|---|
| Frontend unit suite | PASS | `npm test`: 21 files, 131 tests passed. |
| Frontend lint | PASS | `npm run lint` exited successfully. |
| Frontend production build | PASS | `npm run build` completed. Vite emitted the existing large-chunk advisory. |
| Backend test suite | PASS | `pytest backend/tests -q`: 96 passed. |
| Supabase identity regressions | PASS | Included in backend suite: confirmed email required; email-only account inheritance rejected. |
| Local API after rebuild | PASS | `/api/v1/health` returned HTTP 200; API settings confirmed both Supabase URL and public key are loaded. |
| Real email confirmation | PASS (user-reported) | User reported receiving the Supabase message, confirming it, and returning to the app. Not independently repeated after the changes in this audit. |
| Password reset delivery and completion | NOT VERIFIED | Automated SDK-call tests pass; no reset email was sent during this code change. |
| Supabase Dashboard / production configuration | PARTIAL | Auth endpoint was reachable; email provider, confirmation requirement, and sign-ups were enabled. Other settings remain unverified. |
| Supabase RLS | NOT APPLICABLE / NOT VERIFIED | App records use FastAPI's database; live Supabase internal database policies were not inspected. |

