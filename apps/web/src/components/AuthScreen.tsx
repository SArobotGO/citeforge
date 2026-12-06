"use client";

import { useState } from "react";
import {
  BookOpenCheck,
  Cpu,
  Layers,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { AuthResponse } from "@/lib/types";

interface AuthScreenProps {
  onAuthenticated: (auth: AuthResponse) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === "register"
          ? await api.register({ email, name, password })
          : await api.login({ email, password });
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "连接后端服务失败，请确认 API 已启动");
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setError(null);
    setDemoLoading(true);
    try {
      const res = await api.demoLogin();
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "无法连接到后端 API (localhost:8000)");
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090b10] text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left: Product Value Prop */}
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5" />
            Local-First Hybrid RAG · Next.js + FastAPI
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white leading-tight">
            CiteForge
            <span className="block text-xl sm:text-2xl font-normal text-slate-400 mt-2">
              可溯源混合检索知识库与 SM-2 主动学习工作台
            </span>
          </h1>
          <p className="text-slate-400 text-sm sm:text-base leading-relaxed max-w-xl">
            上传 PDF、Markdown 或源码，体验 BM25 + 向量 RRF 双路混合检索、点击角标即定位的原文高亮阅读器、SSE 实时流式问答，以及基于 SM-2 记忆曲线的自动复习闪卡。
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 p-4">
              <Layers className="w-5 h-5 text-indigo-400 mb-2" />
              <div className="text-sm font-semibold text-white">BM25 + Vector RRF</div>
              <p className="text-xs text-slate-400 mt-1">
                透明展示每条召回片段的词法分、向量分与融合排名
              </p>
            </div>
            <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 p-4">
              <BookOpenCheck className="w-5 h-5 text-emerald-400 mb-2" />
              <div className="text-sm font-semibold text-white">精确高亮溯源</div>
              <p className="text-xs text-slate-400 mt-1">
                点击回答内 [1] [2] 角标，右侧立即定位原文页码/行号
              </p>
            </div>
            <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 p-4">
              <Cpu className="w-5 h-5 text-amber-400 mb-2" />
              <div className="text-sm font-semibold text-white">零成本即开即用</div>
              <p className="text-xs text-slate-400 mt-1">
                支持本地离线模式、Ollama 与任意 OpenAI 兼容接口
              </p>
            </div>
          </div>
        </div>

        {/* Right: Auth Card */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl bg-[#10141f] border border-slate-800/90 p-6 sm:p-8 shadow-2xl shadow-indigo-950/30">
            <button
              type="button"
              onClick={handleDemo}
              disabled={demoLoading}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-medium text-sm transition shadow-lg shadow-indigo-600/25"
            >
              {demoLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              一键进入预置演示工作台（免注册）
            </button>

            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-800" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-[#10141f] px-3 text-slate-500">
                  或使用独立账号（多工作空间隔离）
                </span>
              </div>
            </div>

            <div className="flex rounded-lg bg-slate-900 p-1 mb-5 border border-slate-800">
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition ${
                  mode === "login"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                登录
              </button>
              <button
                type="button"
                onClick={() => setMode("register")}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition ${
                  mode === "register"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                注册新账号
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "register" && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">昵称</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="例如：Alex"
                    className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">邮箱</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">密码</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="至少 6 位"
                  className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {error && (
                <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white text-sm font-medium transition flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {mode === "login" ? "登录工作台" : "创建账号"}
              </button>
            </form>

            <div className="mt-5 flex items-center gap-2 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>PBKDF2-SHA256 密码哈希 + HS256 JWT 认证 · 租户数据严格隔离</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
