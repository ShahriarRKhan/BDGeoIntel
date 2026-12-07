# Render deployment environment

This guide lists the environment variables used by the frontend and backend, and where to configure them in Render. It is based on the checked-in `.env.example` files, the local environment files, Docker Compose, and the application settings. Local `.env` values are intentionally not reproduced here; never copy local credentials into documentation or commit them.

## Render services

Configure these Render services:

1. **API Web Service** — use the repository-root `Dockerfile` (leave Render's Root Directory blank and use `Dockerfile` as the Dockerfile path). The image builds the React UI, serves it at `/`, exposes the API at `/api/v1`, runs migrations, seeds geography, and listens on Render's `PORT`.
2. **Celery Background Worker** — use the same repository-root `Dockerfile` and backend environment group as the API. Set the worker start command to `celery -A app.worker.celery_app worker --beat --schedule /tmp/celerybeat-schedule --loglevel=info`.
3. **PostgreSQL and Redis** — create managed Render resources and use their **internal** connection URLs for the API and worker.

The worker is needed for document extraction and scheduled background jobs. Use a shared R2 bucket for uploaded documents; local container storage is ephemeral and is not shared between the API and worker. The UI and API are served from the same web service and origin; a separate Static Site is not needed for this setup.

## Frontend build variables

Set these on the **API Web Service**. Render makes service environment variables available as Docker build arguments; the root Dockerfile passes `VITE_*` settings to Vite. Vite embeds these values into the browser bundle, so none of them can be treated as server-side secrets.

| Variable | Required? | Value / purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | No | Defaults to `/api/v1` for the combined UI/API service. Keep it `/api/v1` so the browser uses the same Render origin. |
| `VITE_GOOGLE_MAPS_API_KEY` | Yes for the Google Maps view | Google Maps browser key. Restrict it by your deployed site referrer and required Maps APIs. |
| `VITE_GOOGLE_MAPS_MAP_ID` | Yes for production Google Maps | JavaScript Map ID from Google Cloud; the development demo ID is not a production value. |
| `VITE_SUPABASE_URL` | Optional | Set with the public Supabase key below to use Supabase Auth. Leave both blank to use the built-in backend login. |
| `VITE_SUPABASE_ANON_KEY` | Optional | Supabase `anon` or `publishable` key only. Never use a `service_role` or secret key in a `VITE_*` variable. |
| `VITE_TILE_URL` | Optional | Custom basemap tile URL template. If omitted, the app uses its configured default. |
| `VITE_TILE_ATTRIBUTION` | Optional | Attribution for the custom basemap tiles. |

Set or update these variables on the Render web service and trigger a new deploy after changing them; Vite reads them during the Docker image build.

## API and worker variables

Use the application's setting names below on both the **API** and **Worker** services (a Render Environment Group is convenient). Docker Compose has some `GEOINTEL_*` names that it translates into these settings; for Render, use the names in this table.

### Production essentials

| Variable | Required? | Value / purpose |
| --- | --- | --- |
| `ENVIRONMENT` | Yes | Set to `production`. |
| `DATABASE_URL` | Yes | Internal Render PostgreSQL URL. Use the `postgresql+psycopg://` scheme because this project installs Psycopg 3. URL-encode special characters in the username or password. |
| `REDIS_URL` | Yes | Internal Render Redis URL. Used by Celery and realtime location-group features. |
| `JWT_SECRET` | Yes | A unique, random secret of at least 32 characters. Do not reuse the development value. |
| `CORS_ORIGINS` | Only for a separate frontend origin | JSON array of exact frontend origins, with no path or trailing slash. The combined UI/API service uses one origin and does not require cross-origin access. |
| `ADMIN_TEST_MODE` | Yes | Set to `false`; the temporary admin test endpoint must not be enabled in production. |
| `INITIAL_SUPER_ADMIN_EMAILS` | Strongly recommended | Comma-separated exact email address(es) to receive the initial Super Admin role. Set before those accounts first sign in. |
| `STORAGE_BACKEND` | Yes | Set to `r2` for durable uploads shared by the API and worker. Configure all R2 variables below. |

Generate a new JWT secret locally (do not put it in this Markdown file):

```sh
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

### Required when using R2 storage

| Variable | Required? | Value / purpose |
| --- | --- | --- |
| `R2_ENDPOINT_URL` | Yes when `STORAGE_BACKEND=r2` | Your Cloudflare R2 S3 API endpoint, such as `https://<account-id>.r2.cloudflarestorage.com` (do not append the bucket name). |
| `R2_BUCKET` | Yes when `STORAGE_BACKEND=r2` | Name of the private R2 bucket. |
| `R2_REGION` | Yes when `STORAGE_BACKEND=r2` | Usually `auto`. |
| `R2_ACCESS_KEY_ID` | Yes when `STORAGE_BACKEND=r2` | R2 S3 access key ID. Store as a Render secret. |
| `R2_SECRET_ACCESS_KEY` | Yes when `STORAGE_BACKEND=r2` | R2 S3 secret access key. Store as a Render secret. |

### Optional integrations and settings

| Variable(s) | When to set them |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Set both on the API and worker if using Supabase Auth. They must match the frontend Supabase project and public key. The key is public, but never use a service-role or signing secret. |
| `MAX_UPLOAD_FILE_BYTES` | Maximum accepted upload size in bytes. Default is `26214400` (25 MiB); increase only if the service and storage limits support it. |
| `OCR_ENABLED`, `OCR_LANGUAGES`, `DOCLING_ENABLED` | Control OCR and document parsing. Defaults are `false`, `ben+eng`, and `true`, respectively. |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | Configure the optional OpenAI-compatible provider for AI-assisted district drafts. Keep `AI_API_KEY` on the server only. |
| `ILOVEPDF_PUBLIC_KEY`, `ILOVEPDF_SECRET_KEY` | Configure optional iLovePDF processing. Keep the secret key server-side. |
| `ILOVEPDF_OCR_ENABLED`, `ILOVEPDF_AI_ENABLED`, `ILOVEPDF_MONTHLY_CREDIT_LIMIT` | Enable/limit iLovePDF OCR or AI processing. Both feature flags default to `false`; enabling either requires `ILOVEPDF_SECRET_KEY`. |
| `STORAGE_ROOT` | Optional path for local storage only. It is not a durable/shared production-storage substitute on Render. |
| `APP_NAME`, `ACCESS_TOKEN_MINUTES` | Optional backend settings; defaults are `BD GeoIntel API` and `30`. |
| `GEOINTEL_GEOGRAPHY_SEED_PATH` | Path to the district-boundary GeoJSON used when seeding the database. The file must exist in the running API container at that path. |

For variables not otherwise specified, the backend defaults are in `backend/app/core/config.py`. Leave optional integration credentials unset when the integration is not being used.

## Compose names versus Render names

Do not copy the Compose-only prefix blindly into Render. The backend reads these setting names directly:

| Docker Compose variable | Render/backend variable |
| --- | --- |
| `GEOINTEL_ENVIRONMENT` | `ENVIRONMENT` |
| `GEOINTEL_JWT_SECRET` | `JWT_SECRET` |
| `GEOINTEL_ADMIN_TEST_MODE` | `ADMIN_TEST_MODE` |
| `GEOINTEL_INITIAL_SUPER_ADMIN_EMAILS` | `INITIAL_SUPER_ADMIN_EMAILS` |
| `GEOINTEL_STORAGE_BACKEND` | `STORAGE_BACKEND` |
| `GEOINTEL_MAX_UPLOAD_FILE_BYTES` | `MAX_UPLOAD_FILE_BYTES` |
| `GEOINTEL_OCR_ENABLED`, `GEOINTEL_OCR_LANGUAGES`, `GEOINTEL_DOCLING_ENABLED` | `OCR_ENABLED`, `OCR_LANGUAGES`, `DOCLING_ENABLED` |
| `GEOINTEL_AI_BASE_URL`, `GEOINTEL_AI_API_KEY`, `GEOINTEL_AI_MODEL` | `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` |
| `GEOINTEL_ILOVEPDF_OCR_ENABLED`, `GEOINTEL_ILOVEPDF_AI_ENABLED`, `GEOINTEL_ILOVEPDF_MONTHLY_CREDIT_LIMIT` | `ILOVEPDF_OCR_ENABLED`, `ILOVEPDF_AI_ENABLED`, `ILOVEPDF_MONTHLY_CREDIT_LIMIT` |
| `GEOINTEL_R2_ENDPOINT_URL`, `GEOINTEL_R2_BUCKET`, `GEOINTEL_R2_REGION`, `GEOINTEL_R2_ACCESS_KEY_ID`, `GEOINTEL_R2_SECRET_ACCESS_KEY` | `R2_ENDPOINT_URL`, `R2_BUCKET`, `R2_REGION`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` |

`GEOINTEL_DB_PASSWORD` and the Compose `POSTGRES_*` values are for the local Compose database. With Render-managed PostgreSQL, use its connection URL as `DATABASE_URL` instead.

## Deployment checks before first launch

- The migrations create the PostGIS extension and use spatial types. Confirm the selected PostgreSQL service supports PostGIS.
- For the API Docker service, keep Render's Root Directory blank so the repository-root Docker build context can access the frontend, backend, and geography seed. Use `Dockerfile` as the Dockerfile path. The root Dockerfile builds and serves the UI, includes the seed, runs migrations and seeding, and uses Render's `PORT`.
- For the Celery worker, use the same root Dockerfile but set the worker start command shown above; do not run the API's default command for the worker service.
- If using Supabase Auth, configure the Supabase Site URL and redirect allow-list for the deployed frontend origin. Keep the API's `CORS_ORIGINS` in sync.
- Keep secrets in Render's environment settings, not in this file, a frontend `VITE_*` variable, or a committed `.env`. Rotate any credential that has been exposed.
