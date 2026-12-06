# CiteForge

[![Live Demo](https://img.shields.io/badge/Live%20Demo-citeforge--web.onrender.com-6366f1?logo=render)](https://citeforge-web.onrender.com)
[![API Docs](https://img.shields.io/badge/API%20Docs-Swagger%20UI-009688?logo=fastapi)](https://citeforge-api.onrender.com/docs)
[![CI](https://github.com/SArobotGO/citeforge/actions/workflows/ci.yml/badge.svg)](https://github.com/SArobotGO/citeforge/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-indigo.svg)](LICENSE)
![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python)

> **Local-First Citation-Grounded Hybrid RAG Knowledge Base & SM-2 Study Workbench**
>
> 本地优先的可溯源混合检索知识库与 SM-2 主动学习工作台 —— 基于 **Next.js (TypeScript) + FastAPI + SQLAlchemy 2.0 (Async)** 构建的生产级 AI 全栈实战项目。
>
> - **在线体验（免注册一键演示）**：[https://citeforge-web.onrender.com](https://citeforge-web.onrender.com)
> - **在线 Swagger API 文档**：[https://citeforge-api.onrender.com/docs](https://citeforge-api.onrender.com/docs)
> - *提示：后端部署在 Render 免费实例上，长时间无人访问后首次点击可能需等待 30–50 秒冷启动唤醒。*

---

## 界面实拍 (Live Screenshots)

### 1. SSE 流式溯源问答 + BM25 / 向量 / RRF 检索透视面板
![CiteForge Chat and Hybrid RRF Retrieval Inspector](docs/screenshots/01-chat-retrieval-inspector.png)

### 2. 点击 `[1]` 角标联动右侧原文阅读器精准高亮
![CiteForge Click-to-Highlight Source Reader](docs/screenshots/02-source-highlight.png)

### 3. SM-2 间隔重复闪卡 + 源码出处定位
![CiteForge SM-2 Spaced Repetition Flashcards](docs/screenshots/03-sm2-flashcards.png)

---

## 一键公网免费部署 (Free Cloud Deploy)

1. **部署 FastAPI 后端（Render Free Tier）**：点击下方按钮自动识别 [render.yaml](render.yaml) 部署，获得后端地址（如 `https://citeforge-api.onrender.com`）。

   [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/SArobotGO/citeforge)

2. **部署 Next.js 前端（Vercel Hobby Free）**：点击下方按钮导入 `apps/web`，在环境变量 `NEXT_PUBLIC_API_BASE_URL` 填入上一步的 Render 后端地址即可上线。

   [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FSArobotGO%2Fciteforge&root-directory=apps%2Fweb&env=NEXT_PUBLIC_API_BASE_URL&envDescription=URL%20of%20your%20deployed%20CiteForge%20FastAPI%20backend%20(e.g.%20https%3A%2F%2Fciteforge-api.onrender.com))

---

## 核心特性 (Key Features)

1. **双路混合检索 + RRF 融合透视 (Hybrid Search & Retrieval Inspector)**
   - 针对中英文混合技术文档自研双语分词器（英文词元/子词 + 中文 Unigram & Bigram），同步执行 **Okapi BM25 词法检索** 与 **语义向量余弦检索**。
   - 使用 **Weighted Reciprocal Rank Fusion (RRF)** 进行无量纲融合重排：
     $$\text{RRF}(d) = \frac{1-\alpha}{k + \text{rank}_{\text{BM25}}(d)} + \frac{\alpha}{k + \text{rank}_{\text{Vec}}(d)}$$
   - 前端内置 **Retrieval Inspector（检索透视面板）** 与 `α` 权重滑动条，实时透明展示每条召回片段的 BM25 分数、向量相似度、排名位次与 RRF 融合分。

2. **角标级精确溯源 + 原文高亮联动 (Click-to-Highlight Citations)**
   - 结构化分块器按 **PDF 页码 / Markdown 标题层级 / 代码函数与类边界** 切分，持久化 `heading`、`page_number`、`line_start`、`line_end` 元数据。
   - 流式回答内附带可点击 `[1]`、`[2]` 引用角标，点击后右侧原文阅读器自动滚动并高亮对应 Chunk。

3. **异步文档入库流水线 + SHA-256 去重 (Async Ingestion Pipeline)**
   - 支持上传 PDF、Markdown、TXT 及 12+ 种主流源码文件，基于工作空间级 `SHA-256` 哈希自动去重。
   - HTTP 上传立即返回 `202 Accepted`，后台异步 Worker 分阶段推进 `queued -> parsing -> indexing -> ready`，前端轮询无阻塞更新。

4. **SM-2 间隔重复学习闭环 (Active Study Studio)**
   - 一键从知识库抽取带原文 Chunk 绑定的知识点闪卡，内置经典 **SuperMemo SM-2 算法**，按每次回忆质量（0–5 分）动态调整复习间隔（`1d -> 6d -> interval × EF`）与难度因子（Ease Factor）。

5. **统一模型适配层与优雅降级 (Zero-Cost Local-First LLM Adapter)**
   - 运行时无缝切换 **本地零依赖溯源模式（Offline Grounded）**、**本地 Ollama（Qwen / Llama）** 及 **任意 OpenAI 兼容接口（DeepSeek / OpenAI / 硅基流动）**，外部接口不可达时自动降级，零 API 成本即可完整演示全流程。

6. **全链路可观测性与多租户隔离 (Observability & Multi-Tenant Auth)**
   - PBKDF2-SHA256 密码哈希 + HS256 JWT 鉴权，严格隔离不同用户的工作空间与文档（提供免注册「一键演示工作台」）。
   - 记录每次查询的检索延迟、生成延迟、引用数、Top RRF 分数与估算 Token 消耗，可在可观测面板实时追踪。

---

## 系统架构 (Architecture)

```mermaid
flowchart LR
    subgraph Web["Next.js 15 + TypeScript (apps/web)"]
        UI1["Sidebar<br/>Workspaces & Drag-Drop Upload"]
        UI2["Chat & SM-2 Studio<br/>SSE Stream + Citation Badges"]
        UI3["Source Reader & Inspector<br/>Highlight + BM25/Vec/RRF Bars"]
    end

    subgraph API["FastAPI Async Backend (apps/api)"]
        Auth["JWT Auth + PBKDF2<br/>Multi-Tenant Isolation"]
        Ingest["Async Ingestion Worker<br/>SHA-256 Dedup + Structure Chunker"]
        Ret["Hybrid Search Engine<br/>Bilingual BM25 + Vector + RRF"]
        LLM["Unified LLM Adapter<br/>OpenAI / Ollama / Local Grounded"]
        SM2["SM-2 Scheduler &<br/>Query Telemetry"]
    end

    DB[("SQLite (aiosqlite) /<br/>PostgreSQL")]

    UI1 -->|POST /upload 202| Ingest
    UI2 -->|POST /chat/stream SSE| Ret
    Ret --> LLM
    LLM -->|SSE: meta, citations, token, done| UI2
    UI2 -->|Click citation badge| UI3
    UI2 -->|POST /flashcards/review| SM2
    Auth --> DB
    Ingest --> DB
    Ret --> DB
    SM2 --> DB
```

---

## 目录结构 (Repository Layout)

```text
CiteForge/
├── apps/
│   ├── api/                        # Python 3.12 + FastAPI 异步后端
│   │   ├── app/
│   │   │   ├── main.py             # 应用入口、Lifespan 自动建表与预置演示数据
│   │   │   ├── models.py           # SQLAlchemy 2.0 ORM 数据模型
│   │   │   ├── schemas.py          # Pydantic v2 请求/响应契约
│   │   │   ├── security.py         # PBKDF2-SHA256 + HS256 JWT 鉴权
│   │   │   ├── routers/            # auth / workspaces / documents / chat / flashcards / analytics
│   │   │   └── services/           # ingestion / retrieval (BM25+RRF) / llm (SSE) / flashcards (SM-2)
│   │   ├── tests/                  # pytest-asyncio 自动化测试套件
│   │   ├── Dockerfile
│   │   └── requirements.txt
│   └── web/                        # Next.js 15 + React 19 + Tailwind CSS 前端
│       ├── src/
│       │   ├── app/                # App Router 入口与全局样式
│       │   ├── components/         # 三栏工作台、原文阅读器、检索透视、SM-2 闪卡、可观测面板
│       │   └── lib/                # 强类型 API 客户端与 Fetch SSE 流解析器
│       └── Dockerfile
├── docs/
│   └── INTERVIEW_GUIDE.md          # 架构决策说明与面试高频深挖 Q&A
├── .github/workflows/ci.yml        # GitHub Actions CI（pytest + tsc + next build）
├── docker-compose.yml              # 一键容器化编排
└── .env.example                    # 环境变量模板
```

---

## 快速启动 (Quick Start)

### 方式一：本地开发启动（推荐，零外部依赖）

**1. 启动 FastAPI 后端（Python 3.12）**
```bash
cd apps/api
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
后端启动后会自动初始化 SQLite 数据库并预置演示工作空间（包含双语 RAG 架构笔记与 SM-2 源码）。
Swagger 接口文档：`http://localhost:8000/docs`

**2. 启动 Next.js 前端（Node 22 + pnpm）**
```bash
cd apps/web
pnpm install
pnpm dev
```
打开浏览器访问 `http://localhost:3000`，点击 **「一键进入预置演示工作台」** 即可体验全部功能！

### 方式二：Docker Compose 一键运行
```bash
cp .env.example .env
docker compose up --build
```

---

## 运行测试 (Testing)

```bash
# 后端单元测试与集成测试（覆盖鉴权隔离、SHA-256 去重、混合 RRF 检索、SSE 流式协议、SM-2 算法）
cd apps/api
pytest -v

# 前端类型检查与生产构建
cd apps/web
pnpm typecheck
pnpm build
```

---

## 核心 API 概览

| 方法 | 路径 | 说明 |
|---|---|---|
| `POST` | `/api/auth/demo` | 一键登录演示账号（自动初始化示例知识库与闪卡） |
| `POST` | `/api/auth/register` / `/login` | 独立账号注册 / JWT 登录 |
| `GET/POST` | `/api/workspaces` | 多工作空间查询与创建 |
| `POST` | `/api/workspaces/{id}/documents/upload` | 多格式上传 + SHA-256 去重 + 后台异步分块建索引 |
| `GET` | `/api/workspaces/{id}/documents/{doc_id}` | 获取文档完整结构化分块（供原文阅读器高亮定位） |
| `POST` | `/api/workspaces/{id}/search` | 独立调用 BM25 + 向量 RRF 混合检索接口 |
| `POST` | `/api/workspaces/{id}/chat/stream` | SSE 流式溯源问答（依次推送 `meta`、`citations`、`token`、`done`） |
| `POST` | `/api/workspaces/{id}/flashcards/generate` | 从知识库抽取带原文溯源的复习闪卡 |
| `POST` | `/api/workspaces/{id}/flashcards/{card_id}/review` | 提交回忆质量分（0–5），运行 SM-2 算法调度下次复习 |
| `GET` | `/api/workspaces/{id}/analytics` | 获取检索/生成耗时、Token 估算与学习进度遥测 |

---

## 延伸阅读

- 查看 [docs/INTERVIEW_GUIDE.md](docs/INTERVIEW_GUIDE.md) 了解本项目的核心架构权衡、扩展路线图（如迁移至 PostgreSQL + pgvector + Celery/Redis）以及面试高频深挖问答。

## License

[MIT](LICENSE)
