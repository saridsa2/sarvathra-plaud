import time
from unittest.mock import AsyncMock
from urllib.parse import urlsplit

import numpy as np
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from sarvathra_backend.api import create_api
from sarvathra_backend.contracts import read_pcm
from sarvathra_backend.realtime import Packet, Stream, decode_packet

TOKEN = "test-" + "x" * 40
AUTH = {"Authorization": f"Bearer {TOKEN}"}


def packet(sequence, frequency=1000):
    t = np.arange(960) / 48000
    mono = (np.sin(2 * np.pi * frequency * t) * 10000).astype("<i2")
    pcm = np.repeat(mono[:, None], 2, axis=1).tobytes()
    return Packet(sequenceNumber=sequence, timestamp=sequence & 0xFFFFFFFF, payload=pcm)


def test_packet_validation_and_sequence_recovery():
    for data in (
        b"\xff",
        b"",
        b"x" * 32769,
        Packet(payload=b"bad").SerializeToString(),
    ):
        with pytest.raises(ValueError):
            decode_packet(data)
    stream = Stream()
    stream.accept(packet(0xFFFFFFFF))
    stream.accept(packet(0))  # wrap is continuous
    count = stream.samples
    stream.accept(packet(0))
    assert stream.samples == count
    assert stream.epoch == 0
    stream.accept(packet(2))
    assert stream.epoch == 1
    assert stream.events[-1]["type"] == "audio.gap"
    assert stream.events[-1]["missing_packets"] == 1


def test_resampling_is_bounded_and_filters_aliases():
    energies = []
    for frequency in (1000, 12000):
        stream = Stream()
        result = None
        for index in range(700):
            result = stream.accept(packet(index, frequency)) or result
        assert result is not None
        pcm = np.frombuffer(read_pcm(result[2]), dtype="<i2").astype(float)
        energies.append(np.sqrt(np.mean(pcm**2)))
        assert len(stream.pcm) <= 16000 * 2 * 12
    assert energies[1] < energies[0] / 20


def test_realtime_auth_limits_and_event_delivery():
    transcribe = AsyncMock(
        return_value={
            "text": "Synthetic",
            "segments": [{"start": 0.0, "end": 1.0, "text": "Synthetic"}],
        }
    )
    warm = AsyncMock()
    client = TestClient(create_api(TOKEN, transcribe, AsyncMock(), AsyncMock(), warm))
    assert client.post("/v1/realtime/sessions").status_code == 401
    warm.assert_not_called()
    session = client.post("/v1/realtime/sessions", headers=AUTH).json()
    warm.assert_awaited_once()
    url = urlsplit(session["ingress_url"])
    with (
        pytest.raises(WebSocketDisconnect),
        client.websocket_connect(url.path + "?token=wrong"),
    ):
        pass
    path = f"/v1/realtime/sessions/{session['session_id']}/events"
    assert client.get(path).status_code == 401
    with client.websocket_connect(url.path + "?" + url.query) as ws:
        for index in range(160):
            ws.send_bytes(packet(index).SerializeToString())
        for _ in range(100):
            result = client.get(path, headers=AUTH).json()
            partials = [
                e for e in result["events"] if e["type"] == "transcript.partial"
            ]
            if partials:
                break
            time.sleep(0.01)
        assert partials and partials[0]["agent_eligible"] is False
    second = client.post("/v1/realtime/sessions", headers=AUTH)
    assert second.status_code == 200
    assert client.post("/v1/realtime/sessions", headers=AUTH).status_code == 429
    assert (
        client.delete(
            f"/v1/realtime/sessions/{session['session_id']}", headers=AUTH
        ).status_code
        == 200
    )
    assert client.get(path, headers=AUTH).status_code == 410


def test_event_history_is_bounded_and_warm_failure_releases_slot():
    stream = Stream()
    for _ in range(100):
        stream.emit("test")
    assert len(stream.events) == 64
    warm = AsyncMock(side_effect=RuntimeError("private"))
    client = TestClient(create_api(TOKEN, AsyncMock(), AsyncMock(), AsyncMock(), warm))
    for _ in range(3):
        response = client.post("/v1/realtime/sessions", headers=AUTH)
        assert response.status_code == 503 and "private" not in response.text
