import io
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
import pytest
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from app.api.deps import AuthenticatedPrincipal, require_roles
from app.core.config import Settings
from app.core.errors import ApiError
from app.services.job_service import JobService
from app.services.matching_service import match_skills, profile_skills, top_k_candidates
from app.services.resume_service import ResumeService


class FakeResumeRepository:
    def __init__(self) -> None:
        self.rows: dict[ObjectId, dict[str, Any]] = {}

    async def has_active_resume(self, candidate_id: ObjectId) -> bool:
        return any(row["candidateId"] == candidate_id and row["isActive"] for row in self.rows.values())

    async def create_resume(self, **fields: Any) -> dict[str, Any]:
        now = datetime.now(timezone.utc)
        # ResumeService accepts Pythonic repository arguments; Mongo documents
        # returned by ResumeRepository use the persisted camelCase field names.
        field_names = {
            "candidate_id": "candidateId",
            "original_filename": "originalFilename",
            "storage_key": "storageKey",
            "file_size": "fileSize",
            "is_active": "isActive",
        }
        mongo_fields = {field_names.get(key, key): value for key, value in fields.items()}
        row = {"_id": ObjectId(), **mongo_fields, "mimeType": "application/pdf", "createdAt": now, "updatedAt": now}
        self.rows[row["_id"]] = row
        return row

    async def find_for_candidate(self, candidate_id: ObjectId, resume_id: ObjectId) -> dict[str, Any] | None:
        row = self.rows.get(resume_id)
        return row if row and row["candidateId"] == candidate_id else None

    async def clear_active_for_candidate(self, candidate_id: ObjectId) -> None:
        for row in self.rows.values():
            if row["candidateId"] == candidate_id:
                row["isActive"] = False

    async def set_active(self, candidate_id: ObjectId, resume_id: ObjectId) -> dict[str, Any] | None:
        row = await self.find_for_candidate(candidate_id, resume_id)
        if row:
            row["isActive"] = True
        return row


class FakeJobRepository:
    def __init__(self, owner_id: ObjectId) -> None:
        self.owner_id = owner_id
        self.job_id = ObjectId()

    async def find_owned(self, job_id: ObjectId, recruiter_id: ObjectId) -> dict[str, Any] | None:
        if job_id == self.job_id and recruiter_id == self.owner_id:
            return {"_id": job_id, "recruiterId": recruiter_id, "requiredSkills": ["Python"]}
        return None


class UnusedRepository:
    pass


def _text_pdf() -> bytes:
    writer = PdfWriter()
    page = writer.add_blank_page(width=200, height=200)
    font = DictionaryObject({
        NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Helvetica"),
    })
    font_ref = writer._add_object(font)
    page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({NameObject("/F1"): font_ref})
    })
    content = DecodedStreamObject()
    content.set_data(b"BT /F1 12 Tf 10 100 Td (Candidate resume) Tj ET")
    page[NameObject("/Contents")] = writer._add_object(content)
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


def test_skill_matching_normalizes_and_compares_exact_phrases() -> None:
    result = match_skills(
        [" PYTHON ", "sql", "MySQL", "Python"],
        ["Python", "SQL", "C++", " python "],
    )
    assert result == {
        "matchPercentage": 66.67,
        "matchedSkills": ["python", "sql"],
        "missingSkills": ["c++"],
    }


def test_skill_matching_empty_and_no_match_edges() -> None:
    assert match_skills([], []) == {
        "matchPercentage": 0.0,
        "matchedSkills": [],
        "missingSkills": [],
    }
    result = match_skills(["JavaScript"], ["Java", "Python"])
    assert result["matchPercentage"] == 0
    assert result["matchedSkills"] == []
    assert result["missingSkills"] == ["java", "python"]


def test_top_k_candidates_uses_profile_and_project_technologies() -> None:
    candidates = [
        {"userId": "candidate-a", "skills": ["Python"], "projects": [{"technologies": ["SQL"]}]},
        {"userId": "candidate-b", "skills": ["Python"]},
        {"userId": "candidate-c", "skills": ["Go", "Redis"]},
    ]
    assert profile_skills(candidates[0]) == ["Python", "SQL"]
    ranked = top_k_candidates(candidates, ["Python", "SQL"], 2)
    assert [item["candidateId"] for item in ranked] == ["candidate-a", "candidate-b"]
    assert ranked[0]["matchPercentage"] == 100
    assert ranked[1]["missingSkills"] == ["sql"]


def test_top_k_edge_cases_and_stable_ties() -> None:
    candidates = [
        {"userId": "first", "skills": ["python"]},
        {"userId": "second", "skills": ["PYTHON"]},
    ]
    assert top_k_candidates(candidates, ["Python"], 0) == []
    assert [row["candidateId"] for row in top_k_candidates(candidates, ["Python"], 5)] == [
        "first",
        "second",
    ]


@pytest.mark.asyncio
async def test_recruiter_can_only_match_candidates_for_owned_job() -> None:
    owner = ObjectId()
    other_recruiter = ObjectId()
    jobs = FakeJobRepository(owner)
    service = JobService(jobs, UnusedRepository(), UnusedRepository())  # type: ignore[arg-type]

    owned_job = await service.get_owned_job(str(jobs.job_id), owner)
    assert owned_job["recruiterId"] == owner

    with pytest.raises(ApiError) as error:
        await service.get_owned_job(str(jobs.job_id), other_recruiter)
    assert error.value.status_code == 404
    assert error.value.code == "JOB_NOT_FOUND"


@pytest.mark.asyncio
async def test_admin_does_not_bypass_recruiter_role_guard() -> None:
    guard = require_roles(["recruiter"])
    admin = AuthenticatedPrincipal(ObjectId(), "admin", 0, {})
    with pytest.raises(ApiError) as error:
        await guard(current_user=admin)
    assert error.value.status_code == 403
    assert error.value.code == "FORBIDDEN"


@pytest.mark.asyncio
async def test_first_resume_is_active_and_selection_keeps_one_active(tmp_path) -> None:
    candidate_id = ObjectId()
    repository = FakeResumeRepository()
    settings = Settings(
        mongodb_uri="mongodb://localhost:27017/hireai_test",
        jwt_secret="phase-3-test-secret-that-is-long-enough",
        upload_dir=str(tmp_path),
    )
    service = ResumeService(repository, settings)
    pdf = _text_pdf()

    first = await service.upload_resume(candidate_id, "first.pdf", "application/pdf", pdf)
    second = await service.upload_resume(candidate_id, "second.pdf", "application/pdf", pdf)
    assert first["isActive"] is True
    assert second["isActive"] is False

    selected = await service.set_active(candidate_id, second["id"])
    assert selected["isActive"] is True
    assert repository.rows[ObjectId(first["id"])]["isActive"] is False
    assert repository.rows[ObjectId(second["id"])]["isActive"] is True

    with pytest.raises(ApiError) as not_owned:
        await service.set_active(ObjectId(), second["id"])
    assert not_owned.value.code == "RESUME_NOT_FOUND"


@pytest.mark.asyncio
async def test_resume_upload_rejects_wrong_content_type(tmp_path) -> None:
    settings = Settings(
        mongodb_uri="mongodb://localhost:27017/hireai_test",
        jwt_secret="phase-3-test-secret-that-is-long-enough",
        upload_dir=str(tmp_path),
    )
    service = ResumeService(FakeResumeRepository(), settings)  # type: ignore[arg-type]

    with pytest.raises(ApiError) as wrong_type:
        await service.upload_resume(ObjectId(), "resume.pdf", "text/plain", b"%PDF-abc")
    assert wrong_type.value.code == "INVALID_RESUME_TYPE"


@pytest.mark.asyncio
async def test_resume_upload_rejects_bad_pdf_bytes(tmp_path) -> None:
    settings = Settings(
        mongodb_uri="mongodb://localhost:27017/hireai_test",
        jwt_secret="phase-3-test-secret-that-is-long-enough",
        upload_dir=str(tmp_path),
    )
    service = ResumeService(FakeResumeRepository(), settings)  # type: ignore[arg-type]
    with pytest.raises(ApiError) as error:
        await service.upload_resume(ObjectId(), "resume.pdf", "application/pdf", b"not-pdf")
    assert error.value.code == "INVALID_RESUME_FILE"
