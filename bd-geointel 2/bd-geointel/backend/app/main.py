import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.v1.auth import router as auth_router
from app.api.v1.health import router as health_router
from app.api.v1.location_groups import router as location_groups_router
from app.api.v1.intelligence import router as intelligence_router
from app.api.v1.uploads import router as uploads_router
from app.core.config import get_settings


settings = get_settings()


app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api/v1")
app.include_router(location_groups_router, prefix="/api/v1")
app.include_router(uploads_router, prefix="/api/v1")
app.include_router(intelligence_router, prefix="/api/v1")

frontend_dist = Path(
    os.environ.get(
        "FRONTEND_DIST_DIR",
        str(Path(__file__).resolve().parents[2] / "dist"),
    )
)
if frontend_dist.is_dir():
    app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")
