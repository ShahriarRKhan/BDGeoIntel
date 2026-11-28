import asyncio
import hashlib
import json
import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect, status
from redis.asyncio import Redis as AsyncRedis
from redis.exceptions import RedisError
from sqlalchemy import select
from sqlalchemy.orm import joinedload, selectinload

from app.api.dependencies import CurrentUser, DbSession
from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.location_events import group_channel, publish_group_ended, publish_group_update
from app.core.security import decode_access_token
from app.models.location import LocationGroup, LocationMembership
from app.models.user import User, utc_now
from app.schemas.location import (
    GroupCreate,
    GroupCreated,
    GroupJoin,
    GroupRead,
    LocationUpdate,
    MemberRead,
    SharingUpdate,
)

router = APIRouter(prefix="/location-groups", tags=["location sharing"])
MAX_GROUP_MEMBERS = 5
GROUP_LIFETIME = timedelta(hours=2)
INVITATION_LIFETIME = timedelta(minutes=30)
LOCATION_STALE_AFTER = timedelta(seconds=30)


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def _active_group(
    db: DbSession,
    group_id: UUID,
    *,
    lock: bool = False,
) -> LocationGroup:
    query = select(LocationGroup).where(LocationGroup.id == group_id)
    if lock:
        query = query.with_for_update()
    group = db.scalar(
        query.options(selectinload(LocationGroup.memberships).joinedload(LocationMembership.user))
    )
    if group is None or _utc(group.expires_at) <= utc_now():
        raise HTTPException(status_code=404, detail="Location group is unavailable.")
    return group


def _member(group: LocationGroup, user: User) -> LocationMembership:
    for member in group.memberships:
        if member.user_id == user.id:
            return member
    raise HTTPException(status_code=404, detail="Location group is unavailable.")


def _group_read(group: LocationGroup) -> GroupRead:
    now = utc_now()
    members = []
    for member in group.memberships:
        updated_at = member.location_updated_at
        location_status = "waiting"
        if member.sharing and updated_at is not None:
            location_status = (
                "stale"
                if now - _utc(updated_at) > LOCATION_STALE_AFTER
                else "live"
            )
        members.append(MemberRead(
            user_id=member.user_id,
            display_name=member.user.display_name,
            sharing=member.sharing,
            location_status=location_status,
            latitude=member.latitude if member.sharing else None,
            longitude=member.longitude if member.sharing else None,
            accuracy=member.accuracy if member.sharing else None,
            location_updated_at=updated_at if member.sharing else None,
        ))
    return GroupRead(
        id=group.id,
        revision=group.revision,
        name=group.name,
        creator_id=group.creator_id,
        created_at=group.created_at,
        expires_at=group.expires_at,
        invitation_expires_at=group.invitation_expires_at,
        invitation_revoked=group.invitation_revoked,
        members=members,
    )


@router.post("", response_model=GroupCreated, status_code=status.HTTP_201_CREATED)
def create_group(payload: GroupCreate, db: DbSession, user: CurrentUser) -> GroupCreated:
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Group name cannot be blank.")
    now = utc_now()
    invitation_code = secrets.token_urlsafe(32)
    group = LocationGroup(
        name=name,
        creator_id=user.id,
        revision=1,
        created_at=now,
        expires_at=now + GROUP_LIFETIME,
        invitation_digest=hashlib.sha256(invitation_code.encode()).hexdigest(),
        invitation_expires_at=now + INVITATION_LIFETIME,
        memberships=[LocationMembership(user=user, joined_at=now)],
    )
    db.add(group)
    db.commit()
    db.refresh(group)
    response = GroupCreated(
        **_group_read(group).model_dump(),
        invitation_code=invitation_code,
    )
    publish_group_update(response)
    return response


@router.post("/join", response_model=GroupRead)
def join_group(payload: GroupJoin, db: DbSession, user: CurrentUser) -> GroupRead:
    digest = hashlib.sha256(payload.invitation_code.encode()).hexdigest()
    group = db.scalar(
        select(LocationGroup)
        .where(LocationGroup.invitation_digest == digest)
        .with_for_update()
        .options(selectinload(LocationGroup.memberships).joinedload(LocationMembership.user))
    )
    now = utc_now()
    if group is None or _utc(group.expires_at) <= now:
        raise HTTPException(status_code=404, detail="Invitation is invalid or expired.")
    if group.invitation_revoked:
        raise HTTPException(status_code=410, detail="This invitation has been revoked.")
    if _utc(group.invitation_expires_at) <= now:
        raise HTTPException(status_code=410, detail="This invitation has expired.")

    existing = next((item for item in group.memberships if item.user_id == user.id), None)
    if existing is None:
        if len(group.memberships) >= MAX_GROUP_MEMBERS:
            raise HTTPException(status_code=409, detail="This group is full.")
        group.memberships.append(LocationMembership(user=user, joined_at=now))
        group.revision += 1
    db.commit()
    db.refresh(group)
    response = _group_read(group)
    if existing is None:
        publish_group_update(response)
    return response


@router.get("/{group_id}", response_model=GroupRead)
def read_group(group_id: UUID, db: DbSession, user: CurrentUser) -> GroupRead:
    group = _active_group(db, group_id)
    _member(group, user)
    return _group_read(group)


@router.post("/{group_id}/invitation", response_model=GroupCreated)
def create_invitation(
    group_id: UUID,
    db: DbSession,
    user: CurrentUser,
) -> GroupCreated:
    group = _active_group(db, group_id, lock=True)
    _member(group, user)
    if group.creator_id != user.id:
        raise HTTPException(
            status_code=403,
            detail="Only the group creator can create invitations.",
        )

    invitation_code = secrets.token_urlsafe(32)
    group.invitation_digest = hashlib.sha256(invitation_code.encode()).hexdigest()
    group.invitation_expires_at = utc_now() + INVITATION_LIFETIME
    group.invitation_revoked = False
    group.revision += 1
    db.commit()
    db.refresh(group)
    response = GroupCreated(
        **_group_read(group).model_dump(),
        invitation_code=invitation_code,
    )
    publish_group_update(response)
    return response


@router.put("/{group_id}/sharing", response_model=GroupRead)
def set_sharing(
    group_id: UUID,
    payload: SharingUpdate,
    db: DbSession,
    user: CurrentUser,
) -> GroupRead:
    group = _active_group(db, group_id, lock=True)
    member = _member(group, user)
    changed = member.sharing != payload.enabled or (
        not payload.enabled and member.location_updated_at is not None
    )
    member.sharing = payload.enabled
    if not payload.enabled:
        member.latitude = None
        member.longitude = None
        member.accuracy = None
        member.location_updated_at = None
    if changed:
        group.revision += 1
    db.commit()
    db.refresh(group)
    response = _group_read(group)
    if changed:
        publish_group_update(response)
    return response


@router.put("/{group_id}/location", response_model=GroupRead)
def update_location(
    group_id: UUID,
    payload: LocationUpdate,
    db: DbSession,
    user: CurrentUser,
) -> GroupRead:
    group = _active_group(db, group_id, lock=True)
    member = _member(group, user)
    if not member.sharing:
        raise HTTPException(status_code=409, detail="Enable location sharing before publishing.")
    member.latitude = payload.latitude
    member.longitude = payload.longitude
    member.accuracy = payload.accuracy
    member.location_updated_at = utc_now()
    group.revision += 1
    db.commit()
    db.refresh(group)
    response = _group_read(group)
    publish_group_update(response)
    return response


@router.delete("/{group_id}/invitation", response_model=GroupRead)
def revoke_invitation(group_id: UUID, db: DbSession, user: CurrentUser) -> GroupRead:
    group = _active_group(db, group_id, lock=True)
    _member(group, user)
    if group.creator_id != user.id:
        raise HTTPException(status_code=403, detail="Only the group creator can revoke invitations.")
    group.invitation_revoked = True
    group.revision += 1
    db.commit()
    db.refresh(group)
    response = _group_read(group)
    publish_group_update(response)
    return response


@router.delete("/{group_id}/membership", status_code=status.HTTP_204_NO_CONTENT)
def leave_group(group_id: UUID, db: DbSession, user: CurrentUser) -> None:
    group = _active_group(db, group_id, lock=True)
    member = _member(group, user)
    group_id = group.id
    is_creator = group.creator_id == user.id
    if is_creator:
        revision = group.revision + 1
        member_ids = [str(item.user_id) for item in group.memberships]
        db.delete(group)
    else:
        group.revision += 1
        db.delete(member)
    db.commit()
    if is_creator:
        publish_group_ended(group_id, revision, member_ids)
        return
    updated_group = db.scalar(
        select(LocationGroup)
        .where(LocationGroup.id == group_id)
        .options(selectinload(LocationGroup.memberships).joinedload(LocationMembership.user))
    )
    if updated_group is not None:
        publish_group_update(_group_read(updated_group))


@router.delete("/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
def end_group(group_id: UUID, db: DbSession, user: CurrentUser) -> None:
    group = _active_group(db, group_id, lock=True)
    _member(group, user)
    if group.creator_id != user.id:
        raise HTTPException(status_code=403, detail="Only the group creator can end the group.")
    revision = group.revision + 1
    member_ids = [str(member.user_id) for member in group.memberships]
    db.delete(group)
    db.commit()
    publish_group_ended(group_id, revision, member_ids)


def _authorized_group_snapshot(group_id: UUID, user_id: UUID) -> GroupRead | None:
    with SessionLocal() as db:
        group = db.scalar(
            select(LocationGroup)
            .where(LocationGroup.id == group_id)
            .options(selectinload(LocationGroup.memberships).joinedload(LocationMembership.user))
        )
        if group is None or _utc(group.expires_at) <= utc_now():
            return None
        if not any(member.user_id == user_id for member in group.memberships):
            return None
        return _group_read(group)


@router.websocket("/{group_id}/ws")
async def location_group_websocket(websocket: WebSocket, group_id: UUID) -> None:
    await websocket.accept()
    redis_connection: AsyncRedis | None = None
    pubsub = None
    receive_task = None
    message_task = None
    try:
        try:
            authentication = await asyncio.wait_for(websocket.receive_json(), timeout=10)
            if not isinstance(authentication, dict) or authentication.get("type") != "authenticate":
                raise ValueError("Missing WebSocket authentication.")
            token = authentication.get("token")
            if not isinstance(token, str):
                raise ValueError("Missing WebSocket authentication.")
            user_id = decode_access_token(token)
        except (asyncio.TimeoutError, ValueError):
            await websocket.close(code=4401)
            return

        if _authorized_group_snapshot(group_id, user_id) is None:
            await websocket.close(code=4404)
            return

        settings = get_settings()
        redis_connection = AsyncRedis.from_url(
            settings.redis_url,
            decode_responses=True,
            socket_connect_timeout=1,
            socket_timeout=2,
        )
        pubsub = redis_connection.pubsub()
        await pubsub.subscribe(group_channel(group_id))

        snapshot = _authorized_group_snapshot(group_id, user_id)
        if snapshot is None:
            await websocket.close(code=4404)
            return
        last_revision = snapshot.revision
        await websocket.send_json({
            "type": "snapshot",
            "revision": snapshot.revision,
            "group": snapshot.model_dump(mode="json"),
        })

        loop = asyncio.get_running_loop()
        last_heartbeat = loop.time()
        receive_task = asyncio.create_task(websocket.receive_text())
        while True:
            message_task = asyncio.create_task(
                pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
            )
            done, _ = await asyncio.wait(
                {receive_task, message_task},
                timeout=1.2,
                return_when=asyncio.FIRST_COMPLETED,
            )

            if receive_task in done:
                client_message = receive_task.result()
                if client_message == "ping":
                    await websocket.send_json({"type": "pong"})
                receive_task = asyncio.create_task(websocket.receive_text())

            if message_task in done:
                redis_message = message_task.result()
                if redis_message and redis_message.get("type") == "message":
                    event = json.loads(redis_message["data"])
                    if event.get("type") == "ended":
                        member_ids = event.get("member_ids")
                        if not isinstance(member_ids, list) or str(user_id) not in member_ids:
                            await websocket.close(code=4403)
                            break
                        await websocket.send_json(event)
                        await websocket.close(code=1000)
                        break
                    if event.get("type") == "snapshot" and event.get("revision", 0) > last_revision:
                        latest = _authorized_group_snapshot(group_id, user_id)
                        if latest is None:
                            await websocket.close(code=4403)
                            break
                        if latest.revision > last_revision:
                            last_revision = latest.revision
                            await websocket.send_json({
                                "type": "snapshot",
                                "revision": latest.revision,
                                "group": latest.model_dump(mode="json"),
                            })
            else:
                message_task.cancel()
                await asyncio.gather(message_task, return_exceptions=True)

            if loop.time() - last_heartbeat >= 20:
                await websocket.send_json({"type": "ping"})
                last_heartbeat = loop.time()
    except WebSocketDisconnect:
        pass
    except RedisError:
        await websocket.close(code=1013)
    finally:
        for task in (receive_task, message_task):
            if task is not None and not task.done():
                task.cancel()
        pending_tasks = [task for task in (receive_task, message_task) if task is not None]
        if pending_tasks:
            await asyncio.gather(*pending_tasks, return_exceptions=True)
        if pubsub is not None:
            await pubsub.aclose()
        if redis_connection is not None:
            await redis_connection.aclose()
