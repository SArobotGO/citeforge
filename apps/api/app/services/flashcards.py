from datetime import datetime, timedelta, timezone
import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Document, DocumentChunk, Flashcard


def apply_sm2_review(card: Flashcard, quality: int, now: datetime | None = None) -> Flashcard:
    """Apply the SuperMemo SM-2 spaced repetition algorithm.

    quality: 0..5
      - < 3: lapse -> reset repetitions to 0 and interval to 1 day
      - >= 3: advance repetitions (1d -> 6d -> interval * ease_factor)
    """
    ts = now or datetime.now(timezone.utc)
    q = max(0, min(5, quality))

    if q < 3:
        card.repetitions = 0
        card.interval_days = 1
    else:
        if card.repetitions == 0:
            card.interval_days = 1
        elif card.repetitions == 1:
            card.interval_days = 6
        else:
            card.interval_days = max(1, round(card.interval_days * card.ease_factor))
        card.repetitions += 1

    ef = card.ease_factor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
    card.ease_factor = round(max(1.3, ef), 2)
    card.last_reviewed_at = ts
    card.next_review_at = ts + timedelta(days=card.interval_days)
    return card


def _chunk_to_flashcard_qa(chunk: DocumentChunk, filename: str) -> tuple[str, str]:
    heading = (chunk.heading or filename).strip()
    lines = [ln.strip() for ln in chunk.content.splitlines() if ln.strip() and not ln.strip().startswith("#")]
    body = " ".join(lines)
    sentences = [s.strip() for s in re.split(r"(?<=[。！？.!?])\s+", body) if len(s.strip()) >= 12]
    answer_text = " ".join(sentences[:2])[:360] if sentences else body[:360]

    is_zh = bool(re.search(r"[\u4e00-\u9fff]", heading + answer_text))
    if is_zh:
        question = f"在《{filename}》中，关于「{heading}」的核心机制或设计要点是什么？"
    else:
        question = f"In `{filename}`, what are the key design points of '{heading}'?"
    return question, answer_text or chunk.content[:300]


async def generate_flashcards_for_workspace(
    db: AsyncSession,
    workspace_id: str,
    document_id: str | None = None,
    count: int = 5,
) -> list[Flashcard]:
    stmt = (
        select(DocumentChunk, Document.filename)
        .join(Document, DocumentChunk.document_id == Document.id)
        .where(
            DocumentChunk.workspace_id == workspace_id,
            Document.status == "ready",
        )
        .order_by(Document.created_at.desc(), DocumentChunk.chunk_index.asc())
    )
    if document_id:
        stmt = stmt.where(DocumentChunk.document_id == document_id)

    rows = (await db.execute(stmt)).all()
    if not rows:
        return []

    # Avoid duplicating cards for chunks that already have flashcards
    existing_chunk_ids = set(
        (
            await db.execute(
                select(Flashcard.chunk_id).where(
                    Flashcard.workspace_id == workspace_id,
                    Flashcard.chunk_id.is_not(None),
                )
            )
        ).scalars()
    )

    candidates = [row for row in rows if row[0].id not in existing_chunk_ids]
    if not candidates:
        candidates = rows

    # Evenly sample across available chunks
    step = max(1, len(candidates) // count)
    picked = candidates[::step][:count]

    created: list[Flashcard] = []
    for chunk, filename in picked:
        question, answer = _chunk_to_flashcard_qa(chunk, filename)
        loc = (
            f"P.{chunk.page_number}"
            if chunk.page_number
            else (f"L{chunk.line_start}-{chunk.line_end}" if chunk.line_start else f"Chunk {chunk.chunk_index + 1}")
        )
        card = Flashcard(
            workspace_id=workspace_id,
            document_id=chunk.document_id,
            chunk_id=chunk.id,
            question=question,
            answer=answer,
            source_excerpt=chunk.content[:280],
            source_label=f"{filename} · {chunk.heading} ({loc})",
        )
        db.add(card)
        created.append(card)

    await db.commit()
    for card in created:
        await db.refresh(card)
    return created
