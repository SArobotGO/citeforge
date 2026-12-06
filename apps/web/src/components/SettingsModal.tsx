"use client";

import { useState } from "react";
import { Cpu, Globe, ShieldCheck, X } from "lucide-react";
import type { LLMConfig } from "@/lib/types";

interface SettingsModalProps {
  open: boolean;
  config: LLMConfig;
  onSave: (next: LLMConfig) => void;
  onClose: () => void;
}

export function SettingsModal({ open, config, onSave, onClose }: SettingsModalProps) {
  const [provider, setProvider] = useState<LLMConfig["provider"]>(config.provider);
  const [baseUrl, setBaseUrl] = useState(config.base_url || "");
  const [apiKey, setApiKey] = useState(config.api_key || "");
  const [model, setModel] = useState(config.model || "");

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      provider,
      base_url: baseUrl.trim() || undefined,
      api_key: apiKey.trim() || undefined,
      model: model.trim() || undefined,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#10141f] border border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-white">模型引擎配置（Runtime LLM Adapter）</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              支持本地离线零成本演示、Ollama 本地模型或任意 OpenAI 兼容接口
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-5">
          <div className="grid grid-cols-3 gap-2.5">
            {(
              [
                {
                  id: "local",
                  label: "本地溯源模式",
                  sub: "零成本 · 离线可用",
                  icon: ShieldCheck,
                },
                {
                  id: "ollama",
                  label: "本地 Ollama",
                  sub: "Qwen / Llama",
                  icon: Cpu,
                },
                {
                  id: "openai",
                  label: "OpenAI 兼容",
                  sub: "DeepSeek / GPT",
                  icon: Globe,
                },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = provider === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setProvider(opt.id);
                    if (opt.id === "ollama" && !baseUrl) {
                      setBaseUrl("http://localhost:11434");
                      setModel("qwen2.5:7b");
                    } else if (opt.id === "openai" && !baseUrl) {
                      setBaseUrl("https://api.deepseek.com/v1");
                      setModel("deepseek-chat");
                    }
                  }}
                  className={`p-3 rounded-xl border text-left transition ${
                    active
                      ? "bg-indigo-500/15 border-indigo-500 text-white"
                      : "bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  <Icon className={`w-4 h-4 mb-1.5 ${active ? "text-indigo-400" : "text-slate-500"}`} />
                  <div className="text-xs font-semibold">{opt.label}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{opt.sub}</div>
                </button>
              );
            })}
          </div>

          {provider !== "local" && (
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs text-slate-400 mb-1">API Base URL</label>
                <input
                  type="text"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder={
                    provider === "ollama"
                      ? "http://localhost:11434"
                      : "https://api.deepseek.com/v1"
                  }
                  className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">模型名称 (Model)</label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder={provider === "ollama" ? "qwen2.5:7b" : "deepseek-chat / gpt-4o-mini"}
                  className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {provider === "openai" && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    API Key（仅缓存在当前浏览器，不会写入仓库）
                  </label>
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="sk-..."
                    className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              )}
            </div>
          )}

          {provider === "local" && (
            <div className="rounded-xl bg-emerald-500/5 border border-emerald-500/20 p-3.5 text-xs text-emerald-200/90 leading-relaxed">
              当前为<strong>零依赖离线溯源模式</strong>：完整运行 BM25 + 向量 RRF 混合检索、流式生成带精确 `[1][2]` 引用的结构化摘要与原文高亮，即使外部 API 不可达也会自动无缝降级。
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-slate-800"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white"
            >
              保存配置
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
