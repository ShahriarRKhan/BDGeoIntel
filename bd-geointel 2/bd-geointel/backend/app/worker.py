from celery import Celery

from app.core.config import get_settings


settings = get_settings()
celery_app = Celery(
    "bd_geointel",
    broker=settings.redis_url,
    backend=settings.redis_url,
    include=["app.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="Asia/Dhaka",
    enable_utc=True,
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,
    beat_schedule={
        "purge-expired-location-groups": {
            "task": "app.tasks.purge_expired_location_groups",
            "schedule": 60.0,
        },
        "check-source-freshness": {
            "task": "app.tasks.check_source_freshness",
            "schedule": 7 * 24 * 60 * 60.0,
        },
    },
)
