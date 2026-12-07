# Authentication test plan

Run automated tests with `npm test` and the backend pytest suite. Never use a
real user's password in automated tests.

| ID | Requirement | Preconditions / steps | Expected result |
|---|---|---|---|
| AUTH-T01 | Supabase registration redirect | Mock Supabase `signUp`; register with a test identity. | Verification redirect uses the current app origin; password is sent only to Supabase. |
| AUTH-T02 | Reset request privacy | Mock `resetPasswordForEmail`; submit an email. | Redirect uses current app origin; UI uses account-neutral success text. |
| AUTH-T03 | Recovery password update | Mock `updateUser`; submit matching passwords. | Supabase Auth updates password; API does not receive it. |
| AUTH-T04 | Recovery mismatch | Enter nonmatching passwords. | Update is not sent; validation error is shown. |
| AUTH-T05 | Invalid Supabase token | Send a token rejected by the Auth user endpoint. | API responds 401. |
| AUTH-T06 | Confirmed-email gate | Return a valid user without a confirmation timestamp. | API responds 401 and does not provision a profile or role. |
| AUTH-T07 | Stable identity binding | Create a local account, then authenticate a different Supabase UUID with the same email. | API responds 409; the local account and its roles are not returned. |
| AUTH-T08 | Initial role assignment | Authenticate a confirmed user whose email is allowlisted. | New profile receives Super Admin; other new identities receive Viewer. |
| AUTH-M01 | Real password recovery email | In Supabase-enabled local app, submit a mailbox controlled by the tester, open link in the same allowed origin, set matching new password, and sign in. | Email arrives, reset link opens recovery form, password changes, and sign-in succeeds. |

Manual cases requiring project access: expired/reused recovery links, reset
email delivery/rate limits, multiple tabs, sign-out propagation, password
policy, and production redirect restrictions.

