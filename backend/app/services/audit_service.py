import json
from typing import Any

from sqlalchemy.orm import Session

from backend.app.models.audit import AuditEvent


def record_audit_event(
    db: Session,
    *,
    action: str,
    entity_type: str,
    entity_id: str,
    actor: str,
    details: dict[str, Any] | None = None,
) -> AuditEvent:
    """Append an audit event within the caller's active transaction.

    Does not commit; callers control transaction boundaries.
    """
    event = AuditEvent(
        entity_type=entity_type,
        entity_id=entity_id,
        action=action,
        actor=actor,
        details_json=json.dumps(details or {}, separators=(",", ":")),
    )
    db.add(event)
    return event
