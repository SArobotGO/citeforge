"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  BookOpen,
  Gauge,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  Square,
} from "lucide-react";
import type { ChatMessage, RetrievedCitation } from "@/lib/types";

interface ChatPaneProps {
  messages: ChatMessage[];
  streaming: boolean;
  alpha: number;
  topK: number;
  providerLabel: string;
  onChangeAlpha: (val: number) => void;
  onChangeTopK: (val: number) => void;
  onSend: (query: string) => Promise<void>;
  onStop: () => void;
  onSelectCitation: (citation: RetrievedCitation, allCitations: RetrievedCitation[]) => void;
}

const STARTER_PROMPTS = [
  "为什么生产级 RAG 需要 BM25 + 向量双路检索，RRF 融合公式的优势是什么？",
  "异步入库流水线是如何做 SHA-256 去重和状态流转的？",
  "解释一下 SM-2 间隔重复算法在遗忘（quality < 3）和连续记牢时的间隔变化逻辑",
];

function renderWithCitations(
  text: string,
  citations: RetrievedCitation[],
  onSelectCitation: (citation: RetrievedCitation, allCitations: RetrievedCitation[]) => void
) {
  // Split lines and render clickable [1] badges + basic bold/code formatting safely
  const lines = text.split("\n");
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\[\d+\]|`[^`]+`|\*\*[^*]+\*\*)/g);
    return (
      <p key={lineIdx} className={line.trim() === "" ? "h-2" : "leading-relaxed"}>
        {parts.map((part, i) => {
          const citMatch = part.match(/^\[(\d+)\]$/);
          if (citMatch) {
            const num = Number(citMatch[1]);
            const target = citations.find((c) => c.citation_index === num);
            if (target) {
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => onSelectCitation(target, citations)}
                  title={`${target.filename} · ${target.heading} (RRF ${target.rrf_score})`}
                  className="inline-flex items-center justify-center mx-0.5 px-1.5 py-0.5 text-[11px] font-semibold rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 hover:bg-indigo-500 hover:text-white transition align-baseline"
                >
                  [{num}]
                </button>
              );
            }
          }
          if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            return (
              <strong key={i} className="font-semibold text-white">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
            return (
              <code
                key={i}
                className="px-1.5 py-0.5 rounded bg-slate-800/90 text-indigo-200 font-mono text-[12px]"
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          return <span key={i}>{part}</span>;
        })}
      </p>
    );
  });
}

export function ChatPane({
  messages,
  streaming,
  alpha,
  topK,
  providerLabel,
  onChangeAlpha,
  onChangeTopK,
  onSend,
  onStop,
  onSelectCitation,
}: ChatPaneProps) {
  const [input, setInput] = useState("");
  const [showTuning, setShowTuning] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = input.trim();
    if (!q || streaming) return;
    setInput("");
    await onSend(q);
  };

  return (
    <section className="flex-1 min-w-0 flex flex-col h-full bg-[#090b10]">
      {/* Top Control Strip */}
      <div className="px-5 py-2.5 border-b border-slate-800/80 flex items-center justify-between gap-3 bg-[#0b0e16]">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
          <span>SSE 流式溯源问答</span>
          <span className="px-2 py-0.5 rounded-full bg-slate-800/90 text-[11px] text-slate-300 font-mono">
            {providerLabel}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowTuning((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition ${
            showTuning
              ? "bg-indigo-500/15 border-indigo-500/40 text-indigo-300"
              : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          检索参数 α={alpha.toFixed(1)} · Top-{topK}
        </button>
      </div>

      {showTuning && (
        <div className="px-5 py-3 border-b border-slate-800/80 bg-[#0d111a] flex flex-wrap items-center gap-6 text-xs">
          <label className="flex items-center gap-3 text-slate-300">
            <span>混合权重 α（0=纯BM25 · 1=纯向量）</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={alpha}
              onChange={(e) => onChangeAlpha(Number(e.target.value))}
              className="w-32 accent-indigo-500"
            />
            <span className="font-mono text-indigo-300 w-7">{alpha.toFixed(1)}</span>
          </label>
          <label className="flex items-center gap-2 text-slate-300">
            <span>Top-K 召回条数</span>
            <select
              value={topK}
              onChange={(e) => onChangeTopK(Number(e.target.value))}
              className="rounded bg-slate-950 border border-slate-700 px-2 py-1 font-mono text-xs text-white"
            >
              {[3, 5, 8, 10].map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-5 py-6 space-y-6">
        {messages.length === 0 ? (
          <div className="max-w-2xl mx-auto pt-10 space-y-6">
            <div className="text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center mx-auto">
                <BookOpen className="w-5 h-5 text-indigo-400" />
              </div>
              <h2 className="text-lg font-semibold text-white">
                向你的知识库提问，每一句结论都可溯源
              </h2>
              <p className="text-xs text-slate-400">
                实时运行 BM25 + 向量 RRF 混合检索，点击回答中的 [1][2] 立即定位原文段落并查看打分拆解
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSend(prompt)}
                  className="text-left p-3.5 rounded-xl bg-slate-900/60 hover:bg-slate-900 border border-slate-800/80 hover:border-indigo-500/40 text-xs text-slate-300 hover:text-white transition"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-6">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={
                  msg.role === "user"
                    ? "flex justify-end"
                    : "flex justify-start"
                }
              >
                {msg.role === "user" ? (
                  <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-indigo-600/90 text-white px-4 py-3 text-sm leading-relaxed shadow-md">
                    {msg.content}
                  </div>
                ) : (
                  <div className="w-full rounded-2xl bg-[#10141f] border border-slate-800/90 p-4 sm:p-5 space-y-3.5">
                    <div className="text-sm text-slate-200 space-y-1.5">
                      {msg.content ? (
                        renderWithCitations(msg.content, msg.citations, onSelectCitation)
                      ) : streaming ? (
                        <span className="inline-flex items-center gap-2 text-xs text-slate-400">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                          正在检索并生成溯源回答...
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">（未收到回复内容）</span>
                      )}
                    </div>

                    {/* Citation Chips */}
                    {msg.citations.length > 0 && (
                      <div className="pt-3 border-t border-slate-800/80 space-y-2">
                        <div className="text-[11px] font-medium text-slate-400">
                          引用来源（点击定位原文 & 透视 RRF 打分）：
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.citations.map((c) => (
                            <button
                              key={c.chunk_id}
                              type="button"
                              onClick={() => onSelectCitation(c, msg.citations)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950/90 hover:bg-indigo-500/15 border border-slate-800 hover:border-indigo-500/40 text-[11px] text-slate-300 hover:text-indigo-200 transition"
                            >
                              <span className="font-mono font-semibold text-indigo-400">
                                [{c.citation_index}]
                              </span>
                              <span className="max-w-[160px] truncate">{c.filename}</span>
                              <span className="text-slate-500">
                                {c.page_number
                                  ? `P.${c.page_number}`
                                  : c.line_start
                                  ? `L${c.line_start}-${c.line_end}`
                                  : `#${c.citation_index}`}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Telemetry Footer */}
                    {msg.metrics && (msg.metrics.retrieval_ms !== undefined || msg.metrics.generation_ms !== undefined) && (
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-[10px] font-mono text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Gauge className="w-3 h-3 text-emerald-500" />
                          检索 {msg.metrics.retrieval_ms ?? 0} ms
                        </span>
                        {msg.metrics.generation_ms !== undefined && (
                          <span>生成 {msg.metrics.generation_ms} ms</span>
                        )}
                        {msg.metrics.total_chunks_scanned !== undefined && (
                          <span>扫描 {msg.metrics.total_chunks_scanned} chunks</span>
                        )}
                        {msg.metrics.model && <span>模型 {msg.metrics.model}</span>}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {/* Input Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-4 border-t border-slate-800/80 bg-[#0b0e16]"
      >
        <div className="max-w-3xl mx-auto flex items-end gap-2.5 rounded-2xl bg-slate-950 border border-slate-800 focus-within:border-indigo-500/70 p-2.5 transition">
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder="输入问题，Enter 发送（Shift+Enter 换行）..."
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 resize-none focus:outline-none px-2 py-1 max-h-36"
          />
          {streaming ? (
            <button
              type="button"
              onClick={onStop}
              className="p-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white transition shrink-0"
              title="停止生成"
            >
              <Square className="w-4 h-4 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white transition shrink-0"
              title="发送"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
