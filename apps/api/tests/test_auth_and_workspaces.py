import pytest


@pytest.mark.asyncio
async def test_health_endpoint(client):
    resp = await client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"


@pytest.mark.asyncio
async def test_register_login_and_workspace_isolation(client):
    # Register user A
    r1 = await client.post(
        "/api/auth/register",
        json={"email": "alice@example.com", "name": "Alice", "password": "password123"},
    )
    assert r1.status_code == 201
    token_a = r1.json()["access_token"]

    # Duplicate registration fails with 409
    r_dup = await client.post(
        "/api/auth/register",
        json={"email": "alice@example.com", "name": "Alice2", "password": "password123"},
    )
    assert r_dup.status_code == 409

    # Invalid password fails with 401
    r_bad = await client.post(
        "/api/auth/login",
        json={"email": "alice@example.com", "password": "wrongpassword"},
    )
    assert r_bad.status_code == 401

    # Alice creates a workspace
    ws_resp = await client.post(
        "/api/workspaces",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"name": "Distributed Systems", "description": "Raft & consensus notes"},
    )
    assert ws_resp.status_code == 201
    ws_id = ws_resp.json()["id"]

    # Register user B and verify B cannot access Alice's workspace
    r2 = await client.post(
        "/api/auth/register",
        json={"email": "bob@example.com", "name": "Bob", "password": "password123"},
    )
    token_b = r2.json()["access_token"]

    forbidden = await client.get(
        f"/api/workspaces/{ws_id}/documents",
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert forbidden.status_code == 404


@pytest.mark.asyncio
async def test_demo_login_seeds_sample_workspace(client):
    resp = await client.post("/api/auth/demo")
    assert resp.status_code == 200
    token = resp.json()["access_token"]

    ws_resp = await client.get("/api/workspaces", headers={"Authorization": f"Bearer {token}"})
    assert ws_resp.status_code == 200
    workspaces = ws_resp.json()
    assert len(workspaces) >= 1
    assert workspaces[0]["document_count"] >= 2
    assert workspaces[0]["chunk_count"] >= 4
