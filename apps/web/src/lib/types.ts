export interface User {
  id: string;
  email: string;
  name: string;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface Workspace {
  id: string;
  name: string;
  description: string;
  document_count: number;
  chunk_count: number;
  flashcard_count: number;
  created_at: string;
}

export interface DocumentChunk {
  id: string;
  document_id: string;
  chunk_index: number;
  heading: string;
  page_number: number | null;
  line_start: number | null;
  line_end: number | null;
  content: string;
  token_count: number;
}

export interface DocumentItem {
  id: string;
  workspace_id: string;
  filename: string;
  file_type: string;
  size_bytes: number;
  content_hash: string;
  status: "queued" | "parsing" | "indexing" | "ready" | "failed" | string;
  progress: number;
  error_message: string | null;
  chunk_count: number;
  char_count: number;
  created_at: string;
  updated_at: string;
}

export interface DocumentDetail extends DocumentItem {
  chunks: DocumentChunk[];
}

export interface RetrievedCitation {
  citation_index: number;
  chunk_id: string;
  document_id: string;
  filename: string;
  file_type: string;
  heading: string;
  page_number: number | null;
  line_start: number | null;
  line_end: number | null;
  excerpt: string;
  content: string;
  bm25_score: number;
  vector_score: number;
  rrf_score: number;
  bm25_rank: number | null;
  vector_rank: number | null;
}

export interface ChatMetrics {
  provider?: string;
  model?: string;
  retrieval_ms?: number;
  generation_ms?: number;
  total_chunks_scanned?: number;
  citation_count?: number;
  top_rrf_score?: number;
  estimated_tokens?: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: RetrievedCitation[];
  metrics: ChatMetrics;
  created_at: string;
}

export interface ChatSession {
  id: string;
  workspace_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface Flashcard {
  id: string;
  workspace_id: string;
  document_id: string | null;
  chunk_id: string | null;
  question: string;
  answer: string;
  source_excerpt: string;
  source_label: string;
  repetitions: number;
  interval_days: number;
  ease_factor: number;
  next_review_at: string;
  last_reviewed_at: string | null;
  created_at: string;
}

export interface RecentQueryMetric {
  id: string;
  query_text: string;
  provider: string;
  model_name: string;
  retrieval_ms: number;
  generation_ms: number;
  citation_count: number;
  top_rrf_score: number;
  estimated_tokens: number;
  created_at: string;
}

export interface WorkspaceAnalytics {
  total_documents: number;
  ready_documents: number;
  total_chunks: number;
  total_queries: number;
  avg_retrieval_ms: number;
  avg_generation_ms: number;
  avg_citations_per_query: number;
  total_estimated_tokens: number;
  total_flashcards: number;
  due_flashcards: number;
  mastered_flashcards: number;
  recent_queries: RecentQueryMetric[];
}

export interface LLMConfig {
  provider: "local" | "ollama" | "openai";
  base_url?: string;
  api_key?: string;
  model?: string;
}
