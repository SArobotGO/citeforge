"use client";

import { Activity, BookCheck, Cpu, Database, Gauge, RefreshCw } from "lucide-react";
import type { WorkspaceAnalytics } from "@/lib/types";

interface AnalyticsPaneProps {
  analytics: WorkspaceAnalytics | null;
  onRefresh: () => void;
}

export function AnalyticsPane({ analytics, onRefresh }: AnalyticsPaneProps) {
  if (!analytics) {
    return (
      <section className="flex-1 flex items-center justify-center text-xs text-slate-500 bg-[#090b10]">
        正在加载可观测性指标...
      </section>
    );
  }

  const kpis = [
    {
      label: "文档 / 语义分块",
      value: `${analytics.ready_documents} / ${analytics.total_chunks}`,
      sub: `共上传 ${analytics.total_documents} 份文档`,
      icon: Database,
      color: "text-indigo-400",
    },
    {
      label: "平均混合检索耗时",
      value: `${analytics.avg_retrieval_ms} ms`,
      sub: `累计 ${analytics.total_queries} 次检索问答`,
      icon: Gauge,
      color: "text-emerald-400",
    },
    {
      label: "平均生成耗时",
      value: `${analytics.avg_generation_ms} ms`,
      sub: `估算 Token ${analytics.total_estimated_tokens}`,
      icon: Cpu,
      color: "text-sky-400",
    },
    {
      label: "SM-2 学习进度",
      value: `${analytics.mastered_flashcards} / ${analytics.total_flashcards}`,
      sub: `当前待复习 ${analytics.due_flashcards} 张`,
      icon: BookCheck,
      color: "text-amber-400",
    },
  ];

  return (
    <section className="flex-1 min-w-0 overflow-y-auto p-6 bg-[#090b10]">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <Activity className="w-5 h-5 text-emerald-400" />
              RAG 可观测性与学习统计
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              实时追踪混合检索延迟、流式生成耗时、平均引用覆盖与 SM-2 掌握情况
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            刷新指标
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {kpis.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="rounded-2xl bg-[#10141f] border border-slate-800/90 p-4 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">{item.label}</span>
                  <Icon className={`w-4 h-4 ${item.color}`} />
                </div>
                <div className="text-2xl font-bold font-mono text-white">{item.value}</div>
                <div className="text-[11px] text-slate-500">{item.sub}</div>
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl bg-[#10141f] border border-slate-800/90 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800/80 flex items-center justify-between">
            <span className="text-xs font-semibold text-white">最近查询链路遥测 (Query Telemetry)</span>
            <span className="text-[11px] text-slate-500 font-mono">
              平均引用数：{analytics.avg_citations_per_query}
            </span>
          </div>

          {analytics.recent_queries.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              还没有问答记录，先在「溯源问答」发一条查询试试吧
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/70 text-[11px] text-slate-400 border-b border-slate-800/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">查询问题</th>
                    <th className="px-4 py-2.5 font-medium">引擎 / 模型</th>
                    <th className="px-4 py-2.5 font-medium">检索</th>
                    <th className="px-4 py-2.5 font-medium">生成</th>
                    <th className="px-4 py-2.5 font-medium">引用数</th>
                    <th className="px-4 py-2.5 font-medium">Top RRF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {analytics.recent_queries.map((q) => (
                    <tr key={q.id} className="hover:bg-slate-900/40">
                      <td className="px-4 py-2.5 text-slate-200 max-w-xs truncate">
                        {q.query_text}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400">
                        {q.model_name}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-emerald-400">
                        {q.retrieval_ms} ms
                      </td>
                      <td className="px-4 py-2.5 font-mono text-sky-400">
                        {q.generation_ms} ms
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-300">{q.citation_count}</td>
                      <td className="px-4 py-2.5 font-mono text-indigo-300">
                        {q.top_rrf_score.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
