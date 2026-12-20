import asyncio
from pathlib import Path
import re
from typing import Any
from uuid import uuid4

from bson import ObjectId

from app.core.config import Settings
from app.core.errors import ApiError
from app.repositories.resume_repo import ResumeRepository
from app.services.pdf_security import PdfValidationError, extract_validated_pdf_text

MAX_RESUME_SIZE = 5 * 1024 * 1024
_STORAGE_KEY_PATTERN = re.compile(r"^[a-f0-9-]{36}\.pdf$")
_FILENAME_PATTERN = re.compile(r"[^a-zA-Z0-9._ -]")


def resolve_upload_directory(settings: Settings) -> Path:
    configured_path = settings.upload_dir.replace("\\", "/").rstrip("/")
    # Keep an existing backend-python/.env working without editing that private file.
    if configured_path == "backend/uploads/resumes":
        configured_path = "backend-python/uploads/resumes"
    path = Path(configured_path).expanduser()
    if not path.is_absolute():
        repository_root = Path(__file__).resolve().parents[3]
        path = repository_root / path
    return path.resolve()


def _write_exclusive(path: Path, content: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as output:
        output.write(content)


def _delete_if_exists(path: Path) -> None:
    try:
        path.unlink()
    except FileNotFoundError:
        pass


def _path_for_key(settings: Settings, storage_key: str) -> Path:
    if not _STORAGE_KEY_PATTERN.fullmatch(storage_key):
        raise ApiError(500, "INTERNAL_SERVER_ERROR", "An unexpected error occurred")
    return resolve_upload_directory(settings) / storage_key


def resume_file_path(settings: Settings, storage_key: str) -> Path:
    """Resolve a stored resume key without allowing arbitrary filesystem paths."""
    return _path_for_key(settings, storage_key)


def public_resume(resume: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(resume["_id"]),
        "candidateId": str(resume["candidateId"]),
        "originalFilename": resume["originalFilename"],
        "mimeType": resume["mimeType"],
        "fileSize": resume["fileSize"],
        "isActive": resume["isActive"],
        "createdAt": resume["createdAt"],
        "updatedAt": resume["updatedAt"],
    }


class ResumeService:
    def __init__(self, repository: ResumeRepository, settings: Settings) -> None:
        self.repository = repository
        self.settings = settings

    async def list_resumes(self, candidate_id: ObjectId) -> list[dict[str, Any]]:
        resumes = await self.repository.list_for_candidate(candidate_id)
        return [public_resume(resume) for resume in resumes]

    async def upload_resume(
        self, candidate_id: ObjectId, filename: str, content_type: str | None, content: bytes
    ) -> dict[str, Any]:
        if content_type != "application/pdf" or not filename.lower().endswith(".pdf"):
            raise ApiError(400, "INVALID_RESUME_TYPE", "Only PDF resumes are accepted")
        if len(content) < 5 or len(content) > MAX_RESUME_SIZE or not content.startswith(b"%PDF-"):
            raise ApiError(400, "INVALID_RESUME_FILE", "The uploaded file is not a valid PDF")
        try:
            await asyncio.to_thread(extract_validated_pdf_text, content)
        except PdfValidationError as exc:
            raise ApiError(
                400,
                "INVALID_RESUME_FILE",
                "The PDF is empty, encrypted, malformed, or exceeds 15 pages",
            ) from exc

        storage_key = f"{uuid4()}.pdf"
        storage_path = _path_for_key(self.settings, storage_key)
        await asyncio.to_thread(_write_exclusive, storage_path, content)
        try:
            has_active_resume = await self.repository.has_active_resume(candidate_id)
            resume = await self.repository.create_resume(
                candidate_id=candidate_id,
                original_filename=_FILENAME_PATTERN.sub("_", filename)[:255],
                storage_key=storage_key,
                file_size=len(content),
                is_active=not has_active_resume,
            )
        except Exception:
            await asyncio.to_thread(_delete_if_exists, storage_path)
            raise
        return public_resume(resume)

    async def get_resume_for_candidate(
        self, candidate_id: ObjectId, resume_id: str
    ) -> dict[str, Any]:
        if not ObjectId.is_valid(resume_id):
            raise ApiError(400, "INVALID_RESUME_ID", "Resume id is invalid")
        resume = await self.repository.find_for_candidate(candidate_id, ObjectId(resume_id))
        if not resume:
            raise ApiError(404, "RESUME_NOT_FOUND", "Resume not found")
        return resume

    async def download_resume(self, candidate_id: ObjectId, resume_id: str) -> tuple[dict[str, Any], bytes]:
        resume = await self.get_resume_for_candidate(candidate_id, resume_id)
        path = _path_for_key(self.settings, resume["storageKey"])
        try:
            content = await asyncio.to_thread(path.read_bytes)
        except FileNotFoundError as exc:
            raise ApiError(500, "INTERNAL_SERVER_ERROR", "An unexpected error occurred") from exc
        return resume, content

    async def set_active(self, candidate_id: ObjectId, resume_id: str) -> dict[str, Any]:
        if not ObjectId.is_valid(resume_id):
            raise ApiError(400, "INVALID_RESUME_ID", "Resume id is invalid")
        oid = ObjectId(resume_id)
        if not await self.repository.find_for_candidate(candidate_id, oid):
            raise ApiError(404, "RESUME_NOT_FOUND", "Resume not found")
        await self.repository.clear_active_for_candidate(candidate_id)
        resume = await self.repository.set_active(candidate_id, oid)
        if not resume:
            raise ApiError(404, "RESUME_NOT_FOUND", "Resume not found")
        return public_resume(resume)

    async def delete_resume(self, candidate_id: ObjectId, resume_id: str) -> None:
        if not ObjectId.is_valid(resume_id):
            raise ApiError(400, "INVALID_RESUME_ID", "Resume id is invalid")
        resume = await self.repository.delete_for_candidate(candidate_id, ObjectId(resume_id))
        if not resume:
            raise ApiError(404, "RESUME_NOT_FOUND", "Resume not found")
        path = _path_for_key(self.settings, resume["storageKey"])
        await asyncio.to_thread(_delete_if_exists, path)
