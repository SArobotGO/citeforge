"use client";

import { useEffect, useRef } from "react";
import { BarChart3, BookOpen, FileText, Layers, Sparkles } from "lucide-react";
import type { DocumentDetail, RetrievedCitation } from "@/lib/types";

interface SourceInspectorProps {
  tab: "reader" | "inspector";
  onChangeTab: (tab: "reader" | "inspector") => void;
  documentDetail: DocumentDetail | null;
  highlightedChunkId: string | null;
  citations: RetrievedCitation[];
  onSelectCitation: (citation: RetrievedCitation) => void;
}

export function SourceInspector({
  tab,
  onChangeTab,
  documentDetail,
  highlightedChunkId,
  citations,
  onSelectCitation,
}: SourceInspectorProps) {
  const chunkRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (tab === "reader" && highlightedChunkId && chunkRefs.current[highlightedChunkId]) {
      chunkRefs.current[highlightedChunkId]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [tab, highlightedChunkId, documentDetail?.id]);

  const maxBm25 = Math.max(...citations.map((c) => c.bm25_score), 0.01);
  const maxRrf = Math.max(...citations.map((c) => c.rrf_score), 0.001);

  return (
    <aside className="w-[380px] xl:w-[420px] shrink-0 border-l border-slate-800/80 bg-[#0d1018] flex flex-col h-full overflow-hidden">
      {/* Tabs */}
      <div className="px-3.5 py-2.5 border-b border-slate-800/80 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChangeTab("reader")}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-medium transition ${
            tab === "reader"
              ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/40"
              : "text-slate-400 hover:text-slate-200 hover:bg-slate-900"
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          原文溯源阅读器
        </button>
        <button
          type="button"
          onClick={() => onChangeTab("inspector")}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-medium transition ${
            tab === "inspector"
              ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40"
              : "text-slate-400 hover:text-slate-200 hover:bg-slate-900"
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          检索透视 ({citations.length})
        </button>
      </div>

      {/* Tab 1: Source Reader */}
      {tab === "reader" && (
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {!documentDetail ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 text-slate-500 space-y-2">
              <FileText className="w-8 h-8 text-slate-700" />
              <p className="text-xs">
                点击左侧任意文档，或点击回答中的 <span className="text-indigo-400">[1]</span> 引用角标，在此查看分块原文与精准高亮。
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3">
                <div className="text-xs font-semibold text-white truncate">
                  {documentDetail.filename}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-2">
                  <span className="uppercase font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                    {documentDetail.file_type}
                  </span>
                  <span>{documentDetail.chunk_count} 个语义块</span>
                  <span>·</span>
                  <span>{documentDetail.char_count} 字符</span>
                </div>
              </div>

              {documentDetail.chunks.map((chunk) => {
                const isHighlighted = chunk.id === highlightedChunkId;
                const loc = chunk.page_number
                  ? `Page ${chunk.page_number}`
                  : chunk.line_start
                  ? `Lines ${chunk.line_start}-${chunk.line_end}`
                  : `Chunk #${chunk.chunk_index + 1}`;
                return (
                  <div
                    key={chunk.id}
                    ref={(el) => {
                      chunkRefs.current[chunk.id] = el;
                    }}
                    className={`rounded-xl border p-3.5 transition-all ${
                      isHighlighted
                        ? "bg-amber-500/10 border-amber-400/70 ring-1 ring-amber-400/40 shadow-lg shadow-amber-950/30"
                        : "bg-slate-900/50 border-slate-800/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span
                        className={`text-[11px] font-semibold truncate ${
                          isHighlighted ? "text-amber-300" : "text-indigo-300"
                        }`}
                      >
                        {chunk.heading || `Section ${chunk.chunk_index + 1}`}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        {loc}
                      </span>
                    </div>
                    <pre className="text-xs text-slate-300 whitespace-pre-wrap break-words font-sans leading-relaxed">
                      {chunk.content}
                    </pre>
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}

      {/* Tab 2: Hybrid Retrieval Score Inspector */}
      {tab === "inspector" && (
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {citations.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 text-slate-500 space-y-2">
              <Layers className="w-8 h-8 text-slate-700" />
              <p className="text-xs">
                发送一次问答后，这里会实时展示双路混合检索的 BM25、语义向量与 RRF 融合打分细节。
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-emerald-500/5 border border-emerald-500/20 p-3 text-[11px] text-emerald-200/90 leading-relaxed">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-300 mb-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  RRF 融合公式透视
                </div>
                <code className="font-mono text-[10px] text-emerald-200">
                  RRF = (1-α)/(60+rank_bm25) + α/(60+rank_vec)
                </code>
              </div>

              {citations.map((c) => {
                const bm25Pct = Math.min(100, Math.round((c.bm25_score / maxBm25) * 100));
                const vecPct = Math.min(100, Math.round(c.vector_score * 100));
                const rrfPct = Math.min(100, Math.round((c.rrf_score / maxRrf) * 100));
                const active = c.chunk_id === highlightedChunkId;

                return (
                  <div
                    key={c.chunk_id}
                    onClick={() => onSelectCitation(c)}
                    className={`cursor-pointer rounded-xl border p-3.5 space-y-2.5 transition ${
                      active
                        ? "bg-indigo-500/15 border-indigo-400/60"
                        : "bg-slate-900/60 border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-mono text-[11px] font-bold">
                          #{c.citation_index}
                        </span>
                        <span className="text-xs font-semibold text-white truncate">
                          {c.heading}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-emerald-400 shrink-0">
                        RRF {c.rrf_score.toFixed(4)}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-400 truncate">
                      {c.filename}
                      {c.page_number
                        ? ` · Page ${c.page_number}`
                        : c.line_start
                        ? ` · L${c.line_start}-${c.line_end}`
                        : ""}
                    </div>

                    {/* Score Bars */}
                    <div className="space-y-1.5 text-[10px] font-mono">
                      <div>
                        <div className="flex justify-between text-slate-400 mb-0.5">
                          <span>BM25 词法 {c.bm25_rank ? `(Rank #${c.bm25_rank})` : "(未命中)"}</span>
                          <span className="text-sky-300">{c.bm25_score.toFixed(3)}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-sky-400 rounded-full"
                            style={{ width: `${bm25Pct}%` }}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-slate-400 mb-0.5">
                          <span>Vector 向量 {c.vector_rank ? `(Rank #${c.vector_rank})` : ""}</span>
                          <span className="text-violet-300">{c.vector_score.toFixed(3)}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-violet-400 rounded-full"
                            style={{ width: `${vecPct}%` }}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-slate-400 mb-0.5">
                          <span>RRF 融合综合</span>
                          <span className="text-emerald-300">{c.rrf_score.toFixed(4)}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-emerald-400 rounded-full"
                            style={{ width: `${rrfPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-400 line-clamp-2 pt-1 border-t border-slate-800/70">
                      {c.excerpt}
                    </p>
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}
    </aside>
  );
}
