from __future__ import annotations

import os
import re
import stat
import logging
from pathlib import Path, PurePosixPath
from typing import BinaryIO, Protocol

import boto3
from botocore.exceptions import BotoCoreError, ClientError
from boto3.exceptions import S3UploadFailedError
from botocore.client import BaseClient

from app.core.config import Settings, get_settings

OBJECT_KEY_PATTERN = re.compile(r"^uploads/[0-9a-f]{32}$")
logger = logging.getLogger(__name__)


class StorageError(Exception):
    """Raised when a private storage operation fails."""


class ObjectStorage(Protocol):
    def put_file(self, key: str, file_obj: BinaryIO, content_type: str) -> None: ...

    def open_file(self, key: str) -> BinaryIO: ...

    def delete_file(self, key: str) -> None: ...


def _validate_key(key: str) -> None:
    if not OBJECT_KEY_PATTERN.fullmatch(key):
        raise ValueError("Invalid internal storage key.")


class LocalFileStorage:
    def __init__(self, root: Path):
        configured_root = root.expanduser()
        if configured_root.is_symlink():
            raise StorageError("Local storage root cannot be a symbolic link.")
        self.root = configured_root.resolve()
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        if self.root.is_symlink() or not self.root.is_dir():
            raise StorageError("Local storage root must be a real directory.")
        try:
            os.chmod(self.root, 0o700)
        except OSError:
            if os.name != "nt":
                raise

    def _path(self, key: str) -> Path:
        _validate_key(key)
        relative = PurePosixPath(key)
        destination = self.root.joinpath(*relative.parts)
        resolved_parent = destination.parent.resolve()
        if resolved_parent != self.root / "uploads":
            raise ValueError("Invalid internal storage key.")
        return destination

    def put_file(self, key: str, file_obj: BinaryIO, content_type: str) -> None:
        del content_type
        path = self._path(key)
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        if path.parent.is_symlink():
            raise StorageError("Local storage path cannot be a symbolic link.")
        try:
            os.chmod(path.parent, 0o700)
        except OSError:
            if os.name != "nt":
                raise
        flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL
        if hasattr(os, "O_NOFOLLOW"):
            flags |= os.O_NOFOLLOW
        try:
            descriptor = os.open(path, flags, stat.S_IRUSR | stat.S_IWUSR)
        except FileExistsError as error:
            raise StorageError("Storage object already exists.") from error
        try:
            with os.fdopen(descriptor, "wb") as stored_file:
                file_obj.seek(0)
                while chunk := file_obj.read(1024 * 1024):
                    stored_file.write(chunk)
        except OSError as error:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                logger.exception("Could not remove a partially written storage object.")
            raise StorageError("Could not write the private storage object.") from error

    def open_file(self, key: str) -> BinaryIO:
        path = self._path(key)
        if path.parent.is_symlink() or path.is_symlink():
            raise StorageError("Local storage object cannot be a symbolic link.")
        try:
            return path.open("rb")
        except FileNotFoundError as error:
            raise StorageError("Stored file is unavailable.") from error
        except OSError as error:
            raise StorageError("Could not open the private storage object.") from error

    def delete_file(self, key: str) -> None:
        path = self._path(key)
        if path.parent.is_symlink() or path.is_symlink():
            raise StorageError("Local storage object cannot be a symbolic link.")
        try:
            path.unlink(missing_ok=True)
        except OSError as error:
            raise StorageError("Could not delete the private storage object.") from error


class R2FileStorage:
    def __init__(self, settings: Settings, client: BaseClient | None = None):
        if not settings.r2_endpoint_url or not settings.r2_bucket:
            raise ValueError("R2 endpoint and bucket are required.")
        if settings.r2_access_key_id is None or settings.r2_secret_access_key is None:
            raise ValueError("R2 credentials are required.")
        self.bucket = settings.r2_bucket
        self.client = client or boto3.client(
            "s3",
            endpoint_url=settings.r2_endpoint_url,
            region_name=settings.r2_region,
            aws_access_key_id=settings.r2_access_key_id.get_secret_value(),
            aws_secret_access_key=settings.r2_secret_access_key.get_secret_value(),
        )

    def put_file(self, key: str, file_obj: BinaryIO, content_type: str) -> None:
        _validate_key(key)
        try:
            file_obj.seek(0)
            self.client.upload_fileobj(
                file_obj,
                self.bucket,
                key,
                ExtraArgs={"ContentType": content_type},
            )
        except (BotoCoreError, ClientError, S3UploadFailedError, OSError) as error:
            raise StorageError("Could not store the private R2 object.") from error

    def open_file(self, key: str) -> BinaryIO:
        _validate_key(key)
        try:
            return self.client.get_object(Bucket=self.bucket, Key=key)["Body"]
        except (BotoCoreError, ClientError, OSError) as error:
            raise StorageError("Could not open the private R2 object.") from error

    def delete_file(self, key: str) -> None:
        _validate_key(key)
        try:
            self.client.delete_object(Bucket=self.bucket, Key=key)
        except (BotoCoreError, ClientError) as error:
            raise StorageError("Could not delete the private R2 object.") from error


def get_storage(settings: Settings | None = None) -> ObjectStorage:
    storage_settings = settings or get_settings()
    if storage_settings.storage_backend == "local":
        return LocalFileStorage(storage_settings.storage_root)
    if storage_settings.storage_backend == "r2":
        return R2FileStorage(storage_settings)
    raise ValueError(f"Unsupported storage backend: {storage_settings.storage_backend}")
