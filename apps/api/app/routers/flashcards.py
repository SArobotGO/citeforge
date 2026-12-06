from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Flashcard, User
from app.routers.workspaces import get_owned_workspace
from app.schemas import FlashcardGenerateRequest, FlashcardOut, FlashcardReviewRequest
from app.security import get_current_user
from app.services.flashcards import apply_sm2_review, generate_flashcards_for_workspace

router = APIRouter(prefix="/api/workspaces/{workspace_id}/flashcards", tags=["flashcards"])


@router.get("", response_model=list[FlashcardOut])
async def list_flashcards(
    workspace_id: str,
    due_only: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[FlashcardOut]:
    await get_owned_workspace(workspace_id, current_user, db)
    stmt = (
        select(Flashcard)
        .where(Flashcard.workspace_id == workspace_id)
        .order_by(Flashcard.next_review_at.asc())
    )
    if due_only:
        stmt = stmt.where(Flashcard.next_review_at <= datetime.now(timezone.utc))
    cards = (await db.execute(stmt)).scalars().all()
    return [FlashcardOut.model_validate(c) for c in cards]


@router.post("/generate", response_model=list[FlashcardOut], status_code=status.HTTP_201_CREATED)
async def generate_flashcards(
    workspace_id: str,
    payload: FlashcardGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[FlashcardOut]:
    await get_owned_workspace(workspace_id, current_user, db)
    cards = await generate_flashcards_for_workspace(
        db=db,
        workspace_id=workspace_id,
        document_id=payload.document_id,
        count=payload.count,
    )
    if not cards:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No ready documents available to generate flashcards from",
        )
    return [FlashcardOut.model_validate(c) for c in cards]


@router.post("/{card_id}/review", response_model=FlashcardOut)
async def review_flashcard(
    workspace_id: str,
    card_id: str,
    payload: FlashcardReviewRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FlashcardOut:
    await get_owned_workspace(workspace_id, current_user, db)
    card = (
        await db.execute(
            select(Flashcard).where(
                Flashcard.id == card_id, Flashcard.workspace_id == workspace_id
            )
        )
    ).scalar_one_or_none()
    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Flashcard not found")

    apply_sm2_review(card, payload.quality)
    await db.commit()
    await db.refresh(card)
    return FlashcardOut.model_validate(card)


@router.delete("/{card_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_flashcard(
    workspace_id: str,
    card_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await get_owned_workspace(workspace_id, current_user, db)
    card = (
        await db.execute(
            select(Flashcard).where(
                Flashcard.id == card_id, Flashcard.workspace_id == workspace_id
            )
        )
    ).scalar_one_or_none()
    if card is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Flashcard not found")
    await db.delete(card)
    await db.commit()
