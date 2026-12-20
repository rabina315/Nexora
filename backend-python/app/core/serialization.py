from typing import Any

from bson import ObjectId
from fastapi.encoders import jsonable_encoder


def serialize_document(document: dict[str, Any] | None) -> dict[str, Any] | None:
    """Keep Mongo field names while encoding BSON ObjectIds and dates for JSON."""
    if document is None:
        return None
    return jsonable_encoder(document, custom_encoder={ObjectId: str})
