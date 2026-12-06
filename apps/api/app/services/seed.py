from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Document, User, Workspace
from app.security import hash_password
from app.services.flashcards import generate_flashcards_for_workspace
from app.services.ingestion import compute_sha256, ingest_document_contents

DEMO_EMAIL = "demo@citeforge.dev"
DEMO_PASSWORD = "demo123456"

SAMPLE_DOC_1 = """# 生产级 RAG 混合检索架构笔记

## 1. 为什么纯向量检索在工程中不够用？
纯 Dense Vector（语义向量）检索擅长捕捉近义表达与跨句语义，但在面对**专有名词、报错码、函数名、SQL 字段名和版本号**（例如 `HTTP 429`、`pgvector`、`SM-2`）时，容易出现“语义相近但精确词缺失”的召回漂移。
因此，生产级 RAG 系统通常采用 **BM25 词法检索 + 语义向量检索** 的双路召回架构。

## 2. Reciprocal Rank Fusion (RRF) 融合重排原理
BM25 的得分范围无界（如 0~25），而向量余弦相似度通常落在 [0, 1] 区间，直接线性相加极易受尺度不均衡影响。
RRF 通过只依赖**排名位次**来融合多路召回结果：
`RRF(d) = (1 - α) / (k + rank_bm25(d)) + α / (k + rank_vector(d))`
其中平滑常数 `k` 通常取 `60`，既能抑制单一排序器的极端噪声，又能让两路同时靠前的文档显著胜出。

## 3. 结构化分块与精确溯源（Citation Grounding）
粗暴按固定字符数切分会割裂标题与上下文。结构化分块按 Markdown 标题、PDF 页码或代码函数边界切分，并在 Chunk 元数据中持久化 `heading`、`page_number`、`line_start`、`line_end`。
当大模型输出带 `[1]`、`[2]` 的流式回答时，前端可以直接映射回对应文档与精确位置，大幅降低幻觉风险并提升可审计性。

## 4. 异步入库流水线与 SHA-256 去重
大文档解析与向量化耗时较长，若放在同步 HTTP 请求内会阻塞 Worker。标准做法是：上传接口先计算文件 `SHA-256` 哈希在工作空间内去重，落盘后立即返回 `202` 状态，由后台异步任务分阶段更新 `queued -> parsing -> indexing -> ready` 状态供前端轮询或 SSE 订阅。
"""

SAMPLE_DOC_2 = """\"\"\"Reference implementation notes for SM-2 Spaced Repetition & SSE Streaming.\"\"\"

from datetime import datetime, timedelta, timezone


def calculate_sm2_interval(repetitions: int, interval_days: int, ease_factor: float, quality: int) -> tuple[int, int, float]:
    \"\"\"Compute next review interval using SuperMemo SM-2.

    - quality in [0, 2]: memory lapse, reset repetitions to 0 and review tomorrow (1 day).
    - quality in [3, 5]: successful recall, expand interval (1d -> 6d -> interval * EF).
    - ease_factor is floored at 1.3 to prevent interval collapse.
    \"\"\"
    if quality < 3:
        new_reps = 0
        new_interval = 1
    else:
        if repetitions == 0:
            new_interval = 1
        elif repetitions == 1:
            new_interval = 6
        else:
            new_interval = max(1, round(interval_days * ease_factor))
        new_reps = repetitions + 1

    new_ef = max(1.3, round(ease_factor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)), 2))
    return new_reps, new_interval, new_ef


def format_sse_event(event: str, payload_json: str) -> str:
    \"\"\"Format Server-Sent Events frame for low-latency token streaming.

    Using SSE over HTTP/1.1 or HTTP/2 is simpler than WebSockets for unidirectional
    LLM token generation, works through standard reverse proxies, and supports structured
    event types such as 'citations', 'token', and 'done'.
    \"\"\"
    return f"event: {event}\\ndata: {payload_json}\\n\\n"
"""


async def ensure_demo_workspace(db: AsyncSession) -> User:
    result = await db.execute(select(User).where(User.email == DEMO_EMAIL))
    user = result.scalar_one_or_none()
    if user is None:
        user = User(
            email=DEMO_EMAIL,
            name="Demo Engineer",
            password_hash=hash_password(DEMO_PASSWORD),
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)

    ws_res = await db.execute(select(Workspace).where(Workspace.user_id == user.id))
    ws = ws_res.scalars().first()
    if ws is None:
        ws = Workspace(
            user_id=user.id,
            name="RAG & 全栈面试核心知识库",
            description="预置双语示例工作空间：包含混合检索架构笔记与 SM-2 / SSE 参考源码，可直接体验溯源问答、打分透视与闪卡复习。",
        )
        db.add(ws)
        await db.commit()
        await db.refresh(ws)

        samples = [
            ("rag-hybrid-architecture.md", "markdown", SAMPLE_DOC_1.encode("utf-8")),
            ("sm2_and_sse_reference.py", "code", SAMPLE_DOC_2.encode("utf-8")),
        ]
        for fname, ftype, raw in samples:
            doc = Document(
                workspace_id=ws.id,
                filename=fname,
                file_type=ftype,
                size_bytes=len(raw),
                content_hash=compute_sha256(raw),
                storage_path="",
                status="queued",
                progress=0,
            )
            db.add(doc)
            await db.commit()
            await db.refresh(doc)
            await ingest_document_contents(db, doc, raw)

        await generate_flashcards_for_workspace(db, ws.id, count=4)

    return user
