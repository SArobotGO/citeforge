import json
import pytest

from app.models import Flashcard
from app.services.flashcards import apply_sm2_review


def test_sm2_algorithm_progression_and_lapse():
    card = Flashcard(
        workspace_id="w1",
        question="What is RRF?",
        answer="Reciprocal Rank Fusion",
        repetitions=0,
        interval_days=0,
        ease_factor=2.5,
    )
    # 1st perfect review -> 1 day
    apply_sm2_review(card, quality=5)
    assert card.repetitions == 1
    assert card.interval_days == 1
    assert card.ease_factor >= 2.5

    # 2nd good review -> 6 days
    apply_sm2_review(card, quality=4)
    assert card.repetitions == 2
    assert card.interval_days == 6

    # 3rd good review -> round(6 * EF) >= 12 days
    apply_sm2_review(card, quality=4)
    assert card.repetitions == 3
    assert card.interval_days >= 12

    # Lapse (quality=1) -> resets reps to 0 and interval to 1 day
    apply_sm2_review(card, quality=1)
    assert card.repetitions == 0
    assert card.interval_days == 1
    assert card.ease_factor >= 1.3


@pytest.mark.asyncio
async def test_sse_chat_flashcards_and_analytics(client):
    demo = await client.post("/api/auth/demo")
    token = demo.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    ws_id = (await client.get("/api/workspaces", headers=headers)).json()[0]["id"]

    # Stream a grounded RAG answer over SSE
    events: list[tuple[str, dict]] = []
    async with client.stream(
        "POST",
        f"/api/workspaces/{ws_id}/chat/stream",
        headers=headers,
        json={"query": "RRF 融合公式为什么比直接相加更好？", "top_k": 3},
    ) as resp:
        assert resp.status_code == 200
        current_event = None
        async for line in resp.aiter_lines():
            if line.startswith("event:"):
                current_event = line.removeprefix("event:").strip()
            elif line.startswith("data:") and current_event:
                events.append((current_event, json.loads(line.removeprefix("data:").strip())))
                current_event = None

    event_names = [e[0] for e in events]
    assert "meta" in event_names
    assert "citations" in event_names
    assert "token" in event_names
    assert "done" in event_names

    citations_evt = next(d for name, d in events if name == "citations")
    assert len(citations_evt["citations"]) >= 1
    done_evt = next(d for name, d in events if name == "done")
    session_id = done_evt["session_id"]

    # Verify messages persisted in chat session
    msgs = (
        await client.get(f"/api/workspaces/{ws_id}/sessions/{session_id}/messages", headers=headers)
    ).json()
    assert len(msgs) == 2
    assert msgs[0]["role"] == "user"
    assert msgs[1]["role"] == "assistant"
    assert len(msgs[1]["citations"]) >= 1

    # Generate and review a flashcard
    cards = (await client.get(f"/api/workspaces/{ws_id}/flashcards", headers=headers)).json()
    assert len(cards) >= 1
    card_id = cards[0]["id"]
    reviewed = await client.post(
        f"/api/workspaces/{ws_id}/flashcards/{card_id}/review",
        headers=headers,
        json={"quality": 5},
    )
    assert reviewed.status_code == 200
    assert reviewed.json()["repetitions"] >= 1

    # Analytics reflects recorded query telemetry
    analytics = (await client.get(f"/api/workspaces/{ws_id}/analytics", headers=headers)).json()
    assert analytics["total_queries"] >= 1
    assert analytics["total_chunks"] >= 4
    assert len(analytics["recent_queries"]) >= 1
