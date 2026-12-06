"use client";

import { useRef, useState } from "react";
import {
  CheckCircle2,
  FileCode2,
  FileText,
  FolderPlus,
  Loader2,
  MessageSquare,
  Plus,
  Trash2,
  UploadCloud,
  AlertCircle,
} from "lucide-react";
import type { ChatSession, DocumentItem, Workspace } from "@/lib/types";

interface SidebarProps {
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  documents: DocumentItem[];
  sessions: ChatSession[];
  activeSessionId: string | null;
  activeDocId: string | null;
  uploading: boolean;
  onSelectWorkspace: (id: string) => void;
  onCreateWorkspace: (name: string, description: string) => Promise<void>;
  onUploadFiles: (files: FileList | File[]) => Promise<void>;
  onSelectDocument: (docId: string) => void;
  onDeleteDocument: (docId: string) => Promise<void>;
  onSelectSession: (sessionId: string | null) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function Sidebar({
  workspaces,
  activeWorkspaceId,
  documents,
  sessions,
  activeSessionId,
  activeDocId,
  uploading,
  onSelectWorkspace,
  onCreateWorkspace,
  onUploadFiles,
  onSelectDocument,
  onDeleteDocument,
  onSelectSession,
}: SidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [creatingWs, setCreatingWs] = useState(false);
  const [wsName, setWsName] = useState("");
  const [wsDesc, setWsDesc] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const handleCreateWs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsName.trim()) return;
    await onCreateWorkspace(wsName.trim(), wsDesc.trim());
    setWsName("");
    setWsDesc("");
    setCreatingWs(false);
  };

  return (
    <aside className="w-72 shrink-0 border-r border-slate-800/80 bg-[#0d1018] flex flex-col h-full overflow-hidden">
      {/* Workspace Selector */}
      <div className="p-3.5 border-b border-slate-800/80 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            知识库工作空间
          </span>
          <button
            type="button"
            onClick={() => setCreatingWs((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            新建
          </button>
        </div>

        <select
          value={activeWorkspaceId || ""}
          onChange={(e) => onSelectWorkspace(e.target.value)}
          className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
        >
          {workspaces.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name} ({w.document_count} 文档)
            </option>
          ))}
        </select>

        {creatingWs && (
          <form
            onSubmit={handleCreateWs}
            className="rounded-xl bg-slate-950 border border-slate-800 p-2.5 space-y-2"
          >
            <input
              type="text"
              required
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              placeholder="工作空间名称（如：秋招八股）"
              className="w-full rounded bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
            />
            <input
              type="text"
              value={wsDesc}
              onChange={(e) => setWsDesc(e.target.value)}
              placeholder="简短描述（可选）"
              className="w-full rounded bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
            />
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setCreatingWs(false)}
                className="px-2 py-1 text-[11px] text-slate-400 hover:text-white"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-[11px] text-white font-medium"
              >
                创建
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Drag & Drop Upload Zone */}
      <div className="p-3.5 border-b border-slate-800/80">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.md,.markdown,.txt,.py,.ts,.tsx,.js,.jsx,.json,.sql,.go,.java,.rs,.yaml,.yml"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              onUploadFiles(e.target.files);
              e.target.value = "";
            }
          }}
        />
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files?.length) {
              onUploadFiles(e.dataTransfer.files);
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`cursor-pointer rounded-xl border border-dashed p-3 text-center transition ${
            dragOver
              ? "border-indigo-400 bg-indigo-500/15"
              : "border-slate-700/80 bg-slate-900/40 hover:border-indigo-500/60 hover:bg-slate-900/80"
          }`}
        >
          {uploading ? (
            <div className="flex items-center justify-center gap-2 text-xs text-indigo-300 py-1">
              <Loader2 className="w-4 h-4 animate-spin" />
              异步上传解析中...
            </div>
          ) : (
            <>
              <UploadCloud className="w-5 h-5 text-indigo-400 mx-auto mb-1" />
              <div className="text-xs font-medium text-slate-200">
                拖拽或点击上传文档
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                PDF / Markdown / TXT / 源码 · SHA-256 自动去重
              </div>
            </>
          )}
        </div>
      </div>

      {/* Document List */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        <div>
          <div className="flex items-center justify-between px-1 mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              已入库文档 ({documents.length})
            </span>
          </div>

          {documents.length === 0 ? (
            <p className="text-xs text-slate-500 px-2 py-4 text-center">
              暂无文档，上传后自动异步分块建索引
            </p>
          ) : (
            <div className="space-y-1.5">
              {documents.map((doc) => {
                const isSelected = doc.id === activeDocId;
                const Icon = doc.file_type === "code" ? FileCode2 : FileText;
                return (
                  <div
                    key={doc.id}
                    onClick={() => onSelectDocument(doc.id)}
                    className={`group rounded-lg p-2.5 cursor-pointer border transition ${
                      isSelected
                        ? "bg-indigo-500/15 border-indigo-500/50"
                        : "bg-slate-900/50 border-slate-800/60 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon className="w-4 h-4 text-indigo-400 shrink-0" />
                        <span className="text-xs font-medium text-slate-200 truncate">
                          {doc.filename}
                        </span>
                      </div>
                      <button
                        type="button"
                        title="删除文档"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteDocument(doc.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                      <span>
                        {doc.chunk_count} chunks · {formatBytes(doc.size_bytes)}
                      </span>
                      {doc.status === "ready" ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="w-3 h-3" />
                          就绪
                        </span>
                      ) : doc.status === "failed" ? (
                        <span
                          title={doc.error_message || "解析失败"}
                          className="inline-flex items-center gap-1 text-rose-400"
                        >
                          <AlertCircle className="w-3 h-3" />
                          失败
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-400">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          {doc.status} {doc.progress}%
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Chat Sessions */}
        <div className="pt-2 border-t border-slate-800/70">
          <div className="flex items-center justify-between px-1 mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              对话历史
            </span>
            <button
              type="button"
              onClick={() => onSelectSession(null)}
              className="inline-flex items-center gap-0.5 text-[11px] text-indigo-400 hover:text-indigo-300"
            >
              <Plus className="w-3 h-3" />
              新对话
            </button>
          </div>

          <div className="space-y-1">
            {sessions.slice(0, 10).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onSelectSession(s.id)}
                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-xs transition ${
                  s.id === activeSessionId
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                <span className="truncate flex-1">{s.title}</span>
                <span className="text-[10px] text-slate-500">{s.message_count}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
