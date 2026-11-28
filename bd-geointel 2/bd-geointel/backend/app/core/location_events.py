import json
import logging
from uuid import UUID

from redis import Redis
from redis.exceptions import RedisError

from app.core.config import get_settings
from app.schemas.location import GroupRead

logger = logging.getLogger(__name__)
settings = get_settings()
redis_client = Redis.from_url(
    settings.redis_url,
    decode_responses=True,
    socket_connect_timeout=1,
    socket_timeout=1,
)


def group_channel(group_id: UUID) -> str:
    return f"location-group:{group_id}"


def publish_group_update(group: GroupRead) -> None:
    payload = {
        "type": "snapshot",
        "revision": group.revision,
        "group": group.model_dump(mode="json"),
    }
    try:
        redis_client.publish(group_channel(group.id), json.dumps(payload))
    except RedisError:
        logger.warning(
            "Location group update could not be published; clients will reconcile by polling."
        )


def publish_group_ended(group_id: UUID, revision: int, member_ids: list[str]) -> None:
    try:
        redis_client.publish(
            group_channel(group_id),
            json.dumps({
                "type": "ended",
                "revision": revision,
                "member_ids": member_ids,
            }),
        )
    except RedisError:
        logger.warning(
            "Location group end event could not be published; clients will reconcile by polling."
        )
