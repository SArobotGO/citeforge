import pytest


@pytest.mark.asyncio
async def test_upload_dedup_and_hybrid_rrf_search(client):
    auth = await client.post(
        "/api/auth/register",
        json={"email": "raguser@example.com", "name": "RAG Tester", "password": "password123"},
    )
    token = auth.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    ws = (
        await client.post(
            "/api/workspaces",
            headers=headers,
            json={"name": "Hybrid Search Lab", "description": "Testing RRF"},
        )
    ).json()
    ws_id = ws["id"]

    md_content = (
        "# Redis 缓存击穿与布隆过滤器\n\n"
        "## 缓存穿透解决方案\n"
        "布隆过滤器（Bloom Filter）通过多个哈希函数将 Key 映射到位数组，可以在 O(k) 时间内拦截不存在的热点查询。\n\n"
        "## 分布式锁防击穿\n"
        "使用 Redis SET NX PX 互斥锁结合逻辑过期时间，防止热点 Key 失效瞬间大量请求打穿 PostgreSQL 数据库。\n"
    ).encode("utf-8")

    # Upload synchronously for deterministic test
    up1 = await client.post(
        f"/api/workspaces/{ws_id}/documents/upload?sync=true",
        headers=headers,
        files={"file": ("redis_notes.md", md_content, "text/markdown")},
    )
    assert up1.status_code == 202
    doc1 = up1.json()
    assert doc1["status"] == "ready"
    assert doc1["chunk_count"] >= 2

    # Upload identical bytes -> SHA-256 deduplication returns same document ID
    up2 = await client.post(
        f"/api/workspaces/{ws_id}/documents/upload?sync=true",
        headers=headers,
        files={"file": ("redis_notes_copy.md", md_content, "text/markdown")},
    )
    assert up2.status_code == 202
    assert up2.json()["id"] == doc1["id"]

    # Unsupported extension rejected
    bad = await client.post(
        f"/api/workspaces/{ws_id}/documents/upload?sync=true",
        headers=headers,
        files={"file": ("malware.exe", b"binary", "application/octet-stream")},
    )
    assert bad.status_code == 400

    # Document detail returns chunks with line numbers
    detail = await client.get(
        f"/api/workspaces/{ws_id}/documents/{doc1['id']}",
        headers=headers,
    )
    assert detail.status_code == 200
    assert len(detail.json()["chunks"]) == doc1["chunk_count"]
    assert detail.json()["chunks"][0]["line_start"] is not None

    # Hybrid search ranks Bloom Filter chunk at #1
    search = await client.post(
        f"/api/workspaces/{ws_id}/search",
        headers=headers,
        json={"query": "布隆过滤器怎么解决缓存穿透", "top_k": 3, "alpha": 0.5},
    )
    assert search.status_code == 200
    sdata = search.json()
    assert len(sdata["results"]) >= 1
    top = sdata["results"][0]
    assert "布隆过滤器" in top["content"]
    assert top["bm25_score"] > 0
    assert top["vector_score"] > 0
    assert top["rrf_score"] > 0
