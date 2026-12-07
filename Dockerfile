FROM node:22-alpine AS frontend

WORKDIR /frontend

COPY ["bd-geointel 2/bd-geointel/package.json", "./package.json"]
COPY ["bd-geointel 2/bd-geointel/package-lock.json", "./package-lock.json"]
RUN npm ci

COPY ["bd-geointel 2/bd-geointel/index.html", "./index.html"]
COPY ["bd-geointel 2/bd-geointel/vite.config.js", "./vite.config.js"]
COPY ["bd-geointel 2/bd-geointel/postcss.config.js", "./postcss.config.js"]
COPY ["bd-geointel 2/bd-geointel/tailwind.config.js", "./tailwind.config.js"]
COPY ["bd-geointel 2/bd-geointel/src", "./src"]
COPY ["bd-geointel 2/bd-geointel/public", "./public"]
COPY ["bd-geointel 2/bd-geointel/data", "./data"]

ARG VITE_API_BASE_URL=/api/v1
ARG VITE_GOOGLE_MAPS_API_KEY=
ARG VITE_GOOGLE_MAPS_MAP_ID=
ARG VITE_SUPABASE_URL=
ARG VITE_SUPABASE_ANON_KEY=
ARG VITE_TILE_URL=
ARG VITE_TILE_ATTRIBUTION=
RUN npm run build

FROM python:3.14-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOME=/home/app \
    GEOINTEL_GEOGRAPHY_SEED_PATH=/app/data/bangladeshDistrictBoundaries.json \
    FRONTEND_DIST_DIR=/app/frontend

RUN apt-get update \
    && apt-get install -y --no-install-recommends poppler-utils tesseract-ocr tesseract-ocr-ben \
    && rm -rf /var/lib/apt/lists/* \
    && addgroup --system app && adduser --system --home /home/app --ingroup app app \
    && mkdir -p /app/storage /app/data /home/app/.cache/docling \
    && chown -R app:app /app/storage /app/data /home/app

COPY --chown=app:app ["bd-geointel 2/bd-geointel/backend/requirements.txt", "./"]
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=app:app ["bd-geointel 2/bd-geointel/backend/app", "./app"]
COPY --chown=app:app ["bd-geointel 2/bd-geointel/backend/alembic.ini", "./alembic.ini"]
COPY --chown=app:app ["bd-geointel 2/bd-geointel/backend/alembic", "./alembic"]
COPY --chown=app:app ["bd-geointel 2/bd-geointel/src/data/bangladeshDistrictBoundaries.json", "./data/bangladeshDistrictBoundaries.json"]
COPY --from=frontend --chown=app:app /frontend/dist ./frontend

USER app

CMD ["sh", "-c", "alembic upgrade head && python -m app.seed_geography && exec uvicorn app.main:app --host 0.0.0.0 --port \"${PORT:-8000}\""]
