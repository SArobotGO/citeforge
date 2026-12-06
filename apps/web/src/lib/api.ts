import type {
  AuthResponse,
  ChatMessage,
  ChatMetrics,
  ChatSession,
  DocumentDetail,
  DocumentItem,
  Flashcard,
  LLMConfig,
  RetrievedCitation,
  User,
  Workspace,
  WorkspaceAnalytics,
} from "./types";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
).replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const mergedHeaders: Record<string, string> = {
    ...(headers as Record<string, string> | undefined),
  };
  if (token) {
    mergedHeaders.Authorization = `Bearer ${token}`;
  }
  if (!(rest.body instanceof FormData) && !mergedHeaders["Content-Type"]) {
    mergedHeaders["Content-Type"] = "application/json";
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: mergedHeaders,
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.detail) {
        detail =
          typeof errBody.detail === "string"
            ? errBody.detail
            : JSON.stringify(errBody.detail);
      }
    } catch {
      // ignore json parse error
    }
    throw new ApiError(detail, res.status);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const api = {
  // Auth
  register: (payload: { email: string; name: string; password: string }) =>
    request<AuthResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  demoLogin: () =>
    request<AuthResponse>("/api/auth/demo", {
      method: "POST",
    }),

  getMe: (token: string) => request<User>("/api/auth/me", { token }),

  // Workspaces
  listWorkspaces: (token: string) =>
    request<Workspace[]>("/api/workspaces", { token }),

  createWorkspace: (
    token: string,
    payload: { name: string; description: string }
  ) =>
    request<Workspace>("/api/workspaces", {
      method: "POST",
      token,
      body: JSON.stringify(payload),
    }),

  deleteWorkspace: (token: string, workspaceId: string) =>
    request<void>(`/api/workspaces/${workspaceId}`, {
      method: "DELETE",
      token,
    }),

  // Documents
  listDocuments: (token: string, workspaceId: string) =>
    request<DocumentItem[]>(`/api/workspaces/${workspaceId}/documents`, {
      token,
    }),

  getDocumentDetail: (
    token: string,
    workspaceId: string,
    documentId: string
  ) =>
    request<DocumentDetail>(
      `/api/workspaces/${workspaceId}/documents/${documentId}`,
      { token }
    ),

  uploadDocument: (token: string, workspaceId: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<DocumentItem>(
      `/api/workspaces/${workspaceId}/documents/upload`,
      {
        method: "POST",
        token,
        body: form,
      }
    );
  },

  deleteDocument: (token: string, workspaceId: string, documentId: string) =>
    request<void>(`/api/workspaces/${workspaceId}/documents/${documentId}`, {
      method: "DELETE",
      token,
    }),

  // Chat sessions
  listSessions: (token: string, workspaceId: string) =>
    request<ChatSession[]>(`/api/workspaces/${workspaceId}/sessions`, {
      token,
    }),

  listMessages: (token: string, workspaceId: string, sessionId: string) =>
    request<ChatMessage[]>(
      `/api/workspaces/${workspaceId}/sessions/${sessionId}/messages`,
      { token }
    ),

  // Flashcards
  listFlashcards: (token: string, workspaceId: string, dueOnly = false) =>
    request<Flashcard[]>(
      `/api/workspaces/${workspaceId}/flashcards?due_only=${dueOnly}`,
      { token }
    ),

  generateFlashcards: (
    token: string,
    workspaceId: string,
    payload: { document_id?: string | null; count?: number }
  ) =>
    request<Flashcard[]>(`/api/workspaces/${workspaceId}/flashcards/generate`, {
      method: "POST",
      token,
      body: JSON.stringify(payload),
    }),

  reviewFlashcard: (
    token: string,
    workspaceId: string,
    cardId: string,
    quality: number
  ) =>
    request<Flashcard>(
      `/api/workspaces/${workspaceId}/flashcards/${cardId}/review`,
      {
        method: "POST",
        token,
        body: JSON.stringify({ quality }),
      }
    ),

  deleteFlashcard: (token: string, workspaceId: string, cardId: string) =>
    request<void>(`/api/workspaces/${workspaceId}/flashcards/${cardId}`, {
      method: "DELETE",
      token,
    }),

  // Analytics
  getAnalytics: (token: string, workspaceId: string) =>
    request<WorkspaceAnalytics>(`/api/workspaces/${workspaceId}/analytics`, {
      token,
    }),
};

export interface StreamChatCallbacks {
  onMeta?: (meta: {
    session_id: string;
    provider: string;
    model: string;
    retrieval_ms: number;
    total_chunks_scanned: number;
  }) => void;
  onCitations?: (citations: RetrievedCitation[]) => void;
  onToken?: (delta: string) => void;
  onNotice?: (message: string) => void;
  onDone?: (payload: {
    message_id: string;
    session_id: string;
    metrics: ChatMetrics;
  }) => void;
}

export async function streamWorkspaceChat(
  token: string,
  workspaceId: string,
  body: {
    query: string;
    session_id?: string | null;
    top_k?: number;
    alpha?: number;
    document_ids?: string[] | null;
    llm_config?: LLMConfig;
  },
  callbacks: StreamChatCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(
    `${API_BASE}/api/workspaces/${workspaceId}/chat/stream`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      signal,
    }
  );

  if (!res.ok || !res.body) {
    let msg = `Stream error (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new ApiError(msg, res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const frames = buffer.split("\n\n");
    buffer = frames.pop() || "";

    for (const frame of frames) {
      let eventName = "message";
      const dataLines: string[] = [];
      for (const line of frame.split("\n")) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (!dataLines.length) continue;
      const parsed = JSON.parse(dataLines.join("\n"));
      if (eventName === "meta") callbacks.onMeta?.(parsed);
      else if (eventName === "citations")
        callbacks.onCitations?.(parsed.citations || []);
      else if (eventName === "token") callbacks.onToken?.(parsed.delta || "");
      else if (eventName === "notice")
        callbacks.onNotice?.(parsed.message || "");
      else if (eventName === "done") callbacks.onDone?.(parsed);
    }
  }
}
