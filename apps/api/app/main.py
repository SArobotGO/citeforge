from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import async_session_factory, init_db
from app.routers import analytics, auth, chat, documents, flashcards, health, workspaces
from app.services.seed import ensure_demo_workspace


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    async with async_session_factory() as db:
        await ensure_demo_workspace(db)
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Local-first citation-grounded Hybrid RAG knowledge base & SM-2 study workbench.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=settings.cors_origin_regex or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(workspaces.router)
app.include_router(documents.router)
app.include_router(chat.router)
app.include_router(flashcards.router)
app.include_router(analytics.router)
