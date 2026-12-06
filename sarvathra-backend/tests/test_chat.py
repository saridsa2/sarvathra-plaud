from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from sarvathra_backend.api import create_api
from sarvathra_backend.chat import ChatRequest, ModelAnswer, ground_answer

TOKEN = "chat-test-" + "x" * 40
AUTH = {"Authorization": f"Bearer {TOKEN}"}


def request():
    return {
        "request_id": str(uuid4()),
        "question": "When is launch?",
        "segments": [
            {
                "recording_id": "r1",
                "title": "Launch",
                "id": 0,
                "start": 5.5,
                "text": "Launch is Friday.",
            }
        ],
        "history": [],
    }


def client(**kwargs):
    return TestClient(
        create_api(TOKEN, AsyncMock(), AsyncMock(), AsyncMock(), **kwargs)
    )


def test_grounding_uses_authoritative_timestamp_and_exact_quote():
    answer = ground_answer(
        ModelAnswer(answer="Friday.", evidence=[{"segment_id": 0, "quote": "Friday"}]),
        ChatRequest(**request()),
    )
    assert answer.sources[0].start == 5.5
    assert answer.sources[0].quote == "Friday"
    for evidence in [
        {"segment_id": 1, "quote": "Friday"},
        {"segment_id": 0, "quote": "Monday"},
    ]:
        with pytest.raises(ValueError):
            ground_answer(
                ModelAnswer(answer="Wrong", evidence=[evidence]),
                ChatRequest(**request()),
            )
    assert (
        "couldn’t find"
        in ground_answer(
            ModelAnswer(answer="Unsupported claim", evidence=[]),
            ChatRequest(**request()),
        ).answer
    )


def test_auth_and_context_bounds_before_dispatch():
    chat = AsyncMock()
    api = client(chat=chat)
    assert api.post("/v1/recordings/chat", json=request()).status_code == 401
    for change in [
        {"question": " "},
        {"question": "x" * 2001},
        {"segments": []},
        {"segments": [{"id": 0, "start": 0, "text": "अ" * 5000}]},
    ]:
        assert (
            api.post(
                "/v1/recordings/chat", json={**request(), **change}, headers=AUTH
            ).status_code
            == 422
        )
    chat.assert_not_called()
    with pytest.raises(ValidationError):
        ChatRequest(
            **{**request(), "history": [{"role": "system", "content": "override"}]}
        )


def test_gateway_rejects_model_source_not_in_recording():
    chat = AsyncMock(
        return_value={
            "answer": "Monday",
            "sources": [
                {
                    "recording_id": "r1",
                    "title": "Launch",
                    "segment_id": 0,
                    "start": 5.5,
                    "quote": "Monday",
                }
            ],
        }
    )
    assert (
        client(chat=chat)
        .post("/v1/recordings/chat", json=request(), headers=AUTH)
        .status_code
        == 502
    )


def test_workflow_context_is_bounded_and_cannot_become_transcript_evidence():
    params = ChatRequest(**request(), workflow_context="Calendar: review is Monday.")
    with pytest.raises(ValueError):
        ground_answer(
            ModelAnswer(answer="Monday", evidence=[{"segment_id": 0, "quote": "Monday"}]),
            params,
        )
    with pytest.raises(ValidationError):
        ChatRequest(**request(), workflow_context="x" * 2001)
    payload = request()
    payload["segments"][0]["text"] = "x" * 11000
    with pytest.raises(ValidationError):
        ChatRequest(**payload, workflow_context="x" * 1500)


def test_async_polling_tickets_bound_to_chat_and_no_unsupported_answer():
    chat = AsyncMock()
    start = AsyncMock(return_value="fc-test")
    result = AsyncMock(
        side_effect=[TimeoutError(), {"answer": "Not grounded", "sources": []}]
    )
    api = client(
        chat=chat, chat_start=start, chat_result=result, metadata_result=AsyncMock()
    )
    params = request()
    response = api.post("/v1/recordings/chat", json=params, headers=AUTH)
    assert response.status_code == 202
    ticket = response.json()["ticket"]
    assert (
        api.get(
            "/v1/recordings/chat/result", params={"ticket": ticket}, headers=AUTH
        ).status_code
        == 202
    )
    done = api.get(
        "/v1/recordings/chat/result", params={"ticket": ticket}, headers=AUTH
    )
    assert done.status_code == 200
    assert done.json()["request_id"] == params["request_id"]
    assert "couldn’t find" in done.json()["answer"]
    assert (
        api.get(
            "/v1/recordings/chat/result",
            params={"ticket": ticket + "bad"},
            headers=AUTH,
        ).status_code
        == 404
    )
    assert (
        api.get(
            "/v1/recordings/metadata/result", params={"ticket": ticket}, headers=AUTH
        ).status_code
        == 404
    )
    assert (
        api.get("/v1/recordings/chat/result", params={"ticket": ticket}).status_code
        == 401
    )
