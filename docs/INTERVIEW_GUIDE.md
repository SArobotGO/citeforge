# CiteForge 简历写法 & 面试高频深挖指南

这份文档沉淀了 **CiteForge** 的核心架构权衡与面试官最常追问的技术深水区，方便你在简历撰写与技术面试时从容应对。

---

## 一、可以直接写进简历的项目描述（可直接微调）

**CiteForge — 可溯源混合检索（Hybrid RAG）知识库与 SM-2 主动学习工作台**（独立全栈开发 · GitHub 开源）
`Next.js 15` · `React 19` · `TypeScript` · `Tailwind CSS` · `Python` · `FastAPI` · `SQLAlchemy 2.0 (Async)` · `SSE` · `Docker` · `GitHub Actions`

- **混合检索与可解释性**：自研支持中英文双语分词（Unigram + Bigram + 子词 3-gram）的 **Okapi BM25 + 向量余弦双路召回引擎**，通过加权 **RRF（Reciprocal Rank Fusion）** 融合重排；前端实现可调参（`α` / `Top-K`）的检索透视面板，可视化展示双路打分与排名。
- **结构化分块与原文高亮溯源**：实现按 PDF 页码、Markdown 标题层级与代码声明边界切分的结构化 Chunker，并在流式回答中生成可点击 `[1][2]` 引用角标，联动右侧原文阅读器精准滚动高亮，显著降低大模型幻觉风险。
- **异步入库与 SSE 流式架构**：设计工作空间级 **SHA-256 文件去重**与非阻塞后台异步解析状态机（`queued -> parsing -> indexing -> ready`）；基于自定义 **SSE 帧协议**（`meta` / `citations` / `token` / `done`）实现低延迟流式渲染与端到端链路遥测。
- **工程化与质量保障**：实现 PBKDF2-SHA256 + HS256 JWT 多租户隔离、统一 LLM 适配层（兼容 OpenAI/DeepSeek/Ollama 及离线降级模式）、SM-2 间隔重复学习闭环；编写 `pytest-asyncio` 自动化测试与 Docker Compose 编排，接入 GitHub Actions CI 自动验证前后端构建与测试。

---

## 二、面试官最常深挖的 10 个核心问题与答法

### 1. 为什么不用纯向量检索，而要做 BM25 + 向量 + RRF 混合检索？
- **痛点**：纯语义向量对近义句召回好，但对**精确专有名词、函数名、报错码、版本号**（如 `SM-2`、`HTTP 429`、`pgvector`）容易发生语义漂移。
- **融合难点**：BM25 得分范围无界（例如 0~25），而向量余弦相似度在 `[0, 1]`，直接线性加权容易被 BM25 大数值淹没。
- **RRF 解法**：RRF 只依赖两路各自的**排名位次** `1 / (k + rank)`（平滑常数 `k=60`），天然屏蔽量纲差异，且通过参数 `α` 允许业务按场景调节词法/语义偏好。

### 2. 你们的中文检索是怎么处理的？没装 jieba 效果好吗？
- 在 `apps/api/app/services/retrieval.py` 里实现了轻量双语分词 `tokenize_bilingual`：英文按标识符和下划线/连字符拆词，中文同时生成 **单字 Unigram + 连续二字 Bigram**（如“布隆过滤器”→ 单字 + “布隆”“隆过”“过滤”“滤器”）。
- **工程权衡**：无需维护外部词典、无新词未登录词问题，在技术文档检索上对 BM25 召回非常稳健，同时在本地向量投影里给英文加入 3-gram 子词特征以增强词干匹配。

### 3. 文档分块（Chunking）是怎么设计的？怎么避免切断上下文？
- 按文件类型采用**结构感知分块**（`apps/api/app/services/ingestion.py`）：
  - **PDF**：逐页提取并记录 `page_number`；
  - **Markdown**：按 `# ~ ####` 标题切分逻辑章节并保留 `heading` 和起止行号；
  - **源码**：按 `def / class / function / interface` 等声明边界切分；
  - 超长块按行做滑动窗口切分，并保留 `chunk_overlap`（默认 100 字符）尾部重叠行，避免跨块语义断裂。

### 4. 大文件上传如果同步解析会卡死服务，你们怎么解决的？
- 上传接口 `/documents/upload` 先读取校验大小和扩展名，计算 **SHA-256 哈希**做工作空间内幂等去重（重复上传直接秒返已有文档，避免重复算力与存储浪费）。
- 落盘后写入 `status=queued` 的数据库记录，立即返回 **`202 Accepted`**，由后台异步任务分阶段推进 `parsing -> indexing -> ready/failed`，前端通过轻量轮询展示进度。
- **如果面试官追问“高并发生产环境怎么演进”**：把 FastAPI `BackgroundTasks` 平滑替换为 **Redis + Celery / ARQ 独立 Worker 进程池**，并把本地磁盘存储换为 S3 / MinIO 对象存储。

### 5. 为什么聊天流式输出选 SSE（Server-Sent Events）而不是 WebSocket？
- 大模型问答本质是**客户端发一次请求、服务端单向持续推流**，SSE 基于标准 HTTP，天然穿透 Nginx / CDN / 反向代理，不需要维护双向心跳和连接状态机，服务端实现和水平扩展成本远低于 WebSocket。
- 我们设计了 4 种结构化事件：`meta`（会话与耗时）→ `citations`（提前把召回依据推给前端，用户不用等生成完就能看来源）→ `token`（逐块流式渲染）→ `done`（落库后的消息 ID 与完整遥测指标）。

### 6. 为什么浏览器不用原生 `EventSource`，而用 `fetch` + `ReadableStream`？
- 原生 `EventSource` 只支持 `GET` 请求，且**无法自定义 `Authorization: Bearer <token>` 请求头**，把 JWT 塞在 URL Query 里会有日志泄漏风险。
- 在 `apps/web/src/lib/api.ts` 中使用 `fetch` POST + `ReadableStream` + `TextDecoder` 自行按 `\n\n` 帧边界解析 SSE，同时支持 `AbortController` 随时中断流式生成。

### 7. 如何保障多用户数据隔离与接口安全？
- 密码采用 Python 标准库 `hashlib.pbkdf2_hmac("sha256", 120000 次迭代 + 16 字节随机盐)` + `hmac.compare_digest` 常量时间比对，避免时序攻击。
- 所有工作空间、文档、会话、闪卡和统计接口统一通过 `get_owned_workspace(workspace_id, current_user, db)` 做**所有权校验**；对越权访问统一返回 `404` 而非 `403`，防止探测他人资源 ID（IDOR 防护）。

### 8. 如果数据量涨到 100 万个 Chunk，当前检索方案的瓶颈在哪？怎么演进？
- **坦诚承认当前边界（面试大加分！）**：目前 MVP 为了“本地零依赖开箱即用”，把 Chunk 向量存在 SQLite 中并在内存中计算余弦相似度，在单工作空间数千 Chunk 内延迟 < 20ms，但百万级全表扫描会成为瓶颈。
- **平滑演进方案**：
  1. 数据库从 SQLite 切到 **PostgreSQL + `pgvector`（HNSW 索引）** + `pg_trgm` / ParadeDB `pg_search`（BM25 索引）；
  2. Embedding 切换到 `bge-m3` / `text-embedding-3-small` 并在入库 Worker 中批量生成；
  3. 增加 **Cross-Encoder Reranker（如 bge-reranker-v2-m3）** 对 RRF Top-20 做精排取 Top-5；
  4. 增加 Redis 语义/精确查询缓存，降低重复问答延迟与 LLM 成本。

### 9. SM-2 间隔重复算法的核心状态机是什么？
- 每张卡片维护 `repetitions`（连续答对次数）、`interval_days`（间隔天数）、`ease_factor`（记忆难度因子，默认 2.5，下限 1.3）。
- 打分 `< 3`（遗忘）：重置 `repetitions = 0`、`interval_days = 1`；
- 打分 `>= 3`（记起）：第 1 次间隔 1 天，第 2 次间隔 6 天，之后按 `round(interval * EF)` 指数扩张，并按公式动态微调 `EF`。

### 10. 你们怎么保证项目质量，而不是“能跑就行”？
- **后端**：`pytest-asyncio` 独立临时 SQLite 测试库，覆盖认证、越权隔离、SHA-256 去重、混合 RRF 排序准确性、SSE 帧协议和 SM-2 边界状态；
- **前端**：严格 TypeScript 契约（`tsc --noEmit`）+ Next.js 生产构建校验；
- **CI/CD**：GitHub Actions 每次 push/PR 自动并行跑前后端流水线，Dockerfile 多阶段构建（`output: "standalone"`）把镜像体积压到最小。
