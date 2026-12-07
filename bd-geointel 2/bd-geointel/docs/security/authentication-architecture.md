# Authentication architecture

## Components and trust boundaries

- The React/Vite browser uses `@supabase/supabase-js` for Supabase email/password
  registration, sign-in, email confirmation callbacks, password recovery, and
  sign-out.
- Supabase Auth is the credential authority. The browser uses only the
  project URL and public anon/publishable key.
- FastAPI verifies Supabase bearer tokens by calling the configured project's
  `/auth/v1/user` endpoint with the public key. It rejects unconfirmed email
  identities before provisioning an application profile.
- FastAPI's own database stores the application's `users`, `roles`, and
  `user_roles` rows. Protected API routes authorize using these server-side
  role assignments. The frontend role check only controls navigation.
- The legacy FastAPI email/password login remains available when the browser
  Supabase settings are absent. It is a separate authentication path.

## Lifecycle

1. Registration sends email, password, and display-name metadata to Supabase.
   The verification redirect is restricted by the project's redirect allowlist.
2. Sign-in is handled by Supabase. The client persists its session and refreshes
   access tokens. The app forwards the access token to FastAPI.
3. FastAPI verifies the token remotely, requires a confirmed email, then
   provisions or finds the local profile by the immutable Supabase user UUID.
   New users receive Viewer unless their verified email is allowlisted as the
   initial Super Admin.
4. The browser listens for Supabase auth events. A recovery event displays the
   password-update form; the password is changed through Supabase Auth.
5. Sign-out clears the app's sessionStorage access-token copy and signs out the
   current browser session.

## Persistence

- Supabase stores the account credential and authentication identity in its
  Auth service.
- The Supabase client stores serialized session data (including access and
  refresh tokens) in browser localStorage under a project-scoped key.
- BD GeoIntel also copies the access token to sessionStorage for API requests.
- The application database stores a user ID, email, display name, and roles.
  Its `password_hash` is for legacy local accounts; Supabase-provisioned users
  get a random unusable value, not their Supabase password.
- This integration does not query Supabase application tables or use Supabase
  RLS for application records. Application authorization is enforced by
  FastAPI.

## Sensitive files

- `src/lib/supabaseClient.js`: browser client setup.
- `src/lib/locationGroupsApi.js`: auth calls and API bearer requests.
- `src/components/PresentationPortal.jsx`: registration, sign-in, and recovery
  forms.
- `src/App.jsx`: auth session lifecycle and route selection.
- `backend/app/core/security.py`: access-token verification and password
  hashing.
- `backend/app/api/dependencies.py`: identity provisioning and role
  authorization dependencies.
- `backend/app/api/v1/auth.py`: account and role-management endpoints.

