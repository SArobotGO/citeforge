from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Document, DocumentChunk, Flashcard, QueryMetric, User
from app.routers.workspaces import get_owned_workspace
from app.schemas import RecentQueryOut, WorkspaceAnalyticsOut
from app.security import get_current_user

router = APIRouter(prefix="/api/workspaces/{workspace_id}/analytics", tags=["analytics"])


@router.get("", response_model=WorkspaceAnalyticsOut)
async def get_workspace_analytics(
    workspace_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> WorkspaceAnalyticsOut:
    await get_owned_workspace(workspace_id, current_user, db)

    total_docs = (
        await db.execute(select(func.count(Document.id)).where(Document.workspace_id == workspace_id))
    ).scalar_one()
    ready_docs = (
        await db.execute(
            select(func.count(Document.id)).where(
                Document.workspace_id == workspace_id, Document.status == "ready"
            )
        )
    ).scalar_one()
    total_chunks = (
        await db.execute(
            select(func.count(DocumentChunk.id)).where(DocumentChunk.workspace_id == workspace_id)
        )
    ).scalar_one()

    metrics_rows = (
        await db.execute(
            select(QueryMetric)
            .where(QueryMetric.workspace_id == workspace_id)
            .order_by(QueryMetric.created_at.desc())
        )
    ).scalars().all()

    total_queries = len(metrics_rows)
    if total_queries > 0:
        avg_ret = round(sum(m.retrieval_ms for m in metrics_rows) / total_queries, 2)
        avg_gen = round(sum(m.generation_ms for m in metrics_rows) / total_queries, 2)
        avg_cit = round(sum(m.citation_count for m in metrics_rows) / total_queries, 2)
        total_tok = sum(m.estimated_tokens for m in metrics_rows)
    else:
        avg_ret = avg_gen = avg_cit = 0.0
        total_tok = 0

    cards = (
        await db.execute(select(Flashcard).where(Flashcard.workspace_id == workspace_id))
    ).scalars().all()
    now = datetime.now(timezone.utc)
    due_cards = 0
    mastered_cards = 0
    for c in cards:
        due_dt = c.next_review_at
        if due_dt.tzinfo is None:
            due_dt = due_dt.replace(tzinfo=timezone.utc)
        if due_dt <= now:
            due_cards += 1
        if c.repetitions >= 2 and c.interval_days >= 6:
            mastered_cards += 1

    recent = [
        RecentQueryOut(
            id=m.id,
            query_text=m.query_text,
            provider=m.provider,
            model_name=m.model_name,
            retrieval_ms=m.retrieval_ms,
            generation_ms=m.generation_ms,
            citation_count=m.citation_count,
            top_rrf_score=m.top_rrf_score,
            estimated_tokens=m.estimated_tokens,
            created_at=m.created_at,
        )
        for m in metrics_rows[:12]
    ]

    return WorkspaceAnalyticsOut(
        total_documents=total_docs,
        ready_documents=ready_docs,
        total_chunks=total_chunks,
        total_queries=total_queries,
        avg_retrieval_ms=avg_ret,
        avg_generation_ms=avg_gen,
        avg_citations_per_query=avg_cit,
        total_estimated_tokens=total_tok,
        total_flashcards=len(cards),
        due_flashcards=due_cards,
        mastered_flashcards=mastered_cards,
        recent_queries=recent,
    )
