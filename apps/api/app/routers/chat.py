import json
import time

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import async_session_factory, get_db
from app.models import ChatMessage, ChatSession, QueryMetric, User
from app.routers.workspaces import get_owned_workspace
from app.schemas import (
    ChatMessageOut,
    ChatSessionCreate,
    ChatSessionOut,
    ChatStreamRequest,
    RetrievedCitation,
    SearchRequest,
    SearchResponse,
)
from app.security import get_current_user
from app.services.llm import resolve_provider, stream_rag_answer
from app.services.retrieval import hybrid_search

router = APIRouter(prefix="/api/workspaces/{workspace_id}", tags=["chat & search"])


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.post("/search", response_model=SearchResponse)
async def search_workspace(
    workspace_id: str,
    payload: SearchRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SearchResponse:
    await get_owned_workspace(workspace_id, current_user, db)
    out = await hybrid_search(
        db=db,
        workspace_id=workspace_id,
        query=payload.query,
        top_k=payload.top_k,
        alpha=payload.alpha,
        document_ids=payload.document_ids,
    )
    return SearchResponse(
        query=payload.query,
        retrieval_ms=out.retrieval_ms,
        total_chunks_scanned=out.total_chunks_scanned,
        results=out.results,
    )


@router.get("/sessions", response_model=list[ChatSessionOut])
async def list_sessions(
    workspace_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ChatSessionOut]:
    await get_owned_workspace(workspace_id, current_user, db)
    sessions = (
        await db.execute(
            select(ChatSession)
            .where(ChatSession.workspace_id == workspace_id)
            .order_by(ChatSession.updated_at.desc())
        )
    ).scalars().all()
    out: list[ChatSessionOut] = []
    for s in sessions:
        cnt = (
            await db.execute(
                select(func.count(ChatMessage.id)).where(ChatMessage.session_id == s.id)
            )
        ).scalar_one()
        out.append(
            ChatSessionOut(
                id=s.id,
                workspace_id=s.workspace_id,
                title=s.title,
                created_at=s.created_at,
                updated_at=s.updated_at,
                message_count=cnt,
            )
        )
    return out


@router.post("/sessions", response_model=ChatSessionOut, status_code=status.HTTP_201_CREATED)
async def create_session(
    workspace_id: str,
    payload: ChatSessionCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ChatSessionOut:
    await get_owned_workspace(workspace_id, current_user, db)
    session = ChatSession(workspace_id=workspace_id, title=payload.title.strip() or "New Study Session")
    db.add(session)
    await db.commit()
    await db.refresh(session)
    return ChatSessionOut(
        id=session.id,
        workspace_id=session.workspace_id,
        title=session.title,
        created_at=session.created_at,
        updated_at=session.updated_at,
        message_count=0,
    )


@router.get("/sessions/{session_id}/messages", response_model=list[ChatMessageOut])
async def list_session_messages(
    workspace_id: str,
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ChatMessageOut]:
    await get_owned_workspace(workspace_id, current_user, db)
    sess = (
        await db.execute(
            select(ChatSession).where(
                ChatSession.id == session_id, ChatSession.workspace_id == workspace_id
            )
        )
    ).scalar_one_or_none()
    if sess is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found")

    msgs = (
        await db.execute(
            select(ChatMessage)
            .where(ChatMessage.session_id == session_id)
            .order_by(ChatMessage.created_at.asc())
        )
    ).scalars().all()

    result: list[ChatMessageOut] = []
    for m in msgs:
        citations_raw = json.loads(m.citations_json) if m.citations_json else []
        metrics_raw = json.loads(m.metrics_json) if m.metrics_json else {}
        result.append(
            ChatMessageOut(
                id=m.id,
                role=m.role,
                content=m.content,
                citations=[RetrievedCitation(**c) for c in citations_raw],
                metrics=metrics_raw,
                created_at=m.created_at,
            )
        )
    return result


@router.post("/chat/stream")
async def stream_chat(
    workspace_id: str,
    payload: ChatStreamRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    """SSE endpoint: runs Hybrid RRF Search, emits citations + telemetry, then streams tokens."""
    await get_owned_workspace(workspace_id, current_user, db)

    if payload.session_id:
        session = (
            await db.execute(
                select(ChatSession).where(
                    ChatSession.id == payload.session_id,
                    ChatSession.workspace_id == workspace_id,
                )
            )
        ).scalar_one_or_none()
        if session is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found")
    else:
        title = payload.query.strip()[:48]
        session = ChatSession(workspace_id=workspace_id, title=title)
        db.add(session)
        await db.commit()
        await db.refresh(session)

    # Save user message immediately
    user_msg = ChatMessage(session_id=session.id, role="user", content=payload.query.strip())
    db.add(user_msg)
    await db.commit()

    # Run hybrid search
    search_out = await hybrid_search(
        db=db,
        workspace_id=workspace_id,
        query=payload.query,
        top_k=payload.top_k,
        alpha=payload.alpha,
        document_ids=payload.document_ids,
    )

    provider, _, _, model_name = resolve_provider(payload.llm_config)
    session_id = session.id
    citations_dicts = [c.model_dump() for c in search_out.results]

    async def event_generator():
        yield _sse(
            "meta",
            {
                "session_id": session_id,
                "provider": provider,
                "model": model_name,
                "retrieval_ms": search_out.retrieval_ms,
                "total_chunks_scanned": search_out.total_chunks_scanned,
            },
        )
        yield _sse("citations", {"citations": citations_dicts})

        t_gen = time.perf_counter()
        chunks_collected: list[str] = []
        async for evt_type, text_piece in stream_rag_answer(
            query=payload.query,
            citations=search_out.results,
            override=payload.llm_config,
        ):
            if evt_type == "notice":
                yield _sse("notice", {"message": text_piece})
            else:
                chunks_collected.append(text_piece)
                yield _sse("token", {"delta": text_piece})

        generation_ms = round((time.perf_counter() - t_gen) * 1000, 2)
        full_answer = "".join(chunks_collected)
        est_tokens = max(1, (len(payload.query) + len(full_answer)) // 3)
        top_rrf = search_out.results[0].rrf_score if search_out.results else 0.0

        metrics_payload = {
            "provider": provider,
            "model": model_name,
            "retrieval_ms": search_out.retrieval_ms,
            "generation_ms": generation_ms,
            "total_chunks_scanned": search_out.total_chunks_scanned,
            "citation_count": len(search_out.results),
            "top_rrf_score": top_rrf,
            "estimated_tokens": est_tokens,
        }

        async with async_session_factory() as write_db:
            assistant_msg = ChatMessage(
                session_id=session_id,
                role="assistant",
                content=full_answer,
                citations_json=json.dumps(citations_dicts, ensure_ascii=False),
                metrics_json=json.dumps(metrics_payload, ensure_ascii=False),
            )
            metric_row = QueryMetric(
                workspace_id=workspace_id,
                query_text=payload.query.strip()[:500],
                provider=provider,
                model_name=model_name,
                retrieval_ms=search_out.retrieval_ms,
                generation_ms=generation_ms,
                citation_count=len(search_out.results),
                top_rrf_score=top_rrf,
                estimated_tokens=est_tokens,
            )
            write_db.add(assistant_msg)
            write_db.add(metric_row)
            await write_db.commit()
            await write_db.refresh(assistant_msg)

            yield _sse(
                "done",
                {
                    "message_id": assistant_msg.id,
                    "session_id": session_id,
                    "metrics": metrics_payload,
                },
            )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
