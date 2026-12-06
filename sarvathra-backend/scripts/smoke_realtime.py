"""Send synthetic speech using CF's wire format; does not claim an SFU round trip."""

import argparse
import json
import subprocess
import tempfile
import time
import wave
from pathlib import Path

import httpx
from websockets.sync.client import connect

from sarvathra_backend.realtime import Packet

parser = argparse.ArgumentParser()
parser.add_argument("--url", required=True)
args = parser.parse_args()
if not args.url.startswith("https://") or not args.url.endswith(".modal.run"):
    raise SystemExit("Use the HTTPS Modal deployment origin")
credential = (
    Path.home() / "Library/Application Support/Sarvathra/backend/modal-auth.json"
)
token = json.loads(credential.read_text())["SARVATHRA_API_TOKEN"]
headers = {"Authorization": f"Bearer {token}"}

with tempfile.TemporaryDirectory(prefix="sarvathra-realtime-test-") as temporary:
    path = Path(temporary)
    subprocess.run(
        [
            "say",
            "-o",
            str(path / "speech.aiff"),
            "This is a synthetic test of streaming transcription. Please save a note about the design meeting.",
        ],
        check=True,
    )
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(path / "speech.aiff"),
            "-ar",
            "48000",
            "-ac",
            "2",
            "-c:a",
            "pcm_s16le",
            str(path / "speech.wav"),
        ],
        check=True,
    )
    with httpx.Client(
        base_url=args.url, headers=headers, timeout=140, follow_redirects=True
    ) as client:
        response = client.post("/v1/realtime/sessions")
        if response.status_code != 200:
            raise SystemExit(f"Session preparation failed ({response.status_code})")
        session = response.json()
        resource = f"/v1/realtime/sessions/{session['session_id']}"
        try:
            # Never print the scoped ingress URL/token.
            with connect(
                session["ingress_url"], compression=None, open_timeout=30
            ) as ws:
                started = time.monotonic()
                with wave.open(str(path / "speech.wav"), "rb") as source:
                    sequence = 0
                    while payload := source.readframes(960):
                        ws.send(
                            Packet(
                                sequenceNumber=sequence,
                                timestamp=sequence * 960,
                                payload=payload,
                            ).SerializeToString()
                        )
                        sequence += 1
                        time.sleep(max(0, started + sequence * 0.02 - time.monotonic()))
                deadline = time.monotonic() + 25
                partials = []
                while time.monotonic() < deadline:
                    response = client.get(resource + "/events")
                    if response.status_code != 200:
                        raise RuntimeError("Event polling failed")
                    partials = [
                        e
                        for e in response.json()["events"]
                        if e["type"] == "transcript.partial"
                    ]
                    if partials:
                        break
                    time.sleep(0.5)
                assert partials, "No live transcript received"
                assert all(e["agent_eligible"] is False for e in partials)
                assert any("synthetic" in e["text"].lower() for e in partials)
                print(
                    json.dumps(
                        {
                            "wire_format": "cloudflare.protobuf.pcm48.stereo",
                            "packets": sequence,
                            "partial_count": len(partials),
                            "elapsed_seconds": round(time.monotonic() - started, 2),
                            "text": partials[-1]["text"],
                            "agent_eligible": False,
                        }
                    )
                )
        except Exception as exc:  # noqa: BLE001 -- Avoid leaking scoped URLs in traces.
            raise SystemExit(f"Realtime smoke failed: {type(exc).__name__}") from None
        finally:
            client.delete(resource)
