"use client";

import { useState } from "react";
import {
  Brain,
  CalendarClock,
  Eye,
  Loader2,
  RotateCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { Flashcard } from "@/lib/types";

interface FlashcardStudioProps {
  cards: Flashcard[];
  generating: boolean;
  onGenerate: () => Promise<void>;
  onReview: (cardId: string, quality: number) => Promise<void>;
  onDelete: (cardId: string) => Promise<void>;
  onJumpToSource: (documentId: string | null, chunkId: string | null) => void;
}

const SM2_BUTTONS = [
  { quality: 1, label: "忘了", sub: "1 天后重学", cls: "bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25" },
  { quality: 3, label: "模糊", sub: "勉强记起", cls: "bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25" },
  { quality: 4, label: "记得", sub: "正常推进", cls: "bg-sky-500/15 border-sky-500/40 text-sky-300 hover:bg-sky-500/25" },
  { quality: 5, label: "秒答", sub: "延长间隔", cls: "bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25" },
];

export function FlashcardStudio({
  cards,
  generating,
  onGenerate,
  onReview,
  onDelete,
  onJumpToSource,
}: FlashcardStudioProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  const safeIdx = cards.length ? activeIdx % cards.length : 0;
  const activeCard = cards[safeIdx] || null;

  const handleRate = async (quality: number) => {
    if (!activeCard || reviewing) return;
    setReviewing(true);
    try {
      await onReview(activeCard.id, quality);
      setRevealed(false);
      setActiveIdx((prev) => (prev + 1) % Math.max(1, cards.length));
    } finally {
      setReviewing(false);
    }
  };

  return (
    <section className="flex-1 min-w-0 overflow-y-auto p-6 bg-[#090b10]">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <Brain className="w-5 h-5 text-indigo-400" />
              SM-2 间隔重复复习闪卡
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              每张卡片均绑定原文 Chunk 溯源，按 SuperMemo SM-2 动态计算下次复习间隔与记忆难度因子 (EF)
            </p>
          </div>
          <button
            type="button"
            onClick={onGenerate}
            disabled={generating}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-medium text-white transition"
          >
            {generating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            从知识库生成新闪卡
          </button>
        </div>

        {!activeCard ? (
          <div className="rounded-2xl border border-dashed border-slate-800 p-12 text-center text-slate-500 space-y-3">
            <Brain className="w-10 h-10 mx-auto text-slate-700" />
            <p className="text-sm">当前工作空间还没有复习闪卡</p>
            <p className="text-xs">点击右上角按钮，从已索引文档中自动抽取带原文溯源的知识点卡片</p>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#10141f] border border-slate-800/90 p-6 sm:p-8 space-y-6 shadow-xl">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-mono">
                卡片 {safeIdx + 1} / {cards.length} · 连续掌握 {activeCard.repetitions} 次 · 间隔 {activeCard.interval_days} 天 · EF {activeCard.ease_factor.toFixed(2)}
              </span>
              <button
                type="button"
                onClick={() => onJumpToSource(activeCard.document_id, activeCard.chunk_id)}
                className="text-indigo-400 hover:text-indigo-300 underline underline-offset-2"
              >
                定位原文出处
              </button>
            </div>

            <div className="min-h-[110px] flex items-center">
              <h3 className="text-lg sm:text-xl font-semibold text-white leading-relaxed">
                {activeCard.question}
              </h3>
            </div>

            {!revealed ? (
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="w-full py-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sm font-medium text-slate-200 flex items-center justify-center gap-2 transition"
              >
                <Eye className="w-4 h-4 text-indigo-400" />
                显示标准答案与原文依据
              </button>
            ) : (
              <div className="space-y-5 pt-4 border-t border-slate-800">
                <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-4 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                    核心解答
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed">{activeCard.answer}</p>
                  <div className="pt-2 border-t border-slate-800/70 text-[11px] text-slate-500 font-mono">
                    来源：{activeCard.source_label}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-400 mb-2.5 flex items-center gap-1.5">
                    <RotateCw className="w-3.5 h-3.5 text-indigo-400" />
                    为本次回忆质量打分（SM-2 自动调度下次复习时间）：
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {SM2_BUTTONS.map((btn) => (
                      <button
                        key={btn.quality}
                        type="button"
                        disabled={reviewing}
                        onClick={() => handleRate(btn.quality)}
                        className={`rounded-xl border py-2.5 px-3 text-center transition ${btn.cls}`}
                      >
                        <div className="text-sm font-semibold">{btn.label}</div>
                        <div className="text-[10px] opacity-80 mt-0.5">{btn.sub}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* All Cards Table */}
        {cards.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              全部卡片队列 ({cards.length})
            </h3>
            <div className="space-y-2">
              {cards.map((c, idx) => (
                <div
                  key={c.id}
                  onClick={() => {
                    setActiveIdx(idx);
                    setRevealed(false);
                  }}
                  className={`cursor-pointer rounded-xl border p-3.5 flex items-center justify-between gap-3 transition ${
                    idx === safeIdx
                      ? "bg-indigo-500/10 border-indigo-500/40"
                      : "bg-slate-900/40 border-slate-800/70 hover:border-slate-700"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-200 truncate">
                      {c.question}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-2 font-mono">
                      <CalendarClock className="w-3 h-3" />
                      <span>
                        Reps {c.repetitions} · 间隔 {c.interval_days}d · EF {c.ease_factor.toFixed(2)}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(c.id);
                    }}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
