from heapq import heappush, heapreplace
from typing import Any, Iterable


def normalize_skill(skill: str) -> str:
    """Case-fold and collapse whitespace; matching remains exact by normalized phrase."""
    return " ".join(skill.casefold().split())


def _normalized_unique(skills: Iterable[str]) -> list[str]:
    unique: dict[str, None] = {}
    for skill in skills:
        normalized = normalize_skill(skill)
        if normalized:
            unique.setdefault(normalized, None)
    return list(unique)


def match_skills(candidate_skills: Iterable[str], required_skills: Iterable[str]) -> dict[str, Any]:
    """Compare two skill lists in O(N + M) expected time with hash sets."""
    candidate_set = set(_normalized_unique(candidate_skills))
    required = _normalized_unique(required_skills)
    matched = [skill for skill in required if skill in candidate_set]
    missing = [skill for skill in required if skill not in candidate_set]
    percentage = round((len(matched) * 100.0 / len(required)), 2) if required else 0.0
    return {
        "matchPercentage": percentage,
        "matchedSkills": matched,
        "missingSkills": missing,
    }


def profile_skills(profile: dict[str, Any]) -> list[str]:
    skills = list(profile.get("skills", []))
    for project in profile.get("projects", []):
        skills.extend(project.get("technologies", []))
    return skills


class TopKCandidateRanker:
    """Incremental min-heap ranking; retained result memory is O(K)."""

    def __init__(self, required_skills: Iterable[str], k: int) -> None:
        self.required = list(required_skills)
        self.k = max(0, k)
        self.heap: list[tuple[float, int, dict[str, Any]]] = []
        self.index = 0

    def add(self, candidate: dict[str, Any]) -> None:
        if self.k == 0:
            return
        candidate_id = candidate.get("userId", candidate.get("_id", ""))
        result = {
            "candidateId": str(candidate_id),
            **match_skills(profile_skills(candidate), self.required),
        }
        key = (result["matchPercentage"], -self.index)
        entry = (key[0], key[1], result)
        self.index += 1
        if len(self.heap) < self.k:
            heappush(self.heap, entry)
        elif key > self.heap[0][:2]:
            heapreplace(self.heap, entry)

    def results(self) -> list[dict[str, Any]]:
        ranked = sorted(self.heap, key=lambda item: (-item[0], -item[1]))
        return [item[2] for item in ranked]


def top_k_candidates(
    candidates: Iterable[dict[str, Any]], required_skills: Iterable[str], k: int
) -> list[dict[str, Any]]:
    """Keep only K highest-scoring profiles using a min-heap: O(N log K)."""
    ranker = TopKCandidateRanker(required_skills, k)
    for candidate in candidates:
        ranker.add(candidate)
    return ranker.results()


