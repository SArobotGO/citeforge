"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Brain,
  LogOut,
  MessageSquareText,
  Settings2,
  Sparkles,
} from "lucide-react";
import { AnalyticsPane } from "@/components/AnalyticsPane";
import { AuthScreen } from "@/components/AuthScreen";
import { ChatPane } from "@/components/ChatPane";
import { FlashcardStudio } from "@/components/FlashcardStudio";
import { SettingsModal } from "@/components/SettingsModal";
import { Sidebar } from "@/components/Sidebar";
import { SourceInspector } from "@/components/SourceInspector";
import { api, streamWorkspaceChat } from "@/lib/api";
import type {
  AuthResponse,
  ChatMessage,
  ChatSession,
  DocumentDetail,
  DocumentItem,
  Flashcard,
  LLMConfig,
  RetrievedCitation,
  User,
  Workspace,
  WorkspaceAnalytics,
} from "@/lib/types";

const TOKEN_KEY = "citeforge_token";
const LLM_CONFIG_KEY = "citeforge_llm_config";

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [analytics, setAnalytics] = useState<WorkspaceAnalytics | null>(null);

  const [centerTab, setCenterTab] = useState<"chat" | "flashcards" | "analytics">("chat");
  const [inspectorTab, setInspectorTab] = useState<"reader" | "inspector">("reader");
  const [activeDocDetail, setActiveDocDetail] = useState<DocumentDetail | null>(null);
  const [highlightedChunkId, setHighlightedChunkId] = useState<string | null>(null);
  const [latestCitations, setLatestCitations] = useState<RetrievedCitation[]>([]);

  const [uploading, setUploading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [generatingCards, setGeneratingCards] = useState(false);
  const [alpha, setAlpha] = useState(0.5);
  const [topK, setTopK] = useState(5);
  const [toast, setToast] = useState<string | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [llmConfig, setLlmConfig] = useState<LLMConfig>({ provider: "local" });
  const abortRef = useRef<AbortController | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  // Restore saved session & LLM settings
  useEffect(() => {
    const savedCfg = localStorage.getItem(LLM_CONFIG_KEY);
    if (savedCfg) {
      try {
        setLlmConfig(JSON.parse(savedCfg));
      } catch {
        // ignore invalid config
      }
    }
    const savedToken = localStorage.getItem(TOKEN_KEY);
    if (!savedToken) {
      setBooting(false);
      return;
    }
    api
      .getMe(savedToken)
      .then((u) => {
        setToken(savedToken);
        setUser(u);
      })
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY);
      })
      .finally(() => setBooting(false));
  }, []);

  const loadWorkspaceData = useCallback(
    async (authToken: string, wsId: string) => {
      const [docs, sess, cards, stats] = await Promise.all([
        api.listDocuments(authToken, wsId),
        api.listSessions(authToken, wsId),
        api.listFlashcards(authToken, wsId),
        api.getAnalytics(authToken, wsId),
      ]);
      setDocuments(docs);
      setSessions(sess);
      setFlashcards(cards);
      setAnalytics(stats);

      if (docs.length > 0 && docs[0].status === "ready") {
        const detail = await api.getDocumentDetail(authToken, wsId, docs[0].id);
        setActiveDocDetail(detail);
      } else {
        setActiveDocDetail(null);
      }
    },
    []
  );

  // Load workspaces after login
  useEffect(() => {
    if (!token) return;
    api
      .listWorkspaces(token)
      .then((wsList) => {
        setWorkspaces(wsList);
        if (wsList.length > 0) {
          const targetId = activeWorkspaceId && wsList.some((w) => w.id === activeWorkspaceId)
            ? activeWorkspaceId
            : wsList[0].id;
          setActiveWorkspaceId(targetId);
          loadWorkspaceData(token, targetId);
        }
      })
      .catch((err) => notify(err.message || "加载工作空间失败"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Poll documents while any document is queued/parsing/indexing
  useEffect(() => {
    if (!token || !activeWorkspaceId) return;
    const hasPending = documents.some(
      (d) => d.status === "queued" || d.status === "parsing" || d.status === "indexing"
    );
    if (!hasPending) return;
    const timer = setInterval(async () => {
      try {
        const docs = await api.listDocuments(token, activeWorkspaceId);
        setDocuments(docs);
        if (!docs.some((d) => d.status !== "ready" && d.status !== "failed")) {
          const wsList = await api.listWorkspaces(token);
          setWorkspaces(wsList);
          const stats = await api.getAnalytics(token, activeWorkspaceId);
          setAnalytics(stats);
        }
      } catch {
        // ignore transient poll errors
      }
    }, 1200);
    return () => clearInterval(timer);
  }, [token, activeWorkspaceId, documents]);

  const handleAuthenticated = (auth: AuthResponse) => {
    localStorage.setItem(TOKEN_KEY, auth.access_token);
    setToken(auth.access_token);
    setUser(auth.user);
  };

  const handleLogout = () => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setWorkspaces([]);
    setActiveWorkspaceId(null);
    setMessages([]);
    setDocuments([]);
  };

  const handleSelectWorkspace = async (wsId: string) => {
    if (!token) return;
    setActiveWorkspaceId(wsId);
    setActiveSessionId(null);
    setMessages([]);
    setLatestCitations([]);
    setHighlightedChunkId(null);
    await loadWorkspaceData(token, wsId);
  };

  const handleCreateWorkspace = async (name: string, description: string) => {
    if (!token) return;
    const created = await api.createWorkspace(token, { name, description });
    const nextList = [created, ...workspaces];
    setWorkspaces(nextList);
    await handleSelectWorkspace(created.id);
    notify(`已创建工作空间「${created.name}」`);
  };

  const handleUploadFiles = async (files: FileList | File[]) => {
    if (!token || !activeWorkspaceId) return;
    setUploading(true);
    try {
      const list = Array.from(files);
      for (const file of list) {
        await api.uploadDocument(token, activeWorkspaceId, file);
      }
      const docs = await api.listDocuments(token, activeWorkspaceId);
      setDocuments(docs);
      const wsList = await api.listWorkspaces(token);
      setWorkspaces(wsList);
      notify(`已提交 ${list.length} 个文件进入异步解析队列`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "上传失败");
    } finally {
      setUploading(false);
    }
  };

  const handleSelectDocument = async (docId: string, highlightChunk?: string | null) => {
    if (!token || !activeWorkspaceId) return;
    try {
      const detail = await api.getDocumentDetail(token, activeWorkspaceId, docId);
      setActiveDocDetail(detail);
      setHighlightedChunkId(highlightChunk ?? null);
      setInspectorTab("reader");
    } catch (err) {
      notify(err instanceof Error ? err.message : "无法读取文档详情");
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    if (!token || !activeWorkspaceId) return;
    await api.deleteDocument(token, activeWorkspaceId, docId);
    const docs = await api.listDocuments(token, activeWorkspaceId);
    setDocuments(docs);
    if (activeDocDetail?.id === docId) setActiveDocDetail(null);
    const wsList = await api.listWorkspaces(token);
    setWorkspaces(wsList);
    notify("文档已删除");
  };

  const handleSelectSession = async (sessionId: string | null) => {
    setActiveSessionId(sessionId);
    setCenterTab("chat");
    if (!sessionId || !token || !activeWorkspaceId) {
      setMessages([]);
      setLatestCitations([]);
      return;
    }
    const msgs = await api.listMessages(token, activeWorkspaceId, sessionId);
    setMessages(msgs);
    const lastAssistant = [...msgs].reverse().find((m) => m.role === "assistant");
    if (lastAssistant?.citations?.length) {
      setLatestCitations(lastAssistant.citations);
    }
  };

  const handleSendQuery = async (query: string) => {
    if (!token || !activeWorkspaceId || streaming) return;
    setCenterTab("chat");

    const userMsg: ChatMessage = {
      id: `tmp-u-${Date.now()}`,
      role: "user",
      content: query,
      citations: [],
      metrics: {},
      created_at: new Date().toISOString(),
    };
    const assistantTmpId = `tmp-a-${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantTmpId,
      role: "assistant",
      content: "",
      citations: [],
      metrics: {},
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamWorkspaceChat(
        token,
        activeWorkspaceId,
        {
          query,
          session_id: activeSessionId,
          top_k: topK,
          alpha,
          llm_config: llmConfig,
        },
        {
          onMeta: (meta) => {
            setActiveSessionId(meta.session_id);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTmpId
                  ? {
                      ...m,
                      metrics: {
                        provider: meta.provider,
                        model: meta.model,
                        retrieval_ms: meta.retrieval_ms,
                        total_chunks_scanned: meta.total_chunks_scanned,
                      },
                    }
                  : m
              )
            );
          },
          onCitations: (citations) => {
            setLatestCitations(citations);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTmpId ? { ...m, citations } : m
              )
            );
            if (citations.length > 0) {
              setInspectorTab("inspector");
            }
          },
          onToken: (delta) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTmpId ? { ...m, content: m.content + delta } : m
              )
            );
          },
          onNotice: (noticeMsg) => notify(noticeMsg),
          onDone: async (payload) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantTmpId
                  ? { ...m, id: payload.message_id, metrics: payload.metrics }
                  : m
              )
            );
            const [sess, stats] = await Promise.all([
              api.listSessions(token, activeWorkspaceId),
              api.getAnalytics(token, activeWorkspaceId),
            ]);
            setSessions(sess);
            setAnalytics(stats);
          },
        },
        controller.signal
      );
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        const errMsg =
          err instanceof Error && err.message && err.message !== "Failed to fetch"
            ? err.message
            : "无法连接到后端 API 服务（请确认 FastAPI 8000 端口正在运行）";
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantTmpId && !m.content
              ? { ...m, content: `⚠️ 请求失败：${errMsg}` }
              : m
          )
        );
        notify(errMsg);
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantTmpId && !m.content
              ? { ...m, content: "（已手动停止生成）" }
              : m
          )
        );
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleSelectCitation = (
    citation: RetrievedCitation,
    allCitations?: RetrievedCitation[]
  ) => {
    if (allCitations) setLatestCitations(allCitations);
    handleSelectDocument(citation.document_id, citation.chunk_id);
  };

  const handleGenerateFlashcards = async () => {
    if (!token || !activeWorkspaceId) return;
    setGeneratingCards(true);
    try {
      await api.generateFlashcards(token, activeWorkspaceId, { count: 5 });
      const [cards, stats] = await Promise.all([
        api.listFlashcards(token, activeWorkspaceId),
        api.getAnalytics(token, activeWorkspaceId),
      ]);
      setFlashcards(cards);
      setAnalytics(stats);
      notify("已基于知识库生成新的溯源复习闪卡");
    } catch (err) {
      notify(err instanceof Error ? err.message : "生成闪卡失败");
    } finally {
      setGeneratingCards(false);
    }
  };

  const handleReviewFlashcard = async (cardId: string, quality: number) => {
    if (!token || !activeWorkspaceId) return;
    await api.reviewFlashcard(token, activeWorkspaceId, cardId, quality);
    const [cards, stats] = await Promise.all([
      api.listFlashcards(token, activeWorkspaceId),
      api.getAnalytics(token, activeWorkspaceId),
    ]);
    setFlashcards(cards);
    setAnalytics(stats);
  };

  const handleDeleteFlashcard = async (cardId: string) => {
    if (!token || !activeWorkspaceId) return;
    await api.deleteFlashcard(token, activeWorkspaceId, cardId);
    setFlashcards((prev) => prev.filter((c) => c.id !== cardId));
  };

  if (booting) {
    return (
      <div className="h-screen bg-[#090b10] flex items-center justify-center text-xs text-slate-400">
        正在初始化 CiteForge 工作台...
      </div>
    );
  }

  if (!token || !user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const providerLabel =
    llmConfig.provider === "local"
      ? "local-grounded"
      : `${llmConfig.provider}:${llmConfig.model || "default"}`;

  return (
    <div className="h-screen flex flex-col bg-[#090b10] text-slate-100 overflow-hidden">
      {/* Top Global Header */}
      <header className="h-13 shrink-0 px-4 py-2.5 border-b border-slate-800/80 bg-[#0d1018] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 font-bold text-sm tracking-tight text-white">
            <span className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center shadow-md shadow-indigo-600/30">
              <Sparkles className="w-4 h-4 text-white" />
            </span>
            CiteForge
          </div>

          <nav className="flex items-center gap-1 ml-2 bg-slate-950/90 p-1 rounded-xl border border-slate-800/80">
            {(
              [
                { id: "chat", label: "溯源问答", icon: MessageSquareText },
                { id: "flashcards", label: `SM-2 闪卡 (${flashcards.length})`, icon: Brain },
                { id: "analytics", label: "可观测面板", icon: Activity },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = centerTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCenterTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition ${
                    active
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300"
          >
            <Settings2 className="w-3.5 h-3.5 text-indigo-400" />
            模型配置
          </button>

          <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-800 text-xs text-slate-400">
            <span>{user.name}</span>
            <button
              type="button"
              onClick={handleLogout}
              title="退出登录"
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-rose-300 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main 3-Pane Body */}
      <main className="flex-1 min-h-0 flex overflow-hidden">
        <Sidebar
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          documents={documents}
          sessions={sessions}
          activeSessionId={activeSessionId}
          activeDocId={activeDocDetail?.id || null}
          uploading={uploading}
          onSelectWorkspace={handleSelectWorkspace}
          onCreateWorkspace={handleCreateWorkspace}
          onUploadFiles={handleUploadFiles}
          onSelectDocument={(id) => handleSelectDocument(id, null)}
          onDeleteDocument={handleDeleteDocument}
          onSelectSession={handleSelectSession}
        />

        {centerTab === "chat" && (
          <ChatPane
            messages={messages}
            streaming={streaming}
            alpha={alpha}
            topK={topK}
            providerLabel={providerLabel}
            onChangeAlpha={setAlpha}
            onChangeTopK={setTopK}
            onSend={handleSendQuery}
            onStop={() => abortRef.current?.abort()}
            onSelectCitation={handleSelectCitation}
          />
        )}

        {centerTab === "flashcards" && (
          <FlashcardStudio
            cards={flashcards}
            generating={generatingCards}
            onGenerate={handleGenerateFlashcards}
            onReview={handleReviewFlashcard}
            onDelete={handleDeleteFlashcard}
            onJumpToSource={(docId, chunkId) => {
              if (docId) handleSelectDocument(docId, chunkId);
            }}
          />
        )}

        {centerTab === "analytics" && (
          <AnalyticsPane
            analytics={analytics}
            onRefresh={() => {
              if (token && activeWorkspaceId) {
                api.getAnalytics(token, activeWorkspaceId).then(setAnalytics);
              }
            }}
          />
        )}

        <SourceInspector
          tab={inspectorTab}
          onChangeTab={setInspectorTab}
          documentDetail={activeDocDetail}
          highlightedChunkId={highlightedChunkId}
          citations={latestCitations}
          onSelectCitation={(c) => handleSelectCitation(c)}
        />
      </main>

      {/* Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        config={llmConfig}
        onSave={(next) => {
          setLlmConfig(next);
          localStorage.setItem(LLM_CONFIG_KEY, JSON.stringify(next));
          notify(`已切换模型引擎：${next.provider}`);
        }}
        onClose={() => setSettingsOpen(false)}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 border border-indigo-500/40 px-4 py-2.5 text-xs text-indigo-100 shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
