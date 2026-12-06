from dataclasses import dataclass
import hashlib
import io
import json
from pathlib import Path
import re

from pypdf import PdfReader
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import async_session_factory
from app.models import Document, DocumentChunk
from app.services.retrieval import compute_local_embedding, tokenize_bilingual

SUPPORTED_EXTENSIONS = {
    ".pdf": "pdf",
    ".md": "markdown",
    ".markdown": "markdown",
    ".txt": "text",
    ".py": "code",
    ".ts": "code",
    ".tsx": "code",
    ".js": "code",
    ".jsx": "code",
    ".json": "code",
    ".sql": "code",
    ".go": "code",
    ".java": "code",
    ".rs": "code",
    ".yaml": "code",
    ".yml": "code",
}


@dataclass
class ParsedChunk:
    heading: str
    content: str
    page_number: int | None = None
    line_start: int | None = None
    line_end: int | None = None


def detect_file_type(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise ValueError(
            f"Unsupported file type '{ext or 'unknown'}'. Supported: {', '.join(sorted(SUPPORTED_EXTENSIONS))}"
        )
    return SUPPORTED_EXTENSIONS[ext]


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _split_long_block(
    text: str,
    heading: str,
    page_number: int | None = None,
    base_line: int | None = None,
    chunk_size: int = settings.chunk_size,
    overlap: int = settings.chunk_overlap,
) -> list[ParsedChunk]:
    lines = text.splitlines()
    if not lines:
        return []

    chunks: list[ParsedChunk] = []
    cur_lines: list[str] = []
    cur_len = 0
    start_idx = 0

    for i, line in enumerate(lines):
        line_len = len(line) + 1
        if cur_lines and cur_len + line_len > chunk_size:
            body = "\n".join(cur_lines).strip()
            if body:
                chunks.append(
                    ParsedChunk(
                        heading=heading,
                        content=body,
                        page_number=page_number,
                        line_start=(base_line + start_idx) if base_line is not None else None,
                        line_end=(base_line + i - 1) if base_line is not None else None,
                    )
                )
            # Keep tail lines for overlap
            overlap_lines: list[str] = []
            overlap_len = 0
            for prev_line in reversed(cur_lines):
                if overlap_len + len(prev_line) + 1 > overlap:
                    break
                overlap_lines.insert(0, prev_line)
                overlap_len += len(prev_line) + 1
            cur_lines = overlap_lines + [line]
            cur_len = overlap_len + line_len
            start_idx = max(0, i - len(overlap_lines))
        else:
            cur_lines.append(line)
            cur_len += line_len

    if cur_lines:
        body = "\n".join(cur_lines).strip()
        if body:
            chunks.append(
                ParsedChunk(
                    heading=heading,
                    content=body,
                    page_number=page_number,
                    line_start=(base_line + start_idx) if base_line is not None else None,
                    line_end=(base_line + len(lines) - 1) if base_line is not None else None,
                )
            )
    return chunks


def parse_and_chunk_bytes(filename: str, file_type: str, raw: bytes) -> tuple[list[ParsedChunk], int]:
    """Parse PDF / Markdown / Code / Text into structure-aware chunks with provenance."""
    if file_type == "pdf":
        reader = PdfReader(io.BytesIO(raw))
        chunks: list[ParsedChunk] = []
        total_chars = 0
        for page_idx, page in enumerate(reader.pages, start=1):
            page_text = (page.extract_text() or "").strip()
            if not page_text:
                continue
            total_chars += len(page_text)
            first_line = page_text.splitlines()[0].strip()[:80]
            heading = f"Page {page_idx} · {first_line}" if first_line else f"Page {page_idx}"
            chunks.extend(
                _split_long_block(
                    page_text,
                    heading=heading,
                    page_number=page_idx,
                    base_line=None,
                )
            )
        return chunks, total_chars

    # Decode UTF-8 with graceful fallback
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        text = raw.decode("gb18030", errors="replace")

    total_chars = len(text)
    if not text.strip():
        return [], 0

    if file_type == "markdown":
        lines = text.splitlines()
        sections: list[tuple[str, int, list[str]]] = []
        current_heading = Path(filename).stem
        current_start = 1
        buf: list[str] = []
        heading_re = re.compile(r"^(#{1,4})\s+(.+)$")

        for line_no, line in enumerate(lines, start=1):
            m = heading_re.match(line.strip())
            if m:
                if buf and "\n".join(buf).strip():
                    sections.append((current_heading, current_start, buf))
                current_heading = m.group(2).strip()[:120]
                current_start = line_no
                buf = [line]
            else:
                buf.append(line)
        if buf and "\n".join(buf).strip():
            sections.append((current_heading, current_start, buf))

        chunks = []
        for heading, start_line, sec_lines in sections:
            chunks.extend(
                _split_long_block(
                    "\n".join(sec_lines),
                    heading=heading,
                    page_number=None,
                    base_line=start_line,
                )
            )
        return chunks, total_chars

    if file_type == "code":
        # Group code by top-level function/class declarations where possible
        lines = text.splitlines()
        decl_re = re.compile(r"^(async\s+def|def|class|export\s+function|function|export\s+class|interface|type)\s+([A-Za-z0-9_]+)")
        sections = []
        cur_heading = Path(filename).name
        cur_start = 1
        buf = []
        for line_no, line in enumerate(lines, start=1):
            m = decl_re.match(line)
            if m and buf and len("\n".join(buf)) > 160:
                sections.append((cur_heading, cur_start, buf))
                cur_heading = f"{Path(filename).name} · {m.group(2)}"
                cur_start = line_no
                buf = [line]
            else:
                if m and not buf:
                    cur_heading = f"{Path(filename).name} · {m.group(2)}"
                buf.append(line)
        if buf:
            sections.append((cur_heading, cur_start, buf))

        chunks = []
        for heading, start_line, sec_lines in sections:
            chunks.extend(
                _split_long_block(
                    "\n".join(sec_lines),
                    heading=heading,
                    page_number=None,
                    base_line=start_line,
                    chunk_size=750,
                    overlap=120,
                )
            )
        return chunks, total_chars

    # Plain text
    chunks = _split_long_block(
        text,
        heading=Path(filename).stem,
        page_number=None,
        base_line=1,
    )
    return chunks, total_chars


async def ingest_document_contents(
    db: AsyncSession,
    document: Document,
    raw_bytes: bytes,
) -> Document:
    """Synchronous-in-session ingestion helper used by both background jobs and seeding."""
    try:
        document.status = "parsing"
        document.progress = 25
        await db.commit()

        parsed_chunks, total_chars = parse_and_chunk_bytes(
            document.filename, document.file_type, raw_bytes
        )
        if not parsed_chunks:
            raise ValueError("No readable text content found in uploaded file")

        document.status = "indexing"
        document.progress = 65
        await db.commit()

        db_chunks: list[DocumentChunk] = []
        for idx, pchunk in enumerate(parsed_chunks):
            embedding = compute_local_embedding(f"{pchunk.heading}\n{pchunk.content}")
            tokens = tokenize_bilingual(pchunk.content)
            db_chunks.append(
                DocumentChunk(
                    document_id=document.id,
                    workspace_id=document.workspace_id,
                    chunk_index=idx,
                    heading=pchunk.heading,
                    page_number=pchunk.page_number,
                    line_start=pchunk.line_start,
                    line_end=pchunk.line_end,
                    content=pchunk.content,
                    token_count=len(tokens),
                    embedding_json=json.dumps(embedding),
                )
            )

        db.add_all(db_chunks)
        document.chunk_count = len(db_chunks)
        document.char_count = total_chars
        document.status = "ready"
        document.progress = 100
        document.error_message = None
        await db.commit()
        await db.refresh(document)
        return document
    except Exception as exc:
        document.status = "failed"
        document.progress = 100
        document.error_message = str(exc)[:500]
        await db.commit()
        await db.refresh(document)
        return document


async def process_document_background(document_id: str) -> None:
    """Async background ingestion worker launched after HTTP upload returns."""
    async with async_session_factory() as db:
        result = await db.execute(select(Document).where(Document.id == document_id))
        doc = result.scalar_one_or_none()
        if doc is None:
            return
        try:
            raw = Path(doc.storage_path).read_bytes()
        except Exception as exc:
            doc.status = "failed"
            doc.error_message = f"Failed to read uploaded file: {exc}"
            await db.commit()
            return
        await ingest_document_contents(db, doc, raw)
