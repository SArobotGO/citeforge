import asyncio
import json
import re
from collections.abc import AsyncGenerator

import httpx

from app.config import settings
from app.schemas import LLMConfigOverride, RetrievedCitation
from app.services.retrieval import tokenize_bilingual


def _has_cjk(text: str) -> bool:
    return bool(re.search(r"[\u4e00-\u9fff]", text))


def build_rag_prompt(query: str, citations: list[RetrievedCitation]) -> tuple[str, str]:
    system_prompt = (
        "You are CiteForge, a precision study and research assistant. "
        "Answer ONLY using the numbered source excerpts provided below. "
        "Every factual claim must include inline numeric citations like [1] or [2]. "
        "Respond in the same language as the user's question. "
        "If the sources do not contain enough evidence, explicitly state what is missing."
    )
    context_blocks = []
    for c in citations:
        loc = f"Page {c.page_number}" if c.page_number else (
            f"Lines {c.line_start}-{c.line_end}" if c.line_start else f"Chunk #{c.citation_index}"
        )
        context_blocks.append(
            f"[{c.citation_index}] Source: {c.filename} ({c.heading}, {loc})\n{c.content}"
        )
    user_prompt = (
        "### Retrieved Context\n"
        + "\n\n".join(context_blocks)
        + f"\n\n### Question\n{query}\n\n"
        + "Provide a structured, concise answer with inline [1], [2] citations."
    )
    return system_prompt, user_prompt


def _synthesize_local_grounded_answer(query: str, citations: list[RetrievedCitation]) -> str:
    is_zh = _has_cjk(query)
    if not citations:
        return (
            "当前知识库中未检索到与该问题相关的已索引文档。请先在左侧上传 Markdown、PDF、TXT 或代码文件，等待解析完成后再提问。"
            if is_zh
            else "No indexed documents matched your query yet. Upload Markdown, PDF, TXT, or source code files on the left panel first."
        )

    q_tokens = set(tokenize_bilingual(query))
    bullet_lines: list[str] = []

    for c in citations[:4]:
        # Pick the 1-2 highest-overlap sentences from this chunk
        raw_lines = [ln.strip() for ln in c.content.splitlines() if ln.strip() and not ln.strip().startswith("#")]
        joined = " ".join(raw_lines)
        sentences = [s.strip() for s in re.split(r"(?<=[。！？.!?])\s+", joined) if len(s.strip()) >= 12]
        if not sentences:
            sentences = [c.excerpt]

        ranked = sorted(
            sentences,
            key=lambda s: (len(set(tokenize_bilingual(s)) & q_tokens), min(len(s), 180)),
            reverse=True,
        )
        best = ranked[0][:240].rstrip()
        loc = (
            f"P.{c.page_number}"
            if c.page_number
            else (f"L{c.line_start}-{c.line_end}" if c.line_start else c.heading)
        )
        bullet_lines.append(f"- **{c.heading}**（`{c.filename}` · {loc}）：{best} [{c.citation_index}]")

    top = citations[0]
    if is_zh:
        header = (
            f"基于当前知识库的混合检索（BM25 + 向量 RRF），共命中 **{len(citations)}** 条高相关依据，"
            f"核心结论如下：\n\n"
        )
        summary = (
            f"\n\n**要点总结**：与你提问最契合的原文来自 `{top.filename}` 的「{top.heading}」[{top.citation_index}]。"
            f"你可以直接点击上方任意 `[1]`~`[{min(len(citations), 4)}]` 引用角标，在右侧原文阅读器中查看高亮定位与 BM25/向量/RRF 打分拆解。"
        )
        return header + "\n".join(bullet_lines) + summary

    header = (
        f"Based on Hybrid Retrieval (BM25 + Dense Vector RRF), **{len(citations)}** grounded excerpts matched your query:\n\n"
    )
    summary = (
        f"\n\n**Key Takeaway**: The strongest match comes from `{top.filename}` ({top.heading}) [{top.citation_index}]. "
        f"Click any `[1]`–`[{min(len(citations), 4)}]` badge above to jump directly to the highlighted source passage and inspect its score breakdown."
    )
    return header + "\n".join(bullet_lines) + summary


def resolve_provider(override: LLMConfigOverride | None) -> tuple[str, str, str, str]:
    """Return (provider, base_url, api_key, model)."""
    provider = (override.provider if override else settings.llm_provider).lower()
    if provider == "openai":
        base_url = (override.base_url if override and override.base_url else settings.openai_base_url).rstrip("/")
        api_key = override.api_key if override and override.api_key else settings.openai_api_key
        model = override.model if override and override.model else settings.openai_model
        if not api_key:
            return "local", "", "", "local-extractive-v1"
        return "openai", base_url, api_key, model
    if provider == "ollama":
        base_url = (override.base_url if override and override.base_url else settings.ollama_base_url).rstrip("/")
        model = override.model if override and override.model else settings.ollama_model
        return "ollama", base_url, "", model
    return "local", "", "", "local-extractive-v1"


async def stream_rag_answer(
    query: str,
    citations: list[RetrievedCitation],
    override: LLMConfigOverride | None = None,
) -> AsyncGenerator[tuple[str, str], None]:
    """Yield (event_type, text_chunk) tuples for SSE streaming.

    Supports OpenAI-compatible SSE, local Ollama streaming, and zero-dependency
    grounded extractive synthesis with automatic failover if external LLM is unreachable.
    """
    provider, base_url, api_key, model = resolve_provider(override)
    system_prompt, user_prompt = build_rag_prompt(query, citations)

    if provider == "openai" and citations:
        try:
            async with httpx.AsyncClient(timeout=45.0) as client:
                async with client.stream(
                    "POST",
                    f"{base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": model,
                        "stream": True,
                        "temperature": 0.2,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                ) as resp:
                    resp.raise_for_status()
                    async for line in resp.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        data_str = line.removeprefix("data:").strip()
                        if data_str == "[DONE]":
                            break
                        payload = json.loads(data_str)
                        delta = payload.get("choices", [{}])[0].get("delta", {}).get("content")
                        if delta:
                            yield ("token", delta)
            return
        except Exception as exc:
            yield ("notice", f"External OpenAI-compatible endpoint unavailable ({exc}); fell back to local grounded synthesis.")

    if provider == "ollama" and citations:
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                async with client.stream(
                    "POST",
                    f"{base_url}/api/chat",
                    json={
                        "model": model,
                        "stream": True,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                ) as resp:
                    resp.raise_for_status()
                    async for line in resp.aiter_lines():
                        if not line.strip():
                            continue
                        payload = json.loads(line)
                        content = payload.get("message", {}).get("content")
                        if content:
                            yield ("token", content)
            return
        except Exception as exc:
            yield ("notice", f"Local Ollama server unavailable ({exc}); fell back to local grounded synthesis.")

    # Grounded extractive streaming (deterministic, fast, works offline)
    answer = _synthesize_local_grounded_answer(query, citations)
    step = 18
    for i in range(0, len(answer), step):
        yield ("token", answer[i : i + step])
        await asyncio.sleep(0.012)
