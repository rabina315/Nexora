import contextvars
import json
import logging
import re
import sys
from datetime import datetime, timezone
from typing import Any

_request_id: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "hireai_request_id", default=None
)
_RESUME_ASSIGNMENT = re.compile(
    r"(?i)\b(resume(?:_text|_data)?)(\s*[:=]\s*).+"
)
_SENSITIVE_ASSIGNMENT = re.compile(
    r"(?i)\b(password|passwd|secret|api[_-]?key|access[_-]?token|"
    r"refresh[_-]?token|authorization|jwt|resume(?:_text|_data)?)"
    r"(\s*[:=]\s*)(?:\"[^\"]*\"|'[^']*'|[^\s,;]+)"
)
_BEARER_TOKEN = re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+/-]+=*")
_JWT = re.compile(
    r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b"
)
_LONG_TOKEN = re.compile(r"\b[A-Za-z0-9_-]{40,}\b")
_API_KEY = re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b")
_SAFE_FIELDS = (
    "method",
    "path",
    "status_code",
    "latency_ms",
    "action",
    "actor_id",
    "target_id",
    "event",
    "error_type",
)


def bind_request_id(request_id: str) -> contextvars.Token[str | None]:
    return _request_id.set(request_id)


def reset_request_id(token: contextvars.Token[str | None]) -> None:
    _request_id.reset(token)


def redact_text(value: str) -> str:
    redacted = _RESUME_ASSIGNMENT.sub(r"\1\2[REDACTED]", value)
    redacted = _SENSITIVE_ASSIGNMENT.sub(r"\1\2[REDACTED]", redacted)
    redacted = _BEARER_TOKEN.sub("Bearer [REDACTED]", redacted)
    redacted = _JWT.sub("[REDACTED_JWT]", redacted)
    redacted = _API_KEY.sub("[REDACTED_API_KEY]", redacted)
    return _LONG_TOKEN.sub("[REDACTED_TOKEN]", redacted)


class JsonLogFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname.lower(),
            "logger": record.name,
            "message": redact_text(record.getMessage()),
        }
        request_id = getattr(record, "request_id", None) or _request_id.get()
        if request_id:
            entry["request_id"] = request_id
        for field in _SAFE_FIELDS:
            value = getattr(record, field, None)
            if value is not None:
                entry[field] = redact_text(str(value))
        return json.dumps(entry, separators=(",", ":"), ensure_ascii=True)


def configure_logging() -> None:
    root = logging.getLogger()
    root.setLevel(logging.INFO)
    if not root.handlers:
        root.addHandler(logging.StreamHandler(sys.stdout))
    for handler in root.handlers:
        handler.setFormatter(JsonLogFormatter())
