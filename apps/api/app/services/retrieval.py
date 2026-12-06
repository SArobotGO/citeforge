from dataclasses import dataclass
import hashlib
import json
import math
import re
import time
from collections import Counter

import numpy as np
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import Document, DocumentChunk
from app.schemas import RetrievedCitation

_TOKEN_RE = re.compile(r"[a-zA-Z0-9_+#.-]+|[\u4e00-\u9fff]+")
_CJK_RE = re.compile(r"^[\u4e00-\u9fff]+$")


def tokenize_bilingual(text: str) -> list[str]:
    """Tokenize English identifiers/words + CJK character unigrams and bigrams.

    Using both unigrams and bigrams for CJK gives strong BM25 and dense hash recall
    on Chinese technical documents without requiring external segmentation dictionaries.
    """
    tokens: list[str] = []
    for raw in _TOKEN_RE.findall(text.lower()):
        if _CJK_RE.match(raw):
            chars = list(raw)
            tokens.extend(chars)
            if len(chars) > 1:
                tokens.extend(raw[i : i + 2] for i in range(len(raw) - 1))
        else:
            cleaned = raw.strip("._-")
            if cleaned:
                tokens.append(cleaned)
                # Also split snake_case / camel-like compound words
                if "_" in cleaned or "-" in cleaned or "." in cleaned:
                    for part in re.split(r"[_.-]+", cleaned):
                        if len(part) >= 2:
                            tokens.append(part)
    return tokens


def compute_local_embedding(text: str, dim: int = settings.embedding_dim) -> list[float]:
    """Deterministic signed feature-hashing dense vector (L2 normalized).

    Captures word tokens + character 3-grams so near-matches, stems, and bilingual
    terms achieve meaningful cosine similarity even with zero external API calls.
    """
    vec = np.zeros(dim, dtype=np.float32)
    tokens = tokenize_bilingual(text)
    if not tokens:
        return vec.tolist()

    counts = Counter(tokens)
    for tok, freq in counts.items():
        weight = 1.0 + math.log(freq)
        digest = hashlib.blake2b(tok.encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "little") % dim
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign * weight

        # Add subword 3-grams for English terms >= 4 chars for fuzzy semantic overlap
        if len(tok) >= 4 and not _CJK_RE.match(tok):
            for i in range(len(tok) - 2):
                gram = f"g:{tok[i:i+3]}"
                gd = hashlib.blake2b(gram.encode("utf-8"), digest_size=8).digest()
                gidx = int.from_bytes(gd[:4], "little") % dim
                gsign = 1.0 if (gd[4] & 1) == 0 else -1.0
                vec[gidx] += gsign * (0.35 * weight)

    norm = float(np.linalg.norm(vec))
    if norm > 1e-8:
        vec /= norm
    return [round(float(x), 5) for x in vec]


def _cosine_similarity(a: np.ndarray, b: np.ndarray) -> float:
    na = float(np.linalg.norm(a))
    nb = float(np.linalg.norm(b))
    if na <= 1e-8 or nb <= 1e-8:
        return 0.0
    return float(np.dot(a, b) / (na * nb))


def _build_excerpt(content: str, query_tokens: set[str], max_len: int = 260) -> str:
    compact = re.sub(r"\s+", " ", content).strip()
    if len(compact) <= max_len:
        return compact

    # Try to center excerpt around the first matching sentence/window
    sentences = re.split(r"(?<=[。！？.!?\n])\s*", content.strip())
    best_sent = ""
    best_hits = -1
    for sent in sentences:
        s_clean = re.sub(r"\s+", " ", sent).strip()
        if not s_clean:
            continue
        hits = len(set(tokenize_bilingual(s_clean)) & query_tokens)
        if hits > best_hits:
            best_hits = hits
            best_sent = s_clean

    if best_sent and len(best_sent) <= max_len:
        return best_sent
    base = best_sent or compact
    return base[: max_len - 1].rstrip() + "…"


@dataclass
class HybridSearchOutput:
    results: list[RetrievedCitation]
    retrieval_ms: float
    total_chunks_scanned: int


async def hybrid_search(
    db: AsyncSession,
    workspace_id: str,
    query: str,
    top_k: int = 5,
    alpha: float = 0.5,
    document_ids: list[str] | None = None,
) -> HybridSearchOutput:
    """Execute Hybrid Search (BM25 + Dense Vector Cosine) fused via Weighted RRF.

    alpha controls semantic vs lexical balance:
    - alpha = 0.5 -> balanced BM25 + Vector RRF
    - alpha -> 1.0 -> emphasize Vector similarity
    - alpha -> 0.0 -> emphasize BM25 exact keyword match
    """
    t0 = time.perf_counter()

    stmt = (
        select(DocumentChunk, Document.filename, Document.file_type)
        .join(Document, DocumentChunk.document_id == Document.id)
        .where(
            DocumentChunk.workspace_id == workspace_id,
            Document.status == "ready",
        )
    )
    if document_ids:
        stmt = stmt.where(DocumentChunk.document_id.in_(document_ids))

    rows = (await db.execute(stmt)).all()
    if not rows:
        elapsed = round((time.perf_counter() - t0) * 1000, 2)
        return HybridSearchOutput(results=[], retrieval_ms=elapsed, total_chunks_scanned=0)

    q_tokens = tokenize_bilingual(query)
    q_token_set = set(q_tokens)
    q_vec = np.array(compute_local_embedding(query), dtype=np.float32)

    # Pre-tokenize corpus for Okapi BM25
    k1 = 1.5
    b = 0.75
    n_docs = len(rows)
    doc_tfs: list[Counter[str]] = []
    doc_lens: list[int] = []
    df: Counter[str] = Counter()

    for chunk, _, _ in rows:
        toks = tokenize_bilingual(f"{chunk.heading} {chunk.content}")
        tf = Counter(toks)
        doc_tfs.append(tf)
        doc_lens.append(len(toks))
        for term in tf.keys():
            df[term] += 1

    avgdl = (sum(doc_lens) / n_docs) if n_docs > 0 else 1.0

    bm25_scores: list[float] = []
    vector_scores: list[float] = []

    for idx, (chunk, _, _) in enumerate(rows):
        # BM25 score
        tf = doc_tfs[idx]
        dl = doc_lens[idx] or 1
        score = 0.0
        for term in q_tokens:
            freq = tf.get(term, 0)
            if freq == 0:
                continue
            doc_freq = df.get(term, 0)
            idf = math.log(1.0 + (n_docs - doc_freq + 0.5) / (doc_freq + 0.5))
            denom = freq + k1 * (1.0 - b + b * dl / avgdl)
            score += idf * (freq * (k1 + 1.0)) / denom
        bm25_scores.append(score)

        # Dense cosine similarity
        try:
            raw_vec = json.loads(chunk.embedding_json) if chunk.embedding_json else []
            c_vec = np.array(raw_vec, dtype=np.float32)
            if c_vec.shape != q_vec.shape:
                c_vec = np.array(compute_local_embedding(chunk.content), dtype=np.float32)
        except Exception:
            c_vec = np.array(compute_local_embedding(chunk.content), dtype=np.float32)
        cos = max(0.0, _cosine_similarity(q_vec, c_vec))
        vector_scores.append(cos)

    # Compute ranks (1-indexed)
    bm25_order = sorted(range(n_docs), key=lambda i: bm25_scores[i], reverse=True)
    vec_order = sorted(range(n_docs), key=lambda i: vector_scores[i], reverse=True)

    bm25_ranks = {idx: rank + 1 for rank, idx in enumerate(bm25_order)}
    vec_ranks = {idx: rank + 1 for rank, idx in enumerate(vec_order)}

    rrf_k = settings.rrf_k
    w_vec = max(0.0, min(1.0, alpha))
    w_bm25 = 1.0 - w_vec

    scored_indices: list[tuple[float, int]] = []
    for idx in range(n_docs):
        # Only award RRF contribution when signal is non-trivial, with tiny tie-breaker
        bm25_part = (
            w_bm25 * (1.0 / (rrf_k + bm25_ranks[idx]))
            if bm25_scores[idx] > 0
            else 0.0
        )
        vec_part = (
            w_vec * (1.0 / (rrf_k + vec_ranks[idx]))
            if vector_scores[idx] > 0.02
            else 0.0
        )
        rrf = bm25_part + vec_part
        # Guarantee fallback ordering if both signals are weak
        if rrf == 0.0:
            rrf = 0.0001 * vector_scores[idx]
        scored_indices.append((rrf, idx))

    scored_indices.sort(key=lambda pair: (pair[0], bm25_scores[pair[1]], vector_scores[pair[1]]), reverse=True)

    results: list[RetrievedCitation] = []
    for pos, (rrf, idx) in enumerate(scored_indices[:top_k], start=1):
        chunk, filename, file_type = rows[idx]
        results.append(
            RetrievedCitation(
                citation_index=pos,
                chunk_id=chunk.id,
                document_id=chunk.document_id,
                filename=filename,
                file_type=file_type,
                heading=chunk.heading or f"Section {chunk.chunk_index + 1}",
                page_number=chunk.page_number,
                line_start=chunk.line_start,
                line_end=chunk.line_end,
                excerpt=_build_excerpt(chunk.content, q_token_set),
                content=chunk.content,
                bm25_score=round(bm25_scores[idx], 4),
                vector_score=round(vector_scores[idx], 4),
                rrf_score=round(rrf, 5),
                bm25_rank=bm25_ranks[idx] if bm25_scores[idx] > 0 else None,
                vector_rank=vec_ranks[idx] if vector_scores[idx] > 0.02 else None,
            )
        )

    elapsed = round((time.perf_counter() - t0) * 1000, 2)
    return HybridSearchOutput(results=results, retrieval_ms=elapsed, total_chunks_scanned=n_docs)
