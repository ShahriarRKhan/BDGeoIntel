FROM python:3.14-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOME=/home/app \
    GEOINTEL_GEOGRAPHY_SEED_PATH=/app/data/bangladeshDistrictBoundaries.json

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

USER app

CMD ["sh", "-c", "alembic upgrade head && python -m app.seed_geography && exec uvicorn app.main:app --host 0.0.0.0 --port \"${PORT:-8000}\""]
