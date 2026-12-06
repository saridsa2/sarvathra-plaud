import io
import wave
from copy import deepcopy
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from sarvathra_backend.api import create_api
from sarvathra_backend.contracts import MAX_AUDIO_BYTES, MAX_JSON_BYTES, read_pcm

TOKEN = "test-only-" + "x" * 40
AUTH = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "audio/wav"}


def wav(rate=16000, frames=16000):
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as source:
        source.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        source.writeframes(b"\0\0" * frames)
    return buffer.getvalue()


@pytest.fixture
def setup():
    result = {
        "text": "Hello",
        "segments": [{"start": 0.1, "end": 0.8, "text": "Hello"}],
        "language": "en",
    }
    transcriber = AsyncMock(side_effect=lambda *_: deepcopy(result))
    diarizer = AsyncMock(
        return_value={"turns": [{"start": 0.1, "end": 0.9, "speaker": "speaker_0"}]}
    )
    planner = AsyncMock(
        return_value={"summary": "A test.", "category": "other", "proposals": []}
    )
    client = TestClient(create_api(TOKEN, transcriber, diarizer, planner))
    params = {"session_id": str(uuid4()), "chunk_index": 0}
    return client, transcriber, diarizer, planner, params


def test_auth_before_read_or_gpu(setup):
    client, transcriber, _, _, params = setup
    assert (
        client.post("/v1/transcriptions", params=params, content=wav()).status_code
        == 401
    )
    transcriber.assert_not_called()


@pytest.mark.parametrize(
    "content", [b"not a wav", wav(rate=48000), wav()[:-3], wav(frames=100)]
)
def test_invalid_audio_never_dispatches(setup, content):
    client, transcriber, _, _, params = setup
    assert (
        client.post(
            "/v1/transcriptions", params=params, content=content, headers=AUTH
        ).status_code
        == 422
    )
    transcriber.assert_not_called()


def test_oversize_and_invalid_query(setup):
    client, transcriber, _, _, params = setup
    assert (
        client.post(
            "/v1/transcriptions",
            params=params,
            content=b"x" * (MAX_AUDIO_BYTES + 1),
            headers=AUTH,
        ).status_code
        == 413
    )
    assert (
        client.post(
            "/v1/transcriptions",
            params={**params, "start_sample": -1},
            content=wav(),
            headers=AUTH,
        ).status_code
        == 422
    )
    transcriber.assert_not_called()


def test_provisional_replay_ids_and_absolute_timestamps(setup):
    client, _, _, _, params = setup
    params["start_sample"] = 32000
    first = client.post(
        "/v1/transcriptions", params=params, content=wav(), headers=AUTH
    ).json()
    retry = client.post(
        "/v1/transcriptions", params=params, content=wav(), headers=AUTH
    ).json()
    assert first["event_id"] == retry["event_id"]
    assert first["type"] == "transcript.partial"
    assert first["agent_eligible"] is False
    assert first["segments"][0]["start"] == 2.1
    final = client.post(
        "/v1/transcriptions",
        params={**params, "mode": "recording"},
        content=wav(),
        headers=AUTH,
    ).json()
    assert final["type"] == "transcript.final"
    assert final["event_id"] != first["event_id"]


def test_diarization_labels_are_request_scoped(setup):
    client, _, _, _, params = setup
    result = client.post(
        "/v1/diarizations",
        params={**params, "start_sample": 16000},
        content=wav(),
        headers=AUTH,
    ).json()
    assert result["speaker_scope"] == "request"
    assert result["turns"][0]["start"] == 1.1


def test_transcription_timestamps_stay_inside_audio_chunk(setup):
    client, transcriber, _, _, params = setup
    transcriber.side_effect = None
    transcriber.return_value = {
        "text": "Hello",
        "duration": 30,
        "segments": [{"start": -0.2, "end": 15.9, "text": "Hello"}],
    }
    result = client.post(
        "/v1/transcriptions",
        params={**params, "start_sample": 32000},
        content=wav(),
        headers=AUTH,
    ).json()
    assert result["duration"] == 1
    assert result["segments"] == [{"start": 2, "end": 3, "text": "Hello"}]
    transcriber.return_value["segments"][0]["end"] = float("nan")
    assert (
        client.post(
            "/v1/transcriptions", params=params, content=wav(), headers=AUTH
        ).status_code
        == 502
    )


def test_invalid_model_proposal_cannot_escape(setup):
    client, _, _, planner, _ = setup
    planner.return_value = {
        "summary": "A test.",
        "category": "personal",
        "proposals": [
            {
                "tool": "create_reminder",
                "title": "Test",
                "details": "",
                "evidence": "Remember milk",
            }
        ],
    }
    request = {"request_id": str(uuid4()), "transcript": "Remember milk", "tools": []}
    assert (
        client.post(
            "/v1/agent/plans",
            json=request,
            headers={"Authorization": f"Bearer {TOKEN}"},
        ).status_code
        == 502
    )
    request["tools"] = ["create_reminder"]
    result = client.post(
        "/v1/agent/plans", json=request, headers={"Authorization": f"Bearer {TOKEN}"}
    ).json()
    assert result["executed"] is False
    assert result["requires_confirmation"] is True
    planner.return_value["proposals"][0]["evidence"] = "invented"
    assert (
        client.post(
            "/v1/agent/plans",
            json=request,
            headers={"Authorization": f"Bearer {TOKEN}"},
        ).status_code
        == 502
    )


def test_plan_body_bound_and_errors_are_redacted(setup):
    client, transcriber, _, planner, params = setup
    assert (
        client.post(
            "/v1/agent/plans", content=b"x" * (MAX_JSON_BYTES + 1), headers=AUTH
        ).status_code
        == 413
    )
    planner.assert_not_called()
    transcriber.side_effect = RuntimeError("PRIVATE TRANSCRIPT OR TOKEN")
    response = client.post(
        "/v1/transcriptions", params=params, content=wav(), headers=AUTH
    )
    assert response.status_code == 503
    assert "PRIVATE" not in response.text


def test_pcm_and_configuration():
    assert len(read_pcm(wav())) == 32000
    with pytest.raises(ValueError):
        create_api("", AsyncMock(), AsyncMock(), AsyncMock())


def test_multilingual_plan_context_is_bounded_before_gpu(setup):
    client, _, _, planner, _ = setup
    result = client.post(
        "/v1/agent/plans",
        headers=AUTH,
        json={
            "request_id": str(uuid4()),
            "transcript": "आ" * 5000,
            "tools": [],
        },
    )
    assert result.status_code == 422
    planner.assert_not_called()


def test_prewarm_auth_selection_and_validation():
    asr, llm = AsyncMock(), AsyncMock()
    client = TestClient(
        create_api(
            TOKEN,
            AsyncMock(),
            AsyncMock(),
            AsyncMock(),
            warmers={"transcription": asr, "planning": llm},
        )
    )
    assert client.post("/v1/prewarm", json={"models": ["planning"]}).status_code == 401
    llm.assert_not_called()
    assert (
        client.post(
            "/v1/prewarm", json={"models": ["unknown"]}, headers=AUTH
        ).status_code
        == 422
    )
    result = client.post(
        "/v1/prewarm", json={"models": ["transcription", "transcription"]}, headers=AUTH
    )
    assert result.json()["ready"] == ["transcription"]
    asr.assert_awaited_once()
    llm.assert_not_called()


def test_metadata_job_poll_auth_and_ticket_integrity():
    result = {
        "titles": ["Garden plans"],
        "tags": ["garden"],
        "category": "personal",
        "summary": "Plant on Saturday.",
    }
    start = AsyncMock(return_value="fc-test")
    poll = AsyncMock(side_effect=[TimeoutError(), result])
    client = TestClient(
        create_api(
            TOKEN,
            AsyncMock(),
            AsyncMock(),
            AsyncMock(),
            metadata=AsyncMock(),
            metadata_start=start,
            metadata_result=poll,
        )
    )
    response = client.post(
        "/v1/recordings/metadata",
        headers=AUTH,
        json={"request_id": str(uuid4()), "transcript": "Plant on Saturday."},
    )
    assert response.status_code == 202
    ticket = response.json()["ticket"]
    path = "/v1/recordings/metadata/result"
    assert client.get(path, params={"ticket": ticket}).status_code == 401
    assert (
        client.get(path, headers=AUTH, params={"ticket": ticket + "x"}).status_code
        == 404
    )
    poll.assert_not_called()
    assert client.get(path, headers=AUTH, params={"ticket": ticket}).status_code == 202
    done = client.get(path, headers=AUTH, params={"ticket": ticket})
    assert done.status_code == 200
    assert done.json()["titles"] == ["Garden plans"]
    start.assert_awaited_once()
    poll.assert_awaited_with("fc-test")
