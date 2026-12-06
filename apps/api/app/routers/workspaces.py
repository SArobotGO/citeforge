from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Document, DocumentChunk, Flashcard, User, Workspace
from app.schemas import WorkspaceCreate, WorkspaceOut
from app.security import get_current_user

router = APIRouter(prefix="/api/workspaces", tags=["workspaces"])


async def get_owned_workspace(
    workspace_id: str,
    user: User,
    db: AsyncSession,
) -> Workspace:
    ws = (
        await db.execute(
            select(Workspace).where(Workspace.id == workspace_id, Workspace.user_id == user.id)
        )
    ).scalar_one_or_none()
    if ws is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    return ws


async def _serialize_workspace(ws: Workspace, db: AsyncSession) -> WorkspaceOut:
    doc_count = (
        await db.execute(select(func.count(Document.id)).where(Document.workspace_id == ws.id))
    ).scalar_one()
    chunk_count = (
        await db.execute(
            select(func.count(DocumentChunk.id)).where(DocumentChunk.workspace_id == ws.id)
        )
    ).scalar_one()
    card_count = (
        await db.execute(select(func.count(Flashcard.id)).where(Flashcard.workspace_id == ws.id))
    ).scalar_one()
    return WorkspaceOut(
        id=ws.id,
        name=ws.name,
        description=ws.description,
        document_count=doc_count,
        chunk_count=chunk_count,
        flashcard_count=card_count,
        created_at=ws.created_at,
    )


@router.get("", response_model=list[WorkspaceOut])
async def list_workspaces(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[WorkspaceOut]:
    rows = (
        await db.execute(
            select(Workspace)
            .where(Workspace.user_id == current_user.id)
            .order_by(Workspace.created_at.desc())
        )
    ).scalars().all()
    return [await _serialize_workspace(ws, db) for ws in rows]


@router.post("", response_model=WorkspaceOut, status_code=status.HTTP_201_CREATED)
async def create_workspace(
    payload: WorkspaceCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> WorkspaceOut:
    ws = Workspace(
        user_id=current_user.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
    )
    db.add(ws)
    await db.commit()
    await db.refresh(ws)
    return await _serialize_workspace(ws, db)


@router.delete("/{workspace_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_workspace(
    workspace_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    ws = await get_owned_workspace(workspace_id, current_user, db)
    await db.delete(ws)
    await db.commit()
