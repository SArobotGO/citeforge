from datetime import datetime
from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, EmailStr, Field


# ---------- Auth ----------
class RegisterRequest(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    name: str
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------- Workspaces ----------
class WorkspaceCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=1000)


class WorkspaceOut(BaseModel):
    id: str
    name: str
    description: str
    document_count: int = 0
    chunk_count: int = 0
    flashcard_count: int = 0
    created_at: datetime


# ---------- Documents & Chunks ----------
class ChunkOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    document_id: str
    chunk_index: int
    heading: str
    page_number: int | None
    line_start: int | None
    line_end: int | None
    content: str
    token_count: int


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    filename: str
    file_type: str
    size_bytes: int
    content_hash: str
    status: str
    progress: int
    error_message: str | None
    chunk_count: int
    char_count: int
    created_at: datetime
    updated_at: datetime


class DocumentDetailOut(DocumentOut):
    chunks: list[ChunkOut] = []


# ---------- Retrieval & Citations ----------
class RetrievedCitation(BaseModel):
    citation_index: int
    chunk_id: str
    document_id: str
    filename: str
    file_type: str
    heading: str
    page_number: int | None = None
    line_start: int | None = None
    line_end: int | None = None
    excerpt: str
    content: str
    bm25_score: float
    vector_score: float
    rrf_score: float
    bm25_rank: int | None = None
    vector_rank: int | None = None


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    top_k: int = Field(default=5, ge=1, le=20)
    alpha: float = Field(default=0.5, ge=0.0, le=1.0)
    document_ids: list[str] | None = None


class SearchResponse(BaseModel):
    query: str
    retrieval_ms: float
    total_chunks_scanned: int
    results: list[RetrievedCitation]


# ---------- Runtime LLM Override ----------
class LLMConfigOverride(BaseModel):
    provider: Literal["local", "ollama", "openai"] = "local"
    base_url: str | None = None
    api_key: str | None = None
    model: str | None = None


# ---------- Chat ----------
class ChatSessionCreate(BaseModel):
    title: str = Field(default="New Study Session", max_length=200)


class ChatMessageOut(BaseModel):
    id: str
    role: str
    content: str
    citations: list[RetrievedCitation] = []
    metrics: dict[str, Any] = {}
    created_at: datetime


class ChatSessionOut(BaseModel):
    id: str
    workspace_id: str
    title: str
    created_at: datetime
    updated_at: datetime
    message_count: int = 0


class ChatStreamRequest(BaseModel):
    query: str = Field(min_length=1, max_length=4000)
    session_id: str | None = None
    top_k: int = Field(default=5, ge=1, le=12)
    alpha: float = Field(default=0.5, ge=0.0, le=1.0)
    document_ids: list[str] | None = None
    llm_config: LLMConfigOverride | None = None


# ---------- Flashcards ----------
class FlashcardGenerateRequest(BaseModel):
    document_id: str | None = None
    count: int = Field(default=5, ge=1, le=15)
    llm_config: LLMConfigOverride | None = None


class FlashcardReviewRequest(BaseModel):
    quality: int = Field(ge=0, le=5, description="SM-2 quality rating from 0 (blackout) to 5 (perfect)")


class FlashcardOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    document_id: str | None
    chunk_id: str | None
    question: str
    answer: str
    source_excerpt: str
    source_label: str
    repetitions: int
    interval_days: int
    ease_factor: float
    next_review_at: datetime
    last_reviewed_at: datetime | None
    created_at: datetime


# ---------- Analytics ----------
class RecentQueryOut(BaseModel):
    id: str
    query_text: str
    provider: str
    model_name: str
    retrieval_ms: float
    generation_ms: float
    citation_count: int
    top_rrf_score: float
    estimated_tokens: int
    created_at: datetime


class WorkspaceAnalyticsOut(BaseModel):
    total_documents: int
    ready_documents: int
    total_chunks: int
    total_queries: int
    avg_retrieval_ms: float
    avg_generation_ms: float
    avg_citations_per_query: float
    total_estimated_tokens: int
    total_flashcards: int
    due_flashcards: int
    mastered_flashcards: int
    recent_queries: list[RecentQueryOut]
