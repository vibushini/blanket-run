import json

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.agents.ollama_adapter import (
    AdapterResult,
    AgentRecommendationItem,
    OllamaAgentRunner,
)
from backend.app.core.config import settings
from backend.app.core.errors import ConflictError, DomainError
from backend.app.models.recommendation import AiRecommendation
from backend.app.schemas.matching import (
    MatchingRunResult,
    RequestMatchProposal,
    ResourceMatchBreakdown,
)
from backend.app.schemas.recommendation import (
    AiRecommendationRead,
    BatchRecommendationSource,
    RecommendationGenerateResponse,
    RecommendationSource,
    RecommendationStatus,
)
from backend.app.services.audit_service import record_audit_event
from backend.app.services.matching_service import run_deterministic_matching
from backend.app.tools.relief_tools import MatchingContext, build_matching_context


def _to_read_schema(row: AiRecommendation) -> AiRecommendationRead:
    proposed_items = [
        ResourceMatchBreakdown.model_validate(item)
        for item in json.loads(row.proposed_items_json)
    ]
    tools_invoked = json.loads(row.tools_invoked_json)
    return AiRecommendationRead(
        id=row.id,
        request_id=row.request_id,
        source=row.source,  # type: ignore[arg-type]
        model_name=row.model_name,
        tools_invoked=tools_invoked,
        declared_urgency=row.declared_urgency,  # type: ignore[arg-type]
        recommended_urgency=row.recommended_urgency,  # type: ignore[arg-type]
        priority_score=row.priority_score,
        priority_rank=row.priority_rank,
        match_status=row.match_status,  # type: ignore[arg-type]
        proposed_items=proposed_items,
        rationale=row.rationale,
        status=row.status,  # type: ignore[arg-type]
        snapshot_at=row.snapshot_at,
        created_at=row.created_at,
    )


def _validate_ai_items(
    adapter_result: AdapterResult,
    proposals: list[RequestMatchProposal],
) -> tuple[dict[str, AgentRecommendationItem], bool, str | None]:
    """Validate model output: requires valid model_name and exact 1:1 request_id coverage."""
    if not adapter_result.success or adapter_result.batch is None:
        return {}, False, adapter_result.error_message or "AI inference failed."
    if not adapter_result.model_name or not adapter_result.model_name.strip():
        return {}, False, "Model adapter succeeded without a valid model_name."

    items = adapter_result.batch.recommendations
    expected_ids = {p.request_id for p in proposals}
    if not items or len(items) != len(expected_ids):
        return {}, False, "AI output must contain exactly one assessment per proposal."

    validated: dict[str, AgentRecommendationItem] = {}
    for item in items:
        if item.request_id not in expected_ids or item.request_id in validated:
            return {}, False, "AI output contained unknown or duplicate request_id."
        validated[item.request_id] = item
    return validated, True, None


def _select_proposals(
    full_result: MatchingRunResult,
    request_ids: list[str] | None,
) -> list[RequestMatchProposal]:
    if request_ids is None:
        return full_result.proposals[: settings.ai_max_requests_per_run]

    if len(request_ids) != len(set(request_ids)):
        raise DomainError(
            code="INVALID_REQUEST_SELECTION",
            message="Duplicate request_ids are not allowed.",
            status_code=422,
        )
    if len(request_ids) > settings.ai_max_requests_per_run:
        raise DomainError(
            code="BATCH_LIMIT_EXCEEDED",
            message=f"At most {settings.ai_max_requests_per_run} request_ids may be requested per run.",
            status_code=422,
        )

    by_id = {p.request_id: p for p in full_result.proposals}
    missing = [rid for rid in request_ids if rid not in by_id]
    if missing:
        raise DomainError(
            code="INVALID_REQUEST_SELECTION",
            message=f"Unknown or ineligible request_ids: {', '.join(missing)}.",
            status_code=422,
        )
    return [by_id[rid] for rid in request_ids]


def generate_recommendations(
    db: Session,
    *,
    request_ids: list[str] | None = None,
    regenerate: bool = False,
    runner: OllamaAgentRunner | None = None,
    ai_enabled: bool | None = None,
) -> RecommendationGenerateResponse:
    """Orchestrate deterministic matching, optional Strands+Ollama assessment, and atomic persistence."""
    full_result = run_deterministic_matching(db)
    proposals = _select_proposals(full_result, request_ids)
    use_ai = settings.ai_enabled if ai_enabled is None else ai_enabled

    if not proposals:
        return RecommendationGenerateResponse(
            generated_count=0,
            reused_count=0,
            superseded_count=0,
            source="ai_disabled" if not use_ai else "deterministic_fallback",
            model_name=None,
            fallback_reason="No eligible requests found." if use_ai else "AI disabled.",
            snapshot_at=full_result.snapshot_at,
            recommendations=[],
        )

    # Pre-inference check: reuse existing pending_review rows when regenerate=False
    existing_by_req: dict[str, AiRecommendation] = {}
    if not regenerate:
        existing_rows = list(
            db.scalars(
                select(AiRecommendation).where(
                    AiRecommendation.request_id.in_([p.request_id for p in proposals]),
                    AiRecommendation.status == "pending_review",
                )
            ).all()
        )
        existing_by_req = {row.request_id: row for row in existing_rows}

    to_generate = [p for p in proposals if p.request_id not in existing_by_req]

    gen_source: RecommendationSource | None = None
    model_name: str | None = None
    tools_invoked: list[str] = []
    fallback_reason: str | None = None
    ai_by_request: dict[str, AgentRecommendationItem] = {}

    if to_generate:
        if not use_ai:
            gen_source = "ai_disabled"
            fallback_reason = "AI inference is disabled by configuration (AI_ENABLED=false)."
        else:
            full_context = build_matching_context(db, max_requests=len(full_result.proposals))
            bounded_context = MatchingContext(
                matching_result=MatchingRunResult(
                    snapshot_at=full_result.snapshot_at,
                    proposals=to_generate,
                ),
                inventory_summary=full_context.inventory_summary,
                proposals_by_request_id={p.request_id: p for p in to_generate},
            )
            active_runner = runner or OllamaAgentRunner()
            adapter_result = active_runner.run(bounded_context)
            ai_by_request, is_valid, err_msg = _validate_ai_items(adapter_result, to_generate)
            if is_valid:
                gen_source = "strands_ollama"
                model_name = adapter_result.model_name
                tools_invoked = adapter_result.tools_invoked
            else:
                gen_source = "deterministic_fallback"
                model_name = None
                tools_invoked = adapter_result.tools_invoked
                fallback_reason = err_msg

    generated_rows: list[AiRecommendation] = []
    reused_rows: list[AiRecommendation] = list(existing_by_req.values())
    superseded_count = 0

    if to_generate:
        assert gen_source is not None
        try:
            for prop in to_generate:
                pending_existing = list(
                    db.scalars(
                        select(AiRecommendation).where(
                            AiRecommendation.request_id == prop.request_id,
                            AiRecommendation.status == "pending_review",
                        )
                    ).all()
                )
                if pending_existing and not regenerate:
                    reused_rows.extend(pending_existing)
                    continue

                if pending_existing and regenerate:
                    for old in pending_existing:
                        upd = db.execute(
                            update(AiRecommendation)
                            .where(
                                AiRecommendation.id == old.id,
                                AiRecommendation.status == "pending_review",
                            )
                            .values(status="superseded")
                        )
                        if upd.rowcount != 1:
                            raise ConflictError(
                                code="CONCURRENT_RECOMMENDATION_CONFLICT",
                                message="Recommendation was concurrently reviewed during regeneration.",
                            )
                        superseded_count += 1
                    db.flush()

                ai_item = ai_by_request.get(prop.request_id)
                rec_urgency = ai_item.recommended_urgency if ai_item else prop.declared_urgency
                rationale = ai_item.rationale if ai_item else prop.explanation

                row = AiRecommendation(
                    request_id=prop.request_id,
                    source=gen_source,
                    model_name=model_name,
                    tools_invoked_json=json.dumps(tools_invoked),
                    declared_urgency=prop.declared_urgency,
                    recommended_urgency=rec_urgency,
                    priority_score=prop.priority_score,
                    priority_rank=prop.priority_rank,
                    match_status=prop.match_status,
                    proposed_items_json=json.dumps(
                        [item.model_dump(mode="json") for item in prop.items]
                    ),
                    rationale=rationale,
                    status="pending_review",
                    snapshot_at=full_result.snapshot_at,
                )
                db.add(row)
                db.flush()
                record_audit_event(
                    db,
                    action="recommendation_generated",
                    entity_type="ai_recommendation",
                    entity_id=row.id,
                    actor="strands_agent" if gen_source == "strands_ollama" else "deterministic_fallback",
                    details={
                        "request_id": prop.request_id,
                        "source": gen_source,
                        "model_name": model_name,
                        "match_status": prop.match_status,
                    },
                )
                generated_rows.append(row)

            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise ConflictError(
                code="CONCURRENT_RECOMMENDATION_CONFLICT",
                message="Concurrent recommendation generation conflict; please retry.",
            ) from exc
        except Exception:
            db.rollback()
            raise

    all_rows = generated_rows + reused_rows
    batch_source: BatchRecommendationSource
    if not generated_rows and reused_rows:
        batch_source = "existing_only"
        model_name = None
    elif generated_rows and reused_rows:
        distinct_sources = {r.source for r in all_rows}
        batch_source = "mixed" if len(distinct_sources) > 1 else gen_source  # type: ignore[assignment]
    else:
        batch_source = gen_source or "ai_disabled"

    return RecommendationGenerateResponse(
        generated_count=len(generated_rows),
        reused_count=len(reused_rows),
        superseded_count=superseded_count,
        source=batch_source,
        model_name=model_name,
        fallback_reason=fallback_reason,
        snapshot_at=full_result.snapshot_at,
        recommendations=[_to_read_schema(r) for r in all_rows],
    )


def list_recommendations(
    db: Session,
    *,
    status: RecommendationStatus | None = None,
) -> list[AiRecommendationRead]:
    stmt = select(AiRecommendation).order_by(
        AiRecommendation.created_at.desc(),
        AiRecommendation.id.desc(),
    )
    if status is not None:
        stmt = stmt.where(AiRecommendation.status == status)
    rows = list(db.scalars(stmt).all())
    return [_to_read_schema(r) for r in rows]
