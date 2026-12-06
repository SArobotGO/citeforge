from pathlib import Path
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import settings
from app.database import get_db
from app.models import Document, User
from app.routers.workspaces import get_owned_workspace
from app.schemas import DocumentDetailOut, DocumentOut
from app.security import get_current_user
from app.services.ingestion import (
    compute_sha256,
    detect_file_type,
    ingest_document_contents,
    process_document_background,
)

router = APIRouter(prefix="/api/workspaces/{workspace_id}/documents", tags=["documents"])

MAX_UPLOAD_BYTES = 20 * 1024 * 1024  # 20 MB


@router.get("", response_model=list[DocumentOut])
async def list_documents(
    workspace_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[DocumentOut]:
    await get_owned_workspace(workspace_id, current_user, db)
    docs = (
        await db.execute(
            select(Document)
            .where(Document.workspace_id == workspace_id)
            .order_by(Document.created_at.desc())
        )
    ).scalars().all()
    return [DocumentOut.model_validate(d) for d in docs]


@router.post("/upload", response_model=DocumentOut, status_code=status.HTTP_202_ACCEPTED)
async def upload_document(
    workspace_id: str,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    sync: bool = Query(default=False, description="Process synchronously (useful for tests/small files)"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentOut:
    await get_owned_workspace(workspace_id, current_user, db)
    filename = Path(file.filename or "untitled.txt").name

    try:
        file_type = detect_file_type(filename)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="File exceeds 20 MB limit",
        )

    content_hash = compute_sha256(raw)

    # SHA-256 deduplication within workspace
    existing = (
        await db.execute(
            select(Document).where(
                Document.workspace_id == workspace_id,
                Document.content_hash == content_hash,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        return DocumentOut.model_validate(existing)

    ws_dir = settings.upload_path / workspace_id
    ws_dir.mkdir(parents=True, exist_ok=True)
    storage_file = ws_dir / f"{uuid.uuid4().hex}_{filename}"
    storage_file.write_bytes(raw)

    doc = Document(
        workspace_id=workspace_id,
        filename=filename,
        file_type=file_type,
        size_bytes=len(raw),
        content_hash=content_hash,
        storage_path=str(storage_file),
        status="queued",
        progress=10,
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)

    if sync:
        doc = await ingest_document_contents(db, doc, raw)
    else:
        background_tasks.add_task(process_document_background, doc.id)

    return DocumentOut.model_validate(doc)


@router.get("/{document_id}", response_model=DocumentDetailOut)
async def get_document_detail(
    workspace_id: str,
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    await get_owned_workspace(workspace_id, current_user, db)
    doc = (
        await db.execute(
            select(Document)
            .options(selectinload(Document.chunks))
            .where(Document.id == document_id, Document.workspace_id == workspace_id)
        )
    ).scalar_one_or_none()
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    return DocumentDetailOut.model_validate(doc)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    workspace_id: str,
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await get_owned_workspace(workspace_id, current_user, db)
    doc = (
        await db.execute(
            select(Document).where(Document.id == document_id, Document.workspace_id == workspace_id)
        )
    ).scalar_one_or_none()
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    if doc.storage_path:
        path = Path(doc.storage_path)
        if path.exists():
            try:
                path.unlink()
            except OSError:
                pass

    await db.delete(doc)
    await db.commit()
